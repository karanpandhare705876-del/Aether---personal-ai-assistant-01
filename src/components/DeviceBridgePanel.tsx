import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  Bot,
  Box,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Database,
  Download,
  ExternalLink,
  Eye,
  Globe,
  History,
  Home,
  Laptop,
  Loader2,
  Monitor,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  Workflow,
  Wrench,
  X,
} from "lucide-react";
import { apiUrl, authFetch } from "../utils/apiClient";
import {
  LocalEnginesManagerTab,
  LocalFlowsBuilderTab,
  LocalSmartHomeTab,
  type EngineStorageInfo,
  type LocalEngineItem,
  type LocalMqttInfo,
  type LocalWorkflowItem,
  type LocalWorkflowRunItem,
  type SmartHomeEntityItem,
  type SmartHomeSceneItem,
} from "./LocalEnginesTabs";
import {
  AgentsOrchestratorTab,
  CodingGitManagerTab,
  KnowledgeDatasetsTab,
  LiveAutomationTab,
  OfflineEcosystemTab,
  ResourceManagerTab,
  SelfRepairAuditTab,
  VisionOcrTab,
} from "./EcosystemTabs";

export interface PairedDeviceItem {
  id: string;
  name: string;
  type: "android" | "laptop" | "n8n";
  platform?: string;
  capabilities: string[];
  tokenExpiresAt?: number;
  reconnectCount?: number;
  lastError?: string;
  createdAt: number;
  lastSeenAt: number;
  online: boolean;
}

export interface BridgeCommandItem {
  id: string;
  deviceId: string;
  deviceName: string;
  deviceType: "android" | "laptop" | "n8n";
  actionType: string;
  label: string;
  status:
    | "awaiting_approval"
    | "queued"
    | "dispatched"
    | "completed"
    | "failed"
    | "cancelled";
  safetyRisk: string;
  resultNote?: string;
  createdAt: number;
}

interface TaskPlanStepItem {
  order: number;
  label: string;
  engine: string;
  fallback?: string;
}

interface AutomationTaskItem {
  id: string;
  priority?: "high" | "normal" | "low";
  agent: "aether" | "aeris";
  prompt: string;
  route: string;
  title: string;
  plan?: TaskPlanStepItem[];
  status:
    | "awaiting_approval"
    | "paused_for_user"
    | "queued"
    | "running"
    | "completed"
    | "failed"
    | "cancelled"
    | "interrupted_restart";
  risk: string;
  progressPct: number;
  currentStep: string;
  totalSteps: number;
  completedSteps: number;
  resultSummary?: string;
  comparisonReport?: string;
  challenge?: { kind: string; url: string; detail: string; detectedAt: number };
  profileId?: string;
  error?: string;
  artifacts?: Array<{
    id: string;
    kind: string;
    fileName: string;
    downloadUrl: string;
    sha256?: string;
  }>;
  createdAt: number;
}

interface AutomationAuditItem {
  id: string;
  timestamp: number;
  actor: string;
  action: string;
  route?: string;
  status: string;
  detail: string;
}

interface BrowserProfileItem {
  id: string;
  pathExists: boolean;
  sizeBytes: number;
  updatedAt?: number;
}

interface BrowserArtifactItem {
  id: string;
  kind: "screenshot" | "download";
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256?: string;
  createdAt: number;
  downloadUrl: string;
}

interface WorkflowTemplateItem {
  id: string;
  provider: "n8n" | "home_assistant" | "node_red";
  name: string;
  description: string;
  samplePayload: Record<string, unknown>;
}

interface AutomationScheduleItem {
  id: string;
  name: string;
  prompt: string;
  route: string;
  intervalMinutes: number;
  enabled: boolean;
  lastRunAt?: number;
  nextRunAt: number;
  lastStatus?: string;
  createdAt: number;
}

interface AutomationConfigData {
  n8nWebhookUrl: string;
  homeAssistantUrl: string;
  nodeRedUrl: string;
  browserHeadless: boolean;
  defaultProfileId?: string;
  defaultTimeoutMs: number;
  defaultRetries: number;
  requireApprovalForSend: boolean;
  requireApprovalForDelete: boolean;
  requireApprovalForPayment: boolean;
  requireApprovalForScript: boolean;
}

interface AutomationHealthData {
  schemaVersion?: number;
  browser?: {
    playwrightInstalled: boolean;
    chromiumAvailable: boolean;
    executablePath: string | null;
    browserRunning: boolean;
    activeRuns: number;
    artifactCount: number;
    lastError: string | null;
  };
  worker?: {
    draining: boolean;
    activeTaskCount: number;
    memoryRssMb: number;
    heapUsedMb: number;
    platform: string;
    nodeVersion: string;
    cpuCount?: number;
  };
  workflows?: {
    n8nConfigured: boolean;
    homeAssistantConfigured: boolean;
    nodeRedConfigured: boolean;
    schedulesCount: number;
    templatesCount: number;
  };
  tasksSummary?: {
    total: number;
    running: number;
    queued: number;
    awaitingApproval: number;
    pausedForUser?: number;
    completed: number;
    failed: number;
    interrupted: number;
  };
  openSourceTools?: Array<{
    name: string;
    purpose: string;
    scope: string;
    installed: boolean;
    ready: boolean;
    license: string;
  }>;
  providerReadiness?: Array<{
    id: string;
    name: string;
    category: string;
    tier: string;
    connected: boolean;
    enabled: boolean;
    connectionStatus: string;
  }>;
  config?: AutomationConfigData;
}

interface DeviceBridgePanelProps {
  open: boolean;
  onClose: () => void;
  onDevicesChanged?: (devices: PairedDeviceItem[]) => void;
}

type CenterTab =
  | "tasks"
  | "agents"
  | "coding_git"
  | "vision_ocr"
  | "knowledge_ds"
  | "live_control"
  | "offline_eco"
  | "self_repair"
  | "resources"
  | "engines"
  | "local_flows"
  | "smart_home"
  | "devices"
  | "browser"
  | "desktop"
  | "android"
  | "workflows"
  | "health"
  | "settings"
  | "history";

function formatShortTime(ts?: number): string {
  if (!ts) return "—";
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "—";
  }
}

export const DeviceBridgePanel: React.FC<DeviceBridgePanelProps> = ({
  open,
  onClose,
  onDevicesChanged,
}) => {
  const [tab, setTab] = useState<CenterTab>("tasks");
  const [devices, setDevices] = useState<PairedDeviceItem[]>([]);
  const [commands, setCommands] = useState<BridgeCommandItem[]>([]);
  const [tasks, setTasks] = useState<AutomationTaskItem[]>([]);
  const [audit, setAudit] = useState<AutomationAuditItem[]>([]);
  const [profiles, setProfiles] = useState<BrowserProfileItem[]>([]);
  const [artifacts, setArtifacts] = useState<BrowserArtifactItem[]>([]);
  const [templates, setTemplates] = useState<WorkflowTemplateItem[]>([]);
  const [schedules, setSchedules] = useState<AutomationScheduleItem[]>([]);
  const [health, setHealth] = useState<AutomationHealthData | null>(null);
  const [configDraft, setConfigDraft] = useState<AutomationConfigData | null>(null);
  const [localEngines, setLocalEngines] = useState<LocalEngineItem[]>([]);
  const [engineStorage, setEngineStorage] = useState<EngineStorageInfo | null>(null);
  const [localMqtt, setLocalMqtt] = useState<LocalMqttInfo | null>(null);
  const [smartEntities, setSmartEntities] = useState<SmartHomeEntityItem[]>([]);
  const [smartScenes, setSmartScenes] = useState<SmartHomeSceneItem[]>([]);
  const [localWorkflows, setLocalWorkflows] = useState<LocalWorkflowItem[]>([]);
  const [localWorkflowRuns, setLocalWorkflowRuns] = useState<LocalWorkflowRunItem[]>([]);

  const [savingConfig, setSavingConfig] = useState(false);
  const [configSavedNote, setConfigSavedNote] = useState("");
  const [statusNotice, setStatusNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [loading, setLoading] = useState(false);

  // Tasks tab
  const [quickPrompt, setQuickPrompt] = useState("");
  const [quickPriority, setQuickPriority] = useState<"high" | "normal" | "low">("normal");
  const [quickBusy, setQuickBusy] = useState(false);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);

  // Devices tab
  const [pairType, setPairType] = useState<"laptop" | "android">("laptop");
  const [pairLabel, setPairLabel] = useState("");
  const [pairBusy, setPairBusy] = useState(false);
  const [pairingResult, setPairingResult] = useState<{
    code: string;
    expiresAt: number;
    type: "laptop" | "android";
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [transferTargets, setTransferTargets] = useState<Record<string, string>>({});

  // Browser tab
  const [browserUrlsInput, setBrowserUrlsInput] = useState("");
  const [browserProfileInput, setBrowserProfileInput] = useState("");
  const [browserBusy, setBrowserBusy] = useState(false);

  // Desktop & Android tabs
  const [actionBusyKey, setActionBusyKey] = useState<string | null>(null);
  const [selectedDesktopId, setSelectedDesktopId] = useState<string>("");
  const [selectedAndroidId, setSelectedAndroidId] = useState<string>("");
  const [androidAlarmTime, setAndroidAlarmTime] = useState("07:00");
  const [androidTimerSeconds, setAndroidTimerSeconds] = useState("300");

  // Workflows tab
  const [schedName, setSchedName] = useState("");
  const [schedPrompt, setSchedPrompt] = useState("");
  const [schedMinutes, setSchedMinutes] = useState("60");
  const [schedBusy, setSchedBusy] = useState(false);

  // Backup/Restore in Settings
  const [restoreText, setRestoreText] = useState("");
  const [backupBusy, setBackupBusy] = useState(false);

  const flashNotice = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => setStatusNotice((cur) => (cur === msg ? "" : cur)), 2800);
  };

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const [
        devRes,
        cmdRes,
        taskRes,
        healthRes,
        auditRes,
        profRes,
        artRes,
        tplRes,
        schRes,
        engRes,
        shRes,
        lwfRes,
      ] = await Promise.all([
        authFetch("/api/bridge/devices"),
        authFetch("/api/bridge/commands?limit=20"),
        authFetch("/api/automation/tasks?limit=35"),
        authFetch("/api/automation/health"),
        authFetch("/api/automation/audit?limit=60"),
        authFetch("/api/automation/profiles"),
        authFetch("/api/automation/artifacts?limit=20"),
        authFetch("/api/automation/workflows/templates"),
        authFetch("/api/automation/schedules"),
        authFetch("/api/engines"),
        authFetch("/api/engines/smart-home/entities"),
        authFetch("/api/engines/workflows"),
      ]);
      const devData = (await devRes.json()) as { devices?: PairedDeviceItem[] };
      const cmdData = (await cmdRes.json()) as { commands?: BridgeCommandItem[] };
      const taskData = (await taskRes.json()) as { tasks?: AutomationTaskItem[] };
      const healthData = (await healthRes.json()) as AutomationHealthData;
      const auditData = (await auditRes.json()) as { audit?: AutomationAuditItem[] };
      const profData = (await profRes.json()) as { profiles?: BrowserProfileItem[] };
      const artData = (await artRes.json()) as { artifacts?: BrowserArtifactItem[] };
      const tplData = (await tplRes.json()) as { templates?: WorkflowTemplateItem[] };
      const schData = (await schRes.json()) as { schedules?: AutomationScheduleItem[] };
      const engData = (await engRes.json()) as {
        engines?: LocalEngineItem[];
        storage?: EngineStorageInfo;
        mqtt?: LocalMqttInfo;
      };
      const shData = (await shRes.json()) as {
        mqtt?: LocalMqttInfo;
        entities?: SmartHomeEntityItem[];
        scenes?: SmartHomeSceneItem[];
      };
      const lwfData = (await lwfRes.json()) as {
        workflows?: LocalWorkflowItem[];
        runs?: LocalWorkflowRunItem[];
      };

      const nextDevices = Array.isArray(devData.devices) ? devData.devices : [];
      setDevices(nextDevices);
      setCommands(Array.isArray(cmdData.commands) ? cmdData.commands : []);
      setTasks(Array.isArray(taskData.tasks) ? taskData.tasks : []);
      setAudit(Array.isArray(auditData.audit) ? auditData.audit : []);
      setProfiles(Array.isArray(profData.profiles) ? profData.profiles : []);
      setArtifacts(Array.isArray(artData.artifacts) ? artData.artifacts : []);
      setTemplates(Array.isArray(tplData.templates) ? tplData.templates : []);
      setSchedules(Array.isArray(schData.schedules) ? schData.schedules : []);
      setLocalEngines(Array.isArray(engData.engines) ? engData.engines : []);
      setEngineStorage(engData.storage || null);
      setLocalMqtt(shData.mqtt || engData.mqtt || null);
      setSmartEntities(Array.isArray(shData.entities) ? shData.entities : []);
      setSmartScenes(Array.isArray(shData.scenes) ? shData.scenes : []);
      setLocalWorkflows(Array.isArray(lwfData.workflows) ? lwfData.workflows : []);
      setLocalWorkflowRuns(Array.isArray(lwfData.runs) ? lwfData.runs : []);
      setHealth(healthData || null);
      if (healthData?.config) {
        setConfigDraft((prev) => prev || healthData.config || null);
      }
      onDevicesChanged?.(nextDevices);
    } catch {
      setErrorMsg("Could not refresh automation center status.");
    } finally {
      setLoading(false);
    }
  }, [onDevicesChanged]);

  useEffect(() => {
    if (!open) return;
    void refreshAll();
    const timer = window.setInterval(() => {
      void refreshAll();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [open, refreshAll]);

  if (!open) return null;

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://YOUR-AETHER-URL";
  const laptopDevices = devices.filter((d) => d.type === "laptop");
  const androidDevices = devices.filter((d) => d.type === "android");

  const copyText = (text: string, key: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1800);
    }
  };

  const handleRunQuickTask = async () => {
    const prompt = quickPrompt.trim();
    if (!prompt) return;
    setQuickBusy(true);
    setErrorMsg("");
    try {
      const resp = await authFetch("/api/automation/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, agent: "aether", priority: quickPriority }),
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        setErrorMsg(data.error || "Could not queue automation task.");
        return;
      }
      setQuickPrompt("");
      flashNotice("Task queued.");
      await refreshAll();
    } catch {
      setErrorMsg("Network error queueing task.");
    } finally {
      setQuickBusy(false);
    }
  };

  const handleTaskAction = async (id: string, action: "approve" | "cancel" | "retry") => {
    try {
      await authFetch(`/api/automation/tasks/${encodeURIComponent(id)}/${action}`, {
        method: "POST",
      });
      await refreshAll();
    } catch {
      setErrorMsg(`Could not ${action} task.`);
    }
  };

  const handleRunBrowserQuick = async () => {
    const rawUrls = browserUrlsInput
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (rawUrls.length === 0) return;
    setBrowserBusy(true);
    setErrorMsg("");
    try {
      const normalized = rawUrls.map((u) => (/^https?:\/\//i.test(u) ? u : `https://${u}`));
      const prompt =
        normalized.length > 1
          ? `Compare these websites: ${normalized.join(" ")}`
          : `Open ${normalized[0]} and extract structured info and take screenshot`;
      const resp = await authFetch("/api/automation/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          route: "playwright_browser",
          targetUrl: normalized[0],
          profileId: browserProfileInput.trim() || undefined,
          agent: "aether",
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        setErrorMsg(data.error || "Could not launch browser task.");
        return;
      }
      setBrowserUrlsInput("");
      flashNotice(
        normalized.length > 1
          ? `Queued multi-tab comparison for ${normalized.length} URLs.`
          : "Queued browser extraction task."
      );
      setTab("tasks");
      await refreshAll();
    } catch {
      setErrorMsg("Network error launching browser task.");
    } finally {
      setBrowserBusy(false);
    }
  };

  const handleDeleteProfile = async (id: string) => {
    try {
      const resp = await authFetch(`/api/automation/profiles/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!resp.ok) {
        setErrorMsg("Could not delete browser profile.");
        return;
      }
      flashNotice(`Deleted profile "${id}".`);
      await refreshAll();
    } catch {
      setErrorMsg("Network error deleting profile.");
    }
  };

  const handleDispatchDesktop = async (
    key: string,
    title: string,
    explicitDesktopPayload: Record<string, unknown>
  ) => {
    setActionBusyKey(key);
    setErrorMsg("");
    try {
      const resp = await authFetch("/api/automation/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: title,
          title,
          route: "desktop_os",
          deviceId: selectedDesktopId || undefined,
          explicitDesktopPayload,
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        setErrorMsg(data.error || "Could not dispatch desktop action.");
        return;
      }
      flashNotice(`Dispatched "${title}".`);
      await refreshAll();
    } catch {
      setErrorMsg("Network error dispatching desktop action.");
    } finally {
      setActionBusyKey(null);
    }
  };

  const handleDispatchAndroid = async (
    key: string,
    title: string,
    explicitAndroidPayload: Record<string, unknown>
  ) => {
    setActionBusyKey(key);
    setErrorMsg("");
    try {
      const resp = await authFetch("/api/automation/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: title,
          title,
          route: "android_companion",
          deviceId: selectedAndroidId || undefined,
          explicitAndroidPayload,
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        setErrorMsg(data.error || "Could not dispatch Android action.");
        return;
      }
      flashNotice(`Dispatched "${title}".`);
      await refreshAll();
    } catch {
      setErrorMsg("Network error dispatching Android action.");
    } finally {
      setActionBusyKey(null);
    }
  };

  const handleSaveConfig = async () => {
    if (!configDraft) return;
    setSavingConfig(true);
    setConfigSavedNote("");
    setErrorMsg("");
    try {
      const resp = await authFetch("/api/automation/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(configDraft),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        config?: AutomationConfigData;
      };
      if (!resp.ok || !data.ok) {
        setErrorMsg(data.error || "Could not save automation settings.");
        return;
      }
      if (data.config) setConfigDraft(data.config);
      setConfigSavedNote("Settings saved persistently.");
      await refreshAll();
    } catch {
      setErrorMsg("Network error saving settings.");
    } finally {
      setSavingConfig(false);
    }
  };

  const handleDownloadBackup = async () => {
    setBackupBusy(true);
    setErrorMsg("");
    try {
      const resp = await authFetch("/api/automation/backup");
      const data = await resp.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `aether-automation-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flashNotice("Non-secret backup downloaded.");
    } catch {
      setErrorMsg("Could not export automation backup.");
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreBackup = async () => {
    if (!restoreText.trim()) return;
    setBackupBusy(true);
    setErrorMsg("");
    try {
      const parsed = JSON.parse(restoreText) as Record<string, unknown>;
      const resp = await authFetch("/api/automation/backup/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        config?: AutomationConfigData;
        schedulesCount?: number;
      };
      if (!resp.ok || !data.ok) {
        setErrorMsg(data.error || "Could not restore backup.");
        return;
      }
      if (data.config) setConfigDraft(data.config);
      setRestoreText("");
      flashNotice(`Backup restored (${data.schedulesCount ?? 0} schedule(s)).`);
      await refreshAll();
    } catch {
      setErrorMsg("Invalid JSON backup payload.");
    } finally {
      setBackupBusy(false);
    }
  };

  const handleCreateSchedule = async () => {
    if (!schedName.trim() || !schedPrompt.trim()) return;
    setSchedBusy(true);
    setErrorMsg("");
    try {
      const resp = await authFetch("/api/automation/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: schedName.trim(),
          prompt: schedPrompt.trim(),
          intervalMinutes: Number(schedMinutes) || 60,
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        setErrorMsg(data.error || "Could not create schedule.");
        return;
      }
      setSchedName("");
      setSchedPrompt("");
      flashNotice("Schedule saved.");
      await refreshAll();
    } catch {
      setErrorMsg("Network error creating schedule.");
    } finally {
      setSchedBusy(false);
    }
  };

  const handleDeleteSchedule = async (id: string) => {
    try {
      await authFetch(`/api/automation/schedules/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      await refreshAll();
    } catch {
      setErrorMsg("Could not delete schedule.");
    }
  };

  const handleRunDueSchedules = async () => {
    try {
      const resp = await authFetch("/api/automation/schedules/run-due", { method: "POST" });
      const data = (await resp.json()) as { triggered?: number };
      flashNotice(`Triggered ${data.triggered ?? 0} due schedule(s).`);
      await refreshAll();
    } catch {
      setErrorMsg("Could not run due schedules.");
    }
  };

  const handleTriggerTemplate = async (tpl: WorkflowTemplateItem) => {
    try {
      const resp = await authFetch("/api/automation/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `${tpl.provider === "home_assistant" ? "Home Assistant" : tpl.provider === "node_red" ? "Node-RED" : "n8n"} workflow: ${tpl.name}`,
          title: tpl.name,
          route: "workflow_n8n",
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        setErrorMsg(data.error || "Could not trigger workflow template.");
        return;
      }
      flashNotice(`Queued "${tpl.name}".`);
      setTab("tasks");
      await refreshAll();
    } catch {
      setErrorMsg("Network error triggering workflow template.");
    }
  };

  const handleGenerateCode = async () => {
    setPairBusy(true);
    setErrorMsg("");
    setCopiedKey(null);
    try {
      const resp = await authFetch("/api/bridge/devices/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedType: pairType,
          label:
            pairLabel.trim() ||
            (pairType === "laptop" ? "My Laptop" : "My Android Phone"),
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        pairing?: { code: string; expiresAt: number };
      };
      if (!resp.ok || !data.ok || !data.pairing) {
        setErrorMsg(data.error || "Could not create pairing code.");
        return;
      }
      setPairingResult({
        code: data.pairing.code,
        expiresAt: data.pairing.expiresAt,
        type: pairType,
      });
    } catch {
      setErrorMsg("Network error creating pairing code.");
    } finally {
      setPairBusy(false);
    }
  };

  const handleRevoke = async (id: string) => {
    try {
      await authFetch(`/api/bridge/devices/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      await refreshAll();
    } catch {
      setErrorMsg("Could not revoke device.");
    }
  };

  const handleApproveCommand = async (id: string) => {
    try {
      await authFetch(`/api/bridge/commands/${encodeURIComponent(id)}/approve`, {
        method: "POST",
      });
      await refreshAll();
    } catch {
      setErrorMsg("Could not approve command.");
    }
  };

  const handleCancelCommand = async (id: string) => {
    try {
      await authFetch(`/api/bridge/commands/${encodeURIComponent(id)}/cancel`, {
        method: "POST",
      });
      await refreshAll();
    } catch {
      setErrorMsg("Could not cancel command.");
    }
  };

  const handleTransferCommand = async (cmdId: string, targetDeviceId: string) => {
    if (!targetDeviceId) return;
    setErrorMsg("");
    try {
      const resp = await authFetch(`/api/bridge/commands/${encodeURIComponent(cmdId)}/transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetDeviceId }),
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        setErrorMsg(data.error || "Could not transfer command.");
        return;
      }
      flashNotice("Command transferred to target device.");
      await refreshAll();
    } catch {
      setErrorMsg("Network error transferring command.");
    }
  };

  const laptopPairCommand = pairingResult
    ? `node aether-laptop-agent.mjs --server ${origin} --pair ${pairingResult.code} --name "${pairLabel.trim() || "My Laptop"}"`
    : "";

  const taskStatusColor = (status: AutomationTaskItem["status"]) => {
    if (status === "completed") return "border-emerald-500/40 text-emerald-300";
    if (status === "failed" || status === "interrupted_restart")
      return "border-rose-500/40 text-rose-300";
    if (status === "awaiting_approval" || status === "paused_for_user")
      return "border-amber-500/40 text-amber-300";
    return "border-sky-500/40 text-sky-300";
  };

  const TABS: Array<{ id: CenterTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "tasks", label: "Tasks", icon: Play },
    { id: "agents", label: "Agents", icon: Bot },
    { id: "coding_git", label: "Coding & Git", icon: Code2 },
    { id: "vision_ocr", label: "Vision & OCR", icon: Eye },
    { id: "knowledge_ds", label: "Knowledge & DB", icon: Database },
    { id: "live_control", label: "Live Control", icon: Play },
    { id: "offline_eco", label: "Offline Eco", icon: ShieldCheck },
    { id: "self_repair", label: "Self-Repair", icon: Wrench },
    { id: "resources", label: "Resources", icon: Activity },
    { id: "engines", label: `Engines (${localEngines.filter((e) => e.installed).length})`, icon: Box },
    { id: "local_flows", label: "Local Flows", icon: Workflow },
    { id: "smart_home", label: "Smart Home", icon: Home },
    { id: "devices", label: `Devices (${devices.length})`, icon: Laptop },
    { id: "browser", label: "Browser", icon: Globe },
    { id: "desktop", label: "Desktop", icon: Monitor },
    { id: "android", label: "Android", icon: Smartphone },
    { id: "workflows", label: "Schedules", icon: CalendarClock },
    { id: "health", label: "Health", icon: Activity },
    { id: "settings", label: "Settings", icon: Settings },
    { id: "history", label: "History", icon: History },
  ];

  const modalContent = (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Automation Center & Device Bridge"
    >
      <div className="w-full max-w-3xl rounded-2xl border border-sky-500/35 bg-[#080d16] text-neutral-100 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-neutral-800 px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="h-4 w-4 text-sky-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white truncate">
                Automation Center & Device Bridge
              </h2>
              <p className="text-[11px] text-neutral-400 truncate">
                Unified AETHER + AERIS control for Browser, Desktop, Android, Workflows & Audit.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void refreshAll()}
              aria-label="Refresh automation center"
              className="rounded-lg border border-neutral-700 bg-black p-1.5 text-neutral-300 hover:border-sky-500/50 hover:text-white cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Automation Center"
              className="rounded-lg border border-neutral-700 bg-black p-1.5 text-neutral-300 hover:border-neutral-500 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* 9-Tab Bar */}
        <div className="flex overflow-x-auto border-b border-neutral-800 bg-black/40 px-2 text-xs">
          {TABS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex shrink-0 items-center gap-1 border-b-2 px-2.5 py-2 font-medium cursor-pointer transition-colors ${
                  tab === item.id
                    ? "border-sky-400 text-white"
                    : "border-transparent text-neutral-400 hover:text-neutral-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-4 space-y-4 text-xs">
          {errorMsg && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-rose-200">
              {errorMsg}
            </div>
          )}
          {statusNotice && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/25 px-3 py-2 text-emerald-200">
              {statusNotice}
            </div>
          )}

          {/* TAB 1: TASKS */}
          {tab === "tasks" && (
            <div className="space-y-3">
              <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">Run Unified Automation Task</span>
                  <span className="text-[10px] text-neutral-400">
                    Browser:{" "}
                    <span
                      className={
                        health?.browser?.chromiumAvailable ? "text-emerald-300" : "text-amber-300"
                      }
                    >
                      {health?.browser?.chromiumAvailable ? "Chromium Ready" : "Not Found"}
                    </span>
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={quickPrompt}
                    onChange={(e) => setQuickPrompt(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleRunQuickTask();
                    }}
                    placeholder='e.g. "Compare https://example.com https://iana.org" or "Set alarm 07:00"'
                    className="flex-1 min-w-[200px] rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-white placeholder:text-neutral-500 focus:border-sky-500 focus:outline-none"
                  />
                  <select
                    aria-label="Task priority"
                    value={quickPriority}
                    onChange={(e) =>
                      setQuickPriority(e.target.value as "high" | "normal" | "low")
                    }
                    className="rounded-lg border border-neutral-700 bg-black px-2 py-1.5 text-[11px] text-neutral-200 focus:border-sky-500 focus:outline-none"
                  >
                    <option value="high">High</option>
                    <option value="normal">Normal</option>
                    <option value="low">Low</option>
                  </select>
                  <button
                    type="button"
                    disabled={quickBusy || !quickPrompt.trim()}
                    onClick={() => void handleRunQuickTask()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 font-semibold text-black hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
                  >
                    {quickBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    <span>Run</span>
                  </button>
                </div>
              </div>

              {health?.tasksSummary && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                  <div className="rounded-lg border border-neutral-800 bg-black/40 p-2">
                    <div className="text-sm font-semibold text-sky-300">
                      {health.tasksSummary.running + health.tasksSummary.queued}
                    </div>
                    <div className="text-[10px] text-neutral-400">Active</div>
                  </div>
                  <div className="rounded-lg border border-neutral-800 bg-black/40 p-2">
                    <div className="text-sm font-semibold text-amber-300">
                      {health.tasksSummary.awaitingApproval}
                    </div>
                    <div className="text-[10px] text-neutral-400">Approval</div>
                  </div>
                  <div className="rounded-lg border border-neutral-800 bg-black/40 p-2">
                    <div className="text-sm font-semibold text-amber-200">
                      {health.tasksSummary.pausedForUser ?? 0}
                    </div>
                    <div className="text-[10px] text-neutral-400">User Input</div>
                  </div>
                  <div className="rounded-lg border border-neutral-800 bg-black/40 p-2">
                    <div className="text-sm font-semibold text-emerald-300">
                      {health.tasksSummary.completed}
                    </div>
                    <div className="text-[10px] text-neutral-400">Completed</div>
                  </div>
                  <div className="rounded-lg border border-neutral-800 bg-black/40 p-2">
                    <div className="text-sm font-semibold text-rose-300">
                      {health.tasksSummary.failed + health.tasksSummary.interrupted}
                    </div>
                    <div className="text-[10px] text-neutral-400">Failed / Retry</div>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {tasks.length === 0 ? (
                  <div className="rounded-lg border border-neutral-800 bg-black/40 p-3 text-neutral-400">
                    No automation tasks yet. Launch a browser extraction, comparison, desktop, or Android task above.
                  </div>
                ) : (
                  tasks.map((t) => {
                    const isExpanded = expandedTaskId === t.id;
                    return (
                      <div
                        key={t.id}
                        className="rounded-xl border border-neutral-800 bg-black/55 p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-white truncate">{t.title}</div>
                            <div className="text-[10px] text-neutral-400 truncate">
                              {t.route} · {t.agent.toUpperCase()} · {t.priority || "normal"}
                              {t.profileId ? ` · profile:${t.profileId}` : ""} · {t.prompt}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[9px] font-mono ${taskStatusColor(t.status)}`}
                            >
                              {t.status}
                            </span>
                            {(t.plan?.length || t.comparisonReport) && (
                              <button
                                type="button"
                                onClick={() => setExpandedTaskId(isExpanded ? null : t.id)}
                                className="rounded border border-neutral-700 bg-black p-1 text-neutral-300 hover:text-white cursor-pointer"
                                aria-label="Toggle task plan details"
                              >
                                {isExpanded ? (
                                  <ChevronUp className="h-3 w-3" />
                                ) : (
                                  <ChevronDown className="h-3 w-3" />
                                )}
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex justify-between text-[10px] text-neutral-400">
                            <span className="truncate">{t.currentStep}</span>
                            <span className="font-mono">{t.progressPct}%</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-800">
                            <div
                              className={`h-full transition-all ${
                                t.status === "failed" || t.status === "interrupted_restart"
                                  ? "bg-rose-500"
                                  : t.status === "completed"
                                  ? "bg-emerald-400"
                                  : t.status === "paused_for_user"
                                  ? "bg-amber-400"
                                  : "bg-sky-400"
                              }`}
                              style={{ width: `${Math.max(0, Math.min(100, t.progressPct))}%` }}
                            />
                          </div>
                        </div>

                        {t.status === "paused_for_user" && (
                          <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-950/25 px-2.5 py-2 text-[11px] text-amber-200">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                            <div>
                              <div className="font-semibold">
                                Manual verification required ({t.challenge?.kind || "challenge"})
                              </div>
                              <div className="text-[10px] text-amber-100/80">
                                {t.challenge?.detail ||
                                  "Complete login / CAPTCHA / MFA manually. Security protections are never bypassed."}
                              </div>
                            </div>
                          </div>
                        )}

                        {t.resultSummary && (
                          <div className="text-[11px] text-emerald-200/90">{t.resultSummary}</div>
                        )}
                        {t.error && t.status !== "paused_for_user" && (
                          <div className="text-[11px] text-rose-300">{t.error}</div>
                        )}

                        {isExpanded && (
                          <div className="space-y-2 border-t border-neutral-800/80 pt-2">
                            {t.plan && t.plan.length > 0 && (
                              <div className="space-y-1">
                                <div className="text-[10px] font-semibold text-neutral-300">
                                  Execution Plan
                                </div>
                                {t.plan.map((st) => (
                                  <div
                                    key={st.order}
                                    className="text-[10px] text-neutral-400 font-mono"
                                  >
                                    {st.order}. [{st.engine}] {st.label}
                                  </div>
                                ))}
                              </div>
                            )}
                            {t.comparisonReport && (
                              <div className="space-y-1">
                                <div className="text-[10px] font-semibold text-sky-300">
                                  Comparison Report
                                </div>
                                <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-neutral-800 bg-black p-2 font-mono text-[10px] text-neutral-200">
                                  {t.comparisonReport}
                                </pre>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5">
                          {t.status === "awaiting_approval" && (
                            <button
                              type="button"
                              onClick={() => void handleTaskAction(t.id, "approve")}
                              className="rounded border border-emerald-500/40 bg-emerald-950/40 px-2 py-0.5 text-[10px] text-emerald-200 hover:bg-emerald-900/40 cursor-pointer"
                            >
                              Approve
                            </button>
                          )}
                          {(t.status === "queued" ||
                            t.status === "running" ||
                            t.status === "awaiting_approval" ||
                            t.status === "paused_for_user") && (
                            <button
                              type="button"
                              onClick={() => void handleTaskAction(t.id, "cancel")}
                              className="rounded border border-neutral-700 bg-black px-2 py-0.5 text-[10px] text-neutral-300 hover:border-rose-500/50 cursor-pointer"
                            >
                              Cancel
                            </button>
                          )}
                          {(t.status === "failed" ||
                            t.status === "interrupted_restart" ||
                            t.status === "cancelled" ||
                            t.status === "paused_for_user") && (
                            <button
                              type="button"
                              onClick={() => void handleTaskAction(t.id, "retry")}
                              className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-950/30 px-2 py-0.5 text-[10px] text-sky-200 hover:bg-sky-900/40 cursor-pointer"
                            >
                              <RotateCcw className="h-2.5 w-2.5" />
                              <span>{t.status === "paused_for_user" ? "Resume / Retry" : "Retry"}</span>
                            </button>
                          )}
                          {t.artifacts?.map((a) => (
                            <a
                              key={a.id}
                              href={apiUrl(a.downloadUrl)}
                              target="_blank"
                              rel="noreferrer"
                              title={a.sha256 ? `SHA-256: ${a.sha256}` : a.fileName}
                              className="inline-flex items-center gap-1 rounded border border-neutral-700 bg-neutral-950 px-2 py-0.5 text-[10px] text-sky-300 hover:border-sky-500/50"
                            >
                              <ExternalLink className="h-2.5 w-2.5" />
                              <span>
                                {a.kind}
                                {a.sha256 ? ` · ${a.sha256.slice(0, 8)}` : ""}
                              </span>
                            </a>
                          ))}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* TAB 2: DEVICES */}
          {tab === "devices" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">Pair New Device</span>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      "aether-laptop-agent.mjs",
                      "browser-runner.mjs",
                      "desktop-control.mjs",
                      "package.json",
                      "setup.mjs",
                    ].map((file) => (
                      <a
                        key={file}
                        href={apiUrl(`/api/bridge/agent/download/${file}`)}
                        download={file}
                        className="inline-flex items-center gap-1 rounded border border-sky-500/35 bg-sky-950/25 px-1.5 py-0.5 text-[10px] text-sky-200 hover:bg-sky-900/40"
                      >
                        <Download className="h-2.5 w-2.5" />
                        <span>{file === "aether-laptop-agent.mjs" ? "agent.mjs" : file}</span>
                      </a>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPairType("laptop")}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 cursor-pointer ${
                      pairType === "laptop"
                        ? "border-sky-400 bg-sky-500/20 text-white"
                        : "border-neutral-700 bg-neutral-950 text-neutral-400"
                    }`}
                  >
                    <Laptop className="h-3.5 w-3.5" />
                    <span>Laptop / PC</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPairType("android")}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 cursor-pointer ${
                      pairType === "android"
                        ? "border-sky-400 bg-sky-500/20 text-white"
                        : "border-neutral-700 bg-neutral-950 text-neutral-400"
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    <span>Android APK</span>
                  </button>
                  <input
                    type="text"
                    value={pairLabel}
                    onChange={(e) => setPairLabel(e.target.value)}
                    placeholder={pairType === "laptop" ? "My Laptop" : "My Phone"}
                    className="flex-1 min-w-[140px] rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-white placeholder:text-neutral-500 focus:border-sky-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={pairBusy}
                    onClick={() => void handleGenerateCode()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 font-semibold text-black hover:bg-neutral-200 disabled:opacity-60 cursor-pointer"
                  >
                    {pairBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>Get Code</span>
                  </button>
                </div>

                {pairingResult && (
                  <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/20 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-emerald-200">
                        One-time pairing code (valid 10 min):
                      </span>
                      <span className="font-mono text-sm font-bold tracking-wider text-white">
                        {pairingResult.code}
                      </span>
                    </div>
                    {pairingResult.type === "laptop" ? (
                      <div className="space-y-1">
                        <div className="rounded bg-black px-2 py-1.5 font-mono text-[10px] text-sky-200 break-all">
                          {laptopPairCommand}
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(laptopPairCommand, "pair")}
                          className="inline-flex items-center gap-1 rounded border border-neutral-700 bg-black px-2 py-1 text-[10px] text-neutral-200 hover:border-sky-500/50 cursor-pointer"
                        >
                          {copiedKey === "pair" ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>
                            {copiedKey === "pair" ? "Copied command!" : "Copy setup command"}
                          </span>
                        </button>
                      </div>
                    ) : (
                      <div className="text-[11px] text-neutral-300">
                        Enter this code in your Aether Android Companion APK pairing settings (
                        <code>POST /api/bridge/devices/register</code>).
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-white">Paired Devices ({devices.length})</div>
                {devices.length === 0 ? (
                  <div className="rounded-lg border border-neutral-800 bg-black/40 p-3 text-neutral-400">
                    No devices paired yet. Generate a code above to connect your laptop or phone.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {devices.map((d) => (
                      <div
                        key={d.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-black/60 px-3 py-2"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          {d.type === "laptop" ? (
                            <Laptop className="h-4 w-4 text-sky-400 shrink-0" />
                          ) : d.type === "n8n" ? (
                            <Workflow className="h-4 w-4 text-violet-400 shrink-0" />
                          ) : (
                            <Smartphone className="h-4 w-4 text-emerald-400 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="font-medium text-white truncate">{d.name}</div>
                            <div className="text-[10px] font-mono text-neutral-400 truncate">
                              {d.type}
                              {d.platform ? ` · ${d.platform}` : ""} ·{" "}
                              <span className={d.online ? "text-emerald-300" : "text-neutral-500"}>
                                {d.online ? "Online" : "Offline"}
                              </span>
                              {` · seen ${formatShortTime(d.lastSeenAt)}`}
                              {typeof d.reconnectCount === "number" && d.reconnectCount > 0
                                ? ` · reconnects:${d.reconnectCount}`
                                : ""}
                              {d.capabilities?.length
                                ? ` · ${d.capabilities.slice(0, 3).join(", ")}`
                                : ""}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRevoke(d.id)}
                          className="inline-flex items-center gap-1 rounded border border-neutral-700 bg-neutral-950 px-2 py-1 text-[10px] text-neutral-300 hover:border-rose-500/50 hover:text-rose-300 cursor-pointer shrink-0"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Revoke</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {commands.length > 0 && (
                <div className="space-y-2">
                  <div className="font-semibold text-white">Recent Device Queue</div>
                  <div className="space-y-1.5">
                    {commands.map((c) => {
                      const transferCandidates = devices.filter(
                        (d) => d.type === c.deviceType && d.id !== c.deviceId
                      );
                      const canTransfer =
                        (c.status === "queued" || c.status === "failed") &&
                        transferCandidates.length > 0;
                      return (
                        <div
                          key={c.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-black/50 px-2.5 py-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-neutral-100 truncate">
                              {c.label}{" "}
                              <span className="text-[10px] text-neutral-400">
                                → {c.deviceName}
                              </span>
                            </div>
                            {c.resultNote && (
                              <div className="text-[10px] text-neutral-400 truncate">
                                {c.resultNote}
                              </div>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {canTransfer && (
                              <div className="inline-flex items-center gap-1">
                                <select
                                  aria-label="Target device for transfer"
                                  value={transferTargets[c.id] || transferCandidates[0].id}
                                  onChange={(e) =>
                                    setTransferTargets({
                                      ...transferTargets,
                                      [c.id]: e.target.value,
                                    })
                                  }
                                  className="rounded border border-neutral-700 bg-black px-1.5 py-0.5 text-[10px] text-neutral-200"
                                >
                                  {transferCandidates.map((cand) => (
                                    <option key={cand.id} value={cand.id}>
                                      {cand.name}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleTransferCommand(
                                      c.id,
                                      transferTargets[c.id] || transferCandidates[0].id
                                    )
                                  }
                                  className="inline-flex items-center gap-0.5 rounded border border-sky-500/40 bg-sky-950/30 px-1.5 py-0.5 text-[10px] text-sky-200 cursor-pointer"
                                >
                                  <ArrowRightLeft className="h-2.5 w-2.5" />
                                  <span>Move</span>
                                </button>
                              </div>
                            )}
                            {c.status === "awaiting_approval" && (
                              <button
                                type="button"
                                onClick={() => void handleApproveCommand(c.id)}
                                className="rounded border border-emerald-500/40 bg-emerald-950/40 px-2 py-0.5 text-[10px] text-emerald-200 cursor-pointer"
                              >
                                Approve
                              </button>
                            )}
                            {(c.status === "queued" ||
                              c.status === "awaiting_approval" ||
                              c.status === "dispatched") && (
                              <button
                                type="button"
                                onClick={() => void handleCancelCommand(c.id)}
                                className="rounded border border-neutral-700 bg-black px-2 py-0.5 text-[10px] text-neutral-300 cursor-pointer"
                              >
                                Cancel
                              </button>
                            )}
                            <span className="rounded border border-neutral-700 px-1.5 py-0.5 text-[9px] font-mono text-sky-300">
                              {c.status}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: BROWSER */}
          {tab === "browser" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2.5">
                <div className="font-semibold text-white">
                  Multi-Tab Browser & Comparison Runner
                </div>
                <p className="text-[10px] text-neutral-400">
                  Enter one URL to extract & screenshot, or multiple URLs (comma/newline separated) to run a multi-tab comparison report.
                </p>
                <textarea
                  rows={2}
                  value={browserUrlsInput}
                  onChange={(e) => setBrowserUrlsInput(e.target.value)}
                  placeholder="https://example.com, https://www.iana.org"
                  className="w-full rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-white placeholder:text-neutral-500 focus:border-sky-500 focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={browserProfileInput}
                    onChange={(e) => setBrowserProfileInput(e.target.value)}
                    placeholder="Optional isolated profile ID (e.g. work)"
                    className="flex-1 min-w-[180px] rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-white placeholder:text-neutral-500 focus:border-sky-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={browserBusy || !browserUrlsInput.trim()}
                    onClick={() => void handleRunBrowserQuick()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 font-semibold text-black hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
                  >
                    {browserBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Globe className="h-3.5 w-3.5" />
                    )}
                    <span>Run Browser</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-white">
                  Isolated Browser Profiles ({profiles.length})
                </div>
                {profiles.length === 0 ? (
                  <div className="rounded-lg border border-neutral-800 bg-black/40 p-3 text-neutral-400">
                    No saved profiles yet. Specify a profile ID above to persist cookies/storage state separately per session.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {profiles.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-black/55 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="font-mono text-white">{p.id}</div>
                          <div className="text-[10px] text-neutral-400">
                            {Math.round(p.sizeBytes / 1024 * 10) / 10} KB ·{" "}
                            {p.pathExists ? "Saved state" : "Empty"}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setBrowserProfileInput(p.id)}
                            className="rounded border border-sky-500/40 bg-sky-950/30 px-2 py-0.5 text-[10px] text-sky-200 cursor-pointer"
                          >
                            Use
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteProfile(p.id)}
                            className="rounded border border-neutral-700 bg-black p-1 text-neutral-300 hover:border-rose-500/50 hover:text-rose-300 cursor-pointer"
                            aria-label={`Delete profile ${p.id}`}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-white">
                  Recent Screenshots & Downloads ({artifacts.length})
                </div>
                {artifacts.length === 0 ? (
                  <div className="rounded-lg border border-neutral-800 bg-black/40 p-3 text-neutral-400">
                    No captured browser artifacts yet.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {artifacts.map((a) => (
                      <div
                        key={a.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-black/50 px-3 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-white truncate">{a.fileName}</div>
                          <div className="text-[10px] font-mono text-neutral-400 truncate">
                            {a.kind} · {Math.round((a.sizeBytes / 1024) * 10) / 10} KB
                            {a.sha256 ? ` · sha256:${a.sha256.slice(0, 12)}` : ""}
                          </div>
                        </div>
                        <a
                          href={apiUrl(a.downloadUrl)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-sky-500/40 px-2 py-0.5 text-[10px] text-sky-300 hover:bg-sky-950/40"
                        >
                          <ExternalLink className="h-2.5 w-2.5" />
                          <span>Open</span>
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: DESKTOP */}
          {tab === "desktop" && (
            <div className="space-y-3">
              <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">PC / Laptop Controls</span>
                  <select
                    aria-label="Select laptop device"
                    value={selectedDesktopId}
                    onChange={(e) => setSelectedDesktopId(e.target.value)}
                    className="rounded border border-neutral-700 bg-black px-2 py-1 text-[11px] text-neutral-200"
                  >
                    <option value="">Auto (first online laptop)</option>
                    {laptopDevices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.online ? "Online" : "Offline"})
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-[10px] text-neutral-400">
                  Commands are dispatched through your paired Laptop Agent v2. OS tools not installed on the target machine are reported honestly.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(
                  [
                    ["desk_win", "Active Window", { desktopAction: "active_window" }],
                    ["desk_mon", "Detect Monitors", { desktopAction: "monitors" }],
                    ["desk_shot", "Screen Capture", { desktopAction: "screen_capture" }],
                    ["desk_clip", "Read Clipboard", { desktopAction: "clipboard_read" }],
                    ["desk_fm_dl", "Open Downloads", { desktopAction: "file_manager_open", value: "downloads" }],
                    ["desk_fm_doc", "Open Documents", { desktopAction: "file_manager_open", value: "documents" }],
                    ["desk_vol_up", "Volume Up", { desktopAction: "system_volume", value: "up" }],
                    ["desk_vol_dn", "Volume Down", { desktopAction: "system_volume", value: "down" }],
                    ["desk_vol_m", "Mute Audio", { desktopAction: "system_volume", value: "mute" }],
                    ["desk_med_pp", "Media Play / Pause", { desktopAction: "system_media", value: "play_pause" }],
                    ["desk_med_nx", "Media Next", { desktopAction: "system_media", value: "next" }],
                    ["desk_w_max", "Maximize Window", { desktopAction: "window_manage", value: "maximize" }],
                    ["desk_w_min", "Minimize Window", { desktopAction: "window_manage", value: "minimize" }],
                    ["desk_lock", "Lock Screen", { desktopAction: "system_lock" }],
                  ] as const
                ).map(([key, label, payload]) => (
                  <button
                    key={key}
                    type="button"
                    disabled={actionBusyKey === key}
                    onClick={() => void handleDispatchDesktop(key, label, { ...payload })}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-neutral-800 bg-black/60 px-2.5 py-2 text-[11px] text-neutral-100 hover:border-sky-500/50 hover:bg-sky-950/20 disabled:opacity-50 cursor-pointer"
                  >
                    {actionBusyKey === key && <Loader2 className="h-3 w-3 animate-spin" />}
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* TAB 5: ANDROID */}
          {tab === "android" && (
            <div className="space-y-3">
              <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">Android Companion Controls</span>
                  <select
                    aria-label="Select Android device"
                    value={selectedAndroidId}
                    onChange={(e) => setSelectedAndroidId(e.target.value)}
                    className="rounded border border-neutral-700 bg-black px-2 py-1 text-[11px] text-neutral-200"
                  >
                    <option value="">Auto (first online phone)</option>
                    {androidDevices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.online ? "Online" : "Offline"})
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-[10px] text-neutral-400">
                  Requires the paired Aether Android Companion APK with Accessibility / Notification access enabled on the phone. OTP codes are redacted safely.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(
                  [
                    ["and_health", "Device Health", { androidAction: "device_health" }],
                    ["and_screen", "Inspect Screen", { androidAction: "inspect_screen" }],
                    ["and_notif", "Read Notifications", { androidAction: "notification_list" }],
                    ["and_wifi", "Wi-Fi Settings", { androidAction: "settings_open", value: "wifi" }],
                    ["and_bt", "Bluetooth Settings", { androidAction: "settings_open", value: "bluetooth" }],
                    ["and_bat", "Battery Settings", { androidAction: "settings_open", value: "battery" }],
                    ["and_cal", "Add Calendar Event", { androidAction: "add_calendar_event", value: "Aether Reminder" }],
                  ] as const
                ).map(([key, label, payload]) => (
                  <button
                    key={key}
                    type="button"
                    disabled={actionBusyKey === key}
                    onClick={() => void handleDispatchAndroid(key, label, { ...payload })}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-neutral-800 bg-black/60 px-2.5 py-2 text-[11px] text-neutral-100 hover:border-emerald-500/50 hover:bg-emerald-950/20 disabled:opacity-50 cursor-pointer"
                  >
                    {actionBusyKey === key && <Loader2 className="h-3 w-3 animate-spin" />}
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="flex items-center gap-2 rounded-lg border border-neutral-800 bg-black/55 p-2.5">
                  <input
                    type="text"
                    value={androidAlarmTime}
                    onChange={(e) => setAndroidAlarmTime(e.target.value)}
                    placeholder="07:00"
                    className="w-24 rounded border border-neutral-700 bg-black px-2 py-1 text-white"
                  />
                  <button
                    type="button"
                    disabled={actionBusyKey === "and_alarm"}
                    onClick={() =>
                      void handleDispatchAndroid("and_alarm", `Set alarm ${androidAlarmTime}`, {
                        androidAction: "set_alarm",
                        value: androidAlarmTime,
                      })
                    }
                    className="flex-1 rounded border border-emerald-500/40 bg-emerald-950/30 px-2.5 py-1 text-[11px] text-emerald-200 cursor-pointer"
                  >
                    Set Alarm
                  </button>
                </div>
                <div className="flex items-center gap-2 rounded-lg border border-neutral-800 bg-black/55 p-2.5">
                  <input
                    type="number"
                    min={10}
                    max={86400}
                    value={androidTimerSeconds}
                    onChange={(e) => setAndroidTimerSeconds(e.target.value)}
                    className="w-24 rounded border border-neutral-700 bg-black px-2 py-1 text-white"
                  />
                  <button
                    type="button"
                    disabled={actionBusyKey === "and_timer"}
                    onClick={() =>
                      void handleDispatchAndroid(
                        "and_timer",
                        `Set timer ${androidTimerSeconds}s`,
                        {
                          androidAction: "set_timer",
                          value: androidTimerSeconds,
                        }
                      )
                    }
                    className="flex-1 rounded border border-emerald-500/40 bg-emerald-950/30 px-2.5 py-1 text-[11px] text-emerald-200 cursor-pointer"
                  >
                    Set Timer (sec)
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: WORKFLOWS */}
          {tab === "workflows" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="font-semibold text-white">
                  Workflow Templates ({templates.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {templates.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2 flex flex-col justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-white truncate">{tpl.name}</span>
                          <span className="rounded border border-violet-500/40 px-1.5 py-0.5 text-[9px] font-mono text-violet-300 shrink-0">
                            {tpl.provider}
                          </span>
                        </div>
                        <div className="text-[10px] text-neutral-400">{tpl.description}</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            copyText(JSON.stringify(tpl.samplePayload, null, 2), tpl.id)
                          }
                          className="inline-flex items-center gap-1 rounded border border-neutral-700 bg-black px-2 py-1 text-[10px] text-neutral-200 cursor-pointer"
                        >
                          {copiedKey === tpl.id ? (
                            <Check className="h-2.5 w-2.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-2.5 w-2.5" />
                          )}
                          <span>{copiedKey === tpl.id ? "Copied" : "Copy Payload"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleTriggerTemplate(tpl)}
                          className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-950/30 px-2 py-1 text-[10px] text-sky-200 cursor-pointer"
                        >
                          <Play className="h-2.5 w-2.5" />
                          <span>Trigger</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-white">
                    <CalendarClock className="h-3.5 w-3.5 text-sky-400" />
                    <span>Recurring Schedules ({schedules.length})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRunDueSchedules()}
                    className="rounded border border-neutral-700 bg-black px-2 py-1 text-[10px] text-neutral-200 hover:border-sky-500/50 cursor-pointer"
                  >
                    Run Due Now
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    value={schedName}
                    onChange={(e) => setSchedName(e.target.value)}
                    placeholder="Schedule name"
                    className="rounded-lg border border-neutral-700 bg-black px-2 py-1.5 text-white placeholder:text-neutral-500"
                  />
                  <input
                    type="text"
                    value={schedPrompt}
                    onChange={(e) => setSchedPrompt(e.target.value)}
                    placeholder="Prompt (e.g. Open example.com...)"
                    className="sm:col-span-2 rounded-lg border border-neutral-700 bg-black px-2 py-1.5 text-white placeholder:text-neutral-500"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={5}
                      max={10080}
                      value={schedMinutes}
                      onChange={(e) => setSchedMinutes(e.target.value)}
                      className="w-20 rounded-lg border border-neutral-700 bg-black px-2 py-1.5 text-white"
                      title="Interval in minutes"
                    />
                    <button
                      type="button"
                      disabled={schedBusy || !schedName.trim() || !schedPrompt.trim()}
                      onClick={() => void handleCreateSchedule()}
                      className="flex-1 rounded-lg bg-white px-2 py-1.5 font-semibold text-black disabled:opacity-50 cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </div>
                {schedules.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {schedules.map((s) => (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-black/50 px-2.5 py-1.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-white font-medium truncate">{s.name}</div>
                          <div className="text-[10px] text-neutral-400 truncate">
                            Every {s.intervalMinutes} min · {s.route} · next{" "}
                            {formatShortTime(s.nextRunAt)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSchedule(s.id)}
                          className="rounded border border-neutral-700 bg-black p-1 text-neutral-300 hover:border-rose-500/50 hover:text-rose-300 cursor-pointer"
                          aria-label={`Delete schedule ${s.name}`}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 7: HEALTH */}
          {tab === "health" && (
            <div className="space-y-4">
              {health?.worker && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="rounded-lg border border-neutral-800 bg-black/50 p-2.5">
                    <div className="text-[10px] text-neutral-400">Browser Worker</div>
                    <div
                      className={`font-semibold ${
                        health.browser?.chromiumAvailable ? "text-emerald-300" : "text-amber-300"
                      }`}
                    >
                      {health.browser?.chromiumAvailable ? "Ready" : "Missing"}
                    </div>
                  </div>
                  <div className="rounded-lg border border-neutral-800 bg-black/50 p-2.5">
                    <div className="text-[10px] text-neutral-400">Memory (RSS / Heap)</div>
                    <div className="font-semibold text-white">
                      {health.worker.memoryRssMb} / {health.worker.heapUsedMb} MB
                    </div>
                  </div>
                  <div className="rounded-lg border border-neutral-800 bg-black/50 p-2.5">
                    <div className="text-[10px] text-neutral-400">Runtime / CPUs</div>
                    <div className="font-semibold text-white">
                      {health.worker.platform} · {health.worker.cpuCount ?? "?"} CPU
                    </div>
                  </div>
                  <div className="rounded-lg border border-neutral-800 bg-black/50 p-2.5">
                    <div className="text-[10px] text-neutral-400">State Schema</div>
                    <div className="font-semibold text-sky-300">
                      v{health.schemaVersion ?? 2} · {health.worker.nodeVersion}
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="font-semibold text-white">Open-Source Tool Status</div>
                {health?.openSourceTools?.map((tool) => (
                  <div
                    key={tool.name}
                    className="flex items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-black/50 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-white">{tool.name}</div>
                      <div className="text-[10px] text-neutral-400">
                        {tool.purpose} · {tool.scope}
                      </div>
                    </div>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[9px] font-mono shrink-0 ${
                        tool.ready
                          ? "border-emerald-500/40 text-emerald-300"
                          : "border-neutral-700 text-neutral-400"
                      }`}
                    >
                      {tool.ready ? "Ready" : "External / Optional"}
                    </span>
                  </div>
                ))}
              </div>

              {health?.providerReadiness && health.providerReadiness.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold text-white">Provider Readiness (No Secrets)</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {health.providerReadiness.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-black/45 px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <div className="text-neutral-200 truncate">{p.name}</div>
                          <div className="text-[9px] text-neutral-500">
                            {p.tier === "free_local" ? "Free / Local" : "Optional API Key"}
                          </div>
                        </div>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[9px] font-mono shrink-0 ${
                            p.connected
                              ? "border-emerald-500/40 text-emerald-300"
                              : "border-neutral-700 text-neutral-400"
                          }`}
                        >
                          {p.connectionStatus}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 8: SETTINGS */}
          {tab === "settings" && configDraft && (
            <div className="space-y-3">
              <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2.5">
                <div className="font-semibold text-white">Connected Workflow Endpoints</div>
                <p className="text-[10px] text-neutral-400">
                  Non-secret endpoint URLs persist across server restarts. Keep API keys strictly in backend environment variables (.env).
                </p>
                <label className="block space-y-1">
                  <span className="text-[11px] text-neutral-300">n8n Webhook URL</span>
                  <input
                    type="url"
                    value={configDraft.n8nWebhookUrl}
                    onChange={(e) =>
                      setConfigDraft({ ...configDraft, n8nWebhookUrl: e.target.value })
                    }
                    placeholder="https://n8n.yourdomain.com/webhook/aether"
                    className="w-full rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-white placeholder:text-neutral-500 focus:border-sky-500 focus:outline-none"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-neutral-300">
                    Home Assistant Webhook URL (optional)
                  </span>
                  <input
                    type="url"
                    value={configDraft.homeAssistantUrl}
                    onChange={(e) =>
                      setConfigDraft({ ...configDraft, homeAssistantUrl: e.target.value })
                    }
                    placeholder="https://ha.yourdomain.com/api/webhook/aether"
                    className="w-full rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-white placeholder:text-neutral-500 focus:border-sky-500 focus:outline-none"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-neutral-300">
                    Node-RED Webhook URL (optional)
                  </span>
                  <input
                    type="url"
                    value={configDraft.nodeRedUrl}
                    onChange={(e) =>
                      setConfigDraft({ ...configDraft, nodeRedUrl: e.target.value })
                    }
                    placeholder="https://nodered.yourdomain.com/aether"
                    className="w-full rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-white placeholder:text-neutral-500 focus:border-sky-500 focus:outline-none"
                  />
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-neutral-300">Default Profile ID</span>
                    <input
                      type="text"
                      value={configDraft.defaultProfileId || ""}
                      onChange={(e) =>
                        setConfigDraft({ ...configDraft, defaultProfileId: e.target.value })
                      }
                      placeholder="optional"
                      className="w-full rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-white"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-neutral-300">Timeout (ms)</span>
                    <input
                      type="number"
                      min={3000}
                      max={60000}
                      value={configDraft.defaultTimeoutMs}
                      onChange={(e) =>
                        setConfigDraft({
                          ...configDraft,
                          defaultTimeoutMs: Number(e.target.value) || 12000,
                        })
                      }
                      className="w-full rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-white"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-neutral-300">Default Retries</span>
                    <input
                      type="number"
                      min={0}
                      max={3}
                      value={configDraft.defaultRetries}
                      onChange={(e) =>
                        setConfigDraft({
                          ...configDraft,
                          defaultRetries: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-white"
                    />
                  </label>
                </div>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2">
                <div className="font-semibold text-white">Safety Approval Gates</div>
                {(
                  [
                    ["requireApprovalForSend", "Require approval before sending messages/emails"],
                    ["requireApprovalForDelete", "Require approval before deleting files/folders"],
                    ["requireApprovalForPayment", "Require approval before payment actions"],
                    ["requireApprovalForScript", "Require approval before allowlisted desktop scripts"],
                    ["browserHeadless", "Run Playwright Chromium in headless mode"],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between gap-2 text-[11px] text-neutral-200 cursor-pointer"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(configDraft[key])}
                      onChange={(e) =>
                        setConfigDraft({ ...configDraft, [key]: e.target.checked })
                      }
                      className="accent-sky-400"
                    />
                  </label>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-emerald-300">{configSavedNote}</span>
                <button
                  type="button"
                  disabled={savingConfig}
                  onClick={() => void handleSaveConfig()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 font-semibold text-black hover:bg-neutral-200 disabled:opacity-60 cursor-pointer"
                >
                  {savingConfig && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Save Configuration</span>
                </button>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">
                    Non-Secret Backup & Restore
                  </span>
                  <button
                    type="button"
                    disabled={backupBusy}
                    onClick={() => void handleDownloadBackup()}
                    className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-950/30 px-2.5 py-1 text-[10px] text-sky-200 cursor-pointer"
                  >
                    <Download className="h-3 w-3" />
                    <span>Download Backup JSON</span>
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={restoreText}
                  onChange={(e) => setRestoreText(e.target.value)}
                  placeholder='Paste exported backup JSON here to restore config & schedules...'
                  className="w-full rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 font-mono text-[10px] text-white placeholder:text-neutral-500"
                />
                <button
                  type="button"
                  disabled={backupBusy || !restoreText.trim()}
                  onClick={() => void handleRestoreBackup()}
                  className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-950/30 px-2.5 py-1 text-[10px] text-emerald-200 disabled:opacity-50 cursor-pointer"
                >
                  <Upload className="h-3 w-3" />
                  <span>Restore Backup</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 9: HISTORY */}
          {tab === "history" && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="font-semibold text-white">
                  Audit Log ({audit.length})
                </div>
                {audit.length === 0 ? (
                  <div className="rounded-lg border border-neutral-800 bg-black/40 p-3 text-neutral-400">
                    No audit entries recorded yet.
                  </div>
                ) : (
                  <div className="max-h-60 overflow-y-auto space-y-1">
                    {audit.map((a) => (
                      <div
                        key={a.id}
                        className="rounded border border-neutral-800/90 bg-black/45 px-2.5 py-1.5 text-[10px]"
                      >
                        <span className="font-mono text-neutral-500">
                          {formatShortTime(a.timestamp)}
                        </span>{" "}
                        <span className="font-mono text-sky-300">[{a.actor}]</span>{" "}
                        <span className="text-neutral-200">{a.action}:</span>{" "}
                        <span className="text-neutral-400">{a.detail}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="font-semibold text-white">
                  Recent Task History ({tasks.length})
                </div>
                <div className="overflow-x-auto rounded-lg border border-neutral-800">
                  <table className="w-full text-left text-[10px]">
                    <thead className="bg-black/70 text-neutral-400">
                      <tr>
                        <th className="px-2 py-1.5">Task</th>
                        <th className="px-2 py-1.5">Route</th>
                        <th className="px-2 py-1.5">Status</th>
                        <th className="px-2 py-1.5">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-800/70">
                      {tasks.map((t) => (
                        <tr key={t.id} className="bg-black/35">
                          <td className="px-2 py-1.5 text-neutral-100 max-w-[200px] truncate">
                            {t.title}
                          </td>
                          <td className="px-2 py-1.5 font-mono text-neutral-400">{t.route}</td>
                          <td className="px-2 py-1.5 font-mono text-sky-300">{t.status}</td>
                          <td className="px-2 py-1.5 text-neutral-500">
                            {formatShortTime(t.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === "engines" && (
            <LocalEnginesManagerTab
              engines={localEngines}
              storage={engineStorage}
              onRefresh={refreshAll}
              onError={setErrorMsg}
              onNotice={flashNotice}
            />
          )}

          {tab === "local_flows" && (
            <LocalFlowsBuilderTab
              workflows={localWorkflows}
              runs={localWorkflowRuns}
              onRefresh={refreshAll}
              onError={setErrorMsg}
              onNotice={flashNotice}
            />
          )}

          {tab === "agents" && (
            <AgentsOrchestratorTab onError={setErrorMsg} onNotice={flashNotice} />
          )}

          {tab === "coding_git" && (
            <CodingGitManagerTab onError={setErrorMsg} onNotice={flashNotice} />
          )}

          {tab === "vision_ocr" && (
            <VisionOcrTab onError={setErrorMsg} onNotice={flashNotice} />
          )}

          {tab === "knowledge_ds" && (
            <KnowledgeDatasetsTab onError={setErrorMsg} onNotice={flashNotice} />
          )}

          {tab === "live_control" && (
            <LiveAutomationTab onError={setErrorMsg} onNotice={flashNotice} />
          )}

          {tab === "offline_eco" && (
            <OfflineEcosystemTab onError={setErrorMsg} onNotice={flashNotice} />
          )}

          {tab === "self_repair" && (
            <SelfRepairAuditTab onError={setErrorMsg} onNotice={flashNotice} />
          )}

          {tab === "resources" && (
            <ResourceManagerTab onError={setErrorMsg} onNotice={flashNotice} />
          )}

          {tab === "smart_home" && (
            <LocalSmartHomeTab
              mqtt={localMqtt}
              entities={smartEntities}
              scenes={smartScenes}
              onRefresh={refreshAll}
              onError={setErrorMsg}
              onNotice={flashNotice}
            />
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document === "undefined") return null;
  return createPortal(modalContent, document.body);
};
