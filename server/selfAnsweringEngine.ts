import crypto from "node:crypto";
import { classifyDatasetCategory } from "./acquisitionDiscovery.ts";
import {
  type EnrichedDatasetRecord,
  getDatabaseStatusSnapshot,
  getDatasetRecordNeighbors,
  listKnowledgeGaps,
  listOpenDatasets,
  searchDatasetRecordsFts,
  searchDatasetRecordsSemanticCandidates,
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
import {
  computeMultilingualEmbedding,
  cosineSimilarity,
  type DetectedTextLanguage,
  detectTextLanguageDetailed,
  expandMultilingualQuery,
} from "./semanticEmbeddings.ts";
import { classifyQuerySubject } from "./subjectCatalog.ts";
import {
  type SeparatedKnowledgeMetadata,
  searchUniversalKnowledge,
} from "./universalLearning.ts";
import {
  extractAnswerFromContexts,
  parseContextBlocksForExtraction,
  summarizeWithTextRank,
  type ExtractiveContextSource,
} from "./extractiveNlgEngine.ts";
import { queryKnowledgeGraphContext } from "./knowledgeGraph.ts";
import {
  analyzeDeepNlu,
  detectCrossSourceContradictions,
  fuseRankedListsWithRRF,
  rerankWithMMR,
  runDeepReasoningPipeline,
  trySolveDeductiveLogic,
  trySolveInductivePattern,
} from "./deepReasoningEngine.ts";
import {
  analyzeLongDocumentHierarchical,
  tryCodingAndCsEngine,
  tryDataAndDocumentEngine,
  tryMathAndScienceEngine,
} from "./specializedEngines.ts";

export type SelfAnswerMethod =
  | "deterministic_math"
  | "deterministic_units"
  | "deterministic_db_query"
  | "deterministic_exact_qa"
  | "knowledge_retrieval"
  | "local_llm_rag"
  | "cloud_llm_rag"
  | "not_found";

export type SelfAnswerQueryType =
  | "calculation"
  | "inventory"
  | "comparison"
  | "multi_step"
  | "definition"
  | "follow_up"
  | "factual";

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
  neighborContext?: string;
  sectionHeading?: string;
  parentTitle?: string;
  retrievalChannel?: "fts5" | "semantic_vector" | "hybrid" | "universal_kb";
  metadata?: SeparatedKnowledgeMetadata;
}

export interface SelfAnswerResult {
  answered: boolean;
  methodUsed: SelfAnswerMethod;
  queryType?: SelfAnswerQueryType;
  responseLanguage?: DetectedTextLanguage;
  resolvedQuery?: string;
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
  "please", "give", "can", "you", "does", "did", "do", "into", "between", "vs",
  "versus", "compare", "difference", "differences", "meaning", "write", "make",
  "show", "find", "solve", "calculate", "compute", "evaluate", "more", "detail",
  "details", "example", "examples", "also", "then", "it", "this", "that", "they",
  "topic", "topics", "subject", "provide", "provides", "using", "used", "use",
  "work", "works", "working", "simple", "short", "brief", "briefly",
  // Hindi / Hinglish common question words
  "kya", "hai", "hain", "hota", "hoti", "hote", "kaise", "kyu", "kyon", "kyunki",
  "kaun", "kahan", "kab", "batao", "bataiye", "bata", "samjhao", "samjhaiye", "samjha",
  "sikhao", "karo", "karen", "karein", "karna", "dena", "aur", "mein", "me", "par",
  "liye", "ka", "ki", "ke", "ko", "se", "is", "ye", "wo", "isko", "iska", "iske",
  "uska", "usko", "beech", "antar", "fark", "matlab", "udaharana", "udaharan",
  "hindi", "hinglish", "english", "marathi", "roman", "tarika", "step",
  "क्या", "है", "हैं", "होता", "होती", "कैसे", "क्यों", "कौन", "कहाँ", "कब",
  "बताओ", "बताइए", "समझाओ", "समझाइए", "और", "में", "पर", "लिए", "का", "की", "के", "को", "से",
  "अंतर", "मतलब", "उदाहरण", "हिंदी", "बीच", "करो", "विषय",
]);

function tokenizeQuery(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_+-]/gu, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !QUERY_STOP_WORDS.has(t))
    .slice(0, 14);
}

function detectTargetResponseLanguage(
  query: string,
  history?: Array<{ role: "user" | "assistant"; content: string }>
): DetectedTextLanguage {
  const lower = query.toLowerCase();
  if (/\b(?:in\s+hindi|hindi\s+mein|hindi\s+me|हिंदी\s+में)\b/i.test(query)) return "hi";
  if (/\b(?:in\s+hinglish|hinglish\s+mein|roman\s+hinglish|roman\s+hindi)\b/i.test(query)) {
    return "hinglish";
  }
  if (/\b(?:in\s+english|english\s+mein|english\s+me|अंग्रेजी\s+में)\b/i.test(query)) return "en";

  const detected = detectTextLanguageDetailed(query);
  if (detected !== "en") return detected;

  // If short follow-up ("explain more", "why?"), inherit recent user language if non-English
  if (query.trim().split(/\s+/).length <= 4 && history && history.length > 0) {
    const prevUser = [...history].reverse().find((h) => h.role === "user");
    if (prevUser) {
      const prevLang = detectTextLanguageDetailed(prevUser.content);
      if (prevLang === "hi" || prevLang === "hinglish" || prevLang === "mr") {
        return prevLang;
      }
    }
  }
  return "en";
}

function isLikelyFollowUpQuestion(query: string): boolean {
  const trimmed = query.trim();
  const words = trimmed.split(/\s+/);
  if (
    /\b(explain more|tell me more|more detail|more about|give example|how does it work|why does it|what about|compare it|compare that|is topic|ye topic|this topic|aur explain|explain karo|samjha do|bata do|aur batao|aur samjhao|aur detail|iska example|iska udaharan|iske bare mein|hindi mein|hindi me|english mein|english me|hinglish mein|hinglish me|in hindi|in hinglish|in english|इस पर और|इस विषय|और बताओ|और समझाओ|इसका उदाहरण)\b/i.test(
      trimmed
    )
  ) {
    return true;
  }
  if (
    words.length <= 10 &&
    /\b(it|this|that|they|is|ye|wo|iska|uska|isko|usko|iske|topic|subject|yah|wah|यह|वह|इसका|इसके)\b/i.test(
      trimmed
    )
  ) {
    return true;
  }
  return false;
}

function resolveFollowUpQuery(
  query: string,
  history?: Array<{ role: "user" | "assistant"; content: string }>
): { effectiveQuery: string; isFollowUp: boolean; topicContext: string } {
  if (!history || history.length === 0 || !isLikelyFollowUpQuestion(query)) {
    return { effectiveQuery: query, isFollowUp: false, topicContext: "" };
  }

  // Gather substantive context tokens from the last 2 user turns (or assistant heading)
  const priorTopics: string[] = [];
  const reversed = [...history].reverse();
  for (const turn of reversed) {
    if (turn.role !== "user") continue;
    const stripped = turn.content.replace(/\*\*Metadata & Attribution:\*\*[\s\S]*/i, "").trim();
    const toks = tokenizeQuery(stripped);
    if (toks.length >= 1) {
      priorTopics.push(...toks.slice(0, 6));
      if (priorTopics.length >= 6) break;
    }
  }

  if (priorTopics.length === 0) {
    return { effectiveQuery: query, isFollowUp: false, topicContext: "" };
  }

  const uniqueTopicTokens = [...new Set(priorTopics)].slice(0, 6);
  const topicContext = uniqueTopicTokens.join(" ");
  const currentTokens = tokenizeQuery(query);
  // Combine prior topic keywords + any substantive follow-up entity tokens (excluding noisy wrapper text)
  const combined = [...new Set([...uniqueTopicTokens, ...currentTokens])].join(" ");
  return {
    effectiveQuery: combined || topicContext || query,
    isFollowUp: true,
    topicContext,
  };
}

function parseComparisonEntities(query: string): { isComparison: boolean; entityA: string; entityB: string } {
  const clean = query.replace(/[?？.]+$/g, "").trim();
  const patterns: RegExp[] = [
    /(?:compare|comparison\s+between|difference\s+between|distinguish\s+between|contrast)\s+(.+?)\s+(?:and|vs\.?|versus|with|aur|or)\s+(.+)/i,
    /^(.+?)\s+(?:vs\.?|versus)\s+(.+)$/i,
    /^(.+?)\s+(?:aur|or|and)\s+(.+?)\s+(?:mein|me|के बीच|में)\s+(?:kya\s+)?(?:antar|fark|difference|अंतर|फर्क)/i,
    /^(.+?)\s+(?:तथा|और)\s+(.+?)\s+के बीच अंतर/i,
  ];
  for (const re of patterns) {
    const m = clean.match(re);
    if (m && m[1] && m[2]) {
      const a = m[1].replace(/^(?:what is the|the)\s+/i, "").trim();
      const b = m[2].replace(/\s+(?:in detail|mein|me|kya hai|explain)$/i, "").trim();
      if (a.length >= 2 && b.length >= 2) {
        return { isComparison: true, entityA: a, entityB: b };
      }
    }
  }
  return { isComparison: false, entityA: "", entityB: "" };
}

function splitMultiStepSubQuestions(query: string): string[] {
  const clean = query.trim();
  // Numbered list: 1. ... 2. ...
  const numbered = clean.split(/(?:^|\s)[1-3][.)]\s+/).map((s) => s.trim()).filter((s) => s.length >= 6);
  if (numbered.length >= 2) return numbered.slice(0, 3);

  // Semicolon or explicit multi-part separators
  if (clean.includes(";")) {
    const parts = clean.split(";").map((s) => s.trim()).filter((s) => s.length >= 6);
    if (parts.length >= 2) return parts.slice(0, 3);
  }

  // "Explain X, and how does Y work?" / "Explain X aur Y kaise kaam karta hai?"
  const clauseMatch = clean.match(/^(.{12,}?)(?:,\s*|\s+)(?:and\s+how|and\s+what|and\s+why|and\s+explain|then\s+|aur\s+batao|aur\s+kaise|aur\s+kya|तथा\s+|और\s+कैसे)(.{8,})$/i);
  if (clauseMatch && clauseMatch[1] && clauseMatch[2]) {
    return [clauseMatch[1].trim(), clauseMatch[2].trim()];
  }
  return [];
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
  const respLang = detectTargetResponseLanguage(q);

  // 1. Standalone Percentage expression (only when no extra math operators trail): "what is 15% of 240", "240 ka 15%"
  const strippedForStandalonePct = lower
    .replace(/^(?:what is|calculate|compute|evaluate|solve|kitna hota hai)\s+/i, "")
    .replace(/[?？=।]+$/g, "")
    .trim();
  const hasTrailingOpsAfterPct =
    /(\d+(?:\.\d+)?)\s*(?:%|percent|pratishat)\s+(?:of|ka)\s+(\d+(?:\.\d+)?)\s*[+\-*/^]|(\+|\-|\*|\/|\^|sqrt|sin|cos|tan|log)\b/i.test(
      strippedForStandalonePct
    );
  const pctMatch = !hasTrailingOpsAfterPct
    ? strippedForStandalonePct.match(/^(\d+(?:\.\d+)?)\s*(?:%|percent|pratishat)\s+(?:of|ka)\s+(\d+(?:\.\d+)?)$/) ||
      strippedForStandalonePct.match(/^(\d+(?:\.\d+)?)\s+ka\s+(\d+(?:\.\d+)?)\s*(?:%|percent|pratishat)$/)
    : null;
  if (pctMatch) {
    const isKaOrder = /\bka\b.*\d+\s*(?:%|percent|pratishat)/.test(strippedForStandalonePct);
    const pct = Number(isKaOrder ? pctMatch[2] : pctMatch[1]);
    const base = Number(isKaOrder ? pctMatch[1] : pctMatch[2]);
    const val = Number(((pct / 100) * base).toFixed(6));
    const ans =
      respLang === "hi"
        ? `${base} का ${pct}% = ${val} होता है।`
        : respLang === "hinglish"
        ? `${base} ka ${pct}% = ${val} hota hai.`
        : `${pct}% of ${base} = ${val}.`;
    return {
      matched: true,
      methodUsed: "deterministic_math",
      answer: ans,
      confidence: 1,
    };
  }

  // 2. Prime check / factorial
  const primeMatch = lower.match(/\bis\s+(\d{1,9})\s+(?:a\s+)?prime\b|\b(\d{1,9})\s+prime\s+(?:hai|number)/);
  if (primeMatch) {
    const n = Number(primeMatch[1] ?? primeMatch[2]);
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

  // 3. Direct arithmetic / scientific expression (inline-expand percentages & normalize Unicode ops before evaluating)
  const rawMathCandidate = q
    .replace(/^(?:what is|calculate|compute|evaluate|solve|kitna hota hai|hisaab karo|गणना करें)\s+/i, "")
    .replace(/\s+(?:kitna hota hai|kya hoga)$/i, "")
    .replace(/[?？=।]+$/g, "")
    .replace(/(\d+(?:\.\d+)?)\s*(?:%|percent|pratishat)\s+(?:of|ka)\s+(\d+(?:\.\d+)?)/gi, "(($1/100)*$2)")
    .trim();
  const mathCandidate = rawMathCandidate
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/[−–—]/g, "-");
  if (/\d/.test(mathCandidate) && /[+\-*/^%]|sqrt|sin|cos|tan|log/.test(mathCandidate)) {
    const val = evaluateSafeMathExpression(mathCandidate);
    if (val !== null) {
      return {
        matched: true,
        methodUsed: "deterministic_math",
        answer: `${rawMathCandidate} = ${val}.`,
        confidence: 1,
      };
    }
  }

  // 4. Deterministic Unit Conversions
  const unitMatch = lower.match(
    /(?:convert\s+)?(-?\d+(?:\.\d+)?)\s*(km|kilometers?|mi|miles?|m|meters?|cm|centimeters?|ft|feet|kg|kilograms?|lb|lbs|pounds?|g|grams?|c|celsius|f|fahrenheit|k|kelvin|gb|mb|kb|tb|gib|mib|hr|hrs|hours?|min|minutes?|s|sec|seconds?|kph|mph|l|liters?|ml)\s+(?:to|into|in|mein|me)\s+(km|kilometers?|mi|miles?|m|meters?|cm|centimeters?|ft|feet|kg|kilograms?|lb|lbs|pounds?|g|grams?|c|celsius|f|fahrenheit|k|kelvin|gb|mb|kb|tb|gib|mib|hr|hrs|hours?|min|minutes?|s|sec|seconds?|kph|mph|l|liters?|ml)\b/i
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

function retrieveRankedCitationsForQuery(
  rawSubQuery: string,
  originalFullQuery: string
): SelfAnswerCitation[] {
  const expansion = expandMultilingualQuery(rawSubQuery);
  const coreTokens = tokenizeQuery(rawSubQuery);
  const expandedTokens = expansion.expandedTokens.filter((t) => !QUERY_STOP_WORDS.has(t)).slice(0, 18);
  const qVec = computeMultilingualEmbedding(rawSubQuery);

  const ftsHits: Array<{ record: EnrichedDatasetRecord; channel: "fts5" }> =
    expandedTokens.length > 0
      ? searchDatasetRecordsFts(expandedTokens, 36).map((record) => ({ record, channel: "fts5" }))
      : [];

  // Run semantic vector search whenever FTS returns sparse results or query has non-ASCII / Hinglish cues
  const queryLang = detectTextLanguageDetailed(rawSubQuery);
  const runSemanticScan = ftsHits.length < 8 || queryLang !== "en";
  const semanticHits = runSemanticScan
    ? searchDatasetRecordsSemanticCandidates(qVec, { limit: 36, minScore: 0.18 })
    : [];

  const universalHits = searchUniversalKnowledge(rawSubQuery, 8);
  const kgCtx = queryKnowledgeGraphContext({ query: rawSubQuery, maxHops: 2, limit: 8 });
  const kgNodeLabels = new Set(kgCtx.matchedNodes.map((m) => m.node.label.toLowerCase()));

  // Reciprocal Rank Fusion (Cormack & Clarke 2009, k = 60) over FTS5 and Semantic channels
  const rrfFused = fuseRankedListsWithRRF(
    [
      { name: "fts5", weight: 1.15, items: ftsHits.map((h) => h.record) },
      { name: "semantic_vector", weight: 1.0, items: semanticHits },
    ],
    (r) => r.id,
    60
  );
  const rrfRankBoostById = new Map<string, number>();
  const maxRrf = rrfFused[0]?.rrfScore || 0;
  if (maxRrf > 0) {
    for (const entry of rrfFused) {
      rrfRankBoostById.set(entry.item.id, (entry.rrfScore / maxRrf) * 0.05);
    }
  }

  const mergedById = new Map<
    string,
    {
      rec: EnrichedDatasetRecord;
      vecSim: number;
      ftsHit: boolean;
      semHit: boolean;
    }
  >();

  for (const h of ftsHits) {
    let recVec: number[] = [];
    try {
      recVec = JSON.parse(h.record.vectorJson) as number[];
    } catch {
      recVec = [];
    }
    const vecSim = cosineSimilarity(qVec, recVec);
    mergedById.set(h.record.id, {
      rec: h.record,
      vecSim,
      ftsHit: true,
      semHit: false,
    });
  }

  for (const sh of semanticHits) {
    const sim = typeof sh.semanticScore === "number" ? sh.semanticScore : 0.25;
    const existing = mergedById.get(sh.id);
    if (existing) {
      existing.semHit = true;
      existing.vecSim = Math.max(existing.vecSim, sim);
    } else {
      mergedById.set(sh.id, {
        rec: sh,
        vecSim: sim,
        ftsHit: false,
        semHit: true,
      });
    }
  }

  const scoredCitations: SelfAnswerCitation[] = [];
  const seenDedupKeys = new Set<string>();
  const now = Date.now();

  // Identify rare/specific tokens:
  // 1) strictIdTokens: alphanumeric/hyphenated codes (Xylon-99812, delta-994-omega, Zorgon-Prime-9) & future years (>= 2027)
  // 2) midSentenceProperNouns: specific unknown capitalized proper nouns (Zephyrus, Chronodraco, Eldoria, Bitcoin)
  const rawTokensPreserveCase = rawSubQuery
    .replace(/[^\p{L}\p{N}_+-]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);

  const strictIdTokens = rawTokensPreserveCase
    .filter(
      (t) =>
        (/[a-zA-Z]/.test(t) && /\d/.test(t)) ||
        /^\d{4}-\d{2}-\d{2}$/.test(t) ||
        /^20(2[7-9]|[3-9]\d)$|^3\d{3}$/.test(t)
    )
    .map((t) => t.toLowerCase());

  const COMMON_CAPITAL_WORDS = new Set([
    "python", "pytorch", "transformer", "transformers", "english", "hindi", "hinglish",
    "marathi", "euclid", "elements", "newton", "biology", "chemistry", "physics",
    "mathematics", "science", "computer", "electronics", "robotics", "economics",
    "astronomy", "medicine", "january", "february", "march", "april", "may", "june",
    "july", "august", "september", "october", "november", "december", "huggingface",
    "squad", "sciq", "wikipedia", "common", "crawl", "arxiv", "stanford", "linux",
  ]);
  const hasAlternativeClause = /\s+\bor\b\s+/i.test(rawSubQuery);
  const midSentenceProperNouns = !hasAlternativeClause
    ? rawTokensPreserveCase
        .slice(1)
        .filter((t) => {
          const base = t.replace(/(?:'s|s')$/i, "");
          return (
            base.length >= 6 &&
            /^[A-Z][a-zA-Z0-9-]{5,}$/.test(base) &&
            !COMMON_CAPITAL_WORDS.has(base.toLowerCase()) &&
            !QUERY_STOP_WORDS.has(base.toLowerCase())
          );
        })
        .map((t) => t.replace(/(?:'s|s')$/i, "").toLowerCase())
    : [];

  const distinctiveCoreTokens = coreTokens.filter(
    (t) => /\d/.test(t) || /-/.test(t) || t.length >= 6
  );

  for (const { rec: r, vecSim, ftsHit, semHit } of mergedById.values()) {
    if (r.qualityScore < 0.35) continue;
    const rawOutClean = stripLicenseMetadataFromContent(r.outputText || "");
    const cleanContent = stripLicenseMetadataFromContent(r.contentText);
    let cleanSnippet = rawOutClean || cleanContent;

    // For short extracted QA spans (SQuAD/SciQ), enrich snippet with the actual Context paragraph so answers are complete & factual
    if (rawOutClean && rawOutClean.length < 75 && cleanContent) {
      const ctxMatch = cleanContent.match(/Context:\s*([\s\S]+?)(?:\n*Answer\/Output:|$)/i);
      if (ctxMatch && ctxMatch[1] && ctxMatch[1].trim().length >= 25) {
        const ctxBody = ctxMatch[1].trim().slice(0, 620);
        if (ctxBody.toLowerCase().includes(rawOutClean.toLowerCase().slice(0, 24))) {
          cleanSnippet = ctxBody;
        } else {
          cleanSnippet = `${rawOutClean} — ${ctxBody}`;
        }
      }
    }

    if (
      isRefusalOrLowQualityBoilerplate(cleanSnippet, Boolean(r.outputText)) ||
      isRefusalOrLowQualityBoilerplate(cleanContent, false)
    ) {
      continue;
    }
    if (
      r.category === "instruction" &&
      /^\s*i want you to act as\b/i.test(cleanSnippet) &&
      !/act as|prompt|roleplay/i.test(originalFullQuery)
    ) {
      continue;
    }
    // Never let creative fiction stories hijack factual/technical QA unless user asked for a story
    if (
      (/\btinystories\b/i.test(r.datasetTitle) || /^\s*(?:story:|once upon a time\b)/i.test(cleanSnippet)) &&
      !/\b(story|kahani|tale|fiction|bedtime)\b/i.test(originalFullQuery)
    ) {
      continue;
    }

    const dedupeKey = `${r.contentHash}::${cleanSnippet.slice(0, 140).toLowerCase()}`;
    if (seenDedupKeys.has(r.id) || seenDedupKeys.has(dedupeKey)) continue;

    const hay = `${r.title} ${r.instruction} ${cleanSnippet} ${cleanContent}`.toLowerCase();
    const matchedCore = coreTokens.filter((t) => hay.includes(t)).length;
    const matchedExpanded = expandedTokens.filter((t) => hay.includes(t)).length;
    const matchedDistinctive = distinctiveCoreTokens.filter((t) => hay.includes(t)).length;

    // Anti-hallucination Guardrail A: any explicit alphanumeric/hyphen code or future year MUST exist in evidence
    if (strictIdTokens.length > 0 && !strictIdTokens.every((tok) => hay.includes(tok))) {
      continue;
    }
    // Anti-hallucination Guardrail B: mid-sentence proper noun entities without alternatives must appear in evidence
    if (midSentenceProperNouns.length > 0 && midSentenceProperNouns.every((pn) => !hay.includes(pn))) {
      continue;
    }
    // Anti-hallucination Guardrail C: if specific distinctive terms exist (>=2), require at least half to match for English queries
    if (
      distinctiveCoreTokens.length >= 2 &&
      matchedDistinctive < Math.ceil(distinctiveCoreTokens.length * 0.4) &&
      queryLang === "en"
    ) {
      continue;
    }
    // Prevent same-script accidental match (e.g. Hindi query hitting unrelated Hindi passage with 0 core Hindi matches)
    if (queryLang !== "en" && r.language === queryLang && coreTokens.length >= 1 && matchedCore === 0) {
      continue;
    }
    if (coreTokens.length >= 3 && matchedCore < 2 && matchedExpanded < 2 && vecSim < 0.36) {
      continue;
    }

    const coreCov = coreTokens.length > 0 ? matchedCore / coreTokens.length : 0;
    const expCov = expandedTokens.length > 0 ? matchedExpanded / Math.min(expandedTokens.length, 6) : 0;
    const effectiveCov = Math.max(coreCov, Math.min(1, expCov) * 0.92);
    const ftsBonus = ftsHit ? 0.06 : 0;
    const kgMatchBonus =
      kgNodeLabels.size > 0 && [...kgNodeLabels].some((lbl) => hay.includes(lbl)) ? 0.03 : 0;
    const rrfBonus = rrfRankBoostById.get(r.id) ?? 0;
    const relevanceScore = Number(
      Math.min(1, effectiveCov * 0.58 + vecSim * 0.33 + ftsBonus + rrfBonus + kgMatchBonus).toFixed(3)
    );

    if (relevanceScore < 0.30 && matchedExpanded === 0) continue;

    seenDedupKeys.add(r.id);
    seenDedupKeys.add(dedupeKey);

    let metaObj: Record<string, unknown> = {};
    try {
      metaObj = JSON.parse(r.metadataJson || "{}") as Record<string, unknown>;
    } catch {
      metaObj = {};
    }

    // Retrieve previous/next chunk context if part of a structured multi-chunk document
    let neighborContext: string | undefined;
    if (typeof metaObj.parentDocumentId === "string") {
      const neighbors = getDatasetRecordNeighbors(r.datasetId, r.recordIndex);
      const parts: string[] = [];
      for (const nb of [neighbors.prev, neighbors.next]) {
        if (!nb) continue;
        try {
          const nbMeta = JSON.parse(nb.metadataJson || "{}") as { parentDocumentId?: string };
          if (nbMeta.parentDocumentId === metaObj.parentDocumentId) {
            const nbText = stripLicenseMetadataFromContent(nb.outputText || nb.contentText);
            if (nbText) parts.push(nbText.slice(0, 220));
          }
        } catch {
          // Ignore malformed neighbor metadata
        }
      }
      if (parts.length > 0) neighborContext = parts.join(" … ");
    }

    const freshnessDays = Math.max(0, Math.round((now - r.createdAt) / 86_400_000));
    scoredCitations.push({
      recordId: r.id,
      title: r.title,
      sourceTitle: r.datasetTitle,
      sourceUrl: r.datasetUrl,
      license: r.datasetLicense,
      qualityScore: r.qualityScore,
      relevanceScore,
      freshnessDays,
      snippet: cleanSnippet.slice(0, 900),
      neighborContext,
      sectionHeading: typeof metaObj.sectionHeading === "string" ? metaObj.sectionHeading : undefined,
      parentTitle: typeof metaObj.parentTitle === "string" ? metaObj.parentTitle : undefined,
      retrievalChannel: ftsHit && semHit ? "hybrid" : ftsHit ? "fts5" : "semantic_vector",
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
    if (seenDedupKeys.has(uh.entry.id) || seenDedupKeys.has(dedupeKey)) continue;

    const hay = `${uh.entry.title} ${cleanSnippet}`.toLowerCase();
    if (strictIdTokens.length > 0 && !strictIdTokens.every((tok) => hay.includes(tok))) {
      continue;
    }
    if (midSentenceProperNouns.length > 0 && midSentenceProperNouns.every((pn) => !hay.includes(pn))) {
      continue;
    }
    const matchedCore = coreTokens.filter((t) => hay.includes(t)).length;
    const matchedExpanded = expandedTokens.filter((t) => hay.includes(t)).length;
    const matchedDistinctive = distinctiveCoreTokens.filter((t) => hay.includes(t)).length;
    if (
      distinctiveCoreTokens.length >= 2 &&
      matchedDistinctive < Math.ceil(distinctiveCoreTokens.length * 0.4) &&
      queryLang === "en"
    ) {
      continue;
    }

    const cov =
      coreTokens.length > 0
        ? Math.max(matchedCore / coreTokens.length, (matchedExpanded / Math.min(expandedTokens.length, 6)) * 0.9)
        : 0;
    const rel = Number(Math.min(1, cov * 0.72 + Math.min(0.28, uh.score / 20)).toFixed(3));
    if (rel < 0.28 && matchedExpanded === 0) continue;

    seenDedupKeys.add(uh.entry.id);
    seenDedupKeys.add(dedupeKey);

    scoredCitations.push({
      recordId: uh.entry.id,
      title: uh.entry.title,
      sourceTitle: `Universal Brain (${uh.entry.domain})`,
      sourceUrl: uh.entry.sourceUrl || "local://universal-knowledge",
      license: uh.entry.verified ? "Verified Knowledge Entry" : "Unverified Local Entry",
      qualityScore: uh.entry.verified ? 0.92 : 0.75,
      relevanceScore: rel,
      freshnessDays: Math.max(0, Math.round((now - uh.entry.updatedAt) / 86_400_000)),
      snippet: cleanSnippet.slice(0, 900),
      retrievalChannel: "universal_kb",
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

  // Sort by relevance + quality, with a small diversity tie-breaker across distinct datasets
  scoredCitations.sort(
    (a, b) =>
      b.relevanceScore * 0.76 + b.qualityScore * 0.24 -
      (a.relevanceScore * 0.76 + a.qualityScore * 0.24)
  );
  return scoredCitations;
}

function selectDiverseCitations(citations: SelfAnswerCitation[], limit = 5): SelfAnswerCitation[] {
  const pool = rerankWithMMR(
    citations,
    (c) => c.relevanceScore * 0.78 + c.qualityScore * 0.22,
    (c) => `${c.title} ${c.snippet}`,
    Math.max(limit * 2, 10),
    0.72
  );
  const chosen: SelfAnswerCitation[] = [];
  const sourceCounts = new Map<string, number>();

  for (const c of pool) {
    if (chosen.length >= limit) break;
    const count = sourceCounts.get(c.sourceTitle) ?? 0;
    if (count < 2 || pool.length <= limit) {
      chosen.push(c);
      sourceCounts.set(c.sourceTitle, count + 1);
    }
  }
  for (const c of pool) {
    if (chosen.length >= limit) break;
    if (!chosen.includes(c)) chosen.push(c);
  }
  return chosen;
}

function extractConciseKeySentences(text: string, maxChars = 420, query?: string): string {
  const cleaned = text
    .replace(/^Instruction\/Question:\s*/i, "")
    .replace(/\n*Answer\/Output:\s*/i, " — ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length <= maxChars) return cleaned;

  const ranked = summarizeWithTextRank(cleaned, {
    query,
    maxSentences: 3,
    maxChars,
  });
  if (ranked.summary) return ranked.summary;

  const sentences = cleaned.split(/(?<=[.!?।])\s+/);
  let out = "";
  for (const s of sentences) {
    if (out.length + s.length + 1 <= maxChars) {
      out = out ? `${out} ${s}` : s;
    } else {
      break;
    }
  }
  return out || `${cleaned.slice(0, maxChars - 1)}…`;
}

function formatAttributionBlock(
  citations: SelfAnswerCitation[],
  subjectName: string
): string {
  const best = citations[0];
  const m = best.metadata;
  const sourceList = citations
    .slice(0, 4)
    .map(
      (c, i) =>
        `[${i + 1}] ${c.sourceTitle} — "${c.title}" (${c.license}, confidence ${Math.round(c.relevanceScore * 100)}%)${c.sourceUrl ? ` <${c.sourceUrl}>` : ""}`
    )
    .join("\n");

  return [
    "",
    "---",
    `**Metadata & Attribution:** Dataset: ${m?.datasetName || best.sourceTitle} | Source: ${m?.datasetSource || "local"} | Version: ${m?.version || "1.0"} | Domain: ${m?.domain || subjectName} | License: ${m?.license || best.license} | Record ID: ${m?.recordId || best.recordId} | Confidence: ${Math.round(best.relevanceScore * 100)}%`,
    `**Sources (${citations.length}):**`,
    sourceList,
  ].join("\n");
}

function localizeAnswerHeader(
  lang: DetectedTextLanguage,
  kind: "summary" | "sources_combined" | "comparison" | "multistep" | "followup" | "medical",
  extra?: string
): string {
  if (lang === "hi" || lang === "mr") {
    switch (kind) {
      case "summary":
        return `**स्थानीय ज्ञान आधार से उत्तर${extra ? ` (${extra})` : ""}:**`;
      case "sources_combined":
        return `**अन्य स्रोतों से अतिरिक्त तथ्य:**`;
      case "comparison":
        return `**तुलनात्मक विश्लेषण (${extra || "ऑफ़लाइन डेटासेट"}):**`;
      case "multistep":
        return `**चरणबद्ध समाधान / विश्लेषण:**`;
      case "followup":
        return `*(पिछले संदर्भ "${extra}" के आधार पर)*`;
      case "medical":
        return "नोट: यह केवल शैक्षिक स्वास्थ्य संदर्भ है — पेशेवर चिकित्सकीय सलाह का विकल्प नहीं है।";
    }
  }
  if (lang === "hinglish") {
    switch (kind) {
      case "summary":
        return `**Local Datasets ke basis par jawab${extra ? ` (${extra})` : ""}:**`;
      case "sources_combined":
        return `**Additional verified points (doosre sources se):**`;
      case "comparison":
        return `**Comparison (${extra || "Local Knowledge Base"}):**`;
      case "multistep":
        return `**Step-by-step Answer:**`;
      case "followup":
        return `*(Pichhle topic "${extra}" ko continue karte hue)*`;
      case "medical":
        return "Note: Yeh sirf educational health reference hai — doctor ki salah ka substitute nahi hai.";
    }
  }
  switch (kind) {
    case "summary":
      return "";
    case "sources_combined":
      return "**Additional Details Across Sources:**";
    case "comparison":
      return `**Comparison (${extra || "Grounded in Local Datasets"}):**`;
    case "multistep":
      return "**Multi-Step Answer (Grounded in Local Datasets):**";
    case "followup":
      return `*(Continuing from previous topic: "${extra}")*`;
    case "medical":
      return "Note: Educational health reference only—not a substitute for professional medical diagnosis.";
  }
}

function synthesizeLocalNaturalAnswer(params: {
  query: string;
  queryType: SelfAnswerQueryType;
  responseLang: DetectedTextLanguage;
  subjectName: string;
  subjectId: string;
  citations: SelfAnswerCitation[];
  topicContext?: string;
  comparisonParts?: {
    entityA: string;
    citationsA: SelfAnswerCitation[];
    entityB: string;
    citationsB: SelfAnswerCitation[];
  };
  multiStepParts?: Array<{ subQuery: string; citations: SelfAnswerCitation[] }>;
}): string {
  const { queryType, responseLang, subjectName, subjectId, citations, topicContext } = params;
  const blocks: string[] = [];

  if (queryType === "follow_up" && topicContext) {
    blocks.push(localizeAnswerHeader(responseLang, "followup", topicContext));
  }

  if (queryType === "comparison" && params.comparisonParts) {
    const { entityA, citationsA, entityB, citationsB } = params.comparisonParts;
    blocks.push(localizeAnswerHeader(responseLang, "comparison", `${entityA} vs ${entityB}`));
    const sumA = citationsA[0]
      ? extractConciseKeySentences(citationsA[0].snippet, 420)
      : responseLang === "hi"
      ? "उपलब्ध डेटासेट में पर्याप्त जानकारी नहीं मिली।"
      : responseLang === "hinglish"
      ? "Local datasets mein is par direct jankari nahi mili."
      : "No verified details found in local datasets.";
    const sumB = citationsB[0]
      ? extractConciseKeySentences(citationsB[0].snippet, 420)
      : responseLang === "hi"
      ? "उपलब्ध डेटासेट में पर्याप्त जानकारी नहीं मिली।"
      : responseLang === "hinglish"
      ? "Local datasets mein is par direct jankari nahi mili."
      : "No verified details found in local datasets.";

    blocks.push(`1. **${entityA}:** ${sumA}`);
    blocks.push(`2. **${entityB}:** ${sumB}`);

    if (citationsA.length > 1 || citationsB.length > 1) {
      const extraA = citationsA[1] ? extractConciseKeySentences(citationsA[1].snippet, 220) : "";
      const extraB = citationsB[1] ? extractConciseKeySentences(citationsB[1].snippet, 220) : "";
      const diffLine =
        responseLang === "hi"
          ? "**मुख्य बिंदु:**"
          : responseLang === "hinglish"
          ? "**Key Contrast Points:**"
          : "**Supporting Contrast:**";
      const extras = [extraA ? `- ${entityA}: ${extraA}` : "", extraB ? `- ${entityB}: ${extraB}` : ""].filter(Boolean);
      if (extras.length > 0) blocks.push([diffLine, ...extras].join("\n"));
    }
  } else if (queryType === "multi_step" && params.multiStepParts && params.multiStepParts.length >= 2) {
    blocks.push(localizeAnswerHeader(responseLang, "multistep"));
    params.multiStepParts.forEach((part, idx) => {
      const top = part.citations[0];
      const text = top
        ? extractConciseKeySentences(top.snippet, 420)
        : responseLang === "hi"
        ? "इस उप-प्रश्न के लिए सत्यापित डेटा उपलब्ध नहीं है।"
        : responseLang === "hinglish"
        ? "Is step ke liye verified data local base mein nahi mila."
        : "No verified context found for this part in local datasets.";
      blocks.push(`${idx + 1}. **${part.subQuery}:** ${text}`);
    });
  } else {
    const primary = citations[0];
    const header = localizeAnswerHeader(responseLang, "summary", primary.sourceTitle);
    const primaryText = extractConciseKeySentences(primary.snippet, 650, params.query);
    if (header) {
      blocks.push(`${header}\n${primaryText}`);
    } else {
      blocks.push(primaryText);
    }

    // Add neighbor chunk context for long structured documents when helpful
    if (primary.neighborContext && primaryText.length < 360) {
      const ctxLabel =
        responseLang === "hi"
          ? "**दस्तावेज़ संदर्भ:**"
          : responseLang === "hinglish"
          ? "**Document Context:**"
          : "**Related Section Context:**";
      blocks.push(`${ctxLabel} ${primary.neighborContext}`);
    }

    // Combine non-redundant supporting points from additional retrieved sources
    const supporting = citations.slice(1, 3).filter((c) => {
      const head = c.snippet.slice(0, 60).toLowerCase();
      return !primary.snippet.toLowerCase().includes(head);
    });
    if (supporting.length > 0) {
      const extraHeader = localizeAnswerHeader(responseLang, "sources_combined");
      const bullets = supporting.map(
        (c) => `- **${c.title}** _(${c.sourceTitle})_: ${extractConciseKeySentences(c.snippet, 260)}`
      );
      blocks.push([extraHeader, ...bullets].join("\n"));
    }
  }

  if (subjectId === "medicine_health") {
    blocks.push(localizeAnswerHeader(responseLang, "medical"));
  }

  const allCitations = citations.length > 0 ? citations : [];
  if (allCitations.length > 0) {
    blocks.push(formatAttributionBlock(allCitations, subjectName));
  }
  return blocks.filter(Boolean).join("\n\n").trim();
}

function formatInsufficientKnowledgeMessage(
  query: string,
  subjectName: string,
  lang: DetectedTextLanguage,
  gapLogged: boolean
): string {
  if (lang === "hi" || lang === "mr") {
    return `इस प्रश्न का सत्यापित उत्तर AETHER के स्थानीय डेटासेट में उपलब्ध नहीं है: "${query}" (${subjectName})।${gapLogged ? " इसे आगे के ज्ञान अधिग्रहण के लिए Knowledge Gap के रूप में दर्ज किया गया है।" : ""} अधूरी जानकारी का अनुमान नहीं लगाया गया।`;
  }
  if (lang === "hinglish") {
    return `Is sawal ka verified jawab mere local datasets mein available nahi hai: "${query}" (${subjectName}).${gapLogged ? " Isko knowledge gap ke roop mein log kar diya gaya hai." : ""} Bina verified data ke main answer guess nahi karunga.`;
  }
  return `No verified answer found in AETHER's local knowledge base for "${query}" (${subjectName}).${gapLogged ? " Logged as an open knowledge gap for autonomous research." : ""}`;
}

export async function answerWithSelfAnsweringEngine(params: {
  query: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  allowLocalLlm?: boolean;
  allowCloudLlm?: boolean;
  strictOffline?: boolean;
  recordGapIfUnfound?: boolean;
  memoryContext?: string;
  knowledgeContext?: string;
}): Promise<SelfAnswerResult> {
  const startedAt = Date.now();
  const rawQuery = params.query.trim();
  const subject = classifyQuerySubject(rawQuery);
  const strictOffline = params.strictOffline !== false || isOfflinePolicyActive();
  const responseLanguage = detectTargetResponseLanguage(rawQuery, params.history);

  if (!rawQuery) {
    return {
      answered: false,
      methodUsed: "not_found",
      queryType: "factual",
      responseLanguage,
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

  // Follow-up resolution using conversation history
  const followUp = resolveFollowUpQuery(rawQuery, params.history);
  const effectiveQuery = followUp.effectiveQuery;

  // Deterministic Rules (Math, Unit Conversion, Registry/Inventory)
  const ruleRes = tryDeterministicRuleIntelligence(rawQuery);
  if (ruleRes.matched && ruleRes.answer) {
    return {
      answered: true,
      methodUsed: ruleRes.methodUsed || "deterministic_math",
      queryType: ruleRes.methodUsed === "deterministic_db_query" ? "inventory" : "calculation",
      responseLanguage,
      resolvedQuery: effectiveQuery,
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

  // Specialized Mathematics & Science Engine (linear systems, calculus, combinatorics, Bayes, CIDR, physics)
  const mathSciRes = tryMathAndScienceEngine(rawQuery);
  if (mathSciRes && mathSciRes.matched) {
    return {
      answered: true,
      methodUsed: "deterministic_math",
      queryType: "calculation",
      responseLanguage,
      resolvedQuery: effectiveQuery,
      answer: `${mathSciRes.answer}\n\n_(Verified Knowledge Entry · AETHER Deterministic Math & Science Engine · Confidence ${Math.round(mathSciRes.confidence * 100)}%)_`,
      confidence: mathSciRes.confidence,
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

  // Deep NLU, Ambiguity Guard & Symbolic Logical Reasoning (Deductive + Inductive)
  const deepNlu = analyzeDeepNlu({ query: rawQuery, history: params.history });
  if (
    deepNlu.intent === "ambiguous_unanswerable" &&
    (!params.history || params.history.length === 0) &&
    deepNlu.missingInformation.some((m) => /pronoun|prior conversation turn/i.test(m)) &&
    !params.memoryContext &&
    !params.knowledgeContext
  ) {
    return {
      answered: false,
      methodUsed: "not_found",
      queryType: "factual",
      responseLanguage,
      resolvedQuery: effectiveQuery,
      answer:
        responseLanguage === "hi"
          ? `यह प्रश्न अस्पष्ट है क्योंकि आवश्यक संदर्भ गायब है: ${deepNlu.missingInformation.join(" ")} कृपया विषय का नाम स्पष्ट करें।`
          : responseLanguage === "hinglish"
          ? `Yeh sawal clear nahi hai kyunki yahan subject/context missing hai: ${deepNlu.missingInformation.join(" ")} Exact topic mention karo toh main turant solve karunga.`
          : `I need clarification before answering: ${deepNlu.missingInformation.join(" ")} Please specify the subject you are referring to.`,
      confidence: 0.15,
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

  const deductiveRes = trySolveDeductiveLogic(rawQuery, responseLanguage);
  if (deductiveRes && deductiveRes.solved) {
    return {
      answered: true,
      methodUsed: "deterministic_exact_qa",
      queryType: "factual",
      responseLanguage,
      resolvedQuery: effectiveQuery,
      answer: `${deductiveRes.answer}\n\n**Reasoning Steps:**\n${deductiveRes.reasoningSteps.map((s, i) => `${i + 1}. ${s}`).join("\n")}\n\n_(Verified Knowledge Entry · AETHER Symbolic Deduction Engine · Confidence ${Math.round(deductiveRes.confidence * 100)}%)_`,
      confidence: deductiveRes.confidence,
      subjectId: subject.id,
      subjectName: subject.name,
      offlineCompliant: true,
      usedLocalLlm: false,
      usedCloudLlm: false,
      retrievedCount: 0,
      citations: [],
      contradictionNotes: deductiveRes.contradictions.map((c) => c.explanation),
      gapLogged: false,
      latencyMs: Date.now() - startedAt,
    };
  }

  const inductiveRes = trySolveInductivePattern(rawQuery);
  if (inductiveRes && inductiveRes.solved) {
    return {
      answered: true,
      methodUsed: "deterministic_exact_qa",
      queryType: "calculation",
      responseLanguage,
      resolvedQuery: effectiveQuery,
      answer: `${inductiveRes.answer}\n\n**Reasoning Steps:**\n${inductiveRes.reasoningSteps.map((s, i) => `${i + 1}. ${s}`).join("\n")}\n\n_(Verified Knowledge Entry · AETHER Sequence Induction Engine · Confidence ${Math.round(inductiveRes.confidence * 100)}%)_`,
      confidence: inductiveRes.confidence,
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

  // Structured Data Profiling (CSV / JSON) & Inline Long-Document Hierarchical QA
  const dataDocRes = tryDataAndDocumentEngine(rawQuery);
  if (dataDocRes && dataDocRes.matched) {
    return {
      answered: true,
      methodUsed: "deterministic_exact_qa",
      queryType: "factual",
      responseLanguage,
      resolvedQuery: effectiveQuery,
      answer: `${dataDocRes.answer}\n\n_(Verified Knowledge Entry · AETHER Data & Document Engine · Confidence ${Math.round(dataDocRes.confidence * 100)}%)_`,
      confidence: dataDocRes.confidence,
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

  // Coding Static Bug/Complexity Analyzer & Specialized CS Architecture Modules
  const codingCsRes = tryCodingAndCsEngine(rawQuery, responseLanguage);
  if (codingCsRes && codingCsRes.matched) {
    return {
      answered: true,
      methodUsed: "deterministic_exact_qa",
      queryType: "factual",
      responseLanguage,
      resolvedQuery: effectiveQuery,
      answer: `${codingCsRes.answer}\n\n_(Verified Knowledge Entry · AETHER Coding & CS Engine · Confidence ${Math.round(codingCsRes.confidence * 100)}%)_`,
      confidence: codingCsRes.confidence,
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

  // Determine structural query type (comparison / multi-step / follow-up / definition / factual)
  const comp = parseComparisonEntities(rawQuery);
  const multiParts = !comp.isComparison ? splitMultiStepSubQuestions(rawQuery) : [];

  let queryType: SelfAnswerQueryType = "factual";
  if (comp.isComparison) queryType = "comparison";
  else if (multiParts.length >= 2) queryType = "multi_step";
  else if (followUp.isFollowUp) queryType = "follow_up";
  else if (/^(what is|what are|define|meaning of|explain)|kya hai|kya hota|kise kehte|क्या है/i.test(rawQuery)) {
    queryType = "definition";
  }

  let scoredCitations: SelfAnswerCitation[] = [];
  let comparisonParts:
    | {
        entityA: string;
        citationsA: SelfAnswerCitation[];
        entityB: string;
        citationsB: SelfAnswerCitation[];
      }
    | undefined;
  let multiStepParts: Array<{ subQuery: string; citations: SelfAnswerCitation[] }> | undefined;

  if (queryType === "comparison") {
    const citA = selectDiverseCitations(retrieveRankedCitationsForQuery(comp.entityA, rawQuery), 3);
    const citB = selectDiverseCitations(retrieveRankedCitationsForQuery(comp.entityB, rawQuery), 3);
    const direct = retrieveRankedCitationsForQuery(effectiveQuery, rawQuery);
    const mergedMap = new Map<string, SelfAnswerCitation>();
    for (const c of [...citA, ...citB, ...direct]) {
      if (!mergedMap.has(c.recordId)) mergedMap.set(c.recordId, c);
    }
    scoredCitations = [...mergedMap.values()];
    comparisonParts = {
      entityA: comp.entityA,
      citationsA: citA,
      entityB: comp.entityB,
      citationsB: citB,
    };
  } else if (queryType === "multi_step") {
    multiStepParts = multiParts.map((subQ) => ({
      subQuery: subQ,
      citations: selectDiverseCitations(retrieveRankedCitationsForQuery(subQ, rawQuery), 2),
    }));
    const direct = retrieveRankedCitationsForQuery(effectiveQuery, rawQuery);
    const mergedMap = new Map<string, SelfAnswerCitation>();
    for (const p of multiStepParts) {
      for (const c of p.citations) {
        if (!mergedMap.has(c.recordId)) mergedMap.set(c.recordId, c);
      }
    }
    for (const c of direct) {
      if (!mergedMap.has(c.recordId)) mergedMap.set(c.recordId, c);
    }
    scoredCitations = [...mergedMap.values()];
  } else {
    scoredCitations = retrieveRankedCitationsForQuery(effectiveQuery, rawQuery);
  }

  const topCitations = selectDiverseCitations(scoredCitations, 5);

  // Multi-source & Knowledge Graph contradiction detection
  const kgCtx = queryKnowledgeGraphContext({ query: effectiveQuery, maxHops: 2, limit: 6 });
  const contradictionFindings = detectCrossSourceContradictions(
    topCitations.slice(0, 4).map((c) => ({ title: c.sourceTitle, text: c.snippet })),
    kgCtx
  );
  const contradictionNotes: string[] = contradictionFindings.map((c) => c.explanation);

  const best = topCitations[0];
  const minThreshold =
    queryType === "comparison" || queryType === "multi_step" || queryType === "follow_up"
      ? 0.36
      : 0.48;
  const hasSufficientEvidence = Boolean(best && best.relevanceScore >= minThreshold);

  // Method C (Optional Local GGUF LLM refinement when installed & explicitly allowed)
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
        .slice(0, 4)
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
          `You are AETHER's offline grounded answering engine. Respond in ${responseLanguage === "hi" ? "Hindi (Devanagari)" : responseLanguage === "hinglish" ? "Hinglish (Roman Hindi)" : "English"} using ONLY the provided verified open-source context. Never fabricate datasets or mix license notices into facts. If the context does not contain the answer, say 'Insufficient verified context' without guessing.`,
        messages: [
          {
            role: "user",
            content: `Verified Local Context:\n${contextText}\n\nQuestion: ${rawQuery}\nConcise grounded answer:`,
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
          queryType,
          responseLanguage,
          resolvedQuery: effectiveQuery,
          answer: `${cleanReply}\n\n---\n**Model & Grounding:** Local Offline LLM (${localEndpoint.modelId}) grounded on ${topCitations.length} verified records.${formatAttributionBlock(topCitations, subject.name)}`,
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
      // Fall through cleanly to local NLG synthesis without cloud LLM
    }
  }

  // Local Answer-Generation Engine Without Cloud LLM (NLG + Rules + Multi-Source Synthesis)
  if (hasSufficientEvidence) {
    let synthesized = synthesizeLocalNaturalAnswer({
      query: rawQuery,
      queryType,
      responseLang: responseLanguage,
      subjectName: subject.name,
      subjectId: subject.id,
      citations: topCitations,
      topicContext: followUp.topicContext,
      comparisonParts,
      multiStepParts,
    });
    if (contradictionNotes.length > 0) {
      const conflictWarning = `\n\n**Contradiction & Verification Check:** ${contradictionNotes.slice(0, 2).join(" ")}`;
      synthesized = synthesized.includes("\n\n---\n**Metadata & Attribution:**")
        ? synthesized.replace("\n\n---\n**Metadata & Attribution:**", `${conflictWarning}\n\n---\n**Metadata & Attribution:**`)
        : `${synthesized}${conflictWarning}`;
    }

    const isExactQa =
      queryType !== "comparison" &&
      queryType !== "multi_step" &&
      best.relevanceScore >= 0.70;

    return {
      answered: true,
      methodUsed: isExactQa ? "deterministic_exact_qa" : "knowledge_retrieval",
      queryType,
      responseLanguage,
      resolvedQuery: effectiveQuery,
      answer: synthesized,
      confidence: contradictionNotes.length > 0 ? Math.max(0.38, Number((best.relevanceScore - 0.12).toFixed(2))) : best.relevanceScore,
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

  // Extractive QA, Causal Chain Analysis & Long-Document Hierarchical QA over passed memoryContext & knowledgeContext
  const ctxSources: ExtractiveContextSource[] =
    params.memoryContext || params.knowledgeContext
      ? parseContextBlocksForExtraction({
          memoryContext: params.memoryContext,
          knowledgeContext: params.knowledgeContext,
        })
      : [];

  if (deepNlu.intent === "causal_reasoning") {
    const deepRes = runDeepReasoningPipeline({
      query: rawQuery,
      history: params.history,
      extraContexts: ctxSources,
    });
    if (deepRes.answered && deepRes.answer) {
      return {
        answered: true,
        methodUsed: "knowledge_retrieval",
        queryType,
        responseLanguage,
        resolvedQuery: effectiveQuery,
        answer: `${deepRes.answer}\n\n_(Verified Knowledge Entry · AETHER Causal & Knowledge Graph Engine · Confidence ${Math.round(deepRes.confidence * 100)}%)_`,
        confidence: deepRes.confidence,
        subjectId: subject.id,
        subjectName: subject.name,
        offlineCompliant: true,
        usedLocalLlm: false,
        usedCloudLlm: false,
        retrievedCount: ctxSources.length,
        citations: [],
        contradictionNotes: deepRes.contradictions.map((c) => c.explanation),
        gapLogged: false,
        latencyMs: Date.now() - startedAt,
      };
    }
  }

  if (params.knowledgeContext && params.knowledgeContext.length >= 1400) {
    const longDocRes = analyzeLongDocumentHierarchical({
      question: effectiveQuery,
      documentText: params.knowledgeContext,
      title: "Attached Knowledge Context",
    });
    if (longDocRes.matched) {
      return {
        answered: true,
        methodUsed: "knowledge_retrieval",
        queryType,
        responseLanguage,
        resolvedQuery: effectiveQuery,
        answer: `${longDocRes.answer}\n\n_(Verified Knowledge Entry · Confidence ${Math.round(longDocRes.confidence * 100)}%)_`,
        confidence: longDocRes.confidence,
        subjectId: subject.id,
        subjectName: subject.name,
        offlineCompliant: true,
        usedLocalLlm: false,
        usedCloudLlm: false,
        retrievedCount: 1,
        citations: [],
        contradictionNotes,
        gapLogged: false,
        latencyMs: Date.now() - startedAt,
      };
    }
  }

  if (ctxSources.length > 0) {
    const deepSynthesis = runDeepReasoningPipeline({
      query: rawQuery,
      history: params.history,
      extraContexts: ctxSources,
    });
    if (deepSynthesis.answered && deepSynthesis.answer) {
      return {
        answered: true,
        methodUsed: "knowledge_retrieval",
        queryType,
        responseLanguage,
        resolvedQuery: effectiveQuery,
        answer: `${deepSynthesis.answer}\n\n_(AETHER Deep Multi-Source Synthesis · Verified Knowledge Entry · Confidence ${Math.round(deepSynthesis.confidence * 100)}%)_`,
        confidence: deepSynthesis.confidence,
        subjectId: subject.id,
        subjectName: subject.name,
        offlineCompliant: true,
        usedLocalLlm: false,
        usedCloudLlm: false,
        retrievedCount: ctxSources.length,
        citations: [],
        contradictionNotes: deepSynthesis.contradictions.map((c) => c.explanation),
        gapLogged: false,
        latencyMs: Date.now() - startedAt,
      };
    }

    const extRes = extractAnswerFromContexts({
      query: effectiveQuery,
      contexts: ctxSources,
      language: responseLanguage,
      maxSentences: 4,
    });
    if (extRes.answered) {
      return {
        answered: true,
        methodUsed: "knowledge_retrieval",
        queryType,
        responseLanguage,
        resolvedQuery: effectiveQuery,
        answer: `${extRes.answer}\n\n_(AETHER Extractive Context QA · Verified Knowledge Entry)_`,
        confidence: extRes.confidence,
        subjectId: subject.id,
        subjectName: subject.name,
        offlineCompliant: true,
        usedLocalLlm: false,
        usedCloudLlm: false,
        retrievedCount: extRes.usedSources.length,
        citations: [],
        contradictionNotes,
        gapLogged: false,
        latencyMs: Date.now() - startedAt,
      };
    }
  }

  // Optional Cloud Intelligence (only when strictOffline is false AND allowCloudLlm is true)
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
            content: `Context:\n${topCitations.map((c) => c.snippet).join("\n")}\n\nQuestion: ${rawQuery}`,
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
          queryType,
          responseLanguage,
          resolvedQuery: effectiveQuery,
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

  // Explicit Honest "Not Found" + Log Knowledge Gap (never fabricate missing answers)
  const gapRes =
    params.recordGapIfUnfound !== false
      ? logGapIfUnanswered(rawQuery, subject.id)
      : { logged: false, gapId: undefined };

  return {
    answered: false,
    methodUsed: "not_found",
    queryType,
    responseLanguage,
    resolvedQuery: effectiveQuery,
    answer: formatInsufficientKnowledgeMessage(rawQuery, subject.name, responseLanguage, gapRes.logged),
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
