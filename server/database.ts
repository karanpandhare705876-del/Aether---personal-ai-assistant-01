import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, backup } from "node:sqlite";

export interface MigrationRecord {
  version: number;
  name: string;
  appliedAt: number;
}

export interface DatabaseBackupInfo {
  fileName: string;
  filePath: string;
  sizeBytes: number;
  createdAt: number;
}

export interface DatabaseStatusSnapshot {
  connected: boolean;
  provider: string;
  driver: string;
  databasePath: string;
  sizeBytes: number;
  journalMode: string;
  integrityStatus: string;
  schemaVersion: number;
  migrations: MigrationRecord[];
  cloudSqlStatus: {
    available: boolean;
    reasonCode: string;
    reason: string;
  };
  tableCounts: Record<string, number>;
  lastError: string | null;
  checkedAt: number;
}

export interface DbModelRegistryRow {
  modelId: string;
  name: string;
  provider: string;
  runtime: string;
  format: string;
  modelVersion: string;
  installPath: string;
  status: string;
  lifecycleState: string;
  compatibility: string;
  storageBytes: number;
  expectedBytes: number;
  sha256: string;
  verifiedSha256: boolean;
  lastSuccessfulInferenceAt: number | null;
  lastInferenceLatencyMs: number | null;
  lastTokensPerSec: number | null;
  lastInferenceSample: string | null;
  errorMessage: string | null;
  installedAt: number | null;
  updatedAt: number;
}

export interface DbDiagnosticRow {
  id: string;
  component: string;
  status: string;
  summary: string;
  detailsJson: string;
  recordedAt: number;
}

export interface DbKnowledgeChunkRow {
  id: string;
  entryId: string;
  chunkIndex: number;
  content: string;
  tokenEstimate: number;
  vector: number[];
  embeddingDim: number;
  createdAt: number;
  updatedAt: number;
}

export interface DbKnowledgeEntryRow {
  id: string;
  title: string;
  domain: string;
  sourceKind: string;
  sourceUrl?: string;
  sourceFileName?: string;
  sourceFilePath?: string;
  level: string;
  language: string;
  contentType: string;
  content: string;
  citation: string;
  tags: string[];
  contentHash: string;
  version: number;
  verified: boolean;
  chunkCount: number;
  embeddingModel: string;
  history: Array<{
    version: number;
    content: string;
    sourceUrl?: string;
    citation: string;
    updatedAt: number;
  }>;
  createdAt: number;
  updatedAt: number;
}

export interface DbLearningJobRow {
  id: string;
  sourceType: "paste" | "file" | "url" | "autonomous" | "reprocess";
  sourceLabel: string;
  status: "queued" | "processing" | "completed" | "failed";
  progressPercent: number;
  chunksCreated: number;
  entryId?: string;
  errorMessage?: string;
  createdAt: number;
  updatedAt: number;
}

interface MigrationDefinition {
  version: number;
  name: string;
  sql: string;
}

const MIGRATIONS: MigrationDefinition[] = [
  {
    version: 1,
    name: "001_initial_aether_core_schema",
    sql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS model_registry (
        model_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        provider TEXT NOT NULL,
        runtime TEXT NOT NULL,
        format TEXT NOT NULL,
        model_version TEXT NOT NULL,
        install_path TEXT NOT NULL,
        status TEXT NOT NULL,
        lifecycle_state TEXT NOT NULL,
        compatibility TEXT NOT NULL,
        storage_bytes INTEGER NOT NULL DEFAULT 0,
        expected_bytes INTEGER NOT NULL DEFAULT 0,
        sha256 TEXT NOT NULL DEFAULT '',
        verified_sha256 INTEGER NOT NULL DEFAULT 0,
        last_successful_inference_at INTEGER,
        last_inference_latency_ms INTEGER,
        last_tokens_per_sec REAL,
        last_inference_sample TEXT,
        error_message TEXT,
        installed_at INTEGER,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_model_registry_status ON model_registry(status);

      CREATE TABLE IF NOT EXISTS model_installation_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        model_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        status TEXT NOT NULL,
        bytes_downloaded INTEGER NOT NULL DEFAULT 0,
        sha256 TEXT,
        error_message TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_model_install_model_id ON model_installation_records(model_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS provider_configs (
        provider_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        connected INTEGER NOT NULL DEFAULT 0,
        enabled INTEGER NOT NULL DEFAULT 1,
        masked_key TEXT,
        endpoint_url TEXT,
        model_name TEXT,
        permissions_json TEXT NOT NULL,
        last_tested_at INTEGER,
        last_test_status TEXT,
        last_test_message TEXT,
        last_latency_ms INTEGER,
        usage_count INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        project_id TEXT,
        pinned INTEGER NOT NULL DEFAULT 0,
        archived INTEGER NOT NULL DEFAULT 0,
        message_count INTEGER NOT NULL DEFAULT 0,
        messages_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_conversations_updated ON conversations(pinned DESC, updated_at DESC);

      CREATE TABLE IF NOT EXISTS brain_memories (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        content TEXT NOT NULL,
        tags_json TEXT NOT NULL,
        source TEXT NOT NULL,
        confidence REAL NOT NULL DEFAULT 0.85,
        verified INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_brain_memories_category ON brain_memories(category, updated_at DESC);

      CREATE TABLE IF NOT EXISTS knowledge_index (
        id TEXT PRIMARY KEY,
        domain TEXT NOT NULL,
        title TEXT NOT NULL,
        content_preview TEXT NOT NULL,
        source TEXT NOT NULL,
        verified INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_knowledge_index_domain ON knowledge_index(domain);

      CREATE TABLE IF NOT EXISTS task_records (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        status TEXT NOT NULL,
        priority TEXT NOT NULL,
        companion TEXT NOT NULL,
        metadata_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_task_records_status ON task_records(status, updated_at DESC);

      CREATE TABLE IF NOT EXISTS system_diagnostics (
        id TEXT PRIMARY KEY,
        component TEXT NOT NULL,
        status TEXT NOT NULL,
        summary TEXT NOT NULL,
        details_json TEXT NOT NULL,
        recorded_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_system_diagnostics_component ON system_diagnostics(component, recorded_at DESC);
    `,
  },
  {
    version: 2,
    name: "002_knowledge_learning_tables",
    sql: `
      CREATE TABLE IF NOT EXISTS knowledge_entries (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        domain TEXT NOT NULL,
        source_kind TEXT NOT NULL,
        source_url TEXT,
        source_file_name TEXT,
        source_file_path TEXT,
        level TEXT NOT NULL,
        language TEXT NOT NULL DEFAULT 'en',
        content_type TEXT NOT NULL DEFAULT 'text',
        content TEXT NOT NULL,
        citation TEXT NOT NULL,
        tags_json TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        verified INTEGER NOT NULL DEFAULT 0,
        chunk_count INTEGER NOT NULL DEFAULT 0,
        embedding_model TEXT NOT NULL DEFAULT 'offline-hash-v1',
        history_json TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_knowledge_entries_domain ON knowledge_entries(domain, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_knowledge_entries_hash ON knowledge_entries(content_hash);

      CREATE TABLE IF NOT EXISTS knowledge_chunks (
        id TEXT PRIMARY KEY,
        entry_id TEXT NOT NULL REFERENCES knowledge_entries(id) ON DELETE CASCADE,
        chunk_index INTEGER NOT NULL,
        content TEXT NOT NULL,
        token_estimate INTEGER NOT NULL DEFAULT 0,
        vector_json TEXT NOT NULL,
        embedding_dim INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_entry ON knowledge_chunks(entry_id, chunk_index ASC);

      CREATE TABLE IF NOT EXISTS learning_jobs (
        id TEXT PRIMARY KEY,
        source_type TEXT NOT NULL,
        source_label TEXT NOT NULL,
        status TEXT NOT NULL,
        progress_percent INTEGER NOT NULL DEFAULT 0,
        chunks_created INTEGER NOT NULL DEFAULT 0,
        entry_id TEXT,
        error_message TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_learning_jobs_created ON learning_jobs(created_at DESC);
    `,
  },
];

let dbInstance: DatabaseSync | null = null;
let simulatedFailureReason: string | null = null;
let lastDbError: string | null = null;

export function getDatabasePath(): string {
  const envPath = process.env.AETHER_DB_PATH?.trim();
  if (envPath) return path.resolve(envPath);
  const dataDir = process.env.AETHER_DATA_DIR?.trim()
    ? path.resolve(process.env.AETHER_DATA_DIR.trim())
    : path.resolve(process.cwd(), ".aether-data");
  return path.join(dataDir, "aether.db");
}

function getBackupDir(): string {
  return path.join(path.dirname(getDatabasePath()), "backups");
}

export function setDatabaseFailureSimulationForTest(reason: string | null): void {
  simulatedFailureReason = reason;
  if (reason) {
    lastDbError = reason;
  }
}

export function closeAetherDatabase(): void {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // Ignore close error
    }
    dbInstance = null;
  }
}

function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
  `);

  const appliedStmt = db.prepare("SELECT version FROM schema_migrations");
  const appliedRows = appliedStmt.all() as Array<{ version: number }>;
  const applied = new Set(appliedRows.map((r) => Number(r.version)));

  for (const m of MIGRATIONS) {
    if (applied.has(m.version)) continue;
    db.exec("BEGIN");
    try {
      db.exec(m.sql);
      db.prepare("INSERT OR REPLACE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)").run(
        m.version,
        m.name,
        Date.now()
      );
      db.exec("COMMIT");
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore rollback failure
      }
      throw err;
    }
  }
}

export function getAetherDatabase(): DatabaseSync {
  if (simulatedFailureReason) {
    throw new Error(simulatedFailureReason);
  }
  if (dbInstance) return dbInstance;

  const dbPath = getDatabasePath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA synchronous = NORMAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  runMigrations(db);
  dbInstance = db;
  lastDbError = null;
  return db;
}

export function initializeAetherDatabase(): {
  ok: boolean;
  schemaVersion: number;
  databasePath: string;
  error?: string;
} {
  try {
    const db = getAetherDatabase();
    const row = db
      .prepare("SELECT COALESCE(MAX(version), 0) AS ver FROM schema_migrations")
      .get() as { ver?: number };
    return {
      ok: true,
      schemaVersion: Number(row?.ver ?? 0),
      databasePath: getDatabasePath(),
    };
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : "Database initialization failed.";
    return {
      ok: false,
      schemaVersion: 0,
      databasePath: getDatabasePath(),
      error: lastDbError,
    };
  }
}

export function getAppSetting<T = unknown>(key: string): T | null {
  try {
    const db = getAetherDatabase();
    const row = db.prepare("SELECT value_json FROM app_settings WHERE key = ?").get(key) as
      | { value_json?: string }
      | undefined;
    if (!row?.value_json) return null;
    return JSON.parse(row.value_json) as T;
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return null;
  }
}

export function setAppSetting(key: string, value: unknown): boolean {
  try {
    const db = getAetherDatabase();
    db.prepare(
      `INSERT INTO app_settings (key, value_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value_json = excluded.value_json,
         updated_at = excluded.updated_at`
    ).run(key, JSON.stringify(value), Date.now());
    return true;
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return false;
  }
}

export function upsertDbModelRegistryRecord(rec: DbModelRegistryRow): boolean {
  try {
    const db = getAetherDatabase();
    db.prepare(
      `INSERT INTO model_registry (
        model_id, name, provider, runtime, format, model_version, install_path,
        status, lifecycle_state, compatibility, storage_bytes, expected_bytes,
        sha256, verified_sha256, last_successful_inference_at,
        last_inference_latency_ms, last_tokens_per_sec, last_inference_sample,
        error_message, installed_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(model_id) DO UPDATE SET
        name = excluded.name,
        provider = excluded.provider,
        runtime = excluded.runtime,
        format = excluded.format,
        model_version = excluded.model_version,
        install_path = excluded.install_path,
        status = excluded.status,
        lifecycle_state = excluded.lifecycle_state,
        compatibility = excluded.compatibility,
        storage_bytes = excluded.storage_bytes,
        expected_bytes = excluded.expected_bytes,
        sha256 = excluded.sha256,
        verified_sha256 = excluded.verified_sha256,
        last_successful_inference_at = excluded.last_successful_inference_at,
        last_inference_latency_ms = excluded.last_inference_latency_ms,
        last_tokens_per_sec = excluded.last_tokens_per_sec,
        last_inference_sample = excluded.last_inference_sample,
        error_message = excluded.error_message,
        installed_at = excluded.installed_at,
        updated_at = excluded.updated_at`
    ).run(
      rec.modelId,
      rec.name,
      rec.provider,
      rec.runtime,
      rec.format,
      rec.modelVersion,
      rec.installPath,
      rec.status,
      rec.lifecycleState,
      rec.compatibility,
      rec.storageBytes,
      rec.expectedBytes,
      rec.sha256,
      rec.verifiedSha256 ? 1 : 0,
      rec.lastSuccessfulInferenceAt,
      rec.lastInferenceLatencyMs,
      rec.lastTokensPerSec,
      rec.lastInferenceSample ?? null,
      rec.errorMessage ?? null,
      rec.installedAt,
      rec.updatedAt
    );
    return true;
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return false;
  }
}

export function listDbModelRegistryRecords(): DbModelRegistryRow[] {
  try {
    const db = getAetherDatabase();
    const rows = db
      .prepare("SELECT * FROM model_registry ORDER BY updated_at DESC")
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      modelId: String(r.model_id),
      name: String(r.name),
      provider: String(r.provider),
      runtime: String(r.runtime),
      format: String(r.format),
      modelVersion: String(r.model_version),
      installPath: String(r.install_path),
      status: String(r.status),
      lifecycleState: String(r.lifecycle_state),
      compatibility: String(r.compatibility),
      storageBytes: Number(r.storage_bytes ?? 0),
      expectedBytes: Number(r.expected_bytes ?? 0),
      sha256: String(r.sha256 ?? ""),
      verifiedSha256: Boolean(r.verified_sha256),
      lastSuccessfulInferenceAt:
        r.last_successful_inference_at != null ? Number(r.last_successful_inference_at) : null,
      lastInferenceLatencyMs:
        r.last_inference_latency_ms != null ? Number(r.last_inference_latency_ms) : null,
      lastTokensPerSec: r.last_tokens_per_sec != null ? Number(r.last_tokens_per_sec) : null,
      lastInferenceSample: r.last_inference_sample != null ? String(r.last_inference_sample) : null,
      errorMessage: r.error_message != null ? String(r.error_message) : null,
      installedAt: r.installed_at != null ? Number(r.installed_at) : null,
      updatedAt: Number(r.updated_at ?? Date.now()),
    }));
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export function deleteDbModelRegistryRecord(modelId: string): boolean {
  try {
    const db = getAetherDatabase();
    db.prepare("DELETE FROM model_registry WHERE model_id = ?").run(modelId);
    return true;
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return false;
  }
}

export function recordModelInstallationEvent(input: {
  modelId: string;
  eventType: string;
  status: string;
  bytesDownloaded?: number;
  sha256?: string;
  errorMessage?: string;
}): void {
  try {
    const db = getAetherDatabase();
    db.prepare(
      `INSERT INTO model_installation_records
       (model_id, event_type, status, bytes_downloaded, sha256, error_message, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      input.modelId,
      input.eventType,
      input.status,
      input.bytesDownloaded ?? 0,
      input.sha256 ?? null,
      input.errorMessage ?? null,
      Date.now()
    );
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
  }
}

export function upsertDbProviderConfig(input: {
  providerId: string;
  name: string;
  category: string;
  connected: boolean;
  enabled: boolean;
  maskedKey?: string;
  endpointUrl?: string;
  modelName?: string;
  permissions: Record<string, boolean>;
  lastTestedAt?: number;
  lastTestStatus?: string;
  lastTestMessage?: string;
  lastLatencyMs?: number;
  usageCount: number;
  updatedAt: number;
}): void {
  try {
    const db = getAetherDatabase();
    // Never store raw API keys in database tables; maskedKey only (e.g. sk-•••abcd)
    db.prepare(
      `INSERT INTO provider_configs (
        provider_id, name, category, connected, enabled, masked_key, endpoint_url,
        model_name, permissions_json, last_tested_at, last_test_status,
        last_test_message, last_latency_ms, usage_count, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(provider_id) DO UPDATE SET
        name = excluded.name,
        category = excluded.category,
        connected = excluded.connected,
        enabled = excluded.enabled,
        masked_key = excluded.masked_key,
        endpoint_url = excluded.endpoint_url,
        model_name = excluded.model_name,
        permissions_json = excluded.permissions_json,
        last_tested_at = excluded.last_tested_at,
        last_test_status = excluded.last_test_status,
        last_test_message = excluded.last_test_message,
        last_latency_ms = excluded.last_latency_ms,
        usage_count = excluded.usage_count,
        updated_at = excluded.updated_at`
    ).run(
      input.providerId,
      input.name,
      input.category,
      input.connected ? 1 : 0,
      input.enabled ? 1 : 0,
      input.maskedKey ?? null,
      input.endpointUrl ?? null,
      input.modelName ?? null,
      JSON.stringify(input.permissions),
      input.lastTestedAt ?? null,
      input.lastTestStatus ?? null,
      input.lastTestMessage ?? null,
      input.lastLatencyMs ?? null,
      input.usageCount,
      input.updatedAt
    );
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
  }
}

export function syncDbConversations(
  conversations: Array<{
    id: string;
    title: string;
    projectId?: string;
    pinned?: boolean;
    archived?: boolean;
    messages: unknown[];
    updatedAt: number;
  }>
): void {
  try {
    const db = getAetherDatabase();
    const stmt = db.prepare(
      `INSERT INTO conversations (
        id, title, project_id, pinned, archived, message_count, messages_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        project_id = excluded.project_id,
        pinned = excluded.pinned,
        archived = excluded.archived,
        message_count = excluded.message_count,
        messages_json = excluded.messages_json,
        updated_at = excluded.updated_at`
    );
    db.exec("BEGIN");
    try {
      for (const conv of conversations) {
        stmt.run(
          conv.id,
          conv.title,
          conv.projectId ?? null,
          conv.pinned ? 1 : 0,
          conv.archived ? 1 : 0,
          Array.isArray(conv.messages) ? conv.messages.length : 0,
          JSON.stringify(conv.messages ?? []),
          conv.updatedAt
        );
      }
      db.exec("COMMIT");
    } catch (inner) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore rollback failure
      }
      throw inner;
    }
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
  }
}

export function deleteDbConversation(id: string): void {
  try {
    const db = getAetherDatabase();
    db.prepare("DELETE FROM conversations WHERE id = ?").run(id);
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
  }
}

export function listDbConversationsRaw(): Array<{
  id: string;
  title: string;
  projectId?: string;
  pinned: boolean;
  archived: boolean;
  messages: unknown[];
  updatedAt: number;
}> {
  try {
    const db = getAetherDatabase();
    const rows = db
      .prepare("SELECT * FROM conversations ORDER BY pinned DESC, updated_at DESC LIMIT 100")
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      projectId: r.project_id != null ? String(r.project_id) : undefined,
      pinned: Boolean(r.pinned),
      archived: Boolean(r.archived),
      messages: JSON.parse(String(r.messages_json || "[]")) as unknown[],
      updatedAt: Number(r.updated_at ?? Date.now()),
    }));
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export function upsertDbBrainMemory(item: {
  id: string;
  category: string;
  content: string;
  tags: string[];
  source: string;
  confidence: number;
  verified: boolean;
  createdAt: number;
  updatedAt: number;
}): void {
  try {
    const db = getAetherDatabase();
    db.prepare(
      `INSERT INTO brain_memories (
        id, category, content, tags_json, source, confidence, verified, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        category = excluded.category,
        content = excluded.content,
        tags_json = excluded.tags_json,
        confidence = excluded.confidence,
        verified = excluded.verified,
        updated_at = excluded.updated_at`
    ).run(
      item.id,
      item.category,
      item.content,
      JSON.stringify(item.tags ?? []),
      item.source,
      item.confidence,
      item.verified ? 1 : 0,
      item.createdAt,
      item.updatedAt
    );
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
  }
}

export function deleteDbBrainMemory(id: string): void {
  try {
    const db = getAetherDatabase();
    db.prepare("DELETE FROM brain_memories WHERE id = ?").run(id);
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
  }
}

export function clearDbBrainMemories(category?: string): void {
  try {
    const db = getAetherDatabase();
    if (category) {
      db.prepare("DELETE FROM brain_memories WHERE category = ?").run(category);
    } else {
      db.prepare("DELETE FROM brain_memories").run();
    }
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
  }
}

export function listDbBrainMemories(): Array<{
  id: string;
  category: string;
  content: string;
  tags: string[];
  source: string;
  confidence: number;
  verified: boolean;
  createdAt: number;
  updatedAt: number;
}> {
  try {
    const db = getAetherDatabase();
    const rows = db
      .prepare("SELECT * FROM brain_memories ORDER BY updated_at DESC LIMIT 250")
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      category: String(r.category),
      content: String(r.content),
      tags: JSON.parse(String(r.tags_json || "[]")) as string[],
      source: String(r.source),
      confidence: Number(r.confidence ?? 0.85),
      verified: Boolean(r.verified),
      createdAt: Number(r.created_at ?? Date.now()),
      updatedAt: Number(r.updated_at ?? Date.now()),
    }));
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

function mapKnowledgeEntryRow(r: Record<string, unknown>): DbKnowledgeEntryRow {
  let tags: string[] = [];
  let history: DbKnowledgeEntryRow["history"] = [];
  try {
    tags = JSON.parse(String(r.tags_json || "[]")) as string[];
  } catch {
    tags = [];
  }
  try {
    history = JSON.parse(String(r.history_json || "[]")) as DbKnowledgeEntryRow["history"];
  } catch {
    history = [];
  }
  return {
    id: String(r.id),
    title: String(r.title),
    domain: String(r.domain),
    sourceKind: String(r.source_kind),
    sourceUrl: r.source_url ? String(r.source_url) : undefined,
    sourceFileName: r.source_file_name ? String(r.source_file_name) : undefined,
    sourceFilePath: r.source_file_path ? String(r.source_file_path) : undefined,
    level: String(r.level),
    language: String(r.language || "en"),
    contentType: String(r.content_type || "text"),
    content: String(r.content),
    citation: String(r.citation),
    tags: Array.isArray(tags) ? tags : [],
    contentHash: String(r.content_hash),
    version: Number(r.version ?? 1),
    verified: Boolean(r.verified),
    chunkCount: Number(r.chunk_count ?? 0),
    embeddingModel: String(r.embedding_model || "offline-hash-v1"),
    history: Array.isArray(history) ? history : [],
    createdAt: Number(r.created_at ?? Date.now()),
    updatedAt: Number(r.updated_at ?? Date.now()),
  };
}

function mapKnowledgeChunkRow(r: Record<string, unknown>): DbKnowledgeChunkRow {
  let vector: number[] = [];
  try {
    const parsed = JSON.parse(String(r.vector_json || "[]"));
    if (Array.isArray(parsed)) vector = parsed.map((n) => Number(n) || 0);
  } catch {
    vector = [];
  }
  return {
    id: String(r.id),
    entryId: String(r.entry_id),
    chunkIndex: Number(r.chunk_index ?? 0),
    content: String(r.content),
    tokenEstimate: Number(r.token_estimate ?? 0),
    vector,
    embeddingDim: Number(r.embedding_dim ?? vector.length),
    createdAt: Number(r.created_at ?? Date.now()),
    updatedAt: Number(r.updated_at ?? Date.now()),
  };
}

export function upsertDbKnowledgeEntryWithChunks(
  entry: DbKnowledgeEntryRow,
  chunks: Array<Omit<DbKnowledgeChunkRow, "entryId">>
): void {
  try {
    const db = getAetherDatabase();
    db.exec("BEGIN");
    try {
      db.prepare(
        `INSERT INTO knowledge_entries (
          id, title, domain, source_kind, source_url, source_file_name, source_file_path,
          level, language, content_type, content, citation, tags_json, content_hash,
          version, verified, chunk_count, embedding_model, history_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          domain = excluded.domain,
          source_kind = excluded.source_kind,
          source_url = excluded.source_url,
          source_file_name = excluded.source_file_name,
          source_file_path = excluded.source_file_path,
          level = excluded.level,
          language = excluded.language,
          content_type = excluded.content_type,
          content = excluded.content,
          citation = excluded.citation,
          tags_json = excluded.tags_json,
          content_hash = excluded.content_hash,
          version = excluded.version,
          verified = excluded.verified,
          chunk_count = excluded.chunk_count,
          embedding_model = excluded.embedding_model,
          history_json = excluded.history_json,
          updated_at = excluded.updated_at`
      ).run(
        entry.id,
        entry.title,
        entry.domain,
        entry.sourceKind,
        entry.sourceUrl ?? null,
        entry.sourceFileName ?? null,
        entry.sourceFilePath ?? null,
        entry.level,
        entry.language || "en",
        entry.contentType || "text",
        entry.content,
        entry.citation,
        JSON.stringify(entry.tags ?? []),
        entry.contentHash,
        entry.version,
        entry.verified ? 1 : 0,
        chunks.length,
        entry.embeddingModel || "offline-hash-v1",
        JSON.stringify(entry.history ?? []),
        entry.createdAt,
        entry.updatedAt
      );

      db.prepare("DELETE FROM knowledge_chunks WHERE entry_id = ?").run(entry.id);
      const insertChunk = db.prepare(
        `INSERT INTO knowledge_chunks (
          id, entry_id, chunk_index, content, token_estimate, vector_json, embedding_dim, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const ch of chunks) {
        insertChunk.run(
          ch.id,
          entry.id,
          ch.chunkIndex,
          ch.content,
          ch.tokenEstimate,
          JSON.stringify(ch.vector ?? []),
          ch.embeddingDim,
          ch.createdAt,
          ch.updatedAt
        );
      }
      db.exec("COMMIT");
    } catch (innerErr) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore rollback failure
      }
      throw innerErr;
    }
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
  }
}

export function listDbKnowledgeEntries(): DbKnowledgeEntryRow[] {
  try {
    const db = getAetherDatabase();
    const rows = db
      .prepare("SELECT * FROM knowledge_entries ORDER BY updated_at DESC")
      .all() as Array<Record<string, unknown>>;
    return rows.map(mapKnowledgeEntryRow);
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export function getDbKnowledgeEntryWithChunks(entryId: string): {
  entry: DbKnowledgeEntryRow;
  chunks: DbKnowledgeChunkRow[];
} | null {
  try {
    const db = getAetherDatabase();
    const row = db
      .prepare("SELECT * FROM knowledge_entries WHERE id = ?")
      .get(entryId) as Record<string, unknown> | undefined;
    if (!row) return null;
    const chunkRows = db
      .prepare("SELECT * FROM knowledge_chunks WHERE entry_id = ? ORDER BY chunk_index ASC")
      .all(entryId) as Array<Record<string, unknown>>;
    return {
      entry: mapKnowledgeEntryRow(row),
      chunks: chunkRows.map(mapKnowledgeChunkRow),
    };
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return null;
  }
}

export function listAllDbKnowledgeChunks(): DbKnowledgeChunkRow[] {
  try {
    const db = getAetherDatabase();
    const rows = db
      .prepare("SELECT * FROM knowledge_chunks ORDER BY entry_id ASC, chunk_index ASC")
      .all() as Array<Record<string, unknown>>;
    return rows.map(mapKnowledgeChunkRow);
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export function deleteDbKnowledgeEntry(entryId: string): {
  deleted: boolean;
  deletedChunks: number;
  sourceFilePath?: string;
} {
  try {
    const db = getAetherDatabase();
    const existing = db
      .prepare("SELECT source_file_path FROM knowledge_entries WHERE id = ?")
      .get(entryId) as { source_file_path?: string | null } | undefined;
    const chunkCountRow = db
      .prepare("SELECT COUNT(*) AS c FROM knowledge_chunks WHERE entry_id = ?")
      .get(entryId) as { c?: number } | undefined;
    const deletedChunks = Number(chunkCountRow?.c ?? 0);
    const result = db.prepare("DELETE FROM knowledge_entries WHERE id = ?").run(entryId);
    return {
      deleted: Number(result.changes ?? 0) > 0,
      deletedChunks,
      sourceFilePath: existing?.source_file_path ? String(existing.source_file_path) : undefined,
    };
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return { deleted: false, deletedChunks: 0 };
  }
}

export function upsertDbLearningJob(job: DbLearningJobRow): void {
  try {
    const db = getAetherDatabase();
    db.prepare(
      `INSERT INTO learning_jobs (
        id, source_type, source_label, status, progress_percent, chunks_created, entry_id, error_message, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        status = excluded.status,
        progress_percent = excluded.progress_percent,
        chunks_created = excluded.chunks_created,
        entry_id = excluded.entry_id,
        error_message = excluded.error_message,
        updated_at = excluded.updated_at`
    ).run(
      job.id,
      job.sourceType,
      job.sourceLabel.slice(0, 260),
      job.status,
      job.progressPercent,
      job.chunksCreated,
      job.entryId ?? null,
      job.errorMessage ? job.errorMessage.slice(0, 500) : null,
      job.createdAt,
      job.updatedAt
    );
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
  }
}

export function listDbLearningJobs(limit = 30): DbLearningJobRow[] {
  try {
    const db = getAetherDatabase();
    const rows = db
      .prepare("SELECT * FROM learning_jobs ORDER BY created_at DESC LIMIT ?")
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      sourceType: String(r.source_type) as DbLearningJobRow["sourceType"],
      sourceLabel: String(r.source_label),
      status: String(r.status) as DbLearningJobRow["status"],
      progressPercent: Number(r.progress_percent ?? 0),
      chunksCreated: Number(r.chunks_created ?? 0),
      entryId: r.entry_id ? String(r.entry_id) : undefined,
      errorMessage: r.error_message ? String(r.error_message) : undefined,
      createdAt: Number(r.created_at ?? Date.now()),
      updatedAt: Number(r.updated_at ?? Date.now()),
    }));
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export function recordSystemDiagnostic(input: {
  id?: string;
  component: string;
  status: "ok" | "warn" | "error";
  summary: string;
  details?: Record<string, unknown>;
}): void {
  try {
    const db = getAetherDatabase();
    const id = input.id ?? `${input.component}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    db.prepare(
      `INSERT INTO system_diagnostics (id, component, status, summary, details_json, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         status = excluded.status,
         summary = excluded.summary,
         details_json = excluded.details_json,
         recorded_at = excluded.recorded_at`
    ).run(
      id,
      input.component,
      input.status,
      input.summary.slice(0, 400),
      JSON.stringify(input.details ?? {}),
      Date.now()
    );
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
  }
}

export function listSystemDiagnostics(limit = 30): DbDiagnosticRow[] {
  try {
    const db = getAetherDatabase();
    const rows = db
      .prepare("SELECT * FROM system_diagnostics ORDER BY recorded_at DESC LIMIT ?")
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      component: String(r.component),
      status: String(r.status),
      summary: String(r.summary),
      detailsJson: String(r.details_json || "{}"),
      recordedAt: Number(r.recorded_at ?? 0),
    }));
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export async function createDatabaseBackup(label?: string): Promise<DatabaseBackupInfo> {
  const db = getAetherDatabase();
  const backupDir = getBackupDir();
  fs.mkdirSync(backupDir, { recursive: true });
  const safeLabel = (label || "manual").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) || "manual";
  const fileName = `aether-${safeLabel}-${Date.now()}.db`;
  const destPath = path.resolve(backupDir, fileName);
  if (!destPath.startsWith(backupDir + path.sep)) {
    throw new Error("Unsafe backup destination path.");
  }
  await backup(db, destPath);
  const st = fs.statSync(destPath);
  return {
    fileName,
    filePath: destPath,
    sizeBytes: st.size,
    createdAt: Date.now(),
  };
}

export function listDatabaseBackups(): DatabaseBackupInfo[] {
  const backupDir = getBackupDir();
  if (!fs.existsSync(backupDir)) return [];
  return fs
    .readdirSync(backupDir)
    .filter((f) => f.endsWith(".db"))
    .map((fileName) => {
      const filePath = path.join(backupDir, fileName);
      const st = fs.statSync(filePath);
      return {
        fileName,
        filePath,
        sizeBytes: st.size,
        createdAt: st.mtimeMs,
      };
    })
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function restoreDatabaseFromBackup(fileName: string): {
  ok: boolean;
  restoredFrom: string;
  schemaVersion: number;
} {
  const backupDir = getBackupDir();
  const cleanName = path.basename(fileName);
  const sourcePath = path.resolve(backupDir, cleanName);
  if (!sourcePath.startsWith(backupDir + path.sep) || !fs.existsSync(sourcePath)) {
    throw new Error("Backup file not found.");
  }

  // Verify integrity of backup file before swapping
  const verifyDb = new DatabaseSync(sourcePath, { readOnly: true });
  try {
    const check = verifyDb.prepare("PRAGMA integrity_check").get() as { integrity_check?: string };
    if (check?.integrity_check !== "ok") {
      throw new Error("Backup file failed SQLite integrity_check.");
    }
  } finally {
    verifyDb.close();
  }

  const dbPath = getDatabasePath();
  closeAetherDatabase();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  for (const suffix of ["-wal", "-shm"]) {
    if (fs.existsSync(`${dbPath}${suffix}`)) {
      fs.rmSync(`${dbPath}${suffix}`, { force: true });
    }
  }
  fs.copyFileSync(sourcePath, dbPath);
  const reopened = initializeAetherDatabase();
  if (!reopened.ok) {
    throw new Error(reopened.error || "Failed to reopen restored database.");
  }
  return {
    ok: true,
    restoredFrom: cleanName,
    schemaVersion: reopened.schemaVersion,
  };
}

export function getDatabaseStatusSnapshot(): DatabaseStatusSnapshot {
  const dbPath = getDatabasePath();
  const cloudSqlStatus = {
    available: false,
    reasonCode: "NO_VALID_PROJECT",
    reason:
      "Cloud SQL is disabled; primary local ACID persistence uses Node.js 22 built-in node:sqlite (WAL) with provisioned Firebase Firestore hybrid sync.",
  };

  try {
    const db = getAetherDatabase();
    const journalRow = db.prepare("PRAGMA journal_mode").get() as { journal_mode?: string };
    const integrityRow = db.prepare("PRAGMA integrity_check").get() as { integrity_check?: string };
    const migrations = (
      db.prepare("SELECT version, name, applied_at FROM schema_migrations ORDER BY version ASC").all() as Array<{
        version: number;
        name: string;
        applied_at: number;
      }>
    ).map((r) => ({
      version: Number(r.version),
      name: String(r.name),
      appliedAt: Number(r.applied_at),
    }));

    const tables = [
      "app_settings",
      "model_registry",
      "model_installation_records",
      "provider_configs",
      "conversations",
      "brain_memories",
      "knowledge_index",
      "knowledge_entries",
      "knowledge_chunks",
      "learning_jobs",
      "task_records",
      "system_diagnostics",
    ];
    const tableCounts: Record<string, number> = {};
    for (const tbl of tables) {
      const cntRow = db.prepare(`SELECT COUNT(*) AS c FROM ${tbl}`).get() as { c?: number };
      tableCounts[tbl] = Number(cntRow?.c ?? 0);
    }

    const sizeBytes = fs.existsSync(dbPath) ? fs.statSync(dbPath).size : 0;

    return {
      connected: true,
      provider: "SQLite (Node.js 22 built-in node:sqlite)",
      driver: "node:sqlite DatabaseSync (WAL)",
      databasePath: dbPath,
      sizeBytes,
      journalMode: String(journalRow?.journal_mode ?? "wal"),
      integrityStatus: String(integrityRow?.integrity_check ?? "ok"),
      schemaVersion: migrations.length > 0 ? migrations[migrations.length - 1].version : 0,
      migrations,
      cloudSqlStatus,
      tableCounts,
      lastError: null,
      checkedAt: Date.now(),
    };
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return {
      connected: false,
      provider: "SQLite (Node.js 22 built-in node:sqlite)",
      driver: "node:sqlite DatabaseSync (WAL)",
      databasePath: dbPath,
      sizeBytes: fs.existsSync(dbPath) ? fs.statSync(dbPath).size : 0,
      journalMode: "unknown",
      integrityStatus: "error",
      schemaVersion: 0,
      migrations: [],
      cloudSqlStatus,
      tableCounts: {},
      lastError: lastDbError,
      checkedAt: Date.now(),
    };
  }
}
