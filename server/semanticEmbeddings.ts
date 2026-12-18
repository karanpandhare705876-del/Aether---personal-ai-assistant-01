export const MULTILINGUAL_EMBEDDING_DIMS = 384;

export type DetectedTextLanguage =
  | "en"
  | "hi"
  | "mr"
  | "hinglish"
  | "zh"
  | "ja"
  | "ar"
  | "mixed";

const HINGLISH_MARKERS = new Set([
  "kya",
  "hai",
  "hain",
  "hota",
  "hoti",
  "hote",
  "kaise",
  "kyu",
  "kyon",
  "kyunki",
  "kaun",
  "kahan",
  "kab",
  "kitna",
  "kitni",
  "kitne",
  "batao",
  "bataiye",
  "samjhao",
  "samjhaiye",
  "sikhao",
  "aur",
  "mein",
  "me",
  "par",
  "liye",
  "ka",
  "ki",
  "ke",
  "ko",
  "se",
  "isko",
  "uska",
  "iska",
  "hum",
  "tum",
  "aap",
  "mera",
  "meri",
  "mere",
  "nahi",
  "nhi",
  "karo",
  "karein",
  "karta",
  "karti",
  "antar",
  "fark",
  "matlab",
  "udaharana",
  "udaharan",
  "jaise",
]);

const MARATHI_DEVANAGARI_RE = /[ळ]|(आहे|आहेत|नाही|कसे|काय|म्हणजे|त्यामुळे|मराठी|मध्ये|करतात|असते)/;
const HINDI_DEVANAGARI_RE = /[\u0900-\u097F]/;

/**
 * Detects language accurately across English, Hindi (Devanagari), Marathi (Devanagari),
 * Hinglish (Romanized Hindi), and other major scripts.
 */
export function detectTextLanguageDetailed(text: string): DetectedTextLanguage {
  const sample = (text || "").trim();
  if (!sample) return "en";

  const hasDevanagari = HINDI_DEVANAGARI_RE.test(sample);
  const hasLatin = /[a-zA-Z]/.test(sample);

  if (hasDevanagari) {
    if (MARATHI_DEVANAGARI_RE.test(sample)) return "mr";
    if (hasLatin && sample.replace(/[\u0900-\u097F\s\d.,!?-]/g, "").length > 24) {
      return "hi";
    }
    return "hi";
  }
  if (/[\u4E00-\u9FFF]/.test(sample)) return "zh";
  if (/[\u3040-\u30FF]/.test(sample)) return "ja";
  if (/[\u0600-\u06FF]/.test(sample)) return "ar";

  const words = sample
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  let hinglishHits = 0;
  for (const w of words) {
    if (HINGLISH_MARKERS.has(w)) hinglishHits++;
  }
  if (hinglishHits >= 2 || (hinglishHits >= 1 && words.length <= 6)) {
    return "hinglish";
  }
  return "en";
}

/**
 * Bilingual / Cross-lingual concept bridge mapping Hindi (Devanagari), Marathi,
 * and Romanized Hinglish domain terms to canonical English + shared semantic anchors.
 */
const CROSS_LINGUAL_CONCEPT_MAP: Array<{
  anchor: string;
  terms: string[];
  enExpansions: string[];
}> = [
  {
    anchor: "concept_physics",
    terms: ["physics", "bhautiki", "bhautik", "भौतिकी", "भौतिकशास्त्र", "भौतिक"],
    enExpansions: ["physics", "matter", "energy", "force", "motion"],
  },
  {
    anchor: "concept_gravity",
    terms: ["gravity", "gravitation", "gurutvakarshan", "गुरुत्वाकर्षण", "गुरुत्व"],
    enExpansions: ["gravity", "gravitation", "mass", "orbit", "force", "newton"],
  },
  {
    anchor: "concept_chemistry",
    terms: ["chemistry", "rasayan", "rasayanik", "रसायन", "रसायनशास्त्र", "रसायनिक"],
    enExpansions: ["chemistry", "atom", "molecule", "element", "chemical", "reaction"],
  },
  {
    anchor: "concept_atom",
    terms: ["atom", "atoms", "atomic", "anu", "parmanu", "परमाणु", "अणु"],
    enExpansions: ["atom", "proton", "neutron", "electron", "nucleus"],
  },
  {
    anchor: "concept_biology",
    terms: ["biology", "jeev", "jeevvigyan", "जीवविज्ञान", "जीवशास्त्र", "जैव"],
    enExpansions: ["biology", "cell", "gene", "organism", "evolution", "life"],
  },
  {
    anchor: "concept_cell",
    terms: ["cell", "cells", "koshika", "कोशिका", "पेशी"],
    enExpansions: ["cell", "mitochondria", "dna", "nucleus", "organism"],
  },
  {
    anchor: "concept_photosynthesis",
    terms: [
      "photosynthesis",
      "chloroplast",
      "chlorophyll",
      "prakashsanshleshan",
      "प्रकाशसंश्लेषण",
      "प्रकाश संश्लेषण",
      "संश्लेषण",
      "क्लोरोफिल",
      "हरितलवक",
    ],
    enExpansions: ["photosynthesis", "chloroplast", "chlorophyll", "plant", "sunlight", "pigments"],
  },
  {
    anchor: "concept_math",
    terms: ["math", "mathematics", "ganit", "गणित", "गणिता"],
    enExpansions: ["mathematics", "algebra", "geometry", "number", "equation"],
  },
  {
    anchor: "concept_geometry",
    terms: ["geometry", "triangle", "tribhuj", "jyamiti", "ज्यामिति", "त्रिभुज", "रेखा", "कोण"],
    enExpansions: ["geometry", "triangle", "angle", "line", "point", "euclid"],
  },
  {
    anchor: "concept_computer",
    terms: ["computer", "computing", "algorithm", "programming", "code", "कंप्यूटर", "प्रोग्रामिंग", "एल्गोरिदम"],
    enExpansions: ["computer", "algorithm", "programming", "software", "computation"],
  },
  {
    anchor: "concept_ai",
    terms: ["artificial", "intelligence", "neural", "transformer", "machine", "learning", "कृत्रिम", "बुद्धिमत्ता"],
    enExpansions: ["artificial", "intelligence", "machine", "learning", "neural", "model"],
  },
  {
    anchor: "concept_astronomy",
    terms: ["astronomy", "space", "planet", "star", "galaxy", "solar", "khagol", "antariksh", "grah", "खगोल", "अंतरिक्ष", "ग्रह", "तारे"],
    enExpansions: ["astronomy", "planet", "star", "galaxy", "solar", "orbit", "universe"],
  },
  {
    anchor: "concept_medicine",
    terms: ["medicine", "health", "medical", "immune", "vaccine", "chikitsa", "swasthya", "चिकित्सा", "स्वास्थ्य", "दवा", "रोग"],
    enExpansions: ["medicine", "health", "diagnosis", "treatment", "patient", "immune"],
  },
  {
    anchor: "concept_economics",
    terms: ["economics", "economy", "inflation", "market", "arthashastra", "bazaar", "अर्थशास्त्र", "बाजार", "मुद्रास्फीति"],
    enExpansions: ["economics", "market", "supply", "demand", "production", "price"],
  },
  {
    anchor: "concept_history",
    terms: ["history", "civilization", "empire", "itihas", "sabhyata", "इतिहास", "सभ्यता", "साम्राज्य"],
    enExpansions: ["history", "civilization", "ancient", "century", "empire"],
  },
  {
    anchor: "concept_energy",
    terms: ["energy", "heat", "thermodynamics", "urja", "ushma", "ऊर्जा", "ऊष्मा", "ताप"],
    enExpansions: ["energy", "heat", "thermodynamics", "work", "temperature"],
  },
  {
    anchor: "concept_electricity",
    terms: ["electricity", "electric", "circuit", "voltage", "current", "transistor", "vidyut", "bijli", "विद्युत", "बिजली", "परिपथ"],
    enExpansions: ["electricity", "circuit", "current", "voltage", "electron", "transistor"],
  },
  {
    anchor: "concept_robotics",
    terms: ["robot", "robotics", "sensor", "actuator", "रोबोट", "रोबोटिक्स", "सेंसर"],
    enExpansions: ["robot", "robotics", "sensor", "actuator", "control", "automation"],
  },
  {
    anchor: "concept_database",
    terms: ["database", "sql", "query", "table", "डेटाबेस", "तालिका"],
    enExpansions: ["database", "sql", "query", "relational", "table"],
  },
  {
    anchor: "concept_climate",
    terms: ["climate", "warming", "carbon", "ecology", "jalvayu", "paryavaran", "जलवायु", "पर्यावरण"],
    enExpansions: ["climate", "ecology", "environment", "temperature", "atmosphere"],
  },
];

const TERM_TO_CONCEPT_INDEX = new Map<string, number>();
const TERM_TO_EXPANSIONS = new Map<string, string[]>();

CROSS_LINGUAL_CONCEPT_MAP.forEach((entry, idx) => {
  for (const term of entry.terms) {
    TERM_TO_CONCEPT_INDEX.set(term.toLowerCase(), idx);
    TERM_TO_EXPANSIONS.set(term.toLowerCase(), entry.enExpansions);
  }
});

function fnv1a32(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function simpleStem(token: string): string {
  if (token.length <= 4) return token;
  if (token.endsWith("ies") && token.length > 5) return `${token.slice(0, -3)}y`;
  if (token.endsWith("ing") && token.length > 6) return token.slice(0, -3);
  if (token.endsWith("tion") && token.length > 6) return token.slice(0, -3);
  if (token.endsWith("ed") && token.length > 5) return token.slice(0, -2);
  if (token.endsWith("es") && token.length > 5) return token.slice(0, -2);
  if (token.endsWith("s") && !token.endsWith("ss") && token.length > 4) return token.slice(0, -1);
  return token;
}

export function extractNormalizedTokens(text: string, maxTokens = 160): string[] {
  return (text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_+-]/gu, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
    .slice(0, maxTokens);
}

/**
 * Expands a query with cross-lingual English/Hindi concept bridges so Hindi and Hinglish
 * questions retrieve relevant English and multilingual passages cleanly.
 */
export function expandMultilingualQuery(query: string): {
  originalTokens: string[];
  expandedTokens: string[];
  conceptAnchors: string[];
} {
  const originalTokens = extractNormalizedTokens(query, 32);
  const expandedSet = new Set<string>(originalTokens);
  const anchors = new Set<string>();

  const normalizedPhrase = originalTokens.join(" ");
  for (const concept of CROSS_LINGUAL_CONCEPT_MAP) {
    if (concept.terms.some((t) => t.includes(" ") && normalizedPhrase.includes(t))) {
      anchors.add(concept.anchor);
      for (const e of concept.enExpansions) expandedSet.add(e);
    }
  }

  for (const tok of originalTokens) {
    const stem = simpleStem(tok);
    if (stem !== tok && stem.length >= 3) expandedSet.add(stem);

    const directExp = TERM_TO_EXPANSIONS.get(tok) || TERM_TO_EXPANSIONS.get(stem);
    if (directExp) {
      for (const e of directExp) expandedSet.add(e);
    }

    const conceptIdx = TERM_TO_CONCEPT_INDEX.get(tok) ?? TERM_TO_CONCEPT_INDEX.get(stem);
    if (conceptIdx !== undefined) {
      anchors.add(CROSS_LINGUAL_CONCEPT_MAP[conceptIdx].anchor);
    }
  }

  return {
    originalTokens,
    expandedTokens: [...expandedSet].slice(0, 24),
    conceptAnchors: [...anchors],
  };
}

/**
 * Computes a deterministic, zero-network 384-dimensional multilingual semantic embedding:
 * - [0..191]   Word & stem hashed TF projection
 * - [192..319] Character 3-gram & 4-gram subword hashing (morphological + multilingual)
 * - [320..383] Cross-lingual concept anchor channels (Hindi / Marathi / Hinglish <-> English)
 */
export function computeMultilingualEmbedding(
  text: string,
  dims = MULTILINGUAL_EMBEDDING_DIMS
): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = extractNormalizedTokens(text, 180);
  if (tokens.length === 0) return vec;

  const wordBand = Math.floor(dims * 0.5); // 192
  const ngramStart = wordBand;
  const ngramBand = Math.floor(dims * 0.333); // 128
  const conceptStart = ngramStart + ngramBand; // 320
  const conceptBand = Math.max(16, dims - conceptStart); // 64

  for (const tok of tokens) {
    const stem = simpleStem(tok);
    const wHash = fnv1a32(tok);
    const sign = (wHash & 1) === 0 ? 1 : -1;
    vec[wHash % wordBand] += 1.0 * sign;

    if (stem !== tok) {
      const sHash = fnv1a32(stem);
      const sSign = (sHash & 1) === 0 ? 1 : -1;
      vec[sHash % wordBand] += 0.65 * sSign;
    }

    // Character 3-grams for subword & Devanagari/Hinglish similarity
    if (tok.length >= 3 && ngramBand > 0) {
      const padded = `_${tok}_`;
      const maxGrams = Math.min(padded.length - 2, 10);
      for (let i = 0; i < maxGrams; i++) {
        const tri = padded.slice(i, i + 3);
        const gHash = fnv1a32(tri);
        const gSign = (gHash & 1) === 0 ? 1 : -1;
        vec[ngramStart + (gHash % ngramBand)] += 0.35 * gSign;
      }
    }

    // Cross-lingual concept anchor boost
    const conceptIdx = TERM_TO_CONCEPT_INDEX.get(tok) ?? TERM_TO_CONCEPT_INDEX.get(stem);
    if (conceptIdx !== undefined && conceptBand > 0) {
      const cSlot = conceptStart + (conceptIdx % conceptBand);
      vec[cSlot] += 1.6;
    }
  }

  let sqSum = 0;
  for (let i = 0; i < dims; i++) sqSum += vec[i] * vec[i];
  const norm = Math.sqrt(sqSum);
  if (norm === 0) return vec;
  return vec.map((v) => Number((v / norm).toFixed(4)));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  if (magA === 0 || magB === 0) return 0;
  const sim = dot / (Math.sqrt(magA) * Math.sqrt(magB));
  return Math.max(0, Math.min(1, sim));
}
