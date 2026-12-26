import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { getProviderHealth } from "./aiProviders.ts";
import { listAutonomousJobs, retryAutonomousJob } from "./autonomousWorker.ts";
import { getDatabaseStatusSnapshot } from "./database.ts";
import { analyzeIdeProjectDiagnostics, listIdeProjects, runIdeCommand } from "./ideWorkspace.ts";
import {
  getLocalLlmDiagnostics,
  initializeLocalModel,
  verifyInstalledModelFilesOnDisk,
} from "./localLlmManager.ts";
import { getSecurityAuditLogs, recordSecurityAudit } from "./safetyGuardian.ts";
import { listUniversalKnowledge, reprocessKnowledgeEntry } from "./universalLearning.ts";

const execFileAsync = promisify(execFile);

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const HEALING_FILE = path.join(DATA_DIR, "self-healing.json");
const CHECKPOINT_DIR = path.join(DATA_DIR, "recovery-checkpoints");

export type HealthSeverity = "healthy" | "degraded" | "critical";

export interface ModuleHealthCheck {
  module: string;
  status: HealthSeverity;
  detail: string;
  latencyMs: number;
  lastCheckedAt: number;
}

export interface RecordedSystemError {
  id: string;
  module: string;
  severity: "low" | "medium" | "high";
  message: string;
  occurrences: number;
  firstSeenAt: number;
  lastSeenAt: number;
  resolved: boolean;
}

export interface RepairActionRecord {
  id: string;
  targetModule: string;
  issue: string;
  plan: string;
  risky: boolean;
  approved: boolean;
  status: "proposed" | "applied" | "rolled_back" | "failed";
  checkpointPath?: string;
  resultDetail: string;
  createdAt: number;
  appliedAt?: number;
}

export interface VerificationRunSummary {
  ranAt: number;
  command: string;
  ok: boolean;
  passedCount: number;
  failedCount: number;
  durationMs: number;
  outputPreview: string;
  knownLimitations: string[];
}

interface SelfHealingDiskState {
  errors: RecordedSystemError[];
  repairs: RepairActionRecord[];
  lastVerification?: VerificationRunSummary;
}

let healingState: SelfHealingDiskState = (() => {
  try {
    if (fs.existsSync(HEALING_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(HEALING_FILE, "utf8")) as Partial<SelfHealingDiskState>;
      return {
        errors: Array.isArray(parsed.errors) ? parsed.errors.slice(0, 80) : [],
        repairs: Array.isArray(parsed.repairs) ? parsed.repairs.slice(0, 80) : [],
        lastVerification: parsed.lastVerification,
      };
    }
  } catch {
    // Start fresh
  }
  return { errors: [], repairs: [] };
})();

function saveHealingState(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(HEALING_FILE, JSON.stringify(healingState, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // Non-fatal
  }
}

export function recordSystemError(params: {
  module: string;
  message: string;
  severity?: "low" | "medium" | "high";
}): RecordedSystemError {
  const cleanMsg = String(params.message || "Unknown error").slice(0, 300);
  const mod = String(params.module || "core").slice(0, 60);
  const now = Date.now();
  const existing = healingState.errors.find(
    (e) => !e.resolved && e.module === mod && e.message === cleanMsg
  );
  if (existing) {
    existing.occurrences += 1;
    existing.lastSeenAt = now;
    if (params.severity === "high") existing.severity = "high";
    saveHealingState();
    return existing;
  }

  const entry: RecordedSystemError = {
    id: `err-${now}-${Math.random().toString(36).slice(2, 6)}`,
    module: mod,
    severity: params.severity ?? "medium",
    message: cleanMsg,
    occurrences: 1,
    firstSeenAt: now,
    lastSeenAt: now,
    resolved: false,
  };
  healingState.errors.unshift(entry);
  if (healingState.errors.length > 80) healingState.errors.length = 80;
  saveHealingState();
  return entry;
}

export function createRecoveryCheckpoint(label: string): string {
  fs.mkdirSync(CHECKPOINT_DIR, { recursive: true });
  const stamp = `${Date.now()}-${label.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 30)}`;
  const targetDir = path.join(CHECKPOINT_DIR, stamp);
  fs.mkdirSync(targetDir, { recursive: true });
  if (fs.existsSync(DATA_DIR)) {
    for (const file of fs.readdirSync(DATA_DIR)) {
      if (file.endsWith(".json")) {
        try {
          fs.copyFileSync(path.join(DATA_DIR, file), path.join(targetDir, file));
        } catch {
          // Ignore individual copy failure
        }
      }
    }
  }
  return targetDir;
}

export function runModuleHealthDiagnostics(): {
  overallStatus: HealthSeverity;
  checkedAt: number;
  resources: {
    rssMb: number;
    heapUsedMb: number;
    heapTotalMb: number;
    systemFreeMb: number;
    systemTotalMb: number;
    cpuCores: number;
    loadAvg1m: number;
    uptimeSec: number;
  };
  checks: ModuleHealthCheck[];
  suggestedRepairs: RepairActionRecord[];
  repeatedFailures: RecordedSystemError[];
} {
  const checkedAt = Date.now();
  const checks: ModuleHealthCheck[] = [];
  const suggestedRepairs: RepairActionRecord[] = [];

  // 1. Storage & JSON Vault Integrity Probe
  const t0 = Date.now();
  const corruptedFiles: string[] = [];
  if (fs.existsSync(DATA_DIR)) {
    for (const entry of fs.readdirSync(DATA_DIR)) {
      if (!entry.endsWith(".json")) continue;
      try {
        JSON.parse(fs.readFileSync(path.join(DATA_DIR, entry), "utf8"));
      } catch {
        corruptedFiles.push(entry);
      }
    }
  }
  checks.push({
    module: "Persistent Data Stores (.aether-data)",
    status: corruptedFiles.length > 0 ? "critical" : "healthy",
    detail:
      corruptedFiles.length > 0
        ? `Corrupted JSON file(s) detected: ${corruptedFiles.join(", ")}`
        : "All persistent JSON stores parsed cleanly.",
    latencyMs: Date.now() - t0,
    lastCheckedAt: checkedAt,
  });
  for (const file of corruptedFiles) {
    suggestedRepairs.push({
      id: `rep-json-${file}`,
      targetModule: "Persistent Data Stores",
      issue: `Corrupted JSON in ${file}`,
      plan: `Snapshot ${file} to recovery checkpoint and reset to valid empty state.`,
      risky: true,
      approved: false,
      status: "proposed",
      resultDetail: "Awaiting user approval before resetting corrupted store.",
      createdAt: checkedAt,
    });
  }

  // 1B. SQLite Schema v2, Knowledge Chunks & Portability Config Probes
  const tDb = Date.now();
  const dbSnap = getDatabaseStatusSnapshot();
  const kbEntriesCount = dbSnap.tableCounts.knowledge_entries ?? 0;
  const kbChunksCount = dbSnap.tableCounts.knowledge_chunks ?? 0;
  const dbNeedsAttention =
    !dbSnap.connected ||
    dbSnap.schemaVersion < 2 ||
    dbSnap.integrityStatus !== "ok" ||
    (kbEntriesCount > 0 && kbChunksCount === 0);
  checks.push({
    module: "SQLite v2 & Knowledge RAG Index",
    status: !dbSnap.connected || dbSnap.integrityStatus !== "ok" ? "critical" : dbNeedsAttention ? "degraded" : "healthy",
    detail: `Connected=${dbSnap.connected} · schema v${dbSnap.schemaVersion} · integrity=${dbSnap.integrityStatus} · entries=${kbEntriesCount} · chunks=${kbChunksCount}`,
    latencyMs: Date.now() - tDb,
    lastCheckedAt: checkedAt,
  });
  if (kbEntriesCount > 0 && kbChunksCount === 0) {
    suggestedRepairs.push({
      id: `rep-kb-chunks-${checkedAt}`,
      targetModule: "SQLite v2 & Knowledge RAG Index",
      issue: `${kbEntriesCount} knowledge entries exist with 0 indexed RAG chunks.`,
      plan: "Reprocess stored knowledge entries to rebuild SQLite vector chunks safely.",
      risky: false,
      approved: false,
      status: "proposed",
      resultDetail: "Safe non-destructive RAG chunk rebuild available.",
      createdAt: checkedAt,
    });
  }

  const firebaseConfigPath = path.resolve(process.cwd(), "firebase-applet-config.json");
  let firebaseValid = false;
  let firebaseProjectId = "missing";
  try {
    if (fs.existsSync(firebaseConfigPath)) {
      const cfg = JSON.parse(fs.readFileSync(firebaseConfigPath, "utf8")) as Record<string, unknown>;
      firebaseValid = Boolean(
        cfg.projectId && cfg.apiKey && (cfg.appId || cfg.firestoreDatabaseId)
      );
      firebaseProjectId = String(cfg.projectId || "unknown");
    }
  } catch {
    firebaseValid = false;
  }

  const manifestPath = path.resolve(process.cwd(), "local-models.manifest.json");
  let manifestValid = false;
  let manifestVersion = "missing";
  try {
    if (fs.existsSync(manifestPath)) {
      const man = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
      manifestValid = Boolean(man.manifestVersion && Array.isArray(man.models));
      manifestVersion = String(man.manifestVersion || "unknown");
    }
  } catch {
    manifestValid = false;
  }

  checks.push({
    module: "Portability Manifests (Firebase & Local Models)",
    status: firebaseValid && manifestValid ? "healthy" : "degraded",
    detail: `Firebase config=${firebaseValid ? firebaseProjectId : "missing/invalid"} · Model manifest=${manifestValid ? `v${manifestVersion}` : "missing/invalid"}`,
    latencyMs: 0,
    lastCheckedAt: checkedAt,
  });

  // 2. AI Provider & Model Router + Local LLM Probe
  const t1 = Date.now();
  const provider = getProviderHealth();
  const localDiag = getLocalLlmDiagnostics();
  const hasAnyGenerativeLlm = provider.online || Boolean(provider.configuredProviders.ollama) || localDiag.operational;
  checks.push({
    module: "AI Model Router",
    status: hasAnyGenerativeLlm ? "healthy" : "degraded",
    detail: localDiag.operational
      ? `Local LLM operational (${localDiag.activeModelName || localDiag.activeModelId} via llama.cpp · port ${localDiag.runtimePort}${localDiag.lastTokensPerSec ? ` · ${localDiag.lastTokensPerSec} tok/s` : ""})`
      : provider.online
      ? `Online (${provider.activeProvider}: ${provider.modelLabel})`
      : "No cloud or local LLM ready; fallback diagnostics active.",
    latencyMs: Date.now() - t1,
    lastCheckedAt: checkedAt,
  });

  const brokenLocalModels = localDiag.models.filter(
    (m) =>
      m.lifecycleState === "ERROR" ||
      m.lifecycleState === "UNAVAILABLE" ||
      m.lifecycleState === "CORRUPTED" ||
      m.lifecycleState === "INCOMPATIBLE"
  );
  const isCommercialCleanEmpty = localDiag.models.length === 0 && !localDiag.runtimeAvailable;
  checks.push({
    module: "Local Inference Runtime",
    status: isCommercialCleanEmpty
      ? "healthy"
      : !localDiag.runtimeAvailable || brokenLocalModels.length > 0
      ? "degraded"
      : localDiag.operational
      ? "healthy"
      : "degraded",
    detail: isCommercialCleanEmpty
      ? "Commercial-clean mode (third-party weights/runtime removed). Connect a self-hosted endpoint or Cloud API if needed."
      : localDiag.operational
      ? `${localDiag.lifecycleState} · ${localDiag.activeModelId} · Registry ${localDiag.registryHealthy ? "clean" : "recovered"}`
      : localDiag.lastError || `Runtime available=${localDiag.runtimeAvailable}, state=${localDiag.lifecycleState}`,
    latencyMs: Date.now() - t1,
    lastCheckedAt: checkedAt,
  });

  if (localDiag.activeModelId && !localDiag.operational && localDiag.runtimeAvailable) {
    const activeEntry = localDiag.models.find((m) => m.id === localDiag.activeModelId);
    if (activeEntry && activeEntry.storageBytes === activeEntry.expectedBytes) {
      suggestedRepairs.push({
        id: `rep-local-llm-restart-${checkedAt}`,
        targetModule: "Local GGUF Runtime (llama.cpp)",
        issue: `Local model '${activeEntry.name}' is installed on disk but runtime state is ${localDiag.lifecycleState}.`,
        plan: "Restart local llama-server process and run live inference verification.",
        risky: false,
        approved: false,
        status: "proposed",
        resultDetail: "Safe non-destructive runtime recovery available.",
        createdAt: checkedAt,
      });
    }
  }

  // 3. Autonomous Worker Stalled Job Probe
  const t2 = Date.now();
  const jobs = listAutonomousJobs();
  const stalledJobs = jobs.filter(
    (j) => j.status === "running" && checkedAt - j.updatedAt > 90_000
  );
  const failedJobs = jobs.filter((j) => j.status === "failed");
  checks.push({
    module: "Autonomous Agent Worker",
    status: stalledJobs.length > 0 ? "degraded" : "healthy",
    detail:
      stalledJobs.length > 0
        ? `${stalledJobs.length} stalled running job(s) detected (>90s without update).`
        : `${jobs.length} tracked job(s), ${failedJobs.length} failed.`,
    latencyMs: Date.now() - t2,
    lastCheckedAt: checkedAt,
  });
  if (stalledJobs.length > 0) {
    suggestedRepairs.push({
      id: `rep-worker-stalled-${checkedAt}`,
      targetModule: "Autonomous Agent Worker",
      issue: `${stalledJobs.length} job(s) stuck in running state`,
      plan: "Re-queue stalled jobs safely after saving recovery checkpoint.",
      risky: false,
      approved: false,
      status: "proposed",
      resultDetail: "Safe non-destructive recovery available.",
      createdAt: checkedAt,
    });
  }

  // 4. MASTER IDE Workspace Probe
  const t3 = Date.now();
  const ideProjects = listIdeProjects();
  let ideFindings = 0;
  for (const proj of ideProjects.slice(0, 6)) {
    try {
      const diag = analyzeIdeProjectDiagnostics(proj.id);
      ideFindings += diag.securityAndDependencies.findings.length;
    } catch {
      ideFindings += 1;
    }
  }
  checks.push({
    module: "MASTER IDE Sandbox",
    status: ideFindings > 0 ? "degraded" : "healthy",
    detail: `${ideProjects.length} sandbox project(s) scanned; ${ideFindings} static security/syntax notice(s).`,
    latencyMs: Date.now() - t3,
    lastCheckedAt: checkedAt,
  });

  // 5. Security Guardian Probe
  const t4 = Date.now();
  const secLogs = getSecurityAuditLogs();
  const recentHighBlocks = secLogs.filter(
    (l) => l.severity === "high" && l.decision === "blocked" && checkedAt - l.timestamp < 3600_000
  );
  checks.push({
    module: "Safety Guardian & Security",
    status: recentHighBlocks.length >= 5 ? "degraded" : "healthy",
    detail: `${secLogs.length} audit record(s); ${recentHighBlocks.length} high-severity block(s) in last hour.`,
    latencyMs: Date.now() - t4,
    lastCheckedAt: checkedAt,
  });

  // 6. Resource & Memory Pressure Probe
  const mem = process.memoryUsage();
  const rssMb = Math.round(mem.rss / (1024 * 1024));
  const heapUsedMb = Math.round(mem.heapUsed / (1024 * 1024));
  const heapTotalMb = Math.round(mem.heapTotal / (1024 * 1024));
  const systemFreeMb = Math.round(os.freemem() / (1024 * 1024));
  const systemTotalMb = Math.round(os.totalmem() / (1024 * 1024));
  const loadAvg1m = Number((os.loadavg()[0] ?? 0).toFixed(2));
  checks.push({
    module: "Node Runtime & Memory",
    status: rssMb > 1400 ? "degraded" : "healthy",
    detail: `RSS ${rssMb} MB · Heap ${heapUsedMb}/${heapTotalMb} MB · Free RAM ${systemFreeMb} MB.`,
    latencyMs: 0,
    lastCheckedAt: checkedAt,
  });

  const overallStatus: HealthSeverity = checks.some((c) => c.status === "critical")
    ? "critical"
    : checks.some((c) => c.status === "degraded")
    ? "degraded"
    : "healthy";

  const repeatedFailures = healingState.errors.filter((e) => !e.resolved && e.occurrences >= 2);

  return {
    overallStatus,
    checkedAt,
    resources: {
      rssMb,
      heapUsedMb,
      heapTotalMb,
      systemFreeMb,
      systemTotalMb,
      cpuCores: os.cpus().length,
      loadAvg1m,
      uptimeSec: Math.round(process.uptime()),
    },
    checks,
    suggestedRepairs,
    repeatedFailures,
  };
}

export async function executeControlledRepair(params: {
  action:
    | "requeue_stalled_jobs"
    | "resolve_errors"
    | "run_ide_diagnostics"
    | "reset_corrupted_json"
    | "reverify_local_models"
    | "restart_local_llm"
    | "reverify_knowledge_db";
  targetFile?: string;
  approved?: boolean;
}): Promise<RepairActionRecord> {
  const now = Date.now();
  const checkpointPath = createRecoveryCheckpoint(params.action);

  if (params.action === "reverify_knowledge_db") {
    const entries = listUniversalKnowledge();
    let totalChunks = 0;
    for (const e of entries) {
      const res = await reprocessKnowledgeEntry(e.id);
      totalChunks += res.chunksCreated;
    }
    const rec: RepairActionRecord = {
      id: `rep-${now}`,
      targetModule: "SQLite v2 & Knowledge RAG Index",
      issue: "Rebuild knowledge RAG chunks and SQLite index",
      plan: "Re-chunk and re-embed stored universal knowledge entries non-destructively.",
      risky: false,
      approved: true,
      status: "applied",
      checkpointPath,
      resultDetail: `Reprocessed ${entries.length} knowledge entries (${totalChunks} chunks).`,
      createdAt: now,
      appliedAt: now,
    };
    healingState.repairs.unshift(rec);
    saveHealingState();
    return rec;
  }

  if (params.action === "reverify_local_models") {
    verifyInstalledModelFilesOnDisk();
    const diag = getLocalLlmDiagnostics();
    const rec: RepairActionRecord = {
      id: `rep-${now}`,
      targetModule: "Local GGUF Runtime (llama.cpp)",
      issue: "Model file & registry integrity check",
      plan: "Scan .aether-models/weights against catalog GGUF headers and expected byte sizes.",
      risky: false,
      approved: true,
      status: "applied",
      checkpointPath,
      resultDetail: `Checked ${diag.models.length} catalog entries; active=${diag.activeModelId || "none"}, state=${diag.lifecycleState}.`,
      createdAt: now,
      appliedAt: now,
    };
    healingState.repairs.unshift(rec);
    saveHealingState();
    return rec;
  }

  if (params.action === "restart_local_llm") {
    verifyInstalledModelFilesOnDisk();
    const diag = getLocalLlmDiagnostics();
    const targetId =
      diag.activeModelId ||
      diag.models.find((m) => m.lifecycleState === "INSTALLED")?.id ||
      null;
    if (!targetId) {
      throw new Error("No installed local GGUF model found to initialize.");
    }
    const initRes = await initializeLocalModel(targetId);
    const rec: RepairActionRecord = {
      id: `rep-${now}`,
      targetModule: "Local GGUF Runtime (llama.cpp)",
      issue: `Restart local inference runtime for ${targetId}`,
      plan: "Spawn llama-server and verify live chat completion output.",
      risky: false,
      approved: true,
      status: initRes.ok ? "applied" : "failed",
      checkpointPath,
      resultDetail: initRes.ok
        ? `Initialized ${targetId} cleanly (${initRes.lifecycleState}, ${initRes.inferenceLatencyMs ?? 0}ms).`
        : initRes.error || "Failed to initialize local model.",
      createdAt: now,
      appliedAt: now,
    };
    healingState.repairs.unshift(rec);
    saveHealingState();
    return rec;
  }

  if (params.action === "reset_corrupted_json") {
    if (!params.approved) {
      throw new Error("Resetting corrupted store files requires explicit user approval (approved=true).");
    }
    const safeName = path.basename(String(params.targetFile || ""));
    if (!safeName.endsWith(".json")) {
      throw new Error("Valid .json filename is required.");
    }
    const targetPath = path.join(DATA_DIR, safeName);
    if (fs.existsSync(targetPath)) {
      fs.writeFileSync(targetPath, "{}", "utf8");
    }
    const rec: RepairActionRecord = {
      id: `rep-${now}`,
      targetModule: "Persistent Data Stores",
      issue: `Corrupted ${safeName}`,
      plan: "Saved checkpoint and reset file to empty JSON object.",
      risky: true,
      approved: true,
      status: "applied",
      checkpointPath,
      resultDetail: `Reset ${safeName} cleanly after checkpoint.`,
      createdAt: now,
      appliedAt: now,
    };
    healingState.repairs.unshift(rec);
    saveHealingState();
    return rec;
  }

  if (params.action === "requeue_stalled_jobs") {
    const jobs = listAutonomousJobs();
    const stalled = jobs.filter((j) => j.status === "running" && now - j.updatedAt > 90_000);
    for (const j of stalled) {
      retryAutonomousJob(j.id);
    }
    const rec: RepairActionRecord = {
      id: `rep-${now}`,
      targetModule: "Autonomous Agent Worker",
      issue: `${stalled.length} stalled job(s)`,
      plan: "Re-queue stalled autonomous jobs cleanly.",
      risky: false,
      approved: true,
      status: "applied",
      checkpointPath,
      resultDetail: `Re-queued ${stalled.length} stalled job(s).`,
      createdAt: now,
      appliedAt: now,
    };
    healingState.repairs.unshift(rec);
    saveHealingState();
    return rec;
  }

  if (params.action === "resolve_errors") {
    let resolvedCount = 0;
    for (const err of healingState.errors) {
      if (!err.resolved) {
        err.resolved = true;
        resolvedCount += 1;
      }
    }
    const rec: RepairActionRecord = {
      id: `rep-${now}`,
      targetModule: "Error Tracker",
      issue: `${resolvedCount} open error record(s)`,
      plan: "Archive resolved system error markers after checkpoint.",
      risky: false,
      approved: true,
      status: "applied",
      checkpointPath,
      resultDetail: `Marked ${resolvedCount} error record(s) resolved.`,
      createdAt: now,
      appliedAt: now,
    };
    healingState.repairs.unshift(rec);
    saveHealingState();
    return rec;
  }

  // run_ide_diagnostics
  const projects = listIdeProjects();
  const summaries: string[] = [];
  for (const proj of projects.slice(0, 4)) {
    const res = await runIdeCommand(proj.id, { mode: "diagnostics" });
    summaries.push(`${proj.id}: ${res.ok ? "OK" : res.stderr || "Issues"}`);
  }
  const rec: RepairActionRecord = {
    id: `rep-${now}`,
    targetModule: "MASTER IDE Sandbox",
    issue: "Workspace syntax/JSON verification",
    plan: "Run non-destructive diagnostics across sandbox projects.",
    risky: false,
    approved: true,
    status: "applied",
    checkpointPath,
    resultDetail: summaries.join(" | ") || "No projects found.",
    createdAt: now,
    appliedAt: now,
  };
  healingState.repairs.unshift(rec);
  recordSecurityAudit({
    category: "action_gate",
    severity: "low",
    target: "self_healing",
    decision: "allowed",
    reason: `Controlled repair executed: ${params.action}`,
  });
  saveHealingState();
  return rec;
}

export function getSelfHealingSnapshot(): {
  errors: RecordedSystemError[];
  repairs: RepairActionRecord[];
  lastVerification?: VerificationRunSummary;
} {
  return {
    errors: [...healingState.errors],
    repairs: [...healingState.repairs],
    lastVerification: healingState.lastVerification,
  };
}

export async function runLiveTypecheckVerification(): Promise<VerificationRunSummary> {
  const started = Date.now();
  try {
    const { stdout, stderr } = await execFileAsync("npx", ["--no-install", "tsc", "--noEmit"], {
      cwd: process.cwd(),
      timeout: 25_000,
    });
    const summary: VerificationRunSummary = {
      ranAt: Date.now(),
      command: "tsc --noEmit",
      ok: true,
      passedCount: 1,
      failedCount: 0,
      durationMs: Date.now() - started,
      outputPreview: (stdout || stderr || "TypeScript type check passed with zero errors.").slice(0, 800),
      knownLimitations: [
        "Type check validates static TypeScript types; runtime LLM calls depend on configured API keys.",
        "Android APK compilation requires Android SDK/Gradle on a build host.",
      ],
    };
    healingState.lastVerification = summary;
    saveHealingState();
    return summary;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    recordSystemError({ module: "TypeScript Compiler", message: msg, severity: "high" });
    const summary: VerificationRunSummary = {
      ranAt: Date.now(),
      command: "tsc --noEmit",
      ok: false,
      passedCount: 0,
      failedCount: 1,
      durationMs: Date.now() - started,
      outputPreview: msg.slice(0, 800),
      knownLimitations: ["Static type check reported errors."],
    };
    healingState.lastVerification = summary;
    saveHealingState();
    return summary;
  }
}

export interface EcosystemSelfRepairAudit {
  ok: boolean;
  checkedAt: number;
  overallStatus: HealthSeverity;
  moduleDiagnostics: ReturnType<typeof runModuleHealthDiagnostics>;
  database: {
    connected: boolean;
    schemaVersion: number;
    integrityStatus: string;
    ftsOk: boolean;
    ftsRepaired: boolean;
    tableCounts: Record<string, number>;
  };
  dependencies: {
    declaredCount: number;
    missingPackages: string[];
  };
  enginesManifest: {
    total: number;
    verified: number;
    mismatched: string[];
    excluded: string[];
  };
  apiProbes: Array<{
    path: string;
    status: number;
    ok: boolean;
    latencyMs: number;
  }>;
}

export async function runEcosystemSelfRepairAudit(options?: {
  port?: number;
  probeLocalApi?: boolean;
}): Promise<EcosystemSelfRepairAudit> {
  const checkedAt = Date.now();
  const moduleDiagnostics = runModuleHealthDiagnostics();
  const { verifyAndRepairFts5Consistency } = await import("./database.ts");
  const dbSnap = getDatabaseStatusSnapshot();
  const fts = verifyAndRepairFts5Consistency();

  // Check declared dependencies in package.json exist inside node_modules
  const missingPackages: string[] = [];
  let declaredCount = 0;
  try {
    const pkgJson = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), "package.json"), "utf8")
    ) as { dependencies?: Record<string, string> };
    const deps = Object.keys(pkgJson.dependencies || {});
    declaredCount = deps.length;
    for (const dep of deps) {
      const modDir = path.resolve(process.cwd(), "node_modules", dep);
      if (!fs.existsSync(modDir)) missingPackages.push(dep);
    }
  } catch {
    // non-fatal
  }

  // Verify local engine SHA-256 manifest
  const { getEnginesManifest } = await import("./localEngineManager.ts");
  const manifest = await getEnginesManifest();
  const manifestEntries = Object.values(manifest.engines);
  const verified = manifestEntries.filter((e) => e.integrityStatus === "verified").length;
  const mismatched = manifestEntries
    .filter((e) => e.integrityStatus === "mismatch")
    .map((e) => e.id);
  const excluded = manifestEntries
    .filter((e) => e.integrityStatus === "excluded")
    .map((e) => e.id);

  // Optional loopback health probe for core local API routes
  const apiProbes: EcosystemSelfRepairAudit["apiProbes"] = [];
  if (options?.probeLocalApi) {
    const port = options.port || Number(process.env.PORT || 3000);
    const routes = [
      "/api/engines",
      "/api/engines/manifest",
      "/api/agents/specialists",
      "/api/coding/catalog",
    ];
    for (const route of routes) {
      const t0 = Date.now();
      try {
        const resp = await fetch(`http://127.0.0.1:${port}${route}`, {
          signal: AbortSignal.timeout(4000),
        });
        apiProbes.push({
          path: route,
          status: resp.status,
          ok: resp.status >= 200 && resp.status < 400,
          latencyMs: Date.now() - t0,
        });
      } catch {
        apiProbes.push({ path: route, status: 0, ok: false, latencyMs: Date.now() - t0 });
      }
    }
  }

  const hasCritical =
    !dbSnap.connected ||
    dbSnap.integrityStatus !== "ok" ||
    missingPackages.length > 0 ||
    moduleDiagnostics.overallStatus === "critical";
  const hasDegraded =
    !fts.ok ||
    mismatched.length > 0 ||
    apiProbes.some((p) => !p.ok) ||
    moduleDiagnostics.overallStatus === "degraded";

  return {
    ok: !hasCritical,
    checkedAt,
    overallStatus: hasCritical ? "critical" : hasDegraded ? "degraded" : "healthy",
    moduleDiagnostics,
    database: {
      connected: dbSnap.connected,
      schemaVersion: dbSnap.schemaVersion,
      integrityStatus: dbSnap.integrityStatus,
      ftsOk: fts.ok,
      ftsRepaired: fts.repaired,
      tableCounts: dbSnap.tableCounts,
    },
    dependencies: {
      declaredCount,
      missingPackages,
    },
    enginesManifest: {
      total: manifestEntries.length,
      verified,
      mismatched,
      excluded,
    },
    apiProbes,
  };
}

export function rollbackRepairCheckpoint(repairId: string): {
  ok: boolean;
  restoredFiles: string[];
  error?: string;
} {
  const rec = healingState.repairs.find((r) => r.id === repairId);
  if (!rec || !rec.checkpointPath) {
    return { ok: false, restoredFiles: [], error: "Repair checkpoint not found." };
  }
  const resolvedCheckpoint = path.resolve(rec.checkpointPath);
  if (!resolvedCheckpoint.startsWith(CHECKPOINT_DIR + path.sep) || !fs.existsSync(resolvedCheckpoint)) {
    return { ok: false, restoredFiles: [], error: "Checkpoint directory is missing or invalid." };
  }
  const restoredFiles: string[] = [];
  for (const entry of fs.readdirSync(resolvedCheckpoint)) {
    if (!entry.endsWith(".json")) continue;
    const src = path.join(resolvedCheckpoint, entry);
    const dst = path.join(DATA_DIR, path.basename(entry));
    if (!path.resolve(dst).startsWith(DATA_DIR + path.sep)) continue;
    fs.copyFileSync(src, dst);
    restoredFiles.push(entry);
  }
  rec.status = "rolled_back";
  rec.resultDetail = `Rolled back ${restoredFiles.length} file(s) from checkpoint.`;
  saveHealingState();
  return { ok: true, restoredFiles };
}

