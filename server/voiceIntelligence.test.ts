import test from "node:test";
import assert from "node:assert/strict";
import {
  VOICE_IDENTITIES,
  getVoiceSystemStatus,
  normalizeServerVoiceId,
  normalizeVoiceTranscript,
  polishTextForPronunciation,
  synthesizeVoiceSpeechStream,
} from "./voiceEngine.ts";
import {
  classifyAutomationVoiceCommand,
  classifyVoiceCommand,
  normalizeVoiceTranscript as clientNormalizeTranscript,
  parseVoiceSwitchTarget,
} from "../src/utils/aerisVoiceCommands.ts";
import { normalizeVoiceId, VOICE_IDENTITY_METADATA } from "../src/utils/voiceProfiles.ts";
import { AdaptiveVad } from "../src/utils/liveVoiceClient.ts";

test("AIRA (AERIS) and ATLAS (AETHER) aliases normalize cleanly across server and client", () => {
  assert.equal(normalizeServerVoiceId("aira"), "aeris");
  assert.equal(normalizeServerVoiceId("atlas"), "aether");
  assert.equal(normalizeVoiceId("aira"), "aeris");
  assert.equal(normalizeVoiceId("atlas"), "aether");
  assert.equal(VOICE_IDENTITIES.aeris.personaName, "AIRA");
  assert.equal(VOICE_IDENTITIES.aether.personaName, "ATLAS");
  assert.equal(VOICE_IDENTITY_METADATA.aeris.personaName, "AIRA");
  assert.equal(VOICE_IDENTITY_METADATA.aether.personaName, "ATLAS");
  assert.ok(VOICE_IDENTITY_METADATA.aeris.sampleKo.length > 5);
  assert.ok(VOICE_IDENTITY_METADATA.aether.sampleKo.length > 5);
});

test("ASR transcript normalization repairs typos and detects incomplete utterances", () => {
  const s1 = normalizeVoiceTranscript("Hey either, generate a three d eagle as g l b file");
  assert.equal(s1.cleaned, "Hey AETHER, generate a 3D eagle as GLB file");
  assert.ok(s1.correctionsApplied.length >= 3);
  assert.equal(s1.looksIncomplete, false);

  const s2 = normalizeVoiceTranscript("Switch voice to eye rah and");
  assert.equal(s2.cleaned, "Switch voice to AIRA and");
  assert.equal(s2.looksIncomplete, true);

  const c1 = clientNormalizeTranscript("Open v s code with n 8 n");
  assert.equal(c1.cleaned, "Open VS Code with n8n");
});

test("Pronunciation polish handles technical terms and AETHER/AERIS/AIRA names", () => {
  const out = polishTextForPronunciation("AETHER and AERIS export GLB via API");
  assert.ok(out.includes("Ether"));
  assert.ok(out.includes("Air-iss"));
  assert.ok(out.includes("G L B"));
  assert.ok(out.includes("A P I"));
});

test("Multilingual voice commands detect switching and automation with confirmation safety", () => {
  assert.equal(parseVoiceSwitchTarget("AIRA ki voice mein bolo"), "aeris");
  assert.equal(parseVoiceSwitchTarget("Switch to ATLAS voice"), "aether");
  assert.deepEqual(classifyVoiceCommand("Hey AIRA"), { kind: "app", command: "hey_aeris" });
  assert.deepEqual(classifyVoiceCommand("Hey ATLAS"), { kind: "app", command: "hey_aether" });

  assert.equal(classifyAutomationVoiceCommand("Create a 3D eagle model")?.action, "generate_3d");
  assert.equal(classifyAutomationVoiceCommand("एक फोटो बनाओ")?.action, "generate_image");
  assert.equal(classifyAutomationVoiceCommand("이미지 생성해줘")?.action, "generate_image");
  assert.equal(classifyAutomationVoiceCommand("Open VS Code")?.action, "open_app");
  assert.equal(classifyAutomationVoiceCommand("Remind me at 7 pm")?.action, "create_reminder");
  assert.equal(classifyAutomationVoiceCommand("Google pe search karo")?.action, "search_web");
  assert.equal(classifyAutomationVoiceCommand("Go to voice settings")?.action, "navigate_aether");

  const sensitiveMsg = classifyAutomationVoiceCommand("Send a message to Rahul");
  assert.equal(sensitiveMsg?.action, "send_message");
  assert.equal(sensitiveMsg?.requiresConfirmation, true);

  const destructiveFile = classifyAutomationVoiceCommand("Delete the file report.txt");
  assert.equal(destructiveFile?.action, "manage_files");
  assert.equal(destructiveFile?.requiresConfirmation, true);
});

test("AdaptiveVad detects speech onset, barge-in, and turn completion", () => {
  const vad = new AdaptiveVad({ hangTimeMs: 500 });
  const r1 = vad.processRms(0.005, 1000, false);
  assert.equal(r1.isSpeaking, false);

  const r2 = vad.processRms(0.18, 1100, true);
  assert.equal(r2.speechStarted, true);
  assert.equal(r2.bargeIn, true);

  const r3 = vad.processRms(0.005, 1450, false);
  assert.equal(r3.turnEnded, false);

  const r4 = vad.processRms(0.005, 1700, false);
  assert.equal(r4.turnEnded, true);
});

test("Live capabilities status is honest and streaming TTS rejects honestly when GEMINI_API_KEY is unset", async () => {
  const status = getVoiceSystemStatus();
  assert.ok(Array.isArray(status.liveCapabilities) && status.liveCapabilities.length >= 4);
  const localCap = status.liveCapabilities.find((c) => c.id === "browser-continuous-vad");
  assert.equal(localCap?.available, true);

  if (!process.env.GEMINI_API_KEY?.trim()) {
    const liveCap = status.liveCapabilities.find((c) => c.id === "gemini-4-live");
    assert.equal(liveCap?.available, false);
    const stream = synthesizeVoiceSpeechStream({ text: "hello", voiceIdentity: "aeris" });
    await assert.rejects(() => stream.next(), /GEMINI_API_KEY/i);
  }
});
