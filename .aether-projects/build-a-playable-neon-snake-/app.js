const canvas = document.getElementById("board");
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
