import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type AutoChoreographyFrame,
  DEFAULT_HOLOGRAM_VISUAL_SETTINGS,
  HOLOGRAM_THEME_PRESETS,
  applyPresetToLayer,
  formatDurationLabel,
  formatRemainingDuration,
  isValidHexColor,
  normalizeHexColor,
  reconcileExpiredOverrides,
  resetLayerToDefault,
  restorePreviousLayerTheme,
  sampleAutoChoreography,
  sampleHologramPalette,
} from "./hologramTheme";
import { routeAppCommand } from "./appCommandRouter";

describe("hologramTheme", () => {
  it("contains all required preset themes", () => {
    const ids = new Set(HOLOGRAM_THEME_PRESETS.map((p) => p.id));
    for (const id of ["blue", "white", "red", "purple", "cyan", "golden", "green", "rainbow", "custom"]) {
      assert.ok(ids.has(id as never), `Missing preset: ${id}`);
    }
  });

  it("validates and normalizes hex colors", () => {
    assert.equal(isValidHexColor("#38bdf8"), true);
    assert.equal(isValidHexColor("#fff"), false);
    assert.equal(isValidHexColor("red"), false);
    assert.equal(normalizeHexColor("#0af", "#000000"), "#00aaff");
    assert.equal(normalizeHexColor("invalid", "#38bdf8"), "#38bdf8");
  });

  it("applies timed override for 1 hour and restores previous theme when expired", () => {
    const startMs = 1_700_000_000_000;
    const baseAeris = resetLayerToDefault("aeris");
    const redLayer = applyPresetToLayer(baseAeris, "red", {
      durationMinutes: 60,
      nowMs: startMs,
    });

    assert.equal(redLayer.preset, "red");
    assert.ok(redLayer.override);
    assert.equal(redLayer.override.durationMinutes, 60);
    assert.equal(redLayer.override.expiresAt, startMs + 3_600_000);
    assert.equal(redLayer.override.previous.preset, "blue");

    // Still active at +30m
    const midCheck = reconcileExpiredOverrides(
      { aeris: redLayer, core: DEFAULT_HOLOGRAM_VISUAL_SETTINGS.core },
      startMs + 1_800_000
    );
    assert.equal(midCheck.restored, false);
    assert.equal(midCheck.next.aeris.preset, "red");
    assert.equal(formatRemainingDuration(redLayer.override.expiresAt, startMs + 1_800_000), "30m");

    // Restores original base theme even if a second temporary override was stacked
    const purpleStacked = applyPresetToLayer(redLayer, "purple", {
      durationMinutes: 15,
      nowMs: startMs + 60_000,
    });
    assert.equal(purpleStacked.override?.previous.preset, "blue");

    // Expired at +1h
    const expiredCheck = reconcileExpiredOverrides(
      { aeris: redLayer, core: DEFAULT_HOLOGRAM_VISUAL_SETTINGS.core },
      startMs + 3_600_001
    );
    assert.equal(expiredCheck.restored, true);
    assert.deepEqual(expiredCheck.restoredTargets, ["aeris"]);
    assert.equal(expiredCheck.next.aeris.preset, "blue");
    assert.equal(expiredCheck.next.aeris.override, null);
  });

  it("manually restores previous theme before expiry", () => {
    const base = resetLayerToDefault("core");
    const golden = applyPresetToLayer(base, "golden", { durationMinutes: 30, nowMs: 1000 });
    const restored = restorePreviousLayerTheme(golden);
    assert.equal(restored.preset, "blue");
    assert.equal(restored.override, null);
  });

  it("formats duration labels cleanly", () => {
    assert.equal(formatDurationLabel(60), "1 hour");
    assert.equal(formatDurationLabel(120), "2 hours");
    assert.equal(formatDurationLabel(30), "30 minutes");
    assert.equal(formatDurationLabel(1), "1 minute");
  });

  it("samples distinct colors over time for rainbow and autoCycle modes", () => {
    const makeColor = () => ({
      r: 0,
      g: 0,
      b: 0,
      setRGB(r: number, g: number, b: number) {
        this.r = r;
        this.g = g;
        this.b = b;
      },
    });
    const c1 = makeColor();
    const a1 = makeColor();
    const r1 = makeColor();
    const p1 = makeColor();
    const c2 = makeColor();
    const a2 = makeColor();
    const r2 = makeColor();
    const p2 = makeColor();

    const rainbow = applyPresetToLayer(resetLayerToDefault("aeris"), "rainbow");
    sampleHologramPalette(rainbow, 0.5, c1, a1, r1, p1);
    sampleHologramPalette(rainbow, 5.0, c2, a2, r2, p2);
    assert.ok(
      Math.abs(c1.r - c2.r) + Math.abs(c1.g - c2.g) + Math.abs(c1.b - c2.b) > 0.05,
      "Rainbow palette should animate smoothly over time"
    );

    const cycling = { ...resetLayerToDefault("core"), autoCycle: true };
    sampleHologramPalette(cycling, 0.2, c1, a1, r1, p1);
    sampleHologramPalette(cycling, 12.0, c2, a2, r2, p2);
    assert.ok(
      Math.abs(c1.r - c2.r) + Math.abs(c1.g - c2.g) + Math.abs(c1.b - c2.b) > 0.05,
      "Auto-cycle palette should shift between theme presets over time"
    );
  });

  it("cycles smoothly through 4 choreography modes without NaN values", () => {
    const out: AutoChoreographyFrame = {
      modeIndex: 0,
      ringSpeedFactor: 1,
      pulseDepthFactor: 1,
      hoverAmplitude: 0.02,
      swayOffsetX: 0,
      swayTiltZ: 0,
      scanSpeedFactor: 1,
      glowBreathFactor: 1,
      hueDriftAmount: 0.1,
    };

    for (const target of ["aeris", "core"] as const) {
      const seenModes = new Set<number>();
      for (let t = 0; t <= 64; t += 2) {
        sampleAutoChoreography(target, t, 1, out);
        seenModes.add(out.modeIndex);
        for (const v of [
          out.ringSpeedFactor,
          out.pulseDepthFactor,
          out.hoverAmplitude,
          out.swayOffsetX,
          out.swayTiltZ,
          out.scanSpeedFactor,
          out.glowBreathFactor,
          out.hueDriftAmount,
        ]) {
          assert.ok(Number.isFinite(v), `Non-finite choreography value for ${target} at t=${t}`);
        }
      }
      assert.equal(seenModes.size, 4, `${target} should cycle through all 4 choreography modes`);
    }
  });
});

describe("hologram chat command routing (Hindi / Hinglish / English)", () => {
  it("routes timed Hinglish color command to AERIS hologram", () => {
    const res = routeAppCommand("AERIS hologram ko red color mein 1 hour ke liye rakho");
    assert.equal(res.kind, "command");
    if (res.kind === "command") {
      assert.equal(res.command.type, "set_hologram_theme");
      if (res.command.type === "set_hologram_theme") {
        assert.equal(res.command.target, "aeris");
        assert.equal(res.command.preset, "red");
        assert.equal(res.command.durationMinutes, 60);
      }
    }
  });

  it("routes English AETHER Core golden command for 30 minutes", () => {
    const res = routeAppCommand("Change AETHER core to golden for 30 minutes");
    assert.equal(res.kind, "command");
    if (res.kind === "command" && res.command.type === "set_hologram_theme") {
      assert.equal(res.command.target, "core");
      assert.equal(res.command.preset, "golden");
      assert.equal(res.command.durationMinutes, 30);
    }
  });

  it("routes rainbow and auto color cycling commands", () => {
    const rainbowRes = routeAppCommand("Turn on rainbow animation for AERIS hologram");
    assert.equal(rainbowRes.kind, "command");
    if (rainbowRes.kind === "command") {
      assert.equal(rainbowRes.command.type, "set_hologram_theme");
      if (rainbowRes.command.type === "set_hologram_theme") {
        assert.equal(rainbowRes.command.preset, "rainbow");
      }
    }

    const cycleRes = routeAppCommand("Auto color cycling chalu karo");
    assert.equal(cycleRes.kind, "command");
    if (cycleRes.kind === "command") {
      assert.equal(cycleRes.command.type, "set_hologram_animation");
      if (cycleRes.command.type === "set_hologram_animation") {
        assert.equal(cycleRes.command.action, "cycle_on");
      }
    }
  });

  it("routes restore / reset hologram commands", () => {
    const restoreRes = routeAppCommand("Restore previous hologram color");
    assert.equal(restoreRes.kind, "command");
    if (restoreRes.kind === "command" && restoreRes.command.type === "set_hologram_animation") {
      assert.equal(restoreRes.command.action, "restore");
    }

    const resetRes = routeAppCommand("Reset AERIS hologram to default");
    assert.equal(resetRes.kind, "command");
    if (resetRes.kind === "command" && resetRes.command.type === "set_hologram_animation") {
      assert.equal(resetRes.command.target, "aeris");
      assert.equal(resetRes.command.action, "reset");
    }
  });

  it("does NOT classify normal questions as hologram commands", () => {
    for (const q of [
      "What is artificial intelligence?",
      "Why is the sky blue?",
      "What is a red hologram?",
      "How does hologram animation work?",
      "Explain rainbow colors in physics",
    ]) {
      const res = routeAppCommand(q);
      assert.equal(res.kind, "none", `Question should not trigger command: ${q}`);
    }
  });
});
