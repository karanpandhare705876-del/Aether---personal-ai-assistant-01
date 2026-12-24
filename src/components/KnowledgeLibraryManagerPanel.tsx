import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Archive,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  FileUp,
  HardDrive,
  Layers,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Square,
  Trash2,
  XCircle,
} from "lucide-react";
import { authFetch } from "../utils/apiClient";

interface DomainStat {
  domain: string;
  count: number;
  verifiedCount: number;
  bytes: number;
  chunks: number;
  seedCount: number;
  userCount: number;
  languages: string[];
  licenses: string[];
}

interface LibraryStatsResponse {
  ok: boolean;
  totalEntries: number;
  uniqueHashes: number;
  duplicateCount: number;
  verifiedCount: number;
  seedEntriesCount: number;
  userEntriesCount: number;
  totalChunks: number;
  domainCount: number;
  domains: DomainStat[];
  licenses: Array<{ license: string; count: number }>;
  languages: Array<{ language: string; count: number }>;
  levels: Record<string, number>;
  storage: {
    knowledgeRawTextBytes: number;
    knowledgeGzipBytes: number;
    compressionRatio: number;
    sqliteDbBytes: number;
    dataDirTotalBytes: number;
    acquiredDatasetsCount: number;
    acquiredDatasetRecords: number;
    acquiredDatasetBytes: number;
    actualManagedBytes: number;
    targetExpandableBytes: number;
    targetProgressPercent: number;
    persistenceTiers: {
      repoSeededPermanent: {
        label: string;
        entries: number;
        persistsAcrossReset: boolean;
        description: string;
      };
      localEphemeralDisk: {
        label: string;
        bytes: number;
        persistsAcrossRestarts: boolean;
        persistsAcrossContainerReset: boolean;
        description: string;
      };
      cloudSync: {
        label: string;
        configured: boolean;
        description: string;
      };
    };
  };
  indexStatus: {
    mode: string;
    vocabularyTerms: number;
    indexedDocuments: number;
    indexVersion: number;
    lastBuiltAt: number;
    boundedChunkLookupMax: number;
  };
  disk: {
    freeBytes: number | null;
    totalBytes: number | null;
  };
  communicationCorpus: {
    totalExamples: number;
    activeModelVersion: number | null;
    trainAccuracy: number | null;
    validationAccuracy: number | null;
    macroPrecision: number | null;
    macroRecall: number | null;
    macroF1: number | null;
    leakageFreeSplit: boolean;
    tokenizerVocabSize: number | null;
  };
}

interface BrowseItem {
  id: string;
  title: string;
  domain: string;
  level: string;
  sourceKind: string;
  language: string;
  license: string;
  citation: string;
  sourceUrl?: string;
  tags: string[];
  contentPreview: string;
  contentLengthBytes: number;
  contentHash: string;
  chunkCount: number;
  version: number;
  verified: boolean;
  isSeed: boolean;
  score?: number;
  matchedTerms?: string[];
  updatedAt: number;
}

interface BrowseResponse {
  ok: boolean;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  items: BrowseItem[];
}

interface HubCatalogItem {
  id: string;
  title: string;
  provider: string;
  domainLabel: string;
  category: string;
  license: string;
  attribution: string;
  version: string;
  format: string;
  sourceUrl: string;
  estimatedBytes: number;
  language: string;
  description: string;
  priority: "core" | "expansion" | "large";
  wave?: "baseline" | "expansion";
  datasetId: string | null;
  status: string;
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  speedMbps: number;
  extractedRecords: number;
  duplicatesSkipped: number;
  rejectedRecords: number;
  checksumSha256: string;
  errorMessage: string | null;
  updatedAt: number | null;
}

interface HubOverviewResponse {
  ok: boolean;
  storage: {
    rawDownloadedFilesBytes: number;
    extractedMetadataBytes: number;
    processedKnowledgeTextBytes: number;
    processedDatasetJsonlBytes: number;
    sqliteDbAndIndexBytes: number;
    compressedBackupsBytes: number;
    totalRealKnowledgeBytes: number;
    totalManagedBytes: number;
    configuredQuotaMb: number;
    diskFreeMb: number | null;
    diskTotalMb: number | null;
    targetOneGbBytes: number;
    targetOneGbProgressPercent: number;
    rawOnlyProgressPercent: number;
    baselineRawBytes?: number;
    expansionRawBytes?: number;
    additionalTargetOneGbBytes?: number;
    additionalRawProgressPercent?: number;
  };
  storageLocation?: {
    rawDir: string;
    databasePath: string;
    backupsDir: string;
    isCustomPersistentDir: boolean;
    persistenceMode: string;
    note: string;
  };
  counts: {
    approvedCatalogCount: number;
    importedDatasetsCount: number;
    readyDatasetsCount: number;
    failedDatasetsCount: number;
    skippedLicenseCount: number;
    datasetRecordsTotal: number;
    ftsIndexedTotal: number;
    curatedKnowledgeEntries: number;
    curatedKnowledgeChunks: number;
    baselineDatasetsCount?: number;
    baselineRecordsCount?: number;
    expansionDatasetsCount?: number;
    expansionRecordsCount?: number;
  };
  backupsList?: Array<{ fileName: string; sizeBytes: number; createdAt: number }>;
  domains: Array<{
    domain: string;
    datasets: number;
    rawBytes: number;
    records: number;
    licenses: string[];
  }>;
  catalog: HubCatalogItem[];
  importedDatasets: Array<{
    id: string;
    title: string;
    category: string;
    license: string;
    sourceUrl: string;
    format: string;
    status: string;
    rawBytes: number;
    downloadedBytes: number;
    totalBytes: number;
    extractedRecords: number;
    duplicatesSkipped: number;
    rejectedRecords: number;
    checksumSha256: string;
    checksumVerified: boolean;
    errorMessage: string | null;
    updatedAt: number;
  }>;
  activeDownloads: Array<{
    datasetId: string;
    active: boolean;
    downloadedBytes: number;
    totalBytes: number;
    percent: number;
    speedMbps: number;
    stage: string;
  }>;
  failedResources: Array<{ id: string; title: string; error: string; updatedAt: number }>;
  skippedLicenseSources: Array<{
    title: string;
    sourceUrl: string;
    detectedLicense: string;
    reason: string;
  }>;
}

function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case "ready":
    case "completed":
      return "border-emerald-800/70 bg-emerald-950/40 text-emerald-300";
    case "downloading":
    case "verifying":
    case "extracting":
    case "ingesting":
    case "queued":
      return "border-sky-800/70 bg-sky-950/40 text-sky-300";
    case "paused":
      return "border-amber-800/70 bg-amber-950/40 text-amber-300";
    case "failed":
    case "cancelled":
      return "border-rose-800/70 bg-rose-950/40 text-rose-300";
    default:
      return "border-neutral-700 bg-neutral-900 text-neutral-300";
  }
}

export const KnowledgeLibraryManagerPanel: React.FC = () => {
  const [stats, setStats] = useState<LibraryStatsResponse | null>(null);
  const [hub, setHub] = useState<HubOverviewResponse | null>(null);
  const [browse, setBrowse] = useState<BrowseResponse | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [loadingBrowse, setLoadingBrowse] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [rebuilding, setRebuilding] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showSkippedLicenses, setShowSkippedLicenses] = useState(false);
  const [hubWaveFilter, setHubWaveFilter] = useState<"all" | "baseline" | "expansion">("all");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedDomain, setSelectedDomain] = useState("");
  const [selectedLevel, setSelectedLevel] = useState("all");
  const [selectedSource, setSelectedSource] = useState<"all" | "seed" | "user">("all");
  const [page, setPage] = useState(1);

  const [showAddForm, setShowAddForm] = useState(false);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteDomain, setNoteDomain] = useState("Programming & Software Engineering");
  const [noteContent, setNoteContent] = useState("");
  const [noteTags, setNoteTags] = useState("");
  const [savingNote, setSavingNote] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
      setPage(1);
    }, 280);
    return () => clearTimeout(timer);
  }, [query]);

  const loadStats = useCallback(async () => {
    setLoadingStats(true);
    try {
      const res = await authFetch("/api/learning/universal/library/stats");
      const data = (await res.json()) as LibraryStatsResponse & { error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to load library stats.");
      setStats(data);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not load library stats.");
    } finally {
      setLoadingStats(false);
    }
  }, []);

  const loadHub = useCallback(async () => {
    try {
      const res = await authFetch("/api/learning/hub/overview");
      const data = (await res.json()) as HubOverviewResponse & { error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to load Knowledge Hub.");
      setHub(data);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not load Knowledge Hub.");
    }
  }, []);

  const loadBrowse = useCallback(async () => {
    setLoadingBrowse(true);
    try {
      const qs = new URLSearchParams({
        q: debouncedQuery,
        domain: selectedDomain,
        level: selectedLevel,
        source: selectedSource,
        page: String(page),
        limit: "15",
      });
      const res = await authFetch(`/api/learning/universal/library/browse?${qs.toString()}`);
      const data = (await res.json()) as BrowseResponse & { error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to browse library.");
      setBrowse(data);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not browse knowledge entries.");
    } finally {
      setLoadingBrowse(false);
    }
  }, [debouncedQuery, selectedDomain, selectedLevel, selectedSource, page]);

  useEffect(() => {
    void Promise.all([loadStats(), loadHub()]);
  }, [loadStats, loadHub]);

  useEffect(() => {
    void loadBrowse();
  }, [loadBrowse]);

  // Poll Hub overview only while downloads/indexing jobs are actively running
  useEffect(() => {
    const hasActive =
      (hub?.activeDownloads?.length ?? 0) > 0 ||
      (hub?.catalog?.some((c) =>
        ["downloading", "verifying", "extracting", "ingesting", "queued"].includes(c.status)
      ) ??
        false);
    if (!hasActive) return;
    const interval = setInterval(() => {
      void loadHub();
    }, 4000);
    return () => clearInterval(interval);
  }, [hub?.activeDownloads?.length, hub?.catalog, loadHub]);

  const runHubAction = async (key: string, fn: () => Promise<string>) => {
    setBusyAction(key);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const msg = await fn();
      setStatusMessage(msg);
      await Promise.all([loadHub(), loadStats()]);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Knowledge Hub action failed.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartResource = (item: HubCatalogItem) =>
    void runHubAction(`dl:${item.id}`, async () => {
      const res = await authFetch("/api/learning/hub/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resourceId: item.id }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "Download could not start.");
      return `Queued "${item.title}" (${item.license}). Progress will update automatically.`;
    });

  const handleBatchDownload = (batch: "core" | "expansion" | "all") =>
    void runHubAction(`batch:${batch}`, async () => {
      const res = await authFetch("/api/learning/hub/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batch }),
      });
      const data = (await res.json()) as { ok?: boolean; queued?: string[]; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "Batch download failed.");
      return `Queued ${data.queued?.length ?? 0} verified open-license resources (${batch}).`;
    });

  const handleRestoreSnapshot = (fileName: string) =>
    void runHubAction(`restore:${fileName}`, async () => {
      const res = await authFetch("/api/learning/hub/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        datasetsInSnapshot?: number;
        curatedEntriesInSnapshot?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) throw new Error(data.error || "Snapshot verification failed.");
      return `Verified backup "${fileName}": ${data.datasetsInSnapshot ?? 0} datasets, ${data.curatedEntriesInSnapshot ?? 0} curated entries.`;
    });

  const handleDatasetControl = (
    datasetId: string,
    action: "pause" | "resume" | "cancel" | "reindex" | "remove",
    title: string
  ) =>
    void runHubAction(`${action}:${datasetId}`, async () => {
      const url =
        action === "reindex"
          ? `/api/learning/hub/datasets/${encodeURIComponent(datasetId)}/reindex`
          : action === "remove"
            ? `/api/learning/hub/datasets/${encodeURIComponent(datasetId)}`
            : `/api/learning/hub/downloads/${encodeURIComponent(datasetId)}/${action}`;
      const res = await authFetch(url, {
        method: action === "remove" ? "DELETE" : "POST",
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; extractedRecords?: number };
      if (!res.ok || !data.ok) throw new Error(data.error || `${action} failed.`);
      if (action === "reindex") return `Re-indexed "${title}" (${data.extractedRecords ?? 0} records).`;
      if (action === "remove") return `Removed "${title}" and freed local storage.`;
      return `Updated "${title}" (${action}).`;
    });

  const handleVerifyIntegrity = () =>
    void runHubAction("verify", async () => {
      const res = await authFetch("/api/learning/hub/verify-integrity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        checked?: number;
        passed?: number;
        failed?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) throw new Error(data.error || "Integrity check failed.");
      return `Integrity check finished: ${data.passed ?? 0}/${data.checked ?? 0} passed, ${data.failed ?? 0} failed.`;
    });

  const handleCreateHubBackup = () =>
    void runHubAction("backup", async () => {
      const res = await authFetch("/api/learning/hub/backup", { method: "POST" });
      const data = (await res.json()) as {
        ok?: boolean;
        fileName?: string;
        sizeBytes?: number;
        entriesCount?: number;
        datasetsCount?: number;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.fileName) {
        throw new Error(data.error || "Backup snapshot failed.");
      }
      const dlRes = await authFetch(`/api/learning/hub/backup/${encodeURIComponent(data.fileName)}`);
      if (dlRes.ok) {
        const blob = await dlRes.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = data.fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      }
      return `Saved backup "${data.fileName}" (${formatBytes(data.sizeBytes)}, ${data.entriesCount} entries, ${data.datasetsCount} datasets).`;
    });

  const handleImportDatasetFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 32 * 1024 * 1024) {
      setErrorMessage("Browser upload limit is 32 MB per file. For larger datasets, use the approved hub downloader.");
      return;
    }
    await runHubAction("import", async () => {
      const arrayBuf = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      const base64Data = btoa(binary);
      const res = await authFetch("/api/acquisition/datasets/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: file.name,
          base64Data,
          category: "educational",
          license: "User-Provided",
          sourceUrl: `local-upload://${file.name}`,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        dataset?: { extractedRecords?: number; title?: string };
        error?: string;
      };
      if (!res.ok || !data.ok) throw new Error(data.error || "File import failed.");
      return `Imported "${file.name}" (${data.dataset?.extractedRecords ?? 0} records indexed into SQLite FTS5).`;
    });
  };

  const handleRebuildIndex = async () => {
    setRebuilding(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const res = await authFetch("/api/learning/universal/library/rebuild-index", {
        method: "POST",
      });
      const data = (await res.json()) as {
        ok?: boolean;
        rebuiltEntries?: number;
        rebuiltChunks?: number;
        vocabularyTerms?: number;
        elapsedMs?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) throw new Error(data.error || "Rebuild failed.");
      setStatusMessage(
        `Rebuilt ${data.rebuiltEntries} entries (${data.rebuiltChunks} chunks, ${data.vocabularyTerms} terms) in ${data.elapsedMs} ms.`
      );
      await Promise.all([loadStats(), loadHub(), loadBrowse()]);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Index rebuild failed.");
    } finally {
      setRebuilding(false);
    }
  };

  const handleDownloadBackup = async () => {
    setErrorMessage(null);
    try {
      const res = await authFetch("/api/learning/universal/library/export.jsonl.gz");
      if (!res.ok) throw new Error("Compressed backup export failed.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `aether-knowledge-library-${new Date().toISOString().slice(0, 10)}.jsonl.gz`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatusMessage(`Downloaded compressed backup (${formatBytes(blob.size)}).`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Backup download failed.");
    }
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteContent.trim()) {
      setErrorMessage("Please enter both a title and knowledge content.");
      return;
    }
    setSavingNote(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await authFetch("/api/learning/universal/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: noteTitle.trim(),
          domain: noteDomain,
          content: noteContent.trim(),
          tags: noteTags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          verified: true,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; action?: string; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "Could not save note.");
      setStatusMessage(`Knowledge entry ${data.action || "saved"} and indexed locally.`);
      setNoteTitle("");
      setNoteContent("");
      setNoteTags("");
      setShowAddForm(false);
      await Promise.all([loadStats(), loadHub(), loadBrowse()]);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not save knowledge note.");
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteEntry = async (id: string, title: string) => {
    setDeletingId(id);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await authFetch(`/api/learning/universal/knowledge/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "Could not remove entry.");
      setStatusMessage(`Removed "${title}" from local knowledge library.`);
      await Promise.all([loadStats(), loadBrowse()]);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to remove entry.");
    } finally {
      setDeletingId(null);
    }
  };

  const maxDomainBytes = Math.max(1, ...(stats?.domains.map((d) => d.bytes) ?? [1]));

  return (
    <div className="space-y-5">
      {/* Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4">
        <div>
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-emerald-400" />
            <span>Knowledge Library Manager</span>
          </h2>
          <p className="mt-1 text-xs text-neutral-400">
            Real measured storage, commercial-clean open dataset acquisition, SQLite FTS5 indexing, integrity verification, and low-RAM retrieval.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.epub,.zip,.jsonl,.json,.csv,.tsv,.md,.txt,.html"
            onChange={(e) => void handleImportDatasetFile(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={busyAction === "import"}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-neutral-700 bg-[#141416] px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50 cursor-pointer"
          >
            <FileUp className="h-3.5 w-3.5" />
            <span>{busyAction === "import" ? "Importing..." : "Import Dataset"}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-black hover:bg-neutral-200 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Note</span>
          </button>
          <button
            type="button"
            onClick={() => void handleRebuildIndex()}
            disabled={rebuilding}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-neutral-700 bg-[#141416] px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${rebuilding ? "animate-spin" : ""}`} />
            <span>{rebuilding ? "Rebuilding..." : "Rebuild Index"}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadBackup()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-neutral-700 bg-[#141416] px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export (.jsonl.gz)</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-800/60 bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}
      {errorMessage && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-800/60 bg-rose-950/30 px-4 py-2.5 text-xs text-rose-200">
          <XCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Quick Add Note Form */}
      {showAddForm && (
        <form
          onSubmit={(e) => void handleSaveNote(e)}
          className="space-y-3 rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4"
        >
          <h3 className="text-xs font-semibold text-white">Import Local Knowledge Note</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Entry title (e.g. FastAPI Dependency Injection)"
              className="w-full rounded-lg border border-neutral-800 bg-[#141416] px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
            />
            <select
              value={noteDomain}
              onChange={(e) => setNoteDomain(e.target.value)}
              className="w-full rounded-lg border border-neutral-800 bg-[#141416] px-3 py-2 text-xs text-white focus:border-neutral-600 focus:outline-none"
            >
              {(stats?.domains.length
                ? stats.domains.map((d) => d.domain)
                : [
                    "AI, ML & Neural Systems",
                    "Programming & Software Engineering",
                    "Systems, APIs, Databases & DevOps",
                    "Finance, Economics & Trading Education",
                    "General Knowledge & Lifestyle",
                  ]
              ).map((dom) => (
                <option key={dom} value={dom}>
                  {dom}
                </option>
              ))}
            </select>
          </div>
          <textarea
            rows={4}
            value={noteContent}
            onChange={(e) => setNoteContent(e.target.value)}
            placeholder="Write a clear explanation, steps, code example, or reference note..."
            className="w-full rounded-lg border border-neutral-800 bg-[#141416] px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="text"
              value={noteTags}
              onChange={(e) => setNoteTags(e.target.value)}
              placeholder="Comma-separated tags (e.g. python, api, backend)"
              className="w-full sm:w-80 rounded-lg border border-neutral-800 bg-[#141416] px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="min-h-[36px] rounded-lg border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingNote}
                className="min-h-[36px] rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-black hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
              >
                {savingNote ? "Indexing..." : "Save & Index"}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Real Knowledge Acquisition Hub: Separate Storage Breakdown */}
      {hub && (
        <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-semibold text-white flex items-center gap-2">
                <Database className="h-4 w-4 text-sky-400" />
                <span>Real Knowledge Storage Breakdown (1.00 GB Target)</span>
              </h3>
              <p className="mt-0.5 text-[11px] text-neutral-400">
                Measured separately on disk. Unrelated media assets are never counted toward knowledge storage.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleBatchDownload("core")}
                disabled={busyAction === "batch:core"}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Core</span>
              </button>
              <button
                type="button"
                onClick={() => handleBatchDownload("expansion")}
                disabled={busyAction === "batch:expansion"}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Expansion</span>
              </button>
              <button
                type="button"
                onClick={handleVerifyIntegrity}
                disabled={busyAction === "verify"}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-neutral-700 bg-[#141416] px-2.5 py-1 text-[11px] text-neutral-200 hover:bg-neutral-800 disabled:opacity-50 cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>{busyAction === "verify" ? "Checking..." : "Verify Integrity"}</span>
              </button>
              <button
                type="button"
                onClick={handleCreateHubBackup}
                disabled={busyAction === "backup"}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-neutral-700 bg-[#141416] px-2.5 py-1 text-[11px] text-neutral-200 hover:bg-neutral-800 disabled:opacity-50 cursor-pointer"
              >
                <Archive className="h-3.5 w-3.5 text-sky-400" />
                <span>{busyAction === "backup" ? "Saving..." : "Backup Snapshot"}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-neutral-800 bg-[#121215] p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-neutral-300">Existing Baseline Raw</span>
                <span className="font-mono text-white">
                  {formatBytes(hub.storage.baselineRawBytes ?? 0)}
                </span>
              </div>
              <div className="mt-1.5 text-[11px] text-neutral-500">
                {hub.counts.baselineDatasetsCount ?? 0} datasets · {(hub.counts.baselineRecordsCount ?? 0).toLocaleString()} records
              </div>
            </div>
            <div className="rounded-xl border border-sky-900/50 bg-[#121215] p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sky-300">Additional Expansion (+1 GB)</span>
                <span className="font-mono text-white">
                  {formatBytes(hub.storage.expansionRawBytes ?? 0)} ({hub.storage.additionalRawProgressPercent ?? 0}%)
                </span>
              </div>
              <progress
                value={Math.min(100, hub.storage.additionalRawProgressPercent ?? 0)}
                max={100}
                className="mt-2 block h-2 w-full overflow-hidden rounded-full accent-sky-500 [&::-webkit-progress-bar]:bg-neutral-800 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-sky-500 [&::-moz-progress-bar]:bg-sky-500"
              />
              <div className="mt-1 text-[10px] text-neutral-500">
                {hub.counts.expansionDatasetsCount ?? 0} datasets · {(hub.counts.expansionRecordsCount ?? 0).toLocaleString()} records
              </div>
            </div>
            <div className="rounded-xl border border-neutral-800 bg-[#121215] p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-neutral-300">Total Indexed vs 1.00 GB</span>
                <span className="font-mono text-white">
                  {formatBytes(hub.storage.totalRealKnowledgeBytes)} ({hub.storage.targetOneGbProgressPercent}%)
                </span>
              </div>
              <progress
                value={Math.min(100, hub.storage.targetOneGbProgressPercent)}
                max={100}
                className="mt-2 block h-2 w-full overflow-hidden rounded-full accent-emerald-500 [&::-webkit-progress-bar]:bg-neutral-800 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-emerald-500 [&::-moz-progress-bar]:bg-emerald-500"
              />
              <div className="mt-1 text-[10px] text-neutral-500">
                Total raw source: {formatBytes(hub.storage.rawDownloadedFilesBytes)}
              </div>
            </div>
          </div>

          {hub.storageLocation && (
            <div className="rounded-xl border border-neutral-800/80 bg-[#121215] px-3 py-2 text-[11px] text-neutral-400">
              <span className="font-semibold text-neutral-200">Storage Location:</span>{" "}
              <span className="font-mono text-neutral-300">{hub.storageLocation.rawDir}</span>{" "}
              · Mode:{" "}
              <span className={hub.storageLocation.isCustomPersistentDir ? "text-emerald-300" : "text-amber-300"}>
                {hub.storageLocation.isCustomPersistentDir ? "Persistent Volume (AETHER_DATA_DIR)" : "Container Local Disk"}
              </span>
              <span className="block text-[10px] text-neutral-500 mt-0.5">{hub.storageLocation.note}</span>
            </div>
          )}

          {hub.backupsList && hub.backupsList.length > 0 && (
            <div className="rounded-xl border border-neutral-800/80 bg-[#121215] p-3 text-[11px] space-y-1.5">
              <div className="font-semibold text-neutral-300">Saved Snapshots ({hub.backupsList.length})</div>
              {hub.backupsList.slice(0, 4).map((b) => (
                <div key={b.fileName} className="flex flex-wrap items-center justify-between gap-2 text-neutral-400">
                  <span className="font-mono text-[10px] text-neutral-300 truncate">{b.fileName}</span>
                  <div className="flex items-center gap-2">
                    <span>{formatBytes(b.sizeBytes)}</span>
                    <button
                      type="button"
                      disabled={busyAction === `restore:${b.fileName}`}
                      onClick={() => handleRestoreSnapshot(b.fileName)}
                      className="rounded-md border border-neutral-700 px-2 py-0.5 text-[10px] text-neutral-200 hover:bg-neutral-800 disabled:opacity-50 cursor-pointer"
                    >
                      Verify / Restore
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6 text-[11px]">
            <div className="rounded-lg border border-neutral-800/80 bg-[#121215] p-2.5">
              <div className="text-neutral-500">Original Downloads</div>
              <div className="mt-1 font-mono font-medium text-white">
                {formatBytes(hub.storage.rawDownloadedFilesBytes)}
              </div>
            </div>
            <div className="rounded-lg border border-neutral-800/80 bg-[#121215] p-2.5">
              <div className="text-neutral-500">Extracted Metadata</div>
              <div className="mt-1 font-mono font-medium text-white">
                {formatBytes(hub.storage.extractedMetadataBytes)}
              </div>
            </div>
            <div className="rounded-lg border border-neutral-800/80 bg-[#121215] p-2.5">
              <div className="text-neutral-500">Curated Text</div>
              <div className="mt-1 font-mono font-medium text-white">
                {formatBytes(hub.storage.processedKnowledgeTextBytes)}
              </div>
            </div>
            <div className="rounded-lg border border-neutral-800/80 bg-[#121215] p-2.5">
              <div className="text-neutral-500">Processed SFT JSONL</div>
              <div className="mt-1 font-mono font-medium text-white">
                {formatBytes(hub.storage.processedDatasetJsonlBytes)}
              </div>
            </div>
            <div className="rounded-lg border border-neutral-800/80 bg-[#121215] p-2.5">
              <div className="text-neutral-500">SQLite DB &amp; FTS5</div>
              <div className="mt-1 font-mono font-medium text-white">
                {formatBytes(hub.storage.sqliteDbAndIndexBytes)}
              </div>
            </div>
            <div className="rounded-lg border border-neutral-800/80 bg-[#121215] p-2.5">
              <div className="text-neutral-500">Compressed Backups</div>
              <div className="mt-1 font-mono font-medium text-white">
                {formatBytes(hub.storage.compressedBackupsBytes)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-neutral-400">
            <span>
              Ready datasets: <strong className="text-neutral-200">{hub.counts.readyDatasetsCount}</strong> / {hub.counts.approvedCatalogCount} approved
            </span>
            <span>
              Dataset records: <strong className="text-neutral-200">{hub.counts.datasetRecordsTotal.toLocaleString()}</strong>
            </span>
            <span>
              FTS5 indexed: <strong className="text-neutral-200">{hub.counts.ftsIndexedTotal.toLocaleString()}</strong>
            </span>
            <span>
              Quota: <strong className="text-neutral-200">{hub.storage.configuredQuotaMb} MB</strong>
            </span>
            {hub.storage.diskFreeMb != null && (
              <span>
                Free disk: <strong className="text-neutral-200">{(hub.storage.diskFreeMb / 1024).toFixed(1)} GB</strong>
              </span>
            )}
          </div>

          {hub.failedResources.length > 0 && (
            <div className="rounded-xl border border-rose-900/60 bg-rose-950/25 p-3 text-xs space-y-1">
              <div className="font-semibold text-rose-300 flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>Failed Resources ({hub.failedResources.length})</span>
              </div>
              {hub.failedResources.map((f) => (
                <div key={f.id} className="text-[11px] text-rose-200/90">
                  <strong>{f.title}:</strong> {f.error}
                </div>
              ))}
            </div>
          )}

          {/* Approved Catalog Table / Cards */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
                Approved Commercial-Clean Resources (MIT / Apache-2.0 / BSD-3-Clause / CC-BY-4.0)
              </h4>
              <div className="flex items-center gap-2">
                {(["all", "baseline", "expansion"] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setHubWaveFilter(w)}
                    className={`rounded-md border px-2 py-0.5 text-[10px] capitalize cursor-pointer ${
                      hubWaveFilter === w
                        ? "border-sky-700 bg-sky-950/50 text-sky-300"
                        : "border-neutral-800 bg-neutral-900 text-neutral-400 hover:text-neutral-200"
                    }`}
                  >
                    {w}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setShowSkippedLicenses((v) => !v)}
                  className="text-[11px] text-amber-300 hover:text-amber-200 cursor-pointer"
                >
                  {showSkippedLicenses ? "Hide" : "Show"} skipped ({hub.counts.skippedLicenseCount})
                </button>
              </div>
            </div>

            <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
              {hub.catalog
                .filter((item) => {
                  if (hubWaveFilter === "all") return true;
                  const itemWave = item.wave ?? "baseline";
                  return itemWave === hubWaveFilter;
                })
                .map((item) => {
                const isActive = ["downloading", "verifying", "extracting", "ingesting", "queued"].includes(
                  item.status
                );
                const isPaused = item.status === "paused";
                const isReady = item.status === "ready";
                const hasDataset = Boolean(item.datasetId);
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-neutral-800/90 bg-[#121215] p-3 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-white">{item.title}</span>
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${statusBadgeClass(item.status)}`}
                          >
                            {item.status}
                          </span>
                          <span className="rounded-md border border-emerald-900/60 bg-emerald-950/30 px-1.5 py-0.5 text-[10px] text-emerald-300">
                            {item.license}
                          </span>
                          <span className="rounded-md border border-neutral-800 bg-neutral-900 px-1.5 py-0.5 text-[10px] text-neutral-400">
                            {item.format.toUpperCase()}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-neutral-400">
                          {item.domainLabel} · {item.language.toUpperCase()} · Est/Actual:{" "}
                          {formatBytes(item.downloadedBytes > 0 ? item.downloadedBytes : item.estimatedBytes)}
                          {isActive && item.speedMbps > 0 ? ` · ${item.speedMbps} Mbps` : ""}
                        </div>
                        <p className="mt-1 text-[11px] text-neutral-500">{item.description}</p>
                        {item.extractedRecords > 0 && (
                          <div className="mt-1 text-[10px] text-neutral-400">
                            Indexed: {item.extractedRecords.toLocaleString()} records · Duplicates skipped:{" "}
                            {item.duplicatesSkipped.toLocaleString()} · Rejected: {item.rejectedRecords}
                            {item.checksumSha256 ? ` · sha256:${item.checksumSha256.slice(0, 12)}` : ""}
                          </div>
                        )}
                        {item.errorMessage && (
                          <div className="mt-1 text-[10px] text-rose-300">{item.errorMessage}</div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {!hasDataset && (
                          <button
                            type="button"
                            disabled={busyAction === `dl:${item.id}`}
                            onClick={() => handleStartResource(item)}
                            className="inline-flex min-h-[30px] items-center gap-1 rounded-md bg-white px-2.5 py-1 text-[11px] font-medium text-black hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
                          >
                            <Download className="h-3 w-3" />
                            Download
                          </button>
                        )}
                        {hasDataset && isActive && item.datasetId && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleDatasetControl(item.datasetId!, "pause", item.title)}
                              className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-neutral-700 px-2 py-1 text-[11px] text-neutral-200 hover:bg-neutral-800 cursor-pointer"
                            >
                              <Pause className="h-3 w-3" />
                              Pause
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDatasetControl(item.datasetId!, "cancel", item.title)}
                              className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-rose-800/70 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Square className="h-3 w-3" />
                              Cancel
                            </button>
                          </>
                        )}
                        {hasDataset && (isPaused || item.status === "failed" || item.status === "cancelled") && item.datasetId && (
                          <button
                            type="button"
                            onClick={() => handleDatasetControl(item.datasetId!, "resume", item.title)}
                            className="inline-flex min-h-[30px] items-center gap-1 rounded-md bg-sky-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-sky-500 cursor-pointer"
                          >
                            <Play className="h-3 w-3" />
                            Resume
                          </button>
                        )}
                        {hasDataset && isReady && item.datasetId && (
                          <button
                            type="button"
                            disabled={busyAction === `reindex:${item.datasetId}`}
                            onClick={() => handleDatasetControl(item.datasetId!, "reindex", item.title)}
                            className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-neutral-700 px-2 py-1 text-[11px] text-neutral-200 hover:bg-neutral-800 cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Re-index
                          </button>
                        )}
                        {hasDataset && item.datasetId && (
                          <button
                            type="button"
                            disabled={busyAction === `remove:${item.datasetId}`}
                            onClick={() => handleDatasetControl(item.datasetId!, "remove", item.title)}
                            title="Remove dataset and free disk space"
                            className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-neutral-800 px-2 py-1 text-[11px] text-neutral-400 hover:border-rose-800 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {(isActive || isPaused || isReady) && (
                      <progress
                        value={Math.min(100, item.percent)}
                        max={100}
                        className="block h-1.5 w-full overflow-hidden rounded-full accent-emerald-500 [&::-webkit-progress-bar]:bg-neutral-800 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-emerald-500 [&::-moz-progress-bar]:bg-emerald-500"
                      />
                    )}
                  </div>
                );
              })}
            </div>

            {showSkippedLicenses && (
              <div className="rounded-xl border border-amber-900/50 bg-[#121215] p-3 space-y-2">
                <div className="text-[11px] font-semibold text-amber-300">
                  Excluded / Skipped Upstream Sources (License &amp; Access Policy)
                </div>
                <div className="space-y-1.5">
                  {hub.skippedLicenseSources.map((s) => (
                    <div
                      key={s.sourceUrl}
                      className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-300 border-t border-neutral-800/70 pt-1.5 first:border-t-0 first:pt-0"
                    >
                      <span className="font-medium text-neutral-200">{s.title}</span>
                      <span className="font-mono text-[10px] text-amber-300">{s.detectedLicense}</span>
                      <span className="w-full text-[10px] text-neutral-500">{s.reason}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4">
          <div className="flex items-center gap-1.5 text-[11px] text-neutral-400">
            <Layers className="h-3.5 w-3.5 text-sky-400" />
            <span>Curated Knowledge</span>
          </div>
          <div className="mt-1.5 text-xl font-semibold text-white">
            {stats ? stats.totalEntries : loadingStats ? "…" : "0"}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500">
            {stats
              ? `${stats.domainCount} domains · ${stats.duplicateCount} duplicates`
              : "Loading metrics"}
          </div>
        </div>

        <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4">
          <div className="flex items-center gap-1.5 text-[11px] text-neutral-400">
            <Database className="h-3.5 w-3.5 text-emerald-400" />
            <span>Total Managed Disk</span>
          </div>
          <div className="mt-1.5 text-xl font-semibold text-white">
            {hub ? formatBytes(hub.storage.totalRealKnowledgeBytes) : stats ? formatBytes(stats.storage.actualManagedBytes) : "…"}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500">
            {stats
              ? `SQLite ${formatBytes(stats.storage.sqliteDbBytes)} · gzip ${stats.storage.compressionRatio}×`
              : "Honest disk size"}
          </div>
        </div>

        <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4">
          <div className="flex items-center gap-1.5 text-[11px] text-neutral-400">
            <ShieldCheck className="h-3.5 w-3.5 text-violet-400" />
            <span>Communication Corpus</span>
          </div>
          <div className="mt-1.5 text-xl font-semibold text-white">
            {stats ? stats.communicationCorpus.totalExamples : "…"}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500">
            {stats?.communicationCorpus.macroF1 != null
              ? `Intent macro-F1: ${stats.communicationCorpus.macroF1}%`
              : "EN / Hinglish / HI"}
          </div>
        </div>

        <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4">
          <div className="flex items-center gap-1.5 text-[11px] text-neutral-400">
            <HardDrive className="h-3.5 w-3.5 text-amber-400" />
            <span>Free Disk Capacity</span>
          </div>
          <div className="mt-1.5 text-xl font-semibold text-white">
            {stats ? formatBytes(stats.disk.freeBytes) : "…"}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500">
            {hub
              ? `Raw target: ${hub.storage.rawOnlyProgressPercent}% of 1.00 GB`
              : "No fake filler bytes"}
          </div>
        </div>
      </div>

      {/* Persistence Tiers Honesty Banner */}
      {stats && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-emerald-900/50 bg-[#0d0d0f] p-3.5 text-xs">
            <div className="font-semibold text-emerald-300">
              {stats.storage.persistenceTiers.repoSeededPermanent.label}
            </div>
            <div className="mt-1 text-neutral-300">
              {stats.storage.persistenceTiers.repoSeededPermanent.entries} curated entries in Git
            </div>
            <p className="mt-1 text-[11px] text-neutral-500">
              {stats.storage.persistenceTiers.repoSeededPermanent.description}
            </p>
          </div>
          <div className="rounded-xl border border-amber-900/50 bg-[#0d0d0f] p-3.5 text-xs">
            <div className="font-semibold text-amber-300">
              {stats.storage.persistenceTiers.localEphemeralDisk.label}
            </div>
            <div className="mt-1 text-neutral-300">
              {formatBytes(stats.storage.persistenceTiers.localEphemeralDisk.bytes)} active on disk
            </div>
            <p className="mt-1 text-[11px] text-neutral-500">
              {stats.storage.persistenceTiers.localEphemeralDisk.description}
            </p>
          </div>
          <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-3.5 text-xs">
            <div className="font-semibold text-neutral-200">
              {stats.storage.persistenceTiers.cloudSync.label}
            </div>
            <div className="mt-1 text-neutral-400">Local-first mode active</div>
            <p className="mt-1 text-[11px] text-neutral-500">
              {stats.storage.persistenceTiers.cloudSync.description}
            </p>
          </div>
        </div>
      )}

      {/* Domain Storage Breakdown & Licenses */}
      {stats && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4 lg:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-white">Curated Domain Breakdown</h3>
              <span className="text-[11px] text-neutral-500">
                {stats.indexStatus.vocabularyTerms.toLocaleString()} indexed terms · v{stats.indexStatus.indexVersion}
              </span>
            </div>
            <div className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
              {stats.domains.map((dom) => {
                const widthPct = Math.max(4, Math.round((dom.bytes / maxDomainBytes) * 100));
                return (
                  <button
                    key={dom.domain}
                    type="button"
                    onClick={() => {
                      setSelectedDomain(selectedDomain === dom.domain ? "" : dom.domain);
                      setPage(1);
                    }}
                    className={`w-full rounded-lg border p-2 text-left transition-colors cursor-pointer ${
                      selectedDomain === dom.domain
                        ? "border-white/40 bg-neutral-900"
                        : "border-neutral-800/80 bg-[#121215] hover:border-neutral-700"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate font-medium text-neutral-200">{dom.domain}</span>
                      <span className="shrink-0 text-neutral-400">
                        {dom.count} docs · {formatBytes(dom.bytes)}
                      </span>
                    </div>
                    <progress
                      value={widthPct}
                      max={100}
                      className="mt-1.5 block h-1.5 w-full overflow-hidden rounded-full accent-emerald-500 [&::-webkit-progress-bar]:bg-neutral-800 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-emerald-500/80 [&::-moz-progress-bar]:bg-emerald-500/80"
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-4">
            <div>
              <h3 className="text-xs font-semibold text-white">License &amp; Provenance</h3>
              <div className="mt-2 space-y-1.5">
                {stats.licenses.map((lic) => (
                  <div
                    key={lic.license}
                    className="flex items-center justify-between gap-2 text-[11px] text-neutral-300"
                  >
                    <span className="truncate">{lic.license}</span>
                    <span className="shrink-0 font-mono text-neutral-400">{lic.count}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="border-t border-neutral-800 pt-3">
              <h3 className="text-xs font-semibold text-white">Languages</h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {stats.languages.map((lang) => (
                  <span
                    key={lang.language}
                    className="rounded-md border border-neutral-800 bg-[#141416] px-2 py-0.5 text-[11px] text-neutral-300"
                  >
                    {lang.language}: {lang.count}
                  </span>
                ))}
              </div>
            </div>
            {hub && hub.domains.length > 0 && (
              <div className="border-t border-neutral-800 pt-3 space-y-1.5">
                <h3 className="text-xs font-semibold text-white">Acquired Datasets by Domain</h3>
                {hub.domains.slice(0, 6).map((d) => (
                  <div
                    key={d.domain}
                    className="flex items-center justify-between gap-2 text-[11px] text-neutral-300"
                  >
                    <span className="truncate">{d.domain}</span>
                    <span className="shrink-0 font-mono text-neutral-400">
                      {formatBytes(d.rawBytes)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Search & Paginated Knowledge Browser */}
      <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search knowledge (English, Hindi, Hinglish)..."
              className="w-full rounded-lg border border-neutral-800 bg-[#141416] pl-9 pr-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
            />
          </div>
          <select
            value={selectedDomain}
            onChange={(e) => {
              setSelectedDomain(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-neutral-800 bg-[#141416] px-2.5 py-2 text-xs text-neutral-200 focus:border-neutral-600 focus:outline-none"
          >
            <option value="">All Domains</option>
            {stats?.domains.map((d) => (
              <option key={d.domain} value={d.domain}>
                {d.domain} ({d.count})
              </option>
            ))}
          </select>
          <select
            value={selectedLevel}
            onChange={(e) => {
              setSelectedLevel(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-neutral-800 bg-[#141416] px-2.5 py-2 text-xs text-neutral-200 focus:border-neutral-600 focus:outline-none"
          >
            <option value="all">All Levels</option>
            <option value="basic">Basic</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </select>
          <select
            value={selectedSource}
            onChange={(e) => {
              const v = e.target.value;
              setSelectedSource(v === "seed" || v === "user" ? v : "all");
              setPage(1);
            }}
            className="rounded-lg border border-neutral-800 bg-[#141416] px-2.5 py-2 text-xs text-neutral-200 focus:border-neutral-600 focus:outline-none"
          >
            <option value="all">All Sources</option>
            <option value="seed">Repo-Seeded Core</option>
            <option value="user">User-Added</option>
          </select>
        </div>

        <div className="space-y-2">
          {loadingBrowse && !browse ? (
            <div className="py-8 text-center text-xs text-neutral-500">Loading knowledge entries...</div>
          ) : !browse || browse.items.length === 0 ? (
            <div className="py-8 text-center text-xs text-neutral-500">
              No entries match the current filter.
            </div>
          ) : (
            browse.items.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-neutral-800/90 bg-[#141416] p-3 text-xs space-y-1.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-white">{item.title}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-neutral-400">
                      <span>{item.domain}</span>
                      <span>· {item.level}</span>
                      <span>· {item.language}</span>
                      <span>· {formatBytes(item.contentLengthBytes)}</span>
                      {typeof item.score === "number" && (
                        <span className="text-emerald-400">· score {item.score.toFixed(2)}</span>
                      )}
                    </div>
                  </div>
                  {!item.isSeed && (
                    <button
                      type="button"
                      disabled={deletingId === item.id}
                      onClick={() => void handleDeleteEntry(item.id, item.title)}
                      title="Delete user-added entry"
                      className="shrink-0 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-800 hover:text-rose-400 disabled:opacity-40 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <p className="text-[11px] leading-relaxed text-neutral-300 line-clamp-2">
                  {item.contentPreview}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-neutral-500">
                  <span className="truncate">
                    {item.license} · sha:{item.contentHash.slice(0, 10)} ·{" "}
                    {item.isSeed ? "Seeded Core" : "User Added"}
                  </span>
                  <span className="truncate">{item.tags.slice(0, 4).join(", ")}</span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Pagination */}
        {browse && browse.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-neutral-800 pt-3 text-xs text-neutral-400">
            <span>
              Page {browse.page} of {browse.totalPages} ({browse.total} results)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={browse.page <= 1 || loadingBrowse}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-neutral-700 px-2.5 py-1 text-neutral-200 hover:bg-neutral-800 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={browse.page >= browse.totalPages || loadingBrowse}
                onClick={() => setPage((p) => Math.min(browse.totalPages, p + 1))}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-neutral-700 px-2.5 py-1 text-neutral-200 hover:bg-neutral-800 disabled:opacity-40 cursor-pointer"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
