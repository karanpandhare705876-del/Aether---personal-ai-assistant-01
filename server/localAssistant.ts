import { type WebSearchResult } from "./webSearch.ts";
import {
  type CommunicationReplyOrigin,
  type ConversationTurnInput,
  generateIndependentCommunicationReply,
} from "./communicationEngine.ts";
import {
  summarizeWithTextRank,
  synthesizeWebSearchAnswer,
  tryAdvancedDeterministicTools,
} from "./extractiveNlgEngine.ts";
import { searchDatasetAndKnowledgeFts } from "./knowledgeDatasetSync.ts";

function tryLinearEquation(input: string): string | null {
  const cleaned = input
    .replace(/^(?:solve|find\s+[a-z]|calculate|what\s+is)\s+/i, "")
    .replace(/\?+$/, "")
    .replace(/\s+/g, "");
  // Match simple linear equations of the form ax + b = c or b + ax = c
  const match = cleaned.match(/^([+-]?\d*(?:\.\d+)?)([a-z])([+-]\d+(?:\.\d+)?)?=([+-]?\d+(?:\.\d+)?)$/i);
  if (!match) return null;
  const coeffRaw = match[1];
  const variable = match[2];
  const constRaw = match[3] ?? "0";
  const rhs = Number(match[4]);

  const a = coeffRaw === "" || coeffRaw === "+" ? 1 : coeffRaw === "-" ? -1 : Number(coeffRaw);
  const b = Number(constRaw);
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(rhs) || a === 0) {
    return null;
  }
  const shifted = rhs - b;
  const x = shifted / a;
  if (!Number.isFinite(x)) return null;
  const formatted = Number(x.toFixed(6));
  const steps = [
    `**Equation:** \`${cleaned}\``,
    b !== 0 ? `1. Subtract/move constant: \`${a}${variable} = ${rhs} - (${b}) = ${Number(shifted.toFixed(6))}\`` : null,
    a !== 1 ? `${b !== 0 ? "2" : "1"}. Divide by ${a}: \`${variable} = ${Number(shifted.toFixed(6))} / ${a}\`` : null,
    `**Result:** **${variable} = ${formatted}**`,
  ].filter(Boolean);
  return steps.join("\n");
}

function tryPercentageMath(input: string): string | null {
  const m = input
    .trim()
    .toLowerCase()
    .match(/^(?:what\s+is|calculate|find)?\s*(-?\d+(?:\.\d+)?)\s*%\s*of\s*(-?\d+(?:\.\d+)?)\??$/i);
  if (!m) return null;
  const pct = Number(m[1]);
  const base = Number(m[2]);
  if (!Number.isFinite(pct) || !Number.isFinite(base)) return null;
  const out = Number(((pct / 100) * base).toFixed(6));
  return `\`${pct}% of ${base}\` = (${pct} / 100) × ${base} = **${out}**`;
}

// Safe recursive-descent arithmetic evaluator (no eval / Function)
function evaluateMathExpression(expr: string): number | null {
  const cleaned = expr
    .toLowerCase()
    .replace(/\bpi\b/g, String(Math.PI))
    .replace(/\be\b/g, String(Math.E))
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/[−–—]/g, "-")
    .replace(/\s+/g, "");

  if (!/^[0-9+\-*/().^%,a-z]+$/.test(cleaned)) return null;

  let pos = 0;

  function peek(): string {
    return cleaned[pos] ?? "";
  }
  function consume(): string {
    return cleaned[pos++] ?? "";
  }

  function parseExpression(): number {
    let val = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = consume();
      const right = parseTerm();
      val = op === "+" ? val + right : val - right;
    }
    return val;
  }

  function parseTerm(): number {
    let val = parsePower();
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const op = consume();
      const right = parsePower();
      if (op === "*") val *= right;
      else if (op === "/") {
        if (right === 0) throw new Error("Division by zero");
        val /= right;
      } else {
        val %= right;
      }
    }
    return val;
  }

  function parsePower(): number {
    let base = parseUnary();
    if (peek() === "^") {
      consume();
      const exp = parsePower();
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek() === "+") {
      consume();
      return parseUnary();
    }
    if (peek() === "-") {
      consume();
      return -parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    if (peek() === "(") {
      consume();
      const val = parseExpression();
      if (consume() !== ")") throw new Error("Mismatched parentheses");
      return val;
    }

    if (/[a-z]/.test(peek())) {
      let fn = "";
      while (/[a-z]/.test(peek())) fn += consume();
      if (consume() !== "(") throw new Error("Expected '(' after function");
      const arg = parseExpression();
      if (consume() !== ")") throw new Error("Expected ')'");
      const map: Record<string, (n: number) => number> = {
        sqrt: Math.sqrt,
        abs: Math.abs,
        round: Math.round,
        floor: Math.floor,
        ceil: Math.ceil,
        sin: Math.sin,
        cos: Math.cos,
        tan: Math.tan,
        log: Math.log10,
        ln: Math.log,
      };
      if (!map[fn]) throw new Error(`Unknown function: ${fn}`);
      return map[fn](arg);
    }

    let numStr = "";
    while (/[0-9.]/.test(peek())) numStr += consume();
    if (!numStr) throw new Error("Unexpected token");
    const parsed = Number(numStr);
    if (!Number.isFinite(parsed)) throw new Error("Invalid number");
    return parsed;
  }

  try {
    const result = parseExpression();
    if (pos !== cleaned.length || !Number.isFinite(result)) return null;
    return Number(result.toPrecision(12));
  } catch {
    return null;
  }
}

function tryUnitConversion(input: string): string | null {
  const m = input
    .trim()
    .toLowerCase()
    .match(
      /^(?:convert\s+)?(-?\d+(?:\.\d+)?)\s*(km|miles?|mi|m|cm|kg|lbs?|pounds?|c|celsius|f|fahrenheit|gb|mb)\s+(?:to|in)\s+(km|miles?|mi|m|cm|kg|lbs?|pounds?|c|celsius|f|fahrenheit|gb|mb)\??$/i
    );
  if (!m) return null;
  const val = Number(m[1]);
  const from = m[2].toLowerCase();
  const to = m[3].toLowerCase();

  const norm = (u: string) => {
    if (u === "mile" || u === "miles") return "mi";
    if (u === "lb" || u === "lbs" || u === "pound" || u === "pounds") return "lb";
    if (u === "celsius") return "c";
    if (u === "fahrenheit") return "f";
    return u;
  };
  const f = norm(from);
  const t = norm(to);

  let out: number | null = null;
  if (f === "km" && t === "mi") out = val * 0.621371;
  else if (f === "mi" && t === "km") out = val * 1.60934;
  else if (f === "m" && t === "cm") out = val * 100;
  else if (f === "cm" && t === "m") out = val / 100;
  else if (f === "kg" && t === "lb") out = val * 2.20462;
  else if (f === "lb" && t === "kg") out = val / 2.20462;
  else if (f === "c" && t === "f") out = (val * 9) / 5 + 32;
  else if (f === "f" && t === "c") out = ((val - 32) * 5) / 9;
  else if (f === "gb" && t === "mb") out = val * 1024;
  else if (f === "mb" && t === "gb") out = val / 1024;

  if (out === null) return null;
  return `\`${val} ${f}\` = **${Number(out.toFixed(4))} ${t}**`;
}

export interface LocalUtilityOptions {
  voiceIdentity?: string;
  personalityMode?: string;
  activeCompanion?: "aether" | "aeris";
  history?: ConversationTurnInput[];
  manualPreferredLocale?: string;
  memoryContext?: string;
  knowledgeContext?: string;
}

const IDENTITY_LABELS: Record<string, string> = {
  aether: "AETHER",
  aeris: "AERIS",
  lyra: "LYRA",
  sera: "SERA",
  orion: "ORION",
};

function buildNaturalGreeting(rawLower: string, opts?: LocalUtilityOptions): string {
  const isAetherCore = opts?.activeCompanion === "aether";
  const voiceName = IDENTITY_LABELS[opts?.voiceIdentity ?? "aeris"] ?? "AERIS";

  if (/^(who are you|tum kaun ho|kaun ho)\b/i.test(rawLower)) {
    if (isAetherCore) {
      return "Hello. I am AETHER Core, the central analytical intelligence powering this platform. What would you like to analyze or work on today?";
    }
    if (voiceName === "AERIS" || voiceName === "AETHER") {
      return "Hello! I am AERIS, AETHER's AI companion. How can I help you today?";
    }
    return `Hello! I'm AERIS (${voiceName} voice profile), AETHER's AI companion. What's on your mind?`;
  }

  if (/^help\b/i.test(rawLower)) {
    return isAetherCore
      ? "I am AETHER Core. I can analyze technical problems, reason step-by-step, explain concepts, assist with code, and coordinate research. State what you want to examine."
      : "I can help you with questions, learning, programming, research, languages, explanations, and many other tasks. Tell me what you'd like to do!";
  }

  if (/^(namaste|kaise ho|kya haal|how are you|sab badhiya|kya chal raha)\b/i.test(rawLower)) {
    if (isAetherCore) {
      return "AETHER Core online hai — shant aur ready. Aaj kis system, sawaal, ya analysis par kaam karein?";
    }
    if (voiceName === "ORION") return "Main theek hoon. Shant aur focused — batao kya chal raha hai?";
    if (voiceName === "LYRA") return "Main theek hoon. Sab ready hai — batao kya karna hai.";
    if (voiceName === "SERA") return "Main bilkul theek hoon! Aap kaise hain? Bataiye aaj kis cheez par kaam karein?";
    return "Main badhiya hoon! Sab ready hai — batao aaj kis cheez pe kaam karein?";
  }

  if (/^(good morning|morning|gm)\b/i.test(rawLower)) {
    return isAetherCore
      ? "Good morning. AETHER Core is online — what shall we analyze first today?"
      : "Good morning. Ready whenever you are — what's first today?";
  }
  if (/^(good afternoon|good evening|good night)\b/i.test(rawLower)) {
    return rawLower.startsWith("good night")
      ? isAetherCore
        ? "Good night. AETHER Core will keep context intact for your next session."
        : "Good night — rest well, and ping me anytime you pick things back up."
      : isAetherCore
      ? "Good day. AETHER Core is ready — what would you like to analyze?"
      : "Hey there. What's on your mind right now?";
  }

  if (isAetherCore) return "Hello. AETHER Core is online — what would you like to analyze or work on?";
  if (voiceName === "LYRA") return "Hey. I'm here — tell me what you need.";
  if (voiceName === "SERA") return "Hi! Good to see you — what would you like to talk about or work on?";
  if (voiceName === "ORION") return "Hey. Go ahead — what are we looking into?";
  return "Hey! I'm here — what would you like to explore or work on today?";
}

export function tryDeterministicLocalUtility(
  rawPrompt: string,
  webResults?: WebSearchResult[],
  options?: LocalUtilityOptions
): { content: string; kind: "web" | "utility" | "greeting"; origin: CommunicationReplyOrigin } | null {
  const prompt = rawPrompt.trim();
  const lower = prompt.toLowerCase();

  // 1. Unit conversion, percentage, linear equations & advanced deterministic tools (quadratic, stats, base, dev tools)
  const conv = tryUnitConversion(prompt);
  if (conv) return { kind: "utility", origin: "deterministic_tool", content: conv };

  const pct = tryPercentageMath(prompt);
  if (pct) return { kind: "utility", origin: "deterministic_tool", content: pct };

  const linear = tryLinearEquation(prompt);
  if (linear) return { kind: "utility", origin: "deterministic_tool", content: linear };

  const advTool = tryAdvancedDeterministicTools(prompt);
  if (advTool) return { kind: "utility", origin: "deterministic_tool", content: advTool };

  // 2. Mathematical calculation (normalize Unicode ×, ÷, − before operator detection)
  const rawMathCandidate = prompt
    .replace(/^(?:what is|calculate|compute|solve|eval)\s+/i, "")
    .replace(/\?+$/, "")
    .trim();
  const mathCandidate = rawMathCandidate
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/[−–—]/g, "-");
  if (/[0-9]/.test(mathCandidate) && /[+\-*/^%()]/.test(mathCandidate)) {
    const result = evaluateMathExpression(mathCandidate);
    if (result !== null) {
      return {
        kind: "utility",
        origin: "deterministic_tool",
        content: `\`${rawMathCandidate}\` = **${result}**`,
      };
    }
  }

  // 2b. Deterministic date arithmetic & digital storage conversion
  const dataSizeMatch = lower.match(/^(\d+(?:\.\d+)?)\s*(b|bytes|kb|mb|gb|tb|kib|mib|gib)\s+(?:to|in|into)\s+(b|bytes|kb|mb|gb|tb|kib|mib|gib)\??$/i);
  if (dataSizeMatch) {
    const units: Record<string, number> = {
      b: 1, bytes: 1, kb: 1000, mb: 1e6, gb: 1e9, tb: 1e12,
      kib: 1024, mib: 1024 ** 2, gib: 1024 ** 3,
    };
    const val = Number(dataSizeMatch[1]);
    const fromU = dataSizeMatch[2].toLowerCase();
    const toU = dataSizeMatch[3].toLowerCase();
    const out = (val * units[fromU]) / units[toU];
    if (Number.isFinite(out)) {
      return {
        kind: "utility",
        origin: "deterministic_tool",
        content: `**${val} ${fromU.toUpperCase()}** = **${Number(out.toPrecision(6))} ${toU.toUpperCase()}**`,
      };
    }
  }
  const daysDiffMatch = lower.match(/days?\s+(?:between|from)\s+(\d{4}-\d{2}-\d{2})\s+(?:and|to)\s+(\d{4}-\d{2}-\d{2})/i);
  if (daysDiffMatch) {
    const d1 = Date.parse(daysDiffMatch[1] + "T00:00:00Z");
    const d2 = Date.parse(daysDiffMatch[2] + "T00:00:00Z");
    if (Number.isFinite(d1) && Number.isFinite(d2)) {
      const days = Math.round(Math.abs(d2 - d1) / 86_400_000);
      return {
        kind: "utility",
        origin: "deterministic_tool",
        content: `Between **${daysDiffMatch[1]}** and **${daysDiffMatch[2]}**: **${days} day${days === 1 ? "" : "s"}** (${Math.round((days / 7) * 10) / 10} weeks).`,
      };
    }
  }

  // 3. Live web search TextRank + BM25 synthesis when web results are available
  if (webResults && webResults.length > 0) {
    return {
      kind: "web",
      origin: "web_grounded",
      content: synthesizeWebSearchAnswer(prompt, webResults),
    };
  }

  // 4. Date / Time
  if (
    /\b(date|time|today|day of week|current year)\b/i.test(lower) &&
    !/\b(research|news|ai|model|weather|price|compare)\b/i.test(lower) &&
    prompt.length < 70
  ) {
    const now = new Date();
    return {
      kind: "utility",
      origin: "deterministic_tool",
      content: [
        `**Date:** ${now.toLocaleDateString("en-US", {
          weekday: "long",
          year: "numeric",
          month: "long",
          day: "numeric",
        })}`,
        `**UTC Time:** ${now.toUTCString()}`,
      ].join("\n"),
    };
  }

  // 5. TextRank extractive summarization / formatting request
  if (/^(summarize|tldr|summary|bullets|bullet points|key points|format json|word count)\b/i.test(lower)) {
    const body = prompt
      .replace(/^(summarize|tldr|summary|bullets|bullet points|key points|format json|word count)[:\s-]*/i, "")
      .trim();
    if (lower.startsWith("format json")) {
      try {
        const parsed = JSON.parse(body);
        return {
          kind: "utility",
          origin: "deterministic_tool",
          content: "```json\n" + JSON.stringify(parsed, null, 2) + "\n```",
        };
      } catch (err) {
        return {
          kind: "utility",
          origin: "deterministic_tool",
          content: `Invalid JSON input: ${err instanceof Error ? err.message : "parse error"}`,
        };
      }
    }
    if (lower.startsWith("word count")) {
      const words = body ? body.split(/\s+/).length : 0;
      return {
        kind: "utility",
        origin: "deterministic_tool",
        content: `${words} words · ${body.length} characters · ${body.split(/\n+/).length} line(s).`,
      };
    }
    if (body.length > 0) {
      const ranked = summarizeWithTextRank(body, { maxSentences: 4, maxChars: 900 });
      if (ranked.sentences.length > 0) {
        return {
          kind: "utility",
          origin: "deterministic_tool",
          content: [
            "**TextRank Summary:**",
            ...ranked.sentences.map((s) => `- ${s.text}`),
          ].join("\n"),
        };
      }
    }
  }

  // 6. Natural casual greeting / intro
  if (
    /^(hi+|hello+|hey+|yo|hii+|namaste|kaise ho|kya haal|how are you|what's up|whats up|good morning|morning|gm|good afternoon|good evening|good night|who are you|tum kaun ho)[?!.,\s]*$/i.test(
      lower
    )
  ) {
    return {
      kind: "greeting",
      origin: "deterministic_tool",
      content: buildNaturalGreeting(lower, options),
    };
  }

  // 7. AETHER Independent Communication, NLU, Adaptive Teaching, Extractive Context QA & Multi-Turn Reply
  const commReply = generateIndependentCommunicationReply({
    prompt,
    history: options?.history,
    webResults,
    voiceIdentity: options?.voiceIdentity,
    activeCompanion: options?.activeCompanion,
    manualPreferredLocale: options?.manualPreferredLocale,
    memoryContext: options?.memoryContext,
    knowledgeContext: options?.knowledgeContext,
  });

  // 7b. Enrich or replace generic extractive fallback with high-confidence hits from SQLite FTS5 + Fuse.js datasets
  if (
    !commReply.usedWeb &&
    prompt.trim().length >= 4 &&
    /Extractive Context Synthesis|couldn't find an exact|I don't have enough|Sources: Relevant Personal Knowledge/i.test(
      commReply.content
    )
  ) {
    try {
      const fts = searchDatasetAndKnowledgeFts({ query: prompt, limit: 4 });
      if (fts.ok && fts.hits.length > 0 && fts.hits[0].score >= 0.12) {
        const top = fts.hits[0];
        const extras = fts.hits.slice(1, 3);
        const attr = top.sourceUrl
          ? `_Source: ${top.datasetId || "local"} (${top.license || "permissive"}) — ${top.sourceUrl}_`
          : `_Source: ${top.datasetId || "AETHER Local KB"}_`;
        const lines = [
          `**${top.title}**`,
          top.snippet,
          "",
          attr,
          ...(extras.length > 0
            ? ["", "**Related Offline Facts:**", ...extras.map((h) => `- **${h.title}** — ${h.snippet.slice(0, 140)}`)]
            : []),
        ];
        return {
          kind: "utility",
          origin: "knowledge_lesson",
          content: lines.join("\n"),
        };
      }
    } catch {
      // Keep original communication reply if DB search unavailable
    }
  }

  return {
    kind: commReply.usedWeb ? "web" : "utility",
    origin: commReply.replyOrigin,
    content: commReply.content,
  };
}

export function generateBuiltinResponse(
  rawPrompt: string,
  webResults?: WebSearchResult[],
  options?: LocalUtilityOptions
): string {
  const utility = tryDeterministicLocalUtility(rawPrompt, webResults, options);
  if (utility) return utility.content;
  return generateIndependentCommunicationReply({
    prompt: rawPrompt,
    history: options?.history,
    webResults,
    voiceIdentity: options?.voiceIdentity,
    activeCompanion: options?.activeCompanion,
    manualPreferredLocale: options?.manualPreferredLocale,
    memoryContext: options?.memoryContext,
    knowledgeContext: options?.knowledgeContext,
  }).content;
}
