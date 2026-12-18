const canvas = document.getElementById("stage");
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
const BEST_KEY = "aether_2d_game_best_2d-arcade-game-uhx";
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
    emitParticles(state.crystal.x, state.crystal.y, "#38bdf8", 14);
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
  ctx.fillStyle = "#38bdf8";
  ctx.shadowColor = "#38bdf8";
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
    ctx.strokeStyle = "#38bdf8";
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
