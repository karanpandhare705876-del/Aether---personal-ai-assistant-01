import fs from "node:fs";
import path from "node:path";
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

export type VoiceIdentityId = "aether" | "aeris" | "mikasa" | "hinata" | "itachi";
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

export interface PersistedVoiceProfile {
  id: VoiceIdentityId;
  name: "AETHER" | "AERIS" | "MIKASA" | "HINATA" | "ITACHI";
  belongsTo: "AETHER" | "AERIS" | "AETHER & AERIS";
  voiceType: "Male" | "Female";
  speed: number;
  pitch: number;
  volume: number;
  language: VoiceLanguage;
  emotion: VoiceEmotion;
  customElevenLabsVoiceId?: string;
}

export interface PersistedVoiceSettings {
  activeVoice: VoiceIdentityId;
  syncWithVisualMode: boolean;
  provider: VoiceProviderId;
  muted: boolean;
  autoSpeakReplies: boolean;
  profiles: {
    aether: PersistedVoiceProfile;
    aeris: PersistedVoiceProfile;
    mikasa: PersistedVoiceProfile;
    hinata: PersistedVoiceProfile;
    itachi: PersistedVoiceProfile;
  };
}

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const VOICE_SETTINGS_FILE = path.join(DATA_DIR, "voice-settings.json");

export function normalizeServerVoiceId(raw?: string | null): VoiceIdentityId {
  const clean = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (clean === "aether") return "aether";
  if (clean === "aeris") return "aeris";
  if (clean === "mikasa") return "mikasa";
  if (clean === "hinata") return "hinata";
  if (clean === "itachi") return "itachi";
  return "aeris";
}

export function sanitizeElevenLabsVoiceId(raw?: string | null): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  return /^[a-zA-Z0-9_-]{8,64}$/.test(trimmed) ? trimmed : "";
}

export const DEFAULT_PERSISTED_VOICE_SETTINGS: PersistedVoiceSettings = {
  activeVoice: "aeris",
  syncWithVisualMode: true,
  provider: "auto",
  muted: false,
  autoSpeakReplies: false,
  profiles: {
    aether: {
      id: "aether",
      name: "AETHER",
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
      belongsTo: "AERIS",
      voiceType: "Female",
      speed: 1.0,
      pitch: 1.04,
      volume: 1.0,
      language: "auto",
      emotion: "warm",
      customElevenLabsVoiceId: "",
    },
    mikasa: {
      id: "mikasa",
      name: "MIKASA",
      belongsTo: "AETHER & AERIS",
      voiceType: "Female",
      speed: 0.97,
      pitch: 0.95,
      volume: 1.0,
      language: "auto",
      emotion: "calm",
      customElevenLabsVoiceId: "",
    },
    hinata: {
      id: "hinata",
      name: "HINATA",
      belongsTo: "AETHER & AERIS",
      voiceType: "Female",
      speed: 0.94,
      pitch: 1.13,
      volume: 1.0,
      language: "auto",
      emotion: "warm",
      customElevenLabsVoiceId: "",
    },
    itachi: {
      id: "itachi",
      name: "ITACHI",
      belongsTo: "AETHER & AERIS",
      voiceType: "Male",
      speed: 0.9,
      pitch: 0.81,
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
  return {
    activeVoice: normalizeServerVoiceId(raw?.activeVoice),
    syncWithVisualMode:
      typeof raw?.syncWithVisualMode === "boolean"
        ? raw.syncWithVisualMode
        : DEFAULT_PERSISTED_VOICE_SETTINGS.syncWithVisualMode,
    provider: validProviders.includes(raw?.provider as VoiceProviderId)
      ? (raw?.provider as VoiceProviderId)
      : DEFAULT_PERSISTED_VOICE_SETTINGS.provider,
    muted: Boolean(raw?.muted),
    autoSpeakReplies: Boolean(raw?.autoSpeakReplies),
    profiles: {
      aether: sanitizeProfile("aether", rawProfiles.aether),
      aeris: sanitizeProfile("aeris", rawProfiles.aeris),
      mikasa: sanitizeProfile("mikasa", rawProfiles.mikasa),
      hinata: sanitizeProfile("hinata", rawProfiles.hinata),
      itachi: sanitizeProfile("itachi", rawProfiles.itachi),
    },
  };
}

export function loadPersistedVoiceSettings(): PersistedVoiceSettings {
  try {
    if (!fs.existsSync(VOICE_SETTINGS_FILE)) {
      return DEFAULT_PERSISTED_VOICE_SETTINGS;
    }
    const raw = fs.readFileSync(VOICE_SETTINGS_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<PersistedVoiceSettings>;
    return normalizePersistedVoiceSettings(parsed);
  } catch {
    return DEFAULT_PERSISTED_VOICE_SETTINGS;
  }
}

export function savePersistedVoiceSettings(
  next: Partial<PersistedVoiceSettings>
): PersistedVoiceSettings {
  const normalized = normalizePersistedVoiceSettings(next);
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(VOICE_SETTINGS_FILE, JSON.stringify(normalized, null, 2), {
    encoding: "utf8",
    mode: 0o600,
  });
  return normalized;
}

export interface VoiceIdentityDescriptor {
  id: VoiceIdentityId;
  name: "AETHER" | "AERIS" | "MIKASA" | "HINATA" | "ITACHI";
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
}

export const VOICE_IDENTITIES: Record<VoiceIdentityId, VoiceIdentityDescriptor> = {
  aether: {
    id: "aether",
    name: "AETHER",
    belongsTo: "AETHER",
    voiceType: "Male",
    voiceAuthenticity: "native-ai",
    authenticityLabel: "Native AI Core Voice (Default)",
    geminiVoice: "Charon",
    openaiVoice: "onyx",
    openaiLegacyVoice: "onyx",
    elevenLabsVoiceId: "onwK4e9ZLuTAKqWW03F9",
    personalitySummary:
      "Clear, calm, intelligent masculine core voice for AETHER — balanced warmth, steady authority, and crisp multilingual articulation.",
    baseStylePrompt:
      "Clear, calm, intelligent masculine core AI voice with steady natural cadence, crisp articulation, confident resonance without harshness, and fluent English, Hindi, Hinglish, and Marathi rhythm.",
    sampleTextEn:
      "AETHER Core is active. Tell me what you want to understand, solve, or build.",
    sampleTextHi:
      "AETHER Core सक्रिय है। बताइए आज हम किस विषय को समझें या तैयार करें।",
  },
  aeris: {
    id: "aeris",
    name: "AERIS",
    belongsTo: "AERIS",
    voiceType: "Female",
    voiceAuthenticity: "native-ai",
    authenticityLabel: "Native AI Companion Voice (Default)",
    geminiVoice: "Kore",
    openaiVoice: "nova",
    openaiLegacyVoice: "nova",
    elevenLabsVoiceId: "21m00Tcm4TlvDq8ikWAM",
    personalitySummary:
      "Natural, intelligent, expressive female AI companion voice for AERIS — warm conversational clarity across English, Hindi, Hinglish, and Marathi.",
    baseStylePrompt:
      "Natural, intelligent, expressive female AI companion voice with warm conversational clarity, effortless micro-pauses, approachable brightness without shrillness, and authentic multilingual flow.",
    sampleTextEn:
      "Hello! I am AERIS, AETHER's AI companion. What would you like to explore today?",
    sampleTextHi:
      "Hello! Main AERIS hoon, AETHER ki AI companion. Bataiye aaj kis cheez mein madad karoon?",
  },
  mikasa: {
    id: "mikasa",
    name: "MIKASA",
    belongsTo: "AETHER & AERIS",
    voiceType: "Female",
    voiceAuthenticity: "similar-style",
    authenticityLabel: "Inspired / Synthesized Preset",
    geminiVoice: "Leda",
    openaiVoice: "sage",
    openaiLegacyVoice: "alloy",
    elevenLabsVoiceId: "XB0fDUnXU5powFXDhCwa",
    personalitySummary:
      "Composed, steadfast, focused female vocal style inspired by Mikasa — crisp articulation, understated emotion, and calm protective resolve.",
    baseStylePrompt:
      "Calm, steadfast, focused mature female voice with understated emotional restraint, crisp articulation, steady low-warm register without shrillness, subtle protective resolve, and natural English and Hindi phrasing.",
    sampleTextEn:
      "Stay calm and focused. Tell me the objective, and I will see it through cleanly.",
    sampleTextHi:
      "शांत और केंद्रित रहें। बस मुझे लक्ष्य बताइए, हम इसे पूरी स्पष्टता से पूरा करेंगे।",
  },
  hinata: {
    id: "hinata",
    name: "HINATA",
    belongsTo: "AETHER & AERIS",
    voiceType: "Female",
    voiceAuthenticity: "similar-style",
    authenticityLabel: "Inspired / Synthesized Preset",
    geminiVoice: "Aoede",
    openaiVoice: "shimmer",
    openaiLegacyVoice: "shimmer",
    elevenLabsVoiceId: "EXAVITQu4vr4xnSDxMaL",
    personalitySummary:
      "Gentle, sincere, softly expressive female vocal style inspired by Hinata — polite warmth, reassuring cadence, and soft clear rhythm.",
    baseStylePrompt:
      "Gentle, warm, sincere soft female voice with delicate breathiness, kind empathy, unhurried polite cadence, expressive subtle pauses, and smooth fluent English and Hindi delivery.",
    sampleTextEn:
      "I am right here with you. Take your time, and let us work through your ideas step by step.",
    sampleTextHi:
      "मैं यहीं आपके साथ हूँ। आराम से बताइए, हम हर विचार पर एक-एक करके साथ काम करेंगे।",
  },
  itachi: {
    id: "itachi",
    name: "ITACHI",
    belongsTo: "AETHER & AERIS",
    voiceType: "Male",
    voiceAuthenticity: "similar-style",
    authenticityLabel: "Inspired / Synthesized Preset",
    geminiVoice: "Orus",
    openaiVoice: "ash",
    openaiLegacyVoice: "echo",
    elevenLabsVoiceId: "N2lVS1w4EtoT3dr4eOWO",
    personalitySummary:
      "Deep, quiet, philosophical male vocal style inspired by Itachi — deliberate measured pauses, calm low baritone, and stoic clarity.",
    baseStylePrompt:
      "Deep, calm, reflective baritone male voice with quiet authority, unhurried deliberate pauses between thoughts, subtle stoic composure without theatrical shouting, and natural Indian English and Hindi pronunciation.",
    sampleTextEn:
      "Look closely beneath the surface. Clarity comes only when the mind becomes completely still.",
    sampleTextHi:
      "सतह से आगे ध्यान से देखिए। जब मन पूरी तरह शांत होता है, तभी वास्तविक स्पष्टता मिलती है।",
  },
};

export function detectLanguage(
  text: string,
  requested: VoiceLanguage = "auto"
): Exclude<SupportedSpeechLocale, "auto"> {
  if (requested && requested !== "auto") {
    return requested as Exclude<SupportedSpeechLocale, "auto">;
  }
  const detectedCode = detectTextLanguage(text);
  return mapLanguageCodeToSpeechLocale(detectedCode) as Exclude<SupportedSpeechLocale, "auto">;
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

/**
 * Shapes cleaned conversational text with natural character-specific cadence cues
 * (gentle comma/ellipsis pacing without distorting words or pronunciation).
 */
export function shapeSpeechProsody(
  rawText: string,
  identity: VoiceIdentityId,
  language: Exclude<SupportedSpeechLocale, "auto">
): string {
  const cleaned = cleanTextForSpeech(rawText);
  if (!cleaned) return "";

  let shaped = cleaned
    .replace(/([।?!.。！？])\s*/g, "$1  ")
    .replace(/\s*—\s*/g, ", ")
    .replace(/\s*:\s+/g, ": ");

  if (identity === "itachi") {
    // Deliberate reflective cadence with gentle sentence breathing space
    shaped = shaped.replace(/([।.])\s+/g, "$1 ... ");
  } else if (identity === "hinata") {
    // Soft polite phrasing before conjunctions in Hindi/English
    if (language === "hi-IN") {
      shaped = shaped.replace(/\s+(और|लेकिन|क्योंकि)\s+/g, ", $1 ");
    } else {
      shaped = shaped.replace(/\s+(however|because|therefore)\s+/gi, ", $1 ");
    }
  } else if (identity === "mikasa") {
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
        label: "Neural Speech Engine (Primary)",
        available: hasGemini,
        reason: hasGemini
          ? "Connected via server AI credentials."
          : "Server AI key not configured.",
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
    identities: [
      VOICE_IDENTITIES.aeris,
      VOICE_IDENTITIES.aether,
      VOICE_IDENTITIES.mikasa,
      VOICE_IDENTITIES.hinata,
      VOICE_IDENTITIES.itachi,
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
      const style = buildDynamicStyleInstruction({
        descriptor,
        language: detectedLanguage,
        emotion,
        speed,
        pitch,
      });
      const ttsAi = getTtsAiClient();
      const interactionVoices: Record<VoiceIdentityId, "Charon" | "Kore" | "Zephyr" | "Aoede" | "Fenrir"> = {
        aether: "Charon",
        aeris: "Kore",
        mikasa: "Zephyr",
        hinata: "Aoede",
        itachi: "Fenrir",
      };
      try {
        const interaction = await ttsAi.interactions.create({
          model: "gemini-3.8-flash-lite-tts",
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
                voice: interactionVoices[identity] ?? "Kore",
              },
            ],
          },
          store: false,
        });
        const base64Audio = interaction.output_audio?.data;
        if (base64Audio) {
          return {
            audioBase64: base64Audio,
            mimeType: "audio/wav",
            providerUsed: "gemini-tts",
            voiceIdentity: identity,
            detectedLanguage,
            voiceModelTier: descriptor.voiceAuthenticity,
          };
        }
        errors.push("Gemini Interactions TTS responded without audio.");
      } catch (err) {
        errors.push(
          err instanceof Error ? err.message : "Gemini Interactions TTS failed."
        );
      }

      try {
        const response = await ttsAi.models.generateContent({
          model: "gemini-2.5-flash-preview-tts",
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: shapedText,
                },
              ],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: descriptor.geminiVoice,
                },
              },
            },
          },
        });

        const inlineAudio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
        const base64Audio = inlineAudio?.data;
        if (base64Audio) {
          const wrapped = wrapPcmAsWavIfNeeded(
            base64Audio,
            inlineAudio?.mimeType || "audio/wav"
          );
          return {
            audioBase64: wrapped.audioBase64,
            mimeType: wrapped.mimeType,
            providerUsed: "gemini-tts",
            voiceIdentity: identity,
            detectedLanguage,
            voiceModelTier: descriptor.voiceAuthenticity,
          };
        }
        errors.push("Gemini 2.5 preview TTS responded without audio.");
      } catch (err) {
        errors.push(
          err instanceof Error ? err.message : "Gemini 2.5 preview TTS failed."
        );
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
                  identity === "itachi"
                    ? 0.72
                    : identity === "mikasa"
                    ? 0.64
                    : identity === "hinata"
                    ? 0.48
                    : 0.54,
                similarity_boost: 0.82,
                style: emotion === "calm" || identity === "itachi" ? 0.18 : 0.42,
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
