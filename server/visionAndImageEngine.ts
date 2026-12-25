import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import zlib from "node:zlib";

export interface ImagePixelTelemetry {
  sampledPixels: number;
  meanLuminance: number; // 0..255
  rmsContrast: number;
  brightnessLabel: "dark" | "balanced" | "bright";
  meanRgb: { r: number; g: number; b: number };
  dominantColorFamily: string;
  transparentRatio: number; // 0..1
  edgeDensity: number; // 0..1
  complexityLabel: "minimal" | "moderate" | "detailed";
}

export interface VisionAnalysisResult {
  valid: boolean;
  format: "png" | "jpeg" | "gif" | "webp" | "bmp" | "svg" | "unknown";
  mimeType: string;
  filename?: string;
  byteLength: number;
  width: number | null;
  height: number | null;
  aspectRatioLabel: string | null;
  channelsOrColorMode: string;
  bitDepth?: number;
  hasAlpha?: boolean;
  animated?: boolean;
  metadataEntries: Array<{ key: string; value: string }>;
  extractedTexts: string[];
  svgPalette?: string[];
  pixelTelemetry?: ImagePixelTelemetry;
  formattedReport: string;
  honestLimitations: string;
}

export interface ProceduralImageResult {
  dataUrl: string;
  base64: string;
  mimeType: "image/png";
  width: number;
  height: number;
  aspectRatio: string;
  styleUsed: string;
  caption: string;
  seed: string;
}

// ============================================================================
// 1. CRC32 & PURE-TS PNG ENCODER / DECODER
// ============================================================================

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Buffer {
  const typeBytes = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, Buffer.from(data)]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBytes, Buffer.from(data), crcBuf]);
}

export function encodeRgbaToPng(
  width: number,
  height: number,
  rgba: Uint8Array,
  textMetadata?: Record<string, string>
): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const rawScanlines = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    rawScanlines[rowStart] = 0; // Filter type 0 (None)
    const srcStart = y * stride;
    rawScanlines.set(rgba.subarray(srcStart, srcStart + stride), rowStart + 1);
  }

  const compressed = zlib.deflateSync(rawScanlines, { level: 6 });

  const chunks: Buffer[] = [signature, makePngChunk("IHDR", ihdr)];
  if (textMetadata) {
    for (const [k, v] of Object.entries(textMetadata)) {
      const cleanKey = k.replace(/[^\x20-\x7e]/g, "").slice(0, 40);
      const cleanVal = v.replace(/[^\x20-\x7e]/g, " ").slice(0, 200);
      if (cleanKey && cleanVal) {
        const textData = Buffer.concat([
          Buffer.from(cleanKey, "latin1"),
          Buffer.from([0]),
          Buffer.from(cleanVal, "latin1"),
        ]);
        chunks.push(makePngChunk("tEXt", textData));
      }
    }
  }
  chunks.push(makePngChunk("IDAT", compressed));
  chunks.push(makePngChunk("IEND", Buffer.alloc(0)));
  return Buffer.concat(chunks);
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

interface DecodedPngData {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  interlace: number;
  rgba: Uint8Array | null;
  metadata: Array<{ key: string; value: string }>;
}

function decodePngBuffer(buf: Buffer): DecodedPngData | null {
  if (buf.length < 33) return null;
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) {
    if (buf[i] !== sig[i]) return null;
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  let interlace = 0;
  let palette: Buffer | null = null;
  const idatParts: Buffer[] = [];
  const metadata: Array<{ key: string; value: string }> = [];

  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString("ascii");
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buf.length) break;
    const data = buf.subarray(dataStart, dataEnd);

    if (type === "IHDR" && data.length >= 13) {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === "PLTE") {
      palette = Buffer.from(data);
    } else if (type === "IDAT") {
      idatParts.push(data);
    } else if (type === "tEXt") {
      const nul = data.indexOf(0);
      if (nul > 0 && metadata.length < 10) {
        metadata.push({
          key: data.subarray(0, nul).toString("latin1"),
          value: data.subarray(nul + 1).toString("latin1").slice(0, 240),
        });
      }
    } else if (type === "pHYs" && data.length >= 9) {
      const ppuX = data.readUInt32BE(0);
      const unit = data[8];
      if (unit === 1 && ppuX > 0) {
        metadata.push({ key: "DPI", value: `${Math.round(ppuX / 39.3701)}` });
      }
    } else if (type === "IEND") {
      break;
    }

    offset = dataEnd + 4;
  }

  if (width <= 0 || height <= 0) return null;

  // Unfilter 8-bit non-interlaced PNGs up to 24MP cleanly for pixel vision/editing
  let rgba: Uint8Array | null = null;
  if (
    idatParts.length > 0 &&
    interlace === 0 &&
    bitDepth === 8 &&
    width * height <= 6_000_000 &&
    [0, 2, 3, 4, 6].includes(colorType)
  ) {
    try {
      const raw = zlib.inflateSync(Buffer.concat(idatParts));
      const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : 1;
      const scanLen = width * bpp;
      if (raw.length >= height * (scanLen + 1)) {
        const unfiltered = new Uint8Array(height * scanLen);
        for (let y = 0; y < height; y++) {
          const filter = raw[y * (scanLen + 1)];
          const srcRow = y * (scanLen + 1) + 1;
          const dstRow = y * scanLen;
          for (let x = 0; x < scanLen; x++) {
            const rawByte = raw[srcRow + x];
            const a = x >= bpp ? unfiltered[dstRow + x - bpp] : 0;
            const b = y > 0 ? unfiltered[dstRow - scanLen + x] : 0;
            const c = x >= bpp && y > 0 ? unfiltered[dstRow - scanLen + x - bpp] : 0;
            let val = rawByte;
            if (filter === 1) val = (rawByte + a) & 0xff;
            else if (filter === 2) val = (rawByte + b) & 0xff;
            else if (filter === 3) val = (rawByte + ((a + b) >> 1)) & 0xff;
            else if (filter === 4) val = (rawByte + paethPredictor(a, b, c)) & 0xff;
            unfiltered[dstRow + x] = val;
          }
        }

        rgba = new Uint8Array(width * height * 4);
        for (let i = 0; i < width * height; i++) {
          const dst = i * 4;
          if (colorType === 6) {
            const src = i * 4;
            rgba[dst] = unfiltered[src];
            rgba[dst + 1] = unfiltered[src + 1];
            rgba[dst + 2] = unfiltered[src + 2];
            rgba[dst + 3] = unfiltered[src + 3];
          } else if (colorType === 2) {
            const src = i * 3;
            rgba[dst] = unfiltered[src];
            rgba[dst + 1] = unfiltered[src + 1];
            rgba[dst + 2] = unfiltered[src + 2];
            rgba[dst + 3] = 255;
          } else if (colorType === 4) {
            const src = i * 2;
            const v = unfiltered[src];
            rgba[dst] = v;
            rgba[dst + 1] = v;
            rgba[dst + 2] = v;
            rgba[dst + 3] = unfiltered[src + 1];
          } else if (colorType === 0) {
            const v = unfiltered[i];
            rgba[dst] = v;
            rgba[dst + 1] = v;
            rgba[dst + 2] = v;
            rgba[dst + 3] = 255;
          } else if (colorType === 3) {
            const idx = unfiltered[i] * 3;
            rgba[dst] = palette && idx + 2 < palette.length ? palette[idx] : 128;
            rgba[dst + 1] = palette && idx + 2 < palette.length ? palette[idx + 1] : 128;
            rgba[dst + 2] = palette && idx + 2 < palette.length ? palette[idx + 2] : 128;
            rgba[dst + 3] = 255;
          }
        }
      }
    } catch {
      rgba = null;
    }
  }

  return { width, height, bitDepth, colorType, interlace, rgba, metadata };
}

function computeAspectLabel(w: number | null, h: number | null): string | null {
  if (!w || !h) return null;
  const g = (a: number, b: number): number => (b === 0 ? a : g(b, a % b));
  const d = g(w, h);
  const rw = w / d;
  const rh = h / d;
  if (rw <= 32 && rh <= 32) return `${rw}:${rh}`;
  return `${(w / h).toFixed(2)}:1`;
}

function classifyRgbDominantFamily(r: number, g: number, b: number): string {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;
  if (max < 42) return "Deep Shadow / Near-Black";
  if (min > 215 && sat < 0.14) return "Bright White / High-Key Neutral";
  if (sat < 0.16) return "Neutral Gray / Monochrome";
  if (r >= g && r >= b) {
    return g > 140 ? "Warm Gold / Amber" : b > 125 ? "Magenta / Rose" : "Warm Red / Coral";
  }
  if (g >= r && g >= b) {
    return b > 140 ? "Teal / Cyan-Green" : "Emerald / Forest Green";
  }
  return r > 135 ? "Violet / Indigo" : g > 145 ? "Cyan / Sky Blue" : "Cool Blue / Cobalt";
}

function computePixelTelemetry(width: number, height: number, rgba: Uint8Array): ImagePixelTelemetry {
  const stepX = Math.max(1, Math.floor(width / 128));
  const stepY = Math.max(1, Math.floor(height / 128));
  let sumLum = 0;
  let sumLumSq = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let transparentCount = 0;
  let edgeCount = 0;
  let samples = 0;

  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      const idx = (y * width + x) * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const a = rgba[idx + 3];
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sumLum += lum;
      sumLumSq += lum * lum;
      sumR += r;
      sumG += g;
      sumB += b;
      if (a < 250) transparentCount++;

      // Simple 1-step spatial luminance gradient for edge density
      if (x + stepX < width && y + stepY < height) {
        const rightIdx = (y * width + (x + stepX)) * 4;
        const downIdx = ((y + stepY) * width + x) * 4;
        const lumRight =
          0.2126 * rgba[rightIdx] + 0.7152 * rgba[rightIdx + 1] + 0.0722 * rgba[rightIdx + 2];
        const lumDown =
          0.2126 * rgba[downIdx] + 0.7152 * rgba[downIdx + 1] + 0.0722 * rgba[downIdx + 2];
        const grad = Math.abs(lum - lumRight) + Math.abs(lum - lumDown);
        if (grad > 36) edgeCount++;
      }
      samples++;
    }
  }

  const n = Math.max(1, samples);
  const meanLum = sumLum / n;
  const variance = Math.max(0, sumLumSq / n - meanLum * meanLum);
  const rmsContrast = Math.sqrt(variance);
  const meanR = Math.round(sumR / n);
  const meanG = Math.round(sumG / n);
  const meanB = Math.round(sumB / n);
  const edgeDensity = Number((edgeCount / n).toFixed(3));
  const transparentRatio = Number((transparentCount / n).toFixed(3));

  return {
    sampledPixels: samples,
    meanLuminance: Number(meanLum.toFixed(1)),
    rmsContrast: Number(rmsContrast.toFixed(1)),
    brightnessLabel: meanLum < 75 ? "dark" : meanLum > 180 ? "bright" : "balanced",
    meanRgb: { r: meanR, g: meanG, b: meanB },
    dominantColorFamily: classifyRgbDominantFamily(meanR, meanG, meanB),
    transparentRatio,
    edgeDensity,
    complexityLabel: edgeDensity < 0.08 ? "minimal" : edgeDensity > 0.24 ? "detailed" : "moderate",
  };
}

// ============================================================================
// 2. INDEPENDENT COMPUTER VISION / IMAGE TELEMETRY ENGINE
// ============================================================================

function parseBufferInput(params: {
  buffer?: Buffer;
  base64?: string;
  dataUrl?: string;
  mimeType?: string;
}): { buffer: Buffer; inferredMime: string } {
  if (params.buffer) {
    return { buffer: params.buffer, inferredMime: params.mimeType || "application/octet-stream" };
  }
  const raw = params.dataUrl || params.base64 || "";
  const dataUrlMatch = raw.match(/^data:([^;]+);base64,(.+)$/i);
  if (dataUrlMatch) {
    return {
      buffer: Buffer.from(dataUrlMatch[2], "base64"),
      inferredMime: dataUrlMatch[1].toLowerCase(),
    };
  }
  return {
    buffer: Buffer.from(raw, "base64"),
    inferredMime: (params.mimeType || "application/octet-stream").toLowerCase(),
  };
}

export function analyzeImageBinary(params: {
  buffer?: Buffer;
  base64?: string;
  dataUrl?: string;
  mimeType?: string;
  filename?: string;
}): VisionAnalysisResult {
  const { buffer, inferredMime } = parseBufferInput(params);
  const filename = params.filename;
  const honestLimitations =
    "AETHER's offline vision engine extracts exact binary container headers, pixel dimensions, color mode, DPI/EXIF metadata, pixel-level luminance/contrast/palette/edge telemetry (for PNG/BMP), and embedded SVG labels without neural weights. Semantic object recognition and handwritten raster OCR require an active neural vision model.";

  if (!buffer || buffer.length === 0) {
    return {
      valid: false,
      format: "unknown",
      mimeType: inferredMime,
      filename,
      byteLength: 0,
      width: null,
      height: null,
      aspectRatioLabel: null,
      channelsOrColorMode: "empty",
      metadataEntries: [],
      extractedTexts: [],
      formattedReport: "Unable to inspect image: empty binary payload.",
      honestLimitations,
    };
  }

  // 1) SVG inspection
  const headStr = buffer.subarray(0, Math.min(buffer.length, 4096)).toString("utf8").trim();
  if (inferredMime.includes("svg") || /^<\?xml|^<svg\b/i.test(headStr)) {
    const svgText = buffer.toString("utf8");
    const vbMatch = svgText.match(/viewBox=["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
    const wMatch = svgText.match(/\bwidth=["']([\d.]+)(?:px)?["']/i);
    const hMatch = svgText.match(/\bheight=["']([\d.]+)(?:px)?["']/i);
    const width = wMatch ? Math.round(Number(wMatch[1])) : vbMatch ? Math.round(Number(vbMatch[1])) : null;
    const height = hMatch ? Math.round(Number(hMatch[1])) : vbMatch ? Math.round(Number(vbMatch[2])) : null;

    const tagCounts: Record<string, number> = {};
    for (const tag of ["path", "rect", "circle", "ellipse", "polygon", "line", "text"]) {
      const m = svgText.match(new RegExp(`<${tag}\\b`, "gi"));
      if (m && m.length > 0) tagCounts[tag] = m.length;
    }

    const extractedTexts: string[] = [];
    const textMatches = svgText.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/gi);
    for (const tm of textMatches) {
      const clean = tm[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      if (clean && extractedTexts.length < 15) extractedTexts.push(clean);
    }

    const hexColors = [...new Set((svgText.match(/#[0-9a-fA-F]{3,8}\b/g) || []).slice(0, 10))];
    const metadataEntries = Object.entries(tagCounts).map(([k, v]) => ({
      key: `svg:${k}`,
      value: `${v} element(s)`,
    }));

    const reportLines = [
      `**Image Inspection (Vector SVG${filename ? ` · ${filename}` : ""}):**`,
      `- **Dimensions:** ${width && height ? `${width} × ${height} px (${computeAspectLabel(width, height)})` : "Responsive vector"} · Size: ${(buffer.length / 1024).toFixed(1)} KB`,
      `- **Geometry Elements:** ${metadataEntries.map((m) => `${m.key.replace("svg:", "")}: ${m.value}`).join(", ") || "Minimal vector"}`,
      hexColors.length > 0 ? `- **Extracted Hex Palette:** ${hexColors.join(", ")}` : "",
      extractedTexts.length > 0 ? `- **Visible SVG Text:** ${extractedTexts.map((t) => `"${t}"`).join(" | ")}` : "",
    ].filter(Boolean);

    return {
      valid: true,
      format: "svg",
      mimeType: "image/svg+xml",
      filename,
      byteLength: buffer.length,
      width,
      height,
      aspectRatioLabel: computeAspectLabel(width, height),
      channelsOrColorMode: "Vector RGB / CSS",
      hasAlpha: true,
      metadataEntries,
      extractedTexts,
      svgPalette: hexColors,
      formattedReport: reportLines.join("\n"),
      honestLimitations,
    };
  }

  // 2) PNG inspection + full scanline pixel telemetry
  if (buffer.length >= 24 && buffer[0] === 137 && buffer[1] === 80 && buffer[2] === 78 && buffer[3] === 71) {
    const decoded = decodePngBuffer(buffer);
    if (decoded) {
      const colorModeMap: Record<number, string> = {
        0: "Grayscale",
        2: "RGB Truecolor",
        3: "Indexed Palette",
        4: "Grayscale + Alpha",
        6: "RGBA Truecolor",
      };
      const telemetry = decoded.rgba
        ? computePixelTelemetry(decoded.width, decoded.height, decoded.rgba)
        : undefined;
      const metaStrings = decoded.metadata.map((m) => `${m.key}: ${m.value}`);
      const reportLines = [
        `**Image Inspection (PNG${filename ? ` · ${filename}` : ""}):**`,
        `- **Dimensions:** ${decoded.width} × ${decoded.height} px (${computeAspectLabel(decoded.width, decoded.height)}) · ${(buffer.length / 1024).toFixed(1)} KB`,
        `- **Color Profile:** ${colorModeMap[decoded.colorType] || `Type ${decoded.colorType}`}, ${decoded.bitDepth}-bit${decoded.interlace ? ", interlaced" : ""}`,
        telemetry
          ? `- **Pixel Telemetry:** Mean brightness ${telemetry.meanLuminance}/255 (${telemetry.brightnessLabel}), RMS contrast ${telemetry.rmsContrast}, dominant color family **${telemetry.dominantColorFamily}** (avg RGB ${telemetry.meanRgb.r}, ${telemetry.meanRgb.g}, ${telemetry.meanRgb.b}), edge complexity **${telemetry.complexityLabel}** (${Math.round(telemetry.edgeDensity * 100)}% gradient edges)${telemetry.transparentRatio > 0.01 ? `, ${Math.round(telemetry.transparentRatio * 100)}% translucent/transparent` : ""}`
          : "",
        metaStrings.length > 0 ? `- **Embedded Metadata:** ${metaStrings.join(" | ")}` : "",
        `- **Honest Vision Scope:** Structural telemetry & pixel statistics verified offline. Semantic object recognition/OCR requires an active neural vision model.`,
      ].filter(Boolean);

      return {
        valid: true,
        format: "png",
        mimeType: "image/png",
        filename,
        byteLength: buffer.length,
        width: decoded.width,
        height: decoded.height,
        aspectRatioLabel: computeAspectLabel(decoded.width, decoded.height),
        channelsOrColorMode: colorModeMap[decoded.colorType] || "PNG",
        bitDepth: decoded.bitDepth,
        hasAlpha: decoded.colorType === 4 || decoded.colorType === 6,
        metadataEntries: decoded.metadata,
        extractedTexts: decoded.metadata.map((m) => `${m.key}: ${m.value}`),
        pixelTelemetry: telemetry,
        formattedReport: reportLines.join("\n"),
        honestLimitations,
      };
    }
  }

  // 3) JPEG inspection
  if (buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    let width: number | null = null;
    let height: number | null = null;
    let bitDepth = 8;
    let components = 3;
    let encoding = "Baseline DCT";
    const metadataEntries: Array<{ key: string; value: string }> = [];

    while (offset + 4 < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = buffer[offset + 1];
      if (marker === 0xff) {
        offset++;
        continue;
      }
      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
      if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }
      const segLen = buffer.readUInt16BE(offset + 2);
      if (segLen < 2 || offset + 2 + segLen > buffer.length) break;

      if ([0xc0, 0xc1, 0xc2].includes(marker) && segLen >= 8) {
        encoding = marker === 0xc2 ? "Progressive DCT" : "Baseline DCT";
        bitDepth = buffer[offset + 4];
        height = buffer.readUInt16BE(offset + 5);
        width = buffer.readUInt16BE(offset + 7);
        components = buffer[offset + 9];
      } else if (marker === 0xe1) {
        const hdr = buffer.subarray(offset + 4, Math.min(offset + 12, buffer.length)).toString("ascii");
        if (hdr.startsWith("Exif")) {
          metadataEntries.push({ key: "EXIF", value: `Present (${segLen} bytes)` });
        } else if (hdr.startsWith("http://ns.adobe.com")) {
          metadataEntries.push({ key: "XMP", value: `Present (${segLen} bytes)` });
        }
      } else if (marker === 0xfe) {
        const comment = buffer.subarray(offset + 4, offset + 2 + segLen).toString("utf8").replace(/[^\x20-\x7e]/g, " ").trim();
        if (comment) metadataEntries.push({ key: "Comment", value: comment.slice(0, 180) });
      }
      offset += 2 + segLen;
    }

    const mode = components === 1 ? "Grayscale JPEG" : components === 4 ? "CMYK/YCCK JPEG" : "YCbCr RGB JPEG";
    const reportLines = [
      `**Image Inspection (JPEG${filename ? ` · ${filename}` : ""}):**`,
      `- **Dimensions:** ${width && height ? `${width} × ${height} px (${computeAspectLabel(width, height)})` : "Unknown SOF"} · ${(buffer.length / 1024).toFixed(1)} KB`,
      `- **Encoding:** ${encoding}, ${mode}, ${bitDepth}-bit/channel`,
      metadataEntries.length > 0 ? `- **Metadata:** ${metadataEntries.map((m) => `${m.key}: ${m.value}`).join(" | ")}` : "",
      `- **Honest Vision Scope:** Exact JPEG frame header & EXIF presence verified offline. Semantic object recognition/OCR requires an active neural vision model.`,
    ].filter(Boolean);

    return {
      valid: Boolean(width && height),
      format: "jpeg",
      mimeType: "image/jpeg",
      filename,
      byteLength: buffer.length,
      width,
      height,
      aspectRatioLabel: computeAspectLabel(width, height),
      channelsOrColorMode: mode,
      bitDepth,
      hasAlpha: false,
      metadataEntries,
      extractedTexts: metadataEntries.filter((m) => m.key === "Comment").map((m) => m.value),
      formattedReport: reportLines.join("\n"),
      honestLimitations,
    };
  }

  // 4) GIF inspection
  if (buffer.length >= 13 && (buffer.subarray(0, 6).toString("ascii") === "GIF87a" || buffer.subarray(0, 6).toString("ascii") === "GIF89a")) {
    const version = buffer.subarray(0, 6).toString("ascii");
    const width = buffer.readUInt16LE(6);
    const height = buffer.readUInt16LE(8);
    const packed = buffer[10];
    const colorRes = ((packed >> 4) & 0x07) + 1;
    let frameCount = 0;
    for (let i = 13; i < buffer.length - 1; i++) {
      if (buffer[i] === 0x2c) frameCount++;
    }
    const animated = frameCount > 1;
    return {
      valid: true,
      format: "gif",
      mimeType: "image/gif",
      filename,
      byteLength: buffer.length,
      width,
      height,
      aspectRatioLabel: computeAspectLabel(width, height),
      channelsOrColorMode: `Indexed Palette (${colorRes}-bit)`,
      bitDepth: colorRes,
      animated,
      metadataEntries: [
        { key: "GIF Version", value: version },
        { key: "Frames Detected", value: String(Math.max(1, frameCount)) },
      ],
      extractedTexts: [],
      formattedReport: [
        `**Image Inspection (${version}${filename ? ` · ${filename}` : ""}):**`,
        `- **Dimensions:** ${width} × ${height} px (${computeAspectLabel(width, height)}) · ${(buffer.length / 1024).toFixed(1)} KB`,
        `- **Palette & Animation:** ${colorRes}-bit indexed palette, ${animated ? `Animated (${frameCount} frame descriptors)` : "Static frame"}`,
        `- **Honest Vision Scope:** Structural GIF container verified offline; semantic object classification requires a neural vision model.`,
      ].join("\n"),
      honestLimitations,
    };
  }

  // 5) WebP inspection
  if (buffer.length >= 30 && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") {
    const chunk = buffer.subarray(12, 16).toString("ascii");
    let width: number | null = null;
    let height: number | null = null;
    let hasAlpha = false;
    let animated = false;

    if (chunk === "VP8X" && buffer.length >= 30) {
      const flags = buffer[20];
      hasAlpha = (flags & 0x10) !== 0;
      animated = (flags & 0x02) !== 0;
      width = 1 + (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16));
      height = 1 + (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16));
    } else if (chunk === "VP8L" && buffer.length >= 25) {
      const b0 = buffer[21];
      const b1 = buffer[22];
      const b2 = buffer[23];
      const b3 = buffer[24];
      width = 1 + (((b1 & 0x3f) << 8) | b0);
      height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
      hasAlpha = (b3 & 0x10) !== 0;
    } else if (chunk === "VP8 " && buffer.length >= 30) {
      if (buffer[23] === 0x9d && buffer[24] === 0x01 && buffer[25] === 0x2a) {
        width = buffer.readUInt16LE(26) & 0x3fff;
        height = buffer.readUInt16LE(28) & 0x3fff;
      }
    }

    return {
      valid: Boolean(width && height),
      format: "webp",
      mimeType: "image/webp",
      filename,
      byteLength: buffer.length,
      width,
      height,
      aspectRatioLabel: computeAspectLabel(width, height),
      channelsOrColorMode: chunk === "VP8L" ? "WebP Lossless" : "WebP VP8",
      hasAlpha,
      animated,
      metadataEntries: [{ key: "Chunk", value: chunk.trim() }],
      extractedTexts: [],
      formattedReport: [
        `**Image Inspection (WebP${filename ? ` · ${filename}` : ""}):**`,
        `- **Dimensions:** ${width && height ? `${width} × ${height} px (${computeAspectLabel(width, height)})` : "Unknown"} · ${(buffer.length / 1024).toFixed(1)} KB`,
        `- **Codec Features:** ${chunk.trim()}${hasAlpha ? " · Alpha channel" : ""}${animated ? " · Animated" : ""}`,
        `- **Honest Vision Scope:** WebP header telemetry extracted offline; semantic scene captioning requires a neural vision model.`,
      ].join("\n"),
      honestLimitations,
    };
  }

  // 6) BMP inspection (with uncompressed BGR/BGRA pixel telemetry)
  if (buffer.length >= 26 && buffer.subarray(0, 2).toString("ascii") === "BM") {
    const pixelOffset = buffer.readUInt32LE(10);
    const width = Math.abs(buffer.readInt32LE(18));
    const height = Math.abs(buffer.readInt32LE(22));
    const bpp = buffer.length >= 30 ? buffer.readUInt16LE(28) : 24;
    let telemetry: ImagePixelTelemetry | undefined;
    if ((bpp === 24 || bpp === 32) && width > 0 && height > 0 && width * height <= 4_000_000) {
      const bytesPerPix = bpp / 8;
      const rowStride = Math.ceil((width * bpp) / 32) * 4;
      if (pixelOffset + rowStride * height <= buffer.length) {
        const rgba = new Uint8Array(width * height * 4);
        for (let y = 0; y < height; y++) {
          const srcY = height - 1 - y;
          const srcRow = pixelOffset + srcY * rowStride;
          for (let x = 0; x < width; x++) {
            const sp = srcRow + x * bytesPerPix;
            const dp = (y * width + x) * 4;
            rgba[dp] = buffer[sp + 2];
            rgba[dp + 1] = buffer[sp + 1];
            rgba[dp + 2] = buffer[sp];
            rgba[dp + 3] = bpp === 32 ? buffer[sp + 3] : 255;
          }
        }
        telemetry = computePixelTelemetry(width, height, rgba);
      }
    }

    return {
      valid: width > 0 && height > 0,
      format: "bmp",
      mimeType: "image/bmp",
      filename,
      byteLength: buffer.length,
      width,
      height,
      aspectRatioLabel: computeAspectLabel(width, height),
      channelsOrColorMode: `${bpp}-bit BGR`,
      bitDepth: bpp,
      hasAlpha: bpp === 32,
      metadataEntries: [],
      extractedTexts: [],
      pixelTelemetry: telemetry,
      formattedReport: [
        `**Image Inspection (BMP${filename ? ` · ${filename}` : ""}):**`,
        `- **Dimensions:** ${width} × ${height} px (${computeAspectLabel(width, height)}) · ${bpp}-bit`,
        telemetry
          ? `- **Pixel Telemetry:** Mean brightness ${telemetry.meanLuminance}/255 (${telemetry.brightnessLabel}), dominant color **${telemetry.dominantColorFamily}**, edge complexity **${telemetry.complexityLabel}**`
          : "",
        `- **Honest Vision Scope:** BMP pixels verified offline; semantic object recognition requires a neural vision model.`,
      ].filter(Boolean).join("\n"),
      honestLimitations,
    };
  }

  return {
    valid: false,
    format: "unknown",
    mimeType: inferredMime,
    filename,
    byteLength: buffer.length,
    width: null,
    height: null,
    aspectRatioLabel: null,
    channelsOrColorMode: "Unrecognized binary header",
    metadataEntries: [],
    extractedTexts: [],
    formattedReport: `Binary attachment (${filename || inferredMime}, ${(buffer.length / 1024).toFixed(1)} KB) could not be parsed as PNG, JPEG, GIF, WebP, BMP, or SVG.`,
    honestLimitations,
  };
}

// ============================================================================
// 3. COMPATIBLE PROCEDURAL IMAGE GENERATION & EDITING ENGINE (RASTER PNG)
// ============================================================================

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

function hslToRgb(h: number, s: number, l: number): RgbColor {
  const hue = ((h % 360) + 360) % 360 / 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return {
    r: Math.round(hue2rgb(hue + 1 / 3) * 255),
    g: Math.round(hue2rgb(hue) * 255),
    b: Math.round(hue2rgb(hue - 1 / 3) * 255),
  };
}

function makeSeededPrng(seedBytes: Buffer): () => number {
  let state =
    (seedBytes.readUInt32LE(0) ^ seedBytes.readUInt32LE(4) ^ 0x9e3779b9) >>> 0;
  if (state === 0) state = 0x12345678;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

function lerpColor(a: RgbColor, b: RgbColor, t: number): RgbColor {
  const k = Math.max(0, Math.min(1, t));
  return {
    r: Math.round(a.r + (b.r - a.r) * k),
    g: Math.round(a.g + (b.g - a.g) * k),
    b: Math.round(a.b + (b.b - a.b) * k),
  };
}

function derivePaletteFromPrompt(prompt: string, seedHash: Buffer): {
  bgDark: RgbColor;
  bgMid: RgbColor;
  accent1: RgbColor;
  accent2: RgbColor;
  highlight: RgbColor;
} {
  const lower = prompt.toLowerCase();
  const baseHue = (seedHash[0] / 255) * 360;

  if (/\b(sunset|sunrise|warm|fire|amber|gold|orange|desert|mars|autumn)\b/.test(lower)) {
    return {
      bgDark: { r: 22, g: 12, b: 28 },
      bgMid: { r: 88, g: 28, b: 56 },
      accent1: { r: 244, g: 114, b: 64 },
      accent2: { r: 251, g: 191, b: 36 },
      highlight: { r: 255, g: 243, b: 214 },
    };
  }
  if (/\b(cyber|neon|matrix|synthwave|hologram|futuristic|aether|ai|circuit)\b/.test(lower)) {
    return {
      bgDark: { r: 7, g: 11, b: 24 },
      bgMid: { r: 17, g: 28, b: 58 },
      accent1: { r: 0, g: 229, b: 255 },
      accent2: { r: 217, g: 70, b: 239 },
      highlight: { r: 224, g: 249, b: 255 },
    };
  }
  if (/\b(forest|nature|emerald|green|jungle|meadow|botanical|leaf)\b/.test(lower)) {
    return {
      bgDark: { r: 9, g: 24, b: 19 },
      bgMid: { r: 20, g: 58, b: 45 },
      accent1: { r: 34, g: 197, b: 94 },
      accent2: { r: 45, g: 212, b: 191 },
      highlight: { r: 220, g: 252, b: 231 },
    };
  }
  if (/\b(ocean|sea|water|blue|cobalt|arctic|ice|aurora|night|moon)\b/.test(lower)) {
    return {
      bgDark: { r: 8, g: 16, b: 34 },
      bgMid: { r: 18, g: 49, b: 86 },
      accent1: { r: 56, g: 189, b: 248 },
      accent2: { r: 99, g: 102, b: 241 },
      highlight: { r: 224, g: 242, b: 254 },
    };
  }
  if (/\b(minimal|white|clean|pastel|soft|silver|snow)\b/.test(lower)) {
    return {
      bgDark: { r: 232, g: 238, b: 246 },
      bgMid: { r: 206, g: 218, b: 235 },
      accent1: { r: 79, g: 112, b: 186 },
      accent2: { r: 132, g: 94, b: 194 },
      highlight: { r: 255, g: 255, b: 255 },
    };
  }

  return {
    bgDark: hslToRgb(baseHue, 0.45, 0.08),
    bgMid: hslToRgb(baseHue + 24, 0.52, 0.19),
    accent1: hslToRgb(baseHue + 120, 0.85, 0.56),
    accent2: hslToRgb(baseHue + 220, 0.82, 0.62),
    highlight: hslToRgb(baseHue + 40, 0.9, 0.88),
  };
}

function getAspectDimensions(aspectRatio: string): { width: number; height: number } {
  switch (aspectRatio) {
    case "16:9":
      return { width: 896, height: 504 };
    case "9:16":
      return { width: 504, height: 896 };
    case "4:3":
      return { width: 768, height: 576 };
    case "3:4":
      return { width: 576, height: 768 };
    case "3:2":
      return { width: 768, height: 512 };
    case "2:3":
      return { width: 512, height: 768 };
    case "21:9":
      return { width: 960, height: 412 };
    default:
      return { width: 768, height: 768 };
  }
}

function hash2D(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2D(x: number, y: number, seed: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise2D(x * freq, y * freq, seed + i * 31);
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return val / norm;
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

function upscaleBilinearRgba(
  src: Uint8Array,
  sw: number,
  sh: number,
  factor = 2
): { rgba: Uint8Array; width: number; height: number } {
  const dw = Math.min(2048, sw * factor);
  const dh = Math.min(2048, sh * factor);
  const dst = new Uint8Array(dw * dh * 4);
  for (let y = 0; y < dh; y++) {
    const sy = (y / dh) * (sh - 1);
    const y0 = Math.floor(sy);
    const y1 = Math.min(sh - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < dw; x++) {
      const sx = (x / dw) * (sw - 1);
      const x0 = Math.floor(sx);
      const x1 = Math.min(sw - 1, x0 + 1);
      const fx = sx - x0;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const di = (y * dw + x) * 4;
      for (let c = 0; c < 4; c++) {
        const top = src[i00 + c] + (src[i10 + c] - src[i00 + c]) * fx;
        const bot = src[i01 + c] + (src[i11 + c] - src[i01 + c]) * fx;
        dst[di + c] = clampByte(top + (bot - top) * fy);
      }
    }
  }
  return { rgba: dst, width: dw, height: dh };
}

function drawLightningBolt(
  rgba: Uint8Array,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: RgbColor,
  rand: () => number,
  thickness = 2
): void {
  const steps = Math.max(12, Math.floor(Math.hypot(x1 - x0, y1 - y0) / 8));
  let px = x0;
  let py = y0;
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const jitter = (1 - Math.abs(t - 0.5) * 1.4) * 34;
    const nx = x0 + (x1 - x0) * t + (s < steps ? (rand() - 0.5) * jitter : 0);
    const ny = y0 + (y1 - y0) * t + (s < steps ? (rand() - 0.5) * jitter * 0.45 : 0);
    const segLen = Math.max(1, Math.ceil(Math.hypot(nx - px, ny - py)));
    for (let k = 0; k <= segLen; k++) {
      const f = k / segLen;
      const bx = Math.round(px + (nx - px) * f);
      const by = Math.round(py + (ny - py) * f);
      for (let dy = -thickness * 2; dy <= thickness * 2; dy++) {
        for (let dx = -thickness * 2; dx <= thickness * 2; dx++) {
          const xx = bx + dx;
          const yy = by + dy;
          if (xx < 0 || xx >= w || yy < 0 || yy >= h) continue;
          const d2 = dx * dx + dy * dy;
          const glow = Math.exp(-d2 / (thickness * thickness * 1.9));
          const core = d2 <= thickness * 0.9 ? 0.95 : 0;
          const idx = (yy * w + xx) * 4;
          rgba[idx] = clampByte(rgba[idx] + color.r * glow * 0.55 + 255 * core);
          rgba[idx + 1] = clampByte(rgba[idx + 1] + color.g * glow * 0.65 + 255 * core);
          rgba[idx + 2] = clampByte(rgba[idx + 2] + color.b * glow * 0.9 + 255 * core);
        }
      }
    }
    if (rand() > 0.84 && thickness >= 2) {
      drawLightningBolt(rgba, w, h, nx, ny, nx + (rand() - 0.5) * 140, ny + 45 + rand() * 85, color, rand, 1);
    }
    px = nx;
    py = ny;
  }
}

function decodeAnyImageBuffer(buf: Buffer): DecodedPngData | null {
  const direct = decodePngBuffer(buf);
  if (direct && direct.rgba) return direct;
  if (buf.length < 12 || buf.length > 15 * 1024 * 1024) return null;
  try {
    const res = spawnSync(
      "ffmpeg",
      ["-loglevel", "error", "-i", "pipe:0", "-frames:v", "1", "-f", "image2pipe", "-vcodec", "png", "pipe:1"],
      { input: buf, maxBuffer: 48 * 1024 * 1024, timeout: 10_000 }
    );
    if (res.status === 0 && Buffer.isBuffer(res.stdout) && res.stdout.length > 32) {
      return decodePngBuffer(res.stdout);
    }
  } catch {
    // ffmpeg unavailable or unreadable image format
  }
  return null;
}

interface TargetRecolorSpec {
  name: string;
  targetHue: number; // 0..360
  satBoost: number;
  shadowTint: RgbColor;
  highlightTint: RgbColor;
}

function detectTargetRecolor(lower: string): TargetRecolorSpec | null {
  // Catch English, Hinglish, Hindi, and common typo "read colour"
  if (
    /\b(red|crimson|scarlet|maroon|ruby|lal|laal)\b|लाल|\bread\s+(colou?r|rang|tint|theme|me|mein|karo|look|shade)\b/.test(
      lower
    )
  ) {
    return {
      name: "red",
      targetHue: 0,
      satBoost: 1.25,
      shadowTint: { r: 42, g: 4, b: 8 },
      highlightTint: { r: 255, g: 54, b: 48 },
    };
  }
  if (/\b(green|emerald|lime|jade|hara|hari)\b|हरा/.test(lower)) {
    return {
      name: "green",
      targetHue: 132,
      satBoost: 1.2,
      shadowTint: { r: 4, g: 38, b: 14 },
      highlightTint: { r: 58, g: 245, b: 118 },
    };
  }
  if (/\b(purple|violet|lavender|baingani|jamuni)\b|बैंगनी/.test(lower)) {
    return {
      name: "purple",
      targetHue: 278,
      satBoost: 1.22,
      shadowTint: { r: 28, g: 6, b: 54 },
      highlightTint: { r: 205, g: 92, b: 255 },
    };
  }
  if (/\b(pink|rose|gulabi)\b|गुलाबी/.test(lower)) {
    return {
      name: "pink",
      targetHue: 332,
      satBoost: 1.2,
      shadowTint: { r: 48, g: 8, b: 30 },
      highlightTint: { r: 255, g: 98, b: 185 },
    };
  }
  if (/\b(yellow|gold|golden|amber|peela|pila|sunahra)\b|पीला/.test(lower)) {
    return {
      name: "yellow-gold",
      targetHue: 45,
      satBoost: 1.18,
      shadowTint: { r: 48, g: 32, b: 4 },
      highlightTint: { r: 255, g: 215, b: 58 },
    };
  }
  if (/\b(orange|narangi|kesariya|fiery|fire)\b|नारंगी/.test(lower)) {
    return {
      name: "orange",
      targetHue: 24,
      satBoost: 1.22,
      shadowTint: { r: 48, g: 16, b: 4 },
      highlightTint: { r: 255, g: 132, b: 32 },
    };
  }
  if (/\b(blue|navy|cobalt|azure|neela|nila)\b|नीला/.test(lower)) {
    return {
      name: "blue",
      targetHue: 212,
      satBoost: 1.2,
      shadowTint: { r: 6, g: 18, b: 58 },
      highlightTint: { r: 58, g: 175, b: 255 },
    };
  }
  if (/\b(cyan|teal|aqua|turquoise|firozi)\b/.test(lower)) {
    return {
      name: "cyan",
      targetHue: 186,
      satBoost: 1.18,
      shadowTint: { r: 4, g: 32, b: 44 },
      highlightTint: { r: 48, g: 240, b: 255 },
    };
  }
  if (/\b(magenta|fuchsia)\b/.test(lower)) {
    return {
      name: "magenta",
      targetHue: 306,
      satBoost: 1.2,
      shadowTint: { r: 46, g: 6, b: 46 },
      highlightTint: { r: 255, g: 72, b: 235 },
    };
  }
  return null;
}

export function generateProceduralImage(params: {
  prompt: string;
  aspectRatio?: string;
  sourceImageBase64?: string;
  sourceMimeType?: string;
  maskImageBase64?: string;
  task?: "generate" | "edit" | "mask_edit" | "upscale";
}): ProceduralImageResult {
  const prompt = params.prompt.trim() || "abstract geometric luminous nebula";
  const aspectRatio = params.aspectRatio || "1:1";
  const lower = prompt.toLowerCase();
  const seedHash = crypto.createHash("sha256").update(prompt).digest();
  const seedInt = seedHash.readUInt32LE(0) & 0x7fffffff;
  const rand = makeSeededPrng(seedHash);
  const palette = derivePaletteFromPrompt(prompt, seedHash);

  // Source image deterministic editing / mask-aware inpainting / 2x bilinear upscale path
  if (params.sourceImageBase64) {
    const cleanB64 = params.sourceImageBase64.replace(/^data:[^;]+;base64,/i, "");
    const srcBuf = Buffer.from(cleanB64, "base64");
    const decoded = decodeAnyImageBuffer(srcBuf);
    if (decoded && decoded.rgba) {
      let w = decoded.width;
      let h = decoded.height;
      let baseRgba: Uint8Array = decoded.rgba;
      let styleTag = "deterministic-pixel-grade-v3";

      if (params.task === "upscale" || /\b(upscale|2x|super.?res|hd\s+enhance)\b/.test(lower)) {
        const up = upscaleBilinearRgba(baseRgba, w, h, 2);
        baseRgba = up.rgba;
        w = up.width;
        h = up.height;
        styleTag = "bilinear-upscale-2x-sharpen";
      }

      // Optional white-region mask for localized inpainting/editing
      let maskRgba: Uint8Array | null = null;
      let maskW = 0;
      let maskH = 0;
      if (params.maskImageBase64) {
        const cleanMask = params.maskImageBase64.replace(/^data:[^;]+;base64,/i, "");
        const decodedMask = decodeAnyImageBuffer(Buffer.from(cleanMask, "base64"));
        if (decodedMask?.rgba) {
          maskRgba = decodedMask.rgba;
          maskW = decodedMask.width;
          maskH = decodedMask.height;
          styleTag = "mask-aware-local-edit-v3";
        }
      }

      const out = new Uint8Array(baseRgba);
      const targetColor = detectTargetRecolor(lower);
      if (targetColor) {
        styleTag = `color-recolor-${targetColor.name}-v3`;
      }
      const isNoir = /\b(noir|black and white|b&w|grayscale|monochrome|white and black)\b/.test(lower);
      const isInvert = /\b(invert|negative)\b/.test(lower);
      const isCyber = !targetColor && /\b(cyber|neon|hologram)\b/.test(lower);
      const isWarm = !targetColor && /\b(warm|sunset|vintage)\b/.test(lower);
      const isSepia = /\b(sepia|retro|old photo)\b/.test(lower);
      const isBright = /\b(bright|glow|light|expose)\b/.test(lower);
      const isDramatic = /\b(cinematic|dramatic|contrast|moody)\b/.test(lower);
      const isVivid = /\b(vivid|vibrant|saturate|pop|anime)\b/.test(lower);
      const isBlur = /\b(blur|soft|bokeh|dreamy)\b/.test(lower);
      const isSharpen = params.task === "upscale" || /\b(sharpen|crisp|enhance|upscale|detail)\b/.test(lower);
      const isEdge = /\b(edge|sketch|outline|lineart)\b/.test(lower);

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          let blend = 1.0;
          if (maskRgba && maskW > 0 && maskH > 0) {
            const mx = Math.min(maskW - 1, Math.floor((x / w) * maskW));
            const my = Math.min(maskH - 1, Math.floor((y / h) * maskH));
            const mi = (my * maskW + mx) * 4;
            const maskLum = (maskRgba[mi] + maskRgba[mi + 1] + maskRgba[mi + 2]) / (3 * 255);
            blend = maskLum;
            if (blend < 0.02) continue;
          }

          let r = baseRgba[i];
          let g = baseRgba[i + 1];
          let b = baseRgba[i + 2];
          const nx = (x / w - 0.5) * 2;
          const ny = (y / h - 0.5) * 2;
          const vignette = isDramatic ? 1 - Math.min(0.55, (nx * nx + ny * ny) * 0.34) : 1 - Math.min(0.32, (nx * nx + ny * ny) * 0.18);

          if (isInvert) {
            r = 255 - r; g = 255 - g; b = 255 - b;
          } else if (targetColor) {
            // Luminance- and detail-preserving color shift (keeps face, lines, shadows, highlights crisp)
            const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
            const maxC = Math.max(r, g, b);
            const minC = Math.min(r, g, b);
            const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
            const mapped = lerpColor(targetColor.shadowTint, targetColor.highlightTint, Math.min(1, lum * 1.15));
            // Keep bright near-white specular highlights clean while strongly shifting midtones & colored glow
            const whiteKeep = lum > 0.88 && sat < 0.25 ? (lum - 0.88) / 0.12 : 0;
            const mix = (0.68 + sat * 0.28) * (1 - whiteKeep * 0.72);
            r = r * (1 - mix) + mapped.r * mix;
            g = g * (1 - mix) + mapped.g * mix;
            b = b * (1 - mix) + mapped.b * mix;
            // Subtle brightness boost for intense glowing hues
            const boost = lum > 0.18 ? 1 + (targetColor.satBoost - 1) * 0.32 : 1;
            r *= boost;
            g *= boost;
            b *= boost;
          } else if (isNoir) {
            const lum = (0.299 * r + 0.587 * g + 0.114 * b - 128) * 1.28 + 128;
            r = g = b = lum;
          } else if (isSepia) {
            const nr = r * 0.393 + g * 0.769 + b * 0.189;
            const ng = r * 0.349 + g * 0.686 + b * 0.168;
            const nb = r * 0.272 + g * 0.534 + b * 0.131;
            r = nr; g = ng; b = nb;
          } else if (isCyber) {
            const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
            const c = lerpColor({ r: 12, g: 24, b: 68 }, { r: 0, g: 235, b: 255 }, lum);
            r = r * 0.28 + c.r * 0.72;
            g = g * 0.28 + c.g * 0.72;
            b = b * 0.28 + c.b * 0.72;
          } else if (isWarm) {
            r = r * 1.18 + 16;
            g = g * 1.03 + 7;
            b = b * 0.8;
          } else if (isDramatic) {
            // Teal-orange cinematic S-curve approximation
            r = (r - 128) * 1.22 + 132;
            g = (g - 128) * 1.14 + 126;
            b = (b - 128) * 1.18 + 120;
          } else {
            r = r * 0.86 + palette.accent1.r * 0.14;
            g = g * 0.86 + palette.accent1.g * 0.14;
            b = b * 0.86 + palette.accent1.b * 0.14;
          }

          if (isVivid) {
            const gray = 0.299 * r + 0.587 * g + 0.114 * b;
            r = gray + (r - gray) * 1.38;
            g = gray + (g - gray) * 1.38;
            b = gray + (b - gray) * 1.38;
          }
          if (isBright) {
            r = r * 1.2 + 12;
            g = g * 1.2 + 12;
            b = b * 1.2 + 12;
          }

          out[i] = clampByte(baseRgba[i] * (1 - blend) + (r * vignette) * blend);
          out[i + 1] = clampByte(baseRgba[i + 1] * (1 - blend) + (g * vignette) * blend);
          out[i + 2] = clampByte(baseRgba[i + 2] * (1 - blend) + (b * vignette) * blend);
        }
      }

      // Optional 3x3 convolution pass (sharpen / blur / edge sketch)
      if ((isSharpen || isBlur || isEdge) && w >= 3 && h >= 3 && w * h <= 2_500_000) {
        const snap = new Uint8Array(out);
        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            const idx = (y * w + x) * 4;
            for (let c = 0; c < 3; c++) {
              const center = snap[idx + c];
              const up = snap[idx - w * 4 + c];
              const dn = snap[idx + w * 4 + c];
              const lf = snap[idx - 4 + c];
              const rt = snap[idx + 4 + c];
              if (isEdge) {
                const gx = Math.abs(rt - lf);
                const gy = Math.abs(dn - up);
                out[idx + c] = clampByte((gx + gy) * 2.2);
              } else if (isBlur) {
                out[idx + c] = clampByte((center * 4 + up + dn + lf + rt) / 8);
              } else {
                out[idx + c] = clampByte(center * 1.9 - (up + dn + lf + rt) * 0.225);
              }
            }
          }
        }
      }

      const png = encodeRgbaToPng(w, h, out, {
        Generator: "AETHER Procedural Image Engine v3",
        Mode: styleTag,
        Prompt: prompt,
      });
      const base64 = png.toString("base64");
      return {
        dataUrl: `data:image/png;base64,${base64}`,
        base64,
        mimeType: "image/png",
        width: w,
        height: h,
        aspectRatio,
        styleUsed: styleTag,
        caption: `Applied offline image processing (${styleTag}, ${w}×${h} PNG) for "${prompt}".`,
        seed: seedHash.toString("hex").slice(0, 12),
      };
    }
  }

  const { width, height } = getAspectDimensions(aspectRatio);
  const rgba = new Uint8Array(width * height * 4);

  const styleUsed =
    /\b(eagle|hawk|falcon|bird|phoenix|lightning|thunder|storm|wings?|bolt)\b/.test(lower)
      ? "electric-sky-silhouette"
      : /\b(city|skyline|cyberpunk|tokyo|street|building|metropolis|tower)\b/.test(lower)
      ? "cyber-city-skyline"
      : /\b(mountain|landscape|sunset|sunrise|ocean|sea|forest|valley|hill|fantasy|castle|peak|lake|aurora)\b/.test(lower)
      ? "fantasy-aurora-peaks"
      : /\b(space|galaxy|nebula|planet|cosmos|moon|star|orbit|universe)\b/.test(lower)
      ? "cosmic-planet-nebula"
      : /\b(cyber|matrix|grid|circuit|neon|tech|network|hologram|data|aether|ai)\b/.test(lower)
      ? "cyber-hologram-grid"
      : /\b(crystal|geometric|mandala|logo|emblem|badge|prism|fractal|pattern)\b/.test(lower)
      ? "kaleidoscope-crystal"
      : "aurora-interference";

  const phaseA = rand() * Math.PI * 2;
  const phaseB = rand() * Math.PI * 2;
  const sunX = 0.28 + rand() * 0.44;
  const sunY = styleUsed === "fantasy-aurora-peaks" ? 0.26 + rand() * 0.14 : 0.34 + rand() * 0.26;
  const sunRadius = Math.min(width, height) * (styleUsed === "cosmic-planet-nebula" ? 0.23 : 0.15);

  const stars: Array<{ x: number; y: number; size: number; brightness: number }> = [];
  for (let i = 0; i < 160; i++) {
    stars.push({
      x: Math.floor(rand() * width),
      y: Math.floor(rand() * height),
      size: rand() > 0.88 ? 2 : 1,
      brightness: 0.45 + rand() * 0.55,
    });
  }

  // Precompute skyline building towers for cyber-city-skyline
  const towers: Array<{ x0: number; x1: number; topY: number; hueShift: number }> = [];
  if (styleUsed === "cyber-city-skyline") {
    let cx = 0;
    while (cx < width) {
      const bw = 22 + Math.floor(rand() * 52);
      const topY = Math.floor(height * (0.28 + rand() * 0.38));
      towers.push({ x0: cx, x1: cx + bw - 3, topY, hueShift: rand() });
      cx += bw;
    }
  }

  for (let y = 0; y < height; y++) {
    const ny = y / height;
    for (let x = 0; x < width; x++) {
      const nx = x / width;
      const idx = (y * width + x) * 4;
      const cloud = fbm2D(nx * 5.2, ny * 3.8 + phaseA * 0.1, seedInt, 4);
      let col = lerpColor(palette.bgDark, palette.bgMid, Math.pow(ny, 0.82) * 0.82 + cloud * 0.26);

      if (styleUsed === "electric-sky-silhouette") {
        // Stormy volumetric fBm clouds + radial plasma core
        const storm = fbm2D(nx * 6.4, ny * 4.5, seedInt + 7, 5);
        col = lerpColor(col, palette.accent1, Math.pow(Math.max(0, storm - 0.36), 1.45) * 0.82);
        const dx = nx - 0.5;
        const dy = (ny - 0.44) * (height / width);
        const rad = Math.hypot(dx, dy);
        const aura = Math.exp(-rad * 3.2);
        col = lerpColor(col, palette.accent2, aura * 0.6);

        // Stylized spread-wings avian crest silhouette in center
        const ax = Math.abs(dx);
        const wingCurve = 0.08 * Math.sin(Math.min(1, ax / 0.34) * Math.PI) - 0.16 * ax * ax;
        const inWing = ax > 0.03 && ax < 0.36 && dy > wingCurve - 0.085 && dy < wingCurve + 0.035;
        const inBody = ax < 0.045 && dy > -0.11 && dy < 0.12;
        if (inWing || inBody) {
          const edgeRim = ax > 0.28 || dy < wingCurve - 0.055 ? 0.55 : 0.08;
          col = lerpColor({ r: 8, g: 14, b: 30 }, palette.highlight, edgeRim * 0.65);
        }
      } else if (styleUsed === "cyber-city-skyline") {
        // Atmospheric neon sky fog + distant glow
        const horizonGlow = Math.exp(-Math.pow((ny - 0.66) * 5.2, 2));
        col = lerpColor(col, palette.accent2, horizonGlow * 0.52);
        col = lerpColor(col, palette.accent1, cloud * 0.24);
        if (ny < 0.72) {
          for (const t of towers) {
            if (x >= t.x0 && x <= t.x1 && y >= t.topY) {
              const bx = x - t.x0;
              const by = y - t.topY;
              const win = bx % 8 >= 2 && bx % 8 <= 5 && by % 10 >= 2 && by % 10 <= 6;
              const lit = win && hash2D(Math.floor(bx / 8), Math.floor(by / 10), seedInt + t.x0) > 0.58;
              col = lit
                ? lerpColor(palette.accent1, palette.accent2, t.hueShift)
                : lerpColor({ r: 9, g: 12, b: 22 }, palette.bgMid, 0.22);
              break;
            }
          }
        } else {
          // Reflective wet street / bay water
          const reflY = Math.max(0, Math.floor(height * 0.72 - (y - height * 0.72) * 0.8));
          const waveX = Math.floor(x + Math.sin(y * 0.28 + phaseA) * 5);
          if (waveX >= 0 && waveX < width && reflY < y) {
            const ri = (reflY * width + waveX) * 4;
            col = lerpColor(palette.bgDark, { r: rgba[ri], g: rgba[ri + 1], b: rgba[ri + 2] }, 0.45);
          }
        }
      } else if (styleUsed === "fantasy-aurora-peaks") {
        // Aurora ribbon veil in upper sky
        const wave = Math.sin(nx * 5.5 + phaseA + cloud * 2.4) * 0.08 + 0.26;
        const aurora = Math.exp(-Math.pow((ny - wave) * 9.5, 2));
        col = lerpColor(col, palette.accent1, aurora * 0.72);
        // Sun / moon halo
        const dSun = Math.hypot(x - sunX * width, y - sunY * height);
        if (dSun < sunRadius * 2.6) {
          col = lerpColor(col, palette.accent2, Math.pow(Math.max(0, 1 - dSun / (sunRadius * 2.6)), 2) * 0.68);
        }
        if (dSun <= sunRadius * 0.7) {
          col = lerpColor(palette.accent2, palette.highlight, 0.9);
        }
        // Layered fBm mountain silhouettes + alpine lake reflection
        const mFar = 0.5 + fbm2D(nx * 3.5, 0.4, seedInt + 11, 4) * 0.22;
        const mNear = 0.62 + fbm2D(nx * 5.8, 1.8, seedInt + 29, 4) * 0.16;
        if (ny > 0.78) {
          const reflY = Math.max(0, Math.floor(height * 0.78 - (y - height * 0.78)));
          const rippleX = Math.max(0, Math.min(width - 1, Math.floor(x + Math.sin(ny * 90 + phaseB) * 4)));
          const ri = (reflY * width + rippleX) * 4;
          col = lerpColor(palette.bgDark, { r: rgba[ri], g: rgba[ri + 1], b: rgba[ri + 2] }, 0.58);
        } else if (ny > mNear) {
          col = lerpColor(palette.bgDark, palette.accent1, 0.12 + (ny - mNear) * 0.4);
        } else if (ny > mFar) {
          col = lerpColor(palette.bgMid, palette.accent2, 0.22);
        }
      } else if (styleUsed === "cosmic-planet-nebula") {
        const neb = fbm2D(nx * 4.2, ny * 4.2, seedInt + 13, 5);
        col = lerpColor(col, palette.accent2, Math.max(0, neb - 0.34) * 0.92);
        const dx = x - sunX * width;
        const dy = y - sunY * height;
        const dist = Math.hypot(dx, dy);
        if (dist <= sunRadius) {
          const nz = Math.sqrt(Math.max(0, 1 - (dist / sunRadius) ** 2));
          const light = Math.max(0.08, (dx / sunRadius) * -0.55 + (dy / sunRadius) * -0.45 + nz * 0.72);
          const swirl = fbm2D((dx / sunRadius) * 3.1, (dy / sunRadius) * 4.8, seedInt + 47, 4);
          const surf = lerpColor(palette.accent1, palette.accent2, swirl);
          col = lerpColor({ r: 8, g: 12, b: 24 }, lerpColor(surf, palette.highlight, light * 0.48), light);
        } else if (dist < sunRadius * 1.65) {
          const halo = Math.pow(1 - (dist - sunRadius) / (sunRadius * 0.65), 2.1) * 0.5;
          col = lerpColor(col, palette.accent1, halo);
        }
      } else if (styleUsed === "cyber-hologram-grid") {
        const cx = nx - 0.5;
        const cy = (ny - 0.46) * (height / width);
        const rDist = Math.hypot(cx, cy);
        const ring =
          Math.exp(-Math.pow((rDist - 0.22) * 38, 2)) +
          Math.exp(-Math.pow((rDist - 0.33) * 46, 2)) * 0.7 +
          Math.exp(-Math.pow((rDist - 0.12) * 30, 2)) * 0.45;
        col = lerpColor(col, palette.accent1, Math.min(1, ring));
        if (ny > 0.58) {
          const depth = (ny - 0.58) / 0.42;
          const perspX = (nx - 0.5) / (0.14 + depth * 0.86);
          const gridX = Math.abs((((perspX * 10) % 1) + 1) % 1 - 0.5) > 0.465;
          const gridY = Math.abs((Math.pow(depth, 0.65) * 12) % 1) < 0.075;
          if (gridX || gridY) col = lerpColor(col, palette.accent2, 0.62 * depth + 0.14);
        }
      } else if (styleUsed === "kaleidoscope-crystal") {
        const cx = (nx - 0.5) * 2;
        const cy = ((ny - 0.5) * 2) * (height / width);
        const angle = Math.atan2(cy, cx);
        const rad = Math.hypot(cx, cy);
        const sectors = 6 + (seedHash[3] % 5);
        const folded = Math.abs(((angle / Math.PI) * sectors) % 2 - 1);
        const nVal = fbm2D(folded * 4, rad * 4, seedInt + 5, 3);
        const facet = 0.5 + 0.5 * Math.sin(rad * 12 - phaseA + folded * 4 + nVal * 2.2);
        col = lerpColor(palette.bgMid, palette.accent1, Math.max(0, facet));
        if (Math.abs(rad - 0.48) < 0.022 || Math.abs(folded - 0.5) < 0.026) {
          col = lerpColor(col, palette.highlight, 0.62);
        }
      } else {
        const wave1 = Math.sin(nx * 6.2 + phaseA + cloud * 2.1) * 0.14 + 0.4;
        const wave2 = Math.cos(nx * 4.7 - phaseB + cloud * 1.8) * 0.16 + 0.6;
        const d1 = Math.exp(-Math.pow((ny - wave1) * 7.5, 2));
        const d2 = Math.exp(-Math.pow((ny - wave2) * 6.5, 2));
        col = lerpColor(col, palette.accent1, d1 * 0.88);
        col = lerpColor(col, palette.accent2, d2 * 0.8);
        if (d1 + d2 > 0.8) col = lerpColor(col, palette.highlight, (d1 + d2 - 0.8) * 0.72);
      }

      // Subtle atmospheric film grain to eliminate gradient banding
      const grain = (hash2D(x, y, seedInt + 99) - 0.5) * 6;
      rgba[idx] = clampByte(col.r + grain);
      rgba[idx + 1] = clampByte(col.g + grain);
      rgba[idx + 2] = clampByte(col.b + grain);
      rgba[idx + 3] = 255;
    }
  }

  // Branching fractal lightning overlay for electric-sky-silhouette scenes
  if (styleUsed === "electric-sky-silhouette") {
    drawLightningBolt(rgba, width, height, width * 0.22, 0, width * 0.44, height * 0.58, palette.accent1, rand, 2);
    drawLightningBolt(rgba, width, height, width * 0.8, 0, width * 0.58, height * 0.62, palette.highlight, rand, 2);
    drawLightningBolt(rgba, width, height, width * 0.5, 0, width * 0.52, height * 0.42, palette.accent2, rand, 1);
  }

  if (
    styleUsed === "cosmic-planet-nebula" ||
    styleUsed === "cyber-hologram-grid" ||
    styleUsed === "fantasy-aurora-peaks" ||
    styleUsed === "cyber-city-skyline" ||
    /\b(star|night|galaxy|cosmos)\b/.test(lower)
  ) {
    for (const s of stars) {
      if ((styleUsed === "fantasy-aurora-peaks" || styleUsed === "cyber-city-skyline") && s.y > height * 0.5) continue;
      for (let dy = 0; dy < s.size; dy++) {
        for (let dx = 0; dx < s.size; dx++) {
          const px = s.x + dx;
          const py = s.y + dy;
          if (px < width && py < height) {
            const idx = (py * width + px) * 4;
            rgba[idx] = clampByte(rgba[idx] + palette.highlight.r * s.brightness * 0.72);
            rgba[idx + 1] = clampByte(rgba[idx + 1] + palette.highlight.g * s.brightness * 0.72);
            rgba[idx + 2] = clampByte(rgba[idx + 2] + palette.highlight.b * s.brightness * 0.72);
          }
        }
      }
    }
  }

  const png = encodeRgbaToPng(width, height, rgba, {
    Generator: "AETHER Procedural Image Engine v3",
    Style: styleUsed,
    Prompt: prompt,
  });
  const base64 = png.toString("base64");
  return {
    dataUrl: `data:image/png;base64,${base64}`,
    base64,
    mimeType: "image/png",
    width,
    height,
    aspectRatio,
    styleUsed,
    caption: `Generated procedurally offline (${styleUsed}, ${width}×${height} PNG) by AETHER v3 without cloud diffusion APIs.`,
    seed: seedHash.toString("hex").slice(0, 12),
  };
}
