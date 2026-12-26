import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type FirebaseUser,
  signInWithGooglePopup,
  signOutFirebase,
  subscribeFirebaseAuth,
} from "./firebase";
import {
  clearCloudBackupForUser,
  HybridSyncStatus,
  loadAutoSyncPref,
  loadRetryQueue,
  loadSavedSyncMeta,
  runBidirectionalFirebaseSync,
  saveAutoSyncPref,
} from "./utils/hybridSync";
import {
  ActivePage,
  AetherActivityState,
  AetherMemoryPreferences,
  AetherNotificationItem,
  AetherWorkflow,
  AnimationSettingsState,
  AssistantCompanionId,
  ChatAttachment,
  ChatConversation,
  ChatFeedbackEntry,
  ChatMessage,
  ChatProject,
  ChatbotWorkspaceTab,
  CommandResultEntry,
  CoreVisualMode,
  DeviceAutomationActionMeta,
  GeneratedImageArtifact,
  GroundingSource,
  InteractionSettingsState,
  LibraryItem,
  ModelRouterPreference,
  ProactiveNotificationItem,
  ReasoningMetadata,
  TaskManagerItem,
  UserProfileState,
  VoiceSettingsState,
  CreativeActionMeta,
} from "./types/aether";
import type { CreativePendingIntent } from "./components/ThreeAssetStudio";
import {
  executeDeviceAutomation,
  loadDirectActionMode,
} from "./utils/mobileAutomation";
import {
  DEFAULT_ANIMATION_SETTINGS,
  DEFAULT_INTERACTION_SETTINGS,
  mapActivityAndTextToExpression,
} from "./utils/aether3dAnimation";
import { voiceAudioController } from "./utils/voicePlayer";
import { getActiveVoiceProfile } from "./utils/voiceProfiles";
import {
  AetherHistoryState,
  buildLocationHash,
  createHistoryState,
  parseLocationHash,
} from "./utils/navigationHistory";
import { createMemoryEntry, syncEntriesWithNotes } from "./architecture/memoryIntelligence";
import { apiUrl } from "./utils/apiClient";
import { resolveImageProviderForPrompt, setSelfEngineMode } from "./utils/selfEngineMode";
import { performanceManager } from "./utils/performanceManager";
import {
  type AppDisplaySettings,
  DEFAULT_DISPLAY_SETTINGS,
  DISPLAY_SCALE_STEP,
  HOLOGRAM_BRIGHTNESS_STEP,
  applyAppDisplaySettings,
  clampDisplayScale,
  clampHologramBrightness,
  loadDisplaySettings,
  saveDisplaySettings,
} from "./utils/displaySettings";
import {
  DEFAULT_CHATBOT_BG_OPACITY,
  DEFAULT_CHATBOT_DISPLAY_LEVEL,
  loadChatbotDisplayLevel,
  loadChatbotOpacity,
  saveChatbotDisplayLevel,
  saveChatbotOpacity,
} from "./utils/chatbotAppearance";
import {
  type AppCommand,
  type AppCommandExecutionResult,
  type AppControlContext,
  type CommandLang,
  detectAddressedCompanion,
  routeAppCommand,
} from "./utils/appCommandRouter";
import {
  executeBackgroundCommand,
  isAsyncBackgroundCommand,
} from "./utils/backgroundAppActions";
import {
  type HologramVisualSettings,
  applyPresetToLayer,
  formatDurationLabel,
  loadHologramVisualSettings,
  reconcileExpiredOverrides,
  resetLayerToDefault,
  restorePreviousLayerTheme,
  saveHologramVisualSettings,
} from "./utils/hologramTheme";
import {
  AetherSafeBackupPayload,
  aetherFeedbackStore,
  aetherMemoryStore,
  aetherModelRouterStore,
  aetherProfileStore,
  aetherTaskStore,
  searchPersonalKnowledgeBase,
} from "./architecture/aetherCapabilities";
import {
  DEFAULT_VOICE_SETTINGS,
  hydrateVoiceSettingsFromServer,
  loadVoiceSettings,
  saveVoiceSettings,
} from "./utils/voiceProfiles";
import {
  deleteLibraryItem as removeLibraryAsset,
  loadLibraryItems,
  saveLibraryItem as persistLibraryAsset,
} from "./utils/assetStorage";
import {
  loadConversationsFromIndexedDb,
  saveConversationsToIndexedDb,
} from "./utils/conversationStorage";
import {
  AerisCommandType,
  AerisSpatialState,
  AppVoiceCommandType,
  applyAerisCommand,
  DEFAULT_AERIS_SPATIAL_STATE,
  parseLanguageSwitchCommand,
} from "./utils/aerisVoiceCommands";
import { TopBar } from "./components/TopBar";
import { AetherCoreStage } from "./components/AetherCoreStage";
import { MainChatbot } from "./components/MainChatbot";
import { FloatingAetherWidget } from "./components/FloatingAetherWidget";
import { OfflineIndicator } from "./components/PWAInstallButton";
import {
  generateWithWebLlmStream,
  interruptWebLlmGeneration,
  isWebLlmReady,
  maybeAutoRestoreCachedWebLlm,
} from "./utils/webLlmEngine";
import {
  parseSseBuffer,
  safeParseSseJson,
  shouldApplyInitialSessionHydration,
} from "./utils/chatStreamUtils";

const CONVS_STORAGE_KEY = "aether-conversations-v2";
const LEGACY_CHAT_KEY = "aether-main-chat-v1";
const CHAT_PROJECTS_STORAGE_KEY = "aether-chat-projects-v1";
const MODE_STORAGE_KEY = "aether-core-mode-v1";
const WORKFLOWS_STORAGE_KEY = "aether-workflows-v1";
const NOTIFICATIONS_STORAGE_KEY = "aether-notifications-v1";
const INTERACTION_SETTINGS_KEY = "aether-interaction-settings-v1";
const ANIMATION_SETTINGS_KEY = "aether-animation-settings-v1";
const WEB_SEARCH_ENABLED_KEY = "aether-web-search-enabled-v1";
const PERMANENT_COMMAND_CHAT_ID = "aether-permanent-command-chat";

function createPermanentCommandChat(): ChatConversation {
  const now = Date.now();
  return {
    id: PERMANENT_COMMAND_CHAT_ID,
    title: "Command History",
    messages: [],
    pinned: true,
    locked: true,
    createdAt: now,
    updatedAt: now,
  };
}

function ensurePermanentCommandChat(list: ChatConversation[]): ChatConversation[] {
  const existing = list.find((c) => c.id === PERMANENT_COMMAND_CHAT_ID);
  if (existing) {
    return list.map((c) =>
      c.id === PERMANENT_COMMAND_CHAT_ID
        ? { ...c, title: "Command History", pinned: true, locked: true, archived: false }
        : c
    );
  }
  return [createPermanentCommandChat(), ...list];
}

interface BackendInterfaceCommand {
  isCommand?: boolean;
  isPureSwitchCommand?: boolean;
  targetInterface?: "hologram" | "core" | "search";
  targetCommMode?: "text" | "voice" | "text_voice";
  targetVoiceResponse?: "auto_speak" | "text_only" | "on_request";
  enableWebSearch?: boolean;
}

let aetherIdSeq = 0;

function createUniqueId(prefix: string): string {
  aetherIdSeq += 1;
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${aetherIdSeq}-${rand}`;
}

function dedupeMessages(messages: ChatMessage[]): ChatMessage[] {
  const seenIds = new Set<string>();
  const out: ChatMessage[] = [];
  for (const raw of messages) {
    if (!raw || typeof raw.id !== "string" || !raw.id) continue;
    const normalized: ChatMessage = { ...raw, isStreaming: false };
    if (seenIds.has(normalized.id)) {
      const idx = out.findIndex((m) => m.id === normalized.id);
      if (idx >= 0 && normalized.content.length >= out[idx].content.length) {
        out[idx] = normalized;
      }
      continue;
    }
    seenIds.add(normalized.id);
    out.push(normalized);
  }
  return out;
}

function createEmptyConversation(
  title = "New Conversation",
  projectId?: string
): ChatConversation {
  const now = Date.now();
  return {
    id: createUniqueId("conv"),
    title,
    projectId,
    messages: [],
    createdAt: now,
    updatedAt: now,
  };
}

export default function App() {
  const initialRoute = useMemo(
    () => parseLocationHash(window.location.hash),
    []
  );
  const [activePage, setActivePage] = useState<ActivePage>(() => initialRoute.page);
  const [workspaceTab, setWorkspaceTab] = useState<ChatbotWorkspaceTab>(
    () => initialRoute.tab
  );
  const [coreMode, setCoreMode] = useState<CoreVisualMode>(() => {
    try {
      const saved = localStorage.getItem(MODE_STORAGE_KEY);
      if (saved === "core" || saved === "hologram") return saved;
    } catch {
      // Ignore storage failure
    }
    return "core";
  });
  const [aerisState, setAerisState] = useState<AerisSpatialState>(() => ({
    ...DEFAULT_AERIS_SPATIAL_STATE,
  }));
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettingsState>(() =>
    loadVoiceSettings()
  );
  const [activeCompanion, setActiveCompanion] = useState<AssistantCompanionId>(
    () => (coreMode === "hologram" ? "aeris" : "aether")
  );
  const [floatingOpen, setFloatingOpen] = useState(false);
  const [chatbotSidebarOpen, setChatbotSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : false
  );
  const [chatbotMenuTick, setChatbotMenuTick] = useState(0);
  const [searchTriggerTick, setSearchTriggerTick] = useState(0);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [dashboardSettingsOpen, setDashboardSettingsOpen] = useState(false);
  const [dashboardSettingsView, setDashboardSettingsView] = useState<"main" | "voice">("main");
  const [shortChatbotOpenTick, setShortChatbotOpenTick] = useState(0);
  const [shortChatbotCloseTick, setShortChatbotCloseTick] = useState(0);
  const dashboardSettingsOpenRef = useRef(dashboardSettingsOpen);
  dashboardSettingsOpenRef.current = dashboardSettingsOpen;
  const dashboardSettingsViewRef = useRef(dashboardSettingsView);
  dashboardSettingsViewRef.current = dashboardSettingsView;
  const coreModeRef = useRef(coreMode);
  coreModeRef.current = coreMode;
  const workspaceTabRef = useRef(workspaceTab);
  workspaceTabRef.current = workspaceTab;
  const [displaySettings, setDisplaySettings] = useState<AppDisplaySettings>(() =>
    loadDisplaySettings()
  );
  const displaySettingsRef = useRef(displaySettings);
  displaySettingsRef.current = displaySettings;

  useEffect(() => {
    applyAppDisplaySettings(displaySettings);
  }, [displaySettings]);

  const handleUpdateDisplaySettings = useCallback((next: AppDisplaySettings) => {
    const saved = saveDisplaySettings(next);
    setDisplaySettings(saved);
    displaySettingsRef.current = saved;
  }, []);

  const [hologramVisualSettings, setHologramVisualSettings] = useState<HologramVisualSettings>(() =>
    loadHologramVisualSettings()
  );
  const hologramVisualSettingsRef = useRef(hologramVisualSettings);
  hologramVisualSettingsRef.current = hologramVisualSettings;

  const handleUpdateHologramVisualSettings = useCallback(
    (next: HologramVisualSettings): boolean => {
      const saved = saveHologramVisualSettings(next);
      setHologramVisualSettings(next);
      hologramVisualSettingsRef.current = next;
      return saved;
    },
    []
  );

  // Clear legacy standalone Command Results box storage once in favor of the single permanent chat.
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem("aether-command-results-v1");
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleAppendCommandResult = useCallback(
    (entry: Omit<CommandResultEntry, "id" | "timestamp"> & { timestamp?: number }) => {
      const ts = entry.timestamp ?? Date.now();
      const commandText = entry.commandText.trim();
      const messageText = entry.message.trim();
      const statusPrefix =
        entry.status === "failed"
          ? "Failed"
          : entry.status === "needs_confirmation"
          ? "Confirmation Required"
          : entry.status === "clarify"
          ? "Clarification"
          : entry.status === "cancelled"
          ? "Cancelled"
          : entry.status === "info"
          ? "Update"
          : "Executed";

      const newMessages: ChatMessage[] = [];
      if (commandText) {
        newMessages.push({
          id: createUniqueId("cmd-user"),
          role: "user",
          content: commandText,
          createdAt: ts,
        });
      }
      if (messageText || entry.actionLabel) {
        const header = entry.actionLabel ? `${statusPrefix} — ${entry.actionLabel}` : statusPrefix;
        newMessages.push({
          id: createUniqueId("cmd-ai"),
          role: "assistant",
          content: messageText ? `${header}\n${messageText}` : header,
          activeProviderName: "AETHER Command History",
          createdAt: ts + 1,
        });
      }
      if (newMessages.length === 0) return;

      setConversations((prev) => {
        const ensured = ensurePermanentCommandChat(prev);
        return ensured.map((c) => {
          if (c.id !== PERMANENT_COMMAND_CHAT_ID) return c;
          return {
            ...c,
            title: "Command History",
            pinned: true,
            locked: true,
            archived: false,
            messages: [...c.messages, ...newMessages],
            updatedAt: ts,
          };
        });
      });
    },
    []
  );

  const handleClearCommandResults = useCallback(() => {
    setConversations((prev) =>
      ensurePermanentCommandChat(prev).map((c) =>
        c.id === PERMANENT_COMMAND_CHAT_ID ? { ...c, messages: [], updatedAt: Date.now() } : c
      )
    );
  }, []);

  // Automatically restore timed hologram theme overrides when their duration expires.
  useEffect(() => {
    const aerisExp = hologramVisualSettings.aeris.override?.expiresAt ?? null;
    const coreExp = hologramVisualSettings.core.override?.expiresAt ?? null;
    const expiries = [aerisExp, coreExp].filter((t): t is number => typeof t === "number");
    if (expiries.length === 0) return;

    const earliest = Math.min(...expiries);
    const delayMs = Math.max(250, Math.min(30_000, earliest - Date.now() + 50));

    const timer = window.setTimeout(() => {
      const result = reconcileExpiredOverrides(hologramVisualSettingsRef.current, Date.now());
      if (result.restored) {
        saveHologramVisualSettings(result.next);
        setHologramVisualSettings(result.next);
        hologramVisualSettingsRef.current = result.next;
        const label =
          result.restoredTargets.length === 2
            ? "AERIS & AETHER Core"
            : result.restoredTargets[0] === "aeris"
            ? "AERIS Hologram"
            : "AETHER Core";
        handleAppendCommandResult({
          commandText: "Timed theme expired",
          actionLabel: `${label} Restored`,
          status: "info",
          message: `Previous hologram theme automatically restored for ${label}.`,
        });
      }
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    hologramVisualSettings.aeris.override?.expiresAt,
    hologramVisualSettings.core.override?.expiresAt,
    handleAppendCommandResult,
  ]);

  const openVoiceStudioInSettings = useCallback(() => {
    setDashboardSettingsView("voice");
    setDashboardSettingsOpen(true);
    setActivePage("dashboard");
  }, []);

  useEffect(() => {
    if (activePage === "voice") {
      openVoiceStudioInSettings();
    }
  }, [activePage, openVoiceStudioInSettings]);

  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [syncStatus, setSyncStatus] = useState<HybridSyncStatus>(() => {
    const meta = loadSavedSyncMeta();
    return {
      autoSyncEnabled: loadAutoSyncPref(),
      syncing: false,
      lastSyncedAt: meta.lastSyncedAt,
      pendingRetries: loadRetryQueue().length,
      lastConflictCount: meta.lastConflictCount,
      lastError: null,
      cloudCounts: {
        conversations: 0,
        projects: 0,
        tasks: 0,
        libraryItems: 0,
      },
    };
  });
  const syncInFlightRef = useRef(false);
  const lastSyncedHashRef = useRef<string>("");

  useEffect(() => {
    const syncNativeFs = () => {
      setIsFullScreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", syncNativeFs);
    return () => document.removeEventListener("fullscreenchange", syncNativeFs);
  }, []);

  // Automatically unlock Web Audio & SpeechSynthesis on the user's very first tap
  // so Android Chrome / iOS Safari allow spoken replies without toggling Speaker off-on.
  useEffect(() => {
    let unlocked = false;
    const handleFirstGesture = () => {
      if (unlocked) return;
      unlocked = true;
      if (!voiceSettingsRef.current.muted) {
        voiceAudioController.unlock(true);
      }
      window.removeEventListener("pointerdown", handleFirstGesture, true);
      window.removeEventListener("touchstart", handleFirstGesture, true);
    };
    window.addEventListener("pointerdown", handleFirstGesture, { capture: true, passive: true });
    window.addEventListener("touchstart", handleFirstGesture, { capture: true, passive: true });
    return () => {
      window.removeEventListener("pointerdown", handleFirstGesture, true);
      window.removeEventListener("touchstart", handleFirstGesture, true);
    };
  }, []);

  const handleToggleFullScreen = useCallback(async () => {
    const next = !isFullScreen;
    setIsFullScreen(next);
    if (next) {
      setChatbotSidebarOpen(false);
      try {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
      } catch {
        // Safe CSS fullscreen fallback inside iframe / mobile WebView
      }
    } else {
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
      } catch {
        // Safe CSS exit
      }
    }
  }, [isFullScreen]);
  const [speechAmplitude, setSpeechAmplitude] = useState(0);
  const [activity, setActivity] = useState<AetherActivityState>("idle");
  const [interactionSettings, setInteractionSettings] = useState<InteractionSettingsState>(() => {
    try {
      const raw = localStorage.getItem(INTERACTION_SETTINGS_KEY);
      if (raw) {
        return { ...DEFAULT_INTERACTION_SETTINGS, ...(JSON.parse(raw) as Partial<InteractionSettingsState>) };
      }
    } catch {
      // Ignore storage failure
    }
    return { ...DEFAULT_INTERACTION_SETTINGS };
  });
  const [animationSettings, setAnimationSettings] = useState<AnimationSettingsState>(() => {
    try {
      const raw = localStorage.getItem(ANIMATION_SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AnimationSettingsState>;
        return {
          ...DEFAULT_ANIMATION_SETTINGS,
          ...parsed,
          effects: {
            ...DEFAULT_ANIMATION_SETTINGS.effects,
            ...(parsed.effects ?? {}),
          },
        };
      }
    } catch {
      // Ignore storage failure
    }
    return { ...DEFAULT_ANIMATION_SETTINGS };
  });
  const [memoryPrefs, setMemoryPrefs] = useState<AetherMemoryPreferences>(() =>
    aetherMemoryStore.load()
  );
  const [userProfile, setUserProfile] = useState<UserProfileState>(() =>
    aetherProfileStore.load()
  );
  const [feedbackEntries, setFeedbackEntries] = useState<ChatFeedbackEntry[]>(() =>
    aetherFeedbackStore.load()
  );
  const [modelRouterPref, setModelRouterPref] = useState<ModelRouterPreference>(() =>
    aetherModelRouterStore.load()
  );
  const [tasks, setTasks] = useState<TaskManagerItem[]>(() =>
    aetherTaskStore.load()
  );
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([]);
  const [workflows, setWorkflows] = useState<AetherWorkflow[]>(() => {
    try {
      const raw = localStorage.getItem(WORKFLOWS_STORAGE_KEY);
      if (raw) return JSON.parse(raw) as AetherWorkflow[];
    } catch {
      // Ignore
    }
    return [];
  });
  const [notifications, setNotifications] = useState<AetherNotificationItem[]>(() => {
    try {
      const raw = localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
      if (raw) return JSON.parse(raw) as AetherNotificationItem[];
    } catch {
      // Ignore
    }
    return [];
  });
  const [pendingCreativeIntent, setPendingCreativeIntent] = useState<CreativePendingIntent | null>(null);
  const [proactiveCheckIn, setProactiveCheckIn] = useState<{
    id: string;
    title: string;
    message: string;
  } | null>(null);

  // Chat Projects State
  const [chatProjects, setChatProjects] = useState<ChatProject[]>(() => {
    try {
      const raw = localStorage.getItem(CHAT_PROJECTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ChatProject[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage error
    }
    return [];
  });
  const [activeChatProjectId, setActiveChatProjectId] = useState<string | null>(
    null
  );

  // Conversations State (migrating any legacy single-thread history)
  const [conversations, setConversations] = useState<ChatConversation[]>(() => {
    try {
      const raw = localStorage.getItem(CONVS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ChatConversation[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          const nonEmpty = parsed
            .map((c) => ({
              ...c,
              messages: dedupeMessages(Array.isArray(c.messages) ? c.messages : []),
            }))
            .filter((c) => c.messages.length > 0);
          if (nonEmpty.length > 0 || parsed.some((c) => c.id === PERMANENT_COMMAND_CHAT_ID)) {
            const keep = parsed
              .map((c) => ({
                ...c,
                messages: dedupeMessages(Array.isArray(c.messages) ? c.messages : []),
              }))
              .filter((c) => c.messages.length > 0 || c.id === PERMANENT_COMMAND_CHAT_ID);
            const hasNormal = keep.some((c) => c.id !== PERMANENT_COMMAND_CHAT_ID);
            return ensurePermanentCommandChat(hasNormal ? keep : [...keep, createEmptyConversation()]);
          }
        }
      }
      const legacy = localStorage.getItem(LEGACY_CHAT_KEY);
      if (legacy) {
        const legacyMsgs = JSON.parse(legacy) as ChatMessage[];
        if (Array.isArray(legacyMsgs) && legacyMsgs.length > 0) {
          const cleanLegacy = dedupeMessages(legacyMsgs);
          const firstTitle =
            cleanLegacy.find((m) => m.role === "user")?.content.slice(0, 40) ||
            "Previous Conversation";
          return ensurePermanentCommandChat([
            {
              id: createUniqueId("conv-migrated"),
              title: firstTitle,
              messages: cleanLegacy,
              createdAt: cleanLegacy[0]?.createdAt ?? Date.now(),
              updatedAt: Date.now(),
            },
          ]);
        }
      }
    } catch {
      // Ignore storage errors
    }
    return ensurePermanentCommandChat([createEmptyConversation()]);
  });

  const [activeConversationId, setActiveConversationId] = useState<string>(
    () =>
      conversations.find((c) => c.id !== PERMANENT_COMMAND_CHAT_ID)?.id ??
      conversations[0]?.id ??
      ""
  );
  const activeConvIdRef = useRef(activeConversationId);
  activeConvIdRef.current = activeConversationId;

  const [webSearchEnabled, setWebSearchEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(WEB_SEARCH_ENABLED_KEY);
      if (saved === "false") return false;
      if (saved === "true") return true;
    } catch {
      // Ignore storage errors
    }
    return true;
  });
  const webSearchEnabledRef = useRef(webSearchEnabled);
  webSearchEnabledRef.current = webSearchEnabled;

  const [streamingConvIds, setStreamingConvIds] = useState<string[]>([]);
  const isAnyChatStreaming = streamingConvIds.length > 0;
  const isActiveConvStreaming = streamingConvIds.includes(activeConversationId);
  const convAbortMapRef = useRef<Map<string, AbortController>>(new Map());
  const activeStreamRequestRef = useRef<Map<string, string>>(new Map());
  const activePageRef = useRef<ActivePage>(activePage);
  activePageRef.current = activePage;
  const conversationsHydratedRef = useRef(false);
  const projectsHydratedRef = useRef(false);
  const forceReplaceConversationsRef = useRef(false);
  const inFlightConvsRef = useRef<Set<string>>(new Set());
  const userInteractedConvRef = useRef(false);
  const lastSubmitSigByConvRef = useRef<Map<string, { sig: string; at: number }>>(new Map());
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;
  const chatProjectsRef = useRef(chatProjects);
  chatProjectsRef.current = chatProjects;
  const memoryPrefsRef = useRef(memoryPrefs);
  memoryPrefsRef.current = memoryPrefs;
  const feedbackEntriesRef = useRef(feedbackEntries);
  feedbackEntriesRef.current = feedbackEntries;
  const libraryItemsRef = useRef(libraryItems);
  libraryItemsRef.current = libraryItems;
  const userProfileRef = useRef(userProfile);
  userProfileRef.current = userProfile;
  const modelRouterPrefRef = useRef(modelRouterPref);
  modelRouterPrefRef.current = modelRouterPref;
  const appControlContextRef = useRef<AppControlContext>({});
  const voiceSettingsRef = useRef(voiceSettings);
  voiceSettingsRef.current = voiceSettings;
  const interactionSettingsRef = useRef(interactionSettings);
  interactionSettingsRef.current = interactionSettings;
  const activeCompanionRef = useRef(activeCompanion);
  activeCompanionRef.current = activeCompanion;
  const clearAllConversationsRef = useRef<() => void>(() => {});

  // Ensure a guaranteed #dashboard base history entry exists so Android Back never exits accidentally
  useEffect(() => {
    const parsed = parseLocationHash(window.location.hash);
    if (parsed.page !== "dashboard") {
      window.history.replaceState(
        createHistoryState("dashboard", "chat", true),
        "",
        "#dashboard"
      );
      window.history.pushState(
        createHistoryState(parsed.page, parsed.tab, false),
        "",
        buildLocationHash(parsed.page, parsed.tab)
      );
      setActivePage(parsed.page);
      setWorkspaceTab(parsed.tab);
    } else {
      window.history.replaceState(
        createHistoryState("dashboard", "chat", true),
        "",
        "#dashboard"
      );
    }
  }, []);

  const navigateTo = useCallback(
    (page: ActivePage, targetTab: ChatbotWorkspaceTab = "chat") => {
      const start = performance.now();
      const current = activePageRef.current;

      if (page === "dashboard") {
        setChatbotSidebarOpen(false);
        setFloatingOpen(false);
        setDashboardSettingsOpen(false);
        setIsFullScreen(false);
        if (typeof document !== "undefined" && document.fullscreenElement && document.exitFullscreen) {
          void document.exitFullscreen().catch(() => {});
        }
        setActivePage("dashboard");
        setWorkspaceTab("chat");
        const st = window.history.state as Partial<AetherHistoryState> | null;
        if (st?.aetherNav && !st.isBase) {
          window.history.back();
        } else if (window.location.hash !== "#dashboard") {
          window.history.replaceState(
            createHistoryState("dashboard", "chat", true),
            "",
            "#dashboard"
          );
        }
      } else {
        setDashboardSettingsOpen(false);
        setFloatingOpen(false);
        setChatbotSidebarOpen(false);
        setActivePage(page);
        if (page === "chatbot") {
          setWorkspaceTab(targetTab);
        }
        const nextHash = buildLocationHash(page, targetTab);
        const nextState = createHistoryState(page, targetTab, false);
        if (current === "dashboard") {
          // Push a clean entry onto dashboard base so Android Back returns directly to main page
          window.history.pushState(nextState, "", nextHash);
        } else {
          // Already inside chatbot/voice -> keep single entry above dashboard base
          window.history.replaceState(nextState, "", nextHash);
        }
      }

      if (typeof window !== "undefined" && window.scrollY > 0) {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      requestAnimationFrame(() => {
        performanceManager.recordNavigation(performance.now() - start);
      });
    },
    []
  );

  const handleWorkspaceTabChange = useCallback((nextTab: ChatbotWorkspaceTab) => {
    setWorkspaceTab(nextTab);
    if (activePageRef.current === "chatbot") {
      // Keep Android Back returning cleanly to dashboard from ANY nested chatbot screen
      window.history.replaceState(
        createHistoryState("chatbot", nextTab, false),
        "",
        buildLocationHash("chatbot", nextTab)
      );
    }
  }, []);

  const handleBackToMain = useCallback(() => {
    navigateTo("dashboard");
  }, [navigateTo]);

  useEffect(() => {
    const onOpenIde = () => {
      if (activePageRef.current === "chatbot") {
        handleWorkspaceTabChange("ide");
      } else {
        navigateTo("chatbot", "ide");
      }
    };
    window.addEventListener("aether:open-ide", onOpenIde);
    return () => window.removeEventListener("aether:open-ide", onOpenIde);
  }, [handleWorkspaceTabChange, navigateTo]);

  useEffect(() => {
    const onPopState = (ev: PopStateEvent) => {
      const state = ev.state as Partial<AetherHistoryState> | null;
      const parsed =
        state?.aetherNav && state.page
          ? { page: state.page, tab: state.tab ?? ("chat" as ChatbotWorkspaceTab) }
          : parseLocationHash(window.location.hash);

      // Android Back from any chatbot / nested chatbot screen returns directly to main Dashboard
      if (activePageRef.current !== "dashboard" && parsed.page !== "dashboard") {
        setChatbotSidebarOpen(false);
        setFloatingOpen(false);
        setDashboardSettingsOpen(false);
        setIsFullScreen(false);
        if (document.fullscreenElement && document.exitFullscreen) {
          void document.exitFullscreen().catch(() => {});
        }
        setActivePage("dashboard");
        setWorkspaceTab("chat");
        window.history.replaceState(
          createHistoryState("dashboard", "chat", true),
          "",
          "#dashboard"
        );
        return;
      }

      if (parsed.page === "dashboard") {
        setChatbotSidebarOpen(false);
        setFloatingOpen(false);
        setDashboardSettingsOpen(false);
        setIsFullScreen(false);
        if (document.fullscreenElement && document.exitFullscreen) {
          void document.exitFullscreen().catch(() => {});
        }
        setActivePage("dashboard");
        setWorkspaceTab("chat");
      } else {
        setActivePage(parsed.page);
        setWorkspaceTab(parsed.tab);
      }
    };

    const onHashChange = () => {
      const parsed = parseLocationHash(window.location.hash);
      setActivePage(parsed.page);
      setWorkspaceTab(parsed.tab);
      if (parsed.page === "dashboard") {
        setChatbotSidebarOpen(false);
        setFloatingOpen(false);
      }
    };

    window.addEventListener("popstate", onPopState);
    window.addEventListener("hashchange", onHashChange);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);

  useEffect(() => {
    performanceManager.recordStartup(performance.now());
    void loadLibraryItems().then(setLibraryItems);
    void hydrateVoiceSettingsFromServer().then((serverVoice) => {
      if (serverVoice) {
        setVoiceSettings(serverVoice);
      }
    });

    let mounted = true;
    const mergeRemoteOrLocalConvs = (incoming: ChatConversation[]) => {
      const cleanConvs = incoming
        .map((c) => ({
          ...c,
          messages: dedupeMessages(Array.isArray(c.messages) ? c.messages : []),
        }))
        .filter((c) => c.messages.length > 0);
      if (cleanConvs.length === 0) return;

      setConversations((prev) => {
        const merged = new Map<string, ChatConversation>();
        const hasNonEmptyIncoming = cleanConvs.length > 0;
        for (const local of prev) {
          if (
            local.messages.length === 0 &&
            (!userInteractedConvRef.current || local.id !== activeConvIdRef.current) &&
            hasNonEmptyIncoming
          ) {
            continue;
          }
          merged.set(local.id, local);
        }
        for (const remote of cleanConvs) {
          if (inFlightConvsRef.current.has(remote.id)) continue;
          const existing = merged.get(remote.id);
          if (!existing) {
            merged.set(remote.id, remote);
          } else {
            const preferRemote =
              remote.messages.length > existing.messages.length ||
              (remote.messages.length === existing.messages.length &&
                remote.updatedAt > existing.updatedAt);
            if (preferRemote) {
              merged.set(remote.id, remote);
            }
          }
        }
        const list = Array.from(merged.values()).sort((a, b) => b.updatedAt - a.updatedAt);
        if (list.length > 0) {
          setActiveConversationId((curId) =>
            list.some((c) => c.id === curId) ? curId : list[0].id
          );
          return list;
        }
        return prev;
      });
    };

    void loadConversationsFromIndexedDb().then((idbConvs) => {
      if (mounted && idbConvs.length > 0) {
        mergeRemoteOrLocalConvs(idbConvs);
      }
    });

    void fetch(apiUrl("/api/conversations"))
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { ok?: boolean; conversations?: ChatConversation[] } | null) => {
        if (!mounted || !data?.ok || !Array.isArray(data.conversations)) return;
        mergeRemoteOrLocalConvs(data.conversations);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) conversationsHydratedRef.current = true;
      });

    void fetch(apiUrl("/api/projects"))
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { ok?: boolean; projects?: ChatProject[] } | null) => {
        if (!mounted || !data?.ok || !Array.isArray(data.projects)) return;
        if (data.projects.length === 0) return;
        setChatProjects((prev) => {
          const map = new Map<string, ChatProject>();
          for (const local of prev) map.set(local.id, local);
          for (const remote of data.projects!) {
            const existing = map.get(remote.id);
            if (!existing || remote.updatedAt >= existing.updatedAt) {
              map.set(remote.id, remote);
            }
          }
          return Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt);
        });
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) projectsHydratedRef.current = true;
      });

    void fetch(apiUrl("/api/models/router/policy"))
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { ok?: boolean; operatingMode?: ModelRouterPreference["operatingMode"] } | null) => {
        if (!mounted || !data?.ok || !data.operatingMode) return;
        setModelRouterPref((prev) => {
          if (prev.operatingMode === data.operatingMode) return prev;
          const next = { ...prev, operatingMode: data.operatingMode };
          aetherModelRouterStore.save(next);
          return next;
        });
      })
      .catch(() => {});

    void maybeAutoRestoreCachedWebLlm();

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(MODE_STORAGE_KEY, coreMode);
    } catch {
      // Ignore
    }
  }, [coreMode]);

  useEffect(() => {
    if (!userProfile.saveChatHistory || isAnyChatStreaming) return;
    const timer = setTimeout(() => {
      const cutoff =
        userProfile.retentionDays > 0
          ? Date.now() - userProfile.retentionDays * 86400_000
          : 0;
      const fullSanitized = conversations
        .filter((c) => c.id === PERMANENT_COMMAND_CHAT_ID || (c.messages.length > 0 && c.updatedAt >= cutoff))
        .slice(0, 60)
        .map((c) => ({
          ...c,
          messages: c.messages.slice(-2000).map((m) => ({
            ...m,
            isStreaming: false,
            attachments: m.attachments?.map((a) => ({
              ...a,
              dataBase64: undefined,
              previewUrl: undefined,
            })),
          })),
        }));
      const compactLocalCache = fullSanitized.slice(0, 35).map((c) => ({
        ...c,
        messages: c.messages.slice(-100),
      }));
      try {
        localStorage.setItem(CONVS_STORAGE_KEY, JSON.stringify(compactLocalCache));
      } catch {
        // Ignore quota errors
      }
      void saveConversationsToIndexedDb(fullSanitized);
      if (conversationsHydratedRef.current) {
        const shouldReplace = forceReplaceConversationsRef.current;
        forceReplaceConversationsRef.current = false;
        void fetch(apiUrl("/api/conversations"), {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ conversations: fullSanitized, replace: shouldReplace }),
        }).catch(() => {});
      }
    }, 650);
    return () => clearTimeout(timer);
  }, [conversations, isAnyChatStreaming, userProfile.saveChatHistory, userProfile.retentionDays]);

  useEffect(() => {
    try {
      localStorage.setItem(
        CHAT_PROJECTS_STORAGE_KEY,
        JSON.stringify(chatProjects)
      );
    } catch {
      // Ignore quota errors
    }
    if (!projectsHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void fetch(apiUrl("/api/projects"), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projects: chatProjects }),
      }).catch(() => {});
    }, 550);
    return () => window.clearTimeout(timer);
  }, [chatProjects]);

  const executeCloudSync = useCallback(
    async (userOverride?: FirebaseUser | null) => {
      const targetUser = userOverride ?? firebaseUser;
      if (!targetUser || syncInFlightRef.current || isAnyChatStreaming) return;
      syncInFlightRef.current = true;
      setSyncStatus((prev) => ({ ...prev, syncing: true, lastError: null }));
      try {
        const result = await runBidirectionalFirebaseSync({
          uid: targetUser.uid,
          email: targetUser.email,
          displayName: targetUser.displayName,
          autoSync: syncStatus.autoSyncEnabled,
          local: {
            conversations: conversationsRef.current,
            chatProjects: chatProjectsRef.current,
            tasks: aetherTaskStore.load(),
            libraryItems: libraryItemsRef.current,
            userProfile: userProfileRef.current,
            memoryPrefs: memoryPrefsRef.current,
            voiceSettings: voiceSettingsRef.current,
          },
        });

        forceReplaceConversationsRef.current = true;
        setConversations(ensurePermanentCommandChat(result.merged.conversations));
        setChatProjects(result.merged.chatProjects);
        setTasks(result.merged.tasks);
        aetherTaskStore.save(result.merged.tasks);
        setLibraryItems(result.merged.libraryItems);
        setUserProfile(result.merged.userProfile);
        aetherProfileStore.save(result.merged.userProfile);
        setMemoryPrefs(result.merged.memoryPrefs);
        aetherMemoryStore.save(result.merged.memoryPrefs);

        lastSyncedHashRef.current = JSON.stringify({
          c: result.merged.conversations.length,
          u: result.merged.conversations[0]?.updatedAt ?? 0,
          p: result.merged.chatProjects.length,
          t: result.merged.tasks.length,
          m: result.merged.memoryPrefs.notes.length,
        });

        setSyncStatus((prev) => ({
          ...prev,
          syncing: false,
          lastSyncedAt: result.syncedAt,
          pendingRetries: 0,
          lastConflictCount: result.conflictsResolved,
          lastError: null,
          cloudCounts: result.cloudCounts,
        }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Cloud sync queued for retry.";
        setSyncStatus((prev) => ({
          ...prev,
          syncing: false,
          pendingRetries: loadRetryQueue().length,
          lastError: msg,
        }));
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [firebaseUser, isAnyChatStreaming, syncStatus.autoSyncEnabled]
  );

  useEffect(() => {
    const unsub = subscribeFirebaseAuth((user) => {
      setFirebaseUser(user);
      if (user) {
        void executeCloudSync(user);
      }
    });
    return () => unsub();
  }, [executeCloudSync]);

  useEffect(() => {
    if (!firebaseUser || !syncStatus.autoSyncEnabled || isAnyChatStreaming) return;
    const hash = JSON.stringify({
      c: conversations.length,
      u: conversations[0]?.updatedAt ?? 0,
      p: chatProjects.length,
      t: tasks.length,
      m: memoryPrefs.notes.length,
    });
    if (hash === lastSyncedHashRef.current) return;
    const timer = window.setTimeout(() => {
      void executeCloudSync();
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [
    firebaseUser,
    syncStatus.autoSyncEnabled,
    isAnyChatStreaming,
    conversations,
    chatProjects,
    tasks,
    memoryPrefs.notes.length,
    executeCloudSync,
  ]);

  useEffect(() => {
    const onOnline = () => {
      if (firebaseUser && loadRetryQueue().length > 0) {
        void executeCloudSync();
      }
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [firebaseUser, executeCloudSync]);

  const handleSignInGoogle = useCallback(async () => {
    try {
      const user = await signInWithGooglePopup();
      setFirebaseUser(user);
      void executeCloudSync(user);
    } catch (err) {
      setSyncStatus((prev) => ({
        ...prev,
        lastError: err instanceof Error ? err.message : "Google Sign-In failed.",
      }));
    }
  }, [executeCloudSync]);

  const handleSignOutGoogle = useCallback(async () => {
    try {
      await signOutFirebase();
      setFirebaseUser(null);
      setSyncStatus((prev) => ({ ...prev, syncing: false, lastError: null }));
    } catch (err) {
      setSyncStatus((prev) => ({
        ...prev,
        lastError: err instanceof Error ? err.message : "Sign-out failed.",
      }));
    }
  }, []);

  const handleToggleAutoSync = useCallback((next: boolean) => {
    saveAutoSyncPref(next);
    setSyncStatus((prev) => ({ ...prev, autoSyncEnabled: next }));
  }, []);

  const handleClearCloudBackup = useCallback(async () => {
    if (!firebaseUser) return;
    await clearCloudBackupForUser(firebaseUser.uid);
    setSyncStatus((prev) => ({
      ...prev,
      lastSyncedAt: null,
      lastConflictCount: 0,
      cloudCounts: { conversations: 0, projects: 0, tasks: 0, libraryItems: 0 },
    }));
  }, [firebaseUser]);

  const handleUpdateVoiceSettings = useCallback((next: VoiceSettingsState) => {
    const prev = voiceSettingsRef.current;
    const stamped: VoiceSettingsState = {
      ...next,
      activeVoice: "aeris",
      aetherVoice: "aether",
      aerisVoice: "lyra",
      syncWithVisualMode: false,
      updatedAt: Date.now(),
    };
    const voiceChanged =
      prev.provider !== stamped.provider || (!prev.muted && stamped.muted);
    if (voiceChanged && voiceAudioController.isPlaying()) {
      voiceAudioController.stop(false);
    } else if (prev.muted !== stamped.muted) {
      const prof = getActiveVoiceProfile(stamped);
      voiceAudioController.updateGain(prof.volume, stamped.muted);
    } else {
      const prevProf = getActiveVoiceProfile(prev);
      const nextProf = getActiveVoiceProfile(stamped);
      if (prevProf.volume !== nextProf.volume) {
        voiceAudioController.updateGain(nextProf.volume, stamped.muted);
      }
    }
    if (!stamped.muted && stamped.autoSpeakReplies && (prev.muted || !prev.autoSpeakReplies)) {
      voiceAudioController.unlock();
    }
    setVoiceSettings(stamped);
    voiceSettingsRef.current = stamped;
    saveVoiceSettings(stamped);
  }, []);

  const handleCoreModeChange = useCallback(
    (nextMode: CoreVisualMode) => {
      setCoreMode(nextMode);
      const nextComp: AssistantCompanionId =
        nextMode === "hologram" ? "aeris" : "aether";
      setActiveCompanion(nextComp);
    },
    []
  );

  const handleChangeCompanion = useCallback(
    (companion: AssistantCompanionId) => {
      setActiveCompanion(companion);
      const nextMode: CoreVisualMode = companion === "aeris" ? "hologram" : "core";
      setCoreMode(nextMode);
    },
    []
  );

  useEffect(() => {
    try {
      localStorage.setItem(WORKFLOWS_STORAGE_KEY, JSON.stringify(workflows));
    } catch {
      // Ignore
    }
  }, [workflows]);

  useEffect(() => {
    try {
      localStorage.setItem(
        NOTIFICATIONS_STORAGE_KEY,
        JSON.stringify(notifications.slice(0, 30))
      );
    } catch {
      // Ignore
    }
  }, [notifications]);

  const pushNotification = useCallback(
    (
      title: string,
      detail: string,
      category: AetherNotificationItem["category"] = "system"
    ) => {
      setNotifications((prev) =>
        [
          {
            id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            title,
            detail,
            category,
            createdAt: Date.now(),
            read: false,
          },
          ...prev,
        ].slice(0, 30)
      );
    },
    []
  );

  // Register Universal PWA & Notification Service Worker for offline shell caching
  useEffect(() => {
    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  // Real Proactive AI Friend SSE Live Push + Service Worker Browser Notification (only when permitted)
  useEffect(() => {

    if (typeof EventSource === "undefined") return;
    const es = new EventSource(apiUrl("/api/proactive/stream"));

    const ingestProactive = (item: ProactiveNotificationItem, triggerBrowserAlert: boolean) => {
      if (!item || item.dismissed) return;
      if (!item.read) {
        setProactiveCheckIn({
          id: item.id,
          title: item.title,
          message: item.message,
        });
      }
      setNotifications((prev) => {
        if (prev.some((p) => p.id === item.id)) return prev;
        return [
          {
            id: item.id,
            title: item.title,
            detail: item.message,
            category: "workflow" as const,
            createdAt: item.createdAt,
            read: item.read,
          },
          ...prev,
        ].slice(0, 30);
      });

      if (
        triggerBrowserAlert &&
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        if ("serviceWorker" in navigator) {
          navigator.serviceWorker.ready
            .then((reg) =>
              reg.showNotification(item.title, {
                body: item.message,
                icon: "/assets/aether-logo.svg",
                tag: item.id,
              })
            )
            .catch(() => {
              new Notification(item.title, { body: item.message, tag: item.id });
            });
        } else {
          new Notification(item.title, { body: item.message, tag: item.id });
        }
      }
    };

    es.addEventListener("proactive_snapshot", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          notifications?: ProactiveNotificationItem[];
        };
        const latestUnread = data.notifications?.find((n) => !n.read && !n.dismissed);
        if (latestUnread) {
          ingestProactive(latestUnread, false);
        }
      } catch {
        // Ignore parse error
      }
    });

    es.addEventListener("proactive_notification", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          notification?: ProactiveNotificationItem;
        };
        if (data.notification) {
          ingestProactive(data.notification, true);
        }
      } catch {
        // Ignore parse error
      }
    });

    return () => {
      es.close();
    };
  }, []);

  // Sync projects, pending tasks & preferred language context to AETHER Proactive Engine
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const unfinishedProjects = chatProjects.map((p) => ({
        id: p.id,
        name: p.name,
        progressNote: p.description || undefined,
        updatedAt: p.updatedAt,
      }));
      const pendingTasks = tasks
        .filter((t) => t.status !== "completed")
        .map((t) => ({
          id: t.id,
          title: t.title,
        }));
      void fetch(apiUrl("/api/proactive/context"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preferredLanguage: userProfile.preferredLanguage,
          unfinishedProjects,
          pendingTasks,
          resetIgnoredBackoff: false,
        }),
      }).catch(() => {});
    }, 600);
    return () => window.clearTimeout(timer);
  }, [chatProjects, tasks, userProfile.preferredLanguage]);

  const handleUpdateMemoryPrefs = useCallback(
    (next: AetherMemoryPreferences) => {
      setMemoryPrefs(next);
      aetherMemoryStore.save(next);
    },
    []
  );

  const handleUpdateUserProfile = useCallback((next: UserProfileState) => {
    setUserProfile(next);
    aetherProfileStore.save(next);
  }, []);

  const handleUpdateModelRouterPref = useCallback(
    (next: ModelRouterPreference) => {
      setModelRouterPref(next);
      aetherModelRouterStore.save(next);
      if (next.operatingMode) {
        void fetch(apiUrl("/api/models/router/policy"), {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ operatingMode: next.operatingMode }),
        }).catch(() => {});
      }
    },
    []
  );

  const handleAddTask = useCallback((task: TaskManagerItem) => {
    setTasks((prev) => {
      const next = [task, ...prev];
      aetherTaskStore.save(next);
      return next;
    });
  }, []);

  const handleToggleTaskStatus = useCallback((id: string) => {
    setTasks((prev) => {
      const next = prev.map((t) =>
        t.id === id
          ? {
              ...t,
              status:
                t.status === "completed"
                  ? ("pending" as const)
                  : ("completed" as const),
              updatedAt: Date.now(),
            }
          : t
      );
      aetherTaskStore.save(next);
      return next;
    });
  }, []);

  const handleDeleteTask = useCallback((id: string) => {
    setTasks((prev) => {
      const next = prev.filter((t) => t.id !== id);
      aetherTaskStore.save(next);
      return next;
    });
  }, []);

  const handleClearTasks = useCallback(() => {
    setTasks([]);
    aetherTaskStore.save([]);
  }, []);

  const handleUpdateInteractionSettings = useCallback(
    (next: InteractionSettingsState) => {
      setInteractionSettings(next);
      try {
        localStorage.setItem(INTERACTION_SETTINGS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      if (next.paused) {
        voiceAudioController.stop(false);
        setSpeechAmplitude(0);
        setActivity("sleeping");
      } else if (activity === "sleeping") {
        setActivity("waking");
        window.setTimeout(() => {
          setActivity((cur) => (cur === "waking" ? "idle" : cur));
        }, 1200);
      }
    },
    [activity]
  );

  const handleUpdateAnimationSettings = useCallback(
    (next: AnimationSettingsState) => {
      setAnimationSettings(next);
      try {
        localStorage.setItem(ANIMATION_SETTINGS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
    },
    []
  );

  const handleInterruptSpeech = useCallback(() => {
    voiceAudioController.stop(false);
    setSpeechAmplitude(0);
    setActivity((cur) => (cur === "speaking" ? "idle" : cur));
  }, []);

  const handleToggleWebSearch = useCallback((next: boolean) => {
    setWebSearchEnabled(next);
    webSearchEnabledRef.current = next;
    try {
      localStorage.setItem(WEB_SEARCH_ENABLED_KEY, next ? "true" : "false");
    } catch {
      // Ignore storage errors
    }
  }, []);

  const applyBackendInterfaceCommand = useCallback(
    (cmd: BackendInterfaceCommand | undefined) => {
      if (!cmd || !cmd.isCommand) return;
      if (typeof cmd.enableWebSearch === "boolean") {
        handleToggleWebSearch(cmd.enableWebSearch);
      }
      if (cmd.targetInterface === "hologram") {
        handleChangeCompanion("aeris");
        navigateTo("dashboard");
        setInteractionSettings((prev) => ({
          ...prev,
          preferredInterface: "hologram",
        }));
      } else if (cmd.targetInterface === "core") {
        handleChangeCompanion("aether");
        navigateTo("dashboard");
        setInteractionSettings((prev) => ({
          ...prev,
          preferredInterface: "core",
        }));
      } else if (cmd.targetInterface === "search") {
        navigateTo("chatbot", "chat");
        setInteractionSettings((prev) => ({
          ...prev,
          preferredInterface: "search",
        }));
      }

      if (cmd.targetCommMode || cmd.targetVoiceResponse) {
        setInteractionSettings((prev) => {
          const next: InteractionSettingsState = {
            ...prev,
            communicationMode: cmd.targetCommMode ?? prev.communicationMode,
            voiceResponseMode: cmd.targetVoiceResponse ?? prev.voiceResponseMode,
            continuousVoiceConversation:
              cmd.targetCommMode === "voice"
                ? true
                : prev.continuousVoiceConversation,
            micMode:
              cmd.targetCommMode === "voice" ? "continuous" : prev.micMode,
          };
          interactionSettingsRef.current = next;
          try {
            localStorage.setItem(INTERACTION_SETTINGS_KEY, JSON.stringify(next));
          } catch {
            // Ignore
          }
          return next;
        });
        const curVoice = voiceSettingsRef.current;
        if (cmd.targetVoiceResponse === "text_only") {
          handleUpdateVoiceSettings({ ...curVoice, muted: true });
        } else if (cmd.targetVoiceResponse === "auto_speak" || cmd.targetCommMode === "voice") {
          handleUpdateVoiceSettings({
            ...curVoice,
            muted: false,
            autoSpeakReplies: true,
          });
        }
      }
    },
    [handleChangeCompanion, handleToggleWebSearch, handleUpdateVoiceSettings, navigateTo]
  );

  const handleAerisVoiceCommand = useCallback(
    (cmd: AerisCommandType) => {
      setAerisState((prev) => applyAerisCommand(prev, cmd));
      pushNotification(
        "Spatial Control",
        `Executed "${cmd.replace(/_/g, " ")}"`,
        "voice"
      );
    },
    [pushNotification]
  );

  const handleAppVoiceCommand = useCallback(
    (cmd: AppVoiceCommandType, rawText?: string) => {
      const curVoice = voiceSettingsRef.current;
      const curInteraction = interactionSettingsRef.current;
      if (cmd === "hey_aether" || cmd === "switch_core") {
        handleChangeCompanion("aether");
        navigateTo("dashboard");
        setInteractionSettings((prev) => ({ ...prev, preferredInterface: "core" }));
        pushNotification("Stage Focused", "AETHER CORE view is now active.", "voice");
      } else if (cmd === "hey_aeris" || cmd === "switch_hologram") {
        handleChangeCompanion("aeris");
        navigateTo("dashboard");
        setInteractionSettings((prev) => ({ ...prev, preferredInterface: "hologram" }));
        pushNotification("Stage Focused", "AERIS hologram view is now active.", "voice");
      } else if (cmd === "switch_voice") {
        handleUpdateVoiceSettings({
          ...curVoice,
          activeVoice: "aeris",
          aetherVoice: "aether",
          aerisVoice: "lyra",
        });
        pushNotification(
          "Universal AI Voice Active",
          "AETHER and AERIS now share one unified voice: Universal AI Voice (Sulafat).",
          "voice"
        );
      } else if (cmd === "switch_search") {
        navigateTo("chatbot", "chat");
        setInteractionSettings((prev) => ({ ...prev, preferredInterface: "search" }));
        pushNotification("Interface Switched", "Search Bar chat is now active.", "voice");
      } else if (cmd === "start_voice_chat") {
        handleUpdateInteractionSettings({
          ...curInteraction,
          communicationMode: "voice",
          voiceResponseMode: "auto_speak",
          micMode: "continuous",
          paused: false,
          continuousVoiceConversation: true,
        });
        handleUpdateVoiceSettings({ ...curVoice, muted: false, autoSpeakReplies: true });
      } else if (cmd === "reply_text_only") {
        handleUpdateInteractionSettings({
          ...curInteraction,
          communicationMode: "text",
          voiceResponseMode: "text_only",
        });
        handleUpdateVoiceSettings({ ...curVoice, muted: true });
        handleInterruptSpeech();
      } else if (cmd === "reply_speak") {
        handleUpdateInteractionSettings({
          ...curInteraction,
          communicationMode: "text_voice",
          voiceResponseMode: "auto_speak",
        });
        handleUpdateVoiceSettings({ ...curVoice, muted: false, autoSpeakReplies: true });
      } else if (cmd === "pause_conversation") {
        handleUpdateInteractionSettings({ ...curInteraction, paused: true });
      } else if (cmd === "resume_conversation") {
        handleUpdateInteractionSettings({ ...curInteraction, paused: false });
      } else if (cmd === "interrupt_speech") {
        handleInterruptSpeech();
      }
    },
    [
      handleChangeCompanion,
      handleInterruptSpeech,
      handleUpdateInteractionSettings,
      handleUpdateVoiceSettings,
      navigateTo,
      pushNotification,
    ]
  );

  const handleAppendCommandMessage = useCallback(
    (userText: string, assistantText: string) => {
      const targetId = activeConversationRef.current?.id;
      if (!targetId) return;
      const now = Date.now();
      const entries: ChatMessage[] = [];
      if (userText.trim()) {
        entries.push({
          id: createUniqueId("cmd-user"),
          role: "user",
          content: userText.trim(),
          createdAt: now,
        });
      }
      if (assistantText.trim()) {
        entries.push({
          id: createUniqueId("cmd-ai"),
          role: "assistant",
          content: assistantText.trim(),
          activeProviderName: "AETHER App Control",
          createdAt: now + 1,
        });
      }
      if (entries.length === 0) return;
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== targetId) return c;
          const nextTitle =
            c.messages.length === 0 && userText.trim()
              ? userText.trim().slice(0, 42)
              : c.title;
          return {
            ...c,
            title: nextTitle,
            messages: [...c.messages, ...entries],
            updatedAt: now,
          };
        })
      );
    },
    []
  );

  const handleExecuteAppCommand = useCallback(
    (
      cmd: AppCommand,
      lang: CommandLang,
      localHandlers?: {
        setDeepThinking?: (next: boolean) => void;
      }
    ): AppCommandExecutionResult => {
      const msg = (en: string, hinglish: string, hi: string) =>
        lang === "hi" ? hi : lang === "hinglish" ? hinglish : en;

      const computeAdjusted = (
        cur: number,
        mode: "increase" | "decrease" | "set" | "reset",
        step: number,
        defVal: number,
        rawVal: number | undefined,
        min: number,
        max: number,
        isPercent = false
      ) => {
        if (mode === "reset") return defVal;
        if (mode === "set" && typeof rawVal === "number" && Number.isFinite(rawVal)) {
          const scaled = isPercent ? rawVal / 100 : rawVal > 2 && max <= 2 ? rawVal / 100 : rawVal;
          return Math.min(max, Math.max(min, scaled));
        }
        const delta =
          typeof rawVal === "number" && Number.isFinite(rawVal)
            ? isPercent
              ? rawVal / 100
              : Math.min(step * 3, Math.max(step * 0.5, rawVal > 2 ? rawVal / 100 : rawVal))
            : step;
        return Math.min(max, Math.max(min, mode === "increase" ? cur + delta : cur - delta));
      };

      try {
        const recordControl = (target: AppControlContext["lastControl"]) => {
          appControlContextRef.current = {
            ...appControlContextRef.current,
            activePage: activePageRef.current,
            activeTab: workspaceTabRef.current,
            lastControl: target,
          };
        };
        const autoTargetMap: Partial<Record<AppCommand["type"], AppControlContext["lastControl"]>> = {
          display_scale: "display_scale",
          hologram_brightness: "hologram_brightness",
          hologram_visibility: "hologram_visibility",
          chatbot_display_size: "chatbot_display_size",
          chatbot_opacity: "chatbot_opacity",
          set_sidebar: "sidebar",
          set_fullscreen: "fullscreen",
          set_muted: "muted",
          set_auto_speak: "auto_speak",
          set_streaming_tts: "streaming_tts",
          voice_speed: "voice_speed",
          voice_pitch: "voice_pitch",
          voice_volume: "voice_volume",
          set_web_search: "web_search",
          set_deep_thinking: "deep_thinking",
          set_memory_enabled: "memory",
        };
        if (cmd.type === "set_animation_effect") {
          recordControl(cmd.effect);
        } else if (autoTargetMap[cmd.type]) {
          recordControl(autoTargetMap[cmd.type]);
        }
        switch (cmd.type) {
          case "navigate": {
            const targetTab = cmd.tab ?? "chat";
            if (
              cmd.target === "dashboard" &&
              activePageRef.current === "dashboard" &&
              !dashboardSettingsOpenRef.current
            ) {
              return {
                ok: true,
                status: "executed",
                actionLabel: "Already Home",
                message: msg(
                  "You are already on the Home screen.",
                  "Aap pehle se Home screen par hain.",
                  "आप पहले से होम स्क्रीन पर हैं।"
                ),
              };
            }
            if (
              cmd.target === "chatbot" &&
              activePageRef.current === "chatbot" &&
              workspaceTabRef.current === targetTab
            ) {
              const dupLabel = targetTab === "chat" ? "Full chatbot" : targetTab.toUpperCase();
              return {
                ok: true,
                status: "executed",
                actionLabel: `Already Open → ${dupLabel}`,
                message: msg(
                  `${dupLabel} is already open.`,
                  `${dupLabel} pehle se open hai.`,
                  `${dupLabel} पहले से खुला है।`
                ),
              };
            }
            navigateTo(cmd.target, targetTab);
            const label =
              cmd.target === "dashboard"
                ? "Home"
                : targetTab === "chat"
                ? "Full Chatbot"
                : targetTab.toUpperCase();
            return {
              ok: true,
              status: "executed",
              actionLabel: `Navigate → ${label}`,
              message: msg(
                `Opened ${label}.`,
                `${label} khol diya.`,
                `${label} खोल दिया गया है।`
              ),
            };
          }
          case "open_core": {
            if (
              activePageRef.current === "dashboard" &&
              coreModeRef.current === "core" &&
              displaySettingsRef.current.hologramVisible &&
              !dashboardSettingsOpenRef.current
            ) {
              return {
                ok: true,
                status: "executed",
                actionLabel: "AETHER Core",
                message: msg(
                  "AETHER Core is already open.",
                  "AETHER Core pehle se open hai.",
                  "AETHER Core पहले से खुला है।"
                ),
              };
            }
            handleChangeCompanion("aether");
            if (!displaySettingsRef.current.hologramVisible) {
              handleUpdateDisplaySettings({
                ...displaySettingsRef.current,
                hologramVisible: true,
              });
            }
            navigateTo("dashboard");
            setInteractionSettings((prev) => ({ ...prev, preferredInterface: "core" }));
            return {
              ok: true,
              status: "executed",
              actionLabel: "AETHER Core",
              message: msg(
                "AETHER Core is now open.",
                "AETHER Core open kar diya.",
                "AETHER Core खोल दिया गया है।"
              ),
            };
          }
          case "open_hologram": {
            if (
              activePageRef.current === "dashboard" &&
              coreModeRef.current === "hologram" &&
              displaySettingsRef.current.hologramVisible &&
              !dashboardSettingsOpenRef.current
            ) {
              return {
                ok: true,
                status: "executed",
                actionLabel: "AERIS Hologram",
                message: msg(
                  "AERIS Hologram is already open.",
                  "AERIS Hologram pehle se open hai.",
                  "AERIS होलोग्राम पहले से खुला है।"
                ),
              };
            }
            handleChangeCompanion("aeris");
            if (!displaySettingsRef.current.hologramVisible) {
              handleUpdateDisplaySettings({
                ...displaySettingsRef.current,
                hologramVisible: true,
              });
            }
            navigateTo("dashboard");
            setInteractionSettings((prev) => ({ ...prev, preferredInterface: "hologram" }));
            return {
              ok: true,
              status: "executed",
              actionLabel: "AERIS Hologram",
              message: msg(
                "AERIS Hologram is now open.",
                "AERIS Hologram open kar diya.",
                "AERIS होलोग्राम खोल दिया गया है।"
              ),
            };
          }
          case "open_settings": {
            if (
              activePageRef.current === "dashboard" &&
              dashboardSettingsOpenRef.current &&
              dashboardSettingsViewRef.current === "main"
            ) {
              return {
                ok: true,
                status: "executed",
                actionLabel: "Settings",
                message: msg(
                  "Settings is already open.",
                  "Settings pehle se open hai.",
                  "सेटिंग्स पहले से खुली हैं।"
                ),
              };
            }
            setDashboardSettingsView("main");
            setDashboardSettingsOpen(true);
            setActivePage("dashboard");
            return {
              ok: true,
              status: "executed",
              actionLabel: "Settings",
              message: msg(
                "Settings opened.",
                "Settings khol di.",
                "सेटिंग्स खोल दी गई हैं।"
              ),
            };
          }
          case "close_settings": {
            if (!dashboardSettingsOpenRef.current) {
              return {
                ok: true,
                status: "executed",
                actionLabel: "Close Settings",
                message: msg(
                  "Settings is already closed.",
                  "Settings pehle se band hai.",
                  "सेटिंग्स पहले से बंद हैं।"
                ),
              };
            }
            setDashboardSettingsOpen(false);
            setDashboardSettingsView("main");
            return {
              ok: true,
              status: "executed",
              actionLabel: "Close Settings",
              message: msg(
                "Settings closed.",
                "Settings band kar di.",
                "सेटिंग्स बंद कर दी गई हैं।"
              ),
            };
          }
          case "open_voice_studio": {
            if (
              activePageRef.current === "dashboard" &&
              dashboardSettingsOpenRef.current &&
              dashboardSettingsViewRef.current === "voice"
            ) {
              return {
                ok: true,
                status: "executed",
                actionLabel: "Voice Studio",
                message: msg(
                  "Voice Studio is already open.",
                  "Voice Studio pehle se open hai.",
                  "वॉइस स्टूडियो पहले से खुला है।"
                ),
              };
            }
            openVoiceStudioInSettings();
            return {
              ok: true,
              status: "executed",
              actionLabel: "Voice Studio",
              message: msg(
                "Voice Studio opened.",
                "Voice Studio open kar diya.",
                "वॉइस स्टूडियो खोल दिया गया है।"
              ),
            };
          }
          case "open_short_chatbot": {
            navigateTo("dashboard");
            setShortChatbotOpenTick((t) => t + 1);
            return {
              ok: true,
              status: "executed",
              actionLabel: "Short Chatbot",
              message: msg(
                "Short chatbot opened on the home screen.",
                "Home screen par short chatbot open kar diya.",
                "होम स्क्रीन पर शॉर्ट चैटबॉट खोल दिया गया है।"
              ),
            };
          }
          case "open_full_chatbot": {
            if (
              activePageRef.current === "chatbot" &&
              workspaceTabRef.current === "chat"
            ) {
              return {
                ok: true,
                status: "executed",
                actionLabel: "Full Chatbot",
                message: msg(
                  "Full chatbot is already open.",
                  "Full chatbot pehle se open hai.",
                  "फुल चैटबॉट पहले से खुला है।"
                ),
              };
            }
            navigateTo("chatbot", "chat");
            return {
              ok: true,
              status: "executed",
              actionLabel: "Full Chatbot",
              message: msg(
                "Full chatbot opened.",
                "Full chatbot open kar diya.",
                "फुल चैटबॉट खोल दिया गया है।"
              ),
            };
          }
          case "close_chatbot": {
            if (activePageRef.current === "chatbot") {
              navigateTo("dashboard");
              return {
                ok: true,
                status: "executed",
                actionLabel: "Close Chatbot",
                message: msg(
                  "Chatbot closed. Returned to Home.",
                  "Chatbot band kar diya. Home par aa gaye.",
                  "चैटबॉट बंद कर दिया गया है। होम स्क्रीन पर वापस आ गए।"
                ),
              };
            }
            setShortChatbotCloseTick((t) => t + 1);
            return {
              ok: true,
              status: "executed",
              actionLabel: "Close Short Chatbot",
              message: msg(
                "Short chatbot closed.",
                "Short chatbot band kar diya.",
                "शॉर्ट चैटबॉट बंद कर दिया गया है।"
              ),
            };
          }
          case "new_chat": {
            handleNewConversation();
            navigateTo("chatbot", "chat");
            return {
              ok: true,
              status: "executed",
              actionLabel: "New Chat",
              message: msg(
                "Started a new chat.",
                "Nayi chat start kar di.",
                "नई चैट शुरू कर दी गई है।"
              ),
            };
          }
          case "set_sidebar": {
            setChatbotSidebarOpen(cmd.open);
            recordControl("sidebar");
            return {
              ok: true,
              status: "executed",
              verified: true,
              actionLabel: cmd.open ? "Open Sidebar" : "Close Sidebar",
              message: cmd.open
                ? msg("Sidebar opened.", "Sidebar khol diya.", "साइडबार खोल दिया गया है।")
                : msg("Sidebar closed.", "Sidebar band kar diya.", "साइडबार बंद कर दिया गया है।"),
            };
          }
          case "set_theme": {
            const cur = displaySettingsRef.current;
            const nextTheme =
              cmd.theme === "toggle"
                ? cur.theme === "dark"
                  ? "light"
                  : "dark"
                : cmd.theme;
            handleUpdateDisplaySettings({ ...cur, theme: nextTheme });
            const verified =
              typeof document === "undefined" ||
              document.documentElement.dataset.theme === nextTheme;
            return {
              ok: true,
              status: "executed",
              verified,
              actionLabel: nextTheme === "dark" ? "Dark Mode" : "Light Mode",
              message:
                nextTheme === "dark"
                  ? msg("Dark mode enabled in the background.", "Dark mode background mein enable kar diya.", "डार्क मोड पृष्ठभूमि में चालू कर दिया गया है।")
                  : msg("Light mode enabled in the background.", "Light mode background mein enable kar diya.", "लाइट मोड पृष्ठभूमि में चालू कर दिया गया है।"),
            };
          }
          case "display_scale": {
            const cur = displaySettingsRef.current;
            const nextScale = clampDisplayScale(
              computeAdjusted(
                cur.displayScale,
                cmd.mode,
                DISPLAY_SCALE_STEP,
                DEFAULT_DISPLAY_SETTINGS.displayScale,
                cmd.value,
                0.85,
                1.3,
                true
              )
            );
            handleUpdateDisplaySettings({ ...cur, displayScale: nextScale });
            recordControl("display_scale");
            const pct = Math.round(nextScale * 100);
            return {
              ok: true,
              status: "executed",
              verified: true,
              actionLabel: `Display Size ${pct}%`,
              message: msg(
                `Display size set to ${pct}%.`,
                `Display size ${pct}% kar diya.`,
                `डिस्प्ले साइज ${pct}% कर दिया गया है।`
              ),
            };
          }
          case "hologram_brightness": {
            const cur = displaySettingsRef.current;
            const nextBrightness = clampHologramBrightness(
              computeAdjusted(
                cur.hologramBrightness,
                cmd.mode,
                HOLOGRAM_BRIGHTNESS_STEP,
                DEFAULT_DISPLAY_SETTINGS.hologramBrightness,
                cmd.value,
                0.4,
                1.6,
                true
              )
            );
            handleUpdateDisplaySettings({
              ...cur,
              hologramBrightness: nextBrightness,
            });
            const pct = Math.round(nextBrightness * 100);
            return {
              ok: true,
              status: "executed",
              actionLabel: `Brightness ${pct}%`,
              message: msg(
                `Hologram brightness set to ${pct}%.`,
                `Hologram brightness ${pct}% kar di.`,
                `होलोग्राम ब्राइटनेस ${pct}% कर दी गई है।`
              ),
            };
          }
          case "hologram_visibility": {
            const cur = displaySettingsRef.current;
            const nextVisible =
              cmd.visible === "toggle" ? !cur.hologramVisible : cmd.visible;
            handleUpdateDisplaySettings({ ...cur, hologramVisible: nextVisible });
            return {
              ok: true,
              status: "executed",
              actionLabel: nextVisible ? "Show Hologram" : "Hide Hologram",
              message: nextVisible
                ? msg("Hologram is now visible.", "Hologram dikha diya.", "होलोग्राम अब दिख रहा है।")
                : msg(
                    "Hologram hidden. Say 'Hologram show karo' anytime to bring it back.",
                    "Hologram hide kar diya. Wapas laane ke liye 'Hologram show karo' bolna.",
                    "होलोग्राम छुपा दिया गया है। वापस लाने के लिए 'होलोग्राम दिखाओ' बोलें।"
                  ),
            };
          }
          case "chatbot_visibility": {
            const curSize = loadChatbotDisplayLevel();
            const curOpacity = loadChatbotOpacity();
            let nextSize = curSize;
            let nextOpacity = curOpacity;
            let label = "Chatbot Visibility";
            if (cmd.mode === "full") {
              nextSize = 100;
              nextOpacity = 100;
              label = "Chatbot Full Visible";
            } else if (cmd.mode === "less") {
              nextOpacity = Math.max(30, curOpacity - 25);
              label = "Chatbot Less Visible";
            } else if (cmd.mode === "more") {
              nextOpacity = Math.min(100, curOpacity + 25);
              label = "Chatbot More Visible";
            } else if (cmd.mode === "compact") {
              nextSize = 15;
              label = "Chatbot Compact";
            } else {
              nextSize = DEFAULT_CHATBOT_DISPLAY_LEVEL;
              nextOpacity = DEFAULT_CHATBOT_BG_OPACITY;
              label = "Chatbot Normal";
            }
            const savedSize = saveChatbotDisplayLevel(nextSize);
            const savedOpacity = saveChatbotOpacity(nextOpacity);
            const verified =
              loadChatbotDisplayLevel() === savedSize &&
              loadChatbotOpacity() === savedOpacity;
            recordControl(cmd.mode === "compact" ? "chatbot_display_size" : "chatbot_opacity");
            return {
              ok: true,
              status: "executed",
              verified,
              actionLabel: label,
              message: msg(
                `Chatbot updated in place (size: ${savedSize}%, visibility/opacity: ${savedOpacity}%)${verified ? " — verified." : "."}`,
                `Chatbot yahin update kar diya (size: ${savedSize}%, visibility: ${savedOpacity}%)${verified ? " — verified." : "."}`,
                `चैटबॉट यहीं अपडेट कर दिया गया है (साइज: ${savedSize}%, दृश्यता: ${savedOpacity}%)${verified ? " — सत्यापित।" : "।"}`
              ),
            };
          }
          case "chatbot_display_size": {
            const cur = loadChatbotDisplayLevel();
            const next =
              cmd.mode === "reset"
                ? DEFAULT_CHATBOT_DISPLAY_LEVEL
                : cmd.mode === "set" && typeof cmd.value === "number"
                ? cmd.value
                : cmd.mode === "increase"
                ? cur + (cmd.value ?? 20)
                : cur - (cmd.value ?? 20);
            const saved = saveChatbotDisplayLevel(next);
            const verified = loadChatbotDisplayLevel() === saved;
            recordControl("chatbot_display_size");
            return {
              ok: true,
              status: "executed",
              verified,
              actionLabel: `Chatbot Size ${saved}%`,
              message: msg(
                `Chatbot display size set to ${saved}%${verified ? " (verified)." : "."}`,
                `Chatbot display size ${saved}% kar diya${verified ? " (verified)." : "."}`,
                `चैटबॉट डिस्प्ले साइज ${saved}% कर दिया गया है${verified ? " (सत्यापित)।" : "।"}`
              ),
            };
          }
          case "chatbot_opacity": {
            const cur = loadChatbotOpacity();
            const next =
              cmd.mode === "reset"
                ? DEFAULT_CHATBOT_BG_OPACITY
                : cmd.mode === "set" && typeof cmd.value === "number"
                ? cmd.value
                : cmd.mode === "increase"
                ? cur + (cmd.value ?? 15)
                : cur - (cmd.value ?? 15);
            const saved = saveChatbotOpacity(next);
            const verified = loadChatbotOpacity() === saved;
            recordControl("chatbot_opacity");
            return {
              ok: true,
              status: "executed",
              verified,
              actionLabel: `Opacity ${saved}%`,
              message: msg(
                `Chatbot background opacity set to ${saved}%${verified ? " (verified)." : "."}`,
                `Chatbot opacity ${saved}% kar di${verified ? " (verified)." : "."}`,
                `चैटबॉट ओपेसिटी ${saved}% कर दी गई है${verified ? " (सत्यापित)।" : "।"}`
              ),
            };
          }
          case "set_fullscreen": {
            const want =
              cmd.enabled === "toggle" ? !isFullScreen : cmd.enabled;
            if (want !== isFullScreen) {
              void handleToggleFullScreen();
            }
            return {
              ok: true,
              status: "executed",
              actionLabel: want ? "Fullscreen ON" : "Fullscreen OFF",
              message: want
                ? msg("Fullscreen enabled.", "Fullscreen on kar diya.", "फुल स्क्रीन चालू कर दिया गया है।")
                : msg("Exited fullscreen.", "Fullscreen band kar diya.", "फुल स्क्रीन बंद कर दिया गया है।"),
            };
          }
          case "set_animation_quality": {
            handleUpdateAnimationSettings({
              ...animationSettings,
              quality: cmd.quality,
            });
            return {
              ok: true,
              status: "executed",
              actionLabel: `Quality: ${cmd.quality}`,
              message: msg(
                `3D quality set to ${cmd.quality}.`,
                `3D quality ${cmd.quality} kar di.`,
                `3D क्वालिटी ${cmd.quality} कर दी गई है।`
              ),
            };
          }
          case "set_animation_effect": {
            handleUpdateAnimationSettings({
              ...animationSettings,
              effects: {
                ...animationSettings.effects,
                [cmd.effect]: cmd.enabled,
              },
            });
            return {
              ok: true,
              status: "executed",
              actionLabel: `${cmd.effect}: ${cmd.enabled ? "ON" : "OFF"}`,
              message: msg(
                `${cmd.effect} turned ${cmd.enabled ? "on" : "off"}.`,
                `${cmd.effect} ${cmd.enabled ? "on" : "off"} kar diya.`,
                `${cmd.effect} को ${cmd.enabled ? "चालू" : "बंद"} कर दिया गया है।`
              ),
            };
          }
          case "spatial_command": {
            handleAerisVoiceCommand(cmd.command);
            return {
              ok: true,
              status: "executed",
              actionLabel: cmd.command.replace(/_/g, " "),
              message: msg(
                `Executed "${cmd.command.replace(/_/g, " ")}".`,
                `"${cmd.command.replace(/_/g, " ")}" execute kar diya.`,
                `"${cmd.command.replace(/_/g, " ")}" पूरा कर दिया गया है।`
              ),
            };
          }
          case "set_hologram_theme": {
            const cur = hologramVisualSettingsRef.current;
            const applyAeris = cmd.target === "aeris" || cmd.target === "both";
            const applyCore = cmd.target === "core" || cmd.target === "both";
            const opts = {
              customColor: cmd.customColor,
              animationStyle: cmd.animationStyle,
              durationMinutes: cmd.durationMinutes ?? null,
            };
            const next: HologramVisualSettings = {
              ...cur,
              aeris: applyAeris ? applyPresetToLayer(cur.aeris, cmd.preset, opts) : cur.aeris,
              core: applyCore ? applyPresetToLayer(cur.core, cmd.preset, opts) : cur.core,
            };
            const persisted = handleUpdateHologramVisualSettings(next);
            if (!persisted) {
              return {
                ok: false,
                status: "failed",
                actionLabel: "Hologram Theme Failed",
                message: msg(
                  "Could not save the hologram theme change.",
                  "Hologram theme save nahi ho saka.",
                  "होलोग्राम थीम सेव नहीं हो सकी।"
                ),
              };
            }
            const targetLabel =
              cmd.target === "both"
                ? "AERIS & AETHER Core"
                : cmd.target === "aeris"
                ? "AERIS hologram"
                : "AETHER Core";
            const colorLabel =
              cmd.preset === "custom" && cmd.customColor
                ? cmd.customColor.toUpperCase()
                : cmd.preset.charAt(0).toUpperCase() + cmd.preset.slice(1);
            const dur =
              cmd.durationMinutes && cmd.durationMinutes > 0
                ? formatDurationLabel(cmd.durationMinutes)
                : null;
            return {
              ok: true,
              status: "executed",
              verified: true,
              actionLabel: `${targetLabel} · ${colorLabel}${dur ? ` (${dur})` : ""}`,
              message: dur
                ? msg(
                    `${targetLabel} set to ${colorLabel} for ${dur}. Previous theme will restore automatically.`,
                    `${targetLabel} ko ${dur} ke liye ${colorLabel} kar diya gaya hai. Time khatam hone par purana theme wapas aa jayega.`,
                    `${targetLabel} को ${dur} के लिए ${colorLabel} रंग में सेट कर दिया गया है। समय पूरा होने पर पिछली थीम अपने आप लौट आएगी।`
                  )
                : msg(
                    `${targetLabel} set to ${colorLabel} theme.`,
                    `${targetLabel} ko ${colorLabel} theme mein set kar diya.`,
                    `${targetLabel} को ${colorLabel} थीम में सेट कर दिया गया है।`
                  ),
            };
          }
          case "set_hologram_animation": {
            const cur = hologramVisualSettingsRef.current;
            const applyAeris = cmd.target === "aeris" || cmd.target === "both";
            const applyCore = cmd.target === "core" || cmd.target === "both";
            const targetLabel =
              cmd.target === "both"
                ? "AERIS & AETHER Core"
                : cmd.target === "aeris"
                ? "AERIS hologram"
                : "AETHER Core";

            const transform = (
              which: "aeris" | "core",
              layer: HologramVisualSettings["aeris"]
            ): HologramVisualSettings["aeris"] => {
              switch (cmd.action) {
                case "start":
                  return { ...layer, paused: false, stopped: false };
                case "pause":
                  return { ...layer, paused: true, stopped: false };
                case "stop":
                  return { ...layer, paused: false, stopped: true };
                case "reset":
                  return resetLayerToDefault(which);
                case "restore":
                  return restorePreviousLayerTheme(layer);
                case "cycle_on":
                  return { ...layer, autoCycle: true, paused: false, stopped: false };
                case "cycle_off":
                  return { ...layer, autoCycle: false };
                case "normal":
                  return {
                    ...layer,
                    animationSpeed: 1.0,
                    particleSpeed: 1.0,
                    glowIntensity: 1.0,
                    colorTransitionSpeed: which === "aeris" ? 0.75 : 0.65,
                    paused: false,
                    stopped: false,
                  };
                case "style":
                  return {
                    ...layer,
                    animationStyle: cmd.style ?? "aurora",
                    autoCycle: cmd.style === "rainbow" ? true : layer.autoCycle,
                    paused: false,
                    stopped: false,
                  };
                case "speed": {
                  const nextVal = Number(
                    computeAdjusted(layer.animationSpeed, cmd.mode ?? "set", 0.25, 1.0, cmd.value, 0.3, 2.5, false).toFixed(2)
                  );
                  return { ...layer, animationSpeed: nextVal, paused: false, stopped: false };
                }
                case "intensity": {
                  const nextVal = Number(
                    computeAdjusted(layer.glowIntensity, cmd.mode ?? "set", 0.2, 1.0, cmd.value, 0.3, 2.0, true).toFixed(2)
                  );
                  return { ...layer, glowIntensity: nextVal };
                }
                case "particle_speed": {
                  const nextVal = Number(
                    computeAdjusted(layer.particleSpeed, cmd.mode ?? "set", 0.25, 1.0, cmd.value, 0.3, 2.5, false).toFixed(2)
                  );
                  return { ...layer, particleSpeed: nextVal, paused: false, stopped: false };
                }
                default:
                  return layer;
              }
            };

            const next: HologramVisualSettings = {
              ...cur,
              aeris: applyAeris ? transform("aeris", cur.aeris) : cur.aeris,
              core: applyCore ? transform("core", cur.core) : cur.core,
            };
            const persisted = handleUpdateHologramVisualSettings(next);
            if (!persisted) {
              return {
                ok: false,
                status: "failed",
                actionLabel: "Animation Update Failed",
                message: msg(
                  "Could not save hologram animation settings.",
                  "Hologram animation settings save nahi ho sakin.",
                  "होलोग्राम एनिमेशन सेटिंग्स सेव नहीं हो सकीं।"
                ),
              };
            }
            const refLayer = applyAeris ? next.aeris : next.core;
            const summaryMap: Record<typeof cmd.action, [string, string, string]> = {
              start: [`${targetLabel} animation started.`, `${targetLabel} animation start kar diya.`, `${targetLabel} एनिमेशन शुरू कर दिया गया है।`],
              pause: [`${targetLabel} animation paused.`, `${targetLabel} animation pause kar diya.`, `${targetLabel} एनिमेशन रोक दिया गया है।`],
              stop: [`${targetLabel} animation stopped.`, `${targetLabel} animation stop kar diya.`, `${targetLabel} एनिमेशन बंद कर दिया गया है।`],
              reset: [`${targetLabel} restored to default look.`, `${targetLabel} default look par reset kar diya.`, `${targetLabel} को डिफ़ॉल्ट रूप में रीसेट कर दिया गया है।`],
              restore: [`${targetLabel} previous theme restored.`, `${targetLabel} ka purana theme wapas aa gaya.`, `${targetLabel} की पिछली थीम वापस आ गई है।`],
              cycle_on: [`Automatic color cycling enabled for ${targetLabel}.`, `${targetLabel} mein automatic color cycling on kar di.`, `${targetLabel} में ऑटोमैटिक कलर साइकिलिंग चालू कर दी गई है।`],
              cycle_off: [`Automatic color cycling disabled for ${targetLabel}.`, `${targetLabel} mein automatic color cycling off kar di.`, `${targetLabel} में ऑटोमैटिक कलर साइकिलिंग बंद कर दी गई है।`],
              style: [`${targetLabel} style set to ${refLayer.animationStyle}.`, `${targetLabel} style ${refLayer.animationStyle} kar diya.`, `${targetLabel} स्टाइल ${refLayer.animationStyle} कर दिया गया है।`],
              speed: [`${targetLabel} animation speed set to ${refLayer.animationSpeed.toFixed(2)}x.`, `${targetLabel} animation speed ${refLayer.animationSpeed.toFixed(2)}x kar di.`, `${targetLabel} एनिमेशन गति ${refLayer.animationSpeed.toFixed(2)}x कर दी गई है।`],
              intensity: [`${targetLabel} glow intensity set to ${Math.round(refLayer.glowIntensity * 100)}%.`, `${targetLabel} glow intensity ${Math.round(refLayer.glowIntensity * 100)}% kar di.`, `${targetLabel} ग्लो तीव्रता ${Math.round(refLayer.glowIntensity * 100)}% कर दी गई है।`],
              particle_speed: [`${targetLabel} particle speed set to ${refLayer.particleSpeed.toFixed(2)}x.`, `${targetLabel} particle speed ${refLayer.particleSpeed.toFixed(2)}x kar di.`, `${targetLabel} पार्टिकल गति ${refLayer.particleSpeed.toFixed(2)}x कर दी गई है।`],
              normal: [`${targetLabel} animation returned to normal speed & intensity.`, `${targetLabel} animation normal par aa gaya.`, `${targetLabel} एनिमेशन सामान्य गति और तीव्रता पर लौट आया है।`],
            };
            const [enMsg, hiEnMsg, hiMsg] = summaryMap[cmd.action];
            return {
              ok: true,
              status: "executed",
              verified: true,
              actionLabel: `${targetLabel} · ${cmd.action.replace(/_/g, " ")}`,
              message: msg(enMsg, hiEnMsg, hiMsg),
            };
          }
          case "set_muted": {
            handleUpdateVoiceSettings({
              ...voiceSettingsRef.current,
              muted: cmd.muted,
            });
            if (cmd.muted) handleInterruptSpeech();
            return {
              ok: true,
              status: "executed",
              actionLabel: cmd.muted ? "Voice Muted" : "Voice Unmuted",
              message: cmd.muted
                ? msg("Voice muted.", "Voice mute kar di.", "आवाज़ म्यूट कर दी गई है।")
                : msg("Voice unmuted.", "Voice unmute kar di.", "आवाज़ अनम्यूट कर दी गई है।"),
            };
          }
          case "set_auto_speak": {
            handleUpdateVoiceSettings({
              ...voiceSettingsRef.current,
              autoSpeakReplies: cmd.enabled,
              muted: cmd.enabled ? false : voiceSettingsRef.current.muted,
            });
            return {
              ok: true,
              status: "executed",
              actionLabel: `Auto-Speak ${cmd.enabled ? "ON" : "OFF"}`,
              message: msg(
                `Auto-speak turned ${cmd.enabled ? "on" : "off"}.`,
                `Auto-speak ${cmd.enabled ? "on" : "off"} kar diya.`,
                `ऑटो-स्पीक ${cmd.enabled ? "चालू" : "बंद"} कर दिया गया है।`
              ),
            };
          }
          case "set_streaming_tts": {
            handleUpdateVoiceSettings({
              ...voiceSettingsRef.current,
              streamingTts: cmd.enabled,
            });
            return {
              ok: true,
              status: "executed",
              actionLabel: `Streaming TTS ${cmd.enabled ? "ON" : "OFF"}`,
              message: msg(
                `Streaming TTS turned ${cmd.enabled ? "on" : "off"}.`,
                `Streaming TTS ${cmd.enabled ? "on" : "off"} kar diya.`,
                `स्ट्रीमिग TTS ${cmd.enabled ? "चालू" : "बंद"} कर दिया गया है।`
              ),
            };
          }
          case "voice_speed": {
            const cur = voiceSettingsRef.current;
            const prof = getActiveVoiceProfile(cur);
            const nextSpeed = Number(
              computeAdjusted(prof.speed, cmd.mode, 0.1, 1.0, cmd.value, 0.7, 1.4, false).toFixed(2)
            );
            handleUpdateVoiceSettings({
              ...cur,
              profiles: {
                ...cur.profiles,
                aeris: { ...cur.profiles.aeris, speed: nextSpeed },
                aether: { ...cur.profiles.aether, speed: nextSpeed },
              },
            });
            return {
              ok: true,
              status: "executed",
              actionLabel: `Voice Speed ${nextSpeed}x`,
              message: msg(
                `Voice speed set to ${nextSpeed}x.`,
                `Voice speed ${nextSpeed}x kar di.`,
                `आवाज़ की गति ${nextSpeed}x कर दी गई है।`
              ),
            };
          }
          case "voice_pitch": {
            const cur = voiceSettingsRef.current;
            const prof = getActiveVoiceProfile(cur);
            const nextPitch = Number(
              computeAdjusted(prof.pitch, cmd.mode, 0.1, 1.0, cmd.value, 0.7, 1.3, false).toFixed(2)
            );
            handleUpdateVoiceSettings({
              ...cur,
              profiles: {
                ...cur.profiles,
                aeris: { ...cur.profiles.aeris, pitch: nextPitch },
                aether: { ...cur.profiles.aether, pitch: nextPitch },
              },
            });
            return {
              ok: true,
              status: "executed",
              actionLabel: `Voice Pitch ${nextPitch}`,
              message: msg(
                `Voice pitch set to ${nextPitch}.`,
                `Voice pitch ${nextPitch} kar di.`,
                `आवाज़ की पिच ${nextPitch} कर दी गई है।`
              ),
            };
          }
          case "voice_volume": {
            const cur = voiceSettingsRef.current;
            const prof = getActiveVoiceProfile(cur);
            const nextVol = Number(
              computeAdjusted(prof.volume, cmd.mode, 0.15, 0.9, cmd.value, 0, 1, true).toFixed(2)
            );
            handleUpdateVoiceSettings({
              ...cur,
              muted: nextVol === 0 ? true : false,
              profiles: {
                ...cur.profiles,
                aeris: { ...cur.profiles.aeris, volume: nextVol },
                aether: { ...cur.profiles.aether, volume: nextVol },
              },
            });
            const pct = Math.round(nextVol * 100);
            return {
              ok: true,
              status: "executed",
              actionLabel: `Volume ${pct}%`,
              message: msg(
                `Voice volume set to ${pct}%.`,
                `Voice volume ${pct}% kar diya.`,
                `आवाज़ का वॉल्यूम ${pct}% कर दिया गया है।`
              ),
            };
          }
          case "set_voice_language": {
            const cur = voiceSettingsRef.current;
            handleUpdateVoiceSettings({
              ...cur,
              profiles: {
                ...cur.profiles,
                aeris: { ...cur.profiles.aeris, language: cmd.language },
                aether: { ...cur.profiles.aether, language: cmd.language },
              },
            });
            handleUpdateUserProfile({
              ...userProfileRef.current,
              preferredLanguage: cmd.language,
            });
            return {
              ok: true,
              status: "executed",
              actionLabel: `Language: ${cmd.language}`,
              message: msg(
                `Language switched to ${cmd.language}.`,
                `Language ${cmd.language} par set kar di.`,
                `भाषा ${cmd.language} पर सेट कर दी गई है।`
              ),
            };
          }
          case "set_voice_provider": {
            handleUpdateVoiceSettings({
              ...voiceSettingsRef.current,
              provider: cmd.provider,
            });
            return {
              ok: true,
              status: "executed",
              actionLabel: `Voice Engine: ${cmd.provider}`,
              message: msg(
                `Voice engine set to ${cmd.provider}.`,
                `Voice engine ${cmd.provider} kar diya.`,
                `वॉइस इंजन ${cmd.provider} सेट कर दिया गया है।`
              ),
            };
          }
          case "interrupt_speech": {
            handleInterruptSpeech();
            return {
              ok: true,
              status: "executed",
              actionLabel: "Stopped Speaking",
              message: msg("Stopped speaking.", "Bolna rok diya.", "बोलना रोक दिया गया है।"),
            };
          }
          case "set_engine_mode": {
            setSelfEngineMode(cmd.mode, true);
            return {
              ok: true,
              status: "executed",
              actionLabel: `Engine Mode: ${cmd.mode}`,
              message: msg(
                `AI engine mode set to ${cmd.mode}.`,
                `AI engine mode ${cmd.mode} kar diya.`,
                `AI इंजन मोड ${cmd.mode} कर दिया गया है।`
              ),
            };
          }
          case "set_web_search": {
            handleToggleWebSearch(cmd.enabled);
            recordControl("web_search");
            return {
              ok: true,
              status: "executed",
              verified: true,
              actionLabel: `Web Search ${cmd.enabled ? "ON" : "OFF"}`,
              message: msg(
                `Web search turned ${cmd.enabled ? "on" : "off"}.`,
                `Web search ${cmd.enabled ? "on" : "off"} kar diya.`,
                `वेब सर्च ${cmd.enabled ? "चालू" : "बंद"} कर दिया गया है।`
              ),
            };
          }
          case "set_deep_thinking": {
            if (!localHandlers?.setDeepThinking) {
              return {
                ok: false,
                status: "unsupported",
                message: msg(
                  "Deep thinking toggle is only available inside the chat view.",
                  "Deep thinking toggle abhi chat screen par available hai.",
                  "डीप थिंकिंग टॉगल केवल चैट स्क्रीन पर उपलब्ध है।"
                ),
              };
            }
            localHandlers.setDeepThinking(cmd.enabled);
            recordControl("deep_thinking");
            return {
              ok: true,
              status: "executed",
              verified: true,
              actionLabel: `Deep Thinking ${cmd.enabled ? "ON" : "OFF"}`,
              message: msg(
                `Deep thinking turned ${cmd.enabled ? "on" : "off"}.`,
                `Deep thinking ${cmd.enabled ? "on" : "off"} kar di.`,
                `डीप थिंकिंग ${cmd.enabled ? "चालू" : "बंद"} कर दी गई है।`
              ),
            };
          }
          case "set_comm_mode": {
            const cur = interactionSettingsRef.current;
            handleUpdateInteractionSettings({
              ...cur,
              communicationMode: cmd.mode,
              voiceResponseMode: cmd.mode === "text" ? "text_only" : "auto_speak",
              continuousVoiceConversation: cmd.mode === "voice",
              micMode: cmd.mode === "voice" ? "continuous" : cur.micMode,
            });
            handleUpdateVoiceSettings({
              ...voiceSettingsRef.current,
              muted: cmd.mode === "text",
              autoSpeakReplies: cmd.mode !== "text",
            });
            return {
              ok: true,
              status: "executed",
              actionLabel: `Mode: ${cmd.mode}`,
              message: msg(
                `Communication mode set to ${cmd.mode}.`,
                `Communication mode ${cmd.mode} kar diya.`,
                `कम्युनिकेशन मोड ${cmd.mode} सेट कर दिया गया है।`
              ),
            };
          }
          case "set_mic_mode": {
            handleUpdateInteractionSettings({
              ...interactionSettingsRef.current,
              micMode: cmd.mode,
            });
            return {
              ok: true,
              status: "executed",
              actionLabel: `Mic: ${cmd.mode}`,
              message: msg(
                `Mic mode set to ${cmd.mode}.`,
                `Mic mode ${cmd.mode} kar diya.`,
                `माइक मोड ${cmd.mode} सेट कर दिया गया है।`
              ),
            };
          }
          case "set_paused": {
            handleUpdateInteractionSettings({
              ...interactionSettingsRef.current,
              paused: cmd.paused,
            });
            return {
              ok: true,
              status: "executed",
              actionLabel: cmd.paused ? "Paused" : "Resumed",
              message: cmd.paused
                ? msg("Assistant paused.", "Assistant pause kar diya.", "असिस्टेंट को पॉज़ कर दिया गया है।")
                : msg("Assistant resumed.", "Assistant resume kar diya.", "असिस्टेंट फिर से शुरू हो गया है।"),
            };
          }
          case "clear_all_chats": {
            clearAllConversationsRef.current();
            return {
              ok: true,
              status: "executed",
              actionLabel: "Cleared Chats",
              message: msg(
                "All unlocked chat history cleared.",
                "Saari unlocked chat history clear kar di.",
                "सभी अनलॉक की गई चैट हिस्ट्री हटा दी गई है।"
              ),
            };
          }
          case "clear_tasks": {
            handleClearTasks();
            return {
              ok: true,
              status: "executed",
              actionLabel: "Cleared Tasks",
              message: msg("All tasks deleted.", "Saare tasks delete kar diye.", "सभी टास्क हटा दिए गए हैं।"),
            };
          }
          case "reset_voice_settings": {
            handleUpdateVoiceSettings({ ...DEFAULT_VOICE_SETTINGS });
            return {
              ok: true,
              status: "executed",
              actionLabel: "Voice Settings Reset",
              message: msg(
                "Voice Studio settings reset to defaults.",
                "Voice Studio settings default par reset kar di.",
                "वॉइस स्टूडियो सेटिंग्स रीसेट कर दी गई हैं।"
              ),
            };
          }
          case "reset_display_settings": {
            handleUpdateDisplaySettings({ ...DEFAULT_DISPLAY_SETTINGS });
            saveChatbotDisplayLevel(DEFAULT_CHATBOT_DISPLAY_LEVEL);
            saveChatbotOpacity(DEFAULT_CHATBOT_BG_OPACITY);
            return {
              ok: true,
              status: "executed",
              actionLabel: "Display Settings Reset",
              message: msg(
                "Display settings reset to defaults.",
                "Display settings default par reset kar di.",
                "डिस्प्ले सेटिंग्स रीसेट कर दी गई हैं।"
              ),
            };
          }
          case "reset_all_settings": {
            handleUpdateDisplaySettings({ ...DEFAULT_DISPLAY_SETTINGS });
            saveChatbotDisplayLevel(DEFAULT_CHATBOT_DISPLAY_LEVEL);
            saveChatbotOpacity(DEFAULT_CHATBOT_BG_OPACITY);
            handleUpdateVoiceSettings({ ...DEFAULT_VOICE_SETTINGS });
            handleUpdateAnimationSettings({ ...DEFAULT_ANIMATION_SETTINGS });
            handleUpdateHologramVisualSettings({
              aeris: resetLayerToDefault("aeris"),
              core: resetLayerToDefault("core"),
            });
            return {
              ok: true,
              status: "executed",
              actionLabel: "Settings Reset",
              message: msg(
                "Display, voice, hologram, and animation settings reset to defaults.",
                "Display, voice, hologram aur animation settings default par reset kar di.",
                "डिस्प्ले, वॉइस, होलोग्राम और एनिमेशन सेटिंग्स रीसेट कर दी गई हैं।"
              ),
            };
          }
          case "sign_out": {
            if (!firebaseUser) {
              return {
                ok: false,
                status: "failed",
                message: msg(
                  "You are not currently signed in.",
                  "Aap abhi sign in nahi hain.",
                  "आप अभी साइन इन नहीं हैं।"
                ),
              };
            }
            void handleSignOutGoogle();
            return {
              ok: true,
              status: "executed",
              actionLabel: "Sign Out",
              message: msg("Signing out.", "Sign out kar raha hoon.", "साइन आउट किया जा रहा है।"),
            };
          }
          case "clear_cloud_backup": {
            if (!firebaseUser) {
              return {
                ok: false,
                status: "failed",
                message: msg(
                  "Sign in first to manage cloud backups.",
                  "Cloud backup delete karne ke liye pehle sign in karein.",
                  "क्लाउड बैकअप हटाने के लिए पहले साइन इन करें।"
                ),
              };
            }
            void handleClearCloudBackup();
            return {
              ok: true,
              status: "executed",
              actionLabel: "Cloud Backup Cleared",
              message: msg(
                "Cloud backup deletion requested.",
                "Cloud backup delete karne ki request bhej di.",
                "क्लाउड बैकअप हटाने का अनुरोध भेज दिया गया है।"
              ),
            };
          }
          case "set_memory_enabled": {
            const next = { ...memoryPrefsRef.current, enabled: cmd.enabled };
            handleUpdateMemoryPrefs(next);
            recordControl("memory");
            return {
              ok: true,
              status: "executed",
              verified: true,
              actionLabel: `Memory ${cmd.enabled ? "ON" : "OFF"}`,
              message: msg(
                `Memory turned ${cmd.enabled ? "on" : "off"} in the background.`,
                `Memory background mein ${cmd.enabled ? "on" : "off"} kar di.`,
                `मेमोरी पृष्ठभूमि में ${cmd.enabled ? "चालू" : "बंद"} कर दी गई है।`
              ),
            };
          }
          case "select_ai_model": {
            const cur = modelRouterPrefRef.current;
            const next: ModelRouterPreference =
              cmd.mode === "auto"
                ? { ...cur, mode: "auto", speedBias: "balanced" }
                : cmd.mode === "provider"
                ? {
                    ...cur,
                    mode: cmd.provider ? "locked" : "auto",
                    provider: (cmd.provider as ModelRouterPreference["provider"]) ?? cur.provider,
                  }
                : { ...cur, mode: "auto", speedBias: cmd.mode };
            handleUpdateModelRouterPref(next);
            const desc =
              cmd.mode === "provider" && cmd.provider
                ? `provider **${cmd.provider}**`
                : `mode **${cmd.mode}**`;
            return {
              ok: true,
              status: "executed",
              verified: true,
              actionLabel: `Model: ${cmd.provider ?? cmd.mode}`,
              message: msg(
                `AI model routing updated in the background to ${desc}.`,
                `AI model selection background mein ${desc} par set kar diya.`,
                `AI मॉडल चयन पृष्ठभूमि में ${desc} पर सेट कर दिया गया है।`
              ),
            };
          }
          case "set_barge_in": {
            handleUpdateVoiceSettings({ ...voiceSettingsRef.current, bargeInEnabled: cmd.enabled });
            return {
              ok: true,
              status: "executed",
              verified: true,
              actionLabel: `Barge-In ${cmd.enabled ? "ON" : "OFF"}`,
              message: `Barge-in turned ${cmd.enabled ? "on" : "off"} in the background.`,
            };
          }
          case "set_echo_cancellation": {
            handleUpdateVoiceSettings({ ...voiceSettingsRef.current, echoCancellation: cmd.enabled });
            return {
              ok: true,
              status: "executed",
              verified: true,
              actionLabel: `Echo Cancel ${cmd.enabled ? "ON" : "OFF"}`,
              message: `Echo cancellation turned ${cmd.enabled ? "on" : "off"} in the background.`,
            };
          }
          case "set_noise_suppression": {
            handleUpdateVoiceSettings({ ...voiceSettingsRef.current, noiseSuppression: cmd.enabled });
            return {
              ok: true,
              status: "executed",
              verified: true,
              actionLabel: `Noise Suppress ${cmd.enabled ? "ON" : "OFF"}`,
              message: `Noise suppression turned ${cmd.enabled ? "on" : "off"} in the background.`,
            };
          }
          case "set_voice_emotion": {
            const cur = voiceSettingsRef.current;
            handleUpdateVoiceSettings({
              ...cur,
              profiles: {
                ...cur.profiles,
                aeris: { ...cur.profiles.aeris, emotion: cmd.emotion },
                aether: { ...cur.profiles.aether, emotion: cmd.emotion },
              },
            });
            return {
              ok: true,
              status: "executed",
              verified: true,
              actionLabel: `Voice Tone: ${cmd.emotion}`,
              message: `Voice emotion tone set to **${cmd.emotion}** in the background.`,
            };
          }
          case "set_auto_adapt_mobile": {
            handleUpdateAnimationSettings({ ...animationSettings, autoAdaptMobile: cmd.enabled });
            return {
              ok: true,
              status: "executed",
              verified: true,
              actionLabel: `Mobile Auto-Adapt ${cmd.enabled ? "ON" : "OFF"}`,
              message: `Mobile auto-adapt turned ${cmd.enabled ? "on" : "off"}.`,
            };
          }
          case "open_download_center": {
            navigateTo("chatbot", "hub");
            return {
              ok: true,
              status: "executed",
              verified: true,
              actionLabel: "Download Center",
              message: msg(
                "Opened Workspace Hub with the Download Center.",
                "Download Center ke liye Workspace Hub khol diya.",
                "डाउनलोड सेंटर के लिए वर्कस्पेस हब खोल दिया गया है।"
              ),
            };
          }
          case "list_capabilities": {
            const ds = displaySettingsRef.current;
            const vs = voiceSettingsRef.current;
            const prof = getActiveVoiceProfile(vs);
            const curSize = loadChatbotDisplayLevel();
            const curOpacity = loadChatbotOpacity();
            return {
              ok: true,
              status: "executed",
              verified: true,
              actionLabel: "App Capabilities",
              message: [
                "You can control all of these right here without leaving the chat:",
                `- **Theme & Display**: ${ds.theme} mode, scale ${Math.round(ds.displayScale * 100)}%, hologram ${ds.hologramVisible ? "visible" : "hidden"} (${Math.round(ds.hologramBrightness * 100)}%)`,
                `- **Chatbot Visibility**: size ${curSize}%, opacity ${curOpacity}% (try "Make this chatbot fully visible" / "compact")`,
                `- **API Keys & Permissions**: create (copy format), list, grant/remove permissions, toggle, rate limit, rotate, revoke`,
                `- **Voice & Sulafat**: ${prof.language}, ${vs.muted ? "muted" : "unmuted"}, speed ${prof.speed}x, volume ${Math.round(prof.volume * 100)}%`,
                `- **AI & Memory**: mode ${modelRouterPrefRef.current.mode}${modelRouterPrefRef.current.provider ? ` (${modelRouterPrefRef.current.provider})` : ""}, memory ${memoryPrefsRef.current.enabled ? "on" : "off"}`,
                `- **Notifications & Downloads**: check/toggle/clear notifications, Download Center links, platform status`,
                `- **Navigation & 3D**: Core, Hologram, IDE, Image/3D Studio, Settings, animations & effects`,
              ].join("\n"),
            };
          }
          case "external_action_blocked": {
            navigateTo("chatbot", cmd.actionLabel.includes("Delete") ? "library" : "integrations");
            return {
              ok: true,
              status: "executed",
              actionLabel: cmd.actionLabel,
              message: msg(
                cmd.actionLabel.includes("Delete")
                  ? "Opened Library so you can safely select what to delete."
                  : "Opened Integrations — external messages cannot be sent silently from chat.",
                cmd.actionLabel.includes("Delete")
                  ? "Library khol di — wahan se safely select karke delete karein."
                  : "Integrations khol diya — bahar message bina bridge ke seedha nahi bheja ja sakta.",
                cmd.actionLabel.includes("Delete")
                  ? "लाइब्रेरी खोल दी गई है — वहाँ से सुरक्षित रूप से चुनकर हटाएँ।"
                  : "इंटीग्रेशन खोल दिया गया है — बाहरी संदेश सीधे यहाँ से नहीं भेजे जा सकते।"
              ),
            };
          }
          default: {
            return {
              ok: false,
              status: "unsupported",
              message: msg(
                "This action runs asynchronously in the background.",
                "Ye action background mein run hota hai.",
                "यह क्रिया पृष्ठभूमि में चलती है।"
              ),
            };
          }
        }
      } catch (err) {
        return {
          ok: false,
          status: "failed",
          message: msg(
            `Could not complete that action: ${err instanceof Error ? err.message : "unknown error"}.`,
            `Action poora nahi ho saka: ${err instanceof Error ? err.message : "unknown error"}.`,
            `यह क्रिया पूरी नहीं हो सकी: ${err instanceof Error ? err.message : "अज्ञात त्रुटि"}।`
          ),
        };
      }
    },
    [
      animationSettings,
      firebaseUser,
      handleAerisVoiceCommand,
      handleChangeCompanion,
      handleClearCloudBackup,
      handleClearTasks,
      handleInterruptSpeech,
      handleSignOutGoogle,
      handleToggleFullScreen,
      handleToggleWebSearch,
      handleUpdateAnimationSettings,
      handleUpdateDisplaySettings,
      handleUpdateHologramVisualSettings,
      handleUpdateInteractionSettings,
      handleUpdateMemoryPrefs,
      handleUpdateModelRouterPref,
      handleUpdateUserProfile,
      handleUpdateVoiceSettings,
      isFullScreen,
      navigateTo,
      openVoiceStudioInSettings,
    ]
  );

  const handleExecuteAppCommandAsync = useCallback(
    async (
      cmd: AppCommand,
      lang: CommandLang,
      localHandlers?: {
        setDeepThinking?: (next: boolean) => void;
      }
    ): Promise<AppCommandExecutionResult> => {
      if (isAsyncBackgroundCommand(cmd)) {
        const res = await executeBackgroundCommand(cmd, lang, appControlContextRef.current);
        if (res) {
          if (res.contextUpdate) {
            appControlContextRef.current = {
              ...appControlContextRef.current,
              ...res.contextUpdate,
            };
          }
          return res;
        }
      }
      const syncRes = handleExecuteAppCommand(cmd, lang, localHandlers);
      if (syncRes.contextUpdate) {
        appControlContextRef.current = {
          ...appControlContextRef.current,
          ...syncRes.contextUpdate,
        };
      }
      return syncRes;
    },
    [handleExecuteAppCommand]
  );

  const handleGetAppControlContext = useCallback((): AppControlContext => {
    return {
      ...appControlContextRef.current,
      activePage: activePageRef.current,
      activeTab: workspaceTabRef.current,
    };
  }, []);

  const handleSaveLibraryItem = useCallback((item: LibraryItem) => {
    setLibraryItems((prev) => [item, ...prev.filter((p) => p.id !== item.id)]);
    void persistLibraryAsset(item);
  }, []);

  const handleDeleteLibraryItem = useCallback((id: string) => {
    setLibraryItems((prev) => prev.filter((item) => item.id !== id));
    void removeLibraryAsset(id);
  }, []);

  const handleSaveGeneratedImage = useCallback(
    (artifact: GeneratedImageArtifact) => {
      handleSaveLibraryItem({
        id: artifact.id,
        name: artifact.prompt.slice(0, 48) || "Generated Image",
        kind: "image",
        mimeType: artifact.mimeType,
        sizeBytes: Math.round((artifact.dataUrl.length * 3) / 4),
        dataUrl: artifact.dataUrl,
        source: "generated-image",
        prompt: artifact.prompt,
        createdAt: artifact.createdAt,
      });
    },
    [handleSaveLibraryItem]
  );

  const activeConversation = useMemo(
    () =>
      conversations.find((c) => c.id === activeConversationId) ??
      conversations[0],
    [conversations, activeConversationId]
  );
  const activeConversationRef = useRef(activeConversation);
  activeConversationRef.current = activeConversation;

  const handleRateMessage = useCallback(
    (
      msgId: string,
      rating: "like" | "dislike",
      reason?: string,
      details?: string
    ) => {
      const conv = activeConversation;
      const idx = conv.messages.findIndex((m) => m.id === msgId);
      const targetMsg = idx >= 0 ? conv.messages[idx] : undefined;
      const prevUserMsg =
        idx > 0
          ? [...conv.messages.slice(0, idx)]
              .reverse()
              .find((m) => m.role === "user")
          : undefined;

      setConversations((prev) =>
        prev.map((c) =>
          c.id === conv.id
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === msgId
                    ? { ...m, feedback: rating, feedbackReason: reason }
                    : m
                ),
              }
            : c
        )
      );

      if (targetMsg) {
        const entry: ChatFeedbackEntry = {
          id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          conversationId: conv.id,
          messageId: msgId,
          rating,
          reason,
          details,
          promptSnippet: (prevUserMsg?.content ?? "").slice(0, 140),
          responseSnippet: targetMsg.content.slice(0, 180),
          modelUsed: targetMsg.activeModel || targetMsg.activeProviderName,
          createdAt: Date.now(),
        };
        setFeedbackEntries((prev) => {
          const next = [
            entry,
            ...prev.filter((p) => p.messageId !== msgId || p.rating === "report"),
          ];
          aetherFeedbackStore.save(next);
          return next;
        });
      }
    },
    [activeConversation]
  );

  const handleReportMessage = useCallback(
    (msgId: string, reason: string) => {
      const conv = activeConversation;
      const idx = conv.messages.findIndex((m) => m.id === msgId);
      const targetMsg = idx >= 0 ? conv.messages[idx] : undefined;
      const prevUserMsg =
        idx > 0
          ? [...conv.messages.slice(0, idx)]
              .reverse()
              .find((m) => m.role === "user")
          : undefined;

      setConversations((prev) =>
        prev.map((c) =>
          c.id === conv.id
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === msgId ? { ...m, reported: true } : m
                ),
              }
            : c
        )
      );

      if (targetMsg) {
        const entry: ChatFeedbackEntry = {
          id: `rpt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          conversationId: conv.id,
          messageId: msgId,
          rating: "report",
          reason,
          promptSnippet: (prevUserMsg?.content ?? "").slice(0, 140),
          responseSnippet: targetMsg.content.slice(0, 180),
          modelUsed: targetMsg.activeModel || targetMsg.activeProviderName,
          createdAt: Date.now(),
        };
        setFeedbackEntries((prev) => {
          const next = [entry, ...prev];
          aetherFeedbackStore.save(next);
          return next;
        });
        pushNotification(
          "Response Reported",
          "Saved report locally in Data & Profile for quality tracking.",
          "system"
        );
      }
    },
    [activeConversation, pushNotification]
  );

  const handleDeleteFeedbackEntry = useCallback((id: string) => {
    setFeedbackEntries((prev) => {
      const next = prev.filter((e) => e.id !== id);
      aetherFeedbackStore.save(next);
      return next;
    });
  }, []);

  const handleClearFeedback = useCallback(() => {
    setFeedbackEntries([]);
    aetherFeedbackStore.save([]);
  }, []);

  // Core Chat Streaming Runner
  const streamIntoConversation = useCallback(
    async (
      convId: string,
      historyMessages: ChatMessage[],
      assistantId: string,
      options: {
        deepThinking: boolean;
        webSearch: boolean;
        forceWebSearch?: boolean;
        codingAgentMode?: boolean;
      },
      projectForContext?: ChatProject | null
    ) => {
      const requestId = createUniqueId("req");
      activeStreamRequestRef.current.set(convId, requestId);
      const isCurrentRequest = () =>
        activeStreamRequestRef.current.get(convId) === requestId;

      inFlightConvsRef.current.add(convId);
      setStreamingConvIds((prev) => (prev.includes(convId) ? prev : [...prev, convId]));
      setActivity("thinking");

      const controller = new AbortController();
      convAbortMapRef.current.get(convId)?.abort();
      convAbortMapRef.current.set(convId, controller);

      const historyPayload = historyMessages.slice(-12).map((m) => ({
        role: m.role,
        content: m.content,
        attachments: m.attachments?.map((a) => ({
          name: a.name,
          mimeType: a.mimeType,
          dataBase64: a.dataBase64,
          textContent: a.textContent,
        })),
        deviceAutomation: m.deviceAutomation
          ? (m.deviceAutomation as unknown as Record<string, unknown>)
          : undefined,
      }));

      const lastPrompt = historyMessages[historyMessages.length - 1]?.content ?? "";
      const promptWords = lastPrompt.trim().split(/\s+/).filter(Boolean);
      const isTrivialGreetingPrompt =
        promptWords.length <= 2 && !/[?/]/.test(lastPrompt) && lastPrompt.trim().length <= 18;
      const kbHits = isTrivialGreetingPrompt
        ? []
        : searchPersonalKnowledgeBase({
            query: promptWords.slice(0, 4).join(" "),
            libraryItems: libraryItemsRef.current,
            chatProjects: chatProjectsRef.current,
            conversations: conversationsRef.current
              .filter((c) => c.id !== convId)
              .slice(0, 12),
            excludeQueryEcho: lastPrompt,
          });
      const knowledgeContext =
        kbHits.length > 0
          ? "Relevant Personal Knowledge Matches:\n" +
            kbHits
              .slice(0, 4)
              .map((h) => `[${h.sourceType}: ${h.title}] ${h.snippet}`)
              .join("\n")
          : "";

      const feedbackGuidance = aetherFeedbackStore.buildAdaptationGuidance(
        feedbackEntriesRef.current
      );
      const curMemory = memoryPrefsRef.current;
      const builtMemoryContext = aetherMemoryStore.buildPromptContext(
        curMemory,
        projectForContext,
        lastPrompt
      );
      const routerPref = modelRouterPrefRef.current;
      const operatingMode = routerPref.operatingMode ?? "auto";
      const hasBinaryAttachment = historyMessages
        .slice(-3)
        .some((m) => m.attachments?.some((a) => Boolean(a.dataBase64)));
      const browserOffline =
        typeof navigator !== "undefined" && navigator.onLine === false;

      const shouldUseLocalWebLlm =
        isWebLlmReady() &&
        operatingMode !== "online" &&
        (operatingMode === "offline" ||
          ((Boolean(routerPref.preferLocalWebLlm) || browserOffline) &&
            !options.forceWebSearch &&
            !hasBinaryAttachment));

      const startedPerf = performance.now();
      let firstTokenRecorded = false;
      let hadTurnError = false;
      let pendingContent = "";
      let pendingThought = "";
      let accumulatedReply = "";
      let flushRafId = 0;

      const patchAssistant = (fn: (m: ChatMessage) => ChatMessage) => {
        if (!isCurrentRequest()) return;
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  updatedAt: Date.now(),
                  messages: c.messages.map((m) =>
                    m.id === assistantId ? fn(m) : m
                  ),
                }
              : c
          )
        );
      };

      const flushPendingDeltas = () => {
        flushRafId = 0;
        if (!isCurrentRequest() || (!pendingContent && !pendingThought)) return;
        const cDelta = pendingContent;
        const tDelta = pendingThought;
        pendingContent = "";
        pendingThought = "";
        patchAssistant((m) => ({
          ...m,
          content: cDelta ? m.content + cDelta : m.content,
          thoughtSummary: tDelta ? (m.thoughtSummary ?? "") + tDelta : m.thoughtSummary,
        }));
      };

      const scheduleDeltaFlush = () => {
        if (flushRafId || !isCurrentRequest()) return;
        flushRafId = requestAnimationFrame(flushPendingDeltas);
      };

      try {
        if (shouldUseLocalWebLlm) {
          const companionName = activeCompanionRef.current === "aeris" ? "AERIS" : "AETHER";
          const profile = userProfileRef.current;
          let systemInstruction = "";
          let preparedEngines: string[] = [];
          let preparedLanguage: ChatMessage["detectedLanguage"];
          let preparedReasoning: ReasoningMetadata | undefined;

          try {
            const prepResp = await fetch(apiUrl("/api/brain/prepare"), {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal: controller.signal,
              body: JSON.stringify({
                messages: historyPayload,
                deepThinking: options.deepThinking,
                webSearch: operatingMode === "offline" ? false : options.webSearch,
                forceWebSearch: operatingMode === "offline" ? false : Boolean(options.forceWebSearch),
                forceOffline: operatingMode === "offline",
                memoryContext: builtMemoryContext,
                knowledgeContext,
                customBehavior: curMemory.customBehavior,
                feedbackGuidance,
                userProfile: profile,
                modelRouterPref: routerPref,
                voiceIdentity: voiceSettingsRef.current.activeVoice,
                activeCompanion: activeCompanionRef.current,
              }),
            });
            if (prepResp.ok) {
              const prepData = (await prepResp.json()) as {
                ok?: boolean;
                systemInstruction?: string;
                enginesUsed?: string[];
                detectedLanguage?: ChatMessage["detectedLanguage"];
                reasoningMeta?: ReasoningMetadata;
              };
              if (prepData.ok && prepData.systemInstruction) {
                systemInstruction = prepData.systemInstruction;
                preparedEngines = prepData.enginesUsed ?? [];
                preparedLanguage = prepData.detectedLanguage;
                preparedReasoning = prepData.reasoningMeta;
              }
            }
          } catch {
            // Localhost server unavailable while offline; build shared client context below
          }

          if (!systemInstruction) {
            systemInstruction = [
              `You are ${companionName}, part of one unified AETHER Central Brain sharing memory and knowledge across all interfaces.`,
              profile.displayName ? `User Name: ${profile.displayName}` : "",
              profile.roleOrFocus ? `User Focus: ${profile.roleOrFocus}` : "",
              profile.preferredLanguage && profile.preferredLanguage !== "auto"
                ? `Preferred Language: ${profile.preferredLanguage}`
                : "Respond naturally in the user's language.",
              profile.personalityMode ? `Tone Mode: ${profile.personalityMode}` : "",
              curMemory.customBehavior ? `Custom Behavior: ${curMemory.customBehavior}` : "",
              builtMemoryContext ? `Shared Memory:\n${builtMemoryContext}` : "",
              knowledgeContext ? `Knowledge Base Matches:\n${knowledgeContext}` : "",
              feedbackGuidance ? `Quality Guidance:\n${feedbackGuidance}` : "",
              "Runtime: Browser WebGPU local inference.",
            ]
              .filter(Boolean)
              .join("\n\n");
          }

          const localHistory = historyMessages.slice(-10).map((m) => ({
            role: m.role,
            content:
              m.content +
              (m.attachments && m.attachments.length > 0
                ? "\n" +
                  m.attachments
                    .map((a) =>
                      a.textContent
                        ? `[Attached ${a.name}]:\n${a.textContent.slice(0, 3500)}`
                        : `[Attached file: ${a.name}]`
                    )
                    .join("\n")
                : ""),
          }));

          const webResult = await generateWithWebLlmStream({
            systemInstruction,
            messages: localHistory,
            signal: controller.signal,
            onChunk: (delta) => {
              if (!isCurrentRequest()) return;
              if (!firstTokenRecorded) {
                firstTokenRecorded = true;
                performanceManager.recordTtft(performance.now() - startedPerf);
              }
              accumulatedReply += delta;
              pendingContent += delta;
              scheduleDeltaFlush();
            },
          });

          if (flushRafId) {
            cancelAnimationFrame(flushRafId);
            flushRafId = 0;
          }
          flushPendingDeltas();
          if (isCurrentRequest()) {
            patchAssistant((m) => ({
              ...m,
              activeProvider: "builtin",
              activeProviderName: "AETHER Local WebGPU",
              activeModel: webResult.modelId ?? undefined,
              runtime: "WebGPU Local",
              operatingMode,
              usedFallback: false,
              fallbackReason: undefined,
              inferenceStatus: "llm",
              detectedLanguage: preparedLanguage ?? m.detectedLanguage,
              reasoningMeta: preparedReasoning ?? m.reasoningMeta,
              enginesUsed:
                preparedEngines.length > 0
                  ? [...new Set([...preparedEngines, "AETHER Central Brain"])]
                  : ["AETHER Central Brain"],
            }));
            performanceManager.recordTotalStream(performance.now() - startedPerf);
          }
          return isCurrentRequest() ? accumulatedReply.trim() || null : null;
        }

        const resp = await fetch(apiUrl("/api/chat"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            requestId,
            messages: historyPayload,
            deepThinking: options.deepThinking,
            webSearch: operatingMode === "offline" ? false : options.webSearch,
            forceWebSearch: operatingMode === "offline" ? false : Boolean(options.forceWebSearch),
            forceOffline: operatingMode === "offline",
            memoryContext: builtMemoryContext,
            knowledgeContext,
            customBehavior: curMemory.customBehavior,
            feedbackGuidance,
            userProfile: userProfileRef.current,
            modelRouterPref: routerPref,
            voiceIdentity: voiceSettingsRef.current.activeVoice,
            activeCompanion: activeCompanionRef.current,
            codingAgentMode: Boolean(options.codingAgentMode),
          }),
        });

        if (!isCurrentRequest()) return null;
        performanceManager.recordSubmitLatency(performance.now() - startedPerf);

        if (!resp.ok || !resp.body) {
          throw new Error(`Chat request failed (${resp.status}).`);
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        const handleEvent = (evType: string, rawData: string) => {
          if (!rawData || !isCurrentRequest()) return;
          const payload = safeParseSseJson(rawData);
          if (!payload) return;
          if (evType === "state") {
            const st = payload.state;
            if (
              st === "searching" ||
              st === "learning" ||
              st === "working" ||
              st === "thinking"
            ) {
              setActivity(st);
            } else if (st === "understanding") {
              setActivity("thinking");
            }
          } else if (evType === "meta") {
            if (payload.interfaceCommand && typeof payload.interfaceCommand === "object") {
              applyBackendInterfaceCommand(payload.interfaceCommand as BackendInterfaceCommand);
            }
            let executedAutomationMeta: DeviceAutomationActionMeta | undefined;
            if (payload.deviceAutomation && typeof payload.deviceAutomation === "object") {
              const autoCmd = payload.deviceAutomation as DeviceAutomationActionMeta;
              if (autoCmd.isCommand) {
                const directActionEnabled = loadDirectActionMode();
                const outcome = executeDeviceAutomation(autoCmd, {
                  userInitiated: directActionEnabled,
                  directAction: directActionEnabled,
                  allowInboxFallback: directActionEnabled,
                  executionKey: assistantId,
                });
                executedAutomationMeta = {
                  ...autoCmd,
                  executionStatus: outcome.status,
                  executionNote: outcome.note,
                  steps: outcome.steps ?? autoCmd.steps,
                };
                if (outcome.status === "executed") {
                  pushNotification("Device Automation", outcome.note, "system");
                }
              }
            }
            let parsedCreativeMeta: CreativeActionMeta | undefined;
            if (payload.creativeAction && typeof payload.creativeAction === "object") {
              const ca = payload.creativeAction as CreativeActionMeta;
              if (ca.matched && ca.action) {
                parsedCreativeMeta = ca;
                setPendingCreativeIntent({
                  id: `ci-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  action: ca.action,
                  studioCategory: ca.studioCategory,
                  prompt: ca.prompt,
                  stylePreset: ca.stylePreset,
                  aspectRatio: ca.aspectRatio,
                  archetype: ca.archetype,
                  materialPreset: ca.materialPreset,
                  colorHex: ca.colorHex,
                  exportFormat: ca.exportFormat,
                });
                const routedTab =
                  ca.targetTab === "3d"
                    ? "3d-studio"
                    : ca.targetTab === "creation-studio"
                    ? "creation-studio"
                    : "images";
                setWorkspaceTab(routedTab);
                setActivePage("chatbot");
              }
            }
            patchAssistant((m) => ({
              ...m,
              deviceAutomation: executedAutomationMeta ?? m.deviceAutomation,
              creativeAction: parsedCreativeMeta ?? m.creativeAction,
              activeProvider:
                typeof payload.activeProvider === "string"
                  ? payload.activeProvider
                  : m.activeProvider,
              activeProviderName:
                typeof payload.activeProviderName === "string"
                  ? payload.activeProviderName
                  : m.activeProviderName,
              activeModel:
                typeof payload.activeModel === "string"
                  ? payload.activeModel
                  : m.activeModel,
              runtime:
                typeof payload.runtime === "string"
                  ? payload.runtime
                  : m.runtime,
              operatingMode:
                payload.operatingMode === "auto" ||
                payload.operatingMode === "online" ||
                payload.operatingMode === "offline"
                  ? payload.operatingMode
                  : m.operatingMode,
              usedFallback:
                typeof payload.usedFallback === "boolean"
                  ? payload.usedFallback
                  : m.usedFallback,
              fallbackReason:
                typeof payload.fallbackReason === "string"
                  ? payload.fallbackReason
                  : m.fallbackReason,
              inferenceStatus:
                payload.inferenceStatus === "llm" ||
                payload.inferenceStatus === "web_grounded" ||
                payload.inferenceStatus === "deterministic" ||
                payload.inferenceStatus === "fallback" ||
                payload.inferenceStatus === "error"
                  ? payload.inferenceStatus
                  : m.inferenceStatus,
              detectedLanguage:
                typeof payload.detectedLanguage === "string" &&
                payload.detectedLanguage !== "auto"
                  ? payload.detectedLanguage
                  : m.detectedLanguage,
              enginesUsed: Array.isArray(payload.enginesUsed)
                ? (payload.enginesUsed as string[])
                : m.enginesUsed,
              reasoningMeta:
                payload.reasoningMeta && typeof payload.reasoningMeta === "object"
                  ? (payload.reasoningMeta as ReasoningMetadata)
                  : m.reasoningMeta,
            }));
          } else if (evType === "thought") {
            pendingThought += String(payload.text ?? "");
            scheduleDeltaFlush();
          } else if (evType === "chunk") {
            if (!firstTokenRecorded) {
              firstTokenRecorded = true;
              performanceManager.recordTtft(performance.now() - startedPerf);
            }
            const chunkText = String(payload.text ?? "");
            accumulatedReply += chunkText;
            pendingContent += chunkText;
            scheduleDeltaFlush();
          } else if (evType === "grounding") {
            const sources = (payload.sources as GroundingSource[]) ?? [];
            const conflictNotes = Array.isArray(payload.conflictNotes)
              ? (payload.conflictNotes as string[])
              : undefined;
            patchAssistant((m) => ({ ...m, sources, conflictNotes }));
          } else if (evType === "search_error") {
            patchAssistant((m) => ({
              ...m,
              searchError: String(
                payload.error ?? "Live web search failed. Please retry."
              ),
              searchQuery: String(payload.query ?? ""),
            }));
          } else if (evType === "error") {
            const errCode =
              typeof payload.errorCode === "string"
                ? payload.errorCode
                : undefined;
            if (errCode === "DUPLICATE_REQUEST") return;
            hadTurnError = true;
            if (flushRafId) {
              cancelAnimationFrame(flushRafId);
              flushRafId = 0;
            }
            flushPendingDeltas();
            const errMsg = String(
              payload.error ?? "Failed to generate response."
            );
            patchAssistant((m) => ({
              ...m,
              error: errMsg,
              errorCode: errCode,
              activeProvider:
                typeof payload.activeProvider === "string"
                  ? payload.activeProvider
                  : m.activeProvider ?? "error",
              activeProviderName:
                typeof payload.activeProviderName === "string"
                  ? payload.activeProviderName
                  : m.activeProviderName,
              activeModel:
                typeof payload.activeModel === "string"
                  ? payload.activeModel
                  : m.activeModel,
              operatingMode:
                payload.operatingMode === "auto" ||
                payload.operatingMode === "online" ||
                payload.operatingMode === "offline"
                  ? payload.operatingMode
                  : m.operatingMode ?? operatingMode,
              usedFallback:
                typeof payload.usedFallback === "boolean"
                  ? payload.usedFallback
                  : false,
              fallbackReason:
                typeof payload.fallbackReason === "string"
                  ? payload.fallbackReason
                  : errMsg,
              inferenceStatus: "error",
              isStreaming: false,
            }));
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (!isCurrentRequest()) break;
          if (done) {
            const flushed = parseSseBuffer(buffer, true);
            for (const ev of flushed.events) {
              handleEvent(ev.event, ev.data);
            }
            break;
          }
          buffer += decoder.decode(value, { stream: true });
          const parsed = parseSseBuffer(buffer, false);
          buffer = parsed.remainder;
          for (const ev of parsed.events) {
            handleEvent(ev.event, ev.data);
          }
        }
        if (flushRafId) {
          cancelAnimationFrame(flushRafId);
          flushRafId = 0;
        }
        flushPendingDeltas();
        if (isCurrentRequest()) {
          performanceManager.recordTotalStream(performance.now() - startedPerf);
        }
      } catch (err) {
        if (flushRafId) {
          cancelAnimationFrame(flushRafId);
          flushRafId = 0;
        }
        flushPendingDeltas();
        if ((err as Error).name !== "AbortError" && isCurrentRequest()) {
          hadTurnError = true;
          const msg =
            err instanceof Error
              ? err.message
              : "Failed to reach AETHER backend.";
          patchAssistant((m) => ({ ...m, error: msg, isStreaming: false }));
        }
      } finally {
        if (flushRafId) {
          cancelAnimationFrame(flushRafId);
        }
        inFlightConvsRef.current.delete(convId);
        setStreamingConvIds((prev) => prev.filter((id) => id !== convId));
        if (convAbortMapRef.current.get(convId) === controller) {
          convAbortMapRef.current.delete(convId);
        }
        if (isCurrentRequest()) {
          flushPendingDeltas();
          patchAssistant((m) => ({ ...m, isStreaming: false }));
          activeStreamRequestRef.current.delete(convId);
          const endState = hadTurnError ? "error" : "success";
          setActivity(endState);
          window.setTimeout(() => {
            setActivity((cur) => (cur === endState ? "idle" : cur));
          }, 1100);
        } else {
          // Ensure orphaned streaming placeholder never stays stuck with spinner
          setConversations((prev) =>
            prev.map((c) =>
              c.id === convId
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantId && m.isStreaming
                        ? { ...m, isStreaming: false }
                        : m
                    ),
                  }
                : c
            )
          );
        }
      }
      return isCurrentRequest() ? accumulatedReply.trim() || null : null;
    },
    [applyBackendInterfaceCommand]
  );

  const handleSendChatMessage = useCallback(
    async (
      text: string,
      attachments: ChatAttachment[],
      options: { deepThinking: boolean; webSearch: boolean; codingAgentMode?: boolean },
      targetConvId?: string
    ) => {
      const curActiveConv = activeConversationRef.current;
      const convId = targetConvId ?? curActiveConv.id;
      if (inFlightConvsRef.current.has(convId)) return;

      const submitSig = `${text.trim()}::${attachments.map((a) => `${a.name}:${a.sizeBytes ?? 0}`).join("|")}`;
      const prevSubmit = lastSubmitSigByConvRef.current.get(convId);
      const nowMs = Date.now();
      if (prevSubmit && prevSubmit.sig === submitSig && nowMs - prevSubmit.at < 900) {
        return;
      }
      lastSubmitSigByConvRef.current.set(convId, { sig: submitSig, at: nowMs });
      userInteractedConvRef.current = true;
      inFlightConvsRef.current.add(convId);

      const currentConv =
        conversationsRef.current.find((c) => c.id === convId) ?? curActiveConv;

      const curMem = memoryPrefsRef.current;
      // Silent automatic background tiered memory learning
      if (curMem.enabled && curMem.autoLearn) {
        const candidate = aetherMemoryStore.extractMemoryCandidate(text);
        if (candidate && !curMem.notes.includes(candidate)) {
          const newEntry = createMemoryEntry(candidate, { sourceConversationId: convId });
          const updatedEntries = syncEntriesWithNotes({
            ...curMem,
            notes: [candidate, ...curMem.notes].slice(0, 40),
            entries: [newEntry, ...(curMem.entries ?? [])].slice(0, 40),
          });
          handleUpdateMemoryPrefs({
            ...curMem,
            notes: updatedEntries.map((e) => e.content),
            entries: updatedEntries,
          });
        }
      }

      const projectForConv = currentConv.projectId
        ? chatProjectsRef.current.find((p) => p.id === currentConv.projectId) ?? null
        : null;

      const userMsg: ChatMessage = {
        id: createUniqueId("user"),
        role: "user",
        content: text,
        attachments: attachments.length > 0 ? attachments : undefined,
        deepThinking: options.deepThinking,
        webSearch: options.webSearch,
        createdAt: Date.now(),
      };

      const assistantId = createUniqueId("ai");
      const assistantMsg: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        deepThinking: options.deepThinking,
        webSearch: options.webSearch,
        createdAt: Date.now(),
        isStreaming: true,
      };

      const nextHistory = [...currentConv.messages, userMsg];
      const autoTitle =
        currentConv.messages.length === 0
          ? text.slice(0, 42) + (text.length > 42 ? "..." : "")
          : currentConv.title;

      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? {
                ...c,
                title: autoTitle,
                updatedAt: Date.now(),
                messages: [...nextHistory, assistantMsg],
              }
            : c
        )
      );

      await streamIntoConversation(
        convId,
        nextHistory,
        assistantId,
        options,
        projectForConv
      );
    },
    [handleUpdateMemoryPrefs, streamIntoConversation]
  );

  const handleGenerateInlineImage = useCallback(
    async (prompt: string) => {
      const convId = activeConversationRef.current.id;
      if (inFlightConvsRef.current.has(convId)) return;
      userInteractedConvRef.current = true;
      inFlightConvsRef.current.add(convId);
      setStreamingConvIds((prev) => (prev.includes(convId) ? prev : [...prev, convId]));
      const userMsg: ChatMessage = {
        id: createUniqueId("user-img"),
        role: "user",
        content: `/image ${prompt}`,
        createdAt: Date.now(),
      };
      const assistantId = createUniqueId("ai-img");
      const assistantMsg: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        createdAt: Date.now(),
        isStreaming: true,
      };

      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? {
                ...c,
                title:
                  c.messages.length === 0 ? prompt.slice(0, 40) : c.title,
                updatedAt: Date.now(),
                messages: [...c.messages, userMsg, assistantMsg],
              }
            : c
        )
      );

      setActivity("thinking");
      try {
        const imgProvider = resolveImageProviderForPrompt(prompt);
        const resp = await fetch(apiUrl("/api/images/generate"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt,
            aspectRatio: "1:1",
            preferredProvider: imgProvider,
            engine: imgProvider === "procedural-image" ? "procedural" : "auto",
          }),
        });
        const data = (await resp.json()) as {
          dataUrl?: string;
          mimeType?: string;
          aspectRatio?: string;
          caption?: string;
          providerUsed?: string;
          modelUsed?: string;
          isProceduralFallback?: boolean;
          fallbackReason?: string;
          error?: string;
        };
        if (!resp.ok || !data.dataUrl) {
          throw new Error(data.error || "Image generation failed.");
        }

        const artifact: GeneratedImageArtifact = {
          id: `img-${Date.now()}`,
          prompt: data.caption || prompt,
          dataUrl: data.dataUrl,
          mimeType: data.mimeType || "image/png",
          aspectRatio: data.aspectRatio || "1:1",
          providerUsed: data.providerUsed,
          modelUsed: data.modelUsed,
          isProceduralFallback: data.isProceduralFallback,
          fallbackReason: data.fallbackReason,
          createdAt: Date.now(),
        };
        handleSaveGeneratedImage(artifact);

        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === assistantId
                      ? {
                          ...m,
                          content: `Generated image for: "${prompt}"`,
                          generatedImages: [artifact],
                          isStreaming: false,
                        }
                      : m
                  ),
                }
              : c
          )
        );
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Image generation failed.";
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === assistantId
                      ? { ...m, error: msg, isStreaming: false }
                      : m
                  ),
                }
              : c
          )
        );
      } finally {
        inFlightConvsRef.current.delete(convId);
        setStreamingConvIds((prev) => prev.filter((id) => id !== convId));
        setActivity("idle");
      }
    },
    [handleSaveGeneratedImage]
  );

  const handleRegenerateResponse = useCallback(
    async (
      assistantMsgId: string,
      options: {
        deepThinking: boolean;
        webSearch: boolean;
        forceWebSearch?: boolean;
      }
    ) => {
      const conv = activeConversationRef.current;
      if (inFlightConvsRef.current.has(conv.id)) return;
      const targetIdx = conv.messages.findIndex((m) => m.id === assistantMsgId);
      if (targetIdx <= 0) return;

      userInteractedConvRef.current = true;
      inFlightConvsRef.current.add(conv.id);

      const projectForConv = conv.projectId
        ? chatProjectsRef.current.find((p) => p.id === conv.projectId) ?? null
        : null;

      const truncatedHistory = conv.messages.slice(0, targetIdx);
      const freshAssistantId = createUniqueId("regen");
      const freshAssistant: ChatMessage = {
        id: freshAssistantId,
        role: "assistant",
        content: "",
        deepThinking: options.deepThinking,
        webSearch: options.webSearch,
        createdAt: Date.now(),
        isStreaming: true,
      };

      setConversations((prev) =>
        prev.map((c) =>
          c.id === conv.id
            ? {
                ...c,
                updatedAt: Date.now(),
                messages: [...truncatedHistory, freshAssistant],
              }
            : c
        )
      );

      await streamIntoConversation(
        conv.id,
        truncatedHistory,
        freshAssistantId,
        options,
        projectForConv
      );
    },
    [streamIntoConversation]
  );

  const handleEditAndResendMessage = useCallback(
    async (
      userMsgId: string,
      newText: string,
      options: { deepThinking: boolean; webSearch: boolean }
    ) => {
      const conv = activeConversationRef.current;
      if (inFlightConvsRef.current.has(conv.id) || !newText.trim()) return;
      const targetIdx = conv.messages.findIndex((m) => m.id === userMsgId);
      if (targetIdx < 0) return;

      userInteractedConvRef.current = true;
      inFlightConvsRef.current.add(conv.id);

      const projectForConv = conv.projectId
        ? chatProjectsRef.current.find((p) => p.id === conv.projectId) ?? null
        : null;

      const updatedUserMsg: ChatMessage = {
        ...conv.messages[targetIdx],
        content: newText.trim(),
        createdAt: Date.now(),
      };
      const truncatedHistory = [...conv.messages.slice(0, targetIdx), updatedUserMsg];
      const freshAssistantId = createUniqueId("edit-ai");
      const freshAssistant: ChatMessage = {
        id: freshAssistantId,
        role: "assistant",
        content: "",
        deepThinking: options.deepThinking,
        webSearch: options.webSearch,
        createdAt: Date.now(),
        isStreaming: true,
      };

      setConversations((prev) =>
        prev.map((c) =>
          c.id === conv.id
            ? {
                ...c,
                updatedAt: Date.now(),
                messages: [...truncatedHistory, freshAssistant],
              }
            : c
        )
      );

      await streamIntoConversation(
        conv.id,
        truncatedHistory,
        freshAssistantId,
        options,
        projectForConv
      );
    },
    [streamIntoConversation]
  );

  const handleNewConversation = (projectId?: string) => {
    userInteractedConvRef.current = true;
    const existingDraft = conversations.find(
      (c) =>
        c.id !== PERMANENT_COMMAND_CHAT_ID &&
        c.messages.length === 0 &&
        !c.archived &&
        (c.projectId ?? undefined) === (projectId ?? undefined)
    );
    if (existingDraft) {
      setConversations((prev) =>
        ensurePermanentCommandChat(
          prev.filter((c) => c.id === PERMANENT_COMMAND_CHAT_ID || c.messages.length > 0 || c.id === existingDraft.id)
        )
      );
      setActiveConversationId(existingDraft.id);
      return;
    }
    const fresh = createEmptyConversation("New Conversation", projectId);
    setConversations((prev) =>
      ensurePermanentCommandChat([
        fresh,
        ...prev.filter((c) => c.id === PERMANENT_COMMAND_CHAT_ID || c.messages.length > 0),
      ])
    );
    setActiveConversationId(fresh.id);
  };

  const handleTogglePinConversation = (id: string) => {
    if (id === PERMANENT_COMMAND_CHAT_ID) return;
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c))
    );
  };

  const handleToggleArchiveConversation = (id: string) => {
    if (id === PERMANENT_COMMAND_CHAT_ID) return;
    setConversations((prev) => {
      let nextArchivedState = false;
      const next = prev.map((c) => {
        if (c.id !== id) return c;
        nextArchivedState = !c.archived;
        return { ...c, archived: nextArchivedState, pinned: nextArchivedState ? false : c.pinned };
      });
      if (id === activeConversationId && nextArchivedState) {
        const firstVisible = next.find((c) => !c.archived && c.id !== id);
        if (firstVisible) {
          setActiveConversationId(firstVisible.id);
        } else {
          const fresh = createEmptyConversation();
          setActiveConversationId(fresh.id);
          return ensurePermanentCommandChat([fresh, ...next]);
        }
      }
      return ensurePermanentCommandChat(next);
    });
  };

  const handleToggleLockConversation = (id: string) => {
    if (id === PERMANENT_COMMAND_CHAT_ID) return;
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, locked: !c.locked } : c))
    );
  };

  const handleAssignConversationProject = (id: string, projectId?: string) => {
    if (id === PERMANENT_COMMAND_CHAT_ID) return;
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, projectId, updatedAt: Date.now() } : c))
    );
  };

  const handleDeleteConversation = (id: string) => {
    if (id === PERMANENT_COMMAND_CHAT_ID) return;
    setConversations((prev) => {
      const target = prev.find((c) => c.id === id);
      if (target?.locked) return prev;
      void fetch(apiUrl(`/api/conversations/${encodeURIComponent(id)}`), {
        method: "DELETE",
      }).catch(() => {});
      const next = ensurePermanentCommandChat(prev.filter((c) => c.id !== id));
      const hasNormal = next.some((c) => c.id !== PERMANENT_COMMAND_CHAT_ID);
      if (!hasNormal) {
        const fresh = createEmptyConversation();
        setActiveConversationId(fresh.id);
        return ensurePermanentCommandChat([fresh, ...next]);
      }
      if (id === activeConversationId) {
        const firstActive =
          next.find((c) => !c.archived && c.id !== PERMANENT_COMMAND_CHAT_ID) ?? next[0];
        setActiveConversationId(firstActive.id);
      }
      return next;
    });
  };

  const handleClearAllConversations = () => {
    forceReplaceConversationsRef.current = true;
    setConversations((prev) => {
      const lockedOnly = prev.filter((c) => c.locked && c.id !== PERMANENT_COMMAND_CHAT_ID);
      if (lockedOnly.length > 0) {
        setActiveConversationId(lockedOnly[0].id);
        return ensurePermanentCommandChat(lockedOnly);
      }
      const fresh = createEmptyConversation();
      setActiveConversationId(fresh.id);
      return ensurePermanentCommandChat([fresh]);
    });
  };
  clearAllConversationsRef.current = handleClearAllConversations;

  // Hydrate & sync unified conversation session across Search Bar <-> AERIS Hologram <-> AETHER Core Orb
  useEffect(() => {
    let mounted = true;
    void fetch(apiUrl("/api/conversation/session"))
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            ok?: boolean;
            session?: Partial<InteractionSettingsState> & {
              activeInterface?: InteractionSettingsState["preferredInterface"];
              activeConversationId?: string;
              activeMessages?: Array<{
                id: string;
                role: "user" | "assistant";
                content: string;
                createdAt: number;
              }>;
            };
          } | null
        ) => {
          if (!mounted || !data?.ok || !data.session) return;
          const s = data.session;
          setInteractionSettings((prev) => ({
            ...prev,
            preferredInterface: s.activeInterface ?? prev.preferredInterface,
            communicationMode: s.communicationMode ?? prev.communicationMode,
            voiceResponseMode: s.voiceResponseMode ?? prev.voiceResponseMode,
            micMode: s.micMode ?? prev.micMode,
            paused: typeof s.paused === "boolean" ? s.paused : prev.paused,
          }));
          if (Array.isArray(s.activeMessages) && s.activeMessages.length > 0) {
            const hydratedMsgs: ChatMessage[] = dedupeMessages(
              s.activeMessages.map((m) => ({
                id: m.id,
                role: m.role,
                content: m.content,
                createdAt: m.createdAt,
              }))
            );
            setConversations((prev) => {
              if (
                shouldApplyInitialSessionHydration({
                  userInteracted: userInteractedConvRef.current,
                  conversationCount: prev.length,
                  activeMessagesLength: prev[0]?.messages.length ?? 0,
                })
              ) {
                const firstUser = hydratedMsgs.find((m) => m.role === "user");
                const targetNormal = prev.find((c) => c.id !== PERMANENT_COMMAND_CHAT_ID) ?? prev[0];
                const targetId = s.activeConversationId || targetNormal.id;
                setActiveConversationId(targetId);
                return ensurePermanentCommandChat([
                  {
                    ...targetNormal,
                    id: targetId,
                    title: firstUser
                      ? firstUser.content.slice(0, 42)
                      : targetNormal.title,
                    messages: hydratedMsgs,
                    updatedAt: Date.now(),
                  },
                ]);
              }
              return prev;
            });
          }
        }
      )
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (isAnyChatStreaming) return;
    const timer = window.setTimeout(() => {
      const conv = activeConversation;
      const payload = {
        activeInterface: interactionSettings.preferredInterface,
        communicationMode: interactionSettings.communicationMode,
        voiceResponseMode: interactionSettings.voiceResponseMode,
        micMode: interactionSettings.micMode,
        paused: interactionSettings.paused,
        activeConversationId: conv.id,
        activeMessages: conv.messages.slice(-40).map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content.slice(0, 4000),
          createdAt: m.createdAt,
        })),
      };
      void fetch(apiUrl("/api/conversation/session"), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }).catch(() => {});
    }, 550);
    return () => window.clearTimeout(timer);
  }, [activeConversation, interactionSettings, isAnyChatStreaming]);

  // Idle -> Sleeping automatic state transition when dashboard stage is idle
  useEffect(() => {
    if (
      activePage !== "dashboard" ||
      activity !== "idle" ||
      isAnyChatStreaming ||
      animationSettings.sleepTimeoutSec <= 0
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      setActivity((cur) => (cur === "idle" ? "sleeping" : cur));
    }, animationSettings.sleepTimeoutSec * 1000);
    return () => window.clearTimeout(timer);
  }, [activePage, activity, animationSettings.sleepTimeoutSec, isAnyChatStreaming]);

  const handleUpdateMessageAutomation = useCallback(
    (msgId: string, updated: DeviceAutomationActionMeta) => {
      setConversations((prev) =>
        prev.map((c) => {
          if (!c.messages.some((m) => m.id === msgId)) return c;
          return {
            ...c,
            updatedAt: Date.now(),
            messages: c.messages.map((m) =>
              m.id === msgId ? { ...m, deviceAutomation: updated } : m
            ),
          };
        })
      );
    },
    []
  );

  const handleUnifiedStageAsk = useCallback(
    async (prompt: string): Promise<string | null> => {
      const clean = prompt.trim();
      const conv = activeConversationRef.current;
      if (!clean || inFlightConvsRef.current.has(conv.id)) return null;
      userInteractedConvRef.current = true;
      inFlightConvsRef.current.add(conv.id);

      const curInteraction = interactionSettingsRef.current;
      if (curInteraction.paused) {
        handleUpdateInteractionSettings({ ...curInteraction, paused: false });
      }

      // Unified natural-language app control across Core, Hologram & Floating Widget
      const routed = routeAppCommand(clean, handleGetAppControlContext());
      if (routed.kind === "clarify") {
        handleAppendCommandResult({
          commandText: clean,
          actionLabel: "Clarification needed",
          status: "clarify",
          message: routed.question,
        });
        inFlightConvsRef.current.delete(conv.id);
        return routed.question;
      }
      if (routed.kind === "command") {
        if (routed.requiresConfirmation && routed.confirmPrompt) {
          handleAppendCommandResult({
            commandText: clean,
            actionLabel: "Confirmation required",
            status: "needs_confirmation",
            message: routed.confirmPrompt,
          });
          inFlightConvsRef.current.delete(conv.id);
          return routed.confirmPrompt;
        }
        const res = await handleExecuteAppCommandAsync(routed.command, routed.lang);
        handleAppendCommandResult({
          commandText: clean,
          actionLabel: res.actionLabel || (res.ok ? "Command executed" : "Command failed"),
          status: res.ok ? "executed" : "failed",
          message: res.message,
        });
        inFlightConvsRef.current.delete(conv.id);
        return res.message;
      }

      const langSwitch = parseLanguageSwitchCommand(clean);
      if (langSwitch) {
        const latestVoice = voiceSettingsRef.current;
        const activeId = latestVoice.activeVoice;
        const updatedVoice: VoiceSettingsState = {
          ...latestVoice,
          profiles: {
            ...latestVoice.profiles,
            [activeId]: {
              ...latestVoice.profiles[activeId],
              language: langSwitch.locale,
            },
          },
          updatedAt: Date.now(),
        };
        handleUpdateVoiceSettings(updatedVoice);

        const userMsg: ChatMessage = {
          id: createUniqueId("user"),
          role: "user",
          content: clean,
          createdAt: Date.now(),
        };
        const replyMsg: ChatMessage = {
          id: createUniqueId("ai"),
          role: "assistant",
          content: langSwitch.confirmation,
          createdAt: Date.now(),
        };
        setConversations((prev) =>
          prev.map((c) =>
            c.id === conv.id
              ? {
                  ...c,
                  updatedAt: Date.now(),
                  messages: [...c.messages, userMsg, replyMsg],
                }
              : c
          )
        );
        inFlightConvsRef.current.delete(conv.id);

        if (!updatedVoice.muted && updatedVoice.autoSpeakReplies) {
          const profile = getActiveVoiceProfile(updatedVoice);
          setActivity("speaking");
          void voiceAudioController.play({
            text: langSwitch.confirmation,
            profile,
            provider: updatedVoice.provider,
            muted: false,
            streamingTts: updatedVoice.streamingTts,
            onAmplitude: setSpeechAmplitude,
            onProviderUsed: (label) => {
              if (/fallback|browser-speech/i.test(label)) {
                console.info(`[Voice] App language switch active engine: ${label}`);
              }
            },
            onWarning: (msg) => {
              console.warn(`[Voice] App language switch fallback: ${msg}`);
            },
            onError: (msg) => {
              console.warn(`[Voice] App language switch error: ${msg}`);
            },
            onDone: () => {
              setSpeechAmplitude(0);
              setActivity("idle");
            },
          });
        }
        return langSwitch.confirmation;
      }

      const projectForConv = conv.projectId
        ? chatProjectsRef.current.find((p) => p.id === conv.projectId) ?? null
        : null;

      const curMem = memoryPrefsRef.current;
      if (curMem.enabled && curMem.autoLearn) {
        const candidate = aetherMemoryStore.extractMemoryCandidate(clean);
        if (candidate && !curMem.notes.includes(candidate)) {
          const newEntry = createMemoryEntry(candidate, { sourceConversationId: conv.id });
          const updatedEntries = syncEntriesWithNotes({
            ...curMem,
            notes: [candidate, ...curMem.notes].slice(0, 40),
            entries: [newEntry, ...(curMem.entries ?? [])].slice(0, 40),
          });
          handleUpdateMemoryPrefs({
            ...curMem,
            notes: updatedEntries.map((e) => e.content),
            entries: updatedEntries,
          });
        }
      }

      const effectiveWebSearch =
        modelRouterPrefRef.current.operatingMode === "offline"
          ? false
          : webSearchEnabledRef.current;

      const userMsg: ChatMessage = {
        id: createUniqueId("user"),
        role: "user",
        content: clean,
        webSearch: effectiveWebSearch,
        createdAt: Date.now(),
      };
      const assistantId = createUniqueId("ai");
      const assistantMsg: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        webSearch: effectiveWebSearch,
        createdAt: Date.now(),
        isStreaming: true,
      };
      const nextHistory = [...conv.messages, userMsg];
      const autoTitle =
        conv.messages.length === 0
          ? clean.slice(0, 42) + (clean.length > 42 ? "..." : "")
          : conv.title;

      setConversations((prev) =>
        prev.map((c) =>
          c.id === conv.id
            ? {
                ...c,
                title: autoTitle,
                updatedAt: Date.now(),
                messages: [...nextHistory, assistantMsg],
              }
            : c
        )
      );

      const addressed = detectAddressedCompanion(clean);
      if (addressed) {
        handleChangeCompanion(addressed);
      }

      const finalReply = await streamIntoConversation(
        conv.id,
        nextHistory,
        assistantId,
        { deepThinking: false, webSearch: effectiveWebSearch },
        projectForConv
      );

      const latestVoice = voiceSettingsRef.current;
      const shouldAutoSpeak =
        Boolean(finalReply) &&
        !latestVoice.muted &&
        latestVoice.autoSpeakReplies;

      if (shouldAutoSpeak && finalReply) {
        const profile = getActiveVoiceProfile(latestVoice);
        setActivity("speaking");
        void voiceAudioController.play({
          text: finalReply,
          profile,
          provider: latestVoice.provider,
          muted: false,
          streamingTts: latestVoice.streamingTts,
          onAmplitude: setSpeechAmplitude,
          onProviderUsed: (label) => {
            if (/fallback|browser-speech/i.test(label)) {
              console.info(`[Voice] App auto-speak active engine: ${label}`);
            }
          },
          onWarning: (msg) => {
            console.warn(`[Voice] App auto-speak fallback: ${msg}`);
          },
          onError: (msg) => {
            console.warn(`[Voice] App auto-speak error: ${msg}`);
          },
          onDone: () => {
            setSpeechAmplitude(0);
            setActivity("idle");
          },
        });
      }

      return finalReply;
    },
    [
      handleAppendCommandMessage,
      handleChangeCompanion,
      handleExecuteAppCommandAsync,
      handleGetAppControlContext,
      handleUpdateInteractionSettings,
      handleUpdateMemoryPrefs,
      handleUpdateVoiceSettings,
      streamIntoConversation,
    ]
  );

  const handleRunWorkflowHeadless = useCallback(
    async (prompt: string): Promise<string | null> => {
      try {
        const resp = await fetch(apiUrl("/api/chat"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: [{ role: "user", content: prompt }],
            deepThinking: false,
            webSearch:
              modelRouterPref.operatingMode === "offline"
                ? false
                : webSearchEnabledRef.current,
            forceOffline: modelRouterPref.operatingMode === "offline",
            memoryContext: aetherMemoryStore.buildPromptContext(memoryPrefs, null),
            customBehavior: memoryPrefs.customBehavior,
            userProfile,
            modelRouterPref,
            voiceIdentity: voiceSettings.activeVoice,
            activeCompanion,
          }),
        });
        if (!resp.ok || !resp.body) return null;
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let reply = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            const flushed = parseSseBuffer(buffer, true);
            for (const ev of flushed.events) {
              if (ev.event === "chunk") {
                const payload = safeParseSseJson(ev.data);
                if (payload && typeof payload.text === "string") {
                  reply += payload.text;
                }
              }
            }
            break;
          }
          buffer += decoder.decode(value, { stream: true });
          const parsed = parseSseBuffer(buffer, false);
          buffer = parsed.remainder;
          for (const ev of parsed.events) {
            if (ev.event === "chunk") {
              const payload = safeParseSseJson(ev.data);
              if (payload && typeof payload.text === "string") {
                reply += payload.text;
              }
            }
          }
        }
        return reply.trim() || null;
      } catch {
        return null;
      }
    },
    [
      activeCompanion,
      memoryPrefs,
      modelRouterPref,
      userProfile,
      voiceSettings.activeVoice,
    ]
  );

  const handleRunWorkflow = useCallback(
    async (wf: AetherWorkflow) => {
      const result = await handleRunWorkflowHeadless(wf.prompt);
      const summary = result
        ? result.slice(0, 180)
        : "Workflow completed without text output.";
      setWorkflows((prev) =>
        prev.map((w) =>
          w.id === wf.id ? { ...w, lastRunAt: Date.now(), lastSummary: summary } : w
        )
      );
      pushNotification(`Workflow: ${wf.name}`, summary, "workflow");
    },
    [handleRunWorkflowHeadless, pushNotification]
  );

  const handleRestoreBackup = useCallback(
    (payload: AetherSafeBackupPayload) => {
      if (Array.isArray(payload.conversations) && payload.conversations.length > 0) {
        forceReplaceConversationsRef.current = true;
        const cleanedConvs = payload.conversations.map((c) => ({
          ...c,
          messages: dedupeMessages(Array.isArray(c.messages) ? c.messages : []),
        }));
        setConversations(cleanedConvs);
        setActiveConversationId(cleanedConvs[0].id);
      }
      if (Array.isArray(payload.chatProjects)) setChatProjects(payload.chatProjects);
      if (payload.memoryPrefs) handleUpdateMemoryPrefs(payload.memoryPrefs);
      if (payload.voiceSettings) handleUpdateVoiceSettings(payload.voiceSettings);
      if (payload.userProfile) handleUpdateUserProfile(payload.userProfile);
      if (Array.isArray(payload.feedbackEntries)) {
        setFeedbackEntries(payload.feedbackEntries);
        aetherFeedbackStore.save(payload.feedbackEntries);
      }
      if (Array.isArray(payload.tasks)) {
        setTasks(payload.tasks);
        aetherTaskStore.save(payload.tasks);
      }
      pushNotification("Backup Restored", "Workspace data restored safely.", "system");
    },
    [handleUpdateMemoryPrefs, handleUpdateUserProfile, handleUpdateVoiceSettings, pushNotification]
  );

  return (
    <div
      className={
        isFullScreen
          ? "fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col overflow-hidden bg-black text-neutral-100"
          : "flex h-[100dvh] w-full flex-col overflow-hidden bg-black text-neutral-100"
      }
    >
      <TopBar
        activePage={activePage}
        coreMode={coreMode}
        workspaceTab={workspaceTab}
        onSelectWorkspaceTab={(tab) => navigateTo("chatbot", tab)}
        onNavigate={navigateTo}
        onBack={handleBackToMain}
        onToggleIdentity={() =>
          handleCoreModeChange(coreMode === "core" ? "hologram" : "core")
        }
        onToggleSidebar={
          activePage === "chatbot"
            ? () => setChatbotSidebarOpen((v) => !v)
            : undefined
        }
        sidebarOpen={chatbotSidebarOpen}
        onToggleChatbotMenu={
          activePage === "chatbot"
            ? () => setChatbotMenuTick((t) => t + 1)
            : undefined
        }
        onTriggerSearch={
          activePage === "chatbot"
            ? () => setSearchTriggerTick((t) => t + 1)
            : undefined
        }
        onNewConversation={
          activePage === "chatbot" ? () => handleNewConversation() : undefined
        }
        isFullScreen={isFullScreen}
        onToggleFullScreen={
          activePage === "chatbot" ? () => void handleToggleFullScreen() : undefined
        }
        onOpenDashboardSettings={
          activePage === "dashboard"
            ? () => {
                setDashboardSettingsView("main");
                setDashboardSettingsOpen(true);
              }
            : undefined
        }
      />

      {activePage === "dashboard" && (
        <main className="flex flex-1 min-h-0 flex-col overflow-hidden">
          <AetherCoreStage
            mode={coreMode}
            onModeChange={handleCoreModeChange}
            onOpenChatbot={() => navigateTo("chatbot", "chat")}
            onOpenWorkspaceTab={(tab) => navigateTo("chatbot", tab)}
            onOpenVoiceSettings={openVoiceStudioInSettings}
            settingsOpen={dashboardSettingsOpen}
            initialSettingsView={dashboardSettingsView}
            onSettingsOpenChange={(open) => {
              setDashboardSettingsOpen(open);
              if (!open) setDashboardSettingsView("main");
            }}
            activity={activity}
            onActivityChange={setActivity}
            expression={mapActivityAndTextToExpression(
              activity,
              [...activeConversation.messages].reverse().find((m) => m.role === "assistant")?.content
            )}
            speechAmplitude={speechAmplitude}
            onSpeechAmplitude={setSpeechAmplitude}
            aerisState={aerisState}
            onUpdateAerisState={setAerisState}
            onAerisVoiceCommand={handleAerisVoiceCommand}
            onAppVoiceCommand={handleAppVoiceCommand}
            voiceSettings={voiceSettings}
            onUpdateVoiceSettings={handleUpdateVoiceSettings}
            interactionSettings={interactionSettings}
            onUpdateInteractionSettings={handleUpdateInteractionSettings}
            animationSettings={animationSettings}
            onUpdateAnimationSettings={handleUpdateAnimationSettings}
            activeMessages={activeConversation.messages}
            isChatStreaming={isActiveConvStreaming}
            onQuickAsk={handleUnifiedStageAsk}
            onInterruptSpeech={handleInterruptSpeech}
            onClearConversation={() => handleNewConversation()}
            preferredLanguage={userProfile.preferredLanguage}
            onUpdateAutomation={handleUpdateMessageAutomation}
            displaySettings={displaySettings}
            onUpdateDisplaySettings={handleUpdateDisplaySettings}
            hologramVisualSettings={hologramVisualSettings}
            onUpdateHologramVisualSettings={handleUpdateHologramVisualSettings}
            shortChatbotOpenTick={shortChatbotOpenTick}
            shortChatbotCloseTick={shortChatbotCloseTick}
          />
        </main>
      )}


      {activePage === "chatbot" && (
        <MainChatbot
          workspaceTab={workspaceTab}
          onWorkspaceTabChange={handleWorkspaceTabChange}
          onBack={handleBackToMain}
          sidebarOpen={chatbotSidebarOpen}
          onSetSidebarOpen={setChatbotSidebarOpen}
          searchTriggerTick={searchTriggerTick}
          chatMenuTriggerTick={chatbotMenuTick}
          isFullScreen={isFullScreen}
          firebaseUser={firebaseUser}
          syncStatus={syncStatus}
          onSignInGoogle={handleSignInGoogle}
          onSignOutGoogle={handleSignOutGoogle}
          onTriggerSync={() => executeCloudSync()}
          onToggleAutoSync={handleToggleAutoSync}
          onClearCloudBackup={handleClearCloudBackup}
          conversations={conversations}
          activeConversationId={activeConversation.id}
          memoryPrefs={memoryPrefs}
          userProfile={userProfile}
          feedbackEntries={feedbackEntries}
          modelRouterPref={modelRouterPref}
          libraryItems={libraryItems}
          chatProjects={chatProjects}
          activeCompanion={activeCompanion}
          activeChatProjectId={activeChatProjectId}
          isStreaming={isActiveConvStreaming}
          webSearchEnabled={webSearchEnabled}
          onToggleWebSearch={handleToggleWebSearch}
          voiceSettings={voiceSettings}
          workflows={workflows}
          notifications={notifications}
          tasks={tasks}
          onChangeCompanion={handleChangeCompanion}
          onUpdateVoiceSettings={handleUpdateVoiceSettings}
          onUpdateUserProfile={handleUpdateUserProfile}
          onUpdateModelRouterPref={handleUpdateModelRouterPref}
          onRateMessage={handleRateMessage}
          onReportMessage={handleReportMessage}
          onDeleteFeedbackEntry={handleDeleteFeedbackEntry}
          onClearFeedback={handleClearFeedback}
          onOpenVoiceSettings={openVoiceStudioInSettings}
          onSpeechAmplitude={setSpeechAmplitude}
          onAerisVoiceCommand={handleAerisVoiceCommand}
          onAppVoiceCommand={handleAppVoiceCommand}
          onExecuteAppCommand={handleExecuteAppCommandAsync}
          getAppControlContext={handleGetAppControlContext}
          onAppendCommandMessage={handleAppendCommandMessage}
          onAppendCommandResult={handleAppendCommandResult}
          onClearCommandResults={handleClearCommandResults}
          onUpdateMemoryPrefs={handleUpdateMemoryPrefs}
          onSelectConversation={(id) => {
            userInteractedConvRef.current = true;
            setActiveConversationId(id);
          }}
          onNewConversation={handleNewConversation}
          onRenameConversation={(id, title) =>
            setConversations((prev) =>
              prev.map((c) => (c.id === id ? { ...c, title } : c))
            )
          }
          onTogglePinConversation={handleTogglePinConversation}
          onToggleArchiveConversation={handleToggleArchiveConversation}
          onToggleLockConversation={handleToggleLockConversation}
          onAssignConversationProject={handleAssignConversationProject}
          onDeleteConversation={handleDeleteConversation}
          onClearAllConversations={handleClearAllConversations}
          onSendMessage={(text, attachments, opts) =>
            handleSendChatMessage(text, attachments, opts)
          }
          onGenerateInlineImage={handleGenerateInlineImage}
          onRegenerateResponse={handleRegenerateResponse}
          onEditAndResendMessage={handleEditAndResendMessage}
          onStopStreaming={() => {
            const targetConvId = activeConversationRef.current.id;
            activeStreamRequestRef.current.delete(targetConvId);
            convAbortMapRef.current.get(targetConvId)?.abort();
            convAbortMapRef.current.delete(targetConvId);
            inFlightConvsRef.current.delete(targetConvId);
            setStreamingConvIds((prev) => prev.filter((id) => id !== targetConvId));
            void interruptWebLlmGeneration();
            setActivity("idle");
            setConversations((prev) =>
              prev.map((c) =>
                c.id === targetConvId && c.messages.some((m) => m.isStreaming)
                  ? {
                      ...c,
                      messages: c.messages.map((m) =>
                        m.isStreaming ? { ...m, isStreaming: false } : m
                      ),
                    }
                  : c
              )
            );
          }}
          onActivityChange={setActivity}
          onSaveLibraryItem={handleSaveLibraryItem}
          onDeleteLibraryItem={handleDeleteLibraryItem}
          onSaveGeneratedImage={handleSaveGeneratedImage}
          onSelectChatProject={setActiveChatProjectId}
          onCreateChatProject={(name, description, instructions) => {
            const now = Date.now();
            const proj: ChatProject = {
              id: `cproj-${now}-${Math.random().toString(36).slice(2, 6)}`,
              name,
              description,
              instructions,
              files: [],
              createdAt: now,
              updatedAt: now,
            };
            setChatProjects((prev) => [proj, ...prev]);
            setActiveChatProjectId(proj.id);
          }}
          onUpdateChatProject={(id, updater) =>
            setChatProjects((prev) =>
              prev.map((p) => (p.id === id ? updater(p) : p))
            )
          }
          onDeleteChatProject={(id) => {
            setChatProjects((prev) => prev.filter((p) => p.id !== id));
            if (activeChatProjectId === id) setActiveChatProjectId(null);
          }}
          onIntegrationsChanged={() => {
            pushNotification(
              "Integrations Updated",
              "Provider vault configuration changed.",
              "security"
            );
          }}
          onAddWorkflow={(wf) => setWorkflows((prev) => [wf, ...prev])}
          onToggleWorkflow={(id) =>
            setWorkflows((prev) =>
              prev.map((w) => (w.id === id ? { ...w, enabled: !w.enabled } : w))
            )
          }
          onDeleteWorkflow={(id) =>
            setWorkflows((prev) => prev.filter((w) => w.id !== id))
          }
          onRunWorkflow={handleRunWorkflow}
          onMarkNotificationsRead={() =>
            setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
          }
          onAddTask={handleAddTask}
          onToggleTaskStatus={handleToggleTaskStatus}
          onDeleteTask={handleDeleteTask}
          onClearTasks={handleClearTasks}
          onRestoreBackup={handleRestoreBackup}
          pendingCreativeIntent={pendingCreativeIntent}
          onConsumeCreativeIntent={() => setPendingCreativeIntent(null)}
          proactiveCheckIn={proactiveCheckIn}
          onDismissProactiveCheckIn={(id) => {
            setProactiveCheckIn(null);
            void fetch(apiUrl(`/api/proactive/notifications/${encodeURIComponent(id)}/dismiss`), {
              method: "POST",
            }).catch(() => {});
          }}
          onAcceptProactiveCheckIn={(id, checkInMsg) => {
            setProactiveCheckIn(null);
            void fetch(apiUrl(`/api/proactive/notifications/${encodeURIComponent(id)}/read`), {
              method: "POST",
            }).catch(() => {});
            setConversations((prev) =>
              prev.map((c) =>
                c.id === activeConversation.id
                  ? {
                      ...c,
                      messages: [
                        ...c.messages,
                        {
                          id: createUniqueId("proactive-ai"),
                          role: "assistant" as const,
                          content: checkInMsg,
                          activeProviderName: "AERIS Proactive Companion",
                          createdAt: Date.now(),
                        },
                      ],
                      updatedAt: Date.now(),
                    }
                  : c
              )
            );
          }}
          onUpdateAutomation={handleUpdateMessageAutomation}
        />
      )}

      <FloatingAetherWidget
        open={floatingOpen}
        mode={coreMode}
        brandLabel={
          activePage === "chatbot"
            ? "AERIS"
            : coreMode === "hologram"
            ? "AERIS"
            : "AETHER"
        }
        activity={activity}
        speechAmplitude={speechAmplitude}
        voiceSettings={voiceSettings}
        onModeChange={handleCoreModeChange}
        onUpdateAerisState={setAerisState}
        onAppVoiceCommand={handleAppVoiceCommand}
        onClose={() => setFloatingOpen(false)}
        onOpenFullChatbot={() => {
          setFloatingOpen(false);
          navigateTo("chatbot");
        }}
        onQuickAsk={handleUnifiedStageAsk}
        onAmplitudeChange={setSpeechAmplitude}
        onActivityChange={setActivity}
        onUpdateAutomation={handleUpdateMessageAutomation}
        onOpenIdeWorkspace={() => {
          setFloatingOpen(false);
          navigateTo("chatbot", "ide");
        }}
        latestAutomation={(() => {
          const lastAssistant = [...activeConversation.messages]
            .reverse()
            .find((m) => m.role === "assistant");
          return lastAssistant?.deviceAutomation?.isCommand
            ? { id: lastAssistant.id, automation: lastAssistant.deviceAutomation }
            : undefined;
        })()}
      />
      <OfflineIndicator />
    </div>
  );
}
