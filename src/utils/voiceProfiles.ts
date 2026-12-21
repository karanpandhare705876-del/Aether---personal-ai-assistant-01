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

export const VOICE_IDENTITY_METADATA: Record<VoiceIdentityId, VoiceIdentityMetadata> = {
  aeris: {
    id: "aeris",
    name: "AERIS",
    personaName: "AIRA",
    belongsTo: "AERIS",
    voiceType: "Female",
    authenticityType: "native-ai",
    authenticityBadge: "Legacy Companion Slot",
    tagline: "AERIS — switches between Mikasa-inspired & Hinata-inspired",
    personality: [
      "Warm, calm, emotionally expressive, and naturally intelligent",
      "Speaks with human rhythm, subtle pauses, and clear pronunciation",
      "Adapts fluidly across English, Hindi, Hinglish, Marathi, Japanese, and Korean",
    ],
    styleNotes: [
      "Default AERIS personas are Mikasa-inspired (LYRA) and Hinata-inspired (SERA)",
      "No background music or copied audio samples",
    ],
    sampleEn:
      "Hi! I am AERIS. You can switch my voice between Mikasa-inspired and Hinata-inspired anytime.",
    sampleHi:
      "Hello! Main AERIS hoon. Aap kabhi bhi Mikasa-inspired ya Hinata-inspired voice select kar sakte hain.",
    sampleMr:
      "नमस्कार! मी AERIS आहे. तुम्ही कधीही Mikasa-inspired किंवा Hinata-inspired आवाज निवडू शकता.",
    sampleJa:
      "こんにちは！AERISです。いつでもミカサ風とヒナタ風の声を切り替えられます。",
    sampleKo:
      "안녕하세요! AERIS입니다. 언제든 미카사풍과 히나타풍 목소리를 전환할 수 있어요.",
  },
  aether: {
    id: "aether",
    name: "AETHER",
    personaName: "ATLAS",
    belongsTo: "AETHER",
    voiceType: "Male",
    authenticityType: "native-ai",
    authenticityBadge: "Legacy Core Slot",
    tagline: "AETHER — defaults to Itachi-inspired male voice",
    personality: [
      "Deep, calm, confident, analytical, and composed central voice",
      "Designed for AETHER Core Orb live dialogue and technical mastery",
    ],
    styleNotes: [
      "Default AETHER persona is Itachi-inspired (ORION)",
      "No background music or copied audio samples",
    ],
    sampleEn:
      "This is AETHER Core. Ready for real-time voice conversation.",
    sampleHi:
      "मैं AETHER Core हूँ। बताइए आज हम किस विषय को समझें या तैयार करें।",
    sampleMr:
      "मी AETHER Core आहे. आज आपल्याला काय समजून घ्यायचे ते सांगा.",
    sampleJa:
      "AETHERコアです。リアルタイム対話の準備ができています。",
    sampleKo:
      "안녕하세요, AETHER 코어입니다. 무엇을 도와드릴까요?",
  },
  lyra: {
    id: "lyra",
    name: "LYRA",
    personaName: "Mikasa-inspired",
    belongsTo: "AERIS",
    voiceType: "Female",
    authenticityType: "similar-style",
    authenticityBadge: "AERIS · Mikasa-inspired",
    tagline: "Mature, calm, slightly deep, elegant & emotionally controlled",
    personality: [
      "Mature, calm, slightly deep, steady, and emotionally controlled",
      "Crisp articulation with quiet focus and practical resolve",
      "Pure original AI speech — zero background song, soundtrack, or copied voiceprint",
    ],
    styleNotes: [
      "Calibrated from uploaded dialogue reference (F0 ~222 Hz, range 182–239 Hz, music excluded)",
      "Speed 0.96× · Pitch 0.94 · Emotion: Calm · Distinct neural voice (Leda / sage)",
      "Enter an authorized ElevenLabs Voice ID below only if you want a custom licensed clone",
    ],
    sampleEn:
      "Stay calm and focused. Tell me what needs to be done, and I will handle it cleanly.",
    sampleHi:
      "शांत और केंद्रित रहें। बस मुझे बताइए क्या करना है, मैं इसे पूरी स्पष्टता से संभाल लूँगी।",
    sampleMr:
      "शांत आणि केंद्रित राहा. काय करायचे ते सांगा, मी ते अचूकपणे पूर्ण करेन.",
    sampleJa:
      "落ち着いて集中しましょう。やるべきことを教えてくれれば、きちんとやり遂げます。",
    sampleKo:
      "침착하게 집중하세요. 해야 할 일을 알려주시면 깔끔하게 처리하겠습니다.",
  },
  sera: {
    id: "sera",
    name: "SERA",
    personaName: "Hinata-inspired",
    belongsTo: "AERIS",
    voiceType: "Female",
    authenticityType: "similar-style",
    authenticityBadge: "AERIS · Hinata-inspired",
    tagline: "Soft, gentle, warm, sweet & polite female delivery",
    personality: [
      "Soft, gentle, warm, sweet, polite, and emotionally supportive",
      "Delicate natural pacing with sincere warmth and friendly inflection",
      "Pure original AI speech — zero background song, soundtrack, or copied voiceprint",
    ],
    styleNotes: [
      "Calibrated from uploaded dialogue reference (F0 ~355 Hz, range 225–410 Hz, clean speech)",
      "Speed 0.92× · Pitch 1.18 · Emotion: Warm · Distinct neural voice (Aoede / shimmer)",
      "Enter an authorized ElevenLabs Voice ID below only if you want a custom licensed clone",
    ],
    sampleEn:
      "I am right here with you. Take your time, and we will work through everything gently together.",
    sampleHi:
      "मैं यहीं आपके साथ हूँ। आराम से बताइए, हम हर बात को धीरे-धीरे और अच्छे से पूरा करेंगे।",
    sampleMr:
      "मी इथेच तुमच्या सोबत आहे. निवांत सांगा, आपण प्रत्येक गोष्ट प्रेमाने आणि नीट पूर्ण करू.",
    sampleJa:
      "私がそばにいますよ。焦らずに、ひとつずつ一緒に進めていきましょうね。",
    sampleKo:
      "제가 바로 곁에 있어요. 천천히 하나씩 함께 해봐요.",
  },
  orion: {
    id: "orion",
    name: "ORION",
    personaName: "Itachi-inspired",
    belongsTo: "AETHER",
    voiceType: "Male",
    authenticityType: "similar-style",
    authenticityBadge: "AETHER Default · Itachi-inspired",
    tagline: "Calm, deep, mature, composed & serious male delivery",
    personality: [
      "Calm, deep, mature, composed, and serious central AETHER voice",
      "Unhurried deliberate pauses with quiet authority and crisp clarity",
      "Pure original AI speech — zero background song, soundtrack, or copied voiceprint",
    ],
    styleNotes: [
      "Calibrated from uploaded dialogue reference (F0 ~95 Hz, range 88–172 Hz, music excluded)",
      "Speed 0.88× · Pitch 0.72 · Emotion: Serious · Distinct neural voice (Orus / ash)",
      "Enter an authorized ElevenLabs Voice ID below only if you want a custom licensed clone",
    ],
    sampleEn:
      "Look closely beneath the surface. Clarity arrives only when the mind becomes completely still.",
    sampleHi:
      "सतह से आगे ध्यान से देखिए। जब मन पूरी तरह शांत होता है, तभी वास्तविक स्पष्टता दिखाई देती है।",
    sampleMr:
      "वरवरच्या पलीकडे नीट पहा. मन पूर्ण शांत झाल्यावरच खरी स्पष्टता दिसते.",
    sampleJa:
      "表面の奥をよく見ることだ。心が完全に静まったとき、初めて本質が見えてくる。",
    sampleKo:
      "표면 너머를 차분히 보세요. 마음이 고요해질 때 진정한 명확함이 보입니다.",
  },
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

export const DEFAULT_VOICE_SETTINGS: VoiceSettingsState = {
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
    personaName: base.personaName,
    belongsTo: base.belongsTo,
    voiceType: base.voiceType,
    customElevenLabsVoiceId: sanitizeClientElevenLabsId(
      rawProfiles[id]?.customElevenLabsVoiceId
    ),
  });

  const incomingAeris = normalizeVoiceId(parsed?.aerisVoice);
  const aerisVoice: "lyra" | "sera" = incomingAeris === "sera" ? "sera" : "lyra";
  const activeVoice = normalizeVoiceId(parsed?.activeVoice);
  return {
    activeVoice,
    aetherVoice: "orion",
    aerisVoice,
    updatedAt: typeof parsed?.updatedAt === "number" && parsed.updatedAt > 0 ? parsed.updatedAt : Date.now(),
    syncWithVisualMode:
      typeof parsed?.syncWithVisualMode === "boolean"
        ? parsed.syncWithVisualMode
        : DEFAULT_VOICE_SETTINGS.syncWithVisualMode,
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
      /(मराठी|तुला|मला|आहे|आहेत|येते|बोलता|माझं|माझा|माझी|तुझं|तुझा|तुझी|काय|आपण|नक्की|नमस्कार|सांगा|तुमचं|माझ्या|कशी|कसा|कसे|करा|करतो|करते|शिकायचं|बोलूया)/.test(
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
  //    never get read with a wrong English voice even if a profile dropdown was left on en-US.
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

export function getActiveVoiceProfile(
  settings: VoiceSettingsState,
  overrideId?: VoiceIdentityId
): VoiceProfileConfig {
  const normalized = normalizeVoiceId(overrideId ?? settings.activeVoice);
  const resolved: VoiceIdentityId =
    normalized === "aether"
      ? "orion"
      : normalized === "aeris"
      ? settings.aerisVoice === "sera"
        ? "sera"
        : "lyra"
      : normalized;
  return settings.profiles[resolved] ?? settings.profiles.orion ?? settings.profiles.lyra;
}

export function resolveVoiceForCompanion(
  settings: VoiceSettingsState,
  companion: "aether" | "aeris"
): VoiceIdentityId {
  // Permanent character voice assignments:
  // - AETHER always defaults to Itachi-inspired male voice ("orion") independently
  // - AERIS uses the user's persisted selection between Mikasa-inspired ("lyra") and Hinata-inspired ("sera")
  if (companion === "aether") {
    return "orion";
  }
  return settings.aerisVoice === "sera" ? "sera" : "lyra";
}
