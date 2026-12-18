import fs from "node:fs";
import path from "node:path";
import { createIdeProject, getProjectRoot, listIdeProjects, writeIdeFile } from "./ideWorkspace.ts";

export type CreationKind =
  | "website"
  | "webapp"
  | "game"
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
  } else if (params.kind === "threejs-scene") {
    write(
      "index.html",
      `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>${title} — 3D Scene</title></head><body style="margin:0;overflow:hidden;background:#050811;color:#fff;font-family:system-ui"><div style="position:fixed;top:12px;left:12px;z-index:2;padding:8px 12px;background:rgba(10,16,32,.8);border:1px solid rgba(56,189,248,.3);border-radius:8px;font-size:12px"><strong>${title}</strong> — Interactive 3D Canvas</div><canvas id="scene"></canvas><script src="scene.js"></script></body></html>`
    );
    write(
      "scene.js",
      `const c=document.getElementById("scene");const ctx=c.getContext("2d");function resize(){c.width=innerWidth;c.height=innerHeight;}resize();addEventListener("resize",resize);\nlet a=0;function draw(){a+=0.015;ctx.fillStyle="#050811";ctx.fillRect(0,0,c.width,c.height);const cx=c.width/2,cy=c.height/2;\nfor(let i=0;i<24;i++){const t=a+i*0.26;const x=cx+Math.cos(t)*140*Math.cos(t*0.5);const y=cy+Math.sin(t)*90;ctx.fillStyle="${accent}";ctx.beginPath();ctx.arc(x,y,4+(i%4),0,Math.PI*2);ctx.fill();}\nrequestAnimationFrame(draw);}draw();\n`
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
