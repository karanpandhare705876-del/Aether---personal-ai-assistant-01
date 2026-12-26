import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { Cron } from "croner";
import { runBrowserWorkflow, validateBrowserTargetUrl } from "./browserAutomation.ts";
import { createManagedFolder, listManagedFolders } from "./fileAutomation.ts";
import { triggerLocalNodeRedFlow } from "./nodeRedEngine.ts";
import { publishLocalMqtt, runSmartHomeScene, setSmartHomeEntityState } from "./smartHomeMqttEngine.ts";
import { enqueueBridgeCommand, listBridgeDevices } from "./deviceBridge.ts";

const require = createRequire(import.meta.url);

export type LocalNodeType =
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

export interface LocalWorkflowNode {
  id: string;
  type: LocalNodeType;
  label: string;
  config: Record<string, unknown>;
}

export interface LocalWorkflowDefinition {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  cronExpr?: string;
  nodes: LocalWorkflowNode[];
  lastRunAt?: number;
  lastStatus?: "completed" | "failed";
  createdAt: number;
  updatedAt: number;
}

export interface LocalWorkflowNodeRun {
  nodeId: string;
  type: LocalNodeType;
  label: string;
  status: "completed" | "skipped" | "failed";
  durationMs: number;
  output?: unknown;
  error?: string;
}

export interface LocalWorkflowRunRecord {
  id: string;
  workflowId: string;
  workflowName: string;
  trigger: "manual" | "cron" | "orchestrator";
  status: "completed" | "failed";
  startedAt: number;
  finishedAt: number;
  durationMs: number;
  nodeRuns: LocalWorkflowNodeRun[];
  error?: string;
}

interface PersistedWorkflowState {
  workflows: LocalWorkflowDefinition[];
  runs: LocalWorkflowRunRecord[];
}

const activeCronJobs = new Map<string, Cron>();
const MAX_RUNS = 100;

function getWorkflowFilePath(): string {
  const baseDir = path.resolve(process.env.AETHER_DATA_DIR?.trim() || ".aether-data");
  return path.join(baseDir, "local-workflows.json");
}

function defaultWorkflows(): LocalWorkflowDefinition[] {
  const now = Date.now();
  return [
    {
      id: "wf-local-nodered-mqtt",
      name: "Local Node-RED → MQTT Pipeline",
      description:
        "Runs entirely offline: triggers embedded Node-RED flow, formats output, and publishes status to the local Aedes MQTT broker.",
      enabled: true,
      nodes: [
        { id: "n1", type: "trigger_manual", label: "Manual Trigger", config: {} },
        {
          id: "n2",
          type: "node_red_flow",
          label: "Run Local Node-RED Flow",
          config: { path: "/aether-echo", payload: { task: "offline_pipeline", source: "aether" } },
        },
        {
          id: "n3",
          type: "transform",
          label: "Format Status Summary",
          config: { template: "OK: {{node_n2.message}}" },
        },
        {
          id: "n4",
          type: "mqtt_publish",
          label: "Publish to Local MQTT",
          config: { topic: "aether/workflows/last_status", payload: "{{last}}" },
        },
        { id: "n5", type: "log", label: "Record Completion", config: { message: "Pipeline finished offline." } },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "wf-local-focus-mode",
      name: "Focus Workspace Scene",
      description: "Activates the local Focus Mode smart-home scene via embedded MQTT and logs the result.",
      enabled: true,
      nodes: [
        { id: "f1", type: "trigger_manual", label: "Start Focus Mode", config: {} },
        { id: "f2", type: "smart_home_scene", label: "Run Focus Scene", config: { sceneId: "scene_focus" } },
        { id: "f3", type: "log", label: "Confirm Scene Active", config: { message: "Focus Mode enabled locally." } },
      ],
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function readState(): PersistedWorkflowState {
  const fp = getWorkflowFilePath();
  try {
    if (!fs.existsSync(fp)) {
      const init: PersistedWorkflowState = { workflows: defaultWorkflows(), runs: [] };
      writeState(init);
      return init;
    }
    const raw = JSON.parse(fs.readFileSync(fp, "utf8")) as Partial<PersistedWorkflowState>;
    return {
      workflows: Array.isArray(raw.workflows) ? raw.workflows : defaultWorkflows(),
      runs: Array.isArray(raw.runs) ? raw.runs : [],
    };
  } catch {
    return { workflows: defaultWorkflows(), runs: [] };
  }
}

function writeState(state: PersistedWorkflowState): void {
  const fp = getWorkflowFilePath();
  const dir = path.dirname(fp);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  state.runs = state.runs.slice(-MAX_RUNS);
  fs.writeFileSync(fp, JSON.stringify(state, null, 2), "utf8");
}

export function getCronerPackageInfo(): { installed: boolean; version: string; license: string } {
  try {
    const pkg = require("croner/package.json") as { version?: string; license?: string };
    return { installed: true, version: pkg.version || "unknown", license: pkg.license || "MIT" };
  } catch {
    return { installed: false, version: "not-installed", license: "MIT" };
  }
}

function lookupPath(ctx: Record<string, unknown>, expr: string): unknown {
  const parts = expr.trim().split(".");
  let cur: unknown = ctx;
  for (const part of parts) {
    if (cur && typeof cur === "object" && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return cur;
}

function interpolateTemplate(template: string, ctx: Record<string, unknown>): string {
  return String(template).replace(/\{\{\s*([^}]+)\s*\}\}/g, (_m, expr) => {
    const val = lookupPath(ctx, expr);
    if (val === undefined || val === null) return "";
    return typeof val === "object" ? JSON.stringify(val) : String(val);
  });
}

function evaluateSafeCondition(
  config: Record<string, unknown>,
  ctx: Record<string, unknown>
): boolean {
  const field = String(config.field || "last");
  const op = String(config.operator || "exists");
  const expected = config.value;
  const actual = lookupPath(ctx, field);
  switch (op) {
    case "equals":
      return String(actual ?? "") === String(expected ?? "");
    case "not_equals":
      return String(actual ?? "") !== String(expected ?? "");
    case "contains":
      return String(actual ?? "").toLowerCase().includes(String(expected ?? "").toLowerCase());
    case "gt":
      return Number(actual) > Number(expected);
    case "lt":
      return Number(actual) < Number(expected);
    case "truthy":
      return Boolean(actual);
    case "exists":
    default:
      return actual !== undefined && actual !== null && actual !== "";
  }
}

export function listLocalWorkflows(): LocalWorkflowDefinition[] {
  return readState().workflows;
}

export function listLocalWorkflowRuns(limit = 30): LocalWorkflowRunRecord[] {
  return readState().runs.slice(-Math.max(1, Math.min(MAX_RUNS, limit))).reverse();
}

export function saveLocalWorkflow(input: {
  id?: string;
  name: string;
  description?: string;
  enabled?: boolean;
  cronExpr?: string;
  nodes: LocalWorkflowNode[];
}): LocalWorkflowDefinition {
  const state = readState();
  const now = Date.now();
  const safeId =
    input.id && /^[a-zA-Z0-9_-]{3,64}$/.test(input.id.trim())
      ? input.id.trim()
      : `wf-${now.toString(36)}-${crypto.randomBytes(2).toString("hex")}`;

  const cleanNodes: LocalWorkflowNode[] = (Array.isArray(input.nodes) ? input.nodes : [])
    .slice(0, 30)
    .map((n, i) => ({
      id: typeof n.id === "string" && n.id.trim() ? n.id.trim().slice(0, 32) : `n${i + 1}`,
      type: n.type || "log",
      label: String(n.label || n.type || `Step ${i + 1}`).slice(0, 80),
      config: n.config && typeof n.config === "object" && !Array.isArray(n.config) ? n.config : {},
    }));

  const cronExpr = input.cronExpr?.trim() || undefined;
  if (cronExpr) {
    // Validate cron syntax eagerly via croner
    const probe = new Cron(cronExpr, { paused: true });
    probe.stop();
  }

  const existing = state.workflows.find((w) => w.id === safeId);
  const record: LocalWorkflowDefinition = {
    id: safeId,
    name: String(input.name || "Untitled Workflow").trim().slice(0, 80),
    description: String(input.description || "").trim().slice(0, 300),
    enabled: input.enabled !== false,
    cronExpr,
    nodes: cleanNodes,
    lastRunAt: existing?.lastRunAt,
    lastStatus: existing?.lastStatus,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  if (existing) {
    Object.assign(existing, record);
  } else {
    state.workflows.push(record);
  }
  writeState(state);
  syncWorkflowCronJobs();
  return record;
}

export function deleteLocalWorkflow(workflowId: string): boolean {
  const state = readState();
  const prev = state.workflows.length;
  state.workflows = state.workflows.filter((w) => w.id !== workflowId.trim());
  if (state.workflows.length === prev) return false;
  writeState(state);
  syncWorkflowCronJobs();
  return true;
}

export async function runLocalWorkflow(
  workflowId: string,
  options?: {
    trigger?: "manual" | "cron" | "orchestrator";
    initialPayload?: Record<string, unknown>;
    allowLoopbackForTest?: boolean;
  }
): Promise<LocalWorkflowRunRecord> {
  const state = readState();
  const wf = state.workflows.find((w) => w.id === workflowId.trim());
  if (!wf) {
    throw new Error(`Local workflow "${workflowId}" not found.`);
  }

  const startedAt = Date.now();
  const ctx: Record<string, unknown> = {
    input: options?.initialPayload ?? {},
    last: options?.initialPayload ?? {},
  };
  const nodeRuns: LocalWorkflowNodeRun[] = [];
  let haltedByCondition = false;
  let overallError: string | undefined;

  for (const node of wf.nodes) {
    const t0 = Date.now();
    if (haltedByCondition) {
      nodeRuns.push({
        nodeId: node.id,
        type: node.type,
        label: node.label,
        status: "skipped",
        durationMs: 0,
      });
      continue;
    }

    try {
      let output: unknown = null;
      switch (node.type) {
        case "trigger_manual":
        case "trigger_cron": {
          output = { triggeredAt: new Date().toISOString(), trigger: options?.trigger || "manual" };
          break;
        }
        case "transform": {
          const tpl = String(node.config.template || "{{last}}");
          output = interpolateTemplate(tpl, ctx);
          break;
        }
        case "condition": {
          const passed = evaluateSafeCondition(node.config, ctx);
          output = { passed };
          if (!passed) haltedByCondition = true;
          break;
        }
        case "delay": {
          const ms = Math.max(0, Math.min(30_000, Number(node.config.ms || 250)));
          await new Promise((resolve) => setTimeout(resolve, ms));
          output = { delayedMs: ms };
          break;
        }
        case "log": {
          const msg = interpolateTemplate(String(node.config.message || "Workflow step executed"), ctx);
          output = { message: msg, timestamp: new Date().toISOString() };
          break;
        }
        case "node_red_flow": {
          const flowPath = String(node.config.path || "/aether-echo");
          const rawPayload =
            node.config.payload && typeof node.config.payload === "object"
              ? (node.config.payload as Record<string, unknown>)
              : { last: ctx.last };
          const res = await triggerLocalNodeRedFlow(flowPath, rawPayload);
          if (!res.ok) throw new Error(res.error || `Node-RED HTTP ${res.status}`);
          output = res.data;
          break;
        }
        case "mqtt_publish": {
          const topic = interpolateTemplate(String(node.config.topic || "aether/workflows/event"), ctx);
          const payload = interpolateTemplate(String(node.config.payload ?? "{{last}}"), ctx);
          const pub = await publishLocalMqtt(topic, payload);
          if (!pub.ok) throw new Error(pub.error || "MQTT publish failed");
          output = pub;
          break;
        }
        case "smart_home_scene": {
          const sceneId = String(node.config.sceneId || "scene_focus");
          const res = await runSmartHomeScene(sceneId);
          if (!res.ok) throw new Error(res.error || "Scene run failed");
          output = res;
          break;
        }
        case "smart_home_entity": {
          const entityId = String(node.config.entityId || "");
          const desired = node.config.state !== undefined ? String(node.config.state) : undefined;
          const res = await setSmartHomeEntityState(entityId, desired);
          if (!res.ok) throw new Error(res.error || "Entity update failed");
          output = res.entity;
          break;
        }
        case "file_action": {
          const action = String(node.config.action || "list");
          if (action === "create_folder") {
            const folder = interpolateTemplate(String(node.config.folderName || "Workflow_Output"), ctx);
            output = createManagedFolder(folder);
          } else {
            output = { folders: listManagedFolders() };
          }
          break;
        }
        case "browser_playwright": {
          const rawUrl = interpolateTemplate(String(node.config.url || ""), ctx);
          const check = validateBrowserTargetUrl(rawUrl, {
            allowLoopbackForTest: options?.allowLoopbackForTest,
          });
          if (!check.ok) throw new Error(check.error);
          const bRes = await runBrowserWorkflow({
            allowLoopbackForTest: options?.allowLoopbackForTest,
            headless: true,
            steps: [
              { action: "goto", url: check.url, label: `Open ${check.url}` },
              { action: "extract_structured", label: "Extract page info" },
            ],
          });
          if (!bRes.ok) throw new Error(bRes.error || "Browser step failed");
          output = { title: bRes.pageTitle, url: bRes.finalUrl, excerpt: bRes.pageExcerpt.slice(0, 400) };
          break;
        }
        case "device_command": {
          const devices = listBridgeDevices();
          const targetType = node.config.deviceType === "android" ? "android" : "laptop";
          const target = devices.find((d) => d.type === targetType);
          if (!target) throw new Error(`No paired ${targetType} device available.`);
          const enq = enqueueBridgeCommand({
            deviceId: target.id,
            actionType: targetType === "android" ? "android_automation" : "desktop_gui",
            label: node.label,
            payload:
              targetType === "android"
                ? { androidAction: String(node.config.androidAction || "device_health") }
                : { desktopAction: String(node.config.desktopAction || "capabilities") },
          });
          if (!enq.ok) throw new Error(enq.error);
          output = { commandId: enq.command.id, device: target.name };
          break;
        }
        default:
          throw new Error(`Unsupported local node type: ${String(node.type)}`);
      }

      ctx[`node_${node.id}`] = output;
      ctx.last = output;
      nodeRuns.push({
        nodeId: node.id,
        type: node.type,
        label: node.label,
        status: "completed",
        durationMs: Date.now() - t0,
        output,
      });
    } catch (err) {
      overallError = err instanceof Error ? err.message : String(err);
      nodeRuns.push({
        nodeId: node.id,
        type: node.type,
        label: node.label,
        status: "failed",
        durationMs: Date.now() - t0,
        error: overallError,
      });
      break;
    }
  }

  const finishedAt = Date.now();
  const runRecord: LocalWorkflowRunRecord = {
    id: `wfr-${finishedAt.toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
    workflowId: wf.id,
    workflowName: wf.name,
    trigger: options?.trigger || "manual",
    status: overallError ? "failed" : "completed",
    startedAt,
    finishedAt,
    durationMs: finishedAt - startedAt,
    nodeRuns,
    error: overallError,
  };

  const persistState = readState();
  const targetWf = persistState.workflows.find((w) => w.id === wf.id);
  if (targetWf) {
    targetWf.lastRunAt = finishedAt;
    targetWf.lastStatus = runRecord.status;
  }
  persistState.runs.push(runRecord);
  writeState(persistState);
  return runRecord;
}

export function stopAllWorkflowCronJobs(): void {
  for (const job of activeCronJobs.values()) {
    try {
      job.stop();
    } catch {
      // ignore stop errors
    }
  }
  activeCronJobs.clear();
}

export function syncWorkflowCronJobs(): number {
  stopAllWorkflowCronJobs();
  const workflows = listLocalWorkflows();
  let count = 0;
  for (const wf of workflows) {
    if (!wf.enabled || !wf.cronExpr) continue;
    try {
      const job = new Cron(wf.cronExpr, () => {
        void runLocalWorkflow(wf.id, { trigger: "cron" }).catch(() => {});
      });
      activeCronJobs.set(wf.id, job);
      count += 1;
    } catch {
      // skip invalid cron expressions
    }
  }
  return count;
}

export function getActiveCronJobCount(): number {
  return activeCronJobs.size;
}
