import fs from "node:fs";
import path from "node:path";
import { createSkill, listSkills } from "./learningEngine.ts";
import { runModuleHealthDiagnostics } from "./selfHealing.ts";

export type InnovationStatus =
  | "proposed"
  | "experimenting"
  | "validated"
  | "rejected"
  | "promoted_to_skill";

export interface InnovationExperiment {
  id: string;
  hypothesis: string;
  outcome: "pass" | "inconclusive" | "fail";
  notes: string;
  measuredAt: number;
}

export interface InnovationRecord {
  id: string;
  title: string;
  domain: "communication" | "reasoning" | "architecture" | "voice" | "automation" | "security";
  problemStatement: string;
  proposedArchitecture: string;
  feasibilityScore: number; // 0..100
  noveltyScore: number; // 0..100
  limitations: string[];
  status: InnovationStatus;
  experiments: InnovationExperiment[];
  promotedSkillId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface InnovationSummary {
  total: number;
  proposed: number;
  experimenting: number;
  validated: number;
  promotedToSkill: number;
  lastUpdatedAt: number | null;
}

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const INNOVATION_FILE = path.join(DATA_DIR, "innovation-engine.json");
const MAX_INNOVATIONS = 120;

let cachedInnovations: InnovationRecord[] | null = null;

function seedDefaultInnovations(): InnovationRecord[] {
  const now = Date.now();
  return [
    {
      id: "inn-adaptive-ttfb-router",
      title: "TTFB-Weighted Adaptive Provider Routing",
      domain: "architecture",
      problemStatement:
        "Static provider priority ignores real-time provider tail latency and first-byte stalls.",
      proposedArchitecture:
        "Track rolling exponential averages of first-byte time (TTFT) and error rate in Model Router, using a 15s TTFB watchdog to fail over before full-stream timeouts.",
      feasibilityScore: 92,
      noveltyScore: 78,
      limitations: [
        "Cold-start telemetry resets after server restart unless persisted.",
        "Only improves latency when multiple providers are connected in Auto mode.",
      ],
      status: "validated",
      experiments: [
        {
          id: "exp-ttfb-1",
          hypothesis: "15s TTFB watchdog reduces silent hangs without breaking long streams.",
          outcome: "pass",
          notes: "Watchdog clears immediately on first SSE chunk or thought delta.",
          measuredAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "inn-multilingual-scaffolding",
      title: "Adaptive Hinglish-to-English Conversational Scaffolding",
      domain: "communication",
      problemStatement:
        "Learners practicing English often abandon rigid grammar quizzes when asking casual questions.",
      proposedArchitecture:
        "Separate direct Q&A from explicit practice sessions; provide bite-sized practical examples with natural Hinglish explanations unless strict correction mode is asked.",
      feasibilityScore: 90,
      noveltyScore: 81,
      limitations: [
        "Local deterministic mode has smaller phrase coverage than connected cloud LLMs.",
      ],
      status: "validated",
      experiments: [],
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function loadInnovations(): InnovationRecord[] {
  if (cachedInnovations) return cachedInnovations;
  try {
    if (fs.existsSync(INNOVATION_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(INNOVATION_FILE, "utf8")) as {
        innovations?: InnovationRecord[];
      };
      if (Array.isArray(parsed.innovations) && parsed.innovations.length > 0) {
        cachedInnovations = parsed.innovations;
        return cachedInnovations;
      }
    }
  } catch {
    // Fall back cleanly
  }
  cachedInnovations = seedDefaultInnovations();
  return cachedInnovations;
}

function persistInnovations(items: InnovationRecord[]): void {
  cachedInnovations = items.slice(0, MAX_INNOVATIONS);
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(
      INNOVATION_FILE,
      JSON.stringify({ innovations: cachedInnovations }, null, 2),
      { encoding: "utf8", mode: 0o600 }
    );
  } catch {
    // Ignore non-writable FS edge cases
  }
}

function tokenizeText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

function computeNoveltyAgainstExisting(title: string, problem: string): number {
  const incoming = new Set(tokenizeText(`${title} ${problem}`));
  if (incoming.size === 0) return 50;
  const existingTexts = [
    ...loadInnovations().map((i) => `${i.title} ${i.problemStatement}`),
    ...listSkills().map((s) => `${s.name} ${s.description}`),
  ];
  let maxOverlap = 0;
  for (const raw of existingTexts) {
    const tokens = tokenizeText(raw);
    if (tokens.length === 0) continue;
    const hits = tokens.filter((t) => incoming.has(t)).length;
    const ratio = hits / Math.max(incoming.size, tokens.length);
    if (ratio > maxOverlap) maxOverlap = ratio;
  }
  return Math.max(15, Math.min(98, Math.round((1 - maxOverlap) * 100)));
}

export function listInnovations(): InnovationRecord[] {
  return [...loadInnovations()].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getInnovationSummary(): InnovationSummary {
  const items = loadInnovations();
  let proposed = 0;
  let experimenting = 0;
  let validated = 0;
  let promotedToSkill = 0;
  let lastUpdatedAt: number | null = null;
  for (const item of items) {
    if (item.status === "proposed") proposed++;
    else if (item.status === "experimenting") experimenting++;
    else if (item.status === "validated") validated++;
    else if (item.status === "promoted_to_skill") promotedToSkill++;
    if (!lastUpdatedAt || item.updatedAt > lastUpdatedAt) {
      lastUpdatedAt = item.updatedAt;
    }
  }
  return {
    total: items.length,
    proposed,
    experimenting,
    validated,
    promotedToSkill,
    lastUpdatedAt,
  };
}

export function createInnovationProposal(input: {
  title: string;
  domain?: InnovationRecord["domain"];
  problemStatement: string;
  proposedArchitecture: string;
  feasibilityScore?: number;
  limitations?: string[];
}): { record: InnovationRecord; duplicateOf?: string } {
  const title = input.title.trim().slice(0, 140);
  const problemStatement = input.problemStatement.trim().slice(0, 600);
  const proposedArchitecture = input.proposedArchitecture.trim().slice(0, 1200);
  if (!title || !problemStatement || !proposedArchitecture) {
    throw new Error("Title, problemStatement, and proposedArchitecture are required.");
  }

  const existing = loadInnovations();
  const normTitle = title.toLowerCase();
  const duplicate = existing.find((item) => item.title.trim().toLowerCase() === normTitle);
  if (duplicate) {
    return { record: duplicate, duplicateOf: duplicate.id };
  }

  const noveltyScore = computeNoveltyAgainstExisting(title, problemStatement);
  const feasibilityScore = Math.max(
    10,
    Math.min(100, Math.round(Number(input.feasibilityScore ?? 78)))
  );
  const limitations = Array.isArray(input.limitations) && input.limitations.length > 0
    ? input.limitations.map((l) => String(l).trim().slice(0, 220)).filter(Boolean).slice(0, 6)
    : ["Requires explicit human review and regression testing before rollout."];

  const now = Date.now();
  const record: InnovationRecord = {
    id: `inn-${now}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    domain: input.domain ?? "architecture",
    problemStatement,
    proposedArchitecture,
    feasibilityScore,
    noveltyScore,
    limitations,
    status: "proposed",
    experiments: [],
    createdAt: now,
    updatedAt: now,
  };

  persistInnovations([record, ...existing]);
  return { record };
}

export function discoverInnovationsFromSignals(seedFocus?: string): InnovationRecord[] {
  const health = runModuleHealthDiagnostics();
  const skills = listSkills();
  const created: InnovationRecord[] = [];
  const focus = (seedFocus || "").trim();

  if (focus) {
    const res = createInnovationProposal({
      title: `Targeted Design: ${focus.slice(0, 80)}`,
      domain: /voice|tts|speech/i.test(focus)
        ? "voice"
        : /security|auth|vault/i.test(focus)
        ? "security"
        : /chat|english|lang|teach/i.test(focus)
        ? "communication"
        : "architecture",
      problemStatement: `Explore measurable capability improvements around "${focus}".`,
      proposedArchitecture:
        "Design a modular interface behind existing Central Brain boundaries with unit tests, latency benchmarks, and explicit error fallbacks.",
      feasibilityScore: 80,
      limitations: [
        "Proposal stage only — requires implementation PR and verified test coverage.",
      ],
    });
    if (!res.duplicateOf) created.push(res.record);
  }

  const weakModules = health.checks.filter((m) => m.status !== "healthy");
  for (const mod of weakModules.slice(0, 2)) {
    const res = createInnovationProposal({
      title: `Resilience Upgrade for ${mod.module}`,
      domain: "security",
      problemStatement: `Diagnostics flagged ${mod.module} as ${mod.status}: ${mod.detail}`,
      proposedArchitecture:
        "Add circuit-breaker health check, schema recovery fallback, and automated regression test coverage.",
      feasibilityScore: 86,
      limitations: [
        "Requires isolated test fixtures before mutating persistent module stores.",
      ],
    });
    if (!res.duplicateOf) created.push(res.record);
  }

  if (!skills.some((s) => /voice|tts/i.test(s.name))) {
    const res = createInnovationProposal({
      title: "Cross-Lingual Prosody Chunking Blueprint",
      domain: "voice",
      problemStatement:
        "Long multilingual responses delay initial audio playback when synthesized as a single block.",
      proposedArchitecture:
        "Split text at clause boundaries, synthesize chunk 0 immediately, prefetch chunk 1 in parallel, and cancel via AbortController on barge-in.",
      feasibilityScore: 91,
      limitations: [
        "Requires stable sentence boundary detection across Devanagari, Latin, and CJK punctuation.",
      ],
    });
    if (!res.duplicateOf) created.push(res.record);
  }

  return created;
}

export function updateInnovationRecord(
  id: string,
  patch: {
    status?: InnovationStatus;
    experiment?: { hypothesis: string; outcome: "pass" | "inconclusive" | "fail"; notes: string };
  }
): InnovationRecord {
  const existing = loadInnovations();
  const idx = existing.findIndex((i) => i.id === id);
  if (idx < 0) {
    throw new Error("Innovation record not found.");
  }
  const current = existing[idx];
  const now = Date.now();
  const nextExperiments = patch.experiment
    ? [
        ...current.experiments,
        {
          id: `exp-${now}-${Math.random().toString(36).slice(2, 5)}`,
          hypothesis: patch.experiment.hypothesis.trim().slice(0, 240),
          outcome: patch.experiment.outcome,
          notes: patch.experiment.notes.trim().slice(0, 400),
          measuredAt: now,
        },
      ].slice(-20)
    : current.experiments;

  const updated: InnovationRecord = {
    ...current,
    status: patch.status ?? current.status,
    experiments: nextExperiments,
    updatedAt: now,
  };
  const nextList = [...existing];
  nextList[idx] = updated;
  persistInnovations(nextList);
  return updated;
}

export function promoteInnovationToSkill(id: string): {
  innovation: InnovationRecord;
  skillId: string;
} {
  const existing = loadInnovations();
  const idx = existing.findIndex((i) => i.id === id);
  if (idx < 0) {
    throw new Error("Innovation record not found.");
  }
  const current = existing[idx];
  const skill = createSkill({
    name: current.title,
    category:
      current.domain === "communication"
        ? "prompt"
        : current.domain === "architecture" || current.domain === "security"
        ? "code"
        : "workflow",
    description: current.problemStatement,
    content: `${current.proposedArchitecture}\n\nKnown Limitations:\n- ${current.limitations.join("\n- ")}`,
  });
  const updated: InnovationRecord = {
    ...current,
    status: "promoted_to_skill",
    promotedSkillId: skill.id,
    updatedAt: Date.now(),
  };
  const nextList = [...existing];
  nextList[idx] = updated;
  persistInnovations(nextList);
  return { innovation: updated, skillId: skill.id };
}
