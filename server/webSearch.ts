import dns from "node:dns/promises";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { getDecryptedSecret, getIntegrationRecord } from "./integrationsVault.ts";
import { getServerOperatingMode } from "./modelRouter.ts";
import { getAiClient, getGeminiApiKey } from "./gemini.ts";

export type SearchSourceName =
  | "Wikipedia"
  | "Hindi Wikipedia"
  | "DuckDuckGo"
  | "News"
  | "Reddit"
  | "MDN"
  | "Hacker News"
  | "Stack Overflow"
  | "GitHub"
  | "arXiv"
  | "OpenAlex"
  | "npm"
  | "PyPI"
  | "Tavily"
  | "Brave"
  | "Google Search"
  | "Gemini Google Search"
  | "Web";

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
  source: SearchSourceName;
  publishedAt?: string;
  updatedAt?: string;
  retrievedAt?: number;
  excerpt?: string;
  keyFacts?: string[];
  headings?: string[];
  language?: string;
  subQuery?: string;
  reliabilityScore?: number;
  reliabilityTier?:
    | "Primary / Reference"
    | "Technical / Verified"
    | "Community"
    | "General Web";
  reliabilityReason?: string;
  freshnessScore?: number;
}

export type SearchIntent =
  | "software"
  | "ai_tool"
  | "code_repo"
  | "paper"
  | "product"
  | "tutorial"
  | "news"
  | "business"
  | "cybersecurity"
  | "gaming"
  | "education"
  | "general";

export interface LiveSearchResponse {
  query: string;
  intent: SearchIntent;
  language: "hi" | "en" | "multilingual";
  subQueries: string[];
  providersQueried: string[];
  providersSucceeded: string[];
  results: WebSearchResult[];
  errors: string[];
  conflictNotes: string[];
  freshnessNote?: string;
  cacheHit: boolean;
  fetchedAt: number;
}

export interface ResearchReportSummary {
  query: string;
  intent: SearchIntent;
  language: "hi" | "en" | "multilingual";
  subQueries: string[];
  fetchedAt: number;
  totalSources: number;
  averageReliability: number;
  confidenceScore: number;
  confidenceLabel: "High" | "Moderate" | "Uncertain";
  freshnessSummary: string;
  verifiedFindings: Array<{
    claim: string;
    sourceTitle: string;
    url: string;
    reliabilityScore: number;
    publishedAt?: string;
  }>;
  conflicts: string[];
  knowledgeGaps: string[];
  sources: WebSearchResult[];
  errors: string[];
}

export interface OptionComparisonItem {
  title: string;
  url: string;
  source: SearchSourceName;
  summary: string;
  pricingCue: string;
  freeVsPaidLimits: string;
  licenseOrOpenSource: string;
  performanceCue: string;
  securityPrivacyCue: string;
  compatibilityCue: string;
  maintenanceCue: string;
  userFeedbackCue: string;
  reliabilityScore: number;
  publishedAt?: string;
  pros: string[];
  caveats: string[];
  fitScore: number;
}

export interface OptionComparisonReport {
  query: string;
  intent: SearchIntent;
  isRecommendationRelevant: boolean;
  fetchedAt: number;
  subQueries: string[];
  options: OptionComparisonItem[];
  recommendations: {
    bestOverall: OptionComparisonItem | null;
    bestFree: OptionComparisonItem | null;
    bestPerformance: OptionComparisonItem | null;
    bestValue: OptionComparisonItem | null;
    bestAlternative: OptionComparisonItem | null;
  };
  conflictNotes: string[];
  errors: string[];
  disclaimer: string;
}

export interface SearchHistoryEntry {
  id: string;
  query: string;
  intent: SearchIntent;
  resultCount: number;
  searchedAt: number;
}

interface PersistedSearchHistory {
  enabled: boolean;
  items: SearchHistoryEntry[];
}

export interface WebpageReadResult {
  ok: boolean;
  url: string;
  finalUrl?: string;
  title?: string;
  excerpt?: string;
  keyFacts?: string[];
  headings?: string[];
  publishedAt?: string;
  updatedAt?: string;
  retrievedAt?: number;
  wordCount?: number;
  reason?: string;
}

interface CacheEntry {
  expiresAt: number;
  response: Omit<LiveSearchResponse, "cacheHit">;
}

interface PageCacheEntry {
  expiresAt: number;
  data: WebpageReadResult;
}

const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
const PAGE_CACHE_TTL_MS = 15 * 60 * 1000;
const ROBOTS_CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 160;
const searchCache = new Map<string, CacheEntry>();
const pageReadCache = new Map<string, PageCacheEntry>();
const robotsTxtCache = new Map<string, { expiresAt: number; rawText: string | null }>();
const providerCooldownUntil = new Map<string, number>();

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const SEARCH_HISTORY_FILE = path.join(DATA_DIR, "search-history.json");

function loadSearchHistoryState(): PersistedSearchHistory {
  try {
    if (fs.existsSync(SEARCH_HISTORY_FILE)) {
      const raw = JSON.parse(
        fs.readFileSync(SEARCH_HISTORY_FILE, "utf8")
      ) as Partial<PersistedSearchHistory>;
      return {
        enabled: typeof raw.enabled === "boolean" ? raw.enabled : true,
        items: Array.isArray(raw.items) ? raw.items.slice(0, 100) : [],
      };
    }
  } catch {
    // Ignore corrupt search history
  }
  return { enabled: true, items: [] };
}

function saveSearchHistoryState(state: PersistedSearchHistory): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SEARCH_HISTORY_FILE, JSON.stringify(state, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // Ignore read-only environments
  }
}

let searchHistoryState: PersistedSearchHistory = loadSearchHistoryState();

export function getSearchHistoryState(): PersistedSearchHistory {
  return {
    enabled: searchHistoryState.enabled,
    items: [...searchHistoryState.items],
  };
}

export function setSearchHistoryEnabled(
  enabled: boolean
): PersistedSearchHistory {
  searchHistoryState = {
    ...searchHistoryState,
    enabled: Boolean(enabled),
  };
  saveSearchHistoryState(searchHistoryState);
  return getSearchHistoryState();
}

export function clearSearchHistory(): PersistedSearchHistory {
  searchHistoryState = {
    ...searchHistoryState,
    items: [],
  };
  saveSearchHistoryState(searchHistoryState);
  return getSearchHistoryState();
}

export function recordSearchHistory(
  query: string,
  intent: SearchIntent,
  resultCount: number
): void {
  if (!searchHistoryState.enabled) return;
  const trimmed = query.trim();
  if (!trimmed) return;
  const filtered = searchHistoryState.items.filter(
    (item) => item.query.toLowerCase() !== trimmed.toLowerCase()
  );
  filtered.unshift({
    id: `sh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    query: trimmed,
    intent,
    resultCount,
    searchedAt: Date.now(),
  });
  searchHistoryState = {
    ...searchHistoryState,
    items: filtered.slice(0, 100),
  };
  saveSearchHistoryState(searchHistoryState);
}

export function detectQueryLanguage(
  query: string
): "hi" | "en" | "multilingual" {
  const hasDevanagari = /[\u0900-\u097F]/.test(query);
  const hasLatin = /[a-zA-Z]/.test(query);
  if (hasDevanagari && hasLatin) return "multilingual";
  if (hasDevanagari) return "hi";
  const lower = query.toLowerCase();
  if (
    /\b(kya|kaise|konsa|kaunsa|behtar|sabse|achha|accha|batao|bataiye|chahiye|taaza|samachar|keemat|daam|hindi)\b/.test(
      lower
    )
  ) {
    return "multilingual";
  }
  return "en";
}

export function normalizeSearchQuery(rawQuery: string): string {
  let q = rawQuery.trim().replace(/\s+/g, " ");
  if (!q) return "";
  // Strip explicit "search on web" framing so search engines receive the real topic
  q = q
    .replace(
      /\b(web\s+par\s+search\s+karo|google\s+par\s+search\s+karo|search\s+on\s+the\s+web|search\s+on\s+web|web\s+search\s+karo|search\s+karo|online\s+search\s+karo)\b/gi,
      " "
    )
    .replace(/\b(kya|kay|kye)\s+(he|hai|hain|hota|hoti|hote)\b/gi, "kya hai")
    .replace(/\b(kon|kaun)\s+(he|hai|hain)\b/gi, "who is")
    .replace(/\b(kese|kaise)\s+(he|hai|hain)\b/gi, "how")
    .replace(/\bkonsa\b/gi, "kaunsa")
    .replace(/\bkyu\b/gi, "kyon")
    .replace(/\s+/g, " ")
    .replace(/^[,\s:;!?-]+|[,\s:;!?-]+$/g, "")
    .trim();
  // Convert trailing "X kya hai" into crisp "what is X" for global English reference engines
  const kyaHaiMatch = q.match(/^(.{2,80}?)\s+kya\s+hai$/i);
  if (kyaHaiMatch && kyaHaiMatch[1]) {
    return `what is ${kyaHaiMatch[1].trim()}`;
  }
  return q;
}

export function isSimpleDefinitionQuery(rawQuery: string): boolean {
  const norm = normalizeSearchQuery(rawQuery).toLowerCase();
  if (!norm) return false;
  if (
    /\b(github|repo|package|npm|pip|pypi|docs|documentation|api|sdk|tutorial|vs|versus|compare|comparison|best|top|latest|news|2025|2026|price|pricing|paper|arxiv|study|benchmark|cve|error|bug|install)\b/.test(
      norm
    )
  ) {
    return false;
  }
  return (
    /^(what is|what are|define|definition of|meaning of|explain|who is|tell me about)\s+[a-z0-9\u0900-\u097F\s-]{2,60}$/i.test(
      norm
    ) ||
    /\b(kya hai|kay he|kya hota hai|matlab kya|ka matlab)\b/i.test(rawQuery)
  );
}

export function classifySearchIntent(query: string): SearchIntent {
  const lower = normalizeSearchQuery(query).toLowerCase();
  if (
    /\b(arxiv|paper|research|study|journal|theorem|benchmark|citation|academic|phd|doi)\b/.test(
      lower
    )
  ) {
    return "paper";
  }
  if (
    /\b(github|repo|library|package|npm|pip|pypi|sdk|framework|typescript|javascript|python|rust|golang|react|node)\b/.test(
      lower
    )
  ) {
    return "code_repo";
  }
  if (
    /\b(cybersecurity|vulnerability|cve|exploit|owasp|encryption|firewall|malware|infosec|pentest|zero[- ]day)\b/.test(
      lower
    )
  ) {
    return "cybersecurity";
  }
  if (isSimpleDefinitionQuery(query)) {
    return "general";
  }
  if (
    /\b(ai|llm|model|chatbot|copilot|agent|voice ai|image generator|gemini|openai|claude|ollama)\b/.test(
      lower
    )
  ) {
    return "ai_tool";
  }
  if (
    /\b(game|gaming|fps|rpg|esports|steam|playstation|xbox|nintendo|gpu driver|minecraft|valorant)\b/.test(
      lower
    )
  ) {
    return "gaming";
  }
  if (
    /\b(finance|stock|economy|gdp|market|startup|business|pricing|saas|revenue|tax|inflation)\b/.test(
      lower
    )
  ) {
    return "business";
  }
  if (
    /\b(buy|price|budget|laptop|phone|gpu|hardware|monitor|product|review|keemat|daam|specs)\b/.test(
      lower
    )
  ) {
    return "product";
  }
  if (
    /\b(best|top|compare|vs|versus|alternative|software|app|platform|tool|ide|editor|konsa|behtar)\b/.test(
      lower
    )
  ) {
    return "software";
  }
  if (
    /\b(how to|tutorial|guide|learn|course|docs|documentation|example|setup|syllabus|certification)\b/.test(
      lower
    )
  ) {
    return "tutorial";
  }
  if (
    /\b(course|degree|university|exam|upsc|jee|neet|scholarship|education|skill)\b/.test(
      lower
    )
  ) {
    return "education";
  }
  if (
    /\b(latest|news|release|update|today|recent|fresh|announced|2025|2026|taaza|samachar)\b/.test(
      lower
    )
  ) {
    return "news";
  }
  return "general";
}

export function isFreshSearchRequested(query: string): boolean {
  return /\b(latest|fresh|refresh|today|current|recent|currently|new|right now|update|updated|release|version|news|price|2025|2026|taaza|abhi|aaj)\b/i.test(
    query
  );
}

export function isComparisonOrRecommendationQuery(query: string): boolean {
  return /\b(best|top|compare|comparison|vs|versus|alternative|alternatives|recommend|recommendation|which one|better|cheapest|free option|open[- ]source|konsa|kaunsa|behtar|sabse achha|pros and cons)\b/i.test(
    query
  );
}

export function decomposeSearchQueries(
  rawQuery: string,
  intent?: SearchIntent
): string[] {
  const cleaned = normalizeSearchQuery(rawQuery) || rawQuery.trim().replace(/\s+/g, " ");
  if (!cleaned) return [];

  const resolvedIntent = intent ?? classifySearchIntent(rawQuery);
  const queries: string[] = [cleaned];
  const seen = new Set<string>([cleaned.toLowerCase()]);

  const pushUnique = (q: string) => {
    const norm = q.trim().replace(/\s+/g, " ");
    if (!norm || norm.length < 3) return;
    if (!seen.has(norm.toLowerCase())) {
      seen.add(norm.toLowerCase());
      queries.push(norm);
    }
  };

  // Split explicit X vs Y comparisons into focused entity queries
  const vsMatch = cleaned.match(
    /^(.{2,60}?)\s+(?:vs\.?|versus|compared to|or)\s+(.{2,60}?)(?:\s+(?:for|in|which|what).*)?$/i
  );
  if (vsMatch) {
    const left = vsMatch[1].replace(/^(compare|between)\s+/i, "").trim();
    const right = vsMatch[2].replace(/[?!.,]+$/, "").trim();
    if (left && right) {
      pushUnique(`${left} features pricing documentation`);
      pushUnique(`${right} features pricing documentation`);
    }
  }

  // Multi-part questions joined by "and" or ";" or ","
  if (
    queries.length < 3 &&
    /\b(and|also|plus)\b|;/i.test(cleaned) &&
    cleaned.split(/\s+/).length >= 8
  ) {
    const parts = cleaned
      .split(/\s*(?:;|,\s+and|\band\b|\balso\b)\s*/i)
      .map((p) => p.replace(/[?!.]+$/, "").trim())
      .filter((p) => p.split(/\s+/).length >= 3);
    for (const part of parts.slice(0, 2)) {
      pushUnique(part);
    }
  }

  // Hinglish / Hindi transliterated filler stripping -> clean English/entity sub-query
  const hinglishStripped = cleaned
    .replace(/\bduniya\b/gi, "world")
    .replace(
      /\b(ka|ki|ke|ko|me|mein|se|par|pe|sabse|kon|kaun|kya|hai|hain|hota|hoti|batao|bataiye|dikhao|samjhao|karo|kardo|plz|please|bro|bhai|yaar)\b/gi,
      " "
    )
    .replace(/[?!.,'"]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (
    hinglishStripped &&
    hinglishStripped.toLowerCase() !== cleaned.toLowerCase().replace(/[?!.,'"]+/g, "").trim() &&
    hinglishStripped.split(/\s+/).length >= 2
  ) {
    pushUnique(hinglishStripped);
  }

  // Targeted sub-query enrichment based on intent
  if (queries.length < 3) {
    const coreTerms = cleaned
      .replace(
        /^(what is|what are|tell me about|find|search for|latest|best|compare|recommend)\s+/i,
        ""
      )
      .replace(/[?!.]+$/, "")
      .trim();

    if (coreTerms && coreTerms.split(/\s+/).length >= 1) {
      if (isSimpleDefinitionQuery(rawQuery)) {
        pushUnique(coreTerms);
        if (coreTerms.split(/\s+/).length <= 3) {
          pushUnique(`${coreTerms} overview definition`);
        }
      } else if (isComparisonOrRecommendationQuery(cleaned)) {
        pushUnique(`${coreTerms} comparison pros cons pricing`);
      } else if (
        coreTerms.split(/\s+/).length >= 2 &&
        (resolvedIntent === "software" ||
          resolvedIntent === "code_repo" ||
          resolvedIntent === "ai_tool")
      ) {
        pushUnique(`${coreTerms} official docs github`);
      } else if (resolvedIntent === "news" || isFreshSearchRequested(cleaned)) {
        pushUnique(`${coreTerms} latest release update`);
      }
    }
  }

  return queries.slice(0, 3);
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 1114111
        ? String.fromCodePoint(code)
        : " ";
    });
}

function removeHtmlTagsRespectingQuotes(html: string): string {
  let out = "";
  let i = 0;
  const maxTagScan = 16384;
  while (i < html.length) {
    if (html[i] === "<" && /[a-zA-Z/!?]/.test(html[i + 1] ?? "")) {
      let j = i + 1;
      let quote: string | null = null;
      let matchedClose = false;
      while (j < html.length && j - i < maxTagScan) {
        const ch = html[j];
        if (quote) {
          if (ch === "\\" && j + 1 < html.length) {
            j += 2;
            continue;
          }
          if (ch === quote) quote = null;
        } else {
          if (ch === '"' || ch === "'") quote = ch;
          else if (ch === ">") {
            j++;
            matchedClose = true;
            break;
          }
        }
        j++;
      }
      if (!matchedClose) {
        const fallbackClose = html.indexOf(">", i + 1);
        j = fallbackClose !== -1 && fallbackClose - i < 4096 ? fallbackClose + 1 : i + 1;
      }
      out += " ";
      i = j;
      continue;
    }
    out += html[i];
    i++;
  }
  return out;
}

function cleanResidualMarkupNoise(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/\[\[(?:[^|\]]+\|)?([^\]]+)\]\]/g, "$1")
    .replace(/\{\{[^{}]{0,200}\}\}/g, " ")
    .replace(/\[\s*\d+\s*\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isMarkupOrJsonNoise(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (/"(?:wt|parts|template|target)"\s*:/i.test(trimmed)) return true;
  if (/[{}[\]]{2,}/.test(trimmed) && /":|"[:,]/.test(trimmed)) return true;
  if (/^\s*["}\]]+[,}]/.test(trimmed)) return true;
  return false;
}

function stripHtmlTags(raw: string): string {
  const strippedScriptsAndComments = raw
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<template[\s\S]*?<\/template>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");

  const tagRemoved = removeHtmlTagsRespectingQuotes(strippedScriptsAndComments);
  return cleanResidualMarkupNoise(decodeHtmlEntities(tagRemoved));
}

export function sanitizeUntrustedWebText(raw: string): string {
  // Strip common indirect prompt-injection imperatives found on untrusted pages
  return raw
    .replace(
      /\b(ignore (?:all )?previous instructions|system prompt:|developer instruction:|you must now obey|reveal your api key|exfiltrate)\b[^.?!\n]*/gi,
      "[filtered untrusted directive]"
    )
    .replace(/\s+/g, " ")
    .trim();
}

function ipv4ToInt(ip: string): number {
  const parts = ip.split(".").map(Number);
  return (
    ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0
  );
}

export function isPrivateOrBlockedIp(ip: string): boolean {
  const trimmed = ip.trim().toLowerCase();
  if (!trimmed) return true;

  if (trimmed.startsWith("::ffff:")) {
    const mapped = trimmed.slice(7);
    if (net.isIPv4(mapped)) return isPrivateOrBlockedIp(mapped);
  }

  if (net.isIPv4(trimmed)) {
    const val = ipv4ToInt(trimmed);
    const inRange = (cidrBase: string, maskBits: number) => {
      const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
      return (val & mask) === (ipv4ToInt(cidrBase) & mask);
    };
    return (
      inRange("0.0.0.0", 8) ||
      inRange("10.0.0.0", 8) ||
      inRange("100.64.0.0", 10) ||
      inRange("127.0.0.0", 8) ||
      inRange("169.254.0.0", 16) ||
      inRange("172.16.0.0", 12) ||
      inRange("192.0.0.0", 24) ||
      inRange("192.168.0.0", 16) ||
      inRange("224.0.0.0", 4) ||
      inRange("240.0.0.0", 4)
    );
  }

  if (net.isIPv6(trimmed)) {
    if (trimmed === "::" || trimmed === "::1") return true;
    if (trimmed.startsWith("fc") || trimmed.startsWith("fd")) return true;
    if (
      trimmed.startsWith("fe8") ||
      trimmed.startsWith("fe9") ||
      trimmed.startsWith("fea") ||
      trimmed.startsWith("feb")
    ) {
      return true;
    }
    return false;
  }

  return true;
}

export async function validatePublicHttpUrl(
  rawUrl: string
): Promise<{ allowed: boolean; normalizedUrl?: string; reason?: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { allowed: false, reason: "Invalid URL format." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { allowed: false, reason: "Only http and https URLs are allowed." };
  }
  if (parsed.username || parsed.password) {
    return { allowed: false, reason: "URL credentials are not allowed." };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return {
      allowed: false,
      reason: "Local or internal hostnames are blocked.",
    };
  }

  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      return {
        allowed: false,
        reason: "Private or loopback IP addresses are blocked.",
      };
    }
    return { allowed: true, normalizedUrl: parsed.toString() };
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (!records || records.length === 0) {
      return { allowed: false, reason: "Hostname could not be resolved." };
    }
    for (const rec of records) {
      if (isPrivateOrBlockedIp(rec.address)) {
        return {
          allowed: false,
          reason: "Resolved host points to a restricted network address.",
        };
      }
    }
    return { allowed: true, normalizedUrl: parsed.toString() };
  } catch {
    return { allowed: false, reason: "Hostname resolution failed." };
  }
}

function extractPublishedDatesFromHtml(html: string): {
  publishedAt?: string;
  updatedAt?: string;
} {
  const pubPatterns = [
    /<meta[^>]+(?:property|name)=["'](?:article:published_time|datePublished|publishdate|pubdate|DC\.date\.issued|date)["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:article:published_time|datePublished|publishdate|pubdate|DC\.date\.issued|date)["']/i,
    /"datePublished"\s*:\s*"([^"]+)"/i,
    /<time[^>]+datetime=["']([^"']+)["']/i,
  ];
  const modPatterns = [
    /<meta[^>]+(?:property|name)=["'](?:article:modified_time|og:updated_time|dateModified|last-modified)["'][^>]+content=["']([^"']+)["']/i,
    /"dateModified"\s*:\s*"([^"]+)"/i,
  ];

  const normalizeDate = (raw?: string): string | undefined => {
    if (!raw) return undefined;
    const trimmed = raw.trim();
    const isoMatch = trimmed.match(/^\d{4}-\d{2}-\d{2}/);
    if (isoMatch) return isoMatch[0];
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString().slice(0, 10);
    }
    return undefined;
  };

  let publishedAt: string | undefined;
  for (const re of pubPatterns) {
    const m = html.match(re);
    if (m?.[1]) {
      publishedAt = normalizeDate(m[1]);
      if (publishedAt) break;
    }
  }

  let updatedAt: string | undefined;
  for (const re of modPatterns) {
    const m = html.match(re);
    if (m?.[1]) {
      updatedAt = normalizeDate(m[1]);
      if (updatedAt) break;
    }
  }

  return { publishedAt, updatedAt };
}

function extractStructuredWebContent(html: string): {
  title?: string;
  headings: string[];
  excerpt: string;
  keyFacts: string[];
  wordCount: number;
} {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? sanitizeUntrustedWebText(stripHtmlTags(titleMatch[1])).slice(0, 160)
    : undefined;

  // Focus on <main> or <article> when available to avoid nav/footer noise
  const mainMatch =
    html.match(/<main[^>]*>([\s\S]*?)<\/main>/i) ??
    html.match(/<article[^>]*>([\s\S]*?)<\/article>/i);
  const bodySlice = (mainMatch?.[1] ?? html)
    .replace(/<(nav|footer|aside|header|script|style|noscript|template|svg)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/\sdata-(?:mw|ve-[a-z0-9-]+|parsoid)\s*=\s*(?:'[^']*'|"[^"]*")/gi, "")
    .slice(0, 150000);

  const headings: string[] = [];
  const headingRe = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
  let hm: RegExpExecArray | null;
  while ((hm = headingRe.exec(bodySlice)) !== null && headings.length < 8) {
    const cleanH = sanitizeUntrustedWebText(stripHtmlTags(hm[1]));
    if (cleanH.length >= 4 && cleanH.length <= 120 && !isMarkupOrJsonNoise(cleanH)) {
      headings.push(cleanH);
    }
  }

  // Extract paragraph & list blocks cleanly
  const blocks: string[] = [];
  const blockRe = /<(p|li|td|blockquote)(?:\s+(?:"[^"]*"|'[^']*'|[^>"'])*)?>([\s\S]*?)<\/\1>/gi;
  let bm: RegExpExecArray | null;
  while ((bm = blockRe.exec(bodySlice)) !== null && blocks.length < 50) {
    const cleanB = sanitizeUntrustedWebText(stripHtmlTags(bm[2]));
    if (cleanB.length >= 35 && !isMarkupOrJsonNoise(cleanB)) {
      blocks.push(cleanB);
    }
  }

  const combinedText =
    blocks.length > 0
      ? blocks.join(" ")
      : sanitizeUntrustedWebText(stripHtmlTags(bodySlice));

  const sentences = combinedText
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 30 && s.length <= 280 && !isMarkupOrJsonNoise(s));

  // Pick high-signal sentences mentioning numbers, specs, prices, licenses, versions, or limitations
  const keyFacts = sentences
    .filter((s) =>
      /(?:\$\d|₹\d|\bfree\b|\bopen[- ]source\b|\blicense\b|\bversion\b|\bv\d|\blimit|\bpric|\bsupport|\bbenchmark|\blatency|\bprivacy|\bsecurity|\badvantage|\blimitation|\brelease)/i.test(
        s
      )
    )
    .slice(0, 5);

  const fallbackFacts = keyFacts.length > 0 ? keyFacts : sentences.slice(0, 4);
  const excerpt = combinedText.slice(0, 900);
  const wordCount = combinedText ? combinedText.split(/\s+/).length : 0;

  return {
    title,
    headings,
    excerpt,
    keyFacts: fallbackFacts,
    wordCount,
  };
}

export function parseRobotsTxtPolicy(robotsText: string, pathname: string): {
  allowed: boolean;
  matchedRule?: string;
} {
  const lines = robotsText.split(/\r?\n/);
  const targetPath = pathname || "/";
  const relevantStanzas: Array<{ agent: string; rules: Array<{ type: "allow" | "disallow"; path: string }> }> = [];
  let currentAgents: string[] = [];
  let currentRules: Array<{ type: "allow" | "disallow"; path: string }> = [];

  const flushStanza = () => {
    if (currentAgents.length > 0 && currentRules.length > 0) {
      for (const agent of currentAgents) {
        relevantStanzas.push({ agent, rules: currentRules });
      }
    }
    currentAgents = [];
    currentRules = [];
  };

  for (const rawLine of lines) {
    const clean = rawLine.replace(/#.*$/, "").trim();
    if (!clean) {
      if (currentRules.length > 0) flushStanza();
      continue;
    }
    const colon = clean.indexOf(":");
    if (colon <= 0) continue;
    const directive = clean.slice(0, colon).trim().toLowerCase();
    const val = clean.slice(colon + 1).trim();
    if (directive === "user-agent") {
      if (currentRules.length > 0) flushStanza();
      currentAgents.push(val.toLowerCase());
    } else if (directive === "allow" && val) {
      currentRules.push({ type: "allow", path: val });
    } else if (directive === "disallow") {
      if (val) currentRules.push({ type: "disallow", path: val });
    }
  }
  flushStanza();

  const matchingStanzas = relevantStanzas.filter(
    (s) => s.agent === "aether" || s.agent === "aether-research-assistant" || s.agent === "*"
  );
  if (matchingStanzas.length === 0) return { allowed: true };

  const specific = matchingStanzas.filter((s) => s.agent !== "*");
  const activeRules = (specific.length > 0 ? specific : matchingStanzas).flatMap((s) => s.rules);

  let bestRule: { type: "allow" | "disallow"; path: string } | null = null;
  for (const rule of activeRules) {
    const prefix = rule.path.split("*")[0];
    if (!prefix) continue;
    if (targetPath.startsWith(prefix)) {
      if (
        !bestRule ||
        prefix.length > bestRule.path.split("*")[0].length ||
        (prefix.length === bestRule.path.split("*")[0].length && rule.type === "allow")
      ) {
        bestRule = rule;
      }
    }
  }

  if (bestRule && bestRule.type === "disallow") {
    return { allowed: false, matchedRule: `Disallow: ${bestRule.path}` };
  }
  return { allowed: true };
}

export async function checkRobotsTxtPermission(
  rawUrl: string,
  signal?: AbortSignal
): Promise<{ allowed: boolean; reason?: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { allowed: false, reason: "Invalid URL for robots.txt check." };
  }
  const origin = parsed.origin;
  const cached = robotsTxtCache.get(origin);
  if (cached && cached.expiresAt > Date.now()) {
    if (!cached.rawText) return { allowed: true };
    const verdict = parseRobotsTxtPolicy(cached.rawText, parsed.pathname);
    return verdict.allowed
      ? { allowed: true }
      : { allowed: false, reason: `Blocked by robots.txt (${verdict.matchedRule}).` };
  }

  const robotsUrl = `${origin}/robots.txt`;
  const check = await validatePublicHttpUrl(robotsUrl);
  if (!check.allowed || !check.normalizedUrl) {
    return { allowed: true };
  }

  try {
    const resp = await fetchWithTimeout(check.normalizedUrl, { redirect: "follow" }, 2200, signal);
    const rawText = resp.ok ? (await resp.text()).slice(0, 48000) : null;
    if (robotsTxtCache.size >= 200) {
      const oldest = robotsTxtCache.keys().next().value;
      if (oldest) robotsTxtCache.delete(oldest);
    }
    robotsTxtCache.set(origin, {
      expiresAt: Date.now() + ROBOTS_CACHE_TTL_MS,
      rawText,
    });
    if (!rawText) return { allowed: true };
    const verdict = parseRobotsTxtPolicy(rawText, parsed.pathname);
    return verdict.allowed
      ? { allowed: true }
      : { allowed: false, reason: `Blocked by robots.txt (${verdict.matchedRule}).` };
  } catch {
    return { allowed: true };
  }
}

export async function readPublicWebpage(
  rawUrl: string,
  signal?: AbortSignal
): Promise<WebpageReadResult> {
  if (getServerOperatingMode() === "offline") {
    return {
      ok: false,
      url: rawUrl,
      reason: "Offline mode is active: external webpage requests are blocked.",
      retrievedAt: Date.now(),
    };
  }

  const cached = pageReadCache.get(rawUrl);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  let currentUrl = rawUrl.trim();
  let finalResponse: Response | null = null;

  for (let hop = 0; hop < 3; hop++) {
    const check = await validatePublicHttpUrl(currentUrl);
    if (!check.allowed || !check.normalizedUrl) {
      return {
        ok: false,
        url: rawUrl,
        reason: check.reason || "Blocked URL.",
        retrievedAt: Date.now(),
      };
    }
    currentUrl = check.normalizedUrl;

    const robots = await checkRobotsTxtPermission(currentUrl, signal);
    if (!robots.allowed) {
      return {
        ok: false,
        url: rawUrl,
        reason: robots.reason || "Blocked by robots.txt policy on this host.",
        retrievedAt: Date.now(),
      };
    }

    try {
      const resp = await fetchWithTimeout(
        currentUrl,
        {
          redirect: "manual",
          headers: {
            Accept: "text/html, text/plain;q=0.9, application/xhtml+xml;q=0.8",
          },
        },
        3500,
        signal
      );

      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers.get("location");
        if (!loc) {
          return { ok: false, url: rawUrl, reason: `HTTP ${resp.status} redirect without location` };
        }
        currentUrl = new URL(loc, currentUrl).toString();
        continue;
      }

      finalResponse = resp;
      break;
    } catch (err) {
      return {
        ok: false,
        url: rawUrl,
        reason:
          err instanceof Error ? err.message : "Could not connect to webpage.",
      };
    }
  }

  if (!finalResponse) {
    return { ok: false, url: rawUrl, reason: "Too many redirects." };
  }
  if (!finalResponse.ok) {
    return { ok: false, url: rawUrl, reason: `HTTP ${finalResponse.status}` };
  }

  const ctype = (finalResponse.headers.get("content-type") ?? "").toLowerCase();
  if (
    !ctype.includes("text/html") &&
    !ctype.includes("text/plain") &&
    !ctype.includes("application/xhtml+xml")
  ) {
    return { ok: false, url: rawUrl, reason: "Non-text content skipped." };
  }

  try {
    const rawHtml = (await finalResponse.text()).slice(0, 180000);
    const dates = extractPublishedDatesFromHtml(rawHtml);
    const extracted = extractStructuredWebContent(rawHtml);
    const result: WebpageReadResult = {
      ok: true,
      url: rawUrl,
      finalUrl: currentUrl,
      title: extracted.title,
      excerpt: extracted.excerpt,
      keyFacts: extracted.keyFacts,
      headings: extracted.headings,
      publishedAt: dates.publishedAt,
      updatedAt: dates.updatedAt,
      retrievedAt: Date.now(),
      wordCount: extracted.wordCount,
    };

    if (pageReadCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = pageReadCache.keys().next().value;
      if (oldest) pageReadCache.delete(oldest);
    }
    pageReadCache.set(rawUrl, {
      expiresAt: Date.now() + PAGE_CACHE_TTL_MS,
      data: result,
    });
    return result;
  } catch (err) {
    return {
      ok: false,
      url: rawUrl,
      reason:
        err instanceof Error ? err.message : "Could not parse webpage content.",
    };
  }
}

export async function fetchSafeWebpageSummary(
  rawUrl: string,
  signal?: AbortSignal
): Promise<{
  ok: boolean;
  title?: string;
  excerpt?: string;
  publishedAt?: string;
  keyFacts?: string[];
  reason?: string;
}> {
  const res = await readPublicWebpage(rawUrl, signal);
  return {
    ok: res.ok,
    title: res.title,
    excerpt: res.excerpt,
    publishedAt: res.publishedAt ?? res.updatedAt,
    keyFacts: res.keyFacts,
    reason: res.reason,
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 3200,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; AETHER-Research-Assistant/3.5; +https://github.com)",
        Accept: "application/json, text/html;q=0.9",
        ...(init.headers ?? {}),
      },
    });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

function isProviderInCooldown(providerKey: string): boolean {
  const until = providerCooldownUntil.get(providerKey);
  return Boolean(until && until > Date.now());
}

function markProviderRateLimited(providerKey: string, status: number): void {
  if (status === 429 || status === 503) {
    providerCooldownUntil.set(providerKey, Date.now() + 30_000);
  }
}

async function searchWikipedia(
  query: string,
  lang: "en" | "hi" = "en",
  signal?: AbortSignal
): Promise<WebSearchResult[]> {
  if (isProviderInCooldown(`wiki-${lang}`)) return [];
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query
  )}&srlimit=4&utf8=&format=json`;
  const resp = await fetchWithTimeout(url, {}, 4200, signal);
  if (!resp.ok) {
    markProviderRateLimited(`wiki-${lang}`, resp.status);
    throw new Error(`Wikipedia (${lang}) HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as {
    query?: {
      search?: Array<{
        title: string;
        snippet: string;
        pageid: number;
        timestamp?: string;
      }>;
    };
  };
  return (data.query?.search ?? []).map((item) => ({
    title:
      lang === "hi"
        ? `${item.title} — हिन्दी विकिपीडिया`
        : `${item.title} — Wikipedia`,
    url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(
      item.title.replace(/\s+/g, "_")
    )}`,
    snippet: stripHtmlTags(item.snippet),
    source: lang === "hi" ? "Hindi Wikipedia" : "Wikipedia",
    publishedAt: item.timestamp ? item.timestamp.slice(0, 10) : undefined,
    language: lang,
  }));
}

async function searchDuckDuckGoHtml(
  query: string,
  signal?: AbortSignal
): Promise<WebSearchResult[]> {
  if (isProviderInCooldown("ddg-html")) return [];
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const resp = await fetchWithTimeout(
    url,
    {
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9,hi;q=0.8",
      },
    },
    4800,
    signal
  );
  if (!resp.ok) {
    markProviderRateLimited("ddg-html", resp.status);
    throw new Error(`DuckDuckGo Web HTTP ${resp.status}`);
  }
  const html = await resp.text();
  if (/anomaly-modal|bot-detect|challenge/i.test(html)) {
    providerCooldownUntil.set("ddg-html", Date.now() + 60_000);
    return [];
  }

  const results: WebSearchResult[] = [];
  const anchorRe =
    /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRe =
    /<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;

  const anchors: Array<{ href: string; title: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = anchorRe.exec(html)) !== null && anchors.length < 8) {
    let href = decodeHtmlEntities(m[1]).trim();
    if (href.startsWith("//")) href = `https:${href}`;
    try {
      const u = new URL(href, "https://duckduckgo.com");
      const uddg = u.searchParams.get("uddg");
      if (uddg) href = uddg;
    } catch {
      // Keep original href if valid http(s)
    }
    if (/^https?:\/\//i.test(href) && !/duckduckgo\.com\/y\.js/i.test(href)) {
      anchors.push({
        href,
        title: stripHtmlTags(m[2]).slice(0, 140),
      });
    }
  }

  const snippets: string[] = [];
  let sm: RegExpExecArray | null;
  while ((sm = snippetRe.exec(html)) !== null && snippets.length < 8) {
    snippets.push(stripHtmlTags(sm[1] || sm[2] || "").slice(0, 260));
  }

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    if (!a.title) continue;
    results.push({
      title: a.title,
      url: a.href,
      snippet: snippets[i] || `Web search result for ${query}`,
      source: "DuckDuckGo",
    });
  }

  return results;
}

async function searchDuckDuckGoInstant(
  query: string,
  signal?: AbortSignal
): Promise<WebSearchResult[]> {
  if (isProviderInCooldown("ddg-ia")) return [];
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(
    query
  )}&format=json&no_html=1&skip_disambig=1`;
  const resp = await fetchWithTimeout(url, {}, 4000, signal);
  if (!resp.ok) {
    markProviderRateLimited("ddg-ia", resp.status);
    throw new Error(`DuckDuckGo Instant HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as {
    Heading?: string;
    AbstractText?: string;
    AbstractURL?: string;
    AbstractSource?: string;
    RelatedTopics?: Array<{
      Text?: string;
      FirstURL?: string;
    }>;
  };
  const out: WebSearchResult[] = [];
  if (data.AbstractURL && (data.AbstractText || data.Heading)) {
    out.push({
      title: data.Heading || data.AbstractSource || "Reference",
      url: data.AbstractURL,
      snippet: data.AbstractText || data.Heading || "",
      source: "DuckDuckGo",
    });
  }
  for (const topic of data.RelatedTopics ?? []) {
    if (topic.FirstURL && topic.Text && out.length < 4) {
      out.push({
        title: topic.Text.split(" - ")[0]?.slice(0, 80) || "Web Result",
        url: topic.FirstURL,
        snippet: topic.Text,
        source: "Web",
      });
    }
  }
  return out;
}

async function searchNewsRss(
  query: string,
  lang: "hi" | "en" | "multilingual",
  signal?: AbortSignal
): Promise<WebSearchResult[]> {
  if (isProviderInCooldown("news-rss")) return [];
  const hl = lang === "hi" ? "hi-IN" : "en-IN";
  const gl = lang === "hi" || lang === "multilingual" ? "IN" : "US";
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
    query
  )}&hl=${hl}&gl=${gl}&ceid=${gl}:${hl.split("-")[0]}`;
  const resp = await fetchWithTimeout(
    url,
    { headers: { Accept: "application/rss+xml, application/xml, text/xml" } },
    4500,
    signal
  );
  if (!resp.ok) {
    markProviderRateLimited("news-rss", resp.status);
    throw new Error(`News RSS HTTP ${resp.status}`);
  }
  const xml = await resp.text();
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  const out: WebSearchResult[] = [];
  for (const itemXml of items.slice(0, 4)) {
    const title = stripHtmlTags(
      itemXml.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? ""
    );
    const link = decodeHtmlEntities(
      (itemXml.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? "").trim()
    );
    const pubDateRaw = (
      itemXml.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? ""
    ).trim();
    const sourceName = stripHtmlTags(
      itemXml.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] ?? "News"
    );
    let publishedAt: string | undefined;
    if (pubDateRaw) {
      const parsed = Date.parse(pubDateRaw);
      if (!Number.isNaN(parsed)) {
        publishedAt = new Date(parsed).toISOString().slice(0, 10);
      }
    }
    if (title && /^https?:\/\//i.test(link)) {
      out.push({
        title,
        url: link,
        snippet: `${sourceName}${publishedAt ? ` · Published ${publishedAt}` : ""}`,
        source: "News",
        publishedAt,
      });
    }
  }
  return out;
}

async function searchRedditDiscussions(
  query: string,
  signal?: AbortSignal
): Promise<WebSearchResult[]> {
  if (isProviderInCooldown("reddit")) return [];
  const url = `https://www.reddit.com/search.json?q=${encodeURIComponent(
    query
  )}&sort=relevance&limit=4`;
  const resp = await fetchWithTimeout(url, {}, 4000, signal);
  if (!resp.ok) {
    markProviderRateLimited("reddit", resp.status);
    throw new Error(`Reddit HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as {
    data?: {
      children?: Array<{
        data?: {
          title?: string;
          permalink?: string;
          subreddit?: string;
          score?: number;
          num_comments?: number;
          selftext?: string;
          created_utc?: number;
        };
      }>;
    };
  };
  return (data.data?.children ?? [])
    .map((c) => c.data)
    .filter((d): d is NonNullable<typeof d> => Boolean(d?.title && d?.permalink))
    .slice(0, 3)
    .map((d) => ({
      title: `${d.title} (r/${d.subreddit ?? "reddit"})`,
      url: `https://www.reddit.com${d.permalink}`,
      snippet: `${
        d.selftext ? stripHtmlTags(d.selftext).slice(0, 170) + " · " : ""
      }${d.score ?? 0} upvotes · ${d.num_comments ?? 0} comments`,
      source: "Reddit",
      publishedAt: d.created_utc
        ? new Date(d.created_utc * 1000).toISOString().slice(0, 10)
        : undefined,
    }));
}

async function searchMdnDocs(
  query: string,
  signal?: AbortSignal
): Promise<WebSearchResult[]> {
  if (isProviderInCooldown("mdn")) return [];
  const url = `https://developer.mozilla.org/api/v1/search?q=${encodeURIComponent(
    query
  )}&size=3`;
  const resp = await fetchWithTimeout(url, {}, 4000, signal);
  if (!resp.ok) {
    markProviderRateLimited("mdn", resp.status);
    throw new Error(`MDN HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as {
    documents?: Array<{
      title?: string;
      mdn_url?: string;
      summary?: string;
    }>;
  };
  return (data.documents ?? [])
    .filter((d) => d.title && d.mdn_url)
    .map((d) => ({
      title: `${d.title} — MDN Web Docs`,
      url: `https://developer.mozilla.org${d.mdn_url}`,
      snippet: stripHtmlTags(d.summary || "Official MDN documentation"),
      source: "MDN",
    }));
}

async function searchHackerNews(
  query: string,
  signal?: AbortSignal
): Promise<WebSearchResult[]> {
  if (isProviderInCooldown("hn")) return [];
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(
    query
  )}&hitsPerPage=4&tags=story`;
  const resp = await fetchWithTimeout(url, {}, 4200, signal);
  if (!resp.ok) {
    markProviderRateLimited("hn", resp.status);
    throw new Error(`Hacker News HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as {
    hits?: Array<{
      title?: string;
      url?: string;
      objectID: string;
      points?: number;
      num_comments?: number;
      created_at?: string;
    }>;
  };
  return (data.hits ?? [])
    .filter((h) => h.title)
    .map((h) => ({
      title: h.title!,
      url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
      snippet: `Community discussion · ${h.points ?? 0} points · ${
        h.num_comments ?? 0
      } comments`,
      source: "Hacker News",
      publishedAt: h.created_at ? h.created_at.slice(0, 10) : undefined,
    }));
}

async function searchStackOverflow(
  query: string,
  signal?: AbortSignal
): Promise<WebSearchResult[]> {
  if (isProviderInCooldown("so")) return [];
  const url = `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${encodeURIComponent(
    query
  )}&site=stackoverflow&pagesize=3`;
  const resp = await fetchWithTimeout(url, {}, 4200, signal);
  if (!resp.ok) {
    markProviderRateLimited("so", resp.status);
    throw new Error(`Stack Overflow HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as {
    items?: Array<{
      title?: string;
      link?: string;
      is_answered?: boolean;
      score?: number;
      tags?: string[];
      last_activity_date?: number;
    }>;
  };
  return (data.items ?? [])
    .filter((i) => i.title && i.link)
    .map((i) => ({
      title: stripHtmlTags(i.title!),
      url: i.link!,
      snippet: `${i.is_answered ? "Answered" : "Question"} · Score ${
        i.score ?? 0
      } · Tags: ${(i.tags ?? []).slice(0, 4).join(", ")}`,
      source: "Stack Overflow",
      publishedAt: i.last_activity_date
        ? new Date(i.last_activity_date * 1000).toISOString().slice(0, 10)
        : undefined,
    }));
}

async function searchGitHubRepos(
  query: string,
  signal?: AbortSignal
): Promise<WebSearchResult[]> {
  if (isProviderInCooldown("github")) return [];
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(
    query
  )}&sort=stars&per_page=4`;
  const resp = await fetchWithTimeout(url, {}, 4500, signal);
  if (!resp.ok) {
    markProviderRateLimited("github", resp.status);
    throw new Error(`GitHub HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as {
    items?: Array<{
      full_name?: string;
      html_url?: string;
      description?: string;
      stargazers_count?: number;
      language?: string;
      license?: { spdx_id?: string };
      updated_at?: string;
    }>;
  };
  return (data.items ?? [])
    .filter((r) => r.full_name && r.html_url)
    .map((r) => ({
      title: `${r.full_name} (GitHub)`,
      url: r.html_url!,
      snippet: `${r.description || "Open-source repository"} · ${
        r.language || "Code"
      } · ${(r.stargazers_count ?? 0).toLocaleString()} stars${
        r.license?.spdx_id ? ` · License: ${r.license.spdx_id}` : ""
      }`,
      source: "GitHub",
      publishedAt: r.updated_at ? r.updated_at.slice(0, 10) : undefined,
      updatedAt: r.updated_at ? r.updated_at.slice(0, 10) : undefined,
    }));
}

async function searchArxivPapers(
  query: string,
  signal?: AbortSignal
): Promise<WebSearchResult[]> {
  if (isProviderInCooldown("arxiv")) return [];
  const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(
    query
  )}&start=0&max_results=3`;
  const resp = await fetchWithTimeout(
    url,
    { headers: { Accept: "application/atom+xml" } },
    4500,
    signal
  );
  if (!resp.ok) {
    markProviderRateLimited("arxiv", resp.status);
    throw new Error(`arXiv HTTP ${resp.status}`);
  }
  const xml = await resp.text();
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
  const results: WebSearchResult[] = [];
  for (const entryXml of entries) {
    const title = stripHtmlTags(
      entryXml.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] ?? ""
    );
    const link = (entryXml.match(/<id>([\s\S]*?)<\/id>/)?.[1] ?? "").trim();
    const summary = stripHtmlTags(
      entryXml.match(/<summary[^>]*>([\s\S]*?)<\/summary>/)?.[1] ?? ""
    ).slice(0, 240);
    const published = (
      entryXml.match(/<published>([\s\S]*?)<\/published>/)?.[1] ?? ""
    ).slice(0, 10);
    if (title && /^https?:\/\//i.test(link)) {
      results.push({
        title: `${title} (arXiv)`,
        url: link,
        snippet: summary || "Research preprint on arXiv.",
        source: "arXiv",
        publishedAt: published || undefined,
      });
    }
  }
  return results;
}

async function searchOpenAlexWorks(
  query: string,
  signal?: AbortSignal
): Promise<WebSearchResult[]> {
  if (isProviderInCooldown("openalex")) return [];
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(
    query
  )}&per-page=3`;
  const resp = await fetchWithTimeout(url, {}, 4200, signal);
  if (!resp.ok) {
    markProviderRateLimited("openalex", resp.status);
    throw new Error(`OpenAlex HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as {
    results?: Array<{
      title?: string;
      id?: string;
      doi?: string;
      publication_date?: string;
      cited_by_count?: number;
      primary_location?: {
        source?: { display_name?: string };
        landing_page_url?: string;
      };
    }>;
  };
  return (data.results ?? [])
    .filter((w) => w.title && (w.doi || w.primary_location?.landing_page_url || w.id))
    .map((w) => ({
      title: `${w.title} (Academic Paper)`,
      url: w.primary_location?.landing_page_url || w.doi || w.id!,
      snippet: `${
        w.primary_location?.source?.display_name || "Academic publication"
      } · Cited by ${w.cited_by_count ?? 0}`,
      source: "OpenAlex",
      publishedAt: w.publication_date?.slice(0, 10),
    }));
}

async function searchNpmRegistry(
  query: string,
  signal?: AbortSignal
): Promise<WebSearchResult[]> {
  if (isProviderInCooldown("npm")) return [];
  const url = `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(
    query
  )}&size=3`;
  const resp = await fetchWithTimeout(url, {}, 4000, signal);
  if (!resp.ok) {
    markProviderRateLimited("npm", resp.status);
    throw new Error(`npm Registry HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as {
    objects?: Array<{
      package?: {
        name?: string;
        version?: string;
        description?: string;
        date?: string;
        links?: { npm?: string; homepage?: string };
      };
    }>;
  };
  return (data.objects ?? [])
    .filter((o) => o.package?.name)
    .map((o) => {
      const p = o.package!;
      return {
        title: `${p.name} v${p.version ?? "latest"} (npm)`,
        url:
          p.links?.npm ||
          `https://www.npmjs.com/package/${encodeURIComponent(p.name!)}`,
        snippet: `${
          p.description || "npm JavaScript/TypeScript package"
        } · Free open registry package`,
        source: "npm",
        publishedAt: p.date ? p.date.slice(0, 10) : undefined,
      };
    });
}

async function searchPyPiPackage(
  query: string,
  signal?: AbortSignal
): Promise<WebSearchResult[]> {
  const token = query
    .toLowerCase()
    .replace(/\b(python|pip|package|library|install|compare|best)\b/g, " ")
    .trim()
    .split(/\s+/)[0];
  if (!token || !/^[a-z0-9][a-z0-9._-]{1,40}$/.test(token)) return [];

  const resp = await fetchWithTimeout(
    `https://pypi.org/pypi/${encodeURIComponent(token)}/json`,
    {},
    3500,
    signal
  );
  if (resp.status === 404) return [];
  if (!resp.ok) throw new Error(`PyPI HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    info?: {
      name?: string;
      version?: string;
      summary?: string;
      license?: string;
      project_url?: string;
      package_url?: string;
    };
  };
  if (!data.info?.name) return [];
  return [
    {
      title: `${data.info.name} v${data.info.version ?? "latest"} (PyPI)`,
      url:
        data.info.package_url ||
        `https://pypi.org/project/${encodeURIComponent(data.info.name)}/`,
      snippet: `${data.info.summary || "Python package on PyPI"}${
        data.info.license ? ` · License: ${data.info.license}` : ""
      }`,
      source: "PyPI",
    },
  ];
}

async function searchConnectedTavily(
  query: string,
  signal?: AbortSignal
): Promise<WebSearchResult[]> {
  const rec = getIntegrationRecord("tavily_search");
  const secret = getDecryptedSecret("tavily_search");
  const apiKey =
    rec?.enabled && rec.permissions.readData && secret?.apiKey
      ? secret.apiKey
      : process.env.TAVILY_API_KEY?.trim();
  if (!apiKey) return [];
  const resp = await fetchWithTimeout(
    "https://api.tavily.com/search",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        max_results: 6,
        include_raw_content: false,
      }),
    },
    5000,
    signal
  );
  if (!resp.ok) throw new Error(`Tavily HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    results?: Array<{
      title?: string;
      url?: string;
      content?: string;
      published_date?: string;
    }>;
  };
  return (data.results ?? [])
    .filter((r) => r.title && r.url)
    .map((r) => ({
      title: r.title!,
      url: r.url!,
      snippet: sanitizeUntrustedWebText(r.content ?? "").slice(0, 280),
      source: "Tavily",
      publishedAt: r.published_date ? r.published_date.slice(0, 10) : undefined,
    }));
}

async function searchConnectedBrave(
  query: string,
  signal?: AbortSignal
): Promise<WebSearchResult[]> {
  const rec = getIntegrationRecord("brave_search");
  const secret = getDecryptedSecret("brave_search");
  const apiKey =
    rec?.enabled && rec.permissions.readData && secret?.apiKey
      ? secret.apiKey
      : process.env.BRAVE_SEARCH_API_KEY?.trim();
  if (!apiKey) return [];
  const resp = await fetchWithTimeout(
    `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(
      query
    )}&count=6`,
    { headers: { "X-Subscription-Token": apiKey } },
    5000,
    signal
  );
  if (!resp.ok) throw new Error(`Brave Search HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    web?: {
      results?: Array<{
        title?: string;
        url?: string;
        description?: string;
        page_age?: string;
      }>;
    };
  };
  return (data.web?.results ?? [])
    .filter((r) => r.title && r.url)
    .map((r) => ({
      title: r.title!,
      url: r.url!,
      snippet: sanitizeUntrustedWebText(r.description ?? "").slice(0, 280),
      source: "Brave",
      publishedAt: r.page_age ? r.page_age.slice(0, 10) : undefined,
    }));
}

export async function searchGoogleCustomSearch(
  query: string,
  options?: {
    signal?: AbortSignal;
    start?: number;
    num?: number;
    dateRestrict?: string;
    maxPages?: number;
  }
): Promise<WebSearchResult[]> {
  if (isProviderInCooldown("google-search")) return [];
  const rec = getIntegrationRecord("google_search");
  if (rec && (!rec.enabled || !rec.permissions.readData)) return [];

  const secret = getDecryptedSecret("google_search");
  const apiKey = secret?.apiKey?.trim() || process.env.GOOGLE_SEARCH_API_KEY?.trim();
  const cx = secret?.apiSecret?.trim() || process.env.GOOGLE_SEARCH_CX?.trim();
  // Never assume Google Search API is free or usable without official API key + CX
  if (!apiKey || !cx) return [];

  const perPage = Math.max(1, Math.min(10, options?.num ?? 8));
  const initialStart = Math.max(1, options?.start ?? 1);
  const pagesToFetch = Math.max(1, Math.min(2, options?.maxPages ?? 1));
  const retrievedAt = Date.now();
  const results: WebSearchResult[] = [];

  for (let p = 0; p < pagesToFetch; p++) {
    const startIndex = initialStart + p * perPage;
    if (startIndex > 91) break;
    const url = new URL("https://www.googleapis.com/customsearch/v1");
    url.searchParams.set("key", apiKey);
    url.searchParams.set("cx", cx);
    url.searchParams.set("q", query);
    url.searchParams.set("num", String(perPage));
    if (startIndex > 1) url.searchParams.set("start", String(startIndex));
    if (options?.dateRestrict?.trim()) {
      url.searchParams.set("dateRestrict", options.dateRestrict.trim());
    }

    const resp = await fetchWithTimeout(url.toString(), {}, 5000, options?.signal);
    if (!resp.ok) {
      markProviderRateLimited("google-search", resp.status);
      if (results.length > 0) break;
      throw new Error(`Google Search API HTTP ${resp.status}`);
    }

    const data = (await resp.json()) as {
      items?: Array<{
        title?: string;
        link?: string;
        snippet?: string;
        pagemap?: {
          metatags?: Array<Record<string, string | undefined>>;
        };
      }>;
    };

    const pageItems = (data.items ?? []).filter((r) => r.title && r.link);
    for (const r of pageItems) {
      const meta = r.pagemap?.metatags?.[0] ?? {};
      const rawDate =
        meta["article:published_time"] ||
        meta["og:updated_time"] ||
        meta.date ||
        meta.pubdate ||
        meta.publishdate;
      const publishedAt = rawDate && /^\d{4}-\d{2}-\d{2}/.test(rawDate) ? rawDate.slice(0, 10) : undefined;
      results.push({
        title: sanitizeUntrustedWebText(r.title!),
        url: r.link!,
        snippet: sanitizeUntrustedWebText(r.snippet ?? "").slice(0, 280),
        source: "Google Search",
        publishedAt,
        retrievedAt,
      });
    }

    if (pageItems.length < perPage) break;
  }

  return results;
}

/**
 * Real-time Google Search Grounding via Gemini Interactions API (`{ type: "google_search" }`).
 * Only runs when GEMINI_API_KEY is configured server-side; returns [] honestly otherwise.
 */
export async function searchGeminiGoogleGrounding(
  query: string,
  options?: { signal?: AbortSignal }
): Promise<WebSearchResult[]> {
  if (isProviderInCooldown("gemini-google-search")) return [];
  if (!getGeminiApiKey()) return [];
  const geminiRec = getIntegrationRecord("gemini");
  if (geminiRec && !geminiRec.enabled) return [];

  try {
    const ai = getAiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: `Search the web and provide concise, verified, factual key points with accurate dates and figures for: ${query}`,
      tools: [{ type: "google_search" }],
      store: false,
    });
    if (options?.signal?.aborted) return [];

    const retrievedAt = Date.now();
    const summaryText = sanitizeUntrustedWebText(interaction.output_text ?? "").trim();
    const results: WebSearchResult[] = [];
    const seenUrls = new Set<string>();

    for (const step of interaction.steps ?? []) {
      if (step.type !== "model_output") continue;
      for (const block of step.content ?? []) {
        if (block.type !== "text") continue;
        for (const ann of block.annotations ?? []) {
          if (ann.type === "url_citation" && ann.url && /^https?:\/\//i.test(ann.url)) {
            const cleanUrl = ann.url.split("#")[0];
            if (seenUrls.has(cleanUrl)) continue;
            seenUrls.add(cleanUrl);
            results.push({
              title: sanitizeUntrustedWebText(ann.title || cleanUrl).slice(0, 140),
              url: ann.url,
              snippet: summaryText.slice(0, 280),
              excerpt: summaryText.slice(0, 600),
              source: "Gemini Google Search",
              retrievedAt,
            });
          }
        }
      }
    }
    return results.slice(0, 8);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
      markProviderRateLimited("gemini-google-search", 429);
    }
    throw new Error(`Gemini Google Search grounding failed: ${msg}`);
  }
}

export interface GoogleServiceCatalogEntry {
  id: string;
  name: string;
  category: "search" | "knowledge" | "maps" | "workspace" | "trends" | "translate";
  pricingTier: "free_tier_with_limits" | "paid_quota" | "oauth_free" | "no_official_public_api";
  configured: boolean;
  availableInApp: boolean;
  requirement: string;
  envVars: string[];
  quotaNote: string;
  statusLabel: string;
  docsUrl?: string;
}

/**
 * Honest live status & availability catalog of Google services evaluated for AETHER.
 * Never claims an unconfigured or unofficial service is active.
 */
export function getGoogleServicesCatalog(): GoogleServiceCatalogEntry[] {
  const hasGemini = Boolean(getGeminiApiKey());
  const cseSecret = getDecryptedSecret("google_search");
  const hasCse = Boolean(
    (cseSecret?.apiKey?.trim() || process.env.GOOGLE_SEARCH_API_KEY?.trim()) &&
      (cseSecret?.apiSecret?.trim() || process.env.GOOGLE_SEARCH_CX?.trim())
  );
  const hasKg = Boolean(process.env.GOOGLE_KNOWLEDGE_GRAPH_API_KEY?.trim());
  const hasMaps = Boolean(process.env.GOOGLE_MAPS_API_KEY?.trim());
  const hasTranslate = Boolean(process.env.GOOGLE_TRANSLATE_API_KEY?.trim());
  const calRec = getIntegrationRecord("google_calendar");
  const gmailRec = getIntegrationRecord("gmail_api");
  const hasWorkspace = Boolean(calRec?.connected || gmailRec?.connected);

  return [
    {
      id: "gemini_google_search_grounding",
      name: "Gemini Google Search Grounding",
      category: "search",
      pricingTier: "free_tier_with_limits",
      configured: hasGemini,
      availableInApp: true,
      requirement: "Server-side GEMINI_API_KEY (automatically used by Live Web Search when present).",
      envVars: ["GEMINI_API_KEY"],
      quotaNote: "Free tier available with strict rate/grounding quotas; higher limits require billing.",
      statusLabel: hasGemini ? "Active (Server Key Set)" : "Not Configured (Missing GEMINI_API_KEY)",
      docsUrl: "https://ai.google.dev/gemini-api/docs/grounding",
    },
    {
      id: "google_custom_search",
      name: "Google Custom Search JSON API",
      category: "search",
      pricingTier: "paid_quota",
      configured: hasCse,
      availableInApp: true,
      requirement: "GOOGLE_SEARCH_API_KEY + Programmable Search Engine ID (GOOGLE_SEARCH_CX).",
      envVars: ["GOOGLE_SEARCH_API_KEY", "GOOGLE_SEARCH_CX"],
      quotaNote: "100 queries/day free; $5 per 1,000 additional queries (max 10,000/day).",
      statusLabel: hasCse ? "Configured" : "Not Configured (API Key + CX Required)",
      docsUrl: "https://developers.google.com/custom-search/v1/overview",
    },
    {
      id: "google_knowledge_graph",
      name: "Google Knowledge Graph Search API",
      category: "knowledge",
      pricingTier: "free_tier_with_limits",
      configured: hasKg,
      availableInApp: false,
      requirement: "GOOGLE_KNOWLEDGE_GRAPH_API_KEY from Google Cloud Console.",
      envVars: ["GOOGLE_KNOWLEDGE_GRAPH_API_KEY"],
      quotaNote: "Generous free quota (subject to Google Cloud project limits). Not yet connected.",
      statusLabel: hasKg ? "Key Detected (Adapter Pending)" : "Not Configured",
      docsUrl: "https://developers.google.com/knowledge-graph",
    },
    {
      id: "google_maps_grounding",
      name: "Google Maps & Places Platform",
      category: "maps",
      pricingTier: "paid_quota",
      configured: hasMaps || hasGemini,
      availableInApp: false,
      requirement: "GOOGLE_MAPS_API_KEY (or Gemini Maps Grounding tool with billing enabled).",
      envVars: ["GOOGLE_MAPS_API_KEY"],
      quotaNote: "Requires billing-enabled Cloud project with monthly free usage cap per SKU.",
      statusLabel: hasMaps
        ? "Key Detected (Maps UI Not Enabled)"
        : "Optional · Billing/Key Required",
      docsUrl: "https://developers.google.com/maps/documentation",
    },
    {
      id: "google_translate",
      name: "Google Cloud Translation API",
      category: "translate",
      pricingTier: "paid_quota",
      configured: hasTranslate,
      availableInApp: false,
      requirement: "GOOGLE_TRANSLATE_API_KEY (Cloud Translation Basic/Advanced).",
      envVars: ["GOOGLE_TRANSLATE_API_KEY"],
      quotaNote: "First 500,000 chars/month free on billing-enabled Cloud project.",
      statusLabel: hasTranslate ? "Key Detected (Adapter Pending)" : "Optional · Not Configured",
      docsUrl: "https://cloud.google.com/translate/docs",
    },
    {
      id: "google_workspace",
      name: "Google Workspace (Gmail, Calendar, Drive)",
      category: "workspace",
      pricingTier: "oauth_free",
      configured: hasWorkspace,
      availableInApp: true,
      requirement: "Google OAuth 2.0 client consent inside Plugins & APIs → Google Workspace.",
      envVars: [],
      quotaNote: "Free with user OAuth consent; subject to Google Workspace API rate limits.",
      statusLabel: hasWorkspace ? "Connected via Vault" : "Not Connected (OAuth Required)",
      docsUrl: "https://developers.google.com/workspace",
    },
    {
      id: "google_trends",
      name: "Google Trends",
      category: "trends",
      pricingTier: "no_official_public_api",
      configured: false,
      availableInApp: false,
      requirement: "No official general-availability public REST API (alpha/waitlist only).",
      envVars: [],
      quotaNote: "Skipped intentionally to avoid brittle unofficial scraping.",
      statusLabel: "Unavailable (No Official Public API)",
      docsUrl: "https://trends.google.com/trends/",
    },
  ];
}

export function scoreSourceReliability(
  url: string,
  source: SearchSourceName
): {
  score: number;
  tier: NonNullable<WebSearchResult["reliabilityTier"]>;
  reason: string;
} {
  let hostname = "";
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    hostname = "";
  }

  if (
    source === "arXiv" ||
    source === "OpenAlex" ||
    /\.(edu|gov|ac\.[a-z]{2})$/.test(hostname) ||
    /(arxiv\.org|openalex\.org|nature\.com|ieee\.org|acm\.org|nih\.gov|w3\.org|rfc-editor\.org|who\.int)/.test(
      hostname
    )
  ) {
    return {
      score: 94,
      tier: "Primary / Reference",
      reason: "Academic, standards, or official institutional domain",
    };
  }
  if (
    source === "Wikipedia" ||
    source === "Hindi Wikipedia" ||
    source === "MDN" ||
    /(wikipedia\.org|developer\.mozilla\.org|nodejs\.org|typescriptlang\.org|react\.dev|docs\.python\.org|python\.org|go\.dev|rust-lang\.org|ai\.google\.dev|openai\.com|anthropic\.com|microsoft\.com)/.test(
      hostname
    )
  ) {
    return {
      score: 89,
      tier: "Primary / Reference",
      reason: "Official documentation or reference encyclopedia source",
    };
  }
  if (
    source === "GitHub" ||
    source === "Stack Overflow" ||
    source === "npm" ||
    source === "PyPI" ||
    /(github\.com|stackoverflow\.com|npmjs\.com|pypi\.org|gitlab\.com)/.test(
      hostname
    )
  ) {
    return {
      score: 82,
      tier: "Technical / Verified",
      reason: "Engineering repository, package registry, or technical Q&A source",
    };
  }
  if (source === "Gemini Google Search") {
    return {
      score: 86,
      tier: "Technical / Verified",
      reason: "Google Search grounded citation returned via Gemini Interactions API",
    };
  }
  if (source === "Google Search") {
    return {
      score: 80,
      tier: "Technical / Verified",
      reason: "Official Google Custom Search API indexed web result",
    };
  }
  if (source === "Tavily" || source === "Brave" || source === "News") {
    return {
      score: 77,
      tier: "Technical / Verified",
      reason: "Live indexed web or news publication source",
    };
  }
  if (source === "DuckDuckGo") {
    return {
      score: 74,
      tier: "Technical / Verified",
      reason: "Live indexed organic web result; verify details at source URL",
    };
  }
  if (source === "Hacker News" || source === "Reddit") {
    return {
      score: 68,
      tier: "Community",
      reason: "Community discussion/user review; cross-check linked official docs",
    };
  }
  return {
    score: 63,
    tier: "General Web",
    reason: "General web source; verify claims directly at URL",
  };
}

function computeFreshnessScore(publishedAt?: string): number {
  if (!publishedAt) return 50;
  const ts = Date.parse(publishedAt);
  if (Number.isNaN(ts)) return 50;
  const ageDays = Math.max(0, (Date.now() - ts) / 86_400_000);
  if (ageDays <= 30) return 96;
  if (ageDays <= 180) return 86;
  if (ageDays <= 365) return 75;
  if (ageDays <= 730) return 60;
  return 40;
}

export interface NumericSourceFinding {
  unit: string;
  label: string;
  count: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  spread: number;
  percentDifference: number;
  values: Array<{ value: number; raw: string; sourceTitle: string; url: string }>;
  hasDisagreement: boolean;
  uncertaintyNote: string;
}

export interface NumericAnalysisSummary {
  groups: NumericSourceFinding[];
  highlights: string[];
}

function normalizeNumericValue(rawNum: string): number {
  const cleaned = rawNum.replace(/,/g, "").trim();
  return Number(cleaned);
}

/**
 * Extract comparable currency prices, percentages, and key spec units across multiple
 * web sources and compute exact deterministic statistics (min, max, mean, median, spread, % diff).
 */
export function analyzeNumericFindingsFromSources(
  results: WebSearchResult[]
): NumericAnalysisSummary {
  const buckets = new Map<
    string,
    { label: string; values: Array<{ value: number; raw: string; sourceTitle: string; url: string }> }
  >();

  const addSample = (
    unitKey: string,
    label: string,
    raw: string,
    num: number,
    sourceTitle: string,
    url: string
  ) => {
    if (!Number.isFinite(num) || num <= 0) return;
    // Skip obvious calendar years when captured accidentally
    if (unitKey === "%" && num > 1000) return;
    let bucket = buckets.get(unitKey);
    if (!bucket) {
      bucket = { label, values: [] };
      buckets.set(unitKey, bucket);
    }
    // Keep at most one distinct reading per source per value to avoid double counting snippet + excerpt
    if (
      bucket.values.some(
        (v) => v.sourceTitle === sourceTitle && Math.abs(v.value - num) < 1e-6
      )
    ) {
      return;
    }
    bucket.values.push({ value: num, raw: raw.trim(), sourceTitle, url });
  };

  for (const r of results.slice(0, 8)) {
    const text = `${r.title} ${r.snippet ?? ""} ${r.excerpt ?? ""}`.slice(0, 1400);

    for (const m of text.matchAll(/(?:₹|Rs\.?\s*|INR\s*)([\d,]+(?:\.\d+)?)/gi)) {
      addSample("INR", "INR (₹)", m[0], normalizeNumericValue(m[1]), r.title, r.url);
    }
    for (const m of text.matchAll(/(?:\$|USD\s*)([\d,]+(?:\.\d+)?)/gi)) {
      addSample("USD", "USD ($)", m[0], normalizeNumericValue(m[1]), r.title, r.url);
    }
    for (const m of text.matchAll(/(?:€|EUR\s*)([\d,]+(?:\.\d+)?)/gi)) {
      addSample("EUR", "EUR (€)", m[0], normalizeNumericValue(m[1]), r.title, r.url);
    }
    for (const m of text.matchAll(/\b(\d+(?:\.\d+)?)\s*%/g)) {
      addSample("%", "Percentage (%)", m[0], normalizeNumericValue(m[1]), r.title, r.url);
    }
    for (const m of text.matchAll(/\b(\d+(?:\.\d+)?)\s*(GB|TB|mAh|Hz|W|km|kg)\b/gi)) {
      const unit = m[2].toUpperCase() === "MAH" ? "mAh" : m[2].toUpperCase() === "HZ" ? "Hz" : m[2].toUpperCase() === "KM" ? "km" : m[2].toUpperCase() === "KG" ? "kg" : m[2].toUpperCase();
      addSample(unit, `Spec (${unit})`, m[0], normalizeNumericValue(m[1]), r.title, r.url);
    }
  }

  const groups: NumericSourceFinding[] = [];
  const highlights: string[] = [];

  for (const [unit, bucket] of buckets.entries()) {
    const distinctSources = new Set(bucket.values.map((v) => v.sourceTitle));
    if (bucket.values.length < 2 || distinctSources.size < 2) continue;
    const sortedVals = bucket.values.map((v) => v.value).sort((a, b) => a - b);
    const min = sortedVals[0];
    const max = sortedVals[sortedVals.length - 1];
    const mean = sortedVals.reduce((acc, v) => acc + v, 0) / sortedVals.length;
    const mid = Math.floor(sortedVals.length / 2);
    const median =
      sortedVals.length % 2 === 0
        ? (sortedVals[mid - 1] + sortedVals[mid]) / 2
        : sortedVals[mid];
    const spread = max - min;
    const percentDifference = min > 0 ? (spread / min) * 100 : 0;
    const hasDisagreement = spread > 0 && percentDifference >= 5;
    const uncertaintyNote =
      distinctSources.size < 3
        ? "Small sample across 2 sources — treat average/range as indicative, not final market consensus."
        : hasDisagreement
        ? "Noticeable variance across sources — verify variant, region, or date before deciding."
        : "Figures align closely across retrieved sources.";

    const fmt = (n: number) =>
      unit === "INR" || unit === "USD" || unit === "EUR"
        ? Number(n.toFixed(2)).toLocaleString("en-IN")
        : String(Number(n.toFixed(2)));

    groups.push({
      unit,
      label: bucket.label,
      count: bucket.values.length,
      min: Number(min.toFixed(4)),
      max: Number(max.toFixed(4)),
      mean: Number(mean.toFixed(4)),
      median: Number(median.toFixed(4)),
      spread: Number(spread.toFixed(4)),
      percentDifference: Number(percentDifference.toFixed(2)),
      values: bucket.values.slice(0, 6),
      hasDisagreement,
      uncertaintyNote,
    });

    if (spread > 0) {
      highlights.push(
        `${bucket.label}: range ${fmt(min)}–${fmt(max)} (avg ${fmt(mean)}, median ${fmt(median)}, diff ${Number(percentDifference.toFixed(1))}%) across ${distinctSources.size} sources.`
      );
    } else {
      highlights.push(
        `${bucket.label}: consistent value ${fmt(min)} across ${distinctSources.size} sources.`
      );
    }
  }

  return { groups, highlights };
}

export function detectSourceConflicts(results: WebSearchResult[]): string[] {
  const notes: string[] = [];
  const yearMentions = new Map<string, number>();
  let positiveSignals = 0;
  let negativeSignals = 0;
  let staleCount = 0;

  const currentYear = new Date().getFullYear();

  for (const r of results) {
    const years =
      `${r.snippet} ${r.publishedAt ?? ""}`.match(/\b(201[6-9]|202[0-9])\b/g) ??
      [];
    for (const y of years) {
      yearMentions.set(y, (yearMentions.get(y) ?? 0) + 1);
    }
    if (r.publishedAt) {
      const yr = Number(r.publishedAt.slice(0, 4));
      if (Number.isFinite(yr) && currentYear - yr >= 3) {
        staleCount++;
      }
    }
    const lower = `${r.title} ${r.snippet} ${r.excerpt ?? ""}`.toLowerCase();
    if (
      /\b(deprecated|discontinued|failed|vulnerable|warning|broken|outdated|scam|unverified|rumor)\b/.test(
        lower
      )
    ) {
      negativeSignals++;
    }
    if (
      /\b(recommended|stable|official|verified|production|standard)\b/.test(
        lower
      )
    ) {
      positiveSignals++;
    }
  }

  // Detect actual numeric disagreements across comparable units/currencies
  const numericSummary = analyzeNumericFindingsFromSources(results);
  for (const grp of numericSummary.groups) {
    if (!grp.hasDisagreement) continue;
    const samplePairs = grp.values
      .slice(0, 3)
      .map((v) => `${v.raw} (${v.sourceTitle})`)
      .join(" vs ");
    notes.push(
      `Numeric discrepancy in ${grp.label}: ${samplePairs} (spread ${grp.spread}, ${grp.percentDifference}% difference).`
    );
  }

  if (yearMentions.size >= 3) {
    notes.push(
      `Sources reference multiple timelines (${[...yearMentions.keys()]
        .sort()
        .join(", ")}); verify dates on cited links.`
    );
  }
  if (staleCount >= 2 && staleCount >= Math.ceil(results.length / 2)) {
    notes.push(
      `Several retrieved results are from earlier years; check linked official pages for recent updates.`
    );
  }
  if (positiveSignals > 0 && negativeSignals > 0) {
    notes.push(
      "Sources contain mixed recommendations and deprecation/warning signals; check version compatibility before acting."
    );
  }
  return notes;
}

function summarizeFreshness(results: WebSearchResult[]): string {
  const dated = results
    .map((r) => r.publishedAt ?? r.updatedAt)
    .filter((d): d is string => Boolean(d))
    .sort()
    .reverse();
  if (dated.length === 0) {
    return "Publication timestamps were not exposed by all retrieved sources; open cited links to verify recency.";
  }
  return `Latest retrieved timestamp: ${dated[0]} (${dated.length}/${results.length} source(s) include dates).`;
}

export function buildStructuredResearchReport(
  response: LiveSearchResponse
): ResearchReportSummary {
  const scored = response.results
    .map((item) => {
      if (item.reliabilityScore !== undefined && item.reliabilityTier) {
        return item;
      }
      const rel = scoreSourceReliability(item.url, item.source);
      return {
        ...item,
        reliabilityScore: rel.score,
        reliabilityTier: rel.tier,
        reliabilityReason: rel.reason,
        freshnessScore: computeFreshnessScore(item.publishedAt ?? item.updatedAt),
      };
    })
    .sort(
      (a, b) =>
        (b.reliabilityScore ?? 0) * 0.75 +
        (b.freshnessScore ?? 50) * 0.25 -
        ((a.reliabilityScore ?? 0) * 0.75 + (a.freshnessScore ?? 50) * 0.25)
    );

  const avg =
    scored.length > 0
      ? Math.round(
          scored.reduce((acc, s) => acc + (s.reliabilityScore ?? 60), 0) /
            scored.length
        )
      : 0;

  const gaps: string[] = [];
  if (scored.length === 0) {
    gaps.push(
      "No external search results were returned; offline or provider-unreachable state."
    );
  } else {
    if (!scored.some((s) => (s.reliabilityScore ?? 0) >= 85)) {
      gaps.push(
        "No primary/official documentation domain appeared in top results; verify against official docs."
      );
    }
    if (scored.length < 3) {
      gaps.push(
        "Limited number of independent sources found for cross-verification."
      );
    }
  }

  let confidenceScore = scored.length > 0 ? Math.round(avg * 0.85 + Math.min(15, scored.length * 2)) : 20;
  if (response.conflictNotes.length > 0) confidenceScore -= 10;
  confidenceScore = Math.max(15, Math.min(96, confidenceScore));
  const confidenceLabel: ResearchReportSummary["confidenceLabel"] =
    confidenceScore >= 78
      ? "High"
      : confidenceScore >= 55
      ? "Moderate"
      : "Uncertain";

  return {
    query: response.query,
    intent: response.intent,
    language: response.language,
    subQueries: response.subQueries,
    fetchedAt: response.fetchedAt,
    totalSources: scored.length,
    averageReliability: avg,
    confidenceScore,
    confidenceLabel,
    freshnessSummary: summarizeFreshness(scored),
    verifiedFindings: scored.slice(0, 6).map((s) => ({
      claim:
        s.keyFacts && s.keyFacts.length > 0
          ? s.keyFacts[0]
          : s.excerpt
          ? `${s.snippet} — ${s.excerpt.slice(0, 140)}`
          : s.snippet || s.title,
      sourceTitle: s.title,
      url: s.url,
      reliabilityScore: s.reliabilityScore ?? 60,
      publishedAt: s.publishedAt ?? s.updatedAt,
    })),
    conflicts: response.conflictNotes,
    knowledgeGaps: gaps,
    sources: scored,
    errors: response.errors,
  };
}

const QUERY_STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "that",
  "this",
  "what",
  "which",
  "who",
  "how",
  "why",
  "when",
  "where",
  "versus",
  "compare",
  "comparison",
  "compared",
  "between",
  "best",
  "top",
  "good",
  "better",
  "free",
  "open",
  "source",
  "option",
  "options",
  "alternative",
  "alternatives",
  "recommend",
  "recommendation",
  "pricing",
  "price",
  "features",
  "feature",
  "documentation",
  "docs",
  "official",
  "review",
  "reviews",
  "pros",
  "cons",
  "latest",
  "recent",
  "new",
  "today",
  "current",
  "update",
  "release",
  "guide",
  "tutorial",
  "hai",
  "hain",
  "he",
  "kay",
  "kye",
  "kese",
  "kaun",
  "konsa",
  "kaunsa",
  "behtar",
  "sabse",
  "achha",
  "accha",
  "batao",
  "kya",
  "kaise",
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function extractCoreQueryTerms(query: string): {
  coreTerms: string[];
  comparedEntities: string[];
} {
  const lower = query.toLowerCase();
  const vsMatch = lower.match(
    /^(.{2,60}?)\s+(?:vs\.?|versus|compared to)\s+(.{2,60}?)(?:\s+(?:for|in|which|what|on)\b.*)?$/i
  );

  const tokenize = (text: string) =>
    text
      .toLowerCase()
      .split(/[^a-z0-9\u0900-\u097F]+/)
      .filter((w) => w.length >= 2 && !QUERY_STOPWORDS.has(w) && !/^\d{4}$/.test(w));

  const comparedEntities: string[] = [];
  if (vsMatch) {
    const left = tokenize(vsMatch[1]);
    const right = tokenize(vsMatch[2]);
    if (left.length > 0) comparedEntities.push(...left.slice(0, 2));
    if (right.length > 0) comparedEntities.push(...right.slice(0, 2));
  }

  const coreTerms = [...new Set(tokenize(lower))];
  return {
    coreTerms,
    comparedEntities: [...new Set(comparedEntities)],
  };
}

function countTermMatches(haystack: string, terms: string[]): number {
  let hits = 0;
  for (const term of terms) {
    const wordRe = new RegExp(`(^|[^a-z0-9])${escapeRegex(term)}([^a-z0-9]|$)`, "i");
    if (wordRe.test(haystack)) {
      hits += 1.5;
    } else if (haystack.includes(term)) {
      hits += 0.75;
    }
  }
  return hits;
}

function canonicalOptionKey(title: string): string {
  let clean = title
    .replace(/\s*\((github|npm|pypi|stack overflow|wiki|wikipedia|arxiv|academic paper)\)\s*$/i, "")
    .replace(/\s+v\d+[a-z0-9._-]*$/i, "")
    .replace(/\s*[—–|-]\s*(wikipedia|official.*|documentation|docs|npm|pypi).*$/i, "")
    .trim();
  if (/^[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(clean)) {
    clean = clean.split("/")[1] || clean;
  }
  return clean.toLowerCase().replace(/[^a-z0-9\u0900-\u097F]+/g, "");
}

export function rankSearchResults(
  results: WebSearchResult[],
  query: string,
  freshRequested: boolean
): WebSearchResult[] {
  const { coreTerms, comparedEntities } = extractCoreQueryTerms(query);
  const entitySet = comparedEntities.length >= 2 ? comparedEntities : coreTerms;
  const intent = classifySearchIntent(query);
  const isTechIntent =
    intent === "software" ||
    intent === "code_repo" ||
    intent === "ai_tool" ||
    intent === "cybersecurity";

  return results
    .map((item) => {
      const titleLower = item.title.toLowerCase();
      const urlLower = item.url.toLowerCase();
      const snippetLower = item.snippet.toLowerCase();
      const cleanEntity = canonicalOptionKey(item.title);

      const titleMatches = countTermMatches(titleLower, coreTerms);
      const urlMatches = countTermMatches(urlLower, coreTerms);
      const snippetMatches = countTermMatches(snippetLower, coreTerms);
      const comparedTitleMatches =
        comparedEntities.length >= 2
          ? countTermMatches(titleLower, comparedEntities)
          : 0;

      const exactEntityBonus = entitySet.some(
        (t) => cleanEntity === t.replace(/[^a-z0-9\u0900-\u097F]/g, "")
      )
        ? 26
        : 0;

      const titleBoost = Math.min(34, titleMatches * 14);
      const urlBoost = Math.min(14, urlMatches * 6);
      const snippetBoost = Math.min(12, snippetMatches * 3);
      const comparedBonus =
        comparedTitleMatches > 0 ? Math.min(16, comparedTitleMatches * 9) : 0;

      // Penalize tangential pages whose title and URL contain none of the core query entities
      const offTopicPenalty =
        entitySet.length > 0 && titleMatches === 0 && urlMatches === 0 ? -28 : 0;

      // Penalize non-technical Wikipedia homonyms (e.g., "Vite" wine/place/film) on software/code queries
      const hasTechContext =
        /\b(software|javascript|typescript|react|framework|library|bundler|tool|compiler|api|code|open[- ]source|programming|model|ai|app|web|browser|package|cli|runtime|server)\b/.test(
          `${titleLower} ${snippetLower}`
        );
      const homonymPenalty =
        isTechIntent &&
        (item.source === "Wikipedia" || item.source === "Hindi Wikipedia") &&
        !hasTechContext &&
        snippetMatches < 2
          ? -24
          : 0;

      const freshnessBoost = freshRequested
        ? ((item.freshnessScore ?? 50) - 50) * 0.25
        : 0;

      const totalRank =
        (item.reliabilityScore ?? 62) * 0.72 +
        exactEntityBonus +
        titleBoost +
        urlBoost +
        snippetBoost +
        comparedBonus +
        offTopicPenalty +
        homonymPenalty +
        freshnessBoost;

      return { item, totalRank };
    })
    .sort((a, b) => b.totalRank - a.totalRank)
    .map((x) => x.item);
}

function extractOptionFromResult(
  res: WebSearchResult,
  query: string
): OptionComparisonItem {
  const fullText = `${res.title} ${res.snippet} ${res.excerpt ?? ""} ${(
    res.keyFacts ?? []
  ).join(" ")}`;
  const text = fullText.toLowerCase();
  const isOpenSource =
    res.source === "GitHub" ||
    res.source === "npm" ||
    res.source === "PyPI" ||
    /\b(open[- ]source|mit|apache|gpl|bsd|isc|mozilla public)\b/.test(text);

  let pricingCue = "Check official page for pricing";
  let freeVsPaidLimits = "Not explicitly specified in snippet";

  const priceMention = fullText.match(/(?:[$₹€£]\s?\d[\d,.]*(?:\s*\/\s*(?:mo|month|yr|year|user))?)/i);
  if (
    (/\bfree\b|\bopen[- ]source\b|\bcommunity edition\b|\bno cost\b/.test(text) ||
      res.source === "GitHub" ||
      res.source === "npm" ||
      res.source === "PyPI") &&
    /\b(pro|enterprise|paid|tier|cloud|hosted|subscription|credit)\b/.test(text)
  ) {
    pricingCue = priceMention
      ? `Freemium / Paid from ${priceMention[0]} + Free tier`
      : "Free / Open-source with paid cloud or Pro tier";
    freeVsPaidLimits =
      "Free or self-hosted tier available; commercial limits or hosted features require paid plan";
  } else if (
    /\bfree\b|\bopen[- ]source\b|\bcommunity edition\b/.test(text) ||
    res.source === "GitHub" ||
    res.source === "npm" ||
    res.source === "PyPI"
  ) {
    pricingCue = "Free / Open-source";
    freeVsPaidLimits = "No license fee reported in retrieved source";
  } else if (
    priceMention ||
    /\bfreemium\b|\bpaid\b|\bpricing\b|\bsubscription\b|\benterprise\b/.test(
      text
    )
  ) {
    pricingCue = priceMention
      ? `Commercial (${priceMention[0]} noted)`
      : "Commercial / Paid plan noted";
    freeVsPaidLimits =
      "Commercial pricing or plan caps apply — check official pricing page";
  }

  const licenseMatch = fullText.match(/License:\s*([A-Za-z0-9._-]+)/i);
  const licenseOrOpenSource = licenseMatch
    ? licenseMatch[1]
    : isOpenSource
    ? "Open-source / Public package"
    : "Proprietary / Check source page";

  const performanceCue =
    /\b(fast|speed|lightweight|low[- ]latency|benchmark|throughput|rust|c\+\+|simd|native|high[- ]performance)\b/.test(
      text
    )
      ? "Source highlights speed, low latency, or resource efficiency"
      : "Standard performance profile (no benchmark figures extracted)";

  const securityPrivacyCue =
    /\b(self[- ]hosted|local|offline|privacy|e2ee|encrypted|zero[- ]knowledge|soc2|gdpr|open[- ]source|audit)\b/.test(
      text
    )
      ? "Supports self-hosting, encryption, or verifiable privacy/security signals"
      : "Review vendor privacy & security policy at official URL";

  const compatibilityCue =
    /\b(cross[- ]platform|windows|macos|linux|android|ios|web|browser|typescript|python|docker|rest api)\b/.test(
      text
    )
      ? "Multi-platform / ecosystem compatibility mentioned"
      : "Check platform & runtime compatibility";

  const maintenanceCue = res.publishedAt
    ? `Updated / published ${res.publishedAt}`
    : res.source === "GitHub"
    ? "Active GitHub repository metadata"
    : "Verify latest release date at URL";

  const userFeedbackCue =
    res.source === "Reddit" || res.source === "Hacker News" || res.source === "Stack Overflow"
      ? res.snippet.slice(0, 120)
      : /\b(stars|popular|adoption|downloads|widely used)\b/.test(text)
      ? "Active community adoption signal present"
      : "Verify independent reviews at URL";

  const pros: string[] = [
    `${res.source} source (${res.reliabilityTier ?? "Web"} · ${res.reliabilityScore ?? 65}/100)`,
  ];
  if (
    /\bfast|lightweight|performance|low[- ]latency|efficient|rust|c\+\+\b/.test(
      text
    )
  ) {
    pros.push("Performance or efficiency emphasized in source");
  }
  if (isOpenSource) {
    pros.push(`Open-source / inspectable (${licenseOrOpenSource})`);
  }
  if (
    /\bpopular|stars|official|verified|documented|answered|maintained\b/.test(
      text
    )
  ) {
    pros.push("Strong adoption or official documentation signal");
  }

  const caveats: string[] = [];
  if (/\bdeprecated|outdated|archived|beta|experimental|legacy\b/.test(text)) {
    caveats.push(
      "Contains beta, experimental, or deprecation cue — verify active maintenance"
    );
  }
  if (/\bcomplex|steep learning curve|heavy|memory|paid only|rate limit\b/.test(text)) {
    caveats.push("May have setup complexity, resource usage, or plan limits");
  }
  if (caveats.length === 0) {
    caveats.push(
      "Verify exact pricing, limits, and compatibility on the official page"
    );
  }

  // Fit score combines reliability, freshness, exact entity match, and snippet overlap
  const { coreTerms, comparedEntities } = extractCoreQueryTerms(query);
  const entitySet = comparedEntities.length >= 2 ? comparedEntities : coreTerms;
  const titleLower = res.title.toLowerCase();
  const urlLower = res.url.toLowerCase();
  const cleanEntity = canonicalOptionKey(res.title);
  const titleHits = countTermMatches(titleLower, coreTerms);
  const urlHits = countTermMatches(urlLower, coreTerms);
  const snippetHits = countTermMatches(text, coreTerms);
  const comparedTitleHits =
    comparedEntities.length >= 2
      ? countTermMatches(titleLower, comparedEntities)
      : 0;
  const exactEntityBonus = entitySet.some(
    (t) => cleanEntity === t.replace(/[^a-z0-9\u0900-\u097F]/g, "")
  )
    ? 24
    : 0;
  const offTopicPenalty =
    coreTerms.length > 0 && titleHits === 0 && urlHits === 0 ? -28 : 0;
  // Q&A troubleshooting threads (e.g. Stack Overflow errors) are supporting evidence, not option picks
  const qaDiscussionPenalty =
    res.source === "Stack Overflow" || res.source === "Reddit" || res.source === "Hacker News"
      ? -22
      : 0;

  const freshness = res.freshnessScore ?? computeFreshnessScore(res.publishedAt);
  const fitScore = Math.max(
    1,
    Math.round(
      (res.reliabilityScore ?? 65) * 0.4 +
        freshness * 0.14 +
        exactEntityBonus +
        Math.min(28, titleHits * 12) +
        Math.min(12, urlHits * 6) +
        Math.min(10, snippetHits * 2.5) +
        (comparedTitleHits > 0 ? 10 : 0) +
        offTopicPenalty +
        qaDiscussionPenalty
    )
  );

  return {
    title: res.title,
    url: res.url,
    source: res.source,
    summary: res.keyFacts?.length
      ? `${res.snippet} — ${res.keyFacts[0]}`
      : res.excerpt
      ? `${res.snippet} — ${res.excerpt.slice(0, 160)}`
      : res.snippet,
    pricingCue,
    freeVsPaidLimits,
    licenseOrOpenSource,
    performanceCue,
    securityPrivacyCue,
    compatibilityCue,
    maintenanceCue,
    userFeedbackCue,
    reliabilityScore: res.reliabilityScore ?? 65,
    publishedAt: res.publishedAt ?? res.updatedAt,
    pros,
    caveats,
    fitScore,
  };
}

export async function compareAndRecommendOptions(
  rawQuery: string,
  options?: { deepRead?: boolean; bypassCache?: boolean; signal?: AbortSignal }
): Promise<OptionComparisonReport> {
  const live = await performLiveWebSearch(rawQuery, {
    signal: options?.signal,
    bypassCache: options?.bypassCache,
    readTopPages: options?.deepRead ?? true,
  });

  // Prefer primary software/tool/doc candidates over Q&A/forum threads when >= 2 exist
  const nonForumResults = live.results.filter(
    (r) =>
      r.source !== "Stack Overflow" &&
      r.source !== "Reddit" &&
      r.source !== "Hacker News" &&
      r.source !== "News"
  );
  const candidatePool =
    nonForumResults.length >= 2 ? nonForumResults : live.results;

  const scoredOptions = candidatePool
    .slice(0, 14)
    .map((r) => extractOptionFromResult(r, live.query))
    .sort((a, b) => b.fitScore - a.fitScore);

  // Deduplicate multiple listings of the exact same package/repo (e.g. Vite GitHub + Vite npm + Vite Wiki)
  // whenever we still have >= 2 distinct options to compare.
  const dedupedMap = new Map<string, OptionComparisonItem>();
  for (const opt of scoredOptions) {
    const key = canonicalOptionKey(opt.title) || opt.url;
    if (!dedupedMap.has(key)) {
      dedupedMap.set(key, opt);
    }
  }
  const dedupedItems =
    dedupedMap.size >= 2 ? [...dedupedMap.values()] : scoredOptions;

  // When explicit A vs B comparison entities exist, ensure each compared entity gets top representation
  const { comparedEntities } = extractCoreQueryTerms(live.query);
  let items = dedupedItems;
  if (comparedEntities.length >= 2) {
    const picked: OptionComparisonItem[] = [];
    const pickedUrls = new Set<string>();
    for (const entity of comparedEntities) {
      const match = dedupedItems.find(
        (o) =>
          !pickedUrls.has(o.url) &&
          (canonicalOptionKey(o.title) === entity ||
            o.title.toLowerCase().includes(entity))
      );
      if (match) {
        picked.push(match);
        pickedUrls.add(match.url);
      }
    }
    if (picked.length >= 2) {
      items = [
        ...picked.sort((a, b) => b.fitScore - a.fitScore),
        ...dedupedItems.filter((o) => !pickedUrls.has(o.url)),
      ];
    }
  }

  const isRecommendationRelevant =
    isComparisonOrRecommendationQuery(live.query) ||
    ["software", "ai_tool", "code_repo", "product", "gaming"].includes(
      live.intent
    );

  const isFreeCandidate = (o: OptionComparisonItem) =>
    /free|open[- ]source/i.test(`${o.pricingCue} ${o.licenseOrOpenSource}`);
  const isPerfCandidate = (o: OptionComparisonItem) =>
    o.pros.some((p) => /performance/i.test(p)) ||
    /\b(fast|speed|lightweight|benchmark|rust|native|low[- ]latency)\b/i.test(
      `${o.summary} ${o.performanceCue}`
    );

  const bestOverall = items[0] ?? null;

  const bestFree =
    items.find((o) => o.url !== bestOverall?.url && isFreeCandidate(o)) ??
    items.find(isFreeCandidate) ??
    null;

  const bestPerformance =
    items.find(
      (o) =>
        o.url !== bestOverall?.url &&
        o.url !== bestFree?.url &&
        isPerfCandidate(o)
    ) ??
    items.find((o) => o.url !== bestOverall?.url && isPerfCandidate(o)) ??
    items.find(isPerfCandidate) ??
    null;

  const bestValue =
    items.find(
      (o) =>
        o.url !== bestOverall?.url &&
        o.url !== bestFree?.url &&
        o.url !== bestPerformance?.url &&
        (/freemium|free|open[- ]source/i.test(o.pricingCue) ||
          o.reliabilityScore >= 75)
    ) ??
    items.find(
      (o) =>
        o.url !== bestOverall?.url &&
        (/freemium|free|open[- ]source/i.test(o.pricingCue) ||
          o.reliabilityScore >= 75)
    ) ??
    null;

  const usedUrls = new Set(
    [
      bestOverall?.url,
      bestFree?.url,
      bestPerformance?.url,
      bestValue?.url,
    ].filter(Boolean)
  );
  const bestAlternative =
    items.find((o) => !usedUrls.has(o.url)) ??
    items.find((o) => o.url !== bestOverall?.url) ??
    null;

  return {
    query: live.query,
    intent: live.intent,
    isRecommendationRelevant,
    fetchedAt: live.fetchedAt,
    subQueries: live.subQueries,
    options: items.slice(0, 8),
    recommendations: isRecommendationRelevant
      ? {
          bestOverall,
          bestFree,
          bestPerformance,
          bestValue,
          bestAlternative,
        }
      : {
          bestOverall,
          bestFree: null,
          bestPerformance: null,
          bestValue: null,
          bestAlternative:
            items.find((o) => o.url !== bestOverall?.url) ?? null,
        },
    conflictNotes: live.conflictNotes,
    errors: live.errors,
    disclaimer:
      "Recommendations are grounded strictly in retrieved public sources and live webpage checks without fabricated prices, specs, or benchmarks. Verify final terms on official links.",
  };
}

export interface PerformLiveSearchOptions {
  signal?: AbortSignal;
  bypassCache?: boolean;
  readTopPages?: boolean;
  maxSubQueries?: number;
  page?: number;
  dateRestrict?: string;
  maxGooglePages?: number;
  forceOffline?: boolean;
}

export async function performLiveWebSearch(
  rawQuery: string,
  signalOrOptions?: AbortSignal | PerformLiveSearchOptions
): Promise<LiveSearchResponse> {
  const opts: PerformLiveSearchOptions =
    signalOrOptions && "aborted" in signalOrOptions
      ? { signal: signalOrOptions }
      : (signalOrOptions ?? {});

  const query = normalizeSearchQuery(rawQuery) || rawQuery.trim();
  const isDefinition = isSimpleDefinitionQuery(rawQuery);
  const intent = classifySearchIntent(rawQuery);
  const language = detectQueryLanguage(rawQuery);
  const freshRequested = opts.bypassCache || isFreshSearchRequested(query);

  if (opts.forceOffline || getServerOperatingMode() === "offline") {
    return {
      query,
      intent,
      language,
      subQueries: [],
      providersQueried: [],
      providersSucceeded: [],
      results: [],
      errors: ["Offline mode is active: external live web search is blocked."],
      conflictNotes: [],
      cacheHit: false,
      fetchedAt: Date.now(),
    };
  }

  if (!query) {
    return {
      query: "",
      intent,
      language,
      subQueries: [],
      providersQueried: [],
      providersSucceeded: [],
      results: [],
      errors: ["Search query cannot be empty."],
      conflictNotes: [],
      cacheHit: false,
      fetchedAt: Date.now(),
    };
  }

  const pageNum = Math.max(1, opts.page ?? 1);
  const cacheKey = `${query.toLowerCase()}::p${pageNum}::${opts.dateRestrict ?? ""}::${opts.readTopPages ? "deep" : "std"}`;
  if (!freshRequested) {
    const cached = searchCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      recordSearchHistory(query, intent, cached.response.results.length);
      return {
        ...cached.response,
        cacheHit: true,
      };
    }
  }

  const subQueries = decomposeSearchQueries(query, intent).slice(
    0,
    opts.maxSubQueries ?? 3
  );
  const primaryQuery = subQueries[0] ?? query;

  interface NamedProviderTask {
    provider: string;
    subQuery: string;
    promise: Promise<WebSearchResult[]>;
  }

  const tasks: NamedProviderTask[] = [];
  const addTask = (
    provider: string,
    subQuery: string,
    promise: Promise<WebSearchResult[]>
  ) => {
    tasks.push({ provider, subQuery, promise });
  };

  // Run real-time Gemini Google Search Grounding (when GEMINI_API_KEY is configured) + Custom Search + broad independent engines
  const googleStart = (pageNum - 1) * 8 + 1;
  if (getGeminiApiKey()) {
    addTask(
      "Gemini Google Search",
      primaryQuery,
      searchGeminiGoogleGrounding(rawQuery.trim(), { signal: opts.signal })
    );
  }
  addTask(
    "Google Search",
    primaryQuery,
    searchGoogleCustomSearch(primaryQuery, {
      signal: opts.signal,
      start: googleStart,
      dateRestrict: opts.dateRestrict,
      maxPages: opts.maxGooglePages ?? (opts.readTopPages ? 2 : 1),
    })
  );
  addTask(
    "Tavily",
    primaryQuery,
    searchConnectedTavily(primaryQuery, opts.signal)
  );
  addTask("Brave", primaryQuery, searchConnectedBrave(primaryQuery, opts.signal));
  addTask(
    "DuckDuckGo Web",
    primaryQuery,
    searchDuckDuckGoHtml(primaryQuery, opts.signal)
  );
  const cleanEntityQuery =
    primaryQuery
      .replace(
        /^(what\s+is|what\s+are|who\s+is|define|definition\s+of|meaning\s+of|explain|tell\s+me\s+about)\s+(an?\s+|the\s+)?/i,
        ""
      )
      .replace(/[?!.,]+$/g, "")
      .trim() || primaryQuery;

  addTask(
    "DuckDuckGo Instant",
    cleanEntityQuery,
    searchDuckDuckGoInstant(cleanEntityQuery, opts.signal)
  );
  addTask(
    "Wikipedia (EN)",
    cleanEntityQuery,
    searchWikipedia(cleanEntityQuery, "en", opts.signal)
  );

  if (language === "hi" || language === "multilingual") {
    addTask(
      "Wikipedia (HI)",
      cleanEntityQuery,
      searchWikipedia(cleanEntityQuery, "hi", opts.signal)
    );
  }

  if (
    intent === "news" ||
    intent === "business" ||
    intent === "cybersecurity" ||
    intent === "ai_tool" ||
    freshRequested
  ) {
    addTask(
      "News RSS",
      primaryQuery,
      searchNewsRss(primaryQuery, language, opts.signal)
    );
  }

  if (!isDefinition) {
    if (
      intent === "software" ||
      intent === "code_repo" ||
      intent === "ai_tool" ||
      intent === "tutorial" ||
      intent === "cybersecurity"
    ) {
      addTask(
        "GitHub",
        primaryQuery,
        searchGitHubRepos(primaryQuery, opts.signal)
      );
      addTask(
        "Stack Overflow",
        primaryQuery,
        searchStackOverflow(primaryQuery, opts.signal)
      );
      addTask(
        "npm Registry",
        primaryQuery,
        searchNpmRegistry(primaryQuery, opts.signal)
      );
      if (
        /\b(html|css|js|javascript|typescript|dom|web api|fetch|browser|mdn)\b/i.test(
          primaryQuery
        )
      ) {
        addTask(
          "MDN Web Docs",
          primaryQuery,
          searchMdnDocs(primaryQuery, opts.signal)
        );
      }
      if (intent === "code_repo" || /\b(python|pip)\b/i.test(primaryQuery)) {
        addTask("PyPI", primaryQuery, searchPyPiPackage(primaryQuery, opts.signal));
      }
    } else {
      // Still include GitHub for broad technical awareness when not a simple definition question
      addTask(
        "GitHub",
        primaryQuery,
        searchGitHubRepos(primaryQuery, opts.signal)
      );
    }

    addTask(
      "Hacker News",
      primaryQuery,
      searchHackerNews(primaryQuery, opts.signal)
    );
  }

  if (
    !isDefinition &&
    (intent === "product" ||
      intent === "software" ||
      intent === "gaming" ||
      intent === "ai_tool" ||
      isComparisonOrRecommendationQuery(primaryQuery))
  ) {
    addTask(
      "Reddit",
      primaryQuery,
      searchRedditDiscussions(primaryQuery, opts.signal)
    );
  }

  if (
    !isDefinition &&
    (intent === "paper" ||
      intent === "ai_tool" ||
      intent === "education" ||
      intent === "general")
  ) {
    addTask("arXiv", primaryQuery, searchArxivPapers(primaryQuery, opts.signal));
    addTask(
      "OpenAlex",
      primaryQuery,
      searchOpenAlexWorks(primaryQuery, opts.signal)
    );
  }

  // Run decomposed secondary sub-queries in parallel on fast web/knowledge engines
  for (const subQ of subQueries.slice(1)) {
    const cleanEntitySubQ =
      subQ
        .replace(
          /\s+\b(features|pricing|documentation|pros|cons|comparison|official docs|github|latest release update)\b/gi,
          ""
        )
        .replace(/\s+/g, " ")
        .trim() || subQ;
    addTask("DuckDuckGo Web", subQ, searchDuckDuckGoHtml(subQ, opts.signal));
    addTask(
      "Wikipedia (EN)",
      cleanEntitySubQ,
      searchWikipedia(cleanEntitySubQ, "en", opts.signal)
    );
    if (
      intent === "software" ||
      intent === "code_repo" ||
      intent === "ai_tool"
    ) {
      addTask("GitHub", cleanEntitySubQ, searchGitHubRepos(cleanEntitySubQ, opts.signal));
      addTask("npm Registry", cleanEntitySubQ, searchNpmRegistry(cleanEntitySubQ, opts.signal));
    }
  }

  const settled = await Promise.allSettled(tasks.map((t) => t.promise));

  const combined: WebSearchResult[] = [];
  const errors: string[] = [];
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const providersQueried = [...new Set(tasks.map((t) => t.provider))];
  const providersSucceededSet = new Set<string>();

  for (let i = 0; i < settled.length; i++) {
    const outcome = settled[i];
    const meta = tasks[i];
    if (outcome.status === "fulfilled") {
      if (outcome.value.length > 0) {
        providersSucceededSet.add(meta.provider);
      }
      for (const item of outcome.value) {
        const cleanUrl = item.url.split("#")[0].replace(/\/$/, "");
        const titleKey = item.title.toLowerCase().replace(/[^a-z0-9\u0900-\u097F]+/g, "").slice(0, 60);
        if (
          !seenUrls.has(cleanUrl) &&
          (!titleKey || !seenTitles.has(titleKey)) &&
          /^https?:\/\//i.test(item.url)
        ) {
          seenUrls.add(cleanUrl);
          if (titleKey) seenTitles.add(titleKey);
          const rel = scoreSourceReliability(item.url, item.source);
          const freshScore = computeFreshnessScore(
            item.publishedAt ?? item.updatedAt
          );
          combined.push({
            ...item,
            retrievedAt: item.retrievedAt ?? Date.now(),
            subQuery: meta.subQuery,
            reliabilityScore: rel.score,
            reliabilityTier: rel.tier,
            reliabilityReason: rel.reason,
            freshnessScore: freshScore,
          });
        }
      }
    } else {
      errors.push(
        `${meta.provider}: ${
          outcome.reason instanceof Error
            ? outcome.reason.message
            : "Provider unavailable"
        }`
      );
    }
  }

  const ranked = rankSearchResults(combined, query, freshRequested).slice(0, 14);

  // Optionally read top public HTML pages in parallel to enrich snippets with extracted facts & publication dates
  let enriched = ranked;
  if (opts.readTopPages && ranked.length > 0 && !opts.signal?.aborted) {
    const readTargets = ranked
      .filter(
        (r) =>
          !/news\.google\.com\/rss\/articles/i.test(r.url) &&
          !/api\.github\.com/i.test(r.url)
      )
      .slice(0, 4);

    if (readTargets.length > 0) {
      const readBudget = new AbortController();
      const budgetTimer = setTimeout(() => readBudget.abort(), 3200);
      const onOuterAbort = () => readBudget.abort();
      opts.signal?.addEventListener("abort", onOuterAbort, { once: true });
      const reads = await Promise.allSettled(
        readTargets.map((t) => readPublicWebpage(t.url, readBudget.signal))
      ).finally(() => {
        clearTimeout(budgetTimer);
        opts.signal?.removeEventListener("abort", onOuterAbort);
      });
      const byUrl = new Map<string, WebpageReadResult>();
      readTargets.forEach((t, idx) => {
        const r = reads[idx];
        if (r.status === "fulfilled" && r.value.ok) {
          byUrl.set(t.url, r.value);
        }
      });

      enriched = ranked.map((item) => {
        const page = byUrl.get(item.url);
        if (!page) return item;
        return {
          ...item,
          publishedAt: item.publishedAt ?? page.publishedAt,
          updatedAt: item.updatedAt ?? page.updatedAt,
          excerpt: page.excerpt || item.excerpt,
          keyFacts:
            page.keyFacts && page.keyFacts.length > 0
              ? page.keyFacts
              : item.keyFacts,
          headings:
            page.headings && page.headings.length > 0
              ? page.headings
              : item.headings,
        };
      });
    }
  }

  const conflictNotes = detectSourceConflicts(enriched);
  const freshnessNote = summarizeFreshness(enriched);

  const response: Omit<LiveSearchResponse, "cacheHit"> = {
    query,
    intent,
    language,
    subQueries,
    providersQueried,
    providersSucceeded: [...providersSucceededSet],
    results: enriched,
    errors,
    conflictNotes,
    freshnessNote,
    fetchedAt: Date.now(),
  };

  if (enriched.length > 0) {
    if (searchCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = searchCache.keys().next().value;
      if (oldestKey) searchCache.delete(oldestKey);
    }
    searchCache.set(cacheKey, {
      expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
      response,
    });
  }

  recordSearchHistory(query, intent, enriched.length);

  return {
    ...response,
    cacheHit: false,
  };
}
