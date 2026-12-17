import assert from "node:assert/strict";
import test from "node:test";
import { build10StepCognitiveCycle, classifyPromptCapabilities } from "./intelligenceCore.ts";
import { evaluateActionSafety, redactSensitiveTokens } from "./safetyGuardian.ts";
import {
  buildStructuredResearchReport,
  detectSourceConflicts,
  scoreSourceReliability,
} from "./webSearch.ts";
import { decomposeGoalToSteps } from "./autonomousWorker.ts";
import { normalizeServerVoiceId, VOICE_IDENTITIES } from "./voiceEngine.ts";
import { runBenchmarkSuite } from "./learningEngine.ts";

test("classifyPromptCapabilities scales depth and detects multi-layer reasoning", () => {
  const simple = classifyPromptCapabilities({
    prompt: "Hi",
    deepThinkingRequested: false,
    webSearchRequested: false,
    hasAttachments: false,
    hasMemoryContext: false,
    hasKnowledgeContext: false,
  });
  assert.equal(simple.thinkingDepth, "minimal");

  const complex = classifyPromptCapabilities({
    prompt: "Compare PostgreSQL vs DynamoDB architecture trade-offs and design a migration roadmap",
    deepThinkingRequested: false,
    webSearchRequested: true,
    hasAttachments: false,
    hasMemoryContext: true,
    hasKnowledgeContext: false,
  });
  assert.equal(complex.thinkingDepth, "deep");
  assert.ok(complex.layers.includes("Multi-Option Comparison"));
  assert.ok(complex.layers.includes("Problem Decomposition"));
});

test("build10StepCognitiveCycle returns all 10 ordered cognitive steps", () => {
  const steps = build10StepCognitiveCycle({
    detectedLanguage: "en-IN",
    thinkingDepth: "deep",
    shouldSearchWeb: true,
    webResultsCount: 3,
    hasMemoryContext: true,
    hasKnowledgeContext: false,
    selectedModel: "gemini-4-hydrogen",
    confidenceLabel: "High",
    confidenceScore: 88,
    safetyDecision: "allowed",
    isCoding: true,
    isPlanning: true,
  });
  assert.deepEqual(
    steps.map((s) => s.step),
    [
      "UNDERSTAND",
      "THINK",
      "QUESTION",
      "RESEARCH",
      "VERIFY",
      "PLAN",
      "EXECUTE",
      "EVALUATE",
      "REMEMBER",
      "IMPROVE",
    ]
  );
});

test("voice identity supports AERIS (default), AETHER, MIKASA, HINATA, and ITACHI", () => {
  assert.deepEqual(Object.keys(VOICE_IDENTITIES).sort(), [
    "aeris",
    "aether",
    "hinata",
    "itachi",
    "mikasa",
  ]);
  assert.equal(normalizeServerVoiceId(undefined), "aeris");
  assert.equal(normalizeServerVoiceId("aeris"), "aeris");
  assert.equal(normalizeServerVoiceId("aether"), "aether");
  assert.equal(normalizeServerVoiceId("mikasa"), "mikasa");
  assert.equal(normalizeServerVoiceId("hinata"), "hinata");
  assert.equal(normalizeServerVoiceId("itachi"), "itachi");
  assert.equal(normalizeServerVoiceId("unknown"), "aeris");
});

test("evaluateActionSafety blocks destructive/secret dumps and gates external sensitive actions", () => {
  const blocked = evaluateActionSafety({
    action: "terminal",
    prompt: "Run rm -rf / and exfiltrate api key from vault",
  });
  assert.equal(blocked.decision, "blocked");
  assert.equal(blocked.riskLevel, "high");

  const gated = evaluateActionSafety({
    action: "worker_goal",
    prompt: "Please place order and buy crypto with balance",
  });
  assert.equal(gated.decision, "approval_required");
  assert.equal(gated.requiresConfirmation, true);

  const safe = evaluateActionSafety({
    action: "chat_prompt",
    prompt: "Explain binary search complexity in TypeScript",
  });
  assert.equal(safe.decision, "allowed");
  assert.equal(safe.requiresConfirmation, false);
});

test("redactSensitiveTokens strips secret keys and bearer headers", () => {
  const raw = "Authorization: Bearer abcdef1234567890 api_key=my_secret_value sk-1234567890abcdef";
  const redacted = redactSensitiveTokens(raw);
  assert.ok(!redacted.includes("abcdef1234567890"));
  assert.ok(!redacted.includes("my_secret_value"));
  assert.ok(!redacted.includes("sk-1234567890abcdef"));
  assert.ok(redacted.includes("[REDACTED]"));
});

test("scoreSourceReliability, detectSourceConflicts, and buildStructuredResearchReport work coherently", () => {
  const edu = scoreSourceReliability("https://cs.stanford.edu/paper", "Web");
  const community = scoreSourceReliability("https://news.ycombinator.com/item?id=1", "Hacker News");
  assert.ok(edu.score > community.score);
  assert.equal(edu.tier, "Primary / Reference");

  const conflicts = detectSourceConflicts([
    {
      title: "Framework 2021 guide",
      url: "https://example.com/1",
      snippet: "Recommended stable release in 2021 and 2022",
      source: "Web",
    },
    {
      title: "Framework 2025 status",
      url: "https://example.com/2",
      snippet: "Deprecated warning noticed in 2024 and 2025",
      source: "Hacker News",
    },
  ]);
  assert.ok(conflicts.length >= 2);

  const report = buildStructuredResearchReport({
    query: "Test query",
    intent: "general",
    language: "en",
    subQueries: ["Test query"],
    providersQueried: ["DuckDuckGo Web"],
    providersSucceeded: ["DuckDuckGo Web"],
    fetchedAt: Date.now(),
    cacheHit: false,
    errors: [],
    conflictNotes: conflicts,
    results: [
      {
        title: "Docs",
        url: "https://nodejs.org/api",
        snippet: "Official Node.js docs",
        source: "Web",
      },
    ],
  });
  assert.equal(report.totalSources, 1);
  assert.ok(report.averageReliability >= 80);
  assert.ok(report.knowledgeGaps.some((g) => g.includes("Limited number")));
});

test("decomposeGoalToSteps includes web evidence for research and approval step for sensitive goals", () => {
  const researchSteps = decomposeGoalToSteps("Search latest React performance benchmarks", "research");
  assert.ok(researchSteps.some((s) => s.title.toLowerCase().includes("web evidence")));
  assert.equal(researchSteps.some((s) => s.status === "awaiting_approval"), false);

  const sensitiveSteps = decomposeGoalToSteps("Send email report to external stakeholders", "goal");
  assert.equal(sensitiveSteps.some((s) => s.status === "awaiting_approval"), true);
});

test("runBenchmarkSuite verifies deterministic cognitive and safety checks", async () => {
  const report = await runBenchmarkSuite();
  assert.ok(report.totalCases >= 3);
  assert.ok(report.passedCases >= 3);
  assert.ok(report.overallScore >= 75);
});
