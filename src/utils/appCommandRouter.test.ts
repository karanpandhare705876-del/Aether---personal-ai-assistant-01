import assert from "node:assert/strict";
import test from "node:test";
import {
  detectAddressedCompanion,
  detectCommandLanguage,
  parseConfirmationReply,
  routeAppCommand,
} from "./appCommandRouter";
import {
  clampDisplayScale,
  clampHologramBrightness,
  normalizeDisplaySettings,
} from "./displaySettings";

test("routes all 10 user example commands accurately", () => {
  const cases: Array<[string, Record<string, unknown>]> = [
    ["AERIS ka hologram open karo.", { type: "open_hologram" }],
    ["AETHER Core open karo.", { type: "open_core" }],
    ["Settings kholo.", { type: "open_settings" }],
    ["Voice settings open karo.", { type: "open_voice_studio" }],
    ["Voice Studio open karo.", { type: "open_voice_studio" }],
    [
      "Hologram ki brightness badhao.",
      { type: "hologram_brightness", mode: "increase" },
    ],
    ["Hologram hide karo.", { type: "hologram_visibility", visible: false }],
    ["Display size increase karo.", { type: "display_scale", mode: "increase" }],
    ["Dark mode enable karo.", { type: "set_theme", theme: "dark" }],
    ["Home screen par wapas jao.", { type: "navigate", target: "dashboard" }],
  ];

  for (const [input, expected] of cases) {
    const res = routeAppCommand(input);
    assert.equal(res.kind, "command", `Expected command for: ${input}`);
    assert.equal(res.requiresConfirmation, false, `Should not ask confirm for: ${input}`);
    for (const [k, v] of Object.entries(expected)) {
      assert.equal(
        (res.command as unknown as Record<string, unknown>)[k],
        v,
        `Mismatch for "${input}" field "${k}"`
      );
    }
  }
});

test("routes Short Chatbot, Full Chatbot, Open/Close Chatbot, Home, Hologram, and Settings", () => {
  const navCases: Array<[string, string]> = [
    ["Open Settings", "open_settings"],
    ["Open Hologram", "open_hologram"],
    ["Open Short Chatbot", "open_short_chatbot"],
    ["chota chatbot kholo", "open_short_chatbot"],
    ["छोटा चैटबॉट खोलो", "open_short_chatbot"],
    ["Open Full Chatbot", "open_full_chatbot"],
    ["full chatbot kholo", "open_full_chatbot"],
    ["Open Chatbot", "open_full_chatbot"],
    ["chatbot kholo", "open_full_chatbot"],
    ["चैटबॉट खोलो", "open_full_chatbot"],
    ["Close Chatbot", "close_chatbot"],
    ["chatbot band karo", "close_chatbot"],
    ["chota chatbot band karo", "close_chatbot"],
    ["चैटबॉट बंद करो", "close_chatbot"],
    ["Go to Home", "navigate"],
  ];

  for (const [input, expectedType] of navCases) {
    const res = routeAppCommand(input);
    assert.equal(res.kind, "command", `Expected command for: ${input}`);
    assert.equal(
      res.command.type,
      expectedType,
      `Expected ${expectedType} for "${input}", got ${res.command.type}`
    );
  }
});

test("supports Hindi (Devanagari) and English variations", () => {
  const hiSettings = routeAppCommand("सेटिंग्स खोलो");
  assert.equal(hiSettings.kind, "command");
  assert.equal(hiSettings.lang, "hi");
  assert.equal(hiSettings.command.type, "open_settings");

  const hiVoice = routeAppCommand("वॉइस स्टूडियो खोलो");
  assert.equal(hiVoice.kind, "command");
  assert.equal(hiVoice.command.type, "open_voice_studio");

  const hiHide = routeAppCommand("होलोग्राम छुपाओ");
  assert.equal(hiHide.kind, "command");
  assert.equal(hiHide.command.type, "hologram_visibility");
  if (hiHide.command.type === "hologram_visibility") {
    assert.equal(hiHide.command.visible, false);
  }

  const hiLight = routeAppCommand("लाइट मोड चालू करो");
  assert.equal(hiLight.kind, "command");
  assert.equal(hiLight.command.type, "set_theme");
  if (hiLight.command.type === "set_theme") {
    assert.equal(hiLight.command.theme, "light");
  }

  const enShow = routeAppCommand("Show hologram");
  assert.equal(enShow.kind, "command");
  assert.equal(enShow.command.type, "hologram_visibility");
  if (enShow.command.type === "hologram_visibility") {
    assert.equal(enShow.command.visible, true);
  }

  const enBrightness = routeAppCommand("Set hologram brightness to 130%");
  assert.equal(enBrightness.kind, "command");
  assert.equal(enBrightness.command.type, "hologram_brightness");
  if (enBrightness.command.type === "hologram_brightness") {
    assert.equal(enBrightness.command.mode, "set");
    assert.equal(enBrightness.command.value, 130);
  }

  const enIde = routeAppCommand("Open IDE");
  assert.equal(enIde.kind, "command");
  assert.equal(enIde.command.type, "navigate");
  if (enIde.command.type === "navigate") {
    assert.equal(enIde.command.target, "chatbot");
    assert.equal(enIde.command.tab, "ide");
  }

  const enMode = routeAppCommand("Enable offline mode");
  assert.equal(enMode.kind, "command");
  assert.equal(enMode.command.type, "set_engine_mode");
  if (enMode.command.type === "set_engine_mode") {
    assert.equal(enMode.command.mode, "local-only");
  }
});

test("supports voice, audio, animation, and AI mode controls", () => {
  const mute = routeAppCommand("mute karo");
  assert.equal(mute.kind, "command");
  assert.equal(mute.command.type, "set_muted");

  const webOff = routeAppCommand("turn off web search");
  assert.equal(webOff.kind, "command");
  assert.equal(webOff.command.type, "set_web_search");
  if (webOff.command.type === "set_web_search") {
    assert.equal(webOff.command.enabled, false);
  }

  const deepOn = routeAppCommand("enable deep thinking");
  assert.equal(deepOn.kind, "command");
  assert.equal(deepOn.command.type, "set_deep_thinking");
  if (deepOn.command.type === "set_deep_thinking") {
    assert.equal(deepOn.command.enabled, true);
  }

  const quality = routeAppCommand("set animation quality to low");
  assert.equal(quality.kind, "command");
  assert.equal(quality.command.type, "set_animation_quality");
  if (quality.command.type === "set_animation_quality") {
    assert.equal(quality.command.quality, "low");
  }

  const langHi = routeAppCommand("switch voice language to Hindi");
  assert.equal(langHi.kind, "command");
  assert.equal(langHi.command.type, "set_voice_language");
  if (langHi.command.type === "set_voice_language") {
    assert.equal(langHi.command.language, "hi-IN");
  }
});

test("requires confirmation for destructive, security-sensitive, and external actions", () => {
  const destructive = [
    "clear all chats",
    "saari chat history clear karo",
    "reset all settings",
    "reset voice settings",
    "delete all tasks",
    "sign out",
    "email bhejo",
    "delete file",
  ];
  for (const input of destructive) {
    const res = routeAppCommand(input);
    assert.equal(res.kind, "command", `Expected command for: ${input}`);
    assert.equal(
      res.requiresConfirmation,
      true,
      `Expected confirmation required for: ${input}`
    );
    assert.ok(res.confirmPrompt && res.confirmPrompt.length > 8);
  }
});

test("asks one short clarification when a command is ambiguous", () => {
  const ambiguous = ["size badhao", "open karo", "mode change karo", "brightness"];
  for (const input of ambiguous) {
    const res = routeAppCommand(input);
    assert.equal(res.kind, "clarify", `Expected clarify for: ${input}`);
    assert.ok(res.question.length > 8 && res.question.includes("?"));
  }
});

test("passes regular conversational questions untouched to the Intelligence Core", () => {
  const questions = [
    "What is dark mode?",
    "How do I increase hologram brightness?",
    "Explain quantum entanglement in simple terms",
    "Settings kya hota hai?",
    "डार्क मोड क्या है?",
    "Write a TypeScript function to reverse a string",
  ];
  for (const input of questions) {
    const res = routeAppCommand(input);
    assert.equal(res.kind, "none", `Should not intercept normal question: ${input}`);
  }
});

test("parses confirmation replies and normalizes display settings bounds", () => {
  assert.equal(parseConfirmationReply("haan"), "confirm");
  assert.equal(parseConfirmationReply("Yes!"), "confirm");
  assert.equal(parseConfirmationReply("हाँ"), "confirm");
  assert.equal(parseConfirmationReply("nahi"), "cancel");
  assert.equal(parseConfirmationReply("Cancel"), "cancel");
  assert.equal(parseConfirmationReply("open settings"), null);

  assert.equal(detectCommandLanguage("सेटिंग्स खोलो"), "hi");
  assert.equal(detectCommandLanguage("Settings kholo"), "hinglish");
  assert.equal(detectCommandLanguage("Open settings"), "en");

  assert.equal(clampDisplayScale(2.5), 1.3);
  assert.equal(clampDisplayScale(0.2), 0.85);
  assert.equal(clampHologramBrightness(5), 1.6);
  assert.equal(clampHologramBrightness(0.1), 0.4);
  const norm = normalizeDisplaySettings({
    theme: "light",
    displayScale: 1.1,
    hologramBrightness: 1.25,
    hologramVisible: false,
  });
  assert.deepEqual(norm, {
    theme: "light",
    displayScale: 1.1,
    hologramBrightness: 1.25,
    hologramVisible: false,
  });
});

test("detects addressed AETHER/AERIS companion identity across English, Hinglish, Devanagari, and voice typos", () => {
  assert.equal(detectAddressedCompanion("AERIS, search this on the web"), "aeris");
  assert.equal(detectAddressedCompanion("AETHER, explain this"), "aether");
  assert.equal(detectAddressedCompanion("एरिस बताओ"), "aeris");
  assert.equal(detectAddressedCompanion("एथर समझाओ"), "aether");
  assert.equal(detectAddressedCompanion("ईथर सुनो"), "aether");
  assert.equal(detectAddressedCompanion("hey heiress open"), "aeris");
  assert.equal(detectAddressedCompanion("What is the weather today?"), null);
});

test("routes companion identity, 3D Studio, and bare clarification prompts cleanly", () => {
  const aerisHolo = routeAppCommand("AERIS, open your hologram.");
  assert.equal(aerisHolo.kind, "command");
  assert.equal(aerisHolo.command.type, "open_hologram");

  const aetherCore = routeAppCommand("AETHER, open your core.");
  assert.equal(aetherCore.kind, "command");
  assert.equal(aetherCore.command.type, "open_core");

  const openAeris = routeAppCommand("Open AERIS.");
  assert.equal(openAeris.kind, "command");
  assert.equal(openAeris.command.type, "open_hologram");

  const openAether = routeAppCommand("Open AETHER.");
  assert.equal(openAether.kind, "command");
  assert.equal(openAether.command.type, "open_core");

  const studio3d = routeAppCommand("Open the 3D Studio.");
  assert.equal(studio3d.kind, "command");
  assert.equal(studio3d.command.type, "navigate");
  if (studio3d.command.type === "navigate") {
    assert.equal(studio3d.command.target, "chatbot");
    assert.equal(studio3d.command.tab, "images");
  }

  const clarifyMode = routeAppCommand("Change the AI mode.");
  assert.equal(clarifyMode.kind, "clarify");
  assert.ok(clarifyMode.question.includes("?"));

  const clarifyImage = routeAppCommand("Generate an image.");
  assert.equal(clarifyImage.kind, "clarify");
  assert.ok(clarifyImage.question.includes("?"));
});

