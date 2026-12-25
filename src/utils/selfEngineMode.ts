import { useEffect, useState } from "react";

/**
 * Unified Universal Intelligence execution policy shared across AETHER & AERIS
 * (Chat/Reasoning, Image Studio, Voice TTS, and 3D Hologram Studio).
 *
 * - "local-first" (DEFAULT): Runs on AETHER's built-in local/no-API engines first.
 *   External API is ONLY called when explicitly requested or when no local option exists.
 * - "local-only": Strict zero-API mode. External API/cloud calls are blocked even if requested.
 * - "api-preferred": Tries configured direct AI provider APIs first, falling back to local.
 * - "cloud-preferred": Uses cloud/scalable provider endpoints first when configured, falling back to local.
 * - "hybrid-auto": Automatically selects Local/No-API for simple or privacy-sensitive tasks,
 *   and API/Cloud for complex multimodal tasks when configured and allowed.
 */
export type SelfEngineMode =
  | "local-first"
  | "local-only"
  | "api-preferred"
  | "cloud-preferred"
  | "hybrid-auto";

export type SelfEngineCapability =
  | "image"
  | "voice"
  | "3d"
  | "chat"
  | "reasoning"
  | "vision";

export type UniversalProcessingTier =
  | "local-ai"
  | "no-api-internal"
  | "api"
  | "cloud";

export interface UniversalRouteDecision {
  activeMode: SelfEngineMode;
  activeTier: UniversalProcessingTier;
  providerCandidate: string;
  isAiPowered: boolean;
  isProceduralOrRuleBased: boolean;
  privacyProtected: boolean;
  reason: string;
  fallbackChain: string[];
}

const VALID_MODES: SelfEngineMode[] = [
  "local-first",
  "local-only",
  "api-preferred",
  "cloud-preferred",
  "hybrid-auto",
];

const STORAGE_KEY = "aether-self-engine-mode-v1";
const CHANGE_EVENT = "aether-self-engine-mode-change";

const EXPLICIT_API_REGEX =
  /\b(use|with|via|from|using)\s+(the\s+)?(cloud\s+|server\s+|online\s+|gemini\s+|openai\s+|dall-?e\s+|elevenlabs\s+|meshy\s+|tripo\s+)?api\b|\bapi\s+(se|use|call|mode|image|voice|3d)\b|\b(gemini|openai|dall-?e|elevenlabs|meshy|tripo)\s+(se|api|mode)\b|\bcloud\s+(image|voice|tts|3d|model|se)\b/i;

const EXPLICIT_LOCAL_REGEX =
  /\b(no|without|bina|zero)\s+api\b|\b(offline|local\s+only|procedural|self\s+only)\b|\bkhud\s+(se|par)\b/i;

const PRIVACY_SENSITIVE_REGEX =
  /\b(password|passcode|otp|pin|credit\s*card|debit\s*card|cvv|ssn|aadhaar|pan\s*card|bank\s*account|ifsc|private\s*key|secret\s*key|api\s*key|token|medical\s*record|confidential|personal\s*diary|mera\s*password|mera\s*account)\b/i;

const COMPLEX_TASK_REGEX =
  /\b(architect|deep\s*research|multi-?step|refactor\s+entire|photorealistic|4k\s+cinematic|neural\s+3d|high-?poly\s+ai|full\s+security\s+audit|complex\s+proof|quantum|debug\s+stack)\b/i;

export function isSelfEngineMode(value: unknown): value is SelfEngineMode {
  return typeof value === "string" && VALID_MODES.includes(value as SelfEngineMode);
}

export function detectExplicitApiRequest(text: string): boolean {
  if (!text) return false;
  if (EXPLICIT_LOCAL_REGEX.test(text)) return false;
  return EXPLICIT_API_REGEX.test(text);
}

export function detectExplicitLocalRequest(text: string): boolean {
  if (!text) return false;
  return EXPLICIT_LOCAL_REGEX.test(text);
}

export function detectPrivacySensitivePrompt(text: string): boolean {
  if (!text) return false;
  return PRIVACY_SENSITIVE_REGEX.test(text);
}

export function isComplexTaskPrompt(text: string): boolean {
  if (!text) return false;
  return text.length > 320 || COMPLEX_TASK_REGEX.test(text);
}

export function getSelfEngineMode(): SelfEngineMode {
  if (typeof window === "undefined") return "local-first";
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (isSelfEngineMode(saved)) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return "local-first";
}

function syncModeToServer(mode: SelfEngineMode): void {
  if (typeof window === "undefined" || typeof fetch !== "function") return;
  try {
    void fetch("/api/models/router/universal-mode", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ universalMode: mode }),
    }).catch(() => {
      // Non-fatal in offline/no-server environments
    });
  } catch {
    // Ignore sync failures
  }
}

export function setSelfEngineMode(mode: SelfEngineMode, syncServer = true): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: mode }));
    if (syncServer) {
      syncModeToServer(mode);
    }
  } catch {
    // ignore storage errors
  }
}

export function useSelfEngineMode(): [SelfEngineMode, (next: SelfEngineMode) => void] {
  const [mode, setModeState] = useState<SelfEngineMode>(() => getSelfEngineMode());

  useEffect(() => {
    const sync = (ev?: Event) => {
      const custom = ev as CustomEvent<SelfEngineMode> | undefined;
      if (isSelfEngineMode(custom?.detail)) {
        setModeState(custom.detail);
      } else {
        setModeState(getSelfEngineMode());
      }
    };
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const update = (next: SelfEngineMode) => {
    setModeState(next);
    setSelfEngineMode(next, true);
  };

  return [mode, update];
}

export function shouldUseCloudApi(
  _capability: SelfEngineCapability,
  opts?: { prompt?: string; explicitApi?: boolean; mode?: SelfEngineMode }
): boolean {
  const mode = opts?.mode ?? getSelfEngineMode();
  const prompt = opts?.prompt ?? "";

  if (mode === "local-only") return false;
  if (prompt && detectExplicitLocalRequest(prompt)) return false;

  // Never silently send privacy-sensitive text externally
  const isPrivate = prompt ? detectPrivacySensitivePrompt(prompt) : false;
  if (isPrivate && !opts?.explicitApi && (mode === "local-first" || mode === "hybrid-auto")) {
    return false;
  }

  if (opts?.explicitApi) return true;
  if (prompt && detectExplicitApiRequest(prompt)) return true;

  if (mode === "api-preferred" || mode === "cloud-preferred") return true;
  if (mode === "hybrid-auto") {
    return isComplexTaskPrompt(prompt);
  }
  return false;
}

export function recommendUniversalRoute(
  capability: SelfEngineCapability,
  opts?: {
    prompt?: string;
    explicitApi?: boolean;
    mode?: SelfEngineMode;
    hasLocalLlm?: boolean;
    hasConfiguredApi?: boolean;
    hasCloudSync?: boolean;
  }
): UniversalRouteDecision {
  const activeMode = opts?.mode ?? getSelfEngineMode();
  const prompt = opts?.prompt ?? "";
  const isPrivate = detectPrivacySensitivePrompt(prompt);
  const explicitLocal = detectExplicitLocalRequest(prompt);
  const explicitApi = Boolean(opts?.explicitApi) || detectExplicitApiRequest(prompt);
  const hasLocalLlm = Boolean(opts?.hasLocalLlm);
  const hasApi = opts?.hasConfiguredApi ?? true;
  const hasCloud = opts?.hasCloudSync ?? hasApi;

  const localEngineName =
    capability === "image"
      ? "procedural-image"
      : capability === "voice"
      ? "browser-speech-synthesis"
      : capability === "3d"
      ? "threejs-procedural-pbr"
      : hasLocalLlm
      ? "local-llm"
      : "aether-internal-knowledge-engine";

  const isLocalAi =
    (capability === "chat" || capability === "reasoning" || capability === "vision") &&
    hasLocalLlm;

  // Hard stop: strict local-only or explicit local prompt
  if (activeMode === "local-only" || explicitLocal) {
    return {
      activeMode,
      activeTier: isLocalAi ? "local-ai" : "no-api-internal",
      providerCandidate: localEngineName,
      isAiPowered: isLocalAi,
      isProceduralOrRuleBased: !isLocalAi,
      privacyProtected: true,
      reason:
        activeMode === "local-only"
          ? "No-API Only mode blocks all external API and cloud calls."
          : "Prompt explicitly requested local / no-API processing.",
      fallbackChain: [localEngineName],
    };
  }

  // Privacy guard in local-first / hybrid-auto
  if (isPrivate && !opts?.explicitApi && (activeMode === "local-first" || activeMode === "hybrid-auto")) {
    return {
      activeMode,
      activeTier: isLocalAi ? "local-ai" : "no-api-internal",
      providerCandidate: localEngineName,
      isAiPowered: isLocalAi,
      isProceduralOrRuleBased: !isLocalAi,
      privacyProtected: true,
      reason: "Sensitive keywords detected; kept strictly on-device to prevent silent data leakage.",
      fallbackChain: [localEngineName],
    };
  }

  const wantExternal =
    explicitApi ||
    activeMode === "api-preferred" ||
    activeMode === "cloud-preferred" ||
    (activeMode === "hybrid-auto" && isComplexTaskPrompt(prompt));

  if (wantExternal) {
    if (activeMode === "cloud-preferred" && hasCloud) {
      return {
        activeMode,
        activeTier: "cloud",
        providerCandidate:
          capability === "3d" ? "cloud-3d-api" : capability === "image" ? "cloud-image-api" : "cloud-llm",
        isAiPowered: true,
        isProceduralOrRuleBased: false,
        privacyProtected: false,
        reason: "Cloud Preferred mode routes to configured cloud provider with automatic local fallback.",
        fallbackChain: ["cloud", "api", localEngineName],
      };
    }
    if (hasApi) {
      return {
        activeMode,
        activeTier: "api",
        providerCandidate:
          capability === "3d" ? "meshy-or-tripo-api" : capability === "image" ? "auto-image-api" : "configured-api",
        isAiPowered: true,
        isProceduralOrRuleBased: false,
        privacyProtected: false,
        reason: explicitApi
          ? "Explicitly requested external API processing."
          : activeMode === "hybrid-auto"
          ? "Hybrid Auto routed this complex task to configured API with local fallback."
          : "API Preferred mode routes to configured provider API with local fallback.",
        fallbackChain: ["api", "cloud", localEngineName],
      };
    }
  }

  return {
    activeMode,
    activeTier: isLocalAi ? "local-ai" : "no-api-internal",
    providerCandidate: localEngineName,
    isAiPowered: isLocalAi,
    isProceduralOrRuleBased: !isLocalAi,
    privacyProtected: true,
    reason:
      wantExternal && !hasApi
        ? "External API unavailable; gracefully fell back to on-device engine."
        : "Using on-device engine by default under Local-First / Hybrid policy.",
    fallbackChain: [localEngineName],
  };
}

export function resolveImageProviderForPrompt(
  prompt: string,
  opts?: { selectedProvider?: string; explicitApi?: boolean; mode?: SelfEngineMode }
): string {
  const mode = opts?.mode ?? getSelfEngineMode();
  const sel = opts?.selectedProvider;

  if (mode === "local-only" || detectExplicitLocalRequest(prompt)) {
    return "procedural-image";
  }

  if (
    detectPrivacySensitivePrompt(prompt) &&
    !opts?.explicitApi &&
    (mode === "local-first" || mode === "hybrid-auto")
  ) {
    return "procedural-image";
  }

  // Explicit one-click API override or explicit "use api" / "api se" in prompt
  if (opts?.explicitApi || detectExplicitApiRequest(prompt)) {
    return sel && sel !== "procedural-image" ? sel : "auto";
  }

  if (mode === "api-preferred" || mode === "cloud-preferred") {
    return sel || "auto";
  }

  if (mode === "hybrid-auto" && isComplexTaskPrompt(prompt)) {
    return sel && sel !== "procedural-image" ? sel : "auto";
  }

  // Default "local-first" mode: ALWAYS stay on AETHER's built-in local procedural engine
  // unless user explicitly selected a specific named cloud provider (not "auto").
  if (sel && sel !== "auto" && sel !== "procedural-image") {
    return sel;
  }
  return "procedural-image";
}

export function resolve3dProviderForPrompt(
  prompt: string,
  opts?: {
    selectedProvider?: "auto" | "local" | "self-hosted-3d" | "meshy" | "tripo";
    explicitApi?: boolean;
    mode?: SelfEngineMode;
  }
): "auto" | "procedural-3d" | "self-hosted-3d" | "meshy-api" | "tripo-api" {
  const mode = opts?.mode ?? getSelfEngineMode();
  const sel = opts?.selectedProvider ?? "local";

  if (mode === "local-only" || detectExplicitLocalRequest(prompt)) {
    return "procedural-3d";
  }

  if (sel === "self-hosted-3d") return "self-hosted-3d";

  if (opts?.explicitApi || detectExplicitApiRequest(prompt)) {
    if (sel === "meshy") return "meshy-api";
    if (sel === "tripo") return "tripo-api";
    return "auto";
  }

  if (sel === "meshy") return "meshy-api";
  if (sel === "tripo") return "tripo-api";

  if (mode === "api-preferred" || mode === "cloud-preferred") {
    return sel === "local" ? "procedural-3d" : "auto";
  }

  if (mode === "hybrid-auto" && isComplexTaskPrompt(prompt)) {
    return "auto";
  }

  // Default "local-first": stay on Three.js local parametric PBR / volumetric engine
  return "procedural-3d";
}

export const ALL_SELF_ENGINE_MODES: SelfEngineMode[] = [...VALID_MODES];

export const SELF_ENGINE_MODE_META: Record<
  SelfEngineMode,
  { label: string; shortLabel: string; badge: string; description: string }
> = {
  "local-first": {
    label: "Local-First (Self-Powered Default)",
    shortLabel: "Local-First",
    badge: "On-Device Default",
    description:
      "Always uses AETHER's built-in local image, browser voice, and Three.js 3D engines first. Calls external APIs only when you explicitly ask.",
  },
  "local-only": {
    label: "No-API Only (Strict Offline)",
    shortLabel: "No-API Only",
    badge: "Zero External Calls",
    description:
      "Strictly blocks all external API and cloud calls across chat, image, voice, and 3D. Keeps everything 100% on your device.",
  },
  "api-preferred": {
    label: "API Preferred",
    shortLabel: "API Preferred",
    badge: "Direct Provider API",
    description:
      "Prefers configured direct AI provider APIs for higher-fidelity generation, with automatic fallback to local/no-API engines.",
  },
  "cloud-preferred": {
    label: "Cloud Preferred",
    shortLabel: "Cloud Preferred",
    badge: "Scalable Cloud",
    description:
      "Uses configured cloud inference endpoints and optional sync for heavy tasks while preserving local intelligence fallback.",
  },
  "hybrid-auto": {
    label: "Automatic Hybrid Mode",
    shortLabel: "Hybrid Auto",
    badge: "Smart Privacy Router",
    description:
      "Routes simple and privacy-sensitive requests locally on-device, and sends complex tasks to configured API/cloud providers when permitted.",
  },
};
