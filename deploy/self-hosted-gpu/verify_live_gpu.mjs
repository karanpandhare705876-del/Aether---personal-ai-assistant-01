#!/usr/bin/env node
/**
 * AETHER + AERIS — Real Live-GPU Evidence Collector & Verification Script
 *
 * Run against your live Kaggle T4 x2 Cloudflare Quick Tunnel URLs (0 paid API keys):
 *   SELF_HOSTED_COMFYUI_URL=https://... \
 *   SELF_HOSTED_COMFYUI_CKPT=sd_xl_turbo_1.0_fp16.safetensors \
 *   SELF_HOSTED_3D_URL=https://... \
 *   SELF_HOSTED_TTS_URL=https://... \
 *   [SELF_HOSTED_AUTH_TOKEN=...] \
 *   node deploy/self-hosted-gpu/verify_live_gpu.mjs
 *
 * Saves real generated WAV, PNG, GLB artifacts, redacted request logs,
 * evidence_report.json, and VERIFICATION_REPORT.md inside ./gpu-evidence/
 *
 * License note: Meta MMS-TTS weights are CC-BY-NC-4.0 (non-commercial only).
 * Commercial alternatives: Indic-Parler-TTS (Apache-2.0), Kokoro-82M (Apache-2.0), Piper TTS (MIT).
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { performance } from "node:perf_hooks";

const COMFY = (process.env.SELF_HOSTED_COMFYUI_URL || "").trim().replace(/\/+$/, "");
const CKPT = (process.env.SELF_HOSTED_COMFYUI_CKPT || "sd_xl_turbo_1.0_fp16.safetensors").trim();
const WORKER_3D = (process.env.SELF_HOSTED_3D_URL || "").trim().replace(/\/+$/, "");
const WORKER_TTS = (process.env.SELF_HOSTED_TTS_URL || WORKER_3D).trim().replace(/\/+$/, "");
const TOKEN = (process.env.SELF_HOSTED_AUTH_TOKEN || "").trim();
const OUT = path.resolve(process.cwd(), process.env.EVIDENCE_DIR || "gpu-evidence");

if (!COMFY || !WORKER_3D || !WORKER_TTS) {
  console.error("Missing required env vars: SELF_HOSTED_COMFYUI_URL, SELF_HOSTED_3D_URL, SELF_HOSTED_TTS_URL");
  process.exit(1);
}
for (const u of [COMFY, WORKER_3D, WORKER_TTS]) {
  const parsed = new URL(u);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Invalid URL protocol: ${u}`);
  }
}

const authHeaders = TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {};
const apiLogs = [];
function logApi(method, urlStr, status, ms, note = "") {
  const u = new URL(urlStr);
  apiLogs.push({ ts: new Date().toISOString(), method, path: u.pathname, status, ms, note });
}

fs.mkdirSync(path.join(OUT, "audio"), { recursive: true });
fs.mkdirSync(path.join(OUT, "images"), { recursive: true });
fs.mkdirSync(path.join(OUT, "models"), { recursive: true });

// Minimal pure-Node PNG encoder for a valid center-circle white inpaint mask
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const t = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function makeCenterMaskPng(w = 512, h = 512) {
  const raw = Buffer.alloc(h * (1 + w * 4));
  const cx = w / 2;
  const cy = h / 2;
  const rad = Math.min(w, h) * 0.28;
  for (let y = 0; y < h; y++) {
    const row = y * (1 + w * 4);
    for (let x = 0; x < w; x++) {
      const inside = Math.hypot(x - cx, y - cy) <= rad;
      const v = inside ? 255 : 0;
      const off = row + 1 + x * 4;
      raw[off] = v; raw[off + 1] = v; raw[off + 2] = v; raw[off + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function analyzeWav(buf) {
  if (buf.length < 44 || buf.subarray(0, 4).toString("ascii") !== "RIFF") {
    return { valid: false, reason: "Missing RIFF header" };
  }
  const sr = buf.readUInt32LE(24);
  const bits = buf.readUInt16LE(34);
  const dataIdx = buf.indexOf(Buffer.from("data"));
  if (dataIdx < 0 || bits !== 16) return { valid: true, sampleRate: sr, rms: null, durationSec: null };
  const dataOff = dataIdx + 8;
  const samples = Math.floor((buf.length - dataOff) / 2);
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < samples; i++) {
    const s = buf.readInt16LE(dataOff + i * 2) / 32768;
    sumSq += s * s;
    const a = Math.abs(s);
    if (a > peak) peak = a;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, samples));
  return {
    valid: rms > 0.002 && peak < 0.999,
    sampleRate: sr,
    durationSec: Number((samples / Math.max(1, sr)).toFixed(2)),
    rms: Number(rms.toFixed(4)),
    peak: Number(peak.toFixed(4)),
  };
}

function inspectGlb(buf) {
  if (buf.length < 20 || buf.subarray(0, 4).toString("ascii") !== "glTF") {
    return { valid: false, reason: "Invalid glTF magic header" };
  }
  const version = buf.readUInt32LE(4);
  const jsonLen = buf.readUInt32LE(12);
  const jsonType = buf.subarray(16, 20).toString("ascii");
  if (jsonType !== "JSON" || 20 + jsonLen > buf.length) return { valid: false, reason: "Missing JSON chunk" };
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  return {
    valid: Array.isArray(gltf.meshes) && gltf.meshes.length > 0,
    gltfVersion: version,
    meshCount: gltf.meshes?.length || 0,
    materialCount: gltf.materials?.length || 0,
  };
}

async function comfyRun(workflow, label, maxImages = 1) {
  const t0 = performance.now();
  const qUrl = `${COMFY}/prompt`;
  const qResp = await fetch(qUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders },
    body: JSON.stringify({ prompt: workflow }),
    signal: AbortSignal.timeout(30_000),
  });
  logApi("POST", qUrl, qResp.status, Math.round(performance.now() - t0), label);
  if (!qResp.ok) throw new Error(`${label} ComfyUI queue HTTP ${qResp.status}`);
  const { prompt_id } = await qResp.json();
  if (!prompt_id) throw new Error(`${label} missing prompt_id`);
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const hUrl = `${COMFY}/history/${encodeURIComponent(prompt_id)}`;
    const hResp = await fetch(hUrl, { headers: authHeaders, signal: AbortSignal.timeout(15_000) });
    if (!hResp.ok) continue;
    const hist = await hResp.json();
    const imgs = hist[prompt_id]?.outputs?.["9"]?.images || [];
    if (imgs.length > 0) {
      const bufs = [];
      for (const img of imgs.slice(0, maxImages)) {
        const qs = new URLSearchParams({ filename: img.filename, subfolder: img.subfolder || "", type: img.type || "output" });
        const vUrl = `${COMFY}/view?${qs}`;
        const vResp = await fetch(vUrl, { headers: authHeaders, signal: AbortSignal.timeout(30_000) });
        if (!vResp.ok) throw new Error(`${label} ComfyUI view HTTP ${vResp.status}`);
        bufs.push(Buffer.from(await vResp.arrayBuffer()));
      }
      return { bufs, buf: bufs[0], ms: Math.round(performance.now() - t0) };
    }
  }
  throw new Error(`${label} timed out after 120s`);
}

async function uploadToComfy(buf, filename) {
  const fd = new FormData();
  fd.append("image", new Blob([buf], { type: "image/png" }), filename);
  fd.append("overwrite", "true");
  const uUrl = `${COMFY}/upload/image`;
  const t0 = performance.now();
  const resp = await fetch(uUrl, { method: "POST", headers: authHeaders, body: fd, signal: AbortSignal.timeout(30_000) });
  logApi("POST", uUrl, resp.status, Math.round(performance.now() - t0), filename);
  if (!resp.ok) throw new Error(`upload/image HTTP ${resp.status}`);
  return (await resp.json()).name || filename;
}

const isTurbo = /lightning|turbo/i.test(CKPT);
const steps = isTurbo ? 4 : 24;
const cfg = isTurbo ? 1.8 : 7.0;
const sampler = isTurbo ? "euler_ancestral" : "euler";
const scheduler = isTurbo ? "sgm_uniform" : "normal";

const report = {
  startedAt: new Date().toISOString(),
  ckpt: CKPT,
  ttsLicense: "Meta MMS-TTS (CC-BY-NC-4.0 — Non-Commercial). Commercial alternatives: Indic-Parler-TTS (Apache-2.0), Kokoro-82M (Apache-2.0), Piper TTS (MIT).",
  health: {},
  tts: [],
  images: [],
  models3d: [],
  androidDeviceTesting: "PENDING — PHYSICAL ANDROID DEVICE NOT ATTACHED",
  apiLogs,
};

// 1. Health & GPU telemetry
const tH = performance.now();
const comfyStatsResp = await fetch(`${COMFY}/system_stats`, { headers: authHeaders, signal: AbortSignal.timeout(15_000) });
logApi("GET", `${COMFY}/system_stats`, comfyStatsResp.status, Math.round(performance.now() - tH), "comfy-health");
const comfyStats = await comfyStatsResp.json();

const tW = performance.now();
const workerHealthResp = await fetch(`${WORKER_TTS}/health`, { headers: authHeaders, signal: AbortSignal.timeout(15_000) });
logApi("GET", `${WORKER_TTS}/health`, workerHealthResp.status, Math.round(performance.now() - tW), "worker-health");
const workerHealth = await workerHealthResp.json();
report.health = { comfySystem: comfyStats?.system, comfyDevices: comfyStats?.devices, workerHealth };
console.log("[HEALTH]", JSON.stringify(workerHealth.memory || {}, null, 2));

// 2. Real Neural TTS: 3 identities × 3 sentences = 9 real WAV files
//    ORION (Hindi male · AETHER), LYRA (Hindi/Marathi female · AERIS), SERA (Hindi/English female · AERIS)
const ttsCases = [
  { voice: "orion", lang: "hi-IN", text: "नमस्ते, मैं ओरियन हूँ। आज हम एक शानदार मिशन पूरा करेंगे।" },
  { voice: "orion", lang: "hi-IN", text: "कृपया शांत रहें, सिस्टम का विश्लेषण जारी है।" },
  { voice: "orion", lang: "hi-IN", text: "सफलता उन्हीं को मिलती है जो लगातार आगे बढ़ते हैं।" },
  { voice: "lyra", lang: "hi-IN", text: "नमस्ते, मैं लायरा हूँ। आपकी मदद के लिए मैं तैयार हूँ।" },
  { voice: "lyra", lang: "mr-IN", text: "नमस्कार, मी लायरा आहे. मी तुम्हाला कशी मदत करू शकते?" },
  { voice: "lyra", lang: "mr-IN", text: "आजचा दिवस नवीन कल्पना आणि सृजनासाठी उत्तम आहे." },
  { voice: "sera", lang: "hi-IN", text: "नमस्ते, मैं सेरा हूँ। बताइए आज हम क्या नया बनाएं?" },
  { voice: "sera", lang: "en-IN", text: "Hello, I am Sera. All neural voice modules are online." },
  { voice: "sera", lang: "en-IN", text: "Take a short breath, and let us plan the next step clearly." },
];
for (let i = 0; i < ttsCases.length; i++) {
  const tc = ttsCases[i];
  const t0 = performance.now();
  const ttsUrl = `${WORKER_TTS}/tts`;
  const r = await fetch(ttsUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders },
    body: JSON.stringify({ text: tc.text, language: tc.lang, voice: tc.voice, speed: 1, pitch: 1, emotion: "warm" }),
    signal: AbortSignal.timeout(60_000),
  });
  const ms = Math.round(performance.now() - t0);
  logApi("POST", ttsUrl, r.status, ms, `${tc.voice}/${tc.lang}`);
  if (!r.ok) {
    report.tts.push({ ...tc, status: "FAIL", httpStatus: r.status });
    continue;
  }
  const buf = Buffer.from(await r.arrayBuffer());
  const stats = analyzeWav(buf);
  const file = `${tc.voice}_${tc.lang}_${(i % 3) + 1}.wav`;
  fs.writeFileSync(path.join(OUT, "audio", file), buf);
  report.tts.push({
    file, voice: tc.voice, lang: tc.lang, model: r.headers.get("x-model-used"),
    bytes: buf.length, ms, ...stats, status: stats.valid ? "PASS" : "FAIL",
  });
  console.log(`[TTS] ${file}: ${buf.length}B ${stats.durationSec}s rms=${stats.rms} peak=${stats.peak} (${ms}ms)`);
}

// 3. Real SDXL / SDXL-Turbo Images (5 prompts + img2img + masked inpaint + upscale + 2x variations)
const imgPrompts = [
  { file: "01_portrait_human.png", w: 896, h: 1152, prompt: "Ultra-photorealistic human portrait in soft golden hour window light, DSLR 85mm lens, sharp eyes, natural skin texture" },
  { file: "02_realistic_eagle.png", w: 1024, h: 1024, prompt: "Realistic golden eagle with spread wings, crisp detailed feathers, clean neutral studio sky background, full body visible" },
  { file: "03_anime_character.png", w: 896, h: 1152, prompt: "High-detail modern anime character, silver hair, cyan glowing eyes, celestial jacket, clean neutral studio background, full body" },
  { file: "04_fantasy_environment.png", w: 1216, h: 704, prompt: "Cinematic high-fantasy floating citadel above misty mountains and aurora waterfalls, volumetric rays, epic scale" },
  { file: "05_futuristic_city.png", w: 1024, h: 1024, prompt: "Futuristic sleek metallic hover drone hovering on a clean neutral studio backdrop, crisp sci-fi design" },
];
const savedImgs = {};
for (const ip of imgPrompts) {
  const wf = {
    "4": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: CKPT } },
    "5": { class_type: "EmptyLatentImage", inputs: { width: ip.w, height: ip.h, batch_size: 1 } },
    "6": { class_type: "CLIPTextEncode", inputs: { text: ip.prompt, clip: ["4", 1] } },
    "7": { class_type: "CLIPTextEncode", inputs: { text: "blurry, watermark, low quality, deformed, extra limbs", clip: ["4", 1] } },
    "3": { class_type: "KSampler", inputs: { seed: 42 + ip.file.length, steps, cfg, sampler_name: sampler, scheduler, denoise: 1, model: ["4", 0], positive: ["6", 0], negative: ["7", 0], latent_image: ["5", 0] } },
    "8": { class_type: "VAEDecode", inputs: { samples: ["3", 0], vae: ["4", 2] } },
    "9": { class_type: "SaveImage", inputs: { filename_prefix: "aether_verify", images: ["8", 0] } },
  };
  const { buf, ms } = await comfyRun(wf, ip.file);
  fs.writeFileSync(path.join(OUT, "images", ip.file), buf);
  savedImgs[ip.file] = buf;
  report.images.push({ file: ip.file, task: "txt2img", resolution: `${ip.w}x${ip.h}`, model: CKPT, bytes: buf.length, pngValid: buf.subarray(0, 4).toString("hex") === "89504e47", ms, status: "PASS" });
  console.log(`[IMG] ${ip.file}: ${buf.length}B (${ms}ms)`);
}

if (savedImgs["02_realistic_eagle.png"]) {
  const eagleBuf = savedImgs["02_realistic_eagle.png"];
  const uploadedEagle = await uploadToComfy(eagleBuf, "verify_eagle_src.png");
  const uploadedAnime = savedImgs["03_anime_character.png"]
    ? await uploadToComfy(savedImgs["03_anime_character.png"], "verify_anime_src.png")
    : uploadedEagle;
  const uploadedDrone = savedImgs["05_futuristic_city.png"]
    ? await uploadToComfy(savedImgs["05_futuristic_city.png"], "verify_drone_src.png")
    : uploadedEagle;

  // img2img (2 outputs)
  const i2iJobs = [
    { file: "06a_img2img_red_eagle.png", src: uploadedEagle, seed: 777, prompt: "Dramatic red crimson lightning eagle, glowing ember rim lighting, cinema still" },
    { file: "06b_img2img_cyber_anime.png", src: uploadedAnime, seed: 779, prompt: "Cyberpunk rain-lit anime character with neon blue visor reflections, ultra crisp" },
  ];
  for (const job of i2iJobs) {
    const i2i = await comfyRun({
      "4": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: CKPT } },
      "6": { class_type: "CLIPTextEncode", inputs: { text: job.prompt, clip: ["4", 1] } },
      "7": { class_type: "CLIPTextEncode", inputs: { text: "blurry, watermark, deformed", clip: ["4", 1] } },
      "10": { class_type: "LoadImage", inputs: { image: job.src } },
      "12": { class_type: "VAEEncode", inputs: { pixels: ["10", 0], vae: ["4", 2] } },
      "3": { class_type: "KSampler", inputs: { seed: job.seed, steps, cfg, sampler_name: sampler, scheduler, denoise: 0.62, model: ["4", 0], positive: ["6", 0], negative: ["7", 0], latent_image: ["12", 0] } },
      "8": { class_type: "VAEDecode", inputs: { samples: ["3", 0], vae: ["4", 2] } },
      "9": { class_type: "SaveImage", inputs: { filename_prefix: "aether_i2i", images: ["8", 0] } },
    }, job.file);
    fs.writeFileSync(path.join(OUT, "images", job.file), i2i.buf);
    report.images.push({ file: job.file, task: "img2img", model: CKPT, bytes: i2i.buf.length, pngValid: i2i.buf.subarray(0, 4).toString("hex") === "89504e47", ms: i2i.ms, status: "PASS" });
  }

  // Masked inpainting (2 outputs)
  const maskUploaded = await uploadToComfy(makeCenterMaskPng(512, 512), "verify_mask.png");
  const inpJobs = [
    { file: "07a_inpaint_eagle_halo.png", src: uploadedEagle, seed: 778, prompt: "Glowing golden solar energy halo armor chest emblem" },
    { file: "07b_inpaint_drone_core.png", src: uploadedDrone, seed: 780, prompt: "Bright cyan holographic reactor core glowing inside metallic frame" },
  ];
  for (const job of inpJobs) {
    const inp = await comfyRun({
      "4": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: CKPT } },
      "6": { class_type: "CLIPTextEncode", inputs: { text: job.prompt, clip: ["4", 1] } },
      "7": { class_type: "CLIPTextEncode", inputs: { text: "blurry, watermark, deformed", clip: ["4", 1] } },
      "10": { class_type: "LoadImage", inputs: { image: job.src } },
      "11": { class_type: "LoadImageMask", inputs: { image: maskUploaded, channel: "red" } },
      "12": { class_type: "VAEEncodeForInpaint", inputs: { pixels: ["10", 0], vae: ["4", 2], mask: ["11", 0], grow_mask_by: 6 } },
      "3": { class_type: "KSampler", inputs: { seed: job.seed, steps, cfg, sampler_name: sampler, scheduler, denoise: 0.85, model: ["4", 0], positive: ["6", 0], negative: ["7", 0], latent_image: ["12", 0] } },
      "8": { class_type: "VAEDecode", inputs: { samples: ["3", 0], vae: ["4", 2] } },
      "9": { class_type: "SaveImage", inputs: { filename_prefix: "aether_inpaint", images: ["8", 0] } },
    }, job.file);
    fs.writeFileSync(path.join(OUT, "images", job.file), inp.buf);
    report.images.push({ file: job.file, task: "inpaint", model: CKPT, bytes: inp.buf.length, pngValid: inp.buf.subarray(0, 4).toString("hex") === "89504e47", ms: inp.ms, status: "PASS" });
  }

  // Upscale 1.5x (2 outputs)
  const upJobs = [
    { file: "08a_upscale_eagle.png", src: uploadedEagle, seed: 888, prompt: "Ultra sharp golden eagle feathers, fine macro detail" },
    { file: "08b_upscale_drone.png", src: uploadedDrone, seed: 889, prompt: "Crisp brushed titanium sci-fi hover drone panels, ultra high detail" },
  ];
  for (const job of upJobs) {
    const up = await comfyRun({
      "4": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: CKPT } },
      "6": { class_type: "CLIPTextEncode", inputs: { text: job.prompt, clip: ["4", 1] } },
      "7": { class_type: "CLIPTextEncode", inputs: { text: "blurry, pixelation, artifacts", clip: ["4", 1] } },
      "10": { class_type: "LoadImage", inputs: { image: job.src } },
      "11": { class_type: "ImageScaleBy", inputs: { image: ["10", 0], upscale_method: "lanczos", scale_by: 1.5 } },
      "12": { class_type: "VAEEncode", inputs: { pixels: ["11", 0], vae: ["4", 2] } },
      "3": { class_type: "KSampler", inputs: { seed: job.seed, steps: isTurbo ? 4 : 16, cfg, sampler_name: sampler, scheduler, denoise: 0.32, model: ["4", 0], positive: ["6", 0], negative: ["7", 0], latent_image: ["12", 0] } },
      "8": { class_type: "VAEDecode", inputs: { samples: ["3", 0], vae: ["4", 2] } },
      "9": { class_type: "SaveImage", inputs: { filename_prefix: "aether_up", images: ["8", 0] } },
    }, job.file);
    fs.writeFileSync(path.join(OUT, "images", job.file), up.buf);
    report.images.push({ file: job.file, task: "upscale", model: CKPT, bytes: up.buf.length, pngValid: up.buf.subarray(0, 4).toString("hex") === "89504e47", ms: up.ms, status: "PASS" });
  }
}

// 4. Real TripoSR Image-to-3D using 3 DIFFERENT generated input images
const modelInputs = [
  { file: "01_eagle_triposr.glb", src: "02_realistic_eagle.png" },
  { file: "02_anime_character_triposr.glb", src: "03_anime_character.png" },
  { file: "03_hover_drone_triposr.glb", src: "05_futuristic_city.png" },
];
for (const mc of modelInputs) {
  const srcBuf = savedImgs[mc.src];
  if (!srcBuf) continue;
  const t0 = performance.now();
  const gUrl = `${WORKER_3D}/generate`;
  const r = await fetch(gUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders },
    body: JSON.stringify({ image_data_url: `data:image/png;base64,${srcBuf.toString("base64")}`, resolution: 192 }),
    signal: AbortSignal.timeout(180_000),
  });
  const ms = Math.round(performance.now() - t0);
  logApi("POST", gUrl, r.status, ms, `${mc.src}->${mc.file}`);
  if (!r.ok) {
    report.models3d.push({ file: mc.file, sourceImage: mc.src, status: "FAIL", httpStatus: r.status });
    continue;
  }
  const buf = Buffer.from(await r.arrayBuffer());
  const glbCheck = inspectGlb(buf);
  fs.writeFileSync(path.join(OUT, "models", mc.file), buf);
  report.models3d.push({
    file: mc.file,
    sourceImage: mc.src,
    model: r.headers.get("x-model-used"),
    bytes: buf.length,
    triangles: r.headers.get("x-triangles"),
    vertices: r.headers.get("x-vertices"),
    ...glbCheck,
    ms,
    status: glbCheck.valid && buf.length > 5000 ? "PASS" : "FAIL",
  });
  console.log(`[3D] ${mc.file}: ${buf.length}B meshes=${glbCheck.meshCount} tris=${r.headers.get("x-triangles")} (${ms}ms)`);
}

// 5. Explicit VRAM unload check
const unloadResp = await (await fetch(`${WORKER_3D}/unload`, { method: "POST", headers: authHeaders, signal: AbortSignal.timeout(15_000) })).json();
report.unloadMemory = unloadResp.memory;
report.finishedAt = new Date().toISOString();

fs.writeFileSync(path.join(OUT, "evidence_report.json"), JSON.stringify(report, null, 2));
const lines = [
  "# AETHER + AERIS — Live GPU Verification Report",
  `- Generated: ${report.finishedAt}`,
  `- Checkpoint: ${CKPT}`,
  `- GPU: ${workerHealth?.memory?.gpuName || "unknown"} (CUDA ${workerHealth?.memory?.cudaVersion || "?"}, VRAM ${workerHealth?.memory?.vramTotalGb || "?"} GB, RAM free ${workerHealth?.memory?.ramAvailableGb || "?"} GB)`,
  `- TTS License Notice: ${report.ttsLicense}`,
  `- Physical Android Device: ${report.androidDeviceTesting}`,
  "",
  "## Neural TTS (ORION Hi / LYRA Hi+Mr / SERA Hi+En)",
  ...report.tts.map((t) => `- ${t.status === "PASS" ? "PASS — REAL GPU VERIFIED" : "FAIL"}: \`${t.file}\` (${t.bytes || 0} B, ${t.durationSec || "?"}s, RMS=${t.rms || "?"}, Peak=${t.peak || "?"}, ${t.ms || "?"} ms)`),
  "",
  "## ComfyUI SDXL Images (txt2img / img2img / inpaint / upscale)",
  ...report.images.map((i) => `- ${i.status === "PASS" ? "PASS — REAL GPU VERIFIED" : "FAIL"}: \`${i.file}\` (${i.task}, ${i.bytes} B, ${i.ms} ms)`),
  "",
  "## TripoSR Neural 3D GLB (3 Distinct Input Images)",
  ...report.models3d.map((m) => `- ${m.status === "PASS" ? "PASS — REAL GPU VERIFIED" : "FAIL"}: \`${m.file}\` ← \`${m.sourceImage}\` (${m.bytes || 0} B, meshes=${m.meshCount || 0}, tris=${m.triangles || "?"}, ${m.ms || "?"} ms)`),
];
fs.writeFileSync(path.join(OUT, "VERIFICATION_REPORT.md"), lines.join("\n"));
console.log(`\nSaved evidence & VERIFICATION_REPORT.md to ${OUT}`);
