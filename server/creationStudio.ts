import fs from "node:fs";
import path from "node:path";
import { createIdeProject, getProjectRoot, listIdeProjects, writeIdeFile } from "./ideWorkspace.ts";

export type CreationKind =
  | "website"
  | "webapp"
  | "game"
  | "game-3d"
  | "threejs-scene"
  | "logo-svg"
  | "story-world";

export interface CreationAssetRecord {
  id: string;
  projectId: string;
  title: string;
  kind: CreationKind;
  prompt: string;
  filesCreated: string[];
  previewFile?: string;
  createdAt: number;
}

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const CREATION_FILE = path.join(DATA_DIR, "creation-assets.json");

let assetsStore: CreationAssetRecord[] = (() => {
  try {
    if (fs.existsSync(CREATION_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CREATION_FILE, "utf8"));
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch {
    // ignore
  }
  return [];
})();

function saveAssets(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(CREATION_FILE, JSON.stringify(assetsStore.slice(0, 80), null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // non-fatal
  }
}

export function listCreationAssets(): CreationAssetRecord[] {
  return [...assetsStore];
}

function sanitizeSlug(name: string): string {
  const base = String(name || "creation")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
  return base.length >= 2 ? base : `studio-${Date.now().toString(36)}`;
}

export function generateStudioProject(params: {
  title: string;
  kind: CreationKind;
  prompt?: string;
  accentHex?: string;
}): CreationAssetRecord {
  const title = String(params.title || "Untitled Creation").trim().slice(0, 80);
  const prompt = String(params.prompt || title).trim().slice(0, 600);
  const accent = /^#[0-9a-fA-F]{6}$/.test(params.accentHex || "") ? params.accentHex! : "#38bdf8";

  const baseId = sanitizeSlug(title);
  const existingIds = new Set(listIdeProjects().map((p) => p.id));
  const projectId = existingIds.has(baseId)
    ? `${baseId}-${Math.random().toString(36).slice(2, 5)}`
    : baseId;

  createIdeProject({ id: projectId, template: "web-starter" });
  const root = getProjectRoot(projectId);
  // Remove default template boilerplate if generating specialized asset types cleanly
  for (const f of ["app.js", "styles.css", "index.html", "app.test.mjs"]) {
    const p = path.join(root, f);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }

  const createdFiles: string[] = [];
  const write = (rel: string, content: string) => {
    writeIdeFile(projectId, rel, content);
    createdFiles.push(rel);
  };

  if (params.kind === "logo-svg") {
    const initials = title
      .split(/\s+/)
      .map((w) => w[0]?.toUpperCase() || "")
      .join("")
      .slice(0, 3) || "AE";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">\n  <defs>\n    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">\n      <stop offset="0%" stop-color="${accent}" />\n      <stop offset="100%" stop-color="#0284c7" />\n    </linearGradient>\n  </defs>\n  <rect width="256" height="256" rx="48" fill="#050811" />\n  <circle cx="128" cy="128" r="88" fill="none" stroke="url(#g)" stroke-width="6" stroke-dasharray="14 8" />\n  <polygon points="128,46 196,174 60,174" fill="none" stroke="url(#g)" stroke-width="8" stroke-linejoin="round" />\n  <text x="128" y="152" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-weight="700" font-size="38" fill="#e6eefb">${initials}</text>\n</svg>\n`;
    write("logo.svg", svg);
    write(
      "index.html",
      `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>${title} Logo</title></head><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#050811;color:#e6eefb;font-family:system-ui"><div style="text-align:center">${svg}<h2>${title}</h2><p style="opacity:.7">${prompt}</p></div></body></html>`
    );
  } else if (params.kind === "game") {
    write(
      "index.html",
      `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width,initial-scale=1.0" />\n  <title>${title} — 2D Arcade</title>\n  <link rel="stylesheet" href="styles.css" />\n</head>\n<body>\n  <main class="cabinet">\n    <header class="hud">\n      <div class="brand">\n        <span class="tag">AETHER 2D ENGINE</span>\n        <strong>${title}</strong>\n      </div>\n      <div class="stats">\n        <span>Score: <strong id="score">0</strong></span>\n        <span>Best: <strong id="best">0</strong></span>\n        <span>Level: <strong id="level">1</strong></span>\n        <span>Shields: <strong id="lives">3</strong></span>\n      </div>\n      <div class="actions">\n        <button id="pauseBtn" type="button">Pause</button>\n        <button id="restartBtn" type="button">Restart</button>\n      </div>\n    </header>\n    <div class="stage-wrap">\n      <canvas id="stage" width="640" height="380"></canvas>\n      <div id="overlay" class="overlay">\n        <h2 id="overlayTitle">${title}</h2>\n        <p id="overlayDesc">Collect glowing energy crystals, dodge red sentinel drones, and survive higher speeds.</p>\n        <button id="startBtn" type="button" class="primary">Start Game</button>\n      </div>\n    </div>\n    <p class="hint">Controls: Arrow keys / WASD or move pointer/touch inside the arena. Press P to pause.</p>\n  </main>\n  <script src="game.js"></script>\n</body>\n</html>\n`
    );
    write(
      "styles.css",
      `:root{color-scheme:dark;font-family:Inter,system-ui,sans-serif}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:16px;background:radial-gradient(circle at top,#0b1730,#04060d 68%);color:#e2e8f0}
.cabinet{width:min(700px,100%);border:1px solid rgba(56,189,248,.28);border-radius:16px;padding:16px;background:rgba(10,16,30,.92);box-shadow:0 24px 60px rgba(0,0,0,.65)}
.hud{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}
.brand{display:flex;flex-direction:column;gap:2px}
.tag{font-size:10px;letter-spacing:.14em;color:${accent};font-weight:700}
.stats{display:flex;flex-wrap:wrap;gap:12px;font-size:13px;font-variant-numeric:tabular-nums;color:#cbd5e1}
.actions{display:flex;gap:8px}
button{border:1px solid rgba(148,163,184,.25);background:#0f172a;color:#e2e8f0;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:600;cursor:pointer}
button:hover{border-color:${accent};color:#fff}
button.primary{background:${accent};color:#03101d;border:0;padding:10px 20px;font-size:14px;font-weight:700}
.stage-wrap{position:relative;border-radius:12px;overflow:hidden;border:1px solid rgba(255,255,255,.1);background:#020617}
canvas{width:100%;height:auto;display:block;touch-action:none}
.overlay{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px;text-align:center;background:rgba(2,6,23,.78);backdrop-filter:blur(4px)}
.overlay.hidden{display:none}
.overlay h2{margin:0;font-size:22px;color:#f8fafc}
.overlay p{margin:0 0 6px;max-width:420px;font-size:13px;line-height:1.5;color:#cbd5e1}
.hint{font-size:12px;color:#94a3b8;margin:10px 0 0;text-align:center}`
    );
    write(
      "game.js",
      `const canvas = document.getElementById("stage");
const ctx = canvas.getContext("2d");
const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const levelEl = document.getElementById("level");
const livesEl = document.getElementById("lives");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlayDesc = document.getElementById("overlayDesc");
const startBtn = document.getElementById("startBtn");
const pauseBtn = document.getElementById("pauseBtn");
const restartBtn = document.getElementById("restartBtn");

const W = canvas.width;
const H = canvas.height;
const BEST_KEY = "aether_2d_game_best_${projectId}";
let bestScore = Number(localStorage.getItem(BEST_KEY) || "0") || 0;
bestEl.textContent = String(bestScore);

const stars = Array.from({ length: 48 }, () => ({
  x: Math.random() * W,
  y: Math.random() * H,
  r: 0.7 + Math.random() * 1.6,
  v: 0.25 + Math.random() * 0.7,
}));

const keys = {};
let state = {
  running: false,
  paused: false,
  gameOver: false,
  score: 0,
  level: 1,
  lives: 3,
  combo: 1,
  invulnFrames: 0,
  player: { x: W / 2, y: H - 56, r: 14, vx: 0, vy: 0 },
  pointerTarget: null,
  crystal: { x: 140, y: 110, r: 11, pulse: 0 },
  hazards: [],
  particles: [],
};

function spawnHazard(level) {
  const fromLeft = Math.random() > 0.5;
  const speed = 1.6 + level * 0.35 + Math.random() * 1.1;
  return {
    x: fromLeft ? 20 : W - 20,
    y: 26 + Math.random() * (H - 52),
    vx: (fromLeft ? 1 : -1) * speed,
    vy: (Math.random() - 0.5) * speed * 0.75,
    r: 12 + Math.random() * 4,
  };
}

function resetGame(autoStart = true) {
  state = {
    running: autoStart,
    paused: false,
    gameOver: false,
    score: 0,
    level: 1,
    lives: 3,
    combo: 1,
    invulnFrames: 45,
    player: { x: W / 2, y: H - 56, r: 14, vx: 0, vy: 0 },
    pointerTarget: null,
    crystal: { x: 70 + Math.random() * (W - 140), y: 50 + Math.random() * (H - 100), r: 11, pulse: 0 },
    hazards: [spawnHazard(1), spawnHazard(1), spawnHazard(1)],
    particles: [],
  };
  syncHud();
  overlay.classList.toggle("hidden", autoStart);
  pauseBtn.textContent = "Pause";
}

function syncHud() {
  scoreEl.textContent = String(state.score);
  bestEl.textContent = String(bestScore);
  levelEl.textContent = String(state.level);
  livesEl.textContent = String(Math.max(0, state.lives));
}

function emitParticles(x, y, color, count = 12) {
  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3;
    const spd = 1.4 + Math.random() * 2.8;
    state.particles.push({ x, y, vx: Math.cos(angle) * spd, vy: Math.sin(angle) * spd, life: 24, color });
  }
}

window.addEventListener("keydown", (e) => {
  keys[e.key.toLowerCase()] = true;
  if (e.key.toLowerCase() === "p" && state.running && !state.gameOver) togglePause();
  if (e.key.toLowerCase() === "r") resetGame(true);
});
window.addEventListener("keyup", (e) => { keys[e.key.toLowerCase()] = false; });

function updatePointer(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  state.pointerTarget = {
    x: ((clientX - rect.left) / rect.width) * W,
    y: ((clientY - rect.top) / rect.height) * H,
  };
}
canvas.addEventListener("pointerdown", (e) => {
  if (!state.running && !state.gameOver) resetGame(true);
  updatePointer(e.clientX, e.clientY);
});
canvas.addEventListener("pointermove", (e) => {
  if (e.buttons > 0) updatePointer(e.clientX, e.clientY);
});

function togglePause() {
  if (!state.running || state.gameOver) return;
  state.paused = !state.paused;
  pauseBtn.textContent = state.paused ? "Resume" : "Pause";
  if (state.paused) {
    overlayTitle.textContent = "Paused";
    overlayDesc.textContent = "Take a breather — press Resume or P to continue.";
    startBtn.textContent = "Resume";
    overlay.classList.remove("hidden");
  } else {
    overlay.classList.add("hidden");
  }
}

startBtn.addEventListener("click", () => {
  if (state.paused) togglePause();
  else resetGame(true);
});
pauseBtn.addEventListener("click", togglePause);
restartBtn.addEventListener("click", () => resetGame(true));

function step() {
  for (const s of stars) {
    s.y += s.v;
    if (s.y > H) { s.y = 0; s.x = Math.random() * W; }
  }
  if (!state.running || state.paused || state.gameOver) return;

  const p = state.player;
  const speed = 4.4;
  let dx = 0, dy = 0;
  if (keys.arrowleft || keys.a) dx -= 1;
  if (keys.arrowright || keys.d) dx += 1;
  if (keys.arrowup || keys.w) dy -= 1;
  if (keys.arrowdown || keys.s) dy += 1;

  if (dx !== 0 || dy !== 0) {
    state.pointerTarget = null;
    const len = Math.hypot(dx, dy) || 1;
    p.x += (dx / len) * speed;
    p.y += (dy / len) * speed;
  } else if (state.pointerTarget) {
    const pdx = state.pointerTarget.x - p.x;
    const pdy = state.pointerTarget.y - p.y;
    const dist = Math.hypot(pdx, pdy);
    if (dist > 3) {
      p.x += (pdx / dist) * Math.min(speed, dist);
      p.y += (pdy / dist) * Math.min(speed, dist);
    }
  }
  p.x = Math.max(p.r + 4, Math.min(W - p.r - 4, p.x));
  p.y = Math.max(p.r + 4, Math.min(H - p.r - 4, p.y));

  if (state.invulnFrames > 0) state.invulnFrames -= 1;
  state.crystal.pulse += 0.08;

  if (Math.hypot(p.x - state.crystal.x, p.y - state.crystal.y) < p.r + state.crystal.r + 2) {
    state.score += 10 * state.level;
    if (state.score > bestScore) {
      bestScore = state.score;
      localStorage.setItem(BEST_KEY, String(bestScore));
    }
    const nextLevel = 1 + Math.floor(state.score / 80);
    if (nextLevel > state.level) {
      state.level = nextLevel;
      if (state.hazards.length < 9) state.hazards.push(spawnHazard(state.level));
    }
    emitParticles(state.crystal.x, state.crystal.y, "${accent}", 14);
    state.crystal = {
      x: 42 + Math.random() * (W - 84),
      y: 42 + Math.random() * (H - 84),
      r: 11,
      pulse: 0,
    };
    syncHud();
  }

  for (const h of state.hazards) {
    h.x += h.vx;
    h.y += h.vy;
    if (h.x < h.r || h.x > W - h.r) h.vx *= -1;
    if (h.y < h.r || h.y > H - h.r) h.vy *= -1;
    if (state.invulnFrames === 0 && Math.hypot(p.x - h.x, p.y - h.y) < p.r + h.r - 2) {
      state.lives -= 1;
      state.invulnFrames = 65;
      emitParticles(p.x, p.y, "#f43f5e", 16);
      syncHud();
      if (state.lives <= 0) {
        state.gameOver = true;
        state.running = false;
        overlayTitle.textContent = "Mission Over";
        overlayDesc.textContent = "Final Score: " + state.score + " | Best: " + bestScore;
        startBtn.textContent = "Play Again";
        overlay.classList.remove("hidden");
      }
    }
  }

  state.particles = state.particles.filter((pt) => {
    pt.x += pt.vx;
    pt.y += pt.vy;
    pt.life -= 1;
    return pt.life > 0;
  });
}

function draw() {
  ctx.fillStyle = "#020617";
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "rgba(226,232,240,0.45)";
  for (const s of stars) {
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crystal
  const cr = state.crystal.r + Math.sin(state.crystal.pulse) * 2;
  ctx.save();
  ctx.translate(state.crystal.x, state.crystal.y);
  ctx.rotate(state.crystal.pulse * 0.4);
  ctx.fillStyle = "${accent}";
  ctx.shadowColor = "${accent}";
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.moveTo(0, -cr);
  ctx.lineTo(cr, 0);
  ctx.lineTo(0, cr);
  ctx.lineTo(-cr, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Hazards
  for (const h of state.hazards) {
    ctx.fillStyle = "#f43f5e";
    ctx.shadowColor = "#fb7185";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#ffe4e6";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Particles
  for (const pt of state.particles) {
    ctx.globalAlpha = pt.life / 24;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Player ship
  if (state.invulnFrames % 6 < 4) {
    const p = state.player;
    ctx.fillStyle = "#f8fafc";
    ctx.shadowColor = "#7dd3fc";
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "${accent}";
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
}

function loop() {
  step();
  draw();
  requestAnimationFrame(loop);
}

const auto = new URLSearchParams(location.search).get("autostart") === "1";
resetGame(auto);
loop();
`
    );
    write(
      "game.test.mjs",
      `import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("2D game files and canvas stage exist", () => {
  const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const js = fs.readFileSync(new URL("./game.js", import.meta.url), "utf8");
  assert.match(html, /id="stage"/);
  assert.match(js, /requestAnimationFrame/);
});
`
    );
  } else if (params.kind === "game-3d") {
    write(
      "index.html",
      `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${title} — 3D Racing</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <div id="hud">
    <div class="brand">
      <span class="badge">AETHER 3D ENGINE · THREE.JS</span>
      <strong>${title}</strong>
    </div>
    <div class="telemetry">
      <span>Speed: <strong id="speed">0</strong> km/h</span>
      <span>Lap: <strong id="lap">1</strong>/3</span>
      <span>Best: <strong id="bestLap">--</strong></span>
      <span>Nitro: <strong id="nitro">100%</strong></span>
      <span>Pos: <strong id="rank">1</strong>/4</span>
    </div>
    <div class="btns">
      <button id="pauseBtn" type="button">Pause</button>
      <button id="restartBtn" type="button">Restart</button>
    </div>
  </div>
  <canvas id="stage"></canvas>
  <div class="touch-controls" aria-label="Touch driving controls">
    <button id="leftBtn" type="button">◀</button>
    <button id="brakeBtn" type="button">Brake</button>
    <button id="boostBtn" type="button">Nitro</button>
    <button id="rightBtn" type="button">▶</button>
  </div>
  <div id="overlay" class="overlay">
    <h1 id="overlayTitle">${title}</h1>
    <p id="overlayDesc">Drive 3 laps on the neon oval circuit, hit cyan turbo pads, overtake AI rivals, and set a best lap.</p>
    <p class="controls">Controls: W / Up = Accelerate · S / Down = Brake · A / D or Left / Right = Steer · Space = Nitro · P = Pause</p>
    <button id="startBtn" type="button" class="primary">Start 3D Race</button>
  </div>
  <script type="module" src="game3d.js"></script>
</body>
</html>
`
    );
    write(
      "styles.css",
      `:root{color-scheme:dark;font-family:Inter,system-ui,sans-serif}
*{box-sizing:border-box}
body{margin:0;overflow:hidden;background:#030712;color:#f8fafc;user-select:none}
#stage{display:block;width:100vw;height:100vh}
#hud{position:fixed;top:12px;left:12px;right:12px;z-index:10;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;border-radius:14px;border:1px solid rgba(56,189,248,.35);background:rgba(4,9,22,.82);backdrop-filter:blur(8px)}
.brand{display:flex;flex-direction:column;gap:2px}
.badge{font-size:10px;letter-spacing:.14em;color:${accent};font-weight:700}
.telemetry{display:flex;flex-wrap:wrap;gap:14px;font-size:13px;font-variant-numeric:tabular-nums;color:#cbd5e1}
.btns{display:flex;gap:8px}
button{border:1px solid rgba(148,163,184,.3);background:#0f172a;color:#f8fafc;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:600;cursor:pointer}
button:hover{border-color:${accent}}
button.primary{background:${accent};color:#03101d;border:0;padding:11px 24px;font-size:14px;font-weight:700}
.overlay{position:fixed;inset:0;z-index:20;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px;text-align:center;background:rgba(2,6,23,.82);backdrop-filter:blur(6px)}
.overlay.hidden{display:none}
.overlay h1{margin:0;font-size:28px}
.overlay p{margin:0;max-width:480px;font-size:13px;line-height:1.5;color:#cbd5e1}
.overlay .controls{font-size:12px;color:#7dd3fc;margin-bottom:6px}
.touch-controls{position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:12;display:flex;gap:10px}
.touch-controls button{padding:10px 14px;background:rgba(15,23,42,.85);border-color:rgba(56,189,248,.4)}
@media (min-width:900px){.touch-controls{opacity:.45}}
`
    );
    write(
      "physics.mjs",
      `export const TRACK_RX = 82;
export const TRACK_RZ = 48;
export const TRACK_HALF_WIDTH = 9.5;
export const TOTAL_LAPS = 3;

export function getTrackPoint(theta) {
  return {
    x: Math.cos(theta) * TRACK_RX,
    z: Math.sin(theta) * TRACK_RZ,
  };
}

export function getTrackTangent(theta) {
  const dx = -Math.sin(theta) * TRACK_RX;
  const dz = Math.cos(theta) * TRACK_RZ;
  const len = Math.hypot(dx, dz) || 1;
  return { x: dx / len, z: dz / len };
}

export function stepVehiclePhysics(car, input, dt) {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  const maxBaseSpeed = 48;
  const boostActive = Boolean(input.boost) && car.nitro > 1 && input.throttle > 0;
  const maxSpeed = boostActive ? 68 : maxBaseSpeed;

  if (input.throttle > 0) {
    car.speed += (boostActive ? 38 : 24) * safeDt;
  } else if (input.brake > 0) {
    car.speed -= 34 * safeDt;
  } else {
    car.speed *= Math.pow(0.45, safeDt);
  }

  car.speed = Math.max(-14, Math.min(maxSpeed, car.speed));
  if (boostActive) {
    car.nitro = Math.max(0, car.nitro - 28 * safeDt);
  } else {
    car.nitro = Math.min(100, car.nitro + 9 * safeDt);
  }

  const speedFactor = Math.min(1, Math.abs(car.speed) / 14);
  const steerDir = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const sign = car.speed >= -0.2 ? 1 : -1;
  car.heading += steerDir * 2.25 * speedFactor * sign * safeDt;

  car.x += Math.sin(car.heading) * car.speed * safeDt;
  car.z += Math.cos(car.heading) * car.speed * safeDt;

  // Keep vehicle on track corridor via smooth barrier bounce
  const norm = Math.hypot(car.x / TRACK_RX, car.z / TRACK_RZ) || 1;
  const centerX = (car.x / TRACK_RX / norm) * TRACK_RX;
  const centerZ = (car.z / TRACK_RZ / norm) * TRACK_RZ;
  const offsetX = car.x - centerX;
  const offsetZ = car.z - centerZ;
  const distFromCenter = Math.hypot(offsetX, offsetZ);
  let hitBarrier = false;
  if (distFromCenter > TRACK_HALF_WIDTH) {
    const scale = TRACK_HALF_WIDTH / distFromCenter;
    car.x = centerX + offsetX * scale;
    car.z = centerZ + offsetZ * scale;
    car.speed *= 0.72;
    hitBarrier = true;
  }

  const angle = Math.atan2(car.z / TRACK_RZ, car.x / TRACK_RX);
  const normalizedAngle = angle < 0 ? angle + Math.PI * 2 : angle;
  return { hitBarrier, normalizedAngle, boostActive };
}

export function updateLapProgress(state, normalizedAngle) {
  const prev = state.lastAngle;
  state.lastAngle = normalizedAngle;
  if (normalizedAngle > Math.PI * 0.85 && normalizedAngle < Math.PI * 1.25) {
    state.passedMidpoint = true;
  }
  if (state.passedMidpoint && prev > Math.PI * 1.6 && normalizedAngle < Math.PI * 0.4) {
    state.passedMidpoint = false;
    state.lap += 1;
    return true;
  }
  return false;
}
`
    );
    write(
      "game3d.js",
      `import * as THREE from "/api/ide/vendor/three.module.js";
import {
  TRACK_RX,
  TRACK_RZ,
  TRACK_HALF_WIDTH,
  TOTAL_LAPS,
  getTrackPoint,
  getTrackTangent,
  stepVehiclePhysics,
  updateLapProgress,
} from "./physics.mjs";

const canvas = document.getElementById("stage");
const speedEl = document.getElementById("speed");
const lapEl = document.getElementById("lap");
const bestLapEl = document.getElementById("bestLap");
const nitroEl = document.getElementById("nitro");
const rankEl = document.getElementById("rank");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlayDesc = document.getElementById("overlayDesc");
const startBtn = document.getElementById("startBtn");
const pauseBtn = document.getElementById("pauseBtn");
const restartBtn = document.getElementById("restartBtn");

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x040916);
scene.fog = new THREE.FogExp2(0x040916, 0.0055);

const camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.1, 450);

const hemiLight = new THREE.HemisphereLight(0x7dd3fc, 0x0f172a, 1.05);
scene.add(hemiLight);
const dirLight = new THREE.DirectionalLight(0xffffff, 1.35);
dirLight.position.set(45, 75, 30);
scene.add(dirLight);

// Ground plane
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(420, 420),
  new THREE.MeshStandardMaterial({ color: 0x07101f, roughness: 0.95 })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

// Build 3D Oval Track Ribbon + Neon Curbs + Pylons
const SEGMENTS = 128;
const roadPositions = [];
const roadIndices = [];
for (let i = 0; i <= SEGMENTS; i += 1) {
  const t = (i / SEGMENTS) * Math.PI * 2;
  const c = getTrackPoint(t);
  const tan = getTrackTangent(t);
  const nx = -tan.z;
  const nz = tan.x;
  const hw = TRACK_HALF_WIDTH + 0.6;
  roadPositions.push(c.x - nx * hw, 0.05, c.z - nz * hw);
  roadPositions.push(c.x + nx * hw, 0.05, c.z + nz * hw);
  if (i < SEGMENTS) {
    const base = i * 2;
    roadIndices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
}
const roadGeo = new THREE.BufferGeometry();
roadGeo.setAttribute("position", new THREE.Float32BufferAttribute(roadPositions, 3));
roadGeo.setIndex(roadIndices);
roadGeo.computeVertexNormals();
const roadMesh = new THREE.Mesh(
  roadGeo,
  new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.15, side: THREE.DoubleSide })
);
scene.add(roadMesh);

// Neon barrier posts around track
const pylonGeo = new THREE.BoxGeometry(0.45, 1.3, 0.45);
const pylonMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.9 });
for (let i = 0; i < 48; i += 1) {
  const t = (i / 48) * Math.PI * 2;
  const c = getTrackPoint(t);
  const tan = getTrackTangent(t);
  const nx = -tan.z;
  const nz = tan.x;
  for (const side of [-1, 1]) {
    const pylon = new THREE.Mesh(pylonGeo, pylonMat);
    pylon.position.set(c.x + nx * (TRACK_HALF_WIDTH + 1.2) * side, 0.65, c.z + nz * (TRACK_HALF_WIDTH + 1.2) * side);
    scene.add(pylon);
  }
}

// Start / Finish Gantry Arch
const startPt = getTrackPoint(0);
const gantryGroup = new THREE.Group();
const pillarGeo = new THREE.BoxGeometry(1.1, 8, 1.1);
const pillarMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0x38bdf8, emissiveIntensity: 0.4 });
const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
leftPillar.position.set(startPt.x - 10.5, 4, startPt.z);
const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
rightPillar.position.set(startPt.x + 10.5, 4, startPt.z);
const banner = new THREE.Mesh(
  new THREE.BoxGeometry(22.5, 1.6, 1.2),
  new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x38bdf8, emissiveIntensity: 0.7 })
);
banner.position.set(startPt.x, 8.2, startPt.z);
gantryGroup.add(leftPillar, rightPillar, banner);
scene.add(gantryGroup);

// Turbo Boost Pads
const boostPads = [Math.PI * 0.5, Math.PI * 1.0, Math.PI * 1.5].map((t) => {
  const pt = getTrackPoint(t);
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 0.12, 4.2),
    new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 1.2 })
  );
  mesh.position.set(pt.x, 0.11, pt.z);
  scene.add(mesh);
  return { x: pt.x, z: pt.z, mesh };
});

function createCarMesh(primaryColor) {
  const group = new THREE.Group();
  const wheels = [];
  const chassis = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.7, 4.3),
    new THREE.MeshStandardMaterial({ color: primaryColor, metalness: 0.55, roughness: 0.3 })
  );
  chassis.position.y = 0.65;
  group.add(chassis);

  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.55, 0.58, 2.0),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.85, roughness: 0.15 })
  );
  cabin.position.set(0, 1.2, -0.2);
  group.add(cabin);

  const spoiler = new THREE.Mesh(
    new THREE.BoxGeometry(2.0, 0.15, 0.55),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0 })
  );
  spoiler.position.set(0, 1.25, -1.85);
  group.add(spoiler);

  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.35, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
  for (const [wx, wz] of [[-1.12, 1.35], [1.12, 1.35], [-1.12, -1.35], [1.12, -1.35]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, 0.42, wz);
    group.add(w);
    wheels.push(w);
  }
  return { group, wheels };
}

const playerVisual = createCarMesh(0x38bdf8);
scene.add(playerVisual.group);

const rivals = [
  { angle: 0.1, laneOffset: -3.2, speed: 34, visual: createCarMesh(0xf43f5e) },
  { angle: 0.22, laneOffset: 3.4, speed: 37, visual: createCarMesh(0xf59e0b) },
  { angle: 0.36, laneOffset: 0.0, speed: 32, visual: createCarMesh(0xa855f7) },
];
for (const r of rivals) scene.add(r.visual.group);

const BEST_KEY = "aether_3d_racing_best_${projectId}";
let bestLapSec = Number(localStorage.getItem(BEST_KEY) || "0") || 0;
if (bestLapSec > 0) bestLapEl.textContent = bestLapSec.toFixed(1) + "s";

const keys = { w: false, s: false, a: false, d: false, space: false };
let gameState = {
  running: false,
  paused: false,
  finished: false,
  lap: 1,
  lastAngle: 0,
  passedMidpoint: false,
  lapStartMs: 0,
  car: { x: TRACK_RX, z: 0, heading: 0, speed: 0, nitro: 100 },
};

function resetRace(autoStart = true) {
  const startTan = getTrackTangent(0);
  const startHeading = Math.atan2(startTan.x, startTan.z);
  gameState = {
    running: autoStart,
    paused: false,
    finished: false,
    lap: 1,
    lastAngle: 0,
    passedMidpoint: false,
    lapStartMs: performance.now(),
    car: { x: TRACK_RX, z: 0, heading: startHeading, speed: 0, nitro: 100 },
  };
  rivals[0].angle = 0.08;
  rivals[1].angle = 0.16;
  rivals[2].angle = 0.25;
  overlay.classList.toggle("hidden", autoStart);
  pauseBtn.textContent = "Pause";
  lapEl.textContent = "1";
}

window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (k === "w" || k === "arrowup") keys.w = true;
  if (k === "s" || k === "arrowdown") keys.s = true;
  if (k === "a" || k === "arrowleft") keys.a = true;
  if (k === "d" || k === "arrowright") keys.d = true;
  if (k === " ") keys.space = true;
  if (k === "p" && gameState.running && !gameState.finished) togglePause();
});
window.addEventListener("keyup", (e) => {
  const k = e.key.toLowerCase();
  if (k === "w" || k === "arrowup") keys.w = false;
  if (k === "s" || k === "arrowdown") keys.s = false;
  if (k === "a" || k === "arrowleft") keys.a = false;
  if (k === "d" || k === "arrowright") keys.d = false;
  if (k === " ") keys.space = false;
});

function bindTouch(id, key) {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener("pointerdown", () => { keys[key] = true; });
  el.addEventListener("pointerup", () => { keys[key] = false; });
  el.addEventListener("pointerleave", () => { keys[key] = false; });
}
bindTouch("leftBtn", "a");
bindTouch("rightBtn", "d");
bindTouch("brakeBtn", "s");
bindTouch("boostBtn", "space");

function togglePause() {
  if (!gameState.running || gameState.finished) return;
  gameState.paused = !gameState.paused;
  pauseBtn.textContent = gameState.paused ? "Resume" : "Pause";
  if (gameState.paused) {
    overlayTitle.textContent = "Race Paused";
    overlayDesc.textContent = "Press Resume or P to jump back onto the circuit.";
    startBtn.textContent = "Resume Race";
    overlay.classList.remove("hidden");
  } else {
    overlay.classList.add("hidden");
  }
}

startBtn.addEventListener("click", () => {
  if (gameState.paused) togglePause();
  else resetRace(true);
});
pauseBtn.addEventListener("click", togglePause);
restartBtn.addEventListener("click", () => resetRace(true));

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let lastFrame = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  if (gameState.running && !gameState.paused && !gameState.finished) {
    const res = stepVehiclePhysics(
      gameState.car,
      {
        throttle: keys.w || keys.space ? 1 : 0,
        brake: keys.s ? 1 : 0,
        left: keys.a,
        right: keys.d,
        boost: keys.space,
      },
      dt
    );

    // Turbo pad check
    for (const pad of boostPads) {
      if (Math.hypot(gameState.car.x - pad.x, gameState.car.z - pad.z) < 4.5) {
        gameState.car.speed = Math.min(68, gameState.car.speed + 18 * dt);
        gameState.car.nitro = Math.min(100, gameState.car.nitro + 35 * dt);
      }
    }

    // Update rivals & collision check
    let aheadCount = 0;
    for (const r of rivals) {
      r.angle = (r.angle + (r.speed / TRACK_RX) * dt) % (Math.PI * 2);
      const pt = getTrackPoint(r.angle);
      const tan = getTrackTangent(r.angle);
      const rx = pt.x + -tan.z * r.laneOffset;
      const rz = pt.z + tan.x * r.laneOffset;
      r.visual.group.position.set(rx, 0, rz);
      r.visual.group.rotation.y = Math.atan2(tan.x, tan.z);
      if (Math.hypot(gameState.car.x - rx, gameState.car.z - rz) < 3.1) {
        gameState.car.speed *= 0.65;
      }
      if (r.angle > res.normalizedAngle && gameState.lap <= 1) aheadCount += 1;
    }
    rankEl.textContent = String(1 + aheadCount);

    const lapCompleted = updateLapProgress(gameState, res.normalizedAngle);
    if (lapCompleted) {
      const lapSec = (now - gameState.lapStartMs) / 1000;
      gameState.lapStartMs = now;
      if (bestLapSec === 0 || lapSec < bestLapSec) {
        bestLapSec = lapSec;
        localStorage.setItem(BEST_KEY, String(bestLapSec));
        bestLapEl.textContent = bestLapSec.toFixed(1) + "s";
      }
      if (gameState.lap > TOTAL_LAPS) {
        gameState.finished = true;
        gameState.running = false;
        overlayTitle.textContent = "Checkered Flag!";
        overlayDesc.textContent = "Completed 3 laps! Best lap: " + (bestLapSec > 0 ? bestLapSec.toFixed(1) + "s" : "--");
        startBtn.textContent = "Race Again";
        overlay.classList.remove("hidden");
      } else {
        lapEl.textContent = String(gameState.lap);
      }
    }
  }

  // Update player visual & chase camera
  playerVisual.group.position.set(gameState.car.x, 0, gameState.car.z);
  playerVisual.group.rotation.y = gameState.car.heading;
  for (const w of playerVisual.wheels) {
    w.rotation.x += gameState.car.speed * dt * 0.8;
  }

  const camDist = 9.5 + (Math.abs(gameState.car.speed) / 68) * 2.4;
  const targetCamX = gameState.car.x - Math.sin(gameState.car.heading) * camDist;
  const targetCamZ = gameState.car.z - Math.cos(gameState.car.heading) * camDist;
  camera.position.lerp(new THREE.Vector3(targetCamX, 4.4, targetCamZ), 0.14);
  camera.lookAt(
    gameState.car.x + Math.sin(gameState.car.heading) * 6,
    1.2,
    gameState.car.z + Math.cos(gameState.car.heading) * 6
  );

  speedEl.textContent = String(Math.round(Math.abs(gameState.car.speed) * 3.4));
  nitroEl.textContent = Math.round(gameState.car.nitro) + "%";

  renderer.render(scene, camera);
}

const auto = new URLSearchParams(location.search).get("autostart") === "1";
resetRace(auto);
requestAnimationFrame(animate);
`
    );
    write(
      "game.test.mjs",
      `import assert from "node:assert/strict";
import test from "node:test";
import { stepVehiclePhysics, updateLapProgress, TRACK_RX } from "./physics.mjs";

test("3D racing vehicle physics accelerates, steers, boosts nitro, and clamps track bounds", () => {
  const car = { x: TRACK_RX, z: 0, heading: 0, speed: 0, nitro: 100 };
  for (let i = 0; i < 20; i += 1) {
    stepVehiclePhysics(car, { throttle: 1, brake: 0, left: true, right: false, boost: true }, 0.04);
  }
  assert.ok(car.speed > 10, "car should accelerate");
  assert.ok(car.nitro < 100, "nitro should consume while boosting");
  assert.ok(car.heading > 0, "left steering should rotate heading");
});

test("3D racing lap progression increments after passing midpoint and crossing start line", () => {
  const state = { lap: 1, lastAngle: 0.1, passedMidpoint: false };
  assert.equal(updateLapProgress(state, Math.PI), false);
  assert.equal(state.passedMidpoint, true);
  state.lastAngle = Math.PI * 1.9;
  assert.equal(updateLapProgress(state, 0.08), true);
  assert.equal(state.lap, 2);
});
`
    );
  } else if (params.kind === "threejs-scene") {
    write(
      "index.html",
      `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>${title} — 3D Scene</title></head><body style="margin:0;overflow:hidden;background:#050811;color:#fff;font-family:system-ui"><div style="position:fixed;top:12px;left:12px;z-index:2;padding:8px 12px;background:rgba(10,16,32,.82);border:1px solid rgba(56,189,248,.35);border-radius:8px;font-size:12px"><strong>${title}</strong> — Three.js 3D Scene</div><canvas id="scene"></canvas><script type="module" src="scene.js"></script></body></html>`
    );
    write(
      "scene.js",
      `import * as THREE from "/api/ide/vendor/three.module.js";
const canvas = document.getElementById("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setSize(innerWidth, innerHeight);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050811);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 100);
camera.position.set(0, 2.2, 6);
scene.add(new THREE.AmbientLight(0x94a3b8, 0.9));
const key = new THREE.PointLight(0x38bdf8, 40, 30);
key.position.set(4, 5, 4);
scene.add(key);
const knot = new THREE.Mesh(
  new THREE.TorusKnotGeometry(1.1, 0.34, 128, 24),
  new THREE.MeshStandardMaterial({ color: "${accent}", metalness: 0.65, roughness: 0.25 })
);
scene.add(knot);
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
function loop(t) {
  knot.rotation.y = t * 0.0008;
  knot.rotation.x = t * 0.0004;
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
`
    );
    write(
      "scene.test.mjs",
      `import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("Three.js 3D scene files exist", () => {
  const js = fs.readFileSync(new URL("./scene.js", import.meta.url), "utf8");
  assert.match(js, /WebGLRenderer/);
});
`
    );
  } else if (params.kind === "story-world") {
    write(
      "world-bible.md",
      `# ${title}\n\n## Premise\n${prompt}\n\n## Factions & Key Entities\n- **Aether Syndicate**: Keepers of orbital telemetry.\n- **Horizon Guild**: Autonomous explorers & archivists.\n\n## Timeline\n- **Era I**: Founding of the unified orbital archive.\n- **Era II**: Discovery of cross-domain memory resonance.\n`
    );
    write(
      "world-data.json",
      JSON.stringify({ title, prompt, factions: ["Aether Syndicate", "Horizon Guild"], createdAt: new Date().toISOString() }, null, 2)
    );
    write(
      "index.html",
      `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>${title} — World Bible</title></head><body style="margin:0;padding:32px;background:#050811;color:#e2e8f0;font-family:system-ui;max-width:720px"><span style="color:${accent};font-size:12px;letter-spacing:.12em">STORY & WORLD STUDIO</span><h1>${title}</h1><p>${prompt}</p><ul><li>world-bible.md created in project</li><li>world-data.json structured entities ready</li></ul></body></html>`
    );
  } else {
    // website or webapp
    write(
      "index.html",
      `<!DOCTYPE html>\n<html lang="en">\n<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /><title>${title}</title><link rel="stylesheet" href="styles.css" /></head>\n<body>\n  <header class="top"><span>${title}</span><button id="ctaBtn">Launch Action</button></header>\n  <section class="hero">\n    <span class="tag">${params.kind.toUpperCase()} STUDIO</span>\n    <h1>${title}</h1>\n    <p>${prompt}</p>\n    <div id="output" class="panel">Interactive workspace initialized.</div>\n  </section>\n  <script src="app.js"></script>\n</body>\n</html>\n`
    );
    write(
      "styles.css",
      `:root{color-scheme:dark;font-family:Inter,system-ui,sans-serif} body{margin:0;background:#050811;color:#e6eefb} .top{display:flex;justify-content:space-between;align-items:center;padding:16px 24px;border-bottom:1px solid rgba(255,255,255,.08)} .hero{max-width:760px;margin:48px auto;padding:0 24px} .tag{font-size:11px;letter-spacing:.15em;color:${accent}} button{background:${accent};color:#04111d;border:0;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer} .panel{margin-top:20px;padding:16px;border:1px solid rgba(56,189,248,.25);border-radius:12px;background:#0b1222}`
    );
    write(
      "app.js",
      `const out=document.getElementById("output");let n=0;document.getElementById("ctaBtn")?.addEventListener("click",()=>{n+=1;if(out)out.textContent="Interactive action executed ("+n+"x) cleanly.";});\n`
    );
    write(
      "app.test.mjs",
      `import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("web project entry HTML exists", () => {
  const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(html, /<!DOCTYPE html>/i);
});
`
    );
  }

  write(
    "README.md",
    `# ${title}\n\nCreated with **AETHER Creation Studio** (\`${params.kind}\`).\n\nPrompt: ${prompt}\n\nFiles:\n${createdFiles.map((f) => `- \`${f}\``).join("\n")}\n`
  );

  const record: CreationAssetRecord = {
    id: `cr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    projectId,
    title,
    kind: params.kind,
    prompt,
    filesCreated: createdFiles,
    previewFile: createdFiles.includes("index.html") ? "index.html" : createdFiles[0],
    createdAt: Date.now(),
  };

  assetsStore.unshift(record);
  if (assetsStore.length > 80) assetsStore.length = 80;
  saveAssets();
  return record;
}
