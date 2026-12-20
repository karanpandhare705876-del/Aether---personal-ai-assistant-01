import fs from "node:fs";
import path from "node:path";

export type TrustedContactAppId =
  | "instagram"
  | "whatsapp"
  | "telegram"
  | "gmail"
  | "sms"
  | "phone";

export interface TrustedContactEntry {
  id: string;
  name: string;
  appId: TrustedContactAppId;
  handle: string;
  autoTrust: boolean;
  createdAt: number;
  updatedAt: number;
}

const VALID_APPS = new Set<TrustedContactAppId>([
  "instagram",
  "whatsapp",
  "telegram",
  "gmail",
  "sms",
  "phone",
]);

function getContactsFilePath(): string {
  const baseDir = path.resolve(process.env.AETHER_DATA_DIR?.trim() || ".aether-data");
  return path.join(baseDir, "trusted-contacts.json");
}

function normalizeContactName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^@/, "")
    .replace(/[^a-z0-9\s._]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function readAllFromDisk(): TrustedContactEntry[] {
  const filePath = getContactsFilePath();
  try {
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is TrustedContactEntry =>
        Boolean(item) &&
        typeof item.id === "string" &&
        typeof item.name === "string" &&
        VALID_APPS.has(item.appId) &&
        typeof item.handle === "string"
    );
  } catch {
    return [];
  }
}

function writeAllToDisk(entries: TrustedContactEntry[]): void {
  const filePath = getContactsFilePath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(entries, null, 2), "utf8");
  fs.renameSync(tmpPath, filePath);
}

function sanitizeHandleForApp(appId: TrustedContactAppId, rawHandle: string): string | null {
  const trimmed = rawHandle.trim();
  if (!trimmed || trimmed.length > 120) return null;

  if (appId === "instagram" || appId === "telegram") {
    const clean = trimmed.replace(/^@/, "").replace(/[^a-zA-Z0-9._]/g, "");
    if (clean.length < 2 || clean.length > 40) return null;
    return clean;
  }

  if (appId === "gmail") {
    if (!/^[a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{1,190}\.[a-zA-Z]{2,24}$/.test(trimmed)) {
      return null;
    }
    return trimmed.toLowerCase();
  }

  const digitsOnly = trimmed.replace(/[^\d+]/g, "");
  const hasPlus = digitsOnly.startsWith("+");
  const digits = hasPlus ? digitsOnly.slice(1) : digitsOnly;
  if (!/^\d{7,15}$/.test(digits)) return null;
  return hasPlus ? `+${digits}` : digits;
}

export function listTrustedContacts(appId?: TrustedContactAppId): TrustedContactEntry[] {
  const all = readAllFromDisk().sort((a, b) => b.updatedAt - a.updatedAt);
  if (!appId) return all;
  return all.filter((c) => c.appId === appId);
}

export function upsertTrustedContact(input: {
  name: string;
  appId: TrustedContactAppId;
  handle: string;
  autoTrust?: boolean;
}): { ok: true; contact: TrustedContactEntry } | { ok: false; error: string } {
  const cleanName = input.name.trim().replace(/\s+/g, " ").slice(0, 60);
  if (cleanName.length < 2) {
    return { ok: false, error: "Contact name must be at least 2 characters." };
  }
  if (!VALID_APPS.has(input.appId)) {
    return { ok: false, error: "Unsupported app id for trusted contact." };
  }
  const cleanHandle = sanitizeHandleForApp(input.appId, input.handle);
  if (!cleanHandle) {
    return {
      ok: false,
      error:
        input.appId === "gmail"
          ? "Please enter a valid email address."
          : input.appId === "instagram" || input.appId === "telegram"
          ? "Please enter a valid username/handle (2–40 letters, numbers, dots, or underscores)."
          : "Please enter a valid phone number (7–15 digits).",
    };
  }

  const all = readAllFromDisk();
  const normName = normalizeContactName(cleanName);
  const now = Date.now();
  const existingIdx = all.findIndex(
    (c) => c.appId === input.appId && normalizeContactName(c.name) === normName
  );

  let contact: TrustedContactEntry;
  if (existingIdx >= 0) {
    contact = {
      ...all[existingIdx],
      name: cleanName,
      handle: cleanHandle,
      autoTrust: typeof input.autoTrust === "boolean" ? input.autoTrust : all[existingIdx].autoTrust,
      updatedAt: now,
    };
    all[existingIdx] = contact;
  } else {
    contact = {
      id: `tc-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      appId: input.appId,
      handle: cleanHandle,
      autoTrust: input.autoTrust !== false,
      createdAt: now,
      updatedAt: now,
    };
    all.push(contact);
  }

  writeAllToDisk(all);
  return { ok: true, contact };
}

export function deleteTrustedContact(id: string): boolean {
  const cleanId = id.trim();
  if (!cleanId) return false;
  const all = readAllFromDisk();
  const next = all.filter((c) => c.id !== cleanId);
  if (next.length === all.length) return false;
  writeAllToDisk(next);
  return true;
}

export function findTrustedContact(
  appId: TrustedContactAppId,
  rawRecipient: string
): TrustedContactEntry | null {
  const norm = normalizeContactName(rawRecipient);
  if (!norm) return null;
  const contacts = listTrustedContacts(appId);
  if (contacts.length === 0) return null;

  // 1. Exact normalized match
  const exact = contacts.find((c) => normalizeContactName(c.name) === norm);
  if (exact) return exact;

  // 2. Match saved handle directly
  const handleMatch = contacts.find(
    (c) => normalizeContactName(c.handle) === norm
  );
  if (handleMatch) return handleMatch;

  // 3. Unique first-name match (only when unambiguous!)
  if (!norm.includes(" ") && norm.length >= 3) {
    const firstMatches = contacts.filter((c) => {
      const tokens = normalizeContactName(c.name).split(" ");
      return tokens[0] === norm;
    });
    if (firstMatches.length === 1) return firstMatches[0];
  }

  return null;
}
