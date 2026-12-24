import test from "node:test";
import assert from "node:assert/strict";
import {
  detectClientSpeechLanguage,
  getRelatedFallbackLanguages,
  normalizeSpeechLangTag,
  resolveVoiceForCompanion,
  transliterateDevanagariToLatin,
  DEFAULT_VOICE_SETTINGS,
} from "./voiceProfiles.ts";

test("normalizeSpeechLangTag converts underscore and lowercase Android tags to BCP-47", () => {
  assert.equal(normalizeSpeechLangTag("mr_IN"), "mr-IN");
  assert.equal(normalizeSpeechLangTag("hi_in"), "hi-IN");
  assert.equal(normalizeSpeechLangTag("en-us"), "en-US");
  assert.equal(normalizeSpeechLangTag("ja"), "ja");
});

test("getRelatedFallbackLanguages provides script-compatible fallbacks for Marathi and Indian languages, NOT Japanese/Korean", () => {
  const mrFallbacks = getRelatedFallbackLanguages("mr-IN");
  assert.ok(mrFallbacks.includes("hi-IN"), `Expected hi-IN fallback for mr-IN, got ${mrFallbacks.join(", ")}`);

  const jaFallbacks = getRelatedFallbackLanguages("ja-JP");
  assert.equal(jaFallbacks.length, 0, "Japanese must never fall back to English or unrelated languages");

  const koFallbacks = getRelatedFallbackLanguages("ko-KR");
  assert.equal(koFallbacks.length, 0, "Korean must never fall back to English or unrelated languages");

  const enInFallbacks = getRelatedFallbackLanguages("en-IN");
  assert.ok(
    enInFallbacks.includes("en-US") || enInFallbacks.includes("en-GB"),
    `Expected English fallback for en-IN, got ${enInFallbacks.join(", ")}`
  );
});

test("detectClientSpeechLanguage accurately distinguishes Hindi, Marathi, Japanese, Korean, and English", () => {
  assert.equal(detectClientSpeechLanguage("表面の奥を静かに見つめてください。", "en-IN"), "ja-JP");
  assert.equal(detectClientSpeechLanguage("표면 너머를 차분히 보세요.", "en-IN"), "ko-KR");
  assert.equal(detectClientSpeechLanguage("वरवरच्या पलीकडे नीट पहा. मी तुमच्या सोबत आहे.", "en-IN"), "mr-IN");
  assert.equal(detectClientSpeechLanguage("शांत आणि केंद्रित राहा. काय करायचे ते सांगा, मी ते अचूकपणे पूर्ण करेन.", "auto"), "mr-IN");
  assert.equal(detectClientSpeechLanguage("वरवरच्या पलीकडे नीट पहा. मन पूर्ण शांत झाल्यावरच खरी स्पष्टता दिसते.", "auto"), "mr-IN");
  assert.equal(detectClientSpeechLanguage("मैं यहीं आपके साथ हूँ। आराम से बताइए।", "hi-IN"), "hi-IN");
  assert.equal(detectClientSpeechLanguage("मैं यहीं आपके साथ हूँ। आराम से बताइए।", "en-IN"), "hi-IN");
  assert.equal(detectClientSpeechLanguage("Look closely beneath the surface.", "en-US"), "en-US");
});

test("resolveVoiceForCompanion routes both AETHER and AERIS to the single Universal AI Voice slot", () => {
  assert.equal(resolveVoiceForCompanion(DEFAULT_VOICE_SETTINGS, "aether"), "aeris");
  assert.equal(
    resolveVoiceForCompanion({ ...DEFAULT_VOICE_SETTINGS, aerisVoice: "lyra" }, "aeris"),
    "aeris"
  );
  assert.equal(
    resolveVoiceForCompanion({ ...DEFAULT_VOICE_SETTINGS, aerisVoice: "sera" }, "aeris"),
    "aeris"
  );
});

test("transliterateDevanagariToLatin removes Devanagari script and returns readable Latin text", () => {
  const samples = [
    "मी इथेच तुमच्या सोबत आहे.",
    "वरवरच्या पलीकडे नीट पहा.",
    "नमस्ते, मैं आपकी मदद के लिए तैयार हूँ।",
  ];
  for (const sample of samples) {
    const out = transliterateDevanagariToLatin(sample);
    assert.ok(out.length > 0, `Expected non-empty transliteration for ${sample}`);
    assert.ok(
      !/[\u0900-\u097F]/.test(out),
      `Expected no remaining Devanagari characters in "${out}"`
    );
  }
});
