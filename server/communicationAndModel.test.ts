import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import {
  decodeBpeTokens,
  encodeWithBpe,
  exportCommunicationDatasetJsonl,
  getCleanedCommunicationDataset,
  getIndependentModelOverview,
  rollbackIndependentModel,
  trainBpeTokenizer,
  trainIndependentCommunicationModel,
} from "./aetherModelCore.ts";
import {
  analyzeHumanCommunication,
  detectHumanLanguageStyle,
  normalizeHumanText,
  runCommunicationEvaluationSuite,
} from "./communicationEngine.ts";
import { tryDeterministicLocalUtility } from "./localAssistant.ts";
import { ingestStructuredDocument } from "./universalLearning.ts";

test("Real BPE subword tokenizer trains merges and encodes/decodes English and Hinglish text", () => {
  const bpe = trainBpeTokenizer(
    [
      "recursion calls a smaller subproblem until base case",
      "bhai python seekhna hai shuru se step by step",
      "simple analogy recursion nested boxes base case",
    ],
    40
  );
  assert.ok(bpe.merges.length > 0);
  assert.ok(bpe.vocabSize > 15);

  const encoded = encodeWithBpe("recursion base case", bpe);
  assert.ok(encoded.tokens.length > 0);
  assert.equal(encoded.tokens.length, encoded.ids.length);

  const decoded = decodeBpeTokens(encoded.tokens);
  assert.equal(decoded, "recursion base case");
});

test("Multilingual communication corpus spans EN/HI/Hinglish and exports valid SFT + DPO JSONL", () => {
  const dataset = getCleanedCommunicationDataset();
  assert.ok(dataset.entries.length >= 30);
  assert.ok(dataset.languages.en > 0);
  assert.ok(dataset.languages.hi > 0);
  assert.ok(dataset.languages.hinglish > 0);

  const jsonl = exportCommunicationDatasetJsonl("all");
  const lines = jsonl.split("\n").filter(Boolean);
  assert.equal(lines.length, dataset.entries.length * 2);

  const parsedSft = JSON.parse(lines[0]) as { type?: string; messages?: unknown[] };
  const parsedDpo = JSON.parse(lines[1]) as {
    type?: string;
    chosen?: string;
    rejected?: string;
  };
  assert.equal(parsedSft.type, "communication_sft");
  assert.ok(Array.isArray(parsedSft.messages));
  assert.equal(parsedDpo.type, "communication_preference_dpo");
  assert.ok(parsedDpo.chosen && parsedDpo.rejected);
});

test("Independent multinomial softmax model trains locally on CPU, reports real metrics, and supports rollback", () => {
  const ckpt1 = trainIndependentCommunicationModel({
    epochs: 35,
    note: "Test checkpoint A",
  });
  assert.equal(ckpt1.classes.length, 14);
  assert.ok(ckpt1.classes.includes("capabilities_query"));
  assert.ok(ckpt1.metrics.trainSamples > 10);
  assert.ok(ckpt1.metrics.validationSamples > 2);
  assert.ok(ckpt1.metrics.finalTrainLoss >= 0);
  assert.ok(ckpt1.metrics.trainAccuracy >= 50);
  assert.ok(ckpt1.metrics.validationAccuracy > 0);

  const ckpt2 = trainIndependentCommunicationModel({
    epochs: 40,
    note: "Test checkpoint B",
  });
  assert.ok(ckpt2.version > ckpt1.version);

  const rolled = rollbackIndependentModel(ckpt1.version);
  assert.equal(rolled.version, ckpt1.version);

  const overview = getIndependentModelOverview();
  assert.equal(overview.activeVersion, ckpt1.version);
  assert.ok(overview.honestHardwareBoundary.runningLocallyOnCpu.length >= 3);
  assert.ok(overview.honestHardwareBoundary.requiresDedicatedGpuCluster.length >= 2);

  // Restore latest checkpoint as active cleanly
  rollbackIndependentModel(ckpt2.version);
});

test("Human NLU handles typos, Hinglish, multi-turn confusion retries, and user corrections", () => {
  const normalized = normalizeHumanText("expln recrsion in smpl words plz");
  assert.ok(normalized.includes("explain"));
  assert.ok(normalized.includes("recursion"));
  assert.ok(normalized.includes("simple"));

  assert.equal(detectHumanLanguageStyle("Bhai ye kaise hoga?"), "hinglish");
  assert.equal(detectHumanLanguageStyle("आर्टिफिशियल इंटेलिजेंस क्या है"), "hi");
  assert.equal(detectHumanLanguageStyle("Explain HTTPS encryption clearly"), "en");

  const retry = analyzeHumanCommunication({
    prompt: "Bhai samjha nahi",
    history: [
      { role: "user", content: "Explain recursion" },
      { role: "assistant", content: "Recursion is a function calling itself." },
    ],
  });
  assert.equal(retry.isConfusionRetry, true);
  assert.equal(retry.depthLevel, "beginner");
  assert.ok(retry.resolvedTopic.toLowerCase().includes("recursion"));

  const correction = analyzeHumanCommunication({
    prompt: "Nahi yaar main JavaScript nahi TypeScript ki baat kar raha tha",
    history: [{ role: "user", content: "Explain scripting" }],
  });
  assert.equal(correction.isUserCorrection, true);
  assert.equal(correction.correctedToTopic?.toLowerCase(), "typescript");
});

test("12-scenario Human Communication & Adaptive Teaching Evaluation Suite passes 12/12", () => {
  const report = runCommunicationEvaluationSuite();
  assert.equal(report.totalScenarios, 12);
  const failed = report.scenarios.filter((s) => !s.passed);
  assert.equal(
    failed.length,
    0,
    `Failed communication scenarios: ${failed.map((f) => `${f.scenario} (${f.resolvedTopic})`).join(", ")}`
  );
  assert.equal(report.passedScenarios, 12);
  assert.ok(report.overallScore >= 85);
});

test("Independent local assistant responds cleanly without external API keys for Hinglish, follow-ups, and grammar coaching", () => {
  const hinglish = tryDeterministicLocalUtility(
    "Bhai Python seekhna hai shuru se, ye kaise hoga?"
  );
  assert.ok(hinglish);
  assert.ok(/Python/i.test(hinglish.content));

  const grammar = tryDeterministicLocalUtility(
    "Correct my English: Yesterday I go to market and buyed apples"
  );
  assert.ok(grammar);
  assert.ok(/went/i.test(grammar.content));
  assert.ok(/bought/i.test(grammar.content));

  const followUp = tryDeterministicLocalUtility("Bhai samjha nahi", undefined, {
    history: [
      { role: "user", content: "Explain recursion" },
      { role: "assistant", content: "Recursion calls itself with smaller inputs." },
    ],
  });
  assert.ok(followUp);
  assert.ok(/line at a counter|analogy/i.test(followUp.content));
});

test("Structured document & ZIP ingestion parses CSV/MD safely and blocks Zip-slip traversal entries", async () => {
  const csvRes = await ingestStructuredDocument({
    filename: `metrics-${Date.now()}.csv`,
    contentText: "language,speed,type\nTypeScript,fast,typed\nPython,readable,dynamic",
  });
  assert.equal(csvRes.format, "csv");
  assert.equal(csvRes.created, 1);

  const zip = new JSZip();
  zip.file(
    "notes/quantum_intro.md",
    "Quantum entanglement links photon polarization states across measurement stations in verified optics experiments."
  );
  // Equal 15-byte filename patched directly in ZIP headers to simulate an authentic crafted Zip-slip archive
  zip.file("aa/bb/xxxxxx.md", "root:x:0:0:root:/root:/bin/bash -- unauthorized traversal test content");
  const rawBuf = await zip.generateAsync({ type: "nodebuffer" });
  const patchedText = rawBuf.toString("latin1").replace(/aa\/bb\/xxxxxx\.md/g, "../../etc/pw.md");
  const base64Zip = Buffer.from(patchedText, "latin1").toString("base64");

  const zipRes = await ingestStructuredDocument({
    filename: `archive-${Date.now()}.zip`,
    base64Data: base64Zip,
    license: "MIT",
  });
  assert.equal(zipRes.format, "zip");
  assert.ok(zipRes.created + zipRes.duplicatesSkipped >= 1);
  assert.ok(zipRes.rejectedEntries >= 1);
});
