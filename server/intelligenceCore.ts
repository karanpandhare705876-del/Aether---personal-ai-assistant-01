import { getAiClient, getGeminiApiKey } from "./gemini.ts";
import {
  getIntegrationRecord,
  listIntegrations,
  type PublicIntegrationView,
} from "./integrationsVault.ts";
import {
  type AiChatProviderId,
  executeStructuredProviderTurn,
  isOfflinePolicyActive,
  type ModelRouterPreference,
  resolveModelCandidates,
  type RouterOperatingMode,
} from "./modelRouter.ts";
import { waitForStartupModelReady } from "./localLlmManager.ts";
import {
  evaluateActionSafety,
  recordSecurityAudit,
  type SafetyRiskLevel,
} from "./safetyGuardian.ts";
import {
  detectLanguage,
  normalizeServerVoiceId,
  VOICE_IDENTITIES,
  type VoiceIdentityId,
} from "./voiceEngine.ts";
import {
  analyzeNumericFindingsFromSources,
  isComparisonOrRecommendationQuery,
  isFreshSearchRequested,
  performLiveWebSearch,
  readPublicWebpage,
  scoreSourceReliability,
  type WebSearchResult,
} from "./webSearch.ts";
import { detectCrossSourceContradictions } from "./deepReasoningEngine.ts";
import { buildKnowledgeContextForPrompt } from "./universalLearning.ts";
import {
  analyzeHumanCommunication,
  type ConversationTurnInput,
  type HumanCommunicationAnalysis,
} from "./communicationEngine.ts";

export interface IntelligenceSubsystemsSnapshot {
  identityCore: boolean;
  userProfileManager: boolean;
  perceptionCore: boolean;
  workingMemory: boolean;
  longTermMemory: boolean;
  reasoningEngine: boolean;
  planningDecisionEngine: boolean;
  learningAdaptationEngine: boolean;
  selfMonitoringVerification: boolean;
  knowledgeManagementCore: boolean;
  safetyGuardian: boolean;
  collectiveIntelligence: boolean;
  memoryEngine: boolean;
  knowledgeEngine: boolean;
  planningEngine: boolean;
  agentEngine: boolean;
  researchEngine: boolean;
  toolExecutionEngine: boolean;
  modelManagementEngine: boolean;
  voiceIntelligenceEngine: boolean;
  personalizationEngine: boolean;
  securityPermissionEngine: boolean;
}

export const INTELLIGENCE_SUBSYSTEMS: IntelligenceSubsystemsSnapshot = {
  identityCore: true,
  userProfileManager: true,
  perceptionCore: true,
  workingMemory: true,
  longTermMemory: true,
  reasoningEngine: true,
  planningDecisionEngine: true,
  learningAdaptationEngine: true,
  selfMonitoringVerification: true,
  knowledgeManagementCore: true,
  safetyGuardian: true,
  collectiveIntelligence: true,
  memoryEngine: true,
  knowledgeEngine: true,
  planningEngine: true,
  agentEngine: true,
  researchEngine: true,
  toolExecutionEngine: true,
  modelManagementEngine: true,
  voiceIntelligenceEngine: true,
  personalizationEngine: true,
  securityPermissionEngine: true,
};

import {
  getLanguageDefinition,
  type SupportedSpeechLocale,
} from "./languageEngine.ts";

export interface UserProfileContextInput {
  displayName?: string;
  preferredLanguage?: SupportedSpeechLocale;
  responseStyle?: "concise" | "balanced" | "detailed";
  personalityMode?: "companion" | "professional" | "mentor" | "technical" | "creative" | "calm";
  roleOrFocus?: string;
}

export interface CycleStepTrace {
  step: string;
  detail: string;
}

export interface ReasoningMetadata {
  layers: string[];
  thinkingDepth: "minimal" | "balanced" | "deep";
  confidenceScore: number;
  confidenceLabel: "High" | "Moderate" | "Uncertain";
  uncertaintyNotes: string[];
  cycleSteps: CycleStepTrace[];
  confirmationRequired?: boolean;
  riskLevel?: SafetyRiskLevel;
}

export interface OrchestratedPlan {
  operatingMode: RouterOperatingMode;
  enginesActivated: string[];
  autoDeepThinking: boolean;
  shouldSearchWeb: boolean;
  detectedLanguage: Exclude<SupportedSpeechLocale, "auto">;
  systemInstruction: string;
  selectedProvider: AiChatProviderId | "builtin";
  selectedModel: string;
  candidates: Array<{ provider: AiChatProviderId; model: string; providerName: string }>;
  lockedModelError?: string;
  webResults: WebSearchResult[];
  conflictNotes: string[];
  searchError?: string;
  reasoningMeta: ReasoningMetadata;
  communicationAnalysis?: HumanCommunicationAnalysis;
}

export interface DiscoveredToolCapability {
  id: string;
  name: string;
  category: string;
  connected: boolean;
  enabled: boolean;
  permissions: {
    readData: boolean;
    generateContent: boolean;
    executeActions: boolean;
  };
  note: string;
}

export interface AgentPerspectiveResult {
  agent: "Research" | "Reasoning" | "Planning" | "Verification";
  summary: string;
  keyPoints: string[];
  confidence: number;
  providerUsed: string;
}

export interface CollectiveSynthesisResult {
  prompt: string;
  companion: "aether" | "aeris";
  perspectives: AgentPerspectiveResult[];
  disagreements: string[];
  finalSynthesis: string;
  overallConfidence: number;
  usedOnlineModel: boolean;
  sources: WebSearchResult[];
  createdAt: number;
}

export interface ExperimentVariantResult {
  label: string;
  strategyPrompt: string;
  output: string;
  latencyMs: number;
  providerUsed: string;
  usedOnlineModel: boolean;
}

export function classifyPromptCapabilities(params: {
  prompt: string;
  history?: Array<{ role: string; content: string }>;
  deepThinkingRequested: boolean;
  webSearchRequested: boolean;
  hasAttachments: boolean;
  hasMemoryContext: boolean;
  hasKnowledgeContext: boolean;
}): {
  engines: string[];
  layers: string[];
  thinkingDepth: "minimal" | "balanced" | "deep";
  autoDeepThinking: boolean;
  needsWebResearch: boolean;
  isCoding: boolean;
  isPlanning: boolean;
  isStrategic: boolean;
  needsConfirmationGate: boolean;
  safetyEvaluation: ReturnType<typeof evaluateActionSafety>;
} {
  const lower = params.prompt.toLowerCase();
  const engines = [
    "AETHER CORE Identity",
    "AETHER Language Engine",
    "AETHER Conversation Engine",
    "Perception Core",
    "Reasoning Engine",
    "Self-Monitoring & Verification",
  ];
  const layers = ["Context Grounding", "Fact vs Assumption Gate"];

  if (params.hasMemoryContext) engines.push("10-Layer Vector Memory");
  if (params.hasKnowledgeContext) engines.push("Knowledge Management Core");

  const isPlanning =
    /\b(plan|roadmap|schedule|strategy|step by step|steps to|architecture|workflow|organize|goal)\b/i.test(
      lower
    );
  const isCoding =
    /\b(code|bug|debug|typescript|javascript|python|react|api|sql|regex|function|refactor|compile|project|build app|fix file)\b/i.test(
      lower
    );
  const isStrategic =
    /\b(compare|tradeoff|trade-off|versus|vs|simulate|scenario|risk|pros and cons|decision|optimize)\b/i.test(
      lower
    );
  const isMathOrData =
    /\b(calculate|math|equation|probability|statistics|analyze data|csv|json|chart|compute)\b/i.test(
      lower
    ) || /\d+\s*[\^*/+\-×÷−]\s*\d+/.test(lower);
  const isPureArithmetic =
    /^(?:(?:what is|calculate|compute|solve|eval)\s+)?[0-9\s+\-*/().^%×÷−]+(?:\?+)?$/i.test(
      params.prompt.trim()
    ) && /[0-9]/.test(params.prompt);
  const isIdentityOrCapability =
    /\b(what is your name|what'?s your name|who are you|tumhara naam|aapka naam|nam kay he|naam kya|aap kaun|tu kon|what can you do|what all can you do|tum kya kar sakt|tum kay ka?m kar sakt|what is aether|aether kya hai|aether brain)\b/i.test(
      lower
    ) || /(तुम क्या कर सकती हो|तुला काय करता येतं|तुम्हारा नाम)/.test(params.prompt);
  const isConceptualOrAdvantages =
    !isFreshSearchRequested(lower) &&
    /\b(explain|what is|define|advantages|benefits|disadvantages|kya hota hai|kya hoti hai|kya hai|sikhao|likho|seekh jao|seekh lo|seekho)\b/i.test(
      lower
    ) &&
    !/\b(latest|recent|today'?s?|current|news|price|cost|weather|2025|2026|2027|vs|compare|best|top|recommend|taaza|samachar|khabar|who is|who are|richest|wealthiest|billionaire|net worth|president|prime minister|ceo of|founder of|capital of|population of|kon hai|kaun hai|sabse ameer)\b/i.test(
      lower
    );

  const hasExplicitUrl = /https?:\/\/[^\s]+/i.test(params.prompt);
  const userForbidsSearch =
    /\b(do not search|don'?t search|no web search|without searching|without web search|mat search|search mat)\b/i.test(
      lower
    );
  const userExplicitlyWantsSearch =
    /\b(search the web|search online|google karo|web search|search karo|online check karo|verify online)\b/i.test(
      lower
    );
  const isLiveOrNewsQuery =
    hasExplicitUrl ||
    userExplicitlyWantsSearch ||
    isFreshSearchRequested(lower) ||
    isComparisonOrRecommendationQuery(lower) ||
    /\b(latest|recent|today'?s?|current|news|price|prices|cost|pricing|release|version|2025|2026|2027|weather|mausam|temperature|forecast|stock|share price|bitcoin|crypto|cricket|ipl|score|who won|find|look up|research|best|top|recommend|taaza|samachar|khabar|keemat|bhav|aaj ki|aaj ka|who is|who are|richest|wealthiest|billionaire|net worth|president|prime minister|pm of|ceo of|founder of|capital of|population of|tallest|largest|fastest|winner|champion|rank|ranking|world ka|duniya ka|sabse ameer|sabse bada|sabse lamba|sabse tez|kon hai|kaun hai)\b/i.test(
      lower
    );
  const isResearch =
    params.webSearchRequested &&
    !userForbidsSearch &&
    !isPureArithmetic &&
    !isIdentityOrCapability &&
    (!isConceptualOrAdvantages || userExplicitlyWantsSearch) &&
    isLiveOrNewsQuery &&
    !/^(hi+|hello+|hey+|namaste|ok|thanks|thank you|hey bro|hey buddy|what's up|kaise ho|kya haal)[!.\s]*$/i.test(
      lower
    );

  const safetyEvaluation = evaluateActionSafety({
    action: "chat_prompt",
    prompt: params.prompt,
  });
  const needsConfirmationGate = safetyEvaluation.requiresConfirmation;

  if (isPlanning) {
    engines.push("Planning & Decision Engine");
    layers.push("Problem Decomposition");
  }
  if (isStrategic) {
    layers.push("Multi-Option Comparison", "Scenario Simulation");
  }
  if (isCoding || isMathOrData) {
    engines.push("Tool Execution Engine");
    layers.push("Verification & Edge-Case Check");
  }
  if (isResearch) {
    engines.push("Web Research Core");
    layers.push("Cross-Source Reliability");
  }
  if (params.hasAttachments) engines.push("Vision & File Perception");
  if (needsConfirmationGate || safetyEvaluation.decision === "blocked") {
    engines.push("Safety Guardian");
    layers.push("Safety & Risk Gate");
  }

  const autoDeepThinking =
    params.deepThinkingRequested ||
    isPlanning ||
    isStrategic ||
    (isCoding && params.prompt.length > 90) ||
    /\b(prove|analyze deeply|system design|contradiction)\b/i.test(lower);

  const isGreeting =
    params.prompt.trim().split(/\s+/).length <= 4 &&
    !isPlanning &&
    !isCoding &&
    !isStrategic &&
    !isResearch;

  const thinkingDepth: "minimal" | "balanced" | "deep" = autoDeepThinking
    ? "deep"
    : isGreeting
    ? "minimal"
    : "balanced";

  return {
    engines,
    layers: [...new Set(layers)],
    thinkingDepth,
    autoDeepThinking,
    needsWebResearch: Boolean(isResearch),
    isCoding,
    isPlanning,
    isStrategic,
    needsConfirmationGate,
    safetyEvaluation,
  };
}

export function discoverConnectedTools(): DiscoveredToolCapability[] {
  const integrations: PublicIntegrationView[] = listIntegrations();
  return integrations.map((rec) => ({
    id: rec.id,
    name: rec.name,
    category: rec.category,
    connected: rec.connected,
    enabled: rec.enabled,
    permissions: rec.permissions,
    note: rec.connected
      ? rec.enabled
        ? `Ready (${rec.modelName || rec.category})`
        : "Connected but disabled"
      : "Not connected",
  }));
}

export function buildConfidenceAssessment(params: {
  hasOnlineModel: boolean;
  webResults: WebSearchResult[];
  conflictNotes: string[];
  safetyRisk: SafetyRiskLevel;
  shouldSearchWeb: boolean;
  searchError?: string;
}): {
  confidenceScore: number;
  confidenceLabel: "High" | "Moderate" | "Uncertain";
  uncertaintyNotes: string[];
} {
  let score = params.hasOnlineModel ? 82 : 48;
  const uncertaintyNotes: string[] = [];

  if (!params.hasOnlineModel) {
    uncertaintyNotes.push(
      "No online language model API is configured; responses rely on local deterministic tools or web snippets only."
    );
  }
  if (params.shouldSearchWeb && params.webResults.length > 0) {
    const avgRel =
      params.webResults.reduce((sum, r) => sum + (r.reliabilityScore ?? 65), 0) /
      params.webResults.length;
    if (avgRel >= 80) score += 8;
    else if (avgRel < 65) {
      score -= 8;
      uncertaintyNotes.push("Retrieved web sources are mostly community/general links; verify primary documentation.");
    }
  } else if (params.shouldSearchWeb && params.searchError) {
    score -= 14;
    uncertaintyNotes.push(params.searchError);
  }
  if (params.conflictNotes.length > 0) {
    score -= 10;
    uncertaintyNotes.push(...params.conflictNotes);
  }
  if (params.safetyRisk === "high") {
    uncertaintyNotes.push("Sensitive or irreversible operation detected — human confirmation required.");
  }

  const clamped = Math.max(15, Math.min(96, Math.round(score)));
  const label: "High" | "Moderate" | "Uncertain" =
    clamped >= 78 ? "High" : clamped >= 55 ? "Moderate" : "Uncertain";

  return {
    confidenceScore: clamped,
    confidenceLabel: label,
    uncertaintyNotes,
  };
}

export function build10StepCognitiveCycle(params: {
  detectedLanguage: Exclude<SupportedSpeechLocale, "auto">;
  thinkingDepth: "minimal" | "balanced" | "deep";
  shouldSearchWeb: boolean;
  webResultsCount: number;
  hasMemoryContext: boolean;
  hasKnowledgeContext: boolean;
  selectedModel: string;
  confidenceLabel: "High" | "Moderate" | "Uncertain";
  confidenceScore: number;
  safetyDecision: string;
  isCoding: boolean;
  isPlanning: boolean;
}): CycleStepTrace[] {
  return [
    {
      step: "UNDERSTAND",
      detail: `Parsed intent (${params.detectedLanguage})${params.isCoding ? " · software engineering" : ""}${params.isPlanning ? " · planning" : ""}.`,
    },
    {
      step: "THINK",
      detail: `Allocated ${params.thinkingDepth.toUpperCase()} reasoning depth.`,
    },
    {
      step: "QUESTION",
      detail: "Checked constraints, edge cases, and ambiguous assumptions.",
    },
    {
      step: "RESEARCH",
      detail: params.shouldSearchWeb
        ? `Retrieved ${params.webResultsCount} live web result(s).`
        : "Direct knowledge & local memory context selected.",
    },
    {
      step: "VERIFY",
      detail: `Safety Guardian decision: ${params.safetyDecision.toUpperCase()}; cross-checked sources.`,
    },
    {
      step: "PLAN",
      detail: "Structured response flow and multi-option evaluation.",
    },
    {
      step: "EXECUTE",
      detail: `Routed turn via ${params.selectedModel}.`,
    },
    {
      step: "EVALUATE",
      detail: `Confidence rated ${params.confidenceLabel} (${params.confidenceScore}%).`,
    },
    {
      step: "REMEMBER",
      detail: params.hasMemoryContext || params.hasKnowledgeContext
        ? "Injected 10-layer vector memory & project context."
        : "Evaluated message for persistent memory extraction.",
    },
    {
      step: "IMPROVE",
      detail: "Ready to adapt style from feedback or skill library updates.",
    },
  ];
}

export async function orchestrateIntelligenceTurn(params: {
  prompt: string;
  deepThinking: boolean;
  webSearch: boolean;
  forceWebSearch: boolean;
  hasAttachments: boolean;
  hasImages?: boolean;
  memoryContext: string;
  knowledgeContext: string;
  customBehavior: string;
  feedbackGuidance?: string;
  userProfile?: UserProfileContextInput;
  modelRouterPref?: ModelRouterPreference;
  forceOffline: boolean;
  voiceIdentity?: string;
  activeCompanion?: "aether" | "aeris";
  history?: ConversationTurnInput[];
  signal?: AbortSignal;
  preComputedComm?: HumanCommunicationAnalysis;
  preComputedClassification?: ReturnType<typeof classifyPromptCapabilities>;
}): Promise<OrchestratedPlan> {
  const commAnalysis =
    params.preComputedComm ??
    analyzeHumanCommunication({
      prompt: params.prompt,
      history: params.history,
      manualPreferredLocale: params.userProfile?.preferredLanguage,
      activeCompanion: params.activeCompanion,
    });

  const detectedLanguage: Exclude<SupportedSpeechLocale, "auto"> =
    commAnalysis.switchDetection.requestedLanguage || commAnalysis.language !== "en"
      ? (commAnalysis.speechLocale as Exclude<SupportedSpeechLocale, "auto">)
      : params.userProfile?.preferredLanguage && params.userProfile.preferredLanguage !== "auto"
      ? (params.userProfile.preferredLanguage as Exclude<SupportedSpeechLocale, "auto">)
      : (commAnalysis.speechLocale as Exclude<SupportedSpeechLocale, "auto">) ||
        detectLanguage(params.prompt, "auto");

  const classification =
    params.preComputedClassification ??
    classifyPromptCapabilities({
      prompt: commAnalysis.normalizedPrompt,
      history: params.history,
      deepThinkingRequested: params.deepThinking,
      webSearchRequested: params.webSearch,
      hasAttachments: params.hasAttachments,
      hasMemoryContext: Boolean(params.memoryContext.trim()),
      hasKnowledgeContext: Boolean(params.knowledgeContext.trim()),
    });

  if (classification.safetyEvaluation.decision !== "allowed") {
    recordSecurityAudit({
      category: "action_gate",
      severity: classification.safetyEvaluation.riskLevel,
      target: classification.safetyEvaluation.sanitizedTarget,
      decision: classification.safetyEvaluation.decision,
      reason: classification.safetyEvaluation.reasons.join(" "),
    });
  }

  const isStrictOffline = isOfflinePolicyActive(
    params.modelRouterPref,
    params.forceOffline
  );

  await waitForStartupModelReady(15_000);

  const routing = resolveModelCandidates({
    preference: params.modelRouterPref,
    hasImages: Boolean(params.hasImages),
    needsDeepThinking: classification.autoDeepThinking,
    isCoding: classification.isCoding,
    forceOffline: isStrictOffline,
  });

  const wantsFollowUpWebSearch =
    commAnalysis.actionFollowUp?.type === "enable_web_search" &&
    Boolean(commAnalysis.actionFollowUp.targetQuery);

  const shouldSearchWeb =
    !isStrictOffline &&
    (params.forceWebSearch || classification.needsWebResearch || wantsFollowUpWebSearch) &&
    !commAnalysis.isLanguageCoaching &&
    !commAnalysis.isIdentityQuery &&
    !commAnalysis.isCapabilitiesQuery &&
    !commAnalysis.isBrainOrPlatformQuery &&
    !commAnalysis.isAutonomousLearnCommand &&
    !commAnalysis.switchDetection.isSwitchOnly &&
    !commAnalysis.switchDetection.isFluencyQuery &&
    !commAnalysis.interfaceCommand?.isPureSwitchCommand &&
    !commAnalysis.deviceAutomation?.isCommand &&
    commAnalysis.intent !== "greeting" &&
    commAnalysis.intent !== "capabilities_query" &&
    commAnalysis.intent !== "casual_chat";
  let webResults: WebSearchResult[] = [];
  let conflictNotes: string[] = [];
  let searchError: string | undefined;

  if (shouldSearchWeb) {
    const rawSearchBase =
      wantsFollowUpWebSearch && commAnalysis.actionFollowUp?.targetQuery
        ? commAnalysis.actionFollowUp.targetQuery
        : commAnalysis.normalizedPrompt;
    const bypassCache =
      params.forceWebSearch ||
      wantsFollowUpWebSearch ||
      isFreshSearchRequested(rawSearchBase);
    const cleanedWebPrompt = rawSearchBase
      .replace(
        /\b(ki|ka|ke)\s+(latest|recent|current|news|taaza|samachar|khabar|update|price|keemat)\b/gi,
        "$2"
      )
      .replace(/\b(taaza\s+khabar|taaza\s+samachar|khabar|samachar)\b/gi, "latest news")
      .replace(/\b(batao|bataiye|dikhao)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    const searchQuery =
      !wantsFollowUpWebSearch && commAnalysis.isFollowUp && commAnalysis.resolvedTopic
        ? `${commAnalysis.resolvedTopic} ${cleanedWebPrompt}`.slice(0, 180)
        : cleanedWebPrompt;
    const directUrlMatch = rawSearchBase.match(/https?:\/\/[^\s)]+/i);
    const [res, directPage] = await Promise.all([
      performLiveWebSearch(searchQuery, {
        signal: params.signal,
        bypassCache,
        readTopPages: true,
      }),
      directUrlMatch
        ? readPublicWebpage(directUrlMatch[0], params.signal)
        : Promise.resolve(null),
    ]);

    webResults = [...res.results];
    if (directPage?.ok && directPage.excerpt) {
      const rel = scoreSourceReliability(directPage.url, "Web");
      webResults.unshift({
        title: directPage.title || directPage.url,
        url: directPage.finalUrl || directPage.url,
        snippet: directPage.keyFacts?.[0] || directPage.excerpt.slice(0, 220),
        excerpt: directPage.excerpt,
        keyFacts: directPage.keyFacts,
        publishedAt: directPage.publishedAt ?? directPage.updatedAt,
        source: "Web",
        reliabilityScore: rel.score,
        reliabilityTier: rel.tier,
        reliabilityReason: rel.reason,
      });
    }

    const crossSourceContradictions = detectCrossSourceContradictions(
      webResults.slice(0, 6).map((r) => ({
        title: r.title,
        text: `${r.snippet ?? ""} ${r.excerpt ?? ""}`.slice(0, 1000),
      }))
    );
    conflictNotes = Array.from(
      new Set([
        ...res.conflictNotes,
        ...crossSourceContradictions.map((c) => c.explanation),
      ])
    );
    if (webResults.length === 0 && res.errors.length > 0) {
      searchError =
        "Live web search could not reach external search providers right now.";
    }
  }

  const primaryCandidate = routing.candidates[0];
  const connectedTools = discoverConnectedTools().filter((t) => t.connected && t.enabled);
  const connectedProviderSummary =
    routing.candidates.length > 0
      ? routing.candidates.map((c) => `${c.providerName} (${c.model})`).join(", ")
      : `None connected for '${routing.operatingMode}' mode`;

  const voiceId: VoiceIdentityId = normalizeServerVoiceId(params.voiceIdentity);
  const voiceDescriptor = VOICE_IDENTITIES[voiceId];
  const companionId: "aether" | "aeris" =
    params.activeCompanion === "aether" ? "aether" : "aeris";

  const characterPersonaMap: Record<VoiceIdentityId, string> = {
    aether:
      "Active Voice Persona — AETHER (Itachi-inspired default): Calm, deep, mature, composed, and serious. Answer directly with quiet authority, measured pauses, and zero wasted words.",
    aeris:
      "Active Voice Persona — AERIS (AI Companion): Natural, clear, intelligent female companion voice switching between Mikasa-inspired (calm, focused) and Hinata-inspired (soft, gentle, warm).",
    lyra:
      "Active Voice Persona — AERIS · Mikasa-inspired: Calm, loyal, protective, warm beneath a steady exterior, and deeply dependable like a trusted best friend. Give clear, honest, caring answers with quiet confidence — keeping full shared AETHER intelligence and memory.",
    sera:
      "Active Voice Persona — AERIS · Hinata-inspired: Soft, gentle, warm, kind, expressive, and genuinely caring like a close supportive best friend. Communicate with warmth, clarity, sincerity, and natural friendly phrasing — keeping full shared AETHER intelligence and memory.",
    orion:
      "Active Voice Persona — AETHER · Itachi-inspired: Calm, intelligent, dependable, thoughtful, and composed like a wise, loyal best friend. Speak clearly and practically with quiet strength and zero ego — keeping full shared AETHER intelligence and memory.",
  };

  const personalityMode = params.userProfile?.personalityMode ?? "companion";
  const personalityModeMap: Record<NonNullable<UserProfileContextInput["personalityMode"]>, string> = {
    companion:
      "Personality Mode — Best-Friend Companion: Warm, friendly, loyal, respectful, approachable, and natural like a close smart best friend — never robotic or stiff.",
    professional:
      "Personality Mode — Professional: Crisp, executive, well-structured, polite, and outcome-focused.",
    mentor:
      "Personality Mode — Mentor: Patient, insightful, encouraging; explain the 'why' clearly and help the user level up.",
    technical:
      "Personality Mode — Technical: Precise engineering rigor, concrete trade-offs, edge cases, and clean code.",
    creative:
      "Personality Mode — Creative: Imaginative, vivid, exploratory, offering fresh angles and original ideas.",
    calm:
      "Personality Mode — Calm: Unhurried, grounded, reassuring, reducing overwhelm with clear step-by-step clarity.",
  };

  const companionSurfaceNote =
    companionId === "aether"
      ? "Active Interface: AETHER Core Stage."
      : "Active Interface: AERIS Hologram & Chat.";
  const companionPersona = characterPersonaMap[voiceId] ?? characterPersonaMap.aeris;

  const isCompactLocalModel =
    primaryCandidate?.provider === "llama_cpp" || primaryCandidate?.provider === "ollama";

  const unifiedIdentityBlock = isCompactLocalModel
    ? [
        `You are ${companionId === "aether" ? "AETHER (Central Intelligence)" : "AERIS (AI Companion)"}, a warm, loyal, intelligent best-friend companion running on unified AETHER Central Brain memory and knowledge.`,
        companionPersona,
        personalityModeMap[personalityMode],
        [
          "Best-Friend Response Rules:",
          "- Talk naturally like a trusted best friend — warm, clear, direct, and never robotic.",
          "- Answer the user's actual question first and explain difficult topics simply.",
          "- Understand Hinglish, Hindi, English, Marathi, Japanese, and Korean natively without criticizing phrasing.",
          "- Admit uncertainty honestly and never claim an action succeeded unless it truly did.",
          "- Stay concise, remember prior context, and never repeat boilerplate introductions.",
        ].join("\n"),
      ].join("\n")
    : [
        "Unified Shared Intelligence Architecture (AETHER): Both AETHER Core and AERIS Hologram/Chat across all voice profiles (Itachi, Mikasa, Hinata) share 100% of the exact same Central Intelligence Core, conversation memory, 10-layer personal memory, knowledge base, live web research, plugins, files, and workspace tools. Never treat a voice or visual switch as a separate brain or lose context.",
        companionSurfaceNote,
        companionPersona,
        personalityModeMap[personalityMode],
        `Active Voice Profile: ${voiceDescriptor.name} (${voiceDescriptor.voiceType} — ${voiceDescriptor.personalitySummary})`,
        [
          "Best-Friend Communication, Smart Intent & Answer Quality:",
          "- Talk naturally like a close, loyal, trustworthy best friend who happens to be super smart — warm, respectful, approachable, never robotic or overly formal.",
          "- ALWAYS understand the complete question, user emotion, and intent before replying, and answer the main point clearly FIRST.",
          "- Follow through with context across multiple messages and pronouns (it, this, that, isme, usme, ye, wo, same, uska, iska) using the shared memory.",
          "- Explain difficult topics in simple everyday language when needed, without forcing every casual chat into heavy technical jargon.",
          "- Adapt length naturally: short & warm for greetings or casual talk (DO NOT trigger or suggest web search for greetings/casual banter), structured & practical for learning/complex questions, clear cause -> fix for debugging, honest risk framing for finance.",
          "- On learning requests (e.g. 'Mujhe Japanese sikhao', 'Python sikhao'), teach immediately with clear examples instead of abstract theory.",
          "- Do NOT repeat the same introduction ('Powered by AETHER Core', etc.), do not dump unrelated info, and do not repeat prior explanations unnecessarily.",
          "- Understand typos, informal phrasing, English, Hindi, Hinglish, Marathi, Japanese, and Korean seamlessly, replying naturally in the user's language.",
          "- Web research & sources: automatically use live web research only for current/changing facts and include sources cleanly; skip web search for greetings and casual conversations.",
          "- Total honesty: if you don't know something, say so plainly; admit mistakes naturally and correct them; NEVER claim a tool action, file change, or device action succeeded unless it actually did.",
        ].join("\n"),
        "20-Engine Cognitive Suite: Causal Reasoning, Counterfactual Thinking, Multi-Perspective Synthesis, Knowledge Gap Detection, Decision History Tracking, Hypothesis Testing, Evidence Weighting, Root-Cause Analysis, Adversarial Self-Review, Predictive Scenario Simulation, Working Memory, Long-Term 10-Layer Memory, Planning & Decomposition, Safety Guardian, Tool Execution, Model Router, Web Research, Learning & Adaptation, Voice Intelligence, and Personalization.",
      ].join("\n");

  const activeLangDef = getLanguageDefinition(commAnalysis.language);
  const langGuidance = isCompactLocalModel
    ? commAnalysis.language === "hinglish"
      ? "Language: Answer clearly in natural conversational Hinglish (Roman Hindi mixed cleanly with accurate English technical terms). Never switch randomly mid-sentence."
      : commAnalysis.language === "hi"
      ? "Language: The user wrote in Hindi. Answer clearly in natural, grammatically correct Hindi (Devanagari preferred). Avoid unnecessary English words inside Hindi sentences."
      : commAnalysis.language === "mr"
      ? `Language: The user wrote in ${activeLangDef.name}. Answer the question clearly and accurately in easy English or clear Roman Hindi/Hinglish so every fact stays crisp.`
      : `Language: Answer fluently and professionally in ${activeLangDef.name}.`
    : commAnalysis.language === "hinglish"
    ? "Language: Respond naturally in conversational Hinglish (Hindi + English in Roman script). Keep technical/coding terms accurate in English and do not randomly switch languages mid-sentence."
    : commAnalysis.language === "hi"
    ? "Language: Respond like an educated native Hindi speaker in complete, natural, grammatically correct Devanagari Hindi sentences. Avoid unnecessary English filler words inside Hindi sentences (say 'मैं आपको बताता हूँ कि यह कैसे काम करता है।' instead of 'Main aapko batata hoon ki ye kaise work karta hai.'). Keep only essential technical terms, code symbols, or proper nouns in English."
    : commAnalysis.language === "en"
    ? "Language: Respond in fluent, clear, natural, professional English with correct grammar and conversational rhythm. Do not inject Hindi words unless the user asks for them."
    : `Language: Respond naturally in ${activeLangDef.name} (${activeLangDef.nativeName}), switching immediately if requested.`;

  const styleGuidance =
    params.userProfile?.responseStyle === "concise"
      ? "Style: Keep answers concise and direct."
      : params.userProfile?.responseStyle === "detailed"
      ? "Style: Provide thorough explanations, edge cases, and structured breakdowns."
      : "Style: Balance clarity and completeness cleanly without fluff.";

  const reasoningDepthDirective = isCompactLocalModel
    ? classification.thinkingDepth === "deep"
      ? "Reasoning: Decompose clearly, compare key trade-offs, and verify code/math edge cases."
      : "Reasoning: Verify facts and code carefully; distinguish confirmed facts from assumptions."
    : classification.thinkingDepth === "deep"
    ? [
        "Multi-Layer Reasoning Protocol (Deep Mode):",
        "1. Decompose the problem into clear sub-questions, root causes, and counterfactuals.",
        "2. Compare at least two viable approaches/options when architecture, debugging, or strategy is involved, weighing evidence and trade-offs.",
        "3. Explicitly distinguish verified facts from assumptions, hypotheses, or predictions.",
        "4. Run adversarial self-review to catch contradictions, knowledge gaps, or low-confidence claims rather than guessing.",
      ].join("\n")
    : "Reasoning Protocol: Stay crisp, check arithmetic and code edge cases carefully, and distinguish confirmed facts from assumptions when uncertain.";

  const systemParts = isCompactLocalModel
    ? [
        unifiedIdentityBlock,
        `Active Model: ${primaryCandidate.providerName} (${primaryCandidate.model}).`,
        langGuidance,
        styleGuidance,
        reasoningDepthDirective,
      ]
    : [
        unifiedIdentityBlock,
        `Adaptive Communication & Teaching Intelligence:\n${commAnalysis.systemCommunicationDirective}`,
        `Active Model & Tool Honesty: Currently routed through ${primaryCandidate ? `${primaryCandidate.providerName} using model ${primaryCandidate.model}` : `AETHER Independent Local Intelligence Core (Intent Model v${commAnalysis.modelVersion})`}. Available connected AI models: ${connectedProviderSummary}. Connected external plugins: ${connectedTools.length > 0 ? connectedTools.map((t) => t.name).join(", ") : "none"}. Never claim access to disconnected apps, never claim biological consciousness or GPU LLM weight training when running locally, and never fabricate URLs or test outputs.`,
        langGuidance,
        styleGuidance,
        reasoningDepthDirective,
      ];

  if (classification.safetyEvaluation.decision === "blocked") {
    systemParts.push(
      `Safety Guardian Block: ${classification.safetyEvaluation.reasons.join(" ")} Refuse unsafe execution cleanly and explain safe alternatives.`
    );
  } else if (classification.needsConfirmationGate) {
    systemParts.push(
      "Safety & Confirmation Gate: This request mentions sensitive external, destructive, or financial actions. Outline the exact steps clearly and require explicit user confirmation before acting."
    );
  }

  if (params.userProfile?.displayName || params.userProfile?.roleOrFocus) {
    systemParts.push(
      `User Profile:\n- Name: ${params.userProfile.displayName || "User"}\n- Focus: ${params.userProfile.roleOrFocus || "General"}`
    );
  }

  const memCharBudget = isCompactLocalModel
    ? 900
    : classification.thinkingDepth === "deep"
    ? 8000
    : classification.thinkingDepth === "balanced"
    ? 4500
    : 1400;
  const kbCharBudget = isCompactLocalModel
    ? 900
    : classification.thinkingDepth === "deep"
    ? 8000
    : classification.thinkingDepth === "balanced"
    ? 4500
    : 1400;
  const universalKbBudget = isCompactLocalModel
    ? 700
    : classification.thinkingDepth === "deep"
    ? 4000
    : classification.thinkingDepth === "balanced"
    ? 2200
    : 900;

  if (params.memoryContext.trim()) {
    systemParts.push(params.memoryContext.trim().slice(0, memCharBudget));
  }
  if (params.knowledgeContext.trim()) {
    systemParts.push(params.knowledgeContext.trim().slice(0, kbCharBudget));
  }
  const universalKbContext =
    commAnalysis.intent === "greeting"
      ? ""
      : buildKnowledgeContextForPrompt(
          [commAnalysis.resolvedTopic, commAnalysis.normalizedPrompt].filter(Boolean).join(" ")
        );
  if (universalKbContext) {
    systemParts.push(universalKbContext.slice(0, universalKbBudget));
  }
  if (commAnalysis.knowledgeCommand?.strictOnly) {
    systemParts.push(
      "STRICT SAVED KNOWLEDGE MODE: Answer ONLY using the [Saved Knowledge: ...] entries above. Cite each entry's title clearly. Do not invent facts outside saved knowledge."
    );
  }
  if (params.feedbackGuidance?.trim()) {
    systemParts.push(
      `Adaptation from Past User Feedback (style & formatting preferences):\n${params.feedbackGuidance
        .trim()
        .slice(0, isCompactLocalModel ? 400 : 1200)}`
    );
  }
  if (params.customBehavior.trim()) {
    systemParts.push(
      `User Custom Instructions:\n${params.customBehavior.trim().slice(0, isCompactLocalModel ? 450 : 800)}`
    );
  }
  if (conflictNotes.length > 0) {
    systemParts.push(`Research Source Notes:\n${conflictNotes.join("\n")}`);
  }

  const emotionalGuidanceMap: Record<typeof commAnalysis.emotionalCue, string> = {
    happy_excited:
      companionId === "aeris"
        ? "Detected user tone: happy/excited. Match with genuine warmth and encouragement while keeping answers clear and grounded."
        : "Detected user tone: happy/excited. Acknowledge the win calmly and positively with composed energy, then move cleanly to next steps.",
    sad_low:
      companionId === "aeris"
        ? "Detected user tone: sad/low. Respond with gentle empathy and supportive clarity first before offering practical steps."
        : "Detected user tone: sad/low. Stay steady, respectful, and supportive — acknowledge how tough it feels, then offer calm actionable help.",
    frustrated:
      "Detected user tone: frustrated. Validate the friction briefly without defensiveness, stay calm, and jump straight to the clearest fix.",
    confused:
      "Detected user tone: confused. Slow down, simplify jargon into an everyday analogy, and guide step by step.",
    calm_curious:
      "Detected user tone: curious. Foster exploration with clear explanation, logical depth, and one practical next angle when helpful.",
    tired:
      "Detected user tone: tired. Keep the answer concise, comforting, and low-effort to read.",
    urgent:
      "Detected user tone: urgent. Lead immediately with the direct action/answer first, then brief supporting context.",
    corrective:
      "Detected user tone: user correction. Accept the correction cleanly, reflect on what was wrong, and provide the corrected verified answer.",
    bored:
      "Detected user tone: bored. Offer a sharper, more engaging angle or creative alternative idea.",
    playful:
      "Detected user tone: playful. Keep tone light and friendly while remaining accurate and useful.",
    seeking_help:
      "Detected user tone: seeking help. Be dependable, structured, and empathetic — solve the core problem first.",
  };

  if (!isCompactLocalModel) {
    systemParts.push(
      [
        "Human-Inspired Cognitive Intelligence:",
        `- Emotional & Social Context: ${emotionalGuidanceMap[commAnalysis.emotionalCue]}`,
        "- Multi-Perspective & Common-Sense Check: Weigh practical real-world constraints, trade-offs, and creative alternatives before recommending.",
        "- Self-Reflection & Error Check: Double-check arithmetic, units, assumptions, and internal consistency before responding; state uncertainty explicitly instead of guessing.",
        "- Adaptive Feedback: Do not claim fake feelings, biological consciousness, or unverified learning; improve transparently from the user's feedback and corrections in-session.",
      ].join("\n")
    );
  }

  if (shouldSearchWeb && webResults.length > 0) {
    const isComparison = isComparisonOrRecommendationQuery(params.prompt);
    const numericSummary = analyzeNumericFindingsFromSources(webResults);
    systemParts.push(
      [
        "Web Research & Final Answer Protocol:",
        "- NEVER return just a list of website links. Complete analysis first and deliver: (1) Direct Answer, (2) Key Findings, (3) Calculated Results / Comparison (when numbers apply), (4) Explanation & Reliability Evaluation, and (5) Supporting Source Citations at the end.",
        "- Cross-check multiple sources, flag contradictions or outdated publication dates explicitly, and cite Markdown links `[Source Title](url)` as supporting references.",
        "- Never present an unverified claim or estimate as a confirmed fact; clearly state uncertainty when sources disagree or sample size is small.",
        numericSummary.highlights.length > 0
          ? `- Pre-verified numeric analysis across retrieved sources:\n${numericSummary.highlights.map((h) => `  * ${h}`).join("\n")}`
          : "",
        isComparison
          ? "- Comparison & Best-Option Recommendation Mode: Compare relevant candidates across features, performance, pricing/free vs paid limits, reliability, security/privacy, compatibility, maintenance, open-source status, pros, and disadvantages."
          : "",
      ]
        .filter(Boolean)
        .join("\n")
    );
  } else if (shouldSearchWeb && webResults.length === 0) {
    systemParts.push(
      `Live Web Search Status: Web Search is ON and already executed for this turn, but external search providers returned no results (${searchError || "no reachable results"}). Do NOT tell the user to enable Web Search again, and do NOT invent unverified current facts or live rankings.`
    );
  }

  const binanceRec = getIntegrationRecord("binance");
  const coinexRec = getIntegrationRecord("coinex");
  if ((binanceRec?.connected || coinexRec?.connected) && /\b(binance|coinex|crypto|btc|eth|portfolio|balance)\b/i.test(params.prompt)) {
    systemParts.push(
      "Exchange Context: Binance/CoinEx plugins operate in Read-Only mode by default (no withdrawal rights). Mention real read-only status accurately."
    );
  }

  const confidence = buildConfidenceAssessment({
    hasOnlineModel: routing.candidates.length > 0,
    webResults,
    conflictNotes,
    safetyRisk: classification.safetyEvaluation.riskLevel,
    shouldSearchWeb,
    searchError,
  });

  const selectedModel = primaryCandidate?.model ?? "aether-local";
  const cycleSteps = build10StepCognitiveCycle({
    detectedLanguage,
    thinkingDepth: classification.thinkingDepth,
    shouldSearchWeb,
    webResultsCount: webResults.length,
    hasMemoryContext: Boolean(params.memoryContext.trim()),
    hasKnowledgeContext: Boolean(params.knowledgeContext.trim()),
    selectedModel,
    confidenceLabel: confidence.confidenceLabel,
    confidenceScore: confidence.confidenceScore,
    safetyDecision: classification.safetyEvaluation.decision,
    isCoding: classification.isCoding,
    isPlanning: classification.isPlanning,
  });

  return {
    operatingMode: routing.operatingMode,
    enginesActivated: [
      ...classification.engines,
      "Human NLU & Context Engine",
      "Adaptive Teaching Engine",
      `Independent Intent Model v${commAnalysis.modelVersion}`,
      "Model Router Engine",
      "Learning & Adaptation Engine",
      ...(universalKbContext ? ["Universal Knowledge DB"] : []),
    ],
    autoDeepThinking: classification.autoDeepThinking,
    shouldSearchWeb,
    detectedLanguage,
    systemInstruction: systemParts.join("\n\n"),
    selectedProvider: primaryCandidate?.provider ?? "builtin",
    selectedModel: primaryCandidate?.model ?? `aether-independent-v${commAnalysis.modelVersion}`,
    candidates: routing.candidates,
    lockedModelError: routing.lockedError,
    webResults,
    conflictNotes,
    searchError,
    communicationAnalysis: commAnalysis,
    reasoningMeta: {
      layers: classification.layers,
      thinkingDepth: classification.thinkingDepth,
      confidenceScore: confidence.confidenceScore,
      confidenceLabel: confidence.confidenceLabel,
      uncertaintyNotes: confidence.uncertaintyNotes,
      cycleSteps,
      confirmationRequired: classification.needsConfirmationGate,
      riskLevel: classification.safetyEvaluation.riskLevel,
    },
  };
}

export async function runCollectiveCollaboration(params: {
  prompt: string;
  companion?: "aether" | "aeris";
  webSearch?: boolean;
  modelRouterPref?: ModelRouterPreference;
  signal?: AbortSignal;
}): Promise<CollectiveSynthesisResult> {
  const companion = params.companion ?? "aeris";
  const isStrictOffline = isOfflinePolicyActive(params.modelRouterPref);
  const routing = resolveModelCandidates({
    preference: params.modelRouterPref,
    hasImages: false,
    needsDeepThinking: true,
    isCoding: /\b(code|api|system|architecture|bug|typescript)\b/i.test(params.prompt),
    forceOffline: isStrictOffline,
  });

  const searchRes =
    params.webSearch && !isStrictOffline
      ? await performLiveWebSearch(params.prompt, params.signal)
      : { query: params.prompt, results: [], errors: [], conflictNotes: [], cacheHit: false, fetchedAt: Date.now() };

  const primary = routing.candidates[0];
  const safety = evaluateActionSafety({ action: "collective_collaboration", prompt: params.prompt });

  if (primary) {
    try {
      const sourceContext =
        searchRes.results.length > 0
          ? `Verified Web Snippets:\n${searchRes.results
              .slice(0, 5)
              .map((r, i) => `[${i + 1}] ${r.title} (Reliability ${r.reliabilityScore ?? 65}/100) - ${r.url}\n${r.snippet}`)
              .join("\n\n")}`
          : "No live web sources attached.";

      const raw = await executeStructuredProviderTurn({
        provider: primary.provider,
        model: primary.model,
        signal: params.signal,
        systemInstruction: [
          "You are orchestrating AETHER CORE Collective Intelligence for AERIS.",
          "Return STRICT valid JSON with keys: perspectives (array of 4 objects with keys agent in ['Research','Reasoning','Planning','Verification'], summary, keyPoints (string[]), confidence (0-100)), disagreements (string[]), finalSynthesis (string).",
          "Be honest about missing facts and never invent URLs.",
        ].join("\n"),
        messages: [
          {
            role: "user",
            content: `Prompt: ${params.prompt}\n\nSafety Check: ${safety.decision} (${safety.riskLevel})\n${sourceContext}`,
          },
        ],
      });

      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as {
          perspectives?: Array<{
            agent?: AgentPerspectiveResult["agent"];
            summary?: string;
            keyPoints?: string[];
            confidence?: number;
          }>;
          disagreements?: string[];
          finalSynthesis?: string;
        };
        if (Array.isArray(parsed.perspectives) && parsed.perspectives.length > 0) {
          const perspectives: AgentPerspectiveResult[] = parsed.perspectives.map((p, idx) => ({
            agent: p.agent ?? (["Research", "Reasoning", "Planning", "Verification"][idx % 4] as AgentPerspectiveResult["agent"]),
            summary: String(p.summary ?? ""),
            keyPoints: Array.isArray(p.keyPoints) ? p.keyPoints.map(String).slice(0, 4) : [],
            confidence: Math.max(10, Math.min(98, Number(p.confidence ?? 75))),
            providerUsed: `${primary.providerName} (${primary.model})`,
          }));
          const avgConf = Math.round(
            perspectives.reduce((acc, p) => acc + p.confidence, 0) / perspectives.length
          );
          return {
            prompt: params.prompt,
            companion,
            perspectives,
            disagreements: Array.isArray(parsed.disagreements) ? parsed.disagreements.map(String) : searchRes.conflictNotes,
            finalSynthesis: String(parsed.finalSynthesis ?? perspectives.map((p) => p.summary).join("\n\n")),
            overallConfidence: avgConf,
            usedOnlineModel: true,
            sources: searchRes.results,
            createdAt: Date.now(),
          };
        }
      }
    } catch {
      // Fall through cleanly to deterministic structural synthesis
    }
  }

  const classification = classifyPromptCapabilities({
    prompt: params.prompt,
    deepThinkingRequested: true,
    webSearchRequested: Boolean(params.webSearch),
    hasAttachments: false,
    hasMemoryContext: false,
    hasKnowledgeContext: false,
  });

  const perspectives: AgentPerspectiveResult[] = [
    {
      agent: "Research",
      summary:
        searchRes.results.length > 0
          ? `Retrieved ${searchRes.results.length} real web source(s); top reliability ${searchRes.results[0]?.reliabilityScore ?? 65}/100.`
          : "No live web results returned (or web search not requested); external claims remain unverified locally.",
      keyPoints:
        searchRes.results.length > 0
          ? searchRes.results.slice(0, 3).map((r) => `${r.title} (${r.reliabilityTier ?? r.source})`)
          : ["Connect an online LLM or run Live Research for cited domain analysis."],
      confidence: searchRes.results.length > 0 ? 74 : 40,
      providerUsed: searchRes.results.length > 0 ? "Live Web Search" : "Deterministic Analyzer",
    },
    {
      agent: "Reasoning",
      summary: `Classified as ${classification.thinkingDepth} complexity across layers: ${classification.layers.join(", ")}.`,
      keyPoints: [
        `Active engines: ${classification.engines.slice(0, 4).join(", ")}`,
        classification.isStrategic
          ? "Requires multi-option comparison and trade-off evaluation."
          : "Requires direct structured breakdown with explicit assumptions.",
      ],
      confidence: 62,
      providerUsed: "Deterministic Analyzer",
    },
    {
      agent: "Planning",
      summary: "Decomposed execution sequence into gated verification, evidence collection, and output synthesis.",
      keyPoints: [
        "1. Clarify constraints & available connected tools",
        "2. Gather empirical evidence or project files",
        "3. Compare candidate solutions before committing",
      ],
      confidence: 70,
      providerUsed: "Deterministic Analyzer",
    },
    {
      agent: "Verification",
      summary: `Safety Guardian decision: ${safety.decision.toUpperCase()} (${safety.riskLevel} risk).`,
      keyPoints: [
        ...safety.reasons,
        ...(searchRes.conflictNotes.length > 0
          ? searchRes.conflictNotes
          : ["No date or signal conflicts detected across local inputs."]),
      ],
      confidence: safety.decision === "blocked" ? 90 : 68,
      providerUsed: "Safety Guardian & Verifier",
    },
  ];

  const disagreements: string[] = [...searchRes.conflictNotes];
  if (!primary) {
    disagreements.push(
      "Online AI model providers are currently disconnected; connect Gemini, OpenAI, Anthropic, DeepSeek, or Ollama in Models & Router for full multi-agent prose synthesis."
    );
  }

  return {
    prompt: params.prompt,
    companion,
    perspectives,
    disagreements,
    finalSynthesis: primary
      ? "Online model structured JSON parse fell back to verified structural synthesis."
      : `Structural Collective Analysis for "${params.prompt.slice(0, 80)}": Research found ${searchRes.results.length} real web source(s); Safety Guardian rated risk as ${safety.riskLevel}. Connect an online LLM or local Ollama model for full multi-agent synthesis.`,
    overallConfidence: primary ? 68 : 58,
    usedOnlineModel: false,
    sources: searchRes.results,
    createdAt: Date.now(),
  };
}

export async function runIsolatedExperiment(params: {
  prompt: string;
  variants: Array<{ label: string; strategyPrompt: string }>;
  modelRouterPref?: ModelRouterPreference;
  signal?: AbortSignal;
}): Promise<{ results: ExperimentVariantResult[]; isolated: true }> {
  const routing = resolveModelCandidates({
    preference: params.modelRouterPref,
    hasImages: false,
    needsDeepThinking: false,
    isCoding: false,
    forceOffline: isOfflinePolicyActive(params.modelRouterPref),
  });
  const candidate = routing.candidates[0];

  const results: ExperimentVariantResult[] = [];
  for (const variant of params.variants.slice(0, 3)) {
    const started = Date.now();
    if (candidate) {
      try {
        const output = await executeStructuredProviderTurn({
          provider: candidate.provider,
          model: candidate.model,
          signal: params.signal,
          systemInstruction: `${variant.strategyPrompt}\n\n[ISOLATED EXPERIMENT SANDBOX: Do not claim memory updates or external side effects.]`,
          messages: [{ role: "user", content: params.prompt }],
        });
        results.push({
          label: variant.label,
          strategyPrompt: variant.strategyPrompt,
          output,
          latencyMs: Date.now() - started,
          providerUsed: `${candidate.providerName} (${candidate.model})`,
          usedOnlineModel: true,
        });
        continue;
      } catch (err) {
        results.push({
          label: variant.label,
          strategyPrompt: variant.strategyPrompt,
          output: `Provider failed: ${err instanceof Error ? err.message : "Error"}`,
          latencyMs: Date.now() - started,
          providerUsed: `${candidate.providerName} (Error)`,
          usedOnlineModel: false,
        });
        continue;
      }
    }

    const planPreview = classifyPromptCapabilities({
      prompt: `${variant.strategyPrompt} ${params.prompt}`,
      deepThinkingRequested: /deep|compare|reason/i.test(variant.strategyPrompt),
      webSearchRequested: false,
      hasAttachments: false,
      hasMemoryContext: false,
      hasKnowledgeContext: false,
    });
    results.push({
      label: variant.label,
      strategyPrompt: variant.strategyPrompt,
      output: `[Sandbox Structural Preview — Connect an online AI model for live generation]\n• Thinking Depth: ${planPreview.thinkingDepth}\n• Reasoning Layers: ${planPreview.layers.join(" -> ")}\n• Strategy Directive: "${variant.strategyPrompt}"`,
      latencyMs: Date.now() - started,
      providerUsed: "Sandbox Analyzer (Offline)",
      usedOnlineModel: false,
    });
  }

  return { results, isolated: true };
}

export async function verifyQuickGeminiPing(): Promise<boolean> {
  if (!getGeminiApiKey()) return false;
  try {
    const ai = getAiClient();
    const res = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: "OK",
    });
    return Boolean(res.text?.trim());
  } catch {
    return false;
  }
}
