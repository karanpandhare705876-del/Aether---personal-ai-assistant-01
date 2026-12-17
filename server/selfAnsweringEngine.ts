import crypto from "node:crypto";
import { classifyDatasetCategory } from "./acquisitionDiscovery.ts";
import {
  getDatabaseStatusSnapshot,
  listKnowledgeGaps,
  listOpenDatasets,
  searchDatasetRecordsFts,
  upsertKnowledgeGap,
} from "./database.ts";
import {
  getManagedStorageBreakdown,
  isRefusalOrLowQualityBoilerplate,
  stripLicenseMetadataFromContent,
  summarizeAcquiredDatasetsAndDomains,
} from "./datasetManager.ts";
import { getLocalLlmDiagnostics, getManagedLocalLlmEndpoint } from "./localLlmManager.ts";
import { executeRoutedChat, isOfflinePolicyActive } from "./modelRouter.ts";
import { classifyQuerySubject } from "./subjectCatalog.ts";
import {
  type SeparatedKnowledgeMetadata,
  searchUniversalKnowledge,
} from "./universalLearning.ts";

export type SelfAnswerMethod =
  | "deterministic_math"
  | "deterministic_units"
  | "deterministic_db_query"
  | "deterministic_exact_qa"
  | "knowledge_retrieval"
  | "local_llm_rag"
  | "cloud_llm_rag"
  | "not_found";

export interface SelfAnswerCitation {
  recordId: string;
  title: string;
  sourceTitle: string;
  sourceUrl: string;
  license: string;
  qualityScore: number;
  relevanceScore: number;
  freshnessDays: number;
  snippet: string;
  metadata?: SeparatedKnowledgeMetadata;
}

export interface SelfAnswerResult {
  answered: boolean;
  methodUsed: SelfAnswerMethod;
  answer: string;
  confidence: number;
  subjectId: string;
  subjectName: string;
  offlineCompliant: boolean;
  usedLocalLlm: boolean;
  usedCloudLlm: boolean;
  retrievedCount: number;
  citations: SelfAnswerCitation[];
  contradictionNotes: string[];
  gapLogged: boolean;
  gapId?: string;
  latencyMs: number;
}

const QUERY_STOP_WORDS = new Set([
  "the", "is", "are", "was", "were", "what", "who", "when", "where", "why", "how",
  "which", "whom", "whose", "a", "an", "and", "or", "of", "in", "on", "to", "for",
  "from", "by", "with", "about", "explain", "define", "describe", "tell", "me",
  "please", "give", "can", "you", "does", "did", "do", "into", "between",
]);

function tokenizeQuery(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f\s_+-]/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !QUERY_STOP_WORDS.has(t))
    .slice(0, 10);
}

function computeOfflineVector(text: string, dims = 128): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .slice(0, 120);
  for (const tok of tokens) {
    let h = 2166136261;
    for (let i = 0; i < tok.length; i++) {
      h ^= tok.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    vec[Math.abs(h) % dims] += 1;
  }
  const norm = Math.sqrt(vec.reduce((a, b) => a + b * b, 0));
  if (norm === 0) return vec;
  return vec.map((v) => v / norm);
}

function cosineSim(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  for (let i = 0; i < len; i++) dot += a[i] * b[i];
  return Math.max(0, Math.min(1, dot));
}

// --- Safe Deterministic Recursive-Descent Math Parser (Zero eval) ---
function evaluateSafeMathExpression(rawExpr: string): number | null {
  const cleaned = rawExpr
    .replace(/\bpi\b/gi, String(Math.PI))
    .replace(/\be\b/g, String(Math.E))
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/\s+/g, "");

  if (!cleaned || cleaned.length > 140) return null;
  // Only allow numbers, operators, parens, dot, and known math function names
  const strippedFns = cleaned.replace(/\b(sqrt|sin|cos|tan|log|ln|abs|floor|ceil|round)\b/gi, "");
  if (/[^0-9+\-*/^%().,]/.test(strippedFns)) return null;

  let pos = 0;
  const peek = () => cleaned[pos] || "";
  const consume = () => cleaned[pos++] || "";

  const parseExpression = (): number => {
    let val = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = consume();
      const rhs = parseTerm();
      val = op === "+" ? val + rhs : val - rhs;
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parsePower();
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const op = consume();
      const rhs = parsePower();
      if (op === "*") val *= rhs;
      else if (op === "/") {
        if (rhs === 0) throw new Error("Division by zero");
        val /= rhs;
      } else {
        if (rhs === 0) throw new Error("Modulo by zero");
        val %= rhs;
      }
    }
    return val;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (peek() === "^") {
      consume();
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  };

  const parseUnary = (): number => {
    if (peek() === "+") {
      consume();
      return parseUnary();
    }
    if (peek() === "-") {
      consume();
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    if (peek() === "(") {
      consume();
      const inner = parseExpression();
      if (consume() !== ")") throw new Error("Mismatched parenthesis");
      return inner;
    }
    const fnMatch = cleaned.slice(pos).match(/^(sqrt|sin|cos|tan|log|ln|abs|floor|ceil|round)\(/i);
    if (fnMatch) {
      const fn = fnMatch[1].toLowerCase();
      pos += fn.length + 1;
      const arg = parseExpression();
      if (consume() !== ")") throw new Error("Expected closing parenthesis");
      switch (fn) {
        case "sqrt": return Math.sqrt(arg);
        case "sin": return Math.sin(arg);
        case "cos": return Math.cos(arg);
        case "tan": return Math.tan(arg);
        case "log": return Math.log10(arg);
        case "ln": return Math.log(arg);
        case "abs": return Math.abs(arg);
        case "floor": return Math.floor(arg);
        case "ceil": return Math.ceil(arg);
        case "round": return Math.round(arg);
      }
    }
    const numMatch = cleaned.slice(pos).match(/^\d+(?:\.\d+)?/);
    if (!numMatch) throw new Error("Invalid number token");
    pos += numMatch[0].length;
    return Number(numMatch[0]);
  };

  try {
    const out = parseExpression();
    if (pos !== cleaned.length || !Number.isFinite(out)) return null;
    return Number.isInteger(out) ? out : Number(out.toFixed(6));
  } catch {
    return null;
  }
}

export function tryDeterministicRuleIntelligence(query: string): {
  matched: boolean;
  methodUsed?: SelfAnswerMethod;
  answer?: string;
  confidence?: number;
} {
  const q = query.trim();
  const lower = q.toLowerCase();

  // 1. Percentage expression: "what is 15% of 240" or "25 percent of 80"
  const pctMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s+of\s+(\d+(?:\.\d+)?)/);
  if (pctMatch) {
    const pct = Number(pctMatch[1]);
    const base = Number(pctMatch[2]);
    const val = Number(((pct / 100) * base).toFixed(6));
    return {
      matched: true,
      methodUsed: "deterministic_math",
      answer: `${pct}% of ${base} = ${val}.`,
      confidence: 1,
    };
  }

  // 2. Prime check / factorial
  const primeMatch = lower.match(/\bis\s+(\d{1,9})\s+(?:a\s+)?prime\b/);
  if (primeMatch) {
    const n = Number(primeMatch[1]);
    let isPrime = n >= 2;
    for (let i = 2; i * i <= n; i++) {
      if (n % i === 0) {
        isPrime = false;
        break;
      }
    }
    return {
      matched: true,
      methodUsed: "deterministic_math",
      answer: `${n} is ${isPrime ? "a prime number" : "not a prime number (composite or < 2)"}.`,
      confidence: 1,
    };
  }

  const factMatch = lower.match(/\bfactorial\s+(?:of\s+)?(\d{1,2})\b|(\d{1,2})!/);
  if (factMatch) {
    const n = Number(factMatch[1] ?? factMatch[2]);
    if (n <= 20) {
      let f = 1;
      for (let i = 2; i <= n; i++) f *= i;
      return {
        matched: true,
        methodUsed: "deterministic_math",
        answer: `${n}! = ${f}.`,
        confidence: 1,
      };
    }
  }

  // 3. Direct arithmetic / scientific expression
  const mathCandidate = q
    .replace(/^(?:what is|calculate|compute|evaluate|solve|kitna hota hai)\s+/i, "")
    .replace(/[?？=]+$/g, "")
    .trim();
  if (/\d/.test(mathCandidate) && /[+\-*/^%]|sqrt|sin|cos|tan|log/.test(mathCandidate)) {
    const val = evaluateSafeMathExpression(mathCandidate);
    if (val !== null) {
      return {
        matched: true,
        methodUsed: "deterministic_math",
        answer: `${mathCandidate} = ${val}.`,
        confidence: 1,
      };
    }
  }

  // 4. Deterministic Unit Conversions
  const unitMatch = lower.match(
    /(?:convert\s+)?(-?\d+(?:\.\d+)?)\s*(km|kilometers?|mi|miles?|m|meters?|cm|centimeters?|ft|feet|kg|kilograms?|lb|lbs|pounds?|g|grams?|c|celsius|f|fahrenheit|k|kelvin|gb|mb|kb|tb|gib|mib|hr|hrs|hours?|min|minutes?|s|sec|seconds?|kph|mph|l|liters?|ml)\s+(?:to|into|in)\s+(km|kilometers?|mi|miles?|m|meters?|cm|centimeters?|ft|feet|kg|kilograms?|lb|lbs|pounds?|g|grams?|c|celsius|f|fahrenheit|k|kelvin|gb|mb|kb|tb|gib|mib|hr|hrs|hours?|min|minutes?|s|sec|seconds?|kph|mph|l|liters?|ml)\b/i
  );
  if (unitMatch) {
    const val = Number(unitMatch[1]);
    const normUnit = (u: string): string => {
      const s = u.toLowerCase();
      if (s.startsWith("km") || s.startsWith("kilometer")) return "km";
      if (s === "mi" || s.startsWith("mile")) return "mi";
      if (s === "m" || s.startsWith("meter")) return "m";
      if (s === "cm" || s.startsWith("centimeter")) return "cm";
      if (s === "ft" || s === "feet") return "ft";
      if (s === "kg" || s.startsWith("kilogram")) return "kg";
      if (s.startsWith("lb") || s.startsWith("pound")) return "lb";
      if (s === "g" || s.startsWith("gram")) return "g";
      if (s === "c" || s === "celsius") return "C";
      if (s === "f" || s === "fahrenheit") return "F";
      if (s === "k" || s === "kelvin") return "K";
      if (s === "gb") return "GB";
      if (s === "mb") return "MB";
      if (s === "kb") return "KB";
      if (s === "tb") return "TB";
      if (s === "gib") return "GiB";
      if (s === "mib") return "MiB";
      if (s.startsWith("hr") || s.startsWith("hour")) return "hr";
      if (s.startsWith("min")) return "min";
      if (s === "s" || s.startsWith("sec")) return "s";
      if (s === "kph") return "kph";
      if (s === "mph") return "mph";
      if (s === "l" || s.startsWith("liter")) return "L";
      if (s === "ml") return "mL";
      return s;
    };
    const from = normUnit(unitMatch[2]);
    const to = normUnit(unitMatch[3]);
    let converted: number | null = null;

    // Length to meters
    const lenFactor: Record<string, number> = { km: 1000, mi: 1609.344, m: 1, cm: 0.01, ft: 0.3048 };
    const massFactor: Record<string, number> = { kg: 1000, lb: 453.59237, g: 1 };
    const dataFactor: Record<string, number> = { KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12, MiB: 1024 * 1024, GiB: 1024 ** 3 };
    const timeFactor: Record<string, number> = { s: 1, min: 60, hr: 3600 };
    const speedFactor: Record<string, number> = { kph: 1, mph: 1.609344 };
    const volFactor: Record<string, number> = { mL: 0.001, L: 1 };

    if (lenFactor[from] && lenFactor[to]) converted = (val * lenFactor[from]) / lenFactor[to];
    else if (massFactor[from] && massFactor[to]) converted = (val * massFactor[from]) / massFactor[to];
    else if (dataFactor[from] && dataFactor[to]) converted = (val * dataFactor[from]) / dataFactor[to];
    else if (timeFactor[from] && timeFactor[to]) converted = (val * timeFactor[from]) / timeFactor[to];
    else if (speedFactor[from] && speedFactor[to]) converted = (val * speedFactor[from]) / speedFactor[to];
    else if (volFactor[from] && volFactor[to]) converted = (val * volFactor[from]) / volFactor[to];
    else if ((from === "C" || from === "F" || from === "K") && (to === "C" || to === "F" || to === "K")) {
      const c = from === "C" ? val : from === "F" ? ((val - 32) * 5) / 9 : val - 273.15;
      converted = to === "C" ? c : to === "F" ? (c * 9) / 5 + 32 : c + 273.15;
    }

    if (converted !== null) {
      const rounded = Number.isInteger(converted) ? converted : Number(converted.toFixed(4));
      return {
        matched: true,
        methodUsed: "deterministic_units",
        answer: `${val} ${from} = ${rounded} ${to}.`,
        confidence: 1,
      };
    }
  }

  // 5. Dataset Registry & Knowledge Domain Summary + SQLite Status Queries
  if (
    /\b(summarize|summary|list|show|what|which|tell\s+me)\b.*\b(acquired\s+(?:open[- ]source\s+)?datasets?|open[- ]source\s+datasets?|ingested\s+datasets?|knowledge\s+domains?|ingested\s+domains?)\b/i.test(
      lower
    ) ||
    /\b(datasets?|knowledge\s+domains?)\b.*\b(summar\w*|ingested|acquired|have\s+we|we\s+have)\b/i.test(
      lower
    )
  ) {
    const summary = summarizeAcquiredDatasetsAndDomains();
    return {
      matched: true,
      methodUsed: "deterministic_db_query",
      answer: summary.formattedSummary,
      confidence: 1,
    };
  }

  if (
    /\b(how many|count|total)\b.*\b(datasets?|records?|models?|knowledge)\b|\b(storage|disk)\s+(usage|breakdown|used)\b/i.test(
      lower
    )
  ) {
    const datasets = listOpenDatasets({ includeDeleted: false, limit: 200 });
    const dbSnap = getDatabaseStatusSnapshot();
    const storage = getManagedStorageBreakdown();
    const totalRecs = datasets.reduce((a, d) => a + d.extractedRecords, 0);
    const localDiag = getLocalLlmDiagnostics();
    return {
      matched: true,
      methodUsed: "deterministic_db_query",
      answer:
        `AETHER Local Brain Status: ${datasets.length} unique ready open datasets (${totalRecs.toLocaleString()} indexed dataset records, ${dbSnap.tableCounts.knowledge_entries ?? 0} universal knowledge entries, ${(storage.totalManagedBytes / (1024 * 1024)).toFixed(2)} MB managed storage). Active local model: ${localDiag.activeModelName || "none"} (${localDiag.lifecycleState}).`,
      confidence: 1,
    };
  }

  return { matched: false };
}

function logGapIfUnanswered(query: string, subjectId: string): { logged: boolean; gapId?: string } {
  const existing = listKnowledgeGaps(120);
  const norm = query.trim().toLowerCase();
  const match = existing.find((g) => g.queryText.trim().toLowerCase() === norm);
  const now = Date.now();
  const gapId =
    match?.id ||
    `gap-${crypto.createHash("sha256").update(norm).digest("hex").slice(0, 12)}`;
  const ok = upsertKnowledgeGap({
    id: gapId,
    queryText: query.trim().slice(0, 500),
    subjectId,
    category: classifyDatasetCategory(query),
    frequency: (match?.frequency ?? 0) + 1,
    status: match?.status === "resolved" ? "open" : match?.status || "open",
    discoveredSourcesJson: match?.discoveredSourcesJson || "[]",
    resolvedDatasetId: match?.resolvedDatasetId || null,
    errorMessage: null,
    createdAt: match?.createdAt || now,
    updatedAt: now,
  });
  return { logged: ok, gapId: ok ? gapId : undefined };
}

export async function answerWithSelfAnsweringEngine(params: {
  query: string;
  allowLocalLlm?: boolean;
  allowCloudLlm?: boolean;
  strictOffline?: boolean;
  recordGapIfUnfound?: boolean;
}): Promise<SelfAnswerResult> {
  const startedAt = Date.now();
  const query = params.query.trim();
  const subject = classifyQuerySubject(query);
  const strictOffline = params.strictOffline !== false || isOfflinePolicyActive();

  if (!query) {
    return {
      answered: false,
      methodUsed: "not_found",
      answer: "Query cannot be empty.",
      confidence: 0,
      subjectId: subject.id,
      subjectName: subject.name,
      offlineCompliant: true,
      usedLocalLlm: false,
      usedCloudLlm: false,
      retrievedCount: 0,
      citations: [],
      contradictionNotes: [],
      gapLogged: false,
      latencyMs: Date.now() - startedAt,
    };
  }

  // Method B: Rule-Based / Deterministic Intelligence
  const ruleRes = tryDeterministicRuleIntelligence(query);
  if (ruleRes.matched && ruleRes.answer) {
    return {
      answered: true,
      methodUsed: ruleRes.methodUsed || "deterministic_math",
      answer: ruleRes.answer,
      confidence: ruleRes.confidence ?? 1,
      subjectId: subject.id,
      subjectName: subject.name,
      offlineCompliant: true,
      usedLocalLlm: false,
      usedCloudLlm: false,
      retrievedCount: 0,
      citations: [],
      contradictionNotes: [],
      gapLogged: false,
      latencyMs: Date.now() - startedAt,
    };
  }

  // Method A: Multi-Source FTS5 + Vector Knowledge Retrieval & Verification
  const qTokens = tokenizeQuery(query);
  const qVec = computeOfflineVector(query);
  const rawFtsHits = qTokens.length > 0 ? searchDatasetRecordsFts(qTokens, 20) : [];
  const universalHits = searchUniversalKnowledge(query, 6);

  const scoredCitations: SelfAnswerCitation[] = [];
  const seenKeys = new Set<string>();
  const now = Date.now();

  for (const r of rawFtsHits) {
    if (r.qualityScore < 0.35) continue; // Skip quarantined / low-quality records
    const cleanSnippet = stripLicenseMetadataFromContent(r.outputText || r.contentText);
    const cleanContent = stripLicenseMetadataFromContent(r.contentText);
    if (
      isRefusalOrLowQualityBoilerplate(cleanSnippet, Boolean(r.outputText)) ||
      isRefusalOrLowQualityBoilerplate(cleanContent, false)
    ) {
      continue;
    }
    if (
      r.category === "instruction" &&
      /^\s*i want you to act as\b/i.test(cleanSnippet) &&
      !/act as|prompt|roleplay/i.test(query)
    ) {
      continue;
    }
    const dedupeKey = `${r.contentHash}::${cleanSnippet.slice(0, 140).toLowerCase()}`;
    if (seenKeys.has(r.id) || seenKeys.has(dedupeKey)) continue;

    let recVec: number[] = [];
    try {
      recVec = JSON.parse(r.vectorJson) as number[];
    } catch {
      recVec = [];
    }
    const vecSim = cosineSim(qVec, recVec);
    const hay = `${r.title} ${r.instruction} ${cleanSnippet}`.toLowerCase();
    const matchedTokens = qTokens.filter((t) => hay.includes(t)).length;
    if (qTokens.length >= 3 && matchedTokens < 2) continue;
    const tokenCoverage = qTokens.length > 0 ? matchedTokens / qTokens.length : 0;
    const relevanceScore = Number(
      Math.min(1, tokenCoverage * 0.65 + vecSim * 0.35).toFixed(3)
    );
    const freshnessDays = Math.max(0, Math.round((now - r.createdAt) / 86_400_000));
    if (relevanceScore < 0.28 && matchedTokens === 0) continue;

    seenKeys.add(r.id);
    seenKeys.add(dedupeKey);

    scoredCitations.push({
      recordId: r.id,
      title: r.title,
      sourceTitle: r.datasetTitle,
      sourceUrl: r.datasetUrl,
      license: r.datasetLicense,
      qualityScore: r.qualityScore,
      relevanceScore,
      freshnessDays,
      snippet: cleanSnippet.slice(0, 600),
      metadata: {
        datasetName: r.datasetTitle,
        datasetSource: r.datasetSource || "open_source",
        version: r.datasetVersion || "1.0",
        license: r.datasetLicense || "unknown",
        attribution: r.datasetAttribution || r.datasetUrl || r.datasetTitle,
        domain: r.category || "general_knowledge",
        recordId: r.id,
        sourceUrl: r.datasetUrl || "",
      },
    });
  }

  for (const uh of universalHits) {
    const cleanSnippet = stripLicenseMetadataFromContent(uh.matchedChunk?.content || uh.entry.content);
    if (isRefusalOrLowQualityBoilerplate(cleanSnippet)) continue;
    const dedupeKey = `${uh.entry.contentHash}::${cleanSnippet.slice(0, 140).toLowerCase()}`;
    if (seenKeys.has(uh.entry.id) || seenKeys.has(dedupeKey)) continue;

    const matchedTokens = qTokens.filter((t) =>
      `${uh.entry.title} ${cleanSnippet}`.toLowerCase().includes(t)
    ).length;
    const cov = qTokens.length > 0 ? matchedTokens / qTokens.length : 0;
    const rel = Number(Math.min(1, cov * 0.7 + Math.min(0.3, uh.score / 20)).toFixed(3));
    if (rel < 0.25 && matchedTokens === 0) continue;

    seenKeys.add(uh.entry.id);
    seenKeys.add(dedupeKey);

    scoredCitations.push({
      recordId: uh.entry.id,
      title: uh.entry.title,
      sourceTitle: `Universal Brain (${uh.entry.domain})`,
      sourceUrl: uh.entry.sourceUrl || "local://universal-knowledge",
      license: uh.entry.verified ? "Verified Knowledge Entry" : "Unverified Local Entry",
      qualityScore: uh.entry.verified ? 0.92 : 0.75,
      relevanceScore: rel,
      freshnessDays: Math.max(0, Math.round((now - uh.entry.updatedAt) / 86_400_000)),
      snippet: cleanSnippet.slice(0, 600),
      metadata: {
        datasetName: uh.entry.title,
        datasetSource: "universal_knowledge",
        version: String(uh.entry.version),
        license: uh.entry.verified ? "Verified Knowledge Entry" : "Unverified Local Entry",
        attribution: uh.entry.citation,
        domain: uh.entry.domain,
        recordId: uh.entry.id,
        sourceUrl: uh.entry.sourceUrl || "",
      },
    });
  }

  scoredCitations.sort(
    (a, b) =>
      b.relevanceScore * 0.75 + b.qualityScore * 0.25 -
      (a.relevanceScore * 0.75 + a.qualityScore * 0.25)
  );
  const topCitations = scoredCitations.slice(0, 5);

  // Contradiction check across top citations when numeric claims or answers diverge
  const contradictionNotes: string[] = [];
  if (topCitations.length >= 2) {
    const nums0 = new Set((topCitations[0].snippet.match(/\b\d{2,6}\b/g) || []).slice(0, 4));
    const nums1 = new Set((topCitations[1].snippet.match(/\b\d{2,6}\b/g) || []).slice(0, 4));
    if (
      topCitations[0].relevanceScore >= 0.45 &&
      topCitations[1].relevanceScore >= 0.45 &&
      nums0.size > 0 &&
      nums1.size > 0
    ) {
      const overlap = [...nums0].filter((n) => nums1.has(n));
      if (overlap.length === 0 && topCitations[0].sourceTitle !== topCitations[1].sourceTitle) {
        contradictionNotes.push(
          `Potential numeric discrepancy between '${topCitations[0].sourceTitle}' and '${topCitations[1].sourceTitle}'.`
        );
      }
    }
  }

  const best = topCitations[0];
  const strongMatch = Boolean(best && best.relevanceScore >= 0.58 && qTokens.length >= 1);

  const formatSeparatedAttributionBlock = (cit: SelfAnswerCitation): string => {
    const m = cit.metadata;
    return [
      "",
      "---",
      `**Metadata & Attribution:** Dataset: ${m?.datasetName || cit.sourceTitle} | Source: ${m?.datasetSource || "local"} | Version: ${m?.version || "1.0"} | Domain: ${m?.domain || subject.name} | License: ${m?.license || cit.license} | Record ID: ${m?.recordId || cit.recordId} | Confidence: ${Math.round(cit.relevanceScore * 100)}%`,
    ].join("\n");
  };

  // Exact/near structured QA match without LLM (content strictly separated from license/attribution)
  if (strongMatch && best.relevanceScore >= 0.72) {
    const medicalNote =
      subject.id === "medicine_health"
        ? "\n\nNote: Educational health reference only—not a substitute for professional medical diagnosis."
        : "";
    return {
      answered: true,
      methodUsed: "deterministic_exact_qa",
      answer: `${best.snippet}${medicalNote}${formatSeparatedAttributionBlock(best)}`,
      confidence: best.relevanceScore,
      subjectId: subject.id,
      subjectName: subject.name,
      offlineCompliant: true,
      usedLocalLlm: false,
      usedCloudLlm: false,
      retrievedCount: scoredCitations.length,
      citations: topCitations,
      contradictionNotes,
      gapLogged: false,
      latencyMs: Date.now() - startedAt,
    };
  }

  // Method C: Local Model Intelligence (strictly offline, grounded on retrieved passages)
  const localEndpoint = getManagedLocalLlmEndpoint();
  const localDiag = getLocalLlmDiagnostics();
  if (
    params.allowLocalLlm !== false &&
    localEndpoint.operational &&
    localEndpoint.modelId &&
    topCitations.length > 0 &&
    best.relevanceScore >= 0.38
  ) {
    try {
      const contextText = topCitations
        .slice(0, 3)
        .map(
          (c, i) =>
            `[${i + 1}] Dataset: ${c.metadata?.datasetName || c.sourceTitle} (Domain: ${c.metadata?.domain || subject.name}, Record ID: ${c.recordId}): ${c.snippet.replace(/\s+/g, " ").trim()}`
        )
        .join("\n");
      let llmReply = "";
      await executeRoutedChat({
        provider: "llama_cpp",
        model: localEndpoint.modelId || localDiag.activeModelId || "qwen2.5-0.5b-instruct-q4_k_m",
        systemInstruction:
          "You are AETHER's offline grounded answering engine. Answer concisely using ONLY the provided verified open-source context. Never fabricate datasets or mix license notices into facts. If the context does not contain the answer, say 'Insufficient verified context' without guessing.",
        messages: [
          {
            role: "user",
            content: `Verified Local Context:\n${contextText}\n\nQuestion: ${query}\nConcise grounded answer:`,
          },
        ],
        autoDeepThinking: false,
        preference: { mode: "locked", operatingMode: "offline", provider: "llama_cpp" },
        forceOffline: true,
        onChunk: (chunk) => {
          llmReply += chunk;
        },
      });
      const cleanReply = llmReply.trim();
      if (cleanReply.length >= 12 && !/insufficient verified context/i.test(cleanReply)) {
        return {
          answered: true,
          methodUsed: "local_llm_rag",
          answer: `${cleanReply}\n\n---\n**Model & Grounding:** Local Offline LLM (${localEndpoint.modelId}) grounded on ${topCitations.length} verified records.`,
          confidence: Number(Math.min(0.95, Math.max(0.55, best.relevanceScore + 0.12)).toFixed(2)),
          subjectId: subject.id,
          subjectName: subject.name,
          offlineCompliant: true,
          usedLocalLlm: true,
          usedCloudLlm: false,
          retrievedCount: scoredCitations.length,
          citations: topCitations,
          contradictionNotes,
          gapLogged: false,
          latencyMs: Date.now() - startedAt,
        };
      }
    } catch {
      // Fall through cleanly to retrieval synthesis or not_found
    }
  }

  // Method A synthesis when retrieved passages strongly cover the query (>= 0.54 relevance)
  if (best && best.relevanceScore >= 0.54) {
    const medicalNote =
      subject.id === "medicine_health"
        ? "\n\nNote: Educational health reference only."
        : "";
    return {
      answered: true,
      methodUsed: "knowledge_retrieval",
      answer: `${best.snippet}${medicalNote}${formatSeparatedAttributionBlock(best)}`,
      confidence: best.relevanceScore,
      subjectId: subject.id,
      subjectName: subject.name,
      offlineCompliant: true,
      usedLocalLlm: false,
      usedCloudLlm: false,
      retrievedCount: scoredCitations.length,
      citations: topCitations,
      contradictionNotes,
      gapLogged: false,
      latencyMs: Date.now() - startedAt,
    };
  }

  // Method D: Optional Cloud Intelligence (only when strictOffline is false AND allowCloudLlm is true)
  if (!strictOffline && params.allowCloudLlm === true && topCitations.length > 0) {
    try {
      let cloudReply = "";
      await executeRoutedChat({
        provider: "gemini",
        model: "gemini-4-hydrogen",
        systemInstruction:
          "Answer using the provided retrieved context. State clearly if the context does not confirm the answer.",
        messages: [
          {
            role: "user",
            content: `Context:\n${topCitations.map((c) => c.snippet).join("\n")}\n\nQuestion: ${query}`,
          },
        ],
        autoDeepThinking: false,
        preference: { mode: "locked", operatingMode: "online", provider: "gemini" },
        forceOffline: false,
        onChunk: (chunk) => {
          cloudReply += chunk;
        },
      });
      if (cloudReply.trim().length >= 12) {
        return {
          answered: true,
          methodUsed: "cloud_llm_rag",
          answer: cloudReply.trim(),
          confidence: 0.72,
          subjectId: subject.id,
          subjectName: subject.name,
          offlineCompliant: false,
          usedLocalLlm: false,
          usedCloudLlm: true,
          retrievedCount: scoredCitations.length,
          citations: topCitations,
          contradictionNotes,
          gapLogged: false,
          latencyMs: Date.now() - startedAt,
        };
      }
    } catch {
      // Fall through to honest not_found
    }
  }

  // Explicit Honest "Not Found" + Log Knowledge Gap
  const gapRes =
    params.recordGapIfUnfound !== false
      ? logGapIfUnanswered(query, subject.id)
      : { logged: false, gapId: undefined };

  return {
    answered: false,
    methodUsed: "not_found",
    answer: `No verified answer found in AETHER's local knowledge base for "${query}" (${subject.name}).${gapRes.logged ? " Logged as an open knowledge gap for autonomous research." : ""}`,
    confidence: 0,
    subjectId: subject.id,
    subjectName: subject.name,
    offlineCompliant: true,
    usedLocalLlm: false,
    usedCloudLlm: false,
    retrievedCount: scoredCitations.length,
    citations: topCitations,
    contradictionNotes,
    gapLogged: gapRes.logged,
    gapId: gapRes.gapId,
    latencyMs: Date.now() - startedAt,
  };
}
