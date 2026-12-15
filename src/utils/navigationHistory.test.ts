import assert from "node:assert/strict";
import test from "node:test";
import {
  VALID_CHATBOT_TABS,
  buildLocationHash,
  createHistoryState,
  isValidChatbotTab,
  parseLocationHash,
} from "./navigationHistory.ts";

test("parseLocationHash handles dashboard, voice, chatbot, and nested workspace tabs", () => {
  assert.deepEqual(parseLocationHash(""), { page: "dashboard", tab: "chat" });
  assert.deepEqual(parseLocationHash("#dashboard"), { page: "dashboard", tab: "chat" });
  assert.deepEqual(parseLocationHash("#voice"), { page: "voice", tab: "chat" });
  assert.deepEqual(parseLocationHash("#chatbot"), { page: "chatbot", tab: "chat" });
  assert.deepEqual(parseLocationHash("#chatbot/ide"), { page: "chatbot", tab: "ide" });
  assert.deepEqual(parseLocationHash("#chatbot/projects"), {
    page: "chatbot",
    tab: "projects",
  });
  assert.deepEqual(parseLocationHash("#chatbot/unknown-tab"), {
    page: "chatbot",
    tab: "chat",
  });
  assert.deepEqual(parseLocationHash("#anything-invalid"), {
    page: "dashboard",
    tab: "chat",
  });
});

test("buildLocationHash produces consistent URL hashes for all valid workspace routes", () => {
  assert.equal(buildLocationHash("dashboard", "ide"), "#dashboard");
  assert.equal(buildLocationHash("voice", "chat"), "#voice");
  assert.equal(buildLocationHash("chatbot", "chat"), "#chatbot");
  for (const tab of VALID_CHATBOT_TABS) {
    assert.equal(isValidChatbotTab(tab), true);
    if (tab !== "chat") {
      assert.equal(buildLocationHash("chatbot", tab), `#chatbot/${tab}`);
      assert.deepEqual(parseLocationHash(buildLocationHash("chatbot", tab)), {
        page: "chatbot",
        tab,
      });
    }
  }
});

test("createHistoryState tags navigation entries cleanly for popstate recovery", () => {
  const base = createHistoryState("dashboard", "chat", true);
  assert.equal(base.aetherNav, true);
  assert.equal(base.isBase, true);
  assert.equal(base.page, "dashboard");

  const nested = createHistoryState("chatbot", "integrations", false);
  assert.equal(nested.aetherNav, true);
  assert.equal(nested.isBase, false);
  assert.equal(nested.page, "chatbot");
  assert.equal(nested.tab, "integrations");
});
