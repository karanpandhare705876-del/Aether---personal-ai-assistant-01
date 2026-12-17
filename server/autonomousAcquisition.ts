import crypto from "node:crypto";
import {
  discoverOpenSourceResources,
  type DiscoveredResource,
} from "./acquisitionDiscovery.ts";
import {
  getAppSetting,
  listKnowledgeGaps,
  listOpenDatasets,
  setAppSetting,
  upsertKnowledgeGap,
  type DbKnowledgeGapRow,
} from "./database.ts";
import { estimateDatasetStorageFit, queueAndDownloadDataset } from "./datasetManager.ts";
import { isOfflinePolicyActive } from "./modelRouter.ts";
import { answerWithSelfAnsweringEngine } from "./selfAnsweringEngine.ts";
import {
  classifyQuerySubject,
  getPrioritizedSubjectGaps,
  refreshSubjectCatalogSnapshot,
} from "./subjectCatalog.ts";

export interface AutonomousAcquisitionConfig {
  enabled: boolean;
  paused: boolean;
  intervalMinutes: number;
  autoDownloadMaxMb: number;
  requireApprovalAboveMb: number;
  maxDatasetsPerCycle: number;
}

export interface AutonomousLoopStepLog {
  step: number;
  name: string;
  status: "done" | "skipped" | "failed";
  detail: string;
}

export interface AutonomousResearchCycleResult {
  ok: boolean;
  gapId: string;
  queryText: string;
  subjectName: string;
  discoveredCount: number;
  downloadedDatasetId: string | null;
  downloadedTitle: string | null;
  recordsAdded: number;
  retestAnswered: boolean;
  retestConfidence: number;
  status: DbKnowledgeGapRow["status"];
  steps: AutonomousLoopStepLog[];
  error?: string;
}

const DEFAULT_CONFIG: AutonomousAcquisitionConfig = {
  enabled: false,
  paused: false,
  intervalMinutes: 60,
  autoDownloadMaxMb: 12,
  requireApprovalAboveMb: 25,
  maxDatasetsPerCycle: 2,
};

let loopTimer: NodeJS.Timeout | null = null;
let cycleInProgress = false;
let lastCycleAt: number | null = null;
let lastCycleResult: AutonomousResearchCycleResult | null = null;

export function getAutonomousConfig(): AutonomousAcquisitionConfig {
  const saved = getAppSetting<Partial<AutonomousAcquisitionConfig>>("autonomous_acquisition_config");
  return { ...DEFAULT_CONFIG, ...(saved ?? {}) };
}

export function updateAutonomousConfig(
  patch: Partial<AutonomousAcquisitionConfig>
): AutonomousAcquisitionConfig {
  const cur = getAutonomousConfig();
  const next: AutonomousAcquisitionConfig = {
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : cur.enabled,
    paused: patch.paused !== undefined ? Boolean(patch.paused) : cur.paused,
    intervalMinutes:
      patch.intervalMinutes !== undefined
        ? Math.max(5, Math.min(1440, Math.round(patch.intervalMinutes)))
        : cur.intervalMinutes,
    autoDownloadMaxMb:
      patch.autoDownloadMaxMb !== undefined
        ? Math.max(1, Math.min(200, Math.round(patch.autoDownloadMaxMb)))
        : cur.autoDownloadMaxMb,
    requireApprovalAboveMb:
      patch.requireApprovalAboveMb !== undefined
        ? Math.max(1, Math.min(500, Math.round(patch.requireApprovalAboveMb)))
        : cur.requireApprovalAboveMb,
    maxDatasetsPerCycle:
      patch.maxDatasetsPerCycle !== undefined
        ? Math.max(1, Math.min(5, Math.round(patch.maxDatasetsPerCycle)))
        : cur.maxDatasetsPerCycle,
  };
  setAppSetting("autonomous_acquisition_config", next);
  syncSchedulerTimer(next);
  return next;
}

function syncSchedulerTimer(cfg: AutonomousAcquisitionConfig): void {
  if (loopTimer) {
    clearInterval(loopTimer);
    loopTimer = null;
  }
  if (cfg.enabled && !cfg.paused) {
    loopTimer = setInterval(() => {
      void runAutonomousAcquisitionCycle({ autoSelectSubjectGap: true }).catch(() => {});
    }, cfg.intervalMinutes * 60_000);
    loopTimer.unref();
  }
}

export function initializeAutonomousAcquisitionScheduler(): void {
  const cfg = getAutonomousConfig();
  syncSchedulerTimer(cfg);
}

export function getAutonomousAcquisitionStatus() {
  const cfg = getAutonomousConfig();
  const gaps = listKnowledgeGaps(60);
  return {
    config: cfg,
    cycleInProgress,
    offlineBlocked: isOfflinePolicyActive(),
    lastCycleAt,
    lastCycleResult,
    openGapCount: gaps.filter((g) => g.status === "open").length,
    resolvedGapCount: gaps.filter((g) => g.status === "resolved").length,
    gaps: gaps.slice(0, 25),
  };
}

export async function runAutonomousAcquisitionCycle(params?: {
  gapId?: string;
  queryText?: string;
  autoSelectSubjectGap?: boolean;
  userApprovedLarge?: boolean;
}): Promise<AutonomousResearchCycleResult> {
  if (cycleInProgress) {
    throw new Error("An autonomous research cycle is already running.");
  }
  if (isOfflinePolicyActive()) {
    throw new Error("Offline mode is active: autonomous online research is paused until Online/Auto mode is enabled.");
  }

  cycleInProgress = true;
  const steps: AutonomousLoopStepLog[] = [];
  const cfg = getAutonomousConfig();
  const now = Date.now();

  let targetGap: DbKnowledgeGapRow | undefined;
  try {
    // Step 1: Identify Knowledge Gap
    if (params?.gapId) {
      targetGap = listKnowledgeGaps(120).find((g) => g.id === params.gapId);
    }
    if (!targetGap && params?.queryText?.trim()) {
      const subj = classifyQuerySubject(params.queryText);
      const id = `gap-${crypto.createHash("sha256").update(params.queryText.trim().toLowerCase()).digest("hex").slice(0, 12)}`;
      targetGap = {
        id,
        queryText: params.queryText.trim(),
        subjectId: subj.id,
        category: subj.categories[0] || "educational",
        frequency: 1,
        status: "researching",
        discoveredSourcesJson: "[]",
        resolvedDatasetId: null,
        errorMessage: null,
        createdAt: now,
        updatedAt: now,
      };
    }
    if (!targetGap) {
      targetGap = listKnowledgeGaps(100).find((g) => g.status === "open");
    }
    if (!targetGap && params?.autoSelectSubjectGap !== false) {
      const subGaps = getPrioritizedSubjectGaps(3);
      if (subGaps.length > 0) {
        const top = subGaps[0];
        targetGap = {
          id: `gap-subj-${top.id}`,
          queryText: top.preferredSearchQuery,
          subjectId: top.id,
          category: "educational",
          frequency: 1,
          status: "researching",
          discoveredSourcesJson: "[]",
          resolvedDatasetId: null,
          errorMessage: null,
          createdAt: now,
          updatedAt: now,
        };
      }
    }
    if (!targetGap) {
      throw new Error("No open knowledge gaps or underserved subjects available for autonomous research.");
    }

    upsertKnowledgeGap({ ...targetGap, status: "researching", updatedAt: Date.now() });
    const subject = classifyQuerySubject(targetGap.queryText);
    steps.push({
      step: 1,
      name: "Identify knowledge gap",
      status: "done",
      detail: `Selected gap "${targetGap.queryText}" (${targetGap.id}).`,
    });

    // Step 2: Categorize Missing Subject
    steps.push({
      step: 2,
      name: "Categorize missing subject",
      status: "done",
      detail: `Mapped to subject '${subject.name}' (${subject.id}).`,
    });

    // Step 3: Search Permitted Open Repositories
    const disc = await discoverOpenSourceResources({
      query: targetGap.queryText,
      providers: ["wikimedia", "huggingface_datasets", "arxiv", "openalex", "open_data"],
      limitPerProvider: 4,
    });
    steps.push({
      step: 3,
      name: "Search permitted open repositories",
      status: disc.resources.length > 0 ? "done" : "failed",
      detail: `Discovered ${disc.resources.length} open resources across permitted providers.`,
    });

    // Step 4: Verify License & Reliability (prefer verified & downloadable small/medium files)
    const existingUrls = new Set(
      listOpenDatasets({ includeDeleted: false, limit: 200 }).map((d) => d.downloadUrl)
    );
    const candidates: Array<{ res: DiscoveredResource; url: string; bytes: number; format: string }> = [];
    for (const r of disc.resources) {
      if (r.gatedOrRestricted || !r.licenseVerified) continue;
      for (const f of r.files) {
        if (!f.url || existingUrls.has(f.url)) continue;
        if (!["json", "jsonl", "csv", "parquet", "txt", "md"].includes(f.format.toLowerCase())) continue;
        candidates.push({
          res: r,
          url: f.url,
          bytes: f.sizeBytes || r.estimatedBytes || 64_000,
          format: f.format,
        });
        break;
      }
    }
    candidates.sort((a, b) => a.bytes - b.bytes);

    steps.push({
      step: 4,
      name: "Verify license & reliability",
      status: candidates.length > 0 ? "done" : "skipped",
      detail:
        candidates.length > 0
          ? `Found ${candidates.length} license-verified downloadable candidates (top: ${candidates[0].res.title}, ${candidates[0].res.license}).`
          : "No new license-verified downloadable candidates beyond already acquired datasets.",
    });

    if (candidates.length === 0) {
      const doneGap: DbKnowledgeGapRow = {
        ...targetGap,
        status: "blocked",
        discoveredSourcesJson: JSON.stringify(disc.resources.slice(0, 6).map((r) => ({ id: r.id, title: r.title, url: r.url }))),
        errorMessage: "No new license-verified downloadable candidate found automatically.",
        updatedAt: Date.now(),
      };
      upsertKnowledgeGap(doneGap);
      const res: AutonomousResearchCycleResult = {
        ok: false,
        gapId: targetGap.id,
        queryText: targetGap.queryText,
        subjectName: subject.name,
        discoveredCount: disc.resources.length,
        downloadedDatasetId: null,
        downloadedTitle: null,
        recordsAdded: 0,
        retestAnswered: false,
        retestConfidence: 0,
        status: "blocked",
        steps,
        error: doneGap.errorMessage || undefined,
      };
      lastCycleAt = Date.now();
      lastCycleResult = res;
      return res;
    }

    // Step 5: Check User Storage Quota & Approval Threshold
    const chosen = candidates[0];
    const mb = chosen.bytes / (1024 * 1024);
    const fit = estimateDatasetStorageFit(chosen.bytes);
    if (!fit.withinQuota || !fit.enoughDiskSpace) {
      throw new Error(fit.reason || "Storage limit exceeded.");
    }
    if (mb > cfg.autoDownloadMaxMb && !params?.userApprovedLarge) {
      const msg = `Candidate '${chosen.res.title}' (${mb.toFixed(1)} MB) exceeds auto-download limit (${cfg.autoDownloadMaxMb} MB) and requires user approval.`;
      steps.push({ step: 5, name: "Check storage & user limits", status: "failed", detail: msg });
      upsertKnowledgeGap({ ...targetGap, status: "blocked", errorMessage: msg, updatedAt: Date.now() });
      const res: AutonomousResearchCycleResult = {
        ok: false,
        gapId: targetGap.id,
        queryText: targetGap.queryText,
        subjectName: subject.name,
        discoveredCount: disc.resources.length,
        downloadedDatasetId: null,
        downloadedTitle: chosen.res.title,
        recordsAdded: 0,
        retestAnswered: false,
        retestConfidence: 0,
        status: "blocked",
        steps,
        error: msg,
      };
      lastCycleAt = Date.now();
      lastCycleResult = res;
      return res;
    }
    steps.push({
      step: 5,
      name: "Check storage & user limits",
      status: "done",
      detail: `Storage fit OK (${mb.toFixed(2)} MB <= ${cfg.autoDownloadMaxMb} MB auto cap; ${fit.diskFreeMb ?? "?"} MB disk free).`,
    });

    // Steps 6–10: Download -> Extract/Clean -> Dedupe/Quality -> Persist -> Update FTS5 & Vector Indexes
    const dl = await queueAndDownloadDataset({
      sourceId: chosen.res.id,
      title: chosen.res.title,
      sourceUrl: chosen.res.url,
      downloadUrl: chosen.url,
      format: chosen.format,
      category: chosen.res.category,
      license: chosen.res.license,
      estimatedBytes: chosen.bytes,
      version: chosen.res.version,
      waitForCompletion: true,
    });

    steps.push(
      {
        step: 6,
        name: "Download approved resource",
        status: dl.ok ? "done" : "failed",
        detail: dl.ok
          ? `Downloaded ${(dl.dataset.rawBytes / 1024).toFixed(1)} KB (${dl.dataset.checksumSha256.slice(0, 12)}...).`
          : dl.error || "Download failed.",
      },
      {
        step: 7,
        name: "Extract & clean content",
        status: dl.ok ? "done" : "failed",
        detail: `Format '${dl.dataset.format}' parsed via streaming pipeline.`,
      },
      {
        step: 8,
        name: "Verify quality & categorize",
        status: dl.ok ? "done" : "failed",
        detail: `${dl.dataset.duplicatesSkipped} duplicates skipped, ${dl.dataset.rejectedRecords} unsafe/low-quality skipped.`,
      },
      {
        step: 9,
        name: "Persist in SQLite database",
        status: dl.ok && dl.dataset.extractedRecords > 0 ? "done" : "failed",
        detail: `Stored ${dl.dataset.extractedRecords} verified records under '${dl.dataset.id}'.`,
      },
      {
        step: 10,
        name: "Update FTS5 & vector indexes",
        status: dl.ok ? "done" : "failed",
        detail: `Indexed ${dl.dataset.extractedRecords} records in FTS5 & 128-dim offline vectors.`,
      }
    );

    // Step 11: Refresh Subject Catalog
    refreshSubjectCatalogSnapshot();
    steps.push({
      step: 11,
      name: "Refresh subject-wise coverage",
      status: "done",
      detail: `Updated 19-subject coverage rankings.`,
    });

    // Step 12: Re-test Retrieval & Self-Answering on Original Query
    const retest = await answerWithSelfAnsweringEngine({
      query: targetGap.queryText,
      allowLocalLlm: false,
      allowCloudLlm: false,
      strictOffline: true,
      recordGapIfUnfound: false,
    });
    steps.push({
      step: 12,
      name: "Re-test retrieval on original question",
      status: retest.retrievedCount > 0 || retest.answered ? "done" : "skipped",
      detail: `Retrieved ${retest.retrievedCount} matching records (answered=${retest.answered}, confidence=${retest.confidence}).`,
    });

    const finalStatus: DbKnowledgeGapRow["status"] =
      dl.ok && (retest.answered || retest.retrievedCount > 0 || dl.dataset.extractedRecords > 0)
        ? "resolved"
        : "failed";
    upsertKnowledgeGap({
      ...targetGap,
      status: finalStatus,
      discoveredSourcesJson: JSON.stringify(
        disc.resources.slice(0, 6).map((r) => ({ id: r.id, title: r.title, url: r.url }))
      ),
      resolvedDatasetId: dl.dataset.id,
      errorMessage: dl.ok ? null : dl.error || null,
      updatedAt: Date.now(),
    });

    const result: AutonomousResearchCycleResult = {
      ok: dl.ok,
      gapId: targetGap.id,
      queryText: targetGap.queryText,
      subjectName: subject.name,
      discoveredCount: disc.resources.length,
      downloadedDatasetId: dl.dataset.id,
      downloadedTitle: dl.dataset.title,
      recordsAdded: dl.dataset.extractedRecords,
      retestAnswered: retest.answered,
      retestConfidence: retest.confidence,
      status: finalStatus,
      steps,
    };
    lastCycleAt = Date.now();
    lastCycleResult = result;
    return result;
  } finally {
    cycleInProgress = false;
  }
}
