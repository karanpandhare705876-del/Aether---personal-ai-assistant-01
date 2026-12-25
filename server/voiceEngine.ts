import crypto from "node:crypto";
import { getEffectiveSelfHostedConfig } from "./selfHostedConfig.ts";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getGeminiApiKey, getTtsAiClient } from "./gemini.ts";
import { getDecryptedSecret, getIntegrationRecord } from "./integrationsVault.ts";
import { getOpenAiApiKey } from "./aiProviders.ts";
import {
  detectTextLanguage,
  getLanguageDefinition,
  listSupportedLanguages,
  mapLanguageCodeToSpeechLocale,
  type SupportedSpeechLocale,
} from "./languageEngine.ts";

export type VoiceIdentityId = "aether" | "aeris" | "lyra" | "sera" | "orion";
export type VoiceProviderId =
  | "auto"
  | "self-hosted-tts"
  | "gemini-tts"
  | "openai-tts"
  | "elevenlabs"
  | "browser-speech";
export type VoiceLanguage = SupportedSpeechLocale;
export type VoiceEmotion =
  | "adaptive"
  | "warm"
  | "calm"
  | "confident"
  | "cheerful"
  | "serious";

export type ConversationStyle =
  | "natural"
  | "concise"
  | "detailed"
  | "calm"
  | "energetic"
  | "empathetic";

export interface PersistedVoiceProfile {
  id: VoiceIdentityId;
  name: "AETHER" | "AERIS" | "LYRA" | "SERA" | "ORION";
  personaName?: string;
  belongsTo: "AETHER" | "AERIS" | "AETHER & AERIS";
  voiceType: "Male" | "Female";
  speed: number;
  pitch: number;
  volume: number;
  language: VoiceLanguage;
  emotion: VoiceEmotion;
  geminiVoiceOverride?: string;
  customElevenLabsVoiceId?: string;
}

export type AerisCharacterVoiceId = "lyra" | "sera";

export interface PersistedVoiceSettings {
  activeVoice: VoiceIdentityId;
  aetherVoice?: VoiceIdentityId;
  aerisVoice?: AerisCharacterVoiceId;
  updatedAt?: number;
  syncWithVisualMode: boolean;
  provider: VoiceProviderId;
  muted: boolean;
  autoSpeakReplies: boolean;
  conversationStyle?: ConversationStyle;
  liveModeEnabled?: boolean;
  streamingTts?: boolean;
  continuousConversation?: boolean;
  echoCancellation?: boolean;
  noiseSuppression?: boolean;
  autoTurnDetection?: boolean;
  bargeInEnabled?: boolean;
  profiles: {
    aether: PersistedVoiceProfile;
    aeris: PersistedVoiceProfile;
    lyra: PersistedVoiceProfile;
    sera: PersistedVoiceProfile;
    orion: PersistedVoiceProfile;
  };
}

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const VOICE_SETTINGS_FILE = path.join(DATA_DIR, "voice-settings.json");
const VOICE_SETTINGS_DB_FILE = path.join(DATA_DIR, "voice-settings.sqlite");

let voiceSettingsDb: DatabaseSync | null = null;
function getVoiceSettingsDb(): DatabaseSync {
  if (!voiceSettingsDb) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    voiceSettingsDb = new DatabaseSync(VOICE_SETTINGS_DB_FILE);
    voiceSettingsDb.exec(`
      CREATE TABLE IF NOT EXISTS voice_preferences (
        id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `);
  }
  return voiceSettingsDb;
}

export function normalizeServerVoiceId(raw?: string | null): VoiceIdentityId {
  const clean = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (clean === "itachi" || clean === "orion" || clean === "aether-itachi") return "orion";
  if (clean === "mikasa" || clean === "lyra" || clean === "aeris-mikasa") return "lyra";
  if (clean === "hinata" || clean === "sera" || clean === "aeris-hinata") return "sera";
  if (clean === "aether" || clean === "atlas") return "aether";
  if (clean === "aeris" || clean === "aira") return "aeris";
  return "aeris";
}

export function sanitizeElevenLabsVoiceId(raw?: string | null): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  return /^[a-zA-Z0-9_-]{8,64}$/.test(trimmed) ? trimmed : "";
}

export const UNIVERSAL_GEMINI_VOICE = "Sulafat" as const;
export const UNIVERSAL_VOICE_LABEL = "Universal AI Voice (Sulafat)";

export const ALLOWED_GEMINI_VOICES = [
  "Charon",
  "Orus",
  "Fenrir",
  "Algenib",
  "Gacrux",
  "Kore",
  "Aoede",
  "Despina",
  "Sulafat",
  "Leda",
  "Zephyr",
] as const;

export type GeminiVoicePresetName = (typeof ALLOWED_GEMINI_VOICES)[number];

export function sanitizeGeminiVoiceId(raw?: string | null): GeminiVoicePresetName | "" {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  return (ALLOWED_GEMINI_VOICES as readonly string[]).includes(trimmed)
    ? (trimmed as GeminiVoicePresetName)
    : "";
}

export const DEFAULT_PERSISTED_VOICE_SETTINGS: PersistedVoiceSettings = {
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
    aether: {
      id: "aether",
      name: "AETHER",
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
    },
    aeris: {
      id: "aeris",
      name: "AERIS",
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
    },
    lyra: {
      id: "lyra",
      name: "LYRA",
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
    },
    sera: {
      id: "sera",
      name: "SERA",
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
    },
    orion: {
      id: "orion",
      name: "ORION",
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
    },
  },
};

function sanitizeProfile(
  id: VoiceIdentityId,
  incoming?: Partial<PersistedVoiceProfile>
): PersistedVoiceProfile {
  const base = DEFAULT_PERSISTED_VOICE_SETTINGS.profiles[id];
  const validLangs = new Set<string>([
    "auto",
    "en-US",
    ...listSupportedLanguages().map((l) => l.speechLocale),
  ]);
  const validEmotions: VoiceEmotion[] = [
    "adaptive",
    "warm",
    "calm",
    "confident",
    "cheerful",
    "serious",
  ];
  const speed = Number(incoming?.speed ?? base.speed);
  const pitch = Number(incoming?.pitch ?? base.pitch);
  const volume = Number(incoming?.volume ?? base.volume);
  const incomingLang = typeof incoming?.language === "string" ? incoming.language.trim() : "";

  return {
    id,
    name: base.name,
    personaName: base.personaName,
    belongsTo: base.belongsTo,
    voiceType: base.voiceType,
    speed: Number.isFinite(speed) ? Math.min(1.6, Math.max(0.6, speed)) : base.speed,
    pitch: Number.isFinite(pitch) ? Math.min(1.4, Math.max(0.6, pitch)) : base.pitch,
    volume: Number.isFinite(volume) ? Math.min(1.0, Math.max(0.1, volume)) : base.volume,
    language:
      incomingLang && (validLangs.has(incomingLang) || /^[a-z]{2,3}(-[A-Z]{2})?$/.test(incomingLang))
        ? (incomingLang as VoiceLanguage)
        : base.language,
    emotion: validEmotions.includes(incoming?.emotion as VoiceEmotion)
      ? (incoming?.emotion as VoiceEmotion)
      : base.emotion,
    geminiVoiceOverride: UNIVERSAL_GEMINI_VOICE,
    customElevenLabsVoiceId: sanitizeElevenLabsVoiceId(incoming?.customElevenLabsVoiceId),
  };
}

export function normalizePersistedVoiceSettings(
  raw?: Partial<PersistedVoiceSettings>
): PersistedVoiceSettings {
  const validProviders: VoiceProviderId[] = [
    "auto",
    "self-hosted-tts",
    "gemini-tts",
    "openai-tts",
    "elevenlabs",
    "browser-speech",
  ];
  const rawProfiles = (raw?.profiles ?? {}) as Record<string, Partial<PersistedVoiceProfile> | undefined>;
  const validStyles: ConversationStyle[] = [
    "natural",
    "concise",
    "detailed",
    "calm",
    "energetic",
    "empathetic",
  ];
  const rawActive = normalizeServerVoiceId(raw?.activeVoice);
  const canonicalIncoming =
    rawProfiles[rawActive] ??
    rawProfiles.aeris ??
    rawProfiles.aether ??
    rawProfiles.lyra ??
    rawProfiles.orion ??
    rawProfiles.sera;
  const sharedProfile = sanitizeProfile("aeris", canonicalIncoming);
  const updatedAt =
    typeof raw?.updatedAt === "number" && Number.isFinite(raw.updatedAt) && raw.updatedAt > 0
      ? raw.updatedAt
      : Date.now();
  const buildUnified = (id: VoiceIdentityId): PersistedVoiceProfile => ({
    ...DEFAULT_PERSISTED_VOICE_SETTINGS.profiles[id],
    speed: sharedProfile.speed,
    pitch: sharedProfile.pitch,
    volume: sharedProfile.volume,
    language: sharedProfile.language,
    emotion: sharedProfile.emotion,
    geminiVoiceOverride: UNIVERSAL_GEMINI_VOICE,
    customElevenLabsVoiceId: sharedProfile.customElevenLabsVoiceId,
  });
  return {
    activeVoice: rawActive,
    aetherVoice: "aether",
    aerisVoice: "lyra",
    updatedAt,
    syncWithVisualMode: false,
    provider: validProviders.includes(raw?.provider as VoiceProviderId)
      ? (raw?.provider as VoiceProviderId)
      : DEFAULT_PERSISTED_VOICE_SETTINGS.provider,
    muted: Boolean(raw?.muted),
    autoSpeakReplies: Boolean(raw?.autoSpeakReplies),
    conversationStyle: validStyles.includes(raw?.conversationStyle as ConversationStyle)
      ? (raw?.conversationStyle as ConversationStyle)
      : "natural",
    liveModeEnabled:
      typeof raw?.liveModeEnabled === "boolean" ? raw.liveModeEnabled : true,
    streamingTts:
      typeof raw?.streamingTts === "boolean" ? raw.streamingTts : true,
    continuousConversation:
      typeof raw?.continuousConversation === "boolean" ? raw.continuousConversation : true,
    echoCancellation:
      typeof raw?.echoCancellation === "boolean" ? raw.echoCancellation : true,
    noiseSuppression:
      typeof raw?.noiseSuppression === "boolean" ? raw.noiseSuppression : true,
    autoTurnDetection:
      typeof raw?.autoTurnDetection === "boolean" ? raw.autoTurnDetection : true,
    bargeInEnabled:
      typeof raw?.bargeInEnabled === "boolean" ? raw.bargeInEnabled : true,
    profiles: {
      aether: buildUnified("aether"),
      aeris: buildUnified("aeris"),
      lyra: buildUnified("lyra"),
      sera: buildUnified("sera"),
      orion: buildUnified("orion"),
    },
  };
}

export function loadPersistedVoiceSettings(): PersistedVoiceSettings {
  try {
    const db = getVoiceSettingsDb();
    const row = db
      .prepare("SELECT payload FROM voice_preferences WHERE id = ?")
      .get("default") as { payload?: string } | undefined;
    if (row?.payload) {
      const parsed = JSON.parse(row.payload) as Partial<PersistedVoiceSettings>;
      return normalizePersistedVoiceSettings(parsed);
    }
  } catch {
    // Fall back to JSON mirror if SQLite unavailable
  }
  try {
    if (!fs.existsSync(VOICE_SETTINGS_FILE)) {
      return DEFAULT_PERSISTED_VOICE_SETTINGS;
    }
    const raw = fs.readFileSync(VOICE_SETTINGS_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<PersistedVoiceSettings>;
    const normalized = normalizePersistedVoiceSettings(parsed);
    // Backfill SQLite automatically on first read
    try {
      const db = getVoiceSettingsDb();
      db.prepare(
        "INSERT OR REPLACE INTO voice_preferences (id, payload, updated_at) VALUES (?, ?, ?)"
      ).run("default", JSON.stringify(normalized), normalized.updatedAt ?? Date.now());
    } catch {
      // Non-fatal
    }
    return normalized;
  } catch {
    return DEFAULT_PERSISTED_VOICE_SETTINGS;
  }
}

export function savePersistedVoiceSettings(
  next: Partial<PersistedVoiceSettings>
): PersistedVoiceSettings {
  const normalized = normalizePersistedVoiceSettings({
    ...next,
    updatedAt: Date.now(),
  });
  const jsonText = JSON.stringify(normalized, null, 2);
  fs.mkdirSync(DATA_DIR, { recursive: true });
  try {
    const db = getVoiceSettingsDb();
    db.prepare(
      "INSERT OR REPLACE INTO voice_preferences (id, payload, updated_at) VALUES (?, ?, ?)"
    ).run("default", jsonText, normalized.updatedAt ?? Date.now());
  } catch {
    // Fall through to JSON mirror
  }
  fs.writeFileSync(VOICE_SETTINGS_FILE, jsonText, {
    encoding: "utf8",
    mode: 0o600,
  });
  return normalized;
}

export interface VoiceIdentityDescriptor {
  id: VoiceIdentityId;
  name: "AETHER" | "AERIS" | "LYRA" | "SERA" | "ORION";
  personaName: string;
  belongsTo: "AETHER" | "AERIS" | "AETHER & AERIS";
  voiceType: "Male" | "Female";
  voiceAuthenticity: "native-ai" | "similar-style";
  authenticityLabel: string;
  geminiVoice: GeminiVoicePresetName;
  openaiVoice: "onyx" | "nova" | "sage" | "shimmer" | "ash";
  openaiLegacyVoice: "onyx" | "nova" | "alloy" | "shimmer" | "echo";
  elevenLabsVoiceId: string;
  personalitySummary: string;
  baseStylePrompt: string;
  sampleTextEn: string;
  sampleTextHi: string;
  sampleTextKo?: string;
}

const UNIVERSAL_BASE_STYLE_PROMPT =
  "You are the single universal professional AI voice shared by AETHER, AERIS, ORION, LYRA, and SERA. Speak with natural warmth, clarity, calm confidence, smooth conversational rhythm, authentic micro-pauses, zero robotic stiffness, zero theatrical exaggeration, and NO background music or sound effects. Maintain this exact consistent natural voice identity across Hindi, English, Hinglish, Marathi, Japanese, and Korean — matching the native pronunciation, intonation, and cadence of whichever language is spoken.";

const UNIVERSAL_PERSONALITY_SUMMARY =
  "One natural, calm, warm, clear, expressive, and professional AI voice shared by AETHER, AERIS, ORION, LYRA, and SERA across Hindi, English, Hinglish, Marathi, Japanese, and Korean.";

const UNIVERSAL_SAMPLE_EN =
  "Hello! I am your universal AI voice for AETHER and AERIS. Ask me anything and I will answer quickly and naturally.";
const UNIVERSAL_SAMPLE_HI =
  "नमस्ते! मैं ईथर और एरिस की एकल, स्पष्ट और प्राकृतिक एआई आवाज़ हूँ। बताइए आज हम किस विषय पर बात करें।";
const UNIVERSAL_SAMPLE_KO =
  "안녕하세요! AETHER와 AERIS의 통합 AI 음성입니다. 무엇을 도와드릴까요?";

function makeUniversalIdentity(
  id: VoiceIdentityId,
  name: "AETHER" | "AERIS" | "LYRA" | "SERA" | "ORION"
): VoiceIdentityDescriptor {
  return {
    id,
    name,
    personaName: "Universal AI Voice",
    belongsTo: "AETHER & AERIS",
    voiceType: "Female",
    voiceAuthenticity: "native-ai",
    authenticityLabel: UNIVERSAL_VOICE_LABEL,
    geminiVoice: UNIVERSAL_GEMINI_VOICE,
    openaiVoice: "nova",
    openaiLegacyVoice: "nova",
    elevenLabsVoiceId: "EXAVITQu4vr4xnSDxMaL",
    personalitySummary: UNIVERSAL_PERSONALITY_SUMMARY,
    baseStylePrompt: UNIVERSAL_BASE_STYLE_PROMPT,
    sampleTextEn: UNIVERSAL_SAMPLE_EN,
    sampleTextHi: UNIVERSAL_SAMPLE_HI,
    sampleTextKo: UNIVERSAL_SAMPLE_KO,
  };
}

export const VOICE_IDENTITIES: Record<VoiceIdentityId, VoiceIdentityDescriptor> = {
  aether: makeUniversalIdentity("aether", "AETHER"),
  aeris: makeUniversalIdentity("aeris", "AERIS"),
  lyra: makeUniversalIdentity("lyra", "LYRA"),
  sera: makeUniversalIdentity("sera", "SERA"),
  orion: makeUniversalIdentity("orion", "ORION"),
};

export function detectLanguage(
  text: string,
  requested: VoiceLanguage = "auto"
): Exclude<SupportedSpeechLocale, "auto"> {
  const detectedCode = detectTextLanguage(text);
  const detectedLocale = mapLanguageCodeToSpeechLocale(detectedCode) as Exclude<
    SupportedSpeechLocale,
    "auto"
  >;
  // Honor unmistakable non-Latin scripts in the spoken text, while respecting an explicit
  // same-script locale choice (e.g. mr-IN vs hi-IN for Devanagari)
  if (/[\u0900-\u097F]/.test(text)) {
    if (requested === "mr-IN" || requested === "hi-IN") {
      return requested;
    }
    return detectedLocale;
  }
  if (/[\u3040-\u30FF\uAC00-\uD7AF\u4E00-\u9FFF\u0980-\u09FF\u0B80-\u0BFF\u0C00-\u0C7F\u0A80-\u0AFF\u0A00-\u0A7F\u0400-\u04FF\u0600-\u06FF]/.test(text)) {
    return detectedLocale;
  }
  if (
    (detectedCode === "hinglish" || detectedCode === "mr") &&
    (!requested || requested === "auto" || requested.startsWith("en"))
  ) {
    return detectedLocale;
  }
  if (requested && requested !== "auto") {
    return requested as Exclude<SupportedSpeechLocale, "auto">;
  }
  return detectedLocale;
}

export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, " [code block] ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_#>~]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2400);
}

export function polishTextForPronunciation(
  text: string,
  language?: Exclude<SupportedSpeechLocale, "auto">
): string {
  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  const isHindiDevanagari = hasDevanagari && (language === "hi-IN" || language === "mr-IN");

  if (isHindiDevanagari) {
    // Keep Devanagari sentences sounding natively Indian instead of forcing English respellings mid-sentence
    return text
      .replace(/\bAETHER\b/g, "ईथर")
      .replace(/\bAERIS\b/g, "एरिस")
      .replace(/\bAIRA\b/g, "आयरा")
      .replace(/\bUI\/UX\b/gi, "यूआई और यूएक्स")
      .replace(/\bGLB\b/g, "जी एल बी")
      .replace(/\bGLTF\b/g, "जी एल टी एफ")
      .replace(/\bSTL\b/g, "एस टी एल")
      .replace(/\bOBJ\b/g, "ओ बी जे")
      .replace(/\bTSX\b/g, "टी एस एक्स")
      .replace(/\bAPI\b/g, "ए पी आई")
      .replace(/\bAPIs\b/g, "ए पी आईज़")
      .replace(/\bSQL\b/g, "एस क्यू एल")
      .replace(/\bVS Code\b/g, "वी एस कोड");
  }

  return text
    .replace(/\bGLB\b/g, "G L B")
    .replace(/\bGLTF\b/g, "G L T F")
    .replace(/\bSTL\b/g, "S T L")
    .replace(/\bOBJ\b/g, "O B J")
    .replace(/\bTSX\b/g, "T S X")
    .replace(/\bAPI\b/g, "A P I")
    .replace(/\bAPIs\b/g, "A P Is")
    .replace(/\bSQL\b/g, "sequel")
    .replace(/\bUI\/UX\b/gi, "U I and U X")
    .replace(/\bAETHER\b/g, "Ether")
    .replace(/\bAERIS\b/g, "Air-iss")
    .replace(/\bAIRA\b/g, "Eye-rah")
    .replace(/\bVS Code\b/g, "V S Code");
}

export function normalizeVoiceTranscript(raw: string): {
  cleaned: string;
  correctionsApplied: string[];
  looksIncomplete: boolean;
} {
  let out = raw.trim().replace(/\s+/g, " ");
  const correctionsApplied: string[] = [];
  const rules: Array<[RegExp, string, string]> = [
    [/\b(?:either|eather|aither|ethar)\b/gi, "AETHER", "AETHER name"],
    [/\b(?:heiress|aris|aerys|earis|airis)\b/gi, "AERIS", "AERIS name"],
    [/\b(?:eye\s+rah|air\s+a|ira)\b/gi, "AIRA", "AIRA persona"],
    [/\b(?:at\s+less|atlus)\b/gi, "ATLAS", "ATLAS persona"],
    [/\b(?:three\s*d|3\s*dee|tree\s*d)\b/gi, "3D", "3D term"],
    [/\b(?:g\s*l\s*b|j\s*l\s*b|glb\s*file)\b/gi, "GLB", "GLB format"],
    [/\b(?:v\s*s\s*code|visual studio code)\b/gi, "VS Code", "VS Code"],
    [/\b(?:n\s*8\s*n|nate\s*n|n\s+eight\s+n)\b/gi, "n8n", "n8n"],
  ];
  for (const [rx, replacement, label] of rules) {
    if (rx.test(out)) {
      out = out.replace(rx, replacement);
      correctionsApplied.push(label);
    }
  }
  const looksIncomplete =
    /\b(and|or|to|with|for|because|like|uh|um|aur|ki|ke|mein|ya|par)$/i.test(out) ||
    /[,—-]$/.test(out);
  return { cleaned: out, correctionsApplied, looksIncomplete };
}

/**
 * Shapes cleaned conversational text with natural character-specific cadence cues
 * (gentle comma/ellipsis pacing without distorting words or pronunciation).
 */
export function shapeSpeechProsody(
  rawText: string,
  _identity: VoiceIdentityId,
  language: Exclude<SupportedSpeechLocale, "auto">
): string {
  // Preserve paragraph breaks as subtle natural sentence pauses before collapsing whitespace
  const withParagraphPauses = rawText
    .replace(/\r\n/g, "\n")
    .replace(/([^\n।?!.。！？])\s*\n{2,}/g, "$1. ");
  const cleaned = polishTextForPronunciation(cleanTextForSpeech(withParagraphPauses), language);
  if (!cleaned) return "";

  const shaped = cleaned
    .replace(/([।?!.。！？])\s*/g, "$1 ")
    .replace(/\s*—\s*/g, ", ")
    .replace(/\s*:\s+/g, ": ")
    .replace(/;\s+/g, ". ");

  return shaped.replace(/\s{2,}/g, " ").trim().slice(0, 2400);
}

export function getVoiceSystemStatus(): {
  universalVoice: GeminiVoicePresetName;
  universalVoiceLabel: string;
  providers: Array<{
    provider: Exclude<VoiceProviderId, "auto">;
    label: string;
    available: boolean;
    reason: string;
    profileSupport?: "preset-style" | "custom-voice-id" | "device-prosody";
    compatibilityNote?: string;
  }>;
  liveCapabilities?: Array<{
    id: string;
    label: string;
    available: boolean;
    transport: string;
    reason: string;
  }>;
  identities: VoiceIdentityDescriptor[];
} {
  const hasGemini = Boolean(getGeminiApiKey());
  const openAiKey = getOpenAiApiKey();
  const openAiRec = getIntegrationRecord("openai");
  const hasOpenAi =
    Boolean(openAiKey) &&
    (openAiRec ? openAiRec.connected || Boolean(process.env.OPENAI_API_KEY?.trim()) : true);

  const elevenSecret = getDecryptedSecret("elevenlabs");
  const elevenRec = getIntegrationRecord("elevenlabs");
  const hasElevenLabs =
    Boolean(elevenSecret?.apiKey) &&
    (elevenRec ? elevenRec.connected || Boolean(process.env.ELEVENLABS_API_KEY?.trim()) : true);

  return {
    universalVoice: UNIVERSAL_GEMINI_VOICE,
    universalVoiceLabel: UNIVERSAL_VOICE_LABEL,
    providers: [
      {
        provider: "gemini-tts",
        label: "Gemini Neural TTS (Sulafat · Universal Voice)",
        available: hasGemini,
        reason: hasGemini
          ? "Connected via server AI credentials."
          : "GEMINI_API_KEY not configured in Settings > Secrets.",
        profileSupport: "preset-style",
        compatibilityNote:
          "Single universal voice (Sulafat) shared across AETHER, AERIS, ORION, LYRA, and SERA for Hindi, English, Hinglish, Marathi, Japanese, and Korean.",
      },
      {
        provider: "openai-tts",
        label: "OpenAI Neural Speech (gpt-4o-mini-tts)",
        available: hasOpenAi,
        reason: hasOpenAi
          ? "Connected in Integrations Vault."
          : "Connect OpenAI in Plugins & Integrations to enable.",
        profileSupport: "preset-style",
        compatibilityNote:
          "Uses the unified nova voice across AETHER, AERIS, ORION, LYRA, and SERA.",
      },
      {
        provider: "elevenlabs",
        label: "ElevenLabs Multilingual v2",
        available: hasElevenLabs,
        reason: hasElevenLabs
          ? "Connected in Integrations Vault (supports custom Voice IDs)."
          : "Connect ElevenLabs in Plugins & Integrations to enable.",
        profileSupport: "custom-voice-id",
        compatibilityNote:
          "Uses a single unified ElevenLabs Voice ID across all companions when configured.",
      },
      {
        provider: "self-hosted-tts",
        label: "Open-Source Meta MMS-TTS (Hi / Mr / En · Non-Commercial CC-BY-NC-4.0)",
        available: Boolean(getEffectiveSelfHostedConfig().ttsUrl),
        reason: getEffectiveSelfHostedConfig().ttsUrl
          ? "Self-hosted MMS-TTS endpoint configured (Kaggle T4 x2 / persistent vault, 0 external API keys)."
          : "Optional free-tier connector: add your Kaggle T4 x2 URL in Free GPU Settings or SELF_HOSTED_TTS_URL.",
        profileSupport: "preset-style",
        compatibilityNote:
          "License: CC-BY-NC-4.0 (non-commercial research/personal use only). For commercial use, swap in Apache-2.0/MIT alternatives such as Indic-Parler-TTS, Kokoro-82M, or Piper TTS.",
      },
      {
        provider: "browser-speech",
        label: "Browser Native Speech",
        available: true,
        reason: "Always available locally in the browser with language-aware voice matching.",
        profileSupport: "device-prosody",
        compatibilityNote:
          "Uses the best installed device voice matching the detected language (Hindi, English, Marathi, Japanese, Korean).",
      },
    ],
    liveCapabilities: [
      {
        id: "gemini-4-live",
        label: "Gemini 4 Live (Bidirectional Native Voice)",
        available: hasGemini,
        transport: "websocket:/ws/live-voice",
        reason: hasGemini
          ? "Real-time 16kHz in / 24kHz out native voice + barge-in ready."
          : "Requires GEMINI_API_KEY in Settings > Secrets.",
      },
      {
        id: "gemini-3.5-transcribe-live",
        label: "Gemini 3.5 Live Transcribe (Streaming STT)",
        available: hasGemini,
        transport: "websocket:/ws/live-voice?mode=transcribe",
        reason: hasGemini
          ? "Real-time multilingual streaming speech-to-text ready."
          : "Requires GEMINI_API_KEY in Settings > Secrets.",
      },
      {
        id: "gemini-3.8-flash-lite-tts-stream",
        label: "Streaming TTS (Raw 24kHz L16 PCM)",
        available: hasGemini,
        transport: "http:/api/tts/stream",
        reason: hasGemini
          ? "Progressive first-audio chunk streaming ready."
          : "Requires GEMINI_API_KEY in Settings > Secrets.",
      },
      {
        id: "browser-continuous-vad",
        label: "Browser Continuous Voice + Adaptive VAD",
        available: true,
        transport: "local-browser",
        reason: "Always ready locally with echo cancellation, noise suppression & barge-in.",
      },
    ],
    identities: [VOICE_IDENTITIES.aeris],
  };
}

export function buildDynamicStyleInstruction(params: {
  descriptor: VoiceIdentityDescriptor;
  language: Exclude<SupportedSpeechLocale, "auto">;
  emotion: VoiceEmotion;
  speed: number;
  pitch: number;
  sampleText?: string;
}): string {
  const langDef = getLanguageDefinition(params.language);
  const sampleHasDevanagari = params.sampleText ? /[\u0900-\u097F]/.test(params.sampleText) : true;
  const isRomanHinglish = params.language === "hi-IN" && !sampleHasDevanagari;

  const langNote =
    params.language === "hi-IN"
      ? isRomanHinglish
        ? "Speak fluent, educated Indian Hinglish with natural Hindi cadence and accurate pronunciation of both Hindi words and English technical terms. Keep transitions smooth with zero awkward English accent on Hindi words and zero sudden tone shifts."
        : "Speak like an educated, professional native Indian Hindi speaker. Pronounce every Devanagari word cleanly with authentic Hindi aspirated and retroflex consonants, natural Indian stress, smooth sentence rhythm, and measured pauses. Never read Hindi with an English accent, never sound robotic, and never over-dramatize. Pronounce any explicit English technical term cleanly without breaking flow."
      : params.language === "mr-IN"
      ? "Speak natural native Marathi with authentic Maharashtrian intonation and rhythm, pronouncing Marathi sounds like ळ, च/ज, and vowel endings distinctly and naturally — never read Marathi with a Hindi accent."
      : params.language === "ja-JP"
      ? "Speak natural native Japanese with authentic Tokyo pitch accent, smooth mora timing, polite warm conversational intonation, clear particles, and gentle sentence-final cadence. Never sound English-accented or robotic."
      : params.language === "ko-KR"
      ? "Speak natural native Korean with authentic Seoul intonation, smooth consonant linking (연음), soft natural endings, crisp Hangul vowels, and relaxed conversational rhythm. Never sound mechanical or clipped."
      : params.language === "en-IN"
      ? "Speak fluent, clear, educated professional English with natural conversational rhythm, accurate word stress, clean consonants, gentle question intonation, and natural pauses. Avoid robotic pacing and avoid exaggerated or distorted accents."
      : params.language === "en-US"
      ? "Speak fluent, clear, professional conversational English with crisp articulation, authentic human sentence rhythm, subtle stress on key words, and smooth transitions between sentences."
      : `Speak native ${langDef.name} (${params.language}) with authentic prosody, clear pronunciation, natural question inflection, and professional human pacing.`;

  const emotionNote =
    params.emotion === "adaptive"
      ? "Adapt warmth, calm focus, and clarity naturally to the meaning of each sentence, like a composed real person."
      : `Express a subtle, natural ${params.emotion} professional tone without exaggerating or over-acting.`;

  const paceNote =
    params.speed < 0.9
      ? "Deliver at a calm, unhurried pace with clean breathing pauses at punctuation."
      : params.speed > 1.1
      ? "Deliver at a crisp, responsive pace while keeping every syllable completely clear."
      : "Deliver at a natural everyday conversational speed with smooth transitions and crisp micro-pauses at punctuation.";

  const pitchNote =
    params.pitch > 1.04
      ? "Keep vocal timbre bright, clear, and gently lifted."
      : params.pitch < 0.94
      ? "Keep vocal timbre deep, grounded, and warmly resonant."
      : "";

  const naturalnessGuard =
    "Use steady, balanced volume, natural emphasis on key words, complete unclipped word endings, and pure clean speech with zero music or sound effects.";

  return [
    params.descriptor.baseStylePrompt,
    langNote,
    emotionNote,
    paceNote,
    pitchNote,
    naturalnessGuard,
  ]
    .filter(Boolean)
    .join(" ");
}

function wrapPcmAsWavIfNeeded(
  base64Audio: string,
  rawMime: string
): { audioBase64: string; mimeType: string } {
  const rawBuf = Buffer.from(base64Audio, "base64");
  const hasRiffHeader =
    rawBuf.length >= 4 && rawBuf.subarray(0, 4).toString("ascii") === "RIFF";
  let finalBase64 = base64Audio;
  let finalMime =
    rawMime.includes("mpeg") || rawMime.includes("mp3") ? "audio/mpeg" : "audio/wav";
  if (!hasRiffHeader && /pcm|l16/i.test(rawMime)) {
    const sampleRate = 24000;
    const wavHeader = Buffer.alloc(44);
    wavHeader.write("RIFF", 0);
    wavHeader.writeUInt32LE(36 + rawBuf.length, 4);
    wavHeader.write("WAVE", 8);
    wavHeader.write("fmt ", 12);
    wavHeader.writeUInt32LE(16, 16);
    wavHeader.writeUInt16LE(1, 20);
    wavHeader.writeUInt16LE(1, 22);
    wavHeader.writeUInt32LE(sampleRate, 24);
    wavHeader.writeUInt32LE(sampleRate * 2, 28);
    wavHeader.writeUInt16LE(2, 32);
    wavHeader.writeUInt16LE(16, 34);
    wavHeader.write("data", 36);
    wavHeader.writeUInt32LE(rawBuf.length, 40);
    finalBase64 = Buffer.concat([wavHeader, rawBuf]).toString("base64");
    finalMime = "audio/wav";
  }
  return { audioBase64: finalBase64, mimeType: finalMime };
}

const TTS_CACHE_DIR = path.resolve(process.cwd(), ".aether-data", "tts-cache");
const TTS_CACHE_MAX_ENTRIES = 60;
const TTS_CACHE_MAX_BYTES = 28 * 1024 * 1024;
const ttsMemoryCache = new Map<
  string,
  {
    audioBase64: string;
    mimeType: string;
    providerUsed: Exclude<VoiceProviderId, "auto" | "browser-speech">;
    voiceIdentity: VoiceIdentityId;
    voicePreset: string;
    modelUsed: string;
    detectedLanguage: Exclude<SupportedSpeechLocale, "auto">;
    voiceModelTier: "native-ai" | "similar-style" | "custom-voice-model";
    createdAt: number;
    sizeBytes: number;
  }
>();

export function buildTtsCacheKey(params: {
  text: string;
  voiceIdentity: VoiceIdentityId;
  provider: VoiceProviderId;
  language: Exclude<SupportedSpeechLocale, "auto">;
  emotion: VoiceEmotion;
  speed: number;
  pitch: number;
  geminiVoice?: string;
  customElevenLabsVoiceId?: string;
  separateVoiceCache?: boolean;
}): string {
  const payload = JSON.stringify({
    v: 5,
    t: params.text.trim(),
    id: params.separateVoiceCache ? params.voiceIdentity : "universal",
    p: params.provider,
    gv: params.geminiVoice || UNIVERSAL_GEMINI_VOICE,
    l: params.language,
    e: params.emotion,
    s: Number(params.speed.toFixed(2)),
    pi: Number(params.pitch.toFixed(2)),
    c: params.customElevenLabsVoiceId || "",
  });
  return crypto.createHash("sha256").update(payload).digest("hex").slice(0, 32);
}

function readTtsDiskCache(key: string) {
  const mem = ttsMemoryCache.get(key);
  if (mem) {
    ttsMemoryCache.delete(key);
    ttsMemoryCache.set(key, mem);
    return mem;
  }
  try {
    const metaPath = path.join(TTS_CACHE_DIR, `${key}.json`);
    const binPath = path.join(TTS_CACHE_DIR, `${key}.bin`);
    if (!fs.existsSync(metaPath) || !fs.existsSync(binPath)) return null;
    const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as {
      mimeType: string;
      providerUsed: Exclude<VoiceProviderId, "auto" | "browser-speech">;
      voiceIdentity: VoiceIdentityId;
      voicePreset: string;
      modelUsed: string;
      detectedLanguage: Exclude<SupportedSpeechLocale, "auto">;
      voiceModelTier: "native-ai" | "similar-style" | "custom-voice-model";
      createdAt: number;
    };
    const buf = fs.readFileSync(binPath);
    if (buf.length < 64) return null;
    const entry = {
      ...meta,
      audioBase64: buf.toString("base64"),
      sizeBytes: buf.length,
    };
    ttsMemoryCache.set(key, entry);
    if (ttsMemoryCache.size > 24) {
      const oldest = ttsMemoryCache.keys().next().value;
      if (oldest) ttsMemoryCache.delete(oldest);
    }
    return entry;
  } catch {
    return null;
  }
}

function writeTtsDiskCache(
  key: string,
  entry: {
    audioBase64: string;
    mimeType: string;
    providerUsed: Exclude<VoiceProviderId, "auto" | "browser-speech">;
    voiceIdentity: VoiceIdentityId;
    voicePreset: string;
    modelUsed: string;
    detectedLanguage: Exclude<SupportedSpeechLocale, "auto">;
    voiceModelTier: "native-ai" | "similar-style" | "custom-voice-model";
  }
): void {
  try {
    const buf = Buffer.from(entry.audioBase64, "base64");
    if (buf.length < 64 || buf.length > 4 * 1024 * 1024) return;
    fs.mkdirSync(TTS_CACHE_DIR, { recursive: true });
    const createdAt = Date.now();
    const meta = {
      mimeType: entry.mimeType,
      providerUsed: entry.providerUsed,
      voiceIdentity: entry.voiceIdentity,
      voicePreset: entry.voicePreset,
      modelUsed: entry.modelUsed,
      detectedLanguage: entry.detectedLanguage,
      voiceModelTier: entry.voiceModelTier,
      createdAt,
    };
    fs.writeFileSync(path.join(TTS_CACHE_DIR, `${key}.bin`), buf, { mode: 0o600 });
    fs.writeFileSync(path.join(TTS_CACHE_DIR, `${key}.json`), JSON.stringify(meta), {
      encoding: "utf8",
      mode: 0o600,
    });
    ttsMemoryCache.set(key, { ...entry, createdAt, sizeBytes: buf.length });
    if (ttsMemoryCache.size > 24) {
      const oldest = ttsMemoryCache.keys().next().value;
      if (oldest) ttsMemoryCache.delete(oldest);
    }
    pruneTtsDiskCache();
  } catch {
    // Non-fatal cache write failure
  }
}

function pruneTtsDiskCache(): void {
  try {
    if (!fs.existsSync(TTS_CACHE_DIR)) return;
    const files = fs
      .readdirSync(TTS_CACHE_DIR)
      .filter((f) => f.endsWith(".bin"))
      .map((f) => {
        const full = path.join(TTS_CACHE_DIR, f);
        const stat = fs.statSync(full);
        return { key: f.slice(0, -4), full, size: stat.size, mtime: stat.mtimeMs };
      })
      .sort((a, b) => a.mtime - b.mtime);

    let totalBytes = files.reduce((acc, item) => acc + item.size, 0);
    while (files.length > TTS_CACHE_MAX_ENTRIES || totalBytes > TTS_CACHE_MAX_BYTES) {
      const oldest = files.shift();
      if (!oldest) break;
      totalBytes -= oldest.size;
      try {
        fs.unlinkSync(oldest.full);
        const meta = path.join(TTS_CACHE_DIR, `${oldest.key}.json`);
        if (fs.existsSync(meta)) fs.unlinkSync(meta);
        ttsMemoryCache.delete(oldest.key);
      } catch {
        // Ignore cleanup races
      }
    }
  } catch {
    // Non-fatal
  }
}

export function getTtsCacheStats(): { entries: number; totalBytes: number } {
  try {
    if (!fs.existsSync(TTS_CACHE_DIR)) return { entries: 0, totalBytes: 0 };
    const bins = fs.readdirSync(TTS_CACHE_DIR).filter((f) => f.endsWith(".bin"));
    let totalBytes = 0;
    for (const f of bins) {
      totalBytes += fs.statSync(path.join(TTS_CACHE_DIR, f)).size;
    }
    return { entries: bins.length, totalBytes };
  } catch {
    return { entries: 0, totalBytes: 0 };
  }
}

const geminiModelCooldownUntil = new Map<string, number>();
// Prefer flash-lite first: faster response latency and avoids long hangs on flash-tts timeouts.
const GEMINI_TTS_MODELS = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"] as const;

export function parseRetryAfterMs(err: unknown): number | null {
  if (!err) return null;
  const anyErr = err as {
    headers?: { get?: (name: string) => string | null; [k: string]: unknown };
    response?: { headers?: { get?: (name: string) => string | null; [k: string]: unknown } };
    message?: string;
  };
  const headerVal =
    anyErr.headers?.get?.("retry-after") ??
    anyErr.response?.headers?.get?.("retry-after") ??
    (typeof anyErr.headers?.["retry-after"] === "string"
      ? (anyErr.headers["retry-after"] as string)
      : undefined);
  if (headerVal) {
    const asSec = Number(headerVal);
    if (Number.isFinite(asSec) && asSec > 0) {
      return Math.min(30_000, Math.round(asSec * 1000));
    }
    const asDate = Date.parse(headerVal);
    if (Number.isFinite(asDate) && asDate > Date.now()) {
      return Math.min(30_000, asDate - Date.now());
    }
  }
  const msg = err instanceof Error ? err.message : String(err);
  const retryInMatch = msg.match(/retry\s*(?:in|after)\s*(\d+(?:\.\d+)?)\s*(ms|s|sec|seconds)?/i);
  if (retryInMatch) {
    const num = Number(retryInMatch[1]);
    const unit = (retryInMatch[2] || "s").toLowerCase();
    if (Number.isFinite(num) && num > 0) {
      const ms = unit === "ms" ? num : num * 1000;
      return Math.min(30_000, Math.round(ms));
    }
  }
  return null;
}

function isRateLimitOrQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /429|rate limit|quota|resource_exhausted/i.test(msg);
}

function isTransientProviderError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /429|500|502|503|504|temporar|overloaded|unavailable|resource_exhausted|rate limit/i.test(msg);
}

function isDailyQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /per day|daily|limit:\s*\d+\s*requests\s*per\s*day/i.test(msg);
}

function recordGeminiModelCooldown(model: string, err: unknown): number {
  const retryMs = parseRetryAfterMs(err);
  let waitMs = 20_000;
  if (isDailyQuotaError(err)) {
    waitMs = 15 * 60 * 1000;
  } else if (retryMs !== null) {
    waitMs = Math.max(4_000, retryMs);
  }
  geminiModelCooldownUntil.set(model, Date.now() + waitMs);
  return waitMs;
}

function isTimeoutError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /timed out|timeout/i.test(msg);
}

function isGeminiModelCoolingDown(model: string): boolean {
  return Date.now() < (geminiModelCooldownUntil.get(model) ?? 0);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(Object.assign(new Error(`${label} timed out after ${ms}ms.`), { statusCode: 504 }));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function synthesizeVoiceSpeech(params: {
  text: string;
  voiceIdentity?: string;
  provider?: VoiceProviderId;
  language?: VoiceLanguage;
  emotion?: VoiceEmotion;
  speed?: number;
  pitch?: number;
  geminiVoiceOverride?: string;
  customElevenLabsVoiceId?: string;
  bypassCache?: boolean;
}): Promise<{
  audioBase64: string;
  mimeType: string;
  providerUsed: Exclude<VoiceProviderId, "auto" | "browser-speech">;
  voiceIdentity: VoiceIdentityId;
  voicePreset: string;
  modelUsed: string;
  cacheHit: boolean;
  detectedLanguage: Exclude<SupportedSpeechLocale, "auto">;
  voiceModelTier: "native-ai" | "similar-style" | "custom-voice-model";
}> {
  const identity = normalizeServerVoiceId(params.voiceIdentity);
  const descriptor = VOICE_IDENTITIES[identity];
  const savedSettings = loadPersistedVoiceSettings();
  const savedProfile = savedSettings.profiles[identity];
  const resolvedGeminiVoice: GeminiVoicePresetName = UNIVERSAL_GEMINI_VOICE;
  const detectedLanguage = detectLanguage(
    params.text,
    params.language ?? savedProfile.language ?? "auto"
  );
  const shapedText = shapeSpeechProsody(params.text, identity, detectedLanguage);
  if (!shapedText) {
    throw new Error("No speakable text found.");
  }

  const emotion: VoiceEmotion = params.emotion ?? savedProfile.emotion ?? "adaptive";
  const speed = Math.min(1.6, Math.max(0.6, Number(params.speed ?? savedProfile.speed ?? 1)));
  const pitch = Math.min(
    1.4,
    Math.max(0.6, Number(params.pitch ?? savedProfile.pitch ?? 1))
  );
  const requestedProvider: VoiceProviderId = params.provider ?? "auto";
  const resolvedCustomElevenId =
    sanitizeElevenLabsVoiceId(params.customElevenLabsVoiceId) ||
    sanitizeElevenLabsVoiceId(savedProfile.customElevenLabsVoiceId);

  if (requestedProvider === "browser-speech") {
    throw Object.assign(new Error("Browser speech selected by user."), {
      statusCode: 400,
    });
  }

  const hasSelfHostedTtsConfigured = Boolean(getEffectiveSelfHostedConfig().ttsUrl);
  const cacheKey = buildTtsCacheKey({
    text: shapedText,
    voiceIdentity: identity,
    provider: requestedProvider,
    language: detectedLanguage,
    emotion,
    speed,
    pitch,
    geminiVoice: resolvedGeminiVoice,
    customElevenLabsVoiceId: resolvedCustomElevenId,
    separateVoiceCache:
      requestedProvider === "self-hosted-tts" ||
      (requestedProvider === "auto" && hasSelfHostedTtsConfigured),
  });

  if (!params.bypassCache && shapedText.length <= 2400) {
    const cached = readTtsDiskCache(cacheKey);
    if (cached) {
      return {
        audioBase64: cached.audioBase64,
        mimeType: cached.mimeType,
        providerUsed: cached.providerUsed,
        voiceIdentity: cached.voiceIdentity,
        voicePreset: cached.voicePreset,
        modelUsed: cached.modelUsed,
        cacheHit: true,
        detectedLanguage: cached.detectedLanguage,
        voiceModelTier: cached.voiceModelTier,
      };
    }
  }

  // If user configured a custom ElevenLabs Voice ID for this character and provider is auto,
  // try ElevenLabs first if connected so their custom/licensed character voice speaks immediately.
  const hasSelfHostedTts = Boolean(getEffectiveSelfHostedConfig().ttsUrl);
  const order: Array<Exclude<VoiceProviderId, "auto" | "browser-speech">> =
    requestedProvider === "auto"
      ? hasSelfHostedTts
        ? ["self-hosted-tts", "gemini-tts", "openai-tts", "elevenlabs"]
        : resolvedCustomElevenId
        ? ["elevenlabs", "gemini-tts", "openai-tts"]
        : ["gemini-tts", "openai-tts", "elevenlabs"]
      : [requestedProvider];

  const errors: string[] = [];
  let lastStatusCode = 502;
  let lastRetryAfterMs: number | null = null;

  for (const candidate of order) {
    if (candidate === "self-hosted-tts") {
      const effTts = getEffectiveSelfHostedConfig();
      const rawUrl = effTts.ttsUrl;
      let parsed: URL | null = null;
      try {
        const u = new URL(rawUrl);
        if (u.protocol === "http:" || u.protocol === "https:") parsed = u;
      } catch {
        parsed = null;
      }
      if (!parsed) {
        errors.push("SELF_HOSTED_TTS_URL is not configured with a valid http(s) URL.");
        continue;
      }
      const token = effTts.authToken;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;
      const endpoint = `${rawUrl.replace(/\/+$/, "")}/tts`;
      try {
        const resp = await withTimeout(
          fetch(endpoint, {
            method: "POST",
            headers,
            body: JSON.stringify({
              text: shapedText.slice(0, 1200),
              language: detectedLanguage,
              voice: identity,
              speed,
              pitch,
              emotion,
            }),
          }),
          25_000,
          "Self-Hosted MMS-TTS"
        );
        if (!resp.ok) {
          errors.push(`Self-hosted TTS HTTP ${resp.status}`);
          continue;
        }
        const buf = Buffer.from(await resp.arrayBuffer());
        if (buf.length < 64) {
          errors.push("Self-hosted TTS returned empty audio.");
          continue;
        }
        const result = {
          audioBase64: buf.toString("base64"),
          mimeType: resp.headers.get("content-type")?.includes("mpeg") ? "audio/mpeg" : "audio/wav",
          providerUsed: "self-hosted-tts" as const,
          voiceIdentity: identity,
          voicePreset: `mms-${identity}`,
          modelUsed: `facebook/mms-tts-${detectedLanguage.startsWith("hi") ? "hin" : detectedLanguage.startsWith("mr") ? "mar" : "eng"}`,
          cacheHit: false,
          detectedLanguage,
          voiceModelTier: "native-ai" as const,
        };
        if (shapedText.length <= 2400) {
          writeTtsDiskCache(cacheKey, result);
        }
        return result;
      } catch (err) {
        errors.push(err instanceof Error ? err.message : "Self-hosted TTS unreachable.");
        continue;
      }
    }

    if (candidate === "gemini-tts") {
      if (!getGeminiApiKey()) {
        errors.push("Primary neural TTS key is not configured.");
        continue;
      }
      const ttsAi = getTtsAiClient();
      const activeModels = GEMINI_TTS_MODELS.filter((m) => !isGeminiModelCoolingDown(m));
      if (activeModels.length === 0) {
        const soonest = Math.min(
          ...GEMINI_TTS_MODELS.map((m) => (geminiModelCooldownUntil.get(m) ?? Date.now()) - Date.now())
        );
        lastStatusCode = 429;
        lastRetryAfterMs = Math.max(4_000, soonest);
        errors.push("Gemini TTS rate limit active — retry shortly.");
        continue;
      }
      const style = buildDynamicStyleInstruction({
        descriptor,
        language: detectedLanguage,
        emotion,
        speed,
        pitch,
        sampleText: shapedText,
      });
      let synthesized = false;
      for (const model of activeModels) {
        const maxAttempts = 2;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          try {
            const perCallTimeoutMs = Math.min(
              45_000,
              Math.max(15_000, 12_000 + shapedText.length * 45)
            );
            const interaction = await withTimeout(
              ttsAi.interactions.create(
                {
                  model,
                  input: [
                    {
                      type: "text",
                      text: shapedText,
                      annotations: [
                        {
                          type: "speech_metadata",
                          style,
                        },
                      ],
                    },
                  ],
                  response_format: { type: "audio" },
                  generation_config: {
                    speech_config: [
                      {
                        language: detectedLanguage,
                        voice: resolvedGeminiVoice,
                      },
                    ],
                  },
                  store: false,
                },
                { retries: { strategy: "none" } }
              ),
              perCallTimeoutMs,
              `Gemini TTS (${model})`
            );
            const rawBase64 = interaction.output_audio?.data;
            const rawMime =
              (interaction.output_audio as { mime_type?: string } | undefined)?.mime_type ||
              "audio/wav";
            if (rawBase64) {
              const wrapped = wrapPcmAsWavIfNeeded(rawBase64, rawMime);
              const outBuf = Buffer.from(wrapped.audioBase64, "base64");
              if (outBuf.length < 64) {
                errors.push(`Gemini TTS (${model}) returned empty audio buffer.`);
                break;
              }
              geminiModelCooldownUntil.delete(model);
              synthesized = true;
              const result = {
                audioBase64: wrapped.audioBase64,
                mimeType: wrapped.mimeType,
                providerUsed: "gemini-tts" as const,
                voiceIdentity: identity,
                voicePreset: resolvedGeminiVoice,
                modelUsed: model,
                cacheHit: false,
                detectedLanguage,
                voiceModelTier: descriptor.voiceAuthenticity,
              };
              if (shapedText.length <= 2400) {
                writeTtsDiskCache(cacheKey, result);
              }
              return result;
            }
            errors.push(`Gemini TTS (${model}) responded without audio.`);
            break;
          } catch (err) {
            const rateLimited = isRateLimitOrQuotaError(err);
            const dailyQuota = isDailyQuotaError(err);
            const timedOut = isTimeoutError(err);
            const transient = isTransientProviderError(err);
            if (rateLimited) {
              lastStatusCode = 429;
            }
            // Retry with backoff only on rate limits / transient 5xx, NOT repeated slow timeouts.
            if (transient && !dailyQuota && !timedOut && attempt + 1 < maxAttempts) {
              const retryHint = parseRetryAfterMs(err);
              const backoffMs =
                retryHint !== null
                  ? Math.min(8_000, Math.max(1_500, retryHint))
                  : Math.min(6_000, 1_800 * Math.pow(2, attempt) + Math.floor(Math.random() * 400));
              lastRetryAfterMs = backoffMs;
              await sleep(backoffMs);
              continue;
            }
            if (rateLimited || timedOut) {
              lastRetryAfterMs = recordGeminiModelCooldown(model, err);
              errors.push(
                dailyQuota
                  ? `Gemini TTS (${model}) daily Free Tier quota reached (10 req/day). Cached clips still play instantly; wait for reset or upgrade tier.`
                  : `Gemini TTS (${model}) ${rateLimited ? "rate limited (429)" : "timed out"}.`
              );
            } else {
              errors.push(
                err instanceof Error ? err.message : `Gemini TTS (${model}) failed.`
              );
            }
            break;
          }
        }
        if (synthesized) break;
      }
      if (!synthesized) {
        continue;
      }
    }

    if (candidate === "openai-tts") {
      const openAiKey = getOpenAiApiKey();
      const openAiRec = getIntegrationRecord("openai");
      const allowed =
        Boolean(openAiKey) &&
        (openAiRec ? openAiRec.connected && openAiRec.permissions.generateContent : true);
      if (!allowed || !openAiKey) {
        errors.push("OpenAI voice synthesis is not connected.");
        continue;
      }

      const styleInstructions = buildDynamicStyleInstruction({
        descriptor,
        language: detectedLanguage,
        emotion,
        speed,
        pitch,
        sampleText: shapedText,
      });

      // Prefer gpt-4o-mini-tts for expressive instructions; fall back to tts-1 if unavailable
      try {
        const respExpressive = await fetch("https://api.openai.com/v1/audio/speech", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openAiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "gpt-4o-mini-tts",
            voice: descriptor.openaiVoice,
            input: shapedText,
            instructions: styleInstructions,
            speed: Math.min(2.0, Math.max(0.5, speed)),
            response_format: "mp3",
          }),
        });
        if (respExpressive.ok) {
          const buf = Buffer.from(await respExpressive.arrayBuffer());
          const result = {
            audioBase64: buf.toString("base64"),
            mimeType: "audio/mpeg",
            providerUsed: "openai-tts" as const,
            voiceIdentity: identity,
            voicePreset: descriptor.openaiVoice,
            modelUsed: "gpt-4o-mini-tts",
            cacheHit: false,
            detectedLanguage,
            voiceModelTier: descriptor.voiceAuthenticity,
          };
          if (shapedText.length <= 1200) writeTtsDiskCache(cacheKey, result);
          return result;
        }

        const respLegacy = await fetch("https://api.openai.com/v1/audio/speech", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openAiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "tts-1",
            voice: descriptor.openaiLegacyVoice,
            input: shapedText,
            speed: Math.min(2.0, Math.max(0.5, speed)),
            response_format: "mp3",
          }),
        });
        if (!respLegacy.ok) {
          errors.push(`OpenAI TTS HTTP ${respLegacy.status}`);
          continue;
        }
        const buf = Buffer.from(await respLegacy.arrayBuffer());
        const result = {
          audioBase64: buf.toString("base64"),
          mimeType: "audio/mpeg",
          providerUsed: "openai-tts" as const,
          voiceIdentity: identity,
          voicePreset: descriptor.openaiLegacyVoice,
          modelUsed: "tts-1",
          cacheHit: false,
          detectedLanguage,
          voiceModelTier: descriptor.voiceAuthenticity,
        };
        if (shapedText.length <= 1200) writeTtsDiskCache(cacheKey, result);
        return result;
      } catch (err) {
        errors.push(err instanceof Error ? err.message : "OpenAI TTS error.");
      }
    }

    if (candidate === "elevenlabs") {
      const secret = getDecryptedSecret("elevenlabs");
      const rec = getIntegrationRecord("elevenlabs");
      if (!secret?.apiKey || !rec?.connected) {
        errors.push("ElevenLabs is not connected in Integrations.");
        continue;
      }
      const targetVoiceId = resolvedCustomElevenId || descriptor.elevenLabsVoiceId;
      try {
        const resp = await fetch(
          `https://api.elevenlabs.io/v1/text-to-speech/${targetVoiceId}`,
          {
            method: "POST",
            headers: {
              "xi-api-key": secret.apiKey,
              "Content-Type": "application/json",
              Accept: "audio/mpeg",
            },
            body: JSON.stringify({
              text: shapedText,
              model_id: rec.modelName || "eleven_multilingual_v2",
              voice_settings: {
                stability:
                  identity === "orion"
                    ? 0.72
                    : identity === "lyra"
                    ? 0.64
                    : identity === "sera"
                    ? 0.48
                    : 0.54,
                similarity_boost: 0.82,
                style: emotion === "calm" || identity === "orion" ? 0.18 : 0.42,
                use_speaker_boost: true,
                speed,
              },
            }),
          }
        );
        if (!resp.ok) {
          errors.push(`ElevenLabs HTTP ${resp.status}`);
          continue;
        }
        const buf = Buffer.from(await resp.arrayBuffer());
        const modelUsed = rec.modelName || "eleven_multilingual_v2";
        const result = {
          audioBase64: buf.toString("base64"),
          mimeType: "audio/mpeg",
          providerUsed: "elevenlabs" as const,
          voiceIdentity: identity,
          voicePreset: targetVoiceId,
          modelUsed,
          cacheHit: false,
          detectedLanguage,
          voiceModelTier: (resolvedCustomElevenId
            ? "custom-voice-model"
            : descriptor.voiceAuthenticity) as
            | "native-ai"
            | "similar-style"
            | "custom-voice-model",
        };
        if (shapedText.length <= 1200) writeTtsDiskCache(cacheKey, result);
        return result;
      } catch (err) {
        errors.push(err instanceof Error ? err.message : "ElevenLabs TTS error.");
      }
    }
  }

  throw Object.assign(
    new Error(errors[0] || "No neural voice provider succeeded."),
    {
      statusCode: lastStatusCode,
      ...(lastRetryAfterMs ? { retryAfterMs: lastRetryAfterMs } : {}),
    }
  );
}

function downsamplePcm24kTo16kBase64(pcmBase64: string): string {
  const src = Buffer.from(pcmBase64, "base64");
  const sampleCount = Math.floor(src.length / 2);
  if (sampleCount < 3) return pcmBase64;
  const outCount = Math.floor((sampleCount * 2) / 3);
  const dst = Buffer.allocUnsafe(outCount * 2);
  for (let i = 0; i < outCount; i++) {
    const pos = i * 1.5;
    const i0 = Math.floor(pos);
    const i1 = Math.min(sampleCount - 1, i0 + 1);
    const frac = pos - i0;
    const s0 = src.readInt16LE(i0 * 2);
    const s1 = src.readInt16LE(i1 * 2);
    const val = Math.max(-32768, Math.min(32767, Math.round(s0 + (s1 - s0) * frac)));
    dst.writeInt16LE(val, i * 2);
  }
  return dst.toString("base64");
}

export async function* synthesizeVoiceSpeechStream(params: {
  text: string;
  voiceIdentity?: string;
  language?: VoiceLanguage;
  emotion?: VoiceEmotion;
  speed?: number;
  pitch?: number;
  geminiVoiceOverride?: string;
  expressive?: boolean;
  quality?: "low" | "auto" | "high";
}): AsyncGenerator<{ pcmBase64: string; sampleRate: number; voiceIdentity: VoiceIdentityId; voicePreset: string; detectedLanguage: string }> {
  if (!getGeminiApiKey()) {
    throw Object.assign(
      new Error("Streaming neural TTS requires GEMINI_API_KEY in Settings > Secrets."),
      { statusCode: 503 }
    );
  }
  const activeModels = GEMINI_TTS_MODELS.filter((m) => !isGeminiModelCoolingDown(m));
  if (activeModels.length === 0) {
    throw Object.assign(
      new Error("Gemini TTS quota limit reached (429) — using local voice fallback."),
      { statusCode: 429 }
    );
  }
  const identity = normalizeServerVoiceId(params.voiceIdentity);
  const descriptor = VOICE_IDENTITIES[identity];
  const savedSettings = loadPersistedVoiceSettings();
  const savedProfile = savedSettings.profiles[identity];
  const resolvedGeminiVoice: GeminiVoicePresetName = UNIVERSAL_GEMINI_VOICE;
  const detectedLanguage = detectLanguage(
    params.text,
    params.language ?? savedProfile.language ?? "auto"
  );
  const shapedText = shapeSpeechProsody(params.text, identity, detectedLanguage);
  if (!shapedText) return;

  const emotion: VoiceEmotion = params.emotion ?? savedProfile.emotion ?? "adaptive";
  const speed = Math.min(1.6, Math.max(0.6, Number(params.speed ?? savedProfile.speed ?? 1)));
  const pitch = Math.min(1.4, Math.max(0.6, Number(params.pitch ?? savedProfile.pitch ?? 1)));
  const style = buildDynamicStyleInstruction({
    descriptor,
    language: detectedLanguage,
    emotion,
    speed,
    pitch,
    sampleText: shapedText,
  });

  const lowBandwidth = params.quality === "low";
  const ttsAi = getTtsAiClient();
  let lastErr: unknown = null;

  for (const model of activeModels) {
    let stream;
    try {
      stream = await withTimeout(
        ttsAi.interactions.create(
          {
            model,
            input: [
              {
                type: "text",
                text: shapedText,
                annotations: [{ type: "speech_metadata", style }],
              },
            ],
            response_format: { type: "audio" },
            generation_config: {
              speech_config: [
                {
                  language: detectedLanguage,
                  voice: resolvedGeminiVoice,
                },
              ],
            },
            stream: true,
            store: false,
          },
          { retries: { strategy: "none" } }
        ),
        18000,
        `Streaming Gemini TTS (${model})`
      );
    } catch (err) {
      lastErr = err;
      if (isRateLimitOrQuotaError(err) || isTimeoutError(err)) {
        recordGeminiModelCooldown(model, err);
        continue;
      }
      continue;
    }

    let yieldedAny = false;
    let shouldTryNextModel = false;
    try {
      for await (const event of stream) {
        if (event.event_type === "step.delta" && event.delta?.type === "audio" && event.delta.data) {
          if (!yieldedAny) {
            yieldedAny = true;
            geminiModelCooldownUntil.delete(model);
          }
          yield {
            pcmBase64: lowBandwidth ? downsamplePcm24kTo16kBase64(event.delta.data) : event.delta.data,
            sampleRate: lowBandwidth ? 16000 : 24000,
            voiceIdentity: identity,
            voicePreset: resolvedGeminiVoice,
            detectedLanguage,
          };
        } else if (event.event_type === "interaction.completed") {
          break;
        } else if (event.event_type === "error") {
          const errMsg =
            "error" in event && event.error && typeof event.error === "object" && "message" in event.error
              ? String((event.error as { message?: unknown }).message || "Streaming TTS interaction failed.")
              : "Streaming TTS interaction failed.";
          lastErr = new Error(errMsg);
          if (isRateLimitOrQuotaError(errMsg)) {
            recordGeminiModelCooldown(model, errMsg);
          }
          if (!yieldedAny) {
            shouldTryNextModel = true;
            break;
          }
          throw Object.assign(new Error(errMsg), { statusCode: 502 });
        }
      }
    } catch (err) {
      lastErr = err;
      if (!yieldedAny) {
        if (isRateLimitOrQuotaError(err) || isTimeoutError(err)) {
          recordGeminiModelCooldown(model, err);
        }
        shouldTryNextModel = true;
      } else {
        throw err;
      }
    }

    if (yieldedAny) {
      return;
    }
    if (!shouldTryNextModel) {
      continue;
    }
  }

  if (lastErr && isRateLimitOrQuotaError(lastErr)) {
    throw Object.assign(
      new Error("Gemini TTS quota limit reached (429) — using local voice fallback."),
      { statusCode: 429 }
    );
  }
  throw Object.assign(
    new Error(lastErr instanceof Error ? lastErr.message : "Streaming TTS unavailable."),
    { statusCode: 502 }
  );
}

export async function verifyVoiceOutput(params: {
  voiceIdentity?: string;
  provider?: VoiceProviderId;
  language?: VoiceLanguage;
  customElevenLabsVoiceId?: string;
}): Promise<{
  ok: boolean;
  voiceIdentity: VoiceIdentityId;
  providerUsed: string;
  voiceModelTier: "native-ai" | "similar-style" | "custom-voice-model" | "browser-fallback";
  mimeType?: string;
  audioBytes: number;
  latencyMs: number;
  audioBase64?: string;
  message: string;
}> {
  const started = Date.now();
  const identity = normalizeServerVoiceId(params.voiceIdentity);
  const descriptor = VOICE_IDENTITIES[identity];
  if (params.provider === "browser-speech") {
    return {
      ok: true,
      voiceIdentity: identity,
      providerUsed: "browser-speech",
      voiceModelTier: "browser-fallback",
      audioBytes: 0,
      latencyMs: Date.now() - started,
      message: `Browser Web Speech API verified for ${descriptor.name} (${descriptor.authenticityLabel}). Audio plays locally with character pacing.`,
    };
  }
  try {
    const sample = await synthesizeVoiceSpeech({
      text: params.language === "hi-IN" ? descriptor.sampleTextHi : descriptor.sampleTextEn,
      voiceIdentity: identity,
      provider: params.provider ?? "auto",
      language: params.language ?? "auto",
      customElevenLabsVoiceId: params.customElevenLabsVoiceId,
    });
    const audioBytes = Buffer.from(sample.audioBase64, "base64").length;
    const tierText =
      sample.voiceModelTier === "custom-voice-model"
        ? "custom voice ID"
        : sample.voiceModelTier === "similar-style"
        ? "similar synthesized style"
        : "native neural voice";
    return {
      ok: audioBytes > 64,
      voiceIdentity: sample.voiceIdentity,
      providerUsed: sample.providerUsed,
      voiceModelTier: sample.voiceModelTier,
      mimeType: sample.mimeType,
      audioBytes,
      latencyMs: Date.now() - started,
      audioBase64: sample.audioBase64,
      message: `Verified real ${tierText} via ${sample.providerUsed} for ${descriptor.name} (${audioBytes} bytes, ${Date.now() - started} ms).`,
    };
  } catch (err) {
    return {
      ok: false,
      voiceIdentity: identity,
      providerUsed: "browser-speech-fallback",
      voiceModelTier: "browser-fallback",
      audioBytes: 0,
      latencyMs: Date.now() - started,
      message: `${err instanceof Error ? err.message : "Neural TTS unavailable."} Browser speech remains active with ${descriptor.name} clause-level pacing.`,
    };
  }
}

export type AuthorizedCharacterId = "orion" | "lyra" | "sera";

export interface AuthorizedRecordingMeta {
  characterId: AuthorizedCharacterId;
  characterName: "Itachi" | "Mikasa" | "Hinata";
  assistant: "AETHER" | "AERIS";
  hasAuthorizedRecording: boolean;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  updatedAt?: number;
  audioUrl?: string;
  separationQuality?: "clean" | "partial-dsp" | "uploaded";
  note?: string;
  hasSecondaryRecording?: boolean;
  secondaryFileName?: string;
  secondaryMimeType?: string;
  secondarySizeBytes?: number;
  secondaryUpdatedAt?: number;
  secondaryAudioUrl?: string;
  secondarySeparationQuality?: "clean" | "partial-dsp" | "uploaded";
  secondaryNote?: string;
  hasCombinedRecording?: boolean;
  combinedFileName?: string;
  combinedMimeType?: string;
  combinedSizeBytes?: number;
  combinedUpdatedAt?: number;
  combinedAudioUrl?: string;
  combinedSeparationQuality?: "clean" | "partial-dsp" | "uploaded";
  combinedNote?: string;
  hasCleanRecording?: boolean;
  cleanFileName?: string;
  cleanMimeType?: string;
  cleanSizeBytes?: number;
  cleanUpdatedAt?: number;
  cleanAudioUrl?: string;
  cleanSeparationQuality?: "clean" | "partial-dsp" | "uploaded";
  cleanNote?: string;
}

const AUTHORIZED_CHARACTERS: Array<{
  id: AuthorizedCharacterId;
  name: "Itachi" | "Mikasa" | "Hinata";
  assistant: "AETHER" | "AERIS";
}> = [
  { id: "orion", name: "Itachi", assistant: "AETHER" },
  { id: "lyra", name: "Mikasa", assistant: "AERIS" },
  { id: "sera", name: "Hinata", assistant: "AERIS" },
];

const RECORDINGS_DIR = path.resolve(process.cwd(), ".aether-data", "authorized-recordings");
const RECORDINGS_MANIFEST = path.join(RECORDINGS_DIR, "manifest.json");
const MAX_RECORDING_BYTES = 15 * 1024 * 1024;
const ALLOWED_AUDIO_MIMES = new Map<string, string>([
  ["audio/mpeg", "mp3"],
  ["audio/mp3", "mp3"],
  ["audio/wav", "wav"],
  ["audio/x-wav", "wav"],
  ["audio/ogg", "ogg"],
  ["audio/webm", "webm"],
  ["audio/mp4", "m4a"],
  ["audio/x-m4a", "m4a"],
  ["audio/aac", "m4a"],
]);

interface StoredSecondaryClip {
  storedFile: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  updatedAt: number;
  separationQuality?: "clean" | "partial-dsp" | "uploaded";
  note?: string;
}

interface StoredRecordingEntry {
  characterId: AuthorizedCharacterId;
  storedFile: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  updatedAt: number;
  separationQuality?: "clean" | "partial-dsp" | "uploaded";
  note?: string;
  secondaryClip?: StoredSecondaryClip;
  combinedClip?: StoredSecondaryClip;
  cleanClip?: StoredSecondaryClip;
}

function readRecordingsManifest(): Partial<Record<AuthorizedCharacterId, StoredRecordingEntry>> {
  try {
    if (!fs.existsSync(RECORDINGS_MANIFEST)) return {};
    return JSON.parse(fs.readFileSync(RECORDINGS_MANIFEST, "utf8")) as Partial<
      Record<AuthorizedCharacterId, StoredRecordingEntry>
    >;
  } catch {
    return {};
  }
}

function writeRecordingsManifest(
  data: Partial<Record<AuthorizedCharacterId, StoredRecordingEntry>>
): void {
  fs.mkdirSync(RECORDINGS_DIR, { recursive: true });
  fs.writeFileSync(RECORDINGS_MANIFEST, JSON.stringify(data, null, 2), {
    encoding: "utf8",
    mode: 0o600,
  });
}

export function normalizeAuthorizedCharacterId(raw?: string | null): AuthorizedCharacterId | null {
  const c = (raw ?? "").trim().toLowerCase();
  if (c === "orion" || c === "itachi") return "orion";
  if (c === "lyra" || c === "mikasa") return "lyra";
  if (c === "sera" || c === "hinata") return "sera";
  return null;
}

export function listAuthorizedRecordings(): AuthorizedRecordingMeta[] {
  const manifest = readRecordingsManifest();
  return AUTHORIZED_CHARACTERS.map((char) => {
    const entry = manifest[char.id];
    const abs = entry ? path.resolve(RECORDINGS_DIR, entry.storedFile) : null;
    const exists = Boolean(
      entry && abs && abs.startsWith(RECORDINGS_DIR + path.sep) && fs.existsSync(abs)
    );
    const sec = entry?.secondaryClip;
    const secAbs = sec ? path.resolve(RECORDINGS_DIR, sec.storedFile) : null;
    const secExists = Boolean(
      sec && secAbs && secAbs.startsWith(RECORDINGS_DIR + path.sep) && fs.existsSync(secAbs)
    );
    const comb = entry?.combinedClip;
    const combAbs = comb ? path.resolve(RECORDINGS_DIR, comb.storedFile) : null;
    const combExists = Boolean(
      comb && combAbs && combAbs.startsWith(RECORDINGS_DIR + path.sep) && fs.existsSync(combAbs)
    );
    const clean = entry?.cleanClip;
    const cleanAbs = clean ? path.resolve(RECORDINGS_DIR, clean.storedFile) : null;
    const cleanExists = Boolean(
      clean && cleanAbs && cleanAbs.startsWith(RECORDINGS_DIR + path.sep) && fs.existsSync(cleanAbs)
    );
    return {
      characterId: char.id,
      characterName: char.name,
      assistant: char.assistant,
      hasAuthorizedRecording: exists,
      fileName: exists ? entry!.fileName : undefined,
      mimeType: exists ? entry!.mimeType : undefined,
      sizeBytes: exists ? entry!.sizeBytes : undefined,
      updatedAt: exists ? entry!.updatedAt : undefined,
      audioUrl: exists ? `/api/voice/recordings/${char.id}?v=${entry!.updatedAt}` : undefined,
      ...(exists && entry!.separationQuality ? { separationQuality: entry!.separationQuality } : {}),
      ...(exists && entry!.note ? { note: entry!.note } : {}),
      ...(secExists
        ? {
            hasSecondaryRecording: true,
            secondaryFileName: sec!.fileName,
            secondaryMimeType: sec!.mimeType,
            secondarySizeBytes: sec!.sizeBytes,
            secondaryUpdatedAt: sec!.updatedAt,
            secondaryAudioUrl: `/api/voice/recordings/${char.id}?slot=2&v=${sec!.updatedAt}`,
            ...(sec!.separationQuality ? { secondarySeparationQuality: sec!.separationQuality } : {}),
            ...(sec!.note ? { secondaryNote: sec!.note } : {}),
          }
        : {}),
      ...(combExists
        ? {
            hasCombinedRecording: true,
            combinedFileName: comb!.fileName,
            combinedMimeType: comb!.mimeType,
            combinedSizeBytes: comb!.sizeBytes,
            combinedUpdatedAt: comb!.updatedAt,
            combinedAudioUrl: `/api/voice/recordings/${char.id}?slot=combined&v=${comb!.updatedAt}`,
            ...(comb!.separationQuality ? { combinedSeparationQuality: comb!.separationQuality } : {}),
            ...(comb!.note ? { combinedNote: comb!.note } : {}),
          }
        : {}),
      ...(cleanExists
        ? {
            hasCleanRecording: true,
            cleanFileName: clean!.fileName,
            cleanMimeType: clean!.mimeType,
            cleanSizeBytes: clean!.sizeBytes,
            cleanUpdatedAt: clean!.updatedAt,
            cleanAudioUrl: `/api/voice/recordings/${char.id}?slot=clean&v=${clean!.updatedAt}`,
            ...(clean!.separationQuality ? { cleanSeparationQuality: clean!.separationQuality } : {}),
            ...(clean!.note ? { cleanNote: clean!.note } : {}),
          }
        : {}),
    };
  });
}

export function saveAuthorizedRecording(params: {
  characterId: AuthorizedCharacterId;
  dataBase64: string;
  fileName?: string;
  mimeType?: string;
}): AuthorizedRecordingMeta {
  const cleanMime = (params.mimeType || "").trim().toLowerCase();
  const ext = ALLOWED_AUDIO_MIMES.get(cleanMime);
  if (!ext) {
    throw new Error("Unsupported audio format. Please upload MP3, WAV, M4A, OGG, or WebM audio.");
  }
  const cleanBase64 = params.dataBase64.replace(/^data:[^;]+;base64,/i, "").trim();
  if (!cleanBase64) {
    throw new Error("Audio file payload is empty.");
  }
  const buf = Buffer.from(cleanBase64, "base64");
  if (buf.length === 0 || buf.length > MAX_RECORDING_BYTES) {
    throw new Error("Audio recording must be between 1 byte and 15 MB.");
  }

  fs.mkdirSync(RECORDINGS_DIR, { recursive: true });
  const storedFile = `${params.characterId}.${ext}`;
  const targetAbs = path.resolve(RECORDINGS_DIR, storedFile);
  if (!targetAbs.startsWith(RECORDINGS_DIR + path.sep)) {
    throw new Error("Invalid recording storage path.");
  }

  const manifest = readRecordingsManifest();
  const previous = manifest[params.characterId];
  if (previous && previous.storedFile !== storedFile) {
    const oldAbs = path.resolve(RECORDINGS_DIR, previous.storedFile);
    if (oldAbs.startsWith(RECORDINGS_DIR + path.sep) && fs.existsSync(oldAbs)) {
      fs.unlinkSync(oldAbs);
    }
  }

  fs.writeFileSync(targetAbs, buf, { mode: 0o600 });
  const safeName = (params.fileName || `${params.characterId}-authorized.${ext}`)
    .replace(/[^a-zA-Z0-9._ -]/g, "_")
    .slice(0, 120);
  manifest[params.characterId] = {
    characterId: params.characterId,
    storedFile,
    fileName: safeName,
    mimeType: cleanMime,
    sizeBytes: buf.length,
    updatedAt: Date.now(),
  };
  writeRecordingsManifest(manifest);
  return listAuthorizedRecordings().find((r) => r.characterId === params.characterId)!;
}

export function getAuthorizedRecordingFile(
  id: AuthorizedCharacterId,
  slot: 1 | 2 | "combined" | "clean" = 1
): { absPath: string; mimeType: string; sizeBytes: number; fileName: string } | null {
  const manifest = readRecordingsManifest();
  const entry = manifest[id];
  if (!entry) return null;
  const target =
    slot === "clean"
      ? entry.cleanClip
      : slot === "combined"
      ? entry.combinedClip
      : slot === 2
      ? entry.secondaryClip
      : entry;
  if (!target) return null;
  const absPath = path.resolve(RECORDINGS_DIR, target.storedFile);
  if (!absPath.startsWith(RECORDINGS_DIR + path.sep) || !fs.existsSync(absPath)) return null;
  return {
    absPath,
    mimeType: target.mimeType,
    sizeBytes: target.sizeBytes,
    fileName: target.fileName,
  };
}

export const AERIS_INTRO_HINDI_TEXT =
  "Mera naam AERIS hai. Main ek AI hoon. Aap mujhse koi bhi sawaal pooch sakte hain. Bataiye, aap kya jaanana chahte hain?";

export function getAerisVoiceCloningStatus(profileId: "lyra" | "sera"): {
  profileId: "lyra" | "sera";
  elevenLabsConnected: boolean;
  customVoiceId: string;
  cloningReady: boolean;
  presetFallbackVoice: string;
  reason: string;
} {
  const savedSettings = loadPersistedVoiceSettings();
  const profile = savedSettings.profiles[profileId];
  const customVoiceId = sanitizeElevenLabsVoiceId(profile?.customElevenLabsVoiceId);
  const elevenSecret = getDecryptedSecret("elevenlabs");
  const elevenRec = getIntegrationRecord("elevenlabs");
  const elevenLabsConnected =
    Boolean(elevenSecret?.apiKey) &&
    (elevenRec ? elevenRec.connected || Boolean(process.env.ELEVENLABS_API_KEY?.trim()) : true);
  const cloningReady = elevenLabsConnected && Boolean(customVoiceId);
  const presetFallbackVoice = VOICE_IDENTITIES[profileId].geminiVoice;
  const reason = cloningReady
    ? `ElevenLabs connected with custom cloned Voice ID for ${profileId.toUpperCase()}.`
    : !elevenLabsConnected
    ? "No voice-cloning provider connected. Gemini TTS only offers preset voices (Leda/Aoede), NOT the original Mikasa/Hinata voice from your source videos."
    : `ElevenLabs is connected, but no authorized cloned Voice ID is entered for ${profileId.toUpperCase()}.`;

  return {
    profileId,
    elevenLabsConnected,
    customVoiceId,
    cloningReady,
    presetFallbackVoice,
    reason,
  };
}

export function getAerisIntroFile(profileId?: "lyra" | "sera"): {
  absPath: string;
  mimeType: string;
  sizeBytes: number;
  fileName: string;
} | null {
  const candidateName =
    profileId === "sera"
      ? "aeris-intro-sera-cloned.mp3"
      : profileId === "lyra"
      ? "aeris-intro-lyra-cloned.mp3"
      : "aeris-intro-cloned.mp3";
  const absPath = path.resolve(RECORDINGS_DIR, candidateName);
  if (!absPath.startsWith(RECORDINGS_DIR + path.sep) || !fs.existsSync(absPath)) {
    return null;
  }
  const stat = fs.statSync(absPath);
  return {
    absPath,
    mimeType: "audio/mpeg",
    sizeBytes: stat.size,
    fileName: candidateName,
  };
}

export async function synthesizeAerisIntro(params: {
  voiceIdentity: "lyra" | "sera";
  provider?: VoiceProviderId;
  allowPresetPreview?: boolean;
}): Promise<{
  audioBase64: string;
  mimeType: string;
  providerUsed: Exclude<VoiceProviderId, "auto" | "browser-speech">;
  voiceIdentity: "lyra" | "sera";
  isClonedOriginal: boolean;
  voiceModelTier: "native-ai" | "similar-style" | "custom-voice-model";
  warning?: string;
}> {
  const profileId: "lyra" | "sera" = params.voiceIdentity === "sera" ? "sera" : "lyra";
  const cloneStatus = getAerisVoiceCloningStatus(profileId);

  if (cloneStatus.cloningReady) {
    const out = await synthesizeVoiceSpeech({
      text: AERIS_INTRO_HINDI_TEXT,
      voiceIdentity: profileId,
      provider: "elevenlabs",
      language: "hi-IN",
      customElevenLabsVoiceId: cloneStatus.customVoiceId,
    });
    return {
      audioBase64: out.audioBase64,
      mimeType: out.mimeType,
      providerUsed: out.providerUsed,
      voiceIdentity: profileId,
      isClonedOriginal: true,
      voiceModelTier: "custom-voice-model",
    };
  }

  if (!params.allowPresetPreview) {
    throw Object.assign(new Error(cloneStatus.reason), {
      statusCode: 409,
      cloningRequired: true,
    });
  }

  const out = await synthesizeVoiceSpeech({
    text: AERIS_INTRO_HINDI_TEXT,
    voiceIdentity: profileId,
    provider: params.provider === "elevenlabs" ? "auto" : params.provider ?? "auto",
    language: "hi-IN",
  });
  return {
    audioBase64: out.audioBase64,
    mimeType: out.mimeType,
    providerUsed: out.providerUsed,
    voiceIdentity: profileId,
    isClonedOriginal: false,
    voiceModelTier: out.voiceModelTier,
    warning: `AI preset preview (${out.providerUsed} · ${cloneStatus.presetFallbackVoice}) — NOT the original ${profileId === "sera" ? "Hinata" : "Mikasa"} voice from your source video. ${cloneStatus.reason}`,
  };
}

export function deleteAuthorizedRecording(id: AuthorizedCharacterId): AuthorizedRecordingMeta {
  const manifest = readRecordingsManifest();
  const entry = manifest[id];
  if (entry) {
    const absPath = path.resolve(RECORDINGS_DIR, entry.storedFile);
    if (absPath.startsWith(RECORDINGS_DIR + path.sep) && fs.existsSync(absPath)) {
      fs.unlinkSync(absPath);
    }
    delete manifest[id];
    writeRecordingsManifest(manifest);
  }
  return listAuthorizedRecordings().find((r) => r.characterId === id)!;
}
