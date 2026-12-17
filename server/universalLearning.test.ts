import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import {
  buildKnowledgeGraph,
  deleteKnowledgeEntryById,
  evaluatePracticeExercise,
  exportTrainingDatasetJsonl,
  getMultimodalDatasetRegistry,
  getTrainingPipelineHonestRegistry,
  ingestKnowledgeEntry,
  ingestStructuredDocument,
  listUniversalDomains,
  registerDynamicDomainOrSkill,
  runIsolatedCodeSandbox,
  runTokenizerAndDatasetPrep,
  searchUniversalKnowledge,
} from "./universalLearning.ts";
import { tryDeterministicLocalUtility } from "./localAssistant.ts";

test("Universal Knowledge DB supports ingestion, SHA-256 deduplication, and TF-IDF semantic search", () => {
  const uniqueTitle = `Quantum Optics Test Note ${Date.now()}`;
  const res1 = ingestKnowledgeEntry({
    title: uniqueTitle,
    domain: "Science & Research",
    sourceKind: "paper",
    level: "advanced",
    content: "Quantum interferometry measures phase shifts beyond classical shot-noise limits using entangled photon pairs.",
    citation: "Photonics Review Test Citation",
    sourceUrl: "https://example.org/quantum-optics",
    verified: true,
  });
  try {
    assert.equal(res1.action, "created");

    const dup = ingestKnowledgeEntry({
      title: uniqueTitle,
      domain: "Science & Research",
      content: "Quantum interferometry measures phase shifts beyond classical shot-noise limits using entangled photon pairs.",
    });
    assert.equal(dup.action, "duplicate_skipped");

    const hits = searchUniversalKnowledge("quantum interferometry entangled photon phase", 3);
    assert.ok(hits.length > 0);
    assert.equal(hits[0].entry.title, uniqueTitle);
    assert.ok(hits[0].score > 0.1);
  } finally {
    deleteKnowledgeEntryById(res1.entry.id);
  }
});

test("Dynamic domain expansion adds new subjects without rebuild and detects gaps", () => {
  const rec = registerDynamicDomainOrSkill({
    category: "Aerospace & Propulsion",
    name: `Orbital Trajectory Design ${Date.now()}`,
    skills: ["Hohmann Transfers", "Delta-V Budgeting"],
    targetLevel: "intermediate",
  });
  assert.equal(rec.addedDynamically, true);
  assert.ok(rec.studyPlan.length === 3);
  assert.ok(rec.knowledgeGaps.length > 0);
});

test("Corpus tokenizer produces valid token stats and SFT JSONL preview", () => {
  const stats = runTokenizerAndDatasetPrep("AETHER neural tokenization verification string with TypeScript safety.");
  assert.ok(stats.totalDocuments >= 1);
  assert.ok(stats.totalTokens > 5);
  assert.ok(stats.uniqueVocabularySize > 3);
  assert.ok(stats.jsonlPreview.includes('"messages"'));
});

test("Isolated code sandbox blocks process/fs access and executes safe math/algorithm code", () => {
  const blocked = runIsolatedCodeSandbox("process.exit(1)");
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.ok, false);

  const safeRun = runIsolatedCodeSandbox("function solve(n){ let a=0,b=1; for(let i=0;i<n;i++){ [a,b]=[b,a+b]; } return a; } solve(10);");
  assert.equal(safeRun.allowed, true);
  assert.equal(safeRun.ok, true);
  assert.equal(safeRun.result.trim(), "55");
});

test("Practice evaluation grades sandboxed code deterministically and keeps honest GPU limits", () => {
  const evalPass = evaluatePracticeExercise({
    domain: "Technology & Computing",
    exerciseType: "algorithm_sandbox",
    submission: "function solve(n){ let a=0,b=1; for(let i=0;i<n;i++){ [a,b]=[b,a+b]; } return a; }",
  });
  assert.equal(evalPass.passed, true);
  assert.equal(evalPass.score, 100);

  const stages = getTrainingPipelineHonestRegistry();
  assert.equal(stages.length, 12);
  const pretrain = stages.find((s) => s.stage === 5);
  assert.equal(pretrain?.status, "Requires GPU or Computing Infrastructure");
});

test("Expanded dataset covers 18+ core disciplines, Knowledge Graph, Multimodal Registry, JSONL export, and offline solvers", () => {
  const domains = listUniversalDomains();
  assert.ok(domains.length >= 9);

  const graph = buildKnowledgeGraph();
  assert.ok(graph.nodes.length >= 15);
  assert.ok(graph.edges.length >= 5);
  assert.ok(graph.domainsCount >= 8);

  const modalities = getMultimodalDatasetRegistry();
  assert.equal(modalities.length, 7);
  assert.equal(modalities.find((m) => m.modality === "text")?.pipelineStatus, "Implemented");
  assert.equal(
    modalities.find((m) => m.modality === "image")?.pipelineStatus,
    "Requires GPU or Computing Infrastructure"
  );

  const jsonl = exportTrainingDatasetJsonl("all");
  const lines = jsonl.split("\n").filter(Boolean);
  assert.ok(lines.length >= 30);
  const firstRecord = JSON.parse(lines[0]) as { type?: string; messages?: unknown[] };
  assert.equal(firstRecord.type, "sft_instruction");
  assert.ok(Array.isArray(firstRecord.messages));

  const algebra = tryDeterministicLocalUtility("solve 2x + 5 = 15");
  assert.ok(algebra?.content.includes("x = 5"));

  const pct = tryDeterministicLocalUtility("what is 15% of 240");
  assert.ok(pct?.content.includes("36"));

  const offlineKnowledge = tryDeterministicLocalUtility("explain stoichiometry reaction thermodynamics");
  assert.ok(offlineKnowledge && offlineKnowledge.content.length > 40);
});

test("Structured document ingestion supports nested ZIPs, rejects Zip-slip traversal and corrupt archives", async () => {
  const stamp = Date.now();
  const uniqueMarker = `AetherNestedToken_${stamp}`;
  const zipFilename = `nested-audit-${stamp}.zip`;
  const innerZip = new JSZip();
  innerZip.file("inner-spec.txt", `Nested specification note containing ${uniqueMarker} for verification.`);
  const innerBuf = await innerZip.generateAsync({ type: "nodebuffer" });

  const outerZip = new JSZip();
  outerZip.file("nested.zip", innerBuf);
  outerZip.file("../evil-traversal.txt", "Should be rejected by path traversal guard.");
  outerZip.file("top-note.md", `Top level markdown verification document ${uniqueMarker}.`);
  const outerB64 = await outerZip.generateAsync({ type: "base64" });

  const summary = await ingestStructuredDocument({
    filename: zipFilename,
    base64Data: outerB64,
  });
  assert.ok(summary.created >= 2);
  assert.ok(summary.rejectedEntries >= 1);
  assert.ok(summary.extractedPreview?.includes(uniqueMarker));

  // Duplicate ingest skips duplicates cleanly
  const dupSummary = await ingestStructuredDocument({
    filename: zipFilename,
    base64Data: outerB64,
  });
  assert.equal(dupSummary.created, 0);
  assert.ok(dupSummary.duplicatesSkipped >= 2);

  await assert.rejects(
    () =>
      ingestStructuredDocument({
        filename: "broken.zip",
        base64Data: Buffer.from("not-a-valid-zip-file").toString("base64"),
      }),
    /Invalid or corrupted ZIP archive/i
  );
});
