import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  HardDrive,
  Loader2,
  LogOut,
  Mail,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  Webhook,
  X,
} from "lucide-react";
import {
  clearWorkspaceAccessToken,
  type FirebaseUser,
  getWorkspaceAccessToken,
  signInWithGoogleWorkspace,
  signOutFirebase,
  subscribeFirebaseAuth,
} from "../firebase";
import {
  appendSpreadsheetRow,
  type CalendarEventItem,
  createCalendarEvent,
  createGmailDraft,
  deleteCalendarEvent,
  type DriveFileItem,
  getGmailMessageBody,
  getSpreadsheetMetadata,
  type GmailMessageSummary,
  isSafeHttpUrl,
  listCalendarEvents,
  listDriveFiles,
  listGmailMessages,
  readSpreadsheetValues,
  sendGmailMessage,
  type SpreadsheetMeta,
  WorkspaceApiError,
} from "../utils/googleWorkspaceApi";
import { authFetch } from "../utils/apiClient";
import type { CustomPluginItem, CustomPluginRunResult } from "../types/aether";

type WsTab = "gmail" | "calendar" | "drive" | "sheets" | "n8n";

interface ConfirmDialogState {
  title: string;
  description: string;
  details: string[];
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
}

interface GoogleWorkspacePanelProps {
  customPlugins: CustomPluginItem[];
  onRefreshCustomPlugins: () => Promise<void> | void;
  onOpenWebhooksTab: () => void;
}

const SHEET_MIME = "application/vnd.google-apps.spreadsheet";

function formatEventTime(ev: CalendarEventItem): string {
  const startRaw = ev.start?.dateTime || ev.start?.date;
  if (!startRaw) return "No time set";
  const date = new Date(startRaw);
  if (Number.isNaN(date.getTime())) return startRaw;
  if (ev.start?.date && !ev.start?.dateTime) {
    return `${date.toLocaleDateString()} (All day)`;
  }
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatFileSize(raw?: string): string {
  const bytes = Number(raw);
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function GoogleSignInButton({
  onClick,
  loading,
}: {
  onClick: () => void;
  loading: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      data-testid="workspace-google-signin-btn"
      className="inline-flex min-h-[44px] items-center justify-center gap-3 rounded-full border border-[#747775] bg-white px-5 py-2.5 text-sm font-medium text-[#1f1f1f] shadow-sm transition hover:bg-[#f8f9fa] active:bg-[#e8eaed] disabled:opacity-60 cursor-pointer"
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin text-[#1f1f1f]" />
      ) : (
        <svg
          width="18"
          height="18"
          viewBox="0 0 48 48"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
        </svg>
      )}
      <span>{loading ? "Connecting..." : "Sign in with Google"}</span>
    </button>
  );
}

export const GoogleWorkspacePanel: React.FC<GoogleWorkspacePanelProps> = ({
  customPlugins,
  onRefreshCustomPlugins,
  onOpenWebhooksTab,
}) => {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [wsTab, setWsTab] = useState<WsTab>("gmail");
  const [notice, setNotice] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Gmail state
  const [gmailQuery, setGmailQuery] = useState("");
  const [gmailMessages, setGmailMessages] = useState<GmailMessageSummary[]>([]);
  const [gmailLoading, setGmailLoading] = useState(false);
  const [gmailError, setGmailError] = useState<string | null>(null);
  const [expandedMsgId, setExpandedMsgId] = useState<string | null>(null);
  const [expandedMsgBody, setExpandedMsgBody] = useState<Record<string, string>>({});
  const [msgBodyLoading, setMsgBodyLoading] = useState<string | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [mailTo, setMailTo] = useState("");
  const [mailSubject, setMailSubject] = useState("");
  const [mailBody, setMailBody] = useState("");
  const [mailBusy, setMailBusy] = useState(false);

  // Calendar state
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [calLoading, setCalLoading] = useState(false);
  const [calError, setCalError] = useState<string | null>(null);
  const [newEventTitle, setNewEventTitle] = useState("");
  const [newEventLocation, setNewEventLocation] = useState("");
  const [newEventStart, setNewEventStart] = useState(() => {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    d.setMinutes(0, 0, 0);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [newEventEnd, setNewEventEnd] = useState(() => {
    const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
    d.setMinutes(0, 0, 0);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });

  // Drive state
  const [driveQuery, setDriveQuery] = useState("");
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);

  // Sheets state
  const [sheetIdInput, setSheetIdInput] = useState("");
  const [sheetMeta, setSheetMeta] = useState<SpreadsheetMeta | null>(null);
  const [selectedSheetTitle, setSelectedSheetTitle] = useState("");
  const [sheetRangeSuffix, setSheetRangeSuffix] = useState("A1:H25");
  const [sheetRows, setSheetRows] = useState<string[][]>([]);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [appendRowInput, setAppendRowInput] = useState("");

  // n8n state
  const [n8nName, setN8nName] = useState("n8n Workspace Flow");
  const [n8nUrl, setN8nUrl] = useState("");
  const [n8nSecretHeader, setN8nSecretHeader] = useState("X-Webhook-Secret");
  const [n8nSecretValue, setN8nSecretValue] = useState("");
  const [n8nSaving, setN8nSaving] = useState(false);
  const [n8nRunningId, setN8nRunningId] = useState<string | null>(null);
  const [n8nRunResults, setN8nRunResults] = useState<Record<string, CustomPluginRunResult>>({});
  const [selectedN8nId, setSelectedN8nId] = useState("");

  const n8nPlugins = useMemo(() => {
    const matched = customPlugins.filter(
      (p) =>
        /n8n/i.test(p.name) ||
        /n8n/i.test(p.endpointUrl) ||
        /n8n/i.test(p.description || "")
    );
    return matched.length > 0 ? matched : customPlugins;
  }, [customPlugins]);

  useEffect(() => {
    if (!selectedN8nId && n8nPlugins.length > 0) {
      setSelectedN8nId(n8nPlugins[0].id);
    }
  }, [n8nPlugins, selectedN8nId]);

  useEffect(() => {
    const unsub = subscribeFirebaseAuth((signedInUser) => {
      const memToken = getWorkspaceAccessToken();
      if (signedInUser && memToken) {
        setUser(signedInUser);
        setToken(memToken);
      } else {
        setUser(null);
        setToken(null);
      }
      setIsCheckingAuth(false);
    });
    return unsub;
  }, []);

  const handleApiError = useCallback((err: unknown, fallback: string): string => {
    if (err instanceof WorkspaceApiError && err.status === 401) {
      clearWorkspaceAccessToken();
      setToken(null);
      setAuthNotice("Your Google Workspace session expired. Please sign in again.");
      return err.message;
    }
    return err instanceof Error ? err.message : fallback;
  }, []);

  const loadGmail = useCallback(
    async (activeToken: string, query = "") => {
      setGmailLoading(true);
      setGmailError(null);
      try {
        const list = await listGmailMessages(activeToken, query, 15);
        setGmailMessages(list);
      } catch (err) {
        setGmailError(handleApiError(err, "Could not load Gmail messages."));
      } finally {
        setGmailLoading(false);
      }
    },
    [handleApiError]
  );

  const loadCalendar = useCallback(
    async (activeToken: string) => {
      setCalLoading(true);
      setCalError(null);
      try {
        const list = await listCalendarEvents(activeToken, 15);
        setEvents(list);
      } catch (err) {
        setCalError(handleApiError(err, "Could not load Calendar events."));
      } finally {
        setCalLoading(false);
      }
    },
    [handleApiError]
  );

  const loadDrive = useCallback(
    async (activeToken: string, query = "") => {
      setDriveLoading(true);
      setDriveError(null);
      try {
        const files = await listDriveFiles(activeToken, query, 20);
        setDriveFiles(files);
      } catch (err) {
        setDriveError(handleApiError(err, "Could not load Drive files."));
      } finally {
        setDriveLoading(false);
      }
    },
    [handleApiError]
  );

  useEffect(() => {
    if (!token) return;
    if (wsTab === "gmail" && gmailMessages.length === 0 && !gmailLoading && !gmailError) {
      void loadGmail(token, gmailQuery);
    } else if (wsTab === "calendar" && events.length === 0 && !calLoading && !calError) {
      void loadCalendar(token);
    } else if (wsTab === "drive" && driveFiles.length === 0 && !driveLoading && !driveError) {
      void loadDrive(token, driveQuery);
    }
  }, [
    token,
    wsTab,
    gmailMessages.length,
    gmailLoading,
    gmailError,
    gmailQuery,
    events.length,
    calLoading,
    calError,
    driveFiles.length,
    driveLoading,
    driveError,
    driveQuery,
    loadGmail,
    loadCalendar,
    loadDrive,
  ]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    setNotice(null);
    try {
      const res = await signInWithGoogleWorkspace();
      setUser(res.user);
      setToken(res.accessToken);
      setGmailMessages([]);
      setEvents([]);
      setDriveFiles([]);
      setGmailError(null);
      setCalError(null);
      setDriveError(null);
    } catch (err) {
      setAuthNotice(
        err instanceof Error
          ? err.message
          : "Sign-in was cancelled or blocked. Please allow pop-ups and try again."
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutFirebase();
    clearWorkspaceAccessToken();
    setUser(null);
    setToken(null);
    setGmailMessages([]);
    setEvents([]);
    setDriveFiles([]);
    setSheetMeta(null);
    setSheetRows([]);
    setNotice(null);
  };

  const runConfirmed = async () => {
    if (!confirmDialog) return;
    setConfirmBusy(true);
    try {
      await confirmDialog.onConfirm();
      setConfirmDialog(null);
    } catch (err) {
      setNotice({
        type: "error",
        text: handleApiError(err, "Action failed."),
      });
      setConfirmDialog(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleToggleEmailBody = async (msgId: string) => {
    if (!token) return;
    if (expandedMsgId === msgId) {
      setExpandedMsgId(null);
      return;
    }
    setExpandedMsgId(msgId);
    if (expandedMsgBody[msgId]) return;
    setMsgBodyLoading(msgId);
    try {
      const body = await getGmailMessageBody(token, msgId);
      setExpandedMsgBody((prev) => ({ ...prev, [msgId]: body }));
    } catch (err) {
      setNotice({ type: "error", text: handleApiError(err, "Could not load email body.") });
    } finally {
      setMsgBodyLoading(null);
    }
  };

  const handleSaveDraft = async () => {
    if (!token) return;
    if (!mailTo.trim() || !mailSubject.trim()) {
      setNotice({ type: "error", text: "Recipient email and subject are required." });
      return;
    }
    setMailBusy(true);
    setNotice(null);
    try {
      await createGmailDraft(token, {
        to: mailTo.trim(),
        subject: mailSubject.trim(),
        body: mailBody,
      });
      setNotice({ type: "ok", text: `Saved draft to ${mailTo.trim()} in Gmail.` });
      setComposeOpen(false);
      setMailTo("");
      setMailSubject("");
      setMailBody("");
    } catch (err) {
      setNotice({ type: "error", text: handleApiError(err, "Could not save draft.") });
    } finally {
      setMailBusy(false);
    }
  };

  const requestSendEmail = () => {
    if (!token) return;
    if (!mailTo.trim() || !mailSubject.trim()) {
      setNotice({ type: "error", text: "Recipient email and subject are required." });
      return;
    }
    setConfirmDialog({
      title: "Send email via Gmail?",
      description: "This will immediately send an email from your connected Google account.",
      details: [
        `To: ${mailTo.trim()}`,
        `Subject: ${mailSubject.trim()}`,
        `Preview: ${(mailBody || "(Empty body)").slice(0, 140)}`,
      ],
      confirmLabel: "Send Email",
      onConfirm: async () => {
        await sendGmailMessage(token, {
          to: mailTo.trim(),
          subject: mailSubject.trim(),
          body: mailBody,
        });
        setNotice({ type: "ok", text: `Email sent to ${mailTo.trim()}.` });
        setComposeOpen(false);
        setMailTo("");
        setMailSubject("");
        setMailBody("");
        void loadGmail(token, gmailQuery);
      },
    });
  };

  const requestCreateEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (!newEventTitle.trim() || !newEventStart || !newEventEnd) {
      setNotice({ type: "error", text: "Event title, start time, and end time are required." });
      return;
    }
    const startDate = new Date(newEventStart);
    const endDate = new Date(newEventEnd);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
      setNotice({ type: "error", text: "End time must be after start time." });
      return;
    }
    setConfirmDialog({
      title: "Create Google Calendar event?",
      description: "This will add a new event to your primary Google Calendar.",
      details: [
        `Title: ${newEventTitle.trim()}`,
        `Start: ${startDate.toLocaleString()}`,
        `End: ${endDate.toLocaleString()}`,
        ...(newEventLocation.trim() ? [`Location: ${newEventLocation.trim()}`] : []),
      ],
      confirmLabel: "Create Event",
      onConfirm: async () => {
        await createCalendarEvent(token, {
          summary: newEventTitle.trim(),
          location: newEventLocation.trim(),
          startIso: startDate.toISOString(),
          endIso: endDate.toISOString(),
        });
        setNotice({ type: "ok", text: `Created event "${newEventTitle.trim()}".` });
        setNewEventTitle("");
        setNewEventLocation("");
        await loadCalendar(token);
      },
    });
  };

  const requestDeleteEvent = (ev: CalendarEventItem) => {
    if (!token) return;
    setConfirmDialog({
      title: "Delete Calendar event?",
      description: "This will remove the event from your Google Calendar.",
      details: [
        `Event: ${ev.summary || "(Untitled event)"}`,
        `Time: ${formatEventTime(ev)}`,
      ],
      confirmLabel: "Delete Event",
      danger: true,
      onConfirm: async () => {
        await deleteCalendarEvent(token, ev.id);
        setNotice({ type: "ok", text: `Deleted event "${ev.summary || ev.id}".` });
        await loadCalendar(token);
      },
    });
  };

  const handleLoadSpreadsheet = async (overrideId?: string) => {
    if (!token) return;
    const id = (overrideId ?? sheetIdInput).trim();
    if (!id) {
      setSheetError("Enter a Google Spreadsheet ID or open one from the Drive tab.");
      return;
    }
    setSheetIdInput(id);
    setSheetLoading(true);
    setSheetError(null);
    setSheetRows([]);
    try {
      const meta = await getSpreadsheetMetadata(token, id);
      setSheetMeta(meta);
      const firstTab = meta.sheets[0]?.title || "";
      setSelectedSheetTitle(firstTab);
      if (firstTab) {
        const range = `'${firstTab.replace(/'/g, "''")}'!${sheetRangeSuffix.trim() || "A1:H25"}`;
        const values = await readSpreadsheetValues(token, meta.spreadsheetId, range);
        setSheetRows(values);
      }
    } catch (err) {
      setSheetMeta(null);
      setSheetError(handleApiError(err, "Could not load spreadsheet."));
    } finally {
      setSheetLoading(false);
    }
  };

  const handleReadSheetTab = async (tabTitle: string) => {
    if (!token || !sheetMeta) return;
    setSelectedSheetTitle(tabTitle);
    setSheetLoading(true);
    setSheetError(null);
    try {
      const range = `'${tabTitle.replace(/'/g, "''")}'!${sheetRangeSuffix.trim() || "A1:H25"}`;
      const values = await readSpreadsheetValues(token, sheetMeta.spreadsheetId, range);
      setSheetRows(values);
    } catch (err) {
      setSheetError(handleApiError(err, "Could not read sheet range."));
    } finally {
      setSheetLoading(false);
    }
  };

  const requestAppendSheetRow = (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !sheetMeta || !selectedSheetTitle) return;
    const values = appendRowInput
      .split(",")
      .map((s) => s.trim())
      .filter((s, idx, arr) => s.length > 0 || idx < arr.length - 1);
    if (values.length === 0 || values.every((v) => !v)) {
      setNotice({ type: "error", text: "Enter comma-separated values to append." });
      return;
    }
    setConfirmDialog({
      title: "Append row to Google Sheet?",
      description: "This will add a new row to the selected spreadsheet tab.",
      details: [
        `Spreadsheet: ${sheetMeta.title}`,
        `Tab: ${selectedSheetTitle}`,
        `Row values: ${values.join(" | ")}`,
      ],
      confirmLabel: "Append Row",
      onConfirm: async () => {
        const res = await appendSpreadsheetRow(
          token,
          sheetMeta.spreadsheetId,
          selectedSheetTitle,
          values
        );
        setNotice({
          type: "ok",
          text: `Appended row${res.updatedRange ? ` at ${res.updatedRange}` : ""}.`,
        });
        setAppendRowInput("");
        await handleReadSheetTab(selectedSheetTitle);
      },
    });
  };

  const handleCreateN8nWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!n8nName.trim() || !n8nUrl.trim()) {
      setNotice({ type: "error", text: "Webhook name and HTTPS n8n URL are required." });
      return;
    }
    setN8nSaving(true);
    setNotice(null);
    try {
      const resp = await authFetch("/api/plugins/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: n8nName.trim(),
          description: "n8n workflow connected to Google Workspace automation.",
          method: "POST",
          endpointUrl: n8nUrl.trim(),
          authType: n8nSecretValue.trim() ? "header" : "none",
          headerName: n8nSecretHeader.trim() || "X-Webhook-Secret",
          token: n8nSecretValue.trim() || undefined,
          defaultPayload: JSON.stringify(
            { event: "aether.workspace", source: "google_workspace" },
            null,
            2
          ),
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string; plugin?: CustomPluginItem };
      if (!resp.ok || !data.ok) {
        setNotice({ type: "error", text: data.error || "Failed to save n8n webhook." });
        return;
      }
      setNotice({ type: "ok", text: `Saved n8n workflow "${n8nName.trim()}".` });
      setN8nUrl("");
      setN8nSecretValue("");
      if (data.plugin?.id) setSelectedN8nId(data.plugin.id);
      await onRefreshCustomPlugins();
    } catch {
      setNotice({ type: "error", text: "Network error saving n8n webhook." });
    } finally {
      setN8nSaving(false);
    }
  };

  const triggerN8nWithPayload = useCallback(
    async (pluginId: string, payloadObj: Record<string, unknown>) => {
      setN8nRunningId(pluginId);
      setNotice(null);
      try {
        const resp = await authFetch(`/api/plugins/custom/${encodeURIComponent(pluginId)}/run`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ payload: JSON.stringify(payloadObj, null, 2) }),
        });
        const result = (await resp.json()) as CustomPluginRunResult;
        setN8nRunResults((prev) => ({ ...prev, [pluginId]: result }));
        setNotice({
          type: result.ok ? "ok" : "error",
          text: result.ok
            ? `n8n workflow triggered (HTTP ${result.statusCode ?? 200}, ${result.latencyMs}ms).`
            : result.error || "n8n workflow failed.",
        });
        await onRefreshCustomPlugins();
      } catch {
        setNotice({ type: "error", text: "Failed to trigger n8n webhook." });
      } finally {
        setN8nRunningId(null);
      }
    },
    [onRefreshCustomPlugins]
  );

  const requestSendToN8n = (eventLabel: string, payloadObj: Record<string, unknown>) => {
    const target = n8nPlugins.find((p) => p.id === selectedN8nId) || n8nPlugins[0];
    if (!target) {
      setWsTab("n8n");
      setNotice({ type: "error", text: "Add an n8n webhook first in the n8n tab." });
      return;
    }
    setConfirmDialog({
      title: `Send ${eventLabel} to n8n?`,
      description: `This will POST live Google Workspace data to "${target.name}".`,
      details: [
        `Target: ${target.endpointUrl}`,
        `Payload: ${JSON.stringify(payloadObj).slice(0, 180)}`,
      ],
      confirmLabel: "Trigger n8n",
      onConfirm: async () => {
        await triggerN8nWithPayload(target.id, payloadObj);
      },
    });
  };

  const renderConfirmModal = () => {
    if (!confirmDialog) return null;
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
        <div className="w-full max-w-md rounded-2xl border border-neutral-700 bg-[#0d0d0f] p-5 shadow-2xl space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert
                className={`mt-0.5 h-5 w-5 shrink-0 ${
                  confirmDialog.danger ? "text-rose-400" : "text-sky-400"
                }`}
              />
              <div>
                <h3 className="text-sm font-semibold text-white">{confirmDialog.title}</h3>
                <p className="mt-1 text-xs text-neutral-400">{confirmDialog.description}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => !confirmBusy && setConfirmDialog(null)}
              className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-800 hover:text-white cursor-pointer"
              aria-label="Close confirmation dialog"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1 text-xs text-neutral-300 font-mono break-words">
            {confirmDialog.details.map((line, idx) => (
              <div key={idx}>{line}</div>
            ))}
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDialog(null)}
              disabled={confirmBusy}
              className="rounded-xl border border-neutral-700 bg-neutral-900 px-3.5 py-2 text-xs font-medium text-neutral-200 hover:bg-neutral-800 disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void runConfirmed()}
              disabled={confirmBusy}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer ${
                confirmDialog.danger
                  ? "bg-rose-600 text-white hover:bg-rose-500"
                  : "bg-white text-black hover:bg-neutral-200"
              }`}
            >
              {confirmBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{confirmDialog.confirmLabel}</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  if (isCheckingAuth) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-neutral-800 bg-[#0d0d0f] py-16 text-xs text-neutral-400">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Checking Google Workspace session...
      </div>
    );
  }

  // Signed-out connect screen (no fake/mock Workspace data)
  if (!token || !user) {
    return (
      <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-6 sm:p-8">
        <div className="mx-auto max-w-2xl text-center space-y-5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-neutral-700 bg-black text-white">
            <Mail className="h-5 w-5" />
          </div>
          <div className="space-y-2">
            <h2 className="font-display text-xl font-semibold text-white">
              Connect Google Workspace &amp; n8n
            </h2>
            <p className="text-sm text-neutral-400">
              Sign in with Google to let AETHER access your real Gmail, Google Calendar, Google Drive, and Google Sheets — and forward selected events straight into your n8n workflows. Every send, create, update, or delete asks for your confirmation first.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-left">
            {[
              { icon: Mail, title: "Gmail", desc: "Read, draft & send" },
              { icon: CalendarIcon, title: "Calendar", desc: "View, add & remove" },
              { icon: HardDrive, title: "Drive", desc: "Browse & search" },
              { icon: FileSpreadsheet, title: "Sheets", desc: "Read & append rows" },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-xl border border-neutral-800 bg-black p-3"
                >
                  <Icon className="h-4 w-4 text-neutral-200 mb-1.5" />
                  <div className="text-xs font-semibold text-white">{item.title}</div>
                  <div className="text-[11px] text-neutral-400">{item.desc}</div>
                </div>
              );
            })}
          </div>

          {authNotice && (
            <div className="mx-auto max-w-md rounded-xl border border-amber-500/40 bg-amber-950/20 px-3.5 py-2.5 text-xs text-amber-200">
              {authNotice}
            </div>
          )}

          <div className="flex flex-col items-center gap-3 pt-1">
            <GoogleSignInButton onClick={() => void handleSignIn()} loading={isSigningIn} />
            <p className="text-[11px] text-neutral-500">
              Access tokens stay in memory only and are cleared when you sign out or refresh.
            </p>
          </div>

          <div className="border-t border-neutral-800 pt-4 text-xs text-neutral-400">
            Want to configure n8n webhooks without signing into Google?{" "}
            <button
              type="button"
              onClick={onOpenWebhooksTab}
              className="text-white underline underline-offset-4 hover:text-neutral-200 cursor-pointer"
            >
              Open Webhooks &amp; APIs
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {renderConfirmModal()}

      {/* Connected account bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-800 bg-[#0d0d0f] px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-emerald-500/40 bg-emerald-950/30 text-emerald-400 text-xs font-semibold">
            {(user.displayName || user.email || "G").charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-white">
              {user.displayName || "Google Account"}
            </div>
            <div className="truncate text-[11px] text-neutral-400">{user.email}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {n8nPlugins.length > 0 && (
            <select
              value={selectedN8nId}
              onChange={(e) => setSelectedN8nId(e.target.value)}
              className="rounded-xl border border-neutral-700 bg-black px-2.5 py-1.5 text-[11px] text-neutral-200"
              aria-label="Default n8n target workflow"
            >
              {n8nPlugins.map((p) => (
                <option key={p.id} value={p.id}>
                  n8n: {p.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-700 bg-black px-3 py-1.5 text-[11px] font-medium text-neutral-300 hover:border-neutral-500 hover:text-white cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Disconnect</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-start justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
            notice.type === "ok"
              ? "border-emerald-500/35 bg-emerald-950/20 text-emerald-200"
              : "border-rose-500/40 bg-rose-950/30 text-rose-200"
          }`}
        >
          <div className="flex items-start gap-2">
            {notice.type === "ok" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 text-rose-400 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-neutral-400 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: "gmail" as const, label: "Gmail", icon: Mail },
            { id: "calendar" as const, label: "Calendar", icon: CalendarIcon },
            { id: "drive" as const, label: "Drive", icon: HardDrive },
            { id: "sheets" as const, label: "Sheets", icon: FileSpreadsheet },
            { id: "n8n" as const, label: `n8n (${n8nPlugins.length})`, icon: Webhook },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = wsTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setWsTab(tab.id)}
              className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? "bg-white text-black"
                  : "border border-neutral-800 bg-[#0d0d0f] text-neutral-300 hover:border-neutral-600 hover:text-white"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* GMAIL */}
      {wsTab === "gmail" && (
        <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadGmail(token, gmailQuery);
              }}
              className="flex flex-1 min-w-[200px] items-center gap-2"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-500" />
                <input
                  value={gmailQuery}
                  onChange={(e) => setGmailQuery(e.target.value)}
                  placeholder="Search Gmail (e.g. is:unread, invoice)..."
                  className="w-full rounded-xl border border-neutral-800 bg-black py-2 pl-8 pr-3 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={gmailLoading}
                className="rounded-xl border border-neutral-700 bg-black px-3 py-2 text-xs text-neutral-200 hover:border-neutral-500 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${gmailLoading ? "animate-spin" : ""}`} />
              </button>
            </form>
            <button
              type="button"
              onClick={() => setComposeOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Compose</span>
            </button>
          </div>

          {composeOpen && (
            <div className="rounded-xl border border-neutral-700 bg-black p-3.5 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="email"
                  value={mailTo}
                  onChange={(e) => setMailTo(e.target.value)}
                  placeholder="To (e.g. name@example.com)"
                  className="rounded-lg border border-neutral-800 bg-[#0d0d0f] px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-neutral-600"
                />
                <input
                  type="text"
                  value={mailSubject}
                  onChange={(e) => setMailSubject(e.target.value)}
                  placeholder="Subject"
                  className="rounded-lg border border-neutral-800 bg-[#0d0d0f] px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-neutral-600"
                />
              </div>
              <textarea
                rows={4}
                value={mailBody}
                onChange={(e) => setMailBody(e.target.value)}
                placeholder="Write your email message..."
                className="w-full rounded-lg border border-neutral-800 bg-[#0d0d0f] px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-neutral-600"
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setComposeOpen(false)}
                  className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300 hover:bg-neutral-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveDraft()}
                  disabled={mailBusy}
                  className="rounded-lg border border-neutral-600 bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50 cursor-pointer"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  onClick={requestSendEmail}
                  disabled={mailBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Send</span>
                </button>
              </div>
            </div>
          )}

          {gmailError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200 flex items-center justify-between gap-2">
              <span>{gmailError}</span>
              <button
                type="button"
                onClick={() => void loadGmail(token, gmailQuery)}
                className="underline cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {gmailLoading && gmailMessages.length === 0 ? (
            <div className="space-y-2">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-14 animate-pulse rounded-xl bg-neutral-900" />
              ))}
            </div>
          ) : gmailMessages.length === 0 ? (
            <div className="rounded-xl border border-dashed border-neutral-800 py-8 text-center text-xs text-neutral-500">
              No Gmail messages found.
            </div>
          ) : (
            <div className="space-y-2">
              {gmailMessages.map((msg) => {
                const isOpen = expandedMsgId === msg.id;
                return (
                  <div
                    key={msg.id}
                    className="rounded-xl border border-neutral-800 bg-black p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleEmailBody(msg.id)}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="truncate text-xs font-semibold text-white">
                          {msg.subject}
                        </div>
                        <div className="truncate text-[11px] text-neutral-400">
                          {msg.from} {msg.date ? `· ${msg.date}` : ""}
                        </div>
                        {!isOpen && msg.snippet && (
                          <div className="mt-1 line-clamp-1 text-[11px] text-neutral-500">
                            {msg.snippet}
                          </div>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          requestSendToN8n("Gmail message", {
                            event: "gmail.message",
                            id: msg.id,
                            from: msg.from,
                            subject: msg.subject,
                            date: msg.date,
                            snippet: msg.snippet,
                          })
                        }
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-neutral-800 bg-[#0d0d0f] px-2.5 py-1 text-[11px] text-neutral-300 hover:border-neutral-600 hover:text-white cursor-pointer"
                      >
                        <Webhook className="h-3 w-3" />
                        <span>Send to n8n</span>
                      </button>
                    </div>
                    {isOpen && (
                      <div className="border-t border-neutral-800 pt-2 text-xs text-neutral-300 whitespace-pre-wrap break-words max-h-60 overflow-y-auto">
                        {msgBodyLoading === msg.id ? (
                          <span className="inline-flex items-center gap-1.5 text-neutral-500">
                            <Loader2 className="h-3 w-3 animate-spin" /> Loading message...
                          </span>
                        ) : (
                          expandedMsgBody[msg.id] || msg.snippet || "(No text content)"
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* CALENDAR */}
      {wsTab === "calendar" && (
        <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-4">
          <form
            onSubmit={requestCreateEvent}
            className="rounded-xl border border-neutral-800 bg-black p-3.5 space-y-2.5"
          >
            <div className="text-xs font-semibold text-white">New Calendar Event</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                value={newEventTitle}
                onChange={(e) => setNewEventTitle(e.target.value)}
                placeholder="Event title"
                className="rounded-lg border border-neutral-800 bg-[#0d0d0f] px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-neutral-600"
              />
              <input
                value={newEventLocation}
                onChange={(e) => setNewEventLocation(e.target.value)}
                placeholder="Location (optional)"
                className="rounded-lg border border-neutral-800 bg-[#0d0d0f] px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-neutral-600"
              />
              <input
                type="datetime-local"
                value={newEventStart}
                onChange={(e) => setNewEventStart(e.target.value)}
                className="rounded-lg border border-neutral-800 bg-[#0d0d0f] px-3 py-2 text-xs text-white focus:outline-none focus:border-neutral-600"
              />
              <input
                type="datetime-local"
                value={newEventEnd}
                onChange={(e) => setNewEventEnd(e.target.value)}
                className="rounded-lg border border-neutral-800 bg-[#0d0d0f] px-3 py-2 text-xs text-white focus:outline-none focus:border-neutral-600"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => void loadCalendar(token)}
                disabled={calLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-800 px-3 py-1.5 text-xs text-neutral-300 hover:border-neutral-600 cursor-pointer"
              >
                <RefreshCw className={`h-3 w-3 ${calLoading ? "animate-spin" : ""}`} />
                <span>Refresh</span>
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Event</span>
              </button>
            </div>
          </form>

          {calError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200 flex items-center justify-between">
              <span>{calError}</span>
              <button
                type="button"
                onClick={() => void loadCalendar(token)}
                className="underline cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {calLoading && events.length === 0 ? (
            <div className="space-y-2">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-14 animate-pulse rounded-xl bg-neutral-900" />
              ))}
            </div>
          ) : events.length === 0 ? (
            <div className="rounded-xl border border-dashed border-neutral-800 py-8 text-center text-xs text-neutral-500">
              No upcoming events in your primary Google Calendar.
            </div>
          ) : (
            <div className="space-y-2">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-800 bg-black p-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-white">
                      {ev.summary || "(Untitled event)"}
                    </div>
                    <div className="text-[11px] text-neutral-400">
                      {formatEventTime(ev)}
                      {ev.location ? ` · ${ev.location}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        requestSendToN8n("Calendar event", {
                          event: "calendar.event",
                          id: ev.id,
                          summary: ev.summary,
                          start: ev.start,
                          end: ev.end,
                          location: ev.location || "",
                        })
                      }
                      className="rounded-lg border border-neutral-800 bg-[#0d0d0f] px-2.5 py-1 text-[11px] text-neutral-300 hover:border-neutral-600 cursor-pointer"
                    >
                      n8n
                    </button>
                    {isSafeHttpUrl(ev.htmlLink) && (
                      <a
                        href={ev.htmlLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg border border-neutral-800 bg-[#0d0d0f] p-1.5 text-neutral-300 hover:border-neutral-600 hover:text-white"
                        title="Open in Google Calendar"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => requestDeleteEvent(ev)}
                      className="rounded-lg border border-neutral-800 bg-[#0d0d0f] p-1.5 text-rose-400 hover:border-rose-500/50 cursor-pointer"
                      title="Delete event"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* DRIVE */}
      {wsTab === "drive" && (
        <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadDrive(token, driveQuery);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-500" />
              <input
                value={driveQuery}
                onChange={(e) => setDriveQuery(e.target.value)}
                placeholder="Search Google Drive files by name..."
                className="w-full rounded-xl border border-neutral-800 bg-black py-2 pl-8 pr-3 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={driveLoading}
              className="rounded-xl border border-neutral-700 bg-black px-3 py-2 text-xs text-neutral-200 hover:border-neutral-500 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${driveLoading ? "animate-spin" : ""}`} />
            </button>
          </form>

          {driveError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200 flex items-center justify-between">
              <span>{driveError}</span>
              <button
                type="button"
                onClick={() => void loadDrive(token, driveQuery)}
                className="underline cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {driveLoading && driveFiles.length === 0 ? (
            <div className="space-y-2">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-12 animate-pulse rounded-xl bg-neutral-900" />
              ))}
            </div>
          ) : driveFiles.length === 0 ? (
            <div className="rounded-xl border border-dashed border-neutral-800 py-8 text-center text-xs text-neutral-500">
              No matching files found in Google Drive.
            </div>
          ) : (
            <div className="space-y-2">
              {driveFiles.map((file) => {
                const isSheet = file.mimeType === SHEET_MIME;
                return (
                  <div
                    key={file.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-800 bg-black p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {isSheet ? (
                          <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        ) : (
                          <FolderOpen className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
                        )}
                        <span className="truncate text-xs font-semibold text-white">
                          {file.name}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-neutral-500">
                        {file.modifiedTime
                          ? `Modified ${new Date(file.modifiedTime).toLocaleDateString()}`
                          : file.mimeType}
                        {file.size ? ` · ${formatFileSize(file.size)}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {isSheet && (
                        <button
                          type="button"
                          onClick={() => {
                            setWsTab("sheets");
                            void handleLoadSpreadsheet(file.id);
                          }}
                          className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                        >
                          Open Sheet
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          requestSendToN8n("Drive file", {
                            event: "drive.file",
                            id: file.id,
                            name: file.name,
                            mimeType: file.mimeType,
                            webViewLink: file.webViewLink || "",
                          })
                        }
                        className="rounded-lg border border-neutral-800 bg-[#0d0d0f] px-2.5 py-1 text-[11px] text-neutral-300 hover:border-neutral-600 cursor-pointer"
                      >
                        n8n
                      </button>
                      {isSafeHttpUrl(file.webViewLink) && (
                        <a
                          href={file.webViewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg border border-neutral-800 bg-[#0d0d0f] p-1.5 text-neutral-300 hover:border-neutral-600 hover:text-white"
                          title="Open in Google Drive"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* SHEETS */}
      {wsTab === "sheets" && (
        <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleLoadSpreadsheet();
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              value={sheetIdInput}
              onChange={(e) => setSheetIdInput(e.target.value)}
              placeholder="Paste Spreadsheet ID (or click 'Open Sheet' in Drive)"
              className="flex-1 min-w-[220px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
            />
            <input
              value={sheetRangeSuffix}
              onChange={(e) => setSheetRangeSuffix(e.target.value)}
              placeholder="A1:H25"
              className="w-24 rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white font-mono focus:border-neutral-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sheetLoading}
              className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
            >
              {sheetLoading ? "Loading..." : "Load Sheet"}
            </button>
          </form>

          {sheetError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
              {sheetError}
            </div>
          )}

          {sheetMeta && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-white">{sheetMeta.title}</div>
                <div className="flex flex-wrap gap-1.5">
                  {sheetMeta.sheets.map((s) => (
                    <button
                      key={s.sheetId}
                      type="button"
                      onClick={() => void handleReadSheetTab(s.title)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                        selectedSheetTitle === s.title
                          ? "bg-white text-black"
                          : "border border-neutral-800 bg-black text-neutral-300 hover:border-neutral-600"
                      }`}
                    >
                      {s.title}
                    </button>
                  ))}
                </div>
              </div>

              {sheetRows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-neutral-800 py-6 text-center text-xs text-neutral-500">
                  No values in this range.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-neutral-800 bg-black">
                  <table className="w-full text-left text-[11px] text-neutral-300">
                    <tbody>
                      {sheetRows.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className={
                            rIdx === 0
                              ? "border-b border-neutral-800 bg-neutral-900/70 font-semibold text-white"
                              : "border-b border-neutral-900"
                          }
                        >
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="px-3 py-1.5 whitespace-nowrap">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <form onSubmit={requestAppendSheetRow} className="flex flex-wrap items-center gap-2">
                <input
                  value={appendRowInput}
                  onChange={(e) => setAppendRowInput(e.target.value)}
                  placeholder="Append row values separated by commas (e.g. Task, Done, Today)"
                  className="flex-1 min-w-[220px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Append Row</span>
                </button>
              </form>
            </div>
          )}

          {!sheetMeta && !sheetLoading && !sheetError && (
            <div className="rounded-xl border border-dashed border-neutral-800 py-8 text-center text-xs text-neutral-500">
              Load a spreadsheet by ID, or pick one from the Drive tab to read tabs and append rows.
            </div>
          )}
        </section>
      )}

      {/* N8N WORKFLOWS */}
      {wsTab === "n8n" && (
        <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-4">
          <form
            onSubmit={handleCreateN8nWebhook}
            className="rounded-xl border border-neutral-800 bg-black p-3.5 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-white">Add n8n Webhook Workflow</div>
              <button
                type="button"
                onClick={onOpenWebhooksTab}
                className="text-[11px] text-neutral-400 underline underline-offset-4 hover:text-white cursor-pointer"
              >
                Manage all webhooks
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                value={n8nName}
                onChange={(e) => setN8nName(e.target.value)}
                placeholder="Workflow name"
                className="rounded-lg border border-neutral-800 bg-[#0d0d0f] px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-neutral-600"
              />
              <input
                type="url"
                value={n8nUrl}
                onChange={(e) => setN8nUrl(e.target.value)}
                placeholder="https://your-instance.app.n8n.cloud/webhook/..."
                className="rounded-lg border border-neutral-800 bg-[#0d0d0f] px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-neutral-600"
              />
              <input
                value={n8nSecretHeader}
                onChange={(e) => setN8nSecretHeader(e.target.value)}
                placeholder="Header name (optional, e.g. X-Webhook-Secret)"
                className="rounded-lg border border-neutral-800 bg-[#0d0d0f] px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-neutral-600"
              />
              <input
                type="password"
                value={n8nSecretValue}
                onChange={(e) => setN8nSecretValue(e.target.value)}
                placeholder="Webhook secret (stored encrypted on server)"
                className="rounded-lg border border-neutral-800 bg-[#0d0d0f] px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-neutral-600"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={n8nSaving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
              >
                {n8nSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                <span>Save n8n Workflow</span>
              </button>
            </div>
          </form>

          {n8nPlugins.length === 0 ? (
            <div className="rounded-xl border border-dashed border-neutral-800 py-8 text-center text-xs text-neutral-500">
              No n8n webhooks saved yet. Add a public HTTPS n8n webhook URL above to trigger automations from Gmail, Calendar, and Drive.
            </div>
          ) : (
            <div className="space-y-2">
              {n8nPlugins.map((plugin) => {
                const runRes = n8nRunResults[plugin.id];
                return (
                  <div
                    key={plugin.id}
                    className="rounded-xl border border-neutral-800 bg-black p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-white">
                          {plugin.name}
                        </div>
                        <div className="truncate font-mono text-[11px] text-neutral-500">
                          {plugin.method} · {plugin.endpointUrl}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={n8nRunningId === plugin.id || !plugin.enabled}
                        onClick={() =>
                          void triggerN8nWithPayload(plugin.id, {
                            event: "aether.workspace.test",
                            source: "google_workspace",
                            userEmail: user.email,
                            timestamp: new Date().toISOString(),
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[11px] font-semibold text-black hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
                      >
                        {n8nRunningId === plugin.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Play className="h-3 w-3" />
                        )}
                        <span>Run Test</span>
                      </button>
                    </div>
                    {runRes && (
                      <div
                        className={`rounded-lg border px-2.5 py-2 font-mono text-[11px] whitespace-pre-wrap break-words ${
                          runRes.ok
                            ? "border-emerald-500/30 bg-emerald-950/20 text-emerald-200"
                            : "border-rose-500/30 bg-rose-950/20 text-rose-200"
                        }`}
                      >
                        {runRes.ok
                          ? runRes.preview || `OK (${runRes.statusCode ?? 200})`
                          : runRes.error || "Execution failed."}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
