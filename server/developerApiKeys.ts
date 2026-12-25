import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type DeveloperApiPermission =
  | "chat"
  | "reasoning"
  | "knowledge_search"
  | "memory_access"
  | "image_generate"
  | "voice_tts"
  | "web_search"
  | "three_d_generate"
  | "file_access";

export const ALL_DEVELOPER_API_PERMISSIONS: ReadonlyArray<{
  id: DeveloperApiPermission;
  label: string;
  description: string;
  defaultEnabled: boolean;
  sensitive?: boolean;
  endpointNote?: string;
}> = [
  {
    id: "chat",
    label: "Chat / AI Responses",
    description: "Send prompts to the shared AETHER Central Intelligence Core.",
    defaultEnabled: true,
    endpointNote: "POST /api/v1/chat",
  },
  {
    id: "reasoning",
    label: "AETHER Reasoning",
    description: "Enable deeper multi-step reasoning turns.",
    defaultEnabled: false,
    endpointNote: "POST /api/v1/reason",
  },
  {
    id: "knowledge_search",
    label: "Knowledge Search",
    description: "Query indexed AETHER knowledge base entries.",
    defaultEnabled: false,
    endpointNote: "POST /api/v1/search",
  },
  {
    id: "web_search",
    label: "Web Search",
    description: "Run live cited web research queries.",
    defaultEnabled: false,
    endpointNote: "POST /api/v1/search",
  },
  {
    id: "memory_access",
    label: "Memory Access",
    description: "Explicit opt-in only. Allows reading provided conversational context hints.",
    defaultEnabled: false,
    sensitive: true,
    endpointNote: "Scoped on POST /api/v1/chat",
  },
  {
    id: "image_generate",
    label: "Image Generation",
    description: "Generate images through configured AETHER image engines.",
    defaultEnabled: false,
    endpointNote: "POST /api/v1/images/generate",
  },
  {
    id: "voice_tts",
    label: "Voice / TTS",
    description: "Synthesize speech using AETHER's universal voice engine.",
    defaultEnabled: false,
    endpointNote: "POST /api/v1/voice",
  },
  {
    id: "three_d_generate",
    label: "3D Generation",
    description: "Reserved permission (no standalone external REST endpoint in v1).",
    defaultEnabled: false,
    endpointNote: "Not exposed in v1",
  },
  {
    id: "file_access",
    label: "File Access",
    description: "Restricted optional scope (no unrestricted file endpoint in v1).",
    defaultEnabled: false,
    sensitive: true,
    endpointNote: "Restricted / not exposed in v1",
  },
];

export type DeveloperApiStoredStatus = "active" | "disabled" | "revoked";
export type DeveloperApiEffectiveStatus = "active" | "disabled" | "revoked" | "expired";
export type DeveloperApiExpiryPreset = "7d" | "30d" | "90d" | "1y" | "never";

interface StoredDeveloperApiKey {
  id: string;
  name: string;
  description: string;
  appName: string;
  keyPrefix: string;
  salt: string;
  keyHash: string;
  permissions: DeveloperApiPermission[];
  permissionRulesText?: string;
  rateLimitPerMinute: number;
  status: DeveloperApiStoredStatus;
  expiresAt: number | null;
  createdAt: number;
  updatedAt: number;
  regeneratedAt?: number;
  revokedAt?: number;
  lastUsedAt?: number;
  requestCount: number;
}

export interface PublicDeveloperApiKey {
  id: string;
  name: string;
  description: string;
  appName: string;
  keyPrefix: string;
  permissions: DeveloperApiPermission[];
  permissionRulesText?: string;
  rateLimitPerMinute: number;
  status: DeveloperApiEffectiveStatus;
  storedStatus: DeveloperApiStoredStatus;
  expiresAt: number | null;
  createdAt: number;
  updatedAt: number;
  regeneratedAt?: number;
  revokedAt?: number;
  lastUsedAt?: number;
  requestCount: number;
  remainingInCurrentWindow: number;
}

export interface DeveloperApiAuditEntry {
  id: string;
  keyId: string;
  keyName: string;
  appName: string;
  method: string;
  endpoint: string;
  statusCode: number;
  latencyMs: number;
  outcome: "ok" | "denied" | "error" | "rate_limited";
  errorCode?: string;
  timestamp: number;
}

const VALID_PERM_SET = new Set<DeveloperApiPermission>(
  ALL_DEVELOPER_API_PERMISSIONS.map((p) => p.id)
);

const DATA_DIR = process.env.AETHER_DATA_DIR?.trim()
  ? path.resolve(process.env.AETHER_DATA_DIR.trim())
  : path.resolve(process.cwd(), ".aether-data");
const STORE_FILE = path.join(DATA_DIR, "developer-api-keys.json");
const AUDIT_FILE = path.join(DATA_DIR, "developer-api-audit.json");

const MAX_AUDIT_ENTRIES = 250;
const keysMap = new Map<string, StoredDeveloperApiKey>();
let auditLog: DeveloperApiAuditEntry[] = [];
const rateWindows = new Map<string, number[]>();

function loadStore(): void {
  try {
    if (fs.existsSync(STORE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_FILE, "utf8")) as {
        keys?: StoredDeveloperApiKey[];
      };
      if (Array.isArray(parsed.keys)) {
        for (const item of parsed.keys) {
          if (item && typeof item.id === "string" && typeof item.keyHash === "string") {
            keysMap.set(item.id, item);
          }
        }
      }
    }
  } catch {
    // Start clean if file is missing or unreadable
  }
  try {
    if (fs.existsSync(AUDIT_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(AUDIT_FILE, "utf8")) as {
        entries?: DeveloperApiAuditEntry[];
      };
      if (Array.isArray(parsed.entries)) {
        auditLog = parsed.entries.slice(0, MAX_AUDIT_ENTRIES);
      }
    }
  } catch {
    auditLog = [];
  }
}

function saveStore(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(
      STORE_FILE,
      JSON.stringify({ keys: [...keysMap.values()] }, null, 2),
      { encoding: "utf8", mode: 0o600 }
    );
  } catch {
    // Non-fatal on read-only fs
  }
}

function saveAudit(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(
      AUDIT_FILE,
      JSON.stringify({ entries: auditLog.slice(0, MAX_AUDIT_ENTRIES) }, null, 2),
      { encoding: "utf8", mode: 0o600 }
    );
  } catch {
    // Non-fatal on read-only fs
  }
}

loadStore();

function hashSecret(rawKey: string, saltHex: string): string {
  return crypto.scryptSync(rawKey, Buffer.from(saltHex, "hex"), 32).toString("hex");
}

function generateRawApiKey(): {
  rawKey: string;
  keyPrefix: string;
  salt: string;
  keyHash: string;
} {
  const token = crypto.randomBytes(28).toString("base64url");
  const rawKey = `aether_sk_${token}`;
  const keyPrefix = `${rawKey.slice(0, 14)}...${rawKey.slice(-4)}`;
  const salt = crypto.randomBytes(16).toString("hex");
  const keyHash = hashSecret(rawKey, salt);
  return { rawKey, keyPrefix, salt, keyHash };
}

function computeEffectiveStatus(item: StoredDeveloperApiKey): DeveloperApiEffectiveStatus {
  if (item.status === "revoked") return "revoked";
  if (item.status === "disabled") return "disabled";
  if (item.expiresAt !== null && Date.now() >= item.expiresAt) return "expired";
  return "active";
}

function getRemainingInWindow(keyId: string, limitPerMinute: number): number {
  const now = Date.now();
  const cutoff = now - 60_000;
  const list = (rateWindows.get(keyId) ?? []).filter((ts) => ts > cutoff);
  return Math.max(0, limitPerMinute - list.length);
}

function toPublicView(item: StoredDeveloperApiKey): PublicDeveloperApiKey {
  return {
    id: item.id,
    name: item.name,
    description: item.description,
    appName: item.appName,
    keyPrefix: item.keyPrefix,
    permissions: [...item.permissions],
    permissionRulesText: item.permissionRulesText,
    rateLimitPerMinute: item.rateLimitPerMinute,
    status: computeEffectiveStatus(item),
    storedStatus: item.status,
    expiresAt: item.expiresAt,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    regeneratedAt: item.regeneratedAt,
    revokedAt: item.revokedAt,
    lastUsedAt: item.lastUsedAt,
    requestCount: item.requestCount,
    remainingInCurrentWindow: getRemainingInWindow(item.id, item.rateLimitPerMinute),
  };
}

function computeExpiryTimestamp(preset: DeveloperApiExpiryPreset | undefined): number | null {
  const now = Date.now();
  switch (preset) {
    case "7d":
      return now + 7 * 24 * 60 * 60 * 1000;
    case "30d":
      return now + 30 * 24 * 60 * 60 * 1000;
    case "90d":
      return now + 90 * 24 * 60 * 60 * 1000;
    case "1y":
      return now + 365 * 24 * 60 * 60 * 1000;
    case "never":
    default:
      return null;
  }
}

const MANUAL_PERMISSION_ALIASES: ReadonlyArray<[RegExp, DeveloperApiPermission]> = [
  [/^(chat|ai\s*chat|chat\s*\/?\s*ai\s*responses?|responses?|conversation)$/, "chat"],
  [/^(reasoning|reason|aether\s*reasoning|deep\s*thinking|thinking)$/, "reasoning"],
  [/^(knowledge\s*search|knowledge|knowledge_search|kb|rag|docs)$/, "knowledge_search"],
  [/^(web\s*search|web|web_search|search|internet\s*search)$/, "web_search"],
  [/^(memory\s*access|memory|memory_access|context\s*memory)$/, "memory_access"],
  [/^(image\s*generation|image\s*generate|image_generate|images?|image\s*gen)$/, "image_generate"],
  [/^(voice|voice\s*\/?\s*tts|tts|voice_tts|speech|audio\s*tts)$/, "voice_tts"],
  [/^(3d\s*generation|3d\s*generate|three_d_generate|3d|three\s*d)$/, "three_d_generate"],
  [/^(file\s*access|files?|file_access|storage|file\s*read)$/, "file_access"],
];

function resolvePermissionAlias(rawName: string): DeveloperApiPermission | null {
  const normalized = rawName.trim().toLowerCase().replace(/[\s_-]+/g, " ");
  for (const [pattern, perm] of MANUAL_PERMISSION_ALIASES) {
    if (pattern.test(normalized)) return perm;
  }
  const underscored = rawName.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (VALID_PERM_SET.has(underscored as DeveloperApiPermission)) {
    return underscored as DeveloperApiPermission;
  }
  return null;
}

export function parseManualPermissions(rawText: string): {
  allowed: DeveloperApiPermission[];
  denied: DeveloperApiPermission[];
  invalidLines: string[];
  cleanedText: string;
} {
  const lines = rawText
    .replace(/\r\n/g, "\n")
    .split(/\n|;/)
    .map((line) => line.trim().replace(/^[-*•]\s*/, "").trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));

  const decisions = new Map<DeveloperApiPermission, boolean>();
  const invalidLines: string[] = [];

  for (const line of lines) {
    const colonMatch = line.match(/^([^:=]+?)\s*[:=]\s*(.+)$/);
    let targetRaw = "";
    let actionRaw = "";

    if (colonMatch) {
      targetRaw = colonMatch[1].trim();
      actionRaw = colonMatch[2].trim().toLowerCase();
    } else {
      const prefixMatch = line.match(/^(allow|grant|enable|permit|deny|block|disable|disallow|no)\s+(.+)$/i);
      if (prefixMatch) {
        actionRaw = prefixMatch[1].trim().toLowerCase();
        targetRaw = prefixMatch[2].trim();
      } else {
        targetRaw = line;
        actionRaw = "allow";
      }
    }

    const perm = resolvePermissionAlias(targetRaw);
    if (!perm) {
      invalidLines.push(line);
      continue;
    }

    if (/^(allow|allowed|grant|granted|enable|enabled|permit|yes|true|on|1)$/.test(actionRaw)) {
      decisions.set(perm, true);
    } else if (/^(deny|denied|block|blocked|disable|disabled|disallow|no|false|off|0|none)$/.test(actionRaw)) {
      decisions.set(perm, false);
    } else {
      invalidLines.push(line);
    }
  }

  const allowed: DeveloperApiPermission[] = [];
  const denied: DeveloperApiPermission[] = [];
  for (const def of ALL_DEVELOPER_API_PERMISSIONS) {
    if (decisions.get(def.id) === true) {
      allowed.push(def.id);
    } else {
      denied.push(def.id);
    }
  }

  return {
    allowed,
    denied,
    invalidLines,
    cleanedText: lines.join("\n").slice(0, 1200),
  };
}

function sanitizePermissions(input?: unknown): DeveloperApiPermission[] {
  if (!Array.isArray(input) || input.length === 0) {
    return ["chat"];
  }
  const filtered = new Set<DeveloperApiPermission>();
  for (const p of input) {
    if (typeof p === "string" && VALID_PERM_SET.has(p as DeveloperApiPermission)) {
      filtered.add(p as DeveloperApiPermission);
    }
  }
  return filtered.size > 0 ? [...filtered] : ["chat"];
}

export function createDeveloperApiKey(params: {
  name: string;
  description?: string;
  appName?: string;
  permissions?: DeveloperApiPermission[];
  manualPermissions?: string;
  expiryPreset?: DeveloperApiExpiryPreset;
  rateLimitPerMinute?: number;
}): { credential: PublicDeveloperApiKey; rawKey: string } {
  const cleanName = params.name.trim();
  if (!cleanName || cleanName.length > 80) {
    throw new Error("API Name is required (1-80 characters).");
  }
  const cleanApp = (params.appName ?? "").trim().slice(0, 80) || cleanName;
  const cleanDesc = (params.description ?? "").trim().slice(0, 280);

  let perms: DeveloperApiPermission[];
  let permissionRulesText: string | undefined;

  if (typeof params.manualPermissions === "string") {
    const parsed = parseManualPermissions(params.manualPermissions);
    if (parsed.invalidLines.length > 0) {
      throw new Error(
        `Unrecognized permission rule: "${parsed.invalidLines[0]}". Use e.g. "Chat: Allow" or "Voice: Deny".`
      );
    }
    perms = parsed.allowed;
    permissionRulesText = parsed.cleanedText;
  } else {
    perms = sanitizePermissions(params.permissions);
  }

  const rateLimit = Math.min(
    Math.max(Math.round(Number(params.rateLimitPerMinute) || 60), 5),
    300
  );
  const now = Date.now();
  const { rawKey, keyPrefix, salt, keyHash } = generateRawApiKey();
  const id = `akey_${crypto.randomBytes(8).toString("hex")}`;

  const record: StoredDeveloperApiKey = {
    id,
    name: cleanName,
    description: cleanDesc,
    appName: cleanApp,
    keyPrefix,
    salt,
    keyHash,
    permissions: perms,
    permissionRulesText,
    rateLimitPerMinute: rateLimit,
    status: "active",
    expiresAt: computeExpiryTimestamp(params.expiryPreset),
    createdAt: now,
    updatedAt: now,
    requestCount: 0,
  };
  keysMap.set(id, record);
  saveStore();

  recordDeveloperApiAudit({
    keyId: id,
    keyName: cleanName,
    appName: cleanApp,
    method: "SYSTEM",
    endpoint: "key.created",
    statusCode: 201,
    latencyMs: 0,
    outcome: "ok",
  });

  return { credential: toPublicView(record), rawKey };
}

export function listDeveloperApiKeys(): PublicDeveloperApiKey[] {
  return [...keysMap.values()]
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(toPublicView);
}

export function getDeveloperApiKeyPublic(id: string): PublicDeveloperApiKey | null {
  const item = keysMap.get(id);
  return item ? toPublicView(item) : null;
}

export function regenerateDeveloperApiKey(id: string): {
  credential: PublicDeveloperApiKey;
  rawKey: string;
} {
  const existing = keysMap.get(id);
  if (!existing) throw new Error("API credential not found.");
  if (existing.status === "revoked") {
    throw new Error("Revoked API keys cannot be regenerated. Create a new API key instead.");
  }
  const now = Date.now();
  const { rawKey, keyPrefix, salt, keyHash } = generateRawApiKey();
  const updated: StoredDeveloperApiKey = {
    ...existing,
    keyPrefix,
    salt,
    keyHash,
    regeneratedAt: now,
    updatedAt: now,
  };
  keysMap.set(id, updated);
  rateWindows.delete(id);
  saveStore();

  recordDeveloperApiAudit({
    keyId: id,
    keyName: updated.name,
    appName: updated.appName,
    method: "SYSTEM",
    endpoint: "key.regenerated",
    statusCode: 200,
    latencyMs: 0,
    outcome: "ok",
  });

  return { credential: toPublicView(updated), rawKey };
}

export function toggleDeveloperApiKey(id: string, enabled: boolean): PublicDeveloperApiKey {
  const existing = keysMap.get(id);
  if (!existing) throw new Error("API credential not found.");
  if (existing.status === "revoked") {
    throw new Error("Revoked API keys cannot be re-enabled.");
  }
  const updated: StoredDeveloperApiKey = {
    ...existing,
    status: enabled ? "active" : "disabled",
    updatedAt: Date.now(),
  };
  keysMap.set(id, updated);
  saveStore();

  recordDeveloperApiAudit({
    keyId: id,
    keyName: updated.name,
    appName: updated.appName,
    method: "SYSTEM",
    endpoint: enabled ? "key.enabled" : "key.disabled",
    statusCode: 200,
    latencyMs: 0,
    outcome: "ok",
  });

  return toPublicView(updated);
}

export function revokeDeveloperApiKey(id: string): PublicDeveloperApiKey {
  const existing = keysMap.get(id);
  if (!existing) throw new Error("API credential not found.");
  const now = Date.now();
  const updated: StoredDeveloperApiKey = {
    ...existing,
    status: "revoked",
    revokedAt: now,
    updatedAt: now,
  };
  keysMap.set(id, updated);
  rateWindows.delete(id);
  saveStore();

  recordDeveloperApiAudit({
    keyId: id,
    keyName: updated.name,
    appName: updated.appName,
    method: "SYSTEM",
    endpoint: "key.revoked",
    statusCode: 200,
    latencyMs: 0,
    outcome: "ok",
  });

  return toPublicView(updated);
}

export function updateDeveloperApiKeyPermissions(params: {
  id: string;
  mode: "add" | "remove" | "set";
  permissions: DeveloperApiPermission[];
  rateLimitPerMinute?: number;
}): {
  credential: PublicDeveloperApiKey;
  added: DeveloperApiPermission[];
  removed: DeveloperApiPermission[];
} {
  const existing = keysMap.get(params.id);
  if (!existing) throw new Error("API credential not found.");
  if (existing.status === "revoked") {
    throw new Error("Revoked API keys cannot be modified.");
  }

  const validRequested = new Set<DeveloperApiPermission>();
  for (const p of params.permissions) {
    if (typeof p === "string" && VALID_PERM_SET.has(p as DeveloperApiPermission)) {
      validRequested.add(p as DeveloperApiPermission);
    }
  }

  const before = new Set<DeveloperApiPermission>(existing.permissions);
  const after = new Set<DeveloperApiPermission>(params.mode === "set" ? [] : existing.permissions);

  if (params.mode === "set") {
    for (const p of validRequested) after.add(p);
  } else if (params.mode === "add") {
    for (const p of validRequested) after.add(p);
  } else if (params.mode === "remove") {
    for (const p of validRequested) after.delete(p);
  }

  const orderedAfter = ALL_DEVELOPER_API_PERMISSIONS.map((d) => d.id).filter((id) =>
    after.has(id)
  );
  const added = orderedAfter.filter((id) => !before.has(id));
  const removed = [...before].filter((id) => !after.has(id));

  const nextRateLimit =
    typeof params.rateLimitPerMinute === "number" && Number.isFinite(params.rateLimitPerMinute)
      ? Math.min(Math.max(Math.round(params.rateLimitPerMinute), 5), 300)
      : existing.rateLimitPerMinute;

  const updated: StoredDeveloperApiKey = {
    ...existing,
    permissions: orderedAfter,
    permissionRulesText: orderedAfter.map((p) => `${p}: allow`).join("\n"),
    rateLimitPerMinute: nextRateLimit,
    updatedAt: Date.now(),
  };
  keysMap.set(params.id, updated);
  saveStore();

  recordDeveloperApiAudit({
    keyId: params.id,
    keyName: updated.name,
    appName: updated.appName,
    method: "SYSTEM",
    endpoint: `key.permissions_${params.mode}`,
    statusCode: 200,
    latencyMs: 0,
    outcome: "ok",
  });

  return {
    credential: toPublicView(updated),
    added,
    removed,
  };
}

export function recordDeveloperApiAudit(
  entry: Omit<DeveloperApiAuditEntry, "id" | "timestamp">
): void {
  auditLog.unshift({
    id: `alog_${crypto.randomBytes(5).toString("hex")}`,
    keyId: entry.keyId,
    keyName: entry.keyName,
    appName: entry.appName,
    method: entry.method,
    endpoint: entry.endpoint,
    statusCode: entry.statusCode,
    latencyMs: entry.latencyMs,
    outcome: entry.outcome,
    errorCode: entry.errorCode,
    timestamp: Date.now(),
  });
  if (auditLog.length > MAX_AUDIT_ENTRIES) {
    auditLog.length = MAX_AUDIT_ENTRIES;
  }
  saveAudit();
}

export function listDeveloperApiAudit(limit = 60): DeveloperApiAuditEntry[] {
  return auditLog.slice(0, Math.min(Math.max(limit, 1), MAX_AUDIT_ENTRIES));
}

export function extractBearerOrApiKey(headers: {
  authorization?: string | string[];
  "x-api-key"?: string | string[];
}): string | null {
  const rawAuth = Array.isArray(headers.authorization)
    ? headers.authorization[0]
    : headers.authorization;
  if (rawAuth && /^Bearer\s+/i.test(rawAuth)) {
    const token = rawAuth.replace(/^Bearer\s+/i, "").trim();
    return token || null;
  }
  const rawX = Array.isArray(headers["x-api-key"])
    ? headers["x-api-key"][0]
    : headers["x-api-key"];
  if (rawX && rawX.trim()) {
    return rawX.trim();
  }
  return null;
}

export type AuthCheckResult =
  | {
      ok: true;
      credential: PublicDeveloperApiKey;
      remaining: number;
      resetAt: number;
    }
  | {
      ok: false;
      statusCode: number;
      errorCode: string;
      error: string;
      retryAfterSec?: number;
      matchedKey?: { id: string; name: string; appName: string };
    };

export function authenticateDeveloperApiKey(
  rawKey: string | null,
  options?: { consumeRateLimit?: boolean }
): AuthCheckResult {
  if (!rawKey) {
    return {
      ok: false,
      statusCode: 401,
      errorCode: "MISSING_API_KEY",
      error: "API key required. Pass Authorization: Bearer <key> or X-API-Key header.",
    };
  }
  if (!rawKey.startsWith("aether_sk_") || rawKey.length < 30 || rawKey.length > 120) {
    return {
      ok: false,
      statusCode: 401,
      errorCode: "INVALID_API_KEY",
      error: "Invalid AETHER API key format.",
    };
  }

  let matched: StoredDeveloperApiKey | null = null;
  for (const candidate of keysMap.values()) {
    const expected = Buffer.from(candidate.keyHash, "hex");
    const actual = Buffer.from(hashSecret(rawKey, candidate.salt), "hex");
    if (expected.length === actual.length && crypto.timingSafeEqual(expected, actual)) {
      matched = candidate;
      break;
    }
  }

  if (!matched) {
    return {
      ok: false,
      statusCode: 401,
      errorCode: "INVALID_API_KEY",
      error: "Invalid AETHER API key.",
    };
  }

  const effective = computeEffectiveStatus(matched);
  if (effective === "revoked") {
    return {
      ok: false,
      statusCode: 401,
      errorCode: "KEY_REVOKED",
      error: "This API key has been permanently revoked.",
      matchedKey: { id: matched.id, name: matched.name, appName: matched.appName },
    };
  }
  if (effective === "disabled") {
    return {
      ok: false,
      statusCode: 403,
      errorCode: "KEY_DISABLED",
      error: "This API key is currently disabled.",
      matchedKey: { id: matched.id, name: matched.name, appName: matched.appName },
    };
  }
  if (effective === "expired") {
    return {
      ok: false,
      statusCode: 401,
      errorCode: "KEY_EXPIRED",
      error: "This API key has expired.",
      matchedKey: { id: matched.id, name: matched.name, appName: matched.appName },
    };
  }

  const now = Date.now();
  const cutoff = now - 60_000;
  const activeTimestamps = (rateWindows.get(matched.id) ?? []).filter((ts) => ts > cutoff);
  if (options?.consumeRateLimit !== false) {
    if (activeTimestamps.length >= matched.rateLimitPerMinute) {
      const oldest = activeTimestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + 60_000 - now) / 1000));
      return {
        ok: false,
        statusCode: 429,
        errorCode: "RATE_LIMIT_EXCEEDED",
        error: `Rate limit exceeded (${matched.rateLimitPerMinute} requests/minute).`,
        retryAfterSec,
        matchedKey: { id: matched.id, name: matched.name, appName: matched.appName },
      };
    }
    activeTimestamps.push(now);
    rateWindows.set(matched.id, activeTimestamps);
    matched.requestCount += 1;
    matched.lastUsedAt = now;
    matched.updatedAt = now;
    keysMap.set(matched.id, matched);
    saveStore();
  }

  const remaining = Math.max(0, matched.rateLimitPerMinute - activeTimestamps.length);
  const oldest = activeTimestamps[0] ?? now;
  return {
    ok: true,
    credential: toPublicView(matched),
    remaining,
    resetAt: oldest + 60_000,
  };
}

export function hasDeveloperPermission(
  credential: PublicDeveloperApiKey,
  permission: DeveloperApiPermission
): boolean {
  return credential.permissions.includes(permission);
}
