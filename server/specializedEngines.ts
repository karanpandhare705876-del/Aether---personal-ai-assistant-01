import {
  extractAnswerFromContexts,
  summarizeWithTextRank,
  type ExtractiveContextSource,
} from "./extractiveNlgEngine.ts";
import {
  computeMultilingualEmbedding,
  cosineSimilarity,
  detectTextLanguageDetailed,
  extractNormalizedTokens,
  type DetectedTextLanguage,
} from "./semanticEmbeddings.ts";
import { fuseRankedListsWithRRF } from "./deepReasoningEngine.ts";

export interface SpecializedEngineResult {
  matched: boolean;
  engine: "math_science" | "coding_cs" | "data_analysis" | "long_document";
  language: DetectedTextLanguage;
  answer: string;
  confidence: number;
  reasoningSteps: string[];
}

// ============================================================================
// 1. MATHEMATICS & SCIENCE ENGINE
// ============================================================================

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let res = 1n;
  let b = ((base % mod) + mod) % mod;
  let e = exp;
  while (e > 0n) {
    if (e % 2n === 1n) res = (res * b) % mod;
    b = (b * b) % mod;
    e /= 2n;
  }
  return res;
}

function primeFactorize(n: number): number[] {
  const factors: number[] = [];
  let rem = Math.abs(Math.floor(n));
  if (rem < 2) return factors;
  while (rem % 2 === 0) {
    factors.push(2);
    rem /= 2;
  }
  for (let d = 3; d * d <= rem; d += 2) {
    while (rem % d === 0) {
      factors.push(d);
      rem /= d;
    }
  }
  if (rem > 1) factors.push(rem);
  return factors;
}

function nCr(n: number, r: number): number {
  if (r < 0 || r > n) return 0;
  const k = Math.min(r, n - r);
  let res = 1;
  for (let i = 1; i <= k; i++) {
    res = (res * (n - k + i)) / i;
  }
  return Math.round(res);
}

function nPr(n: number, r: number): number {
  if (r < 0 || r > n) return 0;
  let res = 1;
  for (let i = 0; i < r; i++) res *= n - i;
  return res;
}

function parseLinearEquationRow(
  eq: string,
  vars: string[]
): { coeffs: number[]; rhs: number } | null {
  const cleaned = eq.replace(/\s+/g, "");
  const parts = cleaned.split("=");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const rhs = Number(parts[1]);
  if (!Number.isFinite(rhs)) return null;

  const coeffs = new Array<number>(vars.length).fill(0);
  // Match signed terms on LHS: e.g. +2x, -y, +3.5z, or constants to move to RHS
  const termMatches = parts[0].match(/[+-]?[^+-]+/g);
  if (!termMatches) return null;

  let constantShift = 0;
  for (const term of termMatches) {
    const varMatch = term.match(/^([+-]?\d*(?:\.\d+)?)([a-zA-Z])$/);
    if (varMatch) {
      const vIdx = vars.indexOf(varMatch[2].toLowerCase());
      if (vIdx === -1) return null;
      const cRaw = varMatch[1];
      const c = cRaw === "" || cRaw === "+" ? 1 : cRaw === "-" ? -1 : Number(cRaw);
      if (!Number.isFinite(c)) return null;
      coeffs[vIdx] += c;
    } else {
      const num = Number(term);
      if (!Number.isFinite(num)) return null;
      constantShift += num;
    }
  }

  return { coeffs, rhs: rhs - constantShift };
}

function solveGaussianSystem(
  matrix: number[][],
  rhs: number[]
): { status: "unique" | "infinite" | "inconsistent"; solution?: number[] } {
  const n = matrix.length;
  const aug = matrix.map((row, i) => [...row, rhs[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[pivotRow][col])) pivotRow = r;
    }
    if (Math.abs(aug[pivotRow][col]) < 1e-10) continue;
    [aug[col], aug[pivotRow]] = [aug[pivotRow], aug[col]];

    const div = aug[col][col];
    for (let j = col; j <= n; j++) aug[col][j] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col || Math.abs(aug[r][col]) < 1e-10) continue;
      const factor = aug[r][col];
      for (let j = col; j <= n; j++) aug[r][j] -= factor * aug[col][j];
    }
  }

  for (let r = 0; r < n; r++) {
    const allZero = aug[r].slice(0, n).every((v) => Math.abs(v) < 1e-8);
    if (allZero && Math.abs(aug[r][n]) > 1e-7) return { status: "inconsistent" };
    if (allZero) return { status: "infinite" };
  }
  return { status: "unique", solution: aug.map((row) => Number(row[n].toFixed(6))) };
}

interface PolyTerm {
  coeff: number;
  power: number;
}

function parsePolynomialTerms(expr: string): PolyTerm[] | null {
  const cleaned = expr.replace(/\s+/g, "").replace(/²/g, "^2").replace(/³/g, "^3");
  const rawTerms = cleaned.match(/[+-]?[^+-]+/g);
  if (!rawTerms || rawTerms.length === 0) return null;

  const terms: PolyTerm[] = [];
  for (const t of rawTerms) {
    const m = t.match(/^([+-]?\d*(?:\.\d+)?)\*?x(?:\^([+-]?\d+))?$/i);
    if (m) {
      const cRaw = m[1];
      const coeff = cRaw === "" || cRaw === "+" ? 1 : cRaw === "-" ? -1 : Number(cRaw);
      const power = m[2] !== undefined ? Number(m[2]) : 1;
      if (!Number.isFinite(coeff) || !Number.isFinite(power)) return null;
      terms.push({ coeff, power });
    } else {
      const c = Number(t);
      if (!Number.isFinite(c)) return null;
      terms.push({ coeff: c, power: 0 });
    }
  }
  return terms;
}

function formatPolynomial(terms: PolyTerm[]): string {
  const nonZero = terms.filter((t) => Math.abs(t.coeff) > 1e-9);
  if (nonZero.length === 0) return "0";
  return nonZero
    .map((t, idx) => {
      const absC = Number(Math.abs(t.coeff).toFixed(6));
      const sign = t.coeff < 0 ? (idx === 0 ? "-" : " - ") : idx === 0 ? "" : " + ";
      if (t.power === 0) return `${sign}${absC}`;
      const cStr = absC === 1 ? "" : String(absC);
      const pStr = t.power === 1 ? "x" : `x^${t.power}`;
      return `${sign}${cStr}${pStr}`;
    })
    .join("");
}

function evalPolynomial(terms: PolyTerm[], x: number): number {
  return terms.reduce((sum, t) => sum + t.coeff * Math.pow(x, t.power), 0);
}

export function tryMathAndScienceEngine(rawInput: string): SpecializedEngineResult | null {
  const input = rawInput.trim();
  const lower = input.toLowerCase();
  const lang = detectTextLanguageDetailed(input);

  // A. 2x2 or 3x3 Linear Systems
  if (input.includes("=") && /[xyz]/i.test(input)) {
    const eqBody = input
      .replace(/^(?:solve(?:\s+(?:the\s+)?system)?(?:\s+of\s+equations)?|system)\s*[:\s]*/i, "")
      .replace(/\?+$/, "")
      .trim();
    const candidateEqs = eqBody
      .split(/[,;\n]|\band\b/i)
      .map((s) => s.trim())
      .filter((s) => s.includes("="));

    if (candidateEqs.length >= 2 && candidateEqs.length <= 3) {
      const varsFound = Array.from(
        new Set(eqBody.toLowerCase().match(/[xyz]/g) ?? [])
      ).sort();
      if (varsFound.length === candidateEqs.length) {
        const parsedRows = candidateEqs.map((e) => parseLinearEquationRow(e, varsFound));
        if (parsedRows.every((r) => r !== null)) {
          const rows = parsedRows as Array<{ coeffs: number[]; rhs: number }>;
          const res = solveGaussianSystem(
            rows.map((r) => r.coeffs),
            rows.map((r) => r.rhs)
          );
          if (res.status === "unique" && res.solution) {
            const bindings = varsFound.map((v, i) => `**${v} = ${res.solution![i]}**`);
            return {
              matched: true,
              engine: "math_science",
              language: lang,
              answer: [
                `**Linear System Solution (${candidateEqs.length}×${candidateEqs.length} Gaussian Elimination):**`,
                ...candidateEqs.map((e, i) => `- Eq ${i + 1}: \`${e}\``),
                `- **Result:** ${bindings.join(", ")}`,
              ].join("\n"),
              confidence: 1,
              reasoningSteps: [
                `Parsed ${candidateEqs.length} linear equations over [${varsFound.join(", ")}].`,
                `Applied Gaussian elimination with partial pivoting.`,
                `Verified unique solution: ${bindings.join(", ")}.`,
              ],
            };
          }
          return {
            matched: true,
            engine: "math_science",
            language: lang,
            answer:
              res.status === "inconsistent"
                ? "**No Solution (Inconsistent System):** The given linear equations contradict each other (parallel planes/lines)."
                : "**Infinitely Many Solutions (Dependent System):** The equations are linearly dependent.",
            confidence: 1,
            reasoningSteps: [`Gaussian elimination reduced system to ${res.status} form.`],
          };
        }
      }
    }
  }

  // B. Symbolic Polynomial Derivative (with optional evaluation at x = k)
  const derivMatch = input.match(
    /(?:derivative|differentiate|d\/dx)\s+(?:of\s+)?([+-]?[0-9x^²³.+\-\s*]+?)(?:\s+at\s+x\s*=\s*(-?\d+(?:\.\d+)?))?\??$/i
  );
  if (derivMatch?.[1]) {
    const terms = parsePolynomialTerms(derivMatch[1]);
    if (terms && terms.some((t) => t.power !== 0)) {
      const derivTerms = terms
        .filter((t) => t.power !== 0)
        .map((t) => ({ coeff: t.coeff * t.power, power: t.power - 1 }));
      const derivStr = formatPolynomial(derivTerms);
      const evalX = derivMatch[2] !== undefined ? Number(derivMatch[2]) : null;
      const evalLine =
        evalX !== null && Number.isFinite(evalX)
          ? `\n- **Value at x = ${evalX}:** \`f'(${evalX}) = ${Number(evalPolynomial(derivTerms, evalX).toFixed(6))}\``
          : "";
      return {
        matched: true,
        engine: "math_science",
        language: lang,
        answer: `**Symbolic Derivative (Power Rule):**\n- \`d/dx (${derivMatch[1].trim()})\` = **\`${derivStr}\`**${evalLine}`,
        confidence: 1,
        reasoningSteps: [
          `Parsed polynomial f(x) = ${derivMatch[1].trim()}.`,
          `Applied power rule d/dx(a·xⁿ) = n·a·xⁿ⁻¹ to each term -> ${derivStr}.`,
        ],
      };
    }
  }

  // C. Numerical Definite Integral (Composite Simpson's Rule)
  const intMatch = input.match(
    /(?:integrate|definite\s+integral\s+of|integral\s+of)\s+([+-]?[0-9x^²³.+\-\s*]+?)\s+from\s+(?:x\s*=\s*)?(-?\d+(?:\.\d+)?)\s+to\s+(?:x\s*=\s*)?(-?\d+(?:\.\d+)?)\??$/i
  );
  if (intMatch?.[1]) {
    const terms = parsePolynomialTerms(intMatch[1]);
    const a = Number(intMatch[2]);
    const b = Number(intMatch[3]);
    if (terms && Number.isFinite(a) && Number.isFinite(b)) {
      const nSteps = 200;
      const h = (b - a) / nSteps;
      let sum = evalPolynomial(terms, a) + evalPolynomial(terms, b);
      for (let i = 1; i < nSteps; i++) {
        sum += (i % 2 === 0 ? 2 : 4) * evalPolynomial(terms, a + i * h);
      }
      const approx = Number(((h / 3) * sum).toFixed(6));
      return {
        matched: true,
        engine: "math_science",
        language: lang,
        answer: `**Definite Integral (Composite Simpson's Rule, n=${nSteps}):**\n- \`∫[${a} → ${b}] (${intMatch[1].trim()}) dx\` = **${approx}**`,
        confidence: 0.99,
        reasoningSteps: [`Evaluated polynomial over [${a}, ${b}] using Composite Simpson's rule with ${nSteps} subintervals -> ${approx}.`],
      };
    }
  }

  // D. Combinatorics & Number Theory (nCr, nPr, GCD, LCM, Prime Factorization, Modular Exponentiation)
  const combMatch = lower.match(/\b(\d{1,3})\s*(?:c|choose)\s*(\d{1,3})\b|\bncr\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)/i);
  if (combMatch) {
    const n = Number(combMatch[1] ?? combMatch[3]);
    const r = Number(combMatch[2] ?? combMatch[4]);
    if (n <= 170 && r <= n) {
      const val = nCr(n, r);
      return {
        matched: true,
        engine: "math_science",
        language: lang,
        answer: `\`C(${n}, ${r})\` = ${n}! / (${r}! × ${n - r}!) = **${val}**`,
        confidence: 1,
        reasoningSteps: [`Computed binomial coefficient C(${n}, ${r}) = ${val}.`],
      };
    }
  }

  const permMatch = lower.match(/\b(\d{1,3})\s*(?:p|perm)\s*(\d{1,3})\b|\bnpr\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)/i);
  if (permMatch) {
    const n = Number(permMatch[1] ?? permMatch[3]);
    const r = Number(permMatch[2] ?? permMatch[4]);
    if (n <= 20 && r <= n) {
      const val = nPr(n, r);
      return {
        matched: true,
        engine: "math_science",
        language: lang,
        answer: `\`P(${n}, ${r})\` = ${n}! / ${n - r}! = **${val}**`,
        confidence: 1,
        reasoningSteps: [`Computed permutation P(${n}, ${r}) = ${val}.`],
      };
    }
  }

  const gcdLcmMatch = lower.match(/\b(gcd|lcm)\s*(?:\(|of\s+)?\s*(\d{1,9})\s*(?:,|and|\s)\s*(\d{1,9})\)?/i);
  if (gcdLcmMatch) {
    const op = gcdLcmMatch[1].toLowerCase();
    const a = Number(gcdLcmMatch[2]);
    const b = Number(gcdLcmMatch[3]);
    const g = gcd(a, b);
    const l = Math.round((a * b) / Math.max(1, g));
    return {
      matched: true,
      engine: "math_science",
      language: lang,
      answer: op === "gcd" ? `\`gcd(${a}, ${b})\` = **${g}**` : `\`lcm(${a}, ${b})\` = **${l}** (using gcd = ${g})`,
      confidence: 1,
      reasoningSteps: [`Applied Euclidean algorithm on (${a}, ${b}) -> gcd=${g}, lcm=${l}.`],
    };
  }

  const factorMatch = lower.match(/\b(?:prime\s+factors?(?:\s+of)?|factorize)\s+(\d{2,12})\b/i);
  if (factorMatch) {
    const n = Number(factorMatch[1]);
    const factors = primeFactorize(n);
    const grouped = new Map<number, number>();
    for (const f of factors) grouped.set(f, (grouped.get(f) ?? 0) + 1);
    const canonical = [...grouped.entries()].map(([p, e]) => (e > 1 ? `${p}^${e}` : `${p}`)).join(" × ");
    return {
      matched: true,
      engine: "math_science",
      language: lang,
      answer: `**Prime Factorization of ${n}:**\n- Factors: \`${factors.join(" × ")}\`\n- Exponential Form: **\`${canonical}\`**`,
      confidence: 1,
      reasoningSteps: [`Trial division factorized ${n} into primes [${factors.join(", ")}].`],
    };
  }

  const modMatch = lower.match(/(\d+)\s*\^\s*(\d+)\s*mod\s*(\d+)/i);
  if (modMatch) {
    const base = BigInt(modMatch[1]);
    const exp = BigInt(modMatch[2]);
    const mod = BigInt(modMatch[3]);
    if (mod > 0n) {
      const out = modPow(base, exp, mod);
      return {
        matched: true,
        engine: "math_science",
        language: lang,
        answer: `\`${base}^${exp} mod ${mod}\` = **${out.toString()}**`,
        confidence: 1,
        reasoningSteps: [`Evaluated modular exponentiation by squaring in O(log exp) time.`],
      };
    }
  }

  // E. Bayes' Theorem Calculator: P(A), P(B|A), P(B|not A) or natural prior/sensitivity/false positive
  if (/\bbayes\b|posterior probability/i.test(lower)) {
    const pA =
      lower.match(/p\(a\)\s*=\s*(0?\.\d+|\d+(?:\.\d+)?%?)/i) ||
      lower.match(/prior(?:\s+probability)?\s*[:=]?\s*(0?\.\d+|\d+(?:\.\d+)?%?)/i);
    const pBGivenA =
      lower.match(/p\(b\s*\|\s*a\)\s*=\s*(0?\.\d+|\d+(?:\.\d+)?%?)/i) ||
      lower.match(/(?:sensitivity|likelihood|true positive(?:\s+rate)?)\s*[:=]?\s*(0?\.\d+|\d+(?:\.\d+)?%?)/i);
    const pBGivenNotA =
      lower.match(/p\(b\s*\|\s*(?:not\s*a|~a|¬a)\)\s*=\s*(0?\.\d+|\d+(?:\.\d+)?%?)/i) ||
      lower.match(/false\s+positive(?:\s+rate)?\s*[:=]?\s*(0?\.\d+|\d+(?:\.\d+)?%?)/i);
    const toProb = (s?: string): number | null => {
      if (!s) return null;
      if (s.endsWith("%")) return Number(s.slice(0, -1)) / 100;
      const v = Number(s);
      return v > 1 && v <= 100 ? v / 100 : v;
    };
    const prior = toProb(pA?.[1]);
    const sens = toProb(pBGivenA?.[1]);
    const fpr = toProb(pBGivenNotA?.[1]);
    if (prior !== null && sens !== null && fpr !== null && prior >= 0 && prior <= 1) {
      const evidence = sens * prior + fpr * (1 - prior);
      const posterior = evidence > 0 ? (sens * prior) / evidence : 0;
      return {
        matched: true,
        engine: "math_science",
        language: lang,
        answer: [
          "**Bayes' Theorem Calculation:**",
          `- Prior \`P(A)\` = ${prior}, Likelihood \`P(B|A)\` = ${sens}, False Positive \`P(B|¬A)\` = ${fpr}`,
          `- Marginal Evidence \`P(B)\` = \`${Number(evidence.toFixed(6))}\``,
          `- **Posterior \`P(A|B)\` = ${Number(posterior.toFixed(6))} (${Number((posterior * 100).toFixed(2))}%)**`,
        ].join("\n"),
        confidence: 1,
        reasoningSteps: [`Computed P(A|B) = (P(B|A)·P(A)) / [P(B|A)·P(A) + P(B|¬A)·P(¬A)] = ${posterior.toFixed(4)}.`],
      };
    }
  }

  // F. Physics, Chemistry & Computer Networking Formulas
  // 1. IPv4 CIDR Subnet Calculator (e.g. 192.168.1.0/24)
  const cidrMatch = input.match(/\b((?:\d{1,3}\.){3}\d{1,3})\/(\d{1,2})\b/);
  if (cidrMatch && /\b(subnet|cidr|mask|hosts|network|broadcast|ip)\b/i.test(lower)) {
    const octets = cidrMatch[1].split(".").map(Number);
    const prefix = Number(cidrMatch[2]);
    if (octets.every((o) => o >= 0 && o <= 255) && prefix >= 0 && prefix <= 32) {
      const ipInt = ((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0;
      const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
      const net = (ipInt & mask) >>> 0;
      const bcast = (net | (~mask >>> 0)) >>> 0;
      const toIp = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
      const totalAddrs = Math.pow(2, 32 - prefix);
      const usableHosts = prefix >= 31 ? (prefix === 32 ? 1 : 2) : Math.max(0, totalAddrs - 2);
      return {
        matched: true,
        engine: "math_science",
        language: lang,
        answer: [
          `**IPv4 CIDR Subnet Analysis (\`${cidrMatch[1]}/${prefix}\`):**`,
          `- **Subnet Mask:** \`${toIp(mask)}\``,
          `- **Network Address:** \`${toIp(net)}\``,
          `- **Broadcast Address:** \`${toIp(bcast)}\``,
          `- **Total Addresses:** ${totalAddrs.toLocaleString()} · **Usable Hosts:** **${usableHosts.toLocaleString()}**`,
        ].join("\n"),
        confidence: 1,
        reasoningSteps: [`Applied 32-bit bitmask /${prefix} (${toIp(mask)}) to IPv4 address.`],
      };
    }
  }

  // 2. Kinetic Energy KE = 0.5 * m * v^2
  if (/\bkinetic\s+energy\b/i.test(lower)) {
    const mMatch = lower.match(/\bm\s*=\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*kg\b/i);
    const vMatch = lower.match(/\bv\s*=\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*m\/s\b/i);
    const mass = Number(mMatch?.[1] ?? mMatch?.[2]);
    const vel = Number(vMatch?.[1] ?? vMatch?.[2]);
    if (Number.isFinite(mass) && Number.isFinite(vel)) {
      const ke = Number((0.5 * mass * vel * vel).toFixed(4));
      return {
        matched: true,
        engine: "math_science",
        language: lang,
        answer: `**Kinetic Energy:** \`KE = ½ m v² = 0.5 × ${mass} kg × (${vel} m/s)²\` = **${ke} Joules (J)**`,
        confidence: 1,
        reasoningSteps: [`Applied KE = 0.5 × ${mass} × ${vel}² = ${ke} J.`],
      };
    }
  }

  // 3. Ohm's Law (V = I * R)
  if (/\bohm(?:'s)?\s+law\b|\bvoltage\b.*\bcurrent\b|\bresistance\b.*\bcurrent\b/i.test(lower)) {
    const vMatch = lower.match(/\b(?:v|voltage)\s*=?\s*(\d+(?:\.\d+)?)\s*v?\b/i);
    const iMatch = lower.match(/\b(?:i|current)\s*=?\s*(\d+(?:\.\d+)?)\s*a?\b/i);
    const rMatch = lower.match(/\b(?:r|resistance)\s*=?\s*(\d+(?:\.\d+)?)\s*(?:ohm|ohms|ω)?\b/i);
    const V = vMatch ? Number(vMatch[1]) : null;
    const I = iMatch ? Number(iMatch[1]) : null;
    const R = rMatch ? Number(rMatch[1]) : null;
    if (I !== null && R !== null && V === null) {
      const vOut = Number((I * R).toFixed(4));
      const pOut = Number((vOut * I).toFixed(4));
      return {
        matched: true,
        engine: "math_science",
        language: lang,
        answer: `**Ohm's Law (\`V = I × R\`):**\n- **Voltage:** \`${I} A × ${R} Ω\` = **${vOut} V**\n- **Power (\`P = V × I\`):** **${pOut} W**`,
        confidence: 1,
        reasoningSteps: [`Computed V = I×R = ${vOut}V and P = V×I = ${pOut}W.`],
      };
    }
    if (V !== null && R !== null && R > 0 && I === null) {
      const iOut = Number((V / R).toFixed(4));
      const pOut = Number((V * iOut).toFixed(4));
      return {
        matched: true,
        engine: "math_science",
        language: lang,
        answer: `**Ohm's Law (\`I = V / R\`):**\n- **Current:** \`${V} V / ${R} Ω\` = **${iOut} A**\n- **Power (\`P = V × I\`):** **${pOut} W**`,
        confidence: 1,
        reasoningSteps: [`Computed I = V/R = ${iOut}A and P = V×I = ${pOut}W.`],
      };
    }
  }

  return null;
}

// ============================================================================
// 2. CODING, STATIC DEBUGGING & CS ARCHITECTURE ENGINE
// ============================================================================

function inspectCodeStaticBugsAndComplexity(code: string): {
  issues: Array<{ severity: "high" | "medium" | "low"; line?: number; message: string; fix: string }>;
  timeComplexity: string;
  spaceComplexity: string;
  languageGuess: string;
} {
  const lines = code.split(/\r?\n/);
  const issues: Array<{ severity: "high" | "medium" | "low"; line?: number; message: string; fix: string }> = [];

  const isPython = /\bdef\s+\w+\(|:\s*$|^\s*elif\b/m.test(code);
  const languageGuess = isPython
    ? "Python"
    : /\b(?:interface|type\s+\w+\s*=|:\s*(?:string|number|boolean))\b/.test(code)
    ? "TypeScript"
    : "JavaScript / C-like";

  // 1. Bracket balance check
  const stack: Array<{ ch: string; line: number }> = [];
  const pairs: Record<string, string> = { "(": ")", "[": "]", "{": "}" };
  const closing: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    let inSingle = false;
    let inDouble = false;
    let inBacktick = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      const prev = i > 0 ? line[i - 1] : "";
      if (ch === "'" && !inDouble && !inBacktick && prev !== "\\") inSingle = !inSingle;
      else if (ch === '"' && !inSingle && !inBacktick && prev !== "\\") inDouble = !inDouble;
      else if (ch === "`" && !inSingle && !inDouble && prev !== "\\") inBacktick = !inBacktick;
      if (inSingle || inDouble || inBacktick) continue;

      if (ch in pairs) stack.push({ ch, line: lineNum });
      else if (ch in closing) {
        const top = stack.pop();
        if (!top || top.ch !== closing[ch]) {
          issues.push({
            severity: "high",
            line: lineNum,
            message: `Unmatched closing '${ch}' on line ${lineNum}.`,
            fix: `Check opening bracket pairing around line ${lineNum}.`,
          });
        }
      }
    }
    if (inSingle || inDouble) {
      issues.push({
        severity: "high",
        line: lineNum,
        message: `Unclosed string literal on line ${lineNum}.`,
        fix: `Close the missing quote on line ${lineNum}.`,
      });
    }

    // 2. Assignment instead of comparison inside condition
    if (
      /^\s*(?:if|while|else\s+if)\s*\([^=!<>]*[^=!<>]=[^=][^)]*\)/.test(line) ||
      (isPython && /^\s*(?:if|elif|while)\s+[^:=<>!\n]*[^:=<>!]=[^=\n]+/.test(line))
    ) {
      issues.push({
        severity: "high",
        line: lineNum,
        message: `Possible accidental assignment '=' inside condition on line ${lineNum}: \`${line.trim()}\``,
        fix: `Use strict comparison '===' (JS/TS) or '==' (Python/C) instead of '='.`,
      });
    }

    // 3. Python mutable default argument
    if (isPython && /\bdef\s+\w+\s*\([^)]*=\s*(\[\]|\{\})\s*[,)]/.test(line)) {
      issues.push({
        severity: "high",
        line: lineNum,
        message: `Mutable default argument (\`[]\` or \`{}\`) on line ${lineNum} shares state across calls.`,
        fix: `Use \`=None\` in the signature and initialize \`if param is None: param = []\` inside the function.`,
      });
    }

    // 4. Security hazards: SQL string interpolation / eval / innerHTML
    if (/(?:SELECT|INSERT|UPDATE|DELETE)\s+.+(?:\$\{|\+\s*(?:req\.|user|input))/i.test(line)) {
      issues.push({
        severity: "high",
        line: lineNum,
        message: `Potential SQL injection via string interpolation/concatenation on line ${lineNum}.`,
        fix: `Use parameterized prepared statements (\`?\` or \`$1\` placeholders).`,
      });
    }
    if (/\beval\s*\(|new\s+Function\s*\(/.test(line)) {
      issues.push({
        severity: "high",
        line: lineNum,
        message: `Unsafe dynamic code execution (\`eval\` / \`Function\`) on line ${lineNum}.`,
        fix: `Replace with a safe parser, explicit dispatch map, or \`JSON.parse\`.`,
      });
    }
    if (/\.innerHTML\s*=/.test(line)) {
      issues.push({
        severity: "medium",
        line: lineNum,
        message: `Direct \`innerHTML\` assignment on line ${lineNum} risks XSS if input is untrusted.`,
        fix: `Use \`textContent\` or framework auto-escaped bindings.`,
      });
    }

    // 5. Missing await on fetch / promise in async function
    if (/\basync\b/.test(code) && /=\s*fetch\s*\(/.test(line) && !/\bawait\b/.test(line)) {
      issues.push({
        severity: "medium",
        line: lineNum,
        message: `Missing \`await\` before \`fetch(...)\` on line ${lineNum}; variable receives a Promise instead of a Response.`,
        fix: `Add \`await\`: \`const res = await fetch(...)\`.`,
      });
    }

    // 6. JS loose equality
    if (!isPython && /[^=!<>]==[^=]/.test(line)) {
      issues.push({
        severity: "low",
        line: lineNum,
        message: `Loose equality \`==\` on line ${lineNum} allows implicit type coercion.`,
        fix: `Prefer strict equality \`===\`.`,
      });
    }

    // 7. Python missing colon after control flow / def
    if (isPython && /^\s*(?:def|class|if|elif|else|for|while|try|except)\b.*[^:\s]\s*$/.test(line) && !/^\s*#/.test(line)) {
      issues.push({
        severity: "high",
        line: lineNum,
        message: `Missing trailing ':' on Python header statement on line ${lineNum}.`,
        fix: `Append ':' at the end of line ${lineNum}.`,
      });
    }
  });

  for (const unclosed of stack) {
    issues.push({
      severity: "high",
      line: unclosed.line,
      message: `Unclosed '${unclosed.ch}' opened on line ${unclosed.line}.`,
      fix: `Add matching '${pairs[unclosed.ch]}'.`,
    });
  }

  // Heuristic Big-O estimation based on structural loop nesting & recursion
  let loopDepth = 0;
  let maxLoopDepth = 0;
  let hasLogStep = /(\/=\s*2|>>=\s*1|\*=\s*2|mid\s*=|Math\.floor\(\s*\([^)]+\)\s*\/\s*2)/i.test(code);
  const fnNames = [...code.matchAll(/\b(?:function|def)\s+([a-zA-Z_]\w*)/g)].map((m) => m[1]);
  let recursiveCalls = 0;
  for (const fn of fnNames) {
    const matches = code.match(new RegExp(`\\b${fn}\\s*\\(`, "g")) ?? [];
    if (matches.length >= 3) recursiveCalls = Math.max(recursiveCalls, matches.length - 1);
  }

  if (isPython) {
    const loopIndents: number[] = [];
    for (const line of lines) {
      if (!line.trim() || /^\s*#/.test(line)) continue;
      const indent = line.search(/\S/);
      while (loopIndents.length > 0 && indent <= loopIndents[loopIndents.length - 1]) {
        loopIndents.pop();
      }
      if (/^\s*(?:for|while)\b/.test(line)) {
        loopIndents.push(indent);
        maxLoopDepth = Math.max(maxLoopDepth, loopIndents.length);
      }
    }
  } else {
    let braceDepth = 0;
    const loopBraces: number[] = [];
    for (const line of lines) {
      const hasLoop = /\b(?:for|while)\s*\(/.test(line) || /\.forEach\(|\.map\(|\.filter\(/.test(line);
      if (hasLoop) {
        loopBraces.push(braceDepth);
        maxLoopDepth = Math.max(maxLoopDepth, loopBraces.length);
      }
      for (const ch of line) {
        if (ch === "{") braceDepth++;
        else if (ch === "}") {
          braceDepth--;
          while (loopBraces.length > 0 && braceDepth <= loopBraces[loopBraces.length - 1]) {
            loopBraces.pop();
          }
        }
      }
    }
  }
  loopDepth = maxLoopDepth;

  let timeComplexity = "O(1) (constant — no loops or recursion detected)";
  if (recursiveCalls >= 2) {
    timeComplexity = hasLogStep ? "O(n log n) (divide-and-conquer recursion)" : "O(2^n) (branching recursion unless memoized)";
  } else if (loopDepth >= 3) {
    timeComplexity = `O(n^${loopDepth}) (nested loops of depth ${loopDepth})`;
  } else if (loopDepth === 2) {
    timeComplexity = hasLogStep ? "O(n log n)" : "O(n^2) (two nested loops)";
  } else if (loopDepth === 1) {
    timeComplexity = hasLogStep ? "O(log n) (search space halves/doubles per iteration)" : "O(n) (single linear pass)";
  } else if (/\.sort\(/i.test(code)) {
    timeComplexity = "O(n log n) (built-in comparison sort)";
  }

  const allocatesStructure = /\b(?:new\s+Map|new\s+Set|new\s+Array|\[\]|\{\})\b/.test(code) && (loopDepth >= 1 || recursiveCalls >= 1);
  const spaceComplexity =
    recursiveCalls >= 1
      ? "O(depth) call stack + any auxiliary collections"
      : allocatesStructure
      ? "O(n) auxiliary space"
      : "O(1) auxiliary space";

  return { issues, timeComplexity, spaceComplexity, languageGuess };
}

const CS_KNOWLEDGE_MODULES: Array<{
  pattern: RegExp;
  title: string;
  content: string;
}> = [
  {
    pattern: /\bbinary\s+search\b/i,
    title: "Binary Search Algorithm",
    content: [
      "**Binary Search** finds a target in a **sorted array** in **`O(log n)` time** and **`O(1)` auxiliary space** by halving the search interval on each comparison.",
      "",
      "```ts",
      "function binarySearch(nums: number[], target: number): number {",
      "  let left = 0, right = nums.length - 1;",
      "  while (left <= right) {",
      "    const mid = left + ((right - left) >> 1); // Avoids (left + right) integer overflow",
      "    if (nums[mid] === target) return mid;",
      "    if (nums[mid] < target) left = mid + 1;",
      "    else right = mid - 1;",
      "  }",
      "  return -1;",
      "}",
      "```",
      "**Edge Cases:** Unsorted input breaks the invariant; always compute `left + ((right - left) >> 1)` and terminate on `left <= right`.",
    ].join("\n"),
  },
  {
    pattern: /\b(merge\s*sort|quicksort|quick\s*sort)\b/i,
    title: "Sorting Algorithms (Merge Sort & Quicksort)",
    content: [
      "**Comparison:**",
      "- **Merge Sort:** Divide-and-conquer, guaranteed **`O(n log n)`** worst-case time, **stable**, requires **`O(n)`** extra space (great for linked lists & external sorting).",
      "- **Quicksort:** In-place **`O(log n)`** stack average, **`O(n log n)`** expected time (**`O(n²)`** worst-case on bad pivots — mitigate via random/median-of-3 pivot).",
      "",
      "```ts",
      "function mergeSort(arr: number[]): number[] {",
      "  if (arr.length <= 1) return arr;",
      "  const mid = arr.length >> 1;",
      "  const left = mergeSort(arr.slice(0, mid));",
      "  const right = mergeSort(arr.slice(mid));",
      "  const out: number[] = [];",
      "  let i = 0, j = 0;",
      "  while (i < left.length && j < right.length) out.push(left[i] <= right[j] ? left[i++] : right[j++]);",
      "  return out.concat(left.slice(i), right.slice(j));",
      "}",
      "```",
    ].join("\n"),
  },
  {
    pattern: /\b(bfs|breadth[- ]first|dfs|depth[- ]first|dijkstra)\b/i,
    title: "Graph Traversal (BFS, DFS & Dijkstra)",
    content: [
      "**Core Graph Algorithms (`V` vertices, `E` edges):**",
      "- **BFS (Queue):** Finds unweighted shortest path in **`O(V + E)`** time and **`O(V)`** space.",
      "- **DFS (Stack / Recursion):** Explores deep paths first in **`O(V + E)`**; ideal for cycle detection, topological sort, and connected components.",
      "- **Dijkstra (Min-Heap):** Shortest paths on **non-negative weighted graphs** in **`O((V + E) log V)`**.",
      "",
      "```ts",
      "function bfsShortestPath(adj: Map<string, string[]>, start: string): Map<string, number> {",
      "  const dist = new Map<string, number>([[start, 0]]);",
      "  const queue = [start];",
      "  for (let i = 0; i < queue.length; i++) {",
      "    const node = queue[i];",
      "    for (const nb of adj.get(node) ?? []) {",
      "      if (!dist.has(nb)) { dist.set(nb, dist.get(node)! + 1); queue.push(nb); }",
      "    }",
      "  }",
      "  return dist;",
      "}",
      "```",
    ].join("\n"),
  },
  {
    pattern: /\blru\s+cache\b/i,
    title: "LRU Cache Design (O(1) Get & Put)",
    content: [
      "An **LRU (Least Recently Used) Cache** achieves **`O(1)`** `get` and `put` by pairing a **Hash Map** (for O(1) key lookup) with a **Doubly Linked List** (or JS `Map` insertion-order iterator) to promote/evict keys in O(1).",
      "",
      "```ts",
      "class LRUCache<K, V> {",
      "  private map = new Map<K, V>();",
      "  constructor(private capacity: number) {}",
      "  get(key: K): V | undefined {",
      "    if (!this.map.has(key)) return undefined;",
      "    const val = this.map.get(key)!;",
      "    this.map.delete(key); this.map.set(key, val);",
      "    return val;",
      "  }",
      "  put(key: K, val: V): void {",
      "    if (this.map.has(key)) this.map.delete(key);",
      "    else if (this.map.size >= this.capacity) {",
      "      const oldest = this.map.keys().next().value;",
      "      if (oldest !== undefined) this.map.delete(oldest);",
      "    }",
      "    this.map.set(key, val);",
      "  }",
      "}",
      "```",
    ].join("\n"),
  },
  {
    pattern: /\b(cap theorem|acid|base|eventual consistency)\b/i,
    title: "Distributed Systems: CAP Theorem & ACID vs BASE",
    content: [
      "**CAP Theorem (Brewer / Gilbert-Lynch):** During a **Network Partition (`P`)**, a distributed data store must trade off between:",
      "1. **Consistency (`CP`):** Every read sees the most recent write or returns an error (e.g., etcd, ZooKeeper, Raft/Paxos consensus).",
      "2. **Availability (`AP`):** Every non-failing node responds, even if data may be stale, resolving later via eventual consistency / CRDTs (e.g., Dynamo-style stores, Cassandra).",
      "",
      "**ACID vs BASE:**",
      "- **ACID** (*Atomicity, Consistency, Isolation, Durability*): Strict transactional guarantees in relational databases (PostgreSQL, SQLite WAL).",
      "- **BASE** (*Basically Available, Soft state, Eventual consistency*): High-throughput horizontal scaling prioritizing availability and partition tolerance.",
    ].join("\n"),
  },
  {
    pattern: /\b(b-?tree|lsm[- ]?tree|database index)\b/i,
    title: "Storage Engines: B-Tree vs LSM-Tree Indexing",
    content: [
      "- **B-Tree / B+Tree:** Balanced multi-way search tree updating fixed-size pages in place (`O(log_B N)` reads & writes). Optimal for **point lookups and range scans** (PostgreSQL, MySQL InnoDB, SQLite).",
      "- **LSM-Tree (Log-Structured Merge Tree):** Appends writes sequentially to an in-memory **MemTable + WAL**, flushing immutable sorted runs (**SSTables**) compacted in the background. Optimal for **write-heavy workloads** (RocksDB, Cassandra), at the cost of read/compaction amplification (mitigated via Bloom filters).",
    ].join("\n"),
  },
  {
    pattern: /\b(tcp vs udp|tcp and udp|tcp\/ip)\b/i,
    title: "Networking: TCP vs UDP",
    content: [
      "- **TCP (Transmission Control Protocol):** Connection-oriented (3-way SYN/SYN-ACK/ACK handshake), reliable ordered byte stream, congestion control (CUBIC/BBR), retransmissions. Best for HTTP/HTTPS, databases, file transfer.",
      "- **UDP (User Datagram Protocol):** Connectionless datagrams with 8-byte header, no handshake or head-of-line blocking, lower latency. Best for WebRTC, VoIP, DNS, multiplayer game telemetry, and QUIC (HTTP/3).",
    ].join("\n"),
  },
];

export function tryCodingAndCsEngine(
  rawInput: string,
  preferredLanguage?: DetectedTextLanguage
): SpecializedEngineResult | null {
  const input = rawInput.trim();
  const lang = preferredLanguage ?? detectTextLanguageDetailed(input);

  // 1. Pasted Code Block Analysis (Static Bug Scan + Complexity Estimator)
  const codeBlockMatch = input.match(/```(?:[a-zA-Z0-9_+-]*)\n([\s\S]+?)```/);
  if (codeBlockMatch?.[1]) {
    const code = codeBlockMatch[1];
    const analysis = inspectCodeStaticBugsAndComplexity(code);
    const issueLines =
      analysis.issues.length > 0
        ? analysis.issues.map(
            (iss, idx) =>
              `${idx + 1}. **[${iss.severity.toUpperCase()}]** ${iss.message}\n   - **Suggested Fix:** ${iss.fix}`
          )
        : ["- No structural syntax, bracket, assignment-in-condition, or common injection defects detected by static rules."];

    const answer = [
      `**Static Code Analysis (${analysis.languageGuess}):**`,
      "",
      "**Detected Issues & Warnings:**",
      ...issueLines,
      "",
      "**Complexity Estimate (Structural Heuristic):**",
      `- **Time Complexity:** ${analysis.timeComplexity}`,
      `- **Space Complexity:** ${analysis.spaceComplexity}`,
      "",
      `_(Note: Deterministic static analysis without executing external compilers/LLMs; semantic runtime bugs outside static rules still require running unit tests.)_`,
    ].join("\n");

    return {
      matched: true,
      engine: "coding_cs",
      language: lang,
      answer,
      confidence: 0.9,
      reasoningSteps: [
        `Scanned ${code.split(/\r?\n/).length} lines of ${analysis.languageGuess} code for delimiter balance, security hazards, and language-specific pitfalls.`,
        `Estimated structural complexity (${analysis.timeComplexity}) from loop nesting and recursion depth.`,
      ],
    };
  }

  // 2. CS Algorithms & Architecture Knowledge Modules
  const isQuestionOrReq =
    /\b(what|explain|how|write|implement|code|compare|difference|vs|kya|samjhao|batao|likho)\b/i.test(input) ||
    input.split(/\s+/).length <= 5;
  if (isQuestionOrReq) {
    for (const mod of CS_KNOWLEDGE_MODULES) {
      if (mod.pattern.test(input)) {
        return {
          matched: true,
          engine: "coding_cs",
          language: lang,
          answer: `${mod.content}\n\n_(AETHER Verified Knowledge Entry · CS & Engineering Engine)_`,
          confidence: 0.95,
          reasoningSteps: [`Matched verified CS & Architecture module: ${mod.title}.`],
        };
      }
    }
  }

  return null;
}

// ============================================================================
// 3. DATA ANALYSIS (CSV / JSON) & LONG-DOCUMENT QA ENGINE
// ============================================================================

function computeNumericColumnStats(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const mean = sorted.reduce((s, v) => s + v, 0) / n;
  const median = n % 2 === 0 ? (sorted[n / 2 - 1] + sorted[n / 2]) / 2 : sorted[Math.floor(n / 2)];
  const variance = sorted.reduce((s, v) => s + (v - mean) ** 2, 0) / n;
  const stdDev = Math.sqrt(variance);
  const q1 = sorted[Math.floor(n * 0.25)];
  const q3 = sorted[Math.floor(n * 0.75)];
  const iqr = q3 - q1;
  const lowerFence = q1 - 1.5 * iqr;
  const upperFence = q3 + 1.5 * iqr;
  const outliers = sorted.filter((v) => v < lowerFence || v > upperFence);

  return {
    count: n,
    mean: Number(mean.toFixed(4)),
    median: Number(median.toFixed(4)),
    stdDev: Number(stdDev.toFixed(4)),
    min: sorted[0],
    max: sorted[n - 1],
    outliers,
  };
}

function pearsonAndOls(xs: number[], ys: number[]): { r: number; slope: number; intercept: number; r2: number } | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  const mx = xs.slice(0, n).reduce((a, b) => a + b, 0) / n;
  const my = ys.slice(0, n).reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  if (denX === 0 || denY === 0) return null;
  const r = num / Math.sqrt(denX * denY);
  const slope = num / denX;
  const intercept = my - slope * mx;
  return {
    r: Number(r.toFixed(4)),
    slope: Number(slope.toFixed(4)),
    intercept: Number(intercept.toFixed(4)),
    r2: Number((r * r).toFixed(4)),
  };
}

function tryProfileCsvOrJson(input: string, lang: DetectedTextLanguage): SpecializedEngineResult | null {
  // Check for JSON array block
  const jsonMatch = input.match(/(\[\s*\{[\s\S]{15,}\}\s*\])/);
  let headers: string[] = [];
  let rows: Array<Record<string, string | number>> = [];

  if (jsonMatch?.[1]) {
    try {
      const parsed = JSON.parse(jsonMatch[1]);
      if (Array.isArray(parsed) && parsed.length >= 2 && typeof parsed[0] === "object") {
        rows = parsed as Array<Record<string, string | number>>;
        headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
      }
    } catch {
      rows = [];
    }
  }

  // Or check CSV block (>= 3 lines with consistent commas)
  if (rows.length === 0) {
    const csvBlockMatch = input.match(/```(?:csv)?\n([\s\S]+?)```/i);
    const candidateLines = (csvBlockMatch?.[1] ?? input)
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.includes(",") && l.split(",").length >= 2);

    if (candidateLines.length >= 3) {
      const headerCols = candidateLines[0].split(",").map((c) => c.trim());
      const parsedRows: Array<Record<string, string | number>> = [];
      for (const line of candidateLines.slice(1)) {
        const vals = line.split(",").map((v) => v.trim());
        if (vals.length === headerCols.length) {
          const obj: Record<string, string | number> = {};
          headerCols.forEach((h, i) => {
            const num = Number(vals[i]);
            obj[h] = vals[i] !== "" && Number.isFinite(num) ? num : vals[i];
          });
          parsedRows.push(obj);
        }
      }
      if (parsedRows.length >= 2) {
        headers = headerCols;
        rows = parsedRows;
      }
    }
  }

  if (rows.length < 2 || headers.length === 0) return null;

  const numericCols: Array<{ name: string; vals: number[]; stats: ReturnType<typeof computeNumericColumnStats> }> = [];
  const colSummaries: string[] = [];

  for (const h of headers.slice(0, 12)) {
    const nonNull = rows.map((r) => r[h]).filter((v) => v !== undefined && v !== null && v !== "");
    const nums = nonNull.map(Number).filter(Number.isFinite);
    if (nums.length >= Math.max(2, nonNull.length * 0.7)) {
      const stats = computeNumericColumnStats(nums);
      numericCols.push({ name: h, vals: nums, stats });
      colSummaries.push(
        `- **${h}** _(numeric, n=${stats.count})_: mean=\`${stats.mean}\`, median=\`${stats.median}\`, stdDev=\`${stats.stdDev}\`, range=\`[${stats.min}, ${stats.max}]\`${stats.outliers.length > 0 ? `, IQR outliers=\`[${stats.outliers.join(", ")}]\`` : ""}`
      );
    } else {
      const freq = new Map<string, number>();
      for (const v of nonNull) freq.set(String(v), (freq.get(String(v)) ?? 0) + 1);
      const topCats = [...freq.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([k, c]) => `${k} (${c})`)
        .join(", ");
      colSummaries.push(`- **${h}** _(categorical, ${freq.size} unique)_: top = ${topCats || "none"}`);
    }
  }

  const corrLines: string[] = [];
  if (numericCols.length >= 2) {
    for (let i = 0; i < numericCols.length && corrLines.length < 3; i++) {
      for (let j = i + 1; j < numericCols.length && corrLines.length < 3; j++) {
        const a = numericCols[i];
        const b = numericCols[j];
        const reg = pearsonAndOls(a.vals, b.vals);
        if (reg) {
          corrLines.push(
            `- **${a.name} vs ${b.name}:** Pearson \`r = ${reg.r}\`, OLS fit \`${b.name} ≈ ${reg.slope}·${a.name} + ${reg.intercept}\` (\`R² = ${reg.r2}\`)`
          );
        }
      }
    }
  }

  const answer = [
    `**Structured Data Analysis (${rows.length} rows × ${headers.length} columns):**`,
    "",
    "**Column Statistics:**",
    ...colSummaries,
    ...(corrLines.length > 0 ? ["", "**Correlation & Linear Regression:**", ...corrLines] : []),
  ].join("\n");

  return {
    matched: true,
    engine: "data_analysis",
    language: lang,
    answer,
    confidence: 0.99,
    reasoningSteps: [
      `Parsed tabular dataset (${rows.length} rows, ${headers.length} columns).`,
      `Computed exact summary statistics & IQR outliers for ${numericCols.length} numeric column(s).`,
      ...(corrLines.length > 0 ? [`Computed Pearson correlation and OLS linear regression across numeric pairs.`] : []),
    ],
  };
}

export function analyzeLongDocumentHierarchical(params: {
  question: string;
  documentText: string;
  title?: string;
}): SpecializedEngineResult {
  const lang = detectTextLanguageDetailed(params.question);
  const rawDoc = params.documentText.trim();

  // Split document hierarchically by headings or paragraph chunks (~900 chars)
  const rawSections = rawDoc.split(/\n(?=#{1,4}\s+|[A-Z][A-Za-z0-9\s]{3,50}:\n)|\n{2,}/);
  const chunks: Array<{ id: string; heading: string; text: string }> = [];
  let buffer = "";
  let currentHeading = params.title || "Document Opening";

  for (const sec of rawSections) {
    const clean = sec.trim();
    if (!clean) continue;
    const hMatch = clean.match(/^(?:#{1,4}\s+)?([^\n]{4,70})\n([\s\S]+)$/);
    if (hMatch && clean.length > 100) {
      if (buffer.length >= 80) {
        chunks.push({ id: `sec-${chunks.length}`, heading: currentHeading, text: buffer });
        buffer = "";
      }
      currentHeading = hMatch[1].replace(/^#+\s*/, "").trim();
      buffer = hMatch[2].trim();
    } else {
      buffer = buffer ? `${buffer}\n${clean}` : clean;
    }
    if (buffer.length >= 900) {
      chunks.push({ id: `sec-${chunks.length}`, heading: currentHeading, text: buffer });
      buffer = "";
    }
  }
  if (buffer.trim()) {
    chunks.push({ id: `sec-${chunks.length}`, heading: currentHeading, text: buffer.trim() });
  }

  const qTokens = new Set(extractNormalizedTokens(params.question, 20));
  const qVec = computeMultilingualEmbedding(params.question);

  // Rank chunks via lexical overlap + cosine vector similarity fused with RRF
  const lexRanked = [...chunks]
    .map((c) => {
      const hay = `${c.heading} ${c.text}`.toLowerCase();
      let hits = 0;
      for (const qt of qTokens) if (hay.includes(qt)) hits++;
      return { chunk: c, score: hits };
    })
    .sort((a, b) => b.score - a.score);

  const vecRanked = [...chunks]
    .map((c) => ({
      chunk: c,
      score: cosineSimilarity(qVec, computeMultilingualEmbedding(`${c.heading} ${c.text.slice(0, 700)}`)),
    }))
    .sort((a, b) => b.score - a.score);

  const fused = fuseRankedListsWithRRF(
    [
      { name: "lexical", weight: 1.15, items: lexRanked.map((x) => x.chunk) },
      { name: "semantic", weight: 1.0, items: vecRanked.map((x) => x.chunk) },
    ],
    (c) => c.id,
    60
  );

  const topSections = fused.slice(0, 5).map((f) => f.item);
  const contexts: ExtractiveContextSource[] = topSections.map((s) => ({
    title: s.heading,
    sourceType: "document",
    text: s.text,
    reliabilityScore: 92,
  }));

  const ext = extractAnswerFromContexts({
    query: params.question,
    contexts,
    language: lang,
    maxSentences: 5,
  });

  if (!ext.answered) {
    const overview = summarizeWithTextRank(rawDoc.slice(0, 12000), {
      query: params.question,
      maxSentences: 4,
      maxChars: 800,
    });
    return {
      matched: false,
      engine: "long_document",
      language: lang,
      answer: overview.summary
        ? `The exact question "${params.question}" was not directly answered in the provided document sections. Closest summary:\n${overview.summary}`
        : "The provided document did not contain matching evidence for this question.",
      confidence: 0.25,
      reasoningSteps: [
        `Indexed ${chunks.length} document sections via RRF (lexical + semantic).`,
        `No section achieved sufficient evidence overlap for the target question.`,
      ],
    };
  }

  return {
    matched: true,
    engine: "long_document",
    language: lang,
    answer: [
      ext.answer,
      "",
      `_(Long-Document Hierarchical QA · Scanned ${chunks.length} sections · Top sections: ${ext.usedSources.map((s) => s.title).join(", ")})_`,
    ].join("\n"),
    confidence: ext.confidence,
    reasoningSteps: [
      `Partitioned document (${rawDoc.length} chars) into ${chunks.length} sections.`,
      `Fused lexical and semantic section rankings with Reciprocal Rank Fusion (k=60).`,
      `Extracted top ${ext.keyPoints.length + 1} non-redundant sentences via BM25 + MMR.`,
    ],
  };
}

export function tryDataAndDocumentEngine(rawInput: string): SpecializedEngineResult | null {
  const input = rawInput.trim();
  const lang = detectTextLanguageDetailed(input);

  // 1. Check CSV / JSON tabular data first
  const dataProfile = tryProfileCsvOrJson(input, lang);
  if (dataProfile) return dataProfile;

  // 2. Check inline Long-Document + Question pattern:
  // e.g., "Document:\n<long text>\n\nQuestion: <query>" or "<long multi-paragraph doc>\nQuestion: <query>"
  const docQMatch =
    input.match(/(?:document|passage|article|text|context)\s*[:\-]\s*([\s\S]{450,}?)\n+\s*(?:question|query|ask|sawaal)\s*[:\-]\s*(.+)$/i) ||
    input.match(/^([\s\S]{800,}?)\n+\s*(?:question|query|ask)\s*[:\-]\s*(.+)$/i);

  if (docQMatch?.[1] && docQMatch?.[2]) {
    return analyzeLongDocumentHierarchical({
      question: docQMatch[2].trim(),
      documentText: docQMatch[1].trim(),
    });
  }

  return null;
}
