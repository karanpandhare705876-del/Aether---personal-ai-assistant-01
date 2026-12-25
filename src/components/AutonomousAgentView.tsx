import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  FileCode2,
  FolderPlus,
  History,
  Loader2,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import { getAuthHeaders } from "../utils/apiClient";
import { buildSandboxedPreviewHtml, LiveWebPreview } from "./ide/LiveWebPreview";
import { AgentCoreIcon } from "./AgentCoreIcon";

type AgentRunMode = "build" | "upgrade" | "fix" | "test";

interface AgentStatus {
  emergencyStop: boolean;
  codingBrainAvailable: boolean;
  codingBrainLabel: string;
  offlinePolicy: boolean;
  tools: string[];
  recentRunCount: number;
  pendingApprovalCount: number;
}

interface AgentStep {
  id: string;
  phase: "plan" | "inspect" | "edit" | "verify" | "fix" | "approval" | "done";
  round: number;
  tool?: string;
  title: string;
  detail: string;
  ok: boolean;
  durationMs?: number;
}

interface AgentApproval {
  id: string;
  runId: string;
  projectId: string;
  tool: "delete_file" | "install_note";
  targetPath?: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
}

interface AgentRun {
  id: string;
  projectId: string;
  instruction: string;
  runMode?: AgentRunMode;
  status: "completed" | "needs_approval" | "failed" | "stopped";
  usedOnlineModel: boolean;
  modelLabel: string;
  snapshotId: string;
  roundsUsed: number;
  maxIterations: number;
  summary: string;
  plan: string[];
  steps: AgentStep[];
  appliedChanges: Array<{ path: string; action: "created" | "updated" | "deleted"; bytes: number }>;
  pendingApprovals: AgentApproval[];
  qualityScore?: number;
  qualityNotes?: string[];
  diagnosticsResult?: { ok: boolean } | null;
  testResult?: { ok: boolean } | null;
  previewUrl: string;
  exportZipUrl: string;
  createdAt: number;
  durationMs: number;
}

interface IdeProjectLite {
  id: string;
  name: string;
  files: Array<{ path: string; type: "file" | "folder" }>;
}

const RUN_MODES: Array<{ id: AgentRunMode; label: string; hint: string }> = [
  { id: "build", label: "Build", hint: "Create a new app, game, or feature" },
  { id: "upgrade", label: "Upgrade", hint: "Enhance existing project files" },
  { id: "fix", label: "Fix", hint: "Diagnose & repair errors" },
  { id: "test", label: "Tests", hint: "Add & run verification tests" },
];

const QUICK_PROMPTS: Array<{ label: string; prompt: string; mode: AgentRunMode }> = [
  {
    label: "Space Shooter",
    mode: "build",
    prompt: "Build a playable 2D space shooter arcade game with touch controls",
  },
  {
    label: "Neon Snake",
    mode: "build",
    prompt: "Build a playable Neon Snake game with touch D-pad and high score",
  },
  {
    label: "Tic-Tac-Toe AI",
    mode: "build",
    prompt: "Build a Tic-Tac-Toe game with unbeatable minimax AI and 2-player mode",
  },
  {
    label: "Focus Timer",
    mode: "build",
    prompt: "Build a Pomodoro focus timer app with 25/5/15 modes and session log",
  },
  {
    label: "Budget Tracker",
    mode: "build",
    prompt: "Build a dark-mode budget and expense tracker app with balance summary",
  },
  {
    label: "Calculator",
    mode: "build",
    prompt: "Build a safe calculator web app with recursive math parser",
  },
  {
    label: "Task Manager",
    mode: "build",
    prompt: "Build a dark-mode task manager todo app with localStorage",
  },
  {
    label: "Python Module",
    mode: "build",
    prompt: "Create a Python data analyzer module with unit tests",
  },
];

export interface AutonomousAgentViewProps {
  onOpenInIde?: (projectId: string) => void;
}

function makeClientRunId(): string {
  return `arun-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const AutonomousAgentView: React.FC<AutonomousAgentViewProps> = ({ onOpenInIde }) => {
  const [status, setStatus] = useState<AgentStatus | null>(null);
  const [projects, setProjects] = useState<IdeProjectLite[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [runMode, setRunMode] = useState<AgentRunMode>("build");
  const [instruction, setInstruction] = useState("");
  const [maxIterations, setMaxIterations] = useState(3);
  const [running, setRunning] = useState(false);
  const [activeClientRunId, setActiveClientRunId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [activeRun, setActiveRun] = useState<AgentRun | null>(null);
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [previewSrcDoc, setPreviewSrcDoc] = useState("");
  const [previewEntryLabel, setPreviewEntryLabel] = useState("");
  const [previewKey, setPreviewKey] = useState(0);
  const [previewErrors, setPreviewErrors] = useState<string[]>([]);
  const [mobileTab, setMobileTab] = useState<"agent" | "preview">("agent");

  // Inline file inspector state
  const [inspectedPath, setInspectedPath] = useState<string | null>(null);
  const [inspectedContent, setInspectedContent] = useState<string>("");
  const [inspectedLoading, setInspectedLoading] = useState(false);
  const [copiedFile, setCopiedFile] = useState(false);

  const loadWorkspace = useCallback(async () => {
    try {
      const [sRes, pRes, rRes] = await Promise.all([
        fetch("/api/agent/status", { headers: getAuthHeaders() }),
        fetch("/api/ide/projects", { headers: getAuthHeaders() }),
        fetch("/api/agent/runs?limit=20", { headers: getAuthHeaders() }),
      ]);
      if (sRes.ok) {
        const sData = (await sRes.json()) as { status?: AgentStatus };
        if (sData.status) setStatus(sData.status);
      }
      if (pRes.ok) {
        const pData = (await pRes.json()) as { projects?: IdeProjectLite[] };
        setProjects(pData.projects || []);
      }
      if (rRes.ok) {
        const rData = (await rRes.json()) as { runs?: AgentRun[] };
        const list = rData.runs || [];
        setRuns(list);
        setActiveRun((prev) => prev || list[0] || null);
      }
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const loadPreviewForProject = useCallback(async (projectId: string) => {
    if (!projectId) {
      setPreviewSrcDoc("");
      setPreviewEntryLabel("");
      return;
    }
    try {
      const pRes = await fetch("/api/ide/projects", { headers: getAuthHeaders() });
      if (!pRes.ok) return;
      const pData = (await pRes.json()) as { projects?: IdeProjectLite[] };
      const proj = (pData.projects || []).find((p) => p.id === projectId);
      const filePaths = (proj?.files || []).filter((f) => f.type === "file").map((f) => f.path);
      const entry =
        filePaths.find((p) => p === "index.html") || filePaths.find((p) => p.endsWith(".html"));
      if (!entry) {
        setPreviewSrcDoc("");
        setPreviewEntryLabel("");
        return;
      }
      const built = await buildSandboxedPreviewHtml({
        entryPath: entry,
        availableFilePaths: filePaths,
        readFile: async (rel) => {
          const r = await fetch(
            `/api/ide/projects/${encodeURIComponent(projectId)}/files?path=${encodeURIComponent(rel)}`,
            { headers: getAuthHeaders() }
          );
          if (!r.ok) return null;
          const d = (await r.json()) as { file?: { content?: string } };
          return typeof d.file?.content === "string" ? d.file.content : null;
        },
      });
      if (built) {
        setPreviewSrcDoc(built.html);
        setPreviewEntryLabel(built.label);
        setPreviewKey((k) => k + 1);
      }
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    if (activeRun?.projectId) {
      void loadPreviewForProject(activeRun.projectId);
    }
  }, [activeRun?.id, activeRun?.projectId, loadPreviewForProject]);

  const inspectFile = async (projectId: string, relPath: string) => {
    setInspectedPath(relPath);
    setInspectedLoading(true);
    setInspectedContent("");
    setCopiedFile(false);
    try {
      const r = await fetch(
        `/api/ide/projects/${encodeURIComponent(projectId)}/files?path=${encodeURIComponent(relPath)}`,
        { headers: getAuthHeaders() }
      );
      if (!r.ok) throw new Error("Could not read file.");
      const d = (await r.json()) as { file?: { content?: string } };
      setInspectedContent(typeof d.file?.content === "string" ? d.file.content : "");
    } catch {
      setInspectedContent("// Could not load file contents.");
    } finally {
      setInspectedLoading(false);
    }
  };

  const handleRunAgent = async (
    overrideInstruction?: string,
    runtimeErrors?: string[],
    overrideMode?: AgentRunMode
  ) => {
    const goal = (overrideInstruction ?? instruction).trim();
    if (!goal) {
      setError("Write what app, game, or fix you want the agent to build.");
      return;
    }
    const clientRunId = makeClientRunId();
    const effectiveMode: AgentRunMode = runtimeErrors?.length ? "fix" : overrideMode ?? runMode;
    setRunning(true);
    setActiveClientRunId(clientRunId);
    setError(null);
    setNotice(null);
    setInspectedPath(null);
    try {
      const endpoint = runtimeErrors?.length ? "/api/agent/fix-errors" : "/api/agent/run";
      const body = runtimeErrors?.length
        ? {
            projectId: activeRun?.projectId || selectedProjectId,
            errors: runtimeErrors,
            instruction: goal,
          }
        : {
            projectId: selectedProjectId || undefined,
            instruction: goal,
            runMode: effectiveMode,
            clientRunId,
            maxIterations,
            createProjectIfMissing: true,
          };
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify(body),
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string; run?: AgentRun };
      if (!resp.ok || !data.ok || !data.run) {
        throw new Error(data.error || "Coding Agent run failed.");
      }
      setActiveRun(data.run);
      setSelectedProjectId(data.run.projectId);
      setRuns((prev) => [data.run!, ...prev.filter((r) => r.id !== data.run!.id)].slice(0, 20));
      if (!overrideInstruction) setInstruction("");
      await loadWorkspace();
      await loadPreviewForProject(data.run.projectId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not run agent.");
    } finally {
      setRunning(false);
      setActiveClientRunId(null);
    }
  };

  const handleCancelRun = async () => {
    try {
      await fetch("/api/agent/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify({ runId: activeClientRunId || undefined }),
      });
      setNotice("Stop signal sent. Agent will halt cleanly after the current step.");
    } catch {
      // ignore
    }
  };

  const handleApproval = async (approval: AgentApproval, decision: "approve" | "reject") => {
    try {
      const resp = await fetch("/api/agent/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify({ runId: approval.runId, approvalId: approval.id, decision }),
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string; run?: AgentRun };
      if (!resp.ok || !data.ok || !data.run) throw new Error(data.error || "Approval action failed.");
      setActiveRun(data.run);
      setRuns((prev) => prev.map((r) => (r.id === data.run!.id ? data.run! : r)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Approval failed.");
    }
  };

  const handleRollback = async () => {
    if (!activeRun?.snapshotId || !activeRun.projectId) return;
    setError(null);
    try {
      const resp = await fetch(
        `/api/ide/projects/${encodeURIComponent(activeRun.projectId)}/rollback`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", ...getAuthHeaders() },
          body: JSON.stringify({ snapshotId: activeRun.snapshotId }),
        }
      );
      if (!resp.ok) throw new Error("Rollback failed.");
      setNotice(`Rolled back '${activeRun.projectId}' to snapshot ${activeRun.snapshotId}.`);
      await loadPreviewForProject(activeRun.projectId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rollback snapshot.");
    }
  };

  const handleDeleteRun = async (runId: string) => {
    try {
      await fetch(`/api/agent/runs/${encodeURIComponent(runId)}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      setRuns((prev) => {
        const next = prev.filter((r) => r.id !== runId);
        if (activeRun?.id === runId) {
          setActiveRun(next[0] || null);
          setInspectedPath(null);
        }
        return next;
      });
    } catch {
      // non-fatal
    }
  };

  const handleClearHistory = async () => {
    try {
      await fetch("/api/agent/runs", { method: "DELETE", headers: getAuthHeaders() });
      setRuns([]);
      setActiveRun(null);
      setInspectedPath(null);
      setNotice("Cleared agent run history.");
    } catch {
      // non-fatal
    }
  };

  const scoreTone =
    (activeRun?.qualityScore ?? 0) >= 90
      ? "border-emerald-500/40 bg-emerald-950/40 text-emerald-200"
      : (activeRun?.qualityScore ?? 0) >= 60
      ? "border-amber-500/40 bg-amber-950/40 text-amber-200"
      : "border-rose-500/40 bg-rose-950/40 text-rose-200";

  return (
    <div className="flex flex-1 min-h-0 flex-col bg-black text-neutral-100 overflow-hidden">
      {/* Compact Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#09090b] px-3 sm:px-5 py-2.5 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-400/35 bg-[#041022] shadow-[0_0_16px_rgba(56,189,248,0.18)] shrink-0">
            <AgentCoreIcon className="h-7 w-7" animated={false} />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-white truncate">Autonomous Coding Agent</h2>
            <p className="text-[11px] text-neutral-400 truncate">
              {status
                ? `${status.codingBrainLabel} · ${status.tools.length} tools`
                : "Loading agent status..."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {typeof activeRun?.qualityScore === "number" && (
            <span className={`hidden sm:inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold ${scoreTone}`}>
              <span>Quality {activeRun.qualityScore}/100</span>
            </span>
          )}
          <div className="flex lg:hidden rounded-lg border border-white/12 bg-black p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setMobileTab("agent")}
              className={`rounded-md px-2.5 py-1 cursor-pointer ${
                mobileTab === "agent" ? "bg-cyan-600 text-white" : "text-neutral-400"
              }`}
            >
              Agent
            </button>
            <button
              type="button"
              onClick={() => setMobileTab("preview")}
              className={`rounded-md px-2.5 py-1 cursor-pointer ${
                mobileTab === "preview" ? "bg-cyan-600 text-white" : "text-neutral-400"
              }`}
            >
              Preview{previewErrors.length > 0 ? ` (${previewErrors.length})` : ""}
            </button>
          </div>
          <span className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-2 py-1 text-[10px] text-emerald-300">
            <ShieldCheck className="h-3 w-3" />
            <span>Sandboxed</span>
          </span>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex flex-1 min-h-0 flex-col lg:flex-row overflow-hidden">
        {/* Left: Prompt, Controls, Timeline, File Inspector & Approvals */}
        <div
          className={`${
            mobileTab === "agent" ? "flex" : "hidden"
          } lg:flex flex-1 lg:max-w-[52%] min-h-0 flex-col border-r border-white/10 aether-scroll-panel p-3 sm:p-4 space-y-3`}
        >
          {status?.emergencyStop && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>Emergency Stop is active. Autonomous edits are paused.</span>
            </div>
          )}

          {/* Upgraded Composer Card */}
          <div className="rounded-2xl border border-white/12 bg-[#0b0e14] p-3 space-y-2.5">
            {/* Run Mode Bar */}
            <div className="grid grid-cols-4 gap-1 rounded-xl border border-white/10 bg-black p-1">
              {RUN_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  title={m.hint}
                  onClick={() => setRunMode(m.id)}
                  className={`rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    runMode === m.id
                      ? "bg-cyan-500/20 text-cyan-200 border border-cyan-400/50"
                      : "text-neutral-400 hover:text-white border border-transparent"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <select
                value={selectedProjectId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedProjectId(id);
                  setInspectedPath(null);
                  if (id) void loadPreviewForProject(id);
                }}
                aria-label="Target project workspace"
                className="flex-1 min-w-[160px] rounded-lg border border-white/15 bg-black px-2.5 py-1.5 text-neutral-200"
              >
                <option value="">+ Auto-create new project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.id})
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-1.5 text-neutral-400">
                <span>Loops:</span>
                <select
                  value={maxIterations}
                  onChange={(e) => setMaxIterations(Number(e.target.value))}
                  className="rounded-lg border border-white/15 bg-black px-2 py-1 text-neutral-200"
                >
                  <option value={1}>1</option>
                  <option value={2}>2</option>
                  <option value={3}>3</option>
                </select>
              </label>
            </div>

            <textarea
              rows={3}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !running && !status?.emergencyStop) {
                  e.preventDefault();
                  void handleRunAgent();
                }
              }}
              placeholder="Example: Build a playable Neon Snake game with touch controls... (Ctrl+Enter to run)"
              aria-label="Coding agent goal"
              className="w-full resize-none rounded-xl border border-white/12 bg-black px-3 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-cyan-400/60 focus:outline-none"
            />

            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => {
                    setRunMode(q.mode);
                    setInstruction(q.prompt);
                  }}
                  className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] text-neutral-300 hover:border-cyan-400/50 hover:text-white cursor-pointer"
                >
                  {q.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-0.5">
              {running && (
                <button
                  type="button"
                  data-testid="agent-cancel-btn"
                  onClick={() => void handleCancelRun()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-900/50 cursor-pointer"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>Stop</span>
                </button>
              )}
              <button
                type="button"
                data-testid="agent-run-btn"
                disabled={running || status?.emergencyStop}
                onClick={() => void handleRunAgent()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-black hover:bg-cyan-400 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                <span>
                  {running
                    ? "Running Loop..."
                    : runMode === "upgrade"
                    ? "Upgrade & Test"
                    : runMode === "fix"
                    ? "Diagnose & Fix"
                    : runMode === "test"
                    ? "Add & Run Tests"
                    : "Plan, Build & Test"}
                </span>
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          {notice && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-cyan-500/35 bg-cyan-950/30 px-3 py-2 text-xs text-cyan-100">
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice(null)} className="text-cyan-300 hover:text-white cursor-pointer">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {previewErrors.length > 0 && activeRun && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
              <span>Live preview reported {previewErrors.length} runtime error(s).</span>
              <button
                type="button"
                disabled={running}
                onClick={() =>
                  void handleRunAgent("Fix these runtime errors reported by live preview.", previewErrors, "fix")
                }
                className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-amber-400 cursor-pointer"
              >
                <Wrench className="h-3 w-3" />
                <span>Auto-Fix Errors</span>
              </button>
            </div>
          )}

          {/* Active Run Summary, Quality Score, File Inspector & Trace */}
          {activeRun && (
            <div className="rounded-2xl border border-white/12 bg-[#09090b] p-3 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-white">
                    {activeRun.status === "completed" ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    ) : activeRun.status === "needs_approval" ? (
                      <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                    ) : (
                      <XCircle className="h-4 w-4 text-rose-400 shrink-0" />
                    )}
                    <span className="truncate">{activeRun.projectId}</span>
                    {activeRun.runMode && (
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-neutral-300">
                        {activeRun.runMode}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-neutral-300">{activeRun.summary}</p>
                  <p className="mt-0.5 text-[10px] text-neutral-500">
                    {activeRun.modelLabel} · {activeRun.roundsUsed}/{activeRun.maxIterations} round(s) · {activeRun.durationMs} ms
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeRun.status === "failed" && (
                    <button
                      type="button"
                      disabled={running}
                      onClick={() =>
                        void handleRunAgent("Fix failing diagnostics and unit tests.", [], "fix")
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-amber-400 cursor-pointer"
                    >
                      <Wrench className="h-3 w-3" />
                      <span>Fix</span>
                    </button>
                  )}
                  {onOpenInIde && (
                    <button
                      type="button"
                      onClick={() => onOpenInIde(activeRun.projectId)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-neutral-200 hover:border-cyan-400/60 cursor-pointer"
                    >
                      <Code2 className="h-3 w-3" />
                      <span>IDE</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleRollback()}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-neutral-200 hover:border-amber-400/60 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Rollback</span>
                  </button>
                  <a
                    href={activeRun.exportZipUrl}
                    download
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-neutral-200 hover:border-cyan-400/60"
                  >
                    <Download className="h-3 w-3" />
                    <span>ZIP</span>
                  </a>
                </div>
              </div>

              {/* Quality Score Breakdown */}
              {typeof activeRun.qualityScore === "number" && activeRun.qualityNotes && (
                <div className={`rounded-xl border px-3 py-2 text-[11px] space-y-1 ${scoreTone}`}>
                  <div className="flex items-center justify-between font-semibold">
                    <span>Verification Quality Score</span>
                    <span>{activeRun.qualityScore}/100</span>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] opacity-90">
                    {activeRun.qualityNotes.map((n) => (
                      <span key={n}>{n}</span>
                    ))}
                  </div>
                </div>
              )}

              {/* Pending Approvals */}
              {activeRun.pendingApprovals.filter((a) => a.status === "pending").map((appr) => (
                <div
                  key={appr.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-950/30 p-2.5 text-xs"
                >
                  <div className="text-amber-100">
                    <strong>Approval Needed:</strong> {appr.reason}
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleApproval(appr, "approve")}
                      className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-500 cursor-pointer"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleApproval(appr, "reject")}
                      className="rounded-lg border border-white/20 px-2.5 py-1 text-[11px] text-neutral-200 hover:bg-white/10 cursor-pointer"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}

              {/* Changed Files Inspector */}
              {activeRun.appliedChanges.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-neutral-400">
                    <FileCode2 className="h-3 w-3 text-cyan-400" />
                    <span>Changed Files ({activeRun.appliedChanges.length}) — tap to inspect</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeRun.appliedChanges.map((ch, idx) => (
                      <button
                        key={`${ch.path}-${idx}`}
                        type="button"
                        onClick={() => void inspectFile(activeRun.projectId, ch.path)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-mono cursor-pointer ${
                          inspectedPath === ch.path
                            ? "border-cyan-400 bg-cyan-500/15 text-cyan-200"
                            : "border-white/12 bg-black text-neutral-300 hover:border-cyan-400/50"
                        }`}
                      >
                        <span
                          className={
                            ch.action === "created"
                              ? "text-emerald-400"
                              : ch.action === "deleted"
                              ? "text-rose-400"
                              : "text-amber-300"
                          }
                        >
                          {ch.action === "created" ? "+" : ch.action === "deleted" ? "−" : "~"}
                        </span>
                        <span>{ch.path}</span>
                      </button>
                    ))}
                  </div>
                  {inspectedPath && (
                    <div className="rounded-xl border border-white/12 bg-black overflow-hidden">
                      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#0d111a] px-2.5 py-1.5 text-[10px]">
                        <span className="font-mono text-cyan-300 truncate">{inspectedPath}</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(inspectedContent);
                              setCopiedFile(true);
                              setTimeout(() => setCopiedFile(false), 1500);
                            }}
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-neutral-300 hover:text-white cursor-pointer"
                          >
                            {copiedFile ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                            <span>{copiedFile ? "Copied" : "Copy"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setInspectedPath(null)}
                            className="text-neutral-400 hover:text-white cursor-pointer"
                            aria-label="Close file viewer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                      {inspectedLoading ? (
                        <div className="p-3 text-[11px] text-neutral-400 flex items-center gap-2">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Loading file...</span>
                        </div>
                      ) : (
                        <pre className="max-h-[220px] overflow-auto p-2.5 text-[10px] leading-relaxed font-mono text-neutral-200 whitespace-pre">
                          {inspectedContent}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Step-by-step Execution Trace */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-neutral-400">
                  <Sparkles className="h-3 w-3 text-cyan-400" />
                  <span>Execution Trace ({activeRun.steps.length} steps)</span>
                </div>
                <div className="space-y-1.5 max-h-[260px] aether-scroll-panel pr-1">
                  {activeRun.steps.map((s) => (
                    <div
                      key={s.id}
                      className="rounded-xl border border-white/8 bg-black px-2.5 py-2 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={s.ok ? "font-medium text-neutral-100" : "font-medium text-amber-300"}>
                          [{s.phase.toUpperCase()} · R{s.round}] {s.title}
                        </span>
                        {typeof s.durationMs === "number" && (
                          <span className="text-[10px] text-neutral-500">{s.durationMs}ms</span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[10px] text-neutral-400 whitespace-pre-wrap break-words">
                        {s.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Recent Run History */}
          {runs.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-neutral-400">
                <span className="inline-flex items-center gap-1.5">
                  <History className="h-3 w-3" />
                  <span>Recent Runs ({runs.length})</span>
                </span>
                <button
                  type="button"
                  onClick={() => void handleClearHistory()}
                  className="text-[10px] text-neutral-500 hover:text-rose-300 cursor-pointer"
                >
                  Clear all
                </button>
              </div>
              <div className="space-y-1">
                {runs.slice(0, 8).map((r) => (
                  <div
                    key={r.id}
                    className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] ${
                      activeRun?.id === r.id
                        ? "border-cyan-400/50 bg-cyan-500/10 text-white"
                        : "border-white/8 bg-[#09090b] text-neutral-300 hover:border-white/20"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveRun(r);
                        setSelectedProjectId(r.projectId);
                        setInspectedPath(null);
                      }}
                      className="flex flex-1 min-w-0 items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <span className="truncate">{r.instruction}</span>
                      <span className="text-[10px] text-neutral-500 shrink-0">
                        {typeof r.qualityScore === "number" ? `${r.qualityScore}% · ` : ""}
                        {r.status}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteRun(r.id)}
                      aria-label="Delete run record"
                      className="p-0.5 text-neutral-500 hover:text-rose-300 cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!activeRun && runs.length === 0 && (
            <div className="rounded-2xl border border-dashed border-white/15 p-5 text-center text-xs text-neutral-400 space-y-1.5">
              <FolderPlus className="h-6 w-6 mx-auto text-cyan-400/70" />
              <p className="text-neutral-200 font-medium">Ready to plan, code, run &amp; test</p>
              <p>Pick a quick template above or describe any app, game, or script to build inside the sandbox.</p>
            </div>
          )}
        </div>

        {/* Right: Sandboxed Live Preview with Runtime Error Capture */}
        <div
          className={`${
            mobileTab === "preview" ? "flex" : "hidden"
          } lg:flex flex-1 min-h-0 flex-col bg-[#050811] overflow-hidden`}
        >
          {previewSrcDoc ? (
            <LiveWebPreview
              projectId={activeRun?.projectId || "agent-preview"}
              previewKey={previewKey}
              srcDoc={previewSrcDoc}
              entryLabel={previewEntryLabel}
              onReload={() => {
                if (activeRun?.projectId) void loadPreviewForProject(activeRun.projectId);
              }}
              onConsoleErrorsChange={setPreviewErrors}
            />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-neutral-400 space-y-2">
              <Code2 className="h-7 w-7 text-neutral-600" />
              <p>Run the agent on a web app or game prompt to see the live sandboxed preview here.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
