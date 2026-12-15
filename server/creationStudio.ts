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
      `<!DOCTYPE html>\n<html lang="en">\n<head><meta charset="UTF-8" /><title>${title} — Game</title><link rel="stylesheet" href="styles.css" /></head>\n<body>\n  <main class="hud">\n    <div class="bar"><strong>${title}</strong><span id="score">Score: 0</span></div>\n    <canvas id="stage" width="520" height="320"></canvas>\n    <p class="hint">Move with Arrow keys or click/tap orbs to collect them.</p>\n  </main>\n  <script src="game.js"></script>\n</body>\n</html>\n`
    );
    write(
      "styles.css",
      `body{margin:0;min-height:100vh;display:grid;place-items:center;background:#050811;color:#e2e8f0;font-family:system-ui} .hud{border:1px solid rgba(56,189,248,.25);border-radius:14px;padding:16px;background:#0b1222} .bar{display:flex;justify-content:space-between;margin-bottom:10px} canvas{background:#020617;border-radius:10px;border:1px solid rgba(255,255,255,.08);display:block} .hint{font-size:12px;opacity:.7;margin:8px 0 0}`
    );
    write(
      "game.js",
      `const canvas=document.getElementById("stage");const ctx=canvas.getContext("2d");const scoreEl=document.getElementById("score");\nlet score=0;const player={x:260,y:160,r:14};let orb={x:120,y:90,r:10};\nconst keys={};window.addEventListener("keydown",e=>keys[e.key]=true);window.addEventListener("keyup",e=>keys[e.key]=false);\ncanvas.addEventListener("click",e=>{const r=canvas.getBoundingClientRect();player.x=e.clientX-r.left;player.y=e.clientY-r.top;});\nfunction loop(){\n  if(keys.ArrowLeft)player.x-=3.5;if(keys.ArrowRight)player.x+=3.5;\n  if(keys.ArrowUp)player.y-=3.5;if(keys.ArrowDown)player.y+=3.5;\n  player.x=Math.max(14,Math.min(506,player.x));player.y=Math.max(14,Math.min(306,player.y));\n  if(Math.hypot(player.x-orb.x,player.y-orb.y)<player.r+orb.r){\n    score+=10;scoreEl.textContent="Score: "+score;\n    orb={x:24+Math.random()*472,y:24+Math.random()*272,r:10};\n  }\n  ctx.clearRect(0,0,520,320);\n  ctx.fillStyle="${accent}";ctx.beginPath();ctx.arc(orb.x,orb.y,orb.r,0,Math.PI*2);ctx.fill();\n  ctx.fillStyle="#f8fafc";ctx.beginPath();ctx.arc(player.x,player.y,player.r,0,Math.PI*2);ctx.fill();\n  requestAnimationFrame(loop);\n}\nloop();\n`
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
