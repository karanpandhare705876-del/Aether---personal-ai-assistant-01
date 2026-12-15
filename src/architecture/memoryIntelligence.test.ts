import assert from "node:assert/strict";
import test from "node:test";
import {
  ALL_MEMORY_TIERS,
  compressMemoryEntries,
  createMemoryEntry,
  detectAndLinkMemories,
  inferMemoryTier,
  predictMemoryImportance,
  pruneExpiredMemories,
  reconstructMemoryContext,
  resolveMemoryConflictKeepNewer,
  semanticVectorSearch,
  updateMemoryEntryWithHistory,
} from "./memoryIntelligence.ts";
import type { AetherMemoryPreferences } from "../types/aether.ts";

test("ALL_MEMORY_TIERS provides all 10 memory hierarchy layers", () => {
  assert.equal(ALL_MEMORY_TIERS.length, 10);
  for (const tier of [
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
  ] as const) {
    assert.ok(ALL_MEMORY_TIERS.includes(tier));
  }
});

test("inferMemoryTier classifies procedural, episodic, working, temporary, long_term, and semantic", () => {
  assert.equal(inferMemoryTier("Always run tests step by step before deploy"), "procedural");
  assert.equal(inferMemoryTier("Yesterday meeting discussed Q4 milestones"), "episodic");
  assert.equal(inferMemoryTier("Working on current task scratchpad"), "working");
  assert.equal(inferMemoryTier("Temporary draft for this session only"), "temporary");
  assert.equal(inferMemoryTier("My name is Karan and I prefer TypeScript"), "long_term");
  assert.equal(inferMemoryTier("React 19 uses automatic batching"), "semantic");
});

test("predictMemoryImportance keeps score bounded between 10 and 99", () => {
  const high = predictMemoryImportance(
    "My name is Alex and I always prefer TypeScript architecture deadlines",
    "long_term"
  );
  const low = predictMemoryImportance("temp", "working");
  assert.ok(high > low);
  assert.ok(high <= 99 && low >= 10);
});

test("detectAndLinkMemories links shared tags and flags conflicts", () => {
  const older = createMemoryEntry("I prefer dark mode for coding", {
    tier: "long_term",
    now: 1000,
  });
  const newer = createMemoryEntry("I switched to light mode for coding", {
    tier: "long_term",
    now: 2000,
  });

  const linked = detectAndLinkMemories([older, newer]);
  const olderRes = linked.find((e) => e.id === older.id)!;
  const newerRes = linked.find((e) => e.id === newer.id)!;

  assert.ok(olderRes.linkedIds.includes(newer.id));
  assert.equal(olderRes.conflictWithId, newer.id);
  assert.ok(olderRes.conflictReason?.includes("Theme preference conflict"));
  assert.equal(newerRes.conflictWithId, undefined);

  const resolved = resolveMemoryConflictKeepNewer(linked, older.id);
  assert.equal(resolved.length, 1);
  assert.equal(resolved[0].id, newer.id);
});

test("compressMemoryEntries deduplicates identical entries and trims within budget", () => {
  const list = [
    createMemoryEntry("Always write TypeScript strict checks", { now: 1 }),
    createMemoryEntry("Always write TypeScript strict checks!", { now: 2 }),
    createMemoryEntry("User likes concise architectural breakdowns", { now: 3 }),
    createMemoryEntry("Temporary scratchpad item", { tier: "working", now: 4 }),
  ];

  const deduped = compressMemoryEntries(list, 10);
  assert.equal(deduped.compressed.length, 3);
  assert.equal(deduped.removedCount, 1);

  const capped = compressMemoryEntries(list, 2);
  assert.equal(capped.compressed.length, 2);
  assert.ok(capped.compressed.some((e) => e.content.startsWith("Compressed Digest")));
});

test("reconstructMemoryContext respects budget and skips stale entries", () => {
  const prefs: AetherMemoryPreferences = {
    enabled: true,
    autoLearn: true,
    customBehavior: "",
    notes: [],
    entries: [
      {
        ...createMemoryEntry("My name is Aarav", { now: 100 }),
        stale: true,
      },
      createMemoryEntry("My name is Karan and I build TypeScript apps", { now: 200 }),
    ],
  };

  const ctx = reconstructMemoryContext({
    prefs,
    query: "Help with TypeScript app",
    maxChars: 500,
  });

  assert.ok(ctx.includes("Karan"));
  assert.ok(!ctx.includes("Aarav"));
});

test("semanticVectorSearch ranks matching memories via TF-IDF, pruneExpiredMemories removes TTL expired items, and edits preserve versionHistory", () => {
  const m1 = createMemoryEntry("Prefer PostgreSQL migrations with strict rollback checks", {
    tier: "procedural",
    sourceTag: "Verified Fact",
    now: 1000,
  });
  const m2 = createMemoryEntry("Temporary sprint coffee break note", {
    tier: "temporary",
    ttlMinutes: 10,
    now: 1000,
  });

  const activeBefore = pruneExpiredMemories([m1, m2], 1000 + 5 * 60_000);
  assert.equal(activeBefore.length, 2);
  const activeAfter = pruneExpiredMemories([m1, m2], 1000 + 15 * 60_000);
  assert.equal(activeAfter.length, 1);

  const ranked = semanticVectorSearch(activeBefore, "PostgreSQL rollback migration", 5);
  assert.equal(ranked[0].entry.id, m1.id);
  assert.ok(ranked[0].similarity > 0);

  const updated = updateMemoryEntryWithHistory([m1], m1.id, "Prefer PostgreSQL + Prisma strict rollback checks", {
    reason: "Clarified ORM choice",
    now: 5000,
  });
  assert.equal(updated[0].versionHistory?.length, 1);
  assert.equal(updated[0].versionHistory?.[0].content, m1.content);
});
