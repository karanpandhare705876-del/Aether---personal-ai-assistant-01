import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import zlib from "node:zlib";
import JSZip from "jszip";
import {
  deleteBrainMemory,
  deletePersistedConversation,
  executeAetherBrainTurn,
  getAetherBrainStatus,
  listBrainMemories,
  listPersistedConversations,
  searchBrainMemories,
  upsertBrainMemory,
  upsertPersistedConversation,
} from "./aetherBrain.ts";
import { analyzeHumanCommunication } from "./communicationEngine.ts";
import { classifyPromptCapabilities } from "./intelligenceCore.ts";
import {
  ingestStructuredDocument,
  searchUniversalKnowledge,
} from "./universalLearning.ts";
import { listSkills } from "./learningEngine.ts";
import {
  createInnovationProposal,
  getInnovationSummary,
  listInnovations,
  promoteInnovationToSkill,
  updateInnovationRecord,
} from "./innovationEngine.ts";
import {
  getProviderTelemetrySnapshot,
  isLoopbackLocalEndpoint,
  resolveModelCandidates,
} from "./modelRouter.ts";
import {
  connectIntegration,
  inspectIntegrationDependencies,
  uninstallIntegrationCompletely,
} from "./integrationsVault.ts";
import {
  buildFullGithubSourceZipBuffer,
  inspectGitPortabilityStatus,
  validateAndImportProjectZip,
} from "./githubExport.ts";

const createdMemoryIds: string[] = [];

test.after(() => {
  for (const id of createdMemoryIds) {
    try {
      deleteBrainMemory(id);
    } catch {
      // Ignore already deleted
    }
  }
  // Clean up test-ingested temporary DOCX/PDF records from disk store if present
  const kbFile = path.resolve(process.cwd(), ".aether-data", "universal-knowledge.json");
  try {
    if (fs.existsSync(kbFile)) {
      const entries = JSON.parse(fs.readFileSync(kbFile, "utf8")) as Array<{
        title?: string;
      }>;
      if (Array.isArray(entries)) {
        const filtered = entries.filter(
          (e) =>
            !e.title?.startsWith("aether-brain-test-doc") &&
            !e.title?.startsWith("aether-brain-test-pdf")
        );
        if (filtered.length !== entries.length) {
          fs.writeFileSync(kbFile, JSON.stringify(filtered, null, 2), "utf8");
        }
      }
    }
  } catch {
    // Non-fatal cleanup
  }
});

test("AETHER Brain Memory CRUD, search, and status reporting", () => {
  const created = upsertBrainMemory({
    category: "preference",
    content: "Test preference: user builds TypeScript and Three.js spatial apps.",
    tags: ["typescript", "threejs", "test-only"],
    source: "user",
    verified: true,
  });
  createdMemoryIds.push(created.item.id);
  assert.equal(created.action, "created");

  const hits = searchBrainMemories("Three.js TypeScript spatial", 5);
  assert.ok(hits.some((h) => h.id === created.item.id));

  const all = listBrainMemories("preference");
  assert.ok(all.some((m) => m.id === created.item.id));

  const status = getAetherBrainStatus();
  assert.ok(status.memoryCount >= 1);
  assert.ok(status.knowledgeCount >= 10);
  assert.equal(status.sandboxAvailable, true);

  const removed = deleteBrainMemory(created.item.id);
  assert.equal(removed, true);
});

test("Universal Knowledge ingests real DOCX and compressed FlateDecode PDF files", async () => {
  // 1. Real DOCX zip container with word/document.xml
  const docxZip = new JSZip();
  docxZip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
    <w:document><w:body>
      <w:p><w:r><w:t>AETHER Unified Robotics Notes: PID controllers combine proportional, integral, and derivative feedback terms.</w:t></w:r></w:p>
    </w:body></w:document>`
  );
  const docxB64 = await docxZip.generateAsync({ type: "base64" });
  const docxSummary = await ingestStructuredDocument({
    filename: "aether-brain-test-doc.docx",
    base64Data: docxB64,
  });
  assert.equal(docxSummary.format, "docx");
  assert.ok(docxSummary.created + docxSummary.updated + docxSummary.duplicatesSkipped >= 1);

  const docxSearch = searchUniversalKnowledge("PID controllers proportional integral derivative", 3);
  assert.ok(docxSearch.length >= 1);
  assert.match(docxSearch[0].entry.content, /PID controllers/i);

  // 2. Real compressed PDF with zlib FlateDecode stream & Tj text operator
  const pdfStreamContent = "BT /F1 12 Tf 72 720 Td (AETHER Orbital Telemetry uses Keplerian mechanics and delta-v budgets.) Tj ET";
  const compressed = zlib.deflateSync(Buffer.from(pdfStreamContent, "latin1"));
  const pdfBuf = Buffer.concat([
    Buffer.from("%PDF-1.4\n1 0 obj << /Length " + compressed.length + " /Filter /FlateDecode >>\nstream\n", "latin1"),
    compressed,
    Buffer.from("\nendstream\nendobj\n%%EOF", "latin1"),
  ]);
  const pdfSummary = await ingestStructuredDocument({
    filename: "aether-brain-test-pdf.pdf",
    base64Data: pdfBuf.toString("base64"),
  });
  assert.equal(pdfSummary.format, "pdf");
  assert.ok(pdfSummary.created + pdfSummary.updated + pdfSummary.duplicatesSkipped >= 1);

  const pdfSearch = searchUniversalKnowledge("Keplerian mechanics delta-v budgets", 3);
  assert.ok(pdfSearch.length >= 1);
  assert.match(pdfSearch[0].entry.content, /Keplerian mechanics/i);
});

test("All 13 sequential AETHER + AERIS conversation scenarios behave accurately through unified Brain", async () => {
  const history: Array<{ role: "user" | "assistant"; content: string }> = [];

  async function say(userText: string, webSearch = false) {
    const turnMessages = [...history, { role: "user" as const, content: userText }];
    const states: string[] = [];
    const res = await executeAetherBrainTurn({
      messages: turnMessages,
      webSearch,
      forceOffline: !webSearch,
      voiceIdentity: "mikasa",
      activeCompanion: "aeris",
      onState: (st) => states.push(st),
    });
    assert.equal(res.ok, true, `Turn failed for "${userText}": ${res.error}`);
    assert.ok(res.reply.trim().length > 0, `Empty reply for "${userText}"`);
    history.push({ role: "user", content: userText });
    history.push({ role: "assistant", content: res.reply });
    return { res, states };
  }

  // 1. Hi
  const t1 = await say("Hi");
  assert.ok(t1.states.includes("understanding"));
  assert.match(t1.res.reply, /(hey|hi|here|help)/i);

  // 2. Nam kay he
  const t2 = await say("Nam kay he");
  assert.match(t2.res.reply, /Mera naam AERIS hai/i);
  assert.ok(!/[\u0900-\u097F]/.test(t2.res.reply), "Expected Roman Hinglish, not Devanagari");

  // 3. Tum kay kam kar sakti ho?
  const t3 = await say("Tum kay kam kar sakti ho?");
  assert.match(t3.res.reply, /(coding|study|research|sawaalon|help|madad)/i);
  assert.ok(!/Mera naam AERIS hai/i.test(t3.res.reply), "Must not repeat greeting/name");

  // 4. AI kya hota hai?
  const t4 = await say("AI kya hota hai?");
  assert.match(t4.res.reply, /(Artificial Intelligence|AI)/i);
  assert.match(t4.res.reply, /(data|patterns|machine|insaan|computer)/i);

  // 5. Python sikhao
  const t5 = await say("Python sikhao");
  assert.match(t5.res.reply, /Python/i);
  assert.match(t5.res.reply, /(def |print\(|Step|variable|function)/i);

  // 6. Is topic ko aur explain karo.
  const t6 = await say("Is topic ko aur explain karo.");
  assert.match(t6.res.reply, /Python/i);
  assert.notEqual(t6.res.reply, t5.res.reply);
  assert.match(t6.res.reply, /(detail|list|dictionary|loop|code|step)/i);

  // 7. Explain this in English.
  const t7 = await say("Explain this in English.");
  assert.match(t7.res.reply, /Python/i);
  assert.ok(!/\b(sikhao|samjhao|dekho|batao|hota hai|kya hai)\b/i.test(t7.res.reply));

  // 8. Isko Roman Hinglish mein samjhao.
  const t8 = await say("Isko Roman Hinglish mein samjhao.");
  assert.match(t8.res.reply, /Python/i);
  assert.match(t8.res.reply, /(Step|Simple|samjho|seekh|bina)/i);
  assert.ok(!/[\u0900-\u097F]/.test(t8.res.reply), "Expected Roman Hinglish");

  // 9. Ab naya topic: Japan
  const t9 = await say("Ab naya topic: Japan");
  assert.match(t9.res.reply, /Japan/i);
  assert.ok(!/Python/i.test(t9.res.reply), "Must clear Python topic cleanly");

  // 10. Japan ki latest news -> verify NLU + search capability classification triggers web search!
  const comm10 = analyzeHumanCommunication({
    prompt: "Japan ki latest news",
    history,
  });
  assert.equal(comm10.intent, "research_comparison");
  const cap10 = classifyPromptCapabilities({
    prompt: comm10.normalizedPrompt,
    history,
    deepThinkingRequested: false,
    webSearchRequested: true,
    hasAttachments: false,
    hasMemoryContext: false,
    hasKnowledgeContext: false,
  });
  assert.equal(cap10.needsWebResearch, true);

  const t10 = await say("Japan ki latest news", true);
  assert.ok(t10.states.includes("searching"));
  assert.ok(
    t10.res.webResults.length > 0 || /live web/i.test(t10.res.reply),
    "Must execute live web search or explain unavailable network honestly — never greeting"
  );
  assert.ok(!/Hey\. I'm here/i.test(t10.res.reply));

  // 11. AETHER kya hai aur AETHER Brain kya karta hai?
  const t11 = await say("AETHER kya hai aur AETHER Brain kya karta hai?");
  assert.match(t11.res.reply, /AETHER/i);
  assert.match(t11.res.reply, /(Brain|Memory|Knowledge|AERIS|Hologram|Orb)/i);

  // 12. 3D animation seekh jao
  const t12 = await say("3D animation seekh jao");
  assert.ok(t12.states.includes("learning"));
  assert.ok(t12.res.learningOutcome);
  assert.equal(t12.res.learningOutcome.sandboxTest.ok, true);
  assert.equal(t12.res.learningOutcome.recallEvaluation.passed, true);
  assert.match(t12.res.reply, /3D animation/i);
  const learnedMem = listBrainMemories("learned_knowledge").find((m) =>
    /3D animation/i.test(m.content)
  );
  assert.ok(learnedMem, "Learned knowledge must persist in Brain Memory");
  if (learnedMem) createdMemoryIds.push(learnedMem.id);

  // 13. Ab mujhe 3D animation sikhao
  const t13 = await say("Ab mujhe 3D animation sikhao");
  assert.match(t13.res.reply, /3D animation/i);
  assert.match(t13.res.reply, /(Keyframe|Rigging|Scene|Blender|Three\.js)/i);
});

test("Locked missing provider returns explicit error instead of greeting fallback", async () => {
  const res = await executeAetherBrainTurn({
    messages: [{ role: "user", content: "Explain distributed consensus" }],
    modelRouterPref: { mode: "locked", provider: "openai", model: "gpt-4o-mini" },
  });
  assert.equal(res.ok, false);
  assert.ok(res.error && res.error.length > 10);
  assert.ok(!/Hey!/.test(res.reply));
});

test("AERIS answers cleanly without repeating Powered by AETHER Core or asking permission to search", async () => {
  const res = await executeAetherBrainTurn({
    messages: [{ role: "user", content: "Tumhara naam kya hai?" }],
    webSearch: true,
    forceOffline: true,
    activeCompanion: "aeris",
  });
  assert.equal(res.ok, true);
  assert.match(res.reply, /AERIS/i);
  assert.ok(!/powered by aether core/i.test(res.reply));
  assert.ok(!/should i search the web/i.test(res.reply));
  assert.ok(!/may i use web search/i.test(res.reply));
});

test("Persisted conversations upsert, list, and delete cleanly on disk", () => {
  const testId = `conv-unit-test-${Date.now()}`;
  const saved = upsertPersistedConversation({
    id: testId,
    title: "Unit Test Thread",
    messages: [
      { id: "m1", role: "user", content: "Hello AERIS", createdAt: Date.now() },
      { id: "m2", role: "assistant", content: "Hello! Main AERIS hoon.", createdAt: Date.now() },
    ],
  });
  assert.ok(saved);
  assert.equal(saved?.id, testId);
  assert.ok(listPersistedConversations().some((c) => c.id === testId));
  assert.equal(deletePersistedConversation(testId), true);
  assert.ok(!listPersistedConversations().some((c) => c.id === testId));
});

test("AERIS natural human conversation handles Hinglish banter, Japanese teaching, Trading Q&A, and casual calls without robotic fallbacks", async () => {
  async function chatOnce(
    prompt: string,
    history: Array<{ role: "user" | "assistant"; content: string }> = []
  ) {
    const res = await executeAetherBrainTurn({
      messages: [...history, { role: "user", content: prompt }],
      webSearch: false,
      forceOffline: true,
      activeCompanion: "aeris",
    });
    assert.equal(res.ok, true, `Failed for "${prompt}": ${res.error}`);
    assert.ok(
      !/regarding \*\*bro\*\*/i.test(res.reply),
      `Robotic topic template leaked for "${prompt}": ${res.reply}`
    );
    assert.ok(
      !/try enabling web search/i.test(res.reply),
      `Web search nag leaked for "${prompt}": ${res.reply}`
    );
    return res.reply;
  }

  // 1. Casual check-in
  const casualCheckIn = await chatOnce("Bro, kya kar rahi ho?");
  assert.match(casualCheckIn, /(bro|yaar|baat|batao)/i);
  assert.ok(!/linguistics|quantitative|sharpe/i.test(casualCheckIn));

  // 2. Practical Japanese teaching ("Mujhe Japanese sikhao" and "Japanese language likho")
  const japaneseTeach = await chatOnce("Mujhe Japanese sikhao.");
  assert.match(japaneseTeach, /Konnichiwa/i);
  assert.match(japaneseTeach, /Arigatou/i);
  assert.match(japaneseTeach, /Ohayou/i);

  const japaneseLikho = await chatOnce("Japanese language likho");
  assert.match(japaneseLikho, /Konnichiwa/i);
  assert.match(japaneseLikho, /Arigatou/i);
  assert.ok(!/Linguistics analyzes phonology/i.test(japaneseLikho));

  // 3. Beginner Trading Q&A with typo ("Trading kay he")
  const tradingReply = await chatOnce("Trading kay he");
  assert.match(tradingReply, /(Trading|buy|sell|khareed|bech)/i);
  assert.ok(!/Sharpe ratio/i.test(tradingReply), "Must avoid heavy quant jargon for beginner question");

  // 4. Emotional awareness: boredom, help, good news, low mood
  const boredReply = await chatOnce("Bro, bore ho raha hoon.");
  assert.match(boredReply, /(bro|interesting|seekhein|baat)/i);

  const helpReply = await chatOnce("Meri help karogi?");
  assert.match(helpReply, /(bilkul|help|problem|madad|batao)/i);

  const goodNewsReply = await chatOnce("Bro, aaj mera kaam complete ho gaya!");
  assert.match(goodNewsReply, /(wah|great|badhai|feel)/i);

  const sadReply = await chatOnce("Aaj mood achha nahi hai.");
  assert.match(sadReply, /(kya hua|sun rahi|batao|bro)/i);

  // 5. Bare casual call ("Bro")
  const bareBroReply = await chatOnce("Bro", [
    { role: "user", content: "Hi tum kay kam kar sakte ho" },
    { role: "assistant", content: "Main tumhari coding aur learning mein help kar sakti hoon." },
  ]);
  assert.match(bareBroReply, /(bro|haan|bolo|batao)/i);
});

test("ChatGPT-level conversation intelligence handles all 10 target prompts, multi-turn trading risk follow-ups, and video typo prompts", async () => {
  async function askTurn(
    prompt: string,
    history: Array<{ role: "user" | "assistant"; content: string }> = []
  ) {
    const res = await executeAetherBrainTurn({
      messages: [...history, { role: "user", content: prompt }],
      webSearch: false,
      forceOffline: true,
      activeCompanion: "aeris",
    });
    assert.equal(res.ok, true, `Failed on "${prompt}": ${res.error}`);
    assert.ok(
      !/exact kya jaanna ya seekhna hai/i.test(res.reply),
      `Dead-end fallback triggered on "${prompt}": ${res.reply}`
    );
    return res.reply;
  }

  // 1. "Hi bro."
  const r1 = await askTurn("Hi bro.");
  assert.match(r1, /(hey|hi|haan|bro|what's up|haal)/i);

  // 2. "Universal AI kya hai?" + video typo "Univarsa kay he"
  const r2 = await askTurn("Universal AI kya hai?");
  assert.match(r2, /Universal AI/i);
  assert.match(r2, /(Narrow AI|Memory|Reasoning|all-rounder|unified)/i);

  const r2Typo = await askTurn("Univarsa kay he");
  assert.match(r2Typo, /Universal AI/i);

  // 3. "Tum kya kar sakte ho?"
  const r3 = await askTurn("Tum kya kar sakte ho?");
  assert.match(r3, /(help|madad|coding|learning|research|sawaal)/i);

  // 4 -> 5 -> 6 -> 10 Multi-turn Trading chain
  const tradingHistory: Array<{ role: "user" | "assistant"; content: string }> = [];

  // 4. "Trading kya hai?"
  const r4 = await askTurn("Trading kya hai?", tradingHistory);
  assert.match(r4, /Trading/i);
  assert.match(r4, /(buy|sell|kharid|bech|profit|Stop-Loss)/i);
  tradingHistory.push({ role: "user", content: "Trading kya hai?" });
  tradingHistory.push({ role: "assistant", content: r4 });

  // 5. "Isme risk kitna hai?" (anaphoric follow-up to Trading via "isme")
  const r5 = await askTurn("Isme risk kitna hai?", tradingHistory);
  assert.match(r5, /(Trading|Intraday|F&O|Swing|Stop-Loss)/i);
  assert.match(r5, /(high|risk|loss|control)/i);
  tradingHistory.push({ role: "user", content: "Isme risk kitna hai?" });
  tradingHistory.push({ role: "assistant", content: r5 });

  // 6. "Risk kam kaise kare?" (second follow-up continuing Trading risk)
  const r6 = await askTurn("Risk kam kaise kare?", tradingHistory);
  assert.match(r6, /Stop-Loss/i);
  assert.match(r6, /(1[–-]2%|Position Sizing|Risk-to-Reward|Paper Trading)/i);
  tradingHistory.push({ role: "user", content: "Risk kam kaise kare?" });
  tradingHistory.push({ role: "assistant", content: r6 });

  // 10. "Mujhe samajh nahi aaya, simple language mein samjhao." (confusion retry stays on Trading)
  const r10 = await askTurn(
    "Mujhe samajh nahi aaya, simple language mein samjhao.",
    tradingHistory
  );
  assert.match(r10, /(₹1,000|Stop-Loss|aasan bhasha|example|trade)/i);

  // Video regression: "Mujhe strategy bana ke do intaraday me"
  const rIntraday = await askTurn("Mujhe strategy bana ke do intaraday me", tradingHistory);
  assert.match(rIntraday, /(Intraday|VWAP|Opening Range|Stop-Loss|Risk:Reward)/i);

  // 7. "Mujhe Japanese sikhao."
  const r7 = await askTurn("Mujhe Japanese sikhao.");
  assert.match(r7, /Konnichiwa/i);
  assert.match(r7, /Hiragana/i);

  // 8. "Python kya hai aur kaise kaam karta hai?"
  const r8 = await askTurn("Python kya hai aur kaise kaam karta hai?");
  assert.match(r8, /Python/i);
  assert.match(r8, /(Bytecode|PVM|Python Virtual Machine|interpreted)/i);

  // 9. "Mere AETHER project mein kya improve kar sakte hain?"
  const r9 = await askTurn("Mere AETHER project mein kya improve kar sakte hain?");
  assert.match(r9, /AETHER/i);
  assert.match(r9, /(GEMINI_API_KEY|LLM|Voice|Database|UI\/UX|Plugins & APIs)/i);
});

test("Regression: 'Companion se Kay matlab' explains AI companion in context instead of apologizing, and 4-turn Trading chain handles 'Iska solution kya hai?' & 'Mujhe ek strategy batao.'", async () => {
  async function askTurn(
    prompt: string,
    history: Array<{ role: "user" | "assistant"; content: string }> = []
  ) {
    const res = await executeAetherBrainTurn({
      messages: [...history, { role: "user", content: prompt }],
      webSearch: false,
      forceOffline: true,
      activeCompanion: "aeris",
    });
    assert.equal(res.ok, true, `Failed on "${prompt}": ${res.error}`);
    assert.ok(res.reply.trim().length > 0);
    return res.reply;
  }

  // Screenshot regression: "Tumare nam kay he" -> "Companion se Kay matlab"
  const nameHistory: Array<{ role: "user" | "assistant"; content: string }> = [];
  const nameReply = await askTurn("Tumare nam kay he", nameHistory);
  assert.match(nameReply, /AERIS/i);
  nameHistory.push({ role: "user", content: "Tumare nam kay he" });
  nameHistory.push({ role: "assistant", content: nameReply });

  const meaningReply = await askTurn("Companion se Kay matlab", nameHistory);
  assert.ok(
    !/Sahi pakda|sorry for the mix-up|assumption drop/i.test(meaningReply),
    `Must NEVER trigger user-correction apology on meaning query: ${meaningReply}`
  );
  assert.match(meaningReply, /(Companion|saathi|partner|assistant|AERIS)/i);

  // Full 4-turn Trading flow requested in spec
  const tradingHistory: Array<{ role: "user" | "assistant"; content: string }> = [];

  const t1 = await askTurn("Trading kya hai?", tradingHistory);
  assert.match(t1, /Trading/i);
  tradingHistory.push({ role: "user", content: "Trading kya hai?" });
  tradingHistory.push({ role: "assistant", content: t1 });

  const t2 = await askTurn("Isme risk kitna hai?", tradingHistory);
  assert.match(t2, /(Trading|risk|loss|Stop-Loss)/i);
  tradingHistory.push({ role: "user", content: "Isme risk kitna hai?" });
  tradingHistory.push({ role: "assistant", content: t2 });

  const t3 = await askTurn("Iska solution kya hai?", tradingHistory);
  assert.match(t3, /(Stop-Loss|Risk-to-Reward|Position Sizing|1[–-]2%|control)/i);
  assert.ok(
    !/exact kya jaanna/i.test(t3),
    `Must retain Trading context on 'Iska solution kya hai?': ${t3}`
  );
  tradingHistory.push({ role: "user", content: "Iska solution kya hai?" });
  tradingHistory.push({ role: "assistant", content: t3 });

  const t4 = await askTurn("Mujhe ek strategy batao.", tradingHistory);
  assert.match(t4, /(Strategy|Stop-Loss|Risk:Reward|VWAP|EMA|Swing|Setup|Entry)/i);
  assert.ok(
    !/exact kya jaanna/i.test(t4),
    `Must retain Trading context on 'Mujhe ek strategy batao.': ${t4}`
  );
});

test("One Brain Two Personalities: Hi on AERIS vs AETHER Core stays strictly separated even if voiceIdentity is aether", async () => {
  const aerisHi = await executeAetherBrainTurn({
    messages: [{ role: "user", content: "Hi" }],
    webSearch: false,
    forceOffline: true,
    activeCompanion: "aeris",
    voiceIdentity: "aether",
  });
  assert.equal(aerisHi.ok, true);
  assert.ok(
    !/AETHER is ready/i.test(aerisHi.reply),
    `AERIS must never introduce itself as AETHER: ${aerisHi.reply}`
  );
  assert.match(aerisHi.reply, /(Hey|AERIS|here|help)/i);

  const aetherHi = await executeAetherBrainTurn({
    messages: [{ role: "user", content: "Hi" }],
    webSearch: false,
    forceOffline: true,
    activeCompanion: "aether",
    voiceIdentity: "aether",
  });
  assert.equal(aetherHi.ok, true);
  assert.match(aetherHi.reply, /AETHER Core/i);
  assert.ok(!/Mera naam AERIS/i.test(aetherHi.reply));
});

test("1,000+ message thread persists without legacy 45/160 truncation", () => {
  const convId = `conv-scale-test-${Date.now()}`;
  const messages = Array.from({ length: 1050 }, (_, idx) => ({
    id: `m-${idx}`,
    role: (idx % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
    content: `Turn ${idx}: verified AETHER persistence payload`,
    createdAt: 1700000000000 + idx,
  }));

  try {
    const saved = upsertPersistedConversation({
      id: convId,
      title: "1050-Message Endurance Thread",
      messages,
    });
    assert.ok(saved);
    assert.equal(saved?.messages.length, 1050);

    const listed = listPersistedConversations().find((c) => c.id === convId);
    assert.ok(listed);
    assert.equal(listed?.messages.length, 1050);
    assert.equal(listed?.messages[0]?.id, "m-0");
    assert.equal(listed?.messages[1049]?.id, "m-1049");
  } finally {
    deletePersistedConversation(convId);
  }
});

test("Central Brain skill library, Innovation Engine lifecycle, and Provider Telemetry behave cleanly", () => {
  const skills = listSkills();
  for (const id of [
    "skill-natural-conversation",
    "skill-english-teaching",
    "skill-technical-explanation",
    "skill-emotional-communication",
    "skill-multilingual-comm",
  ]) {
    assert.ok(
      skills.some((s) => s.id === id),
      `Expected core Brain skill ${id}`
    );
  }

  const telemetry = getProviderTelemetrySnapshot();
  assert.equal(telemetry.length, 10);
  assert.ok(telemetry.some((t) => t.provider === "gemini"));
  assert.ok(telemetry.some((t) => t.provider === "llama_cpp"));

  // Snapshot innovation & skill files before mutating so .aether-data remains clean
  const dataDir = path.resolve(process.cwd(), ".aether-data");
  const innFile = path.join(dataDir, "innovation-engine.json");
  const skillFile = path.join(dataDir, "skills-library.json");
  const innBackup = fs.existsSync(innFile) ? fs.readFileSync(innFile, "utf8") : null;
  const skillBackup = fs.existsSync(skillFile) ? fs.readFileSync(skillFile, "utf8") : null;

  try {
    const uniqueTitle = `Unit Test Adaptive Cache ${Date.now()}`;
    const created = createInnovationProposal({
      title: uniqueTitle,
      domain: "architecture",
      problemStatement: "Repeated cold-start context parsing slows turn latency.",
      proposedArchitecture: "Memoize immutable knowledge indices with content hash invalidation.",
      feasibilityScore: 88,
      limitations: ["Requires cache invalidation hook on knowledge ingest."],
    });
    assert.ok(!created.duplicateOf);
    assert.equal(created.record.status, "proposed");

    const dup = createInnovationProposal({
      title: uniqueTitle,
      domain: "architecture",
      problemStatement: "Duplicate",
      proposedArchitecture: "Duplicate",
    });
    assert.equal(dup.duplicateOf, created.record.id);

    const updated = updateInnovationRecord(created.record.id, {
      status: "validated",
      experiment: {
        hypothesis: "Memoization reduces parse overhead",
        outcome: "pass",
        notes: "Observed sub-millisecond cache hits.",
      },
    });
    assert.equal(updated.status, "validated");
    assert.equal(updated.experiments.length, 1);

    const promoted = promoteInnovationToSkill(created.record.id);
    assert.equal(promoted.innovation.status, "promoted_to_skill");
    assert.ok(promoted.skillId);
    assert.ok(listInnovations().some((i) => i.id === created.record.id));
    assert.ok(getInnovationSummary().promotedToSkill >= 1);
  } finally {
    if (innBackup !== null) fs.writeFileSync(innFile, innBackup, "utf8");
    else if (fs.existsSync(innFile)) fs.rmSync(innFile, { force: true });

    if (skillBackup !== null) fs.writeFileSync(skillFile, skillBackup, "utf8");
    else if (fs.existsSync(skillFile)) fs.rmSync(skillFile, { force: true });
  }
});

test("Offline operating mode strictly blocks cloud providers while allowing loopback llama.cpp/Ollama, and uninstallIntegrationCompletely cleans provider safely", () => {
  assert.equal(isLoopbackLocalEndpoint("http://127.0.0.1:8080"), true);
  assert.equal(isLoopbackLocalEndpoint("http://localhost:11434"), true);
  assert.equal(isLoopbackLocalEndpoint("https://api.openai.com/v1"), false);

  const vaultFile = path.resolve(process.cwd(), ".aether-data", "integrations-vault.json");
  const vaultBackup = fs.existsSync(vaultFile) ? fs.readFileSync(vaultFile, "utf8") : null;

  try {
    connectIntegration({
      id: "llama_cpp",
      endpointUrl: "http://127.0.0.1:8080",
      modelName: "qwen2.5-3b-q4.gguf",
    });

    const offlineResult = resolveModelCandidates({
      preference: {
        operatingMode: "offline",
        mode: "auto",
        speedBias: "balanced",
      },
      hasImages: false,
      needsDeepThinking: false,
      isCoding: false,
      forceOffline: false,
    });
    assert.ok(
      offlineResult.candidates.every(
        (c) => c.provider === "ollama" || c.provider === "llama_cpp"
      )
    );
    assert.ok(offlineResult.candidates.some((c) => c.provider === "llama_cpp"));

    const lockedCloudInOffline = resolveModelCandidates({
      preference: {
        operatingMode: "offline",
        mode: "locked",
        provider: "openai",
        model: "gpt-4o-mini",
      },
      hasImages: false,
      needsDeepThinking: false,
      isCoding: false,
      forceOffline: false,
    });
    assert.equal(
      lockedCloudInOffline.candidates.some((c) => c.provider === "openai"),
      false,
      "Strict offline mode must never route to cloud providers even if manually locked"
    );

    const depReport = inspectIntegrationDependencies("llama_cpp");
    assert.equal(depReport.safeToUninstall, true);
    assert.ok(depReport.dependentFeatures.length >= 1);

    const uninstalled = uninstallIntegrationCompletely("llama_cpp");
    assert.equal(uninstalled.integration.connected, false);
    assert.equal(uninstalled.preservedUserData, true);
  } finally {
    if (vaultBackup !== null) fs.writeFileSync(vaultFile, vaultBackup, "utf8");
    else if (fs.existsSync(vaultFile)) fs.rmSync(vaultFile, { force: true });
  }
});

test("GitHub portability inspector & ZIP validator verify clean exports and reject Zip-Slip traversal archives", async () => {
  const gitStatus = await inspectGitPortabilityStatus();
  assert.equal(gitStatus.essentialFilesPresent["package.json"], true);
  assert.equal(gitStatus.essentialFilesPresent["server.ts"], true);
  assert.equal(gitStatus.gitignoreChecks.hasEnvRule, true);
  assert.equal(gitStatus.safeForGithubPush, true);

  const { buffer, manifest } = await buildFullGithubSourceZipBuffer();
  assert.equal(manifest.ecosystem, "AETHER");
  assert.equal(manifest.secretsExcluded, true);

  const dryRun = await validateAndImportProjectZip(buffer.toString("base64"), {
    applyRestore: false,
    runTypecheck: false,
  });
  assert.equal(dryRun.ok, true);
  assert.equal(dryRun.appliedRestore, false);
  assert.ok(dryRun.fileCount > 10);
  assert.equal(dryRun.packageInfo?.hasReact, true);
  assert.equal(dryRun.packageInfo?.hasWebLlm, true);

  // Craft a malicious Zip-Slip archive and ensure it is strictly rejected
  const badZip = new JSZip();
  badZip.file("package.json", '{"name":"test","version":"1.0.0"}');
  badZip.file("index.html", "<html></html>");
  badZip.file("server.ts", "console.log(1)");
  badZip.file("tsconfig.json", "{}");
  badZip.file("vite.config.ts", "export default {}");
  badZip.file("aa/bb/evil.txt", "pwned");
  const badBuf = await badZip.generateAsync({ type: "nodebuffer" });
  const badPatched = badBuf.toString("latin1").replace(/aa\/bb\/evil\.txt/g, "../outside.txt");
  const badRes = await validateAndImportProjectZip(
    Buffer.from(badPatched, "latin1").toString("base64"),
    { applyRestore: false }
  );
  assert.equal(badRes.ok, false);
  assert.ok(badRes.unsafeEntries.length >= 1);
});





