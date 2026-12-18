import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  clearAcquisitionCatalogEntries,
} from "./database.ts";
import {
  classifyDatasetCategory,
  evaluateLicensePolicy,
  fromDbSourceRow,
  seedCuratedAcquisitionSources,
} from "./acquisitionDiscovery.ts";
import {
  type DbDatasetInventoryFileRow,
  type DbOpenDatasetRow,
  findOpenDatasetByChecksum,
  getAetherDatabase,
  getDatabaseStatusSnapshot,
  getDatasetInventoryFileByPath,
  getDatasetRecordStatsByDataset,
  listAcquisitionSources,
  listDatasetInventoryFiles,
  listOpenDatasets,
  upsertOpenDataset,
  upsertDatasetInventoryFile,
  verifyAndRepairFts5Consistency,
} from "./database.ts";
import {
  computeFileSha256,
  extractStructuredHtmlText,
  getAcquisitionDirs,
  getManagedStorageBreakdown,
  inspectSafetyBufferForMalware,
  isCorruptedTextRecord,
  queueAndDownloadDataset,
  streamExtractDatasetFile,
  type StorageBreakdownReport,
} from "./datasetManager.ts";
import { detectTextLanguageDetailed } from "./semanticEmbeddings.ts";
import { refreshSubjectCatalogSnapshot } from "./subjectCatalog.ts";

const SUPPORTED_FORMATS = new Set([
  "zip",
  "json",
  "jsonl",
  "ndjson",
  "gz",
  "parquet",
  "txt",
  "md",
  "markdown",
  "rst",
  "csv",
  "tsv",
  "html",
  "htm",
  "xml",
]);

const UNSUPPORTED_BINARY_OR_MEDIA_EXTENSIONS = new Set([
  "pdf",
  "docx",
  "doc",
  "xlsx",
  "xls",
  "pptx",
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "bmp",
  "ico",
  "svg",
  "mp3",
  "mp4",
  "wav",
  "ogg",
  "avi",
  "mkv",
  "mov",
  "bin",
  "dat",
  "sqlite",
  "sqlite3",
  "db",
  "exe",
  "dll",
  "so",
  "dylib",
  "woff",
  "woff2",
  "ttf",
  "otf",
  "tar",
  "7z",
  "rar",
]);

export interface DetectedFileSignature {
  detectedFormat: string;
  magicSignature: string;
  supported: boolean;
  unsupportedReason: string | null;
  previewText: string;
  detectedLanguages: Array<{ language: string; confidence: number }>;
}

export interface InspectedDatasetFile {
  id: string;
  filePath: string;
  fileName: string;
  folderGroup: string;
  detectedFormat: string;
  magicSignature: string;
  sizeBytes: number;
  detectedLanguages: Array<{ language: string; confidence: number }>;
  contentPreview: string;
  status: DbDatasetInventoryFileRow["status"];
  datasetId: string | null;
  extractedRecords: number;
  indexedChunks: number;
  license: string;
  errorReason: string | null;
  fileSha256: string;
  fileMtimeMs: number;
  lastInspectedAt: number;
}

export interface PipelineFailedOrUnsupportedItem {
  location: string;
  fileName: string;
  format: string;
  status: string;
  sizeBytes: number;
  reason: string;
}

export interface KnowledgePipelineReport {
  generatedAt: number;
  durationMs: number;
  datasetCount: number;
  duplicateDatasetCount: number;
  inspectedFilesCount: number;
  indexedFilesCount: number;
  supportedFilesCount: number;
  unsupportedFilesCount: number;
  failedFilesCount: number;
  extractedRecords: number;
  indexedChunks: number;
  ftsIndexedRows: number;
  ftsConsistent: boolean;
  datasets: Array<{
    id: string;
    title: string;
    category: string;
    format: string;
    license: string;
    attribution: string;
    sourceUrl: string;
    status: string;
    rawBytes: number;
    extractedRecords: number;
    duplicatesSkipped: number;
    rejectedRecords: number;
    languages: Array<{ language: string; count: number }>;
  }>;
  languages: Array<{ language: string; count: number }>;
  licenses: Array<{ license: string; datasetCount: number; restrictions: string[] }>;
  failedAndUnsupportedFiles: PipelineFailedOrUnsupportedItem[];
  storageUsage: {
    managedStorage: StorageBreakdownReport;
    databaseBytes: number;
    rawDatasetsBytes: number;
    finetuneExportsBytes: number;
    totalPipelineDiskBytes: number;
  };
}

function getPipelineScanDirectories(extraDirs?: string[]): Array<{ group: string; dir: string }> {
  const dirs = getAcquisitionDirs();
  const dataRoot = path.dirname(dirs.root);
  const incomingDir = path.join(dirs.root, "incoming");
  fs.mkdirSync(incomingDir, { recursive: true });

  const list: Array<{ group: string; dir: string }> = [
    { group: "datasets_raw", dir: dirs.raw },
    { group: "datasets_incoming", dir: incomingDir },
    { group: "datasets_extracted", dir: dirs.extracted },
  ];

  // Also check top-level open-source dataset drop directory if present
  const rootOpenDatasetsDir = path.resolve(process.cwd(), "open-datasets");
  if (fs.existsSync(rootOpenDatasetsDir)) {
    list.push({ group: "repo_open_datasets", dir: rootOpenDatasetsDir });
  }

  // Allow optional knowledge-files inspection ONLY if explicitly requested via env/extraDirs
  if (process.env.AETHER_SCAN_KNOWLEDGE_FILES === "1") {
    list.push({ group: "knowledge_files", dir: path.join(dataRoot, "knowledge-files") });
  }

  for (const extra of extraDirs ?? []) {
    if (!extra?.trim()) continue;
    const resolved = path.resolve(extra.trim());
    if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
      list.push({ group: `custom:${path.basename(resolved)}`, dir: resolved });
    }
  }

  const seenDirs = new Set<string>();
  return list.filter((item) => {
    const resolved = path.resolve(item.dir);
    if (seenDirs.has(resolved)) return false;
    seenDirs.add(resolved);
    return fs.existsSync(resolved);
  });
}

function walkDirectoryFiles(dirPath: string): string[] {
  const results: string[] = [];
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
      if (ent.isDirectory()) {
        // Never treat git, node_modules, trash, backups, or quarantine as active datasets
        if (
          ent.name === ".git" ||
          ent.name === "node_modules" ||
          ent.name === "trash" ||
          ent.name === "quarantine" ||
          ent.name === "backups"
        ) {
          continue;
        }
        stack.push(full);
      } else if (ent.isFile()) {
        if (ent.name.endsWith(".part") || ent.name === ".DS_Store") continue;
        results.push(full);
      }
    }
  }
  return results.sort();
}

export function detectFileFormatAndContent(filePath: string): DetectedFileSignature {
  const fileName = path.basename(filePath);
  const ext = path.extname(fileName).replace(".", "").toLowerCase();
  const stat = fs.statSync(filePath);
  if (stat.size === 0) {
    return {
      detectedFormat: ext || "empty",
      magicSignature: "empty(0B)",
      supported: false,
      unsupportedReason: "empty_file_0_bytes",
      previewText: "",
      detectedLanguages: [],
    };
  }

  const sampleSize = Math.min(stat.size, 8192);
  const buf = Buffer.alloc(sampleSize);
  const fd = fs.openSync(filePath, "r");
  try {
    fs.readSync(fd, buf, 0, sampleSize, 0);
  } finally {
    fs.closeSync(fd);
  }

  const safety = inspectSafetyBufferForMalware(buf.subarray(0, Math.min(64, sampleSize)), fileName);
  if (!safety.safe) {
    return {
      detectedFormat: ext || "executable",
      magicSignature: buf.subarray(0, 4).toString("hex"),
      supported: false,
      unsupportedReason: safety.reason || "unsafe_executable_binary",
      previewText: "",
      detectedLanguages: [],
    };
  }

  const b0 = buf[0] ?? 0;
  const b1 = buf[1] ?? 0;
  const b2 = buf[2] ?? 0;
  const b3 = buf[3] ?? 0;
  const head4Ascii = buf.subarray(0, 4).toString("ascii");
  const head8Ascii = buf.subarray(0, Math.min(16, sampleSize)).toString("ascii");

  let magicSignature = "utf8_text";
  let detectedFormat = ext || "txt";

  if (b0 === 0x50 && b1 === 0x4b && (b2 === 0x03 || b2 === 0x05 || b2 === 0x07)) {
    magicSignature = "PK_ZIP";
    if (ext === "docx" || ext === "xlsx" || ext === "pptx") {
      detectedFormat = ext;
    } else {
      detectedFormat = "zip";
    }
  } else if (head4Ascii === "PAR1") {
    magicSignature = "PAR1_PARQUET";
    detectedFormat = "parquet";
  } else if (b0 === 0x1f && b1 === 0x8b) {
    magicSignature = "GZIP_1F8B";
    detectedFormat = "gz";
  } else if (head4Ascii === "%PDF") {
    magicSignature = "PDF_DOCUMENT";
    detectedFormat = "pdf";
  } else if (b0 === 0x89 && b1 === 0x50 && b2 === 0x4e && b3 === 0x47) {
    magicSignature = "PNG_IMAGE";
    detectedFormat = "png";
  } else if (b0 === 0xff && b1 === 0xd8 && b2 === 0xff) {
    magicSignature = "JPEG_IMAGE";
    detectedFormat = "jpg";
  } else if (head8Ascii.startsWith("SQLite format 3")) {
    magicSignature = "SQLITE3_DB";
    detectedFormat = "sqlite";
  } else if (UNSUPPORTED_BINARY_OR_MEDIA_EXTENSIONS.has(ext)) {
    magicSignature = `EXT_${ext.toUpperCase()}`;
    detectedFormat = ext;
  }

  if (UNSUPPORTED_BINARY_OR_MEDIA_EXTENSIONS.has(detectedFormat)) {
    return {
      detectedFormat,
      magicSignature,
      supported: false,
      unsupportedReason: `unsupported_file_format (.${detectedFormat} / ${magicSignature}) — preserved in inventory without silent skip`,
      previewText: "",
      detectedLanguages: [],
    };
  }

  const rawTextSample = buf.toString("utf8");
  if (magicSignature === "PK_ZIP" || magicSignature === "PAR1_PARQUET" || magicSignature === "GZIP_1F8B") {
    return {
      detectedFormat,
      magicSignature,
      supported: true,
      unsupportedReason: null,
      previewText: `[Binary structured container: ${detectedFormat.toUpperCase()}, ${stat.size.toLocaleString()} bytes]`,
      detectedLanguages: [{ language: "multi", confidence: 0.7 }],
    };
  }

  const corr = isCorruptedTextRecord(rawTextSample);
  if (corr.corrupted) {
    return {
      detectedFormat: ext || "binary",
      magicSignature: "NON_UTF8_BINARY",
      supported: false,
      unsupportedReason: `corrupted_or_binary_payload (${corr.reason || "unreadable_utf8"})`,
      previewText: "",
      detectedLanguages: [],
    };
  }

  // Refine text format when extension is missing or ambiguous
  const trimmed = rawTextSample.trimStart();
  if (!ext || ext === "txt" || ext === "dat") {
    if (/^<!doctype html|^<html[\s>]/i.test(trimmed)) {
      detectedFormat = "html";
      magicSignature = "HTML_DOCUMENT";
    } else if (/^<\?xml|^<feed[\s>]/i.test(trimmed)) {
      detectedFormat = "xml";
      magicSignature = "XML_DOCUMENT";
    } else if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      const lines = trimmed.split(/\r?\n/).filter((l) => l.trim());
      if (lines.length >= 2 && lines[0].startsWith("{") && lines[1].startsWith("{")) {
        try {
          JSON.parse(lines[0]);
          JSON.parse(lines[1]);
          detectedFormat = "jsonl";
          magicSignature = "JSONL_LINES";
        } catch {
          detectedFormat = "json";
          magicSignature = "JSON_TEXT";
        }
      } else {
        detectedFormat = "json";
        magicSignature = "JSON_TEXT";
      }
    }
  } else if (detectedFormat === "html" || detectedFormat === "htm") {
    magicSignature = "HTML_DOCUMENT";
  } else if (detectedFormat === "json") {
    magicSignature = "JSON_TEXT";
  } else if (detectedFormat === "jsonl" || detectedFormat === "ndjson") {
    magicSignature = "JSONL_LINES";
  } else if (detectedFormat === "csv" || detectedFormat === "tsv") {
    magicSignature = "DELIMITED_TABLE";
  } else if (detectedFormat === "md" || detectedFormat === "markdown") {
    magicSignature = "MARKDOWN_TEXT";
  }

  const previewSource =
    detectedFormat === "html" || detectedFormat === "htm"
      ? extractStructuredHtmlText(rawTextSample).text
      : rawTextSample;
  const previewText = previewSource.replace(/\s+/g, " ").trim().slice(0, 320);
  const detectedLang = detectTextLanguageDetailed(previewSource);

  const supported = SUPPORTED_FORMATS.has(detectedFormat);
  return {
    detectedFormat,
    magicSignature,
    supported,
    unsupportedReason: supported ? null : `unsupported_format (${detectedFormat})`,
    previewText,
    detectedLanguages: [{ language: detectedLang, confidence: 1 }],
  };
}

function findMatchingCatalogSource(filePath: string, fileName: string) {
  const catalog = listAcquisitionSources({ limit: 300 }).map(fromDbSourceRow);
  const lowerName = fileName.toLowerCase();
  const baseNoPrefix = lowerName.replace(/^ds-[a-z0-9-]+?-/, "");

  for (const src of catalog) {
    for (const f of src.files) {
      const fBase = f.fileName.toLowerCase();
      if (lowerName === fBase || lowerName.endsWith(fBase) || baseNoPrefix === fBase) {
        return src;
      }
    }
    const slugTitle = src.title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    if (slugTitle.length >= 5 && path.basename(filePath).toLowerCase().includes(slugTitle.slice(0, 16))) {
      return src;
    }
  }
  return null;
}

export async function inspectDownloadedDatasets(options?: {
  extraDirs?: string[];
}): Promise<InspectedDatasetFile[]> {
  const scanDirs = getPipelineScanDirectories(options?.extraDirs);
  const existingDatasets = listOpenDatasets({ includeDeleted: false, includeDuplicates: true, limit: 500 });
  const recordStats = getDatasetRecordStatsByDataset();

  const dsByPath = new Map<string, DbOpenDatasetRow>();
  const dsBySha = new Map<string, DbOpenDatasetRow>();
  for (const ds of existingDatasets) {
    if (ds.storagePath) dsByPath.set(path.resolve(ds.storagePath), ds);
    if (ds.checksumSha256 && ds.status === "ready") dsBySha.set(ds.checksumSha256, ds);
  }

  const inspected: InspectedDatasetFile[] = [];
  const seenPaths = new Set<string>();

  for (const dirSpec of scanDirs) {
    const files = walkDirectoryFiles(dirSpec.dir);
    for (const fullPath of files) {
      const resolvedPath = path.resolve(fullPath);
      if (seenPaths.has(resolvedPath)) continue;
      seenPaths.add(resolvedPath);

      // Generated provenance sidecars in datasets_extracted are metadata receipts, not separate raw datasets
      if (dirSpec.group === "datasets_extracted" && fullPath.endsWith(".meta.json")) {
        continue;
      }

      const fileName = path.basename(resolvedPath);
      const stat = fs.statSync(resolvedPath);
      const prevInv = getDatasetInventoryFileByPath(resolvedPath);
      const linkedDs = dsByPath.get(resolvedPath) || null;

      // Fast reuse of SHA-256 if file mtime + size match last inspection
      let fileSha256 =
        prevInv && prevInv.fileMtimeMs === Math.trunc(stat.mtimeMs) && prevInv.sizeBytes === stat.size && prevInv.fileSha256
          ? prevInv.fileSha256
          : await computeFileSha256(resolvedPath);

      const sig = detectFileFormatAndContent(resolvedPath);
      const dsMatch = linkedDs || dsBySha.get(fileSha256) || null;
      const dsStat = dsMatch ? recordStats.get(dsMatch.id) : undefined;
      const catalogSource = dsMatch ? null : findMatchingCatalogSource(resolvedPath, fileName);

      let status: DbDatasetInventoryFileRow["status"] = "pending";
      let errorReason = sig.unsupportedReason;

      if (!sig.supported) {
        status = sig.unsupportedReason?.includes("corrupted") ? "corrupted" : "unsupported";
      } else if (dsMatch && dsMatch.status === "ready" && (dsMatch.extractedRecords > 0 || (dsStat?.actualCount ?? 0) > 0)) {
        status = "indexed";
        errorReason = null;
      } else if (dsMatch && dsMatch.status === "duplicate") {
        status = "skipped_duplicate";
        errorReason = `Duplicate of dataset ${dsMatch.duplicateOf || dsMatch.id}`;
      } else if (dsMatch && dsMatch.status === "failed") {
        status = "failed";
        errorReason = dsMatch.errorMessage || "Previous ingestion failed.";
      } else if (prevInv && prevInv.fileSha256 === fileSha256 && (prevInv.status === "failed" || prevInv.status === "corrupted")) {
        status = prevInv.status;
        errorReason = prevInv.errorReason;
      }

      const languages =
        dsStat && dsStat.languages.length > 0
          ? dsStat.languages.map((l) => ({ language: l.language, confidence: 1 }))
          : sig.detectedLanguages;

      const license = dsMatch?.license || catalogSource?.license || prevInv?.license || "AETHER Original / CC0-1.0";
      const indexedChunks = dsStat?.actualCount ?? dsMatch?.extractedRecords ?? 0;
      const extractedRecords = dsMatch?.extractedRecords ?? indexedChunks;
      const id =
        prevInv?.id ||
        `inv-${crypto.createHash("sha256").update(resolvedPath).digest("hex").slice(0, 14)}`;

      const row: DbDatasetInventoryFileRow = {
        id,
        filePath: resolvedPath,
        fileName,
        folderGroup: dirSpec.group,
        detectedFormat: sig.detectedFormat,
        magicSignature: sig.magicSignature,
        sizeBytes: stat.size,
        detectedLanguagesJson: JSON.stringify(languages),
        contentPreview: sig.previewText,
        status,
        datasetId: dsMatch?.id ?? prevInv?.datasetId ?? null,
        extractedRecords,
        indexedChunks,
        license,
        errorReason,
        fileSha256,
        fileMtimeMs: Math.trunc(stat.mtimeMs),
        lastInspectedAt: Date.now(),
      };
      upsertDatasetInventoryFile(row);

      inspected.push({
        id: row.id,
        filePath: row.filePath,
        fileName: row.fileName,
        folderGroup: row.folderGroup,
        detectedFormat: row.detectedFormat,
        magicSignature: row.magicSignature,
        sizeBytes: row.sizeBytes,
        detectedLanguages: languages,
        contentPreview: row.contentPreview,
        status: row.status,
        datasetId: row.datasetId,
        extractedRecords: row.extractedRecords,
        indexedChunks: row.indexedChunks,
        license: row.license,
        errorReason: row.errorReason,
        fileSha256: row.fileSha256,
        fileMtimeMs: row.fileMtimeMs,
        lastInspectedAt: row.lastInspectedAt,
      });
    }
  }

  return inspected;
}

export async function indexDiskFileIntoPipeline(
  fileEntry: InspectedDatasetFile,
  options?: { forceReindex?: boolean }
): Promise<InspectedDatasetFile> {
  if (fileEntry.status === "unsupported" || fileEntry.status === "corrupted") {
    return fileEntry;
  }
  if (!SUPPORTED_FORMATS.has(fileEntry.detectedFormat.toLowerCase())) {
    const updated: DbDatasetInventoryFileRow = {
      ...fileEntry,
      detectedLanguagesJson: JSON.stringify(fileEntry.detectedLanguages),
      status: "unsupported",
      errorReason: fileEntry.errorReason || `unsupported_format (${fileEntry.detectedFormat})`,
      lastInspectedAt: Date.now(),
    };
    upsertDatasetInventoryFile(updated);
    return { ...fileEntry, status: "unsupported", errorReason: updated.errorReason };
  }

  if (
    !options?.forceReindex &&
    fileEntry.status === "indexed" &&
    fileEntry.indexedChunks > 0 &&
    fileEntry.datasetId
  ) {
    return fileEntry;
  }

  // Check if same SHA-256 already ready under another path/dataset
  const dupMatch = findOpenDatasetByChecksum(fileEntry.fileSha256, fileEntry.datasetId ?? undefined);
  if (dupMatch && dupMatch.status === "ready" && dupMatch.extractedRecords > 0 && !options?.forceReindex) {
    const row: DbDatasetInventoryFileRow = {
      ...fileEntry,
      detectedLanguagesJson: JSON.stringify(fileEntry.detectedLanguages),
      status: "skipped_duplicate",
      datasetId: dupMatch.id,
      extractedRecords: 0,
      indexedChunks: 0,
      license: dupMatch.license,
      errorReason: `Duplicate file checksum matches dataset "${dupMatch.title}" (${dupMatch.id}). Original file preserved.`,
      lastInspectedAt: Date.now(),
    };
    upsertDatasetInventoryFile(row);
    return {
      ...fileEntry,
      status: "skipped_duplicate",
      datasetId: dupMatch.id,
      license: dupMatch.license,
      errorReason: row.errorReason,
    };
  }

  const catalogSource = findMatchingCatalogSource(fileEntry.filePath, fileEntry.fileName);
  const dirs = getAcquisitionDirs();
  const now = Date.now();

  // Check for existing dataset bound to this exact filePath
  const existingDs =
    listOpenDatasets({ includeDeleted: false, includeDuplicates: true, limit: 500 }).find(
      (d) => d.storagePath && path.resolve(d.storagePath) === path.resolve(fileEntry.filePath)
    ) || null;

  // Read optional sibling metadata file (.meta.json in extracted folder)
  let sidecarMeta: { title?: string; license?: string; restrictions?: string; sourceUrl?: string; version?: string; category?: string } = {};
  if (existingDs) {
    const metaPath = path.join(dirs.extracted, `${existingDs.id}.meta.json`);
    if (fs.existsSync(metaPath)) {
      try {
        sidecarMeta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as typeof sidecarMeta;
      } catch {
        sidecarMeta = {};
      }
    }
  }

  const rawTitle =
    existingDs?.title ||
    sidecarMeta.title ||
    catalogSource?.title ||
    fileEntry.fileName.replace(/^ds-[a-z0-9]+-/, "");
  const licDecision = evaluateLicensePolicy(
    existingDs?.license || sidecarMeta.license || catalogSource?.license || fileEntry.license || "AETHER Original / CC0-1.0",
    { gated: catalogSource?.gatedOrRestricted }
  );

  if (!licDecision.allowed) {
    const row: DbDatasetInventoryFileRow = {
      ...fileEntry,
      detectedLanguagesJson: JSON.stringify(fileEntry.detectedLanguages),
      status: "failed",
      errorReason: licDecision.blockReason || "Prohibited license.",
      lastInspectedAt: Date.now(),
    };
    upsertDatasetInventoryFile(row);
    return { ...fileEntry, status: "failed", errorReason: row.errorReason };
  }

  const dsId =
    existingDs?.id ||
    `ds-disk-${crypto.createHash("sha256").update(fileEntry.filePath).digest("hex").slice(0, 12)}`;

  let dataset: DbOpenDatasetRow = existingDs ?? {
    id: dsId,
    sourceId: catalogSource?.id || dsId,
    sourceProvider: catalogSource?.sourceProvider || "local_disk",
    externalId: catalogSource?.externalId || fileEntry.fileName,
    title: rawTitle.slice(0, 180),
    category: catalogSource?.category || classifyDatasetCategory(`${rawTitle} ${fileEntry.contentPreview}`),
    version: sidecarMeta.version || catalogSource?.version || "1.0",
    license: licDecision.normalizedLicense,
    licenseRestrictions: sidecarMeta.restrictions || catalogSource?.restrictions || licDecision.restrictions,
    sourceUrl: sidecarMeta.sourceUrl || catalogSource?.url || `file://${fileEntry.filePath}`,
    downloadUrl: catalogSource?.files[0]?.url || `file://${fileEntry.filePath}`,
    format: fileEntry.detectedFormat,
    storagePath: fileEntry.filePath,
    rawBytes: fileEntry.sizeBytes,
    downloadedBytes: fileEntry.sizeBytes,
    totalBytes: fileEntry.sizeBytes,
    extractedRecords: 0,
    duplicatesSkipped: 0,
    rejectedRecords: 0,
    checksumSha256: fileEntry.fileSha256,
    expectedSha256: fileEntry.fileSha256,
    checksumVerified: true,
    etag: "",
    resumeSupported: false,
    status: "ingesting",
    fineTuneJsonlPath: "",
    duplicateOf: null,
    errorMessage: null,
    metadataJson: JSON.stringify({
      commercialAllowed: licDecision.commercialAllowed,
      folderGroup: fileEntry.folderGroup,
      originalPreservedInPlace: true,
    }),
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  dataset = {
    ...dataset,
    format: fileEntry.detectedFormat,
    storagePath: fileEntry.filePath,
    rawBytes: fileEntry.sizeBytes,
    downloadedBytes: fileEntry.sizeBytes,
    totalBytes: fileEntry.sizeBytes,
    checksumSha256: fileEntry.fileSha256,
    checksumVerified: true,
    status: "ingesting",
    errorMessage: null,
    updatedAt: Date.now(),
  };
  upsertOpenDataset(dataset);

  try {
    const extracted = await streamExtractDatasetFile(dataset, fileEntry.filePath);
    let prevMeta: Record<string, unknown> = {};
    try {
      prevMeta = JSON.parse(dataset.metadataJson || "{}") as Record<string, unknown>;
    } catch {
      prevMeta = {};
    }

    const finalStatus: DbOpenDatasetRow["status"] =
      extracted.extractedRecords > 0
        ? "ready"
        : extracted.unsupportedEntries.length > 0
        ? "failed"
        : "ready";

    const errMsg =
      extracted.extractedRecords === 0 && extracted.unsupportedEntries.length > 0
        ? `No supported text records extracted (${extracted.unsupportedEntries.map((u) => `${u.entryName}: ${u.reason}`).slice(0, 3).join("; ")})`
        : null;

    dataset = {
      ...dataset,
      status: finalStatus,
      extractedRecords: extracted.extractedRecords,
      duplicatesSkipped: extracted.duplicatesSkipped,
      rejectedRecords: extracted.rejectedRecords,
      fineTuneJsonlPath: extracted.fineTuneJsonlPath,
      errorMessage: errMsg,
      metadataJson: JSON.stringify({
        ...prevMeta,
        unsupportedEntries: extracted.unsupportedEntries,
      }),
      updatedAt: Date.now(),
    };
    upsertOpenDataset(dataset);

    const recStats = getDatasetRecordStatsByDataset().get(dataset.id);
    const langs =
      recStats && recStats.languages.length > 0
        ? recStats.languages.map((l) => ({ language: l.language, confidence: 1 }))
        : fileEntry.detectedLanguages;

    const invStatus: DbDatasetInventoryFileRow["status"] =
      finalStatus === "failed" ? "failed" : "indexed";
    const invRow: DbDatasetInventoryFileRow = {
      ...fileEntry,
      detectedLanguagesJson: JSON.stringify(langs),
      status: invStatus,
      datasetId: dataset.id,
      extractedRecords: extracted.extractedRecords,
      indexedChunks: recStats?.actualCount ?? extracted.extractedRecords,
      license: dataset.license,
      errorReason: errMsg,
      lastInspectedAt: Date.now(),
    };
    upsertDatasetInventoryFile(invRow);

    return {
      ...fileEntry,
      detectedLanguages: langs,
      status: invStatus,
      datasetId: dataset.id,
      extractedRecords: invRow.extractedRecords,
      indexedChunks: invRow.indexedChunks,
      license: dataset.license,
      errorReason: errMsg,
      lastInspectedAt: invRow.lastInspectedAt,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    upsertOpenDataset({
      ...dataset,
      status: "failed",
      errorMessage: msg,
      updatedAt: Date.now(),
    });
    const invRow: DbDatasetInventoryFileRow = {
      ...fileEntry,
      detectedLanguagesJson: JSON.stringify(fileEntry.detectedLanguages),
      status: "failed",
      datasetId: dataset.id,
      extractedRecords: 0,
      indexedChunks: 0,
      license: dataset.license,
      errorReason: msg,
      lastInspectedAt: Date.now(),
    };
    upsertDatasetInventoryFile(invRow);
    return {
      ...fileEntry,
      status: "failed",
      datasetId: dataset.id,
      extractedRecords: 0,
      indexedChunks: 0,
      errorReason: msg,
      lastInspectedAt: invRow.lastInspectedAt,
    };
  }
}

export function getKnowledgePipelineReport(options?: { extraDirs?: string[] }): KnowledgePipelineReport {
  const startedAt = Date.now();
  const db = getAetherDatabase();
  const uniqueDatasets = listOpenDatasets({
    includeDeleted: false,
    includeDuplicates: false,
    limit: 500,
  });
  const allDatasets = listOpenDatasets({
    includeDeleted: false,
    includeDuplicates: true,
    limit: 500,
  });
  const recordStats = getDatasetRecordStatsByDataset();
  const inventoryRows = listDatasetInventoryFiles(500);
  const ftsStatus = verifyAndRepairFts5Consistency();
  const storage = getManagedStorageBreakdown();
  const dbSnap = getDatabaseStatusSnapshot();

  const langTotals = new Map<string, number>();
  const licMap = new Map<string, { datasetCount: number; restrictions: Set<string> }>();
  const failedAndUnsupportedFiles: PipelineFailedOrUnsupportedItem[] = [];

  let totalExtractedRecords = 0;
  let totalIndexedChunks = 0;

  const datasetRows = uniqueDatasets.map((ds) => {
    const stat = recordStats.get(ds.id);
    const chunkCount = stat?.actualCount ?? 0;
    totalIndexedChunks += chunkCount;
    totalExtractedRecords += ds.extractedRecords;
    const langs = stat?.languages ?? [];
    for (const l of langs) {
      langTotals.set(l.language, (langTotals.get(l.language) ?? 0) + l.count);
    }

    const licKey = ds.license || "unspecified";
    const licInfo = licMap.get(licKey) ?? { datasetCount: 0, restrictions: new Set<string>() };
    licInfo.datasetCount++;
    if (ds.licenseRestrictions) licInfo.restrictions.add(ds.licenseRestrictions);
    licMap.set(licKey, licInfo);

    // Inspect any unsupported entries inside ZIP/archives stored in metadataJson
    try {
      const meta = JSON.parse(ds.metadataJson || "{}") as {
        unsupportedEntries?: Array<{ entryName: string; reason: string }>;
      };
      if (Array.isArray(meta.unsupportedEntries)) {
        for (const u of meta.unsupportedEntries) {
          failedAndUnsupportedFiles.push({
            location: `${ds.storagePath}::${u.entryName}`,
            fileName: u.entryName,
            format: path.extname(u.entryName).replace(".", "").toLowerCase() || "unknown",
            status: "unsupported_archive_entry",
            sizeBytes: 0,
            reason: u.reason,
          });
        }
      }
    } catch {
      // Ignore malformed metadata
    }

    if (ds.status === "failed") {
      failedAndUnsupportedFiles.push({
        location: ds.storagePath || ds.sourceUrl,
        fileName: ds.title,
        format: ds.format,
        status: "failed",
        sizeBytes: ds.rawBytes,
        reason: ds.errorMessage || "Dataset ingestion failed.",
      });
    }

    return {
      id: ds.id,
      title: ds.title,
      category: ds.category,
      format: ds.format,
      license: ds.license,
      attribution: ds.licenseRestrictions,
      sourceUrl: ds.sourceUrl,
      status: ds.status,
      rawBytes: ds.rawBytes,
      extractedRecords: ds.extractedRecords,
      duplicatesSkipped: ds.duplicatesSkipped,
      rejectedRecords: ds.rejectedRecords,
      languages: langs,
    };
  });

  // Add disk-level unsupported/failed/corrupted inventory rows
  const seenFailedLocations = new Set(failedAndUnsupportedFiles.map((f) => f.location));
  let supportedFilesCount = 0;
  let unsupportedFilesCount = 0;
  let failedFilesCount = 0;
  let indexedFilesCount = 0;

  for (const inv of inventoryRows) {
    if (options?.extraDirs?.length) {
      // When custom dirs requested, still include all persisted inventory rows
    }
    if (inv.status === "indexed") indexedFilesCount++;
    if (inv.status === "unsupported" || inv.status === "corrupted") {
      unsupportedFilesCount++;
      if (!seenFailedLocations.has(inv.filePath)) {
        seenFailedLocations.add(inv.filePath);
        failedAndUnsupportedFiles.push({
          location: inv.filePath,
          fileName: inv.fileName,
          format: inv.detectedFormat,
          status: inv.status,
          sizeBytes: inv.sizeBytes,
          reason: inv.errorReason || `Unsupported format: ${inv.detectedFormat}`,
        });
      }
    } else if (inv.status === "failed") {
      failedFilesCount++;
      if (!seenFailedLocations.has(inv.filePath)) {
        seenFailedLocations.add(inv.filePath);
        failedAndUnsupportedFiles.push({
          location: inv.filePath,
          fileName: inv.fileName,
          format: inv.detectedFormat,
          status: inv.status,
          sizeBytes: inv.sizeBytes,
          reason: inv.errorReason || "Failed to extract dataset file.",
        });
      }
    } else {
      supportedFilesCount++;
    }
  }

  let actualRecordRows = totalIndexedChunks;
  try {
    const row = db.prepare("SELECT COUNT(*) AS cnt FROM dataset_records").get() as { cnt?: number };
    actualRecordRows = Number(row?.cnt ?? totalIndexedChunks);
  } catch {
    // Use summed stats fallback
  }

  const databaseBytes = storage.categories.conversationsAndDbBytes;
  const rawDatasetsBytes = storage.categories.datasetsRawBytes;
  const finetuneExportsBytes = storage.categories.datasetsFinetuneBytes;

  return {
    generatedAt: Date.now(),
    durationMs: Date.now() - startedAt,
    datasetCount: uniqueDatasets.filter((d) => d.status === "ready").length,
    duplicateDatasetCount: Math.max(0, allDatasets.length - uniqueDatasets.length),
    inspectedFilesCount: inventoryRows.length,
    indexedFilesCount,
    supportedFilesCount,
    unsupportedFilesCount,
    failedFilesCount,
    extractedRecords: totalExtractedRecords,
    indexedChunks: Math.max(totalIndexedChunks, actualRecordRows),
    ftsIndexedRows: ftsStatus.ftsCountAfter || dbSnap.tableCounts.dataset_records || actualRecordRows,
    ftsConsistent: ftsStatus.ok,
    datasets: datasetRows,
    languages: [...langTotals.entries()]
      .map(([language, count]) => ({ language, count }))
      .sort((a, b) => b.count - a.count),
    licenses: [...licMap.entries()].map(([license, info]) => ({
      license,
      datasetCount: info.datasetCount,
      restrictions: [...info.restrictions],
    })),
    failedAndUnsupportedFiles,
    storageUsage: {
      managedStorage: storage,
      databaseBytes,
      rawDatasetsBytes,
      finetuneExportsBytes,
      totalPipelineDiskBytes: databaseBytes + rawDatasetsBytes + finetuneExportsBytes,
    },
  };
}

let pipelineRunLock: Promise<KnowledgePipelineReport> | null = null;

export async function runOpenSourceKnowledgePipeline(options?: {
  extraDirs?: string[];
  forceReindex?: boolean;
}): Promise<KnowledgePipelineReport> {
  if (pipelineRunLock) return pipelineRunLock;
  pipelineRunLock = (async () => {
    const startedAt = Date.now();
    const inspected = await inspectDownloadedDatasets({ extraDirs: options?.extraDirs });
    for (const fileEntry of inspected) {
      if (fileEntry.status === "unsupported" || fileEntry.status === "corrupted") {
        continue;
      }
      if (
        options?.forceReindex ||
        fileEntry.status === "pending" ||
        fileEntry.status === "failed" ||
        (fileEntry.status === "indexed" && fileEntry.indexedChunks === 0)
      ) {
        await indexDiskFileIntoPipeline(fileEntry, { forceReindex: options?.forceReindex });
      }
    }

    verifyAndRepairFts5Consistency();
    try {
      refreshSubjectCatalogSnapshot();
    } catch {
      // Non-fatal if subject snapshot refresh has partial catalog
    }

    const report = getKnowledgePipelineReport({ extraDirs: options?.extraDirs });
    return {
      ...report,
      durationMs: Date.now() - startedAt,
    };
  })();

  try {
    return await pipelineRunLock;
  } finally {
    pipelineRunLock = null;
  }
}

export async function inspectAndIndexNewDownloadedDatasets(): Promise<{
  scannedFiles: number;
  newlyIndexedFiles: number;
  unsupportedFiles: number;
}> {
  const inspected = await inspectDownloadedDatasets();
  let newlyIndexedFiles = 0;
  let unsupportedFiles = 0;
  for (const item of inspected) {
    if (item.status === "unsupported" || item.status === "corrupted") {
      unsupportedFiles++;
      continue;
    }
    if (item.status === "pending") {
      const res = await indexDiskFileIntoPipeline(item);
      if (res.status === "indexed") newlyIndexedFiles++;
    }
  }
  if (newlyIndexedFiles > 0) {
    verifyAndRepairFts5Consistency();
    try {
      refreshSubjectCatalogSnapshot();
    } catch {
      // Non-fatal
    }
  }
  return {
    scannedFiles: inspected.length,
    newlyIndexedFiles,
    unsupportedFiles,
  };
}

export async function downloadAndProcessCuratedDatasets(_options?: {
  maxDatasets?: number;
  includeLargeShards?: boolean;
  sourceIds?: string[];
}): Promise<{
  attempted: number;
  succeeded: number;
  failed: Array<{ sourceId: string; title: string; error: string }>;
  pipelineReport: KnowledgePipelineReport;
}> {
  seedCuratedAcquisitionSources();
  clearAcquisitionCatalogEntries();
  const pipelineReport = await runOpenSourceKnowledgePipeline();
  return {
    attempted: 0,
    succeeded: 0,
    failed: [
      {
        sourceId: "commercial-cleanup-policy",
        title: "Third-Party Curated Datasets Removed",
        error:
          "Third-party datasets (Hugging Face, Wikimedia, Gutenberg, etc.) were removed during AETHER commercial license cleanup. Upload or place your own commercial-clean files in .aether-data/datasets/incoming/.",
      },
    ],
    pipelineReport,
  };
}
