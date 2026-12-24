import fs from "node:fs";
import path from "node:path";
import {
  type Content,
  type Part,
  ThinkingLevel,
} from "@google/genai";
import { getAiClient, getGeminiApiKey } from "./gemini.ts";
import {
  getDecryptedSecret,
  getIntegrationRecord,
  incrementIntegrationUsage,
  listIntegrations,
  recordPluginLog,
  redactSecrets,
  registerIntegrationCleanupHook,
  validateExternalEndpointUrl,
  validateOllamaEndpointUrl,
} from "./integrationsVault.ts";
import {
  getLocalLlmDiagnostics,
  getManagedLocalLlmEndpoint,
} from "./localLlmManager.ts";
import { getAppSetting, setAppSetting } from "./database.ts";

export type AiChatProviderId =
  | "gemini"
  | "openai"
  | "anthropic"
  | "openrouter"
  | "groq"
  | "mistral"
  | "deepseek"
  | "ollama"
  | "llama_cpp"
  | "opensource_llm";

export interface ChatAttachmentInput {
  name: string;
  mimeType: string;
  dataBase64?: string;
  textContent?: string;
}

export interface ChatMessageInput {
  role: "user" | "assistant";
  content: string;
  attachments?: ChatAttachmentInput[];
  deviceAutomation?: Record<string, unknown>;
}

export type RouterOperatingMode = "auto" | "online" | "offline";

export interface ModelRouterPreference {
  mode: "auto" | "locked";
  operatingMode?: RouterOperatingMode;
  preferLocalWebLlm?: boolean;
  provider?: AiChatProviderId;
  model?: string;
  speedBias?: "fast" | "balanced" | "quality";
}

export interface RoutedModelCandidate {
  provider: AiChatProviderId;
  providerName: string;
  model: string;
  connected: boolean;
  enabled: boolean;
  supportsVision: boolean;
  supportsThinking: boolean;
  contextWindow?: string;
  speedTier?: "Fast" | "Balanced" | "Deep";
  pricingNote?: string;
}

export interface ProviderRuntimeTelemetry {
  provider: AiChatProviderId;
  requests: number;
  successes: number;
  errors: number;
  ttftMsAvg: number;
  latencyMsAvg: number;
  lastTtftMs: number | null;
  lastLatencyMs: number | null;
  lastError?: string;
  lastCheckedAt: number;
}

const providerTelemetryMap = new Map<AiChatProviderId, ProviderRuntimeTelemetry>();

function recordProviderTelemetry(input: {
  provider: AiChatProviderId;
  ok: boolean;
  ttftMs: number | null;
  latencyMs: number;
  error?: string;
}): void {
  const prev = providerTelemetryMap.get(input.provider) ?? {
    provider: input.provider,
    requests: 0,
    successes: 0,
    errors: 0,
    ttftMsAvg: 0,
    latencyMsAvg: 0,
    lastTtftMs: null,
    lastLatencyMs: null,
    lastCheckedAt: 0,
  };
  const nextReq = prev.requests + 1;
  const nextSuccess = prev.successes + (input.ok ? 1 : 0);
  const nextErrors = prev.errors + (input.ok ? 0 : 1);
  const nextTtftAvg =
    input.ttftMs !== null
      ? prev.lastTtftMs === null
        ? input.ttftMs
        : Math.round(prev.ttftMsAvg * 0.7 + input.ttftMs * 0.3)
      : prev.ttftMsAvg;
  const nextLatencyAvg =
    prev.requests === 0
      ? input.latencyMs
      : Math.round(prev.latencyMsAvg * 0.7 + input.latencyMs * 0.3);

  providerTelemetryMap.set(input.provider, {
    provider: input.provider,
    requests: nextReq,
    successes: nextSuccess,
    errors: nextErrors,
    ttftMsAvg: nextTtftAvg,
    latencyMsAvg: nextLatencyAvg,
    lastTtftMs: input.ttftMs ?? prev.lastTtftMs,
    lastLatencyMs: input.latencyMs,
    lastError: input.ok ? undefined : input.error,
    lastCheckedAt: Date.now(),
  });
}

export function getProviderTelemetrySnapshot(): ProviderRuntimeTelemetry[] {
  return AI_CHAT_PROVIDERS.map(
    (id) =>
      providerTelemetryMap.get(id) ?? {
        provider: id,
        requests: 0,
        successes: 0,
        errors: 0,
        ttftMsAvg: 0,
        latencyMsAvg: 0,
        lastTtftMs: null,
        lastLatencyMs: null,
        lastCheckedAt: 0,
      }
  );
}

const AI_CHAT_PROVIDERS: AiChatProviderId[] = [
  "gemini",
  "openai",
  "anthropic",
  "openrouter",
  "groq",
  "mistral",
  "deepseek",
  "ollama",
  "llama_cpp",
  "opensource_llm",
];

const ROUTER_POLICY_FILE = path.resolve(process.cwd(), ".aether-data", "router-policy.json");

function loadServerOperatingMode(): "auto" | "online" | "offline" {
  try {
    if (fs.existsSync(ROUTER_POLICY_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ROUTER_POLICY_FILE, "utf8")) as {
        operatingMode?: string;
      };
      if (
        parsed.operatingMode === "auto" ||
        parsed.operatingMode === "online" ||
        parsed.operatingMode === "offline"
      ) {
        return parsed.operatingMode;
      }
    }
    const dbMode = getAppSetting<string>("router_operating_mode");
    if (dbMode === "auto" || dbMode === "online" || dbMode === "offline") {
      return dbMode;
    }
  } catch {
    // Fallback cleanly to auto
  }
  return "auto";
}

let serverOperatingMode: "auto" | "online" | "offline" = loadServerOperatingMode();

export function getServerOperatingMode(): "auto" | "online" | "offline" {
  return serverOperatingMode;
}

export function setServerOperatingMode(
  mode: "auto" | "online" | "offline"
): "auto" | "online" | "offline" {
  serverOperatingMode = mode;
  try {
    fs.mkdirSync(path.dirname(ROUTER_POLICY_FILE), { recursive: true });
    fs.writeFileSync(
      ROUTER_POLICY_FILE,
      JSON.stringify({ operatingMode: mode, updatedAt: Date.now() }, null, 2),
      { encoding: "utf8", mode: 0o600 }
    );
  } catch {
    // Non-fatal in read-only env
  }
  setAppSetting("router_operating_mode", mode);
  return serverOperatingMode;
}

export function isOfflinePolicyActive(
  preference?: ModelRouterPreference,
  forceOffline?: boolean
): boolean {
  if (forceOffline === true) return true;
  if (preference?.operatingMode === "offline") return true;
  if (serverOperatingMode === "offline" && preference?.operatingMode !== "online") return true;
  return false;
}

export type UniversalIntelligenceMode =
  | "local-first"
  | "local-only"
  | "api-preferred"
  | "cloud-preferred"
  | "hybrid-auto";

const VALID_UNIVERSAL_MODES: UniversalIntelligenceMode[] = [
  "local-first",
  "local-only",
  "api-preferred",
  "cloud-preferred",
  "hybrid-auto",
];

function loadServerUniversalMode(): UniversalIntelligenceMode {
  try {
    if (fs.existsSync(ROUTER_POLICY_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ROUTER_POLICY_FILE, "utf8")) as {
        universalMode?: string;
        operatingMode?: string;
      };
      if (parsed.universalMode && VALID_UNIVERSAL_MODES.includes(parsed.universalMode as UniversalIntelligenceMode)) {
        return parsed.universalMode as UniversalIntelligenceMode;
      }
      if (parsed.operatingMode === "offline") return "local-only";
      if (parsed.operatingMode === "online") return "api-preferred";
    }
    const dbMode = getAppSetting<string>("universal_intelligence_mode");
    if (dbMode && VALID_UNIVERSAL_MODES.includes(dbMode as UniversalIntelligenceMode)) {
      return dbMode as UniversalIntelligenceMode;
    }
  } catch {
    // Fallback cleanly to local-first
  }
  return serverOperatingMode === "offline" ? "local-only" : "local-first";
}

let serverUniversalMode: UniversalIntelligenceMode = loadServerUniversalMode();

export function getServerUniversalMode(): UniversalIntelligenceMode {
  return serverUniversalMode;
}

export function setServerUniversalMode(mode: UniversalIntelligenceMode): UniversalIntelligenceMode {
  serverUniversalMode = mode;
  // Sync underlying legacy operatingMode so existing offline/online checks respect the unified router
  const mappedOperatingMode: RouterOperatingMode =
    mode === "local-only"
      ? "offline"
      : mode === "api-preferred" || mode === "cloud-preferred"
      ? "online"
      : "auto";
  serverOperatingMode = mappedOperatingMode;
  try {
    fs.mkdirSync(path.dirname(ROUTER_POLICY_FILE), { recursive: true });
    fs.writeFileSync(
      ROUTER_POLICY_FILE,
      JSON.stringify(
        {
          operatingMode: mappedOperatingMode,
          universalMode: mode,
          updatedAt: Date.now(),
        },
        null,
        2
      ),
      { encoding: "utf8", mode: 0o600 }
    );
  } catch {
    // Non-fatal in read-only env
  }
  setAppSetting("universal_intelligence_mode", mode);
  setAppSetting("router_operating_mode", mappedOperatingMode);
  return serverUniversalMode;
}

const SERVER_PRIVACY_REGEX =
  /\b(password|passcode|otp|pin|credit\s*card|debit\s*card|cvv|ssn|aadhaar|pan\s*card|bank\s*account|private\s*key|secret\s*key|api\s*key|medical\s*record|confidential)\b/i;

export interface ServerUniversalRouteSummary {
  activeMode: UniversalIntelligenceMode;
  operatingMode: RouterOperatingMode;
  activeTier: "local-ai" | "no-api-internal" | "api" | "cloud";
  providerSelected: string;
  isAiPowered: boolean;
  isProceduralOrRuleBased: boolean;
  privacyProtected: boolean;
  reason: string;
  fallbackChain: string[];
}

export function selectUniversalRoute(input: {
  task: "chat" | "reasoning" | "image" | "video" | "voice" | "3d" | "vision" | "search";
  prompt?: string;
  explicitApi?: boolean;
  modeOverride?: UniversalIntelligenceMode;
}): ServerUniversalRouteSummary {
  const mode = input.modeOverride ?? serverUniversalMode;
  const prompt = input.prompt ?? "";
  const isPrivate = SERVER_PRIVACY_REGEX.test(prompt);
  const diags = getProviderConnectionDiagnostics();
  const localAiAvailable = diags.some((d) => d.isLocal && d.available);
  const cloudApiAvailable = diags.some((d) => !d.isLocal && d.available);
  const meshyRec = getIntegrationRecord("meshy_3d");
  const tripoRec = getIntegrationRecord("tripo_3d");
  const hasMeshy = Boolean(meshyRec?.enabled && getDecryptedSecret("meshy_3d")?.apiKey?.trim());
  const hasTripo = Boolean(tripoRec?.enabled && getDecryptedSecret("tripo_3d")?.apiKey?.trim());
  const hasCloud3D = hasMeshy || hasTripo;
  const localProvider = localAiAvailable ? "llama_cpp/ollama" : "aether-internal-engine";

  if (mode === "local-only") {
    return {
      activeMode: mode,
      operatingMode: "offline",
      activeTier: localAiAvailable && (input.task === "chat" || input.task === "reasoning") ? "local-ai" : "no-api-internal",
      providerSelected:
        input.task === "3d"
          ? "threejs-procedural-pbr"
          : input.task === "image"
          ? "procedural-image"
          : input.task === "video"
          ? "unavailable-in-offline-mode"
          : input.task === "search"
          ? "local-knowledge-rag"
          : input.task === "voice"
          ? "browser-speech-synthesis"
          : localProvider,
      isAiPowered: localAiAvailable && (input.task === "chat" || input.task === "reasoning"),
      isProceduralOrRuleBased: !(localAiAvailable && (input.task === "chat" || input.task === "reasoning")),
      privacyProtected: true,
      reason: "Strict No-API Only mode prevents all external network inference.",
      fallbackChain: [localProvider],
    };
  }

  if (isPrivate && !input.explicitApi && (mode === "local-first" || mode === "hybrid-auto")) {
    return {
      activeMode: mode,
      operatingMode: serverOperatingMode,
      activeTier: localAiAvailable ? "local-ai" : "no-api-internal",
      providerSelected: localProvider,
      isAiPowered: localAiAvailable,
      isProceduralOrRuleBased: !localAiAvailable,
      privacyProtected: true,
      reason: "Privacy-sensitive prompt kept on-device instead of sending to external APIs.",
      fallbackChain: [localProvider],
    };
  }

  const externalAllowed =
    Boolean(input.explicitApi) ||
    mode === "api-preferred" ||
    mode === "cloud-preferred" ||
    (mode === "hybrid-auto" && prompt.length > 320);

  if (externalAllowed) {
    if (input.task === "3d" && hasCloud3D) {
      return {
        activeMode: mode,
        operatingMode: serverOperatingMode,
        activeTier: mode === "cloud-preferred" ? "cloud" : "api",
        providerSelected: hasMeshy ? "meshy-api" : "tripo-api",
        isAiPowered: true,
        isProceduralOrRuleBased: false,
        privacyProtected: false,
        reason: "Configured cloud 3D API selected with local volumetric/PBR fallback.",
        fallbackChain: ["cloud-3d-api", "threejs-procedural-pbr"],
      };
    }
    if (input.task === "video" && getGeminiApiKey()) {
      return {
        activeMode: mode,
        operatingMode: serverOperatingMode,
        activeTier: mode === "cloud-preferred" ? "cloud" : "api",
        providerSelected: "gemini-omni-1.2-flash",
        isAiPowered: true,
        isProceduralOrRuleBased: false,
        privacyProtected: false,
        reason: "Configured Gemini video capability selected (billing-enabled key required).",
        fallbackChain: ["gemini-omni-1.2-flash"],
      };
    }
    if (input.task === "search") {
      const searchProvider =
        getIntegrationRecord("tavily_search")?.enabled && getDecryptedSecret("tavily_search")?.apiKey
          ? "tavily_search"
          : getIntegrationRecord("brave_search")?.enabled && getDecryptedSecret("brave_search")?.apiKey
          ? "brave_search"
          : getIntegrationRecord("google_search")?.enabled && getDecryptedSecret("google_search")?.apiKey
          ? "google_search"
          : "public-web-meta-search";
      return {
        activeMode: mode,
        operatingMode: serverOperatingMode,
        activeTier: searchProvider === "public-web-meta-search" ? "api" : mode === "cloud-preferred" ? "cloud" : "api",
        providerSelected: searchProvider,
        isAiPowered: searchProvider !== "public-web-meta-search",
        isProceduralOrRuleBased: false,
        privacyProtected: false,
        reason: `Routed web research to ${searchProvider} with local knowledge RAG fallback.`,
        fallbackChain: [searchProvider, "local-knowledge-rag"],
      };
    }
    if (cloudApiAvailable && input.task !== "3d") {
      const topCloud = diags.find((d) => !d.isLocal && d.available);
      return {
        activeMode: mode,
        operatingMode: serverOperatingMode,
        activeTier: mode === "cloud-preferred" ? "cloud" : "api",
        providerSelected: topCloud?.provider ?? "gemini",
        isAiPowered: true,
        isProceduralOrRuleBased: false,
        privacyProtected: false,
        reason: `Routed to configured provider (${topCloud?.providerName ?? "API"}) with local fallback.`,
        fallbackChain: [topCloud?.provider ?? "api", localProvider],
      };
    }
  }

  const isLocalModel = localAiAvailable && (input.task === "chat" || input.task === "reasoning");
  return {
    activeMode: mode,
    operatingMode: serverOperatingMode,
    activeTier: isLocalModel ? "local-ai" : "no-api-internal",
    providerSelected:
      input.task === "3d"
        ? "threejs-procedural-pbr"
        : input.task === "image"
        ? "procedural-image"
        : input.task === "video"
        ? "requires-cloud-video-api"
        : input.task === "search"
        ? "local-knowledge-rag"
        : input.task === "voice"
        ? "browser-speech-synthesis"
        : localProvider,
    isAiPowered: isLocalModel,
    isProceduralOrRuleBased: !isLocalModel,
    privacyProtected: true,
    reason:
      externalAllowed && !cloudApiAvailable
        ? "No external provider configured/reachable; fell back cleanly to local/no-API engine."
        : "Using local/no-API engine under unified Local-First policy.",
    fallbackChain: [localProvider],
  };
}

export function clearProviderTelemetry(provider: AiChatProviderId): void {
  providerTelemetryMap.delete(provider);
}

for (const pid of AI_CHAT_PROVIDERS) {
  registerIntegrationCleanupHook(pid, () => {
    clearProviderTelemetry(pid);
  });
}

const PROVIDER_META: Record<
  AiChatProviderId,
  { contextWindow: string; speedTier: "Fast" | "Balanced" | "Deep"; pricingNote: string }
> = {
  gemini: { contextWindow: "1M tokens", speedTier: "Balanced", pricingNote: "Server-managed key" },
  openai: { contextWindow: "128K tokens", speedTier: "Balanced", pricingNote: "Cloud API key" },
  anthropic: { contextWindow: "200K tokens", speedTier: "Deep", pricingNote: "Cloud API key" },
  openrouter: { contextWindow: "Multi-model", speedTier: "Balanced", pricingNote: "Unified gateway" },
  groq: { contextWindow: "128K tokens", speedTier: "Fast", pricingNote: "High-speed LPU" },
  mistral: { contextWindow: "128K tokens", speedTier: "Balanced", pricingNote: "Cloud API key" },
  deepseek: { contextWindow: "64K tokens", speedTier: "Deep", pricingNote: "Reasoning API" },
  ollama: { contextWindow: "Local RAM", speedTier: "Fast", pricingNote: "Free local runtime" },
  llama_cpp: { contextWindow: "Local RAM/VRAM", speedTier: "Fast", pricingNote: "Local GGUF runtime" },
  opensource_llm: { contextWindow: "Custom", speedTier: "Balanced", pricingNote: "Self-hosted HTTPS" },
};

export type ProviderConnectionState =
  | "NOT_CONFIGURED"
  | "CONFIGURATION_REQUIRED"
  | "CONNECTING"
  | "CONNECTED"
  | "AUTHENTICATION_FAILED"
  | "MODEL_MISSING"
  | "RUNTIME_UNAVAILABLE"
  | "INFERENCE_VERIFIED"
  | "CONNECTION_LOST"
  | "RECOVERY_REQUIRED";

export interface ProviderConnectionDiagnostic {
  provider: AiChatProviderId;
  providerName: string;
  state: ProviderConnectionState;
  available: boolean;
  model: string;
  detail: string;
  isLocal: boolean;
  lastCheckedAt: number;
}

export function getProviderConnectionDiagnostics(): ProviderConnectionDiagnostic[] {
  const all = listIntegrations();
  const managedLocal = getManagedLocalLlmEndpoint();
  const localDiag = getLocalLlmDiagnostics();
  const now = Date.now();

  return AI_CHAT_PROVIDERS.map((id) => {
    const rec = all.find((x) => x.id === id);
    const telemetry = providerTelemetryMap.get(id);
    const defaultModel = rec?.modelName || getDefaultModelForProvider(id);

    if (id === "llama_cpp") {
      if (managedLocal.operational) {
        return {
          provider: id,
          providerName: "AETHER Local LLM (llama.cpp)",
          state: "INFERENCE_VERIFIED",
          available: rec?.enabled !== false,
          model: managedLocal.modelId || defaultModel,
          detail: `Verified active on localhost:${localDiag.runtimePort ?? "?"} (${localDiag.lastTokensPerSec ?? "?"} tok/s).`,
          isLocal: true,
          lastCheckedAt: localDiag.lastInferenceAt ?? localDiag.checkedAt,
        };
      }
      const explicitEndpoint = process.env.LLAMA_CPP_BASE_URL?.trim() || (rec?.connected ? rec.endpointUrl : undefined);
      if (explicitEndpoint) {
        return {
          provider: id,
          providerName: rec?.name ?? "llama.cpp",
          state: rec?.lastTestStatus === "ok" ? "INFERENCE_VERIFIED" : "CONNECTED",
          available: rec?.enabled !== false,
          model: defaultModel,
          detail: `External llama.cpp endpoint configured (${explicitEndpoint}).`,
          isLocal: true,
          lastCheckedAt: rec?.lastTestedAt ?? now,
        };
      }
      const state: ProviderConnectionState = !localDiag.runtimeAvailable
        ? "RUNTIME_UNAVAILABLE"
        : localDiag.lifecycleState === "INITIALIZING" || localDiag.lifecycleState === "DOWNLOADING"
        ? "CONNECTING"
        : localDiag.lifecycleState === "CONNECTION_LOST"
        ? "CONNECTION_LOST"
        : localDiag.lifecycleState === "RECOVERY_REQUIRED" || localDiag.lifecycleState === "CORRUPTED"
        ? "RECOVERY_REQUIRED"
        : "MODEL_MISSING";
      return {
        provider: id,
        providerName: "AETHER Local LLM (llama.cpp)",
        state,
        available: false,
        model: localDiag.activeModelId || defaultModel,
        detail:
          localDiag.lastError ||
          (!localDiag.runtimeAvailable
            ? "llama-server binary is not installed in .aether-runtime/llama-cpp."
            : "No verified GGUF model initialized on disk."),
        isLocal: true,
        lastCheckedAt: localDiag.checkedAt,
      };
    }

    if (id === "ollama") {
      const endpoint = rec?.endpointUrl || process.env.OLLAMA_BASE_URL?.trim();
      const configured = Boolean((rec?.connected || process.env.OLLAMA_BASE_URL?.trim()) && endpoint);
      const authOrReachErr = telemetry?.lastError || (rec?.lastTestStatus === "error" ? rec.lastTestMessage : undefined);
      const state: ProviderConnectionState = !configured
        ? "NOT_CONFIGURED"
        : authOrReachErr && /ECONNREFUSED|timeout|unreachable/i.test(authOrReachErr)
        ? "RUNTIME_UNAVAILABLE"
        : rec?.lastTestStatus === "ok" || (telemetry?.successes ?? 0) > 0
        ? "INFERENCE_VERIFIED"
        : "CONNECTED";
      return {
        provider: id,
        providerName: rec?.name ?? "Ollama (Local)",
        state,
        available: configured && rec?.enabled !== false && state !== "RUNTIME_UNAVAILABLE",
        model: defaultModel,
        detail: configured
          ? authOrReachErr || `Configured at ${endpoint}`
          : "Ollama base URL not configured.",
        isLocal: true,
        lastCheckedAt: telemetry?.lastCheckedAt || rec?.lastTestedAt || now,
      };
    }

    if (id === "gemini") {
      const hasKey = Boolean(getGeminiApiKey() || getDecryptedSecret("gemini")?.apiKey);
      const errMsg = telemetry?.lastError || (rec?.lastTestStatus === "error" ? rec.lastTestMessage : undefined);
      const authFailed = Boolean(errMsg && /401|403|API_KEY_INVALID|rejected|PERMISSION_DENIED/i.test(errMsg));
      const state: ProviderConnectionState = !hasKey
        ? "NOT_CONFIGURED"
        : authFailed
        ? "AUTHENTICATION_FAILED"
        : rec?.lastTestStatus === "ok" || (telemetry?.successes ?? 0) > 0
        ? "INFERENCE_VERIFIED"
        : "CONNECTED";
      return {
        provider: id,
        providerName: rec?.name ?? "Google Gemini",
        state,
        available: hasKey && rec?.enabled !== false && !authFailed,
        model: defaultModel,
        detail: !hasKey
          ? "GEMINI_API_KEY is unset."
          : errMsg || "Gemini API key configured.",
        isLocal: false,
        lastCheckedAt: telemetry?.lastCheckedAt || rec?.lastTestedAt || now,
      };
    }

    if (id === "opensource_llm") {
      const configured = Boolean(rec?.connected && rec?.endpointUrl);
      const state: ProviderConnectionState = !configured
        ? "NOT_CONFIGURED"
        : rec?.lastTestStatus === "ok"
        ? "INFERENCE_VERIFIED"
        : "CONNECTED";
      return {
        provider: id,
        providerName: rec?.name ?? "Self-Hosted Open LLM",
        state,
        available: configured && rec?.enabled !== false,
        model: defaultModel,
        detail: configured ? `Endpoint: ${rec?.endpointUrl}` : "No endpoint URL configured.",
        isLocal: false,
        lastCheckedAt: rec?.lastTestedAt ?? now,
      };
    }

    const hasKey = Boolean(rec?.connected && getDecryptedSecret(id)?.apiKey);
    const errMsg = telemetry?.lastError || (rec?.lastTestStatus === "error" ? rec.lastTestMessage : undefined);
    const authFailed = Boolean(errMsg && /401|403|invalid x-api-key|incorrect api key|rejected/i.test(errMsg));
    const state: ProviderConnectionState = !hasKey
      ? "NOT_CONFIGURED"
      : authFailed
      ? "AUTHENTICATION_FAILED"
      : rec?.lastTestStatus === "ok" || (telemetry?.successes ?? 0) > 0
      ? "INFERENCE_VERIFIED"
      : "CONNECTED";
    return {
      provider: id,
      providerName: rec?.name ?? id,
      state,
      available: hasKey && rec?.enabled !== false && !authFailed,
      model: defaultModel,
      detail: !hasKey ? "API key not configured." : errMsg || "API key configured.",
      isLocal: false,
      lastCheckedAt: telemetry?.lastCheckedAt || rec?.lastTestedAt || now,
    };
  });
}

export function listAvailableAiModels(): RoutedModelCandidate[] {
  const all = listIntegrations();
  const managedLocal = getManagedLocalLlmEndpoint();
  const out: RoutedModelCandidate[] = [];
  for (const id of AI_CHAT_PROVIDERS) {
    const item = all.find((x) => x.id === id);
    if (!item) continue;
    const meta = PROVIDER_META[id];
    const isManagedLlama = id === "llama_cpp" && managedLocal.operational;
    out.push({
      provider: id,
      providerName: isManagedLlama ? "AETHER Local LLM (llama.cpp)" : item.name,
      model: isManagedLlama
        ? managedLocal.modelId || item.modelName || getDefaultModelForProvider(id)
        : item.modelName || getDefaultModelForProvider(id),
      connected: isManagedLlama ? item.enabled !== false : item.connected,
      enabled: item.enabled,
      supportsVision: id === "gemini" || id === "openai" || id === "anthropic" || id === "openrouter",
      supportsThinking: id === "gemini" || id === "deepseek" || id === "anthropic" || id === "ollama",
      contextWindow: meta.contextWindow,
      speedTier: meta.speedTier,
      pricingNote: isManagedLlama ? "Local GGUF (Verified)" : meta.pricingNote,
    });
  }
  return out;
}

export function getDefaultModelForProvider(id: AiChatProviderId): string {
  switch (id) {
    case "gemini":
      return "gemini-4-hydrogen";
    case "openai":
      return "gpt-4o-mini";
    case "anthropic":
      return "claude-3-7-sonnet-latest";
    case "openrouter":
      return "anthropic/claude-3.5-sonnet";
    case "groq":
      return "llama-3.3-70b-versatile";
    case "mistral":
      return "mistral-large-latest";
    case "deepseek":
      return "deepseek-chat";
    case "ollama":
      return "llama3.2";
    case "llama_cpp":
      return "local-gguf";
    case "opensource_llm":
      return "meta-llama/Llama-3.3-70B-Instruct-Turbo";
  }
}

export function isLoopbackLocalEndpoint(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    const h = parsed.hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "::1";
  } catch {
    return false;
  }
}

export function resolveModelCandidates(params: {
  preference?: ModelRouterPreference;
  hasImages: boolean;
  needsDeepThinking: boolean;
  isCoding: boolean;
  forceOffline: boolean;
}): {
  operatingMode: RouterOperatingMode;
  locked: boolean;
  candidates: Array<{ provider: AiChatProviderId; model: string; providerName: string }>;
  lockedError?: string;
} {
  const operatingMode: RouterOperatingMode = isOfflinePolicyActive(
    params.preference,
    params.forceOffline
  )
    ? "offline"
    : params.preference?.operatingMode ?? serverOperatingMode;

  const all = listIntegrations();
  const managedLocal = getManagedLocalLlmEndpoint();
  const activeProviders = AI_CHAT_PROVIDERS.map((id) => {
    const rec = all.find((x) => x.id === id);
    const localEndpoint =
      id === "ollama"
        ? rec?.endpointUrl || process.env.OLLAMA_BASE_URL?.trim()
        : id === "llama_cpp"
        ? process.env.LLAMA_CPP_BASE_URL?.trim() ||
          rec?.endpointUrl ||
          (managedLocal.operational ? managedLocal.endpointUrl ?? undefined : undefined)
        : rec?.endpointUrl;
    const hasSecret =
      id === "gemini"
        ? Boolean(getGeminiApiKey() || getDecryptedSecret("gemini")?.apiKey)
        : id === "ollama"
        ? Boolean((rec?.connected || process.env.OLLAMA_BASE_URL?.trim()) && localEndpoint)
        : id === "llama_cpp"
        ? Boolean(
            (managedLocal.operational || rec?.connected || process.env.LLAMA_CPP_BASE_URL?.trim()) &&
              localEndpoint
          )
        : id === "opensource_llm"
        ? Boolean(rec?.connected && rec?.endpointUrl)
        : Boolean(rec?.connected && getDecryptedSecret(id)?.apiKey);
    const isTrulyLocal =
      (id === "ollama" || id === "llama_cpp") && isLoopbackLocalEndpoint(localEndpoint);
    const isManagedLlama = id === "llama_cpp" && managedLocal.operational;
    return {
      id,
      name: isManagedLlama ? "AETHER Local LLM (llama.cpp)" : rec?.name ?? id,
      connected: hasSecret,
      enabled: rec?.enabled ?? true,
      canGenerate: rec?.permissions.generateContent ?? true,
      model: isManagedLlama
        ? managedLocal.modelId || rec?.modelName || getDefaultModelForProvider(id)
        : rec?.modelName || getDefaultModelForProvider(id),
      isTrulyLocal,
    };
  });

  const pref = params.preference;
  const explicitlySelectedLocalInOnline =
    operatingMode === "online" &&
    pref?.mode === "locked" &&
    (pref.provider === "llama_cpp" || pref.provider === "ollama");

  // OFFLINE MODE: Strictly permit ONLY verified localhost local engines; NEVER cloud APIs.
  // ONLINE MODE: Permit cloud providers by default, plus local models when explicitly selected.
  const modeFiltered = activeProviders.filter((p) => {
    if (operatingMode === "offline") return p.isTrulyLocal;
    if (operatingMode === "online") {
      return explicitlySelectedLocalInOnline ? p.id === pref?.provider : !p.isTrulyLocal;
    }
    return true;
  });

  if (pref?.mode === "locked" && pref.provider) {
    const target = modeFiltered.find((p) => p.id === pref.provider);
    if (!target) {
      return {
        operatingMode,
        locked: true,
        candidates: [],
        lockedError:
          operatingMode === "offline"
            ? `Offline mode is active — cloud provider '${pref.provider}' cannot be used without switching to Auto or Online mode.`
            : `Locked model provider '${pref.provider}' is not available in ${operatingMode} mode.`,
      };
    }
    if (!target.connected) {
      return {
        operatingMode,
        locked: true,
        candidates: [],
        lockedError: `Locked model provider '${target.name}' is not connected. Connect its API key or switch Model Router to Auto.`,
      };
    }
    if (!target.enabled || !target.canGenerate) {
      return {
        operatingMode,
        locked: true,
        candidates: [],
        lockedError: `Locked model provider '${target.name}' is currently disabled or lacks Generate permission.`,
      };
    }
    return {
      operatingMode,
      locked: true,
      candidates: [
        {
          provider: target.id,
          providerName: target.name,
          model: pref.model?.trim() || target.model,
        },
      ],
    };
  }

  const diags = new Map(getProviderConnectionDiagnostics().map((d) => [d.provider, d]));
  const usable = modeFiltered.filter((p) => {
    if (!p.connected || !p.enabled || !p.canGenerate) return false;
    const d = diags.get(p.id);
    if (d && d.state === "AUTHENTICATION_FAILED") return false;
    return true;
  });
  const effectiveUsable = usable.length > 0 ? usable : modeFiltered.filter((p) => p.connected && p.enabled && p.canGenerate);
  if (effectiveUsable.length === 0) {
    return { operatingMode, locked: false, candidates: [] };
  }

  // Score by task fit, verified health, local preference, & latency bias
  const scored = effectiveUsable
    .map((p) => {
      let score = 0;
      const d = diags.get(p.id);
      if (d?.state === "INFERENCE_VERIFIED") score += 12;
      if (p.id === "gemini") score += 40;
      if (p.id === "openai") score += 34;
      if (p.id === "anthropic") score += 36;
      if (p.id === "openrouter") score += 28;
      if (p.id === "groq") score += pref?.speedBias === "fast" ? 45 : 26;
      if (p.id === "deepseek") score += params.needsDeepThinking || params.isCoding ? 38 : 24;
      if (p.id === "mistral") score += params.isCoding ? 30 : 22;
      if (p.id === "ollama") score += operatingMode === "offline" ? 50 : 26;
      if (p.id === "llama_cpp") {
        score +=
          operatingMode === "offline"
            ? 49
            : pref?.speedBias === "fast" && !params.hasImages
            ? 46
            : 25;
      }
      if (params.hasImages && (p.id === "gemini" || p.id === "openai" || p.id === "anthropic")) {
        score += 35;
      }
      if (pref?.provider && p.id === pref.provider) score += 10;
      return { ...p, score };
    })
    .sort((a, b) => b.score - a.score);

  return {
    operatingMode,
    locked: false,
    candidates: scored.map((s) => ({
      provider: s.id,
      providerName: s.name,
      model: s.model,
    })),
  };
}

export function describeMissingLlmDependency(operatingMode: RouterOperatingMode): {
  summary: string;
  missingItems: string[];
} {
  const localDiag = getLocalLlmDiagnostics();
  const localDetail = localDiag.activeModelId
    ? `Local model '${localDiag.activeModelId}' is in state '${localDiag.lifecycleState}'${localDiag.lastError ? ` (${localDiag.lastError})` : ""}`
    : "No self-hosted local inference endpoint is configured";

  if (operatingMode === "offline") {
    return {
      summary: `No local generative LLM is ready in Offline mode. ${localDetail}. Configure a self-hosted Ollama or OpenAI-compatible localhost server in Plugins & APIs.`,
      missingItems: [
        "Ollama localhost server (OLLAMA_BASE_URL or Plugins & APIs)",
        "Self-hosted OpenAI-compatible local endpoint (LLAMA_CPP_BASE_URL or Plugins & APIs)",
      ],
    };
  }
  if (operatingMode === "online") {
    return {
      summary:
        "No Cloud LLM API key is configured for Online mode (GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, MISTRAL_API_KEY, and DEEPSEEK_API_KEY are all unconfigured).",
      missingItems: [
        "GEMINI_API_KEY (env secret or Google Gemini in Plugins & APIs)",
        "OpenAI / Anthropic / OpenRouter / Groq / DeepSeek API key in Plugins & APIs",
      ],
    };
  }
  return {
    summary: `No active generative LLM is ready. ${localDetail} and no Cloud LLM API key is configured.`,
    missingItems: [
      "Cloud LLM API key (GEMINI_API_KEY or OpenAI/Anthropic/Groq/OpenRouter/DeepSeek in Plugins & APIs)",
      "OR self-hosted Ollama / OpenAI-compatible endpoint",
    ],
  };
}

function buildGeminiContents(messages: ChatMessageInput[]): Content[] {
  const contents: Content[] = [];
  for (const msg of messages) {
    const parts: Part[] = [];
    if (msg.attachments && msg.attachments.length > 0) {
      for (const att of msg.attachments) {
        if (
          att.dataBase64 &&
          att.mimeType &&
          (att.mimeType.startsWith("image/") ||
            att.mimeType.startsWith("audio/") ||
            att.mimeType.startsWith("video/") ||
            att.mimeType === "application/pdf")
        ) {
          parts.push({
            inlineData: {
              mimeType: att.mimeType,
              data: att.dataBase64,
            },
          });
        } else if (att.textContent) {
          parts.push({
            text: `[Attached File: ${att.name}]\n\`\`\`\n${att.textContent.slice(0, 32000)}\n\`\`\``,
          });
        } else if (att.dataBase64 && att.mimeType) {
          parts.push({
            inlineData: {
              mimeType: att.mimeType,
              data: att.dataBase64,
            },
          });
        }
      }
    }
    const textBody = typeof msg.content === "string" ? msg.content : "";
    if (textBody.trim()) {
      parts.push({ text: textBody });
    }
    if (parts.length > 0) {
      contents.push({
        role: msg.role === "assistant" ? "model" : "user",
        parts,
      });
    }
  }
  return contents;
}

function buildOpenAiMessages(
  messages: ChatMessageInput[],
  systemInstruction: string,
  webContext?: string
): Array<{ role: "system" | "user" | "assistant"; content: unknown }> {
  const formatted: Array<{ role: "system" | "user" | "assistant"; content: unknown }> = [
    { role: "system", content: systemInstruction },
  ];

  messages.forEach((m, idx) => {
    const isLastUser = idx === messages.length - 1 && m.role === "user";
    let textBody = m.content || "";
    const imageParts: Array<{ type: "image_url"; image_url: { url: string } }> = [];

    if (m.attachments?.length) {
      const fileNotes: string[] = [];
      for (const att of m.attachments) {
        if (att.dataBase64 && att.mimeType.startsWith("image/")) {
          imageParts.push({
            type: "image_url",
            image_url: { url: `data:${att.mimeType};base64,${att.dataBase64}` },
          });
        } else if (att.textContent) {
          fileNotes.push(`[File ${att.name}]:\n${att.textContent.slice(0, 12000)}`);
        } else {
          fileNotes.push(
            `[Attached ${att.mimeType || "binary"} file '${att.name}'. Note: Native audio/video/PDF binary parsing requires Google Gemini or extracted text.]`
          );
        }
      }
      if (fileNotes.length > 0) {
        textBody = `${fileNotes.join("\n")}\n\n${textBody}`.trim();
      }
    }

    if (isLastUser && webContext) {
      textBody = `${textBody}\n\n${webContext}`;
    }

    if (imageParts.length > 0) {
      formatted.push({
        role: m.role === "assistant" ? "assistant" : "user",
        content: [{ type: "text", text: textBody || "Analyze image." }, ...imageParts],
      });
    } else if (textBody.trim()) {
      formatted.push({
        role: m.role === "assistant" ? "assistant" : "user",
        content: textBody,
      });
    }
  });

  return formatted;
}

async function streamOpenAiCompatibleProvider(params: {
  providerId: AiChatProviderId;
  endpointBase: string;
  apiKey?: string;
  modelName: string;
  systemInstruction: string;
  messages: ChatMessageInput[];
  webContext?: string;
  signal?: AbortSignal;
  onThought?: (text: string) => void;
  onChunk: (text: string) => void;
}): Promise<void> {
  const validated =
    params.providerId === "ollama" || params.providerId === "llama_cpp"
      ? validateOllamaEndpointUrl(params.endpointBase)
      : validateExternalEndpointUrl(params.endpointBase);
  const cleanBase = validated.toString().replace(/\/+$/, "");
  const completionsUrl = cleanBase.endsWith("/chat/completions")
    ? cleanBase
    : cleanBase.endsWith("/v1")
    ? `${cleanBase}/chat/completions`
    : `${cleanBase}/v1/chat/completions`;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (params.apiKey) headers.Authorization = `Bearer ${params.apiKey}`;
  if (params.providerId === "openrouter") {
    headers["HTTP-Referer"] = process.env.APP_URL || "https://aether.local";
    headers["X-Title"] = "AETHER Assistant";
  }

  const formattedMessages = buildOpenAiMessages(
    params.messages,
    params.systemInstruction,
    params.webContext
  );

  const isLocalCpuRuntime = params.providerId === "llama_cpp" || params.providerId === "ollama";
  const timeoutCtrl = new AbortController();
  let emitted = false;
  const timer = setTimeout(() => timeoutCtrl.abort(), isLocalCpuRuntime ? 90000 : 45000);
  const ttfbTimer = setTimeout(() => {
    if (!emitted) timeoutCtrl.abort();
  }, isLocalCpuRuntime ? 35000 : 15000);
  const onParentAbort = () => timeoutCtrl.abort();
  params.signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const reqBody: Record<string, unknown> = {
      model: params.modelName,
      messages: formattedMessages,
      stream: true,
    };
    if (isLocalCpuRuntime) {
      reqBody.max_tokens = 512;
      reqBody.temperature = 0.25;
      reqBody.top_p = 0.9;
      reqBody.repeat_penalty = 1.2;
      reqBody.frequency_penalty = 0.35;
      reqBody.presence_penalty = 0.25;
    }
    const resp = await fetch(completionsUrl, {
      method: "POST",
      headers,
      signal: timeoutCtrl.signal,
      body: JSON.stringify(reqBody),
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(
        `${params.providerId} HTTP ${resp.status}: ${redactSecrets(errText).slice(0, 160)}`
      );
    }

    const contentType = resp.headers.get("content-type") || "";
    if (!contentType.includes("text/event-stream") || !resp.body) {
      const json = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = json.choices?.[0]?.message?.content?.trim();
      if (!text) throw new Error(`${params.providerId} returned empty output.`);
      emitted = true;
      clearTimeout(ttfbTimer);
      params.onChunk(text);
      return;
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith("data:")) continue;
        const payloadStr = line.slice(5).trim();
        if (!payloadStr || payloadStr === "[DONE]") continue;
        try {
          const chunkJson = JSON.parse(payloadStr) as {
            choices?: Array<{
              delta?: { content?: string; reasoning_content?: string };
            }>;
          };
          const thoughtPiece = chunkJson.choices?.[0]?.delta?.reasoning_content;
          if (thoughtPiece) {
            if (!emitted) clearTimeout(ttfbTimer);
            emitted = true;
            params.onThought?.(thoughtPiece);
          }
          const piece = chunkJson.choices?.[0]?.delta?.content;
          if (piece) {
            if (!emitted) clearTimeout(ttfbTimer);
            emitted = true;
            params.onChunk(piece);
          }
        } catch {
          // Ignore malformed SSE fragment
        }
      }
    }

    if (!emitted) {
      throw new Error(`${params.providerId} stream ended without content.`);
    }
  } finally {
    clearTimeout(ttfbTimer);
    clearTimeout(timer);
    params.signal?.removeEventListener("abort", onParentAbort);
  }
}

async function streamAnthropicProvider(params: {
  apiKey: string;
  modelName: string;
  systemInstruction: string;
  messages: ChatMessageInput[];
  webContext?: string;
  signal?: AbortSignal;
  onChunk: (text: string) => void;
}): Promise<void> {
  const formattedMessages = params.messages.map((m, idx) => {
    const isLastUser = idx === params.messages.length - 1 && m.role === "user";
    let body = m.content || "";
    const contentBlocks: Array<Record<string, unknown>> = [];

    if (m.attachments?.length) {
      const notes: string[] = [];
      for (const a of m.attachments) {
        if (a.dataBase64 && /^image\/(jpeg|png|gif|webp)$/i.test(a.mimeType)) {
          contentBlocks.push({
            type: "image",
            source: {
              type: "base64",
              media_type: a.mimeType,
              data: a.dataBase64,
            },
          });
        } else if (a.dataBase64 && a.mimeType === "application/pdf") {
          contentBlocks.push({
            type: "document",
            source: {
              type: "base64",
              media_type: "application/pdf",
              data: a.dataBase64,
            },
          });
        } else if (a.textContent) {
          notes.push(`[File ${a.name}]:\n${a.textContent.slice(0, 12000)}`);
        } else {
          notes.push(`[Attached ${a.mimeType || "file"}: ${a.name}]`);
        }
      }
      if (notes.length > 0) {
        body = `${notes.join("\n")}\n\n${body}`.trim();
      }
    }

    if (isLastUser && params.webContext) {
      body = `${body}\n\n${params.webContext}`;
    }

    if (contentBlocks.length > 0) {
      contentBlocks.push({ type: "text", text: body || "Analyze attachments." });
      return {
        role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
        content: contentBlocks,
      };
    }

    return {
      role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: body || "...",
    };
  });

  const timeoutCtrl = new AbortController();
  let emitted = false;
  const timer = setTimeout(() => timeoutCtrl.abort(), 45000);
  const ttfbTimer = setTimeout(() => {
    if (!emitted) timeoutCtrl.abort();
  }, 15000);
  const onParentAbort = () => timeoutCtrl.abort();
  params.signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": params.apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      signal: timeoutCtrl.signal,
      body: JSON.stringify({
        model: params.modelName || "claude-3-7-sonnet-latest",
        max_tokens: 4096,
        system: params.systemInstruction,
        messages: formattedMessages,
        stream: true,
      }),
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Anthropic HTTP ${resp.status}: ${redactSecrets(errText).slice(0, 160)}`);
    }

    if (!resp.body) throw new Error("Anthropic stream unavailable.");
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const parsed = JSON.parse(payload) as {
            type?: string;
            delta?: { type?: string; text?: string };
          };
          if (parsed.type === "content_block_delta" && parsed.delta?.text) {
            if (!emitted) clearTimeout(ttfbTimer);
            emitted = true;
            params.onChunk(parsed.delta.text);
          }
        } catch {
          // Skip invalid SSE line
        }
      }
    }

    if (!emitted) throw new Error("Anthropic stream completed with no text.");
  } finally {
    clearTimeout(ttfbTimer);
    clearTimeout(timer);
    params.signal?.removeEventListener("abort", onParentAbort);
  }
}

export type RouterErrorCode =
  | "NO_PROVIDER_CONFIGURED"
  | "AUTH_OR_QUOTA"
  | "NETWORK_TIMEOUT"
  | "PROVIDER_ERROR";

export function classifyRouterError(err: unknown): {
  code: RouterErrorCode;
  status: number;
  message: string;
  retryable: boolean;
} {
  const raw = err instanceof Error ? err.message : String(err);
  if (/401|403|API_KEY_INVALID|PERMISSION_DENIED|invalid x-api-key|incorrect api key/i.test(raw)) {
    return {
      code: "AUTH_OR_QUOTA",
      status: 403,
      message: "API key rejected or missing permission for this model provider.",
      retryable: false,
    };
  }
  if (/429|RESOURCE_EXHAUSTED|rate limit|quota/i.test(raw)) {
    return {
      code: "AUTH_OR_QUOTA",
      status: 429,
      message: "Provider usage rate limit or quota reached.",
      retryable: true,
    };
  }
  if (/abort|timeout|timed out|ECONNRESET|ENOTFOUND|ECONNREFUSED|fetch failed|network|502|503|504/i.test(raw)) {
    return {
      code: "NETWORK_TIMEOUT",
      status: 504,
      message: "Network timeout or temporary service unavailability while contacting the AI provider.",
      retryable: true,
    };
  }
  return {
    code: "PROVIDER_ERROR",
    status: 500,
    message: raw.length > 220 ? `${raw.slice(0, 220)}...` : raw,
    retryable: false,
  };
}

async function runWithRetryBeforeOutput<T>(
  fn: () => Promise<T>,
  hasEmittedOutput: () => boolean,
  signal?: AbortSignal,
  maxRetries = 2
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (signal?.aborted || hasEmittedOutput()) {
        throw err;
      }
      const classified = classifyRouterError(err);
      if (!classified.retryable || attempt >= maxRetries) {
        throw err;
      }
      attempt++;
      const jitter = Math.floor(Math.random() * 250);
      const delay = 500 * Math.pow(2, attempt - 1) + jitter;
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          signal?.removeEventListener("abort", onAbort);
          resolve();
        }, delay);
        const onAbort = () => {
          clearTimeout(timer);
          reject(new Error("Request aborted"));
        };
        signal?.addEventListener("abort", onAbort, { once: true });
      });
    }
  }
}

export async function executeRoutedChat(params: {
  provider: AiChatProviderId;
  model: string;
  systemInstruction: string;
  messages: ChatMessageInput[];
  webContext?: string;
  autoDeepThinking: boolean;
  preference?: ModelRouterPreference;
  forceOffline?: boolean;
  signal?: AbortSignal;
  onThought?: (text: string) => void;
  onChunk: (text: string) => void;
}): Promise<void> {
  const managedLocal = getManagedLocalLlmEndpoint();
  if (isOfflinePolicyActive(params.preference, params.forceOffline)) {
    const rec = getIntegrationRecord(params.provider);
    const localBase =
      params.provider === "ollama"
        ? process.env.OLLAMA_BASE_URL?.trim() || rec?.endpointUrl
        : params.provider === "llama_cpp"
        ? process.env.LLAMA_CPP_BASE_URL?.trim() ||
          rec?.endpointUrl ||
          (managedLocal.operational ? managedLocal.endpointUrl ?? undefined : undefined)
        : undefined;
    const allowedLocal =
      (params.provider === "ollama" || params.provider === "llama_cpp") &&
      isLoopbackLocalEndpoint(localBase);
    if (!allowedLocal) {
      throw new Error(
        `Offline mode is active: external AI provider '${params.provider}' is blocked.`
      );
    }
  }

  const startedAt = Date.now();
  let firstByteMs: number | null = null;
  let emittedAny = false;
  const emitChunk = (text: string) => {
    if (text) {
      if (!emittedAny) firstByteMs = Date.now() - startedAt;
      emittedAny = true;
    }
    params.onChunk(text);
  };
  const emitThought = (text: string) => {
    if (text) {
      if (!emittedAny) firstByteMs = Date.now() - startedAt;
      emittedAny = true;
    }
    params.onThought?.(text);
  };

  try {
    await runWithRetryBeforeOutput(
      async () => {
        if (params.provider === "gemini") {
          const vaultGeminiKey = getDecryptedSecret("gemini")?.apiKey;
          const ai = getAiClient(getGeminiApiKey() || vaultGeminiKey);
          const contents = buildGeminiContents(params.messages);
          if (params.webContext) {
            const lastIdx = contents.length - 1;
            const lastContent = lastIdx >= 0 ? contents[lastIdx] : undefined;
            if (lastContent && lastContent.role === "user") {
              lastContent.parts = lastContent.parts ?? [];
              lastContent.parts.push({ text: `\n\n${params.webContext}` });
            }
          }

          const runGemini = async (modelToRun: string, withThinking: boolean) => {
            const timeoutCtrl = new AbortController();
            const timer = setTimeout(() => timeoutCtrl.abort(), 45000);
            const ttfbTimer = setTimeout(() => {
              if (!emittedAny) timeoutCtrl.abort();
            }, 15000);
            const onParentAbort = () => timeoutCtrl.abort();
            params.signal?.addEventListener("abort", onParentAbort, { once: true });

            try {
              const config: {
                systemInstruction: string;
                abortSignal: AbortSignal;
                thinkingConfig?: { thinkingLevel: ThinkingLevel; includeThoughts?: boolean };
              } = {
                systemInstruction: params.systemInstruction,
                abortSignal: timeoutCtrl.signal,
              };

              if (withThinking && !modelToRun.includes("flash-lite")) {
                config.thinkingConfig = params.autoDeepThinking
                  ? { thinkingLevel: ThinkingLevel.XHIGH, includeThoughts: true }
                  : { thinkingLevel: ThinkingLevel.LOW };
              }

              const stream = await ai.models.generateContentStream({
                model: modelToRun,
                contents,
                config,
              });

              for await (const chunk of stream) {
                if (params.signal?.aborted || timeoutCtrl.signal.aborted) break;
                const parts = chunk.candidates?.[0]?.content?.parts;
                if (Array.isArray(parts)) {
                  for (const part of parts) {
                    const p = part as { text?: string; thought?: boolean };
                    if (p.thought && p.text) {
                      clearTimeout(ttfbTimer);
                      emitThought(p.text);
                    } else if (p.text) {
                      clearTimeout(ttfbTimer);
                      emitChunk(p.text);
                    }
                  }
                } else if (chunk.text) {
                  clearTimeout(ttfbTimer);
                  emitChunk(chunk.text);
                }
              }

              if (timeoutCtrl.signal.aborted && !params.signal?.aborted && !emittedAny) {
                throw new Error("Gemini request timed out waiting for response.");
              }
            } finally {
              clearTimeout(ttfbTimer);
              clearTimeout(timer);
              params.signal?.removeEventListener("abort", onParentAbort);
            }
          };

          const geminiFallbacks = Array.from(
            new Set([
              params.model || "gemini-4-hydrogen",
              "gemini-4-hydrogen",
              "gemini-4-neon",
              "gemini-3.5-flash-lite",
            ])
          );
          let lastGeminiErr: unknown;
          let completedGemini = false;
          for (const candidateModel of geminiFallbacks) {
            try {
              const useThinking = !candidateModel.includes("flash-lite");
              await runGemini(candidateModel, useThinking);
              completedGemini = true;
              break;
            } catch (candidateErr) {
              lastGeminiErr = candidateErr;
              if (params.signal?.aborted || emittedAny) {
                throw candidateErr;
              }
            }
          }
          if (!completedGemini) {
            throw lastGeminiErr ?? new Error("Gemini model fallback chain failed.");
          }
        } else if (params.provider === "anthropic") {
          const secret = getDecryptedSecret("anthropic");
          if (!secret?.apiKey) throw new Error("Anthropic API key is missing.");
          await streamAnthropicProvider({
            apiKey: secret.apiKey,
            modelName: params.model,
            systemInstruction: params.systemInstruction,
            messages: params.messages,
            webContext: params.webContext,
            signal: params.signal,
            onChunk: emitChunk,
          });
        } else {
          const rec = getIntegrationRecord(params.provider);
          const secret = getDecryptedSecret(params.provider);
          const defaultEndpoints: Partial<Record<AiChatProviderId, string>> = {
            openai: "https://api.openai.com/v1",
            openrouter: "https://openrouter.ai/api/v1",
            groq: "https://api.groq.com/openai/v1",
            mistral: "https://api.mistral.ai/v1",
            deepseek: "https://api.deepseek.com/v1",
            ollama: process.env.OLLAMA_BASE_URL?.trim() || "http://127.0.0.1:11434",
            llama_cpp:
              process.env.LLAMA_CPP_BASE_URL?.trim() ||
              (managedLocal.operational ? managedLocal.endpointUrl ?? undefined : undefined) ||
              "http://127.0.0.1:8080",
          };
          const base =
            (params.provider === "ollama"
              ? process.env.OLLAMA_BASE_URL?.trim()
              : params.provider === "llama_cpp"
              ? process.env.LLAMA_CPP_BASE_URL?.trim() ||
                (managedLocal.operational ? managedLocal.endpointUrl ?? undefined : undefined)
              : undefined) ||
            rec?.endpointUrl ||
            defaultEndpoints[params.provider];
          if (!base) {
            throw new Error(`Endpoint URL missing for ${params.provider}.`);
          }
          if (
            !secret?.apiKey &&
            params.provider !== "opensource_llm" &&
            params.provider !== "ollama" &&
            params.provider !== "llama_cpp"
          ) {
            throw new Error(`API key missing for ${params.provider}.`);
          }
          await streamOpenAiCompatibleProvider({
            providerId: params.provider,
            endpointBase: base,
            apiKey: secret?.apiKey,
            modelName: params.model,
            systemInstruction: params.systemInstruction,
            messages: params.messages,
            webContext: params.webContext,
            signal: params.signal,
            onThought: emitThought,
            onChunk: emitChunk,
          });
        }
      },
      () => emittedAny,
      params.signal,
      2
    );

    const latencyMs = Date.now() - startedAt;
    recordProviderTelemetry({
      provider: params.provider,
      ok: true,
      ttftMs: firstByteMs,
      latencyMs,
    });
    incrementIntegrationUsage(params.provider);
    recordPluginLog({
      providerId: params.provider,
      action: "chat_completion",
      status: "ok",
      message: `Completed response using ${params.model}.`,
      latencyMs,
    });
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const msg = err instanceof Error ? err.message : "Model execution error";
    recordProviderTelemetry({
      provider: params.provider,
      ok: false,
      ttftMs: firstByteMs,
      latencyMs,
      error: msg,
    });
    recordPluginLog({
      providerId: params.provider,
      action: "chat_completion",
      status: "error",
      message: msg,
      latencyMs,
    });
    throw err;
  }
}

export async function executeStructuredProviderTurn(params: {
  provider: AiChatProviderId;
  model: string;
  systemInstruction: string;
  messages: ChatMessageInput[];
  signal?: AbortSignal;
}): Promise<string> {
  let collected = "";
  await executeRoutedChat({
    provider: params.provider,
    model: params.model,
    systemInstruction: params.systemInstruction,
    messages: params.messages,
    autoDeepThinking: false,
    signal: params.signal,
    onChunk: (chunk) => {
      collected += chunk;
    },
  });
  return collected.trim();
}

export interface ModelComparisonResultItem {
  provider: AiChatProviderId;
  providerName: string;
  model: string;
  status: "ok" | "error" | "disconnected";
  output: string;
  latencyMs: number;
  wordCount: number;
}

export async function compareModelsAcrossProviders(params: {
  prompt: string;
  providers?: AiChatProviderId[];
  signal?: AbortSignal;
}): Promise<ModelComparisonResultItem[]> {
  const allCandidates = listAvailableAiModels();
  const targets = params.providers?.length
    ? allCandidates.filter((c) => params.providers!.includes(c.provider))
    : allCandidates.filter((c) => c.connected && c.enabled).slice(0, 3);

  const selected = targets.length > 0 ? targets.slice(0, 4) : allCandidates.slice(0, 2);

  return await Promise.all(
    selected.map(async (cand) => {
      if (!cand.connected || !cand.enabled) {
        return {
          provider: cand.provider,
          providerName: cand.providerName,
          model: cand.model,
          status: "disconnected" as const,
          output: `${cand.providerName} is not connected or enabled in Integrations.`,
          latencyMs: 0,
          wordCount: 0,
        };
      }
      const startedAt = Date.now();
      try {
        const text = await executeStructuredProviderTurn({
          provider: cand.provider,
          model: cand.model,
          systemInstruction:
            "You are participating in a side-by-side AETHER model benchmark. Give a concise, clear, accurate answer.",
          messages: [{ role: "user", content: params.prompt }],
          signal: params.signal,
        });
        const words = text.trim() ? text.trim().split(/\s+/).length : 0;
        return {
          provider: cand.provider,
          providerName: cand.providerName,
          model: cand.model,
          status: "ok" as const,
          output: text,
          latencyMs: Date.now() - startedAt,
          wordCount: words,
        };
      } catch (err) {
        return {
          provider: cand.provider,
          providerName: cand.providerName,
          model: cand.model,
          status: "error" as const,
          output: err instanceof Error ? err.message : "Provider comparison failed.",
          latencyMs: Date.now() - startedAt,
          wordCount: 0,
        };
      }
    })
  );
}


