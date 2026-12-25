import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import { getAiClient, getGeminiApiKey } from "./gemini.ts";
import { getDecryptedSecret, getIntegrationRecord, isPrivateOrLoopbackHost } from "./integrationsVault.ts";
import { isOfflinePolicyActive } from "./modelRouter.ts";
import {
  getEffectiveSelfHostedConfig,
  recordSelfHostedConnectedAt,
  sanitizeHttpUrl,
} from "./selfHostedConfig.ts";
import { generateProceduralImage } from "./visionAndImageEngine.ts";

function getOpenAiApiKey(): string | null {
  try {
    const secret = getDecryptedSecret("openai");
    if (secret?.apiKey?.trim()) return secret.apiKey.trim();
  } catch {
    // ignore vault decrypt miss
  }
  return process.env.OPENAI_API_KEY?.trim() || null;
}

export type CreativeTaskKind =
  | "image-generate"
  | "image-edit"
  | "image-mask-edit"
  | "image-upscale"
  | "3d-text"
  | "3d-image"
  | "3d-texture"
  | "3d-animation"
  | "audio-tts"
  | "audio-stt"
  | "video-generate";

export type CreativeProviderId =
  | "gemini-nano-banana-3"
  | "gemini-3.1-flash-lite-image"
  | "openai-images"
  | "self-hosted-comfyui"
  | "procedural-image"
  | "meshy-api"
  | "tripo-api"
  | "self-hosted-3d"
  | "procedural-3d"
  | "gemini-tts"
  | "openai-tts"
  | "elevenlabs-tts"
  | "browser-speech"
  | "deepgram-stt"
  | "video-external";

export interface CreativeProviderStatus {
  id: CreativeProviderId;
  name: string;
  category: "image" | "3d" | "audio" | "video";
  mode: "cloud-ai" | "procedural-local";
  available: boolean;
  configuredReason: string;
  supportedTasks: CreativeTaskKind[];
  supportsMaskEdit: boolean;
  supportsTransparency: boolean;
  supportsMultiOutput: boolean;
  supportsTextRendering: boolean;
  supportsRigging: boolean;
  maxResolution?: string;
  exportFormats?: string[];
  estimatedCostUsdPerCall: number;
}

export interface CreativeUsageStats {
  totalJobs: number;
  imageJobs: number;
  threeDJobs: number;
  cloudJobs: number;
  proceduralJobs: number;
  failedJobs: number;
  estimatedTotalCostUsd: number;
  byProvider: Record<string, { calls: number; errors: number; estimatedCostUsd: number; lastUsedAt: number }>;
  updatedAt: number;
}

export interface ImageGenerationRequest {
  prompt: string;
  stylePreset?: string;
  aspectRatio?: string;
  quality?: "standard" | "high" | "ultra";
  resolution?: "1K" | "2K" | "4K";
  count?: number;
  outputFormat?: "png" | "jpeg" | "webp";
  background?: "auto" | "transparent" | "opaque";
  preferredProvider?: CreativeProviderId | "auto";
  sourceImageBase64?: string;
  sourceMimeType?: string;
  maskImageBase64?: string;
  referenceImages?: Array<{ base64: string; mimeType: string }>;
  task?: "generate" | "edit" | "mask_edit" | "upscale";
  signal?: AbortSignal;
}

export interface GeneratedImageOutput {
  dataUrl: string;
  mimeType: string;
  aspectRatio: string;
  resolution?: string;
  caption: string;
  providerUsed: CreativeProviderId;
  modelUsed: string;
  isProceduralFallback: boolean;
  fallbackReason?: string;
  estimatedCostUsd: number;
}

export interface Cloud3DResult {
  glbBuffer: Buffer;
  mimeType: "model/gltf-binary";
  providerUsed: "meshy-api" | "tripo-api" | "self-hosted-3d";
  modelUsed: string;
  estimatedCostUsd: number;
  taskId: string;
}

const DATA_DIR = process.env.AETHER_DATA_DIR?.trim()
  ? path.resolve(process.env.AETHER_DATA_DIR.trim())
  : path.resolve(process.cwd(), ".aether-data");
const USAGE_FILE = path.join(DATA_DIR, "creative-usage.json");

let cachedImageBetaClient: { key: string; client: GoogleGenAI } | null = null;

function getImageBetaClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }
  if (cachedImageBetaClient && cachedImageBetaClient.key === apiKey) {
    return cachedImageBetaClient.client;
  }
  const client = new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      timeout: 300_000,
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
  cachedImageBetaClient = { key: apiKey, client };
  return client;
}

function getMeshyApiKey(): string | undefined {
  const rec = getIntegrationRecord("meshy_3d");
  if (rec && !rec.enabled) return undefined;
  const vaultKey = getDecryptedSecret("meshy_3d")?.apiKey?.trim();
  if (vaultKey) return vaultKey;
  const envKey = process.env.MESHY_API_KEY?.trim();
  return envKey ? envKey : undefined;
}

function getTripoApiKey(): string | undefined {
  const rec = getIntegrationRecord("tripo_3d");
  if (rec && !rec.enabled) return undefined;
  const vaultKey = getDecryptedSecret("tripo_3d")?.apiKey?.trim();
  if (vaultKey) return vaultKey;
  const envKey = process.env.TRIPO_API_KEY?.trim();
  return envKey ? envKey : undefined;
}

function hasActiveOpenAi(): boolean {
  const key = getOpenAiApiKey();
  if (!key) return false;
  const rec = getIntegrationRecord("openai");
  return rec ? rec.enabled && rec.connected && rec.permissions.generateContent : true;
}

function hasActiveElevenLabs(): boolean {
  const rec = getIntegrationRecord("elevenlabs");
  if (rec && !rec.enabled) return false;
  return Boolean(getDecryptedSecret("elevenlabs")?.apiKey?.trim() || process.env.ELEVENLABS_API_KEY?.trim());
}

function hasActiveDeepgram(): boolean {
  const rec = getIntegrationRecord("deepgram_stt");
  if (rec && !rec.enabled) return false;
  return Boolean(getDecryptedSecret("deepgram_stt")?.apiKey?.trim() || process.env.DEEPGRAM_API_KEY?.trim());
}

function getSelfHostedComfyUrl(): string | null {
  const url = getEffectiveSelfHostedConfig().comfyuiUrl;
  return url || null;
}

function getSelfHosted3DUrl(): string | null {
  const url = getEffectiveSelfHostedConfig().worker3dUrl;
  return url || null;
}

function getSelfHostedAuthHeaders(): Record<string, string> {
  const token = getEffectiveSelfHostedConfig().authToken;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

let selfHostedHealthCache: {
  checkedAt: number;
  comfyReachable: boolean;
  worker3dReachable: boolean;
  ttsReachable: boolean;
  gpuAvailable: boolean;
  gpuName?: string;
  modelsAvailable: string[];
  errors: { comfy?: string; worker3d?: string; tts?: string };
  memory?: Record<string, unknown>;
} | null = null;

export function clearSelfHostedHealthCache(): void {
  selfHostedHealthCache = null;
}

export async function getSelfHostedHealthStatus(force = false): Promise<{
  platform: "kaggle-t4x2";
  enabled: boolean;
  comfyConfigured: boolean;
  comfyReachable: boolean;
  worker3dConfigured: boolean;
  worker3dReachable: boolean;
  ttsConfigured: boolean;
  ttsReachable: boolean;
  fallbackActive: boolean;
  gpuAvailable: boolean;
  gpuName?: string;
  modelsAvailable: string[];
  lastConnectedAt: number | null;
  errors: { comfy?: string; worker3d?: string; tts?: string };
  memory?: Record<string, unknown>;
  checkedAt: number;
}> {
  const eff = getEffectiveSelfHostedConfig();
  const comfyUrl = eff.comfyuiUrl || null;
  const workerUrl = eff.worker3dUrl || null;
  const ttsUrl = eff.ttsUrl || "";
  const now = Date.now();
  if (!eff.enabled) {
    selfHostedHealthCache = null;
    return {
      platform: "kaggle-t4x2",
      enabled: false,
      comfyConfigured: false,
      comfyReachable: false,
      worker3dConfigured: false,
      worker3dReachable: false,
      ttsConfigured: false,
      ttsReachable: false,
      fallbackActive: true,
      gpuAvailable: false,
      modelsAvailable: [],
      lastConnectedAt: eff.lastConnectedAt,
      errors: {},
      checkedAt: now,
    };
  }
  if (!force && selfHostedHealthCache && now - selfHostedHealthCache.checkedAt < 15_000) {
    return {
      platform: "kaggle-t4x2",
      enabled: eff.enabled,
      comfyConfigured: Boolean(comfyUrl),
      comfyReachable: Boolean(comfyUrl) && selfHostedHealthCache.comfyReachable,
      worker3dConfigured: Boolean(workerUrl),
      worker3dReachable: Boolean(workerUrl) && selfHostedHealthCache.worker3dReachable,
      ttsConfigured: Boolean(ttsUrl),
      ttsReachable: Boolean(ttsUrl) && selfHostedHealthCache.ttsReachable,
      fallbackActive:
        (!comfyUrl || !selfHostedHealthCache.comfyReachable) &&
        (!workerUrl || !selfHostedHealthCache.worker3dReachable) &&
        (!ttsUrl || !selfHostedHealthCache.ttsReachable),
      gpuAvailable: selfHostedHealthCache.gpuAvailable,
      gpuName: selfHostedHealthCache.gpuName,
      modelsAvailable: selfHostedHealthCache.modelsAvailable,
      lastConnectedAt: eff.lastConnectedAt,
      errors: selfHostedHealthCache.errors,
      memory: selfHostedHealthCache.memory,
      checkedAt: selfHostedHealthCache.checkedAt,
    };
  }

  type ProbeResult = { ok: boolean; error?: string; json?: Record<string, unknown> };
  const probe = async (url: string): Promise<ProbeResult> => {
    try {
      const clean = sanitizeHttpUrl(url);
      if (!clean) return { ok: false, error: "Blocked or invalid URL." };
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      try {
        const resp = await fetch(clean, {
          headers: getSelfHostedAuthHeaders(),
          signal: controller.signal,
        });
        if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` };
        const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
        return { ok: true, json };
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Connection failed.";
      return { ok: false, error: msg.replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]").slice(0, 120) };
    }
  };

  const emptyProbe: ProbeResult = { ok: false };
  const [comfyRes, workerRes, ttsRes] = await Promise.all([
    comfyUrl ? probe(`${comfyUrl}/system_stats`) : Promise.resolve(emptyProbe),
    workerUrl ? probe(`${workerUrl}/health`) : Promise.resolve(emptyProbe),
    ttsUrl && ttsUrl !== workerUrl ? probe(`${ttsUrl.replace(/\/+$/, "")}/health`) : Promise.resolve(emptyProbe),
  ]);
  const ttsOk = ttsUrl ? (ttsUrl === workerUrl ? workerRes.ok : ttsRes.ok) : false;
  const workerMem = (workerRes.json as { memory?: Record<string, unknown> } | undefined)?.memory;
  const comfyDevices = Array.isArray((comfyRes.json as { devices?: unknown[] } | undefined)?.devices)
    ? ((comfyRes.json as { devices?: Array<{ name?: string; type?: string }> }).devices ?? [])
    : [];
  const gpuName =
    (typeof workerMem?.gpuName === "string" && workerMem.gpuName.trim()) ||
    (typeof comfyDevices[0]?.name === "string" && comfyDevices[0].name.trim()) ||
    undefined;
  const gpuAvailable = Boolean(
    gpuName ||
      workerMem?.cudaAvailable === true ||
      comfyDevices.some((d) => String(d?.type || "").toLowerCase() === "cuda")
  );
  const modelsAvailable: string[] = [];
  if (comfyRes.ok) modelsAvailable.push(eff.comfyuiCkpt);
  if (workerRes.ok) modelsAvailable.push("stabilityai/TripoSR");
  if (ttsOk) modelsAvailable.push("facebook/mms-tts (CC-BY-NC-4.0)");

  const errors: { comfy?: string; worker3d?: string; tts?: string } = {};
  if (comfyUrl && !comfyRes.ok && comfyRes.error) errors.comfy = comfyRes.error;
  if (workerUrl && !workerRes.ok && workerRes.error) errors.worker3d = workerRes.error;
  if (ttsUrl && !ttsOk) {
    errors.tts = ttsUrl === workerUrl ? workerRes.error : ttsRes.error;
  }

  if (comfyRes.ok || workerRes.ok || ttsOk) {
    recordSelfHostedConnectedAt(now);
  }
  const latestConnectedAt =
    comfyRes.ok || workerRes.ok || ttsOk ? now : eff.lastConnectedAt;

  selfHostedHealthCache = {
    checkedAt: now,
    comfyReachable: comfyRes.ok,
    worker3dReachable: workerRes.ok,
    ttsReachable: ttsOk,
    gpuAvailable,
    gpuName,
    modelsAvailable,
    errors,
    memory: workerMem,
  };
  return {
    platform: "kaggle-t4x2",
    enabled: eff.enabled,
    comfyConfigured: Boolean(comfyUrl),
    comfyReachable: comfyRes.ok,
    worker3dConfigured: Boolean(workerUrl),
    worker3dReachable: workerRes.ok,
    ttsConfigured: Boolean(ttsUrl),
    ttsReachable: ttsOk,
    fallbackActive: !comfyRes.ok && !workerRes.ok && !ttsOk,
    gpuAvailable,
    gpuName,
    modelsAvailable,
    lastConnectedAt: latestConnectedAt,
    errors,
    memory: workerMem,
    checkedAt: now,
  };
}

export function listCreativeProviders(): CreativeProviderStatus[] {
  const offline = isOfflinePolicyActive();
  const hasGemini = Boolean(getGeminiApiKey()) && !offline;
  const hasOpenAi = hasActiveOpenAi() && !offline;
  const hasMeshy = Boolean(getMeshyApiKey()) && !offline;
  const hasTripo = Boolean(getTripoApiKey()) && !offline;
  const hasComfy = Boolean(getSelfHostedComfyUrl()) && !offline;
  const hasSelf3D = Boolean(getSelfHosted3DUrl()) && !offline;
  const hasEleven = hasActiveElevenLabs() && !offline;
  const hasDeepgram = hasActiveDeepgram() && !offline;

  return [
    {
      id: "gemini-nano-banana-3",
      name: "Gemini Nano Banana 3 (Pro Image)",
      category: "image",
      mode: "cloud-ai",
      available: hasGemini,
      configuredReason: hasGemini
        ? "GEMINI_API_KEY detected (requires billing-enabled key for high-res generation)."
        : offline
        ? "Strict Offline Mode is active."
        : "GEMINI_API_KEY is not set in server environment (Settings > Secrets).",
      supportedTasks: ["image-generate", "image-edit", "image-mask-edit", "image-upscale"],
      supportsMaskEdit: true,
      supportsTransparency: true,
      supportsMultiOutput: true,
      supportsTextRendering: true,
      supportsRigging: false,
      maxResolution: "4K",
      estimatedCostUsdPerCall: 0.04,
    },
    {
      id: "gemini-3.1-flash-lite-image",
      name: "Gemini 3.1 Flash Lite Image",
      category: "image",
      mode: "cloud-ai",
      available: hasGemini,
      configuredReason: hasGemini
        ? "GEMINI_API_KEY detected (fast default image generation & editing)."
        : offline
        ? "Strict Offline Mode is active."
        : "GEMINI_API_KEY is not set in server environment (Settings > Secrets).",
      supportedTasks: ["image-generate", "image-edit"],
      supportsMaskEdit: false,
      supportsTransparency: false,
      supportsMultiOutput: false,
      supportsTextRendering: true,
      supportsRigging: false,
      maxResolution: "1K",
      estimatedCostUsdPerCall: 0.02,
    },
    {
      id: "openai-images",
      name: "OpenAI Images (DALL·E 3)",
      category: "image",
      mode: "cloud-ai",
      available: hasOpenAi,
      configuredReason: hasOpenAi
        ? "OPENAI_API_KEY configured."
        : offline
        ? "Strict Offline Mode is active."
        : "OPENAI_API_KEY is not configured.",
      supportedTasks: ["image-generate"],
      supportsMaskEdit: false,
      supportsTransparency: false,
      supportsMultiOutput: false,
      supportsTextRendering: true,
      supportsRigging: false,
      maxResolution: "1792x1024",
      estimatedCostUsdPerCall: 0.04,
    },
    {
      id: "procedural-image",
      name: "AETHER Local Procedural Image Engine",
      category: "image",
      mode: "procedural-local",
      available: true,
      configuredReason: "Always available locally (synthesizes algorithmic raster art, not photorealistic diffusion).",
      supportedTasks: ["image-generate", "image-edit"],
      supportsMaskEdit: false,
      supportsTransparency: false,
      supportsMultiOutput: true,
      supportsTextRendering: false,
      supportsRigging: false,
      maxResolution: "1024x1024",
      estimatedCostUsdPerCall: 0,
    },
    {
      id: "self-hosted-comfyui",
      name: "Self-Hosted ComfyUI (SDXL / Flux — 0 API Key)",
      category: "image",
      mode: "cloud-ai",
      available: hasComfy,
      configuredReason: hasComfy
        ? "SELF_HOSTED_COMFYUI_URL configured (0 external API keys)."
        : offline
        ? "Strict Offline Mode is active."
        : "Optional free-tier connector: set SELF_HOSTED_COMFYUI_URL (local PC / free Colab / Kaggle GPU). Note: Google Cloud permanent free tier has 0 GPUs.",
      supportedTasks: ["image-generate", "image-edit", "image-mask-edit", "image-upscale"],
      supportsMaskEdit: true,
      supportsTransparency: false,
      supportsMultiOutput: false,
      supportsTextRendering: true,
      supportsRigging: false,
      maxResolution: "2048x2048",
      estimatedCostUsdPerCall: 0,
    },
    {
      id: "meshy-api",
      name: "Meshy AI (Text & Image to 3D)",
      category: "3d",
      mode: "cloud-ai",
      available: hasMeshy,
      configuredReason: hasMeshy
        ? "MESHY_API_KEY detected."
        : offline
        ? "Strict Offline Mode is active."
        : "Add MESHY_API_KEY in Settings > Secrets to enable neural cloud 3D mesh generation.",
      supportedTasks: ["3d-text", "3d-image", "3d-texture"],
      supportsMaskEdit: false,
      supportsTransparency: false,
      supportsMultiOutput: false,
      supportsTextRendering: false,
      supportsRigging: false,
      exportFormats: ["GLB", "GLTF", "OBJ", "STL"],
      estimatedCostUsdPerCall: 0.15,
    },
    {
      id: "tripo-api",
      name: "Tripo3D AI (Text & Image to 3D)",
      category: "3d",
      mode: "cloud-ai",
      available: hasTripo,
      configuredReason: hasTripo
        ? "TRIPO_API_KEY detected."
        : offline
        ? "Strict Offline Mode is active."
        : "Add TRIPO_API_KEY in Settings > Secrets to enable neural cloud 3D mesh generation.",
      supportedTasks: ["3d-text", "3d-image", "3d-animation"],
      supportsMaskEdit: false,
      supportsTransparency: false,
      supportsMultiOutput: false,
      supportsTextRendering: false,
      supportsRigging: true,
      exportFormats: ["GLB", "GLTF", "OBJ", "STL"],
      estimatedCostUsdPerCall: 0.12,
    },
    {
      id: "procedural-3d",
      name: "AETHER Three.js Parametric PBR Engine",
      category: "3d",
      mode: "procedural-local",
      available: true,
      configuredReason:
        "Always available locally (multi-part sculpted PBR geometry, procedural CanvasTextures, UV mapping, animations, and genuine GLB/GLTF/OBJ/STL export).",
      supportedTasks: ["3d-text", "3d-image", "3d-texture", "3d-animation"],
      supportsMaskEdit: false,
      supportsTransparency: false,
      supportsMultiOutput: false,
      supportsTextRendering: false,
      supportsRigging: true,
      exportFormats: ["GLB", "GLTF", "OBJ", "STL"],
      estimatedCostUsdPerCall: 0,
    },
    {
      id: "self-hosted-3d",
      name: "Self-Hosted TripoSR / Hunyuan3D (0 API Key)",
      category: "3d",
      mode: "cloud-ai",
      available: hasSelf3D,
      configuredReason: hasSelf3D
        ? "SELF_HOSTED_3D_URL configured (0 external API keys)."
        : offline
        ? "Strict Offline Mode is active."
        : "Optional free-tier connector: set SELF_HOSTED_3D_URL (local PC / free Colab / Kaggle GPU). Note: Google Cloud permanent free tier has 0 GPUs.",
      supportedTasks: ["3d-text", "3d-image"],
      supportsMaskEdit: false,
      supportsTransparency: false,
      supportsMultiOutput: false,
      supportsTextRendering: false,
      supportsRigging: false,
      exportFormats: ["GLB"],
      estimatedCostUsdPerCall: 0,
    },
    {
      id: "gemini-tts",
      name: "Gemini Neural TTS (Sulafat)",
      category: "audio",
      mode: "cloud-ai",
      available: hasGemini,
      configuredReason: hasGemini
        ? "GEMINI_API_KEY detected for neural multilingual text-to-speech."
        : offline
        ? "Strict Offline Mode is active."
        : "GEMINI_API_KEY is not set in server environment (Settings > Secrets).",
      supportedTasks: ["audio-tts"],
      supportsMaskEdit: false,
      supportsTransparency: false,
      supportsMultiOutput: false,
      supportsTextRendering: false,
      supportsRigging: false,
      exportFormats: ["WAV", "MP3"],
      estimatedCostUsdPerCall: 0.005,
    },
    {
      id: "openai-tts",
      name: "OpenAI TTS",
      category: "audio",
      mode: "cloud-ai",
      available: hasOpenAi,
      configuredReason: hasOpenAi
        ? "OPENAI_API_KEY configured for neural voice synthesis."
        : offline
        ? "Strict Offline Mode is active."
        : "Add OPENAI_API_KEY in Plugins & APIs to enable OpenAI TTS fallback.",
      supportedTasks: ["audio-tts"],
      supportsMaskEdit: false,
      supportsTransparency: false,
      supportsMultiOutput: false,
      supportsTextRendering: false,
      supportsRigging: false,
      exportFormats: ["MP3"],
      estimatedCostUsdPerCall: 0.015,
    },
    {
      id: "elevenlabs-tts",
      name: "ElevenLabs Voice Synthesis",
      category: "audio",
      mode: "cloud-ai",
      available: hasEleven,
      configuredReason: hasEleven
        ? "ELEVENLABS_API_KEY configured."
        : offline
        ? "Strict Offline Mode is active."
        : "Add ELEVENLABS_API_KEY in Plugins & APIs to enable ElevenLabs voices.",
      supportedTasks: ["audio-tts"],
      supportsMaskEdit: false,
      supportsTransparency: false,
      supportsMultiOutput: false,
      supportsTextRendering: false,
      supportsRigging: false,
      exportFormats: ["MP3"],
      estimatedCostUsdPerCall: 0.03,
    },
    {
      id: "browser-speech",
      name: "Browser Native Speech (Offline TTS)",
      category: "audio",
      mode: "procedural-local",
      available: true,
      configuredReason: "Always available locally via device speech synthesis (no API key required).",
      supportedTasks: ["audio-tts"],
      supportsMaskEdit: false,
      supportsTransparency: false,
      supportsMultiOutput: false,
      supportsTextRendering: false,
      supportsRigging: false,
      estimatedCostUsdPerCall: 0,
    },
    {
      id: "deepgram-stt",
      name: "Deepgram Speech-to-Text",
      category: "audio",
      mode: "cloud-ai",
      available: hasDeepgram,
      configuredReason: hasDeepgram
        ? "DEEPGRAM_API_KEY configured."
        : offline
        ? "Strict Offline Mode is active."
        : "Add DEEPGRAM_API_KEY in Plugins & APIs for cloud transcription.",
      supportedTasks: ["audio-stt"],
      supportsMaskEdit: false,
      supportsTransparency: false,
      supportsMultiOutput: false,
      supportsTextRendering: false,
      supportsRigging: false,
      estimatedCostUsdPerCall: 0.005,
    },
    {
      id: "video-external",
      name: "Cloud Video Generation (Veo / Runway / Luma / Kling)",
      category: "video",
      mode: "cloud-ai",
      available: false,
      configuredReason:
        "No external video generation provider API is integrated in the backend yet. Requires server adapter + API key before video rendering can run.",
      supportedTasks: ["video-generate"],
      supportsMaskEdit: false,
      supportsTransparency: false,
      supportsMultiOutput: false,
      supportsTextRendering: false,
      supportsRigging: false,
      estimatedCostUsdPerCall: 0,
    },
  ];
}

// Usage & cost tracking
let usageStats: CreativeUsageStats = (() => {
  try {
    if (fs.existsSync(USAGE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(USAGE_FILE, "utf8")) as Partial<CreativeUsageStats>;
      if (parsed && typeof parsed.totalJobs === "number") {
        return {
          totalJobs: parsed.totalJobs ?? 0,
          imageJobs: parsed.imageJobs ?? 0,
          threeDJobs: parsed.threeDJobs ?? 0,
          cloudJobs: parsed.cloudJobs ?? 0,
          proceduralJobs: parsed.proceduralJobs ?? 0,
          failedJobs: parsed.failedJobs ?? 0,
          estimatedTotalCostUsd: parsed.estimatedTotalCostUsd ?? 0,
          byProvider: parsed.byProvider ?? {},
          updatedAt: parsed.updatedAt ?? Date.now(),
        };
      }
    }
  } catch {
    // ignore corrupt usage file
  }
  return {
    totalJobs: 0,
    imageJobs: 0,
    threeDJobs: 0,
    cloudJobs: 0,
    proceduralJobs: 0,
    failedJobs: 0,
    estimatedTotalCostUsd: 0,
    byProvider: {},
    updatedAt: Date.now(),
  };
})();

export function getCreativeUsageStats(): CreativeUsageStats {
  return {
    ...usageStats,
    byProvider: { ...usageStats.byProvider },
  };
}

export function recordCreativeUsage(entry: {
  category: "image" | "3d";
  providerId: CreativeProviderId;
  isProcedural: boolean;
  ok: boolean;
  estimatedCostUsd: number;
}): void {
  usageStats.totalJobs += 1;
  if (entry.category === "image") usageStats.imageJobs += 1;
  else usageStats.threeDJobs += 1;
  if (entry.isProcedural) usageStats.proceduralJobs += 1;
  else usageStats.cloudJobs += 1;
  if (!entry.ok) usageStats.failedJobs += 1;
  usageStats.estimatedTotalCostUsd = Number(
    (usageStats.estimatedTotalCostUsd + (entry.ok ? entry.estimatedCostUsd : 0)).toFixed(4)
  );
  const prev = usageStats.byProvider[entry.providerId] ?? {
    calls: 0,
    errors: 0,
    estimatedCostUsd: 0,
    lastUsedAt: 0,
  };
  usageStats.byProvider[entry.providerId] = {
    calls: prev.calls + 1,
    errors: prev.errors + (entry.ok ? 0 : 1),
    estimatedCostUsd: Number(
      (prev.estimatedCostUsd + (entry.ok ? entry.estimatedCostUsd : 0)).toFixed(4)
    ),
    lastUsedAt: Date.now(),
  };
  usageStats.updatedAt = Date.now();
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(USAGE_FILE, JSON.stringify(usageStats, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // non-fatal on read-only FS
  }
}

const VALID_ASPECT_RATIOS = new Set([
  "1:1",
  "2:3",
  "3:2",
  "3:4",
  "4:3",
  "4:5",
  "5:4",
  "9:16",
  "16:9",
  "21:9",
]);

function enhancePromptWithStyle(prompt: string, stylePreset?: string): string {
  const clean = prompt.trim();
  if (!stylePreset || stylePreset === "auto" || stylePreset === "none") return clean;
  const styleHints: Record<string, string> = {
    photorealistic: "ultra-photorealistic DSLR photography, natural lighting, crisp fine detail, realistic depth of field",
    cinematic: "cinematic movie still, dramatic volumetric lighting, rich color grading, anamorphic depth",
    anime: "high-detail modern anime illustration, expressive linework, vibrant cel-shaded lighting",
    character: "detailed character concept art, cohesive anatomy, expressive face, studio lighting, clean silhouette",
    fantasy: "epic high-fantasy digital painting, atmospheric mist, intricate textures, dramatic rim light",
    futuristic: "sleek futuristic sci-fi design, crisp reflective materials, volumetric neon accents, architectural precision",
    product: "commercial studio product photography, clean backdrop, softbox reflections, razor-sharp focus",
    logo: "clean minimalist vector-style logo design, balanced geometric silhouette, crisp typography, centered on clean background",
    poster: "editorial poster design, bold composition, crisp readable typography, cohesive color palette",
    architecture: "architectural visualization photography, balanced perspective, natural daylight, realistic materials",
    interior: "luxury interior design photography, natural window light, tactile materials, realistic shadows",
  };
  const hint = styleHints[stylePreset.toLowerCase()];
  if (!hint) return clean;
  if (clean.toLowerCase().includes(stylePreset.toLowerCase())) return clean;
  return `${clean}. Style direction: ${hint}.`;
}

function normalizeMime(raw?: string): string {
  const m = (raw || "").trim().toLowerCase();
  if (m === "image/jpg") return "image/jpeg";
  if (["image/png", "image/jpeg", "image/webp"].includes(m)) return m;
  return "image/png";
}

function extractImagesFromInteraction(interaction: {
  output_image?: { data?: string; mime_type?: string };
  output_text?: string;
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; data?: string; mime_type?: string; text?: string }>;
  }>;
}): Array<{ data: string; mimeType: string; text?: string }> {
  const results: Array<{ data: string; mimeType: string; text?: string }> = [];
  const textParts: string[] = [];

  for (const step of interaction.steps ?? []) {
    if (step.type === "model_output") {
      for (const block of step.content ?? []) {
        if (block.type === "image" && block.data) {
          results.push({
            data: block.data,
            mimeType: normalizeMime(block.mime_type),
          });
        } else if (block.type === "text" && block.text) {
          textParts.push(block.text);
        }
      }
    }
  }

  if (results.length === 0 && interaction.output_image?.data) {
    results.push({
      data: interaction.output_image.data,
      mimeType: normalizeMime(interaction.output_image.mime_type),
    });
  }

  const caption = textParts.join(" ").trim() || interaction.output_text?.trim() || "";
  if (caption && results.length > 0) {
    results[0].text = caption;
  }
  return results;
}

async function runGeminiImage(req: ImageGenerationRequest): Promise<GeneratedImageOutput[]> {
  const safeAspect = VALID_ASPECT_RATIOS.has(req.aspectRatio || "")
    ? (req.aspectRatio as string)
    : "1:1";
  const wantAdvanced =
    req.preferredProvider === "gemini-nano-banana-3" ||
    req.quality === "high" ||
    req.quality === "ultra" ||
    req.resolution === "2K" ||
    req.resolution === "4K" ||
    req.background === "transparent" ||
    req.task === "mask_edit" ||
    req.task === "upscale";

  const modelId: CreativeProviderId = wantAdvanced
    ? "gemini-nano-banana-3"
    : "gemini-3.1-flash-lite-image";

  const styledPrompt = enhancePromptWithStyle(req.prompt, req.stylePreset);
  const inputBlocks: Array<Record<string, unknown>> = [];

  if (req.task === "upscale" && req.sourceImageBase64) {
    inputBlocks.push({
      type: "image",
      data: req.sourceImageBase64,
      mime_type: normalizeMime(req.sourceMimeType),
    });
    const betaAi = getImageBetaClient();
    const interaction = await betaAi.interactions.create({
      model: "gemini-nano-banana-3",
      input: inputBlocks as never,
      generation_config: {
        image_config: { task: "upscale" },
      } as never,
      response_format: {
        type: "image",
        image_size: req.resolution === "2K" ? "2K" : "4K",
      } as never,
      store: false,
    });
    const extracted = extractImagesFromInteraction(interaction as never);
    if (extracted.length === 0) {
      throw new Error("Gemini upscale completed without returning an image.");
    }
    return extracted.map((img) => ({
      dataUrl: `data:${img.mimeType};base64,${img.data}`,
      mimeType: img.mimeType,
      aspectRatio: safeAspect,
      resolution: req.resolution === "2K" ? "2K" : "4K",
      caption: img.text || `Upscaled: ${req.prompt}`,
      providerUsed: "gemini-nano-banana-3",
      modelUsed: "gemini-nano-banana-3",
      isProceduralFallback: false,
      estimatedCostUsd: 0.05,
    }));
  }

  if (req.task === "mask_edit" && req.sourceImageBase64 && req.maskImageBase64) {
    inputBlocks.push({
      type: "image",
      data: req.sourceImageBase64,
      mime_type: normalizeMime(req.sourceMimeType),
      annotations: [{ type: "image_metadata", reference_type: "base_image" }],
    });
    inputBlocks.push({
      type: "image",
      data: req.maskImageBase64,
      mime_type: "image/png",
      annotations: [{ type: "image_metadata", reference_type: "mask" }],
    });
    inputBlocks.push({ type: "text", text: styledPrompt });

    const betaAi = getImageBetaClient();
    const interaction = await betaAi.interactions.create({
      model: "gemini-nano-banana-3",
      input: inputBlocks as never,
      response_format: {
        type: "image",
        aspect_ratio: safeAspect,
        ...(req.resolution ? { image_size: req.resolution } : {}),
      } as never,
      store: false,
    });
    const extracted = extractImagesFromInteraction(interaction as never);
    if (extracted.length === 0) {
      throw new Error("Gemini mask edit completed without returning an image.");
    }
    return extracted.map((img) => ({
      dataUrl: `data:${img.mimeType};base64,${img.data}`,
      mimeType: img.mimeType,
      aspectRatio: safeAspect,
      resolution: req.resolution || "1K",
      caption: img.text || styledPrompt,
      providerUsed: "gemini-nano-banana-3",
      modelUsed: "gemini-nano-banana-3",
      isProceduralFallback: false,
      estimatedCostUsd: 0.05,
    }));
  }

  if (req.sourceImageBase64) {
    inputBlocks.push({
      type: "image",
      data: req.sourceImageBase64,
      mime_type: normalizeMime(req.sourceMimeType),
    });
  }
  if (Array.isArray(req.referenceImages)) {
    for (const ref of req.referenceImages.slice(0, 4)) {
      if (ref.base64) {
        inputBlocks.push({
          type: "image",
          data: ref.base64,
          mime_type: normalizeMime(ref.mimeType),
        });
      }
    }
  }
  inputBlocks.push({ type: "text", text: styledPrompt });

  const useBeta = wantAdvanced && (req.background === "transparent" || req.resolution === "2K" || req.resolution === "4K");
  const ai = useBeta ? getImageBetaClient() : getAiClient();

  const responseFormat: Record<string, unknown> = {
    type: "image",
    aspect_ratio: safeAspect,
  };
  if (modelId === "gemini-nano-banana-3") {
    responseFormat.image_size = req.resolution || (req.quality === "ultra" ? "4K" : req.quality === "high" ? "2K" : "1K");
    if (useBeta && req.background === "transparent") {
      responseFormat.background = "transparent";
      responseFormat.mime_type = "image/png";
    }
  }

  const desiredCount = Math.min(Math.max(Number(req.count) || 1, 1), 4);
  const outputs: GeneratedImageOutput[] = [];
  for (let i = 0; i < desiredCount; i++) {
    if (req.signal?.aborted) break;
    const interaction = await ai.interactions.create({
      model: modelId,
      input: inputBlocks.length === 1 && !req.sourceImageBase64 ? styledPrompt : (inputBlocks as never),
      response_format: responseFormat as never,
      ...(modelId === "gemini-nano-banana-3"
        ? {
            generation_config: {
              thinking_level: req.quality === "ultra" ? "high" : "medium",
            } as never,
          }
        : {}),
      store: false,
    });
    const extracted = extractImagesFromInteraction(interaction as never);
    for (const img of extracted) {
      outputs.push({
        dataUrl: `data:${img.mimeType};base64,${img.data}`,
        mimeType: img.mimeType,
        aspectRatio: safeAspect,
        resolution: (responseFormat.image_size as string) || "1K",
        caption: img.text || req.prompt.trim(),
        providerUsed: modelId,
        modelUsed: modelId,
        isProceduralFallback: false,
        estimatedCostUsd: modelId === "gemini-nano-banana-3" ? 0.04 : 0.02,
      });
    }
  }

  if (outputs.length === 0) {
    throw new Error(`Gemini (${modelId}) returned no image output.`);
  }
  return outputs;
}

async function runOpenAiImage(req: ImageGenerationRequest): Promise<GeneratedImageOutput[]> {
  const openAiKey = getOpenAiApiKey();
  if (!openAiKey) {
    throw new Error("OPENAI_API_KEY is not configured.");
  }
  const safeAspect = VALID_ASPECT_RATIOS.has(req.aspectRatio || "")
    ? (req.aspectRatio as string)
    : "1:1";
  const sizeMap: Record<string, string> = {
    "1:1": "1024x1024",
    "16:9": "1792x1024",
    "9:16": "1024x1792",
    "3:2": "1792x1024",
    "2:3": "1024x1792",
  };
  const styledPrompt = enhancePromptWithStyle(req.prompt, req.stylePreset);
  const resp = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${openAiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "dall-e-3",
      prompt: styledPrompt,
      n: 1,
      size: sizeMap[safeAspect] ?? "1024x1024",
      quality: req.quality === "high" || req.quality === "ultra" ? "hd" : "standard",
      response_format: "b64_json",
    }),
    signal: req.signal,
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`OpenAI Images HTTP ${resp.status}: ${errText.slice(0, 200)}`);
  }
  const json = (await resp.json()) as {
    data?: Array<{ b64_json?: string; revised_prompt?: string }>;
  };
  const b64 = json.data?.[0]?.b64_json;
  if (!b64) {
    throw new Error("OpenAI returned no image data.");
  }
  return [
    {
      dataUrl: `data:image/png;base64,${b64}`,
      mimeType: "image/png",
      aspectRatio: safeAspect,
      resolution: sizeMap[safeAspect] ?? "1024x1024",
      caption: json.data?.[0]?.revised_prompt || req.prompt.trim(),
      providerUsed: "openai-images",
      modelUsed: "dall-e-3",
      isProceduralFallback: false,
      estimatedCostUsd: req.quality === "high" || req.quality === "ultra" ? 0.08 : 0.04,
    },
  ];
}

export async function generateCreativeImages(
  req: ImageGenerationRequest
): Promise<GeneratedImageOutput[]> {
  const safeAspect = VALID_ASPECT_RATIOS.has(req.aspectRatio || "")
    ? (req.aspectRatio as string)
    : "1:1";
  const count = Math.min(Math.max(Number(req.count) || 1, 1), 4);
  const offline = isOfflinePolicyActive();
  const preferred = req.preferredProvider || "auto";

  const makeProcedural = (fallbackReason?: string): GeneratedImageOutput[] => {
    const outs: GeneratedImageOutput[] = [];
    for (let i = 0; i < count; i++) {
      const variantPrompt =
        count > 1 ? `${req.prompt.trim()} [variation ${i + 1}]` : req.prompt.trim();
      const proc = generateProceduralImage({
        prompt: variantPrompt,
        aspectRatio: safeAspect,
        sourceImageBase64: req.sourceImageBase64,
        sourceMimeType: req.sourceMimeType,
        maskImageBase64: req.maskImageBase64,
        task: req.task,
      });
      outs.push({
        dataUrl: proc.dataUrl,
        mimeType: proc.mimeType,
        aspectRatio: proc.aspectRatio,
        resolution: `${proc.width}x${proc.height}`,
        caption: req.prompt.trim(),
        providerUsed: "procedural-image",
        modelUsed: `aether-procedural-image-v3 (${proc.styleUsed})`,
        isProceduralFallback: true,
        fallbackReason,
        estimatedCostUsd: 0,
      });
    }
    recordCreativeUsage({
      category: "image",
      providerId: "procedural-image",
      isProcedural: true,
      ok: true,
      estimatedCostUsd: 0,
    });
    return outs;
  };

  if (preferred === "procedural-image" || offline) {
    return makeProcedural(
      offline
        ? "Strict Offline Mode active — used local procedural raster engine."
        : "Procedural local engine selected."
    );
  }

  let lastError = "";
  const comfyUrl = getSelfHostedComfyUrl();
  const canTryComfy =
    Boolean(comfyUrl) &&
    (preferred === "self-hosted-comfyui" || preferred === "auto");

  if (canTryComfy && comfyUrl) {
    const combineSignal = (ms: number): AbortSignal => {
      const t = AbortSignal.timeout(ms);
      return req.signal && typeof AbortSignal.any === "function"
        ? AbortSignal.any([req.signal, t])
        : req.signal || t;
    };
    try {
      const styledPrompt = enhancePromptWithStyle(req.prompt, req.stylePreset);
      const sdxlDimMap: Record<string, { w: number; h: number }> = {
        "1:1": { w: 1024, h: 1024 },
        "16:9": { w: 1216, h: 704 },
        "9:16": { w: 704, h: 1216 },
        "4:3": { w: 1152, h: 896 },
        "3:4": { w: 896, h: 1152 },
        "3:2": { w: 1216, h: 832 },
        "2:3": { w: 832, h: 1216 },
        "21:9": { w: 1344, h: 576 },
      };
      const dims = sdxlDimMap[safeAspect] ?? { w: 1024, h: 1024 };
      const ckptName = getEffectiveSelfHostedConfig().comfyuiCkpt || "sd_xl_turbo_1.0_fp16.safetensors";
      const isLightning = /lightning|turbo/i.test(ckptName);
      const steps = isLightning ? 4 : req.quality === "ultra" ? 32 : req.quality === "high" ? 26 : 20;
      const cfg = isLightning ? 1.8 : 7;
      const authHeaders = getSelfHostedAuthHeaders();
      const uploadToComfy = async (base64: string, filename: string): Promise<string> => {
        const cleanB64 = base64.includes(",") ? base64.split(",", 2)[1] : base64;
        const bin = Buffer.from(cleanB64, "base64");
        const fd = new FormData();
        fd.append("image", new Blob([bin], { type: "image/png" }), filename);
        fd.append("overwrite", "true");
        const upResp = await fetch(`${comfyUrl}/upload/image`, {
          method: "POST",
          headers: authHeaders,
          body: fd,
          signal: req.signal,
        });
        if (!upResp.ok) throw new Error(`ComfyUI upload failed (${upResp.status}).`);
        const upJson = (await upResp.json()) as { name?: string };
        return upJson.name || filename;
      };

      let workflow: Record<string, unknown>;
      let outW = dims.w;
      let outH = dims.h;
      const isEdit = req.task === "edit" && Boolean(req.sourceImageBase64);
      const isInpaint = req.task === "mask_edit" && Boolean(req.sourceImageBase64 && req.maskImageBase64);
      const isUpscale = req.task === "upscale" && Boolean(req.sourceImageBase64);

      if (isInpaint && req.sourceImageBase64 && req.maskImageBase64) {
        const srcName = await uploadToComfy(req.sourceImageBase64, `aether_src_${Date.now()}.png`);
        const maskName = await uploadToComfy(req.maskImageBase64, `aether_mask_${Date.now()}.png`);
        workflow = {
          "4": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: ckptName } },
          "6": { class_type: "CLIPTextEncode", inputs: { text: styledPrompt, clip: ["4", 1] } },
          "7": { class_type: "CLIPTextEncode", inputs: { text: "blurry, watermark, low quality, deformed, extra limbs", clip: ["4", 1] } },
          "10": { class_type: "LoadImage", inputs: { image: srcName } },
          "11": { class_type: "LoadImageMask", inputs: { image: maskName, channel: "red" } },
          "12": { class_type: "VAEEncodeForInpaint", inputs: { pixels: ["10", 0], vae: ["4", 2], mask: ["11", 0], grow_mask_by: 6 } },
          "3": {
            class_type: "KSampler",
            inputs: {
              seed: Math.floor(Math.random() * 1_000_000_000),
              steps,
              cfg,
              sampler_name: isLightning ? "euler_ancestral" : "euler",
              scheduler: isLightning ? "sgm_uniform" : "normal",
              denoise: 0.85,
              model: ["4", 0],
              positive: ["6", 0],
              negative: ["7", 0],
              latent_image: ["12", 0],
            },
          },
          "8": { class_type: "VAEDecode", inputs: { samples: ["3", 0], vae: ["4", 2] } },
          "9": { class_type: "SaveImage", inputs: { filename_prefix: "aether_inpaint", images: ["8", 0] } },
        };
      } else if (isUpscale && req.sourceImageBase64) {
        const srcName = await uploadToComfy(req.sourceImageBase64, `aether_up_${Date.now()}.png`);
        outW = Math.min(2048, Math.round(dims.w * 1.5));
        outH = Math.min(2048, Math.round(dims.h * 1.5));
        workflow = {
          "4": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: ckptName } },
          "6": { class_type: "CLIPTextEncode", inputs: { text: `${styledPrompt}, ultra sharp fine detail`, clip: ["4", 1] } },
          "7": { class_type: "CLIPTextEncode", inputs: { text: "blurry, pixelation, artifacts, watermark", clip: ["4", 1] } },
          "10": { class_type: "LoadImage", inputs: { image: srcName } },
          "11": { class_type: "ImageScaleBy", inputs: { image: ["10", 0], upscale_method: "lanczos", scale_by: 1.5 } },
          "12": { class_type: "VAEEncode", inputs: { pixels: ["11", 0], vae: ["4", 2] } },
          "3": {
            class_type: "KSampler",
            inputs: {
              seed: Math.floor(Math.random() * 1_000_000_000),
              steps: isLightning ? 4 : 16,
              cfg,
              sampler_name: isLightning ? "euler_ancestral" : "euler",
              scheduler: isLightning ? "sgm_uniform" : "normal",
              denoise: 0.32,
              model: ["4", 0],
              positive: ["6", 0],
              negative: ["7", 0],
              latent_image: ["12", 0],
            },
          },
          "8": { class_type: "VAEDecode", inputs: { samples: ["3", 0], vae: ["4", 2] } },
          "9": { class_type: "SaveImage", inputs: { filename_prefix: "aether_upscale", images: ["8", 0] } },
        };
      } else if (isEdit && req.sourceImageBase64) {
        const srcName = await uploadToComfy(req.sourceImageBase64, `aether_i2i_${Date.now()}.png`);
        workflow = {
          "4": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: ckptName } },
          "6": { class_type: "CLIPTextEncode", inputs: { text: styledPrompt, clip: ["4", 1] } },
          "7": { class_type: "CLIPTextEncode", inputs: { text: "blurry, watermark, low quality, deformed, extra limbs", clip: ["4", 1] } },
          "10": { class_type: "LoadImage", inputs: { image: srcName } },
          "12": { class_type: "VAEEncode", inputs: { pixels: ["10", 0], vae: ["4", 2] } },
          "3": {
            class_type: "KSampler",
            inputs: {
              seed: Math.floor(Math.random() * 1_000_000_000),
              steps,
              cfg,
              sampler_name: isLightning ? "euler_ancestral" : "euler",
              scheduler: isLightning ? "sgm_uniform" : "normal",
              denoise: 0.62,
              model: ["4", 0],
              positive: ["6", 0],
              negative: ["7", 0],
              latent_image: ["12", 0],
            },
          },
          "8": { class_type: "VAEDecode", inputs: { samples: ["3", 0], vae: ["4", 2] } },
          "9": { class_type: "SaveImage", inputs: { filename_prefix: "aether_i2i", images: ["8", 0] } },
        };
      } else {
        workflow = {
          "3": {
            class_type: "KSampler",
            inputs: {
              seed: Math.floor(Math.random() * 1_000_000_000),
              steps,
              cfg,
              sampler_name: isLightning ? "euler_ancestral" : "euler",
              scheduler: isLightning ? "sgm_uniform" : "normal",
              denoise: 1,
              model: ["4", 0],
              positive: ["6", 0],
              negative: ["7", 0],
              latent_image: ["5", 0],
            },
          },
          "4": {
            class_type: "CheckpointLoaderSimple",
            inputs: { ckpt_name: ckptName },
          },
          "5": { class_type: "EmptyLatentImage", inputs: { width: dims.w, height: dims.h, batch_size: count } },
          "6": { class_type: "CLIPTextEncode", inputs: { text: styledPrompt, clip: ["4", 1] } },
          "7": { class_type: "CLIPTextEncode", inputs: { text: "blurry, watermark, low quality, deformed, extra limbs", clip: ["4", 1] } },
          "8": { class_type: "VAEDecode", inputs: { samples: ["3", 0], vae: ["4", 2] } },
          "9": { class_type: "SaveImage", inputs: { filename_prefix: "aether", images: ["8", 0] } },
        };
      }
      const queueResp = await fetch(`${comfyUrl}/prompt`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ prompt: workflow }),
        signal: combineSignal(30_000),
      });
      if (!queueResp.ok) throw new Error(`ComfyUI rejected request (${queueResp.status}).`);
      const queueData = (await queueResp.json()) as { prompt_id?: string };
      if (!queueData.prompt_id) throw new Error("ComfyUI returned no prompt_id.");

      for (let attempt = 0; attempt < 45; attempt++) {
        if (req.signal?.aborted) throw new Error("Cancelled by user.");
        await new Promise((r) => setTimeout(r, 2000));
        const histResp = await fetch(`${comfyUrl}/history/${encodeURIComponent(queueData.prompt_id)}`, {
          headers: authHeaders,
          signal: combineSignal(15_000),
        });
        if (!histResp.ok) continue;
        const hist = (await histResp.json()) as Record<
          string,
          { outputs?: Record<string, { images?: Array<{ filename: string; subfolder?: string; type?: string }> }> }
        >;
        const entry = hist[queueData.prompt_id];
        const imgInfos = entry?.outputs?.["9"]?.images ?? [];
        if (imgInfos.length > 0) {
          const outs: GeneratedImageOutput[] = [];
          for (const imgInfo of imgInfos.slice(0, count)) {
            if (!imgInfo?.filename) continue;
            const viewParams = new URLSearchParams({
              filename: imgInfo.filename,
              subfolder: imgInfo.subfolder || "",
              type: imgInfo.type || "output",
            });
            const imgResp = await fetch(`${comfyUrl}/view?${viewParams.toString()}`, {
              headers: authHeaders,
              signal: combineSignal(30_000),
            });
            if (!imgResp.ok) throw new Error("Failed to fetch rendered image from ComfyUI.");
            const buf = Buffer.from(await imgResp.arrayBuffer());
            outs.push({
              dataUrl: `data:image/png;base64,${buf.toString("base64")}`,
              mimeType: "image/png",
              aspectRatio: safeAspect,
              resolution: `${outW}x${outH}`,
              caption: req.prompt.trim(),
              providerUsed: "self-hosted-comfyui",
              modelUsed: ckptName,
              isProceduralFallback: false,
              estimatedCostUsd: 0,
            });
          }
          if (outs.length > 0) {
            recordCreativeUsage({ category: "image", providerId: "self-hosted-comfyui", isProcedural: false, ok: true, estimatedCostUsd: 0 });
            return outs;
          }
        }
      }
      throw new Error("Self-hosted ComfyUI generation timed out.");
    } catch (err) {
      lastError = err instanceof Error ? err.message : "Self-hosted ComfyUI failed.";
      recordCreativeUsage({ category: "image", providerId: "self-hosted-comfyui", isProcedural: false, ok: false, estimatedCostUsd: 0 });
      if (preferred === "self-hosted-comfyui") {
        return makeProcedural(`${lastError} Fell back to local procedural image engine.`);
      }
    }
  }

  const canTryGemini =
    Boolean(getGeminiApiKey()) &&
    (preferred === "auto" ||
      preferred === "gemini-nano-banana-3" ||
      preferred === "gemini-3.1-flash-lite-image");
  const canTryOpenAi =
    hasActiveOpenAi() &&
    !req.sourceImageBase64 &&
    !req.maskImageBase64 &&
    (preferred === "auto" || preferred === "openai-images");

  if (preferred === "openai-images" && canTryOpenAi) {
    try {
      const outs = await runOpenAiImage(req);
      recordCreativeUsage({
        category: "image",
        providerId: "openai-images",
        isProcedural: false,
        ok: true,
        estimatedCostUsd: outs.reduce((s, o) => s + o.estimatedCostUsd, 0),
      });
      return outs;
    } catch (err) {
      lastError = err instanceof Error ? err.message : "OpenAI image call failed.";
      recordCreativeUsage({
        category: "image",
        providerId: "openai-images",
        isProcedural: false,
        ok: false,
        estimatedCostUsd: 0,
      });
    }
  }

  if (canTryGemini) {
    try {
      const outs = await runGeminiImage(req);
      recordCreativeUsage({
        category: "image",
        providerId: outs[0].providerUsed,
        isProcedural: false,
        ok: true,
        estimatedCostUsd: outs.reduce((s, o) => s + o.estimatedCostUsd, 0),
      });
      return outs;
    } catch (err) {
      lastError = err instanceof Error ? err.message : "Gemini image call failed.";
      recordCreativeUsage({
        category: "image",
        providerId:
          req.preferredProvider === "gemini-nano-banana-3"
            ? "gemini-nano-banana-3"
            : "gemini-3.1-flash-lite-image",
        isProcedural: false,
        ok: false,
        estimatedCostUsd: 0,
      });
    }
  }

  if (preferred === "auto" && canTryOpenAi) {
    try {
      const outs = await runOpenAiImage(req);
      recordCreativeUsage({
        category: "image",
        providerId: "openai-images",
        isProcedural: false,
        ok: true,
        estimatedCostUsd: outs.reduce((s, o) => s + o.estimatedCostUsd, 0),
      });
      return outs;
    } catch (err) {
      lastError = err instanceof Error ? err.message : "OpenAI image fallback failed.";
      recordCreativeUsage({
        category: "image",
        providerId: "openai-images",
        isProcedural: false,
        ok: false,
        estimatedCostUsd: 0,
      });
    }
  }

  const reason =
    lastError ||
    "No cloud image generation API key configured (add GEMINI_API_KEY or OPENAI_API_KEY in Settings > Secrets). Generated using local procedural image engine.";
  return makeProcedural(reason);
}

// ============================================================================
// SAFE REMOTE GLB DOWNLOADER & CLOUD 3D ADAPTERS (Meshy / Tripo3D)
// ============================================================================

async function downloadSafeRemoteGlb(urlStr: string, signal?: AbortSignal): Promise<Buffer> {
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new Error("Invalid remote 3D model URL.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Refusing non-HTTPS 3D model download URL.");
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error("Blocked private or loopback host for 3D model download.");
  }
  const resp = await fetch(parsed.toString(), { signal });
  if (!resp.ok) {
    throw new Error(`Failed to download 3D GLB (${resp.status}).`);
  }
  const arrayBuf = await resp.arrayBuffer();
  if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > 80 * 1024 * 1024) {
    throw new Error("Downloaded 3D model file size is invalid or exceeds 80MB limit.");
  }
  return Buffer.from(arrayBuf);
}

export async function generateCloud3DAsset(params: {
  prompt: string;
  sourceImageDataUrl?: string;
  preferredProvider?: CreativeProviderId | "auto";
  onProgress?: (pct: number, stage: string) => void;
  signal?: AbortSignal;
}): Promise<Cloud3DResult | null> {
  if (isOfflinePolicyActive()) return null;
  const preferred = params.preferredProvider || "auto";
  const meshyKey = getMeshyApiKey();
  const tripoKey = getTripoApiKey();

  if (preferred === "procedural-3d") return null;

  // Try Self-Hosted Free-Tier / Local GPU 3D Server (TripoSR / Hunyuan3D — 0 API Key)
  const self3DUrl = getSelfHosted3DUrl();
  if (self3DUrl && (preferred === "auto" || preferred === "self-hosted-3d")) {
    params.onProgress?.(12, "Sending request to self-hosted 3D server...");
    const timeoutSig = AbortSignal.timeout(180_000);
    const mergedSig =
      params.signal && typeof AbortSignal.any === "function"
        ? AbortSignal.any([params.signal, timeoutSig])
        : params.signal || timeoutSig;
    const resp = await fetch(`${self3DUrl}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getSelfHostedAuthHeaders() },
      body: JSON.stringify({
        prompt: params.prompt.slice(0, 600),
        image_data_url: params.sourceImageDataUrl || undefined,
      }),
      signal: mergedSig,
    });
    if (!resp.ok) {
      throw new Error(`Self-hosted 3D server rejected request (${resp.status}).`);
    }
    const arrayBuf = await resp.arrayBuffer();
    const glbBuffer = Buffer.from(arrayBuf);
    if (glbBuffer.byteLength < 12 || glbBuffer.subarray(0, 4).toString("ascii") !== "glTF") {
      throw new Error("Self-hosted 3D server did not return a valid binary .GLB file.");
    }
    recordCreativeUsage({
      category: "3d",
      providerId: "self-hosted-3d",
      isProcedural: false,
      ok: true,
      estimatedCostUsd: 0,
    });
    return {
      glbBuffer,
      mimeType: "model/gltf-binary",
      providerUsed: "self-hosted-3d",
      modelUsed: resp.headers.get("x-model-used")?.trim() || "stabilityai/TripoSR",
      estimatedCostUsd: 0,
      taskId: `self3d-${Date.now()}`,
    };
  }

  // Try Meshy API (https://api.meshy.ai/openapi/v2/text-to-3d)
  if (meshyKey && (preferred === "auto" || preferred === "meshy-api")) {
    params.onProgress?.(10, "Submitting job to Meshy 3D API...");
    const isImageTo3D = Boolean(params.sourceImageDataUrl);
    const endpoint = isImageTo3D
      ? "https://api.meshy.ai/openapi/v1/image-to-3d"
      : "https://api.meshy.ai/openapi/v2/text-to-3d";
    const body = isImageTo3D
      ? { image_url: params.sourceImageDataUrl, enable_pbr: true }
      : { mode: "preview", prompt: params.prompt.slice(0, 600), art_style: "realistic" };

    const createResp = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${meshyKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: params.signal,
    });
    if (!createResp.ok) {
      throw new Error(`Meshy API rejected request (${createResp.status}).`);
    }
    const created = (await createResp.json()) as { result?: string };
    const taskId = created.result;
    if (!taskId) throw new Error("Meshy API returned no task ID.");

    const statusUrl = `${endpoint}/${encodeURIComponent(taskId)}`;
    for (let attempt = 0; attempt < 60; attempt++) {
      if (params.signal?.aborted) throw new Error("Cancelled by user.");
      await new Promise((r) => setTimeout(r, 3000));
      const pollResp = await fetch(statusUrl, {
        headers: { Authorization: `Bearer ${meshyKey}` },
        signal: params.signal,
      });
      if (!pollResp.ok) continue;
      const poll = (await pollResp.json()) as {
        status?: string;
        progress?: number;
        model_urls?: { glb?: string };
        task_error?: { message?: string };
      };
      const pct = Math.min(92, 15 + Math.round((poll.progress || attempt * 2) * 0.75));
      params.onProgress?.(pct, `Meshy 3D generating (${poll.status || "IN_PROGRESS"})...`);
      if (poll.status === "SUCCEEDED" && poll.model_urls?.glb) {
        params.onProgress?.(95, "Downloading generated GLB asset...");
        const glbBuffer = await downloadSafeRemoteGlb(poll.model_urls.glb, params.signal);
        recordCreativeUsage({
          category: "3d",
          providerId: "meshy-api",
          isProcedural: false,
          ok: true,
          estimatedCostUsd: 0.15,
        });
        return {
          glbBuffer,
          mimeType: "model/gltf-binary",
          providerUsed: "meshy-api",
          modelUsed: isImageTo3D ? "meshy-image-to-3d-v1" : "meshy-text-to-3d-v2",
          estimatedCostUsd: 0.15,
          taskId,
        };
      }
      if (poll.status === "FAILED" || poll.status === "EXPIRED") {
        throw new Error(poll.task_error?.message || `Meshy task ${poll.status}.`);
      }
    }
    throw new Error("Meshy 3D generation timed out.");
  }

  // Try Tripo3D API
  if (tripoKey && (preferred === "auto" || preferred === "tripo-api")) {
    params.onProgress?.(10, "Submitting job to Tripo3D API...");
    const createResp = await fetch("https://api.tripo3d.ai/v2/openapi/task", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tripoKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "text_to_model",
        prompt: params.prompt.slice(0, 600),
      }),
      signal: params.signal,
    });
    if (!createResp.ok) {
      throw new Error(`Tripo3D API rejected request (${createResp.status}).`);
    }
    const created = (await createResp.json()) as { data?: { task_id?: string } };
    const taskId = created.data?.task_id;
    if (!taskId) throw new Error("Tripo3D returned no task ID.");

    const pollUrl = `https://api.tripo3d.ai/v2/openapi/task/${encodeURIComponent(taskId)}`;
    for (let attempt = 0; attempt < 60; attempt++) {
      if (params.signal?.aborted) throw new Error("Cancelled by user.");
      await new Promise((r) => setTimeout(r, 3000));
      const pollResp = await fetch(pollUrl, {
        headers: { Authorization: `Bearer ${tripoKey}` },
        signal: params.signal,
      });
      if (!pollResp.ok) continue;
      const poll = (await pollResp.json()) as {
        data?: {
          status?: string;
          progress?: number;
          output?: { model?: string; pbr_model?: string };
        };
      };
      const status = poll.data?.status;
      params.onProgress?.(
        Math.min(92, 15 + Math.round((poll.data?.progress || attempt * 2) * 0.75)),
        `Tripo3D generating (${status || "running"})...`
      );
      const modelUrl = poll.data?.output?.pbr_model || poll.data?.output?.model;
      if (status === "success" && modelUrl) {
        params.onProgress?.(95, "Downloading generated GLB asset...");
        const glbBuffer = await downloadSafeRemoteGlb(modelUrl, params.signal);
        recordCreativeUsage({
          category: "3d",
          providerId: "tripo-api",
          isProcedural: false,
          ok: true,
          estimatedCostUsd: 0.12,
        });
        return {
          glbBuffer,
          mimeType: "model/gltf-binary",
          providerUsed: "tripo-api",
          modelUsed: "tripo-v2",
          estimatedCostUsd: 0.12,
          taskId,
        };
      }
      if (status === "failed" || status === "cancelled") {
        throw new Error(`Tripo3D task ${status}.`);
      }
    }
    throw new Error("Tripo3D generation timed out.");
  }

  return null;
}
