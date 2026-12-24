import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { getAiClient, getGeminiApiKey } from "./gemini.ts";
import { upsertDbProviderConfig } from "./database.ts";

export type IntegrationProviderId =
  | "gemini"
  | "openai"
  | "anthropic"
  | "openrouter"
  | "groq"
  | "mistral"
  | "deepseek"
  | "ollama"
  | "llama_cpp"
  | "opensource_llm"
  | "elevenlabs"
  | "deepgram_stt"
  | "meshy_3d"
  | "tripo_3d"
  | "binance"
  | "coinex"
  | "github"
  | "gitlab"
  | "replit"
  | "tavily_search"
  | "brave_search"
  | "google_search"
  | "google_calendar"
  | "gmail_api"
  | "todoist_tasks"
  | "custom_api";

export type IntegrationCategory =
  | "ai"
  | "voice"
  | "3d"
  | "exchange"
  | "developer"
  | "productivity"
  | "research"
  | "custom";

export interface IntegrationPermissions {
  readData: boolean;
  generateContent: boolean;
  executeActions: boolean;
}

export interface StoredIntegrationRecord {
  id: IntegrationProviderId;
  name: string;
  category: IntegrationCategory;
  connected: boolean;
  enabled: boolean;
  encryptedSecret?: {
    iv: string;
    tag: string;
    cipher: string;
  };
  maskedKey?: string;
  endpointUrl?: string;
  modelName?: string;
  availableModels?: string[];
  permissions: IntegrationPermissions;
  lastTestedAt?: number;
  lastConnectedAt?: number;
  lastTestStatus?: "ok" | "error" | "untested";
  lastTestMessage?: string;
  lastLatencyMs?: number;
  quotaNote?: string;
  usageCount: number;
  updatedAt: number;
}

export type IntegrationConnectionStatus =
  | "connected"
  | "missing_credentials"
  | "invalid_credentials"
  | "quota_exceeded"
  | "connection_failed"
  | "disabled";

export interface PublicIntegrationView {
  id: IntegrationProviderId;
  name: string;
  category: IntegrationCategory;
  capabilities?: string[];
  docsUrl?: string;
  connected: boolean;
  enabled: boolean;
  managedByServer: boolean;
  maskedKey?: string;
  endpointUrl?: string;
  modelName?: string;
  availableModels?: string[];
  permissions: IntegrationPermissions;
  lastTestedAt?: number;
  lastConnectedAt?: number;
  lastTestStatus?: "ok" | "error" | "untested";
  lastTestMessage?: string;
  lastLatencyMs?: number;
  quotaNote?: string;
  usageCount: number;
  connectionStatus?: IntegrationConnectionStatus;
  statusDetail?: string;
}

export interface PluginLogEntry {
  id: string;
  providerId: string;
  action: string;
  status: "ok" | "error" | "blocked";
  message: string;
  latencyMs?: number;
  timestamp: number;
}

interface SecretBundle {
  apiKey: string;
  apiSecret?: string;
}

const DATA_DIR = process.env.AETHER_DATA_DIR?.trim()
  ? path.resolve(process.env.AETHER_DATA_DIR.trim())
  : path.resolve(process.cwd(), ".aether-data");
const VAULT_KEY_FILE = path.join(DATA_DIR, ".vault-key");
const VAULT_STORE_FILE = path.join(DATA_DIR, "integrations-vault.json");

type VaultKeySource = "env" | "local_file" | "ephemeral_memory";
let vaultKeySource: VaultKeySource = "ephemeral_memory";
const unrecoverableProviders = new Set<IntegrationProviderId>();

const VAULT_KEY = (() => {
  const envSecret = process.env.AETHER_VAULT_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    vaultKeySource = "env";
    return crypto.createHash("sha256").update(envSecret).digest();
  }
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(VAULT_KEY_FILE)) {
      const hex = fs.readFileSync(VAULT_KEY_FILE, "utf8").trim();
      if (/^[0-9a-f]{64}$/i.test(hex)) {
        vaultKeySource = "local_file";
        return Buffer.from(hex, "hex");
      }
    }
    const generated = crypto.randomBytes(32);
    fs.writeFileSync(VAULT_KEY_FILE, generated.toString("hex"), {
      encoding: "utf8",
      mode: 0o600,
    });
    vaultKeySource = "local_file";
    return generated;
  } catch {
    vaultKeySource = "ephemeral_memory";
    return crypto.randomBytes(32);
  }
})();

const pluginLogs: PluginLogEntry[] = [];

export function redactSecrets(input: string): string {
  return input
    .replace(/\b(Bearer\s+)[A-Za-z0-9._\-+=]+/gi, "$1[REDACTED]")
    .replace(/\b(sk-[A-Za-z0-9\-_]{8,}|AIza[A-Za-z0-9\-_]{10,}|ghp_[A-Za-z0-9]{10,}|glpat-[A-Za-z0-9\-_]{8,}|tvly-[A-Za-z0-9\-_]{8,}|xai-[A-Za-z0-9\-_]{8,}|or-[A-Za-z0-9\-_]{8,})\b/g, "[REDACTED_KEY]")
    .replace(/(api[_-]?key|api[_-]?secret|signature|token|password)=([^&\s]+)/gi, "$1=[REDACTED]")
    .replace(/([?&])(key|cx)=([^&\s]+)/gi, "$1$2=[REDACTED]");
}

export function recordPluginLog(entry: Omit<PluginLogEntry, "id" | "timestamp">): void {
  pluginLogs.unshift({
    id: `plog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    providerId: entry.providerId,
    action: entry.action,
    status: entry.status,
    message: redactSecrets(entry.message).slice(0, 260),
    latencyMs: entry.latencyMs,
    timestamp: Date.now(),
  });
  if (pluginLogs.length > 120) {
    pluginLogs.length = 120;
  }
}

export function getPluginLogs(): PluginLogEntry[] {
  return [...pluginLogs];
}

export function clearPluginLogs(): void {
  pluginLogs.length = 0;
}

function encryptBundle(bundle: SecretBundle): {
  iv: string;
  tag: string;
  cipher: string;
} {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", VAULT_KEY, iv);
  const raw = JSON.stringify(bundle);
  const encrypted = Buffer.concat([cipher.update(raw, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    cipher: encrypted.toString("base64"),
  };
}

function decryptBundle(enc: {
  iv: string;
  tag: string;
  cipher: string;
}): SecretBundle | null {
  try {
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      VAULT_KEY,
      Buffer.from(enc.iv, "base64")
    );
    decipher.setAuthTag(Buffer.from(enc.tag, "base64"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(enc.cipher, "base64")),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString("utf8")) as SecretBundle;
  } catch {
    return null;
  }
}

export function encryptSecretText(plain: string): {
  iv: string;
  tag: string;
  cipher: string;
} {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", VAULT_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    cipher: encrypted.toString("base64"),
  };
}

export function decryptSecretText(enc: {
  iv: string;
  tag: string;
  cipher: string;
}): string | null {
  try {
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      VAULT_KEY,
      Buffer.from(enc.iv, "base64")
    );
    decipher.setAuthTag(Buffer.from(enc.tag, "base64"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(enc.cipher, "base64")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}

export function redactTextSecrets(text: string): string {
  return redactSecrets(text);
}

export function maskKey(key: string): string {
  const t = key.trim();
  if (t.length <= 6) return "••••••";
  return `${t.slice(0, 3)}••••${t.slice(-4)}`;
}

export function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === "localhost" ||
    lower === "127.0.0.1" ||
    lower === "::1" ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal")
  ) {
    return true;
  }
  const ipType = net.isIP(lower);
  if (ipType === 4) {
    const parts = lower.split(".").map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
  }
  if (
    ipType === 6 &&
    (lower.startsWith("fc") ||
      lower.startsWith("fd") ||
      lower.startsWith("fe80") ||
      lower.startsWith("::ffff:"))
  ) {
    return true;
  }
  return false;
}

export function validateExternalEndpointUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== "https:") {
    throw new Error("Only HTTPS endpoints are permitted for external integrations.");
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error("Private, loopback, or internal network hosts are blocked.");
  }
  return parsed;
}

export function validateLocalServiceEndpointUrl(
  rawUrl: string,
  serviceLabel = "Local AI"
): URL {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${serviceLabel} endpoint must use http:// or https://.`);
  }
  const host = parsed.hostname.toLowerCase();
  const isLoopback = host === "localhost" || host === "127.0.0.1" || host === "::1";
  if (parsed.protocol === "http:" && !isLoopback) {
    throw new Error(
      `Plain HTTP for ${serviceLabel} is only permitted on localhost or 127.0.0.1; use HTTPS for remote hosts.`
    );
  }
  if (!isLoopback && isPrivateOrLoopbackHost(host)) {
    throw new Error("Private LAN or cloud metadata hosts are blocked.");
  }
  return parsed;
}

export function validateOllamaEndpointUrl(rawUrl: string): URL {
  return validateLocalServiceEndpointUrl(rawUrl, "Ollama");
}

const DEFAULT_RECORDS: StoredIntegrationRecord[] = [
  {
    id: "gemini",
    name: "Google Gemini",
    category: "ai",
    connected: Boolean(getGeminiApiKey()),
    enabled: true,
    modelName: "gemini-4-hydrogen",
    availableModels: [
      "gemini-4-hydrogen",
      "gemini-4-neon",
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite-image",
      "gemini-3.5-transcribe",
    ],
    permissions: { readData: true, generateContent: true, executeActions: true },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "openai",
    name: "OpenAI / ChatGPT",
    category: "ai",
    connected: Boolean(process.env.OPENAI_API_KEY?.trim()),
    enabled: true,
    endpointUrl: "https://api.openai.com/v1",
    modelName: "gpt-4o-mini",
    availableModels: ["gpt-4o-mini", "gpt-4o", "o3-mini"],
    permissions: { readData: true, generateContent: true, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "anthropic",
    name: "Anthropic Claude",
    category: "ai",
    connected: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
    enabled: true,
    endpointUrl: "https://api.anthropic.com/v1",
    modelName: "claude-3-7-sonnet-latest",
    availableModels: [
      "claude-3-7-sonnet-latest",
      "claude-3-5-sonnet-latest",
      "claude-3-5-haiku-latest",
    ],
    permissions: { readData: true, generateContent: true, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    category: "ai",
    connected: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
    enabled: true,
    endpointUrl: "https://openrouter.ai/api/v1",
    modelName: "anthropic/claude-3.5-sonnet",
    availableModels: [
      "anthropic/claude-3.5-sonnet",
      "openai/gpt-4o-mini",
      "meta-llama/llama-3.3-70b-instruct",
    ],
    permissions: { readData: true, generateContent: true, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "groq",
    name: "Groq Fast Inference",
    category: "ai",
    connected: Boolean(process.env.GROQ_API_KEY?.trim()),
    enabled: true,
    endpointUrl: "https://api.groq.com/openai/v1",
    modelName: "llama-3.3-70b-versatile",
    availableModels: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "mixtral-8x7b-32768"],
    permissions: { readData: true, generateContent: true, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "mistral",
    name: "Mistral AI",
    category: "ai",
    connected: Boolean(process.env.MISTRAL_API_KEY?.trim()),
    enabled: true,
    endpointUrl: "https://api.mistral.ai/v1",
    modelName: "mistral-large-latest",
    availableModels: ["mistral-large-latest", "codestral-latest", "mistral-small-latest"],
    permissions: { readData: true, generateContent: true, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    category: "ai",
    connected: Boolean(process.env.DEEPSEEK_API_KEY?.trim()),
    enabled: true,
    endpointUrl: "https://api.deepseek.com/v1",
    modelName: "deepseek-chat",
    availableModels: ["deepseek-chat", "deepseek-reasoner"],
    permissions: { readData: true, generateContent: true, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "ollama",
    name: "Ollama (Local LLM)",
    category: "ai",
    connected: Boolean(process.env.OLLAMA_BASE_URL?.trim()),
    enabled: true,
    endpointUrl: process.env.OLLAMA_BASE_URL?.trim() || "http://127.0.0.1:11434",
    modelName: "llama3.2",
    availableModels: ["llama3.2", "qwen2.5-coder", "deepseek-r1"],
    permissions: { readData: true, generateContent: true, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "llama_cpp",
    name: "llama.cpp Server (GGUF Local)",
    category: "ai",
    connected: Boolean(process.env.LLAMA_CPP_BASE_URL?.trim()),
    enabled: true,
    endpointUrl: process.env.LLAMA_CPP_BASE_URL?.trim() || "http://127.0.0.1:8080",
    modelName: "local-gguf",
    availableModels: ["local-gguf", "qwen2.5-3b-instruct-q4_k_m", "gemma-2-2b-it-q4_k_m"],
    permissions: { readData: true, generateContent: true, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "opensource_llm",
    name: "Open-Source / Self-Hosted LLM",
    category: "ai",
    connected: false,
    enabled: true,
    endpointUrl: "https://api.together.xyz/v1",
    modelName: "meta-llama/Llama-3.3-70B-Instruct-Turbo",
    availableModels: ["meta-llama/Llama-3.3-70B-Instruct-Turbo"],
    permissions: { readData: true, generateContent: true, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "elevenlabs",
    name: "ElevenLabs Voice",
    category: "voice",
    connected: Boolean(process.env.ELEVENLABS_API_KEY?.trim()),
    enabled: true,
    modelName: "eleven_multilingual_v2",
    permissions: { readData: true, generateContent: true, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "deepgram_stt",
    name: "Deepgram Speech-to-Text",
    category: "voice",
    connected: Boolean(process.env.DEEPGRAM_API_KEY?.trim()),
    enabled: true,
    endpointUrl: "https://api.deepgram.com/v1",
    modelName: "nova-3",
    availableModels: ["nova-3", "nova-2", "enhanced"],
    permissions: { readData: true, generateContent: false, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "meshy_3d",
    name: "Meshy AI (Text & Image to 3D)",
    category: "3d",
    connected: Boolean(process.env.MESHY_API_KEY?.trim()),
    enabled: true,
    endpointUrl: "https://api.meshy.ai/openapi/v2",
    modelName: "meshy-4",
    availableModels: ["meshy-4", "meshy-3-turbo"],
    permissions: { readData: true, generateContent: true, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "tripo_3d",
    name: "Tripo3D AI (Text & Image to 3D)",
    category: "3d",
    connected: Boolean(process.env.TRIPO_API_KEY?.trim()),
    enabled: true,
    endpointUrl: "https://api.tripo3d.ai/v2/openapi",
    modelName: "v2.5-20250123",
    availableModels: ["v2.5-20250123", "v2.0-20240919"],
    permissions: { readData: true, generateContent: true, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "binance",
    name: "Binance",
    category: "exchange",
    connected: false,
    enabled: true,
    permissions: { readData: true, generateContent: false, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "coinex",
    name: "CoinEx",
    category: "exchange",
    connected: false,
    enabled: true,
    permissions: { readData: true, generateContent: false, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "github",
    name: "GitHub",
    category: "developer",
    connected: false,
    enabled: true,
    permissions: { readData: true, generateContent: false, executeActions: true },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "gitlab",
    name: "GitLab",
    category: "developer",
    connected: false,
    enabled: true,
    endpointUrl: "https://gitlab.com/api/v4",
    permissions: { readData: true, generateContent: false, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "replit",
    name: "Replit / Dev Container",
    category: "developer",
    connected: false,
    enabled: true,
    permissions: { readData: true, generateContent: false, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "tavily_search",
    name: "Tavily Web Research",
    category: "research",
    connected: Boolean(process.env.TAVILY_API_KEY?.trim()),
    enabled: true,
    endpointUrl: "https://api.tavily.com/search",
    permissions: { readData: true, generateContent: false, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "brave_search",
    name: "Brave Search API",
    category: "research",
    connected: Boolean(process.env.BRAVE_SEARCH_API_KEY?.trim()),
    enabled: true,
    endpointUrl: "https://api.search.brave.com/res/v1/web/search",
    permissions: { readData: true, generateContent: false, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "google_search",
    name: "Google Search (Custom Search API)",
    category: "research",
    connected: Boolean(
      process.env.GOOGLE_SEARCH_API_KEY?.trim() && process.env.GOOGLE_SEARCH_CX?.trim()
    ),
    enabled: true,
    endpointUrl: "https://www.googleapis.com/customsearch/v1",
    permissions: { readData: true, generateContent: false, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "google_calendar",
    name: "Google Calendar",
    category: "productivity",
    connected: false,
    enabled: true,
    endpointUrl: "https://www.googleapis.com/calendar/v3",
    permissions: { readData: true, generateContent: false, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "gmail_api",
    name: "Gmail Workspace",
    category: "productivity",
    connected: false,
    enabled: true,
    endpointUrl: "https://gmail.googleapis.com/gmail/v1",
    permissions: { readData: true, generateContent: false, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "todoist_tasks",
    name: "Todoist Tasks",
    category: "productivity",
    connected: false,
    enabled: true,
    endpointUrl: "https://api.todoist.com/rest/v2",
    permissions: { readData: true, generateContent: false, executeActions: true },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
  {
    id: "custom_api",
    name: "Custom REST API",
    category: "custom",
    connected: false,
    enabled: true,
    permissions: { readData: true, generateContent: true, executeActions: false },
    lastTestStatus: "untested",
    usageCount: 0,
    updatedAt: Date.now(),
  },
];

const vaultMap = new Map<IntegrationProviderId, StoredIntegrationRecord>(
  DEFAULT_RECORDS.map((r) => [r.id, r])
);

const ENV_KEY_LOOKUP: Partial<Record<IntegrationProviderId, () => string | undefined>> = {
  gemini: () => getGeminiApiKey(),
  openai: () => process.env.OPENAI_API_KEY?.trim() || undefined,
  anthropic: () => process.env.ANTHROPIC_API_KEY?.trim() || undefined,
  openrouter: () => process.env.OPENROUTER_API_KEY?.trim() || undefined,
  groq: () => process.env.GROQ_API_KEY?.trim() || undefined,
  mistral: () => process.env.MISTRAL_API_KEY?.trim() || undefined,
  deepseek: () => process.env.DEEPSEEK_API_KEY?.trim() || undefined,
  ollama: () => process.env.OLLAMA_BASE_URL?.trim() || undefined,
  llama_cpp: () => process.env.LLAMA_CPP_BASE_URL?.trim() || undefined,
  elevenlabs: () => process.env.ELEVENLABS_API_KEY?.trim() || undefined,
  deepgram_stt: () => process.env.DEEPGRAM_API_KEY?.trim() || undefined,
  meshy_3d: () => process.env.MESHY_API_KEY?.trim() || undefined,
  tripo_3d: () => process.env.TRIPO_API_KEY?.trim() || undefined,
  tavily_search: () => process.env.TAVILY_API_KEY?.trim() || undefined,
  brave_search: () => process.env.BRAVE_SEARCH_API_KEY?.trim() || undefined,
  google_search: () =>
    process.env.GOOGLE_SEARCH_API_KEY?.trim() && process.env.GOOGLE_SEARCH_CX?.trim()
      ? process.env.GOOGLE_SEARCH_API_KEY.trim()
      : undefined,
};

const PROVIDER_META: Record<
  IntegrationProviderId,
  { docsUrl?: string; capabilities: string[] }
> = {
  gemini: {
    docsUrl: "https://ai.google.dev/gemini-api/docs",
    capabilities: ["chat", "reasoning", "image", "video", "tts", "stt", "search"],
  },
  openai: {
    docsUrl: "https://platform.openai.com/docs",
    capabilities: ["chat", "reasoning", "image", "stt"],
  },
  anthropic: {
    docsUrl: "https://docs.anthropic.com",
    capabilities: ["chat", "reasoning"],
  },
  openrouter: {
    docsUrl: "https://openrouter.ai/docs",
    capabilities: ["chat", "reasoning"],
  },
  groq: {
    docsUrl: "https://console.groq.com/docs",
    capabilities: ["chat", "reasoning"],
  },
  mistral: {
    docsUrl: "https://docs.mistral.ai",
    capabilities: ["chat", "reasoning"],
  },
  deepseek: {
    docsUrl: "https://api-docs.deepseek.com",
    capabilities: ["chat", "reasoning"],
  },
  ollama: {
    docsUrl: "https://github.com/ollama/ollama/blob/main/docs/api.md",
    capabilities: ["chat", "reasoning", "local"],
  },
  llama_cpp: {
    docsUrl: "https://github.com/ggerganov/llama.cpp/tree/master/examples/server",
    capabilities: ["chat", "reasoning", "local"],
  },
  opensource_llm: {
    docsUrl: "https://docs.together.ai/docs/inference-models",
    capabilities: ["chat", "reasoning"],
  },
  elevenlabs: {
    docsUrl: "https://elevenlabs.io/docs/api-reference",
    capabilities: ["tts"],
  },
  deepgram_stt: {
    docsUrl: "https://developers.deepgram.com/docs",
    capabilities: ["stt"],
  },
  meshy_3d: {
    docsUrl: "https://docs.meshy.ai",
    capabilities: ["3d"],
  },
  tripo_3d: {
    docsUrl: "https://platform.tripo3d.ai/docs",
    capabilities: ["3d"],
  },
  binance: {
    docsUrl: "https://developers.binance.com/docs/binance-spot-api-docs",
    capabilities: ["exchange"],
  },
  coinex: {
    docsUrl: "https://docs.coinex.com/api/v2",
    capabilities: ["exchange"],
  },
  github: {
    docsUrl: "https://docs.github.com/en/rest",
    capabilities: ["developer"],
  },
  gitlab: {
    docsUrl: "https://docs.gitlab.com/ee/api/rest/",
    capabilities: ["developer"],
  },
  replit: {
    docsUrl: "https://docs.replit.com",
    capabilities: ["developer"],
  },
  tavily_search: {
    docsUrl: "https://docs.tavily.com",
    capabilities: ["search"],
  },
  brave_search: {
    docsUrl: "https://brave.com/search/api/",
    capabilities: ["search"],
  },
  google_search: {
    docsUrl: "https://developers.google.com/custom-search/v1/overview",
    capabilities: ["search"],
  },
  google_calendar: {
    docsUrl: "https://developers.google.com/calendar/api/guides/overview",
    capabilities: ["productivity"],
  },
  gmail_api: {
    docsUrl: "https://developers.google.com/gmail/api/guides",
    capabilities: ["productivity"],
  },
  todoist_tasks: {
    docsUrl: "https://developer.todoist.com/rest/v2/",
    capabilities: ["productivity"],
  },
  custom_api: {
    capabilities: ["custom"],
  },
};

function saveVaultToDisk(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const records = [...vaultMap.values()].map((rec) =>
      rec.id === "gemini"
        ? { ...rec, encryptedSecret: undefined, maskedKey: undefined }
        : rec
    );
    fs.writeFileSync(VAULT_STORE_FILE, JSON.stringify({ records }, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // Non-fatal if filesystem is temporarily read-only
  }
  try {
    for (const rec of vaultMap.values()) {
      upsertDbProviderConfig({
        providerId: rec.id,
        name: rec.name,
        category: rec.category,
        connected: rec.id === "gemini" ? Boolean(getGeminiApiKey()) : rec.connected,
        enabled: rec.enabled,
        maskedKey: rec.id === "gemini" ? undefined : rec.maskedKey,
        endpointUrl: rec.endpointUrl,
        modelName: rec.modelName,
        permissions: { ...rec.permissions },
        lastTestedAt: rec.lastTestedAt,
        lastTestStatus: rec.lastTestStatus,
        lastTestMessage: rec.lastTestMessage,
        lastLatencyMs: rec.lastLatencyMs,
        usageCount: rec.usageCount,
        updatedAt: rec.updatedAt,
      });
    }
  } catch {
    // Non-fatal SQLite sync error
  }
}

const OPTIONAL_KEY_PROVIDERS = new Set<IntegrationProviderId>([
  "ollama",
  "llama_cpp",
  "opensource_llm",
  "custom_api",
]);

(function loadVaultFromDisk(): void {
  try {
    if (!fs.existsSync(VAULT_STORE_FILE)) return;
    const raw = fs.readFileSync(VAULT_STORE_FILE, "utf8");
    const parsed = JSON.parse(raw) as { records?: StoredIntegrationRecord[] };
    if (!Array.isArray(parsed.records)) return;
    for (const saved of parsed.records) {
      const def = vaultMap.get(saved.id);
      if (!def) continue;
      if (saved.id === "gemini") {
        vaultMap.set("gemini", {
          ...def,
          enabled: typeof saved.enabled === "boolean" ? saved.enabled : def.enabled,
          modelName: saved.modelName || def.modelName,
          permissions: { ...def.permissions, ...(saved.permissions ?? {}) },
          usageCount: typeof saved.usageCount === "number" ? saved.usageCount : 0,
        });
        continue;
      }
      const hasSecretBlob = Boolean(saved.encryptedSecret);
      const canDecrypt = hasSecretBlob
        ? Boolean(decryptBundle(saved.encryptedSecret!))
        : false;
      if (hasSecretBlob && !canDecrypt) {
        unrecoverableProviders.add(saved.id);
        recordPluginLog({
          providerId: saved.id,
          action: "vault_recovery_needed",
          status: "error",
          message: `Encrypted credential for ${def.name} could not be decrypted with the current vault key. Set the original AETHER_VAULT_SECRET or reconnect the API key securely.`,
        });
      }
      const needsKey = !OPTIONAL_KEY_PROVIDERS.has(saved.id);
      const hasValidConnection = needsKey
        ? canDecrypt && Boolean(saved.connected)
        : (!hasSecretBlob || canDecrypt) && Boolean(saved.connected);
      vaultMap.set(saved.id, {
        ...def,
        connected: hasValidConnection,
        enabled: typeof saved.enabled === "boolean" ? saved.enabled : def.enabled,
        encryptedSecret: canDecrypt ? saved.encryptedSecret : undefined,
        maskedKey: canDecrypt ? saved.maskedKey : undefined,
        endpointUrl: saved.endpointUrl || def.endpointUrl,
        modelName: saved.modelName || def.modelName,
        availableModels:
          Array.isArray(saved.availableModels) && saved.availableModels.length > 0
            ? saved.availableModels
            : def.availableModels,
        permissions: { ...def.permissions, ...(saved.permissions ?? {}) },
        lastTestedAt: hasValidConnection ? saved.lastTestedAt : undefined,
        lastTestStatus: hasValidConnection
          ? saved.lastTestStatus
          : hasSecretBlob && !canDecrypt
          ? "error"
          : "untested",
        lastTestMessage: hasValidConnection
          ? saved.lastTestMessage
          : hasSecretBlob && !canDecrypt
          ? "Vault key changed after migration. Reconnect key or restore AETHER_VAULT_SECRET."
          : undefined,
        lastLatencyMs: hasValidConnection ? saved.lastLatencyMs : undefined,
        usageCount: typeof saved.usageCount === "number" ? saved.usageCount : 0,
        updatedAt: saved.updatedAt || def.updatedAt,
      });
    }
  } catch {
    // Ignore malformed vault file and fall back to defaults
  }
})();

export function listIntegrations(): PublicIntegrationView[] {
  return [...vaultMap.values()].map((rec) => {
    const envVal = ENV_KEY_LOOKUP[rec.id]?.();
    const hasEnv = Boolean(envVal);
    const hasStoredSecret = Boolean(rec.encryptedSecret && decryptBundle(rec.encryptedSecret));
    const managedByServer =
      rec.id === "gemini" || (hasEnv && !rec.encryptedSecret);
    const isConnected =
      rec.id === "gemini"
        ? hasEnv
        : OPTIONAL_KEY_PROVIDERS.has(rec.id)
        ? rec.connected || hasEnv
        : hasEnv || (rec.connected && hasStoredSecret);

    let connectionStatus: IntegrationConnectionStatus = "connected";
    let statusDetail: string | undefined;

    if (!isConnected) {
      connectionStatus = "missing_credentials";
      if (unrecoverableProviders.has(rec.id)) {
        statusDetail =
          "Encrypted credential could not be decrypted after environment migration. Restore original AETHER_VAULT_SECRET or reconnect the API key.";
      } else if (rec.id === "google_search") {
        const hasKey = Boolean(process.env.GOOGLE_SEARCH_API_KEY?.trim());
        const hasCx = Boolean(process.env.GOOGLE_SEARCH_CX?.trim());
        if (hasKey && !hasCx) {
          statusDetail = "GOOGLE_SEARCH_API_KEY is set, but Search Engine ID (CX) is missing.";
        } else if (!hasKey && hasCx) {
          statusDetail = "GOOGLE_SEARCH_CX is set, but GOOGLE_SEARCH_API_KEY is missing.";
        } else {
          statusDetail = "Missing GOOGLE_SEARCH_API_KEY and GOOGLE_SEARCH_CX.";
        }
      }
    } else if (!rec.enabled) {
      connectionStatus = "disabled";
      statusDetail = "Integration is disabled.";
    } else if (rec.lastTestStatus === "error") {
      const msg = rec.lastTestMessage ?? "";
      if (/quota|resource_exhausted|insufficient_quota|rate limit|http 429/i.test(msg)) {
        connectionStatus = "quota_exceeded";
      } else if (/invalid credentials|api key not valid|invalid api key|unauthorized|forbidden|http 400|http 401|http 403/i.test(msg)) {
        connectionStatus = "invalid_credentials";
      } else {
        connectionStatus = "connection_failed";
      }
      statusDetail = msg || "Last connection test failed.";
    } else {
      connectionStatus = "connected";
    }

    const meta = PROVIDER_META[rec.id];
    return {
      id: rec.id,
      name: rec.name,
      category: rec.category,
      capabilities: meta?.capabilities ?? [rec.category],
      docsUrl: meta?.docsUrl,
      connected: isConnected,
      enabled: rec.enabled,
      managedByServer,
      maskedKey: rec.id === "gemini" ? undefined : rec.maskedKey,
      endpointUrl:
        (rec.id === "ollama" || rec.id === "llama_cpp") && hasEnv ? envVal : rec.endpointUrl,
      modelName: rec.modelName,
      availableModels: rec.availableModels,
      permissions: rec.permissions,
      lastTestedAt: rec.lastTestedAt,
      lastConnectedAt: rec.lastConnectedAt,
      lastTestStatus: rec.lastTestStatus,
      lastTestMessage: rec.lastTestMessage,
      lastLatencyMs: rec.lastLatencyMs,
      quotaNote: rec.quotaNote,
      usageCount: rec.usageCount,
      connectionStatus,
      statusDetail,
    };
  });
}

export function getDecryptedSecret(id: IntegrationProviderId): SecretBundle | null {
  if (id === "gemini") {
    const gemKey = getGeminiApiKey();
    return gemKey ? { apiKey: gemKey } : null;
  }
  const rec = vaultMap.get(id);
  if (rec?.encryptedSecret) {
    return decryptBundle(rec.encryptedSecret);
  }
  const envVal = ENV_KEY_LOOKUP[id]?.();
  if (envVal) {
    if (id === "google_search") {
      return { apiKey: envVal, apiSecret: process.env.GOOGLE_SEARCH_CX?.trim() || undefined };
    }
    return { apiKey: envVal };
  }
  return null;
}

export function getIntegrationRecord(
  id: IntegrationProviderId
): StoredIntegrationRecord | undefined {
  return vaultMap.get(id);
}

export function incrementIntegrationUsage(id: IntegrationProviderId): void {
  const rec = vaultMap.get(id);
  if (!rec) return;
  rec.usageCount += 1;
  rec.updatedAt = Date.now();
  vaultMap.set(id, rec);
  saveVaultToDisk();
}

export function connectIntegration(params: {
  id: IntegrationProviderId;
  apiKey?: string;
  apiSecret?: string;
  endpointUrl?: string;
  modelName?: string;
  permissions?: Partial<IntegrationPermissions>;
}): PublicIntegrationView {
  const existing = vaultMap.get(params.id);
  if (!existing) {
    throw new Error(`Unsupported integration: ${params.id}`);
  }

  if (params.id === "gemini") {
    if (params.apiKey?.trim()) {
      throw new Error(
        "Google Gemini credentials are server-managed via GEMINI_API_KEY environment configuration."
      );
    }
    const nextGem: StoredIntegrationRecord = {
      ...existing,
      connected: Boolean(getGeminiApiKey()),
      enabled: true,
      modelName: params.modelName?.trim() || existing.modelName,
      permissions: {
        ...existing.permissions,
        ...(params.permissions ?? {}),
      },
      updatedAt: Date.now(),
    };
    vaultMap.set("gemini", nextGem);
    saveVaultToDisk();
    return listIntegrations().find((i) => i.id === "gemini")!;
  }

  let validatedUrl = existing.endpointUrl;
  if (params.endpointUrl !== undefined && params.endpointUrl.trim()) {
    validatedUrl =
      params.id === "ollama" || params.id === "llama_cpp"
        ? validateLocalServiceEndpointUrl(
            params.endpointUrl,
            params.id === "llama_cpp" ? "llama.cpp" : "Ollama"
          )
            .toString()
            .replace(/\/+$/, "")
        : validateExternalEndpointUrl(params.endpointUrl).toString().replace(/\/+$/, "");
  }

  const cleanKey = params.apiKey?.trim() ?? "";
  const cleanSecret = params.apiSecret?.trim();

  if (
    (params.id === "custom_api" ||
      params.id === "opensource_llm" ||
      params.id === "ollama" ||
      params.id === "llama_cpp") &&
    !validatedUrl
  ) {
    throw new Error(`A valid endpoint URL is required for ${existing.name}.`);
  }
  const priorSecret = existing.encryptedSecret ? decryptBundle(existing.encryptedSecret) : null;
  if (params.id === "google_search") {
    const effectiveKey = cleanKey || priorSecret?.apiKey || "";
    const effectiveCx = cleanSecret || priorSecret?.apiSecret || "";
    if (!effectiveKey || !effectiveCx) {
      throw new Error(
        "Both Google API Key and Search Engine ID (CX) are required for Google Search."
      );
    }
  } else if (
    params.id !== "custom_api" &&
    params.id !== "opensource_llm" &&
    params.id !== "ollama" &&
    params.id !== "llama_cpp" &&
    !cleanKey &&
    !existing.encryptedSecret
  ) {
    throw new Error(`An API key or token is required to connect ${existing.name}.`);
  }

  const defRecord = DEFAULT_RECORDS.find((d) => d.id === params.id);
  const baselinePerms = existing.connected
    ? existing.permissions
    : defRecord?.permissions ?? existing.permissions;

  // Exchange safety rule: never force-enable trade execution during connect
  const safePerms = {
    ...baselinePerms,
    ...(params.permissions ?? {}),
  };

  const mergedKey = cleanKey || priorSecret?.apiKey || "";
  const mergedSecret = cleanSecret ?? priorSecret?.apiSecret;
  const shouldSaveSecret = Boolean(cleanKey || (cleanSecret && priorSecret?.apiKey));

  const nextRec: StoredIntegrationRecord = {
    ...existing,
    connected: true,
    enabled: true,
    encryptedSecret: shouldSaveSecret
      ? encryptBundle({ apiKey: mergedKey, apiSecret: mergedSecret })
      : existing.encryptedSecret,
    maskedKey: mergedKey ? maskKey(mergedKey) : existing.maskedKey,
    endpointUrl: validatedUrl,
    modelName: params.modelName?.trim() || existing.modelName,
    permissions: safePerms,
    lastTestStatus: "untested",
    lastTestMessage: undefined,
    updatedAt: Date.now(),
  };

  vaultMap.set(params.id, nextRec);
  unrecoverableProviders.delete(params.id);
  saveVaultToDisk();
  recordPluginLog({
    providerId: params.id,
    action: "connect",
    status: "ok",
    message: `${existing.name} configured and saved in encrypted server vault.`,
  });
  return listIntegrations().find((i) => i.id === params.id)!;
}

export function updateIntegrationPermissions(
  id: IntegrationProviderId,
  permissions: Partial<IntegrationPermissions>,
  modelName?: string
): PublicIntegrationView {
  const existing = vaultMap.get(id);
  if (!existing) throw new Error(`Unsupported integration: ${id}`);
  const next: StoredIntegrationRecord = {
    ...existing,
    modelName: modelName?.trim() || existing.modelName,
    permissions: { ...existing.permissions, ...permissions },
    updatedAt: Date.now(),
  };
  vaultMap.set(id, next);
  saveVaultToDisk();
  recordPluginLog({
    providerId: id,
    action: "permissions",
    status: "ok",
    message: `Updated permissions${modelName ? ` & model (${modelName})` : ""} for ${existing.name}.`,
  });
  return listIntegrations().find((i) => i.id === id)!;
}

export function toggleIntegrationEnabled(
  id: IntegrationProviderId,
  enabled: boolean
): PublicIntegrationView {
  const existing = vaultMap.get(id);
  if (!existing) throw new Error(`Unsupported integration: ${id}`);
  vaultMap.set(id, {
    ...existing,
    enabled,
    updatedAt: Date.now(),
  });
  saveVaultToDisk();
  recordPluginLog({
    providerId: id,
    action: enabled ? "enable" : "disable",
    status: "ok",
    message: `${existing.name} ${enabled ? "enabled" : "disabled"}.`,
  });
  return listIntegrations().find((i) => i.id === id)!;
}

export function disconnectIntegration(
  id: IntegrationProviderId
): PublicIntegrationView {
  const existing = vaultMap.get(id);
  if (!existing) throw new Error(`Unsupported integration: ${id}`);
  if (id === "gemini") {
    throw new Error("Server-managed Gemini configuration cannot be deleted; you can toggle it Off instead.");
  }
  const next: StoredIntegrationRecord = {
    ...existing,
    connected: false,
    encryptedSecret: undefined,
    maskedKey: undefined,
    lastTestedAt: undefined,
    lastTestStatus: "untested",
    lastTestMessage: "Disconnected",
    lastLatencyMs: undefined,
    updatedAt: Date.now(),
  };
  vaultMap.set(id, next);
  saveVaultToDisk();
  recordPluginLog({
    providerId: id,
    action: "disconnect",
    status: "ok",
    message: `Disconnected ${existing.name} and cleared vaulted credentials.`,
  });
  return listIntegrations().find((i) => i.id === id)!;
}

async function fetchTimed(
  url: string,
  init: RequestInit = {},
  timeoutMs = 10000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function discoverProviderModels(
  id: IntegrationProviderId
): Promise<{ models: string[]; live: boolean; error?: string }> {
  const rec = vaultMap.get(id);
  if (!rec) throw new Error(`Unsupported integration: ${id}`);
  const secret = getDecryptedSecret(id);

  if (id === "gemini") {
    return {
      models: [
        "gemini-4-hydrogen",
        "gemini-4-neon",
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite-image",
        "gemini-3.5-transcribe",
      ],
      live: Boolean(getGeminiApiKey() || secret?.apiKey),
    };
  }

  if (id === "anthropic") {
    if (!secret?.apiKey) {
      return {
        models: rec.availableModels ?? ["claude-3-7-sonnet-latest", "claude-3-5-sonnet-latest"],
        live: false,
        error: "Connect an Anthropic API key to query live account models.",
      };
    }
    try {
      const resp = await fetchTimed("https://api.anthropic.com/v1/models", {
        headers: {
          "x-api-key": secret.apiKey,
          "anthropic-version": "2023-06-01",
        },
      });
      if (!resp.ok) {
        return {
          models: rec.availableModels ?? [],
          live: false,
          error: `Anthropic returned HTTP ${resp.status}.`,
        };
      }
      const data = (await resp.json()) as { data?: Array<{ id?: string }> };
      const models = (data.data ?? [])
        .map((m) => m.id)
        .filter((x): x is string => Boolean(x))
        .slice(0, 30);
      if (models.length > 0) {
        rec.availableModels = models;
        vaultMap.set(id, rec);
      }
      return { models: models.length > 0 ? models : rec.availableModels ?? [], live: true };
    } catch (err) {
      return {
        models: rec.availableModels ?? [],
        live: false,
        error: err instanceof Error ? err.message : "Failed to fetch Anthropic models.",
      };
    }
  }

  if (id === "ollama") {
    const base = rec.endpointUrl || "http://127.0.0.1:11434";
    try {
      const validated = validateOllamaEndpointUrl(base);
      const tagsUrl = `${validated.toString().replace(/\/+$/, "")}/api/tags`;
      const resp = await fetchTimed(tagsUrl, {}, 5000);
      if (!resp.ok) {
        return {
          models: rec.availableModels ?? ["llama3.2"],
          live: false,
          error: `Ollama daemon returned HTTP ${resp.status}.`,
        };
      }
      const json = (await resp.json()) as { models?: Array<{ name?: string }> };
      const models = (json.models ?? []).map((m) => m.name).filter((x): x is string => Boolean(x));
      if (models.length > 0) {
        rec.availableModels = models;
        vaultMap.set("ollama", rec);
      }
      return {
        models: models.length > 0 ? models : rec.availableModels ?? ["llama3.2"],
        live: true,
      };
    } catch (err) {
      return {
        models: rec.availableModels ?? ["llama3.2"],
        live: false,
        error: err instanceof Error ? err.message : "Local Ollama daemon not reachable at configured endpoint.",
      };
    }
  }

  if (id === "llama_cpp") {
    const base = rec.endpointUrl || "http://127.0.0.1:8080";
    try {
      const validated = validateLocalServiceEndpointUrl(base, "llama.cpp");
      const cleanBase = validated.toString().replace(/\/+$/, "");
      const modelsUrl = cleanBase.endsWith("/v1") ? `${cleanBase}/models` : `${cleanBase}/v1/models`;
      const headers: Record<string, string> = {};
      if (secret?.apiKey) headers.Authorization = `Bearer ${secret.apiKey}`;
      const resp = await fetchTimed(modelsUrl, { headers }, 5000);
      if (!resp.ok) {
        return {
          models: rec.availableModels ?? ["local-gguf"],
          live: false,
          error: `llama.cpp server returned HTTP ${resp.status}.`,
        };
      }
      const json = (await resp.json()) as { data?: Array<{ id?: string }> };
      const models = (json.data ?? []).map((m) => m.id).filter((x): x is string => Boolean(x));
      if (models.length > 0) {
        rec.availableModels = models;
        vaultMap.set("llama_cpp", rec);
      }
      return {
        models: models.length > 0 ? models : rec.availableModels ?? ["local-gguf"],
        live: true,
      };
    } catch (err) {
      return {
        models: rec.availableModels ?? ["local-gguf"],
        live: false,
        error:
          err instanceof Error
            ? err.message
            : "Local llama.cpp server not reachable at configured endpoint.",
      };
    }
  }

  const openAiCompatibleBase: Partial<Record<IntegrationProviderId, string>> = {
    openai: rec.endpointUrl || "https://api.openai.com/v1",
    openrouter: rec.endpointUrl || "https://openrouter.ai/api/v1",
    groq: rec.endpointUrl || "https://api.groq.com/openai/v1",
    mistral: rec.endpointUrl || "https://api.mistral.ai/v1",
    deepseek: rec.endpointUrl || "https://api.deepseek.com/v1",
    opensource_llm: rec.endpointUrl,
  };

  const baseUrl = openAiCompatibleBase[id];
  if (!baseUrl) {
    return { models: rec.availableModels ?? [], live: false };
  }
  if (!secret?.apiKey && id !== "opensource_llm") {
    return {
      models: rec.availableModels ?? [],
      live: false,
      error: `Connect an API key for ${rec.name} to fetch live models.`,
    };
  }

  try {
    const validated = validateExternalEndpointUrl(baseUrl);
    const cleanBase = validated.toString().replace(/\/+$/, "");
    const modelsUrl = cleanBase.endsWith("/models")
      ? cleanBase
      : cleanBase.endsWith("/v1")
      ? `${cleanBase}/models`
      : `${cleanBase}/v1/models`;
    const headers: Record<string, string> = {};
    if (secret?.apiKey) headers.Authorization = `Bearer ${secret.apiKey}`;
    const resp = await fetchTimed(modelsUrl, { headers });
    if (!resp.ok) {
      return {
        models: rec.availableModels ?? [],
        live: false,
        error: `${rec.name} returned HTTP ${resp.status}.`,
      };
    }
    const json = (await resp.json()) as { data?: Array<{ id?: string }> };
    let models = (json.data ?? [])
      .map((m) => m.id)
      .filter((x): x is string => Boolean(x));
    if (id === "openai") {
      const chatOnly = models.filter((m) => /^(gpt-|o1|o3|o4|chatgpt)/i.test(m));
      if (chatOnly.length > 0) models = chatOnly;
    }
    models = models.slice(0, 40);
    if (models.length > 0) {
      rec.availableModels = models;
      vaultMap.set(id, rec);
    }
    return {
      models: models.length > 0 ? models : rec.availableModels ?? [],
      live: true,
    };
  } catch (err) {
    return {
      models: rec.availableModels ?? [],
      live: false,
      error: err instanceof Error ? err.message : "Failed to load models.",
    };
  }
}

export async function testIntegrationConnection(
  id: IntegrationProviderId
): Promise<PublicIntegrationView> {
  const existing = vaultMap.get(id);
  if (!existing) throw new Error(`Unsupported integration: ${id}`);

  const startedAt = Date.now();
  let status: "ok" | "error" = "error";
  let message = "Connection check failed.";
  let discoveredModels = existing.availableModels;

  try {
    if (id === "gemini") {
      const secret = getDecryptedSecret("gemini");
      if (!secret?.apiKey) {
        message = "No GEMINI_API_KEY configured in server environment.";
      } else {
        const ai = getAiClient();
        const interaction = await ai.interactions.create({
          model: "gemini-3.5-flash-lite",
          input: "Reply with the single word OK.",
          store: false,
        });
        if (interaction.output_text?.trim()) {
          status = "ok";
          message = "Verified Google Gemini API connection (Interactions API).";
        } else {
          message = "Gemini responded without output.";
        }
      }
    } else if (id === "anthropic") {
      const secret = getDecryptedSecret("anthropic");
      if (!secret?.apiKey) {
        message = "Anthropic API key is not connected.";
      } else {
        const resp = await fetchTimed("https://api.anthropic.com/v1/models", {
          headers: {
            "x-api-key": secret.apiKey,
            "anthropic-version": "2023-06-01",
          },
        });
        if (resp.ok) {
          const data = (await resp.json()) as { data?: Array<{ id?: string }> };
          const ids = (data.data ?? [])
            .map((m) => m.id)
            .filter((x): x is string => Boolean(x))
            .slice(0, 25);
          if (ids.length > 0) discoveredModels = ids;
          status = "ok";
          message = `Connected to Anthropic Claude (${ids.length || "verified"} models accessible).`;
        } else {
          message = `Anthropic returned HTTP ${resp.status}. Verify API key.`;
        }
      }
    } else if (id === "ollama") {
      const base = existing.endpointUrl || "http://127.0.0.1:11434";
      const validated = validateOllamaEndpointUrl(base);
      const tagsUrl = `${validated.toString().replace(/\/+$/, "")}/api/tags`;
      const resp = await fetchTimed(tagsUrl, {}, 5000);
      if (resp.ok) {
        const json = (await resp.json()) as { models?: Array<{ name?: string }> };
        const ids = (json.models ?? []).map((m) => m.name).filter((x): x is string => Boolean(x));
        if (ids.length > 0) discoveredModels = ids;
        status = "ok";
        message =
          ids.length > 0
            ? `Connected to Ollama (${ids.length} local model(s) ready).`
            : "Ollama daemon reachable; pull a model via `ollama pull llama3.2`.";
      } else {
        message = `Ollama responded HTTP ${resp.status}.`;
      }
    } else if (id === "llama_cpp") {
      const base = existing.endpointUrl || "http://127.0.0.1:8080";
      const validated = validateLocalServiceEndpointUrl(base, "llama.cpp");
      const cleanBase = validated.toString().replace(/\/+$/, "");
      const modelsUrl = cleanBase.endsWith("/v1") ? `${cleanBase}/models` : `${cleanBase}/v1/models`;
      const secret = getDecryptedSecret("llama_cpp");
      const headers: Record<string, string> = {};
      if (secret?.apiKey) headers.Authorization = `Bearer ${secret.apiKey}`;
      const resp = await fetchTimed(modelsUrl, { headers }, 5000);
      if (resp.ok) {
        const json = (await resp.json()) as { data?: Array<{ id?: string }> };
        const ids = (json.data ?? []).map((m) => m.id).filter((x): x is string => Boolean(x));
        if (ids.length > 0) discoveredModels = ids;
        status = "ok";
        message =
          ids.length > 0
            ? `Connected to llama.cpp server (${ids.length} GGUF model(s) loaded).`
            : "llama.cpp server reachable.";
      } else {
        message = `llama.cpp server responded HTTP ${resp.status}.`;
      }
    } else if (
      id === "openai" ||
      id === "openrouter" ||
      id === "groq" ||
      id === "mistral" ||
      id === "deepseek" ||
      id === "opensource_llm"
    ) {
      const secret = getDecryptedSecret(id);
      if (!secret?.apiKey && id !== "opensource_llm") {
        message = `${existing.name} API key is not connected.`;
      } else if (!existing.endpointUrl) {
        message = "HTTPS OpenAI-compatible endpoint URL is required.";
      } else {
        const validated = validateExternalEndpointUrl(existing.endpointUrl);
        const base = validated.toString().replace(/\/+$/, "");
        const modelsUrl = base.endsWith("/models")
          ? base
          : base.endsWith("/v1")
          ? `${base}/models`
          : `${base}/v1/models`;
        const headers: Record<string, string> = {};
        if (secret?.apiKey) headers.Authorization = `Bearer ${secret.apiKey}`;
        const resp = await fetchTimed(modelsUrl, { headers });
        if (resp.ok) {
          const data = (await resp.json()) as { data?: Array<{ id?: string }> };
          const ids = (data.data ?? [])
            .map((m) => m.id)
            .filter((x): x is string => Boolean(x))
            .slice(0, 35);
          if (ids.length > 0) discoveredModels = ids;
          status = "ok";
          message = `Connected to ${existing.name} (${data.data?.length ?? 0} models available).`;
        } else {
          message = `${existing.name} returned HTTP ${resp.status}. Check API key or endpoint.`;
        }
      }
    } else if (id === "elevenlabs") {
      const secret = getDecryptedSecret("elevenlabs");
      if (!secret?.apiKey) {
        message = "ElevenLabs API key is not connected.";
      } else {
        const resp = await fetchTimed("https://api.elevenlabs.io/v1/user", {
          headers: { "xi-api-key": secret.apiKey },
        });
        if (resp.ok) {
          status = "ok";
          message = "Connected to ElevenLabs multilingual voice synthesis API.";
        } else {
          message = `ElevenLabs returned HTTP ${resp.status}. Verify API key.`;
        }
      }
    } else if (id === "deepgram_stt") {
      const secret = getDecryptedSecret("deepgram_stt");
      if (!secret?.apiKey) {
        message = "Deepgram API key is not connected.";
      } else {
        const resp = await fetchTimed("https://api.deepgram.com/v1/projects", {
          headers: { Authorization: `Token ${secret.apiKey}` },
        });
        if (resp.ok) {
          status = "ok";
          message = "Verified Deepgram Speech-to-Text API connection.";
        } else {
          message = `Deepgram returned HTTP ${resp.status}. Verify API key.`;
        }
      }
    } else if (id === "meshy_3d") {
      const secret = getDecryptedSecret("meshy_3d");
      if (!secret?.apiKey) {
        message = "Meshy API key is not connected.";
      } else {
        const resp = await fetchTimed(
          "https://api.meshy.ai/openapi/v2/text-to-3d?page_size=1",
          { headers: { Authorization: `Bearer ${secret.apiKey}` } }
        );
        if (resp.ok) {
          status = "ok";
          message = "Verified Meshy AI 3D generation API connection.";
        } else {
          message =
            resp.status === 429
              ? "Meshy quota exceeded (HTTP 429)."
              : `Meshy API returned HTTP ${resp.status}. Verify API key.`;
        }
      }
    } else if (id === "tripo_3d") {
      const secret = getDecryptedSecret("tripo_3d");
      if (!secret?.apiKey) {
        message = "Tripo3D API key is not connected.";
      } else {
        const resp = await fetchTimed("https://api.tripo3d.ai/v2/openapi/user/balance", {
          headers: { Authorization: `Bearer ${secret.apiKey}` },
        });
        if (resp.ok) {
          status = "ok";
          message = "Verified Tripo3D AI generation API connection.";
        } else {
          message =
            resp.status === 429
              ? "Tripo3D quota exceeded (HTTP 429)."
              : `Tripo3D API returned HTTP ${resp.status}. Verify API key.`;
        }
      }
    } else if (id === "binance") {
      const secret = getDecryptedSecret("binance");
      if (!secret?.apiKey) {
        message = "Binance API key is not connected.";
      } else if (secret.apiSecret) {
        const timestamp = Date.now();
        const query = `timestamp=${timestamp}`;
        const sig = crypto
          .createHmac("sha256", secret.apiSecret)
          .update(query)
          .digest("hex");
        const resp = await fetchTimed(
          `https://api.binance.com/api/v3/account?${query}&signature=${sig}`,
          { headers: { "X-MBX-APIKEY": secret.apiKey } }
        );
        if (resp.ok) {
          status = "ok";
          message = "Authenticated Binance read-only account connection verified.";
        } else {
          const errText = await resp.text();
          message = `Binance HTTP ${resp.status}: ${redactSecrets(errText).slice(0, 120)}`;
        }
      } else {
        const pingRes = await fetchTimed("https://api.binance.com/api/v3/time");
        if (pingRes.ok) {
          status = "ok";
          message =
            "Binance market API reachable (add API Secret for signed read-only balances).";
        } else {
          message = `Binance returned HTTP ${pingRes.status}.`;
        }
      }
    } else if (id === "coinex") {
      const secret = getDecryptedSecret("coinex");
      if (!secret?.apiKey) {
        message = "CoinEx API key is not connected.";
      } else {
        const pingRes = await fetchTimed("https://api.coinex.com/v2/spot/time");
        if (pingRes.ok) {
          status = "ok";
          message = "CoinEx v2 read-only market API verified.";
        } else {
          message = `CoinEx returned HTTP ${pingRes.status}.`;
        }
      }
    } else if (id === "github") {
      const secret = getDecryptedSecret("github");
      if (!secret?.apiKey) {
        message = "GitHub Personal Access Token is not connected.";
      } else {
        const resp = await fetchTimed("https://api.github.com/user", {
          headers: {
            Authorization: `Bearer ${secret.apiKey}`,
            Accept: "application/vnd.github+json",
            "User-Agent": "AETHER-Assistant",
          },
        });
        if (resp.ok) {
          const user = (await resp.json()) as { login?: string };
          status = "ok";
          message = `Authenticated as GitHub user '${user.login ?? "verified"}'.`;
        } else {
          message = `GitHub returned HTTP ${resp.status}.`;
        }
      }
    } else if (id === "gitlab") {
      const secret = getDecryptedSecret("gitlab");
      if (!secret?.apiKey) {
        message = "GitLab Personal Access Token is not connected.";
      } else {
        const base = existing.endpointUrl || "https://gitlab.com/api/v4";
        const resp = await fetchTimed(`${base}/user`, {
          headers: { "PRIVATE-TOKEN": secret.apiKey },
        });
        if (resp.ok) {
          const user = (await resp.json()) as { username?: string };
          status = "ok";
          message = `Authenticated as GitLab user '${user.username ?? "verified"}'.`;
        } else {
          message = `GitLab returned HTTP ${resp.status}.`;
        }
      }
    } else if (id === "tavily_search") {
      const secret = getDecryptedSecret("tavily_search");
      if (!secret?.apiKey) {
        message = "Tavily API key is not connected.";
      } else {
        const resp = await fetchTimed("https://api.tavily.com/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            api_key: secret.apiKey,
            query: "test",
            max_results: 1,
          }),
        });
        status = resp.ok ? "ok" : "error";
        message = resp.ok
          ? "Tavily web search API verified."
          : `Tavily returned HTTP ${resp.status}.`;
      }
    } else if (id === "brave_search") {
      const secret = getDecryptedSecret("brave_search");
      if (!secret?.apiKey) {
        message = "Brave Search API key is not connected.";
      } else {
        const resp = await fetchTimed(
          "https://api.search.brave.com/res/v1/web/search?q=aether&count=1",
          { headers: { "X-Subscription-Token": secret.apiKey } }
        );
        status = resp.ok ? "ok" : "error";
        message = resp.ok
          ? "Brave Search API verified."
          : `Brave Search returned HTTP ${resp.status}.`;
      }
    } else if (id === "google_search") {
      const secret = getDecryptedSecret("google_search");
      if (!secret?.apiKey || !secret.apiSecret) {
        message = "Missing Credentials: Google API Key and Search Engine ID (CX) are required.";
      } else {
        const testUrl = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(
          secret.apiKey
        )}&cx=${encodeURIComponent(secret.apiSecret)}&q=aether&num=1`;
        const resp = await fetchTimed(testUrl, {}, 6000);
        if (resp.ok) {
          status = "ok";
          message = "Official Google Custom Search JSON API verified.";
        } else {
          status = "error";
          let apiErr = "";
          try {
            const errJson = (await resp.json()) as { error?: { message?: string } };
            apiErr = errJson?.error?.message ?? "";
          } catch {
            // Non-JSON body
          }
          const isAuthErr =
            resp.status === 400 ||
            resp.status === 401 ||
            resp.status === 403 ||
            /api key not valid|invalid|cx/i.test(apiErr);
          message = isAuthErr
            ? `Invalid Credentials (HTTP ${resp.status}): ${redactSecrets(apiErr || "Check Google API Key and CX.")}`
            : `Connection Failed: Google Search API returned HTTP ${resp.status}${apiErr ? ` (${redactSecrets(apiErr)})` : ""}.`;
        }
      }
    } else if (id === "todoist_tasks") {
      const secret = getDecryptedSecret("todoist_tasks");
      if (!secret?.apiKey) {
        message = "Todoist API token is not connected.";
      } else {
        const resp = await fetchTimed("https://api.todoist.com/rest/v2/projects", {
          headers: { Authorization: `Bearer ${secret.apiKey}` },
        });
        status = resp.ok ? "ok" : "error";
        message = resp.ok
          ? "Connected to Todoist Tasks workspace."
          : `Todoist returned HTTP ${resp.status}.`;
      }
    } else if (id === "google_calendar" || id === "gmail_api") {
      const secret = getDecryptedSecret(id);
      if (!secret?.apiKey) {
        message = `OAuth access token is required for ${existing.name}.`;
      } else {
        const target =
          id === "google_calendar"
            ? "https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=1"
            : "https://gmail.googleapis.com/gmail/v1/users/me/profile";
        const resp = await fetchTimed(target, {
          headers: { Authorization: `Bearer ${secret.apiKey}` },
        });
        status = resp.ok ? "ok" : "error";
        message = resp.ok
          ? `Connected to ${existing.name}.`
          : `${existing.name} returned HTTP ${resp.status}.`;
      }
    } else if (id === "replit") {
      const secret = getDecryptedSecret("replit");
      if (!secret?.apiKey) {
        message = "Connect API token or endpoint to verify Replit workspace.";
      } else {
        status = "ok";
        message = "Credentials saved in encrypted server vault.";
      }
    } else if (id === "custom_api") {
      if (!existing.endpointUrl) {
        message = "HTTPS Endpoint URL is required.";
      } else {
        const validated = validateExternalEndpointUrl(existing.endpointUrl);
        const secret = getDecryptedSecret("custom_api");
        const headers: Record<string, string> = {};
        if (secret?.apiKey) {
          headers.Authorization = `Bearer ${secret.apiKey}`;
        }
        const resp = await fetchTimed(validated.toString(), { headers });
        status = resp.ok ? "ok" : "error";
        message = `Endpoint responded HTTP ${resp.status}.`;
      }
    }
  } catch (err) {
    message = redactSecrets(
      err instanceof Error ? err.message : "Network connection check failed."
    );
    status = "error";
  }

  const latencyMs = Date.now() - startedAt;
  const nowTs = Date.now();
  const isQuota =
    status === "error" &&
    /quota|resource_exhausted|insufficient_quota|rate limit|http 429/i.test(message);

  vaultMap.set(id, {
    ...existing,
    availableModels: discoveredModels,
    lastTestedAt: nowTs,
    lastConnectedAt: status === "ok" ? nowTs : existing.lastConnectedAt,
    lastTestStatus: status,
    lastTestMessage: message,
    lastLatencyMs: latencyMs,
    quotaNote: isQuota
      ? "Provider reported rate limit or quota exceeded (HTTP 429)."
      : status === "ok"
      ? undefined
      : existing.quotaNote,
    updatedAt: nowTs,
  });
  saveVaultToDisk();

  recordPluginLog({
    providerId: id,
    action: "test_connection",
    status: status === "ok" ? "ok" : "error",
    message,
    latencyMs,
  });

  return listIntegrations().find((i) => i.id === id)!;
}

export async function fetchExchangeReadOnlySummary(
  id: "binance" | "coinex",
  rawSymbol = "BTCUSDT"
): Promise<{
  exchange: "binance" | "coinex";
  readOnly: true;
  symbol: string;
  price?: string;
  priceChangePercent?: string;
  balances?: Array<{ asset: string; free: string; locked: string }>;
  warning?: string;
}> {
  const rec = vaultMap.get(id);
  if (!rec || !rec.enabled || !rec.permissions.readData) {
    recordPluginLog({
      providerId: id,
      action: "exchange_read",
      status: "blocked",
      message: `${id} readData permission is disabled.`,
    });
    throw new Error(`${id} read permission is disabled in Plugin settings.`);
  }

  const symbol = rawSymbol.toUpperCase().replace(/[^A-Z0-9]/g, "") || "BTCUSDT";
  const secret = getDecryptedSecret(id);

  if (id === "binance") {
    const tickerRes = await fetchTimed(
      `https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(symbol)}`
    );
    let price: string | undefined;
    let priceChangePercent: string | undefined;
    if (tickerRes.ok) {
      const t = (await tickerRes.json()) as {
        lastPrice?: string;
        priceChangePercent?: string;
      };
      price = t.lastPrice;
      priceChangePercent = t.priceChangePercent;
    }

    let balances: Array<{ asset: string; free: string; locked: string }> | undefined;
    let warning: string | undefined;
    if (secret?.apiKey && secret.apiSecret) {
      const timestamp = Date.now();
      const query = `timestamp=${timestamp}`;
      const sig = crypto
        .createHmac("sha256", secret.apiSecret)
        .update(query)
        .digest("hex");
      const accRes = await fetchTimed(
        `https://api.binance.com/api/v3/account?${query}&signature=${sig}`,
        { headers: { "X-MBX-APIKEY": secret.apiKey } }
      );
      if (accRes.ok) {
        const acc = (await accRes.json()) as {
          balances?: Array<{ asset: string; free: string; locked: string }>;
        };
        balances = (acc.balances ?? [])
          .filter((b) => Number(b.free) > 0 || Number(b.locked) > 0)
          .slice(0, 20);
      } else {
        warning = `Account balance endpoint returned HTTP ${accRes.status}. Showing public market ticker only.`;
      }
    } else {
      warning = "Connect read-only Binance API Key + Secret to view spot balances.";
    }

    recordPluginLog({
      providerId: "binance",
      action: "exchange_read_summary",
      status: "ok",
      message: `Read-only summary fetched for ${symbol}.`,
    });

    return {
      exchange: "binance",
      readOnly: true,
      symbol,
      price,
      priceChangePercent,
      balances,
      warning,
    };
  }

  // CoinEx public spot ticker
  const tickerRes = await fetchTimed(
    `https://api.coinex.com/v2/spot/ticker?market=${encodeURIComponent(symbol)}`
  );
  let price: string | undefined;
  let priceChangePercent: string | undefined;
  if (tickerRes.ok) {
    const json = (await tickerRes.json()) as {
      data?: Array<{ last?: string; open?: string }>;
    };
    const row = json.data?.[0];
    if (row?.last) {
      price = row.last;
      if (row.open && Number(row.open) > 0) {
        const pct = ((Number(row.last) - Number(row.open)) / Number(row.open)) * 100;
        priceChangePercent = pct.toFixed(2);
      }
    }
  }

  recordPluginLog({
    providerId: "coinex",
    action: "exchange_read_summary",
    status: "ok",
    message: `Read-only market ticker fetched for ${symbol}.`,
  });

  return {
    exchange: "coinex",
    readOnly: true,
    symbol,
    price,
    priceChangePercent,
    warning: secret?.apiKey
      ? "CoinEx public market ticker retrieved in read-only mode."
      : "Showing public market ticker; connect CoinEx credentials for account checks.",
  };
}

export interface IntegrationDependencyReport {
  id: IntegrationProviderId;
  name: string;
  category: IntegrationCategory;
  connected: boolean;
  enabled: boolean;
  dependentFeatures: string[];
  hasOtherConnectedInCategory: boolean;
  safeToUninstall: boolean;
  warnings: string[];
}

export function inspectIntegrationDependencies(
  id: IntegrationProviderId
): IntegrationDependencyReport {
  const rec = vaultMap.get(id);
  if (!rec) throw new Error(`Unsupported integration: ${id}`);

  const all = listIntegrations();
  const othersInCategory = all.filter(
    (item) => item.id !== id && item.category === rec.category && item.connected && item.enabled
  );

  const dependentFeatures: string[] = [];
  const warnings: string[] = [];

  if (rec.category === "ai") {
    dependentFeatures.push("AETHER Brain Chat & Reasoning", "AERIS Companion Replies", "Model Router");
    if (othersInCategory.length === 0 && rec.connected) {
      warnings.push(
        "This is the last connected server/cloud AI provider. Removing it leaves local WebLLM (browser WebGPU) or deterministic offline tools active."
      );
    }
  } else if (rec.category === "voice") {
    dependentFeatures.push("Neural Text-to-Speech (Voice Settings)");
    if (othersInCategory.length === 0 && rec.connected) {
      warnings.push("TTS will fall back to Gemini TTS (if configured) or Browser Speech Synthesis.");
    }
  } else if (rec.category === "research") {
    dependentFeatures.push("OMNINET Live Web Search");
    warnings.push("Public search connectors (Wikipedia, Hacker News, DuckDuckGo, GitHub) remain active.");
  } else if (rec.category === "developer") {
    dependentFeatures.push("MASTER IDE Repository & Git Sync");
  } else if (rec.category === "exchange") {
    dependentFeatures.push("Read-Only Market & Balance Inspector");
  } else if (rec.category === "productivity") {
    dependentFeatures.push("Calendar / Mail / Task Context Connectors");
  }

  if (id === "gemini") {
    warnings.push("Google Gemini is managed by server environment variable GEMINI_API_KEY; disable it via toggle instead of deletion.");
  }

  return {
    id: rec.id,
    name: rec.name,
    category: rec.category,
    connected: Boolean(rec.connected || ENV_KEY_LOOKUP[id]?.()),
    enabled: rec.enabled,
    dependentFeatures,
    hasOtherConnectedInCategory: othersInCategory.length > 0,
    safeToUninstall: id !== "gemini",
    warnings,
  };
}

const integrationCleanupHooks = new Map<IntegrationProviderId, Set<() => void>>();

export function registerIntegrationCleanupHook(
  id: IntegrationProviderId,
  callback: () => void
): () => void {
  let set = integrationCleanupHooks.get(id);
  if (!set) {
    set = new Set();
    integrationCleanupHooks.set(id, set);
  }
  set.add(callback);
  return () => {
    set?.delete(callback);
  };
}

export function uninstallIntegrationCompletely(id: IntegrationProviderId): {
  integration: PublicIntegrationView;
  dependencyReport: IntegrationDependencyReport;
  clearedLogs: number;
  hooksTriggered: number;
  permissionsRevoked: boolean;
  preservedUserData: boolean;
} {
  const existing = vaultMap.get(id);
  if (!existing) throw new Error(`Unsupported integration: ${id}`);
  if (id === "gemini") {
    throw new Error("Server-managed Gemini configuration cannot be uninstalled; toggle it Off instead.");
  }

  const dependencyReport = inspectIntegrationDependencies(id);
  const def = DEFAULT_RECORDS.find((d) => d.id === id);

  // Remove provider-specific plugin logs & temporary cached discovery state
  let clearedLogs = 0;
  for (let i = pluginLogs.length - 1; i >= 0; i--) {
    if (pluginLogs[i].providerId === id) {
      pluginLogs.splice(i, 1);
      clearedLogs++;
    }
  }

  // Trigger registered runtime cleanup hooks (telemetry, cached models, listeners)
  let hooksTriggered = 0;
  const hooks = integrationCleanupHooks.get(id);
  if (hooks) {
    for (const cb of hooks) {
      try {
        cb();
        hooksTriggered++;
      } catch {
        // Non-fatal hook cleanup error
      }
    }
  }

  const resetRecord: StoredIntegrationRecord = {
    ...(def ?? existing),
    connected: false,
    enabled: false,
    encryptedSecret: undefined,
    maskedKey: undefined,
    endpointUrl: def?.endpointUrl,
    modelName: def?.modelName,
    availableModels: def?.availableModels ? [...def.availableModels] : undefined,
    permissions: { readData: false, generateContent: false, executeActions: false },
    lastTestedAt: undefined,
    lastTestStatus: "untested",
    lastTestMessage: "Uninstalled cleanly (permissions revoked, logs cleared, user data preserved).",
    lastLatencyMs: undefined,
    usageCount: 0,
    updatedAt: Date.now(),
  };

  vaultMap.set(id, resetRecord);
  saveVaultToDisk();

  recordPluginLog({
    providerId: id,
    action: "uninstall",
    status: "ok",
    message: `Completely removed ${existing.name} credentials, revoked permissions, and cleared ${clearedLogs} log(s); unrelated user data preserved.`,
  });

  return {
    integration: listIntegrations().find((i) => i.id === id)!,
    dependencyReport,
    clearedLogs,
    hooksTriggered,
    permissionsRevoked: true,
    preservedUserData: true,
  };
}

const PROVIDER_ENV_VAR_NAMES: Partial<Record<IntegrationProviderId, string[]>> = {
  gemini: ["GEMINI_API_KEY"],
  openai: ["OPENAI_API_KEY"],
  anthropic: ["ANTHROPIC_API_KEY"],
  openrouter: ["OPENROUTER_API_KEY"],
  groq: ["GROQ_API_KEY"],
  mistral: ["MISTRAL_API_KEY"],
  deepseek: ["DEEPSEEK_API_KEY"],
  ollama: ["OLLAMA_BASE_URL"],
  llama_cpp: ["LLAMA_CPP_BASE_URL"],
  elevenlabs: ["ELEVENLABS_API_KEY"],
  deepgram_stt: ["DEEPGRAM_API_KEY"],
  meshy_3d: ["MESHY_API_KEY"],
  tripo_3d: ["TRIPO_API_KEY"],
  tavily_search: ["TAVILY_API_KEY"],
  brave_search: ["BRAVE_SEARCH_API_KEY"],
  google_search: ["GOOGLE_SEARCH_API_KEY", "GOOGLE_SEARCH_CX"],
};

export interface PortableProviderConfigEntry {
  id: IntegrationProviderId;
  enabled: boolean;
  modelName?: string;
  endpointUrl?: string;
  permissions: IntegrationPermissions;
  requiredEnvVars: string[];
}

export interface PortableApiConfigFile {
  schemaVersion: 1;
  app: "AETHER+AERIS";
  secretsIncluded: false;
  exportedAt: string;
  operatingMode?: "auto" | "online" | "offline";
  providers: PortableProviderConfigEntry[];
}

export interface IntegrationPortabilityStatus {
  gemini: {
    configured: boolean;
    source: "env";
    envVar: "GEMINI_API_KEY";
    enabled: boolean;
    modelName?: string;
    lastTestStatus?: "ok" | "error" | "untested";
    lastLatencyMs?: number;
  };
  vault: {
    keySource: VaultKeySource;
    usesPersistentEnvSecret: boolean;
    encryptedProviderCount: number;
    unrecoverableProviders: IntegrationProviderId[];
    warning?: string;
  };
  untestedOrFailingVaultProviders: Array<{
    id: IntegrationProviderId;
    name: string;
    source: "env" | "vault";
    lastTestStatus?: "ok" | "error" | "untested";
    maskedKey?: string;
    statusDetail?: string;
  }>;
  persistsAutomatically: string[];
  requiresEnvSetup: Array<{
    envVar: string;
    required: boolean;
    configured: boolean;
    purpose: string;
  }>;
  recoverySteps: string[];
}

export function exportPortableApiConfig(
  operatingMode?: "auto" | "online" | "offline"
): PortableApiConfigFile {
  const providers: PortableProviderConfigEntry[] = [...vaultMap.values()].map((rec) => ({
    id: rec.id,
    enabled: rec.enabled,
    modelName: rec.modelName,
    endpointUrl: rec.endpointUrl,
    permissions: { ...rec.permissions },
    requiredEnvVars: PROVIDER_ENV_VAR_NAMES[rec.id] ?? [],
  }));
  return {
    schemaVersion: 1,
    app: "AETHER+AERIS",
    secretsIncluded: false,
    exportedAt: new Date().toISOString(),
    operatingMode,
    providers,
  };
}

export function restorePortableApiConfig(
  input: unknown
): {
  restoredCount: number;
  skippedCount: number;
  warnings: string[];
  missingEnvProviders: Array<{ id: IntegrationProviderId; requiredEnvVars: string[] }>;
} {
  if (!input || typeof input !== "object") {
    throw new Error("Portable config payload must be a JSON object.");
  }
  const obj = input as Partial<PortableApiConfigFile>;
  if (!Array.isArray(obj.providers)) {
    throw new Error("Portable config JSON is missing the 'providers' array.");
  }

  let restoredCount = 0;
  let skippedCount = 0;
  const warnings: string[] = [];

  for (const entry of obj.providers) {
    if (!entry || typeof entry !== "object" || typeof entry.id !== "string") {
      skippedCount += 1;
      continue;
    }
    const existing = vaultMap.get(entry.id as IntegrationProviderId);
    if (!existing) {
      skippedCount += 1;
      warnings.push(`Skipped unknown provider id: ${entry.id}`);
      continue;
    }

    let safeEndpoint = existing.endpointUrl;
    if (typeof entry.endpointUrl === "string" && entry.endpointUrl.trim()) {
      try {
        safeEndpoint =
          existing.id === "ollama" || existing.id === "llama_cpp"
            ? validateLocalServiceEndpointUrl(
                entry.endpointUrl,
                existing.id === "llama_cpp" ? "llama.cpp" : "Ollama"
              )
                .toString()
                .replace(/\/+$/, "")
            : validateExternalEndpointUrl(entry.endpointUrl).toString().replace(/\/+$/, "");
      } catch (err) {
        warnings.push(
          `Kept existing endpoint for ${existing.name}: ${
            err instanceof Error ? err.message : "Invalid endpoint URL"
          }`
        );
      }
    }

    const perms = entry.permissions ?? existing.permissions;
    const nextRec: StoredIntegrationRecord = {
      ...existing,
      enabled: typeof entry.enabled === "boolean" ? entry.enabled : existing.enabled,
      modelName:
        typeof entry.modelName === "string" && entry.modelName.trim()
          ? entry.modelName.trim().slice(0, 120)
          : existing.modelName,
      endpointUrl: safeEndpoint,
      permissions: {
        readData:
          typeof perms.readData === "boolean" ? perms.readData : existing.permissions.readData,
        generateContent:
          typeof perms.generateContent === "boolean"
            ? perms.generateContent
            : existing.permissions.generateContent,
        executeActions:
          typeof perms.executeActions === "boolean"
            ? perms.executeActions
            : existing.permissions.executeActions,
      },
      // Never overwrite or clear existing encrypted secrets or connection state
      updatedAt: Date.now(),
    };
    vaultMap.set(existing.id, nextRec);
    restoredCount += 1;
  }

  saveVaultToDisk();
  recordPluginLog({
    providerId: "gemini",
    action: "portable_config_restore",
    status: "ok",
    message: `Restored non-secret configuration for ${restoredCount} provider(s); existing secrets preserved untouched.`,
  });

  const allViews = listIntegrations();
  const missingEnvProviders = allViews
    .filter((v) => v.enabled && !v.connected && (PROVIDER_ENV_VAR_NAMES[v.id]?.length ?? 0) > 0)
    .map((v) => ({
      id: v.id,
      requiredEnvVars: PROVIDER_ENV_VAR_NAMES[v.id] ?? [],
    }));

  return { restoredCount, skippedCount, warnings, missingEnvProviders };
}

export function getIntegrationPortabilityStatus(): IntegrationPortabilityStatus {
  const all = listIntegrations();
  const geminiView = all.find((i) => i.id === "gemini");
  const encryptedProviderCount = [...vaultMap.values()].filter(
    (rec) => rec.id !== "gemini" && Boolean(rec.encryptedSecret)
  ).length;
  const unrecoverable = [...unrecoverableProviders];

  let vaultWarning: string | undefined;
  if (unrecoverable.length > 0) {
    vaultWarning = `${unrecoverable.length} encrypted provider(s) (${unrecoverable.join(", ")}) could not be decrypted with the current vault key. Restore the original AETHER_VAULT_SECRET or reconnect them securely.`;
  } else if (vaultKeySource === "local_file" && encryptedProviderCount > 0) {
    vaultWarning =
      "Third-party vault keys are encrypted using a local .vault-key file. Set AETHER_VAULT_SECRET in your environment so encrypted credentials stay decryptable across migrations.";
  } else if (vaultKeySource === "ephemeral_memory" && encryptedProviderCount > 0) {
    vaultWarning =
      "Vault is using an in-memory key because .aether-data is not writable. Set AETHER_VAULT_SECRET so credentials survive restarts.";
  }

  const untestedOrFailingVaultProviders = all
    .filter(
      (i) =>
        i.id !== "gemini" &&
        i.connected &&
        i.enabled &&
        (i.lastTestStatus === "error" || i.lastTestStatus === "untested")
    )
    .map((i) => ({
      id: i.id,
      name: i.name,
      source: i.managedByServer ? ("env" as const) : ("vault" as const),
      lastTestStatus: i.lastTestStatus,
      maskedKey: i.maskedKey,
      statusDetail: i.statusDetail,
    }));

  const envChecklist = [
    {
      envVar: "GEMINI_API_KEY",
      required: true,
      configured: Boolean(getGeminiApiKey()),
      purpose: "Powers Gemini chat, voice personas, streaming TTS, Live Voice, image/3D AI.",
    },
    {
      envVar: "AETHER_VAULT_SECRET",
      required: false,
      configured: vaultKeySource === "env",
      purpose: "Keeps third-party encrypted vault keys readable across deploys & container rebuilds.",
    },
    {
      envVar: "OPENAI_API_KEY",
      required: false,
      configured: Boolean(process.env.OPENAI_API_KEY?.trim()),
      purpose: "Optional OpenAI / ChatGPT fallback provider (prefer env var over local vault).",
    },
    {
      envVar: "ANTHROPIC_API_KEY",
      required: false,
      configured: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
      purpose: "Optional Anthropic Claude provider.",
    },
    {
      envVar: "ELEVENLABS_API_KEY",
      required: false,
      configured: Boolean(process.env.ELEVENLABS_API_KEY?.trim()),
      purpose: "Optional ElevenLabs voice synthesis.",
    },
  ];

  return {
    gemini: {
      configured: Boolean(getGeminiApiKey()),
      source: "env",
      envVar: "GEMINI_API_KEY",
      enabled: geminiView?.enabled ?? true,
      modelName: geminiView?.modelName,
      lastTestStatus: geminiView?.lastTestStatus,
      lastLatencyMs: geminiView?.lastLatencyMs,
    },
    vault: {
      keySource: vaultKeySource,
      usesPersistentEnvSecret: vaultKeySource === "env",
      encryptedProviderCount,
      unrecoverableProviders: unrecoverable,
      warning: vaultWarning,
    },
    untestedOrFailingVaultProviders,
    persistsAutomatically: [
      "Backend API wiring (Gemini, Live Voice, Streaming TTS, Model Router, Integrations Vault)",
      "Zero-secret config structure (enabled flags, model names, endpoints, permissions)",
      "Public Firebase client config (firebase-applet-config.json) & Firestore security rules",
      "Signed-in user profile, memory, conversations & character voice settings (Firestore sync)",
      "Git safety rules (.gitignore excludes .env*, .aether-data/, .aether-vault/, *.key, *.db)",
    ],
    requiresEnvSetup: envChecklist,
    recoverySteps: [
      "1. In a new environment (GitHub clone, ZIP import, or new deploy), copy .env.example to .env or open platform Settings -> Secrets.",
      "2. Set GEMINI_API_KEY securely on the backend (never paste keys into frontend code or commit .env to GitHub).",
      "3. Optionally set AETHER_VAULT_SECRET if migrating third-party encrypted vault keys.",
      "4. Import your exported aether-api-config.json here to restore non-secret model, endpoint & permission choices.",
      "5. Click 'Test All' to verify live API connectivity.",
    ],
  };
}


