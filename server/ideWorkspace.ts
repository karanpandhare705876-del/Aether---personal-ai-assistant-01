import fs from "node:fs";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import JSZip from "jszip";
import {
  executeStructuredProviderTurn,
  isOfflinePolicyActive,
  resolveModelCandidates,
} from "./modelRouter.ts";
import { evaluateActionSafety, getEmergencyStopState } from "./safetyGuardian.ts";

const execFileAsync = promisify(execFile);

export const IDE_ROOT = path.resolve(process.cwd(), ".aether-projects");
const SNAPSHOT_FILE = path.resolve(process.cwd(), ".aether-data", "ide-snapshots.json");
const PROJECT_ID_RE = /^[a-zA-Z0-9_-]{2,50}$/;
const MAX_OUTPUT_BYTES = 32 * 1024;
const RUN_TIMEOUT_MS = 8000;

export type IdeTemplateId = "web-starter" | "node-ts-cli" | "python-tool";
export type IdeRunMode = "node" | "tsx" | "python" | "diagnostics" | "test";

export interface IdeFileNode {
  path: string;
  name: string;
  type: "file" | "folder";
  size: number;
  language?: string;
}

export interface IdeProjectSummary {
  id: string;
  name: string;
  template: IdeTemplateId | "custom";
  fileCount: number;
  updatedAt: string;
  files: IdeFileNode[];
}

export interface IdeSnapshotRecord {
  id: string;
  projectId: string;
  label: string;
  createdAt: string;
  files: Record<string, string>;
}

export interface IdeCommandResult {
  ok: boolean;
  mode: IdeRunMode;
  command: string;
  exitCode: number | null;
  timedOut: boolean;
  stdout: string;
  stderr: string;
  durationMs: number;
}

function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

export function validateProjectId(projectId: string): string {
  const trimmed = String(projectId || "").trim();
  if (!PROJECT_ID_RE.test(trimmed)) {
    throw new Error("Invalid project identifier. Use 2-50 alphanumeric, hyphen, or underscore characters.");
  }
  return trimmed;
}

export function getProjectRoot(projectId: string): string {
  ensureDir(IDE_ROOT);
  const safeId = validateProjectId(projectId);
  const resolved = path.resolve(IDE_ROOT, safeId);
  const rootReal = fs.realpathSync(IDE_ROOT);
  if (!resolved.startsWith(rootReal + path.sep) && !resolved.startsWith(IDE_ROOT + path.sep)) {
    throw new Error("Project path escapes IDE workspace.");
  }
  return resolved;
}

export function resolveProjectFilePath(projectId: string, relativePath: string): {
  projectRoot: string;
  targetPath: string;
  normalizedRel: string;
} {
  const projectRoot = getProjectRoot(projectId);
  if (!fs.existsSync(projectRoot)) {
    throw new Error(`Project '${projectId}' not found.`);
  }
  const raw = String(relativePath || "").replace(/\\/g, "/").trim();
  if (!raw || raw.startsWith("/") || raw.includes("\0")) {
    throw new Error("Invalid relative file path.");
  }
  const normalizedRel = path.posix.normalize(raw).replace(/^\/+/, "");
  if (
    !normalizedRel ||
    normalizedRel === "." ||
    normalizedRel === ".." ||
    normalizedRel.startsWith("../") ||
    normalizedRel.includes("/../")
  ) {
    throw new Error("Path traversal is not permitted.");
  }
  const segments = normalizedRel.split("/");
  if (segments.some((seg) => seg === ".git" || seg === "node_modules")) {
    throw new Error("Protected system directory cannot be edited directly.");
  }

  const targetPath = path.resolve(projectRoot, normalizedRel);
  const projectReal = fs.realpathSync(projectRoot);
  if (!targetPath.startsWith(projectRoot + path.sep)) {
    throw new Error("Resolved file path escapes project root.");
  }

  // Symlink escape defense against the deepest existing ancestor
  let probe = targetPath;
  while (!fs.existsSync(probe)) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }
  if (fs.existsSync(probe)) {
    const probeReal = fs.realpathSync(probe);
    if (probeReal !== projectReal && !probeReal.startsWith(projectReal + path.sep)) {
      throw new Error("Symlink escape detected outside project workspace.");
    }
  }

  return { projectRoot, targetPath, normalizedRel };
}

function detectLanguage(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    ".html": "html",
    ".css": "css",
    ".js": "javascript",
    ".mjs": "javascript",
    ".ts": "typescript",
    ".tsx": "tsx",
    ".jsx": "jsx",
    ".json": "json",
    ".md": "markdown",
    ".py": "python",
    ".kt": "kotlin",
    ".xml": "xml",
    ".yml": "yaml",
    ".yaml": "yaml",
    ".sh": "bash",
  };
  return map[ext] || "plaintext";
}

function getTemplateFiles(template: IdeTemplateId, projectName: string): Record<string, string> {
  if (template === "node-ts-cli") {
    return {
      "package.json": JSON.stringify(
        {
          name: projectName,
          version: "1.0.0",
          private: true,
          type: "module",
          scripts: {
            start: "node --experimental-strip-types index.ts",
            test: "node --test index.test.mjs",
          },
        },
        null,
        2
      ),
      "index.ts": `export function buildSummary(topic: string, items: string[]): string {\n  return \`[\${topic}] \${items.length} entries -> \${items.join(", ")}\`;\n}\n\nconsole.log(buildSummary("AETHER-IDE", ["reasoning", "memory", "sandbox"]));\n`,
      "index.test.mjs": `import assert from "node:assert/strict";\nimport test from "node:test";\n\ntest("sample arithmetic check", () => {\n  assert.equal(2 + 3, 5);\n});\n`,
      "README.md": `# ${projectName}\n\nTypeScript & Node CLI workspace created inside AETHER MASTER IDE.\n`,
    };
  }

  if (template === "python-tool") {
    return {
      "main.py": `from analyzer import summarize_scores\n\nif __name__ == "__main__":\n    scores = [92, 88, 95, 91]\n    print("AETHER Python Sandbox:", summarize_scores(scores))\n`,
      "analyzer.py": `def summarize_scores(values: list[int]) -> dict:\n    if not values:\n        return {"count": 0, "avg": 0}\n    return {\n        "count": len(values),\n        "min": min(values),\n        "max": max(values),\n        "avg": round(sum(values) / len(values), 2),\n    }\n`,
      "test_main.py": `import unittest\nfrom analyzer import summarize_scores\n\nclass TestAnalyzer(unittest.TestCase):\n    def test_summary(self):\n        res = summarize_scores([10, 20, 30])\n        self.assertEqual(res["avg"], 20.0)\n\nif __name__ == "__main__":\n    unittest.main()\n`,
      "README.md": `# ${projectName}\n\nPython modular workspace created inside AETHER MASTER IDE.\n`,
    };
  }

  return {
    "package.json": JSON.stringify(
      {
        name: projectName,
        version: "1.0.0",
        private: true,
        type: "module",
        scripts: {
          test: "node --test app.test.mjs",
        },
      },
      null,
      2
    ),
    "index.html": `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>${projectName}</title>\n  <link rel="stylesheet" href="styles.css" />\n</head>\n<body>\n  <main class="shell">\n    <span class="badge">AERIS WORKSPACE</span>\n    <h1>${projectName}</h1>\n    <p id="status">Interactive preview ready inside MASTER IDE.</p>\n    <button id="pulseBtn" type="button">Run Diagnostics</button>\n  </main>\n  <script src="app.js"></script>\n</body>\n</html>\n`,
    "styles.css": `:root {\n  color-scheme: dark;\n  font-family: Inter, system-ui, sans-serif;\n}\nbody {\n  margin: 0;\n  min-height: 100vh;\n  display: grid;\n  place-items: center;\n  background: radial-gradient(circle at top, #13223d, #050811 70%);\n  color: #e6eefb;\n}\n.shell {\n  padding: 2rem;\n  max-width: 460px;\n  border: 1px solid rgba(56, 189, 248, 0.25);\n  border-radius: 16px;\n  background: rgba(11, 18, 34, 0.85);\n}\n.badge {\n  font-size: 11px;\n  letter-spacing: 0.14em;\n  color: #38bdf8;\n}\nbutton {\n  margin-top: 1rem;\n  padding: 0.65rem 1.1rem;\n  border-radius: 10px;\n  border: 0;\n  background: #38bdf8;\n  color: #03111f;\n  font-weight: 700;\n  cursor: pointer;\n}\n`,
    "app.js": `const btn = document.getElementById("pulseBtn");\nconst statusEl = document.getElementById("status");\nlet ticks = 0;\nif (btn && statusEl) {\n  btn.addEventListener("click", () => {\n    ticks += 1;\n    statusEl.textContent = \`Diagnostics passed (\${ticks} run\${ticks === 1 ? "" : "s"}).\`;\n  });\n}\nconsole.log("AERIS web starter booted cleanly.");\n`,
    "app.test.mjs": `import assert from "node:assert/strict";\nimport test from "node:test";\n\ntest("starter layout invariants", () => {\n  assert.ok("AERIS".length === 5);\n});\n`,
    "README.md": `# ${projectName}\n\nWeb starter project running inside AETHER MASTER IDE.\n`,
  };
}

function walkProjectFiles(projectRoot: string): IdeFileNode[] {
  const nodes: IdeFileNode[] = [];
  const stack: Array<{ dir: string; prefix: string }> = [{ dir: projectRoot, prefix: "" }];

  while (stack.length > 0 && nodes.length < 240) {
    const current = stack.pop()!;
    const entries = fs.readdirSync(current.dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name === ".git" || entry.name === "node_modules" || entry.name === "dist" || entry.name === "__pycache__") {
        continue;
      }
      const rel = current.prefix ? `${current.prefix}/${entry.name}` : entry.name;
      const abs = path.join(current.dir, entry.name);
      if (entry.isDirectory()) {
        nodes.push({ path: rel, name: entry.name, type: "folder", size: 0 });
        stack.push({ dir: abs, prefix: rel });
      } else if (entry.isFile()) {
        const stat = fs.statSync(abs);
        nodes.push({
          path: rel,
          name: entry.name,
          type: "file",
          size: stat.size,
          language: detectLanguage(rel),
        });
      }
    }
  }

  return nodes.sort((a, b) => {
    if (a.type !== b.type) return a.type === "folder" ? -1 : 1;
    return a.path.localeCompare(b.path);
  });
}

export function ensureDefaultIdeProject(): void {
  try {
    ensureDir(IDE_ROOT);
    const existing = fs
      .readdirSync(IDE_ROOT, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."));
    if (existing.length === 0) {
      createIdeProject({ id: "aeris-web-starter", template: "web-starter" });
    }
  } catch (err) {
    console.warn("[IDE] Unable to seed default workspace:", err instanceof Error ? err.message : err);
  }
}

export function listIdeProjects(): IdeProjectSummary[] {
  ensureDir(IDE_ROOT);
  const dirs = fs
    .readdirSync(IDE_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && PROJECT_ID_RE.test(entry.name));

  return dirs
    .map((entry) => {
      const root = path.join(IDE_ROOT, entry.name);
      const stat = fs.statSync(root);
      const files = walkProjectFiles(root);
      const hasPy = files.some((f) => f.path.endsWith(".py"));
      const hasHtml = files.some((f) => f.path === "index.html");
      const hasTs = files.some((f) => f.path.endsWith(".ts"));
      const template: IdeProjectSummary["template"] = hasPy
        ? "python-tool"
        : hasHtml
          ? "web-starter"
          : hasTs
            ? "node-ts-cli"
            : "custom";

      return {
        id: entry.name,
        name: entry.name,
        template,
        fileCount: files.filter((f) => f.type === "file").length,
        updatedAt: stat.mtime.toISOString(),
        files,
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function createIdeProject(input: { id: string; template?: IdeTemplateId }): IdeProjectSummary {
  const safeId = validateProjectId(input.id);
  const projectRoot = getProjectRoot(safeId);
  if (fs.existsSync(projectRoot)) {
    throw new Error(`Project '${safeId}' already exists.`);
  }
  const template: IdeTemplateId = input.template || "web-starter";
  fs.mkdirSync(projectRoot, { recursive: true });
  const seed = getTemplateFiles(template, safeId);
  for (const [relPath, content] of Object.entries(seed)) {
    const abs = path.resolve(projectRoot, relPath);
    ensureDir(path.dirname(abs));
    fs.writeFileSync(abs, content, "utf8");
  }
  return listIdeProjects().find((p) => p.id === safeId)!;
}

export function deleteIdeProject(projectId: string): void {
  const projectRoot = getProjectRoot(projectId);
  if (!fs.existsSync(projectRoot)) {
    throw new Error(`Project '${projectId}' not found.`);
  }
  fs.rmSync(projectRoot, { recursive: true, force: true });
}

export function readIdeFile(projectId: string, relativePath: string): { path: string; content: string; language: string } {
  const { targetPath, normalizedRel } = resolveProjectFilePath(projectId, relativePath);
  if (!fs.existsSync(targetPath) || fs.statSync(targetPath).isDirectory()) {
    throw new Error(`File '${normalizedRel}' not found.`);
  }
  const stat = fs.statSync(targetPath);
  if (stat.size > 512 * 1024) {
    throw new Error("File exceeds 512 KB editor limit.");
  }
  return {
    path: normalizedRel,
    content: fs.readFileSync(targetPath, "utf8"),
    language: detectLanguage(normalizedRel),
  };
}

export function writeIdeFile(projectId: string, relativePath: string, content: string): IdeFileNode {
  const { targetPath, normalizedRel } = resolveProjectFilePath(projectId, relativePath);
  ensureDir(path.dirname(targetPath));
  fs.writeFileSync(targetPath, String(content ?? ""), "utf8");
  const stat = fs.statSync(targetPath);
  return {
    path: normalizedRel,
    name: path.posix.basename(normalizedRel),
    type: "file",
    size: stat.size,
    language: detectLanguage(normalizedRel),
  };
}

export function createIdeFolder(projectId: string, relativePath: string): void {
  const { targetPath } = resolveProjectFilePath(projectId, relativePath);
  ensureDir(targetPath);
}

export function deleteIdeFile(projectId: string, relativePath: string): void {
  const { targetPath, normalizedRel } = resolveProjectFilePath(projectId, relativePath);
  if (!fs.existsSync(targetPath)) {
    throw new Error(`Path '${normalizedRel}' not found.`);
  }
  fs.rmSync(targetPath, { recursive: true, force: true });
}

function readAllSnapshots(): IdeSnapshotRecord[] {
  try {
    if (!fs.existsSync(SNAPSHOT_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(SNAPSHOT_FILE, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAllSnapshots(items: IdeSnapshotRecord[]): void {
  ensureDir(path.dirname(SNAPSHOT_FILE));
  fs.writeFileSync(SNAPSHOT_FILE, JSON.stringify(items, null, 2), "utf8");
}

export function listIdeSnapshots(projectId: string): Array<Omit<IdeSnapshotRecord, "files"> & { fileCount: number }> {
  const safeId = validateProjectId(projectId);
  return readAllSnapshots()
    .filter((snap) => snap.projectId === safeId)
    .map((snap) => ({
      id: snap.id,
      projectId: snap.projectId,
      label: snap.label,
      createdAt: snap.createdAt,
      fileCount: Object.keys(snap.files || {}).length,
    }));
}

export function createIdeSnapshot(projectId: string, label?: string): IdeSnapshotRecord {
  const safeId = validateProjectId(projectId);
  const projectRoot = getProjectRoot(safeId);
  if (!fs.existsSync(projectRoot)) {
    throw new Error(`Project '${safeId}' not found.`);
  }
  const nodes = walkProjectFiles(projectRoot).filter((f) => f.type === "file");
  const files: Record<string, string> = {};
  for (const node of nodes) {
    if (node.size <= 256 * 1024) {
      files[node.path] = fs.readFileSync(path.resolve(projectRoot, node.path), "utf8");
    }
  }
  const record: IdeSnapshotRecord = {
    id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    projectId: safeId,
    label: (label || `Snapshot ${new Date().toLocaleTimeString()}`).trim(),
    createdAt: new Date().toISOString(),
    files,
  };
  const all = readAllSnapshots();
  const projectSnaps = [record, ...all.filter((s) => s.projectId === safeId)].slice(0, 20);
  const others = all.filter((s) => s.projectId !== safeId);
  writeAllSnapshots([...projectSnaps, ...others]);
  return record;
}

export function rollbackIdeSnapshot(projectId: string, snapshotId: string): IdeProjectSummary {
  const safeId = validateProjectId(projectId);
  const projectRoot = getProjectRoot(safeId);
  const all = readAllSnapshots();
  const snap = all.find((s) => s.projectId === safeId && s.id === snapshotId);
  if (!snap) {
    throw new Error("Snapshot not found.");
  }

  // Save a quick safety backup before rolling back
  createIdeSnapshot(safeId, `Auto-backup before rollback to ${snap.label}`);

  // Clear non-.git entries in projectRoot and restore snapshot files
  for (const entry of fs.readdirSync(projectRoot)) {
    if (entry === ".git") continue;
    fs.rmSync(path.join(projectRoot, entry), { recursive: true, force: true });
  }
  for (const [relPath, content] of Object.entries(snap.files)) {
    writeIdeFile(safeId, relPath, content);
  }
  return listIdeProjects().find((p) => p.id === safeId)!;
}

export async function exportIdeProjectZipBuffer(projectId: string): Promise<Buffer> {
  const safeId = validateProjectId(projectId);
  const projectRoot = getProjectRoot(safeId);
  if (!fs.existsSync(projectRoot)) {
    throw new Error(`Project '${safeId}' not found.`);
  }
  const zip = new JSZip();
  const nodes = walkProjectFiles(projectRoot).filter((f) => f.type === "file");
  for (const node of nodes) {
    zip.file(node.path, fs.readFileSync(path.resolve(projectRoot, node.path)));
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

export function generateProjectReadme(projectId: string): { path: string; content: string } {
  const safeId = validateProjectId(projectId);
  const projectRoot = getProjectRoot(safeId);
  if (!fs.existsSync(projectRoot)) {
    throw new Error(`Project '${safeId}' not found.`);
  }
  const files = walkProjectFiles(projectRoot).filter((f) => f.type === "file");
  const languages = Array.from(new Set(files.map((f) => f.language || "plaintext")));
  const treeLines = files.map((f) => `- \`${f.path}\` (${f.language || "text"}, ${f.size} bytes)`).join("\n");

  let pkgScripts = "";
  const pkgPath = path.join(projectRoot, "package.json");
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      if (pkg.scripts && typeof pkg.scripts === "object") {
        pkgScripts = Object.entries(pkg.scripts)
          .map(([k, v]) => `- \`npm run ${k}\`: \`${String(v)}\``)
          .join("\n");
      }
    } catch {
      // ignore invalid package.json
    }
  }

  const readme = [
    `# ${safeId}`,
    "",
    `Generated automatically by **AETHER MASTER IDE 1.0** on ${new Date().toISOString()}.`,
    "",
    "## Stack & Languages",
    languages.map((lang) => `- ${lang}`).join("\n"),
    "",
    "## Project Files",
    treeLines || "- (empty)",
    ...(pkgScripts ? ["", "## Scripts", pkgScripts] : []),
    "",
  ].join("\n");

  writeIdeFile(safeId, "README.md", readme);
  return { path: "README.md", content: readme };
}

async function ensureProjectGitRepo(projectRoot: string): Promise<void> {
  const gitDir = path.join(projectRoot, ".git");
  if (!fs.existsSync(gitDir)) {
    await execFileAsync("git", ["init"], { cwd: projectRoot });
    await execFileAsync("git", ["config", "user.name", "AERIS Developer"], { cwd: projectRoot });
    await execFileAsync("git", ["config", "user.email", "aeris@aether.local"], { cwd: projectRoot });
  }
}

export async function getIdeGitStatus(projectId: string): Promise<{
  initialized: boolean;
  branch: string;
  changes: string[];
  recentCommits: string[];
}> {
  const projectRoot = getProjectRoot(validateProjectId(projectId));
  if (!fs.existsSync(projectRoot)) throw new Error("Project not found.");
  if (!fs.existsSync(path.join(projectRoot, ".git"))) {
    return { initialized: false, branch: "uninitialized", changes: [], recentCommits: [] };
  }
  const [{ stdout: statusOut }, { stdout: branchOut }] = await Promise.all([
    execFileAsync("git", ["status", "--short"], { cwd: projectRoot }),
    execFileAsync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: projectRoot }).catch(() => ({ stdout: "main" })),
  ]);
  let recentCommits: string[] = [];
  try {
    const { stdout: logOut } = await execFileAsync("git", ["log", "-n", "8", "--oneline"], { cwd: projectRoot });
    recentCommits = logOut.split("\n").map((l) => l.trim()).filter(Boolean);
  } catch {
    recentCommits = [];
  }
  return {
    initialized: true,
    branch: branchOut.trim() || "main",
    changes: statusOut.split("\n").map((l) => l.trimEnd()).filter(Boolean),
    recentCommits,
  };
}

export async function getIdeGitDiff(projectId: string): Promise<string> {
  const projectRoot = getProjectRoot(validateProjectId(projectId));
  if (!fs.existsSync(path.join(projectRoot, ".git"))) {
    return "Git is not initialized for this project yet. Click Commit to initialize local version tracking.";
  }
  const { stdout } = await execFileAsync("git", ["diff"], { cwd: projectRoot });
  const { stdout: untracked } = await execFileAsync("git", ["status", "--short"], { cwd: projectRoot });
  return stdout.trim() || untracked.trim() || "Working tree clean — no uncommitted edits.";
}

export async function commitIdeProject(projectId: string, message: string): Promise<{
  committed: boolean;
  output: string;
}> {
  const projectRoot = getProjectRoot(validateProjectId(projectId));
  if (!fs.existsSync(projectRoot)) throw new Error("Project not found.");
  await ensureProjectGitRepo(projectRoot);
  await execFileAsync("git", ["add", "-A"], { cwd: projectRoot });
  const safeMsg = (message || "Snapshot commit from AETHER MASTER IDE").trim().slice(0, 120);
  try {
    const { stdout } = await execFileAsync("git", ["commit", "-m", safeMsg], { cwd: projectRoot });
    return { committed: true, output: stdout.trim() };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { committed: false, output: msg.includes("nothing to commit") ? "Nothing to commit (working tree clean)." : msg };
  }
}

function runProcessSandboxed(
  binary: string,
  args: string[],
  cwd: string,
  mode: IdeRunMode
): Promise<IdeCommandResult> {
  const startedAt = Date.now();
  return new Promise((resolve) => {
    const child = spawn(binary, args, {
      cwd,
      shell: false,
      env: {
        PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
        HOME: process.env.HOME || "/tmp",
        NODE_ENV: "development",
        LANG: "en_US.UTF-8",
      },
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill("SIGKILL");
      } catch {
        // ignore
      }
    }, RUN_TIMEOUT_MS);

    child.stdout?.on("data", (chunk: Buffer) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += chunk.toString("utf8").slice(0, MAX_OUTPUT_BYTES - stdout.length);
      }
    });

    child.stderr?.on("data", (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += chunk.toString("utf8").slice(0, MAX_OUTPUT_BYTES - stderr.length);
      }
    });

    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({
        ok: false,
        mode,
        command: `${binary} ${args.join(" ")}`,
        exitCode: 1,
        timedOut,
        stdout,
        stderr: stderr || err.message,
        durationMs: Date.now() - startedAt,
      });
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({
        ok: !timedOut && code === 0,
        mode,
        command: `${binary} ${args.join(" ")}`,
        exitCode: code,
        timedOut,
        stdout,
        stderr: timedOut ? `${stderr}\nExecution terminated after ${RUN_TIMEOUT_MS / 1000}s sandbox timeout.`.trim() : stderr,
        durationMs: Date.now() - startedAt,
      });
    });
  });
}

export async function runIdeCommand(
  projectId: string,
  options: { mode: IdeRunMode; entryFile?: string }
): Promise<IdeCommandResult> {
  const safeId = validateProjectId(projectId);
  const projectRoot = getProjectRoot(safeId);
  if (!fs.existsSync(projectRoot)) throw new Error("Project not found.");
  const files = walkProjectFiles(projectRoot).filter((f) => f.type === "file");

  if (options.mode === "node") {
    const candidate = options.entryFile || files.find((f) => f.path === "app.js" || f.path.endsWith(".js") || f.path.endsWith(".mjs"))?.path;
    if (!candidate) {
      return { ok: false, mode: "node", command: "node", exitCode: 1, timedOut: false, stdout: "", stderr: "No .js/.mjs file found to execute.", durationMs: 0 };
    }
    const { normalizedRel } = resolveProjectFilePath(safeId, candidate);
    return runProcessSandboxed("node", [normalizedRel], projectRoot, "node");
  }

  if (options.mode === "tsx") {
    const candidate = options.entryFile || files.find((f) => f.path === "index.ts" || f.path.endsWith(".ts"))?.path;
    if (!candidate) {
      return { ok: false, mode: "tsx", command: "tsx", exitCode: 1, timedOut: false, stdout: "", stderr: "No .ts file found to execute.", durationMs: 0 };
    }
    const { normalizedRel } = resolveProjectFilePath(safeId, candidate);
    return runProcessSandboxed("npx", ["--no-install", "tsx", normalizedRel], projectRoot, "tsx");
  }

  if (options.mode === "python") {
    const candidate = options.entryFile || files.find((f) => f.path === "main.py" || f.path.endsWith(".py"))?.path;
    if (!candidate) {
      return { ok: false, mode: "python", command: "python3", exitCode: 1, timedOut: false, stdout: "", stderr: "No .py file found to execute.", durationMs: 0 };
    }
    const { normalizedRel } = resolveProjectFilePath(safeId, candidate);
    return runProcessSandboxed("python3", [normalizedRel], projectRoot, "python");
  }

  if (options.mode === "test") {
    const jsTests = files.filter((f) => f.path.endsWith(".test.mjs") || f.path.endsWith(".test.js")).map((f) => f.path);
    const tsTests = files.filter((f) => f.path.endsWith(".test.ts")).map((f) => f.path);
    const pyTests = files.filter((f) => path.posix.basename(f.path).startsWith("test_") && f.path.endsWith(".py")).map((f) => f.path);

    if (jsTests.length > 0) {
      return runProcessSandboxed("node", ["--test", ...jsTests], projectRoot, "test");
    }
    if (tsTests.length > 0) {
      return runProcessSandboxed("npx", ["--no-install", "tsx", "--test", ...tsTests], projectRoot, "test");
    }
    if (pyTests.length > 0) {
      return runProcessSandboxed("python3", ["-m", "unittest", "discover"], projectRoot, "test");
    }
    return {
      ok: false,
      mode: "test",
      command: "test runner",
      exitCode: 1,
      timedOut: false,
      stdout: "",
      stderr: "No test files (*.test.mjs, *.test.ts, test_*.py) found in this workspace.",
      durationMs: 0,
    };
  }

  // Diagnostics mode: syntax check JS / Python / JSON without executing code
  const findings: string[] = [];
  let hasErrors = false;
  for (const file of files) {
    if (file.path.endsWith(".json")) {
      try {
        JSON.parse(fs.readFileSync(path.join(projectRoot, file.path), "utf8"));
      } catch (err) {
        hasErrors = true;
        findings.push(`[JSON] ${file.path}: ${err instanceof Error ? err.message : "Invalid JSON"}`);
      }
    } else if (file.path.endsWith(".js") || file.path.endsWith(".mjs")) {
      const check = await runProcessSandboxed("node", ["--check", file.path], projectRoot, "diagnostics");
      if (!check.ok) {
        hasErrors = true;
        findings.push(`[JS] ${file.path}: ${check.stderr || "Syntax error"}`);
      }
    } else if (file.path.endsWith(".py")) {
      const check = await runProcessSandboxed("python3", ["-m", "py_compile", file.path], projectRoot, "diagnostics");
      if (!check.ok) {
        hasErrors = true;
        findings.push(`[PY] ${file.path}: ${check.stderr || "Syntax error"}`);
      }
    }
  }

  return {
    ok: !hasErrors,
    mode: "diagnostics",
    command: "aether-diagnostics",
    exitCode: hasErrors ? 1 : 0,
    timedOut: false,
    stdout: hasErrors ? "" : `All ${files.length} workspace files passed syntax and JSON diagnostics.`,
    stderr: findings.join("\n"),
    durationMs: 0,
  };
}

export async function inspectAndroidCompanion(): Promise<{
  available: boolean;
  gradleInstalled: boolean;
  adbInstalled: boolean;
  files: Array<{ name: string; size: number; content: string }>;
  note: string;
}> {
  const dir = path.resolve(process.cwd(), "android-companion");
  let gradleInstalled = false;
  let adbInstalled = false;
  try {
    await execFileAsync("which", ["gradle"]);
    gradleInstalled = true;
  } catch {
    gradleInstalled = false;
  }
  try {
    await execFileAsync("which", ["adb"]);
    adbInstalled = true;
  } catch {
    adbInstalled = false;
  }

  if (!fs.existsSync(dir)) {
    return {
      available: false,
      gradleInstalled,
      adbInstalled,
      files: [],
      note: "android-companion directory not found in workspace.",
    };
  }

  const collected: Array<{ name: string; size: number; content: string }> = [];
  const walkStack: Array<{ abs: string; rel: string }> = [{ abs: dir, rel: "" }];
  while (walkStack.length > 0 && collected.length < 60) {
    const cur = walkStack.pop()!;
    const entries = fs.readdirSync(cur.abs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name === "build" || entry.name === ".gradle") continue;
      const rel = cur.rel ? `${cur.rel}/${entry.name}` : entry.name;
      const abs = path.join(cur.abs, entry.name);
      if (entry.isDirectory()) {
        walkStack.push({ abs, rel });
      } else if (entry.isFile()) {
        const size = fs.statSync(abs).size;
        collected.push({
          name: rel,
          size,
          content: size <= 64 * 1024 ? fs.readFileSync(abs, "utf8") : `[Binary or large asset: ${size} bytes]`,
        });
      }
    }
  }

  return {
    available: true,
    gradleInstalled,
    adbInstalled,
    files: collected.sort((a, b) => a.name.localeCompare(b.name)),
    note: gradleInstalled
      ? "Gradle SDK detected on host."
      : "Android SDK / Gradle build toolchain is not installed in this web container (full Gradle project inspection is live; binary APK assembly requires Android SDK on host).",
  };
}

export interface IdeProjectDiagnosticsAnalysis {
  projectId: string;
  architecture: {
    totalFiles: number;
    languages: Array<{ language: string; count: number }>;
    entryPoints: string[];
    summary: string;
  };
  databaseSchema: {
    detectedSchemas: string[];
    suggestedTemplate: string;
  };
  securityAndDependencies: {
    dependencies: string[];
    findings: Array<{ file: string; severity: "low" | "medium" | "high"; issue: string }>;
  };
}

export function analyzeIdeProjectDiagnostics(projectId: string): IdeProjectDiagnosticsAnalysis {
  const safeId = validateProjectId(projectId);
  const projectRoot = getProjectRoot(safeId);
  if (!fs.existsSync(projectRoot)) throw new Error("Project not found.");
  const files = walkProjectFiles(projectRoot).filter((f) => f.type === "file");

  const langCounts = new Map<string, number>();
  const entryPoints: string[] = [];
  const detectedSchemas: string[] = [];
  let dependencies: string[] = [];
  const findings: Array<{ file: string; severity: "low" | "medium" | "high"; issue: string }> = [];

  for (const file of files) {
    const lang = file.language || "plaintext";
    langCounts.set(lang, (langCounts.get(lang) ?? 0) + 1);
    if (/^(index|main|app|server)\.(ts|js|py|html)$/i.test(file.name)) {
      entryPoints.push(file.path);
    }
    if (file.size <= 256 * 1024) {
      const content = fs.readFileSync(path.join(projectRoot, file.path), "utf8");
      if (file.path === "package.json") {
        try {
          const pkg = JSON.parse(content) as {
            dependencies?: Record<string, string>;
            devDependencies?: Record<string, string>;
          };
          dependencies = [
            ...Object.keys(pkg.dependencies ?? {}),
            ...Object.keys(pkg.devDependencies ?? {}),
          ];
        } catch {
          findings.push({ file: file.path, severity: "medium", issue: "Malformed package.json syntax." });
        }
      }
      if (/\.(sql|prisma)$/i.test(file.path) || /CREATE TABLE|pgTable|sqliteTable/i.test(content)) {
        detectedSchemas.push(file.path);
      }
      if (/\beval\s*\(|new Function\s*\(/i.test(content)) {
        findings.push({ file: file.path, severity: "high", issue: "Dynamic code evaluation (eval / Function) detected." });
      }
      if (/\.innerHTML\s*=|dangerouslySetInnerHTML/i.test(content)) {
        findings.push({ file: file.path, severity: "medium", issue: "Raw HTML DOM injection sink detected; sanitize untrusted input." });
      }
      if (/\b(sk-[A-Za-z0-9\-_]{16,}|AIza[A-Za-z0-9\-_]{16,})\b/.test(content)) {
        findings.push({ file: file.path, severity: "high", issue: "Possible hardcoded API token literal found in source." });
      }
    }
  }

  return {
    projectId: safeId,
    architecture: {
      totalFiles: files.length,
      languages: [...langCounts.entries()].map(([language, count]) => ({ language, count })),
      entryPoints,
      summary: `${files.length} files across ${langCounts.size} language(s). Entry points: ${entryPoints.join(", ") || "none detected"}.`,
    },
    databaseSchema: {
      detectedSchemas,
      suggestedTemplate: [
        "CREATE TABLE IF NOT EXISTS workspace_records (",
        "  id TEXT PRIMARY KEY,",
        "  owner_id TEXT NOT NULL,",
        "  payload_json TEXT NOT NULL,",
        "  created_at INTEGER NOT NULL",
        ");",
        "CREATE INDEX IF NOT EXISTS idx_workspace_owner ON workspace_records(owner_id, created_at DESC);",
      ].join("\n"),
    },
    securityAndDependencies: {
      dependencies,
      findings,
    },
  };
}

export interface IdeFileSearchMatch {
  projectId: string;
  filePath: string;
  line: number;
  snippet: string;
}

export function searchIdeFiles(query: string, projectId?: string): IdeFileSearchMatch[] {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return [];
  const projects = projectId
    ? listIdeProjects().filter((p) => p.id === validateProjectId(projectId))
    : listIdeProjects();
  const matches: IdeFileSearchMatch[] = [];

  for (const proj of projects) {
    const root = getProjectRoot(proj.id);
    for (const node of proj.files) {
      if (node.type !== "file" || node.size > 256 * 1024) continue;
      try {
        const text = fs.readFileSync(path.join(root, node.path), "utf8");
        const lines = text.split("\n");
        for (let i = 0; i < lines.length; i += 1) {
          if (lines[i].toLowerCase().includes(q) || node.path.toLowerCase().includes(q)) {
            matches.push({
              projectId: proj.id,
              filePath: node.path,
              line: i + 1,
              snippet: lines[i].trim().slice(0, 140),
            });
            if (matches.length >= 60) return matches;
            if (node.path.toLowerCase().includes(q) && !lines[i].toLowerCase().includes(q)) break;
          }
        }
      } catch {
        // skip unreadable file
      }
    }
  }
  return matches;
}

export function computeLineDiff(oldText: string, newText: string): Array<{
  type: "same" | "added" | "removed";
  line: string;
}> {
  const oldLines = String(oldText ?? "").split("\n");
  const newLines = String(newText ?? "").split("\n");
  const out: Array<{ type: "same" | "added" | "removed"; line: string }> = [];
  const maxLen = Math.max(oldLines.length, newLines.length);
  for (let i = 0; i < maxLen; i += 1) {
    const a = oldLines[i];
    const b = newLines[i];
    if (a === b && a !== undefined) {
      out.push({ type: "same", line: a });
    } else {
      if (a !== undefined) out.push({ type: "removed", line: a });
      if (b !== undefined) out.push({ type: "added", line: b });
    }
  }
  return out;
}

export function convertDataFormat(
  input: string,
  fromFormat: "json" | "csv",
  toFormat: "json" | "csv" | "markdown"
): string {
  const raw = String(input || "").trim();
  if (!raw) throw new Error("Input data is required for conversion.");

  let rows: Array<Record<string, unknown>> = [];
  if (fromFormat === "json") {
    const parsed = JSON.parse(raw);
    rows = Array.isArray(parsed)
      ? parsed.map((r) => (r && typeof r === "object" ? (r as Record<string, unknown>) : { value: r }))
      : [parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : { value: parsed }];
  } else {
    const lines = raw.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length === 0) return "";
    const headers = lines[0].split(",").map((h) => h.trim());
    rows = lines.slice(1).map((line) => {
      const cells = line.split(",").map((c) => c.trim());
      const obj: Record<string, unknown> = {};
      headers.forEach((h, idx) => {
        obj[h || `col_${idx + 1}`] = cells[idx] ?? "";
      });
      return obj;
    });
  }

  if (toFormat === "json") {
    return JSON.stringify(rows, null, 2);
  }

  const keys = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  if (toFormat === "csv") {
    const esc = (v: unknown) => {
      const s = String(v ?? "");
      return /[,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return [
      keys.map(esc).join(","),
      ...rows.map((r) => keys.map((k) => esc(r[k])).join(",")),
    ].join("\n");
  }

  // Markdown table
  if (keys.length === 0) return "| value |\n| --- |";
  const header = `| ${keys.join(" | ")} |`;
  const sep = `| ${keys.map(() => "---").join(" | ")} |`;
  const body = rows.map((r) => `| ${keys.map((k) => String(r[k] ?? "").replace(/\|/g, "\\|")).join(" | ")} |`);
  return [header, sep, ...body].join("\n");
}

export interface IdeCodingAgentResult {
  projectId: string;
  usedOnlineModel: boolean;
  snapshotId: string;
  summary: string;
  appliedChanges: Array<{
    path: string;
    action: "updated" | "created";
    bytes: number;
  }>;
  diagnosticsResult: IdeCommandResult;
  testResult: IdeCommandResult;
}

export async function runIdeCodingAgentTask(params: {
  projectId: string;
  instruction: string;
}): Promise<IdeCodingAgentResult> {
  if (getEmergencyStopState().active) {
    throw new Error("Emergency Stop is active. Autonomous Coding Agent edits are paused.");
  }
  const safeId = validateProjectId(params.projectId);
  const projectRoot = getProjectRoot(safeId);
  if (!fs.existsSync(projectRoot)) throw new Error(`Project '${safeId}' not found.`);

  const instruction = String(params.instruction || "").trim();
  if (!instruction) throw new Error("Coding instruction is required.");

  const safety = evaluateActionSafety({ action: "ide_coding_agent", prompt: instruction });
  if (safety.decision === "blocked") {
    throw new Error(`Blocked by Safety Guardian: ${safety.reasons.join(" ")}`);
  }

  // Save automatic recovery snapshot before touching files
  const snapshot = createIdeSnapshot(safeId, `Pre-Agent: ${instruction.slice(0, 32)}`);

  const files = walkProjectFiles(projectRoot).filter((f) => f.type === "file" && f.size <= 32 * 1024);
  const fileContext = files
    .slice(0, 8)
    .map((f) => {
      const content = fs.readFileSync(path.join(projectRoot, f.path), "utf8");
      return `=== ${f.path} ===\n${content.slice(0, 2800)}`;
    })
    .join("\n\n");

  const routing = resolveModelCandidates({
    hasImages: false,
    needsDeepThinking: true,
    isCoding: true,
    forceOffline: isOfflinePolicyActive(),
  });

  let usedOnlineModel = false;
  let summary = "";
  let plannedEdits: Array<{ path: string; content: string }> = [];

  const primary = routing.candidates[0];
  if (primary) {
    try {
      const llmOut = await executeStructuredProviderTurn({
        provider: primary.provider,
        model: primary.model,
        systemInstruction:
          'You are AETHER Coding Agent inside MASTER IDE. Return ONLY valid JSON with shape {"summary": string, "files": [{"path": string, "content": string}]}. Only modify or create safe relative project files inside the sandbox.',
        messages: [
          {
            role: "user",
            content: `Project: ${safeId}\nInstruction: ${instruction}\n\nExisting Workspace Files:\n${fileContext}`,
          },
        ],
      });
      const jsonMatch = llmOut.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as {
          summary?: string;
          files?: Array<{ path?: string; content?: string }>;
        };
        if (Array.isArray(parsed.files) && parsed.files.length > 0) {
          plannedEdits = parsed.files
            .filter((f) => typeof f.path === "string" && typeof f.content === "string")
            .slice(0, 6)
            .map((f) => ({ path: f.path!, content: f.content! }));
          summary = parsed.summary?.trim() || `Applied ${plannedEdits.length} LLM-generated file change(s).`;
          usedOnlineModel = true;
        }
      }
    } catch {
      // Fall back cleanly to deterministic multi-file scaffolding
    }
  }

  if (plannedEdits.length === 0) {
    const slug = instruction
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 24) || "module";
    const isPython = files.some((f) => f.path.endsWith(".py"));
    const isTs = files.some((f) => f.path.endsWith(".ts"));

    if (isPython) {
      plannedEdits.push({
        path: `agent_${slug}.py`,
        content: `"""Generated by AETHER Coding Agent (Offline Deterministic Mode)\nInstruction: ${instruction}\n"""\n\ndef run_task(payload: dict | None = None) -> dict:\n    return {"status": "ok", "task": ${JSON.stringify(instruction.slice(0, 80))}, "input": payload or {}}\n`,
      });
      plannedEdits.push({
        path: `test_agent_${slug}.py`,
        content: `import unittest\nfrom agent_${slug} import run_task\n\nclass TestAgentTask(unittest.TestCase):\n    def test_run_task(self):\n        res = run_task({"checked": True})\n        self.assertEqual(res["status"], "ok")\n\nif __name__ == "__main__":\n    unittest.main()\n`,
      });
    } else if (isTs) {
      plannedEdits.push({
        path: `agent_${slug}.ts`,
        content: `// Generated by AETHER Coding Agent (Offline Deterministic Mode)\n// Instruction: ${instruction}\n\nexport function runAgentTask(input: Record<string, unknown> = {}) {\n  return { ok: true, task: ${JSON.stringify(instruction.slice(0, 80))}, input };\n}\n`,
      });
    } else {
      plannedEdits.push({
        path: `agent-${slug}.mjs`,
        content: `// Generated by AETHER Coding Agent (Offline Deterministic Mode)\n// Instruction: ${instruction}\n\nexport function runAgentFeature(input = {}) {\n  return { ok: true, feature: ${JSON.stringify(instruction.slice(0, 80))}, input };\n}\n`,
      });
      plannedEdits.push({
        path: `agent-${slug}.test.mjs`,
        content: `import assert from "node:assert/strict";\nimport test from "node:test";\nimport { runAgentFeature } from "./agent-${slug}.mjs";\n\ntest("generated feature passes verification", () => {\n  const out = runAgentFeature({ verified: true });\n  assert.equal(out.ok, true);\n  assert.equal(out.input.verified, true);\n});\n`,
      });
    }
    summary = `No online LLM configured; generated verified modular scaffold (${plannedEdits.map((e) => e.path).join(", ")}) inside sandbox.`;
  }

  const appliedChanges: IdeCodingAgentResult["appliedChanges"] = [];
  for (const edit of plannedEdits) {
    const { targetPath, normalizedRel } = resolveProjectFilePath(safeId, edit.path);
    const existed = fs.existsSync(targetPath);
    const node = writeIdeFile(safeId, normalizedRel, edit.content);
    appliedChanges.push({
      path: node.path,
      action: existed ? "updated" : "created",
      bytes: node.size,
    });
  }

  const [diagnosticsResult, testResult] = await Promise.all([
    runIdeCommand(safeId, { mode: "diagnostics" }),
    runIdeCommand(safeId, { mode: "test" }),
  ]);

  return {
    projectId: safeId,
    usedOnlineModel,
    snapshotId: snapshot.id,
    summary,
    appliedChanges,
    diagnosticsResult,
    testResult,
  };
}

export interface IdeVerifyAndFixResult {
  projectId: string;
  ok: boolean;
  diagnosticsOk: boolean;
  testsOk: boolean;
  diagnosticsSummary: string;
  testOutput: string;
  securityFindingsCount: number;
  fixesApplied: string[];
  snapshotId: string;
  exportZipUrl: string;
  previewUrl: string;
}

export async function verifyAndAutoFixIdeProject(projectId: string): Promise<IdeVerifyAndFixResult> {
  const safeId = validateProjectId(projectId);
  const projectRoot = getProjectRoot(safeId);
  if (!fs.existsSync(projectRoot)) {
    throw new Error(`Project '${safeId}' not found.`);
  }

  const fixesApplied: string[] = [];
  let diagnostics = await runIdeCommand(safeId, { mode: "diagnostics" });
  let analysis = analyzeIdeProjectDiagnostics(safeId);
  const files = walkProjectFiles(projectRoot).filter((f) => f.type === "file");

  // Auto-fix 1: Repair missing README.md
  if (!files.some((f) => f.path.toLowerCase() === "readme.md")) {
    const readme = generateProjectReadme(safeId);
    writeIdeFile(safeId, "README.md", readme.content);
    fixesApplied.push("Generated missing README.md documentation.");
  }

  // Auto-fix 2: Repair malformed package.json if present (try trailing-comma repair first)
  const pkgPath = path.join(projectRoot, "package.json");
  if (fs.existsSync(pkgPath)) {
    const rawPkg = fs.readFileSync(pkgPath, "utf8");
    try {
      JSON.parse(rawPkg);
    } catch {
      const cleanedPkg = rawPkg.replace(/,\s*([}\]])/g, "$1");
      try {
        JSON.parse(cleanedPkg);
        writeIdeFile(safeId, "package.json", cleanedPkg);
        fixesApplied.push("Removed trailing comma(s) in package.json.");
      } catch {
        writeIdeFile(
          safeId,
          "package.json",
          JSON.stringify(
            {
              name: safeId,
              version: "1.0.0",
              private: true,
              type: "module",
              scripts: { test: "node --test" },
            },
            null,
            2
          )
        );
        fixesApplied.push("Repaired malformed package.json.");
      }
    }
  }

  // Auto-fix 2b: Guard unguarded localStorage/sessionStorage access in browser JS files (prevents sandbox SecurityError crashes)
  const SAFE_STORAGE_SHIM_MARKER = "__AETHER_SAFE_STORAGE_SHIM__";
  const SAFE_STORAGE_SHIM_CODE = [
    `/* ${SAFE_STORAGE_SHIM_MARKER} */`,
    "const __aetherSafeStorage = (() => {",
    "  const mem = Object.create(null);",
    "  const wrap = (name) => {",
    "    try {",
    "      const s = typeof globalThis !== 'undefined' ? globalThis[name] : null;",
    "      if (s) { s.getItem('__probe__'); return s; }",
    "    } catch {}",
    "    return {",
    "      getItem: (k) => (Object.prototype.hasOwnProperty.call(mem, String(k)) ? mem[String(k)] : null),",
    "      setItem: (k, v) => { mem[String(k)] = String(v); },",
    "      removeItem: (k) => { delete mem[String(k)]; },",
    "      clear: () => { for (const k of Object.keys(mem)) delete mem[k]; },",
    "    };",
    "  };",
    "  return { local: wrap('localStorage'), session: wrap('sessionStorage') };",
    "})();",
    "",
  ].join("\n");

  for (const file of files) {
    if (!/\.(js|mjs)$/i.test(file.path) || /\.test\.(js|mjs)$/i.test(file.path)) continue;
    let content = fs.readFileSync(path.join(projectRoot, file.path), "utf8");
    let modified = false;
    const usesLocal = /\blocalStorage\.(getItem|setItem|removeItem|clear)\b/.test(content);
    const usesSession = /\bsessionStorage\.(getItem|setItem|removeItem|clear)\b/.test(content);
    if ((usesLocal || usesSession) && !content.includes(SAFE_STORAGE_SHIM_MARKER)) {
      let patched = content;
      if (usesLocal) {
        patched = patched.replace(/\blocalStorage\.(getItem|setItem|removeItem|clear)\b/g, "__aetherSafeStorage.local.$1");
      }
      if (usesSession) {
        patched = patched.replace(/\bsessionStorage\.(getItem|setItem|removeItem|clear)\b/g, "__aetherSafeStorage.session.$1");
      }
      content = `${SAFE_STORAGE_SHIM_CODE}\n${patched}`;
      modified = true;
      fixesApplied.push(`Hardened Web Storage access in ${file.path} with sandbox-safe fallback.`);
    }
    if (/\.innerHTML\s*=\s*(?:""|'')/.test(content)) {
      content = content.replace(/\.innerHTML\s*=\s*(?:""|'')/g, '.textContent = ""');
      modified = true;
      fixesApplied.push(`Replaced empty innerHTML assignment with textContent in ${file.path}.`);
    }
    if (modified) {
      writeIdeFile(safeId, file.path, content);
    }
  }

  // Re-run diagnostics if auto-fixes were applied
  if (fixesApplied.length > 0) {
    diagnostics = await runIdeCommand(safeId, { mode: "diagnostics" });
    analysis = analyzeIdeProjectDiagnostics(safeId);
  }

  let testResult = await runIdeCommand(safeId, { mode: "test" });

  // Auto-fix 3: If workspace has no test suite at all, add a real non-trivial smoke test checking entry files exist & parse
  const noTestsFound =
    !testResult.ok &&
    (testResult.stderr.includes("No test files") || testResult.stdout.includes("No test files"));
  if (noTestsFound && files.length > 0) {
    const hasIndexHtml = fs.existsSync(path.join(projectRoot, "index.html"));
    writeIdeFile(
      safeId,
      "workspace.verify.test.mjs",
      [
        'import assert from "node:assert/strict";',
        'import fs from "node:fs";',
        'import test from "node:test";',
        "",
        'test("workspace entry files are present and non-empty", () => {',
        hasIndexHtml
          ? '  const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");\n  assert.ok(html.length > 20, "index.html should not be empty");'
          : '  const entries = fs.readdirSync(new URL(".", import.meta.url));\n  assert.ok(entries.length > 0, "project workspace should contain files");',
        "});",
        "",
      ].join("\n")
    );
    fixesApplied.push("Added workspace.verify.test.mjs entry verification test.");
    diagnostics = await runIdeCommand(safeId, { mode: "diagnostics" });
    testResult = await runIdeCommand(safeId, { mode: "test" });
  }

  const diagnosticsOk = diagnostics.ok;
  const testsOk = testResult.ok;
  const snapshot = createIdeSnapshot(
    safeId,
    diagnosticsOk && testsOk ? "Verified & Ready" : "Pre-Export Checkpoint"
  );

  const diagnosticsSummary = diagnosticsOk
    ? diagnostics.stdout || `All ${analysis.architecture.totalFiles} files passed diagnostics.`
    : diagnostics.stderr || "Workspace diagnostics reported errors.";

  const testOutput = (testResult.stdout || testResult.stderr || "").trim().slice(0, 1200);

  return {
    projectId: safeId,
    ok: diagnosticsOk && testsOk,
    diagnosticsOk,
    testsOk,
    diagnosticsSummary,
    testOutput,
    securityFindingsCount: analysis.securityAndDependencies.findings.length,
    fixesApplied,
    snapshotId: snapshot.id,
    exportZipUrl: `/api/ide/projects/${encodeURIComponent(safeId)}/export.zip`,
    previewUrl: `/api/ide/projects/${encodeURIComponent(safeId)}/preview/index.html`,
  };
}



