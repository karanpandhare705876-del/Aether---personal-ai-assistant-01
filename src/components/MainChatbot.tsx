import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CreativePendingIntent } from "./ThreeAssetStudio";
import type { CreationStudioCategory } from "./CreationStudioView";
import { AgentCoreIcon } from "./AgentCoreIcon";
import { AerisLogo } from "./AetherLogo";
import {
  CameraMenuIcon,
  ExploreGridMenuIcon,
  FilesMenuIcon,
  GenerateImageMenuIcon,
  GlobeMenuIcon,
  ImagesStackMenuIcon,
  LibraryBooksMenuIcon,
  PhotosMenuIcon,
  PluginsMenuIcon,
  ProjectFolderMenuIcon,
  ScreenNodeMenuIcon,
  SlidersNodeMenuIcon,
  ThinkGaugeMenuIcon,
} from "./MenuIcons";
import {
  Plus,
  ArrowLeft,
  AudioLines,
  Camera,
  Image as ImageIcon,
  FileUp,
  Brain,
  Mic,
  MicOff,
  Send,
  Square,
  SquarePen,
  Check,
  X,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Trash2,
  FileText,
  Loader2,
  Search,
  Pencil,
  PanelLeft,
  Paperclip,
  ShieldCheck,
  Sparkles,
  Folder,
  FolderKanban,
  FolderPlus,
  Library,
  Plug,
  MessageSquare,
  Wand2,
  MoreHorizontal,
  MoreVertical,
  Pause,
  Play,
  Monitor,
  Boxes,
  Sliders,
  Cpu,
  Database,
  Music,
  Video,
  RefreshCw,
  RotateCw,
  Code2,
  Pin,
  Archive,
  Lock,
  Share2,
  Globe,
  ArrowUp,
  Cloud,
  Download,
  Gamepad2,
  Palette,
  Smartphone,
  Terminal,
  Layers,
} from "lucide-react";
import type { FirebaseUser } from "../firebase";
import type { HybridSyncStatus } from "../utils/hybridSync";
import {
  isNativeAndroidSttAvailable,
  startNativeAndroidRecognition,
  type NativeRecognitionHandle,
} from "../utils/nativeAndroidVoice";
import {
  AetherActivityState,
  AetherMemoryPreferences,
  AetherNotificationItem,
  AetherWorkflow,
  AssistantCompanionId,
  ChatAttachment,
  ChatConversation,
  ChatFeedbackEntry,
  ChatMessage,
  ChatProject,
  ChatbotWorkspaceTab,
  CommandResultEntry,
  DeviceAutomationActionMeta,
  GeneratedImageArtifact,
  LibraryItem,
  ModelRouterPreference,
  TaskManagerItem,
  UserProfileState,
  VoiceSettingsState,
} from "../types/aether";
import { AetherSafeBackupPayload } from "../architecture/aetherCapabilities";
import {
  extractFirstCompleteSentence,
  getActiveVoiceProfile,
} from "../utils/voiceProfiles";
import { VoicePlaybackStatus, voiceAudioController } from "../utils/voicePlayer";
import {
  AerisCommandType,
  AppVoiceCommandType,
  classifyVoiceCommand,
} from "../utils/aerisVoiceCommands";
import {
  type AppCommand,
  type AppCommandExecutionResult,
  type AppControlContext,
  type CommandLang,
  detectAddressedCompanion,
  parseConfirmationReply,
  routeAppCommand,
} from "../utils/appCommandRouter";
import {
  computeMobileChatHeight,
  ConversationScrollState,
} from "../utils/chatStreamUtils";
import { CameraCaptureModal } from "./CameraCaptureModal";
import { ShareMessageModal } from "./ShareMessageModal";
import { MemorySettingsModal } from "./MemorySettingsModal";
import { PermissionConsentModal, PermissionKind } from "./PermissionConsentModal";
import { ChatMessageRow } from "./ChatMessageRow";

const ImagesStudio = lazy(() =>
  import("./ImagesStudio").then((m) => ({ default: m.ImagesStudio }))
);
const ThreeDCreationView = lazy(() =>
  import("./ThreeDCreationView").then((m) => ({ default: m.ThreeDCreationView }))
);
const CreationStudioView = lazy(() =>
  import("./CreationStudioView").then((m) => ({ default: m.CreationStudioView }))
);
const CreativeProvidersView = lazy(() =>
  import("./CreativeProvidersView").then((m) => ({ default: m.CreativeProvidersView }))
);
const LibraryView = lazy(() =>
  import("./LibraryView").then((m) => ({ default: m.LibraryView }))
);
const ProjectsView = lazy(() =>
  import("./ProjectsView").then((m) => ({ default: m.ProjectsView }))
);
const ModelsRouterView = lazy(() =>
  import("./ModelsRouterView").then((m) => ({ default: m.ModelsRouterView }))
);
const IntegrationsView = lazy(() =>
  import("./IntegrationsView").then((m) => ({ default: m.IntegrationsView }))
);
const DataControlCenterView = lazy(() =>
  import("./DataControlCenterView").then((m) => ({
    default: m.DataControlCenterView,
  }))
);
const WorkspaceHubView = lazy(() =>
  import("./WorkspaceHubView").then((m) => ({ default: m.WorkspaceHubView }))
);
const IntelligenceLabView = lazy(() =>
  import("./IntelligenceLabView").then((m) => ({ default: m.IntelligenceLabView }))
);
const MasterIdeView = lazy(() =>
  import("./MasterIdeView").then((m) => ({ default: m.MasterIdeView }))
);
const AutonomousAgentView = lazy(() =>
  import("./AutonomousAgentView").then((m) => ({ default: m.AutonomousAgentView }))
);
const CognitiveOsView = lazy(() =>
  import("./CognitiveOsView").then((m) => ({ default: m.CognitiveOsView }))
);
const AcquisitionManagerView = lazy(() =>
  import("./AcquisitionManagerView").then((m) => ({ default: m.AcquisitionManagerView }))
);

interface MainChatbotProps {
  workspaceTab?: ChatbotWorkspaceTab;
  onWorkspaceTabChange?: (tab: ChatbotWorkspaceTab) => void;
  onBack?: () => void;
  sidebarOpen?: boolean;
  onSetSidebarOpen?: (open: boolean) => void;
  searchTriggerTick?: number;
  chatMenuTriggerTick?: number;
  isFullScreen?: boolean;
  firebaseUser?: FirebaseUser | null;
  syncStatus?: HybridSyncStatus;
  onSignInGoogle?: () => Promise<void> | void;
  onSignOutGoogle?: () => Promise<void> | void;
  onTriggerSync?: () => Promise<void> | void;
  onToggleAutoSync?: (next: boolean) => void;
  onClearCloudBackup?: () => Promise<void> | void;
  conversations: ChatConversation[];
  activeConversationId: string;
  memoryPrefs: AetherMemoryPreferences;
  userProfile: UserProfileState;
  feedbackEntries: ChatFeedbackEntry[];
  modelRouterPref: ModelRouterPreference;
  libraryItems: LibraryItem[];
  chatProjects: ChatProject[];
  activeCompanion: AssistantCompanionId;
  activeChatProjectId: string | null;
  isStreaming: boolean;
  webSearchEnabled?: boolean;
  onToggleWebSearch?: (next: boolean) => void;
  voiceSettings: VoiceSettingsState;
  workflows: AetherWorkflow[];
  notifications: AetherNotificationItem[];
  tasks: TaskManagerItem[];
  onChangeCompanion: (companion: AssistantCompanionId) => void;
  onUpdateVoiceSettings: (next: VoiceSettingsState) => void;
  onUpdateUserProfile: (next: UserProfileState) => void;
  onUpdateModelRouterPref: (next: ModelRouterPreference) => void;
  onRateMessage: (
    msgId: string,
    rating: "like" | "dislike",
    reason?: string,
    details?: string
  ) => void;
  onReportMessage: (msgId: string, reason: string) => void;
  onDeleteFeedbackEntry: (id: string) => void;
  onClearFeedback: () => void;
  onOpenVoiceSettings: () => void;
  onSpeechAmplitude: (amp: number) => void;
  onAerisVoiceCommand?: (cmd: AerisCommandType) => void;
  onAppVoiceCommand?: (cmd: AppVoiceCommandType, rawText?: string) => void;
  onExecuteAppCommand?: (
    cmd: AppCommand,
    lang: CommandLang,
    localHandlers?: { setDeepThinking?: (next: boolean) => void }
  ) => AppCommandExecutionResult | Promise<AppCommandExecutionResult>;
  getAppControlContext?: () => AppControlContext;
  onAppendCommandMessage?: (userText: string, assistantText: string) => void;
  commandResults?: CommandResultEntry[];
  onAppendCommandResult?: (
    entry: Omit<CommandResultEntry, "id" | "timestamp"> & { timestamp?: number }
  ) => void;
  onClearCommandResults?: () => void;
  onUpdateMemoryPrefs: (prefs: AetherMemoryPreferences) => void;
  onSelectConversation: (id: string) => void;
  onNewConversation: (projectId?: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onTogglePinConversation: (id: string) => void;
  onToggleArchiveConversation: (id: string) => void;
  onToggleLockConversation: (id: string) => void;
  onAssignConversationProject: (id: string, projectId?: string) => void;
  onDeleteConversation: (id: string) => void;
  onClearAllConversations: () => void;
  onSendMessage: (
    text: string,
    attachments: ChatAttachment[],
    options: { deepThinking: boolean; webSearch: boolean }
  ) => Promise<void> | void;
  onGenerateInlineImage: (prompt: string) => Promise<void>;
  onRegenerateResponse: (
    assistantMsgId: string,
    options: { deepThinking: boolean; webSearch: boolean; forceWebSearch?: boolean }
  ) => void;
  onEditAndResendMessage: (
    userMsgId: string,
    newText: string,
    options: { deepThinking: boolean; webSearch: boolean }
  ) => void;
  onStopStreaming: () => void;
  onActivityChange: (state: AetherActivityState) => void;
  onSaveLibraryItem: (item: LibraryItem) => void;
  onDeleteLibraryItem: (id: string) => void;
  onSaveGeneratedImage: (artifact: GeneratedImageArtifact) => void;
  onSelectChatProject: (id: string | null) => void;
  onCreateChatProject: (name: string, description: string, instructions: string) => void;
  onUpdateChatProject: (id: string, updater: (p: ChatProject) => ChatProject) => void;
  onDeleteChatProject: (id: string) => void;
  onIntegrationsChanged: () => void;
  onAddWorkflow: (wf: AetherWorkflow) => void;
  onToggleWorkflow: (id: string) => void;
  onDeleteWorkflow: (id: string) => void;
  onRunWorkflow: (wf: AetherWorkflow) => Promise<void>;
  onMarkNotificationsRead: () => void;
  onAddTask: (task: TaskManagerItem) => void;
  onToggleTaskStatus: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onClearTasks: () => void;
  onRestoreBackup: (payload: AetherSafeBackupPayload) => void;
  proactiveCheckIn?: { id: string; title: string; message: string } | null;
  onDismissProactiveCheckIn?: (id: string) => void;
  onAcceptProactiveCheckIn?: (id: string, message: string) => void;
  onUpdateAutomation?: (msgId: string, updated: DeviceAutomationActionMeta) => void;
  pendingCreativeIntent?: CreativePendingIntent | null;
  onConsumeCreativeIntent?: () => void;
}

interface SpeechRecognitionResultItem {
  isFinal?: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { resultIndex?: number; results: ArrayLike<SpeechRecognitionResultItem> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const TabLoader = () => (
  <div className="flex flex-1 items-center justify-center bg-black text-xs text-neutral-400">
    <Loader2 className="mr-2 h-4 w-4 animate-spin text-white" />
    <span>Loading module...</span>
  </div>
);

export const MainChatbot: React.FC<MainChatbotProps> = ({
  workspaceTab: controlledWorkspaceTab,
  onWorkspaceTabChange,
  onBack: _onBack,
  sidebarOpen: controlledSidebarOpen,
  onSetSidebarOpen,
  searchTriggerTick = 0,
  chatMenuTriggerTick = 0,
  isFullScreen = false,
  firebaseUser = null,
  syncStatus,
  onSignInGoogle,
  onSignOutGoogle,
  onTriggerSync,
  onToggleAutoSync,
  onClearCloudBackup,
  conversations,
  activeConversationId,
  memoryPrefs,
  userProfile,
  feedbackEntries,
  modelRouterPref,
  libraryItems,
  chatProjects,
  activeCompanion,
  activeChatProjectId,
  isStreaming,
  webSearchEnabled = true,
  onToggleWebSearch,
  voiceSettings,
  workflows,
  notifications,
  tasks,
  onChangeCompanion,
  onUpdateVoiceSettings: _onUpdateVoiceSettings,
  onUpdateUserProfile,
  onUpdateModelRouterPref,
  onRateMessage,
  onReportMessage,
  onDeleteFeedbackEntry,
  onClearFeedback,
  onOpenVoiceSettings,
  onSpeechAmplitude,
  onAerisVoiceCommand,
  onAppVoiceCommand,
  onExecuteAppCommand,
  getAppControlContext,
  onAppendCommandMessage,
  commandResults = [],
  onAppendCommandResult,
  onClearCommandResults,
  onUpdateMemoryPrefs,
  onSelectConversation,
  onNewConversation,
  onRenameConversation,
  onTogglePinConversation,
  onToggleArchiveConversation,
  onToggleLockConversation,
  onAssignConversationProject,
  onDeleteConversation,
  onClearAllConversations,
  onSendMessage,
  onGenerateInlineImage,
  onRegenerateResponse,
  onEditAndResendMessage,
  onStopStreaming,
  onActivityChange,
  onSaveLibraryItem,
  onDeleteLibraryItem,
  onSaveGeneratedImage,
  onSelectChatProject,
  onCreateChatProject,
  onUpdateChatProject,
  onDeleteChatProject,
  onIntegrationsChanged,
  onAddWorkflow,
  onToggleWorkflow,
  onDeleteWorkflow,
  onRunWorkflow,
  onMarkNotificationsRead,
  onAddTask,
  onToggleTaskStatus,
  onDeleteTask,
  onClearTasks,
  onRestoreBackup,
  proactiveCheckIn,
  onDismissProactiveCheckIn,
  onAcceptProactiveCheckIn,
  onUpdateAutomation,
  pendingCreativeIntent,
  onConsumeCreativeIntent,
}) => {
  const activeConversation = useMemo(
    () =>
      conversations.find((c) => c.id === activeConversationId) ??
      conversations[0],
    [conversations, activeConversationId]
  );
  const messages = activeConversation?.messages ?? [];
  const convScrollStateRef = useRef<Map<string, ConversationScrollState>>(new Map());
  const [visibleWindowCount, setVisibleWindowCount] = useState(
    () => convScrollStateRef.current.get(activeConversationId)?.visibleCount ?? 60
  );
  const visibleWindowCountRef = useRef(visibleWindowCount);
  visibleWindowCountRef.current = visibleWindowCount;
  const activeConvIdRef = useRef(activeConversationId);
  activeConvIdRef.current = activeConversationId;

  const isOfflineMode = modelRouterPref.operatingMode === "offline";
  const effectiveWebSearch = isOfflineMode ? false : webSearchEnabled;

  useEffect(() => {
    const saved = convScrollStateRef.current.get(activeConversationId);
    setVisibleWindowCount(saved?.visibleCount ?? 60);
  }, [activeConversationId]);

  const hiddenMessageCount = Math.max(0, messages.length - visibleWindowCount);
  const visibleMessages = useMemo(
    () => (hiddenMessageCount > 0 ? messages.slice(hiddenMessageCount) : messages),
    [messages, hiddenMessageCount]
  );

  const activeProject = useMemo(
    () =>
      chatProjects.find((p) => p.id === activeConversation?.projectId) ?? null,
    [chatProjects, activeConversation?.projectId]
  );

  const [internalWorkspaceTab, setInternalWorkspaceTab] = useState<ChatbotWorkspaceTab>("chat");
  const [ideInitialProjectId, setIdeInitialProjectId] = useState<string | undefined>(undefined);
  const workspaceTab = controlledWorkspaceTab ?? internalWorkspaceTab;
  const setWorkspaceTab = useCallback(
    (next: ChatbotWorkspaceTab) => {
      if (workspaceTab === "chat" && next !== "chat" && scrollRef.current) {
        const el = scrollRef.current;
        const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
        convScrollStateRef.current.set(activeConvIdRef.current, {
          scrollTop: el.scrollTop,
          isNearBottom: dist < 180,
          visibleCount: visibleWindowCountRef.current,
        });
      }
      if (onWorkspaceTabChange) {
        onWorkspaceTabChange(next);
      } else {
        setInternalWorkspaceTab(next);
      }
    },
    [onWorkspaceTabChange, workspaceTab]
  );
  const [internalSidebarOpen, setInternalSidebarOpen] = useState(false);
  const sidebarOpen = controlledSidebarOpen ?? internalSidebarOpen;
  const setSidebarOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      if (onSetSidebarOpen) {
        if (typeof next === "function") {
          onSetSidebarOpen(next(controlledSidebarOpen ?? false));
        } else {
          onSetSidebarOpen(next);
        }
      } else {
        setInternalSidebarOpen(next);
      }
    },
    [controlledSidebarOpen, onSetSidebarOpen]
  );
  const [searchOverlayOpen, setSearchOverlayOpen] = useState(false);
  const [searchOverlayQuery, setSearchOverlayQuery] = useState("");
  const [searchFilterTab, setSearchFilterTab] = useState<
    "all" | "chats" | "images" | "documents" | "projects"
  >("all");
  const searchOverlayInputRef = useRef<HTMLInputElement | null>(null);
  const [showAllSidebarChats, setShowAllSidebarChats] = useState(false);
  const [renamingConvId, setRenamingConvId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [confirmDeleteConvId, setConfirmDeleteConvId] = useState<string | null>(null);
  const [showArchivedChats, setShowArchivedChats] = useState(false);
  const [holdingConvId, setHoldingConvId] = useState<string | null>(null);
  const [chatContextMenu, setChatContextMenu] = useState<{
    convId: string;
    x: number;
    y: number;
    subview: "main" | "projects";
    lockedNotice?: boolean;
  } | null>(null);
  const [messageContextMenu, setMessageContextMenu] = useState<{
    msg: ChatMessage;
    x: number;
    y: number;
  } | null>(null);
  const [selectTextModal, setSelectTextModal] = useState<string | null>(null);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [findInChatOpen, setFindInChatOpen] = useState(false);
  const [findInChatQuery, setFindInChatQuery] = useState("");
  const [findInChatCursor, setFindInChatCursor] = useState(0);
  const [uploadedFilesModalOpen, setUploadedFilesModalOpen] = useState(false);
  const findInChatInputRef = useRef<HTMLInputElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const longPressOpenedRef = useRef(false);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const messageMenuRef = useRef<HTMLDivElement | null>(null);
  const agentPickerRef = useRef<HTMLDivElement | null>(null);
  const [agentPickerOpen, setAgentPickerOpen] = useState(false);
  const [composerAgentMode, setComposerAgentMode] = useState<"normal" | "coding_agent">(() => {
    try {
      const saved = window.localStorage.getItem("aether_composer_agent_mode");
      return saved === "coding_agent" ? "coding_agent" : "normal";
    } catch {
      return "normal";
    }
  });
  const selectComposerAgentMode = useCallback(
    (nextMode: "normal" | "coding_agent") => {
      setComposerAgentMode(nextMode);
      setAgentPickerOpen(false);
      try {
        window.localStorage.setItem("aether_composer_agent_mode", nextMode);
      } catch {
        // Ignore storage quota errors
      }
      if (nextMode === "coding_agent") {
        setWorkspaceTab("agent");
      } else if (workspaceTab === "agent") {
        setWorkspaceTab("chat");
      }
    },
    [setWorkspaceTab, workspaceTab]
  );

  const prevSearchTriggerTickRef = useRef(searchTriggerTick);
  const prevChatMenuTriggerTickRef = useRef(chatMenuTriggerTick);

  useEffect(() => {
    if (searchTriggerTick > prevSearchTriggerTickRef.current && searchTriggerTick > 0) {
      setSearchOverlayQuery("");
      setSearchFilterTab("all");
      setSearchOverlayOpen(true);
      window.setTimeout(() => {
        searchOverlayInputRef.current?.focus();
      }, 80);
    }
    prevSearchTriggerTickRef.current = searchTriggerTick;
  }, [searchTriggerTick]);

  useEffect(() => {
    if (chatMenuTriggerTick > prevChatMenuTriggerTickRef.current && chatMenuTriggerTick > 0) {
      const convId = activeConversation?.id;
      if (convId) {
        const vw = typeof window !== "undefined" ? window.innerWidth : 390;
        const x = Math.max(12, vw - 268);
        setChatContextMenu({ convId, x, y: 60, subview: "main" });
      }
    }
    prevChatMenuTriggerTickRef.current = chatMenuTriggerTick;
  }, [chatMenuTriggerTick, activeConversation?.id]);

  const findMatches = useMemo(() => {
    const q = findInChatQuery.trim().toLowerCase();
    if (!findInChatOpen || !q) return [] as string[];
    return messages
      .filter((m) => m.content.toLowerCase().includes(q))
      .map((m) => m.id);
  }, [findInChatOpen, findInChatQuery, messages]);

  const activeFindMessageId =
    findMatches.length > 0
      ? findMatches[Math.min(findInChatCursor, findMatches.length - 1)]
      : null;

  useEffect(() => {
    setFindInChatCursor(0);
  }, [findInChatQuery, activeConversationId]);

  useEffect(() => {
    if (!findInChatOpen || !activeFindMessageId) return;
    const idx = messages.findIndex((m) => m.id === activeFindMessageId);
    if (idx >= 0 && messages.length - idx > visibleWindowCount) {
      setVisibleWindowCount(messages.length - idx + 5);
    }
    const timer = window.setTimeout(() => {
      document
        .getElementById(`chat-msg-${activeFindMessageId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [findInChatOpen, activeFindMessageId, messages, visibleWindowCount]);

  const conversationUploadedFiles = useMemo(() => {
    const list: Array<{ msgId: string; att: ChatAttachment; createdAt: number }> = [];
    for (const m of messages) {
      if (!m.attachments) continue;
      for (const att of m.attachments) {
        list.push({ msgId: m.id, att, createdAt: m.createdAt });
      }
    }
    return list;
  }, [messages]);

  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [plusOpen, setPlusOpen] = useState(false);
  const [plusSubmenu, setPlusSubmenu] = useState<"root" | "creation-studio">("root");
  const [studioInitialCategory, setStudioInitialCategory] = useState<CreationStudioCategory>("images");
  const [imageFor3D, setImageFor3D] = useState<string | null>(null);
  const [deepThinking, setDeepThinking] = useState(false);
  const [imageGenMode, setImageGenMode] = useState(false);
  const [pendingAppCommand, setPendingAppCommand] = useState<{
    command: AppCommand;
    lang: CommandLang;
    rawText: string;
    prompt: string;
  } | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [permissionModal, setPermissionModal] = useState<{
    open: boolean;
    kind: PermissionKind;
    deniedHelp?: boolean;
    onAllowed: () => void;
  } | null>(null);
  const grantedPermsRef = useRef<Record<PermissionKind, boolean>>({
    camera: false,
    microphone: false,
    screen: false,
    files: false,
  });
  const failedFilesRef = useRef<Record<string, File>>({});

  const [shareTarget, setShareTarget] = useState<{
    text: string;
    roleLabel: string;
  } | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedCodeKey, setCopiedCodeKey] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);
  const [playbackStatus, setPlaybackStatus] = useState<VoicePlaybackStatus>("idle");
  const [speechProgress, setSpeechProgress] = useState<{
    msgId: string;
    ratio: number;
    spokenSnippet: string;
  } | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);
  const [composerScrolledTop, setComposerScrolledTop] = useState(false);
  const [isComposerMultiline, setIsComposerMultiline] = useState(false);
  const voiceBannerTimerRef = useRef<number | null>(null);
  const commandInFlightRef = useRef(false);
  const scrollRafRef = useRef<number>(0);

  // Dislike picker target message ID
  const [dislikeTargetId, setDislikeTargetId] = useState<string | null>(null);

  // Concurrent-Safe Voice Capture & Conversational Loop
  const [recording, setRecording] = useState(false);
  const [micPaused, setMicPaused] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [voiceConversationMode, setVoiceConversationMode] = useState(false);
  const [voiceBanner, setVoiceBanner] = useState<string | null>(null);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const plusMenuRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const lastAnchoredConvRef = useRef<{ convId: string; tab: string }>({
    convId: activeConversationId,
    tab: "chat",
  });
  const lastTailMessageIdRef = useRef<string | null>(
    messages[messages.length - 1]?.id ?? null
  );
  const pendingPrependAnchorRef = useRef<{
    prevScrollHeight: number;
    prevScrollTop: number;
  } | null>(null);
  const scrollFollowRafRef = useRef<number>(0);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const nativeRecRef = useRef<NativeRecognitionHandle | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const isStartingMicRef = useRef(false);
  const finalizedIndexRef = useRef(0);
  const voiceLoopRef = useRef(false);
  const lastSpokenAssistantIdRef = useRef<string | null>(
    !isStreaming && messages.length > 0 && messages[messages.length - 1]?.role === "assistant"
      ? messages[messages.length - 1].id
      : null
  );
  const lastAutoSpeakConvIdRef = useRef<string>(activeConversationId);
  const earlySpeechRef = useRef<{
    msgId: string | null;
    spokenUpTo: number;
    segmentActive: boolean;
    streamEnded: boolean;
    pendingTail: string | null;
    tailQueued: boolean;
  }>({
    msgId: null,
    spokenUpTo: 0,
    segmentActive: false,
    streamEnded: false,
    pendingTail: null,
    tailQueued: false,
  });
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const submitLockRef = useRef(false);
  const lastDispatchedRef = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const micAudioCtxRef = useRef<AudioContext | null>(null);
  const micAmpRafRef = useRef<number>(0);

  voiceLoopRef.current = voiceConversationMode;

  const requestExplicitPermission = (
    kind: PermissionKind,
    onAllowed: () => void,
    forcePrompt = false
  ) => {
    if (!forcePrompt && grantedPermsRef.current[kind]) {
      onAllowed();
      return;
    }
    setPermissionModal({
      open: true,
      kind,
      deniedHelp: false,
      onAllowed: () => {
        grantedPermsRef.current[kind] = true;
        setPermissionModal(null);
        onAllowed();
      },
    });
  };

  useEffect(() => {
    setPlusOpen(false);
    setChatContextMenu(null);
    setMessageContextMenu(null);
    setMemoryOpen(false);
  }, [workspaceTab]);

  // Adapt container height cleanly when mobile virtual keyboards open/close or orientation changes
  useEffect(() => {
    const syncViewport = () => {
      const vv = window.visualViewport;
      const nextHeight = computeMobileChatHeight(
        vv?.height ?? window.innerHeight,
        window.innerHeight,
        vv?.offsetTop ?? 0,
        56
      );
      setViewportHeight(nextHeight);
      if (isNearBottomRef.current && scrollRef.current) {
        requestAnimationFrame(() => {
          if (scrollRef.current && isNearBottomRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
          }
        });
      }
    };
    syncViewport();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", syncViewport);
    vv?.addEventListener("scroll", syncViewport);
    window.addEventListener("resize", syncViewport);
    window.addEventListener("orientationchange", syncViewport);
    return () => {
      vv?.removeEventListener("resize", syncViewport);
      vv?.removeEventListener("scroll", syncViewport);
      window.removeEventListener("resize", syncViewport);
      window.removeEventListener("orientationchange", syncViewport);
    };
  }, []);

  // Clean up transient timers / animation frames on unmount
  useEffect(() => {
    return () => {
      if (voiceBannerTimerRef.current !== null) {
        window.clearTimeout(voiceBannerTimerRef.current);
        voiceBannerTimerRef.current = null;
      }
      if (scrollRafRef.current) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = 0;
      }
    };
  }, []);

  // Auto-resize composer synchronously inside useLayoutEffect with width-change hysteresis
  // so Android typing never flashes to 1 line or oscillates between inline & stacked modes.
  useLayoutEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    if (!input) {
      el.style.height = "44px";
      setIsComposerMultiline(false);
      setComposerScrolledTop(false);
      return;
    }

    const hasNewline = input.includes("\n");
    const prevHeight = el.style.height;
    el.style.height = "0px";
    const measured = el.scrollHeight;
    const nextH = Math.min(220, Math.max(44, measured));
    el.style.height = `${nextH}px`;

    if (
      prevHeight !== el.style.height &&
      measured > 220 &&
      el.selectionStart === input.length
    ) {
      el.scrollTop = el.scrollHeight;
    }

    if (!isComposerMultiline) {
      if (hasNewline || measured > 50) {
        setIsComposerMultiline(true);
      }
    } else if (!hasNewline && input.length <= 16 && measured <= 48) {
      setIsComposerMultiline(false);
    }

    setComposerScrolledTop(el.scrollTop > 4);
  }, [input, deepThinking, effectiveWebSearch, imageGenMode, isComposerMultiline]);

  // Preserve exact visual scroll position synchronously when earlier history prepends
  useLayoutEffect(() => {
    const pending = pendingPrependAnchorRef.current;
    const el = scrollRef.current;
    if (!pending || !el) return;
    pendingPrependAnchorRef.current = null;
    const delta = el.scrollHeight - pending.prevScrollHeight;
    if (delta !== 0) {
      el.scrollTop = Math.max(0, pending.prevScrollTop + delta);
    }
  }, [visibleMessages.length, activeConversationId]);

  const tailMessage = messages[messages.length - 1];
  const tailMessageId = tailMessage?.id ?? null;
  const tailMessageRole = tailMessage?.role ?? null;

  // Restore saved scroll position on conversation/tab switch, or follow new tail message when near bottom (or sent by user)
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || workspaceTab !== "chat") return;

    const switchedConvOrTab =
      lastAnchoredConvRef.current.convId !== activeConversationId ||
      lastAnchoredConvRef.current.tab !== workspaceTab;
    const newTailAppended = tailMessageId !== lastTailMessageIdRef.current;

    lastAnchoredConvRef.current = { convId: activeConversationId, tab: workspaceTab };
    lastTailMessageIdRef.current = tailMessageId;

    if (switchedConvOrTab) {
      if (scrollFollowRafRef.current) cancelAnimationFrame(scrollFollowRafRef.current);
      const saved = convScrollStateRef.current.get(activeConversationId);
      const restoreNow = () => {
        const container = scrollRef.current;
        if (!container) return;
        if (saved && !saved.isNearBottom) {
          const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
          const targetTop = Math.min(saved.scrollTop, maxScroll);
          container.scrollTop = targetTop;
          const distFromBottom =
            container.scrollHeight - container.scrollTop - container.clientHeight;
          const nearBottom = distFromBottom < 180;
          isNearBottomRef.current = nearBottom;
          setShowScrollBottom(distFromBottom > 140);
        } else {
          container.scrollTop = container.scrollHeight;
          isNearBottomRef.current = true;
          setShowScrollBottom(false);
        }
      };
      restoreNow();
      scrollFollowRafRef.current = requestAnimationFrame(() => {
        scrollFollowRafRef.current = 0;
        restoreNow();
      });
      return;
    }

    if (newTailAppended && (tailMessageRole === "user" || isNearBottomRef.current)) {
      if (scrollFollowRafRef.current) cancelAnimationFrame(scrollFollowRafRef.current);
      scrollFollowRafRef.current = requestAnimationFrame(() => {
        scrollFollowRafRef.current = 0;
        if (!scrollRef.current) return;
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        isNearBottomRef.current = true;
        setShowScrollBottom(false);
        convScrollStateRef.current.set(activeConversationId, {
          scrollTop: scrollRef.current.scrollTop,
          isNearBottom: true,
          visibleCount: visibleWindowCountRef.current,
        });
      });
    }
  }, [activeConversationId, workspaceTab, tailMessageId, tailMessageRole]);

  // Follow streaming output (text, citations, generated images, or error banner) smoothly with RAF throttling only while user remains near bottom
  const lastMsgContentLen = tailMessage?.content?.length ?? 0;
  const lastMsgSourcesLen = tailMessage?.sources?.length ?? 0;
  const lastMsgImagesLen = tailMessage?.generatedImages?.length ?? 0;
  const lastMsgHasError = Boolean(tailMessage?.error);
  useEffect(() => {
    if (
      !isStreaming ||
      !isNearBottomRef.current ||
      !scrollRef.current ||
      workspaceTab !== "chat"
    ) {
      return;
    }
    if (scrollFollowRafRef.current) return;
    scrollFollowRafRef.current = requestAnimationFrame(() => {
      scrollFollowRafRef.current = 0;
      if (scrollRef.current && isNearBottomRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        convScrollStateRef.current.set(activeConvIdRef.current, {
          scrollTop: scrollRef.current.scrollTop,
          isNearBottom: true,
          visibleCount: visibleWindowCountRef.current,
        });
      }
    });
  }, [
    isStreaming,
    lastMsgContentLen,
    lastMsgSourcesLen,
    lastMsgImagesLen,
    lastMsgHasError,
    workspaceTab,
  ]);

  useEffect(() => {
    return () => {
      if (scrollFollowRafRef.current) {
        cancelAnimationFrame(scrollFollowRafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (plusMenuRef.current && !plusMenuRef.current.contains(target)) {
        setPlusOpen(false);
      }
      if (contextMenuRef.current && !contextMenuRef.current.contains(target)) {
        setChatContextMenu(null);
      }
      if (messageMenuRef.current && !messageMenuRef.current.contains(target)) {
        setMessageContextMenu(null);
      }
      if (agentPickerRef.current && !agentPickerRef.current.contains(target)) {
        setAgentPickerOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSearchOverlayOpen(false);
        setChatContextMenu(null);
        setAgentPickerOpen(false);
        setMessageContextMenu(null);
        setSelectTextModal(null);
        setPlusOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside, { passive: true });
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, []);

  const micCancelledRef = useRef(false);

  const resetEarlySpeechState = useCallback(() => {
    earlySpeechRef.current = {
      msgId: null,
      spokenUpTo: 0,
      segmentActive: false,
      streamEnded: false,
      pendingTail: null,
      tailQueued: false,
    };
  }, []);

  const stopVoicePlayback = useCallback(() => {
    resetEarlySpeechState();
    voiceAudioController.stop(false);
    setSpeakingId(null);
    setLoadingTtsId(null);
    setPlaybackStatus("idle");
    setSpeechProgress(null);
    onSpeechAmplitude(0);
    if (!isStreaming && !recording) {
      onActivityChange("idle");
    }
  }, [resetEarlySpeechState, isStreaming, recording, onSpeechAmplitude, onActivityChange]);

  const stopMicAmplitudeMeter = () => {
    if (micAmpRafRef.current) {
      cancelAnimationFrame(micAmpRafRef.current);
      micAmpRafRef.current = 0;
    }
    if (micAudioCtxRef.current) {
      void micAudioCtxRef.current.close().catch(() => {});
      micAudioCtxRef.current = null;
    }
    onSpeechAmplitude(0);
  };

  const startMicAmplitudeMeter = (stream: MediaStream) => {
    stopMicAmplitudeMeter();
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      micAudioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      const bins = new Uint8Array(analyser.frequencyBinCount);
      const sample = () => {
        if (!mediaStreamRef.current) {
          onSpeechAmplitude(0);
          return;
        }
        analyser.getByteTimeDomainData(bins);
        let sumSq = 0;
        for (let i = 0; i < bins.length; i++) {
          const norm = (bins[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / bins.length);
        onSpeechAmplitude(Math.min(1, rms * 4.5));
        micAmpRafRef.current = requestAnimationFrame(sample);
      };
      micAmpRafRef.current = requestAnimationFrame(sample);
    } catch {
      // Non-fatal if AudioContext cannot start
    }
  };

  const stopActiveMicEngine = (cancelDiscard = false) => {
    micCancelledRef.current = cancelDiscard;
    isStartingMicRef.current = false;
    stopMicAmplitudeMeter();
    if (nativeRecRef.current) {
      const nRec = nativeRecRef.current;
      nativeRecRef.current = null;
      if (cancelDiscard) nRec.cancel();
      else nRec.stop();
    }
    if (recognitionRef.current) {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // Ignore stop race
      }
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop race
      }
    }
    mediaRecorderRef.current = null;
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) track.stop();
      mediaStreamRef.current = null;
    }
    setRecording(false);
    setMicPaused(false);
    setInterimTranscript("");
    setVoiceBanner(null);
  };

  useEffect(() => {
    return () => {
      voiceLoopRef.current = false;
      stopActiveMicEngine(true);
      stopVoicePlayback();
    };
  }, []);

  // Progressive low-latency auto-speak:
  // - While streaming, starts speaking the first complete sentence as soon as it arrives.
  // - Once streaming ends, plays the remaining tail as one smooth batched call (zero duplicates).
  useEffect(() => {
    if (lastAutoSpeakConvIdRef.current !== activeConversationId) {
      lastAutoSpeakConvIdRef.current = activeConversationId;
      resetEarlySpeechState();
      const tail = messages[messages.length - 1];
      if (!isStreaming && tail && tail.role === "assistant" && !tail.isStreaming) {
        lastSpokenAssistantIdRef.current = tail.id;
      }
      return;
    }
    if (
      voiceSettings.muted ||
      (!voiceConversationMode && !voiceSettings.autoSpeakReplies)
    ) {
      return;
    }
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant" || last.error || !last.content.trim()) {
      return;
    }

    const launchTailOrDone = (targetMsg: ChatMessage, tailText: string) => {
      const cleanedTail = tailText.trim();
      if (!cleanedTail) {
        resetEarlySpeechState();
        if (voiceLoopRef.current) {
          startSingleVoiceTurn(true);
        }
        return;
      }
      earlySpeechRef.current.tailQueued = true;
      earlySpeechRef.current.segmentActive = true;
      void playSpeechForMessage(
        targetMsg,
        () => {
          if (earlySpeechRef.current.msgId === targetMsg.id) {
            resetEarlySpeechState();
          }
          if (voiceLoopRef.current) {
            startSingleVoiceTurn(true);
          }
        },
        { overrideText: cleanedTail, isContinuation: true }
      );
    };

    // Case 1: Assistant message is actively streaming — fire sentence 1 immediately!
    if (isStreaming || last.isStreaming) {
      if (
        earlySpeechRef.current.msgId !== last.id &&
        lastSpokenAssistantIdRef.current !== last.id
      ) {
        const opening = extractFirstCompleteSentence(last.content, 24, 220);
        if (opening) {
          lastSpokenAssistantIdRef.current = last.id;
          earlySpeechRef.current = {
            msgId: last.id,
            spokenUpTo: opening.endIndex,
            segmentActive: true,
            streamEnded: false,
            pendingTail: null,
            tailQueued: false,
          };
          void playSpeechForMessage(
            last,
            () => {
              const state = earlySpeechRef.current;
              if (state.msgId !== last.id) return;
              if (state.pendingTail !== null) {
                const queuedTail = state.pendingTail;
                state.pendingTail = null;
                launchTailOrDone(last, queuedTail);
                return;
              }
              state.segmentActive = false;
              if (state.streamEnded && !state.tailQueued) {
                resetEarlySpeechState();
                if (voiceLoopRef.current) {
                  startSingleVoiceTurn(true);
                }
              }
            },
            { overrideText: opening.sentence, isContinuation: true }
          );
        }
      }
      return;
    }

    // Case 2: Stream completed — if we started early, flush the remaining tail once
    if (earlySpeechRef.current.msgId === last.id) {
      earlySpeechRef.current.streamEnded = true;
      if (!earlySpeechRef.current.tailQueued) {
        const remaining = last.content.slice(earlySpeechRef.current.spokenUpTo).trim();
        if (!remaining) {
          earlySpeechRef.current.tailQueued = true;
          if (!earlySpeechRef.current.segmentActive) {
            resetEarlySpeechState();
            if (voiceLoopRef.current) {
              startSingleVoiceTurn(true);
            }
          }
        } else if (earlySpeechRef.current.segmentActive) {
          earlySpeechRef.current.pendingTail = remaining;
        } else {
          launchTailOrDone(last, remaining);
        }
      }
      return;
    }

    // Case 3: Short reply that finished before sentence-1 trigger fired
    if (lastSpokenAssistantIdRef.current !== last.id) {
      lastSpokenAssistantIdRef.current = last.id;
      void playSpeechForMessage(last, () => {
        if (voiceLoopRef.current) {
          startSingleVoiceTurn(true);
        }
      });
    }
  }, [activeConversationId, voiceConversationMode, voiceSettings.autoSpeakReplies, voiceSettings.muted, isStreaming, messages, resetEarlySpeechState]);

  const PERMANENT_CMD_ID = "aether-permanent-command-chat";
  const { activeConversationsList, archivedConversationsList } = useMemo(() => {
    const active = conversations
      .filter((c) => !c.archived && (c.id === PERMANENT_CMD_ID || c.messages.length > 0))
      .sort((a, b) => {
        if (a.id === PERMANENT_CMD_ID) return -1;
        if (b.id === PERMANENT_CMD_ID) return 1;
        const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
        if (pinDiff !== 0) return pinDiff;
        return b.updatedAt - a.updatedAt;
      });
    const archived = conversations
      .filter((c) => Boolean(c.archived) && c.id !== PERMANENT_CMD_ID && c.messages.length > 0)
      .sort((a, b) => b.updatedAt - a.updatedAt);

    return {
      activeConversationsList: active,
      archivedConversationsList: archived,
    };
  }, [conversations]);

  const recentSearchFiles = useMemo(() => {
    const items: Array<{
      id: string;
      name: string;
      kind: "image" | "file";
      previewUrl?: string;
      convId?: string;
    }> = [];
    for (const lib of libraryItems.slice(0, 10)) {
      items.push({
        id: lib.id,
        name: lib.name,
        kind: lib.kind === "image" ? "image" : "file",
        previewUrl: lib.dataUrl,
      });
    }
    for (const conv of conversations) {
      for (const msg of conv.messages) {
        if (!msg.attachments) continue;
        for (const att of msg.attachments) {
          if (items.length >= 12) break;
          items.push({
            id: att.id,
            name: att.name,
            kind: att.kind === "image" ? "image" : "file",
            previewUrl: att.previewUrl,
            convId: conv.id,
          });
        }
      }
    }
    return items.slice(0, 12);
  }, [libraryItems, conversations]);

  const searchMatches = useMemo(() => {
    const q = searchOverlayQuery.trim().toLowerCase();
    if (!q) {
      return {
        chats: [] as Array<{ conv: ChatConversation; snippet: string }>,
        images: [] as LibraryItem[],
        documents: [] as Array<{ id: string; title: string; snippet: string; convId?: string }>,
        projects: [] as ChatProject[],
      };
    }

    const chats: Array<{ conv: ChatConversation; snippet: string }> = [];
    for (const conv of conversations) {
      const titleHit = conv.title.toLowerCase().includes(q);
      const matchingMsg = conv.messages.find((m) =>
        m.content.toLowerCase().includes(q)
      );
      if (titleHit || matchingMsg) {
        const snippetSource =
          matchingMsg?.content ||
          conv.messages[conv.messages.length - 1]?.content ||
          "Empty conversation";
        chats.push({
          conv,
          snippet: snippetSource.replace(/\s+/g, " ").trim().slice(0, 110),
        });
      }
    }

    const images = libraryItems.filter(
      (i) =>
        i.kind === "image" &&
        (i.name.toLowerCase().includes(q) ||
          (i.prompt ?? "").toLowerCase().includes(q))
    );

    const documents: Array<{ id: string; title: string; snippet: string; convId?: string }> = [];
    for (const lib of libraryItems) {
      if (lib.kind !== "image" && lib.name.toLowerCase().includes(q)) {
        documents.push({
          id: lib.id,
          title: lib.name,
          snippet: `${lib.mimeType || "Document"} · Library`,
        });
      }
    }
    for (const note of memoryPrefs.notes) {
      if (note.toLowerCase().includes(q)) {
        documents.push({
          id: `mem-${note.slice(0, 16)}`,
          title: "Saved Memory",
          snippet: note,
        });
      }
    }

    const projects = chatProjects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.instructions.toLowerCase().includes(q)
    );

    return { chats, images, documents, projects };
  }, [searchOverlayQuery, conversations, libraryItems, memoryPrefs.notes, chatProjects]);

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
    setHoldingConvId(null);
  };

  const openChatContextMenuAt = (convId: string, clientX: number, clientY: number) => {
    const menuWidth = 248;
    const menuHeight = 296;
    const vw = typeof window !== "undefined" ? window.innerWidth : 390;
    const vh = typeof window !== "undefined" ? window.innerHeight : 844;
    const x = Math.max(12, Math.min(vw - menuWidth - 12, clientX - 24));
    const y = Math.max(64, Math.min(vh - menuHeight - 16, clientY));
    setConfirmDeleteConvId(null);
    setChatContextMenu({ convId, x, y, subview: "main" });
  };

  const openMessageContextMenuAt = useCallback(
    (msg: ChatMessage, clientX: number, clientY: number) => {
      const menuWidth = 248;
      const menuHeight = 260;
      const vw = typeof window !== "undefined" ? window.innerWidth : 390;
      const vh = typeof window !== "undefined" ? window.innerHeight : 844;
      const x = Math.max(12, Math.min(vw - menuWidth - 12, clientX - 100));
      const y = Math.max(168, Math.min(vh - menuHeight - 16, clientY - 40));
      setMessageContextMenu({ msg, x, y });
    },
    []
  );

  const generatedGallery = useMemo<GeneratedImageArtifact[]>(
    () =>
      libraryItems
        .filter((i) => i.source === "generated-image" && i.dataUrl)
        .map((i) => ({
          id: i.id,
          prompt: i.prompt || i.name,
          dataUrl: i.dataUrl!,
          mimeType: i.mimeType,
          aspectRatio: "1:1",
          createdAt: i.createdAt,
        })),
    [libraryItems]
  );

  const handleCopy = useCallback(async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Ignore clipboard failure
    }
  }, []);

  const handleCopyCode = useCallback(async (key: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCodeKey(key);
      setTimeout(() => setCopiedCodeKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      // Ignore clipboard failure
    }
  }, []);

  const playSpeechForMessage = async (
    msg: ChatMessage,
    onDoneCallback?: () => void,
    options?: { overrideText?: string; isContinuation?: boolean }
  ) => {
    if (!options?.isContinuation && playbackIdsRef.current.loadingTtsId === msg.id) return;
    if (options?.isContinuation) {
      voiceAudioController.stop(false);
    } else {
      stopVoicePlayback();
    }
    if (msg.error) {
      onDoneCallback?.();
      return;
    }
    const speakText = (options?.overrideText ?? msg.content).trim();
    if (!speakText) {
      onDoneCallback?.();
      return;
    }

    const cleanedPreview = speakText
      .replace(/```[\s\S]*?```/g, " [code block] ")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[*_#>~]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    const profile = getActiveVoiceProfile(voiceSettings);
    setLoadingTtsId(msg.id);
    setSpeechProgress({ msgId: msg.id, ratio: 0, spokenSnippet: "" });
    onActivityChange("speaking");

    await voiceAudioController.play({
      text: speakText,
      profile,
      provider: voiceSettings.provider,
      muted: voiceSettings.muted,
      streamingTts: voiceSettings.streamingTts,
      onStatusChange: (status) => {
        setPlaybackStatus(status);
        if (status === "playing") {
          setLoadingTtsId(null);
          setSpeakingId(msg.id);
        } else if (status === "paused") {
          setLoadingTtsId(null);
          setSpeakingId(msg.id);
        } else if (status === "idle") {
          setLoadingTtsId(null);
          setSpeakingId(null);
          setSpeechProgress(null);
        }
      },
      onProgress: ({ ratio, spokenCharIndex }) => {
        const end = Math.min(cleanedPreview.length, spokenCharIndex + 40);
        const start = Math.max(0, end - 80);
        const snippet = cleanedPreview.slice(start, Math.max(start, spokenCharIndex)).trim();
        setSpeechProgress({
          msgId: msg.id,
          ratio,
          spokenSnippet: snippet,
        });
      },
      onAmplitude: onSpeechAmplitude,
      onProviderUsed: (providerLabel) => {
        if (/browser-speech|fallback|device/i.test(providerLabel)) {
          setVoiceBanner(`Voice: ${providerLabel} (fallback — voices may sound similar)`);
          setTimeout(() => setVoiceBanner(null), 4800);
        } else {
          setVoiceBanner(`Voice: ${profile.name} · ${providerLabel}`);
          setTimeout(() => setVoiceBanner(null), 2600);
        }
      },
      onWarning: (warningMsg) => {
        setVoiceBanner(warningMsg);
        setTimeout(() => setVoiceBanner(null), 4800);
      },
      onError: (errMsg) => {
        setVoiceBanner(errMsg);
        setTimeout(() => setVoiceBanner(null), 3200);
      },
      onDone: () => {
        setSpeakingId(null);
        setLoadingTtsId(null);
        setPlaybackStatus("idle");
        setSpeechProgress(null);
        onSpeechAmplitude(0);
        if (!isStreaming) onActivityChange("idle");
        onDoneCallback?.();
      },
    });
  };

  const playbackIdsRef = useRef({ speakingId, loadingTtsId });
  playbackIdsRef.current = { speakingId, loadingTtsId };
  const playSpeechRef = useRef(playSpeechForMessage);
  playSpeechRef.current = playSpeechForMessage;

  const handleToggleVoicePlayback = useCallback(
    async (msg: ChatMessage) => {
      const { speakingId: sId, loadingTtsId: lId } = playbackIdsRef.current;
      if (sId === msg.id || lId === msg.id) {
        stopVoicePlayback();
        return;
      }
      voiceAudioController.unlock(false);
      await playSpeechRef.current(msg);
    },
    [stopVoicePlayback]
  );

  const handleCaptureScreen = async () => {
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        setVoiceBanner("Screen capture is not supported in this browser.");
        setTimeout(() => setVoiceBanner(null), 2800);
        return;
      }
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const video = document.createElement("video");
      video.srcObject = stream;
      await video.play();

      const canvas = document.createElement("canvas");
      canvas.width = Math.min(1600, video.videoWidth || 1280);
      canvas.height = Math.round(
        (canvas.width / Math.max(1, video.videoWidth || 1280)) *
          (video.videoHeight || 720)
      );
      const ctx = canvas.getContext("2d");
      ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
      for (const track of stream.getTracks()) track.stop();

      const dataUrl = canvas.toDataURL("image/png");
      const attId = `scr-${Date.now()}`;
      setAttachments((prev) => [
        ...prev,
        {
          id: attId,
          name: `screen-${new Date().toLocaleTimeString()}.png`,
          mimeType: "image/png",
          kind: "image",
          previewUrl: dataUrl,
          dataBase64: dataUrl.split(",")[1] ?? "",
          sizeBytes: Math.round((dataUrl.length * 3) / 4),
        },
      ]);
      onSaveLibraryItem({
        id: `lib-${attId}`,
        name: `Screen Capture (${new Date().toLocaleTimeString()})`,
        kind: "image",
        mimeType: "image/png",
        sizeBytes: Math.round((dataUrl.length * 3) / 4),
        dataUrl,
        source: "screen",
        createdAt: Date.now(),
      });
      setWorkspaceTab("chat");
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setPermissionModal({
          open: true,
          kind: "screen",
          deniedHelp: true,
          onAllowed: () => {
            setPermissionModal(null);
            void handleCaptureScreen();
          },
        });
      }
    }
  };

  const handleShare = useCallback(async (msg: ChatMessage) => {
    const roleLabel = msg.role === "user" ? "User" : "AERIS";
    if (navigator.share) {
      try {
        await navigator.share({
          title: `AERIS – ${roleLabel}`,
          text: msg.content,
        });
        return;
      } catch {
        // Fallback to modal
      }
    }
    setShareTarget({ text: msg.content, roleLabel });
  }, []);

  const handleStartEdit = useCallback((msgId: string) => {
    setEditingMsgId(msgId);
  }, []);

  const handleCancelEdit = useCallback(() => {
    setEditingMsgId(null);
  }, []);

  const handleSaveEdit = useCallback(
    (
      msgId: string,
      nextText: string,
      options: { deepThinking: boolean; webSearch: boolean }
    ) => {
      setEditingMsgId(null);
      onEditAndResendMessage(msgId, nextText, options);
    },
    [onEditAndResendMessage]
  );

  const handleToggleDislikePicker = useCallback((msgId: string) => {
    setDislikeTargetId((prev) => (prev === msgId ? null : msgId));
  }, []);

  const handleCloseDislikePicker = useCallback(() => {
    setDislikeTargetId(null);
  }, []);

  const handleOpenIntegrations = useCallback(() => {
    setWorkspaceTab("integrations");
  }, []);

  const handleSelectText = useCallback((m: ChatMessage) => {
    setSelectTextModal(m.content);
  }, []);

  const handleOpenIdeWorkspace = useCallback((projectId?: string) => {
    if (projectId) setIdeInitialProjectId(projectId);
    setWorkspaceTab("ide");
  }, []);

  const showTransientBanner = useCallback((text: string, durationMs = 2800) => {
    if (voiceBannerTimerRef.current !== null) {
      window.clearTimeout(voiceBannerTimerRef.current);
    }
    setVoiceBanner(text);
    voiceBannerTimerRef.current = window.setTimeout(() => {
      voiceBannerTimerRef.current = null;
      setVoiceBanner(null);
    }, durationMs);
  }, []);

  const activeVoiceLabel = useMemo(
    () => getActiveVoiceProfile(voiceSettings).name,
    [voiceSettings]
  );

  const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024; // 20 MB

  const detectAttachmentCategory = (
    file: File
  ): { kind: ChatAttachment["kind"]; mode: "base64" | "text"; valid: boolean; reason?: string } => {
    const lower = file.name.toLowerCase();
    const mime = (file.type || "").toLowerCase();

    if (file.size > MAX_ATTACHMENT_BYTES) {
      return {
        kind: "file",
        mode: "base64",
        valid: false,
        reason: `Exceeds 20 MB limit (${(file.size / (1024 * 1024)).toFixed(1)} MB)`,
      };
    }

    if (
      mime.startsWith("image/") ||
      /\.(png|jpe?g|webp|gif|bmp|svg)$/.test(lower)
    ) {
      return { kind: "image", mode: "base64", valid: true };
    }
    if (
      mime.startsWith("audio/") ||
      /\.(mp3|wav|m4a|ogg|aac|flac|opus)$/.test(lower)
    ) {
      return { kind: "audio", mode: "base64", valid: true };
    }
    if (
      mime.startsWith("video/") ||
      /\.(mp4|webm|mov|mkv|avi|m4v)$/.test(lower)
    ) {
      return { kind: "video", mode: "base64", valid: true };
    }
    if (mime === "application/pdf" || lower.endsWith(".pdf")) {
      return { kind: "file", mode: "base64", valid: true };
    }
    if (
      mime.startsWith("text/") ||
      mime === "application/json" ||
      mime === "application/xml" ||
      /\.(txt|md|csv|json|xml|yaml|yml|log|html?|css|js|ts|tsx|jsx|py|sql|sh)$/.test(lower)
    ) {
      return { kind: "file", mode: "text", valid: true };
    }

    return {
      kind: "file",
      mode: "text",
      valid: false,
      reason: "Unsupported format. Supported: Images, Audio, Video, PDF, and Text/Docs.",
    };
  };

  const readSingleAttachmentFile = async (file: File, existingId?: string) => {
    const id = existingId || `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const info = detectAttachmentCategory(file);

    if (!info.valid) {
      failedFilesRef.current[id] = file;
      const errEntry: ChatAttachment = {
        id,
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        kind: info.kind,
        sizeBytes: file.size,
        uploadStatus: "error",
        uploadProgress: 0,
        uploadError: info.reason || "Invalid file",
      };
      setAttachments((prev) =>
        existingId ? prev.map((a) => (a.id === id ? errEntry : a)) : [...prev, errEntry]
      );
      return;
    }

    const pendingEntry: ChatAttachment = {
      id,
      name: file.name,
      mimeType: file.type || (info.kind === "file" && file.name.endsWith(".pdf") ? "application/pdf" : "text/plain"),
      kind: info.kind,
      sizeBytes: file.size,
      uploadStatus: "reading",
      uploadProgress: 8,
    };

    setAttachments((prev) =>
      existingId ? prev.map((a) => (a.id === id ? pendingEntry : a)) : [...prev, pendingEntry]
    );

    try {
      if (info.mode === "base64") {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onprogress = (ev) => {
            if (ev.lengthComputable && ev.total > 0) {
              const pct = Math.min(95, Math.round((ev.loaded / ev.total) * 100));
              setAttachments((prev) =>
                prev.map((a) => (a.id === id ? { ...a, uploadProgress: pct } : a))
              );
            }
          };
          reader.onload = () => resolve(String(reader.result ?? ""));
          reader.onerror = () => reject(new Error("Could not read media file."));
          reader.readAsDataURL(file);
        });

        const base64 = dataUrl.split(",")[1] ?? "";
        const readyEntry: ChatAttachment = {
          id,
          name: file.name,
          mimeType: file.type || (info.kind === "image" ? "image/png" : info.kind === "audio" ? "audio/mpeg" : info.kind === "video" ? "video/mp4" : "application/pdf"),
          kind: info.kind,
          previewUrl: dataUrl,
          dataBase64: base64,
          sizeBytes: file.size,
          uploadStatus: "ready",
          uploadProgress: 100,
        };
        delete failedFilesRef.current[id];
        setAttachments((prev) => prev.map((a) => (a.id === id ? readyEntry : a)));

        if (info.kind === "image" || readyEntry.mimeType === "application/pdf") {
          onSaveLibraryItem({
            id: `lib-${id}`,
            name: file.name,
            kind: info.kind === "image" ? "image" : "document",
            mimeType: readyEntry.mimeType,
            sizeBytes: file.size,
            dataUrl,
            source: "upload",
            createdAt: Date.now(),
          });
        }
      } else {
        const textContent = await file.text();
        const readyEntry: ChatAttachment = {
          id,
          name: file.name,
          mimeType: file.type || "text/plain",
          kind: "file",
          textContent,
          sizeBytes: file.size,
          uploadStatus: "ready",
          uploadProgress: 100,
        };
        delete failedFilesRef.current[id];
        setAttachments((prev) => prev.map((a) => (a.id === id ? readyEntry : a)));
        onSaveLibraryItem({
          id: `lib-${id}`,
          name: file.name,
          kind: "document",
          mimeType: readyEntry.mimeType,
          sizeBytes: file.size,
          textContent: textContent.slice(0, 120000),
          source: "upload",
          createdAt: Date.now(),
        });
      }
    } catch (err) {
      failedFilesRef.current[id] = file;
      const errMsg = err instanceof Error ? err.message : "File read failed.";
      setAttachments((prev) =>
        prev.map((a) =>
          a.id === id
            ? {
                ...a,
                uploadStatus: "error",
                uploadProgress: 0,
                uploadError: errMsg,
              }
            : a
        )
      );
    }
  };

  const handlePhotoFiles = async (fileList: FileList | null) => {
    if (!fileList) return;
    for (const file of Array.from(fileList)) {
      if (!file.type.startsWith("image/") && !/\.(png|jpe?g|webp|gif)$/i.test(file.name)) {
        continue;
      }
      await readSingleAttachmentFile(file);
    }
  };

  const handleGenericFiles = async (fileList: FileList | null) => {
    if (!fileList) return;
    for (const file of Array.from(fileList)) {
      await readSingleAttachmentFile(file);
    }
  };

  const handleRetryAttachment = (attId: string) => {
    const file = failedFilesRef.current[attId];
    if (!file) return;
    void readSingleAttachmentFile(file, attId);
  };

  const dispatchMessage = async (textToSend: string, atts: ChatAttachment[]) => {
    const trimmed = textToSend.trim();
    if ((!trimmed && atts.length === 0) || isStreaming) return;
    // Interrupt any currently speaking assistant audio immediately on a new user turn
    stopVoicePlayback();

    const now = Date.now();
    if (
      atts.length === 0 &&
      trimmed &&
      lastDispatchedRef.current.text === trimmed &&
      now - lastDispatchedRef.current.at < 1200
    ) {
      return;
    }
    lastDispatchedRef.current = { text: trimmed, at: now };

    // Handle explicit confirmation / cancellation for a pending destructive or sensitive action
    if (atts.length === 0 && trimmed && pendingAppCommand && onExecuteAppCommand) {
      if (commandInFlightRef.current) return;
      const reply = parseConfirmationReply(trimmed);
      if (reply === "confirm") {
        commandInFlightRef.current = true;
        try {
          const pending = pendingAppCommand;
          setPendingAppCommand(null);
          const res = await onExecuteAppCommand(pending.command, pending.lang, {
            setDeepThinking,
          });
          if (onAppendCommandResult) {
            onAppendCommandResult({
              commandText: trimmed,
              actionLabel: res.actionLabel || (res.ok ? "Command executed" : "Command failed"),
              status: res.ok ? "executed" : "failed",
              message: res.message,
            });
          } else if (pending.command.type !== "clear_all_chats" || !res.ok) {
            onAppendCommandMessage?.(trimmed, res.message);
          }
          showTransientBanner(
            res.ok ? (res.actionLabel || res.message) : `Failed: ${res.actionLabel || res.message}`,
            2800
          );
        } finally {
          commandInFlightRef.current = false;
        }
        return;
      }
      if (reply === "cancel") {
        const pending = pendingAppCommand;
        setPendingAppCommand(null);
        const cancelledText =
          pending.lang === "hi"
            ? "ठीक है, यह क्रिया रद्द कर दी गई है।"
            : pending.lang === "hinglish"
            ? "Theek hai, action cancel kar diya."
            : "Okay, action cancelled.";
        if (onAppendCommandResult) {
          onAppendCommandResult({
            commandText: trimmed,
            actionLabel: "Cancelled",
            status: "cancelled",
            message: cancelledText,
          });
        } else {
          onAppendCommandMessage?.(trimmed, cancelledText);
        }
        showTransientBanner(cancelledText, 2200);
        return;
      }
      setPendingAppCommand(null);
    }

    // Centralized natural-language app command router (Hindi, English, Hinglish)
    if (atts.length === 0 && trimmed && onExecuteAppCommand) {
      const routed = routeAppCommand(trimmed, getAppControlContext?.());
      if (routed.kind === "clarify") {
        if (onAppendCommandResult) {
          onAppendCommandResult({
            commandText: trimmed,
            actionLabel: "Clarification needed",
            status: "clarify",
            message: routed.question,
          });
        } else {
          onAppendCommandMessage?.(trimmed, routed.question);
        }
        showTransientBanner(routed.question, 3600);
        return;
      }
      if (routed.kind === "command") {
        if (routed.requiresConfirmation && routed.confirmPrompt) {
          setPendingAppCommand({
            command: routed.command,
            lang: routed.lang,
            rawText: trimmed,
            prompt: routed.confirmPrompt,
          });
          if (onAppendCommandResult) {
            onAppendCommandResult({
              commandText: trimmed,
              actionLabel: "Confirmation required",
              status: "needs_confirmation",
              message: routed.confirmPrompt,
            });
          } else {
            onAppendCommandMessage?.(trimmed, routed.confirmPrompt);
          }
          return;
        }
        if (commandInFlightRef.current) return;
        commandInFlightRef.current = true;
        try {
          const res = await onExecuteAppCommand(routed.command, routed.lang, {
            setDeepThinking,
          });
          if (onAppendCommandResult) {
            onAppendCommandResult({
              commandText: trimmed,
              actionLabel: res.actionLabel || (res.ok ? "Command executed" : "Command failed"),
              status: res.ok ? "executed" : "failed",
              message: res.message,
            });
          } else {
            onAppendCommandMessage?.(trimmed, res.message);
          }
          const bannerText = res.actionLabel || res.message.split("\n")[0];
          showTransientBanner(res.ok ? bannerText : `Failed: ${bannerText}`, 2800);
        } finally {
          commandInFlightRef.current = false;
        }
        return;
      }
    }

    const classified = atts.length === 0 ? classifyVoiceCommand(trimmed) : null;
    if (classified && trimmed.split(/\s+/).length <= 6) {
      if (classified.kind === "spatial" && onAerisVoiceCommand) {
        onAerisVoiceCommand(classified.command);
        const label = classified.command.replace(/_/g, " ");
        onAppendCommandResult?.({
          commandText: trimmed,
          actionLabel: `AERIS: ${label}`,
          status: "executed",
          message: `Executed "${label}".`,
        });
        showTransientBanner(`AERIS: Executed "${label}"`, 2400);
        return;
      }
      if (classified.kind === "app" && onAppVoiceCommand) {
        onAppVoiceCommand(classified.command, trimmed);
        const label = classified.command.replace(/_/g, " ");
        onAppendCommandResult?.({
          commandText: trimmed,
          actionLabel: label,
          status: "executed",
          message: `Executed "${label}".`,
        });
        showTransientBanner(`Executed "${label}"`, 2400);
        return;
      }
    }

    if (trimmed.toLowerCase().startsWith("/image ") && atts.length === 0) {
      const prompt = trimmed.slice(7).trim();
      if (prompt) {
        await onGenerateInlineImage(prompt);
        return;
      }
    }

    if (imageGenMode && atts.length === 0 && trimmed) {
      await onGenerateInlineImage(trimmed);
      return;
    }

    if (!voiceSettings.muted && voiceSettings.autoSpeakReplies) {
      voiceAudioController.unlock(true);
    }

    if (atts.length === 0 && trimmed) {
      const addressed = detectAddressedCompanion(trimmed);
      if (addressed && addressed !== activeCompanion) {
        onChangeCompanion(addressed);
      }
    }

    await onSendMessage(
      trimmed || "Analyze the attached content.",
      atts,
      { deepThinking, webSearch: effectiveWebSearch }
    );
  };

  const startMediaRecorderFallback = (autoSubmitTranscript: boolean) => {
    micCancelledRef.current = false;
    navigator.mediaDevices
      ?.getUserMedia({ audio: true })
      .then((stream) => {
        mediaStreamRef.current = stream;
        startMicAmplitudeMeter(stream);
        const recorder = new MediaRecorder(stream);
        const chunks: BlobPart[] = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };
        recorder.onstop = async () => {
          for (const t of stream.getTracks()) t.stop();
          mediaStreamRef.current = null;
          if (micCancelledRef.current) {
            micCancelledRef.current = false;
            setRecording(false);
            setMicPaused(false);
            setVoiceBanner(null);
            if (!isStreaming) onActivityChange("idle");
            return;
          }
          const blob = new Blob(chunks, {
            type: recorder.mimeType || "audio/webm",
          });
          setVoiceBanner("Transcribing audio (English / Hindi auto-detect)...");
          try {
            const dataUrl = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result ?? ""));
              reader.readAsDataURL(blob);
            });
            const profLang = voiceSettings.profiles[voiceSettings.activeVoice].language;
            const resp = await fetch("/api/transcribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                audioBase64: dataUrl.split(",")[1] ?? "",
                mimeType: blob.type || "audio/webm",
                language: profLang,
              }),
            });
            if (resp.ok) {
              const data = (await resp.json()) as { text?: string };
              const spoken = data.text?.trim() ?? "";
              if (spoken) {
                const routedVoice = onExecuteAppCommand
                  ? routeAppCommand(spoken, getAppControlContext?.())
                  : null;
                if (routedVoice && routedVoice.kind !== "none") {
                  await dispatchMessage(spoken, []);
                } else {
                  const classified = classifyVoiceCommand(spoken);
                  if (classified && spoken.split(/\s+/).length <= 6) {
                    if (classified.kind === "spatial" && onAerisVoiceCommand) {
                      onAerisVoiceCommand(classified.command);
                    } else if (classified.kind === "app" && onAppVoiceCommand) {
                      onAppVoiceCommand(classified.command, spoken);
                    } else if (autoSubmitTranscript) {
                      await dispatchMessage(spoken, []);
                    } else {
                      setInput((prev) =>
                        prev ? `${prev.replace(/\s+$/, "")} ${spoken}` : spoken
                      );
                    }
                  } else if (autoSubmitTranscript) {
                    await dispatchMessage(spoken, []);
                  } else {
                    setInput((prev) =>
                      prev ? `${prev.replace(/\s+$/, "")} ${spoken}` : spoken
                    );
                  }
                }
              }
            } else {
              const errData = (await resp.json().catch(() => ({}))) as { error?: string };
              setVoiceBanner(errData.error || "Transcription unavailable — type your message instead.");
              setTimeout(() => setVoiceBanner(null), 3200);
              return;
            }
          } finally {
            setRecording(false);
            setMicPaused(false);
            if (!isStreaming) onActivityChange("idle");
          }
          setVoiceBanner(null);
        };
        mediaRecorderRef.current = recorder;
        recorder.start();
        setRecording(true);
        setMicPaused(false);
        setVoiceBanner("Recording voice — tap Stop to transcribe or Cancel to discard");
        onActivityChange("listening");
      })
      .catch(() => {
        setVoiceConversationMode(false);
        setRecording(false);
        setPermissionModal({
          open: true,
          kind: "microphone",
          deniedHelp: true,
          onAllowed: () => {
            setPermissionModal(null);
            startSingleVoiceTurn(autoSubmitTranscript);
          },
        });
      })
      .finally(() => {
        isStartingMicRef.current = false;
      });
  };

  // Concurrent-typing-safe SpeechRecognition: NEVER overwrites user-typed text!
  const startSingleVoiceTurn = (autoSubmitTranscript: boolean) => {
    if (isStartingMicRef.current) return;
    isStartingMicRef.current = true;
    stopVoicePlayback();
    stopActiveMicEngine();
    micCancelledRef.current = false;

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.continuous = !autoSubmitTranscript;
        rec.interimResults = true;
        const profLang = voiceSettings.profiles[voiceSettings.activeVoice].language;
        rec.lang =
          profLang && profLang !== "auto"
            ? profLang
            : userProfile.preferredLanguage && userProfile.preferredLanguage !== "auto"
            ? userProfile.preferredLanguage
            : "en-IN";
        finalizedIndexRef.current = 0;
        let autoTurnTranscript = "";
        let voiceEndDispatched = false;

        rec.onresult = (event) => {
          let newFinal = "";
          let interim = "";

          for (let i = finalizedIndexRef.current; i < event.results.length; i++) {
            const resItem = event.results[i];
            const piece = resItem?.[0]?.transcript ?? "";
            if (resItem?.isFinal) {
              newFinal += piece + " ";
              finalizedIndexRef.current = i + 1;
            } else {
              interim += piece;
            }
          }

          const cleanFinal = newFinal.trim();
          const cleanInterim = interim.trim();

          if (autoSubmitTranscript) {
            if (cleanFinal) {
              autoTurnTranscript = `${autoTurnTranscript} ${cleanFinal}`.trim();
            }
            setInterimTranscript(cleanInterim || autoTurnTranscript);
          } else {
            // Functional state append preserves any concurrent manual edits in <textarea>!
            if (cleanFinal) {
              const routedLive = onExecuteAppCommand
                ? routeAppCommand(cleanFinal, getAppControlContext?.())
                : null;
              if (routedLive && routedLive.kind !== "none") {
                void dispatchMessage(cleanFinal, []);
              } else {
                const classified = classifyVoiceCommand(cleanFinal);
                if (classified && cleanFinal.split(/\s+/).length <= 6) {
                  if (classified.kind === "spatial" && onAerisVoiceCommand) {
                    onAerisVoiceCommand(classified.command);
                    setVoiceBanner(`AERIS: ${classified.command.replace(/_/g, " ")}`);
                  } else if (classified.kind === "app" && onAppVoiceCommand) {
                    onAppVoiceCommand(classified.command, cleanFinal);
                    setVoiceBanner(`Command: ${classified.command.replace(/_/g, " ")}`);
                  } else {
                    setInput((prev) =>
                      prev ? `${prev.replace(/\s+$/, "")} ${cleanFinal}` : cleanFinal
                    );
                  }
                } else {
                  setInput((prev) =>
                    prev ? `${prev.replace(/\s+$/, "")} ${cleanFinal}` : cleanFinal
                  );
                }
              }
            }
            setInterimTranscript(cleanInterim);
          }
        };

        rec.onerror = (ev) => {
          const errCode = ev.error || "";
          if (errCode === "not-allowed" || errCode === "service-not-allowed") {
            stopActiveMicEngine();
            startMediaRecorderFallback(autoSubmitTranscript);
            return;
          }
          setRecording(false);
          setInterimTranscript("");
          setVoiceBanner(null);
          if (!isStreaming) onActivityChange("idle");
        };

        rec.onend = () => {
          const wasCancelled = micCancelledRef.current;
          micCancelledRef.current = false;
          recognitionRef.current = null;
          setRecording(false);
          setMicPaused(false);
          setInterimTranscript("");
          setVoiceBanner(null);
          if (!isStreaming) onActivityChange("idle");
          if (
            !wasCancelled &&
            !voiceEndDispatched &&
            autoSubmitTranscript &&
            autoTurnTranscript.trim()
          ) {
            voiceEndDispatched = true;
            void dispatchMessage(autoTurnTranscript.trim(), []);
          }
        };

        recognitionRef.current = rec;
        rec.start();
        setRecording(true);
        setMicPaused(false);
        setVoiceBanner(
          autoSubmitTranscript
            ? "Voice mode active — speak naturally"
            : "Dictating — you can also type while speaking"
        );
        onActivityChange("listening");
        isStartingMicRef.current = false;
        return;
      } catch {
        // Fallback below
      }
    }

    // Real native Android SpeechRecognizer fallback for Android APK WebView
    if (isNativeAndroidSttAvailable()) {
      const profLang = voiceSettings.profiles[voiceSettings.activeVoice].language;
      const lang =
        profLang && profLang !== "auto"
          ? profLang
          : userProfile.preferredLanguage && userProfile.preferredLanguage !== "auto"
          ? userProfile.preferredLanguage
          : "en-IN";
      let nativeFinalTranscript = "";
      let nativeDispatched = false;
      const handle = startNativeAndroidRecognition({
        lang,
        onReady: () => {
          setRecording(true);
          setMicPaused(false);
          setVoiceBanner(
            autoSubmitTranscript
              ? "Android mic active — speak naturally"
              : "Dictating via Android mic…"
          );
          onActivityChange("listening");
        },
        onPartial: (text) => {
          setInterimTranscript(text);
        },
        onFinal: (text) => {
          nativeFinalTranscript = text.trim();
          if (!autoSubmitTranscript && nativeFinalTranscript) {
            setInput((prev) =>
              prev ? `${prev.replace(/\s+$/, "")} ${nativeFinalTranscript}` : nativeFinalTranscript
            );
          } else {
            setInterimTranscript(nativeFinalTranscript);
          }
        },
        onError: (code) => {
          if (code === "permission_denied") {
            setVoiceBanner("Microphone permission denied. Allow mic access in Android App Info.");
          } else if (code !== "no_match") {
            setVoiceBanner(`Voice input error (${code}). Tap mic to retry.`);
          }
        },
        onEnd: () => {
          const wasCancelled = micCancelledRef.current;
          micCancelledRef.current = false;
          nativeRecRef.current = null;
          setRecording(false);
          setMicPaused(false);
          setInterimTranscript("");
          setVoiceBanner(null);
          if (!isStreaming) onActivityChange("idle");
          if (!wasCancelled && !nativeDispatched && autoSubmitTranscript && nativeFinalTranscript) {
            nativeDispatched = true;
            void dispatchMessage(nativeFinalTranscript, []);
          }
        },
      });
      if (handle) {
        nativeRecRef.current = handle;
        setRecording(true);
        setMicPaused(false);
        setVoiceBanner("Android mic starting…");
        onActivityChange("listening");
        isStartingMicRef.current = false;
        return;
      }
    }

    startMediaRecorderFallback(autoSubmitTranscript);
  };

  const toggleMicrophone = () => {
    if (recording || micPaused) {
      stopActiveMicEngine();
      if (!isStreaming) onActivityChange("idle");
      return;
    }
    requestExplicitPermission("microphone", () =>
      startSingleVoiceTurn(voiceConversationMode)
    );
  };

  const pauseOrResumeMic = () => {
    if (micPaused) {
      setMicPaused(false);
      startSingleVoiceTurn(voiceConversationMode);
    } else {
      stopActiveMicEngine();
      setMicPaused(true);
      setVoiceBanner("Dictation paused — tap Resume to continue");
    }
  };

  const toggleVoiceConversation = () => {
    if (voiceConversationMode) {
      setVoiceConversationMode(false);
      stopActiveMicEngine();
      stopVoicePlayback();
    } else {
      requestExplicitPermission("microphone", () => {
        setWorkspaceTab("chat");
        setVoiceConversationMode(true);
        startSingleVoiceTurn(true);
      });
    }
  };

  const submitMessage = () => {
    const trimmed = input.trim();
    const stillReading = attachments.some((a) => a.uploadStatus === "reading");
    const readyAttachments = attachments.filter(
      (a) => a.uploadStatus !== "error" && a.uploadStatus !== "reading"
    );
    if (
      submitLockRef.current ||
      stillReading ||
      (!trimmed && readyAttachments.length === 0) ||
      isStreaming
    ) {
      return;
    }
    submitLockRef.current = true;
    window.setTimeout(() => {
      submitLockRef.current = false;
    }, 220);
    stopVoicePlayback();
    setInput("");
    setInterimTranscript("");
    setAttachments([]);
    setPlusOpen(false);
    void dispatchMessage(trimmed, readyAttachments);
  };

  return (
    <div
      style={viewportHeight ? { height: `${viewportHeight}px` } : undefined}
      className="relative flex h-[calc(100dvh-56px)] w-full overflow-hidden bg-black text-neutral-100"
    >
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
          className="fixed inset-0 top-[56px] z-30 bg-black/70 md:hidden"
        />
      )}

      {/* Clean Monochrome Sidebar */}
      <aside
        className={`${
          sidebarOpen
            ? "fixed top-[56px] bottom-0 left-0 z-40 flex w-[min(292px,84vw)] md:static md:top-auto md:bottom-auto md:flex md:w-72"
            : "hidden"
        } flex-col border-r border-neutral-800 bg-[#09090b] shrink-0`}
      >
        {/* Top Search Trigger + Quick Nav Section */}
        <div className="shrink-0 px-3 pt-3 pb-1">
          <button
            type="button"
            data-testid="sidebar-search-btn"
            onClick={() => {
              setSearchOverlayQuery("");
              setSearchFilterTab("all");
              setSearchOverlayOpen(true);
              window.setTimeout(() => {
                searchOverlayInputRef.current?.focus();
              }, 80);
            }}
            className="flex w-full min-h-[42px] items-center gap-2.5 rounded-xl border border-neutral-800 bg-black px-3.5 py-2 text-xs text-neutral-400 hover:border-neutral-600 hover:text-neutral-200 transition-colors cursor-pointer"
          >
            <Search className="h-4 w-4 text-neutral-400 shrink-0" />
            <span>Search chats, files, projects...</span>
          </button>
        </div>

        <div
          data-testid="sidebar-quick-nav"
          className="shrink-0 border-b border-neutral-800 p-3 grid grid-cols-2 gap-2.5"
        >
          {(
            [
              { id: "images", label: "Images", icon: ImagesStackMenuIcon },
              { id: "library", label: "Library", icon: LibraryBooksMenuIcon },
              { id: "projects", label: "Project", icon: ProjectFolderMenuIcon },
              { id: "more", label: "More...", icon: ExploreGridMenuIcon },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = workspaceTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setWorkspaceTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`flex min-h-[50px] sm:min-h-[52px] items-center gap-2.5 rounded-xl border px-3 py-2.5 text-[14px] font-medium transition-all cursor-pointer touch-manipulation active:scale-[0.98] ${
                  active
                    ? "border-white/45 bg-white/[0.15] text-white shadow-[0_3px_12px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.14)]"
                    : "border-white/12 bg-[#161619] text-white hover:border-white/25 hover:bg-white/[0.09]"
                }`}
              >
                <Icon className="h-[22px] w-[22px] text-white shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Clean Chat List (includes single permanent Command History chat) */}
        <div className="flex-1 min-h-0 aether-scroll-panel px-2.5 py-2.5 space-y-0.5">
          {activeConversationsList.length === 0 && archivedConversationsList.length === 0 ? (
            <p className="px-3.5 py-2.5 text-sm text-neutral-500">No conversations yet.</p>
          ) : (
            <>
              {(showAllSidebarChats
                ? activeConversationsList
                : activeConversationsList.slice(0, 6)
              ).map((conv) => {
                const isActive =
                  conv.id === activeConversation?.id && workspaceTab === "chat";
                const isHolding = holdingConvId === conv.id;
                const linkedProj = conv.projectId
                  ? chatProjects.find((p) => p.id === conv.projectId)
                  : undefined;

                return (
                  <div
                    key={conv.id}
                    data-testid={`chat-history-item-${conv.id}`}
                    onPointerDown={(e) => {
                      if (renamingConvId === conv.id) return;
                      if ((e.target as HTMLElement)?.closest("button[data-row-action]")) return;
                      const clientX = e.clientX;
                      const clientY = e.clientY;
                      longPressOriginRef.current = { x: clientX, y: clientY };
                      longPressOpenedRef.current = false;
                      setHoldingConvId(conv.id);
                      longPressTimerRef.current = window.setTimeout(() => {
                        longPressOpenedRef.current = true;
                        setHoldingConvId(null);
                        openChatContextMenuAt(conv.id, clientX, clientY);
                      }, 460);
                    }}
                    onPointerMove={(e) => {
                      if (!longPressOriginRef.current) return;
                      const dist = Math.hypot(
                        e.clientX - longPressOriginRef.current.x,
                        e.clientY - longPressOriginRef.current.y
                      );
                      if (dist > 10) cancelLongPress();
                    }}
                    onPointerUp={() => cancelLongPress()}
                    onPointerCancel={() => cancelLongPress()}
                    onContextMenu={(e) => {
                      if (renamingConvId === conv.id) return;
                      e.preventDefault();
                      cancelLongPress();
                      openChatContextMenuAt(conv.id, e.clientX, e.clientY);
                    }}
                    className={`group flex items-center justify-between gap-2 rounded-lg px-3.5 py-2.5 text-[15px] leading-snug select-none transition-colors ${
                      isHolding
                        ? "bg-white/10 text-white"
                        : isActive
                        ? "text-white font-medium hover:bg-white/[0.04]"
                        : "text-neutral-200 font-normal hover:bg-white/[0.04] hover:text-white"
                    }`}
                  >
                    {renamingConvId === conv.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (renameText.trim()) {
                            onRenameConversation(conv.id, renameText.trim());
                          }
                          setRenamingConvId(null);
                        }}
                        className="flex-1"
                      >
                        <input
                          autoFocus
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          onBlur={() => {
                            if (renameText.trim()) {
                              onRenameConversation(conv.id, renameText.trim());
                            }
                            setRenamingConvId(null);
                          }}
                          className="w-full rounded-lg border border-neutral-600 bg-black px-2.5 py-1 text-sm text-white focus:outline-none"
                        />
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (longPressOpenedRef.current) {
                            longPressOpenedRef.current = false;
                            return;
                          }
                          onSelectConversation(conv.id);
                          setWorkspaceTab("chat");
                          if (typeof window !== "undefined" && window.innerWidth < 768) {
                            setSidebarOpen(false);
                          }
                        }}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {conv.id === PERMANENT_CMD_ID ? (
                            <Terminal className="h-3.5 w-3.5 text-white shrink-0" />
                          ) : (
                            <>
                              {conv.pinned && (
                                <Pin className="h-3.5 w-3.5 text-white shrink-0" />
                              )}
                              {conv.locked && (
                                <Lock className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                              )}
                            </>
                          )}
                          <span className="truncate">{conv.title}</span>
                        </div>
                        {linkedProj && (
                          <div className="mt-0.5 truncate text-[11px] text-neutral-500">
                            Project: {linkedProj.name}
                          </div>
                        )}
                      </button>
                    )}

                    {confirmDeleteConvId === conv.id ? (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          data-row-action="true"
                          onClick={() => {
                            onDeleteConversation(conv.id);
                            setConfirmDeleteConvId(null);
                          }}
                          aria-label={`Confirm delete ${conv.title}`}
                          title="Confirm delete"
                          className="rounded p-1.5 text-white hover:bg-white/15 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          data-row-action="true"
                          onClick={() => setConfirmDeleteConvId(null)}
                          aria-label="Cancel delete"
                          title="Cancel"
                          className="rounded p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-white cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      renamingConvId !== conv.id && conv.id !== PERMANENT_CMD_ID && (
                        <button
                          type="button"
                          data-row-action="true"
                          onClick={(e) => {
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            openChatContextMenuAt(conv.id, rect.right, rect.bottom + 4);
                          }}
                          aria-label={`Options for ${conv.title}`}
                          title="Conversation options"
                          className="shrink-0 rounded-lg p-1.5 text-neutral-500 opacity-80 hover:bg-white/10 hover:text-white cursor-pointer"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>
                      )
                    )}
                  </div>
                );
              })}

              {activeConversationsList.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllSidebarChats((v) => !v)}
                  className="w-full px-3.5 py-2 text-left text-[14px] text-neutral-400 hover:text-white transition-colors cursor-pointer"
                >
                  {showAllSidebarChats ? "Show less" : "See all..."}
                </button>
              )}

              {archivedConversationsList.length > 0 && (
                <div className="pt-2 mt-2 border-t border-neutral-800/80">
                  <button
                    type="button"
                    onClick={() => setShowArchivedChats((v) => !v)}
                    className="flex w-full items-center justify-between rounded-lg px-3.5 py-2 text-[13px] font-medium text-neutral-400 hover:bg-white/[0.04] hover:text-neutral-200 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Archive className="h-3.5 w-3.5" />
                      <span>Archived ({archivedConversationsList.length})</span>
                    </span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${
                        showArchivedChats ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {showArchivedChats && (
                    <div className="mt-1 space-y-0.5 pl-1">
                      {archivedConversationsList.map((conv) => (
                        <div
                          key={conv.id}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            openChatContextMenuAt(conv.id, e.clientX, e.clientY);
                          }}
                          className="flex items-center justify-between gap-1 rounded-lg px-3.5 py-2 text-[14px] text-neutral-400 hover:bg-white/[0.04] hover:text-white"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSelectConversation(conv.id);
                              setWorkspaceTab("chat");
                              setSidebarOpen(false);
                            }}
                            className="min-w-0 flex-1 truncate text-left cursor-pointer"
                          >
                            {conv.title}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Bottom Floating New Chat Pill + Cloud Backup Shortcut */}
        <div className="shrink-0 p-4 pt-2 flex items-center justify-between gap-2">
          <button
            type="button"
            data-testid="sidebar-new-chat-btn"
            onClick={() => {
              setWorkspaceTab("chat");
              onNewConversation(activeChatProjectId ?? undefined);
              setSidebarOpen(false);
            }}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-white px-5 py-2.5 text-[14px] font-semibold text-black whitespace-nowrap shrink-0 shadow-[0_6px_20px_rgba(255,255,255,0.16)] hover:bg-neutral-200 active:scale-[0.98] transition-all cursor-pointer touch-manipulation"
          >
            <SquarePen className="h-4 w-4 shrink-0 stroke-[2.2]" />
            <span className="whitespace-nowrap">New Chat</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setWorkspaceTab("datacenter");
              setSidebarOpen(false);
            }}
            title={firebaseUser ? "Cloud Sync Active" : "Cloud Sync & Backups"}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-neutral-800 bg-black px-3 py-2 text-xs text-neutral-300 hover:border-neutral-600 hover:text-white transition-colors cursor-pointer"
          >
            <Cloud className={`h-3.5 w-3.5 ${firebaseUser ? "text-emerald-400" : "text-neutral-400"}`} />
            <span>{firebaseUser ? "Synced" : "Cloud"}</span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
            className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-neutral-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden bg-black">
        {/* Module Header (shown only for workspace tools outside full-screen chat) */}
        {workspaceTab !== "chat" && (
          <div className="flex items-center justify-between gap-2 border-b border-neutral-800 bg-[#09090b] px-3 sm:px-5 py-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              {!sidebarOpen && (
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  data-testid="module-sidebar-toggle-btn"
                  aria-label="Open workspace sidebar"
                  title="Show sidebar"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#1b1b1f] text-white hover:border-white/25 hover:bg-[#25252b] transition-colors cursor-pointer"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    className="h-5 w-5"
                    aria-hidden="true"
                  >
                    <line x1="4" y1="9" x2="20" y2="9" />
                    <line x1="4" y1="15" x2="14" y2="15" />
                  </svg>
                </button>
              )}
              <h1 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                {workspaceTab === "agent"
                  ? "Coding Agent"
                  : workspaceTab === "ide"
                  ? "MASTER IDE 1.0"
                  : workspaceTab === "intelligence"
                  ? "Intelligence Lab"
                  : workspaceTab === "cognitive"
                  ? "Cognitive OS & Agents"
                  : workspaceTab === "acquisition"
                  ? "Open AI Acquisition"
                  : workspaceTab === "images"
                  ? "Images"
                  : workspaceTab === "3d-studio"
                  ? "3D Creation"
                  : workspaceTab === "creation-studio"
                  ? "Creation Studio"
                  : workspaceTab === "providers"
                  ? "Providers"
                  : workspaceTab === "library"
                  ? "Library"
                  : workspaceTab === "projects"
                  ? "Projects"
                  : workspaceTab === "models"
                  ? "AI Models & Router"
                  : workspaceTab === "datacenter"
                  ? "Data & Profile"
                  : workspaceTab === "hub"
                  ? "Workspace Hub"
                  : workspaceTab === "more"
                  ? "More Options"
                  : "Plugins & APIs"}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => setWorkspaceTab("chat")}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-neutral-700 bg-black px-3 py-1.5 text-xs font-medium text-neutral-200 hover:border-neutral-500 hover:text-white cursor-pointer shrink-0"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Chat</span>
            </button>
          </div>
        )}

        {/* Lazy-Loaded Specialized Modules */}
        {workspaceTab === "images" && (
          <Suspense fallback={<TabLoader />}>
            <ImagesStudio
              gallery={generatedGallery}
              onImageCreated={onSaveGeneratedImage}
              onDeleteGalleryItem={onDeleteLibraryItem}
              onOpenIntegrations={() => setWorkspaceTab("providers")}
              onSendTo3D={(imgDataUrl) => {
                setImageFor3D(imgDataUrl);
                setWorkspaceTab("3d-studio");
              }}
              pendingIntent={pendingCreativeIntent}
              onIntentConsumed={onConsumeCreativeIntent}
            />
          </Suspense>
        )}

        {workspaceTab === "3d-studio" && (
          <Suspense fallback={<TabLoader />}>
            <ThreeDCreationView
              initialImageDataUrl={imageFor3D}
              pendingIntent={pendingCreativeIntent}
              onIntentConsumed={onConsumeCreativeIntent}
              onOpenProviders={() => setWorkspaceTab("providers")}
            />
          </Suspense>
        )}

        {workspaceTab === "creation-studio" && (
          <Suspense fallback={<TabLoader />}>
            <CreationStudioView
              initialCategory={studioInitialCategory}
              gallery={generatedGallery}
              onImageCreated={onSaveGeneratedImage}
              onDeleteGalleryItem={onDeleteLibraryItem}
              onOpenIntegrations={() => setWorkspaceTab("integrations")}
              onOpenProviders={() => setWorkspaceTab("providers")}
              onOpenVoiceStudio={onOpenVoiceSettings}
              onOpenInIde={(projectId) => {
                setIdeInitialProjectId(projectId);
                setWorkspaceTab("ide");
              }}
              onSendTo3D={(imgDataUrl) => {
                setImageFor3D(imgDataUrl);
                setWorkspaceTab("3d-studio");
              }}
              pendingIntent={pendingCreativeIntent}
              onIntentConsumed={onConsumeCreativeIntent}
            />
          </Suspense>
        )}

        {workspaceTab === "providers" && (
          <Suspense fallback={<TabLoader />}>
            <CreativeProvidersView
              onStatusChanged={() => {
                onIntegrationsChanged();
              }}
            />
          </Suspense>
        )}

        {workspaceTab === "library" && (
          <Suspense fallback={<TabLoader />}>
            <LibraryView
              items={libraryItems}
              chatProjects={chatProjects}
              conversations={conversations}
              memoryPrefs={memoryPrefs}
              onSaveItem={onSaveLibraryItem}
              onDeleteItem={onDeleteLibraryItem}
              onAttachToChat={(item) => {
                setAttachments((prev) => [
                  ...prev,
                  {
                    id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                    name: item.name,
                    mimeType: item.mimeType,
                    kind: item.kind === "image" ? "image" : "file",
                    previewUrl: item.kind === "image" ? item.dataUrl : undefined,
                    dataBase64: item.dataUrl?.split(",")[1],
                    textContent: item.textContent,
                    sizeBytes: item.sizeBytes,
                  },
                ]);
                setWorkspaceTab("chat");
              }}
            />
          </Suspense>
        )}

        {workspaceTab === "projects" && (
          <Suspense fallback={<TabLoader />}>
            <ProjectsView
              projects={chatProjects}
              conversations={conversations}
              activeProjectId={activeChatProjectId}
              onSelectProject={onSelectChatProject}
              onCreateProject={onCreateChatProject}
              onUpdateProject={onUpdateChatProject}
              onDeleteProject={onDeleteChatProject}
              onStartChatInProject={(projectId) => {
                onSelectChatProject(projectId);
                onNewConversation(projectId);
                setWorkspaceTab("chat");
              }}
              onOpenConversation={(convId) => {
                onSelectConversation(convId);
                setWorkspaceTab("chat");
              }}
            />
          </Suspense>
        )}

        {workspaceTab === "models" && (
          <Suspense fallback={<TabLoader />}>
            <ModelsRouterView
              routerPref={modelRouterPref}
              onUpdateRouterPref={onUpdateModelRouterPref}
              onStatusChanged={() => {
                onIntegrationsChanged();
              }}
            />
          </Suspense>
        )}

        {workspaceTab === "integrations" && (
          <Suspense fallback={<TabLoader />}>
            <IntegrationsView
              onStatusChanged={() => {
                onIntegrationsChanged();
              }}
            />
          </Suspense>
        )}

        {workspaceTab === "datacenter" && (
          <Suspense fallback={<TabLoader />}>
            <DataControlCenterView
              userProfile={userProfile}
              onUpdateUserProfile={onUpdateUserProfile}
              conversations={conversations}
              onDeleteConversation={onDeleteConversation}
              onClearAllConversations={onClearAllConversations}
              memoryPrefs={memoryPrefs}
              onUpdateMemoryPrefs={onUpdateMemoryPrefs}
              feedbackEntries={feedbackEntries}
              onDeleteFeedbackEntry={onDeleteFeedbackEntry}
              onClearFeedback={onClearFeedback}
              libraryItems={libraryItems}
              onDeleteLibraryItem={onDeleteLibraryItem}
              chatProjects={chatProjects}
              voiceSettings={voiceSettings}
              tasks={tasks}
              onClearTasks={onClearTasks}
              onRestoreBackup={onRestoreBackup}
              firebaseUser={firebaseUser}
              syncStatus={syncStatus}
              onSignInGoogle={onSignInGoogle}
              onSignOutGoogle={onSignOutGoogle}
              onTriggerSync={onTriggerSync}
              onToggleAutoSync={onToggleAutoSync}
              onClearCloudBackup={onClearCloudBackup}
            />
          </Suspense>
        )}

        {workspaceTab === "intelligence" && (
          <Suspense fallback={<TabLoader />}>
            <IntelligenceLabView
              activeCompanion={activeCompanion}
              workflows={workflows}
              memoryPrefs={memoryPrefs}
              onSendPromptToChat={(promptText) => {
                setWorkspaceTab("chat");
                setInput(promptText);
              }}
              onOpenIntegrations={() => setWorkspaceTab("integrations")}
            />
          </Suspense>
        )}

        {workspaceTab === "hub" && (
          <Suspense fallback={<TabLoader />}>
            <WorkspaceHubView
              libraryItems={libraryItems}
              chatProjects={chatProjects}
              conversations={conversations}
              memoryPrefs={memoryPrefs}
              voiceSettings={voiceSettings}
              workflows={workflows}
              notifications={notifications}
              tasks={tasks}
              feedbackEntries={feedbackEntries}
              onAddTask={onAddTask}
              onToggleTaskStatus={onToggleTaskStatus}
              onDeleteTask={onDeleteTask}
              onCaptureScreenToChat={async () =>
                requestExplicitPermission("screen", () => {
                  void handleCaptureScreen();
                })
              }
              onSendKnowledgeToChat={(promptText) => {
                setWorkspaceTab("chat");
                setInput(promptText);
              }}
              onAddWorkflow={onAddWorkflow}
              onToggleWorkflow={onToggleWorkflow}
              onDeleteWorkflow={onDeleteWorkflow}
              onRunWorkflow={onRunWorkflow}
              onMarkNotificationsRead={onMarkNotificationsRead}
              onRestoreBackup={onRestoreBackup}
              onOpenVoiceSettings={onOpenVoiceSettings}
              onOpenIntegrations={() => setWorkspaceTab("integrations")}
              onOpenIntelligenceLab={() => setWorkspaceTab("intelligence")}
              onOpenMasterIde={() => setWorkspaceTab("ide")}
            />
          </Suspense>
        )}

        {workspaceTab === "ide" && (
          <Suspense fallback={<TabLoader />}>
            <MasterIdeView
              initialProjectId={ideInitialProjectId}
              onAskCodingAgent={(promptText) => {
                setWorkspaceTab("chat");
                setInput(promptText);
              }}
            />
          </Suspense>
        )}

        {workspaceTab === "agent" && (
          <Suspense fallback={<TabLoader />}>
            <AutonomousAgentView
              onOpenInIde={(projectId) => {
                setIdeInitialProjectId(projectId);
                setWorkspaceTab("ide");
              }}
            />
          </Suspense>
        )}

        {workspaceTab === "cognitive" && (
          <Suspense fallback={<TabLoader />}>
            <CognitiveOsView
              onSendPromptToChat={(promptText) => {
                setWorkspaceTab("chat");
                setInput(promptText);
              }}
            />
          </Suspense>
        )}

        {workspaceTab === "acquisition" && (
          <Suspense fallback={<TabLoader />}>
            <AcquisitionManagerView
              onSendPromptToChat={(promptText) => {
                setWorkspaceTab("chat");
                setInput(promptText);
              }}
              onOpenModelsTab={() => setWorkspaceTab("models")}
            />
          </Suspense>
        )}

        {workspaceTab === "more" && (
          <div
            data-testid="more-options-view"
            className="flex flex-1 min-h-0 flex-col aether-scroll-panel bg-black p-4 sm:p-8 text-white"
          >
            <div className="mx-auto w-full max-w-5xl space-y-7 pb-6">
              {/* Creation Categories */}
              <section className="space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-semibold uppercase tracking-[0.14em] text-white">
                    Creation Categories
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(
                    [
                      {
                        key: "3d",
                        title: "3D Creation",
                        desc: "Generate, inspect, and manage 3D assets and holograms.",
                        icon: Boxes,
                        onOpen: () => setWorkspaceTab("3d-studio"),
                      },
                      {
                        key: "games",
                        title: "Game Creation",
                        desc: "Build and preview interactive 2D/3D web games.",
                        icon: Gamepad2,
                        onOpen: () => {
                          setStudioInitialCategory("games");
                          setWorkspaceTab("creation-studio");
                        },
                      },
                      {
                        key: "apps",
                        title: "App Creation",
                        desc: "Prototype and assemble functional apps and tools.",
                        icon: Smartphone,
                        onOpen: () => {
                          setStudioInitialCategory("apps");
                          setWorkspaceTab("creation-studio");
                        },
                      },
                      {
                        key: "websites",
                        title: "Website Creation",
                        desc: "Design and export responsive web pages and starters.",
                        icon: Globe,
                        onOpen: () => {
                          setStudioInitialCategory("apps");
                          setWorkspaceTab("creation-studio");
                        },
                      },
                      {
                        key: "images",
                        title: "Image Creation",
                        desc: "Generate artwork, edits, and visual concepts.",
                        icon: ImageIcon,
                        onOpen: () => setWorkspaceTab("images"),
                      },
                      {
                        key: "audio",
                        title: "Audio Creation",
                        desc: "Create soundscapes, music, and studio audio assets.",
                        icon: Music,
                        onOpen: () => {
                          setStudioInitialCategory("audio");
                          setWorkspaceTab("creation-studio");
                        },
                      },
                      {
                        key: "voice",
                        title: "Voice Creation",
                        desc: "Configure AI voices, speech speed, pitch, and language.",
                        icon: AudioLines,
                        onOpen: () => onOpenVoiceSettings(),
                      },
                      {
                        key: "designs",
                        title: "Design & Graphics",
                        desc: "Craft layouts, visual assets, and graphic compositions.",
                        icon: Palette,
                        onOpen: () => {
                          setStudioInitialCategory("designs");
                          setWorkspaceTab("creation-studio");
                        },
                      },
                      {
                        key: "code",
                        title: "Code & Development",
                        desc: "Open the integrated code workspace and project editor.",
                        icon: Code2,
                        onOpen: () => setWorkspaceTab("ide"),
                      },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        data-testid={`more-card-${item.key}`}
                        onClick={item.onOpen}
                        className="group flex items-start gap-3.5 rounded-2xl border border-white/12 bg-[#0b0e14] p-4 text-left hover:border-white/35 hover:bg-white/[0.05] transition-colors cursor-pointer touch-manipulation"
                      >
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/20 bg-white/[0.06] text-white shrink-0 group-hover:border-white/40">
                          <Icon className="h-5 w-5" />
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="font-display text-sm font-semibold text-white truncate">
                            {item.title}
                          </div>
                          <p className="text-xs leading-relaxed text-neutral-400 line-clamp-2">
                            {item.desc}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Workspace & AI Tools */}
              <section className="space-y-3.5">
                <h2 className="font-display text-sm font-semibold uppercase tracking-[0.14em] text-white">
                  Workspace &amp; AI Tools
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(
                    [
                      {
                        id: "creation-studio" as const,
                        title: "Creation Studio",
                        desc: "Unified studio hub for images, audio, apps, games, and designs.",
                        icon: Sparkles,
                      },
                      {
                        id: "agent" as const,
                        title: "Autonomous Coding Agent",
                        desc: "Plan, generate, and edit multi-file projects automatically.",
                        icon: Layers,
                      },
                      {
                        id: "cognitive" as const,
                        title: "Cognitive OS",
                        desc: "Inspect memory, reasoning workflows, and assistant modules.",
                        icon: Brain,
                      },
                      {
                        id: "acquisition" as const,
                        title: "Acquisition & Training",
                        desc: "Manage knowledge ingestion, sources, and learning pipelines.",
                        icon: Library,
                      },
                      {
                        id: "providers" as const,
                        title: "Providers",
                        desc: "Configure cloud, local, and self-hosted AI providers.",
                        icon: Cpu,
                      },
                      {
                        id: "integrations" as const,
                        title: "Plugins & APIs",
                        desc: "Connect external tools, integrations, and developer APIs.",
                        icon: PluginsMenuIcon,
                      },
                      {
                        id: "models" as const,
                        title: "AI Models & Router",
                        desc: "Choose active models, speed modes, and routing rules.",
                        icon: SlidersNodeMenuIcon,
                      },
                      {
                        id: "datacenter" as const,
                        title: "Data Control Center",
                        desc: "Review backups, exports, privacy controls, and local data.",
                        icon: Database,
                      },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`more-card-${opt.id}`}
                        onClick={() => {
                          if (opt.id === "creation-studio") {
                            setStudioInitialCategory("images");
                          }
                          setWorkspaceTab(opt.id);
                        }}
                        className="group flex items-start gap-3.5 rounded-2xl border border-white/12 bg-[#0b0e14] p-4 text-left hover:border-white/35 hover:bg-white/[0.05] transition-colors cursor-pointer touch-manipulation"
                      >
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/20 bg-white/[0.06] text-white shrink-0 group-hover:border-white/40">
                          <Icon className="h-5 w-5" />
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="font-display text-sm font-semibold text-white truncate">
                            {opt.title}
                          </div>
                          <p className="text-xs leading-relaxed text-neutral-400 line-clamp-2">
                            {opt.desc}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>
        )}

        {/* Monochrome Black & White Chat View */}
        {workspaceTab === "chat" && (
          <>
            {findInChatOpen && (
              <div
                data-testid="find-in-chat-bar"
                className="shrink-0 border-b border-neutral-800 bg-[#0b0b0e] px-3 py-2 sm:px-6"
              >
                <div className="mx-auto flex max-w-3xl items-center gap-2">
                  <Search className="h-4 w-4 text-neutral-400 shrink-0" />
                  <input
                    ref={findInChatInputRef}
                    type="text"
                    value={findInChatQuery}
                    onChange={(e) => setFindInChatQuery(e.target.value)}
                    placeholder="Find in chat..."
                    aria-label="Find in chat"
                    className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-neutral-500 focus:outline-none"
                  />
                  {findInChatQuery.trim() && (
                    <span className="text-xs font-mono tabular-nums text-neutral-400 shrink-0">
                      {findMatches.length === 0
                        ? "0 / 0"
                        : `${Math.min(findInChatCursor, findMatches.length - 1) + 1} / ${findMatches.length}`}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={findMatches.length === 0}
                    onClick={() =>
                      setFindInChatCursor((c) =>
                        findMatches.length === 0
                          ? 0
                          : (c - 1 + findMatches.length) % findMatches.length
                      )
                    }
                    aria-label="Previous match"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-800 bg-black text-neutral-300 hover:text-white disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={findMatches.length === 0}
                    onClick={() =>
                      setFindInChatCursor((c) =>
                        findMatches.length === 0 ? 0 : (c + 1) % findMatches.length
                      )
                    }
                    aria-label="Next match"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-800 bg-black text-neutral-300 hover:text-white disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFindInChatOpen(false);
                      setFindInChatQuery("");
                    }}
                    aria-label="Close find in chat"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-800 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

            <div className="relative flex-1 min-h-0 overflow-hidden">
              <div
                ref={scrollRef}
                data-testid="chat-scroll-container"
                onScroll={(e) => {
                  const el = e.currentTarget;
                  if (scrollRafRef.current) return;
                  scrollRafRef.current = requestAnimationFrame(() => {
                    scrollRafRef.current = 0;
                    const distFromBottom =
                      el.scrollHeight - el.scrollTop - el.clientHeight;
                    const nearBottom = distFromBottom < 180;
                    isNearBottomRef.current = nearBottom;
                    setShowScrollBottom((prev) =>
                      prev === (distFromBottom > 140) ? prev : distFromBottom > 140
                    );
                    convScrollStateRef.current.set(activeConvIdRef.current, {
                      scrollTop: el.scrollTop,
                      isNearBottom: nearBottom,
                      visibleCount: visibleWindowCountRef.current,
                    });
                  });
                }}
                style={{ WebkitOverflowScrolling: "touch", overflowAnchor: "auto" }}
                className={`h-full w-full min-w-0 aether-scroll-panel px-3.5 py-5 space-y-6 bg-black ${
                  isFullScreen ? "sm:px-10" : "sm:px-8"
                }`}
              >
                {messages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center max-w-lg mx-auto px-4">
                    {proactiveCheckIn && (
                      <div className="mt-4 w-full rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4 text-left space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-white">
                            {proactiveCheckIn.title}
                          </span>
                          {onDismissProactiveCheckIn && (
                            <button
                              type="button"
                              onClick={() => onDismissProactiveCheckIn(proactiveCheckIn.id)}
                              className="text-neutral-500 hover:text-white cursor-pointer"
                              aria-label="Dismiss check-in"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                        <p className="text-xs text-neutral-200 leading-relaxed">
                          {proactiveCheckIn.message}
                        </p>
                        {onAcceptProactiveCheckIn && (
                          <button
                            type="button"
                            onClick={() =>
                              onAcceptProactiveCheckIn(proactiveCheckIn.id, proactiveCheckIn.message)
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            <span>Continue Conversation</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className={`mx-auto min-w-0 space-y-6 ${isFullScreen ? "max-w-4xl" : "max-w-3xl"}`}>
                    {proactiveCheckIn && (
                      <div className="flex items-start justify-between gap-3 rounded-2xl border border-neutral-800 bg-[#0d0d0f] px-4 py-3 text-xs">
                        <div className="space-y-1">
                          <div className="font-semibold text-white">
                            {proactiveCheckIn.title}
                          </div>
                          <p className="text-neutral-200">{proactiveCheckIn.message}</p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {onAcceptProactiveCheckIn && (
                            <button
                              type="button"
                              onClick={() =>
                                onAcceptProactiveCheckIn(proactiveCheckIn.id, proactiveCheckIn.message)
                              }
                              className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                            >
                              Reply
                            </button>
                          )}
                          {onDismissProactiveCheckIn && (
                            <button
                              type="button"
                              onClick={() => onDismissProactiveCheckIn(proactiveCheckIn.id)}
                              className="p-1 text-neutral-500 hover:text-white cursor-pointer"
                              aria-label="Dismiss check-in"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                    {hiddenMessageCount > 0 && (
                      <div className="flex justify-center">
                        <button
                          type="button"
                          onClick={() => {
                            if (scrollRef.current) {
                              pendingPrependAnchorRef.current = {
                                prevScrollHeight: scrollRef.current.scrollHeight,
                                prevScrollTop: scrollRef.current.scrollTop,
                              };
                            }
                            setVisibleWindowCount((prev) => {
                              const next = prev + 60;
                              const existing = convScrollStateRef.current.get(activeConvIdRef.current);
                              convScrollStateRef.current.set(activeConvIdRef.current, {
                                scrollTop: existing?.scrollTop ?? scrollRef.current?.scrollTop ?? 0,
                                isNearBottom: existing?.isNearBottom ?? isNearBottomRef.current,
                                visibleCount: next,
                              });
                              return next;
                            });
                          }}
                          className="min-h-[40px] rounded-xl border border-neutral-800 bg-[#0d0d0f] px-4 py-2 text-xs font-medium text-neutral-300 hover:border-neutral-600 hover:text-white cursor-pointer font-mono tabular-nums"
                        >
                          Show earlier messages ({hiddenMessageCount} remaining)
                        </button>
                      </div>
                    )}
                    {visibleMessages.map((msg) => (
                      <ChatMessageRow
                        key={msg.id}
                        msg={msg}
                        activeCompanion={activeCompanion}
                        isConversationStreaming={isStreaming}
                        deepThinking={deepThinking}
                        webSearchEnabled={effectiveWebSearch}
                        isSpeakingThis={speakingId === msg.id}
                        isLoadingTtsThis={loadingTtsId === msg.id}
                        playbackStatus={speakingId === msg.id ? playbackStatus : "idle"}
                        activeVoiceLabel={activeVoiceLabel}
                        speechProgress={
                          speechProgress?.msgId === msg.id ? speechProgress : null
                        }
                        isCopied={copiedId === msg.id}
                        isEditing={editingMsgId === msg.id}
                        dislikeOpen={dislikeTargetId === msg.id}
                        copiedCodeKey={
                          copiedCodeKey && copiedCodeKey.startsWith(`${msg.id}-`)
                            ? copiedCodeKey
                            : null
                        }
                        onCopy={handleCopy}
                        onCopyCode={handleCopyCode}
                        onToggleVoicePlayback={handleToggleVoicePlayback}
                        onStopVoicePlayback={stopVoicePlayback}
                        onShare={handleShare}
                        onRateMessage={onRateMessage}
                        onReportMessage={onReportMessage}
                        onRegenerateResponse={onRegenerateResponse}
                        onStartEdit={handleStartEdit}
                        onCancelEdit={handleCancelEdit}
                        onSaveEdit={handleSaveEdit}
                        onToggleDislikePicker={handleToggleDislikePicker}
                        onCloseDislikePicker={handleCloseDislikePicker}
                        onOpenIntegrations={handleOpenIntegrations}
                        onLongPressMessage={openMessageContextMenuAt}
                        onSelectText={handleSelectText}
                        onUpdateAutomation={onUpdateAutomation}
                        onOpenIdeWorkspace={handleOpenIdeWorkspace}
                        isFindMatched={findInChatOpen && findMatches.includes(msg.id)}
                        isFindCurrent={findInChatOpen && activeFindMessageId === msg.id}
                      />
                    ))}
                    {pendingAppCommand && onExecuteAppCommand && (
                      <div
                        data-testid="app-command-confirmation-card"
                        className="rounded-xl border border-amber-500/40 bg-[#141008] p-3.5 space-y-2.5 aether-fade-in"
                      >
                        <p className="text-xs leading-relaxed text-amber-100">
                          {pendingAppCommand.prompt}
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            data-testid="app-command-confirm-btn"
                            onClick={async () => {
                              if (commandInFlightRef.current) return;
                              commandInFlightRef.current = true;
                              try {
                                const pending = pendingAppCommand;
                                setPendingAppCommand(null);
                                const res = await onExecuteAppCommand(
                                  pending.command,
                                  pending.lang,
                                  { setDeepThinking }
                                );
                                if (onAppendCommandResult) {
                                  onAppendCommandResult({
                                    commandText: pending.rawText,
                                    actionLabel: res.actionLabel || (res.ok ? "Confirmed" : "Failed"),
                                    status: res.ok ? "executed" : "failed",
                                    message: res.message,
                                  });
                                } else if (pending.command.type !== "clear_all_chats" || !res.ok) {
                                  onAppendCommandMessage?.("", res.message);
                                }
                                const bannerText = res.actionLabel || res.message.split("\n")[0];
                                showTransientBanner(
                                  res.ok ? bannerText : `Failed: ${bannerText}`,
                                  2800
                                );
                              } finally {
                                commandInFlightRef.current = false;
                              }
                            }}
                            className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-black hover:bg-amber-300 cursor-pointer touch-manipulation"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            data-testid="app-command-cancel-btn"
                            onClick={() => {
                              const pending = pendingAppCommand;
                              setPendingAppCommand(null);
                              const cancelledText =
                                pending.lang === "hi"
                                  ? "ठीक है, यह क्रिया रद्द कर दी गई है।"
                                  : pending.lang === "hinglish"
                                  ? "Theek hai, action cancel kar diya."
                                  : "Okay, action cancelled.";
                              if (onAppendCommandResult) {
                                onAppendCommandResult({
                                  commandText: pending.rawText,
                                  actionLabel: "Cancelled",
                                  status: "cancelled",
                                  message: cancelledText,
                                });
                              } else {
                                onAppendCommandMessage?.("", cancelledText);
                              }
                            }}
                            className="rounded-lg border border-neutral-700 bg-black px-3 py-1.5 text-xs font-medium text-neutral-300 hover:border-neutral-500 hover:text-white cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {showScrollBottom && (
                <button
                  type="button"
                  onClick={() => {
                    if (scrollRef.current) {
                      isNearBottomRef.current = true;
                      setShowScrollBottom(false);
                      scrollRef.current.scrollTo({
                        top: scrollRef.current.scrollHeight,
                        behavior: "smooth",
                      });
                    }
                  }}
                  aria-label="Scroll to latest message"
                  className="absolute bottom-4 right-5 z-20 flex h-11 w-11 items-center justify-center rounded-full border border-neutral-700 bg-black text-white shadow-xl hover:border-neutral-500 cursor-pointer"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Monochrome Mobile & Desktop Composer Dock */}
            <div className={`shrink-0 bg-black px-3 pt-1.5 pb-[calc(0.55rem+env(safe-area-inset-bottom))] ${isFullScreen ? "sm:px-10" : "sm:px-8"}`}>
              <div className={`mx-auto space-y-2 ${isFullScreen ? "max-w-4xl" : "max-w-3xl"}`}>
                {speakingId && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-500/30 bg-sky-950/20 px-3 py-1.5 text-xs text-white">
                    <span className="truncate font-medium">
                      {playbackStatus === "paused" ? "Voice paused" : "Voice playback active"}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          playbackStatus === "paused"
                            ? voiceAudioController.resume()
                            : voiceAudioController.pause()
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-black px-2 py-1 text-[11px] text-white cursor-pointer"
                      >
                        {playbackStatus === "paused" ? (
                          <>
                            <Play className="h-3 w-3" />
                            <span>Resume</span>
                          </>
                        ) : (
                          <>
                            <Pause className="h-3 w-3" />
                            <span>Pause</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={stopVoicePlayback}
                        className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 bg-black px-2 py-1 text-[11px] text-neutral-200 hover:text-white cursor-pointer"
                      >
                        <Square className="h-3 w-3 fill-current" />
                        <span>Stop</span>
                      </button>
                    </div>
                  </div>
                )}
                {attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {attachments.map((att) => (
                      <div
                        key={att.id}
                        className={`relative flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs ${
                          att.uploadStatus === "error"
                            ? "border-amber-500/50 bg-amber-950/25 text-amber-100"
                            : "border-neutral-800 bg-black text-neutral-200"
                        }`}
                      >
                        {att.kind === "image" && att.previewUrl ? (
                          <img
                            src={att.previewUrl}
                            alt={att.name}
                            className="h-8 w-8 rounded object-cover"
                          />
                        ) : att.kind === "audio" ? (
                          <Music className="h-4 w-4 text-sky-400 shrink-0" />
                        ) : att.kind === "video" ? (
                          <Video className="h-4 w-4 text-sky-400 shrink-0" />
                        ) : (
                          <FileText className="h-4 w-4 text-neutral-400 shrink-0" />
                        )}
                        <div className="min-w-0 max-w-[160px] space-y-0.5">
                          <div className="truncate">{att.name}</div>
                          {att.uploadStatus === "reading" && (
                            <div className="h-1 w-24 overflow-hidden rounded-full bg-neutral-800">
                              <div
                                className="h-full bg-sky-400 transition-all duration-150"
                                style={{ width: `${Math.max(10, att.uploadProgress ?? 10)}%` }}
                              />
                            </div>
                          )}
                          {att.uploadStatus === "error" && att.uploadError && (
                            <div className="truncate text-[10px] text-amber-200">
                              {att.uploadError}
                            </div>
                          )}
                        </div>
                        {att.uploadStatus === "error" && failedFilesRef.current[att.id] && (
                          <button
                            type="button"
                            onClick={() => handleRetryAttachment(att.id)}
                            title="Retry file"
                            className="rounded p-0.5 text-amber-300 hover:text-white cursor-pointer"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            delete failedFilesRef.current[att.id];
                            setAttachments((prev) =>
                              prev.filter((a) => a.id !== att.id)
                            );
                          }}
                          aria-label={`Remove ${att.name}`}
                          className="text-neutral-400 hover:text-white cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Live Interim Voice Bar (Separate from <textarea> so typing never gets overwritten!) */}
                {(voiceBanner || recording || micPaused || interimTranscript) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-700 bg-[#141416] px-3 py-2 text-xs text-neutral-100">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          recording
                            ? "bg-white animate-pulse"
                            : "bg-neutral-500"
                        }`}
                      />
                      <span className="truncate">
                        {interimTranscript
                          ? `Hearing: "${interimTranscript}"`
                          : voiceBanner || "Microphone active"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {(recording || micPaused) && (
                        <button
                          type="button"
                          onClick={pauseOrResumeMic}
                          className="rounded-lg border border-neutral-700 bg-black px-2.5 py-1 text-[11px] text-neutral-200 hover:text-white cursor-pointer"
                        >
                          {micPaused ? "Resume" : "Pause"}
                        </button>
                      )}
                      {(recording || micPaused) && (
                        <button
                          type="button"
                          onClick={() => {
                            stopActiveMicEngine(true);
                            if (!isStreaming) onActivityChange("idle");
                          }}
                          className="rounded-lg border border-neutral-700 bg-black px-2.5 py-1 text-[11px] text-neutral-200 hover:text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          stopActiveMicEngine(false);
                          if (!isStreaming) onActivityChange("idle");
                        }}
                        className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                      >
                        Stop
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex w-full items-end">
                  {(() => {
                    const hasActiveTool =
                      deepThinking || effectiveWebSearch || imageGenMode;
                    const useStacked = true;
                    const normalIdentityLabel = activeCompanion === "aether" ? "AETHER" : "AERIS";
                    return (
                      <div
                        className={`relative flex flex-1 min-w-0 flex-wrap items-end rounded-[26px] border border-white/12 bg-[#212124] px-2.5 focus-within:border-white/28 transition-[border-color,box-shadow] duration-150 shadow-[0_8px_28px_rgba(0,0,0,0.65)] ${
                          useStacked
                            ? "gap-x-0 gap-y-1.5 pt-2.5 pb-2 px-3"
                            : "gap-x-1 gap-y-0 py-1.5"
                        }`}
                      >
                        {/* Blue-marked composer selection row: Agent Selector (Normal vs Coding Agent) + Active Tool Chips */}
                        <div
                          data-testid="active-tools-bar"
                          className="order-0 basis-full flex flex-wrap items-center gap-1.5 px-1 pb-0.5"
                        >
                          <div ref={agentPickerRef} className="relative shrink-0">
                            <button
                              type="button"
                              data-testid="composer-agent-selector"
                              aria-haspopup="menu"
                              aria-expanded={agentPickerOpen}
                              onClick={() => setAgentPickerOpen((v) => !v)}
                              className={`inline-flex items-center gap-2 rounded-full border pl-1.5 pr-2.5 py-1 text-[12.5px] font-medium whitespace-nowrap transition-all duration-150 cursor-pointer touch-manipulation ${
                                composerAgentMode === "coding_agent"
                                  ? "border-white/40 bg-white/[0.18] text-white shadow-[0_2px_12px_rgba(255,255,255,0.08)]"
                                  : "border-white/22 bg-white/[0.1] text-white hover:bg-white/[0.16] hover:border-white/35"
                              }`}
                            >
                              {composerAgentMode === "coding_agent" ? (
                                <AgentCoreIcon className="h-[18px] w-[18px] shrink-0 grayscale brightness-[1.9] contrast-125" animated={false} />
                              ) : (
                                <AerisLogo className="h-[18px] w-[18px] shrink-0 ring-1 ring-white/30" />
                              )}
                              <span className="tracking-wide">
                                {composerAgentMode === "coding_agent"
                                  ? "Coding Agent"
                                  : normalIdentityLabel}
                              </span>
                              <ChevronDown
                                className={`h-3.5 w-3.5 text-white/75 transition-transform duration-150 ${
                                  agentPickerOpen ? "rotate-180" : ""
                                }`}
                              />
                            </button>

                            {agentPickerOpen && (
                              <div
                                role="menu"
                                data-testid="composer-agent-menu"
                                className="aether-menu-enter absolute bottom-10 left-0 z-40 w-[248px] max-w-[80vw] rounded-2xl border border-white/15 bg-[#12141a]/98 backdrop-blur-xl p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.85)] space-y-1"
                              >
                                <button
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={composerAgentMode === "normal"}
                                  data-testid="agent-option-normal"
                                  onClick={() => selectComposerAgentMode("normal")}
                                  className={`w-full flex items-center justify-between gap-2.5 rounded-xl px-2.5 py-2.5 text-left transition-colors cursor-pointer touch-manipulation ${
                                    composerAgentMode === "normal"
                                      ? "bg-white/[0.12] border border-white/25 text-white"
                                      : "border border-transparent text-neutral-200 hover:bg-white/[0.07]"
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <AerisLogo className="h-7 w-7 shrink-0 ring-1 ring-white/25" />
                                    <div className="min-w-0">
                                      <div className="text-xs font-semibold text-white truncate">
                                        {normalIdentityLabel} · Normal
                                      </div>
                                      <div className="text-[10.5px] text-neutral-400 truncate">
                                        Chat, live web search &amp; reasoning
                                      </div>
                                    </div>
                                  </div>
                                  {composerAgentMode === "normal" && (
                                    <Check className="h-4 w-4 shrink-0 text-white" />
                                  )}
                                </button>

                                <button
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={composerAgentMode === "coding_agent"}
                                  data-testid="agent-option-coding"
                                  onClick={() => selectComposerAgentMode("coding_agent")}
                                  className={`w-full flex items-center justify-between gap-2.5 rounded-xl px-2.5 py-2.5 text-left transition-colors cursor-pointer touch-manipulation ${
                                    composerAgentMode === "coding_agent"
                                      ? "bg-white/[0.12] border border-white/25 text-white"
                                      : "border border-transparent text-neutral-200 hover:bg-white/[0.07]"
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/[0.08]">
                                      <AgentCoreIcon className="h-5 w-5 grayscale brightness-[1.9] contrast-125" animated={false} />
                                    </span>
                                    <div className="min-w-0">
                                      <div className="text-xs font-semibold text-white truncate">
                                        Coding Agent
                                      </div>
                                      <div className="text-[10.5px] text-neutral-400 truncate">
                                        Open autonomous builder &amp; sandbox
                                      </div>
                                    </div>
                                  </div>
                                  {composerAgentMode === "coding_agent" && (
                                    <Check className="h-4 w-4 shrink-0 text-white" />
                                  )}
                                </button>
                              </div>
                            )}
                          </div>

                          {composerAgentMode === "coding_agent" && (
                            <button
                              type="button"
                              data-testid="open-coding-agent-workspace-pill"
                              onClick={() => setWorkspaceTab("agent")}
                              className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-white text-black px-2.5 py-1 text-[11.5px] font-semibold hover:bg-neutral-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <span>Open Workspace</span>
                            </button>
                          )}

                          {hasActiveTool && (
                            <>
                              {deepThinking && (
                                <span
                                  data-testid="active-tool-thinking"
                                  className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/[0.13] pl-2.5 pr-1.5 py-1 text-[12.5px] font-medium text-white shadow-[0_2px_10px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.16)] whitespace-nowrap shrink-0 transition-colors hover:bg-white/[0.17]"
                                >
                                  <ThinkGaugeMenuIcon className="h-3.5 w-3.5 text-white shrink-0" />
                                  <span>Thinking</span>
                                  <button
                                    type="button"
                                    onClick={() => setDeepThinking(false)}
                                    aria-label="Turn off Deep Thinking"
                                    className="ml-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-white/10 text-white/90 hover:bg-white/25 hover:text-white transition-colors cursor-pointer touch-manipulation"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </span>
                              )}
                              {effectiveWebSearch && (
                                <span
                                  data-testid="active-tool-web-search"
                                  className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/[0.13] pl-2.5 pr-1.5 py-1 text-[12.5px] font-medium text-white shadow-[0_2px_10px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.16)] whitespace-nowrap shrink-0 transition-colors hover:bg-white/[0.17]"
                                >
                                  <GlobeMenuIcon className="h-3.5 w-3.5 text-white shrink-0" />
                                  <span>Web Search</span>
                                  <button
                                    type="button"
                                    onClick={() => onToggleWebSearch?.(false)}
                                    aria-label="Turn off Web Search"
                                    className="ml-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-white/10 text-white/90 hover:bg-white/25 hover:text-white transition-colors cursor-pointer touch-manipulation"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </span>
                              )}
                              {imageGenMode && (
                                <span
                                  data-testid="active-tool-image"
                                  className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/[0.13] pl-2.5 pr-1.5 py-1 text-[12.5px] font-medium text-white shadow-[0_2px_10px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.16)] whitespace-nowrap shrink-0 transition-colors hover:bg-white/[0.17]"
                                >
                                  <GenerateImageMenuIcon className="h-3.5 w-3.5 text-white shrink-0" />
                                  <span>Image</span>
                                  <button
                                    type="button"
                                    onClick={() => setImageGenMode(false)}
                                    aria-label="Turn off Image Generation mode"
                                    className="ml-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-white/10 text-white/90 hover:bg-white/25 hover:text-white transition-colors cursor-pointer touch-manipulation"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </span>
                              )}
                            </>
                          )}
                        </div>

                        {/* Subtle top fade mask when scrolling inside a long message */}
                        {composerScrolledTop && useStacked && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute left-3 right-3 top-2.5 z-10 h-6 rounded-t-[20px] bg-gradient-to-b from-[#212124] via-[#212124]/80 to-transparent"
                          />
                        )}

                        {/* Single persistent Message Input (never unmounts, so Android keyboard & caret stay intact) */}
                        <textarea
                          ref={composerRef}
                          rows={1}
                          value={input}
                          onChange={(e) => setInput(e.target.value)}
                          onScroll={(e) => {
                            const scrolled = e.currentTarget.scrollTop > 4;
                            setComposerScrolledTop((prev) =>
                              prev === scrolled ? prev : scrolled
                            );
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey) {
                              e.preventDefault();
                              submitMessage();
                            }
                          }}
                          placeholder={
                            imageGenMode
                              ? "Describe the image to generate..."
                              : "Ask Anything"
                          }
                          aria-label={
                            imageGenMode
                              ? "Describe the image to generate"
                              : "Ask Anything"
                          }
                          className={`min-w-0 resize-none overflow-y-auto overscroll-contain break-words whitespace-pre-wrap bg-transparent text-[15px] leading-6 text-white placeholder:text-neutral-400 focus:outline-none ${
                            useStacked
                              ? "order-1 basis-full w-full px-1.5 py-1.5 min-h-[44px] max-h-[220px]"
                              : "order-2 flex-1 pl-1.5 pr-0 py-2.5 min-h-[44px] max-h-[220px]"
                          }`}
                        />

                        {/* Plus (+) Menu */}
                        <div
                          ref={plusMenuRef}
                          className={`relative shrink-0 ${
                            useStacked ? "order-2 flex-1 pt-1" : "order-1 pb-0.5"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setPlusOpen((v) => {
                                const next = !v;
                                if (!next) setPlusSubmenu("root");
                                return next;
                              })
                            }
                            aria-label="Open attachments and tools menu"
                            aria-expanded={plusOpen}
                            className={`flex h-10 w-10 items-center justify-center rounded-full text-white active:scale-[0.96] transition-all cursor-pointer touch-manipulation ${
                              plusOpen
                                ? "bg-[#3a3a40]"
                                : "bg-[#2e2e33] hover:bg-[#3a3a40]"
                            }`}
                          >
                            <Plus
                              className={`h-5 w-5 transition-transform duration-150 ${
                                plusOpen ? "rotate-45" : ""
                              }`}
                            />
                          </button>

                          {plusOpen && (
                            <div
                              data-testid="plus-menu-popover"
                              className="aether-menu-enter no-scrollbar aether-scroll-panel absolute bottom-14 left-0 z-30 w-[264px] sm:w-[276px] max-h-[min(60dvh,420px)] rounded-[22px] border border-white/12 bg-[#16181f]/98 backdrop-blur-xl p-1.5 shadow-[0_18px_50px_rgba(0,0,0,0.82)] space-y-0.5"
                            >
                              {plusSubmenu === "creation-studio" ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setPlusSubmenu("root")}
                                    aria-label="Back to menu"
                                    className="flex w-full min-h-[42px] items-center gap-2.5 rounded-[14px] px-2.5 py-1.5 text-[13px] font-medium text-white hover:bg-white/10 transition-colors cursor-pointer touch-manipulation"
                                  >
                                    <ArrowLeft className="h-4 w-4 shrink-0 text-white" />
                                  </button>
                                  {(
                                    [
                                      { id: "images", label: "Images", icon: ImageIcon },
                                      { id: "3d", label: "3D Models", icon: Boxes },
                                      { id: "audio", label: "Audio & Voice", icon: Music },
                                      { id: "apps", label: "Apps & Websites", icon: Globe },
                                      { id: "games", label: "Games", icon: Sparkles },
                                      { id: "designs", label: "Designs & Graphics", icon: Code2 },
                                    ] as const
                                  ).map((cat) => {
                                    const CatIcon = cat.icon;
                                    return (
                                      <button
                                        key={cat.id}
                                        type="button"
                                        data-testid={`plus-studio-${cat.id}`}
                                        onClick={() => {
                                          setStudioInitialCategory(cat.id);
                                          setWorkspaceTab("creation-studio");
                                          setPlusSubmenu("root");
                                          setPlusOpen(false);
                                        }}
                                        className="flex w-full min-h-[46px] items-center gap-3 rounded-[15px] px-2.5 py-1.5 text-[14px] font-medium text-white hover:bg-white/10 active:bg-white/15 transition-colors cursor-pointer touch-manipulation"
                                      >
                                        <span className="flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-full bg-[#35353a]">
                                          <CatIcon className="h-[19px] w-[19px] text-white" />
                                        </span>
                                        <span className="truncate">{cat.label}</span>
                                      </button>
                                    );
                                  })}
                                </>
                              ) : (
                              <>
                              <button
                                type="button"
                                onClick={() => {
                                  setPlusOpen(false);
                                  requestExplicitPermission("camera", () =>
                                    setCameraOpen(true)
                                  );
                                }}
                                className="flex w-full min-h-[48px] sm:min-h-[50px] items-center gap-3 rounded-[15px] px-2.5 py-1.5 text-[14.5px] font-medium text-white hover:bg-white/10 active:bg-white/15 transition-colors cursor-pointer touch-manipulation"
                              >
                                <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-[#35353a]">
                                  <CameraMenuIcon className="h-[21px] w-[21px] text-white" />
                                </span>
                                <span className="truncate">Camera</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setPlusOpen(false);
                                  requestExplicitPermission("files", () =>
                                    photoInputRef.current?.click()
                                  );
                                }}
                                className="flex w-full min-h-[48px] sm:min-h-[50px] items-center gap-3 rounded-[15px] px-2.5 py-1.5 text-[14.5px] font-medium text-white hover:bg-white/10 active:bg-white/15 transition-colors cursor-pointer touch-manipulation"
                              >
                                <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-[#35353a]">
                                  <PhotosMenuIcon className="h-[21px] w-[21px] text-white" />
                                </span>
                                <span className="truncate">Photo Gallery</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setPlusOpen(false);
                                  requestExplicitPermission("files", () =>
                                    fileInputRef.current?.click()
                                  );
                                }}
                                className="flex w-full min-h-[48px] sm:min-h-[50px] items-center gap-3 rounded-[15px] px-2.5 py-1.5 text-[14.5px] font-medium text-white hover:bg-white/10 active:bg-white/15 transition-colors cursor-pointer touch-manipulation"
                              >
                                <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-[#35353a]">
                                  <FilesMenuIcon className="h-[21px] w-[21px] text-white" />
                                </span>
                                <span className="truncate">
                                  File / Media Upload
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setPlusOpen(false);
                                  requestExplicitPermission("screen", () => {
                                    void handleCaptureScreen();
                                  });
                                }}
                                className="flex w-full min-h-[48px] sm:min-h-[50px] items-center gap-3 rounded-[15px] px-2.5 py-1.5 text-[14.5px] font-medium text-white hover:bg-white/10 active:bg-white/15 transition-colors cursor-pointer touch-manipulation"
                              >
                                <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-[#35353a]">
                                  <ScreenNodeMenuIcon className="h-[21px] w-[21px] text-white" />
                                </span>
                                <span className="truncate">Screen Capture</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setImageGenMode((prev) => {
                                    const next = !prev;
                                    if (next) setDeepThinking(false);
                                    return next;
                                  });
                                  setPlusOpen(false);
                                  composerRef.current?.focus();
                                }}
                                aria-pressed={imageGenMode}
                                className={`flex w-full min-h-[48px] sm:min-h-[50px] items-center justify-between gap-2 rounded-[15px] px-2.5 py-1.5 text-[14.5px] font-medium transition-colors cursor-pointer touch-manipulation ${
                                  imageGenMode
                                    ? "border border-white/25 bg-white/[0.12] text-white hover:bg-white/[0.17]"
                                    : "border border-transparent text-white hover:bg-white/10 active:bg-white/15"
                                }`}
                              >
                                <span className="flex min-w-0 items-center gap-3">
                                  <span
                                    className={`flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full transition-colors ${
                                      imageGenMode
                                        ? "bg-white text-black shadow-[0_2px_10px_rgba(255,255,255,0.2)]"
                                        : "bg-[#35353a] text-white"
                                    }`}
                                  >
                                    <GenerateImageMenuIcon
                                      className={`h-[21px] w-[21px] ${
                                        imageGenMode
                                          ? "text-black"
                                          : "text-white"
                                      }`}
                                    />
                                  </span>
                                  <span className="truncate">
                                    Generate Image
                                  </span>
                                </span>
                                {imageGenMode && (
                                  <span className="shrink-0 pr-1 text-[11.5px] font-semibold text-white">
                                    ON
                                  </span>
                                )}
                              </button>

                              <button
                                type="button"
                                data-testid="plus-creation-studio-btn"
                                onClick={() => setPlusSubmenu("creation-studio")}
                                className="flex w-full min-h-[48px] sm:min-h-[50px] items-center gap-3 rounded-[15px] px-2.5 py-1.5 text-[14.5px] font-medium text-white hover:bg-white/10 active:bg-white/15 transition-colors cursor-pointer touch-manipulation"
                              >
                                <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-[#35353a]">
                                  <Sparkles className="h-[19px] w-[19px] text-white" />
                                </span>
                                <span className="truncate">Creation Studio</span>
                              </button>

                              <button
                                type="button"
                                data-testid="plus-3d-creation-btn"
                                onClick={() => {
                                  setPlusSubmenu("root");
                                  setPlusOpen(false);
                                  setWorkspaceTab("3d-studio");
                                }}
                                className="flex w-full min-h-[48px] sm:min-h-[50px] items-center gap-3 rounded-[15px] px-2.5 py-1.5 text-[14.5px] font-medium text-white hover:bg-white/10 active:bg-white/15 transition-colors cursor-pointer touch-manipulation"
                              >
                                <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-[#35353a]">
                                  <Boxes className="h-[19px] w-[19px] text-white" />
                                </span>
                                <span className="truncate">3D Creation</span>
                              </button>

                              <button
                                type="button"
                                data-testid="plus-agent-btn"
                                onClick={() => {
                                  setPlusSubmenu("root");
                                  setPlusOpen(false);
                                  setWorkspaceTab("agent");
                                }}
                                className="flex w-full min-h-[48px] sm:min-h-[50px] items-center gap-3 rounded-[15px] px-2.5 py-1.5 text-[14.5px] font-medium text-white hover:bg-white/10 active:bg-white/15 transition-colors cursor-pointer touch-manipulation"
                              >
                                <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-[#35353a]">
                                  <AgentCoreIcon className="h-[24px] w-[24px] grayscale brightness-[1.9] contrast-125" animated={false} />
                                </span>
                                <span className="truncate">Coding Agent</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setDeepThinking((prev) => {
                                    const next = !prev;
                                    if (next) setImageGenMode(false);
                                    return next;
                                  });
                                  setPlusOpen(false);
                                  composerRef.current?.focus();
                                }}
                                aria-pressed={deepThinking}
                                className={`flex w-full min-h-[48px] sm:min-h-[50px] items-center justify-between gap-2 rounded-[15px] px-2.5 py-1.5 text-[14.5px] font-medium transition-colors cursor-pointer touch-manipulation ${
                                  deepThinking
                                    ? "border border-white/25 bg-white/[0.12] text-white hover:bg-white/[0.17]"
                                    : "border border-transparent text-white hover:bg-white/10 active:bg-white/15"
                                }`}
                              >
                                <span className="flex min-w-0 items-center gap-3">
                                  <span
                                    className={`flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full transition-colors ${
                                      deepThinking
                                        ? "bg-white text-black shadow-[0_2px_10px_rgba(255,255,255,0.2)]"
                                        : "bg-[#35353a] text-white"
                                    }`}
                                  >
                                    <ThinkGaugeMenuIcon
                                      className={`h-[21px] w-[21px] ${
                                        deepThinking
                                          ? "text-black"
                                          : "text-white"
                                      }`}
                                    />
                                  </span>
                                  <span className="truncate">
                                    Deep Thinking
                                  </span>
                                </span>
                                <span
                                  className={`shrink-0 pr-1 text-[11.5px] font-semibold ${
                                    deepThinking
                                      ? "text-white"
                                      : "text-neutral-400"
                                  }`}
                                >
                                  {deepThinking ? "ON" : "OFF"}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  if (isOfflineMode) return;
                                  const next = !webSearchEnabled;
                                  if (next) setImageGenMode(false);
                                  onToggleWebSearch?.(next);
                                  setPlusOpen(false);
                                  composerRef.current?.focus();
                                }}
                                disabled={isOfflineMode}
                                aria-label="Toggle Web Search"
                                aria-pressed={effectiveWebSearch}
                                className={`mt-1 flex w-full min-h-[48px] sm:min-h-[50px] items-center justify-between gap-2 rounded-[15px] px-2.5 py-1.5 text-[14.5px] font-medium disabled:opacity-60 transition-colors cursor-pointer touch-manipulation ${
                                  effectiveWebSearch
                                    ? "border border-white/25 bg-white/[0.12] text-white hover:bg-white/[0.17]"
                                    : "border border-transparent text-white hover:bg-white/10 active:bg-white/15"
                                }`}
                              >
                                <span className="flex min-w-0 items-center gap-3">
                                  <span
                                    className={`flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full transition-colors ${
                                      effectiveWebSearch
                                        ? "bg-white text-black shadow-[0_2px_10px_rgba(255,255,255,0.2)]"
                                        : "bg-[#35353a] text-white"
                                    }`}
                                  >
                                    <GlobeMenuIcon
                                      className={`h-[21px] w-[21px] ${
                                        effectiveWebSearch
                                          ? "text-black"
                                          : "text-white"
                                      }`}
                                    />
                                  </span>
                                  <span className="truncate">Web Search</span>
                                </span>
                                <span
                                  className={`shrink-0 pr-1 text-[11.5px] font-semibold ${
                                    isOfflineMode
                                      ? "text-amber-400"
                                      : effectiveWebSearch
                                      ? "text-white"
                                      : "text-neutral-400"
                                  }`}
                                >
                                  {isOfflineMode
                                    ? "OFF (Offline)"
                                    : effectiveWebSearch
                                    ? "ON"
                                    : "OFF"}
                                </span>
                              </button>
                              </>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Right Action Buttons: Mic, Send/Voice */}
                        <div
                          className={`order-3 flex items-center gap-1 shrink-0 ${
                            useStacked ? "pt-1" : "pb-0.5"
                          }`}
                        >
                          {/* Microphone Inside Input Box */}
                          <button
                            type="button"
                            onClick={toggleMicrophone}
                            aria-label={
                              recording ? "Stop voice input" : "Microphone input"
                            }
                            title={recording ? "Stop listening" : "Voice input"}
                            className={`flex h-9 w-9 items-center justify-center rounded-full transition-all active:scale-[0.95] shrink-0 cursor-pointer touch-manipulation ${
                              recording
                                ? "bg-white text-black animate-pulse"
                                : "text-white hover:bg-white/10"
                            }`}
                          >
                            {recording ? (
                              <MicOff className="h-[19px] w-[19px]" />
                            ) : (
                              <Mic className="h-[19px] w-[19px]" />
                            )}
                          </button>

                          {/* Primary Action Circle: Stop when streaming, White Send when ready, Clean White AudioLines Voice Mode when idle */}
                          {isStreaming ? (
                            <button
                              type="button"
                              onClick={onStopStreaming}
                              aria-label="Stop response"
                              className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-black hover:bg-neutral-200 active:scale-[0.95] transition-all shrink-0 cursor-pointer touch-manipulation"
                            >
                              <Square className="h-4 w-4 fill-current" />
                            </button>
                          ) : input.trim() ||
                            attachments.some(
                              (a) => a.uploadStatus !== "error"
                            ) ? (
                            <button
                              type="button"
                              onClick={submitMessage}
                              disabled={attachments.some(
                                (a) => a.uploadStatus === "reading"
                              )}
                              aria-label="Send message"
                              className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-black hover:bg-neutral-200 active:scale-[0.95] disabled:opacity-40 disabled:cursor-not-allowed transition-all shrink-0 cursor-pointer touch-manipulation"
                            >
                              <ArrowUp className="h-[19px] w-[19px] stroke-[2.5]" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={toggleVoiceConversation}
                              aria-label={
                                voiceConversationMode
                                  ? "Stop voice conversation"
                                  : "Start voice conversation"
                              }
                              title={
                                voiceConversationMode
                                  ? "Stop voice conversation"
                                  : "Voice conversation mode"
                              }
                              className={`flex h-10 w-10 items-center justify-center rounded-full transition-all active:scale-[0.95] shrink-0 cursor-pointer touch-manipulation ${
                                voiceConversationMode
                                  ? "bg-white text-black ring-2 ring-white/50 animate-pulse"
                                  : "bg-white text-black hover:bg-neutral-200"
                              }`}
                            >
                              <AudioLines className="h-[19px] w-[19px] stroke-[2.2]" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => {
                  void handlePhotoFiles(e.target.files);
                  e.target.value = "";
                }}
                className="hidden"
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,audio/*,video/*,.pdf,.txt,.md,.csv,.json,.xml,.yaml,.yml,.log,.html,.css,.js,.ts,.tsx,.jsx,.py"
                multiple
                onChange={(e) => {
                  void handleGenericFiles(e.target.files);
                  e.target.value = "";
                }}
                className="hidden"
              />
            </div>
          </>
        )}
      </div>

      <PermissionConsentModal
        open={Boolean(permissionModal?.open)}
        kind={permissionModal?.kind ?? "files"}
        deniedHelp={permissionModal?.deniedHelp}
        onAllow={() => permissionModal?.onAllowed()}
        onDeny={() => setPermissionModal(null)}
      />

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(fileData) => {
          const attId = `cam-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const att: ChatAttachment = {
            id: attId,
            kind: "image",
            name: fileData.name,
            mimeType: fileData.mimeType,
            dataBase64: fileData.dataBase64,
            previewUrl: fileData.previewUrl,
            sizeBytes: fileData.sizeBytes,
            uploadStatus: "ready",
            uploadProgress: 100,
          };
          setAttachments((prev) => [...prev, att]);
          if (fileData.previewUrl) {
            onSaveLibraryItem({
              id: `lib-${attId}`,
              name: fileData.name,
              kind: "image",
              mimeType: fileData.mimeType,
              sizeBytes: fileData.sizeBytes,
              dataUrl: fileData.previewUrl,
              source: "camera",
              createdAt: Date.now(),
            });
          }
        }}
      />

      <ShareMessageModal
        onClose={() => setShareTarget(null)}
        text={shareTarget?.text ?? null}
        roleLabel={shareTarget?.roleLabel}
      />

      {/* Press-and-Hold Chat Options Context Menu (Pin, Rename, Add to project, Archive, Lock chat, Delete) */}
      {chatContextMenu && (() => {
        const targetConv = conversations.find((c) => c.id === chatContextMenu.convId);
        if (!targetConv) return null;
        return (
          <div className="fixed inset-0 z-50 bg-black/25">
            <div
              ref={contextMenuRef}
              data-testid="chat-context-menu"
              style={{
                left: `${chatContextMenu.x}px`,
                top: `${chatContextMenu.y}px`,
              }}
              className="fixed w-60 rounded-[24px] border border-white/10 bg-[#212124] p-2 text-neutral-100 shadow-[0_18px_48px_rgba(0,0,0,0.78)] aether-fade-in"
            >
              {chatContextMenu.subview === "main" ? (
                <div className="space-y-0.5 text-[14px]">
                  <button
                    type="button"
                    onClick={() => {
                      onTogglePinConversation(targetConv.id);
                      setChatContextMenu(null);
                    }}
                    className="flex w-full items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-left font-medium text-neutral-100 hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <Pin className="h-4 w-4 text-neutral-200 shrink-0" />
                    <span>{targetConv.pinned ? "Unpin" : "Pin"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setChatContextMenu(null);
                      setRenamingConvId(targetConv.id);
                      setRenameText(targetConv.title);
                    }}
                    className="flex w-full items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-left font-medium text-neutral-100 hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <Pencil className="h-4 w-4 text-neutral-200 shrink-0" />
                    <span>Rename</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setChatContextMenu((prev) =>
                        prev ? { ...prev, subview: "projects", lockedNotice: false } : null
                      )
                    }
                    className="flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-left font-medium text-neutral-100 hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-3.5">
                      <FolderPlus className="h-4 w-4 text-neutral-200 shrink-0" />
                      <span>Add to project</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-neutral-300 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onToggleArchiveConversation(targetConv.id);
                      setChatContextMenu(null);
                    }}
                    className="flex w-full items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-left font-medium text-neutral-100 hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <Archive className="h-4 w-4 text-neutral-200 shrink-0" />
                    <span>{targetConv.archived ? "Unarchive" : "Archive"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onToggleLockConversation(targetConv.id);
                      setChatContextMenu(null);
                    }}
                    className="flex w-full items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-left font-medium text-neutral-100 hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <Lock className="h-4 w-4 text-neutral-200 shrink-0" />
                    <span>{targetConv.locked ? "Unlock chat" : "Lock chat"}</span>
                  </button>

                  {targetConv.id !== PERMANENT_CMD_ID && (
                    <button
                      type="button"
                      onClick={() => {
                        if (targetConv.locked) {
                          setChatContextMenu((prev) =>
                            prev ? { ...prev, lockedNotice: true } : null
                          );
                          return;
                        }
                        onDeleteConversation(targetConv.id);
                        setChatContextMenu(null);
                      }}
                      className="flex w-full items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-left font-medium text-neutral-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4 text-neutral-300 shrink-0" />
                      <span>Delete</span>
                    </button>
                  )}

                  {chatContextMenu.lockedNotice && (
                    <div className="mt-1 rounded-xl border border-amber-500/35 bg-amber-950/35 px-3 py-2 text-[11px] text-amber-200">
                      This chat is locked. Unlock it first before deleting.
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setChatContextMenu((prev) =>
                        prev ? { ...prev, subview: "main" } : null
                      )
                    }
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 font-semibold text-neutral-300 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Add to project</span>
                  </button>
                  <div className="my-1 border-t border-white/10" />
                  <div className="max-h-44 overflow-y-auto space-y-0.5">
                    {chatProjects.length === 0 ? (
                      <p className="px-2.5 py-2 text-[11px] text-neutral-400">
                        No projects yet.
                      </p>
                    ) : (
                      chatProjects.map((proj) => {
                        const assigned = targetConv.projectId === proj.id;
                        return (
                          <button
                            key={proj.id}
                            type="button"
                            onClick={() => {
                              onAssignConversationProject(
                                targetConv.id,
                                assigned ? undefined : proj.id
                              );
                              setChatContextMenu(null);
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-neutral-200 hover:bg-white/10 cursor-pointer"
                          >
                            <span className="truncate">{proj.name}</span>
                            {assigned && <Check className="h-3.5 w-3.5 text-sky-400 shrink-0" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                  {targetConv.projectId && (
                    <button
                      type="button"
                      onClick={() => {
                        onAssignConversationProject(targetConv.id, undefined);
                        setChatContextMenu(null);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-neutral-400 hover:bg-white/10 hover:text-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Remove from project</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setChatContextMenu(null);
                      setWorkspaceTab("projects");
                      setSidebarOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 font-medium text-white hover:bg-sky-500/15 cursor-pointer"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    <span>Create / Manage Projects</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Press-and-Hold Message Context Menu (Share Link Card + Timestamp + Copy, Select Text, Edit/Regenerate, Share) */}
      {messageContextMenu && (() => {
        const targetMsg = messageContextMenu.msg;
        const dt = new Date(targetMsg.createdAt);
        const weekday = dt.toLocaleDateString("en-US", { weekday: "long" });
        const timeStr = dt
          .toLocaleTimeString("en-US", {
            hour: "numeric",
            minute: "2-digit",
            hour12: true,
          })
          .toLowerCase();
        const formattedStamp = `${weekday}, ${timeStr}`;
        const shareWholeChatCopy = () => {
          const transcript = (activeConversation?.messages ?? [])
            .map((m) => `${m.role === "user" ? "User" : "AERIS"}: ${m.content}`)
            .join("\n\n");
          setMessageContextMenu(null);
          setShareTarget({
            text: transcript || targetMsg.content,
            roleLabel: "Chat Copy",
          });
        };
        return (
          <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]">
            <div ref={messageMenuRef}>
              {/* Top Floating Card: Share a link to chat? */}
              <div className="fixed top-4 left-3 right-3 mx-auto max-w-md rounded-[24px] border border-white/10 bg-[#212124] px-4 py-3.5 shadow-[0_18px_48px_rgba(0,0,0,0.8)] flex items-center justify-between gap-3 aether-fade-in">
                <div className="min-w-0">
                  <div className="text-[14px] font-semibold text-white">
                    Share a link to chat?
                  </div>
                  <div className="mt-0.5 text-[12px] text-neutral-400">
                    This creates a copy that others can chat with
                  </div>
                </div>
                <button
                  type="button"
                  onClick={shareWholeChatCopy}
                  aria-label="Share chat copy"
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-black hover:bg-neutral-200 transition-colors shrink-0 cursor-pointer"
                >
                  <Share2 className="h-5 w-5" />
                </button>
              </div>

              {/* Floating Action Menu */}
              <div
                data-testid="message-context-menu"
                style={{
                  left: `${messageContextMenu.x}px`,
                  top: `${messageContextMenu.y}px`,
                }}
                className="fixed w-60 rounded-[24px] border border-white/10 bg-[#212124] p-2 text-neutral-100 shadow-[0_18px_48px_rgba(0,0,0,0.85)] aether-fade-in"
              >
                <div className="px-3.5 py-2 text-[13px] text-neutral-400">
                  {formattedStamp}
                </div>

                <div className="space-y-0.5 text-[14px]">
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopy(targetMsg.id, targetMsg.content);
                      setMessageContextMenu(null);
                    }}
                    className="flex w-full items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-left font-medium text-neutral-100 hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <Copy className="h-4 w-4 text-neutral-200 shrink-0" />
                    <span>Copy</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectTextModal(targetMsg.content);
                      setMessageContextMenu(null);
                    }}
                    className="flex w-full items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-left font-medium text-neutral-100 hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <FileText className="h-4 w-4 text-neutral-200 shrink-0" />
                    <span>Select text</span>
                  </button>

                  {targetMsg.role === "user" ? (
                    <button
                      type="button"
                      onClick={() => {
                        handleStartEdit(targetMsg.id);
                        setMessageContextMenu(null);
                      }}
                      className="flex w-full items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-left font-medium text-neutral-100 hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <Pencil className="h-4 w-4 text-neutral-200 shrink-0" />
                      <span>Edit message</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onRegenerateResponse(targetMsg.id, {
                          deepThinking,
                          webSearch: effectiveWebSearch,
                        });
                        setMessageContextMenu(null);
                      }}
                      className="flex w-full items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-left font-medium text-neutral-100 hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <RotateCw className="h-4 w-4 text-neutral-200 shrink-0" />
                      <span>Regenerate</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      handleShare(targetMsg);
                      setMessageContextMenu(null);
                    }}
                    className="flex w-full items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-left font-medium text-neutral-100 hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <Share2 className="h-4 w-4 text-neutral-200 shrink-0" />
                    <span>
                      {targetMsg.role === "user" ? "Share prompt" : "Share message"}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Selectable Full-Text Modal for Mobile Copy */}
      {selectTextModal !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-neutral-700 bg-[#141416] p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-white">Select text</span>
              <button
                type="button"
                onClick={() => setSelectTextModal(null)}
                aria-label="Close select text modal"
                className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              readOnly
              rows={8}
              value={selectTextModal}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full rounded-xl border border-neutral-800 bg-black p-3 text-sm leading-relaxed text-neutral-100 focus:outline-none select-all"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(selectTextModal);
                  setSelectTextModal(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy all</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Animated Search Overlay — Sticky Top Search Bar for Mobile Keyboard Clarity */}
      {searchOverlayOpen && (
        <div
          data-testid="search-overlay"
          style={viewportHeight ? { height: `${viewportHeight + 56}px` } : undefined}
          className="fixed inset-0 z-50 flex flex-col bg-black text-white aether-search-enter"
        >
          {/* Sticky Top Search Input Pill + Circular Close Button */}
          <div className="shrink-0 flex items-center gap-2.5 border-b border-white/10 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 bg-black">
            <div className="flex flex-1 items-center gap-3 rounded-full border border-white/15 bg-[#1e1e21] px-4 py-2.5 focus-within:border-sky-400/50 transition-colors">
              <Search className="h-5 w-5 text-sky-400 shrink-0" />
              <input
                ref={searchOverlayInputRef}
                type="text"
                value={searchOverlayQuery}
                onChange={(e) => setSearchOverlayQuery(e.target.value)}
                placeholder="Search chats, images, files, projects..."
                aria-label="Search"
                className="w-full bg-transparent text-[15px] text-white placeholder:text-neutral-400 focus:outline-none"
              />
              {searchOverlayQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchOverlayQuery("");
                    searchOverlayInputRef.current?.focus();
                  }}
                  aria-label="Clear search query"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-neutral-500 text-black hover:bg-neutral-300 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSearchOverlayOpen(false)}
              aria-label="Close search"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-[#1e1e21] text-neutral-200 hover:bg-[#2a2a2e] hover:text-white transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {!searchOverlayQuery.trim() ? (
            /* State 1: Empty query -> Recent files horizontal row */
            <div className="flex-1 overflow-y-auto pt-4 pb-6">
              <div className="px-4 pb-3 text-[14px] font-medium text-neutral-400">
                Recent files
              </div>
              {recentSearchFiles.length === 0 ? (
                <div className="px-4 py-8 text-sm text-neutral-500">
                  No recent files yet.
                </div>
              ) : (
                <div className="flex gap-3 overflow-x-auto no-scrollbar px-4 pb-4">
                  {recentSearchFiles.map((rf) => (
                    <button
                      key={rf.id}
                      type="button"
                      onClick={() => {
                        setSearchOverlayOpen(false);
                        if (rf.convId) {
                          onSelectConversation(rf.convId);
                          setWorkspaceTab("chat");
                        } else {
                          setWorkspaceTab("library");
                        }
                      }}
                      className="h-28 w-28 shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-[#141416] text-left hover:border-white/25 transition-colors cursor-pointer"
                    >
                      {rf.kind === "image" && rf.previewUrl ? (
                        <img
                          src={rf.previewUrl}
                          alt={rf.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col justify-between p-3">
                          <FileText className="h-5 w-5 text-sky-400" />
                          <span className="line-clamp-2 text-[11px] font-mono text-neutral-200 break-all">
                            {rf.name}
                          </span>
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* State 2: Active query -> Horizontal category tabs + Filtered list / Empty state */
            <div className="flex flex-1 flex-col min-h-0">
              <div className="shrink-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar px-4 pt-3 pb-2.5">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "chats", label: "Chats" },
                    { id: "images", label: "Images" },
                    { id: "documents", label: "Documents" },
                    { id: "projects", label: "Projects" },
                  ] as const
                ).map((tab) => {
                  const active = searchFilterTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSearchFilterTab(tab.id)}
                      className={`shrink-0 rounded-full px-4 py-2 text-[14px] font-medium transition-colors cursor-pointer ${
                        active
                          ? "bg-[#252529] text-white"
                          : "bg-transparent text-neutral-400 hover:text-white"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {(() => {
                const showChats = searchFilterTab === "all" || searchFilterTab === "chats";
                const showImages = searchFilterTab === "all" || searchFilterTab === "images";
                const showDocs = searchFilterTab === "all" || searchFilterTab === "documents";
                const showProjs = searchFilterTab === "all" || searchFilterTab === "projects";

                const visibleChats = showChats ? searchMatches.chats : [];
                const visibleImages = showImages ? searchMatches.images : [];
                const visibleDocs = showDocs ? searchMatches.documents : [];
                const visibleProjs = showProjs ? searchMatches.projects : [];

                const totalVisible =
                  visibleChats.length +
                  visibleImages.length +
                  visibleDocs.length +
                  visibleProjs.length;

                if (totalVisible === 0) {
                  return (
                    <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
                      <Folder className="h-7 w-7 text-neutral-400 mb-3" />
                      <div className="text-[15px] text-neutral-200">
                        No results for &ldquo;{searchOverlayQuery.trim()}&rdquo;
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchOverlayOpen(false);
                          setWorkspaceTab("chat");
                          onNewConversation(activeChatProjectId ?? undefined);
                        }}
                        className="mt-4 rounded-full bg-white px-5 py-2.5 text-[14px] font-medium text-black hover:bg-neutral-200 transition-colors cursor-pointer"
                      >
                        New chat
                      </button>
                    </div>
                  );
                }

                return (
                  <div className="flex-1 overflow-y-auto px-4 py-2 pb-6 space-y-1.5">
                    {visibleChats.map(({ conv, snippet }) => (
                      <button
                        key={`chat-${conv.id}`}
                        type="button"
                        onClick={() => {
                          onSelectConversation(conv.id);
                          setWorkspaceTab("chat");
                          setSearchOverlayOpen(false);
                        }}
                        className="flex w-full items-center gap-3.5 rounded-2xl px-1.5 py-2.5 text-left hover:bg-white/[0.05] transition-colors cursor-pointer"
                      >
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#18181b] border border-white/5 text-neutral-300">
                          <MessageSquare className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[15px] font-medium text-white">
                            {conv.title}
                          </div>
                          <div className="mt-0.5 truncate text-[13px] text-neutral-400">
                            {snippet}
                          </div>
                        </div>
                      </button>
                    ))}

                    {visibleImages.map((img) => (
                      <button
                        key={`img-${img.id}`}
                        type="button"
                        onClick={() => {
                          setWorkspaceTab("library");
                          setSearchOverlayOpen(false);
                        }}
                        className="flex w-full items-center gap-3.5 rounded-2xl px-1.5 py-2.5 text-left hover:bg-white/[0.05] transition-colors cursor-pointer"
                      >
                        {img.dataUrl ? (
                          <img
                            src={img.dataUrl}
                            alt={img.name}
                            className="h-11 w-11 shrink-0 rounded-xl object-cover bg-[#18181b]"
                          />
                        ) : (
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#18181b] text-neutral-300">
                            <ImageIcon className="h-5 w-5" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[15px] font-medium text-white">
                            {img.name}
                          </div>
                          <div className="mt-0.5 truncate text-[13px] text-neutral-400">
                            {img.prompt || "Image"}
                          </div>
                        </div>
                      </button>
                    ))}

                    {visibleDocs.map((doc) => (
                      <button
                        key={`doc-${doc.id}`}
                        type="button"
                        onClick={() => {
                          setWorkspaceTab("library");
                          setSearchOverlayOpen(false);
                        }}
                        className="flex w-full items-center gap-3.5 rounded-2xl px-1.5 py-2.5 text-left hover:bg-white/[0.05] transition-colors cursor-pointer"
                      >
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#18181b] border border-white/5 text-neutral-300">
                          <FileText className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[15px] font-medium text-white">
                            {doc.title}
                          </div>
                          <div className="mt-0.5 truncate text-[13px] text-neutral-400">
                            {doc.snippet}
                          </div>
                        </div>
                      </button>
                    ))}

                    {visibleProjs.map((proj) => (
                      <button
                        key={`proj-${proj.id}`}
                        type="button"
                        onClick={() => {
                          onSelectChatProject(proj.id);
                          setWorkspaceTab("projects");
                          setSearchOverlayOpen(false);
                        }}
                        className="flex w-full items-center gap-3.5 rounded-2xl px-1.5 py-2.5 text-left hover:bg-white/[0.05] transition-colors cursor-pointer"
                      >
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#18181b] border border-white/5 text-neutral-300">
                          <FolderKanban className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[15px] font-medium text-white">
                            {proj.name}
                          </div>
                          <div className="mt-0.5 truncate text-[13px] text-neutral-400">
                            {proj.description || "Project workspace"}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      <MemorySettingsModal
        open={memoryOpen}
        onClose={() => setMemoryOpen(false)}
        memoryPrefs={memoryPrefs}
        onUpdateMemoryPrefs={onUpdateMemoryPrefs}
      />

      {uploadedFilesModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-neutral-800 bg-[#141416] p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-white">Uploaded files in this chat</span>
              <button
                type="button"
                onClick={() => setUploadedFilesModalOpen(false)}
                aria-label="Close uploaded files"
                className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {conversationUploadedFiles.length === 0 ? (
              <p className="py-6 text-center text-xs text-neutral-400">
                No files uploaded in this conversation yet.
              </p>
            ) : (
              <div className="max-h-72 overflow-y-auto space-y-2">
                {conversationUploadedFiles.map(({ att, msgId }) => (
                  <div
                    key={`${msgId}-${att.id}`}
                    className="flex items-center justify-between gap-2.5 rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-neutral-200"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {att.kind === "image" && att.previewUrl ? (
                        <img
                          src={att.previewUrl}
                          alt={att.name}
                          className="h-8 w-8 rounded object-cover shrink-0"
                        />
                      ) : (
                        <FileText className="h-4 w-4 text-sky-400 shrink-0" />
                      )}
                      <span className="truncate">{att.name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setUploadedFilesModalOpen(false);
                        document
                          .getElementById(`chat-msg-${msgId}`)
                          ?.scrollIntoView({ behavior: "smooth", block: "center" });
                      }}
                      className="rounded-lg border border-neutral-700 px-2.5 py-1 text-[11px] text-neutral-200 hover:bg-neutral-800 shrink-0 cursor-pointer"
                    >
                      Jump
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
