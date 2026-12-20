import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type BridgeDeviceType = "android" | "laptop" | "n8n";

export type BridgeActionType =
  | "open_url"
  | "open_app"
  | "prepare_message"
  | "native_hardware"
  | "clipboard_copy"
  | "browser_task"
  | "n8n_webhook";

export type BridgeCommandStatus =
  | "awaiting_approval"
  | "queued"
  | "dispatched"
  | "completed"
  | "failed"
  | "cancelled";

export type BridgeSafetyRisk =
  | "none"
  | "confirm_delete"
  | "confirm_profile"
  | "password_otp_gate";

export interface BridgeDeviceRecord {
  id: string;
  name: string;
  type: BridgeDeviceType;
  platform?: string;
  capabilities: string[];
  tokenHash: string;
  createdAt: number;
  lastSeenAt: number;
}

export interface BridgeDevicePublic {
  id: string;
  name: string;
  type: BridgeDeviceType;
  platform?: string;
  capabilities: string[];
  createdAt: number;
  lastSeenAt: number;
  online: boolean;
}

interface BridgePairingRecord {
  id: string;
  codeHash: string;
  label: string;
  expectedType?: BridgeDeviceType;
  createdAt: number;
  expiresAt: number;
  used: boolean;
}

export interface BridgeCommandPayload {
  targetUrl?: string;
  appId?: string;
  appName?: string;
  packageName?: string;
  recipientName?: string;
  recipientHandle?: string;
  messageText?: string;
  hardwareAction?: string;
  clipboardText?: string;
  instruction?: string;
  workflowLabel?: string;
}

export interface BridgeCommandRecord {
  id: string;
  deviceId: string;
  deviceName: string;
  deviceType: BridgeDeviceType;
  actionType: BridgeActionType;
  label: string;
  payload: BridgeCommandPayload;
  safetyRisk: BridgeSafetyRisk;
  status: BridgeCommandStatus;
  createdAt: number;
  updatedAt: number;
  dispatchedAt?: number;
  completedAt?: number;
  resultNote?: string;
  screenSummary?: string;
}

interface BridgeDiskState {
  devices: BridgeDeviceRecord[];
  pairings: BridgePairingRecord[];
  commands: BridgeCommandRecord[];
}

const VALID_DEVICE_TYPES = new Set<BridgeDeviceType>(["android", "laptop", "n8n"]);
const VALID_ACTION_TYPES = new Set<BridgeActionType>([
  "open_url",
  "open_app",
  "prepare_message",
  "native_hardware",
  "clipboard_copy",
  "browser_task",
  "n8n_webhook",
]);
const ALLOWED_HARDWARE_ACTIONS = new Set<string>([
  "volume:up",
  "volume:down",
  "volume:mute",
  "volume:unmute",
  "flashlight:on",
  "flashlight:off",
  "media:play_pause",
  "media:next",
  "media:prev",
]);
const PAIRING_TTL_MS = 10 * 60 * 1000;
const ONLINE_WINDOW_MS = 45 * 1000;
const MAX_COMMANDS_HISTORY = 120;
const PAIRING_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const BRIDGE_HMAC_KEY = (() => {
  const envSecret =
    process.env.AETHER_BRIDGE_SECRET?.trim() ||
    process.env.AETHER_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return crypto.createHash("sha256").update(envSecret).digest();
  }
  return crypto.randomBytes(32);
})();

function getBridgeFilePath(): string {
  const baseDir = path.resolve(process.env.AETHER_DATA_DIR?.trim() || ".aether-data");
  return path.join(baseDir, "device-bridge.json");
}

function hmacHex(value: string): string {
  return crypto.createHmac("sha256", BRIDGE_HMAC_KEY).update(value).digest("hex");
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
  } catch {
    return false;
  }
}

function readState(): BridgeDiskState {
  const filePath = getBridgeFilePath();
  try {
    if (!fs.existsSync(filePath)) {
      return { devices: [], pairings: [], commands: [] };
    }
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as Partial<BridgeDiskState>;
    return {
      devices: Array.isArray(parsed.devices) ? parsed.devices : [],
      pairings: Array.isArray(parsed.pairings) ? parsed.pairings : [],
      commands: Array.isArray(parsed.commands) ? parsed.commands : [],
    };
  } catch {
    return { devices: [], pairings: [], commands: [] };
  }
}

function writeState(state: BridgeDiskState): void {
  const filePath = getBridgeFilePath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  // Keep history bounded
  if (state.commands.length > MAX_COMMANDS_HISTORY) {
    state.commands = state.commands.slice(-MAX_COMMANDS_HISTORY);
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), {
    encoding: "utf8",
    mode: 0o600,
  });
  fs.renameSync(tmpPath, filePath);
}

function toPublicDevice(d: BridgeDeviceRecord, now = Date.now()): BridgeDevicePublic {
  return {
    id: d.id,
    name: d.name,
    type: d.type,
    platform: d.platform,
    capabilities: d.capabilities,
    createdAt: d.createdAt,
    lastSeenAt: d.lastSeenAt,
    online: now - d.lastSeenAt <= ONLINE_WINDOW_MS,
  };
}

function isSafeHttpUrl(raw: string, allowLoopback = false): boolean {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    // Always block cloud metadata endpoints
    if (host === "169.254.169.254" || host === "metadata.google.internal") {
      return false;
    }
    if (!allowLoopback) {
      if (
        host === "localhost" ||
        host === "127.0.0.1" ||
        host === "0.0.0.0" ||
        host === "::1"
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function generatePairingCode(): string {
  const bytes = crypto.randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += PAIRING_ALPHABET[bytes[i] % PAIRING_ALPHABET.length];
  }
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

function normalizePairingCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function sanitizeCapabilities(raw?: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === "string") {
      const clean = item.trim().toLowerCase().replace(/[^a-z0-9._:-]/g, "").slice(0, 40);
      if (clean && !out.includes(clean) && out.length < 16) out.push(clean);
    }
  }
  return out;
}

export function createPairingCode(input?: {
  label?: string;
  expectedType?: BridgeDeviceType;
}): { code: string; expiresAt: number; id: string } {
  const state = readState();
  const now = Date.now();
  state.pairings = state.pairings.filter((p) => !p.used && p.expiresAt > now);

  const code = generatePairingCode();
  const normalized = normalizePairingCode(code);
  const expectedType =
    input?.expectedType && VALID_DEVICE_TYPES.has(input.expectedType)
      ? input.expectedType
      : undefined;
  const record: BridgePairingRecord = {
    id: `pair-${now.toString(36)}-${crypto.randomBytes(3).toString("hex")}`,
    codeHash: hmacHex(normalized),
    label: String(input?.label || "Paired Device").trim().slice(0, 60) || "Paired Device",
    expectedType,
    createdAt: now,
    expiresAt: now + PAIRING_TTL_MS,
    used: false,
  };
  state.pairings.push(record);
  writeState(state);
  return { code, expiresAt: record.expiresAt, id: record.id };
}

export function registerPairedDevice(input: {
  code: string;
  name?: string;
  type: BridgeDeviceType;
  platform?: string;
  capabilities?: unknown;
}):
  | { ok: true; device: BridgeDevicePublic; deviceToken: string }
  | { ok: false; error: string } {
  const normalizedCode = normalizePairingCode(String(input.code || ""));
  if (normalizedCode.length < 6 || normalizedCode.length > 16) {
    return { ok: false, error: "Invalid pairing code format." };
  }
  if (!VALID_DEVICE_TYPES.has(input.type)) {
    return { ok: false, error: "Device type must be android, laptop, or n8n." };
  }

  const state = readState();
  const now = Date.now();
  const incomingHash = hmacHex(normalizedCode);

  const matchIdx = state.pairings.findIndex(
    (p) => !p.used && p.expiresAt > now && timingSafeHexEqual(p.codeHash, incomingHash)
  );
  if (matchIdx < 0) {
    return { ok: false, error: "Pairing code is invalid, already used, or expired." };
  }

  const pairing = state.pairings[matchIdx];
  if (pairing.expectedType && pairing.expectedType !== input.type) {
    return {
      ok: false,
      error: `This pairing code is reserved for a ${pairing.expectedType} device.`,
    };
  }

  pairing.used = true;
  const deviceToken = `aether_dev_${crypto.randomBytes(24).toString("base64url")}`;
  const deviceName =
    String(input.name || pairing.label || `${input.type} device`)
      .trim()
      .slice(0, 60) || `${input.type} device`;

  const device: BridgeDeviceRecord = {
    id: `dev-${now.toString(36)}-${crypto.randomBytes(3).toString("hex")}`,
    name: deviceName,
    type: input.type,
    platform: input.platform ? String(input.platform).trim().slice(0, 40) : undefined,
    capabilities: sanitizeCapabilities(input.capabilities),
    tokenHash: hmacHex(deviceToken),
    createdAt: now,
    lastSeenAt: now,
  };

  state.devices.push(device);
  state.pairings = state.pairings.filter((p) => !p.used && p.expiresAt > now);
  writeState(state);

  return { ok: true, device: toPublicDevice(device, now), deviceToken };
}

export function listBridgeDevices(): BridgeDevicePublic[] {
  const now = Date.now();
  return readState()
    .devices.sort((a, b) => b.lastSeenAt - a.lastSeenAt)
    .map((d) => toPublicDevice(d, now));
}

export function revokeBridgeDevice(deviceId: string): boolean {
  const cleanId = deviceId.trim();
  if (!cleanId) return false;
  const state = readState();
  const prevLen = state.devices.length;
  state.devices = state.devices.filter((d) => d.id !== cleanId);
  if (state.devices.length === prevLen) return false;

  const now = Date.now();
  state.commands = state.commands.map((cmd) =>
    cmd.deviceId === cleanId &&
    (cmd.status === "queued" ||
      cmd.status === "awaiting_approval" ||
      cmd.status === "dispatched")
      ? { ...cmd, status: "cancelled", updatedAt: now, resultNote: "Device revoked." }
      : cmd
  );
  writeState(state);
  return true;
}

export function authenticateBridgeDevice(
  authorizationHeader?: string
): BridgeDevicePublic | null {
  if (!authorizationHeader || typeof authorizationHeader !== "string") return null;
  const match = authorizationHeader.match(/^Bearer\s+(.+)$/i);
  const rawToken = match?.[1]?.trim();
  if (!rawToken || !rawToken.startsWith("aether_dev_") || rawToken.length < 24) {
    return null;
  }

  const state = readState();
  const candidateHash = hmacHex(rawToken);
  const device = state.devices.find((d) => timingSafeHexEqual(d.tokenHash, candidateHash));
  if (!device) return null;

  const now = Date.now();
  device.lastSeenAt = now;
  writeState(state);
  return toPublicDevice(device, now);
}

function sanitizePayload(
  actionType: BridgeActionType,
  rawPayload: unknown
): { ok: true; payload: BridgeCommandPayload } | { ok: false; error: string } {
  const p = (rawPayload && typeof rawPayload === "object"
    ? rawPayload
    : {}) as Record<string, unknown>;

  const str = (key: string, maxLen: number): string | undefined => {
    const val = p[key];
    if (typeof val !== "string") return undefined;
    const trimmed = val.trim();
    return trimmed ? trimmed.slice(0, maxLen) : undefined;
  };

  if (actionType === "open_url") {
    const url = str("targetUrl", 1000);
    if (!url || !isSafeHttpUrl(url, true)) {
      return { ok: false, error: "open_url requires a valid http:// or https:// targetUrl." };
    }
    return { ok: true, payload: { targetUrl: url, workflowLabel: str("workflowLabel", 80) } };
  }

  if (actionType === "n8n_webhook") {
    const url = str("targetUrl", 1000);
    if (!url || !isSafeHttpUrl(url, false)) {
      return { ok: false, error: "n8n_webhook requires a valid external http(s) webhook URL." };
    }
    return {
      ok: true,
      payload: {
        targetUrl: url,
        instruction: str("instruction", 500),
        workflowLabel: str("workflowLabel", 80),
      },
    };
  }

  if (actionType === "browser_task") {
    const url = str("targetUrl", 1000);
    if (url && !isSafeHttpUrl(url, true)) {
      return { ok: false, error: "browser_task targetUrl must use http:// or https://." };
    }
    const instruction = str("instruction", 500);
    if (!url && !instruction) {
      return { ok: false, error: "browser_task requires a targetUrl or instruction." };
    }
    return { ok: true, payload: { targetUrl: url, instruction, workflowLabel: str("workflowLabel", 80) } };
  }

  if (actionType === "open_app") {
    const appName = str("appName", 60) || str("appId", 40);
    const packageName = str("packageName", 120);
    const rawTarget = str("targetUrl", 1000);
    const targetUrl = rawTarget && isSafeHttpUrl(rawTarget, true) ? rawTarget : undefined;
    if (!appName && !packageName && !targetUrl) {
      return { ok: false, error: "open_app requires appName, appId, packageName, or targetUrl." };
    }
    return {
      ok: true,
      payload: {
        appId: str("appId", 40),
        appName,
        packageName: packageName && /^[a-zA-Z0-9._-]+$/.test(packageName) ? packageName : undefined,
        targetUrl,
        workflowLabel: str("workflowLabel", 80),
      },
    };
  }

  if (actionType === "prepare_message") {
    const appId = str("appId", 32) || "instagram";
    const messageText = str("messageText", 1000);
    const recipientName = str("recipientName", 80);
    const recipientHandle = str("recipientHandle", 80);
    if (!recipientName && !recipientHandle) {
      return { ok: false, error: "prepare_message requires recipientName or recipientHandle." };
    }
    const rawTarget = str("targetUrl", 1000);
    return {
      ok: true,
      payload: {
        appId,
        packageName:
          str("packageName", 120) && /^[a-zA-Z0-9._-]+$/.test(str("packageName", 120)!)
            ? str("packageName", 120)
            : undefined,
        recipientName,
        recipientHandle,
        messageText,
        targetUrl: rawTarget && isSafeHttpUrl(rawTarget, true) ? rawTarget : undefined,
      },
    };
  }

  if (actionType === "native_hardware") {
    const hw = str("hardwareAction", 40)?.toLowerCase();
    if (!hw || !ALLOWED_HARDWARE_ACTIONS.has(hw)) {
      return {
        ok: false,
        error: `Unsupported hardwareAction. Allowed: ${Array.from(ALLOWED_HARDWARE_ACTIONS).join(", ")}`,
      };
    }
    return { ok: true, payload: { hardwareAction: hw } };
  }

  if (actionType === "clipboard_copy") {
    const txt = str("clipboardText", 4000) || str("messageText", 4000);
    if (!txt) {
      return { ok: false, error: "clipboard_copy requires clipboardText." };
    }
    return { ok: true, payload: { clipboardText: txt } };
  }

  return { ok: false, error: "Unsupported bridge actionType." };
}

export function enqueueBridgeCommand(input: {
  deviceId: string;
  actionType: BridgeActionType;
  label?: string;
  payload?: unknown;
  safetyRisk?: BridgeSafetyRisk;
}):
  | { ok: true; command: BridgeCommandRecord }
  | { ok: false; error: string } {
  if (!VALID_ACTION_TYPES.has(input.actionType)) {
    return { ok: false, error: "Unsupported bridge actionType." };
  }

  const state = readState();
  const device = state.devices.find((d) => d.id === input.deviceId.trim());
  if (!device) {
    return { ok: false, error: "Target paired device not found." };
  }

  const sanitized = sanitizePayload(input.actionType, input.payload);
  if (!sanitized.ok) return sanitized;

  const safetyRisk: BridgeSafetyRisk =
    input.safetyRisk === "confirm_delete" ||
    input.safetyRisk === "confirm_profile" ||
    input.safetyRisk === "password_otp_gate"
      ? input.safetyRisk
      : "none";

  const now = Date.now();
  const command: BridgeCommandRecord = {
    id: `bcmd-${now.toString(36)}-${crypto.randomBytes(3).toString("hex")}`,
    deviceId: device.id,
    deviceName: device.name,
    deviceType: device.type,
    actionType: input.actionType,
    label: String(input.label || input.actionType).trim().slice(0, 100) || input.actionType,
    payload: sanitized.payload,
    safetyRisk,
    status: safetyRisk === "none" ? "queued" : "awaiting_approval",
    createdAt: now,
    updatedAt: now,
  };

  state.commands.push(command);
  writeState(state);
  return { ok: true, command };
}

export function listBridgeCommands(limit = 30): BridgeCommandRecord[] {
  const safeLimit = Math.max(1, Math.min(100, limit));
  return readState()
    .commands.slice(-safeLimit)
    .reverse();
}

export function approveBridgeCommand(commandId: string): BridgeCommandRecord | null {
  const state = readState();
  const cmd = state.commands.find((c) => c.id === commandId.trim());
  if (!cmd || cmd.status !== "awaiting_approval") return null;
  cmd.status = "queued";
  cmd.updatedAt = Date.now();
  writeState(state);
  return cmd;
}

export function cancelBridgeCommand(commandId: string): BridgeCommandRecord | null {
  const state = readState();
  const cmd = state.commands.find((c) => c.id === commandId.trim());
  if (
    !cmd ||
    cmd.status === "completed" ||
    cmd.status === "failed" ||
    cmd.status === "cancelled"
  ) {
    return null;
  }
  cmd.status = "cancelled";
  cmd.updatedAt = Date.now();
  cmd.resultNote = "Cancelled by user.";
  writeState(state);
  return cmd;
}

export function pollNextBridgeCommand(deviceId: string): BridgeCommandRecord | null {
  const state = readState();
  const now = Date.now();

  // Reset stale dispatched commands (> 2 min) back to queued once
  let changed = false;
  for (const c of state.commands) {
    if (
      c.deviceId === deviceId &&
      c.status === "dispatched" &&
      c.dispatchedAt &&
      now - c.dispatchedAt > 2 * 60 * 1000
    ) {
      c.status = "failed";
      c.updatedAt = now;
      c.resultNote = "Timed out waiting for device confirmation.";
      changed = true;
    }
  }

  const next = state.commands.find(
    (c) => c.deviceId === deviceId && c.status === "queued"
  );
  if (!next) {
    if (changed) writeState(state);
    return null;
  }

  next.status = "dispatched";
  next.dispatchedAt = now;
  next.updatedAt = now;
  writeState(state);
  return next;
}

export function completeBridgeCommand(
  deviceId: string,
  commandId: string,
  result: { ok: boolean; note?: string; screenSummary?: string }
): BridgeCommandRecord | null {
  const state = readState();
  const cmd = state.commands.find(
    (c) => c.id === commandId.trim() && c.deviceId === deviceId
  );
  if (!cmd) return null;
  if (cmd.status === "cancelled") return cmd;

  const now = Date.now();
  cmd.status = result.ok ? "completed" : "failed";
  cmd.completedAt = now;
  cmd.updatedAt = now;
  cmd.resultNote = result.note ? String(result.note).trim().slice(0, 400) : undefined;
  cmd.screenSummary = result.screenSummary
    ? String(result.screenSummary).trim().slice(0, 600)
    : undefined;
  writeState(state);
  return cmd;
}
