import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { getAetherDatabase, listOpenDatasets, verifyAndRepairFts5Consistency } from "./database.ts";
import {
  getKnowledgePersistenceSummary,
  searchDatasetAndKnowledgeFts,
  type UnifiedSearchHit,
} from "./knowledgeDatasetSync.ts";
import { generateBuiltinResponse } from "./localAssistant.ts";
import { isOfflinePolicyActive } from "./modelRouter.ts";

export type OfflineOperatingMode = "auto" | "force_offline" | "prefer_online";

export interface OfflineModeConfig {
  mode: OfflineOperatingMode;
  updatedAt: number;
}

export interface OfflineStatusSnapshot {
  ok: boolean;
  mode: OfflineOperatingMode;
  policyForcesOffline: boolean;
  effectiveOffline: boolean;
  internetReachable: boolean;
  lastCheckedAt: number;
  checkNote: string;
  knowledge: {
    knowledgeEntries: number;
    knowledgeChunks: number;
    openDatasetsCount: number;
    datasetRecordsCount: number;
    ftsRecordsCount: number;
    ftsConsistent: boolean;
    dbSizeBytes: number;
    targetOneMillionNote: string;
  };
}

export interface OfflineAnswerResponse {
  ok: boolean;
  query: string;
  sourceMode: "local_offline";
  answered: boolean;
  confidence: number;
  latencyMs: number;
  answerType: "calculation_or_tool" | "multi_doc_synthesis" | "code_syntax_check" | "not_found";
  answer: string;
  sources: Array<{
    datasetId: string;
    title: string;
    license: string;
    sourceUrl: string;
    score: number;
  }>;
  externalRequestsMade: number;
}

export interface PortableBundleEntry {
  bundleName: string;
  dbFileName: string;
  manifestFileName: string;
  sizeBytes: number;
  sha256: string;
  recordsCount: number;
  datasetsCount: number;
  createdAt: number;
}

function getDataDir(): string {
  return process.env.AETHER_DATA_DIR?.trim()
    ? path.resolve(process.env.AETHER_DATA_DIR.trim())
    : path.resolve(process.cwd(), ".aether-data");
}

function getConfigPath(): string {
  return path.join(getDataDir(), "offline-mode.json");
}

function getExportsDir(): string {
  const dir = path.join(getDataDir(), "exports");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function sha256Hex(buf: Buffer | string): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

export function readOfflineModeConfig(): OfflineModeConfig {
  try {
    const p = getConfigPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, "utf8")) as { mode?: string; updatedAt?: number };
      if (parsed.mode === "auto" || parsed.mode === "force_offline" || parsed.mode === "prefer_online") {
        return { mode: parsed.mode, updatedAt: Number(parsed.updatedAt || Date.now()) };
      }
    }
  } catch {
    // default auto
  }
  return { mode: "auto", updatedAt: Date.now() };
}

export function setOfflineMode(mode: OfflineOperatingMode): OfflineModeConfig {
  const valid: OfflineOperatingMode =
    mode === "force_offline" || mode === "prefer_online" ? mode : "auto";
  const cfg: OfflineModeConfig = { mode: valid, updatedAt: Date.now() };
  const dir = getDataDir();
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(getConfigPath(), JSON.stringify(cfg, null, 2), "utf8");
  return cfg;
}

let cachedNetReachable = false;
let cachedNetCheckedAt = 0;
let cachedNetNote = "Not yet probed";

export async function checkInternetReachability(force = false): Promise<{
  reachable: boolean;
  checkedAt: number;
  note: string;
}> {
  const cfg = readOfflineModeConfig();
  if (cfg.mode === "force_offline" || isOfflinePolicyActive()) {
    return {
      reachable: false,
      checkedAt: Date.now(),
      note: "Offline Mode active — outbound reachability probe skipped (0 network calls).",
    };
  }
  const now = Date.now();
  if (!force && cachedNetCheckedAt > 0 && now - cachedNetCheckedAt < 30_000) {
    return { reachable: cachedNetReachable, checkedAt: cachedNetCheckedAt, note: cachedNetNote };
  }
  try {
    const resp = await fetch("https://api.github.com/zen", {
      method: "GET",
      signal: AbortSignal.timeout(2500),
      headers: { "User-Agent": "AETHER-Connectivity-Probe/1.0" },
    });
    cachedNetReachable = resp.ok;
    cachedNetNote = resp.ok ? "Internet reachable (optional web search available)." : `HTTP ${resp.status}`;
  } catch {
    cachedNetReachable = false;
    cachedNetNote = "No external internet connectivity — automatically using Offline Mode.";
  }
  cachedNetCheckedAt = Date.now();
  return { reachable: cachedNetReachable, checkedAt: cachedNetCheckedAt, note: cachedNetNote };
}

export function isStrictOfflineModeNow(): boolean {
  const cfg = readOfflineModeConfig();
  if (cfg.mode === "force_offline") return true;
  if (isOfflinePolicyActive()) return true;
  if (cfg.mode === "auto" && cachedNetCheckedAt > 0 && !cachedNetReachable) return true;
  return false;
}

export async function getOfflineStatusSnapshot(forceProbe = false): Promise<OfflineStatusSnapshot> {
  const cfg = readOfflineModeConfig();
  const policyForcesOffline = isOfflinePolicyActive();
  const probe = await checkInternetReachability(forceProbe);
  const effectiveOffline =
    cfg.mode === "force_offline" || policyForcesOffline || !probe.reachable;
  const kb = getKnowledgePersistenceSummary();

  return {
    ok: true,
    mode: cfg.mode,
    policyForcesOffline,
    effectiveOffline,
    internetReachable: probe.reachable,
    lastCheckedAt: probe.checkedAt,
    checkNote: probe.note,
    knowledge: {
      knowledgeEntries: kb.knowledgeEntries,
      knowledgeChunks: kb.knowledgeChunks,
      openDatasetsCount: kb.openDatasetsCount,
      datasetRecordsCount: kb.datasetRecordsCount,
      ftsRecordsCount: kb.ftsRecordsCount,
      ftsConsistent: kb.ftsConsistent,
      dbSizeBytes: kb.dbSizeBytes,
      targetOneMillionNote: `Currently ${kb.datasetRecordsCount.toLocaleString()} verified real records installed locally. No fake filler rows are added toward 1,000,000; expand incrementally with permissive datasets (est. ~1.1–1.8 GB SQLite at 1M rich records).`,
    },
  };
}

function trySafeJsSyntaxCheck(query: string): string | null {
  const m = query.match(/^(?:check|validate|syntax)\s+(?:js|javascript)\s*[:\s]\s*([\s\S]+)$/i);
  if (!m) return null;
  const code = m[1].trim().replace(/^```(?:js|javascript)?\s*/i, "").replace(/```$/, "").trim();
  if (!code) return null;
  try {
    // Parse-only compilation — never executes user code
    new vm.Script(code, { filename: "snippet.js" });
    return `JavaScript syntax check **PASSED** (${code.length} chars, parse-only, zero execution).`;
  } catch (err) {
    return `JavaScript syntax check **FAILED**: ${err instanceof Error ? err.message : "Syntax error"}`;
  }
}

function detectHonestNotFoundMessage(query: string): string {
  if (/[\u0900-\u097f]/.test(query)) {
    return "ऑफ़लाइन नॉलेज बेस में इस सवाल का भरोसेमंद उत्तर नहीं मिला। मैं गलत जानकारी नहीं बना रहा हूँ — कृपया अलग शब्द इस्तेमाल करें या नया डेटासेट जोड़ें।";
  }
  if (/\b(kya|hai|kaise|batao|samjhao|mera|mere|nahi|kaun|kaha|kitna)\b/i.test(query)) {
    return "Offline Knowledge Base mein is sawaal ka exact verified answer nahi mila. Main fake answer nahi bana raha — alag keywords try karein ya naya permissive dataset add karein.";
  }
  return "No reliable verified match was found in the local Offline Knowledge Base for this query. I will not fabricate an answer — try different keywords or index an additional permissive dataset.";
}

export function answerOfflineWithMultiDoc(queryRaw: string): OfflineAnswerResponse {
  const started = Date.now();
  const query = String(queryRaw || "").trim();
  if (!query) {
    return {
      ok: false,
      query: "",
      sourceMode: "local_offline",
      answered: false,
      confidence: 0,
      latencyMs: 0,
      answerType: "not_found",
      answer: "Please enter a question or calculation.",
      sources: [],
      externalRequestsMade: 0,
    };
  }

  // 1. Safe JS syntax verification (parse-only)
  const syntaxMsg = trySafeJsSyntaxCheck(query);
  if (syntaxMsg) {
    return {
      ok: true,
      query,
      sourceMode: "local_offline",
      answered: true,
      confidence: 1,
      latencyMs: Date.now() - started,
      answerType: "code_syntax_check",
      answer: syntaxMsg,
      sources: [{ datasetId: "local-vm-parser", title: "Node.js Parse-Only Syntax Checker", license: "MIT", sourceUrl: "local://node-vm", score: 1 }],
      externalRequestsMade: 0,
    };
  }

  // 2. Deterministic calculations, unit/data conversions, date math, greetings, curated direct answers
  const isCalcLike =
    /(\d\s*[+\-*/^%]\s*\d)|(\b\d+(?:\.\d+)?\s*(?:b|bytes|kb|mb|gb|tb|kib|mib|gib|km|m|cm|mm|mi|ft|kg|g|lb|c|f)\s+(?:to|in|into)\s+)|(days?\s+(?:between|from)\s+\d{4}-\d{2}-\d{2})|^(hi+|hello+|hey+|namaste|kaise ho|who are you|chatbot kya hai)/i.test(
      query
    );
  if (isCalcLike) {
    const det = generateBuiltinResponse(query);
    if (det && !/No reliable verified match|Extractive Context Synthesis/i.test(det)) {
      return {
        ok: true,
        query,
        sourceMode: "local_offline",
        answered: true,
        confidence: 0.98,
        latencyMs: Date.now() - started,
        answerType: "calculation_or_tool",
        answer: det,
        sources: [{ datasetId: "aether-local-tools", title: "AETHER Deterministic Engine", license: "Original AETHER", sourceUrl: "local://server/localAssistant.ts", score: 0.98 }],
        externalRequestsMade: 0,
      };
    }
  }

  // 3. Multi-document retrieval across SQLite FTS5 + Fuse.js
  const searchRes = searchDatasetAndKnowledgeFts({ query, limit: 6 });
  const hits: UnifiedSearchHit[] = searchRes.hits || [];

  // Strict relevance gate (higher=better [0..1]) to eliminate hallucination / random gibberish hits
  const strongHits = hits.filter((h) => h.score >= 0.45);
  if (strongHits.length === 0) {
    return {
      ok: true,
      query,
      sourceMode: "local_offline",
      answered: false,
      confidence: 0,
      latencyMs: Date.now() - started,
      answerType: "not_found",
      answer: detectHonestNotFoundMessage(query),
      sources: [],
      externalRequestsMade: 0,
    };
  }

  // Deduplicate across datasets for richer multi-document synthesis
  const picked: UnifiedSearchHit[] = [];
  const usedDatasets = new Set<string>();
  for (const h of strongHits) {
    if (picked.length >= 4) break;
    const key = h.datasetId || h.category;
    if (picked.length < 2 || !usedDatasets.has(key)) {
      picked.push(h);
      usedDatasets.add(key);
    }
  }

  const primary = picked[0];
  const supporting = picked.slice(1);
  const lines = [
    `**${primary.title}**`,
    primary.snippet,
  ];
  if (supporting.length > 0) {
    lines.push("", "**Additional Local Sources:**");
    for (const s of supporting) {
      lines.push(`- **${s.title}**: ${s.snippet.slice(0, 180)}`);
    }
  }

  const sources = picked.map((p) => ({
    datasetId: p.datasetId || "aether-local-kb",
    title: p.title,
    license: p.license || "Permissive / Original AETHER",
    sourceUrl: p.sourceUrl || `local://dataset/${p.datasetId || "builtin"}`,
    score: p.score,
  }));

  return {
    ok: true,
    query,
    sourceMode: "local_offline",
    answered: true,
    confidence: Math.min(0.99, Math.round(primary.score * 100) / 100),
    latencyMs: Date.now() - started,
    answerType: "multi_doc_synthesis",
    answer: lines.join("\n"),
    sources,
    externalRequestsMade: 0,
  };
}

export function runZeroNetworkOfflineProof() {
  const originalFetch = globalThis.fetch;
  let outboundCalls = 0;

  globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
    const rawUrl = typeof args[0] === "string" ? args[0] : args[0] instanceof URL ? args[0].href : (args[0] as Request)?.url || "";
    if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(rawUrl)) {
      outboundCalls += 1;
      throw new Error(`Blocked outbound fetch in offline proof: ${rawUrl}`);
    }
    return originalFetch(...args);
  }) as typeof fetch;

  const queries = [
    "404 Not Found",
    "India",
    "pythn function",
    "पायथन",
    "गिट",
    "25 * 4 + 10",
    "2 GB to MB",
    "check js: const x = 1 + 2; console.log(x);",
    "xyzqwk98765nonexistentterm",
  ];

  try {
    const results = queries.map((q) => {
      const r = answerOfflineWithMultiDoc(q);
      return {
        query: q,
        answered: r.answered,
        answerType: r.answerType,
        sourcesCount: r.sources.length,
        topSource: r.sources[0]?.datasetId || null,
        latencyMs: r.latencyMs,
      };
    });
    const kb = getKnowledgePersistenceSummary();
    return {
      ok: outboundCalls === 0,
      externalRequestsMade: outboundCalls,
      recordsSearched: kb.ftsRecordsCount,
      datasetsAvailable: kb.openDatasetsCount,
      results,
      passedCount: results.filter((r, i) => (i === results.length - 1 ? !r.answered : r.answered)).length,
      totalTests: results.length,
    };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

export function verifyPortableDatabaseIntegrity() {
  const db = getAetherDatabase();
  const integrityRow = db.prepare("PRAGMA integrity_check").get() as { integrity_check?: string } | undefined;
  const integrityStatus = String(integrityRow?.integrity_check || "unknown");
  const ftsCheck = verifyAndRepairFts5Consistency();
  const kb = getKnowledgePersistenceSummary();

  const dbPath = path.join(getDataDir(), "aether.db");
  const dbSha256 = fs.existsSync(dbPath) ? sha256Hex(fs.readFileSync(dbPath)) : "";

  return {
    ok: integrityStatus === "ok" && ftsCheck.ok,
    checkedAt: Date.now(),
    integrityStatus,
    ftsConsistent: ftsCheck.ok,
    knowledgeEntries: kb.knowledgeEntries,
    knowledgeChunks: kb.knowledgeChunks,
    openDatasetsCount: kb.openDatasetsCount,
    datasetRecordsCount: kb.datasetRecordsCount,
    ftsRecordsCount: kb.ftsRecordsCount,
    dbSizeBytes: kb.dbSizeBytes,
    dbSha256,
    desktopSuitable: true,
    mobileApkNote:
      kb.dbSizeBytes < 100 * 1024 * 1024
        ? "Current DB is lightweight (<100 MB) and suitable for Android/Desktop offline import."
        : "Use delta/chunked bundle export for mobile devices with limited storage.",
  };
}

export function exportPortableKnowledgeBundle(): {
  ok: boolean;
  bundle?: PortableBundleEntry;
  error?: string;
} {
  try {
    const db = getAetherDatabase();
    db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    const dbPath = path.join(getDataDir(), "aether.db");
    if (!fs.existsSync(dbPath)) {
      return { ok: false, error: "SQLite database not found." };
    }
    const exportsDir = getExportsDir();
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const bundleName = `aether-offline-bundle-${stamp}`;
    const dbFileName = `${bundleName}.db`;
    const manifestFileName = `${bundleName}.manifest.json`;
    const dbTarget = path.resolve(exportsDir, dbFileName);
    const manifestTarget = path.resolve(exportsDir, manifestFileName);
    if (!dbTarget.startsWith(exportsDir + path.sep) || !manifestTarget.startsWith(exportsDir + path.sep)) {
      return { ok: false, error: "Invalid export path." };
    }
    fs.copyFileSync(dbPath, dbTarget);
    const buf = fs.readFileSync(dbTarget);
    const sha256 = sha256Hex(buf);
    const kb = getKnowledgePersistenceSummary();
    const datasets = listOpenDatasets({ limit: 200 }).map((d) => ({
      id: d.id,
      title: d.title,
      category: d.category,
      license: d.license,
      records: d.extractedRecords,
      checksumSha256: d.checksumSha256,
      sourceUrl: d.sourceUrl,
    }));

    const manifest = {
      format: "aether-offline-knowledge-bundle/v1",
      createdAt: Date.now(),
      bundleName,
      dbFileName,
      dbSizeBytes: buf.length,
      dbSha256: sha256,
      knowledgeEntries: kb.knowledgeEntries,
      knowledgeChunks: kb.knowledgeChunks,
      openDatasetsCount: kb.openDatasetsCount,
      datasetRecordsCount: kb.datasetRecordsCount,
      ftsRecordsCount: kb.ftsRecordsCount,
      compatibleTargets: ["desktop-electron-node", "server-self-hosted", "android-apk-import"],
      datasets,
    };
    fs.writeFileSync(manifestTarget, JSON.stringify(manifest, null, 2), "utf8");

    return {
      ok: true,
      bundle: {
        bundleName,
        dbFileName,
        manifestFileName,
        sizeBytes: buf.length,
        sha256,
        recordsCount: kb.datasetRecordsCount,
        datasetsCount: kb.openDatasetsCount,
        createdAt: manifest.createdAt,
      },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Export failed." };
  }
}

export function listPortableExports(): PortableBundleEntry[] {
  const exportsDir = getExportsDir();
  if (!fs.existsSync(exportsDir)) return [];
  const out: PortableBundleEntry[] = [];
  for (const name of fs.readdirSync(exportsDir)) {
    if (!name.endsWith(".manifest.json")) continue;
    try {
      const m = JSON.parse(fs.readFileSync(path.join(exportsDir, name), "utf8")) as {
        bundleName: string;
        dbFileName: string;
        dbSizeBytes: number;
        dbSha256: string;
        datasetRecordsCount: number;
        openDatasetsCount: number;
        createdAt: number;
      };
      out.push({
        bundleName: m.bundleName,
        dbFileName: m.dbFileName,
        manifestFileName: name,
        sizeBytes: Number(m.dbSizeBytes || 0),
        sha256: String(m.dbSha256 || ""),
        recordsCount: Number(m.datasetRecordsCount || 0),
        datasetsCount: Number(m.openDatasetsCount || 0),
        createdAt: Number(m.createdAt || 0),
      });
    } catch {
      // ignore corrupted manifest
    }
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}
