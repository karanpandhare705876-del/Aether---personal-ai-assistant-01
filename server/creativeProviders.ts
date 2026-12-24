import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import { getAiClient, getGeminiApiKey } from "./gemini.ts";
import { getDecryptedSecret, getIntegrationRecord, isPrivateOrLoopbackHost } from "./integrationsVault.ts";
import { isOfflinePolicyActive } from "./modelRouter.ts";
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
  | "3d-animation";

export type CreativeProviderId =
  | "gemini-nano-banana-3"
  | "gemini-3.1-flash-lite-image"
  | "openai-images"
  | "procedural-image"
  | "meshy-api"
  | "tripo-api"
  | "procedural-3d";

export interface CreativeProviderStatus {
  id: CreativeProviderId;
  name: string;
  category: "image" | "3d";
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
  providerUsed: "meshy-api" | "tripo-api";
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

export function listCreativeProviders(): CreativeProviderStatus[] {
  const offline = isOfflinePolicyActive();
  const hasGemini = Boolean(getGeminiApiKey()) && !offline;
  const hasOpenAi = hasActiveOpenAi() && !offline;
  const hasMeshy = Boolean(getMeshyApiKey()) && !offline;
  const hasTripo = Boolean(getTripoApiKey()) && !offline;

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
      });
      outs.push({
        dataUrl: proc.dataUrl,
        mimeType: proc.mimeType,
        aspectRatio: proc.aspectRatio,
        resolution: `${proc.width}x${proc.height}`,
        caption: req.prompt.trim(),
        providerUsed: "procedural-image",
        modelUsed: `aether-procedural-image-v2 (${proc.styleUsed})`,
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
