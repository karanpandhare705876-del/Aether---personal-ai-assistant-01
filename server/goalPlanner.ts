import fs from "node:fs";
import path from "node:path";
import { createAutonomousJob } from "./autonomousWorker.ts";
import {
  executeStructuredProviderTurn,
  isOfflinePolicyActive,
  resolveModelCandidates,
} from "./modelRouter.ts";
import { evaluateActionSafety, getEmergencyStopState } from "./safetyGuardian.ts";

export interface GoalMilestone {
  id: string;
  title: string;
  agentRole: string;
  dependsOnMilestoneId?: string;
  status: "pending" | "in_progress" | "completed" | "blocked";
  verificationNote?: string;
  linkedJobId?: string;
  completedAt?: number;
}

export interface GoalRiskAssessment {
  level: "low" | "medium" | "high";
  risks: string[];
  alternativeStrategies: string[];
  scenarioNotes: string;
}

export interface GoalPlanRecord {
  id: string;
  title: string;
  description: string;
  priority: "low" | "medium" | "high" | "critical";
  deadlineIso?: string;
  status: "active" | "completed" | "paused" | "blocked";
  progressPct: number;
  milestones: GoalMilestone[];
  riskAssessment: GoalRiskAssessment;
  createdAt: number;
  updatedAt: number;
}

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const GOALS_FILE = path.join(DATA_DIR, "goals.json");

let goalsStore: GoalPlanRecord[] = (() => {
  try {
    if (fs.existsSync(GOALS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(GOALS_FILE, "utf8"));
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch {
    // ignore
  }
  return [];
})();

function saveGoals(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(GOALS_FILE, JSON.stringify(goalsStore.slice(0, 60), null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // ignore
  }
}

function computeProgress(milestones: GoalMilestone[]): number {
  if (milestones.length === 0) return 0;
  const done = milestones.filter((m) => m.status === "completed").length;
  return Math.round((done / milestones.length) * 100);
}

function buildDefaultMilestones(title: string, description: string): GoalMilestone[] {
  const combined = `${title} ${description}`.toLowerCase();
  const isCode = /\b(code|app|api|build|deploy|bug|test|ide|web|software)\b/i.test(combined);
  const isResearch = /\b(research|study|compare|analyze|paper|market|data)\b/i.test(combined);

  const steps: Array<{ title: string; role: string }> = [
    {
      title: `Scope constraints, dependencies & prerequisites for "${title}"`,
      role: "Planning",
    },
  ];

  if (isResearch) {
    steps.push({
      title: `Gather cited evidence & cross-check sources`,
      role: "Research",
    });
  }

  if (isCode) {
    steps.push({
      title: `Implement modular components inside sandboxed workspace`,
      role: "Coding",
    });
    steps.push({
      title: `Run automated diagnostics, tests & verify edge cases`,
      role: "Testing",
    });
  } else {
    steps.push({
      title: `Execute core deliverable & verify accuracy`,
      role: isResearch ? "Data Analysis" : "Writing",
    });
  }

  steps.push({
    title: `Final quality verification, risk check & summary handoff`,
    role: "Security",
  });

  return steps.map((s, idx) => ({
    id: `ms-${idx + 1}`,
    title: s.title,
    agentRole: s.role,
    dependsOnMilestoneId: idx > 0 ? `ms-${idx}` : undefined,
    status: "pending",
  }));
}

function buildRiskAssessment(title: string, description: string, deadlineIso?: string): GoalRiskAssessment {
  const safety = evaluateActionSafety({ action: "goal_plan", prompt: `${title} ${description}` });
  const risks: string[] = [];
  if (safety.riskLevel !== "low") {
    risks.push(...safety.reasons);
  }
  if (deadlineIso) {
    const msLeft = Date.parse(deadlineIso) - Date.now();
    if (!Number.isNaN(msLeft) && msLeft < 48 * 3600_000) {
      risks.push("Tight deadline (<48h) increases risk of incomplete verification.");
    }
  }
  if (risks.length === 0) {
    risks.push("Dependency ordering and external API availability (if online models/search are required).");
  }

  return {
    level: safety.riskLevel,
    risks,
    alternativeStrategies: [
      "Primary Path: Execute milestones sequentially with automated verification gates.",
      "Offline / Fallback Path: Run deterministic analysis, local sandbox diagnostics, and queue external web steps until reconnected.",
    ],
    scenarioNotes:
      "If any milestone encounters blockers or missing credentials, pause cleanly, checkpoint state, and surface the exact prerequisite.",
  };
}

export function listGoals(): GoalPlanRecord[] {
  return [...goalsStore].sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function createGoalPlan(params: {
  title: string;
  description?: string;
  priority?: GoalPlanRecord["priority"];
  deadlineIso?: string;
  customMilestones?: Array<{ title: string; agentRole?: string }>;
}): Promise<GoalPlanRecord> {
  const title = String(params.title || "").trim().slice(0, 140);
  if (!title) throw new Error("Goal title is required.");
  const description = String(params.description || "").trim().slice(0, 1000);

  let milestones: GoalMilestone[] =
    Array.isArray(params.customMilestones) && params.customMilestones.length > 0
      ? params.customMilestones.slice(0, 10).map((m, idx) => ({
          id: `ms-${idx + 1}`,
          title: String(m.title || `Milestone ${idx + 1}`).slice(0, 180),
          agentRole: String(m.agentRole || "Planning").slice(0, 40),
          dependsOnMilestoneId: idx > 0 ? `ms-${idx}` : undefined,
          status: "pending",
        }))
      : buildDefaultMilestones(title, description);

  // Enrich milestones using connected LLM if available & no custom milestones supplied
  if (!params.customMilestones?.length) {
    const routing = resolveModelCandidates({
      hasImages: false,
      needsDeepThinking: false,
      isCoding: /\b(code|app|api|web|build)\b/i.test(title + description),
      forceOffline: isOfflinePolicyActive(),
    });
    const primary = routing.candidates[0];
    if (primary) {
      try {
        const out = await executeStructuredProviderTurn({
          provider: primary.provider,
          model: primary.model,
          systemInstruction:
            'Return strict JSON array of 3 to 5 objects with keys "title" (string) and "agentRole" (one of Research, Coding, Debugging, Mathematics, Science, Security, Data Analysis, Writing, Planning, File Management, Testing, System Maintenance).',
          messages: [{ role: "user", content: `Goal: ${title}\nContext: ${description || "None"}` }],
        });
        const match = out.match(/\[[\s\S]*\]/);
        if (match) {
          const parsed = JSON.parse(match[0]) as Array<{ title?: string; agentRole?: string }>;
          if (Array.isArray(parsed) && parsed.length >= 2) {
            milestones = parsed.slice(0, 6).map((m, idx) => ({
              id: `ms-${idx + 1}`,
              title: String(m.title || `Step ${idx + 1}`).slice(0, 180),
              agentRole: String(m.agentRole || "Planning").slice(0, 40),
              dependsOnMilestoneId: idx > 0 ? `ms-${idx}` : undefined,
              status: "pending",
            }));
          }
        }
      } catch {
        // Keep deterministic milestones cleanly
      }
    }
  }

  const now = Date.now();
  const plan: GoalPlanRecord = {
    id: `goal-${now}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    description,
    priority: params.priority ?? "medium",
    deadlineIso: params.deadlineIso?.trim() || undefined,
    status: "active",
    progressPct: 0,
    milestones,
    riskAssessment: buildRiskAssessment(title, description, params.deadlineIso),
    createdAt: now,
    updatedAt: now,
  };

  goalsStore.unshift(plan);
  if (goalsStore.length > 60) goalsStore.length = 60;
  saveGoals();
  return plan;
}

export function updateGoalMilestoneStatus(params: {
  goalId: string;
  milestoneId: string;
  status: GoalMilestone["status"];
  verificationNote?: string;
}): GoalPlanRecord {
  const goal = goalsStore.find((g) => g.id === params.goalId);
  if (!goal) throw new Error("Goal plan not found.");
  const ms = goal.milestones.find((m) => m.id === params.milestoneId);
  if (!ms) throw new Error("Milestone not found.");

  ms.status = params.status;
  if (params.verificationNote !== undefined) {
    ms.verificationNote = params.verificationNote.slice(0, 400);
  }
  if (params.status === "completed") {
    ms.completedAt = Date.now();
  }
  goal.progressPct = computeProgress(goal.milestones);
  goal.status = goal.progressPct === 100 ? "completed" : goal.milestones.some((m) => m.status === "blocked") ? "blocked" : "active";
  goal.updatedAt = Date.now();
  saveGoals();
  return goal;
}

export function executeNextGoalMilestone(goalId: string): {
  goal: GoalPlanRecord;
  executedMilestone: GoalMilestone | null;
  jobId?: string;
} {
  if (getEmergencyStopState().active) {
    throw new Error("Emergency Stop is active. Clear Emergency Stop before executing milestones.");
  }
  const goal = goalsStore.find((g) => g.id === goalId);
  if (!goal) throw new Error("Goal plan not found.");

  const nextMs = goal.milestones.find((m) => {
    if (m.status !== "pending") return false;
    if (!m.dependsOnMilestoneId) return true;
    const dep = goal.milestones.find((d) => d.id === m.dependsOnMilestoneId);
    return !dep || dep.status === "completed";
  });

  if (!nextMs) {
    return { goal, executedMilestone: null };
  }

  const job = createAutonomousJob({
    goal: `[Goal: ${goal.title}] Milestone: ${nextMs.title}`,
    agentRole: nextMs.agentRole,
    priority: goal.priority,
    mode: nextMs.agentRole === "Research" ? "research" : "goal",
    runImmediately: true,
  });

  nextMs.status = job.status === "failed" ? "blocked" : "completed";
  nextMs.linkedJobId = job.id;
  nextMs.verificationNote =
    job.status === "awaiting_approval"
      ? "Autonomous job queued awaiting human approval."
      : `Dispatched ${nextMs.agentRole} Agent (${job.id}).`;
  if (nextMs.status === "completed") nextMs.completedAt = Date.now();

  goal.progressPct = computeProgress(goal.milestones);
  goal.status = goal.progressPct === 100 ? "completed" : "active";
  goal.updatedAt = Date.now();
  saveGoals();

  return { goal, executedMilestone: nextMs, jobId: job.id };
}

export function deleteGoalPlan(goalId: string): void {
  goalsStore = goalsStore.filter((g) => g.id !== goalId);
  saveGoals();
}
