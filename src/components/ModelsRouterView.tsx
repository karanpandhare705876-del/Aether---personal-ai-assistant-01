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
} from "lucide-react";
import {
  AiChatProviderId,
  IntegrationItem,
  IntegrationProviderId,
  ModelRouterPreference,
  RoutedModelCandidate,
} from "../types/aether";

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
  "opensource_llm",
];

const DEFAULT_ENDPOINTS: Partial<Record<AiChatProviderId, string>> = {
  openai: "https://api.openai.com/v1",
  openrouter: "https://openrouter.ai/api/v1",
  groq: "https://api.groq.com/openai/v1",
  mistral: "https://api.mistral.ai/v1",
  deepseek: "https://api.deepseek.com/v1",
  ollama: "http://127.0.0.1:11434",
};

export const ModelsRouterView: React.FC<ModelsRouterViewProps> = ({
  routerPref,
  onUpdateRouterPref,
  onStatusChanged,
}) => {
  const [integrations, setIntegrations] = useState<IntegrationItem[]>([]);
  const [candidates, setCandidates] = useState<RoutedModelCandidate[]>([]);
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

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [intResp, routerResp] = await Promise.all([
        fetch("/api/integrations"),
        fetch("/api/models/router"),
      ]);
      if (intResp.ok) {
        const d = (await intResp.json()) as { integrations?: IntegrationItem[] };
        setIntegrations(d.integrations ?? []);
      }
      if (routerResp.ok) {
        const r = (await routerResp.json()) as { models?: RoutedModelCandidate[] };
        setCandidates(r.models ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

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
      const resp = await fetch("/api/integrations/connect", {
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
      const resp = await fetch("/api/integrations/test", {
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
      const resp = await fetch(`/api/models/list/${id}`);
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
      const resp = await fetch("/api/integrations/toggle", {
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

  const handleDeleteConnection = async (item: IntegrationItem) => {
    setBusyId(item.id);
    setFeedback(null);
    try {
      const resp = await fetch("/api/integrations/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      });
      const data = (await resp.json()) as { error?: string };
      if (!resp.ok) throw new Error(data.error || "Could not remove provider.");
      if (routerPref.provider === item.id) {
        onUpdateRouterPref({ mode: "auto", speedBias: routerPref.speedBias ?? "balanced" });
      }
      setFeedback({ type: "ok", text: `Removed saved credentials for ${item.name}.` });
      await loadData();
      onStatusChanged?.();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Delete failed.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleApplyModelSelection = async (
    id: IntegrationProviderId,
    chosenModel: string
  ) => {
    const item = integrations.find((x) => x.id === id);
    if (!item || !chosenModel.trim()) return;
    await fetch("/api/integrations/permissions", {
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

          {routerPref.mode === "auto" ? (
            <div className="flex flex-wrap items-center gap-2 pt-1">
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
                            !item.connected
                          }
                          value={apiKey}
                          onChange={(e) => setApiKey(e.target.value)}
                          placeholder={
                            item.id === "ollama"
                              ? "Optional bearer token (leave blank for local Ollama)"
                              : item.connected
                              ? "Enter new API key (or leave blank to keep current)"
                              : "API Key / Bearer Token"
                          }
                          className="w-full min-h-[40px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white focus:border-neutral-500 focus:outline-none"
                        />
                      )}

                      {(item.id === "opensource_llm" || item.id === "custom_api" || item.id === "ollama") && (
                        <input
                          type="url"
                          required
                          value={endpointUrl}
                          onChange={(e) => setEndpointUrl(e.target.value)}
                          placeholder={
                            item.id === "ollama"
                              ? "http://127.0.0.1:11434"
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
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDeleteConnection(item)}
                                title="Delete connection"
                                aria-label={`Delete ${item.name} key`}
                                className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-rose-500/35 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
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
