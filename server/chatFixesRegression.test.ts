import test from "node:test";
import assert from "node:assert/strict";
import {
  computeMobileChatHeight,
  parseSseBuffer,
  safeParseSseJson,
  shouldApplyInitialSessionHydration,
} from "../src/utils/chatStreamUtils.ts";
import { analyzeHumanCommunication } from "./communicationEngine.ts";
import { classifyPromptCapabilities } from "./intelligenceCore.ts";
import { decomposeSearchQueries } from "./webSearch.ts";
import { executeAetherBrainTurn } from "./aetherBrain.ts";

test("parseSseBuffer handles CRLF, split chunks, multi-line data, comments, and EOF flush cleanly", () => {
  const part1 =
    ": keepalive\r\nevent: meta\r\ndata: {\"provider\":\"builtin\"}\r\n\r\nevent: chunk\r\ndata: {\"text\":\"Hel";
  const step1 = parseSseBuffer(part1, false);
  assert.equal(step1.events.length, 1);
  assert.equal(step1.events[0].event, "meta");
  assert.deepEqual(safeParseSseJson(step1.events[0].data), {
    provider: "builtin",
  });

  const part2 = `${step1.remainder}lo\"}\r\n\r\nevent: chunk\ndata: line1\ndata: line2`;
  const step2 = parseSseBuffer(part2, false);
  assert.equal(step2.events.length, 1);
  assert.equal(step2.events[0].event, "chunk");
  assert.deepEqual(safeParseSseJson(step2.events[0].data), {
    text: "Hello",
  });

  // Final EOF flush emits the trailing incomplete frame without double-blank-line
  const step3 = parseSseBuffer(step2.remainder, true);
  assert.equal(step3.events.length, 1);
  assert.equal(step3.events[0].event, "chunk");
  assert.equal(step3.events[0].data, "line1\nline2");
  assert.equal(step3.remainder, "");

  // Malformed JSON never throws
  assert.equal(safeParseSseJson("{broken-json"), null);
});

test("computeMobileChatHeight & shouldApplyInitialSessionHydration enforce safe mobile sizing and session isolation", () => {
  // Keyboard open: visualViewport shrinks to 480px while window.innerHeight is 844px
  const kbOpenHeight = computeMobileChatHeight(480, 844, 0, 56);
  assert.equal(kbOpenHeight, 480 - 56);

  // Full viewport / no keyboard open returns null so 100dvh applies cleanly
  assert.equal(computeMobileChatHeight(0, 720, 0, 52), null);
  assert.equal(computeMobileChatHeight(844, 844, 0, 56), null);

  // Never overwrite once user interacted or already has multiple/non-empty chats
  assert.equal(
    shouldApplyInitialSessionHydration({
      userInteracted: false,
      conversationCount: 1,
      activeMessagesLength: 0,
    }),
    true
  );
  assert.equal(
    shouldApplyInitialSessionHydration({
      userInteracted: true,
      conversationCount: 1,
      activeMessagesLength: 0,
    }),
    false
  );
  assert.equal(
    shouldApplyInitialSessionHydration({
      userInteracted: false,
      conversationCount: 1,
      activeMessagesLength: 2,
    }),
    false
  );
});

test("Factual Hinglish query triggers web search research classification and clean sub-query extraction", () => {
  const searchOnCap = classifyPromptCapabilities({
    prompt: "World ka sabse richest person kon hai?",
    deepThinkingRequested: false,
    webSearchRequested: true,
    hasAttachments: false,
    hasMemoryContext: false,
    hasKnowledgeContext: false,
  });
  assert.equal(searchOnCap.needsWebResearch, true);

  const searchOffCap = classifyPromptCapabilities({
    prompt: "World ka sabse richest person kon hai?",
    deepThinkingRequested: false,
    webSearchRequested: false,
    hasAttachments: false,
    hasMemoryContext: false,
    hasKnowledgeContext: false,
  });
  assert.equal(searchOffCap.needsWebResearch, false);

  const subQueries = decomposeSearchQueries("World ka sabse richest person kon hai?");
  assert.ok(
    subQueries.some((q) => /^World richest person$/i.test(q)),
    `Expected clean Hinglish core sub-query in ${JSON.stringify(subQueries)}`
  );
});

test("Context-aware follow-up phrases ('Karo on', 'Do it', 'Enable it', 'Haan', 'Usko on karo', 'Wahi karo', 'Continue') resolve immediate assistant action", () => {
  const historyWithWebOffer = [
    { role: "user" as const, content: "World ka sabse richest person kon hai?" },
    {
      role: "assistant" as const,
      content:
        "Live verification is unavailable right now because Web Search is off. Turn Web Search ON and I can check live rankings.",
    },
  ];

  const webConfirmPhrases = [
    "Karo on.",
    "Usko on karo",
    "Do it",
    "Enable it",
    "Turn it on",
    "Wahi karo",
    "Haan",
  ];

  for (const phrase of webConfirmPhrases) {
    const analysis = analyzeHumanCommunication({
      prompt: phrase,
      history: historyWithWebOffer,
    });
    assert.equal(
      analysis.actionFollowUp?.type,
      "enable_web_search",
      `Expected enable_web_search for "${phrase}", got ${JSON.stringify(analysis.actionFollowUp)}`
    );
    assert.equal(
      analysis.actionFollowUp?.targetQuery,
      "World ka sabse richest person kon hai?",
      `Expected targetQuery preserved for "${phrase}"`
    );
    assert.equal(analysis.isFollowUp, true, `Expected isFollowUp=true for "${phrase}"`);
    assert.notEqual(analysis.intent, "casual_chat", `Should not classify "${phrase}" as casual_chat`);
  }

  // Continuation follow-up on teaching step offer
  const contAnalysis = analyzeHumanCommunication({
    prompt: "Continue",
    history: [
      { role: "user", content: "Python seekhna hai" },
      {
        role: "assistant",
        content: "Here is a 4-stage learning plan. Tell me your level and we can begin Step 1 immediately.",
      },
    ],
  });
  assert.equal(contAnalysis.actionFollowUp?.type, "continue_topic");
  assert.equal(contAnalysis.actionFollowUp?.targetQuery, "Python seekhna hai");
});

test("executeAetherBrainTurn enables Web Search on 'Karo on.', rejects honestly in Strict Offline Mode, and streams single non-duplicated chunks", async () => {
  const history = [
    { role: "user" as const, content: "World ka sabse richest person kon hai?" },
  ];

  // Turn 1 with Web Search OFF (explicit user setting)
  const turn1Chunks: string[] = [];
  const turn1 = await executeAetherBrainTurn({
    messages: history,
    webSearch: false,
    forceOffline: false,
    activeCompanion: "aeris",
    onChunk: (c) => turn1Chunks.push(c),
  });
  assert.equal(turn1.ok, true);
  assert.equal(turn1Chunks.join(""), turn1.reply);
  assert.match(turn1.reply, /Web Search/i);

  // Turn 2: User replies "Karo on." -> must set enableWebSearch: true in meta, search prior query, never re-ask to enable Web Search
  const turn2States: string[] = [];
  const turn2Chunks: string[] = [];
  let turn2MetaEnableWebSearch: boolean | undefined;
  const turn2 = await executeAetherBrainTurn({
    messages: [
      ...history,
      { role: "assistant", content: turn1.reply },
      { role: "user", content: "Karo on." },
    ],
    webSearch: false,
    forceOffline: false,
    activeCompanion: "aeris",
    onState: (s) => turn2States.push(s),
    onMeta: (m) => {
      turn2MetaEnableWebSearch = m.interfaceCommand?.enableWebSearch;
    },
    onChunk: (c) => turn2Chunks.push(c),
  });
  assert.equal(turn2.ok, true);
  assert.equal(turn2Chunks.join(""), turn2.reply);
  assert.ok(turn2States.includes("searching"), "Expected 'searching' state on confirmed Web Search follow-up");
  assert.equal(turn2MetaEnableWebSearch, true, "Expected meta.interfaceCommand.enableWebSearch === true");
  assert.ok(
    !/Web Search ON karke try|Enable \*\*Web Search\*\*/i.test(turn2.reply),
    `Should not ask user to enable Web Search again after confirmation. Got: ${turn2.reply}`
  );

  // Strict Offline Mode: "Karo on." must NOT emit enableWebSearch: true and must explain offline restriction honestly
  let strictMetaEnableWebSearch: boolean | undefined;
  const strictTurn = await executeAetherBrainTurn({
    messages: [
      ...history,
      { role: "assistant", content: turn1.reply },
      { role: "user", content: "Karo on." },
    ],
    webSearch: false,
    modelRouterPref: { mode: "auto", operatingMode: "offline" },
    activeCompanion: "aeris",
    onMeta: (m) => {
      strictMetaEnableWebSearch = m.interfaceCommand?.enableWebSearch;
    },
  });
  assert.equal(strictTurn.ok, true);
  assert.notEqual(strictMetaEnableWebSearch, true);
  assert.match(strictTurn.reply, /Strict Offline Mode/i);

  // Pre-aborted signal handling
  const abortController = new AbortController();
  abortController.abort();
  const abortedTurn = await executeAetherBrainTurn({
    messages: [{ role: "user", content: "Explain event loop" }],
    signal: abortController.signal,
  });
  assert.equal(abortedTurn.ok, false);
  assert.equal(abortedTurn.errorCode, "ABORTED");
});
