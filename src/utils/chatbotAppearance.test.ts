import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_CHATBOT_BG_OPACITY,
  DEFAULT_CHATBOT_DISPLAY_LEVEL,
  clampChatbotDisplayLevel,
  clampChatbotOpacity,
  describeChatbotDisplayLevel,
  describeChatbotOpacity,
  getChatbotInputBackgroundStyle,
  getChatbotPanelBackgroundStyle,
} from "./chatbotAppearance";

test("preserves existing default chatbot display size (40%) and opaque default background (96%)", () => {
  assert.equal(DEFAULT_CHATBOT_DISPLAY_LEVEL, 40);
  assert.equal(describeChatbotDisplayLevel(DEFAULT_CHATBOT_DISPLAY_LEVEL), "Medium");
  assert.equal(DEFAULT_CHATBOT_BG_OPACITY, 96);
  assert.equal(describeChatbotOpacity(DEFAULT_CHATBOT_BG_OPACITY), "Opaque");
});

test("clamps chatbot opacity and display size strictly to 0..100", () => {
  assert.equal(clampChatbotOpacity(-15), 0);
  assert.equal(clampChatbotOpacity(50.4), 50);
  assert.equal(clampChatbotOpacity(125), 100);
  assert.equal(clampChatbotOpacity(Number.NaN), DEFAULT_CHATBOT_BG_OPACITY);

  assert.equal(clampChatbotDisplayLevel(-1), 0);
  assert.equal(clampChatbotDisplayLevel(10), 10);
  assert.equal(clampChatbotDisplayLevel(999), 100);
  assert.equal(clampChatbotDisplayLevel(Number.NaN), DEFAULT_CHATBOT_DISPLAY_LEVEL);
});

test("background-only opacity styles make 0% transparent, 50% translucent, 100% opaque without dimming text/controls", () => {
  const transparent = getChatbotPanelBackgroundStyle(0);
  assert.equal(transparent.backgroundColor, "rgba(5, 10, 22, 0.00)");
  assert.equal(transparent.opacity, undefined);

  const half = getChatbotPanelBackgroundStyle(50);
  assert.equal(half.backgroundColor, "rgba(5, 10, 22, 0.50)");
  assert.equal(half.backdropFilter, "blur(10px)");
  assert.equal(half.opacity, undefined);

  const opaque = getChatbotPanelBackgroundStyle(100);
  assert.equal(opaque.backgroundColor, "rgba(5, 10, 22, 1.00)");
  assert.equal(opaque.backdropFilter, undefined);
  assert.equal(opaque.opacity, undefined);

  const inputAtZero = getChatbotInputBackgroundStyle(0);
  assert.equal(inputAtZero.backgroundColor, "rgba(2, 6, 16, 0.28)");
  assert.equal(inputAtZero.opacity, undefined);
});
