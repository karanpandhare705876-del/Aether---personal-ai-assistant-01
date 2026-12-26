import React, { useState } from "react";
import {
  Box,
  Cpu,
  Download,
  ExternalLink,
  HardDrive,
  Home,
  Loader2,
  Play,
  Plus,
  Power,
  ScrollText,
  ShieldCheck,
  Trash2,
  Workflow,
  Wrench,
} from "lucide-react";
import { apiUrl, authFetch } from "../utils/apiClient";

export interface LocalEngineItem {
  id: string;
  name: string;
  category: string;
  repository: string;
  license: string;
  licenseWarning?: string;
  installKind: "embedded" | "lazy_npm" | "lazy_python" | "builtin_adapter" | "system_binary" | "license_rejected";
  description: string;
  offlineCapable: boolean;
  estimatedSizeLabel: string;
  uiUrl?: string;
  dependencies: string[];
  installed: boolean;
  enabled: boolean;
  running: boolean;
  version: string;
  diskUsageMB: number;
  installInProgress: boolean;
  installError?: string;
  healthNote: string;
  supportsUninstall: boolean;
  canInstallHere: boolean;
  missingPrerequisites: string[];
}

export interface EngineStorageInfo {
  enginesDir: string;
  totalManagedMB: number;
  dataDirMB: number;
  systemTotalMemMB: number;
  systemFreeMemMB: number;
  processRssMB: number;
  cpuCount: number;
  platform: string;
  nodeVersion: string;
}

export interface SmartHomeEntityItem {
  id: string;
  name: string;
  type: "light" | "switch" | "sensor" | "fan" | "climate" | "scene";
  room: string;
  topic: string;
  state: string;
  updatedAt: number;
}

export interface SmartHomeSceneItem {
  id: string;
  name: string;
  description: string;
  actions: Array<{ entityId: string; state: string }>;
}

export interface LocalMqttInfo {
  installed: boolean;
  version: string;
  running: boolean;
  host: string;
  port: number | null;
  connectedClients: number;
  messagesProcessed: number;
  entitiesCount: number;
}

export interface LocalWorkflowNodeItem {
  id: string;
  type:
    | "trigger_manual"
    | "trigger_cron"
    | "transform"
    | "condition"
    | "log"
    | "delay"
    | "browser_playwright"
    | "node_red_flow"
    | "mqtt_publish"
    | "smart_home_scene"
    | "smart_home_entity"
    | "file_action"
    | "device_command";
  label: string;
  config: Record<string, unknown>;
}

export interface LocalWorkflowItem {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  cronExpr?: string;
  nodes: LocalWorkflowNodeItem[];
  lastRunAt?: number;
  lastStatus?: "completed" | "failed";
}

export interface LocalWorkflowRunItem {
  id: string;
  workflowId: string;
  workflowName: string;
  trigger: string;
  status: "completed" | "failed";
  durationMs: number;
  startedAt: number;
  error?: string;
  nodeRuns: Array<{
    nodeId: string;
    label: string;
    status: string;
    durationMs: number;
    error?: string;
  }>;
}

interface EnginesTabProps {
  engines: LocalEngineItem[];
  storage: EngineStorageInfo | null;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export const LocalEnginesManagerTab: React.FC<EnginesTabProps> = ({
  engines,
  storage,
  onRefresh,
  onError,
  onNotice,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [licenseAccepted, setLicenseAccepted] = useState<Record<string, boolean>>({});
  const [logsEngineId, setLogsEngineId] = useState<string | null>(null);
  const [engineLogs, setEngineLogs] = useState<Array<{ timestamp: number; level: string; message: string }>>([]);

  const handleToggle = async (id: string, enable: boolean) => {
    setBusyId(id);
    onError("");
    try {
      const resp = await authFetch(`/api/engines/${encodeURIComponent(id)}/toggle`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: enable }),
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        onError(data.error || "Could not toggle engine.");
        return;
      }
      onNotice(`${id} ${enable ? "enabled" : "disabled"}.`);
      await onRefresh();
    } catch {
      onError("Network error toggling engine.");
    } finally {
      setBusyId(null);
    }
  };

  const handleInstall = async (eng: LocalEngineItem) => {
    setBusyId(eng.id);
    onError("");
    try {
      const resp = await authFetch(`/api/engines/${encodeURIComponent(eng.id)}/install`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acceptedLicense: Boolean(licenseAccepted[eng.id]) }),
      });
      const data = (await resp.json()) as { ok?: boolean; message?: string; error?: string };
      if (!resp.ok || !data.ok) {
        onError(data.error || "Could not start engine installation.");
        return;
      }
      onNotice(data.message || `Install started for ${eng.name}.`);
      await onRefresh();
    } catch {
      onError("Network error installing engine.");
    } finally {
      setBusyId(null);
    }
  };

  const handleUninstall = async (eng: LocalEngineItem) => {
    setBusyId(eng.id);
    onError("");
    try {
      const resp = await authFetch(`/api/engines/${encodeURIComponent(eng.id)}/install`, {
        method: "DELETE",
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        onError(data.error || "Could not uninstall engine.");
        return;
      }
      onNotice(`Uninstalled optional files for ${eng.name}.`);
      await onRefresh();
    } catch {
      onError("Network error uninstalling engine.");
    } finally {
      setBusyId(null);
    }
  };

  const handleVerify = async (id: string) => {
    setBusyId(id);
    onError("");
    try {
      const resp = await authFetch(`/api/engines/${encodeURIComponent(id)}/verify`, {
        method: "POST",
      });
      const data = (await resp.json()) as { ok?: boolean; message?: string; error?: string };
      if (!resp.ok || !data.ok) {
        onError(data.error || data.message || "Integrity verification failed.");
        return;
      }
      onNotice(data.message || `Verified integrity for ${id}.`);
      await onRefresh();
    } catch {
      onError("Network error verifying engine integrity.");
    } finally {
      setBusyId(null);
    }
  };

  const handleRepair = async (id: string) => {
    setBusyId(id);
    onError("");
    try {
      const resp = await authFetch(`/api/engines/${encodeURIComponent(id)}/repair`, {
        method: "POST",
      });
      const data = (await resp.json()) as { ok?: boolean; actions?: string[]; error?: string };
      if (!resp.ok || !data.ok) {
        onError(data.error || "Could not repair engine.");
        return;
      }
      onNotice((data.actions || []).join(" ") || `Repaired ${id}.`);
      await onRefresh();
    } catch {
      onError("Network error repairing engine.");
    } finally {
      setBusyId(null);
    }
  };

  const handleShowLogs = async (id: string) => {
    if (logsEngineId === id) {
      setLogsEngineId(null);
      return;
    }
    setLogsEngineId(id);
    try {
      const resp = await authFetch(`/api/engines/${encodeURIComponent(id)}/logs?limit=30`);
      const data = (await resp.json()) as { logs?: Array<{ timestamp: number; level: string; message: string }> };
      setEngineLogs(Array.isArray(data.logs) ? data.logs : []);
    } catch {
      setEngineLogs([]);
    }
  };

  return (
    <div className="space-y-4">
      {storage && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="rounded-lg border border-neutral-800 bg-black/55 p-2.5">
            <div className="flex items-center gap-1 text-[10px] text-neutral-400">
              <HardDrive className="h-3 w-3 text-sky-400" />
              <span>Managed Engines Disk</span>
            </div>
            <div className="text-sm font-semibold text-white">{storage.totalManagedMB} MB</div>
          </div>
          <div className="rounded-lg border border-neutral-800 bg-black/55 p-2.5">
            <div className="flex items-center gap-1 text-[10px] text-neutral-400">
              <Box className="h-3 w-3 text-emerald-400" />
              <span>Runtime Data Dir</span>
            </div>
            <div className="text-sm font-semibold text-white">{storage.dataDirMB} MB</div>
          </div>
          <div className="rounded-lg border border-neutral-800 bg-black/55 p-2.5">
            <div className="flex items-center gap-1 text-[10px] text-neutral-400">
              <Cpu className="h-3 w-3 text-violet-400" />
              <span>Process / Free RAM</span>
            </div>
            <div className="text-sm font-semibold text-white">
              {storage.processRssMB} / {storage.systemFreeMemMB} MB
            </div>
          </div>
          <div className="rounded-lg border border-neutral-800 bg-black/55 p-2.5">
            <div className="text-[10px] text-neutral-400">Host Runtime</div>
            <div className="text-sm font-semibold text-white">
              {storage.platform} · {storage.cpuCount} CPU
            </div>
          </div>
        </div>
      )}

      <div className="space-y-2.5">
        {engines.map((eng) => {
          const isBusy = busyId === eng.id || eng.installInProgress;
          return (
            <div
              key={eng.id}
              className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-white">{eng.name}</span>
                    <span className="rounded border border-neutral-700 px-1.5 py-0.5 text-[9px] font-mono text-neutral-300">
                      {eng.version}
                    </span>
                    <span className="rounded border border-sky-500/35 px-1.5 py-0.5 text-[9px] font-mono text-sky-300">
                      {eng.license}
                    </span>
                    {eng.offlineCapable && (
                      <span className="rounded border border-emerald-500/35 px-1.5 py-0.5 text-[9px] text-emerald-300">
                        Offline-Ready
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-neutral-400">{eng.description}</div>
                  <div className="text-[10px] font-mono text-neutral-300">
                    Disk: {eng.diskUsageMB} MB ({eng.estimatedSizeLabel}) · {eng.healthNote}
                  </div>
                </div>
                <span
                  className={`rounded border px-1.5 py-0.5 text-[9px] font-mono shrink-0 ${
                    eng.running
                      ? "border-emerald-500/50 text-emerald-300"
                      : eng.installed
                      ? "border-sky-500/40 text-sky-300"
                      : "border-neutral-700 text-neutral-400"
                  }`}
                >
                  {eng.installInProgress
                    ? "installing..."
                    : eng.running
                    ? "running"
                    : eng.installed
                    ? eng.enabled
                      ? "installed"
                      : "disabled"
                    : "optional"}
                </span>
              </div>

              {eng.licenseWarning && !eng.installed && (
                <div className="rounded-lg border border-amber-500/35 bg-amber-950/20 px-2.5 py-1.5 text-[10px] text-amber-200 space-y-1">
                  <div>{eng.licenseWarning}</div>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(licenseAccepted[eng.id])}
                      onChange={(e) =>
                        setLicenseAccepted({ ...licenseAccepted, [eng.id]: e.target.checked })
                      }
                      className="accent-amber-400"
                    />
                    <span>I accept the license terms for local optional installation</span>
                  </label>
                </div>
              )}

              {eng.installError && (
                <div className="rounded border border-rose-500/40 bg-rose-950/25 px-2 py-1 text-[10px] text-rose-200">
                  {eng.installError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                {eng.installed && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleToggle(eng.id, !eng.enabled)}
                    className="inline-flex items-center gap-1 rounded border border-neutral-700 bg-black px-2 py-1 text-[10px] text-neutral-200 hover:border-sky-500/50 cursor-pointer disabled:opacity-50"
                  >
                    <Power className="h-2.5 w-2.5" />
                    <span>{eng.enabled ? "Disable" : "Enable"}</span>
                  </button>
                )}

                {eng.uiUrl && eng.running && (
                  <a
                    href={apiUrl(eng.uiUrl)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-sky-500/50 bg-sky-950/30 px-2 py-1 text-[10px] text-sky-200 hover:bg-sky-900/40"
                  >
                    <ExternalLink className="h-2.5 w-2.5" />
                    <span>Open Visual Flow Editor</span>
                  </a>
                )}

                {(eng.installKind === "lazy_npm" || eng.installKind === "lazy_python") &&
                  !eng.supportsUninstall && (
                    <button
                      type="button"
                      disabled={isBusy || !eng.canInstallHere || (Boolean(eng.licenseWarning) && !licenseAccepted[eng.id])}
                      onClick={() => void handleInstall(eng)}
                      className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-950/30 px-2 py-1 text-[10px] text-emerald-200 hover:bg-emerald-900/40 disabled:opacity-50 cursor-pointer"
                    >
                      {isBusy ? <Loader2 className="h-2.5 w-2.5 animate-spin" /> : <Download className="h-2.5 w-2.5" />}
                      <span>{eng.canInstallHere ? "Install Locally" : "Missing Prerequisite"}</span>
                    </button>
                  )}

                {eng.supportsUninstall && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleUninstall(eng)}
                    className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-950/25 px-2 py-1 text-[10px] text-rose-200 cursor-pointer"
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                    <span>Uninstall</span>
                  </button>
                )}

                {eng.installed && eng.installKind !== "license_rejected" && (
                  <>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleVerify(eng.id)}
                      className="inline-flex items-center gap-1 rounded border border-emerald-500/35 bg-emerald-950/20 px-2 py-1 text-[10px] text-emerald-200 cursor-pointer disabled:opacity-50"
                    >
                      <ShieldCheck className="h-2.5 w-2.5" />
                      <span>Verify</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRepair(eng.id)}
                      className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-950/20 px-2 py-1 text-[10px] text-amber-200 cursor-pointer disabled:opacity-50"
                    >
                      <Wrench className="h-2.5 w-2.5" />
                      <span>Repair</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => void handleShowLogs(eng.id)}
                  className="inline-flex items-center gap-1 rounded border border-neutral-700 bg-black px-2 py-1 text-[10px] text-neutral-300 cursor-pointer"
                >
                  <ScrollText className="h-2.5 w-2.5" />
                  <span>{logsEngineId === eng.id ? "Hide Logs" : "Logs"}</span>
                </button>
              </div>

              {logsEngineId === eng.id && (
                <div className="max-h-36 overflow-y-auto rounded-lg border border-neutral-800 bg-black p-2 font-mono text-[10px] space-y-0.5">
                  {engineLogs.length === 0 ? (
                    <div className="text-neutral-500">No runtime log entries yet.</div>
                  ) : (
                    engineLogs.map((l, idx) => (
                      <div key={idx} className="text-neutral-300">
                        <span className="text-neutral-500">
                          {new Date(l.timestamp).toLocaleTimeString()}
                        </span>{" "}
                        <span className={l.level === "error" ? "text-rose-400" : l.level === "warn" ? "text-amber-300" : "text-sky-300"}>
                          [{l.level}]
                        </span>{" "}
                        {l.message}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface LocalFlowsTabProps {
  workflows: LocalWorkflowItem[];
  runs: LocalWorkflowRunItem[];
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export const LocalFlowsBuilderTab: React.FC<LocalFlowsTabProps> = ({
  workflows,
  runs,
  onRefresh,
  onError,
  onNotice,
}) => {
  const [name, setName] = useState("");
  const [cronExpr, setCronExpr] = useState("");
  const [nodeRedResp, setNodeRedResp] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [draftNodes, setDraftNodes] = useState<LocalWorkflowNodeItem[]>([
    { id: "n1", type: "trigger_manual", label: "Manual Trigger", config: {} },
    { id: "n2", type: "node_red_flow", label: "Local Node-RED Echo", config: { path: "/aether-echo" } },
    { id: "n3", type: "mqtt_publish", label: "Publish Status MQTT", config: { topic: "aether/demo", payload: "ok" } },
  ]);

  const addDraftNode = (type: LocalWorkflowNodeItem["type"]) => {
    const id = `n${Date.now().toString(36).slice(-4)}`;
    const defaults: Record<LocalWorkflowNodeItem["type"], { label: string; config: Record<string, unknown> }> = {
      trigger_manual: { label: "Manual Trigger", config: {} },
      trigger_cron: { label: "Cron Trigger", config: {} },
      node_red_flow: { label: "Run Node-RED Flow", config: { path: "/aether-echo" } },
      mqtt_publish: { label: "MQTT Publish", config: { topic: "aether/events", payload: "{{last}}" } },
      smart_home_scene: { label: "Focus Scene", config: { sceneId: "scene_focus" } },
      smart_home_entity: { label: "Toggle Desk Light", config: { entityId: "light_desk", state: "ON" } },
      browser_playwright: { label: "Open URL (Playwright)", config: { url: "https://example.com" } },
      file_action: { label: "Create Managed Folder", config: { action: "create_folder", folderName: "FlowOutput" } },
      device_command: { label: "Device Command", config: { deviceType: "laptop", desktopAction: "capabilities" } },
      transform: { label: "Format Template", config: { template: "Result: {{last}}" } },
      condition: { label: "Check Exists", config: { field: "last", operator: "exists" } },
      delay: { label: "Wait 500ms", config: { ms: 500 } },
      log: { label: "Log Step", config: { message: "Step completed locally" } },
    };
    const d = defaults[type];
    setDraftNodes((prev) => [...prev, { id, type, label: d.label, config: d.config }]);
  };

  const handleSaveWorkflow = async () => {
    if (!name.trim() || draftNodes.length === 0) return;
    setBusy(true);
    onError("");
    try {
      const resp = await authFetch("/api/engines/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          cronExpr: cronExpr.trim() || undefined,
          nodes: draftNodes,
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        onError(data.error || "Could not save local workflow.");
        return;
      }
      setName("");
      setCronExpr("");
      onNotice("Local workflow saved.");
      await onRefresh();
    } catch {
      onError("Network error saving workflow.");
    } finally {
      setBusy(false);
    }
  };

  const handleRunWorkflow = async (id: string) => {
    setBusy(true);
    onError("");
    try {
      const resp = await authFetch(`/api/engines/workflows/${encodeURIComponent(id)}/run`, {
        method: "POST",
      });
      const data = (await resp.json()) as { ok?: boolean; run?: LocalWorkflowRunItem; error?: string };
      if (!resp.ok || !data.ok) {
        onError(data.error || data.run?.error || "Workflow execution failed.");
      } else {
        onNotice(`Workflow completed offline in ${data.run?.durationMs ?? 0}ms.`);
      }
      await onRefresh();
    } catch {
      onError("Network error running workflow.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteWorkflow = async (id: string) => {
    try {
      await authFetch(`/api/engines/workflows/${encodeURIComponent(id)}`, { method: "DELETE" });
      await onRefresh();
    } catch {
      onError("Could not delete workflow.");
    }
  };

  const handleTestNodeRed = async () => {
    setBusy(true);
    onError("");
    try {
      const resp = await authFetch("/api/engines/node-red/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: "/aether-echo",
          payload: { from: "AETHER Automation Center", offline: true },
        }),
      });
      const data = await resp.json();
      setNodeRedResp(JSON.stringify(data, null, 2));
      if (resp.ok) onNotice("Embedded Node-RED flow executed offline!");
    } catch {
      onError("Could not reach embedded Node-RED runtime.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-white">
            <Workflow className="h-3.5 w-3.5 text-sky-400" />
            <span>Embedded Node-RED 5.x (Local Visual Editor)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleTestNodeRed()}
              className="rounded border border-emerald-500/40 bg-emerald-950/30 px-2 py-1 text-[10px] text-emerald-200 cursor-pointer"
            >
              Test /aether-echo
            </button>
            <a
              href={apiUrl("/engine/node-red/")}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-950/30 px-2 py-1 text-[10px] text-sky-200"
            >
              <ExternalLink className="h-2.5 w-2.5" />
              <span>Open Editor</span>
            </a>
          </div>
        </div>
        {nodeRedResp && (
          <pre className="max-h-32 overflow-auto rounded border border-neutral-800 bg-black p-2 font-mono text-[10px] text-emerald-200">
            {nodeRedResp}
          </pre>
        )}
      </div>

      <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2.5">
        <div className="font-semibold text-white">Local DAG Workflow Builder (Offline)</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Workflow name"
            className="sm:col-span-2 rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-white placeholder:text-neutral-500"
          />
          <input
            type="text"
            value={cronExpr}
            onChange={(e) => setCronExpr(e.target.value)}
            placeholder="Optional cron (e.g. 0 * * * *)"
            className="rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-white font-mono text-[11px] placeholder:text-neutral-500"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {(
            [
              ["node_red_flow", "+ Node-RED"],
              ["mqtt_publish", "+ MQTT"],
              ["smart_home_scene", "+ Scene"],
              ["browser_playwright", "+ Browser"],
              ["file_action", "+ File"],
              ["transform", "+ Transform"],
              ["condition", "+ Condition"],
              ["log", "+ Log"],
            ] as const
          ).map(([type, label]) => (
            <button
              key={type}
              type="button"
              onClick={() => addDraftNode(type)}
              className="inline-flex items-center gap-0.5 rounded border border-neutral-700 bg-neutral-950 px-2 py-0.5 text-[10px] text-neutral-200 hover:border-sky-500/50 cursor-pointer"
            >
              <Plus className="h-2.5 w-2.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <div className="space-y-1">
          {draftNodes.map((n, i) => (
            <div
              key={n.id}
              className="flex items-center justify-between gap-2 rounded border border-neutral-800 bg-black/50 px-2.5 py-1 text-[10px]"
            >
              <span className="font-mono text-sky-300">
                {i + 1}. [{n.type}] <span className="text-neutral-100">{n.label}</span>
              </span>
              <button
                type="button"
                onClick={() => setDraftNodes((prev) => prev.filter((x) => x.id !== n.id))}
                className="text-neutral-400 hover:text-rose-300 cursor-pointer"
                aria-label="Remove node"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          disabled={busy || !name.trim() || draftNodes.length === 0}
          onClick={() => void handleSaveWorkflow()}
          className="rounded-lg bg-white px-3 py-1.5 font-semibold text-black disabled:opacity-50 cursor-pointer"
        >
          Save Local Workflow
        </button>
      </div>

      <div className="space-y-2">
        <div className="font-semibold text-white">Saved Local Workflows ({workflows.length})</div>
        {workflows.map((wf) => (
          <div
            key={wf.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-black/55 px-3 py-2"
          >
            <div className="min-w-0 flex-1">
              <div className="font-medium text-white truncate">{wf.name}</div>
              <div className="text-[10px] text-neutral-400 truncate">
                {wf.nodes.length} node(s)
                {wf.cronExpr ? ` · cron: ${wf.cronExpr}` : " · manual"}
                {wf.lastStatus ? ` · last: ${wf.lastStatus}` : ""}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRunWorkflow(wf.id)}
                className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-950/30 px-2 py-1 text-[10px] text-emerald-200 cursor-pointer"
              >
                <Play className="h-2.5 w-2.5" />
                <span>Run</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteWorkflow(wf.id)}
                className="rounded border border-neutral-700 bg-black p-1 text-neutral-300 hover:text-rose-300 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {runs.length > 0 && (
        <div className="space-y-1">
          <div className="font-semibold text-white">Recent Local Workflow Runs</div>
          <div className="max-h-40 overflow-y-auto space-y-1">
            {runs.slice(0, 12).map((r) => (
              <div
                key={r.id}
                className="rounded border border-neutral-800 bg-black/45 px-2.5 py-1.5 text-[10px]"
              >
                <span className={r.status === "completed" ? "text-emerald-300" : "text-rose-300"}>
                  [{r.status}]
                </span>{" "}
                <span className="text-white">{r.workflowName}</span>{" "}
                <span className="text-neutral-400">
                  ({r.trigger}, {r.durationMs}ms, {r.nodeRuns.length} step(s))
                </span>
                {r.error && <div className="text-rose-300">{r.error}</div>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

interface SmartHomeTabProps {
  mqtt: LocalMqttInfo | null;
  entities: SmartHomeEntityItem[];
  scenes: SmartHomeSceneItem[];
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export const LocalSmartHomeTab: React.FC<SmartHomeTabProps> = ({
  mqtt,
  entities,
  scenes,
  onRefresh,
  onError,
  onNotice,
}) => {
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState<SmartHomeEntityItem["type"]>("light");
  const [newRoom, setNewRoom] = useState("Living Room");
  const [pubTopic, setPubTopic] = useState("aether/home/light_desk/state");
  const [pubPayload, setPubPayload] = useState("ON");

  const handleToggleEntity = async (entity: SmartHomeEntityItem) => {
    try {
      const resp = await authFetch(
        `/api/engines/smart-home/entities/${encodeURIComponent(entity.id)}/toggle`,
        { method: "POST" }
      );
      if (!resp.ok) {
        onError("Could not toggle entity.");
        return;
      }
      onNotice(`Toggled ${entity.name} via local MQTT.`);
      await onRefresh();
    } catch {
      onError("Network error toggling entity.");
    }
  };

  const handleRunScene = async (scene: SmartHomeSceneItem) => {
    try {
      const resp = await authFetch(
        `/api/engines/smart-home/scenes/${encodeURIComponent(scene.id)}/run`,
        { method: "POST" }
      );
      if (!resp.ok) {
        onError("Could not execute scene.");
        return;
      }
      onNotice(`Scene "${scene.name}" executed locally.`);
      await onRefresh();
    } catch {
      onError("Network error running scene.");
    }
  };

  const handleAddEntity = async () => {
    if (!newName.trim()) return;
    try {
      const resp = await authFetch("/api/engines/smart-home/entities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim(), type: newType, room: newRoom.trim() }),
      });
      if (!resp.ok) {
        onError("Could not create smart-home entity.");
        return;
      }
      setNewName("");
      onNotice("Entity created.");
      await onRefresh();
    } catch {
      onError("Network error adding entity.");
    }
  };

  const handlePublish = async () => {
    try {
      const resp = await authFetch("/api/engines/smart-home/mqtt/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: pubTopic.trim(), payload: pubPayload }),
      });
      if (!resp.ok) {
        onError("MQTT publish failed.");
        return;
      }
      onNotice(`Published "${pubPayload}" to ${pubTopic}.`);
      await onRefresh();
    } catch {
      onError("Network error publishing MQTT.");
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Home className="h-4 w-4 text-emerald-400" />
          <div>
            <div className="font-semibold text-white">
              Embedded Aedes MQTT Broker (Offline Smart Home)
            </div>
            <div className="text-[10px] font-mono text-neutral-400">
              {mqtt?.running
                ? `mqtt://${mqtt.host}:${mqtt.port} · v${mqtt.version} · ${mqtt.messagesProcessed} msgs · ${mqtt.connectedClients} clients`
                : "Broker stopped (enable Aedes MQTT in Engines tab)"}
            </div>
          </div>
        </div>
        <span
          className={`rounded border px-1.5 py-0.5 text-[9px] font-mono ${
            mqtt?.running
              ? "border-emerald-500/40 text-emerald-300"
              : "border-neutral-700 text-neutral-400"
          }`}
        >
          {mqtt?.running ? "ONLINE" : "STOPPED"}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {scenes.map((sc) => (
          <button
            key={sc.id}
            type="button"
            onClick={() => void handleRunScene(sc)}
            className="text-left rounded-xl border border-neutral-800 bg-black/55 p-3 hover:border-emerald-500/50 cursor-pointer"
          >
            <div className="font-semibold text-white">{sc.name}</div>
            <div className="text-[10px] text-neutral-400">{sc.description}</div>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {entities.map((e) => (
          <div
            key={e.id}
            className="rounded-lg border border-neutral-800 bg-black/55 p-2.5 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-medium text-white truncate">{e.name}</div>
                <div className="text-[10px] text-neutral-400 truncate">
                  {e.room} · {e.type}
                </div>
              </div>
              <span
                className={`rounded border px-1.5 py-0.5 text-[9px] font-mono ${
                  e.state === "ON"
                    ? "border-emerald-500/50 text-emerald-300"
                    : "border-neutral-700 text-neutral-400"
                }`}
              >
                {e.state}
              </span>
            </div>
            {e.type !== "sensor" && (
              <button
                type="button"
                onClick={() => void handleToggleEntity(e)}
                className="w-full rounded border border-neutral-700 bg-black py-1 text-[10px] text-neutral-200 hover:border-sky-500/50 cursor-pointer"
              >
                Toggle
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2">
        <div className="font-semibold text-white">Add Local Smart-Home Device</div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Device name"
            className="rounded border border-neutral-700 bg-black px-2 py-1 text-white"
          />
          <select
            value={newType}
            onChange={(e) => setNewType(e.target.value as SmartHomeEntityItem["type"])}
            className="rounded border border-neutral-700 bg-black px-2 py-1 text-neutral-200"
          >
            <option value="light">light</option>
            <option value="switch">switch</option>
            <option value="fan">fan</option>
            <option value="sensor">sensor</option>
            <option value="climate">climate</option>
          </select>
          <input
            type="text"
            value={newRoom}
            onChange={(e) => setNewRoom(e.target.value)}
            placeholder="Room"
            className="rounded border border-neutral-700 bg-black px-2 py-1 text-white"
          />
          <button
            type="button"
            disabled={!newName.trim()}
            onClick={() => void handleAddEntity()}
            className="rounded bg-white px-2 py-1 font-semibold text-black disabled:opacity-50 cursor-pointer"
          >
            Add Device
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2">
        <div className="font-semibold text-white">Publish Local MQTT Message</div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input
            type="text"
            value={pubTopic}
            onChange={(e) => setPubTopic(e.target.value)}
            className="sm:col-span-2 rounded border border-neutral-700 bg-black px-2 py-1 font-mono text-[10px] text-white"
          />
          <input
            type="text"
            value={pubPayload}
            onChange={(e) => setPubPayload(e.target.value)}
            className="rounded border border-neutral-700 bg-black px-2 py-1 font-mono text-[10px] text-white"
          />
          <button
            type="button"
            onClick={() => void handlePublish()}
            className="rounded border border-emerald-500/40 bg-emerald-950/30 px-2 py-1 text-[11px] text-emerald-200 cursor-pointer"
          >
            Publish
          </button>
        </div>
      </div>
    </div>
  );
};
