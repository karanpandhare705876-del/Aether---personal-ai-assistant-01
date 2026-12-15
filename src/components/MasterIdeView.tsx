import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bot,
  Camera,
  CheckCircle2,
  Code2,
  Download,
  Eye,
  FileCode2,
  FilePlus2,
  FileText,
  FlaskConical,
  FolderOpen,
  FolderPlus,
  GitBranch,
  GitCommit,
  History,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Smartphone,
  Terminal,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { getAuthHeaders } from "../utils/apiClient";

type IdeTemplateId = "web-starter" | "node-ts-cli" | "python-tool";
type IdeRunMode = "node" | "tsx" | "python" | "diagnostics" | "test";
type BottomDrawerTab = "output" | "tests" | "git" | "snapshots" | "tools" | "android";

interface IdeFileNode {
  path: string;
  name: string;
  type: "file" | "folder";
  size: number;
  language?: string;
}

interface IdeProjectSummary {
  id: string;
  name: string;
  template: IdeTemplateId | "custom";
  fileCount: number;
  updatedAt: string;
  files: IdeFileNode[];
}

interface IdeSnapshotSummary {
  id: string;
  projectId: string;
  label: string;
  createdAt: string;
  fileCount: number;
}

interface IdeCommandResult {
  ok: boolean;
  mode: IdeRunMode;
  command: string;
  exitCode: number | null;
  timedOut: boolean;
  stdout: string;
  stderr: string;
  durationMs: number;
}

interface IdeGitStatus {
  initialized: boolean;
  branch: string;
  changes: string[];
  recentCommits: string[];
}

interface AndroidCompanionReport {
  available: boolean;
  gradleInstalled: boolean;
  adbInstalled: boolean;
  files: Array<{ name: string; size: number; content: string }>;
  note: string;
}

interface OpenIdeTab {
  path: string;
  language: string;
  content: string;
  savedContent: string;
}

export interface MasterIdeViewProps {
  onAskCodingAgent?: (prompt: string) => void;
  initialProjectId?: string;
}

export const MasterIdeView: React.FC<MasterIdeViewProps> = ({
  onAskCodingAgent,
  initialProjectId,
}) => {
  const [projects, setProjects] = useState<IdeProjectSummary[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>(initialProjectId || "");
  const [loadingProjects, setLoadingProjects] = useState(true);

  const [openTabs, setOpenTabs] = useState<OpenIdeTab[]>([]);
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null);
  const [savingFile, setSavingFile] = useState(false);

  const [showPreview, setShowPreview] = useState(true);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [previewSrcDoc, setPreviewSrcDoc] = useState<string>("");

  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");

  const [bottomTab, setBottomTab] = useState<BottomDrawerTab>("output");
  const [runningCmd, setRunningCmd] = useState(false);
  const [terminalResults, setTerminalResults] = useState<IdeCommandResult[]>([]);

  const [gitStatus, setGitStatus] = useState<IdeGitStatus | null>(null);
  const [gitDiff, setGitDiff] = useState("");
  const [commitMsg, setCommitMsg] = useState("");
  const [gitBusy, setGitBusy] = useState(false);

  const [snapshots, setSnapshots] = useState<IdeSnapshotSummary[]>([]);
  const [snapshotLabel, setSnapshotLabel] = useState("");

  const [androidReport, setAndroidReport] = useState<AndroidCompanionReport | null>(null);
  const [selectedAndroidFile, setSelectedAndroidFile] = useState<string | null>(null);

  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newProjectId, setNewProjectId] = useState("");
  const [newProjectTemplate, setNewProjectTemplate] = useState<IdeTemplateId>("web-starter");

  const [newEntryOpen, setNewEntryOpen] = useState<"file" | "folder" | null>(null);
  const [newEntryPath, setNewEntryPath] = useState("");

  const [agentDrawerOpen, setAgentDrawerOpen] = useState(false);
  const [agentPrompt, setAgentPrompt] = useState("");
  const [agentBusy, setAgentBusy] = useState(false);
  const [agentReport, setAgentReport] = useState<{
    summary: string;
    appliedChanges: Array<{ path: string; action: string }>;
    providerUsed?: string;
    modelUsed?: string;
  } | null>(null);

  const [globalSearchQuery, setGlobalSearchQuery] = useState("");
  const [globalSearchResults, setGlobalSearchResults] = useState<
    Array<{ projectId: string; path: string; line: number; snippet: string }>
  >([]);
  const [convertInput, setConvertInput] = useState('[{"name":"AERIS","status":"Production Ready"},{"name":"MASTER IDE","status":"Tested"}]');
  const [convertFrom, setConvertFrom] = useState<"json" | "csv">("json");
  const [convertTo, setConvertTo] = useState<"json" | "csv" | "markdown">("markdown");
  const [convertOutput, setConvertOutput] = useState("");

  const [notice, setNotice] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null,
    [projects, activeProjectId]
  );

  const activeTab = useMemo(
    () => openTabs.find((t) => t.path === activeFilePath) ?? null,
    [openTabs, activeFilePath]
  );

  const dirtyCount = useMemo(
    () => openTabs.filter((t) => t.content !== t.savedContent).length,
    [openTabs]
  );

  const loadProjects = useCallback(async (preferredId?: string) => {
    setLoadingProjects(true);
    try {
      const resp = await fetch("/api/ide/projects");
      if (!resp.ok) throw new Error("Failed to load IDE workspaces.");
      const data = (await resp.json()) as { projects?: IdeProjectSummary[] };
      const list = data.projects ?? [];
      setProjects(list);
      if (list.length > 0) {
        setActiveProjectId((prev) => {
          const target = preferredId || prev;
          return list.some((p) => p.id === target) ? target : list[0].id;
        });
      } else {
        setActiveProjectId("");
      }
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Unable to load IDE projects.",
      });
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  useEffect(() => {
    void loadProjects(initialProjectId);
  }, [initialProjectId, loadProjects]);

  const openFileInEditor = useCallback(
    async (projectId: string, filePath: string) => {
      const existing = openTabs.find((t) => t.path === filePath);
      if (existing) {
        setActiveFilePath(filePath);
        return;
      }
      try {
        const resp = await fetch(
          `/api/ide/projects/${encodeURIComponent(projectId)}/files?path=${encodeURIComponent(filePath)}`
        );
        const data = (await resp.json()) as {
          file?: { path: string; content: string; language: string };
          error?: string;
        };
        if (!resp.ok || !data.file) throw new Error(data.error || "Failed to open file.");
        const loaded: OpenIdeTab = {
          path: data.file.path,
          language: data.file.language,
          content: data.file.content,
          savedContent: data.file.content,
        };
        setOpenTabs((prev) => [...prev.filter((t) => t.path !== loaded.path), loaded]);
        setActiveFilePath(loaded.path);
      } catch (err) {
        setNotice({
          type: "error",
          text: err instanceof Error ? err.message : "Failed to read file.",
        });
      }
    },
    [openTabs]
  );

  // When switching projects, reset tabs and auto-open primary entry file
  useEffect(() => {
    if (!activeProject) {
      setOpenTabs([]);
      setActiveFilePath(null);
      return;
    }
    setOpenTabs([]);
    setActiveFilePath(null);
    const filesOnly = activeProject.files.filter((f) => f.type === "file");
    const entry =
      filesOnly.find((f) => f.path === "index.html") ||
      filesOnly.find((f) => f.path === "index.ts") ||
      filesOnly.find((f) => f.path === "main.py") ||
      filesOnly.find((f) => f.path === "app.js") ||
      filesOnly[0];

    if (entry) {
      void (async () => {
        try {
          const resp = await fetch(
            `/api/ide/projects/${encodeURIComponent(activeProject.id)}/files?path=${encodeURIComponent(entry.path)}`
          );
          const data = (await resp.json()) as {
            file?: { path: string; content: string; language: string };
          };
          if (resp.ok && data.file) {
            setOpenTabs([
              {
                path: data.file.path,
                language: data.file.language,
                content: data.file.content,
                savedContent: data.file.content,
              },
            ]);
            setActiveFilePath(data.file.path);
          }
        } catch {
          // ignore
        }
      })();
    }
  }, [activeProject?.id]);

  // Build sandboxed live HTML/CSS/JS srcDoc preview whenever HTML project files change
  const refreshLivePreview = useCallback(async () => {
    if (!activeProject) {
      setPreviewSrcDoc("");
      return;
    }
    const hasHtml = activeProject.files.some((f) => f.path === "index.html");
    if (!hasHtml) {
      setPreviewSrcDoc("");
      return;
    }

    const readLatest = async (rel: string): Promise<string | null> => {
      const open = openTabs.find((t) => t.path === rel);
      if (open) return open.content;
      try {
        const resp = await fetch(
          `/api/ide/projects/${encodeURIComponent(activeProject.id)}/files?path=${encodeURIComponent(rel)}`
        );
        if (!resp.ok) return null;
        const data = (await resp.json()) as { file?: { content: string } };
        return data.file?.content ?? null;
      } catch {
        return null;
      }
    };

    const html = await readLatest("index.html");
    if (!html) {
      setPreviewSrcDoc("");
      return;
    }
    const css = await readLatest("styles.css");
    const js = await readLatest("app.js");

    let composed = html;
    if (css !== null) {
      if (/<link[^>]+href=["'](?:\.\/)?styles\.css["'][^>]*>/i.test(composed)) {
        composed = composed.replace(
          /<link[^>]+href=["'](?:\.\/)?styles\.css["'][^>]*>/i,
          `<style>\n${css}\n</style>`
        );
      } else {
        composed = composed.replace("</head>", `<style>\n${css}\n</style>\n</head>`);
      }
    }
    if (js !== null) {
      const safeJs = js.replace(/<\/script>/gi, "<\\/script>");
      if (/<script[^>]+src=["'](?:\.\/)?app\.js["'][^>]*>\s*<\/script>/i.test(composed)) {
        composed = composed.replace(
          /<script[^>]+src=["'](?:\.\/)?app\.js["'][^>]*>\s*<\/script>/i,
          `<script>\n${safeJs}\n</script>`
        );
      } else {
        composed = composed.replace("</body>", `<script>\n${safeJs}\n</script>\n</body>`);
      }
    }
    setPreviewSrcDoc(composed);
  }, [activeProject, openTabs]);

  useEffect(() => {
    if (!showPreview) return;
    const timer = window.setTimeout(() => {
      void refreshLivePreview();
    }, 220);
    return () => window.clearTimeout(timer);
  }, [showPreview, refreshLivePreview, previewNonce]);

  const handleSaveFile = useCallback(
    async (tabToSave?: OpenIdeTab) => {
      const target = tabToSave ?? activeTab;
      if (!activeProject || !target) return;
      setSavingFile(true);
      setNotice(null);
      try {
        const resp = await fetch(
          `/api/ide/projects/${encodeURIComponent(activeProject.id)}/files`,
          {
            method: "PUT",
            headers: getAuthHeaders({ "Content-Type": "application/json" }),
            body: JSON.stringify({
              path: target.path,
              content: target.content,
            }),
          }
        );
        const data = (await resp.json()) as { error?: string };
        if (!resp.ok) throw new Error(data.error || "Failed to save file.");
        setOpenTabs((prev) =>
          prev.map((t) => (t.path === target.path ? { ...t, savedContent: target.content } : t))
        );
        setNotice({ type: "ok", text: `Saved ${target.path}` });
        setPreviewNonce((n) => n + 1);
      } catch (err) {
        setNotice({
          type: "error",
          text: err instanceof Error ? err.message : "Save failed.",
        });
      } finally {
        setSavingFile(false);
      }
    },
    [activeProject, activeTab]
  );

  // Keyboard shortcuts: Cmd/Ctrl+S to save, Cmd/Ctrl+F to find
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSaveFile();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFindOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSaveFile]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = newProjectId.trim().replace(/\s+/g, "-");
    if (!cleanId) return;
    setNotice(null);
    try {
      const resp = await fetch("/api/ide/projects", {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ id: cleanId, template: newProjectTemplate }),
      });
      const data = (await resp.json()) as { project?: IdeProjectSummary; error?: string };
      if (!resp.ok || !data.project) throw new Error(data.error || "Project creation failed.");
      setNewProjectOpen(false);
      setNewProjectId("");
      setNotice({ type: "ok", text: `Created workspace '${data.project.id}'.` });
      await loadProjects(data.project.id);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to create project.",
      });
    }
  };

  const handleDeleteProject = async () => {
    if (!activeProject) return;
    setNotice(null);
    try {
      const resp = await fetch(
        `/api/ide/projects/${encodeURIComponent(activeProject.id)}`,
        { method: "DELETE", headers: getAuthHeaders() }
      );
      if (!resp.ok) throw new Error("Delete workspace failed.");
      setNotice({ type: "ok", text: `Deleted workspace '${activeProject.id}'.` });
      await loadProjects();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Delete failed.",
      });
    }
  };

  const handleCreateEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject || !newEntryOpen || !newEntryPath.trim()) return;
    const cleanPath = newEntryPath.trim().replace(/^\/+/, "");
    setNotice(null);
    try {
      const resp = await fetch(
        `/api/ide/projects/${encodeURIComponent(activeProject.id)}/files`,
        {
          method: "PUT",
          headers: getAuthHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify(
            newEntryOpen === "folder"
              ? { path: cleanPath, type: "folder" }
              : { path: cleanPath, content: "" }
          ),
        }
      );
      const data = (await resp.json()) as { error?: string };
      if (!resp.ok) throw new Error(data.error || "Creation failed.");
      setNewEntryOpen(null);
      setNewEntryPath("");
      await loadProjects(activeProject.id);
      if (newEntryOpen === "file") {
        await openFileInEditor(activeProject.id, cleanPath);
      }
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to create item.",
      });
    }
  };

  const handleDeleteFile = async (relPath: string) => {
    if (!activeProject) return;
    try {
      const resp = await fetch(
        `/api/ide/projects/${encodeURIComponent(activeProject.id)}/files?path=${encodeURIComponent(relPath)}`,
        { method: "DELETE", headers: getAuthHeaders() }
      );
      if (!resp.ok) throw new Error("Delete failed.");
      setOpenTabs((prev) => prev.filter((t) => t.path !== relPath));
      if (activeFilePath === relPath) {
        setActiveFilePath(null);
      }
      await loadProjects(activeProject.id);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to delete file.",
      });
    }
  };

  const handleRunCommand = async (mode: IdeRunMode) => {
    if (!activeProject) return;
    if (activeTab && activeTab.content !== activeTab.savedContent) {
      await handleSaveFile(activeTab);
    }
    setRunningCmd(true);
    setBottomTab(mode === "diagnostics" || mode === "test" ? "tests" : "output");
    try {
      const resp = await fetch(
        `/api/ide/projects/${encodeURIComponent(activeProject.id)}/run`,
        {
          method: "POST",
          headers: getAuthHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            mode,
            entryFile:
              mode === "node" && activeTab?.path.endsWith(".js")
                ? activeTab.path
                : mode === "tsx" && activeTab?.path.endsWith(".ts")
                ? activeTab.path
                : mode === "python" && activeTab?.path.endsWith(".py")
                ? activeTab.path
                : undefined,
          }),
        }
      );
      const data = (await resp.json()) as { result?: IdeCommandResult; error?: string };
      if (!resp.ok || !data.result) throw new Error(data.error || "Run failed.");
      setTerminalResults((prev) => [data.result!, ...prev].slice(0, 12));
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Execution failed.",
      });
    } finally {
      setRunningCmd(false);
    }
  };

  const loadGitState = useCallback(async () => {
    if (!activeProject) return;
    try {
      const [statusResp, diffResp] = await Promise.all([
        fetch(`/api/ide/projects/${encodeURIComponent(activeProject.id)}/git/status`),
        fetch(`/api/ide/projects/${encodeURIComponent(activeProject.id)}/git/diff`),
      ]);
      if (statusResp.ok) {
        const sData = (await statusResp.json()) as { status?: IdeGitStatus };
        setGitStatus(sData.status ?? null);
      }
      if (diffResp.ok) {
        const dData = (await diffResp.json()) as { diff?: string };
        setGitDiff(dData.diff ?? "");
      }
    } catch {
      // ignore
    }
  }, [activeProject]);

  const loadSnapshots = useCallback(async () => {
    if (!activeProject) return;
    try {
      const resp = await fetch(
        `/api/ide/projects/${encodeURIComponent(activeProject.id)}/snapshots`
      );
      if (resp.ok) {
        const data = (await resp.json()) as { snapshots?: IdeSnapshotSummary[] };
        setSnapshots(data.snapshots ?? []);
      }
    } catch {
      // ignore
    }
  }, [activeProject]);

  const loadAndroidReport = useCallback(async () => {
    try {
      const resp = await fetch("/api/ide/android-companion");
      if (resp.ok) {
        const data = (await resp.json()) as AndroidCompanionReport;
        setAndroidReport(data);
        if (!selectedAndroidFile && data.files.length > 0) {
          setSelectedAndroidFile(data.files[0].name);
        }
      }
    } catch {
      // ignore
    }
  }, [selectedAndroidFile]);

  useEffect(() => {
    if (bottomTab === "git") void loadGitState();
    else if (bottomTab === "snapshots") void loadSnapshots();
    else if (bottomTab === "android") void loadAndroidReport();
  }, [bottomTab, loadAndroidReport, loadGitState, loadSnapshots]);

  const handleGitCommit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    setGitBusy(true);
    try {
      const resp = await fetch(
        `/api/ide/projects/${encodeURIComponent(activeProject.id)}/git/commit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: commitMsg.trim() || "Workspace commit" }),
        }
      );
      const data = (await resp.json()) as { committed?: boolean; output?: string; error?: string };
      if (!resp.ok) throw new Error(data.error || "Git commit failed.");
      setCommitMsg("");
      setNotice({ type: "ok", text: data.output || "Commit processed." });
      await loadGitState();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Commit failed.",
      });
    } finally {
      setGitBusy(false);
    }
  };

  const handleCreateSnapshot = async () => {
    if (!activeProject) return;
    try {
      const resp = await fetch(
        `/api/ide/projects/${encodeURIComponent(activeProject.id)}/snapshots`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ label: snapshotLabel.trim() || undefined }),
        }
      );
      if (!resp.ok) throw new Error("Snapshot failed.");
      setSnapshotLabel("");
      setNotice({ type: "ok", text: "Workspace snapshot saved." });
      setBottomTab("snapshots");
      await loadSnapshots();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save snapshot.",
      });
    }
  };

  const handleRollbackSnapshot = async (snapshotId: string) => {
    if (!activeProject) return;
    try {
      const resp = await fetch(
        `/api/ide/projects/${encodeURIComponent(activeProject.id)}/rollback`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ snapshotId }),
        }
      );
      if (!resp.ok) throw new Error("Rollback failed.");
      setOpenTabs([]);
      setActiveFilePath(null);
      setNotice({ type: "ok", text: "Rolled back workspace to selected snapshot." });
      await loadProjects(activeProject.id);
      await loadSnapshots();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Rollback failed.",
      });
    }
  };

  const handleGenerateReadme = async () => {
    if (!activeProject) return;
    try {
      const resp = await fetch(
        `/api/ide/projects/${encodeURIComponent(activeProject.id)}/docs`,
        { method: "POST", headers: getAuthHeaders() }
      );
      const data = (await resp.json()) as {
        doc?: { path: string; content: string };
        error?: string;
      };
      if (!resp.ok || !data.doc) throw new Error(data.error || "README generation failed.");
      setNotice({ type: "ok", text: "Generated README.md from workspace structure." });
      await loadProjects(activeProject.id);
      setOpenTabs((prev) => [
        ...prev.filter((t) => t.path !== "README.md"),
        {
          path: "README.md",
          language: "markdown",
          content: data.doc!.content,
          savedContent: data.doc!.content,
        },
      ]);
      setActiveFilePath("README.md");
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to generate README.",
      });
    }
  };

  const handleRunSandboxCodingAgent = async () => {
    if (!activeProject || !agentPrompt.trim() || agentBusy) return;
    setAgentBusy(true);
    setNotice(null);
    try {
      const resp = await fetch(
        `/api/ide/projects/${encodeURIComponent(activeProject.id)}/agent`,
        {
          method: "POST",
          headers: getAuthHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            instruction: agentPrompt.trim(),
            targetFile: activeTab?.path,
          }),
        }
      );
      const data = (await resp.json()) as {
        result?: {
          summary?: string;
          appliedChanges?: Array<{ path: string; action: string }>;
          diagnosticsResult?: IdeCommandResult;
          testResult?: IdeCommandResult;
          providerUsed?: string;
          modelUsed?: string;
        };
        error?: string;
      };
      if (!resp.ok || !data.result) throw new Error(data.error || "Coding Agent execution failed.");
      const agentOut = data.result;
      setAgentReport({
        summary: agentOut.summary || "Sandbox changes applied.",
        appliedChanges: agentOut.appliedChanges ?? [],
        providerUsed: agentOut.providerUsed,
        modelUsed: agentOut.modelUsed,
      });
      const resultsToAdd: IdeCommandResult[] = [];
      if (agentOut.testResult) resultsToAdd.push(agentOut.testResult);
      if (agentOut.diagnosticsResult) resultsToAdd.push(agentOut.diagnosticsResult);
      if (resultsToAdd.length > 0) {
        setTerminalResults((prev) => [...resultsToAdd, ...prev].slice(0, 12));
        setBottomTab("tests");
      }
      setNotice({
        type: "ok",
        text: `Agent updated ${(agentOut.appliedChanges ?? []).length} file(s) with pre-edit snapshot.`,
      });
      await loadProjects(activeProject.id);
      await loadSnapshots();
      if (agentOut.appliedChanges?.[0]?.path) {
        setOpenTabs((prev) =>
          prev.filter(
            (t) => !agentOut.appliedChanges!.some((c) => c.path === t.path)
          )
        );
        await openFileInEditor(activeProject.id, agentOut.appliedChanges[0].path);
      }
      setPreviewNonce((n) => n + 1);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Coding Agent run failed.",
      });
    } finally {
      setAgentBusy(false);
    }
  };

  const handleGlobalSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = globalSearchQuery.trim();
    if (!q) return;
    try {
      const resp = await fetch(`/api/ide/search?q=${encodeURIComponent(q)}`);
      const data = (await resp.json()) as {
        matches?: Array<{ projectId: string; path: string; line: number; snippet: string }>;
      };
      setGlobalSearchResults(data.matches ?? []);
    } catch {
      setNotice({ type: "error", text: "Search failed." });
    }
  };

  const handleConvertData = async () => {
    try {
      const resp = await fetch("/api/ide/convert", {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          input: convertInput,
          fromFormat: convertFrom,
          toFormat: convertTo,
        }),
      });
      const data = (await resp.json()) as { output?: string; error?: string };
      if (!resp.ok) throw new Error(data.error || "Conversion failed.");
      setConvertOutput(data.output ?? "");
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Conversion failed.",
      });
    }
  };

  const lineCount = useMemo(() => {
    if (!activeTab) return 1;
    return Math.max(1, activeTab.content.split("\n").length);
  }, [activeTab]);

  const findMatchesCount = useMemo(() => {
    if (!activeTab || !findQuery.trim()) return 0;
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const m = activeTab.content.match(new RegExp(escaped, "gi"));
    return m ? m.length : 0;
  }, [activeTab, findQuery]);

  const defaultRunMode: IdeRunMode = useMemo(() => {
    if (activeTab?.path.endsWith(".py") || activeProject?.template === "python-tool") return "python";
    if (activeTab?.path.endsWith(".ts") || activeProject?.template === "node-ts-cli") return "tsx";
    return "node";
  }, [activeProject?.template, activeTab?.path]);

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-black text-neutral-100">
      {/* Top IDE Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800 bg-[#09090b] px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
            <Code2 className="h-4 w-4 text-sky-400" />
            <span className="font-display">MASTER IDE 1.0</span>
          </div>

          <select
            aria-label="Select IDE Project"
            value={activeProject?.id ?? ""}
            onChange={(e) => setActiveProjectId(e.target.value)}
            className="min-h-[34px] rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-xs text-white focus:border-neutral-600 focus:outline-none"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id} ({p.fileCount} files)
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setNewProjectOpen((v) => !v)}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-xs text-neutral-200 hover:border-neutral-600 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Project</span>
          </button>

          {activeProject && projects.length > 1 && (
            <button
              type="button"
              onClick={() => void handleDeleteProject()}
              title="Delete current project"
              aria-label="Delete current project"
              className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-neutral-800 bg-black px-2 py-1 text-xs text-neutral-400 hover:text-rose-400 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {activeTab && (
            <button
              type="button"
              disabled={savingFile || activeTab.content === activeTab.savedContent}
              onClick={() => void handleSaveFile()}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-neutral-700 bg-black px-2.5 py-1 text-xs font-medium text-white hover:border-neutral-500 disabled:opacity-40 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Save{dirtyCount > 0 ? ` (${dirtyCount})` : ""}</span>
            </button>
          )}

          <button
            type="button"
            disabled={runningCmd || !activeProject}
            onClick={() => void handleRunCommand(defaultRunMode)}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white px-3 py-1 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
          >
            {runningCmd ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            <span>Run ({defaultRunMode.toUpperCase()})</span>
          </button>

          <button
            type="button"
            disabled={runningCmd || !activeProject}
            onClick={() => void handleRunCommand("test")}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-xs text-neutral-200 hover:border-neutral-600 cursor-pointer"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span>Tests</span>
          </button>

          <button
            type="button"
            disabled={runningCmd || !activeProject}
            onClick={() => void handleRunCommand("diagnostics")}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-xs text-neutral-200 hover:border-neutral-600 cursor-pointer"
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>Lint</span>
          </button>

          <button
            type="button"
            disabled={!activeProject}
            onClick={() => void handleGenerateReadme()}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-xs text-neutral-200 hover:border-neutral-600 cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">README</span>
          </button>

          <button
            type="button"
            disabled={!activeProject}
            onClick={() => void handleCreateSnapshot()}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-xs text-neutral-200 hover:border-neutral-600 cursor-pointer"
          >
            <Camera className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Snapshot</span>
          </button>

          {activeProject && (
            <a
              href={`/api/ide/projects/${encodeURIComponent(activeProject.id)}/export.zip`}
              download={`${activeProject.id}.zip`}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-xs text-neutral-200 hover:border-neutral-600"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">ZIP</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 py-1 text-xs cursor-pointer ${
              showPreview
                ? "border-sky-500/40 bg-sky-950/30 text-sky-200"
                : "border-neutral-800 bg-black text-neutral-300"
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Preview</span>
          </button>

          <button
            type="button"
            onClick={() => setAgentDrawerOpen((v) => !v)}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 py-1 text-xs cursor-pointer ${
              agentDrawerOpen
                ? "border-white bg-white text-black font-semibold"
                : "border-neutral-800 bg-black text-neutral-200 hover:border-neutral-600"
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            <span>AI Agent</span>
          </button>
        </div>
      </div>

      {/* New Project Form */}
      {newProjectOpen && (
        <form
          onSubmit={handleCreateProject}
          className="flex flex-wrap items-center gap-2 border-b border-neutral-800 bg-[#0d0d0f] px-4 py-2.5 text-xs"
        >
          <input
            type="text"
            required
            value={newProjectId}
            onChange={(e) => setNewProjectId(e.target.value)}
            placeholder="Project slug (e.g. neural-dashboard)"
            className="min-h-[36px] w-56 rounded-lg border border-neutral-700 bg-black px-3 py-1 text-white focus:outline-none"
          />
          <select
            value={newProjectTemplate}
            onChange={(e) => setNewProjectTemplate(e.target.value as IdeTemplateId)}
            className="min-h-[36px] rounded-lg border border-neutral-700 bg-black px-2.5 py-1 text-white focus:outline-none"
          >
            <option value="web-starter">Web Starter (HTML/CSS/JS)</option>
            <option value="node-ts-cli">Node + TypeScript CLI</option>
            <option value="python-tool">Python Tool + Unit Tests</option>
          </select>
          <button
            type="submit"
            className="min-h-[36px] rounded-lg bg-white px-3.5 py-1 font-semibold text-black hover:bg-neutral-200 cursor-pointer"
          >
            Create Workspace
          </button>
          <button
            type="button"
            onClick={() => setNewProjectOpen(false)}
            className="min-h-[36px] rounded-lg border border-neutral-800 px-3 py-1 text-neutral-400 hover:text-white cursor-pointer"
          >
            Cancel
          </button>
        </form>
      )}

      {notice && (
        <div
          className={`flex items-center justify-between gap-2 border-b px-4 py-2 text-xs ${
            notice.type === "ok"
              ? "border-neutral-800 bg-[#0d0d0f] text-neutral-200"
              : "border-rose-500/40 bg-rose-950/30 text-rose-200"
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {notice.type === "ok" && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
            <span>{notice.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-neutral-400 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left File Explorer */}
        <aside className="w-56 shrink-0 border-r border-neutral-800 bg-[#09090b] flex flex-col">
          <div className="flex items-center justify-between border-b border-neutral-800 px-3 py-2 text-[11px] font-semibold text-neutral-400 uppercase tracking-wider">
            <span>Files</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="New File"
                aria-label="New IDE file"
                onClick={() => {
                  setNewEntryOpen("file");
                  setNewEntryPath("");
                }}
                className="rounded p-1 text-neutral-400 hover:bg-neutral-800 hover:text-white cursor-pointer"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="New Folder"
                aria-label="New IDE folder"
                onClick={() => {
                  setNewEntryOpen("folder");
                  setNewEntryPath("");
                }}
                className="rounded p-1 text-neutral-400 hover:bg-neutral-800 hover:text-white cursor-pointer"
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Refresh Workspace"
                onClick={() => void loadProjects(activeProject?.id)}
                className="rounded p-1 text-neutral-400 hover:bg-neutral-800 hover:text-white cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
              </button>
            </div>
          </div>

          {newEntryOpen && (
            <form onSubmit={handleCreateEntry} className="border-b border-neutral-800 p-2 space-y-1.5">
              <input
                autoFocus
                type="text"
                value={newEntryPath}
                onChange={(e) => setNewEntryPath(e.target.value)}
                placeholder={newEntryOpen === "folder" ? "src/utils" : "src/helper.ts"}
                className="w-full rounded border border-neutral-700 bg-black px-2 py-1 text-xs text-white focus:outline-none"
              />
              <div className="flex justify-end gap-1">
                <button
                  type="button"
                  onClick={() => setNewEntryOpen(null)}
                  className="rounded px-2 py-0.5 text-[11px] text-neutral-400 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-black cursor-pointer"
                >
                  Add
                </button>
              </div>
            </form>
          )}

          <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
            {loadingProjects ? (
              <div className="p-3 text-xs text-neutral-500">Loading files...</div>
            ) : !activeProject || activeProject.files.length === 0 ? (
              <div className="p-3 text-xs text-neutral-500">No files in workspace.</div>
            ) : (
              activeProject.files.map((node) => {
                const isSelected = activeFilePath === node.path;
                return (
                  <div
                    key={node.path}
                    className={`group flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-xs ${
                      isSelected
                        ? "bg-neutral-800 text-white"
                        : "text-neutral-400 hover:bg-neutral-900 hover:text-neutral-200"
                    }`}
                  >
                    <button
                      type="button"
                      disabled={node.type === "folder"}
                      onClick={() => void openFileInEditor(activeProject.id, node.path)}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left cursor-pointer disabled:cursor-default"
                    >
                      {node.type === "folder" ? (
                        <FolderOpen className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                      ) : (
                        <FileCode2 className="h-3.5 w-3.5 text-neutral-400 shrink-0" />
                      )}
                      <span className="truncate font-mono text-[11px]">{node.path}</span>
                    </button>
                    {node.type === "file" && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteFile(node.path)}
                        aria-label={`Delete ${node.path}`}
                        className="opacity-0 group-hover:opacity-100 rounded p-0.5 text-neutral-500 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Center Editor + Preview + Bottom Drawer */}
        <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
          {/* Open Tabs Bar */}
          <div className="flex items-center justify-between border-b border-neutral-800 bg-[#0d0d0f] px-2">
            <div className="flex items-center overflow-x-auto">
              {openTabs.map((tab) => {
                const dirty = tab.content !== tab.savedContent;
                const active = tab.path === activeFilePath;
                return (
                  <div
                    key={tab.path}
                    className={`flex items-center gap-2 border-r border-neutral-800 px-3 py-2 text-xs font-mono ${
                      active ? "bg-black text-white" : "text-neutral-400 hover:text-neutral-200"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveFilePath(tab.path)}
                      className="cursor-pointer"
                    >
                      {tab.path}
                      {dirty ? " •" : ""}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const remaining = openTabs.filter((t) => t.path !== tab.path);
                        setOpenTabs(remaining);
                        if (activeFilePath === tab.path) {
                          setActiveFilePath(remaining[0]?.path ?? null);
                        }
                      }}
                      aria-label={`Close ${tab.path}`}
                      className="text-neutral-500 hover:text-white cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setFindOpen((v) => !v)}
              title="Find in file (Ctrl+F)"
              className="mr-1 rounded p-1.5 text-neutral-400 hover:text-white cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
            </button>
          </div>

          {findOpen && activeTab && (
            <div className="flex items-center gap-2 border-b border-neutral-800 bg-[#0d0d0f] px-3 py-1.5 text-xs">
              <Search className="h-3.5 w-3.5 text-neutral-400" />
              <input
                autoFocus
                type="text"
                value={findQuery}
                onChange={(e) => setFindQuery(e.target.value)}
                placeholder="Find text in active file..."
                className="flex-1 bg-transparent text-white focus:outline-none"
              />
              <span className="font-mono text-[11px] text-neutral-400 tabular-nums">
                {findMatchesCount} match(es)
              </span>
              <button
                type="button"
                onClick={() => setFindOpen(false)}
                className="text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Editor & Live Preview Split */}
          <div className="flex flex-1 min-h-0 overflow-hidden">
            {/* Code Editor Pane */}
            <div className="flex flex-1 min-w-0 bg-[#04070f] overflow-hidden">
              {activeTab ? (
                <div className="flex flex-1 overflow-auto font-mono text-xs leading-6">
                  <div
                    aria-hidden="true"
                    className="select-none border-r border-neutral-800/80 bg-[#090d16] px-2.5 py-3 text-right text-neutral-600 tabular-nums"
                  >
                    {Array.from({ length: lineCount }).map((_, idx) => (
                      <div key={idx}>{idx + 1}</div>
                    ))}
                  </div>
                  <textarea
                    aria-label={`Code editor for ${activeTab.path}`}
                    spellCheck={false}
                    value={activeTab.content}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setOpenTabs((prev) =>
                        prev.map((t) =>
                          t.path === activeTab.path ? { ...t, content: nextVal } : t
                        )
                      );
                    }}
                    className="flex-1 min-w-[260px] resize-none bg-transparent p-3 text-neutral-100 focus:outline-none leading-6"
                  />
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-neutral-500">
                  <Code2 className="h-8 w-8 mb-2 text-neutral-600" />
                  <p>Select a file from the explorer to inspect or edit.</p>
                </div>
              )}
            </div>

            {/* Live Web Preview Pane (strictly sandboxed iframe without allow-same-origin) */}
            {showPreview && previewSrcDoc && (
              <div className="hidden lg:flex w-[42%] flex-col border-l border-neutral-800 bg-black">
                <div className="flex items-center justify-between border-b border-neutral-800 bg-[#09090b] px-3 py-1.5 text-[11px] text-neutral-300">
                  <span className="font-mono">Live Web Preview (Sandboxed)</span>
                  <button
                    type="button"
                    onClick={() => setPreviewNonce((n) => n + 1)}
                    className="inline-flex items-center gap-1 text-neutral-400 hover:text-white cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Reload</span>
                  </button>
                </div>
                <iframe
                  key={`${activeProject?.id}-${previewNonce}`}
                  title="MASTER IDE Live Preview"
                  sandbox="allow-scripts"
                  srcDoc={previewSrcDoc}
                  className="flex-1 w-full bg-[#050811]"
                />
              </div>
            )}

            {/* Quick AI Coding Agent Drawer */}
            {agentDrawerOpen && (
              <div className="w-80 shrink-0 border-l border-neutral-800 bg-[#09090b] p-3 flex flex-col justify-between gap-3 overflow-y-auto">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-white">
                    <span className="inline-flex items-center gap-1.5">
                      <Bot className="h-4 w-4 text-sky-400" />
                      <span>AERIS Coding Agent</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setAgentDrawerOpen(false)}
                      className="text-neutral-400 hover:text-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="text-[11px] text-neutral-400">
                    Edits files directly inside <span className="font-mono">.aether-projects/{activeProject?.id}</span> with automatic pre-edit snapshots &amp; test execution.
                  </p>
                  <textarea
                    rows={4}
                    value={agentPrompt}
                    onChange={(e) => setAgentPrompt(e.target.value)}
                    placeholder="e.g., Add unit tests or create utils/formatter.js..."
                    className="w-full rounded-xl border border-neutral-800 bg-black p-2.5 text-xs text-white focus:border-neutral-600 focus:outline-none"
                  />

                  {agentReport && (
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-2.5 text-[11px] space-y-1">
                      <div className="font-semibold text-emerald-300">
                        {agentReport.providerUsed ? `Via ${agentReport.providerUsed}` : "Sandbox Applied"}
                      </div>
                      <p className="text-neutral-200">{agentReport.summary}</p>
                      {agentReport.appliedChanges.length > 0 && (
                        <div className="font-mono text-[10px] text-sky-300">
                          {agentReport.appliedChanges.map((c) => `${c.action}: ${c.path}`).join(", ")}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={!activeProject || !agentPrompt.trim() || agentBusy}
                    onClick={() => void handleRunSandboxCodingAgent()}
                    className="w-full min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-40 cursor-pointer"
                  >
                    {agentBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{agentBusy ? "Applying in Sandbox..." : "Run Agent in Sandbox"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!onAskCodingAgent || !agentPrompt.trim()}
                    onClick={() => {
                      if (!onAskCodingAgent || !agentPrompt.trim()) return;
                      const contextSnippet = activeTab
                        ? `\n\nActive IDE file (${activeProject?.id}/${activeTab.path}):\n\`\`\`${activeTab.language}\n${activeTab.content.slice(0, 3000)}\n\`\`\``
                        : "";
                      onAskCodingAgent(`${agentPrompt.trim()}${contextSnippet}`);
                    }}
                    className="w-full min-h-[34px] rounded-xl border border-neutral-700 bg-black px-3 py-1.5 text-xs font-medium text-neutral-200 hover:text-white disabled:opacity-40 cursor-pointer"
                  >
                    Send to Chat Instead →
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Output / Tests / Git / Snapshots / Tools / Android Drawer */}
          <div className="h-52 shrink-0 border-t border-neutral-800 bg-[#09090b] flex flex-col">
            <div className="flex flex-wrap items-center gap-1 border-b border-neutral-800 px-3 py-1.5 text-[11px]">
              {(
                [
                  { id: "output", label: "Terminal & Output", icon: Terminal },
                  { id: "tests", label: "Tests & Diagnostics", icon: FlaskConical },
                  { id: "git", label: "Git & Diff", icon: GitBranch },
                  { id: "snapshots", label: "Snapshots & Rollback", icon: History },
                  { id: "tools", label: "Search & Convert", icon: Search },
                  { id: "android", label: "Android Companion", icon: Smartphone },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = bottomTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setBottomTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium cursor-pointer ${
                      active ? "bg-neutral-800 text-white" : "text-neutral-400 hover:text-white"
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex-1 overflow-y-auto p-3 text-xs">
              {(bottomTab === "output" || bottomTab === "tests") && (
                <div className="space-y-2">
                  {terminalResults.length === 0 ? (
                    <p className="text-neutral-500">
                      Click Run, Tests, or Lint in the toolbar to execute sandboxed checks inside `.aether-projects/`.
                    </p>
                  ) : (
                    terminalResults.map((res, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-neutral-800 bg-black p-2.5 font-mono text-[11px] space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className={res.ok ? "text-emerald-400" : "text-rose-400"}>
                            [{res.mode.toUpperCase()}] $ {res.command} ·{" "}
                            {res.ok ? "PASS" : `EXIT ${res.exitCode ?? 1}`}
                          </span>
                          <span className="text-neutral-500 tabular-nums">{res.durationMs}ms</span>
                        </div>
                        {res.stdout && (
                          <pre className="whitespace-pre-wrap text-neutral-200">{res.stdout}</pre>
                        )}
                        {res.stderr && (
                          <pre className="whitespace-pre-wrap text-rose-300">{res.stderr}</pre>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {bottomTab === "git" && (
                <div className="space-y-2.5">
                  <form onSubmit={handleGitCommit} className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] text-neutral-400">
                      Branch: {gitStatus?.branch ?? "main"} ({gitStatus?.changes.length ?? 0} changed)
                    </span>
                    <input
                      type="text"
                      value={commitMsg}
                      onChange={(e) => setCommitMsg(e.target.value)}
                      placeholder="Commit message..."
                      className="flex-1 min-w-[180px] rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-xs text-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={gitBusy}
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                    >
                      <GitCommit className="h-3 w-3" />
                      <span>{gitBusy ? "Committing..." : "Commit All"}</span>
                    </button>
                  </form>
                  <pre className="rounded-xl border border-neutral-800 bg-black p-2.5 font-mono text-[11px] text-neutral-300 whitespace-pre-wrap">
                    {gitDiff || "No working tree changes."}
                  </pre>
                  {gitStatus && gitStatus.recentCommits.length > 0 && (
                    <div className="text-[11px] font-mono text-neutral-400">
                      Recent commits: {gitStatus.recentCommits.slice(0, 4).join(" | ")}
                    </div>
                  )}
                </div>
              )}

              {bottomTab === "snapshots" && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={snapshotLabel}
                      onChange={(e) => setSnapshotLabel(e.target.value)}
                      placeholder="Snapshot label (optional)..."
                      className="flex-1 rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-xs text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCreateSnapshot()}
                      className="rounded-lg bg-white px-3 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                    >
                      Save Snapshot
                    </button>
                  </div>
                  {snapshots.length === 0 ? (
                    <p className="text-neutral-500">No snapshots saved for this workspace yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {snapshots.map((snap) => (
                        <div
                          key={snap.id}
                          className="flex items-center justify-between rounded-lg border border-neutral-800 bg-black px-3 py-1.5"
                        >
                          <div>
                            <span className="font-medium text-white">{snap.label}</span>
                            <span className="ml-2 font-mono text-[10px] text-neutral-500">
                              {snap.fileCount} files · {new Date(snap.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleRollbackSnapshot(snap.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 px-2.5 py-1 text-[11px] text-neutral-200 hover:text-white cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Rollback</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {bottomTab === "tools" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-2 rounded-xl border border-neutral-800 bg-black p-2.5">
                    <form onSubmit={handleGlobalSearch} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={globalSearchQuery}
                        onChange={(e) => setGlobalSearchQuery(e.target.value)}
                        placeholder="Search across all IDE projects..."
                        className="flex-1 rounded-lg border border-neutral-800 bg-[#09090b] px-2.5 py-1 text-xs text-white focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                      >
                        Find
                      </button>
                    </form>
                    <div className="max-h-24 overflow-y-auto space-y-1 font-mono text-[10px]">
                      {globalSearchResults.length === 0 ? (
                        <div className="text-neutral-500">Enter a query to search `.aether-projects/`.</div>
                      ) : (
                        globalSearchResults.map((m, idx) => (
                          <button
                            key={`${m.projectId}-${m.path}-${m.line}-${idx}`}
                            type="button"
                            onClick={() => {
                              setActiveProjectId(m.projectId);
                              void openFileInEditor(m.projectId, m.path);
                            }}
                            className="block w-full text-left rounded border border-neutral-800/80 px-2 py-1 text-neutral-300 hover:border-sky-500/40 cursor-pointer truncate"
                          >
                            <span className="text-sky-400">{m.projectId}/{m.path}:{m.line}</span>{" "}
                            {m.snippet}
                          </button>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5 rounded-xl border border-neutral-800 bg-black p-2.5">
                    <div className="flex items-center justify-between gap-1.5 text-[11px]">
                      <div className="flex items-center gap-1">
                        <select
                          value={convertFrom}
                          onChange={(e) => setConvertFrom(e.target.value as "json" | "csv")}
                          className="rounded border border-neutral-800 bg-[#09090b] px-1.5 py-0.5 text-white"
                        >
                          <option value="json">JSON</option>
                          <option value="csv">CSV</option>
                        </select>
                        <span className="text-neutral-500">→</span>
                        <select
                          value={convertTo}
                          onChange={(e) => setConvertTo(e.target.value as "json" | "csv" | "markdown")}
                          className="rounded border border-neutral-800 bg-[#09090b] px-1.5 py-0.5 text-white"
                        >
                          <option value="markdown">Markdown</option>
                          <option value="csv">CSV</option>
                          <option value="json">JSON</option>
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleConvertData()}
                        className="rounded-lg bg-sky-600 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-sky-500 cursor-pointer"
                      >
                        Convert
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <textarea
                        rows={3}
                        value={convertInput}
                        onChange={(e) => setConvertInput(e.target.value)}
                        className="rounded border border-neutral-800 bg-[#09090b] p-1.5 font-mono text-[10px] text-neutral-200 focus:outline-none"
                      />
                      <textarea
                        rows={3}
                        readOnly
                        value={convertOutput}
                        placeholder="Converted output..."
                        className="rounded border border-neutral-800 bg-[#09090b] p-1.5 font-mono text-[10px] text-emerald-300 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {bottomTab === "android" && (
                <div className="space-y-2">
                  {androidReport ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-400">
                        <span>{androidReport.note}</span>
                        <span className="font-mono">
                          Gradle: {androidReport.gradleInstalled ? "Yes" : "No"} · ADB:{" "}
                          {androidReport.adbInstalled ? "Yes" : "No"}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {androidReport.files.map((f) => (
                          <button
                            key={f.name}
                            type="button"
                            onClick={() => setSelectedAndroidFile(f.name)}
                            className={`rounded-lg border px-2 py-1 font-mono text-[11px] cursor-pointer ${
                              selectedAndroidFile === f.name
                                ? "border-white bg-white text-black font-semibold"
                                : "border-neutral-800 bg-black text-neutral-300"
                            }`}
                          >
                            {f.name}
                          </button>
                        ))}
                      </div>
                      {selectedAndroidFile && (
                        <pre className="max-h-28 overflow-auto rounded-xl border border-neutral-800 bg-black p-2.5 font-mono text-[10px] text-neutral-300">
                          {androidReport.files.find((f) => f.name === selectedAndroidFile)?.content}
                        </pre>
                      )}
                    </>
                  ) : (
                    <p className="text-neutral-500">Inspecting /android-companion/...</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
