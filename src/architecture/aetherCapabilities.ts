import {
  AetherMemoryPreferences,
  ChatConversation,
  ChatFeedbackEntry,
  ChatProject,
  LibraryItem,
  ReminderRoutineItem,
  SubsystemTrackerItem,
  TaskManagerItem,
  UserProfileState,
  VoiceSettingsState,
} from "../types/aether";
import {
  reconstructMemoryContext,
  syncEntriesWithNotes,
} from "./memoryIntelligence";

export interface FutureCapabilitySpec {
  id: string;
  name: string;
  engine: string;
  status: "Active" | "Browser-Supported" | "Requires Native/External";
  description: string;
}

export const AETHER_FUTURE_CAPABILITIES: FutureCapabilitySpec[] = [
  {
    id: "desktop_companion",
    name: "Desktop Companion App",
    engine: "Agent Engine",
    status: "Requires Native/External",
    description: "Floating desktop shell packaging web workspace in Electron/Tauri.",
  },
  {
    id: "mobile_companion",
    name: "Mobile Companion (Android Overlay)",
    engine: "Voice Intelligence Engine",
    status: "Requires Native/External",
    description: "Kotlin SYSTEM_ALERT_WINDOW service included in /android-companion/.",
  },
  {
    id: "live_vision",
    name: "Live Camera Vision",
    engine: "Agent Engine",
    status: "Browser-Supported",
    description: "Real-time camera capture analyzed inside multimodal chat.",
  },
  {
    id: "screen_understanding",
    name: "Screen Understanding",
    engine: "Knowledge Engine",
    status: "Browser-Supported",
    description: "Browser getDisplayMedia frame capture attached directly to AI vision chat.",
  },
  {
    id: "personal_knowledge_base",
    name: "Personal Knowledge Base",
    engine: "Knowledge Engine",
    status: "Active",
    description: "Unified semantic search across Library files, Chat Projects, and Past Chats.",
  },
  {
    id: "autonomous_workflows",
    name: "Autonomous Workflows",
    engine: "Planning Engine",
    status: "Active",
    description: "Multi-step prompt workflows run on demand with live notifications.",
  },
  {
    id: "browser_agent",
    name: "Live Web Research Agent",
    engine: "Research Engine",
    status: "Active",
    description: "Real internet search & verified link synthesis without fake results.",
  },
  {
    id: "multi_agent_collaboration",
    name: "Unified Multi-Capability Orchestrator",
    engine: "Reasoning Engine",
    status: "Active",
    description: "Automatic routing across Reasoning, Research, Planning, Coding & Math.",
  },
  {
    id: "model_router",
    name: "Custom Model Router & Ollama",
    engine: "Model Management Engine",
    status: "Active",
    description: "Connect Gemini, OpenAI, Claude, Groq, OpenRouter, DeepSeek, Ollama & custom endpoints.",
  },
  {
    id: "master_ide",
    name: "MASTER IDE 1.0 Sandbox",
    engine: "Creation Engine",
    status: "Active",
    description: "Multi-file editor, live HTML preview, sandboxed Node/Python execution, Git & ZIP export.",
  },
  {
    id: "cloud_workspace",
    name: "Cloud & Portable Workspace Adapter",
    engine: "Memory Engine",
    status: "Active",
    description: "Local snapshot persistence plus safe portable workspace backup/restore.",
  },
  {
    id: "notifications",
    name: "Workspace Notifications",
    engine: "Personalization Engine",
    status: "Active",
    description: "Real-time workflow, voice, and system event feed.",
  },
  {
    id: "scheduled_tasks",
    name: "Scheduled Tasks & Reminders",
    engine: "Planning Engine",
    status: "Active",
    description: "Interval workflows, reminders, routines & downloadable .ics calendar schedules.",
  },
  {
    id: "data_analysis",
    name: "Data Analysis & Charting",
    engine: "Tool Execution Engine",
    status: "Active",
    description: "CSV, JSON, and spreadsheet document inspection with SVG charts.",
  },
  {
    id: "personal_dashboard",
    name: "Personal Intelligence Dashboard",
    engine: "Personalization Engine",
    status: "Active",
    description: "Visual AETHER plasma core stage with unified Chatbot & Voice launchpad.",
  },
  {
    id: "multilingual_voice",
    name: "Multilingual Voice & Character Profiles (AETHER, AERIS, LYRA, SERA & ORION)",
    engine: "Voice Intelligence Engine",
    status: "Active",
    description: "English + Hindi auto-detection and voice-reactive AETHER & AERIS stage.",
  },
  {
    id: "plugin_marketplace",
    name: "Plugins & Integrations Vault",
    engine: "Security & Permission Engine",
    status: "Active",
    description: "AES-256-GCM server vault with per-provider Read/Generate/Execute permissions.",
  },
  {
    id: "security_center",
    name: "Security & Privacy Center",
    engine: "Security & Permission Engine",
    status: "Active",
    description: "SSRF protection, memory privacy controls, and zero-key client bundle policy.",
  },
  {
    id: "backup_restore",
    name: "Safe Backup & Restore",
    engine: "Memory Engine",
    status: "Active",
    description: "Portable JSON export/import of chats, projects & preferences without keys.",
  },
];

export const AETHER_CAPABILITY_MODULES = AETHER_FUTURE_CAPABILITIES.map((c) => ({
  id: c.id,
  label: c.name,
  active: c.status !== "Requires Native/External",
}));

export interface KnowledgeMatch {
  sourceType: "Library" | "Project" | "Conversation";
  sourceId: string;
  title: string;
  snippet: string;
}

export function searchPersonalKnowledgeBase(params: {
  query: string;
  libraryItems: LibraryItem[];
  chatProjects: ChatProject[];
  conversations: ChatConversation[];
  excludeQueryEcho?: string;
}): KnowledgeMatch[] {
  const q = params.query.trim().toLowerCase();
  if (!q) return [];
  const echoNorm = (params.excludeQueryEcho ?? q).trim().toLowerCase().replace(/[^a-z0-9\u0900-\u097F]+/g, " ").trim();
  const matches: KnowledgeMatch[] = [];

  for (const item of params.libraryItems) {
    const hay = `${item.name}\n${item.textContent ?? ""}\n${item.prompt ?? ""}`.toLowerCase();
    if (hay.includes(q)) {
      matches.push({
        sourceType: "Library",
        sourceId: item.id,
        title: item.name,
        snippet: (item.textContent || item.prompt || item.mimeType).slice(0, 180),
      });
    }
  }

  for (const proj of params.chatProjects) {
    const fileMatch = proj.files.find(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        (f.textContent ?? "").toLowerCase().includes(q)
    );
    if (
      proj.name.toLowerCase().includes(q) ||
      proj.instructions.toLowerCase().includes(q) ||
      fileMatch
    ) {
      matches.push({
        sourceType: "Project",
        sourceId: proj.id,
        title: fileMatch ? `${proj.name} / ${fileMatch.name}` : proj.name,
        snippet: (fileMatch?.textContent || proj.instructions || proj.description).slice(0, 180),
      });
    }
  }

  for (const conv of params.conversations) {
    const msg = conv.messages.find((m) => {
      if (m.role !== "assistant") return false;
      const content = m.content.trim().toLowerCase();
      if (content.length < 36) return false;
      const norm = content.replace(/[^a-z0-9\u0900-\u097F]+/g, " ").trim();
      if (echoNorm && (norm === echoNorm || norm.length <= echoNorm.length + 12)) return false;
      return content.includes(q);
    });
    if (msg) {
      matches.push({
        sourceType: "Conversation",
        sourceId: conv.id,
        title: conv.title,
        snippet: msg.content.slice(0, 180),
      });
    }
  }

  return matches.slice(0, 24);
}

const MEMORY_STORAGE_KEY = "aether-memory-prefs-v1";
const REMINDERS_STORAGE_KEY = "aether-reminders-v1";

export const aetherMemoryStore = {
  load(): AetherMemoryPreferences {
    try {
      const raw = localStorage.getItem(MEMORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AetherMemoryPreferences>;
        const base: AetherMemoryPreferences = {
          enabled: parsed.enabled ?? true,
          autoLearn: parsed.autoLearn ?? true,
          notes: Array.isArray(parsed.notes) ? parsed.notes : [],
          entries: Array.isArray(parsed.entries) ? parsed.entries : undefined,
          customBehavior:
            typeof parsed.customBehavior === "string"
              ? parsed.customBehavior
              : "",
        };
        return {
          ...base,
          entries: syncEntriesWithNotes(base),
        };
      }
    } catch {
      // Ignore storage error
    }
    return { enabled: true, autoLearn: true, notes: [], entries: [], customBehavior: "" };
  },

  save(prefs: AetherMemoryPreferences): void {
    try {
      const synced = syncEntriesWithNotes(prefs);
      const syncedNotes = synced.map((e) => e.content);
      localStorage.setItem(
        MEMORY_STORAGE_KEY,
        JSON.stringify({
          ...prefs,
          notes: prefs.notes.length > 0 ? prefs.notes : syncedNotes,
          entries: synced,
        })
      );
    } catch {
      // Ignore storage error
    }
  },

  extractMemoryCandidate(userMessage: string): string | null {
    const trimmed = userMessage.trim();
    if (trimmed.length < 8 || trimmed.length > 220) return null;

    const explicitMatch = trimmed.match(
      /^(?:remember(?:\s+that)?|please\s+remember(?:\s+that)?|note\s+that)[:,\s]+(.+)$/i
    );
    if (explicitMatch && explicitMatch[1].trim().length >= 5) {
      return explicitMatch[1].trim().replace(/[.]+$/, "");
    }

    const identityMatch = trimmed.match(
      /\b(?:my name is|call me|i am a|i work as|i usually use|i prefer|my favorite (?:\w+) is)\s+([^.!?\n]{3,90})/i
    );
    if (identityMatch) {
      const phrase = identityMatch[0].trim();
      return phrase.charAt(0).toUpperCase() + phrase.slice(1);
    }

    return null;
  },

  buildPromptContext(
    prefs: AetherMemoryPreferences,
    activeProject?: ChatProject | null,
    query?: string
  ): string {
    return reconstructMemoryContext({
      prefs,
      activeProject,
      query,
      maxChars: 7500,
    });
  },
};

export const aetherReminderStore = {
  load(): ReminderRoutineItem[] {
    try {
      const raw = localStorage.getItem(REMINDERS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as ReminderRoutineItem[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },
  save(items: ReminderRoutineItem[]): void {
    try {
      localStorage.setItem(REMINDERS_STORAGE_KEY, JSON.stringify(items.slice(0, 60)));
    } catch {
      // Ignore storage error
    }
  },
};

function formatIcsDate(ts: number): string {
  const d = new Date(ts);
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function buildRemindersIcsContent(items: ReminderRoutineItem[]): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AETHER//Personal Assistant//EN",
  ];
  for (const item of items) {
    const dt = item.dueAt ?? item.createdAt;
    const summary = item.title.replace(/[\r\n,;]/g, " ");
    lines.push(
      "BEGIN:VEVENT",
      `UID:${item.id}@aether.local`,
      `DTSTAMP:${formatIcsDate(Date.now())}`,
      `DTSTART:${formatIcsDate(dt)}`,
      `DTEND:${formatIcsDate(dt + 30 * 60_000)}`,
      `SUMMARY:[${item.kind.toUpperCase()}] ${summary}`,
      `DESCRIPTION:${(item.notes || item.cronLabel || "AETHER scheduled item").replace(/[\r\n]/g, " ")}`,
      "END:VEVENT"
    );
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

export function buildHonestSubsystemTracker(params: {
  hasOnlineModel: boolean;
  connectedIntegrationsCount: number;
  jobsCount: number;
  memoryCount: number;
  skillsCount?: number;
  ideProjectsCount?: number;
}): SubsystemTrackerItem[] {
  return [
    {
      id: "unified_identity_voices",
      name: "Unified AERIS & AETHER CORE + 3 Voices (LYRA, SERA, ORION)",
      domain: "Presence & Voice",
      status: "FULLY VERIFIED",
      detail: "Single unified intelligence and UI surface with 3 neural/browser voices and clean ChatGPT-style messaging.",
    },
    {
      id: "cycle_reasoning",
      name: "10-Step Cognitive Cycle & Multi-Layer Reasoning",
      domain: "Intelligence Engine",
      status: params.hasOnlineModel ? "TESTED" : "IMPLEMENTED",
      detail: params.hasOnlineModel
        ? "Full 10-step trace, confidence scoring & deep reasoning active on connected LLM."
        : "Deterministic 10-step trace & analyzer active locally; connect cloud or Ollama model for full generative depth.",
    },
    {
      id: "memory_10layer",
      name: "10-Layer Vector Memory & Knowledge Graph",
      domain: "Memory Intelligence",
      status: "TESTED",
      detail: `${params.memoryCount} memories across 10 tiers with TF-IDF cosine search, TTL pruning, source tags & edit history.`,
    },
    {
      id: "master_ide",
      name: "MASTER IDE 1.0 Sandbox & Git/ZIP Studio",
      domain: "Creation Core",
      status: "TESTED",
      detail: `${params.ideProjectsCount ?? 1} sandboxed project(s) with multi-tab editing, live web preview, test runner & snapshots.`,
    },
    {
      id: "autonomous_worker",
      name: "8-Role Autonomous Agent Worker & Scheduler",
      domain: "Agency Core",
      status: "IMPLEMENTED",
      detail: `${params.jobsCount} tracked job(s) across Research, Coding, Browser, File, Data, PM, Testing & Knowledge roles.`,
    },
    {
      id: "ollama_router",
      name: "Smart Model Router & Local Ollama Bridge",
      domain: "AI Gateway",
      status: "IMPLEMENTED",
      detail: "Auto-router, manual lock, side-by-side comparison runner & localhost Ollama tag discovery.",
    },
    {
      id: "learning_skills",
      name: "Skill Library & Benchmark Runner",
      domain: "Learning Core",
      status: "IMPLEMENTED",
      detail: `${params.skillsCount ?? 3} versioned skill(s) with rollback plus repeatable reasoning & sandbox benchmarks.`,
    },
    {
      id: "security_guardian",
      name: "Safety Guardian, AES-256-GCM Vault & SSRF Guard",
      domain: "Security",
      status: "TESTED",
      detail: `${params.connectedIntegrationsCount} integration(s) managed securely on server with approval gates & redacted audit logs.`,
    },
    {
      id: "world_model_federated",
      name: "World Model & Federated Cross-Device Sync",
      domain: "Future Systems",
      status: "ARCHITECTURE READY",
      detail: "Typed scenario simulation contracts and zero-secret portable JSON sync ready for external DB push.",
    },
    {
      id: "android_native_apk",
      name: "Android System Overlay & Robotics/Wearables Hardware",
      domain: "Hardware & Native",
      status: "BLOCKED BY EXTERNAL REQUIREMENT",
      detail: "Android Kotlin overlay source included in /android-companion/; APK build & physical IoT/wearables require native SDK/hardware.",
    },
  ];
}

export interface AetherSafeBackupPayload {
  version: 1;
  exportedAt: number;
  note: string;
  memoryPrefs: AetherMemoryPreferences;
  voiceSettings: VoiceSettingsState;
  conversations: ChatConversation[];
  chatProjects: ChatProject[];
  workspaceProjects?: unknown[];
  userProfile?: UserProfileState;
  feedbackEntries?: ChatFeedbackEntry[];
  tasks?: TaskManagerItem[];
  libraryItems?: LibraryItem[];
  reminders?: ReminderRoutineItem[];
}

export {
  aetherFeedbackStore,
  aetherModelRouterStore,
  aetherProfileStore,
} from "./identityCore";
export { aetherTaskStore } from "./taskAutomationEngine";
export {
  AETHER_5_PILLARS,
  AETHER_10_STEP_CYCLE,
  AETHER_15_MODULAR_SYSTEMS,
  AETHER_20_MODULAR_SYSTEMS,
  AETHER_DEVICE_NODES,
  AETHER_FUTURE_ARCHITECTURES,
  analyzeDatasetContent,
  buildKnowledgeGraph,
} from "./knowledgeDataEngine";
