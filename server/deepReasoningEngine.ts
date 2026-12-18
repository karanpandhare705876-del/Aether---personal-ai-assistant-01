import { queryKnowledgeGraphContext, type KnowledgeGraphQueryContext } from "./knowledgeGraph.ts";
import {
  computeMultilingualEmbedding,
  cosineSimilarity,
  detectTextLanguageDetailed,
  expandMultilingualQuery,
  extractNormalizedTokens,
  type DetectedTextLanguage,
} from "./semanticEmbeddings.ts";
import { extractAnswerFromContexts, type ExtractiveContextSource } from "./extractiveNlgEngine.ts";

export type DeepQuestionIntent =
  | "logic_deduction"
  | "logic_induction"
  | "causal_reasoning"
  | "math_science"
  | "coding_cs"
  | "data_doc_analysis"
  | "comparison"
  | "multi_part"
  | "planning"
  | "ambiguous_unanswerable"
  | "factual_explanation";

export type UncertaintyLevel = "high_confidence" | "moderate_confidence" | "uncertain";

export interface ContradictionFinding {
  kind: "numeric_conflict" | "polarity_conflict" | "knowledge_graph_conflict" | "premise_conflict";
  subject: string;
  sourceA: string;
  claimA: string;
  sourceB: string;
  claimB: string;
  explanation: string;
}

export interface DeepNluAnalysis {
  rawQuery: string;
  resolvedQuery: string;
  language: DetectedTextLanguage;
  intent: DeepQuestionIntent;
  isFollowUp: boolean;
  resolvedReferent?: string;
  subQuestions: string[];
  comparisonEntities?: { a: string; b: string };
  missingInformation: string[];
  ambiguousReason?: string;
  entities: string[];
}

export interface DeepReasoningResult {
  answered: boolean;
  method:
    | "deductive_logic"
    | "inductive_pattern"
    | "causal_analysis"
    | "multi_source_synthesis"
    | "clarification_or_uncertain"
    | "not_applicable";
  language: DetectedTextLanguage;
  intent: DeepQuestionIntent;
  resolvedQuery: string;
  subProblems: string[];
  missingInformation: string[];
  reasoningSteps: string[];
  contradictions: ContradictionFinding[];
  knowledgeGraphContext: KnowledgeGraphQueryContext;
  confidence: number;
  uncertaintyLevel: UncertaintyLevel;
  answer: string;
}

// --- 1. Reciprocal Rank Fusion (Cormack & Clarke 2009, k = 60) & MMR ---

export function fuseRankedListsWithRRF<T>(
  rankedLists: Array<{ name: string; weight?: number; items: T[] }>,
  getId: (item: T) => string,
  k = 60
): Array<{ item: T; rrfScore: number; channels: string[]; bestRank: number }> {
  const fused = new Map<
    string,
    { item: T; rrfScore: number; channels: string[]; bestRank: number }
  >();

  for (const list of rankedLists) {
    const weight = list.weight ?? 1.0;
    list.items.forEach((item, idx) => {
      const id = getId(item);
      const rank = idx + 1;
      const contrib = weight / (k + rank);
      const existing = fused.get(id);
      if (existing) {
        existing.rrfScore += contrib;
        if (!existing.channels.includes(list.name)) existing.channels.push(list.name);
        existing.bestRank = Math.min(existing.bestRank, rank);
      } else {
        fused.set(id, {
          item,
          rrfScore: contrib,
          channels: [list.name],
          bestRank: rank,
        });
      }
    });
  }

  return [...fused.values()].sort(
    (a, b) => b.rrfScore - a.rrfScore || a.bestRank - b.bestRank
  );
}

export function rerankWithMMR<T>(
  candidates: T[],
  getScore: (item: T) => number,
  getText: (item: T) => string,
  limit = 6,
  lambda = 0.72
): T[] {
  if (candidates.length <= 1) return candidates.slice(0, limit);
  const vectors = new Map<T, number[]>();
  for (const c of candidates) {
    vectors.set(c, computeMultilingualEmbedding(getText(c).slice(0, 700)));
  }

  const maxScore = Math.max(...candidates.map(getScore), 1e-6);
  const remaining = [...candidates].sort((a, b) => getScore(b) - getScore(a));
  const selected: T[] = [];

  while (selected.length < limit && remaining.length > 0) {
    let bestIdx = 0;
    let bestVal = -Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      const normRel = getScore(cand) / maxScore;
      let maxRedundancy = 0;
      const candVec = vectors.get(cand)!;
      for (const s of selected) {
        const sim = cosineSimilarity(candVec, vectors.get(s)!);
        if (sim > maxRedundancy) maxRedundancy = sim;
      }
      const mmr = lambda * normRel - (1 - lambda) * maxRedundancy;
      if (mmr > bestVal) {
        bestVal = mmr;
        bestIdx = i;
      }
    }
    const [chosen] = remaining.splice(bestIdx, 1);
    selected.push(chosen);
  }

  return selected;
}

// --- 2. Deep NLU, Follow-Up Resolution & Decomposition ---

const FOLLOWUP_PRONOUN_RE =
  /\b(it|this|that|they|them|their|its|he|she|above|previous|same|iska|isko|iske|isme|uska|usko|usme|ispe|uspe|ise|use|yah|wah|इसका|इसके|इसमें|उसका|यह|वह)\b/i;

export function decomposeComplexQuestion(query: string): {
  subQuestions: string[];
  comparisonEntities?: { a: string; b: string };
} {
  const clean = query.trim();

  // Comparison check
  const cmpNoQ = clean.replace(/[?？.]+$/g, "").trim();
  const cmpPatterns: RegExp[] = [
    /(?:compare|comparison\s+between|difference\s+between|distinguish\s+between|contrast)\s+(.+?)\s+(?:and|vs\.?|versus|with|aur|or)\s+(.+)/i,
    /^(.+?)\s+(?:vs\.?|versus)\s+(.+)$/i,
    /^(.+?)\s+(?:aur|or|and)\s+(.+?)\s+(?:mein|me|के बीच|में)\s+(?:kya\s+)?(?:antar|fark|difference|अंतर|फर्क)/i,
    /^(.+?)\s+(?:तथा|और)\s+(.+?)\s+के बीच अंतर/i,
  ];
  for (const re of cmpPatterns) {
    const m = cmpNoQ.match(re);
    if (m?.[1] && m?.[2]) {
      const a = m[1].replace(/^(?:what is the|what are|the)\s+/i, "").trim();
      const b = m[2].replace(/\s+(?:in detail|mein|me|kya hai|explain)$/i, "").trim();
      if (a.length >= 2 && b.length >= 2) {
        return {
          subQuestions: [a, b],
          comparisonEntities: { a, b },
        };
      }
    }
  }

  // Numbered steps or questions: "1. ... 2. ... 3. ..."
  const numbered = clean
    .split(/(?:^|\s)[1-5][.)]\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 5);
  if (numbered.length >= 2) {
    return { subQuestions: numbered.slice(0, 5) };
  }

  // Multiple sentences or question-mark splits (excluding premise-conclusion logic tasks)
  const isPremiseLogic = /\b(all\s+\w+\s+are|every\s+\w+\s+is|no\s+\w+\s+is|if\s+.+\s+then|truth table|satisfiable|tautology|next number|sequence)\b/i.test(
    clean
  );
  if (!isPremiseLogic) {
    const multiQ = clean
      .split(/\?\s+|\n+|;\s+/)
      .map((s) => s.replace(/^(?:and|also|aur|tatha|और|तथा)\s+/i, "").trim())
      .filter((s) => s.length >= 6);
    if (multiQ.length >= 2) {
      return { subQuestions: multiQ.slice(0, 5) };
    }

    const conjMatch = clean.match(
      /^(.{10,}?)(?:,\s*|\s+)(?:and\s+how|and\s+what|and\s+why|and\s+explain|and\s+give|also\s+explain|aur\s+batao|aur\s+kaise|aur\s+kya|तथा\s+|और\s+कैसे)(.{6,})$/i
    );
    if (conjMatch?.[1] && conjMatch?.[2]) {
      return { subQuestions: [conjMatch[1].trim(), conjMatch[2].trim()] };
    }
  }

  return { subQuestions: [clean] };
}

export function analyzeDeepNlu(params: {
  query: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
}): DeepNluAnalysis {
  const rawQuery = params.query.trim();
  const language = detectTextLanguageDetailed(rawQuery);
  const lower = rawQuery.toLowerCase();
  const history = params.history ?? [];

  // Extract prior topic from history if follow-up pronoun / short continuation is detected
  const words = rawQuery.split(/\s+/).filter(Boolean);
  const looksFollowUp =
    history.length > 0 &&
    (FOLLOWUP_PRONOUN_RE.test(rawQuery) ||
      (words.length <= 6 &&
        /^(why|how|example|more|details|what about|aur|kyon|kaise|example do|explain more)\b/i.test(lower)));

  let resolvedReferent: string | undefined;
  let resolvedQuery = rawQuery;
  if (looksFollowUp) {
    for (let i = history.length - 1; i >= 0; i--) {
      const turn = history[i];
      if (turn.role !== "user") continue;
      const cleanedPrev = turn.content
        .replace(/^(?:what is|what are|explain|define|tell me about|how does|kya hai)\s+/i, "")
        .replace(/[?!.]+$/g, "")
        .trim();
      const prevTokens = extractNormalizedTokens(cleanedPrev, 10);
      if (prevTokens.length >= 1 && !/^(hi|hello|hey|ok|yes|no|why|how)$/i.test(cleanedPrev)) {
        resolvedReferent = cleanedPrev.slice(0, 90);
        resolvedQuery = `${rawQuery} (Context: ${resolvedReferent})`;
        break;
      }
    }
  }

  const decomp = decomposeComplexQuestion(rawQuery);
  const entities = Array.from(
    new Set(
      rawQuery.match(/\b[A-Z][A-Za-z0-9_-]{2,32}\b/g) ?? []
    )
  ).slice(0, 10);

  // Ambiguity & missing information check
  const missingInformation: string[] = [];
  let ambiguousReason: string | undefined;

  if (
    FOLLOWUP_PRONOUN_RE.test(rawQuery) &&
    words.length <= 6 &&
    history.length === 0 &&
    !/\b(what is this|it is|this is)\b/i.test(lower)
  ) {
    missingInformation.push("No prior conversation context for pronoun/referent ('it/this/that/iska').");
    ambiguousReason = "Underspecified referent without surrounding context.";
  }

  if (
    /\b(tomorrow|next year|202[89]|20[3-9]\d|3\d{3})\b/i.test(lower) &&
    /\b(stock|share price|bitcoin|price|winner|election|score|who will win)\b/i.test(lower)
  ) {
    missingInformation.push("Future market price or unoccurred real-world event cannot be deterministically verified.");
    ambiguousReason = "Unobservable future outcome.";
  }

  if (
    /\b(password|secret api key|private prescription|confidential medical|credit card|ssn)\b/i.test(lower)
  ) {
    missingInformation.push("Private/confidential personal or secret credentials are inaccessible.");
    ambiguousReason = "Private or non-public data.";
  }

  // Classify deep intent
  let intent: DeepQuestionIntent = "factual_explanation";
  if (ambiguousReason) {
    intent = "ambiguous_unanswerable";
  } else if (
    /\b(all\s+\w+\s+are|every\s+\w+\s+is|no\s+\w+\s+is|if\s+.+\bthen\b|modus ponens|modus tollens|syllogism|truth table|tautology|satisfiable|propositional)\b/i.test(
      rawQuery
    ) ||
    /(\bAND\b|\bOR\b|\bIMPLIES\b|\bIFF\b|\bXOR\b|->|<->)/.test(rawQuery)
  ) {
    intent = "logic_deduction";
  } else if (
    /\b(next\s+(?:number|term|in\s+(?:the\s+)?sequence)|pattern\s+in|sequence|series)\b/i.test(lower) &&
    (rawQuery.match(/-?\d+(?:\.\d+)?/g) ?? []).length >= 3
  ) {
    intent = "logic_induction";
  } else if (
    /\b(what happens if|root cause|causal|why did|if\s+.+\s+fails|counterfactual|leads to|results in|consequence of)\b/i.test(
      lower
    )
  ) {
    intent = "causal_reasoning";
  } else if (decomp.comparisonEntities) {
    intent = "comparison";
  } else if (decomp.subQuestions.length >= 2) {
    intent = "multi_part";
  } else if (
    /\b(solve|equation|linear system|derivative|integral|integrate|bayes|probability|factorial|gcd|lcm|prime|cidr|subnet|ohm|kinetic|ideal gas|ph of|molarity|calculate|compute|convert)\b/i.test(
      lower
    )
  ) {
    intent = "math_science";
  } else if (
    /```/.test(rawQuery) ||
    /\b(debug|bug|syntax error|time complexity|space complexity|big[- ]?o|binary search|merge sort|quicksort|dijkstra|bfs|dfs|cap theorem|acid|b-tree|mutex|deadlock|refactor)\b/i.test(
      lower
    )
  ) {
    intent = "coding_cs";
  } else if (
    rawQuery.length > 1100 ||
    /\b(csv|json|dataset|outlier|correlation|regression|mean|median|std dev|document above|passage above|according to the text)\b/i.test(
      lower
    )
  ) {
    intent = "data_doc_analysis";
  } else if (/\b(plan|roadmap|schedule|strategy|steps to build)\b/i.test(lower)) {
    intent = "planning";
  }

  return {
    rawQuery,
    resolvedQuery,
    language,
    intent,
    isFollowUp: looksFollowUp && Boolean(resolvedReferent),
    resolvedReferent,
    subQuestions: decomp.subQuestions,
    comparisonEntities: decomp.comparisonEntities,
    missingInformation,
    ambiguousReason,
    entities,
  };
}

// --- 3. Deductive Logic Engine (Syllogisms + Conditional Chains + Truth Tables) ---

function tokenizeBooleanFormula(expr: string): Array<{ type: "VAR" | "OP" | "LPAREN" | "RPAREN"; value: string }> {
  const normalized = expr
    .replace(/<->|↔|\biff\b/gi, " IFF ")
    .replace(/->|⇒|→|\bimplies\b/gi, " IMPLIES ")
    .replace(/&&|∧|\band\b/gi, " AND ")
    .replace(/\|\||∨|\bor\b/gi, " OR ")
    .replace(/\bxor\b|⊕/gi, " XOR ")
    .replace(/!|¬|~/g, " NOT ")
    .replace(/\bnot\b/gi, " NOT ");

  const tokens: Array<{ type: "VAR" | "OP" | "LPAREN" | "RPAREN"; value: string }> = [];
  const re = /\(|\)|\b(?:AND|OR|NOT|IMPLIES|IFF|XOR)\b|\b[A-Za-z][A-Za-z0-9_]{0,15}\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(normalized)) !== null) {
    const tok = m[0];
    if (tok === "(") tokens.push({ type: "LPAREN", value: "(" });
    else if (tok === ")") tokens.push({ type: "RPAREN", value: ")" });
    else if (["AND", "OR", "NOT", "IMPLIES", "IFF", "XOR"].includes(tok)) {
      tokens.push({ type: "OP", value: tok });
    } else {
      tokens.push({ type: "VAR", value: tok });
    }
  }
  return tokens;
}

function evaluateBooleanAst(
  tokens: Array<{ type: "VAR" | "OP" | "LPAREN" | "RPAREN"; value: string }>,
  env: Record<string, boolean>
): boolean {
  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseIff(): boolean {
    let left = parseImplies();
    while (peek()?.type === "OP" && peek()?.value === "IFF") {
      consume();
      const right = parseImplies();
      left = left === right;
    }
    return left;
  }
  function parseImplies(): boolean {
    const left = parseOr();
    if (peek()?.type === "OP" && peek()?.value === "IMPLIES") {
      consume();
      const right = parseImplies();
      return !left || right;
    }
    return left;
  }
  function parseOr(): boolean {
    let left = parseXor();
    while (peek()?.type === "OP" && peek()?.value === "OR") {
      consume();
      const right = parseXor();
      left = left || right;
    }
    return left;
  }
  function parseXor(): boolean {
    let left = parseAnd();
    while (peek()?.type === "OP" && peek()?.value === "XOR") {
      consume();
      const right = parseAnd();
      left = left !== right;
    }
    return left;
  }
  function parseAnd(): boolean {
    let left = parseNot();
    while (peek()?.type === "OP" && peek()?.value === "AND") {
      consume();
      const right = parseNot();
      left = left && right;
    }
    return left;
  }
  function parseNot(): boolean {
    if (peek()?.type === "OP" && peek()?.value === "NOT") {
      consume();
      return !parseNot();
    }
    return parsePrimary();
  }
  function parsePrimary(): boolean {
    const t = peek();
    if (!t) throw new Error("Unexpected end of Boolean expression");
    if (t.type === "LPAREN") {
      consume();
      const v = parseIff();
      const close = consume();
      if (!close || close.type !== "RPAREN") throw new Error("Unclosed parenthesis");
      return v;
    }
    if (t.type === "VAR") {
      consume();
      if (t.value.toUpperCase() === "TRUE" || t.value === "T") return true;
      if (t.value.toUpperCase() === "FALSE" || t.value === "F") return false;
      return Boolean(env[t.value]);
    }
    throw new Error(`Unexpected token: ${t.value}`);
  }

  const res = parseIff();
  if (pos !== tokens.length) throw new Error("Trailing tokens in Boolean expression");
  return res;
}

export function trySolveDeductiveLogic(
  query: string,
  lang: DetectedTextLanguage
): {
  solved: boolean;
  answer: string;
  reasoningSteps: string[];
  contradictions: ContradictionFinding[];
  confidence: number;
} | null {
  const trimmed = query.trim();

  // A) Propositional Boolean Formula / Truth Table Evaluation
  const boolTrigger =
    /(?:truth\s+table|evaluate|is|check(?:\s+if)?|satisfiable|tautology)\b/i.test(trimmed) &&
    /(\bAND\b|\bOR\b|\bNOT\b|\bIMPLIES\b|\bIFF\b|\bXOR\b|->|<->|∧|∨|¬)/.test(trimmed);

  if (boolTrigger) {
    const colonPart = trimmed.includes(":")
      ? trimmed.split(":").slice(1).join(":")
      : trimmed.replace(/^(?:truth\s+table\s+(?:of|for)|evaluate|check\s+(?:if|whether)|is)\s+/i, "").replace(/\s+(?:a\s+tautology|satisfiable|contradiction|valid)\??$/i, "");
    const candidateExpr = colonPart.replace(/[?]+$/, "").trim();
    const tokens = tokenizeBooleanFormula(candidateExpr);
    const vars = Array.from(
      new Set(
        tokens
          .filter((t) => t.type === "VAR" && !["TRUE", "FALSE", "T", "F"].includes(t.value.toUpperCase()))
          .map((t) => t.value)
      )
    );

    if (vars.length >= 1 && vars.length <= 4 && tokens.length >= 2) {
      try {
        const rows = 1 << vars.length;
        let trueCount = 0;
        const tableLines: string[] = [];
        const header = `| ${vars.join(" | ")} | Result |`;
        const sep = `| ${vars.map(() => "---").join(" | ")} | --- |`;
        tableLines.push(header, sep);

        for (let mask = 0; mask < rows; mask++) {
          const env: Record<string, boolean> = {};
          const vals: string[] = [];
          vars.forEach((v, idx) => {
            const bit = Boolean((mask >> (vars.length - 1 - idx)) & 1);
            env[v] = bit;
            vals.push(bit ? "T" : "F");
          });
          const out = evaluateBooleanAst(tokens, env);
          if (out) trueCount++;
          tableLines.push(`| ${vals.join(" | ")} | **${out ? "T" : "F"}** |`);
        }

        const classification =
          trueCount === rows
            ? "Tautology (always True)"
            : trueCount === 0
            ? "Contradiction (always False / Unsatisfiable)"
            : `Contingent & Satisfiable (${trueCount}/${rows} assignments evaluate to True)`;

        return {
          solved: true,
          answer: [
            `**Propositional Logic Analysis:** \`${candidateExpr}\``,
            `**Classification:** **${classification}**`,
            "",
            ...tableLines,
          ].join("\n"),
          reasoningSteps: [
            `Parsed propositional variables [${vars.join(", ")}] and operators.`,
            `Evaluated all 2^${vars.length} = ${rows} truth-value assignments exhaustively.`,
            `Determined status: ${classification}.`,
          ],
          contradictions: [],
          confidence: 0.99,
        };
      } catch {
        // Fall through to natural-language syllogism/conditional engine
      }
    }
  }

  // B) Natural-Language Syllogisms & Conditional Chains (Modus Ponens, Modus Tollens, Transitivity)
  if (
    trimmed.includes("```") ||
    /\b(?:async\s+function|function\s+\w+\s*\(|def\s+\w+\s*\(|const\s+\w+\s*=|let\s+\w+\s*=|return\s+\w+)/.test(
      trimmed
    )
  ) {
    return null;
  }

  const sentences = trimmed
    .split(/(?<=[.!?।])\s+|\n+|;\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length < 2) return null;

  const normEntity = (s: string) =>
    s
      .toLowerCase()
      .replace(/^(?:the|a|an|every|all|any)\s+/i, "")
      .replace(/[.,?!]+$/, "")
      .trim()
      .replace(/\s+/g, " ");

  const normTerm = (s: string) => {
    const base = normEntity(s);
    // Light singular normalization so "whales" matches "whale" and "mammals" matches "mammal"
    if (base.endsWith("ies") && base.length > 4) return base.slice(0, -3) + "y";
    if (base.endsWith("s") && !base.endsWith("ss") && base.length > 3) return base.slice(0, -1);
    return base;
  };

  interface RuleEdge {
    from: string;
    to: string;
    polarity: "positive" | "negative";
    rule: string;
  }

  const edges: RuleEdge[] = [];
  const facts = new Map<string, boolean>();
  const propImplies: Array<{ p: string; q: string; text: string }> = [];
  const propFacts = new Map<string, boolean>();
  let questionSentence = "";

  const normProp = (s: string) =>
    s
      .toLowerCase()
      .replace(/^(?:then|that)\s+/i, "")
      .replace(/[.,?!]+$/g, "")
      .trim();

  for (const s of sentences) {
    const isQ =
      s.endsWith("?") ||
      /^(?:is|are|do|does|can|will|what|which|therefore|thus|hence|conclude|follow)/i.test(s);

    // Conditional "If P, then Q" / "If P then Q" / "P implies Q"
    const ifMatch = s.match(/^if\s+(.+?),?\s+(?:then\s+)?(.+?)[.]?$/i);
    if (ifMatch && !isQ) {
      propImplies.push({ p: normProp(ifMatch[1]), q: normProp(ifMatch[2]), text: s });
      continue;
    }

    // Universal positive: "All A are/use/require B" / "Every A is/has B"
    const univPos = s.match(
      /^(?:all|every)\s+([A-Za-z0-9\s-]{2,45}?)\s+(?:are|is|have|has|use|uses|require|requires|need|needs|compute|computes|contain|contains)\s+([A-Za-z0-9\s-]{2,45}?)[.]?$/i
    );
    if (univPos && !isQ) {
      const a = normTerm(univPos[1]);
      const b = normTerm(univPos[2]);
      edges.push({ from: a, to: b, polarity: "positive", rule: s });
      continue;
    }

    // Universal negative: "No A is/are/uses/requires B"
    const univNeg = s.match(
      /^no\s+([A-Za-z0-9\s-]{2,45}?)\s+(?:are|is|have|has|use|uses|require|requires|need|needs|compute|computes|contain|contains)\s+([A-Za-z0-9\s-]{2,45}?)[.]?$/i
    );
    if (univNeg && !isQ) {
      const a = normTerm(univNeg[1]);
      const b = normTerm(univNeg[2]);
      edges.push({ from: a, to: b, polarity: "negative", rule: s });
      edges.push({ from: b, to: a, polarity: "negative", rule: s });
      continue;
    }

    // Instance / simple fact: "X is A" / "X is not A" / "X uses Y" / "X requires Y"
    const instMatch = s.match(
      /^([A-Za-z0-9\s-]{2,40}?)\s+(is|are|has|have|use|uses|require|requires|need|needs|compute|computes|contain|contains)\s+(not\s+)?([A-Za-z0-9\s-]{2,45}?)[.]?$/i
    );
    if (instMatch && !isQ) {
      const subj = normTerm(instMatch[1]);
      const neg = Boolean(instMatch[3]);
      const pred = normTerm(instMatch[4]);
      if (neg) {
        edges.push({ from: subj, to: pred, polarity: "negative", rule: s });
      } else {
        edges.push({ from: subj, to: pred, polarity: "positive", rule: s });
        facts.set(`${subj}::${pred}`, true);
      }
      propFacts.set(normProp(s), true);
      continue;
    }

    if (isQ) {
      questionSentence = s;
    } else {
      // Standalone propositional assertion ("It rains" / "The ground is not wet")
      const negNot = s.match(/^(?:it is not true that|not)\s+(.+?)[.]?$/i);
      if (negNot) {
        propFacts.set(normProp(negNot[1]), false);
      } else {
        const inlineNot = s.match(/^(.+?)\s+(?:does not|doesn't|do not|don't|is not|isn't|cannot|can't)\s+(.+?)[.]?$/i);
        if (inlineNot) {
          propFacts.set(normProp(`${inlineNot[1]} ${inlineNot[2]}`), false);
          propFacts.set(normProp(s), true);
        } else {
          propFacts.set(normProp(s), true);
        }
      }
    }
  }

  const contradictions: ContradictionFinding[] = [];
  const reasoningSteps: string[] = [];

  // Run Propositional Modus Ponens & Modus Tollens closure
  if (propImplies.length > 0 && propFacts.size > 0) {
    let changed = true;
    let guard = 0;
    while (changed && guard < 20) {
      changed = false;
      guard++;
      for (const imp of propImplies) {
        // Fuzzy match proposition keys
        const matchKey = (target: string): boolean | undefined => {
          if (propFacts.has(target)) return propFacts.get(target);
          for (const [k, val] of propFacts.entries()) {
            const kStem = k.replace(/s\b/g, "");
            const tStem = target.replace(/s\b/g, "");
            if (kStem === tStem || k.includes(target) || target.includes(k)) return val;
          }
          return undefined;
        };

        const pVal = matchKey(imp.p);
        const qVal = matchKey(imp.q);

        if (pVal === true && qVal === undefined) {
          propFacts.set(imp.q, true);
          reasoningSteps.push(`Modus Ponens: Given "${imp.p}" is True and "${imp.text}", conclude **"${imp.q}"** is True.`);
          changed = true;
        } else if (qVal === false && pVal === undefined) {
          propFacts.set(imp.p, false);
          reasoningSteps.push(`Modus Tollens: Given "${imp.q}" is False and "${imp.text}", conclude **"${imp.p}"** is False.`);
          changed = true;
        } else if (pVal === true && qVal === false) {
          contradictions.push({
            kind: "premise_conflict",
            subject: imp.p,
            sourceA: "Conditional premise",
            claimA: imp.text,
            sourceB: "Observed fact",
            claimB: `not ${imp.q}`,
            explanation: `Premise "${imp.text}" conflicts with "${imp.p}" being True while "${imp.q}" is False.`,
          });
        }
      }
    }

    if (reasoningSteps.length > 0 || contradictions.length > 0) {
      const derivedConclusions = reasoningSteps.map((st, i) => `${i + 1}. ${st}`);
      const conflictNote =
        contradictions.length > 0
          ? `\n\n**Contradiction Detected:** ${contradictions.map((c) => c.explanation).join(" ")}`
          : "";
      return {
        solved: true,
        answer: [
          lang === "hinglish"
            ? "**Deductive Logic Derivation:**"
            : lang === "hi"
            ? "**निगमनात्मक तर्क (Deductive Reasoning) निष्कर्ष:**"
            : "**Deductive Inference Result:**",
          ...derivedConclusions,
        ]
          .join("\n")
          .concat(conflictNote),
        reasoningSteps,
        contradictions,
        confidence: contradictions.length > 0 ? 0.55 : 0.96,
      };
    }
  }

  // Run Syllogistic Transitive Graph BFS
  if (edges.length >= 2 && questionSentence) {
    const cleanQ = questionSentence
      .replace(/^(?:therefore|thus|hence|so|can we conclude(?:\s+that)?),?\s+/i, "")
      .trim();
    const qMatch =
      cleanQ.match(
        /^(?:do|does|will)\s+(?:all\s+|every\s+|a\s+|an\s+)?([A-Za-z0-9\s-]{2,45}?)\s+(?:have|use|require|need|compute|contain)\s+(?:a\s+|an\s+)?([A-Za-z0-9\s-]{2,45}?)\??$/i
      ) ||
      cleanQ.match(
        /^(?:is|are|can)\s+(?:all\s+|every\s+|a\s+|an\s+)?([A-Za-z0-9\s-]{2,45}?)\s+(?:be\s+)?(?:a\s+|an\s+)?([A-Za-z0-9\s-]{2,45}?)\??$/i
      ) ||
      cleanQ.match(/^what\s+(?:is|are)\s+([A-Za-z0-9\s-]{2,45}?)\??$/i);

    if (qMatch?.[1]) {
      const start = normTerm(qMatch[1]);
      const target = qMatch[2] ? normTerm(qMatch[2]) : "";

      // BFS for positive and negative conclusions from `start`
      const posVisited = new Map<string, string[]>();
      const negVisited = new Map<string, string[]>();
      const queue: Array<{ node: string; path: string[] }> = [{ node: start, path: [] }];
      posVisited.set(start, []);

      while (queue.length > 0) {
        const curr = queue.shift()!;
        for (const e of edges) {
          if (e.from !== curr.node) continue;
          if (e.polarity === "positive") {
            if (!posVisited.has(e.to)) {
              const nextPath = [...curr.path, e.rule];
              posVisited.set(e.to, nextPath);
              queue.push({ node: e.to, path: nextPath });
            }
          } else {
            if (!negVisited.has(e.to)) {
              negVisited.set(e.to, [...curr.path, e.rule]);
            }
          }
        }
      }

      // Check contradiction if target is both positively and negatively reachable
      for (const [node, pPath] of posVisited.entries()) {
        if (negVisited.has(node)) {
          const nPath = negVisited.get(node)!;
          contradictions.push({
            kind: "premise_conflict",
            subject: `${start} -> ${node}`,
            sourceA: pPath[pPath.length - 1] || "Premise A",
            claimA: `${start} is ${node}`,
            sourceB: nPath[nPath.length - 1] || "Premise B",
            claimB: `${start} is NOT ${node}`,
            explanation: `Contradictory premises derive both "${start} -> ${node}" and "${start} -> NOT ${node}".`,
          });
        }
      }

      if (target) {
        if (posVisited.has(target) && !negVisited.has(target)) {
          const proof = posVisited.get(target)!;
          proof.forEach((step, idx) => reasoningSteps.push(`Step ${idx + 1}: Premise "${step}"`));
          return {
            solved: true,
            answer: [
              `**Yes — logically entailed.** (${start} ⇒ ${target})`,
              "",
              "**Deductive Proof Chain:**",
              ...proof.map((r, i) => `${i + 1}. ${r}`),
              `${proof.length + 1}. Therefore, by transitive deduction, **${start} → ${target}**.`,
            ].join("\n"),
            reasoningSteps,
            contradictions,
            confidence: 0.97,
          };
        }
        if (negVisited.has(target) && !posVisited.has(target)) {
          const proof = negVisited.get(target)!;
          proof.forEach((step, idx) => reasoningSteps.push(`Step ${idx + 1}: Premise "${step}"`));
          return {
            solved: true,
            answer: [
              `**No — logically excluded.** (${start} ¬⇒ ${target})`,
              "",
              "**Deductive Proof Chain:**",
              ...proof.map((r, i) => `${i + 1}. ${r}`),
              `${proof.length + 1}. Therefore, by universal negation & transitivity, **${start} cannot be ${target}**.`,
            ].join("\n"),
            reasoningSteps,
            contradictions,
            confidence: 0.97,
          };
        }
        if (contradictions.length > 0) {
          return {
            solved: true,
            answer: `**Contradictory Premises Detected:** ${contradictions.map((c) => c.explanation).join(" ")} Both positive and negative conclusions are reachable, so the premise set is inconsistent.`,
            reasoningSteps: contradictions.map((c) => c.explanation),
            contradictions,
            confidence: 0.5,
          };
        }
        return {
          solved: true,
          answer: `**Undetermined from given premises alone:** Neither "${start} ⇒ ${target}" nor its negation is guaranteed without an additional premise linking the intermediate sets.`,
          reasoningSteps: [`Checked transitive closure from "${start}" with ${edges.length} rules; "${target}" was not entailed.`],
          contradictions: [],
          confidence: 0.85,
        };
      }
    }
  }

  return null;
}

// --- 4. Inductive Sequence & Pattern Recognition Engine ---

export function trySolveInductivePattern(
  query: string
): {
  solved: boolean;
  answer: string;
  reasoningSteps: string[];
  confidence: number;
} | null {
  const lower = query.toLowerCase();
  if (
    !/\b(next\s+(?:number|term|value|in)|sequence|series|pattern|continue)\b/i.test(lower) &&
    !/\d+\s*,\s*-?\d+\s*,\s*-?\d+/.test(query)
  ) {
    return null;
  }

  const rawNums = query.match(/-?\d+(?:\.\d+)?/g);
  if (!rawNums || rawNums.length < 4 || rawNums.length > 20) return null;
  const nums = rawNums.map(Number).filter(Number.isFinite);
  if (nums.length < 4) return null;

  // 1. Finite Difference Table (Polynomial up to degree 4)
  const diffs: number[][] = [nums];
  while (diffs[diffs.length - 1].length >= 2 && diffs.length <= 5) {
    const prev = diffs[diffs.length - 1];
    const nextDiff = prev.slice(1).map((v, i) => Number((v - prev[i]).toFixed(8)));
    diffs.push(nextDiff);
    if (nextDiff.every((d) => Math.abs(d - nextDiff[0]) < 1e-6)) {
      const order = diffs.length - 1;
      // Extrapolate next 2 terms cleanly
      const copy = diffs.map((row) => [...row]);
      for (let step = 0; step < 2; step++) {
        copy[order].push(copy[order][0]);
        for (let lvl = order - 1; lvl >= 0; lvl--) {
          const lastVal = copy[lvl][copy[lvl].length - 1];
          const delta = copy[lvl + 1][copy[lvl + 1].length - 1];
          copy[lvl].push(Number((lastVal + delta).toFixed(6)));
        }
      }
      const next1 = copy[0][nums.length];
      const next2 = copy[0][nums.length + 1];
      const label =
        order === 1
          ? `Arithmetic progression with constant difference **+${copy[1][0]}**`
          : order === 2
          ? `Quadratic sequence (constant 2nd-order difference **${copy[2][0]}**)`
          : `Degree-${order} polynomial sequence (constant ${order}-order difference **${copy[order][0]}**)`;

      return {
        solved: true,
        answer: [
          `**Inductive Pattern Found:** ${label}`,
          `- **Observed Sequence:** \`${nums.join(", ")}\``,
          `- **Next Terms:** **${next1}**, ${next2}`,
          `- **Verification:** Difference table stabilized at order ${order} across all ${nums.length} given terms.`,
        ].join("\n"),
        reasoningSteps: [
          `Extracted sequence [${nums.join(", ")}].`,
          `Computed finite differences: Δ¹=[${diffs[1].join(", ")}]${diffs[2] ? `, Δ²=[${diffs[2].join(", ")}]` : ""}.`,
          `Constant difference at order ${order} predicts next term ${next1} (followed by ${next2}).`,
        ],
        confidence: order <= 2 ? 0.96 : 0.88,
      };
    }
  }

  // 2. Geometric Progression
  if (nums.every((n) => Math.abs(n) > 1e-9)) {
    const ratios = nums.slice(1).map((v, i) => v / nums[i]);
    if (ratios.every((r) => Math.abs(r - ratios[0]) < 1e-6)) {
      const r = Number(ratios[0].toFixed(6));
      const next1 = Number((nums[nums.length - 1] * r).toFixed(6));
      const next2 = Number((next1 * r).toFixed(6));
      return {
        solved: true,
        answer: [
          `**Inductive Pattern Found:** Geometric progression with constant ratio **r = ${r}**`,
          `- **Observed Sequence:** \`${nums.join(", ")}\``,
          `- **Next Terms:** **${next1}**, ${next2}`,
        ].join("\n"),
        reasoningSteps: [
          `Verified constant ratio aₙ/aₙ₋₁ = ${r} across all ${nums.length} terms.`,
          `Predicted next terms: ${next1}, ${next2}.`,
        ],
        confidence: 0.97,
      };
    }
  }

  // 3. Fibonacci / Generalized 2-term Linear Recurrence (aₙ = aₙ₋₁ + aₙ₋₂)
  const isAdditive = nums.slice(2).every((v, i) => Math.abs(v - (nums[i + 1] + nums[i])) < 1e-6);
  if (isAdditive) {
    const next1 = nums[nums.length - 1] + nums[nums.length - 2];
    const next2 = next1 + nums[nums.length - 1];
    return {
      solved: true,
      answer: [
        `**Inductive Pattern Found:** Fibonacci-style additive recurrence (\`aₙ = aₙ₋₁ + aₙ₋₂\`)`,
        `- **Observed Sequence:** \`${nums.join(", ")}\``,
        `- **Next Terms:** **${next1}**, ${next2}`,
      ].join("\n"),
      reasoningSteps: [
        `Verified aₙ = aₙ₋₁ + aₙ₋₂ for indices 2..${nums.length - 1}.`,
        `Predicted next terms: ${next1}, ${next2}.`,
      ],
      confidence: 0.96,
    };
  }

  return null;
}

// --- 5. Causal Reasoning & Multi-Source Contradiction Engine ---

export function extractCausalLinksFromText(text: string): Array<{ cause: string; effect: string; evidence: string }> {
  const links: Array<{ cause: string; effect: string; evidence: string }> = [];
  const patterns: Array<{ re: RegExp; reversed?: boolean }> = [
    { re: /\b([A-Za-z0-9\s_-]{3,42}?)\s+(?:causes|leads to|results in|triggers|produces)\s+([A-Za-z0-9\s_-]{3,42}?)(?:[.,;!?]|$)/gi },
    { re: /\bif\s+([A-Za-z0-9\s_-]{3,42}?),?\s+(?:then\s+)?([A-Za-z0-9\s_-]{3,42}?)(?:[.,;!?]|$)/gi },
    { re: /\b([A-Za-z0-9\s_-]{3,42}?)\s+(?:because of|due to)\s+([A-Za-z0-9\s_-]{3,42}?)(?:[.,;!?]|$)/gi, reversed: true },
  ];

  for (const { re, reversed } of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null && links.length < 12) {
      const c = (reversed ? m[2] : m[1]).trim();
      const e = (reversed ? m[1] : m[2]).trim();
      if (c.length >= 3 && e.length >= 3 && c.toLowerCase() !== e.toLowerCase()) {
        links.push({ cause: c, effect: e, evidence: m[0].trim() });
      }
    }
  }
  return links;
}

export function detectCrossSourceContradictions(
  sources: Array<{ title: string; text: string; relevance?: number }>,
  kgContext?: KnowledgeGraphQueryContext
): ContradictionFinding[] {
  const findings: ContradictionFinding[] = [];
  const seenKey = new Set<string>();

  if (kgContext?.contradictions) {
    for (const c of kgContext.contradictions) {
      const key = `kg:${c.sourceLabel}:${c.targetLabel}`.toLowerCase();
      if (!seenKey.has(key)) {
        seenKey.add(key);
        findings.push({
          kind: "knowledge_graph_conflict",
          subject: `${c.sourceLabel} vs ${c.targetLabel}`,
          sourceA: "Knowledge Graph",
          claimA: c.sourceLabel,
          sourceB: "Knowledge Graph",
          claimB: c.targetLabel,
          explanation: `Knowledge Graph conflict edge between '${c.sourceLabel}' and '${c.targetLabel}': ${c.evidence}`,
        });
      }
    }
  }

  // Extract normalized numeric-with-unit/year claims and negation polarity per source
  interface ClaimProfile {
    title: string;
    tokens: Set<string>;
    numbers: string[];
    hasNegation: boolean;
    snippet: string;
  }

  const profiles: ClaimProfile[] = sources.slice(0, 6).map((s) => {
    const clean = s.text.replace(/\s+/g, " ").trim();
    const tokens = new Set(extractNormalizedTokens(clean, 30).filter((t) => t.length >= 4));
    const numbers = Array.from(new Set(clean.match(/\b\d+(?:\.\d+)?(?:\s*%|\s*km|\s*gb|\s*mb|\s*ms|\s*kg)?\b/gi) ?? []));
    const hasNegation = /\b(not|never|cannot|can't|false|impossible|doesn't|isn't|no longer|nahi|नहीं)\b/i.test(clean);
    return { title: s.title, tokens, numbers, hasNegation, snippet: clean.slice(0, 180) };
  });

  for (let i = 0; i < profiles.length; i++) {
    for (let j = i + 1; j < profiles.length; j++) {
      const a = profiles[i];
      const b = profiles[j];
      if (a.title === b.title) continue;

      const shared = [...a.tokens].filter((t) => b.tokens.has(t));
      if (shared.length < 3) continue;

      // Polarity opposition on strongly overlapping topic sentences
      if (a.hasNegation !== b.hasNegation && shared.length >= 4) {
        const key = `pol:${a.title}:${b.title}`.toLowerCase();
        if (!seenKey.has(key)) {
          seenKey.add(key);
          findings.push({
            kind: "polarity_conflict",
            subject: shared.slice(0, 3).join(", "),
            sourceA: a.title,
            claimA: a.snippet,
            sourceB: b.title,
            claimB: b.snippet,
            explanation: `Polarity difference on [${shared.slice(0, 3).join(", ")}]: '${a.title}' and '${b.title}' contain opposing affirmative vs negative statements.`,
          });
        }
      }

      // Numeric disagreement when both cite numbers on overlapping subject
      const significantA = a.numbers.filter((n) => n.replace(/\D/g, "").length >= 2);
      const significantB = b.numbers.filter((n) => n.replace(/\D/g, "").length >= 2);
      if (significantA.length > 0 && significantB.length > 0) {
        const overlapNums = significantA.filter((n) => significantB.includes(n));
        if (overlapNums.length === 0) {
          const key = `num:${a.title}:${b.title}`.toLowerCase();
          if (!seenKey.has(key)) {
            seenKey.add(key);
            findings.push({
              kind: "numeric_conflict",
              subject: shared.slice(0, 3).join(", "),
              sourceA: a.title,
              claimA: `Figures: ${significantA.slice(0, 3).join(", ")}`,
              sourceB: b.title,
              claimB: `Figures: ${significantB.slice(0, 3).join(", ")}`,
              explanation: `Numeric discrepancy on [${shared.slice(0, 3).join(", ")}]: '${a.title}' cites (${significantA.slice(0, 3).join(", ")}) while '${b.title}' cites (${significantB.slice(0, 3).join(", ")}).`,
            });
          }
        }
      }
    }
  }

  return findings;
}

// --- 6. Full 9-Step Deep Independent Reasoning Pipeline ---

export function runDeepReasoningPipeline(params: {
  query: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  extraContexts?: ExtractiveContextSource[];
  preSolvedAnswer?: {
    answer: string;
    methodName: string;
    confidence: number;
    reasoningSteps?: string[];
  };
}): DeepReasoningResult {
  const nlu = analyzeDeepNlu({ query: params.query, history: params.history });
  const kgCtx = queryKnowledgeGraphContext({ query: nlu.resolvedQuery, maxHops: 2, limit: 6 });

  const reasoningSteps: string[] = [
    `1. Understood intent (${nlu.intent}) in ${nlu.language.toUpperCase()}${nlu.isFollowUp && nlu.resolvedReferent ? ` (resolved context: "${nlu.resolvedReferent}")` : ""}.`,
  ];
  if (nlu.subQuestions.length > 1) {
    reasoningSteps.push(`2. Decomposed into ${nlu.subQuestions.length} sub-problems: ${nlu.subQuestions.map((s, i) => `(${i + 1}) ${s}`).join("; ")}.`);
  }
  if (kgCtx.matchedNodes.length > 0) {
    reasoningSteps.push(`3. Traversed Knowledge Graph (${kgCtx.matchedNodes.length} nodes, ${kgCtx.paths.length} relation paths).`);
  }

  // Handle explicit pre-solved domain output (e.g. Math/Science/Coding/Data)
  if (params.preSolvedAnswer) {
    const conf = params.preSolvedAnswer.confidence;
    const uncertaintyLevel: UncertaintyLevel =
      conf >= 0.75 ? "high_confidence" : conf >= 0.48 ? "moderate_confidence" : "uncertain";
    const steps = [...reasoningSteps, ...(params.preSolvedAnswer.reasoningSteps ?? [])];
    return {
      answered: true,
      method: "multi_source_synthesis",
      language: nlu.language,
      intent: nlu.intent,
      resolvedQuery: nlu.resolvedQuery,
      subProblems: nlu.subQuestions,
      missingInformation: nlu.missingInformation,
      reasoningSteps: steps,
      contradictions: [],
      knowledgeGraphContext: kgCtx,
      confidence: conf,
      uncertaintyLevel,
      answer: params.preSolvedAnswer.answer,
    };
  }

  // Step 4: Honest ambiguity / unanswerable boundary
  if (nlu.intent === "ambiguous_unanswerable" && nlu.missingInformation.length > 0) {
    const answer =
      nlu.language === "hi"
        ? `मैं बिना अनुमान लगाए इसका सटीक उत्तर नहीं दे सकता: ${nlu.missingInformation.join(" ")} कृपया आवश्यक संदर्भ या विवरण जोड़ें।`
        : nlu.language === "hinglish"
        ? `Main bina verified detail ke guess nahi karunga — yahan yeh information missing hai: ${nlu.missingInformation.join(" ")} Thoda exact context do toh main step-by-step solve kar dunga.`
        : `I cannot verify a reliable answer without guessing because required information is missing or unobservable:\n- ${nlu.missingInformation.join("\n- ")}`;
    return {
      answered: false,
      method: "clarification_or_uncertain",
      language: nlu.language,
      intent: nlu.intent,
      resolvedQuery: nlu.resolvedQuery,
      subProblems: nlu.subQuestions,
      missingInformation: nlu.missingInformation,
      reasoningSteps: [...reasoningSteps, `Identified missing/unobservable info: ${nlu.missingInformation.join("; ")}`],
      contradictions: [],
      knowledgeGraphContext: kgCtx,
      confidence: 0.15,
      uncertaintyLevel: "uncertain",
      answer,
    };
  }

  // Step 5A: Deductive Logic
  const deductive = trySolveDeductiveLogic(nlu.rawQuery, nlu.language);
  if (deductive?.solved) {
    const allContradictions = [
      ...deductive.contradictions,
      ...detectCrossSourceContradictions([], kgCtx),
    ];
    return {
      answered: true,
      method: "deductive_logic",
      language: nlu.language,
      intent: "logic_deduction",
      resolvedQuery: nlu.resolvedQuery,
      subProblems: nlu.subQuestions,
      missingInformation: nlu.missingInformation,
      reasoningSteps: [...reasoningSteps, ...deductive.reasoningSteps],
      contradictions: allContradictions,
      knowledgeGraphContext: kgCtx,
      confidence: deductive.confidence,
      uncertaintyLevel: deductive.confidence >= 0.75 ? "high_confidence" : "moderate_confidence",
      answer: deductive.answer,
    };
  }

  // Step 5B: Inductive Sequence Pattern
  const inductive = trySolveInductivePattern(nlu.rawQuery);
  if (inductive?.solved) {
    return {
      answered: true,
      method: "inductive_pattern",
      language: nlu.language,
      intent: "logic_induction",
      resolvedQuery: nlu.resolvedQuery,
      subProblems: nlu.subQuestions,
      missingInformation: nlu.missingInformation,
      reasoningSteps: [...reasoningSteps, ...inductive.reasoningSteps],
      contradictions: [],
      knowledgeGraphContext: kgCtx,
      confidence: inductive.confidence,
      uncertaintyLevel: "high_confidence",
      answer: inductive.answer,
    };
  }

  // Step 5C: Causal Chain Analysis across query + Knowledge Graph + extraContexts
  const combinedTextForCausal = [
    nlu.rawQuery,
    ...(params.extraContexts ?? []).map((c) => c.text),
    ...kgCtx.paths,
  ].join("\n");
  const causalLinks = extractCausalLinksFromText(combinedTextForCausal);
  if (nlu.intent === "causal_reasoning" && (causalLinks.length >= 1 || kgCtx.causalChains.length >= 1)) {
    // Build directed chain from causalLinks
    const chainLines = [
      ...causalLinks.map((l) => `- **${l.cause}** → **${l.effect}** _("${l.evidence}")_`),
      ...kgCtx.causalChains.map((c) => `- **Knowledge Graph Path:** ${c}`),
    ];
    const uniqueChains = Array.from(new Set(chainLines)).slice(0, 6);
    const whatIfMatch = nlu.rawQuery.match(/if\s+([A-Za-z0-9\s_-]{2,35}?)\s+(?:fails|stops|breaks|drops|increases)/i);
    const focusNode = whatIfMatch?.[1]?.trim().toLowerCase();
    const impacted = focusNode
      ? causalLinks
          .filter((l) => l.cause.toLowerCase().includes(focusNode) || l.evidence.toLowerCase().includes(focusNode))
          .map((l) => l.effect)
      : [];

    const impactNote =
      impacted.length > 0
        ? `\n\n**Counterfactual Impact:** Disrupted \`${whatIfMatch?.[1].trim()}\` directly propagates to: **${impacted.join(", ")}**.`
        : "";

    const answer = [
      nlu.language === "hinglish"
        ? "**Causal Analysis (Cause → Effect Chain):**"
        : nlu.language === "hi"
        ? "**कारण-प्रभाव (Causal Chain) विश्लेषण:**"
        : "**Causal & Impact Analysis:**",
      ...uniqueChains,
    ]
      .join("\n")
      .concat(impactNote);

    return {
      answered: true,
      method: "causal_analysis",
      language: nlu.language,
      intent: "causal_reasoning",
      resolvedQuery: nlu.resolvedQuery,
      subProblems: nlu.subQuestions,
      missingInformation: nlu.missingInformation,
      reasoningSteps: [...reasoningSteps, `Extracted ${uniqueChains.length} causal link(s) across text and Knowledge Graph.`],
      contradictions: detectCrossSourceContradictions(
        (params.extraContexts ?? []).map((c) => ({ title: c.title, text: c.text })),
        kgCtx
      ),
      knowledgeGraphContext: kgCtx,
      confidence: uniqueChains.length >= 2 ? 0.84 : 0.72,
      uncertaintyLevel: "moderate_confidence",
      answer,
    };
  }

  // Step 6: Extractive multi-source synthesis over provided extraContexts (if any)
  if (params.extraContexts && params.extraContexts.length > 0) {
    const ext = extractAnswerFromContexts({
      query: nlu.resolvedQuery,
      contexts: params.extraContexts,
      language: nlu.language,
      maxSentences: 5,
    });
    const contradictions = detectCrossSourceContradictions(
      params.extraContexts.map((c) => ({ title: c.title, text: c.text })),
      kgCtx
    );
    if (ext.answered) {
      const conf = contradictions.length > 0 ? Math.max(0.35, ext.confidence - 0.18) : ext.confidence;
      const conflictBlock =
        contradictions.length > 0
          ? `\n\n**Evidence Conflict Notice:** ${contradictions.map((c) => c.explanation).join(" ")}`
          : "";
      return {
        answered: true,
        method: "multi_source_synthesis",
        language: nlu.language,
        intent: nlu.intent,
        resolvedQuery: nlu.resolvedQuery,
        subProblems: nlu.subQuestions,
        missingInformation: nlu.missingInformation,
        reasoningSteps: [
          ...reasoningSteps,
          `Synthesized across ${ext.usedSources.length} source(s) via BM25 + TextRank + MMR.`,
          ...(contradictions.length > 0 ? [`Flagged ${contradictions.length} cross-source discrepancy(s).`] : []),
        ],
        contradictions,
        knowledgeGraphContext: kgCtx,
        confidence: Number(conf.toFixed(2)),
        uncertaintyLevel: conf >= 0.75 ? "high_confidence" : conf >= 0.48 ? "moderate_confidence" : "uncertain",
        answer: `${ext.answer}${conflictBlock}`,
      };
    }
  }

  return {
    answered: false,
    method: "not_applicable",
    language: nlu.language,
    intent: nlu.intent,
    resolvedQuery: nlu.resolvedQuery,
    subProblems: nlu.subQuestions,
    missingInformation: nlu.missingInformation,
    reasoningSteps,
    contradictions: detectCrossSourceContradictions([], kgCtx),
    knowledgeGraphContext: kgCtx,
    confidence: 0,
    uncertaintyLevel: "uncertain",
    answer: "",
  };
}
