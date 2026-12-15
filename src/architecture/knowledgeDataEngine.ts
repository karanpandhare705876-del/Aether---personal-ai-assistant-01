import {
  AetherMemoryPreferences,
  ChatConversation,
  ChatProject,
  DataSummaryReport,
  DeviceNodeSpec,
  FutureArchitectureSpec,
  KnowledgeGraphEdge,
  LibraryItem,
} from "../types/aether";

export interface PillarSpec {
  id: "INTELLIGENCE" | "MEMORY" | "AGENCY" | "CREATION" | "PRESENCE";
  title: string;
  engines: string[];
  summary: string;
}

export const AETHER_5_PILLARS: PillarSpec[] = [
  {
    id: "INTELLIGENCE",
    title: "1. Intelligence Pillar",
    engines: [
      "Reasoning & Decomposition Engine",
      "Self-Verification & Uncertainty Gate",
      "Collective Multi-Perspective Synthesizer",
      "Controlled Learning & Skill Evolution",
    ],
    summary: "Deep multi-layer thinking, contradiction detection, confidence scoring, and adaptive skill evolution.",
  },
  {
    id: "MEMORY",
    title: "2. Memory Pillar",
    engines: [
      "10-Layer Memory Hierarchy",
      "TF-IDF Semantic Vector Retrieval",
      "Personal Knowledge Graph",
      "Safe Backup, Export & Context Budgeter",
    ],
    summary: "Stores and links working, short-term, long-term, episodic, semantic, procedural, associative, project, conversation, and temporary memories.",
  },
  {
    id: "AGENCY",
    title: "3. Agency Pillar",
    engines: [
      "8-Role Autonomous Agent Worker",
      "Workflow & Task Automation Engine",
      "Live Web Research Engine",
      "Safety Guardian & Permission Gate",
    ],
    summary: "Executes step-decomposed background goals across 8 specialized roles with human confirmation gates.",
  },
  {
    id: "CREATION",
    title: "4. Creation Pillar",
    engines: [
      "MASTER IDE 1.0 Sandbox Workspace",
      "AI Model Router & Ollama Local Bridge",
      "Data & CSV/JSON Analytics Engine",
      "Multimodal Image & Vision Studio",
    ],
    summary: "Builds, edits, previews, tests, versions, and packages full software projects and data analyses.",
  },
  {
    id: "PRESENCE",
    title: "5. Presence Pillar",
    engines: [
      "Unified AETHER & AERIS Companion Surface",
      "Voice & Character Profiles (MIKASA, HINATA, ITACHI)",
      "AETHER Energy Core & Spatial Stage",
      "Personal Assistant Schedules & Device Registry",
    ],
    summary: "Single unified conversational companion backed by AETHER CORE with real-time lip-synced voice & spatial controls.",
  },
];

export const AETHER_10_STEP_CYCLE: Array<{ step: string; description: string }> = [
  { step: "UNDERSTAND", description: "Parse user intent, language (EN/HI), attachments, and constraints." },
  { step: "THINK", description: "Select reasoning depth (minimal, balanced, deep) and cognitive layers." },
  { step: "QUESTION", description: "Identify missing prerequisites, ambiguities, or hidden edge cases." },
  { step: "RESEARCH", description: "Query live web sources and semantic memory/project files when needed." },
  { step: "VERIFY", description: "Evaluate domain reliability, conflicts, and Safety Guardian gates." },
  { step: "PLAN", description: "Decompose tasks and rank multi-option trade-offs before execution." },
  { step: "EXECUTE", description: "Route through selected AI model (Cloud or Ollama) or sandbox tools." },
  { step: "EVALUATE", description: "Assign confidence score, distinguish facts from assumptions." },
  { step: "REMEMBER", description: "Extract salient insights into the 10-layer persistent memory store." },
  { step: "IMPROVE", description: "Record feedback preferences and skill versions without fake weight retraining." },
];

export interface CoreModularSystemSpec {
  id: string;
  pillar: PillarSpec["id"];
  name: string;
  layer: string;
  status: "Active" | "Browser-Supported" | "Optional Native";
  description: string;
}

export const AETHER_20_MODULAR_SYSTEMS: CoreModularSystemSpec[] = [
  {
    id: "reasoning_engine",
    pillar: "INTELLIGENCE",
    name: "1. Reasoning & Decomposition Engine",
    layer: "Intelligence Core",
    status: "Active",
    description: "Dynamic thinking depth, scenario simulation, and assumption-vs-fact gating.",
  },
  {
    id: "verification_engine",
    pillar: "INTELLIGENCE",
    name: "2. Verification & Confidence Engine",
    layer: "Intelligence Core",
    status: "Active",
    description: "Computes explicit confidence scores, source reliability, and uncertainty notes.",
  },
  {
    id: "collective_engine",
    pillar: "INTELLIGENCE",
    name: "3. Collective Multi-Agent Synthesizer",
    layer: "Intelligence Core",
    status: "Active",
    description: "Synthesizes Research, Reasoning, Planning, and Verification perspectives.",
  },
  {
    id: "learning_engine",
    pillar: "INTELLIGENCE",
    name: "4. Controlled Learning & Skill Engine",
    layer: "Learning Core",
    status: "Active",
    description: "Skill library with versioning/rollback and repeatable accuracy benchmarks.",
  },
  {
    id: "memory_10layer",
    pillar: "MEMORY",
    name: "5. 10-Layer Memory Hierarchy",
    layer: "Memory Core",
    status: "Active",
    description: "Working, Short-Term, Long-Term, Episodic, Semantic, Procedural, Associative, Project, Conversation & Temporary tiers.",
  },
  {
    id: "vector_retrieval",
    pillar: "MEMORY",
    name: "6. TF-IDF Vector Retrieval",
    layer: "Memory Core",
    status: "Active",
    description: "Ranks stored memories and project files using cosine token similarity.",
  },
  {
    id: "knowledge_graph",
    pillar: "MEMORY",
    name: "7. Personal Knowledge Graph",
    layer: "Knowledge Core",
    status: "Active",
    description: "Maps shared topics connecting Library assets, Chats, Projects & Memories.",
  },
  {
    id: "backup_system",
    pillar: "MEMORY",
    name: "8. Safe Backup & Context Manager",
    layer: "Data Control Center",
    status: "Active",
    description: "Portable JSON export/restore with zero secrets included and TTL pruning.",
  },
  {
    id: "autonomous_worker",
    pillar: "AGENCY",
    name: "9. 8-Role Autonomous Agent Worker",
    layer: "Agency Core",
    status: "Active",
    description: "Executes queued goals across Research, Coding, Browser, File, Data, PM, Testing & Knowledge roles.",
  },
  {
    id: "automation_engine",
    pillar: "AGENCY",
    name: "10. Task & Workflow Automation",
    layer: "Agency Core",
    status: "Active",
    description: "Manage tasks, reminders/routines with .ics export, and scheduled workflows.",
  },
  {
    id: "research_engine",
    pillar: "AGENCY",
    name: "11. Live Web Research Core",
    layer: "Research Core",
    status: "Active",
    description: "Queries real web sources with cross-source conflict flagging and citations.",
  },
  {
    id: "security_core",
    pillar: "AGENCY",
    name: "12. Safety Guardian & AES Vault",
    layer: "Security Core",
    status: "Active",
    description: "AES-256-GCM credential vault, SSRF defense, log secret redaction & human approval gates.",
  },
  {
    id: "master_ide",
    pillar: "CREATION",
    name: "13. MASTER IDE 1.0 Sandbox",
    layer: "Creation Core",
    status: "Active",
    description: "Multi-file workspace, live web preview, sandbox execution, snapshots, Git & ZIP export.",
  },
  {
    id: "model_management",
    pillar: "CREATION",
    name: "14. Smart Model Router & Ollama",
    layer: "AI Gateway",
    status: "Active",
    description: "Auto-routing, manual lock, comparison matrix & local Ollama endpoint bridge.",
  },
  {
    id: "data_intelligence",
    pillar: "CREATION",
    name: "15. Data & Chart Intelligence",
    layer: "Analytics Core",
    status: "Active",
    description: "Parses CSV & JSON datasets with real min/max/avg stats and SVG distribution charts.",
  },
  {
    id: "vision_multimodal",
    pillar: "CREATION",
    name: "16. Vision, Screen & Image Studio",
    layer: "Perception & Creation",
    status: "Browser-Supported",
    description: "Analyzes uploaded files, photos, camera & screen captures, and generates imagery.",
  },
  {
    id: "aeris_companion",
    pillar: "PRESENCE",
    name: "17. Unified AERIS Interface",
    layer: "Presence Core",
    status: "Active",
    description: "Single clean conversational interface powered by AETHER CORE.",
  },
  {
    id: "voice_intelligence",
    pillar: "PRESENCE",
    name: "18. 3-Voice Speech (MIKASA/HINATA/ITACHI)",
    layer: "Voice Engine",
    status: "Active",
    description: "English + Hindi auto-detection and neural TTS with lip-synced 3D hologram.",
  },
  {
    id: "spatial_stage",
    pillar: "PRESENCE",
    name: "19. AETHER Plasma Core & Spatial Stage",
    layer: "Presence Core",
    status: "Active",
    description: "Interactive AETHER energy core & spatial stage responding to voice commands and audio amplitude.",
  },
  {
    id: "plugin_runtime",
    pillar: "PRESENCE",
    name: "20. Plugin Runtime & Device Registry",
    layer: "Ecosystem Core",
    status: "Active",
    description: "Permission-gated external integrations, Android overlay inspector & future contracts.",
  },
];

export const AETHER_15_MODULAR_SYSTEMS = AETHER_20_MODULAR_SYSTEMS;

export const AETHER_DEVICE_NODES: DeviceNodeSpec[] = [
  {
    id: "dev_browser",
    name: "Web & PWA Workspace",
    platform: "Browser",
    status: "Active in Browser",
    capabilities: ["Chat", "MASTER IDE 1.0", "Voice TTS", "Camera & Screen Vision", "3D Stage"],
    detail: "Primary interactive runtime executing live on port 3000.",
  },
  {
    id: "dev_ollama",
    name: "Local Ollama Daemon",
    platform: "Ollama",
    status: "Optional Endpoint",
    capabilities: ["Local LLM Inference", "Offline Coding", "Tag Discovery"],
    detail: "Connects to http://127.0.0.1:11434 when Ollama is running locally.",
  },
  {
    id: "dev_android",
    name: "Android System Overlay Companion",
    platform: "Android",
    status: "Source Included",
    capabilities: ["SYSTEM_ALERT_WINDOW", "Floating Overlay", "Foreground Service"],
    detail: "Kotlin source files in /android-companion/ ready for Android Studio build.",
  },
  {
    id: "dev_desktop",
    name: "Windows & Linux Shell Bridge",
    platform: "Linux",
    status: "Optional Endpoint",
    capabilities: ["Sandboxed Node/Python Exec", "Git CLI", "Local Filesystem Project Root"],
    detail: "Host runtime supports sandboxed execution confined strictly inside .aether-projects/.",
  },
  {
    id: "dev_cloud",
    name: "Cloud APIs & Vault",
    platform: "Cloud",
    status: "Optional Endpoint",
    capabilities: ["Gemini", "OpenAI", "Anthropic", "GitHub", "Tavily/Brave"],
    detail: "AES-256-GCM server vault manages optional cloud credentials.",
  },
  {
    id: "dev_iot",
    name: "IoT & Robotics Hardware Bridge",
    platform: "IoT",
    status: "Future Contract",
    capabilities: ["Telemetry Contract", "Safety Stop Gate", "MQTT/Serial Adapter"],
    detail: "Typed architecture contract ready; requires physical hardware driver outside browser.",
  },
];

export const AETHER_FUTURE_ARCHITECTURES: FutureArchitectureSpec[] = [
  {
    id: "fut_world_model",
    name: "Predictive World Model",
    domain: "Simulation & Forecasting",
    status: "ARCHITECTURE READY",
    contractSummary: "Typed scenario-simulation hooks integrated with Reasoning Trace and Autonomous Worker step validation.",
  },
  {
    id: "fut_spatial",
    name: "Spatial Intelligence & AR Mapping",
    domain: "3D & Spatial Computing",
    status: "IMPLEMENTED",
    contractSummary: "Live spatial orbit, zoom, follow-pointer, and voice-command positioning stage.",
  },
  {
    id: "fut_robotics_iot",
    name: "Robotics & IoT Hardware Bridge",
    domain: "Physical Actuation",
    status: "BLOCKED BY EXTERNAL REQUIREMENT",
    contractSummary: "Safety Guardian pre-action approval schema ready for physical device commands.",
    externalRequirement: "Requires physical IoT/robotics hardware gateway & local network driver.",
  },
  {
    id: "fut_wearables",
    name: "Wearables & Ambient Audio Companion",
    domain: "Mobile & Edge Hardware",
    status: "PLANNED",
    contractSummary: "Low-latency TTS & voice command protocol designed for hands-free mobile/wearable clients.",
    externalRequirement: "Requires companion BLE/mobile native build outside web sandbox.",
  },
  {
    id: "fut_offline_edge",
    name: "Offline Edge Inference (Ollama)",
    domain: "Local Compute",
    status: "IMPLEMENTED",
    contractSummary: "Dedicated localhost validator, live /api/tags discovery, and OpenAI-compatible streaming client.",
  },
  {
    id: "fut_federated",
    name: "Encrypted Federated Cross-Device Sync",
    domain: "Distributed State",
    status: "ARCHITECTURE READY",
    contractSummary: "Zero-secret portable JSON schema + AES-256-GCM vault pattern ready for remote cloud DB sync.",
    externalRequirement: "Requires user-hosted remote sync database (e.g. Firebase/Postgres) for multi-device push.",
  },
];

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function analyzeDatasetContent(
  text: string,
  filename = ""
): DataSummaryReport | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const isJsonLikely =
    filename.toLowerCase().endsWith(".json") ||
    trimmed.startsWith("[") ||
    trimmed.startsWith("{");

  if (isJsonLikely) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const rowsArray = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === "object"
        ? [parsed]
        : [];
      const objectRows = rowsArray.filter(
        (r): r is Record<string, unknown> => Boolean(r) && typeof r === "object" && !Array.isArray(r)
      );
      if (objectRows.length > 0) {
        const colSet = new Set<string>();
        for (const row of objectRows.slice(0, 50)) {
          Object.keys(row).forEach((k) => colSet.add(k));
        }
        const columns = [...colSet];
        let nullCount = 0;
        const numericColumns: DataSummaryReport["numericColumns"] = [];
        for (const col of columns) {
          const nums: number[] = [];
          for (const row of objectRows) {
            const val = row[col];
            if (val === null || val === undefined || val === "") {
              nullCount++;
            } else if (typeof val === "number" && Number.isFinite(val)) {
              nums.push(val);
            }
          }
          if (nums.length > 0) {
            const sum = nums.reduce((a, b) => a + b, 0);
            numericColumns.push({
              name: col,
              min: Math.min(...nums),
              max: Math.max(...nums),
              avg: Number((sum / nums.length).toFixed(3)),
            });
          }
        }
        const previewRows = objectRows.slice(0, 5).map((r) =>
          columns.map((c) => {
            const v = r[c];
            return v === undefined || v === null ? "" : String(v).slice(0, 40);
          })
        );
        const firstCol = columns[0];
        const distMap = new Map<string, number>();
        if (firstCol) {
          for (const row of objectRows.slice(0, 200)) {
            const key = String(row[firstCol] ?? "empty").slice(0, 18);
            distMap.set(key, (distMap.get(key) ?? 0) + 1);
          }
        }
        const distribution = [...distMap.entries()]
          .slice(0, 8)
          .map(([label, count]) => ({ label, count }));
        return {
          format: "json",
          rows: objectRows.length,
          columns,
          numericColumns,
          nullCount,
          previewRows,
          distribution,
        };
      }
    } catch {
      // Fall back to CSV/text check
    }
  }

  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (
    lines.length >= 2 &&
    (filename.toLowerCase().endsWith(".csv") || lines[0].includes(","))
  ) {
    const header = parseCsvLine(lines[0]);
    if (header.length >= 2) {
      const dataLines = lines.slice(1).map(parseCsvLine);
      let nullCount = 0;
      const numericColumns: DataSummaryReport["numericColumns"] = [];

      header.forEach((colName, colIdx) => {
        const nums: number[] = [];
        for (const row of dataLines) {
          const cell = row[colIdx] ?? "";
          if (!cell) {
            nullCount++;
          } else {
            const num = Number(cell);
            if (!Number.isNaN(num) && Number.isFinite(num)) {
              nums.push(num);
            }
          }
        }
        if (nums.length >= Math.max(1, Math.floor(dataLines.length * 0.5))) {
          const sum = nums.reduce((a, b) => a + b, 0);
          numericColumns.push({
            name: colName,
            min: Math.min(...nums),
            max: Math.max(...nums),
            avg: Number((sum / nums.length).toFixed(3)),
          });
        }
      });

      const distMap = new Map<string, number>();
      for (const row of dataLines.slice(0, 200)) {
        const key = (row[0] ?? "empty").slice(0, 18) || "empty";
        distMap.set(key, (distMap.get(key) ?? 0) + 1);
      }
      const distribution = [...distMap.entries()]
        .slice(0, 8)
        .map(([label, count]) => ({ label, count }));

      return {
        format: "csv",
        rows: dataLines.length,
        columns: header,
        numericColumns,
        nullCount,
        previewRows: dataLines.slice(0, 5),
        distribution,
      };
    }
  }

  const words = trimmed.split(/\s+/).length;
  return {
    format: "text",
    rows: lines.length,
    columns: [`${words} words`],
    numericColumns: [],
    nullCount: 0,
    previewRows: lines.slice(0, 4).map((l) => [l.slice(0, 90)]),
  };
}

const STOP_WORDS = new Set([
  "about",
  "after",
  "again",
  "build",
  "check",
  "could",
  "create",
  "every",
  "first",
  "from",
  "have",
  "hello",
  "help",
  "message",
  "notes",
  "please",
  "project",
  "should",
  "their",
  "there",
  "these",
  "thing",
  "think",
  "those",
  "using",
  "where",
  "which",
  "while",
  "would",
  "write",
  "conversation",
]);

function extractKeywords(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
  return [...new Set(words)].slice(0, 12);
}

export function buildKnowledgeGraph(params: {
  libraryItems: LibraryItem[];
  chatProjects: ChatProject[];
  conversations: ChatConversation[];
  memoryPrefs: AetherMemoryPreferences;
}): KnowledgeGraphEdge[] {
  const nodes: Array<{
    label: string;
    type: KnowledgeGraphEdge["sourceType"];
    keywords: Set<string>;
  }> = [];

  for (const item of params.libraryItems.slice(0, 25)) {
    nodes.push({
      label: item.name,
      type: "Library",
      keywords: new Set(
        extractKeywords(`${item.name} ${item.collection ?? ""} ${item.textContent?.slice(0, 400) ?? ""}`)
      ),
    });
  }
  for (const proj of params.chatProjects.slice(0, 20)) {
    nodes.push({
      label: proj.name,
      type: "Project",
      keywords: new Set(extractKeywords(`${proj.name} ${proj.description} ${proj.instructions}`)),
    });
  }
  for (const conv of params.conversations.slice(0, 25)) {
    const sample = conv.messages.slice(0, 4).map((m) => m.content).join(" ");
    nodes.push({
      label: conv.title,
      type: "Conversation",
      keywords: new Set(extractKeywords(`${conv.title} ${sample.slice(0, 400)}`)),
    });
  }
  if (params.memoryPrefs.notes.length > 0) {
    nodes.push({
      label: "Long-Term Memory",
      type: "Memory",
      keywords: new Set(extractKeywords(params.memoryPrefs.notes.join(" "))),
    });
  }

  const edges: KnowledgeGraphEdge[] = [];
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      if (a.type === b.type && a.label === b.label) continue;
      for (const kw of a.keywords) {
        if (b.keywords.has(kw)) {
          edges.push({
            sourceLabel: a.label,
            sourceType: a.type,
            targetLabel: b.label,
            sharedTag: kw,
          });
          if (edges.length >= 36) return edges;
          break;
        }
      }
    }
  }
  return edges;
}
