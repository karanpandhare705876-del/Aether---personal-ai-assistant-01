import type { PerformanceSnapshot } from "../types/aether";

export type QualityPreset = "auto" | "high" | "balanced" | "battery";
export type ResolvedQualityTier = "high" | "balanced" | "battery";

export interface QualityRenderProfile {
  tier: ResolvedQualityTier;
  maxDpr: number;
  particleCount: number;
  allowPostGlow: boolean;
  targetFps: number;
}

const QUALITY_STORAGE_KEY = "aether-performance-preset-v1";

export function computeAverageMetric(samples: number[]): number | null {
  const valid = samples.filter((n) => Number.isFinite(n) && n >= 0);
  if (valid.length === 0) return null;
  const sum = valid.reduce((a, b) => a + b, 0);
  return Math.round(sum / valid.length);
}

export function resolveAdaptiveQualityTier(params: {
  preset: QualityPreset;
  currentFps: number;
  hardwareConcurrency?: number;
  deviceMemoryGb?: number;
  prefersReducedMotion?: boolean;
}): ResolvedQualityTier {
  if (params.preset !== "auto") return params.preset;
  if (params.prefersReducedMotion) return "battery";
  if (
    (params.deviceMemoryGb !== undefined && params.deviceMemoryGb <= 2) ||
    (params.hardwareConcurrency !== undefined && params.hardwareConcurrency <= 2)
  ) {
    return "battery";
  }
  if (params.currentFps > 0 && params.currentFps < 28) {
    return "battery";
  }
  if (
    params.currentFps > 0 &&
    params.currentFps < 46
  ) {
    return "balanced";
  }
  if (
    params.deviceMemoryGb !== undefined &&
    params.deviceMemoryGb <= 4
  ) {
    return "balanced";
  }
  return "high";
}

export function getQualityProfileForTier(tier: ResolvedQualityTier): QualityRenderProfile {
  if (tier === "battery") {
    return {
      tier: "battery",
      maxDpr: 1,
      particleCount: 24,
      allowPostGlow: false,
      targetFps: 30,
    };
  }
  if (tier === "balanced") {
    return {
      tier: "balanced",
      maxDpr: 1.5,
      particleCount: 38,
      allowPostGlow: true,
      targetFps: 48,
    };
  }
  return {
    tier: "high",
    maxDpr: 2,
    particleCount: 52,
    allowPostGlow: true,
    targetFps: 60,
  };
}

class PerformanceEngine {
  private startupMs: number | null = null;
  private lastNavigationMs: number | null = null;
  private lastSubmitLatencyMs: number | null = null;
  private lastTtftMs: number | null = null;
  private lastTotalStreamMs: number | null = null;
  private ttftSamples: number[] = [];
  private currentFps = 60;
  private qualityPreset: QualityPreset = "auto";
  private activeAnimationsPaused = false;
  private cacheHits = 0;
  private listeners = new Set<(snap: PerformanceSnapshot) => void>();
  private fpsStarted = false;
  private fpsRafId = 0;

  constructor() {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem(QUALITY_STORAGE_KEY);
        if (
          saved === "auto" ||
          saved === "high" ||
          saved === "balanced" ||
          saved === "battery"
        ) {
          this.qualityPreset = saved;
        }
      } catch {
        // Ignore storage restrictions
      }
    }
  }

  recordStartup(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) return;
    if (this.startupMs === null) {
      this.startupMs = Math.round(ms);
      this.emit();
    }
  }

  recordNavigation(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) return;
    this.lastNavigationMs = Math.round(ms);
    this.emit();
  }

  recordSubmitLatency(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) return;
    this.lastSubmitLatencyMs = Math.round(ms);
    this.emit();
  }

  recordTtft(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) return;
    const rounded = Math.round(ms);
    this.lastTtftMs = rounded;
    this.ttftSamples.push(rounded);
    if (this.ttftSamples.length > 25) {
      this.ttftSamples.shift();
    }
    this.emit();
  }

  recordTotalStream(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) return;
    this.lastTotalStreamMs = Math.round(ms);
    this.emit();
  }

  recordCacheHit(): void {
    this.cacheHits += 1;
    this.emit();
  }

  setAnimationsPaused(paused: boolean): void {
    if (this.activeAnimationsPaused === paused) return;
    this.activeAnimationsPaused = paused;
    this.emit();
  }

  setQualityPreset(preset: QualityPreset): void {
    this.qualityPreset = preset;
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(QUALITY_STORAGE_KEY, preset);
      } catch {
        // Ignore storage failure
      }
    }
    this.emit();
  }

  getQualityProfile(): QualityRenderProfile {
    const snap = this.getSnapshot();
    return getQualityProfileForTier(snap.resolvedTier);
  }

  getSnapshot(): PerformanceSnapshot {
    const nav =
      typeof navigator !== "undefined"
        ? (navigator as Navigator & { deviceMemory?: number })
        : undefined;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const memPerf =
      typeof performance !== "undefined"
        ? (performance as Performance & { memory?: { usedJSHeapSize?: number } })
        : undefined;
    const heapBytes = memPerf?.memory?.usedJSHeapSize;
    const heapUsedMb =
      typeof heapBytes === "number" && heapBytes > 0
        ? Math.round((heapBytes / (1024 * 1024)) * 10) / 10
        : null;

    const resolvedTier = resolveAdaptiveQualityTier({
      preset: this.qualityPreset,
      currentFps: this.currentFps,
      hardwareConcurrency: nav?.hardwareConcurrency,
      deviceMemoryGb: nav?.deviceMemory,
      prefersReducedMotion,
    });

    return {
      startupMs: this.startupMs,
      lastNavigationMs: this.lastNavigationMs,
      lastSubmitLatencyMs: this.lastSubmitLatencyMs,
      lastTtftMs: this.lastTtftMs,
      lastTotalStreamMs: this.lastTotalStreamMs,
      avgTtftMs: computeAverageMetric(this.ttftSamples),
      currentFps: this.currentFps,
      heapUsedMb,
      qualityPreset: this.qualityPreset,
      resolvedTier,
      activeAnimationsPaused: this.activeAnimationsPaused,
      cacheHits: this.cacheHits,
      samplesCount: this.ttftSamples.length,
    };
  }

  subscribe(listener: (snap: PerformanceSnapshot) => void): () => void {
    this.listeners.add(listener);
    this.ensureFpsObserver();
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0 && this.fpsRafId) {
        cancelAnimationFrame(this.fpsRafId);
        this.fpsRafId = 0;
        this.fpsStarted = false;
      }
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const cb of this.listeners) {
      cb(snap);
    }
  }

  private ensureFpsObserver(): void {
    if (
      this.fpsStarted ||
      typeof window === "undefined" ||
      typeof requestAnimationFrame === "undefined"
    ) {
      return;
    }
    this.fpsStarted = true;
    let frameCount = 0;
    let lastWindowStart = performance.now();

    const tick = (now: number) => {
      if (this.listeners.size === 0) {
        this.fpsStarted = false;
        this.fpsRafId = 0;
        return;
      }
      if (document.visibilityState === "visible") {
        frameCount += 1;
      }
      const elapsed = now - lastWindowStart;
      if (elapsed >= 1000) {
        if (document.visibilityState === "visible") {
          this.currentFps = Math.min(120, Math.round((frameCount * 1000) / elapsed));
        }
        frameCount = 0;
        lastWindowStart = now;
        this.emit();
      }
      this.fpsRafId = requestAnimationFrame(tick);
    };

    this.fpsRafId = requestAnimationFrame(tick);
  }
}

export const performanceManager = new PerformanceEngine();
