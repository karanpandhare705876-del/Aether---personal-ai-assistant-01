import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { CreativeProviderId, CreativeTaskKind } from "./creativeProviders.ts";

export type CreativeJobStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

export interface CreativeAssetRecord {
  id: string;
  kind: "image" | "3d";
  title: string;
  prompt: string;
  mimeType: string;
  format: string;
  fileName: string;
  sizeBytes: number;
  aspectRatio?: string;
  resolution?: string;
  providerUsed: CreativeProviderId;
  modelUsed: string;
  isProceduralFallback: boolean;
  fallbackReason?: string;
  archetype?: string;
  polyCount?: number;
  vertexCount?: number;
  hasAnimation?: boolean;
  fileUrl: string;
  createdAt: number;
  metadata?: Record<string, unknown>;
}

export interface CreativeJobRecord {
  id: string;
  kind: CreativeTaskKind;
  status: CreativeJobStatus;
  progress: number;
  stage: string;
  prompt: string;
  providerRequested: CreativeProviderId | "auto";
  providerUsed?: CreativeProviderId;
  modelUsed?: string;
  error?: string;
  resultAssetIds: string[];
  estimatedCostUsd: number;
  durationMs?: number;
  createdAt: number;
  updatedAt: number;
  payloadSnapshot?: Record<string, unknown>;
}

const DATA_DIR = process.env.AETHER_DATA_DIR?.trim()
  ? path.resolve(process.env.AETHER_DATA_DIR.trim())
  : path.resolve(process.cwd(), ".aether-data");
const CREATIVE_DIR = path.join(DATA_DIR, "creative-assets");
const FILES_DIR = path.join(CREATIVE_DIR, "files");
const INDEX_FILE = path.join(CREATIVE_DIR, "index.json");
const JOBS_FILE = path.join(CREATIVE_DIR, "jobs.json");

function ensureDirs(): void {
  fs.mkdirSync(FILES_DIR, { recursive: true });
}

function safeFilePath(fileName: string): string {
  const cleanName = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, "_");
  const resolved = path.resolve(FILES_DIR, cleanName);
  if (!resolved.startsWith(FILES_DIR + path.sep)) {
    throw new Error("Invalid creative asset file path.");
  }
  return resolved;
}

let assets: CreativeAssetRecord[] = (() => {
  try {
    if (fs.existsSync(INDEX_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(INDEX_FILE, "utf8"));
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch {
    // ignore corrupt file
  }
  return [];
})();

let jobs: CreativeJobRecord[] = (() => {
  try {
    if (fs.existsSync(JOBS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(JOBS_FILE, "utf8"));
      return Array.isArray(parsed)
        ? parsed.map((j: CreativeJobRecord) =>
            j.status === "running" || j.status === "queued"
              ? { ...j, status: "failed" as const, error: "Server restarted during job." }
              : j
          )
        : [];
    }
  } catch {
    // ignore corrupt file
  }
  return [];
})();

const activeAbortControllers = new Map<string, AbortController>();

function persistAssets(): void {
  try {
    ensureDirs();
    fs.writeFileSync(INDEX_FILE, JSON.stringify(assets.slice(0, 120), null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // non-fatal
  }
}

function persistJobs(): void {
  try {
    ensureDirs();
    fs.writeFileSync(JOBS_FILE, JSON.stringify(jobs.slice(0, 80), null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // non-fatal
  }
}

export function saveCreativeAssetFile(params: {
  kind: "image" | "3d";
  title: string;
  prompt: string;
  buffer: Buffer;
  mimeType: string;
  format: string;
  aspectRatio?: string;
  resolution?: string;
  providerUsed: CreativeProviderId;
  modelUsed: string;
  isProceduralFallback: boolean;
  fallbackReason?: string;
  archetype?: string;
  polyCount?: number;
  vertexCount?: number;
  hasAnimation?: boolean;
  metadata?: Record<string, unknown>;
}): CreativeAssetRecord {
  ensureDirs();
  const id = `${params.kind}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  const ext = params.format.toLowerCase().replace(/[^a-z0-9]/g, "") || (params.kind === "3d" ? "glb" : "png");
  const fileName = `${id}.${ext}`;
  const fullPath = safeFilePath(fileName);
  fs.writeFileSync(fullPath, params.buffer);

  const record: CreativeAssetRecord = {
    id,
    kind: params.kind,
    title: params.title.trim().slice(0, 100) || (params.kind === "3d" ? "3D Asset" : "Generated Image"),
    prompt: params.prompt.trim().slice(0, 1200),
    mimeType: params.mimeType,
    format: ext.toUpperCase(),
    fileName,
    sizeBytes: params.buffer.byteLength,
    aspectRatio: params.aspectRatio,
    resolution: params.resolution,
    providerUsed: params.providerUsed,
    modelUsed: params.modelUsed,
    isProceduralFallback: params.isProceduralFallback,
    fallbackReason: params.fallbackReason,
    archetype: params.archetype,
    polyCount: params.polyCount,
    vertexCount: params.vertexCount,
    hasAnimation: params.hasAnimation,
    fileUrl: `/api/creative/assets/${encodeURIComponent(id)}/file`,
    createdAt: Date.now(),
    metadata: params.metadata,
  };

  assets.unshift(record);
  if (assets.length > 120) assets = assets.slice(0, 120);
  persistAssets();
  return record;
}

export function listCreativeAssets(kind?: "image" | "3d"): CreativeAssetRecord[] {
  const list = kind ? assets.filter((a) => a.kind === kind) : assets;
  return list.slice(0, 100);
}

export function getCreativeAsset(id: string): CreativeAssetRecord | null {
  return assets.find((a) => a.id === id) ?? null;
}

export function readCreativeAssetBuffer(id: string): {
  asset: CreativeAssetRecord;
  buffer: Buffer;
} | null {
  const asset = getCreativeAsset(id);
  if (!asset) return null;
  const fullPath = safeFilePath(asset.fileName);
  if (!fs.existsSync(fullPath)) return null;
  return { asset, buffer: fs.readFileSync(fullPath) };
}

export function deleteCreativeAsset(id: string): boolean {
  const idx = assets.findIndex((a) => a.id === id);
  if (idx < 0) return false;
  const [removed] = assets.splice(idx, 1);
  try {
    const fullPath = safeFilePath(removed.fileName);
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
  } catch {
    // non-fatal
  }
  persistAssets();
  return true;
}

export function createCreativeJob(params: {
  kind: CreativeTaskKind;
  prompt: string;
  providerRequested: CreativeProviderId | "auto";
  payloadSnapshot?: Record<string, unknown>;
}): { job: CreativeJobRecord; controller: AbortController } {
  const id = `cjob-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  const now = Date.now();
  const job: CreativeJobRecord = {
    id,
    kind: params.kind,
    status: "queued",
    progress: 5,
    stage: "Queued",
    prompt: params.prompt.trim().slice(0, 1000),
    providerRequested: params.providerRequested,
    resultAssetIds: [],
    estimatedCostUsd: 0,
    createdAt: now,
    updatedAt: now,
    payloadSnapshot: params.payloadSnapshot,
  };
  const controller = new AbortController();
  activeAbortControllers.set(id, controller);
  jobs.unshift(job);
  if (jobs.length > 80) jobs = jobs.slice(0, 80);
  persistJobs();
  return { job, controller };
}

export function updateCreativeJob(
  id: string,
  patch: Partial<CreativeJobRecord>
): CreativeJobRecord | null {
  const job = jobs.find((j) => j.id === id);
  if (!job) return null;
  Object.assign(job, patch, { updatedAt: Date.now() });
  if (
    job.status === "completed" ||
    job.status === "failed" ||
    job.status === "cancelled"
  ) {
    activeAbortControllers.delete(id);
    if (!job.durationMs) {
      job.durationMs = Math.max(1, job.updatedAt - job.createdAt);
    }
  }
  persistJobs();
  return { ...job };
}

export function cancelCreativeJob(id: string): CreativeJobRecord | null {
  const job = jobs.find((j) => j.id === id);
  if (!job) return null;
  if (job.status === "completed" || job.status === "failed" || job.status === "cancelled") {
    return { ...job };
  }
  const ctrl = activeAbortControllers.get(id);
  if (ctrl) ctrl.abort();
  return updateCreativeJob(id, {
    status: "cancelled",
    stage: "Cancelled by user",
    error: "Cancelled by user.",
  });
}

export function listCreativeJobs(limit = 30): CreativeJobRecord[] {
  return jobs.slice(0, limit).map((j) => ({ ...j }));
}

export function getCreativeJob(id: string): CreativeJobRecord | null {
  const job = jobs.find((j) => j.id === id);
  return job ? { ...job } : null;
}

export function findActiveDuplicateJob(
  kind: CreativeTaskKind,
  prompt: string,
  windowMs = 15_000
): CreativeJobRecord | null {
  const normalized = prompt.trim().toLowerCase();
  if (!normalized) return null;
  const cutoff = Date.now() - windowMs;
  const dup = jobs.find(
    (j) =>
      (j.status === "queued" || j.status === "running") &&
      j.kind === kind &&
      j.createdAt >= cutoff &&
      j.prompt.trim().toLowerCase() === normalized
  );
  return dup ? { ...dup } : null;
}

export function cleanupOrphanedCreativeFiles(): { removed: number } {
  let removed = 0;
  try {
    ensureDirs();
    const keep = new Set(assets.map((a) => path.basename(a.fileName)));
    for (const entry of fs.readdirSync(FILES_DIR)) {
      if (keep.has(entry)) continue;
      const fullPath = safeFilePath(entry);
      const stat = fs.statSync(fullPath);
      if (stat.isFile() && Date.now() - stat.mtimeMs > 60_000) {
        fs.unlinkSync(fullPath);
        removed += 1;
      }
    }
  } catch {
    // non-fatal
  }
  return { removed };
}
