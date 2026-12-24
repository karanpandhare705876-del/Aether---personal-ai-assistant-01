import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { Readable } from "node:stream";
import zlib from "node:zlib";
import JSZip from "jszip";
import {
  classifyDatasetCategory,
  type DiscoveredResource,
  evaluateLicensePolicy,
  fromDbSourceRow,
  type TrainingDatasetCategory,
} from "./acquisitionDiscovery.ts";
import {
  clearDatasetRecordsForDataset,
  countDuplicateOpenDatasets,
  type DbAcquisitionJobRow,
  type DbDatasetRecordRow,
  type DbOpenDatasetRow,
  findExistingOpenDatasetByIdentity,
  findOpenDatasetByChecksum,
  getAcquisitionSourceById,
  getAetherDatabase,
  getAppSetting,
  getDatasetRecordStatsByDataset,
  getOpenDatasetById,
  insertDatasetRecordsBatch,
  listAcquisitionJobs,
  listDatasetRecordsByDataset,
  listDbKnowledgeEntries,
  listOpenDatasets,
  permanentlyDeleteOpenDataset,
  setAppSetting,
  upsertAcquisitionJob,
  upsertOpenDataset,
} from "./database.ts";
import { detectPromptInjection, recordSecurityAudit, redactSensitiveTokens } from "./safetyGuardian.ts";
import { computeMultilingualEmbedding, detectTextLanguageDetailed } from "./semanticEmbeddings.ts";
import { validatePublicHttpUrl } from "./webSearch.ts";

const BATCH_SIZE = 1000;
const MAX_STORED_VECTORS_PER_DATASET = 500;
const MAX_SINGLE_FILE_BYTES = 1024 * 1024 * 1024; // 1 GB safety limit per downloaded dataset file
const MAX_ZIP_UNCOMPRESSED_BYTES = 768 * 1024 * 1024; // 768 MB zip-bomb safety ceiling
const MAX_RECORDS_PER_DATASET = 120_000;

export interface StorageBreakdownReport {
  categories: {
    datasetsRawBytes: number;
    datasetsFinetuneBytes: number;
    datasetsTrashBytes: number;
    finetuneRunsBytes: number;
    knowledgeFilesBytes: number;
    modelWeightsBytes: number;
    runtimeBytes: number;
    conversationsAndDbBytes: number;
  };
  totalManagedBytes: number;
  configuredQuotaMb: number;
  remainingQuotaBytes: number;
  diskFreeMb: number | null;
  diskTotalMb: number | null;
  directories: {
    datasetsRaw: string;
    datasetsExtracted: string;
    datasetsFinetune: string;
    datasetsTrash: string;
    datasetsQuarantine: string;
    finetuneRuns: string;
    knowledgeFiles: string;
    modelWeights: string;
    runtimeDir: string;
    databasePath: string;
  };
}

export interface DownloadProgressSnapshot {
  datasetId: string;
  active: boolean;
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  speedMbps: number;
  resumed: boolean;
  stage: "downloading" | "verifying" | "extracting" | "paused" | "completed" | "failed";
}

function getDataDir(): string {
  return process.env.AETHER_DATA_DIR?.trim()
    ? path.resolve(process.env.AETHER_DATA_DIR.trim())
    : path.resolve(process.cwd(), ".aether-data");
}

function getModelsWeightsDir(): string {
  const modelsBase = process.env.AETHER_MODELS_DIR?.trim()
    ? path.resolve(process.env.AETHER_MODELS_DIR.trim())
    : path.resolve(process.cwd(), ".aether-models");
  return path.join(modelsBase, "weights");
}

export function getAcquisitionDirs() {
  const dataDir = getDataDir();
  const root = path.join(dataDir, "datasets");
  const raw = path.join(root, "raw");
  const extracted = path.join(root, "extracted");
  const finetune = path.join(root, "finetune");
  const trash = path.join(root, "trash");
  const quarantine = path.join(root, "quarantine");
  const backups = path.join(root, "backups");
  for (const dir of [raw, extracted, finetune, trash, quarantine, backups]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return { root, raw, extracted, finetune, trash, quarantine, backups };
}

function computeDirBytes(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  const stack = [dirPath];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      const full = path.join(cur, ent.name);
      try {
        if (ent.isDirectory()) stack.push(full);
        else if (ent.isFile()) total += fs.statSync(full).size;
      } catch {
        // Ignore transient file access errors
      }
    }
  }
  return total;
}

export function getStorageQuotaMb(): number {
  const saved = getAppSetting<number>("acquisition_storage_quota_mb");
  if (typeof saved === "number" && Number.isFinite(saved) && saved >= 50) {
    return Math.round(saved);
  }
  return 2048; // 2 GiB default managed dataset quota
}

export function setStorageQuotaMb(quotaMb: number): number {
  const clamped = Math.max(50, Math.min(512_000, Math.round(quotaMb)));
  setAppSetting("acquisition_storage_quota_mb", clamped);
  return clamped;
}

export function getManagedStorageBreakdown(): StorageBreakdownReport {
  const dataDir = getDataDir();
  const dirs = getAcquisitionDirs();
  const finetuneRunsDir = path.join(dataDir, "finetune-runs");
  const knowledgeFiles = path.join(dataDir, "knowledge-files");
  const modelWeights = getModelsWeightsDir();
  const runtimeRootDir = process.env.AETHER_RUNTIME_DIR?.trim()
    ? path.resolve(process.env.AETHER_RUNTIME_DIR.trim())
    : path.resolve(process.cwd(), ".aether-runtime");
  const dbPath = process.env.AETHER_DB_PATH?.trim()
    ? path.resolve(process.env.AETHER_DB_PATH.trim())
    : path.join(dataDir, "aether.db");

  const datasetsRawBytes = computeDirBytes(dirs.raw) + computeDirBytes(dirs.extracted);
  const datasetsFinetuneBytes = computeDirBytes(dirs.finetune);
  const datasetsTrashBytes = computeDirBytes(dirs.trash);
  const finetuneRunsBytes = computeDirBytes(finetuneRunsDir);
  const knowledgeFilesBytes = computeDirBytes(knowledgeFiles);
  const modelWeightsBytes = computeDirBytes(modelWeights);
  const runtimeBytes = computeDirBytes(runtimeRootDir);
  const conversationsJsonPath = path.join(dataDir, "conversations.json");
  const dbWalPath = `${dbPath}-wal`;
  const dbShmPath = `${dbPath}-shm`;
  const conversationsAndDbBytes =
    (fs.existsSync(dbPath) ? fs.statSync(dbPath).size : 0) +
    (fs.existsSync(dbWalPath) ? fs.statSync(dbWalPath).size : 0) +
    (fs.existsSync(dbShmPath) ? fs.statSync(dbShmPath).size : 0) +
    (fs.existsSync(conversationsJsonPath) ? fs.statSync(conversationsJsonPath).size : 0);

  const totalManagedBytes =
    datasetsRawBytes +
    datasetsFinetuneBytes +
    datasetsTrashBytes +
    finetuneRunsBytes +
    knowledgeFilesBytes +
    modelWeightsBytes +
    runtimeBytes +
    conversationsAndDbBytes;

  const configuredQuotaMb = getStorageQuotaMb();
  const quotaBytes = configuredQuotaMb * 1024 * 1024;
  const remainingQuotaBytes = Math.max(0, quotaBytes - totalManagedBytes);

  let diskFreeMb: number | null = null;
  let diskTotalMb: number | null = null;
  try {
    const stat = fs.statfsSync(dataDir);
    const bsize = Number(stat.bsize || 4096);
    diskFreeMb = Math.round((Number(stat.bavail) * bsize) / (1024 * 1024));
    diskTotalMb = Math.round((Number(stat.blocks) * bsize) / (1024 * 1024));
  } catch {
    diskFreeMb = null;
    diskTotalMb = null;
  }

  return {
    categories: {
      datasetsRawBytes,
      datasetsFinetuneBytes,
      datasetsTrashBytes,
      finetuneRunsBytes,
      knowledgeFilesBytes,
      modelWeightsBytes,
      runtimeBytes,
      conversationsAndDbBytes,
    },
    totalManagedBytes,
    configuredQuotaMb,
    remainingQuotaBytes,
    diskFreeMb,
    diskTotalMb,
    directories: {
      datasetsRaw: dirs.raw,
      datasetsExtracted: dirs.extracted,
      datasetsFinetune: dirs.finetune,
      datasetsTrash: dirs.trash,
      datasetsQuarantine: dirs.quarantine,
      finetuneRuns: finetuneRunsDir,
      knowledgeFiles,
      modelWeights,
      runtimeDir: runtimeRootDir,
      databasePath: dbPath,
    },
  };
}

export function estimateDatasetStorageFit(estimatedBytes: number): {
  withinQuota: boolean;
  enoughDiskSpace: boolean;
  estimatedBytes: number;
  usedDatasetMb: number;
  usedManagedMb: number;
  remainingQuotaMb: number;
  quotaMb: number;
  diskFreeMb: number | null;
  reason?: string;
} {
  const report = getManagedStorageBreakdown();
  const usedDatasetBytes =
    report.categories.datasetsRawBytes +
    report.categories.datasetsFinetuneBytes +
    report.categories.datasetsTrashBytes;
  const usedDatasetMb = Number((usedDatasetBytes / (1024 * 1024)).toFixed(2));
  const usedManagedMb = Number((report.totalManagedBytes / (1024 * 1024)).toFixed(2));
  const remainingQuotaMb = Number((report.remainingQuotaBytes / (1024 * 1024)).toFixed(2));
  const quotaBytes = report.configuredQuotaMb * 1024 * 1024;
  const projectedBytes = report.totalManagedBytes + Math.max(0, estimatedBytes);
  const withinQuota = projectedBytes <= quotaBytes && estimatedBytes <= MAX_SINGLE_FILE_BYTES;
  const neededMb = Math.ceil(estimatedBytes / (1024 * 1024)) + 16;
  const enoughDiskSpace = report.diskFreeMb === null || report.diskFreeMb >= neededMb;

  let reason: string | undefined;
  if (estimatedBytes > MAX_SINGLE_FILE_BYTES) {
    reason = `File (${Math.round(estimatedBytes / (1024 * 1024))} MB) exceeds single-file safety cap (${MAX_SINGLE_FILE_BYTES / (1024 * 1024)} MB).`;
  } else if (projectedBytes > quotaBytes) {
    reason = `Managed storage quota exceeded (${usedManagedMb} MB used + ${Math.ceil(estimatedBytes / (1024 * 1024))} MB > ${report.configuredQuotaMb} MB quota; ${remainingQuotaMb} MB remaining).`;
  } else if (!enoughDiskSpace) {
    reason = `Insufficient host disk space (${report.diskFreeMb} MB free, need >= ${neededMb} MB).`;
  }

  return {
    withinQuota,
    enoughDiskSpace,
    estimatedBytes,
    usedDatasetMb,
    usedManagedMb,
    remainingQuotaMb,
    quotaMb: report.configuredQuotaMb,
    diskFreeMb: report.diskFreeMb,
    reason,
  };
}

export function isCorruptedTextRecord(text: string): { corrupted: boolean; reason?: string } {
  if (!text || !text.trim()) {
    return { corrupted: true, reason: "empty_text" };
  }
  if (text.includes("\0")) {
    return { corrupted: true, reason: "null_bytes" };
  }
  const len = text.length;
  let replacementCount = 0;
  let controlCount = 0;
  let readableCount = 0;
  const sampleLen = Math.min(len, 4000);
  for (let i = 0; i < sampleLen; i++) {
    const code = text.charCodeAt(i);
    if (code === 0xfffd) {
      replacementCount++;
    } else if (
      (code >= 0x00 && code <= 0x08) ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      code === 0x7f
    ) {
      controlCount++;
    } else if (
      (code >= 0x30 && code <= 0x39) ||
      (code >= 0x41 && code <= 0x5a) ||
      (code >= 0x61 && code <= 0x7a) ||
      code >= 0x00c0
    ) {
      readableCount++;
    }
  }
  if (replacementCount / sampleLen > 0.03) {
    return { corrupted: true, reason: "excessive_utf8_replacement_chars" };
  }
  if (controlCount / sampleLen > 0.04) {
    return { corrupted: true, reason: "binary_control_noise" };
  }
  if (sampleLen >= 32 && readableCount / sampleLen < 0.25) {
    return { corrupted: true, reason: "non_textual_noise" };
  }
  return { corrupted: false };
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const n = Number(dec);
      return Number.isFinite(n) && n > 0 && n < 0x10ffff ? String.fromCodePoint(n) : " ";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const n = Number.parseInt(hex, 16);
      return Number.isFinite(n) && n > 0 && n < 0x10ffff ? String.fromCodePoint(n) : " ";
    });
}

export function extractStructuredHtmlText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim() : "";

  let cleaned = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|canvas|template|iframe)[^>]*>[\s\S]*?<\/\1>/gi, "\n");

  // Preserve headings as Markdown-style sections so chunking keeps document structure
  for (let level = 1; level <= 6; level++) {
    const prefix = "#".repeat(level);
    const re = new RegExp(`<h${level}[^>]*>([\\s\\S]*?)<\\/h${level}>`, "gi");
    cleaned = cleaned.replace(re, (_m, inner) => {
      const h = decodeHtmlEntities(String(inner).replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
      return h ? `\n\n${prefix} ${h}\n\n` : "\n\n";
    });
  }

  cleaned = cleaned
    .replace(/<(?:br|hr)\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|section|article|main|header|footer|aside|li|tr|dt|dd|blockquote|pre)>/gi, "\n\n")
    .replace(/<(?:li)[^>]*>/gi, "\n- ")
    .replace(/<t[dh][^>]*>/gi, " | ")
    .replace(/<[^>]+>/g, " ");

  const decoded = decodeHtmlEntities(cleaned)
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { title, text: decoded };
}

export interface DocumentChunkItem {
  title: string;
  parentDocumentId: string;
  parentTitle: string;
  sectionHeading: string;
  chunkIndex: number;
  totalChunks: number;
  content: string;
}

export function chunkStructuredDocument(
  docTitle: string,
  rawText: string,
  opts?: { targetChars?: number; overlapChars?: number; maxChunks?: number }
): DocumentChunkItem[] {
  const targetChars = opts?.targetChars ?? 1100;
  const overlapChars = opts?.overlapChars ?? 160;
  const maxChunks = opts?.maxChunks ?? 2000;
  const parentTitle = docTitle.trim() || "Document";
  const parentDocumentId = `doc-${crypto.createHash("sha256").update(parentTitle).digest("hex").slice(0, 10)}`;

  const clean = rawText.replace(/\r\n/g, "\n").replace(/\0/g, "").trim();
  if (!clean) return [];

  const blocks = clean
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  interface SectionBlock {
    heading: string;
    body: string;
  }

  const sectionBlocks: SectionBlock[] = [];
  let currentHeading = parentTitle;
  for (const blk of blocks) {
    const lines = blk.split("\n");
    const firstLine = lines[0]?.trim() || "";
    const mdHeading = firstLine.match(/^(#{1,6})\s+(.+)$/);
    if (mdHeading) {
      currentHeading = mdHeading[2].trim().slice(0, 140);
      const rest = lines.slice(1).join("\n").trim();
      if (rest) {
        sectionBlocks.push({ heading: currentHeading, body: rest });
      }
    } else {
      sectionBlocks.push({ heading: currentHeading, body: blk });
    }
  }

  const rawChunks: Array<{ heading: string; content: string }> = [];
  let acc = "";
  let accHeading = parentTitle;

  const pushOversizedText = (heading: string, bigText: string) => {
    const sentences = bigText.split(/(?<=[.!?।])\s+/);
    let buf = "";
    for (const sent of sentences) {
      if (buf.length + sent.length > targetChars && buf.length >= 220) {
        rawChunks.push({ heading, content: buf.trim() });
        const tail = buf.slice(Math.max(0, buf.length - overlapChars)).trim();
        buf = tail ? `${tail} ${sent}` : sent;
      } else {
        buf = buf ? `${buf} ${sent}` : sent;
      }
      if (rawChunks.length >= maxChunks) break;
    }
    if (buf.trim().length >= 20 && rawChunks.length < maxChunks) {
      rawChunks.push({ heading, content: buf.trim() });
    }
  };

  for (const sb of sectionBlocks) {
    if (rawChunks.length >= maxChunks) break;
    const headingChanged = sb.heading !== accHeading && acc.length >= 220;
    if (headingChanged) {
      rawChunks.push({ heading: accHeading, content: acc.trim() });
      acc = "";
    }
    accHeading = sb.heading;

    if (sb.body.length > targetChars * 1.25) {
      if (acc.trim().length >= 120) {
        rawChunks.push({ heading: accHeading, content: acc.trim() });
        acc = "";
      }
      pushOversizedText(sb.heading, sb.body);
      continue;
    }

    if (acc.length + sb.body.length > targetChars && acc.length >= 240) {
      rawChunks.push({ heading: accHeading, content: acc.trim() });
      const tail = acc.slice(Math.max(0, acc.length - overlapChars)).trim();
      acc = tail ? `${tail}\n\n${sb.body}` : sb.body;
    } else {
      acc = acc ? `${acc}\n\n${sb.body}` : sb.body;
    }
  }

  if (acc.trim().length >= 20 && rawChunks.length < maxChunks) {
    rawChunks.push({ heading: accHeading, content: acc.trim() });
  }

  const totalChunks = rawChunks.length;
  return rawChunks.map((ch, idx) => ({
    title:
      ch.heading && ch.heading !== parentTitle
        ? `${parentTitle} — ${ch.heading}${totalChunks > 1 ? ` (${idx + 1}/${totalChunks})` : ""}`
        : `${parentTitle}${totalChunks > 1 ? ` · Part ${idx + 1}/${totalChunks}` : ""}`,
    parentDocumentId,
    parentTitle,
    sectionHeading: ch.heading,
    chunkIndex: idx,
    totalChunks,
    content: ch.content,
  }));
}

export function inspectSafetyBufferForMalware(buf: Buffer, fileName: string): { safe: boolean; reason?: string } {
  const lower = fileName.toLowerCase();
  if (/\.(exe|dll|so|dylib|bat|cmd|msi|appimage|deb|rpm|scr|vbs|ps1)$/i.test(lower)) {
    return { safe: false, reason: `Unsafe executable extension rejected: ${fileName}` };
  }
  if (buf.byteLength >= 4) {
    const b0 = buf[0];
    const b1 = buf[1];
    const b2 = buf[2];
    const b3 = buf[3];
    // MZ (Windows PE), ELF (\x7fELF), Mach-O
    if (b0 === 0x4d && b1 === 0x5a && !lower.endsWith(".md") && !lower.endsWith(".txt")) {
      return { safe: false, reason: "Detected Windows PE executable signature (MZ)." };
    }
    if (b0 === 0x7f && b1 === 0x45 && b2 === 0x4c && b3 === 0x46) {
      return { safe: false, reason: "Detected Linux ELF binary signature." };
    }
    if (
      (b0 === 0xfe && b1 === 0xed && b2 === 0xfa && (b3 === 0xce || b3 === 0xcf)) ||
      (b0 === 0xcf && b1 === 0xfa && b2 === 0xed && b3 === 0xfe)
    ) {
      return { safe: false, reason: "Detected Mach-O executable binary signature." };
    }
  }
  return { safe: true };
}

export function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", reject);
  });
}

export function safeResolveInDir(baseDir: string, fileName: string): string {
  const clean = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 140) || "dataset.bin";
  const resolved = path.resolve(baseDir, clean);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error(`Unsafe file path resolution blocked for "${fileName}".`);
  }
  return resolved;
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}

export interface NormalizedExtractionCandidate {
  title: string;
  instruction: string;
  inputText: string;
  outputText: string;
  contentText: string;
  metadata?: Record<string, unknown>;
}

function normalizeStructuredObject(
  obj: Record<string, unknown>,
  fallbackTitle: string,
  index: number
): NormalizedExtractionCandidate | null {
  const str = (keys: string[]) => {
    for (const k of keys) {
      const v = obj[k];
      if (typeof v === "string" && v.trim()) return v.trim();
      if (typeof v === "number" || typeof v === "boolean") return String(v);
    }
    return "";
  };

  let title = str(["title", "act", "subject", "topic", "task_id", "id", "name"]) || `${fallbackTitle} #${index + 1}`;
  let instruction = str(["instruction", "prompt", "question", "query", "act", "problem"]);
  let inputText = str(["input", "context", "passage", "flores_passage", "support", "setup", "premise"]);
  let outputText = str(["output", "answer", "correct_answer", "response", "completion", "solution", "code", "extract"]);

  // Wikipedia Parquet schema ({ id, url, title, text })
  if (!instruction && !outputText && typeof obj.title === "string" && typeof obj.text === "string" && obj.text.trim().length >= 20) {
    title = obj.title.trim();
    instruction = `Explain ${title}`;
    inputText = typeof obj.url === "string" ? obj.url.trim() : "";
    outputText = obj.text.trim();
  }

  // Fallback raw text field when no question/instruction exists
  if (!instruction && typeof obj.text === "string" && obj.text.trim()) {
    instruction = obj.text.trim();
  }

  // AllenAI SciQ schema (question, correct_answer, support)
  if (typeof obj.correct_answer === "string" && obj.correct_answer.trim()) {
    outputText = obj.correct_answer.trim();
    if (typeof obj.support === "string" && obj.support.trim()) {
      inputText = obj.support.trim();
      outputText = `${obj.correct_answer.trim()} — Supporting fact: ${obj.support.trim()}`;
    }
    if (!obj.title && typeof obj.question === "string") {
      title = `SciQ: ${obj.question.trim().slice(0, 110)}`;
    }
  }

  // Meta/Facebook Belebele schema (flores_passage, question, mc_answer1..4, correct_answer_num)
  if (typeof obj.flores_passage === "string" && typeof obj.correct_answer_num !== "undefined") {
    const num = Number(obj.correct_answer_num);
    const chosen = obj[`mc_answer${num}`];
    const dialect = typeof obj.dialect === "string" ? obj.dialect : "";
    if (typeof chosen === "string" && chosen.trim()) {
      outputText = chosen.trim();
    }
    inputText = obj.flores_passage.trim();
    title = `Belebele${dialect ? ` (${dialect})` : ""}: ${String(obj.question || title).slice(0, 100)}`;
  }

  // CAIS MMLU schema (question, subject, choices: string[], answer: 0..3)
  if (Array.isArray(obj.choices) && typeof obj.answer === "number" && obj.choices.length > 0) {
    const choiceList = obj.choices.map((c) => String(c || "").trim());
    const idx = Math.max(0, Math.min(choiceList.length - 1, Math.trunc(obj.answer)));
    const correctChoice = choiceList[idx] || "";
    const subjectStr = typeof obj.subject === "string" ? obj.subject.replace(/_/g, " ") : "MMLU";
    title = `${subjectStr}: ${String(obj.question || "").slice(0, 100)}`;
    inputText = `Options: ${choiceList.map((c, i) => `(${String.fromCharCode(65 + i)}) ${c}`).join(" | ")}`;
    outputText = `${String.fromCharCode(65 + idx)}: ${correctChoice}`;
  }

  // AllenAI ARC schema (question, choices: { text: string[], label: string[] }, answerKey)
  if (
    !Array.isArray(obj.choices) &&
    obj.choices &&
    typeof obj.choices === "object" &&
    typeof obj.answerKey === "string"
  ) {
    const cObj = obj.choices as { text?: unknown[]; label?: unknown[] };
    if (Array.isArray(cObj.text) && Array.isArray(cObj.label)) {
      const texts = cObj.text;
      const idx = cObj.label.findIndex((l) => String(l) === String(obj.answerKey));
      const matched = idx >= 0 ? String(texts[idx] || "").trim() : "";
      if (matched) {
        outputText = `${obj.answerKey}: ${matched}`;
      }
      inputText = `Choices: ${cObj.label
        .map((l, i) => `(${String(l)}) ${String(texts[i] || "")}`)
        .join(" | ")}`;
    }
  }

  // Handle nested SQuAD / XQuAD answers object { text: [...] }
  if ((!outputText || outputText === "[object Object]") && obj.answers && typeof obj.answers === "object") {
    const ansObj = obj.answers as { text?: unknown };
    if (Array.isArray(ansObj.text) && ansObj.text.length > 0) {
      outputText = String(ansObj.text[0] || "").trim();
    }
  }

  // Handle chat messages array
  if (!instruction && Array.isArray(obj.messages)) {
    const msgs = obj.messages as Array<{ role?: string; content?: string }>;
    const userMsg = msgs.find((m) => m.role === "user")?.content?.trim();
    const asstMsg = msgs.find((m) => m.role === "assistant")?.content?.trim();
    if (userMsg) instruction = userMsg;
    if (asstMsg) outputText = asstMsg;
  }

  // Handle ShareGPT conversations array (SlimOrca / OpenOrca / Vicuna format)
  if (!instruction && Array.isArray(obj.conversations)) {
    const convs = obj.conversations as Array<{ from?: string; role?: string; value?: string; content?: string }>;
    const sysMsg = convs.find((m) => (m.from || m.role) === "system");
    const humanMsg = convs.find((m) => ["human", "user"].includes(String(m.from || m.role || "").toLowerCase()));
    const gptMsg = convs.find((m) => ["gpt", "assistant", "bot"].includes(String(m.from || m.role || "").toLowerCase()));
    const humanText = String(humanMsg?.value || humanMsg?.content || "").trim();
    const gptText = String(gptMsg?.value || gptMsg?.content || "").trim();
    if (humanText) {
      instruction = humanText;
      if (!obj.title) title = humanText.slice(0, 110);
    }
    if (gptText) outputText = gptText;
    if (!inputText && sysMsg) {
      const s = String(sysMsg.value || sysMsg.content || "").trim();
      if (s && s.length < 400) inputText = s;
    }
  }

  // Handle Sujet-Finance-Instruct schema (user_prompt, system_prompt, answer, task_type)
  if (!instruction && typeof obj.user_prompt === "string" && obj.user_prompt.trim()) {
    instruction = obj.user_prompt.trim();
    const taskType = typeof obj.task_type === "string" ? obj.task_type.trim() : "Finance";
    if (!obj.title) title = `${taskType}: ${instruction.slice(0, 96)}`;
    if (!inputText && typeof obj.system_prompt === "string") {
      inputText = obj.system_prompt.trim().slice(0, 320);
    }
  }

  // Handle CodeFeedback schema (query, answer, lang)
  if (typeof obj.lang === "string" && obj.lang.trim() && !obj.title && instruction) {
    title = `${obj.lang.trim()}: ${instruction.slice(0, 96)}`;
  }

  // Common Crawl CDX record format
  if (!instruction && typeof obj.url === "string" && typeof obj.timestamp === "string" && typeof obj.filename === "string") {
    title = `Common Crawl Capture: ${obj.url}`;
    instruction = `Retrieve web archive metadata for ${obj.url}`;
    outputText = `URL: ${obj.url} | Capture Timestamp: ${obj.timestamp} | MIME: ${String(obj.mime || "unknown")} | HTTP Status: ${String(obj.status || "200")} | WARC Segment: ${obj.filename}`;
  }

  // OpenAlex inverted abstract reconstruction if present
  if (!outputText && obj.abstract_inverted_index && typeof obj.abstract_inverted_index === "object") {
    const pairs: Array<[number, string]> = [];
    for (const [w, posArr] of Object.entries(obj.abstract_inverted_index as Record<string, number[]>)) {
      if (Array.isArray(posArr)) {
        for (const p of posArr) pairs.push([p, w]);
      }
    }
    pairs.sort((a, b) => a[0] - b[0]);
    outputText = pairs.map((p) => p[1]).join(" ").trim();
  }

  const parts = [
    instruction ? `Instruction/Question: ${instruction}` : "",
    inputText ? `Context: ${inputText}` : "",
    outputText ? `Answer/Output: ${outputText}` : "",
  ].filter(Boolean);

  let contentText = parts.join("\n").trim();
  if (!contentText) {
    contentText = JSON.stringify(obj);
  }
  contentText = redactSensitiveTokens(contentText.replace(/\0/g, "").replace(/\s+/g, " ").trim());
  if (contentText.length < 12) return null;

  return {
    title: title.slice(0, 160),
    instruction: instruction.slice(0, 4000),
    inputText: inputText.slice(0, 4000),
    outputText: outputText.slice(0, 8000),
    contentText: contentText.slice(0, 12000),
    metadata: { index },
  };
}

export function isRefusalOrLowQualityBoilerplate(text: string, allowShort = false): boolean {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return true;
  if (!allowShort && cleaned.length < 12) return true;
  if (
    /^(?:sorry,?\s*(?:but\s*)?i\s*(?:can'?t|cannot|won'?t)\s*(?:assist|help|comply|fulfill|provide)|i'?m\s*sorry,?\s*(?:but\s*)?i\s*(?:can'?t|cannot|won'?t)\s*(?:assist|help|comply)|as\s+an\s+ai(?:\s+language\s+model)?,?\s*i\s*(?:cannot|can'?t|do\s+not)|i\s+apologize,?\s*(?:but\s*)?i\s*(?:cannot|can'?t))\b/i.test(
      cleaned
    )
  ) {
    return true;
  }
  if (
    /(?:^|\b)(?:sorry, but i can't assist with that request|i cannot fulfill this request|i am unable to assist with that request)(?:\.|$)/i.test(
      cleaned
    ) &&
    cleaned.length < 240
  ) {
    return true;
  }
  if (
    /^(?:\[deleted\]|\[removed\]|n\/a|none|null|undefined)$/i.test(cleaned) ||
    (/^creative commons attribution[- ]sharealike\s*3\.0/i.test(cleaned) && cleaned.length < 260)
  ) {
    return true;
  }
  return false;
}

export function stripLicenseMetadataFromContent(text: string): string {
  return text
    .replace(/\[(?:Open Dataset|Source):[^\]]*\|\s*License:[^\]]*\]/gi, "")
    .replace(/\s*(?:\|\s*)?License:\s*(?:CC-BY-SA-3\.0|CC-BY-4\.0|CC0-1\.0|Apache-2\.0|MIT|GPL-[0-9.]+)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function buildRecordRow(
  dataset: DbOpenDatasetRow,
  index: number,
  cand: NormalizedExtractionCandidate
): DbDatasetRecordRow | null {
  const rawCheck = isCorruptedTextRecord(cand.contentText);
  if (rawCheck.corrupted) {
    return null;
  }
  const cleanOutput = stripLicenseMetadataFromContent(cand.outputText);
  const cleanContent = stripLicenseMetadataFromContent(cand.contentText);
  const cleanCheck = isCorruptedTextRecord(cleanContent);
  if (cleanCheck.corrupted) {
    return null;
  }
  if (
    isRefusalOrLowQualityBoilerplate(cleanOutput || cleanContent, Boolean(cleanOutput)) ||
    isRefusalOrLowQualityBoilerplate(cleanContent, false)
  ) {
    return null;
  }
  const inj = detectPromptInjection(cleanContent.slice(0, 1200));
  if (inj.detected && inj.risk === "high") {
    return null;
  }
  const contentHash = crypto
    .createHash("sha256")
    .update(cleanContent.toLowerCase())
    .digest("hex");
  const qualityScore = Number(
    Math.min(
      1,
      0.55 +
        (cleanOutput ? 0.2 : 0) +
        (cand.instruction ? 0.1 : 0) +
        Math.min(0.15, cleanContent.length / 2000)
    ).toFixed(3)
  );
  const detectedLanguage = detectTextLanguageDetailed(`${cand.title} ${cleanContent}`);
  return {
    id: `drec-${dataset.id.slice(-8)}-${index}-${contentHash.slice(0, 8)}`,
    datasetId: dataset.id,
    recordIndex: index,
    category: dataset.category,
    title: cand.title,
    instruction: cand.instruction,
    inputText: cand.inputText,
    outputText: cleanOutput,
    contentText: cleanContent,
    language: detectedLanguage,
    qualityScore,
    contentHash,
    metadataJson: JSON.stringify({
      ...(cand.metadata ?? {}),
      datasetName: dataset.title,
      datasetSource: dataset.sourceProvider,
      sourceUrl: dataset.sourceUrl,
      version: dataset.version,
      license: dataset.license,
      attribution: dataset.licenseRestrictions,
      domain: dataset.category,
    }),
    vectorJson:
      index < MAX_STORED_VECTORS_PER_DATASET
        ? JSON.stringify(computeMultilingualEmbedding(`${cand.title} ${cand.instruction} ${cleanContent.slice(0, 600)}`))
        : "[]",
    createdAt: Date.now(),
  };
}

const activeDownloads = new Map<string, { controller: AbortController; progress: DownloadProgressSnapshot }>();

export function getActiveDatasetDownloadProgress(): DownloadProgressSnapshot[] {
  return [...activeDownloads.values()].map((v) => v.progress);
}

async function checkAcquisitionUrlAllowed(rawUrl: string): Promise<{ allowed: boolean; reason?: string }> {
  if (process.env.AETHER_ALLOW_TEST_LOCALHOST === "1") {
    try {
      const u = new URL(rawUrl);
      if ((u.hostname === "127.0.0.1" || u.hostname === "localhost") && u.protocol === "http:") {
        return { allowed: true };
      }
    } catch {
      return { allowed: false, reason: "Invalid URL." };
    }
  }
  return validatePublicHttpUrl(rawUrl);
}

export async function streamExtractDatasetFile(
  dataset: DbOpenDatasetRow,
  filePath: string
): Promise<{
  extractedRecords: number;
  duplicatesSkipped: number;
  rejectedRecords: number;
  fineTuneJsonlPath: string;
  unsupportedEntries: Array<{ entryName: string; reason: string }>;
}> {
  const dirs = getAcquisitionDirs();
  clearDatasetRecordsForDataset(dataset.id);
  const fineTunePath = safeResolveInDir(dirs.finetune, `${dataset.id}.jsonl`);
  const ftStream = fs.createWriteStream(fineTunePath, { encoding: "utf8", mode: 0o600 });

  let extractedRecords = 0;
  let duplicatesSkipped = 0;
  let rejectedRecords = 0;
  const unsupportedEntries: Array<{ entryName: string; reason: string }> = [];
  let batch: DbDatasetRecordRow[] = [];
  let recordIdx = 0;

  const flushBatch = () => {
    if (batch.length === 0) return;
    const res = insertDatasetRecordsBatch(batch);
    extractedRecords += res.inserted;
    duplicatesSkipped += res.duplicatesSkipped;
    for (const row of batch) {
      if (row.instruction || row.outputText || row.contentText.length >= 24) {
        const sftLine = JSON.stringify({
          messages: [
            {
              role: "system",
              content: `Open-source dataset: ${dataset.title} (${dataset.category}) | License: ${dataset.license}`,
            },
            {
              role: "user",
              content: row.instruction || row.title,
            },
            {
              role: "assistant",
              content: row.outputText || row.contentText,
            },
          ],
          metadata: {
            datasetId: dataset.id,
            sourceUrl: dataset.sourceUrl,
            license: dataset.license,
            version: dataset.version,
          },
        });
        ftStream.write(`${sftLine}\n`);
      }
    }
    batch = [];
    upsertOpenDataset({
      ...dataset,
      status: "ingesting",
      extractedRecords,
      duplicatesSkipped,
      rejectedRecords,
      updatedAt: Date.now(),
    });
  };

  const pushCandidate = (cand: NormalizedExtractionCandidate | null) => {
    if (!cand) {
      rejectedRecords++;
      return;
    }
    if (recordIdx >= MAX_RECORDS_PER_DATASET) return;
    const row = buildRecordRow(dataset, recordIdx, cand);
    if (!row) {
      rejectedRecords++;
      return;
    }
    recordIdx++;
    batch.push(row);
    if (batch.length >= BATCH_SIZE) {
      flushBatch();
    }
  };

  const emitChunkedTextDocument = (docTitle: string, rawText: string, sourceFileName: string) => {
    const chunks = chunkStructuredDocument(docTitle, rawText);
    const baseRecordIdx = recordIdx;
    for (const ch of chunks) {
      if (recordIdx >= MAX_RECORDS_PER_DATASET) break;
      const myIdx = baseRecordIdx + ch.chunkIndex;
      pushCandidate({
        title: ch.title,
        instruction: `Explain ${ch.sectionHeading || ch.parentTitle}`,
        inputText: sourceFileName,
        outputText: ch.content,
        contentText: ch.content,
        metadata: {
          sourceFile: sourceFileName,
          parentDocumentId: ch.parentDocumentId,
          parentTitle: ch.parentTitle,
          sectionHeading: ch.sectionHeading,
          chunkIndex: ch.chunkIndex,
          totalChunks: ch.totalChunks,
          prevRecordIndex: ch.chunkIndex > 0 ? myIdx - 1 : null,
          nextRecordIndex: ch.chunkIndex + 1 < ch.totalChunks ? myIdx + 1 : null,
        },
      });
    }
  };

  const extractNormalizedListFromJsonValue = (parsed: unknown, sourceTitle: string) => {
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (item && typeof item === "object") {
          const rec = (item as { row?: unknown }).row && typeof (item as { row?: unknown }).row === "object"
            ? ((item as { row: Record<string, unknown> }).row)
            : (item as Record<string, unknown>);
          pushCandidate(normalizeStructuredObject(rec, sourceTitle, recordIdx));
        }
      }
      return;
    }
    if (parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      const queryObj = obj.query as Record<string, unknown> | undefined;
      if (queryObj && queryObj.pages && typeof queryObj.pages === "object") {
        for (const page of Object.values(queryObj.pages as Record<string, Record<string, unknown>>)) {
          if (!page || typeof page !== "object") continue;
          const pageTitle = String(page.title || sourceTitle);
          const extract = String(page.extract || "").trim();
          const fullUrl = String(page.fullurl || dataset.sourceUrl);
          if (extract.length > 1400) {
            emitChunkedTextDocument(pageTitle, extract, fullUrl);
          } else if (extract.length >= 20) {
            pushCandidate({
              title: pageTitle,
              instruction: `Explain ${pageTitle}`,
              inputText: fullUrl,
              outputText: extract,
              contentText: `${pageTitle}\n${extract}`,
              metadata: { sourceUrl: fullUrl, pageId: page.pageid },
            });
          }
        }
      } else if (Array.isArray(obj.data)) {
        for (const item of obj.data) {
          if (!item || typeof item !== "object") continue;
          const itemRec = item as Record<string, unknown>;
          // Support SQuAD / IndicQA nested format: { title, paragraphs: [{ context, qas: [{ question, answers }] }] }
          if (Array.isArray(itemRec.paragraphs)) {
            const docTitle = String(itemRec.title || sourceTitle);
            for (const para of itemRec.paragraphs as Array<{
              context?: string;
              qas?: Array<{ question?: string; answers?: Array<{ text?: string }> }>;
            }>) {
              const ctx = String(para?.context || "").trim();
              if (Array.isArray(para?.qas) && para.qas.length > 0) {
                for (const qa of para.qas) {
                  const q = String(qa?.question || "").trim();
                  const ans = Array.isArray(qa?.answers) && qa.answers[0]?.text
                    ? String(qa.answers[0].text).trim()
                    : "";
                  if (!q) continue;
                  pushCandidate({
                    title: `${docTitle}: ${q.slice(0, 96)}`,
                    instruction: q,
                    inputText: ctx.slice(0, 2400),
                    outputText: ans || ctx.slice(0, 800),
                    contentText: `${docTitle}\nQuestion: ${q}\nAnswer: ${ans}\nContext: ${ctx.slice(0, 2400)}`,
                    metadata: { sourceTitle: docTitle },
                  });
                }
              } else if (ctx.length >= 40) {
                emitChunkedTextDocument(docTitle, ctx, sourceTitle);
              }
            }
          } else {
            pushCandidate(normalizeStructuredObject(itemRec, sourceTitle, recordIdx));
          }
        }
      } else if (Array.isArray(obj.rows)) {
        for (const item of obj.rows) {
          if (item && typeof item === "object") {
            const rec = (item as { row?: unknown }).row && typeof (item as { row?: unknown }).row === "object"
              ? ((item as { row: Record<string, unknown> }).row)
              : (item as Record<string, unknown>);
            pushCandidate(normalizeStructuredObject(rec, sourceTitle, recordIdx));
          }
        }
      } else {
        pushCandidate(normalizeStructuredObject(obj, sourceTitle, recordIdx));
      }
    }
  };

  const extractTextOrXmlOrHtml = (docTitle: string, content: string, fmtHint: string, sourceFileName: string) => {
    const clean = content.replace(/\r\n/g, "\n").trim();
    if (!clean) return;
    if (fmtHint === "html" || fmtHint === "htm" || /<!doctype html|<html[\s>]/i.test(clean.slice(0, 600))) {
      const htmlParsed = extractStructuredHtmlText(clean);
      const resolvedTitle = htmlParsed.title || docTitle;
      if (htmlParsed.text.length >= 20) {
        emitChunkedTextDocument(resolvedTitle, htmlParsed.text, sourceFileName);
      } else {
        rejectedRecords++;
      }
      return;
    }
    if (clean.includes("<entry>") && clean.includes("<feed")) {
      const entries = [...clean.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)];
      for (const m of entries) {
        const title = (m[1].match(/<title>([\s\S]*?)<\/title>/i)?.[1] || docTitle)
          .replace(/\s+/g, " ")
          .trim();
        const summary = (m[1].match(/<summary>([\s\S]*?)<\/summary>/i)?.[1] || "")
          .replace(/\s+/g, " ")
          .trim();
        pushCandidate({
          title,
          instruction: `Explain the research paper: ${title}`,
          inputText: sourceFileName,
          outputText: summary,
          contentText: `${title}\n${summary}`,
          metadata: { sourceFile: sourceFileName },
        });
      }
      return;
    }
    if (fmtHint === "xml") {
      const stripped = decodeHtmlEntities(clean.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
      emitChunkedTextDocument(docTitle, stripped, sourceFileName);
      return;
    }
    emitChunkedTextDocument(docTitle, clean, sourceFileName);
  };

  const extractZipBuffer = async (zipBuf: Buffer, zipLabel: string, depth: number) => {
    if (depth > 2) {
      unsupportedEntries.push({ entryName: zipLabel, reason: "nested_zip_depth_limit_exceeded" });
      return;
    }
    const zip = await JSZip.loadAsync(zipBuf);
    let cumulativeBytes = 0;
    const allEntries = Object.values(zip.files).filter((entry) => {
      if (entry.dir) return false;
      const lower = entry.name.toLowerCase();
      if (/(^|\/)(node_modules|\.git|__pycache__|dist|build|coverage|vendor)\//.test(lower)) return false;
      return true;
    });
    // Prioritize documentation & structured data files before generic files, capped safely
    const docPriority = (n: string) =>
      /\.(md|mdx|markdown|rst|jsonl|ndjson|json|csv|tsv|epub|docx|pdf|html|htm|txt)$/i.test(n) ? 0 : 1;
    const entries = allEntries
      .sort((a, b) => docPriority(a.name) - docPriority(b.name))
      .slice(0, 2500);

    for (const entry of entries) {
      if (recordIdx >= MAX_RECORDS_PER_DATASET) break;
      const unsafeName = (
        (entry as unknown as { unsafeOriginalName?: string }).unsafeOriginalName || entry.name
      ).replace(/\\/g, "/");
      const normName = entry.name.replace(/\\/g, "/");
      if (
        unsafeName.includes("..") ||
        normName.includes("..") ||
        unsafeName.includes("\0") ||
        normName.includes("\0") ||
        path.isAbsolute(unsafeName) ||
        path.isAbsolute(normName)
      ) {
        rejectedRecords++;
        unsupportedEntries.push({ entryName: normName, reason: "blocked_zip_slip_path_traversal" });
        recordSecurityAudit({
          category: "action_gate",
          severity: "high",
          target: `${dataset.title}:${normName}`,
          decision: "blocked",
          reason: "Zip-slip path traversal archive entry rejected.",
        });
        continue;
      }
      // Fast-skip known non-text media/binary extensions without inflating into memory
      if (/\.(png|jpg|jpeg|gif|webp|bmp|ico|svg|xlsx|pptx|mp3|mp4|wav|ogg|webm|bin|sqlite|db|woff2?|ttf|otf|eot|zip|tar|gz|exe|dll|so|dylib|class|jar|pyc|lock)$/i.test(normName)) {
        unsupportedEntries.push({
          entryName: normName,
          reason: `skipped_media_or_binary (${path.extname(normName) || "unknown"})`,
        });
        continue;
      }
      const declaredSize = Number(
        (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize || 0
      );
      if (declaredSize > 16 * 1024 * 1024) {
        unsupportedEntries.push({
          entryName: normName,
          reason: `skipped_oversized_entry (${Math.round(declaredSize / (1024 * 1024))} MB > 16 MB cap)`,
        });
        continue;
      }
      const entryBuf = await entry.async("nodebuffer");
      if (entryBuf.byteLength > 16 * 1024 * 1024) {
        unsupportedEntries.push({
          entryName: normName,
          reason: `skipped_oversized_entry (${Math.round(entryBuf.byteLength / (1024 * 1024))} MB > 16 MB cap)`,
        });
        continue;
      }
      cumulativeBytes += entryBuf.byteLength;
      if (cumulativeBytes > MAX_ZIP_UNCOMPRESSED_BYTES) {
        unsupportedEntries.push({
          entryName: zipLabel,
          reason: `stopped_at_zip_uncompressed_limit (${Math.round(MAX_ZIP_UNCOMPRESSED_BYTES / (1024 * 1024))} MB)`,
        });
        break;
      }
      const safeCheck = inspectSafetyBufferForMalware(entryBuf, normName);
      if (!safeCheck.safe) {
        rejectedRecords++;
        unsupportedEntries.push({ entryName: normName, reason: safeCheck.reason || "unsafe_binary" });
        continue;
      }

      if (/\.epub$/i.test(normName)) {
        await extractEpubBuffer(entryBuf, path.basename(normName));
        continue;
      }
      if (/\.docx$/i.test(normName)) {
        await extractDocxBuffer(entryBuf, path.basename(normName));
        continue;
      }
      if (/\.pdf$/i.test(normName)) {
        extractPdfBuffer(entryBuf, path.basename(normName));
        continue;
      }
      if (/\.zip$/i.test(normName)) {
        await extractZipBuffer(entryBuf, normName, depth + 1);
        continue;
      }

      if (!/\.(txt|md|mdx|markdown|rst|json|jsonl|ndjson|csv|tsv|html|htm|xml)$/i.test(normName)) {
        // Check if readable UTF-8 text; otherwise explicitly record as unsupported
        const sampleCheck = isCorruptedTextRecord(entryBuf.subarray(0, 512).toString("utf8"));
        if (sampleCheck.corrupted) {
          unsupportedEntries.push({
            entryName: normName,
            reason: `unsupported_entry_format (${sampleCheck.reason || "binary"})`,
          });
          continue;
        }
      }

      const text = entryBuf.toString("utf8");
      const baseName = path.basename(normName);
      if (/\.jsonl$|\.ndjson$/i.test(normName)) {
        for (const line of text.split(/\r?\n/)) {
          if (!line.trim()) continue;
          try {
            const obj = JSON.parse(line) as Record<string, unknown>;
            pushCandidate(normalizeStructuredObject(obj, baseName, recordIdx));
          } catch {
            rejectedRecords++;
          }
        }
      } else if (/\.json$/i.test(normName)) {
        try {
          const parsed = JSON.parse(text) as unknown;
          extractNormalizedListFromJsonValue(parsed, baseName);
        } catch {
          rejectedRecords++;
        }
      } else if (/\.csv$|\.tsv$/i.test(normName)) {
        const isTsv = /\.tsv$/i.test(normName);
        const lines = text.split(/\r?\n/).filter((l) => l.trim());
        if (lines.length >= 2) {
          const headers = (isTsv ? lines[0].split("\t") : parseCsvLine(lines[0])).map((h) => h.trim().toLowerCase());
          for (let i = 1; i < lines.length; i++) {
            const cells = isTsv ? lines[i].split("\t") : parseCsvLine(lines[i]);
            const obj: Record<string, unknown> = {};
            headers.forEach((h, idx) => {
              obj[h || `col_${idx}`] = cells[idx] ?? "";
            });
            pushCandidate(normalizeStructuredObject(obj, baseName, recordIdx));
          }
        }
      } else if (/\.html?$|\.xml$/i.test(normName)) {
        const ext = path.extname(normName).replace(".", "").toLowerCase();
        extractTextOrXmlOrHtml(baseName, text, ext, normName);
      } else {
        extractTextOrXmlOrHtml(baseName, text, "txt", normName);
      }
    }
  };

  // Pure-JS EPUB chapter & metadata extractor (uses JSZip; zip-slip protected)
  const extractEpubBuffer = async (epubBuf: Buffer, epubLabel: string) => {
    try {
      const epubZip = await JSZip.loadAsync(epubBuf);
      const chapterEntries = Object.values(epubZip.files)
        .filter((f) => !f.dir && !f.name.includes("..") && /\.(xhtml|html|htm)$/i.test(f.name))
        .sort((a, b) => a.name.localeCompare(b.name))
        .slice(0, 400);
      for (const ch of chapterEntries) {
        if (recordIdx >= MAX_RECORDS_PER_DATASET) break;
        const html = await ch.async("string");
        const { title: chTitle, text: chText } = extractStructuredHtmlText(html);
        if (chText.length >= 60) {
          emitChunkedTextDocument(chTitle || path.basename(ch.name), chText, `${epubLabel}#${ch.name}`);
        }
      }
    } catch (err) {
      rejectedRecords++;
      unsupportedEntries.push({
        entryName: epubLabel,
        reason: `corrupt_epub (${err instanceof Error ? err.message : "parse failed"})`,
      });
    }
  };

  // Pure-JS DOCX extractor reading word/document.xml paragraphs & tables
  const extractDocxBuffer = async (docxBuf: Buffer, docxLabel: string) => {
    try {
      const docxZip = await JSZip.loadAsync(docxBuf);
      const docXmlFile = docxZip.file("word/document.xml");
      if (!docXmlFile) {
        unsupportedEntries.push({ entryName: docxLabel, reason: "docx_missing_document_xml" });
        return;
      }
      const xml = await docXmlFile.async("string");
      const text = xml
        .replace(/<\/w:p>/gi, "\n")
        .replace(/<\/w:tr>/gi, "\n")
        .replace(/<\/w:tc>/gi, " | ")
        .replace(/<[^>]+>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      if (text.length >= 30) {
        emitChunkedTextDocument(docxLabel.replace(/\.docx$/i, ""), text, docxLabel);
      }
    } catch (err) {
      rejectedRecords++;
      unsupportedEntries.push({
        entryName: docxLabel,
        reason: `corrupt_docx (${err instanceof Error ? err.message : "parse failed"})`,
      });
    }
  };

  // Pure-JS PDF text extractor (inflates FlateDecode streams & extracts literal text operands)
  const extractPdfBuffer = (pdfBuf: Buffer, pdfLabel: string) => {
    try {
      const latin = pdfBuf.toString("latin1");
      const parts: string[] = [];
      const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
      let match: RegExpExecArray | null;
      let streamCount = 0;
      while ((match = streamRegex.exec(latin)) !== null && streamCount < 350) {
        streamCount++;
        const rawSlice = Buffer.from(match[1], "latin1");
        let decoded = "";
        try {
          decoded = zlib.inflateSync(rawSlice).toString("latin1");
        } catch {
          decoded = rawSlice.toString("latin1");
        }
        const textOps = decoded.match(/\((?:\\.|[^\\()])*\)\s*Tj|\[[\s\S]*?\]\s*TJ/g);
        if (!textOps) continue;
        for (const op of textOps) {
          const innerStrings = op.match(/\((?:\\.|[^\\()])*\)/g);
          if (!innerStrings) continue;
          const line = innerStrings
            .map((s) =>
              s
                .slice(1, -1)
                .replace(/\\n/g, "\n")
                .replace(/\\r/g, " ")
                .replace(/\\t/g, " ")
                .replace(/\\\(/g, "(")
                .replace(/\\\)/g, ")")
                .replace(/\\\\/g, "\\")
            )
            .join("")
            .replace(/[^\x20-\x7E\u00A0-\uFFFF\n]/g, " ")
            .trim();
          if (line.length >= 2) parts.push(line);
        }
      }
      const extracted = parts.join(" ").replace(/\s{2,}/g, " ").trim();
      if (extracted.length >= 40) {
        emitChunkedTextDocument(pdfLabel.replace(/\.pdf$/i, ""), extracted, pdfLabel);
      } else {
        unsupportedEntries.push({
          entryName: pdfLabel,
          reason: "pdf_scanned_or_no_extractable_text_stream",
        });
      }
    } catch (err) {
      rejectedRecords++;
      unsupportedEntries.push({
        entryName: pdfLabel,
        reason: `corrupt_pdf (${err instanceof Error ? err.message : "parse failed"})`,
      });
    }
  };

  const fmt = dataset.format.toLowerCase();

  try {
    // 1. Malware header check on first 64 bytes
    const fd = fs.openSync(filePath, "r");
    const headBuf = Buffer.alloc(64);
    const bytesRead = fs.readSync(fd, headBuf, 0, 64, 0);
    fs.closeSync(fd);
    const malwareCheck = inspectSafetyBufferForMalware(headBuf.subarray(0, bytesRead), filePath);
    if (!malwareCheck.safe) {
      const qPath = safeResolveInDir(dirs.quarantine, path.basename(filePath));
      fs.renameSync(filePath, qPath);
      recordSecurityAudit({
        category: "action_gate",
        severity: "high",
        target: dataset.title,
        decision: "blocked",
        reason: malwareCheck.reason || "Unsafe binary quarantined.",
      });
      throw new Error(malwareCheck.reason || "Unsafe binary quarantined.");
    }

    if (fmt === "parquet") {
      throw new Error(
        "Parquet dataset ingestion (third-party hyparquet / HuggingFace shards) was removed during commercial license cleanup. Provide JSON, JSONL, CSV, TXT, MD, HTML, XML, or ZIP files."
      );
    } else if (fmt === "zip") {
      const zipBuf = fs.readFileSync(filePath);
      await extractZipBuffer(zipBuf, path.basename(filePath), 0);
      flushBatch();
    } else if (fmt === "json") {
      const rawJson = fs.readFileSync(filePath, "utf8");
      const parsed = JSON.parse(rawJson) as unknown;
      extractNormalizedListFromJsonValue(parsed, dataset.title);
      flushBatch();
    } else if (fmt === "jsonl" || fmt === "ndjson" || fmt === "gz") {
      const baseStream =
        fmt === "gz"
          ? fs.createReadStream(filePath).pipe(zlib.createGunzip())
          : fs.createReadStream(filePath, { encoding: "utf8" });
      const rl = readline.createInterface({ input: baseStream, crlfDelay: Infinity });
      const lowerName = filePath.toLowerCase();
      if (fmt === "gz" && (lowerName.endsWith(".txt.gz") || lowerName.endsWith(".md.gz"))) {
        const chunks: string[] = [];
        for await (const line of rl) {
          chunks.push(line);
        }
        extractTextOrXmlOrHtml(dataset.title, chunks.join("\n"), "txt", path.basename(filePath));
      } else {
        for await (const line of rl) {
          if (!line.trim()) continue;
          if (line.length > 100_000) {
            rejectedRecords++;
            continue;
          }
          try {
            const parsed = JSON.parse(line) as unknown;
            if (parsed && typeof parsed === "object") {
              pushCandidate(normalizeStructuredObject(parsed as Record<string, unknown>, dataset.title, recordIdx));
            }
          } catch {
            rejectedRecords++;
          }
          if (recordIdx >= MAX_RECORDS_PER_DATASET) break;
        }
      }
      flushBatch();
    } else if (fmt === "csv" || fmt === "tsv") {
      const stream = fs.createReadStream(filePath, { encoding: "utf8" });
      const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
      let headers: string[] | null = null;
      const isTsv = fmt === "tsv";
      let bufferLine = "";
      for await (const rawLine of rl) {
        if (!headers) {
          if (!rawLine.trim()) continue;
          headers = (isTsv ? rawLine.split("\t") : parseCsvLine(rawLine)).map((h) =>
            h.trim().toLowerCase()
          );
          continue;
        }
        bufferLine = bufferLine ? `${bufferLine}\n${rawLine}` : rawLine;
        if (bufferLine.length > 200_000) {
          bufferLine = "";
          rejectedRecords++;
          continue;
        }
        const quoteCount = (bufferLine.match(/"/g) || []).length;
        if (!isTsv && quoteCount % 2 === 1) continue; // Multi-line quoted CSV row
        const line = bufferLine;
        bufferLine = "";
        if (!line.trim()) continue;
        const cells = isTsv ? line.split("\t") : parseCsvLine(line);
        const obj: Record<string, unknown> = {};
        headers.forEach((h, idx) => {
          obj[h || `col_${idx}`] = cells[idx] ?? "";
        });
        pushCandidate(normalizeStructuredObject(obj, dataset.title, recordIdx));
        if (recordIdx >= MAX_RECORDS_PER_DATASET) break;
      }
      flushBatch();
    } else if (fmt === "epub") {
      await extractEpubBuffer(fs.readFileSync(filePath), path.basename(filePath));
      flushBatch();
    } else if (fmt === "docx") {
      await extractDocxBuffer(fs.readFileSync(filePath), path.basename(filePath));
      flushBatch();
    } else if (fmt === "pdf") {
      extractPdfBuffer(fs.readFileSync(filePath), path.basename(filePath));
      flushBatch();
    } else if (["txt", "md", "mdx", "markdown", "rst", "html", "htm", "xml"].includes(fmt)) {
      const content = fs.readFileSync(filePath, "utf8");
      extractTextOrXmlOrHtml(dataset.title, content, fmt, path.basename(filePath));
      flushBatch();
    } else {
      unsupportedEntries.push({
        entryName: path.basename(filePath),
        reason: `unsupported_dataset_format (${fmt || "unknown"})`,
      });
    }

    // Write provenance metadata companion file into extracted dir
    const metaOut = safeResolveInDir(dirs.extracted, `${dataset.id}.meta.json`);
    fs.writeFileSync(
      metaOut,
      JSON.stringify(
        {
          datasetId: dataset.id,
          title: dataset.title,
          category: dataset.category,
          version: dataset.version,
          license: dataset.license,
          restrictions: dataset.licenseRestrictions,
          sourceUrl: dataset.sourceUrl,
          downloadUrl: dataset.downloadUrl,
          checksumSha256: dataset.checksumSha256,
          extractedRecords,
          duplicatesSkipped,
          rejectedRecords,
          unsupportedEntries,
          fineTunePreparedWithoutModifyingModelWeights: true,
          extractedAt: Date.now(),
        },
        null,
        2
      ),
      { encoding: "utf8", mode: 0o600 }
    );
  } finally {
    await new Promise<void>((resolve) => ftStream.end(resolve));
    try {
      getAetherDatabase().exec("PRAGMA wal_checkpoint(TRUNCATE);");
    } catch {
      // Non-fatal if SQLite checkpoint is deferred
    }
  }

  return {
    extractedRecords,
    duplicatesSkipped,
    rejectedRecords,
    fineTuneJsonlPath: fineTunePath,
    unsupportedEntries,
  };
}

export async function queueAndDownloadDataset(params: {
  sourceId?: string;
  title?: string;
  sourceUrl?: string;
  downloadUrl?: string;
  format?: string;
  category?: TrainingDatasetCategory;
  license?: string;
  expectedSha256?: string;
  estimatedBytes?: number;
  version?: string;
  waitForCompletion?: boolean;
}): Promise<{
  ok: boolean;
  dataset: DbOpenDatasetRow;
  job: DbAcquisitionJobRow;
  duplicateOf?: string | null;
  error?: string;
}> {
  let source: DiscoveredResource | null = null;
  if (params.sourceId) {
    const row = getAcquisitionSourceById(params.sourceId);
    if (row) source = fromDbSourceRow(row);
  }

  const downloadUrl = (params.downloadUrl || source?.files[0]?.url || "").trim();
  const sourceUrl = (params.sourceUrl || source?.url || downloadUrl).trim();
  if (!downloadUrl) {
    throw new Error("A permitted downloadable file URL is required.");
  }

  const urlCheck = await checkAcquisitionUrlAllowed(downloadUrl);
  if (!urlCheck.allowed) {
    recordSecurityAudit({
      category: "ssrf",
      severity: "high",
      target: downloadUrl,
      decision: "blocked",
      reason: urlCheck.reason || "Blocked untrusted dataset download URL.",
    });
    throw new Error(urlCheck.reason || "Download URL blocked by SSRF safety policy.");
  }

  const rawLicense = params.license || source?.license || "unknown";
  const licDecision = evaluateLicensePolicy(rawLicense, {
    gated: source?.gatedOrRestricted,
  });
  if (!licDecision.allowed) {
    throw new Error(licDecision.blockReason || `Dataset license "${rawLicense}" is prohibited.`);
  }

  const estimatedBytes =
    params.estimatedBytes ?? source?.files[0]?.sizeBytes ?? source?.estimatedBytes ?? 0;
  const fit = estimateDatasetStorageFit(estimatedBytes);
  if (!fit.withinQuota || !fit.enoughDiskSpace) {
    throw new Error(fit.reason || "Storage limit exceeded.");
  }

  const title = (params.title || source?.title || path.basename(new URL(downloadUrl).pathname) || "Open Dataset").trim();
  const format = (
    params.format ||
    source?.files[0]?.format ||
    source?.format ||
    path.extname(new URL(downloadUrl).pathname).replace(".", "") ||
    "jsonl"
  ).toLowerCase();
  const category = params.category || source?.category || classifyDatasetCategory(title);

  // Prevent duplicate dataset rows when re-downloading or re-queuing the same open-source repository/URL
  const existingDataset = findExistingOpenDatasetByIdentity({
    sourceId: source?.id,
    externalId: source?.externalId,
    sourceProvider: source?.sourceProvider,
    downloadUrl,
    sourceUrl,
    title,
  });
  if (existingDataset) {
    const existingJob =
      listAcquisitionJobs(200).find((j) => j.targetId === existingDataset.id) ?? {
        id: `ajob-${existingDataset.id}`,
        jobType: "dataset_download" as const,
        targetId: existingDataset.id,
        title: existingDataset.title,
        status: (existingDataset.status === "ready" ? "completed" : "queued") as DbAcquisitionJobRow["status"],
        progressPercent: existingDataset.status === "ready" ? 100 : 0,
        downloadedBytes: existingDataset.downloadedBytes,
        totalBytes: existingDataset.totalBytes,
        recordsProcessed: existingDataset.extractedRecords,
        attempts: 1,
        maxAttempts: 3,
        errorMessage: null,
        payloadJson: JSON.stringify({ datasetId: existingDataset.id, deduplicated: true }),
        createdAt: existingDataset.createdAt,
        updatedAt: Date.now(),
      };
    if (existingDataset.status === "ready" && existingDataset.extractedRecords > 0) {
      return {
        ok: true,
        dataset: existingDataset,
        job: existingJob,
        duplicateOf: existingDataset.id,
      };
    }
    if (existingDataset.status === "paused" || existingDataset.status === "failed") {
      return resumeOrRetryDataset(existingDataset.id, Boolean(params.waitForCompletion));
    }
    return {
      ok: true,
      dataset: existingDataset,
      job: existingJob,
      duplicateOf: existingDataset.id,
    };
  }

  const dirs = getAcquisitionDirs();
  const now = Date.now();
  const dsId = `ds-${crypto.createHash("sha256").update(`${downloadUrl}:${now}`).digest("hex").slice(0, 12)}`;
  const rawFileName =
    source?.files[0]?.fileName || path.basename(new URL(downloadUrl).pathname) || `${dsId}.${format}`;
  const storagePath = safeResolveInDir(dirs.raw, `${dsId}-${rawFileName}`);

  const dataset: DbOpenDatasetRow = {
    id: dsId,
    sourceId: source?.id || dsId,
    sourceProvider: source?.sourceProvider || "direct_url",
    externalId: source?.externalId || dsId,
    title: title.slice(0, 180),
    category,
    version: params.version || source?.version || "1.0",
    license: licDecision.normalizedLicense,
    licenseRestrictions: licDecision.restrictions,
    sourceUrl,
    downloadUrl,
    format,
    storagePath,
    rawBytes: 0,
    downloadedBytes: 0,
    totalBytes: estimatedBytes,
    extractedRecords: 0,
    duplicatesSkipped: 0,
    rejectedRecords: 0,
    checksumSha256: "",
    expectedSha256: (params.expectedSha256 || source?.files[0]?.sha256 || source?.checksum || "").toLowerCase(),
    checksumVerified: false,
    etag: "",
    resumeSupported: false,
    status: "queued",
    fineTuneJsonlPath: "",
    duplicateOf: null,
    errorMessage: null,
    metadataJson: JSON.stringify({
      commercialAllowed: licDecision.commercialAllowed,
      originalSourceTitle: source?.title,
    }),
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  upsertOpenDataset(dataset);

  const job: DbAcquisitionJobRow = {
    id: `ajob-${dsId}`,
    jobType: "dataset_download",
    targetId: dsId,
    title: dataset.title,
    status: "queued",
    progressPercent: 0,
    downloadedBytes: 0,
    totalBytes: estimatedBytes,
    recordsProcessed: 0,
    attempts: 0,
    maxAttempts: 3,
    errorMessage: null,
    payloadJson: JSON.stringify({ datasetId: dsId }),
    createdAt: now,
    updatedAt: now,
  };
  upsertAcquisitionJob(job);

  if (params.waitForCompletion) {
    return executeDatasetDownloadAndIngest(dataset.id, job.id);
  }
  void executeDatasetDownloadAndIngest(dataset.id, job.id);
  return { ok: true, dataset, job };
}

export async function executeDatasetDownloadAndIngest(
  datasetId: string,
  jobId?: string
): Promise<{
  ok: boolean;
  dataset: DbOpenDatasetRow;
  job: DbAcquisitionJobRow;
  duplicateOf?: string | null;
  error?: string;
}> {
  let dataset = getOpenDatasetById(datasetId);
  if (!dataset) {
    throw new Error(`Dataset '${datasetId}' not found.`);
  }
  if (activeDownloads.has(datasetId)) {
    throw new Error(`Download already active for '${dataset.title}'.`);
  }

  const resolvedJobId = jobId || `ajob-${datasetId}`;
  const existingJobs = listAcquisitionJobs(200).find((j) => j.id === resolvedJobId);
  let job: DbAcquisitionJobRow = existingJobs ?? {
    id: resolvedJobId,
    jobType: "dataset_download",
    targetId: datasetId,
    title: dataset.title,
    status: "running",
    progressPercent: 0,
    downloadedBytes: dataset.downloadedBytes,
    totalBytes: dataset.totalBytes,
    recordsProcessed: 0,
    attempts: 0,
    maxAttempts: 3,
    errorMessage: null,
    payloadJson: JSON.stringify({ datasetId }),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  const controller = new AbortController();
  const partPath = `${dataset.storagePath}.part`;
  const existingPartSize = fs.existsSync(partPath) ? fs.statSync(partPath).size : 0;
  const canResume = existingPartSize > 0;

  const progress: DownloadProgressSnapshot = {
    datasetId,
    active: true,
    downloadedBytes: existingPartSize,
    totalBytes: dataset.totalBytes,
    percent:
      dataset.totalBytes > 0 ? Math.min(99, Math.round((existingPartSize / dataset.totalBytes) * 100)) : 0,
    speedMbps: 0,
    resumed: canResume,
    stage: "downloading",
  };
  activeDownloads.set(datasetId, { controller, progress });

  job = {
    ...job,
    status: "running",
    attempts: job.attempts + 1,
    errorMessage: null,
    updatedAt: Date.now(),
  };
  upsertAcquisitionJob(job);

  dataset = {
    ...dataset,
    status: "downloading",
    errorMessage: null,
    updatedAt: Date.now(),
  };
  upsertOpenDataset(dataset);

  try {
    const headers: Record<string, string> = {
      "User-Agent": "AETHER-Acquisition/1.0",
    };
    if (canResume) {
      headers.Range = `bytes=${existingPartSize}-`;
    }
    const connTimer = setTimeout(() => controller.abort(), 30_000);
    let resp: Response;
    try {
      resp = await fetch(dataset.downloadUrl, {
        headers,
        redirect: "follow",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(connTimer);
    }
    if (!resp.ok || !resp.body) {
      throw new Error(`HTTP ${resp.status} while downloading ${dataset.downloadUrl}`);
    }

    const isResumed = canResume && resp.status === 206;
    if (!isResumed && existingPartSize > 0) {
      fs.rmSync(partPath, { force: true });
      progress.downloadedBytes = 0;
      progress.resumed = false;
    }

    const acceptRanges = (resp.headers.get("accept-ranges") || "").toLowerCase();
    const etag = resp.headers.get("etag") || dataset.etag || "";
    const contentLen = Number(resp.headers.get("content-length") || 0);
    const resolvedTotal = isResumed
      ? progress.downloadedBytes + contentLen
      : contentLen || dataset.totalBytes;

    if (resolvedTotal > MAX_SINGLE_FILE_BYTES) {
      controller.abort();
      throw new Error(
        `Remote dataset (${Math.round(resolvedTotal / (1024 * 1024))} MB) exceeds ${MAX_SINGLE_FILE_BYTES / (1024 * 1024)} MB safety limit.`
      );
    }

    const additionalNeeded = Math.max(0, resolvedTotal - progress.downloadedBytes);
    if (additionalNeeded > 0) {
      const liveFit = estimateDatasetStorageFit(additionalNeeded);
      if (!liveFit.withinQuota || !liveFit.enoughDiskSpace) {
        controller.abort();
        throw new Error(liveFit.reason || "2048 MB managed storage quota exceeded.");
      }
    }
    const quotaRemainingAtStart = getManagedStorageBreakdown().remainingQuotaBytes;
    let bytesWrittenThisDownload = 0;

    const writeStream = fs.createWriteStream(partPath, {
      flags: isResumed ? "a" : "w",
      mode: 0o600,
    });
    const reader = resp.body.getReader();
    const startedAt = Date.now();
    const startBytes = progress.downloadedBytes;

    try {
      while (true) {
        let readTimer: ReturnType<typeof setTimeout> | undefined;
        let chunk: ReadableStreamReadResult<Uint8Array>;
        try {
          chunk = await Promise.race([
            reader.read(),
            new Promise<never>((_, reject) => {
              readTimer = setTimeout(() => {
                controller.abort();
                reject(new Error("Download stream stalled (no chunk received within 45s)."));
              }, 45_000);
            }),
          ]);
        } finally {
          if (readTimer) clearTimeout(readTimer);
        }
        const { done, value } = chunk;
        if (done) break;
        if (!value || value.byteLength === 0) continue;

        if (progress.downloadedBytes + value.byteLength > MAX_SINGLE_FILE_BYTES) {
          throw new Error("Stream exceeded single-file download safety limit.");
        }
        if (bytesWrittenThisDownload + value.byteLength > quotaRemainingAtStart) {
          throw new Error("Stream aborted: managed 2048 MB storage quota would be exceeded.");
        }
        bytesWrittenThisDownload += value.byteLength;

        await new Promise<void>((resolve, reject) => {
          const ok = writeStream.write(value, (err) => (err ? reject(err) : resolve()));
          if (!ok) writeStream.once("drain", resolve);
        });

        progress.downloadedBytes += value.byteLength;
        progress.totalBytes = Math.max(resolvedTotal, progress.downloadedBytes);
        progress.percent =
          progress.totalBytes > 0
            ? Math.min(95, Math.round((progress.downloadedBytes / progress.totalBytes) * 100))
            : 50;
        const elapsed = Math.max(0.15, (Date.now() - startedAt) / 1000);
        progress.speedMbps = Number(
          (((progress.downloadedBytes - startBytes) * 8) / (elapsed * 1024 * 1024)).toFixed(2)
        );
      }
    } finally {
      await new Promise<void>((resolve) => writeStream.end(resolve));
    }

    const rawBytes = fs.statSync(partPath).size;
    progress.stage = "verifying";
    dataset = {
      ...dataset,
      status: "verifying",
      rawBytes,
      downloadedBytes: rawBytes,
      totalBytes: rawBytes,
      etag,
      resumeSupported: acceptRanges.includes("bytes") || resp.status === 206,
      updatedAt: Date.now(),
    };
    upsertOpenDataset(dataset);

    const sha256 = await computeFileSha256(partPath);
    if (dataset.expectedSha256 && sha256 !== dataset.expectedSha256) {
      fs.rmSync(partPath, { force: true });
      throw new Error(
        `SHA-256 checksum mismatch (got ${sha256.slice(0, 14)}..., expected ${dataset.expectedSha256.slice(0, 14)}...).`
      );
    }

    fs.renameSync(partPath, dataset.storagePath);
    const dupMatch = findOpenDatasetByChecksum(sha256, dataset.id);

    if (dupMatch && dupMatch.status === "ready" && dupMatch.extractedRecords > 0) {
      try {
        fs.rmSync(dataset.storagePath, { force: true });
      } catch {
        // Ignore raw duplicate file cleanup error
      }
      dataset = {
        ...dataset,
        checksumSha256: sha256,
        checksumVerified: true,
        duplicateOf: dupMatch.id,
        status: "duplicate",
        extractedRecords: 0,
        duplicatesSkipped: dupMatch.extractedRecords,
        updatedAt: Date.now(),
      };
      upsertOpenDataset(dataset);
      progress.active = false;
      progress.percent = 100;
      progress.stage = "completed";
      job = {
        ...job,
        status: "completed",
        progressPercent: 100,
        downloadedBytes: rawBytes,
        totalBytes: rawBytes,
        recordsProcessed: 0,
        updatedAt: Date.now(),
      };
      upsertAcquisitionJob(job);
      return {
        ok: true,
        dataset,
        job,
        duplicateOf: dupMatch.id,
      };
    }

    progress.stage = "extracting";
    dataset = {
      ...dataset,
      checksumSha256: sha256,
      checksumVerified: true,
      duplicateOf: dupMatch ? dupMatch.id : null,
      status: "ingesting",
      updatedAt: Date.now(),
    };
    upsertOpenDataset(dataset);

    const extracted = await streamExtractDatasetFile(dataset, dataset.storagePath);
    let prevMeta: Record<string, unknown> = {};
    try {
      prevMeta = JSON.parse(dataset.metadataJson || "{}") as Record<string, unknown>;
    } catch {
      prevMeta = {};
    }
    dataset = {
      ...dataset,
      status: dupMatch ? "duplicate" : "ready",
      extractedRecords: extracted.extractedRecords,
      duplicatesSkipped: extracted.duplicatesSkipped,
      rejectedRecords: extracted.rejectedRecords,
      fineTuneJsonlPath: extracted.fineTuneJsonlPath,
      metadataJson: JSON.stringify({
        ...prevMeta,
        unsupportedEntries: extracted.unsupportedEntries,
      }),
      updatedAt: Date.now(),
    };
    upsertOpenDataset(dataset);

    progress.active = false;
    progress.percent = 100;
    progress.stage = "completed";

    job = {
      ...job,
      status: "completed",
      progressPercent: 100,
      downloadedBytes: rawBytes,
      totalBytes: rawBytes,
      recordsProcessed: extracted.extractedRecords,
      updatedAt: Date.now(),
    };
    upsertAcquisitionJob(job);

    return {
      ok: true,
      dataset,
      job,
      duplicateOf: dataset.duplicateOf,
    };
  } catch (err) {
    const aborted = controller.signal.aborted;
    const msg = aborted
      ? "Download paused by user (partial file kept for resume)."
      : err instanceof Error
      ? err.message
      : "Dataset download/ingestion failed.";
    progress.active = false;
    progress.stage = aborted ? "paused" : "failed";

    const partBytes = fs.existsSync(partPath) ? fs.statSync(partPath).size : dataset.downloadedBytes;
    dataset = {
      ...dataset,
      status: aborted ? "paused" : "failed",
      downloadedBytes: partBytes,
      errorMessage: msg,
      updatedAt: Date.now(),
    };
    upsertOpenDataset(dataset);

    job = {
      ...job,
      status: aborted ? "paused" : "failed",
      downloadedBytes: partBytes,
      errorMessage: msg,
      updatedAt: Date.now(),
    };
    upsertAcquisitionJob(job);

    return { ok: false, dataset, job, error: msg };
  } finally {
    activeDownloads.delete(datasetId);
  }
}

export function pauseDatasetDownload(datasetId: string): { paused: boolean; dataset: DbOpenDatasetRow | null } {
  const active = activeDownloads.get(datasetId);
  if (active) {
    active.controller.abort();
    return { paused: true, dataset: getOpenDatasetById(datasetId) };
  }
  const ds = getOpenDatasetById(datasetId);
  if (ds && (ds.status === "queued" || ds.status === "downloading")) {
    upsertOpenDataset({ ...ds, status: "paused", updatedAt: Date.now() });
    return { paused: true, dataset: getOpenDatasetById(datasetId) };
  }
  return { paused: false, dataset: ds };
}

export async function resumeOrRetryDataset(
  datasetId: string,
  waitForCompletion = false
): Promise<{
  ok: boolean;
  dataset: DbOpenDatasetRow;
  job: DbAcquisitionJobRow;
  error?: string;
}> {
  const ds = getOpenDatasetById(datasetId);
  if (!ds) throw new Error(`Dataset '${datasetId}' not found.`);
  if (waitForCompletion) {
    return executeDatasetDownloadAndIngest(datasetId);
  }
  const existingJob = listAcquisitionJobs(200).find((j) => j.targetId === datasetId);
  const job: DbAcquisitionJobRow = existingJob ?? {
    id: `ajob-${datasetId}`,
    jobType: "dataset_download",
    targetId: datasetId,
    title: ds.title,
    status: "queued",
    progressPercent: ds.totalBytes > 0 ? Math.round((ds.downloadedBytes / ds.totalBytes) * 100) : 0,
    downloadedBytes: ds.downloadedBytes,
    totalBytes: ds.totalBytes,
    recordsProcessed: ds.extractedRecords,
    attempts: 0,
    maxAttempts: 3,
    errorMessage: null,
    payloadJson: JSON.stringify({ datasetId }),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  upsertAcquisitionJob({ ...job, status: "queued", updatedAt: Date.now() });
  void executeDatasetDownloadAndIngest(datasetId, job.id);
  return { ok: true, dataset: ds, job };
}

export function cancelDatasetDownload(datasetId: string): {
  cancelled: boolean;
  dataset: DbOpenDatasetRow | null;
} {
  const active = activeDownloads.get(datasetId);
  if (active) {
    active.controller.abort();
    activeDownloads.delete(datasetId);
  }
  const ds = getOpenDatasetById(datasetId);
  if (!ds) return { cancelled: false, dataset: null };
  // Remove partial .part file on explicit cancel
  if (ds.storagePath) {
    const partPath = `${ds.storagePath}.part`;
    if (fs.existsSync(partPath)) {
      try {
        fs.rmSync(partPath, { force: true });
      } catch {
        // Ignore cleanup failure
      }
    }
  }
  const updated: DbOpenDatasetRow = {
    ...ds,
    status: ds.extractedRecords > 0 ? "ready" : "failed",
    errorMessage: "Download cancelled by user.",
    updatedAt: Date.now(),
  };
  upsertOpenDataset(updated);
  const existingJob = listAcquisitionJobs(200).find((j) => j.targetId === datasetId);
  if (existingJob) {
    upsertAcquisitionJob({
      ...existingJob,
      status: "failed",
      errorMessage: "Cancelled by user.",
      updatedAt: Date.now(),
    });
  }
  return { cancelled: true, dataset: updated };
}

export async function reindexDatasetById(datasetId: string): Promise<{
  ok: boolean;
  datasetId: string;
  extractedRecords: number;
  duplicatesSkipped: number;
  rejectedRecords: number;
  elapsedMs: number;
}> {
  const ds = getOpenDatasetById(datasetId);
  if (!ds) throw new Error(`Dataset '${datasetId}' not found.`);
  if (!ds.storagePath || !fs.existsSync(ds.storagePath)) {
    throw new Error(`Raw file missing for dataset '${ds.title}'.`);
  }
  const start = Date.now();
  const res = await streamExtractDatasetFile(ds, ds.storagePath);
  upsertOpenDataset({
    ...ds,
    status: "ready",
    extractedRecords: res.extractedRecords,
    duplicatesSkipped: res.duplicatesSkipped,
    rejectedRecords: res.rejectedRecords,
    fineTuneJsonlPath: res.fineTuneJsonlPath,
    errorMessage: null,
    updatedAt: Date.now(),
  });
  return {
    ok: true,
    datasetId,
    extractedRecords: res.extractedRecords,
    duplicatesSkipped: res.duplicatesSkipped,
    rejectedRecords: res.rejectedRecords,
    elapsedMs: Date.now() - start,
  };
}

export async function verifyDatasetIntegrity(datasetId?: string): Promise<{
  checked: number;
  healthy: number;
  passed: number;
  failed: number;
  issues: Array<{ datasetId: string; title: string; issue: string }>;
}> {
  const targets = datasetId
    ? (() => {
        const one = getOpenDatasetById(datasetId);
        return one ? [one] : [];
      })()
    : listOpenDatasets({ includeDeleted: false, limit: 500 });
  const issues: Array<{ datasetId: string; title: string; issue: string }> = [];
  let healthy = 0;
  const statsMap = getDatasetRecordStatsByDataset();
  for (const ds of targets) {
    if (!ds.storagePath || !fs.existsSync(ds.storagePath)) {
      if (ds.status === "ready") {
        issues.push({ datasetId: ds.id, title: ds.title, issue: "raw_file_missing_on_disk" });
      }
      continue;
    }
    if (ds.checksumSha256) {
      const actual = await computeFileSha256(ds.storagePath);
      if (actual !== ds.checksumSha256) {
        issues.push({ datasetId: ds.id, title: ds.title, issue: "sha256_checksum_mismatch" });
        continue;
      }
    }
    const actualCount = statsMap.get(ds.id)?.actualCount ?? 0;
    if (ds.status === "ready" && ds.extractedRecords > 0 && actualCount === 0) {
      issues.push({ datasetId: ds.id, title: ds.title, issue: "sqlite_records_missing_needs_reindex" });
      continue;
    }
    healthy++;
  }
  return { checked: targets.length, healthy, passed: healthy, failed: issues.length, issues };
}

export async function ingestUploadedDatasetFile(params: {
  fileName: string;
  contentText?: string;
  base64Data?: string;
  category?: TrainingDatasetCategory;
  license?: string;
  sourceUrl?: string;
}): Promise<DbOpenDatasetRow> {
  const cleanName = path.basename(params.fileName.trim() || "dataset.jsonl");
  const buf = params.base64Data
    ? Buffer.from(params.base64Data, "base64")
    : Buffer.from(params.contentText ?? "", "utf8");
  if (buf.byteLength === 0) {
    throw new Error("Uploaded dataset payload cannot be empty.");
  }

  const safety = inspectSafetyBufferForMalware(buf, cleanName);
  if (!safety.safe) {
    throw new Error(safety.reason || "Unsafe uploaded file rejected.");
  }

  const lic = evaluateLicensePolicy(params.license || "CC0-1.0 / Public Domain");
  if (!lic.allowed) {
    throw new Error(lic.blockReason || "License restricted.");
  }

  const fit = estimateDatasetStorageFit(buf.byteLength);
  if (!fit.withinQuota || !fit.enoughDiskSpace) {
    throw new Error(fit.reason || "2048 MB managed storage quota exceeded.");
  }

  const dirs = getAcquisitionDirs();
  const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
  const dupMatch = findOpenDatasetByChecksum(sha256);
  const now = Date.now();
  const dsId = `ds-local-${sha256.slice(0, 12)}-${now.toString(36)}`;
  const destPath = safeResolveInDir(dirs.raw, `${dsId}-${cleanName}`);
  fs.writeFileSync(destPath, buf, { mode: 0o600 });

  const format = path.extname(cleanName).replace(".", "").toLowerCase() || "jsonl";
  let ds: DbOpenDatasetRow = {
    id: dsId,
    sourceId: dsId,
    sourceProvider: "local_import",
    externalId: cleanName,
    title: cleanName,
    category: params.category || classifyDatasetCategory(cleanName),
    version: "local-1.0",
    license: lic.normalizedLicense,
    licenseRestrictions: lic.restrictions,
    sourceUrl: params.sourceUrl || `local://${cleanName}`,
    downloadUrl: `local://${cleanName}`,
    format,
    storagePath: destPath,
    rawBytes: buf.byteLength,
    downloadedBytes: buf.byteLength,
    totalBytes: buf.byteLength,
    extractedRecords: 0,
    duplicatesSkipped: 0,
    rejectedRecords: 0,
    checksumSha256: sha256,
    expectedSha256: sha256,
    checksumVerified: true,
    etag: "",
    resumeSupported: false,
    status: "ingesting",
    fineTuneJsonlPath: "",
    duplicateOf: dupMatch ? dupMatch.id : null,
    errorMessage: null,
    metadataJson: JSON.stringify({ commercialAllowed: lic.commercialAllowed }),
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  upsertOpenDataset(ds);

  const extracted = await streamExtractDatasetFile(ds, destPath);
  ds = {
    ...ds,
    status: dupMatch ? "duplicate" : "ready",
    extractedRecords: extracted.extractedRecords,
    duplicatesSkipped: extracted.duplicatesSkipped,
    rejectedRecords: extracted.rejectedRecords,
    fineTuneJsonlPath: extracted.fineTuneJsonlPath,
    metadataJson: JSON.stringify({
      commercialAllowed: lic.commercialAllowed,
      unsupportedEntries: extracted.unsupportedEntries,
    }),
    updatedAt: Date.now(),
  };
  upsertOpenDataset(ds);
  return ds;
}

export function softDeleteDataset(datasetId: string): DbOpenDatasetRow {
  const ds = getOpenDatasetById(datasetId);
  if (!ds) throw new Error(`Dataset '${datasetId}' not found.`);
  pauseDatasetDownload(datasetId);
  const dirs = getAcquisitionDirs();
  let newStoragePath = ds.storagePath;
  if (ds.storagePath && fs.existsSync(ds.storagePath)) {
    const trashTarget = safeResolveInDir(dirs.trash, path.basename(ds.storagePath));
    fs.renameSync(ds.storagePath, trashTarget);
    newStoragePath = trashTarget;
  }
  const updated: DbOpenDatasetRow = {
    ...ds,
    storagePath: newStoragePath,
    status: "deleted",
    deletedAt: Date.now(),
    updatedAt: Date.now(),
  };
  upsertOpenDataset(updated);
  return updated;
}

export function restoreDeletedDataset(datasetId: string): DbOpenDatasetRow {
  const ds = getOpenDatasetById(datasetId);
  if (!ds) throw new Error(`Dataset '${datasetId}' not found.`);
  const dirs = getAcquisitionDirs();
  let restoredPath = ds.storagePath;
  if (ds.storagePath && fs.existsSync(ds.storagePath)) {
    const rawTarget = safeResolveInDir(dirs.raw, path.basename(ds.storagePath));
    fs.renameSync(ds.storagePath, rawTarget);
    restoredPath = rawTarget;
  }
  const restoredStatus: DbOpenDatasetRow["status"] =
    ds.extractedRecords > 0 ? "ready" : ds.downloadedBytes > 0 ? "paused" : "discovered";
  const updated: DbOpenDatasetRow = {
    ...ds,
    storagePath: restoredPath,
    status: restoredStatus,
    deletedAt: null,
    updatedAt: Date.now(),
  };
  upsertOpenDataset(updated);
  return updated;
}

export function purgeDatasetPermanently(datasetId: string): { deleted: boolean; freedBytes: number } {
  const ds = getOpenDatasetById(datasetId);
  if (!ds) return { deleted: false, freedBytes: 0 };
  pauseDatasetDownload(datasetId);
  let freedBytes = 0;
  const dirs = getAcquisitionDirs();
  const candidates = [
    ds.storagePath,
    ds.storagePath ? `${ds.storagePath}.part` : "",
    ds.fineTuneJsonlPath,
    path.join(dirs.extracted, `${ds.id}.meta.json`),
  ].filter(Boolean);
  for (const p of candidates) {
    const resolved = path.resolve(p);
    if (resolved.startsWith(dirs.root + path.sep) && fs.existsSync(resolved)) {
      try {
        freedBytes += fs.statSync(resolved).size;
        fs.rmSync(resolved, { force: true });
      } catch {
        // Ignore removal error
      }
    }
  }
  const deleted = permanentlyDeleteOpenDataset(datasetId);
  return { deleted, freedBytes };
}

export async function checkAndApplyDatasetUpdate(datasetId: string): Promise<{
  updated: boolean;
  reason: string;
  dataset: DbOpenDatasetRow;
}> {
  const ds = getOpenDatasetById(datasetId);
  if (!ds) throw new Error(`Dataset '${datasetId}' not found.`);
  if (!ds.downloadUrl.startsWith("http")) {
    return { updated: false, reason: "Local import has no remote upstream URL.", dataset: ds };
  }
  const headResp = await fetch(ds.downloadUrl, {
    method: "HEAD",
    redirect: "follow",
    signal: AbortSignal.timeout(8000),
  });
  if (!headResp.ok) {
    return { updated: false, reason: `Remote HEAD returned HTTP ${headResp.status}.`, dataset: ds };
  }
  const remoteEtag = headResp.headers.get("etag") || "";
  const remoteLen = Number(headResp.headers.get("content-length") || 0);
  const changed =
    (remoteEtag && ds.etag && remoteEtag !== ds.etag) ||
    (remoteLen > 0 && ds.rawBytes > 0 && remoteLen !== ds.rawBytes);
  if (!changed) {
    return {
      updated: false,
      reason: "Dataset matches remote ETag and byte size; already up to date.",
      dataset: ds,
    };
  }
  if (ds.storagePath && fs.existsSync(ds.storagePath)) {
    fs.rmSync(ds.storagePath, { force: true });
  }
  const res = await resumeOrRetryDataset(datasetId, true);
  return {
    updated: res.ok,
    reason: res.ok ? "Upstream dataset updated and re-ingested cleanly." : res.error || "Update failed.",
    dataset: res.dataset,
  };
}

export function exportDatasetFineTuneJsonl(datasetId: string): {
  fileName: string;
  jsonl: string;
} {
  const ds = getOpenDatasetById(datasetId);
  if (!ds) throw new Error(`Dataset '${datasetId}' not found.`);
  if (ds.fineTuneJsonlPath && fs.existsSync(ds.fineTuneJsonlPath)) {
    return {
      fileName: `${ds.id}-finetune.jsonl`,
      jsonl: fs.readFileSync(ds.fineTuneJsonlPath, "utf8"),
    };
  }
  const records = listDatasetRecordsByDataset(datasetId, 0, 200);
  const jsonl = records
    .map((r) =>
      JSON.stringify({
        messages: [
          { role: "system", content: `Dataset: ${ds.title} | License: ${ds.license}` },
          { role: "user", content: r.instruction || r.title },
          { role: "assistant", content: r.outputText || r.contentText },
        ],
      })
    )
    .join("\n");
  return { fileName: `${ds.id}-finetune.jsonl`, jsonl };
}

export function exportOpenDatasetsCatalogBackup(): string {
  const datasets = listOpenDatasets({ includeDeleted: true, limit: 200 }).map((d) => ({
    ...d,
    sampleRecords: listDatasetRecordsByDataset(d.id, 0, 25),
  }));
  return JSON.stringify(
    {
      schema: "aether-open-datasets-backup-v1",
      exportedAt: Date.now(),
      weightsModified: false,
      datasets,
    },
    null,
    2
  );
}

export async function recoverAcquisitionQueueOnStartup(): Promise<{
  interruptedDatasetsMarkedPaused: number;
  autoResumed: number;
}> {
  const all = listOpenDatasets({ includeDeleted: true, limit: 200 });
  let interruptedDatasetsMarkedPaused = 0;
  for (const ds of all) {
    if (ds.status === "downloading" || ds.status === "verifying" || ds.status === "ingesting") {
      upsertOpenDataset({
        ...ds,
        status: "paused",
        errorMessage: "Interrupted by server restart — ready to resume from partial file.",
        updatedAt: Date.now(),
      });
      interruptedDatasetsMarkedPaused++;
    }
  }
  const jobs = listAcquisitionJobs(100);
  let autoResumed = 0;
  for (const j of jobs) {
    if (j.status === "running") {
      upsertAcquisitionJob({
        ...j,
        status: "paused",
        errorMessage: "Interrupted by restart; click Resume to continue.",
        updatedAt: Date.now(),
      });
    } else if (j.status === "queued" && j.attempts < j.maxAttempts) {
      autoResumed++;
      void resumeOrRetryDataset(j.targetId, false).catch(() => {});
    }
  }
  return { interruptedDatasetsMarkedPaused, autoResumed };
}

export interface DatasetDomainDatasetItem {
  id: string;
  name: string;
  source: string;
  sourceUrl: string;
  version: string;
  license: string;
  attribution: string;
  format: string;
  status: string;
  recordCount: number;
  languages: Array<{ language: string; count: number }>;
  metadataComplete: boolean;
  missingFields: string[];
}

export interface DatasetDomainSummaryGroup {
  domain: string;
  datasetCount: number;
  recordCount: number;
  datasets: DatasetDomainDatasetItem[];
}

export interface AcquiredDatasetSummaryReport {
  generatedAt: number;
  totalUniqueDatasets: number;
  duplicateDatasetsExcluded: number;
  totalActualRecords: number;
  domains: DatasetDomainSummaryGroup[];
  languages: Array<{ language: string; count: number }>;
  licenses: Array<{ license: string; datasetCount: number; attributionNotes: string[] }>;
  metadataIssues: Array<{ datasetId: string; datasetName: string; missingFields: string[] }>;
  universalKnowledgeEntriesCount: number;
  universalKnowledgeDomains: Array<{
    domain: string;
    entryCount: number;
    verifiedCount: number;
    languages: string[];
  }>;
  formattedSummary: string;
}

export function summarizeAcquiredDatasetsAndDomains(): AcquiredDatasetSummaryReport {
  const uniqueDatasets = listOpenDatasets({
    includeDeleted: false,
    includeDuplicates: false,
    limit: 200,
  });
  const duplicateDatasetsExcluded = countDuplicateOpenDatasets();
  const recordStats = getDatasetRecordStatsByDataset();

  // Deduplicate defensively by normalized title + downloadUrl in case legacy pre-repair rows exist
  const seenKey = new Set<string>();
  const dedupedDatasets: DbOpenDatasetRow[] = [];
  let extraDeduped = 0;
  for (const ds of uniqueDatasets) {
    const key = `${ds.title.trim().toLowerCase()}::${ds.sourceProvider}::${ds.checksumSha256 || ds.downloadUrl}`;
    if (seenKey.has(key)) {
      extraDeduped++;
      continue;
    }
    seenKey.add(key);
    dedupedDatasets.push(ds);
  }

  const domainMap = new Map<string, DatasetDomainSummaryGroup>();
  const langMap = new Map<string, number>();
  const licMap = new Map<string, { datasetCount: number; attributionNotes: Set<string> }>();
  const metadataIssues: Array<{ datasetId: string; datasetName: string; missingFields: string[] }> = [];
  let totalActualRecords = 0;

  for (const ds of dedupedDatasets) {
    const stat = recordStats.get(ds.id);
    const actualRecordCount = stat ? stat.actualCount : ds.extractedRecords;
    totalActualRecords += actualRecordCount;

    const missingFields: string[] = [];
    if (!ds.license || /^unknown$/i.test(ds.license.trim())) missingFields.push("license");
    if (!ds.sourceUrl || !ds.sourceUrl.trim()) missingFields.push("sourceUrl");
    if (!ds.version || !ds.version.trim()) missingFields.push("version");
    if (!ds.sourceProvider || !ds.sourceProvider.trim()) missingFields.push("source");
    if (ds.status === "ready" && actualRecordCount === 0) missingFields.push("records (0 indexed)");
    if (missingFields.length > 0) {
      metadataIssues.push({
        datasetId: ds.id,
        datasetName: ds.title,
        missingFields,
      });
    }

    const langs = stat?.languages ?? [];
    for (const l of langs) {
      langMap.set(l.language, (langMap.get(l.language) ?? 0) + l.count);
    }

    const licKey = ds.license || "unspecified";
    const licEntry = licMap.get(licKey) ?? { datasetCount: 0, attributionNotes: new Set<string>() };
    licEntry.datasetCount++;
    if (ds.licenseRestrictions) licEntry.attributionNotes.add(ds.licenseRestrictions);
    licMap.set(licKey, licEntry);

    const domainKey = ds.category || "uncategorized";
    const group = domainMap.get(domainKey) ?? {
      domain: domainKey,
      datasetCount: 0,
      recordCount: 0,
      datasets: [],
    };
    group.datasetCount++;
    group.recordCount += actualRecordCount;
    group.datasets.push({
      id: ds.id,
      name: ds.title,
      source: ds.sourceProvider,
      sourceUrl: ds.sourceUrl,
      version: ds.version,
      license: ds.license || "unspecified",
      attribution: ds.licenseRestrictions || (ds.sourceUrl ? `Attribution via ${ds.sourceUrl}` : "Local source"),
      format: ds.format,
      status: ds.status,
      recordCount: actualRecordCount,
      languages: langs,
      metadataComplete: missingFields.length === 0,
      missingFields,
    });
    domainMap.set(domainKey, group);
  }

  const domains = [...domainMap.values()].sort(
    (a, b) => b.recordCount - a.recordCount || a.domain.localeCompare(b.domain)
  );
  const languages = [...langMap.entries()]
    .map(([language, count]) => ({ language, count }))
    .sort((a, b) => b.count - a.count || a.language.localeCompare(b.language));
  const licenses = [...licMap.entries()].map(([license, info]) => ({
    license,
    datasetCount: info.datasetCount,
    attributionNotes: [...info.attributionNotes],
  }));

  // Also summarize SQLite knowledge_entries domains accurately (without fabricating open datasets)
  const kbEntries = listDbKnowledgeEntries();
  const kbDomMap = new Map<
    string,
    { domain: string; entryCount: number; verifiedCount: number; languages: Set<string> }
  >();
  for (const e of kbEntries) {
    const dom = e.domain || "General Knowledge";
    const cur = kbDomMap.get(dom) ?? {
      domain: dom,
      entryCount: 0,
      verifiedCount: 0,
      languages: new Set<string>(),
    };
    cur.entryCount++;
    if (e.verified) cur.verifiedCount++;
    if (e.language) cur.languages.add(e.language);
    kbDomMap.set(dom, cur);
  }
  const universalKnowledgeDomains = [...kbDomMap.values()]
    .map((d) => ({
      domain: d.domain,
      entryCount: d.entryCount,
      verifiedCount: d.verifiedCount,
      languages: [...d.languages],
    }))
    .sort((a, b) => b.entryCount - a.entryCount || a.domain.localeCompare(b.domain));

  const lines: string[] = [
    "### Acquired Open-Source Datasets & Knowledge Domains (SQLite Inventory)",
    "",
    `- **Total Unique Acquired Datasets:** ${dedupedDatasets.length}${duplicateDatasetsExcluded + extraDeduped > 0 ? ` (${duplicateDatasetsExcluded + extraDeduped} duplicate entries excluded)` : ""}`,
    `- **Total Indexed Dataset Records:** ${totalActualRecords.toLocaleString()}`,
    `- **Universal Knowledge Base Entries:** ${kbEntries.length} across ${universalKnowledgeDomains.length} domain(s)`,
  ];

  if (dedupedDatasets.length === 0) {
    lines.push(
      "",
      "**Open-Source Datasets Status:** No open-source datasets have been downloaded or imported into `open_datasets` yet. Use **Acquisition Manager → Discover / Import** to ingest open datasets."
    );
  } else {
    lines.push(
      `- **Ingested Open-Dataset Knowledge Domains (${domains.length}):** ${domains.map((d) => `${d.domain} (${d.datasetCount} dataset${d.datasetCount === 1 ? "" : "s"}, ${d.recordCount.toLocaleString()} records)`).join(", ")}`,
      `- **Language Coverage:** ${languages.length > 0 ? languages.map((l) => `${l.language} (${l.count.toLocaleString()})`).join(", ") : "Not yet detected"}`,
      "",
      "#### Domains & Datasets Breakdown"
    );
    for (const grp of domains) {
      lines.push(`- **${grp.domain}** (${grp.datasetCount} dataset(s), ${grp.recordCount.toLocaleString()} records):`);
      for (const ds of grp.datasets) {
        const langStr =
          ds.languages.length > 0
            ? ds.languages.map((l) => `${l.language}:${l.count}`).join(", ")
            : "n/a";
        lines.push(
          `  - **${ds.name}** — Records: ${ds.recordCount.toLocaleString()} | Status: ${ds.status} | Languages: ${langStr}`
        );
        lines.push(
          `    - _Metadata:_ Source: ${ds.source} | Version: ${ds.version} | License: ${ds.license} | Attribution: ${ds.attribution} | URL: ${ds.sourceUrl || "local"}`
        );
      }
    }

    lines.push(
      "",
      "#### Licenses & Provenance (Separated Metadata)",
      ...licenses.map(
        (l) =>
          `- **${l.license}** (${l.datasetCount} dataset${l.datasetCount === 1 ? "" : "s"})${l.attributionNotes.length > 0 ? ` — ${l.attributionNotes.join("; ")}` : ""}`
      )
    );

    lines.push(
      "",
      "#### Metadata Completeness",
      metadataIssues.length === 0
        ? "- All acquired datasets have complete metadata (source, version, license, URL, and indexed records)."
        : metadataIssues
            .map((i) => `- **${i.datasetName}**: missing/incomplete ${i.missingFields.join(", ")}`)
            .join("\n")
    );
  }

  if (universalKnowledgeDomains.length > 0) {
    lines.push(
      "",
      "#### Universal Knowledge Domains Ingested (`knowledge_entries`)",
      ...universalKnowledgeDomains.map(
        (d) =>
          `- **${d.domain}**: ${d.entryCount} entr${d.entryCount === 1 ? "y" : "ies"} (${d.verifiedCount} verified · languages: ${d.languages.join(", ") || "en"})`
      )
    );
  }

  return {
    generatedAt: Date.now(),
    totalUniqueDatasets: dedupedDatasets.length,
    duplicateDatasetsExcluded: duplicateDatasetsExcluded + extraDeduped,
    totalActualRecords,
    domains,
    languages,
    licenses,
    metadataIssues,
    universalKnowledgeEntriesCount: kbEntries.length,
    universalKnowledgeDomains,
    formattedSummary: lines.join("\n"),
  };
}

export function getTrainingLibraryOverview() {
  const datasets = listOpenDatasets({ includeDeleted: false, includeDuplicates: false, limit: 200 });
  const deleted = listOpenDatasets({ includeDeleted: true, includeDuplicates: true, limit: 200 }).filter(
    (d) => d.status === "deleted"
  );
  const duplicateDatasetsExcluded = countDuplicateOpenDatasets();
  const categories: Record<string, { datasets: number; records: number; bytes: number }> = {
    qa: { datasets: 0, records: 0, bytes: 0 },
    instruction: { datasets: 0, records: 0, bytes: 0 },
    educational: { datasets: 0, records: 0, bytes: 0 },
    reasoning_math: { datasets: 0, records: 0, bytes: 0 },
    programming: { datasets: 0, records: 0, bytes: 0 },
    multilingual: { datasets: 0, records: 0, bytes: 0 },
    scientific_research: { datasets: 0, records: 0, bytes: 0 },
    web_docs: { datasets: 0, records: 0, bytes: 0 },
  };
  let totalRecords = 0;
  let totalBytes = 0;
  for (const ds of datasets) {
    const cat = categories[ds.category] ?? categories.web_docs;
    cat.datasets++;
    cat.records += ds.extractedRecords;
    cat.bytes += ds.rawBytes;
    totalRecords += ds.extractedRecords;
    totalBytes += ds.rawBytes;
  }
  return {
    datasets,
    deletedDatasets: deleted,
    duplicateDatasetsExcluded,
    categories,
    totalDatasets: datasets.length,
    totalRecords,
    totalBytes,
    activeDownloads: getActiveDatasetDownloadProgress(),
    jobs: listAcquisitionJobs(50),
    storage: getManagedStorageBreakdown(),
  };
}
