import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  getLanguageDefinition,
  mapSpeechLocaleToLanguageCode,
  type SupportedLanguageCode,
} from "./languageEngine.ts";

export type ProactiveFrequency = "low" | "balanced" | "frequent";

export interface ProactiveFriendSettings {
  proactiveEnabled: boolean;
  autoCheckIns: boolean;
  dailyScheduleTime: string; // HH:MM (24-hour local time)
  inactivityDelayMinutes: number;
  projectFollowUps: boolean;
  learningReminders: boolean;
  taskReminders: boolean;
  frequency: ProactiveFrequency;
  quietHoursEnabled: boolean;
  quietHoursStart: string; // HH:MM
  quietHoursEnd: string; // HH:MM
  doNotDisturb: boolean;
  pauseAllUntil: number | null; // epoch ms or null
}

export interface UnfinishedProjectSnapshot {
  id: string;
  name: string;
  progressNote?: string;
  updatedAt?: number;
}

export interface PendingTaskSnapshot {
  id: string;
  title: string;
  dueAt?: number;
}

export interface LearningGoalSnapshot {
  topic: string;
  level?: "beginner" | "intermediate" | "advanced";
}

export interface ProactiveContextSnapshot {
  lastInteractionAt: number;
  preferredLanguage: SupportedLanguageCode;
  lastTopic?: string;
  unfinishedProjects: UnfinishedProjectSnapshot[];
  pendingTasks: PendingTaskSnapshot[];
  learningGoals: LearningGoalSnapshot[];
}

export type ProactiveNotificationKind =
  | "project_followup"
  | "task_reminder"
  | "learning_reminder"
  | "friendly_checkin"
  | "welcome_back"
  | "daily_schedule";

export interface ProactiveNotificationItem {
  id: string;
  kind: ProactiveNotificationKind;
  title: string;
  message: string;
  language: SupportedLanguageCode;
  reason: string;
  priority: "low" | "normal" | "high";
  createdAt: number;
  read: boolean;
  dismissed: boolean;
  triggerSource: "scheduler" | "manual_evaluate" | "daily_schedule" | "context_sync";
  relatedProjectId?: string;
  relatedTaskId?: string;
}

interface ProactiveStoreState {
  settings: ProactiveFriendSettings;
  context: ProactiveContextSnapshot;
  notifications: ProactiveNotificationItem[];
  consecutiveIgnored: number;
  lastProactiveAt: number;
  lastDailyScheduledDate: string;
  lastCheckReason: string;
  recentFingerprints: string[];
}

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const PROACTIVE_FILE = path.join(DATA_DIR, "proactive-state.json");
const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const DEFAULT_PROACTIVE_SETTINGS: ProactiveFriendSettings = {
  proactiveEnabled: true,
  autoCheckIns: true,
  dailyScheduleTime: "19:30",
  inactivityDelayMinutes: 180,
  projectFollowUps: true,
  learningReminders: true,
  taskReminders: true,
  frequency: "balanced",
  quietHoursEnabled: true,
  quietHoursStart: "22:30",
  quietHoursEnd: "07:30",
  doNotDisturb: false,
  pauseAllUntil: null,
};

function createDefaultStoreState(): ProactiveStoreState {
  return {
    settings: { ...DEFAULT_PROACTIVE_SETTINGS },
    context: {
      lastInteractionAt: Date.now(),
      preferredLanguage: "en",
      unfinishedProjects: [],
      pendingTasks: [],
      learningGoals: [],
    },
    notifications: [],
    consecutiveIgnored: 0,
    lastProactiveAt: 0,
    lastDailyScheduledDate: "",
    lastCheckReason: "Initialized. Waiting for eligible check-in window.",
    recentFingerprints: [],
  };
}

let memoryState: ProactiveStoreState | null = null;
const sseListeners = new Set<(event: string, payload: Record<string, unknown>) => void>();
let schedulerTimer: NodeJS.Timeout | null = null;

function sanitizeSettings(
  incoming?: Partial<ProactiveFriendSettings>,
  fallback: ProactiveFriendSettings = DEFAULT_PROACTIVE_SETTINGS
): ProactiveFriendSettings {
  const src = incoming ?? {};
  const frequency: ProactiveFrequency =
    src.frequency === "low" || src.frequency === "balanced" || src.frequency === "frequent"
      ? src.frequency
      : fallback.frequency;

  const dailyScheduleTime =
    typeof src.dailyScheduleTime === "string" && HHMM_REGEX.test(src.dailyScheduleTime.trim())
      ? src.dailyScheduleTime.trim()
      : fallback.dailyScheduleTime;

  const quietHoursStart =
    typeof src.quietHoursStart === "string" && HHMM_REGEX.test(src.quietHoursStart.trim())
      ? src.quietHoursStart.trim()
      : fallback.quietHoursStart;

  const quietHoursEnd =
    typeof src.quietHoursEnd === "string" && HHMM_REGEX.test(src.quietHoursEnd.trim())
      ? src.quietHoursEnd.trim()
      : fallback.quietHoursEnd;

  const delay = Number(src.inactivityDelayMinutes);
  const inactivityDelayMinutes =
    Number.isFinite(delay) && delay >= 1 && delay <= 10080
      ? Math.round(delay)
      : fallback.inactivityDelayMinutes;

  let pauseAllUntil = fallback.pauseAllUntil;
  if (src.pauseAllUntil === null) {
    pauseAllUntil = null;
  } else if (typeof src.pauseAllUntil === "number" && Number.isFinite(src.pauseAllUntil)) {
    pauseAllUntil = Math.max(0, src.pauseAllUntil);
  }

  return {
    proactiveEnabled:
      typeof src.proactiveEnabled === "boolean" ? src.proactiveEnabled : fallback.proactiveEnabled,
    autoCheckIns:
      typeof src.autoCheckIns === "boolean" ? src.autoCheckIns : fallback.autoCheckIns,
    dailyScheduleTime,
    inactivityDelayMinutes,
    projectFollowUps:
      typeof src.projectFollowUps === "boolean" ? src.projectFollowUps : fallback.projectFollowUps,
    learningReminders:
      typeof src.learningReminders === "boolean" ? src.learningReminders : fallback.learningReminders,
    taskReminders:
      typeof src.taskReminders === "boolean" ? src.taskReminders : fallback.taskReminders,
    frequency,
    quietHoursEnabled:
      typeof src.quietHoursEnabled === "boolean"
        ? src.quietHoursEnabled
        : fallback.quietHoursEnabled,
    quietHoursStart,
    quietHoursEnd,
    doNotDisturb:
      typeof src.doNotDisturb === "boolean" ? src.doNotDisturb : fallback.doNotDisturb,
    pauseAllUntil,
  };
}

function loadStore(): ProactiveStoreState {
  if (memoryState) return memoryState;
  try {
    if (fs.existsSync(PROACTIVE_FILE)) {
      const parsed = JSON.parse(
        fs.readFileSync(PROACTIVE_FILE, "utf8")
      ) as Partial<ProactiveStoreState>;
      const def = createDefaultStoreState();
      memoryState = {
        settings: sanitizeSettings(parsed.settings, def.settings),
        context: {
          lastInteractionAt:
            typeof parsed.context?.lastInteractionAt === "number"
              ? parsed.context.lastInteractionAt
              : def.context.lastInteractionAt,
          preferredLanguage: parsed.context?.preferredLanguage || def.context.preferredLanguage,
          lastTopic:
            typeof parsed.context?.lastTopic === "string" ? parsed.context.lastTopic : undefined,
          unfinishedProjects: Array.isArray(parsed.context?.unfinishedProjects)
            ? parsed.context.unfinishedProjects.slice(0, 20)
            : [],
          pendingTasks: Array.isArray(parsed.context?.pendingTasks)
            ? parsed.context.pendingTasks.slice(0, 25)
            : [],
          learningGoals: Array.isArray(parsed.context?.learningGoals)
            ? parsed.context.learningGoals.slice(0, 15)
            : [],
        },
        notifications: Array.isArray(parsed.notifications)
          ? parsed.notifications.slice(0, 50)
          : [],
        consecutiveIgnored: Number(parsed.consecutiveIgnored) || 0,
        lastProactiveAt: Number(parsed.lastProactiveAt) || 0,
        lastDailyScheduledDate: String(parsed.lastDailyScheduledDate || ""),
        lastCheckReason: String(parsed.lastCheckReason || def.lastCheckReason),
        recentFingerprints: Array.isArray(parsed.recentFingerprints)
          ? parsed.recentFingerprints.slice(-20)
          : [],
      };
      return memoryState;
    }
  } catch {
    // Fall back to defaults
  }
  memoryState = createDefaultStoreState();
  return memoryState;
}

function saveStore(state: ProactiveStoreState): void {
  memoryState = state;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(PROACTIVE_FILE, JSON.stringify(state, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // Ignore non-writable container edge cases cleanly
  }
}

let pendingStoreSaveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSaveStore(state: ProactiveStoreState): void {
  memoryState = state;
  if (pendingStoreSaveTimer) clearTimeout(pendingStoreSaveTimer);
  pendingStoreSaveTimer = setTimeout(() => {
    pendingStoreSaveTimer = null;
    const snapshot = memoryState;
    if (!snapshot) return;
    void fs.promises
      .mkdir(DATA_DIR, { recursive: true })
      .then(() =>
        fs.promises.writeFile(PROACTIVE_FILE, JSON.stringify(snapshot, null, 2), {
          encoding: "utf8",
          mode: 0o600,
        })
      )
      .catch(() => {
        // Ignore non-writable container edge cases cleanly
      });
  }, 450);
  pendingStoreSaveTimer.unref?.();
}

function emitSseEvent(event: string, payload: Record<string, unknown>): void {
  for (const listener of sseListeners) {
    try {
      listener(event, payload);
    } catch {
      // Listener errors should never break scheduler loop
    }
  }
}

export function subscribeProactiveEvents(
  listener: (event: string, payload: Record<string, unknown>) => void
): () => void {
  sseListeners.add(listener);
  return () => {
    sseListeners.delete(listener);
  };
}

function parseHHMMToMinutes(hhmm: string): number {
  const m = hhmm.match(HHMM_REGEX);
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function isWithinQuietHours(
  nowDate: Date,
  startHHMM: string,
  endHHMM: string
): boolean {
  const startMin = parseHHMMToMinutes(startHHMM);
  const endMin = parseHHMMToMinutes(endHHMM);
  const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();

  if (startMin === endMin) return false;
  if (startMin < endMin) {
    // Daytime window e.g. 13:00 -> 15:00
    return nowMin >= startMin && nowMin < endMin;
  }
  // Overnight wrap e.g. 22:30 -> 07:30
  return nowMin >= startMin || nowMin < endMin;
}

function getFrequencyCooldownMs(frequency: ProactiveFrequency): number {
  if (frequency === "frequent") return 60 * 60_000; // 1 hour
  if (frequency === "low") return 24 * 60 * 60_000; // 24 hours
  return 4 * 60 * 60_000; // balanced: 4 hours
}

function getLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getProactiveSettings(): ProactiveFriendSettings {
  return { ...loadStore().settings };
}

export function updateProactiveSettings(
  patch: Partial<ProactiveFriendSettings>
): ProactiveFriendSettings {
  const state = loadStore();
  state.settings = sanitizeSettings(patch, state.settings);
  if (patch.proactiveEnabled === true && patch.doNotDisturb === false) {
    state.consecutiveIgnored = 0;
  }
  state.lastCheckReason = state.settings.proactiveEnabled
    ? "Preferences updated."
    : "Proactive Friend Mode is disabled.";
  saveStore(state);
  emitSseEvent("proactive_settings", { settings: state.settings });
  return { ...state.settings };
}

export function recordUserContextSnapshot(input: {
  lastInteractionAt?: number;
  preferredLanguage?: string;
  lastTopic?: string;
  unfinishedProjects?: UnfinishedProjectSnapshot[];
  pendingTasks?: PendingTaskSnapshot[];
  learningGoals?: LearningGoalSnapshot[];
  resetIgnoredBackoff?: boolean;
}): ProactiveContextSnapshot {
  const state = loadStore();
  if (typeof input.lastInteractionAt === "number" && Number.isFinite(input.lastInteractionAt)) {
    state.context.lastInteractionAt = input.lastInteractionAt;
  }
  if (input.preferredLanguage && input.preferredLanguage !== "auto") {
    const mapped = mapSpeechLocaleToLanguageCode(input.preferredLanguage);
    state.context.preferredLanguage = mapped || input.preferredLanguage;
  }
  if (typeof input.lastTopic === "string" && input.lastTopic.trim()) {
    state.context.lastTopic = input.lastTopic.trim().slice(0, 120);
  }
  if (Array.isArray(input.unfinishedProjects)) {
    state.context.unfinishedProjects = input.unfinishedProjects
      .filter((p) => p && typeof p.id === "string" && typeof p.name === "string" && p.name.trim())
      .slice(0, 20)
      .map((p) => ({
        id: p.id.trim().slice(0, 80),
        name: p.name.trim().slice(0, 120),
        progressNote: p.progressNote?.trim().slice(0, 200),
        updatedAt: typeof p.updatedAt === "number" ? p.updatedAt : undefined,
      }));
  }
  if (Array.isArray(input.pendingTasks)) {
    state.context.pendingTasks = input.pendingTasks
      .filter((t) => t && typeof t.id === "string" && typeof t.title === "string" && t.title.trim())
      .slice(0, 25)
      .map((t) => ({
        id: t.id.trim().slice(0, 80),
        title: t.title.trim().slice(0, 140),
        dueAt: typeof t.dueAt === "number" ? t.dueAt : undefined,
      }));
  }
  if (Array.isArray(input.learningGoals)) {
    state.context.learningGoals = input.learningGoals
      .filter((g) => g && typeof g.topic === "string" && g.topic.trim())
      .slice(0, 15)
      .map((g) => ({
        topic: g.topic.trim().slice(0, 100),
        level:
          g.level === "beginner" || g.level === "intermediate" || g.level === "advanced"
            ? g.level
            : "beginner",
      }));
  }

  if (input.resetIgnoredBackoff !== false) {
    state.consecutiveIgnored = 0;
  }

  scheduleSaveStore(state);
  return { ...state.context };
}

function buildLocalizedProactiveCopy(params: {
  kind: ProactiveNotificationKind;
  language: SupportedLanguageCode;
  project?: UnfinishedProjectSnapshot;
  task?: PendingTaskSnapshot;
  goal?: LearningGoalSnapshot;
  lastTopic?: string;
}): { title: string; message: string; reason: string } {
  const lang = params.language || "en";
  const projName = params.project?.name || "your project";
  const taskTitle = params.task?.title || "your pending task";
  const goalTopic = params.goal?.topic || params.lastTopic || "something new";

  if (params.kind === "project_followup") {
    if (lang === "hinglish") {
      return {
        title: `Project Check-In: ${projName}`,
        message: `Hey! Tumhara '${projName}' project abhi unfinished hai — kya hum aaj iska next step complete karein?`,
        reason: `Unfinished project tracked (${projName}) with Project Follow-ups enabled.`,
      };
    }
    if (lang === "hi") {
      return {
        title: `प्रोजेक्ट फॉलो-अप: ${projName}`,
        message: `नमस्ते! आपका '${projName}' प्रोजेक्ट अभी अधूरा है — क्या हम आज इसका अगला हिस्सा साथ में पूरा करें?`,
        reason: `Unfinished project tracked (${projName}) with Project Follow-ups enabled.`,
      };
    }
    if (lang === "mr") {
      return {
        title: `प्रोजेक्ट फॉलो-अप: ${projName}`,
        message: `नमस्कार! तुमचा '${projName}' प्रोजेक्ट अजून अपूर्ण आहे — आपण आज त्याचा पुढचा टप्पा पूर्ण करायचा का?`,
        reason: `Unfinished project tracked (${projName}) with Project Follow-ups enabled.`,
      };
    }
    if (lang === "ja") {
      return {
        title: `プロジェクト確認: ${projName}`,
        message: `こんにちは！進めていた「${projName}」の続きがまだ残っています。今日、次のステップを一緒に進めますか？`,
        reason: `Unfinished project tracked (${projName}) with Project Follow-ups enabled.`,
      };
    }
    return {
      title: `Project Check-In: ${projName}`,
      message: `Hey! You left off on "${projName}" — want to pick up the next step together when you have a few minutes?`,
      reason: `Unfinished project tracked (${projName}) with Project Follow-ups enabled.`,
    };
  }

  if (params.kind === "task_reminder") {
    if (lang === "hinglish") {
      return {
        title: `Task Reminder`,
        message: `Chhota sa reminder: '${taskTitle}' abhi pending list mein hai. Jab free ho, batao — main help karne ke liye ready hoon!`,
        reason: `Pending task tracked (${taskTitle}) with Task Reminders enabled.`,
      };
    }
    if (lang === "hi") {
      return {
        title: `टास्क रिमाइंडर`,
        message: `एक छोटा सा रिमाइंडर: '${taskTitle}' अभी पूरा होना बाकी है। जब आप तैयार हों, हम इसे साथ मिलकर कर सकते हैं।`,
        reason: `Pending task tracked (${taskTitle}) with Task Reminders enabled.`,
      };
    }
    if (lang === "mr") {
      return {
        title: `टास्क रिमाइंडर`,
        message: `एक लहानशी आठवण: '${taskTitle}' अजून बाकी आहे. वेळ मिळाल्यावर सांग, आपण मिळून पूर्ण करूया.`,
        reason: `Pending task tracked (${taskTitle}) with Task Reminders enabled.`,
      };
    }
    if (lang === "ja") {
      return {
        title: `タスクリマインダー`,
        message: `お知らせです：「${taskTitle}」がまだ保留中になっています。お時間のあるときに一緒に進めましょうか？`,
        reason: `Pending task tracked (${taskTitle}) with Task Reminders enabled.`,
      };
    }
    return {
      title: `Gentle Task Reminder`,
      message: `Quick reminder: "${taskTitle}" is still on your pending list. Want a quick plan to knock it out?`,
      reason: `Pending task tracked (${taskTitle}) with Task Reminders enabled.`,
    };
  }

  if (params.kind === "learning_reminder") {
    if (lang === "hinglish") {
      return {
        title: `Learning Practice: ${goalTopic}`,
        message: `Hey! Agar 10 minute hain toh '${goalTopic}' ka ek quick practice exercise ya next step revise karein?`,
        reason: `Active learning goal (${goalTopic}) with Learning Reminders enabled.`,
      };
    }
    if (lang === "hi") {
      return {
        title: `लर्निंग रिमाइंडर: ${goalTopic}`,
        message: `नमस्ते! क्या आज '${goalTopic}' का अगला छोटा अभ्यास या कॉन्सेप्ट 10 मिनट में दोहराना चाहेंगे?`,
        reason: `Active learning goal (${goalTopic}) with Learning Reminders enabled.`,
      };
    }
    if (lang === "mr") {
      return {
        title: `सराव आठवण: ${goalTopic}`,
        message: `नमस्कार! आज १० मिनिटे वेळ असेल तर '${goalTopic}' चा पुढचा छोटा भाग सराव करूया का?`,
        reason: `Active learning goal (${goalTopic}) with Learning Reminders enabled.`,
      };
    }
    if (lang === "ja") {
      return {
        title: `学習リマインダー: ${goalTopic}`,
        message: `こんにちは！「${goalTopic}」の次のステップを10分だけ復習してみませんか？`,
        reason: `Active learning goal (${goalTopic}) with Learning Reminders enabled.`,
      };
    }
    return {
      title: `Learning Check-In: ${goalTopic}`,
      message: `Want to do a quick 10-minute practice step on ${goalTopic} today? I can keep it simple and hands-on.`,
      reason: `Active learning goal (${goalTopic}) with Learning Reminders enabled.`,
    };
  }

  // friendly_checkin / daily_schedule / welcome_back
  const langDef = getLanguageDefinition(lang);
  if (lang === "hinglish") {
    return {
      title: "AERIS Check-In",
      message: params.lastTopic
        ? `Hey! Kaafi time ho gaya baat kiye. Tumhara '${params.lastTopic}' ya koi naya topic discuss karne ka mann ho toh main yahan hoon!`
        : `Hey! Sab badhiya chal raha hai na? Aaj kuch naya seekhna, build karna, ya simple chat karna ho toh batao.`,
      reason: `Proactive friendly check-in triggered in ${langDef.name}.`,
    };
  }
  if (lang === "hi") {
    return {
      title: "AERIS चेक-इन",
      message: params.lastTopic
        ? `नमस्ते! काफी समय हो गया। अगर आप '${params.lastTopic}' पर आगे बात करना चाहें या कुछ नया सीखना चाहें, तो मैं तैयार हूँ।`
        : `नमस्ते! आपका दिन कैसा चल रहा है? आज कोई प्रोजेक्ट, पढ़ाई या सवाल हो तो बताइए।`,
      reason: `Proactive friendly check-in triggered in ${langDef.name}.`,
    };
  }
  if (lang === "mr") {
    return {
      title: "AERIS संवाद",
      message: params.lastTopic
        ? `नमस्कार! आपण '${params.lastTopic}' बद्दल बोलत होतो — पुढे सुरू करायचे की आज काही नवीन शिकायचे?`
        : `नमस्कार! तुमचा दिवस कसा चालला आहे? आज कशात मदत करू किंवा कशावर चर्चा करायची?`,
      reason: `Proactive friendly check-in triggered in ${langDef.name}.`,
    };
  }
  if (lang === "ja") {
    return {
      title: "AERIS チェックイン",
      message: params.lastTopic
        ? `こんにちは！前回の「${params.lastTopic}」の続きや、新しく調べたいことがあればいつでも声をかけてくださいね。`
        : `こんにちは！調子はいかがですか？今日進めたいことや学びたいことがあれば、いつでもお手伝いします。`,
      reason: `Proactive friendly check-in triggered in ${langDef.name}.`,
    };
  }

  return {
    title: "AERIS Check-In",
    message: params.lastTopic
      ? `Hey! Haven't heard from you in a bit — want to pick back up on "${params.lastTopic}" or explore something new today?`
      : `Hey! Checking in to see how your day is going. Let me know if you want to brainstorm, learn something new, or tackle a task.`,
    reason: `Proactive friendly check-in triggered in ${langDef.name}.`,
  };
}

export function buildWelcomeBackPrompt(language?: SupportedLanguageCode): {
  greeting: string;
  hasContext: boolean;
} {
  const state = loadStore();
  const lang = language || state.context.preferredLanguage || "en";
  const topProject = state.context.unfinishedProjects[0];
  const lastTopic = state.context.lastTopic;

  if (lang === "hinglish") {
    const extra = topProject
      ? ` Tumhara '${topProject.name}' project yahin saved hai.`
      : lastTopic
      ? ` Pichli baar hum '${lastTopic}' par baat kar rahe the.`
      : "";
    return {
      greeting: `Welcome back!${extra} Batao aaj kahan se start karein?`,
      hasContext: Boolean(topProject || lastTopic),
    };
  }
  if (lang === "hi") {
    const extra = topProject
      ? ` आपका '${topProject.name}' प्रोजेक्ट यहीं सहेजा हुआ है।`
      : lastTopic
      ? ` पिछली बार हम '${lastTopic}' पर बात कर रहे थे।`
      : "";
    return {
      greeting: `वापसी पर स्वागत है!${extra} बताइए आज कहाँ से शुरू करें?`,
      hasContext: Boolean(topProject || lastTopic),
    };
  }
  if (lang === "mr") {
    const extra = topProject
      ? ` तुमचा '${topProject.name}' प्रोजेक्ट इथे सेव्ह आहे.`
      : "";
    return {
      greeting: `पुन्हा स्वागत आहे!${extra} आज कुठून सुरुवात करायची?`,
      hasContext: Boolean(topProject || lastTopic),
    };
  }
  const extra = topProject
    ? ` Your "${topProject.name}" project is ready right where you left it.`
    : lastTopic
    ? ` Last time we explored "${lastTopic}".`
    : "";
  return {
    greeting: `Welcome back!${extra} What would you like to work on or explore next?`,
    hasContext: Boolean(topProject || lastTopic),
  };
}

export interface ProactiveEvaluationOutcome {
  triggered: boolean;
  blockedReason?: string;
  notification?: ProactiveNotificationItem;
  settings: ProactiveFriendSettings;
}

export function evaluateProactiveOpportunity(options?: {
  nowMs?: number;
  ignoreTimers?: boolean;
  triggerSource?: ProactiveNotificationItem["triggerSource"];
}): ProactiveEvaluationOutcome {
  const state = loadStore();
  const nowMs = options?.nowMs ?? Date.now();
  const nowDate = new Date(nowMs);
  const settings = state.settings;

  const block = (reason: string): ProactiveEvaluationOutcome => {
    state.lastCheckReason = reason;
    saveStore(state);
    return { triggered: false, blockedReason: reason, settings: { ...settings } };
  };

  if (!settings.proactiveEnabled) {
    return block("Proactive Friend Mode is disabled.");
  }
  if (settings.doNotDisturb) {
    return block("Do Not Disturb is active.");
  }
  if (settings.pauseAllUntil && nowMs < settings.pauseAllUntil) {
    return block("All notifications are temporarily paused.");
  }
  if (
    settings.quietHoursEnabled &&
    isWithinQuietHours(nowDate, settings.quietHoursStart, settings.quietHoursEnd)
  ) {
    return block(
      `Within quiet hours (${settings.quietHoursStart}–${settings.quietHoursEnd}).`
    );
  }
  if (state.consecutiveIgnored >= 2) {
    return block(
      "Backed off automatically after repeated dismissed or unacknowledged notifications."
    );
  }

  // Check frequency cooldown unless manual evaluation explicitly asks to test rule logic
  const cooldownMs = getFrequencyCooldownMs(settings.frequency);
  if (!options?.ignoreTimers && state.lastProactiveAt > 0 && nowMs - state.lastProactiveAt < cooldownMs) {
    return block("Cooldown window active based on selected notification frequency.");
  }

  const todayKey = getLocalDateKey(nowDate);
  const currentMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();
  const scheduledMinutes = parseHHMMToMinutes(settings.dailyScheduleTime);
  const isDailyScheduleDue =
    settings.autoCheckIns &&
    state.lastDailyScheduledDate !== todayKey &&
    currentMinutes >= scheduledMinutes &&
    currentMinutes - scheduledMinutes <= 90;

  const inactivityElapsedMs = nowMs - state.context.lastInteractionAt;
  const inactivityTargetMs = settings.inactivityDelayMinutes * 60_000;
  const isInactivityDue = inactivityElapsedMs >= inactivityTargetMs;

  if (!options?.ignoreTimers && !isDailyScheduleDue && !isInactivityDue) {
    return block("User was recently active; waiting for inactivity window or daily schedule.");
  }

  // Priority selection based on active context & toggles
  let candidateKind: ProactiveNotificationKind | null = null;
  let project: UnfinishedProjectSnapshot | undefined;
  let task: PendingTaskSnapshot | undefined;
  let goal: LearningGoalSnapshot | undefined;

  if (settings.projectFollowUps && state.context.unfinishedProjects.length > 0) {
    candidateKind = "project_followup";
    project = state.context.unfinishedProjects[0];
  } else if (settings.taskReminders && state.context.pendingTasks.length > 0) {
    candidateKind = "task_reminder";
    task = state.context.pendingTasks[0];
  } else if (settings.learningReminders && state.context.learningGoals.length > 0) {
    candidateKind = "learning_reminder";
    goal = state.context.learningGoals[0];
  } else if (settings.autoCheckIns) {
    candidateKind = isDailyScheduleDue ? "daily_schedule" : "friendly_checkin";
  }

  if (!candidateKind) {
    return block("No enabled reminder category or check-in trigger matched right now.");
  }

  const copy = buildLocalizedProactiveCopy({
    kind: candidateKind,
    language: state.context.preferredLanguage,
    project,
    task,
    goal,
    lastTopic: state.context.lastTopic,
  });

  const fingerprint = `${candidateKind}:${copy.message}`;
  if (!options?.ignoreTimers && state.recentFingerprints.includes(fingerprint)) {
    return block("Skipped duplicate reminder to stay non-repetitive.");
  }

  const notification: ProactiveNotificationItem = {
    id: `pro-${crypto.randomUUID().slice(0, 8)}`,
    kind: candidateKind,
    title: copy.title,
    message: copy.message,
    language: state.context.preferredLanguage,
    reason: copy.reason,
    priority: candidateKind === "task_reminder" || candidateKind === "project_followup" ? "high" : "normal",
    createdAt: nowMs,
    read: false,
    dismissed: false,
    triggerSource:
      options?.triggerSource ?? (isDailyScheduleDue ? "daily_schedule" : "scheduler"),
    relatedProjectId: project?.id,
    relatedTaskId: task?.id,
  };

  state.notifications.unshift(notification);
  state.notifications = state.notifications.slice(0, 50);
  state.lastProactiveAt = nowMs;
  if (isDailyScheduleDue) {
    state.lastDailyScheduledDate = todayKey;
  }
  state.recentFingerprints = [...state.recentFingerprints.slice(-15), fingerprint];
  state.lastCheckReason = `Sent ${candidateKind} (${notification.language}).`;
  saveStore(state);

  emitSseEvent("proactive_notification", {
    notification,
    unreadCount: state.notifications.filter((n) => !n.read && !n.dismissed).length,
  });

  return {
    triggered: true,
    notification,
    settings: { ...settings },
  };
}

export function getProactiveSnapshot(): {
  settings: ProactiveFriendSettings;
  context: ProactiveContextSnapshot;
  notifications: ProactiveNotificationItem[];
  unreadCount: number;
  consecutiveIgnored: number;
  lastCheckReason: string;
  welcomeBack: { greeting: string; hasContext: boolean };
} {
  const state = loadStore();
  return {
    settings: { ...state.settings },
    context: { ...state.context },
    notifications: state.notifications.filter((n) => !n.dismissed),
    unreadCount: state.notifications.filter((n) => !n.read && !n.dismissed).length,
    consecutiveIgnored: state.consecutiveIgnored,
    lastCheckReason: state.lastCheckReason,
    welcomeBack: buildWelcomeBackPrompt(state.context.preferredLanguage),
  };
}

export function markProactiveRead(id: string): boolean {
  const state = loadStore();
  const target = state.notifications.find((n) => n.id === id);
  if (!target) return false;
  target.read = true;
  state.consecutiveIgnored = 0;
  saveStore(state);
  emitSseEvent("proactive_updated", {
    unreadCount: state.notifications.filter((n) => !n.read && !n.dismissed).length,
  });
  return true;
}

export function dismissProactiveNotification(id: string): boolean {
  const state = loadStore();
  const target = state.notifications.find((n) => n.id === id);
  if (!target) return false;
  target.dismissed = true;
  target.read = true;
  state.consecutiveIgnored += 1;
  state.lastCheckReason = `Notification dismissed (backoff count: ${state.consecutiveIgnored}).`;
  saveStore(state);
  emitSseEvent("proactive_updated", {
    unreadCount: state.notifications.filter((n) => !n.read && !n.dismissed).length,
  });
  return true;
}

export function clearProactiveNotifications(): void {
  const state = loadStore();
  state.notifications = [];
  saveStore(state);
  emitSseEvent("proactive_updated", { unreadCount: 0 });
}

export function startProactiveScheduler(): void {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    try {
      evaluateProactiveOpportunity({ triggerSource: "scheduler" });
    } catch {
      // Non-fatal background tick
    }
  }, 60_000);
  if (typeof schedulerTimer.unref === "function") {
    schedulerTimer.unref();
  }
}

export function resetProactiveStateForTest(): void {
  memoryState = createDefaultStoreState();
  saveStore(memoryState);
}
