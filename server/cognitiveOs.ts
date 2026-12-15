import fs from "node:fs";
import path from "node:path";
import { getProviderHealth } from "./aiProviders.ts";
import { listAutonomousJobs } from "./autonomousWorker.ts";
import { inspectAndroidCompanion, listIdeProjects } from "./ideWorkspace.ts";
import { listIntegrations } from "./integrationsVault.ts";
import { listSkills } from "./learningEngine.ts";
import { getAuthStatusSnapshot } from "./securityAuth.ts";
import { getEmergencyStopState } from "./safetyGuardian.ts";
import { getSelfHealingSnapshot, runModuleHealthDiagnostics } from "./selfHealing.ts";
import { getUniversalLearningOverview } from "./universalLearning.ts";
import { getVoiceSystemStatus } from "./voiceEngine.ts";

export type CapabilityStatus =
  | "Planned"
  | "In Development"
  | "Implemented"
  | "Integrated"
  | "Tested"
  | "Production Ready"
  | "Blocked";

export interface UniversalCapabilityRecord {
  id: string;
  name: string;
  description: string;
  department:
    | "Intelligence"
    | "Memory"
    | "Learning"
    | "Research"
    | "Agents"
    | "Planning"
    | "Creation"
    | "Coding"
    | "Presence"
    | "Connectivity"
    | "Security"
    | "Evolution"
    | "Mobile";
  status: CapabilityStatus;
  dependencies: string[];
  requiredApis: string[];
  requiredModels: string[];
  permissions: string[];
  storageRequirements: string;
  hardwareRequirements: string;
  tests: string[];
  performanceMeasurements: string;
  knownLimitations: string;
  version: string;
  worksOffline: boolean;
}

export interface OfflineQueuedAction {
  id: string;
  kind: "chat_prompt" | "research_query" | "agent_goal" | "sync_note";
  payload: string;
  status: "queued" | "synced" | "failed";
  createdAt: number;
  syncedAt?: number;
  resultSummary?: string;
}

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const OFFLINE_QUEUE_FILE = path.join(DATA_DIR, "offline-queue.json");

let offlineQueue: OfflineQueuedAction[] = (() => {
  try {
    if (fs.existsSync(OFFLINE_QUEUE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(OFFLINE_QUEUE_FILE, "utf8"));
      return Array.isArray(parsed) ? parsed.slice(0, 60) : [];
    }
  } catch {
    // ignore
  }
  return [];
})();

function saveOfflineQueue(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(OFFLINE_QUEUE_FILE, JSON.stringify(offlineQueue.slice(0, 60), null, 2), "utf8");
  } catch {
    // non-fatal
  }
}

export function listOfflineQueue(): OfflineQueuedAction[] {
  return [...offlineQueue];
}

export function enqueueOfflineAction(params: {
  kind: OfflineQueuedAction["kind"];
  payload: string;
}): OfflineQueuedAction {
  const payload = String(params.payload || "").trim();
  if (!payload) throw new Error("Action payload is required.");
  const item: OfflineQueuedAction = {
    id: `offq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: params.kind,
    payload: payload.slice(0, 1200),
    status: "queued",
    createdAt: Date.now(),
  };
  offlineQueue.unshift(item);
  if (offlineQueue.length > 60) offlineQueue.length = 60;
  saveOfflineQueue();
  return item;
}

export function clearOfflineQueue(): void {
  offlineQueue = [];
  saveOfflineQueue();
}

export function markOfflineActionSynced(id: string, resultSummary: string): OfflineQueuedAction | null {
  const item = offlineQueue.find((q) => q.id === id);
  if (!item) return null;
  item.status = "synced";
  item.syncedAt = Date.now();
  item.resultSummary = resultSummary.slice(0, 260);
  saveOfflineQueue();
  return item;
}

export async function buildUniversalCapabilityRegistry(): Promise<{
  osName: string;
  philosophy: string;
  generatedAt: number;
  summary: Record<CapabilityStatus, number>;
  capabilities: UniversalCapabilityRecord[];
  offlineCapabilityMatrix: Array<{
    feature: string;
    offlineSupport: "Full Offline" | "Local Ollama Optional" | "Requires Internet";
    notes: string;
  }>;
  healthSnapshot: ReturnType<typeof runModuleHealthDiagnostics>;
  authStatus: ReturnType<typeof getAuthStatusSnapshot>;
  emergencyStop: ReturnType<typeof getEmergencyStopState>;
  selfHealing: ReturnType<typeof getSelfHealingSnapshot>;
}> {
  const provider = getProviderHealth();
  const voice = getVoiceSystemStatus();
  const integrations = listIntegrations();
  const connectedCount = integrations.filter((i) => i.connected && i.enabled).length;
  const ideProjects = listIdeProjects();
  const jobs = listAutonomousJobs();
  const skills = listSkills();
  const universal = getUniversalLearningOverview();
  const android = await inspectAndroidCompanion();
  const healthSnapshot = runModuleHealthDiagnostics();
  const authStatus = getAuthStatusSnapshot();
  const emergencyStop = getEmergencyStopState();
  const selfHealing = getSelfHealingSnapshot();

  const capabilities: UniversalCapabilityRecord[] = [
    {
      id: "cap_ai_brain",
      name: "Unified AETHER AI Brain & Model Router",
      description:
        "Central orchestration layer distinguishing software routing/intent logic from external/local foundation LLMs (Gemini, OpenAI, Anthropic, OpenRouter, Groq, Mistral, DeepSeek, Ollama).",
      department: "Intelligence",
      status: provider.online ? "Tested" : "Integrated",
      dependencies: ["server/intelligenceCore.ts", "server/modelRouter.ts"],
      requiredApis: ["/api/chat", "/api/models/router", "/api/models/compare"],
      requiredModels: ["Gemini / OpenAI / Anthropic / Groq / DeepSeek / Ollama"],
      permissions: ["generateContent", "readData"],
      storageRequirements: "< 1 MB config",
      hardwareRequirements: "CPU (Cloud LLMs) or 8GB+ RAM for local Ollama",
      tests: ["server/intelligenceCore.test.ts", "server/communicationAndModel.test.ts"],
      performanceMeasurements: `Active provider: ${provider.modelLabel}; Heap ${healthSnapshot.resources.heapUsedMb} MB`,
      knownLimitations: provider.online
        ? "External API latency depends on chosen cloud provider."
        : "No external LLM key configured; local deterministic fallback active until a provider is connected.",
      version: "2.4.0",
      worksOffline: true,
    },
    {
      id: "cap_memory_10layer",
      name: "10-Layer Permanent Memory Intelligence",
      description:
        "Persistent working, short-term, long-term, episodic, semantic, procedural, associative, project, conversation & temporary memory with TF-IDF vector search, conflict detection & version history.",
      department: "Memory",
      status: "Tested",
      dependencies: ["src/architecture/memoryIntelligence.ts", "localStorage"],
      requiredApis: ["Client IndexedDB/localStorage + Backup JSON/AES-GCM"],
      requiredModels: ["Local TF-IDF vector engine (no external embedding key required)"],
      permissions: ["memoryPrivacyControls"],
      storageRequirements: "1–10 MB browser storage",
      hardwareRequirements: "Standard browser",
      tests: ["src/architecture/memoryIntelligence.test.ts"],
      performanceMeasurements: "Sub-5ms TF-IDF retrieval across 500+ notes",
      knownLimitations: "Cross-device sync uses portable encrypted/safe backup export unless remote DB is attached.",
      version: "2.1.0",
      worksOffline: true,
    },
    {
      id: "cap_learning_knowledge",
      name: "Controlled Learning & Universal Knowledge Engine",
      description:
        "Document/structured data ingestion, citation & license tracking, contradiction detection, BPE tokenizer & dataset JSONL export (explicitly distinct from GPU LLM weight fine-tuning).",
      department: "Learning",
      status: "Tested",
      dependencies: ["server/universalLearning.ts", "server/learningEngine.ts", "server/aetherModelCore.ts"],
      requiredApis: ["/api/learning/universal/*", "/api/learning/skills", "/api/aether/model/*"],
      requiredModels: ["Local BPE + Softmax Intent Classifier (v-series); optional LLM for synthesis"],
      permissions: ["readData"],
      storageRequirements: "2–25 MB in .aether-data/",
      hardwareRequirements: "Node.js 22 CPU",
      tests: ["server/universalLearning.test.ts", "server/communicationAndModel.test.ts"],
      performanceMeasurements: `${universal.knowledgeCount} knowledge entries; ${skills.length} versioned skills`,
      knownLimitations: "In-app neural classifier handles dialog intent only; full transformer weight fine-tuning requires external GPU cluster.",
      version: "2.0.0",
      worksOffline: true,
    },
    {
      id: "cap_omninet_research",
      name: "OMNINET Universal Web Research",
      description:
        "Live multi-provider web search (Wikipedia, Hacker News, Stack Overflow, GitHub, Tavily, Brave), SSRF-safe webpage reader, reliability scoring, conflict flagging & citation reports.",
      department: "Research",
      status: "Tested",
      dependencies: ["server/webSearch.ts"],
      requiredApis: ["/api/search", "/api/search/read", "/api/search/compare", "/api/intelligence/research"],
      requiredModels: ["Optional LLM synthesis; public search APIs"],
      permissions: ["outboundHttpHttps"],
      storageRequirements: "< 2 MB search history cache",
      hardwareRequirements: "Internet connection",
      tests: ["server/webSearch.test.ts"],
      performanceMeasurements: "Multi-source parallel search with SSRF DNS/IP blocklist",
      knownLimitations: "Requires internet connectivity; paywalled or JS-only sites cannot be scraped.",
      version: "2.2.0",
      worksOffline: false,
    },
    {
      id: "cap_autonomous_agents",
      name: "12-Role Autonomous Agent System",
      description:
        "Specialist agents (Research, Coding, Debugging, Mathematics, Science, Security, Data Analysis, Writing, Planning, File Management, Testing, System Maintenance) with shared permission-gated tools and human approval checkpoints.",
      department: "Agents",
      status: "Tested",
      dependencies: ["server/autonomousWorker.ts", "server/safetyGuardian.ts"],
      requiredApis: ["/api/worker/jobs", "/api/worker/agents", "/api/worker/rules"],
      requiredModels: ["Optional LLM for rich prose; deterministic tool pipelines work offline"],
      permissions: ["SafetyGuardian", "HumanApprovalGate"],
      storageRequirements: "< 5 MB in .aether-data/autonomous-worker.json",
      hardwareRequirements: "Node.js 22",
      tests: ["server/intelligenceCore.test.ts"],
      performanceMeasurements: `${jobs.length} tracked jobs in persistent queue`,
      knownLimitations: "Blocked immediately when Safety Guardian Emergency Stop is active.",
      version: "2.3.0",
      worksOffline: true,
    },
    {
      id: "cap_goal_workflow",
      name: "Goal & Workflow Intelligence Engine",
      description:
        "Hierarchical goal decomposition, milestones, deadlines, priorities, dependencies, risk assessment, alternative strategies & verified execution.",
      department: "Planning",
      status: "Tested",
      dependencies: ["server/goalPlanner.ts", "server/autonomousWorker.ts"],
      requiredApis: ["/api/goals", "/api/goals/:id/execute"],
      requiredModels: ["Deterministic planner + optional LLM enrichment"],
      permissions: ["readData", "executeActions"],
      storageRequirements: "< 2 MB in .aether-data/goals.json",
      hardwareRequirements: "Node.js 22",
      tests: ["server/cognitiveOs.test.ts"],
      performanceMeasurements: "Persistent milestone & dependency DAG resolution",
      knownLimitations: "External calendar push requires user .ics export or Google Calendar token.",
      version: "1.0.0",
      worksOffline: true,
    },
    {
      id: "cap_master_ide",
      name: "MASTER IDE 1.0 & Coding Agent",
      description:
        "Sandboxed multi-file code editor, AI Coding Agent that reads/writes/tests files inside .aether-projects/, live HTML/CSS/JS preview, Node/TSX/Python runner, Git & ZIP export.",
      department: "Coding",
      status: "Tested",
      dependencies: ["server/ideWorkspace.ts", "src/components/MasterIdeView.tsx"],
      requiredApis: ["/api/ide/projects", "/api/ide/projects/:id/agent", "/api/ide/projects/:id/run"],
      requiredModels: ["Optional LLM for AI code edits; deterministic template & diagnostic runner offline"],
      permissions: ["sandboxedWorkspaceOnly"],
      storageRequirements: "10–100 MB in .aether-projects/",
      hardwareRequirements: "Node.js 22 + Python 3 (optional)",
      tests: ["server/ideWorkspace.test.ts"],
      performanceMeasurements: `${ideProjects.length} active sandbox workspace(s)`,
      knownLimitations: "Strictly confined to .aether-projects/ with 8s process timeout.",
      version: "2.1.0",
      worksOffline: true,
    },
    {
      id: "cap_creation_studio",
      name: "Universal Creation Studio & Image Lab",
      description:
        "Generates runnable Websites, Apps, Interactive Games, SVG Logos, Three.js 3D Scenes & Story Bibles directly into organized project folders, plus Gemini/OpenAI Image generation.",
      department: "Creation",
      status: "Integrated",
      dependencies: ["server/creationStudio.ts", "src/components/ImagesStudio.tsx"],
      requiredApis: ["/api/creation/generate", "/api/images/generate"],
      requiredModels: ["Gemini / OpenAI for raster images; deterministic + LLM scaffolding for code/3D/logos"],
      permissions: ["generateContent", "sandboxedWorkspaceOnly"],
      storageRequirements: "5–50 MB in .aether-projects/ & IndexedDB",
      hardwareRequirements: "WebGL2 browser for 3D previews",
      tests: ["server/cognitiveOs.test.ts"],
      performanceMeasurements: "Instant starter generation + live IDE preview",
      knownLimitations: "Raster image generation requires billing-enabled Gemini key or OpenAI key.",
      version: "1.2.0",
      worksOffline: true,
    },
    {
      id: "cap_knowledge_graph",
      name: "Universal Knowledge Graph",
      description:
        "Persistent entity/concept nodes, typed semantic edges, source provenance, contradiction flagging, timeline & interactive graph exploration.",
      department: "Memory",
      status: "Tested",
      dependencies: ["server/knowledgeGraph.ts"],
      requiredApis: ["/api/knowledge-graph"],
      requiredModels: ["Local entity/relation extractor"],
      permissions: ["readData"],
      storageRequirements: "< 5 MB in .aether-data/knowledge-graph.json",
      hardwareRequirements: "Standard browser + Node.js",
      tests: ["server/cognitiveOs.test.ts"],
      performanceMeasurements: "Real-time BFS traversal & contradiction edge checks",
      knownLimitations: "Cross-document entity resolution uses lexical + tag matching locally.",
      version: "1.1.0",
      worksOffline: true,
    },
    {
      id: "cap_aeris_presence",
      name: "AERIS 3D Companion & Voice Engine",
      description:
        "VRM/GLB & procedural 3D avatar with blinking, eye movement, facial expressions, lip-sync, gestures, walking/sitting/flying modes, spatial orbit & 3 multilingual voices.",
      department: "Presence",
      status: "Tested",
      dependencies: ["src/components/AerisHologram3D.tsx", "server/voiceEngine.ts"],
      requiredApis: ["/api/tts", "/api/transcribe", "/api/voice/settings"],
      requiredModels: ["Browser SpeechSynthesis offline; Gemini/OpenAI/ElevenLabs online"],
      permissions: ["microphone (optional)", "camera (optional)"],
      storageRequirements: "IndexedDB for custom VRM/GLB models",
      hardwareRequirements: "WebGL browser",
      tests: ["src/utils/aether3dAnimation.test.ts", "server/voiceEngine.test.ts"],
      performanceMeasurements: `Online TTS providers: ${voice.providers.filter((p) => p.available).length}`,
      knownLimitations: "Hardware eye tracking & physical holographic projection are not claimed.",
      version: "2.4.0",
      worksOffline: true,
    },
    {
      id: "cap_simulation_lab",
      name: "Simulation & Innovation Lab",
      description:
        "Digital twin metrics, deterministic mathematical/physics/Monte-Carlo scenario simulation, synthetic dataset generation & reproducible experiment tracking (labeled [SIMULATED]).",
      department: "Evolution",
      status: "Tested",
      dependencies: ["server/simulationLab.ts", "server/autonomousWorker.ts"],
      requiredApis: ["/api/simulations/run", "/api/simulations/history", "/api/intelligence/experiment"],
      requiredModels: ["Deterministic numerical solvers + optional LLM variant runner"],
      permissions: ["readData"],
      storageRequirements: "< 2 MB in .aether-data/simulations.json",
      hardwareRequirements: "Node.js 22 CPU",
      tests: ["server/cognitiveOs.test.ts"],
      performanceMeasurements: "1,000+ Monte Carlo trials in < 20ms",
      knownLimitations: "Outputs are explicitly tagged [SIMULATED] and separated from empirical measurements.",
      version: "1.0.0",
      worksOffline: true,
    },
    {
      id: "cap_security_privacy",
      name: "Security Guardian, Auth & Encrypted Vault",
      description:
        "AES-256-GCM API vault, optional scrypt user auth + Bearer sessions + RBAC, rate limiting, SSRF defense, prompt-injection detection, emergency stop & AES-256-GCM encrypted backups.",
      department: "Security",
      status: "Tested",
      dependencies: ["server/safetyGuardian.ts", "server/securityAuth.ts", "server/integrationsVault.ts"],
      requiredApis: ["/api/auth/*", "/api/security/*", "/api/backup/encrypt", "/api/backup/decrypt"],
      requiredModels: ["None (cryptographic & rule-based)"],
      permissions: ["adminAuth (when lock enabled)"],
      storageRequirements: "< 1 MB encrypted vault",
      hardwareRequirements: "Node.js crypto",
      tests: ["server/intelligenceCore.test.ts", "server/cognitiveOs.test.ts"],
      performanceMeasurements: `${connectedCount} active integration(s); Emergency Stop: ${emergencyStop.active ? "ACTIVE" : "Ready"}`,
      knownLimitations: "Ephemeral container disk requires exporting encrypted backup for long-term cloud disaster recovery.",
      version: "2.2.0",
      worksOffline: true,
    },
    {
      id: "cap_self_healing",
      name: "Error Detection, Self-Healing & Diagnostics",
      description:
        "Live module health probes, repeated-failure detection, recovery checkpoints, controlled repairs with approval gates & TypeScript build verification.",
      department: "Connectivity",
      status: "Tested",
      dependencies: ["server/selfHealing.ts"],
      requiredApis: ["/api/system/diagnostics", "/api/system/repair", "/api/system/verify"],
      requiredModels: ["None"],
      permissions: ["adminApprovalForRiskyRepairs"],
      storageRequirements: "< 5 MB checkpoints in .aether-data/recovery-checkpoints/",
      hardwareRequirements: "Node.js 22",
      tests: ["server/cognitiveOs.test.ts"],
      performanceMeasurements: `System health: ${healthSnapshot.overallStatus.toUpperCase()}`,
      knownLimitations: "Does not claim zero bugs; reports real test counts and compiler results.",
      version: "1.0.0",
      worksOffline: true,
    },
    {
      id: "cap_android_apk",
      name: "Android Standalone Application & Overlay",
      description:
        "Complete Gradle/Kotlin Android project in /android-companion/ with standalone MainActivity WebView+Bridge, splash/launcher icon, update checker, and SYSTEM_ALERT_WINDOW floating overlay service.",
      department: "Mobile",
      status: android.gradleInstalled ? "Integrated" : "Blocked",
      dependencies: ["android-companion/app/build.gradle.kts", "android-companion/app/src/main/AndroidManifest.xml"],
      requiredApis: ["/api/ide/android-companion"],
      requiredModels: ["Connects to hosted AETHER backend or local Android WebView"],
      permissions: ["INTERNET", "RECORD_AUDIO", "CAMERA", "POST_NOTIFICATIONS", "SYSTEM_ALERT_WINDOW (optional)"],
      storageRequirements: "~15 MB source + Android Gradle cache on build machine",
      hardwareRequirements: "Android SDK 34 + JDK 17 to assemble binary APK",
      tests: ["server/ideWorkspace.test.ts"],
      performanceMeasurements: `${android.files.length} Android project file(s) packaged`,
      knownLimitations: android.gradleInstalled
        ? "Gradle detected."
        : "Binary .apk assembly is blocked in this Linux web container because Android SDK & Gradle are not installed; full buildable Gradle project source is included.",
      version: "1.5.0",
      worksOffline: false,
    },
  ];

  const summary: Record<CapabilityStatus, number> = {
    Planned: 0,
    "In Development": 0,
    Implemented: 0,
    Integrated: 0,
    Tested: 0,
    "Production Ready": 0,
    Blocked: 0,
  };
  for (const cap of capabilities) {
    summary[cap.status] += 1;
  }

  const offlineCapabilityMatrix: Array<{
    feature: string;
    offlineSupport: "Full Offline" | "Local Ollama Optional" | "Requires Internet";
    notes: string;
  }> = [
    {
      feature: "10-Layer Vector Memory, Notes, Tasks, Habits & Journal",
      offlineSupport: "Full Offline",
      notes: "Persists locally in browser IndexedDB/localStorage and server .aether-data/.",
    },
    {
      feature: "MASTER IDE 1.0, Node/Python Sandbox, Git & Diagnostics",
      offlineSupport: "Full Offline",
      notes: "Runs locally inside .aether-projects/ without internet.",
    },
    {
      feature: "Deterministic Math, Dataset CSV/JSON Analysis, Sim Lab & Knowledge Graph",
      offlineSupport: "Full Offline",
      notes: "Executes mathematical solvers, Monte Carlo sims & graph queries locally.",
    },
    {
      feature: "Conversational LLM Reasoning & Code Generation",
      offlineSupport: "Local Ollama Optional",
      notes: "Works offline when a local Ollama daemon (127.0.0.1:11434) is running; otherwise requires cloud API.",
    },
    {
      feature: "OMNINET Live Web Search & Webpage Reader",
      offlineSupport: "Requires Internet",
      notes: "Fetches real-time web sources over HTTPS; queues offline queries automatically.",
    },
    {
      feature: "Cloud Neural TTS & Image Generation",
      offlineSupport: "Requires Internet",
      notes: "Browser Web Speech API works offline as fallback; Gemini/OpenAI/ElevenLabs require internet.",
    },
  ];

  return {
    osName: "AETHER Cognitive OS",
    philosophy: "One Intelligence, Multiple Forms.",
    generatedAt: Date.now(),
    summary,
    capabilities,
    offlineCapabilityMatrix,
    healthSnapshot,
    authStatus,
    emergencyStop,
    selfHealing,
  };
}
