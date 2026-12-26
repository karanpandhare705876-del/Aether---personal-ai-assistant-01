import crypto from "node:crypto";
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getBrowserAutomationHealth } from "./browserAutomation.ts";
import { getNodeRedLogs, getNodeRedPackageInfo, getNodeRedStatus, startNodeRedEngine, stopNodeRedEngine } from "./nodeRedEngine.ts";
import { getMqttEngineLogs, getMqttEngineStatus, startMqttEngine, stopMqttEngine } from "./smartHomeMqttEngine.ts";
import { getActiveCronJobCount, getCronerPackageInfo, listLocalWorkflows, syncWorkflowCronJobs, stopAllWorkflowCronJobs } from "./localWorkflowEngine.ts";

export type LocalEngineId =
  | "node-red"
  | "aedes-mqtt"
  | "croner"
  | "playwright"
  | "aether-workflow"
  | "tesseract-ocr"
  | "sharp-vision"
  | "pixelmatch-diff"
  | "simple-git"
  | "ffmpeg-media"
  | "imagemagick"
  | "n8n"
  | "home-assistant"
  | "desktop-native"
  | "android-companion"
  | "browser-use"
  | "robotframework"
  | "skyvern"
  | "fuse-search"
  | "csv-parse"
  | "js-yaml"
  | "systeminformation"
  | "clipboardy"
  | "opencv-js";

export interface LocalEngineDescriptor {
  id: LocalEngineId;
  name: string;
  category: "workflow" | "browser" | "smart_home" | "scheduler" | "desktop" | "android" | "vision" | "coding" | "media";
  repository: string;
  license: string;
  licenseWarning?: string;
  installKind: "embedded" | "lazy_npm" | "lazy_python" | "builtin_adapter" | "system_binary" | "license_rejected";
  npmPackage?: string;
  systemBinary?: string;
  description: string;
  offlineCapable: boolean;
  estimatedSizeLabel: string;
  uiUrl?: string;
  dependencies: string[];
}

export interface LocalEngineStatus extends LocalEngineDescriptor {
  installed: boolean;
  enabled: boolean;
  running: boolean;
  version: string;
  diskUsageBytes: number;
  diskUsageMB: number;
  installInProgress: boolean;
  installError?: string;
  healthNote: string;
  supportsUninstall: boolean;
  canInstallHere: boolean;
  missingPrerequisites: string[];
}

export interface EngineManifestEntry {
  id: LocalEngineId;
  name: string;
  version: string;
  license: string;
  installKind: LocalEngineDescriptor["installKind"];
  installed: boolean;
  source: string;
  sha256: string | null;
  integrityStatus: "verified" | "missing" | "mismatch" | "excluded" | "optional";
  installedAt: string;
  lastVerifiedAt: string;
}

export interface EnginesManifest {
  schemaVersion: number;
  updatedAt: string;
  engines: Record<string, EngineManifestEntry>;
}

interface EngineManagerState {
  disabledIds: string[];
  installLogs: Record<string, Array<{ timestamp: number; level: string; message: string }>>;
}

const ENGINES_BASE_DIR = path.resolve(process.cwd(), ".aether-engines");
const installBusy = new Set<string>();
const installErrors = new Map<string, string>();
const runtimeLogs = new Map<string, Array<{ timestamp: number; level: string; message: string }>>();

const ENGINE_CATALOG: LocalEngineDescriptor[] = [
  {
    id: "node-red",
    name: "Node-RED Visual Flow Engine",
    category: "workflow",
    repository: "https://github.com/node-red/node-red",
    license: "Apache-2.0",
    installKind: "embedded",
    npmPackage: "node-red",
    description:
      "Full embedded Node-RED runtime and Visual Flow Editor mounted directly inside AETHER Express server (/engine/node-red). Zero external cloud or account required.",
    offlineCapable: true,
    estimatedSizeLabel: "~40 MB",
    uiUrl: "/engine/node-red/",
    dependencies: ["node >=22.9", "@node-red/runtime", "@node-red/editor-client"],
  },
  {
    id: "aedes-mqtt",
    name: "Aedes Local MQTT & Smart-Home Broker",
    category: "smart_home",
    repository: "https://github.com/moscajs/aedes",
    license: "MIT",
    installKind: "embedded",
    npmPackage: "aedes",
    description:
      "Embedded pure-JS MQTT 3.1.1/5.0 broker (127.0.0.1:1883) powering offline smart-home devices, sensors, scenes, and Home Assistant/ESP32/Tasmota compatibility.",
    offlineCapable: true,
    estimatedSizeLabel: "~0.2 MB",
    dependencies: ["node", "aedes"],
  },
  {
    id: "croner",
    name: "Croner Task Scheduler",
    category: "scheduler",
    repository: "https://github.com/Hexagon/croner",
    license: "MIT",
    installKind: "embedded",
    npmPackage: "croner",
    description:
      "Zero-dependency local cron expression & timezone scheduling engine running recurring automation tasks and local workflows in-process.",
    offlineCapable: true,
    estimatedSizeLabel: "~0.25 MB",
    dependencies: ["node >=18"],
  },
  {
    id: "playwright",
    name: "Playwright Browser Engine",
    category: "browser",
    repository: "https://github.com/microsoft/playwright",
    license: "Apache-2.0",
    installKind: "embedded",
    npmPackage: "playwright",
    description:
      "Multi-tab Chromium browser agent with isolated profiles, form automation, structured extraction, screenshots, SHA-256 download checks, and CAPTCHA/MFA pause.",
    offlineCapable: true,
    estimatedSizeLabel: "~5 MB pkg + Chromium",
    dependencies: ["playwright", "chromium"],
  },
  {
    id: "aether-workflow",
    name: "AETHER Native DAG Workflow Engine",
    category: "workflow",
    repository: "local://server/localWorkflowEngine.ts",
    license: "MIT (Original AETHER)",
    installKind: "builtin_adapter",
    description:
      "Offline JSON workflow runner uniting Playwright, Node-RED, MQTT Smart Home, safe file operations, conditions, transforms, and device bridge commands.",
    offlineCapable: true,
    estimatedSizeLabel: "Built-in",
    dependencies: ["node-red (optional)", "aedes-mqtt (optional)", "croner"],
  },
  {
    id: "tesseract-ocr",
    name: "Tesseract.js Local OCR Engine",
    category: "vision",
    repository: "https://github.com/naptha/tesseract.js",
    license: "Apache-2.0",
    installKind: "embedded",
    npmPackage: "tesseract.js",
    description:
      "Pure-JS/WASM offline OCR engine powering Visual Computer Understanding (Observe → OCR → Understand → Verify) with local cache in .aether-data/ocr-cache.",
    offlineCapable: true,
    estimatedSizeLabel: "~15 MB pkg + traineddata cache",
    dependencies: ["tesseract.js", "sharp"],
  },
  {
    id: "sharp-vision",
    name: "Sharp Image & Screenshot Processor",
    category: "vision",
    repository: "https://github.com/lovell/sharp",
    license: "Apache-2.0",
    installKind: "embedded",
    npmPackage: "sharp",
    description:
      "High-speed local image metadata inspection, normalization, and grayscale preprocessing for OCR and screenshot visual verification.",
    offlineCapable: true,
    estimatedSizeLabel: "~18 MB (native libvips)",
    dependencies: ["sharp"],
  },
  {
    id: "pixelmatch-diff",
    name: "Pixelmatch Visual Diff Verifier",
    category: "vision",
    repository: "https://github.com/mapbox/pixelmatch",
    license: "ISC",
    installKind: "embedded",
    npmPackage: "pixelmatch",
    description:
      "Fast perceptual pixel comparison engine verifying whether desktop, browser, or Android UI actually changed after an executed action.",
    offlineCapable: true,
    estimatedSizeLabel: "~0.2 MB",
    dependencies: ["pixelmatch", "pngjs", "sharp"],
  },
  {
    id: "simple-git",
    name: "simple-git Local Repository Manager",
    category: "coding",
    repository: "https://github.com/steveukx/git-js",
    license: "MIT",
    installKind: "embedded",
    npmPackage: "simple-git",
    description:
      "Local Git status, diff, branch, and commit-history engine wired directly into the Unified Coding Agent & Git Manager.",
    offlineCapable: true,
    estimatedSizeLabel: "~0.5 MB",
    dependencies: ["git (system binary)", "simple-git"],
  },
  {
    id: "ffmpeg-media",
    name: "FFmpeg Media Engine (Host Binary)",
    category: "media",
    repository: "https://github.com/FFmpeg/FFmpeg",
    license: "LGPL-2.1+ / GPL (host build)",
    installKind: "system_binary",
    systemBinary: "ffmpeg",
    description:
      "System-detected FFmpeg binary for screen recording frames, audio/video conversion, and media automation pipelines.",
    offlineCapable: true,
    estimatedSizeLabel: "Host system binary",
    dependencies: ["ffmpeg"],
  },
  {
    id: "imagemagick",
    name: "ImageMagick CLI (Host Binary)",
    category: "media",
    repository: "https://github.com/ImageMagick/ImageMagick",
    license: "ImageMagick License",
    installKind: "system_binary",
    systemBinary: "convert",
    description:
      "System-detected ImageMagick convert tool supporting advanced image transforms alongside Sharp.",
    offlineCapable: true,
    estimatedSizeLabel: "Host system binary",
    dependencies: ["convert (imagemagick)"],
  },
  {
    id: "n8n",
    name: "n8n Workflow Automation (Optional Lazy)",
    category: "workflow",
    repository: "https://github.com/n8n-io/n8n",
    license: "Sustainable Use License (fair-code)",
    licenseWarning:
      "n8n uses the Sustainable Use License (not standard MIT/Apache; .ee.* enterprise modules require an n8n Enterprise License). Installed only on demand into .aether-engines/n8n.",
    installKind: "lazy_npm",
    npmPackage: "n8n",
    description:
      "Full optional n8n local installation into .aether-engines/n8n when you explicitly need n8n community nodes locally. Runs self-hosted with no n8n Cloud account.",
    offlineCapable: true,
    estimatedSizeLabel: "~1.1 GB - 1.5 GB",
    dependencies: ["node >=22", "npm"],
  },
  {
    id: "home-assistant",
    name: "Home Assistant Core (Optional Lazy)",
    category: "smart_home",
    repository: "https://github.com/home-assistant/core",
    license: "Apache-2.0",
    installKind: "lazy_python",
    description:
      "Optional Python-based Home Assistant Core runtime for .aether-engines/home-assistant. Requires Python 3 + pip/venv on the host machine. Built-in Aedes MQTT engine already handles local smart-home devices offline.",
    offlineCapable: true,
    estimatedSizeLabel: "~800 MB - 1.2 GB",
    dependencies: ["python3", "python3-pip", "python3-venv"],
  },
  {
    id: "desktop-native",
    name: "Desktop GUI Control & nut.js Adapter",
    category: "desktop",
    repository: "https://github.com/nut-tree/nut.js",
    license: "Apache-2.0",
    installKind: "lazy_npm",
    npmPackage: "@nut-tree-fork/nut-js",
    description:
      "Cross-platform laptop agent (Windows/macOS/Linux) with optional lazy @nut-tree-fork/nut-js install plus OS-native tools (xdotool, wmctrl, AutoHotkey, AppleScript).",
    offlineCapable: true,
    estimatedSizeLabel: "~5 MB - 25 MB",
    dependencies: ["laptop-agent", "OS GUI (X11/Wayland/Win32/macOS)"],
  },
  {
    id: "android-companion",
    name: "Android Companion & Appium Adapter",
    category: "android",
    repository: "https://github.com/appium/appium",
    license: "Apache-2.0",
    installKind: "lazy_npm",
    npmPackage: "appium",
    description:
      "Built-in native Android Kotlin companion source (android-companion/) plus optional lazy Appium install for local device automation. Detects ADB & scrcpy when installed on host.",
    offlineCapable: true,
    estimatedSizeLabel: "~40 MB - 120 MB (Appium)",
    dependencies: ["android-companion APK", "adb (optional)", "scrcpy (optional)"],
  },
  {
    id: "browser-use",
    name: "Browser Use (Optional Python)",
    category: "browser",
    repository: "https://github.com/browser-use/browser-use",
    license: "MIT",
    installKind: "lazy_python",
    description:
      "Optional Python browser-agent library for hosts with python3-pip. Embedded Playwright already powers multi-tab automation directly.",
    offlineCapable: true,
    estimatedSizeLabel: "~44 MB repo + Python deps",
    dependencies: ["python3", "python3-pip"],
  },
  {
    id: "robotframework",
    name: "Robot Framework (Optional Python)",
    category: "workflow",
    repository: "https://github.com/robotframework/robotframework",
    license: "Apache-2.0",
    installKind: "lazy_python",
    description:
      "Optional Python keyword-driven acceptance testing framework for hosts with python3-pip.",
    offlineCapable: true,
    estimatedSizeLabel: "~175 MB repo + Python deps",
    dependencies: ["python3", "python3-pip"],
  },
  {
    id: "skyvern",
    name: "Skyvern (Excluded — AGPL-3.0)",
    category: "browser",
    repository: "https://github.com/Skyvern-AI/skyvern",
    license: "AGPL-3.0",
    licenseWarning:
      "Excluded under AETHER's commercial-clean permissive license policy (AGPL-3.0). Playwright + local Vision/OCR covers browser automation cleanly.",
    installKind: "license_rejected",
    description:
      "Listed for transparency only. Cannot be installed automatically due to AGPL-3.0 license policy.",
    offlineCapable: false,
    estimatedSizeLabel: "~695 MB repo (excluded)",
    dependencies: ["Excluded by license policy"],
  },
  {
    id: "fuse-search",
    name: "Fuse.js Fuzzy Search Engine",
    category: "coding",
    repository: "https://github.com/krisk/Fuse",
    license: "Apache-2.0",
    installKind: "embedded",
    npmPackage: "fuse.js",
    description:
      "Lightweight zero-dependency fuzzy search paired with SQLite FTS5 for unified knowledge, dataset, and UI lookup.",
    offlineCapable: true,
    estimatedSizeLabel: "~0.4 MB",
    dependencies: ["fuse.js"],
  },
  {
    id: "csv-parse",
    name: "csv-parse Dataset Parser",
    category: "coding",
    repository: "https://github.com/adaltas/node-csv",
    license: "MIT",
    installKind: "embedded",
    npmPackage: "csv-parse",
    description:
      "RFC-4180 streaming & sync CSV parser ingesting real open-source datasets into SQLite FTS5.",
    offlineCapable: true,
    estimatedSizeLabel: "~1.5 MB",
    dependencies: ["csv-parse"],
  },
  {
    id: "js-yaml",
    name: "js-yaml Parser",
    category: "coding",
    repository: "https://github.com/nodeca/js-yaml",
    license: "MIT",
    installKind: "embedded",
    npmPackage: "js-yaml",
    description:
      "YAML dataset and automation configuration parser for local offline ingestion.",
    offlineCapable: true,
    estimatedSizeLabel: "~1.6 MB",
    dependencies: ["js-yaml"],
  },
  {
    id: "systeminformation",
    name: "systeminformation Host Telemetry",
    category: "desktop",
    repository: "https://github.com/sebhildebrandt/systeminformation",
    license: "MIT",
    installKind: "embedded",
    npmPackage: "systeminformation",
    description:
      "Real cross-platform CPU, RAM, disk, battery, process, OS, and display telemetry powering the Computer Control Agent.",
    offlineCapable: true,
    estimatedSizeLabel: "~1.3 MB",
    dependencies: ["systeminformation"],
  },
  {
    id: "clipboardy",
    name: "clipboardy Cross-Platform Clipboard",
    category: "desktop",
    repository: "https://github.com/sindresorhus/clipboardy",
    license: "MIT",
    installKind: "embedded",
    npmPackage: "clipboardy",
    description:
      "Cross-platform clipboard adapter for desktop automation (gracefully reports headless container limitation when no display server is attached).",
    offlineCapable: true,
    estimatedSizeLabel: "~0.8 MB",
    dependencies: ["clipboardy"],
  },
  {
    id: "opencv-js",
    name: "OpenCV.js (Optional Lazy WASM)",
    category: "vision",
    repository: "https://github.com/TechStark/opencv-js",
    license: "Apache-2.0",
    installKind: "lazy_npm",
    npmPackage: "@techstark/opencv-js",
    description:
      "Optional lazy OpenCV WASM build (~14.7 MB) for advanced contour/template matching alongside built-in Sharp + Pixelmatch + UI region detector.",
    offlineCapable: true,
    estimatedSizeLabel: "~14.7 MB",
    dependencies: ["@techstark/opencv-js"],
  },
];

function getManagerStatePath(): string {
  const baseDir = path.resolve(process.env.AETHER_DATA_DIR?.trim() || ".aether-data");
  return path.join(baseDir, "local-engines-state.json");
}

function readManagerState(): EngineManagerState {
  const fp = getManagerStatePath();
  try {
    if (!fs.existsSync(fp)) return { disabledIds: [], installLogs: {} };
    const raw = JSON.parse(fs.readFileSync(fp, "utf8")) as Partial<EngineManagerState>;
    return {
      disabledIds: Array.isArray(raw.disabledIds) ? raw.disabledIds : [],
      installLogs: raw.installLogs && typeof raw.installLogs === "object" ? raw.installLogs : {},
    };
  } catch {
    return { disabledIds: [], installLogs: {} };
  }
}

function writeManagerState(state: EngineManagerState): void {
  const fp = getManagerStatePath();
  const dir = path.dirname(fp);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(fp, JSON.stringify(state, null, 2), "utf8");
}

function pushEngineLog(id: string, level: "info" | "warn" | "error", message: string): void {
  const list = runtimeLogs.get(id) || [];
  list.push({ timestamp: Date.now(), level, message: String(message).slice(0, 500) });
  if (list.length > 100) list.splice(0, list.length - 100);
  runtimeLogs.set(id, list);
}

function getSafeEngineDir(engineId: LocalEngineId): string {
  const resolved = path.resolve(ENGINES_BASE_DIR, engineId);
  if (!resolved.startsWith(ENGINES_BASE_DIR + path.sep)) {
    throw new Error("Invalid engine directory path.");
  }
  return resolved;
}

const dirSizeCache = new Map<string, { bytes: number; computedAt: number }>();

function computeDirectoryBytes(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  const cached = dirSizeCache.get(dirPath);
  if (cached && Date.now() - cached.computedAt < 15_000) return cached.bytes;

  let total = 0;
  const stack: string[] = [dirPath];
  let visited = 0;
  while (stack.length > 0 && visited < 15_000) {
    const current = stack.pop()!;
    visited += 1;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        try {
          total += fs.statSync(full).size;
        } catch {
          // ignore race
        }
      }
    }
  }
  dirSizeCache.set(dirPath, { bytes: total, computedAt: Date.now() });
  return total;
}

function hasCommand(cmd: string): boolean {
  try {
    execFileSync("which", [cmd], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function resolveCommandPath(cmd: string): string | null {
  try {
    const out = execFileSync("which", [cmd], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return out ? out.split(/\r?\n/)[0] : null;
  } catch {
    return null;
  }
}

function readPkgJson(pkgName: string): { version?: string; license?: string; path: string } | null {
  try {
    const pkgPath = path.resolve(process.cwd(), "node_modules", pkgName, "package.json");
    if (!fs.existsSync(pkgPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as { version?: string; license?: string };
    return { version: parsed.version, license: parsed.license, path: pkgPath };
  } catch {
    return null;
  }
}

function computeFileSha256(filePath: string): string | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const content = fs.readFileSync(filePath);
    return crypto.createHash("sha256").update(content).digest("hex");
  } catch {
    return null;
  }
}

function computeStringSha256(text: string): string {
  return crypto.createHash("sha256").update(text).digest("hex");
}

function getManifestPath(): string {
  const baseDir = path.resolve(process.env.AETHER_DATA_DIR?.trim() || ".aether-data");
  return path.join(baseDir, "config", "engines-manifest.json");
}

function readManifestFile(): EnginesManifest {
  const fp = getManifestPath();
  try {
    if (!fs.existsSync(fp)) {
      return { schemaVersion: 1, updatedAt: new Date().toISOString(), engines: {} };
    }
    const raw = JSON.parse(fs.readFileSync(fp, "utf8")) as Partial<EnginesManifest>;
    return {
      schemaVersion: 1,
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : new Date().toISOString(),
      engines: raw.engines && typeof raw.engines === "object" ? raw.engines : {},
    };
  } catch {
    return { schemaVersion: 1, updatedAt: new Date().toISOString(), engines: {} };
  }
}

function writeManifestFile(manifest: EnginesManifest): void {
  const fp = getManifestPath();
  const dir = path.dirname(fp);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  manifest.updatedAt = new Date().toISOString();
  fs.writeFileSync(fp, JSON.stringify(manifest, null, 2), "utf8");
}

function computeEngineChecksum(desc: LocalEngineDescriptor): { source: string; sha256: string | null } {
  if (desc.installKind === "embedded" && desc.npmPackage) {
    const pkgPath = path.resolve(process.cwd(), "node_modules", desc.npmPackage, "package.json");
    return { source: pkgPath, sha256: computeFileSha256(pkgPath) };
  }
  if (desc.installKind === "builtin_adapter") {
    const wfPath = path.resolve(process.cwd(), "server", "localWorkflowEngine.ts");
    return { source: wfPath, sha256: computeFileSha256(wfPath) };
  }
  if (desc.installKind === "system_binary" && desc.systemBinary) {
    const binPath = resolveCommandPath(desc.systemBinary);
    if (!binPath) return { source: desc.systemBinary, sha256: null };
    try {
      const st = fs.statSync(binPath);
      return { source: binPath, sha256: computeStringSha256(`${binPath}:${st.size}:${st.mtimeMs}`) };
    } catch {
      return { source: binPath, sha256: null };
    }
  }
  if (desc.installKind === "lazy_npm" && desc.npmPackage) {
    const lazyPkg = path.join(getSafeEngineDir(desc.id), "node_modules", desc.npmPackage, "package.json");
    return { source: lazyPkg, sha256: computeFileSha256(lazyPkg) };
  }
  return { source: desc.repository, sha256: null };
}

function syncEnginesManifest(statuses: LocalEngineStatus[]): EnginesManifest {
  const existing = readManifestFile();
  const now = new Date().toISOString();
  for (const st of statuses) {
    const prev = existing.engines[st.id];
    const { source, sha256 } = computeEngineChecksum(st);
    let integrityStatus: EngineManifestEntry["integrityStatus"] = "optional";
    if (st.installKind === "license_rejected") {
      integrityStatus = "excluded";
    } else if (st.installed) {
      if (sha256) {
        integrityStatus = prev?.sha256 && prev.sha256 !== sha256 ? "mismatch" : "verified";
      } else {
        integrityStatus = "missing";
      }
    }
    existing.engines[st.id] = {
      id: st.id,
      name: st.name,
      version: st.version,
      license: st.license,
      installKind: st.installKind,
      installed: st.installed,
      source,
      sha256,
      integrityStatus,
      installedAt: prev?.installedAt || (st.installed ? now : ""),
      lastVerifiedAt: now,
    };
  }
  writeManifestFile(existing);
  return existing;
}

function hasPythonPip(): boolean {
  try {
    execFileSync("python3", ["-m", "pip", "--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function readLazyNpmVersion(engineId: LocalEngineId, pkgName: string): string | null {
  try {
    const pkgJson = path.join(getSafeEngineDir(engineId), "node_modules", pkgName, "package.json");
    if (!fs.existsSync(pkgJson)) return null;
    const parsed = JSON.parse(fs.readFileSync(pkgJson, "utf8")) as { version?: string };
    return parsed.version || "installed";
  } catch {
    return null;
  }
}

function isDisabled(id: LocalEngineId): boolean {
  return readManagerState().disabledIds.includes(id);
}

export async function getAllLocalEngineStatuses(): Promise<{
  engines: LocalEngineStatus[];
  storage: {
    enginesDir: string;
    totalManagedBytes: number;
    totalManagedMB: number;
    dataDirMB: number;
    systemTotalMemMB: number;
    systemFreeMemMB: number;
    processRssMB: number;
    cpuCount: number;
    platform: string;
    nodeVersion: string;
  };
}> {
  const browserHealth = await getBrowserAutomationHealth();
  const nodeRed = getNodeRedStatus();
  const mqtt = getMqttEngineStatus();
  const cronerPkg = getCronerPackageInfo();
  const pipAvailable = hasPythonPip();
  const pythonAvailable = hasCommand("python3");
  const xdotoolAvailable = hasCommand("xdotool") || hasCommand("ydotool");
  const adbAvailable = hasCommand("adb");
  const scrcpyAvailable = hasCommand("scrcpy");
  const state = readManagerState();

  const engines: LocalEngineStatus[] = ENGINE_CATALOG.map((desc) => {
    const enabled = !state.disabledIds.includes(desc.id);
    const inProgress = installBusy.has(desc.id);
    const errMsg = installErrors.get(desc.id);

    if (desc.id === "node-red") {
      const bytes =
        computeDirectoryBytes(path.resolve("node_modules", "node-red")) +
        computeDirectoryBytes(path.resolve("node_modules", "@node-red"));
      return {
        ...desc,
        installed: nodeRed.installed,
        enabled,
        running: nodeRed.running,
        version: nodeRed.version,
        diskUsageBytes: bytes,
        diskUsageMB: Math.round((bytes / (1024 * 1024)) * 100) / 100,
        installInProgress: false,
        installError: nodeRed.lastError || undefined,
        healthNote: nodeRed.running
          ? `Running locally (${nodeRed.flowCount} tab(s), ${nodeRed.nodeCount} node(s)) at ${nodeRed.adminUrl}`
          : nodeRed.mounted
          ? "Mounted & stopped (enable to start)"
          : "Installed; waiting for server mount",
        supportsUninstall: false,
        canInstallHere: false,
        missingPrerequisites: [],
      };
    }

    if (desc.id === "aedes-mqtt") {
      const bytes = computeDirectoryBytes(path.resolve("node_modules", "aedes"));
      return {
        ...desc,
        installed: mqtt.installed,
        enabled,
        running: mqtt.running,
        version: mqtt.version,
        diskUsageBytes: bytes,
        diskUsageMB: Math.round((bytes / (1024 * 1024)) * 100) / 100,
        installInProgress: false,
        installError: mqtt.lastError || undefined,
        healthNote: mqtt.running
          ? `Listening mqtt://${mqtt.host}:${mqtt.port} (${mqtt.entitiesCount} entities, ${mqtt.messagesProcessed} msgs)`
          : "Stopped",
        supportsUninstall: false,
        canInstallHere: false,
        missingPrerequisites: [],
      };
    }

    if (desc.id === "croner") {
      const bytes = computeDirectoryBytes(path.resolve("node_modules", "croner"));
      const activeJobs = getActiveCronJobCount();
      return {
        ...desc,
        installed: cronerPkg.installed,
        enabled,
        running: cronerPkg.installed && enabled,
        version: cronerPkg.version,
        diskUsageBytes: bytes,
        diskUsageMB: Math.round((bytes / (1024 * 1024)) * 100) / 100,
        installInProgress: false,
        healthNote: `Active cron jobs: ${activeJobs}`,
        supportsUninstall: false,
        canInstallHere: false,
        missingPrerequisites: [],
      };
    }

    if (desc.id === "playwright") {
      const bytes = computeDirectoryBytes(path.resolve("node_modules", "playwright"));
      const pkg = readPkgJson("playwright");
      return {
        ...desc,
        installed: browserHealth.playwrightInstalled,
        enabled,
        running: browserHealth.chromiumAvailable && enabled,
        version: pkg?.version || (browserHealth.playwrightInstalled ? "installed" : "unknown"),
        diskUsageBytes: bytes,
        diskUsageMB: Math.round((bytes / (1024 * 1024)) * 100) / 100,
        installInProgress: false,
        installError: browserHealth.lastError || undefined,
        healthNote: browserHealth.chromiumAvailable
          ? `Chromium ready (${browserHealth.artifactCount} artifacts, ${browserHealth.profileCount} profiles)`
          : "Chromium binary missing",
        supportsUninstall: false,
        canInstallHere: false,
        missingPrerequisites: browserHealth.chromiumAvailable ? [] : ["chromium"],
      };
    }

    if (desc.id === "aether-workflow") {
      const wfs = listLocalWorkflows();
      return {
        ...desc,
        installed: true,
        enabled,
        running: enabled,
        version: "1.0.0",
        diskUsageBytes: 0,
        diskUsageMB: 0,
        installInProgress: false,
        healthNote: `${wfs.length} local workflow(s) configured (offline DAG runner)`,
        supportsUninstall: false,
        canInstallHere: false,
        missingPrerequisites: [],
      };
    }

    if (
      desc.id === "tesseract-ocr" ||
      desc.id === "sharp-vision" ||
      desc.id === "pixelmatch-diff" ||
      desc.id === "simple-git" ||
      desc.id === "fuse-search" ||
      desc.id === "csv-parse" ||
      desc.id === "js-yaml" ||
      desc.id === "systeminformation" ||
      desc.id === "clipboardy"
    ) {
      const pkgName = desc.npmPackage!;
      const pkg = readPkgJson(pkgName);
      const bytes = computeDirectoryBytes(path.resolve("node_modules", pkgName));
      const installed = Boolean(pkg);
      const missing: string[] = [];
      if (desc.id === "simple-git" && !hasCommand("git")) {
        missing.push("git (host binary)");
      }
      return {
        ...desc,
        installed,
        enabled,
        running: installed && enabled && missing.length === 0,
        version: pkg?.version || "not-installed",
        diskUsageBytes: bytes,
        diskUsageMB: Math.round((bytes / (1024 * 1024)) * 100) / 100,
        installInProgress: false,
        healthNote: installed
          ? desc.id === "simple-git"
            ? `Local Git integration ready (${resolveCommandPath("git") || "git missing"}).`
            : `Embedded locally (${pkgName}@${pkg?.version || "installed"}).`
          : `Package ${pkgName} not installed.`,
        supportsUninstall: false,
        canInstallHere: false,
        missingPrerequisites: missing,
      };
    }

    if (desc.installKind === "system_binary" && desc.systemBinary) {
      const binPath = resolveCommandPath(desc.systemBinary);
      const installed = Boolean(binPath);
      return {
        ...desc,
        installed,
        enabled,
        running: installed && enabled,
        version: installed ? "host-binary" : "not-found",
        diskUsageBytes: 0,
        diskUsageMB: 0,
        installInProgress: false,
        healthNote: installed
          ? `Detected host binary at ${binPath}`
          : `${desc.systemBinary} not found on host PATH.`,
        supportsUninstall: false,
        canInstallHere: false,
        missingPrerequisites: installed ? [] : [desc.systemBinary],
      };
    }

    if (desc.installKind === "license_rejected") {
      return {
        ...desc,
        installed: false,
        enabled: false,
        running: false,
        version: "excluded",
        diskUsageBytes: 0,
        diskUsageMB: 0,
        installInProgress: false,
        healthNote: "Excluded by permissive license policy (AGPL-3.0).",
        supportsUninstall: false,
        canInstallHere: false,
        missingPrerequisites: ["AGPL-3.0 license policy restriction"],
      };
    }

    if (desc.id === "browser-use" || desc.id === "robotframework") {
      const dir = getSafeEngineDir(desc.id);
      const installed = fs.existsSync(path.join(dir, "venv"));
      const bytes = computeDirectoryBytes(dir);
      const missing: string[] = [];
      if (!pythonAvailable) missing.push("python3");
      if (!pipAvailable) missing.push("python3-pip / ensurepip");
      return {
        ...desc,
        installed,
        enabled,
        running: false,
        version: installed ? "installed" : "not-installed",
        diskUsageBytes: bytes,
        diskUsageMB: Math.round((bytes / (1024 * 1024)) * 100) / 100,
        installInProgress: inProgress,
        installError: errMsg,
        healthNote: installed
          ? `Installed locally in .aether-engines/${desc.id}/venv.`
          : missing.length > 0
          ? `Missing host prerequisite: ${missing.join(", ")}.`
          : "Ready for optional Python venv installation.",
        supportsUninstall: installed,
        canInstallHere: missing.length === 0,
        missingPrerequisites: missing,
      };
    }

    if (desc.id === "opencv-js") {
      const dir = getSafeEngineDir("opencv-js");
      const ver = readLazyNpmVersion("opencv-js", "@techstark/opencv-js");
      const bytes = computeDirectoryBytes(dir);
      return {
        ...desc,
        installed: Boolean(ver),
        enabled,
        running: Boolean(ver) && enabled,
        version: ver || "not-installed",
        diskUsageBytes: bytes,
        diskUsageMB: Math.round((bytes / (1024 * 1024)) * 100) / 100,
        installInProgress: inProgress,
        installError: errMsg,
        healthNote: ver
          ? `OpenCV.js v${ver} installed locally in .aether-engines/opencv-js.`
          : "Optional lazy install (built-in Sharp + Pixelmatch + UI element detector already active).",
        supportsUninstall: Boolean(ver),
        canInstallHere: true,
        missingPrerequisites: [],
      };
    }

    if (desc.id === "n8n") {
      const dir = getSafeEngineDir("n8n");
      const ver = readLazyNpmVersion("n8n", "n8n");
      const bytes = computeDirectoryBytes(dir);
      return {
        ...desc,
        installed: Boolean(ver),
        enabled,
        running: false,
        version: ver || "not-installed",
        diskUsageBytes: bytes,
        diskUsageMB: Math.round((bytes / (1024 * 1024)) * 100) / 100,
        installInProgress: inProgress,
        installError: errMsg,
        healthNote: ver
          ? `Installed locally in .aether-engines/n8n (v${ver}).`
          : "Optional lazy install (Node-RED & AETHER Local Workflows already active).",
        supportsUninstall: Boolean(ver),
        canInstallHere: true,
        missingPrerequisites: [],
      };
    }

    if (desc.id === "home-assistant") {
      const dir = getSafeEngineDir("home-assistant");
      const venvHass = path.join(dir, "venv", "bin", "hass");
      const installed = fs.existsSync(venvHass);
      const bytes = computeDirectoryBytes(dir);
      const missing: string[] = [];
      if (!pythonAvailable) missing.push("python3");
      if (!pipAvailable) missing.push("python3-pip / ensurepip");
      return {
        ...desc,
        installed,
        enabled,
        running: false,
        version: installed ? "installed" : "not-installed",
        diskUsageBytes: bytes,
        diskUsageMB: Math.round((bytes / (1024 * 1024)) * 100) / 100,
        installInProgress: inProgress,
        installError: errMsg,
        healthNote: installed
          ? "Home Assistant venv ready inside .aether-engines/home-assistant."
          : missing.length > 0
          ? `Missing host prerequisite: ${missing.join(", ")}. Built-in Aedes MQTT handles offline smart-home devices now.`
          : "Ready for optional Python venv installation.",
        supportsUninstall: installed,
        canInstallHere: missing.length === 0,
        missingPrerequisites: missing,
      };
    }

    if (desc.id === "desktop-native") {
      const dir = getSafeEngineDir("desktop-native");
      const ver = readLazyNpmVersion("desktop-native", "@nut-tree-fork/nut-js");
      const bytes = computeDirectoryBytes(path.resolve("laptop-agent")) + computeDirectoryBytes(dir);
      const missing = xdotoolAvailable || process.platform !== "linux" ? [] : ["X11/Wayland GUI & xdotool/ydotool"];
      return {
        ...desc,
        installed: true,
        enabled,
        running: xdotoolAvailable && enabled,
        version: ver ? `agent-v2 + nut.js@${ver}` : "agent-v2",
        diskUsageBytes: bytes,
        diskUsageMB: Math.round((bytes / (1024 * 1024)) * 100) / 100,
        installInProgress: inProgress,
        installError: errMsg,
        healthNote:
          missing.length > 0
            ? "Laptop Agent v2 ready for download; current headless container has no desktop display."
            : "OS desktop controls detected locally.",
        supportsUninstall: Boolean(ver),
        canInstallHere: true,
        missingPrerequisites: missing,
      };
    }

    // android-companion
    const dir = getSafeEngineDir("android-companion");
    const ver = readLazyNpmVersion("android-companion", "appium");
    const bytes = computeDirectoryBytes(path.resolve("android-companion")) + computeDirectoryBytes(dir);
    const missing: string[] = [];
    if (!adbAvailable) missing.push("adb (host/PC)");
    if (!scrcpyAvailable) missing.push("scrcpy (optional)");
    return {
      ...desc,
      installed: fs.existsSync(path.resolve("android-companion")),
      enabled,
      running: adbAvailable && enabled,
      version: ver ? `kotlin-src + appium@${ver}` : "kotlin-src",
      diskUsageBytes: bytes,
      diskUsageMB: Math.round((bytes / (1024 * 1024)) * 100) / 100,
      installInProgress: inProgress,
      installError: errMsg,
      healthNote: ver
        ? `Kotlin companion source ready + Appium v${ver} installed locally.`
        : "Android Companion Kotlin source ready; Appium can be lazy-installed if needed.",
      supportsUninstall: Boolean(ver),
      canInstallHere: true,
      missingPrerequisites: missing,
    };
  });

  const dataDir = path.resolve(process.env.AETHER_DATA_DIR?.trim() || ".aether-data");
  const totalManagedBytes = engines.reduce((sum, e) => sum + e.diskUsageBytes, 0);
  const dataDirBytes = computeDirectoryBytes(dataDir);
  const mem = process.memoryUsage();
  // Persist manifest cleanly on status inspection
  try {
    syncEnginesManifest(engines);
  } catch {
    // non-fatal
  }

  return {
    engines,
    storage: {
      enginesDir: ENGINES_BASE_DIR,
      totalManagedBytes,
      totalManagedMB: Math.round((totalManagedBytes / (1024 * 1024)) * 100) / 100,
      dataDirMB: Math.round((dataDirBytes / (1024 * 1024)) * 100) / 100,
      systemTotalMemMB: Math.round(os.totalmem() / (1024 * 1024)),
      systemFreeMemMB: Math.round(os.freemem() / (1024 * 1024)),
      processRssMB: Math.round(mem.rss / (1024 * 1024)),
      cpuCount: os.cpus().length,
      platform: process.platform,
      nodeVersion: process.version,
    },
  };
}

export async function toggleLocalEngine(
  engineIdRaw: string,
  enable: boolean
): Promise<{ ok: boolean; error?: string }> {
  const desc = ENGINE_CATALOG.find((e) => e.id === engineIdRaw);
  if (!desc) return { ok: false, error: `Unknown engine "${engineIdRaw}".` };

  const state = readManagerState();
  const set = new Set(state.disabledIds);
  if (enable) {
    set.delete(desc.id);
  } else {
    set.add(desc.id);
  }
  state.disabledIds = Array.from(set);
  writeManagerState(state);

  if (desc.id === "node-red") {
    if (enable) return await startNodeRedEngine();
    return await stopNodeRedEngine();
  }
  if (desc.id === "aedes-mqtt") {
    if (enable) return await startMqttEngine();
    return await stopMqttEngine();
  }
  if (desc.id === "croner") {
    if (enable) syncWorkflowCronJobs();
    else stopAllWorkflowCronJobs();
    return { ok: true };
  }
  pushEngineLog(desc.id, "info", `Engine ${enable ? "enabled" : "disabled"}.`);
  return { ok: true };
}

export function installOptionalEngine(
  engineIdRaw: string,
  acceptedLicense?: boolean
): { ok: boolean; started?: boolean; message?: string; error?: string } {
  const desc = ENGINE_CATALOG.find((e) => e.id === engineIdRaw);
  if (!desc) return { ok: false, error: `Unknown engine "${engineIdRaw}".` };
  if (desc.installKind === "license_rejected") {
    return {
      ok: false,
      error: `${desc.name} is excluded under AETHER's permissive commercial-clean license policy (${desc.license}).`,
    };
  }
  if (desc.installKind === "system_binary") {
    return {
      ok: false,
      error: `${desc.name} is managed by the host operating system (${desc.systemBinary}).`,
    };
  }
  if (desc.installKind === "embedded" || desc.installKind === "builtin_adapter") {
    return { ok: true, started: false, message: `${desc.name} is already embedded locally.` };
  }
  if (installBusy.has(desc.id)) {
    return { ok: false, error: `${desc.name} installation is already running.` };
  }
  if (desc.id === "n8n" && !acceptedLicense) {
    return {
      ok: false,
      error: "Please accept the n8n Sustainable Use License notice before installing.",
    };
  }
  if (desc.installKind === "lazy_python") {
    if (!hasPythonPip()) {
      return {
        ok: false,
        error:
          "Python pip/ensurepip is not installed in this container. Install python3-pip on your host machine to run Home Assistant Core locally, or use the built-in Aedes MQTT engine.",
      };
    }
    const targetDir = getSafeEngineDir(desc.id);
    if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
    installBusy.add(desc.id);
    installErrors.delete(desc.id);
    pushEngineLog(desc.id, "info", "Creating isolated Python venv for Home Assistant Core...");
    execFile("python3", ["-m", "venv", path.join(targetDir, "venv")], { timeout: 120_000 }, (err) => {
      if (err) {
        installBusy.delete(desc.id);
        installErrors.set(desc.id, err.message);
        pushEngineLog(desc.id, "error", `venv failed: ${err.message}`);
        return;
      }
      const pipBin = path.join(targetDir, "venv", "bin", "pip");
      execFile(pipBin, ["install", "--no-cache-dir", "homeassistant"], { timeout: 600_000 }, (pipErr) => {
        installBusy.delete(desc.id);
        dirSizeCache.delete(targetDir);
        if (pipErr) {
          installErrors.set(desc.id, pipErr.message);
          pushEngineLog(desc.id, "error", `pip install failed: ${pipErr.message}`);
        } else {
          pushEngineLog(desc.id, "info", "Home Assistant Core installed locally in venv.");
        }
      });
    });
    return { ok: true, started: true, message: "Started Home Assistant venv installation." };
  }

  // Allowlisted lazy npm package installation strictly inside .aether-engines/<id>
  if (!desc.npmPackage) return { ok: false, error: "Engine has no installable package." };
  const targetDir = getSafeEngineDir(desc.id);
  if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
  const pkgJsonPath = path.join(targetDir, "package.json");
  if (!fs.existsSync(pkgJsonPath)) {
    fs.writeFileSync(
      pkgJsonPath,
      JSON.stringify({ name: `aether-engine-${desc.id}`, private: true, version: "1.0.0" }, null, 2),
      "utf8"
    );
  }

  installBusy.add(desc.id);
  installErrors.delete(desc.id);
  pushEngineLog(desc.id, "info", `Installing ${desc.npmPackage} locally into ${targetDir}...`);

  execFile(
    "npm",
    ["install", "--prefix", targetDir, "--no-audit", "--no-fund", desc.npmPackage],
    { timeout: 600_000 },
    (err, _stdout, stderr) => {
      installBusy.delete(desc.id);
      dirSizeCache.delete(targetDir);
      if (err) {
        const msg = (stderr || err.message).slice(0, 400);
        installErrors.set(desc.id, msg);
        pushEngineLog(desc.id, "error", `Install failed: ${msg}`);
      } else {
        pushEngineLog(desc.id, "info", `Successfully installed ${desc.npmPackage} locally.`);
      }
    }
  );
  return {
    ok: true,
    started: true,
    message: `Started local installation of ${desc.npmPackage} inside .aether-engines/${desc.id}.`,
  };
}

export function uninstallOptionalEngine(engineIdRaw: string): { ok: boolean; error?: string } {
  const desc = ENGINE_CATALOG.find((e) => e.id === engineIdRaw);
  if (!desc) return { ok: false, error: `Unknown engine "${engineIdRaw}".` };
  if (desc.installKind === "embedded" || desc.installKind === "builtin_adapter") {
    return {
      ok: false,
      error: `${desc.name} is an embedded core engine. Use Disable instead of Uninstall.`,
    };
  }
  if (installBusy.has(desc.id)) {
    return { ok: false, error: "Cannot uninstall while installation is in progress." };
  }
  const targetDir = getSafeEngineDir(desc.id);
  if (!fs.existsSync(targetDir)) {
    return { ok: false, error: "No optional local installation found." };
  }
  fs.rmSync(targetDir, { recursive: true, force: true });
  dirSizeCache.delete(targetDir);
  installErrors.delete(desc.id);
  pushEngineLog(desc.id, "info", `Uninstalled local files from ${targetDir}.`);
  return { ok: true };
}

export function getLocalEngineLogs(engineIdRaw: string, limit = 50) {
  if (engineIdRaw === "node-red") return getNodeRedLogs(limit);
  if (engineIdRaw === "aedes-mqtt") return getMqttEngineLogs(limit);
  const list = runtimeLogs.get(engineIdRaw) || [];
  return list.slice(-Math.max(1, Math.min(100, limit))).reverse();
}

export async function startEnabledEmbeddedEngines(): Promise<void> {
  if (!isDisabled("aedes-mqtt")) {
    await startMqttEngine().catch(() => {});
  }
  if (!isDisabled("node-red")) {
    await startNodeRedEngine().catch(() => {});
  }
  if (!isDisabled("croner")) {
    syncWorkflowCronJobs();
  }
  try {
    await getAllLocalEngineStatuses();
  } catch {
    // non-fatal manifest warm-up
  }
}

export async function getEnginesManifest(): Promise<EnginesManifest> {
  await getAllLocalEngineStatuses();
  return readManifestFile();
}

export async function verifyEngineIntegrity(engineIdRaw: string): Promise<{
  ok: boolean;
  entry?: EngineManifestEntry;
  expectedSha256?: string | null;
  currentSha256?: string | null;
  message?: string;
  error?: string;
}> {
  const desc = ENGINE_CATALOG.find((e) => e.id === engineIdRaw);
  if (!desc) return { ok: false, error: `Unknown engine "${engineIdRaw}".` };
  if (desc.installKind === "license_rejected") {
    return {
      ok: false,
      error: `${desc.name} is excluded due to ${desc.license} license policy.`,
    };
  }
  const manifest = readManifestFile();
  const prev = manifest.engines[desc.id];
  const { source, sha256 } = computeEngineChecksum(desc);
  const now = new Date().toISOString();
  const statusRes = await getAllLocalEngineStatuses();
  const live = statusRes.engines.find((e) => e.id === desc.id);
  const installed = Boolean(live?.installed);

  let integrityStatus: EngineManifestEntry["integrityStatus"] = "optional";
  if (installed) {
    if (!sha256) integrityStatus = "missing";
    else if (prev?.sha256 && prev.sha256 !== sha256) integrityStatus = "mismatch";
    else integrityStatus = "verified";
  }

  const entry: EngineManifestEntry = {
    id: desc.id,
    name: desc.name,
    version: live?.version || "unknown",
    license: desc.license,
    installKind: desc.installKind,
    installed,
    source,
    sha256,
    integrityStatus,
    installedAt: prev?.installedAt || (installed ? now : ""),
    lastVerifiedAt: now,
  };
  manifest.engines[desc.id] = entry;
  writeManifestFile(manifest);
  pushEngineLog(desc.id, integrityStatus === "mismatch" ? "warn" : "info", `Integrity verify: ${integrityStatus}`);

  return {
    ok: integrityStatus === "verified" || integrityStatus === "optional",
    entry,
    expectedSha256: prev?.sha256 ?? null,
    currentSha256: sha256,
    message:
      integrityStatus === "verified"
        ? `Verified SHA-256 checksum for ${desc.name}.`
        : integrityStatus === "mismatch"
        ? `Checksum changed since previous baseline for ${desc.name} (run Repair to refresh baseline).`
        : integrityStatus === "missing"
        ? `Source checksum missing for ${desc.name}.`
        : `${desc.name} is optional / not installed.`,
  };
}

export async function repairLocalEngine(engineIdRaw: string): Promise<{
  ok: boolean;
  actions: string[];
  entry?: EngineManifestEntry;
  error?: string;
}> {
  const desc = ENGINE_CATALOG.find((e) => e.id === engineIdRaw);
  if (!desc) return { ok: false, actions: [], error: `Unknown engine "${engineIdRaw}".` };
  if (desc.installKind === "license_rejected") {
    return {
      ok: false,
      actions: [],
      error: `${desc.name} is excluded due to ${desc.license} license policy.`,
    };
  }
  const actions: string[] = [];
  if (desc.id === "node-red") {
    const res = await startNodeRedEngine();
    actions.push(res.ok ? "Ensured Node-RED runtime is started." : `Node-RED start error: ${res.error || "failed"}`);
  } else if (desc.id === "aedes-mqtt") {
    const res = await startMqttEngine();
    actions.push(res.ok ? "Ensured Aedes MQTT broker is listening." : `MQTT start error: ${res.error || "failed"}`);
  } else if (desc.id === "croner") {
    syncWorkflowCronJobs();
    actions.push("Re-synced all Croner workflow schedules.");
  }

  // Refresh checksum baseline cleanly after verification
  const manifest = readManifestFile();
  const { source, sha256 } = computeEngineChecksum(desc);
  const statusRes = await getAllLocalEngineStatuses();
  const live = statusRes.engines.find((e) => e.id === desc.id);
  const now = new Date().toISOString();
  const entry: EngineManifestEntry = {
    id: desc.id,
    name: desc.name,
    version: live?.version || "unknown",
    license: desc.license,
    installKind: desc.installKind,
    installed: Boolean(live?.installed),
    source,
    sha256,
    integrityStatus: live?.installed && sha256 ? "verified" : live?.installed ? "missing" : "optional",
    installedAt: manifest.engines[desc.id]?.installedAt || (live?.installed ? now : ""),
    lastVerifiedAt: now,
  };
  manifest.engines[desc.id] = entry;
  writeManifestFile(manifest);
  actions.push(`Manifest entry refreshed (${entry.integrityStatus}).`);
  pushEngineLog(desc.id, "info", `Repair completed: ${actions.join(" ")}`);

  return { ok: true, actions, entry };
}
