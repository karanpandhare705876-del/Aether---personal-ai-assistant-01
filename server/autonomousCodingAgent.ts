import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  analyzeIdeProjectDiagnostics,
  createIdeProject,
  createIdeSnapshot,
  deleteIdeFile,
  getProjectRoot,
  listIdeProjects,
  readIdeFile,
  resolveProjectFilePath,
  runIdeCommand,
  searchIdeFiles,
  validateProjectId,
  verifyAndAutoFixIdeProject,
  writeIdeFile,
  type IdeCommandResult,
  type IdeRunMode,
} from "./ideWorkspace.ts";
import {
  executeStructuredProviderTurn,
  isOfflinePolicyActive,
  resolveModelCandidates,
} from "./modelRouter.ts";
import { evaluateActionSafety, getEmergencyStopState } from "./safetyGuardian.ts";

export type AgentToolName =
  | "list_files"
  | "read_file"
  | "search_code"
  | "write_file"
  | "edit_file"
  | "delete_file"
  | "run_command"
  | "preview_status";

export type AgentStepPhase = "plan" | "inspect" | "edit" | "verify" | "fix" | "approval" | "done";

export interface AgentStepRecord {
  id: string;
  phase: AgentStepPhase;
  round: number;
  tool?: AgentToolName;
  title: string;
  detail: string;
  ok: boolean;
  durationMs?: number;
  ts: number;
}

export interface AgentFileChange {
  path: string;
  action: "created" | "updated" | "deleted";
  bytes: number;
}

export interface AgentPendingApproval {
  id: string;
  runId: string;
  projectId: string;
  tool: "delete_file" | "install_note";
  targetPath?: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  createdAt: number;
  resolvedAt?: number;
}

export type AgentRunMode = "build" | "upgrade" | "fix" | "test";

export interface AgentRunRecord {
  id: string;
  projectId: string;
  instruction: string;
  runMode: AgentRunMode;
  status: "completed" | "needs_approval" | "failed" | "stopped";
  usedOnlineModel: boolean;
  modelLabel: string;
  snapshotId: string;
  roundsUsed: number;
  maxIterations: number;
  summary: string;
  plan: string[];
  steps: AgentStepRecord[];
  appliedChanges: AgentFileChange[];
  pendingApprovals: AgentPendingApproval[];
  diagnosticsResult: IdeCommandResult | null;
  testResult: IdeCommandResult | null;
  qualityScore: number;
  qualityNotes: string[];
  previewUrl: string;
  exportZipUrl: string;
  runtimeErrorsCaptured: string[];
  createdAt: number;
  durationMs: number;
}

const DATA_DIR = process.env.AETHER_DATA_DIR?.trim()
  ? path.resolve(process.env.AETHER_DATA_DIR.trim())
  : path.resolve(process.cwd(), ".aether-data");
const RUNS_FILE = path.join(DATA_DIR, "coding-agent-runs.json");
const MAX_RUNS = 40;

const ALLOWED_MODES: readonly IdeRunMode[] = ["diagnostics", "test", "node", "tsx", "python"];

interface AgentPlannedToolCall {
  tool: AgentToolName;
  path?: string;
  content?: string;
  search?: string;
  replace?: string;
  query?: string;
  mode?: IdeRunMode;
  reason?: string;
}

interface AgentModelTurn {
  summary?: string;
  plan?: string[];
  toolCalls?: AgentPlannedToolCall[];
}

function loadRuns(): AgentRunRecord[] {
  try {
    if (!fs.existsSync(RUNS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(RUNS_FILE, "utf8"));
    return Array.isArray(parsed) ? (parsed as AgentRunRecord[]) : [];
  } catch {
    return [];
  }
}

function saveRuns(runs: AgentRunRecord[]): void {
  try {
    fs.mkdirSync(path.dirname(RUNS_FILE), { recursive: true });
    fs.writeFileSync(RUNS_FILE, JSON.stringify(runs.slice(0, MAX_RUNS), null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // non-fatal
  }
}

let cachedRuns: AgentRunRecord[] = loadRuns();
const cancelledRunIds = new Set<string>();
const activeRunIds = new Set<string>();

function normalizeRunMode(raw?: string): AgentRunMode {
  if (raw === "upgrade" || raw === "fix" || raw === "test") return raw;
  return "build";
}

function sanitizeClientRunId(raw?: string): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (/^[a-zA-Z0-9_-]{6,48}$/.test(trimmed)) return trimmed;
  return null;
}

export function cancelCodingAgentRun(runId?: string): { ok: boolean; cancelled: string[] } {
  const cancelled: string[] = [];
  if (runId && typeof runId === "string" && runId.trim()) {
    const id = runId.trim();
    cancelledRunIds.add(id);
    cancelled.push(id);
  } else {
    for (const id of activeRunIds) {
      cancelledRunIds.add(id);
      cancelled.push(id);
    }
  }
  return { ok: true, cancelled };
}

export function deleteCodingAgentRun(runId: string): { ok: boolean; deleted: boolean } {
  const before = cachedRuns.length;
  cachedRuns = cachedRuns.filter((r) => r.id !== runId);
  if (cachedRuns.length !== before) {
    saveRuns(cachedRuns);
    return { ok: true, deleted: true };
  }
  return { ok: true, deleted: false };
}

export function clearCodingAgentRuns(): { ok: boolean; clearedCount: number } {
  const count = cachedRuns.length;
  cachedRuns = [];
  saveRuns(cachedRuns);
  return { ok: true, clearedCount: count };
}

function makeStep(
  phase: AgentStepPhase,
  round: number,
  title: string,
  detail: string,
  ok = true,
  tool?: AgentToolName,
  durationMs?: number
): AgentStepRecord {
  return {
    id: `step-${crypto.randomBytes(3).toString("hex")}`,
    phase,
    round,
    tool,
    title,
    detail: detail.slice(0, 1500),
    ok,
    durationMs,
    ts: Date.now(),
  };
}

function slugifyId(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 28);
  return cleaned.length >= 2 ? cleaned : `agent-app-${Date.now().toString(36).slice(-4)}`;
}

function buildGameScaffold(instruction: string): Array<{ path: string; content: string }> {
  const title = instruction.slice(0, 48).replace(/[<>]/g, "");
  return [
    {
      path: "index.html",
      content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no" />
  <title>${title || "AETHER Star Defender"}</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="game-shell">
    <header class="hud">
      <div>Score: <strong id="score">0</strong></div>
      <div>Best: <strong id="best">0</strong></div>
      <div>Lives: <strong id="lives">3</strong></div>
    </header>
    <div class="canvas-wrap">
      <canvas id="game" width="420" height="540" aria-label="Arcade game canvas"></canvas>
      <div id="overlay" class="overlay">
        <h1>Star Defender</h1>
        <p id="overlayMsg">Tap Start or press Space. Move with arrows or touch.</p>
        <button id="startBtn" type="button">Start Game</button>
      </div>
    </div>
    <div class="touch-controls">
      <button id="leftBtn" type="button" aria-label="Move left">◀</button>
      <button id="fireBtn" type="button" class="fire" aria-label="Fire">FIRE</button>
      <button id="rightBtn" type="button" aria-label="Move right">▶</button>
    </div>
  </main>
  <script src="app.js"></script>
</body>
</html>
`,
    },
    {
      path: "styles.css",
      content: `:root { color-scheme: dark; font-family: Inter, system-ui, sans-serif; }
* { box-sizing: border-box; }
body {
  margin: 0; min-height: 100vh; display: grid; place-items: center;
  background: radial-gradient(circle at top, #0d1d38, #03060d 72%); color: #eef4ff; padding: 12px;
}
.game-shell { width: min(440px, 100%); display: flex; flex-direction: column; gap: 10px; }
.hud {
  display: flex; justify-content: space-between; padding: 10px 14px; font-size: 13px;
  border: 1px solid rgba(56,189,248,0.28); border-radius: 12px; background: rgba(7,13,26,0.9);
}
.canvas-wrap { position: relative; border-radius: 16px; overflow: hidden; border: 1px solid rgba(56,189,248,0.35); background: #02050c; }
canvas { display: block; width: 100%; height: auto; touch-action: none; }
.overlay {
  position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 10px; padding: 20px; text-align: center; background: rgba(2,6,15,0.78); backdrop-filter: blur(4px);
}
.overlay.hidden { display: none; }
.overlay h1 { margin: 0; font-size: 24px; letter-spacing: 0.04em; color: #7dd3fc; }
.overlay p { margin: 0; font-size: 13px; color: #cbd5e1; max-width: 280px; }
button {
  border: 0; border-radius: 10px; padding: 10px 18px; font-weight: 700; cursor: pointer;
  background: #38bdf8; color: #03111f;
}
.touch-controls { display: grid; grid-template-columns: 1fr 1.4fr 1fr; gap: 8px; }
.touch-controls button { background: #101a2e; color: #e2e8f0; border: 1px solid rgba(148,163,184,0.28); padding: 12px; }
.touch-controls button.fire { background: #0284c7; color: #fff; border-color: #38bdf8; }
`,
    },
    {
      path: "app.js",
      content: `const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const livesEl = document.getElementById("lives");
const overlay = document.getElementById("overlay");
const overlayMsg = document.getElementById("overlayMsg");
const startBtn = document.getElementById("startBtn");
const leftBtn = document.getElementById("leftBtn");
const rightBtn = document.getElementById("rightBtn");
const fireBtn = document.getElementById("fireBtn");

function safeGet(key) { try { return localStorage.getItem(key); } catch { return null; } }
function safeSet(key, val) { try { localStorage.setItem(key, val); } catch {} }

let running = false;
let score = 0;
let best = Number(safeGet("aether_game_best") || 0);
let lives = 3;
let player = { x: 210, y: 492, w: 34, h: 24 };
let keys = { left: false, right: false };
let bullets = [];
let enemies = [];
let stars = Array.from({ length: 42 }, () => ({ x: Math.random() * 420, y: Math.random() * 540, s: 1 + Math.random() * 2 }));
let spawnTimer = 0;
let fireCooldown = 0;
bestEl.textContent = String(best);

function resetGame() {
  score = 0; lives = 3; player.x = 210; bullets = []; enemies = []; spawnTimer = 0;
  scoreEl.textContent = "0"; livesEl.textContent = "3";
  running = true; overlay.classList.add("hidden");
}
function fire() {
  if (!running || fireCooldown > 0) return;
  bullets.push({ x: player.x, y: player.y - 16 });
  fireCooldown = 10;
}
function step() {
  ctx.fillStyle = "#030712"; ctx.fillRect(0, 0, 420, 540);
  ctx.fillStyle = "rgba(186,230,253,0.65)";
  for (const st of stars) { st.y += running ? 1.5 : 0.4; if (st.y > 540) st.y = 0; ctx.fillRect(st.x, st.y, st.s, st.s); }
  if (running) {
    if (keys.left) player.x -= 5.2;
    if (keys.right) player.x += 5.2;
    player.x = Math.max(22, Math.min(398, player.x));
    if (fireCooldown > 0) fireCooldown -= 1;
    spawnTimer += 1;
    if (spawnTimer >= Math.max(22, 54 - Math.floor(score / 10))) {
      spawnTimer = 0;
      enemies.push({ x: 24 + Math.random() * 372, y: -18, r: 14, v: 2.2 + Math.min(3.2, score * 0.04) });
    }
    bullets = bullets.filter((b) => { b.y -= 8; return b.y > -12; });
    const nextEnemies = [];
    for (const en of enemies) {
      en.y += en.v;
      let hit = false;
      bullets = bullets.filter((b) => {
        if (!hit && Math.hypot(b.x - en.x, b.y - en.y) < en.r + 6) { hit = true; score += 1; scoreEl.textContent = String(score); return false; }
        return true;
      });
      if (hit) continue;
      if (en.y > 548 || Math.hypot(player.x - en.x, player.y - en.y) < en.r + 16) {
        lives -= 1; livesEl.textContent = String(Math.max(0, lives));
        if (lives <= 0) {
          running = false;
          if (score > best) { best = score; safeSet("aether_game_best", String(best)); bestEl.textContent = String(best); }
          overlayMsg.textContent = "Game over! Final score: " + score;
          startBtn.textContent = "Play Again";
          overlay.classList.remove("hidden");
        }
        continue;
      }
      nextEnemies.push(en);
    }
    enemies = nextEnemies;
  }
  ctx.fillStyle = "#38bdf8";
  ctx.beginPath(); ctx.moveTo(player.x, player.y - 16); ctx.lineTo(player.x - 16, player.y + 12); ctx.lineTo(player.x + 16, player.y + 12); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#fde047";
  for (const b of bullets) ctx.fillRect(b.x - 2, b.y - 8, 4, 12);
  ctx.fillStyle = "#fb7185";
  for (const en of enemies) { ctx.beginPath(); ctx.arc(en.x, en.y, en.r, 0, Math.PI * 2); ctx.fill(); }
  requestAnimationFrame(step);
}
window.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft" || e.key === "a") keys.left = true;
  if (e.key === "ArrowRight" || e.key === "d") keys.right = true;
  if (e.key === " ") { e.preventDefault(); if (!running) resetGame(); else fire(); }
});
window.addEventListener("keyup", (e) => {
  if (e.key === "ArrowLeft" || e.key === "a") keys.left = false;
  if (e.key === "ArrowRight" || e.key === "d") keys.right = false;
});
startBtn.addEventListener("click", resetGame);
fireBtn.addEventListener("click", fire);
const bindHold = (el, key) => {
  el.addEventListener("pointerdown", () => { keys[key] = true; });
  el.addEventListener("pointerup", () => { keys[key] = false; });
  el.addEventListener("pointerleave", () => { keys[key] = false; });
};
bindHold(leftBtn, "left");
bindHold(rightBtn, "right");
console.log("AETHER Star Defender game booted cleanly.");
requestAnimationFrame(step);
`,
    },
    {
      path: "app.test.mjs",
      content: `import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("game scaffold includes canvas, controls, and loop", () => {
  const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const js = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.ok(html.includes("<canvas"), "Expected canvas element");
  assert.ok(js.includes("requestAnimationFrame"), "Expected animation loop");
  assert.ok(js.includes("localStorage"), "Expected high score persistence");
});
`,
    },
  ];
}

function buildTodoScaffold(): Array<{ path: string; content: string }> {
  return [
    {
      path: "index.html",
      content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AETHER Task Manager</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="card">
    <h1>Tasks</h1>
    <form id="taskForm" class="row">
      <input id="taskInput" type="text" placeholder="Add a new task..." autocomplete="off" />
      <button type="submit">Add</button>
    </form>
    <ul id="taskList" class="list"></ul>
    <p id="emptyMsg" class="empty">No tasks yet. Add one above.</p>
  </main>
  <script src="app.js"></script>
</body>
</html>
`,
    },
    {
      path: "styles.css",
      content: `:root { color-scheme: dark; font-family: Inter, system-ui, sans-serif; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #04070f; color: #f1f5f9; padding: 16px; }
.card { width: min(440px, 100%); background: #0b1120; border: 1px solid rgba(56,189,248,0.28); border-radius: 16px; padding: 20px; }
h1 { margin: 0 0 14px; font-size: 20px; color: #7dd3fc; }
.row { display: flex; gap: 8px; }
input { flex: 1; background: #020617; color: #fff; border: 1px solid #334155; border-radius: 10px; padding: 10px 12px; }
button { background: #0284c7; color: #fff; border: 0; border-radius: 10px; padding: 10px 16px; font-weight: 600; cursor: pointer; }
.list { list-style: none; padding: 0; margin: 14px 0 0; display: flex; flex-direction: column; gap: 8px; }
.item { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; background: #060b16; border: 1px solid #1e293b; border-radius: 10px; }
.item.done span { text-decoration: line-through; color: #64748b; }
.item button { background: #334155; padding: 4px 10px; font-size: 12px; }
.empty { margin: 14px 0 0; font-size: 13px; color: #64748b; }
`,
    },
    {
      path: "app.js",
      content: `const KEY = "aether_tasks_v1";
const form = document.getElementById("taskForm");
const input = document.getElementById("taskInput");
const list = document.getElementById("taskList");
const emptyMsg = document.getElementById("emptyMsg");

function safeGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function safeSet(k, v) { try { localStorage.setItem(k, v); } catch {} }

let items = [];
try { items = JSON.parse(safeGet(KEY) || "[]"); } catch { items = []; }

function save() { safeSet(KEY, JSON.stringify(items)); }
function render() {
  list.textContent = "";
  emptyMsg.style.display = items.length ? "none" : "block";
  items.forEach((it, idx) => {
    const li = document.createElement("li");
    li.className = "item" + (it.done ? " done" : "");
    const label = document.createElement("span");
    label.textContent = it.text;
    label.style.cursor = "pointer";
    label.onclick = () => { items[idx].done = !items[idx].done; save(); render(); };
    const del = document.createElement("button");
    del.type = "button"; del.textContent = "Delete";
    del.onclick = () => { items.splice(idx, 1); save(); render(); };
    li.append(label, del);
    list.appendChild(li);
  });
}
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  items.unshift({ text, done: false });
  input.value = "";
  save(); render();
});
render();
console.log("Task manager app ready.");
`,
    },
    {
      path: "app.test.mjs",
      content: `import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("task manager app structure is valid", () => {
  const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const js = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.ok(html.includes("taskForm") && html.includes("taskList"));
  assert.ok(js.includes("localStorage") && js.includes("textContent"));
});
`,
    },
  ];
}

function buildCalculatorScaffold(): Array<{ path: string; content: string }> {
  return [
    {
      path: "index.html",
      content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AETHER Calculator</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="calc">
    <div id="display" class="display">0</div>
    <div class="grid" id="keys">
      <button data-v="C" class="fn">C</button><button data-v="(" class="fn">(</button><button data-v=")" class="fn">)</button><button data-v="/" class="op">÷</button>
      <button data-v="7">7</button><button data-v="8">8</button><button data-v="9">9</button><button data-v="*" class="op">×</button>
      <button data-v="4">4</button><button data-v="5">5</button><button data-v="6">6</button><button data-v="-" class="op">−</button>
      <button data-v="1">1</button><button data-v="2">2</button><button data-v="3">3</button><button data-v="+" class="op">+</button>
      <button data-v="0" class="wide">0</button><button data-v=".">.</button><button data-v="=" class="eq">=</button>
    </div>
  </main>
  <script src="app.js"></script>
</body>
</html>
`,
    },
    {
      path: "styles.css",
      content: `:root { color-scheme: dark; font-family: Inter, system-ui, sans-serif; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #04070f; color: #fff; padding: 16px; }
.calc { width: min(320px, 100%); background: #0b1120; border: 1px solid rgba(56,189,248,0.28); border-radius: 20px; padding: 16px; }
.display { min-height: 58px; display: flex; align-items: center; justify-content: flex-end; font-size: 30px; font-variant-numeric: tabular-nums; background: #020617; border-radius: 12px; padding: 10px 14px; margin-bottom: 12px; overflow: hidden; }
.grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
button { border: 0; border-radius: 12px; padding: 16px 0; font-size: 18px; font-weight: 600; background: #1e293b; color: #fff; cursor: pointer; }
button.fn { background: #334155; }
button.op { background: #0369a1; }
button.eq { background: #38bdf8; color: #03111f; }
button.wide { grid-column: span 2; }
`,
    },
    {
      path: "app.js",
      content: `const display = document.getElementById("display");
let expr = "";
function safeEval(input) {
  const tokens = input.match(/\\d*\\.\\d+|\\d+|[()+\\-*/]/g);
  if (!tokens || tokens.join("") !== input.replace(/\\s+/g, "")) return "Error";
  let pos = 0;
  function parseExpr() {
    let val = parseTerm();
    while (tokens[pos] === "+" || tokens[pos] === "-") {
      const op = tokens[pos++];
      const rhs = parseTerm();
      val = op === "+" ? val + rhs : val - rhs;
    }
    return val;
  }
  function parseTerm() {
    let val = parseFactor();
    while (tokens[pos] === "*" || tokens[pos] === "/") {
      const op = tokens[pos++];
      const rhs = parseFactor();
      if (op === "/" && rhs === 0) throw new Error("Division by zero");
      val = op === "*" ? val * rhs : val / rhs;
    }
    return val;
  }
  function parseFactor() {
    if (tokens[pos] === "+") { pos++; return parseFactor(); }
    if (tokens[pos] === "-") { pos++; return -parseFactor(); }
    if (tokens[pos] === "(") {
      pos++;
      const val = parseExpr();
      if (tokens[pos++] !== ")") throw new Error("Unmatched parenthesis");
      return val;
    }
    const num = Number(tokens[pos++]);
    if (!Number.isFinite(num)) throw new Error("Invalid number");
    return num;
  }
  try {
    const out = parseExpr();
    if (pos !== tokens.length || !Number.isFinite(out)) return "Error";
    return String(Number(out.toFixed(10)));
  } catch { return "Error"; }
}
document.getElementById("keys").addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  const v = btn.dataset.v;
  if (v === "C") { expr = ""; display.textContent = "0"; return; }
  if (v === "=") { expr = safeEval(expr); display.textContent = expr === "Error" ? "Error" : expr; if (expr === "Error") expr = ""; return; }
  expr += v;
  display.textContent = expr;
});
console.log("Calculator ready.");
`,
    },
    {
      path: "app.test.mjs",
      content: `import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("calculator app uses safe recursive parser without eval", () => {
  const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const js = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.ok(html.includes("display") && html.includes("keys"));
  const forbidden = ["ev" + "al(", "new Fun" + "ction"];
  assert.ok(js.includes("parseExpr") && forbidden.every((tok) => !js.includes(tok)));
});
`,
    },
  ];
}

function buildSnakeScaffold(): Array<{ path: string; content: string }> {
  return [
    {
      path: "index.html",
      content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no" />
  <title>AETHER Neon Snake</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="shell">
    <header class="hud">
      <span>Score: <strong id="score">0</strong></span>
      <span>Best: <strong id="best">0</strong></span>
      <button id="pauseBtn" type="button" class="mini">Pause</button>
    </header>
    <div class="board-wrap">
      <canvas id="board" width="360" height="360" aria-label="Snake game board"></canvas>
      <div id="overlay" class="overlay">
        <h1>Neon Snake</h1>
        <p id="msg">Use Arrow keys or the touch pad below.</p>
        <button id="startBtn" type="button">Play Snake</button>
      </div>
    </div>
    <div class="pad">
      <div></div><button data-dir="up" type="button">▲</button><div></div>
      <button data-dir="left" type="button">◀</button><button data-dir="down" type="button">▼</button><button data-dir="right" type="button">▶</button>
    </div>
  </main>
  <script src="app.js"></script>
</body>
</html>
`,
    },
    {
      path: "styles.css",
      content: `:root { color-scheme: dark; font-family: Inter, system-ui, sans-serif; }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #030712; color: #f1f5f9; padding: 12px; }
.shell { width: min(390px, 100%); display: flex; flex-direction: column; gap: 10px; }
.hud { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; border-radius: 12px; border: 1px solid rgba(34,211,238,0.3); background: #091122; font-size: 13px; }
.board-wrap { position: relative; border-radius: 14px; overflow: hidden; border: 1px solid rgba(34,211,238,0.38); background: #020617; }
canvas { display: block; width: 100%; height: auto; touch-action: none; }
.overlay { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; background: rgba(2,6,23,0.82); text-align: center; padding: 16px; }
.overlay.hidden { display: none; }
h1 { margin: 0; color: #22d3ee; font-size: 24px; }
button { border: 0; border-radius: 10px; padding: 10px 18px; font-weight: 700; cursor: pointer; background: #22d3ee; color: #04101a; }
button.mini { padding: 4px 10px; font-size: 11px; background: #1e293b; color: #e2e8f0; }
.pad { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; max-width: 240px; margin: 0 auto; width: 100%; }
.pad button { background: #0f172a; color: #e2e8f0; border: 1px solid #1e293b; padding: 12px; font-size: 16px; }
`,
    },
    {
      path: "app.js",
      content: `const canvas = document.getElementById("board");
const ctx = canvas.getContext("2d");
const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const overlay = document.getElementById("overlay");
const msgEl = document.getElementById("msg");
const startBtn = document.getElementById("startBtn");
const pauseBtn = document.getElementById("pauseBtn");
const GRID = 18;
const CELL = canvas.width / GRID;

function safeGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function safeSet(k, v) { try { localStorage.setItem(k, v); } catch {} }

let snake = [], dir = { x: 1, y: 0 }, nextDir = { x: 1, y: 0 }, food = { x: 9, y: 9 };
let score = 0, best = Number(safeGet("aether_snake_best") || 0);
let running = false, paused = false, timer = null;
bestEl.textContent = String(best);

function spawnFood() {
  do {
    food = { x: Math.floor(Math.random() * GRID), y: Math.floor(Math.random() * GRID) };
  } while (snake.some((s) => s.x === food.x && s.y === food.y));
}

function draw() {
  ctx.fillStyle = "#020617"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "rgba(30,41,59,0.45)";
  for (let i = 1; i < GRID; i++) {
    ctx.beginPath(); ctx.moveTo(i * CELL, 0); ctx.lineTo(i * CELL, canvas.height); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * CELL); ctx.lineTo(canvas.width, i * CELL); ctx.stroke();
  }
  ctx.fillStyle = "#fb7185";
  ctx.beginPath(); ctx.arc(food.x * CELL + CELL / 2, food.y * CELL + CELL / 2, CELL * 0.36, 0, Math.PI * 2); ctx.fill();
  snake.forEach((seg, idx) => {
    ctx.fillStyle = idx === 0 ? "#22d3ee" : "#0ea5e9";
    ctx.fillRect(seg.x * CELL + 2, seg.y * CELL + 2, CELL - 4, CELL - 4);
  });
}

function tick() {
  if (!running || paused) return;
  dir = nextDir;
  const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
  if (head.x < 0 || head.y < 0 || head.x >= GRID || head.y >= GRID || snake.some((s) => s.x === head.x && s.y === head.y)) {
    running = false; clearInterval(timer);
    if (score > best) { best = score; safeSet("aether_snake_best", String(best)); bestEl.textContent = String(best); }
    msgEl.textContent = "Game Over! Score: " + score;
    startBtn.textContent = "Play Again";
    overlay.classList.remove("hidden");
    return;
  }
  snake.unshift(head);
  if (head.x === food.x && head.y === food.y) {
    score += 1; scoreEl.textContent = String(score); spawnFood();
    if (score % 4 === 0) { clearInterval(timer); timer = setInterval(tick, Math.max(70, 150 - score * 4)); }
  } else {
    snake.pop();
  }
  draw();
}

function startGame() {
  snake = [{ x: 8, y: 9 }, { x: 7, y: 9 }, { x: 6, y: 9 }];
  dir = { x: 1, y: 0 }; nextDir = { x: 1, y: 0 }; score = 0; paused = false; running = true;
  scoreEl.textContent = "0"; pauseBtn.textContent = "Pause";
  overlay.classList.add("hidden"); spawnFood(); draw();
  clearInterval(timer); timer = setInterval(tick, 145);
}

function setDir(name) {
  if (name === "up" && dir.y === 0) nextDir = { x: 0, y: -1 };
  if (name === "down" && dir.y === 0) nextDir = { x: 0, y: 1 };
  if (name === "left" && dir.x === 0) nextDir = { x: -1, y: 0 };
  if (name === "right" && dir.x === 0) nextDir = { x: 1, y: 0 };
}

window.addEventListener("keydown", (e) => {
  if (e.key === "ArrowUp" || e.key === "w") setDir("up");
  if (e.key === "ArrowDown" || e.key === "s") setDir("down");
  if (e.key === "ArrowLeft" || e.key === "a") setDir("left");
  if (e.key === "ArrowRight" || e.key === "d") setDir("right");
});
document.querySelector(".pad").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-dir]");
  if (b) setDir(b.dataset.dir);
});
startBtn.addEventListener("click", startGame);
pauseBtn.addEventListener("click", () => {
  if (!running) return;
  paused = !paused; pauseBtn.textContent = paused ? "Resume" : "Pause";
});
draw();
console.log("Neon Snake ready.");
`,
    },
    {
      path: "app.test.mjs",
      content: `import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("snake scaffold includes board, touch pad, and best score storage", () => {
  const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const js = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.ok(html.includes("<canvas") && html.includes("data-dir="));
  assert.ok(js.includes("aether_snake_best") && js.includes("spawnFood"));
});
`,
    },
  ];
}

function buildTicTacToeScaffold(): Array<{ path: string; content: string }> {
  return [
    {
      path: "index.html",
      content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AETHER Tic-Tac-Toe AI</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="card">
    <h1>Tic-Tac-Toe AI</h1>
    <div class="bar">
      <span id="status">Your turn (X)</span>
      <button id="modeBtn" type="button" class="mini">Mode: vs AI</button>
    </div>
    <div id="grid" class="grid"></div>
    <div class="bar">
      <span>X: <strong id="sx">0</strong> · O: <strong id="so">0</strong> · Draw: <strong id="sd">0</strong></span>
      <button id="resetBtn" type="button">New Round</button>
    </div>
  </main>
  <script src="app.js"></script>
</body>
</html>
`,
    },
    {
      path: "styles.css",
      content: `:root { color-scheme: dark; font-family: Inter, system-ui, sans-serif; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #030712; color: #f8fafc; padding: 16px; }
.card { width: min(360px, 100%); background: #0b1120; border: 1px solid rgba(56,189,248,0.3); border-radius: 18px; padding: 18px; display: flex; flex-direction: column; gap: 14px; }
h1 { margin: 0; text-align: center; color: #38bdf8; font-size: 20px; }
.bar { display: flex; align-items: center; justify-content: space-between; font-size: 13px; color: #cbd5e1; gap: 8px; }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.cell { aspect-ratio: 1; font-size: 38px; font-weight: 800; border-radius: 14px; border: 1px solid #1e293b; background: #020617; color: #38bdf8; cursor: pointer; }
.cell.o { color: #fb7185; }
button { border: 0; border-radius: 10px; padding: 8px 14px; font-weight: 600; background: #0284c7; color: #fff; cursor: pointer; }
button.mini { background: #1e293b; font-size: 11px; }
`,
    },
    {
      path: "app.js",
      content: `const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const gridEl = document.getElementById("grid");
const statusEl = document.getElementById("status");
const modeBtn = document.getElementById("modeBtn");
const resetBtn = document.getElementById("resetBtn");
const sxEl = document.getElementById("sx"), soEl = document.getElementById("so"), sdEl = document.getElementById("sd");
let board = Array(9).fill(""), turn = "X", vsAi = true, over = false, score = { X: 0, O: 0, D: 0 };

function winner(b) {
  for (const [a, c, d] of LINES) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
  return b.every(Boolean) ? "D" : null;
}

function minimax(b, isMax) {
  const w = winner(b);
  if (w === "O") return 1;
  if (w === "X") return -1;
  if (w === "D") return 0;
  let best = isMax ? -Infinity : Infinity;
  for (let i = 0; i < 9; i++) {
    if (b[i]) continue;
    b[i] = isMax ? "O" : "X";
    const sc = minimax(b, !isMax);
    b[i] = "";
    best = isMax ? Math.max(best, sc) : Math.min(best, sc);
  }
  return best;
}

function bestMove() {
  let best = -Infinity, move = -1;
  for (let i = 0; i < 9; i++) {
    if (board[i]) continue;
    board[i] = "O";
    const sc = minimax(board, false);
    board[i] = "";
    if (sc > best) { best = sc; move = i; }
  }
  return move;
}

function render() {
  gridEl.textContent = "";
  board.forEach((v, i) => {
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "cell" + (v === "O" ? " o" : "");
    btn.textContent = v;
    btn.onclick = () => play(i);
    gridEl.appendChild(btn);
  });
  sxEl.textContent = String(score.X); soEl.textContent = String(score.O); sdEl.textContent = String(score.D);
}

function finish(w) {
  over = true; score[w] += 1;
  statusEl.textContent = w === "D" ? "Draw!" : w + " wins!";
  render();
}

function play(i) {
  if (over || board[i]) return;
  board[i] = turn;
  let w = winner(board);
  if (w) return finish(w);
  turn = turn === "X" ? "O" : "X";
  if (vsAi && turn === "O") {
    const ai = bestMove();
    if (ai >= 0) board[ai] = "O";
    w = winner(board);
    if (w) return finish(w);
    turn = "X";
  }
  statusEl.textContent = vsAi ? "Your turn (X)" : "Turn: " + turn;
  render();
}

function reset() { board = Array(9).fill(""); turn = "X"; over = false; statusEl.textContent = vsAi ? "Your turn (X)" : "Turn: X"; render(); }
modeBtn.onclick = () => { vsAi = !vsAi; modeBtn.textContent = vsAi ? "Mode: vs AI" : "Mode: 2 Players"; reset(); };
resetBtn.onclick = reset;
render();
console.log("Tic-Tac-Toe AI ready.");
`,
    },
    {
      path: "app.test.mjs",
      content: `import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("tic-tac-toe scaffold includes minimax AI and win detection", () => {
  const js = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.ok(js.includes("minimax") && js.includes("LINES") && js.includes("bestMove"));
});
`,
    },
  ];
}

function buildPomodoroScaffold(): Array<{ path: string; content: string }> {
  return [
    {
      path: "index.html",
      content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AETHER Focus Timer</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="card">
    <h1>Focus Timer</h1>
    <div class="modes">
      <button data-min="25" class="active" type="button">Focus 25m</button>
      <button data-min="5" type="button">Break 5m</button>
      <button data-min="15" type="button">Long 15m</button>
    </div>
    <div id="clock" class="clock">25:00</div>
    <div class="actions">
      <button id="toggleBtn" type="button" class="primary">Start</button>
      <button id="resetBtn" type="button">Reset</button>
    </div>
    <p class="meta">Completed sessions: <strong id="sessions">0</strong></p>
  </main>
  <script src="app.js"></script>
</body>
</html>
`,
    },
    {
      path: "styles.css",
      content: `:root { color-scheme: dark; font-family: Inter, system-ui, sans-serif; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #030712; color: #f8fafc; padding: 16px; }
.card { width: min(380px, 100%); background: #0b1120; border: 1px solid rgba(34,211,238,0.3); border-radius: 22px; padding: 24px; text-align: center; display: flex; flex-direction: column; gap: 18px; }
h1 { margin: 0; font-size: 20px; color: #67e8f9; }
.modes, .actions { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
.clock { font-size: 62px; font-weight: 800; font-variant-numeric: tabular-nums; letter-spacing: 0.04em; color: #fff; }
button { border: 1px solid #1e293b; border-radius: 12px; padding: 9px 14px; background: #0f172a; color: #cbd5e1; font-weight: 600; cursor: pointer; }
button.active { border-color: #22d3ee; color: #67e8f9; background: #082f49; }
button.primary { background: #22d3ee; color: #04101a; border: 0; padding: 10px 24px; }
.meta { margin: 0; font-size: 13px; color: #94a3b8; }
`,
    },
    {
      path: "app.js",
      content: `const clockEl = document.getElementById("clock");
const toggleBtn = document.getElementById("toggleBtn");
const resetBtn = document.getElementById("resetBtn");
const sessionsEl = document.getElementById("sessions");
function safeGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function safeSet(k, v) { try { localStorage.setItem(k, v); } catch {} }

let modeSeconds = 25 * 60, left = modeSeconds, running = false, timer = null;
let sessions = Number(safeGet("aether_pomodoro_sessions") || 0);
sessionsEl.textContent = String(sessions);

function format(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return m + ":" + s;
}
function render() { clockEl.textContent = format(left); }
function stop() { running = false; clearInterval(timer); toggleBtn.textContent = "Start"; }

toggleBtn.onclick = () => {
  if (running) return stop();
  running = true; toggleBtn.textContent = "Pause";
  timer = setInterval(() => {
    left -= 1;
    if (left <= 0) {
      left = 0; render(); stop();
      sessions += 1; safeSet("aether_pomodoro_sessions", String(sessions));
      sessionsEl.textContent = String(sessions);
      return;
    }
    render();
  }, 1000);
};
resetBtn.onclick = () => { stop(); left = modeSeconds; render(); };
document.querySelector(".modes").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-min]");
  if (!b) return;
  document.querySelectorAll(".modes button").forEach((x) => x.classList.remove("active"));
  b.classList.add("active");
  modeSeconds = Number(b.dataset.min) * 60; left = modeSeconds; stop(); render();
});
render();
console.log("Focus Timer ready.");
`,
    },
    {
      path: "app.test.mjs",
      content: `import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("focus timer includes format helper and session tracking", () => {
  const js = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.ok(js.includes("function format") && js.includes("aether_pomodoro_sessions"));
});
`,
    },
  ];
}

function buildBudgetScaffold(): Array<{ path: string; content: string }> {
  return [
    {
      path: "index.html",
      content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AETHER Budget Tracker</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="wrap">
    <h1>Budget Tracker</h1>
    <section class="cards">
      <div class="stat"><span>Balance</span><strong id="balance">0</strong></div>
      <div class="stat good"><span>Income</span><strong id="income">0</strong></div>
      <div class="stat bad"><span>Expense</span><strong id="expense">0</strong></div>
    </section>
    <form id="txForm" class="form">
      <input id="label" type="text" placeholder="Description" required />
      <input id="amount" type="number" step="0.01" placeholder="Amount" required />
      <select id="type"><option value="expense">Expense</option><option value="income">Income</option></select>
      <button type="submit">Add</button>
    </form>
    <ul id="list" class="list"></ul>
  </main>
  <script src="app.js"></script>
</body>
</html>
`,
    },
    {
      path: "styles.css",
      content: `:root { color-scheme: dark; font-family: Inter, system-ui, sans-serif; }
body { margin: 0; min-height: 100vh; background: #030712; color: #f8fafc; padding: 16px; display: flex; justify-content: center; }
.wrap { width: min(520px, 100%); display: flex; flex-direction: column; gap: 14px; }
h1 { margin: 0; font-size: 22px; color: #38bdf8; }
.cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.stat { background: #0b1120; border: 1px solid #1e293b; border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: #94a3b8; }
.stat strong { font-size: 20px; color: #fff; }
.stat.good strong { color: #34d399; }
.stat.bad strong { color: #fb7185; }
.form { display: grid; grid-template-columns: 1.5fr 1fr 1fr auto; gap: 8px; }
@media (max-width: 520px) { .form { grid-template-columns: 1fr 1fr; } }
input, select { background: #020617; color: #fff; border: 1px solid #334155; border-radius: 10px; padding: 9px 10px; }
button { background: #0284c7; color: #fff; border: 0; border-radius: 10px; padding: 9px 14px; font-weight: 600; cursor: pointer; }
.list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; }
.item { display: flex; align-items: center; justify-content: space-between; background: #0b1120; border: 1px solid #1e293b; border-radius: 10px; padding: 10px 12px; font-size: 13px; }
.item button { background: #334155; padding: 4px 10px; font-size: 11px; }
`,
    },
    {
      path: "app.js",
      content: `const KEY = "aether_budget_v1";
const form = document.getElementById("txForm");
const list = document.getElementById("list");
const balEl = document.getElementById("balance"), incEl = document.getElementById("income"), expEl = document.getElementById("expense");
function safeGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function safeSet(k, v) { try { localStorage.setItem(k, v); } catch {} }

let items = [];
try { items = JSON.parse(safeGet(KEY) || "[]"); } catch { items = []; }

function save() { safeSet(KEY, JSON.stringify(items)); }
function render() {
  let inc = 0, exp = 0;
  list.textContent = "";
  items.forEach((tx, i) => {
    if (tx.type === "income") inc += tx.amount; else exp += tx.amount;
    const li = document.createElement("li"); li.className = "item";
    const info = document.createElement("span");
    info.textContent = tx.label + " (" + (tx.type === "income" ? "+" : "-") + tx.amount.toFixed(2) + ")";
    const del = document.createElement("button"); del.type = "button"; del.textContent = "Remove";
    del.onclick = () => { items.splice(i, 1); save(); render(); };
    li.append(info, del); list.appendChild(li);
  });
  incEl.textContent = inc.toFixed(2); expEl.textContent = exp.toFixed(2); balEl.textContent = (inc - exp).toFixed(2);
}
form.onsubmit = (e) => {
  e.preventDefault();
  const label = document.getElementById("label").value.trim();
  const amount = Math.abs(Number(document.getElementById("amount").value));
  const type = document.getElementById("type").value;
  if (!label || !Number.isFinite(amount) || amount <= 0) return;
  items.unshift({ label, amount, type });
  form.reset(); save(); render();
};
render();
console.log("Budget Tracker ready.");
`,
    },
    {
      path: "app.test.mjs",
      content: `import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("budget tracker computes totals safely without innerHTML", () => {
  const js = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.ok(js.includes("aether_budget_v1") && !js.includes("innerHTML"));
});
`,
    },
  ];
}

function buildOfflineScaffold(
  instruction: string,
  existingPaths: string[],
  runMode: AgentRunMode = "build"
): {
  summary: string;
  plan: string[];
  toolCalls: AgentPlannedToolCall[];
} {
  const low = instruction.toLowerCase();
  if (runMode === "test") {
    const hasWeb = existingPaths.includes("index.html");
    return {
      summary: "Added a sandbox smoke verification test suite for the current project.",
      plan: ["Inspect project files", "Write smoke.test.mjs verification suite", "Run diagnostics and node --test"],
      toolCalls: [
        {
          tool: "write_file",
          path: "smoke.test.mjs",
          content: hasWeb
            ? `import assert from "node:assert/strict";\nimport fs from "node:fs";\nimport test from "node:test";\n\ntest("project entry HTML is valid", () => {\n  const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");\n  assert.ok(html.toLowerCase().includes("<!doctype html") || html.toLowerCase().includes("<html"));\n});\n`
            : `import assert from "node:assert/strict";\nimport fs from "node:fs";\nimport test from "node:test";\n\ntest("workspace contains source files", () => {\n  const files = fs.readdirSync(new URL("./", import.meta.url));\n  assert.ok(files.length > 0);\n});\n`,
        },
      ],
    };
  }
  if (/\b(snake|worm)\b/.test(low)) {
    return {
      summary: "Built a playable Neon Snake game with touch D-pad, pause toggle, increasing speed, high score, and unit test.",
      plan: ["Create responsive Canvas grid", "Add snake loop, food collision & touch controls", "Add verification test and run sandbox checks"],
      toolCalls: buildSnakeScaffold().map((f) => ({ tool: "write_file", path: f.path, content: f.content })),
    };
  }
  if (/\b(tic\s*tac\s*toe|tictactoe|\bxo\b)\b/.test(low)) {
    return {
      summary: "Built a Tic-Tac-Toe game with unbeatable Minimax AI, 2-player toggle, score tracker, and unit test.",
      plan: ["Create 3x3 responsive grid UI", "Implement Minimax AI & win detection", "Verify syntax & unit tests inside sandbox"],
      toolCalls: buildTicTacToeScaffold().map((f) => ({ tool: "write_file", path: f.path, content: f.content })),
    };
  }
  if (/\b(pomodoro|timer|stopwatch|countdown|focus)\b/.test(low)) {
    return {
      summary: "Built a Focus Pomodoro Timer with 25/5/15 modes, session counter persistence, and unit test.",
      plan: ["Create focus timer interface", "Wire countdown interval & mode switching", "Run sandbox diagnostics & unit test"],
      toolCalls: buildPomodoroScaffold().map((f) => ({ tool: "write_file", path: f.path, content: f.content })),
    };
  }
  if (/\b(budget|expense|finance|money|tracker|dashboard)\b/.test(low)) {
    return {
      summary: "Built a Budget & Expense Tracker with balance cards, income/expense math, safe DOM rendering, and unit test.",
      plan: ["Create summary cards & form UI", "Wire localStorage ledger calculations safely", "Verify syntax & tests inside sandbox"],
      toolCalls: buildBudgetScaffold().map((f) => ({ tool: "write_file", path: f.path, content: f.content })),
    };
  }
  if (/\b(game|shooter|arcade|canvas|space|defender|play)\b/.test(low)) {
    return {
      summary: "Built a playable 2D Canvas arcade game (Star Defender) with keyboard/touch controls, high score saving, and unit test.",
      plan: ["Create responsive HTML5 Canvas shell", "Implement game loop, collisions & touch controls", "Add verification test and run sandbox checks"],
      toolCalls: buildGameScaffold(instruction).map((f) => ({ tool: "write_file", path: f.path, content: f.content })),
    };
  }
  if (/\b(todo|task|checklist|note)\b/.test(low)) {
    return {
      summary: "Built a Task Manager web app with localStorage persistence, completion toggle, delete, and unit test.",
      plan: ["Create task manager HTML/CSS", "Wire state & localStorage rendering safely", "Verify syntax & tests inside sandbox"],
      toolCalls: buildTodoScaffold().map((f) => ({ tool: "write_file", path: f.path, content: f.content })),
    };
  }
  if (/\b(calc|calculator|math)\b/.test(low)) {
    return {
      summary: "Built a dark-mode Calculator web app with a safe recursive-descent parser (no eval) and unit test.",
      plan: ["Create calculator keypad UI", "Add recursive-descent arithmetic parser", "Run diagnostics & tests"],
      toolCalls: buildCalculatorScaffold().map((f) => ({ tool: "write_file", path: f.path, content: f.content })),
    };
  }
  const slug = instruction.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 24) || "feature";
  const isPython = existingPaths.some((p) => p.endsWith(".py")) || /\bpython\b/.test(low);
  if (isPython) {
    return {
      summary: `No online coding LLM configured; generated Python module agent_${slug}.py with unit test inside sandbox.`,
      plan: ["Inspect Python project layout", `Create agent_${slug}.py and test_agent_${slug}.py`, "Run syntax diagnostics & unittest"],
      toolCalls: [
        {
          tool: "write_file",
          path: `agent_${slug}.py`,
          content: `"""Generated by AETHER Autonomous Agent (Offline Scaffold)\nGoal: ${instruction}\n"""\n\ndef run_task(payload: dict | None = None) -> dict:\n    return {"status": "ok", "goal": ${JSON.stringify(instruction.slice(0, 80))}, "input": payload or {}}\n`,
        },
        {
          tool: "write_file",
          path: `test_agent_${slug}.py`,
          content: `import unittest\nfrom agent_${slug} import run_task\n\nclass TestAgent(unittest.TestCase):\n    def test_ok(self):\n        self.assertEqual(run_task({"ready": True})["status"], "ok")\n\nif __name__ == "__main__":\n    unittest.main()\n`,
        },
      ],
    };
  }
  return {
    summary: `No online coding LLM configured; generated modular JS feature agent-${slug}.mjs with verification test inside sandbox.`,
    plan: ["Inspect project files", `Create agent-${slug}.mjs and unit test`, "Run diagnostics & node --test"],
    toolCalls: [
      {
        tool: "write_file",
        path: `agent-${slug}.mjs`,
        content: `// Generated by AETHER Autonomous Agent (Offline Scaffold)\n// Goal: ${instruction}\n\nexport function runAgentFeature(input = {}) {\n  return { ok: true, goal: ${JSON.stringify(instruction.slice(0, 80))}, input };\n}\n`,
      },
      {
        tool: "write_file",
        path: `agent-${slug}.test.mjs`,
        content: `import assert from "node:assert/strict";\nimport test from "node:test";\nimport { runAgentFeature } from "./agent-${slug}.mjs";\n\ntest("generated feature passes check", () => {\n  const out = runAgentFeature({ checked: true });\n  assert.equal(out.ok, true);\n  assert.equal(out.input.checked, true);\n});\n`,
      },
    ],
  };
}

function readWorkspaceSnapshotText(projectId: string): { paths: string[]; context: string } {
  const projects = listIdeProjects();
  const proj = projects.find((p) => p.id === projectId);
  const fileNodes = (proj?.files ?? []).filter((f) => f.type === "file");
  const paths = fileNodes.map((f) => f.path);
  const parts: string[] = [];
  for (const node of fileNodes.slice(0, 10)) {
    if (node.size > 28 * 1024) continue;
    try {
      const f = readIdeFile(projectId, node.path);
      parts.push(`=== ${f.path} ===\n${f.content.slice(0, 2600)}`);
    } catch {
      // skip unreadable file
    }
  }
  return { paths, context: parts.join("\n\n") };
}

function extractJsonObject(raw: string): AgentModelTurn | null {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as AgentModelTurn;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export function getCodingAgentStatus(): {
  emergencyStop: boolean;
  codingBrainAvailable: boolean;
  codingBrainLabel: string;
  offlinePolicy: boolean;
  tools: AgentToolName[];
  recentRunCount: number;
  pendingApprovalCount: number;
} {
  const offline = isOfflinePolicyActive();
  const routing = resolveModelCandidates({
    hasImages: false,
    needsDeepThinking: true,
    isCoding: true,
    forceOffline: offline,
  });
  const primary = routing.candidates[0];
  const pendingApprovalCount = cachedRuns.reduce(
    (sum, r) => sum + r.pendingApprovals.filter((a) => a.status === "pending").length,
    0
  );
  return {
    emergencyStop: getEmergencyStopState().active,
    codingBrainAvailable: Boolean(primary),
    codingBrainLabel: primary ? `${primary.provider} (${primary.model})` : "Offline Scaffold Engine",
    offlinePolicy: offline,
    tools: [
      "list_files",
      "read_file",
      "search_code",
      "write_file",
      "edit_file",
      "delete_file",
      "run_command",
      "preview_status",
    ],
    recentRunCount: cachedRuns.length,
    pendingApprovalCount,
  };
}

export function listCodingAgentRuns(limit = 20): AgentRunRecord[] {
  return cachedRuns.slice(0, Math.min(Math.max(limit, 1), MAX_RUNS));
}

export async function runAutonomousCodingAgent(params: {
  projectId?: string;
  instruction: string;
  runMode?: AgentRunMode;
  clientRunId?: string;
  maxIterations?: number;
  runtimeErrors?: string[];
  createProjectIfMissing?: boolean;
}): Promise<AgentRunRecord> {
  const t0 = Date.now();
  if (getEmergencyStopState().active) {
    throw new Error("Emergency Stop is active. Coding Agent execution is paused.");
  }
  const instruction = String(params.instruction || "").trim();
  if (!instruction) {
    throw new Error("Describe what you want the Coding Agent to build or fix.");
  }
  const safety = evaluateActionSafety({ action: "ide_coding_agent", prompt: instruction });
  if (safety.decision === "blocked") {
    throw new Error(`Blocked by Safety Guardian: ${safety.reasons.join(" ")}`);
  }

  const runMode = normalizeRunMode(params.runMode);
  const maxIterations = Math.min(Math.max(Number(params.maxIterations) || 3, 1), 3);
  const runtimeErrors = (params.runtimeErrors || [])
    .filter((e) => typeof e === "string" && e.trim().length > 0)
    .slice(0, 12)
    .map((e) => e.trim().slice(0, 600));

  let safeId = "";
  if (params.projectId?.trim()) {
    safeId = validateProjectId(params.projectId.trim());
    const root = getProjectRoot(safeId);
    if (!fs.existsSync(root)) {
      if (params.createProjectIfMissing) {
        const isPy = /\bpython\b/i.test(instruction);
        createIdeProject({ id: safeId, template: isPy ? "python-tool" : "web-starter" });
      } else {
        throw new Error(`Project '${safeId}' not found.`);
      }
    }
  } else {
    safeId = slugifyId(instruction);
    let idx = 1;
    while (fs.existsSync(getProjectRoot(safeId)) && idx < 20) {
      safeId = `${slugifyId(instruction).slice(0, 22)}-${idx++}`;
    }
    const isPy = /\bpython\b/i.test(instruction);
    createIdeProject({ id: safeId, template: isPy ? "python-tool" : "web-starter" });
  }

  const runId = sanitizeClientRunId(params.clientRunId) || `arun-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  activeRunIds.add(runId);
  const snapshot = createIdeSnapshot(safeId, `Pre-Agent: ${instruction.slice(0, 28)}`);
  const steps: AgentStepRecord[] = [];
  const appliedChanges: AgentFileChange[] = [];
  const pendingApprovals: AgentPendingApproval[] = [];
  const planLines: string[] = [];
  let wasStopped = false;

  steps.push(
    makeStep(
      "plan",
      1,
      `Mode: ${runMode.toUpperCase()} · Safety snapshot created`,
      `Saved recovery snapshot (${snapshot.id}) for project '${safeId}'.`,
      true
    )
  );

  const routing = resolveModelCandidates({
    hasImages: false,
    needsDeepThinking: true,
    isCoding: true,
    forceOffline: isOfflinePolicyActive(),
  });
  const primary = routing.candidates[0];
  let usedOnlineModel = false;
  let modelLabel = "Offline Scaffold Engine";
  let summary = "";
  let diagnosticsResult: IdeCommandResult | null = null;
  let testResult: IdeCommandResult | null = null;
  let roundsUsed = 0;

  // Detect package installation requests and gate behind explicit user approval
  if (/\b(npm install|pip install|yarn add|pnpm add|bun add)\b/i.test(instruction)) {
    pendingApprovals.push({
      id: `appr-${crypto.randomBytes(3).toString("hex")}`,
      runId,
      projectId: safeId,
      tool: "install_note",
      reason: "External package installation requires explicit user approval and is disabled inside the isolated sandbox.",
      status: "pending",
      createdAt: Date.now(),
    });
    steps.push(
      makeStep(
        "approval",
        1,
        "Approval required for package install",
        "External package installation was held for user confirmation to keep the sandbox safe.",
        false,
        "run_command"
      )
    );
  }

  let errorFeedback = runtimeErrors.length
    ? `Live Preview Runtime Errors:\n${runtimeErrors.map((e) => `- ${e}`).join("\n")}`
    : "";

  for (let round = 1; round <= maxIterations; round++) {
    if (cancelledRunIds.has(runId)) {
      wasStopped = true;
      steps.push(makeStep("done", round, "Run cancelled by user", "Stopped cleanly before next round.", false));
      break;
    }
    roundsUsed = round;
    const tRound = Date.now();
    const { paths, context } = readWorkspaceSnapshotText(safeId);
    steps.push(
      makeStep(
        "inspect",
        round,
        `Inspected ${paths.length} project file(s)`,
        paths.length ? paths.join(", ") : "Empty workspace",
        true,
        "list_files",
        Date.now() - tRound
      )
    );

    let turn: AgentModelTurn | null = null;
    if (primary) {
      try {
        const appliedSummary = appliedChanges.length
          ? appliedChanges.map((c) => `${c.action}: ${c.path}`).join(", ")
          : "(none yet)";
        const llmRaw = await executeStructuredProviderTurn({
          provider: primary.provider,
          model: primary.model,
          systemInstruction: [
            "You are AETHER Autonomous Coding Agent inside a sandboxed workspace.",
            `Active Run Mode: ${runMode.toUpperCase()} (build=new feature/app, upgrade=enhance existing files surgically, fix=resolve errors, test=add/strengthen unit tests).`,
            "Respond ONLY with valid JSON matching:",
            '{"summary": string, "plan": string[], "toolCalls": [{"tool": "write_file"|"edit_file"|"delete_file"|"search_code"|"run_command", "path"?: string, "content"?: string, "search"?: string, "replace"?: string, "query"?: string, "mode"?: "diagnostics"|"test"|"node"|"tsx"|"python", "reason"?: string}]}',
            "Rules: write complete working files with relative paths only; never use eval() or Function(); never access secrets or host paths; always include a unit test (*.test.mjs or test_*.py).",
            "Prefer edit_file for surgical upgrades on existing files. For HTML/CSS/JS games or apps, use index.html, styles.css, app.js, and app.test.mjs.",
          ].join("\n"),
          messages: [
            {
              role: "user",
              content: [
                `Project: ${safeId}`,
                `Mode: ${runMode}`,
                `Round: ${round}/${maxIterations}`,
                `Goal: ${instruction}`,
                `Changes applied so far: ${appliedSummary}`,
                errorFeedback ? `\nPrevious Errors to Fix:\n${errorFeedback}` : "",
                `\nExisting Files:\n${context || "(none)"}`,
              ].join("\n"),
            },
          ],
        });
        turn = extractJsonObject(llmRaw);
        if (turn && Array.isArray(turn.toolCalls) && turn.toolCalls.length > 0) {
          usedOnlineModel = true;
          modelLabel = `${primary.provider} (${primary.model})`;
        }
      } catch {
        turn = null;
      }
    }

    if (!turn || !Array.isArray(turn.toolCalls) || turn.toolCalls.length === 0) {
      if (runMode === "fix" || Boolean(errorFeedback)) {
        // Attempt deterministic auto-repair and STILL run full diagnostics + tests before scoring!
        const fixRes = await verifyAndAutoFixIdeProject(safeId);
        if (fixRes.fixesApplied.length > 0) {
          for (const fx of fixRes.fixesApplied) {
            const matchFile = fx.match(/\b([a-zA-Z0-9._/-]+\.(?:js|mjs|ts|json|md|py|html|css))\b/);
            if (matchFile) {
              appliedChanges.push({
                path: matchFile[1],
                action: fx.toLowerCase().includes("added") || fx.toLowerCase().includes("generated") ? "created" : "updated",
                bytes: 0,
              });
            }
          }
        }
        steps.push(
          makeStep(
            "fix",
            round,
            fixRes.fixesApplied.length > 0 ? "Applied deterministic auto-repairs" : "Auto-repair scan completed",
            fixRes.fixesApplied.length
              ? fixRes.fixesApplied.join(" | ")
              : "No unsafe storage, JSON, empty innerHTML, or missing test issues needed patching.",
            fixRes.ok,
            "run_command"
          )
        );
        const [diagRes, tRes] = await Promise.all([
          runIdeCommand(safeId, { mode: "diagnostics" }),
          runIdeCommand(safeId, { mode: "test" }),
        ]);
        diagnosticsResult = diagRes;
        testResult = tRes;
        steps.push(
          makeStep(
            "verify",
            round,
            `Diagnostics ${diagRes.ok ? "PASSED" : "FAILED"}`,
            (diagRes.stdout || diagRes.stderr || "Syntax check complete.").slice(0, 600),
            diagRes.ok,
            "run_command",
            diagRes.durationMs
          )
        );
        steps.push(
          makeStep(
            "verify",
            round,
            `Tests ${tRes.ok ? "PASSED" : "FAILED"}`,
            (tRes.stdout || tRes.stderr || "Test suite executed.").slice(0, 600),
            tRes.ok,
            "run_command",
            tRes.durationMs
          )
        );
        if (diagRes.ok && tRes.ok) {
          summary =
            fixRes.fixesApplied.length > 0
              ? `Fixed ${fixRes.fixesApplied.length} issue(s) and verified all diagnostics & unit tests passed.`
              : `Verified workspace: ${fixRes.diagnosticsSummary} All unit tests passed.`;
          steps.push(
            makeStep("done", round, "Build & tests passed", `Verified cleanly in ${round} round(s).`, true)
          );
          errorFeedback = "";
        } else {
          summary = fixRes.diagnosticsSummary || "Diagnostics or tests reported issues to review.";
        }
        break;
      } else if (round === 1) {
        turn = buildOfflineScaffold(instruction, paths, runMode);
      } else {
        const fixRes = await verifyAndAutoFixIdeProject(safeId);
        steps.push(
          makeStep(
            "fix",
            round,
            "Auto-repair check executed",
            fixRes.fixesApplied.length
              ? fixRes.fixesApplied.join(" | ")
              : "No additional deterministic fixes needed.",
            fixRes.ok,
            "run_command"
          )
        );
        summary = summary || fixRes.diagnosticsSummary;
        break;
      }
    }

    if (Array.isArray(turn.plan) && planLines.length === 0) {
      planLines.push(...turn.plan.slice(0, 6).map((s) => String(s)));
      steps.push(makeStep("plan", round, "Agent plan ready", planLines.join(" → "), true));
    }
    if (turn.summary?.trim()) summary = turn.summary.trim();

    for (const call of (turn.toolCalls ?? []).slice(0, 8)) {
      if (call.tool === "search_code" && call.query) {
        const matches = searchIdeFiles(call.query, safeId);
        steps.push(
          makeStep("inspect", round, `Searched "${call.query.slice(0, 32)}"`, `${matches.length} match(es)`, true, "search_code")
        );
        continue;
      }
      if (call.tool === "delete_file" && call.path) {
        const { normalizedRel } = resolveProjectFilePath(safeId, call.path);
        pendingApprovals.push({
          id: `appr-${crypto.randomBytes(3).toString("hex")}`,
          runId,
          projectId: safeId,
          tool: "delete_file",
          targetPath: normalizedRel,
          reason: call.reason || `Agent requested deleting ${normalizedRel}`,
          status: "pending",
          createdAt: Date.now(),
        });
        steps.push(
          makeStep(
            "approval",
            round,
            `Pending approval: delete ${normalizedRel}`,
            "Held safely for explicit user confirmation.",
            false,
            "delete_file"
          )
        );
        continue;
      }
      if (call.tool === "write_file" && call.path && typeof call.content === "string") {
        const { targetPath, normalizedRel } = resolveProjectFilePath(safeId, call.path);
        const existed = fs.existsSync(targetPath);
        const node = writeIdeFile(safeId, normalizedRel, call.content);
        appliedChanges.push({ path: node.path, action: existed ? "updated" : "created", bytes: node.size });
        steps.push(
          makeStep(
            round > 1 ? "fix" : "edit",
            round,
            `${existed ? "Updated" : "Created"} ${node.path}`,
            `${node.size} bytes saved inside sandbox.`,
            true,
            "write_file"
          )
        );
        continue;
      }
      if (
        call.tool === "edit_file" &&
        call.path &&
        typeof call.search === "string" &&
        typeof call.replace === "string"
      ) {
        const current = readIdeFile(safeId, call.path);
        if (!current.content.includes(call.search)) {
          steps.push(
            makeStep("edit", round, `Edit miss in ${call.path}`, "Target snippet not found; skipped.", false, "edit_file")
          );
          continue;
        }
        const updated = current.content.replace(call.search, call.replace);
        const node = writeIdeFile(safeId, call.path, updated);
        appliedChanges.push({ path: node.path, action: "updated", bytes: node.size });
        steps.push(
          makeStep(round > 1 ? "fix" : "edit", round, `Patched ${node.path}`, "Applied surgical replacement.", true, "edit_file")
        );
        continue;
      }
      if (call.tool === "run_command" && call.mode && ALLOWED_MODES.includes(call.mode)) {
        const res = await runIdeCommand(safeId, { mode: call.mode });
        steps.push(
          makeStep(
            "verify",
            round,
            `Ran ${call.mode}`,
            (res.stdout || res.stderr || "Completed").slice(0, 500),
            res.ok,
            "run_command",
            res.durationMs
          )
        );
      }
    }

    // Verify after every round (diagnostics + unit tests)
    const [diagRes, tRes] = await Promise.all([
      runIdeCommand(safeId, { mode: "diagnostics" }),
      runIdeCommand(safeId, { mode: "test" }),
    ]);
    diagnosticsResult = diagRes;
    testResult = tRes;

    steps.push(
      makeStep(
        "verify",
        round,
        `Diagnostics ${diagRes.ok ? "PASSED" : "FAILED"}`,
        (diagRes.stdout || diagRes.stderr || "Syntax check complete.").slice(0, 600),
        diagRes.ok,
        "run_command",
        diagRes.durationMs
      )
    );
    steps.push(
      makeStep(
        "verify",
        round,
        `Tests ${tRes.ok ? "PASSED" : "FAILED"}`,
        (tRes.stdout || tRes.stderr || "Test suite executed.").slice(0, 600),
        tRes.ok,
        "run_command",
        tRes.durationMs
      )
    );

    if (diagRes.ok && tRes.ok) {
      steps.push(
        makeStep("done", round, "Build & tests passed", `Verified cleanly in ${round} round(s).`, true)
      );
      errorFeedback = "";
      break;
    }

    errorFeedback = [
      !diagRes.ok ? `Diagnostics Error:\n${diagRes.stderr || diagRes.stdout}` : "",
      !tRes.ok ? `Test Failure:\n${tRes.stderr || tRes.stdout}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  const analysis = analyzeIdeProjectDiagnostics(safeId);
  const securityFindingCount = analysis.securityAndDependencies.findings.length;
  if (securityFindingCount > 0) {
    steps.push(
      makeStep(
        "verify",
        roundsUsed,
        "Static security scan notice",
        `${securityFindingCount} static finding(s) detected in workspace.`,
        true,
        "preview_status"
      )
    );
  }

  const finalProjectFiles = listIdeProjects().find((p) => p.id === safeId)?.files ?? [];
  const hasTestFile = finalProjectFiles.some(
    (f) => f.type === "file" && (/\.test\.(m?js|ts)$/i.test(f.path) || /^test_.*\.py$/i.test(path.basename(f.path)))
  );
  const qualityNotes: string[] = [];
  let qualityScore = 0;
  if (diagnosticsResult?.ok) {
    qualityScore += 40;
    qualityNotes.push("Syntax check passed (+40)");
  } else {
    qualityNotes.push("Syntax diagnostics failed (0/40)");
  }
  if (testResult?.ok) {
    qualityScore += 40;
    qualityNotes.push("Unit tests passed (+40)");
  } else {
    qualityNotes.push("Unit tests failed or missing (0/40)");
  }
  if (securityFindingCount === 0) {
    qualityScore += 15;
    qualityNotes.push("Clean static security scan (+15)");
  } else {
    qualityNotes.push(`${securityFindingCount} security note(s) to review (0/15)`);
  }
  if (hasTestFile) {
    qualityScore += 5;
    qualityNotes.push("Test suite included (+5)");
  }

  activeRunIds.delete(runId);
  cancelledRunIds.delete(runId);

  const hasPending = pendingApprovals.some((a) => a.status === "pending");
  const allOk = Boolean(diagnosticsResult?.ok && testResult?.ok);
  const runRecord: AgentRunRecord = {
    id: runId,
    projectId: safeId,
    instruction,
    runMode,
    status: wasStopped ? "stopped" : hasPending ? "needs_approval" : allOk ? "completed" : "failed",
    usedOnlineModel,
    modelLabel,
    snapshotId: snapshot.id,
    roundsUsed,
    maxIterations,
    summary:
      summary ||
      (wasStopped
        ? "Run stopped by user."
        : allOk
        ? "Autonomous run completed and passed checks."
        : "Run finished with errors to review."),
    plan: planLines,
    steps,
    appliedChanges,
    pendingApprovals,
    diagnosticsResult,
    testResult,
    qualityScore,
    qualityNotes,
    previewUrl: `/api/ide/projects/${encodeURIComponent(safeId)}/preview/index.html`,
    exportZipUrl: `/api/ide/projects/${encodeURIComponent(safeId)}/export.zip`,
    runtimeErrorsCaptured: runtimeErrors,
    createdAt: t0,
    durationMs: Date.now() - t0,
  };

  cachedRuns = [runRecord, ...cachedRuns].slice(0, MAX_RUNS);
  saveRuns(cachedRuns);
  return runRecord;
}

export function resolveCodingAgentApproval(params: {
  runId: string;
  approvalId: string;
  decision: "approve" | "reject";
}): { ok: boolean; run: AgentRunRecord; message: string } {
  const run = cachedRuns.find((r) => r.id === params.runId);
  if (!run) throw new Error("Agent run not found.");
  const approval = run.pendingApprovals.find((a) => a.id === params.approvalId);
  if (!approval) throw new Error("Pending approval not found.");
  if (approval.status !== "pending") {
    return { ok: true, run, message: `Already ${approval.status}.` };
  }

  let message = "Action rejected.";
  if (params.decision === "approve") {
    if (approval.tool === "delete_file" && approval.targetPath) {
      deleteIdeFile(run.projectId, approval.targetPath);
      run.appliedChanges.push({ path: approval.targetPath, action: "deleted", bytes: 0 });
      message = `Deleted ${approval.targetPath} after explicit approval.`;
    } else {
      message = "Approved note recorded. External package installation remains disabled inside the sandbox for safety.";
    }
    approval.status = "approved";
  } else {
    approval.status = "rejected";
  }
  approval.resolvedAt = Date.now();
  run.steps.push(
    makeStep(
      "approval",
      run.roundsUsed,
      `${approval.status === "approved" ? "Approved" : "Rejected"}: ${approval.tool}`,
      message,
      approval.status === "approved",
      approval.tool === "delete_file" ? "delete_file" : "run_command"
    )
  );
  const stillPending = run.pendingApprovals.some((a) => a.status === "pending");
  if (!stillPending) {
    run.status = run.diagnosticsResult?.ok && run.testResult?.ok ? "completed" : "failed";
  }
  saveRuns(cachedRuns);
  return { ok: true, run, message };
}
