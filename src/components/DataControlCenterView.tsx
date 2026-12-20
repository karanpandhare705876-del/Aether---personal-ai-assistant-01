import React, { useEffect, useMemo, useState } from "react";
import {
  Bell,
  CheckCircle2,
  Download,
  Flag,
  MessageSquare,
  PauseCircle,
  Play,
  RotateCcw,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Upload,
  User,
  GitBranch,
  FileArchive,
  RefreshCw,
  Cloud,
  CloudOff,
  LogIn,
  LogOut,
} from "lucide-react";
import type { FirebaseUser } from "../firebase";
import type { HybridSyncStatus } from "../utils/hybridSync";
import { authFetch } from "../utils/apiClient";
import {
  AetherMemoryPreferences,
  ChatConversation,
  ChatFeedbackEntry,
  ChatProject,
  LibraryItem,
  ProactiveFriendSettings,
  TaskManagerItem,
  UserProfileState,
  VoiceSettingsState,
} from "../types/aether";
import {
  AetherSafeBackupPayload,
  aetherFeedbackStore,
} from "../architecture/aetherCapabilities";
import { LANGUAGE_OPTIONS } from "../utils/voiceProfiles";

interface DataControlCenterViewProps {
  userProfile: UserProfileState;
  onUpdateUserProfile: (next: UserProfileState) => void;
  conversations: ChatConversation[];
  onDeleteConversation: (id: string) => void;
  onClearAllConversations: () => void;
  memoryPrefs: AetherMemoryPreferences;
  onUpdateMemoryPrefs: (next: AetherMemoryPreferences) => void;
  feedbackEntries: ChatFeedbackEntry[];
  onDeleteFeedbackEntry: (id: string) => void;
  onClearFeedback: () => void;
  libraryItems: LibraryItem[];
  onDeleteLibraryItem: (id: string) => void;
  chatProjects: ChatProject[];
  voiceSettings: VoiceSettingsState;
  tasks: TaskManagerItem[];
  onClearTasks: () => void;
  onRestoreBackup: (payload: AetherSafeBackupPayload) => void;
  firebaseUser?: FirebaseUser | null;
  syncStatus?: HybridSyncStatus;
  onSignInGoogle?: () => Promise<void> | void;
  onSignOutGoogle?: () => Promise<void> | void;
  onTriggerSync?: () => Promise<void> | void;
  onToggleAutoSync?: (next: boolean) => void;
  onClearCloudBackup?: () => Promise<void> | void;
}

export const DataControlCenterView: React.FC<DataControlCenterViewProps> = ({
  userProfile,
  onUpdateUserProfile,
  conversations,
  onDeleteConversation,
  onClearAllConversations,
  memoryPrefs,
  onUpdateMemoryPrefs,
  feedbackEntries,
  onDeleteFeedbackEntry,
  onClearFeedback,
  libraryItems,
  onDeleteLibraryItem,
  chatProjects,
  voiceSettings,
  tasks,
  onClearTasks,
  onRestoreBackup,
  firebaseUser = null,
  syncStatus,
  onSignInGoogle,
  onSignOutGoogle,
  onTriggerSync,
  onToggleAutoSync,
  onClearCloudBackup,
}) => {
  const [tab, setTab] = useState<"profile" | "data" | "feedback">("profile");
  const [searchQuery, setSearchQuery] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [newNote, setNewNote] = useState("");
  const [proactiveSettings, setProactiveSettings] = useState<ProactiveFriendSettings | null>(null);
  const [proactiveStatusText, setProactiveStatusText] = useState<string>("");
  const [browserNotifPermission, setBrowserNotifPermission] = useState<string>(() =>
    typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported"
  );
  const [gitStatus, setGitStatus] = useState<{
    gitInitialized: boolean;
    branch: string | null;
    lastCommit: string | null;
    dirtyCount: number;
    safeForGithubPush: boolean;
    warnings: string[];
  } | null>(null);
  const [zipBase64Pending, setZipBase64Pending] = useState<string | null>(null);
  const [zipImportReport, setZipImportReport] = useState<{
    ok: boolean;
    appliedRestore: boolean;
    fileCount: number;
    restoredCount: number;
    skippedSensitiveCount: number;
    backupDirectory: string | null;
    missingCoreFiles: string[];
    unsafeEntries: string[];
    warnings: string[];
    errors: string[];
    verification: { summary: string };
    packageInfo: { name?: string; version?: string; dependenciesCount: number } | null;
  } | null>(null);
  const [zipBusy, setZipBusy] = useState(false);

  const loadGitStatus = async () => {
    try {
      const resp = await authFetch("/api/system/git-status");
      if (resp.ok) {
        const d = (await resp.json()) as { status?: typeof gitStatus };
        if (d.status) setGitStatus(d.status);
      }
    } catch {
      // Ignore offline check error
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/proactive/notifications")
      .then((r) => r.json())
      .then((data: { ok?: boolean; settings?: ProactiveFriendSettings; lastCheckReason?: string }) => {
        if (!active) return;
        if (data.settings) setProactiveSettings(data.settings);
        if (data.lastCheckReason) setProactiveStatusText(data.lastCheckReason);
      })
      .catch(() => {
        // Ignore offline initial fetch
      });
    void loadGitStatus();
    return () => {
      active = false;
    };
  }, []);

  const updateProactive = async (patch: Partial<ProactiveFriendSettings>) => {
    setProactiveSettings((prev) => (prev ? { ...prev, ...patch } : prev));
    try {
      const resp = await fetch("/api/proactive/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = (await resp.json()) as { ok?: boolean; settings?: ProactiveFriendSettings };
      if (data.ok && data.settings) {
        setProactiveSettings(data.settings);
      }
    } catch {
      setNotice("Could not save Proactive Friend settings to server.");
    }
  };

  const handleEnableBrowserAlerts = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotice("Browser Notification API is not supported in this view.");
      return;
    }
    try {
      if ("serviceWorker" in navigator) {
        await navigator.serviceWorker.register("/sw.js");
      }
      const perm = await Notification.requestPermission();
      setBrowserNotifPermission(perm);
      setNotice(
        perm === "granted"
          ? "Browser notifications enabled and Service Worker ready."
          : `Browser notification permission is '${perm}'. In-app live SSE check-ins remain active.`
      );
    } catch {
      setNotice("Could not register browser notifications in this preview context.");
    }
  };

  const handleEvaluateProactiveNow = async () => {
    try {
      const resp = await fetch("/api/proactive/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ignoreTimers: true }),
      });
      const data = (await resp.json()) as {
        triggered?: boolean;
        blockedReason?: string;
        notification?: { title: string; message: string };
      };
      if (data.triggered && data.notification) {
        setProactiveStatusText(`Sent: ${data.notification.title} — ${data.notification.message}`);
        setNotice(`Check-in queued: "${data.notification.message}"`);
      } else {
        const reason = data.blockedReason || "No check-in eligible right now.";
        setProactiveStatusText(reason);
        setNotice(`Check-in paused/blocked: ${reason}`);
      }
    } catch {
      setNotice("Proactive evaluation request failed.");
    }
  };

  const metrics = useMemo(
    () => aetherFeedbackStore.computeEvaluationMetrics(feedbackEntries),
    [feedbackEntries]
  );

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [conversations, searchQuery]);

  const handleExportFullBackup = () => {
    const payload: AetherSafeBackupPayload = {
      version: 1,
      exportedAt: Date.now(),
      note: "AETHER Data & User Control Center Backup (API keys & secrets excluded).",
      memoryPrefs,
      voiceSettings,
      conversations,
      chatProjects,
      userProfile,
      feedbackEntries,
      tasks,
      libraryItems: libraryItems.slice(0, 40),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aether-data-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice("Exported safe workspace backup JSON (zero API keys included).");
  };

  const handleImportBackup = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<AetherSafeBackupPayload>;
      if (parsed.version !== 1 || !Array.isArray(parsed.conversations)) {
        throw new Error("Invalid backup file format.");
      }
      onRestoreBackup(parsed as AetherSafeBackupPayload);
      setNotice("Workspace backup restored safely.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to import backup.");
    }
  };

  const handleClearPluginLogs = async () => {
    await fetch("/api/plugins/logs", { method: "DELETE" });
    setNotice("Cleared server plugin audit logs.");
  };

  const handleValidateProjectZip = async (file: File | null, applyRestore = false) => {
    if (!file && !zipBase64Pending) return;
    setZipBusy(true);
    try {
      let b64 = zipBase64Pending || "";
      if (file) {
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result ?? ""));
          reader.readAsDataURL(file);
        });
        b64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
        setZipBase64Pending(b64);
      }
      const resp = await authFetch("/api/system/import-zip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          zipBase64: b64,
          applyRestore,
          runTypecheck: applyRestore,
        }),
      });
      const data = (await resp.json()) as {
        report?: typeof zipImportReport;
        error?: string;
      };
      if (data.report) {
        setZipImportReport(data.report);
        setNotice(
          data.report.appliedRestore
            ? `Restored ${data.report.restoredCount} verified files safely (rollback saved to ${data.report.backupDirectory}).`
            : data.report.ok
            ? `Validated ${data.report.fileCount} files in ZIP archive (dry run passed).`
            : `ZIP validation found ${data.report.errors.length} issue(s).`
        );
      } else {
        throw new Error(data.error || "ZIP validation failed.");
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Project ZIP import check failed.");
    } finally {
      setZipBusy(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-black p-4 sm:p-8 text-neutral-100">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-semibold text-white">
              Data & User Control Center
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-neutral-400">
              Manage your identity profile, privacy retention, chats, long-term memory, feedback records, and safe backups.
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-neutral-800 bg-[#0d0d0f] p-1 text-xs">
            {(
              [
                { id: "profile", label: "Profile & Privacy" },
                { id: "data", label: "Data Records" },
                { id: "feedback", label: `Feedback (${feedbackEntries.length})` },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[38px] rounded-lg px-3 py-1.5 font-medium cursor-pointer transition-colors ${
                  tab === item.id
                    ? "bg-white text-black"
                    : "text-neutral-400 hover:text-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {notice && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-neutral-700 bg-[#141416] px-4 py-3 text-xs text-white">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>{notice}</span>
            </span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-neutral-400 hover:text-white cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {tab === "profile" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
                <User className="h-4 w-4" />
                <span>User Identity & Preferences</span>
              </h2>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-neutral-400 mb-1">Display Name</label>
                  <input
                    type="text"
                    value={userProfile.displayName}
                    onChange={(e) =>
                      onUpdateUserProfile({
                        ...userProfile,
                        displayName: e.target.value,
                      })
                    }
                    placeholder="How AETHER should address you"
                    className="w-full min-h-[42px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-white focus:border-neutral-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-neutral-400 mb-1">Primary Role / Focus</label>
                  <input
                    type="text"
                    value={userProfile.roleOrFocus}
                    onChange={(e) =>
                      onUpdateUserProfile({
                        ...userProfile,
                        roleOrFocus: e.target.value,
                      })
                    }
                    placeholder="e.g., Full-stack Developer, Researcher, Founder"
                    className="w-full min-h-[42px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-white focus:border-neutral-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-neutral-400 mb-1">Preferred Language</label>
                    <select
                      value={userProfile.preferredLanguage}
                      onChange={(e) =>
                        onUpdateUserProfile({
                          ...userProfile,
                          preferredLanguage: e.target.value as UserProfileState["preferredLanguage"],
                        })
                      }
                      className="w-full min-h-[42px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-white focus:border-neutral-600 focus:outline-none"
                    >
                      {LANGUAGE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label} ({opt.nativeLabel})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-neutral-400 mb-1">Response Style</label>
                    <select
                      value={userProfile.responseStyle}
                      onChange={(e) =>
                        onUpdateUserProfile({
                          ...userProfile,
                          responseStyle: e.target.value as UserProfileState["responseStyle"],
                        })
                      }
                      className="w-full min-h-[42px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-white focus:border-neutral-600 focus:outline-none"
                    >
                      <option value="concise">Concise</option>
                      <option value="balanced">Balanced</option>
                      <option value="detailed">Detailed</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-neutral-400 mb-1">Personality Mode</label>
                    <select
                      value={userProfile.personalityMode ?? "companion"}
                      onChange={(e) =>
                        onUpdateUserProfile({
                          ...userProfile,
                          personalityMode: e.target.value as UserProfileState["personalityMode"],
                        })
                      }
                      className="w-full min-h-[42px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-white focus:border-neutral-600 focus:outline-none"
                    >
                      <option value="companion">Companion (Warm & Natural)</option>
                      <option value="professional">Professional & Direct</option>
                      <option value="mentor">Mentor & Teacher</option>
                      <option value="technical">Technical Partner</option>
                      <option value="creative">Creative Thinker</option>
                      <option value="calm">Calm & Grounded</option>
                    </select>
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
                <ShieldCheck className="h-4 w-4" />
                <span>Privacy & Data Retention</span>
              </h2>

              <div className="space-y-3 text-xs">
                <label className="flex items-center justify-between rounded-xl border border-neutral-800 bg-black p-3.5 cursor-pointer">
                  <div>
                    <div className="font-medium text-white">Save Chat History Locally</div>
                    <div className="text-neutral-400 mt-0.5">
                      When disabled, conversations stay in active memory only for this session.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={userProfile.saveChatHistory}
                    onChange={(e) =>
                      onUpdateUserProfile({
                        ...userProfile,
                        saveChatHistory: e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-white"
                  />
                </label>

                <div className="flex items-center justify-between rounded-xl border border-neutral-800 bg-black p-3.5">
                  <div>
                    <div className="font-medium text-white">Auto Retention Window</div>
                    <div className="text-neutral-400 mt-0.5">Days to keep saved conversation history</div>
                  </div>
                  <select
                    value={userProfile.retentionDays}
                    onChange={(e) =>
                      onUpdateUserProfile({
                        ...userProfile,
                        retentionDays: Number(e.target.value),
                      })
                    }
                    className="rounded-lg border border-neutral-800 bg-[#0d0d0f] px-2.5 py-1.5 text-white"
                  >
                    <option value={7}>7 days</option>
                    <option value={30}>30 days</option>
                    <option value={90}>90 days</option>
                    <option value={365}>365 days</option>
                  </select>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleExportFullBackup}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export Safe Backup</span>
                  </button>

                  <a
                    href="/api/system/export-github.zip"
                    download="aether-github-source.zip"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-neutral-800 bg-black px-3.5 py-2 text-xs font-medium text-white hover:border-neutral-600 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export GitHub Source ZIP</span>
                  </a>

                  <label className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-neutral-800 bg-black px-3.5 py-2 text-xs font-medium text-white hover:border-neutral-600 cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Restore Backup</span>
                    <input
                      type="file"
                      accept="application/json"
                      className="hidden"
                      onChange={(e) => {
                        void handleImportBackup(e.target.files?.[0] ?? null);
                        e.target.value = "";
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => void handleClearPluginLogs()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-neutral-800 bg-black px-3.5 py-2 text-xs text-neutral-300 hover:border-neutral-600 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Clear Plugin Logs</span>
                  </button>
                </div>

                {/* GitHub Portability & Project ZIP Import Validator */}
                <div className="rounded-xl border border-neutral-800 bg-black p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-medium text-white">
                      <GitBranch className="h-3.5 w-3.5 text-emerald-400" />
                      <span>GitHub &amp; Project ZIP Portability</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void loadGitStatus()}
                        className="inline-flex items-center gap-1 rounded-lg border border-neutral-800 px-2.5 py-1 text-[11px] text-neutral-300 hover:border-neutral-600 cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Check Git</span>
                      </button>
                      <label className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer">
                        <FileArchive className="h-3 w-3" />
                        <span>{zipBusy ? "Checking..." : "Validate Project ZIP"}</span>
                        <input
                          type="file"
                          accept=".zip,application/zip"
                          className="hidden"
                          onChange={(e) => {
                            void handleValidateProjectZip(e.target.files?.[0] ?? null, false);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  {gitStatus && (
                    <div className="text-[11px] text-neutral-400 space-y-1">
                      <div>
                        Safety Status:{" "}
                        <span className={gitStatus.safeForGithubPush ? "text-emerald-400 font-medium" : "text-amber-300 font-medium"}>
                          {gitStatus.safeForGithubPush ? "Safe for GitHub Push (zero secrets tracked)" : "Needs Attention"}
                        </span>
                        {gitStatus.branch ? ` · Branch: ${gitStatus.branch} (${gitStatus.dirtyCount} changed)` : ""}
                      </div>
                      {gitStatus.warnings.slice(0, 2).map((w, idx) => (
                        <div key={idx} className="text-neutral-500">• {w}</div>
                      ))}
                      <div className="pt-1 flex flex-wrap items-center gap-2 text-neutral-400">
                        <span>Secrets stay backend-only (.env / Secrets) and are never packed into GitHub ZIP exports.</span>
                        <a
                          href="/api/integrations/portable-config"
                          download="aether-api-config.json"
                          className="inline-flex items-center gap-1 rounded-md border border-neutral-700 px-2 py-0.5 text-[11px] text-neutral-200 hover:border-neutral-500 cursor-pointer"
                        >
                          <Download className="h-3 w-3" />
                          <span>Export API Config</span>
                        </a>
                      </div>
                    </div>
                  )}

                  {zipImportReport && (
                    <div className="rounded-lg border border-neutral-800 bg-[#0d0d0f] p-3 text-[11px] space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className={zipImportReport.ok ? "text-emerald-300 font-semibold" : "text-rose-300 font-semibold"}>
                          {zipImportReport.ok
                            ? `Validated ${zipImportReport.fileCount} safe source files`
                            : `Rejected (${zipImportReport.errors.length} error)`}
                        </span>
                        {zipImportReport.packageInfo && (
                          <span className="font-mono text-neutral-400">
                            {zipImportReport.packageInfo.name}@{zipImportReport.packageInfo.version} ({zipImportReport.packageInfo.dependenciesCount} deps)
                          </span>
                        )}
                      </div>
                      <div className="text-neutral-400">{zipImportReport.verification.summary}</div>
                      {zipImportReport.errors.map((errText, idx) => (
                        <div key={idx} className="text-rose-300">• {errText}</div>
                      ))}
                      {zipImportReport.warnings.map((warnText, idx) => (
                        <div key={idx} className="text-amber-300">• {warnText}</div>
                      ))}
                      {zipImportReport.ok && !zipImportReport.appliedRestore && zipBase64Pending && (
                        <div className="pt-1">
                          <button
                            type="button"
                            disabled={zipBusy}
                            onClick={() => void handleValidateProjectZip(null, true)}
                            className="rounded-lg bg-emerald-500 px-3 py-1 font-semibold text-black hover:bg-emerald-400 cursor-pointer"
                          >
                            Restore Verified Files (with Rollback Backup)
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Proactive AI Friend & Notification Engine (12 User Controls) */}
            {proactiveSettings && (
              <section className="lg:col-span-2 rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
                      <Bell className="h-4 w-4 text-sky-400" />
                      <span>Proactive AI Friend &amp; Notifications</span>
                    </h2>
                    <p className="mt-1 text-xs text-neutral-400">
                      Control when AERIS &amp; AETHER initiate friendly check-ins, project follow-ups, task reminders, and quiet hours.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleEnableBrowserAlerts()}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-neutral-700 bg-black px-3 py-1.5 text-xs text-neutral-200 hover:border-sky-500/60 cursor-pointer"
                    >
                      <Bell className="h-3.5 w-3.5 text-sky-400" />
                      <span>
                        Browser Alerts:{" "}
                        {browserNotifPermission === "granted"
                          ? "Allowed"
                          : browserNotifPermission === "denied"
                          ? "Blocked"
                          : "Enable"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleEvaluateProactiveNow()}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Evaluate Check-In Now</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                  <label className="flex items-center justify-between rounded-xl border border-neutral-800 bg-black p-3 cursor-pointer">
                    <div>
                      <div className="font-medium text-white">Proactive Friend Mode</div>
                      <div className="text-[11px] text-neutral-400">Allow AERIS to initiate helpful conversations</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={proactiveSettings.proactiveEnabled}
                      onChange={(e) => void updateProactive({ proactiveEnabled: e.target.checked })}
                      className="h-4 w-4 accent-sky-500"
                    />
                  </label>

                  <label className="flex items-center justify-between rounded-xl border border-neutral-800 bg-black p-3 cursor-pointer">
                    <div>
                      <div className="font-medium text-white">Automatic Check-ins</div>
                      <div className="text-[11px] text-neutral-400">Friendly daily or inactivity greetings</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={proactiveSettings.autoCheckIns}
                      onChange={(e) => void updateProactive({ autoCheckIns: e.target.checked })}
                      className="h-4 w-4 accent-sky-500"
                    />
                  </label>

                  <label className="flex items-center justify-between rounded-xl border border-neutral-800 bg-black p-3 cursor-pointer">
                    <div>
                      <div className="font-medium text-white">Do Not Disturb</div>
                      <div className="text-[11px] text-neutral-400">Silence all proactive check-ins immediately</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={proactiveSettings.doNotDisturb}
                      onChange={(e) => void updateProactive({ doNotDisturb: e.target.checked })}
                      className="h-4 w-4 accent-rose-500"
                    />
                  </label>

                  <label className="flex items-center justify-between rounded-xl border border-neutral-800 bg-black p-3 cursor-pointer">
                    <div>
                      <div className="font-medium text-white">Project Follow-up Alerts</div>
                      <div className="text-[11px] text-neutral-400">Remind about unfinished projects</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={proactiveSettings.projectFollowUps}
                      onChange={(e) => void updateProactive({ projectFollowUps: e.target.checked })}
                      className="h-4 w-4 accent-sky-500"
                    />
                  </label>

                  <label className="flex items-center justify-between rounded-xl border border-neutral-800 bg-black p-3 cursor-pointer">
                    <div>
                      <div className="font-medium text-white">Learning Reminders</div>
                      <div className="text-[11px] text-neutral-400">Gentle practice &amp; topic continuation</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={proactiveSettings.learningReminders}
                      onChange={(e) => void updateProactive({ learningReminders: e.target.checked })}
                      className="h-4 w-4 accent-sky-500"
                    />
                  </label>

                  <label className="flex items-center justify-between rounded-xl border border-neutral-800 bg-black p-3 cursor-pointer">
                    <div>
                      <div className="font-medium text-white">Task Reminders</div>
                      <div className="text-[11px] text-neutral-400">Check on pending tasks cleanly</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={proactiveSettings.taskReminders}
                      onChange={(e) => void updateProactive({ taskReminders: e.target.checked })}
                      className="h-4 w-4 accent-sky-500"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <label className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1">
                    <span className="block text-neutral-400">Daily Schedule Time</span>
                    <input
                      type="time"
                      value={proactiveSettings.dailyScheduleTime}
                      onChange={(e) => void updateProactive({ dailyScheduleTime: e.target.value })}
                      className="w-full rounded-lg border border-neutral-800 bg-[#0d0d0f] px-2.5 py-1.5 text-white"
                    />
                  </label>

                  <label className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1">
                    <span className="block text-neutral-400">Inactivity Delay (Minutes)</span>
                    <input
                      type="number"
                      min={1}
                      max={10080}
                      value={proactiveSettings.inactivityDelayMinutes}
                      onChange={(e) =>
                        void updateProactive({
                          inactivityDelayMinutes: Math.max(1, Number(e.target.value) || 60),
                        })
                      }
                      className="w-full rounded-lg border border-neutral-800 bg-[#0d0d0f] px-2.5 py-1.5 text-white"
                    />
                  </label>

                  <label className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1">
                    <span className="block text-neutral-400">Notification Frequency</span>
                    <select
                      value={proactiveSettings.frequency}
                      onChange={(e) =>
                        void updateProactive({
                          frequency: e.target.value as ProactiveFriendSettings["frequency"],
                        })
                      }
                      className="w-full rounded-lg border border-neutral-800 bg-[#0d0d0f] px-2.5 py-1.5 text-white"
                    >
                      <option value="low">Low (Once daily max)</option>
                      <option value="balanced">Balanced (Every 4h cooldown)</option>
                      <option value="frequent">Frequent (Every 1h cooldown)</option>
                    </select>
                  </label>

                  <div className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1.5">
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-neutral-300 font-medium">Quiet Hours</span>
                      <input
                        type="checkbox"
                        checked={proactiveSettings.quietHoursEnabled}
                        onChange={(e) =>
                          void updateProactive({ quietHoursEnabled: e.target.checked })
                        }
                        className="h-3.5 w-3.5 accent-sky-500"
                      />
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="time"
                        value={proactiveSettings.quietHoursStart}
                        onChange={(e) =>
                          void updateProactive({ quietHoursStart: e.target.value })
                        }
                        className="w-full rounded-lg border border-neutral-800 bg-[#0d0d0f] px-1.5 py-1 text-[11px] text-white"
                      />
                      <span className="text-neutral-500">–</span>
                      <input
                        type="time"
                        value={proactiveSettings.quietHoursEnd}
                        onChange={(e) =>
                          void updateProactive({ quietHoursEnd: e.target.value })
                        }
                        className="w-full rounded-lg border border-neutral-800 bg-[#0d0d0f] px-1.5 py-1 text-[11px] text-white"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-800 pt-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-neutral-400">
                      <PauseCircle className="h-3.5 w-3.5" />
                      <span>Pause All:</span>
                    </span>
                    {[
                      { label: "1 Hour", ms: 3600_000 },
                      { label: "4 Hours", ms: 4 * 3600_000 },
                      { label: "24 Hours", ms: 24 * 3600_000 },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => void updateProactive({ pauseAllUntil: Date.now() + opt.ms })}
                        className="rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-[11px] text-neutral-300 hover:border-neutral-600 cursor-pointer"
                      >
                        {opt.label}
                      </button>
                    ))}
                    {proactiveSettings.pauseAllUntil && proactiveSettings.pauseAllUntil > Date.now() && (
                      <button
                        type="button"
                        onClick={() => void updateProactive({ pauseAllUntil: null })}
                        className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-2.5 py-1 text-[11px] text-amber-200 cursor-pointer"
                      >
                        Resume Now
                      </button>
                    )}
                  </div>

                  {proactiveStatusText && (
                    <span className="text-[11px] text-neutral-400 truncate max-w-md">
                      {proactiveStatusText}
                    </span>
                  )}
                </div>
              </section>
            )}
          </div>
        )}

        {tab === "data" && (
          <div className="space-y-5">
            {/* Firebase Cloud Sync & Cross-Device Backup */}
            <section
              data-testid="firebase-hybrid-sync-panel"
              className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
                    {firebaseUser ? (
                      <Cloud className="h-4 w-4 text-sky-400" />
                    ) : (
                      <CloudOff className="h-4 w-4 text-neutral-500" />
                    )}
                    <span>Firebase Cloud Sync &amp; Cross-Device Backup</span>
                  </h2>
                  <p className="mt-1 text-xs text-neutral-400">
                    Local SQLite WAL stays authoritative offline; Cloud Firestore synchronizes conversations, projects, tasks, library metadata, and memory across devices with conflict resolution.
                  </p>
                </div>

                {firebaseUser ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={syncStatus?.syncing}
                      onClick={() => void onTriggerSync?.()}
                      data-testid="firebase-sync-now-btn"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${syncStatus?.syncing ? "animate-spin" : ""}`} />
                      <span>{syncStatus?.syncing ? "Syncing..." : "Sync Now"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onSignOutGoogle?.()}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-neutral-700 bg-black px-3 py-1.5 text-xs text-neutral-200 hover:border-neutral-500 cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void onSignInGoogle?.()}
                    data-testid="firebase-google-signin-btn"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#2563eb] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1d4ed8] cursor-pointer"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    <span>Sign In with Google</span>
                  </button>
                )}
              </div>

              {firebaseUser ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1">
                    <div className="text-[11px] text-neutral-400">Connected Account</div>
                    <div className="font-medium text-white truncate">
                      {firebaseUser.displayName || firebaseUser.email || firebaseUser.uid}
                    </div>
                    {firebaseUser.email && (
                      <div className="text-[11px] text-neutral-500 truncate">
                        {firebaseUser.email}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1">
                    <div className="text-[11px] text-neutral-400">Cloud Records &amp; Retries</div>
                    <div className="font-mono text-white tabular-nums text-[11px]">
                      {syncStatus?.cloudCounts.conversations ?? conversations.length} chats ·{" "}
                      {syncStatus?.cloudCounts.projects ?? chatProjects.length} projects ·{" "}
                      {syncStatus?.cloudCounts.tasks ?? tasks.length} tasks ·{" "}
                      {syncStatus?.cloudCounts.brainMemories ?? 0} memories ·{" "}
                      {syncStatus?.cloudCounts.knowledgeEntries ?? 0} knowledge
                    </div>
                    <div className="text-[11px] text-neutral-500">
                      {syncStatus?.lastSyncedAt
                        ? `Last synced: ${new Date(syncStatus.lastSyncedAt).toLocaleString()}`
                        : "Waiting for first cloud sync"}
                      {syncStatus && syncStatus.pendingRetries > 0
                        ? ` · ${syncStatus.pendingRetries} retry queued`
                        : ""}
                      {syncStatus && syncStatus.lastConflictCount > 0
                        ? ` · ${syncStatus.lastConflictCount} conflicts merged`
                        : ""}
                    </div>
                  </div>

                  <div className="rounded-xl border border-neutral-800 bg-black p-3 flex flex-col justify-between gap-2">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="font-medium text-white">Auto-Sync Changes</span>
                      <input
                        type="checkbox"
                        checked={syncStatus?.autoSyncEnabled ?? true}
                        onChange={(e) => onToggleAutoSync?.(e.target.checked)}
                        className="h-4 w-4 accent-sky-500"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => void onClearCloudBackup?.()}
                      className="self-start text-[11px] text-rose-400 hover:text-rose-300 cursor-pointer"
                    >
                      Delete Cloud Copy Only
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-neutral-800 bg-black px-3.5 py-2.5 text-xs text-neutral-400">
                  Local SQLite &amp; browser storage remain active even when signed out. Sign in with Google to enable encrypted multi-device Cloud Firestore backup and cross-device restore.
                </div>
              )}

              {syncStatus?.lastError && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 px-3 py-2 text-xs text-amber-200">
                  Sync paused/queued: {syncStatus.lastError}
                </div>
              )}
            </section>

            {/* Long-Term Memory Manager */}
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-white">
                  Long-Term Memory Notes ({memoryPrefs.notes.length})
                </h2>
                {memoryPrefs.notes.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateMemoryPrefs({ ...memoryPrefs, notes: [] })
                    }
                    className="text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
                  >
                    Clear All Memories
                  </button>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newNote.trim()) return;
                  onUpdateMemoryPrefs({
                    ...memoryPrefs,
                    notes: [newNote.trim(), ...memoryPrefs.notes],
                  });
                  setNewNote("");
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="Add an explicit memory note..."
                  className="flex-1 min-h-[40px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white focus:border-neutral-600 focus:outline-none"
                />
                <button
                  type="submit"
                  className="min-h-[40px] rounded-xl bg-white px-4 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                >
                  Save Note
                </button>
              </form>

              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {memoryPrefs.notes.length === 0 ? (
                  <p className="text-xs text-neutral-500">No stored memory notes yet.</p>
                ) : (
                  memoryPrefs.notes.map((note, idx) => (
                    <div
                      key={`${idx}-${note.slice(0, 14)}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-neutral-200"
                    >
                      <span>{note}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateMemoryPrefs({
                            ...memoryPrefs,
                            notes: memoryPrefs.notes.filter((_, i) => i !== idx),
                          })
                        }
                        className="p-1 text-neutral-500 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Chat History & Stored Assets */}
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
                  <MessageSquare className="h-4 w-4" />
                  <span>Saved Conversations ({conversations.length})</span>
                </h2>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search history..."
                    className="min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white focus:border-neutral-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={onClearAllConversations}
                    className="min-h-[38px] rounded-xl border border-rose-500/35 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                  >
                    Clear Chats
                  </button>
                  {tasks.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearTasks}
                      className="min-h-[38px] rounded-xl border border-neutral-800 px-3 py-1.5 text-xs text-neutral-300 hover:border-neutral-600 cursor-pointer"
                    >
                      Clear Tasks ({tasks.length})
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto">
                {filteredConversations.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-neutral-800 bg-black px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-white truncate">{c.title}</div>
                      <div className="text-[11px] text-neutral-500">
                        {c.messages.length} messages · {new Date(c.updatedAt).toLocaleString()}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteConversation(c.id)}
                      className="p-1.5 text-neutral-500 hover:text-rose-400 cursor-pointer"
                      aria-label={`Delete ${c.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {libraryItems.length > 0 && (
                <div className="border-t border-neutral-800 pt-3">
                  <div className="text-xs font-medium text-neutral-300 mb-2">
                    Library Files ({libraryItems.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto">
                    {libraryItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs"
                      >
                        <span className="truncate text-neutral-200">{item.name}</span>
                        <button
                          type="button"
                          onClick={() => onDeleteLibraryItem(item.id)}
                          className="p-1 text-neutral-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {tab === "feedback" && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4">
                <div className="text-[11px] text-neutral-400">Positive Likes</div>
                <div className="mt-1 text-xl font-semibold text-white tabular-nums">
                  {metrics.likes}
                </div>
              </div>
              <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4">
                <div className="text-[11px] text-neutral-400">Dislikes</div>
                <div className="mt-1 text-xl font-semibold text-white tabular-nums">
                  {metrics.dislikes}
                </div>
              </div>
              <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4">
                <div className="text-[11px] text-neutral-400">Reported</div>
                <div className="mt-1 text-xl font-semibold text-white tabular-nums">
                  {metrics.reports}
                </div>
              </div>
              <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4">
                <div className="text-[11px] text-neutral-400">Satisfaction</div>
                <div className="mt-1 text-xl font-semibold text-white tabular-nums">
                  {metrics.satisfactionPercent !== null
                    ? `${metrics.satisfactionPercent}%`
                    : "—"}
                </div>
              </div>
            </div>

            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-white">
                  Feedback & Adaptation History
                </h2>
                {feedbackEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearFeedback}
                    className="text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
                  >
                    Clear Feedback History
                  </button>
                )}
              </div>
              <p className="text-xs text-neutral-400">
                Feedback guides future response formatting and clarity rules locally. It does not claim to retrain underlying third-party model weights.
              </p>

              <div className="space-y-2 max-h-80 overflow-y-auto">
                {feedbackEntries.length === 0 ? (
                  <p className="text-xs text-neutral-500 py-4">
                    No ratings or reports submitted yet. Use Like, Dislike, or Report below any AI response.
                  </p>
                ) : (
                  feedbackEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-neutral-800 bg-black p-3.5 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-medium text-white">
                          {entry.rating === "like" ? (
                            <ThumbsUp className="h-3.5 w-3.5 text-emerald-400" />
                          ) : entry.rating === "dislike" ? (
                            <ThumbsDown className="h-3.5 w-3.5 text-amber-400" />
                          ) : (
                            <Flag className="h-3.5 w-3.5 text-rose-400" />
                          )}
                          <span className="capitalize">{entry.rating}</span>
                          {entry.reason && (
                            <span className="text-neutral-400">· {entry.reason}</span>
                          )}
                          {entry.modelUsed && (
                            <span className="text-neutral-500 font-mono text-[10px]">
                              ({entry.modelUsed})
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteFeedbackEntry(entry.id)}
                          className="p-1 text-neutral-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {entry.details && (
                        <p className="text-neutral-300">{entry.details}</p>
                      )}
                      <p className="text-[11px] text-neutral-500 line-clamp-2">
                        Reply snippet: {entry.responseSnippet}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
