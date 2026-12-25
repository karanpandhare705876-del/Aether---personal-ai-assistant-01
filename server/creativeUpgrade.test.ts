import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Isolate persisted test artifacts in temp dir so .aether-data stays clean
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "aether-creative-test-"));
process.env.AETHER_DATA_DIR = tempDir;

const { detectCreativeIntent } = await import("./creativeIntent.ts");
const { listCreativeProviders, generateCreativeImages } = await import("./creativeProviders.ts");
const {
  createCreativeJob,
  cancelCreativeJob,
  saveCreativeAssetFile,
  listCreativeAssets,
  readCreativeAssetBuffer,
  deleteCreativeAsset,
} = await import("./creativeJobs.ts");
const { buildParametric3DAsset, applyMaterialEdit, computeAssetStats } = await import(
  "../src/utils/threeAssetGenerator.ts"
);
const { GLTFExporter } = await import("three/addons/exporters/GLTFExporter.js");
const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
const { OBJExporter } = await import("three/addons/exporters/OBJExporter.js");
const { STLExporter } = await import("three/addons/exporters/STLExporter.js");

test("creative intent router handles all 6 workflows and skips IDE 3d game builds", () => {
  const i1 = detectCreativeIntent("Create an image of a futuristic city.");
  assert.equal(i1.matched, true);
  assert.equal(i1.action, "generate_image");
  assert.equal(i1.targetTab, "images");

  const i2 = detectCreativeIntent("Make this photo look cinematic.", true);
  assert.equal(i2.matched, true);
  assert.equal(i2.action, "edit_image");
  assert.equal(i2.stylePreset, "cinematic");

  const i3 = detectCreativeIntent("Turn this image into a 3D model.", true);
  assert.equal(i3.matched, true);
  assert.equal(i3.action, "generate_3d_image");
  assert.equal(i3.targetTab, "3d");

  const i4 = detectCreativeIntent("Create a realistic 3D eagle with detailed feathers and spread wings.");
  assert.equal(i4.matched, true);
  assert.equal(i4.action, "generate_3d_text");
  assert.equal(i4.archetype, "eagle");
  assert.equal(i4.targetTab, "3d");

  const i5 = detectCreativeIntent("Change the material to metallic blue.");
  assert.equal(i5.matched, true);
  assert.equal(i5.action, "modify_3d_material");
  assert.equal(i5.materialPreset, "metallic-blue");

  const i6 = detectCreativeIntent("Export this model as GLB.");
  assert.equal(i6.matched, true);
  assert.equal(i6.action, "export_3d");
  assert.equal(i6.exportFormat, "glb");

  const ideGame = detectCreativeIntent("Build a playable 3D game racing app in IDE");
  assert.equal(ideGame.matched, false);

  const animeChar = detectCreativeIntent("Create an anime character.");
  assert.equal(animeChar.matched, true);
  assert.equal(animeChar.action, "generate_image");
  assert.equal(animeChar.targetTab, "images");

  const gameChar3d = detectCreativeIntent("Create a 3D game character.");
  assert.equal(gameChar3d.matched, true);
  assert.equal(gameChar3d.action, "generate_3d_text");
  assert.equal(gameChar3d.targetTab, "3d");
  assert.equal(gameChar3d.archetype, "character");

  const videoReq = detectCreativeIntent("Make a video from this image.", true);
  assert.equal(videoReq.matched, true);
  assert.equal(videoReq.action, "open_video_studio");
  assert.equal(videoReq.targetTab, "creation-studio");
  assert.equal(videoReq.studioCategory, "video");

  const openStudio = detectCreativeIntent("Open Creation Studio.");
  assert.equal(openStudio.matched, true);
  assert.equal(openStudio.action, "open_creation_studio");
  assert.equal(openStudio.targetTab, "creation-studio");
});

test("provider registry reports honest availability with no fake Connected status", () => {
  const providers = listCreativeProviders();
  assert.ok(providers.length >= 5);
  const localImg = providers.find((p) => p.id === "procedural-image");
  const local3d = providers.find((p) => p.id === "procedural-3d");
  assert.equal(localImg?.available, true);
  assert.equal(local3d?.available, true);

  const selfComfy = providers.find((p) => p.id === "self-hosted-comfyui");
  const self3d = providers.find((p) => p.id === "self-hosted-3d");
  assert.ok(selfComfy, "Expected self-hosted-comfyui provider entry");
  assert.ok(self3d, "Expected self-hosted-3d provider entry");
  if (!process.env.SELF_HOSTED_COMFYUI_URL) assert.equal(selfComfy.available, false);
  if (!process.env.SELF_HOSTED_3D_URL) assert.equal(self3d.available, false);

  for (const p of providers) {
    if (p.mode === "cloud-ai") {
      if (p.id === "meshy-api" && !process.env.MESHY_API_KEY) assert.equal(p.available, false);
      if (p.id === "tripo-api" && !process.env.TRIPO_API_KEY) assert.equal(p.available, false);
    }
  }
});

test("image generation returns real PNGs, handles variations=2, and persists safely", async () => {
  const outs = await generateCreativeImages({
    prompt: "Futuristic neon city skyline at dusk",
    stylePreset: "futuristic",
    aspectRatio: "16:9",
    count: 2,
    preferredProvider: "procedural-image",
  });
  assert.equal(outs.length, 2);
  for (const o of outs) {
    assert.ok(o.dataUrl.startsWith("data:image/png;base64,"));
    const buf = Buffer.from(o.dataUrl.split(",")[1], "base64");
    assert.ok(buf.byteLength > 100);
    // Verify PNG signature
    assert.deepEqual([...buf.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);

    const saved = saveCreativeAssetFile({
      kind: "image",
      title: "Test City",
      prompt: o.caption,
      buffer: buf,
      mimeType: "image/png",
      format: "png",
      providerUsed: o.providerUsed,
      modelUsed: o.modelUsed,
      isProceduralFallback: o.isProceduralFallback,
    });
    const readBack = readCreativeAssetBuffer(saved.id);
    assert.ok(readBack && readBack.buffer.byteLength === buf.byteLength);
    assert.equal(deleteCreativeAsset(saved.id), true);
  }
  assert.equal(listCreativeAssets("image").length, 0);
});

test("job cancel aborts controller and sets status to cancelled", () => {
  const { job, controller } = createCreativeJob({
    kind: "3d-text",
    prompt: "Cancel test",
    providerRequested: "procedural-3d",
  });
  assert.equal(controller.signal.aborted, false);
  const cancelled = cancelCreativeJob(job.id);
  assert.equal(cancelled?.status, "cancelled");
  assert.equal(controller.signal.aborted, true);
});

test("eagle 3D PBR model exports real GLB/GLTF/OBJ/STL and GLB re-parses cleanly", async () => {
  const eagle = await buildParametric3DAsset({
    archetype: "eagle",
    prompt: "Create a realistic 3D eagle with detailed feathers and spread wings.",
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    wingSpan: 1.05,
    detailLevel: "high",
    materialPreset: "auto",
    colorHex: "#5c4033",
    roughness: 0.55,
    metalness: 0.15,
    pedestal: true,
    haloRing: true,
    emissiveTrim: true,
  });

  assert.ok(eagle.stats.meshCount >= 20, `Expected >=20 parts, got ${eagle.stats.meshCount}`);
  assert.ok(eagle.stats.triangles > 1000, `Expected >1000 tris, got ${eagle.stats.triangles}`);
  assert.ok(eagle.animations.length >= 1, "Expected wing flap animation clip");

  // Material editing test ("metallic blue")
  applyMaterialEdit(eagle.group, {
    archetype: "eagle",
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    wingSpan: 1.05,
    detailLevel: "high",
    materialPreset: "metallic-blue",
    colorHex: "#1d4ed8",
    roughness: 0.24,
    metalness: 0.88,
    pedestal: true,
    haloRing: false,
    emissiveTrim: true,
  });
  const editedStats = computeAssetStats(eagle.group, eagle.animations);
  assert.ok(editedStats.materialCount > 0);

  // Polyfill FileReader for Three.js GLTFExporter binary mode in Node
  if (typeof globalThis.FileReader === "undefined") {
    globalThis.FileReader = class NodeFileReader {
      result: ArrayBuffer | string | null = null;
      onloadend: (() => void) | null = null;
      onload: (() => void) | null = null;
      readAsArrayBuffer(blob: Blob) {
        void blob.arrayBuffer().then((ab) => {
          this.result = ab;
          this.onload?.();
          this.onloadend?.();
        });
      }
      readAsDataURL(blob: Blob) {
        void blob.arrayBuffer().then((ab) => {
          this.result = `data:${blob.type || "application/octet-stream"};base64,${Buffer.from(ab).toString("base64")}`;
          this.onload?.();
          this.onloadend?.();
        });
      }
    } as unknown as typeof FileReader;
  }

  // Export GLB (binary)
  const gltfExporter = new GLTFExporter();
  const glb = (await gltfExporter.parseAsync(eagle.group, {
    binary: true,
    animations: eagle.animations,
  })) as ArrayBuffer;
  assert.ok(glb instanceof ArrayBuffer && glb.byteLength > 5000);

  const glbBuf = Buffer.from(glb);
  // Check GLB magic header "glTF" (0x46546C67 LE)
  assert.equal(glbBuf.subarray(0, 4).toString("ascii"), "glTF");

  // Re-parse the exported GLB via GLTFLoader to verify genuine geometry & animations!
  const loader = new GLTFLoader();
  const parsed = await loader.parseAsync(glb, "");
  let meshCountAfterRoundTrip = 0;
  parsed.scene.traverse((o) => {
    if ("isMesh" in o && o.isMesh) meshCountAfterRoundTrip += 1;
  });
  assert.ok(meshCountAfterRoundTrip >= 20, `GLB round-trip mesh count too low: ${meshCountAfterRoundTrip}`);
  assert.ok(parsed.animations.length >= 1, "GLB round-trip lost animation clip");

  // Verify OBJ & STL exports produce real mesh data
  const objText = new OBJExporter().parse(eagle.group);
  assert.ok(objText.includes("v ") && objText.includes("f "), "OBJ missing vertices/faces");

  const stlData = new STLExporter().parse(eagle.group, { binary: true });
  assert.ok(stlData.byteLength > 1000, "STL buffer unexpectedly small");

  // Persist GLB to creativeJobs storage and read back
  const savedGlb = saveCreativeAssetFile({
    kind: "3d",
    title: "Eagle Metallic Blue",
    prompt: "Realistic 3D eagle",
    buffer: glbBuf,
    mimeType: "model/gltf-binary",
    format: "glb",
    providerUsed: "procedural-3d",
    modelUsed: "aether-threejs-parametric-v1",
    isProceduralFallback: true,
    archetype: "eagle",
    polyCount: editedStats.triangles,
    vertexCount: editedStats.vertices,
    hasAnimation: true,
  });
  const loaded = readCreativeAssetBuffer(savedGlb.id);
  assert.equal(loaded?.buffer.byteLength, glbBuf.byteLength);
  assert.equal(loaded?.buffer.subarray(0, 4).toString("ascii"), "glTF");
});

test("upgraded modular 3D engine builds all 9 new archetypes plus modular attachments", async () => {
  const cases: Array<{ prompt: string; archetype: Parameters<typeof buildParametric3DAsset>[0]["archetype"]; expectAnim?: boolean }> = [
    { prompt: "Create a 3D wolf", archetype: "wolf", expectAnim: true },
    { prompt: "Create a 3D drone", archetype: "drone", expectAnim: true },
    { prompt: "Create a 3D helicopter", archetype: "helicopter", expectAnim: true },
    { prompt: "Create a 3D castle", archetype: "castle" },
    { prompt: "Create a 3D house", archetype: "house" },
    { prompt: "Create a 3D shield", archetype: "shield" },
    { prompt: "Create a 3D helmet", archetype: "helmet" },
    { prompt: "Create a 3D sofa", archetype: "sofa" },
    { prompt: "Create a 3D guitar", archetype: "guitar" },
  ];

  for (const c of cases) {
    const intent = detectCreativeIntent(c.prompt);
    assert.equal(intent.matched, true, `Expected match for: ${c.prompt}`);
    assert.equal(intent.archetype, c.archetype, `Expected archetype ${c.archetype} for: ${c.prompt}`);

    const built = await buildParametric3DAsset({
      archetype: c.archetype,
      prompt: c.prompt,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1,
      wingSpan: 1,
      detailLevel: "high",
      materialPreset: "titanium",
      colorHex: "#94a3b8",
      roughness: 0.26,
      metalness: 0.94,
      pedestal: false,
      haloRing: false,
      emissiveTrim: true,
      modularWings: c.archetype === "helmet",
      modularArmor: c.archetype === "wolf",
      modularCore: c.archetype === "shield",
    });
    assert.ok(built.stats.meshCount >= 5, `${c.archetype} mesh count too low: ${built.stats.meshCount}`);
    assert.ok(built.stats.triangles > 100, `${c.archetype} triangles too low`);
    if (c.expectAnim) {
      assert.ok(built.animations.length >= 1, `${c.archetype} missing expected animation clip`);
    }
    if (c.archetype === "helmet") assert.ok(built.group.getObjectByName("Modular_Wings"));
    if (c.archetype === "wolf") assert.ok(built.group.getObjectByName("Modular_Armor"));
    if (c.archetype === "shield") assert.ok(built.group.getObjectByName("Modular_EnergyCore"));
  }
});

test("unified AI creation upgrade adds phoenix, mech-tank, temple, new attachments, v3 image tools, and safe offline fallback", async () => {
  const newCases: Array<{ prompt: string; archetype: Parameters<typeof buildParametric3DAsset>[0]["archetype"]; expectAnim?: boolean }> = [
    { prompt: "Create a 3D phoenix firebird", archetype: "phoenix", expectAnim: true },
    { prompt: "Create a 3D hover mech tank", archetype: "mech-tank", expectAnim: true },
    { prompt: "Create a 3D marble temple sanctuary", archetype: "temple" },
  ];

  for (const c of newCases) {
    const intent = detectCreativeIntent(c.prompt);
    assert.equal(intent.matched, true, `Expected match for: ${c.prompt}`);
    assert.equal(intent.archetype, c.archetype, `Expected archetype ${c.archetype} for: ${c.prompt}`);

    const built = await buildParametric3DAsset({
      archetype: c.archetype,
      prompt: c.prompt,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1,
      wingSpan: 1,
      detailLevel: "high",
      materialPreset: "auto",
      colorHex: "#d97706",
      roughness: 0.4,
      metalness: 0.5,
      pedestal: true,
      haloRing: false,
      emissiveTrim: true,
      modularBlades: c.archetype === "mech-tank",
      modularPod: c.archetype === "temple",
    });
    assert.ok(built.stats.meshCount >= 6, `${c.archetype} mesh count too low: ${built.stats.meshCount}`);
    assert.ok(built.stats.triangles > 150, `${c.archetype} triangles too low`);
    if (c.expectAnim) assert.ok(built.animations.length >= 1, `${c.archetype} missing animation clip`);
    if (c.archetype === "mech-tank") assert.ok(built.group.getObjectByName("Modular_EnergyBlades"));
    if (c.archetype === "temple") assert.ok(built.group.getObjectByName("Modular_CompanionPod"));
  }

  // Test v3 procedural image scenes + 2x upscale
  const { generateProceduralImage } = await import("./visionAndImageEngine.ts");
  const { getSelfHostedHealthStatus } = await import("./creativeProviders.ts");
  const sceneImg = generateProceduralImage({
    prompt: "Electric lightning eagle soaring through dramatic storm clouds cinematic",
    aspectRatio: "16:9",
  });
  const sceneBuf = Buffer.from(sceneImg.base64, "base64");
  assert.ok(sceneBuf.byteLength > 2000);
  assert.deepEqual([...sceneBuf.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);

  const upscaled = generateProceduralImage({
    prompt: "Upscale crisp cinematic sharp details",
    sourceImageBase64: sceneImg.base64,
    task: "upscale",
    aspectRatio: "16:9",
  });
  const upscaledBuf = Buffer.from(upscaled.base64, "base64");
  assert.ok(upscaledBuf.byteLength > 2000);
  assert.ok(upscaled.width >= sceneImg.width && upscaled.height >= sceneImg.height);

  // Verify unreachable self-hosted GPU probe safely reports offline + fallbackActive
  const prevComfy = process.env.SELF_HOSTED_COMFYUI_URL;
  process.env.SELF_HOSTED_COMFYUI_URL = "http://127.0.0.1:19999";
  try {
    const status = await getSelfHostedHealthStatus(true);
    assert.equal(status.comfyConfigured, true);
    assert.equal(status.comfyReachable, false);
    assert.equal(status.fallbackActive, true);
  } finally {
    if (prevComfy === undefined) delete process.env.SELF_HOSTED_COMFYUI_URL;
    else process.env.SELF_HOSTED_COMFYUI_URL = prevComfy;
  }
});

test("WebP photo edit ('Is read colour me karo') preserves uploaded image and recolors blue to red; selfHostedConfig persists encrypted token safely", async () => {
  const { execFileSync } = await import("node:child_process");
  const { generateProceduralImage } = await import("./visionAndImageEngine.ts");
  const {
    saveSelfHostedConfig,
    getPublicSelfHostedConfigView,
    getEffectiveSelfHostedConfig,
    setSelfHostedEnabled,
  } = await import("./selfHostedConfig.ts");
  const { findActiveDuplicateJob, cleanupOrphanedCreativeFiles } = await import("./creativeJobs.ts");

  // Create a real glowing blue WebP image via ffmpeg (mirrors user's uploaded .webp)
  const webpPath = path.join(tempDir, "blue_sample.webp");
  execFileSync("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=c=0x1e64ff:s=128x128:d=1",
    "-frames:v",
    "1",
    webpPath,
  ]);
  const webpB64 = fs.readFileSync(webpPath).toString("base64");

  const recolored = generateProceduralImage({
    prompt: "Is read colour me karo",
    sourceImageBase64: webpB64,
    sourceMimeType: "image/webp",
    task: "edit",
  });
  assert.equal(recolored.styleUsed, "color-recolor-red-v3");
  assert.equal(recolored.width, 128);
  assert.equal(recolored.height, 128);

  // Verify decoded output pixels actually shifted from blue to dominant red
  const checkPng = path.join(tempDir, "red_out.png");
  fs.writeFileSync(checkPng, Buffer.from(recolored.base64, "base64"));
  const rgbBuf = execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-i",
    checkPng,
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgb24",
    "pipe:1",
  ]);
  let sumR = 0;
  let sumB = 0;
  const pxCount = Math.floor(rgbBuf.length / 3);
  for (let i = 0; i < pxCount; i++) {
    sumR += rgbBuf[i * 3];
    sumB += rgbBuf[i * 3 + 2];
  }
  const meanR = sumR / pxCount;
  const meanB = sumB / pxCount;
  assert.ok(meanR > meanB * 2, `Expected dominant RED output, got R=${meanR.toFixed(1)}, B=${meanB.toFixed(1)}`);

  // Verify persistent self-hosted GPU config encryption, invalid URL rejection & SSRF metadata blocking
  assert.throws(() => saveSelfHostedConfig({ comfyuiUrl: "javascript:alert(1)" }));
  assert.throws(() => saveSelfHostedConfig({ comfyuiUrl: "http://169.254.169.254/latest/meta-data" }));
  assert.throws(() => saveSelfHostedConfig({ worker3dUrl: "http://metadata.google.internal" }));
  const prevEnv = {
    c: process.env.SELF_HOSTED_COMFYUI_URL,
    w: process.env.SELF_HOSTED_3D_URL,
    t: process.env.SELF_HOSTED_TTS_URL,
    k: process.env.SELF_HOSTED_AUTH_TOKEN,
  };
  delete process.env.SELF_HOSTED_COMFYUI_URL;
  delete process.env.SELF_HOSTED_3D_URL;
  delete process.env.SELF_HOSTED_TTS_URL;
  delete process.env.SELF_HOSTED_AUTH_TOKEN;
  try {
    saveSelfHostedConfig({
      comfyuiUrl: "https://example-comfy.trycloudflare.com/",
      worker3dUrl: "https://example-worker.trycloudflare.com",
      authToken: "vault-secret-123",
    });
    const pub = getPublicSelfHostedConfigView();
    assert.equal(pub.enabled, true);
    assert.equal(pub.comfyuiUrl, "https://example-comfy.trycloudflare.com");
    assert.equal(pub.worker3dUrl, "https://example-worker.trycloudflare.com");
    assert.equal(pub.ttsUrl, "");
    assert.equal(pub.hasAuthToken, true);
    assert.equal(pub.source, "vault");
    assert.equal("authToken" in pub, false, "Public view must never leak raw token");
    assert.equal(getEffectiveSelfHostedConfig().ttsUrl, "https://example-worker.trycloudflare.com");
    assert.equal(getEffectiveSelfHostedConfig().authToken, "vault-secret-123");

    // Disconnect keeps saved URLs in public view while disabling active routing
    setSelfHostedEnabled(false);
    assert.equal(getPublicSelfHostedConfigView().enabled, false);
    assert.equal(getPublicSelfHostedConfigView().comfyuiUrl, "https://example-comfy.trycloudflare.com");
    assert.equal(getEffectiveSelfHostedConfig().comfyuiUrl, "");
    assert.equal(getEffectiveSelfHostedConfig().worker3dUrl, "");

    // Reconnect restores active routing immediately
    setSelfHostedEnabled(true);
    assert.equal(getEffectiveSelfHostedConfig().comfyuiUrl, "https://example-comfy.trycloudflare.com");
    assert.equal(getEffectiveSelfHostedConfig().worker3dUrl, "https://example-worker.trycloudflare.com");

    // Duplicate active job guard & orphan file cleanup
    const { job } = createCreativeJob({
      kind: "3d-text",
      prompt: "duplicate check eagle",
      providerRequested: "auto",
    });
    const dup = findActiveDuplicateJob("3d-text", "Duplicate Check Eagle");
    assert.equal(dup?.id, job.id);
    cancelCreativeJob(job.id);
    assert.equal(findActiveDuplicateJob("3d-text", "Duplicate Check Eagle"), null);

    const filesDir = path.join(tempDir, "creative-assets", "files");
    fs.mkdirSync(filesDir, { recursive: true });
    const orphanPath = path.join(filesDir, "orphan-temp.png");
    fs.writeFileSync(orphanPath, Buffer.from("stale"));
    const oldTime = new Date(Date.now() - 120_000);
    fs.utimesSync(orphanPath, oldTime, oldTime);
    const cleaned = cleanupOrphanedCreativeFiles();
    assert.equal(cleaned.removed, 1);
    assert.equal(fs.existsSync(orphanPath), false);
  } finally {
    if (prevEnv.c !== undefined) process.env.SELF_HOSTED_COMFYUI_URL = prevEnv.c;
    if (prevEnv.w !== undefined) process.env.SELF_HOSTED_3D_URL = prevEnv.w;
    if (prevEnv.t !== undefined) process.env.SELF_HOSTED_TTS_URL = prevEnv.t;
    if (prevEnv.k !== undefined) process.env.SELF_HOSTED_AUTH_TOKEN = prevEnv.k;
  }
});

test.after(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});
