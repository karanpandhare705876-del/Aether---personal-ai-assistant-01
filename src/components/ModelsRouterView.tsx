import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  KeyRound,
  Loader2,
  Lock,
  Power,
  RefreshCw,
  Sparkles,
  Trash2,
  Zap,
  HardDrive,
  Wifi,
  WifiOff,
  Download,
  Square,
  Play,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import {
  AiChatProviderId,
  DatabaseStatusSnapshot,
  IntegrationItem,
  IntegrationProviderId,
  LocalLlmDiagnosticsReport,
  LocalModelLifecycleState,
  ModelRouterPreference,
  ProviderConnectionDiagnostic,
  ProviderConnectionState,
  RouterOperatingMode,
  RoutedModelCandidate,
  WebGpuHardwareReport,
  WebLlmCatalogModel,
  WebLlmRuntimeStatus,
} from "../types/aether";
import { authFetch } from "../utils/apiClient";
import {
  cancelOrUnloadWebLlm,
  deleteWebLlmCachedModel,
  getWebLlmStatus,
  inspectWebGpuHardware,
  isWebLlmAutoRestoreEnabled,
  listWebLlmCatalog,
  loadWebLlmModel,
  setWebLlmAutoRestoreEnabled,
  subscribeWebLlmStatus,
} from "../utils/webLlmEngine";

function formatBytesHuman(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GiB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
  }
  return `${Math.round(bytes / 1024)} KiB`;
}

function lifecycleBadgeClass(state: LocalModelLifecycleState): string {
  switch (state) {
    case "INFERENCE_VERIFIED":
    case "INFERENCE_TEST_PASSED":
      return "border-emerald-500/45 bg-emerald-500/15 text-emerald-300";
    case "READY":
      return "border-sky-500/45 bg-sky-500/15 text-sky-300";
    case "INSTALLED":
      return "border-neutral-600 bg-neutral-900 text-neutral-200";
    case "DOWNLOADING":
    case "INITIALIZING":
    case "CONNECTION_LOST":
      return "border-amber-500/45 bg-amber-950/30 text-amber-300";
    case "ERROR":
    case "UNAVAILABLE":
    case "CORRUPTED":
    case "INCOMPATIBLE":
    case "RECOVERY_REQUIRED":
      return "border-rose-500/40 bg-rose-950/25 text-rose-300";
    default:
      return "border-neutral-800 bg-black text-neutral-400";
  }
}

function providerStateBadgeClass(state: ProviderConnectionState): string {
  switch (state) {
    case "INFERENCE_VERIFIED":
      return "border-emerald-500/45 bg-emerald-500/15 text-emerald-300";
    case "CONNECTED":
      return "border-sky-500/40 bg-sky-500/10 text-sky-300";
    case "CONNECTING":
    case "CONNECTION_LOST":
    case "CONFIGURATION_REQUIRED":
      return "border-amber-500/40 bg-amber-500/10 text-amber-300";
    case "AUTHENTICATION_FAILED":
    case "RECOVERY_REQUIRED":
    case "RUNTIME_UNAVAILABLE":
    case "MODEL_MISSING":
      return "border-rose-500/40 bg-rose-950/25 text-rose-300";
    default:
      return "border-neutral-800 bg-black text-neutral-500";
  }
}

interface ModelsRouterViewProps {
  routerPref: ModelRouterPreference;
  onUpdateRouterPref: (next: ModelRouterPreference) => void;
  onStatusChanged?: () => void;
}

const AI_PROVIDER_IDS: AiChatProviderId[] = [
  "gemini",
  "openai",
  "anthropic",
  "openrouter",
  "groq",
  "mistral",
  "deepseek",
  "ollama",
  "llama_cpp",
  "opensource_llm",
];

const DEFAULT_ENDPOINTS: Partial<Record<AiChatProviderId, string>> = {
  openai: "https://api.openai.com/v1",
  openrouter: "https://openrouter.ai/api/v1",
  groq: "https://api.groq.com/openai/v1",
  mistral: "https://api.mistral.ai/v1",
  deepseek: "https://api.deepseek.com/v1",
  ollama: "http://127.0.0.1:11434",
  llama_cpp: "http://127.0.0.1:8080",
};

export const ModelsRouterView: React.FC<ModelsRouterViewProps> = ({
  routerPref,
  onUpdateRouterPref,
  onStatusChanged,
}) => {
  const [integrations, setIntegrations] = useState<IntegrationItem[]>([]);
  const [candidates, setCandidates] = useState<RoutedModelCandidate[]>([]);
  const [providerDiagnostics, setProviderDiagnostics] = useState<ProviderConnectionDiagnostic[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<IntegrationProviderId | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [endpointUrl, setEndpointUrl] = useState("");
  const [modelName, setModelName] = useState("");
  const [busyId, setBusyId] = useState<IntegrationProviderId | null>(null);
  const [testingId, setTestingId] = useState<IntegrationProviderId | null>(null);
  const [fetchingModelsId, setFetchingModelsId] = useState<IntegrationProviderId | null>(null);
  const [liveModelsMap, setLiveModelsMap] = useState<Record<string, string[]>>({});
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [comparePrompt, setComparePrompt] = useState("");
  const [compareRunning, setCompareRunning] = useState(false);
  const [compareResults, setCompareResults] = useState<
    Array<{
      provider: AiChatProviderId;
      providerName: string;
      model: string;
      ok: boolean;
      latencyMs: number;
      output?: string;
      error?: string;
    }>
  >([]);

  const [hardwareReport, setHardwareReport] = useState<WebGpuHardwareReport | null>(null);
  const [webLlmCatalog, setWebLlmCatalog] = useState<WebLlmCatalogModel[]>([]);
  const [webLlmStatus, setWebLlmStatus] = useState<WebLlmRuntimeStatus>(() => getWebLlmStatus());
  const [webLlmBusyId, setWebLlmBusyId] = useState<string | null>(null);
  const [webLlmAutoRestore, setWebLlmAutoRestore] = useState<boolean>(() =>
    isWebLlmAutoRestoreEnabled()
  );

  const [localDiag, setLocalDiag] = useState<LocalLlmDiagnosticsReport | null>(null);
  const [localBusyId, setLocalBusyId] = useState<string | null>(null);
  const [runtimeInstalling, setRuntimeInstalling] = useState(false);
  const [confirmDownloadId, setConfirmDownloadId] = useState<string | null>(null);
  const [localTestPrompt, setLocalTestPrompt] = useState("Explain quantum computing in 2 sentences.");
  const [localTestRunning, setLocalTestRunning] = useState(false);
  const [localTestResult, setLocalTestResult] = useState<{
    ok: boolean;
    output?: string;
    latencyMs?: number | null;
    tokensPerSec?: number | null;
    error?: string;
  } | null>(null);
  const [dbStatus, setDbStatus] = useState<DatabaseStatusSnapshot | null>(null);
  const [dbBackups, setDbBackups] = useState<
    Array<{ fileName: string; sizeBytes: number; createdAt: number }>
  >([]);
  const [dbBusy, setDbBusy] = useState(false);

  const loadLocalCatalog = useCallback(async () => {
    try {
      const resp = await authFetch("/api/local-models/catalog");
      if (resp.ok) {
        const data = (await resp.json()) as {
          ok?: boolean;
          diagnostics?: LocalLlmDiagnosticsReport;
        };
        if (data.ok && data.diagnostics) {
          setLocalDiag(data.diagnostics);
        }
      }
    } catch {
      // Ignore transient error
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [intResp, routerResp, localResp, dbResp, hw] = await Promise.all([
        authFetch("/api/integrations"),
        authFetch("/api/models/router"),
        authFetch("/api/local-models/catalog"),
        authFetch("/api/database/status"),
        inspectWebGpuHardware(true),
      ]);
      setHardwareReport(hw);
      const catalog = await listWebLlmCatalog(hw);
      setWebLlmCatalog(catalog);
      if (intResp.ok) {
        const d = (await intResp.json()) as { integrations?: IntegrationItem[] };
        setIntegrations(d.integrations ?? []);
      }
      if (routerResp.ok) {
        const r = (await routerResp.json()) as {
          models?: RoutedModelCandidate[];
          providerDiagnostics?: ProviderConnectionDiagnostic[];
        };
        setCandidates(r.models ?? []);
        setProviderDiagnostics(r.providerDiagnostics ?? []);
      }
      if (localResp.ok) {
        const ld = (await localResp.json()) as {
          ok?: boolean;
          diagnostics?: LocalLlmDiagnosticsReport;
        };
        if (ld.ok && ld.diagnostics) {
          setLocalDiag(ld.diagnostics);
        }
      }
      if (dbResp.ok) {
        const dbJson = (await dbResp.json()) as {
          ok?: boolean;
          database?: DatabaseStatusSnapshot;
          backups?: Array<{ fileName: string; sizeBytes: number; createdAt: number }>;
        };
        if (dbJson.ok && dbJson.database) {
          setDbStatus(dbJson.database);
          setDbBackups(dbJson.backups ?? []);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const hasActiveTransferOrBoot =
      localDiag?.lifecycleState === "INITIALIZING" ||
      localDiag?.lifecycleState === "DOWNLOADING" ||
      Boolean(localDiag?.models.some((m) => m.downloadProgress?.active));
    if (!hasActiveTransferOrBoot) return;
    const timer = setInterval(() => {
      void loadLocalCatalog();
    }, 1000);
    return () => clearInterval(timer);
  }, [localDiag, loadLocalCatalog]);

  useEffect(() => {
    return subscribeWebLlmStatus((nextStatus) => {
      setWebLlmStatus(nextStatus);
    });
  }, []);

  const modelProviders = useMemo(
    () =>
      integrations.filter(
        (i) => AI_PROVIDER_IDS.includes(i.id as AiChatProviderId) || i.id === "custom_api"
      ),
    [integrations]
  );

  const connectedChatModels = useMemo(
    () => candidates.filter((c) => c.connected && c.enabled),
    [candidates]
  );

  const openEditor = (item: IntegrationItem) => {
    setEditingId(item.id);
    setApiKey("");
    setEndpointUrl(
      item.endpointUrl || DEFAULT_ENDPOINTS[item.id as AiChatProviderId] || ""
    );
    setModelName(item.modelName || "");
    setFeedback(null);
  };

  const handleSaveProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId) return;
    setBusyId(editingId);
    setFeedback(null);
    try {
      const resp = await authFetch("/api/integrations/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingId,
          apiKey: apiKey.trim() || undefined,
          endpointUrl: endpointUrl.trim() || undefined,
          modelName: modelName.trim() || undefined,
        }),
      });
      const data = (await resp.json()) as {
        integration?: IntegrationItem;
        error?: string;
      };
      if (!resp.ok || !data.integration) {
        throw new Error(data.error || "Failed to save AI provider settings.");
      }
      setEditingId(null);
      setApiKey("");
      setFeedback({
        type: "ok",
        text: `${data.integration.name} saved securely in encrypted server vault.`,
      });
      await loadData();
      onStatusChanged?.();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save provider.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleTest = async (id: IntegrationProviderId) => {
    setTestingId(id);
    setFeedback(null);
    try {
      const resp = await authFetch("/api/integrations/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        message?: string;
        integration?: IntegrationItem;
        error?: string;
      };
      await loadData();
      const ok = data.ok ?? data.integration?.lastTestStatus === "ok";
      setFeedback({
        type: ok ? "ok" : "error",
        text: data.message || data.error || "Connection test finished.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Test connection failed.",
      });
    } finally {
      setTestingId(null);
    }
  };

  const handleFetchModels = async (id: IntegrationProviderId) => {
    setFetchingModelsId(id);
    setFeedback(null);
    try {
      const resp = await authFetch(`/api/models/list/${id}`);
      const data = (await resp.json()) as {
        models?: string[];
        live?: boolean;
        error?: string;
      };
      if (Array.isArray(data.models) && data.models.length > 0) {
        setLiveModelsMap((prev) => ({ ...prev, [id]: data.models! }));
      }
      setFeedback({
        type: data.error ? "error" : "ok",
        text: data.error
          ? data.error
          : `Loaded ${data.models?.length ?? 0} ${data.live ? "live account" : "recommended"} models.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Model discovery failed.",
      });
    } finally {
      setFetchingModelsId(null);
    }
  };

  const handleToggleEnabled = async (item: IntegrationItem) => {
    setBusyId(item.id);
    try {
      const resp = await authFetch("/api/integrations/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, enabled: !item.enabled }),
      });
      if (resp.ok) {
        await loadData();
        onStatusChanged?.();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteConnection = async (item: IntegrationItem, fullUninstall = false) => {
    setBusyId(item.id);
    setFeedback(null);
    try {
      const endpoint = fullUninstall ? "/api/integrations/uninstall" : "/api/integrations/delete";
      const resp = await authFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      });
      const data = (await resp.json()) as { error?: string; clearedLogs?: number };
      if (!resp.ok) throw new Error(data.error || "Could not remove provider.");
      if (routerPref.provider === item.id) {
        onUpdateRouterPref({
          ...routerPref,
          mode: "auto",
          provider: undefined,
          model: undefined,
          speedBias: routerPref.speedBias ?? "balanced",
        });
      }
      setFeedback({
        type: "ok",
        text: fullUninstall
          ? `Uninstalled ${item.name} completely (credentials, permissions, telemetry, and ${data.clearedLogs ?? 0} log entries removed).`
          : `Removed saved credentials for ${item.name}.`,
      });
      await loadData();
      onStatusChanged?.();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Removal failed.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleLoadWebLlm = async (modelId: string) => {
    setWebLlmBusyId(modelId);
    setFeedback(null);
    try {
      const ok = await loadWebLlmModel(modelId);
      const catalog = await listWebLlmCatalog(hardwareReport ?? undefined);
      setWebLlmCatalog(catalog);
      setFeedback({
        type: ok ? "ok" : "error",
        text: ok
          ? `Loaded ${modelId} into local WebGPU memory. Ready for offline and local inference.`
          : getWebLlmStatus().lastError || "WebLLM model failed to initialize.",
      });
    } finally {
      setWebLlmBusyId(null);
    }
  };

  const handleUnloadWebLlm = async () => {
    await cancelOrUnloadWebLlm();
    setFeedback({ type: "ok", text: "Unloaded browser WebLLM model from GPU memory." });
  };

  const handleDeleteWebLlmCache = async (modelId: string) => {
    setWebLlmBusyId(modelId);
    try {
      await deleteWebLlmCachedModel(modelId);
      const hw = await inspectWebGpuHardware(true);
      setHardwareReport(hw);
      setWebLlmCatalog(await listWebLlmCatalog(hw));
      setFeedback({ type: "ok", text: `Cleared cached browser weights for ${modelId}.` });
    } finally {
      setWebLlmBusyId(null);
    }
  };

  const handleDownloadLocalModel = async (modelId: string) => {
    setConfirmDownloadId(null);
    setLocalBusyId(modelId);
    setFeedback(null);
    try {
      const resp = await authFetch("/api/local-models/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId, userApproved: true, autoActivate: true }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        diagnostics?: LocalLlmDiagnosticsReport;
      };
      if (data.diagnostics) setLocalDiag(data.diagnostics);
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || "Failed to start local model download.");
      }
      setFeedback({
        type: "ok",
        text: `Download started for ${modelId}. Weights will be SHA-256 verified and initialized automatically.`,
      });
      void loadData();
      onStatusChanged?.();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Download failed.",
      });
    } finally {
      setLocalBusyId(null);
    }
  };

  const handleCancelLocalDownload = async (modelId: string) => {
    setLocalBusyId(modelId);
    try {
      const resp = await authFetch("/api/local-models/download/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId }),
      });
      const data = (await resp.json()) as { diagnostics?: LocalLlmDiagnosticsReport };
      if (data.diagnostics) setLocalDiag(data.diagnostics);
      setFeedback({
        type: "ok",
        text: `Paused download for ${modelId}. Partial file preserved for resume.`,
      });
    } finally {
      setLocalBusyId(null);
    }
  };

  const handleLoadOrSelectLocalModel = async (modelId: string) => {
    setLocalBusyId(modelId);
    setFeedback(null);
    try {
      const resp = await authFetch("/api/local-models/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        diagnostics?: LocalLlmDiagnosticsReport;
      };
      if (data.diagnostics) setLocalDiag(data.diagnostics);
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || "Failed to initialize local model.");
      }
      setFeedback({
        type: "ok",
        text: `Local model ${modelId} initialized and verified via real inference.`,
      });
      await loadData();
      onStatusChanged?.();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load local model.",
      });
    } finally {
      setLocalBusyId(null);
    }
  };

  const handleUnloadLocalModel = async () => {
    setLocalBusyId("__unload__");
    try {
      const resp = await authFetch("/api/local-models/unload", { method: "POST" });
      const data = (await resp.json()) as { diagnostics?: LocalLlmDiagnosticsReport };
      if (data.diagnostics) setLocalDiag(data.diagnostics);
      await loadData();
      onStatusChanged?.();
      setFeedback({ type: "ok", text: "Unloaded local llama.cpp model from RAM." });
    } finally {
      setLocalBusyId(null);
    }
  };

  const handleDeleteLocalModel = async (modelId: string) => {
    setLocalBusyId(modelId);
    setFeedback(null);
    try {
      const resp = await authFetch(`/api/local-models/${encodeURIComponent(modelId)}`, {
        method: "DELETE",
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        freedBytes?: number;
        error?: string;
        diagnostics?: LocalLlmDiagnosticsReport;
      };
      if (data.diagnostics) setLocalDiag(data.diagnostics);
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || "Failed to delete local model.");
      }
      setFeedback({
        type: "ok",
        text: `Deleted local model ${modelId} (freed ${formatBytesHuman(data.freedBytes ?? 0)}).`,
      });
      await loadData();
      onStatusChanged?.();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Delete failed.",
      });
    } finally {
      setLocalBusyId(null);
    }
  };

  const handleRunLocalInferenceTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!localTestPrompt.trim()) return;
    setLocalTestRunning(true);
    setLocalTestResult(null);
    try {
      const resp = await authFetch("/api/local-models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: localTestPrompt.trim() }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        output?: string;
        latencyMs?: number | null;
        tokensPerSec?: number | null;
        error?: string;
        diagnostics?: LocalLlmDiagnosticsReport;
      };
      if (data.diagnostics) setLocalDiag(data.diagnostics);
      setLocalTestResult({
        ok: Boolean(data.ok),
        output: data.output,
        latencyMs: data.latencyMs,
        tokensPerSec: data.tokensPerSec,
        error: data.error,
      });
      onStatusChanged?.();
    } catch (err) {
      setLocalTestResult({
        ok: false,
        error: err instanceof Error ? err.message : "Inference test failed.",
      });
    } finally {
      setLocalTestRunning(false);
    }
  };

  const handleInstallRuntime = async () => {
    setRuntimeInstalling(true);
    setFeedback(null);
    try {
      const resp = await authFetch("/api/local-models/install-runtime", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userApproved: true }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        version?: string | null;
        error?: string;
        diagnostics?: LocalLlmDiagnosticsReport;
      };
      if (data.diagnostics) setLocalDiag(data.diagnostics);
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || "Failed to install llama.cpp runtime.");
      }
      setFeedback({
        type: "ok",
        text: `llama.cpp runtime installed and verified (${data.version ?? "ready"}).`,
      });
      await loadData();
      onStatusChanged?.();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to install llama.cpp runtime.",
      });
    } finally {
      setRuntimeInstalling(false);
    }
  };

  const handleCreateDbBackup = async () => {
    setDbBusy(true);
    setFeedback(null);
    try {
      const resp = await authFetch("/api/database/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: "ui" }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        backup?: { fileName: string; sizeBytes: number };
        backups?: Array<{ fileName: string; sizeBytes: number; createdAt: number }>;
        database?: DatabaseStatusSnapshot;
        error?: string;
      };
      if (!resp.ok || !data.ok) throw new Error(data.error || "Database backup failed.");
      if (data.database) setDbStatus(data.database);
      if (data.backups) setDbBackups(data.backups);
      setFeedback({
        type: "ok",
        text: `Created verified SQLite backup: ${data.backup?.fileName ?? "snapshot"}.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Database backup failed.",
      });
    } finally {
      setDbBusy(false);
    }
  };

  const handleRestoreDbBackup = async (fileName: string) => {
    setDbBusy(true);
    setFeedback(null);
    try {
      const resp = await authFetch("/api/database/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        database?: DatabaseStatusSnapshot;
        backups?: Array<{ fileName: string; sizeBytes: number; createdAt: number }>;
        error?: string;
      };
      if (!resp.ok || !data.ok) throw new Error(data.error || "Restore failed.");
      if (data.database) setDbStatus(data.database);
      if (data.backups) setDbBackups(data.backups);
      setFeedback({ type: "ok", text: `Restored SQLite database from ${fileName}.` });
      await loadData();
      onStatusChanged?.();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Database restore failed.",
      });
    } finally {
      setDbBusy(false);
    }
  };

  const handleApplyModelSelection = async (
    id: IntegrationProviderId,
    chosenModel: string
  ) => {
    const item = integrations.find((x) => x.id === id);
    if (!item || !chosenModel.trim()) return;
    await authFetch("/api/integrations/permissions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id,
        permissions: item.permissions,
        modelName: chosenModel.trim(),
      }),
    });
    if (routerPref.mode === "locked" && routerPref.provider === id) {
      onUpdateRouterPref({ ...routerPref, model: chosenModel.trim() });
    }
    await loadData();
  };

  const handleRunComparison = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comparePrompt.trim()) return;
    setCompareRunning(true);
    setFeedback(null);
    try {
      const resp = await fetch("/api/models/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: comparePrompt.trim(),
          providers: connectedChatModels.map((c) => c.provider),
        }),
      });
      const data = (await resp.json()) as {
        results?: typeof compareResults;
        error?: string;
      };
      if (!resp.ok || !data.results) {
        throw new Error(data.error || "Comparison failed.");
      }
      setCompareResults(data.results);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Model comparison failed.",
      });
    } finally {
      setCompareRunning(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-black p-4 sm:p-8 text-neutral-100">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-semibold text-white">
              AI Models & Smart Router
            </h1>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-neutral-800 bg-neutral-950 px-3 py-1.5 text-xs text-neutral-200 hover:border-neutral-700 hover:text-white cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
        </div>

        {/* Model Router Policy Card */}
        <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Cpu className="h-4 w-4 text-white" />
              <div>
                <h2 className="font-display text-sm sm:text-base font-semibold text-white">
                  Active Chat Model Router
                </h2>
              </div>
            </div>

            <div className="inline-flex items-center rounded-xl border border-neutral-800 bg-black p-1 text-xs">
              <button
                type="button"
                onClick={() =>
                  onUpdateRouterPref({
                    ...routerPref,
                    mode: "auto",
                    speedBias: routerPref.speedBias ?? "balanced",
                  })
                }
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium cursor-pointer transition-colors ${
                  routerPref.mode === "auto"
                    ? "bg-white text-black"
                    : "text-neutral-400 hover:text-white"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Auto Router</span>
              </button>
              <button
                type="button"
                disabled={connectedChatModels.length === 0}
                onClick={() => {
                  const first = connectedChatModels[0];
                  if (!first) return;
                  onUpdateRouterPref({
                    ...routerPref,
                    mode: "locked",
                    provider: routerPref.provider || first.provider,
                    model: routerPref.model || first.model,
                    speedBias: routerPref.speedBias ?? "balanced",
                  });
                }}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium cursor-pointer transition-colors disabled:opacity-40 ${
                  routerPref.mode === "locked"
                    ? "bg-white text-black"
                    : "text-neutral-400 hover:text-white"
                }`}
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Manual Lock</span>
              </button>
            </div>
          </div>

          {/* 3-Mode Operating Boundary Switch: Auto / Online / Offline */}
          <div className="rounded-xl border border-neutral-800 bg-black p-3.5 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-white">Operating Mode Policy</span>
              <div className="inline-flex items-center rounded-lg border border-neutral-800 bg-[#0d0d0f] p-0.5">
                {(
                  [
                    { id: "auto", label: "Auto (Hybrid)", icon: Sparkles },
                    { id: "online", label: "Online Only", icon: Wifi },
                    { id: "offline", label: "Offline Local Only", icon: WifiOff },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = (routerPref.operatingMode ?? "auto") === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateRouterPref({
                          ...routerPref,
                          operatingMode: opt.id as RouterOperatingMode,
                        })
                      }
                      className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                        active
                          ? opt.id === "offline"
                            ? "bg-amber-400 text-black"
                            : "bg-white text-black"
                          : "text-neutral-400 hover:text-white"
                      }`}
                    >
                      <Icon className="h-3 w-3" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="text-[11px] text-neutral-400">
              {(routerPref.operatingMode ?? "auto") === "offline"
                ? "Strict Offline: All external cloud AI APIs and live web search are blocked. Replies run exclusively through Browser WebLLM, local Ollama, local llama.cpp, or deterministic local tools."
                : (routerPref.operatingMode ?? "auto") === "online"
                ? "Online Only: Prioritizes cloud models and live web search connectors."
                : "Auto Hybrid: Uses local WebLLM (when loaded & preferred), local Ollama/llama.cpp, or cloud APIs cleanly based on availability and task complexity."}
            </p>
          </div>

          {routerPref.mode === "auto" ? (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-neutral-400 mr-1">Routing Priority:</span>
                {(["fast", "balanced", "quality"] as const).map((bias) => (
                  <button
                    key={bias}
                    type="button"
                    onClick={() => onUpdateRouterPref({ ...routerPref, speedBias: bias })}
                    className={`min-h-[36px] rounded-lg border px-3 py-1 text-xs font-medium capitalize cursor-pointer ${
                      (routerPref.speedBias ?? "balanced") === bias
                        ? "border-white bg-white text-black"
                        : "border-neutral-800 bg-black text-neutral-300 hover:border-neutral-700"
                    }`}
                  >
                    {bias === "fast" ? "Fastest Latency" : bias === "quality" ? "Highest Quality" : "Balanced"}
                  </button>
                ))}
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-neutral-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(routerPref.preferLocalWebLlm)}
                  onChange={(e) =>
                    onUpdateRouterPref({
                      ...routerPref,
                      preferLocalWebLlm: e.target.checked,
                    })
                  }
                  className="h-4 w-4 accent-white"
                />
                <span>Prefer loaded Browser WebLLM in Auto mode</span>
              </label>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] text-neutral-400 mb-1">
                  Locked Provider
                </label>
                <select
                  value={routerPref.provider ?? ""}
                  onChange={(e) => {
                    const provId = e.target.value as AiChatProviderId;
                    const match = connectedChatModels.find((c) => c.provider === provId);
                    onUpdateRouterPref({
                      ...routerPref,
                      mode: "locked",
                      provider: provId,
                      model: match?.model ?? "",
                    });
                  }}
                  className="w-full min-h-[42px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white focus:border-neutral-500 focus:outline-none"
                >
                  {connectedChatModels.map((c) => (
                    <option key={c.provider} value={c.provider}>
                      {c.providerName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-neutral-400 mb-1">
                  Exact Model ID
                </label>
                <input
                  type="text"
                  value={routerPref.model ?? ""}
                  onChange={(e) =>
                    onUpdateRouterPref({ ...routerPref, model: e.target.value })
                  }
                  placeholder="Enter exact model ID"
                  className="w-full min-h-[42px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white focus:border-neutral-500 focus:outline-none"
                />
              </div>
            </div>
          )}
        </section>

        {/* Pretrained Local LLM Engine: Native GGUF + llama.cpp Lifecycle Manager */}
        <section
          data-testid="local-gguf-manager"
          className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Terminal className="h-4 w-4 text-emerald-400 shrink-0" />
              <div>
                <h2 className="font-display text-sm sm:text-base font-semibold text-white">
                  Local Pretrained LLM Engine (Native GGUF · llama.cpp)
                </h2>
                <p className="text-[11px] text-neutral-400">
                  Real open-source pretrained language models verified via SHA-256 and executed locally with streaming tokens inside AETHER Brain.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {localDiag && (
                <span
                  data-testid="local-llm-lifecycle-badge"
                  className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${lifecycleBadgeClass(
                    localDiag.lifecycleState
                  )}`}
                >
                  {localDiag.lifecycleState}
                </span>
              )}
              {localDiag && !localDiag.runtimeAvailable && (
                <button
                  type="button"
                  disabled={runtimeInstalling}
                  onClick={() => void handleInstallRuntime()}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-white px-3 py-1 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                >
                  {runtimeInstalling ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Download className="h-3 w-3" />
                  )}
                  <span>Install llama.cpp Runtime</span>
                </button>
              )}
              {localDiag?.runtimeProcessAlive && (
                <button
                  type="button"
                  disabled={localBusyId === "__unload__"}
                  onClick={() => void handleUnloadLocalModel()}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/20 px-3 py-1 text-xs font-medium text-rose-200 hover:bg-rose-950/40 cursor-pointer"
                >
                  <Square className="h-3 w-3" />
                  <span>Unload RAM Model</span>
                </button>
              )}
            </div>
          </div>

          {localDiag && (
            <div className="rounded-xl border border-neutral-800 bg-black p-3.5 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`font-semibold ${
                    localDiag.operational
                      ? "text-emerald-300"
                      : localDiag.runtimeAvailable
                      ? "text-amber-300"
                      : "text-rose-300"
                  }`}
                >
                  {localDiag.operational
                    ? `Active: ${localDiag.activeModelName || localDiag.activeModelId} (Port ${localDiag.runtimePort})`
                    : localDiag.runtimeAvailable
                    ? "llama.cpp Runtime Installed · No Model Active"
                    : "llama.cpp Runtime Missing"}
                </span>
                <span className="font-mono text-[11px] text-neutral-400">
                  {localDiag.hardware.cpuCores} Cores ·{" "}
                  {Math.round(localDiag.hardware.freeRamMb)} /{" "}
                  {Math.round(localDiag.hardware.totalRamMb)} MB RAM free
                  {localDiag.hardware.diskFreeMb !== null
                    ? ` · ${Math.round(localDiag.hardware.diskFreeMb / 1024)} GB disk free`
                    : ""}
                  {localDiag.totalStorageBytes > 0
                    ? ` · Models: ${formatBytesHuman(localDiag.totalStorageBytes)}`
                    : ""}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-400">
                <span>{localDiag.hardware.summary}</span>
                {localDiag.lastInferenceAt && (
                  <span className="font-mono text-[10px] text-emerald-400">
                    Last inference: {localDiag.lastInferenceLatencyMs ?? "?"}ms
                    {localDiag.lastTokensPerSec !== null
                      ? ` (${localDiag.lastTokensPerSec} tok/s)`
                      : ""}
                  </span>
                )}
              </div>
              {localDiag.storage && (
                <div className="border-t border-neutral-900 pt-2 text-[10.5px] text-neutral-500 space-y-1">
                  <div className="font-mono truncate">
                    Manifest v{localDiag.manifestVersion ?? "1.0.0"} · Models: {localDiag.storage.modelsDir.path} ({localDiag.storage.modelsDir.writable ? "writable" : "read-only"}) · Runtime: {localDiag.storage.runtimeDir.path} ({localDiag.storage.runtimeDir.writable ? "writable" : "read-only"})
                  </div>
                  <div className={localDiag.storage.cloudPlatformDetected && localDiag.storage.ephemeralEnvironment ? "text-amber-300" : ""}>
                    {localDiag.storage.persistenceNote}
                  </div>
                </div>
              )}
              {localDiag.lastError && (
                <div className="rounded-lg border border-rose-500/35 bg-rose-950/20 px-2.5 py-1.5 text-[11px] text-rose-300">
                  {localDiag.lastError}
                </div>
              )}
            </div>
          )}

          {localDiag && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {localDiag.models.map((m) => {
                const isBusy = localBusyId === m.id;
                const dl = m.downloadProgress;
                const isRecommended = localDiag.hardware.recommendedModelId === m.id;
                return (
                  <div
                    key={m.id}
                    data-testid={`local-model-card-${m.id}`}
                    className={`rounded-xl border p-3.5 space-y-2.5 text-xs ${
                      m.isOperational
                        ? "border-emerald-500/40 bg-black"
                        : "border-neutral-800 bg-black"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-white truncate">{m.name}</span>
                          {isRecommended && (
                            <span className="rounded border border-sky-500/40 bg-sky-500/10 px-1.5 py-0.2 text-[9px] font-medium text-sky-300">
                              Recommended
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[10px] text-neutral-500 truncate">
                          {m.id}
                        </div>
                      </div>
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] shrink-0 ${lifecycleBadgeClass(
                          m.lifecycleState
                        )}`}
                      >
                        {m.lifecycleState}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2 text-[10px] font-mono text-neutral-400">
                      <span>{m.family}</span>
                      <span>· {m.parameterCount}</span>
                      <span>· {m.quantization}</span>
                      <span>· {formatBytesHuman(m.expectedBytes)}</span>
                      <span>· {m.license}</span>
                      {m.verifiedSha256 && (
                        <span className="inline-flex items-center gap-0.5 text-emerald-400">
                          <ShieldCheck className="h-3 w-3" /> SHA-256
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-neutral-400">{m.description}</p>
                    <div className="text-[10.5px] text-neutral-500">{m.compatibilityReason}</div>

                    {dl?.active && (
                      <div className="space-y-1">
                        <div className="flex justify-between font-mono text-[10px] text-amber-300">
                          <span>
                            {dl.resumed ? "Resuming" : "Downloading"}{" "}
                            {formatBytesHuman(dl.downloadedBytes)} /{" "}
                            {formatBytesHuman(dl.totalBytes)}
                          </span>
                          <span>
                            {dl.percent}% · {dl.speedMbps} Mbps
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-900">
                          <div
                            className="h-full bg-amber-400 transition-all duration-300"
                            style={{ width: `${Math.max(2, dl.percent)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {m.errorMessage && !dl?.active && (
                      <div className="text-[10.5px] text-rose-300">{m.errorMessage}</div>
                    )}

                    {confirmDownloadId === m.id ? (
                      <div className="rounded-lg border border-amber-500/40 bg-amber-950/20 p-2.5 space-y-2">
                        <div className="text-[11px] text-amber-200">
                          Download {formatBytesHuman(m.expectedBytes)} pretrained weights ({m.license})?
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleDownloadLocalModel(m.id)}
                            className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                          >
                            Approve &amp; Download
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDownloadId(null)}
                            className="rounded-lg border border-neutral-700 px-2.5 py-1 text-[11px] text-neutral-300 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {dl?.active ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleCancelLocalDownload(m.id)}
                              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-amber-500/40 px-2.5 py-1 text-[11px] text-amber-300 hover:bg-amber-950/30 cursor-pointer"
                            >
                              <Square className="h-3 w-3" />
                              <span>Pause Download</span>
                            </button>
                          ) : m.lifecycleState === "NOT_INSTALLED" ||
                            m.lifecycleState === "ERROR" ||
                            m.lifecycleState === "UNAVAILABLE" ||
                            m.lifecycleState === "CORRUPTED" ? (
                            <button
                              type="button"
                              disabled={isBusy || m.compatibility === "incompatible"}
                              onClick={() => setConfirmDownloadId(m.id)}
                              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-white px-3 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                            >
                              <Download className="h-3 w-3" />
                              <span>
                                {m.partialBytes > 0 ? "Resume Download" : "Download & Install"}
                              </span>
                            </button>
                          ) : m.isOperational ? (
                            <span className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" />
                              <span>Verified Active</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy || !localDiag.runtimeAvailable}
                              onClick={() => void handleLoadOrSelectLocalModel(m.id)}
                              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-white px-3 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Power className="h-3 w-3" />
                              )}
                              <span>Activate &amp; Verify</span>
                            </button>
                          )}
                        </div>

                        {(m.storageBytes > 0 || m.partialBytes > 0) && !dl?.active && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDeleteLocalModel(m.id)}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-rose-500/35 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Real Live Inference Verification Runner */}
          <form
            onSubmit={handleRunLocalInferenceTest}
            className="rounded-xl border border-neutral-800 bg-black p-3.5 space-y-2.5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-white">Real Local Inference Self-Test</span>
              <span className="text-[11px] text-neutral-500">
                Runs live token generation on the active llama.cpp model
              </span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={localTestPrompt}
                onChange={(e) => setLocalTestPrompt(e.target.value)}
                placeholder="Enter test prompt for local GGUF model..."
                className="flex-1 min-h-[38px] rounded-xl border border-neutral-800 bg-[#0d0d0f] px-3 py-1.5 text-xs text-white focus:border-neutral-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={localTestRunning || !localDiag?.runtimeProcessAlive}
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
              >
                {localTestRunning ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                <span>Run Real Inference Test</span>
              </button>
            </div>
            {localTestResult && (
              <div
                data-testid="local-inference-test-result"
                className={`rounded-lg border p-2.5 text-[11px] space-y-1 ${
                  localTestResult.ok
                    ? "border-emerald-500/35 bg-emerald-950/15 text-neutral-200"
                    : "border-rose-500/35 bg-rose-950/20 text-rose-200"
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[10px]">
                  <span className={localTestResult.ok ? "text-emerald-300" : "text-rose-300"}>
                    {localTestResult.ok ? "INFERENCE_VERIFIED" : "INFERENCE_TEST_FAILED"}
                  </span>
                  {localTestResult.latencyMs !== undefined && (
                    <span className="text-neutral-400">
                      {localTestResult.latencyMs}ms
                      {localTestResult.tokensPerSec ? ` · ${localTestResult.tokensPerSec} tok/s` : ""}
                    </span>
                  )}
                </div>
                <div>{localTestResult.output || localTestResult.error}</div>
              </div>
            )}
          </form>
        </section>

        {/* Persistent Relational Database & Backup Diagnostics */}
        {dbStatus && (
          <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm sm:text-base font-semibold text-white">
                  Persistent Relational Database &amp; Backups
                </h2>
                <p className="text-[11px] text-neutral-400">
                  {dbStatus.provider} · {dbStatus.driver} · Schema v{dbStatus.schemaVersion} ({dbStatus.integrityStatus})
                </p>
              </div>
              <button
                type="button"
                disabled={dbBusy}
                onClick={() => void handleCreateDbBackup()}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-neutral-700 bg-black px-3 py-1 text-xs font-medium text-neutral-200 hover:border-neutral-500 cursor-pointer"
              >
                {dbBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
                <span>Create DB Backup</span>
              </button>
            </div>

            <div className="rounded-xl border border-neutral-800 bg-black p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className={dbStatus.connected ? "text-emerald-300 font-medium" : "text-rose-300 font-medium"}>
                  {dbStatus.connected ? "Database Connected (WAL ACID)" : "Database Disconnected"}
                </span>
                <span className="font-mono text-neutral-400">
                  {formatBytesHuman(dbStatus.sizeBytes)} · Models: {dbStatus.tableCounts.model_registry ?? 0} · Memories: {dbStatus.tableCounts.brain_memories ?? 0} · Chats: {dbStatus.tableCounts.conversations ?? 0}
                </span>
              </div>
              <div className="font-mono text-[10.5px] text-neutral-500 truncate">
                {dbStatus.databasePath}
              </div>
              {!dbStatus.cloudSqlStatus.available && (
                <div className="text-[10.5px] text-neutral-400">
                  Cloud SQL status: {dbStatus.cloudSqlStatus.reasonCode} — {dbStatus.cloudSqlStatus.reason}
                </div>
              )}
              {dbBackups.length > 0 && (
                <div className="border-t border-neutral-900 pt-2 space-y-1">
                  <div className="text-[10.5px] font-medium text-neutral-300">Available Backups</div>
                  <div className="flex flex-wrap gap-2">
                    {dbBackups.slice(0, 4).map((bk) => (
                      <button
                        key={bk.fileName}
                        type="button"
                        disabled={dbBusy}
                        onClick={() => void handleRestoreDbBackup(bk.fileName)}
                        className="rounded-lg border border-neutral-800 bg-[#0d0d0f] px-2.5 py-1 font-mono text-[10px] text-neutral-300 hover:border-neutral-600 cursor-pointer"
                      >
                        Restore {bk.fileName} ({formatBytesHuman(bk.sizeBytes)})
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Browser Local AI Engine: Hardware Inspection + WebLLM Model Manager */}
        <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <HardDrive className="h-4 w-4 text-sky-400 shrink-0" />
              <div>
                <h2 className="font-display text-sm sm:text-base font-semibold text-white">
                  Browser Local AI Engine (WebGPU + WebLLM)
                </h2>
                <p className="text-[11px] text-neutral-400">
                  Runs open-weight Qwen, Gemma, Llama &amp; DeepSeek MLC-WebGPU models locally inside your browser. Native GGUF models are managed above.
                </p>
              </div>
            </div>

            {webLlmStatus.state === "downloading" ||
            webLlmStatus.state === "loading" ||
            webLlmStatus.state === "ready" ||
            webLlmStatus.state === "generating" ? (
              <button
                type="button"
                onClick={() => void handleUnloadWebLlm()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/20 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-950/40 cursor-pointer"
              >
                <Square className="h-3 w-3" />
                <span>
                  {webLlmStatus.state === "downloading" || webLlmStatus.state === "loading"
                    ? "Cancel Download"
                    : "Unload GPU Model"}
                </span>
              </button>
            ) : null}
          </div>

          {hardwareReport && (
            <div className="rounded-xl border border-neutral-800 bg-black p-3.5 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`font-semibold ${
                    hardwareReport.supported ? "text-emerald-300" : "text-amber-300"
                  }`}
                >
                  {hardwareReport.supported
                    ? `WebGPU Supported · ${hardwareReport.browserLabel}`
                    : `WebGPU Unavailable · ${hardwareReport.browserLabel}`}
                </span>
                <span className="font-mono text-[11px] text-neutral-400">
                  {hardwareReport.adapterVendor} · {hardwareReport.adapterArchitecture}
                  {hardwareReport.deviceMemoryGb ? ` · ~${hardwareReport.deviceMemoryGb} GB RAM` : ""}
                  {hardwareReport.storageAvailableMb !== null
                    ? ` · ${hardwareReport.storageAvailableMb} MB storage free`
                    : ""}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-neutral-400">
                  {hardwareReport.compatibilitySummary}
                </p>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-neutral-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={webLlmAutoRestore}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setWebLlmAutoRestore(next);
                      setWebLlmAutoRestoreEnabled(next);
                    }}
                    className="h-3.5 w-3.5 accent-white"
                  />
                  <span>Auto-restore cached WebLLM on reload</span>
                </label>
              </div>
            </div>
          )}

          {(webLlmStatus.state !== "unloaded" || webLlmStatus.lastError) && (
            <div className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-white">
                  Runtime Status:{" "}
                  <span className="font-mono text-sky-300">{webLlmStatus.state}</span>
                  {webLlmStatus.activeModelId ? ` (${webLlmStatus.activeModelId})` : ""}
                </span>
                <span className="font-mono text-[11px] text-neutral-400 tabular-nums">
                  {Math.round(webLlmStatus.progress * 100)}%
                </span>
              </div>
              {(webLlmStatus.state === "downloading" || webLlmStatus.state === "loading") && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-900">
                  <div
                    className="h-full bg-sky-400 transition-all duration-300"
                    style={{ width: `${Math.max(3, Math.round(webLlmStatus.progress * 100))}%` }}
                  />
                </div>
              )}
              <div className="text-[11px] text-neutral-400 truncate">
                {webLlmStatus.lastError || webLlmStatus.progressText}
              </div>
              {(webLlmStatus.lastLoadMs !== null ||
                webLlmStatus.lastLatencyMs !== null ||
                webLlmStatus.tokensPerSec !== null ||
                webLlmStatus.measuredHeapMb !== null) && (
                <div className="flex flex-wrap gap-3 pt-0.5 text-[10px] font-mono text-neutral-500 tabular-nums">
                  {webLlmStatus.lastLoadMs !== null && <span>Load: {webLlmStatus.lastLoadMs}ms</span>}
                  {webLlmStatus.lastLatencyMs !== null && <span>Latency: {webLlmStatus.lastLatencyMs}ms</span>}
                  {webLlmStatus.tokensPerSec !== null && <span>Speed: {webLlmStatus.tokensPerSec} tok/s</span>}
                  {webLlmStatus.measuredHeapMb !== null && <span>JS Heap: {webLlmStatus.measuredHeapMb} MB</span>}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {webLlmCatalog.map((m) => {
              const isActive = webLlmStatus.activeModelId === m.modelId && webLlmStatus.state === "ready";
              const isBusy =
                webLlmBusyId === m.modelId ||
                ((webLlmStatus.state === "downloading" || webLlmStatus.state === "loading") &&
                  webLlmStatus.activeModelId === m.modelId);
              return (
                <div
                  key={m.modelId}
                  className="rounded-xl border border-neutral-800 bg-black p-3.5 space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">{m.displayName}</div>
                      <div className="font-mono text-[10px] text-neutral-500 truncate">
                        {m.modelId}
                      </div>
                    </div>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium border shrink-0 ${
                        isActive
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                          : m.compatibility === "compatible"
                          ? "border-neutral-700 bg-neutral-900 text-neutral-200"
                          : m.compatibility === "tight"
                          ? "border-amber-500/40 bg-amber-950/30 text-amber-300"
                          : "border-rose-500/35 bg-rose-950/20 text-rose-300"
                      }`}
                    >
                      {isActive
                        ? "Loaded"
                        : m.compatibility === "compatible"
                        ? "Compatible"
                        : m.compatibility === "tight"
                        ? "Tight Fit"
                        : "Unsupported"}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2 text-[10px] font-mono text-neutral-400">
                    <span>{m.family}</span>
                    <span>· {m.parameterCount}</span>
                    <span>· {m.quantization}</span>
                    <span>· ~{m.vramRequiredMb} MB VRAM</span>
                    <span>· {m.license}</span>
                    <span>· {m.format}</span>
                    {m.cached && <span className="text-emerald-400">· Cached</span>}
                  </div>
                  <div className="text-[11px] text-neutral-500">{m.compatibilityReason}</div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isBusy || m.compatibility === "incompatible" || isActive}
                      onClick={() => void handleLoadWebLlm(m.modelId)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-white px-3 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Download className="h-3 w-3" />
                      )}
                      <span>
                        {isActive
                          ? "Active in Memory"
                          : m.cached
                          ? "Load Cached"
                          : "Download & Load"}
                      </span>
                    </button>

                    {m.cached && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDeleteWebLlmCache(m.modelId)}
                        title="Delete cached model weights from browser storage"
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-500/35 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Delete Cache</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {feedback && (
          <div
            className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs sm:text-sm ${
              feedback.type === "ok"
                ? "border-neutral-700 bg-[#141416] text-white"
                : "border-rose-500/40 bg-rose-950/30 text-rose-200"
            }`}
          >
            {feedback.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-neutral-400">
            <Loader2 className="h-4 w-4 animate-spin text-white" />
            <span>Loading AI providers...</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {modelProviders.map((item) => {
              const isEditing = editingId === item.id;
              const isTesting = testingId === item.id;
              const isBusy = busyId === item.id;
              const isDiscovering = fetchingModelsId === item.id;
              const discovered = liveModelsMap[item.id] ?? item.availableModels ?? [];

              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4 flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-base font-semibold text-white">
                          {item.name}
                        </h3>
                      </div>
                      {(() => {
                        const diag = providerDiagnostics.find((d) => d.provider === item.id);
                        if (diag) {
                          return (
                            <span
                              title={diag.detail}
                              className={`rounded-md px-2 py-0.5 text-[10.5px] font-mono font-medium whitespace-nowrap border ${providerStateBadgeClass(
                                diag.state
                              )}`}
                            >
                              {diag.state}
                            </span>
                          );
                        }
                        return (
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-medium whitespace-nowrap border ${
                              item.connected
                                ? item.enabled
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                  : "border-amber-500/30 bg-amber-500/10 text-amber-300"
                                : "border-neutral-800 bg-black text-neutral-500"
                            }`}
                          >
                            {item.connected
                              ? item.enabled
                                ? "Connected"
                                : "Paused"
                              : "Not connected"}
                          </span>
                        );
                      })()}
                    </div>

                    {(item.maskedKey || item.endpointUrl || item.modelName) && (
                      <div className="rounded-xl border border-neutral-800 bg-black p-3 text-[11px] font-mono text-neutral-300 space-y-1">
                        {item.maskedKey && <div>Key: {item.maskedKey}</div>}
                        {item.modelName && <div>Model: {item.modelName}</div>}
                        {item.endpointUrl && (
                          <div className="truncate text-neutral-400">
                            URL: {item.endpointUrl}
                          </div>
                        )}
                        <div className="flex flex-wrap gap-3 text-neutral-500 pt-0.5 tabular-nums">
                          <span>Requests: {item.usageCount ?? 0}</span>
                          {item.lastLatencyMs !== undefined && (
                            <span>Latency: {item.lastLatencyMs}ms</span>
                          )}
                          {(() => {
                            const matrix = candidates.find((c) => c.provider === item.id);
                            if (!matrix) return null;
                            return (
                              <>
                                {matrix.contextWindow && <span>Ctx: {matrix.contextWindow}</span>}
                                {matrix.speedTier && <span>{matrix.speedTier}</span>}
                                {matrix.pricingNote && <span>{matrix.pricingNote}</span>}
                              </>
                            );
                          })()}
                        </div>
                      </div>
                    )}

                    {item.lastTestMessage && (
                      <div
                        className={`text-[11px] ${
                          item.lastTestStatus === "ok"
                            ? "text-emerald-400"
                            : "text-rose-400"
                        }`}
                      >
                        Last check: {item.lastTestMessage}
                      </div>
                    )}

                    {discovered.length > 0 && item.connected && (
                      <div className="space-y-1">
                        <label className="block text-[11px] text-neutral-400">
                          Active Model ({discovered.length} available)
                        </label>
                        <select
                          value={item.modelName ?? discovered[0] ?? ""}
                          onChange={(e) =>
                            void handleApplyModelSelection(item.id, e.target.value)
                          }
                          className="w-full min-h-[38px] rounded-xl border border-neutral-800 bg-black px-2.5 py-1.5 text-xs text-white focus:border-neutral-500 focus:outline-none"
                        >
                          {discovered.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {isEditing ? (
                    <form
                      onSubmit={handleSaveProvider}
                      className="space-y-2.5 border-t border-neutral-800 pt-3"
                    >
                      {!item.managedByServer && (
                        <input
                          type="password"
                          required={
                            item.id !== "opensource_llm" &&
                            item.id !== "custom_api" &&
                            item.id !== "ollama" &&
                            item.id !== "llama_cpp" &&
                            !item.connected
                          }
                          value={apiKey}
                          onChange={(e) => setApiKey(e.target.value)}
                          placeholder={
                            item.id === "ollama" || item.id === "llama_cpp"
                              ? "Optional bearer token (leave blank for local runtime)"
                              : item.connected
                              ? "Enter new API key (or leave blank to keep current)"
                              : "API Key / Bearer Token"
                          }
                          className="w-full min-h-[40px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white focus:border-neutral-500 focus:outline-none"
                        />
                      )}

                      {(item.id === "opensource_llm" ||
                        item.id === "custom_api" ||
                        item.id === "ollama" ||
                        item.id === "llama_cpp") && (
                        <input
                          type="url"
                          required
                          value={endpointUrl}
                          onChange={(e) => setEndpointUrl(e.target.value)}
                          placeholder={
                            item.id === "ollama"
                              ? "http://127.0.0.1:11434"
                              : item.id === "llama_cpp"
                              ? "http://127.0.0.1:8080"
                              : "https://your-llm-endpoint.example/v1"
                          }
                          className="w-full min-h-[40px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white focus:border-neutral-500 focus:outline-none"
                        />
                      )}

                      <input
                        type="text"
                        value={modelName}
                        onChange={(e) => setModelName(e.target.value)}
                        placeholder="Default model ID (optional)"
                        className="w-full min-h-[40px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white focus:border-neutral-500 focus:outline-none"
                      />

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="min-h-[38px] rounded-xl border border-neutral-800 px-3 py-1.5 text-xs text-neutral-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isBusy}
                          className="min-h-[38px] rounded-xl bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                        >
                          {isBusy ? "Saving..." : "Save & Connect"}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-800 pt-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isTesting || !item.connected}
                          onClick={() => void handleTest(item.id)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs font-medium text-neutral-200 hover:border-neutral-600 disabled:opacity-40 cursor-pointer"
                        >
                          {isTesting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Zap className="h-3.5 w-3.5" />
                          )}
                          <span>Test</span>
                        </button>

                        <button
                          type="button"
                          disabled={isDiscovering}
                          onClick={() => void handleFetchModels(item.id)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-neutral-300 hover:border-neutral-600 cursor-pointer"
                        >
                          {isDiscovering ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" />
                          )}
                          <span>Models</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {item.connected && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleEnabled(item)}
                            title={item.enabled ? "Disable provider" : "Enable provider"}
                            className={`inline-flex min-h-[38px] items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs cursor-pointer ${
                              item.enabled
                                ? "border-neutral-700 bg-neutral-900 text-white"
                                : "border-neutral-800 bg-black text-neutral-500"
                            }`}
                          >
                            <Power className="h-3.5 w-3.5" />
                            <span>{item.enabled ? "On" : "Off"}</span>
                          </button>
                        )}

                        {item.managedByServer ? (
                          <span className="text-[11px] text-neutral-400">
                            {item.connected
                              ? "Server key active"
                              : "Set GEMINI_API_KEY on server"}
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditor(item)}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                              <span>{item.connected ? "Edit" : "Connect"}</span>
                            </button>

                            {item.connected && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDeleteConnection(item, false)}
                                  title="Disconnect / Delete key"
                                  aria-label={`Delete ${item.name} key`}
                                  className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-neutral-700 px-2.5 py-1.5 text-xs text-neutral-300 hover:bg-neutral-900 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDeleteConnection(item, true)}
                                  title="Complete uninstall (revoke permissions & purge logs)"
                                  aria-label={`Uninstall ${item.name}`}
                                  className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-rose-500/35 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                                >
                                  Uninstall
                                </button>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Side-by-Side Live Model Comparison Runner */}
        <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
          <div>
            <h2 className="font-display text-sm sm:text-base font-semibold text-white">
              Live Model Comparison Matrix
            </h2>
          </div>

          <form onSubmit={handleRunComparison} className="flex flex-wrap gap-2">
            <input
              type="text"
              value={comparePrompt}
              onChange={(e) => setComparePrompt(e.target.value)}
              placeholder="Enter a prompt to compare across connected providers..."
              className="flex-1 min-w-[220px] min-h-[40px] rounded-xl border border-neutral-800 bg-black px-3.5 py-2 text-xs text-white focus:border-neutral-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={compareRunning || !comparePrompt.trim() || connectedChatModels.length === 0}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
            >
              {compareRunning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>Compare ({connectedChatModels.length})</span>
            </button>
          </form>

          {compareResults.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              {compareResults.map((res) => (
                <div
                  key={`${res.provider}-${res.model}`}
                  className="rounded-xl border border-neutral-800 bg-black p-3.5 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">
                      {res.providerName} · <span className="font-mono text-neutral-400">{res.model}</span>
                    </span>
                    <span className="font-mono text-[11px] text-neutral-400 tabular-nums">
                      {res.latencyMs}ms · {res.ok ? "OK" : "ERR"}
                    </span>
                  </div>
                  {res.ok ? (
                    <p className="whitespace-pre-wrap text-neutral-300 leading-relaxed">
                      {res.output}
                    </p>
                  ) : (
                    <p className="text-rose-300">{res.error}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
