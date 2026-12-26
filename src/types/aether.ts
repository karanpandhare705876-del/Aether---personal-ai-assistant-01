export type ActivePage = "dashboard" | "chatbot" | "voice";

export type ChatbotWorkspaceTab =
  | "chat"
  | "agent"
  | "ide"
  | "intelligence"
  | "cognitive"
  | "acquisition"
  | "images"
  | "3d-studio"
  | "creation-studio"
  | "providers"
  | "library"
  | "projects"
  | "models"
  | "integrations"
  | "datacenter"
  | "hub"
  | "more";

export type AerisPostureMode = "hover" | "walking" | "sitting" | "flying";
export type AerisGestureKind = "wave" | "nod" | "salute";

export type CoreVisualMode = "core" | "hologram";

export type HologramCameraPreset = "front" | "three_quarter" | "closeup" | "fullbody";

export interface CommandResultEntry {
  id: string;
  commandText: string;
  actionLabel: string;
  status: "executed" | "failed" | "needs_confirmation" | "clarify" | "cancelled" | "info";
  message: string;
  timestamp: number;
}

export type AetherActivityState =
  | "idle"
  | "listening"
  | "searching"
  | "thinking"
  | "speaking"
  | "learning"
  | "working"
  | "success"
  | "error"
  | "sleeping"
  | "waking"
  | "offline";

export type HologramExpression =
  | "normal"
  | "happy"
  | "thinking"
  | "curious"
  | "serious"
  | "confused"
  | "sad"
  | "excited";

export type AnimationQualityTier = "low" | "medium" | "high";

export interface AnimationEffectsConfig {
  particles: boolean;
  orbitalRings: boolean;
  lightningWaves: boolean;
  energyWings: boolean;
  scanSweep: boolean;
  facialExpressions: boolean;
}

export interface AnimationSettingsState {
  quality: AnimationQualityTier;
  autoAdaptMobile: boolean;
  effects: AnimationEffectsConfig;
  sleepTimeoutSec: number;
}

export type UnifiedInterfaceMode = "unified" | "search" | "hologram" | "core";

export type CommunicationMode = "text" | "voice" | "text_voice";

export type VoiceResponseMode = "auto_speak" | "text_only" | "on_request";

export type MicrophoneMode = "push_to_talk" | "continuous" | "disabled";

export interface InteractionSettingsState {
  preferredInterface: UnifiedInterfaceMode;
  communicationMode: CommunicationMode;
  voiceResponseMode: VoiceResponseMode;
  micMode: MicrophoneMode;
  paused: boolean;
  continuousVoiceConversation: boolean;
}

export type AssistantCompanionId = "aether" | "aeris";

export type VoiceIdentityId = "aether" | "aeris" | "lyra" | "sera" | "orion";

export type VoiceProviderId =
  | "auto"
  | "self-hosted-tts"
  | "gemini-tts"
  | "openai-tts"
  | "elevenlabs"
  | "browser-speech";

export type VoiceLanguage =
  | "auto"
  | "en-IN"
  | "en-US"
  | "hi-IN"
  | "mr-IN"
  | "ja-JP"
  | "ko-KR"
  | "zh-CN"
  | "es-ES"
  | "fr-FR"
  | "de-DE"
  | "ar-SA"
  | "pt-BR"
  | "ru-RU"
  | "it-IT"
  | "bn-IN"
  | "ta-IN"
  | "te-IN"
  | "gu-IN"
  | "pa-IN"
  | "ur-PK"
  | (string & {});

export type VoiceEmotion =
  | "adaptive"
  | "warm"
  | "calm"
  | "confident"
  | "cheerful"
  | "serious";

export type ConversationStyle =
  | "natural"
  | "concise"
  | "detailed"
  | "calm"
  | "energetic"
  | "empathetic";

export interface VoiceProfileConfig {
  id: VoiceIdentityId;
  name: "AETHER" | "AERIS" | "LYRA" | "SERA" | "ORION";
  personaName?: string;
  belongsTo: "AETHER" | "AERIS" | "AETHER & AERIS";
  voiceType: "Female" | "Male";
  speed: number;
  pitch: number;
  volume: number;
  language: VoiceLanguage;
  emotion: VoiceEmotion;
  geminiVoiceOverride?: string;
  customElevenLabsVoiceId?: string;
}

export type AerisCharacterVoiceId = "lyra" | "sera";

export interface VoiceSettingsState {
  activeVoice: VoiceIdentityId;
  aetherVoice?: VoiceIdentityId;
  aerisVoice?: AerisCharacterVoiceId;
  updatedAt?: number;
  syncWithVisualMode: boolean;
  provider: VoiceProviderId;
  muted: boolean;
  autoSpeakReplies: boolean;
  conversationStyle?: ConversationStyle;
  liveModeEnabled?: boolean;
  streamingTts?: boolean;
  continuousConversation?: boolean;
  echoCancellation?: boolean;
  noiseSuppression?: boolean;
  autoTurnDetection?: boolean;
  bargeInEnabled?: boolean;
  profiles: Record<VoiceIdentityId, VoiceProfileConfig>;
}

export interface VoiceProviderStatus {
  provider: Exclude<VoiceProviderId, "auto">;
  label: string;
  available: boolean;
  reason: string;
}

export interface VoiceLiveCapability {
  id: string;
  label: string;
  available: boolean;
  transport: string;
  reason: string;
}

export type ProviderMode =
  | "online-gemini"
  | "online-openai"
  | "online-claude"
  | "online-multi"
  | "online-opensource"
  | "online-web-fallback"
  | "offline-webllm"
  | "offline-llama-cpp"
  | "offline-builtin";

export type RouterOperatingMode = "auto" | "online" | "offline";

export interface ProviderStatus {
  mode: ProviderMode;
  online: boolean;
  activeProvider: string;
  modelLabel: string;
  configuredProviders: {
    gemini: boolean;
    openai: boolean;
    anthropic: boolean;
    openrouter: boolean;
    groq: boolean;
    mistral: boolean;
    deepseek: boolean;
    ollama: boolean;
    llama_cpp?: boolean;
    opensource_llm: boolean;
  };
  capabilities: {
    chat: boolean;
    deepThinking: boolean;
    webSearch: boolean;
    vision: boolean;
    tts: boolean;
    imageGeneration: boolean;
  };
}

export type AiChatProviderId =
  | "gemini"
  | "openai"
  | "anthropic"
  | "openrouter"
  | "groq"
  | "mistral"
  | "deepseek"
  | "ollama"
  | "llama_cpp"
  | "webllm"
  | "opensource_llm";

export interface ModelRouterPreference {
  mode: "auto" | "locked";
  operatingMode?: RouterOperatingMode;
  preferLocalWebLlm?: boolean;
  provider?: AiChatProviderId;
  model?: string;
  speedBias?: "fast" | "balanced" | "quality";
}

export interface RoutedModelCandidate {
  provider: AiChatProviderId;
  providerName: string;
  model: string;
  connected: boolean;
  enabled: boolean;
  supportsVision: boolean;
  supportsThinking: boolean;
  contextWindow?: string;
  speedTier?: "Fast" | "Balanced" | "Deep";
  pricingNote?: string;
}

export interface WebGpuHardwareReport {
  supported: boolean;
  shaderF16: boolean;
  adapterVendor: string;
  adapterArchitecture: string;
  adapterDevice: string;
  maxBufferSizeMb: number | null;
  maxStorageBindingMb: number | null;
  deviceMemoryGb: number | null;
  storageQuotaMb: number | null;
  storageUsageMb: number | null;
  storageAvailableMb: number | null;
  browserLabel: string;
  isMobileOrAndroid: boolean;
  compatibilitySummary: string;
  recommendedTier: "standard" | "low_resource" | "unsupported";
}

export interface WebLlmCatalogModel {
  modelId: string;
  displayName: string;
  family: "Qwen" | "Gemma" | "Llama" | "DeepSeek";
  parameterCount: string;
  quantization: string;
  license: string;
  vramRequiredMb: number;
  lowResourceRequired: boolean;
  format: "MLC-WebGPU";
  compatibility: "compatible" | "tight" | "incompatible";
  compatibilityReason: string;
  cached: boolean;
}

export interface WebLlmRuntimeStatus {
  state: "unloaded" | "downloading" | "loading" | "ready" | "generating" | "error";
  activeModelId: string | null;
  progress: number;
  progressText: string;
  lastError: string | null;
  tokensPerSec: number | null;
  lastLoadMs: number | null;
  lastLatencyMs: number | null;
  measuredHeapMb: number | null;
}

export type LocalModelLifecycleState =
  | "NOT_INSTALLED"
  | "DOWNLOADING"
  | "INSTALLED"
  | "INITIALIZING"
  | "READY"
  | "INFERENCE_VERIFIED"
  | "INFERENCE_TEST_PASSED"
  | "CONNECTION_LOST"
  | "RECOVERY_REQUIRED"
  | "ERROR"
  | "UNAVAILABLE"
  | "CORRUPTED"
  | "INCOMPATIBLE";

export type ProviderConnectionState =
  | "NOT_CONFIGURED"
  | "CONFIGURATION_REQUIRED"
  | "CONNECTING"
  | "CONNECTED"
  | "AUTHENTICATION_FAILED"
  | "MODEL_MISSING"
  | "RUNTIME_UNAVAILABLE"
  | "INFERENCE_VERIFIED"
  | "CONNECTION_LOST"
  | "RECOVERY_REQUIRED";

export interface ProviderConnectionDiagnostic {
  provider: AiChatProviderId;
  providerName: string;
  state: ProviderConnectionState;
  available: boolean;
  model: string;
  detail: string;
  isLocal: boolean;
  lastCheckedAt: number;
}

export interface LocalModelDownloadProgress {
  modelId: string;
  active: boolean;
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  speedMbps: number;
  etaSeconds: number | null;
  resumed: boolean;
  error: string | null;
}

export interface LocalModelView {
  id: string;
  name: string;
  family: string;
  parameterCount: string;
  quantization: string;
  format: "GGUF";
  runtime: "llama.cpp";
  provider: "llama_cpp";
  license: string;
  licenseUrl: string;
  contextWindow: number;
  minRamMb: number;
  recommendedRamMb: number;
  expectedBytes: number;
  expectedSha256: string;
  capabilities: string[];
  description: string;
  installPath: string;
  lifecycleState: LocalModelLifecycleState;
  isActiveSelection: boolean;
  isOperational: boolean;
  compatibility: "compatible" | "tight" | "incompatible";
  compatibilityReason: string;
  storageBytes: number;
  partialBytes: number;
  verifiedSha256: boolean;
  lastSuccessfulInferenceAt: number | null;
  lastInferenceLatencyMs: number | null;
  lastTokensPerSec: number | null;
  lastInferenceSample?: string;
  errorMessage?: string;
  downloadProgress: LocalModelDownloadProgress | null;
}

export interface ServerHardwareReport {
  platform: string;
  arch: string;
  cpuModel: string;
  cpuCores: number;
  totalRamMb: number;
  freeRamMb: number;
  diskFreeMb: number | null;
  diskTotalMb: number | null;
  llamaCppBinaryAvailable: boolean;
  llamaCppBinaryPath: string | null;
  llamaCppVersion: string | null;
  recommendedModelId: string;
  recommendedTier: "standard" | "low_resource" | "constrained";
  summary: string;
}

export interface StorageDirectoryDiagnostics {
  envVar: string;
  configuredCustomPath: boolean;
  path: string;
  exists: boolean;
  writable: boolean;
  error: string | null;
}

export interface LocalLlmStorageReport {
  modelsDir: StorageDirectoryDiagnostics;
  weightsDir: StorageDirectoryDiagnostics;
  runtimeDir: StorageDirectoryDiagnostics;
  ephemeralEnvironment: boolean;
  cloudPlatformDetected?: string | null;
  persistenceNote: string;
}

export interface LocalLlmDiagnosticsReport {
  checkedAt: number;
  manifestVersion?: string;
  schemaVersion: number;
  registryHealthy: boolean;
  registryRecoveredFromBackup: boolean;
  registryNote: string;
  runtimeAvailable: boolean;
  runtimePath: string | null;
  runtimeProcessAlive: boolean;
  runtimePort: number | null;
  activeModelId: string | null;
  activeModelName: string | null;
  lifecycleState: LocalModelLifecycleState;
  operational: boolean;
  lastInferenceAt: number | null;
  lastInferenceLatencyMs: number | null;
  lastTokensPerSec: number | null;
  lastError: string | null;
  totalStorageBytes: number;
  storage: LocalLlmStorageReport;
  hardware: ServerHardwareReport;
  models: LocalModelView[];
}

export interface DatabaseStatusSnapshot {
  connected: boolean;
  provider: string;
  driver: string;
  databasePath: string;
  sizeBytes: number;
  journalMode: string;
  integrityStatus: string;
  schemaVersion: number;
  migrations: Array<{ version: number; name: string; appliedAt: number }>;
  cloudSqlStatus: {
    available: boolean;
    reasonCode: string;
    reason: string;
  };
  tableCounts: Record<string, number>;
  lastError: string | null;
  checkedAt: number;
}

export type PersonalityMode =
  | "companion"
  | "professional"
  | "mentor"
  | "technical"
  | "creative"
  | "calm";

export interface UserProfileState {
  displayName: string;
  preferredLanguage: VoiceLanguage;
  responseStyle: "concise" | "balanced" | "detailed";
  personalityMode?: PersonalityMode;
  roleOrFocus: string;
  saveChatHistory: boolean;
  retentionDays: number;
}

export interface ProactiveFriendSettings {
  proactiveEnabled: boolean;
  autoCheckIns: boolean;
  dailyScheduleTime: string;
  inactivityDelayMinutes: number;
  projectFollowUps: boolean;
  learningReminders: boolean;
  taskReminders: boolean;
  frequency: "low" | "balanced" | "frequent";
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  doNotDisturb: boolean;
  pauseAllUntil: number | null;
}

export interface ProactiveNotificationItem {
  id: string;
  kind:
    | "project_followup"
    | "task_reminder"
    | "learning_reminder"
    | "friendly_checkin"
    | "welcome_back"
    | "daily_schedule";
  title: string;
  message: string;
  language: string;
  reason: string;
  priority: "low" | "normal" | "high";
  createdAt: number;
  read: boolean;
  dismissed: boolean;
  triggerSource: "scheduler" | "manual_evaluate" | "daily_schedule" | "context_sync";
  relatedProjectId?: string;
  relatedTaskId?: string;
}

export interface ChatFeedbackEntry {
  id: string;
  conversationId: string;
  messageId: string;
  rating: "like" | "dislike" | "report";
  reason?: string;
  details?: string;
  promptSnippet: string;
  responseSnippet: string;
  modelUsed?: string;
  createdAt: number;
}

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  kind: "image" | "audio" | "video" | "file";
  previewUrl?: string;
  dataBase64?: string;
  textContent?: string;
  sizeBytes: number;
  uploadStatus?: "reading" | "ready" | "error";
  uploadProgress?: number;
  uploadError?: string;
}

export interface GeneratedImageArtifact {
  id: string;
  prompt: string;
  dataUrl: string;
  mimeType: string;
  aspectRatio: string;
  createdAt: number;
  providerUsed?: string;
  modelUsed?: string;
  resolution?: string;
  sizeBytes?: number;
  isProceduralFallback?: boolean;
  fallbackReason?: string;
  fileUrl?: string;
  assetId?: string;
  stylePreset?: string;
}

export interface CreativeActionMeta {
  matched: boolean;
  action:
    | "generate_image"
    | "edit_image"
    | "generate_3d_text"
    | "generate_3d_image"
    | "modify_3d_material"
    | "export_3d"
    | "open_creation_studio"
    | "open_video_studio"
    | "open_audio_studio"
    | "open_game_studio";
  targetTab: "images" | "3d" | "creation-studio";
  studioCategory?: "images" | "3d" | "video" | "audio" | "apps" | "games" | "designs";
  prompt?: string;
  stylePreset?: string;
  aspectRatio?: string;
  archetype?: string;
  materialPreset?: string;
  colorHex?: string;
  exportFormat?: "glb" | "gltf" | "obj" | "stl";
  replyHint?: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
  source?: string;
  sourceName?: string;
  snippet?: string;
  publishedAt?: string;
  retrievedAt?: number;
  originKind?: "internal" | "web";
  reliabilityScore?: number;
  reliabilityTier?: string;
}

export interface CycleStepTrace {
  step: string;
  detail: string;
}

export interface ReasoningMetadata {
  layers: string[];
  thinkingDepth: "minimal" | "balanced" | "deep";
  confidenceScore: number;
  confidenceLabel: "High" | "Moderate" | "Uncertain";
  uncertaintyNotes: string[];
  cycleSteps?: CycleStepTrace[];
  confirmationRequired?: boolean;
  riskLevel?: "low" | "medium" | "high";
}

export interface AgentPerspective {
  agent: "Research" | "Reasoning" | "Planning" | "Verification";
  summary: string;
  keyPoints: string[];
  confidence: number;
  providerUsed: string;
}

export type AutomationStepStatus =
  | "pending"
  | "running"
  | "awaiting_confirmation"
  | "completed"
  | "failed"
  | "requires_user_action"
  | "cancelled";

export type AutomationStepKind =
  | "open_app"
  | "open_messages"
  | "navigate_ui"
  | "find_recipient"
  | "prepare_message"
  | "fill_field"
  | "select_media"
  | "file_operation"
  | "confirm"
  | "send_message"
  | "search_content"
  | "build_project"
  | "run_tests"
  | "fix_errors"
  | "save_export"
  | "verify"
  | "preview"
  | "native_hardware";

export interface AutomationMediaItem {
  id?: string;
  name: string;
  mimeType: string;
  size?: number;
  dataBase64?: string;
  previewDataUrl?: string;
}

export interface AutomationStepItem {
  id: string;
  code: string;
  title: string;
  actionKind: AutomationStepKind;
  targetUrl?: string;
  deepLinkUrl?: string;
  packageName?: string;
  accessibilityAction?: string;
  accessibilityTargetText?: string;
  requiresConfirmation?: boolean;
  status: AutomationStepStatus;
  detail?: string;
}

export interface AutomationRecipientCandidate {
  id: string;
  label: string;
  handle: string;
  subtitle?: string;
}

export interface DeviceAutomationActionMeta {
  isCommand: boolean;
  workflowId?: string;
  appId?: string;
  actionType:
    | "open_app"
    | "open_messages"
    | "open_chat"
    | "prepare_message"
    | "search_in_app"
    | "open_maps"
    | "send_whatsapp_message"
    | "dial_call"
    | "send_sms"
    | "send_email"
    | "profile_update"
    | "file_management"
    | "ui_interaction"
    | "device_setting"
    | "flashlight"
    | "volume"
    | "media"
    | "set_alarm"
    | "set_timer"
    | "accessibility"
    | "workspace_build"
    | "cancel_workflow";
  targetName: string;
  label: string;
  goalSummary?: string;
  category?: "app_navigation" | "creation_ide" | "communication" | "file_media" | "device_control" | "ui_interaction";
  safetyRisk?: "safe" | "confirm_send" | "confirm_call" | "confirm_delete" | "confirm_profile" | "confirm_publish";
  packageName?: string;
  webUrl?: string;
  deepLinkUrl?: string;
  query?: string;
  recipientName?: string;
  recipientHandle?: string;
  subjectText?: string;
  phoneNumber?: string;
  messageText?: string;
  settingTarget?: string;
  flashlightOn?: boolean;
  volumeDirection?: "up" | "down" | "mute" | "unmute";
  mediaCommand?: "play_pause" | "next" | "previous";
  alarmHour?: number;
  alarmMinute?: number;
  timerSeconds?: number;
  accessibilityAction?: string;
  accessibilityTargetText?: string;
  gestureDirection?: "up" | "down" | "left" | "right";
  fieldHint?: string;
  inputText?: string;
  selectedMedia?: AutomationMediaItem[];
  targetFolderName?: string;
  downloadUrl?: string;
  organizedFiles?: Array<{
    name: string;
    folder: string;
    mimeType: string;
    sizeBytes: number;
    downloadUrl: string;
  }>;
  requiresConfirmation: boolean;
  requiresDisambiguation?: boolean;
  ambiguousCandidates?: AutomationRecipientCandidate[];
  userAssistedFallback?: string;
  steps?: AutomationStepItem[];
  projectId?: string;
  projectKind?: "game-3d" | "game" | "threejs-scene" | "website" | "webapp";
  previewUrl?: string;
  exportZipUrl?: string;
  snapshotId?: string;
  verificationReport?: {
    ok: boolean;
    diagnosticsOk: boolean;
    testsOk: boolean;
    diagnosticsSummary: string;
    testOutput?: string;
    securityFindingsCount: number;
    fixesApplied: string[];
  };
  ideTabTarget?: string;
  vscodeUri?: string;
  supportsWeb: boolean;
  supportsAndroidNative: boolean;
  requiresAccessibility?: boolean;
  executionStatus?:
    | "executed"
    | "awaiting_confirmation"
    | "popup_blocked"
    | "android_required"
    | "requires_user_action"
    | "failed"
    | "cancelled";
  executionNote?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  thoughtSummary?: string;
  attachments?: ChatAttachment[];
  generatedImages?: GeneratedImageArtifact[];
  sources?: GroundingSource[];
  conflictNotes?: string[];
  deviceAutomation?: DeviceAutomationActionMeta;
  creativeAction?: CreativeActionMeta;
  deepThinking?: boolean;
  webSearch?: boolean;
  searchError?: string;
  searchQuery?: string;
  voiceIdentity?: VoiceIdentityId;
  detectedLanguage?: Exclude<VoiceLanguage, "auto">;
  enginesUsed?: string[];
  reasoningMeta?: ReasoningMetadata;
  agentPerspectives?: AgentPerspective[];
  agentDisagreements?: string[];
  activeProvider?: string;
  activeProviderName?: string;
  activeModel?: string;
  runtime?: string;
  operatingMode?: RouterOperatingMode;
  usedFallback?: boolean;
  fallbackReason?: string;
  inferenceStatus?: "llm" | "web_grounded" | "deterministic" | "fallback" | "error";
  feedback?: "like" | "dislike";
  feedbackReason?: string;
  reported?: boolean;
  createdAt: number;
  isStreaming?: boolean;
  error?: string;
  errorCode?: string;
}

export interface ChatConversation {
  id: string;
  title: string;
  projectId?: string;
  pinned?: boolean;
  archived?: boolean;
  locked?: boolean;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface LibraryItem {
  id: string;
  name: string;
  kind: "image" | "document";
  mimeType: string;
  sizeBytes: number;
  dataUrl?: string;
  textContent?: string;
  storagePath?: string;
  downloadUrl?: string;
  tags?: string[];
  collection?: string;
  source: "upload" | "camera" | "generated-image" | "project" | "screen";
  prompt?: string;
  projectId?: string;
  createdAt: number;
  updatedAt?: number;
}

export interface ChatProjectFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  textContent?: string;
  dataUrl?: string;
  createdAt: number;
}

export interface ChatProject {
  id: string;
  name: string;
  description: string;
  instructions: string;
  files: ChatProjectFile[];
  createdAt: number;
  updatedAt: number;
}

export type IntegrationProviderId =
  | "gemini"
  | "openai"
  | "anthropic"
  | "openrouter"
  | "groq"
  | "mistral"
  | "deepseek"
  | "ollama"
  | "llama_cpp"
  | "opensource_llm"
  | "elevenlabs"
  | "deepgram_stt"
  | "meshy_3d"
  | "tripo_3d"
  | "binance"
  | "coinex"
  | "github"
  | "gitlab"
  | "replit"
  | "tavily_search"
  | "brave_search"
  | "google_search"
  | "google_calendar"
  | "gmail_api"
  | "todoist_tasks"
  | "custom_api";

export type IntegrationCategory =
  | "ai"
  | "voice"
  | "3d"
  | "exchange"
  | "developer"
  | "productivity"
  | "research"
  | "custom";

export interface IntegrationItem {
  id: IntegrationProviderId;
  name: string;
  category: IntegrationCategory;
  capabilities?: string[];
  docsUrl?: string;
  connected: boolean;
  enabled: boolean;
  managedByServer: boolean;
  maskedKey?: string;
  endpointUrl?: string;
  modelName?: string;
  availableModels?: string[];
  permissions: {
    readData: boolean;
    generateContent: boolean;
    executeActions: boolean;
  };
  lastTestedAt?: number;
  lastConnectedAt?: number;
  lastTestStatus?: "ok" | "error" | "untested";
  lastTestMessage?: string;
  lastLatencyMs?: number;
  quotaNote?: string;
  usageCount?: number;
  connectionStatus?:
    | "connected"
    | "missing_credentials"
    | "invalid_credentials"
    | "quota_exceeded"
    | "connection_failed"
    | "disabled";
  statusDetail?: string;
}

export interface PluginLogEntry {
  id: string;
  providerId: string;
  action: string;
  status: "ok" | "error" | "blocked";
  message: string;
  latencyMs?: number;
  timestamp: number;
}

export type CustomPluginMethod = "GET" | "POST" | "PUT";
export type CustomPluginAuthType = "none" | "bearer" | "header";

export interface CustomPluginTemplate {
  id: string;
  name: string;
  category: "automation" | "messaging" | "api";
  description: string;
  method: CustomPluginMethod;
  endpointPlaceholder: string;
  authType: CustomPluginAuthType;
  headerName?: string;
  defaultPayload: string;
}

export interface CustomPluginItem {
  id: string;
  name: string;
  description: string;
  method: CustomPluginMethod;
  endpointUrl: string;
  authType: CustomPluginAuthType;
  headerName?: string;
  hasToken: boolean;
  maskedToken?: string;
  defaultPayload: string;
  enabled: boolean;
  runCount: number;
  lastRunAt?: number;
  lastStatus?: "ok" | "error" | "blocked";
  lastStatusCode?: number;
  lastLatencyMs?: number;
  lastMessage?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CustomPluginRunResult {
  ok: boolean;
  statusCode?: number;
  latencyMs: number;
  preview: string;
  error?: string;
  plugin: CustomPluginItem;
}

export interface WebSearchResultItem {
  title: string;
  url: string;
  snippet: string;
  publishedAt?: string;
  retrievedAt?: number;
  reliabilityScore?: number;
  reliabilityTier?: string;
  source:
    | "Wikipedia"
    | "Hacker News"
    | "Stack Overflow"
    | "GitHub"
    | "Tavily"
    | "Brave"
    | "Google Search"
    | "Web";
}

export type MemoryTier =
  | "working"
  | "short_term"
  | "long_term"
  | "episodic"
  | "semantic"
  | "procedural"
  | "associative"
  | "project"
  | "conversation"
  | "temporary";

export type MemorySourceTag =
  | "Verified Fact"
  | "User-Provided"
  | "Inference"
  | "Temporary"
  | "Outdated";

export interface MemoryVersionRecord {
  content: string;
  updatedAt: number;
  reason?: string;
}

export interface MemoryEntry {
  id: string;
  content: string;
  tier: MemoryTier;
  importance: number;
  tags: string[];
  linkedIds: string[];
  createdAt: number;
  updatedAt: number;
  sourceTag?: MemorySourceTag;
  expiresAt?: number;
  versionHistory?: MemoryVersionRecord[];
  conflictWithId?: string;
  conflictReason?: string;
  stale?: boolean;
  sourceConversationId?: string;
}

export interface AetherMemoryPreferences {
  enabled: boolean;
  autoLearn: boolean;
  notes: string[];
  entries?: MemoryEntry[];
  customBehavior: string;
}

export interface AetherWorkflow {
  id: string;
  name: string;
  trigger: "manual" | "interval" | "on_chat";
  intervalMinutes?: number;
  prompt: string;
  enabled: boolean;
  lastRunAt?: number;
  lastSummary?: string;
}

export interface AetherNotificationItem {
  id: string;
  title: string;
  detail: string;
  category: "workflow" | "voice" | "system" | "security";
  createdAt: number;
  read: boolean;
}

export interface TaskManagerItem {
  id: string;
  title: string;
  priority: "high" | "medium" | "low";
  status: "pending" | "in_progress" | "completed";
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ReminderRoutineItem {
  id: string;
  title: string;
  kind: "reminder" | "routine" | "schedule";
  dueAt?: number;
  cronLabel?: string;
  completed: boolean;
  notes?: string;
  createdAt: number;
}

export interface KnowledgeGraphEdge {
  sourceLabel: string;
  sourceType: "Library" | "Project" | "Conversation" | "Memory";
  targetLabel: string;
  sharedTag: string;
}

export interface DataSummaryReport {
  format: "csv" | "json" | "text";
  rows: number;
  columns: string[];
  numericColumns: Array<{
    name: string;
    min: number;
    max: number;
    avg: number;
  }>;
  nullCount: number;
  previewRows: string[][];
  distribution?: Array<{ label: string; count: number }>;
}

export type AgentRole =
  | "Research"
  | "Coding"
  | "Debugging"
  | "Mathematics"
  | "Science"
  | "Security"
  | "Data Analysis"
  | "Writing"
  | "Planning"
  | "File Management"
  | "Testing"
  | "System Maintenance"
  | "Browser"
  | "File"
  | "Project Management"
  | "Knowledge";

export interface AutonomousJobStep {
  id: string;
  title: string;
  status: "pending" | "running" | "completed" | "failed" | "awaiting_approval";
  output?: string;
  error?: string;
  attempts: number;
}

export interface AutonomousJob {
  id: string;
  goal: string;
  companion: AssistantCompanionId;
  agentRole?: AgentRole | string;
  priority?: "high" | "medium" | "low";
  dependsOnJobId?: string;
  mode: "goal" | "interval" | "research";
  intervalMinutes?: number;
  status:
    | "queued"
    | "running"
    | "awaiting_approval"
    | "completed"
    | "failed"
    | "cancelled";
  riskLevel: "low" | "medium" | "high";
  approvalNote?: string;
  steps: AutonomousJobStep[];
  logs: string[];
  retries: number;
  maxRetries: number;
  createdAt: number;
  updatedAt: number;
  nextRunAt?: number;
}

export interface CustomAgentDefinition {
  id: string;
  name: string;
  specialty: string;
  systemDirective: string;
  defaultPriority: "high" | "medium" | "low";
  createdAt: number;
}

export interface EventWorkflowRule {
  id: string;
  name: string;
  triggerType: "chat_keyword" | "interval_tick" | "job_completed";
  triggerPattern: string;
  actionGoalTemplate: string;
  agentRole: string;
  enabled: boolean;
  lastTriggeredAt?: number;
  createdAt: number;
}

export interface EvolutionCycleSnapshot {
  cycleNumber: number;
  stage: "COLLECT" | "VALIDATE" | "ANALYZE" | "ORGANIZE" | "LEARN" | "EVALUATE" | "IMPROVE";
  lastRunAt: number;
  totalSignalsCollected: number;
  validatedInsights: number;
  promptsRefined: number;
  weightsModified: false;
  history: Array<{
    cycle: number;
    stage: string;
    summary: string;
    timestamp: number;
  }>;
}

export interface GamingMatchRecord {
  id?: string;
  game?: string;
  mapOrMode?: string;
  characterOrClass?: string;
  result: "win" | "loss" | "draw";
  kills?: number;
  deaths?: number;
  assists?: number;
  score?: number;
  durationMinutes?: number;
  ratingDelta?: number;
  timestamp?: string;
}

export interface GamingTelemetryReport {
  totalMatches: number;
  wins: number;
  losses: number;
  draws: number;
  winRatePct: number;
  avgKda: number;
  avgKills: number;
  avgDeaths: number;
  avgScore: number;
  totalRatingDelta: number;
  recentVsEarlierDeltaPct: number;
  bestCharacterOrMode: string | null;
  weakestCharacterOrMode: string | null;
  strengths: string[];
  weaknesses: string[];
  recommendations: string[];
}

export interface PublicGamingStatsResponse {
  platform: "chess.com" | "opendota";
  playerId: string;
  summary: {
    rating?: number;
    wins?: number;
    losses?: number;
    winRatePct?: number;
    rankTier?: string;
    profileUrl: string;
  };
  rawHighlights: Array<{ label: string; value: string }>;
}

export interface IdeProjectDiagnosticsAnalysis {
  projectId: string;
  architecture: {
    totalFiles: number;
    totalLines: number;
    languages: Record<string, number>;
    entryPoints: string[];
    recommendations: string[];
  };
  schemaHelper: {
    detectedEntities: string[];
    suggestedIndexes: string[];
    sqlPreview: string;
  };
  securityAudit: {
    riskCount: number;
    findings: Array<{
      file: string;
      severity: "low" | "medium" | "high";
      issue: string;
    }>;
  };
}

export interface SkillVersionEntry {
  version: number;
  content: string;
  note: string;
  updatedAt: number;
}

export interface SkillLibraryItem {
  id: string;
  name: string;
  category: "prompt" | "code" | "workflow";
  description: string;
  content: string;
  version: number;
  history: SkillVersionEntry[];
  createdAt: number;
  updatedAt: number;
}

export interface SecurityAuditLogEntry {
  id: string;
  category:
    | "action_gate"
    | "ssrf"
    | "vault"
    | "approval"
    | "privacy"
    | "prompt_injection"
    | "auth"
    | "emergency_stop";
  severity: "low" | "medium" | "high";
  target: string;
  decision: "allowed" | "blocked" | "approval_required";
  reason: string;
  timestamp: number;
}

export interface PerformanceSnapshot {
  startupMs: number | null;
  lastNavigationMs: number | null;
  lastSubmitLatencyMs: number | null;
  lastTtftMs: number | null;
  lastTotalStreamMs: number | null;
  avgTtftMs: number | null;
  currentFps: number;
  heapUsedMb: number | null;
  qualityPreset: "auto" | "high" | "balanced" | "battery";
  resolvedTier: "high" | "balanced" | "battery";
  activeAnimationsPaused: boolean;
  cacheHits: number;
  samplesCount: number;
}

export type FeatureCompletionStatus =
  | "FULLY VERIFIED"
  | "TESTED"
  | "IMPLEMENTED"
  | "ARCHITECTURE READY"
  | "BLOCKED BY EXTERNAL REQUIREMENT"
  | "PLANNED";

export type ImplementationRealStatus = FeatureCompletionStatus;

export interface SubsystemTrackerItem {
  id: string;
  name: string;
  domain: string;
  status: FeatureCompletionStatus;
  detail: string;
}

export interface DeviceNodeSpec {
  id: string;
  name: string;
  platform: "Android" | "Windows" | "Linux" | "Browser" | "Cloud" | "Ollama" | "IoT";
  status: "Active in Browser" | "Source Included" | "Optional Endpoint" | "Future Contract";
  capabilities: string[];
  detail: string;
}

export interface FutureArchitectureSpec {
  id: string;
  name: string;
  domain: string;
  status: FeatureCompletionStatus;
  contractSummary: string;
  externalRequirement?: string;
}
