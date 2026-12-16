import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";

const ALLOWED_ROOT_FILES = [
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "vite.config.ts",
  "index.html",
  "metadata.json",
  ".env.example",
  ".gitignore",
  "server.ts",
  "README.md",
];

const ALLOWED_DIRECTORIES = [
  "src",
  "server",
  "public/assets",
  "android-companion",
];

const BLOCKED_SEGMENTS = new Set([
  ".git",
  "node_modules",
  "dist",
  ".aether-data",
  ".aether-vault",
  ".aether-projects",
  ".DS_Store",
  "bun.lock",
]);

function isSafeExportRelativePath(relPath: string): boolean {
  const normalized = relPath.replace(/\\/g, "/");
  const segments = normalized.split("/").filter(Boolean);
  if (segments.length === 0) return false;

  for (const seg of segments) {
    if (BLOCKED_SEGMENTS.has(seg)) return false;
    if (seg.startsWith(".env") && seg !== ".env.example") return false;
    if (/\.(pem|key|p12|pfx)$/i.test(seg)) return false;
  }
  return true;
}

function collectFilesRecursively(
  rootDir: string,
  relDir: string,
  zip: JSZip,
  addedPaths: string[]
): void {
  const absDir = path.resolve(rootDir, relDir);
  if (!fs.existsSync(absDir)) return;
  const stat = fs.statSync(absDir);
  if (!stat.isDirectory()) return;

  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  for (const entry of entries) {
    const childRel = path.posix.join(relDir.replace(/\\/g, "/"), entry.name);
    if (!isSafeExportRelativePath(childRel)) continue;

    const childAbs = path.join(absDir, entry.name);
    if (entry.isSymbolicLink()) continue;

    if (entry.isDirectory()) {
      collectFilesRecursively(rootDir, childRel, zip, addedPaths);
    } else if (entry.isFile()) {
      const content = fs.readFileSync(childAbs);
      zip.file(childRel, content);
      addedPaths.push(childRel);
    }
  }
}

export function buildGithubExportReadme(fileCount: number): string {
  return [
    "# AETHER — Clean Source Export for GitHub & Cloud Deployment",
    "",
    `Exported ${fileCount} source files cleanly without API keys, local vaults, or runtime logs.`,
    "",
    "## 1. Local Setup",
    "```bash",
    "npm install",
    "cp .env.example .env",
    "npm run dev",
    "```",
    "The server listens on `http://localhost:3000`.",
    "",
    "## 2. Push to GitHub",
    "```bash",
    "git init",
    "git add .",
    'git commit -m "Initial AETHER ecosystem commit"',
    "git branch -M main",
    "git remote add origin https://github.com/<your-username>/<your-repo>.git",
    "git push -u origin main",
    "```",
    "",
    "## 3. Production Build & Hosting (Render / Railway / VPS)",
    "```bash",
    "npm run build",
    "npm start",
    "```",
    "Set `PORT=3000` and `NODE_ENV=production`. Optionally add `GEMINI_API_KEY` or `OPENAI_API_KEY` only if you want cloud model providers enabled; local math, algebra, Universal Knowledge DB, sandbox verification, and public web research work without paid API keys.",
    "",
    '## 4. Android Companion / APK & Backend Portability',
    'Native Kotlin overlay source lives in `android-companion/`. Web builds also run inside Android WebView or Capacitor:',
    '- Set `VITE_API_BASE_URL` when hosting the frontend separately from the Express backend.',
    '- Set `AETHER_ANDROID_HOST_URL` (or `APP_URL`) before running `./android-companion/scripts/build-apk.sh` so the APK points directly to your hosted AETHER backend.',
    '- API keys (`GEMINI_API_KEY`, `OPENAI_API_KEY`, etc.) remain server-only in `.env` or runtime `.aether-vault/` and are never exported in client bundles or GitHub ZIP archives.',
    "",
  ].join("\n");
}

export async function buildFullGithubSourceZipBuffer(
  baseDir = process.cwd()
): Promise<{ buffer: Buffer; files: string[] }> {
  const rootDir = path.resolve(baseDir);
  const zip = new JSZip();
  const addedPaths: string[] = [];

  for (const rootFile of ALLOWED_ROOT_FILES) {
    if (!isSafeExportRelativePath(rootFile)) continue;
    const absPath = path.join(rootDir, rootFile);
    if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
      zip.file(rootFile, fs.readFileSync(absPath));
      addedPaths.push(rootFile);
    }
  }

  for (const dirName of ALLOWED_DIRECTORIES) {
    collectFilesRecursively(rootDir, dirName, zip, addedPaths);
  }

  zip.file("GITHUB_EXPORT_README.md", buildGithubExportReadme(addedPaths.length));
  addedPaths.push("GITHUB_EXPORT_README.md");

  const buffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  return { buffer, files: addedPaths };
}
