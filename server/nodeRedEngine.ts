import crypto from "node:crypto";
import fs from "node:fs";
import type http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import type { Express } from "express";

const require = createRequire(import.meta.url);

export interface NodeRedLogEntry {
  timestamp: number;
  level: "info" | "warn" | "error";
  message: string;
}

export interface NodeRedStatus {
  installed: boolean;
  version: string;
  license: string;
  repository: string;
  running: boolean;
  mounted: boolean;
  adminUrl: string;
  apiBaseUrl: string;
  userDir: string;
  flowCount: number;
  nodeCount: number;
  startedAt: number | null;
  lastError: string | null;
}

let redModule: any = null;
let redMounted = false;
let redRunning = false;
let redStartedAt: number | null = null;
let redLastError: string | null = null;
const redLogs: NodeRedLogEntry[] = [];
const MAX_LOGS = 120;

function pushLog(level: NodeRedLogEntry["level"], message: string): void {
  redLogs.push({ timestamp: Date.now(), level, message: String(message).slice(0, 500) });
  if (redLogs.length > MAX_LOGS) redLogs.splice(0, redLogs.length - MAX_LOGS);
}

export function getNodeRedUserDir(): string {
  const baseDir = path.resolve(process.env.AETHER_DATA_DIR?.trim() || ".aether-data");
  return path.join(baseDir, "node-red");
}

function getOrCreateCredentialSecret(userDir: string): string {
  const envSecret = process.env.NODERED_CREDENTIAL_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) return envSecret;
  const keyFile = path.join(userDir, ".credential-secret");
  if (!fs.existsSync(userDir)) fs.mkdirSync(userDir, { recursive: true, mode: 0o700 });
  if (fs.existsSync(keyFile)) {
    const existing = fs.readFileSync(keyFile, "utf8").trim();
    if (existing.length >= 32) return existing;
  }
  const secret = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(keyFile, secret, { encoding: "utf8", mode: 0o600 });
  return secret;
}

function ensureStarterFlows(userDir: string): string {
  if (!fs.existsSync(userDir)) fs.mkdirSync(userDir, { recursive: true, mode: 0o700 });
  const flowsPath = path.join(userDir, "flows.json");
  if (!fs.existsSync(flowsPath)) {
    const starterFlows = [
      {
        id: "aether-tab-1",
        type: "tab",
        label: "AETHER Local Automation",
        disabled: false,
        info: "Built-in offline Node-RED starter flow managed by AETHER Central Brain.",
      },
      {
        id: "aether-http-in-1",
        type: "http in",
        z: "aether-tab-1",
        name: "AETHER Echo Trigger",
        url: "/aether-echo",
        method: "post",
        upload: false,
        swaggerDoc: "",
        x: 160,
        y: 120,
        wires: [["aether-fn-1"]],
      },
      {
        id: "aether-fn-1",
        type: "function",
        z: "aether-tab-1",
        name: "Process Local Payload",
        func: "const input = msg.payload && typeof msg.payload === 'object' ? msg.payload : { value: msg.payload };\nmsg.payload = {\n  ok: true,\n  engine: 'node-red-local',\n  processedAt: new Date().toISOString(),\n  echo: input,\n  message: 'Executed locally inside AETHER embedded Node-RED runtime (offline-capable).'\n};\nreturn msg;",
        outputs: 1,
        noerr: 0,
        x: 410,
        y: 120,
        wires: [["aether-http-res-1"]],
      },
      {
        id: "aether-http-res-1",
        type: "http response",
        z: "aether-tab-1",
        name: "HTTP Response",
        statusCode: "200",
        headers: { "Content-Type": "application/json" },
        x: 650,
        y: 120,
        wires: [],
      },
    ];
    fs.writeFileSync(flowsPath, JSON.stringify(starterFlows, null, 2), "utf8");
    pushLog("info", "Seeded starter offline Node-RED flow (/aether-echo).");
  }
  return flowsPath;
}

function loadNodeRed(): any {
  if (redModule) return redModule;
  redModule = require("node-red");
  return redModule;
}

export function getNodeRedPackageInfo(): { installed: boolean; version: string; license: string } {
  try {
    const pkg = require("node-red/package.json") as { version?: string; license?: string };
    return {
      installed: true,
      version: pkg.version || "unknown",
      license: pkg.license || "Apache-2.0",
    };
  } catch {
    return { installed: false, version: "not-installed", license: "Apache-2.0" };
  }
}

export function mountNodeRedEngine(app: Express, server: http.Server): boolean {
  if (redMounted) return true;
  try {
    const RED = loadNodeRed();
    const userDir = getNodeRedUserDir();
    ensureStarterFlows(userDir);
    const credentialSecret = getOrCreateCredentialSecret(userDir);

    const settings = {
      httpAdminRoot: "/engine/node-red",
      httpNodeRoot: "/engine/node-red/api",
      userDir,
      flowFile: "flows.json",
      credentialSecret,
      disableEditor: false,
      telemetry: { enabled: false },
      editorTheme: {
        page: {
          title: "AETHER Local Flow Editor (Node-RED)",
        },
        projects: {
          enabled: false,
        },
      },
      functionGlobalContext: {
        aetherManaged: true,
        engineMode: "embedded-local",
      },
      logging: {
        console: {
          level: "warn",
          metrics: false,
          audit: false,
        },
      },
    };

    RED.init(server, settings);
    // Mount httpNode (/engine/node-red/api) BEFORE httpAdmin (/engine/node-red) so API routes never collide with the editor
    app.use(settings.httpNodeRoot, RED.httpNode);
    app.use(settings.httpAdminRoot, RED.httpAdmin);
    redMounted = true;
    redLastError = null;
    pushLog("info", `Embedded Node-RED v${RED.version()} mounted at /engine/node-red (API at /engine/node-red/api).`);
    return true;
  } catch (err) {
    redLastError = err instanceof Error ? err.message : String(err);
    pushLog("error", `Failed to mount embedded Node-RED: ${redLastError}`);
    return false;
  }
}

export async function startNodeRedEngine(): Promise<{ ok: boolean; error?: string }> {
  if (!redMounted) {
    return { ok: false, error: redLastError || "Node-RED runtime is not mounted on Express yet." };
  }
  if (redRunning) return { ok: true };
  try {
    const RED = loadNodeRed();
    await RED.start();
    redRunning = true;
    redStartedAt = Date.now();
    redLastError = null;
    pushLog("info", `Node-RED runtime v${RED.version()} started locally.`);
    return { ok: true };
  } catch (err) {
    redLastError = err instanceof Error ? err.message : String(err);
    pushLog("error", `Node-RED start error: ${redLastError}`);
    return { ok: false, error: redLastError };
  }
}

export async function stopNodeRedEngine(): Promise<{ ok: boolean }> {
  if (!redRunning) return { ok: true };
  try {
    const RED = loadNodeRed();
    await RED.stop();
    redRunning = false;
    redStartedAt = null;
    pushLog("info", "Node-RED runtime stopped.");
    return { ok: true };
  } catch (err) {
    redLastError = err instanceof Error ? err.message : String(err);
    pushLog("error", `Node-RED stop error: ${redLastError}`);
    return { ok: false };
  }
}

export function listNodeRedFlows(): Array<Record<string, unknown>> {
  const userDir = getNodeRedUserDir();
  const flowsPath = path.join(userDir, "flows.json");
  try {
    if (!fs.existsSync(flowsPath)) return [];
    const parsed = JSON.parse(fs.readFileSync(flowsPath, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getNodeRedStatus(): NodeRedStatus {
  const pkg = getNodeRedPackageInfo();
  const flows = listNodeRedFlows();
  const flowCount = flows.filter((n) => n && n.type === "tab").length;
  return {
    installed: pkg.installed,
    version: pkg.version,
    license: pkg.license,
    repository: "https://github.com/node-red/node-red",
    running: redRunning,
    mounted: redMounted,
    adminUrl: "/engine/node-red/",
    apiBaseUrl: "/engine/node-red/api",
    userDir: getNodeRedUserDir(),
    flowCount,
    nodeCount: flows.length,
    startedAt: redStartedAt,
    lastError: redLastError,
  };
}

export function getNodeRedLogs(limit = 50): NodeRedLogEntry[] {
  return redLogs.slice(-Math.max(1, Math.min(MAX_LOGS, limit))).reverse();
}

export async function triggerLocalNodeRedFlow(
  flowPath: string,
  payload: Record<string, unknown>,
  port?: number
): Promise<{ ok: boolean; status?: number; data?: unknown; error?: string }> {
  if (!redRunning) {
    const started = await startNodeRedEngine();
    if (!started.ok) {
      return { ok: false, error: started.error || "Local Node-RED runtime is not running." };
    }
  }
  const cleanPath = String(flowPath || "/aether-echo").trim().replace(/^\/+/, "");
  if (!/^[a-zA-Z0-9/_-]{1,80}$/.test(cleanPath)) {
    return { ok: false, error: "Invalid local flow path." };
  }
  const targetPort = port || Number(process.env.PORT || 3000);
  const url = `http://127.0.0.1:${targetPort}/engine/node-red/api/${cleanPath}`;
  try {
    let resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload ?? {}),
    });
    if (resp.status === 404) {
      // Allow Node-RED flow registry a moment to finish wiring HTTP In nodes right after boot
      await new Promise((r) => setTimeout(r, 400));
      resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload ?? {}),
      });
    }
    const text = await resp.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // keep raw text
    }
    pushLog(resp.ok ? "info" : "warn", `Triggered /${cleanPath} -> HTTP ${resp.status}`);
    return { ok: resp.ok, status: resp.status, data: parsed };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    pushLog("error", `Trigger /${cleanPath} failed: ${msg}`);
    return { ok: false, error: msg };
  }
}
