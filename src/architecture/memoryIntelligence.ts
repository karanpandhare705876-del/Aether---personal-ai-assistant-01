import type {
  AetherMemoryPreferences,
  ChatProject,
  MemoryEntry,
  MemorySourceTag,
  MemoryTier,
} from "../types/aether";

export const ALL_MEMORY_TIERS: MemoryTier[] = [
  "working",
  "short_term",
  "long_term",
  "episodic",
  "semantic",
  "procedural",
  "associative",
  "project",
  "conversation",
  "temporary",
];

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "have",
  "your",
  "about",
  "into",
  "when",
  "will",
  "always",
  "prefer",
  "usually",
  "using",
  "use",
]);

export function tokenizeMemoryText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

export function extractMemoryTags(content: string): string[] {
  const words = tokenizeMemoryText(content).filter((w) => w.length >= 3);
  return [...new Set(words)].slice(0, 8);
}

export function inferMemoryTier(content: string, explicitTier?: MemoryTier): MemoryTier {
  if (explicitTier) return explicitTier;
  const lower = content.toLowerCase();
  if (/\b(temp|temporary|expires|for this session|draft|right now only)\b/.test(lower)) {
    return "temporary";
  }
  if (/\b(always|step|workflow|when i ask|how to|format|procedure|checklist)\b/.test(lower)) {
    return "procedural";
  }
  if (/\b(project|repo|codebase|milestone|architecture)\b/.test(lower)) {
    return "project";
  }
  if (/\b(today|yesterday|session|meeting|episode|last time|on \d{4})\b/.test(lower)) {
    return "episodic";
  }
  if (/\b(current task|working on|short term|active focus)\b/.test(lower)) {
    return "working";
  }
  if (/\b(related to|linked with|reminds me|associated)\b/.test(lower)) {
    return "associative";
  }
  if (/\b(my name|i am|i work|i live|i prefer|favorite|language)\b/.test(lower)) {
    return "long_term";
  }
  return "semantic";
}

export function predictMemoryImportance(content: string, tier: MemoryTier): number {
  const clean = content.trim();
  let score = 46;
  if (tier === "long_term") score += 24;
  else if (tier === "procedural") score += 22;
  else if (tier === "project") score += 18;
  else if (tier === "semantic") score += 14;
  else if (tier === "associative") score += 12;
  else if (tier === "episodic" || tier === "conversation") score += 8;
  else if (tier === "short_term" || tier === "working") score += 2;
  else if (tier === "temporary") score -= 12;

  if (/\b(my name|call me|prefer|always|never|project|goal|architecture|deadline)\b/i.test(clean)) {
    score += 18;
  }
  if (clean.length >= 25 && clean.length <= 180) {
    score += 7;
  }
  return Math.max(10, Math.min(99, Math.round(score)));
}

export function pruneExpiredMemories(
  entries: MemoryEntry[],
  now = Date.now()
): MemoryEntry[] {
  return entries.filter((e) => !e.expiresAt || e.expiresAt > now);
}

const OPPOSING_PAIRS: Array<[RegExp, RegExp, string]> = [
  [/\bdark mode\b/i, /\blight mode\b/i, "Theme preference conflict (dark vs light)"],
  [/\bconcise\b|\bshort answers?\b/i, /\bdetailed\b|\blong answers?\b/i, "Response length preference conflict"],
  [/\btypescript\b/i, /\bpython only\b/i, "Primary language focus conflict"],
  [/\bhindi\b/i, /\benglish only\b/i, "Language preference conflict"],
];

export function detectAndLinkMemories(entries: MemoryEntry[]): MemoryEntry[] {
  const cloned = entries.map((e) => ({
    ...e,
    tags: e.tags.length > 0 ? e.tags : extractMemoryTags(e.content),
    linkedIds: [] as string[],
    conflictWithId: undefined as string | undefined,
    conflictReason: undefined as string | undefined,
    sourceTag: e.sourceTag ?? (e.tier === "temporary" ? "Temporary" : "User-Provided"),
  }));

  for (let i = 0; i < cloned.length; i++) {
    for (let j = i + 1; j < cloned.length; j++) {
      const a = cloned[i];
      const b = cloned[j];

      const shared = a.tags.filter((t) => b.tags.includes(t));
      if (shared.length >= 1) {
        if (!a.linkedIds.includes(b.id)) a.linkedIds.push(b.id);
        if (!b.linkedIds.includes(a.id)) b.linkedIds.push(a.id);
      }

      const nameMatchA = a.content.match(/\b(?:my name is|call me)\s+([a-z0-9 _-]{2,30})/i);
      const nameMatchB = b.content.match(/\b(?:my name is|call me)\s+([a-z0-9 _-]{2,30})/i);
      if (
        nameMatchA &&
        nameMatchB &&
        nameMatchA[1].trim().toLowerCase() !== nameMatchB[1].trim().toLowerCase()
      ) {
        const older = a.updatedAt <= b.updatedAt ? a : b;
        const newer = a.updatedAt <= b.updatedAt ? b : a;
        older.conflictWithId = newer.id;
        older.conflictReason = `Superseded name statement ("${older.content}" vs "${newer.content}")`;
        older.stale = true;
        older.sourceTag = "Outdated";
      }

      for (const [rx1, rx2, reason] of OPPOSING_PAIRS) {
        if ((rx1.test(a.content) && rx2.test(b.content)) || (rx2.test(a.content) && rx1.test(b.content))) {
          const older = a.updatedAt <= b.updatedAt ? a : b;
          const newer = a.updatedAt <= b.updatedAt ? b : a;
          older.conflictWithId = newer.id;
          older.conflictReason = reason;
          older.sourceTag = "Outdated";
        }
      }
    }
  }

  return cloned;
}

export function createMemoryEntry(
  content: string,
  options?: {
    tier?: MemoryTier;
    sourceTag?: MemorySourceTag;
    ttlMinutes?: number;
    sourceConversationId?: string;
    now?: number;
  }
): MemoryEntry {
  const clean = content.trim();
  const tier = inferMemoryTier(clean, options?.tier);
  const now = options?.now ?? Date.now();
  const expiresAt =
    options?.ttlMinutes && options.ttlMinutes > 0
      ? now + options.ttlMinutes * 60_000
      : tier === "temporary"
      ? now + 24 * 60 * 60_000
      : undefined;

  return {
    id: `mem-${now}-${Math.random().toString(36).slice(2, 6)}`,
    content: clean,
    tier,
    importance: predictMemoryImportance(clean, tier),
    tags: extractMemoryTags(clean),
    linkedIds: [],
    sourceTag: options?.sourceTag ?? (tier === "temporary" ? "Temporary" : "User-Provided"),
    expiresAt,
    versionHistory: [],
    createdAt: now,
    updatedAt: now,
    sourceConversationId: options?.sourceConversationId,
  };
}

export function updateMemoryEntryWithHistory(
  entries: MemoryEntry[],
  entryId: string,
  newContent: string,
  options?: {
    reason?: string;
    tier?: MemoryTier;
    sourceTag?: MemorySourceTag;
    now?: number;
  }
): MemoryEntry[] {
  const clean = newContent.trim();
  if (!clean) return entries;
  const now = options?.now ?? Date.now();
  const updated = entries.map((entry) => {
    if (entry.id !== entryId) return entry;
    const prevHistory = entry.versionHistory ?? [];
    const nextTier = options?.tier ?? entry.tier;
    return {
      ...entry,
      content: clean,
      tier: nextTier,
      sourceTag: options?.sourceTag ?? entry.sourceTag ?? "Verified Fact",
      importance: predictMemoryImportance(clean, nextTier),
      tags: extractMemoryTags(clean),
      stale: false,
      updatedAt: now,
      versionHistory: [
        ...prevHistory,
        {
          content: entry.content,
          updatedAt: entry.updatedAt,
          reason: options?.reason ?? "User correction",
        },
      ].slice(-8),
    };
  });
  return detectAndLinkMemories(updated);
}

export function syncEntriesWithNotes(prefs: AetherMemoryPreferences): MemoryEntry[] {
  const activeExisting = pruneExpiredMemories(
    Array.isArray(prefs.entries) ? [...prefs.entries] : []
  );
  const byLower = new Map(activeExisting.map((e) => [e.content.trim().toLowerCase(), e]));

  for (const note of prefs.notes ?? []) {
    const clean = note.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!byLower.has(key)) {
      const created = createMemoryEntry(clean);
      activeExisting.push(created);
      byLower.set(key, created);
    }
  }

  return detectAndLinkMemories(activeExisting);
}

export function compressMemoryEntries(
  entries: MemoryEntry[],
  maxEntries = 30
): { compressed: MemoryEntry[]; removedCount: number } {
  const nonExpired = pruneExpiredMemories(entries);
  const normalized = detectAndLinkMemories(nonExpired);
  const seen = new Set<string>();
  const deduped: MemoryEntry[] = [];

  for (const item of normalized) {
    const sig = item.content.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!sig || seen.has(sig)) continue;
    seen.add(sig);
    deduped.push(item);
  }

  if (deduped.length <= maxEntries) {
    return {
      compressed: deduped,
      removedCount: Math.max(0, entries.length - deduped.length),
    };
  }

  const sorted = [...deduped].sort((a, b) => {
    const stalePenaltyA = a.stale ? -40 : 0;
    const stalePenaltyB = b.stale ? -40 : 0;
    return b.importance + stalePenaltyB - (a.importance + stalePenaltyA);
  });

  const kept = sorted.slice(0, maxEntries - 1);
  const overflow = sorted.slice(maxEntries - 1);
  const digestText = `Compressed Digest (${overflow.length} items): ${overflow
    .slice(0, 4)
    .map((o) => o.content.slice(0, 48))
    .join("; ")}`;

  const digestEntry = createMemoryEntry(digestText, {
    tier: "semantic",
    sourceTag: "Inference",
  });
  digestEntry.importance = 65;

  const finalList = detectAndLinkMemories([...kept, digestEntry]);
  return {
    compressed: finalList,
    removedCount: Math.max(0, entries.length - finalList.length),
  };
}

export function resolveMemoryConflictKeepNewer(
  entries: MemoryEntry[],
  olderEntryId: string
): MemoryEntry[] {
  const filtered = entries.filter((e) => e.id !== olderEntryId);
  return detectAndLinkMemories(filtered);
}

// TF-IDF cosine similarity across stored memory documents
export function semanticVectorSearch(
  entries: MemoryEntry[],
  query: string,
  limit = 12
): Array<{ entry: MemoryEntry; similarity: number; combinedScore: number }> {
  const active = pruneExpiredMemories(entries).filter((e) => !e.stale);
  if (active.length === 0) return [];
  const qTokens = tokenizeMemoryText(query);
  if (qTokens.length === 0) {
    return active
      .map((entry) => ({
        entry,
        similarity: 0,
        combinedScore: entry.importance,
      }))
      .sort((a, b) => b.combinedScore - a.combinedScore)
      .slice(0, limit);
  }

  const docsTokens = active.map((e) => tokenizeMemoryText(`${e.content} ${e.tags.join(" ")}`));
  const df = new Map<string, number>();
  for (const tokens of docsTokens) {
    const uniq = new Set(tokens);
    for (const t of uniq) {
      df.set(t, (df.get(t) ?? 0) + 1);
    }
  }
  const docCount = active.length;
  const idf = (term: string) => Math.log((docCount + 1) / ((df.get(term) ?? 0) + 1)) + 1;

  const buildVec = (tokens: string[]): Map<string, number> => {
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    const vec = new Map<string, number>();
    for (const [term, count] of tf.entries()) {
      vec.set(term, (count / Math.max(1, tokens.length)) * idf(term));
    }
    return vec;
  };

  const cosine = (a: Map<string, number>, b: Map<string, number>): number => {
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (const [term, val] of a.entries()) {
      normA += val * val;
      const bVal = b.get(term);
      if (bVal) dot += val * bVal;
    }
    for (const val of b.values()) {
      normB += val * val;
    }
    if (normA === 0 || normB === 0) return 0;
    return dot / (Math.sqrt(normA) * Math.sqrt(normB));
  };

  const qVec = buildVec(qTokens);

  return active
    .map((entry, idx) => {
      const dVec = buildVec(docsTokens[idx]);
      const sim = cosine(qVec, dVec);
      const linkBoost = Math.min(8, entry.linkedIds.length * 2);
      const verifiedBoost = entry.sourceTag === "Verified Fact" ? 6 : 0;
      const combined = sim * 100 + entry.importance * 0.35 + linkBoost + verifiedBoost;
      return {
        entry,
        similarity: Number(sim.toFixed(3)),
        combinedScore: Number(combined.toFixed(2)),
      };
    })
    .sort((a, b) => b.combinedScore - a.combinedScore)
    .slice(0, limit);
}

export function reconstructMemoryContext(params: {
  prefs: AetherMemoryPreferences;
  activeProject?: ChatProject | null;
  query?: string;
  maxChars?: number;
}): string {
  const maxChars = params.maxChars ?? 6000;
  const blocks: string[] = [];

  if (params.prefs.enabled) {
    const entries = syncEntriesWithNotes(params.prefs);
    const ranked = semanticVectorSearch(entries, params.query ?? "", 18);

    if (ranked.length > 0) {
      const selectedLines: string[] = [];
      let budget = Math.floor(maxChars * 0.45);
      for (const item of ranked) {
        const tag = item.entry.sourceTag ? ` · ${item.entry.sourceTag}` : "";
        const line = `- [${item.entry.tier.toUpperCase()} · ${item.entry.importance}%${tag}] ${item.entry.content}`;
        if (line.length + 1 > budget) break;
        selectedLines.push(line);
        budget -= line.length + 1;
      }
      if (selectedLines.length > 0) {
        blocks.push(`10-Layer Vector Memory Context:\n${selectedLines.join("\n")}`);
      }
    }
  }

  if (params.activeProject) {
    const projParts = [`Active Project: ${params.activeProject.name}`];
    if (params.activeProject.instructions.trim()) {
      projParts.push(`Project Instructions: ${params.activeProject.instructions.trim()}`);
    }
    const textFiles = params.activeProject.files.filter((f) => f.textContent?.trim());
    if (textFiles.length > 0) {
      projParts.push(
        "Attached Project Knowledge:\n" +
          textFiles
            .slice(0, 6)
            .map((f) => `[File: ${f.name}]\n${f.textContent!.slice(0, 3200)}`)
            .join("\n\n")
      );
    }
    blocks.push(projParts.join("\n\n"));
  }

  return blocks.join("\n\n").slice(0, maxChars);
}
