import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  KeyRound,
  Loader2,
  Mail,
  Pencil,
  Play,
  Plug,
  Plus,
  Power,
  RefreshCw,
  ScrollText,
  Search,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Unplug,
  Upload,
  Webhook,
  X,
} from "lucide-react";
import {
  CustomPluginAuthType,
  CustomPluginItem,
  CustomPluginMethod,
  CustomPluginRunResult,
  CustomPluginTemplate,
  IntegrationItem,
  IntegrationProviderId,
  PluginLogEntry,
} from "../types/aether";
import { authFetch } from "../utils/apiClient";
import { GoogleWorkspacePanel } from "./GoogleWorkspacePanel";

interface IntegrationDependencyReport {
  id: IntegrationProviderId;
  name: string;
  category: string;
  connected: boolean;
  enabled: boolean;
  dependentFeatures: string[];
  hasOtherConnectedInCategory: boolean;
  safeToUninstall: boolean;
  warnings: string[];
}

interface IntegrationsViewProps {
  onStatusChanged?: () => void;
  embedded?: boolean;
}

interface ExchangeSummaryData {
  exchange: "binance" | "coinex";
  readOnly: true;
  symbol: string;
  price?: string;
  priceChangePercent?: string;
  balances?: Array<{ asset: string; free: string; locked: string }>;
  warning?: string;
}

type HubTab = "plugins" | "workspace" | "webhooks" | "logs" | "market";
type LogFilter = "all" | "ok" | "error" | "blocked";
type ApiFilterCategory =
  | "all"
  | "chat"
  | "image"
  | "video"
  | "voice"
  | "3d"
  | "search"
  | "developer"
  | "exchange"
  | "productivity"
  | "custom";

type UniversalModeOption = {
  id: "local-first" | "local-only" | "api-preferred" | "cloud-preferred" | "hybrid-auto";
  label: string;
  shortDesc: string;
};

const UNIVERSAL_MODE_OPTIONS: UniversalModeOption[] = [
  { id: "local-first", label: "Local First", shortDesc: "Private & local default, cloud when requested" },
  { id: "local-only", label: "No-API Only", shortDesc: "Strict zero external cloud API calls" },
  { id: "api-preferred", label: "API Preferred", shortDesc: "Configured APIs first with local fallback" },
  { id: "cloud-preferred", label: "Cloud Preferred", shortDesc: "Highest-capability cloud models first" },
  { id: "hybrid-auto", label: "Hybrid Auto", shortDesc: "Balances privacy, speed, and complexity" },
];

const CATEGORY_OPTIONS: Array<{ id: ApiFilterCategory; label: string }> = [
  { id: "all", label: "All" },
  { id: "chat", label: "AI Models & Chat" },
  { id: "image", label: "Image" },
  { id: "video", label: "Video" },
  { id: "voice", label: "Voice & Speech" },
  { id: "3d", label: "3D Generation" },
  { id: "search", label: "Web Search" },
  { id: "developer", label: "Dev" },
  { id: "exchange", label: "Exchange" },
  { id: "productivity", label: "Productivity" },
  { id: "custom", label: "Custom" },
];

export const IntegrationsView: React.FC<IntegrationsViewProps> = ({
  onStatusChanged,
  embedded = false,
}) => {
  const [activeTab, setActiveTab] = useState<HubTab>("plugins");
  const [universalMode, setUniversalMode] = useState<UniversalModeOption["id"]>("local-first");
  const [savingMode, setSavingMode] = useState(false);
  const [items, setItems] = useState<IntegrationItem[]>([]);
  const [customPlugins, setCustomPlugins] = useState<CustomPluginItem[]>([]);
  const [templates, setTemplates] = useState<CustomPluginTemplate[]>([]);
  const [logs, setLogs] = useState<PluginLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<ApiFilterCategory>("all");
  const [logFilter, setLogFilter] = useState<LogFilter>("all");
  const [logQuery, setLogQuery] = useState("");

  const [editingId, setEditingId] = useState<IntegrationProviderId | null>(null);
  const [testingId, setTestingId] = useState<IntegrationProviderId | null>(null);
  const [testingAll, setTestingAll] = useState(false);
  const [busyId, setBusyId] = useState<IntegrationProviderId | null>(null);
  const [permBusyKey, setPermBusyKey] = useState<string | null>(null);

  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [endpointUrl, setEndpointUrl] = useState("");
  const [modelName, setModelName] = useState("");
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [portabilityOpen, setPortabilityOpen] = useState(false);
  const [portability, setPortability] = useState<{
    gemini: {
      configured: boolean;
      source: string;
      envVar: string;
      enabled: boolean;
      modelName?: string;
      lastTestStatus?: "ok" | "error" | "untested";
      lastLatencyMs?: number;
    };
    vault: {
      keySource: "env" | "local_file" | "ephemeral_memory";
      usesPersistentEnvSecret: boolean;
      encryptedProviderCount: number;
      unrecoverableProviders: string[];
      warning?: string;
    };
    untestedOrFailingVaultProviders: Array<{
      id: string;
      name: string;
      source: "env" | "vault";
      lastTestStatus?: "ok" | "error" | "untested";
      maskedKey?: string;
      statusDetail?: string;
    }>;
    persistsAutomatically: string[];
    requiresEnvSetup: Array<{
      envVar: string;
      required: boolean;
      configured: boolean;
      purpose: string;
    }>;
    recoverySteps: string[];
  } | null>(null);
  const [restoringConfig, setRestoringConfig] = useState(false);

  const [uninstallConfirm, setUninstallConfirm] = useState<IntegrationDependencyReport | null>(null);

  // Custom Plugin Form State
  const [customFormOpen, setCustomFormOpen] = useState(false);
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [cpName, setCpName] = useState("");
  const [cpDesc, setCpDesc] = useState("");
  const [cpMethod, setCpMethod] = useState<CustomPluginMethod>("POST");
  const [cpEndpoint, setCpEndpoint] = useState("");
  const [cpAuthType, setCpAuthType] = useState<CustomPluginAuthType>("none");
  const [cpHeaderName, setCpHeaderName] = useState("X-Webhook-Secret");
  const [cpToken, setCpToken] = useState("");
  const [cpPayload, setCpPayload] = useState('{\n  "event": "aether.ping"\n}');
  const [cpSaving, setCpSaving] = useState(false);
  const [cpBusyId, setCpBusyId] = useState<string | null>(null);
  const [cpRunPayloads, setCpRunPayloads] = useState<Record<string, string>>({});
  const [cpRunResults, setCpRunResults] = useState<Record<string, CustomPluginRunResult>>({});
  const [cpExpandedRunId, setCpExpandedRunId] = useState<string | null>(null);

  // Exchange Read-Only Inspector State
  const [exchangeSymbol, setExchangeSymbol] = useState("BTCUSDT");
  const [exchangeSummary, setExchangeSummary] = useState<ExchangeSummaryData | null>(null);
  const [exchangeLoading, setExchangeLoading] = useState(false);

  const loadIntegrations = useCallback(async () => {
    const intResp = await authFetch("/api/integrations");
    if (intResp.ok) {
      const data = (await intResp.json()) as { integrations?: IntegrationItem[] };
      setItems(data.integrations ?? []);
    }
  }, []);

  const loadCustomPlugins = useCallback(async () => {
    const [plugResp, tplResp] = await Promise.all([
      authFetch("/api/plugins/custom"),
      authFetch("/api/plugins/custom/templates"),
    ]);
    if (plugResp.ok) {
      const data = (await plugResp.json()) as { plugins?: CustomPluginItem[] };
      setCustomPlugins(data.plugins ?? []);
    }
    if (tplResp.ok) {
      const data = (await tplResp.json()) as { templates?: CustomPluginTemplate[] };
      setTemplates(data.templates ?? []);
    }
  }, []);

  const loadLogs = useCallback(async () => {
    const resp = await authFetch("/api/plugins/logs");
    if (resp.ok) {
      const data = (await resp.json()) as { logs?: PluginLogEntry[] };
      setLogs(data.logs ?? []);
    }
  }, []);

  const loadPortability = useCallback(async () => {
    try {
      const resp = await authFetch("/api/integrations/portability");
      if (resp.ok) {
        const data = (await resp.json()) as { ok?: boolean; portability?: typeof portability };
        if (data.portability) setPortability(data.portability);
      }
    } catch {
      // Non-fatal offline check
    }
  }, []);

  const loadUniversalMode = useCallback(async () => {
    try {
      const resp = await authFetch("/api/models/router/universal-mode");
      if (resp.ok) {
        const data = (await resp.json()) as { universalMode?: UniversalModeOption["id"] };
        if (data.universalMode) setUniversalMode(data.universalMode);
      }
    } catch {
      // Non-fatal offline check
    }
  }, []);

  const handleChangeUniversalMode = async (nextMode: UniversalModeOption["id"]) => {
    setSavingMode(true);
    setFeedback(null);
    try {
      const resp = await authFetch("/api/models/router/universal-mode", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ universalMode: nextMode }),
      });
      const data = (await resp.json()) as {
        universalMode?: UniversalModeOption["id"];
        error?: string;
      };
      if (!resp.ok || !data.universalMode) {
        throw new Error(data.error || "Could not update routing mode.");
      }
      setUniversalMode(data.universalMode);
      const label =
        UNIVERSAL_MODE_OPTIONS.find((m) => m.id === data.universalMode)?.label ??
        data.universalMode;
      setFeedback({ type: "ok", text: `Intelligence routing mode updated to ${label}.` });
      onStatusChanged?.();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update routing mode.",
      });
    } finally {
      setSavingMode(false);
    }
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([
        loadIntegrations(),
        loadPortability(),
        loadCustomPlugins(),
        loadLogs(),
        loadUniversalMode(),
      ]);
    } finally {
      setLoading(false);
    }
  }, [loadIntegrations, loadPortability, loadCustomPlugins, loadLogs, loadUniversalMode]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const stats = useMemo(() => {
    const connected = items.filter((i) => i.connected).length;
    const healthy = items.filter((i) => i.connected && i.lastTestStatus === "ok").length;
    const issues = items.filter(
      (i) =>
        i.connectionStatus === "invalid_credentials" ||
        i.connectionStatus === "connection_failed" ||
        i.lastTestStatus === "error"
    ).length;
    const totalCalls =
      items.reduce((sum, i) => sum + (i.usageCount ?? 0), 0) +
      customPlugins.reduce((sum, p) => sum + p.runCount, 0);
    return {
      connected,
      healthy,
      issues,
      customCount: customPlugins.length,
      totalCalls,
    };
  }, [items, customPlugins]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const caps = item.capabilities ?? [item.category];
      if (categoryFilter !== "all") {
        if (categoryFilter === "voice") {
          if (item.category !== "voice" && !caps.includes("tts") && !caps.includes("stt")) return false;
        } else if (categoryFilter === "chat") {
          if (item.category !== "ai" && !caps.includes("chat") && !caps.includes("reasoning")) return false;
        } else if (categoryFilter === "search") {
          if (item.category !== "research" && !caps.includes("search")) return false;
        } else if (categoryFilter === "image" || categoryFilter === "video" || categoryFilter === "3d") {
          if (item.category !== categoryFilter && !caps.includes(categoryFilter)) return false;
        } else if (item.category !== categoryFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        caps.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [items, searchQuery, categoryFilter]);

  const filteredLogs = useMemo(() => {
    const q = logQuery.trim().toLowerCase();
    return logs.filter((entry) => {
      if (logFilter !== "all" && entry.status !== logFilter) return false;
      if (!q) return true;
      return (
        entry.providerId.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        entry.message.toLowerCase().includes(q)
      );
    });
  }, [logs, logFilter, logQuery]);

  const openConnectForm = (item: IntegrationItem) => {
    setEditingId(item.id);
    setApiKey("");
    setApiSecret("");
    setEndpointUrl(
      item.endpointUrl ??
        (item.id === "ollama"
          ? "http://127.0.0.1:11434"
          : item.id === "llama_cpp"
          ? "http://127.0.0.1:8080"
          : "")
    );
    setModelName(item.modelName ?? "");
    setFeedback(null);
  };

  const handleConnect = async (e: React.FormEvent) => {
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
          apiKey,
          apiSecret: apiSecret || undefined,
          endpointUrl: endpointUrl || undefined,
          modelName: modelName || undefined,
        }),
      });
      const data = (await resp.json()) as {
        integration?: IntegrationItem;
        error?: string;
      };
      if (!resp.ok || !data.integration) {
        throw new Error(data.error || "Failed to connect integration.");
      }
      const savedId = editingId;
      setEditingId(null);
      setApiKey("");
      setApiSecret("");
      setTestingId(savedId);
      const testResp = await authFetch("/api/integrations/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: savedId }),
      });
      const testData = (await testResp.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
      };
      setTestingId(null);
      setFeedback({
        type: testData.ok ? "ok" : "error",
        text: testData.message
          ? `${data.integration.name}: ${testData.message}`
          : `${data.integration.name} credentials saved in encrypted server vault.`,
      });
      await Promise.all([loadIntegrations(), loadLogs()]);
      onStatusChanged?.();
    } catch (err) {
      setTestingId(null);
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Connection failed.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDisconnect = async (id: IntegrationProviderId) => {
    setBusyId(id);
    setFeedback(null);
    try {
      const resp = await authFetch("/api/integrations/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = (await resp.json()) as { error?: string };
      if (!resp.ok) throw new Error(data.error || "Failed to disconnect.");
      await Promise.all([loadIntegrations(), loadLogs()]);
      onStatusChanged?.();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Disconnect failed.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleInspectUninstall = async (id: IntegrationProviderId) => {
    setBusyId(id);
    setFeedback(null);
    try {
      const resp = await authFetch(`/api/integrations/${encodeURIComponent(id)}/dependencies`);
      const data = (await resp.json()) as {
        ok?: boolean;
        report?: IntegrationDependencyReport;
        error?: string;
      };
      if (!resp.ok || !data.report) {
        throw new Error(data.error || "Could not inspect integration dependencies.");
      }
      setUninstallConfirm(data.report);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Dependency check failed.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmUninstall = async () => {
    if (!uninstallConfirm) return;
    const id = uninstallConfirm.id;
    setBusyId(id);
    setFeedback(null);
    try {
      const resp = await authFetch("/api/integrations/uninstall", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        clearedLogs?: number;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || "Complete uninstall failed.");
      }
      setUninstallConfirm(null);
      setFeedback({
        type: "ok",
        text: `Uninstalled ${uninstallConfirm.name} completely (${data.clearedLogs ?? 0} log entries removed).`,
      });
      await Promise.all([loadIntegrations(), loadLogs()]);
      onStatusChanged?.();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Complete uninstall failed.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleEnabled = async (item: IntegrationItem) => {
    setBusyId(item.id);
    try {
      await authFetch("/api/integrations/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, enabled: !item.enabled }),
      });
      await Promise.all([loadIntegrations(), loadLogs()]);
      onStatusChanged?.();
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePermission = async (
    item: IntegrationItem,
    permKey: "readData" | "generateContent" | "executeActions"
  ) => {
    const busyKey = `${item.id}:${permKey}`;
    setPermBusyKey(busyKey);
    setFeedback(null);
    try {
      const nextPerms = {
        ...item.permissions,
        [permKey]: !item.permissions[permKey],
      };
      const resp = await authFetch("/api/integrations/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, permissions: nextPerms }),
      });
      const data = (await resp.json()) as { error?: string };
      if (!resp.ok) throw new Error(data.error || "Permission update failed.");
      await loadIntegrations();
      onStatusChanged?.();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Permission update failed.",
      });
    } finally {
      setPermBusyKey(null);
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
      await Promise.all([loadIntegrations(), loadLogs()]);
      const isOk = data.ok ?? data.integration?.lastTestStatus === "ok";
      setFeedback({
        type: isOk ? "ok" : "error",
        text:
          data.message ||
          data.integration?.lastTestMessage ||
          data.error ||
          "Connection check completed.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Connection test failed.",
      });
    } finally {
      setTestingId(null);
    }
  };

  const handleTestAll = async () => {
    setTestingAll(true);
    setFeedback(null);
    try {
      const resp = await authFetch("/api/integrations/test-all", { method: "POST" });
      const data = (await resp.json()) as {
        ok?: boolean;
        checked?: number;
        okCount?: number;
        failedCount?: number;
        integrations?: IntegrationItem[];
        error?: string;
      };
      if (!resp.ok) throw new Error(data.error || "Batch health check failed.");
      if (data.integrations) setItems(data.integrations);
      await loadLogs();
      if ((data.checked ?? 0) === 0) {
        setFeedback({
          type: "ok",
          text: "No active connected plugins to test yet. Connect a provider or add a webhook.",
        });
      } else {
        setFeedback({
          type: (data.failedCount ?? 0) > 0 ? "error" : "ok",
          text: `Checked ${data.checked} active plugin(s): ${data.okCount} healthy, ${data.failedCount} need attention.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Health check failed.",
      });
    } finally {
      setTestingAll(false);
    }
  };

  const handleFetchExchangeSummary = async (exchange: "binance" | "coinex") => {
    setExchangeLoading(true);
    setFeedback(null);
    try {
      const resp = await authFetch(
        `/api/plugins/exchange/${exchange}/summary?symbol=${encodeURIComponent(
          exchangeSymbol.trim() || "BTCUSDT"
        )}`
      );
      const data = (await resp.json()) as ExchangeSummaryData & { error?: string };
      if (!resp.ok) throw new Error(data.error || "Exchange read failed.");
      setExchangeSummary(data);
      await Promise.all([loadIntegrations(), loadLogs()]);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Exchange read failed.",
      });
    } finally {
      setExchangeLoading(false);
    }
  };

  // Custom Plugin Handlers
  const openNewCustomForm = (template?: CustomPluginTemplate) => {
    setEditingCustomId(null);
    setCpName(template?.name ?? "");
    setCpDesc(template?.description ?? "");
    setCpMethod(template?.method ?? "POST");
    setCpEndpoint(template?.endpointPlaceholder ?? "https://");
    setCpAuthType(template?.authType ?? "none");
    setCpHeaderName(template?.headerName ?? "X-Webhook-Secret");
    setCpToken("");
    setCpPayload(template?.defaultPayload ?? '{\n  "event": "aether.ping"\n}');
    setCustomFormOpen(true);
    setFeedback(null);
  };

  const openEditCustomForm = (p: CustomPluginItem) => {
    setEditingCustomId(p.id);
    setCpName(p.name);
    setCpDesc(p.description);
    setCpMethod(p.method);
    setCpEndpoint(p.endpointUrl);
    setCpAuthType(p.authType);
    setCpHeaderName(p.headerName ?? "X-Webhook-Secret");
    setCpToken("");
    setCpPayload(p.defaultPayload || "{}");
    setCustomFormOpen(true);
    setFeedback(null);
  };

  const handleSaveCustomPlugin = async (e: React.FormEvent) => {
    e.preventDefault();
    setCpSaving(true);
    setFeedback(null);
    try {
      const url = editingCustomId
        ? `/api/plugins/custom/${encodeURIComponent(editingCustomId)}`
        : "/api/plugins/custom";
      const resp = await authFetch(url, {
        method: editingCustomId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cpName,
          description: cpDesc,
          method: cpMethod,
          endpointUrl: cpEndpoint,
          authType: cpAuthType,
          headerName: cpAuthType === "header" ? cpHeaderName : undefined,
          token: cpToken || undefined,
          defaultPayload: cpMethod === "GET" ? "{}" : cpPayload,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        plugin?: CustomPluginItem;
        error?: string;
      };
      if (!resp.ok || !data.plugin) {
        throw new Error(data.error || "Could not save custom plugin.");
      }
      setCustomFormOpen(false);
      setEditingCustomId(null);
      setCpToken("");
      setFeedback({
        type: "ok",
        text: `${data.plugin.name} saved securely (tokens encrypted on server).`,
      });
      await Promise.all([loadCustomPlugins(), loadLogs()]);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save custom plugin.",
      });
    } finally {
      setCpSaving(false);
    }
  };

  const handleToggleCustomPlugin = async (p: CustomPluginItem) => {
    setCpBusyId(p.id);
    try {
      await authFetch(`/api/plugins/custom/${encodeURIComponent(p.id)}/toggle`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !p.enabled }),
      });
      await loadCustomPlugins();
    } finally {
      setCpBusyId(null);
    }
  };

  const handleDeleteCustomPlugin = async (p: CustomPluginItem) => {
    setCpBusyId(p.id);
    setFeedback(null);
    try {
      const resp = await authFetch(`/api/plugins/custom/${encodeURIComponent(p.id)}`, {
        method: "DELETE",
      });
      const data = (await resp.json()) as { error?: string };
      if (!resp.ok) throw new Error(data.error || "Delete failed.");
      setFeedback({ type: "ok", text: `Deleted "${p.name}".` });
      await Promise.all([loadCustomPlugins(), loadLogs()]);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Delete failed.",
      });
    } finally {
      setCpBusyId(null);
    }
  };

  const handleRunCustomPlugin = async (p: CustomPluginItem) => {
    setCpBusyId(p.id);
    setCpExpandedRunId(p.id);
    setFeedback(null);
    try {
      const payload = cpRunPayloads[p.id] ?? p.defaultPayload;
      const resp = await authFetch(`/api/plugins/custom/${encodeURIComponent(p.id)}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload: p.method === "GET" ? undefined : payload }),
      });
      const data = (await resp.json()) as CustomPluginRunResult;
      if (data.plugin) {
        setCpRunResults((prev) => ({ ...prev, [p.id]: data }));
      }
      setFeedback({
        type: data.ok ? "ok" : "error",
        text: data.ok
          ? `${p.name} responded HTTP ${data.statusCode ?? 200} in ${data.latencyMs}ms.`
          : data.error || `${p.name} failed.`,
      });
      await Promise.all([loadCustomPlugins(), loadLogs()]);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Plugin run failed.",
      });
    } finally {
      setCpBusyId(null);
    }
  };

  const handleClearLogs = async () => {
    await authFetch("/api/plugins/logs", { method: "DELETE" });
    setLogs([]);
    setFeedback({ type: "ok", text: "Plugin audit logs cleared." });
  };

  const handleRestorePortableConfig = async (file: File | null) => {
    if (!file) return;
    setRestoringConfig(true);
    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText) as unknown;
      const resp = await authFetch("/api/integrations/portable-config/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: parsed }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        restoredCount?: number;
        missingEnvProviders?: Array<{ id: string; requiredEnvVars: string[] }>;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || "Could not restore portable API config.");
      }
      const missingCount = data.missingEnvProviders?.length ?? 0;
      setFeedback({
        type: "ok",
        text: `Restored non-secret config for ${data.restoredCount ?? 0} provider(s). Existing credentials preserved.${
          missingCount > 0
            ? ` Set env secrets for ${missingCount} enabled provider(s) in the new environment.`
            : ""
        }`,
      });
      await Promise.all([loadIntegrations(), loadPortability(), loadLogs()]);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Invalid portable config JSON.",
      });
    } finally {
      setRestoringConfig(false);
    }
  };

  return (
    <div
      className={
        embedded
          ? "flex flex-col text-neutral-100"
          : "flex flex-1 flex-col overflow-y-auto bg-black p-4 sm:p-6 text-neutral-100"
      }
    >
      <div className={embedded ? "w-full space-y-4" : "mx-auto w-full max-w-5xl space-y-4"}>
        {/* Header + Batch Health Check */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-lg sm:text-xl font-semibold text-white">
              Universal API Management Center
            </h1>
            <p className="text-xs text-neutral-400 mt-0.5">
              Encrypted server vault, live API validation, routing policy, and audit logs.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={testingAll}
              onClick={() => void handleTestAll()}
              data-testid="plugins-test-all-btn"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/20 disabled:opacity-50 cursor-pointer"
            >
              {testingAll ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Activity className="h-3.5 w-3.5" />
              )}
              <span>Test All</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("webhooks");
                openNewCustomForm();
              }}
              data-testid="plugins-new-webhook-btn"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Webhook</span>
            </button>
          </div>
        </div>

        {/* Compact Health Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] px-3.5 py-2.5">
            <div className="text-[11px] text-neutral-400">Connected</div>
            <div className="mt-0.5 font-display text-lg font-semibold text-white">
              {stats.connected}
              <span className="text-xs font-normal text-neutral-500"> / {items.length}</span>
            </div>
          </div>
          <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] px-3.5 py-2.5">
            <div className="text-[11px] text-neutral-400">Health</div>
            <div className="mt-0.5 font-display text-lg font-semibold text-emerald-400">
              {stats.healthy} OK
              {stats.issues > 0 && (
                <span className="ml-1.5 text-xs font-medium text-rose-400">
                  {stats.issues} issue{stats.issues > 1 ? "s" : ""}
                </span>
              )}
            </div>
          </div>
          <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] px-3.5 py-2.5">
            <div className="text-[11px] text-neutral-400">Custom Plugins</div>
            <div className="mt-0.5 font-display text-lg font-semibold text-sky-300">
              {stats.customCount}
            </div>
          </div>
          <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] px-3.5 py-2.5">
            <div className="text-[11px] text-neutral-400">Total Calls</div>
            <div className="mt-0.5 font-display text-lg font-semibold text-white">
              {stats.totalCalls}
            </div>
          </div>
        </div>

        {/* Universal AI Routing Mode Selector */}
        <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-white">AI Provider Routing Mode</span>
            <span className="text-[11px] text-neutral-400">
              {UNIVERSAL_MODE_OPTIONS.find((m) => m.id === universalMode)?.shortDesc}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {UNIVERSAL_MODE_OPTIONS.map((opt) => {
              const active = universalMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={savingMode}
                  onClick={() => void handleChangeUniversalMode(opt.id)}
                  data-testid={`api-routing-mode-${opt.id}`}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                    active
                      ? opt.id === "local-only"
                        ? "border border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
                        : "border border-sky-400/60 bg-sky-500/15 text-sky-200"
                      : "border border-neutral-800 bg-black text-neutral-400 hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Portable API Configuration & Migration Safety Card */}
        {portability && (
          <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <ShieldCheck
                  className={`h-4 w-4 shrink-0 ${
                    portability.gemini.configured ? "text-emerald-400" : "text-amber-400"
                  }`}
                />
                <span className="font-medium text-white">
                  Gemini Backend:{" "}
                  <span
                    className={
                      portability.gemini.configured ? "text-emerald-400" : "text-amber-300"
                    }
                  >
                    {portability.gemini.configured
                      ? `Connected via GEMINI_API_KEY${
                          portability.gemini.lastTestStatus === "ok"
                            ? " (Verified)"
                            : ""
                        }`
                      : "Not configured in environment"}
                  </span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="/api/integrations/portable-config"
                  download="aether-api-config.json"
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-neutral-700 bg-black px-2.5 py-1 text-[11px] text-neutral-200 hover:border-neutral-500 cursor-pointer"
                >
                  <Download className="h-3 w-3" />
                  <span>Export Config (No Secrets)</span>
                </a>
                <label className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-neutral-700 bg-black px-2.5 py-1 text-[11px] text-neutral-200 hover:border-neutral-500 cursor-pointer">
                  <Upload className="h-3 w-3" />
                  <span>{restoringConfig ? "Restoring..." : "Restore Config"}</span>
                  <input
                    type="file"
                    accept="application/json"
                    className="hidden"
                    disabled={restoringConfig}
                    onChange={(e) => {
                      void handleRestorePortableConfig(e.target.files?.[0] ?? null);
                      e.target.value = "";
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setPortabilityOpen((v) => !v)}
                  className="inline-flex min-h-[32px] items-center rounded-lg border border-neutral-800 px-2.5 py-1 text-[11px] text-neutral-400 hover:text-white cursor-pointer"
                >
                  {portabilityOpen ? "Hide Guide" : "Migration Guide"}
                </button>
              </div>
            </div>

            {portability.vault.warning && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-[11px] text-amber-200">
                {portability.vault.warning}
              </div>
            )}

            {portability.untestedOrFailingVaultProviders.length > 0 && (
              <div className="rounded-lg border border-neutral-800 bg-black px-3 py-2 text-[11px] text-neutral-300">
                Needs verification:{" "}
                {portability.untestedOrFailingVaultProviders
                  .map(
                    (p) =>
                      `${p.name} (${p.source === "vault" ? "local vault" : "env"}${
                        p.lastTestStatus === "error" ? " — failed last test" : " — untested"
                      })`
                  )
                  .join(", ")}
                . Click Test All or disconnect unused providers.
              </div>
            )}

            {portabilityOpen && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 text-[11px]">
                <div className="rounded-lg border border-neutral-800 bg-black p-3 space-y-1.5">
                  <div className="font-semibold text-emerald-300">Persists Automatically</div>
                  {portability.persistsAutomatically.map((line, i) => (
                    <div key={i} className="text-neutral-300">• {line}</div>
                  ))}
                </div>
                <div className="rounded-lg border border-neutral-800 bg-black p-3 space-y-1.5">
                  <div className="font-semibold text-amber-300">
                    Configure Securely in New Environment
                  </div>
                  {portability.requiresEnvSetup.map((item) => (
                    <div key={item.envVar} className="flex items-start justify-between gap-2 text-neutral-300">
                      <span>
                        <code className="text-white">{item.envVar}</code>
                        {item.required ? " (required)" : " (optional)"} — {item.purpose}
                      </span>
                      <span
                        className={`shrink-0 font-medium ${
                          item.configured ? "text-emerald-400" : "text-neutral-500"
                        }`}
                      >
                        {item.configured ? "Set" : "Unset"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-neutral-800 pb-2">
          {(
            [
              { id: "plugins" as const, label: "All Plugins", icon: Plug },
              {
                id: "workspace" as const,
                label: "Google Workspace & n8n",
                icon: Mail,
              },
              {
                id: "webhooks" as const,
                label: `Webhooks & APIs (${customPlugins.length})`,
                icon: Webhook,
              },
              {
                id: "logs" as const,
                label: `Audit Logs (${logs.length})`,
                icon: ScrollText,
              },
              { id: "market" as const, label: "Market Read-Only", icon: TrendingUp },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                data-testid={`plugins-tab-${tab.id}`}
                className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? "bg-white text-black"
                    : "border border-neutral-800 bg-[#0d0d0f] text-neutral-300 hover:border-neutral-600 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {feedback && (
          <div
            className={`flex items-start justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
              feedback.type === "ok"
                ? "border-emerald-500/35 bg-emerald-950/20 text-emerald-200"
                : "border-rose-500/40 bg-rose-950/30 text-rose-200"
            }`}
          >
            <div className="flex items-start gap-2">
              {feedback.type === "ok" ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 text-rose-400 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Dismiss message"
              className="text-neutral-400 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* TAB 1: Built-in Plugins */}
        {activeTab === "workspace" && (
          <GoogleWorkspacePanel
            customPlugins={customPlugins}
            onRefreshCustomPlugins={loadAll}
            onOpenWebhooksTab={() => setActiveTab("webhooks")}
          />
        )}

        {activeTab === "plugins" && (
          <div className="space-y-3">
            {/* Search + Category Filters */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="flex flex-1 items-center gap-2 rounded-xl border border-neutral-800 bg-[#0d0d0f] px-3 py-2 focus-within:border-neutral-600 transition-colors">
                <Search className="h-3.5 w-3.5 text-neutral-500 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search plugins..."
                  aria-label="Search plugins"
                  className="w-full bg-transparent text-xs text-white placeholder:text-neutral-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {CATEGORY_OPTIONS.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                      categoryFilter === cat.id
                        ? "border border-sky-400/50 bg-sky-500/15 text-sky-200"
                        : "border border-neutral-800 bg-[#0d0d0f] text-neutral-400 hover:text-white"
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {uninstallConfirm && (
              <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-4 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-amber-200">
                    Inspect &amp; Uninstall: {uninstallConfirm.name}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setUninstallConfirm(null)}
                      className="rounded-lg border border-neutral-700 bg-black px-3 py-1 text-neutral-300 hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!uninstallConfirm.safeToUninstall || busyId === uninstallConfirm.id}
                      onClick={() => void handleConfirmUninstall()}
                      className="rounded-lg bg-rose-600 px-3 py-1 font-semibold text-white hover:bg-rose-500 disabled:opacity-40 cursor-pointer"
                    >
                      Confirm Uninstall
                    </button>
                  </div>
                </div>
                <div className="text-neutral-300">
                  Dependent features: {uninstallConfirm.dependentFeatures.join(", ") || "None"}
                </div>
                {uninstallConfirm.warnings.map((w, idx) => (
                  <div key={idx} className="text-amber-300">
                    • {w}
                  </div>
                ))}
              </div>
            )}

            {loading ? (
              <div className="flex items-center gap-2 py-8 text-sm text-neutral-400">
                <Loader2 className="h-4 w-4 animate-spin text-white" />
                <span>Loading plugins...</span>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-8 text-center text-xs text-neutral-400">
                No matching plugins found.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredItems.map((item) => {
                  const isEditing = editingId === item.id;
                  const isTesting = testingId === item.id;
                  const isBusy = busyId === item.id;

                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-3 flex flex-col justify-between"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <Plug className="h-4 w-4 text-neutral-300 shrink-0" />
                              <h2 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                                {item.name}
                              </h2>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-neutral-500">
                              <span className="uppercase">{item.category}</span>
                              {item.modelName && <span>· {item.modelName}</span>}
                              {(item.usageCount ?? 0) > 0 && <span>· {item.usageCount} calls</span>}
                              {item.lastLatencyMs !== undefined && (
                                <span className="text-sky-400">· {item.lastLatencyMs}ms</span>
                              )}
                              {item.docsUrl && (
                                <a
                                  href={item.docsUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-0.5 text-sky-400/80 hover:text-sky-300"
                                >
                                  <span>Docs</span>
                                  <ExternalLink className="h-2.5 w-2.5" />
                                </a>
                              )}
                            </div>
                          </div>

                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-medium whitespace-nowrap border ${
                              isTesting
                                ? "border-sky-500/40 bg-sky-500/10 text-sky-300"
                                : item.connectionStatus === "quota_exceeded"
                                ? "border-amber-500/45 bg-amber-500/15 text-amber-200"
                                : item.connectionStatus === "invalid_credentials" ||
                                  item.connectionStatus === "connection_failed"
                                ? "border-rose-500/35 bg-rose-500/10 text-rose-300"
                                : item.connectionStatus === "disabled" ||
                                  (item.connected && !item.enabled)
                                ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                                : item.connectionStatus === "connected" || item.connected
                                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                : "border-neutral-800 bg-black text-neutral-400"
                            }`}
                          >
                            {isTesting
                              ? "Testing"
                              : item.connectionStatus === "quota_exceeded"
                              ? "Quota Exceeded"
                              : item.connectionStatus === "invalid_credentials"
                              ? "Failed"
                              : item.connectionStatus === "connection_failed"
                              ? "Failed"
                              : item.connectionStatus === "disabled" ||
                                (item.connected && !item.enabled)
                              ? "Disabled"
                              : item.connectionStatus === "connected" || item.connected
                              ? "Connected"
                              : item.id === "gemini" || item.id === "google_search"
                              ? "Config Required"
                              : "Not Connected"}
                          </span>
                        </div>

                        {item.maskedKey && (
                          <div className="rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-[11px] font-mono text-neutral-300 truncate">
                            Key: {item.maskedKey}
                            {item.endpointUrl ? ` · ${item.endpointUrl}` : ""}
                          </div>
                        )}

                        {item.quotaNote && (
                          <div className="text-[11px] text-amber-300">{item.quotaNote}</div>
                        )}

                        {item.lastConnectedAt && (
                          <div className="text-[10px] text-neutral-500">
                            Last connected: {new Date(item.lastConnectedAt).toLocaleString()}
                          </div>
                        )}

                        {item.lastTestMessage && (
                          <div
                            className={`text-[11px] ${
                              item.lastTestStatus === "ok" ? "text-emerald-400" : "text-rose-400"
                            }`}
                          >
                            {item.lastTestMessage}
                          </div>
                        )}

                        {/* Granular Permission Controls */}
                        {item.connected && !isEditing && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <ShieldCheck className="h-3.5 w-3.5 text-neutral-500 mr-0.5" />
                            {(
                              [
                                { key: "readData" as const, label: "Read" },
                                { key: "generateContent" as const, label: "Generate" },
                                { key: "executeActions" as const, label: "Execute" },
                              ] as const
                            ).map((perm) => {
                              const enabled = item.permissions[perm.key];
                              const pBusy = permBusyKey === `${item.id}:${perm.key}`;
                              return (
                                <button
                                  key={perm.key}
                                  type="button"
                                  disabled={pBusy}
                                  onClick={() => void handleTogglePermission(item, perm.key)}
                                  className={`rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                                    enabled
                                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                                      : "border-neutral-800 bg-black text-neutral-500 hover:text-neutral-300"
                                  }`}
                                >
                                  {perm.label}: {enabled ? "On" : "Off"}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {isEditing && !item.managedByServer && (
                        <form
                          onSubmit={handleConnect}
                          className="space-y-2 border-t border-neutral-800 pt-3"
                        >
                          <input
                            type="password"
                            required={
                              item.id !== "opensource_llm" &&
                              item.id !== "custom_api" &&
                              item.id !== "ollama" &&
                              item.id !== "llama_cpp"
                            }
                            value={apiKey}
                            onChange={(e) => setApiKey(e.target.value)}
                            placeholder={
                              item.id === "google_search"
                                ? "Google Custom Search API Key"
                                : item.id === "github" || item.id === "gitlab"
                                ? "Personal Access Token"
                                : item.id === "ollama" ||
                                  item.id === "llama_cpp" ||
                                  item.id === "opensource_llm" ||
                                  item.id === "custom_api"
                                ? "API Key / Bearer Token (optional)"
                                : "API Key / Bearer Token"
                            }
                            className="w-full min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white focus:border-neutral-500 focus:outline-none"
                          />

                          {(item.id === "binance" ||
                            item.id === "coinex" ||
                            item.id === "google_search") && (
                            <input
                              type={item.id === "google_search" ? "text" : "password"}
                              required={item.id === "google_search" && !item.connected}
                              value={apiSecret}
                              onChange={(e) => setApiSecret(e.target.value)}
                              placeholder={
                                item.id === "google_search"
                                  ? "Search Engine ID (CX)"
                                  : "API Secret (Read-Only Recommended)"
                              }
                              className="w-full min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white focus:border-neutral-500 focus:outline-none"
                            />
                          )}

                          {(item.id === "openai" ||
                            item.id === "elevenlabs" ||
                            item.id === "ollama" ||
                            item.id === "llama_cpp" ||
                            item.id === "opensource_llm") && (
                            <input
                              type="text"
                              value={modelName}
                              onChange={(e) => setModelName(e.target.value)}
                              placeholder="Model ID (optional)"
                              className="w-full min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white focus:border-neutral-500 focus:outline-none"
                            />
                          )}

                          {(item.id === "custom_api" ||
                            item.id === "opensource_llm" ||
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
                                  : "https://api.example.com/v1"
                              }
                              className="w-full min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white focus:border-neutral-500 focus:outline-none"
                            />
                          )}

                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="min-h-[36px] rounded-xl border border-neutral-800 px-3 py-1 text-xs text-neutral-300 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={isBusy}
                              className="min-h-[36px] rounded-xl bg-white px-3.5 py-1 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                            >
                              {isBusy ? "Validating..." : "Save & Test"}
                            </button>
                          </div>
                        </form>
                      )}

                      {!isEditing && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-800 pt-2.5">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isTesting || !item.connected}
                              onClick={() => void handleTest(item.id)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-xs font-medium text-neutral-200 hover:border-neutral-600 disabled:opacity-40 cursor-pointer"
                            >
                              {isTesting ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              )}
                              <span>Test</span>
                            </button>

                            {item.connected && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleToggleEnabled(item)}
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-xs text-neutral-300 hover:border-neutral-600 cursor-pointer"
                              >
                                <Power className="h-3.5 w-3.5" />
                                <span>{item.enabled ? "On" : "Off"}</span>
                              </button>
                            )}
                          </div>

                          {item.managedByServer ? (
                            <span className="text-[11px] text-neutral-400">
                              {item.id === "gemini"
                                ? item.connected
                                  ? "Managed by GEMINI_API_KEY secret"
                                  : "Set GEMINI_API_KEY in Secrets"
                                : `Managed by ${item.id.toUpperCase()}_API_KEY secret`}
                            </span>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openConnectForm(item)}
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                              >
                                <KeyRound className="h-3.5 w-3.5" />
                                <span>{item.connected ? "Update" : "Connect"}</span>
                              </button>
                              {item.connected && (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleDisconnect(item.id)}
                                    title="Disconnect"
                                    aria-label={`Disconnect ${item.name}`}
                                    className="inline-flex min-h-[34px] items-center rounded-lg border border-neutral-700 px-2 py-1 text-xs text-neutral-300 hover:bg-neutral-900 cursor-pointer"
                                  >
                                    <Unplug className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleInspectUninstall(item.id)}
                                    title="Inspect & uninstall"
                                    aria-label={`Uninstall ${item.name}`}
                                    className="inline-flex min-h-[34px] items-center rounded-lg border border-rose-500/35 px-2 py-1 text-xs text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: Custom Webhooks & REST Plugins */}
        {activeTab === "webhooks" && (
          <div className="space-y-4">
            {/* Starter Templates */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-neutral-400">
                One-Click Starter Templates
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {templates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => openNewCustomForm(tpl)}
                    className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-3 text-left hover:border-sky-500/50 hover:bg-[#0e131e] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">{tpl.name}</span>
                      <span className="rounded border border-neutral-700 px-1.5 py-0.5 text-[10px] font-mono text-sky-300">
                        {tpl.method}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-neutral-400 leading-snug">
                      {tpl.description}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* Create / Edit Custom Plugin Form */}
            {customFormOpen && (
              <form
                onSubmit={handleSaveCustomPlugin}
                className="rounded-2xl border border-sky-500/40 bg-[#0b1018] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-semibold text-white">
                    {editingCustomId ? "Edit Custom Webhook / API" : "New Custom Webhook / API"}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setCustomFormOpen(false)}
                    className="text-neutral-400 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={cpName}
                    onChange={(e) => setCpName(e.target.value)}
                    placeholder="Plugin name (e.g. My n8n Alert)"
                    className="min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white focus:border-sky-500/60 focus:outline-none"
                  />
                  <select
                    value={cpMethod}
                    onChange={(e) => setCpMethod(e.target.value as CustomPluginMethod)}
                    className="min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white focus:border-sky-500/60 focus:outline-none"
                  >
                    <option value="POST">POST (JSON)</option>
                    <option value="GET">GET</option>
                    <option value="PUT">PUT (JSON)</option>
                  </select>
                </div>

                <input
                  type="url"
                  required
                  value={cpEndpoint}
                  onChange={(e) => setCpEndpoint(e.target.value)}
                  placeholder="https://example.com/webhook"
                  className="w-full min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs font-mono text-white focus:border-sky-500/60 focus:outline-none"
                />

                <input
                  type="text"
                  value={cpDesc}
                  onChange={(e) => setCpDesc(e.target.value)}
                  placeholder="Short description (optional)"
                  className="w-full min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white focus:border-sky-500/60 focus:outline-none"
                />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <select
                    value={cpAuthType}
                    onChange={(e) => setCpAuthType(e.target.value as CustomPluginAuthType)}
                    className="min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white focus:border-sky-500/60 focus:outline-none"
                  >
                    <option value="none">No Auth</option>
                    <option value="bearer">Bearer Token</option>
                    <option value="header">Custom Header</option>
                  </select>

                  {cpAuthType === "header" && (
                    <input
                      type="text"
                      required
                      value={cpHeaderName}
                      onChange={(e) => setCpHeaderName(e.target.value)}
                      placeholder="Header name (e.g. X-API-Key)"
                      className="min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs font-mono text-white focus:border-sky-500/60 focus:outline-none"
                    />
                  )}

                  {cpAuthType !== "none" && (
                    <input
                      type="password"
                      value={cpToken}
                      onChange={(e) => setCpToken(e.target.value)}
                      placeholder={
                        editingCustomId ? "Leave blank to keep saved token" : "Secret token"
                      }
                      className={`min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white focus:border-sky-500/60 focus:outline-none ${
                        cpAuthType === "bearer" ? "sm:col-span-2" : ""
                      }`}
                    />
                  )}
                </div>

                {cpMethod !== "GET" && (
                  <div>
                    <label className="block text-[11px] text-neutral-400 mb-1">
                      Default JSON Payload
                    </label>
                    <textarea
                      rows={4}
                      value={cpPayload}
                      onChange={(e) => setCpPayload(e.target.value)}
                      className="w-full rounded-xl border border-neutral-800 bg-black p-2.5 text-xs font-mono text-white focus:border-sky-500/60 focus:outline-none"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-neutral-400">
                    HTTPS only · private hosts &amp; redirects blocked · tokens encrypted on server.
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCustomFormOpen(false)}
                      className="min-h-[36px] rounded-xl border border-neutral-800 px-3 py-1 text-xs text-neutral-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={cpSaving}
                      className="min-h-[36px] rounded-xl bg-white px-4 py-1 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
                    >
                      {cpSaving ? "Saving..." : editingCustomId ? "Update Plugin" : "Create Plugin"}
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Saved Custom Plugins List */}
            {customPlugins.length === 0 && !customFormOpen ? (
              <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-8 text-center space-y-2">
                <Webhook className="h-6 w-6 text-neutral-500 mx-auto" />
                <div className="text-sm font-medium text-white">No custom webhooks yet</div>
                <p className="text-xs text-neutral-400">
                  Pick a starter template above to connect n8n, Discord, Slack, Make, Telegram, or any HTTPS API.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {customPlugins.map((p) => {
                  const isBusy = cpBusyId === p.id;
                  const lastRun = cpRunResults[p.id];
                  const isExpanded = cpExpandedRunId === p.id;

                  return (
                    <div
                      key={p.id}
                      className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded border border-sky-500/35 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-sky-300">
                              {p.method}
                            </span>
                            <h3 className="font-display text-sm font-semibold text-white">
                              {p.name}
                            </h3>
                            <span
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] ${
                                !p.enabled
                                  ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                                  : p.lastStatus === "ok"
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                  : p.lastStatus === "error" || p.lastStatus === "blocked"
                                  ? "border-rose-500/35 bg-rose-500/10 text-rose-300"
                                  : "border-neutral-800 bg-black text-neutral-400"
                              }`}
                            >
                              {!p.enabled
                                ? "Disabled"
                                : p.lastStatus === "ok"
                                ? `OK${p.lastStatusCode ? ` ${p.lastStatusCode}` : ""}`
                                : p.lastStatus === "blocked"
                                ? "Blocked"
                                : p.lastStatus === "error"
                                ? "Error"
                                : "Ready"}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] font-mono text-neutral-400 truncate">
                            {p.endpointUrl}
                          </div>
                          {p.description && (
                            <p className="mt-0.5 text-[11px] text-neutral-500">{p.description}</p>
                          )}
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-neutral-500">
                            <span>{p.runCount} runs</span>
                            {p.lastLatencyMs !== undefined && (
                              <span className="text-sky-400">· {p.lastLatencyMs}ms</span>
                            )}
                            {p.maskedToken && <span>· Auth: {p.maskedToken}</span>}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy || !p.enabled}
                            onClick={() => void handleRunCustomPlugin(p)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            )}
                            <span>Run</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setCpExpandedRunId(isExpanded ? null : p.id)}
                            className="min-h-[34px] rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-xs text-neutral-300 hover:border-neutral-600 cursor-pointer"
                          >
                            Console
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleCustomPlugin(p)}
                            title={p.enabled ? "Disable" : "Enable"}
                            className="inline-flex min-h-[34px] items-center rounded-lg border border-neutral-800 bg-black px-2 py-1 text-xs text-neutral-300 hover:border-neutral-600 cursor-pointer"
                          >
                            <Power className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openEditCustomForm(p)}
                            title="Edit"
                            className="inline-flex min-h-[34px] items-center rounded-lg border border-neutral-800 bg-black px-2 py-1 text-xs text-neutral-300 hover:border-neutral-600 cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDeleteCustomPlugin(p)}
                            title="Delete"
                            className="inline-flex min-h-[34px] items-center rounded-lg border border-rose-500/35 px-2 py-1 text-xs text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="space-y-2 border-t border-neutral-800 pt-3">
                          {p.method !== "GET" && (
                            <textarea
                              rows={3}
                              value={cpRunPayloads[p.id] ?? p.defaultPayload}
                              onChange={(e) =>
                                setCpRunPayloads((prev) => ({
                                  ...prev,
                                  [p.id]: e.target.value,
                                }))
                              }
                              className="w-full rounded-xl border border-neutral-800 bg-black p-2.5 text-xs font-mono text-white focus:border-sky-500/60 focus:outline-none"
                            />
                          )}
                          {lastRun && (
                            <div className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1.5 text-[11px]">
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={
                                    lastRun.ok
                                      ? "font-semibold text-emerald-400"
                                      : "font-semibold text-rose-400"
                                  }
                                >
                                  {lastRun.ok
                                    ? `HTTP ${lastRun.statusCode} OK`
                                    : lastRun.error || "Run failed"}
                                </span>
                                <span className="font-mono text-neutral-400">
                                  {lastRun.latencyMs}ms
                                </span>
                              </div>
                              {lastRun.preview && (
                                <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono text-neutral-300">
                                  {lastRun.preview}
                                </pre>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Live Audit Logs */}
        {activeTab === "logs" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-1 min-w-[200px] items-center gap-2 rounded-xl border border-neutral-800 bg-[#0d0d0f] px-3 py-2">
                <Search className="h-3.5 w-3.5 text-neutral-500 shrink-0" />
                <input
                  type="text"
                  value={logQuery}
                  onChange={(e) => setLogQuery(e.target.value)}
                  placeholder="Filter logs..."
                  className="w-full bg-transparent text-xs text-white placeholder:text-neutral-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5">
                {(["all", "ok", "error", "blocked"] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setLogFilter(status)}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium capitalize cursor-pointer ${
                      logFilter === status
                        ? "border-sky-400/50 bg-sky-500/15 text-sky-200"
                        : "border-neutral-800 bg-[#0d0d0f] text-neutral-400 hover:text-white"
                    }`}
                  >
                    {status}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => void loadLogs()}
                  title="Refresh logs"
                  className="inline-flex min-h-[34px] items-center rounded-lg border border-neutral-800 bg-[#0d0d0f] px-2.5 py-1 text-neutral-300 hover:text-white cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleClearLogs()}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-500/35 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear</span>
                </button>
              </div>
            </div>

            {filteredLogs.length === 0 ? (
              <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-8 text-center text-xs text-neutral-400">
                No plugin activity logs yet.
              </div>
            ) : (
              <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] divide-y divide-neutral-800 overflow-hidden">
                {filteredLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-start justify-between gap-2 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                            entry.status === "ok"
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                              : entry.status === "blocked"
                              ? "border-amber-500/35 bg-amber-500/10 text-amber-300"
                              : "border-rose-500/35 bg-rose-500/10 text-rose-300"
                          }`}
                        >
                          {entry.status}
                        </span>
                        <span className="font-mono text-white">{entry.providerId}</span>
                        <span className="text-neutral-500">{entry.action}</span>
                      </div>
                      <p className="text-neutral-300 break-words">{entry.message}</p>
                    </div>
                    <div className="shrink-0 text-right font-mono text-[10px] text-neutral-500">
                      {entry.latencyMs !== undefined && (
                        <div className="text-sky-400">{entry.latencyMs}ms</div>
                      )}
                      <div>{new Date(entry.timestamp).toLocaleTimeString()}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: Read-Only Market Data */}
        {activeTab === "market" && (
          <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-sm sm:text-base font-semibold text-white flex items-center gap-2">
                <TrendingUp className="h-4 w-4 shrink-0" />
                <span>Read-Only Market &amp; Balance Inspector (Binance / CoinEx)</span>
              </h2>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={exchangeSymbol}
                  onChange={(e) => setExchangeSymbol(e.target.value.toUpperCase())}
                  placeholder="BTCUSDT"
                  className="w-28 min-h-[38px] rounded-xl border border-neutral-800 bg-black px-2.5 py-1.5 text-xs font-mono text-white focus:border-neutral-600 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={exchangeLoading}
                  onClick={() => void handleFetchExchangeSummary("binance")}
                  className="min-h-[38px] rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                >
                  Binance Read
                </button>
                <button
                  type="button"
                  disabled={exchangeLoading}
                  onClick={() => void handleFetchExchangeSummary("coinex")}
                  className="min-h-[38px] rounded-xl border border-neutral-700 bg-black px-3 py-1.5 text-xs font-medium text-white hover:border-neutral-500 disabled:opacity-40 cursor-pointer"
                >
                  CoinEx Read
                </button>
              </div>
            </div>

            {exchangeSummary && (
              <div className="rounded-xl border border-neutral-800 bg-black p-3.5 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-white uppercase">
                    {exchangeSummary.exchange} · {exchangeSummary.symbol} (READ-ONLY)
                  </span>
                  {exchangeSummary.price && (
                    <span className="font-mono text-white">
                      ${exchangeSummary.price}{" "}
                      {exchangeSummary.priceChangePercent && (
                        <span
                          className={
                            Number(exchangeSummary.priceChangePercent) >= 0
                              ? "text-emerald-400"
                              : "text-rose-400"
                          }
                        >
                          ({exchangeSummary.priceChangePercent}%)
                        </span>
                      )}
                    </span>
                  )}
                </div>
                {exchangeSummary.balances && exchangeSummary.balances.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                    {exchangeSummary.balances.map((b) => (
                      <div
                        key={b.asset}
                        className="rounded-lg border border-neutral-800 bg-[#0d0d0f] px-2.5 py-1.5 font-mono text-[11px]"
                      >
                        <span className="text-white font-semibold">{b.asset}:</span>{" "}
                        <span className="text-neutral-300">{b.free}</span>
                      </div>
                    ))}
                  </div>
                )}
                {exchangeSummary.warning && (
                  <div className="text-[11px] text-neutral-400">{exchangeSummary.warning}</div>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
};
