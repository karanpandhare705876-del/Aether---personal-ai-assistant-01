import React, { Suspense, lazy, useEffect, useState } from "react";
import {
  Box,
  Code2,
  Download,
  FolderCode,
  Gamepad2,
  Image as ImageIcon,
  Loader2,
  Palette,
  Plug,
  Play,
  Sparkles,
  Square,
  Volume2,
} from "lucide-react";
import type { GeneratedImageArtifact } from "../types/aether";
import { getAuthHeaders } from "../utils/apiClient";
import type { CreativePendingIntent } from "./ThreeAssetStudio";
import { ImagesStudio } from "./ImagesStudio";

const ThreeAssetStudio = lazy(() =>
  import("./ThreeAssetStudio").then((m) => ({ default: m.ThreeAssetStudio }))
);

export type CreationStudioCategory =
  | "images"
  | "3d"
  | "video"
  | "audio"
  | "apps"
  | "games"
  | "designs";

type CreationAssetKind =
  | "website"
  | "webapp"
  | "game"
  | "game-3d"
  | "threejs-scene"
  | "logo-svg"
  | "story-world";

interface CreationStudioViewProps {
  initialCategory?: CreationStudioCategory;
  gallery: GeneratedImageArtifact[];
  onImageCreated: (artifact: GeneratedImageArtifact) => void;
  onDeleteGalleryItem?: (id: string) => void;
  onOpenIntegrations: () => void;
  onOpenProviders: () => void;
  onOpenVoiceStudio: () => void;
  onOpenInIde: (projectId: string) => void;
  onSendTo3D: (imageDataUrl: string, prompt?: string) => void;
  pendingIntent?: CreativePendingIntent | null;
  onIntentConsumed?: () => void;
}

const STUDIO_CATEGORIES: Array<{
  id: CreationStudioCategory;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: "images", label: "Images", icon: ImageIcon },
  { id: "3d", label: "3D Models", icon: Box },
  { id: "audio", label: "Audio & Voice", icon: Volume2 },
  { id: "apps", label: "Apps & Websites", icon: Code2 },
  { id: "games", label: "Games", icon: Gamepad2 },
  { id: "designs", label: "Designs & Graphics", icon: Palette },
];

export const CreationStudioView: React.FC<CreationStudioViewProps> = ({
  initialCategory = "images",
  gallery,
  onImageCreated,
  onDeleteGalleryItem,
  onOpenIntegrations,
  onOpenProviders,
  onOpenVoiceStudio,
  onOpenInIde,
  onSendTo3D,
  pendingIntent,
  onIntentConsumed,
}) => {
  const [category, setCategory] = useState<CreationStudioCategory>(initialCategory);

  // Sync category whenever caller updates initialCategory (e.g., from + menu submenu)
  useEffect(() => {
    setCategory(initialCategory === "video" ? "images" : initialCategory);
  }, [initialCategory]);

  // Consume Creation Studio intents from central brain
  useEffect(() => {
    if (!pendingIntent) return;
    if (pendingIntent.action === "open_creation_studio") {
      if (pendingIntent.studioCategory) {
        setCategory(
          pendingIntent.studioCategory === "video"
            ? "images"
            : pendingIntent.studioCategory
        );
      }
      onIntentConsumed?.();
    } else if (pendingIntent.action === "open_video_studio") {
      setCategory("images");
      onIntentConsumed?.();
    } else if (pendingIntent.action === "open_audio_studio") {
      setCategory("audio");
      if (pendingIntent.prompt) setTtsText(pendingIntent.prompt);
      onIntentConsumed?.();
    } else if (pendingIntent.action === "open_game_studio") {
      setCategory("games");
      if (pendingIntent.prompt) setProjectPrompt(pendingIntent.prompt);
      onIntentConsumed?.();
    }
  }, [onIntentConsumed, pendingIntent]);

  // Apps / Games / Designs builder (reuses /api/creation/generate)
  const [projectKind, setProjectKind] = useState<CreationAssetKind>("website");
  const [projectTitle, setProjectTitle] = useState("Nebula Pulse Arena");
  const [projectPrompt, setProjectPrompt] = useState("");
  const [projectBusy, setProjectBusy] = useState(false);
  const [projectError, setProjectError] = useState<string | null>(null);
  const [createdAsset, setCreatedAsset] = useState<{
    projectId: string;
    kind: string;
    title: string;
    files: string[];
    svgMarkup?: string;
  } | null>(null);

  useEffect(() => {
    if (category === "apps") {
      setProjectKind("website");
      setProjectTitle("AETHER Landing Site");
    } else if (category === "games") {
      setProjectKind("game");
      setProjectTitle("Nebula Pulse Arena");
    } else if (category === "designs") {
      setProjectKind("logo-svg");
      setProjectTitle("AETHER Emblem");
    }
  }, [category]);

  // Audio & Voice synthesis state (reuses /api/tts)
  const [ttsText, setTtsText] = useState(
    "Hello, I am AETHER. This voice clip was synthesized directly inside Creation Studio."
  );
  const [ttsBusy, setTtsBusy] = useState(false);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [ttsAudioUrl, setTtsAudioUrl] = useState<string | null>(null);
  const [ttsProviderUsed, setTtsProviderUsed] = useState<string>("");
  const audioRef = React.useRef<HTMLAudioElement | null>(null);

  const handleProjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectTitle.trim() || projectBusy) return;
    setProjectBusy(true);
    setProjectError(null);
    setCreatedAsset(null);
    try {
      const resp = await fetch("/api/creation/generate", {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          kind: projectKind,
          title: projectTitle.trim(),
          prompt: projectPrompt.trim() || projectTitle.trim(),
        }),
      });
      const data = (await resp.json()) as {
        asset?: {
          projectId: string;
          kind: string;
          title: string;
          filesCreated: string[];
        };
        error?: string;
      };
      if (!resp.ok || !data.asset) {
        throw new Error(data.error || "Project generation failed.");
      }
      let svgMarkup: string | undefined;
      if (projectKind === "logo-svg") {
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
      setProjectError(err instanceof Error ? err.message : "Creation failed.");
    } finally {
      setProjectBusy(false);
    }
  };

  const handleGenerateAudio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ttsText.trim() || ttsBusy) return;
    setTtsBusy(true);
    setTtsError(null);
    if (ttsAudioUrl) {
      URL.revokeObjectURL(ttsAudioUrl);
      setTtsAudioUrl(null);
    }
    try {
      const resp = await fetch("/api/tts", {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ text: ttsText.trim() }),
      });
      if (!resp.ok) {
        const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          errJson.error ||
            "Cloud TTS unavailable. Configure GEMINI_API_KEY, OPENAI_API_KEY, or ELEVENLABS_API_KEY in Providers, or use Browser Speech in Voice Studio."
        );
      }
      const providerHeader = resp.headers.get("X-Aether-Voice-Provider") || "TTS Engine";
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      setTtsAudioUrl(url);
      setTtsProviderUsed(providerHeader);
    } catch (err) {
      setTtsError(err instanceof Error ? err.message : "Audio synthesis failed.");
    } finally {
      setTtsBusy(false);
    }
  };

  const projectOptionsForCategory: Array<{ id: CreationAssetKind; label: string; desc: string }> =
    category === "apps"
      ? [
          { id: "website", label: "Website", desc: "Multi-section responsive site" },
          { id: "webapp", label: "WebApp", desc: "Interactive client application" },
        ]
      : category === "games"
      ? [
          { id: "game", label: "2D Canvas Game", desc: "Playable arcade starter" },
          { id: "game-3d", label: "3D Game", desc: "Three.js playable 3D prototype" },
          { id: "threejs-scene", label: "3D Scene", desc: "Interactive WebGL scene" },
        ]
      : [
          { id: "logo-svg", label: "SVG Logo", desc: "Crisp scalable vector logo" },
          { id: "story-world", label: "Story Bible", desc: "Lore, characters & world outline" },
        ];

  return (
    <div
      data-testid="creation-studio-view"
      className="flex flex-1 flex-col overflow-y-auto bg-black p-4 sm:p-6 text-neutral-100"
    >
      <div className="mx-auto w-full max-w-6xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-white">
            Creation Studio
          </h1>
          <button
            type="button"
            onClick={onOpenProviders}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0b0e14] px-3.5 py-2 text-xs font-medium text-white hover:border-sky-400/60 cursor-pointer"
          >
            <Plug className="h-3.5 w-3.5 text-sky-300" />
            <span>Providers</span>
          </button>
        </div>

        {/* Category Switcher */}
        <div
          className="flex gap-2 overflow-x-auto pb-1 no-scrollbar"
          style={{ WebkitOverflowScrolling: "touch" }}
        >
          {STUDIO_CATEGORIES.map((item) => {
            const Icon = item.icon;
            const active = category === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`studio-cat-${item.id}`}
                onClick={() => setCategory(item.id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs sm:text-[13px] font-medium transition-all cursor-pointer ${
                  active
                    ? "border-white/50 bg-white text-black shadow-[0_4px_18px_rgba(255,255,255,0.12)]"
                    : "border-white/12 bg-[#0b0e14] text-neutral-200 hover:border-white/30"
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? "text-black" : "text-sky-300"}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* 1. Images */}
        {category === "images" && (
          <ImagesStudio
            embedded
            initialOpenCreator
            gallery={gallery}
            onImageCreated={onImageCreated}
            onDeleteGalleryItem={onDeleteGalleryItem}
            onOpenIntegrations={onOpenProviders}
            onSendTo3D={onSendTo3D}
            pendingIntent={pendingIntent}
            onIntentConsumed={onIntentConsumed}
          />
        )}

        {/* 2. 3D Models */}
        {category === "3d" && (
          <Suspense
            fallback={
              <div className="flex h-80 items-center justify-center rounded-2xl border border-white/10 bg-[#0b0e14] text-xs text-neutral-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-white" />
                Loading Three.js 3D Studio...
              </div>
            }
          >
            <ThreeAssetStudio
              pendingIntent={pendingIntent}
              onIntentConsumed={onIntentConsumed}
              onOpenProviders={onOpenProviders}
            />
          </Suspense>
        )}

        {/* 3. Audio & Voice (Real /api/tts reuse) */}
        {category === "audio" && (
          <div className="rounded-2xl border border-white/12 bg-[#0b0e14] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-white">Audio &amp; Voice Synthesis</h2>
                <p className="text-xs text-neutral-400">
                  Uses AETHER&apos;s live voice engine (Gemini Neural TTS / OpenAI TTS / ElevenLabs depending on configured API keys).
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenVoiceStudio}
                className="rounded-xl border border-white/20 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10 cursor-pointer"
              >
                Open Full Voice Studio
              </button>
            </div>

            <form onSubmit={handleGenerateAudio} className="space-y-3">
              <textarea
                rows={4}
                value={ttsText}
                onChange={(e) => setTtsText(e.target.value)}
                placeholder="Enter text to synthesize into speech audio..."
                className="w-full resize-none rounded-xl border border-white/12 bg-black px-4 py-3 text-sm text-white placeholder:text-neutral-500 focus:border-sky-400/60 focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={onOpenIntegrations}
                  className="text-xs text-sky-300 hover:text-sky-200 underline cursor-pointer"
                >
                  Configure ElevenLabs / OpenAI keys
                </button>
                <button
                  type="submit"
                  disabled={!ttsText.trim() || ttsBusy}
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-black hover:bg-neutral-200 disabled:opacity-45 cursor-pointer"
                >
                  {ttsBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Synthesizing...</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-4 w-4" />
                      <span>Generate Voice Clip</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            {ttsError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
                {ttsError}
              </div>
            )}

            {ttsAudioUrl && (
              <div className="rounded-xl border border-emerald-500/30 bg-black p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-emerald-300">
                    Audio Ready · {ttsProviderUsed}
                  </span>
                  <a
                    href={ttsAudioUrl}
                    download={`aether-voice-${Date.now()}.wav`}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200"
                  >
                    <Download className="h-3 w-3" />
                    <span>Download</span>
                  </a>
                </div>
                <audio ref={audioRef} src={ttsAudioUrl} controls className="w-full" />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void audioRef.current?.play()}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-3 py-1 text-xs text-white cursor-pointer"
                  >
                    <Play className="h-3 w-3" />
                    <span>Play</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (audioRef.current) {
                        audioRef.current.pause();
                        audioRef.current.currentTime = 0;
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-3 py-1 text-xs text-white cursor-pointer"
                  >
                    <Square className="h-3 w-3" />
                    <span>Stop</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 5, 6, 7. Apps & Websites, Games, Designs & Graphics (Reuses /api/creation/generate + MASTER IDE) */}
        {(category === "apps" || category === "games" || category === "designs") && (
          <div className="space-y-4">
            <form
              onSubmit={handleProjectSubmit}
              className="rounded-2xl border border-white/12 bg-[#0b0e14] p-4 sm:p-5 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                {projectOptionsForCategory.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setProjectKind(item.id)}
                    className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                      projectKind === item.id
                        ? "border-white/55 bg-white/12 text-white"
                        : "border-white/10 bg-black text-neutral-300 hover:border-white/25"
                    }`}
                  >
                    <div className="font-semibold text-white">{item.label}</div>
                    <div className="mt-0.5 text-[11px] text-neutral-400">{item.desc}</div>
                  </button>
                ))}
              </div>

              <input
                type="text"
                value={projectTitle}
                onChange={(e) => setProjectTitle(e.target.value)}
                placeholder="Project or asset title..."
                className="w-full rounded-xl border border-white/12 bg-black px-4 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-sky-400/60 focus:outline-none"
              />
              <textarea
                rows={3}
                value={projectPrompt}
                onChange={(e) => setProjectPrompt(e.target.value)}
                placeholder="Describe features, layout, game mechanics, or visual style..."
                className="w-full resize-none rounded-xl border border-white/12 bg-black px-4 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-sky-400/60 focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!projectTitle.trim() || projectBusy}
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-black hover:bg-neutral-200 disabled:opacity-45 cursor-pointer"
                >
                  {projectBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  <span>{projectBusy ? "Building Project..." : "Generate in MASTER IDE"}</span>
                </button>
              </div>
            </form>

            {projectError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
                {projectError}
              </div>
            )}

            {createdAsset && (
              <div className="rounded-2xl border border-emerald-500/35 bg-[#0b0e14] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-white">
                      {createdAsset.title} ({createdAsset.kind})
                    </div>
                    <div className="text-xs font-mono text-emerald-300">
                      .aether-projects/{createdAsset.projectId} · {createdAsset.files.join(", ")}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenInIde(createdAsset.projectId)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                  >
                    <FolderCode className="h-3.5 w-3.5" />
                    <span>Open in MASTER IDE →</span>
                  </button>
                </div>
                {createdAsset.svgMarkup && (
                  <div className="flex items-center justify-center rounded-xl border border-white/10 bg-black p-4">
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
      </div>
    </div>
  );
};
