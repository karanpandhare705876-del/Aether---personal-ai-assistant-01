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
      return { width: 640, height: 360 };
    case "9:16":
      return { width: 360, height: 640 };
    case "4:3":
      return { width: 560, height: 420 };
    case "3:4":
      return { width: 420, height: 560 };
    case "3:2":
      return { width: 576, height: 384 };
    case "2:3":
      return { width: 384, height: 576 };
    default:
      return { width: 512, height: 512 };
  }
}

export function generateProceduralImage(params: {
  prompt: string;
  aspectRatio?: string;
  sourceImageBase64?: string;
  sourceMimeType?: string;
}): ProceduralImageResult {
  const prompt = params.prompt.trim() || "abstract geometric luminous nebula";
  const aspectRatio = params.aspectRatio || "1:1";
  const lower = prompt.toLowerCase();
  const seedHash = crypto.createHash("sha256").update(prompt).digest();
  const rand = makeSeededPrng(seedHash);
  const palette = derivePaletteFromPrompt(prompt, seedHash);

  // Source image deterministic manipulation path when an existing PNG is supplied
  if (params.sourceImageBase64) {
    const cleanB64 = params.sourceImageBase64.replace(/^data:[^;]+;base64,/i, "");
    const srcBuf = Buffer.from(cleanB64, "base64");
    const decoded = decodePngBuffer(srcBuf);
    if (decoded && decoded.rgba) {
      const w = decoded.width;
      const h = decoded.height;
      const out = new Uint8Array(decoded.rgba);
      const isNoir = /\b(noir|black and white|b&w|grayscale|monochrome)\b/.test(lower);
      const isInvert = /\b(invert|negative)\b/.test(lower);
      const isCyber = /\b(cyber|neon|teal|blue|cyan|magenta|hologram)\b/.test(lower);
      const isWarm = /\b(warm|sunset|gold|amber|sepia|vintage)\b/.test(lower);
      const isBright = /\b(bright|glow|light|expose)\b/.test(lower);

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          let r = out[i];
          let g = out[i + 1];
          let b = out[i + 2];
          const nx = (x / w - 0.5) * 2;
          const ny = (y / h - 0.5) * 2;
          const vignette = 1 - Math.min(0.45, (nx * nx + ny * ny) * 0.25);

          if (isInvert) {
            r = 255 - r;
            g = 255 - g;
            b = 255 - b;
          } else if (isNoir) {
            const lum = Math.min(255, Math.max(0, (0.299 * r + 0.587 * g + 0.114 * b - 128) * 1.2 + 128));
            r = g = b = Math.round(lum);
          } else if (isCyber) {
            const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
            const c = lerpColor({ r: 10, g: 24, b: 64 }, { r: 0, g: 235, b: 255 }, lum);
            r = Math.round(r * 0.3 + c.r * 0.7);
            g = Math.round(g * 0.3 + c.g * 0.7);
            b = Math.round(b * 0.3 + c.b * 0.7);
            if (y % 4 === 0) {
              r = Math.round(r * 0.85);
              g = Math.round(g * 0.9);
            }
          } else if (isWarm) {
            r = Math.min(255, Math.round(r * 1.16 + 18));
            g = Math.min(255, Math.round(g * 1.02 + 8));
            b = Math.round(b * 0.82);
          } else {
            // Subtle accent color shift + vignette
            r = Math.round(r * 0.85 + palette.accent1.r * 0.15);
            g = Math.round(g * 0.85 + palette.accent1.g * 0.15);
            b = Math.round(b * 0.85 + palette.accent1.b * 0.15);
          }

          if (isBright) {
            r = Math.min(255, Math.round(r * 1.22 + 12));
            g = Math.min(255, Math.round(g * 1.22 + 12));
            b = Math.min(255, Math.round(b * 1.22 + 12));
          }

          out[i] = Math.min(255, Math.max(0, Math.round(r * vignette)));
          out[i + 1] = Math.min(255, Math.max(0, Math.round(g * vignette)));
          out[i + 2] = Math.min(255, Math.max(0, Math.round(b * vignette)));
        }
      }

      const png = encodeRgbaToPng(w, h, out, {
        Generator: "AETHER Procedural Image Engine",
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
        styleUsed: "deterministic-pixel-grade",
        caption: `Procedural raster transformation applied offline for "${prompt}".`,
        seed: seedHash.toString("hex").slice(0, 12),
      };
    }
  }

  const { width, height } = getAspectDimensions(aspectRatio);
  const rgba = new Uint8Array(width * height * 4);

  const styleUsed =
    /\b(space|galaxy|nebula|planet|cosmos|moon|star|orbit|universe)\b/.test(lower)
      ? "cosmic-planet-nebula"
      : /\b(mountain|landscape|sunset|sunrise|ocean|sea|forest|city|skyline|valley|hill)\b/.test(lower)
      ? "procedural-horizon-landscape"
      : /\b(cyber|matrix|grid|circuit|neon|tech|network|hologram|data|aether|ai)\b/.test(lower)
      ? "cyber-hologram-grid"
      : /\b(crystal|geometric|mandala|logo|emblem|badge|prism|fractal|pattern)\b/.test(lower)
      ? "kaleidoscope-crystal"
      : "aurora-interference";

  // Pre-compute deterministic scene anchors
  const phaseA = rand() * Math.PI * 2;
  const phaseB = rand() * Math.PI * 2;
  const sunX = 0.25 + rand() * 0.5;
  const sunY = styleUsed === "procedural-horizon-landscape" ? 0.24 + rand() * 0.2 : 0.35 + rand() * 0.3;
  const sunRadius = Math.min(width, height) * (styleUsed === "cosmic-planet-nebula" ? 0.22 : 0.14);

  // Starfield points for space / cyber / night scenes
  const stars: Array<{ x: number; y: number; size: number; brightness: number }> = [];
  for (let i = 0; i < 95; i++) {
    stars.push({
      x: Math.floor(rand() * width),
      y: Math.floor(rand() * height),
      size: rand() > 0.85 ? 2 : 1,
      brightness: 0.55 + rand() * 0.45,
    });
  }

  // Mountain ridge harmonics
  const ridge1Freq = 2.2 + rand() * 2.5;
  const ridge2Freq = 3.6 + rand() * 3.2;

  for (let y = 0; y < height; y++) {
    const ny = y / height;
    for (let x = 0; x < width; x++) {
      const nx = x / width;
      const idx = (y * width + x) * 4;

      // Base vertical + diagonal atmospheric gradient
      let col = lerpColor(palette.bgDark, palette.bgMid, Math.pow(ny, 0.85));

      if (styleUsed === "cosmic-planet-nebula") {
        // Multi-frequency trigonometric nebula cloud
        const neb =
          0.5 +
          0.25 * Math.sin(nx * 5.1 + phaseA + Math.cos(ny * 4.3)) +
          0.25 * Math.cos(ny * 6.2 - phaseB + Math.sin(nx * 3.7));
        col = lerpColor(col, palette.accent2, Math.max(0, neb - 0.35) * 0.85);

        // Planetary body with diffuse crescent terminator shading
        const dx = x - sunX * width;
        const dy = y - sunY * height;
        const dist = Math.hypot(dx, dy);
        if (dist <= sunRadius) {
          const nz = Math.sqrt(Math.max(0, 1 - (dist / sunRadius) ** 2));
          const light = Math.max(0.08, (dx / sunRadius) * -0.55 + (dy / sunRadius) * -0.45 + nz * 0.72);
          const band = 0.5 + 0.5 * Math.sin((dy / sunRadius) * 9 + Math.cos(dx * 0.04) * 1.5);
          const surf = lerpColor(palette.accent1, palette.accent2, band);
          col = lerpColor({ r: 10, g: 14, b: 26 }, lerpColor(surf, palette.highlight, light * 0.45), light);
        } else if (dist < sunRadius * 1.55) {
          const halo = Math.pow(1 - (dist - sunRadius) / (sunRadius * 0.55), 2.2) * 0.45;
          col = lerpColor(col, palette.accent1, halo);
        }
      } else if (styleUsed === "procedural-horizon-landscape") {
        // Glowing sun/moon orb
        const dx = x - sunX * width;
        const dy = y - sunY * height;
        const dist = Math.hypot(dx, dy);
        if (dist < sunRadius * 2.4) {
          const glow = Math.max(0, 1 - dist / (sunRadius * 2.4));
          col = lerpColor(col, palette.accent2, Math.pow(glow, 1.8) * 0.65);
        }
        if (dist <= sunRadius * 0.72) {
          col = lerpColor(palette.accent2, palette.highlight, 0.85);
        }

        // Far mountain ridge + near ridge
        const h1 =
          0.54 +
          0.09 * Math.sin(nx * ridge1Freq * Math.PI + phaseA) +
          0.04 * Math.sin(nx * ridge1Freq * 2.7 * Math.PI + phaseB);
        const h2 =
          0.69 +
          0.07 * Math.cos(nx * ridge2Freq * Math.PI + phaseB) +
          0.03 * Math.sin(nx * ridge2Freq * 3.1 * Math.PI);

        if (ny > h2) {
          col = lerpColor(palette.bgDark, palette.accent1, 0.14);
        } else if (ny > h1) {
          col = lerpColor(palette.bgMid, palette.accent1, 0.34);
        }
      } else if (styleUsed === "cyber-hologram-grid") {
        // Concentric holographic core + perspective horizon grid
        const cx = nx - 0.5;
        const cy = ny - 0.46;
        const rDist = Math.hypot(cx, cy * (height / width));
        const ring = Math.exp(-Math.pow((rDist - 0.24) * 34, 2)) + Math.exp(-Math.pow((rDist - 0.36) * 42, 2)) * 0.6;
        col = lerpColor(col, palette.accent1, Math.min(1, ring));

        if (ny > 0.58) {
          const depth = (ny - 0.58) / 0.42;
          const perspX = (nx - 0.5) / (0.15 + depth * 0.85);
          const gridX = Math.abs(((perspX * 10) % 1 + 1) % 1 - 0.5) > 0.46;
          const gridY = Math.abs(((Math.pow(depth, 0.65) * 12) % 1)) < 0.08;
          if (gridX || gridY) {
            col = lerpColor(col, palette.accent2, 0.55 * depth + 0.15);
          }
        }
      } else if (styleUsed === "kaleidoscope-crystal") {
        const cx = (nx - 0.5) * 2;
        const cy = ((ny - 0.5) * 2) * (height / width);
        const angle = Math.atan2(cy, cx);
        const rad = Math.hypot(cx, cy);
        const sectors = 6 + (seedHash[3] % 5);
        const folded = Math.abs(((angle / Math.PI) * sectors) % 2 - 1);
        const facet =
          0.5 +
          0.5 * Math.sin(rad * 12 - phaseA + folded * 4) * Math.cos(folded * Math.PI * 2 + phaseB);
        col = lerpColor(palette.bgMid, palette.accent1, Math.max(0, facet));
        if (Math.abs(rad - 0.48) < 0.025 || Math.abs(folded - 0.5) < 0.03) {
          col = lerpColor(col, palette.highlight, 0.55);
        }
      } else {
        // Default: Luminous aurora ribbons + interference waves
        const wave1 = Math.sin(nx * 6.5 + phaseA + Math.sin(ny * 4 + phaseB)) * 0.14 + 0.42;
        const wave2 = Math.cos(nx * 4.8 - phaseB + Math.cos(ny * 5.2)) * 0.16 + 0.58;
        const d1 = Math.exp(-Math.pow((ny - wave1) * 7.5, 2));
        const d2 = Math.exp(-Math.pow((ny - wave2) * 6.5, 2));
        col = lerpColor(col, palette.accent1, d1 * 0.85);
        col = lerpColor(col, palette.accent2, d2 * 0.78);
        if (d1 + d2 > 0.85) {
          col = lerpColor(col, palette.highlight, (d1 + d2 - 0.85) * 0.7);
        }
      }

      rgba[idx] = col.r;
      rgba[idx + 1] = col.g;
      rgba[idx + 2] = col.b;
      rgba[idx + 3] = 255;
    }
  }

  // Stamp crisp starfield for night/space/cyber compositions
  if (
    styleUsed === "cosmic-planet-nebula" ||
    styleUsed === "cyber-hologram-grid" ||
    /\b(star|night|galaxy|cosmos)\b/.test(lower)
  ) {
    for (const s of stars) {
      if (styleUsed === "procedural-horizon-landscape" && s.y > height * 0.52) continue;
      for (let dy = 0; dy < s.size; dy++) {
        for (let dx = 0; dx < s.size; dx++) {
          const px = s.x + dx;
          const py = s.y + dy;
          if (px < width && py < height) {
            const idx = (py * width + px) * 4;
            rgba[idx] = Math.min(255, Math.round(rgba[idx] + palette.highlight.r * s.brightness * 0.7));
            rgba[idx + 1] = Math.min(255, Math.round(rgba[idx + 1] + palette.highlight.g * s.brightness * 0.7));
            rgba[idx + 2] = Math.min(255, Math.round(rgba[idx + 2] + palette.highlight.b * s.brightness * 0.7));
          }
        }
      }
    }
  }

  const png = encodeRgbaToPng(width, height, rgba, {
    Generator: "AETHER Procedural Image Engine",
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
    caption: `Generated procedurally offline (${styleUsed}, ${width}×${height} PNG) by AETHER without cloud diffusion APIs.`,
    seed: seedHash.toString("hex").slice(0, 12),
  };
}
