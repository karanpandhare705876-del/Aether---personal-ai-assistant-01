import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  ALL_SELF_ENGINE_MODES,
  detectPrivacySensitivePrompt,
  recommendUniversalRoute,
  resolve3dProviderForPrompt,
  resolveImageProviderForPrompt,
  shouldUseCloudApi,
} from "./selfEngineMode.ts";
import {
  ATTACHED_ANGEL_COLOR_URL,
  ATTACHED_ANGEL_NORMAL_URL,
  analyzeImageFor3D,
} from "./imageTo3dAnalyzer.ts";
import {
  DEFAULT_ANGEL_HOLOGRAM_ATTACHMENT,
  loadAerisHologramAttachment,
} from "./hologramAttachment.ts";
import {
  DEFAULT_THREE_PARAMS,
  buildParametric3DAsset,
  disposeObject3D,
  normalizeArchetype,
} from "./threeAssetGenerator.ts";
import { selectUniversalRoute } from "../../server/modelRouter.ts";

test("all 5 unified Universal Intelligence modes are defined and behave honestly", () => {
  assert.deepEqual(ALL_SELF_ENGINE_MODES, [
    "local-first",
    "local-only",
    "api-preferred",
    "cloud-preferred",
    "hybrid-auto",
  ]);

  // Privacy guard keeps sensitive prompts on-device in local-first and hybrid-auto
  assert.equal(detectPrivacySensitivePrompt("Here is my bank account password"), true);
  assert.equal(shouldUseCloudApi("chat", { prompt: "my api key secret", mode: "hybrid-auto" }), false);
  assert.equal(shouldUseCloudApi("image", { prompt: "sunset mountain", mode: "local-only", explicitApi: true }), false);

  const localRoute = recommendUniversalRoute("3d", { prompt: "3D dragon", mode: "local-first" });
  assert.equal(localRoute.activeTier, "no-api-internal");
  assert.equal(localRoute.isProceduralOrRuleBased, true);
  assert.equal(localRoute.isAiPowered, false);
  assert.equal(localRoute.privacyProtected, true);

  const cloudRoute = recommendUniversalRoute("chat", { prompt: "deep research architecture", mode: "cloud-preferred", hasCloudSync: true });
  assert.equal(cloudRoute.activeTier, "cloud");
  assert.equal(cloudRoute.isAiPowered, true);

  const hybridComplex = recommendUniversalRoute("3d", { prompt: "photorealistic neural 3d phoenix", mode: "hybrid-auto", hasConfiguredApi: true });
  assert.equal(hybridComplex.activeTier, "api");

  const hybridSimple = recommendUniversalRoute("image", { prompt: "simple blue circle", mode: "hybrid-auto" });
  assert.equal(hybridSimple.activeTier, "no-api-internal");

  assert.equal(resolveImageProviderForPrompt("my password note", { mode: "hybrid-auto" }), "procedural-image");
  assert.equal(resolve3dProviderForPrompt("3d dragon", { mode: "local-only", explicitApi: true }), "procedural-3d");
});

test("server Universal Intelligence Router enforces offline, privacy, and honest labels", () => {
  const offline = selectUniversalRoute({ task: "3d", prompt: "use api dragon", modeOverride: "local-only" });
  assert.equal(offline.operatingMode, "offline");
  assert.equal(offline.activeTier, "no-api-internal");
  assert.equal(offline.isProceduralOrRuleBased, true);
  assert.equal(offline.privacyProtected, true);

  const privateHybrid = selectUniversalRoute({
    task: "chat",
    prompt: "Here is my confidential bank account otp",
    modeOverride: "hybrid-auto",
  });
  assert.equal(privateHybrid.privacyProtected, true);
});

test("angel-hologram builds a genuine multi-part 3D sculpture with wings, halo, gown, and animation", async () => {
  assert.equal(normalizeArchetype("angel-hologram"), "angel-hologram");
  const built = await buildParametric3DAsset({
    ...DEFAULT_THREE_PARAMS,
    archetype: "angel-hologram",
    detailLevel: "standard",
  });
  assert.equal(built.archetype, "angel-hologram");
  assert.ok(built.stats.meshCount >= 40, `expected rich multi-part angel (>=40 meshes), got ${built.stats.meshCount}`);
  assert.ok(built.stats.triangles >= 800, `expected >=800 triangles, got ${built.stats.triangles}`);
  assert.ok(built.animations.length >= 1, "expected idle float + wing animation clip");
  assert.ok(built.group.getObjectByName("Angel_Wing_L"), "expected left wing");
  assert.ok(built.group.getObjectByName("Angel_Wing_R"), "expected right wing");
  assert.ok(built.group.getObjectByName("Angel_CelestialHalo"), "expected celestial halo");
  assert.ok(built.group.getObjectByName("Angel_FlowingGown"), "expected flowing gown");
  disposeObject3D(built.group);
});

test("image-relief builds a dual-shell volumetric mesh without a flat backing box", async () => {
  const built = await buildParametric3DAsset({
    ...DEFAULT_THREE_PARAMS,
    archetype: "image-relief",
  });
  assert.ok(built.group.getObjectByName("ImageRelief_FrontShell"), "expected front volumetric shell");
  assert.ok(built.group.getObjectByName("ImageRelief_BackShell"), "expected back volumetric shell");
  assert.ok(built.group.getObjectByName("ImageRelief_HoloBaseRing"), "expected holographic base ring");
  assert.equal(built.group.getObjectByName("ImageRelief_Backing"), undefined, "flat backing box must be gone");
  assert.ok(built.animations.length >= 1, "expected hover animation");
  disposeObject3D(built.group);
});

test("default attached AERIS Celestial Angel hologram references existing artwork assets cleanly", async () => {
  const def = loadAerisHologramAttachment();
  assert.ok(def);
  assert.equal(def.id, DEFAULT_ANGEL_HOLOGRAM_ATTACHMENT.id);
  assert.equal(def.archetype, "angel-hologram");
  assert.equal(def.enabled, true);
  assert.ok(def.offsetX > 1.0, "companion hologram should sit beside AERIS without covering her");
  assert.equal(def.sourceImageUrl, ATTACHED_ANGEL_COLOR_URL);
  assert.equal(def.normalMapUrl, ATTACHED_ANGEL_NORMAL_URL);

  const colorDisk = path.resolve(process.cwd(), "public", ATTACHED_ANGEL_COLOR_URL.replace(/^\/+/, ""));
  const normalDisk = path.resolve(process.cwd(), "public", ATTACHED_ANGEL_NORMAL_URL.replace(/^\/+/, ""));
  assert.equal(fs.existsSync(colorDisk), true, `missing attached color artwork at ${colorDisk}`);
  assert.equal(fs.existsSync(normalDisk), true, `missing attached normal artwork at ${normalDisk}`);

  const analysis = await analyzeImageFor3D(ATTACHED_ANGEL_COLOR_URL, "celestial angel");
  assert.equal(analysis.suggestedArchetype, "angel-hologram");
  assert.equal(analysis.conversionMethod, "local-angel-composite");
  assert.match(analysis.honestNote, /not full neural photogrammetry/i);
});
