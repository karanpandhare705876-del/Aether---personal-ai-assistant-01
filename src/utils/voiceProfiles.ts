import {
  VoiceIdentityId,
  VoiceLanguage,
  VoiceProfileConfig,
  VoiceSettingsState,
} from "../types/aether";

const VOICE_SETTINGS_KEY = "aether-voice-settings-v3";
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
  name: "AETHER" | "AERIS" | "MIKASA" | "HINATA" | "ITACHI";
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
}

export const VOICE_IDENTITY_METADATA: Record<VoiceIdentityId, VoiceIdentityMetadata> = {
  aeris: {
    id: "aeris",
    name: "AERIS",
    belongsTo: "AERIS",
    voiceType: "Female",
    authenticityType: "native-ai",
    authenticityBadge: "Native AI Voice (Default)",
    tagline: "AERIS Companion — Natural, expressive, warm female AI voice",
    personality: [
      "Clear, natural, intelligent, and approachable conversational partner",
      "Speaks directly without robotic repetition or filler",
      "Adapts fluidly between English, Hindi, Hinglish, and Marathi",
    ],
    styleNotes: [
      "Native AERIS AI voice profile with warm conversational clarity",
      "Distinct female acoustic contour and crisp articulation",
      "Supports Gemini/OpenAI/ElevenLabs neural TTS + local browser/formant playback",
    ],
    sampleEn:
      "Hello! I am AERIS, AETHER's AI companion. What would you like to explore today?",
    sampleHi:
      "Hello! Main AERIS hoon, AETHER ki AI companion. Bataiye aaj kis cheez mein madad karoon?",
    sampleMr:
      "नमस्कार! मी AERIS आहे, AETHER ची AI companion. आज मी तुम्हाला कशी मदत करू?",
    sampleJa:
      "こんにちは！AETHERのAIコンパニオン、AERISです。今日は何をお手伝いしましょうか？",
  },
  aether: {
    id: "aether",
    name: "AETHER",
    belongsTo: "AETHER",
    voiceType: "Male",
    authenticityType: "native-ai",
    authenticityBadge: "Native AI Voice (Default)",
    tagline: "AETHER Core — Calm, confident, intelligent masculine AI voice",
    personality: [
      "Grounded, analytical, calm, and clear central system voice",
      "Designed for AETHER Core Orb interactions and technical walkthroughs",
      "Balanced authority without stiffness across Indian English, Hindi, and Marathi",
    ],
    styleNotes: [
      "Native AETHER AI core voice with steady masculine resonance",
      "Distinct low-warm baritone EQ and measured pacing",
      "Supports Gemini/OpenAI/ElevenLabs neural TTS + local browser/formant playback",
    ],
    sampleEn:
      "AETHER Core is active. Tell me what you want to understand, solve, or build.",
    sampleHi:
      "AETHER Core सक्रिय है। बताइए आज हम किस विषय को समझें या तैयार करें।",
    sampleMr:
      "AETHER Core सक्रिय आहे. आज आपल्याला काय समजून घ्यायचे किंवा तयार करायचे ते सांगा.",
    sampleJa:
      "AETHERコアが起動しました。理解したいことや構築したいものを教えてください。",
  },
  mikasa: {
    id: "mikasa",
    name: "MIKASA",
    belongsTo: "AETHER & AERIS",
    voiceType: "Female",
    authenticityType: "similar-style",
    authenticityBadge: "Inspired / Synthesized Preset",
    tagline: "Mikasa Style — Composed, steadfast, focused female vocal style",
    personality: [
      "Calm, composed, sharp, and decisive under pressure",
      "Focused, protective, and practical problem solver",
      "Confident clarity without unnecessary chatter",
    ],
    styleNotes: [
      "Inspired vocal style: steadfast mature female timbre with crisp articulation",
      "Natural English and Hindi cadence with steady pauses",
      "Synthesized preset (enter an authorized ElevenLabs Voice ID below for a custom voice)",
    ],
    sampleEn:
      "Stay calm and focused. Tell me the objective, and I will see it through cleanly.",
    sampleHi:
      "शांत और केंद्रित रहें। बस मुझे लक्ष्य बताइए, हम इसे पूरी स्पष्टता से पूरा करेंगे।",
    sampleMr:
      "शांत आणि केंद्रित राहा. तुमचे ध्येय सांगा, आपण ते अचूकपणे पूर्ण करू.",
    sampleJa:
      "落ち着いて集中しましょう。目的を教えてくれれば、最後までしっかりやり遂げます。",
  },
  hinata: {
    id: "hinata",
    name: "HINATA",
    belongsTo: "AETHER & AERIS",
    voiceType: "Female",
    authenticityType: "similar-style",
    authenticityBadge: "Inspired / Synthesized Preset",
    tagline: "Hinata Style — Gentle, warm, attentive female vocal style",
    personality: [
      "Gentle, warm, empathetic, and deeply encouraging",
      "Patient listener tuned for thoughtful collaboration",
      "Kind, reassuring tone without losing accuracy",
    ],
    styleNotes: [
      "Inspired vocal style: soft warm female timbre with gentle medium-high inflection",
      "Smooth English and expressive Hindi flow",
      "Synthesized preset (enter an authorized ElevenLabs Voice ID below for a custom voice)",
    ],
    sampleEn:
      "I am right here with you. Take your time, and let us work through your ideas step by step.",
    sampleHi:
      "मैं यहीं आपके साथ हूँ। आराम से बताइए, हम हर विचार पर एक-एक करके साथ काम करेंगे।",
    sampleMr:
      "मी इथेच तुमच्या सोबत आहे. निवांत सांगा, आपण प्रत्येक कल्पना टप्प्याटप्प्याने पूर्ण करू.",
    sampleJa:
      "私がそばにいますよ。焦らずに、ひとつずつ一緒に進めていきましょうね。",
  },
  itachi: {
    id: "itachi",
    name: "ITACHI",
    belongsTo: "AETHER & AERIS",
    voiceType: "Male",
    authenticityType: "similar-style",
    authenticityBadge: "Inspired / Synthesized Preset",
    tagline: "Itachi Style — Deep, calm, analytical male vocal style",
    personality: [
      "Deep, calm, analytical, and farsighted",
      "Strategic systems thinker with quiet composure",
      "Deliberate, insightful, and grounded",
    ],
    styleNotes: [
      "Inspired vocal style: deep resonant baritone with deliberate measured pauses",
      "Precise English and grounded Hindi delivery",
      "Synthesized preset (enter an authorized ElevenLabs Voice ID below for a custom voice)",
    ],
    sampleEn:
      "Look closely beneath the surface. Clarity comes only when the mind becomes completely still.",
    sampleHi:
      "सतह से आगे ध्यान से देखिए। जब मन पूरी तरह शांत होता है, तभी वास्तविक स्पष्टता मिलती है।",
    sampleMr:
      "वरवरच्या पलीकडे नीट पहा. मन पूर्ण शांत झाल्यावरच खरी स्पष्टता दिसते.",
    sampleJa:
      "表面の奥をよく見ることだ。心が完全に静まったとき、初めて本質が見えてくる。",
  },
};

export function normalizeVoiceId(raw?: string | null): VoiceIdentityId {
  const clean = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (clean === "aether") return "aether";
  if (clean === "aeris") return "aeris";
  if (clean === "mikasa") return "mikasa";
  if (clean === "hinata") return "hinata";
  if (clean === "itachi") return "itachi";
  return "aeris";
}

function sanitizeClientElevenLabsId(raw?: string | null): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettingsState = {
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

export function normalizeVoiceSettings(
  parsed?: Partial<VoiceSettingsState>
): VoiceSettingsState {
  const rawProfiles = (parsed?.profiles ?? {}) as Record<
    string,
    Partial<VoiceProfileConfig> | undefined
  >;
  const buildProfile = (
    id: VoiceIdentityId,
    base: VoiceProfileConfig
  ): VoiceProfileConfig => ({
    ...base,
    ...(rawProfiles[id] ?? {}),
    id: base.id,
    name: base.name,
    belongsTo: base.belongsTo,
    voiceType: base.voiceType,
    customElevenLabsVoiceId: sanitizeClientElevenLabsId(
      rawProfiles[id]?.customElevenLabsVoiceId
    ),
  });

  return {
    activeVoice: normalizeVoiceId(parsed?.activeVoice),
    syncWithVisualMode:
      typeof parsed?.syncWithVisualMode === "boolean"
        ? parsed.syncWithVisualMode
        : DEFAULT_VOICE_SETTINGS.syncWithVisualMode,
    provider: parsed?.provider ?? "auto",
    muted: Boolean(parsed?.muted),
    autoSpeakReplies: Boolean(parsed?.autoSpeakReplies),
    profiles: {
      aether: buildProfile("aether", DEFAULT_VOICE_SETTINGS.profiles.aether),
      aeris: buildProfile("aeris", DEFAULT_VOICE_SETTINGS.profiles.aeris),
      mikasa: buildProfile("mikasa", DEFAULT_VOICE_SETTINGS.profiles.mikasa),
      hinata: buildProfile("hinata", DEFAULT_VOICE_SETTINGS.profiles.hinata),
      itachi: buildProfile("itachi", DEFAULT_VOICE_SETTINGS.profiles.itachi),
    },
  };
}

export function loadVoiceSettings(): VoiceSettingsState {
  try {
    const raw =
      localStorage.getItem(VOICE_SETTINGS_KEY) ||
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

export function detectClientSpeechLanguage(
  text: string,
  preferred: VoiceLanguage
): Exclude<VoiceLanguage, "auto"> {
  if (preferred && preferred !== "auto") return preferred;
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
      /(मराठी|तुला|मला|आहे|येते|बोलता|माझं|तुझं|काय|आपण|नक्की|नमस्कार|सांगा|तुमचं|माझ्या|कशी|कसा)/.test(
        text
      )
    ) {
      return "mr-IN";
    }
    return "hi-IN";
  }
  if (/[¿¡ñ]|(\bhola\b|\bgracias\b|\bespañol\b)/i.test(text)) return "es-ES";
  if (/(\bbonjour\b|\bmerci\b|\bfrançais\b)/i.test(text)) return "fr-FR";
  if (/[äöüß]|(\bhallo\b|\bdanke\b|\bdeutsch\b)/i.test(text)) return "de-DE";
  if (/[ãõç]|(\bolá\b|\bobrigado\b|\bportuguês\b)/i.test(text)) return "pt-BR";
  if (/(\bciao\b|\bgrazie\b|\bitaliano\b)/i.test(text)) return "it-IT";
  if (
    /\b(marathi|tula|mala|aahe|aahet|kasa|kashi|kay|majha|tujha|tumcha|aapan|nakki|krupa|karayla|bolayla|shikaycha)\b/i.test(
      text
    )
  ) {
    return "mr-IN";
  }
  if (
    /\b(namaste|kaise ho|kya haal|dhanyavaad|shukriya|batao|samjhao|achha|theek hai|mera naam|hindi mein|yaar|bhai|karo|banao|dikhao|chalo|sunao|kyunki|lekin|samajh|sikhao|bolo|aawaz)\b/i.test(
      text
    )
  ) {
    return "hi-IN";
  }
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

export function getActiveVoiceProfile(
  settings: VoiceSettingsState,
  overrideId?: VoiceIdentityId
): VoiceProfileConfig {
  const id = normalizeVoiceId(overrideId ?? settings.activeVoice);
  return settings.profiles[id] ?? settings.profiles.aeris;
}

export function resolveVoiceForCompanion(
  settings: VoiceSettingsState,
  companion: "aether" | "aeris"
): VoiceIdentityId {
  if (!settings.syncWithVisualMode) {
    return normalizeVoiceId(settings.activeVoice);
  }
  // Keep user's selected character preset if it matches the companion's gender/role,
  // otherwise use AETHER (male) for Core Orb and AERIS (female) for Hologram.
  if (companion === "aether") {
    return settings.activeVoice === "itachi" ? "itachi" : "aether";
  }
  if (
    settings.activeVoice === "mikasa" ||
    settings.activeVoice === "hinata" ||
    settings.activeVoice === "aeris"
  ) {
    return settings.activeVoice;
  }
  return "aeris";
}
