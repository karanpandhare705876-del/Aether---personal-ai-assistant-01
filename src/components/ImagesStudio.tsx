import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUpCircle,
  Box,
  Brush,
  Camera,
  Download,
  ImagePlus,
  Layers,
  LayoutTemplate,
  Loader2,
  Maximize2,
  Palette,
  PenTool,
  Plug,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  User,
  Wand2,
  X,
} from "lucide-react";
import { GeneratedImageArtifact } from "../types/aether";
import { getAuthHeaders } from "../utils/apiClient";
import {
  resolveImageProviderForPrompt,
  useSelfEngineMode,
} from "../utils/selfEngineMode";
import type { CreativePendingIntent } from "./ThreeAssetStudio";

interface ImagesStudioProps {
  gallery: GeneratedImageArtifact[];
  onImageCreated: (artifact: GeneratedImageArtifact) => void;
  onOpenIntegrations: () => void;
  onSendTo3D?: (imageDataUrl: string, prompt?: string) => void;
  onDeleteGalleryItem?: (id: string) => void;
  pendingIntent?: CreativePendingIntent | null;
  onIntentConsumed?: () => void;
  initialOpenCreator?: boolean;
  embedded?: boolean;
}

const ASPECT_RATIOS = ["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9"] as const;
const RESOLUTIONS = ["1K", "2K", "4K"] as const;
const QUALITIES = ["standard", "high", "ultra"] as const;

const STYLE_PRESETS = [
  { id: "none", label: "Auto / Natural" },
  { id: "photorealistic", label: "Photorealistic" },
  { id: "anime", label: "Anime" },
  { id: "cinematic", label: "Cinematic" },
  { id: "character", label: "Character" },
  { id: "fantasy", label: "Fantasy" },
  { id: "futuristic", label: "Futuristic" },
  { id: "product", label: "Product Photo" },
  { id: "logo", label: "Logo / Icon" },
  { id: "poster", label: "Poster / Art" },
  { id: "architecture", label: "Architecture" },
  { id: "interior", label: "Interior Design" },
] as const;

interface ImageCategoryCard {
  id: string;
  label: string;
  subtitle: string;
  stylePreset: string;
  aspectRatio: string;
  examplePrompt: string;
  gradient: string;
  accent: string;
  icon: React.FC<{ className?: string }>;
}

const IMAGE_CATEGORIES: ImageCategoryCard[] = [
  {
    id: "realistic",
    label: "Realistic Images",
    subtitle: "DSLR lighting & sharp natural detail",
    stylePreset: "photorealistic",
    aspectRatio: "4:3",
    examplePrompt: "Ultra-realistic golden hour mountain lake reflecting snow peaks, crisp DSLR detail",
    gradient: "from-slate-800 via-slate-900 to-[#0d1829]",
    accent: "text-sky-300",
    icon: Camera,
  },
  {
    id: "anime",
    label: "Anime Images",
    subtitle: "Expressive cel-shaded anime art",
    stylePreset: "anime",
    aspectRatio: "3:4",
    examplePrompt: "Create a realistic anime-style eagle with blue and white lightning",
    gradient: "from-indigo-950 via-slate-900 to-[#0f172a]",
    accent: "text-indigo-300",
    icon: Sparkles,
  },
  {
    id: "cinematic",
    label: "Cinematic Scenes",
    subtitle: "Dramatic film stills & atmosphere",
    stylePreset: "cinematic",
    aspectRatio: "16:9",
    examplePrompt: "Cinematic futuristic Tokyo street in rain with soft neon reflections and mist",
    gradient: "from-sky-950 via-[#0d1321] to-black",
    accent: "text-sky-200",
    icon: Layers,
  },
  {
    id: "portraits",
    label: "Portraits",
    subtitle: "Studio & editorial framing",
    stylePreset: "photorealistic",
    aspectRatio: "3:4",
    examplePrompt: "Editorial studio portrait with soft rim light and clean shallow depth of field",
    gradient: "from-neutral-800 via-neutral-900 to-black",
    accent: "text-neutral-200",
    icon: User,
  },
  {
    id: "characters",
    label: "Character Designs",
    subtitle: "Concept art & clean silhouettes",
    stylePreset: "character",
    aspectRatio: "3:4",
    examplePrompt: "Futuristic armor knight concept art, clean silhouette, dramatic studio lighting",
    gradient: "from-blue-950 via-slate-900 to-black",
    accent: "text-blue-300",
    icon: Wand2,
  },
  {
    id: "wallpapers",
    label: "Wallpapers",
    subtitle: "Wide 16:9 & mobile 9:16 backdrops",
    stylePreset: "futuristic",
    aspectRatio: "16:9",
    examplePrompt: "Minimalist obsidian geometric nebula wallpaper with crisp silver-blue rim light",
    gradient: "from-slate-900 via-blue-950/60 to-black",
    accent: "text-cyan-300",
    icon: LayoutTemplate,
  },
  {
    id: "fantasy",
    label: "Fantasy Images",
    subtitle: "Mythic worlds & digital paintings",
    stylePreset: "fantasy",
    aspectRatio: "16:9",
    examplePrompt: "Floating crystal citadel above misty clouds at twilight, mythic fantasy art",
    gradient: "from-violet-950/80 via-slate-900 to-black",
    accent: "text-violet-300",
    icon: Palette,
  },
  {
    id: "logos",
    label: "Logos & Icons",
    subtitle: "Minimalist geometric brand marks",
    stylePreset: "logo",
    aspectRatio: "1:1",
    examplePrompt: "Minimalist geometric phoenix logo icon, clean white vector silhouette on dark background",
    gradient: "from-zinc-800 via-neutral-900 to-black",
    accent: "text-white",
    icon: PenTool,
  },
  {
    id: "posters",
    label: "Illustrations & Posters",
    subtitle: "Editorial compositions & cover art",
    stylePreset: "poster",
    aspectRatio: "2:3",
    examplePrompt: "Minimalist sci-fi expedition poster featuring glowing horizon ring and bold framing",
    gradient: "from-slate-800 via-indigo-950/70 to-black",
    accent: "text-sky-200",
    icon: Brush,
  },
  {
    id: "product",
    label: "Product & Architecture",
    subtitle: "Studio shots & architectural views",
    stylePreset: "product",
    aspectRatio: "4:3",
    examplePrompt: "Commercial studio product photo of matte black wireless headphones with soft rim light",
    gradient: "from-neutral-900 via-slate-900 to-black",
    accent: "text-neutral-200",
    icon: Box,
  },
];

interface PersistedImageAsset {
  id: string;
  title: string;
  prompt: string;
  format: string;
  mimeType: string;
  fileUrl: string;
  sizeBytes: number;
  aspectRatio?: string;
  resolution?: string;
  providerUsed: string;
  modelUsed: string;
  isProceduralFallback: boolean;
  fallbackReason?: string;
  createdAt: number;
  metadata?: { aspectRatio?: string; resolution?: string; stylePreset?: string };
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

async function convertDataUrlToFormat(
  sourceUrl: string,
  target: "png" | "jpeg" | "webp"
): Promise<Blob> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = "anonymous";
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Could not decode image for format conversion."));
    el.src = sourceUrl;
  });
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth || 1024;
  canvas.height = img.naturalHeight || 1024;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable for export.");
  if (target === "jpeg") {
    ctx.fillStyle = "#0b0f17";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0);
  const mime = target === "jpeg" ? "image/jpeg" : target === "webp" ? "image/webp" : "image/png";
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), mime, target === "png" ? undefined : 0.92)
  );
  if (!blob) throw new Error(`Failed to encode .${target}`);
  return blob;
}

export const ImagesStudio: React.FC<ImagesStudioProps> = ({
  gallery,
  onImageCreated,
  onOpenIntegrations,
  onSendTo3D,
  onDeleteGalleryItem,
  pendingIntent,
  onIntentConsumed,
  initialOpenCreator = false,
  embedded = false,
}) => {
  const [creatorOpen, setCreatorOpen] = useState<boolean>(initialOpenCreator);
  const [optionsOpen, setOptionsOpen] = useState<boolean>(false);
  const [prompt, setPrompt] = useState("");
  const [stylePreset, setStylePreset] = useState<string>("none");
  const [aspectRatio, setAspectRatio] = useState<string>("1:1");
  const [resolution, setResolution] = useState<string>("1K");
  const [quality, setQuality] = useState<string>("high");
  const [variations, setVariations] = useState<number>(1);
  const [transparentBg, setTransparentBg] = useState<boolean>(false);
  const [selfEngineMode] = useSelfEngineMode();
  const [providerPref, setProviderPref] = useState<string>("procedural-image");

  const [sourceImage, setSourceImage] = useState<{
    name: string;
    dataUrl: string;
    base64: string;
    mimeType: string;
  } | null>(null);
  const [extraRefs, setExtraRefs] = useState<
    Array<{ name: string; dataUrl: string; base64: string; mimeType: string }>
  >([]);

  const [maskModalOpen, setMaskModalOpen] = useState(false);
  const [maskDataUrl, setMaskDataUrl] = useState<string | null>(null);
  const [maskBrushSize, setMaskBrushSize] = useState<number>(28);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const paintingRef = useRef<boolean>(false);

  // Persistent Free GPU Server (Kaggle T4 x2) connection — survives GitHub push/ZIP imports
  const [gpuPanelOpen, setGpuPanelOpen] = useState(false);
  const [gpuSaving, setGpuSaving] = useState(false);
  const [gpuActionBusy, setGpuActionBusy] = useState<"test" | "toggle" | null>(null);
  const [gpuStatus, setGpuStatus] = useState<{
    enabled?: boolean;
    comfyReachable: boolean;
    worker3dReachable: boolean;
    ttsReachable: boolean;
    fallbackActive: boolean;
    gpuAvailable?: boolean;
    gpuName?: string;
    modelsAvailable?: string[];
    lastConnectedAt?: number | null;
    errors?: { comfy?: string; worker3d?: string; tts?: string };
    source: string;
    hasAuthToken: boolean;
  } | null>(null);
  const [gpuComfyUrl, setGpuComfyUrl] = useState("");
  const [gpuWorkerUrl, setGpuWorkerUrl] = useState("");
  const [gpuTtsUrl, setGpuTtsUrl] = useState("");
  const [gpuCkpt, setGpuCkpt] = useState("sd_xl_turbo_1.0_fp16.safetensors");
  const [gpuToken, setGpuToken] = useState("");

  const loadGpuConfig = useCallback(async () => {
    try {
      const resp = await fetch("/api/creative/self-hosted/config", { headers: getAuthHeaders() });
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        config?: {
          enabled?: boolean;
          comfyuiUrl: string;
          comfyuiCkpt: string;
          worker3dUrl: string;
          ttsUrl?: string;
          hasAuthToken: boolean;
          lastConnectedAt?: number | null;
          source: string;
        };
        status?: {
          enabled?: boolean;
          comfyReachable: boolean;
          worker3dReachable: boolean;
          ttsReachable: boolean;
          fallbackActive: boolean;
          gpuAvailable?: boolean;
          gpuName?: string;
          modelsAvailable?: string[];
          lastConnectedAt?: number | null;
          errors?: { comfy?: string; worker3d?: string; tts?: string };
        };
      };
      if (data.config) {
        setGpuComfyUrl(data.config.comfyuiUrl || "");
        setGpuWorkerUrl(data.config.worker3dUrl || "");
        setGpuTtsUrl(data.config.ttsUrl || "");
        setGpuCkpt(data.config.comfyuiCkpt || "sd_xl_turbo_1.0_fp16.safetensors");
      }
      if (data.status && data.config) {
        setGpuStatus({
          ...data.status,
          enabled: data.config.enabled !== false,
          lastConnectedAt: data.status.lastConnectedAt ?? data.config.lastConnectedAt ?? null,
          source: data.config.source,
          hasAuthToken: data.config.hasAuthToken,
        });
      }
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    void loadGpuConfig();
  }, [loadGpuConfig]);

  const handleSaveGpuConfig = async () => {
    setGpuSaving(true);
    setError(null);
    try {
      const resp = await fetch("/api/creative/self-hosted/config", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify({
          enabled: true,
          comfyuiUrl: gpuComfyUrl.trim(),
          worker3dUrl: gpuWorkerUrl.trim(),
          ttsUrl: (gpuTtsUrl.trim() || gpuWorkerUrl.trim()),
          comfyuiCkpt: gpuCkpt.trim() || "sd_xl_turbo_1.0_fp16.safetensors",
          ...(gpuToken.trim() ? { authToken: gpuToken.trim() } : {}),
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        config?: { enabled?: boolean; source: string; hasAuthToken: boolean; lastConnectedAt?: number | null };
        status?: {
          comfyReachable: boolean;
          worker3dReachable: boolean;
          ttsReachable: boolean;
          fallbackActive: boolean;
          gpuAvailable?: boolean;
          gpuName?: string;
          modelsAvailable?: string[];
          lastConnectedAt?: number | null;
          errors?: { comfy?: string; worker3d?: string; tts?: string };
        };
      };
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || "Failed to save GPU URLs.");
      }
      setGpuToken("");
      if (data.status && data.config) {
        setGpuStatus({
          ...data.status,
          enabled: data.config.enabled !== false,
          lastConnectedAt: data.status.lastConnectedAt ?? data.config.lastConnectedAt ?? null,
          source: data.config.source,
          hasAuthToken: data.config.hasAuthToken,
        });
        if (data.status.comfyReachable) {
          setProviderPref("self-hosted-comfyui");
          setStatusNotice("Kaggle T4 x2 GPU connected & saved persistently.");
        } else {
          setStatusNotice("URLs saved persistently. Start the Kaggle notebook to go online (local fallback active).");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save GPU settings.");
    } finally {
      setGpuSaving(false);
    }
  };

  const handleGpuAction = async (action: "test" | "disconnect" | "reconnect") => {
    setGpuActionBusy(action === "test" ? "test" : "toggle");
    setError(null);
    try {
      const resp = await fetch(`/api/creative/self-hosted/${action}`, {
        method: "POST",
        headers: getAuthHeaders(),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        config?: { enabled?: boolean; source: string; hasAuthToken: boolean; lastConnectedAt?: number | null };
        status?: {
          comfyReachable: boolean;
          worker3dReachable: boolean;
          ttsReachable: boolean;
          fallbackActive: boolean;
          gpuAvailable?: boolean;
          gpuName?: string;
          modelsAvailable?: string[];
          lastConnectedAt?: number | null;
          errors?: { comfy?: string; worker3d?: string; tts?: string };
        };
      };
      if (!resp.ok || !data.ok) throw new Error(`GPU ${action} failed.`);
      if (data.status && data.config) {
        setGpuStatus({
          ...data.status,
          enabled: data.config.enabled !== false,
          lastConnectedAt: data.status.lastConnectedAt ?? data.config.lastConnectedAt ?? null,
          source: data.config.source,
          hasAuthToken: data.config.hasAuthToken,
        });
        if (action === "disconnect") {
          setStatusNotice("Self-hosted GPU disconnected (URLs kept saved). Local fallback active.");
        } else if (data.status.comfyReachable || data.status.worker3dReachable || data.status.ttsReachable) {
          setStatusNotice("Self-hosted GPU connection verified online.");
        } else {
          setStatusNotice("No GPU endpoint responded yet. Local fallback remains active.");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not ${action} GPU.`);
    } finally {
      setGpuActionBusy(null);
    }
  };

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<GeneratedImageArtifact | null>(null);
  const [lightboxItem, setLightboxItem] = useState<GeneratedImageArtifact | null>(null);
  const [persistedImages, setPersistedImages] = useState<GeneratedImageArtifact[]>([]);
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const extraRefInputRef = useRef<HTMLInputElement | null>(null);
  const creatorSectionRef = useRef<HTMLFormElement | null>(null);
  const lastIntentRef = useRef<string | null>(null);

  const loadPersistedAssets = useCallback(async () => {
    try {
      const resp = await fetch("/api/creative/assets?kind=image", {
        headers: getAuthHeaders(),
      });
      if (!resp.ok) return;
      const data = (await resp.json()) as { assets?: PersistedImageAsset[] };
      const mapped: GeneratedImageArtifact[] = (data.assets ?? []).map((a) => ({
        id: a.id,
        assetId: a.id,
        prompt: a.prompt || a.title,
        dataUrl: a.fileUrl,
        fileUrl: a.fileUrl,
        mimeType: a.mimeType || "image/png",
        aspectRatio: a.aspectRatio || a.metadata?.aspectRatio || "1:1",
        resolution: a.resolution || a.metadata?.resolution,
        stylePreset: a.metadata?.stylePreset,
        providerUsed: a.providerUsed,
        modelUsed: a.modelUsed,
        sizeBytes: a.sizeBytes,
        isProceduralFallback: a.isProceduralFallback,
        fallbackReason: a.fallbackReason,
        createdAt: a.createdAt,
      }));
      setPersistedImages(mapped);
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    void loadPersistedAssets();
  }, [loadPersistedAssets]);

  // Consume image intents routed from AETHER Central Brain
  useEffect(() => {
    if (!pendingIntent || pendingIntent.id === lastIntentRef.current) return;
    if (
      pendingIntent.action !== "generate_image" &&
      pendingIntent.action !== "edit_image"
    ) {
      return;
    }
    lastIntentRef.current = pendingIntent.id;
    onIntentConsumed?.();
    setCreatorOpen(true);
    if (pendingIntent.prompt) setPrompt(pendingIntent.prompt);
    if (pendingIntent.stylePreset) setStylePreset(pendingIntent.stylePreset);
    if (pendingIntent.aspectRatio) setAspectRatio(pendingIntent.aspectRatio);
    setStatusNotice(
      pendingIntent.action === "edit_image"
        ? "Image Edit mode ready — upload a source image or adjust your prompt and apply edit."
        : "Prompt loaded from AETHER — ready to generate."
    );
  }, [onIntentConsumed, pendingIntent]);

  // Merge session gallery + persisted disk images without duplicates
  const myGeneratedImages = useMemo(() => {
    const byId = new Map<string, GeneratedImageArtifact>();
    for (const item of gallery) byId.set(item.assetId || item.id, item);
    for (const item of persistedImages) {
      const key = item.assetId || item.id;
      if (!byId.has(key)) byId.set(key, item);
    }
    return Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt);
  }, [gallery, persistedImages]);

  const openCreatorWithPreset = (cat?: ImageCategoryCard) => {
    setCreatorOpen(true);
    setError(null);
    if (cat) {
      setActiveCategoryId(cat.id);
      setStylePreset(cat.stylePreset);
      setAspectRatio(cat.aspectRatio);
      if (!prompt.trim()) setPrompt(cat.examplePrompt);
    }
    window.setTimeout(() => {
      creatorSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  const normalizeImageFileToPng = async (
    file: File
  ): Promise<{ dataUrl: string; base64: string; mimeType: string }> => {
    const rawUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.readAsDataURL(file);
    });
    if (file.type === "image/png") {
      return { dataUrl: rawUrl, base64: rawUrl.split(",")[1] ?? "", mimeType: "image/png" };
    }
    // Convert WebP / JPEG / GIF / BMP to PNG on client canvas so local & GPU edits never lose the uploaded image
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Image decode failed"));
        el.src = rawUrl;
      });
      const maxDim = 1536;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const w = Math.max(1, Math.round((img.naturalWidth || 512) * scale));
      const h = Math.max(1, Math.round((img.naturalHeight || 512) * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        const pngUrl = canvas.toDataURL("image/png");
        return { dataUrl: pngUrl, base64: pngUrl.split(",")[1] ?? "", mimeType: "image/png" };
      }
    } catch {
      // Server ffmpeg fallback handles non-PNG bytes if browser canvas fails
    }
    return { dataUrl: rawUrl, base64: rawUrl.split(",")[1] ?? "", mimeType: file.type };
  };

  const handleUploadSource = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    const normalized = await normalizeImageFileToPng(file);
    setSourceImage({
      name: file.name,
      dataUrl: normalized.dataUrl,
      base64: normalized.base64,
      mimeType: normalized.mimeType,
    });
    setMaskDataUrl(null);
    setCreatorOpen(true);
    e.target.value = "";
  };

  const handleUploadExtraRef = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    const normalized = await normalizeImageFileToPng(file);
    setExtraRefs((prev) => [
      ...prev.slice(0, 3),
      { name: file.name, ...normalized },
    ]);
    e.target.value = "";
  };

  useEffect(() => {
    if (!maskModalOpen) return;
    const c = maskCanvasRef.current;
    if (!c) return;
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, 512, 512);
  }, [maskModalOpen]);

  const paintMaskAt = (clientX: number, clientY: number) => {
    const c = maskCanvasRef.current;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * c.width;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * c.height;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(x, y, maskBrushSize, 0, Math.PI * 2);
    ctx.fill();
  };

  const saveMask = () => {
    const c = maskCanvasRef.current;
    if (!c) return;
    setMaskDataUrl(c.toDataURL("image/png"));
    setMaskModalOpen(false);
    setStatusNotice("Selective edit mask attached (white = edit region).");
  };

  const runImageRequest = async (opts?: {
    overridePrompt?: string;
    task?: "generate" | "edit" | "mask_edit" | "upscale";
    overrideSource?: { base64: string; mimeType: string };
    explicitApi?: boolean;
  }) => {
    const trimmed = (opts?.overridePrompt ?? prompt).trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setError(null);
    setStatusNotice(null);

    const task =
      opts?.task ??
      (maskDataUrl && sourceImage ? "mask_edit" : sourceImage ? "edit" : "generate");
    const effectiveProvider = resolveImageProviderForPrompt(trimmed, {
      selectedProvider: providerPref,
      explicitApi: opts?.explicitApi,
      mode: selfEngineMode,
    });

    try {
      const resp = await fetch("/api/images/generate", {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          prompt: trimmed,
          aspectRatio,
          resolution,
          quality,
          stylePreset: stylePreset === "none" ? undefined : stylePreset,
          count: task === "upscale" ? 1 : variations,
          background: transparentBg ? "transparent" : "auto",
          preferredProvider: effectiveProvider,
          engine: effectiveProvider === "procedural-image" ? "procedural" : "auto",
          task,
          sourceImageBase64: opts?.overrideSource?.base64 ?? sourceImage?.base64,
          sourceMimeType: opts?.overrideSource?.mimeType ?? sourceImage?.mimeType,
          maskImageBase64:
            task === "mask_edit" && maskDataUrl ? maskDataUrl.split(",")[1] : undefined,
          referenceImages: extraRefs.map((r) => ({ base64: r.base64, mimeType: r.mimeType })),
        }),
      });
      const data = (await resp.json()) as {
        dataUrl?: string;
        mimeType?: string;
        aspectRatio?: string;
        caption?: string;
        providerUsed?: string;
        modelUsed?: string;
        isProceduralFallback?: boolean;
        fallbackReason?: string;
        images?: Array<{
          dataUrl: string;
          mimeType: string;
          sizeBytes?: number;
          assetId?: string;
          fileUrl?: string;
        }>;
        error?: string;
      };
      if (!resp.ok || (!data.dataUrl && (!data.images || data.images.length === 0))) {
        throw new Error(data.error || "Image generation failed.");
      }

      const outputs =
        data.images && data.images.length > 0
          ? data.images
          : [{ dataUrl: data.dataUrl!, mimeType: data.mimeType || "image/png" }];

      let firstArtifact: GeneratedImageArtifact | null = null;
      outputs.forEach((out, idx) => {
        const artifact: GeneratedImageArtifact = {
          id:
            out.assetId ||
            `img-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          assetId: out.assetId,
          fileUrl: out.fileUrl,
          prompt: data.caption || trimmed,
          dataUrl: out.dataUrl,
          mimeType: out.mimeType || "image/png",
          aspectRatio: data.aspectRatio || aspectRatio,
          resolution,
          stylePreset: stylePreset === "none" ? undefined : stylePreset,
          providerUsed: data.providerUsed,
          modelUsed: data.modelUsed,
          sizeBytes: out.sizeBytes,
          isProceduralFallback: data.isProceduralFallback,
          fallbackReason: data.fallbackReason,
          createdAt: Date.now() + idx,
        };
        if (!firstArtifact) firstArtifact = artifact;
        onImageCreated(artifact);
      });

      if (firstArtifact) setLastResult(firstArtifact);
      setStatusNotice(
        data.isProceduralFallback
          ? `Generated ${outputs.length} local procedural preview(s). ${
              data.fallbackReason ||
              "Add GEMINI_API_KEY or OPENAI_API_KEY in Providers for photorealistic AI output."
            }`
          : `Generated ${outputs.length} image(s) via ${data.providerUsed} (${data.modelUsed}).`
      );
      void loadPersistedAssets();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to generate image.");
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadFormat = async (
    item: GeneratedImageArtifact,
    fmt: "png" | "jpeg" | "webp"
  ) => {
    try {
      const blob = await convertDataUrlToFormat(item.dataUrl, fmt);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `aether-image-${item.createdAt}.${fmt}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export conversion failed.");
    }
  };

  const handleDeleteImage = async (item: GeneratedImageArtifact) => {
    if (item.assetId) {
      await fetch(`/api/creative/assets/${encodeURIComponent(item.assetId)}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      }).catch(() => {});
      void loadPersistedAssets();
    }
    onDeleteGalleryItem?.(item.id);
    if (lastResult?.id === item.id) setLastResult(null);
    if (lightboxItem?.id === item.id) setLightboxItem(null);
  };

  const handleReusePrompt = (item: GeneratedImageArtifact) => {
    setPrompt(item.prompt);
    if (item.stylePreset) setStylePreset(item.stylePreset);
    if (item.aspectRatio) setAspectRatio(item.aspectRatio);
    setCreatorOpen(true);
    window.setTimeout(() => {
      creatorSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  const handleEditImage = (item: GeneratedImageArtifact) => {
    const rawB64 = item.dataUrl.includes(",") ? item.dataUrl.split(",")[1] ?? "" : "";
    setSourceImage({
      name: `generated-${item.id}.png`,
      dataUrl: item.dataUrl,
      base64: rawB64,
      mimeType: item.mimeType,
    });
    setPrompt(item.prompt);
    setCreatorOpen(true);
    window.setTimeout(() => {
      creatorSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  return (
    <div
      data-testid="images-studio-view"
      className={
        embedded
          ? "space-y-6"
          : "flex flex-1 flex-col overflow-y-auto bg-black p-4 sm:p-6 text-neutral-100"
      }
    >
      <div className={embedded ? "space-y-6" : "mx-auto w-full max-w-6xl space-y-7"}>
        {/* Top Clean Header + Prominent Create Images Button */}
        {!embedded && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-semibold text-white">
                Images
              </h1>
            </div>
            <button
              type="button"
              data-testid="open-create-images-btn"
              onClick={() => {
                if (creatorOpen) {
                  setCreatorOpen(false);
                } else {
                  openCreatorWithPreset();
                }
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-black hover:bg-neutral-200 active:scale-[0.98] transition-all cursor-pointer shadow-[0_6px_22px_rgba(255,255,255,0.12)]"
            >
              <Wand2 className="h-4 w-4" />
              <span>{creatorOpen ? "Hide Creator" : "Create Images"}</span>
            </button>
          </div>
        )}

        {/* Dedicated Image Creation Interface */}
        {(creatorOpen || embedded) && (
          <form
            ref={creatorSectionRef}
            onSubmit={(e) => {
              e.preventDefault();
              void runImageRequest();
            }}
            data-testid="image-creator-panel"
            className="rounded-2xl border border-white/15 bg-[#0b0e14] p-4 sm:p-5 space-y-4 shadow-[0_14px_40px_rgba(0,0,0,0.65)]"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/15 text-sky-300">
                  <Wand2 className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-white">Create or Edit Image</h2>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setGpuPanelOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black px-2.5 py-1 text-[11px] text-neutral-200 hover:border-sky-400/60 cursor-pointer"
                >
                  <Plug className={`h-3 w-3 ${gpuStatus?.comfyReachable || gpuStatus?.worker3dReachable ? "text-emerald-400" : "text-neutral-400"}`} />
                  <span>
                    {gpuStatus?.comfyReachable || gpuStatus?.worker3dReachable
                      ? "GPU Online"
                      : "Free GPU"}
                  </span>
                </button>
                {!embedded && (
                  <button
                    type="button"
                    onClick={() => setCreatorOpen(false)}
                    aria-label="Close image creator"
                    className="rounded-lg p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {gpuPanelOpen && (
              <div className="rounded-xl border border-white/12 bg-black p-3 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-white">Kaggle T4 x2 Persistent Connector</span>
                  <span className="text-neutral-400">
                    {gpuStatus?.enabled === false
                      ? "Disconnected"
                      : `Vault (${gpuStatus?.source || "unconfigured"})`}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="url"
                    value={gpuComfyUrl}
                    onChange={(e) => setGpuComfyUrl(e.target.value)}
                    placeholder="ComfyUI URL (https://xxx.trycloudflare.com)"
                    className="rounded-lg border border-white/15 bg-[#0b0e14] px-2.5 py-1.5 text-[11px] text-white placeholder:text-neutral-500"
                  />
                  <input
                    type="url"
                    value={gpuWorkerUrl}
                    onChange={(e) => setGpuWorkerUrl(e.target.value)}
                    placeholder="3D Worker URL (https://yyy.trycloudflare.com)"
                    className="rounded-lg border border-white/15 bg-[#0b0e14] px-2.5 py-1.5 text-[11px] text-white placeholder:text-neutral-500"
                  />
                  <input
                    type="url"
                    value={gpuTtsUrl}
                    onChange={(e) => setGpuTtsUrl(e.target.value)}
                    placeholder="TTS URL (optional, defaults to 3D Worker)"
                    className="rounded-lg border border-white/15 bg-[#0b0e14] px-2.5 py-1.5 text-[11px] text-white placeholder:text-neutral-500"
                  />
                  <input
                    type="text"
                    value={gpuCkpt}
                    onChange={(e) => setGpuCkpt(e.target.value)}
                    placeholder="Checkpoint (sd_xl_turbo_1.0_fp16.safetensors)"
                    className="rounded-lg border border-white/15 bg-[#0b0e14] px-2.5 py-1.5 text-[11px] text-white placeholder:text-neutral-500"
                  />
                  <input
                    type="password"
                    value={gpuToken}
                    onChange={(e) => setGpuToken(e.target.value)}
                    placeholder={gpuStatus?.hasAuthToken ? "Auth token saved (enter to replace)" : "Optional Bearer token (server-side only)"}
                    className="sm:col-span-2 rounded-lg border border-white/15 bg-[#0b0e14] px-2.5 py-1.5 text-[11px] text-white placeholder:text-neutral-500"
                  />
                </div>
                <div className="space-y-1 text-[11px] text-neutral-400">
                  <div>
                    Images: {gpuStatus?.comfyReachable ? "Online" : "Fallback"} · 3D: {gpuStatus?.worker3dReachable ? "Online" : "Fallback"} · Voice: {gpuStatus?.ttsReachable ? "Online" : "Fallback"}
                    {gpuStatus?.gpuAvailable ? ` · GPU: ${gpuStatus.gpuName || "CUDA Ready"}` : ""}
                  </div>
                  {(gpuStatus?.modelsAvailable?.length || 0) > 0 && (
                    <div className="text-neutral-300">
                      Models: {gpuStatus?.modelsAvailable?.join(", ")}
                    </div>
                  )}
                  {gpuStatus?.lastConnectedAt && (
                    <div>
                      Last connected: {new Date(gpuStatus.lastConnectedAt).toLocaleString()}
                    </div>
                  )}
                  {(gpuStatus?.errors?.comfy || gpuStatus?.errors?.worker3d || gpuStatus?.errors?.tts) && (
                    <div className="text-amber-300/90">
                      {[
                        gpuStatus?.errors?.comfy ? `Images: ${gpuStatus.errors.comfy}` : "",
                        gpuStatus?.errors?.worker3d ? `3D: ${gpuStatus.errors.worker3d}` : "",
                        gpuStatus?.errors?.tts ? `Voice: ${gpuStatus.errors.tts}` : "",
                      ].filter(Boolean).join(" · ")}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={gpuActionBusy !== null}
                    onClick={() => void handleGpuAction("test")}
                    className="rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] text-neutral-200 hover:border-sky-400/60 disabled:opacity-50 cursor-pointer"
                  >
                    {gpuActionBusy === "test" ? "Testing..." : "Test Connection"}
                  </button>
                  <button
                    type="button"
                    disabled={gpuActionBusy !== null}
                    onClick={() =>
                      void handleGpuAction(gpuStatus?.enabled === false ? "reconnect" : "disconnect")
                    }
                    className="rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] text-neutral-200 hover:border-amber-400/60 disabled:opacity-50 cursor-pointer"
                  >
                    {gpuStatus?.enabled === false ? "Reconnect" : "Disconnect"}
                  </button>
                  <button
                    type="button"
                    disabled={gpuSaving}
                    onClick={() => void handleSaveGpuConfig()}
                    className="rounded-lg bg-sky-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
                  >
                    {gpuSaving ? "Connecting..." : "Save & Connect"}
                  </button>
                </div>
              </div>
            )}

            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                sourceImage
                  ? "Describe the edit (e.g., 'Replace background with neon Tokyo rain, cinematic lighting')..."
                  : "Example: Create a realistic anime-style eagle with blue and white lightning..."
              }
              aria-label="Image generation prompt"
              className="w-full resize-none rounded-xl border border-white/12 bg-black px-4 py-3 text-sm text-white placeholder:text-neutral-500 focus:border-sky-400/60 focus:outline-none"
            />

            {/* Style presets moved into collapsible Options below */}

            {sourceImage && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/12 bg-black p-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={sourceImage.dataUrl}
                    alt={sourceImage.name}
                    className="h-12 w-12 rounded-lg object-cover border border-white/15"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white truncate">
                      Source: {sourceImage.name}
                    </div>
                    <div className="text-[11px] text-neutral-400">
                      {maskDataUrl ? "Selective mask attached" : "Image-to-image edit active"}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMaskModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] text-white hover:border-sky-400/60 cursor-pointer"
                  >
                    <Brush className="h-3.5 w-3.5 text-sky-300" />
                    <span>{maskDataUrl ? "Redraw Mask" : "Paint Mask"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void runImageRequest({
                        task: "upscale",
                        overridePrompt:
                          prompt.trim() || "Upscale and enhance sharpness and detail",
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] text-white hover:border-emerald-400/60 cursor-pointer"
                  >
                    <ArrowUpCircle className="h-3.5 w-3.5 text-emerald-300" />
                    <span>Upscale</span>
                  </button>
                  {onSendTo3D && (
                    <button
                      type="button"
                      onClick={() => onSendTo3D(sourceImage.dataUrl, prompt)}
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 px-2.5 py-1.5 text-[11px] text-sky-200 hover:bg-sky-500/20 cursor-pointer"
                    >
                      <Box className="h-3.5 w-3.5" />
                      <span>To 3D</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSourceImage(null);
                      setMaskDataUrl(null);
                    }}
                    aria-label="Remove reference image"
                    className="rounded-lg p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

            {extraRefs.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {extraRefs.map((ref, idx) => (
                  <div
                    key={`${ref.name}-${idx}`}
                    className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-black px-2 py-1 text-[11px] text-neutral-200"
                  >
                    <img
                      src={ref.dataUrl}
                      alt={ref.name}
                      className="h-6 w-6 rounded object-cover"
                    />
                    <span className="max-w-[100px] truncate">{ref.name}</span>
                    <button
                      type="button"
                      onClick={() => setExtraRefs((p) => p.filter((_, i) => i !== idx))}
                      className="text-neutral-400 hover:text-white cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUploadSource}
                  className="hidden"
                />
                <input
                  ref={extraRefInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUploadExtraRef}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black px-3 py-2 font-medium text-white hover:border-white/35 cursor-pointer"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-sky-300" />
                  <span>{sourceImage ? "Change Source" : "Edit Image"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOptionsOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    optionsOpen
                      ? "border-white/45 bg-white/10 text-white"
                      : "border-white/15 bg-black text-neutral-300 hover:border-white/35 hover:text-white"
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>Options</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selfEngineMode !== "local-only" && (
                  <button
                    type="button"
                    disabled={!prompt.trim() || loading}
                    onClick={() => void runImageRequest({ explicitApi: true })}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-black px-3 py-2 text-xs font-medium text-white hover:border-sky-400 disabled:opacity-45 cursor-pointer"
                  >
                    <Plug className="h-3.5 w-3.5 text-sky-300" />
                    <span>Use API</span>
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!prompt.trim() || loading}
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-black hover:bg-neutral-200 disabled:opacity-45 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Generating...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>{sourceImage ? "Apply Edit" : "Generate Image"}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {optionsOpen && (
              <div className="space-y-3 rounded-xl border border-white/10 bg-black/70 p-3">
                <div className="flex flex-wrap gap-1.5">
                  {STYLE_PRESETS.map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => setStylePreset(sp.id)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                        stylePreset === sp.id
                          ? "border-white/50 bg-white text-black"
                          : "border-white/10 bg-[#14171f] text-neutral-300 hover:border-white/25 hover:text-white"
                      }`}
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => extraRefInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black px-2.5 py-1.5 text-neutral-200 hover:border-white/35 cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5 text-sky-300" />
                    <span>+Ref ({extraRefs.length}/4)</span>
                  </button>
                  <select
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value)}
                    aria-label="Image aspect ratio"
                    className="rounded-lg border border-white/15 bg-black px-2.5 py-1.5 text-white cursor-pointer"
                  >
                    {ASPECT_RATIOS.map((ar) => (
                      <option key={ar} value={ar}>
                        {ar}
                      </option>
                    ))}
                  </select>
                  <select
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value)}
                    aria-label="Image resolution"
                    className="rounded-lg border border-white/15 bg-black px-2.5 py-1.5 text-white cursor-pointer"
                  >
                    {RESOLUTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <select
                    value={quality}
                    onChange={(e) => setQuality(e.target.value)}
                    aria-label="Image quality"
                    className="rounded-lg border border-white/15 bg-black px-2.5 py-1.5 text-white cursor-pointer"
                  >
                    {QUALITIES.map((q) => (
                      <option key={q} value={q}>
                        {q}
                      </option>
                    ))}
                  </select>
                  <select
                    value={variations}
                    onChange={(e) => setVariations(Number(e.target.value))}
                    aria-label="Number of variations"
                    className="rounded-lg border border-white/15 bg-black px-2.5 py-1.5 text-white cursor-pointer"
                  >
                    {[1, 2, 3, 4].map((n) => (
                      <option key={n} value={n}>
                        {n}x
                      </option>
                    ))}
                  </select>
                  <select
                    value={providerPref}
                    onChange={(e) => setProviderPref(e.target.value)}
                    aria-label="Image provider"
                    className="rounded-lg border border-white/15 bg-black px-2.5 py-1.5 text-white cursor-pointer"
                  >
                    <option value="procedural-image">Local Procedural</option>
                    <option value="self-hosted-comfyui">Self-Hosted ComfyUI (0 API Key)</option>
                    <option value="auto">Auto Provider</option>
                    <option value="gemini-3.1-flash-lite-image">Gemini 3.1 Flash Lite</option>
                    <option value="gemini-nano-banana-3">Nano Banana 3 (v1beta)</option>
                    <option value="openai-images">OpenAI DALL·E 3</option>
                  </select>
                  {providerPref !== "procedural-image" && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-neutral-300 cursor-pointer px-1">
                      <input
                        type="checkbox"
                        checked={transparentBg}
                        onChange={(e) => setTransparentBg(e.target.checked)}
                        className="accent-sky-400"
                      />
                      <span>Transparent BG</span>
                    </label>
                  )}
                </div>
              </div>
            )}

            {statusNotice && (
              <div className="rounded-xl border border-sky-500/30 bg-sky-950/30 px-3.5 py-2.5 text-xs text-sky-200">
                {statusNotice}
              </div>
            )}

            {error && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
                <div className="flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 text-rose-400 mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={onOpenIntegrations}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500 hover:text-white cursor-pointer"
                >
                  <Plug className="h-3.5 w-3.5" />
                  <span>Check Providers</span>
                </button>
              </div>
            )}

            {lastResult && (
              <div className="rounded-xl border border-white/15 bg-black p-3 flex flex-col sm:flex-row items-center gap-4">
                <img
                  src={lastResult.dataUrl}
                  alt={lastResult.prompt}
                  onClick={() => setLightboxItem(lastResult)}
                  className="h-32 w-32 sm:h-36 sm:w-36 rounded-lg object-contain bg-[#09090b] cursor-pointer shrink-0"
                />
                <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
                  <div className="text-xs font-semibold text-white">Latest Result</div>
                  <p className="text-xs text-neutral-300 line-clamp-2">{lastResult.prompt}</p>
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
                    <button
                      type="button"
                      onClick={() => void runImageRequest({ overridePrompt: lastResult.prompt })}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] text-white hover:border-white/40 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Regenerate</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadFormat(lastResult, "png")}
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                    >
                      <Download className="h-3 w-3" />
                      <span>Save PNG</span>
                    </button>
                    {onSendTo3D && (
                      <button
                        type="button"
                        onClick={() => onSendTo3D(lastResult.dataUrl, lastResult.prompt)}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 px-2.5 py-1.5 text-[11px] text-sky-200 hover:bg-sky-500/20 cursor-pointer"
                      >
                        <Box className="h-3 w-3" />
                        <span>Turn into 3D</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </form>
        )}

        {/* A. Top Section — AI Image Creation Gallery */}
        {!embedded && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm sm:text-base font-semibold text-white">
                AI Image Creation Gallery
              </h2>
              <span className="text-[11px] text-neutral-400">
                Tap a style to start creating
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {IMAGE_CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                const selected = activeCategoryId === cat.id && creatorOpen;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => openCreatorWithPreset(cat)}
                    className={`group relative overflow-hidden rounded-2xl border p-3.5 text-left transition-all cursor-pointer bg-gradient-to-br ${cat.gradient} ${
                      selected
                        ? "border-white/55 shadow-[0_6px_24px_rgba(56,189,248,0.16)]"
                        : "border-white/10 hover:border-white/30"
                    }`}
                  >
                    <div className="relative z-10 flex flex-col justify-between min-h-[104px]">
                      <div className="flex items-center justify-between">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-black/40">
                          <Icon className={`h-4.5 w-4.5 ${cat.accent}`} />
                        </span>
                        <span className="rounded-md border border-white/10 bg-black/40 px-1.5 py-0.5 text-[10px] font-mono text-neutral-300">
                          {cat.aspectRatio}
                        </span>
                      </div>
                      <div className="mt-3">
                        <div className="text-xs sm:text-[13px] font-semibold text-white leading-snug">
                          {cat.label}
                        </div>
                        <p className="mt-0.5 text-[11px] text-neutral-400 line-clamp-1">
                          {cat.subtitle}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* B. Scroll Down — Generated Images */}
        <section className="space-y-3" data-testid="my-generated-images-section">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm sm:text-base font-semibold text-white">
              Generated Images ({myGeneratedImages.length})
            </h2>
            {!embedded && !creatorOpen && myGeneratedImages.length > 0 && (
              <button
                type="button"
                onClick={() => openCreatorWithPreset()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>New Image</span>
              </button>
            )}
          </div>

          {myGeneratedImages.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#0b0e14] p-10 text-center space-y-3">
              <p className="text-sm text-neutral-300">No generated images yet.</p>
              {!creatorOpen && (
                <button
                  type="button"
                  onClick={() => openCreatorWithPreset()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  <span>Create Images</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {myGeneratedImages.map((item) => (
                <div
                  key={item.assetId || item.id}
                  className="overflow-hidden rounded-2xl border border-white/10 bg-[#0b0e14] flex flex-col"
                >
                  <div
                    className="relative aspect-[4/3] bg-black p-2 overflow-hidden cursor-pointer group"
                    onClick={() => setLightboxItem(item)}
                  >
                    <img
                      src={item.dataUrl}
                      alt={item.prompt}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-contain rounded-lg"
                    />
                    <button
                      type="button"
                      aria-label="Open full preview"
                      className="absolute top-2.5 right-2.5 rounded-lg bg-black/80 p-1.5 text-white opacity-90 sm:opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                    {item.providerUsed && (
                      <span
                        className={`absolute bottom-2.5 left-2.5 rounded-md px-2 py-0.5 text-[10px] font-mono ${
                          item.isProceduralFallback
                            ? "bg-amber-950/90 text-amber-200 border border-amber-700/40"
                            : "bg-emerald-950/90 text-emerald-200 border border-emerald-700/40"
                        }`}
                      >
                        {item.isProceduralFallback ? "Local Procedural" : item.providerUsed}
                      </span>
                    )}
                  </div>

                  <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-white line-clamp-2">
                        {item.prompt}
                      </p>
                      <div className="text-[10px] font-mono text-neutral-400">
                        {formatDate(item.createdAt)} · {item.aspectRatio}
                        {item.resolution ? ` · ${item.resolution}` : ""}
                        {item.sizeBytes ? ` · ${formatBytes(item.sizeBytes)}` : ""}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-white/8">
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setLightboxItem(item)}
                          className="rounded-lg border border-white/15 px-2 py-1 text-[11px] text-white hover:bg-white/10 cursor-pointer"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReusePrompt(item)}
                          className="rounded-lg border border-white/15 px-2 py-1 text-[11px] text-neutral-200 hover:bg-white/10 cursor-pointer"
                        >
                          Reuse
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditImage(item)}
                          className="rounded-lg border border-white/15 px-2 py-1 text-[11px] text-neutral-200 hover:bg-white/10 cursor-pointer"
                        >
                          Edit
                        </button>
                        {onSendTo3D && (
                          <button
                            type="button"
                            onClick={() => onSendTo3D(item.dataUrl, item.prompt)}
                            className="rounded-lg border border-sky-500/35 px-2 py-1 text-[11px] text-sky-200 hover:bg-sky-500/20 cursor-pointer"
                          >
                            3D
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleDownloadFormat(item, "png")}
                          title="Download PNG"
                          className="inline-flex items-center gap-0.5 rounded-lg bg-white/10 px-2 py-1 text-[10px] font-mono text-white hover:bg-white hover:text-black cursor-pointer"
                        >
                          <Download className="h-3 w-3" />
                          <span>PNG</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteImage(item)}
                          aria-label="Delete image"
                          className="rounded-lg border border-white/10 p-1 text-neutral-400 hover:border-rose-500/40 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Mask Painter Modal */}
      {maskModalOpen && sourceImage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#0b0e14] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-white">Paint Selective Edit Mask</div>
              <button
                type="button"
                onClick={() => setMaskModalOpen(false)}
                className="rounded-lg p-1 text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-neutral-400">
              Paint over the area you want changed (white = edit, dark = keep original).
            </p>
            <div className="relative mx-auto w-full max-w-[380px] aspect-square overflow-hidden rounded-xl border border-white/15 bg-black">
              <img
                src={sourceImage.dataUrl}
                alt="Mask base"
                className="absolute inset-0 h-full w-full object-contain opacity-65 pointer-events-none"
              />
              <canvas
                ref={maskCanvasRef}
                onPointerDown={(e) => {
                  paintingRef.current = true;
                  paintMaskAt(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (paintingRef.current) paintMaskAt(e.clientX, e.clientY);
                }}
                onPointerUp={() => {
                  paintingRef.current = false;
                }}
                onPointerLeave={() => {
                  paintingRef.current = false;
                }}
                className="relative h-full w-full opacity-55 touch-none cursor-crosshair"
              />
            </div>
            <div className="flex items-center justify-between gap-3 text-xs">
              <label className="flex items-center gap-2 text-neutral-300">
                <span>Brush</span>
                <input
                  type="range"
                  min="10"
                  max="64"
                  value={maskBrushSize}
                  onChange={(e) => setMaskBrushSize(Number(e.target.value))}
                  className="accent-sky-400"
                />
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const ctx = maskCanvasRef.current?.getContext("2d");
                    if (ctx) {
                      ctx.fillStyle = "#000000";
                      ctx.fillRect(0, 0, 512, 512);
                    }
                  }}
                  className="rounded-lg border border-white/15 px-3 py-1.5 text-neutral-200 cursor-pointer"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={saveMask}
                  className="rounded-lg bg-white px-3 py-1.5 font-semibold text-black cursor-pointer"
                >
                  Apply Mask
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full-Resolution Lightbox Modal */}
      {lightboxItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/92 p-4"
          onClick={() => setLightboxItem(null)}
        >
          <div
            className="max-h-[90vh] max-w-4xl w-full rounded-2xl border border-white/15 bg-[#0b0e14] p-4 space-y-3 overflow-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs sm:text-sm text-white truncate">{lightboxItem.prompt}</p>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                className="rounded-lg p-1 text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={lightboxItem.dataUrl}
              alt={lightboxItem.prompt}
              className="mx-auto max-h-[65vh] rounded-xl object-contain bg-black"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono text-neutral-400">
                {lightboxItem.providerUsed || "image"} · {lightboxItem.aspectRatio}{" "}
                {lightboxItem.resolution || ""} · {formatDate(lightboxItem.createdAt)}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {(["png", "jpeg", "webp"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => void handleDownloadFormat(lightboxItem, fmt)}
                    className="rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] font-mono uppercase text-white hover:bg-white/10 cursor-pointer"
                  >
                    .{fmt === "jpeg" ? "jpg" : fmt}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    handleReusePrompt(lightboxItem);
                    setLightboxItem(null);
                  }}
                  className="rounded-lg border border-white/15 px-3 py-1.5 text-white hover:bg-white/10 cursor-pointer"
                >
                  Reuse Prompt
                </button>
                {onSendTo3D && (
                  <button
                    type="button"
                    onClick={() => {
                      onSendTo3D(lightboxItem.dataUrl, lightboxItem.prompt);
                      setLightboxItem(null);
                    }}
                    className="rounded-lg bg-white px-3 py-1.5 font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                  >
                    Turn into 3D
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
