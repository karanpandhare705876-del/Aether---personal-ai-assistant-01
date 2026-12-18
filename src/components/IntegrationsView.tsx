import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plug,
  CheckCircle2,
  AlertCircle,
  Loader2,
  KeyRound,
  Unplug,
  Power,
  Search,
  TrendingUp,
  Trash2,
} from "lucide-react";
import {
  IntegrationItem,
  IntegrationProviderId,
} from "../types/aether";
import { authFetch } from "../utils/apiClient";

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

export const IntegrationsView: React.FC<IntegrationsViewProps> = ({
  onStatusChanged,
}) => {
  const [items, setItems] = useState<IntegrationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  const [editingId, setEditingId] = useState<IntegrationProviderId | null>(null);
  const [testingId, setTestingId] = useState<IntegrationProviderId | null>(null);
  const [busyId, setBusyId] = useState<IntegrationProviderId | null>(null);

  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [endpointUrl, setEndpointUrl] = useState("");
  const [modelName, setModelName] = useState("");
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const [exchangeSymbol, setExchangeSymbol] = useState("BTCUSDT");
  const [exchangeSummary, setExchangeSummary] = useState<ExchangeSummaryData | null>(null);
  const [exchangeLoading, setExchangeLoading] = useState(false);
  const [uninstallConfirm, setUninstallConfirm] = useState<IntegrationDependencyReport | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const intResp = await authFetch("/api/integrations");
      if (intResp.ok) {
        const data = (await intResp.json()) as { integrations?: IntegrationItem[] };
        setItems(data.integrations ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
    );
  }, [items, searchQuery]);

  const showExchangeInspector = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      "binance".includes(q) ||
      "coinex".includes(q) ||
      "market".includes(q) ||
      "balance".includes(q) ||
      "exchange".includes(q)
    );
  }, [searchQuery]);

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
      setEditingId(null);
      setApiKey("");
      setApiSecret("");
      setFeedback({
        type: "ok",
        text: `${data.integration.name} credentials saved in encrypted server vault.`,
      });
      await loadAll();
      onStatusChanged?.();
    } catch (err) {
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
      await loadAll();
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
        text: `Uninstalled ${uninstallConfirm.name} completely (credentials, endpoint config, and ${data.clearedLogs ?? 0} log entries removed; unrelated user data preserved).`,
      });
      await loadAll();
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
      await loadAll();
      onStatusChanged?.();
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
      await loadAll();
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

  const handleFetchExchangeSummary = async (exchange: "binance" | "coinex") => {
    setExchangeLoading(true);
    setFeedback(null);
    try {
      const resp = await fetch(
        `/api/plugins/exchange/${exchange}/summary?symbol=${encodeURIComponent(
          exchangeSymbol.trim() || "BTCUSDT"
        )}`
      );
      const data = (await resp.json()) as ExchangeSummaryData & { error?: string };
      if (!resp.ok) throw new Error(data.error || "Exchange read failed.");
      setExchangeSummary(data);
      await loadAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Exchange read failed.",
      });
    } finally {
      setExchangeLoading(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-black p-4 sm:p-8 text-neutral-100">
      <div className="mx-auto w-full max-w-5xl space-y-4">
        <h1 className="font-display text-xl font-semibold text-white">
          Plugins &amp; Integrations Ecosystem
        </h1>

        {/* Sticky Search Bar (matches chatbot search bar design) */}
        <div className="sticky top-0 z-10 -mx-1 bg-black/95 px-1 py-1.5 backdrop-blur-sm">
          <div className="flex items-center gap-2 rounded-xl border border-neutral-800 bg-black px-3 py-2 focus-within:border-neutral-600 transition-colors">
            <Search className="h-3.5 w-3.5 text-neutral-500 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search..."
              aria-label="Search..."
              className="w-full bg-transparent text-xs text-white placeholder:text-neutral-500 focus:outline-none"
            />
          </div>
        </div>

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

        {uninstallConfirm && (
          <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-4 space-y-3 text-xs">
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
                  Confirm Full Uninstall
                </button>
              </div>
            </div>
            <div className="text-neutral-300">
              Dependent subsystems: {uninstallConfirm.dependentFeatures.join(", ") || "None"}
            </div>
            {uninstallConfirm.warnings.map((w, idx) => (
              <div key={idx} className="text-amber-300">
                • {w}
              </div>
            ))}
            <div className="text-neutral-400">
              Removes encrypted API keys, endpoint config, and provider logs while preserving your conversations, memory, and workspace files.
            </div>
          </div>
        )}

        {/* Read-Only Crypto Exchange Summary Panel */}
        {showExchangeInspector && (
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredItems.map((item) => {
              const isEditing = editingId === item.id;
              const isTesting = testingId === item.id;
              const isBusy = busyId === item.id;

              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4 flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Plug className="h-4 w-4 text-neutral-300 shrink-0" />
                        <h2 className="font-display text-base font-semibold text-white">
                          {item.name}
                        </h2>
                      </div>

                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-medium whitespace-nowrap border ${
                          item.connectionStatus === "invalid_credentials" ||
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
                        {item.connectionStatus === "invalid_credentials"
                          ? "Invalid Credentials"
                          : item.connectionStatus === "connection_failed"
                          ? "Connection Failed"
                          : item.connectionStatus === "disabled" ||
                            (item.connected && !item.enabled)
                          ? "Disabled"
                          : item.connectionStatus === "connected" || item.connected
                          ? "Connected"
                          : "Missing Credentials"}
                      </span>
                    </div>

                    {item.statusDetail &&
                      item.connectionStatus !== "connected" &&
                      item.statusDetail !== item.lastTestMessage && (
                        <div className="text-[11px] text-neutral-400">
                          {item.statusDetail}
                        </div>
                      )}

                    {item.maskedKey && (
                      <div className="rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs font-mono text-neutral-300">
                        Key: {item.maskedKey}
                        {item.endpointUrl ? ` · ${item.endpointUrl}` : ""}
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
                        {item.lastLatencyMs !== undefined ? ` (${item.lastLatencyMs}ms)` : ""}
                      </div>
                    )}
                  </div>

                      {isEditing && !item.managedByServer && (
                        <form
                          onSubmit={handleConnect}
                          className="space-y-2.5 border-t border-neutral-800 pt-3"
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
                            className="w-full min-h-[40px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white focus:border-neutral-500 focus:outline-none"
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
                                  ? "Search Engine ID (CX) — Programmable Search Engine"
                                  : "API Secret (Read-Only Recommended)"
                              }
                              className="w-full min-h-[40px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white focus:border-neutral-500 focus:outline-none"
                            />
                          )}

                          {item.id === "google_search" && (
                            <p className="text-[11px] text-neutral-400">
                              Uses official Google Custom Search JSON API (requires Google Cloud API Key + CX, or server GOOGLE_SEARCH_API_KEY / GOOGLE_SEARCH_CX).
                            </p>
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
                              placeholder={
                                item.id === "ollama"
                                  ? "Ollama model tag (e.g. llama3.2, qwen2.5-coder)"
                                  : item.id === "llama_cpp"
                                  ? "GGUF alias / model ID (e.g. local-gguf)"
                                  : "Model ID (optional)"
                              }
                              className="w-full min-h-[40px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white focus:border-neutral-500 focus:outline-none"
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
                              className="w-full min-h-[40px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white focus:border-neutral-500 focus:outline-none"
                            />
                          )}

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
                      )}

                      {!isEditing && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-800 pt-3">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isTesting || !item.connected}
                              onClick={() => void handleTest(item.id)}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs font-medium text-neutral-200 hover:border-neutral-600 disabled:opacity-40 cursor-pointer"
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
                                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-neutral-800 bg-black px-2.5 py-1.5 text-xs text-neutral-300 hover:border-neutral-600 cursor-pointer"
                              >
                                <Power className="h-3.5 w-3.5" />
                                <span>{item.enabled ? "On" : "Off"}</span>
                              </button>
                            )}
                          </div>

                          {item.managedByServer ? (
                            <span className="text-[11px] text-neutral-400">
                              {item.connected
                                ? "Managed via server environment"
                                : "Set GEMINI_API_KEY in server environment"}
                            </span>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openConnectForm(item)}
                                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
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
                                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-neutral-700 px-2.5 py-1.5 text-xs text-neutral-300 hover:bg-neutral-900 cursor-pointer"
                                  >
                                    <Unplug className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleInspectUninstall(item.id)}
                                    title="Inspect dependencies & completely uninstall"
                                    aria-label={`Uninstall ${item.name}`}
                                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-rose-500/35 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    <span>Uninstall</span>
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
    </div>
  );
};
