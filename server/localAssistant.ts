import {
  isComparisonOrRecommendationQuery,
  type WebSearchResult,
} from "./webSearch.ts";
import {
  type CommunicationReplyOrigin,
  type ConversationTurnInput,
  generateIndependentCommunicationReply,
} from "./communicationEngine.ts";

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
}

const IDENTITY_LABELS: Record<string, string> = {
  aether: "AETHER",
  aeris: "AERIS",
  mikasa: "Mikasa",
  hinata: "Hinata",
  itachi: "Itachi",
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
    if (voiceName === "Itachi") return "Main theek hoon. Shant aur focused — batao kya chal raha hai?";
    if (voiceName === "Mikasa") return "Main theek hoon. Sab ready hai — batao kya karna hai.";
    if (voiceName === "Hinata") return "Main bilkul theek hoon! Aap kaise hain? Bataiye aaj kis cheez par kaam karein?";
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
  if (voiceName === "Mikasa") return "Hey. I'm here — tell me what you need.";
  if (voiceName === "Hinata") return "Hi! Good to see you — what would you like to talk about or work on?";
  if (voiceName === "Itachi") return "Hey. Go ahead — what are we looking into?";
  return "Hey! I'm here — what would you like to explore or work on today?";
}

export function tryDeterministicLocalUtility(
  rawPrompt: string,
  webResults?: WebSearchResult[],
  options?: LocalUtilityOptions
): { content: string; kind: "web" | "utility" | "greeting"; origin: CommunicationReplyOrigin } | null {
  const prompt = rawPrompt.trim();
  const lower = prompt.toLowerCase();

  // 1. Unit conversion & percentage & linear equations
  const conv = tryUnitConversion(prompt);
  if (conv) return { kind: "utility", origin: "deterministic_tool", content: conv };

  const pct = tryPercentageMath(prompt);
  if (pct) return { kind: "utility", origin: "deterministic_tool", content: pct };

  const linear = tryLinearEquation(prompt);
  if (linear) return { kind: "utility", origin: "deterministic_tool", content: linear };

  // 2. Mathematical calculation
  const mathCandidate = prompt
    .replace(/^(?:what is|calculate|compute|solve|eval)\s+/i, "")
    .replace(/\?+$/, "")
    .trim();
  if (/[0-9]/.test(mathCandidate) && /[+\-*/^%()]/.test(mathCandidate)) {
    const result = evaluateMathExpression(mathCandidate);
    if (result !== null) {
      return {
        kind: "utility",
        origin: "deterministic_tool",
        content: `\`${mathCandidate}\` = **${result}**`,
      };
    }
  }

  // 3. Live web search synthesis when web results are available
  if (webResults && webResults.length > 0) {
    const wantsCompare = isComparisonOrRecommendationQuery(prompt);
    const lines = webResults.slice(0, 6).map((r, idx) => {
      const metaParts = [
        r.source,
        r.publishedAt ? `Date: ${r.publishedAt}` : null,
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

    const header = wantsCompare
      ? `Here is multi-source comparison evidence retrieved for **${prompt}**:`
      : `Here are verified multi-website findings for **${prompt}**:`;

    const sections = [header, "", ...lines];
    if (wantsCompare && webResults.length >= 2) {
      const top = webResults[0];
      const alt = webResults.find(
        (r) =>
          r.url !== top.url &&
          (r.source === "GitHub" ||
            r.source === "npm" ||
            r.source === "PyPI" ||
            /\bfree|open[- ]source\b/i.test(`${r.title} ${r.snippet}`))
      );
      sections.push(
        "",
        "**Quick Evidence Summary:**",
        `- **Top Ranked Source:** [${top.title}](${top.url}) (${top.reliabilityTier ?? top.source})`,
        ...(alt
          ? [`- **Open-Source / Free Candidate:** [${alt.title}](${alt.url})`]
          : [])
      );
    }

    return {
      kind: "web",
      origin: "web_grounded",
      content: sections.join("\n"),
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

  // 5. Text summarization / formatting request
  if (/^(summarize|bullets|bullet points|format json|word count)\b/i.test(lower)) {
    const body = prompt
      .replace(/^(summarize|bullets|bullet points|format json|word count)[:\s-]*/i, "")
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
    const sentences = body
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (sentences.length > 0) {
      return {
        kind: "utility",
        origin: "deterministic_tool",
        content: sentences.slice(0, 5).map((s) => `- ${s}`).join("\n"),
      };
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

  // 7. AETHER Independent Communication, NLU, Adaptive Teaching & Multi-Turn Reply
  const commReply = generateIndependentCommunicationReply({
    prompt,
    history: options?.history,
    webResults,
    voiceIdentity: options?.voiceIdentity,
    activeCompanion: options?.activeCompanion,
    manualPreferredLocale: options?.manualPreferredLocale,
  });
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
  }).content;
}
