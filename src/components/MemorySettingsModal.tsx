import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Download,
  History,
  Network,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  AetherMemoryPreferences,
  MemoryEntry,
  MemorySourceTag,
  MemoryTier,
} from "../types/aether";
import {
  ALL_MEMORY_TIERS,
  compressMemoryEntries,
  createMemoryEntry,
  detectAndLinkMemories,
  resolveMemoryConflictKeepNewer,
  semanticVectorSearch,
  syncEntriesWithNotes,
  updateMemoryEntryWithHistory,
} from "../architecture/memoryIntelligence";

interface MemorySettingsModalProps {
  open: boolean;
  onClose: () => void;
  memoryPrefs: AetherMemoryPreferences;
  onUpdateMemoryPrefs: (next: AetherMemoryPreferences) => void;
}

const MEMORY_TIER_LABELS: Record<MemoryTier, string> = {
  working: "Working (Active)",
  short_term: "Short-Term (Session)",
  long_term: "Long-Term (Identity/Prefs)",
  episodic: "Episodic (Events)",
  semantic: "Semantic (Facts)",
  procedural: "Procedural (Workflows)",
  associative: "Associative (Linked)",
  project: "Project (Repo/Code)",
  conversation: "Conversation (Thread)",
  temporary: "Temporary (Auto-Expire)",
};

const SOURCE_TAGS: MemorySourceTag[] = [
  "Verified Fact",
  "User-Provided",
  "Inference",
  "Temporary",
  "Outdated",
];

export const MemorySettingsModal: React.FC<MemorySettingsModalProps> = ({
  open,
  onClose,
  memoryPrefs,
  onUpdateMemoryPrefs,
}) => {
  const [newNote, setNewNote] = useState("");
  const [selectedTier, setSelectedTier] = useState<MemoryTier>("semantic");
  const [selectedSourceTag, setSelectedSourceTag] = useState<MemorySourceTag>("User-Provided");
  const [ttlMinutes, setTtlMinutes] = useState<number>(0);
  const [filterTier, setFilterTier] = useState<MemoryTier | "all">("all");
  const [vectorQuery, setVectorQuery] = useState("");
  const [showGraph, setShowGraph] = useState(false);

  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [historyEntryId, setHistoryEntryId] = useState<string | null>(null);

  const [statusNote, setStatusNote] = useState<string | null>(null);

  const syncedEntries = useMemo(
    () => syncEntriesWithNotes(memoryPrefs),
    [memoryPrefs]
  );

  const conflictEntries = useMemo(
    () => syncedEntries.filter((e) => Boolean(e.conflictWithId)),
    [syncedEntries]
  );

  const searchedEntries = useMemo(() => {
    const tierFiltered =
      filterTier === "all"
        ? syncedEntries
        : syncedEntries.filter((e) => e.tier === filterTier);
    if (!vectorQuery.trim()) {
      return tierFiltered.map((entry) => ({ entry, similarity: null as number | null }));
    }
    return semanticVectorSearch(tierFiltered, vectorQuery.trim(), 40).map((hit) => ({
      entry: hit.entry,
      similarity: hit.similarity,
    }));
  }, [syncedEntries, filterTier, vectorQuery]);

  const graphNodesAndEdges = useMemo(() => {
    const nodes = syncedEntries.slice(0, 10);
    const radius = 84;
    const cx = 160;
    const cy = 110;
    const positioned = nodes.map((entry, idx) => {
      const angle = (idx / Math.max(1, nodes.length)) * Math.PI * 2 - Math.PI / 2;
      return {
        entry,
        x: cx + Math.cos(angle) * radius,
        y: cy + Math.sin(angle) * radius,
      };
    });
    const byId = new Map(positioned.map((p) => [p.entry.id, p]));
    const edges: Array<{ x1: number; y1: number; x2: number; y2: number; key: string }> = [];
    const seenPairs = new Set<string>();
    for (const node of positioned) {
      for (const targetId of node.entry.linkedIds) {
        const target = byId.get(targetId);
        if (!target) continue;
        const pairKey = [node.entry.id, targetId].sort().join("::");
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);
        edges.push({
          x1: node.x,
          y1: node.y,
          x2: target.x,
          y2: target.y,
          key: pairKey,
        });
      }
    }
    return { positioned, edges };
  }, [syncedEntries]);

  if (!open) return null;

  const commitEntries = (nextEntries: MemoryEntry[]) => {
    const linked = detectAndLinkMemories(nextEntries);
    onUpdateMemoryPrefs({
      ...memoryPrefs,
      entries: linked,
      notes: linked.map((e) => e.content).slice(0, 60),
    });
  };

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newNote.trim();
    if (!trimmed) return;
    if (!syncedEntries.some((item) => item.content.toLowerCase() === trimmed.toLowerCase())) {
      const created = createMemoryEntry(trimmed, {
        tier: selectedTier,
        sourceTag: selectedSourceTag,
        ttlMinutes: ttlMinutes > 0 ? ttlMinutes : undefined,
      });
      const updated = detectAndLinkMemories([created, ...syncedEntries].slice(0, 80));
      commitEntries(updated);
      const savedEntry = updated.find((item) => item.id === created.id);
      setStatusNote(
        savedEntry?.conflictWithId || updated.some((item) => item.conflictWithId === created.id)
          ? "Saved with conflict flag — review conflict below if needed."
          : `Saved to ${selectedTier.replace("_", "-")} memory (${selectedSourceTag}).`
      );
    }
    setNewNote("");
  };

  const handleSaveEdit = (entryId: string) => {
    const trimmed = editingText.trim();
    if (!trimmed) return;
    const updated = updateMemoryEntryWithHistory(syncedEntries, entryId, trimmed, {
      reason: "Inline correction",
    });
    commitEntries(updated);
    setEditingEntryId(null);
    setEditingText("");
    setStatusNote("Updated memory entry and recorded previous revision in version history.");
  };

  const handleCompress = () => {
    const result = compressMemoryEntries(syncedEntries, 28);
    commitEntries(result.compressed);
    setStatusNote(
      result.removedCount > 0
        ? `Compressed and removed ${result.removedCount} duplicate or expired item(s).`
        : "Memory store is already compact and deduplicated."
    );
  };

  const handleExportMemoryJson = () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      entries: syncedEntries,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aeris-memory-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusNote(`Exported ${syncedEntries.length} memory entries.`);
  };

  const handleImportMemoryJson = async (file: File | null) => {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as { entries?: MemoryEntry[] };
      if (!Array.isArray(parsed.entries)) {
        throw new Error("Invalid memory JSON format.");
      }
      const merged = detectAndLinkMemories([...parsed.entries, ...syncedEntries]).slice(0, 80);
      commitEntries(merged);
      setStatusNote(`Imported memories safely (${merged.length} total).`);
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : "Failed to import memory JSON.");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="10-Layer Vector Memory Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-neutral-800 bg-[#09090b] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-neutral-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-white" />
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                10-Layer Vector Memory &amp; Knowledge Graph
              </h2>
              <p className="text-[11px] font-mono text-neutral-400 tabular-nums">
                {syncedEntries.length} memories · 10 tiers · {conflictEntries.length} conflict(s)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowGraph((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer ${
                showGraph
                  ? "border-sky-500/40 bg-sky-950/30 text-sky-200"
                  : "border-neutral-800 bg-black text-neutral-300 hover:text-white"
              }`}
            >
              <Network className="h-3.5 w-3.5" />
              <span>Graph</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close memory settings"
              className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="max-h-[80vh] overflow-y-auto p-5 space-y-5 text-sm">
          {showGraph && (
            <div className="rounded-xl border border-neutral-800 bg-black p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-neutral-400">
                <span>Memory Associative Graph (Top {graphNodesAndEdges.positioned.length} nodes)</span>
                <span className="font-mono">{graphNodesAndEdges.edges.length} link(s)</span>
              </div>
              {graphNodesAndEdges.positioned.length === 0 ? (
                <p className="py-6 text-center text-xs text-neutral-500">
                  Add memories to visualize shared-tag connections.
                </p>
              ) : (
                <svg viewBox="0 0 320 220" className="w-full h-48">
                  {graphNodesAndEdges.edges.map((edge) => (
                    <line
                      key={edge.key}
                      x1={edge.x1}
                      y1={edge.y1}
                      x2={edge.x2}
                      y2={edge.y2}
                      stroke="rgba(56, 189, 248, 0.35)"
                      strokeWidth="1.2"
                    />
                  ))}
                  {graphNodesAndEdges.positioned.map((node) => (
                    <g key={node.entry.id}>
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={12}
                        fill="#0d111a"
                        stroke="#38bdf8"
                        strokeWidth="1.4"
                      />
                      <text
                        x={node.x}
                        y={node.y + 22}
                        textAnchor="middle"
                        fill="#cbd5e1"
                        fontSize="8"
                      >
                        {node.entry.tier.slice(0, 6)}
                      </text>
                    </g>
                  ))}
                </svg>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="flex items-center justify-between gap-3 rounded-xl border border-neutral-800 bg-[#0d0d0f] px-4 py-3 cursor-pointer">
              <div>
                <div className="text-xs font-semibold text-white">Reference saved memories</div>
                <div className="text-[11px] text-neutral-400">TF-IDF relevance budget</div>
              </div>
              <input
                type="checkbox"
                checked={memoryPrefs.enabled}
                onChange={(e) =>
                  onUpdateMemoryPrefs({ ...memoryPrefs, enabled: e.target.checked })
                }
                className="h-4 w-4 accent-white"
              />
            </label>

            <label className="flex items-center justify-between gap-3 rounded-xl border border-neutral-800 bg-[#0d0d0f] px-4 py-3 cursor-pointer">
              <div>
                <div className="text-xs font-semibold text-white">Auto-learn from chat</div>
                <div className="text-[11px] text-neutral-400">Extract facts &amp; workflows</div>
              </div>
              <input
                type="checkbox"
                checked={memoryPrefs.autoLearn}
                onChange={(e) =>
                  onUpdateMemoryPrefs({ ...memoryPrefs, autoLearn: e.target.checked })
                }
                className="h-4 w-4 accent-white"
              />
            </label>
          </div>

          <div>
            <label
              htmlFor="aether-custom-behavior"
              className="block text-xs font-medium text-neutral-300 mb-1.5"
            >
              Response style preference
            </label>
            <textarea
              id="aether-custom-behavior"
              rows={2}
              value={memoryPrefs.customBehavior}
              onChange={(e) =>
                onUpdateMemoryPrefs({ ...memoryPrefs, customBehavior: e.target.value })
              }
              placeholder="e.g., Keep answers direct, structured, and use TypeScript examples."
              className="w-full rounded-xl border border-neutral-800 bg-black px-3.5 py-2.5 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
            />
          </div>

          {conflictEntries.length > 0 && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-amber-200">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                <span>Conflicting Memories Detected ({conflictEntries.length})</span>
              </div>
              {conflictEntries.map((entry) => (
                <div
                  key={`conflict-${entry.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-300 border-t border-amber-500/20 pt-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{entry.content}</div>
                    {entry.conflictReason && (
                      <div className="text-[10px] text-amber-300/80">{entry.conflictReason}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      commitEntries(resolveMemoryConflictKeepNewer(syncedEntries, entry.id));
                      setStatusNote("Resolved conflict by removing superseded memory.");
                    }}
                    className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer shrink-0"
                  >
                    Remove Older
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-neutral-300">
                Memories ({searchedEntries.length})
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter memory tier"
                  value={filterTier}
                  onChange={(e) => setFilterTier(e.target.value as MemoryTier | "all")}
                  className="rounded-lg border border-neutral-800 bg-black px-2 py-1 text-[11px] text-neutral-200 focus:outline-none"
                >
                  <option value="all">All 10 Tiers</option>
                  {ALL_MEMORY_TIERS.map((t) => (
                    <option key={t} value={t}>
                      {MEMORY_TIER_LABELS[t]}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={handleExportMemoryJson}
                  className="inline-flex items-center gap-1 text-[11px] text-neutral-300 hover:text-white cursor-pointer"
                >
                  <Download className="h-3 w-3" />
                  <span>Export</span>
                </button>

                <label className="inline-flex items-center gap-1 text-[11px] text-neutral-300 hover:text-white cursor-pointer">
                  <Upload className="h-3 w-3" />
                  <span>Import</span>
                  <input
                    type="file"
                    accept="application/json"
                    className="hidden"
                    onChange={(e) => {
                      void handleImportMemoryJson(e.target.files?.[0] ?? null);
                      e.target.value = "";
                    }}
                  />
                </label>

                {syncedEntries.length > 1 && (
                  <button
                    type="button"
                    onClick={handleCompress}
                    className="inline-flex items-center gap-1 text-[11px] text-neutral-300 hover:text-white cursor-pointer"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>Compress</span>
                  </button>
                )}

                {syncedEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateMemoryPrefs({ ...memoryPrefs, notes: [], entries: [] })
                    }
                    className="text-[11px] text-rose-400 hover:text-rose-300 cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
              </div>
            </div>

            {/* TF-IDF Semantic Vector Search */}
            <div className="flex items-center gap-2 rounded-xl border border-neutral-800 bg-black px-3 py-1.5">
              <Search className="h-3.5 w-3.5 text-neutral-500" />
              <input
                type="text"
                value={vectorQuery}
                onChange={(e) => setVectorQuery(e.target.value)}
                placeholder="Semantic TF-IDF search across memories..."
                className="w-full bg-transparent text-xs text-white placeholder:text-neutral-500 focus:outline-none"
              />
            </div>

            {/* Add Memory Form */}
            <form onSubmit={handleAddNote} className="space-y-2 rounded-xl border border-neutral-800 bg-[#0d0d0f] p-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="Add something for AERIS & AETHER CORE to remember..."
                  className="flex-1 min-h-[38px] rounded-lg border border-neutral-800 bg-black px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  aria-label="Memory tier"
                  value={selectedTier}
                  onChange={(e) => setSelectedTier(e.target.value as MemoryTier)}
                  className="min-h-[34px] rounded-lg border border-neutral-800 bg-black px-2 py-1 text-[11px] text-neutral-200 focus:outline-none"
                >
                  {ALL_MEMORY_TIERS.map((t) => (
                    <option key={t} value={t}>
                      {MEMORY_TIER_LABELS[t]}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Source tag"
                  value={selectedSourceTag}
                  onChange={(e) => setSelectedSourceTag(e.target.value as MemorySourceTag)}
                  className="min-h-[34px] rounded-lg border border-neutral-800 bg-black px-2 py-1 text-[11px] text-neutral-200 focus:outline-none"
                >
                  {SOURCE_TAGS.map((tag) => (
                    <option key={tag} value={tag}>
                      Tag: {tag}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Expiration TTL"
                  value={ttlMinutes}
                  onChange={(e) => setTtlMinutes(Number(e.target.value))}
                  className="min-h-[34px] rounded-lg border border-neutral-800 bg-black px-2 py-1 text-[11px] text-neutral-200 focus:outline-none"
                >
                  <option value={0}>TTL: Permanent</option>
                  <option value={60}>TTL: 1 hour</option>
                  <option value={1440}>TTL: 24 hours</option>
                  <option value={10080}>TTL: 7 days</option>
                </select>
              </div>
            </form>

            {statusNote && <div className="text-[11px] text-neutral-400">{statusNote}</div>}

            {searchedEntries.length === 0 ? (
              <p className="rounded-xl border border-neutral-800 bg-[#0d0d0f] px-3.5 py-3 text-xs text-neutral-500">
                No stored memories in this view.
              </p>
            ) : (
              <ul className="space-y-1.5 max-h-60 overflow-y-auto">
                {searchedEntries.map(({ entry, similarity }) => {
                  const isEditing = editingEntryId === entry.id;
                  const showHistory = historyEntryId === entry.id;
                  return (
                    <li
                      key={entry.id}
                      className="rounded-lg border border-neutral-800 bg-[#0d0d0f] px-3 py-2.5 text-xs text-neutral-200 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          {isEditing ? (
                            <div className="flex gap-1.5">
                              <input
                                type="text"
                                value={editingText}
                                onChange={(e) => setEditingText(e.target.value)}
                                className="flex-1 rounded border border-neutral-700 bg-black px-2 py-1 text-xs text-white focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveEdit(entry.id)}
                                className="rounded bg-white px-2.5 py-1 text-[11px] font-semibold text-black cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingEntryId(null)}
                                className="rounded border border-neutral-700 px-2 py-1 text-[11px] text-neutral-300 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="break-words">{entry.content}</div>
                          )}

                          <div className="text-[10px] font-mono text-neutral-500 tabular-nums">
                            {entry.tier.replace("_", "-").toUpperCase()} · {Math.round(entry.importance)}%
                            {entry.sourceTag ? ` · ${entry.sourceTag}` : ""}
                            {similarity !== null ? ` · sim ${similarity}` : ""}
                            {entry.expiresAt ? " · TTL active" : ""}
                            {entry.conflictWithId ? " · Conflict" : ""}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {entry.versionHistory && entry.versionHistory.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setHistoryEntryId(showHistory ? null : entry.id)
                              }
                              aria-label="Toggle memory history"
                              className="p-1 text-neutral-500 hover:text-sky-400 cursor-pointer"
                            >
                              <History className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingEntryId(entry.id);
                              setEditingText(entry.content);
                            }}
                            aria-label="Edit memory"
                            className="p-1 text-neutral-500 hover:text-white cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              commitEntries(syncedEntries.filter((item) => item.id !== entry.id))
                            }
                            aria-label="Delete memory"
                            className="p-1 text-neutral-500 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {showHistory && entry.versionHistory && (
                        <div className="border-t border-neutral-800 pt-1.5 space-y-1 text-[10px] text-neutral-400">
                          {entry.versionHistory.map((h, i) => (
                            <div key={i}>
                              v{i + 1}: {h.content} ({new Date(h.updatedAt).toLocaleString()})
                            </div>
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
