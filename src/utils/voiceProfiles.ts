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
  name: "MIKASA" | "HINATA" | "ITACHI";
  belongsTo: "AETHER & AERIS";
  voiceType: "Female" | "Male";
  authenticityType: "similar-style";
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
  mikasa: {
    id: "mikasa",
    name: "MIKASA",
    belongsTo: "AETHER & AERIS",
    voiceType: "Female",
    authenticityType: "similar-style",
    authenticityBadge: "Similar Style · Synthesized",
    tagline: "Mikasa Ackerman — Composed, steadfast, focused female vocal style",
    personality: [
      "Calm, composed, sharp, and decisive under pressure",
      "Focused, protective, and practical problem solver",
      "Confident clarity without unnecessary chatter",
    ],
    styleNotes: [
      "Similar vocal style: steadfast mature female timbre with crisp articulation",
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
    authenticityBadge: "Similar Style · Synthesized",
    tagline: "Hinata Hyuga — Gentle, warm, attentive female vocal style",
    personality: [
      "Gentle, warm, empathetic, and deeply encouraging",
      "Patient listener tuned for thoughtful collaboration",
      "Kind, reassuring tone without losing accuracy",
    ],
    styleNotes: [
      "Similar vocal style: soft warm female timbre with gentle medium-high inflection",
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
    authenticityBadge: "Similar Style · Synthesized",
    tagline: "Itachi Uchiha — Deep, calm, analytical male vocal style",
    personality: [
      "Deep, calm, analytical, and farsighted",
      "Strategic systems thinker with quiet composure",
      "Deliberate, insightful, and grounded",
    ],
    styleNotes: [
      "Similar vocal style: deep resonant baritone with deliberate measured pauses",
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
  if (raw === "mikasa" || raw === "aeris") return "mikasa";
  if (raw === "hinata") return "hinata";
  if (raw === "itachi" || raw === "aether") return "itachi";
  return "mikasa";
}

function sanitizeClientElevenLabsId(raw?: string | null): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettingsState = {
  activeVoice: "mikasa",
  syncWithVisualMode: false,
  provider: "auto",
  muted: false,
  autoSpeakReplies: false,
  profiles: {
    mikasa: {
      id: "mikasa",
      name: "MIKASA",
      belongsTo: "AETHER & AERIS",
      voiceType: "Female",
      speed: 0.99,
      pitch: 0.97,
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
      speed: 0.96,
      pitch: 1.1,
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
      speed: 0.92,
      pitch: 0.84,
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
    syncWithVisualMode: Boolean(parsed?.syncWithVisualMode ?? false),
    provider: parsed?.provider ?? "auto",
    muted: Boolean(parsed?.muted),
    autoSpeakReplies: Boolean(parsed?.autoSpeakReplies),
    profiles: {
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
      /(मराठी|तुला|मला|आहे|येते|बोलता|माझं|तुझं|काय|आपण|नक्की|नमस्कार)/.test(text)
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
    /\b(namaste|kaise ho|kya haal|dhanyavaad|shukriya|batao|samjhao|achha|theek hai|mera naam|hindi mein|yaar|bhai|karo|banao|dikhao|chalo|sunao|kyunki|lekin|samajh|sikhao)\b/i.test(
      text
    )
  ) {
    return "hi-IN";
  }
  return "en-IN";
}

/**
 * Splits long speech text into natural Hindi/English sentence & clause segments
 * so browser fallback speaks with expressive breathing pauses rather than monotone runs.
 */
export function splitTextIntoNaturalClauses(text: string): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  const rawSegments = cleaned
    .split(/(?<=[।?!.])\s+|\s+—\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (rawSegments.length > 0) return rawSegments;
  return [cleaned];
}

export function getActiveVoiceProfile(
  settings: VoiceSettingsState,
  overrideId?: VoiceIdentityId
): VoiceProfileConfig {
  const id = normalizeVoiceId(overrideId ?? settings.activeVoice);
  return settings.profiles[id] ?? settings.profiles.mikasa;
}
