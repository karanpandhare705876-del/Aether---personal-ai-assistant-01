import assert from "node:assert/strict";
import test from "node:test";
import {
  computeAverageMetric,
  getQualityProfileForTier,
  resolveAdaptiveQualityTier,
} from "./performanceManager.ts";

test("computeAverageMetric handles empty and valid numeric samples", () => {
  assert.equal(computeAverageMetric([]), null);
  assert.equal(computeAverageMetric([Number.NaN, -5]), null);
  assert.equal(computeAverageMetric([100, 200, 300]), 200);
});

test("resolveAdaptiveQualityTier adapts based on preset, hardware, reduced motion, and FPS", () => {
  assert.equal(
    resolveAdaptiveQualityTier({ preset: "high", currentFps: 18 }),
    "high"
  );
  assert.equal(
    resolveAdaptiveQualityTier({
      preset: "auto",
      currentFps: 60,
      prefersReducedMotion: true,
    }),
    "battery"
  );
  assert.equal(
    resolveAdaptiveQualityTier({
      preset: "auto",
      currentFps: 22,
      hardwareConcurrency: 8,
    }),
    "battery"
  );
  assert.equal(
    resolveAdaptiveQualityTier({
      preset: "auto",
      currentFps: 38,
      hardwareConcurrency: 8,
      deviceMemoryGb: 8,
    }),
    "balanced"
  );
  assert.equal(
    resolveAdaptiveQualityTier({
      preset: "auto",
      currentFps: 60,
      hardwareConcurrency: 8,
      deviceMemoryGb: 8,
    }),
    "high"
  );
});

test("getQualityProfileForTier returns monotonically scaled DPR and particle counts", () => {
  const battery = getQualityProfileForTier("battery");
  const balanced = getQualityProfileForTier("balanced");
  const high = getQualityProfileForTier("high");

  assert.ok(battery.maxDpr < balanced.maxDpr && balanced.maxDpr < high.maxDpr);
  assert.ok(
    battery.particleCount < balanced.particleCount &&
      balanced.particleCount < high.particleCount
  );
  assert.equal(battery.allowPostGlow, false);
  assert.equal(high.allowPostGlow, true);
});
