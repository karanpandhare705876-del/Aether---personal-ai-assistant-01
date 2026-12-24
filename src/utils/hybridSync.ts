import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import {
  OperationType,
  deleteUserStorageFile,
  getFirebaseServices,
  handleFirestoreError,
  testConnection,
  uploadUserStorageBlob,
} from "../firebase";
import { apiUrl } from "./apiClient";
import type {
  AetherMemoryPreferences,
  ChatConversation,
  ChatMessage,
  ChatProject,
  LibraryItem,
  TaskManagerItem,
  UserProfileState,
  VoiceSettingsState,
} from "../types/aether";

const AUTO_SYNC_PREF_KEY = "aether-auto-sync-v1";
const SYNC_META_KEY = "aether-hybrid-sync-meta-v1";
const RETRY_QUEUE_KEY = "aether-hybrid-sync-retries-v1";

export interface HybridSyncStatus {
  autoSyncEnabled: boolean;
  syncing: boolean;
  lastSyncedAt: number | null;
  pendingRetries: number;
  lastConflictCount: number;
  lastError: string | null;
  cloudCounts: {
    conversations: number;
    projects: number;
    tasks: number;
    libraryItems: number;
    brainMemories?: number;
    knowledgeEntries?: number;
  };
}

export interface HybridSyncPayload {
  conversations: ChatConversation[];
  chatProjects: ChatProject[];
  tasks: TaskManagerItem[];
  libraryItems: LibraryItem[];
  userProfile: UserProfileState;
  memoryPrefs: AetherMemoryPreferences;
  voiceSettings: VoiceSettingsState;
}

export interface HybridSyncInput {
  uid: string;
  email: string | null;
  displayName: string | null;
  autoSync: boolean;
  local: HybridSyncPayload;
}

export interface HybridSyncResult {
  merged: HybridSyncPayload;
  syncedAt: number;
  conflictsResolved: number;
  cloudCounts: {
    conversations: number;
    projects: number;
    tasks: number;
    libraryItems: number;
    brainMemories: number;
    knowledgeEntries: number;
  };
}

interface RetryQueueItem {
  uid: string;
  queuedAt: number;
  reason: string;
}

interface BrainMemoryApiRecord {
  id: string;
  category: string;
  content: string;
  tags: string[];
  source: string;
  confidence: number;
  verified: boolean;
  createdAt: number;
  updatedAt: number;
}

interface KnowledgeEntryApiRecord {
  id: string;
  title: string;
  domain: string;
  sourceKind?: string;
  level?: string;
  content: string;
  citation?: string;
  sourceUrl?: string;
  tags?: string[];
  contentHash: string;
  version: number;
  verified?: boolean;
  createdAt: number;
  updatedAt: number;
}

export function loadAutoSyncPref(): boolean {
  try {
    const raw = localStorage.getItem(AUTO_SYNC_PREF_KEY);
    if (raw === "false") return false;
    if (raw === "true") return true;
  } catch {
    // Ignore storage failure
  }
  return true;
}

export function saveAutoSyncPref(enabled: boolean): void {
  try {
    localStorage.setItem(AUTO_SYNC_PREF_KEY, String(enabled));
  } catch {
    // Ignore storage failure
  }
}

export function loadRetryQueue(): RetryQueueItem[] {
  try {
    const raw = localStorage.getItem(RETRY_QUEUE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as RetryQueueItem[];
    }
  } catch {
    // Ignore storage failure
  }
  return [];
}

function saveRetryQueue(items: RetryQueueItem[]): void {
  try {
    localStorage.setItem(RETRY_QUEUE_KEY, JSON.stringify(items.slice(-20)));
  } catch {
    // Ignore storage failure
  }
}

function enqueueSyncRetry(uid: string, reason: string): void {
  const existing = loadRetryQueue().filter((r) => r.uid !== uid);
  existing.push({ uid, queuedAt: Date.now(), reason });
  saveRetryQueue(existing);
}

export function loadSavedSyncMeta(): {
  lastSyncedAt: number | null;
  lastConflictCount: number;
} {
  try {
    const raw = localStorage.getItem(SYNC_META_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        lastSyncedAt?: number | null;
        lastConflictCount?: number;
      };
      return {
        lastSyncedAt: typeof parsed.lastSyncedAt === "number" ? parsed.lastSyncedAt : null,
        lastConflictCount:
          typeof parsed.lastConflictCount === "number" ? parsed.lastConflictCount : 0,
      };
    }
  } catch {
    // Ignore storage failure
  }
  return { lastSyncedAt: null, lastConflictCount: 0 };
}

function saveSyncMeta(lastSyncedAt: number, lastConflictCount: number): void {
  try {
    localStorage.setItem(
      SYNC_META_KEY,
      JSON.stringify({ lastSyncedAt, lastConflictCount })
    );
  } catch {
    // Ignore storage failure
  }
}

function isFirestorePermissionOrSchemaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /permission-denied|Missing or insufficient permissions|PERMISSION_DENIED/i.test(msg);
}

function sanitizeMessagesForFirestore(messages: ChatMessage[]): Array<Record<string, unknown>> {
  return messages.slice(-1500).map((m) => ({
    id: String(m.id || `msg-${Date.now()}`),
    role: m.role === "assistant" ? "assistant" : "user",
    content: typeof m.content === "string" ? m.content.slice(0, 32000) : "",
    thoughtSummary: typeof m.thoughtSummary === "string" ? m.thoughtSummary.slice(0, 8000) : undefined,
    createdAt: typeof m.createdAt === "number" ? m.createdAt : Date.now(),
    detectedLanguage: m.detectedLanguage,
    enginesUsed: Array.isArray(m.enginesUsed) ? m.enginesUsed.slice(0, 16) : undefined,
    sources: Array.isArray(m.sources) ? m.sources.slice(0, 8) : undefined,
  }));
}

function mergeCollectionsById<T extends { id: string; updatedAt?: number; createdAt?: number }>(
  localItems: T[],
  cloudItems: T[]
): { merged: T[]; conflicts: number; toPush: T[] } {
  const map = new Map<string, T>();
  let conflicts = 0;
  const toPush: T[] = [];

  for (const item of cloudItems) {
    if (item?.id) map.set(item.id, item);
  }

  for (const local of localItems) {
    if (!local?.id) continue;
    const remote = map.get(local.id);
    if (!remote) {
      map.set(local.id, local);
      toPush.push(local);
      continue;
    }
    const localTs = Number(local.updatedAt ?? local.createdAt ?? 0);
    const remoteTs = Number(remote.updatedAt ?? remote.createdAt ?? 0);
    if (localTs > remoteTs) {
      map.set(local.id, local);
      toPush.push(local);
      if (remoteTs > 0 && localTs !== remoteTs) conflicts++;
    } else if (remoteTs > localTs) {
      conflicts++;
    }
  }

  const merged = Array.from(map.values()).sort(
    (a, b) => Number(b.updatedAt ?? b.createdAt ?? 0) - Number(a.updatedAt ?? a.createdAt ?? 0)
  );
  return { merged, conflicts, toPush };
}

function mergeNotesUnique(a: string[], b: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of [...a, ...b]) {
    const clean = typeof item === "string" ? item.trim() : "";
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

function decodeBase64DataUrl(dataUrl: string): { bytes: Uint8Array; mimeType: string } | null {
  const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return null;
  try {
    const bin = atob(m[2]);
    if (bin.length > 4 * 1024 * 1024) return null;
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes, mimeType: m[1] };
  } catch {
    return null;
  }
}

async function fetchLocalBrainMemories(): Promise<BrainMemoryApiRecord[]> {
  try {
    const resp = await fetch(apiUrl("/api/brain/memory"));
    if (!resp.ok) return [];
    const data = (await resp.json()) as { memories?: BrainMemoryApiRecord[] };
    return Array.isArray(data.memories) ? data.memories : [];
  } catch {
    return [];
  }
}

async function pushRemoteBrainMemoriesToLocal(items: BrainMemoryApiRecord[]): Promise<void> {
  for (const m of items.slice(0, 60)) {
    try {
      await fetch(apiUrl("/api/brain/memory"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: m.category,
          content: m.content,
          tags: m.tags,
          source: m.source,
          verified: m.verified,
        }),
      });
    } catch {
      // Non-fatal local push
    }
  }
}

async function fetchLocalKnowledgeEntries(): Promise<KnowledgeEntryApiRecord[]> {
  try {
    const resp = await fetch(apiUrl("/api/learning/universal/overview"));
    if (!resp.ok) return [];
    const data = (await resp.json()) as { knowledgeEntries?: KnowledgeEntryApiRecord[] };
    return Array.isArray(data.knowledgeEntries) ? data.knowledgeEntries : [];
  } catch {
    return [];
  }
}

async function pushRemoteKnowledgeEntriesToLocal(items: KnowledgeEntryApiRecord[]): Promise<void> {
  for (const entry of items.slice(0, 60)) {
    if (!entry.title || !entry.content) continue;
    try {
      await fetch(apiUrl("/api/learning/universal/knowledge"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: entry.title,
          domain: entry.domain || "General Knowledge",
          sourceKind: entry.sourceKind || "documentation",
          level: entry.level || "intermediate",
          content: entry.content,
          citation: entry.citation,
          sourceUrl: entry.sourceUrl,
          tags: entry.tags,
          verified: Boolean(entry.verified),
        }),
      });
    } catch {
      // Non-fatal local push
    }
  }
}

export async function runBidirectionalFirebaseSync(
  input: HybridSyncInput
): Promise<HybridSyncResult> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error("Firebase SDK is not configured in this environment.");
  }

  const { db } = services;
  const conn = await testConnection();
  if (conn.offlineDetected) {
    enqueueSyncRetry(input.uid, "Client offline — sync queued automatically.");
    throw new Error("Offline: sync changes queued for automatic reconnect.");
  }
  if (!conn.reachable) {
    throw new Error(
      conn.lastError ||
        "Cloud Firestore is unavailable for this Firebase configuration. Your data remains saved locally."
    );
  }

  let conflictsResolved = 0;
  const syncedAt = Date.now();
  const userDocPath = `users/${input.uid}`;
  const userRef = doc(db, "users", input.uid);

  // 1. Sync Root User Workspace Profile (profile, memoryPrefs, voiceSettings)
  let remoteProfileSnap;
  try {
    remoteProfileSnap = await getDoc(userRef);
  } catch (err) {
    if (isFirestorePermissionOrSchemaError(err)) {
      handleFirestoreError(err, OperationType.GET, userDocPath);
    }
    enqueueSyncRetry(input.uid, err instanceof Error ? err.message : "Failed to read profile.");
    throw err;
  }

  let mergedUserProfile = input.local.userProfile;
  let mergedMemoryPrefs = input.local.memoryPrefs;
  let mergedVoiceSettings = input.local.voiceSettings;

  if (remoteProfileSnap.exists()) {
    const rData = remoteProfileSnap.data() as {
      userProfile?: UserProfileState;
      memoryPrefs?: AetherMemoryPreferences;
      voiceSettings?: VoiceSettingsState;
      updatedAt?: number;
    };
    if (rData.memoryPrefs?.notes) {
      mergedMemoryPrefs = {
        ...input.local.memoryPrefs,
        enabled:
          typeof rData.memoryPrefs.enabled === "boolean"
            ? input.local.memoryPrefs.enabled || rData.memoryPrefs.enabled
            : input.local.memoryPrefs.enabled,
        notes: mergeNotesUnique(input.local.memoryPrefs.notes, rData.memoryPrefs.notes),
      };
    }
    const remoteUpdated = Number(rData.updatedAt ?? 0);
    if (rData.userProfile && !mergedUserProfile.displayName && rData.userProfile.displayName) {
      mergedUserProfile = rData.userProfile;
      conflictsResolved++;
    } else if (rData.userProfile && remoteUpdated > syncedAt) {
      mergedUserProfile = rData.userProfile;
    }
    if (rData.voiceSettings) {
      const remoteVoiceTs = Number(rData.voiceSettings.updatedAt ?? remoteUpdated ?? 0);
      const localVoiceTs = Number(mergedVoiceSettings.updatedAt ?? 0);
      if (remoteVoiceTs > localVoiceTs || !mergedVoiceSettings.activeVoice) {
        mergedVoiceSettings = {
          ...mergedVoiceSettings,
          ...rData.voiceSettings,
          aetherVoice: "orion",
          aerisVoice: rData.voiceSettings.aerisVoice === "sera" ? "sera" : "lyra",
          updatedAt: remoteVoiceTs || syncedAt,
        };
        conflictsResolved++;
      }
    }
  }

  try {
    await setDoc(
      userRef,
      {
        ownerId: input.uid,
        email: input.email ?? null,
        displayName: input.displayName ?? null,
        userProfile: mergedUserProfile,
        memoryPrefs: mergedMemoryPrefs,
        voiceSettings: mergedVoiceSettings,
        updatedAt: syncedAt,
        schemaVersion: 2,
      },
      { merge: true }
    );
  } catch (err) {
    if (isFirestorePermissionOrSchemaError(err)) {
      handleFirestoreError(err, OperationType.WRITE, userDocPath);
    }
    enqueueSyncRetry(input.uid, err instanceof Error ? err.message : "Failed to write profile.");
    throw err;
  }

  // Helper to sync a user subcollection cleanly
  const syncSubcollection = async <T extends { id: string; updatedAt?: number; createdAt?: number }>(
    subName: string,
    localItems: T[],
    serialize: (item: T) => Record<string, unknown>
  ): Promise<{ merged: T[]; cloudOnly: T[]; totalCloud: number }> => {
    const colPath = `users/${input.uid}/${subName}`;
    const colRef = collection(db, "users", input.uid, subName);
    let snap;
    try {
      snap = await getDocs(colRef);
    } catch (err) {
      if (isFirestorePermissionOrSchemaError(err)) {
        handleFirestoreError(err, OperationType.LIST, colPath);
      }
      enqueueSyncRetry(input.uid, err instanceof Error ? err.message : `Failed listing ${subName}`);
      throw err;
    }

    const cloudItems = snap.docs.map((d) => d.data() as T);
    const localIds = new Set(localItems.map((i) => i.id));
    const cloudOnly = cloudItems.filter((c) => c?.id && !localIds.has(c.id));
    const { merged, conflicts, toPush } = mergeCollectionsById(localItems, cloudItems);
    conflictsResolved += conflicts;

    // Push changed/new local docs in bounded Firestore batches
    for (let i = 0; i < toPush.length; i += 200) {
      const batch = writeBatch(db);
      for (const item of toPush.slice(i, i + 200)) {
        const ref = doc(db, "users", input.uid, subName, item.id);
        batch.set(ref, serialize(item), { merge: true });
      }
      try {
        await batch.commit();
      } catch (err) {
        if (isFirestorePermissionOrSchemaError(err)) {
          handleFirestoreError(err, OperationType.WRITE, colPath);
        }
        enqueueSyncRetry(input.uid, err instanceof Error ? err.message : `Failed batch write ${subName}`);
        throw err;
      }
    }

    return { merged, cloudOnly, totalCloud: merged.length };
  };

  // 2. Conversations
  const convRes = await syncSubcollection<ChatConversation>(
    "conversations",
    input.local.conversations.slice(0, 100),
    (c) => ({
      id: c.id,
      ownerId: input.uid,
      title: (c.title || "Untitled Chat").slice(0, 280),
      projectId: c.projectId ?? null,
      pinned: Boolean(c.pinned),
      archived: Boolean(c.archived),
      locked: Boolean(c.locked),
      messages: sanitizeMessagesForFirestore(c.messages ?? []),
      updatedAt: Number(c.updatedAt || syncedAt),
    })
  );

  // 3. Projects
  const projRes = await syncSubcollection<ChatProject>(
    "projects",
    input.local.chatProjects,
    (p) => ({
      id: p.id,
      ownerId: input.uid,
      name: (p.name || "Untitled Project").slice(0, 180),
      instructions: p.instructions ? p.instructions.slice(0, 7800) : null,
      createdAt: Number(p.createdAt || syncedAt),
      updatedAt: Number(p.updatedAt ?? p.createdAt ?? syncedAt),
    })
  );

  // 4. Tasks
  const taskRes = await syncSubcollection<TaskManagerItem>(
    "tasks",
    input.local.tasks,
    (t) => ({
      id: t.id,
      ownerId: input.uid,
      title: (t.title || "Task").slice(0, 380),
      status: t.status || "pending",
      priority: t.priority || "medium",
      notes: t.notes ? t.notes.slice(0, 7800) : null,
      createdAt: Number(t.createdAt || syncedAt),
      updatedAt: Number(t.updatedAt ?? t.createdAt ?? syncedAt),
    })
  );

  // 5. Library Items (+ optional Firebase Storage blob upload for small files)
  const preparedLibrary = await Promise.all(
    input.local.libraryItems.map(async (item) => {
      if (item.dataUrl && !item.storagePath) {
        const decoded = decodeBase64DataUrl(item.dataUrl);
        if (decoded) {
          try {
            const uploaded = await uploadUserStorageBlob({
              uid: input.uid,
              folder: "library",
              fileId: item.id,
              fileName: item.name,
              mimeType: decoded.mimeType,
              bytes: decoded.bytes,
            });
            if (uploaded) {
              return {
                ...item,
                storagePath: uploaded.storagePath,
                downloadUrl: uploaded.downloadUrl,
              };
            }
          } catch {
            // Storage bucket optional; metadata still syncs to Firestore
          }
        }
      }
      return item;
    })
  );

  const libRes = await syncSubcollection<LibraryItem>(
    "library",
    preparedLibrary,
    (l) => ({
      id: l.id,
      ownerId: input.uid,
      name: (l.name || "Untitled File").slice(0, 280),
      mimeType: (l.mimeType || "application/octet-stream").slice(0, 150),
      size: Math.max(0, Number(l.sizeBytes || 0)),
      storagePath: l.storagePath ?? null,
      downloadUrl: l.downloadUrl ?? null,
      textExcerpt: l.textContent ? l.textContent.slice(0, 60000) : null,
      createdAt: Number(l.createdAt || syncedAt),
      updatedAt: Number(l.updatedAt ?? l.createdAt ?? syncedAt),
    })
  );

  // 6. Central Brain Memories & User Knowledge Entries
  const localBrainMemories = await fetchLocalBrainMemories();
  const brainRes = await syncSubcollection<BrainMemoryApiRecord>(
    "brainMemories",
    localBrainMemories,
    (m) => ({
      id: m.id,
      ownerId: input.uid,
      category: (m.category || "learned_knowledge").slice(0, 50),
      content: (m.content || "").slice(0, 15500),
      tags: Array.isArray(m.tags) ? m.tags.slice(0, 30) : [],
      source: (m.source || "user").slice(0, 60),
      confidence: Math.max(0, Math.min(1, Number(m.confidence ?? 0.85))),
      verified: Boolean(m.verified),
      createdAt: Number(m.createdAt || syncedAt),
      updatedAt: Number(m.updatedAt || syncedAt),
    })
  );
  if (brainRes.cloudOnly.length > 0) {
    await pushRemoteBrainMemoriesToLocal(brainRes.cloudOnly);
  }

  const localKnowledge = await fetchLocalKnowledgeEntries();
  const nonSeedKnowledge = localKnowledge.filter((k) => !k.id.startsWith("uk-ts-") && k.createdAt !== 1765700000000);
  const knowledgeRes = await syncSubcollection<KnowledgeEntryApiRecord>(
    "knowledgeEntries",
    nonSeedKnowledge,
    (k) => ({
      id: k.id,
      ownerId: input.uid,
      title: (k.title || "Untitled Knowledge").slice(0, 280),
      domain: (k.domain || "General Knowledge").slice(0, 150),
      sourceKind: (k.sourceKind || "documentation").slice(0, 50),
      level: (k.level || "intermediate").slice(0, 30),
      content: (k.content || "").slice(0, 180000),
      citation: k.citation ? k.citation.slice(0, 480) : null,
      sourceUrl: k.sourceUrl ? k.sourceUrl.slice(0, 2000) : null,
      tags: Array.isArray(k.tags) ? k.tags.slice(0, 35) : [],
      contentHash: k.contentHash || `${k.id}-${k.version}`,
      version: Math.max(1, Number(k.version || 1)),
      verified: Boolean(k.verified),
      storagePath: null,
      createdAt: Number(k.createdAt || syncedAt),
      updatedAt: Number(k.updatedAt || syncedAt),
    })
  );
  if (knowledgeRes.cloudOnly.length > 0) {
    await pushRemoteKnowledgeEntriesToLocal(knowledgeRes.cloudOnly);
  }

  saveRetryQueue([]);
  saveSyncMeta(syncedAt, conflictsResolved);

  return {
    merged: {
      conversations: convRes.merged,
      chatProjects: projRes.merged,
      tasks: taskRes.merged,
      libraryItems: libRes.merged,
      userProfile: mergedUserProfile,
      memoryPrefs: mergedMemoryPrefs,
      voiceSettings: mergedVoiceSettings,
    },
    syncedAt,
    conflictsResolved,
    cloudCounts: {
      conversations: convRes.totalCloud,
      projects: projRes.totalCloud,
      tasks: taskRes.totalCloud,
      libraryItems: libRes.totalCloud,
      brainMemories: brainRes.totalCloud,
      knowledgeEntries: knowledgeRes.totalCloud,
    },
  };
}

export async function clearCloudBackupForUser(uid: string): Promise<void> {
  const services = getFirebaseServices();
  if (services) {
    const { db } = services;
    const subcollections = [
      "conversations",
      "projects",
      "tasks",
      "library",
      "brainMemories",
      "knowledgeEntries",
    ];
    for (const subName of subcollections) {
      try {
        const snap = await getDocs(collection(db, "users", uid, subName));
        for (const d of snap.docs) {
          if (subName === "library") {
            const storagePath = (d.data() as { storagePath?: string }).storagePath;
            if (storagePath) await deleteUserStorageFile(storagePath);
          }
          await deleteDoc(d.ref);
        }
      } catch (err) {
        if (isFirestorePermissionOrSchemaError(err)) {
          handleFirestoreError(err, OperationType.DELETE, `users/${uid}/${subName}`);
        }
      }
    }
    try {
      await deleteDoc(doc(db, "users", uid));
    } catch {
      // Ignore missing root doc
    }
  }

  try {
    localStorage.removeItem(SYNC_META_KEY);
    localStorage.removeItem(RETRY_QUEUE_KEY);
  } catch {
    // Ignore storage failure
  }
}
