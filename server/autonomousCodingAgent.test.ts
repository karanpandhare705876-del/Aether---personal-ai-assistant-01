import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

// Isolate agent run persistence in a temporary directory before importing module
const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "aether-agent-test-"));
process.env.AETHER_DATA_DIR = tmpDataDir;

const {
  cancelCodingAgentRun,
  clearCodingAgentRuns,
  deleteCodingAgentRun,
  getCodingAgentStatus,
  listCodingAgentRuns,
  resolveCodingAgentApproval,
  runAutonomousCodingAgent,
} = await import("./autonomousCodingAgent.ts");
const { deleteIdeProject, listIdeProjects } = await import("./ideWorkspace.ts");

const createdProjectIds: string[] = [];

test.after(() => {
  for (const id of createdProjectIds) {
    try {
      deleteIdeProject(id);
    } catch {
      // ignore if already deleted
    }
  }
  try {
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup error
  }
});

test("getCodingAgentStatus returns expected tools and safety flags", () => {
  const status = getCodingAgentStatus();
  assert.equal(typeof status.emergencyStop, "boolean");
  assert.equal(typeof status.codingBrainLabel, "string");
  assert.ok(status.tools.includes("list_files"));
  assert.ok(status.tools.includes("write_file"));
  assert.ok(status.tools.includes("delete_file"));
  assert.ok(status.tools.includes("run_command"));
});

test("runAutonomousCodingAgent scaffolds a playable game, verifies syntax and unit tests", async () => {
  const projectId = `agent-game-${Date.now().toString(36)}`;
  createdProjectIds.push(projectId);

  const run = await runAutonomousCodingAgent({
    projectId,
    instruction: "Build a playable 2D space shooter arcade game with touch controls",
    maxIterations: 2,
    createProjectIfMissing: true,
  });

  assert.equal(run.projectId, projectId);
  assert.equal(run.status, "completed");
  assert.equal(run.runMode, "build");
  assert.ok(run.snapshotId.length > 0);
  assert.ok(run.diagnosticsResult?.ok, "diagnostics should pass");
  assert.ok(run.testResult?.ok, "unit tests should pass");
  assert.equal(run.qualityScore, 100);

  const project = listIdeProjects().find((p) => p.id === projectId);
  assert.ok(project, "project should exist in workspace");
  const paths = project.files.filter((f) => f.type === "file").map((f) => f.path);
  assert.ok(paths.includes("index.html"));
  assert.ok(paths.includes("styles.css"));
  assert.ok(paths.includes("app.js"));
  assert.ok(paths.includes("app.test.mjs"));
});

test("new scaffolds (Snake, Tic-Tac-Toe AI, Focus Timer, Budget, Calculator) pass checks with 100/100 score", async () => {
  const prompts = [
    ["snake", "Build a Neon Snake game"],
    ["ttt", "Build a Tic-Tac-Toe game with AI"],
    ["pomo", "Build a Pomodoro focus timer"],
    ["budget", "Build a budget and expense tracker"],
    ["calc", "Build a calculator web app"],
  ] as const;

  for (const [slug, instruction] of prompts) {
    const projectId = `agent-${slug}-${Date.now().toString(36)}`;
    createdProjectIds.push(projectId);
    const run = await runAutonomousCodingAgent({
      projectId,
      instruction,
      maxIterations: 1,
      createProjectIfMissing: true,
    });
    assert.equal(run.status, "completed", `${slug} should complete cleanly`);
    assert.equal(run.qualityScore, 100, `${slug} should score 100/100`);
  }
});

test("test runMode adds smoke.test.mjs and passes verification", async () => {
  const projectId = `agent-smoke-${Date.now().toString(36)}`;
  createdProjectIds.push(projectId);

  const run = await runAutonomousCodingAgent({
    projectId,
    runMode: "test",
    instruction: "Add verification smoke test",
    maxIterations: 1,
    createProjectIfMissing: true,
  });

  assert.equal(run.status, "completed");
  assert.equal(run.runMode, "test");
  assert.ok(run.appliedChanges.some((c) => c.path === "smoke.test.mjs"));
});

test("cancelCodingAgentRun halts a pre-cancelled run cleanly", async () => {
  const projectId = `agent-stop-${Date.now().toString(36)}`;
  createdProjectIds.push(projectId);
  const clientRunId = `arun-cancel-${Date.now().toString(36)}`;
  cancelCodingAgentRun(clientRunId);

  const run = await runAutonomousCodingAgent({
    projectId,
    clientRunId,
    instruction: "Build a Neon Snake game",
    maxIterations: 2,
    createProjectIfMissing: true,
  });

  assert.equal(run.status, "stopped");
  assert.equal(run.id, clientRunId);
});

test("package installation requests require explicit user approval and history can be deleted", async () => {
  const projectId = `agent-appr-${Date.now().toString(36)}`;
  createdProjectIds.push(projectId);

  const run = await runAutonomousCodingAgent({
    projectId,
    instruction: "Please run npm install lodash and create a dark-mode todo app",
    maxIterations: 1,
    createProjectIfMissing: true,
  });

  assert.equal(run.status, "needs_approval");
  assert.equal(run.pendingApprovals.length, 1);
  assert.equal(run.pendingApprovals[0].tool, "install_note");
  assert.equal(run.pendingApprovals[0].status, "pending");

  const resolved = resolveCodingAgentApproval({
    runId: run.id,
    approvalId: run.pendingApprovals[0].id,
    decision: "reject",
  });
  assert.equal(resolved.ok, true);
  assert.equal(resolved.run.pendingApprovals[0].status, "rejected");
  assert.notEqual(resolved.run.status, "needs_approval");

  const delRes = deleteCodingAgentRun(run.id);
  assert.equal(delRes.deleted, true);
  assert.ok(!listCodingAgentRuns(40).some((r) => r.id === run.id));

  const cleared = clearCodingAgentRuns();
  assert.equal(cleared.ok, true);
  assert.equal(listCodingAgentRuns(40).length, 0);
});

test("rejects path traversal project IDs and empty instructions", async () => {
  await assert.rejects(() =>
    runAutonomousCodingAgent({
      projectId: "../outside-escape",
      instruction: "Build a calculator app",
    })
  );
  await assert.rejects(() =>
    runAutonomousCodingAgent({
      instruction: "   ",
    })
  );
});
