import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  closeAetherDatabase,
  createDatabaseBackup,
  getAppSetting,
  getDatabaseStatusSnapshot,
  initializeAetherDatabase,
  listDatabaseBackups,
  listDbBrainMemories,
  listDbConversationsRaw,
  listDbModelRegistryRecords,
  listSystemDiagnostics,
  recordModelInstallationEvent,
  recordSystemDiagnostic,
  restoreDatabaseFromBackup,
  setAppSetting,
  setDatabaseFailureSimulationForTest,
  syncDbConversations,
  upsertDbBrainMemory,
  upsertDbModelRegistryRecord,
} from "./database.ts";
import {
  ensureLlamaCppRuntimeReady,
  getLocalLlmDiagnostics,
  inspectLocalStorageReport,
  verifyGgufFileHeader,
} from "./localLlmManager.ts";

test("SQLite WAL database initializes, runs schema migrations, persists records, backs up, restores, and handles failure simulation", async () => {
  const prevDbPath = process.env.AETHER_DB_PATH;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "aether-db-test-"));
  const testDbPath = path.join(tmpDir, "aether-test.db");
  closeAetherDatabase();
  process.env.AETHER_DB_PATH = testDbPath;

  try {
    const init = initializeAetherDatabase();
    assert.equal(init.ok, true);
    assert.ok(init.schemaVersion >= 1);

    // Persist settings
    assert.equal(setAppSetting("router_operating_mode", "offline"), true);
    assert.equal(getAppSetting<string>("router_operating_mode"), "offline");

    // Persist model registry record & installation event
    assert.equal(
      upsertDbModelRegistryRecord({
        modelId: "qwen2.5-1.5b-instruct-q4_k_m",
        name: "Qwen 2.5 1.5B Instruct (Q4_K_M)",
        provider: "llama_cpp",
        runtime: "llama.cpp",
        format: "GGUF",
        modelVersion: "1.5B-Q4_K_M",
        installPath: "/tmp/test.gguf",
        status: "INSTALLED",
        lifecycleState: "INFERENCE_VERIFIED",
        compatibility: "compatible",
        storageBytes: 1117320736,
        expectedBytes: 1117320736,
        sha256: "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e",
        verifiedSha256: true,
        lastSuccessfulInferenceAt: Date.now(),
        lastInferenceLatencyMs: 620,
        lastTokensPerSec: 18.4,
        lastInferenceSample: "READY",
        errorMessage: null,
        installedAt: Date.now(),
        updatedAt: Date.now(),
      }),
      true
    );
    const models = listDbModelRegistryRecords();
    assert.equal(models.length, 1);
    assert.equal(models[0].lifecycleState, "INFERENCE_VERIFIED");
    assert.equal(models[0].verifiedSha256, true);

    recordModelInstallationEvent({
      modelId: "qwen2.5-1.5b-instruct-q4_k_m",
      eventType: "verify_sha256",
      status: "INSTALLED",
      bytesDownloaded: 1117320736,
      sha256: "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e",
    });

    // Persist shared Brain memories & conversations
    upsertDbBrainMemory({
      id: "mem_test_1",
      category: "preference",
      content: "User prefers Hinglish explanations for programming basics.",
      tags: ["hinglish", "coding"],
      source: "aeris_hologram",
      confidence: 0.94,
      verified: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    const memories = listDbBrainMemories();
    assert.equal(memories.length, 1);
    assert.equal(memories[0].source, "aeris_hologram");

    syncDbConversations([
      {
        id: "conv_1",
        title: "Python & Coding Session",
        pinned: true,
        archived: false,
        messages: [
          { role: "user", content: "Coding kya hai?" },
          { role: "assistant", content: "Coding computer ko instructions dene ka tarika hai." },
        ],
        updatedAt: Date.now(),
      },
    ]);
    const convs = listDbConversationsRaw();
    assert.equal(convs.length, 1);
    assert.equal(convs[0].messages.length, 2);

    // Record system diagnostics
    recordSystemDiagnostic({
      id: "diag_test_1",
      component: "local_llm",
      status: "ok",
      summary: "Verified local GGUF token generation",
      details: { tokensPerSec: 18.4 },
    });
    const diags = listSystemDiagnostics(10);
    assert.ok(diags.some((d) => d.id === "diag_test_1"));

    // Snapshot & honest Cloud SQL blocker reporting
    const status = getDatabaseStatusSnapshot();
    assert.equal(status.connected, true);
    assert.equal(status.journalMode, "wal");
    assert.equal(status.integrityStatus, "ok");
    assert.equal(status.cloudSqlStatus.available, false);
    assert.equal(status.cloudSqlStatus.reasonCode, "NO_VALID_PROJECT");
    assert.equal(status.tableCounts.model_registry, 1);
    assert.equal(status.tableCounts.brain_memories, 1);
    assert.equal(status.tableCounts.conversations, 1);

    // Create native SQLite backup
    const backupInfo = await createDatabaseBackup("unit");
    assert.ok(fs.existsSync(backupInfo.filePath));
    assert.ok(backupInfo.sizeBytes > 0);
    const backups = listDatabaseBackups();
    assert.ok(backups.some((b) => b.fileName === backupInfo.fileName));

    // Mutate state, then restore backup and confirm pre-mutation state returns
    assert.equal(setAppSetting("router_operating_mode", "online"), true);
    assert.equal(getAppSetting<string>("router_operating_mode"), "online");
    const restored = restoreDatabaseFromBackup(backupInfo.fileName);
    assert.equal(restored.ok, true);
    assert.equal(getAppSetting<string>("router_operating_mode"), "offline");

    // Simulate database failure & recovery
    setDatabaseFailureSimulationForTest("Simulated disk I/O fault");
    const failedStatus = getDatabaseStatusSnapshot();
    assert.equal(failedStatus.connected, false);
    assert.match(failedStatus.lastError ?? "", /Simulated disk I\/O fault/);

    setDatabaseFailureSimulationForTest(null);
    const recoveredStatus = getDatabaseStatusSnapshot();
    assert.equal(recoveredStatus.connected, true);
  } finally {
    setDatabaseFailureSimulationForTest(null);
    closeAetherDatabase();
    if (prevDbPath === undefined) {
      delete process.env.AETHER_DB_PATH;
    } else {
      process.env.AETHER_DB_PATH = prevDbPath;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Local storage diagnostics, llama.cpp runtime detection, and GGUF header integrity verification work accurately", () => {
  const storage = inspectLocalStorageReport();
  assert.equal(storage.modelsDir.exists, true);
  assert.equal(storage.modelsDir.writable, true);
  assert.equal(storage.weightsDir.exists, true);
  assert.equal(storage.weightsDir.writable, true);
  assert.equal(storage.runtimeDir.exists, true);
  assert.equal(storage.runtimeDir.writable, true);

  // Ensure runtime symlinks & permissions and verify installed llama.cpp runtime dynamically
  const runtimePrep = ensureLlamaCppRuntimeReady();
  assert.equal(runtimePrep.errors.length, 0);
  const diag = getLocalLlmDiagnostics();
  assert.equal(diag.runtimeAvailable, true, "llama-server binary should be detected");
  assert.ok(diag.runtimePath && fs.existsSync(diag.runtimePath));
  assert.ok(diag.hardware.llamaCppVersion && diag.hardware.llamaCppVersion.length > 0);
  assert.notEqual(diag.hardware.llamaCppVersion, "unknown");

  // Verify installed Qwen 2.5 1.5B GGUF weights header if present on disk
  const qwenPath = path.join(
    storage.weightsDir.path,
    "qwen2.5-1.5b-instruct-q4_k_m",
    "qwen2.5-1.5b-instruct-q4_k_m.gguf"
  );
  if (fs.existsSync(qwenPath)) {
    const ggufHeader = verifyGgufFileHeader(qwenPath);
    assert.equal(ggufHeader.ok, true, ggufHeader.error);
    assert.ok((ggufHeader.version ?? 0) >= 2);
  }

  // Verify corrupted / non-GGUF files are rejected accurately
  const tmpFile = path.join(os.tmpdir(), `aether-bad-gguf-${Date.now()}.gguf`);
  fs.writeFileSync(tmpFile, Buffer.from("NOT_A_GGUF_HEADER_DATA"), "binary");
  try {
    const badCheck = verifyGgufFileHeader(tmpFile);
    assert.equal(badCheck.ok, false);
    assert.match(badCheck.error ?? "", /Invalid GGUF magic header/);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
});
