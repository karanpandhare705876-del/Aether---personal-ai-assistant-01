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

test("all 3 character voices (MIKASA, HINATA, ITACHI) use distinct neural voice IDs across Gemini, OpenAI, and ElevenLabs", () => {
  const ids = Object.keys(VOICE_IDENTITIES) as Array<keyof typeof VOICE_IDENTITIES>;
  assert.deepEqual(ids.sort(), ["hinata", "itachi", "mikasa"]);

  const geminiVoices = new Set(ids.map((k) => VOICE_IDENTITIES[k].geminiVoice));
  const openaiVoices = new Set(ids.map((k) => VOICE_IDENTITIES[k].openaiVoice));
  const elevenVoices = new Set(ids.map((k) => VOICE_IDENTITIES[k].elevenLabsVoiceId));

  assert.equal(geminiVoices.size, 3, "Each voice should map to a distinct Gemini voice");
  assert.equal(openaiVoices.size, 3, "Each voice should map to a distinct OpenAI voice");
  assert.equal(elevenVoices.size, 3, "Each voice should map to a distinct ElevenLabs voice ID");
});

test("character voice presets disclose synthesized style honestly and normalize legacy IDs", () => {
  assert.equal(VOICE_IDENTITIES.mikasa.voiceAuthenticity, "similar-style");
  assert.equal(VOICE_IDENTITIES.hinata.voiceAuthenticity, "similar-style");
  assert.equal(VOICE_IDENTITIES.itachi.voiceAuthenticity, "similar-style");

  assert.equal(normalizeServerVoiceId("aeris"), "mikasa");
  assert.equal(normalizeServerVoiceId("aether"), "itachi");
  assert.equal(normalizeServerVoiceId("unknown"), "mikasa");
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

  const shapedItachi = shapeSpeechProsody(
    "Pause and observe carefully. Every detail matters.",
    "itachi",
    "en-IN"
  );
  assert.ok(shapedItachi.includes("..."), "Itachi cadence inserts reflective sentence pause");

  const clauses = splitTextIntoNaturalClauses(
    "नमस्ते, मैं AERIS हूँ। बताइए आज क्या काम शुरू करें? Let us begin."
  );
  assert.equal(clauses.length, 3);
});
