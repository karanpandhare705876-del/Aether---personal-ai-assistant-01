import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ANIMATION_SETTINGS,
  getCoreOrbStateParams,
  getHologramStateParams,
  mapActivityAndTextToExpression,
  resolveAnimationBudget,
} from "./aether3dAnimation.ts";
import { classifyVoiceCommand } from "./aerisVoiceCommands.ts";
import { splitTextIntoTtsChunks } from "./voiceProfiles.ts";
import type { AetherActivityState, HologramExpression } from "../types/aether.ts";

const ALL_11_STATES: AetherActivityState[] = [
  "idle",
  "listening",
  "thinking",
  "speaking",
  "searching",
  "learning",
  "working",
  "success",
  "error",
  "sleeping",
  "waking",
];

const ALL_8_EXPRESSIONS: HologramExpression[] = [
  "normal",
  "happy",
  "thinking",
  "curious",
  "serious",
  "confused",
  "sad",
  "excited",
];

test("AETHER Core Orb supports all 11 states + offline with distinct responsive energy profiles", () => {
  for (const state of [...ALL_11_STATES, "offline" as const]) {
    const p = getCoreOrbStateParams(state, state === "speaking" ? 0.65 : 0);
    assert.ok(p.primaryHex > 0);
    assert.ok(p.abyssColorHex >= 0);
    assert.ok(p.pulseSpeed > 0);
    assert.ok(p.ringSpeedMult > 0);
    assert.ok(p.shockwaveRate >= 0);
  }
  const sleep = getCoreOrbStateParams("sleeping", 0);
  const speak = getCoreOrbStateParams("speaking", 0.8);
  assert.ok(speak.ringSpeedMult > sleep.ringSpeedMult);
  assert.ok(speak.arcEnergy > sleep.arcEnergy);
});

test("AERIS Hologram supports all 11 states & 8 expressions cleanly", () => {
  for (const state of ALL_11_STATES) {
    for (const expr of ALL_8_EXPRESSIONS) {
      const p = getHologramStateParams(state, expr, 0.4);
      assert.ok(Number.isFinite(p.hoverSpeed));
      assert.ok(Number.isFinite(p.eyeScaleY) && p.eyeScaleY > 0.5);
    }
  }
  assert.equal(mapActivityAndTextToExpression("thinking"), "thinking");
  assert.equal(mapActivityAndTextToExpression("searching"), "curious");
  assert.equal(mapActivityAndTextToExpression("success"), "excited");
  assert.equal(mapActivityAndTextToExpression("error", "Sorry, I failed"), "sad");
  assert.equal(mapActivityAndTextToExpression("idle", "Namaste! Happy to help."), "happy");
});

test("Animation budget adapts cleanly across Low / Medium / High & Software WebGL", () => {
  const high = resolveAnimationBudget(DEFAULT_ANIMATION_SETTINGS, false, false);
  assert.equal(high.tier, "high");
  assert.equal(high.pixelRatioCap, 2);
  assert.equal(high.particleTrailSegments, 6);
  assert.equal(high.energyStreamCount, 6);

  const swGl = resolveAnimationBudget(DEFAULT_ANIMATION_SETTINGS, false, true);
  assert.equal(swGl.tier, "medium");
  assert.equal(swGl.pixelRatioCap, 1);
  assert.equal(swGl.particleTrailSegments, 4);
  assert.equal(swGl.energyStreamCount, 4);

  const low = resolveAnimationBudget(
    { ...DEFAULT_ANIMATION_SETTINGS, quality: "low" },
    false,
    false
  );
  assert.equal(low.tier, "low");
  assert.ok(low.orbitalParticleCount < high.orbitalParticleCount);
  assert.ok(low.particleTrailSegments < high.particleTrailSegments);
  assert.ok(low.energyStreamCount < high.energyStreamCount);
});

test("Unified Voice & Interface Switch commands classify accurately", () => {
  assert.deepEqual(classifyVoiceCommand("AERIS, ab hologram se baat karo."), {
    kind: "app",
    command: "switch_hologram",
  });
  assert.deepEqual(classifyVoiceCommand("Ab Core se baat karte hain."), {
    kind: "app",
    command: "switch_core",
  });
  assert.deepEqual(classifyVoiceCommand("Search Bar par switch karo."), {
    kind: "app",
    command: "switch_search",
  });
  assert.deepEqual(classifyVoiceCommand("Ab text mein jawab do."), {
    kind: "app",
    command: "reply_text_only",
  });
  assert.deepEqual(classifyVoiceCommand("Voice conversation start karo."), {
    kind: "app",
    command: "start_voice_chat",
  });
});

test("Natural voice switching commands support all 5 voice identities", () => {
  const cases: Array<[string, string]> = [
    ["Switch voice to AETHER", "aether"],
    ["AERIS ki voice lagao", "aeris"],
    ["Mikasa ki voice mein baat karo", "mikasa"],
    ["Use Hinata voice", "hinata"],
    ["Switch to Itachi voice", "itachi"],
  ];
  for (const [cmdText, expectedVoice] of cases) {
    assert.deepEqual(classifyVoiceCommand(cmdText), {
      kind: "app",
      command: "switch_voice",
      arg: expectedVoice,
    });
  }
});

test("3D animation state helpers reuse mutable output object without per-frame allocations", () => {
  const coreOut = getCoreOrbStateParams("idle", 0);
  const returnedCore = getCoreOrbStateParams("speaking", 0.75, coreOut);
  assert.equal(returnedCore, coreOut);
  assert.equal(coreOut.primaryHex, 0x7dd3fc);
  assert.ok(coreOut.ringSpeedMult > 2.0);

  const holoOut = getHologramStateParams("idle", "normal", 0);
  const returnedHolo = getHologramStateParams("thinking", "curious", 0.2, holoOut);
  assert.equal(returnedHolo, holoOut);
  assert.equal(holoOut.browOffsetY, 0.009);
  assert.ok(holoOut.headTiltX < 0);
});

test("Progressive TTS chunking splits long multilingual replies cleanly within chunk size bounds", () => {
  const text =
    "Trading matlab stocks ya assets kharidna aur bechna hota hai। " +
    "Always use a strict Stop-Loss so your capital stays protected during volatility! " +
    "Kya main aapko ek practical ₹1,000 example dikhaoon? " +
    "こんにちは、今日も一緒に学びましょう。";
  const chunks = splitTextIntoTtsChunks(text, 110);
  assert.ok(chunks.length >= 2, `Expected multiple progressive chunks, got ${chunks.length}`);
  for (const c of chunks) {
    assert.ok(c.length <= 110, `Chunk exceeded maxChunkChars: ${c.length}`);
  }
  const rejoined = chunks.join(" ");
  assert.match(rejoined, /Stop-Loss/);
  assert.match(rejoined, /₹1,000/);
  assert.match(rejoined, /こんにちは/);
});
