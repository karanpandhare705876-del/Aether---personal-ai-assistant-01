import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  createIdeProject,
  createIdeSnapshot,
  deleteIdeProject,
  exportIdeProjectZipBuffer,
  generateProjectReadme,
  IDE_ROOT,
  readIdeFile,
  resolveProjectFilePath,
  rollbackIdeSnapshot,
  runIdeCommand,
  writeIdeFile,
} from "./ideWorkspace.ts";

test("MASTER IDE workspace creates, runs, snapshots, rolls back, exports ZIP, generates README, and blocks path/symlink escape", async () => {
  const projectId = `test-ide-${Date.now()}`;
  const projectDir = path.join(IDE_ROOT, projectId);
  const outsideDir = path.resolve(process.cwd(), `.tmp-escape-${Date.now()}`);

  try {
    const created = createIdeProject({ id: projectId, template: "web-starter" });
    assert.equal(created.id, projectId);
    assert.ok(created.files.some((f) => f.path === "index.html"));

    // Path traversal blocked
    assert.throws(() => resolveProjectFilePath(projectId, "../package.json"), /Path traversal|Invalid/);
    assert.throws(() => resolveProjectFilePath(projectId, "/etc/passwd"), /Invalid relative file path/);
    assert.throws(() => resolveProjectFilePath(projectId, ".git/config"), /Protected system directory/);

    // Symlink escape guard blocked
    fs.mkdirSync(outsideDir, { recursive: true });
    fs.writeFileSync(path.join(outsideDir, "secret.txt"), "nope", "utf8");
    fs.symlinkSync(outsideDir, path.join(projectDir, "escape-link"));
    assert.throws(() => resolveProjectFilePath(projectId, "escape-link/secret.txt"), /Symlink escape/);
    fs.rmSync(path.join(projectDir, "escape-link"), { force: true });

    // Write file, snapshot, edit again, rollback
    writeIdeFile(projectId, "src/hello.mjs", 'console.log("hello ide");\n');
    const snap = createIdeSnapshot(projectId, "v1");
    writeIdeFile(projectId, "src/hello.mjs", 'console.log("modified");\n');
    assert.ok(readIdeFile(projectId, "src/hello.mjs").content.includes("modified"));

    rollbackIdeSnapshot(projectId, snap.id);
    assert.ok(readIdeFile(projectId, "src/hello.mjs").content.includes("hello ide"));

    // Run sandboxed Node script & automated test suite
    const nodeRun = await runIdeCommand(projectId, { mode: "node", entryFile: "src/hello.mjs" });
    assert.equal(nodeRun.ok, true);
    assert.ok(nodeRun.stdout.includes("hello ide"));

    const diagRun = await runIdeCommand(projectId, { mode: "diagnostics" });
    assert.equal(diagRun.ok, true);

    const testRun = await runIdeCommand(projectId, { mode: "test" });
    assert.equal(testRun.ok, true);

    // README generation & ZIP export
    const readme = generateProjectReadme(projectId);
    assert.ok(readme.content.includes(`# ${projectId}`));
    const zipBuffer = await exportIdeProjectZipBuffer(projectId);
    assert.ok(zipBuffer.length > 100);
    assert.equal(zipBuffer.subarray(0, 2).toString("utf8"), "PK");
  } finally {
    try {
      deleteIdeProject(projectId);
    } catch {
      // already cleaned
    }
    fs.rmSync(outsideDir, { recursive: true, force: true });
  }
});
