import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookmarkPlus,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  Code2,
  Cpu,
  Database,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  FlaskConical,
  Gauge,
  Globe,
  GraduationCap,
  Layers,
  Link2,
  Loader2,
  Play,
  Plug,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import {
  AetherMemoryPreferences,
  AetherWorkflow,
  AgentPerspective,
  AgentRole,
  AssistantCompanionId,
  AutonomousJob,
  DataSummaryReport,
  FeatureCompletionStatus,
  PerformanceSnapshot,
  SecurityAuditLogEntry,
  SkillLibraryItem,
} from "../types/aether";
import {
  AETHER_5_PILLARS,
  AETHER_10_STEP_CYCLE,
  AETHER_DEVICE_NODES,
  AETHER_FUTURE_ARCHITECTURES,
  analyzeDatasetContent,
  buildHonestSubsystemTracker,
} from "../architecture/aetherCapabilities";
import { performanceManager, QualityPreset } from "../utils/performanceManager";
import { apiUrl, authFetch } from "../utils/apiClient";

interface DiscoveredToolItem {
  id: string;
  name: string;
  category: string;
  connected: boolean;
  enabled: boolean;
  permissions: {
    readData: boolean;
    generateContent: boolean;
    executeActions: boolean;
  };
  note: string;
}

interface TwinMetricsState {
  totalInteractions: number;
  preferredCompanion: "aether" | "aeris";
  companionTurns: { aether: number; aeris: number };
  topFocusDomains: Array<{ domain: string; count: number }>;
  depthDistribution: { minimal: number; balanced: number; deep: number };
  lastUpdatedAt: number;
}

interface WorkflowHistoryView {
  workflowId: string;
  name: string;
  currentVersion: number;
  versions: Array<{
    version: number;
    prompt: string;
    note: string;
    createdAt: number;
  }>;
}

interface CollectiveResponseView {
  prompt: string;
  companion: "aether" | "aeris";
  perspectives: AgentPerspective[];
  disagreements: string[];
  finalSynthesis: string;
  overallConfidence: number;
  usedOnlineModel: boolean;
  sources: Array<{
    title: string;
    url: string;
    snippet: string;
    source: string;
    reliabilityScore?: number;
    reliabilityTier?: string;
  }>;
  createdAt: number;
}

interface ResearchReportView {
  query: string;
  language?: string;
  subQueries?: string[];
  fetchedAt: number;
  totalSources: number;
  averageReliability: number;
  confidenceScore?: number;
  confidenceLabel?: string;
  freshnessSummary?: string;
  verifiedFindings: Array<{
    claim: string;
    sourceTitle: string;
    url: string;
    reliabilityScore: number;
    publishedAt?: string;
  }>;
  conflicts: string[];
  knowledgeGaps: string[];
  sources: Array<{
    title: string;
    url: string;
    snippet: string;
    source: string;
    publishedAt?: string;
    retrievedAt?: number;
    reliabilityScore?: number;
    reliabilityTier?: string;
  }>;
  errors: string[];
}

interface ExperimentResultItem {
  label: string;
  strategyPrompt: string;
  output: string;
  latencyMs: number;
  providerUsed: string;
  usedOnlineModel: boolean;
}

interface IntelligenceLabViewProps {
  activeCompanion: AssistantCompanionId;
  workflows: AetherWorkflow[];
  memoryPrefs: AetherMemoryPreferences;
  onSendPromptToChat: (prompt: string) => void;
  onOpenIntegrations: () => void;
}

type LabSubTab = "worker" | "universal" | "research" | "experiments" | "performance";

interface UniversalKnowledgeEntryView {
  id: string;
  title: string;
  domain: string;
  sourceKind: string;
  level: string;
  content: string;
  citation: string;
  sourceUrl?: string;
  sourceFileName?: string;
  language?: string;
  contentType?: string;
  chunkCount?: number;
  embeddingModel?: string;
  tags?: string[];
  version: number;
  verified: boolean;
}

interface LearningJobView {
  id: string;
  sourceType: string;
  sourceLabel: string;
  status: string;
  progressPercent: number;
  chunksCreated: number;
  entryId?: string;
  errorMessage?: string;
  createdAt: number;
}

interface UniversalDomainView {
  id: string;
  category: string;
  name: string;
  skills: string[];
  proficiency: string;
  practiceCount: number;
  lastScore: number | null;
  status: string;
  disclaimer?: string;
  knowledgeGaps: string[];
  addedDynamically: boolean;
}

interface TrainingStageView {
  stage: number;
  name: string;
  status: string;
  detail: string;
  distinction: string;
}

interface PracticeEvalView {
  id: string;
  domain: string;
  exerciseTitle: string;
  passed: boolean;
  score: number;
  expectedSummary: string;
  actualSummary: string;
  latencyMs: number;
}

interface TokenizerReportView {
  totalDocuments: number;
  totalCharacters: number;
  totalTokens: number;
  uniqueVocabularySize: number;
  compressionRatio: number;
  sampleTokens: Array<{ token: string; id: number; freq: number }>;
  cleanedDatasetRecords: number;
  deduplicatedSkipped: number;
  jsonlPreview: string;
}

interface SandboxResultView {
  allowed: boolean;
  ok: boolean;
  stdout: string;
  result: string;
  error?: string;
  durationMs: number;
}

interface UniversalOverviewView {
  knowledgeCount: number;
  verifiedKnowledgeCount: number;
  totalChunks?: number;
  contradictions: Array<{
    entryATitle: string;
    entryBTitle: string;
    reason: string;
  }>;
  domains: UniversalDomainView[];
  knowledgeEntries: UniversalKnowledgeEntryView[];
  learningJobs?: LearningJobView[];
  knowledgeGraph?: {
    nodeCount: number;
    edgeCount: number;
    domainsCount: number;
    topEdges: Array<{
      sourceId: string;
      targetId: string;
      sharedConcepts: string[];
      weight: number;
    }>;
  };
  multimodalRegistry?: Array<{
    modality: string;
    formats: string[];
    indexedEntries: number;
    pipelineStatus: string;
    notes: string;
  }>;
  trainingStages: TrainingStageView[];
  evaluations: PracticeEvalView[];
}

interface IndependentModelOverviewView {
  activeVersion: number;
  activeMetrics: {
    version: number;
    epochs: number;
    trainSamples: number;
    validationSamples: number;
    finalTrainLoss: number;
    trainAccuracy: number;
    validationAccuracy: number;
    note: string;
  };
  checkpoints: Array<{
    version: number;
    createdAt: number;
    note: string;
    parameterCount: number;
    metrics: {
      validationAccuracy: number;
      finalTrainLoss: number;
    };
  }>;
  tokenizer: {
    vocabSize: number;
    mergeRules: number;
    sampleVocab: string[];
  };
  dataset: {
    totalEntries: number;
    deduplicatedCount: number;
    languages: { en: number; hi: number; hinglish: number };
  };
  honestHardwareBoundary: {
    runningLocallyOnCpu: string[];
    requiresDedicatedGpuCluster: string[];
  };
}

interface CommunicationEvalReportView {
  ranAt: number;
  modelVersion: number;
  totalScenarios: number;
  passedScenarios: number;
  overallScore: number;
  averages: {
    understandingAccuracy: number;
    contextRetention: number;
    naturalness: number;
    explanationQuality: number;
  };
  scenarios: Array<{
    id: number;
    scenario: string;
    prompt: string;
    passed: boolean;
    detectedIntent: string;
    detectedLanguage: string;
    resolvedTopic: string;
    responsePreview: string;
  }>;
}

interface OptionComparisonItemView {
  title: string;
  url: string;
  source: string;
  summary: string;
  pricingCue: string;
  freeVsPaidLimits?: string;
  licenseOrOpenSource: string;
  performanceCue?: string;
  securityPrivacyCue?: string;
  maintenanceCue?: string;
  reliabilityScore: number;
  publishedAt?: string;
  pros: string[];
  caveats: string[];
}

interface OptionComparisonReportView {
  query: string;
  intent: string;
  isRecommendationRelevant?: boolean;
  subQueries?: string[];
  fetchedAt: number;
  options: OptionComparisonItemView[];
  recommendations: {
    bestOverall: OptionComparisonItemView | null;
    bestFree: OptionComparisonItemView | null;
    bestPerformance: OptionComparisonItemView | null;
    bestValue: OptionComparisonItemView | null;
    bestAlternative: OptionComparisonItemView | null;
  };
  conflictNotes: string[];
  errors: string[];
  disclaimer: string;
}

interface SearchHistoryStateView {
  enabled: boolean;
  items: Array<{
    id: string;
    query: string;
    intent: string;
    resultCount: number;
    searchedAt: number;
  }>;
}

interface SystemHealthView {
  ok: boolean;
  timestamp: number;
  uptimeSec: number;
  memoryRssMb: number;
  heapUsedMb: number;
  providerOnline: boolean;
  configuredProviders: string[];
  voiceProvidersOnline: string[];
  ideWorkspaceCount: number;
  skillsCount: number;
  workerJobCount: number;
  securityEventCount: number;
}

interface BenchmarkReportView {
  ranAt: number;
  totalCases: number;
  passedCases: number;
  overallScore: number;
  onlineModelTested: boolean;
  results: Array<{
    id: string;
    name: string;
    passed: boolean;
    score: number;
    latencyMs: number;
    detail: string;
  }>;
}

const AGENT_ROLES: AgentRole[] = [
  "Research",
  "Coding",
  "Browser",
  "File",
  "Data Analysis",
  "Project Management",
  "Testing",
  "Knowledge",
];

const DEFAULT_SAMPLE_DATASET = `month,tokens,latencyMs,successRate
Jan,14200,410,96
Feb,18500,390,98
Mar,23100,355,99
Apr,27900,320,99`;

function getStatusBadgeClass(status: FeatureCompletionStatus): string {
  switch (status) {
    case "FULLY VERIFIED":
      return "border-emerald-500/40 bg-emerald-950/40 text-emerald-300";
    case "TESTED":
      return "border-cyan-500/40 bg-cyan-950/40 text-cyan-300";
    case "IMPLEMENTED":
      return "border-sky-500/40 bg-sky-950/40 text-sky-300";
    case "ARCHITECTURE READY":
      return "border-amber-500/40 bg-amber-950/40 text-amber-300";
    case "BLOCKED BY EXTERNAL REQUIREMENT":
      return "border-rose-500/40 bg-rose-950/40 text-rose-300";
    default:
      return "border-neutral-700 bg-neutral-900 text-neutral-300";
  }
}

export const IntelligenceLabView: React.FC<IntelligenceLabViewProps> = ({
  activeCompanion,
  workflows,
  memoryPrefs,
  onSendPromptToChat,
  onOpenIntegrations,
}) => {
  const [subTab, setSubTab] = useState<LabSubTab>("worker");
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [notice, setNotice] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  // Overview state
  const [jobs, setJobs] = useState<AutonomousJob[]>([]);
  const [tools, setTools] = useState<DiscoveredToolItem[]>([]);
  const [twin, setTwin] = useState<TwinMetricsState | null>(null);
  const [securityLogs, setSecurityLogs] = useState<SecurityAuditLogEntry[]>([]);
  const [workflowHistories, setWorkflowHistories] = useState<WorkflowHistoryView[]>([]);
  const [providerOnline, setProviderOnline] = useState(false);
  const [expandedLogs, setExpandedLogs] = useState<Record<string, boolean>>({});
  const [systemHealth, setSystemHealth] = useState<SystemHealthView | null>(null);

  // Autonomous Worker Form
  const [goalInput, setGoalInput] = useState("");
  const [jobMode, setJobMode] = useState<"goal" | "research" | "interval">("goal");
  const [agentRole, setAgentRole] = useState<AgentRole>("Research");
  const [intervalMinutes, setIntervalMinutes] = useState(15);
  const [creatingJob, setCreatingJob] = useState(false);

  // Controlled Learning Engine (Skill Library + Benchmarks)
  const [skills, setSkills] = useState<SkillLibraryItem[]>([]);
  const [skillName, setSkillName] = useState("");
  const [skillCategory, setSkillCategory] = useState<"prompt" | "code" | "workflow">("prompt");
  const [skillDescription, setSkillDescription] = useState("");
  const [skillContent, setSkillContent] = useState("");
  const [savingSkill, setSavingSkill] = useState(false);
  const [editingSkillId, setEditingSkillId] = useState<string | null>(null);
  const [editingSkillContent, setEditingSkillContent] = useState("");
  const [editingSkillNote, setEditingSkillNote] = useState("");
  const [benchmarkReport, setBenchmarkReport] = useState<BenchmarkReportView | null>(null);
  const [runningBenchmark, setRunningBenchmark] = useState(false);

  // Collective & Research Lab + Dataset Analyzer
  const [collabPrompt, setCollabPrompt] = useState("");
  const [collabWebSearch, setCollabWebSearch] = useState(true);
  const [runningCollab, setRunningCollab] = useState(false);
  const [collabResult, setCollabResult] = useState<CollectiveResponseView | null>(null);

  const [researchQuery, setResearchQuery] = useState("");
  const [runningResearch, setRunningResearch] = useState(false);
  const [researchReport, setResearchReport] = useState<ResearchReportView | null>(null);
  const [savedResearchUrls, setSavedResearchUrls] = useState<
    Record<string, "saving" | "saved" | "exists" | "error">
  >({});
  const [comparingOptions, setComparingOptions] = useState(false);
  const [deepCompareRead, setDeepCompareRead] = useState(true);
  const [freshSearch, setFreshSearch] = useState(false);
  const [comparisonReport, setComparisonReport] = useState<OptionComparisonReportView | null>(null);
  const [searchHistory, setSearchHistory] = useState<SearchHistoryStateView>({
    enabled: true,
    items: [],
  });

  const [datasetInput, setDatasetInput] = useState(DEFAULT_SAMPLE_DATASET);
  const [datasetFilename, setDatasetFilename] = useState("metrics.csv");
  const [datasetReport, setDatasetReport] = useState<DataSummaryReport | null>(() =>
    analyzeDatasetContent(DEFAULT_SAMPLE_DATASET, "metrics.csv")
  );

  // Experimentation Lab & Self-Improving Workflows
  const [expPrompt, setExpPrompt] = useState("");
  const [expVariantA, setExpVariantA] = useState(
    "Analyze directly with concise technical bullet points and explicit assumptions."
  );
  const [expVariantB, setExpVariantB] = useState(
    "Decompose deeply into multiple strategic options, risks, and verification steps."
  );
  const [runningExperiment, setRunningExperiment] = useState(false);
  const [experimentResults, setExperimentResults] = useState<ExperimentResultItem[]>([]);
  const [improvingWfId, setImprovingWfId] = useState<string | null>(null);

  // Universal Learning & Training State
  const [universalOverview, setUniversalOverview] = useState<UniversalOverviewView | null>(null);
  const [kbQuery, setKbQuery] = useState("");
  const [kbHits, setKbHits] = useState<
    Array<{
      entry: UniversalKnowledgeEntryView;
      score: number;
      matchedChunk?: { chunkIndex: number; content: string; score: number };
    }> | null
  >(null);
  const [kbTitle, setKbTitle] = useState("");
  const [kbDomain, setKbDomain] = useState("Technology & Computing");
  const [kbContent, setKbContent] = useState("");
  const [kbCitation, setKbCitation] = useState("");
  const [kbTags, setKbTags] = useState("");
  const [savingKb, setSavingKb] = useState(false);

  const [urlInput, setUrlInput] = useState("");
  const [urlDomain, setUrlDomain] = useState("");
  const [ingestingUrl, setIngestingUrl] = useState(false);

  const [editingKbId, setEditingKbId] = useState<string | null>(null);
  const [editKbTitle, setEditKbTitle] = useState("");
  const [editKbDomain, setEditKbDomain] = useState("");
  const [editKbContent, setEditKbContent] = useState("");
  const [savingKbEdit, setSavingKbEdit] = useState(false);
  const [kbBusyId, setKbBusyId] = useState<string | null>(null);
  const [expandedChunksEntryId, setExpandedChunksEntryId] = useState<string | null>(null);
  const [expandedChunks, setExpandedChunks] = useState<
    Array<{ id: string; chunkIndex: number; content: string; tokenEstimate: number }>
  >([]);

  const [newDomainName, setNewDomainName] = useState("");
  const [newDomainCategory, setNewDomainCategory] = useState("Dynamic Custom Field");
  const [newDomainSkills, setNewDomainSkills] = useState("");
  const [addingDomain, setAddingDomain] = useState(false);

  const [tokenizerCustomText, setTokenizerCustomText] = useState("");
  const [tokenizerReport, setTokenizerReport] = useState<TokenizerReportView | null>(null);
  const [runningTokenizer, setRunningTokenizer] = useState(false);

  const [sandboxCode, setSandboxCode] = useState(
    "function solve(n) {\n  let a = 0, b = 1;\n  for (let i = 0; i < n; i++) [a, b] = [b, a + b];\n  return a;\n}\nconsole.log('fib(10)=', solve(10));\nsolve(10);"
  );
  const [sandboxOutput, setSandboxOutput] = useState<SandboxResultView | null>(null);
  const [runningSandbox, setRunningSandbox] = useState(false);
  const [evalType, setEvalType] = useState<"algorithm_sandbox" | "math_verification" | "knowledge_recall">("algorithm_sandbox");
  const [evalSubmission, setEvalSubmission] = useState("function solve(n){let a=0,b=1;for(let i=0;i<n;i++)[a,b]=[b,a+b];return a;}");
  const [runningEval, setRunningEval] = useState(false);

  // Independent AETHER Model, Communication Eval & Structured File Ingestion
  const [modelOverview, setModelOverview] = useState<IndependentModelOverviewView | null>(null);
  const [trainingModel, setTrainingModel] = useState(false);
  const [rollingBackModel, setRollingBackModel] = useState(false);
  const [commEvalReport, setCommEvalReport] = useState<CommunicationEvalReportView | null>(null);
  const [runningCommEval, setRunningCommEval] = useState(false);
  const [ingestingFile, setIngestingFile] = useState(false);

  // Live Performance Snapshot
  const [perfSnap, setPerfSnap] = useState<PerformanceSnapshot>(() =>
    performanceManager.getSnapshot()
  );

  useEffect(() => {
    return performanceManager.subscribe(setPerfSnap);
  }, []);

  const refreshOverview = useCallback(async () => {
    try {
      const [overviewRes, skillsRes, healthRes, universalRes, historyRes, modelRes] =
        await Promise.allSettled([
          fetch(apiUrl("/api/intelligence/overview")),
          fetch(apiUrl("/api/learning/skills")),
          fetch(apiUrl("/api/system/health")),
          fetch(apiUrl("/api/learning/universal/overview")),
          fetch(apiUrl("/api/search/history")),
          fetch(apiUrl("/api/aether/model/overview")),
        ]);

      if (overviewRes.status === "fulfilled") {
        if (!overviewRes.value.ok) throw new Error(`Status ${overviewRes.value.status}`);
        const data = (await overviewRes.value.json()) as {
          jobs?: AutonomousJob[];
          tools?: DiscoveredToolItem[];
          twin?: TwinMetricsState;
          securityLogs?: SecurityAuditLogEntry[];
          workflowHistories?: WorkflowHistoryView[];
          provider?: { online?: boolean };
        };
        setJobs(data.jobs ?? []);
        setTools(data.tools ?? []);
        setTwin(data.twin ?? null);
        setSecurityLogs(data.securityLogs ?? []);
        setWorkflowHistories(data.workflowHistories ?? []);
        setProviderOnline(Boolean(data.provider?.online));
      } else {
        throw overviewRes.reason;
      }

      if (skillsRes.status === "fulfilled" && skillsRes.value.ok) {
        const sData = (await skillsRes.value.json()) as { skills?: SkillLibraryItem[] };
        if (Array.isArray(sData.skills)) setSkills(sData.skills);
      }

      if (healthRes.status === "fulfilled" && healthRes.value.ok) {
        const hData = (await healthRes.value.json()) as SystemHealthView;
        if (hData.ok) setSystemHealth(hData);
      }

      if (universalRes.status === "fulfilled" && universalRes.value.ok) {
        const uData = (await universalRes.value.json()) as UniversalOverviewView & { ok?: boolean };
        if (uData.ok) setUniversalOverview(uData);
      }

      if (historyRes.status === "fulfilled" && historyRes.value.ok) {
        const shData = (await historyRes.value.json()) as SearchHistoryStateView & { ok?: boolean };
        if (shData.ok) {
          setSearchHistory({
            enabled: shData.enabled,
            items: Array.isArray(shData.items) ? shData.items : [],
          });
        }
      }

      if (modelRes.status === "fulfilled" && modelRes.value.ok) {
        const mData = (await modelRes.value.json()) as IndependentModelOverviewView & {
          ok?: boolean;
        };
        if (mData.ok) setModelOverview(mData);
      }
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load Intelligence overview.",
      });
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    void refreshOverview();
  }, [refreshOverview]);

  // Poll lightly while autonomous jobs are active or queued
  useEffect(() => {
    const hasActiveJob = jobs.some(
      (j) => j.status === "queued" || j.status === "running"
    );
    if (!hasActiveJob) return;
    const timer = window.setInterval(() => {
      void refreshOverview();
    }, 3500);
    return () => window.clearInterval(timer);
  }, [jobs, refreshOverview]);

  const subsystemTracker = useMemo(
    () =>
      buildHonestSubsystemTracker({
        hasOnlineModel: providerOnline,
        connectedIntegrationsCount: tools.filter((t) => t.connected).length,
        jobsCount: jobs.length,
        memoryCount:
          (memoryPrefs.entries?.length ?? 0) + memoryPrefs.notes.length,
        skillsCount: skills.length,
        ideProjectsCount: systemHealth?.ideWorkspaceCount,
      }),
    [
      providerOnline,
      tools,
      memoryPrefs.entries,
      memoryPrefs.notes.length,
      jobs.length,
      skills.length,
      systemHealth?.ideWorkspaceCount,
    ]
  );

  const connectedToolsCount = tools.filter((t) => t.connected).length;
  const awaitingApprovalCount = jobs.filter(
    (j) => j.status === "awaiting_approval"
  ).length;

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = goalInput.trim();
    if (!trimmed) return;
    setCreatingJob(true);
    setNotice(null);
    try {
      const resp = await fetch("/api/worker/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goal: trimmed,
          companion: activeCompanion,
          agentRole,
          mode: jobMode,
          intervalMinutes: jobMode === "interval" ? intervalMinutes : undefined,
          runImmediately: true,
        }),
      });
      const data = (await resp.json()) as { job?: AutonomousJob; error?: string };
      if (!resp.ok || !data.job) {
        throw new Error(data.error || "Failed to queue autonomous job.");
      }
      setGoalInput("");
      setNotice({
        type: "ok",
        text:
          data.job.status === "awaiting_approval"
            ? "Safety Guardian flagged this goal for explicit human approval before execution."
            : `Autonomous ${agentRole} job queued for unified AERIS.`,
      });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not queue job.",
      });
    } finally {
      setCreatingJob(false);
    }
  };

  const handleCreateSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillName.trim() || !skillContent.trim()) return;
    setSavingSkill(true);
    setNotice(null);
    try {
      const resp = await fetch("/api/learning/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: skillName.trim(),
          category: skillCategory,
          description: skillDescription.trim(),
          content: skillContent.trim(),
        }),
      });
      const data = (await resp.json()) as { skill?: SkillLibraryItem; error?: string };
      if (!resp.ok || !data.skill) {
        throw new Error(data.error || "Failed to save skill.");
      }
      setSkillName("");
      setSkillDescription("");
      setSkillContent("");
      setNotice({ type: "ok", text: `Saved skill "${data.skill.name}" v1.` });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save skill.",
      });
    } finally {
      setSavingSkill(false);
    }
  };

  const handleUpdateSkill = async (skillId: string) => {
    if (!editingSkillContent.trim()) return;
    setNotice(null);
    try {
      const resp = await fetch(`/api/learning/skills/${encodeURIComponent(skillId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: editingSkillContent.trim(),
          note: editingSkillNote.trim() || undefined,
        }),
      });
      const data = (await resp.json()) as { skill?: SkillLibraryItem; error?: string };
      if (!resp.ok || !data.skill) throw new Error(data.error || "Skill update failed.");
      setEditingSkillId(null);
      setEditingSkillContent("");
      setEditingSkillNote("");
      setNotice({ type: "ok", text: `Updated "${data.skill.name}" to v${data.skill.version}.` });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not update skill.",
      });
    }
  };

  const handleRollbackSkill = async (skillId: string, version: number) => {
    setNotice(null);
    try {
      const resp = await fetch(`/api/learning/skills/${encodeURIComponent(skillId)}/rollback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version }),
      });
      const data = (await resp.json()) as { skill?: SkillLibraryItem; error?: string };
      if (!resp.ok || !data.skill) throw new Error(data.error || "Skill rollback failed.");
      setNotice({ type: "ok", text: `Rolled back "${data.skill.name}" to v${version}.` });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Skill rollback failed.",
      });
    }
  };

  const handleDeleteSkill = async (skillId: string) => {
    try {
      const resp = await fetch(`/api/learning/skills/${encodeURIComponent(skillId)}`, {
        method: "DELETE",
      });
      if (!resp.ok) throw new Error("Failed to delete skill.");
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Skill deletion failed.",
      });
    }
  };

  const handleRunBenchmark = async () => {
    setRunningBenchmark(true);
    setNotice(null);
    try {
      const resp = await fetch("/api/learning/benchmark", { method: "POST" });
      const data = (await resp.json()) as { report?: BenchmarkReportView; error?: string };
      if (!resp.ok || !data.report) throw new Error(data.error || "Benchmark failed.");
      setBenchmarkReport(data.report);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Benchmark run failed.",
      });
    } finally {
      setRunningBenchmark(false);
    }
  };

  const handleAnalyzeDataset = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const report = analyzeDatasetContent(datasetInput, datasetFilename);
    setDatasetReport(report);
  };

  const handleDatasetFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setDatasetFilename(file.name);
    setDatasetInput(text);
    setDatasetReport(analyzeDatasetContent(text, file.name));
    e.target.value = "";
  };

  const handleJobAction = async (
    jobId: string,
    action: "approve" | "retry" | "cancel" | "delete"
  ) => {
    setNotice(null);
    try {
      const url =
        action === "delete"
          ? `/api/worker/jobs/${encodeURIComponent(jobId)}`
          : `/api/worker/jobs/${encodeURIComponent(jobId)}/${action}`;
      const resp = await fetch(url, {
        method: action === "delete" ? "DELETE" : "POST",
      });
      if (!resp.ok) {
        const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || `Failed to ${action} job.`);
      }
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Job update failed.",
      });
    }
  };

  const handleRunCollaboration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collabPrompt.trim()) return;
    setRunningCollab(true);
    setNotice(null);
    try {
      const resp = await fetch("/api/intelligence/collaborate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: collabPrompt.trim(),
          companion: activeCompanion,
          webSearch: collabWebSearch,
        }),
      });
      const data = (await resp.json()) as {
        result?: CollectiveResponseView;
        error?: string;
      };
      if (!resp.ok || !data.result) {
        throw new Error(data.error || "Multi-agent run failed.");
      }
      setCollabResult(data.result);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Collaboration request failed.",
      });
    } finally {
      setRunningCollab(false);
    }
  };

  const handleRunResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!researchQuery.trim()) return;
    setRunningResearch(true);
    setNotice(null);
    try {
      const resp = await fetch(apiUrl("/api/intelligence/research"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: researchQuery.trim(),
          fresh: freshSearch,
          deepRead: deepCompareRead,
        }),
      });
      const data = (await resp.json()) as {
        report?: ResearchReportView;
        error?: string;
      };
      if (!resp.ok || !data.report) {
        throw new Error(data.error || "Deep research failed.");
      }
      setResearchReport(data.report);
      void refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Research query failed.",
      });
    } finally {
      setRunningResearch(false);
    }
  };

  const handleCompareOptions = async () => {
    if (!researchQuery.trim()) return;
    setComparingOptions(true);
    setNotice(null);
    try {
      const resp = await fetch(apiUrl("/api/search/compare"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: researchQuery.trim(),
          deepRead: deepCompareRead,
          fresh: freshSearch,
        }),
      });
      const data = (await resp.json()) as {
        report?: OptionComparisonReportView;
        error?: string;
      };
      if (!resp.ok || !data.report) {
        throw new Error(data.error || "Option comparison failed.");
      }
      setComparisonReport(data.report);
      void refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Comparison failed.",
      });
    } finally {
      setComparingOptions(false);
    }
  };

  const handleToggleSearchHistory = async (enabled: boolean) => {
    try {
      const resp = await fetch("/api/search/history/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as SearchHistoryStateView;
        setSearchHistory({ enabled: data.enabled, items: data.items });
      }
    } catch {
      // Ignore network hiccup
    }
  };

  const handleClearSearchHistory = async () => {
    try {
      const resp = await fetch("/api/search/history", { method: "DELETE" });
      if (resp.ok) {
        const data = (await resp.json()) as SearchHistoryStateView;
        setSearchHistory({ enabled: data.enabled, items: data.items });
      }
    } catch {
      // Ignore network hiccup
    }
  };

  const handleRunExperiment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expPrompt.trim()) return;
    setRunningExperiment(true);
    setNotice(null);
    try {
      const resp = await fetch("/api/intelligence/experiment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: expPrompt.trim(),
          variants: [
            { label: "Variant A (Direct)", strategyPrompt: expVariantA },
            { label: "Variant B (Strategic)", strategyPrompt: expVariantB },
          ],
        }),
      });
      const data = (await resp.json()) as {
        results?: ExperimentResultItem[];
        error?: string;
      };
      if (!resp.ok || !data.results) {
        throw new Error(data.error || "Experiment failed.");
      }
      setExperimentResults(data.results);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Experiment run failed.",
      });
    } finally {
      setRunningExperiment(false);
    }
  };

  const handleImproveWorkflow = async (wf: {
    id: string;
    name: string;
    prompt: string;
  }) => {
    setImprovingWfId(wf.id);
    setNotice(null);
    try {
      const resp = await fetch("/api/workflows/improve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workflowId: wf.id,
          name: wf.name,
          currentPrompt: wf.prompt,
        }),
      });
      const data = (await resp.json()) as {
        history?: WorkflowHistoryView;
        rationale?: string;
        error?: string;
      };
      if (!resp.ok || !data.history) {
        throw new Error(data.error || "Workflow improvement failed.");
      }
      setNotice({
        type: "ok",
        text: `Saved workflow revision v${data.history.currentVersion}: ${data.rationale}`,
      });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not improve workflow.",
      });
    } finally {
      setImprovingWfId(null);
    }
  };

  const handleRollbackWorkflow = async (workflowId: string, version: number) => {
    setNotice(null);
    try {
      const resp = await fetch("/api/workflows/rollback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workflowId, version }),
      });
      if (!resp.ok) throw new Error("Rollback failed.");
      setNotice({
        type: "ok",
        text: `Rolled back workflow to version v${version}.`,
      });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Workflow rollback failed.",
      });
    }
  };

  const handleClearSecurityLogs = async () => {
    try {
      await fetch("/api/security/logs", { method: "DELETE" });
      await refreshOverview();
    } catch {
      // Ignore network hiccup
    }
  };

  const handleSearchUniversalKb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kbQuery.trim()) {
      setKbHits(null);
      return;
    }
    try {
      const resp = await fetch(
        `/api/learning/universal/knowledge/search?q=${encodeURIComponent(kbQuery.trim())}&limit=8`
      );
      if (resp.ok) {
        const d = (await resp.json()) as {
          hits?: Array<{ entry: UniversalKnowledgeEntryView; score: number }>;
        };
        setKbHits(d.hits ?? []);
      }
    } catch {
      // Ignore
    }
  };

  const handleIngestKnowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kbContent.trim()) return;
    setSavingKb(true);
    setNotice(null);
    try {
      const parsedTags = kbTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const resp = await fetch(apiUrl("/api/learning/universal/ingest-paste"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: kbTitle.trim() || undefined,
          domain: kbDomain.trim() || undefined,
          content: kbContent.trim(),
          citation: kbCitation.trim() || undefined,
          tags: parsedTags.length > 0 ? parsedTags : undefined,
          verified: true,
        }),
      });
      const data = (await resp.json()) as {
        action?: string;
        chunksCreated?: number;
        error?: string;
      };
      if (!resp.ok) throw new Error(data.error || "Failed to store entry.");
      setKbTitle("");
      setKbContent("");
      setKbCitation("");
      setKbTags("");
      setNotice({
        type: "ok",
        text:
          data.action === "duplicate_skipped"
            ? "Duplicate knowledge entry skipped via SHA-256 verification."
            : `Saved & chunked (${data.chunksCreated ?? 1} RAG chunk(s)) cleanly.`,
      });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not add knowledge.",
      });
    } finally {
      setSavingKb(false);
    }
  };

  const handleIngestUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setIngestingUrl(true);
    setNotice(null);
    try {
      const resp = await fetch(apiUrl("/api/learning/universal/ingest-url"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: urlInput.trim(),
          domain: urlDomain.trim() || undefined,
        }),
      });
      const data = (await resp.json()) as {
        entry?: UniversalKnowledgeEntryView;
        chunksCreated?: number;
        error?: string;
      };
      if (!resp.ok || !data.entry) throw new Error(data.error || "URL ingestion failed.");
      setUrlInput("");
      setUrlDomain("");
      setNotice({
        type: "ok",
        text: `Learned webpage "${data.entry.title}" (${data.chunksCreated ?? 1} chunks).`,
      });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to learn from URL.",
      });
    } finally {
      setIngestingUrl(false);
    }
  };

  const handleSaveResearchSourceToKnowledge = async (url: string, title: string) => {
    if (!url || savedResearchUrls[url] === "saving") return;
    setSavedResearchUrls((prev) => ({ ...prev, [url]: "saving" }));
    try {
      const resp = await authFetch("/api/learning/universal/ingest-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, title }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        action?: "created" | "updated" | "duplicate_skipped";
        entry?: UniversalKnowledgeEntryView;
        chunksCreated?: number;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || "Could not save source to knowledge.");
      }
      const nextState = data.action === "duplicate_skipped" ? "exists" : "saved";
      setSavedResearchUrls((prev) => ({ ...prev, [url]: nextState }));
      setNotice({
        type: "ok",
        text:
          nextState === "exists"
            ? `"${title}" is already indexed in Knowledge Center.`
            : `Saved "${data.entry?.title || title}" (${data.chunksCreated ?? 1} chunks) to Knowledge Center.`,
      });
      await refreshOverview();
    } catch (err) {
      setSavedResearchUrls((prev) => ({ ...prev, [url]: "error" }));
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save source to Knowledge Center.",
      });
    }
  };

  const handleStartEditKb = (entry: UniversalKnowledgeEntryView) => {
    setEditingKbId(entry.id);
    setEditKbTitle(entry.title);
    setEditKbDomain(entry.domain);
    setEditKbContent(entry.content);
  };

  const handleSaveEditKb = async (entryId: string) => {
    if (!editKbTitle.trim() || !editKbContent.trim()) return;
    setSavingKbEdit(true);
    setNotice(null);
    try {
      const resp = await fetch(apiUrl(`/api/learning/universal/knowledge/${encodeURIComponent(entryId)}`), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editKbTitle.trim(),
          domain: editKbDomain.trim(),
          content: editKbContent.trim(),
        }),
      });
      const data = (await resp.json()) as { entry?: UniversalKnowledgeEntryView; error?: string };
      if (!resp.ok || !data.entry) throw new Error(data.error || "Failed to update knowledge.");
      setEditingKbId(null);
      setNotice({
        type: "ok",
        text: `Updated "${data.entry.title}" (v${data.entry.version}, re-chunked & persisted).`,
      });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Update failed.",
      });
    } finally {
      setSavingKbEdit(false);
    }
  };

  const handleDeleteKb = async (entryId: string, title: string) => {
    setKbBusyId(entryId);
    setNotice(null);
    try {
      const resp = await fetch(apiUrl(`/api/learning/universal/knowledge/${encodeURIComponent(entryId)}`), {
        method: "DELETE",
      });
      const data = (await resp.json()) as { deletedChunks?: number; removedFile?: boolean; error?: string };
      if (!resp.ok) throw new Error(data.error || "Failed to delete knowledge entry.");
      if (expandedChunksEntryId === entryId) {
        setExpandedChunksEntryId(null);
        setExpandedChunks([]);
      }
      setNotice({
        type: "ok",
        text: `Deleted "${title}" (${data.deletedChunks ?? 0} chunks removed${data.removedFile ? " + source file deleted" : ""}).`,
      });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Delete failed.",
      });
    } finally {
      setKbBusyId(null);
    }
  };

  const handleReprocessKb = async (entryId: string, title: string) => {
    setKbBusyId(entryId);
    setNotice(null);
    try {
      const resp = await fetch(
        apiUrl(`/api/learning/universal/knowledge/${encodeURIComponent(entryId)}/reprocess`),
        { method: "POST" }
      );
      const data = (await resp.json()) as { chunksCreated?: number; embeddingModel?: string; error?: string };
      if (!resp.ok) throw new Error(data.error || "Reprocess failed.");
      setNotice({
        type: "ok",
        text: `Reprocessed "${title}" into ${data.chunksCreated ?? 1} chunk(s) (${data.embeddingModel ?? "offline-hash-v1"}).`,
      });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Reprocess failed.",
      });
    } finally {
      setKbBusyId(null);
    }
  };

  const handleToggleViewChunks = async (entryId: string) => {
    if (expandedChunksEntryId === entryId) {
      setExpandedChunksEntryId(null);
      setExpandedChunks([]);
      return;
    }
    try {
      const resp = await fetch(apiUrl(`/api/learning/universal/knowledge/${encodeURIComponent(entryId)}`));
      const data = (await resp.json()) as {
        chunks?: Array<{ id: string; chunkIndex: number; content: string; tokenEstimate: number }>;
      };
      if (resp.ok) {
        setExpandedChunksEntryId(entryId);
        setExpandedChunks(data.chunks ?? []);
      }
    } catch {
      // Ignore
    }
  };

  const handleRegisterDynamicDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDomainName.trim()) return;
    setAddingDomain(true);
    setNotice(null);
    try {
      const resp = await fetch("/api/learning/universal/domains", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newDomainName.trim(),
          category: newDomainCategory.trim() || "Dynamic Custom Field",
          skills: newDomainSkills
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const data = (await resp.json()) as { error?: string };
      if (!resp.ok) throw new Error(data.error || "Failed to register subject.");
      setNewDomainName("");
      setNewDomainSkills("");
      setNotice({
        type: "ok",
        text: "Added subject & generated 3-stage study plan without rebuilding.",
      });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Domain expansion failed.",
      });
    } finally {
      setAddingDomain(false);
    }
  };

  const handleRunTokenizer = async () => {
    setRunningTokenizer(true);
    try {
      const resp = await fetch("/api/learning/universal/tokenize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customText: tokenizerCustomText.trim() || undefined }),
      });
      const data = (await resp.json()) as { report?: TokenizerReportView };
      if (resp.ok && data.report) setTokenizerReport(data.report);
    } finally {
      setRunningTokenizer(false);
    }
  };

  const handleRunSandbox = async () => {
    if (!sandboxCode.trim()) return;
    setRunningSandbox(true);
    try {
      const resp = await fetch("/api/learning/universal/sandbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: sandboxCode }),
      });
      const data = (await resp.json()) as { result?: SandboxResultView };
      if (resp.ok && data.result) setSandboxOutput(data.result);
    } finally {
      setRunningSandbox(false);
    }
  };

  const handleRunPracticeEvaluation = async () => {
    setRunningEval(true);
    setNotice(null);
    try {
      const resp = await fetch("/api/learning/universal/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          domain: "Technology & Computing",
          exerciseType: evalType,
          submission: evalSubmission,
        }),
      });
      const data = (await resp.json()) as { evaluation?: PracticeEvalView; error?: string };
      if (!resp.ok || !data.evaluation) throw new Error(data.error || "Evaluation failed.");
      setNotice({
        type: data.evaluation.passed ? "ok" : "error",
        text: `${data.evaluation.exerciseTitle}: ${data.evaluation.score}% (${data.evaluation.actualSummary})`,
      });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Practice check failed.",
      });
    } finally {
      setRunningEval(false);
    }
  };

  const handleTrainIndependentModel = async () => {
    setTrainingModel(true);
    setNotice(null);
    try {
      const resp = await fetch(apiUrl("/api/aether/model/train"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ epochs: 45, learningRate: 0.16 }),
      });
      const data = (await resp.json()) as {
        checkpoint?: { version: number; metrics: { validationAccuracy: number; finalTrainLoss: number } };
        error?: string;
      };
      if (!resp.ok || !data.checkpoint) throw new Error(data.error || "Model training failed.");
      setNotice({
        type: "ok",
        text: `Trained AETHER Independent Intent & BPE Model v${data.checkpoint.version} — Validation Accuracy ${data.checkpoint.metrics.validationAccuracy}% (loss ${data.checkpoint.metrics.finalTrainLoss}).`,
      });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Independent model training failed.",
      });
    } finally {
      setTrainingModel(false);
    }
  };

  const handleRollbackIndependentModel = async (version: number) => {
    setRollingBackModel(true);
    setNotice(null);
    try {
      const resp = await fetch(apiUrl("/api/aether/model/rollback"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version }),
      });
      const data = (await resp.json()) as { activeVersion?: number; error?: string };
      if (!resp.ok) throw new Error(data.error || "Rollback failed.");
      setNotice({
        type: "ok",
        text: `Rolled back AETHER Independent Model to checkpoint v${data.activeVersion}.`,
      });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Rollback failed.",
      });
    } finally {
      setRollingBackModel(false);
    }
  };

  const handleRunCommunicationEval = async () => {
    setRunningCommEval(true);
    setNotice(null);
    try {
      const resp = await fetch(apiUrl("/api/aether/communication/evaluate"), {
        method: "POST",
      });
      const data = (await resp.json()) as {
        report?: CommunicationEvalReportView;
        error?: string;
      };
      if (!resp.ok || !data.report) throw new Error(data.error || "Evaluation failed.");
      setCommEvalReport(data.report);
      setNotice({
        type: data.report.passedScenarios === data.report.totalScenarios ? "ok" : "error",
        text: `12-Scenario Communication & Teaching Suite: ${data.report.passedScenarios}/${data.report.totalScenarios} passed (${data.report.overallScore}% avg).`,
      });
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Communication evaluation failed.",
      });
    } finally {
      setRunningCommEval(false);
    }
  };

  const handleIngestStructuredFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIngestingFile(true);
    setNotice(null);
    try {
      const isBinaryFormat = /\.(zip|pdf|docx|png|jpe?g|webp)$/i.test(file.name);
      let payload: Record<string, string> = { filename: file.name };
      if (isBinaryFormat) {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = "";
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
        payload = { filename: file.name, base64Data: btoa(binary) };
      } else {
        payload = { filename: file.name, contentText: await file.text() };
      }
      const resp = await fetch(apiUrl("/api/learning/universal/ingest-file"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await resp.json()) as {
        summary?: { created: number; updated: number; duplicatesSkipped: number; rejectedEntries?: number };
        error?: string;
      };
      if (!resp.ok || !data.summary) throw new Error(data.error || "File ingestion failed.");
      setNotice({
        type: "ok",
        text: `Ingested ${file.name}: ${data.summary.created} created, ${data.summary.updated} updated, ${data.summary.duplicatesSkipped} duplicate(s) skipped.`,
      });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "File ingestion failed.",
      });
    } finally {
      setIngestingFile(false);
      e.target.value = "";
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-black p-4 sm:p-8 text-neutral-100">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-semibold text-white">
              AETHER Unified Intelligence Lab
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-neutral-400">
              Unified AETHER CORE &amp; AERIS 8-role autonomous worker, skill library, multi-agent reasoning, dataset analytics, live system health, and subsystem tracker.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshOverview()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-neutral-800 bg-[#0d0d0f] px-3 py-1.5 text-xs font-medium text-neutral-200 hover:border-neutral-600 hover:text-white cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onOpenIntegrations}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-neutral-800 bg-[#0d0d0f] px-3 py-1.5 text-xs font-medium text-neutral-200 hover:border-neutral-600 hover:text-white cursor-pointer"
            >
              <Plug className="h-3.5 w-3.5" />
              <span>Plugins &amp; APIs</span>
            </button>
          </div>
        </div>

        {/* Clean Summary Strip (Tabular Numbers, Single-Level Borders) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-3.5">
            <div className="text-[11px] text-neutral-400">Autonomous Jobs</div>
            <div className="mt-1 text-lg font-semibold text-white font-mono tabular-nums">
              {jobs.length}
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-neutral-500 tabular-nums">
              {awaitingApprovalCount} awaiting approval
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-3.5">
            <div className="text-[11px] text-neutral-400">Connected Tools</div>
            <div className="mt-1 text-lg font-semibold text-white font-mono tabular-nums">
              {connectedToolsCount} / {tools.length || 0}
            </div>
            <div className="mt-0.5 text-[11px] text-neutral-500">
              Runtime discovery
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-3.5">
            <div className="text-[11px] text-neutral-400">Cognitive Twin</div>
            <div className="mt-1 text-lg font-semibold text-white font-mono tabular-nums">
              {twin?.totalInteractions ?? 0}
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-neutral-500">
              AERIS ·{" "}
              {twin
                ? twin.depthDistribution.deep >= twin.depthDistribution.balanced
                  ? "deep"
                  : "balanced"
                : "balanced"}
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-3.5">
            <div className="text-[11px] text-neutral-400">Render Speed</div>
            <div className="mt-1 text-lg font-semibold text-white font-mono tabular-nums">
              {perfSnap.currentFps} FPS
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-neutral-500 tabular-nums">
              TTFT {perfSnap.avgTtftMs !== null ? `${perfSnap.avgTtftMs}ms` : "—"}
            </div>
          </div>
        </div>

        {/* Sub-Navigation */}
        <div className="flex flex-wrap gap-2 border-b border-neutral-800 pb-3">
          {(
            [
              { id: "worker", label: "Autonomous Worker", icon: Bot },
              { id: "universal", label: "Universal Learning & Training", icon: GraduationCap },
              { id: "research", label: "Research & Multi-Agent", icon: Globe },
              { id: "experiments", label: "Experiments, Twin & Audit", icon: FlaskConical },
              { id: "performance", label: "Performance & Tracker", icon: Gauge },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl border px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  active
                    ? "border-white bg-white text-black font-semibold"
                    : "border-neutral-800 bg-[#0d0d0f] text-neutral-300 hover:border-neutral-600 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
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
              <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        {/* TAB 1: Autonomous Worker & Safety Gate */}
        {subTab === "worker" && (
          <div className="space-y-5">
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Queue Autonomous Goal or Scheduled Run
                </h2>
                <p className="mt-1 text-xs text-neutral-400">
                  Goals are decomposed into verifiable steps and checked by Safety Guardian. Sensitive external or destructive actions pause in Awaiting Approval until you confirm.
                </p>
              </div>

              <form onSubmit={handleCreateJob} className="space-y-3">
                <input
                  type="text"
                  value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                  placeholder="Enter a goal (e.g., Audit weekly TypeScript security checklist, or Delete old cache)..."
                  className="w-full min-h-[42px] rounded-xl border border-neutral-800 bg-black px-3.5 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Job execution mode"
                    value={jobMode}
                    onChange={(e) =>
                      setJobMode(e.target.value as "goal" | "research" | "interval")
                    }
                    className="min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-neutral-200 focus:outline-none"
                  >
                    <option value="goal">Goal Pipeline</option>
                    <option value="research">Research + Verify</option>
                    <option value="interval">Scheduled Interval</option>
                  </select>

                  <select
                    aria-label="Specialist agent role"
                    value={agentRole}
                    onChange={(e) => setAgentRole(e.target.value as AgentRole)}
                    className="min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-neutral-200 focus:outline-none"
                  >
                    {AGENT_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {role} Agent
                      </option>
                    ))}
                  </select>

                  {jobMode === "interval" && (
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      value={intervalMinutes}
                      onChange={(e) =>
                        setIntervalMinutes(Math.max(1, Number(e.target.value) || 15))
                      }
                      aria-label="Interval in minutes"
                      className="w-24 min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white font-mono tabular-nums"
                    />
                  )}

                  <button
                    type="submit"
                    disabled={creatingJob || !goalInput.trim()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                  >
                    {creatingJob ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    <span>Run Autonomous Job</span>
                  </button>
                </div>
              </form>
            </section>

            <section className="space-y-3">
              {loadingOverview ? (
                <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-6 text-xs text-neutral-400 flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Loading worker queue...</span>
                </div>
              ) : jobs.length === 0 ? (
                <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-6 text-xs text-neutral-500">
                  No autonomous background jobs yet. Create a goal above to inspect step decomposition and safety gating.
                </div>
              ) : (
                jobs.map((job) => (
                  <div
                    key={job.id}
                    className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-sm font-medium text-white break-words">
                          {job.goal}
                        </div>
                        <div className="text-[11px] font-mono text-neutral-400 tabular-nums">
                          {job.status.replace("_", " ").toUpperCase()} ·{" "}
                          {job.agentRole ? `${job.agentRole} Agent` : "General"} ·{" "}
                          {job.mode} · risk {job.riskLevel} · retries {job.retries}/{job.maxRetries}
                          {job.intervalMinutes
                            ? ` · every ${job.intervalMinutes}m`
                            : ""}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {job.status === "awaiting_approval" && (
                          <button
                            type="button"
                            onClick={() => void handleJobAction(job.id, "approve")}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white px-3 py-1 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>Approve</span>
                          </button>
                        )}
                        {(job.status === "failed" || job.status === "cancelled") && (
                          <button
                            type="button"
                            onClick={() => void handleJobAction(job.id, "retry")}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-neutral-700 bg-black px-2.5 py-1 text-xs text-white hover:border-neutral-500 cursor-pointer"
                          >
                            <RefreshCw className="h-3 w-3" />
                            <span>Retry</span>
                          </button>
                        )}
                        {(job.status === "queued" ||
                          job.status === "running" ||
                          job.status === "awaiting_approval") && (
                          <button
                            type="button"
                            onClick={() => void handleJobAction(job.id, "cancel")}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-neutral-700 bg-black px-2.5 py-1 text-xs text-neutral-300 hover:text-white cursor-pointer"
                          >
                            <XCircle className="h-3 w-3" />
                            <span>Cancel</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleJobAction(job.id, "delete")}
                          aria-label="Delete autonomous job"
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-neutral-800 bg-black text-neutral-400 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {job.approvalNote && (
                      <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">
                        Safety Guardian: {job.approvalNote}
                      </div>
                    )}

                    {/* Step breakdown */}
                    <div className="space-y-1.5 border-t border-neutral-800 pt-2.5">
                      {job.steps.map((step, idx) => (
                        <div key={step.id} className="text-xs space-y-0.5">
                          <div className="flex items-center justify-between gap-2 text-neutral-200">
                            <span className="font-mono text-[11px]">
                              {idx + 1}. {step.title}
                            </span>
                            <span className="font-mono text-[10px] text-neutral-400 uppercase tabular-nums">
                              {step.status.replace("_", " ")}
                            </span>
                          </div>
                          {step.output && (
                            <p className="text-[11px] text-neutral-400 whitespace-pre-wrap pl-4">
                              {step.output}
                            </p>
                          )}
                          {step.error && (
                            <p className="text-[11px] text-rose-300 pl-4">{step.error}</p>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedLogs((prev) => ({
                            ...prev,
                            [job.id]: !prev[job.id],
                          }))
                        }
                        className="text-[11px] text-neutral-400 hover:text-white cursor-pointer font-mono"
                      >
                        {expandedLogs[job.id] ? "Hide Logs" : `View Logs (${job.logs.length})`}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSendPromptToChat(
                            `Review autonomous worker goal "${job.goal}" and help execute next steps.`
                          )
                        }
                        className="text-[11px] text-neutral-300 hover:text-white cursor-pointer"
                      >
                        Send to Chat →
                      </button>
                    </div>

                    {expandedLogs[job.id] && (
                      <pre className="rounded-xl border border-neutral-800 bg-black p-2.5 text-[10px] font-mono text-neutral-400 overflow-x-auto whitespace-pre-wrap">
                        {job.logs.join("\n")}
                      </pre>
                    )}
                  </div>
                ))
              )}
            </section>

            {/* Controlled Learning Engine: Skill Library & Benchmark Runner */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                    <BookOpen className="h-4 w-4" />
                    <span>Controlled Learning Skill Library ({skills.length})</span>
                  </h2>
                  <p className="mt-1 text-xs text-neutral-400">
                    Reusable prompt, coding, and workflow playbooks with immutable version snapshots and instant rollback.
                  </p>
                </div>

                <form onSubmit={handleCreateSkill} className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={skillName}
                      onChange={(e) => setSkillName(e.target.value)}
                      placeholder="Skill name..."
                      className="sm:col-span-2 min-h-[36px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                    />
                    <select
                      aria-label="Skill category"
                      value={skillCategory}
                      onChange={(e) =>
                        setSkillCategory(e.target.value as "prompt" | "code" | "workflow")
                      }
                      className="min-h-[36px] rounded-xl border border-neutral-800 bg-black px-2.5 py-1.5 text-xs text-neutral-200 focus:outline-none"
                    >
                      <option value="prompt">Prompt</option>
                      <option value="code">Code</option>
                      <option value="workflow">Workflow</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    value={skillDescription}
                    onChange={(e) => setSkillDescription(e.target.value)}
                    placeholder="Short description..."
                    className="w-full min-h-[36px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                  />
                  <textarea
                    rows={2}
                    value={skillContent}
                    onChange={(e) => setSkillContent(e.target.value)}
                    placeholder="Skill instructions or reusable pattern..."
                    className="w-full rounded-xl border border-neutral-800 bg-black p-2.5 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingSkill || !skillName.trim() || !skillContent.trim()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                  >
                    {savingSkill ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    <span>Add Skill</span>
                  </button>
                </form>

                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {skills.map((skill) => {
                    const prevVer =
                      skill.version > 1
                        ? skill.history.filter((h) => h.version < skill.version).slice(-1)[0]?.version ?? null
                        : null;
                    const isEditing = editingSkillId === skill.id;
                    return (
                      <div
                        key={skill.id}
                        className="rounded-xl border border-neutral-800 bg-black p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-semibold text-white">
                              {skill.name}
                            </div>
                            <div className="text-[10px] font-mono text-neutral-400">
                              {skill.category.toUpperCase()} · v{skill.version} ({skill.history.length} saved)
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (isEditing) {
                                  setEditingSkillId(null);
                                } else {
                                  setEditingSkillId(skill.id);
                                  setEditingSkillContent(skill.content);
                                  setEditingSkillNote("");
                                }
                              }}
                              className="rounded-lg border border-neutral-700 px-2 py-1 text-[10px] text-neutral-200 hover:border-neutral-500 cursor-pointer"
                            >
                              {isEditing ? "Cancel" : "New Version"}
                            </button>
                            {prevVer !== null && (
                              <button
                                type="button"
                                onClick={() => void handleRollbackSkill(skill.id, prevVer)}
                                className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 px-2 py-1 text-[10px] text-neutral-200 hover:border-neutral-500 cursor-pointer"
                              >
                                <RotateCcw className="h-2.5 w-2.5" />
                                <span>v{prevVer}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDeleteSkill(skill.id)}
                              aria-label={`Delete skill ${skill.name}`}
                              className="rounded-lg border border-neutral-800 px-2 py-1 text-[10px] text-neutral-400 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        <p className="text-[11px] text-neutral-400">{skill.description}</p>

                        {isEditing ? (
                          <div className="space-y-2 pt-1">
                            <textarea
                              rows={3}
                              value={editingSkillContent}
                              onChange={(e) => setEditingSkillContent(e.target.value)}
                              className="w-full rounded-lg border border-neutral-700 bg-[#0d0d0f] p-2 text-xs text-white focus:outline-none"
                            />
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={editingSkillNote}
                                onChange={(e) => setEditingSkillNote(e.target.value)}
                                placeholder="Change note..."
                                className="flex-1 rounded-lg border border-neutral-700 bg-[#0d0d0f] px-2.5 py-1 text-xs text-white focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => void handleUpdateSkill(skill.id)}
                                className="rounded-lg bg-white px-3 py-1 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                              >
                                Save v{skill.version + 1}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <pre className="rounded-lg border border-neutral-800/80 bg-[#0a0a0c] p-2 text-[11px] text-neutral-300 whitespace-pre-wrap font-sans">
                            {skill.content}
                          </pre>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Learning &amp; Safety Benchmark Suite</span>
                    </h2>
                    <p className="mt-1 text-xs text-neutral-400">
                      Verifies reasoning depth routing, Safety Guardian gates, skill persistence integrity, and live connected model accuracy without simulated weight training.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={runningBenchmark}
                    onClick={() => void handleRunBenchmark()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                  >
                    {runningBenchmark ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    <span>Run Benchmark Suite</span>
                  </button>
                </div>

                {!benchmarkReport ? (
                  <div className="rounded-xl border border-neutral-800 bg-black p-4 text-xs text-neutral-400">
                    Click &ldquo;Run Benchmark Suite&rdquo; to verify deterministic cognitive checks and test any active online/Ollama model.
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between rounded-xl border border-neutral-800 bg-black px-3.5 py-2.5 text-xs font-mono tabular-nums">
                      <span className="text-white font-semibold">
                        SCORE: {benchmarkReport.overallScore}% ({benchmarkReport.passedCases}/{benchmarkReport.totalCases} passed)
                      </span>
                      <span className="text-neutral-400">
                        {benchmarkReport.onlineModelTested ? "LIVE MODEL VERIFIED" : "OFFLINE CHECKS ONLY"}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {benchmarkReport.results.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-white">{item.name}</span>
                            <span
                              className={`font-mono text-[10px] ${
                                item.passed ? "text-emerald-400" : "text-rose-400"
                              }`}
                            >
                              {item.passed ? "PASS" : "FAIL"} · {item.score}% · {item.latencyMs}ms
                            </span>
                          </div>
                          <p className="text-[11px] text-neutral-400">{item.detail}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {/* TAB 1B: Universal Learning, Knowledge DB, Tokenizer, Sandbox & Training Registry */}
        {subTab === "universal" && (
          <div className="space-y-5">
            {/* Explicit Architecture Boundary: Brain Memory vs Knowledge Learning / RAG vs Model Training */}
            <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1">
                <div className="font-semibold text-white">1. Brain Memory (Personal Recall)</div>
                <p className="text-[11px] text-neutral-400">
                  Stores user identity, preferences, active projects, and personal instructions across sessions (auto-synced to SQLite &amp; Firestore when signed in).
                </p>
              </div>
              <div className="rounded-xl border border-sky-500/30 bg-sky-950/15 p-3 space-y-1">
                <div className="font-semibold text-sky-200">2. Knowledge Learning &amp; RAG (This Center)</div>
                <p className="text-[11px] text-neutral-300">
                  Method A (Paste), Method B (PDF/DOCX/Code/Image OCR/ZIP files), Method C (Web URLs), and Chat teach commands. Chunked into SQLite vectors for cited AETHER &amp; AERIS retrieval.
                </p>
              </div>
              <div className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1">
                <div className="font-semibold text-white">3. Model Training vs Weight Updates</div>
                <p className="text-[11px] text-neutral-400">
                  CPU-trained BPE &amp; intent classifier updates locally. LLM generative weights (GGUF/cloud) are NOT weight-trained without dedicated GPU fine-tuning.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Permanent Knowledge Learning Center (Method A + Method B + Method C + Search) */}
              <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Database className="h-4 w-4 text-sky-400" />
                    <span>
                      Permanent Knowledge Learning Center ({universalOverview?.knowledgeCount ?? 0} entries · {universalOverview?.totalChunks ?? 0} chunks)
                    </span>
                  </h2>
                  <span className="text-[11px] font-mono text-emerald-300">
                    {universalOverview?.verifiedKnowledgeCount ?? 0} verified
                  </span>
                </div>

                {/* Method A: Large Copy-Paste Teaching Form */}
                <form onSubmit={handleIngestKnowledge} className="space-y-2 rounded-xl border border-neutral-800 bg-black p-3.5">
                  <div className="text-xs font-medium text-neutral-200 flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-sky-400" />
                    <span>Method A · Copy-Paste Notes, Guides &amp; Rules</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={kbTitle}
                      onChange={(e) => setKbTitle(e.target.value)}
                      placeholder="Title (optional — auto-detected from 1st line)..."
                      className="min-h-[36px] rounded-xl border border-neutral-800 bg-[#0d0d0f] px-3 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={kbDomain}
                      onChange={(e) => setKbDomain(e.target.value)}
                      placeholder="Category / Domain..."
                      className="min-h-[36px] rounded-xl border border-neutral-800 bg-[#0d0d0f] px-3 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:outline-none"
                    />
                  </div>
                  <textarea
                    rows={4}
                    value={kbContent}
                    onChange={(e) => setKbContent(e.target.value)}
                    placeholder="Paste paragraphs, API docs, code snippets, company SOPs, study notes, or factual rules..."
                    className="w-full rounded-xl border border-neutral-800 bg-[#0d0d0f] p-2.5 text-xs text-white placeholder:text-neutral-500 focus:outline-none"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={kbTags}
                      onChange={(e) => setKbTags(e.target.value)}
                      placeholder="Tags (comma-separated)..."
                      className="min-h-[34px] rounded-xl border border-neutral-800 bg-[#0d0d0f] px-3 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={kbCitation}
                      onChange={(e) => setKbCitation(e.target.value)}
                      placeholder="Source citation / reference..."
                      className="min-h-[34px] rounded-xl border border-neutral-800 bg-[#0d0d0f] px-3 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[10px] text-neutral-500">
                      Tip: You can also say &ldquo;Learn this information: ...&rdquo; in chat.
                    </span>
                    <button
                      type="submit"
                      disabled={savingKb || !kbContent.trim()}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                    >
                      {savingKb ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Database className="h-3.5 w-3.5" />}
                      <span>Learn &amp; Index</span>
                    </button>
                  </div>
                </form>

                {/* Method B (File Upload) + Method C (URL Ingestion) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-neutral-800 bg-black p-3 space-y-2">
                    <div className="text-xs font-medium text-neutral-200 flex items-center gap-1.5">
                      <Upload className="h-3.5 w-3.5 text-sky-400" />
                      <span>Method B · Upload Files</span>
                    </div>
                    <p className="text-[11px] text-neutral-400">
                      PDF, DOCX, TXT, MD, CSV, JSON, ZIP, Code (.ts/.py/.java/.cpp), or Images (OCR when Gemini key set).
                    </p>
                    <label className="inline-flex w-full justify-center min-h-[34px] items-center gap-1.5 rounded-xl border border-neutral-700 bg-[#0d0d0f] px-3 py-1.5 text-xs font-medium text-white hover:border-neutral-500 cursor-pointer">
                      {ingestingFile ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                      <span>{ingestingFile ? "Processing..." : "Select File to Learn"}</span>
                      <input
                        type="file"
                        accept=".txt,.md,.csv,.json,.zip,.pdf,.docx,.ts,.tsx,.js,.jsx,.py,.java,.cpp,.c,.go,.rs,.sql,.html,.css,.png,.jpg,.jpeg,.webp"
                        onChange={(e) => void handleIngestStructuredFile(e)}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <form onSubmit={handleIngestUrl} className="rounded-xl border border-neutral-800 bg-black p-3 space-y-2">
                    <div className="text-xs font-medium text-neutral-200 flex items-center gap-1.5">
                      <Link2 className="h-3.5 w-3.5 text-sky-400" />
                      <span>Method C · Learn Web URL</span>
                    </div>
                    <input
                      type="url"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="https://docs.example.com/guide"
                      className="w-full min-h-[32px] rounded-lg border border-neutral-800 bg-[#0d0d0f] px-2.5 py-1 text-xs text-white placeholder:text-neutral-500 focus:outline-none"
                    />
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={urlDomain}
                        onChange={(e) => setUrlDomain(e.target.value)}
                        placeholder="Category (optional)"
                        className="flex-1 min-h-[32px] rounded-lg border border-neutral-800 bg-[#0d0d0f] px-2.5 py-1 text-xs text-white placeholder:text-neutral-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={ingestingUrl || !urlInput.trim()}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                      >
                        {ingestingUrl ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
                        <span>Fetch</span>
                      </button>
                    </div>
                  </form>
                </div>

                {/* Search + Saved Knowledge CRUD Manager */}
                <form onSubmit={handleSearchUniversalKb} className="flex gap-2 border-t border-neutral-800 pt-3">
                  <input
                    type="text"
                    value={kbQuery}
                    onChange={(e) => setKbQuery(e.target.value)}
                    placeholder="Hybrid RAG search across chunks & entries..."
                    className="flex-1 min-h-[36px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-neutral-700 bg-black px-3 py-1.5 text-xs font-medium text-white hover:border-neutral-500 cursor-pointer"
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>Search</span>
                  </button>
                </form>

                {kbHits && (
                  <div className="space-y-2 rounded-xl border border-sky-500/30 bg-sky-950/15 p-3">
                    <div className="flex items-center justify-between text-[11px] text-sky-300 font-mono">
                      <span>RAG MATCHES ({kbHits.length})</span>
                      <button
                        type="button"
                        onClick={() => setKbHits(null)}
                        className="text-neutral-400 hover:text-white cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                    {kbHits.map((h) => (
                      <div key={h.entry.id} className="rounded-lg bg-black/70 p-2.5 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2 font-medium text-white">
                          <span>{h.entry.title}</span>
                          <span className="font-mono text-[10px] text-sky-300 tabular-nums">
                            score {h.score}
                            {h.matchedChunk ? ` · sec ${h.matchedChunk.chunkIndex + 1}` : ""}
                          </span>
                        </div>
                        <p className="text-[11px] text-neutral-300">
                          {(h.matchedChunk?.content || h.entry.content).slice(0, 260)}
                        </p>
                        <p className="text-[10px] text-neutral-500">Citation: {h.entry.citation}</p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {(universalOverview?.knowledgeEntries ?? []).map((entry) => {
                    const isEditing = editingKbId === entry.id;
                    const isBusy = kbBusyId === entry.id;
                    const isExpanded = expandedChunksEntryId === entry.id;
                    return (
                      <div key={entry.id} className="rounded-xl border border-neutral-800 bg-black p-3 space-y-2">
                        {isEditing ? (
                          <div className="space-y-2">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input
                                type="text"
                                value={editKbTitle}
                                onChange={(e) => setEditKbTitle(e.target.value)}
                                className="rounded-lg border border-neutral-700 bg-[#0d0d0f] px-2.5 py-1 text-xs text-white focus:outline-none"
                              />
                              <input
                                type="text"
                                value={editKbDomain}
                                onChange={(e) => setEditKbDomain(e.target.value)}
                                className="rounded-lg border border-neutral-700 bg-[#0d0d0f] px-2.5 py-1 text-xs text-white focus:outline-none"
                              />
                            </div>
                            <textarea
                              rows={3}
                              value={editKbContent}
                              onChange={(e) => setEditKbContent(e.target.value)}
                              className="w-full rounded-lg border border-neutral-700 bg-[#0d0d0f] p-2 text-xs text-white focus:outline-none"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingKbId(null)}
                                className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 px-2.5 py-1 text-[11px] text-neutral-300 hover:text-white cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                                <span>Cancel</span>
                              </button>
                              <button
                                type="button"
                                disabled={savingKbEdit}
                                onClick={() => void handleSaveEditKb(entry.id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                              >
                                {savingKbEdit ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                                <span>Save Update</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-white truncate">{entry.title}</div>
                                <div className="text-[10px] font-mono text-neutral-400">
                                  {entry.domain} · v{entry.version} · {entry.chunkCount ?? 1} chunk(s) · {entry.embeddingModel || "offline-hash-v1"}
                                </div>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  title="View chunks"
                                  onClick={() => void handleToggleViewChunks(entry.id)}
                                  className="rounded-lg border border-neutral-800 px-2 py-1 text-[10px] font-mono text-neutral-300 hover:border-neutral-600 cursor-pointer"
                                >
                                  {isExpanded ? "Hide Chunks" : "Chunks"}
                                </button>
                                {entry.sourceFileName && (
                                  <a
                                    href={apiUrl(`/api/learning/universal/knowledge/${encodeURIComponent(entry.id)}/file`)}
                                    title={`Download ${entry.sourceFileName}`}
                                    className="rounded-lg border border-neutral-800 p-1 text-neutral-300 hover:border-neutral-600 cursor-pointer"
                                  >
                                    <Download className="h-3 w-3" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  title="Edit / Rename"
                                  onClick={() => handleStartEditKb(entry)}
                                  className="rounded-lg border border-neutral-800 p-1 text-neutral-300 hover:border-neutral-600 cursor-pointer"
                                >
                                  <Edit3 className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  title="Re-chunk & Re-embed"
                                  disabled={isBusy}
                                  onClick={() => void handleReprocessKb(entry.id, entry.title)}
                                  className="rounded-lg border border-neutral-800 p-1 text-neutral-300 hover:border-neutral-600 disabled:opacity-40 cursor-pointer"
                                >
                                  <RefreshCw className={`h-3 w-3 ${isBusy ? "animate-spin" : ""}`} />
                                </button>
                                <button
                                  type="button"
                                  title="Cascade Delete"
                                  disabled={isBusy}
                                  onClick={() => void handleDeleteKb(entry.id, entry.title)}
                                  className="rounded-lg border border-rose-500/30 p-1 text-rose-300 hover:bg-rose-950/40 disabled:opacity-40 cursor-pointer"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                            <p className="text-[11px] text-neutral-300 line-clamp-2">{entry.content}</p>
                            {isExpanded && expandedChunks.length > 0 && (
                              <div className="space-y-1 border-t border-neutral-800 pt-2">
                                {expandedChunks.map((ch) => (
                                  <div key={ch.id} className="rounded bg-[#0d0d0f] p-2 text-[10px] text-neutral-300">
                                    <div className="font-mono text-sky-300 mb-0.5">
                                      Chunk #{ch.chunkIndex + 1} · ~{ch.tokenEstimate} tokens
                                    </div>
                                    <div className="whitespace-pre-wrap">{ch.content}</div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>

                {universalOverview?.learningJobs && universalOverview.learningJobs.length > 0 && (
                  <div className="border-t border-neutral-800 pt-3 space-y-1.5">
                    <div className="text-[10px] font-mono uppercase text-neutral-500">
                      Recent Learning Ingestion Jobs
                    </div>
                    <div className="space-y-1 max-h-28 overflow-y-auto">
                      {universalOverview.learningJobs.slice(0, 6).map((job) => (
                        <div key={job.id} className="flex items-center justify-between text-[11px] font-mono">
                          <span className="text-neutral-300 truncate max-w-[62%]">
                            [{job.sourceType}] {job.sourceLabel}
                          </span>
                          <span
                            className={
                              job.status === "completed"
                                ? "text-emerald-400"
                                : job.status === "failed"
                                ? "text-rose-400"
                                : "text-amber-300"
                            }
                          >
                            {job.status} ({job.chunksCreated} chk)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {universalOverview && universalOverview.contradictions.length > 0 && (
                  <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-3 text-xs space-y-1">
                    <div className="font-medium text-amber-300">
                      Detected Contradictions ({universalOverview.contradictions.length})
                    </div>
                    {universalOverview.contradictions.slice(0, 3).map((c, idx) => (
                      <div key={idx} className="text-[11px] text-neutral-300">
                        • {c.entryATitle} vs {c.entryBTitle}: {c.reason}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Dynamic Domain & Skill Expansion */}
              <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                    <GraduationCap className="h-4 w-4 text-sky-400" />
                    <span>
                      Dynamic Domain &amp; Skill Registry ({universalOverview?.domains.length ?? 0})
                    </span>
                  </h2>
                  <p className="mt-1 text-xs text-neutral-400">
                    Add any new technology, programming language, science, or trade at runtime without rebuilding the system.
                  </p>
                </div>

                <form onSubmit={handleRegisterDynamicDomain} className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newDomainName}
                      onChange={(e) => setNewDomainName(e.target.value)}
                      placeholder="New subject (e.g. Quantum Cryptography)..."
                      className="min-h-[36px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={newDomainCategory}
                      onChange={(e) => setNewDomainCategory(e.target.value)}
                      placeholder="Category..."
                      className="min-h-[36px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={newDomainSkills}
                      onChange={(e) => setNewDomainSkills(e.target.value)}
                      placeholder="Comma-separated skills (e.g. Lattice Math, QKD)..."
                      className="flex-1 min-h-[36px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={addingDomain || !newDomainName.trim()}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                    >
                      {addingDomain ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                      <span>Add Subject</span>
                    </button>
                  </div>
                </form>

                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {universalOverview?.domains.map((dom) => (
                    <div
                      key={dom.id}
                      className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-white">{dom.name}</div>
                          <div className="text-[10px] font-mono text-neutral-400">
                            {dom.category} · {dom.proficiency.toUpperCase()} · {dom.practiceCount} evals
                            {dom.lastScore !== null ? ` · last ${dom.lastScore}%` : ""}
                          </div>
                        </div>
                        <span className="rounded-md border border-sky-500/35 bg-sky-950/30 px-2 py-0.5 font-mono text-[10px] text-sky-300">
                          {dom.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-300">
                        Skills: {dom.skills.join(" · ")}
                      </div>
                      {dom.disclaimer && (
                        <div className="text-[10px] text-amber-300">{dom.disclaimer}</div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Sandbox Execution + Corpus Tokenizer & SFT JSONL Exporter */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Code2 className="h-4 w-4 text-sky-400" />
                    <span>Isolated Node VM Code Sandbox &amp; Evaluator</span>
                  </h2>
                  <button
                    type="button"
                    disabled={runningSandbox}
                    onClick={() => void handleRunSandbox()}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-white px-3 py-1 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                  >
                    {runningSandbox ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                    <span>Run Sandbox</span>
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={sandboxCode}
                  onChange={(e) => setSandboxCode(e.target.value)}
                  className="w-full rounded-xl border border-neutral-800 bg-black p-2.5 font-mono text-xs text-neutral-100 focus:outline-none"
                />
                {sandboxOutput && (
                  <div className="rounded-xl border border-neutral-800 bg-black p-3 font-mono text-[11px] space-y-1">
                    <div className={sandboxOutput.ok ? "text-emerald-400" : "text-rose-400"}>
                      {sandboxOutput.ok ? "SANDBOX OK" : "BLOCKED / ERROR"} · {sandboxOutput.durationMs}ms
                    </div>
                    {sandboxOutput.stdout && <pre className="text-neutral-300">{sandboxOutput.stdout}</pre>}
                    {sandboxOutput.result && <div className="text-sky-300">Result: {sandboxOutput.result}</div>}
                    {sandboxOutput.error && <div className="text-rose-300">{sandboxOutput.error}</div>}
                  </div>
                )}

                <div className="border-t border-neutral-800 pt-3 space-y-2">
                  <div className="text-xs font-medium text-neutral-200">
                    Deterministic Practice Verification (Updates Domain Mastery)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <select
                      aria-label="Practice evaluation type"
                      value={evalType}
                      onChange={(e) => {
                        const t = e.target.value as "algorithm_sandbox" | "math_verification" | "knowledge_recall";
                        setEvalType(t);
                        setEvalSubmission(
                          t === "math_verification"
                            ? "62"
                            : t === "knowledge_recall"
                            ? "Transformer cosine attention architecture"
                            : "function solve(n){let a=0,b=1;for(let i=0;i<n;i++)[a,b]=[b,a+b];return a;}"
                        );
                      }}
                      className="min-h-[34px] rounded-xl border border-neutral-800 bg-black px-2.5 text-xs text-white focus:outline-none"
                    >
                      <option value="algorithm_sandbox">Algorithm Sandbox</option>
                      <option value="math_verification">Math Precision</option>
                      <option value="knowledge_recall">Knowledge Recall</option>
                    </select>
                    <input
                      type="text"
                      value={evalSubmission}
                      onChange={(e) => setEvalSubmission(e.target.value)}
                      className="flex-1 min-h-[34px] rounded-xl border border-neutral-800 bg-black px-3 text-xs text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={runningEval}
                      onClick={() => void handleRunPracticeEvaluation()}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-neutral-700 bg-black px-3 text-xs font-medium text-white hover:border-neutral-500 cursor-pointer"
                    >
                      {runningEval ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                      <span>Verify</span>
                    </button>
                  </div>
                </div>
              </section>

              {/* Corpus Tokenizer & SFT JSONL Exporter */}
              <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Layers className="h-4 w-4 text-sky-400" />
                    <span>Corpus Tokenizer &amp; SFT JSONL Prep</span>
                  </h2>
                  <button
                    type="button"
                    disabled={runningTokenizer}
                    onClick={() => void handleRunTokenizer()}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-white px-3 py-1 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                  >
                    {runningTokenizer ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    <span>Tokenize Corpus</span>
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={tokenizerCustomText}
                  onChange={(e) => setTokenizerCustomText(e.target.value)}
                  placeholder="Optional extra corpus paragraph to tokenize alongside Knowledge DB..."
                  className="w-full rounded-xl border border-neutral-800 bg-black p-2.5 text-xs text-white placeholder:text-neutral-500 focus:outline-none"
                />
                {tokenizerReport ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px] tabular-nums">
                      <div className="rounded-lg border border-neutral-800 bg-black p-2">
                        <div className="text-neutral-500">Tokens</div>
                        <div className="text-white font-semibold">{tokenizerReport.totalTokens}</div>
                      </div>
                      <div className="rounded-lg border border-neutral-800 bg-black p-2">
                        <div className="text-neutral-500">Vocab Size</div>
                        <div className="text-white font-semibold">{tokenizerReport.uniqueVocabularySize}</div>
                      </div>
                      <div className="rounded-lg border border-neutral-800 bg-black p-2">
                        <div className="text-neutral-500">SFT Records</div>
                        <div className="text-white font-semibold">{tokenizerReport.cleanedDatasetRecords}</div>
                      </div>
                      <div className="rounded-lg border border-neutral-800 bg-black p-2">
                        <div className="text-neutral-500">Dedup Skipped</div>
                        <div className="text-white font-semibold">{tokenizerReport.deduplicatedSkipped}</div>
                      </div>
                    </div>
                    <pre className="max-h-36 overflow-auto rounded-xl border border-neutral-800 bg-black p-2.5 font-mono text-[10px] text-neutral-300">
                      {tokenizerReport.jsonlPreview}
                    </pre>
                  </div>
                ) : (
                  <p className="text-xs text-neutral-400">
                    Click &ldquo;Tokenize Corpus&rdquo; to compute vocabulary frequencies, remove SHA-256 duplicates, and build cleaned SFT JSONL records for external PyTorch/Ollama training.
                  </p>
                )}

                <div className="flex flex-wrap gap-2 border-t border-neutral-800 pt-3">
                  <a
                    href="/api/learning/universal/dataset.jsonl?mode=all"
                    download="aether-universal-all.jsonl"
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-neutral-700 bg-black px-3 py-1 text-xs font-medium text-white hover:border-neutral-500 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export SFT &amp; Reasoning JSONL</span>
                  </a>
                  <a
                    href="/api/system/export-github.zip"
                    download="aether-github-source.zip"
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-neutral-700 bg-black px-3 py-1 text-xs font-medium text-white hover:border-neutral-500 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export GitHub Source ZIP</span>
                  </a>
                </div>
              </section>
            </div>

            {/* Knowledge Graph & Multimodal Dataset Registry */}
            {universalOverview && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-white">
                      Cross-Domain Knowledge Graph
                    </h2>
                    <span className="font-mono text-[11px] text-sky-300 tabular-nums">
                      {universalOverview.knowledgeGraph?.nodeCount ?? 0} nodes ·{" "}
                      {universalOverview.knowledgeGraph?.edgeCount ?? 0} links ·{" "}
                      {universalOverview.knowledgeGraph?.domainsCount ?? 0} domains
                    </span>
                  </div>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {(universalOverview.knowledgeGraph?.topEdges ?? []).map((edge, idx) => {
                      const src = universalOverview.knowledgeEntries.find((e) => e.id === edge.sourceId);
                      const dst = universalOverview.knowledgeEntries.find((e) => e.id === edge.targetId);
                      return (
                        <div
                          key={`${edge.sourceId}-${edge.targetId}-${idx}`}
                          className="rounded-xl border border-neutral-800 bg-black px-3 py-2 text-[11px]"
                        >
                          <div className="font-medium text-white">
                            {src?.title ?? edge.sourceId} ↔ {dst?.title ?? edge.targetId}
                          </div>
                          <div className="text-[10px] font-mono text-neutral-400">
                            Weight {edge.weight} · Shared:{" "}
                            {edge.sharedConcepts.length > 0
                              ? edge.sharedConcepts.join(", ")
                              : "Same domain cluster"}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-white">
                    Multimodal Training Dataset Registry
                  </h2>
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {(universalOverview.multimodalRegistry ?? []).map((mod) => (
                      <div
                        key={mod.modality}
                        className="rounded-xl border border-neutral-800 bg-black p-2.5 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white uppercase font-mono text-[11px]">
                            {mod.modality.replace("_", " / ")}
                          </span>
                          <span className="rounded-md border border-neutral-700 bg-[#141416] px-2 py-0.5 font-mono text-[10px] text-sky-300">
                            {mod.pipelineStatus}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-neutral-400">
                          {mod.indexedEntries} indexed · {mod.formats.join(", ")}
                        </div>
                        <p className="text-[11px] text-neutral-400">{mod.notes}</p>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {/* Honest 12-Stage AI Training Pipeline Status Tracker */}
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  12-Stage Independent AI Training Pipeline (Honest Verification Status)
                </h2>
                <p className="mt-1 text-xs text-neutral-400">
                  Explicitly separates Knowledge DB updates, sandbox practice, and dataset preparation from GPU neural model weight training.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {universalOverview?.trainingStages.map((st) => (
                  <div
                    key={st.stage}
                    className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-white">
                      <span>{st.name}</span>
                      <span className="rounded-md border border-neutral-700 bg-[#141416] px-2 py-0.5 font-mono text-[10px] text-sky-300">
                        {st.status}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-neutral-500 uppercase">
                      {st.distinction}
                    </div>
                    <p className="text-[11px] text-neutral-400">{st.detail}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Independent AETHER Model Core, BPE Tokenizer, Document/ZIP Ingestion & 12-Scenario Communication Eval */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      AETHER Independent Model &amp; BPE Core
                    </h2>
                    <p className="mt-0.5 text-[11px] text-neutral-400">
                      Real CPU-trained subword BPE tokenizer + multinomial softmax intent/style classifier (zero external API required).
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={trainingModel}
                    onClick={() => void handleTrainIndependentModel()}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-white px-3 py-1 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                  >
                    {trainingModel ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>Train / Fine-Tune Model</span>
                  </button>
                </div>

                {modelOverview && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px] tabular-nums">
                      <div className="rounded-lg border border-neutral-800 bg-black p-2">
                        <div className="text-neutral-500">Active Ver</div>
                        <div className="text-white font-semibold">v{modelOverview.activeVersion}</div>
                      </div>
                      <div className="rounded-lg border border-neutral-800 bg-black p-2">
                        <div className="text-neutral-500">Val Acc</div>
                        <div className="text-emerald-300 font-semibold">
                          {modelOverview.activeMetrics.validationAccuracy}%
                        </div>
                      </div>
                      <div className="rounded-lg border border-neutral-800 bg-black p-2">
                        <div className="text-neutral-500">BPE Vocab</div>
                        <div className="text-white font-semibold">{modelOverview.tokenizer.vocabSize}</div>
                      </div>
                      <div className="rounded-lg border border-neutral-800 bg-black p-2">
                        <div className="text-neutral-500">Corpus Rows</div>
                        <div className="text-white font-semibold">{modelOverview.dataset.totalEntries}</div>
                      </div>
                    </div>

                    <div className="text-[11px] text-neutral-400">
                      Languages: EN ({modelOverview.dataset.languages.en}) · HI ({modelOverview.dataset.languages.hi}) · Hinglish ({modelOverview.dataset.languages.hinglish}) · Train Loss: {modelOverview.activeMetrics.finalTrainLoss}
                    </div>

                    {modelOverview.checkpoints.length > 1 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-mono uppercase text-neutral-500">
                          Model Checkpoints (Version &amp; Rollback)
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {modelOverview.checkpoints.slice(0, 4).map((cp) => (
                            <button
                              key={cp.version}
                              type="button"
                              disabled={rollingBackModel || cp.version === modelOverview.activeVersion}
                              onClick={() => void handleRollbackIndependentModel(cp.version)}
                              className={`rounded-lg border px-2.5 py-1 text-[11px] font-mono cursor-pointer ${
                                cp.version === modelOverview.activeVersion
                                  ? "border-sky-500/50 bg-sky-950/30 text-sky-200"
                                  : "border-neutral-800 bg-black text-neutral-300 hover:border-neutral-600"
                              }`}
                            >
                              v{cp.version} ({cp.metrics.validationAccuracy}%)
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 border-t border-neutral-800 pt-3">
                      <a
                        href={apiUrl("/api/aether/communication/dataset.jsonl?format=all")}
                        download="aether-communication-sft-dpo.jsonl"
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-neutral-700 bg-black px-3 py-1 text-xs font-medium text-white hover:border-neutral-500 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Export Communication SFT/DPO</span>
                      </a>
                      <label className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-neutral-700 bg-black px-3 py-1 text-xs font-medium text-white hover:border-neutral-500 cursor-pointer">
                        {ingestingFile ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        <span>Import TXT/CSV/JSON/ZIP</span>
                        <input
                          type="file"
                          accept=".txt,.md,.csv,.json,.zip"
                          onChange={(e) => void handleIngestStructuredFile(e)}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      12-Scenario Human Communication &amp; Teaching Test
                    </h2>
                    <p className="mt-0.5 text-[11px] text-neutral-400">
                      Verifies typos, Hinglish, confusion recovery (&ldquo;Bhai samjha nahi&rdquo;), corrections, grammar coaching, and multi-turn context.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={runningCommEval}
                    onClick={() => void handleRunCommunicationEval()}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-white px-3 py-1 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                  >
                    {runningCommEval ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    <span>Run 12 Scenarios</span>
                  </button>
                </div>

                {commEvalReport ? (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px] tabular-nums">
                      <div className="rounded-lg border border-neutral-800 bg-black p-2">
                        <div className="text-neutral-500">Passed</div>
                        <div className="text-emerald-300 font-semibold">
                          {commEvalReport.passedScenarios}/{commEvalReport.totalScenarios}
                        </div>
                      </div>
                      <div className="rounded-lg border border-neutral-800 bg-black p-2">
                        <div className="text-neutral-500">Understand</div>
                        <div className="text-white font-semibold">
                          {commEvalReport.averages.understandingAccuracy}%
                        </div>
                      </div>
                      <div className="rounded-lg border border-neutral-800 bg-black p-2">
                        <div className="text-neutral-500">Context</div>
                        <div className="text-white font-semibold">
                          {commEvalReport.averages.contextRetention}%
                        </div>
                      </div>
                      <div className="rounded-lg border border-neutral-800 bg-black p-2">
                        <div className="text-neutral-500">Overall</div>
                        <div className="text-sky-300 font-semibold">{commEvalReport.overallScore}%</div>
                      </div>
                    </div>
                    <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                      {commEvalReport.scenarios.map((sc) => (
                        <div
                          key={sc.id}
                          className="rounded-xl border border-neutral-800 bg-black p-2.5 text-[11px] space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-white">{sc.scenario}</span>
                            <span
                              className={`font-mono text-[10px] ${
                                sc.passed ? "text-emerald-400" : "text-rose-400"
                              }`}
                            >
                              {sc.passed ? "PASS" : "FAIL"} · {sc.detectedLanguage}
                            </span>
                          </div>
                          <div className="text-neutral-400 truncate">
                            Prompt: &ldquo;{sc.prompt}&rdquo;
                          </div>
                          <div className="text-neutral-300 line-clamp-2">{sc.responsePreview}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-neutral-400">
                    Click &ldquo;Run 12 Scenarios&rdquo; to evaluate AETHER&apos;s independent NLU, multi-turn continuity, confusion recovery, grammar coaching, and adaptive teaching live.
                  </p>
                )}
              </section>
            </div>
          </div>
        )}

        {/* TAB 2: Collective Multi-Agent & Structured Deep Research */}
        {subTab === "research" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Multi-Agent Specialist Collaboration */}
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Collective Specialist Intelligence
                </h2>
                <p className="mt-1 text-xs text-neutral-400">
                  Evaluates your question across Research, Reasoning, Planning, and Verification perspectives and surfaces disagreements before synthesizing.
                </p>
              </div>

              <form onSubmit={handleRunCollaboration} className="space-y-3">
                <textarea
                  rows={3}
                  value={collabPrompt}
                  onChange={(e) => setCollabPrompt(e.target.value)}
                  placeholder="Ask a complex question or architecture trade-off..."
                  className="w-full rounded-xl border border-neutral-800 bg-black p-3 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs text-neutral-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={collabWebSearch}
                      onChange={(e) => setCollabWebSearch(e.target.checked)}
                      className="h-4 w-4 accent-white"
                    />
                    <span>Include live web grounding</span>
                  </label>
                  <button
                    type="submit"
                    disabled={runningCollab || !collabPrompt.trim()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                  >
                    {runningCollab ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>Run 4-Agent Analysis</span>
                  </button>
                </div>
              </form>

              {collabResult && (
                <div className="space-y-3 border-t border-neutral-800 pt-3">
                  <div className="flex items-center justify-between text-xs font-mono text-neutral-400 tabular-nums">
                    <span>
                      CONFIDENCE {collabResult.overallConfidence}% ·{" "}
                      {collabResult.usedOnlineModel ? "ONLINE LLM" : "LOCAL SYNTHESIS"}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onSendPromptToChat(
                          `Continue discussion on:\n${collabResult.finalSynthesis}`
                        )
                      }
                      className="text-neutral-200 hover:text-white cursor-pointer font-sans"
                    >
                      Open in Chat →
                    </button>
                  </div>

                  <p className="text-xs text-neutral-200 leading-relaxed whitespace-pre-wrap">
                    {collabResult.finalSynthesis}
                  </p>

                  {collabResult.disagreements.length > 0 && (
                    <div className="rounded-xl border border-neutral-700 bg-black p-3 text-xs text-amber-200 space-y-1">
                      <div className="font-medium">Surfaced Caveats & Disagreements</div>
                      {collabResult.disagreements.map((d, idx) => (
                        <p key={idx} className="text-[11px] text-neutral-300">
                          • {d}
                        </p>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2">
                    {collabResult.perspectives.map((p) => (
                      <div
                        key={p.agent}
                        className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between text-xs font-medium text-white">
                          <span>{p.agent} Specialist</span>
                          <span className="font-mono text-[11px] text-neutral-400 tabular-nums">
                            {p.confidence}% · {p.providerUsed}
                          </span>
                        </div>
                        <p className="text-xs text-neutral-300">{p.summary}</p>
                        {p.keyPoints.length > 0 && (
                          <ul className="text-[11px] text-neutral-400 space-y-0.5 pt-1">
                            {p.keyPoints.map((kp, i) => (
                              <li key={i}>• {kp}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Structured Reliability-Scored Deep Research */}
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Structured Research & Source Reliability
                </h2>
                <p className="mt-1 text-xs text-neutral-400">
                  Searches Wikipedia, DuckDuckGo, Hacker News, Stack Overflow, GitHub, and connected search providers, scoring domain authority (0–100) and detecting gaps or timeline conflicts.
                </p>
              </div>

              <form onSubmit={handleRunResearch} className="space-y-2.5">
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={researchQuery}
                    onChange={(e) => setResearchQuery(e.target.value)}
                    placeholder="Topic, software comparison, paper, or claim..."
                    className="flex-1 min-w-[180px] min-h-[40px] rounded-xl border border-neutral-800 bg-black px-3.5 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={runningResearch || !researchQuery.trim()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                  >
                    {runningResearch ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Globe className="h-3.5 w-3.5" />
                    )}
                    <span>Verify</span>
                  </button>
                  <button
                    type="button"
                    disabled={comparingOptions || !researchQuery.trim()}
                    onClick={() => void handleCompareOptions()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-neutral-700 bg-black px-3.5 py-1.5 text-xs font-medium text-white hover:border-neutral-500 disabled:opacity-40 cursor-pointer"
                  >
                    {comparingOptions ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>Compare Best Options</span>
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 text-[11px] text-neutral-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deepCompareRead}
                      onChange={(e) => setDeepCompareRead(e.target.checked)}
                      className="h-3.5 w-3.5 accent-white"
                    />
                    <span>Read top webpages (extract specs, prices &amp; dates)</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-[11px] text-neutral-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={freshSearch}
                      onChange={(e) => setFreshSearch(e.target.checked)}
                      className="h-3.5 w-3.5 accent-white"
                    />
                    <span>Fresh live search (bypass cache)</span>
                  </label>
                </div>
              </form>

              {comparisonReport && (
                <div className="space-y-3 border-t border-neutral-800 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-sky-300">
                    <span>
                      INTENT: {comparisonReport.intent.toUpperCase()} · {comparisonReport.options.length} CANDIDATES
                    </span>
                    {comparisonReport.subQueries && comparisonReport.subQueries.length > 1 && (
                      <span className="text-[10px] text-neutral-400">
                        {comparisonReport.subQueries.length} sub-queries
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(
                      [
                        { label: "Best Overall", item: comparisonReport.recommendations.bestOverall },
                        { label: "Best Free / Open", item: comparisonReport.recommendations.bestFree },
                        { label: "Best Performance", item: comparisonReport.recommendations.bestPerformance },
                        { label: "Best Value", item: comparisonReport.recommendations.bestValue },
                        { label: "Best Alternative", item: comparisonReport.recommendations.bestAlternative },
                      ] as Array<{ label: string; item: OptionComparisonItemView | null }>
                    )
                      .filter((entry): entry is { label: string; item: OptionComparisonItemView } => entry.item !== null)
                      .map(({ label, item }) => (
                        <a
                          key={`${label}-${item.url}`}
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-xl border border-neutral-800 bg-black p-3 hover:border-neutral-600 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-sky-300 uppercase">
                            <span>{label}</span>
                            <span>
                              {item.reliabilityScore}/100
                              {item.publishedAt ? ` · ${item.publishedAt}` : ""}
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-white truncate">
                            {item.title}
                          </div>
                          <div className="text-[10px] text-neutral-400">
                            {item.pricingCue} · {item.licenseOrOpenSource}
                          </div>
                          <p className="text-[11px] text-neutral-400 line-clamp-2">
                            {item.summary}
                          </p>
                          {(item.securityPrivacyCue || item.performanceCue) && (
                            <div className="text-[10px] text-neutral-500 truncate">
                              {item.performanceCue}
                            </div>
                          )}
                        </a>
                      ))}
                  </div>
                  <p className="text-[10px] text-neutral-500">{comparisonReport.disclaimer}</p>
                </div>
              )}

              {researchReport && (
                <div className="space-y-3 border-t border-neutral-800 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-neutral-300 tabular-nums">
                    <span>
                      {researchReport.totalSources} VERIFIED SOURCES · AVG RELIABILITY{" "}
                      {researchReport.averageReliability}/100
                    </span>
                    {researchReport.confidenceLabel && (
                      <span className="text-sky-300">
                        CONFIDENCE: {researchReport.confidenceLabel.toUpperCase()} ({researchReport.confidenceScore}%)
                      </span>
                    )}
                  </div>

                  {researchReport.freshnessSummary && (
                    <div className="text-[11px] text-neutral-400">
                      {researchReport.freshnessSummary}
                    </div>
                  )}

                  {researchReport.knowledgeGaps.length > 0 && (
                    <div className="rounded-xl border border-neutral-700 bg-black p-3 text-[11px] text-neutral-300 space-y-1">
                      <div className="font-medium text-white">Knowledge Gaps</div>
                      {researchReport.knowledgeGaps.map((gap, i) => (
                        <p key={i}>• {gap}</p>
                      ))}
                    </div>
                  )}

                  {researchReport.conflicts.length > 0 && (
                    <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-3 text-[11px] text-amber-200 space-y-1">
                      <div className="font-medium">Conflict Notice</div>
                      {researchReport.conflicts.map((c, i) => (
                        <p key={i}>• {c}</p>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {researchReport.sources.map((src, idx) => {
                      const saveStatus = savedResearchUrls[src.url];
                      const retrievedLabel = src.retrievedAt
                        ? new Date(src.retrievedAt).toISOString().replace("T", " ").slice(0, 16) +
                          " UTC"
                        : null;
                      return (
                        <div
                          key={`${src.url}-${idx}`}
                          className="rounded-xl border border-neutral-800 bg-black p-3 hover:border-neutral-600 transition-colors space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs font-medium text-white">
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 min-w-0 flex-1 hover:underline"
                            >
                              <span className="truncate">{src.title}</span>
                              <ExternalLink className="h-3 w-3 shrink-0 text-neutral-400" />
                            </a>
                            <button
                              type="button"
                              disabled={
                                saveStatus === "saving" ||
                                saveStatus === "saved" ||
                                saveStatus === "exists"
                              }
                              onClick={() =>
                                void handleSaveResearchSourceToKnowledge(src.url, src.title)
                              }
                              className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-medium cursor-pointer disabled:opacity-70 ${
                                saveStatus === "saved" || saveStatus === "exists"
                                  ? "border-emerald-500/40 bg-emerald-950/20 text-emerald-300"
                                  : saveStatus === "error"
                                  ? "border-rose-500/40 bg-rose-950/20 text-rose-300"
                                  : "border-neutral-800 bg-[#0d0d0f] text-neutral-300 hover:border-neutral-600 hover:text-white"
                              }`}
                            >
                              {saveStatus === "saving" ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : saveStatus === "saved" || saveStatus === "exists" ? (
                                <Check className="h-3 w-3" />
                              ) : (
                                <BookmarkPlus className="h-3 w-3" />
                              )}
                              <span>
                                {saveStatus === "saving"
                                  ? "Saving..."
                                  : saveStatus === "saved"
                                  ? "Saved to KB"
                                  : saveStatus === "exists"
                                  ? "In KB"
                                  : saveStatus === "error"
                                  ? "Retry Save"
                                  : "Save to Knowledge"}
                              </span>
                            </button>
                          </div>
                          <div className="text-[10px] font-mono text-neutral-400 tabular-nums">
                            {src.source}
                            {src.publishedAt ? ` · Published: ${src.publishedAt}` : ""}
                            {retrievedLabel ? ` · Retrieved: ${retrievedLabel}` : ""} · Reliability{" "}
                            {src.reliabilityScore ?? 60}/100 ({src.reliabilityTier ?? "standard"})
                          </div>
                          <p className="text-[11px] text-neutral-400 line-clamp-2">
                            {src.snippet}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Toggleable & Clearable Search History */}
              <div className="border-t border-neutral-800 pt-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-neutral-200">
                    Search History ({searchHistory.items.length})
                  </span>
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-neutral-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={searchHistory.enabled}
                        onChange={(e) => void handleToggleSearchHistory(e.target.checked)}
                        className="h-3.5 w-3.5 accent-white"
                      />
                      <span>Save History</span>
                    </label>
                    {searchHistory.items.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleClearSearchHistory()}
                        className="text-[11px] text-rose-400 hover:text-rose-300 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                {searchHistory.items.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {searchHistory.items.slice(0, 8).map((entry) => (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => setResearchQuery(entry.query)}
                        className="rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-[11px] text-neutral-300 hover:border-neutral-600 hover:text-white cursor-pointer"
                      >
                        {entry.query}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* CSV / JSON Dataset Analyzer & SVG Distribution Chart */}
            <section className="lg:col-span-2 rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                    <BarChart3 className="h-4 w-4" />
                    <span>CSV &amp; JSON Dataset Analyzer + SVG Distribution Chart</span>
                  </h2>
                  <p className="mt-1 text-xs text-neutral-400">
                    Upload a CSV/JSON file or paste tabular data to compute real column statistics, null counts, and visual bar charts.
                  </p>
                </div>

                <label className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-neutral-700 bg-black px-3 py-1.5 text-xs text-neutral-200 hover:border-neutral-500 cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload CSV / JSON</span>
                  <input
                    type="file"
                    accept=".csv,.json,.txt"
                    onChange={(e) => void handleDatasetFileUpload(e)}
                    className="hidden"
                  />
                </label>
              </div>

              <form onSubmit={handleAnalyzeDataset} className="space-y-2.5">
                <textarea
                  rows={4}
                  value={datasetInput}
                  onChange={(e) => setDatasetInput(e.target.value)}
                  placeholder="Paste CSV or JSON array..."
                  className="w-full rounded-xl border border-neutral-800 bg-black p-3 font-mono text-xs text-neutral-200 placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-neutral-400">
                    Active source: {datasetFilename}
                  </span>
                  <button
                    type="submit"
                    disabled={!datasetInput.trim()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                  >
                    <BarChart3 className="h-3.5 w-3.5" />
                    <span>Analyze Dataset</span>
                  </button>
                </div>
              </form>

              {datasetReport && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 border-t border-neutral-800 pt-4">
                  <div className="space-y-3">
                    <div className="grid grid-cols-4 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded-xl border border-neutral-800 bg-black p-2.5">
                        <div className="text-[10px] text-neutral-500">FORMAT</div>
                        <div className="mt-0.5 text-white font-semibold uppercase">{datasetReport.format}</div>
                      </div>
                      <div className="rounded-xl border border-neutral-800 bg-black p-2.5">
                        <div className="text-[10px] text-neutral-500">ROWS</div>
                        <div className="mt-0.5 text-white font-semibold">{datasetReport.rows}</div>
                      </div>
                      <div className="rounded-xl border border-neutral-800 bg-black p-2.5">
                        <div className="text-[10px] text-neutral-500">COLS</div>
                        <div className="mt-0.5 text-white font-semibold">{datasetReport.columns.length}</div>
                      </div>
                      <div className="rounded-xl border border-neutral-800 bg-black p-2.5">
                        <div className="text-[10px] text-neutral-500">NULLS</div>
                        <div className="mt-0.5 text-white font-semibold">{datasetReport.nullCount}</div>
                      </div>
                    </div>

                    {datasetReport.numericColumns.length > 0 && (
                      <div className="rounded-xl border border-neutral-800 bg-black overflow-hidden">
                        <table className="w-full text-left text-[11px] font-mono tabular-nums">
                          <thead className="bg-neutral-950 text-neutral-400">
                            <tr>
                              <th className="px-3 py-2">Column</th>
                              <th className="px-3 py-2">Min</th>
                              <th className="px-3 py-2">Max</th>
                              <th className="px-3 py-2">Avg</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-900 text-neutral-200">
                            {datasetReport.numericColumns.map((col) => (
                              <tr key={col.name}>
                                <td className="px-3 py-1.5 font-sans text-white">{col.name}</td>
                                <td className="px-3 py-1.5">{col.min}</td>
                                <td className="px-3 py-1.5">{col.max}</td>
                                <td className="px-3 py-1.5 text-cyan-300">{col.avg}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* SVG Bar Chart */}
                  <div className="rounded-xl border border-neutral-800 bg-black p-3.5 space-y-2">
                    <div className="text-xs font-medium text-white">
                      {datasetReport.numericColumns[0]
                        ? `Metric Preview (${datasetReport.numericColumns[0].name} & Category Distribution)`
                        : "Category Distribution"}
                    </div>
                    {(() => {
                      const numColIdx = datasetReport.numericColumns[0]
                        ? datasetReport.columns.indexOf(datasetReport.numericColumns[0].name)
                        : -1;
                      const chartBars =
                        numColIdx >= 0 && datasetReport.previewRows.length > 0
                          ? datasetReport.previewRows.map((row, idx) => ({
                              label: (row[0] || `Row ${idx + 1}`).slice(0, 10),
                              value: Math.max(0, Number(row[numColIdx]) || 0),
                            }))
                          : (datasetReport.distribution ?? []).map((d) => ({
                              label: d.label.slice(0, 10),
                              value: d.count,
                            }));
                      const maxVal = Math.max(1, ...chartBars.map((b) => b.value));
                      if (chartBars.length === 0) {
                        return (
                          <div className="text-xs text-neutral-500 py-8 text-center">
                            No numeric or categorical distribution detected.
                          </div>
                        );
                      }
                      const barW = Math.floor(320 / Math.max(1, chartBars.length));
                      return (
                        <svg
                          viewBox="0 0 360 150"
                          className="w-full h-36"
                          role="img"
                          aria-label="Dataset distribution bar chart"
                        >
                          {chartBars.map((bar, i) => {
                            const h = Math.max(6, Math.round((bar.value / maxVal) * 95));
                            const x = 22 + i * barW;
                            const y = 112 - h;
                            return (
                              <g key={`${bar.label}-${i}`}>
                                <rect
                                  x={x}
                                  y={y}
                                  width={Math.max(14, barW - 12)}
                                  height={h}
                                  rx={4}
                                  fill="#38bdf8"
                                  fillOpacity={0.85}
                                />
                                <text
                                  x={x + Math.max(14, barW - 12) / 2}
                                  y={y - 4}
                                  textAnchor="middle"
                                  fill="#a3a3a3"
                                  fontSize="9"
                                >
                                  {bar.value}
                                </text>
                                <text
                                  x={x + Math.max(14, barW - 12) / 2}
                                  y={130}
                                  textAnchor="middle"
                                  fill="#d4d4d4"
                                  fontSize="9"
                                >
                                  {bar.label}
                                </text>
                              </g>
                            );
                          })}
                        </svg>
                      );
                    })()}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 3: Experimentation Lab, Self-Improving Workflows, Cognitive Twin & Security Audit */}
        {subTab === "experiments" && (
          <div className="space-y-5">
            {/* Isolated Side-by-Side Experimentation Sandbox */}
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Isolated Experimentation Lab
                </h2>
                <p className="mt-1 text-xs text-neutral-400">
                  Compare two reasoning strategies side by side without modifying conversation history or stored memories.
                </p>
              </div>

              <form onSubmit={handleRunExperiment} className="space-y-3">
                <input
                  type="text"
                  value={expPrompt}
                  onChange={(e) => setExpPrompt(e.target.value)}
                  placeholder="Test prompt to evaluate across both strategies..."
                  className="w-full min-h-[40px] rounded-xl border border-neutral-800 bg-black px-3.5 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-neutral-400 mb-1">
                      Variant A Instruction
                    </label>
                    <textarea
                      rows={2}
                      value={expVariantA}
                      onChange={(e) => setExpVariantA(e.target.value)}
                      className="w-full rounded-xl border border-neutral-800 bg-black p-2.5 text-xs text-neutral-200 focus:border-neutral-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-neutral-400 mb-1">
                      Variant B Instruction
                    </label>
                    <textarea
                      rows={2}
                      value={expVariantB}
                      onChange={(e) => setExpVariantB(e.target.value)}
                      className="w-full rounded-xl border border-neutral-800 bg-black p-2.5 text-xs text-neutral-200 focus:border-neutral-600 focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={runningExperiment || !expPrompt.trim()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                >
                  {runningExperiment ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FlaskConical className="h-3.5 w-3.5" />
                  )}
                  <span>Run Side-by-Side Experiment</span>
                </button>
              </form>

              {experimentResults.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 border-t border-neutral-800 pt-3">
                  {experimentResults.map((res) => (
                    <div
                      key={res.label}
                      className="rounded-xl border border-neutral-800 bg-black p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-white">
                        <span>{res.label}</span>
                        <span className="font-mono text-[11px] text-neutral-400 tabular-nums">
                          {res.latencyMs}ms · {res.providerUsed}
                        </span>
                      </div>
                      <pre className="text-xs text-neutral-300 whitespace-pre-wrap font-sans leading-relaxed">
                        {res.output}
                      </pre>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Self-Improving Workflows with Version History & Rollback */}
              <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Self-Improving Workflows (Prompt Versions & Rollback)
                  </h2>
                  <p className="mt-1 text-xs text-neutral-400">
                    Generates higher-clarity workflow prompts with saved version snapshots so any change can be rolled back safely.
                  </p>
                </div>

                {workflows.length === 0 ? (
                  <p className="text-xs text-neutral-500">
                    No saved workflows found. Create one in Workspace Hub.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {workflows.map((wf) => {
                      const hist = workflowHistories.find((h) => h.workflowId === wf.id);
                      const prevVersion =
                        hist && hist.currentVersion > 1 ? hist.currentVersion - 1 : null;
                      return (
                        <div
                          key={wf.id}
                          className="rounded-xl border border-neutral-800 bg-black p-3 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-medium text-white">
                                {wf.name}
                              </div>
                              <div className="text-[11px] font-mono text-neutral-400 tabular-nums">
                                {hist ? `Active v${hist.currentVersion} (${hist.versions.length} versions)` : "Baseline v1"}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={improvingWfId === wf.id}
                                onClick={() => void handleImproveWorkflow(wf)}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                              >
                                {improvingWfId === wf.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Sparkles className="h-3 w-3" />
                                )}
                                <span>Propose Improvement</span>
                              </button>
                              {prevVersion !== null && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleRollbackWorkflow(wf.id, prevVersion)
                                  }
                                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-neutral-700 px-2.5 py-1 text-[11px] text-neutral-200 hover:text-white cursor-pointer"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  <span>Rollback v{prevVersion}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Digital Cognitive Twin & Safety Audit Logs */}
              <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Digital Cognitive Twin &amp; Safety Audit
                  </h2>
                  <p className="mt-1 text-xs text-neutral-400">
                    Observed interaction focus across the unified AERIS / AETHER CORE intelligence alongside Safety Guardian audit decisions.
                  </p>
                </div>

                {twin && (
                  <div className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1.5 text-xs">
                    <div className="font-mono text-neutral-300 tabular-nums">
                      Interactions: {twin.totalInteractions} · Unified AERIS / AETHER CORE
                    </div>
                    <div className="text-[11px] text-neutral-400">
                      Observed focus:{" "}
                      {twin.topFocusDomains.length > 0
                        ? twin.topFocusDomains
                            .slice(0, 5)
                            .map((t) => `${t.domain} (${t.count})`)
                            .join(" · ")
                        : "Waiting for interactions"}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-neutral-300 flex items-center gap-1.5">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      <span>Safety Audit Logs ({securityLogs.length})</span>
                    </span>
                    {securityLogs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleClearSecurityLogs()}
                        className="text-[11px] text-neutral-400 hover:text-white cursor-pointer"
                      >
                        Clear Logs
                      </button>
                    )}
                  </div>
                  {securityLogs.length === 0 ? (
                    <p className="text-xs text-neutral-500">
                      No sensitive actions blocked or flagged yet.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {securityLogs.slice(0, 12).map((log) => (
                        <div
                          key={log.id}
                          className="rounded-xl border border-neutral-800 bg-black p-2.5 text-[11px] space-y-0.5"
                        >
                          <div className="font-mono text-neutral-200 tabular-nums">
                            {log.decision.toUpperCase()} · {log.severity} · {log.category}
                          </div>
                          <div className="text-neutral-400 truncate">{log.reason}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            </div>

            {/* 5 Pillars & 10-Step Cognitive Cycle Reference */}
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Layers className="h-4 w-4" />
                  <span>5 Core Pillars &amp; 10-Step Cognitive Cycle</span>
                </h2>
                <p className="mt-1 text-xs text-neutral-400">
                  Every unified AERIS response traverses the 10-step cycle backed by 20 modular intelligence engines across 5 architectural pillars.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {AETHER_5_PILLARS.map((pillar) => (
                  <div
                    key={pillar.id}
                    className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1.5"
                  >
                    <div className="text-xs font-semibold text-white">{pillar.title}</div>
                    <p className="text-[11px] text-neutral-400 leading-relaxed">{pillar.summary}</p>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {AETHER_10_STEP_CYCLE.map((c, idx) => (
                  <div
                    key={c.step}
                    className="rounded-xl border border-neutral-800 bg-black px-3 py-2 space-y-0.5"
                  >
                    <div className="text-[10px] font-mono text-cyan-300">
                      {idx + 1}. {c.step}
                    </div>
                    <div className="text-[10px] text-neutral-400 leading-snug">
                      {c.description}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* TAB 4: Adaptive Performance Engine, Tool Discovery & Honest Subsystem Tracker */}
        {subTab === "performance" && (
          <div className="space-y-5">
            {/* Live Performance Telemetry & Quality Controls */}
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Activity className="h-4 w-4" />
                    <span>Adaptive Performance & Speed Engine</span>
                  </h2>
                  <p className="mt-1 text-xs text-neutral-400">
                    Measured browser render FPS, input latency, streaming TTFT, and automatic background canvas throttling.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <label htmlFor="perf-quality-select" className="text-xs text-neutral-400">
                    Quality Mode
                  </label>
                  <select
                    id="perf-quality-select"
                    value={perfSnap.qualityPreset}
                    onChange={(e) =>
                      performanceManager.setQualityPreset(e.target.value as QualityPreset)
                    }
                    className="min-h-[36px] rounded-xl border border-neutral-800 bg-black px-3 py-1 text-xs text-white focus:outline-none"
                  >
                    <option value="auto">Auto (Adaptive)</option>
                    <option value="high">High Visual Detail</option>
                    <option value="balanced">Balanced</option>
                    <option value="battery">Battery / Low Spec</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
                <div className="rounded-xl border border-neutral-800 bg-black p-3">
                  <div className="text-[11px] font-sans text-neutral-400">Startup</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {perfSnap.startupMs !== null ? `${perfSnap.startupMs} ms` : "—"}
                  </div>
                </div>
                <div className="rounded-xl border border-neutral-800 bg-black p-3">
                  <div className="text-[11px] font-sans text-neutral-400">Tab Switch</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {perfSnap.lastNavigationMs !== null
                      ? `${perfSnap.lastNavigationMs} ms`
                      : "—"}
                  </div>
                </div>
                <div className="rounded-xl border border-neutral-800 bg-black p-3">
                  <div className="text-[11px] font-sans text-neutral-400">First Token (TTFT)</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {perfSnap.lastTtftMs !== null
                      ? `${perfSnap.lastTtftMs} ms`
                      : perfSnap.avgTtftMs !== null
                      ? `${perfSnap.avgTtftMs} ms avg`
                      : "—"}
                  </div>
                </div>
                <div className="rounded-xl border border-neutral-800 bg-black p-3">
                  <div className="text-[11px] font-sans text-neutral-400">Live Frame Rate</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {perfSnap.currentFps} FPS · {perfSnap.resolvedTier.toUpperCase()}
                  </div>
                </div>
                <div className="rounded-xl border border-neutral-800 bg-black p-3">
                  <div className="text-[11px] font-sans text-neutral-400">Submit Ack</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {perfSnap.lastSubmitLatencyMs !== null
                      ? `${perfSnap.lastSubmitLatencyMs} ms`
                      : "—"}
                  </div>
                </div>
                <div className="rounded-xl border border-neutral-800 bg-black p-3">
                  <div className="text-[11px] font-sans text-neutral-400">Full Stream</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {perfSnap.lastTotalStreamMs !== null
                      ? `${perfSnap.lastTotalStreamMs} ms`
                      : "—"}
                  </div>
                </div>
                <div className="rounded-xl border border-neutral-800 bg-black p-3">
                  <div className="text-[11px] font-sans text-neutral-400">JS Heap</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {perfSnap.heapUsedMb !== null ? `${perfSnap.heapUsedMb} MB` : "N/A"}
                  </div>
                </div>
                <div className="rounded-xl border border-neutral-800 bg-black p-3">
                  <div className="text-[11px] font-sans text-neutral-400">3D Stage</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {perfSnap.activeAnimationsPaused ? "Paused (Offscreen)" : "Active"}
                  </div>
                </div>
              </div>
            </section>

            {/* Runtime Tool Discovery */}
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Cpu className="h-4 w-4" />
                  <span>Universal Tool & Plugin Discovery</span>
                </h2>
                <button
                  type="button"
                  onClick={onOpenIntegrations}
                  className="text-xs text-neutral-300 hover:text-white cursor-pointer"
                >
                  Configure Plugins →
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {tools.map((tool) => (
                  <div
                    key={tool.id}
                    className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-medium text-white">
                      <span>{tool.name}</span>
                      <span
                        className={`font-mono text-[10px] ${
                          tool.connected ? "text-emerald-400" : "text-neutral-500"
                        }`}
                      >
                        {tool.connected ? "CONNECTED" : "DISCONNECTED"}
                      </span>
                    </div>
                    <div className="text-[11px] text-neutral-400">
                      {tool.note}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Live Server System Health */}
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Server className="h-4 w-4" />
                  <span>Live Backend System Health</span>
                </h2>
                <span className="text-[11px] font-mono text-neutral-400">
                  {systemHealth ? `Uptime ${systemHealth.uptimeSec}s · ${systemHealth.providerOnline ? "MODEL ONLINE" : "LOCAL MODE"}` : "Loading telemetry..."}
                </span>
              </div>
              {systemHealth && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-xs tabular-nums">
                  <div className="rounded-xl border border-neutral-800 bg-black p-3">
                    <div className="text-[10px] font-sans text-neutral-400">Process RSS / Heap</div>
                    <div className="mt-1 text-white font-semibold">
                      {systemHealth.memoryRssMb} MB / {systemHealth.heapUsedMb} MB
                    </div>
                  </div>
                  <div className="rounded-xl border border-neutral-800 bg-black p-3">
                    <div className="text-[10px] font-sans text-neutral-400">IDE Workspaces</div>
                    <div className="mt-1 text-white font-semibold">
                      {systemHealth.ideWorkspaceCount} project(s)
                    </div>
                  </div>
                  <div className="rounded-xl border border-neutral-800 bg-black p-3">
                    <div className="text-[10px] font-sans text-neutral-400">Skills / Worker Jobs</div>
                    <div className="mt-1 text-white font-semibold">
                      {systemHealth.skillsCount} skills · {systemHealth.workerJobCount} jobs
                    </div>
                  </div>
                  <div className="rounded-xl border border-neutral-800 bg-black p-3">
                    <div className="text-[10px] font-sans text-neutral-400">Active AI / Voice</div>
                    <div className="mt-1 text-white font-semibold truncate">
                      {systemHealth.configuredProviders.length} AI · {systemHealth.voiceProvidersOnline.length} TTS
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Devices Registry & Future Architecture Contracts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
                <h2 className="text-sm font-semibold text-white">
                  Multi-Device &amp; Platform Nodes
                </h2>
                <div className="space-y-2">
                  {AETHER_DEVICE_NODES.map((node) => (
                    <div
                      key={node.id}
                      className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-medium text-white">
                        <span>{node.name}</span>
                        <span className="font-mono text-[10px] text-cyan-300">
                          {node.platform} · {node.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-400">{node.detail}</p>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
                <h2 className="text-sm font-semibold text-white">
                  Future Architecture Contracts
                </h2>
                <div className="space-y-2">
                  {AETHER_FUTURE_ARCHITECTURES.map((arch) => (
                    <div
                      key={arch.id}
                      className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-medium text-white">
                        <span>{arch.name}</span>
                        <span
                          className={`rounded-md border px-2 py-0.5 font-mono text-[10px] ${getStatusBadgeClass(
                            arch.status
                          )}`}
                        >
                          {arch.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-400">{arch.contractSummary}</p>
                      {arch.externalRequirement && (
                        <p className="text-[10px] text-neutral-500">
                          Requirement: {arch.externalRequirement}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Honest Subsystem Implementation Tracker */}
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Honest Subsystem Implementation Tracker
                </h2>
                <p className="mt-1 text-xs text-neutral-400">
                  Transparent capability reporting separating verified live code paths from architecture contracts and features requiring external hardware or SDKs.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {subsystemTracker.map((sub) => (
                  <div
                    key={sub.id}
                    className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-white">
                      <span>{sub.name}</span>
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10px] ${getStatusBadgeClass(
                          sub.status
                        )}`}
                      >
                        {sub.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-neutral-400">{sub.detail}</div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
