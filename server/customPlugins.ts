import crypto from "node:crypto";
import dns from "node:dns/promises";
import fs from "node:fs";
import path from "node:path";
import {
  decryptSecretText,
  encryptSecretText,
  isPrivateOrLoopbackHost,
  maskKey,
  recordPluginLog,
  redactTextSecrets,
} from "./integrationsVault.ts";

export type CustomPluginMethod = "GET" | "POST" | "PUT";
export type CustomPluginAuthType = "none" | "bearer" | "header";

export interface CustomPluginTemplate {
  id: string;
  name: string;
  category: "automation" | "messaging" | "api";
  description: string;
  method: CustomPluginMethod;
  endpointPlaceholder: string;
  authType: CustomPluginAuthType;
  headerName?: string;
  defaultPayload: string;
}

interface EncryptedSecret {
  iv: string;
  tag: string;
  cipher: string;
}

interface StoredCustomPlugin {
  id: string;
  name: string;
  description: string;
  method: CustomPluginMethod;
  endpointUrl: string;
  authType: CustomPluginAuthType;
  headerName?: string;
  encryptedToken?: EncryptedSecret;
  maskedToken?: string;
  defaultPayload: string;
  enabled: boolean;
  runCount: number;
  lastRunAt?: number;
  lastStatus?: "ok" | "error" | "blocked";
  lastStatusCode?: number;
  lastLatencyMs?: number;
  lastMessage?: string;
  createdAt: number;
  updatedAt: number;
}

export interface PublicCustomPlugin {
  id: string;
  name: string;
  description: string;
  method: CustomPluginMethod;
  endpointUrl: string;
  authType: CustomPluginAuthType;
  headerName?: string;
  hasToken: boolean;
  maskedToken?: string;
  defaultPayload: string;
  enabled: boolean;
  runCount: number;
  lastRunAt?: number;
  lastStatus?: "ok" | "error" | "blocked";
  lastStatusCode?: number;
  lastLatencyMs?: number;
  lastMessage?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CustomPluginRunResult {
  ok: boolean;
  statusCode?: number;
  latencyMs: number;
  preview: string;
  error?: string;
  plugin: PublicCustomPlugin;
}

const DATA_DIR = process.env.AETHER_DATA_DIR?.trim()
  ? path.resolve(process.env.AETHER_DATA_DIR.trim())
  : path.resolve(process.cwd(), ".aether-data");
const CUSTOM_PLUGINS_FILE = path.join(DATA_DIR, "custom-plugins.json");

const FORBIDDEN_HEADERS = new Set([
  "host",
  "content-length",
  "transfer-encoding",
  "connection",
  "cookie",
  "set-cookie",
  "proxy-authorization",
  "origin",
  "referer",
]);

const MAX_RESPONSE_BYTES = 32 * 1024;
const REQUEST_TIMEOUT_MS = 10_000;

export const CUSTOM_PLUGIN_TEMPLATES: CustomPluginTemplate[] = [
  {
    id: "n8n_webhook",
    name: "n8n Webhook Workflow",
    category: "automation",
    description: "Trigger an n8n cloud webhook workflow with structured JSON events.",
    method: "POST",
    endpointPlaceholder: "https://your-instance.app.n8n.cloud/webhook/aether",
    authType: "header",
    headerName: "X-Webhook-Secret",
    defaultPayload: JSON.stringify(
      { event: "aether.action", message: "Hello from AETHER", source: "plugins" },
      null,
      2
    ),
  },
  {
    id: "discord_webhook",
    name: "Discord Webhook",
    category: "messaging",
    description: "Post instant alerts or summaries into a Discord channel.",
    method: "POST",
    endpointPlaceholder: "https://discord.com/api/webhooks/CHANNEL_ID/TOKEN",
    authType: "none",
    defaultPayload: JSON.stringify({ content: "Test alert from AETHER Plugin Hub." }, null, 2),
  },
  {
    id: "slack_webhook",
    name: "Slack Incoming Webhook",
    category: "messaging",
    description: "Send notifications and daily summaries to a Slack channel.",
    method: "POST",
    endpointPlaceholder: "https://hooks.slack.com/services/T000/B000/XXXX",
    authType: "none",
    defaultPayload: JSON.stringify({ text: "Test notification from AETHER." }, null, 2),
  },
  {
    id: "make_zapier",
    name: "Make / Zapier Webhook",
    category: "automation",
    description: "Connect AETHER to 5,000+ apps via Make.com or Zapier catch hooks.",
    method: "POST",
    endpointPlaceholder: "https://hook.eu1.make.com/your-hook-id",
    authType: "none",
    defaultPayload: JSON.stringify(
      { title: "AETHER Automation", body: "Triggered manually", timestamp: "now" },
      null,
      2
    ),
  },
  {
    id: "telegram_bot",
    name: "Telegram Bot API",
    category: "messaging",
    description: "Send messages via your Telegram Bot sendMessage HTTPS endpoint.",
    method: "POST",
    endpointPlaceholder: "https://api.telegram.org/bot<BOT_TOKEN>/sendMessage",
    authType: "none",
    defaultPayload: JSON.stringify(
      { chat_id: "YOUR_CHAT_ID", text: "Hello from AETHER!" },
      null,
      2
    ),
  },
  {
    id: "rest_api",
    name: "Custom REST API",
    category: "api",
    description: "Query or update any external HTTPS JSON API with optional Bearer token.",
    method: "GET",
    endpointPlaceholder: "https://api.github.com/zen",
    authType: "bearer",
    defaultPayload: "{}",
  },
];

let storeCache: StoredCustomPlugin[] | null = null;

function loadStore(): StoredCustomPlugin[] {
  if (storeCache) return storeCache;
  try {
    if (fs.existsSync(CUSTOM_PLUGINS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CUSTOM_PLUGINS_FILE, "utf8")) as {
        plugins?: StoredCustomPlugin[];
      };
      if (Array.isArray(parsed.plugins)) {
        storeCache = parsed.plugins;
        return storeCache;
      }
    }
  } catch {
    // Fall back to empty array on corrupt file
  }
  storeCache = [];
  return storeCache;
}

function saveStore(plugins: StoredCustomPlugin[]): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpFile = `${CUSTOM_PLUGINS_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify({ plugins }, null, 2), {
    encoding: "utf8",
    mode: 0o600,
  });
  fs.renameSync(tmpFile, CUSTOM_PLUGINS_FILE);
  storeCache = plugins;
}

export function resetCustomPluginCacheForTest(): void {
  storeCache = null;
}

function toPublicView(p: StoredCustomPlugin): PublicCustomPlugin {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    method: p.method,
    endpointUrl: p.endpointUrl,
    authType: p.authType,
    headerName: p.headerName,
    hasToken: Boolean(p.encryptedToken),
    maskedToken: p.maskedToken,
    defaultPayload: p.defaultPayload,
    enabled: p.enabled,
    runCount: p.runCount,
    lastRunAt: p.lastRunAt,
    lastStatus: p.lastStatus,
    lastStatusCode: p.lastStatusCode,
    lastLatencyMs: p.lastLatencyMs,
    lastMessage: p.lastMessage,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export function validateCustomPluginUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed) throw new Error("Endpoint URL is required.");
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Endpoint URL must be a valid HTTPS URL.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Only HTTPS endpoints are permitted for custom plugins.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Embedded credentials in URLs are not permitted.");
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error("Private, loopback, or internal network hosts are blocked.");
  }
  return parsed;
}

export function validateCustomHeaderName(raw?: string): string | undefined {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return undefined;
  if (!/^[A-Za-z0-9-]{1,64}$/.test(trimmed)) {
    throw new Error("Header name may only contain letters, numbers, and hyphens.");
  }
  if (FORBIDDEN_HEADERS.has(trimmed.toLowerCase())) {
    throw new Error(`Header '${trimmed}' is reserved and cannot be overridden.`);
  }
  return trimmed;
}

function normalizeMethod(raw?: string): CustomPluginMethod {
  const upper = (raw ?? "POST").toUpperCase();
  if (upper === "GET" || upper === "POST" || upper === "PUT") return upper;
  throw new Error("HTTP method must be GET, POST, or PUT.");
}

function normalizeAuthType(raw?: string): CustomPluginAuthType {
  if (!raw || raw === "none") return "none";
  if (raw === "bearer" || raw === "header") return raw;
  throw new Error("Auth type must be none, bearer, or header.");
}

function normalizePayload(raw?: string): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "{}";
  if (trimmed.length > 16_000) {
    throw new Error("Payload exceeds 16 KB limit.");
  }
  JSON.parse(trimmed); // Verify valid JSON syntax
  return trimmed;
}

export function listCustomPlugins(): PublicCustomPlugin[] {
  return loadStore().map(toPublicView);
}

export function createCustomPlugin(input: {
  name: string;
  description?: string;
  method?: string;
  endpointUrl: string;
  authType?: string;
  headerName?: string;
  token?: string;
  defaultPayload?: string;
}): PublicCustomPlugin {
  const name = (input.name ?? "").trim();
  if (!name || name.length > 80) {
    throw new Error("Plugin name must be between 1 and 80 characters.");
  }
  const description = (input.description ?? "").trim().slice(0, 240);
  const method = normalizeMethod(input.method);
  const parsedUrl = validateCustomPluginUrl(input.endpointUrl);
  const authType = normalizeAuthType(input.authType);
  const headerName =
    authType === "header" ? validateCustomHeaderName(input.headerName) : undefined;
  if (authType === "header" && !headerName) {
    throw new Error("Header name is required when using custom header auth.");
  }
  const defaultPayload = method === "GET" ? "{}" : normalizePayload(input.defaultPayload);
  const token = (input.token ?? "").trim();
  const now = Date.now();
  const record: StoredCustomPlugin = {
    id: `cplug-${crypto.randomBytes(6).toString("hex")}`,
    name,
    description,
    method,
    endpointUrl: parsedUrl.toString(),
    authType,
    headerName,
    encryptedToken: token ? encryptSecretText(token) : undefined,
    maskedToken: token ? maskKey(token) : undefined,
    defaultPayload,
    enabled: true,
    runCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  const plugins = [...loadStore(), record];
  saveStore(plugins);
  recordPluginLog({
    providerId: record.id,
    action: "custom_plugin_created",
    status: "ok",
    message: `Created custom plugin "${record.name}" (${record.method} ${parsedUrl.hostname}).`,
  });
  return toPublicView(record);
}

export function updateCustomPlugin(
  id: string,
  input: {
    name?: string;
    description?: string;
    method?: string;
    endpointUrl?: string;
    authType?: string;
    headerName?: string;
    token?: string;
    clearToken?: boolean;
    defaultPayload?: string;
  }
): PublicCustomPlugin {
  const plugins = loadStore();
  const idx = plugins.findIndex((p) => p.id === id);
  if (idx === -1) throw new Error("Custom plugin not found.");
  const current = plugins[idx];

  const name = input.name !== undefined ? input.name.trim() : current.name;
  if (!name || name.length > 80) {
    throw new Error("Plugin name must be between 1 and 80 characters.");
  }
  const description =
    input.description !== undefined
      ? input.description.trim().slice(0, 240)
      : current.description;
  const method = input.method !== undefined ? normalizeMethod(input.method) : current.method;
  const endpointUrl =
    input.endpointUrl !== undefined
      ? validateCustomPluginUrl(input.endpointUrl).toString()
      : current.endpointUrl;
  const authType =
    input.authType !== undefined ? normalizeAuthType(input.authType) : current.authType;
  const headerName =
    authType === "header"
      ? validateCustomHeaderName(input.headerName ?? current.headerName)
      : undefined;
  if (authType === "header" && !headerName) {
    throw new Error("Header name is required when using custom header auth.");
  }
  const defaultPayload =
    method === "GET"
      ? "{}"
      : input.defaultPayload !== undefined
      ? normalizePayload(input.defaultPayload)
      : current.defaultPayload;

  let encryptedToken = current.encryptedToken;
  let maskedToken = current.maskedToken;
  if (input.clearToken || authType === "none") {
    encryptedToken = undefined;
    maskedToken = undefined;
  } else if (typeof input.token === "string" && input.token.trim().length > 0) {
    const trimmed = input.token.trim();
    encryptedToken = encryptSecretText(trimmed);
    maskedToken = maskKey(trimmed);
  }

  const next: StoredCustomPlugin = {
    ...current,
    name,
    description,
    method,
    endpointUrl,
    authType,
    headerName,
    encryptedToken,
    maskedToken,
    defaultPayload,
    updatedAt: Date.now(),
  };
  const copy = [...plugins];
  copy[idx] = next;
  saveStore(copy);
  return toPublicView(next);
}

export function toggleCustomPluginEnabled(id: string, enabled: boolean): PublicCustomPlugin {
  const plugins = loadStore();
  const idx = plugins.findIndex((p) => p.id === id);
  if (idx === -1) throw new Error("Custom plugin not found.");
  const next = { ...plugins[idx], enabled, updatedAt: Date.now() };
  const copy = [...plugins];
  copy[idx] = next;
  saveStore(copy);
  return toPublicView(next);
}

export function deleteCustomPlugin(id: string): { deleted: true; id: string } {
  const plugins = loadStore();
  const idx = plugins.findIndex((p) => p.id === id);
  if (idx === -1) throw new Error("Custom plugin not found.");
  const removed = plugins[idx];
  saveStore(plugins.filter((p) => p.id !== id));
  recordPluginLog({
    providerId: id,
    action: "custom_plugin_deleted",
    status: "ok",
    message: `Deleted custom plugin "${removed.name}".`,
  });
  return { deleted: true, id };
}

async function assertPublicDnsResolution(hostname: string): Promise<void> {
  const records = await dns.lookup(hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error("Host did not resolve to any IP address.");
  }
  for (const rec of records) {
    if (isPrivateOrLoopbackHost(rec.address)) {
      throw new Error("Endpoint hostname resolves to a blocked private or loopback address.");
    }
  }
}

async function readBoundedText(resp: Response, maxBytes: number): Promise<string> {
  const reader = resp.body?.getReader();
  if (!reader) {
    const full = await resp.text();
    return full.slice(0, maxBytes);
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        const remaining = maxBytes - total;
        chunks.push(value.byteLength > remaining ? value.subarray(0, remaining) : value);
        total += Math.min(value.byteLength, remaining);
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8");
}

export async function runCustomPlugin(
  id: string,
  payloadOverride?: string,
  fetchImpl: typeof fetch = fetch
): Promise<CustomPluginRunResult> {
  const plugins = loadStore();
  const idx = plugins.findIndex((p) => p.id === id);
  if (idx === -1) throw new Error("Custom plugin not found.");
  const plugin = plugins[idx];

  const startedAt = Date.now();
  if (!plugin.enabled) {
    const errMsg = `Plugin "${plugin.name}" is disabled. Enable it before running.`;
    recordPluginLog({
      providerId: plugin.id,
      action: "custom_plugin_run",
      status: "blocked",
      message: errMsg,
    });
    return {
      ok: false,
      latencyMs: 0,
      preview: "",
      error: errMsg,
      plugin: toPublicView(plugin),
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = validateCustomPluginUrl(plugin.endpointUrl);
    await assertPublicDnsResolution(parsedUrl.hostname);
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const msg = redactTextSecrets(err instanceof Error ? err.message : "Blocked endpoint URL.");
    const next: StoredCustomPlugin = {
      ...plugin,
      lastRunAt: Date.now(),
      lastStatus: "blocked",
      lastLatencyMs: latencyMs,
      lastMessage: msg,
      updatedAt: Date.now(),
    };
    const copy = [...plugins];
    copy[idx] = next;
    saveStore(copy);
    recordPluginLog({
      providerId: plugin.id,
      action: "custom_plugin_run",
      status: "blocked",
      message: msg,
      latencyMs,
    });
    return { ok: false, latencyMs, preview: "", error: msg, plugin: toPublicView(next) };
  }

  const headers: Record<string, string> = {
    Accept: "application/json, text/plain;q=0.9, */*;q=0.5",
    "User-Agent": "AETHER-Plugin-Hub/1.0",
  };

  let bodyToSend: string | undefined;
  if (plugin.method !== "GET") {
    bodyToSend = normalizePayload(payloadOverride ?? plugin.defaultPayload);
    headers["Content-Type"] = "application/json";
  }

  if (plugin.authType !== "none" && plugin.encryptedToken) {
    const token = decryptSecretText(plugin.encryptedToken);
    if (token) {
      if (plugin.authType === "bearer") {
        headers.Authorization = `Bearer ${token}`;
      } else if (plugin.authType === "header" && plugin.headerName) {
        const safeName = validateCustomHeaderName(plugin.headerName);
        if (safeName) headers[safeName] = token;
      }
    }
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  try {
    const resp = await fetchImpl(parsedUrl.toString(), {
      method: plugin.method,
      headers,
      body: bodyToSend,
      redirect: "manual",
      signal: ctrl.signal,
    });
    const latencyMs = Date.now() - startedAt;

    if (resp.status >= 300 && resp.status < 400) {
      const msg = `Blocked HTTP ${resp.status} redirect from ${parsedUrl.hostname} for safety.`;
      const next: StoredCustomPlugin = {
        ...plugin,
        runCount: plugin.runCount + 1,
        lastRunAt: Date.now(),
        lastStatus: "blocked",
        lastStatusCode: resp.status,
        lastLatencyMs: latencyMs,
        lastMessage: msg,
        updatedAt: Date.now(),
      };
      const copy = [...plugins];
      copy[idx] = next;
      saveStore(copy);
      recordPluginLog({
        providerId: plugin.id,
        action: "custom_plugin_run",
        status: "blocked",
        message: msg,
        latencyMs,
      });
      return {
        ok: false,
        statusCode: resp.status,
        latencyMs,
        preview: "",
        error: msg,
        plugin: toPublicView(next),
      };
    }

    const rawText = await readBoundedText(resp, MAX_RESPONSE_BYTES);
    const preview = redactTextSecrets(rawText).trim().slice(0, 2000);
    const ok = resp.ok;
    const summaryMsg = ok
      ? `HTTP ${resp.status} from ${parsedUrl.hostname}`
      : `HTTP ${resp.status} error from ${parsedUrl.hostname}`;

    const next: StoredCustomPlugin = {
      ...plugin,
      runCount: plugin.runCount + 1,
      lastRunAt: Date.now(),
      lastStatus: ok ? "ok" : "error",
      lastStatusCode: resp.status,
      lastLatencyMs: latencyMs,
      lastMessage: summaryMsg,
      updatedAt: Date.now(),
    };
    const copy = [...plugins];
    copy[idx] = next;
    saveStore(copy);
    recordPluginLog({
      providerId: plugin.id,
      action: "custom_plugin_run",
      status: ok ? "ok" : "error",
      message: `${plugin.name}: ${summaryMsg}`,
      latencyMs,
    });
    return {
      ok,
      statusCode: resp.status,
      latencyMs,
      preview,
      error: ok ? undefined : summaryMsg,
      plugin: toPublicView(next),
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const msg = redactTextSecrets(
      err instanceof Error
        ? err.name === "AbortError"
          ? `Request timed out after ${REQUEST_TIMEOUT_MS / 1000}s.`
          : err.message
        : "Custom plugin execution failed."
    );
    const next: StoredCustomPlugin = {
      ...plugin,
      runCount: plugin.runCount + 1,
      lastRunAt: Date.now(),
      lastStatus: "error",
      lastLatencyMs: latencyMs,
      lastMessage: msg,
      updatedAt: Date.now(),
    };
    const copy = [...plugins];
    copy[idx] = next;
    saveStore(copy);
    recordPluginLog({
      providerId: plugin.id,
      action: "custom_plugin_run",
      status: "error",
      message: `${plugin.name}: ${msg}`,
      latencyMs,
    });
    return {
      ok: false,
      latencyMs,
      preview: "",
      error: msg,
      plugin: toPublicView(next),
    };
  } finally {
    clearTimeout(timer);
  }
}
