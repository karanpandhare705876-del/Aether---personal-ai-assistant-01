import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";

import {
  closeAetherDatabase,
  getAetherDatabase,
  initializeAetherDatabase,
  listDatasetRecordsByDataset,
} from "./database.ts";
import {
  estimateDatasetStorageFit,
  getManagedStorageBreakdown,
  getStorageQuotaMb,
  ingestUploadedDatasetFile,
  purgeDatasetPermanently,
  setStorageQuotaMb,
} from "./datasetManager.ts";
import {
  activateOrRollbackModelVersion,
  exportFineTuneBundleZip,
  importFineTunedModelVersion,
  prepareFineTuneRun,
} from "./fineTuningPipeline.ts";
import { verifyModelWeightsFitQuota } from "./localLlmManager.ts";
import { searchAcquiredDatasetsRag } from "./universalLearning.ts";

async function withIsolatedEnv(fn: () => Promise<void> | void): Promise<void> {
  const prevDataDir = process.env.AETHER_DATA_DIR;
  const prevDbPath = process.env.AETHER_DB_PATH;
  const prevModelsDir = process.env.AETHER_MODELS_DIR;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "aether-exp-test-"));
  const tmpData = path.join(tmpDir, "data");
  const tmpModels = path.join(tmpDir, "models");
  fs.mkdirSync(tmpData, { recursive: true });
  fs.mkdirSync(tmpModels, { recursive: true });

  closeAetherDatabase();
  process.env.AETHER_DATA_DIR = tmpData;
  process.env.AETHER_DB_PATH = path.join(tmpData, "aether.db");
  process.env.AETHER_MODELS_DIR = tmpModels;
  initializeAetherDatabase();

  try {
    await fn();
  } finally {
    closeAetherDatabase();
    if (prevDataDir === undefined) delete process.env.AETHER_DATA_DIR;
    else process.env.AETHER_DATA_DIR = prevDataDir;
    if (prevDbPath === undefined) delete process.env.AETHER_DB_PATH;
    else process.env.AETHER_DB_PATH = prevDbPath;
    if (prevModelsDir === undefined) delete process.env.AETHER_MODELS_DIR;
    else process.env.AETHER_MODELS_DIR = prevModelsDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

test("2048 MB quota enforcement tracks total managed storage across datasets and model weights", async () => {
  await withIsolatedEnv(() => {
    setStorageQuotaMb(2048);
    assert.equal(getStorageQuotaMb(), 2048);
    const report = getManagedStorageBreakdown();
    assert.equal(report.configuredQuotaMb, 2048);
    assert.ok(typeof report.remainingQuotaBytes === "number");
    assert.ok("finetuneRunsBytes" in report.categories);
    assert.ok("runtimeBytes" in report.categories);

    const hugeFit = estimateDatasetStorageFit(2200 * 1024 * 1024);
    assert.equal(hugeFit.withinQuota, false);

    const weightFit = verifyModelWeightsFitQuota(report.remainingQuotaBytes + 5 * 1024 * 1024);
    assert.equal(weightFit.ok, false);
    assert.match(weightFit.error || "", /quota exceeded/i);
  });
});

test("Blocks CC-BY-SA copyleft datasets, normalizes multi-schema commercial-clean records, and serves offline RAG", async () => {
  await withIsolatedEnv(async () => {
    const marker = `EXP_${Date.now()}`;
    const jsonl = [
      JSON.stringify({
        question: `SciCheck ${marker}: What gas do plants absorb for photosynthesis?`,
        correct_answer: "Carbon dioxide",
        support: "Plants take in carbon dioxide through stomata during photosynthesis.",
      }),
      JSON.stringify({
        question: `SecCheck ${marker}: Which HTTP header prevents clickjacking?`,
        subject: "computer_security",
        choices: ["Accept-Encoding", "X-Frame-Options", "ETag", "Host"],
        answer: 1,
      }),
      JSON.stringify({
        question: `BioCheck ${marker}: Which organ pumps blood?`,
        choices: { text: ["Liver", "Heart", "Kidney"], label: ["A", "B", "C"] },
        answerKey: "B",
      }),
      JSON.stringify({
        dialect: "mar_Deva",
        flores_passage: `पुणे हे महाराष्ट्रातील एक प्रमुख शहर आहे (${marker}).`,
        question: `${marker} पुणे कोणत्या राज्यात आहे?`,
        mc_answer1: "महाराष्ट्र",
        mc_answer2: "गुजरात",
        correct_answer_num: "1",
      }),
      JSON.stringify({
        title: `Quantum Tunneling ${marker}`,
        url: "https://example.org/quantum_tunnelling",
        text: `Quantum tunneling (${marker}) allows particles to pass through potential energy barriers even when classical energy is lower.`,
      }),
    ].join("\n");

    await assert.rejects(
      () =>
        ingestUploadedDatasetFile({
          fileName: `blocked_${marker}.jsonl`,
          contentText: jsonl,
          category: "educational",
          license: "CC-BY-SA-4.0",
        }),
      /commercial cleanup policy|CC-BY-SA/i
    );

    const ds = await ingestUploadedDatasetFile({
      fileName: `multi_schema_${marker}.jsonl`,
      contentText: jsonl,
      category: "educational",
      license: "Apache-2.0",
    });

    try {
      assert.equal(ds.extractedRecords, 5);
      const records = listDatasetRecordsByDataset(ds.id, 0, 10);
      const sciqRec = records.find((r) => r.instruction.includes("SciCheck"));
      assert.ok(sciqRec?.outputText.includes("Carbon dioxide"));

      const mmluRec = records.find((r) => r.instruction.includes("SecCheck"));
      assert.ok(mmluRec?.outputText.includes("X-Frame-Options"));

      const arcRec = records.find((r) => r.instruction.includes("BioCheck"));
      assert.ok(arcRec?.outputText.includes("Heart"));

      const marRec = records.find((r) => r.outputText.includes("महाराष्ट्र"));
      assert.ok(marRec, "Devanagari Marathi answer should be extracted");

      const docRec = records.find((r) => r.title.includes("Quantum Tunneling"));
      assert.ok(docRec?.instruction.includes("Explain Quantum Tunneling"));

      const securityHits = searchAcquiredDatasetsRag(`clickjacking X-Frame-Options ${marker}`, 3);
      assert.ok(securityHits.length >= 1);
      const marathiHits = searchAcquiredDatasetsRag(`महाराष्ट्र पुणे ${marker}`, 3);
      assert.ok(marathiHits.length >= 1);
    } finally {
      purgeDatasetPermanently(ds.id);
    }
  });
});

test("Prepares SFT bundle ZIP with Colab notebook and imports fine-tuned GGUF with rollback safety", async () => {
  await withIsolatedEnv(async () => {
    const marker = `SFT_${Date.now()}`;
    const jsonl = Array.from({ length: 12 }, (_, i) =>
      JSON.stringify({
        instruction: `Solve physics problem #${i + 1} (${marker})`,
        input: "",
        output: `Kinetic energy is 0.5 * m * v^2 for scenario #${i + 1} (${marker}).`,
      })
    ).join("\n");

    const ds = await ingestUploadedDatasetFile({
      fileName: `sft_${marker}.jsonl`,
      contentText: jsonl,
      category: "scientific_research",
      license: "MIT",
    });

    const testBaseId = `test-base-${marker.toLowerCase()}`;
    let runDir = "";
    let importedPath = "";
    try {
      const prep = prepareFineTuneRun({
        name: `Test SFT ${marker}`,
        baseModelId: testBaseId,
        baseModelRepo: "Qwen/Qwen2.5-0.5B-Instruct",
        method: "QLoRA",
        datasetIds: [ds.id],
        maxExamples: 20,
      });
      runDir = prep.run.outputDir;
      assert.ok(prep.run.trainCount >= 8);
      assert.ok(prep.run.valCount >= 2);

      const zipOut = await exportFineTuneBundleZip(prep.run.id);
      const zip = await JSZip.loadAsync(zipOut.buffer);
      assert.ok(zip.file("train.jsonl"));
      assert.ok(zip.file("val.jsonl"));
      assert.ok(zip.file("train_lora.py"));
      assert.ok(zip.file("training_config.json"));
      assert.ok(zip.file("AETHER_Colab_FineTune.ipynb"));
      assert.ok(zip.file("README.md"));

      const ggufHeader = Buffer.alloc(64);
      ggufHeader.write("GGUF", 0, "ascii");
      ggufHeader.writeUInt32LE(3, 4);
      ggufHeader.writeBigUInt64LE(BigInt(0), 8);
      ggufHeader.writeBigUInt64LE(BigInt(0), 16);

      const imported = await importFineTunedModelVersion({
        name: `ft-test-${marker}`,
        baseModelId: testBaseId,
        baseModelRepo: "Qwen/Qwen2.5-0.5B-Instruct",
        format: "GGUF",
        fileName: `ft-${marker}.gguf`,
        base64Data: ggufHeader.toString("base64"),
        activate: true,
      });
      importedPath = imported.version.storagePath;
      assert.equal(imported.version.active, true);

      const rolledBack = activateOrRollbackModelVersion({
        action: "rollback",
        baseModelId: testBaseId,
      });
      assert.equal(rolledBack.ok, true);
      assert.ok(rolledBack.activeVersion, "Baseline rollback version must be preserved and restored");
    } finally {
      purgeDatasetPermanently(ds.id);
      const db = getAetherDatabase();
      db.prepare("DELETE FROM model_versions WHERE base_model_id = ?").run(testBaseId);
      if (runDir) fs.rmSync(path.dirname(runDir), { recursive: true, force: true });
      if (importedPath) fs.rmSync(path.dirname(importedPath), { recursive: true, force: true });
    }
  });
});
