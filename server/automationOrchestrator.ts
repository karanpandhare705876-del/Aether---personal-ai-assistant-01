import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildBrowserPlanFromPrompt,
  getBrowserAutomationHealth,
  listBrowserArtifacts,
  listBrowserProfiles,
  runBrowserWorkflow,
  validateBrowserTargetUrl,
  type BrowserAutomationStep,
  type BrowserChallengeInfo,
  type BrowserStepExecutionResult,
  type BrowserStructuredData,
  type BrowserWorkflowResult,
} from "./browserAutomation.ts";
import {
  cancelBridgeCommand,
  enqueueBridgeCommand,
  listBridgeCommands,
  listBridgeDevices,
  registerBridgeLifecycleListeners,
  type BridgeActionType,
  type BridgeCommandRecord,
  type BridgeProgressEvent,
} from "./deviceBridge.ts";
import {
  createManagedFolder,
  deleteManagedItem,
  listManagedFolders,
} from "./fileAutomation.ts";
import { listIntegrations } from "./integrationsVault.ts";
import { triggerLocalNodeRedFlow } from "./nodeRedEngine.ts";
import { publishLocalMqtt, runSmartHomeScene, setSmartHomeEntityState, listSmartHomeEntities } from "./smartHomeMqttEngine.ts";
import { runLocalWorkflow, listLocalWorkflows } from "./localWorkflowEngine.ts";
import { getAllLocalEngineStatuses } from "./localEngineManager.ts";

export type AutomationRouteKind =
  | "playwright_browser"
  | "desktop_os"
  | "android_companion"
  | "workflow_n8n"
  | "node_red_local"
  | "smart_home_mqtt"
  | "local_workflow"
  | "file_automation"
  | "device_bridge";

export type AutomationTaskStatus =
  | "awaiting_approval"
  | "paused_for_user"
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "cancelled"
  | "interrupted_restart";

export type AutomationTaskPriority = "high" | "normal" | "low";

export type AutomationRiskLevel =
  | "low"
  | "send_message"
  | "delete"
  | "payment"
  | "profile_update"
  | "script_execute";

export interface TaskPlanStep {
  order: number;
  label: string;
  engine: AutomationRouteKind;
  fallback?: string;
}

export interface AutomationTaskRecord {
  id: string;
  dedupeKey?: string;
  priority: AutomationTaskPriority;
  agent: "aether" | "aeris";
  prompt: string;
  route: AutomationRouteKind;
  title: string;
  plan: TaskPlanStep[];
  status: AutomationTaskStatus;
  risk: AutomationRiskLevel;
  progressPct: number;
  currentStep: string;
  totalSteps: number;
  completedSteps: number;
  attempts: number;
  maxRetries: number;
  createdAt: number;
  updatedAt: number;
  startedAt?: number;
  completedAt?: number;
  resultSummary?: string;
  error?: string;
  finalUrl?: string;
  pageTitle?: string;
  pageExcerpt?: string;
  comparisonReport?: string;
  structuredPages?: BrowserStructuredData[];
  challenge?: BrowserChallengeInfo;
  profileId?: string;
  stepResults?: BrowserStepExecutionResult[];
  artifacts?: Array<{ id: string; kind: string; fileName: string; downloadUrl: string; sha256?: string }>;
  bridgeCommandId?: string;
  targetDeviceId?: string;
  targetDeviceName?: string;
  executionSurface?: "laptop_chrome" | "laptop_desktop" | "android_device" | "server_headless_preview" | "local_engine";
  liveStages?: Array<{ stage: string; pct: number; note: string; at: number }>;
  payload: Record<string, unknown>;
}

export interface AutomationAuditEntry {
  id: string;
  timestamp: number;
  taskId?: string;
  actor: "aether" | "aeris" | "user" | "system";
  action: string;
  route?: AutomationRouteKind;
  status: "ok" | "blocked" | "error" | "pending";
  detail: string;
}

export interface AutomationScheduleRecord {
  id: string;
  name: string;
  prompt: string;
  route: AutomationRouteKind;
  intervalMinutes: number;
  enabled: boolean;
  lastRunAt?: number;
  nextRunAt: number;
  lastStatus?: string;
  createdAt: number;
}

export interface WorkflowTemplateItem {
  id: string;
  provider: "n8n" | "home_assistant" | "node_red";
  name: string;
  description: string;
  samplePayload: Record<string, unknown>;
}

export interface AutomationEcosystemConfig {
  n8nWebhookUrl: string;
  homeAssistantUrl: string;
  nodeRedUrl: string;
  browserHeadless: boolean;
  defaultProfileId: string;
  defaultTimeoutMs: number;
  defaultRetries: number;
  requireApprovalForSend: boolean;
  requireApprovalForDelete: boolean;
  requireApprovalForPayment: boolean;
  requireApprovalForScript: boolean;
  updatedAt: number;
}

interface PersistedAutomationState {
  schemaVersion: number;
  config: AutomationEcosystemConfig;
  tasks: AutomationTaskRecord[];
  schedules: AutomationScheduleRecord[];
  audit: AutomationAuditEntry[];
}

const CURRENT_SCHEMA_VERSION = 2;
const DEDUPE_WINDOW_MS = 15_000;
const MAX_TASKS_HISTORY = 150;
const MAX_AUDIT_HISTORY = 250;

export const WORKFLOW_TEMPLATES: WorkflowTemplateItem[] = [
  {
    id: "n8n-daily-digest",
    provider: "n8n",
    name: "Daily Web Digest to Email/Telegram",
    description: "Collects extracted Playwright page summaries and forwards to an n8n workflow.",
    samplePayload: { event: "aether_digest", source: "playwright", includeScreenshots: false },
  },
  {
    id: "n8n-lead-compare",
    provider: "n8n",
    name: "Website Comparison Report Webhook",
    description: "Sends structured multi-tab comparison reports into Google Sheets / Notion via n8n.",
    samplePayload: { event: "comparison_report", format: "markdown_table" },
  },
  {
    id: "ha-desk-mode",
    provider: "home_assistant",
    name: "Work / Focus Mode Lights & Scene",
    description: "Triggers a Home Assistant webhook to switch lights/devices for focus sessions.",
    samplePayload: { scene: "focus_mode", trigger: "aether_assistant" },
  },
  {
    id: "nodered-file-alert",
    provider: "node_red",
    name: "Task Completion & Failure Alert Flow",
    description: "Routes AETHER task completion/failure notifications through Node-RED.",
    samplePayload: { event: "task_status", severity: "info" },
  },
];

const DEFAULT_CONFIG: AutomationEcosystemConfig = {
  n8nWebhookUrl: "",
  homeAssistantUrl: "",
  nodeRedUrl: "",
  browserHeadless: true,
  defaultProfileId: "",
  defaultTimeoutMs: 12000,
  defaultRetries: 1,
  requireApprovalForSend: true,
  requireApprovalForDelete: true,
  requireApprovalForPayment: true,
  requireApprovalForScript: true,
  updatedAt: Date.now(),
};

const activeControllers = new Map<string, AbortController>();
let workerDraining = false;
let schedulerTimer: NodeJS.Timeout | null = null;

function getStateFilePath(): string {
  const dir = path.resolve(process.env.AETHER_DATA_DIR?.trim() || ".aether-data");
  return path.join(dir, "automation-state.json");
}

function migrateState(raw: Partial<PersistedAutomationState>): PersistedAutomationState {
  const migratedTasks = (Array.isArray(raw.tasks) ? raw.tasks : []).map((t) => ({
    ...t,
    priority: t.priority || "normal",
    plan: Array.isArray(t.plan) ? t.plan : [{ order: 1, label: t.title || "Execute task", engine: t.route }],
  })) as AutomationTaskRecord[];
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    config: { ...DEFAULT_CONFIG, ...(raw.config || {}) },
    tasks: migratedTasks,
    schedules: Array.isArray(raw.schedules) ? raw.schedules : [],
    audit: Array.isArray(raw.audit) ? raw.audit : [],
  };
}

function readState(): PersistedAutomationState {
  const filePath = getStateFilePath();
  try {
    if (!fs.existsSync(filePath)) {
      return {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        config: { ...DEFAULT_CONFIG },
        tasks: [],
        schedules: [],
        audit: [],
      };
    }
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as Partial<PersistedAutomationState>;
    return migrateState(raw);
  } catch {
    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      config: { ...DEFAULT_CONFIG },
      tasks: [],
      schedules: [],
      audit: [],
    };
  }
}

function writeState(state: PersistedAutomationState): void {
  const filePath = getStateFilePath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  state.schemaVersion = CURRENT_SCHEMA_VERSION;
  if (state.tasks.length > MAX_TASKS_HISTORY) {
    state.tasks = state.tasks.slice(-MAX_TASKS_HISTORY);
  }
  if (state.audit.length > MAX_AUDIT_HISTORY) {
    state.audit = state.audit.slice(-MAX_AUDIT_HISTORY);
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

function appendAudit(
  state: PersistedAutomationState,
  entry: Omit<AutomationAuditEntry, "id" | "timestamp">
): void {
  state.audit.push({
    id: `aud-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
    timestamp: Date.now(),
    ...entry,
  });
}

function computeDedupeKey(prompt: string, route: AutomationRouteKind, targetUrl?: string): string {
  const norm = `${route}|${String(prompt || "").trim().toLowerCase()}|${String(targetUrl || "").trim().toLowerCase()}`;
  return crypto.createHash("sha256").update(norm).digest("hex").slice(0, 16);
}

export function recoverInterruptedAutomationTasks(): number {
  const state = readState();
  let recovered = 0;
  const now = Date.now();
  for (const t of state.tasks) {
    if (t.status === "running") {
      t.status = "interrupted_restart";
      t.updatedAt = now;
      t.currentStep = "Interrupted by server restart — ready to retry";
      t.error = "Server restarted while task was executing.";
      recovered += 1;
    }
  }
  if (recovered > 0) {
    appendAudit(state, {
      actor: "system",
      action: "restart_recovery",
      status: "pending",
      detail: `Marked ${recovered} interrupted running task(s) as recoverable after restart.`,
    });
    writeState(state);
  }
  return recovered;
}

function sanitizeWebhookUrl(raw: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  const check = validateBrowserTargetUrl(trimmed, { allowLoopbackForTest: false });
  if (!check.ok) throw new Error(check.error);
  return check.url;
}

export function getAutomationConfig(): AutomationEcosystemConfig {
  return readState().config;
}

export function updateAutomationConfig(
  patch: Partial<AutomationEcosystemConfig>
): AutomationEcosystemConfig {
  const state = readState();
  const next = { ...state.config };
  if (typeof patch.n8nWebhookUrl === "string") next.n8nWebhookUrl = sanitizeWebhookUrl(patch.n8nWebhookUrl);
  if (typeof patch.homeAssistantUrl === "string") next.homeAssistantUrl = sanitizeWebhookUrl(patch.homeAssistantUrl);
  if (typeof patch.nodeRedUrl === "string") next.nodeRedUrl = sanitizeWebhookUrl(patch.nodeRedUrl);
  if (typeof patch.browserHeadless === "boolean") next.browserHeadless = patch.browserHeadless;
  if (typeof patch.defaultProfileId === "string") {
    next.defaultProfileId = patch.defaultProfileId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
  }
  if (typeof patch.defaultTimeoutMs === "number" && Number.isFinite(patch.defaultTimeoutMs)) {
    next.defaultTimeoutMs = Math.max(3000, Math.min(30000, Math.round(patch.defaultTimeoutMs)));
  }
  if (typeof patch.defaultRetries === "number" && Number.isFinite(patch.defaultRetries)) {
    next.defaultRetries = Math.max(0, Math.min(3, Math.round(patch.defaultRetries)));
  }
  if (typeof patch.requireApprovalForSend === "boolean") next.requireApprovalForSend = patch.requireApprovalForSend;
  if (typeof patch.requireApprovalForDelete === "boolean") next.requireApprovalForDelete = patch.requireApprovalForDelete;
  if (typeof patch.requireApprovalForPayment === "boolean") next.requireApprovalForPayment = patch.requireApprovalForPayment;
  if (typeof patch.requireApprovalForScript === "boolean") next.requireApprovalForScript = patch.requireApprovalForScript;
  next.updatedAt = Date.now();
  state.config = next;
  appendAudit(state, {
    actor: "user",
    action: "config_updated",
    status: "ok",
    detail: "Updated persistent automation ecosystem configuration.",
  });
  writeState(state);
  return next;
}

export function exportAutomationBackup() {
  const state = readState();
  return {
    format: "aether-automation-backup",
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    secretsIncluded: false,
    config: state.config,
    schedules: state.schedules,
  };
}

export function restoreAutomationBackup(payload: {
  config?: Partial<AutomationEcosystemConfig>;
  schedules?: AutomationScheduleRecord[];
}): { ok: boolean; config: AutomationEcosystemConfig; schedulesCount: number } {
  const cfg = payload.config ? updateAutomationConfig(payload.config) : getAutomationConfig();
  const state = readState();
  if (Array.isArray(payload.schedules)) {
    const cleanSchedules: AutomationScheduleRecord[] = [];
    for (const s of payload.schedules.slice(0, 25)) {
      if (!s || typeof s.name !== "string" || typeof s.prompt !== "string") continue;
      cleanSchedules.push({
        id: typeof s.id === "string" && s.id.trim() ? s.id.trim().slice(0, 48) : `sch-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
        name: s.name.trim().slice(0, 80),
        prompt: s.prompt.trim().slice(0, 500),
        route: classifyAutomationRoute(s.prompt, s.route).route,
        intervalMinutes: Math.max(5, Math.min(10080, Math.round(Number(s.intervalMinutes || 60)))),
        enabled: Boolean(s.enabled),
        nextRunAt: Date.now() + Math.max(5, Number(s.intervalMinutes || 60)) * 60_000,
        createdAt: Number(s.createdAt) || Date.now(),
      });
    }
    state.schedules = cleanSchedules;
    appendAudit(state, {
      actor: "user",
      action: "backup_restored",
      status: "ok",
      detail: `Restored ${cleanSchedules.length} schedule(s) and non-secret configuration.`,
    });
    writeState(state);
  }
  return { ok: true, config: cfg, schedulesCount: state.schedules.length };
}

export function listAutomationSchedules(): AutomationScheduleRecord[] {
  return readState().schedules;
}

export function createAutomationSchedule(input: {
  name: string;
  prompt: string;
  route?: AutomationRouteKind;
  intervalMinutes: number;
  enabled?: boolean;
}): AutomationScheduleRecord {
  const state = readState();
  const interval = Math.max(5, Math.min(10080, Math.round(Number(input.intervalMinutes || 60))));
  const now = Date.now();
  const route = classifyAutomationRoute(input.prompt, input.route).route;
  const rec: AutomationScheduleRecord = {
    id: `sch-${now.toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
    name: String(input.name || "Scheduled Task").trim().slice(0, 80),
    prompt: String(input.prompt || "").trim().slice(0, 500),
    route,
    intervalMinutes: interval,
    enabled: input.enabled !== false,
    nextRunAt: now + interval * 60_000,
    createdAt: now,
  };
  state.schedules.push(rec);
  appendAudit(state, {
    actor: "user",
    action: "schedule_created",
    route,
    status: "ok",
    detail: `Created schedule "${rec.name}" (every ${interval} min).`,
  });
  writeState(state);
  return rec;
}

export function deleteAutomationSchedule(scheduleId: string): boolean {
  const state = readState();
  const prev = state.schedules.length;
  state.schedules = state.schedules.filter((s) => s.id !== scheduleId.trim());
  if (state.schedules.length === prev) return false;
  writeState(state);
  return true;
}

export function runDueSchedules(): number {
  const state = readState();
  const now = Date.now();
  let triggered = 0;
  for (const s of state.schedules) {
    if (s.enabled && s.nextRunAt <= now) {
      s.lastRunAt = now;
      s.nextRunAt = now + s.intervalMinutes * 60_000;
      s.lastStatus = "triggered";
      triggered += 1;
      writeState(state);
      createAutomationTask({
        prompt: s.prompt,
        route: s.route,
        title: `[Scheduled] ${s.name}`,
        agent: "aether",
        priority: "low",
      });
    }
  }
  return triggered;
}

export function startAutomationScheduler(): void {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    try {
      runDueSchedules();
    } catch {
      // non-fatal background tick
    }
  }, 60_000);
  schedulerTimer.unref?.();
}

function redactSensitive(text: string): string {
  return String(text || "")
    .replace(/\b(password|passwd|pwd|otp|pin|cvv|secret|token)\s*[:=]\s*\S+/gi, "$1=[REDACTED]")
    .replace(/\b\d{6}\b(?=\s*(?:is|otp|code|verification))/gi, "[REDACTED_OTP]");
}

export function detectRiskLevel(prompt: string, route: AutomationRouteKind): AutomationRiskLevel {
  const lower = String(prompt || "").toLowerCase();
  if (/\b(pay|payment|upi|transfer money|buy now|purchase|checkout|send money|paisa bhejo|khareed)\b/i.test(lower)) return "payment";
  if (/\b(delete|remove file|erase|wipe|permanent|hatao|mita do|hatva|delete karo)\b/i.test(lower) || /(डिलीट|हटवा|मिटा दो)/.test(prompt)) return "delete";
  if (/\b(send message|send sms|send email|send dm|message bhejo|mail bhejo|message pathav|reply to)\b/i.test(lower) || /(संदेश भेज|मॅसेज पाठव)/.test(prompt)) return "send_message";
  if (/\b(change dp|profile photo|update profile|change password|password badlo|account change|delete account)\b/i.test(lower)) return "profile_update";
  if (route === "desktop_os" && /\b(script|run ahk|autohotkey|execute script)\b/i.test(lower)) return "script_execute";
  return "low";
}

function shouldRequireApproval(risk: AutomationRiskLevel, cfg: AutomationEcosystemConfig): boolean {
  if (risk === "payment") return cfg.requireApprovalForPayment;
  if (risk === "delete") return cfg.requireApprovalForDelete;
  if (risk === "send_message" || risk === "profile_update") return cfg.requireApprovalForSend;
  if (risk === "script_execute") return cfg.requireApprovalForScript;
  return false;
}

export function classifyAutomationRoute(
  prompt: string,
  explicitRoute?: AutomationRouteKind
): { route: AutomationRouteKind; title: string; reason: string } {
  if (explicitRoute) {
    return { route: explicitRoute, title: `Automation (${explicitRoute})`, reason: "Explicit route selected." };
  }
  const lower = String(prompt || "").toLowerCase();

  if (/\b(focus mode|night mode|sleep scene|desk light|room light|room fan|smart home|mqtt|turn on|turn off|switch on|switch off)\b/i.test(lower) && !/\b(flashlight|torch|wifi|bluetooth|android|phone|mobile)\b/i.test(lower)) {
    return { route: "smart_home_mqtt", title: "Local Smart-Home (MQTT)", reason: "Matched local smart-home/MQTT keywords." };
  }
  if (/\b(local workflow|run workflow|dag workflow)\b/i.test(lower)) {
    return { route: "local_workflow", title: "Local DAG Workflow", reason: "Matched local workflow keywords." };
  }
  if (/\b(node-?red|local flow|echo flow)\b/i.test(lower)) {
    return { route: "node_red_local", title: "Embedded Node-RED Flow", reason: "Matched local Node-RED flow keywords." };
  }
  if (/\b(n8n|webhook|home assistant|workflow trigger)\b/i.test(lower)) {
    return { route: "workflow_n8n", title: "Workflow Execution (Local / Optional Webhook)", reason: "Matched workflow keywords." };
  }
  if (
    /\b(organize|downloads folder|create folder|folder banao|managed folder|list files|delete folder|delete file|open downloads|downloads kholo)\b/i.test(lower) ||
    /(फोल्डर बना|फाइल डिलीट)/.test(prompt)
  ) {
    return { route: "file_automation", title: "Secure File Automation", reason: "Matched file/folder management keywords." };
  }
  if (
    /\b(flashlight|torch|alarm|timer|calendar event|notification|notifications|accessibility|swipe|scroll on phone|android|phone ki|phone par|mobile par|bluetooth on|wifi on|phone battery)\b/i.test(lower) ||
    /(फ्लैशलाइट|अलार्म|टाइमर|नोटिफिकेशन|ब्लूटूथ)/.test(prompt)
  ) {
    return { route: "android_companion", title: "Android Companion Action", reason: "Matched Android device/hardware keywords." };
  }
  if (
    /\b(mouse|click at|keyboard|shortcut|active window|switch window|lock screen|sleep pc|desktop screenshot|brightness|monitor|clipboard|file manager|allowlisted script|autohotkey|vs code|vscode|volume|laptop battery|pc battery|laptop health)\b/i.test(
      lower
    )
  ) {
    return { route: "desktop_os", title: "Laptop / PC OS Automation", reason: "Matched desktop GUI/OS keywords." };
  }
  if (
    /\b(chrome|browser|website|webpage|google|youtube|github|gmail|search|compare|collect|extract|fill form|form fill|login page|download from|screenshot|navigate|courses?|tutorials?|repository|repo|pehla result|first result|https?:\/\/)\b/i.test(
      lower
    ) ||
    /\b[a-z0-9-]+\.(com|org|net|io|in|dev|ai|edu|gov|app)\b/i.test(lower) ||
    /(क्रोम|यूट्यूब|गूगल|वेबसाइट|सर्च|लॉगिन)/.test(prompt)
  ) {
    return { route: "playwright_browser", title: "Chrome / Browser Automation", reason: "Matched web/browser keywords." };
  }
  return { route: "device_bridge", title: "Connected Device Action", reason: "Defaulted to unified Device Bridge queue." };
}

function parseDesktopPayloadFromPrompt(prompt: string, title: string): Record<string, unknown> {
  const lower = prompt.toLowerCase();
  if (/\b(lock screen|lock pc|lock laptop)\b/.test(lower)) return { desktopAction: "system_lock", workflowLabel: title };
  if (/\b(sleep pc|suspend)\b/.test(lower)) return { desktopAction: "system_sleep", workflowLabel: title };
  if (/\b(screenshot|capture screen)\b/.test(lower)) return { desktopAction: "screen_capture", workflowLabel: title };
  if (/\b(monitor|display)\b/.test(lower)) return { desktopAction: "monitors", workflowLabel: title };
  if (/\b(active window|current window)\b/.test(lower)) return { desktopAction: "active_window", workflowLabel: title };
  if (/\b(read clipboard|get clipboard)\b/.test(lower)) return { desktopAction: "clipboard_read", workflowLabel: title };
  if (/\b(battery|health|ram|cpu|uptime)\b/.test(lower)) return { desktopAction: "device_health", workflowLabel: title };
  if (/\b(file manager|open downloads)\b/.test(lower)) return { desktopAction: "file_manager_open", value: "downloads", workflowLabel: title };
  if (/\b(maximize|minimize)\b/.test(lower)) {
    return { desktopAction: "window_manage", value: lower.includes("minimize") ? "minimize" : "maximize", workflowLabel: title };
  }
  if (/\b(brightness)\b/.test(lower)) {
    const pct = lower.match(/\b(\d{1,3})\b/);
    return { desktopAction: "system_brightness", value: pct ? pct[1] : "70", workflowLabel: title };
  }
  if (/\b(volume)\b/.test(lower)) {
    const dir = lower.includes("mute") ? "mute" : lower.includes("down") || lower.includes("kam") ? "down" : "up";
    return { desktopAction: "system_volume", value: dir, workflowLabel: title };
  }
  if (/\b(vs code|vscode)\b/.test(lower)) return { desktopAction: "app_open", appName: "vscode", workflowLabel: title };
  return { desktopAction: "capabilities", instruction: prompt, workflowLabel: title };
}

function parseAndroidPayloadFromPrompt(prompt: string, title: string): Record<string, unknown> {
  const lower = prompt.toLowerCase();
  if (/\b(notification)\b/.test(lower)) return { androidAction: "notification_list", instruction: prompt, workflowLabel: title };
  if (/\b(alarm)\b/.test(lower)) {
    const m = lower.match(/(\d{1,2})(?::(\d{2}))?/);
    return { androidAction: "set_alarm", value: m ? `${m[1]}:${m[2] || "00"}` : "07:00", instruction: title, workflowLabel: title };
  }
  if (/\b(timer)\b/.test(lower)) {
    const minMatch = lower.match(/(\d+)\s*(min|minute)/);
    const secMatch = lower.match(/(\d+)\s*(sec|second)/);
    const secs = minMatch ? Number(minMatch[1]) * 60 : secMatch ? Number(secMatch[1]) : 60;
    return { androidAction: "set_timer", value: String(secs), instruction: title, workflowLabel: title };
  }
  if (/\b(calendar)\b/.test(lower)) return { androidAction: "add_calendar_event", instruction: prompt, workflowLabel: title };
  if (/\b(inspect screen|read screen|hierarchy)\b/.test(lower)) return { androidAction: "inspect_screen", instruction: prompt, workflowLabel: title };
  if (/\b(settings|wifi|bluetooth|battery)\b/.test(lower)) {
    const target = lower.includes("wifi") ? "wifi" : lower.includes("bluetooth") ? "bluetooth" : lower.includes("battery") ? "battery" : "general";
    return { androidAction: "settings_open", value: target, workflowLabel: title };
  }
  return { androidAction: "device_health", instruction: prompt, workflowLabel: title };
}

function buildTaskPlan(route: AutomationRouteKind, prompt: string, targetUrl?: string, customSteps?: BrowserAutomationStep[]): TaskPlanStep[] {
  if (route === "playwright_browser") {
    const steps = customSteps?.length ? customSteps : buildBrowserPlanFromPrompt(prompt, targetUrl);
    return steps.map((s, idx) => ({
      order: idx + 1,
      label: s.label || s.action,
      engine: "playwright_browser",
      fallback: "Retry step with backoff; recover browser context on crash.",
    }));
  }
  if (route === "desktop_os") {
    return [
      { order: 1, label: "Verify paired Laptop Agent is reachable", engine: "device_bridge" },
      { order: 2, label: "Dispatch allowlisted OS action", engine: "desktop_os", fallback: "Report unsupported OS tool honestly if absent." },
    ];
  }
  if (route === "android_companion") {
    return [
      { order: 1, label: "Verify paired Android Companion", engine: "device_bridge" },
      { order: 2, label: "Run Android action with Execute → Verify → Retry", engine: "android_companion" },
    ];
  }
  if (route === "workflow_n8n") {
    return [
      { order: 1, label: "Validate external webhook URL (network safety)", engine: "workflow_n8n" },
      { order: 2, label: "POST structured event payload & confirm HTTP 2xx", engine: "workflow_n8n" },
    ];
  }
  return [{ order: 1, label: prompt.slice(0, 80) || "Execute task", engine: route }];
}

export function createAutomationTask(input: {
  prompt: string;
  agent?: "aether" | "aeris";
  route?: AutomationRouteKind;
  priority?: AutomationTaskPriority;
  title?: string;
  steps?: BrowserAutomationStep[];
  targetUrl?: string;
  profileId?: string;
  targetFolderName?: string;
  targetFileName?: string;
  deviceId?: string;
  explicitDesktopPayload?: Record<string, unknown>;
  explicitAndroidPayload?: Record<string, unknown>;
  allowLoopbackForTest?: boolean;
  startImmediately?: boolean;
}): AutomationTaskRecord {
  const state = readState();
  const classification = classifyAutomationRoute(input.prompt, input.route);
  const now = Date.now();
  const dedupeKey = computeDedupeKey(input.prompt, classification.route, input.targetUrl);

  // Prevent accidental duplicate task submission within short window
  const existingDuplicate = state.tasks.find(
    (t) =>
      t.dedupeKey === dedupeKey &&
      (t.status === "queued" || t.status === "running" || t.status === "awaiting_approval") &&
      now - t.createdAt < DEDUPE_WINDOW_MS
  );
  if (existingDuplicate) {
    return existingDuplicate;
  }

  // Enrich follow-up prompts that reference previous task output or site
  let effectiveTargetUrl = input.targetUrl;
  let previousContextUrl: string | undefined;
  const lastWeb = [...state.tasks]
    .reverse()
    .find((t) => t.finalUrl || (Array.isArray(t.payload?.steps) && (t.payload.steps as Array<{ url?: string }>)[0]?.url));
  if (lastWeb) {
    previousContextUrl =
      lastWeb.finalUrl ||
      (lastWeb.payload?.targetUrl as string | undefined) ||
      ((lastWeb.payload?.steps as Array<{ url?: string }> | undefined)?.[0]?.url);
  }
  if (!effectiveTargetUrl && /\b(previous|last page|uska|same site|that page|pehla result|first result)\b/i.test(input.prompt)) {
    if (previousContextUrl) effectiveTargetUrl = previousContextUrl;
  }

  // Redact passwords/OTPs before persisting prompt or audit log
  const safePrompt = redactSensitive(String(input.prompt || "").trim()).slice(0, 1000);
  const risk = detectRiskLevel(safePrompt, classification.route);
  const needsApproval = shouldRequireApproval(risk, state.config);
  const computedSteps =
    classification.route === "playwright_browser" && !input.steps?.length
      ? buildBrowserPlanFromPrompt(safePrompt, effectiveTargetUrl, previousContextUrl)
      : input.steps;
  const plan = buildTaskPlan(classification.route, safePrompt, effectiveTargetUrl, computedSteps);
  const priority: AutomationTaskPriority =
    input.priority === "high" || input.priority === "low" ? input.priority : "normal";

  const task: AutomationTaskRecord = {
    id: `task-${now.toString(36)}-${crypto.randomBytes(3).toString("hex")}`,
    dedupeKey,
    priority,
    agent: input.agent === "aeris" ? "aeris" : "aether",
    prompt: safePrompt,
    route: classification.route,
    title: String(input.title || classification.title).trim().slice(0, 100),
    plan,
    status: needsApproval ? "awaiting_approval" : "queued",
    risk,
    progressPct: 0,
    currentStep: needsApproval ? `Awaiting approval (${risk})` : `Planned ${plan.length} step(s) — queued`,
    totalSteps: plan.length,
    completedSteps: 0,
    attempts: 0,
    maxRetries: state.config.defaultRetries,
    createdAt: now,
    updatedAt: now,
    profileId: input.profileId || state.config.defaultProfileId || undefined,
    payload: {
      steps: input.steps,
      targetUrl: effectiveTargetUrl,
      targetFolderName: input.targetFolderName,
      targetFileName: input.targetFileName,
      deviceId: input.deviceId,
      explicitDesktopPayload: input.explicitDesktopPayload,
      explicitAndroidPayload: input.explicitAndroidPayload,
      allowLoopbackForTest: input.allowLoopbackForTest,
    },
  };

  state.tasks.push(task);
  appendAudit(state, {
    taskId: task.id,
    actor: task.agent,
    action: "task_created",
    route: task.route,
    status: needsApproval ? "pending" : "ok",
    detail: `${task.title} [${priority}] (${classification.reason})${needsApproval ? ` — approval required (${risk})` : ""}`,
  });
  writeState(state);

  if (!needsApproval && input.startImmediately !== false) {
    scheduleWorkerDrain();
  }
  return task;
}

export function listAutomationTasks(limit = 40): AutomationTaskRecord[] {
  const safeLimit = Math.max(1, Math.min(120, limit));
  return readState().tasks.slice(-safeLimit).reverse();
}

export function getAutomationTask(taskId: string): AutomationTaskRecord | null {
  return readState().tasks.find((t) => t.id === taskId.trim()) || null;
}

export function listAutomationAudit(limit = 60): AutomationAuditEntry[] {
  const safeLimit = Math.max(1, Math.min(200, limit));
  return readState().audit.slice(-safeLimit).reverse();
}

export function approveAutomationTask(taskId: string): AutomationTaskRecord | null {
  const state = readState();
  const task = state.tasks.find((t) => t.id === taskId.trim());
  if (!task || task.status !== "awaiting_approval") return null;
  task.status = "queued";
  task.currentStep = "Approved by user — queued for execution";
  task.updatedAt = Date.now();
  appendAudit(state, {
    taskId: task.id,
    actor: "user",
    action: "task_approved",
    route: task.route,
    status: "ok",
    detail: `User approved "${task.title}" (${task.risk}).`,
  });
  writeState(state);
  scheduleWorkerDrain();
  return task;
}

export function cancelAutomationTask(taskId: string): AutomationTaskRecord | null {
  const state = readState();
  const task = state.tasks.find((t) => t.id === taskId.trim());
  if (!task || task.status === "completed" || task.status === "failed" || task.status === "cancelled") {
    return null;
  }
  const ctrl = activeControllers.get(task.id);
  if (ctrl) ctrl.abort();
  if (task.bridgeCommandId) {
    try {
      cancelBridgeCommand(task.bridgeCommandId);
    } catch {
      // Non-fatal
    }
  }
  task.status = "cancelled";
  task.currentStep = "Cancelled by user";
  task.updatedAt = Date.now();
  appendAudit(state, {
    taskId: task.id,
    actor: "user",
    action: "task_cancelled",
    route: task.route,
    status: "ok",
    detail: `Cancelled task "${task.title}".`,
  });
  writeState(state);
  return task;
}

export function pauseAutomationTask(taskId: string): AutomationTaskRecord | null {
  const state = readState();
  const task = state.tasks.find((t) => t.id === taskId.trim());
  if (!task || (task.status !== "queued" && task.status !== "running")) return null;
  const ctrl = activeControllers.get(task.id);
  if (ctrl) ctrl.abort();
  task.status = "paused_for_user";
  task.currentStep = "Paused by user — say or click Continue to resume";
  task.updatedAt = Date.now();
  writeState(state);
  return task;
}

export function resumeAutomationTask(taskId: string): AutomationTaskRecord | null {
  const state = readState();
  const task = state.tasks.find((t) => t.id === taskId.trim());
  if (!task || task.status !== "paused_for_user") return null;
  task.status = "queued";
  task.challenge = undefined;
  task.error = undefined;
  task.currentStep = "Resumed by user — queued";
  task.updatedAt = Date.now();
  writeState(state);
  scheduleWorkerDrain();
  return task;
}

export function retryAutomationTask(taskId: string): AutomationTaskRecord | null {
  const state = readState();
  const task = state.tasks.find((t) => t.id === taskId.trim());
  if (
    !task ||
    (task.status !== "failed" &&
      task.status !== "interrupted_restart" &&
      task.status !== "cancelled" &&
      task.status !== "paused_for_user")
  ) {
    return null;
  }
  task.status = "queued";
  task.error = undefined;
  task.challenge = undefined;
  task.progressPct = 0;
  task.completedSteps = 0;
  task.currentStep = "Re-queued for retry";
  task.updatedAt = Date.now();
  appendAudit(state, {
    taskId: task.id,
    actor: "user",
    action: "task_retried",
    route: task.route,
    status: "ok",
    detail: `Retried task "${task.title}".`,
  });
  writeState(state);
  scheduleWorkerDrain();
  return task;
}

function updateTaskOnDisk(taskId: string, updater: (t: AutomationTaskRecord) => void): void {
  const state = readState();
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return;
  updater(task);
  task.updatedAt = Date.now();
  writeState(state);
}

async function executeTaskByRoute(task: AutomationTaskRecord, signal: AbortSignal): Promise<void> {
  const cfg = getAutomationConfig();

  if (task.route === "playwright_browser") {
    const lastWebUrl = readState()
      .tasks.filter((t) => t.id !== task.id && t.finalUrl)
      .slice(-1)[0]?.finalUrl;
    const rawSteps =
      Array.isArray(task.payload.steps) && task.payload.steps.length > 0
        ? (task.payload.steps as BrowserAutomationStep[])
        : buildBrowserPlanFromPrompt(
            task.prompt,
            task.payload.targetUrl as string | undefined,
            lastWebUrl
          );

    // If a real paired online Laptop Agent has Chrome/Playwright ready and the user didn't force loopback test mode,
    // dispatch the real Chrome task to their physical Laptop Agent with live progress callbacks!
    const allDevices = listBridgeDevices();
    const onlineChromeLaptop =
      !task.payload.allowLoopbackForTest &&
      allDevices.find(
        (d) =>
          d.type === "laptop" &&
          d.online &&
          (d.capabilities.includes("chrome:real") || d.capabilities.includes("playwright:chromium"))
      );

    if (onlineChromeLaptop) {
      const enqueued = enqueueBridgeCommand({
        deviceId: onlineChromeLaptop.id,
        actionType: "browser_task",
        label: task.title,
        payload: {
          instruction: task.prompt,
          targetUrl: (task.payload.targetUrl as string | undefined) || rawSteps[0]?.url,
          steps: rawSteps,
          workflowLabel: task.title,
        },
        safetyRisk: "none",
      });
      if (enqueued.ok) {
        updateTaskOnDisk(task.id, (t) => {
          t.bridgeCommandId = enqueued.command.id;
          t.targetDeviceId = onlineChromeLaptop.id;
          t.targetDeviceName = onlineChromeLaptop.name;
          t.executionSurface = "laptop_chrome";
          t.status = "running";
          t.progressPct = 5;
          t.currentStep = `Connecting to Laptop (${onlineChromeLaptop.name})...`;
          t.liveStages = [
            { stage: "connecting_laptop", pct: 5, note: `Connecting to ${onlineChromeLaptop.name}`, at: Date.now() },
          ];
        });
        return;
      }
    }

    // Honest Server Headless Playwright fallback (never pretend this opened Chrome on the user's physical laptop!)
    updateTaskOnDisk(task.id, (t) => {
      t.executionSurface = "server_headless_preview";
      t.progressPct = 10;
      t.currentStep = "Running on Server Headless Chromium (no physical laptop paired)...";
      t.liveStages = [
        { stage: "chrome_launching", pct: 10, note: "Launching server headless Chromium", at: Date.now() },
      ];
    });

    const res: BrowserWorkflowResult = await runBrowserWorkflow({
      steps: rawSteps,
      profileId: task.profileId,
      headless: cfg.browserHeadless,
      timeoutMs: cfg.defaultTimeoutMs,
      retries: cfg.defaultRetries,
      allowLoopbackForTest: Boolean(task.payload.allowLoopbackForTest),
      signal,
      onStepUpdate: ({ completedCount, totalCount, currentStep }) => {
        const pct = totalCount > 0 ? Math.min(95, Math.round((completedCount / totalCount) * 90) + 5) : 10;
        const stage = /goto|open|tab/i.test(currentStep)
          ? "opening_website"
          : /extract|read/i.test(currentStep)
          ? "inspecting_page"
          : /verify|screenshot/i.test(currentStep)
          ? "verifying_result"
          : "executing_actions";
        updateTaskOnDisk(task.id, (t) => {
          t.completedSteps = completedCount;
          t.totalSteps = totalCount;
          t.currentStep = currentStep;
          t.progressPct = pct;
          t.liveStages = [...(t.liveStages || []).slice(-14), { stage, pct, note: currentStep, at: Date.now() }];
        });
      },
    });

    updateTaskOnDisk(task.id, (t) => {
      t.completedSteps = res.stepsCompleted;
      t.totalSteps = res.stepsTotal;
      t.finalUrl = res.finalUrl;
      t.pageTitle = res.pageTitle;
      t.pageExcerpt = res.pageExcerpt;
      t.comparisonReport = res.comparisonReport;
      t.structuredPages = res.structuredPages;
      t.challenge = res.challenge;
      t.stepResults = res.stepResults;
      t.artifacts = res.artifacts.map((a) => ({
        id: a.id,
        kind: a.kind,
        fileName: a.fileName,
        downloadUrl: a.downloadUrl,
        sha256: a.sha256,
      }));
      if (res.pausedForUser) {
        t.status = "paused_for_user";
        t.progressPct = res.stepsTotal > 0 ? Math.round((res.stepsCompleted / res.stepsTotal) * 100) : 0;
        t.currentStep = res.challenge?.detail || "Paused for manual user interaction (CAPTCHA/MFA)";
        t.error = res.error;
      } else if (res.ok) {
        t.status = "completed";
        t.progressPct = 100;
        t.completedAt = Date.now();
        t.currentStep = `Verified ${res.stepsCompleted}/${res.stepsTotal} browser steps`;
        t.resultSummary = `Playwright completed ${res.stepsCompleted}/${res.stepsTotal} step(s) on "${res.pageTitle || res.finalUrl}" (${res.tabCount} tab(s), ${res.totalDurationMs}ms)${res.comparisonReport ? " with comparison report" : ""}.`;
      } else {
        t.status = signal.aborted ? "cancelled" : "failed";
        t.progressPct = res.stepsTotal > 0 ? Math.round((res.stepsCompleted / res.stepsTotal) * 100) : 0;
        t.error = res.error;
        t.currentStep = res.error || "Browser task failed";
      }
    });
    return;
  }

  if (task.route === "node_red_local") {
    const flowPath = String(task.payload.flowPath || "/aether-echo");
    const res = await triggerLocalNodeRedFlow(flowPath, {
      source: "aether-automation-orchestrator",
      agent: task.agent,
      taskId: task.id,
      prompt: task.prompt,
      timestamp: new Date().toISOString(),
    });
    if (!res.ok) throw new Error(res.error || `Local Node-RED returned HTTP ${res.status}`);
    updateTaskOnDisk(task.id, (t) => {
      t.status = "completed";
      t.completedSteps = t.totalSteps;
      t.progressPct = 100;
      t.completedAt = Date.now();
      t.currentStep = `Embedded Node-RED flow executed (HTTP ${res.status})`;
      t.resultSummary = `Local Node-RED (${flowPath}) completed offline with HTTP ${res.status}.`;
    });
    return;
  }

  if (task.route === "smart_home_mqtt") {
    const lower = task.prompt.toLowerCase();
    if (/\b(focus mode|focus scene)\b/.test(lower)) {
      const sRes = await runSmartHomeScene("scene_focus");
      if (!sRes.ok) throw new Error(sRes.error || "Scene execution failed.");
      updateTaskOnDisk(task.id, (t) => {
        t.status = "completed";
        t.completedSteps = t.totalSteps;
        t.progressPct = 100;
        t.completedAt = Date.now();
        t.currentStep = `Activated Focus Mode (${sRes.updated} devices)`;
        t.resultSummary = `Executed local MQTT scene "Focus Mode" (${sRes.updated} entities updated offline).`;
      });
      return;
    }
    if (/\b(night mode|sleep scene)\b/.test(lower)) {
      const sRes = await runSmartHomeScene("scene_night");
      if (!sRes.ok) throw new Error(sRes.error || "Scene execution failed.");
      updateTaskOnDisk(task.id, (t) => {
        t.status = "completed";
        t.completedSteps = t.totalSteps;
        t.progressPct = 100;
        t.completedAt = Date.now();
        t.currentStep = `Activated Night Mode (${sRes.updated} devices)`;
        t.resultSummary = `Executed local MQTT scene "Night / Sleep" (${sRes.updated} entities updated offline).`;
      });
      return;
    }
    const entities = listSmartHomeEntities();
    const targetEntity = entities.find(
      (e) =>
        lower.includes(e.name.toLowerCase()) ||
        lower.includes(e.id.toLowerCase()) ||
        (lower.includes("light") && e.type === "light") ||
        (lower.includes("fan") && e.type === "fan")
    );
    if (targetEntity) {
      const desired = /\b(off|band|stop)\b/.test(lower) ? "OFF" : /\b(on|chalu|start)\b/.test(lower) ? "ON" : undefined;
      const res = await setSmartHomeEntityState(targetEntity.id, desired);
      if (!res.ok) throw new Error(res.error || "Failed to update entity state.");
      updateTaskOnDisk(task.id, (t) => {
        t.status = "completed";
        t.completedSteps = t.totalSteps;
        t.progressPct = 100;
        t.completedAt = Date.now();
        t.currentStep = `${targetEntity.name} → ${res.entity?.state} (local MQTT)`;
        t.resultSummary = `Published ${res.entity?.state} to ${targetEntity.topic} via embedded Aedes broker.`;
      });
      return;
    }
    const pub = await publishLocalMqtt("aether/commands", { prompt: task.prompt, agent: task.agent });
    if (!pub.ok) throw new Error(pub.error || "Local MQTT publish failed.");
    updateTaskOnDisk(task.id, (t) => {
      t.status = "completed";
      t.completedSteps = t.totalSteps;
      t.progressPct = 100;
      t.completedAt = Date.now();
      t.currentStep = "Published command to local MQTT broker";
      t.resultSummary = "Published event to local Aedes MQTT topic aether/commands (offline).";
    });
    return;
  }

  if (task.route === "local_workflow") {
    const wfs = listLocalWorkflows();
    const targetWf =
      wfs.find((w) => w.id === String(task.payload.workflowId || "")) ||
      wfs.find((w) => task.prompt.toLowerCase().includes(w.name.toLowerCase())) ||
      wfs[0];
    if (!targetWf) throw new Error("No local workflow found. Create one in Automation Center -> Local Flows.");
    const run = await runLocalWorkflow(targetWf.id, {
      trigger: "orchestrator",
      initialPayload: { prompt: task.prompt, agent: task.agent },
    });
    if (run.status === "failed") throw new Error(run.error || "Local workflow failed.");
    updateTaskOnDisk(task.id, (t) => {
      t.status = "completed";
      t.completedSteps = t.totalSteps;
      t.progressPct = 100;
      t.completedAt = Date.now();
      t.currentStep = `Completed "${targetWf.name}" (${run.durationMs}ms)`;
      t.resultSummary = `Local workflow "${targetWf.name}" completed offline (${run.nodeRuns.length} step(s), ${run.durationMs}ms).`;
    });
    return;
  }

  if (task.route === "workflow_n8n") {
    const rawUrl =
      (task.payload.targetUrl as string | undefined) ||
      (/\bhome assistant\b/i.test(task.prompt) ? cfg.homeAssistantUrl : "") ||
      (/\bnode-?red\b/i.test(task.prompt) ? cfg.nodeRedUrl : "") ||
      cfg.n8nWebhookUrl;

    // Self-contained offline fallback: execute embedded local Node-RED flow when no external URL is set
    if (!rawUrl) {
      const localRes = await triggerLocalNodeRedFlow("/aether-echo", {
        source: "aether-automation-orchestrator",
        agent: task.agent,
        taskId: task.id,
        prompt: task.prompt,
        timestamp: new Date().toISOString(),
      });
      if (!localRes.ok) {
        throw new Error(localRes.error || "Local Node-RED fallback failed and no external webhook URL is configured.");
      }
      updateTaskOnDisk(task.id, (t) => {
        t.status = "completed";
        t.completedSteps = t.totalSteps;
        t.progressPct = 100;
        t.completedAt = Date.now();
        t.currentStep = `Executed embedded local Node-RED (HTTP ${localRes.status})`;
        t.resultSummary = `Ran offline inside embedded Node-RED runtime (/engine/node-red/api/aether-echo, HTTP ${localRes.status}).`;
      });
      return;
    }
    const urlCheck = validateBrowserTargetUrl(rawUrl, {
      allowLoopbackForTest: Boolean(task.payload.allowLoopbackForTest),
    });
    if (!urlCheck.ok) throw new Error(urlCheck.error);

    const resp = await fetch(urlCheck.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: "aether-automation-orchestrator",
        agent: task.agent,
        taskId: task.id,
        prompt: task.prompt,
        timestamp: new Date().toISOString(),
      }),
      signal,
    });
    if (!resp.ok) throw new Error(`Webhook returned HTTP ${resp.status}`);
    updateTaskOnDisk(task.id, (t) => {
      t.status = "completed";
      t.completedSteps = 1;
      t.progressPct = 100;
      t.completedAt = Date.now();
      t.currentStep = `Webhook delivered (HTTP ${resp.status})`;
      t.resultSummary = `Triggered workflow endpoint successfully (HTTP ${resp.status}).`;
    });
    return;
  }

  if (task.route === "file_automation") {
    const lower = task.prompt.toLowerCase();
    const folderName = (task.payload.targetFolderName as string | undefined) || "Organized_Files";
    if (task.risk === "delete") {
      const del = deleteManagedItem({
        folderName,
        fileName: task.payload.targetFileName as string | undefined,
      });
      updateTaskOnDisk(task.id, (t) => {
        t.status = "completed";
        t.completedSteps = 1;
        t.progressPct = 100;
        t.completedAt = Date.now();
        t.currentStep = `Deleted ${del.deleted}`;
        t.resultSummary = `Safely removed managed item: ${del.deleted}.`;
      });
      return;
    }
    if (/\blist\b/i.test(lower)) {
      const folders = listManagedFolders();
      updateTaskOnDisk(task.id, (t) => {
        t.status = "completed";
        t.completedSteps = 1;
        t.progressPct = 100;
        t.completedAt = Date.now();
        t.currentStep = `Listed ${folders.length} folder(s)`;
        t.resultSummary = `Found ${folders.length} managed workspace folder(s).`;
      });
      return;
    }
    const created = createManagedFolder(folderName);
    updateTaskOnDisk(task.id, (t) => {
      t.status = "completed";
      t.completedSteps = 1;
      t.progressPct = 100;
      t.completedAt = Date.now();
      t.currentStep = `Created folder "${created.folder}"`;
      t.resultSummary = `Managed folder "${created.folder}" is ready.`;
    });
    return;
  }

  const devices = listBridgeDevices();
  const desiredType = task.route === "android_companion" ? "android" : "laptop";
  const targetDevice =
    (task.payload.deviceId ? devices.find((d) => d.id === String(task.payload.deviceId)) : undefined) ||
    devices.find((d) => d.type === desiredType && d.online) ||
    devices.find((d) => d.type === desiredType);

  if (!targetDevice) {
    throw new Error(
      `No paired ${desiredType} device found. Open Automation Center -> Devices to pair your ${desiredType === "android" ? "Android APK" : "Laptop Agent"}.`
    );
  }

  const actionType: BridgeActionType =
    task.route === "desktop_os"
      ? "desktop_gui"
      : task.route === "android_companion"
      ? "android_automation"
      : "browser_task";

  const payload: Record<string, unknown> =
    actionType === "desktop_gui"
      ? ((task.payload.explicitDesktopPayload as Record<string, unknown>) ||
          parseDesktopPayloadFromPrompt(task.prompt, task.title))
      : actionType === "android_automation"
      ? ((task.payload.explicitAndroidPayload as Record<string, unknown>) ||
          parseAndroidPayloadFromPrompt(task.prompt, task.title))
      : { instruction: task.prompt, targetUrl: task.payload.targetUrl, workflowLabel: task.title };

  const enqueued = enqueueBridgeCommand({
    deviceId: targetDevice.id,
    actionType,
    label: task.title,
    payload,
    safetyRisk: "none",
  });
  if (!enqueued.ok) throw new Error(enqueued.error);

  updateTaskOnDisk(task.id, (t) => {
    t.bridgeCommandId = enqueued.command.id;
    t.targetDeviceId = targetDevice.id;
    t.targetDeviceName = targetDevice.name;
    t.executionSurface =
      actionType === "android_automation"
        ? "android_device"
        : actionType === "desktop_gui"
        ? "laptop_desktop"
        : "laptop_chrome";
    t.status = "running";
    t.progressPct = targetDevice.online ? 10 : 5;
    t.currentStep = targetDevice.online
      ? `Connecting to ${targetDevice.name}...`
      : `Queued for ${targetDevice.name} (offline — will execute upon reconnect)`;
    t.liveStages = [
      {
        stage: "connecting_laptop",
        pct: 5,
        note: targetDevice.online
          ? `Dispatched ${actionType} to ${targetDevice.name}`
          : `Device offline — queued until ${targetDevice.name} reconnects`,
        at: Date.now(),
      },
    ];
  });
}

// Sync REAL device progress & completion events back into linked Orchestrator tasks
let bridgeListenersAttached = false;
function ensureBridgeListenersAttached(): void {
  if (bridgeListenersAttached) return;
  bridgeListenersAttached = true;
  registerBridgeLifecycleListeners({
    onProgress: (cmd: BridgeCommandRecord, event: BridgeProgressEvent) => {
      const state = readState();
      const task = state.tasks.find((t) => t.bridgeCommandId === cmd.id);
      if (!task || task.status === "cancelled" || task.status === "completed") return;
      task.status = "running";
      task.progressPct = event.pct;
      task.currentStep = event.note || event.stage;
      task.liveStages = [...(task.liveStages || []).slice(-14), event];
      task.updatedAt = Date.now();
      writeState(state);
    },
    onComplete: (cmd: BridgeCommandRecord) => {
      const state = readState();
      const task = state.tasks.find((t) => t.bridgeCommandId === cmd.id);
      if (!task || task.status === "cancelled") return;
      const now = Date.now();
      if (cmd.requiresUserAction) {
        task.status = "paused_for_user";
        task.currentStep = cmd.resultNote || "Paused for user interaction (CAPTCHA/MFA)";
        task.error = cmd.resultNote;
      } else if (cmd.status === "completed") {
        task.status = "completed";
        task.progressPct = 100;
        task.completedSteps = task.totalSteps;
        task.completedAt = now;
        task.currentStep = cmd.resultNote || "Task verified on device";
        task.resultSummary = redactSensitive(
          `${cmd.deviceName}: ${cmd.resultNote || "Completed."}${cmd.screenSummary ? ` | ${cmd.screenSummary.slice(0, 360)}` : ""}`
        );
        if (cmd.screenSummary && /^https?:\/\//i.test(cmd.screenSummary.split(" ")[0])) {
          task.finalUrl = cmd.screenSummary.split(" ")[0];
        }
      } else {
        task.status = "failed";
        task.error = cmd.resultNote || "Device command failed";
        task.currentStep = `Failed: ${task.error.slice(0, 120)}`;
      }
      task.liveStages = [
        ...(task.liveStages || []).slice(-14),
        {
          stage: cmd.requiresUserAction ? "paused_user_action" : cmd.status === "completed" ? "completed" : "failed",
          pct: cmd.status === "completed" ? 100 : task.progressPct,
          note: task.currentStep,
          at: now,
        },
      ];
      task.updatedAt = now;
      appendAudit(state, {
        taskId: task.id,
        actor: task.agent,
        action: "device_result_synced",
        route: task.route,
        status: cmd.status === "completed" ? "ok" : cmd.requiresUserAction ? "pending" : "error",
        detail: redactSensitive(task.resultSummary || task.error || task.currentStep),
      });
      writeState(state);
    },
  });
}
ensureBridgeListenersAttached();

export async function getLiveAutomationReadiness() {
  const browser = await getBrowserAutomationHealth();
  const devices = listBridgeDevices();
  const laptops = devices.filter((d) => d.type === "laptop");
  const androids = devices.filter((d) => d.type === "android");
  const laptopOnline = laptops.find((d) => d.online);
  const androidOnline = androids.find((d) => d.online);

  const laptopCaps = new Set(laptopOnline?.capabilities || []);
  const androidCaps = new Set(androidOnline?.capabilities || []);

  return {
    ok: true,
    checkedAt: Date.now(),
    laptop: {
      pairedCount: laptops.length,
      connected: Boolean(laptopOnline),
      deviceName: laptopOnline?.name || laptops[0]?.name || null,
      platform: laptopOnline?.platform || laptops[0]?.platform || null,
      chromeRealAvailable: laptopCaps.has("chrome:real"),
      playwrightAvailable: laptopCaps.has("playwright:chromium"),
      desktopControlReady: laptopCaps.has("desktop:ready") || laptopCaps.has("desktop:xdotool") || laptopCaps.has("desktop:applescript") || laptopCaps.has("desktop:powershell"),
      statusLabel: laptopOnline ? "Laptop Connected" : laptops.length > 0 ? "Laptop Disconnected (paired)" : "Laptop Not Paired",
    },
    android: {
      pairedCount: androids.length,
      connected: Boolean(androidOnline),
      deviceName: androidOnline?.name || androids[0]?.name || null,
      platform: androidOnline?.platform || androids[0]?.platform || null,
      accessibilityGranted: androidCaps.has("accessibility"),
      notificationsGranted: androidCaps.has("notifications"),
      permissionsComplete: androidCaps.has("accessibility") && androidCaps.has("notifications"),
      statusLabel: androidOnline ? "Android Connected" : androids.length > 0 ? "Android Disconnected (paired)" : "Android Not Paired",
    },
    serverBrowser: {
      playwrightInstalled: browser.playwrightInstalled,
      chromiumAvailable: browser.chromiumAvailable,
      label: browser.chromiumAvailable ? "Server Headless Chromium Ready (preview only — not your physical laptop)" : "Unavailable",
    },
  };
}

const PRIORITY_RANK: Record<AutomationTaskPriority, number> = { high: 0, normal: 1, low: 2 };

async function drainQueue(): Promise<void> {
  if (workerDraining) return;
  workerDraining = true;
  try {
    while (true) {
      const state = readState();
      const queued = state.tasks.filter((t) => t.status === "queued");
      if (queued.length === 0) break;
      queued.sort(
        (a, b) =>
          (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1) ||
          a.createdAt - b.createdAt
      );
      const next = queued[0];

      const controller = new AbortController();
      activeControllers.set(next.id, controller);
      next.status = "running";
      next.startedAt = Date.now();
      next.attempts += 1;
      next.currentStep = "Starting execution...";
      next.updatedAt = Date.now();
      writeState(state);

      try {
        await executeTaskByRoute(next, controller.signal);
        const finalState = readState();
        const finished = finalState.tasks.find((t) => t.id === next.id);
        appendAudit(finalState, {
          taskId: next.id,
          actor: next.agent,
          action: "task_finished",
          route: next.route,
          status: finished?.status === "completed" ? "ok" : finished?.status === "paused_for_user" ? "pending" : "error",
          detail: finished?.resultSummary || finished?.error || `Ended with status ${finished?.status}`,
        });
        writeState(finalState);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const failState = readState();
        const t = failState.tasks.find((item) => item.id === next.id);
        if (t && t.status !== "cancelled") {
          t.status = "failed";
          t.error = msg;
          t.currentStep = `Failed: ${msg.slice(0, 120)}`;
          t.updatedAt = Date.now();
        }
        appendAudit(failState, {
          taskId: next.id,
          actor: next.agent,
          action: "task_failed",
          route: next.route,
          status: "error",
          detail: msg,
        });
        writeState(failState);
      } finally {
        activeControllers.delete(next.id);
      }
    }
  } finally {
    workerDraining = false;
  }
}

function scheduleWorkerDrain(): void {
  setImmediate(() => {
    void drainQueue();
  });
}

export async function getAutomationEcosystemHealth() {
  const browser = await getBrowserAutomationHealth();
  const devices = listBridgeDevices();
  const bridgeCommands = listBridgeCommands(12);
  const state = readState();
  const integrations = listIntegrations();
  const mem = process.memoryUsage();

  const tasksSummary = {
    total: state.tasks.length,
    running: state.tasks.filter((t) => t.status === "running").length,
    queued: state.tasks.filter((t) => t.status === "queued").length,
    awaitingApproval: state.tasks.filter((t) => t.status === "awaiting_approval").length,
    pausedForUser: state.tasks.filter((t) => t.status === "paused_for_user").length,
    completed: state.tasks.filter((t) => t.status === "completed").length,
    failed: state.tasks.filter((t) => t.status === "failed").length,
    interrupted: state.tasks.filter((t) => t.status === "interrupted_restart").length,
  };

  const freeLocalIds = new Set(["ollama", "llama_cpp", "opensource_llm"]);
  const providerReadiness = integrations.slice(0, 16).map((p) => ({
    id: p.id,
    name: p.name,
    category: p.category,
    tier: freeLocalIds.has(p.id) ? "free_local" : "api_key_optional_or_paid",
    connected: p.connected,
    enabled: p.enabled,
    connectionStatus: p.connectionStatus || (p.connected ? "connected" : "missing_credentials"),
    statusDetail: p.statusDetail || (p.connected ? "Ready" : "Not configured"),
  }));

  const localEnginesData = await getAllLocalEngineStatuses();
  const openSourceTools = localEnginesData.engines.map((e) => ({
    name: e.name,
    purpose: e.description,
    scope: e.installKind === "embedded" ? "embedded_local" : e.installKind === "builtin_adapter" ? "builtin_local" : "optional_lazy_local",
    installed: e.installed,
    ready: e.running,
    license: e.license,
    version: e.version,
    diskUsageMB: e.diskUsageMB,
  }));

  return {
    ok: true,
    schemaVersion: state.schemaVersion,
    checkedAt: Date.now(),
    browser,
    profiles: listBrowserProfiles(),
    devices: {
      total: devices.length,
      online: devices.filter((d) => d.online).length,
      laptopsOnline: devices.filter((d) => d.type === "laptop" && d.online).length,
      androidOnline: devices.filter((d) => d.type === "android" && d.online).length,
      list: devices,
      recentBridgeCommands: bridgeCommands.length,
    },
    workflows: {
      n8nConfigured: Boolean(state.config.n8nWebhookUrl),
      homeAssistantConfigured: Boolean(state.config.homeAssistantUrl),
      nodeRedConfigured: Boolean(state.config.nodeRedUrl),
      localNodeRedRunning: localEnginesData.engines.some((e) => e.id === "node-red" && e.running),
      localMqttRunning: localEnginesData.engines.some((e) => e.id === "aedes-mqtt" && e.running),
      localWorkflowsCount: listLocalWorkflows().length,
      schedulesCount: state.schedules.length,
      templatesCount: WORKFLOW_TEMPLATES.length,
    },
    worker: {
      draining: workerDraining,
      activeTaskCount: activeControllers.size,
      memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
      heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
      platform: process.platform,
      nodeVersion: process.version,
      cpuCount: os.cpus().length,
    },
    localEngines: localEnginesData,
    tasksSummary,
    artifactsCount: listBrowserArtifacts(100).length,
    openSourceTools,
    providerReadiness,
    config: state.config,
  };
}
