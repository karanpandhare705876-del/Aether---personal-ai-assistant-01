import { createHash } from "node:crypto";
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import {
  deleteDbModelRegistryRecord,
  getAppSetting,
  listDbModelRegistryRecords,
  recordModelInstallationEvent,
  recordSystemDiagnostic,
  setAppSetting,
  upsertDbModelRegistryRecord,
} from "./database.ts";
import { getManagedStorageBreakdown } from "./datasetManager.ts";

export type LocalModelLifecycleState =
  | "NOT_INSTALLED"
  | "DOWNLOADING"
  | "INSTALLED"
  | "INITIALIZING"
  | "READY"
  | "INFERENCE_VERIFIED"
  | "INFERENCE_TEST_PASSED"
  | "CONNECTION_LOST"
  | "RECOVERY_REQUIRED"
  | "ERROR"
  | "UNAVAILABLE"
  | "CORRUPTED"
  | "INCOMPATIBLE";

export interface LocalModelCatalogEntry {
  id: string;
  name: string;
  family: "Qwen" | "Llama" | "SmolLM";
  parameterCount: string;
  quantization: string;
  format: "GGUF";
  runtime: "llama.cpp";
  repoId: string;
  fileName: string;
  downloadUrl: string;
  expectedBytes: number;
  expectedSha256: string;
  license: string;
  licenseUrl: string;
  contextWindow: number;
  minRamMb: number;
  recommendedRamMb: number;
  capabilities: string[];
  description: string;
}

export interface LocalModelRegistryRecord {
  modelId: string;
  name: string;
  provider: "llama_cpp";
  runtime: "llama.cpp";
  format: "GGUF";
  installPath: string;
  status: Exclude<
    LocalModelLifecycleState,
    "INITIALIZING" | "READY" | "INFERENCE_VERIFIED" | "INFERENCE_TEST_PASSED"
  >;
  compatibility: "compatible" | "tight" | "incompatible";
  lastSuccessfulInferenceAt: number | null;
  lastInferenceLatencyMs: number | null;
  lastTokensPerSec: number | null;
  lastInferenceSample?: string;
  modelVersion: string;
  storageBytes: number;
  expectedBytes: number;
  sha256: string;
  verifiedSha256: boolean;
  errorMessage?: string;
  installedAt: number | null;
  updatedAt: number;
}

interface LocalModelRegistryDisk {
  schemaVersion: number;
  activeModelId: string | null;
  autoLoadOnStartup: boolean;
  migratedFrom?: number;
  models: Record<string, LocalModelRegistryRecord>;
  updatedAt: number;
}

export interface ServerHardwareReport {
  platform: string;
  arch: string;
  cpuModel: string;
  cpuCores: number;
  totalRamMb: number;
  freeRamMb: number;
  diskFreeMb: number | null;
  diskTotalMb: number | null;
  llamaCppBinaryAvailable: boolean;
  llamaCppBinaryPath: string | null;
  llamaCppVersion: string | null;
  recommendedModelId: string;
  recommendedTier: "standard" | "low_resource" | "constrained";
  summary: string;
}

export interface LocalModelDownloadProgress {
  modelId: string;
  active: boolean;
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  speedMbps: number;
  etaSeconds: number | null;
  resumed: boolean;
  error: string | null;
}

export interface LocalModelView {
  id: string;
  name: string;
  family: string;
  parameterCount: string;
  quantization: string;
  format: "GGUF";
  runtime: "llama.cpp";
  provider: "llama_cpp";
  license: string;
  licenseUrl: string;
  contextWindow: number;
  minRamMb: number;
  recommendedRamMb: number;
  expectedBytes: number;
  expectedSha256: string;
  capabilities: string[];
  description: string;
  installPath: string;
  lifecycleState: LocalModelLifecycleState;
  isActiveSelection: boolean;
  isOperational: boolean;
  compatibility: "compatible" | "tight" | "incompatible";
  compatibilityReason: string;
  storageBytes: number;
  partialBytes: number;
  verifiedSha256: boolean;
  lastSuccessfulInferenceAt: number | null;
  lastInferenceLatencyMs: number | null;
  lastTokensPerSec: number | null;
  lastInferenceSample?: string;
  errorMessage?: string;
  downloadProgress: LocalModelDownloadProgress | null;
}

export interface StorageDirectoryDiagnostics {
  envVar: string;
  configuredCustomPath: boolean;
  path: string;
  exists: boolean;
  writable: boolean;
  error: string | null;
}

export interface LocalLlmStorageReport {
  modelsDir: StorageDirectoryDiagnostics;
  weightsDir: StorageDirectoryDiagnostics;
  runtimeDir: StorageDirectoryDiagnostics;
  ephemeralEnvironment: boolean;
  cloudPlatformDetected: string | null;
  persistenceNote: string;
}

export interface LocalLlmDiagnosticsReport {
  checkedAt: number;
  manifestVersion: string;
  schemaVersion: number;
  registryHealthy: boolean;
  registryRecoveredFromBackup: boolean;
  registryNote: string;
  runtimeAvailable: boolean;
  runtimePath: string | null;
  runtimeProcessAlive: boolean;
  runtimePort: number | null;
  activeModelId: string | null;
  activeModelName: string | null;
  lifecycleState: LocalModelLifecycleState;
  operational: boolean;
  lastInferenceAt: number | null;
  lastInferenceLatencyMs: number | null;
  lastTokensPerSec: number | null;
  lastError: string | null;
  totalStorageBytes: number;
  storage: LocalLlmStorageReport;
  hardware: ServerHardwareReport;
  models: LocalModelView[];
}

export const LOCAL_MODEL_CATALOG: LocalModelCatalogEntry[] = [
  {
    id: "qwen2.5-1.5b-instruct-q4_k_m",
    name: "Qwen 2.5 1.5B Instruct (Q4_K_M)",
    family: "Qwen",
    parameterCount: "1.5B",
    quantization: "Q4_K_M",
    format: "GGUF",
    runtime: "llama.cpp",
    repoId: "Qwen/Qwen2.5-1.5B-Instruct-GGUF",
    fileName: "qwen2.5-1.5b-instruct-q4_k_m.gguf",
    downloadUrl:
      "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf",
    expectedBytes: 1117320736,
    expectedSha256: "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e",
    license: "Apache-2.0",
    licenseUrl: "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/blob/main/LICENSE",
    contextWindow: 4096,
    minRamMb: 1800,
    recommendedRamMb: 2800,
    capabilities: ["General Reasoning", "Multilingual / Hinglish", "Coding", "Instruction Following"],
    description:
      "Balanced open-weight model with strong English, Hinglish, Hindi, and coding generation in ~1.04 GB.",
  },
  {
    id: "qwen2.5-0.5b-instruct-q4_k_m",
    name: "Qwen 2.5 0.5B Instruct (Q4_K_M)",
    family: "Qwen",
    parameterCount: "0.5B",
    quantization: "Q4_K_M",
    format: "GGUF",
    runtime: "llama.cpp",
    repoId: "Qwen/Qwen2.5-0.5B-Instruct-GGUF",
    fileName: "qwen2.5-0.5b-instruct-q4_k_m.gguf",
    downloadUrl:
      "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf",
    expectedBytes: 491400032,
    expectedSha256: "74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db",
    license: "Apache-2.0",
    licenseUrl: "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/blob/main/LICENSE",
    contextWindow: 4096,
    minRamMb: 900,
    recommendedRamMb: 1500,
    capabilities: ["Fast CPU Inference", "Multilingual / Hinglish", "Low-RAM Safe"],
    description:
      "Ultra-fast 469 MB model built for constrained 2–4 GB RAM hardware and instant CPU responses.",
  },
  {
    id: "qwen2.5-coder-1.5b-instruct-q4_k_m",
    name: "Qwen 2.5 Coder 1.5B Instruct (Q4_K_M)",
    family: "Qwen",
    parameterCount: "1.5B",
    quantization: "Q4_K_M",
    format: "GGUF",
    runtime: "llama.cpp",
    repoId: "Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF",
    fileName: "qwen2.5-coder-1.5b-instruct-q4_k_m.gguf",
    downloadUrl:
      "https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/resolve/main/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf",
    expectedBytes: 1117320768,
    expectedSha256: "cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046",
    license: "Apache-2.0",
    licenseUrl: "https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/blob/main/LICENSE",
    contextWindow: 4096,
    minRamMb: 1800,
    recommendedRamMb: 2800,
    capabilities: ["Code Generation", "Debugging", "Python / JS / TS", "Technical Explanations"],
    description:
      "Code-specialized Qwen 2.5 model tuned for programming explanations, syntax accuracy, and algorithms.",
  },
  {
    id: "llama-3.2-1b-instruct-q4_k_m",
    name: "Llama 3.2 1B Instruct (Q4_K_M)",
    family: "Llama",
    parameterCount: "1B",
    quantization: "Q4_K_M",
    format: "GGUF",
    runtime: "llama.cpp",
    repoId: "bartowski/Llama-3.2-1B-Instruct-GGUF",
    fileName: "Llama-3.2-1B-Instruct-Q4_K_M.gguf",
    downloadUrl:
      "https://huggingface.co/bartowski/Llama-3.2-1B-Instruct-GGUF/resolve/main/Llama-3.2-1B-Instruct-Q4_K_M.gguf",
    expectedBytes: 807694464,
    expectedSha256: "6f85a640a97cf2bf5b8e764087b1e83da0fdb51d7c9fab7d0fece9385611df83",
    license: "Llama 3.2 Community License",
    licenseUrl: "https://huggingface.co/meta-llama/Llama-3.2-1B-Instruct/blob/main/LICENSE.txt",
    contextWindow: 4096,
    minRamMb: 1400,
    recommendedRamMb: 2200,
    capabilities: ["Conversational Chat", "Summarization", "Q&A"],
    description:
      "Meta's compact 1B instruction-tuned Llama 3.2 model in 770 MB Q4_K_M quantization.",
  },
  {
    id: "smollm2-360m-instruct-q8_0",
    name: "SmolLM2 360M Instruct (Q8_0)",
    family: "SmolLM",
    parameterCount: "360M",
    quantization: "Q8_0",
    format: "GGUF",
    runtime: "llama.cpp",
    repoId: "HuggingFaceTB/SmolLM2-360M-Instruct-GGUF",
    fileName: "smollm2-360m-instruct-q8_0.gguf",
    downloadUrl:
      "https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct-GGUF/resolve/main/smollm2-360m-instruct-q8_0.gguf",
    expectedBytes: 386404992,
    expectedSha256: "48ab3034d0dd401fbc721eb1df3217902fee7dab9078992d66431f09b7750201",
    license: "Apache-2.0",
    licenseUrl: "https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct-GGUF",
    contextWindow: 2048,
    minRamMb: 700,
    recommendedRamMb: 1200,
    capabilities: ["Ultra-Light", "Edge / Mobile Companion", "Fast Response"],
    description:
      "HuggingFace SmolLM2 360M high-precision Q8_0 model (368 MB) for very tight memory environments.",
  },
];

const DEFAULT_LOCAL_MODEL_CATALOG: LocalModelCatalogEntry[] = LOCAL_MODEL_CATALOG;

interface LocalManifestDisk {
  manifestVersion?: string;
  runtime?: { version?: string; archiveUrl?: string };
  models?: LocalModelCatalogEntry[];
}

function loadLocalManifestFromDisk(): {
  manifestVersion: string;
  releaseVersion: string;
  archiveUrl: string;
  models: LocalModelCatalogEntry[];
} {
  const manifestPath = path.resolve(process.cwd(), "local-models.manifest.json");
  try {
    if (fs.existsSync(manifestPath)) {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as LocalManifestDisk;
      if (Array.isArray(parsed.models) && parsed.models.length > 0) {
        return {
          manifestVersion: parsed.manifestVersion || "1.0.0",
          releaseVersion: parsed.runtime?.version || "b13382",
          archiveUrl:
            parsed.runtime?.archiveUrl ||
            "https://github.com/ggml-org/llama.cpp/releases/download/b13382/llama-b13382-bin-ubuntu-x64.tar.gz",
          models: parsed.models,
        };
      }
    }
  } catch {
    // Fall back safely to bundled catalog if manifest is malformed
  }
  return {
    manifestVersion: "1.0.0-bundled",
    releaseVersion: "b13382",
    archiveUrl:
      "https://github.com/ggml-org/llama.cpp/releases/download/b13382/llama-b13382-bin-ubuntu-x64.tar.gz",
    models: DEFAULT_LOCAL_MODEL_CATALOG,
  };
}

const LOADED_MANIFEST = loadLocalManifestFromDisk();
const LOCAL_MANIFEST_VERSION = LOADED_MANIFEST.manifestVersion;
// Sync catalog entries from manifest if present
if (LOADED_MANIFEST.models !== DEFAULT_LOCAL_MODEL_CATALOG) {
  LOCAL_MODEL_CATALOG.splice(0, LOCAL_MODEL_CATALOG.length, ...LOADED_MANIFEST.models);
}

export function registerDynamicLocalModelEntry(entry: LocalModelCatalogEntry): LocalModelCatalogEntry {
  const idx = LOCAL_MODEL_CATALOG.findIndex((m) => m.id === entry.id);
  if (idx >= 0) {
    LOCAL_MODEL_CATALOG[idx] = entry;
  } else {
    LOCAL_MODEL_CATALOG.push(entry);
  }
  return entry;
}

const CURRENT_SCHEMA_VERSION = 2;
const LLAMA_CPP_RELEASE_VERSION = LOADED_MANIFEST.releaseVersion;
const LLAMA_CPP_LINUX_X64_ARCHIVE_URL = LOADED_MANIFEST.archiveUrl;

const ALLOWED_DOWNLOAD_HOSTS = new Set([
  "huggingface.co",
  "cdn-lfs.huggingface.co",
  "cdn-lfs-us-1.huggingface.co",
  "cdn-lfs-eu-1.huggingface.co",
]);

const ALLOWED_RUNTIME_DOWNLOAD_HOSTS = new Set([
  "github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
]);

function getModelsBaseDir(): string {
  return process.env.AETHER_MODELS_DIR?.trim()
    ? path.resolve(process.env.AETHER_MODELS_DIR.trim())
    : path.resolve(process.cwd(), ".aether-models");
}

function getWeightsBaseDir(): string {
  return path.join(getModelsBaseDir(), "weights");
}

function getRegistryPath(): string {
  return path.join(getModelsBaseDir(), "registry.json");
}

function getRegistryBackupPath(): string {
  return path.join(getModelsBaseDir(), "registry.json.bak");
}

function getRuntimeDir(): string {
  return process.env.AETHER_RUNTIME_DIR?.trim()
    ? path.resolve(process.env.AETHER_RUNTIME_DIR.trim())
    : path.resolve(process.cwd(), ".aether-runtime", "llama-cpp");
}

function inspectStorageDirectory(dirPath: string, envVar: string, configuredCustomPath: boolean): StorageDirectoryDiagnostics {
  let exists = fs.existsSync(dirPath);
  let writable = false;
  let error: string | null = null;
  try {
    if (!exists) {
      fs.mkdirSync(dirPath, { recursive: true });
      exists = fs.existsSync(dirPath);
    }
    const probePath = path.join(dirPath, `.aether-write-probe-${process.pid}`);
    fs.writeFileSync(probePath, "ok", { encoding: "utf8", mode: 0o600 });
    fs.rmSync(probePath, { force: true });
    writable = true;
  } catch (err) {
    error = err instanceof Error ? err.message : "Directory is not writable.";
  }
  return {
    envVar,
    configuredCustomPath,
    path: dirPath,
    exists,
    writable,
    error,
  };
}

function detectCloudPlatformName(): string | null {
  if (process.env.RENDER || process.env.RENDER_SERVICE_ID) return "Render";
  if (process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID) return "Railway";
  if (process.env.FLY_APP_NAME) return "Fly.io";
  if (process.env.DYNO) return "Heroku";
  if (process.env.K_SERVICE) return "Cloud Run";
  if (process.env.VERCEL) return "Vercel";
  return null;
}

export function inspectLocalStorageReport(): LocalLlmStorageReport {
  const customModels = Boolean(process.env.AETHER_MODELS_DIR?.trim());
  const customRuntime = Boolean(process.env.AETHER_RUNTIME_DIR?.trim());
  const modelsDir = inspectStorageDirectory(getModelsBaseDir(), "AETHER_MODELS_DIR", customModels);
  const weightsDir = inspectStorageDirectory(getWeightsBaseDir(), "AETHER_MODELS_DIR/weights", customModels);
  const runtimeDir = inspectStorageDirectory(getRuntimeDir(), "AETHER_RUNTIME_DIR", customRuntime);
  const cloudPlatformDetected = detectCloudPlatformName();

  const ephemeralEnvironment = !customModels && !customRuntime;
  const persistenceNote = ephemeralEnvironment
    ? cloudPlatformDetected
      ? `Ephemeral ${cloudPlatformDetected} filesystem detected without AETHER_MODELS_DIR / AETHER_RUNTIME_DIR persistent volume mounts. Model weights will vanish on redeploy unless you attach a persistent disk and set AETHER_MODELS_DIR, AETHER_RUNTIME_DIR, and AETHER_DATA_DIR.`
      : "Using workspace directories (.aether-models/ and .aether-runtime/). They survive restarts here, but mount AETHER_MODELS_DIR and AETHER_RUNTIME_DIR to a persistent volume in ephemeral cloud deployments."
    : "Using configured persistent storage directories (AETHER_MODELS_DIR / AETHER_RUNTIME_DIR).";

  return {
    modelsDir,
    weightsDir,
    runtimeDir,
    ephemeralEnvironment,
    cloudPlatformDetected,
    persistenceNote,
  };
}

function resolveModelInstallPath(entry: LocalModelCatalogEntry): string {
  const weightsDir = getWeightsBaseDir();
  const targetDir = path.resolve(weightsDir, entry.id);
  if (!targetDir.startsWith(weightsDir + path.sep)) {
    throw new Error(`Unsafe model directory path for ${entry.id}`);
  }
  const targetFile = path.resolve(targetDir, entry.fileName);
  if (!targetFile.startsWith(targetDir + path.sep)) {
    throw new Error(`Unsafe model file path for ${entry.fileName}`);
  }
  return targetFile;
}

export function ensureLlamaCppRuntimeReady(targetDir?: string): {
  repaired: boolean;
  repairedItems: string[];
  errors: string[];
} {
  const runtimeDir = targetDir ? path.resolve(targetDir) : getRuntimeDir();
  const repairedItems: string[] = [];
  const errors: string[] = [];
  if (!fs.existsSync(runtimeDir)) {
    return { repaired: false, repairedItems, errors };
  }

  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(runtimeDir, { withFileTypes: true });
  } catch (err) {
    return {
      repaired: false,
      repairedItems,
      errors: [err instanceof Error ? err.message : String(err)],
    };
  }

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const fullPath = path.join(runtimeDir, entry.name);
    const isExecutableOrLib =
      entry.name.startsWith("llama-") ||
      entry.name === "ggml-rpc-server" ||
      entry.name.includes(".so");
    if (isExecutableOrLib) {
      try {
        const st = fs.statSync(fullPath);
        if ((st.mode & 0o111) === 0) {
          fs.chmodSync(fullPath, 0o755);
          repairedItems.push(`chmod+x:${entry.name}`);
        }
      } catch (err) {
        errors.push(`chmod ${entry.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    const versionedMatch = entry.name.match(/^(lib[a-z0-9_-]+\.so)\.(\d+)\.(\d+)\.(\d+)$/i);
    if (versionedMatch) {
      const baseSo = versionedMatch[1];
      const majorVer = versionedMatch[2];
      const soname = `${baseSo}.${majorVer}`;
      const sonamePath = path.join(runtimeDir, soname);
      const baseSoPath = path.join(runtimeDir, baseSo);

      for (const [linkPath, linkTarget, label] of [
        [sonamePath, entry.name, soname],
        [baseSoPath, soname, baseSo],
      ] as const) {
        try {
          let needsLink = false;
          if (!fs.existsSync(linkPath)) {
            needsLink = true;
            try {
              // Remove dangling symlink if lstatSync succeeds even when existsSync is false
              fs.lstatSync(linkPath);
              fs.unlinkSync(linkPath);
            } catch {
              // Not present
            }
          }
          if (needsLink) {
            fs.symlinkSync(linkTarget, linkPath);
            repairedItems.push(`symlink:${label}->${linkTarget}`);
          }
        } catch (err) {
          errors.push(`symlink ${label}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }
  }

  return {
    repaired: repairedItems.length > 0,
    repairedItems,
    errors,
  };
}

let cachedBinaryVersion: { path: string; mtimeMs: number; version: string } | null = null;

function detectLlamaServerVersion(binaryPath: string | null): string | null {
  if (!binaryPath) return null;
  try {
    const st = fs.statSync(binaryPath);
    if (
      cachedBinaryVersion &&
      cachedBinaryVersion.path === binaryPath &&
      cachedBinaryVersion.mtimeMs === st.mtimeMs
    ) {
      return cachedBinaryVersion.version;
    }
    const runtimeDir = path.dirname(binaryPath);
    const out = execFileSync(binaryPath, ["--version"], {
      timeout: 4000,
      encoding: "utf8",
      env: {
        ...process.env,
        LD_LIBRARY_PATH: [runtimeDir, process.env.LD_LIBRARY_PATH].filter(Boolean).join(":"),
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const combined = (out || "").trim();
    const verLine = combined
      .split(/\r?\n/)
      .find((line) => line.toLowerCase().includes("version:"));
    const parsed = verLine ? verLine.replace(/^version:\s*/i, "").trim() : combined.split(/\r?\n/)[0]?.trim();
    const version = parsed || `llama.cpp (${LLAMA_CPP_RELEASE_VERSION})`;
    cachedBinaryVersion = { path: binaryPath, mtimeMs: st.mtimeMs, version };
    return version;
  } catch {
    return null;
  }
}

function findLlamaServerBinary(): string | null {
  const runtimeDir = getRuntimeDir();
  const bundled = path.join(runtimeDir, "llama-server");
  if (fs.existsSync(bundled)) {
    ensureLlamaCppRuntimeReady(runtimeDir);
    return bundled;
  }
  const pathDirs = (process.env.PATH || "").split(path.delimiter).filter(Boolean);
  for (const dir of pathDirs) {
    const candidate = path.join(dir, "llama-server");
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export async function installLlamaCppRuntime(options?: {
  userApproved?: boolean;
}): Promise<{
  ok: boolean;
  runtimePath: string | null;
  version: string | null;
  alreadyInstalled?: boolean;
  error?: string;
}> {
  if (options?.userApproved === false) {
    return {
      ok: false,
      runtimePath: null,
      version: null,
      error: "User approval is required before installing the llama.cpp runtime binary.",
    };
  }
  if (os.platform() !== "linux" || os.arch() !== "x64") {
    return {
      ok: false,
      runtimePath: null,
      version: null,
      error: `Automatic prebuilt llama.cpp binary download currently supports Linux x64 (detected ${os.platform()} ${os.arch()}).`,
    };
  }

  const existing = findLlamaServerBinary();
  if (existing) {
    const version = detectLlamaServerVersion(existing);
    if (version) {
      return {
        ok: true,
        runtimePath: existing,
        version,
        alreadyInstalled: true,
      };
    }
  }

  const parsedUrl = new URL(LLAMA_CPP_LINUX_X64_ARCHIVE_URL);
  if (parsedUrl.protocol !== "https:" || !ALLOWED_RUNTIME_DOWNLOAD_HOSTS.has(parsedUrl.hostname.toLowerCase())) {
    return {
      ok: false,
      runtimePath: null,
      version: null,
      error: "Untrusted runtime download host blocked.",
    };
  }

  const runtimeDir = getRuntimeDir();
  const extractTmpDir = path.join(runtimeDir, `.extract-${process.pid}`);
  const archivePath = path.join(runtimeDir, `llama-${LLAMA_CPP_RELEASE_VERSION}.tar.gz`);

  try {
    fs.mkdirSync(runtimeDir, { recursive: true });
    fs.rmSync(extractTmpDir, { recursive: true, force: true });
    fs.mkdirSync(extractTmpDir, { recursive: true });

    const resp = await fetch(LLAMA_CPP_LINUX_X64_ARCHIVE_URL, { redirect: "follow" });
    if (!resp.ok || !resp.body) {
      throw new Error(`Failed to download llama.cpp runtime (${resp.status}).`);
    }

    const writeStream = fs.createWriteStream(archivePath, { mode: 0o600 });
    const reader = resp.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          await new Promise<void>((resolve, reject) => {
            const ok = writeStream.write(value, (err) => (err ? reject(err) : resolve()));
            if (!ok) writeStream.once("drain", resolve);
          });
        }
      }
    } finally {
      await new Promise<void>((resolve) => writeStream.end(resolve));
    }

    execFileSync("tar", ["-xzf", archivePath, "-C", extractTmpDir], { timeout: 60_000 });
    const extractedEntries = fs.readdirSync(extractTmpDir, { withFileTypes: true });
    const nestedDir = extractedEntries.find(
      (e) => e.isDirectory() && fs.existsSync(path.join(extractTmpDir, e.name, "llama-server"))
    );
    const sourceRoot = nestedDir ? path.join(extractTmpDir, nestedDir.name) : extractTmpDir;

    for (const file of fs.readdirSync(sourceRoot, { withFileTypes: true })) {
      const src = path.join(sourceRoot, file.name);
      const dst = path.join(runtimeDir, file.name);
      if (file.isSymbolicLink()) {
        const target = fs.readlinkSync(src);
        try {
          fs.rmSync(dst, { force: true });
          fs.symlinkSync(target, dst);
        } catch {
          // Ignore duplicate symlink
        }
      } else if (file.isFile()) {
        fs.copyFileSync(src, dst);
      }
    }

    ensureLlamaCppRuntimeReady(runtimeDir);
    cachedBinaryVersion = null;
    const binPath = findLlamaServerBinary();
    const version = detectLlamaServerVersion(binPath);
    if (!binPath || !version) {
      throw new Error("llama.cpp runtime extracted but llama-server failed verification.");
    }

    recordSystemDiagnostic({
      id: "runtime-llama-cpp",
      component: "llama_cpp_runtime",
      status: "ok",
      summary: `Installed llama.cpp ${version} into ${runtimeDir}`,
      details: { runtimeDir, binPath, version },
    });

    return { ok: true, runtimePath: binPath, version };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Failed to install llama.cpp runtime.";
    recordSystemDiagnostic({
      id: "runtime-llama-cpp",
      component: "llama_cpp_runtime",
      status: "error",
      summary: errMsg,
      details: { runtimeDir },
    });
    return { ok: false, runtimePath: null, version: null, error: errMsg };
  } finally {
    fs.rmSync(archivePath, { force: true });
    fs.rmSync(extractTmpDir, { recursive: true, force: true });
  }
}

export function inspectServerHardware(): ServerHardwareReport {
  const totalRamMb = Math.round(os.totalmem() / (1024 * 1024));
  const freeRamMb = Math.round(os.freemem() / (1024 * 1024));
  const cpus = os.cpus();
  const cpuCores = Math.max(1, cpus.length);
  const cpuModel = cpus[0]?.model?.trim() || `${os.arch()} CPU`;

  let diskFreeMb: number | null = null;
  let diskTotalMb: number | null = null;
  try {
    const baseDir = getModelsBaseDir();
    fs.mkdirSync(baseDir, { recursive: true });
    const stats = fs.statfsSync(baseDir);
    const bsize = Number(stats.bsize);
    diskFreeMb = Math.round((Number(stats.bavail) * bsize) / (1024 * 1024));
    diskTotalMb = Math.round((Number(stats.blocks) * bsize) / (1024 * 1024));
  } catch {
    // Statfs may be unavailable on virtual filesystems
  }

  const binaryPath = findLlamaServerBinary();
  const detectedVersion = detectLlamaServerVersion(binaryPath);
  const llamaCppBinaryAvailable = Boolean(binaryPath);

  const recommendedTier: ServerHardwareReport["recommendedTier"] =
    totalRamMb >= 6000
      ? "standard"
      : totalRamMb >= 3000
      ? "low_resource"
      : "constrained";

  const recommendedModelId =
    totalRamMb >= 3600
      ? "qwen2.5-1.5b-instruct-q4_k_m"
      : totalRamMb >= 1800
      ? "qwen2.5-0.5b-instruct-q4_k_m"
      : "smollm2-360m-instruct-q8_0";

  const summary = llamaCppBinaryAvailable
    ? `llama.cpp runtime ready (${detectedVersion ?? "verified"}, ${cpuCores} CPU core(s), ${freeRamMb}/${totalRamMb} MB RAM free${diskFreeMb !== null ? `, ${Math.round(diskFreeMb / 1024)} GB disk free` : ""}).`
    : `llama.cpp runtime binary not found on host (${cpuCores} CPU core(s), ${freeRamMb}/${totalRamMb} MB RAM free).`;

  return {
    platform: os.platform(),
    arch: os.arch(),
    cpuModel,
    cpuCores,
    totalRamMb,
    freeRamMb,
    diskFreeMb,
    diskTotalMb,
    llamaCppBinaryAvailable,
    llamaCppBinaryPath: binaryPath,
    llamaCppVersion: detectedVersion,
    recommendedModelId,
    recommendedTier,
    summary,
  };
}

export function evaluateCatalogCompatibility(
  entry: LocalModelCatalogEntry,
  hw: ServerHardwareReport,
  installedOnDisk: boolean
): { compatibility: "compatible" | "tight" | "incompatible"; reason: string } {
  const neededDiskMb = Math.ceil(entry.expectedBytes / (1024 * 1024)) + 128;
  if (!installedOnDisk && hw.diskFreeMb !== null && hw.diskFreeMb < neededDiskMb) {
    return {
      compatibility: "incompatible",
      reason: `Needs ${neededDiskMb} MB free disk; only ${hw.diskFreeMb} MB available.`,
    };
  }
  if (hw.totalRamMb < entry.minRamMb) {
    return {
      compatibility: "incompatible",
      reason: `Requires at least ${entry.minRamMb} MB system RAM (detected ${hw.totalRamMb} MB total).`,
    };
  }
  if (!hw.llamaCppBinaryAvailable) {
    return {
      compatibility: "tight",
      reason: `Hardware compatible (${hw.totalRamMb} MB RAM). Install llama.cpp runtime binary to execute weights locally.`,
    };
  }
  if (hw.totalRamMb < entry.recommendedRamMb || hw.freeRamMb < entry.minRamMb) {
    return {
      compatibility: "tight",
      reason: `Fits within ${hw.totalRamMb} MB RAM (${hw.freeRamMb} MB free), using compact context window.`,
    };
  }
  return {
    compatibility: "compatible",
    reason: `Compatible with ${hw.cpuCores}-core CPU & ${hw.totalRamMb} MB RAM.`,
  };
}

export function verifyGgufFileHeader(filePath: string): {
  ok: boolean;
  version?: number;
  error?: string;
} {
  try {
    const fd = fs.openSync(filePath, "r");
    try {
      const buf = Buffer.alloc(16);
      const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
      if (bytesRead < 8) {
        return { ok: false, error: "File is too small to be a valid GGUF model." };
      }
      const magic = buf.subarray(0, 4).toString("ascii");
      if (magic !== "GGUF") {
        return { ok: false, error: `Invalid GGUF magic header ('${magic}').` };
      }
      const version = buf.readUInt32LE(4);
      if (version < 1 || version > 10) {
        return { ok: false, error: `Unsupported GGUF version (${version}).` };
      }
      return { ok: true, version };
    } finally {
      fs.closeSync(fd);
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to inspect GGUF header.",
    };
  }
}

async function computeFileSha256(filePath: string): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", reject);
  });
}

function defaultRegistry(): LocalModelRegistryDisk {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    activeModelId: null,
    autoLoadOnStartup: true,
    models: {},
    updatedAt: Date.now(),
  };
}

function migrateRegistryObject(raw: unknown): LocalModelRegistryDisk {
  if (!raw || typeof raw !== "object") return defaultRegistry();
  const obj = raw as Record<string, unknown>;
  const prevVersion = typeof obj.schemaVersion === "number" ? obj.schemaVersion : 0;
  const modelsRaw =
    obj.models && typeof obj.models === "object" ? (obj.models as Record<string, unknown>) : {};
  const cleanModels: Record<string, LocalModelRegistryRecord> = {};

  for (const entry of LOCAL_MODEL_CATALOG) {
    const rec = modelsRaw[entry.id] as Partial<LocalModelRegistryRecord> | undefined;
    if (rec && typeof rec === "object") {
      cleanModels[entry.id] = {
        modelId: entry.id,
        name: typeof rec.name === "string" && rec.name ? rec.name : entry.name,
        provider: "llama_cpp",
        runtime: "llama.cpp",
        format: "GGUF",
        installPath:
          typeof rec.installPath === "string" && rec.installPath
            ? rec.installPath
            : resolveModelInstallPath(entry),
        status:
          rec.status === "INSTALLED" ||
          rec.status === "DOWNLOADING" ||
          rec.status === "ERROR" ||
          rec.status === "UNAVAILABLE" ||
          rec.status === "CORRUPTED" ||
          rec.status === "INCOMPATIBLE"
            ? rec.status
            : "NOT_INSTALLED",
        compatibility:
          rec.compatibility === "compatible" ||
          rec.compatibility === "tight" ||
          rec.compatibility === "incompatible"
            ? rec.compatibility
            : "compatible",
        lastSuccessfulInferenceAt:
          typeof rec.lastSuccessfulInferenceAt === "number" ? rec.lastSuccessfulInferenceAt : null,
        lastInferenceLatencyMs:
          typeof rec.lastInferenceLatencyMs === "number" ? rec.lastInferenceLatencyMs : null,
        lastTokensPerSec: typeof rec.lastTokensPerSec === "number" ? rec.lastTokensPerSec : null,
        lastInferenceSample:
          typeof rec.lastInferenceSample === "string" ? rec.lastInferenceSample : undefined,
        modelVersion:
          typeof rec.modelVersion === "string" ? rec.modelVersion : `${entry.parameterCount}-${entry.quantization}`,
        storageBytes: typeof rec.storageBytes === "number" ? rec.storageBytes : 0,
        expectedBytes: entry.expectedBytes,
        sha256: typeof rec.sha256 === "string" ? rec.sha256 : "",
        verifiedSha256: Boolean(rec.verifiedSha256),
        errorMessage: typeof rec.errorMessage === "string" ? rec.errorMessage : undefined,
        installedAt: typeof rec.installedAt === "number" ? rec.installedAt : null,
        updatedAt: typeof rec.updatedAt === "number" ? rec.updatedAt : Date.now(),
      };
    }
  }

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    activeModelId: typeof obj.activeModelId === "string" ? obj.activeModelId : null,
    autoLoadOnStartup: obj.autoLoadOnStartup !== false,
    migratedFrom: prevVersion !== CURRENT_SCHEMA_VERSION ? prevVersion : undefined,
    models: cleanModels,
    updatedAt: Date.now(),
  };
}

let registryRecoveredFromBackup = false;
let registryLoadNote = "Registry loaded cleanly.";

function hydrateRegistryFromDatabase(): LocalModelRegistryDisk | null {
  try {
    const dbRows = listDbModelRegistryRecords();
    const dbActive = getAppSetting<string | null>("active_local_model_id");
    const dbAutoLoad = getAppSetting<boolean>("auto_load_on_startup");
    if (dbRows.length === 0 && !dbActive) return null;

    const cleanModels: Record<string, LocalModelRegistryRecord> = {};
    for (const row of dbRows) {
      const entry = LOCAL_MODEL_CATALOG.find((m) => m.id === row.modelId);
      if (!entry) continue;
      cleanModels[entry.id] = {
        modelId: entry.id,
        name: row.name || entry.name,
        provider: "llama_cpp",
        runtime: "llama.cpp",
        format: "GGUF",
        installPath: row.installPath || resolveModelInstallPath(entry),
        status:
          row.status === "INSTALLED" ||
          row.status === "DOWNLOADING" ||
          row.status === "ERROR" ||
          row.status === "UNAVAILABLE" ||
          row.status === "CORRUPTED" ||
          row.status === "INCOMPATIBLE"
            ? row.status
            : "NOT_INSTALLED",
        compatibility:
          row.compatibility === "compatible" ||
          row.compatibility === "tight" ||
          row.compatibility === "incompatible"
            ? row.compatibility
            : "compatible",
        lastSuccessfulInferenceAt: row.lastSuccessfulInferenceAt,
        lastInferenceLatencyMs: row.lastInferenceLatencyMs,
        lastTokensPerSec: row.lastTokensPerSec,
        lastInferenceSample: row.lastInferenceSample ?? undefined,
        modelVersion: row.modelVersion || `${entry.parameterCount}-${entry.quantization}`,
        storageBytes: row.storageBytes,
        expectedBytes: entry.expectedBytes,
        sha256: row.sha256,
        verifiedSha256: row.verifiedSha256,
        errorMessage: row.errorMessage ?? undefined,
        installedAt: row.installedAt,
        updatedAt: row.updatedAt,
      };
    }

    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      activeModelId: typeof dbActive === "string" ? dbActive : null,
      autoLoadOnStartup: dbAutoLoad !== false,
      models: cleanModels,
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

function syncRegistryToDatabase(state: LocalModelRegistryDisk): void {
  try {
    setAppSetting("active_local_model_id", state.activeModelId);
    setAppSetting("auto_load_on_startup", state.autoLoadOnStartup);
    for (const rec of Object.values(state.models)) {
      const liveState =
        runtime.modelId === rec.modelId ? runtime.state : rec.status;
      upsertDbModelRegistryRecord({
        modelId: rec.modelId,
        name: rec.name,
        provider: rec.provider,
        runtime: rec.runtime,
        format: rec.format,
        modelVersion: rec.modelVersion,
        installPath: rec.installPath,
        status: rec.status,
        lifecycleState: liveState,
        compatibility: rec.compatibility,
        storageBytes: rec.storageBytes,
        expectedBytes: rec.expectedBytes,
        sha256: rec.sha256,
        verifiedSha256: rec.verifiedSha256,
        lastSuccessfulInferenceAt: rec.lastSuccessfulInferenceAt,
        lastInferenceLatencyMs: rec.lastInferenceLatencyMs,
        lastTokensPerSec: rec.lastTokensPerSec,
        lastInferenceSample: rec.lastInferenceSample ?? null,
        errorMessage: rec.errorMessage ?? null,
        installedAt: rec.installedAt,
        updatedAt: rec.updatedAt,
      });
    }
  } catch {
    // Non-fatal if DB temporarily unavailable
  }
}

function loadRegistryFromDisk(): LocalModelRegistryDisk {
  registryRecoveredFromBackup = false;
  registryLoadNote = "Registry loaded cleanly.";
  const regPath = getRegistryPath();
  const bakPath = getRegistryBackupPath();

  if (fs.existsSync(regPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(regPath, "utf8")) as unknown;
      const migrated = migrateRegistryObject(parsed);
      if (migrated.migratedFrom !== undefined) {
        saveRegistryToDisk(migrated);
      } else {
        syncRegistryToDatabase(migrated);
      }
      return migrated;
    } catch (err) {
      registryLoadNote = `Primary registry JSON corrupted (${err instanceof Error ? err.message : "parse error"}).`;
      if (fs.existsSync(bakPath)) {
        try {
          const parsedBak = JSON.parse(fs.readFileSync(bakPath, "utf8")) as unknown;
          registryRecoveredFromBackup = true;
          registryLoadNote += " Restored from registry.json.bak.";
          const recovered = migrateRegistryObject(parsedBak);
          saveRegistryToDisk(recovered);
          return recovered;
        } catch {
          registryLoadNote += " Backup also unreadable; checking SQLite database.";
        }
      }
    }
  } else if (fs.existsSync(bakPath)) {
    try {
      const parsedBak = JSON.parse(fs.readFileSync(bakPath, "utf8")) as unknown;
      registryRecoveredFromBackup = true;
      registryLoadNote = "Primary registry missing; restored from registry.json.bak.";
      const recovered = migrateRegistryObject(parsedBak);
      saveRegistryToDisk(recovered);
      return recovered;
    } catch {
      registryLoadNote = "Backup registry unreadable; checking SQLite database.";
    }
  }

  const fromDb = hydrateRegistryFromDatabase();
  if (fromDb) {
    registryRecoveredFromBackup = true;
    registryLoadNote = "Restored model registry from SQLite database.";
    saveRegistryToDisk(fromDb);
    return fromDb;
  }

  return defaultRegistry();
}

function saveRegistryToDisk(state: LocalModelRegistryDisk): void {
  const baseDir = getModelsBaseDir();
  const regPath = getRegistryPath();
  const bakPath = getRegistryBackupPath();
  try {
    fs.mkdirSync(baseDir, { recursive: true });
    state.updatedAt = Date.now();
    const serialized = JSON.stringify(state, null, 2);
    if (fs.existsSync(regPath)) {
      try {
        JSON.parse(fs.readFileSync(regPath, "utf8"));
        fs.copyFileSync(regPath, bakPath);
      } catch {
        // Don't overwrite valid backup with corrupt primary
      }
    }
    const tmpPath = `${regPath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, serialized, { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmpPath, regPath);
  } catch {
    // Non-fatal in read-only env
  }
  syncRegistryToDatabase(state);
}

interface ActiveRuntimeState {
  modelId: string | null;
  state: LocalModelLifecycleState;
  port: number | null;
  process: ChildProcess | null;
  stopping: boolean;
  lastError: string | null;
  unexpectedRestarts: number;
  lastInferenceAt: number | null;
  lastInferenceLatencyMs: number | null;
  lastTokensPerSec: number | null;
  lastInferenceSample: string | null;
}

const runtime: ActiveRuntimeState = {
  modelId: null,
  state: "NOT_INSTALLED",
  port: null,
  process: null,
  stopping: false,
  lastError: null,
  unexpectedRestarts: 0,
  lastInferenceAt: null,
  lastInferenceLatencyMs: null,
  lastTokensPerSec: null,
  lastInferenceSample: null,
};

let diskRegistry: LocalModelRegistryDisk = loadRegistryFromDisk();
const activeDownloads = new Map<string, { controller: AbortController; progress: LocalModelDownloadProgress }>();
let startupBootstrapPromise: Promise<void> | null = null;
let operationQueue: Promise<unknown> = Promise.resolve();

function enqueueRuntimeOp<T>(fn: () => Promise<T>): Promise<T> {
  const next = operationQueue.then(fn, fn);
  operationQueue = next.catch(() => {});
  return next;
}

export function reloadLocalRegistryFromDisk(): void {
  diskRegistry = loadRegistryFromDisk();
}

export function verifyInstalledModelFilesOnDisk(): void {
  const hw = inspectServerHardware();
  let changed = false;

  for (const entry of LOCAL_MODEL_CATALOG) {
    const installPath = resolveModelInstallPath(entry);
    const partPath = `${installPath}.part`;
    const existing = diskRegistry.models[entry.id];
    const fileExists = fs.existsSync(installPath);
    const partExists = fs.existsSync(partPath);
    const compat = evaluateCatalogCompatibility(entry, hw, fileExists);

    if (fileExists) {
      const stat = fs.statSync(installPath);
      const headerCheck = verifyGgufFileHeader(installPath);
      if (stat.size !== entry.expectedBytes || !headerCheck.ok) {
        const errDetail =
          stat.size !== entry.expectedBytes
            ? `Model file corrupted or incomplete (expected ${entry.expectedBytes} bytes, found ${stat.size} bytes).`
            : `Corrupted GGUF model header: ${headerCheck.error}`;
        diskRegistry.models[entry.id] = {
          ...(existing ?? {
            modelId: entry.id,
            name: entry.name,
            provider: "llama_cpp",
            runtime: "llama.cpp",
            format: "GGUF",
            installPath,
            lastSuccessfulInferenceAt: null,
            lastInferenceLatencyMs: null,
            lastTokensPerSec: null,
            modelVersion: `${entry.parameterCount}-${entry.quantization}`,
            expectedBytes: entry.expectedBytes,
            sha256: "",
            verifiedSha256: false,
            installedAt: null,
          }),
          status: "CORRUPTED",
          compatibility: compat.compatibility,
          storageBytes: stat.size,
          verifiedSha256: false,
          errorMessage: errDetail,
          updatedAt: Date.now(),
        };
        changed = true;
      } else if (compat.compatibility === "incompatible") {
        if (!existing || existing.status !== "INCOMPATIBLE" || existing.errorMessage !== compat.reason) {
          diskRegistry.models[entry.id] = {
            ...(existing ?? {
              modelId: entry.id,
              name: entry.name,
              provider: "llama_cpp",
              runtime: "llama.cpp",
              format: "GGUF",
              installPath,
              lastSuccessfulInferenceAt: null,
              lastInferenceLatencyMs: null,
              lastTokensPerSec: null,
              modelVersion: `${entry.parameterCount}-${entry.quantization}`,
              expectedBytes: entry.expectedBytes,
              sha256: entry.expectedSha256,
              verifiedSha256: false,
              installedAt: Date.now(),
            }),
            status: "INCOMPATIBLE",
            compatibility: "incompatible",
            storageBytes: stat.size,
            errorMessage: compat.reason,
            updatedAt: Date.now(),
          };
          changed = true;
        }
      } else {
        const shouldUpdate =
          !existing ||
          existing.status !== "INSTALLED" ||
          existing.storageBytes !== stat.size ||
          existing.errorMessage;
        if (shouldUpdate) {
          diskRegistry.models[entry.id] = {
            ...(existing ?? {
              modelId: entry.id,
              name: entry.name,
              provider: "llama_cpp",
              runtime: "llama.cpp",
              format: "GGUF",
              installPath,
              lastSuccessfulInferenceAt: null,
              lastInferenceLatencyMs: null,
              lastTokensPerSec: null,
              modelVersion: `${entry.parameterCount}-${entry.quantization}`,
              expectedBytes: entry.expectedBytes,
              sha256: "",
              verifiedSha256: false,
              installedAt: Date.now(),
            }),
            status: "INSTALLED",
            compatibility: compat.compatibility,
            storageBytes: stat.size,
            verifiedSha256: existing?.verifiedSha256 ?? false,
            errorMessage: undefined,
            installedAt: existing?.installedAt ?? Date.now(),
            updatedAt: Date.now(),
          };
          changed = true;
        }
      }
    } else if (existing && existing.status === "INSTALLED") {
      // File was deleted externally from disk! Report honestly — never hide!
      diskRegistry.models[entry.id] = {
        ...existing,
        status: "UNAVAILABLE",
        storageBytes: 0,
        errorMessage: `Model file missing from disk: ${installPath}`,
        updatedAt: Date.now(),
      };
      changed = true;
    } else if (partExists && existing?.status !== "DOWNLOADING") {
      const partSize = fs.statSync(partPath).size;
      diskRegistry.models[entry.id] = {
        ...(existing ?? {
          modelId: entry.id,
          name: entry.name,
          provider: "llama_cpp",
          runtime: "llama.cpp",
          format: "GGUF",
          installPath,
          lastSuccessfulInferenceAt: null,
          lastInferenceLatencyMs: null,
          lastTokensPerSec: null,
          modelVersion: `${entry.parameterCount}-${entry.quantization}`,
          expectedBytes: entry.expectedBytes,
          sha256: "",
          verifiedSha256: false,
          installedAt: null,
        }),
        status: "ERROR",
        compatibility: compat.compatibility,
        storageBytes: partSize,
        errorMessage: `Interrupted download detected (${Math.round(partSize / (1024 * 1024))} MB / ${Math.round(entry.expectedBytes / (1024 * 1024))} MB). Resume download to complete.`,
        updatedAt: Date.now(),
      };
      changed = true;
    }
  }

  if (changed) {
    saveRegistryToDisk(diskRegistry);
  }
}

async function allocateFreeLoopbackPort(): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (!addr || typeof addr === "string") {
        srv.close(() => reject(new Error("Could not allocate local port.")));
        return;
      }
      const port = addr.port;
      srv.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

async function stopRuntimeProcessInternal(): Promise<void> {
  const proc = runtime.process;
  runtime.stopping = true;
  runtime.process = null;
  runtime.port = null;
  if (!proc) {
    runtime.stopping = false;
    return;
  }

  await new Promise<void>((resolve) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      runtime.stopping = false;
      resolve();
    };
    const killTimer = setTimeout(() => {
      try {
        proc.kill("SIGKILL");
      } catch {
        // Already dead
      }
      finish();
    }, 3500);
    proc.once("exit", () => {
      clearTimeout(killTimer);
      finish();
    });
    try {
      proc.kill("SIGTERM");
    } catch {
      clearTimeout(killTimer);
      finish();
    }
  });
}

let shutdownHooksRegistered = false;
function registerProcessCleanupHooks(): void {
  if (shutdownHooksRegistered) return;
  shutdownHooksRegistered = true;
  const cleanExit = () => {
    if (runtime.process) {
      try {
        runtime.process.kill("SIGTERM");
      } catch {
        // Ignore
      }
    }
  };
  process.once("exit", cleanExit);
  process.once("SIGINT", () => {
    cleanExit();
    process.exit(0);
  });
  process.once("SIGTERM", () => {
    cleanExit();
    process.exit(0);
  });
}

export async function runLocalInferenceTest(
  prompt = "Reply with only the single word OK."
): Promise<{
  ok: boolean;
  modelId: string;
  modelName: string;
  output: string;
  latencyMs: number;
  tokensPerSec: number | null;
  error?: string;
}> {
  if (!runtime.port || !runtime.modelId || !runtime.process) {
    return {
      ok: false,
      modelId: runtime.modelId || diskRegistry.activeModelId || "none",
      modelName: "None",
      output: "",
      latencyMs: 0,
      tokensPerSec: null,
      error: "No local GGUF model process is currently initialized.",
    };
  }

  const entry = LOCAL_MODEL_CATALOG.find((m) => m.id === runtime.modelId);
  const startedAt = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30_000);

  try {
    const resp = await fetch(`http://127.0.0.1:${runtime.port}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: ctrl.signal,
      body: JSON.stringify({
        model: runtime.modelId,
        messages: [
          { role: "system", content: "You are AETHER local model health probe. Answer concisely." },
          { role: "user", content: prompt },
        ],
        max_tokens: 48,
        temperature: 0.1,
        stream: false,
      }),
    });

    if (!resp.ok) {
      const txt = await resp.text();
      throw new Error(`llama-server HTTP ${resp.status}: ${txt.slice(0, 180)}`);
    }

    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { completion_tokens?: number };
      timings?: { predicted_per_second?: number };
    };
    const output = data.choices?.[0]?.message?.content?.trim() || "";
    const latencyMs = Math.max(1, Date.now() - startedAt);
    if (!output) {
      throw new Error("Local model returned empty completion during inference test.");
    }

    const tps =
      typeof data.timings?.predicted_per_second === "number"
        ? Number(data.timings.predicted_per_second.toFixed(1))
        : typeof data.usage?.completion_tokens === "number"
        ? Number((data.usage.completion_tokens / Math.max(0.05, latencyMs / 1000)).toFixed(1))
        : null;

    runtime.state = "INFERENCE_VERIFIED";
    runtime.lastError = null;
    runtime.lastInferenceAt = Date.now();
    runtime.lastInferenceLatencyMs = latencyMs;
    runtime.lastTokensPerSec = tps;
    runtime.lastInferenceSample = output.slice(0, 200);

    const rec = diskRegistry.models[runtime.modelId];
    if (rec) {
      rec.lastSuccessfulInferenceAt = runtime.lastInferenceAt;
      rec.lastInferenceLatencyMs = latencyMs;
      rec.lastTokensPerSec = tps;
      rec.lastInferenceSample = runtime.lastInferenceSample;
      rec.errorMessage = undefined;
      rec.updatedAt = Date.now();
      saveRegistryToDisk(diskRegistry);
    }

    recordModelInstallationEvent({
      modelId: runtime.modelId,
      eventType: "inference_verified",
      status: "INFERENCE_VERIFIED",
      bytesDownloaded: rec?.storageBytes ?? 0,
      sha256: rec?.sha256,
    });
    recordSystemDiagnostic({
      id: `local-llm-${runtime.modelId}`,
      component: "local_llm",
      status: "ok",
      summary: `Verified real local inference for ${entry?.name ?? runtime.modelId} (${latencyMs}ms, ${tps ?? "?"} tok/s)`,
      details: {
        modelId: runtime.modelId,
        port: runtime.port,
        latencyMs,
        tokensPerSec: tps,
      },
    });

    return {
      ok: true,
      modelId: runtime.modelId,
      modelName: entry?.name ?? runtime.modelId,
      output,
      latencyMs,
      tokensPerSec: tps,
    };
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - startedAt);
    const errMsg = err instanceof Error ? err.message : "Local inference test failed.";
    runtime.state = "ERROR";
    runtime.lastError = errMsg;
    recordModelInstallationEvent({
      modelId: runtime.modelId,
      eventType: "inference_failed",
      status: "ERROR",
      errorMessage: errMsg,
    });
    return {
      ok: false,
      modelId: runtime.modelId,
      modelName: entry?.name ?? runtime.modelId,
      output: "",
      latencyMs,
      tokensPerSec: null,
      error: errMsg,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function initializeLocalModel(modelId: string): Promise<{
  ok: boolean;
  lifecycleState: LocalModelLifecycleState;
  error?: string;
  inferenceLatencyMs?: number | null;
  tokensPerSec?: number | null;
}> {
  return await enqueueRuntimeOp(async () => {
    registerProcessCleanupHooks();
    verifyInstalledModelFilesOnDisk();

    const entry = LOCAL_MODEL_CATALOG.find((m) => m.id === modelId);
    if (!entry) {
      return { ok: false, lifecycleState: "NOT_INSTALLED", error: `Unknown local model '${modelId}'.` };
    }

    ensureLlamaCppRuntimeReady();
    const hw = inspectServerHardware();
    const binaryPath = hw.llamaCppBinaryPath;
    if (!binaryPath) {
      runtime.state = "UNAVAILABLE";
      runtime.lastError = "llama-server runtime binary is missing.";
      return { ok: false, lifecycleState: "UNAVAILABLE", error: runtime.lastError };
    }

    const installPath = resolveModelInstallPath(entry);
    if (!fs.existsSync(installPath)) {
      runtime.modelId = null;
      runtime.state = "UNAVAILABLE";
      runtime.lastError = `Model weights file is missing on disk: ${installPath}`;
      return { ok: false, lifecycleState: "UNAVAILABLE", error: runtime.lastError };
    }

    const stat = fs.statSync(installPath);
    const header = verifyGgufFileHeader(installPath);
    if (stat.size !== entry.expectedBytes || !header.ok) {
      const msg =
        stat.size !== entry.expectedBytes
          ? `Corrupted GGUF file size (${stat.size} vs expected ${entry.expectedBytes} bytes).`
          : `Corrupted GGUF file header: ${header.error}`;
      if (diskRegistry.models[modelId]) {
        diskRegistry.models[modelId].status = "CORRUPTED";
        diskRegistry.models[modelId].verifiedSha256 = false;
        diskRegistry.models[modelId].errorMessage = msg;
        saveRegistryToDisk(diskRegistry);
      }
      runtime.modelId = null;
      runtime.state = "CORRUPTED";
      runtime.lastError = msg;
      return { ok: false, lifecycleState: "CORRUPTED", error: msg };
    }

    const compat = evaluateCatalogCompatibility(entry, hw, true);
    if (compat.compatibility === "incompatible") {
      runtime.state = "INCOMPATIBLE";
      runtime.lastError = compat.reason;
      return { ok: false, lifecycleState: "INCOMPATIBLE", error: compat.reason };
    }

    if (diskRegistry.models[modelId] && !diskRegistry.models[modelId].verifiedSha256) {
      const sha = await computeFileSha256(installPath);
      if (sha !== entry.expectedSha256) {
        const msg = `SHA-256 checksum mismatch (got ${sha.slice(0, 16)}..., expected ${entry.expectedSha256.slice(0, 16)}...).`;
        diskRegistry.models[modelId].status = "CORRUPTED";
        diskRegistry.models[modelId].sha256 = sha;
        diskRegistry.models[modelId].verifiedSha256 = false;
        diskRegistry.models[modelId].errorMessage = msg;
        saveRegistryToDisk(diskRegistry);
        runtime.modelId = null;
        runtime.state = "CORRUPTED";
        runtime.lastError = msg;
        return { ok: false, lifecycleState: "CORRUPTED", error: msg };
      }
      diskRegistry.models[modelId].sha256 = sha;
      diskRegistry.models[modelId].verifiedSha256 = true;
      diskRegistry.models[modelId].errorMessage = undefined;
      saveRegistryToDisk(diskRegistry);
      recordModelInstallationEvent({
        modelId,
        eventType: "verified_sha256",
        status: "INSTALLED",
        bytesDownloaded: stat.size,
        sha256: sha,
      });
    }

    if (
      runtime.modelId === modelId &&
      runtime.process &&
      runtime.port &&
      (runtime.state === "INFERENCE_VERIFIED" || runtime.state === "INFERENCE_TEST_PASSED")
    ) {
      const healthOk = await fetch(`http://127.0.0.1:${runtime.port}/health`)
        .then((r) => r.ok)
        .catch(() => false);
      if (healthOk) {
        if (diskRegistry.activeModelId !== modelId) {
          diskRegistry.activeModelId = modelId;
          saveRegistryToDisk(diskRegistry);
        }
        return {
          ok: true,
          lifecycleState: runtime.state,
          inferenceLatencyMs: runtime.lastInferenceLatencyMs,
          tokensPerSec: runtime.lastTokensPerSec,
        };
      }
    }

    await stopRuntimeProcessInternal();

    runtime.modelId = modelId;
    runtime.state = "INITIALIZING";
    runtime.lastError = null;
    runtime.unexpectedRestarts = 0;

    const port = await allocateFreeLoopbackPort();
    const ctxSize = hw.totalRamMb >= 6000 ? entry.contextWindow : Math.min(2048, entry.contextWindow);
    const threads = Math.max(1, Math.min(4, hw.cpuCores));
    const runtimeDir = path.dirname(binaryPath);

    let stderrLog = "";
    const proc = spawn(
      binaryPath,
      [
        "-m",
        installPath,
        "--host",
        "127.0.0.1",
        "--port",
        String(port),
        "-c",
        String(ctxSize),
        "-t",
        String(threads),
        "--no-webui",
      ],
      {
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          LD_LIBRARY_PATH: [runtimeDir, process.env.LD_LIBRARY_PATH].filter(Boolean).join(":"),
        },
      }
    );

    proc.stderr?.on("data", (chunk: Buffer) => {
      stderrLog = (stderrLog + chunk.toString("utf8")).slice(-2000);
    });
    proc.stdout?.on("data", () => {
      // Drain stdout so buffer never blocks
    });

    let exitedEarly = false;
    let exitInfo = "";
    proc.once("exit", (code, signal) => {
      exitedEarly = true;
      exitInfo = `code=${code ?? "null"} signal=${signal ?? "none"}`;
      if (!runtime.stopping && runtime.process === proc) {
        runtime.process = null;
        runtime.port = null;
        const canAutoRecover = runtime.unexpectedRestarts < 1;
        runtime.unexpectedRestarts += 1;
        runtime.state = canAutoRecover ? "CONNECTION_LOST" : "RECOVERY_REQUIRED";
        runtime.lastError = `llama-server exited unexpectedly (${exitInfo}). ${stderrLog.slice(-240)}`;
        if (diskRegistry.models[modelId]) {
          diskRegistry.models[modelId].errorMessage = runtime.lastError;
          saveRegistryToDisk(diskRegistry);
        }
        if (canAutoRecover && diskRegistry.activeModelId === modelId) {
          setTimeout(() => {
            if (!runtime.process && !runtime.stopping && diskRegistry.activeModelId === modelId) {
              void initializeLocalModel(modelId);
            }
          }, 1200);
        }
      }
    });

    runtime.process = proc;
    runtime.port = port;

    const deadline = Date.now() + 45_000;
    let ready = false;
    while (Date.now() < deadline) {
      if (exitedEarly) break;
      try {
        const resp = await fetch(`http://127.0.0.1:${port}/health`, {
          signal: AbortSignal.timeout(1500),
        });
        if (resp.ok) {
          const json = (await resp.json()) as { status?: string };
          if (json.status === "ok") {
            ready = true;
            break;
          }
        }
      } catch {
        // Still loading weights
      }
      await new Promise((r) => setTimeout(r, 300));
    }

    if (!ready) {
      await stopRuntimeProcessInternal();
      const errMsg = exitedEarly
        ? `llama-server terminated during initialization (${exitInfo}): ${stderrLog.slice(-240)}`
        : "Timed out waiting for llama-server /health readiness.";
      runtime.modelId = null;
      runtime.state = "ERROR";
      runtime.lastError = errMsg;
      if (diskRegistry.models[modelId]) {
        diskRegistry.models[modelId].status = "ERROR";
        diskRegistry.models[modelId].errorMessage = errMsg;
        saveRegistryToDisk(diskRegistry);
      }
      return { ok: false, lifecycleState: "ERROR", error: errMsg };
    }

    runtime.state = "READY";
    diskRegistry.activeModelId = modelId;
    saveRegistryToDisk(diskRegistry);
    recordModelInstallationEvent({
      modelId,
      eventType: "initialized",
      status: "READY",
      bytesDownloaded: stat.size,
      sha256: diskRegistry.models[modelId]?.sha256,
    });

    const testRes = await runLocalInferenceTest("Reply with only OK.");
    if (!testRes.ok) {
      return {
        ok: false,
        lifecycleState: runtime.state,
        error: testRes.error || "Inference health verification failed.",
      };
    }

    return {
      ok: true,
      lifecycleState: "INFERENCE_VERIFIED",
      inferenceLatencyMs: testRes.latencyMs,
      tokensPerSec: testRes.tokensPerSec,
    };
  });
}

export async function unloadLocalModel(): Promise<void> {
  await enqueueRuntimeOp(async () => {
    const prevId = runtime.modelId;
    await stopRuntimeProcessInternal();
    runtime.modelId = null;
    runtime.state = prevId && diskRegistry.models[prevId]?.status === "INSTALLED" ? "INSTALLED" : "NOT_INSTALLED";
    runtime.lastError = null;
  });
}

export async function selectActiveLocalModel(modelId: string | null): Promise<{
  ok: boolean;
  activeModelId: string | null;
  error?: string;
}> {
  if (modelId === null) {
    diskRegistry.activeModelId = null;
    saveRegistryToDisk(diskRegistry);
    await unloadLocalModel();
    return { ok: true, activeModelId: null };
  }
  const entry = LOCAL_MODEL_CATALOG.find((m) => m.id === modelId);
  if (!entry) {
    return { ok: false, activeModelId: diskRegistry.activeModelId, error: `Unknown model '${modelId}'.` };
  }
  verifyInstalledModelFilesOnDisk();
  const rec = diskRegistry.models[modelId];
  if (!rec || rec.status !== "INSTALLED") {
    return {
      ok: false,
      activeModelId: diskRegistry.activeModelId,
      error: rec?.errorMessage || `Model '${entry.name}' is not installed on disk yet.`,
    };
  }
  diskRegistry.activeModelId = modelId;
  saveRegistryToDisk(diskRegistry);
  const initRes = await initializeLocalModel(modelId);
  return {
    ok: initRes.ok,
    activeModelId: diskRegistry.activeModelId,
    error: initRes.error,
  };
}

export function verifyModelWeightsFitQuota(additionalBytes: number): {
  ok: boolean;
  remainingQuotaBytes: number;
  error?: string;
} {
  const storage = getManagedStorageBreakdown();
  if (additionalBytes <= 0) {
    return { ok: true, remainingQuotaBytes: storage.remainingQuotaBytes };
  }
  const quotaBytes = storage.configuredQuotaMb * 1024 * 1024;
  if (storage.totalManagedBytes + additionalBytes > quotaBytes) {
    const usedMb = (storage.totalManagedBytes / (1024 * 1024)).toFixed(1);
    const addMb = (additionalBytes / (1024 * 1024)).toFixed(1);
    const remMb = (storage.remainingQuotaBytes / (1024 * 1024)).toFixed(1);
    return {
      ok: false,
      remainingQuotaBytes: storage.remainingQuotaBytes,
      error: `Managed storage quota exceeded (${usedMb} MB used + ${addMb} MB model weights > ${storage.configuredQuotaMb} MB quota; ${remMb} MB remaining).`,
    };
  }
  return { ok: true, remainingQuotaBytes: storage.remainingQuotaBytes };
}

export function preflightLocalModelDownload(modelId: string): {
  ok: boolean;
  error?: string;
} {
  const entry = LOCAL_MODEL_CATALOG.find((m) => m.id === modelId);
  if (!entry) {
    return { ok: false, error: `Unknown model '${modelId}'.` };
  }
  if (activeDownloads.has(modelId)) {
    return { ok: false, error: `Download already in progress for ${entry.name}.` };
  }
  const hw = inspectServerHardware();
  const installPath = resolveModelInstallPath(entry);
  const compat = evaluateCatalogCompatibility(entry, hw, fs.existsSync(installPath));
  if (compat.compatibility === "incompatible") {
    return { ok: false, error: compat.reason };
  }
  if (!fs.existsSync(installPath)) {
    const partPath = `${installPath}.part`;
    const partSize = fs.existsSync(partPath) ? fs.statSync(partPath).size : 0;
    const additionalBytes = Math.max(0, entry.expectedBytes - partSize);
    const fit = verifyModelWeightsFitQuota(additionalBytes);
    if (!fit.ok) {
      return { ok: false, error: fit.error };
    }
  }
  return { ok: true };
}

export async function downloadLocalModel(
  modelId: string,
  options?: { autoActivate?: boolean; userApproved?: boolean }
): Promise<{
  ok: boolean;
  modelId: string;
  sha256?: string;
  storageBytes?: number;
  error?: string;
}> {
  const entry = LOCAL_MODEL_CATALOG.find((m) => m.id === modelId);
  if (!entry) {
    return { ok: false, modelId, error: `Unknown model '${modelId}'.` };
  }
  if (options?.userApproved === false) {
    return { ok: false, modelId, error: "User approval is required before downloading model weights." };
  }
  if (activeDownloads.has(modelId)) {
    return { ok: false, modelId, error: `Download already in progress for ${entry.name}.` };
  }

  const parsedUrl = new URL(entry.downloadUrl);
  if (parsedUrl.protocol !== "https:" || !ALLOWED_DOWNLOAD_HOSTS.has(parsedUrl.hostname.toLowerCase())) {
    return { ok: false, modelId, error: "Untrusted model download host blocked." };
  }

  const hw = inspectServerHardware();
  const installPath = resolveModelInstallPath(entry);
  const partPath = `${installPath}.part`;
  const compat = evaluateCatalogCompatibility(entry, hw, fs.existsSync(installPath));
  if (compat.compatibility === "incompatible") {
    return { ok: false, modelId, error: compat.reason };
  }

  // Enforce 2048 MB managed storage quota if weights are not already completely on disk
  if (!fs.existsSync(installPath)) {
    const partSize = fs.existsSync(partPath) ? fs.statSync(partPath).size : 0;
    const additionalBytes = Math.max(0, entry.expectedBytes - partSize);
    const fit = verifyModelWeightsFitQuota(additionalBytes);
    if (!fit.ok) {
      return { ok: false, modelId, error: fit.error };
    }
  }

  fs.mkdirSync(path.dirname(installPath), { recursive: true });

  // If already installed & valid on disk, verify SHA-256 and reuse cleanly
  if (fs.existsSync(installPath)) {
    const stat = fs.statSync(installPath);
    const hdr = verifyGgufFileHeader(installPath);
    if (stat.size === entry.expectedBytes && hdr.ok) {
      const sha = await computeFileSha256(installPath);
      if (sha === entry.expectedSha256) {
        diskRegistry.models[modelId] = {
          modelId: entry.id,
          name: entry.name,
          provider: "llama_cpp",
          runtime: "llama.cpp",
          format: "GGUF",
          installPath,
          status: "INSTALLED",
          compatibility: compat.compatibility,
          lastSuccessfulInferenceAt: diskRegistry.models[modelId]?.lastSuccessfulInferenceAt ?? null,
          lastInferenceLatencyMs: diskRegistry.models[modelId]?.lastInferenceLatencyMs ?? null,
          lastTokensPerSec: diskRegistry.models[modelId]?.lastTokensPerSec ?? null,
          modelVersion: `${entry.parameterCount}-${entry.quantization}`,
          storageBytes: stat.size,
          expectedBytes: entry.expectedBytes,
          sha256: sha,
          verifiedSha256: true,
          installedAt: diskRegistry.models[modelId]?.installedAt ?? Date.now(),
          updatedAt: Date.now(),
        };
        if (options?.autoActivate === true || !diskRegistry.activeModelId) {
          diskRegistry.activeModelId = modelId;
        }
        saveRegistryToDisk(diskRegistry);
        if (options?.autoActivate !== false && diskRegistry.activeModelId === modelId) {
          await initializeLocalModel(modelId);
        }
        return { ok: true, modelId, sha256: sha, storageBytes: stat.size };
      }
      // Corrupted existing file — remove so clean re-download proceeds
      fs.rmSync(installPath, { force: true });
    } else {
      fs.rmSync(installPath, { force: true });
    }
  }

  const controller = new AbortController();
  const existingPartSize = fs.existsSync(partPath) ? fs.statSync(partPath).size : 0;
  const canResume = existingPartSize > 0 && existingPartSize < entry.expectedBytes;

  const progress: LocalModelDownloadProgress = {
    modelId,
    active: true,
    downloadedBytes: canResume ? existingPartSize : 0,
    totalBytes: entry.expectedBytes,
    percent: canResume ? Math.round((existingPartSize / entry.expectedBytes) * 100) : 0,
    speedMbps: 0,
    etaSeconds: null,
    resumed: canResume,
    error: null,
  };
  activeDownloads.set(modelId, { controller, progress });

  diskRegistry.models[modelId] = {
    modelId: entry.id,
    name: entry.name,
    provider: "llama_cpp",
    runtime: "llama.cpp",
    format: "GGUF",
    installPath,
    status: "DOWNLOADING",
    compatibility: compat.compatibility,
    lastSuccessfulInferenceAt: null,
    lastInferenceLatencyMs: null,
    lastTokensPerSec: null,
    modelVersion: `${entry.parameterCount}-${entry.quantization}`,
    storageBytes: progress.downloadedBytes,
    expectedBytes: entry.expectedBytes,
    sha256: "",
    verifiedSha256: false,
    installedAt: null,
    updatedAt: Date.now(),
  };
  saveRegistryToDisk(diskRegistry);

  try {
    const headers: Record<string, string> = {};
    if (canResume) {
      headers.Range = `bytes=${existingPartSize}-`;
    }

    const resp = await fetch(entry.downloadUrl, {
      headers,
      redirect: "follow",
      signal: controller.signal,
    });

    if (!resp.ok || !resp.body) {
      throw new Error(`HuggingFace download failed (HTTP ${resp.status}).`);
    }

    const isResumedResponse = canResume && resp.status === 206;
    if (!isResumedResponse && existingPartSize > 0) {
      fs.rmSync(partPath, { force: true });
      progress.downloadedBytes = 0;
      progress.resumed = false;
    }

    const writeStream = fs.createWriteStream(partPath, {
      flags: isResumedResponse ? "a" : "w",
      mode: 0o600,
    });

    const reader = resp.body.getReader();
    const startedAt = Date.now();
    const startBytes = progress.downloadedBytes;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;

        await new Promise<void>((resolve, reject) => {
          const ok = writeStream.write(value, (err) => (err ? reject(err) : resolve()));
          if (!ok) {
            writeStream.once("drain", resolve);
          }
        });

        progress.downloadedBytes += value.byteLength;
        progress.percent = Math.min(99, Math.round((progress.downloadedBytes / entry.expectedBytes) * 100));
        const elapsedSec = Math.max(0.2, (Date.now() - startedAt) / 1000);
        const bytesDelta = progress.downloadedBytes - startBytes;
        const bytesPerSec = bytesDelta / elapsedSec;
        progress.speedMbps = Number(((bytesPerSec * 8) / (1024 * 1024)).toFixed(2));
        const remaining = Math.max(0, entry.expectedBytes - progress.downloadedBytes);
        progress.etaSeconds = bytesPerSec > 0 ? Math.ceil(remaining / bytesPerSec) : null;
      }
    } finally {
      await new Promise<void>((resolve) => writeStream.end(resolve));
    }

    const finalStat = fs.statSync(partPath);
    if (finalStat.size !== entry.expectedBytes) {
      throw new Error(
        `Downloaded size mismatch: got ${finalStat.size} bytes, expected ${entry.expectedBytes} bytes.`
      );
    }

    const header = verifyGgufFileHeader(partPath);
    if (!header.ok) {
      fs.rmSync(partPath, { force: true });
      throw new Error(`Invalid GGUF model binary: ${header.error}`);
    }

    const sha256 = await computeFileSha256(partPath);
    if (sha256 !== entry.expectedSha256) {
      fs.rmSync(partPath, { force: true });
      throw new Error(
        `SHA-256 checksum verification failed (got ${sha256.slice(0, 16)}..., expected ${entry.expectedSha256.slice(0, 16)}...).`
      );
    }

    fs.renameSync(partPath, installPath);
    progress.percent = 100;
    progress.active = false;

    diskRegistry.models[modelId] = {
      modelId: entry.id,
      name: entry.name,
      provider: "llama_cpp",
      runtime: "llama.cpp",
      format: "GGUF",
      installPath,
      status: "INSTALLED",
      compatibility: compat.compatibility,
      lastSuccessfulInferenceAt: null,
      lastInferenceLatencyMs: null,
      lastTokensPerSec: null,
      modelVersion: `${entry.parameterCount}-${entry.quantization}`,
      storageBytes: finalStat.size,
      expectedBytes: entry.expectedBytes,
      sha256,
      verifiedSha256: true,
      installedAt: Date.now(),
      updatedAt: Date.now(),
    };
    if (options?.autoActivate === true || !diskRegistry.activeModelId) {
      diskRegistry.activeModelId = modelId;
    }
    saveRegistryToDisk(diskRegistry);
    recordModelInstallationEvent({
      modelId,
      eventType: "download_completed",
      status: "INSTALLED",
      bytesDownloaded: finalStat.size,
      sha256,
    });

    if (options?.autoActivate !== false && diskRegistry.activeModelId === modelId) {
      await initializeLocalModel(modelId);
    }

    return { ok: true, modelId, sha256, storageBytes: finalStat.size };
  } catch (err) {
    const errMsg = controller.signal.aborted
      ? "Download cancelled by user (partial file preserved for resume)."
      : err instanceof Error
      ? err.message
      : "Model download failed.";
    const isCorruptedErr = /SHA-256|Invalid GGUF|size mismatch/i.test(errMsg);
    progress.active = false;
    progress.error = errMsg;
    diskRegistry.models[modelId] = {
      ...(diskRegistry.models[modelId] ?? {
        modelId: entry.id,
        name: entry.name,
        provider: "llama_cpp",
        runtime: "llama.cpp",
        format: "GGUF",
        installPath,
        lastSuccessfulInferenceAt: null,
        lastInferenceLatencyMs: null,
        lastTokensPerSec: null,
        modelVersion: `${entry.parameterCount}-${entry.quantization}`,
        expectedBytes: entry.expectedBytes,
        sha256: "",
        verifiedSha256: false,
        installedAt: null,
      }),
      status: isCorruptedErr ? "CORRUPTED" : "ERROR",
      storageBytes: fs.existsSync(partPath) ? fs.statSync(partPath).size : 0,
      errorMessage: errMsg,
      updatedAt: Date.now(),
    };
    saveRegistryToDisk(diskRegistry);
    recordModelInstallationEvent({
      modelId,
      eventType: "download_failed",
      status: isCorruptedErr ? "CORRUPTED" : "ERROR",
      bytesDownloaded: progress.downloadedBytes,
      errorMessage: errMsg,
    });
    return { ok: false, modelId, error: errMsg };
  } finally {
    activeDownloads.delete(modelId);
  }
}

export function cancelLocalModelDownload(modelId: string): boolean {
  const active = activeDownloads.get(modelId);
  if (!active) return false;
  active.controller.abort();
  return true;
}

export async function deleteInstalledLocalModel(modelId: string): Promise<{
  ok: boolean;
  freedBytes: number;
  error?: string;
}> {
  const entry = LOCAL_MODEL_CATALOG.find((m) => m.id === modelId);
  if (!entry) {
    return { ok: false, freedBytes: 0, error: `Unknown model '${modelId}'.` };
  }

  cancelLocalModelDownload(modelId);
  if (runtime.modelId === modelId) {
    await unloadLocalModel();
  }

  let freedBytes = 0;
  const installPath = resolveModelInstallPath(entry);
  const partPath = `${installPath}.part`;
  for (const p of [installPath, partPath]) {
    if (fs.existsSync(p)) {
      try {
        freedBytes += fs.statSync(p).size;
        fs.rmSync(p, { force: true });
      } catch {
        // Ignore individual removal issue
      }
    }
  }
  const modelDir = path.dirname(installPath);
  if (fs.existsSync(modelDir)) {
    try {
      const rem = fs.readdirSync(modelDir);
      if (rem.length === 0) fs.rmdirSync(modelDir);
    } catch {
      // Ignore
    }
  }

  delete diskRegistry.models[modelId];
  deleteDbModelRegistryRecord(modelId);
  recordModelInstallationEvent({
    modelId,
    eventType: "deleted",
    status: "NOT_INSTALLED",
    bytesDownloaded: 0,
  });
  if (diskRegistry.activeModelId === modelId) {
    const nextInstalled = Object.values(diskRegistry.models).find((m) => m.status === "INSTALLED");
    diskRegistry.activeModelId = nextInstalled?.modelId ?? null;
  }
  saveRegistryToDisk(diskRegistry);

  return { ok: true, freedBytes };
}

export async function bootstrapLocalLlmOnStartup(): Promise<void> {
  if (startupBootstrapPromise) return startupBootstrapPromise;
  startupBootstrapPromise = (async () => {
    try {
      inspectLocalStorageReport();
      ensureLlamaCppRuntimeReady();
      reloadLocalRegistryFromDisk();
      verifyInstalledModelFilesOnDisk();

      if (!diskRegistry.autoLoadOnStartup) return;

      let targetId = diskRegistry.activeModelId;
      if (targetId) {
        const rec = diskRegistry.models[targetId];
        if (!rec || rec.status !== "INSTALLED") {
          const fallbackInstalled = Object.values(diskRegistry.models).find(
            (m) => m.status === "INSTALLED"
          );
          if (fallbackInstalled) {
            targetId = fallbackInstalled.modelId;
            diskRegistry.activeModelId = targetId;
            saveRegistryToDisk(diskRegistry);
          } else {
            runtime.state =
              rec?.status === "CORRUPTED" || rec?.status === "INCOMPATIBLE" || rec?.status === "ERROR"
                ? rec.status
                : "UNAVAILABLE";
            runtime.lastError =
              rec?.errorMessage || `Persisted active model '${targetId}' is missing or unavailable.`;
            return;
          }
        }
      } else {
        const anyInstalled = Object.values(diskRegistry.models).find((m) => m.status === "INSTALLED");
        if (anyInstalled) {
          targetId = anyInstalled.modelId;
          diskRegistry.activeModelId = targetId;
          saveRegistryToDisk(diskRegistry);
        }
      }

      if (targetId) {
        await initializeLocalModel(targetId);
      }
    } catch (err) {
      runtime.state = "ERROR";
      runtime.lastError =
        err instanceof Error ? err.message : "Local LLM startup initialization failed.";
    }
  })();
  return startupBootstrapPromise;
}

export async function waitForStartupModelReady(timeoutMs = 30_000): Promise<void> {
  if (!startupBootstrapPromise) return;
  if (
    runtime.state === "INFERENCE_VERIFIED" ||
    runtime.state === "INFERENCE_TEST_PASSED"
  ) {
    return;
  }
  await Promise.race([
    startupBootstrapPromise,
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

export function resetStartupBootstrapForTest(): void {
  startupBootstrapPromise = null;
}

export function getManagedLocalLlmEndpoint(): {
  operational: boolean;
  endpointUrl: string | null;
  modelId: string | null;
  modelName: string | null;
  lifecycleState: LocalModelLifecycleState;
} {
  // Strictly mark operational ONLY after real inference verification has passed
  const operational =
    Boolean(runtime.port && runtime.process && runtime.modelId) &&
    (runtime.state === "INFERENCE_VERIFIED" || runtime.state === "INFERENCE_TEST_PASSED");
  const entry = runtime.modelId
    ? LOCAL_MODEL_CATALOG.find((m) => m.id === runtime.modelId)
    : undefined;
  return {
    operational,
    endpointUrl: operational && runtime.port ? `http://127.0.0.1:${runtime.port}` : null,
    modelId: runtime.modelId,
    modelName: entry?.name ?? runtime.modelId,
    lifecycleState: runtime.state,
  };
}

export function getLocalModelViews(): LocalModelView[] {
  const hw = inspectServerHardware();
  return LOCAL_MODEL_CATALOG.map((entry) => {
    const installPath = resolveModelInstallPath(entry);
    const partPath = `${installPath}.part`;
    const fileExists = fs.existsSync(installPath);
    const partBytes = fs.existsSync(partPath) ? fs.statSync(partPath).size : 0;
    const rec = diskRegistry.models[entry.id];
    const dl = activeDownloads.get(entry.id)?.progress ?? null;
    const compat = evaluateCatalogCompatibility(entry, hw, fileExists);

    let lifecycleState: LocalModelLifecycleState = "NOT_INSTALLED";
    if (dl?.active) {
      lifecycleState = "DOWNLOADING";
    } else if (runtime.modelId === entry.id) {
      lifecycleState = runtime.state;
    } else if (rec) {
      lifecycleState = rec.status;
    } else if (fileExists) {
      lifecycleState = "INSTALLED";
    }

    const storageBytes = fileExists
      ? fs.statSync(installPath).size
      : partBytes > 0
      ? partBytes
      : rec?.storageBytes ?? 0;

    const isOperational =
      runtime.modelId === entry.id &&
      Boolean(runtime.port && runtime.process) &&
      (runtime.state === "INFERENCE_VERIFIED" || runtime.state === "INFERENCE_TEST_PASSED");

    return {
      id: entry.id,
      name: entry.name,
      family: entry.family,
      parameterCount: entry.parameterCount,
      quantization: entry.quantization,
      format: entry.format,
      runtime: entry.runtime,
      provider: "llama_cpp",
      license: entry.license,
      licenseUrl: entry.licenseUrl,
      contextWindow: entry.contextWindow,
      minRamMb: entry.minRamMb,
      recommendedRamMb: entry.recommendedRamMb,
      expectedBytes: entry.expectedBytes,
      expectedSha256: entry.expectedSha256,
      capabilities: entry.capabilities,
      description: entry.description,
      installPath,
      lifecycleState,
      isActiveSelection: diskRegistry.activeModelId === entry.id,
      isOperational,
      compatibility: compat.compatibility,
      compatibilityReason: compat.reason,
      storageBytes,
      partialBytes: partBytes,
      verifiedSha256: Boolean(rec?.verifiedSha256),
      lastSuccessfulInferenceAt:
        runtime.modelId === entry.id
          ? runtime.lastInferenceAt ?? rec?.lastSuccessfulInferenceAt ?? null
          : rec?.lastSuccessfulInferenceAt ?? null,
      lastInferenceLatencyMs:
        runtime.modelId === entry.id
          ? runtime.lastInferenceLatencyMs ?? rec?.lastInferenceLatencyMs ?? null
          : rec?.lastInferenceLatencyMs ?? null,
      lastTokensPerSec:
        runtime.modelId === entry.id
          ? runtime.lastTokensPerSec ?? rec?.lastTokensPerSec ?? null
          : rec?.lastTokensPerSec ?? null,
      lastInferenceSample:
        runtime.modelId === entry.id
          ? runtime.lastInferenceSample ?? rec?.lastInferenceSample
          : rec?.lastInferenceSample,
      errorMessage:
        runtime.modelId === entry.id
          ? runtime.lastError ?? rec?.errorMessage
          : rec?.errorMessage,
      downloadProgress: dl,
    };
  });
}

export function getLocalLlmDiagnostics(): LocalLlmDiagnosticsReport {
  verifyInstalledModelFilesOnDisk();
  const hw = inspectServerHardware();
  const storage = inspectLocalStorageReport();
  const models = getLocalModelViews();
  const totalStorageBytes = models.reduce((sum, m) => sum + m.storageBytes, 0);
  const activeEntry = diskRegistry.activeModelId
    ? LOCAL_MODEL_CATALOG.find((m) => m.id === diskRegistry.activeModelId)
    : undefined;
  const endpointInfo = getManagedLocalLlmEndpoint();

  return {
    checkedAt: Date.now(),
    manifestVersion: LOCAL_MANIFEST_VERSION,
    schemaVersion: diskRegistry.schemaVersion,
    registryHealthy: !registryRecoveredFromBackup,
    registryRecoveredFromBackup,
    registryNote: registryLoadNote,
    runtimeAvailable: hw.llamaCppBinaryAvailable,
    runtimePath: hw.llamaCppBinaryPath,
    runtimeProcessAlive: Boolean(runtime.process && runtime.port),
    runtimePort: runtime.port,
    activeModelId: diskRegistry.activeModelId,
    activeModelName: activeEntry?.name ?? null,
    lifecycleState: endpointInfo.operational
      ? runtime.state
      : runtime.modelId
      ? runtime.state
      : diskRegistry.activeModelId
      ? models.find((m) => m.id === diskRegistry.activeModelId)?.lifecycleState ?? "UNAVAILABLE"
      : "NOT_INSTALLED",
    operational: endpointInfo.operational,
    lastInferenceAt: runtime.lastInferenceAt,
    lastInferenceLatencyMs: runtime.lastInferenceLatencyMs,
    lastTokensPerSec: runtime.lastTokensPerSec,
    lastError: runtime.lastError ?? models.find((m) => m.id === diskRegistry.activeModelId)?.errorMessage ?? null,
    totalStorageBytes,
    storage,
    hardware: hw,
    models,
  };
}
