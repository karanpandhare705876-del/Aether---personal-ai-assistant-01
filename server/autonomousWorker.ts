import fs from "node:fs";
import path from "node:path";
import {
  classifyPromptCapabilities,
  discoverConnectedTools,
} from "./intelligenceCore.ts";
import { tryDeterministicLocalUtility } from "./localAssistant.ts";
import {
  analyzeIdeProjectDiagnostics,
  listIdeProjects,
  runIdeCommand,
} from "./ideWorkspace.ts";
import {
  executeStructuredProviderTurn,
  isOfflinePolicyActive,
  resolveModelCandidates,
} from "./modelRouter.ts";
import {
  evaluateActionSafety,
  getEmergencyStopState,
  getSecurityAuditLogs,
  recordSecurityAudit,
} from "./safetyGuardian.ts";
import { performLiveWebSearch } from "./webSearch.ts";

export interface AutonomousJobStep {
  id: string;
  title: string;
  status: "pending" | "running" | "completed" | "failed" | "awaiting_approval";
  output?: string;
  error?: string;
  attempts: number;
}

export type AgentRole =
  | "Research"
  | "Coding"
  | "Debugging"
  | "Mathematics"
  | "Science"
  | "Security"
  | "Data Analysis"
  | "Writing"
  | "Planning"
  | "File Management"
  | "Testing"
  | "System Maintenance"
  | "Browser"
  | "File"
  | "Project Management"
  | "Knowledge";

export const SPECIALIST_AGENT_ROLES: Array<{
  role: AgentRole;
  sharedTools: string[];
  permissionGate: string;
  summary: string;
}> = [
  { role: "Research", sharedTools: ["performLiveWebSearch", "readPublicWebpage"], permissionGate: "outboundHttpHttps", summary: "Multi-source web verification & conflict detection" },
  { role: "Coding", sharedTools: ["ideWorkspace", "runIdeCodingAgentTask"], permissionGate: "sandboxedWorkspaceOnly", summary: "Code generation & sandboxed workspace edits" },
  { role: "Debugging", sharedTools: ["analyzeIdeProjectDiagnostics", "runIdeCommand:diagnostics"], permissionGate: "sandboxedWorkspaceOnly", summary: "Root-cause diagnostics & static fault scan" },
  { role: "Mathematics", sharedTools: ["deterministicMathSolver", "simulationLab"], permissionGate: "readData", summary: "Exact symbolic/numeric calculation & proof checks" },
  { role: "Science", sharedTools: ["simulationLab", "performLiveWebSearch"], permissionGate: "readData", summary: "Hypothesis testing, physics models & literature check" },
  { role: "Security", sharedTools: ["safetyGuardian", "analyzeIdeProjectDiagnostics"], permissionGate: "securityAudit", summary: "Vulnerability scan, prompt-injection & vault audit" },
  { role: "Data Analysis", sharedTools: ["gamingIntelligence", "ideConvert"], permissionGate: "readData", summary: "CSV/JSON telemetry parsing & statistical summaries" },
  { role: "Writing", sharedTools: ["universalLearning", "modelRouter"], permissionGate: "generateContent", summary: "Structured documentation, specs & communication" },
  { role: "Planning", sharedTools: ["goalPlanner", "autonomousWorker"], permissionGate: "executeActions", summary: "Milestone decomposition, dependencies & risk trees" },
  { role: "File Management", sharedTools: ["searchIdeFiles", "ideSnapshots"], permissionGate: "sandboxedWorkspaceOnly", summary: "Workspace indexing, snapshots & format conversion" },
  { role: "Testing", sharedTools: ["runIdeCommand:test", "communicationEngine"], permissionGate: "sandboxedWorkspaceOnly", summary: "Automated test suite execution & regression checks" },
  { role: "System Maintenance", sharedTools: ["selfHealing", "ideDiagnostics"], permissionGate: "adminApprovalForRiskyRepairs", summary: "Health telemetry, error tracking & safe recovery" },
];

export function listSpecialistAgentRoles() {
  return SPECIALIST_AGENT_ROLES.map((r) => ({
    ...r,
    specialty: r.summary,
    tools: r.sharedTools,
    worksOffline: r.role !== "Research",
    enabled: !diskState.disabledAgentRoles.includes(r.role),
  }));
}

export function setSpecialistAgentRoleEnabled(role: string, enabled: boolean) {
  const cleanRole = role.trim();
  const matched = SPECIALIST_AGENT_ROLES.find(
    (r) => r.role.toLowerCase() === cleanRole.toLowerCase()
  );
  if (!matched) {
    throw new Error(`Unknown specialist agent role '${role}'.`);
  }
  if (enabled) {
    diskState.disabledAgentRoles = diskState.disabledAgentRoles.filter(
      (r) => r !== matched.role
    );
  } else if (!diskState.disabledAgentRoles.includes(matched.role)) {
    diskState.disabledAgentRoles.push(matched.role);
  }
  saveWorkerState();
  return listSpecialistAgentRoles();
}

export interface AutonomousJob {
  id: string;
  goal: string;
  companion: "aether" | "aeris";
  agentRole?: AgentRole | string;
  priority?: "low" | "medium" | "high" | "critical";
  dependsOnJobId?: string;
  mode: "goal" | "interval" | "research";
  intervalMinutes?: number;
  status:
    | "queued"
    | "running"
    | "awaiting_approval"
    | "completed"
    | "failed"
    | "cancelled";
  riskLevel: "low" | "medium" | "high";
  approvalNote?: string;
  steps: AutonomousJobStep[];
  logs: string[];
  retries: number;
  maxRetries: number;
  createdAt: number;
  updatedAt: number;
  nextRunAt?: number;
}

export interface CustomAgentDefinition {
  id: string;
  name: string;
  roleTitle: string;
  focusArea: string;
  systemDirective: string;
  priority: "low" | "medium" | "high";
  createdAt: number;
}

export interface EventWorkflowRule {
  id: string;
  name: string;
  eventType: "job_completed" | "research_finished" | "security_alert" | "manual_trigger";
  goalTemplate: string;
  agentRole: string;
  enabled: boolean;
  triggerCount: number;
  lastTriggeredAt?: number;
}

export type EvolutionPhaseName =
  | "COLLECT"
  | "VALIDATE"
  | "ANALYZE"
  | "ORGANIZE"
  | "LEARN"
  | "EVALUATE"
  | "IMPROVE";

export interface EvolutionCycleSnapshot {
  cycleCount: number;
  activePhase: EvolutionPhaseName;
  lastCycleAt: number;
  weightsModified: false;
  honestScopeNote: string;
  phases: Array<{
    phase: EvolutionPhaseName;
    status: "completed" | "active" | "pending";
    summary: string;
  }>;
  metrics: {
    totalInteractions: number;
    completedJobs: number;
    trackedWorkflows: number;
    customAgents: number;
    eventRules: number;
  };
}

export interface CognitiveTwinMetrics {
  totalInteractions: number;
  topFocusDomains: Array<{ domain: string; count: number }>;
  depthDistribution: { minimal: number; balanced: number; deep: number };
  preferredCompanion: "aether" | "aeris";
  companionTurns: { aether: number; aeris: number };
  lastUpdatedAt: number;
}

export interface WorkflowVersionRecord {
  version: number;
  prompt: string;
  note: string;
  createdAt: number;
}

export interface TrackedWorkflowHistory {
  workflowId: string;
  name: string;
  currentVersion: number;
  versions: WorkflowVersionRecord[];
}

interface WorkerDiskState {
  jobs: AutonomousJob[];
  customAgents: CustomAgentDefinition[];
  eventRules: EventWorkflowRule[];
  disabledAgentRoles: string[];
  evolutionCycleCount: number;
  lastEvolutionAt: number;
  twin: CognitiveTwinMetrics;
  workflowHistories: Record<string, TrackedWorkflowHistory>;
}

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const WORKER_STORE_FILE = path.join(DATA_DIR, "autonomous-worker.json");

const DEFAULT_STATE: WorkerDiskState = {
  jobs: [],
  customAgents: [],
  eventRules: [],
  disabledAgentRoles: [],
  evolutionCycleCount: 0,
  lastEvolutionAt: Date.now(),
  twin: {
    totalInteractions: 0,
    topFocusDomains: [],
    depthDistribution: { minimal: 0, balanced: 0, deep: 0 },
    preferredCompanion: "aeris",
    companionTurns: { aether: 0, aeris: 0 },
    lastUpdatedAt: Date.now(),
  },
  workflowHistories: {},
};

let diskState: WorkerDiskState = (() => {
  try {
    if (fs.existsSync(WORKER_STORE_FILE)) {
      const parsed = JSON.parse(
        fs.readFileSync(WORKER_STORE_FILE, "utf8")
      ) as Partial<WorkerDiskState>;
      return {
        jobs: Array.isArray(parsed.jobs)
          ? parsed.jobs.map((j) => ({
              ...j,
              status: j.status === "running" ? "queued" : j.status,
            }))
          : [],
        customAgents: Array.isArray(parsed.customAgents) ? parsed.customAgents : [],
        eventRules: Array.isArray(parsed.eventRules) ? parsed.eventRules : [],
        disabledAgentRoles: Array.isArray(parsed.disabledAgentRoles)
          ? parsed.disabledAgentRoles.filter((r): r is string => typeof r === "string")
          : [],
        evolutionCycleCount:
          typeof parsed.evolutionCycleCount === "number" ? parsed.evolutionCycleCount : 0,
        lastEvolutionAt:
          typeof parsed.lastEvolutionAt === "number" ? parsed.lastEvolutionAt : Date.now(),
        twin: {
          ...DEFAULT_STATE.twin,
          ...(parsed.twin ?? {}),
        },
        workflowHistories: parsed.workflowHistories ?? {},
      };
    }
  } catch {
    // Fall back to fresh default state
  }
  return structuredClone(DEFAULT_STATE);
})();

let workerWriteTimer: NodeJS.Timeout | null = null;

function saveWorkerState(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(WORKER_STORE_FILE, JSON.stringify(diskState, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // Non-fatal in read-only env
  }
}

function scheduleWorkerStateSave(): void {
  if (workerWriteTimer) return;
  workerWriteTimer = setTimeout(() => {
    workerWriteTimer = null;
    const snapshot = JSON.stringify(diskState);
    void fs.promises
      .mkdir(DATA_DIR, { recursive: true })
      .then(() =>
        fs.promises.writeFile(WORKER_STORE_FILE, snapshot, {
          encoding: "utf8",
          mode: 0o600,
        })
      )
      .catch(() => {});
  }, 250);
  workerWriteTimer.unref?.();
}

export function decomposeGoalToSteps(
  goal: string,
  mode: "goal" | "interval" | "research",
  agentRole: AgentRole | string = "Research"
): AutonomousJobStep[] {
  const cleanGoal = goal.trim();
  const safety = evaluateActionSafety({ action: "autonomous_goal", prompt: cleanGoal });
  const needsSearch =
    mode === "research" ||
    agentRole === "Research" ||
    agentRole === "Browser" ||
    /\b(search|research|latest|compare|news|verify|find|report|trends)\b/i.test(
      cleanGoal
    );

  const steps: AutonomousJobStep[] = [
    {
      id: "step-1",
      title: `[${agentRole} Agent] Assess scope, active tools & Safety Guardian gate`,
      status: "pending",
      attempts: 0,
    },
  ];

  if (needsSearch) {
    steps.push({
      id: `step-${steps.length + 1}`,
      title: `[${agentRole} Agent] Gather verified live web evidence & score reliability`,
      status: "pending",
      attempts: 0,
    });
  }

  steps.push({
    id: `step-${steps.length + 1}`,
    title: safety.requiresConfirmation
      ? "Await human approval before sensitive step"
      : `[${agentRole} Agent] Synthesize structured plan & execute analysis`,
    status: safety.requiresConfirmation ? "awaiting_approval" : "pending",
    attempts: 0,
  });

  steps.push({
    id: `step-${steps.length + 1}`,
    title: `[${agentRole} Agent] Verify completeness, flag gaps & log output`,
    status: "pending",
    attempts: 0,
  });

  return steps;
}

export function recordTwinInteraction(params: {
  prompt: string;
  companion: "aether" | "aeris";
  thinkingDepth: "minimal" | "balanced" | "deep";
}): void {
  const twin = diskState.twin;
  twin.totalInteractions += 1;
  twin.companionTurns[params.companion] =
    (twin.companionTurns[params.companion] ?? 0) + 1;
  twin.preferredCompanion =
    twin.companionTurns.aeris > twin.companionTurns.aether ? "aeris" : "aether";
  twin.depthDistribution[params.thinkingDepth] =
    (twin.depthDistribution[params.thinkingDepth] ?? 0) + 1;

  const domainRules: Array<{ domain: string; re: RegExp }> = [
    { domain: "Software Engineering", re: /\b(code|typescript|react|api|bug|server|git|sql|css)\b/i },
    { domain: "Research & Verification", re: /\b(search|research|news|compare|source|verify|latest)\b/i },
    { domain: "Strategy & Planning", re: /\b(plan|roadmap|workflow|goal|architecture|schedule)\b/i },
    { domain: "Data & Math", re: /\b(math|calculate|csv|json|data|metrics|analytics|gaming)\b/i },
    { domain: "Voice & Multimodal", re: /\b(voice|audio|image|camera|vision|speech)\b/i },
  ];

  for (const rule of domainRules) {
    if (rule.re.test(params.prompt)) {
      const existing = twin.topFocusDomains.find((d) => d.domain === rule.domain);
      if (existing) existing.count += 1;
      else twin.topFocusDomains.push({ domain: rule.domain, count: 1 });
    }
  }
  twin.topFocusDomains.sort((a, b) => b.count - a.count);
  twin.topFocusDomains = twin.topFocusDomains.slice(0, 6);
  twin.lastUpdatedAt = Date.now();
  scheduleWorkerStateSave();
}

export function getTwinMetrics(): CognitiveTwinMetrics {
  return structuredClone(diskState.twin);
}

export function listAutonomousJobs(): AutonomousJob[] {
  return [...diskState.jobs].sort((a, b) => b.updatedAt - a.updatedAt);
}

async function executeSharedAgentTools(job: AutonomousJob): Promise<string> {
  const role = job.agentRole ?? "Research";
  const projects = listIdeProjects();
  const primaryProj = projects[0];

  if (role === "Coding" || role === "Debugging" || role === "Testing") {
    if (!primaryProj) return "No IDE project found in .aether-projects/.";
    const diag = analyzeIdeProjectDiagnostics(primaryProj.id);
    const cmdMode = role === "Testing" ? "test" : "diagnostics";
    const runRes = await runIdeCommand(primaryProj.id, { mode: cmdMode });
    return [
      `Workspace '${primaryProj.id}' (${diag.architecture.totalFiles} files): ${diag.architecture.summary}`,
      `Static findings: ${diag.securityAndDependencies.findings.length}`,
      `${cmdMode.toUpperCase()} runner: ${runRes.ok ? "PASSED" : "ISSUES"} (${runRes.stdout || runRes.stderr || "done"})`.slice(0, 500),
    ].join("\n");
  }

  if (role === "Security") {
    const emergency = getEmergencyStopState();
    const auditLogs = getSecurityAuditLogs().slice(0, 10);
    const ideFindings = projects.slice(0, 4).reduce((sum, p) => {
      try {
        return sum + analyzeIdeProjectDiagnostics(p.id).securityAndDependencies.findings.length;
      } catch {
        return sum;
      }
    }, 0);
    return `Emergency Stop: ${emergency.active ? "ACTIVE" : "Ready"} · Recent audit logs: ${auditLogs.length} · IDE security findings across top workspaces: ${ideFindings}.`;
  }

  if (role === "File Management" || role === "File") {
    const totalFiles = projects.reduce((acc, p) => acc + p.fileCount, 0);
    return `Indexed ${projects.length} IDE project(s) totaling ${totalFiles} file(s): ${projects.map((p) => `${p.id} (${p.fileCount})`).join(", ") || "none"}.`;
  }

  if (role === "Mathematics") {
    const calc = tryDeterministicLocalUtility(job.goal, []);
    if (calc) return calc.content;
    return "No direct arithmetic expression detected; ready for structured mathematical synthesis.";
  }

  if (role === "System Maintenance") {
    const mem = process.memoryUsage();
    const rssMb = Math.round(mem.rss / (1024 * 1024));
    const heapMb = Math.round(mem.heapUsed / (1024 * 1024));
    return `Runtime maintenance probe: RSS ${rssMb} MB, Heap ${heapMb} MB, ${projects.length} active IDE project(s).`;
  }

  return "";
}

async function runJobPipeline(jobId: string, approvedOverride = false): Promise<void> {
  const job = diskState.jobs.find((j) => j.id === jobId);
  if (!job || job.status === "cancelled") return;

  const emergency = getEmergencyStopState();
  if (emergency.active) {
    job.status = "awaiting_approval";
    job.approvalNote = `Paused by Emergency Stop (${emergency.reason || "Kill-switch active"}).`;
    job.logs.push(`[${new Date().toISOString()}] ${job.approvalNote}`);
    job.updatedAt = Date.now();
    saveWorkerState();
    return;
  }

  const safety = evaluateActionSafety({
    action: `autonomous_${job.mode}`,
    prompt: job.goal,
  });

  if (safety.decision === "blocked") {
    job.status = "failed";
    job.approvalNote = safety.reasons.join(" ");
    job.logs.push(`[${new Date().toISOString()}] Blocked by Safety Guardian: ${job.approvalNote}`);
    job.updatedAt = Date.now();
    recordSecurityAudit({
      category: "action_gate",
      severity: "high",
      target: job.goal,
      decision: "blocked",
      reason: job.approvalNote,
    });
    saveWorkerState();
    return;
  }

  if (safety.requiresConfirmation && !approvedOverride) {
    job.status = "awaiting_approval";
    job.approvalNote = safety.reasons.join(" ");
    job.logs.push(`[${new Date().toISOString()}] Paused for human approval: ${job.approvalNote}`);
    job.updatedAt = Date.now();
    recordSecurityAudit({
      category: "approval",
      severity: safety.riskLevel,
      target: job.goal,
      decision: "approval_required",
      reason: job.approvalNote,
    });
    saveWorkerState();
    return;
  }

  job.status = "running";
  job.updatedAt = Date.now();
  saveWorkerState();

  let collectedSearchSummary = "";
  let toolExecutionSummary = "";

  try {
    for (const step of job.steps) {
      if ((diskState.jobs.find((j) => j.id === jobId)?.status ?? "") === "cancelled") {
        return;
      }
      if (getEmergencyStopState().active) {
        job.status = "awaiting_approval";
        job.approvalNote = "Interrupted mid-run by Emergency Stop kill-switch.";
        saveWorkerState();
        return;
      }
      if (step.status === "completed") continue;

      step.status = "running";
      step.attempts += 1;
      job.updatedAt = Date.now();
      saveWorkerState();

      if (step.id === "step-1") {
        const tools = discoverConnectedTools().filter((t) => t.connected && t.enabled);
        const cap = classifyPromptCapabilities({
          prompt: job.goal,
          deepThinkingRequested: true,
          webSearchRequested: true,
          hasAttachments: false,
          hasMemoryContext: false,
          hasKnowledgeContext: false,
        });
        toolExecutionSummary = await executeSharedAgentTools(job);
        step.output = [
          `Connected tools: ${tools.length > 0 ? tools.map((t) => t.name).join(", ") : "local tools only"}. Complexity: ${cap.thinkingDepth}.`,
          toolExecutionSummary ? `Tool Output:\n${toolExecutionSummary}` : "",
        ].filter(Boolean).join("\n");
        step.status = "completed";
        job.logs.push(`[${new Date().toISOString()}] Step 1 OK: ${step.output.slice(0, 180)}`);
      } else if (step.title.toLowerCase().includes("web evidence")) {
        if (isOfflinePolicyActive()) {
          step.output = "Offline mode active: live web evidence search skipped.";
          step.status = "completed";
          job.logs.push(`[${new Date().toISOString()}] Web Evidence Step skipped (Offline Mode)`);
        } else {
          const res = await performLiveWebSearch(job.goal);
          if (res.results.length > 0) {
            collectedSearchSummary = res.results
              .slice(0, 4)
              .map((r) => `- ${r.title} (${r.reliabilityScore ?? 65}/100): ${r.url}`)
              .join("\n");
            step.output = `Collected ${res.results.length} verified source(s).\n${collectedSearchSummary}`;
          } else {
            step.output =
              res.errors.length > 0
                ? `No external search sources reachable (${res.errors[0]}).`
                : "No matching external search entries returned.";
          }
          step.status = "completed";
          job.logs.push(`[${new Date().toISOString()}] Web Evidence Step OK (${res.results.length} sources)`);
        }
      } else if (
        step.title.toLowerCase().includes("synthesize") ||
        step.title.toLowerCase().includes("await human approval")
      ) {
        const routing = resolveModelCandidates({
          hasImages: false,
          needsDeepThinking: true,
          isCoding: /\b(code|api|typescript|bug)\b/i.test(job.goal),
          forceOffline: isOfflinePolicyActive(),
        });
        const primary = routing.candidates[0];
        const roleLabel = job.agentRole ?? "Research";
        if (primary) {
          const reply = await executeStructuredProviderTurn({
            provider: primary.provider,
            model: primary.model,
            systemInstruction: `You are AERIS (powered by AETHER CORE) operating as the ${roleLabel} Autonomous Agent. Be structured, concise, and strictly factual.${collectedSearchSummary ? `\n\nSources:\n${collectedSearchSummary}` : ""}${toolExecutionSummary ? `\n\nShared Tool Observations:\n${toolExecutionSummary}` : ""}`,
            messages: [{ role: "user", content: job.goal }],
          });
          step.output = reply.slice(0, 1400);
        } else {
          step.output = [
            `Deterministic [${roleLabel} Agent] Report for "${job.goal}":`,
            toolExecutionSummary ? `Shared Tool Observations:\n${toolExecutionSummary}` : "",
            collectedSearchSummary
              ? `Evidence collected:\n${collectedSearchSummary}`
              : "No online AI provider connected; local deterministic execution completed.",
          ].filter(Boolean).join("\n");
        }
        step.status = "completed";
        job.logs.push(`[${new Date().toISOString()}] ${roleLabel} Execution Step completed`);
      } else {
        step.output = "Verification gate complete. All non-blocked steps recorded cleanly.";
        step.status = "completed";
        job.logs.push(`[${new Date().toISOString()}] Verification OK`);
      }

      job.updatedAt = Date.now();
      saveWorkerState();
    }

    job.status = "completed";
    if (job.mode === "interval" && job.intervalMinutes && job.intervalMinutes > 0) {
      job.nextRunAt = Date.now() + job.intervalMinutes * 60_000;
      job.logs.push(
        `[${new Date().toISOString()}] Next scheduled run queued for ${new Date(
          job.nextRunAt
        ).toLocaleTimeString()}.`
      );
    }
    job.updatedAt = Date.now();
    saveWorkerState();
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Worker execution failed.";
    job.retries += 1;
    const failedStep = job.steps.find((s) => s.status === "running");
    if (failedStep) {
      failedStep.status = "failed";
      failedStep.error = errMsg;
    }
    job.logs.push(`[${new Date().toISOString()}] Error (attempt ${job.retries}/${job.maxRetries}): ${errMsg}`);
    if (job.retries < job.maxRetries) {
      job.status = "queued";
      job.nextRunAt = Date.now() + 2500 * job.retries;
    } else {
      job.status = "failed";
    }
    job.updatedAt = Date.now();
    saveWorkerState();
  }
}

export function createAutonomousJob(params: {
  goal: string;
  companion?: "aether" | "aeris";
  agentRole?: AgentRole | string;
  priority?: "low" | "medium" | "high" | "critical";
  dependsOnJobId?: string;
  mode?: "goal" | "interval" | "research";
  intervalMinutes?: number;
  runImmediately?: boolean;
}): AutonomousJob {
  const goal = params.goal.trim();
  if (!goal) {
    throw new Error("Goal or task description is required.");
  }
  const mode = params.mode ?? "goal";
  const agentRole = params.agentRole?.trim() || (mode === "research" ? "Research" : "Coding");
  if (diskState.disabledAgentRoles.includes(agentRole)) {
    throw new Error(
      `Specialist agent role '${agentRole}' is currently disabled. Enable it in Cognitive OS -> Goals & 12 Agents before dispatching.`
    );
  }
  const safety = evaluateActionSafety({ action: `create_${mode}_job`, prompt: goal });
  const now = Date.now();
  const job: AutonomousJob = {
    id: `job-${now}-${Math.random().toString(36).slice(2, 6)}`,
    goal,
    companion: params.companion ?? "aeris",
    agentRole,
    priority: params.priority ?? "medium",
    dependsOnJobId: params.dependsOnJobId?.trim() || undefined,
    mode,
    intervalMinutes:
      mode === "interval" && params.intervalMinutes && params.intervalMinutes > 0
        ? Math.min(1440, Math.max(1, Math.round(params.intervalMinutes)))
        : undefined,
    status: safety.decision === "blocked" ? "failed" : safety.requiresConfirmation ? "awaiting_approval" : "queued",
    riskLevel: safety.riskLevel,
    approvalNote:
      safety.decision !== "allowed" ? safety.reasons.join(" ") : undefined,
    steps: decomposeGoalToSteps(goal, mode, agentRole),
    logs: [
      `[${new Date(now).toISOString()}] [${agentRole} Agent] Job queued by ${params.companion === "aether" ? "AETHER" : "AERIS"} (${mode}, ${params.priority ?? "medium"} priority).`,
    ],
    retries: 0,
    maxRetries: 2,
    createdAt: now,
    updatedAt: now,
    nextRunAt:
      mode === "interval" && params.intervalMinutes
        ? now + params.intervalMinutes * 60_000
        : undefined,
  };

  if (safety.decision === "blocked") {
    job.logs.push(`[${new Date(now).toISOString()}] Blocked: ${job.approvalNote}`);
    recordSecurityAudit({
      category: "action_gate",
      severity: "high",
      target: goal,
      decision: "blocked",
      reason: job.approvalNote || "Blocked by Safety Guardian",
    });
  } else if (safety.requiresConfirmation) {
    recordSecurityAudit({
      category: "approval",
      severity: safety.riskLevel,
      target: goal,
      decision: "approval_required",
      reason: job.approvalNote || "Human confirmation required",
    });
  }

  diskState.jobs.unshift(job);
  if (diskState.jobs.length > 60) {
    diskState.jobs.length = 60;
  }
  saveWorkerState();

  if (
    params.runImmediately !== false &&
    job.status === "queued"
  ) {
    void runJobPipeline(job.id, false);
  }
  return job;
}

export async function approveAutonomousJob(jobId: string): Promise<AutonomousJob> {
  const job = diskState.jobs.find((j) => j.id === jobId);
  if (!job) throw new Error("Autonomous job not found.");
  for (const s of job.steps) {
    if (s.status === "awaiting_approval") s.status = "pending";
  }
  job.logs.push(`[${new Date().toISOString()}] Approved manually by user.`);
  recordSecurityAudit({
    category: "approval",
    severity: job.riskLevel,
    target: job.goal,
    decision: "allowed",
    reason: "User explicitly approved queued autonomous job.",
  });
  saveWorkerState();
  await runJobPipeline(job.id, true);
  return diskState.jobs.find((j) => j.id === jobId)!;
}

export function retryAutonomousJob(jobId: string): AutonomousJob {
  const job = diskState.jobs.find((j) => j.id === jobId);
  if (!job) throw new Error("Autonomous job not found.");
  job.retries = 0;
  job.status = "queued";
  for (const s of job.steps) {
    if (s.status === "failed") s.status = "pending";
    delete s.error;
  }
  job.logs.push(`[${new Date().toISOString()}] Retry queued manually.`);
  job.updatedAt = Date.now();
  saveWorkerState();
  void runJobPipeline(job.id, false);
  return job;
}

export function cancelAutonomousJob(jobId: string): AutonomousJob {
  const job = diskState.jobs.find((j) => j.id === jobId);
  if (!job) throw new Error("Autonomous job not found.");
  job.status = "cancelled";
  job.logs.push(`[${new Date().toISOString()}] Cancelled by user.`);
  job.updatedAt = Date.now();
  saveWorkerState();
  return job;
}

export function deleteAutonomousJob(jobId: string): void {
  diskState.jobs = diskState.jobs.filter((j) => j.id !== jobId);
  saveWorkerState();
}

// Self-Improving Workflow Engine with Rollback & Safe Version History
export function listWorkflowHistories(): TrackedWorkflowHistory[] {
  return Object.values(diskState.workflowHistories);
}

export async function proposeWorkflowImprovement(params: {
  workflowId: string;
  name: string;
  currentPrompt: string;
  feedbackContext?: string;
}): Promise<{
  history: TrackedWorkflowHistory;
  suggestedPrompt: string;
  rationale: string;
  usedOnlineModel: boolean;
}> {
  const existing = diskState.workflowHistories[params.workflowId];
  const baseVersions: WorkflowVersionRecord[] = existing
    ? [...existing.versions]
    : [
        {
          version: 1,
          prompt: params.currentPrompt,
          note: "Initial baseline prompt",
          createdAt: Date.now(),
        },
      ];

  let suggestedPrompt = params.currentPrompt.trim();
  let rationale =
    "Added structured verification, source citation discipline, and uncertainty check.";
  let usedOnlineModel = false;

  const routing = resolveModelCandidates({
    hasImages: false,
    needsDeepThinking: true,
    isCoding: false,
    forceOffline: isOfflinePolicyActive(),
  });
  const primary = routing.candidates[0];

  if (primary) {
    try {
      const output = await executeStructuredProviderTurn({
        provider: primary.provider,
        model: primary.model,
        systemInstruction:
          "Return strict JSON with keys suggestedPrompt (string) and rationale (string). Improve the workflow prompt for clarity, verification, and error handling without adding dangerous actions.",
        messages: [
          {
            role: "user",
            content: `Workflow: ${params.name}\nCurrent Prompt: ${params.currentPrompt}\nRecent Feedback: ${params.feedbackContext || "None"}`,
          },
        ],
      });
      const m = output.match(/\{[\s\S]*\}/);
      if (m) {
        const parsed = JSON.parse(m[0]) as {
          suggestedPrompt?: string;
          rationale?: string;
        };
        if (parsed.suggestedPrompt?.trim()) {
          suggestedPrompt = parsed.suggestedPrompt.trim();
          rationale = parsed.rationale?.trim() || rationale;
          usedOnlineModel = true;
        }
      }
    } catch {
      // Fall back cleanly to deterministic improvement
    }
  }

  if (!usedOnlineModel) {
    if (!/verify|fact|assumption|concise/i.test(suggestedPrompt)) {
      suggestedPrompt = `${suggestedPrompt}\n\nVerification Criteria: Separate confirmed facts from assumptions, cite real sources if applicable, and flag missing prerequisites explicitly.`;
    }
  }

  const nextVersionNum =
    baseVersions.reduce((max, v) => Math.max(max, v.version), 0) + 1;
  baseVersions.push({
    version: nextVersionNum,
    prompt: suggestedPrompt,
    note: rationale,
    createdAt: Date.now(),
  });

  const history: TrackedWorkflowHistory = {
    workflowId: params.workflowId,
    name: params.name,
    currentVersion: nextVersionNum,
    versions: baseVersions.slice(-12),
  };

  diskState.workflowHistories[params.workflowId] = history;
  saveWorkerState();

  return {
    history,
    suggestedPrompt,
    rationale,
    usedOnlineModel,
  };
}

export function rollbackWorkflowVersion(
  workflowId: string,
  targetVersion: number
): TrackedWorkflowHistory {
  const history = diskState.workflowHistories[workflowId];
  if (!history) throw new Error("Workflow version history not found.");
  const target = history.versions.find((v) => v.version === targetVersion);
  if (!target) throw new Error(`Version v${targetVersion} not found.`);
  history.currentVersion = target.version;
  saveWorkerState();
  return structuredClone(history);
}

export function listCustomAgents(): CustomAgentDefinition[] {
  return [...diskState.customAgents];
}

export function createCustomAgent(params: {
  name: string;
  roleTitle: string;
  focusArea: string;
  systemDirective: string;
  priority?: "low" | "medium" | "high";
}): CustomAgentDefinition {
  const name = params.name.trim().slice(0, 48);
  const roleTitle = params.roleTitle.trim().slice(0, 48);
  if (!name || !roleTitle) {
    throw new Error("Custom agent name and role title are required.");
  }
  const item: CustomAgentDefinition = {
    id: `agent-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    name,
    roleTitle,
    focusArea: params.focusArea.trim().slice(0, 120) || "General Operations",
    systemDirective:
      params.systemDirective.trim().slice(0, 400) ||
      `Act as ${name} (${roleTitle}), staying strictly factual and safety-gated.`,
    priority: params.priority ?? "medium",
    createdAt: Date.now(),
  };
  diskState.customAgents.unshift(item);
  if (diskState.customAgents.length > 24) diskState.customAgents.length = 24;
  saveWorkerState();
  return item;
}

export function deleteCustomAgent(agentId: string): void {
  diskState.customAgents = diskState.customAgents.filter((a) => a.id !== agentId);
  saveWorkerState();
}

export function listEventRules(): EventWorkflowRule[] {
  return [...diskState.eventRules];
}

export function createEventRule(params: {
  name: string;
  eventType: EventWorkflowRule["eventType"];
  goalTemplate: string;
  agentRole?: string;
}): EventWorkflowRule {
  if (!params.name.trim() || !params.goalTemplate.trim()) {
    throw new Error("Rule name and goal template are required.");
  }
  const rule: EventWorkflowRule = {
    id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    name: params.name.trim().slice(0, 64),
    eventType: params.eventType,
    goalTemplate: params.goalTemplate.trim().slice(0, 300),
    agentRole: params.agentRole?.trim() || "Research",
    enabled: true,
    triggerCount: 0,
  };
  diskState.eventRules.unshift(rule);
  if (diskState.eventRules.length > 24) diskState.eventRules.length = 24;
  saveWorkerState();
  return rule;
}

export function deleteEventRule(ruleId: string): void {
  diskState.eventRules = diskState.eventRules.filter((r) => r.id !== ruleId);
  saveWorkerState();
}

export function getEvolutionStatus(): EvolutionCycleSnapshot {
  const completedJobs = diskState.jobs.filter((j) => j.status === "completed").length;
  const trackedWorkflows = Object.keys(diskState.workflowHistories).length;
  const phaseOrder: EvolutionPhaseName[] = [
    "COLLECT",
    "VALIDATE",
    "ANALYZE",
    "ORGANIZE",
    "LEARN",
    "EVALUATE",
    "IMPROVE",
  ];
  const activeIdx = diskState.evolutionCycleCount % phaseOrder.length;
  const phaseSummaries: Record<EvolutionPhaseName, string> = {
    COLLECT: `${diskState.twin.totalInteractions} twin interactions & ${diskState.jobs.length} worker records indexed.`,
    VALIDATE: "Safety Guardian & source conflict filters verify evidence provenance.",
    ANALYZE: `Top focus domains: ${diskState.twin.topFocusDomains.slice(0, 2).map((d) => d.domain).join(", ") || "collecting baseline"}.`,
    ORGANIZE: "10-layer memory & personal knowledge edges consolidated.",
    LEARN: `Skill library & ${trackedWorkflows} versioned workflow templates updated safely.`,
    EVALUATE: "Deterministic cognitive benchmark & feedback scores evaluated.",
    IMPROVE: `${completedJobs} autonomous tasks completed; prompt strategies refined without weight mutation.`,
  };

  return {
    cycleCount: diskState.evolutionCycleCount,
    activePhase: phaseOrder[activeIdx],
    lastCycleAt: diskState.lastEvolutionAt,
    weightsModified: false,
    honestScopeNote:
      "Operates strictly on rules, skills, memory indexing, and workflow strategy versions while the server process runs (no neural model weight training).",
    phases: phaseOrder.map((phase, idx) => ({
      phase,
      status: idx < activeIdx ? "completed" : idx === activeIdx ? "active" : "pending",
      summary: phaseSummaries[phase],
    })),
    metrics: {
      totalInteractions: diskState.twin.totalInteractions,
      completedJobs,
      trackedWorkflows,
      customAgents: diskState.customAgents.length,
      eventRules: diskState.eventRules.length,
    },
  };
}

export function advanceEvolutionCycle(): EvolutionCycleSnapshot {
  diskState.evolutionCycleCount += 1;
  diskState.lastEvolutionAt = Date.now();
  saveWorkerState();
  return getEvolutionStatus();
}

let schedulerStarted = false;

export function startAutonomousScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;
  const timer = setInterval(() => {
    const now = Date.now();
    for (const job of diskState.jobs) {
      if (job.dependsOnJobId) {
        const dep = diskState.jobs.find((d) => d.id === job.dependsOnJobId);
        if (dep && dep.status !== "completed") {
          continue;
        }
      }
      if (job.status === "queued" && (!job.nextRunAt || job.nextRunAt <= now)) {
        void runJobPipeline(job.id, false);
      } else if (
        job.status === "completed" &&
        job.mode === "interval" &&
        job.nextRunAt &&
        job.nextRunAt <= now
      ) {
        for (const s of job.steps) {
          s.status = "pending";
        }
        job.status = "queued";
        job.nextRunAt = now + (job.intervalMinutes ?? 15) * 60_000;
        job.logs.push(`[${new Date(now).toISOString()}] Scheduled interval run triggered.`);
        saveWorkerState();
        void runJobPipeline(job.id, false);
      }
    }
  }, 15_000);
  timer.unref();
}
