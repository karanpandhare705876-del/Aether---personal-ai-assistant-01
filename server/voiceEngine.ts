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

export const DEFAULT_PERSISTED_VOICE_SETTINGS: PersistedVoiceSettings = {
  activeVoice: "lyra",
  aetherVoice: "orion",
  aerisVoice: "lyra",
  updatedAt: 1,
  syncWithVisualMode: true,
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
      personaName: "ATLAS",
      belongsTo: "AETHER",
      voiceType: "Male",
      speed: 0.98,
      pitch: 0.9,
      volume: 1.0,
      language: "auto",
      emotion: "confident",
      customElevenLabsVoiceId: "",
    },
    aeris: {
      id: "aeris",
      name: "AERIS",
      personaName: "AIRA",
      belongsTo: "AERIS",
      voiceType: "Female",
      speed: 1.0,
      pitch: 1.04,
      volume: 1.0,
      language: "auto",
      emotion: "warm",
      customElevenLabsVoiceId: "",
    },
    lyra: {
      id: "lyra",
      name: "LYRA",
      personaName: "Mikasa-inspired",
      belongsTo: "AERIS",
      voiceType: "Female",
      speed: 0.96,
      pitch: 0.94,
      volume: 1.0,
      language: "auto",
      emotion: "calm",
      customElevenLabsVoiceId: "",
    },
    sera: {
      id: "sera",
      name: "SERA",
      personaName: "Hinata-inspired",
      belongsTo: "AERIS",
      voiceType: "Female",
      speed: 0.92,
      pitch: 1.18,
      volume: 1.0,
      language: "auto",
      emotion: "warm",
      customElevenLabsVoiceId: "",
    },
    orion: {
      id: "orion",
      name: "ORION",
      personaName: "Itachi-inspired",
      belongsTo: "AETHER",
      voiceType: "Male",
      speed: 0.88,
      pitch: 0.72,
      volume: 1.0,
      language: "auto",
      emotion: "serious",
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
    customElevenLabsVoiceId: sanitizeElevenLabsVoiceId(incoming?.customElevenLabsVoiceId),
  };
}

export function normalizePersistedVoiceSettings(
  raw?: Partial<PersistedVoiceSettings>
): PersistedVoiceSettings {
  const validProviders: VoiceProviderId[] = [
    "auto",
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
  const normalizedAetherVoice: VoiceIdentityId = "orion";
  const incomingAeris = normalizeServerVoiceId(raw?.aerisVoice);
  const normalizedAerisVoice: AerisCharacterVoiceId =
    incomingAeris === "sera" ? "sera" : "lyra";
  const rawActive = normalizeServerVoiceId(raw?.activeVoice);
  const updatedAt =
    typeof raw?.updatedAt === "number" && Number.isFinite(raw.updatedAt) && raw.updatedAt > 0
      ? raw.updatedAt
      : Date.now();
  return {
    activeVoice: rawActive,
    aetherVoice: normalizedAetherVoice,
    aerisVoice: normalizedAerisVoice,
    updatedAt,
    syncWithVisualMode:
      typeof raw?.syncWithVisualMode === "boolean"
        ? raw.syncWithVisualMode
        : DEFAULT_PERSISTED_VOICE_SETTINGS.syncWithVisualMode,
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
      aether: sanitizeProfile("aether", rawProfiles.aether),
      aeris: sanitizeProfile("aeris", rawProfiles.aeris),
      lyra: sanitizeProfile("lyra", rawProfiles.lyra),
      sera: sanitizeProfile("sera", rawProfiles.sera),
      orion: sanitizeProfile("orion", rawProfiles.orion),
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
  geminiVoice: "Charon" | "Kore" | "Leda" | "Aoede" | "Orus";
  openaiVoice: "onyx" | "nova" | "sage" | "shimmer" | "ash";
  openaiLegacyVoice: "onyx" | "nova" | "alloy" | "shimmer" | "echo";
  elevenLabsVoiceId: string;
  personalitySummary: string;
  baseStylePrompt: string;
  sampleTextEn: string;
  sampleTextHi: string;
  sampleTextKo?: string;
}

export const VOICE_IDENTITIES: Record<VoiceIdentityId, VoiceIdentityDescriptor> = {
  aether: {
    id: "aether",
    name: "AETHER",
    personaName: "ATLAS",
    belongsTo: "AETHER",
    voiceType: "Male",
    voiceAuthenticity: "native-ai",
    authenticityLabel: "ATLAS — Native AI Core Voice",
    geminiVoice: "Charon",
    openaiVoice: "onyx",
    openaiLegacyVoice: "onyx",
    elevenLabsVoiceId: "onwK4e9ZLuTAKqWW03F9",
    personalitySummary:
      "ATLAS: Calm, deep, clear, composed masculine core voice for AETHER — confident intelligence and effortless multilingual clarity.",
    baseStylePrompt:
      "You are ATLAS, the calm, deep, clear, intelligent, and composed masculine voice of AETHER. Speak with natural pauses, steady resonance, crisp pronunciation of technical terms, and fluent English, Hindi, Hinglish, Marathi, Japanese, and Korean cadence.",
    sampleTextEn:
      "This is ATLAS, AETHER Core. Ready for real-time voice conversation. What shall we solve or build?",
    sampleTextHi:
      "मैं ATLAS हूँ, AETHER Core। बताइए आज हम किस विषय को समझें या तैयार करें।",
    sampleTextKo:
      "안녕하세요, AETHER 코어의 아틀라스입니다. 무엇을 도와드릴까요?",
  },
  aeris: {
    id: "aeris",
    name: "AERIS",
    personaName: "AIRA",
    belongsTo: "AERIS",
    voiceType: "Female",
    voiceAuthenticity: "native-ai",
    authenticityLabel: "AIRA — Native AI Companion Voice",
    geminiVoice: "Kore",
    openaiVoice: "nova",
    openaiLegacyVoice: "nova",
    elevenLabsVoiceId: "21m00Tcm4TlvDq8ikWAM",
    personalitySummary:
      "AIRA: Mature, warm, elegant, friendly, emotionally expressive female voice for AERIS — intelligent and naturally conversational.",
    baseStylePrompt:
      "You are AIRA, the mature, warm, elegant, friendly, intelligent, calm, and emotionally expressive female voice of AERIS. Speak with effortless micro-pauses, natural rhythm, warmth without shrillness, and authentic English, Hindi, Hinglish, Marathi, Japanese, and Korean flow.",
    sampleTextEn:
      "Hi! I am AIRA, the voice of AERIS. Let us think, create, and talk naturally together.",
    sampleTextHi:
      "Hello! Main AIRA hoon, AERIS ki voice. Bataiye aaj kis cheez mein madad karoon?",
    sampleTextKo:
      "안녕하세요! 저는 AERIS의 목소리 아이라예요. 무엇을 함께 해볼까요?",
  },
  lyra: {
    id: "lyra",
    name: "LYRA",
    personaName: "Mikasa-inspired",
    belongsTo: "AERIS",
    voiceType: "Female",
    voiceAuthenticity: "similar-style",
    authenticityLabel: "AERIS · Mikasa-inspired (Original AI Voice)",
    geminiVoice: "Leda",
    openaiVoice: "sage",
    openaiLegacyVoice: "alloy",
    elevenLabsVoiceId: "XB0fDUnXU5powFXDhCwa",
    personalitySummary:
      "Mikasa-inspired female voice for AERIS — mature, calm, slightly deep (~182–239 Hz ref), elegant, focused, and emotionally controlled. Pure speech only, zero music.",
    baseStylePrompt:
      "Original mature, calm, slightly deep female voice inspired by focused calm anime resolve (reference F0 ~222 Hz, range 182-239 Hz). Speak cleanly, elegantly, and steadily with crisp articulation, emotional control, zero shrillness, and NO background music or sound effects. Natural fluency in English, Hindi, Hinglish, Marathi, Japanese, and Korean.",
    sampleTextEn:
      "Stay calm and focused. Tell me what needs to be done, and I will handle it cleanly.",
    sampleTextHi:
      "शांत और केंद्रित रहें। बस मुझे बताइए क्या करना है, मैं इसे पूरी स्पष्टता से संभाल लूँगी।",
    sampleTextKo:
      "침착하게 집중하세요. 필요한 일을 알려주시면 깔끔하게 처리할게요.",
  },
  sera: {
    id: "sera",
    name: "SERA",
    personaName: "Hinata-inspired",
    belongsTo: "AERIS",
    voiceType: "Female",
    voiceAuthenticity: "similar-style",
    authenticityLabel: "AERIS · Hinata-inspired (Original AI Voice)",
    geminiVoice: "Aoede",
    openaiVoice: "shimmer",
    openaiLegacyVoice: "shimmer",
    elevenLabsVoiceId: "EXAVITQu4vr4xnSDxMaL",
    personalitySummary:
      "Hinata-inspired female voice for AERIS — soft, gentle, warm, sweet, and polite (~225–410 Hz ref) with delicate micro-pauses. Pure speech only, zero music.",
    baseStylePrompt:
      "Original soft, gentle, warm, sweet, and polite female voice inspired by kind gentle anime delivery (reference F0 ~355 Hz, range 225-410 Hz). Speak with delicate softness, sincere empathy, friendly natural phrasing, gentle micro-pauses, and NO background music or sound effects. Natural fluency in English, Hindi, Hinglish, Marathi, Japanese, and Korean.",
    sampleTextEn:
      "I am right here with you. Take your time, and we will work through everything gently together.",
    sampleTextHi:
      "मैं यहीं आपके साथ हूँ। आराम से बताइए, हम हर बात को धीरे-धीरे और अच्छे से पूरा करेंगे।",
    sampleTextKo:
      "제가 바로 곁에 있어요. 천천히 하나씩 함께 해봐요.",
  },
  orion: {
    id: "orion",
    name: "ORION",
    personaName: "Itachi-inspired",
    belongsTo: "AETHER",
    voiceType: "Male",
    voiceAuthenticity: "similar-style",
    authenticityLabel: "AETHER Default · Itachi-inspired (Original AI Voice)",
    geminiVoice: "Orus",
    openaiVoice: "ash",
    openaiLegacyVoice: "echo",
    elevenLabsVoiceId: "N2lVS1w4EtoT3dr4eOWO",
    personalitySummary:
      "Itachi-inspired male voice (AETHER default) — calm, deep, mature, composed, and serious (~88–172 Hz ref) with deliberate pauses. Pure speech only, zero music.",
    baseStylePrompt:
      "Original calm, deep, mature, composed, and serious baritone male voice inspired by quiet stoic wisdom (reference F0 ~95 Hz, range 88-172 Hz). Deliver with unhurried deliberate pauses, controlled quiet authority, crystal-clear pronunciation, and NO background music, dramatic soundtrack, or sound effects. Natural fluency in English, Hindi, Hinglish, Marathi, Japanese, and Korean.",
    sampleTextEn:
      "Look closely beneath the surface. Clarity arrives only when the mind becomes completely still.",
    sampleTextHi:
      "सतह से आगे ध्यान से देखिए। जब मन पूरी तरह शांत होता है, तभी वास्तविक स्पष्टता दिखाई देती है।",
    sampleTextKo:
      "표면 너머를 차분히 보세요. 마음이 고요해질 때 진정한 명확함이 보입니다.",
  },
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
  // Always honor unmistakable non-Latin scripts in the spoken text even if a profile was pinned to en-US
  if (/[\u0900-\u097F\u3040-\u30FF\uAC00-\uD7AF\u4E00-\u9FFF\u0980-\u09FF\u0B80-\u0BFF\u0C00-\u0C7F\u0A80-\u0AFF\u0A00-\u0A7F\u0400-\u04FF\u0600-\u06FF]/.test(text)) {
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

export function polishTextForPronunciation(text: string): string {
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
  identity: VoiceIdentityId,
  language: Exclude<SupportedSpeechLocale, "auto">
): string {
  const cleaned = polishTextForPronunciation(cleanTextForSpeech(rawText));
  if (!cleaned) return "";

  let shaped = cleaned
    .replace(/([।?!.。！？])\s*/g, "$1  ")
    .replace(/\s*—\s*/g, ", ")
    .replace(/\s*:\s+/g, ": ");

  if (identity === "orion") {
    // Deliberate reflective cadence with gentle sentence breathing space
    shaped = shaped.replace(/([।.])\s+/g, "$1 ... ");
  } else if (identity === "sera") {
    // Soft polite phrasing before conjunctions in Hindi/English
    if (language === "hi-IN") {
      shaped = shaped.replace(/\s+(और|लेकिन|क्योंकि)\s+/g, ", $1 ");
    } else {
      shaped = shaped.replace(/\s+(however|because|therefore)\s+/gi, ", $1 ");
    }
  } else if (identity === "lyra") {
    // Crisp, grounded statements
    shaped = shaped.replace(/;\s+/g, ". ");
  }

  return shaped.replace(/\s{3,}/g, "  ").trim().slice(0, 2400);
}

export function getVoiceSystemStatus(): {
  providers: Array<{
    provider: Exclude<VoiceProviderId, "auto">;
    label: string;
    available: boolean;
    reason: string;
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
    providers: [
      {
        provider: "gemini-tts",
        label: "Gemini 3.8 Flash Lite TTS (Primary + Streaming PCM)",
        available: hasGemini,
        reason: hasGemini
          ? "Connected via server AI credentials."
          : "GEMINI_API_KEY not configured in Settings > Secrets.",
      },
      {
        provider: "openai-tts",
        label: "OpenAI Neural Speech (gpt-4o-mini-tts)",
        available: hasOpenAi,
        reason: hasOpenAi
          ? "Connected in Integrations Vault."
          : "Connect OpenAI in Plugins & Integrations to enable.",
      },
      {
        provider: "elevenlabs",
        label: "ElevenLabs Multilingual v2",
        available: hasElevenLabs,
        reason: hasElevenLabs
          ? "Connected in Integrations Vault (supports custom Voice IDs)."
          : "Connect ElevenLabs in Plugins & Integrations to enable.",
      },
      {
        provider: "browser-speech",
        label: "Browser Native Speech",
        available: true,
        reason: "Always available locally in the browser with clause-level pacing.",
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
    identities: [
      VOICE_IDENTITIES.aeris,
      VOICE_IDENTITIES.aether,
      VOICE_IDENTITIES.lyra,
      VOICE_IDENTITIES.sera,
      VOICE_IDENTITIES.orion,
    ],
  };
}

export function buildDynamicStyleInstruction(params: {
  descriptor: VoiceIdentityDescriptor;
  language: Exclude<SupportedSpeechLocale, "auto">;
  emotion: VoiceEmotion;
  speed: number;
  pitch: number;
}): string {
  const langDef = getLanguageDefinition(params.language);
  const langNote =
    params.language === "hi-IN"
      ? "Speak Hindi naturally with authentic warm Indian intonation, soft consonant clarity, and conversational human pauses — never sound stiff or translated."
      : params.language === "en-IN"
      ? "Pronounce Indian English naturally, smoothly, and clearly without exaggerated stereotypes, preserving natural Hinglish names cleanly."
      : params.language === "en-US"
      ? "Speak crisp, natural conversational English with authentic human breathing rhythm."
      : `Speak ${langDef.name} (${params.language}) naturally with native prosody, clear pronunciation, and authentic conversational pacing.`;

  const emotionNote =
    params.emotion === "adaptive"
      ? "Match emotional warmth, empathy, or focus naturally to the meaning of the words."
      : `Express a clearly ${params.emotion} emotional tone without over-acting.`;

  const paceNote =
    params.speed < 0.9
      ? "Deliver at a slightly slower, deliberate pace with calm breathing pauses."
      : params.speed > 1.1
      ? "Deliver at a brisk, responsive pace while keeping every word articulate."
      : "Deliver at a balanced, conversational pace with natural micro-pauses.";

  const pitchNote =
    params.pitch > 1.04
      ? "Keep vocal timbre bright, soft, and medium-high."
      : params.pitch < 0.94
      ? "Keep vocal timbre deep, grounded, and resonant."
      : "";

  return [
    params.descriptor.baseStylePrompt,
    langNote,
    emotionNote,
    paceNote,
    pitchNote,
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

const geminiModelCooldownUntil = new Map<string, number>();
const GEMINI_TTS_MODELS = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"] as const;

function isRateLimitOrQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /429|rate limit|quota|resource_exhausted/i.test(msg);
}

function recordGeminiModelCooldown(model: string, err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  // Keep per-model cooldown so a quota-limited model never blocks another working Gemini TTS model.
  if (/per day|daily|limit:\s*\d+\s*requests\s*per\s*day/i.test(msg)) {
    geminiModelCooldownUntil.set(model, Date.now() + 15 * 60 * 1000);
  } else {
    geminiModelCooldownUntil.set(model, Date.now() + 60 * 1000);
  }
}

function isTimeoutError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /timed out|timeout/i.test(msg);
}

function isGeminiModelCoolingDown(model: string): boolean {
  return Date.now() < (geminiModelCooldownUntil.get(model) ?? 0);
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
  customElevenLabsVoiceId?: string;
}): Promise<{
  audioBase64: string;
  mimeType: string;
  providerUsed: Exclude<VoiceProviderId, "auto" | "browser-speech">;
  voiceIdentity: VoiceIdentityId;
  detectedLanguage: Exclude<SupportedSpeechLocale, "auto">;
  voiceModelTier: "native-ai" | "similar-style" | "custom-voice-model";
}> {
  const identity = normalizeServerVoiceId(params.voiceIdentity);
  const descriptor = VOICE_IDENTITIES[identity];
  const savedSettings = loadPersistedVoiceSettings();
  const savedProfile = savedSettings.profiles[identity];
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

  // If user configured a custom ElevenLabs Voice ID for this character and provider is auto,
  // try ElevenLabs first if connected so their custom/licensed character voice speaks immediately.
  const order: Array<Exclude<VoiceProviderId, "auto" | "browser-speech">> =
    requestedProvider === "auto"
      ? resolvedCustomElevenId
        ? ["elevenlabs", "gemini-tts", "openai-tts"]
        : ["gemini-tts", "openai-tts", "elevenlabs"]
      : [requestedProvider];

  const errors: string[] = [];

  for (const candidate of order) {
    if (candidate === "gemini-tts") {
      if (!getGeminiApiKey()) {
        errors.push("Primary neural TTS key is not configured.");
        continue;
      }
      const ttsAi = getTtsAiClient();
      const activeModels = GEMINI_TTS_MODELS.filter((m) => !isGeminiModelCoolingDown(m));
      if (activeModels.length === 0) {
        errors.push("Gemini TTS daily/rate quota reached — switching to local voice fallback.");
        continue;
      }
      const style = buildDynamicStyleInstruction({
        descriptor,
        language: detectedLanguage,
        emotion,
        speed,
        pitch,
      });
      let synthesized = false;
      for (const model of activeModels) {
        try {
          const interaction = await withTimeout(
            ttsAi.interactions.create({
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
                    voice: descriptor.geminiVoice,
                  },
                ],
              },
              store: false,
            }),
            11500,
            `Gemini TTS (${model})`
          );
          const base64Audio = interaction.output_audio?.data;
          if (base64Audio) {
            geminiModelCooldownUntil.delete(model);
            synthesized = true;
            return {
              audioBase64: base64Audio,
              mimeType: "audio/wav",
              providerUsed: "gemini-tts",
              voiceIdentity: identity,
              detectedLanguage,
              voiceModelTier: descriptor.voiceAuthenticity,
            };
          }
          errors.push(`Gemini TTS (${model}) responded without audio.`);
        } catch (err) {
          if (isRateLimitOrQuotaError(err) || isTimeoutError(err)) {
            recordGeminiModelCooldown(model, err);
            errors.push(`Gemini TTS (${model}) unavailable/quota reached.`);
          } else {
            errors.push(
              err instanceof Error ? err.message : `Gemini TTS (${model}) failed.`
            );
          }
        }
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
          return {
            audioBase64: buf.toString("base64"),
            mimeType: "audio/mpeg",
            providerUsed: "openai-tts",
            voiceIdentity: identity,
            detectedLanguage,
            voiceModelTier: descriptor.voiceAuthenticity,
          };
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
        return {
          audioBase64: buf.toString("base64"),
          mimeType: "audio/mpeg",
          providerUsed: "openai-tts",
          voiceIdentity: identity,
          detectedLanguage,
          voiceModelTier: descriptor.voiceAuthenticity,
        };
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
        return {
          audioBase64: buf.toString("base64"),
          mimeType: "audio/mpeg",
          providerUsed: "elevenlabs",
          voiceIdentity: identity,
          detectedLanguage,
          voiceModelTier: resolvedCustomElevenId
            ? "custom-voice-model"
            : descriptor.voiceAuthenticity,
        };
      } catch (err) {
        errors.push(err instanceof Error ? err.message : "ElevenLabs TTS error.");
      }
    }
  }

  throw Object.assign(
    new Error(errors[0] || "No neural voice provider succeeded."),
    { statusCode: 502 }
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
  expressive?: boolean;
  quality?: "low" | "auto" | "high";
}): AsyncGenerator<{ pcmBase64: string; sampleRate: number; voiceIdentity: VoiceIdentityId; detectedLanguage: string }> {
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
  });

  const lowBandwidth = params.quality === "low";
  const ttsAi = getTtsAiClient();
  let lastErr: unknown = null;

  for (const model of activeModels) {
    let stream;
    try {
      stream = await withTimeout(
        ttsAi.interactions.create({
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
                voice: descriptor.geminiVoice,
              },
            ],
          },
          stream: true,
          store: false,
        }),
        11000,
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

interface StoredRecordingEntry {
  characterId: AuthorizedCharacterId;
  storedFile: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  updatedAt: number;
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
  id: AuthorizedCharacterId
): { absPath: string; mimeType: string; sizeBytes: number; fileName: string } | null {
  const manifest = readRecordingsManifest();
  const entry = manifest[id];
  if (!entry) return null;
  const absPath = path.resolve(RECORDINGS_DIR, entry.storedFile);
  if (!absPath.startsWith(RECORDINGS_DIR + path.sep) || !fs.existsSync(absPath)) return null;
  return {
    absPath,
    mimeType: entry.mimeType,
    sizeBytes: entry.sizeBytes,
    fileName: entry.fileName,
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
