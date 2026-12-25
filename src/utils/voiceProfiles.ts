import {
  VoiceIdentityId,
  VoiceLanguage,
  VoiceProfileConfig,
  VoiceSettingsState,
} from "../types/aether";

export const UNIVERSAL_GEMINI_VOICE = "Sulafat" as const;
export const UNIVERSAL_VOICE_LABEL = "Universal AI Voice (Sulafat)";

const VOICE_SETTINGS_KEY = "aether-voice-settings-v4";
const LEGACY_VOICE_SETTINGS_KEY_V3 = "aether-voice-settings-v3";
const LEGACY_VOICE_SETTINGS_KEY_V2 = "aether-voice-settings-v2";
const LEGACY_VOICE_SETTINGS_KEY = "aether-voice-settings-v1";

export interface LanguageOption {
  value: VoiceLanguage;
  label: string;
  nativeLabel: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { value: "auto", label: "Auto-Detect (All Languages)", nativeLabel: "Auto" },
  { value: "en-IN", label: "English (India)", nativeLabel: "English" },
  { value: "en-US", label: "English (US)", nativeLabel: "English" },
  { value: "hi-IN", label: "Hindi / Hinglish", nativeLabel: "हिन्दी" },
  { value: "mr-IN", label: "Marathi", nativeLabel: "मराठी" },
  { value: "ja-JP", label: "Japanese", nativeLabel: "日本語" },
  { value: "ko-KR", label: "Korean", nativeLabel: "한국어" },
  { value: "zh-CN", label: "Chinese (Mandarin)", nativeLabel: "中文" },
  { value: "es-ES", label: "Spanish", nativeLabel: "Español" },
  { value: "fr-FR", label: "French", nativeLabel: "Français" },
  { value: "de-DE", label: "German", nativeLabel: "Deutsch" },
  { value: "ar-SA", label: "Arabic", nativeLabel: "العربية" },
  { value: "pt-BR", label: "Portuguese", nativeLabel: "Português" },
  { value: "ru-RU", label: "Russian", nativeLabel: "Русский" },
  { value: "it-IT", label: "Italian", nativeLabel: "Italiano" },
  { value: "bn-IN", label: "Bengali", nativeLabel: "বাংলা" },
  { value: "ta-IN", label: "Tamil", nativeLabel: "தமிழ்" },
  { value: "te-IN", label: "Telugu", nativeLabel: "తెలుగు" },
  { value: "gu-IN", label: "Gujarati", nativeLabel: "ગુજરાતી" },
  { value: "pa-IN", label: "Punjabi", nativeLabel: "ਪੰਜਾਬੀ" },
  { value: "ur-PK", label: "Urdu", nativeLabel: "اردو" },
];

export interface VoiceIdentityMetadata {
  id: VoiceIdentityId;
  name: "AETHER" | "AERIS" | "LYRA" | "SERA" | "ORION";
  personaName: string;
  belongsTo: "AETHER" | "AERIS" | "AETHER & AERIS";
  voiceType: "Female" | "Male";
  authenticityType: "native-ai" | "similar-style";
  authenticityBadge: string;
  tagline: string;
  personality: string[];
  styleNotes: string[];
  sampleEn: string;
  sampleHi: string;
  sampleMr: string;
  sampleJa: string;
  sampleKo: string;
}

const UNIVERSAL_SAMPLE_EN =
  "Hello! I am your universal AI voice for AETHER and AERIS. Ask me anything and I will answer quickly and naturally.";
const UNIVERSAL_SAMPLE_HI =
  "नमस्ते! मैं ईथर और एरिस की एकल, स्पष्ट और प्राकृतिक एआई आवाज़ हूँ। बताइए आज हम किस विषय पर बात करें।";
const UNIVERSAL_SAMPLE_MR =
  "नमस्कार! मी ईथर आणि एरिसचा एकच, स्पष्ट आणि नैसर्गिक एआय आवाज आहे. सांगा आज कशात मदत करू?";
const UNIVERSAL_SAMPLE_JA =
  "こんにちは！AETHERとAERISの統合AI音声です。何でも自然に聞いてください。";
const UNIVERSAL_SAMPLE_KO =
  "안녕하세요! AETHER와 AERIS의 통합 AI 음성입니다. 무엇이든 편하게 물어보세요.";

function makeUniversalMetadata(
  id: VoiceIdentityId,
  name: "AETHER" | "AERIS" | "LYRA" | "SERA" | "ORION"
): VoiceIdentityMetadata {
  return {
    id,
    name,
    personaName: "Universal AI Voice",
    belongsTo: "AETHER & AERIS",
    voiceType: "Female",
    authenticityType: "native-ai",
    authenticityBadge: "Universal AI Voice · Sulafat",
    tagline:
      "One fast, warm, natural, and professional AI voice shared by AETHER, AERIS, ORION, LYRA & SERA",
    personality: [
      "Warm, calm, clear, expressive, and professionally composed",
      "Speaks Hindi, English, Hinglish, Marathi, Japanese, and Korean naturally",
      "Consistent identity across every companion with zero duplicate profiles",
    ],
    styleNotes: [
      "Active Neural Voice: Sulafat (Gemini TTS · Warm, clear, human-like middle-pitch)",
      "Auto-adapts native pronunciation & cadence to the language you speak",
    ],
    sampleEn: UNIVERSAL_SAMPLE_EN,
    sampleHi: UNIVERSAL_SAMPLE_HI,
    sampleMr: UNIVERSAL_SAMPLE_MR,
    sampleJa: UNIVERSAL_SAMPLE_JA,
    sampleKo: UNIVERSAL_SAMPLE_KO,
  };
}

export const VOICE_IDENTITY_METADATA: Record<VoiceIdentityId, VoiceIdentityMetadata> = {
  aeris: makeUniversalMetadata("aeris", "AERIS"),
  aether: makeUniversalMetadata("aether", "AETHER"),
  lyra: makeUniversalMetadata("lyra", "LYRA"),
  sera: makeUniversalMetadata("sera", "SERA"),
  orion: makeUniversalMetadata("orion", "ORION"),
};

export function normalizeVoiceId(raw?: string | null): VoiceIdentityId {
  const clean = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (clean === "itachi" || clean === "orion" || clean === "aether-itachi") return "orion";
  if (clean === "mikasa" || clean === "lyra" || clean === "aeris-mikasa") return "lyra";
  if (clean === "hinata" || clean === "sera" || clean === "aeris-hinata") return "sera";
  if (clean === "aether" || clean === "atlas") return "aether";
  if (clean === "aeris" || clean === "aira") return "aeris";
  return "lyra";
}

function sanitizeClientElevenLabsId(raw?: string | null): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
}

export const GEMINI_VOICE_OPTIONS: Array<{
  id: string;
  label: string;
  group: "male" | "female";
  note: string;
}> = [
  {
    id: UNIVERSAL_GEMINI_VOICE,
    label: "Sulafat — Universal AI Voice",
    group: "female",
    note: "Warm, clear, calm & expressive · Hindi, English, Hinglish, Marathi, Japanese & Korean",
  },
];

function sanitizeClientGeminiVoiceId(_raw?: string | null): string {
  return UNIVERSAL_GEMINI_VOICE;
}

function makeUniversalProfile(
  id: VoiceIdentityId,
  name: "AETHER" | "AERIS" | "LYRA" | "SERA" | "ORION"
): VoiceProfileConfig {
  return {
    id,
    name,
    personaName: "Universal AI Voice",
    belongsTo: "AETHER & AERIS",
    voiceType: "Female",
    speed: 1.0,
    pitch: 1.0,
    volume: 1.0,
    language: "auto",
    emotion: "adaptive",
    geminiVoiceOverride: UNIVERSAL_GEMINI_VOICE,
    customElevenLabsVoiceId: "",
  };
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettingsState = {
  activeVoice: "aeris",
  aetherVoice: "aether",
  aerisVoice: "lyra",
  updatedAt: 1,
  syncWithVisualMode: false,
  provider: "auto",
  muted: false,
  autoSpeakReplies: false,
  conversationStyle: "natural",
  liveModeEnabled: true,
  streamingTts: true,
  continuousConversation: true,
  echoCancellation: true,
  noiseSuppression: true,
  autoTurnDetection: true,
  bargeInEnabled: true,
  profiles: {
    aether: makeUniversalProfile("aether", "AETHER"),
    aeris: makeUniversalProfile("aeris", "AERIS"),
    lyra: makeUniversalProfile("lyra", "LYRA"),
    sera: makeUniversalProfile("sera", "SERA"),
    orion: makeUniversalProfile("orion", "ORION"),
  },
};

export function normalizeVoiceSettings(
  parsed?: Partial<VoiceSettingsState>
): VoiceSettingsState {
  const rawProfiles = (parsed?.profiles ?? {}) as Record<
    string,
    Partial<VoiceProfileConfig> | undefined
  >;
  const activeVoice = normalizeVoiceId(parsed?.activeVoice);
  const sharedIncoming =
    rawProfiles[activeVoice] ??
    rawProfiles.aeris ??
    rawProfiles.aether ??
    rawProfiles.lyra ??
    rawProfiles.orion ??
    rawProfiles.sera;
  const speedNum = Number(sharedIncoming?.speed ?? 1.0);
  const pitchNum = Number(sharedIncoming?.pitch ?? 1.0);
  const volumeNum = Number(sharedIncoming?.volume ?? 1.0);
  const shared = {
    speed: Number.isFinite(speedNum) ? Math.min(1.6, Math.max(0.6, speedNum)) : 1.0,
    pitch: Number.isFinite(pitchNum) ? Math.min(1.4, Math.max(0.6, pitchNum)) : 1.0,
    volume: Number.isFinite(volumeNum) ? Math.min(1.0, Math.max(0.1, volumeNum)) : 1.0,
    language: (sharedIncoming?.language ?? "auto") as VoiceLanguage,
    emotion: sharedIncoming?.emotion ?? "adaptive",
    geminiVoiceOverride: UNIVERSAL_GEMINI_VOICE,
    customElevenLabsVoiceId: sanitizeClientElevenLabsId(
      sharedIncoming?.customElevenLabsVoiceId
    ),
  };

  const buildProfile = (
    id: VoiceIdentityId,
    base: VoiceProfileConfig
  ): VoiceProfileConfig => ({
    ...base,
    ...shared,
    id: base.id,
    name: base.name,
    personaName: base.personaName,
    belongsTo: base.belongsTo,
    voiceType: base.voiceType,
    geminiVoiceOverride: UNIVERSAL_GEMINI_VOICE,
  });

  return {
    activeVoice,
    aetherVoice: "aether",
    aerisVoice: "lyra",
    updatedAt: typeof parsed?.updatedAt === "number" && parsed.updatedAt > 0 ? parsed.updatedAt : Date.now(),
    syncWithVisualMode: false,
    provider: parsed?.provider ?? "auto",
    muted: Boolean(parsed?.muted),
    autoSpeakReplies: Boolean(parsed?.autoSpeakReplies),
    conversationStyle: parsed?.conversationStyle ?? "natural",
    liveModeEnabled:
      typeof parsed?.liveModeEnabled === "boolean" ? parsed.liveModeEnabled : true,
    streamingTts:
      typeof parsed?.streamingTts === "boolean" ? parsed.streamingTts : true,
    continuousConversation:
      typeof parsed?.continuousConversation === "boolean"
        ? parsed.continuousConversation
        : true,
    echoCancellation:
      typeof parsed?.echoCancellation === "boolean" ? parsed.echoCancellation : true,
    noiseSuppression:
      typeof parsed?.noiseSuppression === "boolean" ? parsed.noiseSuppression : true,
    autoTurnDetection:
      typeof parsed?.autoTurnDetection === "boolean" ? parsed.autoTurnDetection : true,
    bargeInEnabled:
      typeof parsed?.bargeInEnabled === "boolean" ? parsed.bargeInEnabled : true,
    profiles: {
      aether: buildProfile("aether", DEFAULT_VOICE_SETTINGS.profiles.aether),
      aeris: buildProfile("aeris", DEFAULT_VOICE_SETTINGS.profiles.aeris),
      lyra: buildProfile("lyra", DEFAULT_VOICE_SETTINGS.profiles.lyra),
      sera: buildProfile("sera", DEFAULT_VOICE_SETTINGS.profiles.sera),
      orion: buildProfile("orion", DEFAULT_VOICE_SETTINGS.profiles.orion),
    },
  };
}

export function loadVoiceSettings(): VoiceSettingsState {
  try {
    const raw =
      localStorage.getItem(VOICE_SETTINGS_KEY) ||
      localStorage.getItem(LEGACY_VOICE_SETTINGS_KEY_V3) ||
      localStorage.getItem(LEGACY_VOICE_SETTINGS_KEY_V2) ||
      localStorage.getItem(LEGACY_VOICE_SETTINGS_KEY);
    if (!raw) return DEFAULT_VOICE_SETTINGS;
    return normalizeVoiceSettings(JSON.parse(raw) as Partial<VoiceSettingsState>);
  } catch {
    return DEFAULT_VOICE_SETTINGS;
  }
}

let pendingSyncTimer: number | null = null;

export function saveVoiceSettings(next: VoiceSettingsState): void {
  const normalized = normalizeVoiceSettings(next);
  try {
    localStorage.setItem(VOICE_SETTINGS_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage error
  }
  if (typeof window !== "undefined") {
    if (pendingSyncTimer !== null) {
      window.clearTimeout(pendingSyncTimer);
    }
    pendingSyncTimer = window.setTimeout(() => {
      pendingSyncTimer = null;
      void fetch("/api/voice/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settings: normalized }),
      }).catch(() => {
        // Offline / server unavailable; localStorage already cached
      });
    }, 180);
  }
}

export async function hydrateVoiceSettingsFromServer(): Promise<VoiceSettingsState | null> {
  try {
    const resp = await fetch("/api/voice/settings");
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      ok?: boolean;
      settings?: Partial<VoiceSettingsState>;
    };
    if (!data.ok || !data.settings) return null;
    const normalized = normalizeVoiceSettings(data.settings);
    try {
      localStorage.setItem(VOICE_SETTINGS_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore storage error
    }
    return normalized;
  } catch {
    return null;
  }
}

const STRONG_HINGLISH_REGEX =
  /\b(namaste|dhanyavaad|shukriya|batao|bataiye|samjhao|samjha|samajh|achha|acha|theek|thik|bilkul|yaar|bhai|dost|arey|haan|nahi|karo|karna|karta|karti|karenge|karunga|karungi|banao|banavo|dikhao|chalo|sunao|suno|dekho|kyunki|lekin|sikhao|seekho|seekhna|sikhna|bolo|bolna|bolta|bolti|bolkar|aawaz|awaz|kaise|kaisa|kaisi|kya|kyun|kahan|kaunsa|konsa|mera|meri|mere|tera|teri|tere|tumhara|tumhari|tumhare|aapka|aapki|aapke|hamara|hamari|hamare|mujhe|tumhe|humein|aap|tum|main|hum|ham|mein|hain|hai|hoon|hu|raha|rahi|rahe|rha|rhi|gaya|gayi|gaye|chahiye|baare|cheez|jaanna|chah|baat|bahut|bohot|thoda|kaafi|zyada|jyada|sahi|galat|madad|zaroor|jarur|dalo|daalo|wala|wali|wale|matlab|jaise|wajah|pooch|pucho|sakte|sakta|sakti|hoga|hoti|hota|diya|liya|kiya|kaam|naam|kab|kuch|sab|sabi|sabhi|agar|toh|phir|abhi)\b/gi;

const CLEAR_MARATHI_ROMAN_REGEX =
  /\b(marathi|marathit|tula|mala|tumhala|aahe|aahet|aahes|yete|yeto|bolta|majha|majhi|tujha|tujhi|kasa|kashi|kase|aapan|sanga|saanga|nakki|madhe|karto|kartos|karte|kartes|tumhi|shikaycha|karu|shaktos|shaktes|naav|mhantat|shikav|samjav|zala|zale|zali|baddal)\b/gi;

export function detectScriptLanguage(
  text: string
): Exclude<VoiceLanguage, "auto"> | null {
  if (/[\u3040-\u309F\u30A0-\u30FF]/.test(text)) return "ja-JP";
  if (/[\uAC00-\uD7AF\u1100-\u11FF]/.test(text)) return "ko-KR";
  if (/[\u4E00-\u9FFF]/.test(text)) return "zh-CN";
  if (/[\u0980-\u09FF]/.test(text)) return "bn-IN";
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta-IN";
  if (/[\u0C00-\u0C7F]/.test(text)) return "te-IN";
  if (/[\u0A80-\u0AFF]/.test(text)) return "gu-IN";
  if (/[\u0A00-\u0A7F]/.test(text)) return "pa-IN";
  if (/[\u0400-\u04FF]/.test(text)) return "ru-RU";
  if (/[\u0600-\u06FF]/.test(text)) {
    return /[\u0679\u0688\u0691\u06BA\u06C1\u06C3\u06D2\u06AF\u0686\u067E]|(اردو|کیا|ہوں|ہیں)/i.test(
      text
    )
      ? "ur-PK"
      : "ar-SA";
  }
  if (/[\u0900-\u097F]/.test(text)) {
    if (
      /(मराठी|तुला|मला|आहे|आहेत|येते|बोलता|माझं|माझा|माझी|तुझं|तुझा|तुझी|काय|आपण|नक्की|नमस्कार|सांगा|तुमचं|तुमच्या|माझ्या|कशी|कसा|कसे|करा|करतो|करते|करेन|करू|करूया|शिकायचं|बोलूया|मी|आणि|राहा|गोष्ट|अचूकपणे|वाटतंय|सगळं|दिसते|झाल्यावरच|पलीकडे|वरवरच्या|इथेच|निवांत|नीट)/.test(
        text
      )
    ) {
      return "mr-IN";
    }
    return "hi-IN";
  }
  return null;
}

export function detectClientSpeechLanguage(
  text: string,
  preferred: VoiceLanguage
): Exclude<VoiceLanguage, "auto"> {
  // 1. Always honor unmistakable non-Latin scripts in the actual text so Japanese/Hindi/Marathi/etc.
  //    never get read with a wrong English voice, while honoring explicit mr-IN/hi-IN for Devanagari.
  if (/[\u0900-\u097F]/.test(text) && (preferred === "mr-IN" || preferred === "hi-IN")) {
    return preferred;
  }
  const scriptLang = detectScriptLanguage(text);
  if (scriptLang) return scriptLang;

  // 2. Score Romanized Hinglish / Marathi / European languages from the actual sentence
  const marathiMatches = text.match(CLEAR_MARATHI_ROMAN_REGEX) ?? [];
  const hinglishMatches = text.match(STRONG_HINGLISH_REGEX) ?? [];
  const mrCount = marathiMatches.length;
  const hiCount = hinglishMatches.length;
  const instantHinglish =
    /\b(namaste|kaise ho|kya haal|dhanyavaad|shukriya|batao|bataiye|samjhao|hindi mein|hinglish|mera naam|aapka naam|kya hai|theek hai|thik hai|karo|banao|dikhao|chalo)\b/i.test(
      text
    );

  // If the sentence is unmistakably Hinglish or Marathi (2+ clear words or strong phrase),
  // speak it with the matching Indian voice even if the user left the dropdown on en-US/en-IN.
  if (mrCount > hiCount && mrCount >= 2) return "mr-IN";
  if (hiCount >= 2 || (instantHinglish && hiCount >= 1)) return "hi-IN";

  if (preferred && preferred !== "auto") return preferred;

  if (/[¿¡ñ]|(\bhola\b|\bgracias\b|\bespañol\b|\bcómo estás\b)/i.test(text)) return "es-ES";
  if (/(\bbonjour\b|\bmerci\b|\bfrançais\b|\bça va\b)/i.test(text)) return "fr-FR";
  if (/[äöüß]|(\bhallo\b|\bdanke\b|\bdeutsch\b|\bwie geht\b)/i.test(text)) return "de-DE";
  if (/[ãõç]|(\bolá\b|\bobrigado\b|\bobrigada\b|\bportuguês\b)/i.test(text)) return "pt-BR";
  if (/(\bciao\b|\bgrazie\b|\bitaliano\b|\bcome stai\b)/i.test(text)) return "it-IT";
  if (mrCount >= 1) return "mr-IN";
  if (instantHinglish) return "hi-IN";

  return "en-IN";
}

/**
 * Splits long speech text into natural Hindi/English/Marathi/CJK sentence & clause segments
 * so local speech speaks with expressive breathing pauses rather than monotone runs.
 */
export function splitTextIntoNaturalClauses(text: string): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  const rawSegments = cleaned
    .split(/(?<=[।?!.。！？])\s+|\s+—\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (rawSegments.length > 0) return rawSegments;
  return [cleaned];
}

/**
 * Groups clauses into ~maxChunkChars progressive TTS batches so chunk 0 starts
 * playing rapidly while later chunks pre-fetch in parallel.
 */
export function splitTextIntoTtsChunks(
  text: string,
  maxChunkChars = 210
): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  const clauses = splitTextIntoNaturalClauses(cleaned);
  const chunks: string[] = [];
  let current = "";

  const pushOversized = (segment: string) => {
    const words = segment.split(/\s+/);
    let buf = "";
    for (const word of words) {
      if (!buf) {
        buf = word;
      } else if (buf.length + 1 + word.length <= maxChunkChars) {
        buf += ` ${word}`;
      } else {
        chunks.push(buf);
        buf = word;
      }
    }
    if (buf) chunks.push(buf);
  };

  for (const clause of clauses) {
    if (clause.length > maxChunkChars) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      pushOversized(clause);
      continue;
    }
    if (!current) {
      current = clause;
    } else if (current.length + 1 + clause.length <= maxChunkChars) {
      current = `${current} ${clause}`;
    } else {
      chunks.push(current);
      current = clause;
    }
  }
  if (current) chunks.push(current);
  return chunks.length > 0 ? chunks : [cleaned];
}

/**
 * Progressive chunker optimized for low-latency first audio AND low quota / gapless speech:
 * - Short & medium replies (<= restChunkMax) stay in a single call for zero inter-chunk gaps.
 * - Longer replies emit a fast opening sentence chunk (<= firstChunkMax) followed by
 *   larger (~restChunkMax) chunks prefetched in parallel.
 */
export function splitTextIntoProgressiveTtsChunks(
  text: string,
  firstChunkMax = 190,
  restChunkMax = 650
): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  if (cleaned.length <= restChunkMax) return [cleaned];

  const clauses = splitTextIntoNaturalClauses(cleaned);
  if (clauses.length <= 1) {
    return splitTextIntoTtsChunks(cleaned, restChunkMax);
  }

  const chunks: string[] = [];
  let current = "";
  let isOpening = true;

  const pushOversized = (segment: string, cap: number) => {
    const words = segment.split(/\s+/);
    let buf = "";
    for (const word of words) {
      if (!buf) {
        buf = word;
      } else if (buf.length + 1 + word.length <= cap) {
        buf += ` ${word}`;
      } else {
        chunks.push(buf);
        isOpening = false;
        buf = word;
      }
    }
    if (buf) {
      chunks.push(buf);
      isOpening = false;
    }
  };

  for (const clause of clauses) {
    const cap = isOpening ? firstChunkMax : restChunkMax;
    if (clause.length > cap) {
      if (current) {
        chunks.push(current);
        current = "";
        isOpening = false;
      }
      pushOversized(clause, isOpening ? firstChunkMax : restChunkMax);
      continue;
    }
    if (!current) {
      current = clause;
    } else if (current.length + 1 + clause.length <= cap) {
      current = `${current} ${clause}`;
    } else {
      chunks.push(current);
      isOpening = false;
      current = clause;
    }
  }
  if (current) chunks.push(current);
  return chunks.length > 0 ? chunks : [cleaned];
}

/**
 * Extracts the first complete speakable sentence from a streaming assistant reply so
 * TTS can begin before the full paragraph finishes generating, without cutting words
 * or speaking incomplete code blocks.
 */
export function extractFirstCompleteSentence(
  rawText: string,
  minChars = 24,
  maxChars = 220
): { sentence: string; endIndex: number } | null {
  if (!rawText || rawText.length < minChars) return null;
  // Wait if a fenced code block started inside the opening span
  const openerIdx = rawText.indexOf("```");
  if (openerIdx !== -1 && openerIdx < maxChars) {
    const closerIdx = rawText.indexOf("```", openerIdx + 3);
    if (closerIdx === -1) return null;
  }

  const limit = Math.min(rawText.length, maxChars);
  const re = /[।?!.。！？](?=\s|\n|$)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(rawText)) !== null) {
    const endPunctIdx = match.index + 1;
    if (endPunctIdx > limit) break;
    // Skip decimal numbers (e.g. 3.14) and single-letter abbreviations (e.g. A.)
    const prev = rawText[match.index - 1] ?? "";
    const next = rawText[match.index + 1] ?? "";
    if (match[0] === "." && (/\d/.test(prev) && /\d/.test(next))) continue;
    const candidate = rawText.slice(0, endPunctIdx).trim();
    // Skip markdown list numbers like "1."
    if (/^\d+\.$/.test(candidate)) continue;
    const speakable = candidate
      .replace(/[*_#>~`]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (speakable.length >= minChars) {
      let endIndex = endPunctIdx;
      while (endIndex < rawText.length && /\s/.test(rawText[endIndex])) {
        endIndex += 1;
      }
      return { sentence: candidate, endIndex };
    }
  }
  return null;
}

export function getActiveVoiceProfile(
  settings: VoiceSettingsState,
  _overrideId?: VoiceIdentityId
): VoiceProfileConfig {
  const canonical = settings.profiles.aeris ?? settings.profiles.aether ?? settings.profiles.lyra;
  return {
    ...canonical,
    geminiVoiceOverride: UNIVERSAL_GEMINI_VOICE,
  };
}

export function resolveVoiceForCompanion(
  _settings: VoiceSettingsState,
  _companion: "aether" | "aeris"
): VoiceIdentityId {
  // Single universal AI voice (Sulafat) shared identically by AETHER, AERIS, ORION, LYRA, and SERA.
  return "aeris";
}

/**
 * Normalizes OS/Android BCP-47 speech tags (e.g. "mr_IN" -> "mr-IN", "hi_in" -> "hi-IN").
 */
export function normalizeSpeechLangTag(raw?: string | null): string {
  if (!raw) return "en-IN";
  const parts = raw.trim().replace(/_/g, "-").split("-").filter(Boolean);
  if (parts.length === 0) return "en-IN";
  if (parts.length === 1) return parts[0].toLowerCase();
  return `${parts[0].toLowerCase()}-${parts[1].toUpperCase()}`;
}

/**
 * Ordered fallback language tags for browsers/phones missing the exact OS voice pack.
 * For example, Marathi (mr-IN) shares Devanagari script with Hindi (hi-IN), which is
 * preinstalled on far more Android devices than mr-IN.
 */
export function getRelatedFallbackLanguages(lang: string): string[] {
  const norm = normalizeSpeechLangTag(lang);
  const base = norm.split("-")[0];
  switch (base) {
    case "mr":
      return ["hi-IN"];
    case "hi":
      return ["mr-IN"];
    case "ur":
      return ["hi-IN", "ar-SA"];
    case "bn":
    case "gu":
    case "pa":
    case "ta":
    case "te":
      return ["hi-IN"];
    case "en":
      return norm === "en-IN" ? ["en-US", "en-GB"] : ["en-IN", "en-GB", "en-US"];
    case "pt":
      return ["pt-PT", "pt-BR", "es-ES"];
    case "zh":
      return ["zh-TW", "zh-HK", "zh-CN"];
    default:
      return [];
  }
}

const DEVA_VOWELS: Record<string, string> = {
  अ: "a", आ: "aa", इ: "i", ई: "ee", उ: "u", ऊ: "oo",
  ऋ: "ri", ए: "e", ऐ: "ai", ओ: "o", औ: "au", ॲ: "ae", ऑ: "o",
};

const DEVA_MATRAS: Record<string, string> = {
  "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo",
  "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॅ": "e", "ॉ": "o",
};

const DEVA_CONSONANTS: Record<string, string> = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "ng",
  च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "ny",
  ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n",
  त: "t", थ: "th", द: "d", ध: "dh", न: "n",
  प: "p", फ: "ph", ब: "b", भ: "bh", म: "m",
  य: "y", र: "r", ल: "l", ळ: "l", व: "v",
  श: "sh", ष: "sh", स: "s", ह: "h",
  क़: "q", ख़: "kh", ग़: "gh", ज़: "z", ड़: "r", ढ़: "rh", फ़: "f",
};

/**
 * Last-resort readable phonetic Devanagari -> Latin transliterator so Marathi/Hindi text
 * still speaks out loud on devices/browsers with ZERO Devanagari TTS voices installed.
 */
export function transliterateDevanagariToLatin(text: string): string {
  if (!/[\u0900-\u097F]/.test(text)) return text;
  const chars = Array.from(text);
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1];
    if (ch === "।") {
      out += ". ";
      continue;
    }
    if (ch === "ँ" || ch === "ं") {
      out += "n";
      continue;
    }
    if (ch === "ः") {
      out += "h";
      continue;
    }
    if (ch === "्" || ch === "़") {
      continue;
    }
    if (DEVA_VOWELS[ch]) {
      out += DEVA_VOWELS[ch];
      continue;
    }
    if (DEVA_MATRAS[ch]) {
      out += DEVA_MATRAS[ch];
      continue;
    }
    // Check consonant + nukta pair
    const pair = next === "़" ? ch + next : null;
    const cons = (pair && DEVA_CONSONANTS[pair]) || DEVA_CONSONANTS[ch];
    if (cons) {
      if (pair) i += 1;
      const after = chars[i + 1];
      if (after === "्") {
        out += cons;
      } else if (after && DEVA_MATRAS[after]) {
        out += cons;
      } else if (!after || /[\s.,!?;:\-–—।]/.test(after)) {
        // Drop silent trailing schwa for natural Hindi/Marathi cadence
        out += cons;
      } else {
        out += `${cons}a`;
      }
      continue;
    }
    out += ch;
  }
  return out.replace(/\s+/g, " ").trim();
}

/**
 * Distinct acoustic tuning presets applied by open-source (Meta MMS-TTS)
 * and local browser speech synthesis so ORION, LYRA & SERA sound noticeably
 * distinct while keeping the universal Gemini Sulafat voice default intact.
 */
export const VOICE_COMPANION_TUNING: Record<
  VoiceIdentityId,
  { speedMul: number; pitchMul: number; toneNote: string; samplePauseMs: number }
> = {
  orion: {
    speedMul: 0.95,
    pitchMul: 0.86,
    toneNote: "Grounded, calm, composed male-toned cadence",
    samplePauseMs: 260,
  },
  lyra: {
    speedMul: 1.02,
    pitchMul: 1.04,
    toneNote: "Clear, bright, articulate female cadence",
    samplePauseMs: 210,
  },
  sera: {
    speedMul: 0.96,
    pitchMul: 1.12,
    toneNote: "Soft, gentle, warm expressive female cadence",
    samplePauseMs: 250,
  },
  aether: {
    speedMul: 0.98,
    pitchMul: 0.94,
    toneNote: "Balanced, clear analytical assistant tone",
    samplePauseMs: 220,
  },
  aeris: {
    speedMul: 1.0,
    pitchMul: 1.06,
    toneNote: "Expressive, warm holographic companion cadence",
    samplePauseMs: 220,
  },
};


