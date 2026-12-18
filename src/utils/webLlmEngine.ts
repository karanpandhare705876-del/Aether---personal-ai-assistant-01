import type {
  WebGpuHardwareReport,
  WebLlmCatalogModel,
  WebLlmRuntimeStatus,
} from "../types/aether";

const ACTIVE_WEBLLM_MODEL_STORAGE_KEY = "aether-webllm-active-model-v1";
const AUTO_RESTORE_WEBLLM_KEY = "aether-webllm-autorestore-v1";

type NavigatorWithGpuAndMem = Navigator & {
  gpu?: {
    requestAdapter: (opts?: { powerPreference?: "high-performance" | "low-power" }) => Promise<{
      info?: { vendor?: string; architecture?: string; device?: string };
      features?: Set<string>;
      limits?: { maxBufferSize?: number; maxStorageBufferBindingSize?: number };
    } | null>;
  };
  deviceMemory?: number;
};

let statusState: WebLlmRuntimeStatus = {
  state: "unloaded",
  activeModelId: null,
  progress: 0,
  progressText:
    "Third-party browser open-weight engine (@mlc-ai/web-llm & Llama/Gemma/Qwen catalogs) removed for independent commercial distribution. Use AETHER Built-In Neural Core or your configured API/local endpoint.",
  lastError: null,
  tokensPerSec: null,
  lastLoadMs: null,
  lastLatencyMs: null,
  measuredHeapMb: null,
};

const listeners = new Set<(status: WebLlmRuntimeStatus) => void>();

function notifyListeners(): void {
  const snapshot = { ...statusState };
  for (const fn of listeners) {
    try {
      fn(snapshot);
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function getWebLlmStatus(): WebLlmRuntimeStatus {
  return { ...statusState };
}

export function subscribeWebLlmStatus(
  fn: (status: WebLlmRuntimeStatus) => void
): () => void {
  listeners.add(fn);
  try {
    fn({ ...statusState });
  } catch {
    // Ignore
  }
  return () => {
    listeners.delete(fn);
  };
}

export function getSavedPreferredWebLlmModel(): string {
  try {
    return localStorage.getItem(ACTIVE_WEBLLM_MODEL_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function savePreferredWebLlmModel(_modelId: string): void {
  try {
    localStorage.removeItem(ACTIVE_WEBLLM_MODEL_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function isWebLlmAutoRestoreEnabled(): boolean {
  return false;
}

export function setWebLlmAutoRestoreEnabled(_enabled: boolean): void {
  try {
    localStorage.removeItem(AUTO_RESTORE_WEBLLM_KEY);
  } catch {
    // Ignore
  }
}

export async function maybeAutoRestoreCachedWebLlm(): Promise<boolean> {
  try {
    localStorage.removeItem(ACTIVE_WEBLLM_MODEL_STORAGE_KEY);
    localStorage.removeItem(AUTO_RESTORE_WEBLLM_KEY);
  } catch {
    // Ignore
  }
  return false;
}

export async function inspectWebGpuHardware(_forceRefresh = false): Promise<WebGpuHardwareReport> {
  const nav = (typeof navigator !== "undefined" ? navigator : {}) as NavigatorWithGpuAndMem;
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const isMobileOrAndroid = /android|iphone|ipad|mobile/i.test(ua);
  let supported = false;
  let shaderF16 = false;
  let adapterVendor = "unavailable";
  let adapterArchitecture = "unavailable";
  let adapterDevice = "unavailable";
  let maxBufferSizeMb: number | null = null;
  let maxStorageBindingMb: number | null = null;

  try {
    if (nav.gpu && typeof nav.gpu.requestAdapter === "function") {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) {
        supported = true;
        shaderF16 = Boolean(adapter.features?.has("shader-f16"));
        adapterVendor = adapter.info?.vendor || "WebGPU Adapter";
        adapterArchitecture = adapter.info?.architecture || "GPU";
        adapterDevice = adapter.info?.device || "Device";
        if (typeof adapter.limits?.maxBufferSize === "number") {
          maxBufferSizeMb = Math.round(adapter.limits.maxBufferSize / (1024 * 1024));
        }
        if (typeof adapter.limits?.maxStorageBufferBindingSize === "number") {
          maxStorageBindingMb = Math.round(
            adapter.limits.maxStorageBufferBindingSize / (1024 * 1024)
          );
        }
      }
    }
  } catch {
    supported = false;
  }

  return {
    supported,
    shaderF16,
    adapterVendor,
    adapterArchitecture,
    adapterDevice,
    maxBufferSizeMb,
    maxStorageBindingMb,
    deviceMemoryGb: typeof nav.deviceMemory === "number" ? nav.deviceMemory : null,
    storageQuotaMb: null,
    storageUsageMb: null,
    storageAvailableMb: null,
    browserLabel: isMobileOrAndroid ? "Mobile WebView / Browser" : "Desktop Browser",
    isMobileOrAndroid,
    compatibilitySummary:
      "Third-party WebLLM weights (@mlc-ai/web-llm) removed for license cleanup. Browser WebGPU hardware detection remains active.",
    recommendedTier: "unsupported",
  };
}

export async function listWebLlmCatalog(
  _hardware?: WebGpuHardwareReport
): Promise<WebLlmCatalogModel[]> {
  return [];
}

export async function loadWebLlmModel(_modelId: string): Promise<boolean> {
  statusState = {
    ...statusState,
    state: "error",
    activeModelId: null,
    lastError:
      "Third-party WebLLM open-weight models (Llama, Gemma, Qwen, DeepSeek) have been removed for commercial IP compliance.",
  };
  notifyListeners();
  return false;
}

export async function cancelOrUnloadWebLlm(): Promise<void> {
  notifyListeners();
}

export async function deleteWebLlmCachedModel(_modelId: string): Promise<void> {
  try {
    localStorage.removeItem(ACTIVE_WEBLLM_MODEL_STORAGE_KEY);
    localStorage.removeItem(AUTO_RESTORE_WEBLLM_KEY);
    if (typeof caches !== "undefined") {
      const keys = await caches.keys();
      for (const k of keys) {
        if (/webllm|mlc/i.test(k)) {
          await caches.delete(k);
        }
      }
    }
  } catch {
    // Ignore cache cleanup errors
  }
}

export function isWebLlmReady(): boolean {
  return false;
}

export async function interruptWebLlmGeneration(): Promise<void> {
  // No active third-party WebLLM engine
}

export async function generateWithWebLlmStream(_params: {
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  systemInstruction?: string;
  signal?: AbortSignal;
  onChunk?: (chunk: string) => void;
}): Promise<{ ok: boolean; reply: string; modelId: string | null; error?: string }> {
  return {
    ok: false,
    reply: "",
    modelId: null,
    error:
      "Third-party @mlc-ai/web-llm engine removed during commercial license cleanup.",
  };
}
