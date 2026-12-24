import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PERSISTED_VOICE_SETTINGS,
  UNIVERSAL_GEMINI_VOICE,
  VOICE_IDENTITIES,
  buildDynamicStyleInstruction,
  buildTtsCacheKey,
  detectLanguage,
  getVoiceSystemStatus,
  loadPersistedVoiceSettings,
  normalizePersistedVoiceSettings,
  normalizeServerVoiceId,
  parseRetryAfterMs,
  polishTextForPronunciation,
  sanitizeGeminiVoiceId,
  savePersistedVoiceSettings,
  shapeSpeechProsody,
} from "./voiceEngine.ts";
import {
  DEFAULT_VOICE_SETTINGS,
  GEMINI_VOICE_OPTIONS,
  UNIVERSAL_GEMINI_VOICE as CLIENT_UNIVERSAL_VOICE,
  VOICE_IDENTITY_METADATA,
  extractFirstCompleteSentence,
  getActiveVoiceProfile,
  normalizeVoiceId,
  normalizeVoiceSettings,
  resolveVoiceForCompanion,
  splitTextIntoProgressiveTtsChunks,
} from "../src/utils/voiceProfiles.ts";
import { classifyVoiceCommand, parseVoiceSwitchTarget } from "../src/utils/aerisVoiceCommands.ts";

test("AETHER, AERIS, ORION, LYRA, and SERA all unify cleanly onto the single Universal AI Voice (Sulafat)", () => {
  assert.equal(UNIVERSAL_GEMINI_VOICE, "Sulafat");
  assert.equal(CLIENT_UNIVERSAL_VOICE, "Sulafat");
  assert.equal(GEMINI_VOICE_OPTIONS.length, 1);
  assert.equal(GEMINI_VOICE_OPTIONS[0].id, "Sulafat");

  // Legacy aliases still normalize without crashing
  assert.equal(normalizeServerVoiceId("itachi"), "orion");
  assert.equal(normalizeServerVoiceId("mikasa"), "lyra");
  assert.equal(normalizeServerVoiceId("hinata"), "sera");
  assert.equal(normalizeVoiceId("itachi"), "orion");
  assert.equal(normalizeVoiceId("mikasa"), "lyra");
  assert.equal(normalizeVoiceId("hinata"), "sera");

  // Every voice slot shares identical Sulafat identity & defaults
  for (const id of ["aether", "aeris", "orion", "lyra", "sera"] as const) {
    assert.equal(VOICE_IDENTITIES[id].geminiVoice, "Sulafat");
    assert.equal(VOICE_IDENTITIES[id].personaName, "Universal AI Voice");
    assert.equal(VOICE_IDENTITY_METADATA[id].personaName, "Universal AI Voice");
    assert.equal(DEFAULT_PERSISTED_VOICE_SETTINGS.profiles[id].geminiVoiceOverride, "Sulafat");
    assert.equal(DEFAULT_VOICE_SETTINGS.profiles[id].geminiVoiceOverride, "Sulafat");
  }

  // Status endpoint advertises the single universal voice profile
  const status = getVoiceSystemStatus();
  assert.equal(status.universalVoice, "Sulafat");
  assert.equal(status.identities.length, 1);
  assert.equal(status.identities[0].geminiVoice, "Sulafat");

  // Legacy overrides like Charon/Gacrux/Leda are cleanly migrated to Sulafat
  const migratedServer = normalizePersistedVoiceSettings({
    activeVoice: "orion",
    profiles: {
      ...DEFAULT_PERSISTED_VOICE_SETTINGS.profiles,
      orion: { ...DEFAULT_PERSISTED_VOICE_SETTINGS.profiles.orion, geminiVoiceOverride: "Charon", speed: 1.08 },
    },
  });
  for (const id of ["aether", "aeris", "orion", "lyra", "sera"] as const) {
    assert.equal(migratedServer.profiles[id].geminiVoiceOverride, "Sulafat");
    assert.equal(migratedServer.profiles[id].speed, 1.08);
  }

  const migratedClient = normalizeVoiceSettings({
    activeVoice: "lyra",
    profiles: {
      ...DEFAULT_VOICE_SETTINGS.profiles,
      lyra: { ...DEFAULT_VOICE_SETTINGS.profiles.lyra, geminiVoiceOverride: "Gacrux", pitch: 1.05 },
    },
  });
  assert.equal(getActiveVoiceProfile(migratedClient).geminiVoiceOverride, "Sulafat");
  assert.equal(getActiveVoiceProfile(migratedClient).pitch, 1.05);
  assert.equal(resolveVoiceForCompanion(migratedClient, "aether"), "aeris");
  assert.equal(resolveVoiceForCompanion(migratedClient, "aeris"), "aeris");
});

test("Voice switching parser remains backwards compatible for existing voice commands", () => {
  assert.equal(parseVoiceSwitchTarget("AERIS, use Mikasa voice."), "lyra");
  assert.equal(parseVoiceSwitchTarget("AERIS, switch to Hinata voice."), "sera");
  assert.equal(parseVoiceSwitchTarget("AETHER, use Itachi voice."), "orion");
  assert.deepEqual(classifyVoiceCommand("AERIS, switch to Hinata voice."), {
    kind: "app",
    command: "switch_voice",
    arg: "sera",
  });
});

test("SQLite + JSON persistence round-trips universal voice tuning across all slots", () => {
  const prev = loadPersistedVoiceSettings();
  try {
    savePersistedVoiceSettings({
      ...prev,
      activeVoice: "aeris",
      profiles: {
        ...prev.profiles,
        aeris: {
          ...prev.profiles.aeris,
          speed: 1.12,
          emotion: "warm",
          geminiVoiceOverride: "Charon",
        },
      },
    });
    const reloaded = loadPersistedVoiceSettings();
    assert.equal(reloaded.profiles.aeris.geminiVoiceOverride, "Sulafat");
    assert.equal(reloaded.profiles.orion.geminiVoiceOverride, "Sulafat");
    assert.equal(reloaded.profiles.lyra.geminiVoiceOverride, "Sulafat");
    assert.equal(reloaded.profiles.sera.geminiVoiceOverride, "Sulafat");
    assert.equal(reloaded.profiles.aeris.speed, 1.12);
    assert.equal(reloaded.profiles.orion.speed, 1.12);
    assert.equal(reloaded.profiles.lyra.emotion, "warm");
    assert.ok((reloaded.updatedAt ?? 0) > 0);
  } finally {
    savePersistedVoiceSettings(prev);
  }
});

test("Universal voice descriptor contains zero copied video/music file references", () => {
  for (const id of ["aether", "aeris", "orion", "lyra", "sera"] as const) {
    const serverDesc = VOICE_IDENTITIES[id];
    const clientDesc = VOICE_IDENTITY_METADATA[id];
    assert.ok(!/\.mp4|\.mp3|\.wav|Screen_Recording|soundtrack\.mp3/i.test(JSON.stringify(serverDesc)));
    assert.ok(!/\.mp4|\.mp3|\.wav|Screen_Recording|soundtrack\.mp3/i.test(JSON.stringify(clientDesc)));
    assert.match(serverDesc.baseStylePrompt, /NO background music/i);
  }
});

test("buildTtsCacheKey reuses cached audio across AETHER/AERIS/ORION/LYRA/SERA while separating language, emotion, and text", () => {
  const base = {
    text: "Stay calm and focused.",
    voiceIdentity: "lyra" as const,
    provider: "auto" as const,
    language: "en-IN" as const,
    emotion: "adaptive" as const,
    speed: 1.0,
    pitch: 1.0,
  };
  assert.equal(buildTtsCacheKey(base), buildTtsCacheKey({ ...base, voiceIdentity: "orion" }));
  assert.equal(buildTtsCacheKey(base), buildTtsCacheKey({ ...base, voiceIdentity: "sera" }));
  assert.equal(buildTtsCacheKey(base), buildTtsCacheKey({ ...base, voiceIdentity: "aether" }));
  assert.notEqual(buildTtsCacheKey(base), buildTtsCacheKey({ ...base, language: "hi-IN" }));
  assert.notEqual(buildTtsCacheKey(base), buildTtsCacheKey({ ...base, emotion: "warm" }));
});

test("parseRetryAfterMs extracts Retry-After header seconds and message hints safely", () => {
  assert.equal(parseRetryAfterMs({ headers: { "retry-after": "7" } }), 7000);
  assert.equal(parseRetryAfterMs(new Error("Quota exceeded. Please retry in 4.5s.")), 4500);
  assert.equal(parseRetryAfterMs(new Error("Random network error")), null);
});

test("server detectLanguage accurately distinguishes Hindi, English, Marathi, Japanese, and Korean", () => {
  assert.equal(sanitizeGeminiVoiceId("Sulafat"), "Sulafat");
  assert.equal(sanitizeGeminiVoiceId("InvalidVoice123"), "");
  assert.equal(detectLanguage("सतह से आगे ध्यान से देखिए।", "hi-IN"), "hi-IN");
  assert.equal(detectLanguage("वरवरच्या पलीकडे नीट पहा. मन पूर्ण शांत झाल्यावरच खरी स्पष्टता दिसते.", "mr-IN"), "mr-IN");
  assert.equal(detectLanguage("शांत आणि केंद्रित राहा. काय करायचे ते सांगा, मी ते अचूकपणे पूर्ण करेन.", "auto"), "mr-IN");
  assert.equal(detectLanguage("Tell me what needs to be done and complete the topic with me.", "en-IN"), "en-IN");
  assert.equal(detectLanguage("私はすぐそばにいます。", "auto"), "ja-JP");
  assert.equal(detectLanguage("제가 바로 곁에 있어요.", "auto"), "ko-KR");
});

test("Hindi uses Devanagari brand pronunciation, natural pacing, and distinct HI/EN/Hinglish style guidance", () => {
  assert.equal(
    polishTextForPronunciation("मैं AETHER और AERIS के साथ काम करता हूँ।", "hi-IN"),
    "मैं ईथर और एरिस के साथ काम करता हूँ।"
  );
  assert.equal(
    polishTextForPronunciation("Welcome to AETHER and AERIS.", "en-IN"),
    "Welcome to Ether and Air-iss."
  );

  const seraHindi = shapeSpeechProsody(
    "मैं आपकी मदद करूँगी और हर बात सरल रखूँगी क्योंकि स्पष्टता महत्वपूर्ण है।",
    "sera",
    "hi-IN"
  );
  assert.ok(!seraHindi.includes(", और"));
  assert.ok(!seraHindi.includes(", क्योंकि"));

  const para = shapeSpeechProsody("पहला वाक्य\n\nदूसरा वाक्य।", "orion", "hi-IN");
  assert.equal(para, "पहला वाक्य. दूसरा वाक्य।");

  const hiStyle = buildDynamicStyleInstruction({
    descriptor: VOICE_IDENTITIES.aeris,
    language: "hi-IN",
    emotion: "adaptive",
    speed: 1.0,
    pitch: 1.0,
    sampleText: "मैं आपको बताता हूँ कि यह कैसे काम करता है।",
  });
  const hinglishStyle = buildDynamicStyleInstruction({
    descriptor: VOICE_IDENTITIES.aeris,
    language: "hi-IN",
    emotion: "adaptive",
    speed: 1.0,
    pitch: 1.0,
    sampleText: "Main aapko batata hoon ki ye system kaise kaam karta hai.",
  });
  const enStyle = buildDynamicStyleInstruction({
    descriptor: VOICE_IDENTITIES.aeris,
    language: "en-IN",
    emotion: "adaptive",
    speed: 1.0,
    pitch: 1.0,
    sampleText: "Let us break this down clearly and professionally.",
  });
  assert.match(hiStyle, /native Indian Hindi speaker/i);
  assert.match(hinglishStyle, /Hinglish/i);
  assert.match(enStyle, /professional English/i);
});

test("Progressive TTS chunking keeps medium replies single-call and extracts first streaming sentence accurately", () => {
  const medium = "This is a clear response. It explains how the system starts speaking immediately without wasting quota.";
  assert.deepEqual(splitTextIntoProgressiveTtsChunks(medium, 190, 650), [medium]);

  const longText = Array.from(
    { length: 12 },
    (_, i) => `Sentence number ${i + 1} provides clear and natural information for the listener.`
  ).join(" ");
  const progressive = splitTextIntoProgressiveTtsChunks(longText, 190, 650);
  assert.ok(progressive.length >= 2);
  assert.ok(progressive[0].length <= 190);
  assert.ok(progressive[1].length <= 650);
  assert.equal(progressive.join(" "), longText);

  const hiOpening = extractFirstCompleteSentence(
    "मैं आपको बताता हूँ कि यह प्रणाली कैसे काम करती है। इसके बाद हम अगले चरण पर चर्चा करेंगे।"
  );
  assert.ok(hiOpening);
  assert.equal(hiOpening.sentence, "मैं आपको बताता हूँ कि यह प्रणाली कैसे काम करती है।");
  assert.equal(
    "मैं आपको बताता हूँ कि यह प्रणाली कैसे काम करती है। इसके बाद हम अगले चरण पर चर्चा करेंगे।".slice(
      hiOpening.endIndex
    ),
    "इसके बाद हम अगले चरण पर चर्चा करेंगे।"
  );

  assert.equal(extractFirstCompleteSentence("Version 3.14 is loading now"), null);
  assert.equal(extractFirstCompleteSentence("```ts\nconst x = 1; // still streaming"), null);
});
