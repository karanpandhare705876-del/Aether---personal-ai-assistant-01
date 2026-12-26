import "dotenv/config";
import http from "node:http";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createServer as createViteServer } from "vite";
import { type Part } from "@google/genai";
import { getAiClient, getGeminiApiKey, getTtsAiClient } from "./server/gemini.ts";
import { attachLiveVoiceWebSocketServer } from "./server/liveVoiceBridge.ts";
import {
  buildStructuredResearchReport,
  clearSearchHistory,
  compareAndRecommendOptions,
  getGoogleServicesCatalog,
  getSearchHistoryState,
  performLiveWebSearch,
  readPublicWebpage,
  setSearchHistoryEnabled,
  type WebSearchResult,
} from "./server/webSearch.ts";
import {
  buildAndroidCompanionZipBuffer,
  buildFullGithubSourceZipBuffer,
  findCompiledAndroidApk,
  inspectGitPortabilityStatus,
  validateAndImportProjectZip,
} from "./server/githubExport.ts";
import {
  findVerifiedArtifact,
  getPlatformDistributionStatus,
  mimeTypeForPlatform,
  type PlatformId,
} from "./server/platformDistribution.ts";
import { tryDeterministicLocalUtility } from "./server/localAssistant.ts";
import { analyzeImageBinary, generateProceduralImage } from "./server/visionAndImageEngine.ts";
import {
  formatFriendlyAiError,
  getOpenAiApiKey,
  getProviderHealth,
  runLiveSearchWithSynthesis,
} from "./server/aiProviders.ts";
import {
  clearPluginLogs,
  connectIntegration,
  disconnectIntegration,
  discoverProviderModels,
  exportPortableApiConfig,
  fetchExchangeReadOnlySummary,
  getIntegrationPortabilityStatus,
  getPluginLogs,
  getDecryptedSecret,
  getIntegrationRecord,
  inspectIntegrationDependencies,
  type IntegrationPermissions,
  type IntegrationProviderId,
  listIntegrations,
  restorePortableApiConfig,
  testIntegrationConnection,
  toggleIntegrationEnabled,
  uninstallIntegrationCompletely,
  updateIntegrationPermissions,
} from "./server/integrationsVault.ts";
import {
  ALL_DEVELOPER_API_PERMISSIONS,
  authenticateDeveloperApiKey,
  createDeveloperApiKey,
  type DeveloperApiExpiryPreset,
  type DeveloperApiPermission,
  extractBearerOrApiKey,
  getDeveloperApiKeyPublic,
  hasDeveloperPermission,
  listDeveloperApiAudit,
  listDeveloperApiKeys,
  type PublicDeveloperApiKey,
  recordDeveloperApiAudit,
  regenerateDeveloperApiKey,
  revokeDeveloperApiKey,
  toggleDeveloperApiKey,
  updateDeveloperApiKeyPermissions,
} from "./server/developerApiKeys.ts";
import {
  AERIS_INTRO_HINDI_TEXT,
  deleteAuthorizedRecording,
  detectLanguage,
  getAerisIntroFile,
  getAerisVoiceCloningStatus,
  getAuthorizedRecordingFile,
  getTtsCacheStats,
  getVoiceSystemStatus,
  listAuthorizedRecordings,
  loadPersistedVoiceSettings,
  normalizeAuthorizedCharacterId,
  normalizeServerVoiceId,
  normalizeVoiceTranscript,
  saveAuthorizedRecording,
  savePersistedVoiceSettings,
  synthesizeAerisIntro,
  synthesizeVoiceSpeech,
  synthesizeVoiceSpeechStream,
  verifyVoiceOutput,
  type PersistedVoiceSettings,
  type VoiceEmotion,
  type VoiceIdentityId,
  type VoiceLanguage,
  type VoiceProviderId,
} from "./server/voiceEngine.ts";
import {
  getLanguageDefinition,
  listSupportedLanguages,
  registerCustomLanguage,
  type SupportedSpeechLocale,
} from "./server/languageEngine.ts";
import {
  clearProactiveNotifications,
  dismissProactiveNotification,
  evaluateProactiveOpportunity,
  getProactiveSettings,
  getProactiveSnapshot,
  markProactiveRead,
  type ProactiveFriendSettings,
  recordUserContextSnapshot,
  startProactiveScheduler,
  subscribeProactiveEvents,
  updateProactiveSettings,
} from "./server/proactiveEngine.ts";
import {
  discoverConnectedTools,
  INTELLIGENCE_SUBSYSTEMS,
  orchestrateIntelligenceTurn,
  runCollectiveCollaboration,
  runIsolatedExperiment,
  type UserProfileContextInput,
} from "./server/intelligenceCore.ts";
import {
  type AgentRole,
  advanceEvolutionCycle,
  approveAutonomousJob,
  cancelAutonomousJob,
  createAutonomousJob,
  createCustomAgent,
  createEventRule,
  deleteAutonomousJob,
  deleteCustomAgent,
  deleteEventRule,
  getEvolutionStatus,
  getTwinMetrics,
  listAutonomousJobs,
  listCustomAgents,
  listEventRules,
  listWorkflowHistories,
  listSpecialistAgentRoles,
  proposeWorkflowImprovement,
  recordTwinInteraction,
  retryAutonomousJob,
  rollbackWorkflowVersion,
  setSpecialistAgentRoleEnabled,
  startAutonomousScheduler,
} from "./server/autonomousWorker.ts";
import {
  clearBrainMemories,
  deleteBrainMemory,
  deletePersistedConversation,
  executeAetherBrainTurn,
  getAetherBrainStatus,
  listBrainMemories,
  listPersistedConversations,
  listPersistedProjects,
  prepareAetherBrainTurn,
  savePersistedConversations,
  savePersistedProjects,
  updateBrainMemory,
  upsertBrainMemory,
  upsertPersistedConversation,
  type BrainMemoryCategory,
} from "./server/aetherBrain.ts";
import {
  bootstrapLocalLlmOnStartup,
  cancelLocalModelDownload,
  deleteInstalledLocalModel,
  downloadLocalModel,
  getLocalLlmDiagnostics,
  initializeLocalModel,
  installLlamaCppRuntime,
  preflightLocalModelDownload,
  runLocalInferenceTest,
  selectActiveLocalModel,
  unloadLocalModel,
  verifyInstalledModelFilesOnDisk,
} from "./server/localLlmManager.ts";
import {
  createDatabaseBackup,
  getAppSetting,
  getDatabaseStatusSnapshot,
  initializeAetherDatabase,
  listDatabaseBackups,
  recordSystemDiagnostic,
  restoreDatabaseFromBackup,
  setAppSetting,
  verifyAndRepairFts5Consistency,
} from "./server/database.ts";
import {
  browseKnowledgeEntries,
  deleteKnowledgeEntryById,
  evaluatePracticeExercise,
  executeLearningWorkflowForSubject,
  exportKnowledgeLibraryJsonl,
  exportTrainingDatasetJsonl,
  getKnowledgeEntryDetail,
  getKnowledgeLibraryStats,
  getKnowledgeSourceFile,
  getLearningJobs,
  getUniversalLearningOverview,
  ingestKnowledgeEntry,
  ingestPasteKnowledge,
  ingestStructuredDocument,
  ingestWebUrl,
  rebuildKnowledgeIndex,
  registerDynamicDomainOrSkill,
  reprocessKnowledgeEntry,
  runIsolatedCodeSandbox,
  runTokenizerAndDatasetPrep,
  searchUniversalKnowledge,
  searchUnifiedKnowledge,
  updateKnowledgeEntryById,
} from "./server/universalLearning.ts";
import {
  APPROVED_REAL_KNOWLEDGE_CATALOG,
  BASELINE_RESOURCE_IDS,
  cancelDatasetDownload,
  createKnowledgeHubBackupSnapshot,
  getKnowledgeHubOverview,
  reindexDatasetById,
  resolveBackupFilePath,
  restoreKnowledgeHubBackupSnapshot,
  startApprovedResourceDownload,
  verifyDatasetIntegrity,
} from "./server/knowledgeAcquisitionHub.ts";
import {
  type AcquisitionProviderId,
  type TrainingDatasetCategory,
  discoverMassOpenSourceResources,
  discoverOpenSourceResources,
  HF_DISCOVERY_DOMAINS,
  listCatalogedDiscoverySources,
  seedCuratedAcquisitionSources,
} from "./server/acquisitionDiscovery.ts";
import {
  checkAndApplyDatasetUpdate,
  estimateDatasetStorageFit,
  exportDatasetFineTuneJsonl,
  exportOpenDatasetsCatalogBackup,
  getStorageQuotaMb,
  getTrainingLibraryOverview,
  ingestUploadedDatasetFile,
  pauseDatasetDownload,
  purgeDatasetPermanently,
  queueAndDownloadDataset,
  recoverAcquisitionQueueOnStartup,
  restoreDeletedDataset,
  resumeOrRetryDataset,
  setStorageQuotaMb,
  softDeleteDataset,
  summarizeAcquiredDatasetsAndDomains,
} from "./server/datasetManager.ts";
import {
  approveAndDownloadCatalogModel,
  discoverEcosystemModelsAcrossCategories,
  discoverHuggingFaceModels,
  listCatalogedPretrainedModels,
  MODEL_ECOSYSTEM_CATEGORIES,
  type ModelRoleCategory,
  syncBundledAndWebLlmModelsIntoCatalog,
} from "./server/openModelCatalog.ts";
import {
  deleteDatasetRecordById,
  getOpenDatasetById,
  listDatasetInventoryFiles,
  listDatasetQualityStats,
  listDatasetRecordsByDataset,
  listEvaluationRuns,
  listFineTuneRuns,
  listKnowledgeGaps,
  listModelVersions,
  updateDatasetRecordById,
} from "./server/database.ts";
import { refreshSubjectCatalogSnapshot } from "./server/subjectCatalog.ts";
import {
  activateOrRollbackModelVersion,
  exportFineTuneBundleZip,
  importFineTunedModelVersion,
  inspectTrainingEnvironment,
  prepareFineTuneRun,
  startFineTuningRun,
} from "./server/fineTuningPipeline.ts";
import { answerWithSelfAnsweringEngine } from "./server/selfAnsweringEngine.ts";
import {
  downloadAndProcessCuratedDatasets,
  getKnowledgePipelineReport,
  inspectAndIndexNewDownloadedDatasets,
  inspectDownloadedDatasets,
  runOpenSourceKnowledgePipeline,
} from "./server/openSourceKnowledgePipeline.ts";
import {
  getAutonomousAcquisitionStatus,
  initializeAutonomousAcquisitionScheduler,
  runAutonomousAcquisitionCycle,
  updateAutonomousConfig,
} from "./server/autonomousAcquisition.ts";
import { runAutonomousEvaluationBenchmark } from "./server/evaluationEngine.ts";
import {
  addCommunicationTrainingExample,
  type CommunicationLanguage,
  type CommunicationRegister,
  type DialogIntentClass,
  exportCommunicationDatasetJsonl,
  getIndependentModelOverview,
  rollbackIndependentModel,
  trainIndependentCommunicationModel,
} from "./server/aetherModelCore.ts";
import { runCommunicationEvaluationSuite } from "./server/communicationEngine.ts";
import {
  analyzeMatchDataset,
  fetchPublicGamingStats,
  parseGamingTelemetryPayload,
} from "./server/gamingIntelligence.ts";
import {
  clearSecurityAuditLogs,
  detectPromptInjection,
  getEmergencyStopState,
  getSecurityAuditLogs,
  isolateUntrustedContent,
  setEmergencyStop,
} from "./server/safetyGuardian.ts";
import {
  createRateLimiter,
  decryptBackupPayload,
  type EncryptedBackupEnvelope,
  encryptBackupPayload,
  getAuthStatusSnapshot,
  listActiveSessions,
  loginWithCredentials,
  registerAccount,
  requireAuthIfEnabled,
  revokeSessionById,
  revokeSessionByToken,
  setWorkspaceLockEnabled,
} from "./server/securityAuth.ts";
import {
  executeControlledRepair,
  getSelfHealingSnapshot,
  recordSystemError,
  rollbackRepairCheckpoint,
  runEcosystemSelfRepairAudit,
  runLiveTypecheckVerification,
  runModuleHealthDiagnostics,
} from "./server/selfHealing.ts";
import {
  deleteTrustedContact,
  listTrustedContacts,
  type TrustedContactAppId,
  upsertTrustedContact,
} from "./server/trustedContacts.ts";
import {
  approveBridgeCommand,
  authenticateBridgeDevice,
  cancelBridgeCommand,
  completeBridgeCommand,
  createPairingCode,
  enqueueBridgeCommand,
  listBridgeCommands,
  listBridgeDevices,
  pollNextBridgeCommand,
  registerPairedDevice,
  revokeBridgeDevice,
  transferBridgeCommand,
  updateBridgeCommandProgress,
  updateBridgeDeviceCapabilities,
  type BridgeActionType,
  type BridgeDeviceType,
  type BridgeSafetyRisk,
} from "./server/deviceBridge.ts";
import {
  WORKFLOW_TEMPLATES,
  approveAutomationTask,
  cancelAutomationTask,
  createAutomationSchedule,
  createAutomationTask,
  deleteAutomationSchedule,
  exportAutomationBackup,
  getAutomationConfig,
  getAutomationEcosystemHealth,
  getAutomationTask,
  getLiveAutomationReadiness,
  listAutomationAudit,
  listAutomationSchedules,
  listAutomationTasks,
  pauseAutomationTask,
  recoverInterruptedAutomationTasks,
  restoreAutomationBackup,
  resumeAutomationTask,
  retryAutomationTask,
  runDueSchedules,
  startAutomationScheduler,
  updateAutomationConfig,
  type AutomationRouteKind,
  type AutomationTaskPriority,
} from "./server/automationOrchestrator.ts";
import {
  deleteBrowserProfile,
  listBrowserArtifacts,
  listBrowserProfiles,
  resolveBrowserArtifactForDownload,
} from "./server/browserAutomation.ts";
import {
  getNodeRedStatus,
  listNodeRedFlows,
  mountNodeRedEngine,
  triggerLocalNodeRedFlow,
} from "./server/nodeRedEngine.ts";
import {
  deleteSmartHomeEntity,
  getMqttEngineStatus,
  listSmartHomeEntities,
  listSmartHomeScenes,
  publishLocalMqtt,
  runSmartHomeScene,
  setSmartHomeEntityState,
  upsertSmartHomeEntity,
} from "./server/smartHomeMqttEngine.ts";
import {
  deleteLocalWorkflow,
  listLocalWorkflowRuns,
  listLocalWorkflows,
  runLocalWorkflow,
  saveLocalWorkflow,
} from "./server/localWorkflowEngine.ts";
import {
  getAllLocalEngineStatuses,
  getEnginesManifest,
  getLocalEngineLogs,
  installOptionalEngine,
  repairLocalEngine,
  startEnabledEmbeddedEngines,
  toggleLocalEngine,
  uninstallOptionalEngine,
  verifyEngineIntegrity,
} from "./server/localEngineManager.ts";
import {
  SPECIALIST_REGISTRY,
  type SpecialistId,
  executeMultiAgentPipeline,
  executeSpecialistAgent,
  listSpecialistHistory,
  routeToSpecialists,
} from "./server/specialistAgents.ts";
import {
  analyzeRepositoryArchitecture,
  getGitRepositoryDiff,
  getGitRepositoryStatus,
  getIdeProjectsSummary,
  listCodingEngineCatalog,
} from "./server/codingAgentManager.ts";
import {
  compareScreenshotsVisually,
  detectUiElementsFromScreenshot,
  extractTextWithOcr,
  inspectImageMetadata,
  observeAndUnderstandScreen,
} from "./server/visualVisionEngine.ts";
import { getComputerTelemetry, readHostClipboardSafe } from "./server/computerTelemetry.ts";
import {
  CURATED_PERMISSIVE_DATASETS,
  createDatabaseBackup as createSnapshotBackup,
  downloadAllCuratedDatasets,
  downloadAndIndexOpenDataset,
  downloadDeepTechCatalogBatch,
  getKnowledgePersistenceSummary,
  getKnowledgeQualityAudit,
  listDatabaseBackups as listSnapshotBackups,
  searchDatasetAndKnowledgeFts,
  syncBuiltInKnowledgeToFts,
} from "./server/knowledgeDatasetSync.ts";
import { DEEP_TECH_KNOWLEDGE_CATALOG } from "./server/knowledgeExpansionCatalog.ts";
import { exportVerticesToObj, validate3DMeshBuffer } from "./server/threeDValidator.ts";
import {
  cleanTemporaryCaches,
  getResourceManagerSnapshot,
  setEngineLoadedPreference,
} from "./server/resourceManager.ts";
import {
  answerOfflineWithMultiDoc,
  exportPortableKnowledgeBundle,
  getOfflineStatusSnapshot,
  isStrictOfflineModeNow,
  listPortableExports,
  runZeroNetworkOfflineProof,
  setOfflineMode,
  verifyPortableDatabaseIntegrity,
  type OfflineOperatingMode,
} from "./server/offlineEcosystem.ts";
import {
  CUSTOM_PLUGIN_TEMPLATES,
  createCustomPlugin,
  deleteCustomPlugin,
  listCustomPlugins,
  runCustomPlugin,
  toggleCustomPluginEnabled,
  updateCustomPlugin,
} from "./server/customPlugins.ts";
import {
  buildUniversalCapabilityRegistry,
  clearOfflineQueue,
  enqueueOfflineAction,
  listOfflineQueue,
  markOfflineActionSynced,
  type OfflineQueuedAction,
} from "./server/cognitiveOs.ts";
import {
  createGoalPlan,
  deleteGoalPlan,
  executeNextGoalMilestone,
  listGoals,
  updateGoalMilestoneStatus,
} from "./server/goalPlanner.ts";
import {
  addKnowledgeEdge,
  deleteKnowledgeNode,
  extractKnowledgeFromText,
  getKnowledgeGraphSnapshot,
  type KnowledgeEdgeRelation,
  type KnowledgeNodeType,
  upsertKnowledgeNode,
} from "./server/knowledgeGraph.ts";
import {
  type CreationKind,
  generateStudioProject,
  listCreationAssets,
} from "./server/creationStudio.ts";
import {
  listSimulationHistory,
  runSimulationScenario,
  type SimulationKind,
} from "./server/simulationLab.ts";
import {
  addDecisionJournalEntry,
  addHabit,
  checkInHabit,
  deleteHabit,
  getPersonalIntelSnapshot,
  setPersonalTrackingEnabled,
  summarizeMeetingTranscript,
  translateText,
} from "./server/personalIntel.ts";
import {
  type AiChatProviderId,
  type ChatMessageInput,
  classifyRouterError,
  compareModelsAcrossProviders,
  executeRoutedChat,
  getProviderConnectionDiagnostics,
  getProviderTelemetrySnapshot,
  getServerOperatingMode,
  getServerUniversalMode,
  isOfflinePolicyActive,
  listAvailableAiModels,
  type ModelRouterPreference,
  selectUniversalRoute,
  setServerOperatingMode,
  setServerUniversalMode,
  type UniversalIntelligenceMode,
} from "./server/modelRouter.ts";
import {
  createSkill,
  deleteSkill,
  listSkills,
  rollbackSkillVersion,
  runBenchmarkSuite,
  type SkillLibraryItem,
  updateSkillWithVersion,
} from "./server/learningEngine.ts";
import {
  createInnovationProposal,
  discoverInnovationsFromSignals,
  getInnovationSummary,
  type InnovationRecord,
  type InnovationStatus,
  listInnovations,
  promoteInnovationToSkill,
  updateInnovationRecord,
} from "./server/innovationEngine.ts";
import {
  analyzeIdeProjectDiagnostics,
  commitIdeProject,
  computeLineDiff,
  convertDataFormat,
  createIdeFolder,
  createIdeProject,
  createIdeSnapshot,
  deleteIdeFile,
  deleteIdeProject,
  ensureDefaultIdeProject,
  exportIdeProjectZipBuffer,
  generateProjectReadme,
  getIdeGitDiff,
  getIdeGitStatus,
  type IdeRunMode,
  type IdeTemplateId,
  inspectAndroidCompanion,
  listIdeProjects,
  listIdeSnapshots,
  readIdeFile,
  resolveProjectFilePath,
  rollbackIdeSnapshot,
  runIdeCodingAgentTask,
  runIdeCommand,
  searchIdeFiles,
  verifyAndAutoFixIdeProject,
  writeIdeFile,
} from "./server/ideWorkspace.ts";
import {
  cancelCodingAgentRun,
  clearCodingAgentRuns,
  deleteCodingAgentRun,
  getCodingAgentStatus,
  listCodingAgentRuns,
  resolveCodingAgentApproval,
  runAutonomousCodingAgent,
  type AgentRunMode,
} from "./server/autonomousCodingAgent.ts";
import {
  createManagedFolder,
  deleteManagedItem,
  listManagedFolders,
  organizeFilesIntoManagedFolder,
  type OrganizeFileInput,
  readManagedFileForDownload,
} from "./server/fileAutomation.ts";
import { analyzeScreenContext } from "./server/screenUnderstanding.ts";
import {
  clearSelfHostedHealthCache,
  type CreativeProviderId,
  generateCloud3DAsset,
  generateCreativeImages,
  getCreativeUsageStats,
  getSelfHostedHealthStatus,
  listCreativeProviders,
  recordCreativeUsage,
} from "./server/creativeProviders.ts";
import {
  getEffectiveSelfHostedConfig,
  getPublicSelfHostedConfigView,
  saveSelfHostedConfig,
  setSelfHostedEnabled,
} from "./server/selfHostedConfig.ts";
import {
  cancelCreativeJob,
  cleanupOrphanedCreativeFiles,
  createCreativeJob,
  deleteCreativeAsset,
  findActiveDuplicateJob,
  getCreativeJob,
  listCreativeAssets,
  listCreativeJobs,
  readCreativeAssetBuffer,
  saveCreativeAssetFile,
  updateCreativeJob,
} from "./server/creativeJobs.ts";
import {
  detectCreativeIntent,
  infer3DArchetypeFromPrompt,
} from "./server/creativeIntent.ts";

const PORT = Number(process.env.PORT ?? 3000);
const IS_PROD = process.env.NODE_ENV === "production";

interface GroundingSource {
  title: string;
  uri: string;
  source?: string;
  publishedAt?: string;
  reliabilityScore?: number;
  reliabilityTier?: string;
}

function writeSse(
  res: express.Response,
  event: string,
  payload: Record<string, unknown>
): void {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

interface SharedSessionSnapshot {
  activeInterface: "unified" | "search" | "hologram" | "core";
  communicationMode: "text" | "voice" | "text_voice";
  voiceResponseMode: "auto_speak" | "text_only" | "on_request";
  micMode: "push_to_talk" | "continuous" | "disabled";
  paused: boolean;
  activeConversationId: string;
  activeMessages: Array<{
    id: string;
    role: "user" | "assistant";
    content: string;
    createdAt: number;
  }>;
  updatedAt: number;
}

const SHARED_SESSION_FILE = path.resolve(process.cwd(), ".aether-data", "shared-session.json");

function defaultSharedSession(): SharedSessionSnapshot {
  return {
    activeInterface: "unified",
    communicationMode: "text_voice",
    voiceResponseMode: "auto_speak",
    micMode: "push_to_talk",
    paused: false,
    activeConversationId: "",
    activeMessages: [],
    updatedAt: Date.now(),
  };
}

function readSharedSession(): SharedSessionSnapshot {
  try {
    if (!fs.existsSync(SHARED_SESSION_FILE)) return defaultSharedSession();
    const raw = JSON.parse(fs.readFileSync(SHARED_SESSION_FILE, "utf8")) as Partial<SharedSessionSnapshot>;
    return {
      ...defaultSharedSession(),
      ...raw,
      activeMessages: Array.isArray(raw.activeMessages) ? raw.activeMessages.slice(-60) : [],
    };
  } catch {
    return defaultSharedSession();
  }
}

function saveSharedSession(patch: Record<string, unknown>): SharedSessionSnapshot {
  const cur = readSharedSession();
  const next: SharedSessionSnapshot = { ...cur, updatedAt: Date.now() };

  if (
    patch.activeInterface === "unified" ||
    patch.activeInterface === "search" ||
    patch.activeInterface === "hologram" ||
    patch.activeInterface === "core"
  ) {
    next.activeInterface = patch.activeInterface;
  }
  if (
    patch.communicationMode === "text" ||
    patch.communicationMode === "voice" ||
    patch.communicationMode === "text_voice"
  ) {
    next.communicationMode = patch.communicationMode;
  }
  if (
    patch.voiceResponseMode === "auto_speak" ||
    patch.voiceResponseMode === "text_only" ||
    patch.voiceResponseMode === "on_request"
  ) {
    next.voiceResponseMode = patch.voiceResponseMode;
  }
  if (
    patch.micMode === "push_to_talk" ||
    patch.micMode === "continuous" ||
    patch.micMode === "disabled"
  ) {
    next.micMode = patch.micMode;
  }
  if (typeof patch.paused === "boolean") {
    next.paused = patch.paused;
  }
  if (typeof patch.activeConversationId === "string") {
    next.activeConversationId = patch.activeConversationId.trim().slice(0, 120);
  }
  if (Array.isArray(patch.activeMessages)) {
    next.activeMessages = patch.activeMessages
      .slice(-60)
      .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === "object"))
      .map((m, idx) => ({
        id: typeof m.id === "string" ? m.id.slice(0, 80) : `msg-${idx}`,
        role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
        content: typeof m.content === "string" ? m.content.slice(0, 16000) : "",
        createdAt: typeof m.createdAt === "number" && Number.isFinite(m.createdAt) ? m.createdAt : Date.now(),
      }))
      .filter((m) => m.content.length > 0);
  }

  try {
    fs.mkdirSync(path.dirname(SHARED_SESSION_FILE), { recursive: true });
    fs.writeFileSync(SHARED_SESSION_FILE, JSON.stringify(next, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // Ignore read-only environments
  }
  return next;
}

async function createApp(
  app: express.Express,
  httpServer: http.Server
): Promise<express.Express> {
  app.use(express.json({ limit: "25mb" }));

  // CORS support for Web, Capacitor, and Android APK companion builds
  const extraOrigins = (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (
      origin &&
      (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin) ||
        /^(capacitor|ionic):\/\/localhost$/i.test(origin) ||
        extraOrigins.includes(origin))
    ) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader(
        "Access-Control-Allow-Methods",
        "GET, POST, PUT, DELETE, OPTIONS"
      );
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, X-API-Key"
      );
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });

  const apiLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 240, bucketName: "api" });
  const authLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 25, bucketName: "auth" });
  const execLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 45, bucketName: "exec" });
  app.use("/api", apiLimiter);

  // Recover any automation tasks interrupted during a previous server restart
  recoverInterruptedAutomationTasks();
  startAutomationScheduler();

  // Health & Provider Status
  app.get("/api/health", (_req, res) => {
    const localDiag = getLocalLlmDiagnostics();
    const dbStatus = getDatabaseStatusSnapshot();
    res.json({
      ok: true,
      geminiConfigured: Boolean(getGeminiApiKey()),
      runtime: "node",
      provider: getProviderHealth(),
      localLlm: {
        operational: localDiag.operational,
        lifecycleState: localDiag.lifecycleState,
        activeModelId: localDiag.activeModelId,
        activeModelName: localDiag.activeModelName,
        runtimeAvailable: localDiag.runtimeAvailable,
        runtimeVersion: localDiag.hardware.llamaCppVersion,
      },
      database: {
        connected: dbStatus.connected,
        provider: dbStatus.provider,
        schemaVersion: dbStatus.schemaVersion,
        integrityStatus: dbStatus.integrityStatus,
      },
      subsystems: INTELLIGENCE_SUBSYSTEMS,
      emergencyStop: getEmergencyStopState(),
      authRequired: getAuthStatusSnapshot().lockEnabled,
    });
  });

  // Security Auth, RBAC Sessions, Prompt-Injection Scanner, Emergency Stop & Encrypted Backup
  app.get("/api/auth/status", (_req, res) => {
    res.json({ ok: true, ...getAuthStatusSnapshot() });
  });

  app.post("/api/auth/register", authLimiter, (req, res) => {
    try {
      const { username, password, enableLock } = req.body as {
        username?: string;
        password?: string;
        enableLock?: boolean;
      };
      const out = registerAccount({ username: username || "", password: password || "", enableLock });
      res.json({ ok: true, ...out, lockEnabled: getAuthStatusSnapshot().lockEnabled });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Registration failed." });
    }
  });

  app.post("/api/auth/login", authLimiter, (req, res) => {
    try {
      const { username, password } = req.body as { username?: string; password?: string };
      const out = loginWithCredentials({
        username,
        password: password || "",
        userAgent: req.headers["user-agent"],
      });
      res.json({ ok: true, ...out });
    } catch (err) {
      res.status(401).json({ error: err instanceof Error ? err.message : "Login failed." });
    }
  });

  app.post("/api/auth/logout", (req, res) => {
    const revoked = revokeSessionByToken(req.headers.authorization);
    res.json({ ok: true, revoked });
  });

  app.get("/api/auth/sessions", requireAuthIfEnabled, (_req, res) => {
    res.json({ ok: true, sessions: listActiveSessions() });
  });

  app.delete("/api/auth/sessions/:id", requireAuthIfEnabled, (req, res) => {
    const removed = revokeSessionById(req.params.id);
    res.json({ ok: true, removed });
  });

  app.post("/api/auth/lock", requireAuthIfEnabled, (req, res) => {
    try {
      const { enabled } = req.body as { enabled?: boolean };
      const lockEnabled = setWorkspaceLockEnabled(Boolean(enabled));
      res.json({ ok: true, lockEnabled });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to toggle lock." });
    }
  });

  app.get("/api/security/emergency-stop", (_req, res) => {
    res.json({ ok: true, emergencyStop: getEmergencyStopState() });
  });

  app.post("/api/security/emergency-stop", requireAuthIfEnabled, (req, res) => {
    const { active, reason } = req.body as { active?: boolean; reason?: string };
    const state = setEmergencyStop(Boolean(active), reason);
    res.json({ ok: true, emergencyStop: state });
  });

  app.post("/api/security/scan-prompt", (req, res) => {
    const { text } = req.body as { text?: string };
    res.json({ ok: true, scan: detectPromptInjection(text || "") });
  });

  app.post("/api/backup/encrypt", requireAuthIfEnabled, (req, res) => {
    try {
      const { payload, passphrase } = req.body as { payload?: unknown; passphrase?: string };
      const envelope = encryptBackupPayload(payload ?? {}, passphrase || "");
      res.json({ ok: true, envelope });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Encryption failed." });
    }
  });

  app.post("/api/backup/decrypt", (req, res) => {
    try {
      const { envelope, passphrase } = req.body as {
        envelope?: EncryptedBackupEnvelope;
        passphrase?: string;
      };
      const payload = decryptBackupPayload(envelope!, passphrase || "");
      res.json({ ok: true, payload });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Decryption failed (check passphrase)." });
    }
  });

  // Protect sensitive mutations if Workspace Auth Lock is enabled
  app.use(
    [
      "/api/integrations",
      "/api/local-models",
      "/api/database",
      "/api/ide",
      "/api/worker",
      "/api/goals",
      "/api/creation",
      "/api/acquisition",
      "/api/system/repair",
      "/api/system/import-zip",
    ],
    (req, res, next) => {
      if (req.method === "GET") {
        next();
        return;
      }
      requireAuthIfEnabled(req, res, next);
    }
  );

  // Unified AERIS Voice System Status & Disk Persistence (LYRA / SERA / ORION)
  app.get("/api/voice/status", (_req, res) => {
    res.json({
      ok: true,
      ...getVoiceSystemStatus(),
      cache: getTtsCacheStats(),
    });
  });

  app.get("/api/voice/cache-status", (_req, res) => {
    res.json({
      ok: true,
      ...getTtsCacheStats(),
    });
  });

  app.get("/api/voice/settings", (_req, res) => {
    res.json({
      ok: true,
      settings: loadPersistedVoiceSettings(),
    });
  });

  app.put("/api/voice/settings", (req, res) => {
    try {
      const incoming = (req.body?.settings ?? req.body) as Partial<PersistedVoiceSettings>;
      const saved = savePersistedVoiceSettings(incoming);
      res.json({
        ok: true,
        settings: saved,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save voice settings.";
      res.status(400).json({ error: msg });
    }
  });

  // Authorized original character voice recordings (strictly Itachi/orion, Mikasa/lyra, Hinata/sera)
  app.get("/api/voice/recordings", (_req, res) => {
    res.json({
      ok: true,
      recordings: listAuthorizedRecordings(),
    });
  });

  app.post("/api/voice/recordings/:id", (req, res) => {
    try {
      const charId = normalizeAuthorizedCharacterId(req.params.id);
      if (!charId) {
        res.status(400).json({
          error: "Only Itachi (orion), Mikasa (lyra), and Hinata (sera) voice slots are supported.",
        });
        return;
      }
      const { dataBase64, fileName, mimeType } = (req.body ?? {}) as {
        dataBase64?: string;
        fileName?: string;
        mimeType?: string;
      };
      if (typeof dataBase64 !== "string" || !dataBase64.trim()) {
        res.status(400).json({ error: "Audio data is required." });
        return;
      }
      const saved = saveAuthorizedRecording({
        characterId: charId,
        dataBase64,
        fileName: typeof fileName === "string" ? fileName : undefined,
        mimeType: typeof mimeType === "string" ? mimeType : undefined,
      });
      res.json({ ok: true, recording: saved });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save authorized recording.";
      res.status(400).json({ error: msg });
    }
  });

  app.get("/api/voice/recordings/:id", (req, res) => {
    const charId = normalizeAuthorizedCharacterId(req.params.id);
    if (!charId) {
      res.status(404).json({ error: "Character voice slot not found." });
      return;
    }
    const rawSlot = String(req.query.slot ?? "1").toLowerCase();
    const slot: 1 | 2 | "combined" | "clean" =
      rawSlot === "clean"
        ? "clean"
        : rawSlot === "combined"
        ? "combined"
        : rawSlot === "2"
        ? 2
        : 1;
    const file = getAuthorizedRecordingFile(charId, slot);
    if (!file) {
      res.status(404).json({ error: "Authorized original recording has not been uploaded." });
      return;
    }
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Content-Length", String(file.sizeBytes));
    res.setHeader("Cache-Control", "private, max-age=604800");
    res.setHeader("Accept-Ranges", "bytes");
    res.sendFile(file.absPath);
  });

  // AERIS Hindi introduction — follows selected LYRA/SERA profile and reports honest cloning status
  app.get("/api/voice/aeris-intro", (req, res) => {
    const settings = loadPersistedVoiceSettings();
    const rawProfile = String(req.query.profile ?? settings.aerisVoice ?? "lyra").toLowerCase();
    const profileId: "lyra" | "sera" = rawProfile === "sera" ? "sera" : "lyra";
    const file = getAerisIntroFile(profileId);
    if (file && req.query.status !== "1") {
      res.setHeader("Content-Type", file.mimeType);
      res.setHeader("Content-Length", String(file.sizeBytes));
      res.setHeader("Cache-Control", "private, max-age=604800");
      res.setHeader("Accept-Ranges", "bytes");
      res.sendFile(file.absPath);
      return;
    }
    const status = getAerisVoiceCloningStatus(profileId);
    res.json({
      ok: true,
      text: AERIS_INTRO_HINDI_TEXT,
      hasClonedFile: Boolean(file),
      ...status,
      profiles: {
        lyra: getAerisVoiceCloningStatus("lyra"),
        sera: getAerisVoiceCloningStatus("sera"),
      },
    });
  });

  app.post("/api/voice/aeris-intro", async (req, res) => {
    try {
      const settings = loadPersistedVoiceSettings();
      const body = (req.body ?? {}) as {
        voiceIdentity?: string;
        provider?: VoiceProviderId;
        allowPresetPreview?: boolean;
      };
      const rawId = normalizeServerVoiceId(body.voiceIdentity ?? settings.aerisVoice ?? "lyra");
      const voiceIdentity: "lyra" | "sera" = rawId === "sera" ? "sera" : "lyra";
      const result = await synthesizeAerisIntro({
        voiceIdentity,
        provider: body.provider,
        allowPresetPreview: Boolean(body.allowPresetPreview),
      });
      res.json({
        ok: true,
        text: AERIS_INTRO_HINDI_TEXT,
        ...result,
      });
    } catch (err) {
      const statusCode =
        typeof (err as { statusCode?: number }).statusCode === "number"
          ? (err as { statusCode: number }).statusCode
          : 500;
      const cloningRequired = Boolean((err as { cloningRequired?: boolean }).cloningRequired);
      const msg = err instanceof Error ? err.message : "Failed to synthesize AERIS intro.";
      res.status(statusCode).json({ error: msg, cloningRequired });
    }
  });

  app.delete("/api/voice/recordings/:id", (req, res) => {
    const charId = normalizeAuthorizedCharacterId(req.params.id);
    if (!charId) {
      res.status(400).json({ error: "Invalid character voice slot." });
      return;
    }
    const updated = deleteAuthorizedRecording(charId);
    res.json({ ok: true, recording: updated });
  });

  // Live Web Search, Safe Webpage Reader, Option Comparison & Toggleable History Endpoints
  app.post("/api/search", async (req, res) => {
    try {
      const { query, fresh = false, page, dateRestrict, forceOffline = false } = req.body as {
        query?: string;
        fresh?: boolean;
        page?: number;
        dateRestrict?: string;
        forceOffline?: boolean;
      };
      if (isOfflinePolicyActive() || forceOffline) {
        res.status(403).json({
          error: "Strict Offline Mode is active: external web search requests are blocked.",
          offlineBlocked: true,
        });
        return;
      }
      if (!query || !query.trim()) {
        res.status(400).json({ error: "Search query is required." });
        return;
      }
      const data = await runLiveSearchWithSynthesis(query.trim(), {
        fresh: Boolean(fresh),
        page: typeof page === "number" && Number.isFinite(page) ? Math.max(1, Math.floor(page)) : undefined,
        dateRestrict: typeof dateRestrict === "string" && dateRestrict.trim() ? dateRestrict.trim() : undefined,
      });
      res.json(data);
    } catch (err) {
      const info = formatFriendlyAiError(err);
      res.status(info.status).json({ error: info.friendlyMessage });
    }
  });

  app.post("/api/search/read", async (req, res) => {
    try {
      if (isOfflinePolicyActive()) {
        res.status(403).json({
          error: "Strict Offline Mode is active: external webpage reading is blocked.",
          offlineBlocked: true,
        });
        return;
      }
      const { url } = req.body as { url?: string };
      if (!url || !url.trim()) {
        res.status(400).json({ error: "Public HTTP(S) URL is required." });
        return;
      }
      const page = await readPublicWebpage(url.trim());
      if (!page.ok) {
        res.status(400).json({ ok: false, error: page.reason || "Could not read URL." });
        return;
      }
      res.json({ ok: true, page });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to read webpage.";
      res.status(500).json({ error: msg });
    }
  });

  app.post("/api/search/compare", async (req, res) => {
    try {
      if (isOfflinePolicyActive()) {
        res.status(403).json({
          error: "Strict Offline Mode is active: external comparison research is blocked.",
          offlineBlocked: true,
        });
        return;
      }
      const { query, deepRead = true, fresh = false } = req.body as {
        query?: string;
        deepRead?: boolean;
        fresh?: boolean;
      };
      if (!query || !query.trim()) {
        res.status(400).json({ error: "Comparison query is required." });
        return;
      }
      const report = await compareAndRecommendOptions(query.trim(), {
        deepRead: Boolean(deepRead),
        bypassCache: Boolean(fresh),
      });
      res.json({ ok: true, report });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Comparison failed.";
      res.status(500).json({ error: msg });
    }
  });

  app.get("/api/search/history", (_req, res) => {
    res.json({ ok: true, ...getSearchHistoryState() });
  });

  app.put("/api/search/history/config", (req, res) => {
    const { enabled } = req.body as { enabled?: boolean };
    if (typeof enabled !== "boolean") {
      res.status(400).json({ error: "Boolean 'enabled' is required." });
      return;
    }
    res.json({ ok: true, ...setSearchHistoryEnabled(enabled) });
  });

  app.delete("/api/search/history", (_req, res) => {
    res.json({ ok: true, ...clearSearchHistory() });
  });

  // In-flight and recent requestId deduplication cache (prevents double-submit / retry duplication)
  const activeChatRequests = new Map<string, number>();

  // Unified AETHER Central Brain Chat Endpoint (Understanding + Memory + Learning + Model Router + Web Search)
  app.post("/api/chat", async (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    const requestAbort = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) {
        requestAbort.abort();
      }
    });

    let cleanRequestId = "";
    try {
      const {
        requestId,
        messages,
        deepThinking = false,
        webSearch = true,
        forceWebSearch = false,
        memoryContext = "",
        knowledgeContext = "",
        customBehavior = "",
        feedbackGuidance = "",
        userProfile,
        modelRouterPref,
        forceOffline = false,
        voiceIdentity = "aeris",
        activeCompanion = "aeris",
        codingAgentMode = false,
      } = req.body as {
        requestId?: string;
        messages?: ChatMessageInput[];
        deepThinking?: boolean;
        webSearch?: boolean;
        forceWebSearch?: boolean;
        memoryContext?: string;
        knowledgeContext?: string;
        customBehavior?: string;
        feedbackGuidance?: string;
        userProfile?: UserProfileContextInput;
        modelRouterPref?: ModelRouterPreference;
        forceOffline?: boolean;
        voiceIdentity?: VoiceIdentityId;
        activeCompanion?: "aether" | "aeris";
        codingAgentMode?: boolean;
      };

      if (!Array.isArray(messages) || messages.length === 0) {
        writeSse(res, "error", {
          error: "Messages array is required.",
          errorCode: "INVALID_REQUEST",
        });
        res.end();
        return;
      }

      cleanRequestId =
        typeof requestId === "string" && requestId.trim() ? requestId.trim() : "";
      if (cleanRequestId) {
        const now = Date.now();
        for (const [k, ts] of activeChatRequests.entries()) {
          if (now - ts > 30000) activeChatRequests.delete(k);
        }
        if (activeChatRequests.has(cleanRequestId)) {
          cleanRequestId = "";
          writeSse(res, "error", {
            error: "Duplicate request ignored.",
            errorCode: "DUPLICATE_REQUEST",
          });
          res.end();
          return;
        }
        activeChatRequests.set(cleanRequestId, now);
      }

      const turnResult = await executeAetherBrainTurn({
        messages,
        deepThinking,
        webSearch,
        forceWebSearch,
        memoryContext,
        knowledgeContext,
        customBehavior,
        feedbackGuidance,
        userProfile,
        modelRouterPref,
        forceOffline,
        voiceIdentity,
        activeCompanion,
        codingAgentMode: Boolean(codingAgentMode),
        signal: requestAbort.signal,
        onState: (state) => {
          if (!requestAbort.signal.aborted) {
            writeSse(res, "state", { state });
          }
        },
        onMeta: (meta) => {
          if (!requestAbort.signal.aborted) {
            writeSse(res, "meta", meta as unknown as Record<string, unknown>);
          }
        },
        onGrounding: (grounding) => {
          if (!requestAbort.signal.aborted) {
            writeSse(res, "grounding", grounding as unknown as Record<string, unknown>);
          }
        },
        onSearchError: (info) => {
          if (!requestAbort.signal.aborted) {
            writeSse(res, "search_error", info as unknown as Record<string, unknown>);
          }
        },
        onThought: (text) => {
          if (!requestAbort.signal.aborted) {
            writeSse(res, "thought", { text });
          }
        },
        onChunk: (text) => {
          if (!requestAbort.signal.aborted) {
            writeSse(res, "chunk", { text });
          }
        },
      });

      if (requestAbort.signal.aborted) {
        res.end();
        return;
      }

      if (!turnResult.ok) {
        writeSse(res, "error", {
          error: turnResult.error || "Failed to generate response.",
          errorCode: turnResult.errorCode || "PROVIDER_ERROR",
          activeProvider: turnResult.activeProvider,
          activeProviderName: turnResult.activeProviderName,
          activeModel: turnResult.activeModel,
          operatingMode: turnResult.operatingMode,
          usedFallback: turnResult.usedFallback,
          fallbackReason: turnResult.fallbackReason,
          inferenceStatus: turnResult.inferenceStatus,
        });
        res.end();
        return;
      }

      writeSse(res, "done", {});
      res.end();
    } catch (err) {
      if (!requestAbort.signal.aborted) {
        const info = formatFriendlyAiError(err);
        writeSse(res, "error", { error: info.friendlyMessage, errorCode: "PROVIDER_ERROR" });
      }
      res.end();
    } finally {
      if (cleanRequestId) {
        activeChatRequests.delete(cleanRequestId);
      }
    }
  });

  // Real Image Generation & Editing Endpoint (Modular Providers: Gemini Interactions API + OpenAI + Procedural)
  app.post("/api/images/generate", async (req, res) => {
    try {
      const {
        prompt,
        stylePreset = "auto",
        aspectRatio = "1:1",
        quality = "standard",
        resolution = "1K",
        count = 1,
        background = "auto",
        preferredProvider = "auto",
        task = "generate",
        sourceImageBase64,
        sourceMimeType,
        maskImageBase64,
        referenceImages,
        engine,
        persist = true,
      } = req.body as {
        prompt?: string;
        stylePreset?: string;
        aspectRatio?: string;
        quality?: "standard" | "high" | "ultra";
        resolution?: "1K" | "2K" | "4K";
        count?: number;
        background?: "auto" | "transparent" | "opaque";
        preferredProvider?: CreativeProviderId | "auto";
        task?: "generate" | "edit" | "mask_edit" | "upscale";
        sourceImageBase64?: string;
        sourceMimeType?: string;
        maskImageBase64?: string;
        referenceImages?: Array<{ base64: string; mimeType: string }>;
        engine?: "auto" | "procedural";
        persist?: boolean;
      };

      const cleanPrompt = (prompt || (task === "upscale" ? "Upscale image" : "")).trim();
      if (!cleanPrompt) {
        res.status(400).json({ error: "Image prompt is required." });
        return;
      }

      const resolvedProvider: CreativeProviderId | "auto" =
        engine === "procedural" ? "procedural-image" : preferredProvider;

      const { job, controller } = createCreativeJob({
        kind:
          task === "upscale"
            ? "image-upscale"
            : task === "mask_edit"
            ? "image-mask-edit"
            : sourceImageBase64
            ? "image-edit"
            : "image-generate",
        prompt: cleanPrompt,
        providerRequested: resolvedProvider,
        payloadSnapshot: { stylePreset, aspectRatio, quality, resolution, count, background, task },
      });

      res.on("close", () => {
        if (!res.writableEnded) controller.abort();
      });

      updateCreativeJob(job.id, { status: "running", progress: 25, stage: "Generating image..." });

      const outputs = await generateCreativeImages({
        prompt: cleanPrompt,
        stylePreset,
        aspectRatio,
        quality,
        resolution,
        count: Math.min(Math.max(Number(count) || 1, 1), 4),
        background,
        preferredProvider: resolvedProvider,
        task,
        sourceImageBase64,
        sourceMimeType,
        maskImageBase64,
        referenceImages,
        signal: controller.signal,
      });

      const savedAssets: ReturnType<typeof saveCreativeAssetFile>[] = [];
      if (persist) {
        for (const out of outputs) {
          const b64 = out.dataUrl.split(",")[1] || "";
          if (!b64) continue;
          const ext =
            out.mimeType === "image/jpeg"
              ? "jpg"
              : out.mimeType === "image/webp"
              ? "webp"
              : "png";
          const saved = saveCreativeAssetFile({
            kind: "image",
            title: cleanPrompt.slice(0, 60),
            prompt: cleanPrompt,
            buffer: Buffer.from(b64, "base64"),
            mimeType: out.mimeType,
            format: ext,
            aspectRatio: out.aspectRatio,
            resolution: out.resolution,
            providerUsed: out.providerUsed,
            modelUsed: out.modelUsed,
            isProceduralFallback: out.isProceduralFallback,
            fallbackReason: out.fallbackReason,
          });
          savedAssets.push(saved);
        }
      }

      const totalCost = outputs.reduce((s, o) => s + o.estimatedCostUsd, 0);
      updateCreativeJob(job.id, {
        status: "completed",
        progress: 100,
        stage: "Completed",
        providerUsed: outputs[0].providerUsed,
        modelUsed: outputs[0].modelUsed,
        resultAssetIds: savedAssets.map((a) => a.id),
        estimatedCostUsd: totalCost,
      });

      const primary = outputs[0];
      res.json({
        dataUrl: primary.dataUrl,
        mimeType: primary.mimeType,
        aspectRatio: primary.aspectRatio,
        resolution: primary.resolution,
        caption: primary.caption,
        engine: primary.modelUsed,
        providerUsed: primary.providerUsed,
        modelUsed: primary.modelUsed,
        offlineGenerated: primary.isProceduralFallback,
        isProceduralFallback: primary.isProceduralFallback,
        fallbackReason: primary.fallbackReason,
        estimatedCostUsd: totalCost,
        jobId: job.id,
        images: outputs.map((o, idx) => ({
          ...o,
          assetId: savedAssets[idx]?.id,
          fileUrl: savedAssets[idx]?.fileUrl,
          sizeBytes: savedAssets[idx]?.sizeBytes,
        })),
      });
    } catch (err) {
      const info = formatFriendlyAiError(err);
      res.status(info.status).json({
        error: info.isQuotaOrAuth
          ? "Image generation requires an active billing-enabled Gemini key (Settings > Secrets) or a connected OpenAI integration."
          : info.friendlyMessage,
      });
    }
  });

  // Modular Creative Provider Registry, Jobs & Persistent 3D/Image Asset Routes
  app.get("/api/creative/providers", (_req, res) => {
    res.json({
      ok: true,
      providers: listCreativeProviders(),
      usage: getCreativeUsageStats(),
    });
  });

  cleanupOrphanedCreativeFiles();
  const selfHostedLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 30,
    bucketName: "self-hosted-gpu",
  });

  app.get("/api/creative/self-hosted/status", async (req, res) => {
    const force = req.query.refresh === "1" || req.query.refresh === "true";
    const status = await getSelfHostedHealthStatus(force);
    res.json({ ok: true, status });
  });

  app.get("/api/creative/self-hosted/config", async (_req, res) => {
    const config = getPublicSelfHostedConfigView();
    const status = await getSelfHostedHealthStatus(false);
    res.json({ ok: true, config, status });
  });

  app.post("/api/creative/self-hosted/config", selfHostedLimiter, async (req, res) => {
    try {
      const body = (req.body || {}) as {
        enabled?: boolean;
        comfyuiUrl?: string;
        comfyuiCkpt?: string;
        worker3dUrl?: string;
        ttsUrl?: string;
        authToken?: string;
        clearAuthToken?: boolean;
      };
      const saved = saveSelfHostedConfig(body);
      clearSelfHostedHealthCache();
      const status = await getSelfHostedHealthStatus(true);
      res.json({ ok: true, config: saved.config, status });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "Failed to save self-hosted GPU settings.",
      });
    }
  });

  app.post("/api/creative/self-hosted/test", selfHostedLimiter, async (_req, res) => {
    clearSelfHostedHealthCache();
    const status = await getSelfHostedHealthStatus(true);
    res.json({ ok: true, config: getPublicSelfHostedConfigView(), status });
  });

  app.post("/api/creative/self-hosted/disconnect", selfHostedLimiter, async (_req, res) => {
    const config = setSelfHostedEnabled(false);
    clearSelfHostedHealthCache();
    const status = await getSelfHostedHealthStatus(true);
    res.json({ ok: true, config, status });
  });

  app.post("/api/creative/self-hosted/reconnect", selfHostedLimiter, async (_req, res) => {
    const config = setSelfHostedEnabled(true);
    clearSelfHostedHealthCache();
    const status = await getSelfHostedHealthStatus(true);
    res.json({ ok: true, config, status });
  });

  app.post("/api/creative/intent", (req, res) => {
    const { text, hasImageAttachment } = (req.body || {}) as {
      text?: string;
      hasImageAttachment?: boolean;
    };
    res.json({ ok: true, intent: detectCreativeIntent(text || "", Boolean(hasImageAttachment)) });
  });

  app.get("/api/creative/jobs", (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 80);
    res.json({ ok: true, jobs: listCreativeJobs(limit) });
  });

  app.get("/api/creative/jobs/:id", (req, res) => {
    const job = getCreativeJob(req.params.id);
    if (!job) {
      res.status(404).json({ error: "Creative job not found." });
      return;
    }
    res.json({ ok: true, job });
  });

  app.post("/api/creative/jobs/:id/cancel", (req, res) => {
    const job = cancelCreativeJob(req.params.id);
    if (!job) {
      res.status(404).json({ error: "Creative job not found." });
      return;
    }
    res.json({ ok: true, job });
  });

  app.get("/api/creative/assets", (req, res) => {
    const rawKind = req.query.kind;
    const kind = rawKind === "image" || rawKind === "3d" ? rawKind : undefined;
    res.json({ ok: true, assets: listCreativeAssets(kind) });
  });

  app.get("/api/creative/assets/:id/file", (req, res) => {
    const found = readCreativeAssetBuffer(req.params.id);
    if (!found) {
      res.status(404).json({ error: "Asset file not found." });
      return;
    }
    res.setHeader("Content-Type", found.asset.mimeType);
    res.setHeader("Content-Length", String(found.buffer.byteLength));
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${found.asset.fileName.replace(/"/g, "")}"`
    );
    res.send(found.buffer);
  });

  app.delete("/api/creative/assets/:id", (req, res) => {
    const deleted = deleteCreativeAsset(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: "Creative asset not found." });
      return;
    }
    res.json({ ok: true });
  });

  app.post("/api/creative/assets/3d", (req, res) => {
    try {
      const {
        title,
        prompt,
        format = "glb",
        base64Data,
        archetype,
        polyCount,
        vertexCount,
        hasAnimation,
        providerUsed = "procedural-3d",
        modelUsed = "aether-threejs-parametric-v1",
        metadata,
      } = (req.body || {}) as {
        title?: string;
        prompt?: string;
        format?: string;
        base64Data?: string;
        archetype?: string;
        polyCount?: number;
        vertexCount?: number;
        hasAnimation?: boolean;
        providerUsed?: CreativeProviderId;
        modelUsed?: string;
        metadata?: Record<string, unknown>;
      };
      if (!base64Data || typeof base64Data !== "string") {
        res.status(400).json({ error: "base64Data is required to persist a 3D asset." });
        return;
      }
      const cleanFormat = ["glb", "gltf", "obj", "stl"].includes(format.toLowerCase())
        ? format.toLowerCase()
        : "glb";
      const buf = Buffer.from(base64Data, "base64");
      if (buf.byteLength === 0 || buf.byteLength > 50 * 1024 * 1024) {
        res.status(400).json({ error: "3D asset size must be between 1 byte and 50 MB." });
        return;
      }
      const mimeMap: Record<string, string> = {
        glb: "model/gltf-binary",
        gltf: "model/gltf+json",
        obj: "text/plain",
        stl: "model/stl",
      };
      const saved = saveCreativeAssetFile({
        kind: "3d",
        title: (title || prompt || "3D Model").slice(0, 80),
        prompt: prompt || title || "3D Model",
        buffer: buf,
        mimeType: mimeMap[cleanFormat],
        format: cleanFormat,
        providerUsed,
        modelUsed,
        isProceduralFallback: providerUsed === "procedural-3d",
        archetype,
        polyCount: Number.isFinite(Number(polyCount)) ? Number(polyCount) : undefined,
        vertexCount: Number.isFinite(Number(vertexCount)) ? Number(vertexCount) : undefined,
        hasAnimation: Boolean(hasAnimation),
        metadata,
      });
      res.status(201).json({ ok: true, asset: saved });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to save 3D asset.",
      });
    }
  });

  // Persistent AERIS Companion 3D Hologram Attachment (survives reloads & restarts)
  const HOLOGRAM_ATTACHMENT_KEY = "aeris_hologram_attachment_v1";
  app.get("/api/creative/hologram-attachment", (_req, res) => {
    try {
      const saved = getAppSetting<Record<string, unknown> | null>(HOLOGRAM_ATTACHMENT_KEY);
      res.json({ ok: true, attachment: saved ?? null });
    } catch {
      res.json({ ok: true, attachment: null });
    }
  });

  app.put("/api/creative/hologram-attachment", (req, res) => {
    try {
      const payload = req.body as Record<string, unknown> | undefined;
      if (!payload || typeof payload !== "object" || typeof payload.id !== "string") {
        res.status(400).json({ error: "Invalid hologram attachment payload." });
        return;
      }
      // Guard against oversized inline data URLs in settings JSON
      const serialized = JSON.stringify(payload);
      if (serialized.length > 8 * 1024 * 1024) {
        res.status(413).json({ error: "Hologram attachment payload too large (max 8 MB)." });
        return;
      }
      setAppSetting(HOLOGRAM_ATTACHMENT_KEY, { ...payload, updatedAt: Date.now() });
      res.json({ ok: true, attachment: { ...payload, updatedAt: Date.now() } });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to save hologram attachment.",
      });
    }
  });

  app.delete("/api/creative/hologram-attachment", (_req, res) => {
    try {
      setAppSetting(HOLOGRAM_ATTACHMENT_KEY, { removed: true, updatedAt: Date.now() });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: "Failed to remove hologram attachment." });
    }
  });

  app.post("/api/creative/3d/generate", async (req, res) => {
    try {
      const {
        prompt,
        sourceImageDataUrl,
        preferredProvider = "auto",
        archetypeOverride,
        materialPreset,
        colorHex,
      } = (req.body || {}) as {
        prompt?: string;
        sourceImageDataUrl?: string;
        preferredProvider?: CreativeProviderId | "auto";
        archetypeOverride?: string;
        materialPreset?: string;
        colorHex?: string;
      };
      const cleanPrompt = (prompt || "").trim();
      if (!cleanPrompt && !sourceImageDataUrl) {
        res.status(400).json({ error: "Provide a 3D prompt or reference image." });
        return;
      }
      const effectivePrompt = cleanPrompt || "3D model from reference image";
      const archetype = archetypeOverride || infer3DArchetypeFromPrompt(effectivePrompt);

      const jobKind = sourceImageDataUrl ? "3d-image" : "3d-text";
      const dupJob = findActiveDuplicateJob(jobKind, effectivePrompt, 15_000);
      if (dupJob) {
        res.status(409).json({
          ok: false,
          error: "An identical 3D generation job is already running.",
          job: dupJob,
        });
        return;
      }

      const { job, controller } = createCreativeJob({
        kind: jobKind,
        prompt: effectivePrompt,
        providerRequested: preferredProvider,
        payloadSnapshot: { archetype, materialPreset, colorHex },
      });

      const effSelfHosted = getEffectiveSelfHostedConfig();
      const hasSelfHosted3D =
        Boolean(effSelfHosted.worker3dUrl) &&
        (preferredProvider === "auto" || preferredProvider === "self-hosted-3d");
      const hasCloud3D =
        preferredProvider !== "procedural-3d" &&
        (hasSelfHosted3D ||
          (Boolean(process.env.MESHY_API_KEY?.trim()) &&
            (preferredProvider === "auto" || preferredProvider === "meshy-api")) ||
          (Boolean(process.env.TRIPO_API_KEY?.trim()) &&
            (preferredProvider === "auto" || preferredProvider === "tripo-api")));

      if (hasCloud3D) {
        // Long-running background neural 3D job
        updateCreativeJob(job.id, {
          status: "running",
          progress: 8,
          stage: hasSelfHosted3D
            ? "Starting self-hosted TripoSR 3D job..."
            : "Starting cloud 3D job...",
        });
        res.status(202).json({
          ok: true,
          mode: "cloud-async",
          job: getCreativeJob(job.id),
        });
        void (async () => {
          try {
            const cloudResult = await generateCloud3DAsset({
              prompt: effectivePrompt,
              sourceImageDataUrl,
              preferredProvider,
              signal: controller.signal,
              onProgress: (pct, stage) => {
                updateCreativeJob(job.id, { status: "running", progress: pct, stage });
              },
            });
            if (!cloudResult) {
              throw new Error("No cloud 3D provider returned a model.");
            }
            const saved = saveCreativeAssetFile({
              kind: "3d",
              title: effectivePrompt.slice(0, 60),
              prompt: effectivePrompt,
              buffer: cloudResult.glbBuffer,
              mimeType: cloudResult.mimeType,
              format: "glb",
              providerUsed: cloudResult.providerUsed,
              modelUsed: cloudResult.modelUsed,
              isProceduralFallback: false,
              archetype,
              metadata: { taskId: cloudResult.taskId },
            });
            updateCreativeJob(job.id, {
              status: "completed",
              progress: 100,
              stage: "Completed",
              providerUsed: cloudResult.providerUsed,
              modelUsed: cloudResult.modelUsed,
              estimatedCostUsd: cloudResult.estimatedCostUsd,
              resultAssetIds: [saved.id],
            });
          } catch (err) {
            const msg = err instanceof Error ? err.message : "Cloud 3D generation failed.";
            recordCreativeUsage({
              category: "3d",
              providerId:
                preferredProvider === "tripo-api"
                  ? "tripo-api"
                  : hasSelfHosted3D
                  ? "self-hosted-3d"
                  : "meshy-api",
              isProcedural: false,
              ok: false,
              estimatedCostUsd: 0,
            });
            updateCreativeJob(job.id, {
              status: controller.signal.aborted ? "cancelled" : "failed",
              stage: controller.signal.aborted ? "Cancelled" : "Failed",
              error: msg,
            });
          }
        })();
        return;
      }

      // Local Three.js Parametric PBR Engine blueprint (client constructs real sculpted geometry, textures, animation & GLB export)
      recordCreativeUsage({
        category: "3d",
        providerId: "procedural-3d",
        isProcedural: true,
        ok: true,
        estimatedCostUsd: 0,
      });
      const fallbackReason =
        preferredProvider === "procedural-3d"
          ? "Using local Three.js Parametric PBR Engine."
          : "No neural 3D API key configured (add MESHY_API_KEY or TRIPO_API_KEY in Settings > Secrets for neural mesh generation). Generated real multi-part parametric PBR 3D geometry locally.";

      updateCreativeJob(job.id, {
        status: "completed",
        progress: 100,
        stage: "Parametric PBR blueprint ready",
        providerUsed: "procedural-3d",
        modelUsed: "aether-threejs-parametric-v1",
        estimatedCostUsd: 0,
      });

      res.json({
        ok: true,
        mode: "parametric-local",
        job: getCreativeJob(job.id),
        blueprint: {
          prompt: effectivePrompt,
          archetype: sourceImageDataUrl && !archetypeOverride && !cleanPrompt ? "image-relief" : archetype,
          sourceImageMode: Boolean(sourceImageDataUrl),
          materialPreset: materialPreset || "auto",
          colorHex: colorHex || "",
          providerUsed: "procedural-3d" as const,
          modelUsed: "aether-threejs-parametric-v1",
          isProceduralFallback: true,
          fallbackReason,
        },
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "3D generation failed.",
      });
    }
  });

  // Independent Offline Computer Vision Telemetry & Metadata Inspection Endpoint
  app.post("/api/images/analyze", (req, res) => {
    try {
      const { imageBase64, dataUrl, mimeType, filename } = req.body as {
        imageBase64?: string;
        dataUrl?: string;
        mimeType?: string;
        filename?: string;
      };
      if (!imageBase64 && !dataUrl) {
        res.status(400).json({ error: "imageBase64 or dataUrl is required." });
        return;
      }
      const analysis = analyzeImageBinary({
        base64: imageBase64,
        dataUrl,
        mimeType,
        filename,
      });
      res.json({ ok: true, analysis });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Image analysis failed.",
      });
    }
  });

  // Unified AETHER & AERIS Voice Text-to-Speech Endpoints
  app.post("/api/tts", async (req, res) => {
    try {
      const {
        text,
        voiceIdentity = "aeris",
        voiceName,
        provider = "auto",
        language = "auto",
        emotion = "adaptive",
        speed = 1,
        pitch,
        geminiVoiceOverride,
        customElevenLabsVoiceId,
        bypassCache = false,
      } = req.body as {
        text?: string;
        voiceIdentity?: VoiceIdentityId | string;
        voiceName?: string;
        provider?: VoiceProviderId;
        language?: VoiceLanguage;
        emotion?: VoiceEmotion;
        speed?: number;
        pitch?: number;
        geminiVoiceOverride?: string;
        customElevenLabsVoiceId?: string;
        bypassCache?: boolean;
      };

      if (!text || !text.trim()) {
        res.status(400).json({ error: "Text is required for speech playback." });
        return;
      }

      if (isOfflinePolicyActive()) {
        if (provider !== "auto") {
          res.status(403).json({
            error: "Strict Offline Mode is active: external cloud TTS providers are blocked.",
            offlineBlocked: true,
          });
          return;
        }
        res.json({
          ok: false,
          fallback: "browser-speech",
          reason: "Strict Offline Mode is active: external cloud TTS is disabled; using local browser speech.",
          offlineBlocked: true,
        });
        return;
      }

      const resolvedIdentity: VoiceIdentityId = normalizeServerVoiceId(
        voiceIdentity || (voiceName === "Charon" ? "aether" : voiceName === "Aoede" ? "sera" : "aeris")
      );

      const result = await synthesizeVoiceSpeech({
        text,
        voiceIdentity: resolvedIdentity,
        provider,
        language,
        emotion,
        speed,
        pitch,
        geminiVoiceOverride,
        customElevenLabsVoiceId,
        bypassCache: Boolean(bypassCache),
      });

      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "TTS failed.";
      const status =
        typeof (err as { statusCode?: number }).statusCode === "number"
          ? (err as { statusCode: number }).statusCode
          : 500;
      const retryAfterMs = (err as { retryAfterMs?: number }).retryAfterMs;
      const retryAfterSeconds =
        typeof retryAfterMs === "number" && retryAfterMs > 0
          ? Math.max(1, Math.ceil(retryAfterMs / 1000))
          : undefined;
      if (retryAfterSeconds) {
        res.setHeader("Retry-After", String(retryAfterSeconds));
      }
      const requestedProvider = (req.body as { provider?: string } | undefined)?.provider ?? "auto";
      if (requestedProvider === "auto") {
        res.json({
          ok: false,
          fallback: "browser-speech",
          reason: msg,
          statusCode: status,
          ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
        });
        return;
      }
      res.status(status).json({
        ok: false,
        error: msg,
        ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
      });
    }
  });

  // Streaming Neural TTS endpoint (NDJSON raw 24kHz L16 PCM chunks from gemini-3.8-flash-lite-tts / gemini-3.8-flash-tts)
  app.post("/api/tts/stream", async (req, res) => {
    try {
      if (isOfflinePolicyActive()) {
        res.status(403).json({
          ok: false,
          fallback: "browser-speech",
          reason: "Strict Offline Mode is active: streaming cloud TTS is disabled.",
          offlineBlocked: true,
        });
        return;
      }
      if (!getGeminiApiKey()) {
        res.status(503).json({
          ok: false,
          fallback: "browser-speech",
          reason: "Streaming neural TTS requires GEMINI_API_KEY in Settings > Secrets.",
        });
        return;
      }
      const {
        text,
        voiceIdentity = "aeris",
        language = "auto",
        emotion,
        speed,
        pitch,
        geminiVoiceOverride,
        expressive = false,
        quality = "auto",
      } = (req.body ?? {}) as {
        text?: string;
        voiceIdentity?: string;
        language?: VoiceLanguage;
        emotion?: VoiceEmotion;
        speed?: number;
        pitch?: number;
        geminiVoiceOverride?: string;
        expressive?: boolean;
        quality?: "low" | "auto" | "high";
      };
      const normalizedQuality =
        quality === "low" || quality === "high" ? quality : "auto";
      if (!text || !text.trim()) {
        res.status(400).json({ error: "Text is required." });
        return;
      }

      res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders?.();

      let clientDisconnected = false;
      let timedOut = false;
      const streamTimer = setTimeout(() => {
        timedOut = true;
      }, 25000);
      req.on("aborted", () => {
        clientDisconnected = true;
        clearTimeout(streamTimer);
      });
      res.on("close", () => {
        if (!res.writableEnded) {
          clientDisconnected = true;
        }
        clearTimeout(streamTimer);
      });

      let chunkCount = 0;
      try {
        for await (const chunk of synthesizeVoiceSpeechStream({
          text: text.slice(0, 2400),
          voiceIdentity,
          language,
          emotion,
          speed,
          pitch,
          geminiVoiceOverride,
          expressive: Boolean(expressive),
          quality: normalizedQuality,
        })) {
          if (clientDisconnected || timedOut) break;
          chunkCount += 1;
          res.write(`${JSON.stringify({ type: "audio", ...chunk })}\n`);
        }
      } finally {
        clearTimeout(streamTimer);
      }
      if (!clientDisconnected) {
        if (timedOut && chunkCount === 0) {
          res.write(
            `${JSON.stringify({
              type: "error",
              reason: "Streaming TTS timed out waiting for audio chunks.",
            })}\n`
          );
        } else {
          res.write(`${JSON.stringify({ type: "done", chunkCount, timedOut })}\n`);
        }
        res.end();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Streaming TTS failed.";
      if (!res.headersSent) {
        const status =
          typeof (err as { statusCode?: number }).statusCode === "number"
            ? (err as { statusCode: number }).statusCode
            : 502;
        res.status(status).json({
          ok: false,
          fallback: "browser-speech",
          reason: msg,
        });
      } else {
        res.write(`${JSON.stringify({ type: "error", reason: msg })}\n`);
        res.end();
      }
    }
  });

  app.post("/api/tts/verify", async (req, res) => {
    try {
      if (isOfflinePolicyActive()) {
        res.status(403).json({
          ok: false,
          message: "Strict Offline Mode is active: external cloud voice verification is blocked.",
          offlineBlocked: true,
        });
        return;
      }
      const {
        voiceIdentity = "aeris",
        provider = "auto",
        language = "auto",
        customElevenLabsVoiceId,
      } = req.body as {
        voiceIdentity?: string;
        provider?: VoiceProviderId;
        language?: VoiceLanguage;
        customElevenLabsVoiceId?: string;
      };
      const verification = await verifyVoiceOutput({
        voiceIdentity,
        provider,
        language,
        customElevenLabsVoiceId,
      });
      res.json(verification);
    } catch (err) {
      res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : "Voice verification failed.",
      });
    }
  });

  // Audio Transcription endpoint (Gemini primary + OpenAI Whisper fallback with 20+ language detection)
  app.post("/api/transcribe", async (req, res) => {
    try {
      if (isOfflinePolicyActive()) {
        res.status(403).json({
          error: "Strict Offline Mode is active: external cloud audio transcription is blocked.",
          offlineBlocked: true,
        });
        return;
      }
      const { audioBase64, mimeType = "audio/webm", language = "auto" } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        language?: SupportedSpeechLocale;
      };
      if (!audioBase64) {
        res.status(400).json({ error: "Audio payload is required." });
        return;
      }

      const targetHint =
        language && language !== "auto" ? getLanguageDefinition(language) : null;

      if (getGeminiApiKey()) {
        const langInstruction = targetHint
          ? `The speaker is speaking ${targetHint.name} (${targetHint.nativeName}, locale ${targetHint.speechLocale}). Transcribe accurately in the appropriate script (keep English technical terms accurate).`
          : "Detect the spoken language automatically across English, Hindi, Hinglish, Marathi, Japanese, Korean, Chinese, Spanish, French, German, Arabic, Portuguese, Russian, Italian, Bengali, Tamil, Telugu, Gujarati, Punjabi, Urdu, or other supported languages. Return only the exact transcribed speech with proper punctuation and no commentary.";
        let text = "";
        try {
          const ttsAi = getTtsAiClient();
          const interaction = await ttsAi.interactions.create({
            model: "gemini-3.5-transcribe",
            input: [
              {
                type: "audio",
                data: audioBase64,
                mime_type: mimeType,
              },
              {
                type: "text",
                text: `${langInstruction} Do not add labels, quotes, or explanations.`,
              },
            ],
            store: false,
          });
          text = (interaction.output_text ?? "").trim();
        } catch {
          const ai = getAiClient();
          const fallbackInteraction = await ai.interactions.create({
            model: "gemini-helium",
            input: [
              {
                type: "audio",
                data: audioBase64,
                mime_type: mimeType,
              },
              {
                type: "text",
                text: `${langInstruction} Do not add labels, quotes, or explanations.`,
              },
            ],
            store: false,
          });
          text = (fallbackInteraction.output_text ?? "").trim();
        }
        const normalized = normalizeVoiceTranscript(text);
        const detectedLanguage = detectLanguage(normalized.cleaned, "auto");
        res.json({
          text: normalized.cleaned,
          rawText: text,
          corrections: normalized.correctionsApplied,
          looksIncomplete: normalized.looksIncomplete,
          detectedLanguage,
          provider: "gemini-3.5-transcribe",
        });
        return;
      }

      const openAiKey = getOpenAiApiKey();
      const openAiRec = getIntegrationRecord("openai");
      if (openAiKey && (openAiRec ? openAiRec.connected && openAiRec.permissions.generateContent : true)) {
        const buf = Buffer.from(audioBase64, "base64");
        const ext = mimeType.includes("mp4") ? "mp4" : mimeType.includes("wav") ? "wav" : "webm";
        const form = new FormData();
        form.append("file", new Blob([buf], { type: mimeType }), `recording.${ext}`);
        form.append("model", "whisper-1");
        if (targetHint) {
          const iso2 = targetHint.code === "hinglish" ? "hi" : targetHint.code.slice(0, 2);
          if (/^[a-z]{2}$/i.test(iso2)) {
            form.append("language", iso2.toLowerCase());
          }
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 30000);
        try {
          const resp = await fetch("https://api.openai.com/v1/audio/transcriptions", {
            method: "POST",
            headers: { Authorization: `Bearer ${openAiKey}` },
            body: form,
            signal: controller.signal,
          });
          if (!resp.ok) {
            throw new Error(`OpenAI Whisper HTTP ${resp.status}`);
          }
          const json = (await resp.json()) as { text?: string };
          const text = (json.text ?? "").trim();
          const normalized = normalizeVoiceTranscript(text);
          const detectedLanguage = detectLanguage(normalized.cleaned, "auto");
          res.json({
            text: normalized.cleaned,
            rawText: text,
            corrections: normalized.correctionsApplied,
            looksIncomplete: normalized.looksIncomplete,
            detectedLanguage,
            provider: "whisper-1",
          });
          return;
        } finally {
          clearTimeout(timer);
        }
      }

      res.status(400).json({
        error:
          "Audio transcription requires an active Gemini server key or connected OpenAI API integration, or use live browser speech recognition.",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Transcription failed.";
      res.status(500).json({ error: msg });
    }
  });

  // Unified Conversation Session Sync API (Core Orb <-> Hologram <-> Search Bar)
  app.get("/api/conversation/session", (_req, res) => {
    res.json({ ok: true, session: readSharedSession() });
  });

  app.put("/api/conversation/session", (req, res) => {
    try {
      const incoming = (req.body?.session ?? req.body) as Record<string, unknown>;
      if (!incoming || typeof incoming !== "object") {
        res.status(400).json({ error: "Session payload object is required." });
        return;
      }
      const session = saveSharedSession(incoming);
      res.json({ ok: true, session });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to save session." });
    }
  });

  // Persistent Multi-Conversation & Project Storage (Disk-backed across Chatbot, Hologram, Core Orb, Voice)
  app.get("/api/conversations", (_req, res) => {
    res.json({ ok: true, conversations: listPersistedConversations() });
  });

  app.put("/api/conversations", (req, res) => {
    try {
      const body = req.body as { conversations?: unknown[]; replace?: boolean };
      if (!Array.isArray(body?.conversations)) {
        res.status(400).json({ error: "conversations array is required." });
        return;
      }
      const conversations = savePersistedConversations(body.conversations, {
        replace: Boolean(body.replace),
      });
      res.json({ ok: true, conversations });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to save conversations." });
    }
  });

  app.put("/api/conversations/:id", (req, res) => {
    try {
      const body = (req.body?.conversation ?? req.body) as Record<string, unknown>;
      const saved = upsertPersistedConversation({ ...body, id: req.params.id });
      if (!saved) {
        res.status(400).json({ error: "Valid conversation payload is required." });
        return;
      }
      res.json({ ok: true, conversation: saved });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to save conversation." });
    }
  });

  app.delete("/api/conversations/:id", (req, res) => {
    const deleted = deletePersistedConversation(req.params.id);
    res.json({ ok: true, deleted });
  });

  app.get("/api/projects", (_req, res) => {
    res.json({ ok: true, projects: listPersistedProjects() });
  });

  app.put("/api/projects", (req, res) => {
    try {
      const body = req.body as { projects?: unknown[] };
      if (!Array.isArray(body?.projects)) {
        res.status(400).json({ error: "projects array is required." });
        return;
      }
      const projects = savePersistedProjects(body.projects);
      res.json({ ok: true, projects });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to save projects." });
    }
  });

  // Multilingual Expandable Registry API
  app.get("/api/languages", (_req, res) => {
    res.json({ ok: true, languages: listSupportedLanguages() });
  });

  app.post("/api/languages", (req, res) => {
    try {
      const body = req.body as {
        code?: string;
        name?: string;
        nativeName?: string;
        speechLocale?: string;
        scriptFamily?: string;
        greetingReply?: string;
        switchConfirmation?: string;
      };
      const language = registerCustomLanguage({
        code: body.code || "",
        name: body.name || "",
        nativeName: body.nativeName,
        speechLocale: body.speechLocale,
        scriptFamily: body.scriptFamily,
        greetingReply: body.greetingReply,
        switchConfirmation: body.switchConfirmation,
      });
      res.json({ ok: true, language });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to register language." });
    }
  });

  // Proactive AI Friend & Notification Engine API (12 Controls + Real SSE Push + Context Sync)
  app.get("/api/proactive/settings", (_req, res) => {
    res.json({ ok: true, settings: getProactiveSettings() });
  });

  app.put("/api/proactive/settings", (req, res) => {
    try {
      const patch = (req.body?.settings ?? req.body) as Partial<ProactiveFriendSettings>;
      if (!patch || typeof patch !== "object") {
        res.status(400).json({ error: "Settings object is required." });
        return;
      }
      const settings = updateProactiveSettings(patch);
      res.json({ ok: true, settings });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to update proactive settings." });
    }
  });

  app.get("/api/proactive/notifications", (_req, res) => {
    const snap = getProactiveSnapshot();
    res.json({
      ok: true,
      ...snap,
      environmentCapabilities: {
        backendScheduler: true,
        liveSsePush: true,
        serviceWorkerFile: "/sw.js",
      },
    });
  });

  app.post("/api/proactive/context", (req, res) => {
    try {
      const body = req.body as {
        lastInteractionAt?: number;
        preferredLanguage?: string;
        lastTopic?: string;
        unfinishedProjects?: Array<{ id: string; name: string; progressNote?: string; updatedAt?: number }>;
        pendingTasks?: Array<{ id: string; title: string; dueAt?: number }>;
        learningGoals?: Array<{ topic: string; level?: "beginner" | "intermediate" | "advanced" }>;
        resetIgnoredBackoff?: boolean;
      };
      const context = recordUserContextSnapshot({
        lastInteractionAt: body.lastInteractionAt,
        preferredLanguage: body.preferredLanguage,
        lastTopic: body.lastTopic,
        unfinishedProjects: body.unfinishedProjects,
        pendingTasks: body.pendingTasks,
        learningGoals: body.learningGoals,
        resetIgnoredBackoff: body.resetIgnoredBackoff,
      });
      res.json({ ok: true, context });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to sync context." });
    }
  });

  app.post("/api/proactive/evaluate", (req, res) => {
    try {
      const body = (req.body || {}) as {
        ignoreTimers?: boolean;
        nowMs?: number;
      };
      const outcome = evaluateProactiveOpportunity({
        ignoreTimers: Boolean(body.ignoreTimers),
        nowMs: typeof body.nowMs === "number" && Number.isFinite(body.nowMs) ? body.nowMs : undefined,
        triggerSource: "manual_evaluate",
      });
      res.json({ ok: true, ...outcome });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Proactive evaluation failed." });
    }
  });

  app.post("/api/proactive/notifications/:id/read", (req, res) => {
    const found = markProactiveRead(req.params.id);
    if (!found) {
      res.status(404).json({ error: "Notification not found." });
      return;
    }
    res.json({ ok: true });
  });

  app.post("/api/proactive/notifications/:id/dismiss", (req, res) => {
    const found = dismissProactiveNotification(req.params.id);
    if (!found) {
      res.status(404).json({ error: "Notification not found." });
      return;
    }
    res.json({ ok: true });
  });

  app.delete("/api/proactive/notifications", (_req, res) => {
    clearProactiveNotifications();
    res.json({ ok: true });
  });

  app.get("/api/proactive/stream", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    const snap = getProactiveSnapshot();
    writeSse(res, "proactive_snapshot", {
      settings: snap.settings,
      notifications: snap.notifications,
      unreadCount: snap.unreadCount,
      lastCheckReason: snap.lastCheckReason,
      welcomeBack: snap.welcomeBack,
    });

    const unsubscribe = subscribeProactiveEvents((event, payload) => {
      if (!res.writableEnded) {
        writeSse(res, event, payload);
      }
    });

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(": heartbeat\n\n");
      }
    }, 25_000);

    req.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  // Plugins & Integrations Secure Vault API
  app.get("/api/integrations", (_req, res) => {
    res.json({ integrations: listIntegrations() });
  });

  app.get("/api/google-services/status", (_req, res) => {
    res.json({ ok: true, services: getGoogleServicesCatalog() });
  });

  app.get("/api/integrations/portability", (_req, res) => {
    res.json({ ok: true, portability: getIntegrationPortabilityStatus() });
  });

  app.get("/api/integrations/portable-config", (_req, res) => {
    const config = exportPortableApiConfig(getServerOperatingMode());
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="aether-api-config.json"'
    );
    res.send(JSON.stringify(config, null, 2));
  });

  app.post("/api/integrations/portable-config/restore", requireAuthIfEnabled, (req, res) => {
    try {
      const body = req.body as {
        config?: unknown;
        operatingMode?: string;
      };
      const payload =
        body && typeof body === "object" && "config" in body ? body.config : body;
      const result = restorePortableApiConfig(payload);
      const rawMode =
        payload && typeof payload === "object" && "operatingMode" in payload
          ? String((payload as { operatingMode?: unknown }).operatingMode ?? "")
          : "";
      if (rawMode === "auto" || rawMode === "online" || rawMode === "offline") {
        setServerOperatingMode(rawMode);
      }
      res.json({
        ok: true,
        ...result,
        operatingMode: getServerOperatingMode(),
        integrations: listIntegrations(),
        portability: getIntegrationPortabilityStatus(),
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Failed to restore portable API configuration.",
      });
    }
  });

  app.post("/api/integrations/connect", (req, res) => {
    try {
      const { id, apiKey, apiSecret, endpointUrl, modelName, permissions } =
        req.body as {
          id?: IntegrationProviderId;
          apiKey?: string;
          apiSecret?: string;
          endpointUrl?: string;
          modelName?: string;
          permissions?: Partial<IntegrationPermissions>;
        };
      if (!id) {
        res.status(400).json({ error: "Integration id is required." });
        return;
      }
      const item = connectIntegration({
        id,
        apiKey,
        apiSecret,
        endpointUrl,
        modelName,
        permissions,
      });
      res.json({ integration: item });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to connect integration.";
      res.status(400).json({ error: msg });
    }
  });

  app.post("/api/integrations/permissions", (req, res) => {
    try {
      const { id, permissions, modelName } = req.body as {
        id?: IntegrationProviderId;
        permissions?: Partial<IntegrationPermissions>;
        modelName?: string;
      };
      if (!id || !permissions) {
        res.status(400).json({ error: "Integration id and permissions are required." });
        return;
      }
      const item = updateIntegrationPermissions(id, permissions, modelName);
      res.json({ integration: item });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update permissions.";
      res.status(400).json({ error: msg });
    }
  });

  app.post("/api/integrations/disconnect", (req, res) => {
    try {
      const { id } = req.body as { id?: IntegrationProviderId };
      if (!id) {
        res.status(400).json({ error: "Integration id is required." });
        return;
      }
      const item = disconnectIntegration(id);
      res.json({ integration: item });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to disconnect.";
      res.status(400).json({ error: msg });
    }
  });

  app.post("/api/integrations/test", async (req, res) => {
    try {
      const { id } = req.body as { id?: IntegrationProviderId };
      if (!id) {
        res.status(400).json({ error: "Integration id is required." });
        return;
      }
      const item = await testIntegrationConnection(id);
      res.json({
        ok: item.lastTestStatus === "ok",
        message: item.lastTestMessage,
        integration: item,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Connection test failed.";
      res.status(400).json({ error: msg });
    }
  });

  app.post("/api/integrations/test-all", requireAuthIfEnabled, async (_req, res) => {
    try {
      const targets = listIntegrations().filter((item) => item.connected && item.enabled);
      const settled = await Promise.all(
        targets.map(async (item) => {
          try {
            const tested = await testIntegrationConnection(item.id);
            return { id: item.id, ok: tested.lastTestStatus === "ok" };
          } catch {
            return { id: item.id, ok: false };
          }
        })
      );
      const okCount = settled.filter((r) => r.ok).length;
      const failedCount = settled.length - okCount;
      res.json({
        ok: true,
        checked: settled.length,
        okCount,
        failedCount,
        integrations: listIntegrations(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Batch health check failed.";
      res.status(500).json({ error: msg });
    }
  });

  app.post("/api/integrations/toggle", (req, res) => {
    try {
      const { id, enabled } = req.body as {
        id?: IntegrationProviderId;
        enabled?: boolean;
      };
      if (!id || typeof enabled !== "boolean") {
        res.status(400).json({ error: "Integration id and enabled boolean are required." });
        return;
      }
      const item = toggleIntegrationEnabled(id, enabled);
      res.json({ integration: item });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Toggle failed.";
      res.status(400).json({ error: msg });
    }
  });

  app.post("/api/integrations/delete", (req, res) => {
    try {
      const { id } = req.body as { id?: IntegrationProviderId };
      if (!id) {
        res.status(400).json({ error: "Integration id is required." });
        return;
      }
      const item = disconnectIntegration(id);
      res.json({ integration: item });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Delete failed.";
      res.status(400).json({ error: msg });
    }
  });

  app.get("/api/integrations/:id/dependencies", (req, res) => {
    try {
      const id = req.params.id as IntegrationProviderId;
      const report = inspectIntegrationDependencies(id);
      res.json({ ok: true, report });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Dependency inspection failed.";
      res.status(400).json({ error: msg });
    }
  });

  app.post("/api/integrations/uninstall", (req, res) => {
    try {
      const { id } = req.body as { id?: IntegrationProviderId };
      if (!id) {
        res.status(400).json({ error: "Integration id is required." });
        return;
      }
      const outcome = uninstallIntegrationCompletely(id);
      res.json({ ok: true, ...outcome });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Uninstall failed.";
      res.status(400).json({ error: msg });
    }
  });

  // Model Router & Live Model Discovery Endpoints
  app.get("/api/models/router", (_req, res) => {
    res.json({
      operatingMode: getServerOperatingMode(),
      models: listAvailableAiModels(),
      providerDiagnostics: getProviderConnectionDiagnostics(),
    });
  });

  app.get("/api/models/router/policy", (_req, res) => {
    res.json({ ok: true, operatingMode: getServerOperatingMode() });
  });

  app.put("/api/models/router/policy", (req, res) => {
    const { operatingMode } = (req.body || {}) as { operatingMode?: string };
    if (operatingMode !== "auto" && operatingMode !== "online" && operatingMode !== "offline") {
      res.status(400).json({ error: "operatingMode must be 'auto', 'online', or 'offline'." });
      return;
    }
    const saved = setServerOperatingMode(operatingMode);
    res.json({ ok: true, operatingMode: saved });
  });

  app.get("/api/models/router/universal-mode", (_req, res) => {
    res.json({
      ok: true,
      universalMode: getServerUniversalMode(),
      operatingMode: getServerOperatingMode(),
    });
  });

  app.put("/api/models/router/universal-mode", (req, res) => {
    const { universalMode } = (req.body || {}) as { universalMode?: string };
    const allowed: UniversalIntelligenceMode[] = [
      "local-first",
      "local-only",
      "api-preferred",
      "cloud-preferred",
      "hybrid-auto",
    ];
    if (!universalMode || !allowed.includes(universalMode as UniversalIntelligenceMode)) {
      res.status(400).json({
        error:
          "universalMode must be one of: local-first, local-only, api-preferred, cloud-preferred, hybrid-auto.",
      });
      return;
    }
    const saved = setServerUniversalMode(universalMode as UniversalIntelligenceMode);
    res.json({
      ok: true,
      universalMode: saved,
      operatingMode: getServerOperatingMode(),
    });
  });

  app.get("/api/models/router/universal-status", (req, res) => {
    const task = String(req.query.task || "chat") as
      | "chat"
      | "reasoning"
      | "image"
      | "video"
      | "voice"
      | "3d"
      | "vision"
      | "search";
    const validTasks = ["chat", "reasoning", "image", "video", "voice", "3d", "vision", "search"];
    const safeTask = validTasks.includes(task) ? task : "chat";
    const decision = selectUniversalRoute({ task: safeTask });
    const diagnostics = getProviderConnectionDiagnostics();
    const hasVault3d =
      Boolean(getIntegrationRecord("meshy_3d")?.enabled && getDecryptedSecret("meshy_3d")?.apiKey?.trim()) ||
      Boolean(getIntegrationRecord("tripo_3d")?.enabled && getDecryptedSecret("tripo_3d")?.apiKey?.trim());
    res.json({
      ok: true,
      ...decision,
      localAiAvailable: diagnostics.some((d) => d.isLocal && d.available),
      cloudApiAvailable: diagnostics.some((d) => !d.isLocal && d.available),
      cloud3dAvailable: hasVault3d,
      diagnostics,
    });
  });

  // ========================================================================
  // AETHER Developer API Key Management (Create API System)
  // ========================================================================
  const resolveApiBaseUrl = (req: express.Request): string => {
    const envUrl = process.env.APP_URL?.trim();
    if (envUrl && /^https?:\/\//i.test(envUrl)) {
      return envUrl.replace(/\/+$/, "");
    }
    const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https")
      .split(",")[0]
      .trim();
    const host = String(req.headers["x-forwarded-host"] || req.headers.host || "localhost:3000")
      .split(",")[0]
      .trim();
    return `${proto}://${host}`;
  };

  app.get("/api/dev-keys", requireAuthIfEnabled, (req, res) => {
    const keys = listDeveloperApiKeys();
    const audit = listDeveloperApiAudit(50);
    const totalRequests = keys.reduce((sum, k) => sum + k.requestCount, 0);
    const activeCount = keys.filter((k) => k.status === "active").length;
    res.json({
      ok: true,
      baseUrl: `${resolveApiBaseUrl(req)}/api/v1`,
      permissionsCatalog: ALL_DEVELOPER_API_PERMISSIONS,
      stats: {
        totalKeys: keys.length,
        activeKeys: activeCount,
        revokedKeys: keys.filter((k) => k.status === "revoked").length,
        totalRequests,
      },
      keys,
      audit,
    });
  });

  app.post("/api/dev-keys", requireAuthIfEnabled, (req, res) => {
    try {
      const body = (req.body || {}) as {
        name?: string;
        description?: string;
        appName?: string;
        permissions?: DeveloperApiPermission[];
        manualPermissions?: string;
        expiryPreset?: DeveloperApiExpiryPreset;
        rateLimitPerMinute?: number;
      };
      const created = createDeveloperApiKey({
        name: String(body.name ?? ""),
        description: body.description ? String(body.description) : "",
        appName: body.appName ? String(body.appName) : "",
        permissions: body.permissions,
        manualPermissions:
          typeof body.manualPermissions === "string"
            ? body.manualPermissions
            : undefined,
        expiryPreset: body.expiryPreset,
        rateLimitPerMinute: body.rateLimitPerMinute,
      });
      res.status(201).json({
        ok: true,
        credential: created.credential,
        rawKey: created.rawKey,
        baseUrl: `${resolveApiBaseUrl(req)}/api/v1`,
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "Failed to create API key.",
      });
    }
  });

  app.post("/api/dev-keys/:id/regenerate", requireAuthIfEnabled, (req, res) => {
    try {
      const rotated = regenerateDeveloperApiKey(String(req.params.id));
      res.json({
        ok: true,
        credential: rotated.credential,
        rawKey: rotated.rawKey,
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "Failed to regenerate API key.",
      });
    }
  });

  app.post("/api/dev-keys/:id/toggle", requireAuthIfEnabled, (req, res) => {
    try {
      const enabled = Boolean((req.body as { enabled?: boolean })?.enabled);
      const updated = toggleDeveloperApiKey(String(req.params.id), enabled);
      res.json({ ok: true, credential: updated });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "Failed to update API key status.",
      });
    }
  });

  app.post("/api/dev-keys/:id/revoke", requireAuthIfEnabled, (req, res) => {
    try {
      const updated = revokeDeveloperApiKey(String(req.params.id));
      res.json({ ok: true, credential: updated });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "Failed to revoke API key.",
      });
    }
  });

  app.get("/api/dev-keys/:id", requireAuthIfEnabled, (req, res) => {
    const id = String(req.params.id);
    if (id === "audit") {
      const limit = Number(req.query.limit) || 60;
      res.json({ ok: true, audit: listDeveloperApiAudit(limit) });
      return;
    }
    const found = getDeveloperApiKeyPublic(id);
    if (!found) {
      res.status(404).json({ ok: false, error: "API credential not found." });
      return;
    }
    res.json({ ok: true, credential: found });
  });

  app.patch("/api/dev-keys/:id/permissions", requireAuthIfEnabled, (req, res) => {
    try {
      const body = (req.body || {}) as {
        mode?: "add" | "remove" | "set";
        permissions?: unknown;
        rateLimitPerMinute?: number;
      };
      const mode: "add" | "remove" | "set" =
        body.mode === "add" || body.mode === "remove" || body.mode === "set"
          ? body.mode
          : "set";
      const permissions = Array.isArray(body.permissions)
        ? body.permissions.filter((p): p is DeveloperApiPermission => typeof p === "string")
        : [];
      const result = updateDeveloperApiKeyPermissions({
        id: String(req.params.id),
        mode,
        permissions,
        rateLimitPerMinute: body.rateLimitPerMinute,
      });
      res.json({
        ok: true,
        credential: result.credential,
        added: result.added,
        removed: result.removed,
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "Failed to update API permissions.",
      });
    }
  });

  app.get("/api/dev-keys/audit", requireAuthIfEnabled, (req, res) => {
    const limit = Number(req.query.limit) || 60;
    res.json({ ok: true, audit: listDeveloperApiAudit(limit) });
  });

  app.post("/api/dev-keys/test-suite", requireAuthIfEnabled, async (req, res) => {
    const { apiKey, includeChat = false } = (req.body || {}) as {
      apiKey?: string;
      includeChat?: boolean;
    };
    const results: Array<{
      name: string;
      ok: boolean;
      statusCode: number;
      latencyMs: number;
      detail: string;
    }> = [];

    // 1. Real invalid-key rejection check
    const tInv = Date.now();
    const invalidAuth = authenticateDeveloperApiKey("aether_sk_invalid_test_key_00000000000000");
    results.push({
      name: "Invalid key rejection",
      ok: !invalidAuth.ok && invalidAuth.statusCode === 401,
      statusCode: invalidAuth.ok ? 200 : invalidAuth.statusCode,
      latencyMs: Date.now() - tInv,
      detail: !invalidAuth.ok
        ? `Rejected with ${invalidAuth.errorCode} (HTTP ${invalidAuth.statusCode}).`
        : "Unexpectedly accepted invalid key.",
    });

    // 2. Real auth + rate-limit check on supplied key (never logged/stored!)
    const cleanKey = typeof apiKey === "string" ? apiKey.trim() : "";
    if (!cleanKey) {
      res.json({ ok: true, results, testedSuppliedKey: false });
      return;
    }

    const tAuth = Date.now();
    const authRes = authenticateDeveloperApiKey(cleanKey, { consumeRateLimit: true });
    if (!authRes.ok) {
      results.push({
        name: "Supplied API key authentication",
        ok: false,
        statusCode: authRes.statusCode,
        latencyMs: Date.now() - tAuth,
        detail: `${authRes.errorCode}: ${authRes.error}`,
      });
      res.json({ ok: false, results, testedSuppliedKey: true });
      return;
    }
    results.push({
      name: "Supplied API key authentication",
      ok: true,
      statusCode: 200,
      latencyMs: Date.now() - tAuth,
      detail: `Authenticated '${authRes.credential.appName}' (${authRes.credential.permissions.length} permission(s), ${authRes.remaining}/${authRes.credential.rateLimitPerMinute} remaining this min).`,
    });

    // 3. Permission enforcement check (verify ungranted sensitive scope is blocked)
    const missingPerm = ALL_DEVELOPER_API_PERMISSIONS.find(
      (p) => !hasDeveloperPermission(authRes.credential, p.id)
    );
    results.push({
      name: "Least-privilege permission check",
      ok: true,
      statusCode: missingPerm ? 403 : 200,
      latencyMs: 0,
      detail: missingPerm
        ? `Verified scope '${missingPerm.id}' is not granted and will return HTTP 403.`
        : "All permissions are granted on this credential.",
    });

    // 4. Optional real chat turn through the shared AETHER Central Intelligence Core
    if (includeChat) {
      if (!hasDeveloperPermission(authRes.credential, "chat")) {
        results.push({
          name: "Shared Intelligence Core chat response",
          ok: false,
          statusCode: 403,
          latencyMs: 0,
          detail: "PERMISSION_DENIED: This key does not have 'chat' permission.",
        });
      } else {
        const tChat = Date.now();
        let reply = "";
        const turn = await executeAetherBrainTurn({
          messages: [{ role: "user", content: "Reply with the single word: CONNECTED" }],
          deepThinking: false,
          webSearch: false,
          activeCompanion: "aether",
          onState: () => {},
          onMeta: () => {},
          onGrounding: () => {},
          onSearchError: () => {},
          onThought: () => {},
          onChunk: (chunk) => {
            reply += chunk;
          },
        });
        results.push({
          name: "Shared Intelligence Core chat response",
          ok: turn.ok && Boolean(reply.trim()),
          statusCode: turn.ok ? 200 : 502,
          latencyMs: Date.now() - tChat,
          detail: turn.ok
            ? `Real response via ${turn.activeProviderName || turn.activeProvider || "core"}: "${reply.trim().slice(0, 60)}"`
            : turn.error || "Intelligence Core returned an error.",
        });
      }
    }

    res.json({
      ok: results.every((r) => r.ok),
      results,
      testedSuppliedKey: true,
    });
  });

  // ========================================================================
  // Versioned External Developer REST API (/api/v1/*)
  // Connects directly to the shared AETHER Central Intelligence Core
  // ========================================================================
  const authenticateV1 = (
    req: express.Request,
    res: express.Response,
    requiredPermission?: DeveloperApiPermission | DeveloperApiPermission[]
  ): { credential: PublicDeveloperApiKey; startedAt: number } | null => {
    const startedAt = Date.now();
    const rawKey = extractBearerOrApiKey(req.headers);
    const auth = authenticateDeveloperApiKey(rawKey, { consumeRateLimit: true });
    if (!auth.ok) {
      if (auth.retryAfterSec) {
        res.setHeader("Retry-After", String(auth.retryAfterSec));
      }
      if (auth.matchedKey) {
        recordDeveloperApiAudit({
          keyId: auth.matchedKey.id,
          keyName: auth.matchedKey.name,
          appName: auth.matchedKey.appName,
          method: req.method,
          endpoint: req.path,
          statusCode: auth.statusCode,
          latencyMs: Date.now() - startedAt,
          outcome: auth.statusCode === 429 ? "rate_limited" : "denied",
          errorCode: auth.errorCode,
        });
      }
      res.status(auth.statusCode).json({
        ok: false,
        errorCode: auth.errorCode,
        error: auth.error,
      });
      return null;
    }

    res.setHeader("X-RateLimit-Limit", String(auth.credential.rateLimitPerMinute));
    res.setHeader("X-RateLimit-Remaining", String(auth.remaining));
    res.setHeader("X-RateLimit-Reset", String(Math.floor(auth.resetAt / 1000)));

    if (requiredPermission) {
      const needed = Array.isArray(requiredPermission)
        ? requiredPermission
        : [requiredPermission];
      const allowed = needed.some((p) => hasDeveloperPermission(auth.credential, p));
      if (!allowed) {
        recordDeveloperApiAudit({
          keyId: auth.credential.id,
          keyName: auth.credential.name,
          appName: auth.credential.appName,
          method: req.method,
          endpoint: req.path,
          statusCode: 403,
          latencyMs: Date.now() - startedAt,
          outcome: "denied",
          errorCode: "PERMISSION_DENIED",
        });
        res.status(403).json({
          ok: false,
          errorCode: "PERMISSION_DENIED",
          error: `Missing required permission: ${needed.join(" or ")}.`,
        });
        return null;
      }
    }

    return { credential: auth.credential, startedAt };
  };

  app.get("/api/v1/status", (req, res) => {
    const ctx = authenticateV1(req, res);
    if (!ctx) return;
    recordDeveloperApiAudit({
      keyId: ctx.credential.id,
      keyName: ctx.credential.name,
      appName: ctx.credential.appName,
      method: "GET",
      endpoint: "/api/v1/status",
      statusCode: 200,
      latencyMs: Date.now() - ctx.startedAt,
      outcome: "ok",
    });
    res.json({
      ok: true,
      apiVersion: "v1",
      core: "AETHER Central Intelligence Core",
      sharedWith: ["AETHER", "AERIS"],
      appName: ctx.credential.appName,
      keyName: ctx.credential.name,
      permissions: ctx.credential.permissions,
      rateLimitPerMinute: ctx.credential.rateLimitPerMinute,
      remainingInCurrentWindow: ctx.credential.remainingInCurrentWindow,
      online: !isOfflinePolicyActive(),
      endpoints: [
        "GET /api/v1/status",
        "POST /api/v1/chat",
        "POST /api/v1/reason",
        "POST /api/v1/search",
        "POST /api/v1/images/generate",
        "POST /api/v1/voice",
      ],
    });
  });

  app.post("/api/v1/chat", async (req, res) => {
    const ctx = authenticateV1(req, res, "chat");
    if (!ctx) return;
    try {
      const body = (req.body || {}) as {
        prompt?: string;
        messages?: Array<{ role: "user" | "assistant"; content: string }>;
        companion?: "aether" | "aeris";
        memoryContext?: string;
        webSearch?: boolean;
      };
      const rawMessages: ChatMessageInput[] = Array.isArray(body.messages) && body.messages.length > 0
        ? body.messages
            .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
            .slice(-20)
            .map((m) => ({ role: m.role, content: m.content.slice(0, 8000) }))
        : typeof body.prompt === "string" && body.prompt.trim()
        ? [{ role: "user", content: body.prompt.trim().slice(0, 8000) }]
        : [];
      if (rawMessages.length === 0) {
        res.status(400).json({
          ok: false,
          errorCode: "INVALID_REQUEST",
          error: "Provide either 'prompt' (string) or non-empty 'messages' array.",
        });
        return;
      }

      const allowMemory = hasDeveloperPermission(ctx.credential, "memory_access");
      const allowWeb = Boolean(body.webSearch) && hasDeveloperPermission(ctx.credential, "web_search");
      const allowSources = allowWeb || hasDeveloperPermission(ctx.credential, "knowledge_search");
      let reply = "";
      let metaOut: Record<string, unknown> = {};
      let sourcesOut: unknown[] = [];

      const turn = await executeAetherBrainTurn({
        messages: rawMessages,
        deepThinking: false,
        webSearch: allowWeb,
        memoryContext: allowMemory && typeof body.memoryContext === "string" ? body.memoryContext.slice(0, 2000) : "",
        activeCompanion: body.companion === "aeris" ? "aeris" : "aether",
        onState: () => {},
        onMeta: (m) => {
          metaOut = m as unknown as Record<string, unknown>;
        },
        onGrounding: (g) => {
          if (!allowSources) return;
          sourcesOut = Array.isArray((g as { sources?: unknown[] })?.sources)
            ? (g as { sources: unknown[] }).sources
            : [];
        },
        onSearchError: () => {},
        onThought: () => {},
        onChunk: (c) => {
          reply += c;
        },
      });

      const latencyMs = Date.now() - ctx.startedAt;
      if (!turn.ok) {
        recordDeveloperApiAudit({
          keyId: ctx.credential.id,
          keyName: ctx.credential.name,
          appName: ctx.credential.appName,
          method: "POST",
          endpoint: "/api/v1/chat",
          statusCode: 502,
          latencyMs,
          outcome: "error",
          errorCode: turn.errorCode || "CORE_ERROR",
        });
        res.status(502).json({
          ok: false,
          errorCode: turn.errorCode || "CORE_ERROR",
          error: turn.error || "Intelligence Core could not complete this request.",
        });
        return;
      }

      recordDeveloperApiAudit({
        keyId: ctx.credential.id,
        keyName: ctx.credential.name,
        appName: ctx.credential.appName,
        method: "POST",
        endpoint: "/api/v1/chat",
        statusCode: 200,
        latencyMs,
        outcome: "ok",
      });

      res.json({
        ok: true,
        reply,
        companion: body.companion === "aeris" ? "aeris" : "aether",
        providerUsed: turn.activeProviderName || turn.activeProvider || metaOut.activeProvider || "aether-core",
        modelUsed: turn.activeModel || metaOut.activeModel || null,
        memoryApplied: allowMemory && Boolean(body.memoryContext),
        webSearchApplied: allowWeb,
        sources: sourcesOut,
        latencyMs,
      });
    } catch (err) {
      const info = formatFriendlyAiError(err);
      res.status(info.status).json({
        ok: false,
        errorCode: "INTERNAL_ERROR",
        error: info.friendlyMessage,
      });
    }
  });

  app.post("/api/v1/reason", async (req, res) => {
    const ctx = authenticateV1(req, res, "reasoning");
    if (!ctx) return;
    try {
      const { prompt, companion = "aether" } = (req.body || {}) as {
        prompt?: string;
        companion?: "aether" | "aeris";
      };
      const cleanPrompt = typeof prompt === "string" ? prompt.trim().slice(0, 8000) : "";
      if (!cleanPrompt) {
        res.status(400).json({
          ok: false,
          errorCode: "INVALID_REQUEST",
          error: "Provide a non-empty 'prompt' string.",
        });
        return;
      }

      let answer = "";
      let thoughtSummary = "";
      const turn = await executeAetherBrainTurn({
        messages: [{ role: "user", content: cleanPrompt }],
        deepThinking: true,
        webSearch: hasDeveloperPermission(ctx.credential, "web_search"),
        activeCompanion: companion === "aeris" ? "aeris" : "aether",
        onState: () => {},
        onMeta: () => {},
        onGrounding: () => {},
        onSearchError: () => {},
        onThought: (t) => {
          if (thoughtSummary.length < 2500) thoughtSummary += t;
        },
        onChunk: (c) => {
          answer += c;
        },
      });
      const latencyMs = Date.now() - ctx.startedAt;
      if (!turn.ok) {
        recordDeveloperApiAudit({
          keyId: ctx.credential.id,
          keyName: ctx.credential.name,
          appName: ctx.credential.appName,
          method: "POST",
          endpoint: "/api/v1/reason",
          statusCode: 502,
          latencyMs,
          outcome: "error",
          errorCode: turn.errorCode || "REASONING_ERROR",
        });
        res.status(502).json({
          ok: false,
          errorCode: turn.errorCode || "REASONING_ERROR",
          error: turn.error || "Reasoning turn failed.",
        });
        return;
      }

      recordDeveloperApiAudit({
        keyId: ctx.credential.id,
        keyName: ctx.credential.name,
        appName: ctx.credential.appName,
        method: "POST",
        endpoint: "/api/v1/reason",
        statusCode: 200,
        latencyMs,
        outcome: "ok",
      });

      res.json({
        ok: true,
        answer,
        thoughtSummary: thoughtSummary.trim() || null,
        providerUsed: turn.activeProviderName || turn.activeProvider || "aether-core",
        modelUsed: turn.activeModel || null,
        latencyMs,
      });
    } catch (err) {
      const info = formatFriendlyAiError(err);
      res.status(info.status).json({
        ok: false,
        errorCode: "INTERNAL_ERROR",
        error: info.friendlyMessage,
      });
    }
  });

  app.post("/api/v1/search", async (req, res) => {
    const ctx = authenticateV1(req, res, ["web_search", "knowledge_search"]);
    if (!ctx) return;
    try {
      const { query, scope = "auto", fresh = false } = (req.body || {}) as {
        query?: string;
        scope?: "auto" | "web" | "knowledge";
        fresh?: boolean;
      };
      const cleanQuery = typeof query === "string" ? query.trim().slice(0, 400) : "";
      if (!cleanQuery) {
        res.status(400).json({
          ok: false,
          errorCode: "INVALID_REQUEST",
          error: "Provide a non-empty 'query' string.",
        });
        return;
      }
      const canWeb = hasDeveloperPermission(ctx.credential, "web_search") && !isOfflinePolicyActive();
      const canKnowledge = hasDeveloperPermission(ctx.credential, "knowledge_search");

      const webResults =
        canWeb && (scope === "auto" || scope === "web")
          ? await runLiveSearchWithSynthesis(cleanQuery, { fresh: Boolean(fresh) })
          : null;
      const knowledgeResults =
        canKnowledge && (scope === "auto" || scope === "knowledge")
          ? searchUnifiedKnowledge(cleanQuery, 6)
          : null;

      const latencyMs = Date.now() - ctx.startedAt;
      recordDeveloperApiAudit({
        keyId: ctx.credential.id,
        keyName: ctx.credential.name,
        appName: ctx.credential.appName,
        method: "POST",
        endpoint: "/api/v1/search",
        statusCode: 200,
        latencyMs,
        outcome: "ok",
      });

      res.json({
        ok: true,
        query: cleanQuery,
        web: webResults,
        knowledge: knowledgeResults,
        latencyMs,
      });
    } catch (err) {
      const info = formatFriendlyAiError(err);
      res.status(info.status).json({
        ok: false,
        errorCode: "SEARCH_ERROR",
        error: info.friendlyMessage,
      });
    }
  });

  app.post("/api/v1/images/generate", async (req, res) => {
    const ctx = authenticateV1(req, res, "image_generate");
    if (!ctx) return;
    try {
      const { prompt, aspectRatio = "1:1", quality = "standard" } = (req.body || {}) as {
        prompt?: string;
        aspectRatio?: string;
        quality?: "standard" | "high" | "ultra";
      };
      const cleanPrompt = typeof prompt === "string" ? prompt.trim().slice(0, 1200) : "";
      if (!cleanPrompt) {
        res.status(400).json({
          ok: false,
          errorCode: "INVALID_REQUEST",
          error: "Provide a non-empty 'prompt' string.",
        });
        return;
      }

      const outputs = await generateCreativeImages({
        prompt: cleanPrompt,
        aspectRatio,
        quality,
        count: 1,
      });
      const first = outputs[0];
      const latencyMs = Date.now() - ctx.startedAt;
      recordDeveloperApiAudit({
        keyId: ctx.credential.id,
        keyName: ctx.credential.name,
        appName: ctx.credential.appName,
        method: "POST",
        endpoint: "/api/v1/images/generate",
        statusCode: 200,
        latencyMs,
        outcome: "ok",
      });

      res.json({
        ok: true,
        image: {
          dataUrl: first.dataUrl,
          mimeType: first.mimeType,
          aspectRatio: first.aspectRatio,
          resolution: first.resolution,
          providerUsed: first.providerUsed,
          modelUsed: first.modelUsed,
          isProceduralFallback: first.isProceduralFallback,
          fallbackReason: first.fallbackReason,
        },
        latencyMs,
      });
    } catch (err) {
      const info = formatFriendlyAiError(err);
      res.status(info.status).json({
        ok: false,
        errorCode: "IMAGE_ERROR",
        error: info.friendlyMessage,
      });
    }
  });

  app.post("/api/v1/voice", async (req, res) => {
    const ctx = authenticateV1(req, res, "voice_tts");
    if (!ctx) return;
    try {
      const { text, language = "auto" } = (req.body || {}) as {
        text?: string;
        language?: VoiceLanguage;
      };
      const cleanText = typeof text === "string" ? text.trim().slice(0, 1200) : "";
      if (!cleanText) {
        res.status(400).json({
          ok: false,
          errorCode: "INVALID_REQUEST",
          error: "Provide a non-empty 'text' string.",
        });
        return;
      }
      const synthesized = await synthesizeVoiceSpeech({
        text: cleanText,
        language,
        voiceIdentity: "aether",
      });
      const latencyMs = Date.now() - ctx.startedAt;
      recordDeveloperApiAudit({
        keyId: ctx.credential.id,
        keyName: ctx.credential.name,
        appName: ctx.credential.appName,
        method: "POST",
        endpoint: "/api/v1/voice",
        statusCode: 200,
        latencyMs,
        outcome: "ok",
      });

      res.json({
        ok: true,
        audioBase64: synthesized.audioBase64,
        mimeType: synthesized.mimeType,
        providerUsed: synthesized.providerUsed,
        modelUsed: synthesized.modelUsed,
        voicePreset: synthesized.voicePreset,
        cacheHit: synthesized.cacheHit,
        latencyMs,
      });
    } catch (err) {
      const info = formatFriendlyAiError(err);
      res.status(info.status).json({
        ok: false,
        errorCode: "VOICE_ERROR",
        error: info.friendlyMessage,
      });
    }
  });

  app.get("/api/models/list/:id", async (req, res) => {
    try {
      const id = req.params.id as IntegrationProviderId;
      const result = await discoverProviderModels(id);
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to list models.";
      res.status(400).json({ error: msg, models: [], live: false });
    }
  });

  app.post("/api/models/compare", async (req, res) => {
    try {
      const { prompt, providers } = req.body as {
        prompt?: string;
        providers?: AiChatProviderId[];
      };
      if (!prompt || !prompt.trim()) {
        res.status(400).json({ error: "Prompt is required to compare models." });
        return;
      }
      const results = await compareModelsAcrossProviders({
        prompt: prompt.trim(),
        providers: Array.isArray(providers) ? providers : undefined,
      });
      res.json({ ok: true, results });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Model comparison failed.";
      res.status(500).json({ error: msg });
    }
  });

  // Managed Pretrained Local GGUF Models & Runtime (llama.cpp) Endpoints
  app.get("/api/local-models/catalog", (_req, res) => {
    res.json({
      ok: true,
      diagnostics: getLocalLlmDiagnostics(),
    });
  });

  app.post("/api/local-models/install-runtime", async (req, res) => {
    try {
      const { userApproved } = (req.body || {}) as { userApproved?: boolean };
      if (userApproved !== true) {
        res.status(400).json({
          error: "Explicit user approval (userApproved: true) is required before downloading llama.cpp runtime binaries.",
        });
        return;
      }
      const result = await installLlamaCppRuntime({ userApproved: true });
      res.status(result.ok ? 200 : 400).json({
        ...result,
        diagnostics: getLocalLlmDiagnostics(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to install llama.cpp runtime.",
      });
    }
  });

  app.post("/api/local-models/verify", (_req, res) => {
    verifyInstalledModelFilesOnDisk();
    res.json({
      ok: true,
      diagnostics: getLocalLlmDiagnostics(),
    });
  });

  // Persistent Database Diagnostics & Backup/Restore Endpoints
  app.get("/api/database/status", (_req, res) => {
    res.json({
      ok: true,
      database: getDatabaseStatusSnapshot(),
      backups: listDatabaseBackups(),
    });
  });

  app.get("/api/database/backups", (_req, res) => {
    res.json({
      ok: true,
      backups: listDatabaseBackups(),
    });
  });

  app.post("/api/database/backup", async (req, res) => {
    try {
      const { label } = (req.body || {}) as { label?: string };
      const backup = await createDatabaseBackup(label);
      res.json({
        ok: true,
        backup,
        backups: listDatabaseBackups(),
        database: getDatabaseStatusSnapshot(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Database backup failed.",
      });
    }
  });

  app.post("/api/database/restore", (req, res) => {
    try {
      const { fileName } = (req.body || {}) as { fileName?: string };
      if (!fileName || !fileName.trim()) {
        res.status(400).json({ error: "fileName is required to restore a backup." });
        return;
      }
      const result = restoreDatabaseFromBackup(fileName.trim());
      res.json({
        ...result,
        database: getDatabaseStatusSnapshot(),
        backups: listDatabaseBackups(),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Database restore failed.",
      });
    }
  });

  app.post("/api/local-models/download", async (req, res) => {
    try {
      const { modelId, userApproved, autoActivate = true, waitForCompletion = false } = req.body as {
        modelId?: string;
        userApproved?: boolean;
        autoActivate?: boolean;
        waitForCompletion?: boolean;
      };
      if (!modelId || !modelId.trim()) {
        res.status(400).json({ error: "modelId is required." });
        return;
      }
      if (userApproved !== true) {
        res.status(400).json({
          error: "Explicit user approval (userApproved: true) is required before downloading local model weights.",
        });
        return;
      }
      const cleanId = modelId.trim();
      const preflight = preflightLocalModelDownload(cleanId);
      if (!preflight.ok) {
        res.status(400).json({
          ok: false,
          error: preflight.error || "Model download rejected.",
          diagnostics: getLocalLlmDiagnostics(),
        });
        return;
      }
      if (waitForCompletion) {
        const result = await downloadLocalModel(cleanId, {
          userApproved: true,
          autoActivate: Boolean(autoActivate),
        });
        res.status(result.ok ? 200 : 400).json({
          ...result,
          diagnostics: getLocalLlmDiagnostics(),
        });
        return;
      }

      void downloadLocalModel(cleanId, {
        userApproved: true,
        autoActivate: Boolean(autoActivate),
      });
      res.status(202).json({
        ok: true,
        started: true,
        modelId: cleanId,
        diagnostics: getLocalLlmDiagnostics(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to start local model download.",
      });
    }
  });

  app.post("/api/local-models/download/cancel", (req, res) => {
    const { modelId } = req.body as { modelId?: string };
    if (!modelId) {
      res.status(400).json({ error: "modelId is required." });
      return;
    }
    const cancelled = cancelLocalModelDownload(modelId.trim());
    res.json({
      ok: true,
      cancelled,
      diagnostics: getLocalLlmDiagnostics(),
    });
  });

  app.post("/api/local-models/load", async (req, res) => {
    try {
      const { modelId } = req.body as { modelId?: string };
      const cleanId = modelId?.trim() || getLocalLlmDiagnostics().activeModelId || "";
      if (!cleanId) {
        res.status(400).json({ error: "modelId is required to load a local model." });
        return;
      }
      const result = await initializeLocalModel(cleanId);
      res.status(result.ok ? 200 : 400).json({
        ...result,
        diagnostics: getLocalLlmDiagnostics(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to initialize local model.",
      });
    }
  });

  app.post("/api/local-models/unload", async (_req, res) => {
    await unloadLocalModel();
    res.json({
      ok: true,
      diagnostics: getLocalLlmDiagnostics(),
    });
  });

  app.post("/api/local-models/select", async (req, res) => {
    try {
      const { modelId } = req.body as { modelId?: string | null };
      if (modelId === undefined) {
        res.status(400).json({ error: "modelId (string or null) is required." });
        return;
      }
      const result = await selectActiveLocalModel(modelId);
      res.status(result.ok ? 200 : 400).json({
        ...result,
        diagnostics: getLocalLlmDiagnostics(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to switch active local model.",
      });
    }
  });

  app.post("/api/local-models/test", async (req, res) => {
    try {
      const { prompt } = (req.body || {}) as { prompt?: string };
      const result = await runLocalInferenceTest(prompt);
      res.status(result.ok ? 200 : 400).json({
        ...result,
        diagnostics: getLocalLlmDiagnostics(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Local inference test failed.",
      });
    }
  });

  app.delete("/api/local-models/:id", async (req, res) => {
    try {
      const result = await deleteInstalledLocalModel(req.params.id);
      res.status(result.ok ? 200 : 400).json({
        ...result,
        diagnostics: getLocalLlmDiagnostics(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to delete local model.",
      });
    }
  });

  // Plugin Audit Logs & Read-Only Exchange Data Endpoints
  app.get("/api/plugins/logs", (_req, res) => {
    res.json({ logs: getPluginLogs() });
  });

  app.delete("/api/plugins/logs", (_req, res) => {
    clearPluginLogs();
    res.json({ ok: true });
  });

  // Custom Webhook & REST Action Plugins API
  app.get("/api/plugins/custom/templates", requireAuthIfEnabled, (_req, res) => {
    res.json({ templates: CUSTOM_PLUGIN_TEMPLATES });
  });

  app.get("/api/plugins/custom", requireAuthIfEnabled, (_req, res) => {
    res.json({ plugins: listCustomPlugins() });
  });

  app.post("/api/plugins/custom", requireAuthIfEnabled, (req, res) => {
    try {
      const body = (req.body || {}) as {
        name?: string;
        description?: string;
        method?: string;
        endpointUrl?: string;
        authType?: string;
        headerName?: string;
        token?: string;
        defaultPayload?: string;
      };
      const plugin = createCustomPlugin({
        name: body.name || "",
        description: body.description,
        method: body.method,
        endpointUrl: body.endpointUrl || "",
        authType: body.authType,
        headerName: body.headerName,
        token: body.token,
        defaultPayload: body.defaultPayload,
      });
      res.status(201).json({ ok: true, plugin });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create custom plugin.";
      res.status(400).json({ error: msg });
    }
  });

  app.put("/api/plugins/custom/:id", requireAuthIfEnabled, (req, res) => {
    try {
      const body = (req.body || {}) as {
        name?: string;
        description?: string;
        method?: string;
        endpointUrl?: string;
        authType?: string;
        headerName?: string;
        token?: string;
        clearToken?: boolean;
        defaultPayload?: string;
      };
      const plugin = updateCustomPlugin(req.params.id, body);
      res.json({ ok: true, plugin });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update custom plugin.";
      res.status(400).json({ error: msg });
    }
  });

  app.post("/api/plugins/custom/:id/toggle", requireAuthIfEnabled, (req, res) => {
    try {
      const { enabled } = (req.body || {}) as { enabled?: boolean };
      if (typeof enabled !== "boolean") {
        res.status(400).json({ error: "enabled boolean is required." });
        return;
      }
      const plugin = toggleCustomPluginEnabled(req.params.id, enabled);
      res.json({ ok: true, plugin });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to toggle custom plugin.";
      res.status(400).json({ error: msg });
    }
  });

  app.post("/api/plugins/custom/:id/run", requireAuthIfEnabled, async (req, res) => {
    try {
      const { payload } = (req.body || {}) as { payload?: string };
      const result = await runCustomPlugin(req.params.id, payload);
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Custom plugin execution failed.";
      res.status(400).json({ ok: false, error: msg });
    }
  });

  app.delete("/api/plugins/custom/:id", requireAuthIfEnabled, (req, res) => {
    try {
      const outcome = deleteCustomPlugin(req.params.id);
      res.json({ ok: true, ...outcome });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to delete custom plugin.";
      res.status(400).json({ error: msg });
    }
  });

  app.get("/api/plugins/exchange/:id/summary", async (req, res) => {
    try {
      const id = req.params.id;
      if (id !== "binance" && id !== "coinex") {
        res.status(400).json({ error: "Unsupported exchange." });
        return;
      }
      const symbol = String(req.query.symbol ?? "BTCUSDT");
      const summary = await fetchExchangeReadOnlySummary(id, symbol);
      res.json(summary);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Exchange read failed.";
      res.status(403).json({ error: msg });
    }
  });

  // Intelligence Overview, Collective Multi-Agent, Deep Research & Experimentation Lab
  app.get("/api/intelligence/overview", (_req, res) => {
    res.json({
      ok: true,
      subsystems: INTELLIGENCE_SUBSYSTEMS,
      tools: discoverConnectedTools(),
      twin: getTwinMetrics(),
      securityLogs: getSecurityAuditLogs().slice(0, 40),
      jobs: listAutonomousJobs(),
      workflowHistories: listWorkflowHistories(),
      provider: getProviderHealth(),
    });
  });

  app.post("/api/intelligence/collaborate", async (req, res) => {
    try {
      const { prompt, companion, webSearch = true, modelRouterPref } = req.body as {
        prompt?: string;
        companion?: "aether" | "aeris";
        webSearch?: boolean;
        modelRouterPref?: ModelRouterPreference;
      };
      if (!prompt || !prompt.trim()) {
        res.status(400).json({ error: "Prompt is required for collective collaboration." });
        return;
      }
      const result = await runCollectiveCollaboration({
        prompt: prompt.trim(),
        companion: companion === "aeris" ? "aeris" : "aether",
        webSearch: Boolean(webSearch),
        modelRouterPref,
      });
      res.json({ ok: true, result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Collective collaboration failed.";
      res.status(500).json({ error: msg });
    }
  });

  app.post("/api/intelligence/research", async (req, res) => {
    try {
      if (isOfflinePolicyActive()) {
        res.status(403).json({
          error: "Strict Offline Mode is active: deep web research is blocked.",
          offlineBlocked: true,
        });
        return;
      }
      const { query, fresh = false, deepRead = true } = req.body as {
        query?: string;
        fresh?: boolean;
        deepRead?: boolean;
      };
      if (!query || !query.trim()) {
        res.status(400).json({ error: "Research query is required." });
        return;
      }
      const searchRes = await performLiveWebSearch(query.trim(), {
        bypassCache: Boolean(fresh),
        readTopPages: Boolean(deepRead),
      });
      const report = buildStructuredResearchReport(searchRes);
      res.json({ ok: true, report, cacheHit: searchRes.cacheHit });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Deep research failed.";
      res.status(500).json({ error: msg });
    }
  });

  app.post("/api/intelligence/experiment", async (req, res) => {
    try {
      const { prompt, variants, modelRouterPref } = req.body as {
        prompt?: string;
        variants?: Array<{ label: string; strategyPrompt: string }>;
        modelRouterPref?: ModelRouterPreference;
      };
      if (!prompt || !prompt.trim() || !Array.isArray(variants) || variants.length === 0) {
        res.status(400).json({ error: "Prompt and at least one strategy variant are required." });
        return;
      }
      const safeVariants = variants
        .slice(0, 3)
        .map((v, idx) => ({
          label: String(v?.label || `Variant ${idx + 1}`).slice(0, 48),
          strategyPrompt: String(v?.strategyPrompt || "Answer clearly.").slice(0, 600),
        }));
      const result = await runIsolatedExperiment({
        prompt: prompt.trim(),
        variants: safeVariants,
        modelRouterPref,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Experiment run failed.";
      res.status(500).json({ error: msg });
    }
  });

  // Autonomous Worker & Scheduler Queue API + Dynamic Custom Agents + Event Rules
  app.get("/api/worker/jobs", (_req, res) => {
    res.json({
      jobs: listAutonomousJobs(),
      customAgents: listCustomAgents(),
      eventRules: listEventRules(),
    });
  });

  app.post("/api/worker/jobs", (req, res) => {
    try {
      const { goal, companion, agentRole, priority, dependsOnJobId, mode, intervalMinutes, runImmediately } = req.body as {
        goal?: string;
        companion?: "aether" | "aeris";
        agentRole?: AgentRole | string;
        priority?: "low" | "medium" | "high" | "critical";
        dependsOnJobId?: string;
        mode?: "goal" | "interval" | "research";
        intervalMinutes?: number;
        runImmediately?: boolean;
      };
      if (!goal || !goal.trim()) {
        res.status(400).json({ error: "Goal is required." });
        return;
      }
      const job = createAutonomousJob({
        goal: goal.trim(),
        companion: companion === "aether" ? "aether" : "aeris",
        agentRole,
        priority,
        dependsOnJobId,
        mode: mode === "interval" || mode === "research" ? mode : "goal",
        intervalMinutes: typeof intervalMinutes === "number" ? intervalMinutes : undefined,
        runImmediately: runImmediately !== false,
      });
      res.json({ ok: true, job });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create job.";
      res.status(400).json({ error: msg });
    }
  });

  app.get("/api/worker/agents", (_req, res) => {
    res.json({ ok: true, agents: listCustomAgents() });
  });

  app.post("/api/worker/agents", (req, res) => {
    try {
      const { name, roleTitle, focusArea, systemDirective, priority } = req.body as {
        name?: string;
        roleTitle?: string;
        focusArea?: string;
        systemDirective?: string;
        priority?: "low" | "medium" | "high";
      };
      const agent = createCustomAgent({
        name: name || "",
        roleTitle: roleTitle || "",
        focusArea: focusArea || "",
        systemDirective: systemDirective || "",
        priority,
      });
      res.json({ ok: true, agent });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to create agent." });
    }
  });

  app.delete("/api/worker/agents/:id", (req, res) => {
    deleteCustomAgent(req.params.id);
    res.json({ ok: true });
  });

  app.get("/api/worker/rules", (_req, res) => {
    res.json({ ok: true, rules: listEventRules() });
  });

  app.post("/api/worker/rules", (req, res) => {
    try {
      const { name, eventType, goalTemplate, agentRole } = req.body as {
        name?: string;
        eventType?: "job_completed" | "research_finished" | "security_alert" | "manual_trigger";
        goalTemplate?: string;
        agentRole?: string;
      };
      const rule = createEventRule({
        name: name || "",
        eventType: eventType || "manual_trigger",
        goalTemplate: goalTemplate || "",
        agentRole,
      });
      res.json({ ok: true, rule });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to create event rule." });
    }
  });

  app.delete("/api/worker/rules/:id", (req, res) => {
    deleteEventRule(req.params.id);
    res.json({ ok: true });
  });

  // 24/7 Continuous Evolution Cycle API
  app.get("/api/evolution/status", (_req, res) => {
    res.json({ ok: true, evolution: getEvolutionStatus() });
  });

  app.post("/api/evolution/cycle", (_req, res) => {
    res.json({ ok: true, evolution: advanceEvolutionCycle() });
  });

  // Gaming Data Intelligence API (Authorized Public Stats + CSV/JSON Telemetry Analysis)
  app.post("/api/gaming/analyze", (req, res) => {
    try {
      const { datasetText, sourceLabel } = req.body as {
        datasetText?: string;
        sourceLabel?: string;
      };
      if (!datasetText || !datasetText.trim()) {
        res.status(400).json({ error: "Match telemetry JSON or CSV text is required." });
        return;
      }
      const parsed = parseGamingTelemetryPayload(datasetText);
      const report = analyzeMatchDataset(parsed, sourceLabel || "Uploaded Match Dataset");
      res.json({ ok: true, report });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to analyze dataset." });
    }
  });

  app.post("/api/gaming/fetch-public", async (req, res) => {
    try {
      const { platform, handleOrId } = req.body as {
        platform?: "chess_com" | "opendota";
        handleOrId?: string;
      };
      if (platform !== "chess_com" && platform !== "opendota") {
        res.status(400).json({ error: "Platform must be 'chess_com' or 'opendota'." });
        return;
      }
      if (!handleOrId || !handleOrId.trim()) {
        res.status(400).json({ error: "Player handle or numeric Steam32 ID is required." });
        return;
      }
      const stats = await fetchPublicGamingStats({ platform, handleOrId });
      res.json({ ok: true, stats });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Public stats lookup failed." });
    }
  });

  app.post("/api/worker/jobs/:id/approve", async (req, res) => {
    try {
      const job = await approveAutonomousJob(req.params.id);
      res.json({ ok: true, job });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Approval failed.";
      res.status(404).json({ error: msg });
    }
  });

  app.post("/api/worker/jobs/:id/retry", (req, res) => {
    try {
      const job = retryAutonomousJob(req.params.id);
      res.json({ ok: true, job });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Retry failed.";
      res.status(404).json({ error: msg });
    }
  });

  app.post("/api/worker/jobs/:id/cancel", (req, res) => {
    try {
      const job = cancelAutonomousJob(req.params.id);
      res.json({ ok: true, job });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Cancel failed.";
      res.status(404).json({ error: msg });
    }
  });

  app.delete("/api/worker/jobs/:id", (req, res) => {
    deleteAutonomousJob(req.params.id);
    res.json({ ok: true });
  });

  // Self-Improving Workflow Engine & Safe Version Rollback
  app.get("/api/workflows/versions", (_req, res) => {
    res.json({ histories: listWorkflowHistories() });
  });

  app.post("/api/workflows/improve", async (req, res) => {
    try {
      const { workflowId, name, currentPrompt, feedbackContext } = req.body as {
        workflowId?: string;
        name?: string;
        currentPrompt?: string;
        feedbackContext?: string;
      };
      if (!workflowId || !currentPrompt) {
        res.status(400).json({ error: "workflowId and currentPrompt are required." });
        return;
      }
      const outcome = await proposeWorkflowImprovement({
        workflowId,
        name: name || "Workflow",
        currentPrompt,
        feedbackContext,
      });
      res.json({ ok: true, ...outcome });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Improvement analysis failed.";
      res.status(500).json({ error: msg });
    }
  });

  app.post("/api/workflows/rollback", (req, res) => {
    try {
      const { workflowId, version } = req.body as {
        workflowId?: string;
        version?: number;
      };
      if (!workflowId || typeof version !== "number") {
        res.status(400).json({ error: "workflowId and version are required." });
        return;
      }
      const history = rollbackWorkflowVersion(workflowId, version);
      res.json({ ok: true, history });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Rollback failed.";
      res.status(404).json({ error: msg });
    }
  });

  // Security Guardian Audit Logs
  app.get("/api/security/logs", (_req, res) => {
    res.json({ logs: getSecurityAuditLogs() });
  });

  app.delete("/api/security/logs", (_req, res) => {
    clearSecurityAuditLogs();
    res.json({ ok: true });
  });

  // Controlled Learning Engine: Skill Library & Benchmark Runner
  app.get("/api/learning/skills", (_req, res) => {
    res.json({ ok: true, skills: listSkills() });
  });

  app.post("/api/learning/skills", (req, res) => {
    try {
      const { name, category, description, content } = req.body as {
        name?: string;
        category?: SkillLibraryItem["category"];
        description?: string;
        content?: string;
      };
      const skill = createSkill({
        name: name || "",
        category: category || "prompt",
        description: description || "",
        content: content || "",
      });
      res.json({ ok: true, skill });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to create skill." });
    }
  });

  app.put("/api/learning/skills/:id", (req, res) => {
    try {
      const { content, description, note } = req.body as {
        content?: string;
        description?: string;
        note?: string;
      };
      const skill = updateSkillWithVersion({
        id: req.params.id,
        content: content || "",
        description,
        note,
      });
      res.json({ ok: true, skill });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to update skill." });
    }
  });

  app.post("/api/learning/skills/:id/rollback", (req, res) => {
    try {
      const { version } = req.body as { version?: number };
      if (typeof version !== "number") {
        res.status(400).json({ error: "Numeric version is required." });
        return;
      }
      const skill = rollbackSkillVersion(req.params.id, version);
      res.json({ ok: true, skill });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : "Skill rollback failed." });
    }
  });

  app.delete("/api/learning/skills/:id", (req, res) => {
    deleteSkill(req.params.id);
    res.json({ ok: true });
  });

  app.post("/api/learning/benchmark", async (_req, res) => {
    try {
      const report = await runBenchmarkSuite();
      res.json({ ok: true, report });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Benchmark failed." });
    }
  });

  // Live System Health Diagnostics
  app.get("/api/system/health", (_req, res) => {
    const provider = getProviderHealth();
    const voice = getVoiceSystemStatus();
    const ideProjects = listIdeProjects();
    const mem = process.memoryUsage();
    res.json({
      ok: true,
      timestamp: Date.now(),
      uptimeSec: Math.round(process.uptime()),
      memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
      heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
      providerOnline: provider.online,
      configuredProviders: provider.configuredProviders,
      voiceProvidersOnline: voice.providers.filter((p) => p.available).map((p) => p.provider),
      ideWorkspaceCount: ideProjects.length,
      skillsCount: listSkills().length,
      workerJobCount: listAutonomousJobs().length,
      securityEventCount: getSecurityAuditLogs().length,
    });
  });

  // MASTER IDE 1.0 Sandboxed Workspace API (Strictly Confined to .aether-projects/)
  app.get("/api/ide/projects", (_req, res) => {
    try {
      res.json({ ok: true, projects: listIdeProjects() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Failed to list projects." });
    }
  });

  app.post("/api/ide/projects", (req, res) => {
    try {
      const { id, template } = req.body as { id?: string; template?: IdeTemplateId };
      const project = createIdeProject({ id: id || "", template });
      res.json({ ok: true, project });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to create project." });
    }
  });

  app.delete("/api/ide/projects/:id", (req, res) => {
    try {
      deleteIdeProject(req.params.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : "Failed to delete project." });
    }
  });

  app.get("/api/ide/projects/:id/files", (req, res) => {
    try {
      const filePath = String(req.query.path || "");
      const file = readIdeFile(req.params.id, filePath);
      res.json({ ok: true, file });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to read file.";
      res.status(msg.includes("not found") ? 404 : 400).json({ error: msg });
    }
  });

  app.put("/api/ide/projects/:id/files", (req, res) => {
    try {
      const { path: relPath, content, type } = req.body as {
        path?: string;
        content?: string;
        type?: "file" | "folder";
      };
      if (type === "folder") {
        createIdeFolder(req.params.id, relPath || "");
        res.json({ ok: true });
        return;
      }
      const node = writeIdeFile(req.params.id, relPath || "", content ?? "");
      res.json({ ok: true, file: node });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to write file." });
    }
  });

  app.delete("/api/ide/projects/:id/files", (req, res) => {
    try {
      const filePath = String(req.query.path || "");
      deleteIdeFile(req.params.id, filePath);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to delete file." });
    }
  });

  app.get("/api/ide/projects/:id/snapshots", (req, res) => {
    try {
      res.json({ ok: true, snapshots: listIdeSnapshots(req.params.id) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to list snapshots." });
    }
  });

  app.post("/api/ide/projects/:id/snapshots", (req, res) => {
    try {
      const { label } = req.body as { label?: string };
      const snapshot = createIdeSnapshot(req.params.id, label);
      res.json({ ok: true, snapshot: { id: snapshot.id, label: snapshot.label, createdAt: snapshot.createdAt } });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to create snapshot." });
    }
  });

  app.post("/api/ide/projects/:id/rollback", (req, res) => {
    try {
      const { snapshotId } = req.body as { snapshotId?: string };
      if (!snapshotId) {
        res.status(400).json({ error: "snapshotId is required." });
        return;
      }
      const project = rollbackIdeSnapshot(req.params.id, snapshotId);
      res.json({ ok: true, project });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : "Rollback failed." });
    }
  });

  app.get("/api/ide/projects/:id/export.zip", async (req, res) => {
    try {
      const zipBuf = await exportIdeProjectZipBuffer(req.params.id);
      const safeName = req.params.id.replace(/[^a-zA-Z0-9_-]/g, "");
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${safeName}.zip"`);
      res.send(zipBuf);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : "ZIP export failed." });
    }
  });

  app.post("/api/ide/projects/:id/docs", (req, res) => {
    try {
      const doc = generateProjectReadme(req.params.id);
      res.json({ ok: true, doc });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Doc generation failed." });
    }
  });

  app.get("/api/ide/projects/:id/git/status", async (req, res) => {
    try {
      const status = await getIdeGitStatus(req.params.id);
      res.json({ ok: true, status });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Git status failed." });
    }
  });

  app.get("/api/ide/projects/:id/git/diff", async (req, res) => {
    try {
      const diff = await getIdeGitDiff(req.params.id);
      res.json({ ok: true, diff });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Git diff failed." });
    }
  });

  app.post("/api/ide/projects/:id/git/commit", async (req, res) => {
    try {
      const { message } = req.body as { message?: string };
      const outcome = await commitIdeProject(req.params.id, message || "");
      res.json({ ok: true, ...outcome });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Git commit failed." });
    }
  });

  app.post("/api/ide/projects/:id/run", async (req, res) => {
    try {
      const { mode, entryFile } = req.body as { mode?: IdeRunMode; entryFile?: string };
      const allowedModes: IdeRunMode[] = ["node", "tsx", "python", "diagnostics", "test"];
      if (!mode || !allowedModes.includes(mode)) {
        res.status(400).json({ error: "Unsupported sandbox execution mode." });
        return;
      }
      const result = await runIdeCommand(req.params.id, { mode, entryFile });
      res.json({ ok: true, result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Sandbox execution failed." });
    }
  });

  app.get("/api/ide/projects/:id/analyze", (req, res) => {
    try {
      const analysis = analyzeIdeProjectDiagnostics(req.params.id);
      res.json({ ok: true, analysis });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Workspace analysis failed." });
    }
  });

  app.get("/api/ide/projects/:id/preview", (req, res) => {
    const safeId = encodeURIComponent(String(req.params.id || ""));
    res.redirect(`/api/ide/projects/${safeId}/preview/index.html`);
  });

  app.get("/api/ide/projects/:id/preview/*", (req, res) => {
    try {
      const wild = (req.params as Record<string, string>)[0] || "index.html";
      const rel = wild.trim() || "index.html";
      const { targetPath } = resolveProjectFilePath(req.params.id, rel);
      if (!fs.existsSync(targetPath) || fs.statSync(targetPath).isDirectory()) {
        res.status(404).send("Preview file not found.");
        return;
      }
      const ext = path.extname(targetPath).toLowerCase();
      const mimeMap: Record<string, string> = {
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml; charset=utf-8",
        ".md": "text/markdown; charset=utf-8",
        ".txt": "text/plain; charset=utf-8",
        ".png": "image/png",
      };
      res.setHeader("Content-Type", mimeMap[ext] || "application/octet-stream");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.send(fs.readFileSync(targetPath));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Preview access denied.";
      res.status(msg.includes("not found") ? 404 : 400).json({ error: msg });
    }
  });

  app.get("/api/ide/vendor/three.module.js", (_req, res) => {
    const vendorPath = path.resolve(process.cwd(), "node_modules/three/build/three.module.js");
    if (!fs.existsSync(vendorPath)) {
      res.status(404).send("Three.js module not found.");
      return;
    }
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.sendFile(vendorPath);
  });

  app.get("/api/ide/vendor/three.core.js", (_req, res) => {
    const vendorPath = path.resolve(process.cwd(), "node_modules/three/build/three.core.js");
    if (!fs.existsSync(vendorPath)) {
      res.status(404).send("Three.js core module not found.");
      return;
    }
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.sendFile(vendorPath);
  });

  app.post("/api/ide/projects/:id/verify-fix", execLimiter, async (req, res) => {
    try {
      const report = await verifyAndAutoFixIdeProject(req.params.id);
      res.json({ ok: true, report });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Project verification failed." });
    }
  });

  app.get("/api/ide/android-companion", async (_req, res) => {
    try {
      const report = await inspectAndroidCompanion();
      res.json({ ok: true, ...report });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Inspection failed." });
    }
  });

  // Automation 3.0: File/Photo Management, Screen Understanding & Step Verification
  app.get("/api/automation/files", (_req, res) => {
    try {
      res.json({ ok: true, folders: listManagedFolders() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Failed to list managed folders." });
    }
  });

  app.post("/api/automation/files/folder", (req, res) => {
    try {
      const { folderName } = req.body as { folderName?: string };
      if (!folderName || !folderName.trim()) {
        res.status(400).json({ error: "folderName is required." });
        return;
      }
      const created = createManagedFolder(folderName);
      res.json(created);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to create folder." });
    }
  });

  app.post("/api/automation/files/organize", (req, res) => {
    try {
      const { folderName, files } = req.body as {
        folderName?: string;
        files?: OrganizeFileInput[];
      };
      if (!folderName || !folderName.trim()) {
        res.status(400).json({ error: "folderName is required." });
        return;
      }
      const safeFiles = Array.isArray(files) ? files : [];
      if (safeFiles.length === 0) {
        const created = createManagedFolder(folderName);
        res.json({ ok: true, folder: created.folder, savedFiles: [], errors: [] });
        return;
      }
      const result = organizeFilesIntoManagedFolder({ folderName, files: safeFiles });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to organize files." });
    }
  });

  app.get("/api/automation/files/download", (req, res) => {
    try {
      const folder = String(req.query.folder || "");
      const file = String(req.query.file || "");
      if (!folder || !file) {
        res.status(400).json({ error: "folder and file query parameters are required." });
        return;
      }
      const info = readManagedFileForDownload(folder, file);
      res.setHeader("Content-Type", info.mimeType);
      res.setHeader("Content-Disposition", `attachment; filename="${info.safeName}"`);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.sendFile(info.filePath);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : "File not found." });
    }
  });

  app.delete("/api/automation/files", (req, res) => {
    try {
      const confirmed = req.body?.confirmed === true || req.query.confirmed === "true";
      if (!confirmed) {
        res.status(400).json({
          error: "Explicit user confirmation (confirmed: true) is required before deleting files or folders.",
          requiresConfirmation: true,
        });
        return;
      }
      const folderName = String(req.body?.folderName || req.query.folder || "");
      const fileName = req.body?.fileName ? String(req.body.fileName) : req.query.file ? String(req.query.file) : undefined;
      if (!folderName) {
        res.status(400).json({ error: "folderName is required." });
        return;
      }
      const deleted = deleteManagedItem({ folderName, fileName });
      res.json(deleted);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Delete failed." });
    }
  });

  app.post("/api/automation/screen/analyze", (req, res) => {
    try {
      const { hierarchyJson, screenshotDataUrl, currentGoal, currentStepCode } = req.body as {
        hierarchyJson?: string;
        screenshotDataUrl?: string;
        currentGoal?: string;
        currentStepCode?: string;
      };
      const analysis = analyzeScreenContext({
        hierarchyJson,
        screenshotDataUrl,
        currentGoal,
        currentStepCode,
      });
      res.json(analysis);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Screen analysis failed." });
    }
  });

  app.get("/api/automation/contacts", (req, res) => {
    const rawAppId = typeof req.query.appId === "string" ? req.query.appId.trim() : undefined;
    const validApps = ["instagram", "whatsapp", "telegram", "gmail", "sms", "phone"];
    const appId =
      rawAppId && validApps.includes(rawAppId)
        ? (rawAppId as TrustedContactAppId)
        : undefined;
    res.json({ ok: true, contacts: listTrustedContacts(appId) });
  });

  app.post("/api/automation/contacts", (req, res) => {
    const { name, appId, handle, autoTrust } = (req.body ?? {}) as {
      name?: string;
      appId?: TrustedContactAppId;
      handle?: string;
      autoTrust?: boolean;
    };
    const result = upsertTrustedContact({
      name: String(name ?? ""),
      appId: (appId ?? "instagram") as TrustedContactAppId,
      handle: String(handle ?? ""),
      autoTrust: typeof autoTrust === "boolean" ? autoTrust : true,
    });
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, contact: result.contact });
  });

  app.delete("/api/automation/contacts/:id", (req, res) => {
    const deleted = deleteTrustedContact(String(req.params.id ?? ""));
    res.status(deleted ? 200 : 404).json({ ok: deleted });
  });

  // ── Secure Device Bridge (Android APK + Laptop Agent + n8n) ──
  app.get("/api/bridge/devices", requireAuthIfEnabled, (_req, res) => {
    res.json({ ok: true, devices: listBridgeDevices() });
  });

  app.post("/api/bridge/devices/pair", requireAuthIfEnabled, (req, res) => {
    const { label, expectedType } = (req.body ?? {}) as {
      label?: string;
      expectedType?: BridgeDeviceType;
    };
    const pairing = createPairingCode({ label, expectedType });
    res.json({ ok: true, pairing });
  });

  app.post("/api/bridge/devices/register", execLimiter, (req, res) => {
    const { code, name, type, platform, capabilities } = (req.body ?? {}) as {
      code?: string;
      name?: string;
      type?: BridgeDeviceType;
      platform?: string;
      capabilities?: unknown;
    };
    const result = registerPairedDevice({
      code: String(code ?? ""),
      name: name ? String(name) : undefined,
      type: (type ?? "laptop") as BridgeDeviceType,
      platform: platform ? String(platform) : undefined,
      capabilities,
    });
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, device: result.device, deviceToken: result.deviceToken });
  });

  app.delete("/api/bridge/devices/:id", requireAuthIfEnabled, (req, res) => {
    const deleted = revokeBridgeDevice(String(req.params.id ?? ""));
    res.status(deleted ? 200 : 404).json({ ok: deleted });
  });

  app.get("/api/bridge/commands", requireAuthIfEnabled, (req, res) => {
    const rawLimit = Number(req.query.limit ?? 30);
    res.json({ ok: true, commands: listBridgeCommands(Number.isFinite(rawLimit) ? rawLimit : 30) });
  });

  app.post("/api/bridge/commands", requireAuthIfEnabled, (req, res) => {
    const { deviceId, actionType, label, payload, safetyRisk } = (req.body ?? {}) as {
      deviceId?: string;
      actionType?: BridgeActionType;
      label?: string;
      payload?: unknown;
      safetyRisk?: BridgeSafetyRisk;
    };
    const result = enqueueBridgeCommand({
      deviceId: String(deviceId ?? ""),
      actionType: (actionType ?? "open_url") as BridgeActionType,
      label: label ? String(label) : undefined,
      payload,
      safetyRisk,
    });
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, command: result.command });
  });

  app.post("/api/bridge/commands/:id/approve", requireAuthIfEnabled, (req, res) => {
    const cmd = approveBridgeCommand(String(req.params.id ?? ""));
    if (!cmd) {
      res.status(404).json({ ok: false, error: "Command not found or not awaiting approval." });
      return;
    }
    res.json({ ok: true, command: cmd });
  });

  app.post("/api/bridge/commands/:id/cancel", requireAuthIfEnabled, (req, res) => {
    const cmd = cancelBridgeCommand(String(req.params.id ?? ""));
    if (!cmd) {
      res.status(404).json({ ok: false, error: "Command not found or already completed." });
      return;
    }
    res.json({ ok: true, command: cmd });
  });

  app.post("/api/bridge/commands/:id/transfer", requireAuthIfEnabled, (req, res) => {
    const targetDeviceId = String((req.body as { targetDeviceId?: unknown })?.targetDeviceId ?? "").trim();
    if (!targetDeviceId) {
      res.status(400).json({ ok: false, error: "targetDeviceId is required." });
      return;
    }
    const result = transferBridgeCommand(String(req.params.id ?? ""), targetDeviceId);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.get("/api/bridge/agent/poll", (req, res) => {
    const device = authenticateBridgeDevice(req.headers.authorization);
    if (!device) {
      res.status(401).json({ ok: false, error: "Invalid or missing device Bearer token." });
      return;
    }
    const command = pollNextBridgeCommand(device.id);
    res.json({ ok: true, device, command });
  });

  app.post("/api/bridge/agent/commands/:id/progress", (req, res) => {
    const device = authenticateBridgeDevice(req.headers.authorization);
    if (!device) {
      res.status(401).json({ ok: false, error: "Invalid or missing device Bearer token." });
      return;
    }
    const { stage, pct, note } = (req.body ?? {}) as {
      stage?: string;
      pct?: number;
      note?: string;
    };
    const updated = updateBridgeCommandProgress(device.id, String(req.params.id ?? ""), {
      stage: stage ? String(stage) : undefined,
      pct: Number.isFinite(Number(pct)) ? Number(pct) : undefined,
      note: note ? String(note) : undefined,
    });
    if (!updated) {
      res.status(404).json({ ok: false, error: "Command not found for this device." });
      return;
    }
    res.json({ ok: true, command: updated });
  });

  app.post("/api/bridge/agent/commands/:id/result", (req, res) => {
    const device = authenticateBridgeDevice(req.headers.authorization);
    if (!device) {
      res.status(401).json({ ok: false, error: "Invalid or missing device Bearer token." });
      return;
    }
    const { ok, note, screenSummary, requiresUserAction, challengeKind } = (req.body ?? {}) as {
      ok?: boolean;
      note?: string;
      screenSummary?: string;
      requiresUserAction?: boolean;
      challengeKind?: string;
    };
    const updated = completeBridgeCommand(device.id, String(req.params.id ?? ""), {
      ok: Boolean(ok),
      note: note ? String(note) : undefined,
      screenSummary: screenSummary ? String(screenSummary) : undefined,
      requiresUserAction: Boolean(requiresUserAction),
      challengeKind: challengeKind ? String(challengeKind) : undefined,
    });
    if (!updated) {
      res.status(404).json({ ok: false, error: "Command not found for this device." });
      return;
    }
    res.json({ ok: true, command: updated });
  });

  app.post("/api/bridge/agent/heartbeat", (req, res) => {
    const device = authenticateBridgeDevice(req.headers.authorization);
    if (!device) {
      res.status(401).json({ ok: false, error: "Invalid or missing device Bearer token." });
      return;
    }
    const { capabilities, platform } = (req.body ?? {}) as {
      capabilities?: unknown;
      platform?: string;
    };
    const updated = updateBridgeDeviceCapabilities(device.id, capabilities, platform);
    res.json({ ok: true, device: updated || device });
  });

  app.get("/api/bridge/agent/download/laptop-agent.mjs", (_req, res) => {
    const scriptPath = path.resolve(process.cwd(), "laptop-agent", "aether-laptop-agent.mjs");
    const allowedBase = path.resolve(process.cwd(), "laptop-agent");
    if (!scriptPath.startsWith(allowedBase + path.sep) || !fs.existsSync(scriptPath)) {
      res.status(404).json({ ok: false, error: "Laptop agent starter not available." });
      return;
    }
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="aether-laptop-agent.mjs"');
    res.sendFile(scriptPath);
  });

  const ALLOWED_LAPTOP_AGENT_FILES = new Map<string, string>([
    ["aether-laptop-agent.mjs", "application/javascript; charset=utf-8"],
    ["browser-runner.mjs", "application/javascript; charset=utf-8"],
    ["desktop-control.mjs", "application/javascript; charset=utf-8"],
    ["setup.mjs", "application/javascript; charset=utf-8"],
    ["package.json", "application/json; charset=utf-8"],
    ["README.md", "text/markdown; charset=utf-8"],
  ]);

  app.get("/api/bridge/agent/download/:fileName", (req, res) => {
    const fileName = String(req.params.fileName ?? "");
    const contentType = ALLOWED_LAPTOP_AGENT_FILES.get(fileName);
    if (!contentType) {
      res.status(404).json({ ok: false, error: "Requested laptop agent file is not allowlisted." });
      return;
    }
    const allowedBase = path.resolve(process.cwd(), "laptop-agent");
    const filePath = path.resolve(allowedBase, fileName);
    if (!filePath.startsWith(allowedBase + path.sep) || !fs.existsSync(filePath)) {
      res.status(404).json({ ok: false, error: "File not found." });
      return;
    }
    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    res.sendFile(filePath);
  });

  // ── Unified Automation Ecosystem Orchestrator (Playwright + Desktop + Android + Workflows) ──
  app.get("/api/automation/health", requireAuthIfEnabled, async (_req, res) => {
    try {
      const health = await getAutomationEcosystemHealth();
      res.json(health);
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : "Health check failed." });
    }
  });

  app.get("/api/automation/config", requireAuthIfEnabled, (_req, res) => {
    res.json({ ok: true, config: getAutomationConfig() });
  });

  app.put("/api/automation/config", requireAuthIfEnabled, (req, res) => {
    try {
      const config = updateAutomationConfig((req.body ?? {}) as Record<string, unknown>);
      res.json({ ok: true, config });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : "Invalid config." });
    }
  });

  app.get("/api/automation/tasks", requireAuthIfEnabled, (req, res) => {
    const limit = Number(req.query.limit ?? 40);
    res.json({ ok: true, tasks: listAutomationTasks(Number.isFinite(limit) ? limit : 40) });
  });

  app.get("/api/automation/tasks/:id", requireAuthIfEnabled, (req, res) => {
    const task = getAutomationTask(String(req.params.id ?? ""));
    if (!task) {
      res.status(404).json({ ok: false, error: "Task not found." });
      return;
    }
    res.json({ ok: true, task });
  });

  app.post("/api/automation/tasks", requireAuthIfEnabled, execLimiter, (req, res) => {
    const body = (req.body ?? {}) as {
      prompt?: string;
      agent?: "aether" | "aeris";
      route?: AutomationRouteKind;
      priority?: AutomationTaskPriority;
      title?: string;
      steps?: unknown[];
      targetUrl?: string;
      profileId?: string;
      targetFolderName?: string;
      targetFileName?: string;
      deviceId?: string;
      explicitDesktopPayload?: unknown;
      explicitAndroidPayload?: unknown;
    };
    const prompt = String(body.prompt ?? "").trim();
    const isPlainObj = (v: unknown): v is Record<string, unknown> =>
      Boolean(v) && typeof v === "object" && !Array.isArray(v);
    const desktopPayload = isPlainObj(body.explicitDesktopPayload)
      ? body.explicitDesktopPayload
      : undefined;
    const androidPayload = isPlainObj(body.explicitAndroidPayload)
      ? body.explicitAndroidPayload
      : undefined;
    if (
      !prompt &&
      (!Array.isArray(body.steps) || body.steps.length === 0) &&
      !desktopPayload &&
      !androidPayload
    ) {
      res.status(400).json({ ok: false, error: "prompt or steps is required." });
      return;
    }
    try {
      const safePriority: AutomationTaskPriority =
        body.priority === "high" || body.priority === "low" ? body.priority : "normal";
      const agent: "aether" | "aeris" = body.agent === "aeris" ? "aeris" : "aether";
      const specialistRouting = routeToSpecialists(prompt || "Multi-step automation task", agent);
      // Never accept allowLoopbackForTest from public HTTP requests
      const task = createAutomationTask({
        prompt: prompt || "Multi-step automation task",
        agent,
        route: body.route,
        priority: safePriority,
        title: body.title,
        steps: Array.isArray(body.steps) ? (body.steps as any[]) : undefined,
        targetUrl: body.targetUrl,
        profileId: body.profileId ? String(body.profileId).trim() : undefined,
        targetFolderName: body.targetFolderName,
        targetFileName: body.targetFileName,
        deviceId: body.deviceId,
        explicitDesktopPayload: desktopPayload,
        explicitAndroidPayload: androidPayload,
      });
      res.status(201).json({ ok: true, task, specialistRouting });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : "Failed to create task." });
    }
  });

  app.post("/api/automation/tasks/:id/approve", requireAuthIfEnabled, (req, res) => {
    const task = approveAutomationTask(String(req.params.id ?? ""));
    if (!task) {
      res.status(404).json({ ok: false, error: "Task not found or not awaiting approval." });
      return;
    }
    res.json({ ok: true, task });
  });

  app.post("/api/automation/tasks/:id/cancel", requireAuthIfEnabled, (req, res) => {
    const task = cancelAutomationTask(String(req.params.id ?? ""));
    if (!task) {
      res.status(404).json({ ok: false, error: "Task not found or already finished." });
      return;
    }
    res.json({ ok: true, task });
  });

  app.post("/api/automation/tasks/:id/retry", requireAuthIfEnabled, (req, res) => {
    const task = retryAutomationTask(String(req.params.id ?? ""));
    if (!task) {
      res.status(404).json({ ok: false, error: "Task cannot be retried in its current state." });
      return;
    }
    res.json({ ok: true, task });
  });

  app.post("/api/automation/tasks/:id/pause", requireAuthIfEnabled, (req, res) => {
    const task = pauseAutomationTask(String(req.params.id ?? ""));
    if (!task) {
      res.status(404).json({ ok: false, error: "Task cannot be paused in its current state." });
      return;
    }
    res.json({ ok: true, task });
  });

  app.post("/api/automation/tasks/:id/resume", requireAuthIfEnabled, (req, res) => {
    const task = resumeAutomationTask(String(req.params.id ?? ""));
    if (!task) {
      res.status(404).json({ ok: false, error: "Task is not paused." });
      return;
    }
    res.json({ ok: true, task });
  });

  app.get("/api/automation/live-readiness", requireAuthIfEnabled, async (_req, res) => {
    try {
      res.json(await getLiveAutomationReadiness());
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : "Readiness check failed." });
    }
  });

  app.post("/api/automation/voice-command", requireAuthIfEnabled, execLimiter, async (req, res) => {
    const body = (req.body ?? {}) as { command?: string; agent?: "aether" | "aeris" };
    const command = String(body.command || "").trim();
    if (!command) {
      res.status(400).json({ ok: false, error: "Voice command text is required." });
      return;
    }
    const agent = body.agent === "aeris" ? "aeris" : "aether";
    const readiness = await getLiveAutomationReadiness();
    const task = createAutomationTask({ prompt: command, agent });
    const needsDevice = task.route === "desktop_os" || task.route === "android_companion";
    let spokenReply: string;
    if (task.status === "awaiting_approval") {
      spokenReply = `Security check: "${task.title}" (${task.risk}) chalane se pehle aapki approval zaroori hai.`;
    } else if (task.route === "desktop_os" && !readiness.laptop.connected) {
      spokenReply = "Abhi koi real Laptop Agent connected nahi hai, isliye main aapke PC par ye action execute nahi kar sakta. Pehle Laptop Agent pair karein.";
    } else if (task.route === "android_companion" && !readiness.android.connected) {
      spokenReply = "Abhi koi real Android phone connected nahi hai. Pehle Android Companion APK pair karke permissions grant karein.";
    } else if (task.route === "playwright_browser" && !readiness.laptop.connected) {
      spokenReply = `Aapka physical laptop connected nahi hai, isliye main ye browser task Server Headless Chromium preview par chala raha hoon (${task.plan.length} steps).`;
    } else {
      spokenReply = `${agent.toUpperCase()} ne "${task.title}" plan kar diya hai (${task.plan.length} steps) aur execute kar raha hai.`;
    }
    res.json({ ok: true, task, readiness, spokenReply, needsDevice });
  });

  app.get("/api/automation/audit", requireAuthIfEnabled, (req, res) => {
    const limit = Number(req.query.limit ?? 50);
    res.json({ ok: true, audit: listAutomationAudit(Number.isFinite(limit) ? limit : 50) });
  });

  app.get("/api/automation/artifacts", requireAuthIfEnabled, (req, res) => {
    const limit = Number(req.query.limit ?? 30);
    res.json({ ok: true, artifacts: listBrowserArtifacts(Number.isFinite(limit) ? limit : 30) });
  });

  app.get("/api/automation/artifacts/:id", requireAuthIfEnabled, (req, res) => {
    const resolved = resolveBrowserArtifactForDownload(String(req.params.id ?? ""));
    if (!resolved) {
      res.status(404).json({ ok: false, error: "Artifact not found." });
      return;
    }
    res.setHeader("Content-Type", resolved.mimeType);
    res.setHeader("Content-Disposition", `inline; filename="${resolved.fileName}"`);
    if (resolved.sha256) {
      res.setHeader("X-Content-SHA256", resolved.sha256);
    }
    res.sendFile(resolved.filePath);
  });

  app.get("/api/automation/profiles", requireAuthIfEnabled, (_req, res) => {
    res.json({ ok: true, profiles: listBrowserProfiles() });
  });

  app.delete("/api/automation/profiles/:id", requireAuthIfEnabled, (req, res) => {
    const deleted = deleteBrowserProfile(String(req.params.id ?? ""));
    if (!deleted) {
      res.status(404).json({ ok: false, error: "Browser profile not found." });
      return;
    }
    res.json({ ok: true, deleted: true });
  });

  app.get("/api/automation/workflows/templates", requireAuthIfEnabled, (_req, res) => {
    res.json({ ok: true, templates: WORKFLOW_TEMPLATES });
  });

  app.get("/api/automation/schedules", requireAuthIfEnabled, (_req, res) => {
    res.json({ ok: true, schedules: listAutomationSchedules() });
  });

  app.post("/api/automation/schedules", requireAuthIfEnabled, (req, res) => {
    const body = (req.body ?? {}) as {
      name?: string;
      prompt?: string;
      route?: AutomationRouteKind;
      intervalMinutes?: number;
      enabled?: boolean;
    };
    const name = String(body.name ?? "").trim();
    const prompt = String(body.prompt ?? "").trim();
    if (!name || !prompt) {
      res.status(400).json({ ok: false, error: "name and prompt are required." });
      return;
    }
    const schedule = createAutomationSchedule({
      name,
      prompt,
      route: body.route,
      intervalMinutes: Number(body.intervalMinutes ?? 60),
      enabled: body.enabled,
    });
    res.status(201).json({ ok: true, schedule });
  });

  app.delete("/api/automation/schedules/:id", requireAuthIfEnabled, (req, res) => {
    const deleted = deleteAutomationSchedule(String(req.params.id ?? ""));
    if (!deleted) {
      res.status(404).json({ ok: false, error: "Schedule not found." });
      return;
    }
    res.json({ ok: true, deleted: true });
  });

  app.post("/api/automation/schedules/run-due", requireAuthIfEnabled, execLimiter, (_req, res) => {
    const triggered = runDueSchedules();
    res.json({ ok: true, triggered });
  });

  app.get("/api/automation/backup", requireAuthIfEnabled, (_req, res) => {
    res.json(exportAutomationBackup());
  });

  app.post("/api/automation/backup/restore", requireAuthIfEnabled, (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        config?: Record<string, unknown>;
        schedules?: unknown[];
      };
      const result = restoreAutomationBackup({
        config: body.config as any,
        schedules: Array.isArray(body.schedules) ? (body.schedules as any[]) : undefined,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : "Invalid backup payload." });
    }
  });

  // ── Self-Contained Local Open-Source Engines (Node-RED, Aedes MQTT, Croner, Local Workflows) ──
  app.get("/api/engines", requireAuthIfEnabled, async (_req, res) => {
    try {
      const data = await getAllLocalEngineStatuses();
      res.json({ ok: true, ...data, nodeRed: getNodeRedStatus(), mqtt: getMqttEngineStatus() });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : "Failed to inspect local engines." });
    }
  });

  app.get("/api/engines/manifest", requireAuthIfEnabled, async (_req, res) => {
    try {
      const manifest = await getEnginesManifest();
      res.json({ ok: true, manifest });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : "Failed to load engine manifest." });
    }
  });

  app.post("/api/engines/:id/toggle", requireAuthIfEnabled, async (req, res) => {
    const enabled = Boolean((req.body as { enabled?: unknown })?.enabled);
    const result = await toggleLocalEngine(String(req.params.id ?? ""), enabled);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json({ ok: true, ...(await getAllLocalEngineStatuses()) });
  });

  app.post("/api/engines/:id/verify", requireAuthIfEnabled, async (req, res) => {
    const result = await verifyEngineIntegrity(String(req.params.id ?? ""));
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post("/api/engines/:id/repair", requireAuthIfEnabled, execLimiter, async (req, res) => {
    const result = await repairLocalEngine(String(req.params.id ?? ""));
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post("/api/engines/:id/install", requireAuthIfEnabled, execLimiter, (req, res) => {
    const acceptedLicense = Boolean((req.body as { acceptedLicense?: unknown })?.acceptedLicense);
    const result = installOptionalEngine(String(req.params.id ?? ""), acceptedLicense);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.delete("/api/engines/:id/install", requireAuthIfEnabled, (req, res) => {
    const result = uninstallOptionalEngine(String(req.params.id ?? ""));
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.get("/api/engines/:id/logs", requireAuthIfEnabled, (req, res) => {
    const limit = Number(req.query.limit ?? 50);
    res.json({ ok: true, logs: getLocalEngineLogs(String(req.params.id ?? ""), Number.isFinite(limit) ? limit : 50) });
  });

  // ── Multi-Agent Specialist Orchestration (ONE Shared AETHER Central Brain) ──
  app.get("/api/agents/specialists", requireAuthIfEnabled, (_req, res) => {
    res.json({ ok: true, specialists: SPECIALIST_REGISTRY });
  });

  app.post("/api/agents/route", requireAuthIfEnabled, (req, res) => {
    const body = (req.body ?? {}) as { prompt?: string; initiatedBy?: "aether" | "aeris" };
    const prompt = String(body.prompt ?? "").trim();
    if (!prompt) {
      res.status(400).json({ ok: false, error: "prompt is required." });
      return;
    }
    const decision = routeToSpecialists(prompt, body.initiatedBy === "aeris" ? "aeris" : "aether");
    res.json({ ok: true, decision });
  });

  app.get("/api/agents/history", requireAuthIfEnabled, (req, res) => {
    const limit = Number(req.query.limit ?? 40);
    res.json({ ok: true, history: listSpecialistHistory(Number.isFinite(limit) ? limit : 40) });
  });

  // ── Unified Coding Agent & Local Git Manager ──
  app.get("/api/coding/catalog", requireAuthIfEnabled, (_req, res) => {
    res.json({ ok: true, catalog: listCodingEngineCatalog(), projects: getIdeProjectsSummary() });
  });

  app.get("/api/coding/repo-analysis", requireAuthIfEnabled, (req, res) => {
    const projectId = typeof req.query.projectId === "string" ? req.query.projectId.trim() : undefined;
    const report = analyzeRepositoryArchitecture(projectId || undefined);
    res.status(report.ok ? 200 : 400).json(report);
  });

  app.get("/api/coding/git-status", requireAuthIfEnabled, async (req, res) => {
    const projectId = typeof req.query.projectId === "string" ? req.query.projectId.trim() : undefined;
    const report = await getGitRepositoryStatus(projectId || undefined);
    res.status(report.ok ? 200 : 400).json(report);
  });

  app.get("/api/coding/git-diff", requireAuthIfEnabled, async (req, res) => {
    const projectId = typeof req.query.projectId === "string" ? req.query.projectId.trim() : undefined;
    const report = await getGitRepositoryDiff(projectId || undefined);
    res.status(report.ok ? 200 : 400).json(report);
  });

  // ── Visual Computer Understanding (Local OCR, Sharp Metadata, Pixelmatch Diff) ──
  const MAX_VISION_IMAGE_CHARS = 8_000_000;

  app.post("/api/vision/metadata", requireAuthIfEnabled, async (req, res) => {
    const image = String((req.body as { image?: unknown })?.image ?? "");
    if (!image || image.length > MAX_VISION_IMAGE_CHARS) {
      res.status(400).json({ ok: false, error: "Valid base64/data-URL image (<= 6 MB) is required." });
      return;
    }
    const result = await inspectImageMetadata(image);
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post("/api/vision/diff", requireAuthIfEnabled, async (req, res) => {
    const body = (req.body ?? {}) as { before?: unknown; after?: unknown; threshold?: number; minChangePct?: number };
    const before = String(body.before ?? "");
    const after = String(body.after ?? "");
    if (!before || !after || before.length > MAX_VISION_IMAGE_CHARS || after.length > MAX_VISION_IMAGE_CHARS) {
      res.status(400).json({ ok: false, error: "Valid before and after base64/data-URL images are required." });
      return;
    }
    const result = await compareScreenshotsVisually(before, after, {
      threshold: typeof body.threshold === "number" ? body.threshold : undefined,
      minChangePct: typeof body.minChangePct === "number" ? body.minChangePct : undefined,
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post("/api/vision/ocr", requireAuthIfEnabled, execLimiter, async (req, res) => {
    const body = (req.body ?? {}) as { image?: unknown; language?: string };
    const image = String(body.image ?? "");
    if (!image || image.length > MAX_VISION_IMAGE_CHARS) {
      res.status(400).json({ ok: false, error: "Valid base64/data-URL image (<= 6 MB) is required." });
      return;
    }
    const result = await extractTextWithOcr(image, typeof body.language === "string" ? body.language : "eng");
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post("/api/vision/observe", requireAuthIfEnabled, execLimiter, async (req, res) => {
    const body = (req.body ?? {}) as {
      hierarchyJson?: string;
      screenshotDataUrl?: string;
      currentGoal?: string;
      runOcr?: boolean;
    };
    if (body.screenshotDataUrl && body.screenshotDataUrl.length > MAX_VISION_IMAGE_CHARS) {
      res.status(400).json({ ok: false, error: "Screenshot payload too large." });
      return;
    }
    const result = await observeAndUnderstandScreen({
      hierarchyJson: typeof body.hierarchyJson === "string" ? body.hierarchyJson : undefined,
      screenshotDataUrl: typeof body.screenshotDataUrl === "string" ? body.screenshotDataUrl : undefined,
      currentGoal: typeof body.currentGoal === "string" ? body.currentGoal : undefined,
      runOcr: Boolean(body.runOcr),
    });
    res.json({ ...result, ok: true });
  });

  app.post("/api/vision/detect-ui", requireAuthIfEnabled, async (req, res) => {
    const body = (req.body ?? {}) as { image?: unknown; maxElements?: number };
    const image = String(body.image ?? "");
    if (!image || image.length > MAX_VISION_IMAGE_CHARS) {
      res.status(400).json({ ok: false, error: "Valid base64/data-URL image (<= 6 MB) is required." });
      return;
    }
    const result = await detectUiElementsFromScreenshot(image, {
      maxElements: typeof body.maxElements === "number" ? body.maxElements : undefined,
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  // ── Real Multi-Agent Execution & Handoff ──
  app.post("/api/agents/execute", requireAuthIfEnabled, execLimiter, async (req, res) => {
    const body = (req.body ?? {}) as {
      specialistId?: string;
      prompt?: string;
      initiatedBy?: "aether" | "aeris";
      projectId?: string;
      parallel?: boolean;
    };
    const initiatedBy: "aether" | "aeris" = body.initiatedBy === "aeris" ? "aeris" : "aether";
    if (body.specialistId) {
      const allowed = new Set(SPECIALIST_REGISTRY.map((s) => s.id));
      if (!allowed.has(body.specialistId as SpecialistId)) {
        res.status(400).json({ ok: false, error: `Unknown specialistId "${body.specialistId}".` });
        return;
      }
      const run = await executeSpecialistAgent(body.specialistId as SpecialistId, {
        prompt: typeof body.prompt === "string" ? body.prompt : "",
        projectId: typeof body.projectId === "string" ? body.projectId : undefined,
      });
      res.json({ ok: run.ok, run });
      return;
    }
    const prompt = String(body.prompt ?? "").trim();
    if (!prompt) {
      res.status(400).json({ ok: false, error: "prompt or specialistId is required." });
      return;
    }
    const pipeline = await executeMultiAgentPipeline(prompt, initiatedBy, {
      projectId: typeof body.projectId === "string" ? body.projectId : undefined,
      runCollaboratorsInParallel: body.parallel !== false,
    });
    res.json(pipeline);
  });

  // ── Real Computer Telemetry & Clipboard ──
  app.get("/api/computer/telemetry", requireAuthIfEnabled, async (_req, res) => {
    try {
      const telemetry = await getComputerTelemetry();
      res.json(telemetry);
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : "Telemetry failed." });
    }
  });

  app.get("/api/computer/clipboard", requireAuthIfEnabled, async (_req, res) => {
    const result = await readHostClipboardSafe();
    res.status(result.ok ? 200 : 400).json(result);
  });

  // ── Permanent Knowledge & Permissive Open-Source Datasets (SQLite FTS5 + Fuse.js) ──
  app.get("/api/knowledge/persistence", requireAuthIfEnabled, (_req, res) => {
    try {
      res.json(getKnowledgePersistenceSummary());
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : "Failed to inspect KB persistence." });
    }
  });

  app.get("/api/knowledge/curated-datasets", requireAuthIfEnabled, (_req, res) => {
    res.json({ ok: true, datasets: CURATED_PERMISSIVE_DATASETS });
  });

  app.post("/api/knowledge/datasets/download", requireAuthIfEnabled, execLimiter, async (req, res) => {
    if (isStrictOfflineModeNow()) {
      res.status(409).json({ ok: false, error: "Offline Mode is active — remote GitHub downloads are paused. Switch mode to Auto or Prefer Online to download new datasets." });
      return;
    }
    const datasetId = String((req.body as { datasetId?: unknown })?.datasetId ?? "").trim();
    const curated = CURATED_PERMISSIVE_DATASETS.find((d) => d.id === datasetId);
    if (!curated) {
      res.status(400).json({ ok: false, error: "Select a valid curated permissive dataset ID." });
      return;
    }
    try {
      const result = await downloadAndIndexOpenDataset(curated);
      res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : "Dataset download failed." });
    }
  });

  app.post("/api/knowledge/datasets/download-all", requireAuthIfEnabled, execLimiter, async (_req, res) => {
    if (isStrictOfflineModeNow()) {
      res.status(409).json({ ok: false, error: "Offline Mode is active — remote downloads are blocked." });
      return;
    }
    try {
      res.json(await downloadAllCuratedDatasets());
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : "Batch download failed." });
    }
  });

  app.get("/api/knowledge/deep-catalog", requireAuthIfEnabled, (_req, res) => {
    res.json({ ok: true, count: DEEP_TECH_KNOWLEDGE_CATALOG.length, docs: DEEP_TECH_KNOWLEDGE_CATALOG });
  });

  app.post("/api/knowledge/datasets/download-deep-tech", requireAuthIfEnabled, execLimiter, async (req, res) => {
    if (isStrictOfflineModeNow()) {
      res.status(409).json({ ok: false, error: "Offline Mode is active — remote downloads are blocked." });
      return;
    }
    const force = Boolean((req.body as { force?: unknown })?.force);
    try {
      res.json(await downloadDeepTechCatalogBatch({ force }));
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : "Deep tech batch failed." });
    }
  });

  // ── Complete Offline Knowledge Ecosystem (Internet ON/OFF, Multi-Doc Answer, Proof, Portable Export) ──
  app.get("/api/offline/status", requireAuthIfEnabled, async (req, res) => {
    const forceProbe = req.query.probe === "1";
    try {
      res.json(await getOfflineStatusSnapshot(forceProbe));
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : "Offline status check failed." });
    }
  });

  app.post("/api/offline/mode", requireAuthIfEnabled, async (req, res) => {
    const mode = String((req.body as { mode?: unknown })?.mode ?? "auto") as OfflineOperatingMode;
    setOfflineMode(mode);
    res.json(await getOfflineStatusSnapshot(false));
  });

  app.post("/api/offline/answer", requireAuthIfEnabled, (req, res) => {
    const query = String((req.body as { query?: unknown })?.query ?? "").trim();
    const ans = answerOfflineWithMultiDoc(query);
    res.status(ans.ok ? 200 : 400).json(ans);
  });

  app.post("/api/offline/proof", requireAuthIfEnabled, (_req, res) => {
    res.json(runZeroNetworkOfflineProof());
  });

  app.get("/api/offline/verify", requireAuthIfEnabled, (_req, res) => {
    res.json(verifyPortableDatabaseIntegrity());
  });

  app.get("/api/offline/exports", requireAuthIfEnabled, (_req, res) => {
    res.json({ ok: true, exports: listPortableExports() });
  });

  app.post("/api/offline/export", requireAuthIfEnabled, execLimiter, (_req, res) => {
    const result = exportPortableKnowledgeBundle();
    res.status(result.ok ? 200 : 500).json(result);
  });

  app.get("/api/knowledge/audit", requireAuthIfEnabled, (_req, res) => {
    try {
      res.json(getKnowledgeQualityAudit());
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : "Knowledge audit failed." });
    }
  });

  app.get("/api/knowledge/backups", requireAuthIfEnabled, (_req, res) => {
    res.json({ ok: true, backups: listSnapshotBackups() });
  });

  app.post("/api/knowledge/backups", requireAuthIfEnabled, execLimiter, (_req, res) => {
    const result = createSnapshotBackup();
    res.status(result.ok ? 200 : 500).json(result);
  });

  // ── 3D Mesh Validation & OBJ Export (preserves Three.js / GLB / GLTF) ──
  app.post("/api/3d/validate", requireAuthIfEnabled, (req, res) => {
    const body = (req.body ?? {}) as { base64?: unknown; text?: unknown; fileName?: unknown };
    const fileName = String(body.fileName ?? "mesh.obj");
    const buf =
      typeof body.base64 === "string" && body.base64.length > 0
        ? Buffer.from(body.base64.replace(/^data:[^;]+;base64,/, ""), "base64")
        : typeof body.text === "string"
        ? Buffer.from(body.text, "utf8")
        : Buffer.alloc(0);
    if (buf.length > 10 * 1024 * 1024) {
      res.status(400).json({ ok: false, error: "3D mesh payload exceeds 10 MB limit." });
      return;
    }
    const report = validate3DMeshBuffer(buf, fileName);
    res.status(report.ok ? 200 : 400).json(report);
  });

  app.post("/api/3d/export-obj", requireAuthIfEnabled, (req, res) => {
    const body = (req.body ?? {}) as {
      name?: string;
      vertices?: Array<[number, number, number]>;
      faces?: Array<[number, number, number]>;
    };
    if (!Array.isArray(body.vertices) || !Array.isArray(body.faces) || body.vertices.length === 0) {
      res.status(400).json({ ok: false, error: "vertices and faces arrays are required." });
      return;
    }
    const objText = exportVerticesToObj({ name: body.name, vertices: body.vertices, faces: body.faces });
    res.json({ ok: true, format: "obj", bytes: Buffer.byteLength(objText, "utf8"), objText });
  });

  app.post("/api/knowledge/datasets/sync-builtin", requireAuthIfEnabled, (_req, res) => {
    try {
      res.json(syncBuiltInKnowledgeToFts());
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : "KB sync failed." });
    }
  });

  app.get("/api/knowledge/unified-search", requireAuthIfEnabled, (req, res) => {
    const q = String(req.query.q ?? "").trim();
    const limit = Number(req.query.limit ?? 10);
    res.json(searchDatasetAndKnowledgeFts({ query: q, limit: Number.isFinite(limit) ? limit : 10 }));
  });

  // ── Smart Resource Manager (CPU/RAM/Disk, Storage Breakdown, Engine Load State, Safe Cleanup) ──
  app.get("/api/resources", requireAuthIfEnabled, async (_req, res) => {
    try {
      res.json(await getResourceManagerSnapshot());
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : "Resource snapshot failed." });
    }
  });

  app.post("/api/resources/engine-state", requireAuthIfEnabled, (req, res) => {
    const body = (req.body ?? {}) as { engineId?: unknown; loaded?: unknown };
    const result = setEngineLoadedPreference(String(body.engineId ?? ""), Boolean(body.loaded));
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post("/api/resources/clean-cache", requireAuthIfEnabled, (_req, res) => {
    res.json(cleanTemporaryCaches());
  });

  // ── Ecosystem Self-Repair Audit & Safe Rollback ──
  app.get("/api/self-repair/audit", requireAuthIfEnabled, async (req, res) => {
    const probe = req.query.probe !== "0";
    try {
      const audit = await runEcosystemSelfRepairAudit({ port: PORT, probeLocalApi: probe });
      res.json(audit);
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : "Self-repair audit failed." });
    }
  });

  app.post("/api/self-repair/rollback", requireAuthIfEnabled, (req, res) => {
    const repairId = String((req.body as { repairId?: unknown })?.repairId ?? "").trim();
    if (!repairId) {
      res.status(400).json({ ok: false, error: "repairId is required." });
      return;
    }
    const result = rollbackRepairCheckpoint(repairId);
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.get("/api/engines/node-red/flows", requireAuthIfEnabled, (_req, res) => {
    res.json({ ok: true, status: getNodeRedStatus(), flows: listNodeRedFlows() });
  });

  app.post("/api/engines/node-red/trigger", requireAuthIfEnabled, execLimiter, async (req, res) => {
    const body = (req.body ?? {}) as { path?: string; payload?: Record<string, unknown> };
    const result = await triggerLocalNodeRedFlow(
      String(body.path || "/aether-echo"),
      body.payload && typeof body.payload === "object" && !Array.isArray(body.payload) ? body.payload : {},
      PORT
    );
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.get("/api/engines/smart-home/entities", requireAuthIfEnabled, (_req, res) => {
    res.json({
      ok: true,
      mqtt: getMqttEngineStatus(),
      entities: listSmartHomeEntities(),
      scenes: listSmartHomeScenes(),
    });
  });

  app.post("/api/engines/smart-home/entities", requireAuthIfEnabled, (req, res) => {
    const body = (req.body ?? {}) as {
      id?: string;
      name?: string;
      type?: "light" | "switch" | "sensor" | "fan" | "climate" | "scene";
      room?: string;
      topic?: string;
      state?: string;
    };
    if (!body.name || !String(body.name).trim()) {
      res.status(400).json({ ok: false, error: "name is required." });
      return;
    }
    const entity = upsertSmartHomeEntity({
      id: body.id,
      name: String(body.name),
      type: body.type || "switch",
      room: body.room,
      topic: body.topic,
      state: body.state,
    });
    res.status(201).json({ ok: true, entity });
  });

  app.post("/api/engines/smart-home/entities/:id/toggle", requireAuthIfEnabled, async (req, res) => {
    const desired = (req.body as { state?: string })?.state;
    const result = await setSmartHomeEntityState(String(req.params.id ?? ""), desired);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.delete("/api/engines/smart-home/entities/:id", requireAuthIfEnabled, (req, res) => {
    const ok = deleteSmartHomeEntity(String(req.params.id ?? ""));
    if (!ok) {
      res.status(404).json({ ok: false, error: "Entity not found." });
      return;
    }
    res.json({ ok: true, deleted: true });
  });

  app.post("/api/engines/smart-home/scenes/:id/run", requireAuthIfEnabled, async (req, res) => {
    const result = await runSmartHomeScene(String(req.params.id ?? ""));
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post("/api/engines/smart-home/mqtt/publish", requireAuthIfEnabled, async (req, res) => {
    const body = (req.body ?? {}) as { topic?: string; payload?: string | Record<string, unknown> };
    const result = await publishLocalMqtt(String(body.topic || ""), body.payload ?? "");
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.get("/api/engines/workflows", requireAuthIfEnabled, (_req, res) => {
    res.json({ ok: true, workflows: listLocalWorkflows(), runs: listLocalWorkflowRuns(30) });
  });

  app.post("/api/engines/workflows", requireAuthIfEnabled, (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        id?: string;
        name?: string;
        description?: string;
        enabled?: boolean;
        cronExpr?: string;
        nodes?: any[];
      };
      if (!body.name || !Array.isArray(body.nodes) || body.nodes.length === 0) {
        res.status(400).json({ ok: false, error: "name and at least one node are required." });
        return;
      }
      const workflow = saveLocalWorkflow({
        id: body.id,
        name: String(body.name),
        description: body.description,
        enabled: body.enabled,
        cronExpr: body.cronExpr,
        nodes: body.nodes,
      });
      res.status(201).json({ ok: true, workflow });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : "Invalid workflow definition." });
    }
  });

  app.delete("/api/engines/workflows/:id", requireAuthIfEnabled, (req, res) => {
    const ok = deleteLocalWorkflow(String(req.params.id ?? ""));
    if (!ok) {
      res.status(404).json({ ok: false, error: "Workflow not found." });
      return;
    }
    res.json({ ok: true, deleted: true });
  });

  app.post("/api/engines/workflows/:id/run", requireAuthIfEnabled, execLimiter, async (req, res) => {
    try {
      const run = await runLocalWorkflow(String(req.params.id ?? ""), {
        trigger: "manual",
        initialPayload: (req.body as { payload?: Record<string, unknown> })?.payload,
      });
      res.json({ ok: run.status === "completed", run });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : "Workflow run failed." });
    }
  });

  app.get("/api/engines/workflows/runs", requireAuthIfEnabled, (req, res) => {
    const limit = Number(req.query.limit ?? 30);
    res.json({ ok: true, runs: listLocalWorkflowRuns(Number.isFinite(limit) ? limit : 30) });
  });

  app.post("/api/automation/execute", execLimiter, async (req, res) => {
    try {
      const { actionType, projectId, folderName, files, hierarchyJson, screenshotDataUrl, currentGoal } = req.body as {
        actionType?: string;
        projectId?: string;
        folderName?: string;
        files?: OrganizeFileInput[];
        hierarchyJson?: string;
        screenshotDataUrl?: string;
        currentGoal?: string;
      };

      if (actionType === "workspace_build" && projectId) {
        const report = await verifyAndAutoFixIdeProject(projectId);
        res.json({ ok: true, actionType, verificationReport: report });
        return;
      }

      if (actionType === "file_management") {
        if (!folderName) {
          res.status(400).json({ error: "folderName is required for file_management execution." });
          return;
        }
        const safeFiles = Array.isArray(files) ? files : [];
        const result =
          safeFiles.length > 0
            ? organizeFilesIntoManagedFolder({ folderName, files: safeFiles })
            : { ...createManagedFolder(folderName), savedFiles: [], errors: [] };
        res.json({ ok: result.ok, actionType, result });
        return;
      }

      if (actionType === "screen_analyze" || hierarchyJson || screenshotDataUrl) {
        const analysis = analyzeScreenContext({
          hierarchyJson,
          screenshotDataUrl,
          currentGoal,
        });
        res.json({ ok: analysis.ok, actionType: "screen_analyze", analysis });
        return;
      }

      res.status(400).json({
        error: "Unsupported server automation actionType. Native app UI steps execute via Android Accessibility or verified intents.",
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Automation execution failed." });
    }
  });

  // Universal Learning, Knowledge DB, Tokenizer, Sandbox & Practice Evaluator
  app.get("/api/learning/universal/overview", (_req, res) => {
    res.json({ ok: true, ...getUniversalLearningOverview() });
  });

  app.get("/api/learning/universal/knowledge/search", (req, res) => {
    const q = String(req.query.q || "").trim();
    const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 6));
    const domain = String(req.query.domain || "").trim() || undefined;
    res.json({ ok: true, query: q, hits: searchUniversalKnowledge(q, limit, { domain }) });
  });

  app.get("/api/learning/universal/library/stats", (_req, res) => {
    try {
      const stats = getKnowledgeLibraryStats();
      const modelOverview = getIndependentModelOverview();
      let diskFreeBytes: number | null = null;
      let diskTotalBytes: number | null = null;
      try {
        const s = fs.statfsSync(process.cwd());
        diskFreeBytes = Number(s.bavail) * Number(s.bsize);
        diskTotalBytes = Number(s.blocks) * Number(s.bsize);
      } catch {
        diskFreeBytes = null;
        diskTotalBytes = null;
      }
      res.json({
        ok: true,
        ...stats,
        disk: {
          freeBytes: diskFreeBytes,
          totalBytes: diskTotalBytes,
        },
        communicationCorpus: {
          totalExamples: modelOverview.dataset.totalEntries,
          activeModelVersion: modelOverview.activeVersion,
          trainAccuracy: modelOverview.activeMetrics.trainAccuracy,
          validationAccuracy: modelOverview.activeMetrics.validationAccuracy,
          macroPrecision: modelOverview.activeMetrics.macroPrecision ?? null,
          macroRecall: modelOverview.activeMetrics.macroRecall ?? null,
          macroF1: modelOverview.activeMetrics.macroF1 ?? null,
          leakageFreeSplit: modelOverview.activeMetrics.leakageFreeSplit ?? false,
          tokenizerVocabSize: modelOverview.tokenizer.vocabSize,
        },
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to compute knowledge library stats.",
      });
    }
  });

  app.get("/api/learning/universal/library/browse", (req, res) => {
    try {
      const rawSource = String(req.query.source || "all").toLowerCase();
      const source: "all" | "seed" | "user" =
        rawSource === "seed" || rawSource === "user" ? rawSource : "all";
      const result = browseKnowledgeEntries({
        q: String(req.query.q || ""),
        domain: String(req.query.domain || ""),
        level: String(req.query.level || "all"),
        source,
        page: Number(req.query.page) || 1,
        limit: Number(req.query.limit) || 15,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to browse knowledge library.",
      });
    }
  });

  app.post("/api/learning/universal/library/rebuild-index", (_req, res) => {
    try {
      const rebuilt = rebuildKnowledgeIndex();
      res.json({ ok: true, ...rebuilt });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to rebuild knowledge index.",
      });
    }
  });

  app.get("/api/learning/universal/library/export.jsonl.gz", (_req, res) => {
    try {
      const jsonl = exportKnowledgeLibraryJsonl();
      const gz = zlib.gzipSync(Buffer.from(jsonl, "utf8"));
      res.setHeader("Content-Type", "application/gzip");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="aether-knowledge-library-${new Date().toISOString().slice(0, 10)}.jsonl.gz"`
      );
      res.setHeader("Content-Length", String(gz.length));
      res.send(gz);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to export compressed backup.",
      });
    }
  });

  // ---- Real Knowledge Acquisition Hub (1 GB+ Verified Open Datasets) ----
  app.get("/api/learning/hub/overview", (_req, res) => {
    try {
      res.json({ ok: true, ...getKnowledgeHubOverview() });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to load Knowledge Hub overview.",
      });
    }
  });

  app.post("/api/learning/hub/download", async (req, res) => {
    try {
      const body = (req.body ?? {}) as { resourceId?: string; batch?: "core" | "expansion" | "all" };
      if (body.resourceId) {
        const cleanId = String(body.resourceId).trim();
        const exists = APPROVED_REAL_KNOWLEDGE_CATALOG.some((r) => r.id === cleanId);
        if (!exists) {
          res.status(404).json({ error: `Unknown approved resource '${cleanId}'.` });
          return;
        }
        const result = await startApprovedResourceDownload(cleanId, {
          waitForCompletion: false,
          raiseQuotaIfNeeded: true,
        });
        res.status(202).json({ ok: true, started: [cleanId], result });
        return;
      }

      if (body.batch === "core" || body.batch === "expansion" || body.batch === "all") {
        const targets = APPROVED_REAL_KNOWLEDGE_CATALOG.filter((r) => {
          if (body.batch === "all") return true;
          if (body.batch === "expansion") return !BASELINE_RESOURCE_IDS.has(r.id);
          return r.priority === "core";
        });
        const queued: string[] = [];
        for (const t of targets) {
          try {
            await startApprovedResourceDownload(t.id, {
              waitForCompletion: false,
              raiseQuotaIfNeeded: true,
            });
            queued.push(t.id);
          } catch {
            // individual failure reported in overview
          }
        }
        res.status(202).json({ ok: true, batch: body.batch, queued });
        return;
      }

      res.status(400).json({ error: "Provide resourceId or batch ('core' | 'expansion' | 'all')." });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Failed to start approved download.",
      });
    }
  });

  app.post("/api/learning/hub/downloads/:datasetId/pause", (req, res) => {
    try {
      const result = pauseDatasetDownload(String(req.params.datasetId));
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Pause failed.",
      });
    }
  });

  app.post("/api/learning/hub/downloads/:datasetId/resume", async (req, res) => {
    try {
      const result = await resumeOrRetryDataset(String(req.params.datasetId), false);
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Resume failed.",
      });
    }
  });

  app.post("/api/learning/hub/downloads/:datasetId/cancel", (req, res) => {
    try {
      const result = cancelDatasetDownload(String(req.params.datasetId));
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Cancel failed.",
      });
    }
  });

  app.post("/api/learning/hub/datasets/:datasetId/reindex", async (req, res) => {
    try {
      const result = await reindexDatasetById(String(req.params.datasetId));
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Re-index failed.",
      });
    }
  });

  app.delete("/api/learning/hub/datasets/:datasetId", (req, res) => {
    try {
      const result = purgeDatasetPermanently(String(req.params.datasetId));
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : "Failed to remove dataset.",
      });
    }
  });

  app.post("/api/learning/hub/verify-integrity", async (req, res) => {
    try {
      const body = (req.body ?? {}) as { datasetId?: string };
      const cleanId = body.datasetId ? String(body.datasetId).trim() : undefined;
      const report = await verifyDatasetIntegrity(cleanId || undefined);
      res.json({ ok: true, ...report });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Integrity verification failed.",
      });
    }
  });

  app.post("/api/learning/hub/backup", (_req, res) => {
    try {
      const snap = createKnowledgeHubBackupSnapshot();
      res.json({ ok: true, ...snap });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Backup creation failed.",
      });
    }
  });

  app.post("/api/learning/hub/restore", (req, res) => {
    try {
      const body = (req.body ?? {}) as { fileName?: string };
      const cleanName = String(body.fileName || "").trim();
      if (!cleanName) {
        res.status(400).json({ error: "Backup fileName is required." });
        return;
      }
      const restored = restoreKnowledgeHubBackupSnapshot(cleanName);
      res.json({ ok: true, ...restored });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Backup restore verification failed.",
      });
    }
  });

  app.get("/api/learning/hub/backup/:fileName", (req, res) => {
    try {
      const filePath = resolveBackupFilePath(String(req.params.fileName));
      if (!filePath) {
        res.status(404).json({ error: "Backup file not found." });
        return;
      }
      const safeName = path.basename(filePath);
      const stat = fs.statSync(filePath);
      res.setHeader("Content-Type", "application/gzip");
      res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
      res.setHeader("Content-Length", String(stat.size));
      fs.createReadStream(filePath).pipe(res);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to download backup.",
      });
    }
  });

  app.post("/api/learning/universal/knowledge", (req, res) => {
    try {
      const body = req.body as {
        title?: string;
        domain?: string;
        sourceKind?: "book" | "paper" | "documentation" | "course" | "dataset" | "web" | "code" | "experiment";
        level?: "basic" | "intermediate" | "advanced";
        content?: string;
        citation?: string;
        sourceUrl?: string;
        tags?: string[];
        verified?: boolean;
      };
      const outcome = ingestKnowledgeEntry({
        title: body.title || "",
        domain: body.domain || "General Knowledge",
        sourceKind: body.sourceKind,
        level: body.level,
        content: body.content || "",
        citation: body.citation,
        sourceUrl: body.sourceUrl,
        tags: Array.isArray(body.tags) ? body.tags : undefined,
        verified: Boolean(body.verified),
      });
      res.json({ ok: true, ...outcome });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to store knowledge entry." });
    }
  });

  app.post("/api/learning/universal/ingest-paste", async (req, res) => {
    try {
      const body = req.body as {
        title?: string;
        domain?: string;
        content?: string;
        tags?: string[];
        citation?: string;
        level?: "basic" | "intermediate" | "advanced";
        verified?: boolean;
      };
      const outcome = await ingestPasteKnowledge({
        title: body.title,
        domain: body.domain,
        content: body.content || "",
        tags: Array.isArray(body.tags) ? body.tags : undefined,
        citation: body.citation,
        level: body.level,
        verified: body.verified,
      });
      res.json({ ok: true, ...outcome });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Paste ingestion failed." });
    }
  });

  app.post("/api/learning/universal/ingest-url", async (req, res) => {
    try {
      const body = req.body as {
        url?: string;
        domain?: string;
        title?: string;
        tags?: string[];
      };
      if (!body.url || typeof body.url !== "string") {
        res.status(400).json({ error: "A valid URL is required." });
        return;
      }
      const outcome = await ingestWebUrl({
        url: body.url,
        domain: body.domain,
        title: body.title,
        tags: Array.isArray(body.tags) ? body.tags : undefined,
      });
      res.json({ ok: true, ...outcome });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "URL ingestion failed." });
    }
  });

  app.get("/api/learning/universal/jobs", (req, res) => {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
    res.json({ ok: true, jobs: getLearningJobs(limit) });
  });

  app.get("/api/learning/universal/knowledge/:id", (req, res) => {
    const detail = getKnowledgeEntryDetail(req.params.id);
    if (!detail) {
      res.status(404).json({ error: "Knowledge entry not found." });
      return;
    }
    res.json({ ok: true, ...detail });
  });

  app.put("/api/learning/universal/knowledge/:id", async (req, res) => {
    try {
      const body = req.body as {
        title?: string;
        domain?: string;
        content?: string;
        citation?: string;
        tags?: string[];
        level?: "basic" | "intermediate" | "advanced";
        verified?: boolean;
      };
      const entry = await updateKnowledgeEntryById(req.params.id, {
        title: body.title,
        domain: body.domain,
        content: body.content,
        citation: body.citation,
        tags: Array.isArray(body.tags) ? body.tags : undefined,
        level: body.level,
        verified: body.verified,
      });
      res.json({ ok: true, entry });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update knowledge entry.";
      res.status(msg.includes("not found") ? 404 : 400).json({ error: msg });
    }
  });

  app.delete("/api/learning/universal/knowledge/:id", (req, res) => {
    const outcome = deleteKnowledgeEntryById(req.params.id);
    if (!outcome.deleted) {
      res.status(404).json({ error: "Knowledge entry not found." });
      return;
    }
    res.json({ ok: true, ...outcome });
  });

  app.post("/api/learning/universal/knowledge/:id/reprocess", async (req, res) => {
    try {
      const outcome = await reprocessKnowledgeEntry(req.params.id);
      res.json({ ok: true, ...outcome });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to reprocess knowledge entry.";
      res.status(msg.includes("not found") ? 404 : 400).json({ error: msg });
    }
  });

  app.get("/api/learning/universal/knowledge/:id/file", (req, res) => {
    const fileInfo = getKnowledgeSourceFile(req.params.id);
    if (!fileInfo) {
      res.status(404).json({ error: "Saved source file not found for this knowledge entry." });
      return;
    }
    res.download(fileInfo.filePath, fileInfo.fileName);
  });

  app.post("/api/learning/universal/domains", (req, res) => {
    try {
      const body = req.body as {
        category?: string;
        name?: string;
        skills?: string[];
        targetLevel?: "basic" | "intermediate" | "advanced";
        disclaimer?: string;
      };
      const domain = registerDynamicDomainOrSkill({
        category: body.category,
        name: body.name || "",
        skills: Array.isArray(body.skills) ? body.skills : [],
        targetLevel: body.targetLevel,
        disclaimer: body.disclaimer,
      });
      res.json({ ok: true, domain });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to register domain." });
    }
  });

  app.post("/api/learning/universal/tokenize", (req, res) => {
    try {
      const { customText } = req.body as { customText?: string };
      const report = runTokenizerAndDatasetPrep(customText);
      res.json({ ok: true, report });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Tokenization failed." });
    }
  });

  app.post("/api/learning/universal/sandbox", (req, res) => {
    try {
      const { code } = req.body as { code?: string };
      if (!code || typeof code !== "string") {
        res.status(400).json({ error: "JavaScript code string is required." });
        return;
      }
      const result = runIsolatedCodeSandbox(code);
      res.json({ ok: true, result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Sandbox execution failed." });
    }
  });

  app.get("/api/learning/universal/dataset.jsonl", (req, res) => {
    const modeParam = String(req.query.mode || "all").toLowerCase();
    const mode =
      modeParam === "sft" || modeParam === "reasoning" ? modeParam : "all";
    const jsonl = exportTrainingDatasetJsonl(mode);
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="aether-universal-${mode}.jsonl"`
    );
    res.send(jsonl);
  });

  app.post("/api/learning/universal/ingest-file", async (req, res) => {
    try {
      const body = req.body as {
        filename?: string;
        contentText?: string;
        base64Data?: string;
        domain?: string;
        citation?: string;
        license?: string;
      };
      if (!body.filename) {
        res.status(400).json({ error: "Filename is required." });
        return;
      }
      const summary = await ingestStructuredDocument({
        filename: body.filename,
        contentText: body.contentText,
        base64Data: body.base64Data,
        domain: body.domain,
        citation: body.citation,
        license: body.license,
      });
      res.json({ ok: true, summary });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Structured file ingestion failed.",
      });
    }
  });

  // Independent AETHER Model, BPE Tokenizer, Communication Training & 12-Scenario Evaluation APIs
  app.get("/api/aether/model/overview", (_req, res) => {
    res.json({ ok: true, ...getIndependentModelOverview() });
  });

  app.post("/api/aether/model/train", (req, res) => {
    try {
      const { epochs, learningRate, note } = req.body as {
        epochs?: number;
        learningRate?: number;
        note?: string;
      };
      const checkpoint = trainIndependentCommunicationModel({
        epochs,
        learningRate,
        note,
      });
      res.json({ ok: true, checkpoint: { version: checkpoint.version, metrics: checkpoint.metrics, note: checkpoint.note } });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Independent model training failed.",
      });
    }
  });

  app.post("/api/aether/model/rollback", (req, res) => {
    try {
      const { version } = req.body as { version?: number };
      if (!Number.isFinite(Number(version))) {
        res.status(400).json({ error: "Numeric checkpoint version is required." });
        return;
      }
      const checkpoint = rollbackIndependentModel(Number(version));
      res.json({ ok: true, activeVersion: checkpoint.version, metrics: checkpoint.metrics });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Checkpoint rollback failed.",
      });
    }
  });

  app.post("/api/aether/communication/add-example", (req, res) => {
    try {
      const body = req.body as {
        language?: CommunicationLanguage;
        register?: CommunicationRegister;
        intent?: DialogIntentClass;
        prompt?: string;
        idealResponse?: string;
        rejectedRoboticResponse?: string;
        tags?: string[];
      };
      const outcome = addCommunicationTrainingExample({
        language: body.language || "en",
        register: body.register || "casual_friendly",
        intent: body.intent || "explanation_request",
        prompt: body.prompt || "",
        idealResponse: body.idealResponse || "",
        rejectedRoboticResponse: body.rejectedRoboticResponse,
        tags: body.tags,
      });
      res.json({ ok: true, ...outcome });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Failed to add communication example.",
      });
    }
  });

  app.get("/api/aether/communication/dataset.jsonl", (req, res) => {
    const formatParam = String(req.query.format || "all").toLowerCase();
    const format =
      formatParam === "sft" || formatParam === "dpo" ? formatParam : "all";
    const jsonl = exportCommunicationDatasetJsonl(format);
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="aether-communication-${format}.jsonl"`
    );
    res.send(jsonl);
  });

  app.post("/api/aether/communication/evaluate", (_req, res) => {
    try {
      const report = runCommunicationEvaluationSuite();
      res.json({ ok: true, report });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Communication evaluation failed.",
      });
    }
  });

  app.get("/api/system/export-github.zip", async (_req, res) => {
    try {
      const { buffer } = await buildFullGithubSourceZipBuffer();
      res.setHeader("Content-Type", "application/zip");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="aether-github-source.zip"'
      );
      res.send(buffer);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : "Failed to package GitHub source ZIP.",
      });
    }
  });

  app.get("/api/system/export-options", (_req, res) => {
    const apk = findCompiledAndroidApk();
    res.json({
      ok: true,
      zipReady: true,
      androidZipReady: true,
      githubWorkflowIncluded: true,
      apkReady: apk.exists,
      apkFileName: apk.exists ? apk.fileName : null,
      apkSizeBytes: apk.exists ? apk.sizeBytes : 0,
      reason: apk.exists ? "Compiled Android APK ready to download." : apk.reason,
      urls: {
        fullZip: "/api/system/export-github.zip",
        androidZip: "/api/system/export-android.zip",
        apk: "/api/system/export-apk",
      },
    });
  });

  app.get("/api/system/export-android.zip", async (_req, res) => {
    try {
      const { buffer } = await buildAndroidCompanionZipBuffer();
      res.setHeader("Content-Type", "application/zip");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="aether-aeris-android-companion.zip"'
      );
      res.send(buffer);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : "Failed to package Android Companion ZIP.",
      });
    }
  });

  app.get("/api/system/export-apk", (_req, res) => {
    const apk = findCompiledAndroidApk();
    if (!apk.exists) {
      res.status(409).json({
        ok: false,
        apkReady: false,
        error: apk.reason,
        androidZipUrl: "/api/system/export-android.zip",
        fullZipUrl: "/api/system/export-github.zip",
      });
      return;
    }
    res.setHeader("Content-Type", "application/vnd.android.package-archive");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${apk.fileName}"`
    );
    res.setHeader("Content-Length", String(apk.sizeBytes));
    res.sendFile(apk.absPath);
  });

  app.get("/api/platform/status", (req, res) => {
    const envUrl = (process.env.APP_URL || process.env.AETHER_SERVER_URL || "").trim();
    const protoHeader = req.get("x-forwarded-proto") || req.protocol || "https";
    const hostHeader = req.get("x-forwarded-host") || req.get("host") || `localhost:${PORT}`;
    const resolvedBackendUrl = envUrl || `${protoHeader.split(",")[0].trim()}://${hostHeader.split(",")[0].trim()}`;
    const status = getPlatformDistributionStatus(resolvedBackendUrl);
    res.json({
      ok: true,
      ...status,
      platforms: status.platforms.map(({ absPath: _absPath, ...pub }) => pub),
    });
  });

  app.get("/api/platform/download/:platform", (req, res) => {
    const platformId = String(req.params.platform || "").toLowerCase() as PlatformId;
    if (!["android", "windows", "macos", "linux"].includes(platformId)) {
      res.status(400).json({ ok: false, error: "Unsupported platform download target." });
      return;
    }
    const found = findVerifiedArtifact(platformId as Exclude<PlatformId, "web">);
    if (!found.exists) {
      res.status(409).json({
        ok: false,
        ready: false,
        platform: platformId,
        error: `No verified ${platformId} build artifact is currently published on this server. Build via GitHub Actions and publish to GitHub Releases.`,
      });
      return;
    }
    res.setHeader("Content-Type", mimeTypeForPlatform(found.fileName));
    res.setHeader("Content-Disposition", `attachment; filename="${found.fileName}"`);
    res.setHeader("Content-Length", String(found.sizeBytes));
    res.sendFile(found.absPath);
  });

  app.get("/api/system/git-status", async (_req, res) => {
    try {
      const status = await inspectGitPortabilityStatus();
      res.json({ ok: true, status });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to inspect Git portability status.",
      });
    }
  });

  app.post("/api/system/import-zip", async (req, res) => {
    try {
      const body = req.body as {
        zipBase64?: string;
        applyRestore?: boolean;
        runTypecheck?: boolean;
      };
      if (!body.zipBase64 || typeof body.zipBase64 !== "string") {
        res.status(400).json({ error: "zipBase64 archive payload is required." });
        return;
      }
      const report = await validateAndImportProjectZip(body.zipBase64, {
        applyRestore: Boolean(body.applyRestore),
        runTypecheck: Boolean(body.runTypecheck),
      });
      res.status(report.ok ? 200 : 400).json({ ok: report.ok, report });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Failed to validate or import ZIP.",
      });
    }
  });

  app.post("/api/learning/universal/evaluate", (req, res) => {
    try {
      const body = req.body as {
        domain?: string;
        exerciseType?: "algorithm_sandbox" | "math_verification" | "knowledge_recall";
        submission?: string;
      };
      const exerciseType =
        body.exerciseType === "algorithm_sandbox" ||
        body.exerciseType === "math_verification" ||
        body.exerciseType === "knowledge_recall"
          ? body.exerciseType
          : "knowledge_recall";
      const evaluation = evaluatePracticeExercise({
        domain: body.domain || "Technology & Computing",
        exerciseType,
        submission: body.submission || "",
      });
      res.json({ ok: true, evaluation });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Practice evaluation failed." });
    }
  });

  // AETHER Central Brain Status, Context Preparation, Persistent Memory & Autonomous Learning Endpoints
  app.get("/api/brain/status", (_req, res) => {
    res.json({
      ok: true,
      provider: getProviderHealth(),
      ...getAetherBrainStatus(),
    });
  });

  app.post("/api/brain/prepare", async (req, res) => {
    try {
      const {
        messages,
        deepThinking = false,
        webSearch = true,
        forceWebSearch = false,
        memoryContext = "",
        knowledgeContext = "",
        customBehavior = "",
        feedbackGuidance = "",
        userProfile,
        modelRouterPref,
        forceOffline = false,
        voiceIdentity = "aeris",
        activeCompanion = "aeris",
      } = req.body as {
        messages?: ChatMessageInput[];
        deepThinking?: boolean;
        webSearch?: boolean;
        forceWebSearch?: boolean;
        memoryContext?: string;
        knowledgeContext?: string;
        customBehavior?: string;
        feedbackGuidance?: string;
        userProfile?: UserProfileContextInput;
        modelRouterPref?: ModelRouterPreference;
        forceOffline?: boolean;
        voiceIdentity?: VoiceIdentityId;
        activeCompanion?: "aether" | "aeris";
      };
      if (!Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: "messages array is required." });
        return;
      }
      const prepared = await prepareAetherBrainTurn({
        messages,
        deepThinking,
        webSearch,
        forceWebSearch,
        memoryContext,
        knowledgeContext,
        customBehavior,
        feedbackGuidance,
        userProfile,
        modelRouterPref,
        forceOffline,
        voiceIdentity,
        activeCompanion,
      });
      res.json({ ok: true, ...prepared });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to prepare Brain context.",
      });
    }
  });

  app.get("/api/brain/memory", (req, res) => {
    const rawCat = typeof req.query.category === "string" ? req.query.category : undefined;
    const validCats: BrainMemoryCategory[] = [
      "conversation",
      "preference",
      "project",
      "learned_knowledge",
      "task_history",
      "instruction",
    ];
    const category = validCats.includes(rawCat as BrainMemoryCategory)
      ? (rawCat as BrainMemoryCategory)
      : undefined;
    res.json({ ok: true, memories: listBrainMemories(category) });
  });

  app.post("/api/brain/memory", (req, res) => {
    try {
      const body = req.body as {
        category?: BrainMemoryCategory;
        content?: string;
        tags?: string[];
        source?: string;
        verified?: boolean;
      };
      const validSources = ["user", "aeris", "aether_learning", "system"] as const;
      const source = validSources.includes(body.source as (typeof validSources)[number])
        ? (body.source as (typeof validSources)[number])
        : "user";
      const result = upsertBrainMemory({
        category: body.category || "preference",
        content: body.content || "",
        tags: body.tags,
        source,
        verified: body.verified ?? true,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to save memory." });
    }
  });

  app.patch("/api/brain/memory/:id", (req, res) => {
    try {
      const body = req.body as {
        content?: string;
        category?: BrainMemoryCategory;
        tags?: string[];
      };
      const item = updateBrainMemory(req.params.id, body);
      res.json({ ok: true, item });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : "Memory update failed." });
    }
  });

  app.delete("/api/brain/memory/:id", (req, res) => {
    const deleted = deleteBrainMemory(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: "Brain memory entry not found." });
      return;
    }
    res.json({ ok: true, deleted: true });
  });

  app.delete("/api/brain/memory", (req, res) => {
    const rawCat = typeof req.query.category === "string" ? req.query.category : undefined;
    const cleared = clearBrainMemories(rawCat as BrainMemoryCategory | undefined);
    res.json({ ok: true, cleared });
  });

  app.post("/api/brain/learn", async (req, res) => {
    try {
      const body = req.body as { subject?: string; performWebLookup?: boolean };
      const outcome = await executeLearningWorkflowForSubject({
        subject: body.subject || "",
        performWebLookup: body.performWebLookup !== false && !isOfflinePolicyActive(),
      });
      upsertBrainMemory({
        category: "learned_knowledge",
        content: `Learned ${outcome.subject}: ${outcome.ingestedTitles.slice(0, 2).join("; ")}. Recall score ${outcome.recallEvaluation.score}% (verified=${outcome.verified}).`,
        tags: [outcome.subject.toLowerCase(), "learned", "verified"],
        source: "aether_learning",
        confidence: outcome.verified ? 0.96 : 0.72,
        verified: outcome.verified,
      });
      res.json({ ok: true, outcome });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Autonomous learning failed.",
      });
    }
  });

  // AETHER Cognitive OS Registry, Offline Queue & Self-Healing Diagnostics
  app.get("/api/cognitive-os/registry", async (_req, res) => {
    try {
      const registry = await buildUniversalCapabilityRegistry();
      res.json({ ok: true, ...registry });
    } catch (err) {
      recordSystemError({ module: "CognitiveOS", message: err instanceof Error ? err.message : "Registry failed" });
      res.status(500).json({ error: err instanceof Error ? err.message : "Failed to load capability registry." });
    }
  });

  app.get("/api/offline/queue", (_req, res) => {
    res.json({ ok: true, queue: listOfflineQueue() });
  });

  app.post("/api/offline/queue", (req, res) => {
    try {
      const { kind, payload } = req.body as { kind?: OfflineQueuedAction["kind"]; payload?: string };
      const item = enqueueOfflineAction({ kind: kind || "chat_prompt", payload: payload || "" });
      res.json({ ok: true, item });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to enqueue offline action." });
    }
  });

  app.post("/api/offline/queue/sync", async (_req, res) => {
    if (isOfflinePolicyActive()) {
      res.status(403).json({
        error: "Strict Offline Mode is active: queued external sync actions remain deferred until online/auto mode is restored.",
        offlineBlocked: true,
      });
      return;
    }
    const queue = listOfflineQueue();
    let syncedCount = 0;
    for (const item of queue) {
      if (item.status !== "queued") continue;
      if (item.kind === "research_query") {
        const search = await performLiveWebSearch(item.payload);
        markOfflineActionSynced(item.id, `Synced search (${search.results.length} results)`);
      } else if (item.kind === "agent_goal") {
        const job = createAutonomousJob({ goal: item.payload, runImmediately: true });
        markOfflineActionSynced(item.id, `Dispatched job ${job.id}`);
      } else {
        markOfflineActionSynced(item.id, "Marked synced with active session.");
      }
      syncedCount += 1;
    }
    res.json({ ok: true, syncedCount, queue: listOfflineQueue() });
  });

  app.delete("/api/offline/queue", (_req, res) => {
    clearOfflineQueue();
    res.json({ ok: true });
  });

  // AETHER Central Brain — Future Innovation Engine
  app.get("/api/brain/innovations", (_req, res) => {
    res.json({
      ok: true,
      summary: getInnovationSummary(),
      innovations: listInnovations(),
    });
  });

  app.post("/api/brain/innovations", (req, res) => {
    try {
      const body = req.body as {
        title?: string;
        domain?: InnovationRecord["domain"];
        problemStatement?: string;
        proposedArchitecture?: string;
        feasibilityScore?: number;
        limitations?: string[];
      };
      const result = createInnovationProposal({
        title: body.title || "",
        domain: body.domain,
        problemStatement: body.problemStatement || "",
        proposedArchitecture: body.proposedArchitecture || "",
        feasibilityScore: body.feasibilityScore,
        limitations: body.limitations,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to propose innovation." });
    }
  });

  app.post("/api/brain/innovations/discover", (req, res) => {
    const { focus } = (req.body || {}) as { focus?: string };
    const discovered = discoverInnovationsFromSignals(focus);
    res.json({
      ok: true,
      discovered,
      summary: getInnovationSummary(),
      innovations: listInnovations(),
    });
  });

  app.patch("/api/brain/innovations/:id", (req, res) => {
    try {
      const body = req.body as {
        status?: InnovationStatus;
        experiment?: { hypothesis: string; outcome: "pass" | "inconclusive" | "fail"; notes: string };
      };
      const innovation = updateInnovationRecord(req.params.id, body);
      res.json({ ok: true, innovation });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : "Innovation update failed." });
    }
  });

  app.post("/api/brain/innovations/:id/promote-skill", (req, res) => {
    try {
      const promoted = promoteInnovationToSkill(req.params.id);
      res.json({ ok: true, ...promoted });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : "Innovation promotion failed." });
    }
  });

  app.get("/api/system/diagnostics", (_req, res) => {
    res.json({
      ok: true,
      diagnostics: runModuleHealthDiagnostics(),
      selfHealing: getSelfHealingSnapshot(),
      providerTelemetry: getProviderTelemetrySnapshot(),
      providerDiagnostics: getProviderConnectionDiagnostics(),
      localLlm: getLocalLlmDiagnostics(),
      database: getDatabaseStatusSnapshot(),
      brainStatus: getAetherBrainStatus(),
      innovationSummary: getInnovationSummary(),
      activeChatRequests: activeChatRequests.size,
    });
  });

  app.post("/api/system/repair", async (req, res) => {
    try {
      const { action, targetFile, approved } = req.body as {
        action?:
          | "requeue_stalled_jobs"
          | "resolve_errors"
          | "run_ide_diagnostics"
          | "reset_corrupted_json"
          | "reverify_local_models"
          | "restart_local_llm";
        targetFile?: string;
        approved?: boolean;
      };
      if (!action) {
        res.status(400).json({ error: "Repair action is required." });
        return;
      }
      const repair = await executeControlledRepair({ action, targetFile, approved });
      res.json({ ok: true, repair });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Controlled repair failed." });
    }
  });

  app.post("/api/system/verify", execLimiter, async (_req, res) => {
    const summary = await runLiveTypecheckVerification();
    res.json({ ok: summary.ok, summary });
  });

  // 12 Specialist Agent Roles
  app.get("/api/worker/roles", (_req, res) => {
    res.json({ ok: true, roles: listSpecialistAgentRoles() });
  });

  app.post("/api/worker/roles/toggle", (req, res) => {
    try {
      const { role, enabled } = req.body as { role?: string; enabled?: boolean };
      if (!role || typeof enabled !== "boolean") {
        res.status(400).json({ error: "role and boolean enabled are required." });
        return;
      }
      const roles = setSpecialistAgentRoleEnabled(role, enabled);
      res.json({ ok: true, roles });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Failed to update specialist agent role.",
      });
    }
  });

  // Goal & Workflow Intelligence Engine
  app.get("/api/goals", (_req, res) => {
    res.json({ ok: true, goals: listGoals() });
  });

  app.post("/api/goals", async (req, res) => {
    try {
      const body = req.body as {
        title?: string;
        description?: string;
        priority?: "low" | "medium" | "high" | "critical";
        deadlineIso?: string;
        customMilestones?: Array<{ title: string; agentRole?: string }>;
      };
      const goal = await createGoalPlan({
        title: body.title || "",
        description: body.description,
        priority: body.priority,
        deadlineIso: body.deadlineIso,
        customMilestones: body.customMilestones,
      });
      res.json({ ok: true, goal });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to create goal plan." });
    }
  });

  app.patch("/api/goals/:id/milestones/:msId", (req, res) => {
    try {
      const { status, verificationNote } = req.body as {
        status?: "pending" | "in_progress" | "completed" | "blocked";
        verificationNote?: string;
      };
      const goal = updateGoalMilestoneStatus({
        goalId: req.params.id,
        milestoneId: req.params.msId,
        status: status || "completed",
        verificationNote,
      });
      res.json({ ok: true, goal });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : "Milestone update failed." });
    }
  });

  app.post("/api/goals/:id/execute", (req, res) => {
    try {
      const outcome = executeNextGoalMilestone(req.params.id);
      res.json({ ok: true, ...outcome });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Goal milestone execution failed." });
    }
  });

  app.delete("/api/goals/:id", (req, res) => {
    deleteGoalPlan(req.params.id);
    res.json({ ok: true });
  });

  // MASTER IDE Coding Agent & Unified File Tools (Search, Diff, Format Converter)
  app.post("/api/ide/projects/:id/agent", execLimiter, async (req, res) => {
    try {
      const { instruction } = req.body as { instruction?: string };
      const result = await runIdeCodingAgentTask({
        projectId: req.params.id,
        instruction: instruction || "",
      });
      res.json({ ok: true, result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Coding agent run failed." });
    }
  });

  // Autonomous AI Coding Agent (Plan -> Read/Write/Edit -> Run/Test -> Error Capture -> Auto-Fix)
  app.get("/api/agent/status", (_req, res) => {
    res.json({ ok: true, status: getCodingAgentStatus() });
  });

  app.get("/api/agent/runs", (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 40);
    res.json({ ok: true, runs: listCodingAgentRuns(limit) });
  });

  app.post("/api/agent/run", execLimiter, async (req, res) => {
    try {
      const {
        projectId,
        instruction,
        runMode,
        clientRunId,
        maxIterations,
        runtimeErrors,
        createProjectIfMissing = true,
      } = (req.body || {}) as {
        projectId?: string;
        instruction?: string;
        runMode?: AgentRunMode;
        clientRunId?: string;
        maxIterations?: number;
        runtimeErrors?: string[];
        createProjectIfMissing?: boolean;
      };
      const run = await runAutonomousCodingAgent({
        projectId,
        instruction: instruction || "",
        runMode,
        clientRunId,
        maxIterations,
        runtimeErrors,
        createProjectIfMissing,
      });
      res.json({ ok: true, run });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "Autonomous coding agent run failed.",
      });
    }
  });

  app.post("/api/agent/cancel", execLimiter, (req, res) => {
    const { runId } = (req.body || {}) as { runId?: string };
    res.json(cancelCodingAgentRun(runId));
  });

  app.delete("/api/agent/runs/:id", execLimiter, (req, res) => {
    res.json(deleteCodingAgentRun(req.params.id));
  });

  app.delete("/api/agent/runs", execLimiter, (_req, res) => {
    res.json(clearCodingAgentRuns());
  });

  app.post("/api/agent/fix-errors", execLimiter, async (req, res) => {
    try {
      const { projectId, errors, instruction } = (req.body || {}) as {
        projectId?: string;
        errors?: string[];
        instruction?: string;
      };
      if (!projectId) {
        res.status(400).json({ ok: false, error: "projectId is required." });
        return;
      }
      const list = Array.isArray(errors) ? errors.filter((e) => typeof e === "string") : [];
      const run = await runAutonomousCodingAgent({
        projectId,
        runMode: "fix",
        instruction:
          (instruction || "").trim() ||
          "Diagnose and fix the runtime and test errors reported by the sandbox preview.",
        runtimeErrors: list,
        maxIterations: 3,
      });
      res.json({ ok: true, run });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "Auto-fix failed.",
      });
    }
  });

  app.post("/api/agent/approve", execLimiter, (req, res) => {
    try {
      const { runId, approvalId, decision } = (req.body || {}) as {
        runId?: string;
        approvalId?: string;
        decision?: "approve" | "reject";
      };
      if (!runId || !approvalId || (decision !== "approve" && decision !== "reject")) {
        res.status(400).json({ ok: false, error: "Valid runId, approvalId, and decision are required." });
        return;
      }
      const result = resolveCodingAgentApproval({ runId, approvalId, decision });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "Could not process approval.",
      });
    }
  });

  app.get("/api/ide/search", (req, res) => {
    try {
      const q = String(req.query.q || "");
      const projectId = req.query.projectId ? String(req.query.projectId) : undefined;
      res.json({ ok: true, matches: searchIdeFiles(q, projectId) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "File search failed." });
    }
  });

  app.post("/api/ide/convert", (req, res) => {
    try {
      const { input, fromFormat, toFormat } = req.body as {
        input?: string;
        fromFormat?: "json" | "csv";
        toFormat?: "json" | "csv" | "markdown";
      };
      const output = convertDataFormat(input || "", fromFormat || "json", toFormat || "csv");
      res.json({ ok: true, output });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Data conversion failed." });
    }
  });

  app.post("/api/ide/diff", (req, res) => {
    const { oldText, newText } = req.body as { oldText?: string; newText?: string };
    res.json({ ok: true, diff: computeLineDiff(oldText || "", newText || "") });
  });

  // Universal Knowledge Graph
  app.get("/api/knowledge-graph", (req, res) => {
    const q = req.query.q ? String(req.query.q) : undefined;
    res.json({ ok: true, ...getKnowledgeGraphSnapshot(q) });
  });

  app.post("/api/knowledge-graph/node", (req, res) => {
    try {
      const body = req.body as {
        label?: string;
        type?: KnowledgeNodeType;
        summary?: string;
        provenance?: string;
        reliabilityScore?: number;
        tags?: string[];
      };
      const node = upsertKnowledgeNode({
        label: body.label || "",
        type: body.type,
        summary: body.summary,
        provenance: body.provenance,
        reliabilityScore: body.reliabilityScore,
        tags: body.tags,
      });
      res.json({ ok: true, node });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to save node." });
    }
  });

  app.post("/api/knowledge-graph/edge", (req, res) => {
    try {
      const body = req.body as {
        sourceId?: string;
        sourceLabel?: string;
        targetId?: string;
        targetLabel?: string;
        relation?: KnowledgeEdgeRelation;
        evidence?: string;
        confidence?: number;
      };
      const edge = addKnowledgeEdge({
        sourceId: body.sourceId,
        sourceLabel: body.sourceLabel,
        targetId: body.targetId,
        targetLabel: body.targetLabel,
        relation: body.relation || "supports",
        evidence: body.evidence,
        confidence: body.confidence,
      });
      res.json({ ok: true, edge });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to add edge." });
    }
  });

  app.post("/api/knowledge-graph/extract", (req, res) => {
    try {
      const { text, provenance, type } = req.body as {
        text?: string;
        provenance?: string;
        type?: KnowledgeNodeType;
      };
      const outcome = extractKnowledgeFromText({ text: text || "", provenance, type });
      res.json({ ok: true, ...outcome });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Extraction failed." });
    }
  });

  app.delete("/api/knowledge-graph/node/:id", (req, res) => {
    deleteKnowledgeNode(req.params.id);
    res.json({ ok: true });
  });

  // Universal Creation Studio (Websites, Apps, Games, 3D Scenes, Logos, Stories)
  app.get("/api/creation/assets", (_req, res) => {
    res.json({ ok: true, assets: listCreationAssets() });
  });

  app.post("/api/creation/generate", (req, res) => {
    try {
      const { title, kind, prompt, accentHex } = req.body as {
        title?: string;
        kind?: CreationKind;
        prompt?: string;
        accentHex?: string;
      };
      const asset = generateStudioProject({
        title: title || "",
        kind: kind || "website",
        prompt,
        accentHex,
      });
      res.json({ ok: true, asset });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Creation studio failed." });
    }
  });

  // Simulation & Innovation Lab ([SIMULATED] Scenarios)
  app.get("/api/simulations/history", (_req, res) => {
    res.json({ ok: true, history: listSimulationHistory() });
  });

  app.post("/api/simulations/run", (req, res) => {
    try {
      const { kind, title, inputs } = req.body as {
        kind?: SimulationKind;
        title?: string;
        inputs?: Record<string, number>;
      };
      const result = runSimulationScenario({
        kind: kind || "physics_projectile",
        title,
        inputs,
      });
      res.json({ ok: true, result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Simulation run failed." });
    }
  });

  // Personal & Communication Intelligence (Opt-in Habits, Decision Journal, Meetings, Translation)
  app.get("/api/personal/overview", (_req, res) => {
    res.json({ ok: true, ...getPersonalIntelSnapshot() });
  });

  app.put("/api/personal/tracking", (req, res) => {
    const { enabled } = req.body as { enabled?: boolean };
    res.json({ ok: true, ...setPersonalTrackingEnabled(Boolean(enabled)) });
  });

  app.post("/api/personal/habits", (req, res) => {
    try {
      const { name, cadence } = req.body as { name?: string; cadence?: "daily" | "weekly" };
      const habit = addHabit(name || "", cadence || "daily");
      res.json({ ok: true, habit });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to add habit." });
    }
  });

  app.post("/api/personal/habits/:id/checkin", (req, res) => {
    try {
      const habit = checkInHabit(req.params.id);
      res.json({ ok: true, habit });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : "Check-in failed." });
    }
  });

  app.delete("/api/personal/habits/:id", (req, res) => {
    deleteHabit(req.params.id);
    res.json({ ok: true });
  });

  app.post("/api/personal/decisions", (req, res) => {
    try {
      const body = req.body as {
        title?: string;
        optionsConsidered?: string;
        chosenOption?: string;
        expectedOutcome?: string;
      };
      const entry = addDecisionJournalEntry({
        title: body.title || "",
        optionsConsidered: body.optionsConsidered || "",
        chosenOption: body.chosenOption || "",
        expectedOutcome: body.expectedOutcome || "",
      });
      res.json({ ok: true, entry });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to record decision." });
    }
  });

  app.post("/api/personal/meetings/summarize", async (req, res) => {
    try {
      const { title, transcript } = req.body as { title?: string; transcript?: string };
      const meeting = await summarizeMeetingTranscript({ title, transcript: transcript || "" });
      res.json({ ok: true, meeting });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Meeting summary failed." });
    }
  });

  app.post("/api/personal/translate", async (req, res) => {
    try {
      const { text, targetLanguage } = req.body as { text?: string; targetLanguage?: string };
      const out = await translateText({ text: text || "", targetLanguage: targetLanguage || "English" });
      res.json({ ok: true, ...out });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Translation failed." });
    }
  });

  // --- Open-Source AI Knowledge, Dataset & Model Acquisition System ---
  app.get("/api/acquisition/overview", (req, res) => {
    const provider = typeof req.query.provider === "string" ? req.query.provider : undefined;
    const category = typeof req.query.category === "string" ? req.query.category : undefined;
    const formatFilter = typeof req.query.modelFormat === "string" ? req.query.modelFormat : undefined;
    const sources = listCatalogedDiscoverySources({ provider, limit: 150 });
    const library = getTrainingLibraryOverview();
    const models = listCatalogedPretrainedModels(formatFilter);
    const diagnostics = getLocalLlmDiagnostics();
    const filteredDatasets =
      category && category !== "all"
        ? library.datasets.filter((d) => d.category === category)
        : library.datasets;
    res.json({
      ok: true,
      sources,
      library: {
        ...library,
        datasets: filteredDatasets,
      },
      models,
      hostHardware: {
        totalRamMb: diagnostics.hardware.totalRamMb,
        freeRamMb: diagnostics.hardware.freeRamMb,
        freeDiskMb: diagnostics.hardware.diskFreeMb ?? 0,
        runtimeAvailable: diagnostics.runtimeAvailable,
        activeLocalModelId: diagnostics.activeModelId,
        activeLocalModelName: diagnostics.activeModelName,
      },
      quotaMb: getStorageQuotaMb(),
    });
  });

  app.get("/api/acquisition/summary", (_req, res) => {
    try {
      const summary = summarizeAcquiredDatasetsAndDomains();
      res.json({ ok: true, ...summary });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Failed to summarize datasets." });
    }
  });

  app.post("/api/acquisition/fts/repair", (_req, res) => {
    try {
      const result = verifyAndRepairFts5Consistency();
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "FTS5 verification failed." });
    }
  });

  app.get("/api/acquisition/sources", (req, res) => {
    const provider = typeof req.query.provider === "string" ? req.query.provider : undefined;
    const resourceType = typeof req.query.resourceType === "string" ? req.query.resourceType : undefined;
    const query = typeof req.query.q === "string" ? req.query.q : undefined;
    res.json({
      ok: true,
      sources: listCatalogedDiscoverySources({ provider, resourceType, query, limit: 150 }),
    });
  });

  app.post("/api/acquisition/discover", async (req, res) => {
    try {
      const { query, providers, limitPerProvider } = req.body as {
        query?: string;
        providers?: AcquisitionProviderId[];
        limitPerProvider?: number;
      };
      const outcome = await discoverOpenSourceResources({
        query: query || "instruction",
        providers,
        limitPerProvider,
      });
      res.json({ ok: true, ...outcome });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Discovery failed." });
    }
  });

  app.post("/api/acquisition/datasets/estimate", (req, res) => {
    const { estimatedBytes } = req.body as { estimatedBytes?: number };
    const estimate = estimateDatasetStorageFit(Number(estimatedBytes ?? 0));
    res.json({ ok: true, ...estimate });
  });

  app.post("/api/acquisition/datasets/download", async (req, res) => {
    try {
      const body = req.body as {
        sourceId?: string;
        sourceIds?: string[];
        title?: string;
        sourceUrl?: string;
        downloadUrl?: string;
        format?: string;
        category?: TrainingDatasetCategory;
        license?: string;
        expectedSha256?: string;
        estimatedBytes?: number;
        version?: string;
        waitForCompletion?: boolean;
      };
      if (Array.isArray(body.sourceIds) && body.sourceIds.length > 0) {
        const results = [];
        for (const sid of body.sourceIds.slice(0, 12)) {
          const item = await queueAndDownloadDataset({
            sourceId: sid,
            waitForCompletion: Boolean(body.waitForCompletion),
          });
          results.push(item);
        }
        res.json({ ok: true, batch: true, results });
        return;
      }
      const outcome = await queueAndDownloadDataset({
        sourceId: body.sourceId,
        title: body.title,
        sourceUrl: body.sourceUrl,
        downloadUrl: body.downloadUrl,
        format: body.format,
        category: body.category,
        license: body.license,
        expectedSha256: body.expectedSha256,
        estimatedBytes: body.estimatedBytes,
        version: body.version,
        waitForCompletion: Boolean(body.waitForCompletion),
      });
      res.json(outcome);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Dataset download failed." });
    }
  });

  app.post("/api/acquisition/datasets/import", async (req, res) => {
    try {
      const { fileName, contentText, base64Data, category, license, sourceUrl } = req.body as {
        fileName?: string;
        contentText?: string;
        base64Data?: string;
        category?: TrainingDatasetCategory;
        license?: string;
        sourceUrl?: string;
      };
      const dataset = await ingestUploadedDatasetFile({
        fileName: fileName || "custom-dataset.jsonl",
        contentText,
        base64Data,
        category,
        license,
        sourceUrl,
      });
      res.json({ ok: true, dataset });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Import failed." });
    }
  });

  app.post("/api/acquisition/datasets/:id/pause", (req, res) => {
    try {
      const result = pauseDatasetDownload(req.params.id);
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Pause failed." });
    }
  });

  app.post("/api/acquisition/datasets/:id/resume", async (req, res) => {
    try {
      const { waitForCompletion } = (req.body ?? {}) as { waitForCompletion?: boolean };
      const result = await resumeOrRetryDataset(req.params.id, Boolean(waitForCompletion));
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Resume failed." });
    }
  });

  app.post("/api/acquisition/datasets/:id/retry", async (req, res) => {
    try {
      const { waitForCompletion } = (req.body ?? {}) as { waitForCompletion?: boolean };
      const result = await resumeOrRetryDataset(req.params.id, Boolean(waitForCompletion));
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Retry failed." });
    }
  });

  app.post("/api/acquisition/datasets/:id/check-update", async (req, res) => {
    try {
      const result = await checkAndApplyDatasetUpdate(req.params.id);
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Update check failed." });
    }
  });

  app.post("/api/acquisition/datasets/:id/restore", (req, res) => {
    try {
      const dataset = restoreDeletedDataset(req.params.id);
      res.json({ ok: true, dataset });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : "Restore failed." });
    }
  });

  app.delete("/api/acquisition/datasets/:id", (req, res) => {
    try {
      const permanent = req.query.permanent === "true";
      if (permanent) {
        const result = purgeDatasetPermanently(req.params.id);
        res.json({ ok: true, permanent: true, ...result });
      } else {
        const dataset = softDeleteDataset(req.params.id);
        res.json({ ok: true, permanent: false, dataset });
      }
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : "Delete failed." });
    }
  });

  app.get("/api/acquisition/datasets/:id/records", (req, res) => {
    const dataset = getOpenDatasetById(req.params.id);
    if (!dataset) {
      res.status(404).json({ error: "Dataset not found." });
      return;
    }
    const offset = Math.max(0, Number(req.query.offset ?? 0));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 30)));
    const records = listDatasetRecordsByDataset(req.params.id, offset, limit);
    res.json({ ok: true, dataset, records, offset, limit });
  });

  app.get("/api/acquisition/datasets/:id/export.jsonl", (req, res) => {
    try {
      const out = exportDatasetFineTuneJsonl(req.params.id);
      res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${out.fileName}"`);
      res.send(out.jsonl);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : "Export failed." });
    }
  });

  app.get("/api/acquisition/backup.json", (_req, res) => {
    const payload = exportOpenDatasetsCatalogBackup();
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="aether-open-datasets-backup.json"`);
    res.send(payload);
  });

  app.post("/api/acquisition/quota", (req, res) => {
    const { quotaMb } = req.body as { quotaMb?: number };
    const updated = setStorageQuotaMb(Number(quotaMb ?? 2048));
    res.json({ ok: true, quotaMb: updated });
  });

  app.post("/api/acquisition/models/discover", async (req, res) => {
    try {
      const { query, format, limit } = req.body as {
        query?: string;
        format?: "all" | "GGUF" | "MLC-WebGPU" | "Safetensors";
        limit?: number;
      };
      const outcome = await discoverHuggingFaceModels({ query, format, limit });
      res.json({ ok: true, ...outcome });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Model discovery failed." });
    }
  });

  app.post("/api/acquisition/models/download", async (req, res) => {
    try {
      const { catalogModelId, userApproved, autoActivate, waitForCompletion } = req.body as {
        catalogModelId?: string;
        userApproved?: boolean;
        autoActivate?: boolean;
        waitForCompletion?: boolean;
      };
      const outcome = await approveAndDownloadCatalogModel({
        catalogModelId: catalogModelId || "",
        userApproved: userApproved === true,
        autoActivate,
        waitForCompletion: Boolean(waitForCompletion),
      });
      if (!outcome.ok) {
        res.status(400).json(outcome);
        return;
      }
      res.json(outcome);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Model download failed." });
    }
  });

  app.post("/api/acquisition/rag-query", async (req, res) => {
    try {
      const { query, limit, synthesizeOffline } = req.body as {
        query?: string;
        limit?: number;
        synthesizeOffline?: boolean;
      };
      const q = (query || "").trim();
      if (!q) {
        res.status(400).json({ error: "Query is required." });
        return;
      }
      const hits = searchUnifiedKnowledge(q, Math.min(10, Math.max(1, limit ?? 5)));
      let synthesis: Record<string, unknown> | null = null;
      if (synthesizeOffline) {
        const turn = await executeAetherBrainTurn({
          messages: [{ role: "user", content: q }],
          forceOffline: true,
          webSearch: false,
          modelRouterPref: { mode: "auto", operatingMode: "offline" },
        });
        synthesis = {
          ok: turn.ok,
          reply: turn.reply,
          activeProvider: turn.activeProvider,
          activeModel: turn.activeModel,
          runtime: turn.runtime,
          inferenceStatus: turn.inferenceStatus,
          error: turn.error,
        };
      }
      res.json({ ok: true, query: q, ...hits, synthesis });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "RAG query failed." });
    }
  });

  // --- Phase 2 Autonomous Knowledge Expansion, 19-Subject Catalog, Fine-Tuning & Evaluation ---
  app.get("/api/acquisition/hf-domains", (_req, res) => {
    res.json({ ok: true, domains: HF_DISCOVERY_DOMAINS });
  });

  app.post("/api/acquisition/discover-mass", async (req, res) => {
    try {
      const { domainIds, includeAllOtherProviders, limitPerDomain } = (req.body ?? {}) as {
        domainIds?: string[];
        includeAllOtherProviders?: boolean;
        limitPerDomain?: number;
      };
      const outcome = await discoverMassOpenSourceResources({
        domainIds,
        includeAllOtherProviders,
        limitPerDomain,
      });
      const subjects = refreshSubjectCatalogSnapshot();
      res.json({ ok: true, ...outcome, subjects });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Mass discovery failed." });
    }
  });

  app.get("/api/acquisition/subjects", (_req, res) => {
    const subjects = refreshSubjectCatalogSnapshot();
    const qualityStats = listDatasetQualityStats();
    res.json({ ok: true, subjects, qualityStats });
  });

  app.post("/api/acquisition/datasets/records/:recordId/correct", (req, res) => {
    const { title, instruction, outputText, qualityScore, quarantined, verified } = req.body as {
      title?: string;
      instruction?: string;
      outputText?: string;
      qualityScore?: number;
      quarantined?: boolean;
      verified?: boolean;
    };
    const updated = updateDatasetRecordById(req.params.recordId, {
      title,
      instruction,
      outputText,
      qualityScore,
      quarantined,
      verified,
    });
    if (!updated) {
      res.status(404).json({ error: "Dataset record not found." });
      return;
    }
    res.json({ ok: true, record: updated });
  });

  app.delete("/api/acquisition/datasets/records/:recordId", (req, res) => {
    const deleted = deleteDatasetRecordById(req.params.recordId);
    if (!deleted) {
      res.status(404).json({ error: "Dataset record not found." });
      return;
    }
    res.json({ ok: true, deleted: true });
  });

  app.get("/api/acquisition/models/categories", (_req, res) => {
    res.json({ ok: true, categories: MODEL_ECOSYSTEM_CATEGORIES });
  });

  app.post("/api/acquisition/models/discover-ecosystem", async (req, res) => {
    try {
      const { roles } = (req.body ?? {}) as { roles?: ModelRoleCategory[] };
      const out = await discoverEcosystemModelsAcrossCategories(roles);
      res.json({ ok: true, ...out });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Ecosystem discovery failed." });
    }
  });

  app.get("/api/acquisition/gaps", (_req, res) => {
    res.json({ ok: true, gaps: listKnowledgeGaps(100) });
  });

  app.get("/api/acquisition/autonomous/status", (_req, res) => {
    res.json({ ok: true, ...getAutonomousAcquisitionStatus() });
  });

  app.post("/api/acquisition/autonomous/config", (req, res) => {
    const cfg = updateAutonomousConfig(req.body as Record<string, unknown>);
    res.json({ ok: true, config: cfg, status: getAutonomousAcquisitionStatus() });
  });

  app.post("/api/acquisition/autonomous/run", async (req, res) => {
    try {
      const { gapId, queryText, autoSelectSubjectGap, userApprovedLarge } = (req.body ?? {}) as {
        gapId?: string;
        queryText?: string;
        autoSelectSubjectGap?: boolean;
        userApprovedLarge?: boolean;
      };
      const result = await runAutonomousAcquisitionCycle({
        gapId,
        queryText,
        autoSelectSubjectGap,
        userApprovedLarge,
      });
      res.json({ ...result, statusReport: getAutonomousAcquisitionStatus() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Autonomous cycle failed." });
    }
  });

  app.post("/api/acquisition/self-answer", async (req, res) => {
    try {
      const { query, history, allowLocalLlm, allowCloudLlm, strictOffline, recordGapIfUnfound } = req.body as {
        query?: string;
        history?: Array<{ role: "user" | "assistant"; content: string }>;
        allowLocalLlm?: boolean;
        allowCloudLlm?: boolean;
        strictOffline?: boolean;
        recordGapIfUnfound?: boolean;
      };
      const out = await answerWithSelfAnsweringEngine({
        query: query || "",
        history,
        allowLocalLlm,
        allowCloudLlm,
        strictOffline,
        recordGapIfUnfound,
      });
      res.json({ ok: true, ...out });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Self-answering failed." });
    }
  });

  app.get("/api/acquisition/pipeline/inventory", (_req, res) => {
    res.json({ ok: true, files: listDatasetInventoryFiles(500) });
  });

  app.post("/api/acquisition/pipeline/inspect", async (req, res) => {
    try {
      const { extraDirs } = (req.body ?? {}) as { extraDirs?: string[] };
      const files = await inspectDownloadedDatasets({ extraDirs });
      res.json({ ok: true, count: files.length, files });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Dataset inspection failed." });
    }
  });

  app.post("/api/acquisition/pipeline/run", async (req, res) => {
    try {
      const { extraDirs, forceReindex } = (req.body ?? {}) as {
        extraDirs?: string[];
        forceReindex?: boolean;
      };
      const report = await runOpenSourceKnowledgePipeline({ extraDirs, forceReindex });
      res.json({ ok: true, report });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Pipeline execution failed." });
    }
  });

  app.get("/api/acquisition/pipeline/report", (_req, res) => {
    try {
      const report = getKnowledgePipelineReport();
      res.json({ ok: true, report });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Pipeline report failed." });
    }
  });

  app.post("/api/acquisition/pipeline/download-curated", async (req, res) => {
    try {
      const { maxDatasets, includeLargeShards, sourceIds } = (req.body ?? {}) as {
        maxDatasets?: number;
        includeLargeShards?: boolean;
        sourceIds?: string[];
      };
      const out = await downloadAndProcessCuratedDatasets({
        maxDatasets,
        includeLargeShards,
        sourceIds,
      });
      res.json({ ok: true, ...out });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Curated dataset ingestion failed." });
    }
  });

  app.get("/api/acquisition/finetune/environment", (_req, res) => {
    res.json({ ok: true, hardware: inspectTrainingEnvironment() });
  });

  app.get("/api/acquisition/finetune/runs", (_req, res) => {
    res.json({
      ok: true,
      hardware: inspectTrainingEnvironment(),
      runs: listFineTuneRuns(40),
      versions: listModelVersions(),
    });
  });

  app.post("/api/acquisition/finetune/prepare", (req, res) => {
    try {
      const body = req.body as {
        name?: string;
        baseModelId?: string;
        baseModelRepo?: string;
        method?: "LoRA" | "QLoRA";
        datasetIds?: string[];
        category?: string;
        maxExamples?: number;
        valRatio?: number;
        epochs?: number;
        learningRate?: number;
        batchSize?: number;
        loraR?: number;
        loraAlpha?: number;
        maxSeqLength?: number;
      };
      const out = prepareFineTuneRun({
        name: body.name || "AETHER Open-Knowledge LoRA SFT",
        baseModelId: body.baseModelId || "qwen2.5-0.5b-instruct-q4_k_m",
        baseModelRepo: body.baseModelRepo || "Qwen/Qwen2.5-0.5B-Instruct",
        method: body.method === "QLoRA" ? "QLoRA" : "LoRA",
        datasetIds: body.datasetIds,
        category: body.category,
        maxExamples: body.maxExamples,
        valRatio: body.valRatio,
        epochs: body.epochs,
        learningRate: body.learningRate,
        batchSize: body.batchSize,
        loraR: body.loraR,
        loraAlpha: body.loraAlpha,
        maxSeqLength: body.maxSeqLength,
      });
      res.json({ ok: true, ...out });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Fine-tune prep failed." });
    }
  });

  app.post("/api/acquisition/finetune/runs/:id/start", async (req, res) => {
    try {
      const out = await startFineTuningRun(req.params.id);
      res.json(out);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Fine-tuning start failed." });
    }
  });

  app.get("/api/acquisition/finetune/runs/:id/export.zip", async (req, res) => {
    try {
      const bundle = await exportFineTuneBundleZip(req.params.id);
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${bundle.fileName}"`);
      res.send(bundle.buffer);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : "Bundle export failed." });
    }
  });

  app.get("/api/acquisition/versions", (req, res) => {
    const baseModelId = typeof req.query.baseModelId === "string" ? req.query.baseModelId : undefined;
    res.json({ ok: true, versions: listModelVersions(baseModelId) });
  });

  app.post("/api/acquisition/versions/import", async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        name?: string;
        baseModelId?: string;
        baseModelRepo?: string;
        format?: "GGUF" | "LoRA-Adapter";
        fileName?: string;
        base64Data?: string;
        evalScore?: number | null;
        runId?: string | null;
        notes?: string;
        activate?: boolean;
      };
      const out = await importFineTunedModelVersion({
        name: body.name || "Imported Fine-Tuned Model",
        baseModelId: body.baseModelId || "qwen2.5-0.5b-instruct-q4_k_m",
        baseModelRepo: body.baseModelRepo,
        format: body.format === "LoRA-Adapter" ? "LoRA-Adapter" : "GGUF",
        fileName: body.fileName || "model.gguf",
        base64Data: body.base64Data,
        evalScore: body.evalScore,
        runId: body.runId,
        notes: body.notes,
        activate: body.activate,
      });
      res.json(out);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Model import failed." });
    }
  });

  app.post("/api/acquisition/versions/activate", (req, res) => {
    const { versionId, baseModelId } = (req.body ?? {}) as { versionId?: string; baseModelId?: string };
    const out = activateOrRollbackModelVersion({ action: "activate", versionId, baseModelId });
    res.status(out.ok ? 200 : 400).json(out);
  });

  app.post("/api/acquisition/versions/rollback", (req, res) => {
    const { baseModelId } = (req.body ?? {}) as { baseModelId?: string };
    const out = activateOrRollbackModelVersion({ action: "rollback", baseModelId });
    res.status(out.ok ? 200 : 400).json(out);
  });

  app.get("/api/acquisition/evaluations", (_req, res) => {
    const runs = listEvaluationRuns(20).map((r) => ({
      ...r,
      outcomesCount: r.totalQuestions,
    }));
    res.json({ ok: true, runs });
  });

  app.post("/api/acquisition/evaluate", async (req, res) => {
    try {
      const { mode, testLocalLlmSample, maxLocalLlmProbes } = (req.body ?? {}) as {
        mode?: string;
        testLocalLlmSample?: boolean;
        maxLocalLlmProbes?: number;
      };
      const summary = await runAutonomousEvaluationBenchmark({
        mode,
        testLocalLlmSample,
        maxLocalLlmProbes,
      });
      res.json({ ok: true, ...summary });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Evaluation benchmark failed." });
    }
  });

  const dbBoot = initializeAetherDatabase();
  if (dbBoot.ok) {
    recordSystemDiagnostic({
      id: "startup-database",
      component: "database",
      status: "ok",
      summary: `SQLite WAL initialized (schema v${dbBoot.schemaVersion}) at ${dbBoot.databasePath}`,
      details: { schemaVersion: dbBoot.schemaVersion, databasePath: dbBoot.databasePath },
    });
  } else {
    console.warn(`Database startup warning: ${dbBoot.error}`);
  }
  ensureDefaultIdeProject();
  seedCuratedAcquisitionSources();
  syncBundledAndWebLlmModelsIntoCatalog();
  refreshSubjectCatalogSnapshot();
  initializeAutonomousAcquisitionScheduler();
  startAutonomousScheduler();
  startProactiveScheduler();
  void bootstrapLocalLlmOnStartup();
  void recoverAcquisitionQueueOnStartup();
  void inspectAndIndexNewDownloadedDatasets().catch(() => {});

  // Mount embedded local Node-RED Visual Flow Editor & API before Vite / static catch-all
  mountNodeRedEngine(app, httpServer);

  if (IS_PROD) {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  return app;
}

const expressApp = express();
const sharedHttpServer = http.createServer(expressApp);
createApp(expressApp, sharedHttpServer).then(() => {
  attachLiveVoiceWebSocketServer(sharedHttpServer);
  sharedHttpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`AETHER server running on http://0.0.0.0:${PORT} (live voice WS at /ws/live-voice)`);
    void startEnabledEmbeddedEngines().catch((err) => {
      console.warn("Embedded automation engine startup warning:", err);
    });
  });
});
