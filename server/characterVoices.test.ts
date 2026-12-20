import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PERSISTED_VOICE_SETTINGS,
  VOICE_IDENTITIES,
  loadPersistedVoiceSettings,
  normalizeServerVoiceId,
  savePersistedVoiceSettings,
} from "./voiceEngine.ts";
import {
  DEFAULT_VOICE_SETTINGS,
  VOICE_IDENTITY_METADATA,
  normalizeVoiceId,
  resolveVoiceForCompanion,
} from "../src/utils/voiceProfiles.ts";
import { classifyVoiceCommand, parseVoiceSwitchTarget } from "../src/utils/aerisVoiceCommands.ts";

test("Itachi (AETHER), Mikasa (AERIS), and Hinata (AERIS) aliases map permanently to distinct slots", () => {
  assert.equal(normalizeServerVoiceId("itachi"), "orion");
  assert.equal(normalizeServerVoiceId("mikasa"), "lyra");
  assert.equal(normalizeServerVoiceId("hinata"), "sera");
  assert.equal(normalizeVoiceId("itachi"), "orion");
  assert.equal(normalizeVoiceId("mikasa"), "lyra");
  assert.equal(normalizeVoiceId("hinata"), "sera");

  assert.equal(DEFAULT_PERSISTED_VOICE_SETTINGS.aetherVoice, "orion");
  assert.equal(DEFAULT_PERSISTED_VOICE_SETTINGS.aerisVoice, "lyra");
  assert.equal(DEFAULT_VOICE_SETTINGS.aetherVoice, "orion");
  assert.equal(DEFAULT_VOICE_SETTINGS.aerisVoice, "lyra");

  assert.equal(VOICE_IDENTITIES.orion.personaName, "Itachi-inspired");
  assert.equal(VOICE_IDENTITIES.lyra.personaName, "Mikasa-inspired");
  assert.equal(VOICE_IDENTITIES.sera.personaName, "Hinata-inspired");
  assert.equal(VOICE_IDENTITY_METADATA.orion.personaName, "Itachi-inspired");
  assert.equal(VOICE_IDENTITY_METADATA.lyra.personaName, "Mikasa-inspired");
  assert.equal(VOICE_IDENTITY_METADATA.sera.personaName, "Hinata-inspired");
});

test("Voice switching handles exact Mikasa, Hinata, and Itachi commands across languages", () => {
  assert.equal(parseVoiceSwitchTarget("AERIS, use Mikasa voice."), "lyra");
  assert.equal(parseVoiceSwitchTarget("AERIS, switch to Hinata voice."), "sera");
  assert.equal(parseVoiceSwitchTarget("AERIS, switch back to Mikasa."), "lyra");
  assert.equal(parseVoiceSwitchTarget("AETHER, use Itachi voice."), "orion");
  assert.equal(parseVoiceSwitchTarget("Hinata ki aawaz mein bolo"), "sera");
  assert.equal(parseVoiceSwitchTarget("मिकासा आवाज"), "lyra");
  assert.equal(parseVoiceSwitchTarget("इटाची की आवाज"), "orion");

  assert.deepEqual(classifyVoiceCommand("AERIS, switch to Hinata voice."), {
    kind: "app",
    command: "switch_voice",
    arg: "sera",
  });
  assert.deepEqual(classifyVoiceCommand("AERIS, switch back to Mikasa."), {
    kind: "app",
    command: "switch_voice",
    arg: "lyra",
  });
});

test("AETHER always keeps Itachi-inspired voice independently of AERIS Mikasa/Hinata switching", () => {
  const withHinata = { ...DEFAULT_VOICE_SETTINGS, aerisVoice: "sera" as const, activeVoice: "sera" as const };
  assert.equal(resolveVoiceForCompanion(withHinata, "aether"), "orion");
  assert.equal(resolveVoiceForCompanion(withHinata, "aeris"), "sera");

  const withMikasa = { ...DEFAULT_VOICE_SETTINGS, aerisVoice: "lyra" as const, activeVoice: "orion" as const };
  assert.equal(resolveVoiceForCompanion(withMikasa, "aether"), "orion");
  assert.equal(resolveVoiceForCompanion(withMikasa, "aeris"), "lyra");
});

test("SQLite + JSON permanent persistence round-trips AERIS Hinata/Mikasa selection and AETHER Itachi default", () => {
  const prev = loadPersistedVoiceSettings();
  try {
    savePersistedVoiceSettings({
      ...prev,
      activeVoice: "sera",
      aetherVoice: "orion",
      aerisVoice: "sera",
    });
    const reloaded = loadPersistedVoiceSettings();
    assert.equal(reloaded.aetherVoice, "orion");
    assert.equal(reloaded.aerisVoice, "sera");
    assert.equal(reloaded.activeVoice, "sera");
    assert.ok((reloaded.updatedAt ?? 0) > 0);

    savePersistedVoiceSettings({
      ...reloaded,
      activeVoice: "lyra",
      aerisVoice: "lyra",
    });
    const reloaded2 = loadPersistedVoiceSettings();
    assert.equal(reloaded2.aetherVoice, "orion");
    assert.equal(reloaded2.aerisVoice, "lyra");
  } finally {
    savePersistedVoiceSettings(prev);
  }
});

test("Character voice descriptors contain zero copied video/music file references", () => {
  for (const id of ["orion", "lyra", "sera"] as const) {
    const serverDesc = VOICE_IDENTITIES[id];
    const clientDesc = VOICE_IDENTITY_METADATA[id];
    assert.ok(!/\.mp4|\.mp3|\.wav|Screen_Recording|soundtrack\.mp3/i.test(JSON.stringify(serverDesc)));
    assert.ok(!/\.mp4|\.mp3|\.wav|Screen_Recording|soundtrack\.mp3/i.test(JSON.stringify(clientDesc)));
    assert.match(serverDesc.baseStylePrompt, /NO background music/i);
  }
});
