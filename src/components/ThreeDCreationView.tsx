import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Box,
  Building2,
  Car,
  ChevronRight,
  Compass,
  Download,
  Gem,
  Home,
  ImagePlus,
  Lamp,
  Loader2,
  Music,
  Rocket,
  Shield,
  Sofa,
  Sparkles,
  Trash2,
  Trees,
  User,
  Wand2,
  X,
} from "lucide-react";
import type { ThreeArchetypeId } from "../utils/threeAssetGenerator";
import { getAuthHeaders } from "../utils/apiClient";
import {
  ThreeAssetStudio,
  type CreativePendingIntent,
  type Saved3DAsset,
} from "./ThreeAssetStudio";

interface ThreeDCreationViewProps {
  initialImageDataUrl?: string | null;
  pendingIntent?: CreativePendingIntent | null;
  onIntentConsumed?: () => void;
  onOpenProviders?: () => void;
}

interface ThreeDCategoryCard {
  id: string;
  label: string;
  subtitle: string;
  archetype: ThreeArchetypeId;
  prompt: string;
  mode?: "text" | "angel" | "image-prompt";
  gradient: string;
  accent: string;
  icon: React.FC<{ className?: string }>;
}

const THREE_D_CATEGORIES: ThreeDCategoryCard[] = [
  {
    id: "characters",
    label: "3D Characters",
    subtitle: "Humanoid & stylized hero figures",
    archetype: "character",
    prompt: "Create a detailed 3D game character warrior with metallic armor",
    gradient: "from-indigo-950 via-slate-900 to-black",
    accent: "text-indigo-300",
    icon: User,
  },
  {
    id: "avatars",
    label: "Mechs & Avatars",
    subtitle: "Articulated robots & cyber forms",
    archetype: "robot",
    prompt: "Create a futuristic 3D cyber mech robot avatar",
    gradient: "from-sky-950 via-slate-900 to-black",
    accent: "text-sky-300",
    icon: Shield,
  },
  {
    id: "holograms",
    label: "3D Holograms",
    subtitle: "Celestial angel & AERIS companions",
    archetype: "angel-hologram",
    prompt: "Celestial Angel Hologram",
    mode: "angel",
    gradient: "from-cyan-950/80 via-slate-900 to-black",
    accent: "text-cyan-200",
    icon: Sparkles,
  },
  {
    id: "animals",
    label: "Animals & Creatures",
    subtitle: "Winged eagle with animation",
    archetype: "eagle",
    prompt: "Create a realistic 3D eagle with detailed feathers and spread wings",
    gradient: "from-blue-950 via-slate-900 to-black",
    accent: "text-blue-300",
    icon: Wand2,
  },
  {
    id: "dragons",
    label: "Mythic Creatures",
    subtitle: "Sculpted winged dragon model",
    archetype: "dragon",
    prompt: "Create a detailed 3D dragon creature with armored wings",
    gradient: "from-violet-950/80 via-slate-900 to-black",
    accent: "text-violet-300",
    icon: Box,
  },
  {
    id: "vehicles",
    label: "Vehicles & Ships",
    subtitle: "Supercars & futuristic starships",
    archetype: "car",
    prompt: "Create a sleek metallic 3D supercar",
    gradient: "from-slate-800 via-slate-900 to-black",
    accent: "text-sky-200",
    icon: Car,
  },
  {
    id: "buildings",
    label: "3D Buildings",
    subtitle: "Architectural towers & structures",
    archetype: "building",
    prompt: "Create a futuristic glass skyscraper 3D building",
    gradient: "from-zinc-800 via-neutral-900 to-black",
    accent: "text-neutral-200",
    icon: Building2,
  },
  {
    id: "props",
    label: "Game Assets & Props",
    subtitle: "Ornate swords, lamps & crystals",
    archetype: "sword",
    prompt: "Create an ornate 3D fantasy sword game asset",
    gradient: "from-slate-900 via-blue-950/50 to-black",
    accent: "text-white",
    icon: Shield,
  },
  {
    id: "nature",
    label: "Environments & Nature",
    subtitle: "Stylized trees & stage props",
    archetype: "tree",
    prompt: "Create a stylized 3D oak tree environment asset",
    gradient: "from-emerald-950/60 via-slate-900 to-black",
    accent: "text-emerald-300",
    icon: Trees,
  },
  {
    id: "image-to-3d",
    label: "Image-to-3D",
    subtitle: "Upload photo for volumetric relief",
    archetype: "image-relief",
    prompt: "Image-to-3D relief mesh",
    mode: "image-prompt",
    gradient: "from-sky-950/80 via-[#0d1321] to-black",
    accent: "text-sky-300",
    icon: ImagePlus,
  },
];

interface ExploreGroup {
  group: string;
  items: Array<{
    id: string;
    label: string;
    archetype: ThreeArchetypeId;
    prompt: string;
    mode?: "text" | "angel" | "image-prompt";
    icon: React.FC<{ className?: string }>;
  }>;
}

const EXPLORE_3D_GROUPS: ExploreGroup[] = [
  {
    group: "Characters & Humanoids",
    items: [
      {
        id: "explore-character",
        label: "3D Character",
        archetype: "character",
        prompt: "Create a detailed 3D game character warrior with metallic armor",
        icon: User,
      },
      {
        id: "explore-robot",
        label: "Cyber Mech / Robot",
        archetype: "robot",
        prompt: "Create a futuristic 3D cyber mech robot avatar",
        icon: Shield,
      },
      {
        id: "explore-angel",
        label: "Celestial Angel Hologram",
        archetype: "angel-hologram",
        prompt: "Celestial Angel Hologram",
        mode: "angel",
        icon: Sparkles,
      },
    ],
  },
  {
    group: "Animals & Creatures",
    items: [
      {
        id: "explore-eagle",
        label: "Winged Eagle",
        archetype: "eagle",
        prompt: "Create a realistic 3D eagle with detailed feathers and spread wings",
        icon: Wand2,
      },
      {
        id: "explore-dragon",
        label: "Mythic Dragon",
        archetype: "dragon",
        prompt: "Create a detailed 3D dragon creature with armored wings",
        icon: Box,
      },
      {
        id: "explore-wolf",
        label: "Armored Wolf",
        archetype: "wolf",
        prompt: "Create an armored 3D wolf creature with glowing eyes",
        icon: Shield,
      },
      {
        id: "explore-phoenix",
        label: "Solar Phoenix",
        archetype: "phoenix",
        prompt: "Create a radiant 3D phoenix firebird with glowing ember wings",
        icon: Sparkles,
      },
    ],
  },
  {
    group: "Vehicles & Aircraft",
    items: [
      {
        id: "explore-car",
        label: "Supercar",
        archetype: "car",
        prompt: "Create a sleek metallic 3D supercar",
        icon: Car,
      },
      {
        id: "explore-spaceship",
        label: "Futuristic Starship",
        archetype: "spaceship",
        prompt: "Create a sleek futuristic 3D starship spacecraft",
        icon: Rocket,
      },
      {
        id: "explore-drone",
        label: "Quadcopter Drone",
        archetype: "drone",
        prompt: "Create a carbon fiber 3D quadcopter drone with spinning rotors",
        icon: Compass,
      },
      {
        id: "explore-helicopter",
        label: "Tactical Helicopter",
        archetype: "helicopter",
        prompt: "Create a 3D tactical helicopter with animated main and tail rotors",
        icon: Rocket,
      },
      {
        id: "explore-mech-tank",
        label: "Hover Mech Tank",
        archetype: "mech-tank",
        prompt: "Create a futuristic 3D hover mech tank with sweeping turret",
        icon: Shield,
      },
    ],
  },
  {
    group: "Buildings & Architecture",
    items: [
      {
        id: "explore-building",
        label: "Skyscraper Building",
        archetype: "building",
        prompt: "Create a futuristic glass skyscraper 3D building",
        icon: Building2,
      },
      {
        id: "explore-house",
        label: "Modern House",
        archetype: "house",
        prompt: "Create a modern architectural 3D glass house",
        icon: Home,
      },
      {
        id: "explore-castle",
        label: "Citadel Castle",
        archetype: "castle",
        prompt: "Create a medieval stone 3D citadel castle with turrets",
        icon: Building2,
      },
      {
        id: "explore-temple",
        label: "Marble Temple",
        archetype: "temple",
        prompt: "Create a classical marble 3D temple sanctuary with glowing portal",
        icon: Building2,
      },
    ],
  },
  {
    group: "Weapons & Armor",
    items: [
      {
        id: "explore-sword",
        label: "Ornate Sword",
        archetype: "sword",
        prompt: "Create an ornate 3D fantasy sword game asset",
        icon: Shield,
      },
      {
        id: "explore-shield",
        label: "Battle Shield",
        archetype: "shield",
        prompt: "Create an embossed armored 3D battle shield with energy core",
        icon: Shield,
      },
      {
        id: "explore-helmet",
        label: "Cyber Helmet",
        archetype: "helmet",
        prompt: "Create a sci-fi armored 3D helmet with glowing visor",
        icon: User,
      },
      {
        id: "explore-crystal",
        label: "Relic Crystal",
        archetype: "crystal",
        prompt: "Create a glowing faceted 3D relic crystal artifact",
        icon: Gem,
      },
    ],
  },
  {
    group: "Furniture",
    items: [
      {
        id: "explore-chair",
        label: "Lounge Chair",
        archetype: "chair",
        prompt: "Create a modern designer 3D lounge chair",
        icon: Sofa,
      },
      {
        id: "explore-sofa",
        label: "Modern Sofa",
        archetype: "sofa",
        prompt: "Create a modern 3D sofa with cushions and walnut legs",
        icon: Sofa,
      },
      {
        id: "explore-table",
        label: "Modern Table",
        archetype: "table",
        prompt: "Create a sleek minimalist 3D modern table",
        icon: Box,
      },
    ],
  },
  {
    group: "Objects & Music",
    items: [
      {
        id: "explore-lamp",
        label: "Designer Lamp",
        archetype: "lamp",
        prompt: "Create a modern architectural 3D designer lamp",
        icon: Lamp,
      },
      {
        id: "explore-guitar",
        label: "Electric Guitar",
        archetype: "guitar",
        prompt: "Create a crimson 3D electric guitar with chrome hardware",
        icon: Music,
      },
    ],
  },
  {
    group: "Nature & Environments",
    items: [
      {
        id: "explore-tree",
        label: "Stylized Tree",
        archetype: "tree",
        prompt: "Create a stylized 3D oak tree environment asset",
        icon: Trees,
      },
    ],
  },
  {
    group: "Image-to-3D",
    items: [
      {
        id: "explore-image-relief",
        label: "Image Relief Mesh",
        archetype: "image-relief",
        prompt: "Image-to-3D relief mesh",
        mode: "image-prompt",
        icon: ImagePlus,
      },
    ],
  },
];

function formatBytes(bytes: number): string {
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

export const ThreeDCreationView: React.FC<ThreeDCreationViewProps> = ({
  initialImageDataUrl,
  pendingIntent,
  onIntentConsumed,
  onOpenProviders,
}) => {
  const [savedAssets, setSavedAssets] = useState<Saved3DAsset[]>([]);
  const [loadingAssets, setLoadingAssets] = useState(false);
  const [exploreOpen, setExploreOpen] = useState(false);
  const [externalPreset, setExternalPreset] = useState<{
    id: string;
    archetype: ThreeArchetypeId;
    prompt: string;
    mode?: "text" | "angel" | "image-prompt";
  } | null>(null);
  const [externalOpenAsset, setExternalOpenAsset] = useState<{
    id: string;
    asset: Saved3DAsset;
  } | null>(null);
  const viewerRef = useRef<HTMLDivElement | null>(null);

  const loadAssets = useCallback(async () => {
    setLoadingAssets(true);
    try {
      const resp = await fetch("/api/creative/assets?kind=3d", {
        headers: getAuthHeaders(),
      });
      if (!resp.ok) return;
      const data = (await resp.json()) as { assets?: Saved3DAsset[] };
      setSavedAssets(data.assets ?? []);
    } catch {
      // silent
    } finally {
      setLoadingAssets(false);
    }
  }, []);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  const handleSelectCategory = (cat: ThreeDCategoryCard) => {
    setExternalPreset({
      id: `preset-${cat.id}-${Date.now()}`,
      archetype: cat.archetype,
      prompt: cat.prompt,
      mode: cat.mode,
    });
    viewerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleOpenAsset = (asset: Saved3DAsset) => {
    setExternalOpenAsset({
      id: `open-${asset.id}-${Date.now()}`,
      asset,
    });
    viewerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleReusePrompt = (asset: Saved3DAsset) => {
    setExternalPreset({
      id: `reuse-${asset.id}-${Date.now()}`,
      archetype: "eagle",
      prompt: asset.prompt || asset.title,
      mode: "text",
    });
    viewerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleDeleteAsset = async (id: string) => {
    await fetch(`/api/creative/assets/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    }).catch(() => {});
    void loadAssets();
  };

  return (
    <div
      data-testid="three-d-creation-view"
      className="flex flex-1 flex-col overflow-y-auto bg-black p-4 sm:p-6 text-neutral-100"
    >
      <div className="mx-auto w-full max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-white">
            3D Creation
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="explore-3d-creations-btn"
              onClick={() => setExploreOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white px-3 py-2 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
            >
              <Compass className="h-3.5 w-3.5" />
              <span>Explore 3D Creations</span>
            </button>
            {onOpenProviders && (
              <button
                type="button"
                onClick={onOpenProviders}
                className="rounded-xl border border-white/15 bg-[#0b0e14] px-3.5 py-2 text-xs font-medium text-white hover:border-sky-400/60 cursor-pointer"
              >
                3D Providers
              </button>
            )}
          </div>
        </div>

        {/* A. Top Section — Horizontal 3D Creation Gallery */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm sm:text-base font-semibold text-white">
              3D Creation Gallery
            </h2>
          </div>

          <div
            className="flex gap-3 overflow-x-auto pb-2 no-scrollbar snap-x snap-mandatory"
            style={{ WebkitOverflowScrolling: "touch" }}
          >
            {THREE_D_CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleSelectCategory(cat)}
                  className={`snap-start shrink-0 w-[168px] sm:w-[190px] rounded-2xl border border-white/10 bg-gradient-to-br ${cat.gradient} p-3.5 text-left hover:border-white/35 transition-all cursor-pointer`}
                >
                  <div className="flex flex-col justify-between min-h-[100px]">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-black/45">
                      <Icon className={`h-4.5 w-4.5 ${cat.accent}`} />
                    </span>
                    <div className="mt-3">
                      <div className="text-xs sm:text-[13px] font-semibold text-white">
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

        {/* Live Interactive Three.js 3D Viewer & Creator */}
        <div ref={viewerRef}>
          <ThreeAssetStudio
            initialImageDataUrl={initialImageDataUrl}
            pendingIntent={pendingIntent}
            onIntentConsumed={onIntentConsumed}
            onOpenProviders={onOpenProviders}
            externalPreset={externalPreset}
            externalOpenAsset={externalOpenAsset}
            onLibraryChanged={() => void loadAssets()}
            hideInternalLibraryTab
          />
        </div>

        {/* B. Scroll Down — Generated 3D Models */}
        <section className="space-y-3" data-testid="my-generated-3d-section">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm sm:text-base font-semibold text-white">
              Generated 3D Models ({savedAssets.length})
            </h2>
          </div>

          {loadingAssets && savedAssets.length === 0 ? (
            <div className="flex items-center justify-center rounded-2xl border border-white/10 bg-[#0b0e14] p-8 text-xs text-neutral-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-white" />
              <span>Loading saved 3D models...</span>
            </div>
          ) : savedAssets.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#0b0e14] p-10 text-center space-y-2">
              <Box className="mx-auto h-7 w-7 text-neutral-500" />
              <p className="text-sm text-neutral-300">No saved 3D models yet.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {savedAssets.map((asset) => {
                const canOpenInViewer = asset.format === "glb" || asset.format === "gltf";
                return (
                  <div
                    key={asset.id}
                    className="rounded-2xl border border-white/10 bg-[#0b0e14] p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/10 text-sky-300">
                          <Box className="h-5 w-5" />
                        </span>
                        <span className="rounded-md border border-white/15 bg-black px-2 py-0.5 text-[10px] font-mono uppercase text-white">
                          .{asset.format}
                        </span>
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-white truncate">
                          {asset.title}
                        </div>
                        <p className="mt-0.5 text-xs text-neutral-400 line-clamp-2">
                          {asset.prompt}
                        </p>
                      </div>
                      <div className="text-[10px] font-mono text-neutral-500">
                        {formatDate(asset.createdAt)} · {formatBytes(asset.sizeBytes)} ·{" "}
                        {asset.isProceduralFallback ? "Local PBR" : asset.providerUsed}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-white/8 pt-2.5">
                      <div className="flex items-center gap-1.5">
                        {canOpenInViewer && (
                          <button
                            type="button"
                            onClick={() => handleOpenAsset(asset)}
                            className="rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                          >
                            Open 3D
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleReusePrompt(asset)}
                          className="rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] text-neutral-200 hover:bg-white/10 cursor-pointer"
                        >
                          Reuse
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <a
                          href={asset.fileUrl}
                          download={`${asset.id}.${asset.format}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1.5 text-[11px] text-white hover:bg-white/10"
                        >
                          <Download className="h-3 w-3" />
                          <span>.{asset.format.toUpperCase()}</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleDeleteAsset(asset.id)}
                          aria-label="Delete 3D model"
                          className="rounded-lg border border-white/10 p-1.5 text-neutral-400 hover:border-rose-500/40 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Compact Scrollable Explore 3D Creations Modal */}
      {exploreOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4"
          onClick={() => setExploreOpen(false)}
        >
          <div
            data-testid="explore-3d-modal"
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[82vh] w-full max-w-md flex-col rounded-2xl border border-white/15 bg-[#0b0e14] shadow-[0_20px_60px_rgba(0,0,0,0.85)] overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <h2 className="font-display text-sm sm:text-base font-semibold text-white">
                Explore 3D Creations
              </h2>
              <button
                type="button"
                onClick={() => setExploreOpen(false)}
                aria-label="Close explore list"
                className="rounded-lg p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div
              className="flex-1 overflow-y-auto p-3 space-y-4"
              style={{ WebkitOverflowScrolling: "touch" }}
            >
              {EXPLORE_3D_GROUPS.map((section) => (
                <div key={section.group} className="space-y-1.5">
                  <div className="px-2 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                    {section.group}
                  </div>
                  <div className="space-y-1">
                    {section.items.map((item) => {
                      const ItemIcon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-testid={item.id}
                          onClick={() => {
                            setExploreOpen(false);
                            setExternalPreset({
                              id: `explore-${item.id}-${Date.now()}`,
                              archetype: item.archetype,
                              prompt: item.prompt,
                              mode: item.mode,
                            });
                            viewerRef.current?.scrollIntoView({
                              behavior: "smooth",
                              block: "start",
                            });
                          }}
                          className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/8 bg-black/60 px-3 py-2.5 text-left hover:border-white/25 hover:bg-white/8 active:bg-white/12 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#14171f] text-white">
                              <ItemIcon className="h-4 w-4" />
                            </span>
                            <span className="text-xs sm:text-[13px] font-medium text-white truncate">
                              {item.label}
                            </span>
                          </div>
                          <ChevronRight className="h-4 w-4 shrink-0 text-neutral-500" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
