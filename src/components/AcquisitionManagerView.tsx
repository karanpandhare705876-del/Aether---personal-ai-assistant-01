import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArchiveRestore,
  BookOpen,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  ExternalLink,
  FileCode2,
  FileUp,
  FlaskConical,
  FolderArchive,
  Gauge,
  HardDrive,
  Layers,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { authFetch } from "../utils/apiClient";

type AcquisitionSubTab = "discover" | "datasets" | "models" | "training" | "storage";

interface DiscoveredFileEntry {
  url: string;
  fileName: string;
  format: string;
  sizeBytes: number;
  sha256?: string;
}

interface DiscoveredResource {
  id: string;
  sourceProvider: string;
  resourceType: string;
  externalId: string;
  title: string;
  description: string;
  category: string;
  url: string;
  files: DiscoveredFileEntry[];
  version: string;
  license: string;
  licenseVerified: boolean;
  commercialAllowed: boolean;
  restrictions: string;
  format: string;
  runtime: string;
  estimatedBytes: number;
  checksum: string;
  gatedOrRestricted: boolean;
  tags: string[];
  discoveredAt: number;
}

interface OpenDatasetRow {
  id: string;
  sourceId: string;
  sourceProvider: string;
  externalId: string;
  title: string;
  category: string;
  version: string;
  license: string;
  licenseRestrictions: string;
  sourceUrl: string;
  downloadUrl: string;
  format: string;
  rawBytes: number;
  downloadedBytes: number;
  totalBytes: number;
  extractedRecords: number;
  duplicatesSkipped: number;
  rejectedRecords: number;
  checksumSha256: string;
  checksumVerified: boolean;
  resumeSupported: boolean;
  status: string;
  fineTuneJsonlPath: string;
  duplicateOf: string | null;
  errorMessage: string | null;
  deletedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

interface DatasetRecordRow {
  id: string;
  datasetId: string;
  recordIndex: number;
  category: string;
  title: string;
  instruction: string;
  inputText: string;
  outputText: string;
  contentText: string;
  language: string;
  qualityScore: number;
}

interface CatalogedModel {
  id: string;
  sourceProvider: string;
  repoId: string;
  name: string;
  architecture: string;
  parameterCount: string;
  quantization: string;
  format: "GGUF" | "MLC-WebGPU" | "Safetensors" | "ONNX" | "Other";
  supportedRuntime: string;
  license: string;
  usageRestrictions: string;
  downloadBytes: number;
  minRamMb: number;
  minStorageMb: number;
  languages: string[];
  capabilities: string[];
  isCompatibleHost: boolean;
  compatibilityReason: string;
  downloadUrl: string;
  fileName: string;
  sha256: string;
  status: string;
  localModelId: string | null;
}

interface DownloadProgressItem {
  datasetId: string;
  title: string;
  active: boolean;
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  speedMbps: number;
  resumed: boolean;
  stage: string;
}

interface AcquisitionJobRow {
  id: string;
  jobType: string;
  targetId: string;
  title: string;
  status: string;
  progressPercent: number;
  downloadedBytes: number;
  totalBytes: number;
  recordsProcessed: number;
  attempts: number;
  errorMessage: string | null;
  updatedAt: number;
}

interface StorageBreakdown {
  categories: {
    datasetsRawBytes: number;
    datasetsFinetuneBytes: number;
    datasetsTrashBytes: number;
    finetuneRunsBytes?: number;
    knowledgeFilesBytes: number;
    modelWeightsBytes: number;
    runtimeBytes?: number;
    conversationsAndDbBytes: number;
  };
  totalManagedBytes: number;
  configuredQuotaMb: number;
  remainingQuotaBytes?: number;
  diskFreeMb: number;
  diskTotalMb: number;
}

interface FineTuneHardwareReport {
  pythonAvailable: boolean;
  pythonVersion: string | null;
  gpuAvailable: boolean;
  gpuName: string | null;
  cpuCores: number;
  totalRamMb: number;
  freeRamMb: number;
  readyForLocalTraining: boolean;
  blockingReasons: string[];
  recommendedExternalEnvironment: string;
}

interface FineTuneRunRow {
  id: string;
  name: string;
  baseModelId: string;
  baseModelRepo: string;
  method: string;
  trainCount: number;
  valCount: number;
  trainPath: string;
  valPath: string;
  status: string;
  resultingVersionId: string | null;
  errorMessage: string | null;
  createdAt: number;
}

interface ModelVersionRow {
  id: string;
  baseModelId: string;
  versionTag: string;
  format: string;
  storagePath: string;
  active: boolean;
  evalScore: number | null;
  notes: string;
  createdAt: number;
}

interface SubjectCoverageRow {
  id: string;
  name: string;
  gapLevel?: string;
  recordCount: number;
  datasetCount: number;
  coveragePercent: number;
}

interface KnowledgeGapRow {
  id: string;
  subjectName: string;
  queryText: string;
  status: string;
  hitCount: number;
}

interface AutonomousStatusSnapshot {
  config: {
    enabled: boolean;
    intervalMinutes: number;
    maxSingleDownloadMb: number;
  };
  running: boolean;
  lastRunAt: number | null;
  lastSummary: string | null;
}

interface EvaluationRunRow {
  id: string;
  mode: string;
  totalQuestions: number;
  retrievalAccuracy: number;
  factualCorrectness: number;
  calculationAccuracy: number;
  offlineSuccessRate: number;
  sourceQuality: number;
  createdAt: number;
}

interface OverviewPayload {
  ok: boolean;
  sources: DiscoveredResource[];
  library: {
    datasets: OpenDatasetRow[];
    deletedDatasets: OpenDatasetRow[];
    categories: Record<string, { datasets: number; records: number; bytes: number }>;
    totalDatasets: number;
    totalRecords: number;
    totalBytes: number;
    activeDownloads: DownloadProgressItem[];
    jobs: AcquisitionJobRow[];
    storage: StorageBreakdown;
  };
  models: CatalogedModel[];
  hostHardware: {
    totalRamMb: number;
    freeRamMb: number;
    freeDiskMb: number;
    runtimeAvailable: boolean;
    activeLocalModelId: string | null;
    activeLocalModelName: string | null;
  };
  quotaMb: number;
}

interface RagQueryResponse {
  ok: boolean;
  query: string;
  savedKnowledgeHits: Array<{ entry: { id: string; title: string; domain: string }; score: number }>;
  datasetHits: Array<{
    record: DatasetRecordRow;
    datasetTitle: string;
    datasetLicense: string;
    datasetUrl: string;
    score: number;
  }>;
  synthesis?: {
    ok: boolean;
    reply?: string;
    activeProvider?: string;
    activeModel?: string;
    runtime?: string;
    error?: string;
  } | null;
}

const PROVIDERS = [
  { id: "all", label: "All Sources" },
  { id: "huggingface_datasets", label: "Hugging Face" },
  { id: "github", label: "GitHub" },
  { id: "wikimedia", label: "Wikimedia" },
  { id: "common_crawl", label: "Common Crawl" },
  { id: "openalex", label: "OpenAlex" },
  { id: "arxiv", label: "arXiv" },
  { id: "gutenberg", label: "Gutenberg" },
  { id: "official_docs", label: "Official Docs" },
];

const CATEGORIES = [
  { id: "all", label: "All Categories" },
  { id: "qa", label: "Q&A" },
  { id: "instruction", label: "Instruction" },
  { id: "educational", label: "Educational" },
  { id: "reasoning_math", label: "Reasoning & Math" },
  { id: "programming", label: "Programming" },
  { id: "multilingual", label: "Multilingual" },
  { id: "scientific_research", label: "Scientific Research" },
  { id: "web_docs", label: "Web & Docs" },
];

function fmtBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GiB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${bytes} B`;
}

function fmtNum(n: number): string {
  return Number.isFinite(n) ? n.toLocaleString() : "0";
}

interface AcquisitionManagerViewProps {
  onSendPromptToChat?: (promptText: string) => void;
  onOpenModelsTab?: () => void;
}

export const AcquisitionManagerView: React.FC<AcquisitionManagerViewProps> = ({
  onSendPromptToChat,
  onOpenModelsTab,
}) => {
  const [subTab, setSubTab] = useState<AcquisitionSubTab>("discover");
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  // Discover state
  const [discoverQuery, setDiscoverQuery] = useState("instruction math coding");
  const [providerFilter, setProviderFilter] = useState("all");
  const [selectedSourceIds, setSelectedSourceIds] = useState<Set<string>>(new Set());
  const [customUrl, setCustomUrl] = useState("");
  const [customTitle, setCustomTitle] = useState("");
  const [customLicense, setCustomLicense] = useState("MIT");
  const [customCategory, setCustomCategory] = useState("instruction");

  // Datasets state
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [showTrash, setShowTrash] = useState(false);
  const [inspectingDataset, setInspectingDataset] = useState<{
    dataset: OpenDatasetRow;
    records: DatasetRecordRow[];
  } | null>(null);
  const [ragQuery, setRagQuery] = useState("");
  const [ragResult, setRagResult] = useState<RagQueryResponse | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  // Models state
  const [modelSearchQuery, setModelSearchQuery] = useState("qwen");
  const [modelFormatFilter, setModelFormatFilter] = useState<"all" | "GGUF" | "MLC-WebGPU" | "Safetensors">("all");
  const [pendingApprovalModel, setPendingApprovalModel] = useState<CatalogedModel | null>(null);

  // Quota & Training/Autonomy state
  const [quotaInputMb, setQuotaInputMb] = useState("2048");
  const [ftHardware, setFtHardware] = useState<FineTuneHardwareReport | null>(null);
  const [ftRuns, setFtRuns] = useState<FineTuneRunRow[]>([]);
  const [modelVersions, setModelVersions] = useState<ModelVersionRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectCoverageRow[]>([]);
  const [gaps, setGaps] = useState<KnowledgeGapRow[]>([]);
  const [autoStatus, setAutoStatus] = useState<AutonomousStatusSnapshot | null>(null);
  const [evalRuns, setEvalRuns] = useState<EvaluationRunRow[]>([]);
  const [ftRunName, setFtRunName] = useState("AETHER 2GB Multi-Domain SFT");
  const [ftBaseModelId, setFtBaseModelId] = useState("qwen2.5-0.5b-instruct-q4_k_m");
  const [ftMethod, setFtMethod] = useState<"LoRA" | "QLoRA">("QLoRA");
  const [importVersionTag, setImportVersionTag] = useState("v1.1-colab-sft");
  const [importFormat, setImportFormat] = useState<"GGUF" | "LoRA-Adapter">("GGUF");
  const importModelInputRef = useRef<HTMLInputElement | null>(null);

  const loadTrainingState = useCallback(async () => {
    try {
      const [ftRes, subRes, gapRes, autoRes, evalRes] = await Promise.all([
        authFetch("/api/acquisition/finetune/runs"),
        authFetch("/api/acquisition/subjects"),
        authFetch("/api/acquisition/gaps"),
        authFetch("/api/acquisition/autonomous/status"),
        authFetch("/api/acquisition/evaluations"),
      ]);
      if (ftRes.ok) {
        const d = (await ftRes.json()) as {
          hardware?: FineTuneHardwareReport;
          runs?: FineTuneRunRow[];
          versions?: ModelVersionRow[];
        };
        if (d.hardware) setFtHardware(d.hardware);
        if (Array.isArray(d.runs)) setFtRuns(d.runs);
        if (Array.isArray(d.versions)) setModelVersions(d.versions);
      }
      if (subRes.ok) {
        const d = (await subRes.json()) as { subjects?: SubjectCoverageRow[] };
        if (Array.isArray(d.subjects)) setSubjects(d.subjects);
      }
      if (gapRes.ok) {
        const d = (await gapRes.json()) as { gaps?: KnowledgeGapRow[] };
        if (Array.isArray(d.gaps)) setGaps(d.gaps);
      }
      if (autoRes.ok) {
        const d = (await autoRes.json()) as AutonomousStatusSnapshot;
        if (d.config) setAutoStatus(d);
      }
      if (evalRes.ok) {
        const d = (await evalRes.json()) as { runs?: EvaluationRunRow[] };
        if (Array.isArray(d.runs)) setEvalRuns(d.runs);
      }
    } catch {
      // Non-blocking supplementary intelligence panel refresh
    }
  }, []);

  const loadOverview = useCallback(async () => {
    try {
      const resp = await authFetch("/api/acquisition/overview");
      const data = (await resp.json()) as OverviewPayload & { error?: string };
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || "Failed to load acquisition system state.");
      }
      setOverview(data);
      setQuotaInputMb(String(data.quotaMb || 2048));
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to load acquisition overview.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
    void loadTrainingState();
  }, [loadOverview, loadTrainingState]);

  useEffect(() => {
    const hasActive = (overview?.library.activeDownloads.length ?? 0) > 0;
    if (!hasActive) return;
    const timer = window.setInterval(() => {
      void loadOverview();
    }, 1500);
    return () => window.clearInterval(timer);
  }, [overview?.library.activeDownloads.length, loadOverview]);

  const filteredSources = useMemo(() => {
    const list = overview?.sources ?? [];
    if (providerFilter === "all") return list;
    return list.filter((s) => s.sourceProvider === providerFilter);
  }, [overview?.sources, providerFilter]);

  const filteredDatasets = useMemo(() => {
    const list = showTrash
      ? overview?.library.deletedDatasets ?? []
      : overview?.library.datasets ?? [];
    if (categoryFilter === "all") return list;
    return list.filter((d) => d.category === categoryFilter);
  }, [overview?.library.datasets, overview?.library.deletedDatasets, categoryFilter, showTrash]);

  const filteredModels = useMemo(() => {
    const list = overview?.models ?? [];
    if (modelFormatFilter === "all") return list;
    return list.filter((m) => m.format === modelFormatFilter);
  }, [overview?.models, modelFormatFilter]);

  const handleDiscoverResources = async () => {
    setBusyAction("discover");
    setNotice(null);
    try {
      const resp = await authFetch("/api/acquisition/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: discoverQuery.trim() || "instruction",
          providers: providerFilter === "all" ? undefined : [providerFilter],
          limitPerProvider: 4,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        resources?: DiscoveredResource[];
        persistedCount?: number;
        providerErrors?: Record<string, string>;
        error?: string;
      };
      if (!resp.ok || !data.ok) throw new Error(data.error || "Discovery failed.");
      const errCount = Object.keys(data.providerErrors || {}).length;
      setNotice({
        kind: "ok",
        text: `Discovered ${data.resources?.length ?? 0} permitted resources (${data.persistedCount ?? 0} cataloged)${errCount > 0 ? ` · ${errCount} provider timeout(s) skipped` : ""}.`,
      });
      await loadOverview();
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Discovery failed." });
    } finally {
      setBusyAction(null);
    }
  };

  const toggleSourceSelect = (id: string) => {
    setSelectedSourceIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDownloadSource = async (source: DiscoveredResource) => {
    setBusyAction(`dl:${source.id}`);
    setNotice(null);
    try {
      const estResp = await authFetch("/api/acquisition/datasets/estimate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ estimatedBytes: source.estimatedBytes }),
      });
      const est = (await estResp.json()) as { withinQuota?: boolean; enoughDiskSpace?: boolean; reason?: string };
      if (!est.withinQuota || !est.enoughDiskSpace) {
        throw new Error(est.reason || "Storage limit reached.");
      }

      const resp = await authFetch("/api/acquisition/datasets/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceId: source.id, waitForCompletion: true }),
      });
      const data = (await resp.json()) as { ok?: boolean; dataset?: OpenDatasetRow; error?: string };
      if (!resp.ok || !data.ok) throw new Error(data.error || "Dataset download failed.");
      setNotice({
        kind: "ok",
        text: `Acquired "${data.dataset?.title}" (${fmtNum(data.dataset?.extractedRecords ?? 0)} records, ${fmtBytes(data.dataset?.rawBytes ?? 0)}) · SHA-256 verified.`,
      });
      setSubTab("datasets");
      await loadOverview();
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Download failed." });
    } finally {
      setBusyAction(null);
    }
  };

  const handleBatchDownload = async () => {
    const ids = [...selectedSourceIds];
    if (ids.length === 0) return;
    setBusyAction("batch-dl");
    setNotice(null);
    try {
      const resp = await authFetch("/api/acquisition/datasets/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceIds: ids, waitForCompletion: false }),
      });
      const data = (await resp.json()) as { ok?: boolean; results?: unknown[]; error?: string };
      if (!resp.ok || !data.ok) throw new Error(data.error || "Batch queue failed.");
      setSelectedSourceIds(new Set());
      setNotice({
        kind: "ok",
        text: `Queued ${ids.length} datasets for background streaming download & ingestion.`,
      });
      setSubTab("datasets");
      await loadOverview();
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Batch download failed." });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCustomUrlDownload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customUrl.trim()) return;
    setBusyAction("custom-url");
    setNotice(null);
    try {
      const resp = await authFetch("/api/acquisition/datasets/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          downloadUrl: customUrl.trim(),
          title: customTitle.trim() || undefined,
          license: customLicense.trim() || "MIT",
          category: customCategory,
          waitForCompletion: true,
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; dataset?: OpenDatasetRow; error?: string };
      if (!resp.ok || !data.ok) throw new Error(data.error || "Custom URL download failed.");
      setCustomUrl("");
      setCustomTitle("");
      setNotice({
        kind: "ok",
        text: `Acquired "${data.dataset?.title}" (${fmtNum(data.dataset?.extractedRecords ?? 0)} records).`,
      });
      await loadOverview();
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Custom download failed." });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDatasetAction = async (
    id: string,
    action: "pause" | "resume" | "retry" | "check-update" | "restore" | "delete" | "purge"
  ) => {
    setBusyAction(`ds:${action}:${id}`);
    setNotice(null);
    try {
      const url =
        action === "delete"
          ? `/api/acquisition/datasets/${encodeURIComponent(id)}`
          : action === "purge"
          ? `/api/acquisition/datasets/${encodeURIComponent(id)}?permanent=true`
          : `/api/acquisition/datasets/${encodeURIComponent(id)}/${action}`;
      const method = action === "delete" || action === "purge" ? "DELETE" : "POST";
      const resp = await authFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body:
          action === "resume" || action === "retry"
            ? JSON.stringify({ waitForCompletion: true })
            : undefined,
      });
      const data = (await resp.json()) as { ok?: boolean; reason?: string; error?: string };
      if (!resp.ok || !data.ok) throw new Error(data.error || `Dataset ${action} failed.`);
      setNotice({
        kind: "ok",
        text: data.reason || `Action "${action}" completed cleanly.`,
      });
      await loadOverview();
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Action failed." });
    } finally {
      setBusyAction(null);
    }
  };

  const handleInspectRecords = async (dataset: OpenDatasetRow) => {
    setBusyAction(`inspect:${dataset.id}`);
    try {
      const resp = await authFetch(`/api/acquisition/datasets/${encodeURIComponent(dataset.id)}/records?limit=25`);
      const data = (await resp.json()) as { ok?: boolean; records?: DatasetRecordRow[]; error?: string };
      if (!resp.ok || !data.ok) throw new Error(data.error || "Failed to load records.");
      setInspectingDataset({ dataset, records: data.records || [] });
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Failed to load records." });
    } finally {
      setBusyAction(null);
    }
  };

  const handleLocalFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusyAction("upload");
    setNotice(null);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let bin = "";
      for (let i = 0; i < bytes.byteLength; i++) {
        bin += String.fromCharCode(bytes[i]);
      }
      const base64Data = btoa(bin);
      const resp = await authFetch("/api/acquisition/datasets/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: file.name,
          base64Data,
          category: categoryFilter === "all" ? undefined : categoryFilter,
          license: "CC-BY-4.0 / User-Imported",
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; dataset?: OpenDatasetRow; error?: string };
      if (!resp.ok || !data.ok) throw new Error(data.error || "Import failed.");
      setNotice({
        kind: "ok",
        text: `Imported "${data.dataset?.title}" (${fmtNum(data.dataset?.extractedRecords ?? 0)} records, ${fmtNum(data.dataset?.duplicatesSkipped ?? 0)} duplicates skipped).`,
      });
      await loadOverview();
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "File import failed." });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRagSearch = async (synthesizeOffline: boolean) => {
    if (!ragQuery.trim()) return;
    setBusyAction(synthesizeOffline ? "rag-llm" : "rag-search");
    setNotice(null);
    try {
      const resp = await authFetch("/api/acquisition/rag-query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: ragQuery.trim(),
          limit: 5,
          synthesizeOffline,
        }),
      });
      const data = (await resp.json()) as RagQueryResponse & { error?: string };
      if (!resp.ok || !data.ok) throw new Error(data.error || "RAG query failed.");
      setRagResult(data);
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "RAG query failed." });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDiscoverModels = async () => {
    setBusyAction("discover-models");
    setNotice(null);
    try {
      const resp = await authFetch("/api/acquisition/models/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: modelSearchQuery.trim(),
          format: modelFormatFilter,
          limit: 6,
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; models?: CatalogedModel[]; error?: string };
      if (!resp.ok || !data.ok) throw new Error(data.error || "Model discovery failed.");
      setNotice({
        kind: "ok",
        text: `Cataloged ${data.models?.length ?? 0} pretrained open-source models (${modelFormatFilter}).`,
      });
      await loadOverview();
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Model discovery failed." });
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmDownloadModel = async () => {
    if (!pendingApprovalModel) return;
    const model = pendingApprovalModel;
    setPendingApprovalModel(null);
    setBusyAction(`dl-model:${model.id}`);
    setNotice(null);
    try {
      const resp = await authFetch("/api/acquisition/models/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          catalogModelId: model.id,
          userApproved: true,
          autoActivate: true,
          waitForCompletion: false,
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; modelId?: string; error?: string };
      if (!resp.ok || !data.ok) throw new Error(data.error || "Model download failed.");
      setNotice({
        kind: "ok",
        text: `Approved & started GGUF weight download for "${model.name}" (${model.quantization}) -> ${model.supportedRuntime}. Monitor progress in AI Models & Router.`,
      });
      await loadOverview();
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Model download failed." });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveQuota = async () => {
    const val = Number(quotaInputMb);
    if (!Number.isFinite(val) || val < 256) return;
    setBusyAction("quota");
    try {
      const resp = await authFetch("/api/acquisition/quota", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quotaMb: val }),
      });
      const data = (await resp.json()) as { ok?: boolean; quotaMb?: number; error?: string };
      if (!resp.ok || !data.ok) throw new Error(data.error || "Failed to update quota.");
      setNotice({ kind: "ok", text: `Updated acquisition storage quota to ${data.quotaMb} MB.` });
      await loadOverview();
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Quota update failed." });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrepareFineTune = async () => {
    setBusyAction("ft-prepare");
    setNotice(null);
    try {
      const repoMap: Record<string, string> = {
        "qwen2.5-0.5b-instruct-q4_k_m": "Qwen/Qwen2.5-0.5B-Instruct",
        "qwen2.5-1.5b-instruct-q4_k_m": "Qwen/Qwen2.5-1.5B-Instruct",
        "qwen2.5-coder-1.5b-instruct-q4_k_m": "Qwen/Qwen2.5-Coder-1.5B-Instruct",
        "llama-3.2-1b-instruct-q4_k_m": "meta-llama/Llama-3.2-1B-Instruct",
        "smollm2-360m-instruct-q8_0": "HuggingFaceTB/SmolLM2-360M-Instruct",
      };
      const resp = await authFetch("/api/acquisition/finetune/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: ftRunName,
          baseModelId: ftBaseModelId,
          baseModelRepo: repoMap[ftBaseModelId] || "Qwen/Qwen2.5-0.5B-Instruct",
          method: ftMethod,
          maxExamples: 8000,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        prepReport?: { trainCount: number; valCount: number; duplicatesRemoved: number };
        error?: string;
      };
      if (!resp.ok || !data.ok) throw new Error(data.error || "SFT dataset preparation failed.");
      setNotice({
        kind: "ok",
        text: `Prepared deduplicated SFT split (${data.prepReport?.trainCount ?? 0} train, ${data.prepReport?.valCount ?? 0} val, ${data.prepReport?.duplicatesRemoved ?? 0} dupes removed). Ready for GPU/Colab export.`,
      });
      await Promise.all([loadOverview(), loadTrainingState()]);
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "SFT prep failed." });
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartFineTune = async (runId: string) => {
    setBusyAction(`ft-start:${runId}`);
    setNotice(null);
    try {
      const resp = await authFetch(`/api/acquisition/finetune/runs/${runId}/start`, { method: "POST" });
      const data = (await resp.json()) as { ok?: boolean; blocked?: boolean; message?: string; error?: string };
      setNotice({
        kind: data.ok ? "ok" : "error",
        text: data.message || data.error || "Checked local fine-tuning execution.",
      });
      await loadTrainingState();
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Start failed." });
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportModelArtifact = async (file: File) => {
    setBusyAction("import-model");
    setNotice(null);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) {
        bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      const base64Data = btoa(bin);
      const resp = await authFetch("/api/acquisition/versions/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: importVersionTag,
          baseModelId: ftBaseModelId,
          format: importFormat,
          fileName: file.name,
          base64Data,
          activate: false,
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; message?: string; error?: string };
      if (!resp.ok || !data.ok) throw new Error(data.error || "Model import failed.");
      setNotice({ kind: "ok", text: data.message || "Imported fine-tuned model version safely." });
      await Promise.all([loadOverview(), loadTrainingState()]);
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Import failed." });
    } finally {
      setBusyAction(null);
    }
  };

  const handleVersionAction = async (action: "activate" | "rollback", versionId?: string, baseModelId?: string) => {
    setBusyAction(`ver:${action}`);
    setNotice(null);
    try {
      const resp = await authFetch(`/api/acquisition/versions/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ versionId, baseModelId }),
      });
      const data = (await resp.json()) as { ok?: boolean; message?: string; error?: string };
      if (!resp.ok || !data.ok) throw new Error(data.error || "Version action failed.");
      setNotice({ kind: "ok", text: data.message || "Updated model version." });
      await loadTrainingState();
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Version update failed." });
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleAutonomous = async (enabled: boolean) => {
    setBusyAction("auto-cfg");
    try {
      const resp = await authFetch("/api/acquisition/autonomous/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      const data = (await resp.json()) as { ok?: boolean; status?: AutonomousStatusSnapshot };
      if (data.status) setAutoStatus(data.status);
      setNotice({ kind: "ok", text: `Autonomous knowledge expansion ${enabled ? "enabled" : "paused"}.` });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunAutonomousCycle = async () => {
    setBusyAction("auto-run");
    setNotice(null);
    try {
      const resp = await authFetch("/api/acquisition/autonomous/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ autoSelectSubjectGap: true }),
      });
      const data = (await resp.json()) as { ok?: boolean; message?: string; summary?: string; error?: string };
      setNotice({
        kind: data.ok ? "ok" : "error",
        text: data.summary || data.message || data.error || "Autonomous acquisition cycle finished.",
      });
      await Promise.all([loadOverview(), loadTrainingState()]);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunEvaluation = async () => {
    setBusyAction("eval");
    setNotice(null);
    try {
      const resp = await authFetch("/api/acquisition/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "offline", testLocalLlmSample: true, maxLocalLlmProbes: 3 }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        offlineSuccessRate?: number;
        retrievalAccuracy?: number;
        calculationAccuracy?: number;
        totalQuestions?: number;
        error?: string;
      };
      if (!resp.ok || !data.ok) throw new Error(data.error || "Evaluation failed.");
      setNotice({
        kind: "ok",
        text: `Evaluation complete (${data.totalQuestions ?? 0} checks): ${data.offlineSuccessRate ?? 0}% offline success, ${data.retrievalAccuracy ?? 0}% retrieval, ${data.calculationAccuracy ?? 0}% math accuracy.`,
      });
      await loadTrainingState();
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Evaluation failed." });
    } finally {
      setBusyAction(null);
    }
  };

  const storage = overview?.library.storage;
  const hw = overview?.hostHardware;
  const quotaMbVal = overview?.quotaMb ?? 2048;
  const totalBytesVal = storage?.totalManagedBytes ?? 0;
  const remainingBytesVal =
    storage?.remainingQuotaBytes ?? Math.max(0, quotaMbVal * 1024 * 1024 - totalBytesVal);
  const quotaUsedPct = Math.min(100, Math.round((totalBytesVal / (quotaMbVal * 1024 * 1024)) * 100));

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-black text-neutral-100 p-4 sm:p-6">
      <div className="mx-auto w-full max-w-6xl space-y-4">
        {/* Top Metrics Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-3.5">
            <div className="text-[11px] uppercase tracking-wider text-neutral-500">Cataloged Sources</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-white">
              {fmtNum(overview?.sources.length ?? 0)}
            </div>
            <div className="mt-0.5 text-[11px] text-neutral-500">HF · GitHub · arXiv · Wiki · CC</div>
          </div>
          <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-3.5">
            <div className="text-[11px] uppercase tracking-wider text-neutral-500">Acquired Datasets</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-white">
              {fmtNum(overview?.library.totalDatasets ?? 0)}
            </div>
            <div className="mt-0.5 font-mono text-[11px] tabular-nums text-emerald-400">
              {fmtNum(overview?.library.totalRecords ?? 0)} indexed records
            </div>
          </div>
          <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-3.5">
            <div className="text-[11px] uppercase tracking-wider text-neutral-500">Offline AI Runtime</div>
            <div className="mt-1 font-mono text-sm font-semibold text-white truncate">
              {hw?.activeLocalModelName || "No Local Weights Active"}
            </div>
            <div className="mt-1 font-mono text-[11px] tabular-nums text-sky-400">
              {hw
                ? `${hw.runtimeAvailable ? "llama.cpp ready" : "runtime missing"} · ${hw.freeRamMb} MB free RAM`
                : "Inspecting host..."}
            </div>
          </div>
          <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-3.5">
            <div className="text-[11px] uppercase tracking-wider text-neutral-500">Managed Storage (2GB Cap)</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-white">
              {fmtBytes(totalBytesVal)} <span className="text-xs text-neutral-500">/ {quotaMbVal} MB</span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-neutral-800">
              <div
                className={`h-full transition-all ${
                  quotaUsedPct > 90 ? "bg-amber-400" : "bg-emerald-400"
                }`}
                style={{ width: `${quotaUsedPct}%` }}
              />
            </div>
            <div className="mt-1 font-mono text-[11px] tabular-nums text-neutral-400">
              {fmtBytes(remainingBytesVal)} remaining ({quotaUsedPct}%)
            </div>
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800 pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "discover", label: "Discover Repositories", icon: Search },
                { id: "datasets", label: "Open Training Datasets", icon: Database },
                { id: "models", label: "Pretrained Model Library", icon: Cpu },
                { id: "training", label: "Training, Eval & Autonomy", icon: FlaskConical },
                { id: "storage", label: "Queue, Storage & Backups", icon: HardDrive },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = subTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubTab(tab.id)}
                  className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "border-sky-500/60 bg-sky-500/15 text-white"
                      : "border-neutral-800 bg-[#0d0d0f] text-neutral-400 hover:border-neutral-700 hover:text-neutral-200"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 text-sky-400" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              void loadOverview();
              void loadTrainingState();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-800 bg-[#0d0d0f] px-2.5 py-1.5 text-xs text-neutral-300 hover:border-neutral-600 hover:text-white cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>

        {notice && (
          <div
            className={`flex items-start justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
              notice.kind === "ok"
                ? "border-emerald-500/40 bg-emerald-950/25 text-emerald-200"
                : "border-rose-500/40 bg-rose-950/25 text-rose-200"
            }`}
          >
            <div className="flex items-start gap-2">
              {notice.kind === "ok" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
              )}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-neutral-400 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* TAB 1: DISCOVER REPOSITORIES */}
        {subTab === "discover" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={discoverQuery}
                  onChange={(e) => setDiscoverQuery(e.target.value)}
                  placeholder="Search open datasets, repos, papers (e.g. gsm8k, python, wikipedia, transformer)..."
                  className="flex-1 rounded-lg border border-neutral-800 bg-black px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-sky-500 focus:outline-none"
                />
                <select
                  value={providerFilter}
                  onChange={(e) => setProviderFilter(e.target.value)}
                  className="rounded-lg border border-neutral-800 bg-black px-3 py-2 text-xs text-neutral-200 focus:border-sky-500 focus:outline-none"
                >
                  {PROVIDERS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busyAction === "discover"}
                  onClick={() => void handleDiscoverResources()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-sky-500/60 bg-sky-500/15 px-3.5 py-2 text-xs font-medium text-sky-200 hover:bg-sky-500/25 disabled:opacity-50 cursor-pointer"
                >
                  {busyAction === "discover" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                  <span>Live Discover</span>
                </button>
              </div>

              {selectedSourceIds.size > 0 && (
                <div className="flex items-center justify-between rounded-lg border border-sky-500/35 bg-sky-950/20 px-3 py-2 text-xs">
                  <span className="font-mono tabular-nums text-sky-200">
                    {selectedSourceIds.size} source(s) selected for batch acquisition
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedSourceIds(new Set())}
                      className="text-neutral-400 hover:text-white cursor-pointer"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === "batch-dl"}
                      onClick={() => void handleBatchDownload()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/60 bg-sky-500/20 px-3 py-1 font-medium text-white hover:bg-sky-500/30 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download Selected</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="divide-y divide-neutral-800/80 border border-neutral-800 rounded-lg overflow-hidden bg-black">
                {filteredSources.length === 0 ? (
                  <div className="p-6 text-center text-xs text-neutral-500">
                    No cataloged resources match this filter. Click Live Discover above.
                  </div>
                ) : (
                  filteredSources.map((src) => {
                    const checked = selectedSourceIds.has(src.id);
                    const isDownloadingThis = busyAction === `dl:${src.id}`;
                    const hasDownloadFile = src.files.length > 0 && Boolean(src.files[0]?.url);
                    return (
                      <div
                        key={src.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 hover:bg-neutral-950/60"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!hasDownloadFile}
                            onChange={() => toggleSourceSelect(src.id)}
                            className="mt-1 h-4 w-4 rounded border-neutral-700 bg-black text-sky-500 cursor-pointer"
                          />
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-semibold text-white">{src.title}</span>
                              <span className="rounded border border-neutral-700 bg-neutral-900 px-1.5 py-0.5 font-mono text-[10px] text-neutral-300">
                                {src.sourceProvider}
                              </span>
                              <span className="rounded border border-neutral-800 bg-black px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                                {src.category}
                              </span>
                              <span
                                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                                  src.licenseVerified
                                    ? "border-emerald-500/40 bg-emerald-950/20 text-emerald-300"
                                    : "border-amber-500/40 bg-amber-950/20 text-amber-300"
                                }`}
                              >
                                {src.license}
                              </span>
                            </div>
                            <p className="text-[11px] text-neutral-400 line-clamp-2">{src.description || src.externalId}</p>
                            <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] tabular-nums text-neutral-500">
                              <span>Format: {src.format}</span>
                              <span>Est: {src.estimatedBytes > 0 ? fmtBytes(src.estimatedBytes) : "Streaming"}</span>
                              <span>v{src.version}</span>
                              {src.restrictions && <span className="text-neutral-400">{src.restrictions}</span>}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-neutral-800 bg-[#0d0d0f] px-2.5 py-1.5 text-[11px] text-neutral-300 hover:border-neutral-600 hover:text-white"
                          >
                            <ExternalLink className="h-3 w-3" />
                            <span>Source</span>
                          </a>
                          {hasDownloadFile ? (
                            <button
                              type="button"
                              disabled={Boolean(busyAction)}
                              onClick={() => void handleDownloadSource(src)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/50 bg-sky-500/15 px-3 py-1.5 text-[11px] font-medium text-sky-200 hover:bg-sky-500/25 disabled:opacity-50 cursor-pointer"
                            >
                              {isDownloadingThis ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Download className="h-3 w-3" />
                              )}
                              <span>Acquire</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-neutral-500 px-2">Catalog only</span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Direct Permitted URL Download Form */}
            <form
              onSubmit={(e) => void handleCustomUrlDownload(e)}
              className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Direct Permitted Dataset URL</span>
                <span className="text-[11px] text-neutral-500">Supports JSON, JSONL, CSV, TSV, TXT, MD, Parquet, GZ, ZIP</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input
                  type="url"
                  required
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="https://huggingface.co/datasets/.../file.parquet"
                  className="sm:col-span-2 rounded-lg border border-neutral-800 bg-black px-3 py-2 text-xs text-white placeholder:text-neutral-600"
                />
                <input
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="Dataset title (optional)"
                  className="rounded-lg border border-neutral-800 bg-black px-3 py-2 text-xs text-white placeholder:text-neutral-600"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customLicense}
                    onChange={(e) => setCustomLicense(e.target.value)}
                    placeholder="License (MIT, CC0)"
                    className="w-24 rounded-lg border border-neutral-800 bg-black px-2.5 py-2 text-xs text-white"
                  />
                  <select
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    className="flex-1 rounded-lg border border-neutral-800 bg-black px-2 py-2 text-xs text-white"
                  >
                    {CATEGORIES.filter((c) => c.id !== "all").map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busyAction === "custom-url"}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 bg-black px-3 py-1.5 text-xs text-neutral-200 hover:border-sky-500/60 hover:text-white cursor-pointer"
                >
                  {busyAction === "custom-url" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  <span>Fetch, Verify & Ingest</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* TAB 2: OPEN TRAINING DATASETS */}
        {subTab === "datasets" && (
          <div className="space-y-4">
            {/* Local RAG + Offline LLM Query Verification Box */}
            <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-white">Central Brain Offline RAG & Dataset Verification</h3>
                  <p className="text-[11px] text-neutral-400">
                    Queries ingested SQLite FTS5 + offline vector index and optionally runs local LLM synthesis without cloud APIs.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    ref={uploadInputRef}
                    type="file"
                    accept=".json,.jsonl,.csv,.tsv,.txt,.md,.parquet,.gz,.zip"
                    onChange={(e) => void handleLocalFileUpload(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={busyAction === "upload"}
                    onClick={() => uploadInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 bg-black px-3 py-1.5 text-xs text-neutral-200 hover:border-neutral-500 cursor-pointer"
                  >
                    <FileUp className="h-3.5 w-3.5 text-sky-400" />
                    <span>Import File</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={ragQuery}
                  onChange={(e) => setRagQuery(e.target.value)}
                  placeholder="Query acquired open-source dataset knowledge (offline FTS5 + vector RAG)..."
                  className="flex-1 rounded-lg border border-neutral-800 bg-black px-3 py-2 text-xs text-white placeholder:text-neutral-600 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={Boolean(busyAction) || !ragQuery.trim()}
                  onClick={() => void handleRagSearch(false)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-neutral-700 bg-black px-3 py-2 text-xs text-neutral-200 hover:border-sky-500/60 disabled:opacity-50 cursor-pointer"
                >
                  {busyAction === "rag-search" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
                  <span>Search Index</span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyAction) || !ragQuery.trim()}
                  onClick={() => void handleRagSearch(true)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-sky-500/60 bg-sky-500/15 px-3 py-2 text-xs font-medium text-sky-200 hover:bg-sky-500/25 disabled:opacity-50 cursor-pointer"
                >
                  {busyAction === "rag-llm" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  <span>Ask Local Brain (No Cloud)</span>
                </button>
              </div>

              {ragResult && (
                <div className="rounded-lg border border-neutral-800 bg-black p-3 space-y-2 text-xs">
                  {ragResult.synthesis && (
                    <div className="border-b border-neutral-800 pb-2 space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-neutral-400">
                        <span>
                          Offline Local Synthesis ({ragResult.synthesis.activeModel || ragResult.synthesis.activeProvider})
                        </span>
                        <span className="font-mono text-[10px] text-emerald-400">
                          {ragResult.synthesis.runtime || "Offline"}
                        </span>
                      </div>
                      <p className="text-neutral-200 whitespace-pre-wrap leading-relaxed">
                        {ragResult.synthesis.reply || ragResult.synthesis.error}
                      </p>
                    </div>
                  )}
                  <div className="text-[11px] font-medium text-neutral-400">
                    Dataset RAG Matches ({ragResult.datasetHits.length}) · Saved Knowledge Matches ({ragResult.savedKnowledgeHits.length})
                  </div>
                  {ragResult.datasetHits.length === 0 ? (
                    <div className="text-[11px] text-neutral-500">No dataset records matched this query yet.</div>
                  ) : (
                    <div className="space-y-1.5">
                      {ragResult.datasetHits.map((hit) => (
                        <div key={hit.record.id} className="rounded border border-neutral-800/80 bg-[#0d0d0f] p-2">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-medium text-sky-300">{hit.datasetTitle}</span>
                            <span className="font-mono tabular-nums text-[10px] text-neutral-400">
                              score {hit.score} · {hit.datasetLicense}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-neutral-300 line-clamp-3">
                            {hit.record.contentText}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Category Filter & Trash Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {CATEGORIES.map((c) => {
                  const count =
                    c.id === "all"
                      ? overview?.library.totalDatasets ?? 0
                      : overview?.library.categories?.[c.id]?.datasets ?? 0;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCategoryFilter(c.id)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer ${
                        categoryFilter === c.id
                          ? "border-sky-500/60 bg-sky-500/15 text-white"
                          : "border-neutral-800 bg-[#0d0d0f] text-neutral-400 hover:text-neutral-200"
                      }`}
                    >
                      {c.label} <span className="font-mono tabular-nums text-neutral-500">({count})</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setShowTrash((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer ${
                  showTrash
                    ? "border-amber-500/50 bg-amber-950/25 text-amber-200"
                    : "border-neutral-800 bg-[#0d0d0f] text-neutral-400 hover:text-white"
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Trash ({overview?.library.deletedDatasets.length ?? 0})</span>
              </button>
            </div>

            {/* Dataset Cards */}
            <div className="space-y-2.5">
              {filteredDatasets.length === 0 ? (
                <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-8 text-center text-xs text-neutral-500">
                  {showTrash
                    ? "Trash is empty."
                    : "No datasets acquired in this category yet. Use Discover Repositories or Import File."}
                </div>
              ) : (
                filteredDatasets.map((ds) => {
                  const pct =
                    ds.totalBytes > 0 ? Math.min(100, Math.round((ds.downloadedBytes / ds.totalBytes) * 100)) : ds.status === "ready" ? 100 : 0;
                  return (
                    <div
                      key={ds.id}
                      className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-white">{ds.title}</span>
                            <span
                              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                                ds.status === "ready"
                                  ? "border-emerald-500/40 bg-emerald-950/25 text-emerald-300"
                                  : ds.status === "error"
                                  ? "border-rose-500/40 bg-rose-950/25 text-rose-300"
                                  : "border-amber-500/40 bg-amber-950/25 text-amber-300"
                              }`}
                            >
                              {ds.status}
                            </span>
                            <span className="rounded border border-neutral-800 bg-black px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                              {ds.category}
                            </span>
                            <span className="rounded border border-neutral-800 bg-black px-1.5 py-0.5 font-mono text-[10px] text-neutral-300">
                              {ds.format.toUpperCase()}
                            </span>
                            {ds.duplicateOf && (
                              <span className="rounded border border-amber-500/40 bg-amber-950/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                                Duplicate of {ds.duplicateOf}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums text-neutral-400">
                            <span>Size: {fmtBytes(ds.rawBytes || ds.downloadedBytes)}</span>
                            <span>Records: {fmtNum(ds.extractedRecords)}</span>
                            <span>Skipped Dups: {fmtNum(ds.duplicatesSkipped)}</span>
                            <span>License: {ds.license}</span>
                            {ds.checksumSha256 && (
                              <span title={ds.checksumSha256}>
                                SHA-256: {ds.checksumSha256.slice(0, 12)}... {ds.checksumVerified ? "✓" : ""}
                              </span>
                            )}
                          </div>
                          {ds.errorMessage && (
                            <p className="text-[11px] text-rose-300">{ds.errorMessage}</p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {!showTrash ? (
                            <>
                              {(ds.status === "downloading" || ds.status === "queued") && (
                                <button
                                  type="button"
                                  onClick={() => void handleDatasetAction(ds.id, "pause")}
                                  className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 bg-black px-2.5 py-1 text-[11px] text-neutral-200 hover:border-amber-500/60 cursor-pointer"
                                >
                                  <Pause className="h-3 w-3" />
                                  <span>Pause</span>
                                </button>
                              )}
                              {(ds.status === "paused" || ds.status === "error") && (
                                <button
                                  type="button"
                                  onClick={() => void handleDatasetAction(ds.id, "resume")}
                                  className="inline-flex items-center gap-1 rounded-lg border border-sky-500/50 bg-sky-500/15 px-2.5 py-1 text-[11px] text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                                >
                                  <Play className="h-3 w-3" />
                                  <span>{ds.status === "paused" ? "Resume" : "Retry"}</span>
                                </button>
                              )}
                              {ds.status === "ready" && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleInspectRecords(ds)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 bg-black px-2.5 py-1 text-[11px] text-neutral-200 hover:border-neutral-500 cursor-pointer"
                                  >
                                    <Layers className="h-3 w-3" />
                                    <span>Records</span>
                                  </button>
                                  <a
                                    href={`/api/acquisition/datasets/${encodeURIComponent(ds.id)}/export.jsonl`}
                                    className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 bg-black px-2.5 py-1 text-[11px] text-emerald-300 hover:border-emerald-500/50"
                                  >
                                    <FileCode2 className="h-3 w-3" />
                                    <span>SFT JSONL</span>
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => void handleDatasetAction(ds.id, "check-update")}
                                    className="inline-flex items-center gap-1 rounded-lg border border-neutral-800 bg-black px-2 py-1 text-[11px] text-neutral-400 hover:text-white cursor-pointer"
                                  >
                                    <RefreshCw className="h-3 w-3" />
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleDatasetAction(ds.id, "delete")}
                                className="inline-flex items-center gap-1 rounded-lg border border-neutral-800 bg-black px-2 py-1 text-[11px] text-neutral-400 hover:border-rose-500/50 hover:text-rose-300 cursor-pointer"
                                title="Move to trash"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleDatasetAction(ds.id, "restore")}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/50 bg-emerald-950/25 px-2.5 py-1 text-[11px] text-emerald-200 cursor-pointer"
                              >
                                <ArchiveRestore className="h-3 w-3" />
                                <span>Restore</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDatasetAction(ds.id, "purge")}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/50 bg-rose-950/25 px-2.5 py-1 text-[11px] text-rose-200 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Purge</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {(ds.status === "downloading" || ds.status === "verifying" || ds.status === "ingesting") && (
                        <div className="h-1.5 w-full rounded-full bg-neutral-900 overflow-hidden">
                          <div
                            className="h-full bg-sky-500 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 3: PRETRAINED MODEL LIBRARY */}
        {subTab === "models" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-white">Open-Source Pretrained Model Catalog</h3>
                  <p className="text-[11px] text-neutral-400">
                    Strict format separation: Server GGUF weights run on llama.cpp; MLC-WebGPU models run client-side in WebLLM; Safetensors are catalog-only without Python runtime.
                  </p>
                </div>
                {onOpenModelsTab && (
                  <button
                    type="button"
                    onClick={onOpenModelsTab}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 bg-black px-3 py-1.5 text-xs text-neutral-200 hover:border-sky-500/50 cursor-pointer shrink-0"
                  >
                    <Cpu className="h-3.5 w-3.5 text-sky-400" />
                    <span>Open Model Router</span>
                  </button>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={modelSearchQuery}
                  onChange={(e) => setModelSearchQuery(e.target.value)}
                  placeholder="Discover Hugging Face models (e.g. qwen, smollm, gemma, llama)..."
                  className="flex-1 rounded-lg border border-neutral-800 bg-black px-3 py-2 text-xs text-white placeholder:text-neutral-600 focus:border-sky-500 focus:outline-none"
                />
                <select
                  value={modelFormatFilter}
                  onChange={(e) => setModelFormatFilter(e.target.value as typeof modelFormatFilter)}
                  className="rounded-lg border border-neutral-800 bg-black px-3 py-2 text-xs text-neutral-200"
                >
                  <option value="all">All Formats</option>
                  <option value="GGUF">GGUF (llama.cpp)</option>
                  <option value="MLC-WebGPU">MLC-WebGPU (Browser)</option>
                  <option value="Safetensors">Safetensors</option>
                </select>
                <button
                  type="button"
                  disabled={busyAction === "discover-models"}
                  onClick={() => void handleDiscoverModels()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-sky-500/60 bg-sky-500/15 px-3.5 py-2 text-xs font-medium text-sky-200 hover:bg-sky-500/25 disabled:opacity-50 cursor-pointer"
                >
                  {busyAction === "discover-models" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                  <span>Discover HF Models</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredModels.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-white">{m.name}</div>
                        <div className="font-mono text-[11px] text-neutral-400">
                          {m.architecture} · {m.parameterCount} · {m.quantization}
                        </div>
                      </div>
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] shrink-0 ${
                          m.format === "GGUF"
                            ? "border-sky-500/45 bg-sky-950/30 text-sky-300"
                            : m.format === "MLC-WebGPU"
                            ? "border-violet-500/45 bg-violet-950/30 text-violet-300"
                            : "border-neutral-700 bg-black text-neutral-300"
                        }`}
                      >
                        {m.format} -&gt; {m.supportedRuntime}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-lg border border-neutral-800 bg-black p-2.5 font-mono text-[11px] tabular-nums">
                      <div>
                        <span className="text-neutral-500">Size: </span>
                        <span className="text-neutral-200">{m.downloadBytes > 0 ? fmtBytes(m.downloadBytes) : "Unknown"}</span>
                      </div>
                      <div>
                        <span className="text-neutral-500">Min RAM: </span>
                        <span className="text-neutral-200">{m.minRamMb} MB</span>
                      </div>
                      <div>
                        <span className="text-neutral-500">License: </span>
                        <span className="text-emerald-300">{m.license}</span>
                      </div>
                      <div>
                        <span className="text-neutral-500">Status: </span>
                        <span className="text-neutral-200">{m.status}</span>
                      </div>
                    </div>

                    <div className="flex items-start gap-1.5 text-[11px]">
                      {m.isCompatibleHost ? (
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <ShieldAlert className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
                      )}
                      <span className={m.isCompatibleHost ? "text-emerald-300" : "text-amber-300"}>
                        {m.compatibilityReason}
                      </span>
                    </div>

                    <div className="text-[11px] text-neutral-500">
                      Capabilities: {m.capabilities.join(", ")} · Languages: {m.languages.join(", ")}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-neutral-800">
                    <span className="text-[10px] text-neutral-500 truncate">{m.usageRestrictions}</span>
                    {m.format === "GGUF" && m.sha256 ? (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => setPendingApprovalModel(m)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/50 bg-sky-500/15 px-3 py-1.5 text-[11px] font-medium text-sky-200 hover:bg-sky-500/25 shrink-0 cursor-pointer"
                      >
                        <Download className="h-3 w-3" />
                        <span>{m.status === "installed" ? "Verify / Reload" : "Download GGUF"}</span>
                      </button>
                    ) : m.format === "MLC-WebGPU" && onOpenModelsTab ? (
                      <button
                        type="button"
                        onClick={onOpenModelsTab}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 bg-black px-3 py-1.5 text-[11px] text-neutral-200 hover:border-neutral-500 shrink-0 cursor-pointer"
                      >
                        <span>Load in WebLLM</span>
                      </button>
                    ) : (
                      <a
                        href={`https://huggingface.co/${m.repoId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-[11px] text-neutral-400 hover:text-white shrink-0"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>Model Card</span>
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: TRAINING, EVALUATION & AUTONOMOUS EXPANSION */}
        {subTab === "training" && (
          <div className="space-y-4">
            {/* Honesty Banner & Hardware Compatibility */}
            <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FlaskConical className="h-4 w-4 text-sky-400" />
                  <h3 className="text-xs font-semibold text-white">
                    SFT Dataset Preparation, Colab/GPU Export & Real Fine-Tuning Compatibility
                  </h3>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] ${
                    ftHardware?.readyForLocalTraining
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                      : "border-amber-500/40 bg-amber-500/15 text-amber-300"
                  }`}
                >
                  {ftHardware?.readyForLocalTraining ? "Local GPU Training Ready" : "CPU-Only Host · External GPU Recommended"}
                </span>
              </div>
              <p className="text-[11px] text-neutral-400">
                AETHER separates <strong className="text-neutral-200">RAG indexing</strong>,{" "}
                <strong className="text-neutral-200">SFT JSONL preparation</strong> (train.jsonl / val.jsonl), and{" "}
                <strong className="text-neutral-200">neural model-weight training</strong>. SFT files prepare and deduplicate real QA examples locally without claiming weights changed unless a real LoRA/QLoRA run completes.
              </p>
              {ftHardware && !ftHardware.readyForLocalTraining && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-[11px] text-amber-200 space-y-1">
                  <div className="font-semibold">Local Training Hardware/Package Check:</div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {ftHardware.blockingReasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-4 gap-2 pt-1">
                <input
                  type="text"
                  value={ftRunName}
                  onChange={(e) => setFtRunName(e.target.value)}
                  placeholder="SFT run name..."
                  className="rounded-lg border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white"
                />
                <select
                  value={ftBaseModelId}
                  onChange={(e) => setFtBaseModelId(e.target.value)}
                  className="rounded-lg border border-neutral-800 bg-black px-3 py-1.5 text-xs text-neutral-200"
                >
                  <option value="qwen2.5-0.5b-instruct-q4_k_m">Qwen 2.5 0.5B Instruct</option>
                  <option value="qwen2.5-1.5b-instruct-q4_k_m">Qwen 2.5 1.5B Instruct</option>
                  <option value="qwen2.5-coder-1.5b-instruct-q4_k_m">Qwen 2.5 Coder 1.5B</option>
                  <option value="llama-3.2-1b-instruct-q4_k_m">Llama 3.2 1B Instruct</option>
                  <option value="smollm2-360m-instruct-q8_0">SmolLM2 360M Instruct</option>
                </select>
                <select
                  value={ftMethod}
                  onChange={(e) => setFtMethod(e.target.value === "LoRA" ? "LoRA" : "QLoRA")}
                  className="rounded-lg border border-neutral-800 bg-black px-3 py-1.5 text-xs text-neutral-200"
                >
                  <option value="QLoRA">QLoRA (4-bit NF4 LoRA)</option>
                  <option value="LoRA">LoRA (FP16/BF16)</option>
                </select>
                <button
                  type="button"
                  disabled={busyAction === "ft-prepare"}
                  onClick={() => void handlePrepareFineTune()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-sky-500/50 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                >
                  {busyAction === "ft-prepare" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  <span>Prepare SFT Split (train/val.jsonl)</span>
                </button>
              </div>
            </div>

            {/* Prepared SFT Runs + Colab Export & Model Import/Versions */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-white">Prepared SFT Training Runs</h4>
                  <span className="font-mono text-[11px] text-neutral-500">{ftRuns.length} run(s)</span>
                </div>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {ftRuns.length === 0 ? (
                    <div className="rounded-lg border border-neutral-800 bg-black p-3 text-xs text-neutral-500">
                      No SFT training runs prepared yet. Click Prepare SFT Split above after downloading datasets.
                    </div>
                  ) : (
                    ftRuns.map((run) => (
                      <div key={run.id} className="rounded-lg border border-neutral-800 bg-black p-3 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-white truncate">{run.name}</span>
                          <span className="rounded border border-neutral-700 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                            {run.status}
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-neutral-400">
                          {run.method} · {run.baseModelId} · train={fmtNum(run.trainCount)} · val={fmtNum(run.valCount)}
                        </div>
                        {run.errorMessage && (
                          <div className="text-[11px] text-amber-300">{run.errorMessage}</div>
                        )}
                        <div className="flex flex-wrap gap-2 pt-1">
                          <a
                            href={`/api/acquisition/finetune/runs/${run.id}/export.zip`}
                            className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] text-emerald-200 hover:bg-emerald-500/25"
                          >
                            <FolderArchive className="h-3 w-3" />
                            <span>Export Colab / GPU Bundle (.zip)</span>
                          </a>
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => void handleStartFineTune(run.id)}
                            className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                          >
                            <Play className="h-3 w-3" />
                            <span>Run Local Check</span>
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-white">Model Versions, Import & Safe Rollback</h4>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleVersionAction("rollback", undefined, ftBaseModelId)}
                    className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-[10px] text-amber-200 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Rollback Baseline</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-800 bg-black p-2.5">
                  <input
                    type="text"
                    value={importVersionTag}
                    onChange={(e) => setImportVersionTag(e.target.value)}
                    placeholder="Version tag (e.g. v1.1-colab)"
                    className="w-36 rounded border border-neutral-800 bg-[#0d0d0f] px-2 py-1 text-[11px] text-white"
                  />
                  <select
                    value={importFormat}
                    onChange={(e) => setImportFormat(e.target.value === "LoRA-Adapter" ? "LoRA-Adapter" : "GGUF")}
                    className="rounded border border-neutral-800 bg-[#0d0d0f] px-2 py-1 text-[11px] text-neutral-200"
                  >
                    <option value="GGUF">GGUF Weights</option>
                    <option value="LoRA-Adapter">LoRA Adapter (.zip/.safetensors)</option>
                  </select>
                  <input
                    ref={importModelInputRef}
                    type="file"
                    accept=".gguf,.zip,.safetensors,.bin,.json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleImportModelArtifact(f);
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    disabled={busyAction === "import-model"}
                    onClick={() => importModelInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] text-sky-200 cursor-pointer"
                  >
                    <Upload className="h-3 w-3" />
                    <span>Import Trained Model</span>
                  </button>
                </div>

                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {modelVersions.length === 0 ? (
                    <div className="text-[11px] text-neutral-500">No model version checkpoints registered yet.</div>
                  ) : (
                    modelVersions.map((v) => (
                      <div key={v.id} className="flex items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-black px-3 py-2 text-[11px]">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-white">{v.versionTag}</span>
                            <span className="text-neutral-500">{v.format}</span>
                            {v.active && (
                              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                                ACTIVE
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-neutral-500 truncate">{v.notes}</div>
                        </div>
                        {!v.active && (
                          <button
                            type="button"
                            onClick={() => void handleVersionAction("activate", v.id, v.baseModelId)}
                            className="rounded border border-sky-500/40 bg-sky-500/15 px-2 py-1 text-[10px] text-sky-200 shrink-0 cursor-pointer"
                          >
                            Activate
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Autonomous Expansion + Evaluation Benchmark + Domain Coverage */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Activity className="h-4 w-4 text-sky-400" />
                    <h4 className="text-xs font-semibold text-white">Autonomous Knowledge Expansion</h4>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleToggleAutonomous(!autoStatus?.config.enabled)}
                      className={`rounded border px-2.5 py-1 text-[11px] cursor-pointer ${
                        autoStatus?.config.enabled
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                          : "border-neutral-700 bg-black text-neutral-300"
                      }`}
                    >
                      {autoStatus?.config.enabled ? "Auto: ON" : "Auto: OFF"}
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleRunAutonomousCycle()}
                      className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] text-sky-200 cursor-pointer"
                    >
                      <Play className="h-3 w-3" />
                      <span>Acquire Next Gap</span>
                    </button>
                  </div>
                </div>
                <div className="text-[11px] text-neutral-400">
                  {autoStatus?.lastSummary || "Safely respects 2048 MB quota, license checks, and duplicate hashes."}
                </div>
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  <div className="text-[10px] uppercase tracking-wider text-neutral-500">
                    Open Knowledge Gaps ({gaps.length})
                  </div>
                  {gaps.slice(0, 6).map((g) => (
                    <div key={g.id} className="flex items-center justify-between rounded border border-neutral-800 bg-black px-2.5 py-1.5 text-[11px]">
                      <span className="text-neutral-200 truncate">{g.queryText}</span>
                      <span className="font-mono text-[10px] text-neutral-500 shrink-0 ml-2">{g.status}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Gauge className="h-4 w-4 text-emerald-400" />
                    <h4 className="text-xs font-semibold text-white">Offline Intelligence Benchmark</h4>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction === "eval"}
                    onClick={() => void handleRunEvaluation()}
                    className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] text-emerald-200 cursor-pointer"
                  >
                    {busyAction === "eval" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                    <span>Run Benchmark</span>
                  </button>
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {evalRuns.length === 0 ? (
                    <div className="text-[11px] text-neutral-500">No evaluations executed yet. Click Run Benchmark.</div>
                  ) : (
                    evalRuns.slice(0, 5).map((er) => (
                      <div key={er.id} className="flex items-center justify-between rounded border border-neutral-800 bg-black px-3 py-2 font-mono text-[11px]">
                        <span className="text-neutral-300">
                          {er.mode} · {er.totalQuestions} Qs · retrieval {er.retrievalAccuracy}%
                        </span>
                        <span className="text-emerald-300">
                          {er.offlineSuccessRate}% offline · {er.calculationAccuracy}% math
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Subject & Domain Coverage */}
            <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-sky-400" />
                  <h4 className="text-xs font-semibold text-white">Domain & Subject Knowledge Coverage ({subjects.length} domains)</h4>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {subjects.map((sub) => (
                  <div key={sub.id} className="rounded-lg border border-neutral-800 bg-black p-2.5 space-y-1">
                    <div className="text-[11px] font-medium text-white truncate">{sub.name}</div>
                    <div className="flex items-center justify-between font-mono text-[10px] text-neutral-400">
                      <span>{fmtNum(sub.recordCount)} rec</span>
                      <span className={sub.coveragePercent > 0 ? "text-emerald-400" : "text-neutral-500"}>
                        {sub.coveragePercent}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: QUEUE, STORAGE & BACKUPS */}
        {subTab === "storage" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-white">Separated Managed Storage Breakdown</h3>
                  <span className="font-mono text-[11px] text-neutral-400">
                    {fmtBytes(totalBytesVal)} / {quotaMbVal} MB ({fmtBytes(remainingBytesVal)} free)
                  </span>
                </div>
                <div className="space-y-2 font-mono text-xs tabular-nums">
                  {[
                    { label: "Raw & Extracted Datasets (.aether-data/datasets/raw)", bytes: storage?.categories?.datasetsRawBytes ?? 0 },
                    { label: "Prepared SFT JSONL (No weight changes)", bytes: storage?.categories?.datasetsFinetuneBytes ?? 0 },
                    { label: "SFT Training Runs & Bundles", bytes: storage?.categories?.finetuneRunsBytes ?? 0 },
                    { label: "Knowledge Files", bytes: storage?.categories?.knowledgeFilesBytes ?? 0 },
                    { label: "SQLite Brain DB + WAL Index", bytes: storage?.categories?.conversationsAndDbBytes ?? 0 },
                    { label: "Local Model Weights (GGUF / Versions)", bytes: storage?.categories?.modelWeightsBytes ?? 0 },
                    { label: "Local Runtime Binaries (.aether-runtime)", bytes: storage?.categories?.runtimeBytes ?? 0 },
                    { label: "Soft-Deleted Trash", bytes: storage?.categories?.datasetsTrashBytes ?? 0 },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center justify-between rounded border border-neutral-800 bg-black px-3 py-2">
                      <span className="text-neutral-300 text-[11px]">{item.label}</span>
                      <span className="text-white">{fmtBytes(item.bytes)}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-4">
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-white">Dataset Storage Quota & Backups</h3>
                  <p className="text-[11px] text-neutral-400">
                    Prevents large dataset downloads from exhausting local disk or interfering with active LLM weights.
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={256}
                      max={262144}
                      value={quotaInputMb}
                      onChange={(e) => setQuotaInputMb(e.target.value)}
                      className="w-32 rounded-lg border border-neutral-800 bg-black px-3 py-2 font-mono text-xs text-white"
                    />
                    <span className="text-xs text-neutral-400">MB Quota</span>
                    <button
                      type="button"
                      disabled={busyAction === "quota"}
                      onClick={() => void handleSaveQuota()}
                      className="rounded-lg border border-sky-500/50 bg-sky-500/15 px-3 py-2 text-xs text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                    >
                      Save Limit
                    </button>
                  </div>
                </div>

                <div className="border-t border-neutral-800 pt-3 space-y-2">
                  <div className="text-xs font-medium text-neutral-200">Catalog Backup & Restore</div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href="/api/acquisition/backup.json"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 bg-black px-3 py-1.5 text-xs text-neutral-200 hover:border-sky-500/60"
                    >
                      <FolderArchive className="h-3.5 w-3.5 text-sky-400" />
                      <span>Export Datasets Catalog Backup (.json)</span>
                    </a>
                    {onSendPromptToChat && (
                      <button
                        type="button"
                        onClick={() =>
                          onSendPromptToChat(
                            "Search our acquired open-source datasets and summarize what domains we have ingested."
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 bg-black px-3 py-1.5 text-xs text-neutral-200 hover:border-neutral-500 cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                        <span>Verify with AETHER Chat</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Background Acquisition Queue Jobs */}
            <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-white">Acquisition Queue & Restart Recovery Log</h3>
                <span className="font-mono text-[11px] text-neutral-500">
                  {overview?.library.jobs.length ?? 0} job(s)
                </span>
              </div>
              <div className="divide-y divide-neutral-800/80 border border-neutral-800 rounded-lg bg-black">
                {(overview?.library.jobs ?? []).length === 0 ? (
                  <div className="p-4 text-center text-xs text-neutral-500">No download jobs recorded yet.</div>
                ) : (
                  (overview?.library.jobs ?? []).map((job) => (
                    <div key={job.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 text-xs">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-white truncate">{job.title}</span>
                          <span className="rounded border border-neutral-800 bg-[#0d0d0f] px-1.5 py-0.5 font-mono text-[10px] text-neutral-300">
                            {job.status}
                          </span>
                        </div>
                        {job.errorMessage && <div className="text-[11px] text-rose-300">{job.errorMessage}</div>}
                      </div>
                      <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums text-neutral-400 shrink-0">
                        <span>{job.progressPercent}%</span>
                        <span>{fmtBytes(job.downloadedBytes)}</span>
                        <span>{fmtNum(job.recordsProcessed)} rec</span>
                        {(job.status === "paused" || job.status === "failed") && (
                          <button
                            type="button"
                            onClick={() => void handleDatasetAction(job.targetId, "retry")}
                            className="inline-flex items-center gap-1 rounded border border-sky-500/50 bg-sky-500/15 px-2 py-0.5 text-[10px] text-sky-200 cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Resume</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Dataset Records Inspector Modal */}
      {inspectingDataset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-2xl border border-neutral-700 bg-[#0d0d0f] overflow-hidden">
            <div className="flex items-center justify-between border-b border-neutral-800 px-4 py-3">
              <div>
                <h4 className="text-sm font-semibold text-white">{inspectingDataset.dataset.title}</h4>
                <div className="font-mono text-[11px] text-neutral-400">
                  {fmtNum(inspectingDataset.dataset.extractedRecords)} records · {inspectingDataset.dataset.license}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectingDataset(null)}
                className="rounded-lg border border-neutral-800 p-1.5 text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {inspectingDataset.records.map((r) => (
                <div key={r.id} className="rounded-lg border border-neutral-800 bg-black p-3 space-y-1 text-xs">
                  <div className="flex items-center justify-between font-mono text-[10px] text-neutral-500">
                    <span>#{r.recordIndex} · {r.title}</span>
                    <span>q={r.qualityScore} · {r.language}</span>
                  </div>
                  {r.instruction && (
                    <div className="text-sky-300">
                      <span className="text-neutral-500">Instruction: </span>
                      {r.instruction}
                    </div>
                  )}
                  <div className="text-neutral-200 whitespace-pre-wrap">{r.contentText.slice(0, 800)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Explicit User Approval Dialog for Downloading Pretrained Model Weights */}
      {pendingApprovalModel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-2xl border border-neutral-700 bg-[#0d0d0f] p-5 space-y-4">
            <div className="flex items-start gap-3">
              <Cpu className="h-5 w-5 text-sky-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h4 className="text-sm font-semibold text-white">Approve Model Weight Download</h4>
                <p className="text-xs text-neutral-400">
                  Review hardware requirements, format compatibility, and license before downloading weights onto local disk.
                </p>
              </div>
            </div>
            <div className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1.5 font-mono text-xs tabular-nums">
              <div className="text-white font-semibold">{pendingApprovalModel.name}</div>
              <div className="text-neutral-400">Format & Runtime: {pendingApprovalModel.format} -&gt; {pendingApprovalModel.supportedRuntime}</div>
              <div className="text-neutral-400">Download Size: {fmtBytes(pendingApprovalModel.downloadBytes)}</div>
              <div className="text-neutral-400">Required RAM: {pendingApprovalModel.minRamMb} MB (Free: {hw?.freeRamMb ?? "--"} MB)</div>
              <div className="text-emerald-300">License: {pendingApprovalModel.license}</div>
              <div className="text-neutral-500 text-[10px] break-all">SHA-256: {pendingApprovalModel.sha256}</div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingApprovalModel(null)}
                className="rounded-lg border border-neutral-700 bg-black px-3 py-1.5 text-xs text-neutral-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDownloadModel()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/60 bg-sky-500/20 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-sky-500/30 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Approve & Download</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
