import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Cpu, Plug, RefreshCw, ShieldCheck } from "lucide-react";
import { getAuthHeaders } from "../utils/apiClient";
import { useSelfEngineMode } from "../utils/selfEngineMode";
import { IntegrationsView } from "./IntegrationsView";

interface ProviderStatusItem {
  id: string;
  name: string;
  category: "image" | "3d" | "audio" | "video";
  mode: "cloud-ai" | "procedural-local";
  available: boolean;
  configuredReason: string;
  supportedTasks: string[];
  exportFormats?: string[];
  estimatedCostUsdPerCall: number;
}

interface CreativeUsageSummary {
  totalJobs: number;
  imageJobs: number;
  threeDJobs: number;
  cloudJobs: number;
  proceduralJobs: number;
  failedJobs: number;
  estimatedTotalCostUsd: number;
  updatedAt: number;
}

interface CreativeJobSummary {
  id: string;
  kind: string;
  status: string;
  progress: number;
  stage: string;
  providerUsed?: string;
  modelUsed?: string;
  error?: string;
  createdAt: number;
  updatedAt: number;
}

interface CreativeProvidersViewProps {
  onStatusChanged: () => void;
}

export const CreativeProvidersView: React.FC<CreativeProvidersViewProps> = ({
  onStatusChanged,
}) => {
  const [subTab, setSubTab] = useState<"status" | "vault">("status");
  const [categoryFilter, setCategoryFilter] = useState<"all" | "image" | "3d" | "audio" | "video">("all");
  const [providers, setProviders] = useState<ProviderStatusItem[]>([]);
  const [usage, setUsage] = useState<CreativeUsageSummary | null>(null);
  const [jobs, setJobs] = useState<CreativeJobSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [selfEngineMode, setSelfEngineMode] = useSelfEngineMode();

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [pr, jr] = await Promise.all([
        fetch("/api/creative/providers", { headers: getAuthHeaders() }),
        fetch("/api/creative/jobs", { headers: getAuthHeaders() }),
      ]);
      if (pr.ok) {
        const pd = (await pr.json()) as {
          providers?: ProviderStatusItem[];
          usage?: CreativeUsageSummary;
        };
        setProviders(pd.providers ?? []);
        setUsage(pd.usage ?? null);
      }
      if (jr.ok) {
        const jd = (await jr.json()) as { jobs?: CreativeJobSummary[] };
        setJobs(jd.jobs ?? []);
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredProviders = useMemo(() => {
    if (categoryFilter === "all") return providers;
    return providers.filter((p) => p.category === categoryFilter);
  }, [categoryFilter, providers]);

  const handleCancelJob = async (id: string) => {
    await fetch(`/api/creative/jobs/${encodeURIComponent(id)}/cancel`, {
      method: "POST",
      headers: getAuthHeaders(),
    }).catch(() => {});
    void loadAll();
  };

  return (
    <div
      data-testid="creative-providers-view"
      className="flex flex-1 flex-col overflow-y-auto bg-black p-4 sm:p-6 text-neutral-100"
    >
      <div className="mx-auto w-full max-w-6xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-semibold text-white">
              Providers
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm text-neutral-400">
              Live availability for image, 3D, audio, video, and AI providers. API keys stay encrypted server-side.
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-white/12 bg-[#0b0e14] p-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setSubTab("status");
                void loadAll();
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium cursor-pointer ${
                subTab === "status" ? "bg-white text-black" : "text-neutral-300 hover:text-white"
              }`}
            >
              <Cpu className="h-3.5 w-3.5" />
              <span>Capabilities &amp; Jobs</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab("vault")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium cursor-pointer ${
                subTab === "vault" ? "bg-white text-black" : "text-neutral-300 hover:text-white"
              }`}
            >
              <Plug className="h-3.5 w-3.5" />
              <span>Manage API Keys</span>
            </button>
          </div>
        </div>

        {subTab === "vault" ? (
          <IntegrationsView
            embedded
            onStatusChanged={() => {
              onStatusChanged();
              void loadAll();
            }}
          />
        ) : (
          <div className="space-y-5">
            {/* Summary Metrics + Routing Mode */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-2xl border border-white/10 bg-[#0b0e14] p-4">
                <div className="text-neutral-400">Total Generations</div>
                <div className="mt-1 text-2xl font-semibold text-white">
                  {usage?.totalJobs ?? 0}
                </div>
                <div className="text-[11px] text-neutral-500">
                  Cloud: {usage?.cloudJobs ?? 0} · Local: {usage?.proceduralJobs ?? 0}
                </div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#0b0e14] p-4">
                <div className="text-neutral-400">Estimated Cost</div>
                <div className="mt-1 text-2xl font-semibold text-white">
                  ${(usage?.estimatedTotalCostUsd ?? 0).toFixed(4)}
                </div>
                <div className="text-[11px] text-neutral-500">Tracked per cloud call</div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#0b0e14] p-4">
                <div className="text-neutral-400 mb-1.5">Fallback Routing Mode</div>
                <select
                  value={selfEngineMode}
                  onChange={(e) => setSelfEngineMode(e.target.value as typeof selfEngineMode)}
                  className="w-full rounded-lg border border-white/15 bg-black px-2.5 py-1.5 text-xs text-white cursor-pointer"
                >
                  <option value="local-first">Local-First (Default)</option>
                  <option value="local-only">No-API Only (Offline)</option>
                  <option value="api-preferred">API Preferred</option>
                  <option value="cloud-preferred">Cloud Preferred</option>
                  <option value="hybrid-auto">Hybrid Auto</option>
                </select>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#0b0e14] p-4 flex flex-col justify-between">
                <div className="flex items-center gap-1.5 text-neutral-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Server-Side Vault</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSubTab("vault")}
                  className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                >
                  <Plug className="h-3.5 w-3.5" />
                  <span>Add / Test Keys</span>
                </button>
              </div>
            </div>

            {/* Category Filter Chips + Refresh */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5 text-xs">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "image", label: "Image" },
                    { id: "3d", label: "3D" },
                    { id: "audio", label: "Audio & Voice" },
                    { id: "video", label: "Video" },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategoryFilter(c.id)}
                    className={`rounded-lg border px-3 py-1.5 font-medium cursor-pointer ${
                      categoryFilter === c.id
                        ? "border-white/50 bg-white text-black"
                        : "border-white/12 bg-[#0b0e14] text-neutral-300 hover:text-white"
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => void loadAll()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-neutral-200 hover:bg-white/10 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                <span>Refresh</span>
              </button>
            </div>

            {/* Provider Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredProviders.map((p) => {
                const isVideoUnintegrated = p.id === "video-external";
                return (
                  <div
                    key={p.id}
                    className="rounded-2xl border border-white/10 bg-[#0b0e14] p-4 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-white">{p.name}</div>
                        <div className="mt-0.5 text-[10px] font-mono uppercase text-neutral-500">
                          {p.category} · {p.mode === "procedural-local" ? "On-device / Local" : "Cloud API"}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-mono border ${
                          p.available
                            ? p.mode === "procedural-local"
                              ? "bg-sky-950/70 text-sky-200 border-sky-500/35"
                              : "bg-emerald-950/70 text-emerald-200 border-emerald-500/35"
                            : isVideoUnintegrated
                            ? "bg-rose-950/60 text-rose-200 border-rose-500/35"
                            : "bg-amber-950/60 text-amber-200 border-amber-500/35"
                        }`}
                      >
                        {p.available
                          ? p.mode === "procedural-local"
                            ? "LOCAL READY"
                            : "CONFIGURED"
                          : isVideoUnintegrated
                          ? "NOT INTEGRATED"
                          : "KEY REQUIRED"}
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-300 leading-relaxed">
                      {p.configuredReason}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] font-mono text-neutral-500 border-t border-white/8">
                      <span>Tasks: {p.supportedTasks.join(", ")}</span>
                      <span>
                        {p.exportFormats?.length ? `Formats: ${p.exportFormats.join("/")} · ` : ""}
                        {p.estimatedCostUsdPerCall > 0
                          ? `Est. $${p.estimatedCostUsdPerCall.toFixed(3)}/call`
                          : "Free local"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Background Generation Jobs */}
            <div className="rounded-2xl border border-white/10 bg-[#0b0e14] p-4 space-y-2.5">
              <h2 className="text-sm font-semibold text-white">
                Background Jobs ({jobs.length})
              </h2>
              {jobs.length === 0 ? (
                <div className="text-xs text-neutral-500">
                  No generation jobs recorded yet.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {jobs.slice(0, 20).map((j) => (
                    <div
                      key={j.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-white">{j.kind}</span>
                        <span className="mx-2 text-neutral-600">·</span>
                        <span className="text-neutral-300">{j.stage}</span>
                        {j.error && (
                          <div className="text-[11px] text-rose-300 truncate">{j.error}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] text-sky-300">
                          {j.status.toUpperCase()} {j.progress}%
                        </span>
                        {(j.status === "queued" || j.status === "running") && (
                          <button
                            type="button"
                            onClick={() => void handleCancelJob(j.id)}
                            className="rounded px-2 py-0.5 text-[10px] bg-rose-950 text-rose-200 hover:bg-rose-800 cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
