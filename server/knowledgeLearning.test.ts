import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { executeAetherBrainTurn } from "./aetherBrain.ts";
import { analyzeHumanCommunication } from "./communicationEngine.ts";
import {
  closeAetherDatabase,
  getDatabaseStatusSnapshot,
  getDbKnowledgeEntryWithChunks,
  initializeAetherDatabase,
  listDbLearningJobs,
} from "./database.ts";
import {
  buildKnowledgeContextForPrompt,
  computeOfflineHashVector,
  deleteKnowledgeEntryById,
  getKnowledgeEntryDetail,
  ingestPasteKnowledge,
  ingestStructuredDocument,
  ingestWebUrl,
  reprocessKnowledgeEntry,
  searchUniversalKnowledge,
  splitIntoChunks,
  updateKnowledgeEntryById,
} from "./universalLearning.ts";

test("Knowledge Learning System: SQLite v2 migration, paste ingest, chunking, update, search RAG, and cascade delete", async () => {
  const init = initializeAetherDatabase();
  assert.equal(init.ok, true);
  assert.ok(init.schemaVersion >= 2, `Expected schemaVersion >= 2, got ${init.schemaVersion}`);

  const dbSnap = getDatabaseStatusSnapshot();
  assert.ok("knowledge_entries" in dbSnap.tableCounts);
  assert.ok("knowledge_chunks" in dbSnap.tableCounts);
  assert.ok("learning_jobs" in dbSnap.tableCounts);

  const uniqueToken = `zxq991quantumlattice_${Date.now()}`;
  const longText = [
    `Section 1: Overview of ${uniqueToken} thermal superconductor routing.`,
    "Aether Knowledge Learning System stores chunked paragraphs persistently in SQLite WAL.",
    ...Array.from(
      { length: 18 },
      (_, idx) =>
        `Paragraph ${idx + 2}: Telemetry calibration constant K_${idx} equals ${idx * 17 + 3} for ${uniqueToken}.`
    ),
  ].join("\n\n");

  const chunksPreview = splitIntoChunks(longText, 800, 120);
  assert.ok(chunksPreview.length >= 2, "Expected long text to split into multiple chunks");
  const vec = computeOfflineHashVector(`Test ${uniqueToken}`);
  assert.equal(vec.length, 128);

  let createdId = "";
  try {
    // 1. Method A: Copy-paste ingest
    const ingestRes = await ingestPasteKnowledge({
      title: `Quantum Routing Protocol ${uniqueToken}`,
      domain: "Physics & Engineering",
      content: longText,
      tags: ["quantum", "routing", uniqueToken],
      citation: "Unit test spec",
    });
    createdId = ingestRes.entry.id;
    assert.equal(ingestRes.action, "created");
    assert.ok(ingestRes.chunksCreated >= 2);

    // Verify SQLite storage + chunks
    const dbRecord = getDbKnowledgeEntryWithChunks(createdId);
    assert.ok(dbRecord);
    assert.equal(dbRecord.chunks.length, ingestRes.chunksCreated);
    assert.equal(dbRecord.chunks[0].embeddingDim, 128);

    // 2. Duplicate detection via SHA-256
    const dupRes = await ingestPasteKnowledge({
      title: `Quantum Routing Protocol ${uniqueToken}`,
      domain: "Physics & Engineering",
      content: longText,
    });
    assert.equal(dupRes.action, "duplicate_skipped");

    // 3. Hybrid chunk-level RAG search & prompt context
    const hits = searchUniversalKnowledge(`calibration constant K_12 ${uniqueToken}`, 4);
    assert.ok(hits.length > 0);
    assert.equal(hits[0].entry.id, createdId);
    assert.ok(hits[0].matchedChunk);

    const ragPrompt = buildKnowledgeContextForPrompt(`calibration ${uniqueToken}`);
    assert.ok(ragPrompt.includes("[Saved Knowledge:"));
    assert.ok(ragPrompt.includes(uniqueToken));

    // 4. Edit / Rename / Update
    const updated = await updateKnowledgeEntryById(createdId, {
      title: `Renamed Quantum Routing ${uniqueToken}`,
      content: `${longText}\n\nUpdated Addendum: Emergency bypass factor is ALPHA_77.`,
    });
    assert.equal(updated.version, 2);
    assert.ok(updated.title.startsWith("Renamed Quantum Routing"));

    // 5. Reprocess
    const reprocessed = await reprocessKnowledgeEntry(createdId);
    assert.ok(reprocessed.chunksCreated >= 2);

    // Learning job recorded
    const jobs = listDbLearningJobs(20);
    assert.ok(jobs.some((j) => j.entryId === createdId && j.status === "completed"));

    // 6. Restart survival check (close DB and reopen)
    closeAetherDatabase();
    const reopened = initializeAetherDatabase();
    assert.equal(reopened.ok, true);
    const detailAfterRestart = getKnowledgeEntryDetail(createdId);
    assert.ok(detailAfterRestart);
    assert.equal(detailAfterRestart.entry.title, `Renamed Quantum Routing ${uniqueToken}`);
    assert.ok(detailAfterRestart.chunks.length >= 2);
  } finally {
    if (createdId) {
      const del = deleteKnowledgeEntryById(createdId);
      assert.equal(del.deleted, true);
      assert.ok(del.deletedChunks >= 2);
      assert.equal(getDbKnowledgeEntryWithChunks(createdId), null);
    }
  }
});

test("Method B Code & File Ingestion saves source file cleanly and removes it on cascade delete; Image OCR fails honestly offline", async () => {
  const uniqueSlug = `sample_algo_${Date.now()}.py`;
  let fileEntryId = "";
  let savedPath: string | undefined;
  try {
    const summary = await ingestStructuredDocument({
      filename: uniqueSlug,
      contentText: `def fast_fib(n):\n    a, b = 0, 1\n    for _ in range(n):\n        a, b = b, a + b\n    return a\n`,
      domain: "Programming",
    });
    assert.equal(summary.format, "code");
    assert.equal(summary.created, 1);
    savedPath = summary.savedFilePath;
    assert.ok(savedPath && fs.existsSync(savedPath));

    const hits = searchUniversalKnowledge(uniqueSlug, 3);
    assert.ok(hits.length > 0);
    fileEntryId = hits[0].entry.id;
  } finally {
    if (fileEntryId) {
      const del = deleteKnowledgeEntryById(fileEntryId);
      assert.equal(del.deleted, true);
      assert.equal(del.removedFile, true);
      if (savedPath) {
        assert.equal(fs.existsSync(savedPath), false);
      }
    }
  }

  // Image OCR without GEMINI_API_KEY must throw an explicit honest error
  const prevGemKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    await assert.rejects(
      () =>
        ingestStructuredDocument({
          filename: "diagram.png",
          base64Data: Buffer.from("fake-png-bytes").toString("base64"),
        }),
      /GEMINI_API_KEY/i
    );
  } finally {
    if (prevGemKey !== undefined) process.env.GEMINI_API_KEY = prevGemKey;
  }
});

test("Method C Web URL Ingestion enforces SSRF blocks on private/localhost URLs", async () => {
  await assert.rejects(
    () => ingestWebUrl({ url: "http://127.0.0.1:3000/api/health" }),
    /blocked|private|loopback|local|offline/i
  );
  await assert.rejects(
    () => ingestWebUrl({ url: "http://169.254.169.254/latest/meta-data/" }),
    /blocked|private|link-local|offline/i
  );
});

test("Natural Chat Knowledge Commands & Strict Saved-Knowledge-Only Guard", async () => {
  const secretFact = `aether_vault_protocol_${Date.now()}`;
  const commLearn = analyzeHumanCommunication({
    prompt: `Learn this information: The ${secretFact} emergency port is 9443.`,
  });
  assert.equal(commLearn.knowledgeCommand?.type, "learn_paste");

  let createdEntryId = "";
  try {
    // 1. Learn via chat command
    const learnRes = await executeAetherBrainTurn({
      messages: [
        { role: "user", content: `Learn this information: The ${secretFact} emergency port is 9443.` },
      ],
      forceOffline: true,
    });
    assert.equal(learnRes.ok, true);
    assert.ok(learnRes.reply.includes("[Saved Knowledge:"));

    const foundHits = searchUniversalKnowledge(secretFact, 3);
    assert.ok(foundHits.length > 0);
    createdEntryId = foundHits[0].entry.id;

    // 2. Update previous information via chat command
    const updRes = await executeAetherBrainTurn({
      messages: [
        { role: "user", content: `Update the previous information: The ${secretFact} emergency port is updated to 9555.` },
      ],
      forceOffline: true,
    });
    assert.equal(updRes.ok, true);
    assert.ok(updRes.reply.includes("v2"));

    // 3. Query learned via chat command
    const queryRes = await executeAetherBrainTurn({
      messages: [
        { role: "user", content: `Find what you have learned about ${secretFact}` },
      ],
      forceOffline: true,
    });
    assert.equal(queryRes.ok, true);
    assert.ok(queryRes.reply.includes("9555"));

    // 4. Strict saved-knowledge-only refusal when unmatched
    const strictMiss = await executeAetherBrainTurn({
      messages: [
        {
          role: "user",
          content: `Answer using only my saved knowledge: What is the population of unindexed_mars_city_${Date.now()}?`,
        },
      ],
      forceOffline: true,
    });
    assert.equal(strictMiss.ok, true);
    assert.ok(/not answer from general knowledge|no saved entry matched/i.test(strictMiss.reply));
  } finally {
    if (createdEntryId) {
      deleteKnowledgeEntryById(createdEntryId);
    }
  }
});
