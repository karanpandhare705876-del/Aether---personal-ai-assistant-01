import crypto from "node:crypto";
import {
  detectTextLanguageDetailed,
  extractNormalizedTokens,
  expandMultilingualQuery,
  type DetectedTextLanguage,
} from "./semanticEmbeddings.ts";
import {
  analyzeNumericFindingsFromSources,
  detectSourceConflicts,
  isComparisonOrRecommendationQuery,
  type WebSearchResult,
} from "./webSearch.ts";

export type OfflineQuestionIntent =
  | "definition"
  | "how_to"
  | "why_causal"
  | "comparison"
  | "list_pros_cons"
  | "code_debug"
  | "factual";

export interface TextRankSentenceScore {
  index: number;
  text: string;
  score: number;
  queryRelevance: number;
}

export interface ExtractiveContextSource {
  title: string;
  sourceType: "memory" | "knowledge" | "dataset" | "web" | "document";
  text: string;
  url?: string;
  citation?: string;
  reliabilityScore?: number;
}

export interface ExtractiveAnswerResult {
  answered: boolean;
  intent: OfflineQuestionIntent;
  answer: string;
  keyPoints: string[];
  usedSources: Array<{
    title: string;
    sourceType: ExtractiveContextSource["sourceType"];
    score: number;
    url?: string;
    citation?: string;
  }>;
  confidence: number;
}

const STOPWORDS = new Set([
  "the", "is", "am", "are", "was", "were", "be", "been", "being", "a", "an", "and", "or", "but",
  "in", "on", "at", "to", "for", "of", "with", "by", "from", "as", "into", "about", "this", "that",
  "these", "those", "it", "its", "they", "them", "their", "we", "our", "you", "your", "what", "which",
  "who", "whom", "when", "where", "why", "how", "can", "could", "should", "would", "will", "do", "does",
  "did", "has", "have", "had", "not", "no", "yes", "also", "very", "more", "most", "some", "any",
  "kya", "kay", "hai", "hain", "he", "ho", "tha", "the", "thi", "ka", "ke", "ki", "ko", "me", "mein",
  "se", "par", "pe", "aur", "ya", "aur", "bhi", "ek", "ye", "yeh", "wo", "woh", "kaise", "kyon",
  "kyu", "kab", "kahan", "kaun", "kitna", "samjhao", "batao", "bataiye", "explain", "define",
  "please", "karo", "kare", "karein", "karna", "hota", "hoti", "hote",
]);

export function splitIntoCleanSentences(text: string, minLength = 18): string[] {
  const normalized = text
    .replace(/\r\n/g, "\n")
    .replace(/^Instruction\/Question:\s*/gim, "")
    .replace(/\n*Answer\/Output:\s*/gi, "\n")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^[-*•]\s+/gm, "")
    .trim();

  if (!normalized) return [];

  const rawSegments = normalized.split(/(?<=[.!?।])\s+|\n+/);
  const out: string[] = [];
  const seen = new Set<string>();

  for (const seg of rawSegments) {
    const clean = seg
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/\[\[(?:[^|\]]+\|)?([^\]]+)\]\]/g, "$1")
      .replace(/\s+/g, " ")
      .trim();
    if (clean.length < minLength) continue;
    if (/^(https?:\/\/|---+$|source:|license:|metadata & attribution:)/i.test(clean)) continue;
    if (/"(?:wt|parts|template|target)"\s*:/i.test(clean)) continue;
    if (/[{}[\]]{2,}/.test(clean) && /":|"[:,]/.test(clean)) continue;
    const key = clean.toLowerCase().slice(0, 120);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function tokenizeContentWords(text: string): string[] {
  const base = extractNormalizedTokens(text, 120);
  const filtered = base.filter((t) => t.length >= 2 && !STOPWORDS.has(t));
  return filtered.length > 0 ? filtered : base;
}

function extractBigrams(tokens: string[]): Set<string> {
  const bigrams = new Set<string>();
  for (let i = 0; i < tokens.length - 1; i++) {
    bigrams.add(`${tokens[i]}_${tokens[i + 1]}`);
  }
  return bigrams;
}

export function classifyOfflineQuestionIntent(query: string): OfflineQuestionIntent {
  const q = query.trim().toLowerCase();
  if (/\b(vs|versus|compare|comparison|difference|fark|behtar|better)\b/i.test(q)) {
    return "comparison";
  }
  if (
    /\b(how to|how do|how can|steps to|step by step|guide|tutorial|kaise\s+(?:kare|karein|banaye|bana|likhe|use)|tarika)\b/i.test(
      q
    )
  ) {
    return "how_to";
  }
  if (/\b(why|reason|cause|kyon|kyu|kisliye|wajah)\b/i.test(q)) {
    return "why_causal";
  }
  if (
    /\b(advantages|disadvantages|pros|cons|benefits|limitations|features|types of|fayde|nuksan|khasियत|prakar)\b/i.test(
      q
    )
  ) {
    return "list_pros_cons";
  }
  if (
    /\b(code|program|script|function|bug|error|fix|debug|syntax|react|typescript|javascript|python|sql|express|api|html|css|git|regex)\b/i.test(
      q
    )
  ) {
    return "code_debug";
  }
  if (
    /\b(what is|what are|define|definition|meaning of|kya hai|kay he|kya hota|kise kehte|matlab|क्या है)\b/i.test(
      q
    )
  ) {
    return "definition";
  }
  return "factual";
}

function computeIntentCueBonus(sentence: string, intent: OfflineQuestionIntent): number {
  const s = sentence.toLowerCase();
  switch (intent) {
    case "definition":
      return /\b(is a|are a|refers to|defined as|means|stands for|is the process|ka matlab|kehte hain|ek .* hai|प्रक्रिया है|कहा जाता है)\b/i.test(
        s
      )
        ? 0.28
        : 0;
    case "how_to":
      return /\b(first|step|then|next|use|run|create|install|configure|by using|follow|pehle|phir|step \d|karein|banaye)\b/i.test(
        s
      ) || /^\d+[.)]\s/.test(s)
        ? 0.26
        : 0;
    case "why_causal":
      return /\b(because|due to|since|causes|leads to|results in|therefore|kyunki|isliye|wajah|के कारण)\b/i.test(
        s
      )
        ? 0.28
        : 0;
    case "list_pros_cons":
      return /\b(advantage|benefit|pros|cons|feature|limitation|helps|improves|allows|supports|fayda|upayog)\b/i.test(
        s
      )
        ? 0.22
        : 0;
    case "code_debug":
      return /\b(function|return|const|let|import|export|async|await|try|catch|select|from|where|status|error|fix)\b/i.test(
        s
      )
        ? 0.24
        : 0;
    default:
      return 0;
  }
}

/**
 * Pure TypeScript Query-Focused TextRank + MMR Summarizer (zero external libraries/LLMs).
 */
export function summarizeWithTextRank(
  text: string,
  options?: {
    query?: string;
    maxSentences?: number;
    maxChars?: number;
  }
): { summary: string; sentences: TextRankSentenceScore[] } {
  const maxSentences = Math.max(1, Math.min(12, options?.maxSentences ?? 4));
  const maxChars = Math.max(120, options?.maxChars ?? 900);
  const sentences = splitIntoCleanSentences(text, 16);

  if (sentences.length === 0) {
    return { summary: "", sentences: [] };
  }
  if (sentences.length <= maxSentences) {
    const joined = sentences.join(" ");
    return {
      summary: joined.length <= maxChars ? joined : `${joined.slice(0, maxChars - 1)}…`,
      sentences: sentences.map((s, idx) => ({
        index: idx,
        text: s,
        score: Number((1 - idx * 0.05).toFixed(3)),
        queryRelevance: 1,
      })),
    };
  }

  const sentTokens = sentences.map((s) => tokenizeContentWords(s));
  const n = sentences.length;

  // Document frequency for IDF weighting
  const df = new Map<string, number>();
  for (const toks of sentTokens) {
    for (const t of new Set(toks)) {
      df.set(t, (df.get(t) ?? 0) + 1);
    }
  }
  const idf = (term: string) => Math.log((n + 1) / ((df.get(term) ?? 0) + 0.5)) + 1;

  const sentVectors = sentTokens.map((toks) => {
    const tf = new Map<string, number>();
    for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
    const vec = new Map<string, number>();
    let normSq = 0;
    for (const [t, c] of tf.entries()) {
      const w = c * idf(t);
      vec.set(t, w);
      normSq += w * w;
    }
    return { vec, norm: Math.sqrt(normSq) || 1 };
  });

  const cosine = (aIdx: number, bIdx: number): number => {
    const a = sentVectors[aIdx];
    const b = sentVectors[bIdx];
    let dot = 0;
    for (const [t, w] of a.vec.entries()) {
      const bw = b.vec.get(t);
      if (bw) dot += w * bw;
    }
    return dot / (a.norm * b.norm);
  };

  // Build similarity matrix (limit window to top 60 sentences for O(1) latency)
  const cap = Math.min(n, 60);
  const simMatrix: number[][] = Array.from({ length: cap }, () => new Array(cap).fill(0));
  const rowSums = new Array<number>(cap).fill(0);
  for (let i = 0; i < cap; i++) {
    for (let j = i + 1; j < cap; j++) {
      const s = cosine(i, j);
      if (s > 0.04) {
        simMatrix[i][j] = s;
        simMatrix[j][i] = s;
        rowSums[i] += s;
        rowSums[j] += s;
      }
    }
  }

  // Optional query bias prior
  const queryTokens = options?.query
    ? expandMultilingualQuery(options.query).expandedTokens.filter((t) => t.length >= 2 && !STOPWORDS.has(t))
    : [];
  const querySet = new Set(queryTokens);
  const queryPrior = sentTokens.slice(0, cap).map((toks, idx) => {
    if (querySet.size === 0) return idx === 0 ? 1.15 : 1.0;
    const overlap = new Set(toks.filter((t) => querySet.has(t))).size;
    return 0.25 + overlap / Math.max(1, Math.sqrt(querySet.size));
  });
  const priorSum = queryPrior.reduce((a, b) => a + b, 0) || 1;
  const normalizedPrior = queryPrior.map((p) => p / priorSum);

  // PageRank power iteration (d = 0.85)
  const damping = 0.85;
  let ranks = new Array<number>(cap).fill(1 / cap);
  for (let iter = 0; iter < 18; iter++) {
    const next = new Array<number>(cap).fill(0);
    for (let i = 0; i < cap; i++) {
      let incoming = 0;
      for (let j = 0; j < cap; j++) {
        if (i !== j && rowSums[j] > 0 && simMatrix[j][i] > 0) {
          incoming += (simMatrix[j][i] / rowSums[j]) * ranks[j];
        }
      }
      next[i] = (1 - damping) * normalizedPrior[i] + damping * incoming;
    }
    ranks = next;
  }

  const maxRank = Math.max(...ranks, 0.0001);
  const scored: TextRankSentenceScore[] = ranks.map((r, idx) => {
    const positionBoost = idx === 0 ? 0.12 : idx <= 2 ? 0.05 : 0;
    const toks = sentTokens[idx];
    const qRel =
      querySet.size > 0
        ? new Set(toks.filter((t) => querySet.has(t))).size / Math.max(1, Math.min(6, querySet.size))
        : 0.5;
    return {
      index: idx,
      text: sentences[idx],
      score: Number((r / maxRank + positionBoost + qRel * 0.45).toFixed(4)),
      queryRelevance: Number(qRel.toFixed(3)),
    };
  });

  // MMR (Maximal Marginal Relevance) selection to avoid redundant sentences
  const selected: TextRankSentenceScore[] = [];
  const remaining = [...scored].sort((a, b) => b.score - a.score);
  while (selected.length < maxSentences && remaining.length > 0) {
    let bestIdx = 0;
    let bestMmr = -Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      let maxSim = 0;
      for (const chosen of selected) {
        maxSim = Math.max(maxSim, cosine(cand.index, chosen.index));
      }
      const mmr = 0.72 * cand.score - 0.28 * maxSim;
      if (mmr > bestMmr) {
        bestMmr = mmr;
        bestIdx = i;
      }
    }
    const [picked] = remaining.splice(bestIdx, 1);
    selected.push(picked);
  }

  // Re-order chronologically for natural reading flow
  selected.sort((a, b) => a.index - b.index);

  let out = "";
  for (const s of selected) {
    if (!out) {
      out = s.text;
    } else if (out.length + s.text.length + 1 <= maxChars) {
      out += ` ${s.text}`;
    }
  }
  if (!out && selected[0]) out = selected[0].text.slice(0, maxChars - 1) + "…";

  return { summary: out, sentences: selected };
}

/**
 * Sentence-level BM25 + bigram + intent cue Extractive QA across memories, docs, KB, and web results.
 */
export function extractAnswerFromContexts(params: {
  query: string;
  contexts: ExtractiveContextSource[];
  language?: DetectedTextLanguage;
  maxSentences?: number;
}): ExtractiveAnswerResult {
  const query = params.query.trim();
  const lang = params.language ?? detectTextLanguageDetailed(query);
  const intent = classifyOfflineQuestionIntent(query);
  const maxSentences = Math.max(2, Math.min(8, params.maxSentences ?? 4));

  const expanded = expandMultilingualQuery(query);
  const queryTokens = Array.from(
    new Set([
      ...tokenizeContentWords(query),
      ...expanded.expandedTokens.filter((t) => t.length >= 2 && !STOPWORDS.has(t)),
    ])
  );
  const queryBigrams = extractBigrams(tokenizeContentWords(query));

  if (queryTokens.length === 0 || params.contexts.length === 0) {
    return {
      answered: false,
      intent,
      answer: "",
      keyPoints: [],
      usedSources: [],
      confidence: 0,
    };
  }

  interface CandidateSentence {
    text: string;
    sourceIdx: number;
    sentIdx: number;
    tokens: string[];
    cueBonus: number;
  }

  const allSentences: CandidateSentence[] = [];
  for (let sIdx = 0; sIdx < params.contexts.length; sIdx++) {
    const src = params.contexts[sIdx];
    const sents = splitIntoCleanSentences(src.text, 18).slice(0, 35);
    for (let i = 0; i < sents.length; i++) {
      const toks = tokenizeContentWords(sents[i]);
      if (toks.length === 0) continue;
      allSentences.push({
        text: sents[i],
        sourceIdx: sIdx,
        sentIdx: i,
        tokens: toks,
        cueBonus: computeIntentCueBonus(sents[i], intent),
      });
    }
  }

  if (allSentences.length === 0) {
    return {
      answered: false,
      intent,
      answer: "",
      keyPoints: [],
      usedSources: [],
      confidence: 0,
    };
  }

  // BM25 over sentences
  const avgDl =
    allSentences.reduce((sum, s) => sum + s.tokens.length, 0) / Math.max(1, allSentences.length);
  const df = new Map<string, number>();
  for (const s of allSentences) {
    for (const t of new Set(s.tokens)) {
      df.set(t, (df.get(t) ?? 0) + 1);
    }
  }

  const k1 = 1.4;
  const b = 0.65;
  const N = allSentences.length;

  const scored = allSentences.map((cand) => {
    const tf = new Map<string, number>();
    for (const t of cand.tokens) tf.set(t, (tf.get(t) ?? 0) + 1);

    let bm25 = 0;
    let distinctMatched = 0;
    for (const qt of queryTokens) {
      const freq = tf.get(qt) ?? 0;
      if (freq > 0) {
        distinctMatched += 1;
        const docFreq = df.get(qt) ?? 0;
        const idf = Math.log((N - docFreq + 0.5) / (docFreq + 0.5) + 1);
        const norm = freq + k1 * (1 - b + (b * cand.tokens.length) / Math.max(1, avgDl));
        bm25 += (idf * (freq * (k1 + 1))) / norm;
      }
    }

    const candBigrams = extractBigrams(cand.tokens);
    let bigramMatches = 0;
    for (const bg of queryBigrams) {
      if (candBigrams.has(bg)) bigramMatches += 1;
    }

    const coverage = distinctMatched / Math.max(1, Math.min(queryTokens.length, 6));
    const src = params.contexts[cand.sourceIdx];
    const relWeight = src.reliabilityScore ? src.reliabilityScore / 100 : 0.78;
    const score =
      bm25 * 0.48 +
      coverage * 1.45 +
      bigramMatches * 0.55 +
      cand.cueBonus +
      relWeight * 0.25 +
      (cand.sentIdx === 0 ? 0.08 : 0);

    return {
      ...cand,
      distinctMatched,
      coverage,
      score,
    };
  });

  scored.sort((a, b2) => b2.score - a.score);
  const top = scored[0];
  if (!top || top.distinctMatched === 0 || (top.coverage < 0.2 && top.score < 0.9)) {
    return {
      answered: false,
      intent,
      answer: "",
      keyPoints: [],
      usedSources: [],
      confidence: 0,
    };
  }

  // MMR diversity across top sentences
  const picked: typeof scored = [];
  const pool = scored.slice(0, 24).filter((c) => c.distinctMatched > 0);
  while (picked.length < maxSentences && pool.length > 0) {
    let bestI = 0;
    let bestVal = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const c = pool[i];
      const cSet = new Set(c.tokens);
      let maxOverlap = 0;
      for (const p of picked) {
        const pSet = new Set(p.tokens);
        const inter = [...cSet].filter((x) => pSet.has(x)).length;
        const union = new Set([...cSet, ...pSet]).size || 1;
        maxOverlap = Math.max(maxOverlap, inter / union);
      }
      const val = c.score - maxOverlap * 1.6;
      if (val > bestVal) {
        bestVal = val;
        bestI = i;
      }
    }
    const [chosen] = pool.splice(bestI, 1);
    if (chosen.score < top.score * 0.35 && picked.length >= 2) break;
    picked.push(chosen);
  }

  const lead = picked[0].text;
  const keyPoints = picked.slice(1).map((p) => p.text);

  const usedSourceIndices = Array.from(new Set(picked.map((p) => p.sourceIdx)));
  const usedSources = usedSourceIndices.map((idx) => {
    const src = params.contexts[idx];
    const bestForSource = picked.find((p) => p.sourceIdx === idx);
    return {
      title: src.title,
      sourceType: src.sourceType,
      score: Number(Math.min(0.98, (bestForSource?.score ?? 1) / 3.2).toFixed(2)),
      url: src.url,
      citation: src.citation,
    };
  });

  const formattedLead =
    lang === "hinglish"
      ? `${lead}`
      : lang === "hi" || lang === "mr"
      ? `${lead}`
      : lead;

  const blocks: string[] = [formattedLead];
  if (keyPoints.length > 0) {
    const heading =
      lang === "hi" || lang === "mr"
        ? "**मुख्य बिंदु:**"
        : lang === "hinglish"
        ? "**Key Points:**"
        : "**Key Points:**";
    blocks.push([heading, ...keyPoints.map((kp, i) => (intent === "how_to" ? `${i + 1}. ${kp}` : `- ${kp}`))].join("\n"));
  }

  return {
    answered: true,
    intent,
    answer: blocks.join("\n\n"),
    keyPoints,
    usedSources,
    confidence: Number(Math.min(0.94, Math.max(0.45, top.coverage * 0.72 + 0.22)).toFixed(2)),
  };
}

/**
 * Parse memoryContext & knowledgeContext strings sent by frontend into structured ExtractiveContextSource[].
 */
export function parseContextBlocksForExtraction(params: {
  memoryContext?: string;
  knowledgeContext?: string;
}): ExtractiveContextSource[] {
  const sources: ExtractiveContextSource[] = [];

  if (params.knowledgeContext && params.knowledgeContext.trim()) {
    const cleanedKb = params.knowledgeContext
      .replace(/^Relevant Personal Knowledge Matches:\s*/gim, "")
      .trim();
    const rawBlocks = cleanedKb
      .split(/\n{2,}|(?=^\[(?:Library|Project|Conversation|Dataset|Note|Document):)/gim)
      .map((b) => b.trim())
      .filter((b) => b.length >= 40)
      .filter((b) => !/^\[Conversation:/i.test(b));
    rawBlocks.slice(0, 8).forEach((block, i) => {
      const firstLine = block.split("\n")[0]?.slice(0, 90) || `Saved Knowledge #${i + 1}`;
      const cleanTitle = firstLine
        .replace(/^[-*#[\]0-9.\s]+/, "")
        .replace(/^(?:Library|Project|Dataset|Note|Document):\s*/i, "")
        .trim();
      sources.push({
        title: cleanTitle || `Saved Knowledge #${i + 1}`,
        sourceType: "knowledge",
        text: block.replace(/^\[[^\]]+\]\s*/, ""),
        reliabilityScore: 90,
      });
    });
  }

  if (params.memoryContext && params.memoryContext.trim()) {
    const memLines = params.memoryContext
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(
        (l) =>
          l.length >= 20 &&
          !/^\[?(?:AETHER|USER|MEMORY|Conversation)\b/i.test(l) &&
          !/^Relevant Personal Knowledge Matches/i.test(l)
      );
    if (memLines.length > 0) {
      sources.push({
        title: "Personal Memory & Project Context",
        sourceType: "memory",
        text: memLines.join(". "),
        reliabilityScore: 92,
      });
    }
  }

  return sources;
}

/**
 * Synthesize a coherent, structured answer from live WebSearchResult[] without any LLM.
 * Preserves Top Ranked Source & metadata markers expected by webSearch.test.ts.
 */
export function synthesizeWebSearchAnswer(
  query: string,
  webResults: WebSearchResult[],
  options?: {
    language?: DetectedTextLanguage;
    internalKnowledge?: Array<{
      title: string;
      domain?: string;
      content: string;
      citation?: string;
      sourceUrl?: string;
    }>;
    conflictNotes?: string[];
  }
): string {
  const lang = options?.language ?? detectTextLanguageDetailed(query);
  const wantsCompare = isComparisonOrRecommendationQuery(query);
  const top = webResults.slice(0, 6);
  const queryCoreTokens = tokenizeContentWords(query).filter(
    (t) =>
      t.length >= 2 &&
      !STOPWORDS.has(t) &&
      !/^(kay|kya|kye|he|hai|hain|hu|hun|kon|kaun|kese|kaise|kyu|kyon|batao|bataiye|dikhao|samjhao|karo|kardo|search|web|google|define|meaning)$/.test(
        t
      )
  );
  const isKbRelevant = (k: { title: string; domain?: string; content: string }) => {
    if (queryCoreTokens.length === 0) return false;
    const titleHay = k.title.toLowerCase();
    const fullHay = `${k.title} ${k.domain ?? ""} ${k.content}`.toLowerCase();
    let titleHits = 0;
    let bodyHits = 0;
    for (const qt of queryCoreTokens) {
      const re = new RegExp(`(^|[^a-z0-9\\u0900-\\u097F])${qt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9\\u0900-\\u097F]|$)`, "i");
      if (re.test(titleHay)) titleHits += 1;
      if (re.test(fullHay)) bodyHits += 1;
    }
    const minRequired = queryCoreTokens.length >= 3 ? 2 : 1;
    return titleHits >= 1 || bodyHits >= minRequired;
  };
  const internalHits = (options?.internalKnowledge ?? [])
    .filter(isKbRelevant)
    .slice(0, 2);

  // Live web evidence always drives Direct Answer on a web search; relevant internal KB only supplements
  const webContexts: ExtractiveContextSource[] = top.map((r) => {
    const combinedText = [
      r.keyFacts && r.keyFacts.length > 0 ? r.keyFacts.join(" ") : "",
      r.excerpt || "",
      r.snippet || "",
    ]
      .filter(Boolean)
      .join(" ");
    return {
      title: r.title,
      sourceType: "web" as const,
      text: combinedText,
      url: r.url,
      reliabilityScore: r.reliabilityScore ?? 70,
    };
  });
  const contexts: ExtractiveContextSource[] =
    webContexts.length > 0
      ? webContexts
      : internalHits.map((k) => ({
          title: `${k.title} (Internal Knowledge)`,
          sourceType: "knowledge" as const,
          text: k.content,
          url: k.sourceUrl,
          citation: k.citation,
          reliabilityScore: 82,
        }));

  const extracted = extractAnswerFromContexts({
    query,
    contexts,
    language: lang,
    maxSentences: 4,
  });

  const textRank = summarizeWithTextRank(
    contexts.map((c) => c.text).join("\n"),
    { query, maxSentences: 3, maxChars: 650 }
  );

  const computedNumeric = analyzeNumericFindingsFromSources(top);
  // Compute source conflicts once on the displayed top sources and deduplicate timeline/stale boilerplate
  const baseTopConflicts = detectSourceConflicts(top);
  const hasTimelineNote = baseTopConflicts.some((n) => /multiple timelines/i.test(n));
  const hasStaleNote = baseTopConflicts.some((n) => /earlier years/i.test(n));
  const hasMixedSignalNote = baseTopConflicts.some((n) => /mixed recommendations/i.test(n));
  const extraConflicts = (options?.conflictNotes ?? []).filter((n) => {
    if (hasTimelineNote && /multiple timelines/i.test(n)) return false;
    if (hasStaleNote && /earlier years/i.test(n)) return false;
    if (hasMixedSignalNote && /mixed recommendations/i.test(n)) return false;
    return !baseTopConflicts.includes(n);
  });
  const detectedConflicts = Array.from(new Set([...baseTopConflicts, ...extraConflicts]));
  const avgReliability =
    top.length > 0
      ? Math.round(
          top.reduce((acc, r) => acc + (r.reliabilityScore ?? 65), 0) / top.length
        )
      : 0;
  let confidenceScore =
    top.length > 0
      ? Math.round(avgReliability * 0.82 + Math.min(18, top.length * 3))
      : 20;
  if (detectedConflicts.length > 0) confidenceScore -= 12;
  confidenceScore = Math.max(15, Math.min(96, confidenceScore));
  const confidenceLabel =
    confidenceScore >= 78
      ? "High"
      : confidenceScore >= 55
      ? "Moderate"
      : "Uncertain";

  const header = wantsCompare
    ? lang === "hinglish"
      ? `**${query}** ke liye multi-source comparison aur verified analysis:`
      : lang === "hi"
      ? `**${query}** के लिए बहु-स्रोत तुलना और सत्यापित विश्लेषण:`
      : `**${query}** — multi-source research & comparison analysis:`
    : lang === "hinglish"
    ? `**${query}** par live web sources se verified analysis:`
    : lang === "hi"
    ? `**${query}** पर लाइव वेब स्रोतों से सत्यापित विश्लेषण:`
    : `**${query}** — verified multi-source research findings:`;

  const sections: string[] = [header];

  const synthesizedBody = extracted.answered
    ? extracted.answer
    : textRank.summary;
  if (synthesizedBody && synthesizedBody.length >= 24) {
    const synHeading =
      lang === "hi"
        ? "**सीधा उत्तर (Direct Answer):**"
        : "**Direct Answer:**";
    sections.push(`${synHeading}\n${synthesizedBody}`);
  } else if (top.length > 0 && top[0].snippet) {
    sections.push(`**Direct Answer:**\n${top[0].snippet}`);
  }

  // Verified Findings extracted from top distinct sources (actual page facts when read)
  const verifiedFindingBullets: string[] = [];
  for (const r of top.slice(0, 4)) {
    const fact =
      (r.keyFacts && r.keyFacts.length > 0 ? r.keyFacts[0] : "") ||
      (r.excerpt ? r.excerpt.split(/(?<=[.!?])\s+/)[0] : "") ||
      r.snippet;
    const cleanFact = fact?.replace(/\s+/g, " ").trim().slice(0, 220);
    if (!cleanFact || cleanFact.length < 24) continue;
    if (verifiedFindingBullets.some((b) => b.toLowerCase().includes(cleanFact.slice(0, 45).toLowerCase()))) {
      continue;
    }
    verifiedFindingBullets.push(`- ${cleanFact} _(${r.source})_`);
  }
  if (verifiedFindingBullets.length > 0) {
    sections.push(["**Verified Findings:**", ...verifiedFindingBullets].join("\n"));
  }

  // Deterministic quantitative calculations across retrieved web numbers
  if (computedNumeric.groups.length > 0) {
    const calcHeading =
      lang === "hi"
        ? "**गणना परिणाम (Calculated Results):**"
        : "**Calculated Results:**";
    const calcLines = computedNumeric.highlights.map((h) => `- ${h}`);
    const firstCaveat = computedNumeric.groups.find((g) => g.hasDisagreement || g.count <= 2);
    if (firstCaveat) {
      calcLines.push(`- _Uncertainty note:_ ${firstCaveat.uncertaintyNote}`);
    }
    sections.push([calcHeading, ...calcLines].join("\n"));
  }

  // Standalone financial / math calculation if the user query also requests computation
  const queryCalc = tryFinancialAndQuantitativeCalculation(query);
  if (queryCalc) {
    sections.push(`**Calculated Results:**\n${queryCalc}`);
  }

  const deepReadCount = top.filter((r) => Boolean(r.excerpt || (r.keyFacts && r.keyFacts.length > 0))).length;
  const datedCount = top.filter((r) => Boolean(r.publishedAt || r.updatedAt)).length;
  const importantDetails: string[] = [
    `- Full-page content extracted from **${deepReadCount}/${top.length}** top sources; **${datedCount}/${top.length}** include explicit dates.`,
  ];
  if (internalHits.length > 0) {
    for (const k of internalHits) {
      importantDetails.push(
        `- **Related Internal Knowledge — ${k.title}**${k.domain ? ` _(${k.domain})_` : ""}: ${k.content.slice(0, 180)}${
          k.citation ? ` — _${k.citation}_` : ""
        }`
      );
    }
  }
  sections.push(["**Important Details:**", ...importantDetails].join("\n"));

  if (detectedConflicts.length > 0) {
    sections.push(
      [
        "**Conflicting Information / Source Notes:**",
        ...detectedConflicts.map((n) => `- ${n}`),
      ].join("\n")
    );
  }

  // Reliability & Confidence before listing supporting URLs
  sections.push(
    [
      "**Reliability / Confidence:**",
      `- Sources analyzed: **${top.length}** · Average reliability: **${avgReliability}/100** · Confidence: **${confidenceLabel} (${confidenceScore}/100)**`,
      ...(top.length < 3
        ? ["- Limited independent sources retrieved — verify critical numbers against primary/official pages."]
        : []),
    ].join("\n")
  );

  // Supporting References (kept as evidence, never replacing the direct answer)
  const lines = top.map((r, idx) => {
    const retrievedLabel = r.retrievedAt
      ? `Retrieved: ${new Date(r.retrievedAt).toISOString().slice(0, 16).replace("T", " ")} UTC`
      : null;
    const metaParts = [
      `Live Web · ${r.source}`,
      r.publishedAt ? `Date: ${r.publishedAt}` : null,
      retrievedLabel,
      `Reliability: ${r.reliabilityScore ?? 65}/100`,
    ].filter(Boolean);
    const detail =
      r.keyFacts && r.keyFacts.length > 0
        ? r.keyFacts.slice(0, 2).join(" ")
        : r.excerpt
        ? `${r.snippet} — ${r.excerpt.slice(0, 180)}...`
        : r.snippet;
    return `${idx + 1}. **[${r.title}](${r.url})** _(${metaParts.join(" · ")})_\n   ${detail}`;
  });
  sections.push(`**[Live Web Evidence]** _(Supporting References)_\n${lines.join("\n")}`);

  if (wantsCompare && top.length >= 2) {
    const primary = top[0];
    const alt = top.find(
      (r) =>
        r.url !== primary.url &&
        (r.source === "GitHub" ||
          r.source === "npm" ||
          r.source === "PyPI" ||
          /\bfree|open[- ]source\b/i.test(`${r.title} ${r.snippet}`))
    );
    sections.push(
      [
        "**Quick Evidence Summary:**",
        `- **Top Ranked Source:** [${primary.title}](${primary.url}) (${primary.reliabilityTier ?? primary.source})`,
        ...(alt ? [`- **Open-Source / Free Candidate:** [${alt.title}](${alt.url})`] : []),
      ].join("\n")
    );
  }

  return sections.join("\n\n");
}

/**
 * Deterministic financial & quantitative calculator (no eval / new Function):
 * percentage of value, percentage change, profit/loss & margin, discount & savings,
 * simple & compound interest, and direct price/number comparisons.
 */
export function tryFinancialAndQuantitativeCalculation(rawInput: string): string | null {
  const clean = rawInput.replace(/,/g, "").trim();
  const lower = clean.toLowerCase();
  const fmt = (n: number) => Number(n.toFixed(4)).toLocaleString("en-IN", { maximumFractionDigits: 4 });

  // 1. Profit / Loss calculation: cost/cp 500 ... sell/sp 650
  const cpMatch = lower.match(/\b(?:cost(?:\s+price)?|cp|buy|bought(?:\s+at|\s+for)?)\s*(?:is|of|=|:|₹|\$|€|rs\.?\s*)?\s*(\d+(?:\.\d+)?)/i);
  const spMatch = lower.match(/\b(?:sell(?:ing)?(?:\s+price)?|sp|sold(?:\s+at|\s+for)?)\s*(?:is|of|=|:|₹|\$|€|rs\.?\s*)?\s*(\d+(?:\.\d+)?)/i);
  if (cpMatch && spMatch) {
    const cp = Number(cpMatch[1]);
    const sp = Number(spMatch[1]);
    if (Number.isFinite(cp) && Number.isFinite(sp) && cp > 0) {
      const diff = sp - cp;
      const pct = (diff / cp) * 100;
      const margin = sp > 0 ? (diff / sp) * 100 : 0;
      const label = diff >= 0 ? "Profit" : "Loss";
      return [
        `- **Cost Price:** \`${fmt(cp)}\` · **Selling Price:** \`${fmt(sp)}\``,
        `- **${label}:** \`${fmt(Math.abs(diff))}\` (\`${fmt(Math.abs(pct))}%\` on cost)`,
        `- **Margin on Selling Price:** \`${fmt(Math.abs(margin))}%\``,
      ].join("\n");
    }
  }

  // 2. Discount calculation: 20% discount on 1200
  const discMatch = lower.match(/(\d+(?:\.\d+)?)\s*%\s*(?:off|discount)\s*(?:on|of|from)?\s*(?:₹|\$|€|rs\.?\s*)?(\d+(?:\.\d+)?)/i);
  if (discMatch) {
    const rate = Number(discMatch[1]);
    const price = Number(discMatch[2]);
    if (Number.isFinite(rate) && Number.isFinite(price) && rate >= 0 && rate <= 100) {
      const savings = (price * rate) / 100;
      const finalPrice = price - savings;
      return [
        `- **Original Price:** \`${fmt(price)}\` · **Discount:** \`${fmt(rate)}%\``,
        `- **Savings:** \`${fmt(savings)}\``,
        `- **Final Price:** \`${fmt(finalPrice)}\``,
      ].join("\n");
    }
  }

  // 3. Compound / Simple Interest: principal P, rate R%, time T years
  if (/\b(compound\s+interest|simple\s+interest|interest|ci\b|si\b)\b/i.test(lower)) {
    const pMatch = lower.match(/\b(?:principal|amount|invest(?:ed)?)\s*(?:is|of|=|:|₹|\$|€|rs\.?\s*)?\s*(\d+(?:\.\d+)?)/i);
    const rMatch = lower.match(/\b(?:rate|at|@)\s*(?:is|of|=|:)?\s*(\d+(?:\.\d+)?)\s*%?/i) ?? lower.match(/(\d+(?:\.\d+)?)\s*%/);
    const tMatch = lower.match(/\b(?:time|for|period)?\s*(\d+(?:\.\d+)?)\s*(?:years?|yrs?|yr)\b/i);
    if (pMatch && rMatch && tMatch) {
      const p = Number(pMatch[1]);
      const r = Number(rMatch[1]);
      const t = Number(tMatch[1]);
      if (Number.isFinite(p) && Number.isFinite(r) && Number.isFinite(t) && p > 0 && t > 0) {
        const si = (p * r * t) / 100;
        const ciTotal = p * Math.pow(1 + r / 100, t);
        const ci = ciTotal - p;
        if (/\bcompound\b|\bci\b/i.test(lower)) {
          return [
            `- **Principal:** \`${fmt(p)}\` · **Rate:** \`${fmt(r)}%/yr\` · **Time:** \`${fmt(t)} yr\``,
            `- **Compound Interest (annual):** \`${fmt(ci)}\``,
            `- **Total Maturity Amount:** \`${fmt(ciTotal)}\``,
          ].join("\n");
        }
        return [
          `- **Principal:** \`${fmt(p)}\` · **Rate:** \`${fmt(r)}%/yr\` · **Time:** \`${fmt(t)} yr\``,
          `- **Simple Interest:** \`${fmt(si)}\` · **Total Amount:** \`${fmt(p + si)}\``,
          `- **For reference (Compound annual):** interest \`${fmt(ci)}\`, total \`${fmt(ciTotal)}\``,
        ].join("\n");
      }
    }
  }

  // 4. Percentage of value: what is 18% of 2500
  const pctOfMatch = lower.match(/(\d+(?:\.\d+)?)\s*%\s*of\s*(?:₹|\$|€|rs\.?\s*)?(\d+(?:\.\d+)?)/i);
  if (pctOfMatch) {
    const pct = Number(pctOfMatch[1]);
    const base = Number(pctOfMatch[2]);
    if (Number.isFinite(pct) && Number.isFinite(base)) {
      const val = (pct / 100) * base;
      return `**${fmt(pct)}% of ${fmt(base)} = \`${fmt(val)}\`**`;
    }
  }

  // 5. Percentage change: from 80 to 100 / change 500 to 650
  const pctChangeMatch = lower.match(/\b(?:change|growth|increase|decrease|from)\s+(?:from\s+)?(?:₹|\$|€|rs\.?\s*)?(\d+(?:\.\d+)?)\s+to\s+(?:₹|\$|€|rs\.?\s*)?(\d+(?:\.\d+)?)/i);
  if (pctChangeMatch) {
    const startVal = Number(pctChangeMatch[1]);
    const endVal = Number(pctChangeMatch[2]);
    if (Number.isFinite(startVal) && Number.isFinite(endVal) && startVal > 0) {
      const diff = endVal - startVal;
      const pct = (diff / startVal) * 100;
      const dir = diff >= 0 ? "increase" : "decrease";
      return `**Change from \`${fmt(startVal)}\` to \`${fmt(endVal)}\`:** \`${diff >= 0 ? "+" : ""}${fmt(diff)}\` (**${fmt(Math.abs(pct))}% ${dir}**)`;
    }
  }

  // 6. Direct numeric / price comparison: compare 89999 vs 74999
  const cmpMatch = lower.match(/(?:compare\s+)?(?:₹|\$|€|rs\.?\s*)?(\d+(?:\.\d+)?)\s+(?:vs\.?|versus|and)\s+(?:₹|\$|€|rs\.?\s*)?(\d+(?:\.\d+)?)/i);
  if (cmpMatch && /\b(compare|diff|difference|cheaper|higher|lower|vs|versus)\b/i.test(lower)) {
    const a = Number(cmpMatch[1]);
    const b = Number(cmpMatch[2]);
    if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0) {
      const diff = Math.abs(a - b);
      const low = Math.min(a, b);
      const high = Math.max(a, b);
      const pctDiff = (diff / low) * 100;
      return [
        `- **Difference:** \`${fmt(diff)}\` (\`${fmt(high)}\` is **${fmt(pctDiff)}%** higher than \`${fmt(low)}\`)`,
        `- **Lower value saves:** \`${fmt((diff / high) * 100)}%\` relative to the higher value`,
      ].join("\n");
    }
  }

  return null;
}

/**
 * Advanced deterministic tools: quadratic equations, 2-var linear systems, statistics,
 * number base conversions, extended unit conversions, financial/percentage calculators, and developer utilities.
 */
export function tryAdvancedDeterministicTools(rawInput: string): string | null {
  const input = rawInput.trim();
  const lower = input.toLowerCase();

  const financeOut = tryFinancialAndQuantitativeCalculation(input);
  if (financeOut) return financeOut;

  // 1. Quadratic Equation Solver: ax^2 + bx + c = 0
  const quadClean = input
    .replace(/^(?:solve|find\s+roots(?:\s+of)?|quadratic)\s+/i, "")
    .replace(/\?+$/, "")
    .replace(/\s+/g, "")
    .replace(/\^2|²/g, "^2");
  const quadMatch = quadClean.match(
    /^([+-]?\d*(?:\.\d+)?)x\^2([+-]\d*(?:\.\d+)?x)?([+-]\d+(?:\.\d+)?)?=([+-]?\d+(?:\.\d+)?)$/i
  );
  if (quadMatch) {
    const parseCoeff = (s: string | undefined, isVar: boolean) => {
      if (!s) return 0;
      const numPart = isVar ? s.replace(/x$/i, "") : s;
      if (numPart === "" || numPart === "+") return 1;
      if (numPart === "-") return -1;
      return Number(numPart);
    };
    const a = parseCoeff(quadMatch[1] || "1", false);
    const b = parseCoeff(quadMatch[2], true);
    const c = parseCoeff(quadMatch[3], false) - Number(quadMatch[4]);
    if (Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && a !== 0) {
      const disc = b * b - 4 * a * c;
      const steps = [
        `**Quadratic Equation:** \`${a}x² ${b >= 0 ? "+" : "-"} ${Math.abs(b)}x ${c >= 0 ? "+" : "-"} ${Math.abs(c)} = 0\``,
        `1. **Discriminant (Δ = b² - 4ac):** \`(${b})² - 4(${a})(${c}) = ${Number(disc.toFixed(6))}\``,
      ];
      if (disc > 0) {
        const r1 = (-b + Math.sqrt(disc)) / (2 * a);
        const r2 = (-b - Math.sqrt(disc)) / (2 * a);
        steps.push(
          `2. **Two Real Roots:** \`x₁ = ${Number(r1.toFixed(6))}\`, \`x₂ = ${Number(r2.toFixed(6))}\``
        );
      } else if (disc === 0) {
        const r = -b / (2 * a);
        steps.push(`2. **Repeated Real Root:** \`x = ${Number(r.toFixed(6))}\``);
      } else {
        const real = Number((-b / (2 * a)).toFixed(6));
        const imag = Number((Math.sqrt(-disc) / (2 * a)).toFixed(6));
        steps.push(`2. **Complex Conjugate Roots:** \`x = ${real} ± ${imag}i\``);
      }
      return steps.join("\n");
    }
  }

  // 2. Statistics Calculator: mean/median/mode/min/max/sum/std dev of [nums]
  const statsMatch = lower.match(
    /\b(mean|average|avg|median|mode|min|max|sum|std\s*dev|standard\s*deviation|stats|statistics)\b[\s\w:]*?([-+]?\d+(?:\.\d+)?(?:\s*[,;\s]\s*[-+]?\d+(?:\.\d+)?){1,})/i
  );
  if (statsMatch) {
    const nums = statsMatch[2]
      .split(/[\s,;]+/)
      .map(Number)
      .filter((n) => Number.isFinite(n));
    if (nums.length >= 2) {
      const sorted = [...nums].sort((a, b2) => a - b2);
      const sum = nums.reduce((acc, v) => acc + v, 0);
      const mean = sum / nums.length;
      const mid = Math.floor(sorted.length / 2);
      const median =
        sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
      const variance =
        nums.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / nums.length;
      const stdDev = Math.sqrt(variance);
      const counts = new Map<number, number>();
      for (const n of nums) counts.set(n, (counts.get(n) ?? 0) + 1);
      const maxFreq = Math.max(...counts.values());
      const modes = [...counts.entries()].filter(([, f]) => f === maxFreq).map(([v]) => v);
      return [
        `**Statistics for [${nums.join(", ")}]** _(n = ${nums.length})_`,
        `- **Sum:** \`${Number(sum.toFixed(6))}\``,
        `- **Mean (Average):** \`${Number(mean.toFixed(6))}\``,
        `- **Median:** \`${Number(median.toFixed(6))}\``,
        `- **Mode:** \`${maxFreq > 1 ? modes.join(", ") : "None (all unique)"}\``,
        `- **Min / Max:** \`${sorted[0]}\` / \`${sorted[sorted.length - 1]}\``,
        `- **Std Dev (Population):** \`${Number(stdDev.toFixed(6))}\``,
      ].join("\n");
    }
  }

  // 3. Number Base Converter (binary / octal / decimal / hex)
  const decToBase = lower.match(
    /^(?:convert\s+)?(\d+)\s+(?:to|in)\s+(binary|bin|hex|hexadecimal|octal|oct)\??$/i
  );
  if (decToBase) {
    const val = Number.parseInt(decToBase[1], 10);
    const target = decToBase[2];
    const radix = target.startsWith("bin") ? 2 : target.startsWith("hex") ? 16 : 8;
    const prefix = radix === 2 ? "0b" : radix === 16 ? "0x" : "0o";
    return `\`${val}\` (decimal) = **${prefix}${val.toString(radix).toUpperCase()}** (${target})`;
  }
  const baseToDec = lower.match(
    /^(?:convert\s+)?(?:(binary|bin|hex|hexadecimal|octal|oct)\s+)?(0b[01]+|0x[0-9a-f]+|0o[0-7]+|[0-9a-f]+)\s+(?:to|in)\s+(decimal|dec|binary|bin|hex|hexadecimal)\??$/i
  );
  if (baseToDec) {
    const rawNum = baseToDec[2];
    const fromHint = baseToDec[1] || (rawNum.startsWith("0b") ? "bin" : rawNum.startsWith("0x") ? "hex" : rawNum.startsWith("0o") ? "oct" : "");
    if (fromHint) {
      const fromRadix = fromHint.startsWith("bin") ? 2 : fromHint.startsWith("hex") ? 16 : 8;
      const cleanDigits = rawNum.replace(/^0[bxo]/i, "");
      const parsed = Number.parseInt(cleanDigits, fromRadix);
      if (Number.isFinite(parsed)) {
        const toTarget = baseToDec[3];
        const out = toTarget.startsWith("bin")
          ? `0b${parsed.toString(2)}`
          : toTarget.startsWith("hex")
          ? `0x${parsed.toString(16).toUpperCase()}`
          : String(parsed);
        return `\`${rawNum}\` (${fromHint}) = **${out}** (${toTarget})`;
      }
    }
  }

  // 4. Extended Unit Conversions (Data, Time, Weight, Length, Temperature)
  const extUnit = lower.match(
    /^(?:convert\s+)?(-?\d+(?:\.\d+)?)\s*(tb|gb|mb|kb|b|bytes?|sec|secs?|seconds?|min|mins?|minutes?|hr|hrs?|hours?|days?|ft|feet|inch|inches|in|mm|k|kelvin)\s+(?:to|in)\s+(tb|gb|mb|kb|b|bytes?|sec|secs?|seconds?|min|mins?|minutes?|hr|hrs?|hours?|days?|ft|feet|inch|inches|in|mm|m|cm|km|c|celsius|f|fahrenheit|k|kelvin)\??$/i
  );
  if (extUnit) {
    const val = Number(extUnit[1]);
    const normU = (u: string) => {
      if (/^bytes?$/.test(u)) return "b";
      if (/^secs?|seconds?$/.test(u)) return "sec";
      if (/^mins?|minutes?$/.test(u)) return "min";
      if (/^hrs?|hours?$/.test(u)) return "hr";
      if (/^days?$/.test(u)) return "day";
      if (/^feet$/.test(u)) return "ft";
      if (/^inch(?:es)?$/.test(u)) return "in";
      if (/^celsius$/.test(u)) return "c";
      if (/^fahrenheit$/.test(u)) return "f";
      if (/^kelvin$/.test(u)) return "k";
      return u;
    };
    const f = normU(extUnit[2]);
    const t = normU(extUnit[3]);
    const dataScale: Record<string, number> = { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4 };
    const timeScale: Record<string, number> = { sec: 1, min: 60, hr: 3600, day: 86400 };
    const lenScale: Record<string, number> = { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048 };
    let out: number | null = null;
    if (f in dataScale && t in dataScale) out = (val * dataScale[f]) / dataScale[t];
    else if (f in timeScale && t in timeScale) out = (val * timeScale[f]) / timeScale[t];
    else if (f in lenScale && t in lenScale) out = (val * lenScale[f]) / lenScale[t];
    else if (f === "c" && t === "k") out = val + 273.15;
    else if (f === "k" && t === "c") out = val - 273.15;
    else if (f === "f" && t === "k") out = ((val - 32) * 5) / 9 + 273.15;
    else if (f === "k" && t === "f") out = ((val - 273.15) * 9) / 5 + 32;
    if (out !== null && Number.isFinite(out)) {
      return `\`${val} ${f}\` = **${Number(out.toFixed(6))} ${t}**`;
    }
  }

  // 5. Developer Utilities (UUID, Base64, URL encode/decode, JWT payload inspect)
  if (/^(?:generate\s+)?(?:a\s+)?uuid\b/i.test(lower)) {
    return `**Generated UUID v4:** \`${crypto.randomUUID()}\``;
  }
  const b64Enc = input.match(/^base64\s+encode\s*[:\s]+([\s\S]+)$/i);
  if (b64Enc?.[1]) {
    return `**Base64 Encoded:** \`${Buffer.from(b64Enc[1].trim(), "utf8").toString("base64")}\``;
  }
  const b64Dec = input.match(/^base64\s+decode\s*[:\s]+([\s\S]+)$/i);
  if (b64Dec?.[1]) {
    return `**Base64 Decoded:**\n\`\`\`\n${Buffer.from(b64Dec[1].trim(), "base64").toString("utf8")}\n\`\`\``;
  }
  const urlEnc = input.match(/^url\s+encode\s*[:\s]+([\s\S]+)$/i);
  if (urlEnc?.[1]) {
    return `**URL Encoded:** \`${encodeURIComponent(urlEnc[1].trim())}\``;
  }
  const urlDec = input.match(/^url\s+decode\s*[:\s]+([\s\S]+)$/i);
  if (urlDec?.[1]) {
    try {
      return `**URL Decoded:** \`${decodeURIComponent(urlDec[1].trim())}\``;
    } catch {
      return "Invalid percent-encoded URL string.";
    }
  }
  const jwtMatch = input.match(/(?:decode|inspect)\s+jwt\s*[:\s]+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*)/i);
  if (jwtMatch?.[1]) {
    try {
      const [h, p] = jwtMatch[1].split(".");
      const header = JSON.parse(Buffer.from(h, "base64url").toString("utf8"));
      const payload = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
      return [
        "**JWT Decoded (Unverified Local Inspection):**",
        "```json\n" + JSON.stringify({ header, payload }, null, 2) + "\n```",
      ].join("\n");
    } catch {
      return "Could not decode JWT header/payload (invalid Base64URL JSON).";
    }
  }

  return null;
}

/**
 * Original AETHER Code, CS & Architecture Synthesis Engine (zero LLM required).
 */
export function trySynthesizeCodeAndArchitectureReply(
  rawPrompt: string,
  language?: DetectedTextLanguage
): { content: string; topicTitle: string } | null {
  const prompt = rawPrompt.trim();
  const lower = prompt.toLowerCase();
  const lang = language ?? detectTextLanguageDetailed(prompt);
  const isHin = lang === "hinglish";
  const isHi = lang === "hi" || lang === "mr";

  // 1. Simple Calculator Code (Python / JS)
  if (/\b(calculator|calc)\b/i.test(lower) && /\b(code|program|script|bana|samjhao|explain|example|write|likho)\b/i.test(lower)) {
    const wantsJs = /\b(js|javascript|typescript|ts|node|react)\b/i.test(lower);
    const intro = isHin
      ? "**Simple Calculator ka clean aur working code** (bina `eval()` ke safe logic ke saath):"
      : isHi
      ? "**सरल कैलकुलेटर का सुरक्षित और वर्किंग कोड:**"
      : "**Simple Calculator Implementation (Safe Logic Without `eval()`):**";

    const code = wantsJs
      ? [
          "```typescript",
          "function calculate(a: number, op: string, b: number): number | string {",
          "  switch (op) {",
          '    case "+": return a + b;',
          '    case "-": return a - b;',
          '    case "*": return a * b;',
          '    case "/": return b === 0 ? "Error: Cannot divide by zero" : a / b;',
          '    default: return "Unsupported operator";',
          "  }",
          "}",
          "",
          'console.log(calculate(12, "+", 8)); // 20',
          'console.log(calculate(15, "/", 3)); // 5',
          "```",
        ].join("\n")
      : [
          "```python",
          "def calculate(a: float, op: str, b: float):",
          '    if op == "+":',
          "        return a + b",
          '    elif op == "-":',
          "        return a - b",
          '    elif op == "*":',
          "        return a * b",
          '    elif op == "/":',
          '        return "Error: Division by zero" if b == 0 else a / b',
          '    return "Invalid operator"',
          "",
          'print(calculate(12, "+", 8))  # 20.0',
          'print(calculate(15, "/", 3))  # 5.0',
          "```",
        ].join("\n");

    const steps = isHin
      ? [
          "**Ye kaise kaam karta hai:**",
          "1. **Input lena:** Do numbers (`a`, `b`) aur ek operator (`+`, `-`, `*`, `/`) function mein pass karte hain.",
          "2. **Branching (`if/elif` ya `switch`):** Operator ke hisaab se exact math operation chalta hai.",
          "3. **Safety Guard:** Division se pehle `b == 0` check hota hai taaki program crash na ho.",
          "",
          "_(Generated by AETHER Verified Knowledge Entry · Offline Code Synthesizer)_",
        ].join("\n")
      : isHi
      ? [
          "**यह कैसे काम करता है:**",
          "1. **इनपुट:** दो संख्याएँ (`a`, `b`) और ऑपरेटर (`+`, `-`, `*`, `/`) फ़ंक्शन को दिए जाते हैं।",
          "2. **कंडीशन जाँच:** ऑपरेटर के अनुसार सही गणितीय गणना चलती है।",
          "3. **शून्य विभाजन सुरक्षा:** `/` से पहले `b == 0` जाँचा जाता है।",
          "",
          "_(AETHER Verified Knowledge Entry · Offline Code Synthesizer)_",
        ].join("\n")
      : [
          "**How it works:**",
          "1. **Inputs:** Accepts two numbers (`a`, `b`) and an operator (`+`, `-`, `*`, `/`).",
          "2. **Dispatch:** Uses `if/elif` or `switch` rather than `eval()` so arbitrary strings cannot execute.",
          "3. **Zero-Division Guard:** Checks `b === 0` before dividing to prevent runtime errors.",
          "",
          "_(AETHER Verified Knowledge Entry · Offline Code Synthesizer)_",
        ].join("\n");

    return {
      topicTitle: "Calculator Code",
      content: `${intro}\n\n${code}\n\n${steps}`,
    };
  }

  // 2. "Coding kya hai?" / "Coding kay he" / "What is coding?"
  if (
    /\b(coding|programming|code)\b/i.test(lower) &&
    (/\b(kya|kay|what|meaning|matlab|mtlb|define|explain|basics|sikhao|seekho)\b/i.test(lower) ||
      lower.split(/\s+/).length <= 5) &&
    !/\b(python|javascript|typescript|rust|sql|react|express|calculator)\b/i.test(lower)
  ) {
    if (isHin) {
      return {
        topicTitle: "Coding & Programming",
        content: [
          "**Coding (या Programming)** ka matlab hai computer ko **step-by-step instructions** likhkar dena taaki wo koi kaam automatically kar sake — jaise apps banana, websites chalana, calculations karna, ya AI systems build karna.",
          "",
          "**Core Building Blocks:**",
          "1. **Variables & Data Types:** Information store karne ke liye (numbers, text, lists).",
          "2. **Conditions (`if / else`):** Decision lene ke liye (agar condition true ho toh yeh karo).",
          "3. **Loops (`for / while`):** Ek hi kaam baar-baar repeat karne ke liye.",
          "4. **Functions:** Reusable code blocks jo input lekar output dete hain.",
          "",
          "```python\n# Simple example\nname = 'AETHER'\nfor step in range(1, 4):\n    print(f'{name} step {step} ready')\n```",
          "",
          "Agar aap **Python**, **JavaScript**, ya **simple calculator code** seekhna chahte hain toh pooch sakte hain!",
          "_(AETHER Verified Knowledge Entry · Offline Teaching Core)_",
        ].join("\n"),
      };
    }
    if (isHi) {
      return {
        topicTitle: "Coding & Programming",
        content: [
          "**कोडिंग (Coding / Programming)** का अर्थ है कंप्यूटर को उसकी समझने योग्य भाषा (जैसे Python, JavaScript, TypeScript, C++) में **चरणबद्ध निर्देश (step-by-step instructions)** लिखकर देना, ताकि वह वेबसाइट, मोबाइल ऐप, डेटा विश्लेषण या ऑटोमेशन का काम कर सके।",
          "",
          "**मुख्य आधार:**",
          "1. **Variables:** डेटा स्टोर करने के लिए।",
          "2. **Conditions (`if/else`):** सही निर्णय लेने के लिए।",
          "3. **Loops (`for/while`):** दोहराए जाने वाले कार्यों के लिए।",
          "4. **Functions:** कोड को पुनः उपयोग योग्य बनाने के लिए।",
          "",
          "_(AETHER Verified Knowledge Entry · Offline Teaching Core)_",
        ].join("\n"),
      };
    }
    return {
      topicTitle: "Coding & Programming",
      content: [
        "**Coding (Programming)** is the process of writing structured, unambiguous **step-by-step instructions** in a programming language (such as Python, TypeScript, JavaScript, or C++) so a computer can automate tasks, process data, or run applications.",
        "",
        "**4 Core Pillars of Coding:**",
        "1. **Variables & Data Structures:** Store and organize values (numbers, strings, arrays, objects).",
        "2. **Control Flow (`if / else`):** Branch logic based on conditions.",
        "3. **Loops (`for / while`):** Repeat operations cleanly without duplicating code.",
        "4. **Functions & Modules:** Package reusable logic with clear inputs and outputs.",
        "",
        "_(AETHER Verified Knowledge Entry · Offline Teaching Core)_",
      ].join("\n"),
    };
  }

  // 3. "How does a computer work?" / "Computer kaise kaam karta hai?"
  if (
    /\bcomputer\b/i.test(lower) &&
    !/\b(network(?:s|ing)?|lan|wan|man|router|switch)\b/i.test(lower) &&
    /\b(how|works|work|kaise|kaam|karta|architecture|parts|cpu|ram)\b/i.test(lower)
  ) {
    if (isHin) {
      return {
        topicTitle: "How a Computer Works",
        content: [
          "**Computer 4 main stages (Input → Process → Store → Output) par kaam karta hai:**",
          "",
          "1. **Input Devices:** Keyboard, mouse, mic ya touch se raw data computer ke andar jaata hai aur binary (`0` aur `1`) mein convert hota hai.",
          "2. **RAM (Working Memory):** Jo app ya data abhi chal raha hai, wo tez access ke liye RAM mein load hota hai.",
          "3. **CPU (Central Processing Unit):** CPU har instruction ko **Fetch → Decode → Execute** cycle mein process karta hai (Arithmetic Logic Unit calculations karta hai aur Control Unit flow sambhalta hai).",
          "4. **Storage (SSD/HDD) & Output:** Permanent files SSD mein save hoti hain aur final result screen, speaker, ya network par output hota hai.",
          "",
          "_(AETHER Verified Knowledge Entry · Computer Architecture)_",
        ].join("\n"),
      };
    }
    if (isHi) {
      return {
        topicTitle: "How a Computer Works",
        content: [
          "**कंप्यूटर चार मुख्य चरणों (Input → Process → Memory/Storage → Output) पर काम करता है:**",
          "",
          "1. **इनपुट (Input):** कीबोर्ड, माउस या माइक से डेटा बाइनरी (`0` और `1`) में बदलकर सिस्टम में प्रवेश करता है।",
          "2. **रैम (RAM):** वर्तमान में चल रहे प्रोग्राम और डेटा तेज़ एक्सेस के लिए RAM में रहते हैं।",
          "3. **सीपीयू (CPU):** प्रोसेसर **Fetch → Decode → Execute** चक्र द्वारा हर निर्देश को निष्पादित करता है।",
          "4. **स्टोरेज व आउटपुट:** स्थायी फ़ाइलें SSD/HDD में सुरक्षित रहती हैं और परिणाम मॉनिटर या स्पीकर पर दिखता है।",
          "",
          "_(AETHER Verified Knowledge Entry · Computer Architecture)_",
        ].join("\n"),
      };
    }
    return {
      topicTitle: "How a Computer Works",
      content: [
        "A computer works by turning real-world inputs into binary signals (`0`s and `1`s) and executing instructions through the **Input → Memory → CPU → Output** pipeline:",
        "",
        "1. **Input & Binary Encoding:** Keyboards, mice, microphones, and network packets convert user actions into binary bytes.",
        "2. **Primary Memory (RAM):** Active programs and data are loaded into high-speed volatile RAM so the processor can reach them in nanoseconds.",
        "3. **CPU Fetch-Decode-Execute Cycle:** The Control Unit fetches each instruction from RAM, decodes the opcode, and uses the ALU (Arithmetic Logic Unit) + registers to compute the result.",
        "4. **Persistent Storage & Output:** Long-term files stay on SSD/NVMe storage while the Operating System routes results to displays, speakers, or APIs.",
        "",
        "_(AETHER Verified Knowledge Entry · Computer Architecture)_",
      ].join("\n"),
    };
  }

  // 4. React Component / State / Hooks Pattern
  if (/\breact\b/i.test(lower) && /\b(component|usestate|useeffect|hook|example|code|kaise|bana)\b/i.test(lower)) {
    return {
      topicTitle: "React Component & Hooks",
      content: [
        isHin
          ? "**React Functional Component + `useState` / `useEffect` pattern:**"
          : "**React Functional Component with `useState` & `useEffect`:**",
        "",
        "```tsx",
        'import { useEffect, useState } from "react";',
        "",
        "export function CounterCard({ initial = 0 }: { initial?: number }) {",
        "  const [count, setCount] = useState(initial);",
        "",
        "  useEffect(() => {",
        "    document.title = `Count: ${count}`;",
        "  }, [count]);",
        "",
        "  return (",
        '    <div className="p-4 rounded border">',
        "      <p>Value: {count}</p>",
        "      <button onClick={() => setCount((c) => c + 1)}>Increment</button>",
        "    </div>",
        "  );",
        "}",
        "```",
        "",
        isHin
          ? "**Key Rules:** State update hamesha setter function (`setCount`) se karein aur `useEffect` dependency array (`[count]`) sahi rakhein."
          : "**Key Rules:** Always update state via the setter (`setCount((prev) => ...)`), and list reactive values in the `useEffect` dependency array.",
        "_(AETHER Verified Knowledge Entry · Offline Code Synthesizer)_",
      ].join("\n"),
    };
  }

  // 5. Express REST API Pattern
  if (/\bexpress\b/i.test(lower) && /\b(api|route|server|endpoint|post|get|code|example)\b/i.test(lower)) {
    return {
      topicTitle: "Express REST API",
      content: [
        isHin
          ? "**Express TypeScript REST Endpoint (Input validation + proper error handling):**"
          : "**Express REST API Pattern with Input Validation:**",
        "",
        "```ts",
        'import express from "express";',
        "const app = express();",
        "app.use(express.json());",
        "",
        'app.post("/api/items", (req, res) => {',
        "  const name = typeof req.body?.name === \"string\" ? req.body.name.trim() : \"\";",
        '  if (!name) return res.status(400).json({ error: "name is required" });',
        "  return res.status(201).json({ id: crypto.randomUUID(), name });",
        "});",
        "```",
        "_(AETHER Verified Knowledge Entry · Offline Code Synthesizer)_",
      ].join("\n"),
    };
  }

  // 6. Common Runtime Debugging (CORS, 404, ENOENT, TypeError, async/await)
  if (/\b(cors|enoent|eaddrinuse|typeerror|cannot read properties|undefined is not|404|hydration)\b/i.test(lower)) {
    if (/\bcors\b/i.test(lower)) {
      return {
        topicTitle: "CORS Error Fix",
        content: [
          isHin
            ? "**CORS Error Fix:** Browser security check tab fail hota hai jab frontend origin aur backend origin alag hon aur server `Access-Control-Allow-Origin` header na bheje."
            : "**CORS Error Fix:** Browsers block cross-origin API calls unless the backend sends `Access-Control-Allow-Origin` and handles `OPTIONS` preflight requests.",
          "",
          "1. **Same-Origin Proxy (Best in Vite/React):** Route `/api/*` through Vite's server proxy or Express middleware so frontend and backend share the same origin.",
          "2. **Explicit Server Headers:** On Express, allow only trusted origins (avoid `*` when `Access-Control-Allow-Credentials: true`).",
          "_(AETHER Verified Knowledge Entry · Debugging Guide)_",
        ].join("\n"),
      };
    }
    if (/\benoent\b/i.test(lower)) {
      return {
        topicTitle: "ENOENT File Error Fix",
        content: [
          "**ENOENT (Error NO ENTry)** means the target file or directory path does not exist.",
          "1. Resolve paths relative to `process.cwd()` or `import.meta.dirname` using `path.resolve(...)` instead of assuming working directory.",
          "2. Check `fs.existsSync(targetPath)` before reading and call `fs.mkdirSync(path.dirname(targetPath), { recursive: true })` before writing.",
          "_(AETHER Verified Knowledge Entry · Debugging Guide)_",
        ].join("\n"),
      };
    }
    if (/\beaddrinuse\b/i.test(lower)) {
      return {
        topicTitle: "EADDRINUSE Port Conflict Fix",
        content: [
          "**EADDRINUSE** means another process is already listening on that port (for example `3000`).",
          "- Find and stop the stale process (`lsof -i :3000` or `ss -tulpn | grep 3000`) or bind a free port via `PORT`.",
          "_(AETHER Verified Knowledge Entry · Debugging Guide)_",
        ].join("\n"),
      };
    }
  }

  return null;
}
