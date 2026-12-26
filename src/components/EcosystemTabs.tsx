import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Bot,
  Code2,
  Database,
  Download,
  Eye,
  GitBranch,
  Image as ImageIcon,
  Loader2,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
  Wrench,
} from "lucide-react";
import { authFetch } from "../utils/apiClient";

interface SpecialistDef {
  id: string;
  name: string;
  role: string;
  capabilities: string[];
  permissions: string[];
  engineBinding: string;
  requiresApprovalFor: string[];
}

interface SpecialistRouteResult {
  prompt: string;
  initiatedBy: "aether" | "aeris";
  primary: string;
  collaborators: string[];
  rationale: string;
  engineRoute: string;
  requiresApproval: boolean;
  routedAt: number;
}

interface SpecialistHistoryItem extends SpecialistRouteResult {
  id: string;
  status: string;
  summary: string;
}

interface CodingEngineCatalogItem {
  id: string;
  name: string;
  repository: string;
  license: string;
  language: string;
  status: "active_builtin" | "optional_external" | "license_rejected";
  estimatedSizeLabel: string;
  note: string;
  missingPrerequisites: string[];
}

interface RepoArchReport {
  ok: boolean;
  rootName: string;
  fileCount: number;
  directoryCount: number;
  totalBytes: number;
  languages: Record<string, number>;
  topDirectories: string[];
  packageName?: string;
  dependenciesCount: number;
  devDependenciesCount: number;
  frameworksDetected: string[];
  testFilesCount: number;
  error?: string;
}

interface GitStatusInfo {
  ok: boolean;
  isRepo: boolean;
  branch?: string;
  modified: string[];
  created: string[];
  deleted: string[];
  untracked: string[];
  recentCommits: Array<{ hash: string; date: string; message: string }>;
  error?: string;
}

interface CommonTabProps {
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export const AgentsOrchestratorTab: React.FC<CommonTabProps> = ({ onError, onNotice }) => {
  const [specialists, setSpecialists] = useState<SpecialistDef[]>([]);
  const [history, setHistory] = useState<SpecialistHistoryItem[]>([]);
  const [prompt, setPrompt] = useState("");
  const [initiatedBy, setInitiatedBy] = useState<"aether" | "aeris">("aether");
  const [lastDecision, setLastDecision] = useState<SpecialistRouteResult | null>(null);
  const [lastExecSummary, setLastExecSummary] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [specRes, histRes] = await Promise.all([
        authFetch("/api/agents/specialists"),
        authFetch("/api/agents/history?limit=25"),
      ]);
      const specData = (await specRes.json()) as { specialists?: SpecialistDef[] };
      const histData = (await histRes.json()) as { history?: SpecialistHistoryItem[] };
      setSpecialists(Array.isArray(specData.specialists) ? specData.specialists : []);
      setHistory(Array.isArray(histData.history) ? histData.history : []);
    } catch {
      onError("Could not load specialist agents registry.");
    }
  }, [onError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleTestRoute = async () => {
    const clean = prompt.trim();
    if (!clean) return;
    setBusy(true);
    onError("");
    try {
      const resp = await authFetch("/api/agents/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: clean, initiatedBy, parallel: true }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        route?: SpecialistRouteResult;
        primaryResult?: { specialistId: string; status: string; summary: string };
        collaboratorResults?: Array<{ specialistId: string; status: string; summary: string }>;
        totalDurationMs?: number;
        error?: string;
      };
      if (data.route) setLastDecision(data.route);
      if (data.primaryResult) {
        const lines = [
          `[${data.primaryResult.specialistId} · ${data.primaryResult.status}] ${data.primaryResult.summary}`,
          ...(data.collaboratorResults || []).map(
            (c) => `  ↳ [${c.specialistId} · ${c.status}] ${c.summary}`
          ),
          `Total pipeline time: ${data.totalDurationMs ?? 0}ms`,
        ];
        setLastExecSummary(lines.join("\n"));
      }
      setPrompt("");
      onNotice(data.ok ? "Multi-agent pipeline executed & verified!" : "Pipeline completed with notices.");
      await loadData();
    } catch {
      onError("Network error executing specialist pipeline.");
    } finally {
      setBusy(false);
    }
  };

  const handleRunSingle = async (specialistId: string) => {
    setBusy(true);
    onError("");
    try {
      const resp = await authFetch("/api/agents/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ specialistId, initiatedBy, prompt: prompt.trim() || "" }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        run?: { specialistId: string; status: string; summary: string; durationMs: number };
        error?: string;
      };
      if (data.run) {
        setLastExecSummary(
          `[${data.run.specialistId} · ${data.run.status} · ${data.run.durationMs}ms]\n${data.run.summary}`
        );
        onNotice(`${data.run.specialistId} executed (${data.run.status}).`);
      } else {
        onError(data.error || "Execution failed.");
      }
      await loadData();
    } catch {
      onError("Network error executing specialist.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-white">
            <Bot className="h-4 w-4 text-sky-400" />
            <span>Multi-Agent Specialist Router (Shared Central Brain)</span>
          </div>
          <span className="rounded border border-emerald-500/35 px-1.5 py-0.5 text-[9px] font-mono text-emerald-300">
            {specialists.length} Specialists Active
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Initiating persona"
            value={initiatedBy}
            onChange={(e) => setInitiatedBy(e.target.value as "aether" | "aeris")}
            className="rounded-lg border border-neutral-700 bg-black px-2 py-1.5 text-[11px] text-neutral-200"
          >
            <option value="aether">AETHER</option>
            <option value="aeris">AERIS</option>
          </select>
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleTestRoute();
            }}
            placeholder='e.g. "Analyze repo architecture and check git status" or "Research HTTP status codes"'
            className="flex-1 min-w-[200px] rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-white placeholder:text-neutral-500"
          />
          <button
            type="button"
            disabled={busy || !prompt.trim()}
            onClick={() => void handleTestRoute()}
            className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 font-semibold text-black disabled:opacity-50 cursor-pointer"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            <span>Execute Pipeline</span>
          </button>
        </div>

        {lastDecision && (
          <div className="rounded-lg border border-sky-500/35 bg-sky-950/20 p-2.5 text-[10px] space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-sky-300">
                [{lastDecision.initiatedBy.toUpperCase()} → {lastDecision.primary}]
              </span>
              {lastDecision.collaborators.length > 0 && (
                <span className="text-neutral-300">
                  + {lastDecision.collaborators.join(", ")}
                </span>
              )}
              <span className="rounded border border-neutral-700 px-1 py-0.5 font-mono text-neutral-300">
                route: {lastDecision.engineRoute}
              </span>
              {lastDecision.requiresApproval && (
                <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 px-1.5 py-0.5 text-amber-200">
                  <ShieldAlert className="h-2.5 w-2.5" /> Approval Gate
                </span>
              )}
            </div>
            <div className="text-neutral-300">{lastDecision.rationale}</div>
          </div>
        )}

        {lastExecSummary && (
          <pre className="max-h-36 overflow-auto whitespace-pre-wrap rounded-lg border border-emerald-500/30 bg-black p-2 font-mono text-[10px] text-emerald-200">
            {lastExecSummary}
          </pre>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {specialists.map((sp) => (
          <div
            key={sp.id}
            className="rounded-xl border border-neutral-800 bg-black/55 p-3 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-white">{sp.name}</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRunSingle(sp.id)}
                className="rounded border border-sky-500/40 bg-sky-950/30 px-2 py-0.5 text-[9px] font-mono text-sky-200 hover:bg-sky-900/40 disabled:opacity-50 cursor-pointer"
              >
                Run Tool
              </button>
            </div>
            <div className="text-[10px] text-neutral-300">{sp.role}</div>
            <div className="text-[9px] font-mono text-sky-300/90 truncate">{sp.engineBinding}</div>
            <div className="flex flex-wrap gap-1 pt-0.5">
              {sp.capabilities.slice(0, 4).map((cap) => (
                <span
                  key={cap}
                  className="rounded border border-neutral-800 bg-neutral-950 px-1.5 py-0.5 text-[9px] text-neutral-400"
                >
                  {cap}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      {history.length > 0 && (
        <div className="space-y-1.5">
          <div className="font-semibold text-white">Recent Routing Audit ({history.length})</div>
          <div className="max-h-44 overflow-y-auto space-y-1">
            {history.map((item) => (
              <div
                key={item.id}
                className="rounded border border-neutral-800 bg-black/45 px-2.5 py-1.5 text-[10px]"
              >
                <span className="font-mono text-sky-300">[{item.initiatedBy.toUpperCase()}]</span>{" "}
                <span className={item.status === "blocked" ? "text-amber-300" : "text-emerald-300"}>
                  {item.status}
                </span>{" "}
                <span className="text-neutral-200">{item.summary}</span>
                <div className="text-neutral-500 truncate">{item.prompt}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const CodingGitManagerTab: React.FC<CommonTabProps> = ({ onError, onNotice }) => {
  const [repo, setRepo] = useState<RepoArchReport | null>(null);
  const [gitStatus, setGitStatus] = useState<GitStatusInfo | null>(null);
  const [gitDiff, setGitDiff] = useState<string>("");
  const [catalog, setCatalog] = useState<CodingEngineCatalogItem[]>([]);
  const [loading, setLoading] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [repoRes, gitRes, diffRes, catRes] = await Promise.all([
        authFetch("/api/coding/repo-analysis"),
        authFetch("/api/coding/git-status"),
        authFetch("/api/coding/git-diff"),
        authFetch("/api/coding/catalog"),
      ]);
      const repoData = (await repoRes.json()) as RepoArchReport;
      const gitData = (await gitRes.json()) as GitStatusInfo;
      const diffData = (await diffRes.json()) as { diff?: string };
      const catData = (await catRes.json()) as { catalog?: CodingEngineCatalogItem[] };
      setRepo(repoData);
      setGitStatus(gitData);
      setGitDiff(diffData.diff || "");
      setCatalog(Array.isArray(catData.catalog) ? catData.catalog : []);
    } catch {
      onError("Could not load repository & Git status.");
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 font-semibold text-white">
          <Code2 className="h-4 w-4 text-sky-400" />
          <span>Unified Coding Agent & Local Git Manager</span>
        </div>
        <button
          type="button"
          onClick={() => {
            void loadAll();
            onNotice("Refreshed repository analysis and Git status.");
          }}
          className="inline-flex items-center gap-1 rounded border border-neutral-700 bg-black px-2 py-1 text-[10px] text-neutral-200 cursor-pointer"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {repo && repo.ok && (
        <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            <div className="rounded border border-neutral-800 bg-black/50 p-2">
              <div className="text-sm font-semibold text-white">{repo.fileCount}</div>
              <div className="text-[10px] text-neutral-400">Source Files</div>
            </div>
            <div className="rounded border border-neutral-800 bg-black/50 p-2">
              <div className="text-sm font-semibold text-sky-300">{repo.directoryCount}</div>
              <div className="text-[10px] text-neutral-400">Directories</div>
            </div>
            <div className="rounded border border-neutral-800 bg-black/50 p-2">
              <div className="text-sm font-semibold text-emerald-300">{repo.testFilesCount}</div>
              <div className="text-[10px] text-neutral-400">Test Files</div>
            </div>
            <div className="rounded border border-neutral-800 bg-black/50 p-2">
              <div className="text-sm font-semibold text-violet-300">
                {repo.dependenciesCount}/{repo.devDependenciesCount}
              </div>
              <div className="text-[10px] text-neutral-400">Deps / DevDeps</div>
            </div>
          </div>
          {repo.frameworksDetected.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {repo.frameworksDetected.map((fw) => (
                <span
                  key={fw}
                  className="rounded border border-sky-500/35 px-1.5 py-0.5 text-[9px] font-mono text-sky-300"
                >
                  {fw}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {gitStatus && (
        <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-white">
              <GitBranch className="h-3.5 w-3.5 text-emerald-400" />
              <span>Local Git Status (simple-git)</span>
            </div>
            {gitStatus.isRepo && (
              <span className="rounded border border-emerald-500/35 px-1.5 py-0.5 text-[9px] font-mono text-emerald-300">
                branch: {gitStatus.branch || "HEAD"}
              </span>
            )}
          </div>
          {!gitStatus.isRepo ? (
            <div className="text-[10px] text-neutral-400">
              Current directory is not initialized as a Git repository.
            </div>
          ) : (
            <div className="space-y-2 text-[10px]">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono">
                <div className="rounded border border-neutral-800 bg-black/45 p-1.5 text-amber-200">
                  Modified: {gitStatus.modified.length}
                </div>
                <div className="rounded border border-neutral-800 bg-black/45 p-1.5 text-emerald-200">
                  Created: {gitStatus.created.length}
                </div>
                <div className="rounded border border-neutral-800 bg-black/45 p-1.5 text-rose-200">
                  Deleted: {gitStatus.deleted.length}
                </div>
                <div className="rounded border border-neutral-800 bg-black/45 p-1.5 text-sky-200">
                  Untracked: {gitStatus.untracked.length}
                </div>
              </div>
              {gitDiff && (
                <pre className="max-h-28 overflow-auto rounded border border-neutral-800 bg-black p-2 font-mono text-[9px] text-neutral-300">
                  {gitDiff}
                </pre>
              )}
              {gitStatus.recentCommits.length > 0 && (
                <div className="space-y-1">
                  <div className="font-semibold text-neutral-300">Recent Commits</div>
                  {gitStatus.recentCommits.slice(0, 5).map((c) => (
                    <div key={c.hash} className="truncate text-neutral-400 font-mono">
                      <span className="text-sky-300">{c.hash}</span> {c.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        <div className="font-semibold text-white">Coding Engine Catalog ({catalog.length})</div>
        <div className="space-y-1.5">
          {catalog.map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-neutral-800 bg-black/55 p-2.5 space-y-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-white">{item.name}</span>
                  <span className="rounded border border-sky-500/30 px-1.5 py-0.5 text-[9px] font-mono text-sky-300">
                    {item.license}
                  </span>
                </div>
                <span
                  className={`rounded border px-1.5 py-0.5 text-[9px] font-mono ${
                    item.status === "active_builtin"
                      ? "border-emerald-500/40 text-emerald-300"
                      : item.status === "license_rejected"
                      ? "border-rose-500/40 text-rose-300"
                      : "border-neutral-700 text-neutral-400"
                  }`}
                >
                  {item.status === "active_builtin"
                    ? "active"
                    : item.status === "license_rejected"
                    ? "excluded"
                    : "optional"}
                </span>
              </div>
              <div className="text-[10px] text-neutral-400">{item.note}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const VisionOcrTab: React.FC<CommonTabProps> = ({ onError, onNotice }) => {
  const [beforeImg, setBeforeImg] = useState<string>("");
  const [afterImg, setAfterImg] = useState<string>("");
  const [metaResult, setMetaResult] = useState<string>("");
  const [diffResult, setDiffResult] = useState<{
    ok: boolean;
    changePct: number;
    screenChanged: boolean;
    changedPixels: number;
    totalPixels: number;
  } | null>(null);
  const [ocrResult, setOcrResult] = useState<{
    ok: boolean;
    text: string;
    confidence: number;
    wordCount: number;
    durationMs: number;
    error?: string;
  } | null>(null);
  const [uiElements, setUiElements] = useState<
    Array<{ id: string; kind: string; x: number; y: number; width: number; height: number; areaPct: number }>
  >([]);
  const [busy, setBusy] = useState(false);

  const handleDetectUi = async () => {
    if (!beforeImg) return;
    setBusy(true);
    onError("");
    try {
      const resp = await authFetch("/api/vision/detect-ui", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: beforeImg }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        elementsCount?: number;
        elements?: Array<{ id: string; kind: string; x: number; y: number; width: number; height: number; areaPct: number }>;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        onError(data.error || "UI element detection failed.");
        return;
      }
      setUiElements(Array.isArray(data.elements) ? data.elements : []);
      onNotice(`Detected ${data.elementsCount ?? 0} UI region(s) locally.`);
    } catch {
      onError("UI detection request failed.");
    } finally {
      setBusy(false);
    }
  };

  const readFileAsDataUrl = (file: File, setter: (val: string) => void) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setter(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleInspectMeta = async () => {
    if (!beforeImg) return;
    setBusy(true);
    onError("");
    try {
      const resp = await authFetch("/api/vision/metadata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: beforeImg }),
      });
      const data = await resp.json();
      setMetaResult(JSON.stringify(data, null, 2));
      if (resp.ok) onNotice("Image metadata analyzed with Sharp.");
    } catch {
      onError("Metadata inspection failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleCompare = async () => {
    if (!beforeImg || !afterImg) return;
    setBusy(true);
    onError("");
    try {
      const resp = await authFetch("/api/vision/diff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ before: beforeImg, after: afterImg }),
      });
      const data = await resp.json();
      setDiffResult(data);
      if (resp.ok) {
        onNotice(
          data.screenChanged
            ? `Screen changed (${data.changePct}% pixels updated).`
            : `No significant visual change (${data.changePct}%).`
        );
      } else {
        onError(data.error || "Visual diff failed.");
      }
    } catch {
      onError("Visual diff request failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleRunOcr = async () => {
    if (!beforeImg) return;
    setBusy(true);
    onError("");
    try {
      const resp = await authFetch("/api/vision/ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: beforeImg, language: "eng" }),
      });
      const data = await resp.json();
      setOcrResult(data);
      if (data.ok) {
        onNotice(`OCR extracted ${data.wordCount} word(s) locally.`);
      } else {
        onError(data.error || "Local OCR could not finish.");
      }
    } catch {
      onError("OCR request failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2">
        <div className="flex items-center gap-1.5 font-semibold text-white">
          <Eye className="h-4 w-4 text-sky-400" />
          <span>Visual Computer Understanding (Sharp + Pixelmatch + Tesseract.js)</span>
        </div>
        <div className="text-[10px] text-neutral-400">
          Loop: Observe → OCR → Understand → Plan → Execute → Observe Again → Verify. All processing runs locally on the server.
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-xl border border-neutral-800 bg-black/55 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-medium text-white flex items-center gap-1">
              <ImageIcon className="h-3.5 w-3.5 text-sky-400" /> Primary / Before Screenshot
            </span>
          </div>
          <label className="flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-neutral-700 bg-black px-3 py-3 text-[10px] text-neutral-300 hover:border-sky-500/50 cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            <span>{beforeImg ? "Image loaded (click to replace)" : "Upload PNG / JPG / WebP"}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) readFileAsDataUrl(file, setBeforeImg);
              }}
            />
          </label>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={busy || !beforeImg}
              onClick={() => void handleInspectMeta()}
              className="rounded border border-neutral-700 bg-black px-2.5 py-1 text-[10px] text-neutral-200 disabled:opacity-50 cursor-pointer"
            >
              Inspect Metadata
            </button>
            <button
              type="button"
              disabled={busy || !beforeImg}
              onClick={() => void handleRunOcr()}
              className="rounded border border-sky-500/40 bg-sky-950/30 px-2.5 py-1 text-[10px] text-sky-200 disabled:opacity-50 cursor-pointer"
            >
              {busy ? "Working..." : "Run Local OCR"}
            </button>
            <button
              type="button"
              disabled={busy || !beforeImg}
              onClick={() => void handleDetectUi()}
              className="rounded border border-violet-500/40 bg-violet-950/30 px-2.5 py-1 text-[10px] text-violet-200 disabled:opacity-50 cursor-pointer"
            >
              Detect UI Regions
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-neutral-800 bg-black/55 p-3 space-y-2">
          <span className="font-medium text-white flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> After Screenshot (Visual Diff)
          </span>
          <label className="flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-neutral-700 bg-black px-3 py-3 text-[10px] text-neutral-300 hover:border-emerald-500/50 cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            <span>{afterImg ? "After image loaded (click to replace)" : "Upload After Screenshot"}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) readFileAsDataUrl(file, setAfterImg);
              }}
            />
          </label>
          <button
            type="button"
            disabled={busy || !beforeImg || !afterImg}
            onClick={() => void handleCompare()}
            className="rounded border border-emerald-500/40 bg-emerald-950/30 px-2.5 py-1 text-[10px] text-emerald-200 disabled:opacity-50 cursor-pointer"
          >
            Compare Before vs After
          </button>
        </div>
      </div>

      {diffResult && (
        <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 text-[11px] flex flex-wrap items-center justify-between gap-2">
          <span className={diffResult.screenChanged ? "text-emerald-300 font-semibold" : "text-neutral-300"}>
            {diffResult.screenChanged ? "UI State Changed" : "UI Unchanged"} ({diffResult.changePct}% pixels changed)
          </span>
          <span className="font-mono text-[10px] text-neutral-400">
            {diffResult.changedPixels} / {diffResult.totalPixels} px
          </span>
        </div>
      )}

      {ocrResult && (
        <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-1.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-semibold text-white">Tesseract.js OCR Output</span>
            <span className="font-mono text-neutral-400">
              {ocrResult.ok
                ? `${ocrResult.wordCount} words · ${ocrResult.confidence}% conf · ${ocrResult.durationMs}ms`
                : "error"}
            </span>
          </div>
          <pre className="max-h-36 overflow-auto whitespace-pre-wrap rounded border border-neutral-800 bg-black p-2 font-mono text-[10px] text-neutral-200">
            {ocrResult.ok ? ocrResult.text || "(No text detected)" : ocrResult.error || "OCR unavailable"}
          </pre>
        </div>
      )}

      {uiElements.length > 0 && (
        <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-1.5">
          <div className="font-semibold text-white">Detected UI Regions ({uiElements.length})</div>
          <div className="max-h-36 overflow-auto grid grid-cols-1 sm:grid-cols-2 gap-1 font-mono text-[10px]">
            {uiElements.map((el) => (
              <div key={el.id} className="rounded border border-neutral-800 bg-black/50 px-2 py-1 text-neutral-300">
                <span className="text-violet-300">{el.kind}</span> ({el.x},{el.y}) {el.width}×{el.height} · {el.areaPct}%
              </div>
            ))}
          </div>
        </div>
      )}

      {metaResult && (
        <pre className="max-h-36 overflow-auto rounded-xl border border-neutral-800 bg-black p-3 font-mono text-[10px] text-sky-200">
          {metaResult}
        </pre>
      )}
    </div>
  );
};

export const KnowledgeDatasetsTab: React.FC<CommonTabProps> = ({ onError, onNotice }) => {
  const [summary, setSummary] = useState<any>(null);
  const [curated, setCurated] = useState<any[]>([]);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [sumRes, curRes] = await Promise.all([
        authFetch("/api/knowledge/persistence"),
        authFetch("/api/knowledge/curated-datasets"),
      ]);
      setSummary(await sumRes.json());
      const curData = (await curRes.json()) as { datasets?: any[] };
      setCurated(Array.isArray(curData.datasets) ? curData.datasets : []);
    } catch {
      onError("Could not load knowledge persistence summary.");
    }
  }, [onError]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleDownload = async (datasetId: string) => {
    setBusy(true);
    onError("");
    try {
      const resp = await authFetch("/api/knowledge/datasets/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ datasetId }),
      });
      const data = (await resp.json()) as { ok?: boolean; inserted?: number; bytes?: number; error?: string };
      if (!resp.ok || !data.ok) {
        onError(data.error || "Dataset download failed.");
        return;
      }
      onNotice(`Downloaded & indexed ${data.inserted ?? 0} record(s) (${data.bytes ?? 0} bytes) into SQLite FTS5.`);
      await loadAll();
    } catch {
      onError("Network error downloading dataset.");
    } finally {
      setBusy(false);
    }
  };

  const handleSyncBuiltin = async () => {
    setBusy(true);
    try {
      const resp = await authFetch("/api/knowledge/datasets/sync-builtin", { method: "POST" });
      const data = (await resp.json()) as { inserted?: number; builtinEntriesSeen?: number };
      onNotice(`Synced ${data.inserted ?? 0} new / ${data.builtinEntriesSeen ?? 0} built-in entries to FTS5.`);
      await loadAll();
    } catch {
      onError("Could not sync built-in knowledge.");
    } finally {
      setBusy(false);
    }
  };

  const handleSearch = async () => {
    if (!query.trim()) return;
    try {
      const resp = await authFetch(`/api/knowledge/unified-search?q=${encodeURIComponent(query.trim())}&limit=10`);
      const data = (await resp.json()) as { hits?: any[] };
      setHits(Array.isArray(data.hits) ? data.hits : []);
    } catch {
      onError("Search failed.");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-white">
          <Database className="h-4 w-4 text-emerald-400" />
          <span>Permanent Knowledge & Open-Source Datasets (SQLite FTS5 + Fuse.js)</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              onError("");
              try {
                const resp = await authFetch("/api/knowledge/datasets/download-all", { method: "POST" });
                const data = (await resp.json()) as { succeeded?: number; total?: number; totalInserted?: number };
                onNotice(`Downloaded ${data.succeeded ?? 0}/${data.total ?? 0} datasets (+${data.totalInserted ?? 0} records).`);
                await loadAll();
              } catch {
                onError("Batch dataset download failed.");
              } finally {
                setBusy(false);
              }
            }}
            className="rounded border border-emerald-500/40 bg-emerald-950/30 px-2.5 py-1 text-[10px] text-emerald-200 cursor-pointer disabled:opacity-50"
          >
            Download All Curated
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              onError("");
              try {
                const resp = await authFetch("/api/knowledge/datasets/download-deep-tech", { method: "POST" });
                const data = (await resp.json()) as { downloaded?: number; skippedExisting?: number; totalChunksInserted?: number; total?: number };
                onNotice(`Deep Tech: ${data.downloaded ?? 0} downloaded, ${data.skippedExisting ?? 0} cached / ${data.total ?? 0} (+${data.totalChunksInserted ?? 0} chunks).`);
                await loadAll();
              } catch {
                onError("Deep tech batch download failed.");
              } finally {
                setBusy(false);
              }
            }}
            className="rounded border border-violet-500/40 bg-violet-950/30 px-2.5 py-1 text-[10px] text-violet-200 cursor-pointer disabled:opacity-50"
          >
            Download Deep Tech Docs
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const resp = await authFetch("/api/knowledge/audit");
                const data = (await resp.json()) as { totalRecords?: number; duplicateHashes?: number; shortLowValueRows?: number; totalDatasets?: number };
                onNotice(`Audit: ${data.totalRecords ?? 0} records across ${data.totalDatasets ?? 0} datasets · ${data.duplicateHashes ?? 0} dups · ${data.shortLowValueRows ?? 0} short.`);
              } catch {
                onError("Audit failed.");
              } finally {
                setBusy(false);
              }
            }}
            className="rounded border border-amber-500/40 bg-amber-950/30 px-2.5 py-1 text-[10px] text-amber-200 cursor-pointer disabled:opacity-50"
          >
            Quality Audit
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSyncBuiltin()}
            className="rounded border border-sky-500/40 bg-sky-950/30 px-2.5 py-1 text-[10px] text-sky-200 cursor-pointer disabled:opacity-50"
          >
            Sync Built-In KB to FTS5
          </button>
        </div>
      </div>

      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
          <div className="rounded-lg border border-neutral-800 bg-black/55 p-2">
            <div className="text-sm font-semibold text-white">{summary.knowledgeEntries}</div>
            <div className="text-[10px] text-neutral-400">KB Entries</div>
          </div>
          <div className="rounded-lg border border-neutral-800 bg-black/55 p-2">
            <div className="text-sm font-semibold text-sky-300">{summary.knowledgeChunks}</div>
            <div className="text-[10px] text-neutral-400">Vector Chunks</div>
          </div>
          <div className="rounded-lg border border-neutral-800 bg-black/55 p-2">
            <div className="text-sm font-semibold text-emerald-300">{summary.ftsRecordsCount}</div>
            <div className="text-[10px] text-neutral-400">FTS5 Indexed</div>
          </div>
          <div className="rounded-lg border border-neutral-800 bg-black/55 p-2">
            <div className="text-sm font-semibold text-violet-300">{summary.openDatasetsCount}</div>
            <div className="text-[10px] text-neutral-400">Datasets</div>
          </div>
        </div>
      )}

      <div className="flex gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void handleSearch();
          }}
          placeholder="Search SQLite FTS5 + Fuse.js (e.g. 404, India, React, GET)..."
          className="flex-1 rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-white placeholder:text-neutral-500"
        />
        <button
          type="button"
          onClick={() => void handleSearch()}
          className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 font-semibold text-black cursor-pointer"
        >
          <Search className="h-3.5 w-3.5" />
          <span>Search</span>
        </button>
      </div>

      {hits.length > 0 && (
        <div className="max-h-44 overflow-y-auto space-y-1">
          {hits.map((h) => (
            <div key={h.id} className="rounded border border-neutral-800 bg-black/45 p-2 text-[10px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-white">{h.title}</span>
                <span className="font-mono text-sky-300">{h.source} · {h.score}</span>
              </div>
              <div className="text-neutral-400 line-clamp-2">{h.snippet}</div>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-1.5">
        <div className="font-semibold text-white">Verified Permissive Open-Source Datasets</div>
        {curated.map((d) => {
          const installed = summary?.datasets?.find((x: any) => x.id === d.id);
          return (
            <div key={d.id} className="rounded-lg border border-neutral-800 bg-black/55 p-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-white">{d.title}</span>
                  <span className="rounded border border-emerald-500/35 px-1.5 py-0.5 text-[9px] font-mono text-emerald-300">
                    {d.license}
                  </span>
                  <span className="rounded border border-neutral-700 px-1.5 py-0.5 text-[9px] font-mono text-neutral-300">
                    {d.format}
                  </span>
                </div>
                <div className="text-[10px] text-neutral-400">{d.description}</div>
                {installed && (
                  <div className="text-[9px] font-mono text-sky-300">
                    Stored: {installed.extractedRecords} rows · {installed.rawBytes} bytes · SHA-256 {String(installed.checksumSha256 || "").slice(0, 12)}
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDownload(d.id)}
                className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-950/30 px-2.5 py-1 text-[10px] text-emerald-200 cursor-pointer disabled:opacity-50"
              >
                <Download className="h-3 w-3" />
                <span>{installed ? "Re-sync" : "Download & Index"}</span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const SelfRepairAuditTab: React.FC<CommonTabProps> = ({ onError, onNotice }) => {
  const [audit, setAudit] = useState<any>(null);
  const [telemetry, setTelemetry] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const runAudit = useCallback(async () => {
    setLoading(true);
    try {
      const [audRes, telRes] = await Promise.all([
        authFetch("/api/self-repair/audit?probe=1"),
        authFetch("/api/computer/telemetry"),
      ]);
      setAudit(await audRes.json());
      setTelemetry(await telRes.json());
      onNotice("Ecosystem diagnostics & host telemetry refreshed.");
    } catch {
      onError("Failed to run self-repair audit.");
    } finally {
      setLoading(false);
    }
  }, [onError, onNotice]);

  useEffect(() => {
    void runAudit();
  }, [runAudit]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 font-semibold text-white">
          <Wrench className="h-4 w-4 text-amber-400" />
          <span>Self-Repair Diagnostics & Host Telemetry</span>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void runAudit()}
          className="inline-flex items-center gap-1 rounded border border-neutral-700 bg-black px-2.5 py-1 text-[10px] text-neutral-200 cursor-pointer"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
          <span>Re-run Audit</span>
        </button>
      </div>

      {telemetry && telemetry.ok && (
        <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2">
          <div className="flex items-center gap-1.5 font-semibold text-white">
            <Activity className="h-3.5 w-3.5 text-sky-400" />
            <span>systeminformation Live Telemetry ({telemetry.os.platform} · {telemetry.os.arch})</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono text-[10px]">
            <div className="rounded border border-neutral-800 bg-black/50 p-2">
              <div className="text-white font-semibold">{telemetry.cpu.currentLoadPct}%</div>
              <div className="text-neutral-400">CPU Load ({telemetry.cpu.cores}c)</div>
            </div>
            <div className="rounded border border-neutral-800 bg-black/50 p-2">
              <div className="text-sky-300 font-semibold">{telemetry.memory.usedPct}%</div>
              <div className="text-neutral-400">{telemetry.memory.usedMB}/{telemetry.memory.totalMB} MB</div>
            </div>
            <div className="rounded border border-neutral-800 bg-black/50 p-2">
              <div className="text-amber-200 font-semibold">{telemetry.display.headless ? "Headless" : "GUI"}</div>
              <div className="text-neutral-400">Display</div>
            </div>
            <div className="rounded border border-neutral-800 bg-black/50 p-2">
              <div className="text-emerald-300 font-semibold">{telemetry.clipboard.available ? "Ready" : "No GUI"}</div>
              <div className="text-neutral-400">Clipboard</div>
            </div>
          </div>
        </div>
      )}

      {audit && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            <div className="rounded border border-neutral-800 bg-black/55 p-2">
              <div className={`text-sm font-semibold ${audit.database?.integrityStatus === "ok" ? "text-emerald-300" : "text-rose-300"}`}>
                {audit.database?.integrityStatus}
              </div>
              <div className="text-[10px] text-neutral-400">SQLite Integrity</div>
            </div>
            <div className="rounded border border-neutral-800 bg-black/55 p-2">
              <div className={`text-sm font-semibold ${audit.database?.ftsOk ? "text-emerald-300" : "text-amber-300"}`}>
                {audit.database?.ftsOk ? "Consistent" : "Needs Sync"}
              </div>
              <div className="text-[10px] text-neutral-400">FTS5 Index</div>
            </div>
            <div className="rounded border border-neutral-800 bg-black/55 p-2">
              <div className="text-sm font-semibold text-sky-300">
                {audit.dependencies?.declaredCount - (audit.dependencies?.missingPackages?.length || 0)}/{audit.dependencies?.declaredCount}
              </div>
              <div className="text-[10px] text-neutral-400">Deps Present</div>
            </div>
            <div className="rounded border border-neutral-800 bg-black/55 p-2">
              <div className="text-sm font-semibold text-violet-300">
                {audit.enginesManifest?.verified}/{audit.enginesManifest?.total}
              </div>
              <div className="text-[10px] text-neutral-400">Verified Manifest</div>
            </div>
          </div>

          {Array.isArray(audit.apiProbes) && audit.apiProbes.length > 0 && (
            <div className="rounded-xl border border-neutral-800 bg-black/55 p-3 space-y-1">
              <div className="font-semibold text-white text-[11px]">Live API Route Probes</div>
              {audit.apiProbes.map((p: any) => (
                <div key={p.path} className="flex items-center justify-between font-mono text-[10px]">
                  <span className="text-neutral-300">{p.path}</span>
                  <span className={p.ok ? "text-emerald-300" : "text-rose-300"}>
                    HTTP {p.status} · {p.latencyMs}ms
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const ResourceManagerTab: React.FC<CommonTabProps> = ({ onError, onNotice }) => {
  const [snap, setSnap] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);

  const loadSnapshot = useCallback(async () => {
    setBusy(true);
    try {
      const resp = await authFetch("/api/resources");
      setSnap(await resp.json());
    } catch {
      onError("Could not load resource manager snapshot.");
    } finally {
      setBusy(false);
    }
  }, [onError]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const handleBackup = async () => {
    setBusy(true);
    try {
      const resp = await authFetch("/api/knowledge/backups", { method: "POST" });
      const data = (await resp.json()) as { ok?: boolean; backup?: { fileName?: string }; error?: string };
      if (!data.ok) {
        onError(data.error || "Backup failed.");
      } else {
        onNotice(`Backup created: ${data.backup?.fileName || "done"}`);
        await loadSnapshot();
      }
    } catch {
      onError("Could not create backup.");
    } finally {
      setBusy(false);
    }
  };

  const handleCleanCache = async () => {
    setBusy(true);
    try {
      const resp = await authFetch("/api/resources/clean-cache", { method: "POST" });
      const data = (await resp.json()) as { removedFiles?: number; freedBytes?: number };
      onNotice(`Cleaned ${data.removedFiles ?? 0} temp file(s), freed ${data.freedBytes ?? 0} B. Data preserved.`);
      await loadSnapshot();
    } catch {
      onError("Cache cleanup failed.");
    } finally {
      setBusy(false);
    }
  };

  const toggleEngineLoad = async (engineId: string, loaded: boolean) => {
    try {
      await authFetch("/api/resources/engine-state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ engineId, loaded }),
      });
      await loadSnapshot();
    } catch {
      onError("Could not update engine load state.");
    }
  };

  const fmtMB = (b: number) => (b >= 1024 * 1024 ? `${(b / (1024 * 1024)).toFixed(2)} MB` : `${(b / 1024).toFixed(1)} KB`);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-white">
          <Activity className="h-4 w-4 text-cyan-400" />
          <span>Smart Resource Manager & SQLite Backups</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleBackup()}
            className="rounded border border-emerald-500/40 bg-emerald-950/30 px-2.5 py-1 text-[10px] text-emerald-200 cursor-pointer disabled:opacity-50"
          >
            Create DB Backup
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleCleanCache()}
            className="rounded border border-amber-500/40 bg-amber-950/30 px-2.5 py-1 text-[10px] text-amber-200 cursor-pointer disabled:opacity-50"
          >
            Clean Temp Cache
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void loadSnapshot()}
            className="rounded border border-neutral-700 px-2 py-1 text-[10px] text-neutral-300 cursor-pointer"
          >
            Refresh
          </button>
        </div>
      </div>

      {snap?.host && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
          <div className="rounded border border-neutral-800 bg-black/55 p-2">
            <div className="text-sm font-semibold text-cyan-300">{snap.host.cpuLoadPct}%</div>
            <div className="text-[10px] text-neutral-400">CPU ({snap.host.cpuCores} cores)</div>
          </div>
          <div className="rounded border border-neutral-800 bg-black/55 p-2">
            <div className="text-sm font-semibold text-emerald-300">{snap.host.freeRamMB} MB</div>
            <div className="text-[10px] text-neutral-400">Free RAM / {snap.host.totalRamMB}</div>
          </div>
          <div className="rounded border border-neutral-800 bg-black/55 p-2">
            <div className="text-sm font-semibold text-sky-300">{snap.host.diskFreeGB} GB</div>
            <div className="text-[10px] text-neutral-400">Disk Free / {snap.host.diskTotalGB}</div>
          </div>
          <div className="rounded border border-neutral-800 bg-black/55 p-2">
            <div className="text-sm font-semibold text-violet-300">{fmtMB(snap.storage?.totalBytes || 0)}</div>
            <div className="text-[10px] text-neutral-400">.aether-data Usage</div>
          </div>
        </div>
      )}

      {Array.isArray(snap?.storage?.breakdown) && (
        <div className="rounded-xl border border-neutral-800 bg-black/55 p-3 space-y-1">
          <div className="font-semibold text-white text-[11px]">Storage Breakdown</div>
          {snap.storage.breakdown.map((b: any) => (
            <div key={b.key} className="flex items-center justify-between text-[10px]">
              <span className="text-neutral-300">{b.label} ({b.files} file{b.files === 1 ? "" : "s"})</span>
              <span className="font-mono text-emerald-300">{fmtMB(b.bytes)}</span>
            </div>
          ))}
        </div>
      )}

      {Array.isArray(snap?.backups) && (
        <div className="rounded-xl border border-neutral-800 bg-black/55 p-3 space-y-1">
          <div className="font-semibold text-white text-[11px]">Database Backups ({snap.backups.length})</div>
          {snap.backups.length === 0 ? (
            <div className="text-[10px] text-neutral-400">No backups created yet. Click &quot;Create DB Backup&quot; above.</div>
          ) : (
            snap.backups.map((b: any) => (
              <div key={b.fileName} className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-neutral-300 truncate max-w-[60%]">{b.fileName}</span>
                <span className="text-sky-300">{fmtMB(b.sizeBytes)}</span>
              </div>
            ))
          )}
        </div>
      )}

      {Array.isArray(snap?.engines) && (
        <div className="rounded-xl border border-neutral-800 bg-black/55 p-3 space-y-1.5 max-h-56 overflow-y-auto">
          <div className="font-semibold text-white text-[11px]">Engine Compatibility & Demand Load State</div>
          {snap.engines.map((e: any) => (
            <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-900 pb-1 text-[10px]">
              <div>
                <span className="text-white font-medium">{e.name}</span>{" "}
                <span className="text-neutral-400">({e.license}) · {e.compatibilityNote}</span>
              </div>
              {e.installed && (
                <button
                  type="button"
                  onClick={() => void toggleEngineLoad(e.id, !e.loaded)}
                  className={`rounded border px-2 py-0.5 text-[9px] cursor-pointer ${
                    e.loaded
                      ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
                      : "border-neutral-700 bg-neutral-900 text-neutral-400"
                  }`}
                >
                  {e.loaded ? "Loaded" : "Standby"}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const OfflineEcosystemTab: React.FC<CommonTabProps> = ({ onError, onNotice }) => {
  const [status, setStatus] = useState<any | null>(null);
  const [exportsList, setExportsList] = useState<any[]>([]);
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState<any | null>(null);
  const [proof, setProof] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [stRes, exRes] = await Promise.all([
        authFetch("/api/offline/status"),
        authFetch("/api/offline/exports"),
      ]);
      setStatus(await stRes.json());
      const exData = (await exRes.json()) as { exports?: any[] };
      setExportsList(Array.isArray(exData.exports) ? exData.exports : []);
    } catch {
      onError("Could not load offline ecosystem status.");
    }
  }, [onError]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const setMode = async (mode: "auto" | "force_offline" | "prefer_online") => {
    setBusy(true);
    try {
      const resp = await authFetch("/api/offline/mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      setStatus(await resp.json());
      onNotice(`Offline Ecosystem mode set to "${mode}".`);
    } catch {
      onError("Failed to switch offline mode.");
    } finally {
      setBusy(false);
    }
  };

  const askOffline = async () => {
    if (!query.trim()) return;
    setBusy(true);
    try {
      const resp = await authFetch("/api/offline/answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: query.trim() }),
      });
      setAnswer(await resp.json());
    } catch {
      onError("Offline answer request failed.");
    } finally {
      setBusy(false);
    }
  };

  const runProof = async () => {
    setBusy(true);
    try {
      const resp = await authFetch("/api/offline/proof", { method: "POST" });
      const data = await resp.json();
      setProof(data);
      onNotice(`Zero-network proof: ${data.passedCount}/${data.totalTests} passed · ${data.externalRequestsMade} external calls.`);
    } catch {
      onError("Zero-network proof failed.");
    } finally {
      setBusy(false);
    }
  };

  const exportBundle = async () => {
    setBusy(true);
    try {
      const resp = await authFetch("/api/offline/export", { method: "POST" });
      const data = (await resp.json()) as { ok?: boolean; bundle?: { bundleName?: string }; error?: string };
      if (!data.ok) onError(data.error || "Export failed.");
      else {
        onNotice(`Exported portable bundle: ${data.bundle?.bundleName}`);
        await loadAll();
      }
    } catch {
      onError("Bundle export failed.");
    } finally {
      setBusy(false);
    }
  };

  const verifyIntegrity = async () => {
    setBusy(true);
    try {
      const resp = await authFetch("/api/offline/verify");
      const data = (await resp.json()) as { ok?: boolean; integrityStatus?: string; ftsRecordsCount?: number; mobileApkNote?: string };
      onNotice(`Integrity: ${data.integrityStatus} · FTS5=${data.ftsRecordsCount} · ${data.mobileApkNote || ""}`);
    } catch {
      onError("Integrity verification failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-white">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>Offline Knowledge Ecosystem</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(["auto", "force_offline", "prefer_online"] as const).map((m) => (
            <button
              key={m}
              type="button"
              disabled={busy}
              onClick={() => void setMode(m)}
              className={`rounded border px-2 py-0.5 text-[10px] cursor-pointer ${
                status?.mode === m
                  ? "border-emerald-500/60 bg-emerald-950/40 text-emerald-200"
                  : "border-neutral-700 bg-neutral-900 text-neutral-300"
              }`}
            >
              {m === "auto" ? "Auto Detect" : m === "force_offline" ? "Force Offline" : "Allow Online"}
            </button>
          ))}
        </div>
      </div>

      {status && (
        <div className="rounded-xl border border-neutral-800 bg-black/55 p-3 space-y-2 text-[11px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={status.effectiveOffline ? "text-amber-300 font-semibold" : "text-emerald-300 font-semibold"}>
              {status.effectiveOffline ? "OFFLINE MODE ACTIVE (Local Knowledge)" : "ONLINE AVAILABLE (Optional Live Search)"}
            </span>
            <span className="font-mono text-[10px] text-neutral-400">
              {status.knowledge?.ftsRecordsCount?.toLocaleString()} indexed · {status.knowledge?.openDatasetsCount} datasets
            </span>
          </div>
          <div className="text-[10px] text-neutral-400">{status.knowledge?.targetOneMillionNote}</div>
        </div>
      )}

      <div className="flex gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void askOffline();
          }}
          placeholder="Ask offline (e.g. 404 Not Found, पायथन, 2 GB to MB, check js: const a=1;)..."
          className="flex-1 rounded-lg border border-neutral-800 bg-black/70 px-3 py-1.5 text-xs text-white focus:border-emerald-500/50 focus:outline-none"
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => void askOffline()}
          className="rounded-lg border border-emerald-500/40 bg-emerald-950/35 px-3 py-1.5 text-xs font-medium text-emerald-200 cursor-pointer disabled:opacity-50"
        >
          Ask Offline
        </button>
      </div>

      {answer && (
        <div className="rounded-xl border border-neutral-800 bg-black/55 p-3 space-y-1.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-emerald-300 font-semibold">
              Source: Local Knowledge (Offline) · {answer.answerType}
            </span>
            <span className="font-mono text-neutral-400">
              {answer.latencyMs}ms · {answer.externalRequestsMade} external calls
            </span>
          </div>
          <div className="whitespace-pre-wrap text-[11px] text-neutral-200 leading-relaxed">{answer.answer}</div>
          {Array.isArray(answer.sources) && answer.sources.length > 0 && (
            <div className="pt-1 border-t border-neutral-900 space-y-0.5">
              {answer.sources.map((s: any, idx: number) => (
                <div key={`${s.datasetId}-${idx}`} className="text-[10px] text-neutral-400 font-mono">
                  • {s.datasetId} ({s.license}) — {s.title}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void runProof()}
          className="rounded border border-cyan-500/40 bg-cyan-950/30 px-2.5 py-1 text-[10px] text-cyan-200 cursor-pointer disabled:opacity-50"
        >
          Run Zero-Network Proof
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void verifyIntegrity()}
          className="rounded border border-sky-500/40 bg-sky-950/30 px-2.5 py-1 text-[10px] text-sky-200 cursor-pointer disabled:opacity-50"
        >
          Verify DB Integrity
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void exportBundle()}
          className="rounded border border-violet-500/40 bg-violet-950/30 px-2.5 py-1 text-[10px] text-violet-200 cursor-pointer disabled:opacity-50"
        >
          Export Portable Bundle (ZIP/APK)
        </button>
      </div>

      {proof && (
        <div className="rounded-xl border border-neutral-800 bg-black/55 p-3 space-y-1">
          <div className="font-semibold text-white text-[11px]">
            Zero-Network Proof: {proof.passedCount}/{proof.totalTests} passed · {proof.externalRequestsMade} outbound calls
          </div>
          {proof.results?.map((r: any) => (
            <div key={r.query} className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-neutral-300 truncate max-w-[55%]">{r.query}</span>
              <span className="text-emerald-300">{r.answerType} · {r.latencyMs}ms</span>
            </div>
          ))}
        </div>
      )}

      {exportsList.length > 0 && (
        <div className="rounded-xl border border-neutral-800 bg-black/55 p-3 space-y-1">
          <div className="font-semibold text-white text-[11px]">Portable Offline Bundles ({exportsList.length})</div>
          {exportsList.map((ex: any) => (
            <div key={ex.bundleName} className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-neutral-300 truncate max-w-[60%]">{ex.dbFileName}</span>
              <span className="text-sky-300">{(ex.sizeBytes / (1024 * 1024)).toFixed(2)} MB · {ex.recordsCount} rows</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const LiveAutomationTab: React.FC<{
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}> = ({ onError, onNotice }) => {
  const [readiness, setReadiness] = useState<any>(null);
  const [cmdText, setCmdText] = useState("");
  const [agent, setAgent] = useState<"aether" | "aeris">("aether");
  const [busy, setBusy] = useState(false);
  const [activeTask, setActiveTask] = useState<any>(null);
  const [spokenNote, setSpokenNote] = useState<string | null>(null);

  const loadReadiness = useCallback(async () => {
    try {
      const resp = await authFetch("/api/automation/live-readiness");
      const data = await resp.json();
      if (data.ok) setReadiness(data);
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    void loadReadiness();
    const timer = window.setInterval(() => {
      void loadReadiness();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [loadReadiness]);

  useEffect(() => {
    if (!activeTask?.id) return;
    if (["completed", "failed", "cancelled"].includes(activeTask.status)) return;
    const timer = window.setInterval(async () => {
      try {
        const resp = await authFetch(`/api/automation/tasks/${encodeURIComponent(activeTask.id)}`);
        const data = await resp.json();
        if (data.ok && data.task) setActiveTask(data.task);
      } catch {
        // non-fatal
      }
    }, 1500);
    return () => window.clearInterval(timer);
  }, [activeTask?.id, activeTask?.status]);

  const runCommand = async () => {
    if (!cmdText.trim()) return;
    setBusy(true);
    onError("");
    setSpokenNote(null);
    try {
      const resp = await authFetch("/api/automation/voice-command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command: cmdText.trim(), agent }),
      });
      const data = await resp.json();
      if (!data.ok) throw new Error(data.error || "Command failed");
      setActiveTask(data.task);
      setSpokenNote(data.spokenReply);
      setReadiness(data.readiness);
      onNotice(`Planned "${data.task.title}"`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to run command");
    } finally {
      setBusy(false);
    }
  };

  const taskAction = async (kind: "approve" | "pause" | "resume" | "cancel" | "retry") => {
    if (!activeTask?.id) return;
    try {
      const resp = await authFetch(`/api/automation/tasks/${encodeURIComponent(activeTask.id)}/${kind}`, {
        method: "POST",
      });
      const data = await resp.json();
      if (data.ok && data.task) setActiveTask(data.task);
    } catch (err) {
      onError(err instanceof Error ? err.message : `Failed to ${kind} task`);
    }
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="rounded-xl border border-neutral-800 bg-black/55 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <div className="font-semibold text-white">Live Device & Browser Readiness</div>
          <button
            type="button"
            onClick={() => void loadReadiness()}
            className="text-[11px] text-sky-300 hover:text-sky-200 flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" /> Refresh
          </button>
        </div>
        {readiness && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
            <div className={`rounded-lg border p-2 ${readiness.laptop.connected ? "border-emerald-500/40 bg-emerald-950/20" : "border-amber-500/30 bg-amber-950/15"}`}>
              <div className="font-semibold text-white">{readiness.laptop.statusLabel}</div>
              <div className="text-[10px] text-neutral-300 mt-0.5">
                Chrome: {readiness.laptop.chromeRealAvailable ? "Real Installed" : readiness.laptop.playwrightAvailable ? "Playwright Chromium" : "Unavailable"} · Desktop: {readiness.laptop.desktopControlReady ? "Ready" : "Not Ready"}
              </div>
            </div>
            <div className={`rounded-lg border p-2 ${readiness.android.connected ? "border-emerald-500/40 bg-emerald-950/20" : "border-amber-500/30 bg-amber-950/15"}`}>
              <div className="font-semibold text-white">{readiness.android.statusLabel}</div>
              <div className="text-[10px] text-neutral-300 mt-0.5">
                Permissions: {readiness.android.permissionsComplete ? "Complete" : "Pending (Accessibility/Notif)"}
              </div>
            </div>
            <div className="rounded-lg border border-sky-500/30 bg-sky-950/15 p-2">
              <div className="font-semibold text-white">Server Headless Preview</div>
              <div className="text-[10px] text-neutral-300 mt-0.5">
                {readiness.serverBrowser.chromiumAvailable ? "Available (preview only)" : "Unavailable"}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-neutral-800 bg-black/55 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="font-semibold text-white">Natural Language / Voice Command (HI / Hinglish / MR / EN)</div>
          <div className="flex gap-1 text-[10px]">
            {(["aether", "aeris"] as const).map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => setAgent(a)}
                className={`px-2 py-0.5 rounded border uppercase ${agent === a ? "border-sky-400 text-sky-200 bg-sky-950/40" : "border-neutral-700 text-neutral-400"}`}
              >
                {a}
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-2">
          <input
            value={cmdText}
            onChange={(e) => setCmdText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void runCommand();
            }}
            placeholder='e.g. "Chrome open karo aur YouTube par Naruto search karo"'
            className="flex-1 rounded-lg border border-neutral-700 bg-neutral-950 px-2.5 py-1.5 text-white text-xs"
          />
          <button
            type="button"
            onClick={() => void runCommand()}
            disabled={busy || !cmdText.trim()}
            className="rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 px-3 py-1.5 text-white font-semibold flex items-center gap-1"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            Run
          </button>
        </div>
        {spokenNote && (
          <div className="text-[11px] text-sky-200 bg-sky-950/25 border border-sky-500/30 rounded-lg p-2">
            {spokenNote}
          </div>
        )}
      </div>

      {activeTask && (
        <div className="rounded-xl border border-neutral-800 bg-black/55 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-white">{activeTask.title}</div>
              <div className="text-[10px] text-neutral-400 font-mono">
                {activeTask.executionSurface || activeTask.route} · {activeTask.status} · {activeTask.progressPct}%
              </div>
            </div>
            <div className="flex flex-wrap gap-1">
              {activeTask.status === "awaiting_approval" && (
                <button type="button" onClick={() => void taskAction("approve")} className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold">Approve</button>
              )}
              {activeTask.status === "running" && (
                <button type="button" onClick={() => void taskAction("pause")} className="px-2 py-0.5 rounded bg-amber-600 text-white text-[10px] font-semibold">Pause</button>
              )}
              {activeTask.status === "paused_for_user" && (
                <button type="button" onClick={() => void taskAction("resume")} className="px-2 py-0.5 rounded bg-sky-600 text-white text-[10px] font-semibold">Continue</button>
              )}
              {(activeTask.status === "failed" || activeTask.status === "cancelled") && (
                <button type="button" onClick={() => void taskAction("retry")} className="px-2 py-0.5 rounded bg-sky-600 text-white text-[10px] font-semibold">Retry</button>
              )}
              {!["completed", "failed", "cancelled"].includes(activeTask.status) && (
                <button type="button" onClick={() => void taskAction("cancel")} className="px-2 py-0.5 rounded bg-rose-700 text-white text-[10px] font-semibold">Cancel</button>
              )}
            </div>
          </div>
          <div className="w-full h-1.5 bg-neutral-800 rounded overflow-hidden">
            <div className="h-full bg-sky-500 transition-all" style={{ width: `${activeTask.progressPct || 0}%` }} />
          </div>
          <div className="text-[11px] text-neutral-200">{activeTask.currentStep}</div>
          {activeTask.resultSummary && (
            <div className="text-[11px] text-emerald-300 bg-emerald-950/20 border border-emerald-500/30 rounded p-2">
              {activeTask.resultSummary}
            </div>
          )}
          {activeTask.error && (
            <div className="text-[11px] text-rose-300 bg-rose-950/20 border border-rose-500/30 rounded p-2">
              {activeTask.error}
            </div>
          )}
          {Array.isArray(activeTask.liveStages) && activeTask.liveStages.length > 0 && (
            <div className="space-y-0.5 border-t border-neutral-800 pt-1.5">
              {activeTask.liveStages.slice(-6).map((st: any, i: number) => (
                <div key={`${st.stage}-${i}`} className="flex justify-between text-[10px] font-mono text-neutral-400">
                  <span>{st.stage}</span>
                  <span className="truncate max-w-[68%] text-neutral-300">{st.note}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};



