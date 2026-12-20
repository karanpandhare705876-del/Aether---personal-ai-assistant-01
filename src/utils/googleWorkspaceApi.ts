export class WorkspaceApiError extends Error {
  status: number;
  service: "gmail" | "calendar" | "drive" | "sheets";

  constructor(
    service: "gmail" | "calendar" | "drive" | "sheets",
    status: number,
    message: string
  ) {
    super(message);
    this.name = "WorkspaceApiError";
    this.status = status;
    this.service = service;
  }
}

async function workspaceFetch<T>(
  service: "gmail" | "calendar" | "drive" | "sheets",
  token: string,
  url: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const resp = await fetch(url, { ...init, headers });
  if (resp.status === 204) {
    return {} as T;
  }

  let data: Record<string, unknown> | null = null;
  try {
    data = (await resp.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }

  if (!resp.ok) {
    const errObj = data?.error as { message?: string } | undefined;
    const message =
      errObj?.message ||
      (resp.status === 401
        ? "Your Google session expired. Please sign in again."
        : `Google ${service} request failed (${resp.status}).`);
    throw new WorkspaceApiError(service, resp.status, message);
  }

  return (data ?? {}) as T;
}

export function isSafeHttpUrl(raw?: string | null): boolean {
  if (!raw || typeof raw !== "string") return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

// ============================================================================
// Gmail API
// ============================================================================

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
}

interface GmailHeader {
  name?: string;
  value?: string;
}

interface GmailPayloadPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPayloadPart[];
}

interface GmailMessageRaw {
  id: string;
  threadId: string;
  snippet?: string;
  payload?: {
    headers?: GmailHeader[];
    mimeType?: string;
    body?: { data?: string };
    parts?: GmailPayloadPart[];
  };
}

function getHeader(headers: GmailHeader[] | undefined, name: string): string {
  const match = headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase());
  return match?.value ?? "";
}

function decodeBase64Url(input: string): string {
  try {
    const b64 = input.replace(/-/g, "+").replace(/_/g, "/");
    const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
    const bin = atob(b64 + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder("utf-8").decode(bytes);
  } catch {
    return "";
  }
}

function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function extractPlainTextFromPart(part?: GmailPayloadPart): string {
  if (!part) return "";
  if (part.mimeType === "text/plain" && part.body?.data) {
    return decodeBase64Url(part.body.data);
  }
  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      const found = extractPlainTextFromPart(child);
      if (found) return found;
    }
  }
  if (part.body?.data && (!part.mimeType || part.mimeType.startsWith("text/"))) {
    return decodeBase64Url(part.body.data);
  }
  return "";
}

function buildRfc2822Message(params: {
  to: string;
  subject: string;
  body: string;
}): string {
  const cleanTo = params.to.replace(/[\r\n]+/g, " ").trim();
  const cleanSubject = params.subject.replace(/[\r\n]+/g, " ").trim();
  return [
    `To: ${cleanTo}`,
    `Subject: ${cleanSubject}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "",
    params.body,
  ].join("\r\n");
}

export async function listGmailMessages(
  token: string,
  query = "",
  maxResults = 15
): Promise<GmailMessageSummary[]> {
  const qs = new URLSearchParams({ maxResults: String(maxResults) });
  if (query.trim()) {
    qs.set("q", query.trim());
  }
  const listData = await workspaceFetch<{
    messages?: Array<{ id: string; threadId: string }>;
  }>(
    "gmail",
    token,
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${qs.toString()}`
  );

  const refs = listData.messages ?? [];
  if (refs.length === 0) return [];

  const details = await Promise.all(
    refs.slice(0, maxResults).map((ref) =>
      workspaceFetch<GmailMessageRaw>(
        "gmail",
        token,
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
          ref.id
        )}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`
      )
    )
  );

  return details.map((msg) => ({
    id: msg.id,
    threadId: msg.threadId,
    from: getHeader(msg.payload?.headers, "From") || "(Unknown sender)",
    subject: getHeader(msg.payload?.headers, "Subject") || "(No subject)",
    date: getHeader(msg.payload?.headers, "Date"),
    snippet: msg.snippet ?? "",
  }));
}

export async function getGmailMessageBody(
  token: string,
  messageId: string
): Promise<string> {
  const raw = await workspaceFetch<GmailMessageRaw>(
    "gmail",
    token,
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
      messageId
    )}?format=full`
  );
  const text = extractPlainTextFromPart(raw.payload);
  return text.trim() || raw.snippet || "";
}

export async function createGmailDraft(
  token: string,
  params: { to: string; subject: string; body: string }
): Promise<{ id?: string }> {
  const raw = encodeBase64Url(buildRfc2822Message(params));
  return workspaceFetch<{ id?: string }>(
    "gmail",
    token,
    "https://gmail.googleapis.com/gmail/v1/users/me/drafts",
    {
      method: "POST",
      body: JSON.stringify({ message: { raw } }),
    }
  );
}

export async function sendGmailMessage(
  token: string,
  params: { to: string; subject: string; body: string }
): Promise<{ id?: string }> {
  const raw = encodeBase64Url(buildRfc2822Message(params));
  return workspaceFetch<{ id?: string }>(
    "gmail",
    token,
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      body: JSON.stringify({ raw }),
    }
  );
}

// ============================================================================
// Google Calendar API
// ============================================================================

export interface CalendarEventItem {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

export async function listCalendarEvents(
  token: string,
  maxResults = 15
): Promise<CalendarEventItem[]> {
  const qs = new URLSearchParams({
    maxResults: String(maxResults),
    singleEvents: "true",
    orderBy: "startTime",
    timeMin: new Date().toISOString(),
  });
  const data = await workspaceFetch<{ items?: CalendarEventItem[] }>(
    "calendar",
    token,
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${qs.toString()}`
  );
  return data.items ?? [];
}

export async function createCalendarEvent(
  token: string,
  params: {
    summary: string;
    description?: string;
    location?: string;
    startIso: string;
    endIso: string;
  }
): Promise<CalendarEventItem> {
  return workspaceFetch<CalendarEventItem>(
    "calendar",
    token,
    "https://www.googleapis.com/calendar/v3/calendars/primary/events",
    {
      method: "POST",
      body: JSON.stringify({
        summary: params.summary.trim(),
        description: params.description?.trim() || undefined,
        location: params.location?.trim() || undefined,
        start: { dateTime: params.startIso },
        end: { dateTime: params.endIso },
      }),
    }
  );
}

export async function deleteCalendarEvent(
  token: string,
  eventId: string
): Promise<void> {
  await workspaceFetch<Record<string, never>>(
    "calendar",
    token,
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
      eventId
    )}`,
    { method: "DELETE" }
  );
}

// ============================================================================
// Google Drive API
// ============================================================================

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
  size?: string;
}

export async function listDriveFiles(
  token: string,
  query = "",
  pageSize = 20
): Promise<DriveFileItem[]> {
  const filters = ["trashed = false"];
  if (query.trim()) {
    const escaped = query.trim().replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    filters.push(`name contains '${escaped}'`);
  }
  const qs = new URLSearchParams({
    pageSize: String(pageSize),
    orderBy: "modifiedTime desc",
    fields: "files(id,name,mimeType,modifiedTime,webViewLink,size)",
    q: filters.join(" and "),
  });
  const data = await workspaceFetch<{ files?: DriveFileItem[] }>(
    "drive",
    token,
    `https://www.googleapis.com/drive/v3/files?${qs.toString()}`
  );
  return data.files ?? [];
}

// ============================================================================
// Google Sheets API
// ============================================================================

export interface SpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  sheets: Array<{ sheetId: number; title: string }>;
}

export async function getSpreadsheetMetadata(
  token: string,
  spreadsheetId: string
): Promise<SpreadsheetMeta> {
  const cleanId = spreadsheetId.trim();
  const data = await workspaceFetch<{
    spreadsheetId?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(
    "sheets",
    token,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      cleanId
    )}?fields=spreadsheetId,properties.title,sheets.properties(sheetId,title)`
  );
  return {
    spreadsheetId: data.spreadsheetId || cleanId,
    title: data.properties?.title || "Untitled Spreadsheet",
    sheets: (data.sheets ?? []).map((s, idx) => ({
      sheetId: s.properties?.sheetId ?? idx,
      title: s.properties?.title || `Sheet ${idx + 1}`,
    })),
  };
}

export async function readSpreadsheetValues(
  token: string,
  spreadsheetId: string,
  range: string
): Promise<string[][]> {
  const data = await workspaceFetch<{ values?: string[][] }>(
    "sheets",
    token,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId.trim()
    )}/values/${encodeURIComponent(range.trim())}`
  );
  return data.values ?? [];
}

export async function appendSpreadsheetRow(
  token: string,
  spreadsheetId: string,
  sheetTitle: string,
  values: string[]
): Promise<{ updatedRange?: string }> {
  const safeRange = `'${sheetTitle.replace(/'/g, "''")}'!A1`;
  const data = await workspaceFetch<{ updates?: { updatedRange?: string } }>(
    "sheets",
    token,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId.trim()
    )}/values/${encodeURIComponent(safeRange)}:append?valueInputOption=USER_ENTERED`,
    {
      method: "POST",
      body: JSON.stringify({ values: [values] }),
    }
  );
  return { updatedRange: data.updates?.updatedRange };
}
