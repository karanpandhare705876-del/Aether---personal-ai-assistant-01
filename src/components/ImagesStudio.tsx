import React, { useRef, useState } from "react";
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
} from "lucide-react";
import { GeneratedImageArtifact } from "../types/aether";
import { getAuthHeaders } from "../utils/apiClient";

interface ImagesStudioProps {
  gallery: GeneratedImageArtifact[];
  onImageCreated: (artifact: GeneratedImageArtifact) => void;
  onOpenIntegrations: () => void;
  onOpenInIde?: (projectId: string) => void;
}

const ASPECT_RATIOS = ["1:1", "16:9", "9:16", "4:3", "3:4"] as const;

type CreationAssetKind = "website" | "webapp" | "game" | "threejs-scene" | "logo-svg" | "story-world";

export const ImagesStudio: React.FC<ImagesStudioProps> = ({
  gallery,
  onImageCreated,
  onOpenIntegrations,
  onOpenInIde,
}) => {
  const [studioMode, setStudioMode] = useState<"images" | "creation">("images");
  const [prompt, setPrompt] = useState("");
  const [aspectRatio, setAspectRatio] = useState<string>("1:1");
  const [sourceImage, setSourceImage] = useState<{
    name: string;
    dataUrl: string;
    base64: string;
    mimeType: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    e.target.value = "";
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/images/generate", {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          prompt: trimmed,
          aspectRatio,
          sourceImageBase64: sourceImage?.base64,
          sourceMimeType: sourceImage?.mimeType,
        }),
      });
      const data = (await resp.json()) as {
        dataUrl?: string;
        mimeType?: string;
        aspectRatio?: string;
        caption?: string;
        error?: string;
      };
      if (!resp.ok || !data.dataUrl) {
        throw new Error(data.error || "Image generation failed.");
      }

      const artifact: GeneratedImageArtifact = {
        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        prompt: data.caption || trimmed,
        dataUrl: data.dataUrl,
        mimeType: data.mimeType || "image/png",
        aspectRatio: data.aspectRatio || aspectRatio,
        createdAt: Date.now(),
      };
      onImageCreated(artifact);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to generate image."
      );
    } finally {
      setLoading(false);
    }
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

  const downloadImage = (item: GeneratedImageArtifact) => {
    const a = document.createElement("a");
    a.href = item.dataUrl;
    a.download = `aether-image-${item.createdAt}.png`;
    a.click();
  };

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-[#070b15] p-4 sm:p-8">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-50">
              {studioMode === "images" ? "Images & Visuals" : "Universal Creation Studio"}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-400">
              {studioMode === "images"
                ? "Generate or edit raster images and sync results to your Library."
                : "Generate runnable Websites, WebApps, Canvas Games, 3D Scenes, SVG Logos, and Story Bibles in MASTER IDE."}
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-slate-800 bg-[#0b1120] p-1 text-xs">
            <button
              type="button"
              onClick={() => setStudioMode("images")}
              className={`rounded-lg px-3 py-1.5 font-medium cursor-pointer ${
                studioMode === "images"
                  ? "bg-sky-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Raster Images
            </button>
            <button
              type="button"
              onClick={() => setStudioMode("creation")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium cursor-pointer ${
                studioMode === "creation"
                  ? "bg-sky-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Creation Studio</span>
            </button>
          </div>
        </div>

        {studioMode === "creation" ? (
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
        ) : (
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
                ? "Describe how to edit or transform the uploaded image..."
                : "Describe the image you want to create..."
            }
            aria-label="Image generation prompt"
            className="w-full resize-none rounded-xl border border-slate-800 bg-[#060913] px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />

          {sourceImage && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#060913] p-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={sourceImage.dataUrl}
                  alt={sourceImage.name}
                  className="h-12 w-12 rounded-lg object-cover border border-slate-700"
                />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-200 truncate">
                    Reference image: {sourceImage.name}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Image editing mode active
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSourceImage(null)}
                aria-label="Remove reference image"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleUploadSource}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#060913] px-3 py-2 text-xs font-medium text-slate-200 hover:border-sky-500/50 cursor-pointer"
              >
                <ImagePlus className="h-3.5 w-3.5 text-sky-400" />
                <span>{sourceImage ? "Change Source Image" : "Edit Image"}</span>
              </button>

              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value)}
                aria-label="Image aspect ratio"
                className="rounded-lg border border-slate-700 bg-[#060913] px-3 py-2 text-xs text-slate-200 focus:border-sky-500 focus:outline-none cursor-pointer"
              >
                {ASPECT_RATIOS.map((ar) => (
                  <option key={ar} value={ar}>
                    Aspect {ar}
                  </option>
                ))}
              </select>
            </div>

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
        </form>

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

        {gallery.length === 0 ? (
          <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-10 text-center text-xs sm:text-sm text-slate-500">
            Generated and edited images will appear here and sync to your Library.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {gallery.map((item) => (
              <div
                key={item.id}
                className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0b1120] flex flex-col"
              >
                <div className="aspect-square bg-[#050811] overflow-hidden">
                  <img
                    src={item.dataUrl}
                    alt={item.prompt}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                  <p className="text-xs text-slate-300 line-clamp-2">
                    {item.prompt}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSourceImage({
                          name: `generated-${item.id}.png`,
                          dataUrl: item.dataUrl,
                          base64: item.dataUrl.split(",")[1] ?? "",
                          mimeType: item.mimeType,
                        });
                      }}
                      className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-sky-500/50 cursor-pointer"
                    >
                      Use as Edit Base
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadImage(item)}
                      aria-label="Download image"
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-medium text-slate-100 hover:bg-sky-600 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        </>
        )}
      </div>
    </div>
  );
};
