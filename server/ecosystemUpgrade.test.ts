import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import sharp from "sharp";

const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "aether-eco-test-"));
process.env.AETHER_DATA_DIR = tmpDataDir;

import {
  compareScreenshotsVisually,
  inspectImageMetadata,
  observeAndUnderstandScreen,
} from "./visualVisionEngine.ts";
import {
  analyzeRepositoryArchitecture,
  getGitRepositoryDiff,
  getGitRepositoryStatus,
  listCodingEngineCatalog,
} from "./codingAgentManager.ts";
import {
  SPECIALIST_REGISTRY,
  listSpecialistHistory,
  routeToSpecialists,
} from "./specialistAgents.ts";
import {
  getAllLocalEngineStatuses,
  getEnginesManifest,
  installOptionalEngine,
  repairLocalEngine,
  verifyEngineIntegrity,
} from "./localEngineManager.ts";

test.after(() => {
  try {
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup issues
  }
});

test("visualVisionEngine inspects real PNG metadata and detects real pixel diffs", async () => {
  const basePng = await sharp({
    create: { width: 100, height: 100, channels: 4, background: { r: 10, g: 30, b: 200, alpha: 1 } },
  })
    .png()
    .toBuffer();

  const overlay = await sharp({
    create: { width: 40, height: 40, channels: 4, background: { r: 240, g: 20, b: 20, alpha: 1 } },
  })
    .png()
    .toBuffer();

  const modifiedPng = await sharp(basePng)
    .composite([{ input: overlay, left: 10, top: 10 }])
    .png()
    .toBuffer();

  const meta = await inspectImageMetadata(basePng);
  assert.equal(meta.ok, true);
  assert.equal(meta.width, 100);
  assert.equal(meta.height, 100);
  assert.equal(meta.format, "png");

  const sameDiff = await compareScreenshotsVisually(basePng, basePng);
  assert.equal(sameDiff.ok, true);
  assert.equal(sameDiff.screenChanged, false);
  assert.equal(sameDiff.changedPixels, 0);

  const changedDiff = await compareScreenshotsVisually(basePng, modifiedPng);
  assert.equal(changedDiff.ok, true);
  assert.equal(changedDiff.screenChanged, true);
  assert.ok(changedDiff.changePct >= 10, `expected >=10% pixel diff, got ${changedDiff.changePct}%`);
});

test("observeAndUnderstandScreen pauses OCR on sensitive password/OTP screens", async () => {
  const tinyPng = await sharp({
    create: { width: 32, height: 32, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } },
  })
    .png()
    .toBuffer();
  const dataUrl = `data:image/png;base64,${tinyPng.toString("base64")}`;

  const hierarchy = JSON.stringify({
    packageName: "com.example.bank",
    hasPasswordField: true,
    nodes: [
      { text: "Enter OTP Password", className: "android.widget.EditText", editable: true },
    ],
  });

  const result = await observeAndUnderstandScreen({
    hierarchyJson: hierarchy,
    screenshotDataUrl: dataUrl,
    currentGoal: "Read screen",
    runOcr: true,
  });

  assert.equal(result.blockedBySecurityGate, true);
  assert.equal(result.ocr, undefined);
  assert.equal(result.imageMeta?.ok, true);
});

test("codingAgentManager analyzes repo architecture, reads local Git, and blocks path traversal", async () => {
  const arch = analyzeRepositoryArchitecture();
  assert.equal(arch.ok, true);
  assert.ok(arch.fileCount > 10);
  assert.equal(arch.hasPackageJson, true);
  assert.ok(arch.frameworksDetected.includes("React"));

  const traversal = analyzeRepositoryArchitecture("../etc");
  assert.equal(traversal.ok, false);

  const gitStatus = await getGitRepositoryStatus();
  assert.equal(gitStatus.ok, true);
  assert.equal(typeof gitStatus.isRepo, "boolean");

  const gitDiff = await getGitRepositoryDiff();
  assert.equal(gitDiff.ok, true);

  const catalog = listCodingEngineCatalog();
  const skyvern = catalog.find((c) => c.id === "skyvern");
  assert.ok(skyvern);
  assert.equal(skyvern.status, "license_rejected");
  assert.equal(skyvern.license, "AGPL-3.0");
});

test("specialistAgents routes tasks across AETHER and AERIS with approval gates and history", () => {
  assert.equal(SPECIALIST_REGISTRY.length, 11);

  const buildRoute = routeToSpecialists("Build a 3D arcade game website", "aether");
  assert.equal(buildRoute.primary, "builder_agent");
  assert.ok(buildRoute.collaborators.includes("coding_agent"));
  assert.ok(buildRoute.collaborators.includes("testing_agent"));

  const gitRoute = routeToSpecialists("Analyze repo architecture and check git branch", "aeris");
  assert.equal(gitRoute.initiatedBy, "aeris");
  assert.equal(gitRoute.primary, "coding_agent");

  const payRoute = routeToSpecialists("Send payment via UPI on phone", "aeris");
  assert.equal(payRoute.requiresApproval, true);
  assert.ok(payRoute.collaborators.includes("security_agent"));

  const hist = listSpecialistHistory(10);
  assert.ok(hist.length >= 3);
});

test("localEngineManager persists SHA-256 manifest, verifies, repairs, and excludes AGPL-3.0 Skyvern", async () => {
  const statuses = await getAllLocalEngineStatuses();
  const ids = new Set(statuses.engines.map((e) => e.id));
  for (const required of [
    "node-red",
    "aedes-mqtt",
    "croner",
    "playwright",
    "tesseract-ocr",
    "sharp-vision",
    "pixelmatch-diff",
    "simple-git",
    "skyvern",
  ]) {
    assert.ok(ids.has(required as any), `Missing engine ${required}`);
  }

  const manifest = await getEnginesManifest();
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.engines["sharp-vision"]?.integrityStatus, "verified");
  assert.ok(manifest.engines["sharp-vision"]?.sha256);
  assert.equal(manifest.engines["skyvern"]?.integrityStatus, "excluded");

  const verify = await verifyEngineIntegrity("node-red");
  assert.equal(verify.ok, true);
  assert.equal(verify.entry?.integrityStatus, "verified");

  const repair = await repairLocalEngine("croner");
  assert.equal(repair.ok, true);
  assert.ok(repair.actions.length >= 1);

  const installSkyvern = installOptionalEngine("skyvern", true);
  assert.equal(installSkyvern.ok, false);
  const verifySkyvern = await verifyEngineIntegrity("skyvern");
  assert.equal(verifySkyvern.ok, false);
});
