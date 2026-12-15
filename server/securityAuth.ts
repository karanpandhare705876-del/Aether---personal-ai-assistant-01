import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type express from "express";
import { recordSecurityAudit } from "./safetyGuardian.ts";

export type AetherUserRole = "admin" | "member";

export interface AetherUserAccount {
  id: string;
  username: string;
  role: AetherUserRole;
  salt: string;
  passwordHash: string;
  createdAt: number;
  lastLoginAt?: number;
}

export interface AetherSessionRecord {
  id: string;
  userId: string;
  username: string;
  role: AetherUserRole;
  tokenHash: string;
  createdAt: number;
  expiresAt: number;
  userAgent?: string;
}

interface AuthDiskState {
  lockEnabled: boolean;
  users: AetherUserAccount[];
  sessions: AetherSessionRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const AUTH_FILE = path.join(DATA_DIR, "security-auth.json");
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

// In-memory random fallback for session HMAC signing (never hardcoded or written to .env.example)
const SESSION_HMAC_KEY = (() => {
  const envKey = process.env.AETHER_SESSION_SECRET?.trim();
  if (envKey && envKey.length >= 16) {
    return crypto.createHash("sha256").update(envKey).digest();
  }
  return crypto.randomBytes(32);
})();

let authState: AuthDiskState = (() => {
  try {
    if (fs.existsSync(AUTH_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(AUTH_FILE, "utf8")) as Partial<AuthDiskState>;
      return {
        lockEnabled: Boolean(parsed.lockEnabled),
        users: Array.isArray(parsed.users) ? parsed.users : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      };
    }
  } catch {
    // Fall back to fresh state
  }
  return { lockEnabled: false, users: [], sessions: [] };
})();

function saveAuthState(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(AUTH_FILE, JSON.stringify(authState, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // Non-fatal in read-only environments
  }
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function verifyPassword(password: string, salt: string, expectedHex: string): boolean {
  const actual = Buffer.from(hashPassword(password, salt), "hex");
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function hashSessionToken(token: string): string {
  return crypto.createHmac("sha256", SESSION_HMAC_KEY).update(token).digest("hex");
}

export function isWorkspaceAuthRequired(): boolean {
  const envPass = process.env.AETHER_ACCESS_PASSCODE?.trim();
  if (envPass) return true;
  return authState.lockEnabled && authState.users.length > 0;
}

export function getAuthStatusSnapshot(): {
  lockEnabled: boolean;
  envPasscodeConfigured: boolean;
  hasAdminAccount: boolean;
  userCount: number;
  activeSessionCount: number;
  users: Array<{ id: string; username: string; role: AetherUserRole; createdAt: number; lastLoginAt?: number }>;
} {
  const now = Date.now();
  authState.sessions = authState.sessions.filter((s) => s.expiresAt > now);
  return {
    lockEnabled: isWorkspaceAuthRequired(),
    envPasscodeConfigured: Boolean(process.env.AETHER_ACCESS_PASSCODE?.trim()),
    hasAdminAccount: authState.users.some((u) => u.role === "admin"),
    userCount: authState.users.length,
    activeSessionCount: authState.sessions.length,
    users: authState.users.map((u) => ({
      id: u.id,
      username: u.username,
      role: u.role,
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt,
    })),
  };
}

export function registerAccount(params: {
  username: string;
  password: string;
  role?: AetherUserRole;
  enableLock?: boolean;
}): {
  user: { id: string; username: string; role: AetherUserRole };
  token: string;
  sessionId: string;
  expiresAt: number;
} {
  const username = String(params.username || "").trim().toLowerCase();
  const password = String(params.password || "");
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    throw new Error("Username must be 3-32 characters (letters, digits, ., _, -).");
  }
  if (password.length < 8) {
    throw new Error("Password must be at least 8 characters.");
  }
  if (authState.users.some((u) => u.username === username)) {
    throw new Error("Username already exists.");
  }

  const isFirst = authState.users.length === 0;
  const role: AetherUserRole = isFirst ? "admin" : params.role === "admin" ? "admin" : "member";
  const salt = crypto.randomBytes(16).toString("hex");
  const user: AetherUserAccount = {
    id: `usr-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
    username,
    role,
    salt,
    passwordHash: hashPassword(password, salt),
    createdAt: Date.now(),
    lastLoginAt: Date.now(),
  };

  authState.users.push(user);
  if (params.enableLock !== undefined) {
    authState.lockEnabled = Boolean(params.enableLock);
  }
  const session = issueSessionForUser(user);
  saveAuthState();

  recordSecurityAudit({
    category: "auth",
    severity: "low",
    target: username,
    decision: "allowed",
    reason: `Registered ${role} account '${username}'.`,
  });

  return {
    user: { id: user.id, username: user.username, role: user.role },
    ...session,
  };
}

function issueSessionForUser(
  user: Pick<AetherUserAccount, "id" | "username" | "role">,
  userAgent?: string
): { token: string; sessionId: string; expiresAt: number } {
  const rawToken = `aeth_${crypto.randomBytes(28).toString("base64url")}`;
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  const session: AetherSessionRecord = {
    id: `sess-${now}-${crypto.randomBytes(3).toString("hex")}`,
    userId: user.id,
    username: user.username,
    role: user.role,
    tokenHash: hashSessionToken(rawToken),
    createdAt: now,
    expiresAt,
    userAgent: userAgent?.slice(0, 120),
  };
  authState.sessions = [
    session,
    ...authState.sessions.filter((s) => s.expiresAt > now),
  ].slice(0, 40);
  return { token: rawToken, sessionId: session.id, expiresAt };
}

export function loginWithCredentials(params: {
  username?: string;
  password: string;
  userAgent?: string;
}): {
  user: { id: string; username: string; role: AetherUserRole };
  token: string;
  sessionId: string;
  expiresAt: number;
} {
  const password = String(params.password || "");
  const envPass = process.env.AETHER_ACCESS_PASSCODE?.trim();
  if (envPass) {
    const a = Buffer.from(password, "utf8");
    const b = Buffer.from(envPass, "utf8");
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      const envAdmin = {
        id: "env-admin",
        username: (params.username || "admin").trim().toLowerCase() || "admin",
        role: "admin" as const,
      };
      const session = issueSessionForUser(envAdmin, params.userAgent);
      saveAuthState();
      recordSecurityAudit({
        category: "auth",
        severity: "low",
        target: envAdmin.username,
        decision: "allowed",
        reason: "Authenticated via server AETHER_ACCESS_PASSCODE.",
      });
      return { user: envAdmin, ...session };
    }
  }

  const uname = String(params.username || "").trim().toLowerCase();
  const user = uname
    ? authState.users.find((u) => u.username === uname)
    : authState.users.find((u) => u.role === "admin");

  if (!user || !verifyPassword(password, user.salt, user.passwordHash)) {
    recordSecurityAudit({
      category: "auth",
      severity: "medium",
      target: uname || "admin",
      decision: "blocked",
      reason: "Invalid login credentials.",
    });
    throw new Error("Invalid username or password.");
  }

  user.lastLoginAt = Date.now();
  const session = issueSessionForUser(user, params.userAgent);
  saveAuthState();
  recordSecurityAudit({
    category: "auth",
    severity: "low",
    target: user.username,
    decision: "allowed",
    reason: `User '${user.username}' signed in.`,
  });
  return {
    user: { id: user.id, username: user.username, role: user.role },
    ...session,
  };
}

export function verifyBearerToken(authHeader?: string): AetherSessionRecord | null {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const digest = hashSessionToken(token);
  const now = Date.now();
  const match = authState.sessions.find((s) => s.tokenHash === digest && s.expiresAt > now);
  return match ?? null;
}

export function revokeSessionById(sessionId: string): boolean {
  const before = authState.sessions.length;
  authState.sessions = authState.sessions.filter((s) => s.id !== sessionId);
  const removed = authState.sessions.length < before;
  if (removed) saveAuthState();
  return removed;
}

export function revokeSessionByToken(authHeader?: string): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
  const digest = hashSessionToken(authHeader.slice(7).trim());
  const before = authState.sessions.length;
  authState.sessions = authState.sessions.filter((s) => s.tokenHash !== digest);
  const removed = authState.sessions.length < before;
  if (removed) saveAuthState();
  return removed;
}

export function deleteAccount(usernameOrId: string): boolean {
  const key = String(usernameOrId || "").trim().toLowerCase();
  const target = authState.users.find((u) => u.id === usernameOrId || u.username === key);
  if (!target) return false;
  authState.users = authState.users.filter((u) => u.id !== target.id);
  authState.sessions = authState.sessions.filter((s) => s.userId !== target.id);
  if (authState.users.length === 0) {
    authState.lockEnabled = false;
  }
  saveAuthState();
  return true;
}

export function listActiveSessions(): Array<Omit<AetherSessionRecord, "tokenHash">> {
  const now = Date.now();
  authState.sessions = authState.sessions.filter((s) => s.expiresAt > now);
  return authState.sessions.map(({ tokenHash: _omit, ...rest }) => rest);
}

export function setWorkspaceLockEnabled(enabled: boolean): boolean {
  if (enabled && authState.users.length === 0 && !process.env.AETHER_ACCESS_PASSCODE?.trim()) {
    throw new Error("Create an admin account first before enabling Workspace Auth Lock.");
  }
  authState.lockEnabled = Boolean(enabled);
  saveAuthState();
  recordSecurityAudit({
    category: "auth",
    severity: "medium",
    target: "workspace_lock",
    decision: "allowed",
    reason: authState.lockEnabled ? "Workspace authentication lock enabled." : "Workspace authentication lock disabled.",
  });
  return authState.lockEnabled;
}

export function requireAuthIfEnabled(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  if (!isWorkspaceAuthRequired()) {
    next();
    return;
  }
  const session = verifyBearerToken(req.headers.authorization);
  if (!session) {
    res.status(401).json({
      error: "Workspace authentication required. Sign in via Security Center with Bearer session token.",
      authRequired: true,
    });
    return;
  }
  next();
}

// Sliding-window per-IP rate limiter
interface RateBucket {
  timestamps: number[];
}
const rateBuckets = new Map<string, RateBucket>();

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  bucketName: string;
}): express.RequestHandler {
  return (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const key = `${options.bucketName}:${ip}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;
    let bucket = rateBuckets.get(key);
    if (!bucket) {
      bucket = { timestamps: [] };
      rateBuckets.set(key, bucket);
    }
    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);
    if (bucket.timestamps.length >= options.maxRequests) {
      res.status(429).json({
        error: `Rate limit exceeded for ${options.bucketName}. Please wait a moment before retrying.`,
      });
      return;
    }
    bucket.timestamps.push(now);
    if (rateBuckets.size > 1000) {
      for (const [k, b] of rateBuckets.entries()) {
        if (b.timestamps.length === 0 || b.timestamps[b.timestamps.length - 1] < cutoff) {
          rateBuckets.delete(k);
        }
      }
    }
    next();
  };
}

// Encrypted Backup Export & Recovery (AES-256-GCM + scrypt)
export interface EncryptedBackupEnvelope {
  format: "aether-encrypted-backup-v1";
  algorithm: "aes-256-gcm";
  kdf: "scrypt";
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
  createdAt: number;
}

export function encryptBackupPayload(
  payload: unknown,
  passphrase: string
): EncryptedBackupEnvelope {
  const pass = String(passphrase || "");
  if (pass.length < 8) {
    throw new Error("Backup encryption passphrase must be at least 8 characters.");
  }
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pass, salt, 32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    format: "aether-encrypted-backup-v1",
    algorithm: "aes-256-gcm",
    kdf: "scrypt",
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    ciphertext: encrypted.toString("base64"),
    createdAt: Date.now(),
  };
}

export function decryptBackupPayload<T = unknown>(
  envelope: EncryptedBackupEnvelope,
  passphrase: string
): T {
  if (
    !envelope ||
    envelope.format !== "aether-encrypted-backup-v1" ||
    !envelope.salt ||
    !envelope.iv ||
    !envelope.tag ||
    !envelope.ciphertext
  ) {
    throw new Error("Invalid encrypted backup envelope.");
  }
  const key = crypto.scryptSync(String(passphrase || ""), Buffer.from(envelope.salt, "base64"), 32);
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(envelope.iv, "base64")
  );
  decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
  return JSON.parse(decrypted) as T;
}
