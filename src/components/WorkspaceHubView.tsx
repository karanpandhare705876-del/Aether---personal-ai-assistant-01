import React, { useMemo, useState } from "react";
import {
  Search,
  Monitor,
  Workflow,
  Bell,
  Download,
  Upload,
  ShieldCheck,
  Smartphone,
  Play,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  ListTodo,
  Network,
  BarChart2,
  Calendar,
  Code2,
} from "lucide-react";
import { SourceExportMenu } from "./SourceExportMenu";
import {
  AetherMemoryPreferences,
  AetherNotificationItem,
  AetherWorkflow,
  ChatConversation,
  ChatFeedbackEntry,
  ChatProject,
  LibraryItem,
  ReminderRoutineItem,
  TaskManagerItem,
  VoiceSettingsState,
} from "../types/aether";
import {
  AETHER_5_PILLARS,
  AETHER_20_MODULAR_SYSTEMS,
  AetherSafeBackupPayload,
  aetherFeedbackStore,
  aetherReminderStore,
  aetherTaskStore,
  buildKnowledgeGraph,
  buildRemindersIcsContent,
  searchPersonalKnowledgeBase,
} from "../architecture/aetherCapabilities";

interface WorkspaceHubViewProps {
  libraryItems: LibraryItem[];
  chatProjects: ChatProject[];
  conversations: ChatConversation[];
  memoryPrefs: AetherMemoryPreferences;
  voiceSettings: VoiceSettingsState;
  workflows: AetherWorkflow[];
  notifications: AetherNotificationItem[];
  tasks: TaskManagerItem[];
  feedbackEntries: ChatFeedbackEntry[];
  onAddTask: (task: TaskManagerItem) => void;
  onToggleTaskStatus: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onCaptureScreenToChat: () => Promise<void>;
  onSendKnowledgeToChat: (prompt: string) => void;
  onAddWorkflow: (wf: AetherWorkflow) => void;
  onToggleWorkflow: (id: string) => void;
  onDeleteWorkflow: (id: string) => void;
  onRunWorkflow: (wf: AetherWorkflow) => Promise<void>;
  onMarkNotificationsRead: () => void;
  onRestoreBackup: (payload: AetherSafeBackupPayload) => void;
  onOpenVoiceSettings: () => void;
  onOpenIntegrations: () => void;
  onOpenIntelligenceLab?: () => void;
  onOpenMasterIde?: () => void;
}

export const WorkspaceHubView: React.FC<WorkspaceHubViewProps> = ({
  libraryItems,
  chatProjects,
  conversations,
  memoryPrefs,
  voiceSettings,
  workflows,
  notifications,
  tasks,
  feedbackEntries,
  onAddTask,
  onToggleTaskStatus,
  onDeleteTask,
  onCaptureScreenToChat,
  onSendKnowledgeToChat,
  onAddWorkflow,
  onToggleWorkflow,
  onDeleteWorkflow,
  onRunWorkflow,
  onMarkNotificationsRead,
  onRestoreBackup,
  onOpenVoiceSettings,
  onOpenIntegrations,
  onOpenIntelligenceLab,
  onOpenMasterIde,
}) => {
  const [knowledgeQuery, setKnowledgeQuery] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskPriority, setTaskPriority] = useState<TaskManagerItem["priority"]>("medium");
  const [wfName, setWfName] = useState("");
  const [wfPrompt, setWfPrompt] = useState("");
  const [wfInterval, setWfInterval] = useState(0);
  const [runningWfId, setRunningWfId] = useState<string | null>(null);
  const [reminders, setReminders] = useState<ReminderRoutineItem[]>(() => aetherReminderStore.load());
  const [reminderTitle, setReminderTitle] = useState("");
  const [reminderKind, setReminderKind] = useState<ReminderRoutineItem["kind"]>("reminder");
  const [reminderDueStr, setReminderDueStr] = useState("");
  const [notice, setNotice] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const knowledgeMatches = useMemo(
    () =>
      searchPersonalKnowledgeBase({
        query: knowledgeQuery,
        libraryItems,
        chatProjects,
        conversations,
      }),
    [knowledgeQuery, libraryItems, chatProjects, conversations]
  );

  const knowledgeEdges = useMemo(
    () =>
      buildKnowledgeGraph({
        libraryItems,
        chatProjects,
        conversations,
        memoryPrefs,
      }),
    [libraryItems, chatProjects, conversations, memoryPrefs]
  );

  const evalMetrics = useMemo(
    () => aetherFeedbackStore.computeEvaluationMetrics(feedbackEntries),
    [feedbackEntries]
  );

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    onAddTask(aetherTaskStore.createTask(taskTitle, taskPriority));
    setTaskTitle("");
    setNotice({ type: "ok", text: "Task added to AETHER Task Manager." });
  };

  const handleCreateWorkflow = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wfName.trim() || !wfPrompt.trim()) return;
    const created: AetherWorkflow = {
      id: `wf-${Date.now()}`,
      name: wfName.trim(),
      prompt: wfPrompt.trim(),
      trigger: wfInterval > 0 ? "interval" : "manual",
      intervalMinutes: wfInterval > 0 ? wfInterval : undefined,
      enabled: true,
    };
    onAddWorkflow(created);
    setWfName("");
    setWfPrompt("");
    setWfInterval(0);
    setNotice({ type: "ok", text: `Workflow '${created.name}' added.` });
  };

  const handleAddReminder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reminderTitle.trim()) return;
    const dueTs = reminderDueStr ? Date.parse(reminderDueStr) : undefined;
    const nextItem: ReminderRoutineItem = {
      id: `rem-${Date.now()}`,
      title: reminderTitle.trim(),
      kind: reminderKind,
      dueAt: dueTs && !Number.isNaN(dueTs) ? dueTs : undefined,
      completed: false,
      createdAt: Date.now(),
    };
    const nextList = [nextItem, ...reminders];
    setReminders(nextList);
    aetherReminderStore.save(nextList);
    setReminderTitle("");
    setReminderDueStr("");
    setNotice({ type: "ok", text: `Saved ${nextItem.kind}: ${nextItem.title}` });
  };

  const handleExportIcs = () => {
    if (reminders.length === 0) return;
    const ics = buildRemindersIcsContent(reminders);
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aeris-schedule-${new Date().toISOString().slice(0, 10)}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice({ type: "ok", text: `Exported ${reminders.length} schedule event(s) to .ics calendar file.` });
  };

  const handleExportBackup = () => {
    const payload: AetherSafeBackupPayload = {
      version: 1,
      exportedAt: Date.now(),
      note: "AETHER portable workspace backup (API keys and secrets excluded).",
      memoryPrefs,
      voiceSettings,
      conversations,
      chatProjects,
      tasks,
      feedbackEntries,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aether-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice({
      type: "ok",
      text: "Exported safe workspace backup JSON (zero API keys included).",
    });
  };

  const handleImportBackup = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<AetherSafeBackupPayload>;
      if (parsed.version !== 1 || !Array.isArray(parsed.conversations)) {
        throw new Error("Invalid AETHER backup file format.");
      }
      onRestoreBackup(parsed as AetherSafeBackupPayload);
      setNotice({ type: "ok", text: "Workspace data restored safely." });
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Backup import failed.",
      });
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-black p-4 sm:p-8 text-neutral-100">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-semibold text-white">
              AETHER Workspace Hub &amp; Universal Core
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-neutral-400">
              Task manager, reminders &amp; .ics schedules, knowledge graph, workflows, and 20 modular systems across 5 Pillars.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {onOpenMasterIde && (
              <button
                type="button"
                onClick={onOpenMasterIde}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-neutral-700 bg-[#141416] px-3 py-1.5 text-xs font-medium text-white hover:border-neutral-500 cursor-pointer"
              >
                <Code2 className="h-3.5 w-3.5 text-sky-400" />
                <span>MASTER IDE</span>
              </button>
            )}
            {onOpenIntelligenceLab && (
              <button
                type="button"
                onClick={onOpenIntelligenceLab}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-neutral-700 bg-[#141416] px-3 py-1.5 text-xs font-medium text-white hover:border-neutral-500 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Intelligence Lab</span>
              </button>
            )}
            <button
              type="button"
              onClick={onCaptureScreenToChat}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
            >
              <Monitor className="h-3.5 w-3.5" />
              <span>Screen Understanding</span>
            </button>
            <button
              type="button"
              onClick={onOpenVoiceSettings}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-neutral-800 bg-[#0d0d0f] px-3 py-1.5 text-xs font-medium text-white hover:border-neutral-600 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Voice Settings</span>
            </button>
          </div>
        </div>

        {notice && (
          <div
            className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs ${
              notice.type === "ok"
                ? "border-neutral-700 bg-[#141416] text-white"
                : "border-rose-500/40 bg-rose-950/30 text-rose-200"
            }`}
          >
            {notice.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        {/* Evaluation & Knowledge Graph Quick Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4 flex items-center justify-between">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-white flex items-center gap-2">
                <BarChart2 className="h-4 w-4" />
                <span>Evaluation Engine</span>
              </div>
              <div className="text-xs text-neutral-400">
                {evalMetrics.likes} likes · {evalMetrics.dislikes} dislikes · {evalMetrics.reports} reports
              </div>
            </div>
            <div className="text-lg font-semibold text-white tabular-nums">
              {evalMetrics.satisfactionPercent !== null
                ? `${evalMetrics.satisfactionPercent}%`
                : "—"}
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4 flex items-center justify-between">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-white flex items-center gap-2">
                <Network className="h-4 w-4" />
                <span>Knowledge Graph Edges</span>
              </div>
              <div className="text-xs text-neutral-400">
                Shared topics linking docs, projects, memories & chats
              </div>
            </div>
            <div className="text-lg font-semibold text-white tabular-nums">
              {knowledgeEdges.length}
            </div>
          </div>
        </div>

        {/* Task Manager + Personal Knowledge Base */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <ListTodo className="h-4 w-4" />
              <span>Task Manager ({tasks.length})</span>
            </h2>

            <form onSubmit={handleCreateTask} className="flex flex-wrap gap-2">
              <input
                type="text"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Add a task..."
                className="flex-1 min-w-[160px] min-h-[40px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white focus:border-neutral-600 focus:outline-none"
              />
              <select
                value={taskPriority}
                onChange={(e) =>
                  setTaskPriority(e.target.value as TaskManagerItem["priority"])
                }
                className="min-h-[40px] rounded-xl border border-neutral-800 bg-black px-2.5 py-1.5 text-xs text-white"
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
              <button
                type="submit"
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </form>

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {tasks.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  No active tasks. Add tasks to track coding, research, or daily goals.
                </p>
              ) : (
                tasks.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onToggleTaskStatus(t.id)}
                      className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                    >
                      <span
                        className={`h-3.5 w-3.5 rounded-sm border shrink-0 flex items-center justify-center ${
                          t.status === "completed"
                            ? "border-white bg-white text-black"
                            : "border-neutral-600"
                        }`}
                      >
                        {t.status === "completed" ? "✓" : ""}
                      </span>
                      <span
                        className={`truncate ${
                          t.status === "completed"
                            ? "line-through text-neutral-500"
                            : "text-white"
                        }`}
                      >
                        {t.title}
                      </span>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="rounded bg-neutral-900 px-1.5 py-0.5 text-[10px] uppercase text-neutral-400 border border-neutral-800">
                        {t.priority}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteTask(t.id)}
                        className="p-1 text-neutral-500 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
                <Search className="h-4 w-4" />
                <span>Personal Knowledge Base</span>
              </h2>
              <span className="text-[11px] text-neutral-400">
                {libraryItems.length} files · {chatProjects.length} projects · {conversations.length} chats
              </span>
            </div>

            <input
              type="text"
              value={knowledgeQuery}
              onChange={(e) => setKnowledgeQuery(e.target.value)}
              placeholder="Search across uploaded docs, project notes, and past chats..."
              className="w-full min-h-[40px] rounded-xl border border-neutral-800 bg-black px-3.5 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
            />

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {!knowledgeQuery.trim() ? (
                <p className="text-xs text-neutral-500">
                  Type a keyword to search across your entire personal workspace.
                </p>
              ) : knowledgeMatches.length === 0 ? (
                <p className="text-xs text-neutral-500">No matching knowledge entries found.</p>
              ) : (
                knowledgeMatches.map((m, idx) => (
                  <div
                    key={`${m.sourceType}-${m.sourceId}-${idx}`}
                    className="flex items-start justify-between gap-3 rounded-xl border border-neutral-800 bg-black p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-white">
                        [{m.sourceType}] {m.title}
                      </div>
                      <p className="mt-1 text-neutral-400 line-clamp-2">{m.snippet}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onSendKnowledgeToChat(
                          `Use this context from ${m.sourceType} "${m.title}":\n\n${m.snippet}\n\nSummarize or help me act on this.`
                        )
                      }
                      className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 shrink-0 cursor-pointer"
                    >
                      Ask AERIS
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        {/* Autonomous Workflows & Notifications */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Workflow className="h-4 w-4" />
              <span>Autonomous Workflows</span>
            </h2>

            <form onSubmit={handleCreateWorkflow} className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={wfName}
                  onChange={(e) => setWfName(e.target.value)}
                  placeholder="Workflow name"
                  className="sm:col-span-2 min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white focus:border-neutral-600 focus:outline-none"
                />
                <input
                  type="number"
                  min={0}
                  max={1440}
                  value={wfInterval}
                  onChange={(e) => setWfInterval(Number(e.target.value))}
                  placeholder="Mins (0=manual)"
                  title="Schedule interval in minutes (0 = manual)"
                  className="min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white focus:border-neutral-600 focus:outline-none"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={wfPrompt}
                  onChange={(e) => setWfPrompt(e.target.value)}
                  placeholder="Instruction (e.g., Summarize top AI developer news today)"
                  className="flex-1 min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white focus:border-neutral-600 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </form>

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {workflows.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  No workflows created yet.
                </p>
              ) : (
                workflows.map((wf) => (
                  <div
                    key={wf.id}
                    className="rounded-xl border border-neutral-800 bg-black p-3 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-white">{wf.name}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            setRunningWfId(wf.id);
                            try {
                              await onRunWorkflow(wf);
                            } finally {
                              setRunningWfId(null);
                            }
                          }}
                          disabled={runningWfId === wf.id}
                          className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                        >
                          <Play className="h-3 w-3" />
                          <span>{runningWfId === wf.id ? "Running..." : "Run"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleWorkflow(wf.id)}
                          className={`rounded-lg px-2 py-1 text-[11px] cursor-pointer ${
                            wf.enabled ? "text-emerald-300 bg-emerald-500/15" : "text-neutral-500 bg-neutral-900"
                          }`}
                        >
                          {wf.enabled ? "On" : "Off"}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteWorkflow(wf.id)}
                          className="p-1 text-neutral-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="text-neutral-400">{wf.prompt}</div>
                    {wf.lastSummary && (
                      <div className="text-[11px] text-neutral-300 border-t border-neutral-800 pt-1">
                        Last output: {wf.lastSummary}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
                <Bell className="h-4 w-4" />
                <span>Notifications & Safe Backup</span>
              </h2>
              {notifications.some((n) => !n.read) && (
                <button
                  type="button"
                  onClick={onMarkNotificationsRead}
                  className="text-[11px] text-neutral-300 hover:text-white cursor-pointer"
                >
                  Mark read
                </button>
              )}
            </div>

            <div className="space-y-2 max-h-40 overflow-y-auto">
              {notifications.length === 0 ? (
                <p className="text-xs text-neutral-500">No recent workspace alerts.</p>
              ) : (
                notifications.slice(0, 8).map((n) => (
                  <div
                    key={n.id}
                    className="rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs"
                  >
                    <div className="flex justify-between gap-2 font-medium text-white">
                      <span>{n.title}</span>
                      <span className="text-[10px] text-neutral-500">
                        {new Date(n.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-400 mt-0.5">{n.detail}</p>
                  </div>
                ))
              )}
            </div>

            <div className="border-t border-neutral-800 pt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportBackup}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-neutral-200 hover:border-neutral-600 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Backup JSON</span>
              </button>

              <label className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-neutral-200 hover:border-neutral-600 cursor-pointer">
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
                onClick={onOpenIntegrations}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-neutral-200 hover:border-neutral-600 cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>Security & Plugins</span>
              </button>
            </div>
          </section>
        </div>

        {/* Personal Assistant Reminders, Routines & .ics Export */}
        <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Calendar className="h-4 w-4" />
              <span>Personal Assistant Schedules &amp; Routines ({reminders.length})</span>
            </h2>
            {reminders.length > 0 && (
              <button
                type="button"
                onClick={handleExportIcs}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-neutral-700 bg-black px-3 py-1 text-xs text-neutral-200 hover:border-neutral-500 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export .ics Calendar</span>
              </button>
            )}
          </div>

          <form onSubmit={handleAddReminder} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              type="text"
              required
              value={reminderTitle}
              onChange={(e) => setReminderTitle(e.target.value)}
              placeholder="Reminder or routine title..."
              className="sm:col-span-2 min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white focus:border-neutral-600 focus:outline-none"
            />
            <select
              value={reminderKind}
              onChange={(e) => setReminderKind(e.target.value as ReminderRoutineItem["kind"])}
              className="min-h-[38px] rounded-xl border border-neutral-800 bg-black px-2.5 py-1.5 text-xs text-white focus:outline-none"
            >
              <option value="reminder">Reminder</option>
              <option value="routine">Daily Routine</option>
              <option value="schedule">Calendar Event</option>
            </select>
            <div className="flex gap-2">
              <input
                type="datetime-local"
                value={reminderDueStr}
                onChange={(e) => setReminderDueStr(e.target.value)}
                className="flex-1 min-w-0 min-h-[38px] rounded-xl border border-neutral-800 bg-black px-2 py-1 text-[11px] text-neutral-200 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Save</span>
              </button>
            </div>
          </form>

          {reminders.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
              {reminders.map((rem) => (
                <div
                  key={rem.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      const next = reminders.map((r) =>
                        r.id === rem.id ? { ...r, completed: !r.completed } : r
                      );
                      setReminders(next);
                      aetherReminderStore.save(next);
                    }}
                    className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                  >
                    <span
                      className={`h-3.5 w-3.5 rounded-sm border shrink-0 flex items-center justify-center ${
                        rem.completed ? "border-white bg-white text-black" : "border-neutral-600"
                      }`}
                    >
                      {rem.completed ? "✓" : ""}
                    </span>
                    <div className="min-w-0">
                      <div className={`truncate ${rem.completed ? "line-through text-neutral-500" : "text-white"}`}>
                        {rem.title}
                      </div>
                      <div className="text-[10px] font-mono text-neutral-500">
                        {rem.kind.toUpperCase()}
                        {rem.dueAt ? ` · ${new Date(rem.dueAt).toLocaleString()}` : ""}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = reminders.filter((r) => r.id !== rem.id);
                      setReminders(next);
                      aetherReminderStore.save(next);
                    }}
                    className="p-1 text-neutral-500 hover:text-rose-400 cursor-pointer shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 5 Pillars & 20-Module Universal Architecture Matrix */}
        <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-white">
              AETHER 20-Module Universal Architecture (5 Pillars)
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-neutral-400">
                <Smartphone className="h-3.5 w-3.5" />
                <span>Independent Android 3D overlay source in /android-companion/</span>
              </span>
              <SourceExportMenu
                compact
                label="Export (APK / ZIP)"
                className="inline-flex min-h-[28px] items-center gap-1.5 rounded-lg border border-sky-500/45 bg-sky-950/40 px-2.5 py-1 text-[11px] font-medium text-sky-100 hover:bg-sky-900/50 cursor-pointer"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
            {AETHER_5_PILLARS.map((pillar) => (
              <div
                key={pillar.id}
                className="rounded-xl border border-neutral-800 bg-black p-2.5 text-[11px] space-y-1"
              >
                <div className="font-display font-semibold text-white">{pillar.title}</div>
                <p className="text-[10px] text-neutral-400 leading-snug">{pillar.summary}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {AETHER_20_MODULAR_SYSTEMS.map((cap) => (
              <div
                key={cap.id}
                className="rounded-xl border border-neutral-800 bg-black p-3.5 text-xs space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium text-white">{cap.name}</span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      cap.status === "Active"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : cap.status === "Browser-Supported"
                        ? "bg-neutral-800 text-neutral-200"
                        : "bg-amber-500/15 text-amber-300"
                    }`}
                  >
                    {cap.status}
                  </span>
                </div>
                <div className="text-[10px] text-neutral-400 font-mono">
                  {cap.pillar} · {cap.layer}
                </div>
                <p className="text-[11px] text-neutral-400 leading-snug">{cap.description}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
