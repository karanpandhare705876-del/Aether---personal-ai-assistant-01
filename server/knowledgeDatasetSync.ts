import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parse as parseCsv } from "csv-parse/sync";
import Fuse from "fuse.js";
import * as yaml from "js-yaml";
import {
  getAetherDatabase,
  listDbKnowledgeEntries,
  listOpenDatasets,
  upsertOpenDataset,
  verifyAndRepairFts5Consistency,
  type DbOpenDatasetRow,
} from "./database.ts";
import si from "systeminformation";
import {
  DEEP_TECH_KNOWLEDGE_CATALOG,
  chunkCodeCheatsheet,
  chunkMarkdownByHeading,
} from "./knowledgeExpansionCatalog.ts";
import { computeMultilingualEmbedding, detectTextLanguageDetailed } from "./semanticEmbeddings.ts";
import { validatePublicHttpUrl } from "./webSearch.ts";

export interface KnowledgePersistenceSummary {
  ok: boolean;
  dbPath: string;
  dbSizeBytes: number;
  knowledgeEntries: number;
  knowledgeChunks: number;
  knowledgeSubjects: number;
  openDatasetsCount: number;
  datasetRecordsCount: number;
  ftsRecordsCount: number;
  ftsConsistent: boolean;
  rawFilesCount: number;
  rawTotalBytes: number;
  datasets: Array<{
    id: string;
    title: string;
    category: string;
    license: string;
    format: string;
    rawBytes: number;
    extractedRecords: number;
    duplicatesSkipped: number;
    checksumSha256: string;
    status: string;
    sourceUrl: string;
  }>;
}

export interface UnifiedSearchHit {
  id: string;
  source: "fts5_dataset" | "fuse_fuzzy" | "builtin_kb";
  datasetId?: string;
  category: string;
  title: string;
  snippet: string;
  score: number;
  sourceUrl?: string;
  license?: string;
}

export interface CuratedPermissiveDataset {
  id: string;
  title: string;
  category: string;
  license: string;
  format: "json" | "csv" | "yaml" | "jsonl" | "text";
  parser?: "default" | "kv_colors_json" | "markdown_apis" | "emoji_json" | "cities_json" | "mime_json" | "iso_lang_json" | "tz_json";
  sourceUrl: string;
  downloadUrl: string;
  description: string;
}

export const CURATED_PERMISSIVE_DATASETS: CuratedPermissiveDataset[] = [
  {
    id: "know-your-http-status-codes",
    title: "HTTP Status Codes Reference (RFC/IANA)",
    category: "software_engineering",
    license: "Unlicense",
    format: "json",
    sourceUrl: "https://github.com/for-GET/know-your-http-well",
    downloadUrl:
      "https://raw.githubusercontent.com/for-GET/know-your-http-well/master/json/status-codes.json",
    description:
      "Structured public-domain reference of HTTP status codes, phrases, descriptions, and RFC specifications.",
  },
  {
    id: "know-your-http-methods",
    title: "HTTP Methods Reference (RFC)",
    category: "software_engineering",
    license: "Unlicense",
    format: "json",
    sourceUrl: "https://github.com/for-GET/know-your-http-well",
    downloadUrl:
      "https://raw.githubusercontent.com/for-GET/know-your-http-well/master/json/methods.json",
    description:
      "Structured public-domain reference of standard HTTP request methods and semantics.",
  },
  {
    id: "know-your-http-headers",
    title: "HTTP Headers Reference (RFC)",
    category: "software_engineering",
    license: "Unlicense",
    format: "json",
    sourceUrl: "https://github.com/for-GET/know-your-http-well",
    downloadUrl:
      "https://raw.githubusercontent.com/for-GET/know-your-http-well/master/json/headers.json",
    description:
      "Structured public-domain reference of standard HTTP headers, purposes, and specifications.",
  },
  {
    id: "countries-iso-csv",
    title: "ISO Country Codes List (CSV)",
    category: "world_reference",
    license: "PDDL-1.0 / Open Data",
    format: "csv",
    sourceUrl: "https://github.com/datasets/country-list",
    downloadUrl: "https://raw.githubusercontent.com/datasets/country-list/main/data.csv",
    description:
      "Clean CSV dataset mapping country names to ISO 3166-1 alpha-2 codes (parsed via csv-parse).",
  },
  {
    id: "programming-languages-registry",
    title: "Programming Languages Registry",
    category: "computer_science",
    license: "WTFPL",
    format: "json",
    parser: "kv_colors_json",
    sourceUrl: "https://github.com/ozh/github-colors",
    downloadUrl: "https://raw.githubusercontent.com/ozh/github-colors/master/colors.json",
    description: "Registry of programming languages with color identifiers and reference links.",
  },
  {
    id: "public-apis-directory",
    title: "Developer Public APIs Directory",
    category: "web_development",
    license: "MIT",
    format: "text",
    parser: "markdown_apis",
    sourceUrl: "https://github.com/public-apis/public-apis",
    downloadUrl: "https://raw.githubusercontent.com/public-apis/public-apis/master/README.md",
    description: "Structured catalog of 1,400+ public APIs across tech, science, geo, and developer categories.",
  },
  {
    id: "unicode-emoji-reference",
    title: "Unicode Emoji & Symbols Reference",
    category: "language_symbols",
    license: "MIT",
    format: "json",
    parser: "emoji_json",
    sourceUrl: "https://github.com/iamcal/emoji-data",
    downloadUrl: "https://raw.githubusercontent.com/iamcal/emoji-data/master/emoji.json",
    description: "Structured MIT-licensed metadata of ~1,900 Unicode emoji characters, short names, and categories.",
  },
  {
    id: "world-cities-geo",
    title: "World Cities & Coordinates (Geo Sample)",
    category: "world_geography",
    license: "CC-BY-4.0",
    format: "json",
    parser: "cities_json",
    sourceUrl: "https://github.com/lutangar/cities.json",
    downloadUrl: "https://raw.githubusercontent.com/lutangar/cities.json/master/cities.json",
    description: "Global cities with country codes and coordinates (CC-BY-4.0 attribution; indexed up to 10,000 distributed entries).",
  },
  {
    id: "mime-types-db",
    title: "IANA / HTTP MIME Types Database",
    category: "web_development",
    license: "MIT",
    format: "json",
    parser: "mime_json",
    sourceUrl: "https://github.com/jshttp/mime-db",
    downloadUrl: "https://raw.githubusercontent.com/jshttp/mime-db/master/db.json",
    description: "Complete MIME content-types, file extensions, compressibility, and source mappings.",
  },
  {
    id: "iso-639-languages",
    title: "ISO 639-1 World Languages Reference",
    category: "languages",
    license: "MIT",
    format: "json",
    parser: "iso_lang_json",
    sourceUrl: "https://github.com/haliaeetus/iso-639",
    downloadUrl: "https://raw.githubusercontent.com/haliaeetus/iso-639/master/data/iso_639-1.json",
    description: "Standard ISO 639-1 language codes, English names, and native names (incl. Hindi, Marathi).",
  },
  {
    id: "world-timezones-json",
    title: "World Timezones & UTC Offsets",
    category: "world_reference",
    license: "MIT",
    format: "json",
    parser: "tz_json",
    sourceUrl: "https://github.com/dmfilipenko/timezones.json",
    downloadUrl: "https://raw.githubusercontent.com/dmfilipenko/timezones.json/master/timezones.json",
    description: "Global timezone names, abbreviations, UTC offsets, and IANA region mappings.",
  },
];

function getDataDir(): string {
  return process.env.AETHER_DATA_DIR?.trim()
    ? path.resolve(process.env.AETHER_DATA_DIR.trim())
    : path.resolve(process.cwd(), ".aether-data");
}

function getRawDatasetsDir(): string {
  const dir = path.join(getDataDir(), "datasets", "raw");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function safeDatasetId(raw: string): string {
  const clean = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  if (!clean) throw new Error("Invalid dataset ID.");
  return clean;
}

function normalizeParsedRecords(
  parsed: unknown,
  fallbackCategory: string
): Array<{ title: string; contentText: string; category: string; metadata: Record<string, unknown> }> {
  const rows: unknown[] = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object"
    ? [parsed]
    : [];

  const out: Array<{
    title: string;
    contentText: string;
    category: string;
    metadata: Record<string, unknown>;
  }> = [];

  for (const item of rows) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const title = String(
      obj.title ||
        obj.name ||
        obj.Name ||
        (obj.code && obj.phrase ? `${obj.code} ${obj.phrase}` : "") ||
        obj.method ||
        obj.header ||
        obj.key ||
        ""
    )
      .replace(/\*\*/g, "")
      .trim();
    const contentText = String(
      obj.contentText ||
        obj.content ||
        obj.description ||
        obj.summary ||
        (obj.Name && obj.Code ? `Country: ${obj.Name}, ISO Code: ${obj.Code}` : "") ||
        JSON.stringify(obj)
    )
      .replace(/\s+/g, " ")
      .trim();
    if (!contentText || contentText.length < 3) continue;
    out.push({
      title: (title || contentText.slice(0, 60)).slice(0, 140),
      contentText: contentText.slice(0, 2000),
      category: String(obj.category || fallbackCategory).slice(0, 60),
      metadata: obj,
    });
  }
  return out;
}

function parseKvColorsJson(
  rawText: string,
  category: string
): Array<{ title: string; contentText: string; category: string; metadata: Record<string, unknown> }> {
  const parsed = JSON.parse(rawText) as Record<string, { color?: string | null; url?: string }>;
  const out: Array<{ title: string; contentText: string; category: string; metadata: Record<string, unknown> }> = [];
  for (const [lang, meta] of Object.entries(parsed || {})) {
    if (!lang.trim()) continue;
    const color = meta?.color || "unspecified";
    const url = meta?.url || "";
    out.push({
      title: `${lang} (Programming Language)`.slice(0, 140),
      contentText: `Programming language: ${lang}. Registry color: ${color}.${url ? ` Reference: ${url}` : ""}`.slice(0, 800),
      category,
      metadata: { language: lang, color, url },
    });
  }
  return out;
}

function parseMarkdownApis(
  rawText: string,
  category: string
): Array<{ title: string; contentText: string; category: string; metadata: Record<string, unknown> }> {
  const out: Array<{ title: string; contentText: string; category: string; metadata: Record<string, unknown> }> = [];
  let section = category;
  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith("### ")) {
      section = line.slice(4).trim().slice(0, 50);
      continue;
    }
    if (!line.startsWith("| [")) continue;
    const cols = line.split("|").map((c) => c.trim()).filter(Boolean);
    if (cols.length < 3) continue;
    const linkMatch = cols[0].match(/^\[([^\]]+)\]\(([^)]+)\)/);
    if (!linkMatch) continue;
    const name = linkMatch[1].trim();
    const url = linkMatch[2].trim();
    const desc = cols[1] || "";
    const auth = cols[2] || "unknown";
    const https = cols[3] || "unknown";
    out.push({
      title: `${name} API (${section})`.slice(0, 140),
      contentText: `${name}: ${desc} Category: ${section}. Auth: ${auth}. HTTPS: ${https}. URL: ${url}`.slice(0, 1200),
      category: `api:${section.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`.slice(0, 60),
      metadata: { name, url, section, auth, https },
    });
  }
  return out;
}

function parseEmojiJson(
  rawText: string,
  category: string
): Array<{ title: string; contentText: string; category: string; metadata: Record<string, unknown> }> {
  const parsed = JSON.parse(rawText) as Array<Record<string, unknown>>;
  const out: Array<{ title: string; contentText: string; category: string; metadata: Record<string, unknown> }> = [];
  for (const item of Array.isArray(parsed) ? parsed : []) {
    const name = String(item.name || item.short_name || "").trim();
    const shortName = String(item.short_name || "").trim();
    const cat = String(item.category || category).trim();
    const unified = String(item.unified || "").trim();
    if (!name) continue;
    out.push({
      title: `${name} (:${shortName}:)`.slice(0, 140),
      contentText: `Unicode Emoji: ${name}. Short name: :${shortName}:. Category: ${cat}. Codepoint: U+${unified}.`.slice(0, 500),
      category,
      metadata: { shortName, cat, unified },
    });
  }
  return out;
}

function parseCitiesJson(
  rawText: string,
  category: string
): Array<{ title: string; contentText: string; category: string; metadata: Record<string, unknown> }> {
  const parsed = JSON.parse(rawText) as Array<Record<string, unknown>>;
  const list = Array.isArray(parsed) ? parsed : [];
  const cap = 10_000;
  const stride = Math.max(1, Math.floor(list.length / cap));
  const out: Array<{ title: string; contentText: string; category: string; metadata: Record<string, unknown> }> = [];
  for (let i = 0; i < list.length && out.length < cap; i += stride) {
    const c = list[i];
    const name = String(c.name || "").trim();
    const country = String(c.country || "").trim();
    const lat = String(c.lat || "").trim();
    const lng = String(c.lng || "").trim();
    if (!name || !country) continue;
    out.push({
      title: `${name}, ${country}`.slice(0, 140),
      contentText: `City: ${name}. Country ISO: ${country}. Coordinates: ${lat}, ${lng}. (Source: lutangar/cities.json, CC-BY-4.0)`.slice(0, 500),
      category,
      metadata: { country, lat, lng },
    });
  }
  return out;
}

function parseMimeJson(rawText: string, category: string) {
  const parsed = JSON.parse(rawText) as Record<string, { extensions?: string[]; source?: string; compressible?: boolean; charset?: string }>;
  const out: Array<{ title: string; contentText: string; category: string; metadata: Record<string, unknown> }> = [];
  for (const [mime, info] of Object.entries(parsed || {})) {
    const exts = Array.isArray(info?.extensions) ? info.extensions.join(", ") : "none";
    out.push({
      title: `MIME: ${mime}`.slice(0, 140),
      contentText: `Content-Type: ${mime}. File extensions: ${exts}. Source: ${info?.source || "iana"}. Compressible: ${info?.compressible ?? "unknown"}.${info?.charset ? ` Charset: ${info.charset}.` : ""}`,
      category,
      metadata: { mime, extensions: info?.extensions || [] },
    });
  }
  return out;
}

function parseIsoLangJson(rawText: string, category: string) {
  const parsed = JSON.parse(rawText) as Record<string, { name?: string; nativeName?: string; "639-1"?: string; "639-2"?: string }>;
  const out: Array<{ title: string; contentText: string; category: string; metadata: Record<string, unknown> }> = [];
  for (const [code, info] of Object.entries(parsed || {})) {
    const name = String(info?.name || "").trim();
    const native = String(info?.nativeName || "").trim();
    if (!name) continue;
    out.push({
      title: `${name} (${code}) — ISO 639-1`.slice(0, 140),
      contentText: `Language: ${name}. Native name: ${native}. ISO 639-1 code: ${code}. ISO 639-2: ${info?.["639-2"] || "n/a"}.`,
      category,
      metadata: { code, name, native },
    });
  }
  return out;
}

function parseTimezonesJson(rawText: string, category: string) {
  const parsed = JSON.parse(rawText) as Array<{ value?: string; abbr?: string; offset?: number; text?: string; utc?: string[] }>;
  const out: Array<{ title: string; contentText: string; category: string; metadata: Record<string, unknown> }> = [];
  for (const tz of Array.isArray(parsed) ? parsed : []) {
    const name = String(tz.value || tz.text || "").trim();
    if (!name) continue;
    const utcList = Array.isArray(tz.utc) ? tz.utc.slice(0, 10).join(", ") : "";
    out.push({
      title: `${tz.text || name} (${tz.abbr || "UTC"})`.slice(0, 140),
      contentText: `Timezone: ${name}. Abbreviation: ${tz.abbr || "n/a"}. Offset: UTC${(tz.offset ?? 0) >= 0 ? "+" : ""}${tz.offset ?? 0}. Regions: ${utcList}.`,
      category,
      metadata: { abbr: tz.abbr, offset: tz.offset },
    });
  }
  return out;
}

export function parseStructuredDatasetContent(
  rawText: string,
  format: "json" | "jsonl" | "csv" | "yaml" | "text",
  category: string,
  parser: CuratedPermissiveDataset["parser"] = "default"
) {
  if (parser === "kv_colors_json") return parseKvColorsJson(rawText, category);
  if (parser === "markdown_apis") return parseMarkdownApis(rawText, category);
  if (parser === "emoji_json") return parseEmojiJson(rawText, category);
  if (parser === "cities_json") return parseCitiesJson(rawText, category);
  if (parser === "mime_json") return parseMimeJson(rawText, category);
  if (parser === "iso_lang_json") return parseIsoLangJson(rawText, category);
  if (parser === "tz_json") return parseTimezonesJson(rawText, category);

  let parsed: unknown;
  if (format === "json") {
    parsed = JSON.parse(rawText);
  } else if (format === "jsonl") {
    parsed = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  } else if (format === "csv") {
    parsed = parseCsv(rawText, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    });
  } else if (format === "yaml") {
    parsed = yaml.load(rawText);
  } else {
    throw new Error(`Unsupported dataset format "${format}".`);
  }
  return normalizeParsedRecords(parsed, category);
}

function insertRecordsIntoSqliteFts(
  datasetId: string,
  records: Array<{ title: string; contentText: string; category: string; metadata: Record<string, unknown> }>
): { inserted: number; duplicatesSkipped: number } {
  const db = getAetherDatabase();
  const now = Date.now();
  const seenHashes = new Set<string>();
  let inserted = 0;
  let duplicatesSkipped = 0;

  const existingRows = db
    .prepare("SELECT content_hash FROM dataset_records WHERE dataset_id = ?")
    .all(datasetId) as Array<{ content_hash: string }>;
  for (const row of existingRows) {
    seenHashes.add(row.content_hash);
  }

  const insertRecordStmt = db.prepare(
    `INSERT OR IGNORE INTO dataset_records (
      id, dataset_id, record_index, category, title, instruction, input_text, output_text,
      content_text, language, quality_score, content_hash, metadata_json, vector_json, created_at
    ) VALUES (?, ?, ?, ?, ?, '', '', '', ?, ?, 0.9, ?, ?, ?, ?)`
  );
  const insertFtsStmt = db.prepare(
    `INSERT INTO dataset_records_fts (record_id, dataset_id, category, title, content_text)
     VALUES (?, ?, ?, ?, ?)`
  );

  db.exec("BEGIN;");
  try {
    let idx = existingRows.length;
    for (const rec of records) {
      const hash = sha256Hex(`${rec.title.toLowerCase()}::${rec.contentText.toLowerCase()}`);
      if (seenHashes.has(hash)) {
        duplicatesSkipped += 1;
        continue;
      }
      seenHashes.add(hash);
      const recordId = `${datasetId}:${hash.slice(0, 16)}`;
      const lang = detectTextLanguageDetailed(`${rec.title} ${rec.contentText}`);
      const vec =
        idx < 80 ? JSON.stringify(computeMultilingualEmbedding(`${rec.title} ${rec.contentText}`)) : "[]";
      const res = insertRecordStmt.run(
        recordId,
        datasetId,
        idx,
        rec.category,
        rec.title,
        rec.contentText,
        lang,
        hash,
        JSON.stringify(rec.metadata).slice(0, 4000),
        vec,
        now
      );
      if (Number(res.changes || 0) > 0) {
        insertFtsStmt.run(recordId, datasetId, rec.category, rec.title, rec.contentText);
        inserted += 1;
        idx += 1;
      } else {
        duplicatesSkipped += 1;
      }
    }
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }

  return { inserted, duplicatesSkipped };
}

export async function downloadAndIndexOpenDataset(params: {
  id: string;
  title: string;
  category: string;
  license: string;
  sourceUrl: string;
  downloadUrl: string;
  format: "json" | "jsonl" | "csv" | "yaml" | "text";
  parser?: CuratedPermissiveDataset["parser"];
}): Promise<{
  ok: boolean;
  dataset?: DbOpenDatasetRow;
  inserted?: number;
  duplicatesSkipped?: number;
  filePath?: string;
  sha256?: string;
  bytes?: number;
  error?: string;
}> {
  const cleanId = safeDatasetId(params.id);
  const urlCheck = await validatePublicHttpUrl(params.downloadUrl);
  if (!urlCheck.allowed) {
    return { ok: false, error: urlCheck.reason || "Blocked dataset URL." };
  }

  const resp = await fetch(params.downloadUrl, {
    headers: { "User-Agent": "AETHER-Dataset-Ingest/1.0" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!resp.ok) {
    return { ok: false, error: `Download failed with HTTP ${resp.status}.` };
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  if (buf.length === 0 || buf.length > 25 * 1024 * 1024) {
    return { ok: false, error: "Dataset file size must be between 1 byte and 25 MB for lightweight ingest." };
  }

  const checksum = sha256Hex(buf);
  const rawDir = getRawDatasetsDir();
  const filePath = path.resolve(rawDir, `${cleanId}.${params.format}`);
  if (!filePath.startsWith(rawDir + path.sep)) {
    return { ok: false, error: "Invalid storage path." };
  }
  fs.writeFileSync(filePath, buf);

  const rawText = buf.toString("utf8");
  const parsedRecords = parseStructuredDatasetContent(
    rawText,
    params.format,
    params.category,
    params.parser ?? "default"
  );

  const now = Date.now();
  const existingRow: DbOpenDatasetRow = {
    id: cleanId,
    sourceId: `curated:${cleanId}`,
    sourceProvider: "github-official",
    externalId: cleanId,
    title: params.title,
    category: params.category,
    version: "1.0",
    license: params.license,
    licenseRestrictions: "",
    sourceUrl: params.sourceUrl,
    downloadUrl: params.downloadUrl,
    format: params.format,
    storagePath: filePath,
    rawBytes: buf.length,
    downloadedBytes: buf.length,
    totalBytes: buf.length,
    extractedRecords: 0,
    duplicatesSkipped: 0,
    rejectedRecords: 0,
    checksumSha256: checksum,
    expectedSha256: checksum,
    checksumVerified: true,
    etag: resp.headers.get("etag") || "",
    resumeSupported: false,
    status: "ready",
    fineTuneJsonlPath: "",
    duplicateOf: null,
    errorMessage: null,
    metadataJson: JSON.stringify({ parsedAt: now, parser: params.format }),
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  if (!upsertOpenDataset(existingRow)) {
    return { ok: false, error: "Failed to persist open dataset metadata to SQLite." };
  }

  const { inserted, duplicatesSkipped } = insertRecordsIntoSqliteFts(cleanId, parsedRecords);
  const db = getAetherDatabase();
  const countRow = db
    .prepare("SELECT COUNT(*) as c FROM dataset_records WHERE dataset_id = ?")
    .get(cleanId) as { c?: number };
  existingRow.extractedRecords = Number(countRow?.c ?? inserted);
  existingRow.duplicatesSkipped = duplicatesSkipped;
  existingRow.updatedAt = Date.now();
  upsertOpenDataset(existingRow);

  return {
    ok: true,
    dataset: existingRow,
    inserted,
    duplicatesSkipped,
    filePath,
    sha256: checksum,
    bytes: buf.length,
  };
}

export function ingestLocalDatasetPayload(params: {
  id: string;
  title: string;
  category: string;
  license: string;
  format: "json" | "jsonl" | "csv" | "yaml";
  rawText: string;
  sourceUrl?: string;
}): {
  ok: boolean;
  datasetId: string;
  inserted: number;
  duplicatesSkipped: number;
  sha256: string;
  bytes: number;
} {
  const cleanId = safeDatasetId(params.id);
  const buf = Buffer.from(params.rawText, "utf8");
  const checksum = sha256Hex(buf);
  const rawDir = getRawDatasetsDir();
  const filePath = path.resolve(rawDir, `${cleanId}.${params.format}`);
  if (!filePath.startsWith(rawDir + path.sep)) {
    throw new Error("Invalid dataset storage path.");
  }
  fs.writeFileSync(filePath, buf);

  const records = parseStructuredDatasetContent(params.rawText, params.format, params.category);
  const now = Date.now();
  const row: DbOpenDatasetRow = {
    id: cleanId,
    sourceId: `local:${cleanId}`,
    sourceProvider: "local-import",
    externalId: cleanId,
    title: params.title,
    category: params.category,
    version: "1.0",
    license: params.license,
    licenseRestrictions: "",
    sourceUrl: params.sourceUrl || `local://${cleanId}`,
    downloadUrl: `local://${cleanId}`,
    format: params.format,
    storagePath: filePath,
    rawBytes: buf.length,
    downloadedBytes: buf.length,
    totalBytes: buf.length,
    extractedRecords: 0,
    duplicatesSkipped: 0,
    rejectedRecords: 0,
    checksumSha256: checksum,
    expectedSha256: checksum,
    checksumVerified: true,
    etag: "",
    resumeSupported: false,
    status: "ready",
    fineTuneJsonlPath: "",
    duplicateOf: null,
    errorMessage: null,
    metadataJson: JSON.stringify({ importedAt: now }),
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  if (!upsertOpenDataset(row)) {
    throw new Error("Failed to persist local dataset metadata to SQLite.");
  }
  const { inserted, duplicatesSkipped } = insertRecordsIntoSqliteFts(cleanId, records);
  const db = getAetherDatabase();
  const countRow = db
    .prepare("SELECT COUNT(*) as c FROM dataset_records WHERE dataset_id = ?")
    .get(cleanId) as { c?: number };
  row.extractedRecords = Number(countRow?.c ?? inserted);
  row.duplicatesSkipped = duplicatesSkipped;
  upsertOpenDataset(row);

  return {
    ok: true,
    datasetId: cleanId,
    inserted,
    duplicatesSkipped,
    sha256: checksum,
    bytes: buf.length,
  };
}

export function syncBuiltInKnowledgeToFts(): {
  ok: boolean;
  builtinEntriesSeen: number;
  inserted: number;
  duplicatesSkipped: number;
} {
  const entries = listDbKnowledgeEntries();
  const datasetId = "aether-builtin-kb";
  const now = Date.now();
  upsertOpenDataset({
    id: datasetId,
    sourceId: "local:aether-builtin-kb",
    sourceProvider: "aether-builtin",
    externalId: datasetId,
    title: "AETHER Built-In Knowledge Base (FTS5 Mirror)",
    category: "universal_knowledge",
    version: "1.0",
    license: "Original AETHER",
    licenseRestrictions: "",
    sourceUrl: "local://server/knowledgeLibrary/",
    downloadUrl: "local://aether.db/knowledge_entries",
    format: "json",
    storagePath: path.join(getDataDir(), "aether.db"),
    rawBytes: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    extractedRecords: entries.length,
    duplicatesSkipped: 0,
    rejectedRecords: 0,
    checksumSha256: sha256Hex(`builtin:${entries.length}`),
    expectedSha256: sha256Hex(`builtin:${entries.length}`),
    checksumVerified: true,
    etag: "",
    resumeSupported: false,
    status: "ready",
    fineTuneJsonlPath: "",
    duplicateOf: null,
    errorMessage: null,
    metadataJson: JSON.stringify({ mirroredFrom: "knowledge_entries", preservedOriginals: true }),
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  });

  const mapped = entries.map((e) => ({
    title: String(e.title || "Knowledge Entry").slice(0, 140),
    contentText: String(e.content || "").replace(/\s+/g, " ").trim().slice(0, 2000),
    category: String(e.domain || "general").slice(0, 60),
    metadata: { originalId: e.id, source: e.citation || "AETHER KB" },
  }));

  const { inserted, duplicatesSkipped } = insertRecordsIntoSqliteFts(datasetId, mapped);
  return {
    ok: true,
    builtinEntriesSeen: entries.length,
    inserted,
    duplicatesSkipped,
  };
}

const MULTILINGUAL_STOPWORDS = new Set([
  "what", "is", "are", "the", "a", "an", "of", "in", "on", "to", "for", "and", "or",
  "how", "why", "who", "when", "where", "tell", "me", "about", "explain", "give", "show",
  "kya", "hai", "he", "kay", "ka", "ki", "ke", "kaise", "kese", "batao", "samjhao", "mujhe",
  "chahiye", "karna", "kare", "hota", "hoti", "mera", "mere", "ye", "yeh", "vo", "woh",
  "क्या", "है", "कैसे", "बताओ", "समझाओ", "आणि", "काय", "आहे", "कसे", "सांगा",
]);

const MULTILINGUAL_SYNONYMS: Record<string, string[]> = {
  pythn: ["python"],
  javscript: ["javascript"],
  typscript: ["typescript"],
  dokcer: ["docker"],
  kubernetis: ["kubernetes", "kubectl"],
  databse: ["database", "sql"],
  secuity: ["security"],
  netwrk: ["networking", "http"],
  algorthm: ["algorithm", "algorithms"],
  shahar: ["city"],
  desh: ["country"],
  bhasha: ["language", "programming"],
  suraksha: ["security"],
  ganit: ["math", "mathematics"],
  vigyan: ["science"],
  itihas: ["history"],
  bhugol: ["geography", "city", "country"],
  paise: ["finance"],
  code: ["programming", "syntax"],
  coding: ["programming"],
  पायथन: ["python"],
  जावास्क्रिप्ट: ["javascript"],
  गिट: ["git"],
  डॉकर: ["docker"],
  डेटाबेस: ["database", "sql", "mysql", "mongodb"],
  नेटवर्क: ["networking", "http"],
  सुरक्षा: ["security"],
  कैश: ["redis", "cache"],
  कॅश: ["redis", "cache"],
};

function expandMultilingualQueryTerms(raw: string): string[] {
  const tokens = raw
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !MULTILINGUAL_STOPWORDS.has(w));
  const expanded: string[] = [];
  const seen = new Set<string>();
  const add = (t: string) => {
    if (!t || seen.has(t) || expanded.length >= 12) return;
    seen.add(t);
    expanded.push(t);
  };
  for (const t of tokens) {
    add(t);
    const syns = MULTILINGUAL_SYNONYMS[t];
    if (syns) {
      for (const s of syns) add(s);
    }
  }
  return expanded;
}

export function searchDatasetAndKnowledgeFts(params: {
  query: string;
  limit?: number;
}): {
  ok: boolean;
  query: string;
  expandedTerms: string[];
  engine: "sqlite_fts5+fuse";
  hits: UnifiedSearchHit[];
} {
  const q = String(params.query || "").trim();
  const limit = Math.max(1, Math.min(30, params.limit ?? 10));
  if (!q) return { ok: true, query: q, expandedTerms: [], engine: "sqlite_fts5+fuse", hits: [] };

  const db = getAetherDatabase();
  const hits: UnifiedSearchHit[] = [];
  const seenIds = new Set<string>();

  const dsMetaMap = new Map<string, { sourceUrl: string; license: string }>();
  for (const d of listOpenDatasets({ limit: 200 })) {
    dsMetaMap.set(d.id, { sourceUrl: d.sourceUrl, license: d.license });
  }

  // 1. SQLite FTS5 exact/token query with EN/Hinglish/Hindi/Marathi synonym expansion & BM25 title weighting
  const ftsTerms = expandMultilingualQueryTerms(q);

  if (ftsTerms.length > 0) {
    const ftsAndQuery =
      ftsTerms.length >= 2 && ftsTerms.length <= 6
        ? ftsTerms.slice(0, 6).map((t) => `"${t}"*`).join(" AND ")
        : "";
    const ftsOrQuery = ftsTerms.map((t) => `"${t}"*`).join(" OR ");
    const queriesToRun = ftsAndQuery ? [ftsAndQuery, ftsOrQuery] : [ftsOrQuery];
    try {
      const stmt = db.prepare(
        `SELECT record_id, dataset_id, category, title, content_text,
                bm25(dataset_records_fts, 0.0, 0.0, 0.0, 12.0, 1.0) AS rank
         FROM dataset_records_fts
         WHERE dataset_records_fts MATCH ?
         ORDER BY rank
         LIMIT ?`
      );
      for (let qi = 0; qi < queriesToRun.length; qi++) {
        if (hits.length >= limit) break;
        const rows = stmt.all(queriesToRun[qi], limit) as Array<{
          record_id: string;
          dataset_id: string;
          category: string;
          title: string;
          content_text: string;
          rank: number;
        }>;
        const isStrictAnd = qi === 0 && Boolean(ftsAndQuery);
        for (const r of rows) {
          if (hits.length >= limit) break;
          if (seenIds.has(r.record_id)) continue;
          seenIds.add(r.record_id);
          const meta = dsMetaMap.get(r.dataset_id);
          const absRank = Math.abs(Number(r.rank || 0));
          const normalizedScore = absRank / (1 + absRank);
          const boosted = isStrictAnd ? Math.min(0.995, normalizedScore + 0.06) : normalizedScore;
          hits.push({
            id: r.record_id,
            source: "fts5_dataset",
            datasetId: r.dataset_id,
            category: r.category,
            title: r.title,
            snippet: r.content_text.slice(0, 320),
            score: Math.round(boosted * 1000) / 1000,
            sourceUrl: meta?.sourceUrl,
            license: meta?.license,
          });
        }
      }
      // Subtle exact-phrase boost so exact entries (e.g. application/json, India Standard Time) rank #1
      const qLower = q.toLowerCase();
      const qNoPrefix = qLower.replace(/^(?:mime|http|code|tz|lang)\s+/i, "").trim();
      const scoreBoost = (h: UnifiedSearchHit) => {
        const t = h.title.toLowerCase();
        const s = h.snippet.toLowerCase();
        let boost = 0;
        if (t.includes(qLower)) boost += 0.2;
        else if (qNoPrefix && qNoPrefix.length >= 3 && (t.endsWith(qNoPrefix) || t === qNoPrefix)) boost += 0.2;
        else if (qNoPrefix && qNoPrefix.length >= 3 && t.includes(qNoPrefix)) boost += 0.08;
        if (s.includes(qLower)) boost += 0.12;
        else if (qNoPrefix && qNoPrefix.length >= 3 && s.includes(qNoPrefix)) boost += 0.05;
        return boost;
      };
      hits.sort((a, b) => b.score + scoreBoost(b) - (a.score + scoreBoost(a)));
    } catch {
      // Fall through cleanly to Fuse fuzzy search
    }
  }

  // 2. Fuse.js fuzzy fallback over dataset_records & built-in knowledge_entries
  if (hits.length < limit) {
    const sampleRows = db
      .prepare(
        `SELECT id, dataset_id, category, title, content_text FROM dataset_records LIMIT 600`
      )
      .all() as Array<{
      id: string;
      dataset_id: string;
      category: string;
      title: string;
      content_text: string;
    }>;
    const kbEntries = listDbKnowledgeEntries().slice(0, 600).map((e) => ({
      id: `kb:${e.id}`,
      dataset_id: "knowledge_entries",
      category: String(e.domain || "general"),
      title: String(e.title || ""),
      content_text: String(e.content || "").slice(0, 400),
    }));
    const fuse = new Fuse([...sampleRows, ...kbEntries], {
      keys: [
        { name: "title", weight: 2 },
        { name: "content_text", weight: 1 },
        { name: "category", weight: 0.5 },
      ],
      threshold: 0.42,
      includeScore: true,
    });
    for (const res of fuse.search(q, { limit: limit * 2 })) {
      if (hits.length >= limit) break;
      if (seenIds.has(res.item.id)) continue;
      seenIds.add(res.item.id);
      hits.push({
        id: res.item.id,
        source: res.item.dataset_id === "knowledge_entries" ? "builtin_kb" : "fuse_fuzzy",
        datasetId: res.item.dataset_id,
        category: res.item.category,
        title: res.item.title,
        snippet: res.item.content_text.slice(0, 260),
        score: Math.round((1 - Number(res.score ?? 0.5)) * 1000) / 1000,
      });
    }
  }

  return { ok: true, query: q, expandedTerms: ftsTerms, engine: "sqlite_fts5+fuse", hits: hits.slice(0, limit) };
}

export function getKnowledgePersistenceSummary(): KnowledgePersistenceSummary {
  const db = getAetherDatabase();
  const dbPath = path.join(getDataDir(), "aether.db");
  const dbSizeBytes = fs.existsSync(dbPath) ? fs.statSync(dbPath).size : 0;

  const countTable = (sql: string) => {
    try {
      return Number((db.prepare(sql).get() as { c?: number } | undefined)?.c ?? 0);
    } catch {
      return 0;
    }
  };

  const ftsCheck = verifyAndRepairFts5Consistency();
  const rawDir = getRawDatasetsDir();
  let rawFilesCount = 0;
  let rawTotalBytes = 0;
  try {
    for (const name of fs.readdirSync(rawDir)) {
      const full = path.join(rawDir, name);
      if (fs.statSync(full).isFile()) {
        rawFilesCount += 1;
        rawTotalBytes += fs.statSync(full).size;
      }
    }
  } catch {
    // ignore
  }

  const datasets = listOpenDatasets({ limit: 50 }).map((d) => ({
    id: d.id,
    title: d.title,
    category: d.category,
    license: d.license,
    format: d.format,
    rawBytes: d.rawBytes,
    extractedRecords: d.extractedRecords,
    duplicatesSkipped: d.duplicatesSkipped,
    checksumSha256: d.checksumSha256,
    status: d.status,
    sourceUrl: d.sourceUrl,
  }));

  return {
    ok: true,
    dbPath,
    dbSizeBytes,
    knowledgeEntries: countTable("SELECT COUNT(*) AS c FROM knowledge_entries"),
    knowledgeChunks: countTable("SELECT COUNT(*) AS c FROM knowledge_chunks"),
    knowledgeSubjects: countTable("SELECT COUNT(*) AS c FROM knowledge_subjects"),
    openDatasetsCount: countTable("SELECT COUNT(*) AS c FROM open_datasets"),
    datasetRecordsCount: countTable("SELECT COUNT(*) AS c FROM dataset_records"),
    ftsRecordsCount: countTable("SELECT COUNT(*) AS c FROM dataset_records_fts"),
    ftsConsistent: ftsCheck.ok,
    rawFilesCount,
    rawTotalBytes,
    datasets,
  };
}

export async function downloadAllCuratedDatasets(): Promise<{
  ok: boolean;
  total: number;
  succeeded: number;
  failed: number;
  totalInserted: number;
  results: Array<{ id: string; ok: boolean; inserted?: number; bytes?: number; error?: string }>;
}> {
  const results: Array<{ id: string; ok: boolean; inserted?: number; bytes?: number; error?: string }> = [];
  let succeeded = 0;
  let failed = 0;
  let totalInserted = 0;

  for (const ds of CURATED_PERMISSIVE_DATASETS) {
    try {
      const r = await downloadAndIndexOpenDataset({
        id: ds.id,
        title: ds.title,
        category: ds.category,
        license: ds.license,
        sourceUrl: ds.sourceUrl,
        downloadUrl: ds.downloadUrl,
        format: ds.format,
        parser: ds.parser,
      });
      if (r.ok) {
        succeeded += 1;
        totalInserted += r.inserted ?? 0;
        results.push({ id: ds.id, ok: true, inserted: r.inserted, bytes: r.bytes });
      } else {
        failed += 1;
        results.push({ id: ds.id, ok: false, error: r.error });
      }
    } catch (err) {
      failed += 1;
      results.push({
        id: ds.id,
        ok: false,
        error: err instanceof Error ? err.message : "Download failed.",
      });
    }
  }

  return {
    ok: failed === 0 || succeeded > 0,
    total: CURATED_PERMISSIVE_DATASETS.length,
    succeeded,
    failed,
    totalInserted,
    results,
  };
}

export interface DatabaseBackupEntry {
  fileName: string;
  sizeBytes: number;
  createdAt: number;
  sha256: string;
}

function getBackupsDir(): string {
  const dir = path.join(getDataDir(), "backups");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function createDatabaseBackup(): {
  ok: boolean;
  backup?: DatabaseBackupEntry;
  prunedCount: number;
  error?: string;
} {
  try {
    const db = getAetherDatabase();
    db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    const dbPath = path.join(getDataDir(), "aether.db");
    if (!fs.existsSync(dbPath)) {
      return { ok: false, prunedCount: 0, error: "SQLite database file not found." };
    }
    const backupsDir = getBackupsDir();
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const fileName = `aether-backup-${stamp}.db`;
    const targetPath = path.resolve(backupsDir, fileName);
    if (!targetPath.startsWith(backupsDir + path.sep)) {
      return { ok: false, prunedCount: 0, error: "Invalid backup target path." };
    }
    fs.copyFileSync(dbPath, targetPath);
    const buf = fs.readFileSync(targetPath);
    const sha256 = sha256Hex(buf);
    const stat = fs.statSync(targetPath);

    // Keep last 5 backups safely
    const existing = fs
      .readdirSync(backupsDir)
      .filter((f) => f.startsWith("aether-backup-") && f.endsWith(".db"))
      .map((f) => ({ f, mtime: fs.statSync(path.join(backupsDir, f)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime);
    let prunedCount = 0;
    for (const stale of existing.slice(5)) {
      try {
        fs.unlinkSync(path.join(backupsDir, stale.f));
        prunedCount += 1;
      } catch {
        // ignore cleanup error
      }
    }

    return {
      ok: true,
      backup: {
        fileName,
        sizeBytes: stat.size,
        createdAt: Math.round(stat.mtimeMs),
        sha256,
      },
      prunedCount,
    };
  } catch (err) {
    return {
      ok: false,
      prunedCount: 0,
      error: err instanceof Error ? err.message : "Database backup failed.",
    };
  }
}

export function listDatabaseBackups(): DatabaseBackupEntry[] {
  const backupsDir = getBackupsDir();
  if (!fs.existsSync(backupsDir)) return [];
  const entries: DatabaseBackupEntry[] = [];
  for (const name of fs.readdirSync(backupsDir)) {
    if (!name.startsWith("aether-backup-") || !name.endsWith(".db")) continue;
    const full = path.join(backupsDir, name);
    try {
      const stat = fs.statSync(full);
      if (!stat.isFile()) continue;
      entries.push({
        fileName: name,
        sizeBytes: stat.size,
        createdAt: Math.round(stat.mtimeMs),
        sha256: sha256Hex(fs.readFileSync(full)),
      });
    } catch {
      // ignore
    }
  }
  return entries.sort((a, b) => b.createdAt - a.createdAt);
}

export async function downloadDeepTechCatalogBatch(options?: {
  force?: boolean;
}): Promise<{
  ok: boolean;
  preflight: { freeDiskGB: number; freeRamMB: number; approved: boolean };
  total: number;
  downloaded: number;
  skippedExisting: number;
  failed: number;
  totalChunksInserted: number;
  totalBytesDownloaded: number;
  results: Array<{
    id: string;
    domain: string;
    status: "downloaded" | "skipped" | "failed";
    chunks?: number;
    bytes?: number;
    error?: string;
  }>;
}> {
  const [fsInfo, memInfo] = await Promise.all([
    si.fsSize().catch(() => []),
    si.mem(),
  ]);
  const primaryDisk = (fsInfo || []).find((d: any) => d.mount === "/") || (fsInfo || [])[0];
  const freeDiskGB = primaryDisk ? Math.round((Number(primaryDisk.available || 0) / 1024 ** 3) * 10) / 10 : 0;
  const freeRamMB = Math.round(memInfo.available / (1024 * 1024));
  const approved = freeDiskGB >= 0.5 && freeRamMB >= 150;
  if (!approved) {
    return {
      ok: false,
      preflight: { freeDiskGB, freeRamMB, approved: false },
      total: DEEP_TECH_KNOWLEDGE_CATALOG.length,
      downloaded: 0,
      skippedExisting: 0,
      failed: 0,
      totalChunksInserted: 0,
      totalBytesDownloaded: 0,
      results: [],
    };
  }

  const force = Boolean(options?.force);
  const existingDatasets = new Map(listOpenDatasets({ limit: 200 }).map((d) => [d.id, d]));
  const datasetsBaseDir = path.join(getDataDir(), "datasets");
  const db = getAetherDatabase();

  let downloaded = 0;
  let skippedExisting = 0;
  let failed = 0;
  let totalChunksInserted = 0;
  let totalBytesDownloaded = 0;
  const results: Array<{
    id: string;
    domain: string;
    status: "downloaded" | "skipped" | "failed";
    chunks?: number;
    bytes?: number;
    error?: string;
  }> = [];

  for (const spec of DEEP_TECH_KNOWLEDGE_CATALOG) {
    const cleanId = safeDatasetId(spec.id);
    const domainDir = path.resolve(datasetsBaseDir, spec.domain);
    if (!domainDir.startsWith(datasetsBaseDir + path.sep)) {
      failed += 1;
      results.push({ id: cleanId, domain: spec.domain, status: "failed", error: "Invalid domain path." });
      continue;
    }
    if (!fs.existsSync(domainDir)) fs.mkdirSync(domainDir, { recursive: true });

    const existing = existingDatasets.get(cleanId);
    if (!force && existing && existing.status === "ready" && existing.storagePath && fs.existsSync(existing.storagePath)) {
      skippedExisting += 1;
      results.push({
        id: cleanId,
        domain: spec.domain,
        status: "skipped",
        chunks: existing.extractedRecords,
        bytes: existing.rawBytes,
      });
      continue;
    }

    try {
      const urlCheck = await validatePublicHttpUrl(spec.downloadUrl);
      if (!urlCheck.allowed) {
        failed += 1;
        results.push({ id: cleanId, domain: spec.domain, status: "failed", error: urlCheck.reason || "Blocked URL" });
        continue;
      }
      const resp = await fetch(spec.downloadUrl, {
        headers: { "User-Agent": "AETHER-DeepKnowledge-Ingest/1.0" },
        signal: AbortSignal.timeout(20_000),
      });
      if (!resp.ok) {
        failed += 1;
        results.push({ id: cleanId, domain: spec.domain, status: "failed", error: `HTTP ${resp.status}` });
        continue;
      }
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length === 0 || buf.length > 10 * 1024 * 1024) {
        failed += 1;
        results.push({ id: cleanId, domain: spec.domain, status: "failed", error: "Invalid file size" });
        continue;
      }

      const ext = spec.downloadUrl.split(".").pop()?.split("?")[0]?.toLowerCase() || "txt";
      const safeExt = /^[a-z0-9]{1,8}$/.test(ext) ? ext : "txt";
      const filePath = path.resolve(domainDir, `${cleanId}.${safeExt}`);
      if (!filePath.startsWith(domainDir + path.sep)) {
        failed += 1;
        results.push({ id: cleanId, domain: spec.domain, status: "failed", error: "Invalid target path" });
        continue;
      }
      fs.writeFileSync(filePath, buf);

      const rawText = buf.toString("utf8");
      const chunks =
        spec.chunkMode === "markdown"
          ? chunkMarkdownByHeading(rawText, spec.title, spec.domain, spec.sourceUrl, spec.license)
          : chunkCodeCheatsheet(rawText, spec.title, spec.domain, spec.sourceUrl, spec.license);

      const checksum = sha256Hex(buf);
      const now = Date.now();
      const dsRow: DbOpenDatasetRow = {
        id: cleanId,
        sourceId: `deep:${cleanId}`,
        sourceProvider: "github-official",
        externalId: cleanId,
        title: spec.title,
        category: spec.domain,
        version: "1.0",
        license: spec.license,
        licenseRestrictions: "",
        sourceUrl: spec.sourceUrl,
        downloadUrl: spec.downloadUrl,
        format: safeExt,
        storagePath: filePath,
        rawBytes: buf.length,
        downloadedBytes: buf.length,
        totalBytes: buf.length,
        extractedRecords: 0,
        duplicatesSkipped: 0,
        rejectedRecords: 0,
        checksumSha256: checksum,
        expectedSha256: checksum,
        checksumVerified: true,
        etag: resp.headers.get("etag") || "",
        resumeSupported: false,
        status: "ready",
        fineTuneJsonlPath: "",
        duplicateOf: null,
        errorMessage: null,
        metadataJson: JSON.stringify({ domain: spec.domain, chunkMode: spec.chunkMode, downloadedAt: now }),
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      if (!upsertOpenDataset(dsRow)) {
        failed += 1;
        results.push({ id: cleanId, domain: spec.domain, status: "failed", error: "SQLite metadata insert failed" });
        continue;
      }

      const { inserted, duplicatesSkipped } = insertRecordsIntoSqliteFts(cleanId, chunks);
      const countRow = db
        .prepare("SELECT COUNT(*) as c FROM dataset_records WHERE dataset_id = ?")
        .get(cleanId) as { c?: number };
      dsRow.extractedRecords = Number(countRow?.c ?? inserted);
      dsRow.duplicatesSkipped = duplicatesSkipped;
      dsRow.updatedAt = Date.now();
      upsertOpenDataset(dsRow);

      downloaded += 1;
      totalChunksInserted += inserted;
      totalBytesDownloaded += buf.length;
      results.push({ id: cleanId, domain: spec.domain, status: "downloaded", chunks: inserted, bytes: buf.length });
    } catch (err) {
      failed += 1;
      results.push({
        id: cleanId,
        domain: spec.domain,
        status: "failed",
        error: err instanceof Error ? err.message : "Download failed",
      });
    }
  }

  return {
    ok: downloaded > 0 || skippedExisting > 0,
    preflight: { freeDiskGB, freeRamMB, approved },
    total: DEEP_TECH_KNOWLEDGE_CATALOG.length,
    downloaded,
    skippedExisting,
    failed,
    totalChunksInserted,
    totalBytesDownloaded,
    results,
  };
}

export function getKnowledgeQualityAudit() {
  const db = getAetherDatabase();
  const totalRecords = Number(
    (db.prepare("SELECT COUNT(*) AS c FROM dataset_records").get() as { c?: number })?.c ?? 0
  );
  const ftsRecords = Number(
    (db.prepare("SELECT COUNT(*) AS c FROM dataset_records_fts").get() as { c?: number })?.c ?? 0
  );
  const distinctHashes = Number(
    (db.prepare("SELECT COUNT(DISTINCT content_hash) AS c FROM dataset_records").get() as { c?: number })?.c ?? 0
  );
  const shortRows = Number(
    (db.prepare("SELECT COUNT(*) AS c FROM dataset_records WHERE LENGTH(TRIM(content_text)) < 25").get() as { c?: number })?.c ?? 0
  );
  const byCategory = db
    .prepare(
      "SELECT category, COUNT(*) AS count, ROUND(AVG(LENGTH(content_text))) AS avgLen FROM dataset_records GROUP BY category ORDER BY count DESC LIMIT 25"
    )
    .all() as Array<{ category: string; count: number; avgLen: number }>;
  const byLanguage = db
    .prepare("SELECT language, COUNT(*) AS count FROM dataset_records GROUP BY language ORDER BY count DESC")
    .all() as Array<{ language: string; count: number }>;
  const byLicense = db
    .prepare("SELECT license, COUNT(*) AS datasets, SUM(extracted_records) AS records FROM open_datasets GROUP BY license ORDER BY records DESC")
    .all() as Array<{ license: string; datasets: number; records: number }>;

  const datasetsBaseDir = path.join(getDataDir(), "datasets");
  const folders: Array<{ folder: string; files: number; bytes: number }> = [];
  if (fs.existsSync(datasetsBaseDir)) {
    for (const name of fs.readdirSync(datasetsBaseDir)) {
      const full = path.join(datasetsBaseDir, name);
      if (!fs.statSync(full).isDirectory()) continue;
      let files = 0;
      let bytes = 0;
      for (const f of fs.readdirSync(full)) {
        const st = fs.statSync(path.join(full, f));
        if (st.isFile()) {
          files += 1;
          bytes += st.size;
        }
      }
      folders.push({ folder: name, files, bytes });
    }
  }

  return {
    ok: true,
    checkedAt: Date.now(),
    totalRecords,
    ftsRecords,
    ftsConsistent: totalRecords === ftsRecords,
    duplicateHashes: Math.max(0, totalRecords - distinctHashes),
    shortLowValueRows: shortRows,
    byCategory,
    byLanguage,
    byLicense,
    folders,
    totalDatasets: listOpenDatasets({ limit: 200 }).length,
    catalogDeepDocsCount: DEEP_TECH_KNOWLEDGE_CATALOG.length,
  };
}
