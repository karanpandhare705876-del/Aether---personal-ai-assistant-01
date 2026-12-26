import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import JSZip from "jszip";

const execFileAsync = promisify(execFile);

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
  "PORTABILITY.md",
  "LICENSE",
  "THIRD_PARTY_NOTICES.md",
  "firebase-applet-config.json",
  "firebase-blueprint.json",
  "firestore.rules",
  "local-models.manifest.json",
  "public/sw.js",
  "public/manifest.webmanifest",
  "public/pwa-192x192.png",
  "public/pwa-512x512.png",
  "public/pwa-maskable-512x512.png",
  "public/apple-touch-icon.png",
];

const ALLOWED_DIRECTORIES = [
  "src",
  "server",
  "public/assets",
  "android-companion",
  "desktop",
  "laptop-agent",
  "scripts",
  ".github",
];

const BLOCKED_SEGMENTS = new Set([
  ".git",
  "node_modules",
  "dist",
  ".aether-data",
  ".aether-vault",
  ".aether-models",
  ".aether-runtime",
  ".aether-projects",
  ".DS_Store",
  "bun.lock",
]);

const REFERENCED_AISTUDIO_ASSETS = new Set([
  "public/assets/aistudio/file_0000000079e48210a6d1380db451365a_215df9ac.png",
  "public/assets/aistudio/1000099752-3840x5040_8b627bbc.png",
]);

function isSafeExportRelativePath(relPath: string): boolean {
  if (!relPath || relPath.includes("\0") || relPath.includes("\\")) return false;
  if (relPath.startsWith("/") || /^[a-zA-Z]:/.test(relPath)) return false;
  const normalized = relPath.replace(/\\/g, "/");
  const segments = normalized.split("/").filter(Boolean);
  if (segments.length === 0) return false;

  for (const seg of segments) {
    if (seg === "." || seg === "..") return false;
    if (BLOCKED_SEGMENTS.has(seg)) return false;
    if (seg.startsWith(".env") && seg !== ".env.example") return false;
    if (/\.(pem|key|p12|pfx|db|db-wal|db-shm|sqlite|sqlite3|gguf)$/i.test(seg)) return false;
  }
  // Exclude personal chat attachments / screen recordings under public/assets/aistudio/
  // except the specific bundled artwork files referenced by application code.
  if (
    normalized.startsWith("public/assets/aistudio/") &&
    !REFERENCED_AISTUDIO_ASSETS.has(normalized)
  ) {
    return false;
  }
  return true;
}

function isAllowedImportWritePath(relPath: string): boolean {
  if (!isSafeExportRelativePath(relPath)) return false;
  const normalized = relPath.replace(/\\/g, "/");
  if (ALLOWED_ROOT_FILES.includes(normalized)) return true;
  return ALLOWED_DIRECTORIES.some((dir) => normalized.startsWith(`${dir}/`));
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
    "Set `PORT=3000` and `NODE_ENV=production`. Set `GEMINI_API_KEY` (and optionally `AETHER_VAULT_SECRET`, `OPENAI_API_KEY`, `OLLAMA_BASE_URL`, or `LLAMA_CPP_BASE_URL`) securely via host environment variables or `.env` (never commit `.env` to Git).",
    "",
    "## 4. Portable API Configuration (Zero Secrets)",
    "- **Automatic across GitHub / ZIP / deploys**: backend API wiring, `firebase-applet-config.json`, `firestore.rules`, `.env.example`, and `.gitignore` secret guards.",
    "- **Automatic across logout / account switch (when signed in)**: user profile, memory, conversations, and character voice personas via Firestore hybrid sync.",
    "- **Must be set securely in each new environment**: `GEMINI_API_KEY` (required for Gemini chat, Live Voice, Streaming TTS, image/3D AI), optional `AETHER_VAULT_SECRET` (keeps third-party encrypted vault keys readable across deploys), and any optional third-party keys.",
    "- **Quick restore**: download `aether-api-config.json` from `GET /api/integrations/portable-config` (or Plugins & Integrations Hub), then restore it in the new environment via `POST /api/integrations/portable-config/restore` to recover enabled flags, models, endpoints, and permissions without exposing secrets.",
    "",
    '## 5. Android Companion / APK & Backend Portability',
    'Native Kotlin overlay source lives in `android-companion/`. Web builds also run inside Android WebView or Capacitor:',
    '- Set `VITE_API_BASE_URL` when hosting the frontend separately from the Express backend.',
    '- Set `AETHER_ANDROID_HOST_URL` (or `APP_URL`) before running `./android-companion/scripts/build-apk.sh` so the APK points directly to your hosted AETHER backend.',
    '- API keys (`GEMINI_API_KEY`, `OPENAI_API_KEY`, etc.) remain server-only in `.env` or runtime `.aether-vault/` and are never exported in client bundles or GitHub ZIP archives.',
    "",
    "## 6. Automation Ecosystem (Playwright + Laptop Agent + n8n)",
    "```bash",
    "npm run automation:doctor",
    "cd laptop-agent && npm install && node setup.mjs",
    "```",
    "- Heavy desktop/browser tools remain isolated inside `laptop-agent/` and server workers — never bundled into the mobile UI.",
    "- Run `node laptop-agent/aether-laptop-agent.mjs --server https://YOUR-AETHER-URL --pair XXXX-YYYY` once to pair your PC with persistent token storage.",
    "",
  ].join("\n");
}

export interface AetherExportManifest {
  ecosystem: "AETHER";
  companion: "AERIS";
  packageName: string;
  version: string;
  runtime: string;
  exportedAt: string;
  fileCount: number;
  enginesSupported: string[];
  secretsExcluded: true;
}

export async function buildFullGithubSourceZipBuffer(
  baseDir = process.cwd()
): Promise<{ buffer: Buffer; files: string[]; manifest: AetherExportManifest }> {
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

  let packageName = "aether-universal-intelligence";
  let version = "1.0.0";
  try {
    const pkgRaw = fs.readFileSync(path.join(rootDir, "package.json"), "utf8");
    const pkg = JSON.parse(pkgRaw) as { name?: string; version?: string };
    if (pkg.name) packageName = pkg.name;
    if (pkg.version) version = pkg.version;
  } catch {
    // Use defaults
  }

  const manifest: AetherExportManifest = {
    ecosystem: "AETHER",
    companion: "AERIS",
    packageName,
    version,
    runtime: "node>=22",
    exportedAt: new Date().toISOString(),
    fileCount: addedPaths.length + 2,
    enginesSupported: [
      "aether-neural-core",
      "playwright-browser-automation",
      "device-bridge",
      "laptop-agent",
      "android-companion",
      "ollama",
      "llama_cpp",
      "gemini",
      "openai",
      "anthropic",
    ],
    secretsExcluded: true,
  };

  zip.file(".aether-manifest.json", JSON.stringify(manifest, null, 2));
  addedPaths.push(".aether-manifest.json");

  zip.file("GITHUB_EXPORT_README.md", buildGithubExportReadme(addedPaths.length));
  addedPaths.push("GITHUB_EXPORT_README.md");

  const buffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  return { buffer, files: addedPaths, manifest };
}

export async function buildAndroidCompanionZipBuffer(
  baseDir = process.cwd()
): Promise<{ buffer: Buffer; files: string[] }> {
  const rootDir = path.resolve(baseDir);
  const zip = new JSZip();
  const addedPaths: string[] = [];

  collectFilesRecursively(rootDir, "android-companion", zip, addedPaths);
  const workflowRel = ".github/workflows/build-android-apk.yml";
  const workflowAbs = path.join(rootDir, workflowRel);
  if (fs.existsSync(workflowAbs) && fs.statSync(workflowAbs).isFile()) {
    zip.file(workflowRel, fs.readFileSync(workflowAbs));
    addedPaths.push(workflowRel);
  }

  const quickstart = [
    "# AETHER & AERIS Android Companion — Real APK Build Quickstart",
    "",
    "This ZIP contains the standalone Android Kotlin project with:",
    "- **AETHER Floating 3D Core** (`AetherOverlayService` + `hologram_core.html?companion=aether`)",
    "- **AERIS Floating 3D Hologram** (`AerisOverlayService` + `hologram_core.html?companion=aeris`)",
    "- Independent drag, edge-snap, expand/minimize, battery-save screen receiver, mic & accessibility bridge",
    "",
    "## Option 1: Build APK with Android Studio (Recommended)",
    "1. Unzip this file and open the `android-companion/` folder in **Android Studio**.",
    "2. Let Gradle sync (JDK 17 + Android SDK 34).",
    "3. Run **Build → Build Bundle(s) / APK(s) → Build APK(s)**.",
    "4. Install `app/build/outputs/apk/debug/app-debug.apk` on your Android phone.",
    "",
    "## Option 2: Build APK Automatically on GitHub (No PC Setup Needed)",
    "1. Push this repo/ZIP to GitHub.",
    "2. Open **Actions → Build AETHER & AERIS Android APK → Run workflow**.",
    "3. Download the compiled `aether-aeris-companion-debug-apk` artifact right on your phone!",
    "",
    "## Phone Permissions After Installing",
    "- Display over other apps (required for floating 3D AETHER & AERIS cores)",
    "- Microphone (for voice chat/commands)",
    "- Battery Optimization: Unrestricted (keeps floating companions alive)",
    "- Accessibility Service (optional, for controlling other apps)",
    "",
  ].join("\n");

  zip.file("ANDROID_APK_QUICKSTART.md", quickstart);
  addedPaths.push("ANDROID_APK_QUICKSTART.md");

  const buffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  return { buffer, files: addedPaths };
}

export function findCompiledAndroidApk(
  baseDir = process.cwd()
): { exists: true; absPath: string; fileName: string; sizeBytes: number } | { exists: false; reason: string } {
  const rootDir = path.resolve(baseDir);
  const candidates = [
    path.join(rootDir, ".aether-data", "releases", "aether-aeris-companion.apk"),
    path.join(rootDir, "android-companion", "app", "build", "outputs", "apk", "release", "app-release.apk"),
    path.join(rootDir, "android-companion", "app", "build", "outputs", "apk", "debug", "app-debug.apk"),
  ];
  for (const absPath of candidates) {
    if (fs.existsSync(absPath)) {
      const stat = fs.statSync(absPath);
      if (stat.isFile() && stat.size > 0) {
        return {
          exists: true,
          absPath,
          fileName: path.basename(absPath),
          sizeBytes: stat.size,
        };
      }
    }
  }
  return {
    exists: false,
    reason:
      "Android SDK / JDK 17 is not installed on this Linux server, so no compiled .apk can be built here. Download Option 1 (Complete Source Code ZIP), which includes the full android-companion/ Gradle project and .github/workflows/build-android-apk.yml to build the real installable APK via Android Studio or GitHub Actions.",
  };
}

export interface GitPortabilityStatus {
  gitInitialized: boolean;
  branch: string | null;
  lastCommit: string | null;
  dirtyCount: number;
  dirtyFiles: string[];
  essentialFilesPresent: Record<string, boolean>;
  gitignoreChecks: {
    hasEnvRule: boolean;
    hasNodeModulesRule: boolean;
    hasAetherDataRule: boolean;
    hasDistRule: boolean;
  };
  trackedSensitiveFiles: string[];
  safeForGithubPush: boolean;
  warnings: string[];
}

export async function inspectGitPortabilityStatus(
  baseDir = process.cwd()
): Promise<GitPortabilityStatus> {
  const rootDir = path.resolve(baseDir);
  const warnings: string[] = [];

  const requiredFiles = [
    "package.json",
    "server.ts",
    "index.html",
    "tsconfig.json",
    "vite.config.ts",
    ".env.example",
    ".gitignore",
    "README.md",
  ];
  const essentialFilesPresent: Record<string, boolean> = {};
  for (const rel of requiredFiles) {
    const present = fs.existsSync(path.join(rootDir, rel));
    essentialFilesPresent[rel] = present;
    if (!present) {
      warnings.push(`Missing essential portable file: ${rel}`);
    }
  }

  let gitignoreRaw = "";
  try {
    gitignoreRaw = fs.readFileSync(path.join(rootDir, ".gitignore"), "utf8");
  } catch {
    gitignoreRaw = "";
  }
  const gitignoreChecks = {
    hasEnvRule: /\.env/i.test(gitignoreRaw),
    hasNodeModulesRule: /node_modules/i.test(gitignoreRaw),
    hasAetherDataRule: /\.aether-data/i.test(gitignoreRaw),
    hasDistRule: /dist\b/i.test(gitignoreRaw),
  };
  if (!gitignoreChecks.hasEnvRule) warnings.push(".gitignore should ignore .env* secret files.");
  if (!gitignoreChecks.hasNodeModulesRule) warnings.push(".gitignore should ignore node_modules/.");
  if (!gitignoreChecks.hasAetherDataRule) warnings.push(".gitignore should ignore .aether-data/.");

  let gitInitialized = fs.existsSync(path.join(rootDir, ".git"));
  let branch: string | null = null;
  let lastCommit: string | null = null;
  let dirtyFiles: string[] = [];
  const trackedSensitiveFiles: string[] = [];

  if (gitInitialized) {
    try {
      const [branchRes, statusRes, logRes, lsRes] = await Promise.allSettled([
        execFileAsync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: rootDir, timeout: 3000 }),
        execFileAsync("git", ["status", "--porcelain"], { cwd: rootDir, timeout: 3000 }),
        execFileAsync("git", ["log", "-1", "--oneline"], { cwd: rootDir, timeout: 3000 }),
        execFileAsync("git", ["ls-files"], { cwd: rootDir, timeout: 3000 }),
      ]);

      if (branchRes.status === "fulfilled") {
        branch = branchRes.value.stdout.trim() || null;
      }
      if (statusRes.status === "fulfilled") {
        dirtyFiles = statusRes.value.stdout
          .split(/\r?\n/)
          .map((l) => l.trimEnd())
          .filter(Boolean)
          .slice(0, 60);
      }
      if (logRes.status === "fulfilled") {
        lastCommit = logRes.value.stdout.trim() || null;
      }
      if (lsRes.status === "fulfilled") {
        const tracked = lsRes.value.stdout.split(/\r?\n/).filter(Boolean);
        for (const f of tracked) {
          const base = path.posix.basename(f);
          if (
            (base.startsWith(".env") && base !== ".env.example") ||
            /\.(pem|key|p12|pfx)$/i.test(base) ||
            f.startsWith(".aether-data/") ||
            f.startsWith(".aether-vault/")
          ) {
            trackedSensitiveFiles.push(f);
          }
        }
      }
    } catch {
      gitInitialized = false;
      warnings.push("Git CLI unavailable in this container environment.");
    }
  } else {
    warnings.push("No .git repository directory present in this workspace; use 'Export GitHub Source ZIP' to initialize cleanly.");
  }

  if (trackedSensitiveFiles.length > 0) {
    warnings.push(
      `Sensitive files appear tracked by Git: ${trackedSensitiveFiles.join(", ")}`
    );
  }

  const allEssentialsOk = Object.values(essentialFilesPresent).every(Boolean);
  const safeForGithubPush =
    allEssentialsOk &&
    gitignoreChecks.hasEnvRule &&
    gitignoreChecks.hasNodeModulesRule &&
    gitignoreChecks.hasAetherDataRule &&
    trackedSensitiveFiles.length === 0;

  return {
    gitInitialized,
    branch,
    lastCommit,
    dirtyCount: dirtyFiles.length,
    dirtyFiles,
    essentialFilesPresent,
    gitignoreChecks,
    trackedSensitiveFiles,
    safeForGithubPush,
    warnings,
  };
}

export interface ProjectZipImportReport {
  ok: boolean;
  appliedRestore: boolean;
  fileCount: number;
  restoredCount: number;
  skippedSensitiveCount: number;
  backupDirectory: string | null;
  manifest: Partial<AetherExportManifest> | null;
  packageInfo: {
    name?: string;
    version?: string;
    dependenciesCount: number;
    hasReact: boolean;
    hasWebLlm: boolean;
    hasExpress: boolean;
  } | null;
  missingCoreFiles: string[];
  unsafeEntries: string[];
  sensitiveEntriesSkipped: string[];
  warnings: string[];
  errors: string[];
  rolledBack?: boolean;
  verification: {
    typecheckRan: boolean;
    typecheckPassed: boolean | null;
    summary: string;
  };
}

export function rollbackProjectImportBackup(
  rootDir: string,
  backupRoot: string,
  overwrittenFiles: string[],
  createdFiles: string[]
): void {
  for (const relPath of createdFiles) {
    const absTarget = path.resolve(rootDir, relPath);
    if (absTarget.startsWith(rootDir + path.sep) && fs.existsSync(absTarget)) {
      fs.unlinkSync(absTarget);
    }
  }
  for (const relPath of overwrittenFiles) {
    const absBackup = path.resolve(backupRoot, relPath);
    const absTarget = path.resolve(rootDir, relPath);
    if (
      absBackup.startsWith(backupRoot + path.sep) &&
      absTarget.startsWith(rootDir + path.sep) &&
      fs.existsSync(absBackup)
    ) {
      fs.mkdirSync(path.dirname(absTarget), { recursive: true });
      fs.copyFileSync(absBackup, absTarget);
    }
  }
}

export async function validateAndImportProjectZip(
  base64Zip: string,
  options?: {
    applyRestore?: boolean;
    runTypecheck?: boolean;
    rollbackOnFailure?: boolean;
    testSimulateFailureAfterFiles?: number;
  },
  baseDir = process.cwd()
): Promise<ProjectZipImportReport> {
  const rootDir = path.resolve(baseDir);
  const errors: string[] = [];
  const warnings: string[] = [];
  const unsafeEntries: string[] = [];
  const sensitiveEntriesSkipped: string[] = [];

  const cleanBase64 = base64Zip.replace(/^data:[^;]+;base64,/i, "").trim();
  if (!cleanBase64) {
    return {
      ok: false,
      appliedRestore: false,
      fileCount: 0,
      restoredCount: 0,
      skippedSensitiveCount: 0,
      backupDirectory: null,
      manifest: null,
      packageInfo: null,
      missingCoreFiles: [],
      unsafeEntries: [],
      sensitiveEntriesSkipped: [],
      warnings: [],
      errors: ["ZIP archive payload is empty."],
      verification: {
        typecheckRan: false,
        typecheckPassed: null,
        summary: "Validation failed before archive inspection.",
      },
    };
  }

  const rawBuffer = Buffer.from(cleanBase64, "base64");
  if (rawBuffer.length > 45 * 1024 * 1024) {
    return {
      ok: false,
      appliedRestore: false,
      fileCount: 0,
      restoredCount: 0,
      skippedSensitiveCount: 0,
      backupDirectory: null,
      manifest: null,
      packageInfo: null,
      missingCoreFiles: [],
      unsafeEntries: [],
      sensitiveEntriesSkipped: [],
      warnings: [],
      errors: ["ZIP archive exceeds 45 MB compressed safety limit."],
      verification: {
        typecheckRan: false,
        typecheckPassed: null,
        summary: "Rejected oversized archive.",
      },
    };
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(rawBuffer);
  } catch {
    return {
      ok: false,
      appliedRestore: false,
      fileCount: 0,
      restoredCount: 0,
      skippedSensitiveCount: 0,
      backupDirectory: null,
      manifest: null,
      packageInfo: null,
      missingCoreFiles: [],
      unsafeEntries: [],
      sensitiveEntriesSkipped: [],
      warnings: [],
      errors: ["Corrupted or invalid ZIP archive."],
      verification: {
        typecheckRan: false,
        typecheckPassed: null,
        summary: "Archive could not be opened.",
      },
    };
  }

  const entryPaths = Object.keys(zip.files);
  // Strip single common root wrapper folder if exported via GitHub ("repo-main/...")
  const nonDirEntries = entryPaths.filter((p) => !zip.files[p].dir);
  let sharedPrefix = "";
  if (nonDirEntries.length > 0) {
    const firstSeg = nonDirEntries[0].split("/")[0];
    if (
      firstSeg &&
      firstSeg !== "src" &&
      firstSeg !== "server" &&
      firstSeg !== "public" &&
      nonDirEntries.every((p) => p.startsWith(`${firstSeg}/`))
    ) {
      sharedPrefix = `${firstSeg}/`;
    }
  }

  const normalizedFiles = new Map<string, JSZip.JSZipObject>();
  for (const rawKey of entryPaths) {
    const obj = zip.files[rawKey];
    if (obj.dir) continue;

    const rawOriginalName =
      (obj as unknown as { unsafeOriginalName?: string }).unsafeOriginalName || rawKey;

    // Zip-Slip check BEFORE stripping prefix (checks both raw header name and normalized key)
    if (
      rawOriginalName.includes("..") ||
      rawOriginalName.includes("\\") ||
      rawOriginalName.includes("\0") ||
      rawOriginalName.startsWith("/") ||
      /^[a-zA-Z]:/.test(rawOriginalName) ||
      rawKey.includes("..") ||
      rawKey.includes("\\") ||
      rawKey.includes("\0") ||
      rawKey.startsWith("/") ||
      /^[a-zA-Z]:/.test(rawKey)
    ) {
      unsafeEntries.push(rawOriginalName);
      continue;
    }

    const rel = sharedPrefix ? rawKey.slice(sharedPrefix.length) : rawKey;
    if (!rel || rel.includes("..") || rel.startsWith("/")) {
      unsafeEntries.push(rawOriginalName);
      continue;
    }

    if (!isSafeExportRelativePath(rel)) {
      sensitiveEntriesSkipped.push(rel);
      continue;
    }

    normalizedFiles.set(rel, obj);
  }

  if (unsafeEntries.length > 0) {
    errors.push(
      `Rejected archive: detected unsafe path traversal entry (${unsafeEntries.slice(0, 3).join(", ")}).`
    );
  }

  if (sensitiveEntriesSkipped.length > 0) {
    warnings.push(
      `Skipped ${sensitiveEntriesSkipped.length} sensitive/runtime entries (${sensitiveEntriesSkipped.slice(0, 4).join(", ")}) to protect credentials and local data.`
    );
  }

  const requiredCore = ["package.json", "index.html", "server.ts", "tsconfig.json", "vite.config.ts"];
  const missingCoreFiles = requiredCore.filter((f) => !normalizedFiles.has(f));
  if (missingCoreFiles.length > 0) {
    errors.push(`Archive is missing required core AETHER files: ${missingCoreFiles.join(", ")}`);
  }

  let manifest: Partial<AetherExportManifest> | null = null;
  const manifestObj = normalizedFiles.get(".aether-manifest.json");
  if (manifestObj) {
    try {
      manifest = JSON.parse(await manifestObj.async("string")) as Partial<AetherExportManifest>;
    } catch {
      warnings.push(".aether-manifest.json exists but could not be parsed.");
    }
  }

  let packageInfo: ProjectZipImportReport["packageInfo"] = null;
  const pkgObj = normalizedFiles.get("package.json");
  if (pkgObj) {
    try {
      const pkg = JSON.parse(await pkgObj.async("string")) as {
        name?: string;
        version?: string;
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const deps = pkg.dependencies ?? {};
      packageInfo = {
        name: pkg.name,
        version: pkg.version,
        dependenciesCount: Object.keys(deps).length + Object.keys(pkg.devDependencies ?? {}).length,
        hasReact: Boolean(deps.react),
        hasWebLlm: Boolean(deps["@mlc-ai/web-llm"]),
        hasExpress: Boolean(deps.express),
      };
      if (!packageInfo.hasReact || !packageInfo.hasExpress) {
        warnings.push("Imported package.json does not list both react and express.");
      }
    } catch {
      errors.push("package.json in archive is invalid JSON.");
    }
  }

  let restoredCount = 0;
  let backupDirectory: string | null = null;
  let appliedRestore = false;
  let rolledBack = false;
  let backupRootAbs: string | null = null;
  const overwrittenFiles: string[] = [];
  const createdFiles: string[] = [];

  if (options?.applyRestore && errors.length === 0) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    backupRootAbs = path.resolve(rootDir, ".aether-data", "import-backups", stamp);
    fs.mkdirSync(backupRootAbs, { recursive: true });
    backupDirectory = path.relative(rootDir, backupRootAbs);

    try {
      for (const [relPath, zipObj] of normalizedFiles.entries()) {
        if (!isAllowedImportWritePath(relPath)) continue;
        if (
          typeof options.testSimulateFailureAfterFiles === "number" &&
          restoredCount >= options.testSimulateFailureAfterFiles
        ) {
          throw new Error(
            `Simulated restore interruption after ${restoredCount} file(s).`
          );
        }

        const targetAbs = path.resolve(rootDir, relPath);
        if (!targetAbs.startsWith(rootDir + path.sep)) {
          throw new Error(`Path confinement blocked restore for: ${relPath}`);
        }

        if (fs.existsSync(targetAbs) && fs.statSync(targetAbs).isFile()) {
          const backupAbs = path.resolve(backupRootAbs, relPath);
          if (backupAbs.startsWith(backupRootAbs + path.sep)) {
            fs.mkdirSync(path.dirname(backupAbs), { recursive: true });
            fs.copyFileSync(targetAbs, backupAbs);
            overwrittenFiles.push(relPath);
          }
        } else {
          createdFiles.push(relPath);
        }

        const fileBuf = await zipObj.async("nodebuffer");
        fs.mkdirSync(path.dirname(targetAbs), { recursive: true });
        fs.writeFileSync(targetAbs, fileBuf);
        restoredCount += 1;
      }
      appliedRestore = true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Restore failed unexpectedly.";
      errors.push(msg);
      if (options.rollbackOnFailure !== false && backupRootAbs) {
        rollbackProjectImportBackup(
          rootDir,
          backupRootAbs,
          overwrittenFiles,
          createdFiles
        );
        rolledBack = true;
        appliedRestore = false;
        restoredCount = 0;
        warnings.push(
          `Automatic rollback restored ${overwrittenFiles.length} pre-existing file(s) and cleaned ${createdFiles.length} partial file(s).`
        );
      }
    }
  }

  let verification: ProjectZipImportReport["verification"] = {
    typecheckRan: false,
    typecheckPassed: null,
    summary: rolledBack
      ? "Restore interrupted; automatic rollback cleanly restored previous workspace files."
      : appliedRestore
      ? `Restored ${restoredCount} verified files safely with rollback snapshot.`
      : errors.length === 0
      ? "Archive structure, path safety, and dependencies validated (dry run)."
      : "Archive validation failed.",
  };

  if (options?.runTypecheck && errors.length === 0) {
    try {
      await execFileAsync("npx", ["tsc", "--noEmit"], { cwd: rootDir, timeout: 25000 });
      verification = {
        typecheckRan: true,
        typecheckPassed: true,
        summary: "TypeScript verification passed cleanly after check.",
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Typecheck reported errors.";
      if (appliedRestore && options.rollbackOnFailure !== false && backupRootAbs) {
        rollbackProjectImportBackup(
          rootDir,
          backupRootAbs,
          overwrittenFiles,
          createdFiles
        );
        rolledBack = true;
        appliedRestore = false;
        restoredCount = 0;
        errors.push(`Post-import typecheck failed; workspace automatically rolled back: ${msg.slice(0, 180)}`);
      }
      verification = {
        typecheckRan: true,
        typecheckPassed: false,
        summary: rolledBack
          ? `TypeScript verification failed and changes were automatically rolled back.`
          : `TypeScript check returned issues: ${msg.slice(0, 220)}`,
      };
      warnings.push("Post-import typecheck reported diagnostics; review backup snapshot if needed.");
    }
  }

  return {
    ok: errors.length === 0,
    appliedRestore,
    rolledBack,
    fileCount: normalizedFiles.size,
    restoredCount,
    skippedSensitiveCount: sensitiveEntriesSkipped.length,
    backupDirectory,
    manifest,
    packageInfo,
    missingCoreFiles,
    unsafeEntries,
    sensitiveEntriesSkipped,
    warnings,
    errors,
    verification,
  };
}
