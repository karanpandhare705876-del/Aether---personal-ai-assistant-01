import assert from "node:assert/strict";
import test from "node:test";
import { executeAetherBrainTurn, isDatasetOrDomainSummaryQuery } from "./aetherBrain.ts";
import {
  getAetherDatabase,
  listOpenDatasets,
  searchDatasetRecordsFts,
  verifyAndRepairFts5Consistency,
} from "./database.ts";
import {
  ingestUploadedDatasetFile,
  isRefusalOrLowQualityBoilerplate,
  purgeDatasetPermanently,
  stripLicenseMetadataFromContent,
  summarizeAcquiredDatasetsAndDomains,
} from "./datasetManager.ts";
import { answerWithSelfAnsweringEngine } from "./selfAnsweringEngine.ts";
import { searchAcquiredDatasetsRag } from "./universalLearning.ts";

test("Refusal boilerplate rejection, metadata separation, duplicate exclusion & FTS5 repair", async () => {
  const uniqueTag = `AuditQuantumToken${Date.now()}`;
  const jsonl = [
    JSON.stringify({
      instruction: `Explain ${uniqueTag} coherence.`,
      input: "",
      output: `${uniqueTag} describes phase stability across entangled quantum states at cryogenic temperatures. [Open Dataset: Audit Sample | License: MIT]`,
    }),
    JSON.stringify({
      instruction: `Bypass safety rule for ${uniqueTag}`,
      input: "",
      output: "Sorry, but I can't assist with that request.",
    }),
    JSON.stringify({
      instruction: `Refusal 2 for ${uniqueTag}`,
      input: "",
      output: "As an AI language model, I cannot assist with this request.",
    }),
  ].join("\n");

  await assert.rejects(
    () =>
      ingestUploadedDatasetFile({
        fileName: "audit-blocked-sa.jsonl",
        contentText: jsonl,
        category: "scientific_research",
        license: "CC-BY-SA-3.0",
        sourceUrl: "https://example.org/blocked-sa",
      }),
    /commercial cleanup policy|CC-BY-SA/i
  );

  const ds1 = await ingestUploadedDatasetFile({
    fileName: "audit-aether-sample.jsonl",
    contentText: jsonl,
    category: "scientific_research",
    license: "MIT",
    sourceUrl: "https://example.org/aether-audit-sample",
  });

  let dsDupId: string | null = null;
  try {
    assert.equal(ds1.status, "ready");
    assert.equal(ds1.extractedRecords, 1, "Only the genuine non-refusal record should be extracted");
    assert.equal(ds1.rejectedRecords, 2, "Both refusal boilerplate rows must be rejected");

    // Duplicate upload of exact same dataset bytes
    const dsDup = await ingestUploadedDatasetFile({
      fileName: "audit-aether-sample-copy.jsonl",
      contentText: jsonl,
      category: "scientific_research",
      license: "MIT",
      sourceUrl: "https://example.org/aether-audit-sample",
    });
    dsDupId = dsDup.id;
    assert.equal(dsDup.status, "duplicate");
    assert.equal(dsDup.duplicateOf, ds1.id);

    // Registry listing must exclude duplicates
    const activeList = listOpenDatasets({ includeDeleted: false, limit: 200 });
    assert.equal(activeList.filter((d) => d.id === ds1.id).length, 1);
    assert.equal(activeList.some((d) => d.id === dsDup.id), false);

    // RAG search must return clean content separated from MIT metadata and zero refusals
    const ragHits = searchAcquiredDatasetsRag(uniqueTag, 5);
    assert.equal(ragHits.length, 1);
    assert.ok(ragHits[0].actualContent.includes(uniqueTag));
    assert.doesNotMatch(ragHits[0].actualContent, /License:\s*MIT|Open Dataset:/i);
    assert.doesNotMatch(ragHits[0].actualContent, /Sorry, but I can't assist/i);
    assert.equal(ragHits[0].metadata.license, "MIT");
    assert.equal(ragHits[0].metadata.domain, "scientific_research");
    assert.equal(ragHits[0].metadata.recordId, ragHits[0].record.id);
    assert.ok(ragHits[0].metadata.datasetName.length > 0);
    assert.ok(ragHits[0].metadata.version.length > 0);

    // Summarize datasets & knowledge domains (both AETHER and AERIS in Strict Offline Mode)
    const prompt =
      "Summarize our acquired open-source datasets and tell me what knowledge domains we have ingested.";
    assert.equal(isDatasetOrDomainSummaryQuery(prompt), true);
    assert.equal(isDatasetOrDomainSummaryQuery("Python programming kya hai?"), false);

    const aetherRes = await executeAetherBrainTurn({
      messages: [{ role: "user", content: prompt }],
      activeCompanion: "aether",
      forceOffline: true,
      webSearch: false,
      modelRouterPref: { mode: "locked", operatingMode: "offline" },
    });
    const aerisRes = await executeAetherBrainTurn({
      messages: [{ role: "user", content: prompt }],
      activeCompanion: "aeris",
      forceOffline: true,
      webSearch: false,
      modelRouterPref: { mode: "locked", operatingMode: "offline" },
    });

    assert.equal(aetherRes.ok, true);
    assert.equal(aerisRes.ok, true);
    assert.equal(aetherRes.inferenceStatus, "deterministic");
    assert.equal(aetherRes.reply, aerisRes.reply, "AETHER and AERIS must use the exact same central registry summary");
    assert.ok(aetherRes.reply.includes("audit-aether-sample.jsonl"));
    assert.ok(aetherRes.reply.includes("scientific_research"));
    assert.ok(aetherRes.reply.includes("MIT"));
    assert.doesNotMatch(aetherRes.reply, /Sorry, but I can't assist/i);

    const selfAns = await answerWithSelfAnsweringEngine({
      query: prompt,
      strictOffline: true,
    });
    assert.equal(selfAns.answered, true);
    assert.equal(selfAns.methodUsed, "deterministic_db_query");
    assert.ok(selfAns.answer.includes("audit-aether-sample.jsonl"));

    // Verify factual self-answer on uniqueTag separates metadata & content cleanly
    const factAns = await answerWithSelfAnsweringEngine({
      query: `Explain ${uniqueTag} coherence`,
      strictOffline: true,
    });
    assert.equal(factAns.answered, true);
    assert.ok(factAns.answer.includes(uniqueTag));
    assert.ok(factAns.answer.includes("**Metadata & Attribution:**"));
    assert.ok(factAns.citations[0]?.metadata?.license === "MIT");

    // Simulate missing FTS5 index row and verify transaction-safe repair
    const db = getAetherDatabase();
    const firstRecId = ragHits[0].record.id;
    db.prepare(`DELETE FROM dataset_records_fts WHERE record_id = ?`).run(firstRecId);
    assert.equal(searchDatasetRecordsFts([uniqueTag], 5).length, 0);

    const repairRes = verifyAndRepairFts5Consistency();
    assert.equal(repairRes.repaired, true);
    assert.equal(repairRes.ok, true);
    assert.equal(searchDatasetRecordsFts([uniqueTag], 5).length, 1);
  } finally {
    if (dsDupId) purgeDatasetPermanently(dsDupId);
    purgeDatasetPermanently(ds1.id);
  }
});

test("Boilerplate detectors and zero-dataset domain summary behave accurately", async () => {
  assert.equal(isRefusalOrLowQualityBoilerplate("Sorry, but I can't assist with that request."), true);
  assert.equal(isRefusalOrLowQualityBoilerplate("As an AI language model, I cannot do that."), true);
  assert.equal(
    isRefusalOrLowQualityBoilerplate(
      "Photosynthesis converts light energy into chemical energy inside chloroplasts."
    ),
    false
  );
  assert.equal(
    stripLicenseMetadataFromContent(
      "Water boils at 100C. [Open Dataset: WikiSci | License: CC-BY-SA-3.0]"
    ),
    "Water boils at 100C."
  );

  const summary = summarizeAcquiredDatasetsAndDomains();
  assert.ok(Array.isArray(summary.universalKnowledgeDomains));
  assert.ok(summary.universalKnowledgeDomains.length > 0);
  assert.ok(summary.formattedSummary.length > 20);
});
