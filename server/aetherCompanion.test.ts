import test from "node:test";
import assert from "node:assert/strict";
import {
  CORE_LANGUAGES,
  detectInterfaceSwitchCommand,
  detectTextLanguage,
  listSupportedLanguages,
  registerCustomLanguage,
} from "./languageEngine.ts";
import { tryDeterministicLocalUtility } from "./localAssistant.ts";
import { classifyPromptCapabilities } from "./intelligenceCore.ts";
import {
  analyzeHumanCommunication,
  generateIndependentCommunicationReply,
} from "./communicationEngine.ts";
import { detectLanguage } from "./voiceEngine.ts";
import {
  dismissProactiveNotification,
  evaluateProactiveOpportunity,
  isWithinQuietHours,
  recordUserContextSnapshot,
  resetProactiveStateForTest,
  updateProactiveSettings,
} from "./proactiveEngine.ts";

test("Core 20+ language registry & custom language registration", () => {
  assert.equal(CORE_LANGUAGES.length, 20);
  const codes = new Set(CORE_LANGUAGES.map((l) => l.code));
  for (const reqCode of [
    "en",
    "hi",
    "hinglish",
    "mr",
    "ja",
    "ko",
    "zh",
    "es",
    "fr",
    "de",
    "ar",
    "pt",
    "ru",
    "it",
    "bn",
    "ta",
    "te",
    "gu",
    "pa",
    "ur",
  ]) {
    assert.ok(codes.has(reqCode), `Missing language ${reqCode}`);
  }
  const dutch = registerCustomLanguage({
    code: "nl",
    name: "Dutch",
    nativeName: "Nederlands",
    speechLocale: "nl-NL",
  });
  assert.equal(dutch.code, "nl");
  assert.ok(listSupportedLanguages().some((l) => l.code === "nl"));
});

test("Test 1: Hinglish Greeting & AERIS Identity without web search", () => {
  const cap = classifyPromptCapabilities({
    prompt: "Hi, tumhara naam kya hai?",
    deepThinkingRequested: false,
    webSearchRequested: true,
    hasAttachments: false,
    hasMemoryContext: false,
    hasKnowledgeContext: false,
  });
  assert.equal(cap.needsWebResearch, false);

  const reply = tryDeterministicLocalUtility("Hi, tumhara naam kya hai?", [], {
    voiceIdentity: "mikasa",
  });
  assert.ok(reply);
  assert.match(reply.content, /Mera naam AERIS hai/i);
});

test("Test 2: English Fluency Check & Switch", () => {
  const reply = tryDeterministicLocalUtility("Can you speak English?", []);
  assert.ok(reply);
  assert.match(reply.content, /English/i);
  assert.ok(!/[\u0900-\u097F]/.test(reply.content));
});

test("Test 3: Marathi Conversation", () => {
  assert.equal(detectTextLanguage("तुला मराठी बोलता येते का?"), "mr");
  const reply = tryDeterministicLocalUtility("तुला मराठी बोलता येते का?", []);
  assert.ok(reply);
  assert.match(reply.content, /मराठी/);
});

test("Test 4: Japanese Conversation", () => {
  assert.equal(detectTextLanguage("こんにちは。元気ですか？"), "ja");
  const reply = tryDeterministicLocalUtility("こんにちは。元気ですか？", []);
  assert.ok(reply);
  assert.match(reply.content, /[\u3040-\u309F\u30A0-\u30FF]/);
});

test("Test 5: Mid-Conversation Immediate Language Switch (Hindi) & Continuity", () => {
  const switchReply = tryDeterministicLocalUtility("Ab Hindi mein baat karo.", [], {
    history: [
      { role: "user", content: "Hi, tumhara naam kya hai?" },
      { role: "assistant", content: "Hi! Mera naam AERIS hai." },
    ],
  });
  assert.ok(switchReply);
  assert.match(switchReply.content, /हिंदी/);

  const followUp = tryDeterministicLocalUtility("What is artificial intelligence?", [], {
    history: [
      { role: "user", content: "Ab Hindi mein baat karo." },
      { role: "assistant", content: switchReply.content },
    ],
  });
  assert.ok(followUp);
  assert.match(followUp.content, /[\u0900-\u097F]/);
});

test("Test 6: Mixed Hinglish Explanation (how an AI model learns)", () => {
  const reply = tryDeterministicLocalUtility(
    "Mujhe explain karo how an AI model learns.",
    []
  );
  assert.ok(reply);
  assert.match(reply.content, /(AI model|patterns|weights|loss|dataset)/i);
  assert.match(reply.content, /(seekhta|data|step|samjho)/i);
});

test("Test 7: Context Continuity Across Follow-Ups (Explain AI training -> second step)", () => {
  const step1 = tryDeterministicLocalUtility("Explain AI training.", []);
  assert.ok(step1);
  assert.match(step1.content, /1\./);

  const step2 = tryDeterministicLocalUtility("Now explain its second step.", [], {
    history: [
      { role: "user", content: "Explain AI training." },
      { role: "assistant", content: step1.content },
    ],
  });
  assert.ok(step2);
  assert.match(step2.content, /Step 2/i);
  assert.match(step2.content, /(Clean|Tokenize|Data|prep)/i);
});

test("Test 8: Personalized Learning (Python beginner Hinglish)", () => {
  const reply = tryDeterministicLocalUtility("Mujhe Python beginner level se sikhao.", []);
  assert.ok(reply);
  assert.match(reply.content, /Python/i);
  assert.match(reply.content, /(Step 1|variable|print|loop|exercise)/i);
});

test("Test 9: Web Search Routing Accuracy", () => {
  const conceptual = classifyPromptCapabilities({
    prompt: "What is artificial intelligence?",
    deepThinkingRequested: false,
    webSearchRequested: true,
    hasAttachments: false,
    hasMemoryContext: false,
    hasKnowledgeContext: false,
  });
  assert.equal(conceptual.needsWebResearch, false);

  const liveSearch = classifyPromptCapabilities({
    prompt: "Find the latest AI research.",
    deepThinkingRequested: false,
    webSearchRequested: true,
    hasAttachments: false,
    hasMemoryContext: false,
    hasKnowledgeContext: false,
  });
  assert.equal(liveSearch.needsWebResearch, true);
});

test("Grammar coaching handles 'I am go to school.' cleanly without web search", () => {
  const cap = classifyPromptCapabilities({
    prompt: "I am go to school.",
    deepThinkingRequested: false,
    webSearchRequested: true,
    hasAttachments: false,
    hasMemoryContext: false,
    hasKnowledgeContext: false,
  });
  assert.equal(cap.needsWebResearch, false);

  const reply = tryDeterministicLocalUtility("I am go to school.", []);
  assert.ok(reply);
  assert.match(reply.content, /\*\*going\*\*/i);
});

test("Tests 10-13: Proactive AI Friend Check-In, Project Follow-up, Quiet Hours/DND, Disable & Backoff", () => {
  resetProactiveStateForTest();

  updateProactiveSettings({
    proactiveEnabled: true,
    autoCheckIns: true,
    doNotDisturb: false,
    quietHoursEnabled: false,
    inactivityDelayMinutes: 30,
  });
  recordUserContextSnapshot({
    lastInteractionAt: Date.now() - 45 * 60_000,
    preferredLanguage: "hinglish",
    unfinishedProjects: [],
    pendingTasks: [],
  });
  const checkInOutcome = evaluateProactiveOpportunity();
  assert.equal(checkInOutcome.triggered, true);
  assert.ok(checkInOutcome.notification);
  assert.equal(checkInOutcome.notification.kind, "friendly_checkin");

  resetProactiveStateForTest();
  updateProactiveSettings({
    proactiveEnabled: true,
    projectFollowUps: true,
    quietHoursEnabled: false,
    doNotDisturb: false,
    inactivityDelayMinutes: 15,
  });
  recordUserContextSnapshot({
    lastInteractionAt: Date.now() - 30 * 60_000,
    preferredLanguage: "hinglish",
    unfinishedProjects: [{ id: "proj-1", name: "Smart Weather Dashboard" }],
  });
  const projOutcome = evaluateProactiveOpportunity();
  assert.equal(projOutcome.triggered, true);
  assert.equal(projOutcome.notification?.kind, "project_followup");
  assert.match(projOutcome.notification?.message || "", /Smart Weather Dashboard/);

  assert.equal(isWithinQuietHours(new Date(2026, 0, 1, 23, 15), "22:30", "07:30"), true);
  assert.equal(isWithinQuietHours(new Date(2026, 0, 1, 14, 0), "22:30", "07:30"), false);

  updateProactiveSettings({ quietHoursEnabled: true, quietHoursStart: "22:30", quietHoursEnd: "07:30" });
  const qhBlocked = evaluateProactiveOpportunity({
    nowMs: new Date(2026, 0, 1, 23, 30).getTime(),
    ignoreTimers: true,
  });
  assert.equal(qhBlocked.triggered, false);
  assert.match(qhBlocked.blockedReason || "", /quiet hours/i);

  updateProactiveSettings({ quietHoursEnabled: false, doNotDisturb: true });
  const dndBlocked = evaluateProactiveOpportunity({ ignoreTimers: true });
  assert.equal(dndBlocked.triggered, false);
  assert.match(dndBlocked.blockedReason || "", /Do Not Disturb/i);

  updateProactiveSettings({ doNotDisturb: false, proactiveEnabled: false });
  const disabledOutcome = evaluateProactiveOpportunity({ ignoreTimers: true });
  assert.equal(disabledOutcome.triggered, false);
  assert.match(disabledOutcome.blockedReason || "", /disabled/i);

  resetProactiveStateForTest();
  updateProactiveSettings({ proactiveEnabled: true, quietHoursEnabled: false, doNotDisturb: false });
  const n1 = evaluateProactiveOpportunity({ ignoreTimers: true });
  const n2 = evaluateProactiveOpportunity({ ignoreTimers: true });
  assert.ok(n1.notification && n2.notification);
  dismissProactiveNotification(n1.notification.id);
  dismissProactiveNotification(n2.notification.id);
  const backedOff = evaluateProactiveOpportunity({ ignoreTimers: true });
  assert.equal(backedOff.triggered, false);
  assert.match(backedOff.blockedReason || "", /backed off/i);

  resetProactiveStateForTest();
});

test("Test 14: Voice Language Detection & Switching across Hindi, English, Japanese, Marathi", () => {
  assert.equal(detectLanguage("नमस्ते, आज कैसा दिन है?", "auto"), "hi-IN");
  assert.equal(detectLanguage("Can you speak English clearly?", "auto"), "en-IN");
  assert.equal(detectLanguage("こんにちは。元気ですか？", "auto"), "ja-JP");
  assert.equal(detectLanguage("तुला मराठी बोलता येते का?", "auto"), "mr-IN");
  assert.equal(detectLanguage("Explicit override works", "ja-JP"), "ja-JP");
});

test("Regression TEST A: 'What is your name?' -> 'What can you do?' must NOT leak name intent", () => {
  const history = [
    { role: "user" as const, content: "What is your name?" },
    { role: "assistant" as const, content: "Hi! My name is AERIS, powered by AETHER Core." },
  ];
  const analysis = analyzeHumanCommunication({
    prompt: "What can you do?",
    history,
  });
  assert.equal(analysis.isFollowUp, false);
  assert.equal(analysis.isCapabilitiesQuery, true);

  const reply = tryDeterministicLocalUtility("What can you do?", [], { history });
  assert.ok(reply);
  assert.ok(!/understood your question about your name/i.test(reply.content));
  assert.ok(!/Universal Knowledge DB|external AI model key/i.test(reply.content));
  assert.match(reply.content, /(questions|learning|programming|research|languages)/i);
});

test("Regression TEST B: 'Tumhara naam kya hai?' -> 'Tum kya kar sakti ho?' responds in Roman Hinglish", () => {
  const history = [
    { role: "user" as const, content: "Tumhara naam kya hai?" },
    { role: "assistant" as const, content: "Hi! Mera naam AERIS hai, aur main AETHER Core se powered hoon." },
  ];
  const analysis = analyzeHumanCommunication({
    prompt: "Tum kya kar sakti ho?",
    history,
  });
  assert.equal(analysis.language, "hinglish");
  assert.equal(analysis.isFollowUp, false);
  assert.equal(analysis.isCapabilitiesQuery, true);

  const reply = tryDeterministicLocalUtility("Tum kya kar sakti ho?", [], { history });
  assert.ok(reply);
  assert.match(reply.content, /(sawaalon|coding|research|study|languages|help)/i);
  assert.ok(!/[\u0900-\u097F]/.test(reply.content), "Expected Roman Hinglish, not Devanagari");
  assert.ok(!/Universal Knowledge DB/i.test(reply.content));
});

test("Regression TEST C: 'Tum kay kam kar sakti ho?' detects Roman Hinglish, NOT Marathi", () => {
  assert.equal(detectTextLanguage("Tum kay kam kar sakti ho?"), "hinglish");
  assert.equal(detectTextLanguage("Tu kay kartos aahes?"), "mr");

  const reply = tryDeterministicLocalUtility("Tum kay kam kar sakti ho?", []);
  assert.ok(reply);
  assert.ok(!/Marathi|तुला|मी तुला|सहाय्य/.test(reply.content));
  assert.match(reply.content, /(help|sawaalon|coding|study|madad)/i);
});

test("Regression TEST D: 'तुला काय करता येतं?' detects Marathi Devanagari capabilities", () => {
  assert.equal(detectTextLanguage("तुला काय करता येतं?"), "mr");
  const reply = tryDeterministicLocalUtility("तुला काय करता येतं?", []);
  assert.ok(reply);
  assert.match(reply.content, /[\u0900-\u097F]/);
  assert.match(reply.content, /(प्रश्न|अभ्यास|प्रोग्रामिंग|मराठी|मदत)/);
});

test("Regression TEST E: 'Explain artificial intelligence.' -> 'Now explain its advantages.' without web search", () => {
  const cap1 = classifyPromptCapabilities({
    prompt: "Explain artificial intelligence.",
    deepThinkingRequested: false,
    webSearchRequested: true,
    hasAttachments: false,
    hasMemoryContext: false,
    hasKnowledgeContext: false,
  });
  assert.equal(cap1.needsWebResearch, false);

  const step1 = tryDeterministicLocalUtility("Explain artificial intelligence.", []);
  assert.ok(step1);
  assert.match(step1.content, /Artificial Intelligence/i);

  const history = [
    { role: "user" as const, content: "Explain artificial intelligence." },
    { role: "assistant" as const, content: step1.content },
  ];
  const cap2 = classifyPromptCapabilities({
    prompt: "Now explain its advantages.",
    history,
    deepThinkingRequested: false,
    webSearchRequested: true,
    hasAttachments: false,
    hasMemoryContext: false,
    hasKnowledgeContext: false,
  });
  assert.equal(cap2.needsWebResearch, false);

  const step2 = tryDeterministicLocalUtility("Now explain its advantages.", [], { history });
  assert.ok(step2);
  assert.ok(!/Could you share a little more/i.test(step2.content));
  assert.match(step2.content, /(Automation & Speed|Pattern Recognition|Advantages of Artificial Intelligence)/i);
});

test("Regression TEST F: 'What is your name?' -> 'What is the latest AI news?' triggers Web Search without name leak", () => {
  const history = [
    { role: "user" as const, content: "What is your name?" },
    { role: "assistant" as const, content: "Hi! My name is AERIS, powered by AETHER Core." },
  ];
  const analysis = analyzeHumanCommunication({
    prompt: "What is the latest AI news?",
    history,
  });
  assert.equal(analysis.isFollowUp, false);
  assert.equal(analysis.isIdentityQuery, false);

  const cap = classifyPromptCapabilities({
    prompt: "What is the latest AI news?",
    history,
    deepThinkingRequested: false,
    webSearchRequested: true,
    hasAttachments: false,
    hasMemoryContext: false,
    hasKnowledgeContext: false,
  });
  assert.equal(cap.needsWebResearch, true);
});

test("Unified Interface & Communication Switch Command Detection", () => {
  const holo = detectInterfaceSwitchCommand("AERIS, ab hologram se baat karo.");
  assert.equal(holo.isCommand, true);
  assert.equal(holo.targetInterface, "hologram");

  const core = detectInterfaceSwitchCommand("Ab Core se baat karte hain.");
  assert.equal(core.isCommand, true);
  assert.equal(core.targetInterface, "core");

  const search = detectInterfaceSwitchCommand("Search Bar par switch karo.");
  assert.equal(search.isCommand, true);
  assert.equal(search.targetInterface, "search");

  const textOnly = detectInterfaceSwitchCommand("Ab text mein jawab do.");
  assert.equal(textOnly.isCommand, true);
  assert.equal(textOnly.targetVoiceResponse, "text_only");

  const voice = detectInterfaceSwitchCommand("Voice conversation start karo.");
  assert.equal(voice.isCommand, true);
  assert.equal(voice.targetCommMode, "text_voice");
  assert.equal(voice.targetVoiceResponse, "auto_speak");
});

test("10-step Communication Pipeline verify & self-correction removes generic leaks", () => {
  const res = generateIndependentCommunicationReply({
    prompt: "What can you do?",
    history: [],
  });
  assert.ok(res.content.length > 20);
  assert.ok(!/understood your question about/i.test(res.content));
});

