import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import {
  ImagePlus,
  Download,
  Loader2,
  Wand2,
  X,
  AlertCircle,
  Plug,
  Sparkles,
  FolderCode,
  Box,
  Cpu,
  Brush,
  Maximize2,
  Trash2,
  RefreshCw,
  ArrowUpCircle,
  Layers,
} from "lucide-react";
import { GeneratedImageArtifact } from "../types/aether";
import { getAuthHeaders } from "../utils/apiClient";
import {
  resolveImageProviderForPrompt,
  useSelfEngineMode,
} from "../utils/selfEngineMode";
import type { CreativePendingIntent } from "./ThreeAssetStudio";

const ThreeAssetStudio = lazy(() =>
  import("./ThreeAssetStudio").then((m) => ({ default: m.ThreeAssetStudio }))
);

interface ImagesStudioProps {
  gallery: GeneratedImageArtifact[];
  onImageCreated: (artifact: GeneratedImageArtifact) => void;
  onOpenIntegrations: () => void;
  onOpenInIde?: (projectId: string) => void;
  pendingIntent?: CreativePendingIntent | null;
  onIntentConsumed?: () => void;
}

const ASPECT_RATIOS = ["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9"] as const;
const RESOLUTIONS = ["1K", "2K", "4K"] as const;
const QUALITIES = ["standard", "high", "ultra"] as const;
const STYLE_PRESETS = [
  { id: "none", label: "Auto / Natural" },
  { id: "photorealistic", label: "Photorealistic" },
  { id: "cinematic", label: "Cinematic" },
  { id: "anime", label: "Anime" },
  { id: "character", label: "Character" },
  { id: "fantasy", label: "Fantasy" },
  { id: "futuristic", label: "Futuristic" },
  { id: "product", label: "Product Photo" },
  { id: "logo", label: "Logo / Icon" },
  { id: "poster", label: "Poster / Art" },
  { id: "architecture", label: "Architecture" },
  { id: "interior", label: "Interior Design" },
] as const;

type CreationAssetKind = "website" | "webapp" | "game" | "threejs-scene" | "logo-svg" | "story-world";

interface ProviderStatusItem {
  id: string;
  name: string;
  category: "image" | "3d";
  mode: "cloud-ai" | "procedural-local";
  available: boolean;
  configuredReason: string;
  supportedTasks: string[];
  estimatedCostUsdPerCall: number;
}

interface CreativeUsageSummary {
  totalJobs: number;
  imageJobs: number;
  threeDJobs: number;
  cloudJobs: number;
  proceduralJobs: number;
  failedJobs: number;
  estimatedTotalCostUsd: number;
  updatedAt: number;
}

interface CreativeJobSummary {
  id: string;
  kind: string;
  status: string;
  progress: number;
  stage: string;
  providerUsed?: string;
  modelUsed?: string;
  error?: string;
  createdAt: number;
  updatedAt: number;
}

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
  onOpenInIde,
  pendingIntent,
  onIntentConsumed,
}) => {
  const [studioMode, setStudioMode] = useState<"images" | "3d" | "creation" | "providers">("images");
  const [prompt, setPrompt] = useState("");
  const [stylePreset, setStylePreset] = useState<string>("none");
  const [aspectRatio, setAspectRatio] = useState<string>("1:1");
  const [resolution, setResolution] = useState<string>("1K");
  const [quality, setQuality] = useState<string>("high");
  const [variations, setVariations] = useState<number>(1);
  const [transparentBg, setTransparentBg] = useState<boolean>(false);
  const [selfEngineMode, setSelfEngineMode] = useSelfEngineMode();
  const [providerPref, setProviderPref] = useState<string>("procedural-image");

  const [sourceImage, setSourceImage] = useState<{
    name: string;
    dataUrl: string;
    base64: string;
    mimeType: string;
  } | null>(null);
  const [extraRefs, setExtraRefs] = useState<Array<{ name: string; dataUrl: string; base64: string; mimeType: string }>>([]);

  // Mask painter state
  const [maskModalOpen, setMaskModalOpen] = useState(false);
  const [maskDataUrl, setMaskDataUrl] = useState<string | null>(null);
  const [maskBrushSize, setMaskBrushSize] = useState<number>(28);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const paintingRef = useRef<boolean>(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Lightbox & 3D bridge
  const [lightboxItem, setLightboxItem] = useState<GeneratedImageArtifact | null>(null);
  const [imageFor3D, setImageFor3D] = useState<string | null>(null);

  // Server-persisted history, providers, usage & jobs
  const [persistedImages, setPersistedImages] = useState<GeneratedImageArtifact[]>([]);
  const [providers, setProviders] = useState<ProviderStatusItem[]>([]);
  const [usage, setUsage] = useState<CreativeUsageSummary | null>(null);
  const [jobs, setJobs] = useState<CreativeJobSummary[]>([]);

  // Existing Creation Studio state (preserved)
  const [creationKind, setCreationKind] = useState<CreationAssetKind>("game");
  const [creationTitle, setCreationTitle] = useState("Nebula Pulse Arena");
  const [creationPrompt, setCreationPrompt] = useState("");
  const [creationBusy, setCreationBusy] = useState(false);
  const [createdAsset, setCreatedAsset] = useState<{
    projectId: string;
    kind: string;
    title: string;
    files: string[];
    svgMarkup?: string;
    note?: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const extraRefInputRef = useRef<HTMLInputElement | null>(null);
  const lastIntentRef = useRef<string | null>(null);

  const loadPersistedAssets = useCallback(async () => {
    try {
      const resp = await fetch("/api/creative/assets?kind=image", { headers: getAuthHeaders() });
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

  const loadProvidersAndJobs = useCallback(async () => {
    try {
      const [pr, jr] = await Promise.all([
        fetch("/api/creative/providers", { headers: getAuthHeaders() }),
        fetch("/api/creative/jobs", { headers: getAuthHeaders() }),
      ]);
      if (pr.ok) {
        const pd = (await pr.json()) as { providers?: ProviderStatusItem[]; usage?: CreativeUsageSummary };
        setProviders(pd.providers ?? []);
        setUsage(pd.usage ?? null);
      }
      if (jr.ok) {
        const jd = (await jr.json()) as { jobs?: CreativeJobSummary[] };
        setJobs(jd.jobs ?? []);
      }
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    void loadPersistedAssets();
    void loadProvidersAndJobs();
  }, [loadPersistedAssets, loadProvidersAndJobs]);

  // Apply chat / AERIS creative intent routing
  useEffect(() => {
    if (!pendingIntent || pendingIntent.id === lastIntentRef.current) return;
    if (
      pendingIntent.action === "generate_3d_text" ||
      pendingIntent.action === "generate_3d_image" ||
      pendingIntent.action === "modify_3d_material" ||
      pendingIntent.action === "export_3d"
    ) {
      setStudioMode("3d");
      if (pendingIntent.sourceImageDataUrl) setImageFor3D(pendingIntent.sourceImageDataUrl);
      // Let ThreeAssetStudio consume the intent
      return;
    }
    lastIntentRef.current = pendingIntent.id;
    onIntentConsumed?.();
    setStudioMode("images");
    if (pendingIntent.prompt) setPrompt(pendingIntent.prompt);
    if (pendingIntent.stylePreset) setStylePreset(pendingIntent.stylePreset);
    if (pendingIntent.aspectRatio) setAspectRatio(pendingIntent.aspectRatio);
    setStatusNotice(
      pendingIntent.action === "edit_image"
        ? "Image Edit mode ready — upload a reference image or click Apply Edit."
        : "Prompt loaded from AETHER Brain — ready to generate."
    );
  }, [onIntentConsumed, pendingIntent]);

  // Merge in-memory gallery + server persisted assets without duplicates
  const combinedGallery = React.useMemo(() => {
    const byId = new Map<string, GeneratedImageArtifact>();
    for (const item of gallery) byId.set(item.assetId || item.id, item);
    for (const item of persistedImages) {
      if (!byId.has(item.assetId || item.id)) byId.set(item.assetId || item.id, item);
    }
    return Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt);
  }, [gallery, persistedImages]);

  const handleUploadSource = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.readAsDataURL(file);
    });
    setSourceImage({
      name: file.name,
      dataUrl,
      base64: dataUrl.split(",")[1] ?? "",
      mimeType: file.type,
    });
    setMaskDataUrl(null);
    e.target.value = "";
  };

  const handleUploadExtraRef = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.readAsDataURL(file);
    });
    setExtraRefs((prev) => [
      ...prev.slice(0, 3),
      { name: file.name, dataUrl, base64: dataUrl.split(",")[1] ?? "", mimeType: file.type },
    ]);
    e.target.value = "";
  };

  // Mask painter initialization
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
          maskImageBase64: task === "mask_edit" && maskDataUrl ? maskDataUrl.split(",")[1] : undefined,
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

      outputs.forEach((out, idx) => {
        const artifact: GeneratedImageArtifact = {
          id: out.assetId || `img-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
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
        onImageCreated(artifact);
      });

      setStatusNotice(
        data.isProceduralFallback
          ? `Generated ${outputs.length} local procedural preview(s). ${data.fallbackReason || "Configure GEMINI_API_KEY or OPENAI_API_KEY for photorealistic AI output."}`
          : `Generated ${outputs.length} image(s) via ${data.providerUsed} (${data.modelUsed}).`
      );
      void loadPersistedAssets();
      void loadProvidersAndJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to generate image.");
    } finally {
      setLoading(false);
    }
  };

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    void runImageRequest();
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

  const handleDeletePersisted = async (item: GeneratedImageArtifact) => {
    if (!item.assetId) return;
    await fetch(`/api/creative/assets/${encodeURIComponent(item.assetId)}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    }).catch(() => {});
    void loadPersistedAssets();
  };

  const handleCancelJob = async (id: string) => {
    await fetch(`/api/creative/jobs/${encodeURIComponent(id)}/cancel`, {
      method: "POST",
      headers: getAuthHeaders(),
    }).catch(() => {});
    void loadProvidersAndJobs();
  };

  const handleCreationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creationTitle.trim() || creationBusy) return;
    setCreationBusy(true);
    setError(null);
    try {
      const resp = await fetch("/api/creation/generate", {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          kind: creationKind,
          title: creationTitle.trim(),
          prompt: creationPrompt.trim() || creationTitle.trim(),
        }),
      });
      const data = (await resp.json()) as {
        asset?: {
          projectId: string;
          kind: string;
          title: string;
          filesCreated: string[];
          previewFile?: string;
        };
        error?: string;
      };
      if (!resp.ok || !data.asset) {
        throw new Error(data.error || "Creation Studio failed.");
      }
      let svgMarkup: string | undefined;
      if (creationKind === "logo-svg") {
        const svgResp = await fetch(
          `/api/ide/projects/${encodeURIComponent(data.asset.projectId)}/files?path=logo.svg`
        );
        if (svgResp.ok) {
          const f = (await svgResp.json()) as { file?: { content?: string } };
          svgMarkup = f.file?.content;
        }
      }
      setCreatedAsset({
        projectId: data.asset.projectId,
        kind: data.asset.kind,
        title: data.asset.title,
        files: data.asset.filesCreated ?? [],
        svgMarkup,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Creation failed.");
    } finally {
      setCreationBusy(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-[#070b15] p-4 sm:p-6">
      <div className="mx-auto w-full max-w-6xl space-y-5">
        {/* Header & Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-50">
              {studioMode === "images"
                ? "Images & Visual Editing"
                : studioMode === "3d"
                ? "3D Generation Studio"
                : studioMode === "providers"
                ? "Creative Providers & Jobs"
                : "Universal Creation Studio"}
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-400">
              {studioMode === "images"
                ? "Generate, edit, mask, upscale, and export PNG/JPEG/WebP with persistent history."
                : studioMode === "3d"
                ? "Generate PBR 3D assets from text or images, inspect & edit in Three.js, and export real GLB/GLTF/OBJ/STL."
                : studioMode === "providers"
                ? "Live availability checks, usage tracking, and background job queue."
                : "Generate runnable Websites, WebApps, Canvas Games, 3D Scenes, SVG Logos, and Story Bibles in MASTER IDE."}
            </p>
          </div>
          <div className="inline-flex flex-wrap rounded-xl border border-slate-800 bg-[#0b1120] p-1 text-xs">
            <button
              type="button"
              onClick={() => setStudioMode("images")}
              className={`rounded-lg px-3 py-1.5 font-medium cursor-pointer ${
                studioMode === "images" ? "bg-sky-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              Raster Images
            </button>
            <button
              type="button"
              onClick={() => setStudioMode("3d")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium cursor-pointer ${
                studioMode === "3d" ? "bg-sky-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              <span>3D Studio</span>
            </button>
            <button
              type="button"
              onClick={() => setStudioMode("creation")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium cursor-pointer ${
                studioMode === "creation" ? "bg-sky-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Creation Studio</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setStudioMode("providers");
                void loadProvidersAndJobs();
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium cursor-pointer ${
                studioMode === "providers" ? "bg-sky-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              <Cpu className="h-3.5 w-3.5" />
              <span>Providers</span>
            </button>
          </div>
        </div>

        {/* 3D Studio Mode (Lazy-Loaded) */}
        {studioMode === "3d" && (
          <Suspense
            fallback={
              <div className="flex h-96 items-center justify-center rounded-2xl border border-slate-800 bg-[#0b1120] text-sm text-slate-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-sky-400" />
                Loading Three.js 3D Studio…
              </div>
            }
          >
            <ThreeAssetStudio
              initialImageDataUrl={imageFor3D}
              pendingIntent={pendingIntent}
              onIntentConsumed={onIntentConsumed}
              onOpenProviders={() => {
                setStudioMode("providers");
                void loadProvidersAndJobs();
              }}
            />
          </Suspense>
        )}

        {/* Providers & Jobs Mode */}
        {studioMode === "providers" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded-2xl border border-slate-800 bg-[#0b1120] p-4">
                <div className="text-slate-400">Total Generations</div>
                <div className="mt-1 text-2xl font-semibold text-white">{usage?.totalJobs ?? 0}</div>
                <div className="text-[11px] text-slate-400">
                  Cloud: {usage?.cloudJobs ?? 0} · Local: {usage?.proceduralJobs ?? 0}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-[#0b1120] p-4">
                <div className="text-slate-400">Estimated API Cost</div>
                <div className="mt-1 text-2xl font-semibold text-white">
                  ${(usage?.estimatedTotalCostUsd ?? 0).toFixed(4)}
                </div>
                <div className="text-[11px] text-slate-400">Tracked per cloud model call</div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-[#0b1120] p-4 flex flex-col justify-between">
                <div className="text-slate-400">API Keys & Secrets</div>
                <button
                  type="button"
                  onClick={onOpenIntegrations}
                  className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600/20 border border-sky-500/40 px-3 py-2 text-xs font-medium text-sky-200 hover:bg-sky-600 hover:text-white cursor-pointer"
                >
                  <Plug className="h-3.5 w-3.5" />
                  <span>Open Integrations</span>
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#0b1120] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-100">Model & Engine Availability</h2>
                <button
                  type="button"
                  onClick={() => void loadProvidersAndJobs()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Refresh</span>
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {providers.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl border border-slate-800 bg-[#060913] p-3 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-100">{p.name}</span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-mono ${
                          p.available
                            ? p.mode === "procedural-local"
                              ? "bg-sky-950 text-sky-300 border border-sky-700/40"
                              : "bg-emerald-950 text-emerald-300 border border-emerald-700/40"
                            : "bg-amber-950 text-amber-300 border border-amber-700/40"
                        }`}
                      >
                        {p.available ? (p.mode === "procedural-local" ? "LOCAL READY" : "CONFIGURED") : "KEY REQUIRED"}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">{p.configuredReason}</p>
                    <div className="text-[10px] font-mono text-slate-500">
                      Tasks: {p.supportedTasks.join(", ")} · Est. ${p.estimatedCostUsdPerCall.toFixed(3)}/call
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#0b1120] p-4 space-y-2.5">
              <h2 className="text-sm font-semibold text-slate-100">Background Jobs ({jobs.length})</h2>
              {jobs.length === 0 ? (
                <div className="text-xs text-slate-500">No generation jobs recorded yet.</div>
              ) : (
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {jobs.slice(0, 20).map((j) => (
                    <div
                      key={j.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#060913] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-slate-200">{j.kind}</span>
                        <span className="mx-2 text-slate-600">·</span>
                        <span className="text-slate-400">{j.stage}</span>
                        {j.error && <div className="text-[11px] text-rose-300 truncate">{j.error}</div>}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] text-sky-300">
                          {j.status.toUpperCase()} {j.progress}%
                        </span>
                        {(j.status === "queued" || j.status === "running") && (
                          <button
                            type="button"
                            onClick={() => void handleCancelJob(j.id)}
                            className="rounded px-2 py-0.5 text-[10px] bg-rose-950 text-rose-200 hover:bg-rose-800 cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Creation Studio Mode (Preserved) */}
        {studioMode === "creation" && (
          <div className="space-y-4">
            <form
              onSubmit={handleCreationSubmit}
              className="rounded-2xl border border-slate-800 bg-[#0b1120] p-4 sm:p-5 space-y-4"
            >
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
                {(
                  [
                    { id: "website", label: "Website" },
                    { id: "webapp", label: "WebApp" },
                    { id: "game", label: "2D Game" },
                    { id: "threejs-scene", label: "3D Scene" },
                    { id: "logo-svg", label: "SVG Logo" },
                    { id: "story-world", label: "Story Bible" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setCreationKind(item.id)}
                    className={`rounded-xl border px-2.5 py-2 font-medium cursor-pointer ${
                      creationKind === item.id
                        ? "border-sky-500 bg-sky-600/20 text-sky-200"
                        : "border-slate-800 bg-[#060913] text-slate-400 hover:text-white"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={creationTitle}
                onChange={(e) => setCreationTitle(e.target.value)}
                placeholder="Project or asset title..."
                className="w-full rounded-xl border border-slate-800 bg-[#060913] px-4 py-2.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
              <textarea
                rows={3}
                value={creationPrompt}
                onChange={(e) => setCreationPrompt(e.target.value)}
                placeholder="Describe features, aesthetics, game mechanics, or visual motif..."
                className="w-full resize-none rounded-xl border border-slate-800 bg-[#060913] px-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!creationTitle.trim() || creationBusy}
                  className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-45 cursor-pointer"
                >
                  {creationBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  <span>{creationBusy ? "Building Project..." : "Generate in MASTER IDE"}</span>
                </button>
              </div>
            </form>

            {createdAsset && (
              <div className="rounded-2xl border border-emerald-500/30 bg-[#0b1120] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-white">
                      {createdAsset.title} ({createdAsset.kind})
                    </div>
                    <div className="text-xs font-mono text-emerald-300">
                      Workspace: .aether-projects/{createdAsset.projectId} · {createdAsset.files.join(", ")}
                    </div>
                  </div>
                  {onOpenInIde && (
                    <button
                      type="button"
                      onClick={() => onOpenInIde(createdAsset.projectId)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                    >
                      <FolderCode className="h-3.5 w-3.5" />
                      <span>Open in MASTER IDE →</span>
                    </button>
                  )}
                </div>
                {createdAsset.svgMarkup && (
                  <div className="flex items-center justify-center rounded-xl border border-slate-800 bg-black p-4">
                    <img
                      src={`data:image/svg+xml;utf8,${encodeURIComponent(createdAsset.svgMarkup)}`}
                      alt={createdAsset.title}
                      className="h-32 w-32 object-contain"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Raster Images & Editing Mode */}
        {studioMode === "images" && (
          <>
            <form
              onSubmit={handleGenerate}
              className="rounded-2xl border border-slate-800 bg-[#0b1120] p-4 sm:p-5 space-y-4"
            >
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={
                  sourceImage
                    ? "Describe the edit (e.g., 'Make this photo look cinematic, replace background with neon Tokyo rain')..."
                    : "Describe the image, poster, product shot, logo, anime character, or architecture..."
                }
                aria-label="Image generation prompt"
                className="w-full resize-none rounded-xl border border-slate-800 bg-[#060913] px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />

              {/* Style Preset Chips */}
              <div className="flex flex-wrap gap-1.5">
                {STYLE_PRESETS.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => setStylePreset(sp.id)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                      stylePreset === sp.id
                        ? "border-sky-500 bg-sky-600/20 text-sky-200"
                        : "border-slate-800 bg-[#060913] text-slate-400 hover:text-white"
                    }`}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>

              {sourceImage && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#060913] p-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={sourceImage.dataUrl}
                      alt={sourceImage.name}
                      className="h-12 w-12 rounded-lg object-cover border border-slate-700"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-200 truncate">
                        Source: {sourceImage.name}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {maskDataUrl ? "Selective mask attached" : "Image-to-image editing active"}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMaskModalOpen(true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-sky-500 cursor-pointer"
                    >
                      <Brush className="h-3.5 w-3.5 text-sky-400" />
                      <span>{maskDataUrl ? "Redraw Mask" : "Paint Mask"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void runImageRequest({
                          task: "upscale",
                          overridePrompt: prompt.trim() || "Upscale and enhance sharpness and detail",
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-sky-500 cursor-pointer"
                    >
                      <ArrowUpCircle className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Upscale</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setImageFor3D(sourceImage.dataUrl);
                        setStudioMode("3d");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] text-sky-300 hover:border-sky-500 cursor-pointer"
                    >
                      <Box className="h-3.5 w-3.5" />
                      <span>To 3D</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSourceImage(null);
                        setMaskDataUrl(null);
                      }}
                      aria-label="Remove reference image"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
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
                      className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#060913] px-2 py-1 text-[11px] text-slate-300"
                    >
                      <img src={ref.dataUrl} alt={ref.name} className="h-6 w-6 rounded object-cover" />
                      <span className="max-w-[100px] truncate">{ref.name}</span>
                      <button
                        type="button"
                        onClick={() => setExtraRefs((p) => p.filter((_, i) => i !== idx))}
                        className="text-slate-500 hover:text-white cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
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
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#060913] px-3 py-2 font-medium text-slate-200 hover:border-sky-500/50 cursor-pointer"
                  >
                    <ImagePlus className="h-3.5 w-3.5 text-sky-400" />
                    <span>{sourceImage ? "Change Source" : "Edit Image"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => extraRefInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#060913] px-2.5 py-2 text-slate-300 hover:border-sky-500/50 cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5 text-sky-400" />
                    <span>+Ref ({extraRefs.length}/4)</span>
                  </button>

                  <select
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value)}
                    aria-label="Image aspect ratio"
                    className="rounded-lg border border-slate-700 bg-[#060913] px-2.5 py-2 text-slate-200 cursor-pointer"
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
                    className="rounded-lg border border-slate-700 bg-[#060913] px-2.5 py-2 text-slate-200 cursor-pointer"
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
                    className="rounded-lg border border-slate-700 bg-[#060913] px-2.5 py-2 text-slate-200 cursor-pointer"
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
                    className="rounded-lg border border-slate-700 bg-[#060913] px-2.5 py-2 text-slate-200 cursor-pointer"
                  >
                    {[1, 2, 3, 4].map((n) => (
                      <option key={n} value={n}>
                        {n}x output
                      </option>
                    ))}
                  </select>

                  <select
                    value={selfEngineMode}
                    onChange={(e) => {
                      const nextMode = e.target.value as typeof selfEngineMode;
                      setSelfEngineMode(nextMode);
                      setProviderPref(
                        nextMode === "api-preferred" || nextMode === "cloud-preferred"
                          ? "auto"
                          : "procedural-image"
                      );
                    }}
                    aria-label="Global engine mode"
                    className="rounded-lg border border-sky-800/70 bg-[#060913] px-2.5 py-2 text-sky-200 cursor-pointer"
                  >
                    <option value="local-first">Local-First (Default)</option>
                    <option value="local-only">No-API Only</option>
                    <option value="api-preferred">API Preferred</option>
                    <option value="cloud-preferred">Cloud Preferred</option>
                    <option value="hybrid-auto">Hybrid Auto</option>
                  </select>

                  <select
                    value={providerPref}
                    onChange={(e) => setProviderPref(e.target.value)}
                    aria-label="Image provider"
                    className="rounded-lg border border-slate-700 bg-[#060913] px-2.5 py-2 text-slate-200 cursor-pointer"
                  >
                    <option value="procedural-image">Local Procedural (Default)</option>
                    <option value="auto">Auto Provider</option>
                    <option value="gemini-3.1-flash-lite-image">Gemini 3.1 Flash Lite</option>
                    <option value="gemini-nano-banana-3">Nano Banana 3 (v1beta)</option>
                    <option value="openai-images">OpenAI DALL·E 3</option>
                  </select>

                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer px-1">
                    <input
                      type="checkbox"
                      checked={transparentBg}
                      onChange={(e) => setTransparentBg(e.target.checked)}
                      className="accent-sky-500"
                    />
                    <span>Transparent BG</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selfEngineMode !== "local-only" && (
                    <button
                      type="button"
                      disabled={!prompt.trim() || loading}
                      onClick={() => void runImageRequest({ explicitApi: true })}
                      title="Explicitly request cloud API for this generation (falls back to local if unavailable)"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#060913] px-3 py-2 text-xs font-medium text-slate-200 hover:border-sky-600 hover:text-white disabled:opacity-45 transition-colors cursor-pointer"
                    >
                      <Plug className="h-3.5 w-3.5 text-sky-400" />
                      <span>Use API</span>
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={!prompt.trim() || loading}
                    className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-45 transition-colors cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Generating...</span>
                      </>
                    ) : (
                      <>
                        <Wand2 className="h-4 w-4" />
                        <span>{sourceImage ? "Apply Edit" : "Generate Image"}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>

            {statusNotice && (
              <div className="rounded-xl border border-sky-500/30 bg-sky-950/30 px-4 py-2.5 text-xs text-sky-200">
                {statusNotice}
              </div>
            )}

            {error && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-xs sm:text-sm text-rose-200">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="h-4 w-4 text-rose-400 mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={onOpenIntegrations}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-600/20 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-600 hover:text-white cursor-pointer"
                >
                  <Plug className="h-3.5 w-3.5" />
                  <span>Check Integrations</span>
                </button>
              </div>
            )}

            {combinedGallery.length === 0 ? (
              <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-10 text-center text-xs sm:text-sm text-slate-500">
                Generated and edited images appear here and persist across restarts.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {combinedGallery.map((item) => (
                  <div
                    key={item.id}
                    className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0b1120] flex flex-col"
                  >
                    <div
                      className="relative aspect-[4/3] min-h-[240px] sm:min-h-[280px] bg-[#050811] p-2 overflow-hidden cursor-pointer group"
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
                        aria-label="Full resolution preview"
                        className="absolute top-2 right-2 rounded-lg bg-black/75 p-1.5 text-slate-200 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                      </button>
                      {item.providerUsed && (
                        <span
                          className={`absolute bottom-2 left-2 rounded-md px-2 py-0.5 text-[10px] font-mono ${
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
                        <p className="text-xs text-slate-300 line-clamp-2">{item.prompt}</p>
                        <div className="text-[10px] font-mono text-slate-500">
                          {item.aspectRatio}
                          {item.resolution ? ` · ${item.resolution}` : ""}
                          {item.sizeBytes ? ` · ${formatBytes(item.sizeBytes)}` : ""}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const rawB64 = item.dataUrl.includes(",")
                                ? item.dataUrl.split(",")[1] ?? ""
                                : "";
                              setSourceImage({
                                name: `generated-${item.id}.png`,
                                dataUrl: item.dataUrl,
                                base64: rawB64,
                                mimeType: item.mimeType,
                              });
                              setPrompt(item.prompt);
                            }}
                            className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:border-sky-500/50 cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setImageFor3D(item.dataUrl);
                              setStudioMode("3d");
                            }}
                            className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-sky-300 hover:border-sky-500/50 cursor-pointer"
                          >
                            3D
                          </button>
                          {item.assetId && (
                            <button
                              type="button"
                              onClick={() => void handleDeletePersisted(item)}
                              aria-label="Delete image"
                              className="rounded-lg border border-slate-800 p-1 text-slate-500 hover:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          {(["png", "jpeg", "webp"] as const).map((fmt) => (
                            <button
                              key={fmt}
                              type="button"
                              onClick={() => void handleDownloadFormat(item, fmt)}
                              title={`Download .${fmt.toUpperCase()}`}
                              className="inline-flex items-center gap-0.5 rounded-md bg-slate-800 px-1.5 py-1 text-[10px] font-mono text-slate-200 hover:bg-sky-600 cursor-pointer uppercase"
                            >
                              <Download className="h-2.5 w-2.5" />
                              {fmt === "jpeg" ? "jpg" : fmt}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Mask Painter Modal */}
      {maskModalOpen && sourceImage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#0b1120] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-white">Paint Selective Edit Mask</div>
              <button
                type="button"
                onClick={() => setMaskModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Paint over the area you want changed (white = edit, dark = keep original).
            </p>
            <div className="relative mx-auto w-full max-w-[380px] aspect-square overflow-hidden rounded-xl border border-slate-700 bg-black">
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
              <label className="flex items-center gap-2 text-slate-300">
                <span>Brush</span>
                <input
                  type="range"
                  min="10"
                  max="64"
                  value={maskBrushSize}
                  onChange={(e) => setMaskBrushSize(Number(e.target.value))}
                  className="accent-sky-500"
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
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-300 cursor-pointer"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={saveMask}
                  className="rounded-lg bg-sky-600 px-3 py-1.5 font-medium text-white cursor-pointer"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={() => setLightboxItem(null)}
        >
          <div
            className="max-h-[90vh] max-w-4xl w-full rounded-2xl border border-slate-700 bg-[#0b1120] p-4 space-y-3 overflow-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs sm:text-sm text-slate-200 truncate">{lightboxItem.prompt}</p>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={lightboxItem.dataUrl}
              alt={lightboxItem.prompt}
              className="mx-auto max-h-[68vh] rounded-xl object-contain bg-black"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono text-slate-400">
                {lightboxItem.providerUsed || "image"} · {lightboxItem.modelUsed || ""} ·{" "}
                {lightboxItem.aspectRatio} {lightboxItem.resolution || ""}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPrompt(lightboxItem.prompt);
                    setLightboxItem(null);
                    void runImageRequest({ overridePrompt: lightboxItem.prompt });
                  }}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-200 hover:border-sky-500 cursor-pointer"
                >
                  Regenerate
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImageFor3D(lightboxItem.dataUrl);
                    setStudioMode("3d");
                    setLightboxItem(null);
                  }}
                  className="rounded-lg bg-sky-600 px-3 py-1.5 text-white hover:bg-sky-500 cursor-pointer"
                >
                  Turn into 3D
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
