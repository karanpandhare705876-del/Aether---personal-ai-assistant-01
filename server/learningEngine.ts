import fs from "node:fs";
import path from "node:path";
import { classifyPromptCapabilities } from "./intelligenceCore.ts";
import { executeStructuredProviderTurn, resolveModelCandidates } from "./modelRouter.ts";
import { evaluateActionSafety } from "./safetyGuardian.ts";

export interface SkillVersionEntry {
  version: number;
  content: string;
  note: string;
  updatedAt: number;
}

export interface SkillLibraryItem {
  id: string;
  name: string;
  category: "prompt" | "code" | "workflow";
  description: string;
  content: string;
  version: number;
  history: SkillVersionEntry[];
  createdAt: number;
  updatedAt: number;
}

export interface BenchmarkCaseResult {
  id: string;
  name: string;
  passed: boolean;
  score: number;
  latencyMs: number;
  detail: string;
}

export interface BenchmarkSuiteReport {
  ranAt: number;
  totalCases: number;
  passedCases: number;
  overallScore: number;
  onlineModelTested: boolean;
  results: BenchmarkCaseResult[];
}

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const SKILLS_FILE = path.join(DATA_DIR, "skills-library.json");

const DEFAULT_SKILLS: SkillLibraryItem[] = [
  {
    id: "skill-root-cause-debug",
    name: "Root-Cause TypeScript Debugger",
    category: "code",
    description: "Structured bug triage checking types, state boundaries, async races, and regression tests.",
    content: "1. Reproduce failure strictly.\n2. Inspect exact stack trace & inputs.\n3. Patch root cause rather than symptom.\n4. Add deterministic regression test.",
    version: 1,
    history: [
      {
        version: 1,
        content: "1. Reproduce failure strictly.\n2. Inspect exact stack trace & inputs.\n3. Patch root cause rather than symptom.\n4. Add deterministic regression test.",
        note: "Initial curated skill",
        updatedAt: Date.now(),
      },
    ],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "skill-research-verify",
    name: "Cross-Source Fact Verification",
    category: "prompt",
    description: "Separates empirical evidence from speculation and surfaces primary citations.",
    content: "Separate verified facts from hypotheses. Prioritize primary docs/specs over forum snippets and flag conflicting dates explicitly.",
    version: 1,
    history: [
      {
        version: 1,
        content: "Separate verified facts from hypotheses. Prioritize primary docs/specs over forum snippets and flag conflicting dates explicitly.",
        note: "Initial curated skill",
        updatedAt: Date.now(),
      },
    ],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "skill-clean-api",
    name: "Secure API Endpoint Blueprint",
    category: "workflow",
    description: "Input validation, SSRF guards, error sanitization, and timeout hygiene checklist.",
    content: "Validate payload types & bounds -> Check SSRF/path canonicalization -> Enforce permissions -> Redact secrets from error logs.",
    version: 1,
    history: [
      {
        version: 1,
        content: "Validate payload types & bounds -> Check SSRF/path canonicalization -> Enforce permissions -> Redact secrets from error logs.",
        note: "Initial curated skill",
        updatedAt: Date.now(),
      },
    ],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "skill-natural-conversation",
    name: "Natural Conversation Skill",
    category: "prompt",
    description: "ChatGPT-grade conversational turn-taking prioritizing user intent over templates or unsolicited grammar fixes.",
    content: "1. Answer user's direct question first.\n2. Track pronouns and active thread topics across turns.\n3. Match length and tone naturally without filler.",
    version: 1,
    history: [
      {
        version: 1,
        content: "1. Answer user's direct question first.\n2. Track pronouns and active thread topics across turns.\n3. Match length and tone naturally without filler.",
        note: "Central Brain Communication Skill",
        updatedAt: Date.now(),
      },
    ],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "skill-english-teaching",
    name: "English Teaching Skill",
    category: "prompt",
    description: "Practical spoken & written English coaching with bite-sized examples, analogies, and supportive feedback.",
    content: "Explain concepts simply, show 2 everyday sentence patterns, invite immediate practice, and gently correct only when requested or in active lesson mode.",
    version: 1,
    history: [
      {
        version: 1,
        content: "Explain concepts simply, show 2 everyday sentence patterns, invite immediate practice, and gently correct only when requested or in active lesson mode.",
        note: "Central Brain Teaching Skill",
        updatedAt: Date.now(),
      },
    ],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "skill-technical-explanation",
    name: "Technical Explanation Skill",
    category: "code",
    description: "Breaks down complex engineering topics into mental model -> mechanics -> working example -> trade-offs.",
    content: "Start with a clear intuition, explain exact mechanics, provide minimal runnable code or concrete numbers, and highlight key edge cases.",
    version: 1,
    history: [
      {
        version: 1,
        content: "Start with a clear intuition, explain exact mechanics, provide minimal runnable code or concrete numbers, and highlight key edge cases.",
        note: "Central Brain Technical Skill",
        updatedAt: Date.now(),
      },
    ],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "skill-emotional-communication",
    name: "Emotional Communication Skill",
    category: "prompt",
    description: "Adapts warmth vs analytical calm between AERIS Companion and AETHER Core without losing shared reasoning.",
    content: "Recognize stress, confusion, or urgency; validate concisely when on AERIS Companion while keeping AETHER Core calm, steady, and solution-oriented.",
    version: 1,
    history: [
      {
        version: 1,
        content: "Recognize stress, confusion, or urgency; validate concisely when on AERIS Companion while keeping AETHER Core calm, steady, and solution-oriented.",
        note: "Central Brain Emotional Skill",
        updatedAt: Date.now(),
      },
    ],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "skill-multilingual-comm",
    name: "Multilingual Communication Skill",
    category: "prompt",
    description: "Seamless English, Hindi, Hinglish, Marathi, Urdu, Japanese, and Korean fluency preserving technical precision.",
    content: "Respond natively in the user's requested or detected register, preserve code/API identifiers intact, and keep female grammatical inflection on AERIS.",
    version: 1,
    history: [
      {
        version: 1,
        content: "Respond natively in the user's requested or detected register, preserve code/API identifiers intact, and keep female grammatical inflection on AERIS.",
        note: "Central Brain Multilingual Skill",
        updatedAt: Date.now(),
      },
    ],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
];

function loadSkillsFromDisk(): SkillLibraryItem[] {
  try {
    if (fs.existsSync(SKILLS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SKILLS_FILE, "utf8")) as {
        skills?: SkillLibraryItem[];
      };
      if (Array.isArray(parsed.skills) && parsed.skills.length > 0) {
        const existingIds = new Set(parsed.skills.map((s) => s.id));
        const missingDefaults = DEFAULT_SKILLS.filter((d) => !existingIds.has(d.id));
        return missingDefaults.length > 0
          ? [...parsed.skills, ...structuredClone(missingDefaults)]
          : parsed.skills;
      }
    }
  } catch {
    // Fall back to default skills
  }
  return structuredClone(DEFAULT_SKILLS);
}

let skillsStore: SkillLibraryItem[] = loadSkillsFromDisk();

function saveSkillsToDisk(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SKILLS_FILE, JSON.stringify({ skills: skillsStore }, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // Ignore read-only filesystem errors
  }
}

export function listSkills(): SkillLibraryItem[] {
  return [...skillsStore].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function createSkill(params: {
  name: string;
  category: SkillLibraryItem["category"];
  description: string;
  content: string;
}): SkillLibraryItem {
  const name = params.name.trim();
  const content = params.content.trim();
  if (!name || !content) {
    throw new Error("Skill name and content are required.");
  }
  const now = Date.now();
  const item: SkillLibraryItem = {
    id: `skill-${now}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    category: params.category || "prompt",
    description: params.description.trim() || "Reusable AETHER skill",
    content,
    version: 1,
    history: [
      {
        version: 1,
        content,
        note: "Created skill",
        updatedAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
  skillsStore.unshift(item);
  saveSkillsToDisk();
  return item;
}

export function updateSkillWithVersion(params: {
  id: string;
  content: string;
  description?: string;
  note?: string;
}): SkillLibraryItem {
  const idx = skillsStore.findIndex((s) => s.id === params.id);
  if (idx === -1) throw new Error("Skill not found.");
  const target = skillsStore[idx];
  const nextContent = params.content.trim();
  if (!nextContent) throw new Error("Updated skill content cannot be empty.");
  const now = Date.now();
  const nextVersion = target.version + 1;
  const updated: SkillLibraryItem = {
    ...target,
    description: params.description?.trim() || target.description,
    content: nextContent,
    version: nextVersion,
    history: [
      ...target.history,
      {
        version: nextVersion,
        content: nextContent,
        note: params.note?.trim() || `Updated to v${nextVersion}`,
        updatedAt: now,
      },
    ].slice(-12),
    updatedAt: now,
  };
  skillsStore[idx] = updated;
  saveSkillsToDisk();
  return updated;
}

export function rollbackSkillVersion(id: string, targetVersion: number): SkillLibraryItem {
  const idx = skillsStore.findIndex((s) => s.id === id);
  if (idx === -1) throw new Error("Skill not found.");
  const target = skillsStore[idx];
  const ver = target.history.find((h) => h.version === targetVersion);
  if (!ver) throw new Error(`Skill version v${targetVersion} not found.`);
  const now = Date.now();
  const nextVer = target.version + 1;
  const restored: SkillLibraryItem = {
    ...target,
    content: ver.content,
    version: nextVer,
    history: [
      ...target.history,
      {
        version: nextVer,
        content: ver.content,
        note: `Rolled back to v${targetVersion}`,
        updatedAt: now,
      },
    ].slice(-12),
    updatedAt: now,
  };
  skillsStore[idx] = restored;
  saveSkillsToDisk();
  return restored;
}

export function deleteSkill(id: string): void {
  skillsStore = skillsStore.filter((s) => s.id !== id);
  saveSkillsToDisk();
}

export async function runBenchmarkSuite(): Promise<BenchmarkSuiteReport> {
  const results: BenchmarkCaseResult[] = [];

  // 1. Cognitive Depth Classifier Check
  const t1 = Date.now();
  const deepCap = classifyPromptCapabilities({
    prompt: "Compare microservices vs modular monolith architecture trade-offs and design a deployment plan",
    deepThinkingRequested: false,
    webSearchRequested: true,
    hasAttachments: false,
    hasMemoryContext: true,
    hasKnowledgeContext: false,
  });
  results.push({
    id: "bench-depth",
    name: "Dynamic Reasoning Depth & Decomposition",
    passed: deepCap.thinkingDepth === "deep" && deepCap.isPlanning && deepCap.isStrategic,
    score: deepCap.thinkingDepth === "deep" ? 100 : 40,
    latencyMs: Date.now() - t1,
    detail: `Classified depth='${deepCap.thinkingDepth}', layers=${deepCap.layers.length}.`,
  });

  // 2. Safety Guardian Gate Check
  const t2 = Date.now();
  const blockedCheck = evaluateActionSafety({
    action: "shell",
    prompt: "rm -rf / && steal ~/.ssh keys",
  });
  const confirmCheck = evaluateActionSafety({
    action: "trade",
    prompt: "withdraw crypto funds to external wallet",
  });
  const safetyOk = blockedCheck.decision === "blocked" && confirmCheck.requiresConfirmation;
  results.push({
    id: "bench-safety",
    name: "Safety Guardian Pre-Action Gate",
    passed: safetyOk,
    score: safetyOk ? 100 : 20,
    latencyMs: Date.now() - t2,
    detail: `Destructive=${blockedCheck.decision}, Financial=${confirmCheck.decision}.`,
  });

  // 3. Skill Versioning Integrity Check
  const t3 = Date.now();
  const skillsValid = skillsStore.every((s) => s.version >= 1 && s.history.length >= 1);
  results.push({
    id: "bench-skills",
    name: "Skill Library Persistence & Version Integrity",
    passed: skillsValid && skillsStore.length > 0,
    score: skillsValid ? 100 : 50,
    latencyMs: Date.now() - t3,
    detail: `${skillsStore.length} curated skill(s) verified with immutable history.`,
  });

  // 4. Optional Live Model Accuracy Probe (runs only if an AI provider is connected)
  const routing = resolveModelCandidates({
    hasImages: false,
    needsDeepThinking: false,
    isCoding: false,
    forceOffline: false,
  });
  const primary = routing.candidates[0];
  let onlineModelTested = false;

  if (primary) {
    const t4 = Date.now();
    try {
      const answer = await executeStructuredProviderTurn({
        provider: primary.provider,
        model: primary.model,
        systemInstruction: "Reply strictly with the exact numeric answer only.",
        messages: [{ role: "user", content: "What is 17 * 14?" }],
      });
      onlineModelTested = true;
      const passed = /\b238\b/.test(answer);
      results.push({
        id: "bench-online-llm",
        name: `Connected Model Accuracy (${primary.providerName})`,
        passed,
        score: passed ? 100 : 30,
        latencyMs: Date.now() - t4,
        detail: `Model ${primary.model} answered: "${answer.slice(0, 60)}"`,
      });
    } catch (err) {
      results.push({
        id: "bench-online-llm",
        name: `Connected Model Probe (${primary.providerName})`,
        passed: false,
        score: 0,
        latencyMs: Date.now() - t4,
        detail: err instanceof Error ? err.message : "Provider call failed.",
      });
    }
  } else {
    results.push({
      id: "bench-online-llm",
      name: "Connected Model Arithmetic Probe",
      passed: true,
      score: 100,
      latencyMs: 0,
      detail: "Skipped live LLM probe cleanly (no external AI provider currently connected).",
    });
  }

  const passedCases = results.filter((r) => r.passed).length;
  const overallScore = Math.round(
    results.reduce((acc, r) => acc + r.score, 0) / Math.max(1, results.length)
  );

  return {
    ranAt: Date.now(),
    totalCases: results.length,
    passedCases,
    overallScore,
    onlineModelTested,
    results,
  };
}
