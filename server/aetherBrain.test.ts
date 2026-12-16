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

