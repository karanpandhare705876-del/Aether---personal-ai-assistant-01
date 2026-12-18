import assert from "node:assert/strict";
import test from "node:test";
import {
  VOICE_IDENTITIES,
  detectLanguage,
  normalizeServerVoiceId,
  sanitizeElevenLabsVoiceId,
  shapeSpeechProsody,
} from "./voiceEngine.ts";
import { splitTextIntoNaturalClauses } from "../src/utils/voiceProfiles.ts";

test("all 5 voices (AETHER, AERIS, LYRA, SERA, ORION) use distinct neural voice IDs across Gemini, OpenAI, and ElevenLabs", () => {
  const ids = Object.keys(VOICE_IDENTITIES) as Array<keyof typeof VOICE_IDENTITIES>;
  assert.deepEqual(ids.sort(), ["aeris", "aether", "lyra", "orion", "sera"]);

  const geminiVoices = new Set(ids.map((k) => VOICE_IDENTITIES[k].geminiVoice));
  const openaiVoices = new Set(ids.map((k) => VOICE_IDENTITIES[k].openaiVoice));
  const elevenVoices = new Set(ids.map((k) => VOICE_IDENTITIES[k].elevenLabsVoiceId));

  assert.equal(geminiVoices.size, 5, "Each voice should map to a distinct Gemini voice");
  assert.equal(openaiVoices.size, 5, "Each voice should map to a distinct OpenAI voice");
  assert.equal(elevenVoices.size, 5, "Each voice should map to a distinct ElevenLabs voice ID");
});

test("voices distinguish native AI defaults from original preset profiles and normalize IDs", () => {
  assert.equal(VOICE_IDENTITIES.aether.voiceAuthenticity, "native-ai");
  assert.equal(VOICE_IDENTITIES.aeris.voiceAuthenticity, "native-ai");
  assert.equal(VOICE_IDENTITIES.lyra.voiceAuthenticity, "similar-style");
  assert.equal(VOICE_IDENTITIES.sera.voiceAuthenticity, "similar-style");
  assert.equal(VOICE_IDENTITIES.orion.voiceAuthenticity, "similar-style");

  assert.equal(normalizeServerVoiceId("aeris"), "aeris");
  assert.equal(normalizeServerVoiceId("aether"), "aether");
  assert.equal(normalizeServerVoiceId("lyra"), "lyra");
  assert.equal(normalizeServerVoiceId("sera"), "sera");
  assert.equal(normalizeServerVoiceId("orion"), "orion");
  assert.equal(normalizeServerVoiceId("unknown"), "aeris");
});

test("sanitizeElevenLabsVoiceId rejects invalid inputs and keeps clean IDs", () => {
  assert.equal(sanitizeElevenLabsVoiceId("21m00Tcm4TlvDq8ikWAM"), "21m00Tcm4TlvDq8ikWAM");
  assert.equal(sanitizeElevenLabsVoiceId("  "), "");
  assert.equal(sanitizeElevenLabsVoiceId("bad id / path"), "");
  assert.equal(sanitizeElevenLabsVoiceId("short"), "");
});

test("detectLanguage and prosody shaping handle Hindi, Hinglish, and English naturally", () => {
  assert.equal(detectLanguage("नमस्ते, मैं आपकी कैसे मदद कर सकता हूँ?", "auto"), "hi-IN");
  assert.equal(detectLanguage("namaste bhai aaj kya banana hai", "auto"), "hi-IN");
  assert.equal(detectLanguage("Hello, explain distributed consensus cleanly.", "auto"), "en-IN");

  const shapedOrion = shapeSpeechProsody(
    "Pause and observe carefully. Every detail matters.",
    "orion",
    "en-IN"
  );
  assert.ok(shapedOrion.includes("..."), "Orion cadence inserts reflective sentence pause");

  const clauses = splitTextIntoNaturalClauses(
    "नमस्ते, मैं AERIS हूँ। बताइए आज क्या काम शुरू करें? Let us begin."
  );
  assert.equal(clauses.length, 3);
});
