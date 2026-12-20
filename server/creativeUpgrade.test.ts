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
});

test("provider registry reports honest availability with no fake Connected status", () => {
  const providers = listCreativeProviders();
  assert.ok(providers.length >= 5);
  const localImg = providers.find((p) => p.id === "procedural-image");
  const local3d = providers.find((p) => p.id === "procedural-3d");
  assert.equal(localImg?.available, true);
  assert.equal(local3d?.available, true);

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

test.after(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});
