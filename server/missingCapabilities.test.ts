import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import sharp from "sharp";

const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "aether-missing-cap-test-"));
process.env.AETHER_DATA_DIR = tmpDataDir;

import { getComputerTelemetry } from "./computerTelemetry.ts";
import {
  getKnowledgePersistenceSummary,
  ingestLocalDatasetPayload,
  parseStructuredDatasetContent,
  searchDatasetAndKnowledgeFts,
} from "./knowledgeDatasetSync.ts";
import { listCodingEngineCatalog } from "./codingAgentManager.ts";
import {
  SPECIALIST_REGISTRY,
  executeMultiAgentPipeline,
  executeSpecialistAgent,
} from "./specialistAgents.ts";
import { runEcosystemSelfRepairAudit } from "./selfHealing.ts";
import { detectUiElementsFromScreenshot } from "./visualVisionEngine.ts";

test.after(() => {
  try {
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup
  }
});

test("computerTelemetry reads real host OS, CPU, RAM, processes, and clipboard status via systeminformation", async () => {
  const tel = await getComputerTelemetry();
  assert.equal(tel.ok, true);
  assert.ok(tel.cpu.cores >= 1);
  assert.ok(tel.memory.totalMB > 0);
  assert.ok(tel.topProcesses.length >= 1);
  assert.equal(typeof tel.clipboard.available, "boolean");
  assert.equal(typeof tel.display.headless, "boolean");
});

test("detectUiElementsFromScreenshot locates real contrast-bounded UI regions via sharp", async () => {
  const header = await sharp({
    create: { width: 320, height: 36, channels: 4, background: { r: 25, g: 110, b: 220, alpha: 1 } },
  }).png().toBuffer();
  const button = await sharp({
    create: { width: 90, height: 32, channels: 4, background: { r: 20, g: 190, b: 120, alpha: 1 } },
  }).png().toBuffer();
  const card = await sharp({
    create: { width: 160, height: 100, channels: 4, background: { r: 245, g: 245, b: 245, alpha: 1 } },
  }).png().toBuffer();

  const screen = await sharp({
    create: { width: 320, height: 240, channels: 4, background: { r: 12, g: 14, b: 20, alpha: 1 } },
  })
    .composite([
      { input: header, left: 0, top: 0 },
      { input: card, left: 20, top: 64 },
      { input: button, left: 200, top: 180 },
    ])
    .png()
    .toBuffer();

  const det = await detectUiElementsFromScreenshot(screen);
  assert.equal(det.ok, true);
  assert.equal(det.width, 320);
  assert.equal(det.height, 240);
  assert.ok(det.elementsCount >= 2, `expected >= 2 UI regions, got ${det.elementsCount}`);
});

test("knowledgeDatasetSync parses CSV/YAML/JSON, deduplicates, indexes SQLite FTS5, and searches via FTS5+Fuse", () => {
  const csvRows = parseStructuredDatasetContent("Name,Code\nIndia,IN\nJapan,JP\n", "csv", "geo");
  assert.equal(csvRows.length, 2);
  assert.equal(csvRows[0].title, "India");

  const yamlRows = parseStructuredDatasetContent(
    "- title: TypeScript\n  description: Typed JavaScript superset\n- title: Rust\n  description: Memory safe systems language\n",
    "yaml",
    "languages"
  );
  assert.equal(yamlRows.length, 2);

  const ing1 = ingestLocalDatasetPayload({
    id: "test-countries",
    title: "Test Countries",
    category: "world_reference",
    license: "CC0-1.0",
    format: "csv",
    rawText: "Name,Code\nIndia,IN\nIndia,IN\nGermany,DE\n",
  });
  assert.equal(ing1.ok, true);
  assert.equal(ing1.inserted, 2);
  assert.equal(ing1.duplicatesSkipped, 1);

  const summary = getKnowledgePersistenceSummary();
  assert.equal(summary.openDatasetsCount, 1);
  assert.equal(summary.datasetRecordsCount, 2);
  assert.equal(summary.ftsRecordsCount, 2);
  assert.equal(summary.ftsConsistent, true);

  const search = searchDatasetAndKnowledgeFts({ query: "India", limit: 5 });
  assert.equal(search.ok, true);
  assert.ok(search.hits.length >= 1);
  assert.equal(search.hits[0].title, "India");
});

test("all 11 specialist agents execute real tools & multi-agent pipeline runs for both AETHER and AERIS", async () => {
  assert.equal(SPECIALIST_REGISTRY.length, 11);

  for (const sp of SPECIALIST_REGISTRY) {
    const res = await executeSpecialistAgent(sp.id, { prompt: "HTTP" });
    assert.equal(res.specialistId, sp.id);
    assert.ok(
      ["completed", "hardware_unavailable"].includes(res.status),
      `specialist ${sp.id} returned unexpected status=${res.status}: ${res.summary}`
    );
  }

  const pipeAether = await executeMultiAgentPipeline(
    "Analyze repository architecture and check git status",
    "aether"
  );
  assert.equal(pipeAether.initiatedBy, "aether");
  assert.equal(pipeAether.primaryResult.specialistId, "coding_agent");
  assert.ok(pipeAether.collaboratorResults.length >= 1);
  assert.equal(pipeAether.verified, true);

  const pipeAeris = await executeMultiAgentPipeline("Research knowledge docs", "aeris");
  assert.equal(pipeAeris.initiatedBy, "aeris");
  assert.equal(pipeAeris.primaryResult.specialistId, "research_agent");
  assert.equal(pipeAeris.verified, true);

  // Confirm existing OpenHands entry is preserved
  const catalog = listCodingEngineCatalog();
  assert.ok(catalog.some((c) => c.id === "openhands"));
});

test("runEcosystemSelfRepairAudit checks SQLite integrity, FTS5, dependencies, and engine manifest", async () => {
  const audit = await runEcosystemSelfRepairAudit({ probeLocalApi: false });
  assert.equal(audit.database.connected, true);
  assert.equal(audit.database.integrityStatus, "ok");
  assert.equal(audit.database.ftsOk, true);
  assert.equal(audit.dependencies.missingPackages.length, 0);
  assert.ok(audit.enginesManifest.total >= 18);
  assert.ok(audit.enginesManifest.verified >= 10);
});
