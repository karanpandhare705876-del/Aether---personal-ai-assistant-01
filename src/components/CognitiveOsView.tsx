import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  Database,
  FlaskConical,
  KeyRound,
  Lock,
  Network,
  OctagonAlert,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Shield,
  Target,
  Trash2,
  UserCheck,
  WifiOff,
  Wrench,
} from "lucide-react";
import {
  getAuthHeaders,
  getAuthToken,
  setAuthToken,
  subscribeAuthToken,
} from "../utils/apiClient";

export interface CognitiveOsViewProps {
  onSendPromptToChat?: (prompt: string) => void;
}

type CognitiveTabId =
  | "brain"
  | "registry"
  | "goals"
  | "graph"
  | "simulation"
  | "personal"
  | "security";

interface BrainMemoryRecord {
  id: string;
  category: "conversation" | "preference" | "project" | "learned_knowledge" | "task_history" | "instruction";
  content: string;
  tags: string[];
  source: string;
  confidence: number;
  verified: boolean;
  createdAt: number;
  updatedAt: number;
}

interface BrainStatusSnapshot {
  architecture: string;
  sharedAcross: string[];
  memoryCount: number;
  knowledgeCount: number;
  verifiedKnowledgeCount: number;
  domainsCount: number;
  graphNodes: number;
  graphEdges: number;
  provider?: { mode: string; online: boolean; activeProvider: string };
  honestConstraints?: {
    neuralWeightTraining: string;
    generativeFoundationLLM: string;
    softwareLearningAndMemory: string;
  };
}

interface CapabilityRecord {
  id: string;
  name: string;
  department: string;
  status: string;
  description: string;
  worksOffline: boolean;
  knownLimitations: string;
  performanceMeasurements: string;
}

interface GoalRecord {
  id: string;
  title: string;
  description: string;
  priority: "low" | "medium" | "high" | "critical";
  status: string;
  progressPct: number;
  milestones: Array<{
    id: string;
    title: string;
    agentRole: string;
    status: string;
    verificationNote?: string;
  }>;
  riskAssessment: {
    level: string;
    risks: string[];
    alternativeStrategies: string[];
  };
}

interface SpecialistRoleMeta {
  role: string;
  specialty?: string;
  summary?: string;
  tools?: string[];
  sharedTools?: string[];
  worksOffline?: boolean;
  enabled?: boolean;
}

interface KgNode {
  id: string;
  label: string;
  type: string;
  reliabilityScore: number;
}

interface KgEdge {
  id: string;
  sourceId: string;
  targetId: string;
  relation: string;
  confidence: number;
}

interface SimulationRunResult {
  id: string;
  kind: string;
  labelTag: "[SIMULATED]";
  simulated: true;
  title: string;
  methodologyNote: string;
  metrics: Record<string, number | string>;
  series: Array<{ x: number; y: number }>;
  createdAt: number;
}

export const CognitiveOsView: React.FC<CognitiveOsViewProps> = ({
  onSendPromptToChat,
}) => {
  const [activeTab, setActiveTab] = useState<CognitiveTabId>("brain");
  const [banner, setBanner] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [token, setToken] = useState<string | null>(() => getAuthToken());

  const [brainStatus, setBrainStatus] = useState<BrainStatusSnapshot | null>(null);
  const [brainMemories, setBrainMemories] = useState<BrainMemoryRecord[]>([]);
  const [brainCatFilter, setBrainCatFilter] = useState<string>("all");
  const [newMemContent, setNewMemContent] = useState("");
  const [newMemCategory, setNewMemCategory] = useState<BrainMemoryRecord["category"]>("preference");
  const [editingMemId, setEditingMemId] = useState<string | null>(null);
  const [editingMemText, setEditingMemText] = useState("");
  const [learnSubjectDraft, setLearnSubjectDraft] = useState("");
  const [learnBusy, setLearnBusy] = useState(false);

  useEffect(() => {
    return subscribeAuthToken(setToken);
  }, []);

  // 1. Registry & Offline state
  const [capabilities, setCapabilities] = useState<CapabilityRecord[]>([]);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [offlineMatrix, setOfflineMatrix] = useState<
    Array<{
      feature: string;
      offlineSupport: string;
      notes: string;
    }>
  >([]);
  const [offlineQueue, setOfflineQueue] = useState<
    Array<{ id: string; kind: string; payload: string; status: string; createdAt: number }>
  >([]);
  const [queueDraft, setQueueDraft] = useState("");

  // 2. Goals & 12 Agents state
  const [goals, setGoals] = useState<GoalRecord[]>([]);
  const [roles, setRoles] = useState<SpecialistRoleMeta[]>([]);
  const [goalTitle, setGoalTitle] = useState("");
  const [goalDescription, setGoalDescription] = useState("");
  const [goalPriority, setGoalPriority] = useState<"medium" | "high" | "critical">("high");
  const [agentGoal, setAgentGoal] = useState("");
  const [agentRole, setAgentRole] = useState("Research");
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // 3. Knowledge Graph state
  const [kgNodes, setKgNodes] = useState<KgNode[]>([]);
  const [kgEdges, setKgEdges] = useState<KgEdge[]>([]);
  const [kgContradictions, setKgContradictions] = useState<
    Array<{ subject: string; note: string }>
  >([]);
  const [kgExtractText, setKgExtractText] = useState(
    "AERIS uses Unified AI Brain. Unified AI Brain routes Ollama locally. AETHER protects MASTER IDE."
  );

  // 4. Simulation Lab state
  const [simKind, setSimKind] = useState<
    "physics_projectile" | "monte_carlo_risk" | "queue_load" | "growth_decay" | "synthetic_dataset"
  >("physics_projectile");
  const [simSeed, setSimSeed] = useState(42);
  const [simVelocity, setSimVelocity] = useState(45);
  const [simAngle, setSimAngle] = useState(45);
  const [simMeanReturn, setSimMeanReturn] = useState(8);
  const [simVol, setSimVol] = useState(14);
  const [simRuns, setSimRuns] = useState<SimulationRunResult[]>([]);

  // 5. Personal Intelligence & Translator
  const [personalOptIn, setPersonalOptIn] = useState(false);
  const [habits, setHabits] = useState<Array<{ id: string; name: string; streak: number }>>([]);
  const [decisions, setDecisions] = useState<Array<{ id: string; title: string; chosenOption: string; createdAt: number }>>([]);
  const [meetings, setMeetings] = useState<Array<{ id: string; title: string; summary: string; actionItems: string[] }>>([]);
  const [habitName, setHabitName] = useState("");
  const [decisionTitle, setDecisionTitle] = useState("");
  const [decisionChoice, setDecisionChoice] = useState("");
  const [meetingTitle, setMeetingTitle] = useState("");
  const [meetingTranscript, setMeetingTranscript] = useState("");
  const [translateText, setTranslateText] = useState("");
  const [targetLanguage, setTargetLanguage] = useState("Japanese");
  const [translationOut, setTranslationOut] = useState("");

  // 6. Self-Healing, Emergency Stop & Auth/Backups
  const [diagnostics, setDiagnostics] = useState<{
    overallStatus: string;
    checks: Array<{ module: string; status: string; detail: string }>;
    resources: { heapUsedMb: number; rssMb: number; uptimeSec: number; loadAvg1m: number };
  } | null>(null);
  const [verifyOutput, setVerifyOutput] = useState<string>("");
  const [emergencyStop, setEmergencyStop] = useState<{ active: boolean; reason?: string; toggledAt?: number }>({ active: false });
  const [promptToScan, setPromptToScan] = useState("");
  const [scanResult, setScanResult] = useState<{ detected: boolean; risk: string; signals: string[] } | null>(null);

  const [authStatus, setAuthStatus] = useState<{
    authRequired: boolean;
    hasUsers: boolean;
    activeSessionCount: number;
  } | null>(null);
  const [authUser, setAuthUser] = useState("");
  const [authPass, setAuthPass] = useState("");
  const [backupPassphrase, setBackupPassphrase] = useState("");
  const [encryptedEnvelopeText, setEncryptedEnvelopeText] = useState("");

  const notify = (kind: "ok" | "err", text: string) => {
    setBanner({ kind, text });
  };

  const loadTabData = useCallback(async (tab: CognitiveTabId) => {
    try {
      if (tab === "brain") {
        const [stResp, memResp] = await Promise.all([
          fetch("/api/brain/status"),
          fetch("/api/brain/memory"),
        ]);
        if (stResp.ok) {
          setBrainStatus(await stResp.json());
        }
        if (memResp.ok) {
          const m = await memResp.json();
          setBrainMemories(m.memories ?? []);
        }
      } else if (tab === "registry") {
        const [regResp, qResp] = await Promise.all([
          fetch("/api/cognitive-os/registry"),
          fetch("/api/offline/queue"),
        ]);
        if (regResp.ok) {
          const data = await regResp.json();
          setCapabilities(data.capabilities ?? []);
          setStatusCounts(data.summary ?? {});
          setOfflineMatrix(data.offlineCapabilityMatrix ?? []);
        }
        if (qResp.ok) {
          const q = await qResp.json();
          setOfflineQueue(q.queue ?? []);
        }
      } else if (tab === "goals") {
        const [gResp, rResp] = await Promise.all([
          fetch("/api/goals"),
          fetch("/api/worker/roles"),
        ]);
        if (gResp.ok) {
          const d = await gResp.json();
          setGoals(d.goals ?? []);
        }
        if (rResp.ok) {
          const r = await rResp.json();
          setRoles(r.roles ?? []);
        }
      } else if (tab === "graph") {
        const resp = await fetch("/api/knowledge-graph");
        if (resp.ok) {
          const d = await resp.json();
          setKgNodes(d.nodes ?? []);
          setKgEdges(d.edges ?? []);
          setKgContradictions(d.contradictions ?? []);
        }
      } else if (tab === "simulation") {
        const resp = await fetch("/api/simulations/history");
        if (resp.ok) {
          const d = await resp.json();
          setSimRuns(d.history ?? []);
        }
      } else if (tab === "personal") {
        const resp = await fetch("/api/personal/overview");
        if (resp.ok) {
          const d = await resp.json();
          setPersonalOptIn(Boolean(d.optInEnabled));
          setHabits(d.habits ?? []);
          setDecisions(d.decisions ?? []);
          setMeetings(d.meetings ?? []);
        }
      } else if (tab === "security") {
        const [diagResp, stopResp, authResp] = await Promise.all([
          fetch("/api/system/diagnostics"),
          fetch("/api/security/emergency-stop"),
          fetch("/api/auth/status"),
        ]);
        if (diagResp.ok) {
          const d = await diagResp.json();
          setDiagnostics(d.diagnostics ?? null);
        }
        if (stopResp.ok) setEmergencyStop(await stopResp.json());
        if (authResp.ok) setAuthStatus(await authResp.json());
      }
    } catch {
      notify("err", "Failed to load Cognitive OS telemetry.");
    }
  }, []);

  useEffect(() => {
    void loadTabData(activeTab);
  }, [activeTab, loadTabData]);

  const filteredCapabilities = capabilities.filter((c) =>
    statusFilter === "all" ? true : c.status === statusFilter
  );

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-black text-neutral-100">
      {/* Navigation Sub-bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800 bg-[#09090b] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "brain", label: "Brain & Memory", icon: Database },
              { id: "registry", label: "Cognitive OS & Offline", icon: BrainCircuit },
              { id: "goals", label: "Goals & 12 Agents", icon: Target },
              { id: "graph", label: "Knowledge Graph", icon: Network },
              { id: "simulation", label: "Simulation Lab", icon: FlaskConical },
              { id: "personal", label: "Personal & Translator", icon: UserCheck },
              { id: "security", label: "Self-Healing & Security", icon: Shield },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  active
                    ? "bg-sky-600 text-white"
                    : "border border-neutral-800 bg-black text-neutral-400 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void loadTabData(activeTab)}
          className="inline-flex items-center gap-1 rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-[11px] text-neutral-300 hover:text-white cursor-pointer"
        >
          <RefreshCw className="h-3 w-3" />
          <span>Refresh</span>
        </button>
      </div>

      {banner && (
        <div
          className={`border-b px-4 py-2 text-xs flex items-center justify-between ${
            banner.kind === "ok"
              ? "border-emerald-500/30 bg-emerald-950/25 text-emerald-200"
              : "border-rose-500/30 bg-rose-950/25 text-rose-200"
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
        <div className="mx-auto max-w-6xl space-y-6">
          {/* TAB 0: CENTRAL AETHER BRAIN MEMORY & AUTONOMOUS LEARNING */}
          {activeTab === "brain" && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-3.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-500">
                    Brain Memories
                  </div>
                  <div className="mt-1 text-xl font-semibold text-white">
                    {brainStatus?.memoryCount ?? brainMemories.length}
                  </div>
                </div>
                <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-3.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-500">
                    Knowledge DB
                  </div>
                  <div className="mt-1 text-xl font-semibold text-sky-300">
                    {brainStatus?.knowledgeCount ?? 0}
                  </div>
                </div>
                <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-3.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-500">
                    Domains / Graph Edges
                  </div>
                  <div className="mt-1 text-xl font-semibold text-emerald-300">
                    {brainStatus?.domainsCount ?? 0} / {brainStatus?.graphEdges ?? 0}
                  </div>
                </div>
                <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-3.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-500">
                    Generative Model
                  </div>
                  <div className="mt-1 text-xs font-semibold text-amber-200">
                    {brainStatus?.provider?.online
                      ? `Connected (${brainStatus.provider.activeProvider})`
                      : "Local Core (API optional)"}
                  </div>
                </div>
              </div>

              {brainStatus?.honestConstraints && (
                <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 space-y-1.5 text-xs text-neutral-300">
                  <div className="font-semibold text-white">
                    Unified AETHER Brain Architecture ({brainStatus.sharedAcross.join(" · ")})
                  </div>
                  <p className="text-neutral-400">
                    <span className="text-neutral-200 font-medium">Software Learning &amp; Memory:</span>{" "}
                    {brainStatus.honestConstraints.softwareLearningAndMemory}
                  </p>
                  <p className="text-neutral-400">
                    <span className="text-neutral-200 font-medium">Generative LLM:</span>{" "}
                    {brainStatus.honestConstraints.generativeFoundationLLM}
                  </p>
                  <p className="text-neutral-400">
                    <span className="text-neutral-200 font-medium">Neural Weight Training:</span>{" "}
                    {brainStatus.honestConstraints.neuralWeightTraining}
                  </p>
                </div>
              )}

              {/* Autonomous Learning Workflow Trigger */}
              <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <BookOpen className="h-4 w-4 text-sky-400" />
                  <span>Autonomous Subject Learning &amp; Sandbox Verification</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={learnSubjectDraft}
                    onChange={(e) => setLearnSubjectDraft(e.target.value)}
                    placeholder="Enter subject to learn & verify (e.g. 3D animation, Rust async)..."
                    className="flex-1 min-w-[220px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={learnBusy || !learnSubjectDraft.trim()}
                    onClick={async () => {
                      setLearnBusy(true);
                      try {
                        const resp = await fetch("/api/brain/learn", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ subject: learnSubjectDraft.trim() }),
                        });
                        const data = await resp.json();
                        if (!resp.ok) {
                          notify("err", data.error || "Learning workflow failed.");
                        } else {
                          notify("ok", data.outcome?.summaryNote || "Learned and verified!");
                          setLearnSubjectDraft("");
                          await loadTabData("brain");
                        }
                      } catch {
                        notify("err", "Network error while running learning workflow.");
                      } finally {
                        setLearnBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>{learnBusy ? "Learning & Testing..." : "Learn & Verify"}</span>
                  </button>
                </div>
              </div>

              {/* Persistent Brain Memory Inspector, Add, Edit & Delete */}
              <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Persistent Brain Memory (Inspect, Edit &amp; Delete)
                    </h3>
                    <p className="text-[11px] text-neutral-400">
                      Shared across Main Chatbot, AERIS 3D Hologram, AETHER Core Orb, and Voice.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={brainCatFilter}
                      onChange={(e) => setBrainCatFilter(e.target.value)}
                      aria-label="Filter brain memories by category"
                      className="rounded-lg border border-neutral-800 bg-black px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="all">All Categories ({brainMemories.length})</option>
                      <option value="preference">Preferences</option>
                      <option value="project">Projects</option>
                      <option value="learned_knowledge">Learned Knowledge</option>
                      <option value="instruction">Instructions</option>
                      <option value="conversation">Conversation</option>
                      <option value="task_history">Task History</option>
                    </select>
                    {brainMemories.length > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          const url =
                            brainCatFilter === "all"
                              ? "/api/brain/memory"
                              : `/api/brain/memory?category=${encodeURIComponent(brainCatFilter)}`;
                          const resp = await fetch(url, { method: "DELETE" });
                          if (resp.ok) {
                            notify("ok", "Cleared selected brain memories.");
                            await loadTabData("brain");
                          }
                        }}
                        className="rounded-lg border border-rose-500/40 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-950/30 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <select
                    value={newMemCategory}
                    onChange={(e) => setNewMemCategory(e.target.value as BrainMemoryRecord["category"])}
                    aria-label="New memory category"
                    className="rounded-xl border border-neutral-800 bg-black px-2.5 py-2 text-xs text-white"
                  >
                    <option value="preference">Preference</option>
                    <option value="project">Project</option>
                    <option value="instruction">Instruction</option>
                    <option value="learned_knowledge">Learned Knowledge</option>
                  </select>
                  <input
                    type="text"
                    value={newMemContent}
                    onChange={(e) => setNewMemContent(e.target.value)}
                    placeholder="Add a persistent fact, preference, or instruction to AETHER Brain..."
                    className="flex-1 min-w-[220px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={!newMemContent.trim()}
                    onClick={async () => {
                      const resp = await fetch("/api/brain/memory", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          category: newMemCategory,
                          content: newMemContent.trim(),
                        }),
                      });
                      if (resp.ok) {
                        setNewMemContent("");
                        notify("ok", "Saved entry to AETHER Brain Memory.");
                        await loadTabData("brain");
                      } else {
                        notify("err", "Could not save memory entry.");
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-black disabled:opacity-50 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Memory</span>
                  </button>
                </div>

                <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                  {brainMemories
                    .filter((m) => (brainCatFilter === "all" ? true : m.category === brainCatFilter))
                    .map((mem) => (
                      <div
                        key={mem.id}
                        className="rounded-xl border border-neutral-800 bg-black p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-[10px] font-mono">
                            <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-sky-300">
                              {mem.category}
                            </span>
                            <span className="text-neutral-500">source: {mem.source}</span>
                            {mem.verified && <span className="text-emerald-400">verified</span>}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMemId(mem.id);
                                setEditingMemText(mem.content);
                              }}
                              className="rounded-md p-1 text-neutral-400 hover:text-white cursor-pointer"
                              aria-label="Edit memory"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const resp = await fetch(`/api/brain/memory/${mem.id}`, {
                                  method: "DELETE",
                                });
                                if (resp.ok) {
                                  notify("ok", "Deleted memory entry.");
                                  await loadTabData("brain");
                                }
                              }}
                              className="rounded-md p-1 text-neutral-400 hover:text-rose-400 cursor-pointer"
                              aria-label="Delete memory"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {editingMemId === mem.id ? (
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={editingMemText}
                              onChange={(e) => setEditingMemText(e.target.value)}
                              className="flex-1 rounded-lg border border-neutral-700 bg-[#09090b] px-2.5 py-1.5 text-xs text-white"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                const resp = await fetch(`/api/brain/memory/${mem.id}`, {
                                  method: "PATCH",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ content: editingMemText }),
                                });
                                if (resp.ok) {
                                  setEditingMemId(null);
                                  notify("ok", "Updated memory entry.");
                                  await loadTabData("brain");
                                }
                              }}
                              className="rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-medium text-white cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingMemId(null)}
                              className="rounded-lg border border-neutral-700 px-2.5 py-1 text-xs text-neutral-300 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <p className="text-xs text-neutral-200 leading-relaxed">{mem.content}</p>
                        )}
                      </div>
                    ))}
                  {brainMemories.length === 0 && (
                    <div className="rounded-xl border border-dashed border-neutral-800 p-6 text-center text-xs text-neutral-500">
                      No persistent Brain memories stored yet. Chat with AERIS, run a learning workflow (e.g. &quot;3D animation seekh jao&quot;), or add an entry above.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 1: COGNITIVE OS REGISTRY & OFFLINE MATRIX */}
          {activeTab === "registry" && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-white">
                      AETHER Cognitive OS — Universal Capability Registry
                    </h2>
                    <p className="text-xs text-neutral-400">
                      Truthful subsystem status tracking (Distinguishes AI orchestration from foundation weights &amp; labeled simulations).
                    </p>
                  </div>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    aria-label="Filter capabilities by status"
                    className="rounded-lg border border-neutral-800 bg-black px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="all">All Statuses ({capabilities.length})</option>
                    {Object.entries(statusCounts).map(([st, count]) => (
                      <option key={st} value={st}>
                        {st} ({count})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredCapabilities.map((cap) => (
                    <div
                      key={cap.id}
                      className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-white">{cap.name}</span>
                        <span
                          className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-mono ${
                            cap.status === "Production Ready" || cap.status === "Tested"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : cap.status === "Blocked"
                              ? "bg-amber-500/15 text-amber-300"
                              : "bg-sky-500/15 text-sky-300"
                          }`}
                        >
                          {cap.status}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-neutral-400">
                        <span>{cap.department}</span>
                        <span>·</span>
                        <span>{cap.worksOffline ? "Offline Ready" : "Requires Network/Host"}</span>
                      </div>
                      <p className="text-[11px] text-neutral-300 leading-relaxed">{cap.description}</p>
                      <p className="text-[10px] text-neutral-500">{cap.performanceMeasurements}</p>
                      {cap.knownLimitations && (
                        <p className="text-[10px] text-amber-300/90">
                          Note: {cap.knownLimitations}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Offline Matrix & Offline Queue */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white">
                    <WifiOff className="h-4 w-4 text-sky-400" />
                    <span>Offline vs Online Capability Matrix</span>
                  </div>
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {offlineMatrix.map((row) => (
                      <div
                        key={row.feature}
                        className="rounded-xl border border-neutral-800 bg-black p-2.5 text-[11px] space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white">{row.feature}</span>
                          <span className="text-[10px] font-mono text-sky-300 shrink-0">
                            {row.offlineSupport}
                          </span>
                        </div>
                        <div className="text-neutral-400">{row.notes}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">
                      Offline Task Sync Queue ({offlineQueue.length})
                    </span>
                    <div className="flex items-center gap-3">
                      {offlineQueue.some((i) => i.status === "queued") && (
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch("/api/offline/queue/sync", {
                              method: "POST",
                              headers: getAuthHeaders(),
                            });
                            void loadTabData("registry");
                          }}
                          className="text-[11px] text-sky-300 hover:underline cursor-pointer"
                        >
                          Sync Now
                        </button>
                      )}
                      {offlineQueue.length > 0 && (
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch("/api/offline/queue", {
                              method: "DELETE",
                              headers: getAuthHeaders(),
                            });
                            void loadTabData("registry");
                          }}
                          className="text-[11px] text-rose-300 hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={queueDraft}
                      onChange={(e) => setQueueDraft(e.target.value)}
                      placeholder="Queue an offline goal/research query for sync..."
                      className="flex-1 rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!queueDraft.trim()) return;
                        await fetch("/api/offline/queue", {
                          method: "POST",
                          headers: getAuthHeaders({ "Content-Type": "application/json" }),
                          body: JSON.stringify({ kind: "sync_note", payload: queueDraft.trim() }),
                        });
                        setQueueDraft("");
                        void loadTabData("registry");
                      }}
                      className="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 cursor-pointer"
                    >
                      Queue
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-52 overflow-y-auto">
                    {offlineQueue.length === 0 ? (
                      <p className="text-xs text-neutral-500">Queue is empty.</p>
                    ) : (
                      offlineQueue.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-lg border border-neutral-800 bg-black px-3 py-2 text-xs text-neutral-200 flex items-center justify-between gap-2"
                        >
                          <span className="truncate">
                            <span className="font-mono text-[10px] text-sky-400">[{item.kind}]</span>{" "}
                            {item.payload}
                          </span>
                          <span className="font-mono text-[10px] text-neutral-500 shrink-0">
                            {item.status}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: GOALS & 12 SPECIALIST AGENTS */}
          {activeTab === "goals" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!goalTitle.trim()) return;
                    setBusyAction("create_goal");
                    try {
                      const resp = await fetch("/api/goals", {
                        method: "POST",
                        headers: getAuthHeaders({ "Content-Type": "application/json" }),
                        body: JSON.stringify({
                          title: goalTitle.trim(),
                          description: goalDescription.trim(),
                          priority: goalPriority,
                        }),
                      });
                      if (!resp.ok) throw new Error("Failed to create goal.");
                      setGoalTitle("");
                      setGoalDescription("");
                      notify("ok", "Goal decomposed into milestones & risk plan.");
                      void loadTabData("goals");
                    } catch (err) {
                      notify("err", err instanceof Error ? err.message : "Goal error.");
                    } finally {
                      setBusyAction(null);
                    }
                  }}
                  className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 space-y-3"
                >
                  <h2 className="text-sm font-semibold text-white">Create Goal &amp; Milestone Plan</h2>
                  <input
                    type="text"
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                    placeholder="Goal title (e.g., Harden API Authentication)..."
                    className="w-full rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white"
                  />
                  <textarea
                    rows={2}
                    value={goalDescription}
                    onChange={(e) => setGoalDescription(e.target.value)}
                    placeholder="Context, constraints & success criteria..."
                    className="w-full rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <select
                      value={goalPriority}
                      onChange={(e) => setGoalPriority(e.target.value as "medium" | "high" | "critical")}
                      className="rounded-lg border border-neutral-800 bg-black px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="medium">Medium Priority</option>
                      <option value="high">High Priority</option>
                      <option value="critical">Critical Priority</option>
                    </select>
                    <button
                      type="submit"
                      disabled={busyAction === "create_goal"}
                      className="rounded-xl bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 cursor-pointer"
                    >
                      {busyAction === "create_goal" ? "Planning..." : "Generate Goal Plan"}
                    </button>
                  </div>
                </form>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!agentGoal.trim()) return;
                    setBusyAction("dispatch_agent");
                    try {
                      const resp = await fetch("/api/worker/jobs", {
                        method: "POST",
                        headers: getAuthHeaders({ "Content-Type": "application/json" }),
                        body: JSON.stringify({
                          goal: agentGoal.trim(),
                          agentRole,
                          mode: "goal",
                          companion: "aeris",
                          runImmediately: true,
                        }),
                      });
                      const data = await resp.json();
                      if (!resp.ok) throw new Error(data.error || "Dispatch failed.");
                      setAgentGoal("");
                      notify("ok", `Dispatched ${agentRole} Agent job (${data.job?.id ?? "ok"}).`);
                    } catch (err) {
                      notify("err", err instanceof Error ? err.message : "Agent error.");
                    } finally {
                      setBusyAction(null);
                    }
                  }}
                  className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 space-y-3"
                >
                  <h2 className="text-sm font-semibold text-white">
                    Dispatch 12-Role Specialist Agent (Shared Tools)
                  </h2>
                  <select
                    value={agentRole}
                    onChange={(e) => setAgentRole(e.target.value)}
                    className="w-full rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white"
                  >
                    {roles.map((r) => (
                      <option key={r.role} value={r.role} disabled={r.enabled === false}>
                        {r.role}
                        {r.enabled === false ? " [DISABLED]" : ""} — {r.specialty || r.summary || "Specialist"}
                      </option>
                    ))}
                  </select>
                  <textarea
                    rows={2}
                    value={agentGoal}
                    onChange={(e) => setAgentGoal(e.target.value)}
                    placeholder="Task for specialist agent (or math expression e.g. sqrt(144) + 25)..."
                    className="w-full rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={busyAction === "dispatch_agent"}
                      className="rounded-xl bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                    >
                      Run Specialist Agent
                    </button>
                  </div>
                </form>
              </div>

              {/* 12 Specialist Agent Role Controls */}
              <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      12 Specialist Agent Role Controls
                    </h3>
                    <p className="text-xs text-neutral-400">
                      Enable or disable individual agent roles across Autonomous Worker &amp; Goal Planner.
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-neutral-400">
                    {roles.filter((r) => r.enabled !== false).length}/{roles.length} enabled
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {roles.map((r) => {
                    const isEnabled = r.enabled !== false;
                    return (
                      <div
                        key={r.role}
                        className={`rounded-xl border p-3 flex flex-col justify-between gap-2 ${
                          isEnabled
                            ? "border-neutral-800 bg-black"
                            : "border-neutral-800/60 bg-black/50 opacity-70"
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-white">{r.role}</span>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const resp = await fetch("/api/worker/roles/toggle", {
                                    method: "POST",
                                    headers: getAuthHeaders({ "Content-Type": "application/json" }),
                                    body: JSON.stringify({ role: r.role, enabled: !isEnabled }),
                                  });
                                  const data = await resp.json();
                                  if (!resp.ok) throw new Error(data.error || "Toggle failed.");
                                  setRoles(data.roles ?? []);
                                  notify("ok", `${r.role} Agent ${!isEnabled ? "enabled" : "disabled"}.`);
                                } catch (err) {
                                  notify("err", err instanceof Error ? err.message : "Failed to toggle role.");
                                }
                              }}
                              className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${
                                isEnabled
                                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25"
                                  : "bg-neutral-800 text-neutral-300 border border-neutral-700 hover:bg-neutral-700"
                              }`}
                            >
                              {isEnabled ? "Enabled" : "Disabled"}
                            </button>
                          </div>
                          <p className="text-[11px] text-neutral-400">
                            {r.specialty || r.summary}
                          </p>
                        </div>
                        <div className="text-[10px] font-mono text-neutral-500 truncate">
                          Tools: {(r.tools || r.sharedTools || []).join(", ")}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Active Goals */}
              <div className="space-y-3">
                {goals.map((g) => (
                  <div
                    key={g.id}
                    className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-white">
                          {g.title}{" "}
                          <span className="ml-2 rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                            {g.status} · {g.priority} · {g.progressPct}%
                          </span>
                        </div>
                        <p className="text-xs text-neutral-400">{g.description}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const resp = await fetch(`/api/goals/${encodeURIComponent(g.id)}/execute`, {
                            method: "POST",
                            headers: getAuthHeaders(),
                          });
                          if (!resp.ok) {
                            const d = await resp.json().catch(() => ({}));
                            notify("err", d.error || "Milestone execution blocked.");
                          } else {
                            notify("ok", "Dispatched next goal milestone to Autonomous Worker.");
                            void loadTabData("goals");
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 cursor-pointer"
                      >
                        <Play className="h-3 w-3" />
                        <span>Execute Next Milestone</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {g.milestones.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={async () => {
                            await fetch(
                              `/api/goals/${encodeURIComponent(g.id)}/milestones/${encodeURIComponent(m.id)}`,
                              {
                                method: "PATCH",
                                headers: getAuthHeaders({ "Content-Type": "application/json" }),
                                body: JSON.stringify({
                                  status: m.status === "completed" ? "pending" : "completed",
                                }),
                              }
                            );
                            void loadTabData("goals");
                          }}
                          className="flex items-start gap-2 rounded-xl border border-neutral-800 bg-black p-2.5 text-left text-xs hover:border-neutral-600 cursor-pointer"
                        >
                          <CheckCircle2
                            className={`h-4 w-4 shrink-0 mt-0.5 ${
                              m.status === "completed"
                                ? "text-emerald-400"
                                : m.status === "in_progress"
                                ? "text-sky-400"
                                : "text-neutral-600"
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="font-medium text-white">{m.title}</div>
                            <div className="font-mono text-[10px] text-neutral-400">
                              {m.agentRole} Agent · {m.status}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: KNOWLEDGE GRAPH */}
          {activeTab === "graph" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-white">
                    Structured Knowledge Graph ({kgNodes.length} nodes · {kgEdges.length} edges)
                  </h2>
                  {kgContradictions.length > 0 && (
                    <span className="rounded-lg bg-amber-500/20 px-2.5 py-1 text-xs text-amber-300">
                      {kgContradictions.length} Contradiction(s) detected
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={kgExtractText}
                    onChange={(e) => setKgExtractText(e.target.value)}
                    placeholder="Enter factual statements (e.g. X uses Y. Y supports Z.)..."
                    className="flex-1 min-w-[260px] rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch("/api/knowledge-graph/extract", {
                        method: "POST",
                        headers: getAuthHeaders({ "Content-Type": "application/json" }),
                        body: JSON.stringify({ text: kgExtractText, provenance: "CognitiveOS-UI" }),
                      });
                      notify("ok", "Extracted structured entities & relations.");
                      void loadTabData("graph");
                    }}
                    className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 cursor-pointer"
                  >
                    Extract Relations
                  </button>
                </div>

                {/* SVG Radial Knowledge Graph */}
                <div className="rounded-xl border border-neutral-800 bg-black p-3 overflow-hidden">
                  <svg viewBox="0 0 640 260" className="w-full h-56">
                    {kgNodes.slice(0, 14).map((node, i, arr) => {
                      const angle = (i / Math.max(1, arr.length)) * Math.PI * 2;
                      const cx = 320 + Math.cos(angle) * 210;
                      const cy = 130 + Math.sin(angle) * 90;
                      return (
                        <g key={node.id}>
                          {kgEdges
                            .filter((e) => e.sourceId === node.id)
                            .map((edge) => {
                              const ti = arr.findIndex((n) => n.id === edge.targetId);
                              if (ti < 0) return null;
                              const ta = (ti / Math.max(1, arr.length)) * Math.PI * 2;
                              const tx = 320 + Math.cos(ta) * 210;
                              const ty = 130 + Math.sin(ta) * 90;
                              return (
                                <line
                                  key={edge.id}
                                  x1={cx}
                                  y1={cy}
                                  x2={tx}
                                  y2={ty}
                                  stroke={edge.relation === "contradicts" ? "#f59e0b" : "#38bdf8"}
                                  strokeOpacity={0.5}
                                  strokeWidth={1.5}
                                />
                              );
                            })}
                          <circle cx={cx} cy={cy} r={8} fill="#0ea5e9" />
                          <text
                            x={cx}
                            y={cy + 18}
                            textAnchor="middle"
                            fill="#e5e5e5"
                            fontSize="9"
                          >
                            {node.label.slice(0, 18)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: SIMULATION LAB */}
          {activeTab === "simulation" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      Simulation &amp; Innovation Lab{" "}
                      <span className="ml-1 rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                        [SIMULATED]
                      </span>
                    </h2>
                    <p className="text-xs text-neutral-400">
                      Seeded reproducible numerical simulations — never presented as live physical sensor measurements.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="block text-neutral-400 mb-1">Scenario</label>
                    <select
                      value={simKind}
                      onChange={(e) => setSimKind(e.target.value as typeof simKind)}
                      className="w-full rounded-xl border border-neutral-800 bg-black px-2.5 py-2 text-white"
                    >
                      <option value="physics_projectile">Physics Projectile</option>
                      <option value="monte_carlo_risk">Monte Carlo Risk</option>
                      <option value="queue_load">Queue Load Throughput</option>
                      <option value="growth_decay">Logistic Growth</option>
                      <option value="synthetic_dataset">Synthetic Dataset</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-neutral-400 mb-1">PRNG Seed</label>
                    <input
                      type="number"
                      value={simSeed}
                      onChange={(e) => setSimSeed(Number(e.target.value))}
                      className="w-full rounded-xl border border-neutral-800 bg-black px-2.5 py-2 text-white"
                    />
                  </div>
                  {simKind === "physics_projectile" ? (
                    <>
                      <div>
                        <label className="block text-neutral-400 mb-1">Velocity (m/s)</label>
                        <input
                          type="number"
                          value={simVelocity}
                          onChange={(e) => setSimVelocity(Number(e.target.value))}
                          className="w-full rounded-xl border border-neutral-800 bg-black px-2.5 py-2 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-neutral-400 mb-1">Angle (deg)</label>
                        <input
                          type="number"
                          value={simAngle}
                          onChange={(e) => setSimAngle(Number(e.target.value))}
                          className="w-full rounded-xl border border-neutral-800 bg-black px-2.5 py-2 text-white"
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <label className="block text-neutral-400 mb-1">Drift % / Arrival</label>
                        <input
                          type="number"
                          value={simMeanReturn}
                          onChange={(e) => setSimMeanReturn(Number(e.target.value))}
                          className="w-full rounded-xl border border-neutral-800 bg-black px-2.5 py-2 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-neutral-400 mb-1">Volatility % / Service</label>
                        <input
                          type="number"
                          value={simVol}
                          onChange={(e) => setSimVol(Number(e.target.value))}
                          className="w-full rounded-xl border border-neutral-800 bg-black px-2.5 py-2 text-white"
                        />
                      </div>
                    </>
                  )}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={async () => {
                      const resp = await fetch("/api/simulations/run", {
                        method: "POST",
                        headers: getAuthHeaders({ "Content-Type": "application/json" }),
                        body: JSON.stringify({
                          kind: simKind,
                          inputs: {
                            seed: simSeed,
                            velocity: simVelocity,
                            angleDeg: simAngle,
                            driftPct: simMeanReturn,
                            volatilityPct: simVol,
                          },
                        }),
                      });
                      if (resp.ok) {
                        notify("ok", "Simulation run completed [SIMULATED].");
                        void loadTabData("simulation");
                      }
                    }}
                    className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 cursor-pointer"
                  >
                    Run Simulation [SIMULATED]
                  </button>
                </div>

                <div className="space-y-3">
                  {simRuns.slice(0, 4).map((run) => {
                    const maxY = Math.max(1, ...run.series.map((p) => p.y));
                    const maxX = Math.max(1, ...run.series.map((p) => p.x));
                    const pts = run.series
                      .map(
                        (p) =>
                          `${((p.x / maxX) * 580 + 20).toFixed(1)},${(110 - (p.y / maxY) * 90).toFixed(1)}`
                      )
                      .join(" ");
                    return (
                      <div
                        key={run.id}
                        className="rounded-xl border border-neutral-800 bg-black p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-white">
                            <span className="text-amber-300 mr-1.5">{run.labelTag}</span>
                            {run.title}
                          </span>
                          <span className="text-neutral-400">{run.methodologyNote}</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {Object.entries(run.metrics).map(([label, value]) => (
                            <span
                              key={label}
                              className="rounded-lg border border-neutral-800 px-2 py-1 text-[11px] font-mono text-sky-300"
                            >
                              {label}: {String(value)}
                            </span>
                          ))}
                        </div>
                        {run.series.length > 1 && (
                          <svg viewBox="0 0 620 120" className="w-full h-24">
                            <polyline
                              fill="none"
                              stroke="#38bdf8"
                              strokeWidth="2"
                              points={pts}
                            />
                          </svg>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: PERSONAL INTELLIGENCE & TRANSLATOR */}
          {activeTab === "personal" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Opt-In Habit, Decision &amp; Meeting Intelligence
                  </h2>
                  <p className="text-xs text-neutral-400">
                    Strict privacy consent: habit &amp; decision check-ins only record when Opt-In is enabled.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await fetch("/api/personal/tracking", {
                      method: "PUT",
                      headers: getAuthHeaders({ "Content-Type": "application/json" }),
                      body: JSON.stringify({ enabled: !personalOptIn }),
                    });
                    void loadTabData("personal");
                  }}
                  className={`rounded-xl px-4 py-1.5 text-xs font-semibold cursor-pointer ${
                    personalOptIn
                      ? "bg-emerald-600 text-white"
                      : "border border-neutral-700 bg-black text-neutral-300"
                  }`}
                >
                  {personalOptIn ? "Opt-In Tracking: ON" : "Opt-In Tracking: OFF"}
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 space-y-3">
                  <div className="text-xs font-semibold text-white">Habits &amp; Check-ins</div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={habitName}
                      onChange={(e) => setHabitName(e.target.value)}
                      placeholder="New habit name..."
                      className="flex-1 rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const resp = await fetch("/api/personal/habits", {
                          method: "POST",
                          headers: getAuthHeaders({ "Content-Type": "application/json" }),
                          body: JSON.stringify({ name: habitName.trim() }),
                        });
                        const d = await resp.json();
                        if (!resp.ok) notify("err", d.error || "Enable Opt-In first.");
                        else {
                          setHabitName("");
                          void loadTabData("personal");
                        }
                      }}
                      className="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {habits.map((h) => (
                      <div
                        key={h.id}
                        className="flex items-center justify-between rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs"
                      >
                        <span>
                          {h.name} · <span className="text-sky-400">Streak {h.streak}</span>
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch(`/api/personal/habits/${encodeURIComponent(h.id)}/checkin`, {
                              method: "POST",
                              headers: getAuthHeaders(),
                            });
                            void loadTabData("personal");
                          }}
                          className="rounded-lg bg-emerald-600/20 px-2.5 py-1 text-[11px] text-emerald-300 cursor-pointer"
                        >
                          Check In
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 space-y-3">
                  <div className="text-xs font-semibold text-white">Decision Journal</div>
                  <input
                    type="text"
                    value={decisionTitle}
                    onChange={(e) => setDecisionTitle(e.target.value)}
                    placeholder="Decision title..."
                    className="w-full rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={decisionChoice}
                      onChange={(e) => setDecisionChoice(e.target.value)}
                      placeholder="Chosen option & rationale..."
                      className="flex-1 rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const resp = await fetch("/api/personal/decisions", {
                          method: "POST",
                          headers: getAuthHeaders({ "Content-Type": "application/json" }),
                          body: JSON.stringify({
                            title: decisionTitle.trim(),
                            chosenOption: decisionChoice.trim(),
                          }),
                        });
                        const d = await resp.json();
                        if (!resp.ok) notify("err", d.error || "Failed.");
                        else {
                          setDecisionTitle("");
                          setDecisionChoice("");
                          void loadTabData("personal");
                        }
                      }}
                      className="rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-black cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-32 overflow-y-auto">
                    {decisions.map((d) => (
                      <div key={d.id} className="rounded-lg border border-neutral-800 bg-black px-3 py-1.5 text-xs">
                        <span className="font-semibold text-white">{d.title}:</span>{" "}
                        <span className="text-neutral-300">{d.chosenOption}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 space-y-2.5">
                  <div className="text-xs font-semibold text-white">Meeting Summarizer</div>
                  <input
                    type="text"
                    value={meetingTitle}
                    onChange={(e) => setMeetingTitle(e.target.value)}
                    placeholder="Meeting title..."
                    className="w-full rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white"
                  />
                  <textarea
                    rows={3}
                    value={meetingTranscript}
                    onChange={(e) => setMeetingTranscript(e.target.value)}
                    placeholder="Paste meeting notes with action: / todo: lines..."
                    className="w-full rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const resp = await fetch("/api/personal/meetings/summarize", {
                        method: "POST",
                        headers: getAuthHeaders({ "Content-Type": "application/json" }),
                        body: JSON.stringify({
                          title: meetingTitle.trim() || "Meeting Notes",
                          transcript: meetingTranscript,
                        }),
                      });
                      if (resp.ok) {
                        setMeetingTitle("");
                        setMeetingTranscript("");
                        void loadTabData("personal");
                      }
                    }}
                    className="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    Extract Summary &amp; Action Items
                  </button>
                  {meetings.slice(0, 2).map((m) => (
                    <div key={m.id} className="rounded-xl border border-neutral-800 bg-black p-2.5 text-[11px] space-y-1">
                      <div className="font-semibold text-white">{m.title}</div>
                      <p className="text-neutral-300">{m.summary}</p>
                      {m.actionItems.length > 0 && (
                        <div className="text-sky-300">Actions: {m.actionItems.join(" | ")}</div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 space-y-2.5">
                  <div className="text-xs font-semibold text-white">Multilingual Translator</div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={targetLanguage}
                      onChange={(e) => setTargetLanguage(e.target.value)}
                      placeholder="Target language (e.g. Hindi, Japanese, French)..."
                      className="flex-1 rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const resp = await fetch("/api/personal/translate", {
                          method: "POST",
                          headers: getAuthHeaders({ "Content-Type": "application/json" }),
                          body: JSON.stringify({ text: translateText, targetLanguage }),
                        });
                        const d = await resp.json();
                        setTranslationOut(d.translatedText || d.note || "");
                      }}
                      className="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      Translate
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={translateText}
                    onChange={(e) => setTranslateText(e.target.value)}
                    placeholder="Text to translate..."
                    className="w-full rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white"
                  />
                  {translationOut && (
                    <div className="rounded-xl border border-neutral-800 bg-black p-2.5 text-xs text-emerald-300 whitespace-pre-wrap">
                      {translationOut}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: SELF-HEALING, EMERGENCY STOP, AUTH & ENCRYPTED BACKUPS */}
          {activeTab === "security" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-rose-500/35 bg-[#09090b] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <OctagonAlert className={`h-5 w-5 shrink-0 mt-0.5 ${emergencyStop.active ? "text-rose-400" : "text-neutral-400"}`} />
                  <div>
                    <div className="text-sm font-semibold text-white">
                      Emergency Stop Kill-Switch: {emergencyStop.active ? "ENGAGED" : "DISARMED"}
                    </div>
                    <p className="text-xs text-neutral-400">
                      Immediately halts autonomous worker pipelines, IDE agent writes, and external network actions.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const resp = await fetch("/api/security/emergency-stop", {
                      method: "POST",
                      headers: getAuthHeaders({ "Content-Type": "application/json" }),
                      body: JSON.stringify({
                        active: !emergencyStop.active,
                        reason: "User toggled Emergency Stop in Cognitive OS",
                      }),
                    });
                    if (resp.ok) {
                      const d = await resp.json();
                      setEmergencyStop(d.emergencyStop ?? d);
                      notify("ok", emergencyStop.active ? "Emergency Stop released." : "Emergency Stop engaged.");
                    } else {
                      notify("err", "Sign in as admin to toggle Emergency Stop if workspace lock is active.");
                    }
                  }}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
                    emergencyStop.active
                      ? "bg-emerald-600 text-white"
                      : "bg-rose-600 text-white hover:bg-rose-500"
                  }`}
                >
                  {emergencyStop.active ? "Release Emergency Stop" : "Engage Emergency Stop"}
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <Activity className="h-4 w-4 text-sky-400" />
                      <span>System Diagnostics &amp; Controlled Repair</span>
                    </div>
                    <span className="font-mono text-[10px] text-emerald-300">
                      {diagnostics
                        ? `${diagnostics.overallStatus.toUpperCase()} · ${diagnostics.resources.heapUsedMb}MB Heap`
                        : "Loading"}
                    </span>
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {diagnostics?.checks.map((c) => (
                      <div key={c.module} className="rounded-lg border border-neutral-800 bg-black px-2.5 py-1.5 text-[11px]">
                        <span className="font-semibold text-white">{c.module}</span>{" "}
                        <span className="text-sky-400">({c.status})</span> — {c.detail}
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch("/api/system/repair", {
                          method: "POST",
                          headers: getAuthHeaders({ "Content-Type": "application/json" }),
                          body: JSON.stringify({ action: "requeue_stalled_jobs" }),
                        });
                        notify("ok", "Checked and recovered stalled jobs with checkpoint.");
                        void loadTabData("security");
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-neutral-700 bg-black px-3 py-1.5 text-xs text-neutral-200 hover:text-white cursor-pointer"
                    >
                      <Wrench className="h-3.5 w-3.5" />
                      <span>Repair Stalled Jobs</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setVerifyOutput("Running live tsc --noEmit verification...");
                        const resp = await fetch("/api/system/verify", {
                          method: "POST",
                          headers: getAuthHeaders(),
                        });
                        const d = await resp.json();
                        const s = d.summary;
                        setVerifyOutput(s?.ok ? `PASS (${s.durationMs}ms)` : s?.outputPreview || "Typecheck failed.");
                      }}
                      className="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      Run TypeScript Verification
                    </button>
                  </div>
                  {verifyOutput && (
                    <pre className="rounded-xl border border-neutral-800 bg-black p-2 font-mono text-[10px] text-neutral-200 whitespace-pre-wrap max-h-24 overflow-y-auto">
                      {verifyOutput}
                    </pre>
                  )}
                </div>

                <div className="space-y-4">
                  <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                        <Lock className="h-4 w-4 text-sky-400" />
                        <span>Workspace Session Auth (In-Memory Token)</span>
                      </span>
                      <span className="font-mono text-[10px] text-neutral-400">
                        {token ? "Signed In" : authStatus?.authRequired ? "Lock Required" : "Unlocked"}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={authUser}
                        onChange={(e) => setAuthUser(e.target.value)}
                        placeholder="Username"
                        className="rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white"
                      />
                      <input
                        type="password"
                        value={authPass}
                        onChange={(e) => setAuthPass(e.target.value)}
                        placeholder="Passphrase (8+ chars)"
                        className="rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const resp = await fetch("/api/auth/register", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ username: authUser, password: authPass }),
                          });
                          const d = await resp.json();
                          if (resp.ok && d.token) {
                            setAuthToken(d.token);
                            notify("ok", "Account registered & in-memory Bearer token active.");
                          } else notify("err", d.error || "Register failed.");
                        }}
                        className="rounded-xl border border-neutral-700 bg-black px-3 py-1.5 text-xs text-neutral-200 cursor-pointer"
                      >
                        Register Admin
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const resp = await fetch("/api/auth/login", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ username: authUser, password: authPass }),
                          });
                          const d = await resp.json();
                          if (resp.ok && d.token) {
                            setAuthToken(d.token);
                            notify("ok", "Signed in (session token stored in memory only).");
                          } else notify("err", d.error || "Login failed.");
                        }}
                        className="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        Sign In
                      </button>
                      {token && (
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch("/api/auth/logout", {
                              method: "POST",
                              headers: getAuthHeaders(),
                            });
                            setAuthToken(null);
                            notify("ok", "Signed out & cleared session token.");
                          }}
                          className="rounded-xl border border-rose-500/40 px-3 py-1.5 text-xs text-rose-300 cursor-pointer"
                        >
                          Sign Out
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-neutral-800 bg-[#09090b] p-4 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                      <KeyRound className="h-4 w-4 text-sky-400" />
                      <span>AES-256-GCM Encrypted Snapshot &amp; Prompt Injection Scanner</span>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="password"
                        value={backupPassphrase}
                        onChange={(e) => setBackupPassphrase(e.target.value)}
                        placeholder="Encryption passphrase (8+ chars)..."
                        className="flex-1 rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const resp = await fetch("/api/backup/encrypt", {
                            method: "POST",
                            headers: getAuthHeaders({ "Content-Type": "application/json" }),
                            body: JSON.stringify({
                              passphrase: backupPassphrase,
                              payload: { exportedAt: Date.now(), capabilitiesCount: capabilities.length },
                            }),
                          });
                          const d = await resp.json();
                          if (resp.ok) {
                            setEncryptedEnvelopeText(JSON.stringify(d.envelope));
                            notify("ok", "Created AES-256-GCM encrypted backup envelope.");
                          } else notify("err", d.error || "Encrypt failed.");
                        }}
                        className="rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-black cursor-pointer"
                      >
                        Encrypt
                      </button>
                    </div>
                    {encryptedEnvelopeText && (
                      <textarea
                        rows={2}
                        readOnly
                        value={encryptedEnvelopeText}
                        className="w-full rounded-xl border border-neutral-800 bg-black p-2 font-mono text-[10px] text-emerald-300"
                      />
                    )}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={promptToScan}
                        onChange={(e) => setPromptToScan(e.target.value)}
                        placeholder="Test text for prompt-injection patterns..."
                        className="flex-1 rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const resp = await fetch("/api/security/scan-prompt", {
                            method: "POST",
                            headers: getAuthHeaders({ "Content-Type": "application/json" }),
                            body: JSON.stringify({ text: promptToScan }),
                          });
                          if (resp.ok) {
                            const d = await resp.json();
                            setScanResult(d.scan ?? d);
                          }
                        }}
                        className="rounded-xl border border-neutral-700 bg-black px-3 py-1.5 text-xs text-neutral-200 cursor-pointer"
                      >
                        Scan
                      </button>
                    </div>
                    {scanResult && (
                      <div className={`text-xs ${scanResult.detected ? "text-amber-300" : "text-emerald-300"}`}>
                        {scanResult.detected
                          ? `Detected (${scanResult.risk}): ${scanResult.signals.join(", ")}`
                          : "Clean — no injection patterns matched."}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {onSendPromptToChat && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      onSendPromptToChat(
                        "Summarize AETHER Cognitive OS status, recent self-healing checks, and active security posture."
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-700 bg-[#09090b] px-3 py-1.5 text-xs text-neutral-200 hover:text-white cursor-pointer"
                  >
                    <AlertTriangle className="h-3.5 w-3.5 text-sky-400" />
                    <span>Ask AERIS to review system health →</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
