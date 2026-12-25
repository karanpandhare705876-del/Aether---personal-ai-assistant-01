export type AppThemeMode = "dark" | "light";

export interface AppDisplaySettings {
  theme: AppThemeMode;
  /** Root UI scale factor (0.85 to 1.30, default 1.0 = 100%). */
  displayScale: number;
  /** 3D Core / Hologram visual brightness (0.40 to 1.60, default 1.0 = 100%). */
  hologramBrightness: number;
  /** Whether the 3D AETHER Core / AERIS Hologram stage visual is visible. */
  hologramVisible: boolean;
  /** Optional user override to minimize UI and hologram motion. */
  reducedMotion?: boolean;
}

export const DISPLAY_SETTINGS_STORAGE_KEY = "aether-display-settings-v1";
export const DISPLAY_SCALE_MIN = 0.85;
export const DISPLAY_SCALE_MAX = 1.3;
export const DISPLAY_SCALE_STEP = 0.1;

export const HOLOGRAM_BRIGHTNESS_MIN = 0.4;
export const HOLOGRAM_BRIGHTNESS_MAX = 1.6;
export const HOLOGRAM_BRIGHTNESS_STEP = 0.15;

export const DEFAULT_DISPLAY_SETTINGS: AppDisplaySettings = {
  theme: "dark",
  displayScale: 1,
  hologramBrightness: 1,
  hologramVisible: true,
  reducedMotion: false,
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function clampDisplayScale(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_DISPLAY_SETTINGS.displayScale;
  return round2(Math.min(DISPLAY_SCALE_MAX, Math.max(DISPLAY_SCALE_MIN, val)));
}

export function clampHologramBrightness(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_DISPLAY_SETTINGS.hologramBrightness;
  return round2(
    Math.min(HOLOGRAM_BRIGHTNESS_MAX, Math.max(HOLOGRAM_BRIGHTNESS_MIN, val))
  );
}

export function normalizeDisplaySettings(
  raw?: Partial<AppDisplaySettings> | null
): AppDisplaySettings {
  const theme: AppThemeMode = raw?.theme === "light" ? "light" : "dark";
  return {
    theme,
    displayScale: clampDisplayScale(
      typeof raw?.displayScale === "number"
        ? raw.displayScale
        : DEFAULT_DISPLAY_SETTINGS.displayScale
    ),
    hologramBrightness: clampHologramBrightness(
      typeof raw?.hologramBrightness === "number"
        ? raw.hologramBrightness
        : DEFAULT_DISPLAY_SETTINGS.hologramBrightness
    ),
    hologramVisible:
      typeof raw?.hologramVisible === "boolean"
        ? raw.hologramVisible
        : DEFAULT_DISPLAY_SETTINGS.hologramVisible,
    reducedMotion:
      typeof raw?.reducedMotion === "boolean"
        ? raw.reducedMotion
        : DEFAULT_DISPLAY_SETTINGS.reducedMotion,
  };
}

export function loadDisplaySettings(): AppDisplaySettings {
  if (typeof window === "undefined") return { ...DEFAULT_DISPLAY_SETTINGS };
  try {
    const raw = window.localStorage.getItem(DISPLAY_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DISPLAY_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppDisplaySettings>;
    return normalizeDisplaySettings(parsed);
  } catch {
    return { ...DEFAULT_DISPLAY_SETTINGS };
  }
}

export function saveDisplaySettings(next: AppDisplaySettings): AppDisplaySettings {
  const normalized = normalizeDisplaySettings(next);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        DISPLAY_SETTINGS_STORAGE_KEY,
        JSON.stringify(normalized)
      );
    } catch {
      // Ignore storage failures
    }
  }
  applyAppDisplaySettings(normalized);
  return normalized;
}

export function applyAppDisplaySettings(settings: AppDisplaySettings): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const isDark = settings.theme === "dark";
  root.classList.toggle("dark", isDark);
  root.classList.toggle("light-theme", !isDark);
  root.dataset.theme = settings.theme;
  root.style.colorScheme = settings.theme;
  root.style.fontSize = `${Math.round(clampDisplayScale(settings.displayScale) * 100)}%`;
  root.style.setProperty(
    "--aether-hologram-brightness",
    String(clampHologramBrightness(settings.hologramBrightness))
  );
  root.classList.toggle("reduced-motion", Boolean(settings.reducedMotion));
}
