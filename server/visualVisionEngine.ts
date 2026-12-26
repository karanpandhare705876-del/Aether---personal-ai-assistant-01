import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { createWorker } from "tesseract.js";
import { analyzeScreenContext, type ScreenAnalysisResult } from "./screenUnderstanding.ts";

export interface ImageMetadataSummary {
  ok: boolean;
  width: number;
  height: number;
  format: string;
  channels: number;
  hasAlpha: boolean;
  sizeBytes: number;
  error?: string;
}

export interface VisualDiffResult {
  ok: boolean;
  width: number;
  height: number;
  totalPixels: number;
  changedPixels: number;
  changePct: number;
  screenChanged: boolean;
  threshold: number;
  error?: string;
}

export interface OcrWordBox {
  text: string;
  confidence: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

export interface OcrExtractionResult {
  ok: boolean;
  engine: "tesseract.js";
  language: string;
  text: string;
  confidence: number;
  wordCount: number;
  durationMs: number;
  boxes?: OcrWordBox[];
  error?: string;
}

export interface DetectedUiElement {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  areaPct: number;
  kind: "button_or_chip" | "input_or_bar" | "card_or_panel" | "icon_or_badge";
  avgLuminance: number;
  edgeDensity: number;
}

export interface UiElementDetectionResult {
  ok: boolean;
  width: number;
  height: number;
  elementsCount: number;
  elements: DetectedUiElement[];
  error?: string;
}

function getOcrCacheDir(): string {
  const baseDir = path.resolve(process.env.AETHER_DATA_DIR?.trim() || ".aether-data");
  const dir = path.join(baseDir, "ocr-cache");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function decodeImageBuffer(input: string | Buffer): Buffer {
  if (Buffer.isBuffer(input)) return input;
  const trimmed = String(input || "").trim();
  const dataUrlMatch = /^data:image\/[a-zA-Z0-9+.-]+;base64,(.+)$/.exec(trimmed);
  if (dataUrlMatch) {
    return Buffer.from(dataUrlMatch[1], "base64");
  }
  return Buffer.from(trimmed, "base64");
}

export async function inspectImageMetadata(input: string | Buffer): Promise<ImageMetadataSummary> {
  try {
    const buf = decodeImageBuffer(input);
    const meta = await sharp(buf).metadata();
    return {
      ok: true,
      width: meta.width || 0,
      height: meta.height || 0,
      format: meta.format || "unknown",
      channels: meta.channels || 0,
      hasAlpha: Boolean(meta.hasAlpha),
      sizeBytes: buf.length,
    };
  } catch (err) {
    return {
      ok: false,
      width: 0,
      height: 0,
      format: "unknown",
      channels: 0,
      hasAlpha: false,
      sizeBytes: 0,
      error: err instanceof Error ? err.message : "Failed to inspect image metadata.",
    };
  }
}

export async function compareScreenshotsVisually(
  beforeInput: string | Buffer,
  afterInput: string | Buffer,
  options?: { threshold?: number; minChangePct?: number }
): Promise<VisualDiffResult> {
  const threshold = Math.max(0.01, Math.min(1, options?.threshold ?? 0.1));
  const minChangePct = Math.max(0.01, options?.minChangePct ?? 0.2);

  try {
    const beforeBuf = decodeImageBuffer(beforeInput);
    const afterBuf = decodeImageBuffer(afterInput);

    const beforeMeta = await sharp(beforeBuf).metadata();
    const width = Math.max(1, Math.min(1280, beforeMeta.width || 640));
    const height = Math.max(1, Math.min(720, beforeMeta.height || 360));

    const normBefore = await sharp(beforeBuf)
      .resize(width, height, { fit: "fill" })
      .ensureAlpha()
      .png()
      .toBuffer();
    const normAfter = await sharp(afterBuf)
      .resize(width, height, { fit: "fill" })
      .ensureAlpha()
      .png()
      .toBuffer();

    const imgA = PNG.sync.read(normBefore);
    const imgB = PNG.sync.read(normAfter);
    const diff = new PNG({ width, height });

    const changedPixels = pixelmatch(imgA.data, imgB.data, diff.data, width, height, {
      threshold,
    });
    const totalPixels = width * height;
    const changePct = Math.round((changedPixels / totalPixels) * 10000) / 100;

    return {
      ok: true,
      width,
      height,
      totalPixels,
      changedPixels,
      changePct,
      screenChanged: changePct >= minChangePct,
      threshold,
    };
  } catch (err) {
    return {
      ok: false,
      width: 0,
      height: 0,
      totalPixels: 0,
      changedPixels: 0,
      changePct: 0,
      screenChanged: false,
      threshold,
      error: err instanceof Error ? err.message : "Visual diff failed.",
    };
  }
}

export async function extractTextWithOcr(
  input: string | Buffer,
  language = "eng"
): Promise<OcrExtractionResult> {
  const safeLang = /^[a-z]{3}(?:\+[a-z]{3})?$/.test(language) ? language : "eng";
  const startedAt = Date.now();
  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
  try {
    const rawBuf = decodeImageBuffer(input);
    // Normalize screenshot for sharper OCR accuracy
    const prepped = await sharp(rawBuf).grayscale().png().toBuffer();

    const cachePath = getOcrCacheDir();
    worker = await createWorker(safeLang, 1, {
      cachePath,
      logger: () => {
        // silence verbose stdout progress
      },
    });
    const ret = await worker.recognize(prepped);
    const text = String(ret.data.text || "").trim();
    const confidence = Math.round(Number(ret.data.confidence || 0) * 100) / 100;
    const wordCount = text ? text.split(/\s+/).filter(Boolean).length : 0;
    const rawWords = (ret.data as any)?.words;
    const boxes: OcrWordBox[] = Array.isArray(rawWords)
      ? rawWords
          .slice(0, 120)
          .filter((w: any) => w?.text && w?.bbox)
          .map((w: any) => ({
            text: String(w.text).slice(0, 80),
            confidence: Math.round(Number(w.confidence || 0) * 100) / 100,
            bbox: {
              x0: Number(w.bbox.x0 || 0),
              y0: Number(w.bbox.y0 || 0),
              x1: Number(w.bbox.x1 || 0),
              y1: Number(w.bbox.y1 || 0),
            },
          }))
      : [];

    return {
      ok: true,
      engine: "tesseract.js",
      language: safeLang,
      text,
      confidence,
      wordCount,
      durationMs: Date.now() - startedAt,
      boxes,
    };
  } catch (err) {
    return {
      ok: false,
      engine: "tesseract.js",
      language: safeLang,
      text: "",
      confidence: 0,
      wordCount: 0,
      durationMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : "Local OCR failed (traineddata may require one-time download).",
    };
  } finally {
    if (worker) {
      await worker.terminate().catch(() => {});
    }
  }
}

export async function observeAndUnderstandScreen(params: {
  hierarchyJson?: string;
  screenshotDataUrl?: string;
  currentGoal?: string;
  runOcr?: boolean;
}): Promise<ScreenAnalysisResult & { imageMeta?: ImageMetadataSummary; ocr?: OcrExtractionResult }> {
  const base = analyzeScreenContext({
    hierarchyJson: params.hierarchyJson,
    screenshotDataUrl: params.screenshotDataUrl,
    currentGoal: params.currentGoal,
  });

  if (!params.screenshotDataUrl) return base;

  const imageMeta = await inspectImageMetadata(params.screenshotDataUrl);
  const ocr =
    params.runOcr && !base.blockedBySecurityGate
      ? await extractTextWithOcr(params.screenshotDataUrl)
      : undefined;

  return {
    ...base,
    imageMeta,
    ocr,
  };
}

/**
 * Lightweight local UI element region detector using Sharp raw pixel buffers.
 * Detects rectangular contrast-bounded UI regions (buttons, bars, cards, icons)
 * via edge magnitude grid clustering + connected components.
 */
export async function detectUiElementsFromScreenshot(
  input: string | Buffer,
  options?: { maxElements?: number }
): Promise<UiElementDetectionResult> {
  const maxElements = Math.max(1, Math.min(40, options?.maxElements ?? 24));
  try {
    const rawBuf = decodeImageBuffer(input);
    const meta = await sharp(rawBuf).metadata();
    const origW = meta.width || 0;
    const origH = meta.height || 0;
    if (origW <= 0 || origH <= 0) {
      return { ok: false, width: 0, height: 0, elementsCount: 0, elements: [], error: "Invalid image dimensions." };
    }

    const workW = Math.min(240, origW);
    const workH = Math.max(1, Math.round((origH / origW) * workW));
    const scaleX = origW / workW;
    const scaleY = origH / workH;

    const { data, info } = await sharp(rawBuf)
      .resize(workW, workH, { fit: "fill" })
      .removeAlpha()
      .toColorspace("b-w")
      .raw()
      .toBuffer({ resolveWithObject: true });

    const w = info.width;
    const h = info.height;
    const ch = info.channels || 1;
    const px = (x: number, y: number): number => data[(y * w + x) * ch];

    // Estimate dominant background luminance via 16-bin histogram mode across whole image
    const bins = new Int32Array(16);
    const binSums = new Float64Array(16);
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const lum = px(x, y);
        const bi = Math.min(15, lum >> 4);
        bins[bi] += 1;
        binSums[bi] += lum;
      }
    }
    let bestBin = 0;
    for (let i = 1; i < 16; i++) {
      if (bins[i] > bins[bestBin]) bestBin = i;
    }
    const bgLum = bins[bestBin] > 0 ? binSums[bestBin] / bins[bestBin] : 128;

    // Compute cell-based edge activity + mean luminance
    const cell = 6;
    const gw = Math.ceil(w / cell);
    const gh = Math.ceil(h / cell);
    const active = new Uint8Array(gw * gh);
    const cellLum = new Float32Array(gw * gh);
    const cellEdge = new Float32Array(gw * gh);

    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        let edgeSum = 0;
        let lumSum = 0;
        let count = 0;
        const yEnd = Math.min(h - 1, (gy + 1) * cell);
        const xEnd = Math.min(w - 1, (gx + 1) * cell);
        for (let y = gy * cell; y < yEnd; y++) {
          for (let x = gx * cell; x < xEnd; x++) {
            const lum = px(x, y);
            lumSum += lum;
            const dx = Math.abs(px(x + 1, y) - lum);
            const dy = Math.abs(px(x, y + 1) - lum);
            if (dx + dy > 22) edgeSum += 1;
            count += 1;
          }
        }
        const ci = gy * gw + gx;
        const avgL = count > 0 ? lumSum / count : bgLum;
        const edgeRatio = count > 0 ? edgeSum / count : 0;
        cellLum[ci] = avgL;
        cellEdge[ci] = edgeRatio;
        if (edgeRatio >= 0.08 || Math.abs(avgL - bgLum) >= 28) {
          active[ci] = 1;
        }
      }
    }

    // BFS connected components across grid
    const visited = new Uint8Array(gw * gh);
    const elements: DetectedUiElement[] = [];
    const totalArea = origW * origH;

    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        const start = gy * gw + gx;
        if (!active[start] || visited[start]) continue;

        const queue = [start];
        visited[start] = 1;
        let minGx = gx;
        let maxGx = gx;
        let minGy = gy;
        let maxGy = gy;
        let lumAcc = 0;
        let edgeAcc = 0;
        let cells = 0;

        while (queue.length > 0) {
          const cur = queue.pop()!;
          const cx = cur % gw;
          const cy = Math.floor(cur / gw);
          minGx = Math.min(minGx, cx);
          maxGx = Math.max(maxGx, cx);
          minGy = Math.min(minGy, cy);
          maxGy = Math.max(maxGy, cy);
          lumAcc += cellLum[cur];
          edgeAcc += cellEdge[cur];
          cells += 1;

          const neighbors = [
            cx > 0 ? cur - 1 : -1,
            cx < gw - 1 ? cur + 1 : -1,
            cy > 0 ? cur - gw : -1,
            cy < gh - 1 ? cur + gw : -1,
          ];
          for (const n of neighbors) {
            if (n >= 0 && active[n] && !visited[n]) {
              visited[n] = 1;
              queue.push(n);
            }
          }
        }

        const x = Math.round(minGx * cell * scaleX);
        const y = Math.round(minGy * cell * scaleY);
        const width = Math.min(origW - x, Math.round((maxGx - minGx + 1) * cell * scaleX));
        const height = Math.min(origH - y, Math.round((maxGy - minGy + 1) * cell * scaleY));
        const areaPct = Math.round(((width * height) / totalArea) * 10000) / 100;
        if (width < 14 || height < 14 || areaPct > 92) continue;

        const aspect = width / Math.max(1, height);
        let kind: DetectedUiElement["kind"] = "card_or_panel";
        if (width <= 56 && height <= 56) kind = "icon_or_badge";
        else if (aspect >= 3.6 && height <= 90) kind = "input_or_bar";
        else if (areaPct <= 14) kind = "button_or_chip";

        elements.push({
          id: `ui-${elements.length + 1}`,
          x,
          y,
          width,
          height,
          areaPct,
          kind,
          avgLuminance: Math.round(lumAcc / Math.max(1, cells)),
          edgeDensity: Math.round((edgeAcc / Math.max(1, cells)) * 1000) / 1000,
        });
      }
    }

    elements.sort((a, b) => b.areaPct - a.areaPct);
    const trimmed = elements.slice(0, maxElements);
    return {
      ok: true,
      width: origW,
      height: origH,
      elementsCount: trimmed.length,
      elements: trimmed,
    };
  } catch (err) {
    return {
      ok: false,
      width: 0,
      height: 0,
      elementsCount: 0,
      elements: [],
      error: err instanceof Error ? err.message : "UI element detection failed.",
    };
  }
}
