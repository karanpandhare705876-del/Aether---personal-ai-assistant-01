import {
  CreateMLCEngine,
  deleteModelAllInfoInCache,
  hasModelInCache,
  prebuiltAppConfig,
  type ChatCompletionMessageParam,
  type InitProgressReport,
  type MLCEngineInterface,
} from "@mlc-ai/web-llm";
import type {
  WebGpuHardwareReport,
  WebLlmCatalogModel,
  WebLlmRuntimeStatus,
} from "../types/aether";

interface CuratedWebLlmDescriptor {
  modelId: string;
  displayName: string;
  family: "Qwen" | "Gemma" | "Llama" | "DeepSeek";
  parameterCount: string;
  quantization: string;
  license: string;
}

const CURATED_WEBLLM_MODELS: CuratedWebLlmDescriptor[] = [
  {
    modelId: "Qwen3-0.6B-q4f16_1-MLC",
    displayName: "Qwen 3 0.6B (Ultra-Light)",
    family: "Qwen",
    parameterCount: "0.6B",
    quantization: "q4f16_1",
    license: "Apache-2.0",
  },
  {
    modelId: "Qwen3-0.6B-q4f32_1-MLC",
    displayName: "Qwen 3 0.6B (FP32 Fallback)",
    family: "Qwen",
    parameterCount: "0.6B",
    quantization: "q4f32_1",
    license: "Apache-2.0",
  },
  {
    modelId: "Llama-3.2-1B-Instruct-q4f16_1-MLC",
    displayName: "Llama 3.2 1B Instruct",
    family: "Llama",
    parameterCount: "1B",
    quantization: "q4f16_1",
    license: "Llama 3.2 Community License",
  },
  {
    modelId: "Llama-3.2-1B-Instruct-q4f32_1-MLC",
    displayName: "Llama 3.2 1B Instruct (FP32)",
    family: "Llama",
    parameterCount: "1B",
    quantization: "q4f32_1",
    license: "Llama 3.2 Community License",
  },
  {
    modelId: "Qwen3-1.7B-q4f16_1-MLC",
    displayName: "Qwen 3 1.7B",
    family: "Qwen",
    parameterCount: "1.7B",
    quantization: "q4f16_1",
    license: "Apache-2.0",
  },
  {
    modelId: "gemma-2-2b-it-q4f16_1-MLC-1k",
    displayName: "Gemma 2 2B Instruct (1K Mobile)",
    family: "Gemma",
    parameterCount: "2B",
    quantization: "q4f16_1",
    license: "Gemma Terms of Use",
  },
  {
    modelId: "gemma-2-2b-it-q4f16_1-MLC",
    displayName: "Gemma 2 2B Instruct",
    family: "Gemma",
    parameterCount: "2B",
    quantization: "q4f16_1",
    license: "Gemma Terms of Use",
  },
  {
    modelId: "Llama-3.2-3B-Instruct-q4f16_1-MLC",
    displayName: "Llama 3.2 3B Instruct",
    family: "Llama",
    parameterCount: "3B",
    quantization: "q4f16_1",
    license: "Llama 3.2 Community License",
  },
  {
    modelId: "Qwen3-4B-q4f16_1-MLC",
    displayName: "Qwen 3 4B",
    family: "Qwen",
    parameterCount: "4B",
    quantization: "q4f16_1",
    license: "Apache-2.0",
  },
  {
    modelId: "DeepSeek-R1-Distill-Qwen-7B-q4f16_1-MLC",
    displayName: "DeepSeek R1 Distill Qwen 7B",
    family: "DeepSeek",
    parameterCount: "7B",
    quantization: "q4f16_1",
    license: "MIT",
  },
];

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

let cachedHardwareReport: WebGpuHardwareReport | null = null;
let activeEngine: MLCEngineInterface | null = null;
let loadAbortRequested = false;
let activeLoadToken = 0;

function measureBrowserHeapMb(): number | null {
  try {
    const perf = performance as unknown as {
      memory?: { usedJSHeapSize?: number };
    };
    const used = perf?.memory?.usedJSHeapSize;
    if (typeof used === "number" && Number.isFinite(used) && used > 0) {
      return Number((used / (1024 * 1024)).toFixed(1));
    }
  } catch {
    // Non-Chromium environments do not expose performance.memory
  }
  return null;
}

let currentStatus: WebLlmRuntimeStatus = {
  state: "unloaded",
  activeModelId: null,
  progress: 0,
  progressText: "No browser WebLLM model loaded.",
  lastError: null,
  tokensPerSec: null,
  lastLoadMs: null,
  lastLatencyMs: null,
  measuredHeapMb: null,
};

const statusListeners = new Set<(status: WebLlmRuntimeStatus) => void>();

function emitStatus(patch: Partial<WebLlmRuntimeStatus>): WebLlmRuntimeStatus {
  currentStatus = { ...currentStatus, ...patch };
  statusListeners.forEach((fn) => {
    try {
      fn(currentStatus);
    } catch {
      // Ignore subscriber error
    }
  });
  return currentStatus;
}

export function getWebLlmStatus(): WebLlmRuntimeStatus {
  return currentStatus;
}

export function subscribeWebLlmStatus(
  listener: (status: WebLlmRuntimeStatus) => void
): () => void {
  statusListeners.add(listener);
  listener(currentStatus);
  return () => {
    statusListeners.delete(listener);
  };
}

export function getSavedPreferredWebLlmModel(): string {
  try {
    return localStorage.getItem(ACTIVE_WEBLLM_MODEL_STORAGE_KEY) || "Qwen3-0.6B-q4f16_1-MLC";
  } catch {
    return "Qwen3-0.6B-q4f16_1-MLC";
  }
}

export function savePreferredWebLlmModel(modelId: string): void {
  try {
    localStorage.setItem(ACTIVE_WEBLLM_MODEL_STORAGE_KEY, modelId);
  } catch {
    // Ignore storage error
  }
}

export function isWebLlmAutoRestoreEnabled(): boolean {
  try {
    return localStorage.getItem(AUTO_RESTORE_WEBLLM_KEY) === "true";
  } catch {
    return false;
  }
}

export function setWebLlmAutoRestoreEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(AUTO_RESTORE_WEBLLM_KEY, enabled ? "true" : "false");
  } catch {
    // Ignore storage error
  }
}

export async function maybeAutoRestoreCachedWebLlm(): Promise<boolean> {
  if (!isWebLlmAutoRestoreEnabled()) return false;
  if (activeEngine || currentStatus.state !== "unloaded") return false;
  const preferredId = getSavedPreferredWebLlmModel();
  if (!preferredId) return false;
  const hw = await inspectWebGpuHardware();
  if (!hw.supported) return false;
  const cached = await hasModelInCache(preferredId, prebuiltAppConfig).catch(() => false);
  if (!cached) return false;
  return loadWebLlmModel(preferredId);
}

export async function inspectWebGpuHardware(forceRefresh = false): Promise<WebGpuHardwareReport> {
  if (cachedHardwareReport && !forceRefresh) {
    return cachedHardwareReport;
  }

  if (typeof navigator === "undefined") {
    cachedHardwareReport = {
      supported: false,
      shaderF16: false,
      adapterVendor: "Unavailable",
      adapterArchitecture: "SSR / Non-Browser",
      adapterDevice: "None",
      maxBufferSizeMb: null,
      maxStorageBindingMb: null,
      deviceMemoryGb: null,
      storageQuotaMb: null,
      storageUsageMb: null,
      storageAvailableMb: null,
      browserLabel: "Server",
      isMobileOrAndroid: false,
      compatibilitySummary: "WebGPU runs only inside a compatible browser or WebView.",
      recommendedTier: "unsupported",
    };
    return cachedHardwareReport;
  }

  const nav = navigator as NavigatorWithGpuAndMem;
  const ua = nav.userAgent || "";
  const isMobileOrAndroid = /Android|iPhone|iPad|Mobile|wv\)/i.test(ua);
  const browserLabel = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
    ? isMobileOrAndroid
      ? "Chrome / Android WebView"
      : "Chrome / Chromium"
    : /Firefox\//.test(ua)
    ? "Firefox"
    : /Safari\//.test(ua)
    ? "Safari"
    : "Browser";

  let storageQuotaMb: number | null = null;
  let storageUsageMb: number | null = null;
  let storageAvailableMb: number | null = null;
  try {
    if (nav.storage?.estimate) {
      const est = await nav.storage.estimate();
      if (typeof est.quota === "number") {
        storageQuotaMb = Math.round(est.quota / (1024 * 1024));
      }
      if (typeof est.usage === "number") {
        storageUsageMb = Math.round(est.usage / (1024 * 1024));
      }
      if (storageQuotaMb !== null && storageUsageMb !== null) {
        storageAvailableMb = Math.max(0, storageQuotaMb - storageUsageMb);
      }
    }
  } catch {
    // Ignore restricted storage estimate
  }

  const deviceMemoryGb =
    typeof nav.deviceMemory === "number" && Number.isFinite(nav.deviceMemory)
      ? nav.deviceMemory
      : null;

  if (!nav.gpu || typeof nav.gpu.requestAdapter !== "function") {
    cachedHardwareReport = {
      supported: false,
      shaderF16: false,
      adapterVendor: "Not available",
      adapterArchitecture: "No WebGPU",
      adapterDevice: "Disabled or unsupported",
      maxBufferSizeMb: null,
      maxStorageBindingMb: null,
      deviceMemoryGb,
      storageQuotaMb,
      storageUsageMb,
      storageAvailableMb,
      browserLabel,
      isMobileOrAndroid,
      compatibilitySummary:
        "WebGPU is unavailable in this browser or device WebView. Use Ollama, llama.cpp, or a configured cloud provider instead.",
      recommendedTier: "unsupported",
    };
    return cachedHardwareReport;
  }

  try {
    const adapter = await nav.gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) {
      cachedHardwareReport = {
        supported: false,
        shaderF16: false,
        adapterVendor: "No GPU Adapter",
        adapterArchitecture: "Software / Blocked",
        adapterDevice: "Unavailable",
        maxBufferSizeMb: null,
        maxStorageBindingMb: null,
        deviceMemoryGb,
        storageQuotaMb,
        storageUsageMb,
        storageAvailableMb,
        browserLabel,
        isMobileOrAndroid,
        compatibilitySummary:
          "WebGPU API exists, but no hardware GPU adapter could be initialized. Try Ollama, llama.cpp, or a cloud provider.",
        recommendedTier: "unsupported",
      };
      return cachedHardwareReport;
    }

    const shaderF16 = Boolean(adapter.features?.has("shader-f16"));
    const maxBufferSizeMb = adapter.limits?.maxBufferSize
      ? Math.round(adapter.limits.maxBufferSize / (1024 * 1024))
      : null;
    const maxStorageBindingMb = adapter.limits?.maxStorageBufferBindingSize
      ? Math.round(adapter.limits.maxStorageBufferBindingSize / (1024 * 1024))
      : null;

    const tier: WebGpuHardwareReport["recommendedTier"] =
      isMobileOrAndroid || (deviceMemoryGb !== null && deviceMemoryGb <= 4) || !shaderF16
        ? "low_resource"
        : "standard";

    cachedHardwareReport = {
      supported: true,
      shaderF16,
      adapterVendor: adapter.info?.vendor || "WebGPU Adapter",
      adapterArchitecture: adapter.info?.architecture || "Detected",
      adapterDevice: adapter.info?.device || "GPU",
      maxBufferSizeMb,
      maxStorageBindingMb,
      deviceMemoryGb,
      storageQuotaMb,
      storageUsageMb,
      storageAvailableMb,
      browserLabel,
      isMobileOrAndroid,
      compatibilitySummary:
        tier === "low_resource"
          ? `WebGPU ready (low-resource profile${shaderF16 ? ", f16" : ", f32 fallback"}). Prefer 0.6B–2B models.`
          : `WebGPU hardware acceleration ready (${shaderF16 ? "shader-f16 enabled" : "f32 mode"}).`,
      recommendedTier: tier,
    };
    return cachedHardwareReport;
  } catch (err) {
    cachedHardwareReport = {
      supported: false,
      shaderF16: false,
      adapterVendor: "Error",
      adapterArchitecture: "Probe Failed",
      adapterDevice: "Unavailable",
      maxBufferSizeMb: null,
      maxStorageBindingMb: null,
      deviceMemoryGb,
      storageQuotaMb,
      storageUsageMb,
      storageAvailableMb,
      browserLabel,
      isMobileOrAndroid,
      compatibilitySummary:
        err instanceof Error
          ? `WebGPU probe failed: ${err.message}`
          : "WebGPU probe failed on this browser.",
      recommendedTier: "unsupported",
    };
    return cachedHardwareReport;
  }
}

export async function listWebLlmCatalog(
  hardware?: WebGpuHardwareReport
): Promise<WebLlmCatalogModel[]> {
  const hw = hardware ?? (await inspectWebGpuHardware());
  const prebuiltMap = new Map(
    (prebuiltAppConfig?.model_list ?? []).map((m) => [m.model_id, m])
  );

  const results: WebLlmCatalogModel[] = [];
  for (const desc of CURATED_WEBLLM_MODELS) {
    const prebuilt = prebuiltMap.get(desc.modelId);
    if (!prebuilt) continue;

    const vramRequiredMb = Math.round(prebuilt.vram_required_MB ?? 1500);
    const lowResourceRequired = Boolean(prebuilt.low_resource_required);

    let cached = false;
    try {
      cached = await hasModelInCache(desc.modelId, prebuiltAppConfig);
    } catch {
      cached = false;
    }

    let compatibility: WebLlmCatalogModel["compatibility"] = "compatible";
    let compatibilityReason = "Compatible with detected WebGPU device.";

    if (!hw.supported) {
      compatibility = "incompatible";
      compatibilityReason = "WebGPU adapter not available on this device/browser.";
    } else if (desc.quantization === "q4f16_1" && !hw.shaderF16) {
      compatibility = "tight";
      compatibilityReason =
        "Device lacks shader-f16; prefer the q4f32_1 variant if this fails to compile shaders.";
    } else if (
      hw.storageAvailableMb !== null &&
      hw.storageAvailableMb < vramRequiredMb + 250 &&
      !cached
    ) {
      compatibility = "incompatible";
      compatibilityReason = `Needs ~${vramRequiredMb} MB storage; only ${hw.storageAvailableMb} MB free.`;
    } else if (
      hw.deviceMemoryGb !== null &&
      vramRequiredMb > hw.deviceMemoryGb * 1024 * 0.65
    ) {
      compatibility = "tight";
      compatibilityReason = `High memory footprint (~${vramRequiredMb} MB VRAM) for ${hw.deviceMemoryGb} GB RAM device.`;
    } else if (hw.isMobileOrAndroid && vramRequiredMb > 2400) {
      compatibility = "tight";
      compatibilityReason = "Large for mobile/Android WebGPU; 0.6B–2B models recommended.";
    }

    results.push({
      modelId: desc.modelId,
      displayName: desc.displayName,
      family: desc.family,
      parameterCount: desc.parameterCount,
      quantization: desc.quantization,
      license: desc.license,
      vramRequiredMb,
      lowResourceRequired,
      format: "MLC-WebGPU",
      compatibility,
      compatibilityReason,
      cached,
    });
  }

  return results;
}

export async function loadWebLlmModel(modelId: string): Promise<boolean> {
  const myToken = ++activeLoadToken;
  const hw = await inspectWebGpuHardware();
  if (myToken !== activeLoadToken) return false;
  if (!hw.supported) {
    emitStatus({
      state: "error",
      lastError: hw.compatibilitySummary,
      progress: 0,
      progressText: "WebGPU unavailable.",
      measuredHeapMb: measureBrowserHeapMb(),
    });
    return false;
  }

  loadAbortRequested = false;
  const startedAt = performance.now();
  savePreferredWebLlmModel(modelId);

  if (activeEngine) {
    try {
      await activeEngine.unload();
    } catch {
      // Ignore prior unload errors
    }
    activeEngine = null;
  }

  if (myToken !== activeLoadToken || loadAbortRequested) {
    return false;
  }

  emitStatus({
    state: "downloading",
    activeModelId: modelId,
    progress: 0.02,
    progressText: `Initializing ${modelId}...`,
    lastError: null,
    measuredHeapMb: measureBrowserHeapMb(),
  });

  try {
    const engine = await CreateMLCEngine(modelId, {
      appConfig: prebuiltAppConfig,
      initProgressCallback: (report: InitProgressReport) => {
        if (loadAbortRequested || myToken !== activeLoadToken) return;
        const pct = Math.max(0, Math.min(1, report.progress ?? 0));
        emitStatus({
          state: pct >= 0.95 ? "loading" : "downloading",
          activeModelId: modelId,
          progress: pct,
          progressText: report.text || `Loading ${modelId} (${Math.round(pct * 100)}%)`,
          measuredHeapMb: measureBrowserHeapMb(),
        });
      },
    });

    if (loadAbortRequested || myToken !== activeLoadToken) {
      await engine.unload().catch(() => {});
      if (loadAbortRequested && myToken === activeLoadToken) {
        emitStatus({
          state: "unloaded",
          activeModelId: null,
          progress: 0,
          progressText: "Model load cancelled by user.",
          measuredHeapMb: measureBrowserHeapMb(),
        });
      }
      return false;
    }

    activeEngine = engine;
    emitStatus({
      state: "ready",
      activeModelId: modelId,
      progress: 1,
      progressText: `Ready locally via WebGPU (${modelId})`,
      lastError: null,
      lastLoadMs: Math.round(performance.now() - startedAt),
      measuredHeapMb: measureBrowserHeapMb(),
    });
    return true;
  } catch (err) {
    if (myToken !== activeLoadToken) {
      return false;
    }
    activeEngine = null;
    const msg = err instanceof Error ? err.message : "Failed to initialize WebLLM model.";
    emitStatus({
      state: "error",
      activeModelId: null,
      progress: 0,
      progressText: "Load failed.",
      lastError: msg,
      measuredHeapMb: measureBrowserHeapMb(),
    });
    return false;
  }
}

export async function cancelOrUnloadWebLlm(): Promise<void> {
  loadAbortRequested = true;
  activeLoadToken++;
  if (activeEngine) {
    try {
      await activeEngine.interruptGenerate();
    } catch {
      // Ignore interrupt failure
    }
    try {
      await activeEngine.unload();
    } catch {
      // Ignore unload failure
    }
    activeEngine = null;
  }
  emitStatus({
    state: "unloaded",
    activeModelId: null,
    progress: 0,
    progressText: "Model unloaded from GPU memory.",
    lastError: null,
    tokensPerSec: null,
    lastLatencyMs: null,
    measuredHeapMb: measureBrowserHeapMb(),
  });
}

export async function deleteWebLlmCachedModel(modelId: string): Promise<void> {
  if (currentStatus.activeModelId === modelId) {
    await cancelOrUnloadWebLlm();
  }
  await deleteModelAllInfoInCache(modelId, prebuiltAppConfig);
  cachedHardwareReport = null;
}

export function isWebLlmReady(): boolean {
  return Boolean(activeEngine) && (currentStatus.state === "ready" || currentStatus.state === "generating");
}

export async function interruptWebLlmGeneration(): Promise<void> {
  if (!activeEngine) return;
  try {
    await activeEngine.interruptGenerate();
  } catch {
    // Ignore
  }
}

export async function generateWithWebLlmStream(params: {
  systemInstruction: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  signal?: AbortSignal;
  onChunk: (delta: string) => void;
}): Promise<{ text: string; modelId: string; tokensPerSec: number | null }> {
  if (!activeEngine || !currentStatus.activeModelId) {
    throw new Error("No WebLLM model is currently loaded in browser memory.");
  }

  const modelId = currentStatus.activeModelId;
  const chatMessages: ChatCompletionMessageParam[] = [
    { role: "system", content: params.systemInstruction },
    ...params.messages.slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    })),
  ];

  emitStatus({ state: "generating" });
  const startedAt = performance.now();
  let fullText = "";
  let tokenApprox = 0;

  const onAbort = () => {
    void interruptWebLlmGeneration();
  };
  params.signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const completion = await activeEngine.chat.completions.create({
      messages: chatMessages,
      stream: true,
      temperature: 0.7,
      max_tokens: 1024,
    });

    for await (const chunk of completion) {
      if (params.signal?.aborted || !activeEngine) break;
      const delta = chunk.choices?.[0]?.delta?.content ?? "";
      if (delta) {
        fullText += delta;
        tokenApprox += Math.max(1, Math.ceil(delta.length / 4));
        params.onChunk(delta);
      }
    }

    const elapsedMs = Math.max(1, Math.round(performance.now() - startedAt));
    const elapsedSec = Math.max(0.05, elapsedMs / 1000);
    const tps = Number((tokenApprox / elapsedSec).toFixed(1));
    if (activeEngine) {
      emitStatus({
        state: "ready",
        tokensPerSec: tps,
        lastLatencyMs: elapsedMs,
        measuredHeapMb: measureBrowserHeapMb(),
        progressText: `Ready locally via WebGPU (${modelId} · ${tps} tok/s · ${elapsedMs}ms)`,
      });
    }
    return { text: fullText, modelId, tokensPerSec: tps };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "WebLLM inference error.";
    emitStatus({
      state: activeEngine ? "error" : "unloaded",
      lastError: msg,
      measuredHeapMb: measureBrowserHeapMb(),
    });
    throw err;
  } finally {
    params.signal?.removeEventListener("abort", onAbort);
  }
}
