import type { AnimationQualityTier } from "../types/aether";

export type HologramPresetId =
  | "blue"
  | "white"
  | "red"
  | "purple"
  | "cyan"
  | "golden"
  | "green"
  | "rainbow"
  | "custom";

export type HologramAnimationStyle =
  | "calm"
  | "pulse"
  | "orbital"
  | "wave"
  | "aurora"
  | "rainbow";

export type HologramTarget = "aeris" | "core" | "both";

export interface HologramThemePreset {
  id: HologramPresetId;
  label: string;
  coreHex: string;
  auraHex: string;
  ringHex: string;
  particleHex: string;
  waveHex: string;
  swatchGradient: string;
}

export const HOLOGRAM_THEME_PRESETS: readonly HologramThemePreset[] = [
  {
    id: "blue",
    label: "Blue",
    coreHex: "#38bdf8",
    auraHex: "#bae6fd",
    ringHex: "#60a5fa",
    particleHex: "#e0f2fe",
    waveHex: "#38bdf8",
    swatchGradient: "linear-gradient(135deg, #0284c7, #38bdf8, #e0f2fe)",
  },
  {
    id: "white",
    label: "White",
    coreHex: "#f8fafc",
    auraHex: "#e2e8f0",
    ringHex: "#cbd5e1",
    particleHex: "#ffffff",
    waveHex: "#f1f5f9",
    swatchGradient: "linear-gradient(135deg, #cbd5e1, #f8fafc, #ffffff)",
  },
  {
    id: "red",
    label: "Red",
    coreHex: "#ef4444",
    auraHex: "#fca5a5",
    ringHex: "#f87171",
    particleHex: "#fee2e2",
    waveHex: "#dc2626",
    swatchGradient: "linear-gradient(135deg, #991b1b, #ef4444, #fca5a5)",
  },
  {
    id: "purple",
    label: "Purple",
    coreHex: "#a855f7",
    auraHex: "#d8b4fe",
    ringHex: "#c084fc",
    particleHex: "#f3e8ff",
    waveHex: "#7c3aed",
    swatchGradient: "linear-gradient(135deg, #6b21a8, #a855f7, #e9d5ff)",
  },
  {
    id: "cyan",
    label: "Cyan",
    coreHex: "#06b6d4",
    auraHex: "#67e8f9",
    ringHex: "#22d3ee",
    particleHex: "#cffafe",
    waveHex: "#0891b2",
    swatchGradient: "linear-gradient(135deg, #0e7490, #06b6d4, #a5f3fc)",
  },
  {
    id: "golden",
    label: "Golden",
    coreHex: "#f59e0b",
    auraHex: "#fde68a",
    ringHex: "#fbbf24",
    particleHex: "#fef3c7",
    waveHex: "#d97706",
    swatchGradient: "linear-gradient(135deg, #92400e, #f59e0b, #fef08a)",
  },
  {
    id: "green",
    label: "Green",
    coreHex: "#10b981",
    auraHex: "#6ee7b7",
    ringHex: "#34d399",
    particleHex: "#d1fae5",
    waveHex: "#059669",
    swatchGradient: "linear-gradient(135deg, #047857, #10b981, #a7f3d0)",
  },
  {
    id: "rainbow",
    label: "Rainbow",
    coreHex: "#38bdf8",
    auraHex: "#c084fc",
    ringHex: "#34d399",
    particleHex: "#fde68a",
    waveHex: "#60a5fa",
    swatchGradient:
      "linear-gradient(135deg, #38bdf8, #a855f7, #f472b6, #f59e0b, #10b981)",
  },
  {
    id: "custom",
    label: "Custom",
    coreHex: "#38bdf8",
    auraHex: "#93c5fd",
    ringHex: "#a78bfa",
    particleHex: "#e0f2fe",
    waveHex: "#38bdf8",
    swatchGradient:
      "conic-gradient(from 0deg, #38bdf8, #a855f7, #f59e0b, #10b981, #38bdf8)",
  },
];

export const HOLOGRAM_ANIMATION_STYLES: ReadonlyArray<{
  id: HologramAnimationStyle;
  label: string;
}> = [
  { id: "calm", label: "Calm" },
  { id: "pulse", label: "Pulse" },
  { id: "orbital", label: "Orbital" },
  { id: "wave", label: "Wave" },
  { id: "aurora", label: "Aurora" },
  { id: "rainbow", label: "Rainbow" },
];

export interface BaseHologramLayerConfig {
  preset: HologramPresetId;
  coreColor: string;
  auraColor: string;
  ringColor: string;
  particleColor: string;
  waveColor: string;
  animationStyle: HologramAnimationStyle;
  animationSpeed: number; // 0.3 .. 2.5
  glowIntensity: number; // 0.3 .. 2.0
  colorTransitionSpeed: number; // 0.2 .. 3.0
  autoCycle: boolean;
  paused: boolean;
  stopped: boolean;
  particleSpeed: number; // 0.3 .. 2.5
  particleDensity: number; // 0.3 .. 1.6
}

export interface TimedHologramOverride {
  startedAt: number;
  expiresAt: number;
  durationMinutes: number;
  previous: BaseHologramLayerConfig;
}

export interface HologramLayerState extends BaseHologramLayerConfig {
  override: TimedHologramOverride | null;
}

export interface HologramVisualSettings {
  aeris: HologramLayerState;
  core: HologramLayerState;
  quality?: AnimationQualityTier;
}

export const HOLOGRAM_THEME_STORAGE_KEY = "aether-hologram-theme-v1";

export function getPresetById(preset: HologramPresetId): HologramThemePreset {
  return (
    HOLOGRAM_THEME_PRESETS.find((p) => p.id === preset) ??
    HOLOGRAM_THEME_PRESETS[0]
  );
}

export function isValidHexColor(val: unknown): val is string {
  return typeof val === "string" && /^#[0-9a-fA-F]{6}$/.test(val.trim());
}

export function normalizeHexColor(val: unknown, fallback: string): string {
  if (typeof val !== "string") return fallback;
  const trimmed = val.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function createDefaultAerisBase(): BaseHologramLayerConfig {
  return {
    preset: "blue",
    coreColor: "#38bdf8",
    auraColor: "#bae6fd",
    ringColor: "#60a5fa",
    particleColor: "#e0f2fe",
    waveColor: "#7dd3fc",
    animationStyle: "aurora",
    animationSpeed: 1.0,
    glowIntensity: 1.0,
    colorTransitionSpeed: 0.75,
    autoCycle: false,
    paused: false,
    stopped: false,
    particleSpeed: 1.0,
    particleDensity: 1.0,
  };
}

export function createDefaultCoreBase(): BaseHologramLayerConfig {
  return {
    preset: "blue",
    coreColor: "#38bdf8",
    auraColor: "#e0f2fe",
    ringColor: "#60a5fa",
    particleColor: "#bae6fd",
    waveColor: "#38bdf8",
    animationStyle: "orbital",
    animationSpeed: 1.0,
    glowIntensity: 1.0,
    colorTransitionSpeed: 0.65,
    autoCycle: false,
    paused: false,
    stopped: false,
    particleSpeed: 1.0,
    particleDensity: 1.0,
  };
}

export const DEFAULT_HOLOGRAM_VISUAL_SETTINGS: HologramVisualSettings = {
  aeris: { ...createDefaultAerisBase(), override: null },
  core: { ...createDefaultCoreBase(), override: null },
};

export function stripOverride(layer: HologramLayerState): BaseHologramLayerConfig {
  return {
    preset: layer.preset,
    coreColor: layer.coreColor,
    auraColor: layer.auraColor,
    ringColor: layer.ringColor,
    particleColor: layer.particleColor,
    waveColor: layer.waveColor,
    animationStyle: layer.animationStyle,
    animationSpeed: layer.animationSpeed,
    glowIntensity: layer.glowIntensity,
    colorTransitionSpeed: layer.colorTransitionSpeed,
    autoCycle: layer.autoCycle,
    paused: layer.paused,
    stopped: layer.stopped,
    particleSpeed: layer.particleSpeed,
    particleDensity: layer.particleDensity,
  };
}

function sanitizeBase(
  raw: unknown,
  fallback: BaseHologramLayerConfig
): BaseHologramLayerConfig {
  if (!raw || typeof raw !== "object") return { ...fallback };
  const r = raw as Partial<BaseHologramLayerConfig>;
  const validPresets = new Set<string>(HOLOGRAM_THEME_PRESETS.map((p) => p.id));
  const validStyles = new Set<string>(HOLOGRAM_ANIMATION_STYLES.map((s) => s.id));
  const preset: HologramPresetId =
    typeof r.preset === "string" && validPresets.has(r.preset)
      ? (r.preset as HologramPresetId)
      : fallback.preset;
  const animationStyle: HologramAnimationStyle =
    typeof r.animationStyle === "string" && validStyles.has(r.animationStyle)
      ? (r.animationStyle as HologramAnimationStyle)
      : fallback.animationStyle;
  return {
    preset,
    coreColor: normalizeHexColor(r.coreColor, fallback.coreColor),
    auraColor: normalizeHexColor(r.auraColor, fallback.auraColor),
    ringColor: normalizeHexColor(r.ringColor, fallback.ringColor),
    particleColor: normalizeHexColor(r.particleColor, fallback.particleColor),
    waveColor: normalizeHexColor(r.waveColor, fallback.waveColor),
    animationStyle,
    animationSpeed: clampNum(r.animationSpeed, 0.3, 2.5, fallback.animationSpeed),
    glowIntensity: clampNum(r.glowIntensity, 0.3, 2.0, fallback.glowIntensity),
    colorTransitionSpeed: clampNum(
      r.colorTransitionSpeed,
      0.2,
      3.0,
      fallback.colorTransitionSpeed
    ),
    autoCycle: typeof r.autoCycle === "boolean" ? r.autoCycle : fallback.autoCycle,
    paused: typeof r.paused === "boolean" ? r.paused : fallback.paused,
    stopped: typeof r.stopped === "boolean" ? r.stopped : fallback.stopped,
    particleSpeed: clampNum(r.particleSpeed, 0.3, 2.5, fallback.particleSpeed),
    particleDensity: clampNum(r.particleDensity, 0.3, 1.6, fallback.particleDensity),
  };
}

function sanitizeLayer(
  raw: unknown,
  fallback: BaseHologramLayerConfig,
  nowMs = Date.now()
): HologramLayerState {
  if (!raw || typeof raw !== "object") return { ...fallback, override: null };
  const r = raw as Partial<HologramLayerState>;
  const base = sanitizeBase(r, fallback);
  if (r.override && typeof r.override === "object") {
    const ov = r.override;
    const expiresAt = Number(ov.expiresAt);
    const startedAt = Number(ov.startedAt);
    const durationMinutes = Number(ov.durationMinutes);
    const previous = sanitizeBase(ov.previous, fallback);
    if (
      Number.isFinite(expiresAt) &&
      Number.isFinite(startedAt) &&
      Number.isFinite(durationMinutes) &&
      durationMinutes > 0
    ) {
      // Automatically restore previous state if override already expired while app was closed.
      if (nowMs >= expiresAt) {
        return { ...previous, override: null };
      }
      return {
        ...base,
        override: {
          startedAt,
          expiresAt,
          durationMinutes,
          previous,
        },
      };
    }
  }
  return { ...base, override: null };
}

export function reconcileExpiredOverrides(
  settings: HologramVisualSettings,
  nowMs = Date.now()
): { next: HologramVisualSettings; restored: boolean; restoredTargets: Array<"aeris" | "core"> } {
  let restored = false;
  const restoredTargets: Array<"aeris" | "core"> = [];
  let nextAeris = settings.aeris;
  let nextCore = settings.core;

  if (settings.aeris.override && nowMs >= settings.aeris.override.expiresAt) {
    nextAeris = { ...settings.aeris.override.previous, override: null };
    restored = true;
    restoredTargets.push("aeris");
  }
  if (settings.core.override && nowMs >= settings.core.override.expiresAt) {
    nextCore = { ...settings.core.override.previous, override: null };
    restored = true;
    restoredTargets.push("core");
  }

  if (!restored) {
    return { next: settings, restored: false, restoredTargets };
  }
  return {
    next: { ...settings, aeris: nextAeris, core: nextCore },
    restored: true,
    restoredTargets,
  };
}

export function applyPresetToLayer(
  layer: HologramLayerState,
  preset: HologramPresetId,
  options?: {
    customColor?: string;
    animationStyle?: HologramAnimationStyle;
    durationMinutes?: number | null;
    nowMs?: number;
  }
): HologramLayerState {
  const nowMs = options?.nowMs ?? Date.now();
  const def = getPresetById(preset);
  const customHex =
    preset === "custom" && isValidHexColor(options?.customColor)
      ? options!.customColor.toLowerCase()
      : undefined;

  // Preserve original pre-override theme when stacking temporary overrides so restoration
  // returns to the user's true base theme.
  const baseToRestore = layer.override ? layer.override.previous : stripOverride(layer);
  const isRainbow = preset === "rainbow";

  const nextBase: BaseHologramLayerConfig = {
    ...stripOverride(layer),
    preset,
    coreColor: customHex ?? def.coreHex,
    auraColor: customHex ?? def.auraHex,
    ringColor: customHex ?? def.ringHex,
    particleColor: customHex ?? def.particleHex,
    waveColor: customHex ?? def.waveHex,
    animationStyle:
      options?.animationStyle ?? (isRainbow ? "rainbow" : layer.animationStyle === "rainbow" ? "orbital" : layer.animationStyle),
    autoCycle: isRainbow ? true : preset === "custom" ? false : false,
    paused: false,
    stopped: false,
  };

  if (options?.durationMinutes && options.durationMinutes > 0) {
    const durationMs = Math.round(options.durationMinutes * 60_000);
    return {
      ...nextBase,
      override: {
        startedAt: nowMs,
        expiresAt: nowMs + durationMs,
        durationMinutes: options.durationMinutes,
        previous: baseToRestore,
      },
    };
  }

  return {
    ...nextBase,
    override: null,
  };
}

export function restorePreviousLayerTheme(layer: HologramLayerState): HologramLayerState {
  if (!layer.override) {
    return layer;
  }
  return {
    ...layer.override.previous,
    override: null,
  };
}

export function resetLayerToDefault(
  which: "aeris" | "core"
): HologramLayerState {
  const base =
    which === "aeris" ? createDefaultAerisBase() : createDefaultCoreBase();
  return { ...base, override: null };
}

export function loadHologramVisualSettings(nowMs = Date.now()): HologramVisualSettings {
  if (typeof window === "undefined") return DEFAULT_HOLOGRAM_VISUAL_SETTINGS;
  try {
    const raw = window.localStorage.getItem(HOLOGRAM_THEME_STORAGE_KEY);
    if (!raw) return DEFAULT_HOLOGRAM_VISUAL_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<HologramVisualSettings>;
    const aeris = sanitizeLayer(parsed.aeris, createDefaultAerisBase(), nowMs);
    const core = sanitizeLayer(parsed.core, createDefaultCoreBase(), nowMs);
    return { aeris, core };
  } catch {
    return DEFAULT_HOLOGRAM_VISUAL_SETTINGS;
  }
}

export function saveHologramVisualSettings(settings: HologramVisualSettings): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(
      HOLOGRAM_THEME_STORAGE_KEY,
      JSON.stringify(settings)
    );
    return true;
  } catch {
    return false;
  }
}

export function formatRemainingDuration(expiresAt: number, nowMs = Date.now()): string {
  const remainingMs = Math.max(0, expiresAt - nowMs);
  if (remainingMs <= 0) return "expired";
  const totalSec = Math.ceil(remainingMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  if (mins > 0) {
    return secs > 0 && mins < 5 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  return `${secs}s`;
}

export function formatDurationLabel(minutes: number): string {
  if (minutes >= 60 && minutes % 60 === 0) {
    const hrs = minutes / 60;
    return hrs === 1 ? "1 hour" : `${hrs} hours`;
  }
  if (minutes < 1) {
    return `${Math.round(minutes * 60)} seconds`;
  }
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}

export interface RGBTriple {
  r: number;
  g: number;
  b: number;
}

function hexToRgb01(hex: string, out: RGBTriple): void {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  const num = parseInt(clean, 16);
  if (!Number.isFinite(num)) {
    out.r = 0.22;
    out.g = 0.74;
    out.b = 0.97;
    return;
  }
  out.r = ((num >> 16) & 255) / 255;
  out.g = ((num >> 8) & 255) / 255;
  out.b = (num & 255) / 255;
}

function hslToRgb01(h: number, s: number, l: number, out: RGBTriple): void {
  const hh = ((h % 1) + 1) % 1;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hh * 6) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  const sector = Math.floor(hh * 6);
  if (sector === 0) { r = c; g = x; }
  else if (sector === 1) { r = x; g = c; }
  else if (sector === 2) { g = c; b = x; }
  else if (sector === 3) { g = x; b = c; }
  else if (sector === 4) { r = x; b = c; }
  else { r = c; b = x; }
  out.r = r + m;
  out.g = g + m;
  out.b = b + m;
}

export interface ThreeColorLike {
  setRGB(r: number, g: number, b: number): unknown;
}

const _tmpCore: RGBTriple = { r: 0, g: 0, b: 0 };
const _tmpAura: RGBTriple = { r: 0, g: 0, b: 0 };
const _tmpRing: RGBTriple = { r: 0, g: 0, b: 0 };
const _tmpPart: RGBTriple = { r: 0, g: 0, b: 0 };

/**
 * Zero-allocation color sampler for Three.js render loops.
 * Supports static themes, custom hex colors, rainbow cycling, and calm automatic cycling.
 */
export function sampleHologramPalette(
  layer: BaseHologramLayerConfig,
  elapsedSec: number,
  outCore: ThreeColorLike,
  outAura: ThreeColorLike,
  outRing: ThreeColorLike,
  outParticle: ThreeColorLike
): void {
  const speed = Math.max(0.2, Math.min(3.0, layer.colorTransitionSpeed));
  const isRainbow =
    layer.preset === "rainbow" || layer.animationStyle === "rainbow";

  if (isRainbow && !layer.stopped) {
    const hue = (elapsedSec * 0.08 * speed) % 1;
    // Balanced saturation/lightness so rainbow stays futuristic and never harshly flashes
    hslToRgb01(hue, 0.78, 0.6, _tmpCore);
    hslToRgb01((hue + 0.14) % 1, 0.72, 0.72, _tmpAura);
    hslToRgb01((hue + 0.28) % 1, 0.8, 0.64, _tmpRing);
    hslToRgb01((hue + 0.5) % 1, 0.68, 0.8, _tmpPart);
    outCore.setRGB(_tmpCore.r, _tmpCore.g, _tmpCore.b);
    outAura.setRGB(_tmpAura.r, _tmpAura.g, _tmpAura.b);
    outRing.setRGB(_tmpRing.r, _tmpRing.g, _tmpRing.b);
    outParticle.setRGB(_tmpPart.r, _tmpPart.g, _tmpPart.b);
    return;
  }

  if (layer.autoCycle && !layer.stopped) {
    // Gentle curated hue drift across cool/warm futuristic palettes
    const palette: readonly HologramPresetId[] = [
      "blue",
      "cyan",
      "purple",
      "white",
      "golden",
      "green",
    ];
    const phase = (elapsedSec * 0.16 * speed) % palette.length;
    const idxA = Math.floor(phase) % palette.length;
    const idxB = (idxA + 1) % palette.length;
    const frac = phase - Math.floor(phase);
    const t = frac * frac * (3 - 2 * frac); // smoothstep

    const pA = getPresetById(palette[idxA]);
    const pB = getPresetById(palette[idxB]);
    hexToRgb01(pA.coreHex, _tmpCore);
    hexToRgb01(pB.coreHex, _tmpAura);
    outCore.setRGB(
      _tmpCore.r + (_tmpAura.r - _tmpCore.r) * t,
      _tmpCore.g + (_tmpAura.g - _tmpCore.g) * t,
      _tmpCore.b + (_tmpAura.b - _tmpCore.b) * t
    );

    hexToRgb01(pA.auraHex, _tmpCore);
    hexToRgb01(pB.auraHex, _tmpAura);
    outAura.setRGB(
      _tmpCore.r + (_tmpAura.r - _tmpCore.r) * t,
      _tmpCore.g + (_tmpAura.g - _tmpCore.g) * t,
      _tmpCore.b + (_tmpAura.b - _tmpCore.b) * t
    );

    hexToRgb01(pA.ringHex, _tmpCore);
    hexToRgb01(pB.ringHex, _tmpRing);
    outRing.setRGB(
      _tmpCore.r + (_tmpRing.r - _tmpCore.r) * t,
      _tmpCore.g + (_tmpRing.g - _tmpCore.g) * t,
      _tmpCore.b + (_tmpRing.b - _tmpCore.b) * t
    );

    hexToRgb01(pA.particleHex, _tmpCore);
    hexToRgb01(pB.particleHex, _tmpPart);
    outParticle.setRGB(
      _tmpCore.r + (_tmpPart.r - _tmpCore.r) * t,
      _tmpCore.g + (_tmpPart.g - _tmpCore.g) * t,
      _tmpCore.b + (_tmpPart.b - _tmpCore.b) * t
    );
    return;
  }

  hexToRgb01(layer.coreColor, _tmpCore);
  hexToRgb01(layer.auraColor, _tmpAura);
  hexToRgb01(layer.ringColor, _tmpRing);
  hexToRgb01(layer.particleColor, _tmpPart);
  outCore.setRGB(_tmpCore.r, _tmpCore.g, _tmpCore.b);
  outAura.setRGB(_tmpAura.r, _tmpAura.g, _tmpAura.b);
  outRing.setRGB(_tmpRing.r, _tmpRing.g, _tmpRing.b);
  outParticle.setRGB(_tmpPart.r, _tmpPart.g, _tmpPart.b);
}

export interface AutoChoreographyFrame {
  modeIndex: number;
  ringSpeedFactor: number;
  pulseDepthFactor: number;
  hoverAmplitude: number;
  swayOffsetX: number;
  swayTiltZ: number;
  scanSpeedFactor: number;
  glowBreathFactor: number;
  hueDriftAmount: number;
}

/**
 * Zero-allocation 4-mode automatic choreography engine.
 * Smoothly cross-fades across 4 distinct motion moods every ~16s using cosine blending
 * so neither AERIS Hologram nor AETHER Core ever repeats a single rigid loop.
 */
export function sampleAutoChoreography(
  target: "aeris" | "core",
  elapsedSec: number,
  speedScale: number,
  out: AutoChoreographyFrame
): void {
  const rate = Math.max(0.25, Math.min(2.5, speedScale));
  const cyclePeriodSec = target === "aeris" ? 16 : 15;
  const phaseRaw = ((elapsedSec * rate) / cyclePeriodSec) % 4;
  const modeA = Math.floor(phaseRaw) % 4;
  const modeB = (modeA + 1) % 4;
  const frac = phaseRaw - Math.floor(phaseRaw);
  // Smooth cosine ease over the transition window so every shift feels natural and fluid
  const blend = 0.5 - 0.5 * Math.cos(Math.PI * frac);

  const ringTable =
    target === "aeris"
      ? [0.92, 1.38, 1.65, 1.1]
      : [1.0, 0.78, 1.48, 1.24];
  const pulseTable =
    target === "aeris"
      ? [0.9, 1.32, 1.05, 1.45]
      : [0.95, 1.45, 1.12, 1.55];
  const scanTable =
    target === "aeris"
      ? [0.85, 1.35, 1.55, 1.08]
      : [0.92, 1.22, 1.5, 1.34];
  const glowTable =
    target === "aeris"
      ? [0.95, 1.12, 1.04, 1.18]
      : [0.96, 1.18, 1.06, 1.22];

  const inv = 1 - blend;
  out.modeIndex = blend < 0.5 ? modeA : modeB;
  out.ringSpeedFactor = ringTable[modeA] * inv + ringTable[modeB] * blend;
  out.pulseDepthFactor = pulseTable[modeA] * inv + pulseTable[modeB] * blend;
  out.scanSpeedFactor = scanTable[modeA] * inv + scanTable[modeB] * blend;
  out.glowBreathFactor = glowTable[modeA] * inv + glowTable[modeB] * blend;

  const t = elapsedSec * rate;
  if (target === "aeris") {
    out.hoverAmplitude = 0.025 + 0.015 * Math.sin(t * 0.42);
    out.swayOffsetX =
      Math.sin(t * 0.37) * 0.026 * (modeA === 0 || modeB === 0 ? 1.0 : 0.45) +
      Math.sin(t * 0.71) * 0.01;
    out.swayTiltZ =
      Math.sin(t * 0.29) * 0.032 + Math.cos(t * 0.53) * 0.014;
    out.hueDriftAmount = 0.1 + 0.08 * Math.sin(t * 0.23);
  } else {
    out.hoverAmplitude = 0.018 + 0.012 * Math.cos(t * 0.51);
    out.swayOffsetX = Math.sin(t * 0.44) * 0.018 + Math.cos(t * 0.67) * 0.008;
    out.swayTiltZ = Math.sin(t * 0.33) * 0.042 + Math.cos(t * 0.61) * 0.018;
    out.hueDriftAmount = 0.12 + 0.08 * Math.cos(t * 0.27);
  }
}
