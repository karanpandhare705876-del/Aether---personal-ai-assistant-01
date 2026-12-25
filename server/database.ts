import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, backup } from "node:sqlite";
import { computeMultilingualEmbedding, cosineSimilarity } from "./semanticEmbeddings.ts";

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

export interface DbAcquisitionSourceRow {
  id: string;
  sourceProvider: string;
  resourceType: "dataset" | "model" | "paper" | "documentation" | "book" | "repo" | "web_corpus";
  externalId: string;
  title: string;
  category: string;
  url: string;
  downloadUrlsJson: string;
  version: string;
  license: string;
  licenseVerified: boolean;
  restrictions: string;
  format: string;
  runtime: string;
  estimatedBytes: number;
  checksum: string;
  metadataJson: string;
  discoveredAt: number;
  updatedAt: number;
}

export interface DbOpenDatasetRow {
  id: string;
  sourceId: string;
  sourceProvider: string;
  externalId: string;
  title: string;
  category: string;
  version: string;
  license: string;
  licenseRestrictions: string;
  sourceUrl: string;
  downloadUrl: string;
  format: string;
  storagePath: string;
  rawBytes: number;
  downloadedBytes: number;
  totalBytes: number;
  extractedRecords: number;
  duplicatesSkipped: number;
  rejectedRecords: number;
  checksumSha256: string;
  expectedSha256: string;
  checksumVerified: boolean;
  etag: string;
  resumeSupported: boolean;
  status:
    | "discovered"
    | "queued"
    | "downloading"
    | "paused"
    | "verifying"
    | "ingesting"
    | "ready"
    | "duplicate"
    | "failed"
    | "deleted";
  fineTuneJsonlPath: string;
  duplicateOf: string | null;
  errorMessage: string | null;
  metadataJson: string;
  deletedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface DbDatasetRecordRow {
  id: string;
  datasetId: string;
  recordIndex: number;
  category: string;
  title: string;
  instruction: string;
  inputText: string;
  outputText: string;
  contentText: string;
  language: string;
  qualityScore: number;
  contentHash: string;
  metadataJson: string;
  vectorJson: string;
  createdAt: number;
}

export interface DbAcquisitionModelRow {
  id: string;
  sourceProvider: string;
  repoId: string;
  name: string;
  architecture: string;
  parameterCount: string;
  quantization: string;
  format: "GGUF" | "MLC-WebGPU" | "Safetensors" | "ONNX" | "Other";
  supportedRuntime: "llama.cpp" | "WebLLM-WebGPU" | "Transformers-Python" | "Catalog-Only";
  license: string;
  usageRestrictions: string;
  downloadBytes: number;
  minRamMb: number;
  minStorageMb: number;
  languagesJson: string;
  capabilitiesJson: string;
  isCompatibleHost: boolean;
  compatibilityReason: string;
  downloadUrl: string;
  fileName: string;
  sha256: string;
  status: "discovered" | "registered" | "installed" | "incompatible" | "blocked";
  localModelId: string | null;
  metadataJson: string;
  discoveredAt: number;
  updatedAt: number;
}

export interface DbAcquisitionJobRow {
  id: string;
  jobType: "dataset_download" | "dataset_ingest" | "dataset_update" | "model_download";
  targetId: string;
  title: string;
  status: "queued" | "running" | "paused" | "completed" | "failed" | "cancelled";
  progressPercent: number;
  downloadedBytes: number;
  totalBytes: number;
  recordsProcessed: number;
  attempts: number;
  maxAttempts: number;
  errorMessage: string | null;
  payloadJson: string;
  createdAt: number;
  updatedAt: number;
}

export interface DbKnowledgeSubjectRow {
  id: string;
  name: string;
  description: string;
  targetRecords: number;
  datasetCount: number;
  recordCount: number;
  verifiedCount: number;
  freshnessScore: number;
  confidenceAvg: number;
  contradictionsCount: number;
  gapLevel: "covered" | "partial" | "critical_gap";
  priorityRank: number;
  keywordsJson: string;
  updatedAt: number;
}

export interface DbKnowledgeGapRow {
  id: string;
  queryText: string;
  subjectId: string;
  category: string;
  frequency: number;
  status: "open" | "researching" | "resolved" | "failed" | "blocked";
  discoveredSourcesJson: string;
  resolvedDatasetId: string | null;
  errorMessage: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface DbFineTuneRunRow {
  id: string;
  name: string;
  baseModelId: string;
  baseModelRepo: string;
  method: "LoRA" | "QLoRA";
  configJson: string;
  trainCount: number;
  valCount: number;
  trainPath: string;
  valPath: string;
  scriptPath: string;
  outputDir: string;
  status: "prepared" | "blocked_hardware_or_runtime" | "running" | "completed" | "failed" | "rolled_back";
  hardwareReportJson: string;
  metricsJson: string;
  beforeEvalJson: string;
  afterEvalJson: string;
  resultingVersionId: string | null;
  errorMessage: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface DbModelVersionRow {
  id: string;
  baseModelId: string;
  versionTag: string;
  format: string;
  storagePath: string;
  runId: string | null;
  active: boolean;
  evalScore: number | null;
  notes: string;
  createdAt: number;
}

export interface DbEvaluationRunRow {
  id: string;
  mode: string;
  totalQuestions: number;
  retrievalAccuracy: number;
  answerRelevance: number;
  factualCorrectness: number;
  sourceQuality: number;
  calculationAccuracy: number;
  offlineSuccessRate: number;
  localLlmRate: number;
  hallucinationRate: number;
  resultsJson: string;
  createdAt: number;
}

export interface DbDatasetInventoryFileRow {
  id: string;
  filePath: string;
  fileName: string;
  folderGroup: string;
  detectedFormat: string;
  magicSignature: string;
  sizeBytes: number;
  detectedLanguagesJson: string;
  contentPreview: string;
  status: "indexed" | "pending" | "unsupported" | "failed" | "corrupted" | "skipped_duplicate";
  datasetId: string | null;
  extractedRecords: number;
  indexedChunks: number;
  license: string;
  errorReason: string | null;
  fileSha256: string;
  fileMtimeMs: number;
  lastInspectedAt: number;
}

export interface EnrichedDatasetRecord extends DbDatasetRecordRow {
  datasetTitle: string;
  datasetLicense: string;
  datasetUrl: string;
  datasetSource: string;
  datasetVersion: string;
  datasetAttribution: string;
  ftsRank?: number;
  semanticScore?: number;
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
  {
    version: 3,
    name: "003_open_source_acquisition_system",
    sql: `
      CREATE TABLE IF NOT EXISTS acquisition_sources (
        id TEXT PRIMARY KEY,
        source_provider TEXT NOT NULL,
        resource_type TEXT NOT NULL,
        external_id TEXT NOT NULL,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        url TEXT NOT NULL,
        download_urls_json TEXT NOT NULL DEFAULT '[]',
        version TEXT NOT NULL DEFAULT '1.0',
        license TEXT NOT NULL DEFAULT 'unknown',
        license_verified INTEGER NOT NULL DEFAULT 0,
        restrictions TEXT NOT NULL DEFAULT '',
        format TEXT NOT NULL DEFAULT 'unknown',
        runtime TEXT NOT NULL DEFAULT 'dataset',
        estimated_bytes INTEGER NOT NULL DEFAULT 0,
        checksum TEXT NOT NULL DEFAULT '',
        metadata_json TEXT NOT NULL DEFAULT '{}',
        discovered_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_acq_sources_provider ON acquisition_sources(source_provider, resource_type, updated_at DESC);

      CREATE TABLE IF NOT EXISTS open_datasets (
        id TEXT PRIMARY KEY,
        source_id TEXT NOT NULL,
        source_provider TEXT NOT NULL,
        external_id TEXT NOT NULL,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        version TEXT NOT NULL DEFAULT '1.0',
        license TEXT NOT NULL DEFAULT 'unknown',
        license_restrictions TEXT NOT NULL DEFAULT '',
        source_url TEXT NOT NULL,
        download_url TEXT NOT NULL,
        format TEXT NOT NULL DEFAULT 'jsonl',
        storage_path TEXT NOT NULL DEFAULT '',
        raw_bytes INTEGER NOT NULL DEFAULT 0,
        downloaded_bytes INTEGER NOT NULL DEFAULT 0,
        total_bytes INTEGER NOT NULL DEFAULT 0,
        extracted_records INTEGER NOT NULL DEFAULT 0,
        duplicates_skipped INTEGER NOT NULL DEFAULT 0,
        rejected_records INTEGER NOT NULL DEFAULT 0,
        checksum_sha256 TEXT NOT NULL DEFAULT '',
        expected_sha256 TEXT NOT NULL DEFAULT '',
        checksum_verified INTEGER NOT NULL DEFAULT 0,
        etag TEXT NOT NULL DEFAULT '',
        resume_supported INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'discovered',
        fine_tune_jsonl_path TEXT NOT NULL DEFAULT '',
        duplicate_of TEXT,
        error_message TEXT,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        deleted_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_open_datasets_status ON open_datasets(status, category, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_open_datasets_hash ON open_datasets(checksum_sha256);

      CREATE TABLE IF NOT EXISTS dataset_records (
        id TEXT PRIMARY KEY,
        dataset_id TEXT NOT NULL REFERENCES open_datasets(id) ON DELETE CASCADE,
        record_index INTEGER NOT NULL,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        instruction TEXT NOT NULL DEFAULT '',
        input_text TEXT NOT NULL DEFAULT '',
        output_text TEXT NOT NULL DEFAULT '',
        content_text TEXT NOT NULL,
        language TEXT NOT NULL DEFAULT 'en',
        quality_score REAL NOT NULL DEFAULT 0.8,
        content_hash TEXT NOT NULL,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        vector_json TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_dataset_records_ds ON dataset_records(dataset_id, record_index ASC);
      CREATE INDEX IF NOT EXISTS idx_dataset_records_hash ON dataset_records(content_hash);
      CREATE INDEX IF NOT EXISTS idx_dataset_records_cat ON dataset_records(category, quality_score DESC);

      CREATE VIRTUAL TABLE IF NOT EXISTS dataset_records_fts USING fts5(
        record_id UNINDEXED,
        dataset_id UNINDEXED,
        category UNINDEXED,
        title,
        content_text
      );

      CREATE TABLE IF NOT EXISTS acquisition_models (
        id TEXT PRIMARY KEY,
        source_provider TEXT NOT NULL,
        repo_id TEXT NOT NULL,
        name TEXT NOT NULL,
        architecture TEXT NOT NULL,
        parameter_count TEXT NOT NULL,
        quantization TEXT NOT NULL,
        format TEXT NOT NULL,
        supported_runtime TEXT NOT NULL,
        license TEXT NOT NULL,
        usage_restrictions TEXT NOT NULL DEFAULT '',
        download_bytes INTEGER NOT NULL DEFAULT 0,
        min_ram_mb INTEGER NOT NULL DEFAULT 0,
        min_storage_mb INTEGER NOT NULL DEFAULT 0,
        languages_json TEXT NOT NULL DEFAULT '[]',
        capabilities_json TEXT NOT NULL DEFAULT '[]',
        is_compatible_host INTEGER NOT NULL DEFAULT 0,
        compatibility_reason TEXT NOT NULL DEFAULT '',
        download_url TEXT NOT NULL,
        file_name TEXT NOT NULL,
        sha256 TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'discovered',
        local_model_id TEXT,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        discovered_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_acq_models_format ON acquisition_models(format, supported_runtime, updated_at DESC);

      CREATE TABLE IF NOT EXISTS acquisition_jobs (
        id TEXT PRIMARY KEY,
        job_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        title TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'queued',
        progress_percent INTEGER NOT NULL DEFAULT 0,
        downloaded_bytes INTEGER NOT NULL DEFAULT 0,
        total_bytes INTEGER NOT NULL DEFAULT 0,
        records_processed INTEGER NOT NULL DEFAULT 0,
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 3,
        error_message TEXT,
        payload_json TEXT NOT NULL DEFAULT '{}',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_acq_jobs_status ON acquisition_jobs(status, created_at ASC);
    `,
  },
  {
    version: 4,
    name: "004_autonomous_expansion_finetune_eval",
    sql: `
      CREATE TABLE IF NOT EXISTS knowledge_subjects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        target_records INTEGER NOT NULL DEFAULT 250,
        dataset_count INTEGER NOT NULL DEFAULT 0,
        record_count INTEGER NOT NULL DEFAULT 0,
        verified_count INTEGER NOT NULL DEFAULT 0,
        freshness_score REAL NOT NULL DEFAULT 0,
        confidence_avg REAL NOT NULL DEFAULT 0,
        contradictions_count INTEGER NOT NULL DEFAULT 0,
        gap_level TEXT NOT NULL DEFAULT 'critical_gap',
        priority_rank INTEGER NOT NULL DEFAULT 10,
        keywords_json TEXT NOT NULL DEFAULT '[]',
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS knowledge_gaps (
        id TEXT PRIMARY KEY,
        query_text TEXT NOT NULL,
        subject_id TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'educational',
        frequency INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'open',
        discovered_sources_json TEXT NOT NULL DEFAULT '[]',
        resolved_dataset_id TEXT,
        error_message TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_knowledge_gaps_status ON knowledge_gaps(status, frequency DESC, updated_at DESC);

      CREATE TABLE IF NOT EXISTS fine_tune_runs (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        base_model_id TEXT NOT NULL,
        base_model_repo TEXT NOT NULL,
        method TEXT NOT NULL DEFAULT 'LoRA',
        config_json TEXT NOT NULL DEFAULT '{}',
        train_count INTEGER NOT NULL DEFAULT 0,
        val_count INTEGER NOT NULL DEFAULT 0,
        train_path TEXT NOT NULL DEFAULT '',
        val_path TEXT NOT NULL DEFAULT '',
        script_path TEXT NOT NULL DEFAULT '',
        output_dir TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'prepared',
        hardware_report_json TEXT NOT NULL DEFAULT '{}',
        metrics_json TEXT NOT NULL DEFAULT '{}',
        before_eval_json TEXT NOT NULL DEFAULT '{}',
        after_eval_json TEXT NOT NULL DEFAULT '{}',
        resulting_version_id TEXT,
        error_message TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_finetune_runs_created ON fine_tune_runs(created_at DESC);

      CREATE TABLE IF NOT EXISTS model_versions (
        id TEXT PRIMARY KEY,
        base_model_id TEXT NOT NULL,
        version_tag TEXT NOT NULL,
        format TEXT NOT NULL DEFAULT 'GGUF',
        storage_path TEXT NOT NULL DEFAULT '',
        run_id TEXT,
        active INTEGER NOT NULL DEFAULT 0,
        eval_score REAL,
        notes TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_model_versions_base ON model_versions(base_model_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS evaluation_runs (
        id TEXT PRIMARY KEY,
        mode TEXT NOT NULL,
        total_questions INTEGER NOT NULL,
        retrieval_accuracy REAL NOT NULL DEFAULT 0,
        answer_relevance REAL NOT NULL DEFAULT 0,
        factual_correctness REAL NOT NULL DEFAULT 0,
        source_quality REAL NOT NULL DEFAULT 0,
        calculation_accuracy REAL NOT NULL DEFAULT 0,
        offline_success_rate REAL NOT NULL DEFAULT 0,
        local_llm_rate REAL NOT NULL DEFAULT 0,
        hallucination_rate REAL NOT NULL DEFAULT 0,
        results_json TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_eval_runs_created ON evaluation_runs(created_at DESC);
    `,
  },
  {
    version: 5,
    name: "005_knowledge_pipeline_inventory",
    sql: `
      CREATE TABLE IF NOT EXISTS dataset_inventory_files (
        id TEXT PRIMARY KEY,
        file_path TEXT UNIQUE NOT NULL,
        file_name TEXT NOT NULL,
        folder_group TEXT NOT NULL DEFAULT 'datasets',
        detected_format TEXT NOT NULL,
        magic_signature TEXT NOT NULL DEFAULT '',
        size_bytes INTEGER NOT NULL DEFAULT 0,
        detected_languages_json TEXT NOT NULL DEFAULT '[]',
        content_preview TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL,
        dataset_id TEXT,
        extracted_records INTEGER NOT NULL DEFAULT 0,
        indexed_chunks INTEGER NOT NULL DEFAULT 0,
        license TEXT NOT NULL DEFAULT 'unknown',
        error_reason TEXT,
        file_sha256 TEXT NOT NULL DEFAULT '',
        file_mtime_ms INTEGER NOT NULL DEFAULT 0,
        last_inspected_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_inventory_status ON dataset_inventory_files(status, last_inspected_at DESC);
      CREATE INDEX IF NOT EXISTS idx_inventory_sha ON dataset_inventory_files(file_sha256);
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
  db.exec("PRAGMA temp_store = MEMORY;");
  db.exec("PRAGMA cache_size = -16000;");
  db.exec("PRAGMA mmap_size = 67108864;");
  runMigrations(db);
  dbInstance = db;
  lastDbError = null;
  return db;
}

export function verifyAndRepairFts5Consistency(): {
  ok: boolean;
  recordsCount: number;
  ftsCountBefore: number;
  ftsCountAfter: number;
  repaired: boolean;
  error?: string;
} {
  try {
    const db = getAetherDatabase();
    const recRow = db.prepare("SELECT COUNT(*) AS c FROM dataset_records").get() as { c?: number } | undefined;
    const ftsRow = db.prepare("SELECT COUNT(*) AS c FROM dataset_records_fts").get() as { c?: number } | undefined;
    const recordsCount = Number(recRow?.c ?? 0);
    const ftsCountBefore = Number(ftsRow?.c ?? 0);

    let integrityOk = true;
    try {
      db.exec("INSERT INTO dataset_records_fts(dataset_records_fts) VALUES('integrity-check');");
    } catch {
      integrityOk = false;
    }

    if (integrityOk && recordsCount === ftsCountBefore) {
      return {
        ok: true,
        recordsCount,
        ftsCountBefore,
        ftsCountAfter: ftsCountBefore,
        repaired: false,
      };
    }

    db.exec("BEGIN");
    try {
      db.exec("DELETE FROM dataset_records_fts;");
      db.exec(
        `INSERT INTO dataset_records_fts (record_id, dataset_id, category, title, content_text)
         SELECT id, dataset_id, category, title, content_text FROM dataset_records;`
      );
      db.exec("COMMIT");
    } catch (innerErr) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore rollback failure
      }
      throw innerErr;
    }

    const afterRow = db.prepare("SELECT COUNT(*) AS c FROM dataset_records_fts").get() as { c?: number } | undefined;
    const ftsCountAfter = Number(afterRow?.c ?? 0);
    return {
      ok: true,
      recordsCount,
      ftsCountBefore,
      ftsCountAfter,
      repaired: true,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "FTS5 verification failed.";
    lastDbError = msg;
    return {
      ok: false,
      recordsCount: 0,
      ftsCountBefore: 0,
      ftsCountAfter: 0,
      repaired: false,
      error: msg,
    };
  }
}

export function initializeAetherDatabase(): {
  ok: boolean;
  schemaVersion: number;
  databasePath: string;
  ftsRepaired?: boolean;
  error?: string;
} {
  try {
    const db = getAetherDatabase();
    const row = db
      .prepare("SELECT COALESCE(MAX(version), 0) AS ver FROM schema_migrations")
      .get() as { ver?: number };
    const fts = verifyAndRepairFts5Consistency();
    return {
      ok: true,
      schemaVersion: Number(row?.ver ?? 0),
      databasePath: getDatabasePath(),
      ftsRepaired: fts.repaired,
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

// --- Expansion Helpers: Subjects, Knowledge Gaps, Fine-Tuning, Model Versions, Evaluations ---

export function upsertKnowledgeSubjectsBatch(rows: DbKnowledgeSubjectRow[]): number {
  if (rows.length === 0) return 0;
  try {
    const db = getAetherDatabase();
    const stmt = db.prepare(
      `INSERT INTO knowledge_subjects (
        id, name, description, target_records, dataset_count, record_count,
        verified_count, freshness_score, confidence_avg, contradictions_count,
        gap_level, priority_rank, keywords_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        description = excluded.description,
        target_records = excluded.target_records,
        dataset_count = excluded.dataset_count,
        record_count = excluded.record_count,
        verified_count = excluded.verified_count,
        freshness_score = excluded.freshness_score,
        confidence_avg = excluded.confidence_avg,
        contradictions_count = excluded.contradictions_count,
        gap_level = excluded.gap_level,
        priority_rank = excluded.priority_rank,
        keywords_json = excluded.keywords_json,
        updated_at = excluded.updated_at`
    );
    db.exec("BEGIN");
    try {
      for (const r of rows) {
        stmt.run(
          r.id,
          r.name,
          r.description,
          r.targetRecords,
          r.datasetCount,
          r.recordCount,
          r.verifiedCount,
          r.freshnessScore,
          r.confidenceAvg,
          r.contradictionsCount,
          r.gapLevel,
          r.priorityRank,
          r.keywordsJson,
          r.updatedAt
        );
      }
      db.exec("COMMIT");
      return rows.length;
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore
      }
      throw err;
    }
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return 0;
  }
}

export function listKnowledgeSubjects(): DbKnowledgeSubjectRow[] {
  try {
    const db = getAetherDatabase();
    const rows = db
      .prepare("SELECT * FROM knowledge_subjects ORDER BY priority_rank ASC, record_count ASC")
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      description: String(r.description || ""),
      targetRecords: Number(r.target_records ?? 250),
      datasetCount: Number(r.dataset_count ?? 0),
      recordCount: Number(r.record_count ?? 0),
      verifiedCount: Number(r.verified_count ?? 0),
      freshnessScore: Number(r.freshness_score ?? 0),
      confidenceAvg: Number(r.confidence_avg ?? 0),
      contradictionsCount: Number(r.contradictions_count ?? 0),
      gapLevel: String(r.gap_level || "critical_gap") as DbKnowledgeSubjectRow["gapLevel"],
      priorityRank: Number(r.priority_rank ?? 10),
      keywordsJson: String(r.keywords_json || "[]"),
      updatedAt: Number(r.updated_at ?? 0),
    }));
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export function upsertKnowledgeGap(row: DbKnowledgeGapRow): boolean {
  try {
    const db = getAetherDatabase();
    db.prepare(
      `INSERT INTO knowledge_gaps (
        id, query_text, subject_id, category, frequency, status,
        discovered_sources_json, resolved_dataset_id, error_message, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        subject_id = excluded.subject_id,
        category = excluded.category,
        frequency = excluded.frequency,
        status = excluded.status,
        discovered_sources_json = excluded.discovered_sources_json,
        resolved_dataset_id = excluded.resolved_dataset_id,
        error_message = excluded.error_message,
        updated_at = excluded.updated_at`
    ).run(
      row.id,
      row.queryText.slice(0, 500),
      row.subjectId,
      row.category,
      row.frequency,
      row.status,
      row.discoveredSourcesJson,
      row.resolvedDatasetId,
      row.errorMessage ? row.errorMessage.slice(0, 500) : null,
      row.createdAt,
      row.updatedAt
    );
    return true;
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return false;
  }
}

export function listKnowledgeGaps(limit = 80): DbKnowledgeGapRow[] {
  try {
    const db = getAetherDatabase();
    const rows = db
      .prepare("SELECT * FROM knowledge_gaps ORDER BY updated_at DESC LIMIT ?")
      .all(Math.min(200, Math.max(1, limit))) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      queryText: String(r.query_text),
      subjectId: String(r.subject_id),
      category: String(r.category || "educational"),
      frequency: Number(r.frequency ?? 1),
      status: String(r.status || "open") as DbKnowledgeGapRow["status"],
      discoveredSourcesJson: String(r.discovered_sources_json || "[]"),
      resolvedDatasetId: r.resolved_dataset_id ? String(r.resolved_dataset_id) : null,
      errorMessage: r.error_message ? String(r.error_message) : null,
      createdAt: Number(r.created_at ?? 0),
      updatedAt: Number(r.updated_at ?? 0),
    }));
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export function upsertFineTuneRun(row: DbFineTuneRunRow): boolean {
  try {
    const db = getAetherDatabase();
    db.prepare(
      `INSERT INTO fine_tune_runs (
        id, name, base_model_id, base_model_repo, method, config_json,
        train_count, val_count, train_path, val_path, script_path, output_dir,
        status, hardware_report_json, metrics_json, before_eval_json, after_eval_json,
        resulting_version_id, error_message, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        status = excluded.status,
        train_count = excluded.train_count,
        val_count = excluded.val_count,
        train_path = excluded.train_path,
        val_path = excluded.val_path,
        script_path = excluded.script_path,
        output_dir = excluded.output_dir,
        hardware_report_json = excluded.hardware_report_json,
        metrics_json = excluded.metrics_json,
        before_eval_json = excluded.before_eval_json,
        after_eval_json = excluded.after_eval_json,
        resulting_version_id = excluded.resulting_version_id,
        error_message = excluded.error_message,
        updated_at = excluded.updated_at`
    ).run(
      row.id,
      row.name,
      row.baseModelId,
      row.baseModelRepo,
      row.method,
      row.configJson,
      row.trainCount,
      row.valCount,
      row.trainPath,
      row.valPath,
      row.scriptPath,
      row.outputDir,
      row.status,
      row.hardwareReportJson,
      row.metricsJson,
      row.beforeEvalJson,
      row.afterEvalJson,
      row.resultingVersionId,
      row.errorMessage ? row.errorMessage.slice(0, 600) : null,
      row.createdAt,
      row.updatedAt
    );
    return true;
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return false;
  }
}

export function listFineTuneRuns(limit = 40): DbFineTuneRunRow[] {
  try {
    const db = getAetherDatabase();
    const rows = db
      .prepare("SELECT * FROM fine_tune_runs ORDER BY created_at DESC LIMIT ?")
      .all(Math.min(100, Math.max(1, limit))) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      baseModelId: String(r.base_model_id),
      baseModelRepo: String(r.base_model_repo),
      method: String(r.method || "LoRA") as DbFineTuneRunRow["method"],
      configJson: String(r.config_json || "{}"),
      trainCount: Number(r.train_count ?? 0),
      valCount: Number(r.val_count ?? 0),
      trainPath: String(r.train_path || ""),
      valPath: String(r.val_path || ""),
      scriptPath: String(r.script_path || ""),
      outputDir: String(r.output_dir || ""),
      status: String(r.status || "prepared") as DbFineTuneRunRow["status"],
      hardwareReportJson: String(r.hardware_report_json || "{}"),
      metricsJson: String(r.metrics_json || "{}"),
      beforeEvalJson: String(r.before_eval_json || "{}"),
      afterEvalJson: String(r.after_eval_json || "{}"),
      resultingVersionId: r.resulting_version_id ? String(r.resulting_version_id) : null,
      errorMessage: r.error_message ? String(r.error_message) : null,
      createdAt: Number(r.created_at ?? 0),
      updatedAt: Number(r.updated_at ?? 0),
    }));
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export function upsertModelVersion(row: DbModelVersionRow): boolean {
  try {
    const db = getAetherDatabase();
    if (row.active) {
      db.prepare("UPDATE model_versions SET active = 0 WHERE base_model_id = ?").run(row.baseModelId);
    }
    db.prepare(
      `INSERT INTO model_versions (
        id, base_model_id, version_tag, format, storage_path, run_id, active, eval_score, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        active = excluded.active,
        eval_score = excluded.eval_score,
        notes = excluded.notes`
    ).run(
      row.id,
      row.baseModelId,
      row.versionTag,
      row.format,
      row.storagePath,
      row.runId,
      row.active ? 1 : 0,
      row.evalScore,
      row.notes,
      row.createdAt
    );
    return true;
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return false;
  }
}

export function listModelVersions(baseModelId?: string): DbModelVersionRow[] {
  try {
    const db = getAetherDatabase();
    const rows = (
      baseModelId
        ? db
            .prepare("SELECT * FROM model_versions WHERE base_model_id = ? ORDER BY created_at DESC")
            .all(baseModelId)
        : db.prepare("SELECT * FROM model_versions ORDER BY created_at DESC LIMIT 80").all()
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      baseModelId: String(r.base_model_id),
      versionTag: String(r.version_tag),
      format: String(r.format),
      storagePath: String(r.storage_path || ""),
      runId: r.run_id ? String(r.run_id) : null,
      active: Boolean(r.active),
      evalScore: r.eval_score != null ? Number(r.eval_score) : null,
      notes: String(r.notes || ""),
      createdAt: Number(r.created_at ?? 0),
    }));
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export function insertEvaluationRun(row: DbEvaluationRunRow): boolean {
  try {
    const db = getAetherDatabase();
    db.prepare(
      `INSERT INTO evaluation_runs (
        id, mode, total_questions, retrieval_accuracy, answer_relevance,
        factual_correctness, source_quality, calculation_accuracy,
        offline_success_rate, local_llm_rate, hallucination_rate, results_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      row.id,
      row.mode,
      row.totalQuestions,
      row.retrievalAccuracy,
      row.answerRelevance,
      row.factualCorrectness,
      row.sourceQuality,
      row.calculationAccuracy,
      row.offlineSuccessRate,
      row.localLlmRate,
      row.hallucinationRate,
      row.resultsJson,
      row.createdAt
    );
    return true;
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return false;
  }
}

export function listEvaluationRuns(limit = 20): DbEvaluationRunRow[] {
  try {
    const db = getAetherDatabase();
    const rows = db
      .prepare("SELECT * FROM evaluation_runs ORDER BY created_at DESC LIMIT ?")
      .all(Math.min(50, Math.max(1, limit))) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      mode: String(r.mode),
      totalQuestions: Number(r.total_questions ?? 0),
      retrievalAccuracy: Number(r.retrieval_accuracy ?? 0),
      answerRelevance: Number(r.answer_relevance ?? 0),
      factualCorrectness: Number(r.factual_correctness ?? 0),
      sourceQuality: Number(r.source_quality ?? 0),
      calculationAccuracy: Number(r.calculation_accuracy ?? 0),
      offlineSuccessRate: Number(r.offline_success_rate ?? 0),
      localLlmRate: Number(r.local_llm_rate ?? 0),
      hallucinationRate: Number(r.hallucination_rate ?? 0),
      resultsJson: String(r.results_json || "[]"),
      createdAt: Number(r.created_at ?? 0),
    }));
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export function countDatasetRecordsSampled(limitPerCategory = 200): DbDatasetRecordRow[] {
  try {
    const db = getAetherDatabase();
    const rows = db
      .prepare(
        `SELECT dr.* FROM dataset_records dr
         JOIN open_datasets od ON od.id = dr.dataset_id
         WHERE od.status = 'ready'
         ORDER BY dr.quality_score DESC, dr.created_at DESC
         LIMIT ?`
      )
      .all(limitPerCategory) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      datasetId: String(r.dataset_id),
      recordIndex: Number(r.record_index ?? 0),
      category: String(r.category),
      title: String(r.title),
      instruction: String(r.instruction || ""),
      inputText: String(r.input_text || ""),
      outputText: String(r.output_text || ""),
      contentText: String(r.content_text),
      language: String(r.language || "en"),
      qualityScore: Number(r.quality_score ?? 0.8),
      contentHash: String(r.content_hash),
      metadataJson: String(r.metadata_json || "{}"),
      vectorJson: String(r.vector_json || "[]"),
      createdAt: Number(r.created_at ?? 0),
    }));
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export function deleteDatasetRecordById(recordId: string): boolean {
  try {
    const db = getAetherDatabase();
    db.exec("BEGIN");
    try {
      db.prepare("DELETE FROM dataset_records_fts WHERE record_id = ?").run(recordId);
      const res = db.prepare("DELETE FROM dataset_records WHERE id = ?").run(recordId);
      db.exec("COMMIT");
      return Number(res.changes ?? 0) > 0;
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore
      }
      throw err;
    }
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return false;
  }
}

export function updateDatasetRecordById(
  recordId: string,
  patch: {
    title?: string;
    instruction?: string;
    outputText?: string;
    qualityScore?: number;
    quarantined?: boolean;
    verified?: boolean;
  }
): DbDatasetRecordRow | null {
  try {
    const db = getAetherDatabase();
    const existing = db
      .prepare("SELECT * FROM dataset_records WHERE id = ?")
      .get(recordId) as Record<string, unknown> | undefined;
    if (!existing) return null;

    const title = patch.title !== undefined ? patch.title : String(existing.title);
    const instruction =
      patch.instruction !== undefined ? patch.instruction : String(existing.instruction || "");
    const outputText =
      patch.outputText !== undefined ? patch.outputText : String(existing.output_text || "");
    const inputText = String(existing.input_text || "");
    const contentText = [
      instruction ? `Instruction/Question: ${instruction}` : "",
      inputText ? `Context: ${inputText}` : "",
      outputText ? `Answer/Output: ${outputText}` : "",
    ]
      .filter(Boolean)
      .join("\n")
      .trim() || String(existing.content_text);

    let meta: Record<string, unknown> = {};
    try {
      meta = JSON.parse(String(existing.metadata_json || "{}")) as Record<string, unknown>;
    } catch {
      meta = {};
    }
    if (patch.quarantined !== undefined) meta.quarantined = patch.quarantined;
    if (patch.verified !== undefined) meta.verified = patch.verified;
    meta.correctedAt = Date.now();

    const qualityScore =
      patch.qualityScore !== undefined
        ? Math.max(0, Math.min(1, patch.qualityScore))
        : patch.quarantined
        ? 0.05
        : Number(existing.quality_score ?? 0.8);

    db.exec("BEGIN");
    try {
      db.prepare(
        `UPDATE dataset_records
         SET title = ?, instruction = ?, output_text = ?, content_text = ?,
             quality_score = ?, metadata_json = ?
         WHERE id = ?`
      ).run(
        title,
        instruction,
        outputText,
        contentText,
        qualityScore,
        JSON.stringify(meta),
        recordId
      );
      db.prepare("DELETE FROM dataset_records_fts WHERE record_id = ?").run(recordId);
      db.prepare(
        `INSERT INTO dataset_records_fts (record_id, dataset_id, category, title, content_text)
         VALUES (?, ?, ?, ?, ?)`
      ).run(recordId, String(existing.dataset_id), String(existing.category), title, contentText);
      db.exec("COMMIT");
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore
      }
      throw err;
    }

    const updated = db
      .prepare("SELECT * FROM dataset_records WHERE id = ?")
      .get(recordId) as Record<string, unknown>;
    return {
      id: String(updated.id),
      datasetId: String(updated.dataset_id),
      recordIndex: Number(updated.record_index ?? 0),
      category: String(updated.category),
      title: String(updated.title),
      instruction: String(updated.instruction || ""),
      inputText: String(updated.input_text || ""),
      outputText: String(updated.output_text || ""),
      contentText: String(updated.content_text),
      language: String(updated.language || "en"),
      qualityScore: Number(updated.quality_score ?? 0.8),
      contentHash: String(updated.content_hash),
      metadataJson: String(updated.metadata_json || "{}"),
      vectorJson: String(updated.vector_json || "[]"),
      createdAt: Number(updated.created_at ?? 0),
    };
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return null;
  }
}

export function listDatasetQualityStats(): {
  totalRecords: number;
  highQualityRecords: number;
  lowQualityOrQuarantined: number;
  byCategory: Array<{ category: string; count: number; avgQuality: number }>;
} {
  try {
    const db = getAetherDatabase();
    const totals = db
      .prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN quality_score >= 0.7 THEN 1 ELSE 0 END) AS high_q,
                SUM(CASE WHEN quality_score < 0.4 THEN 1 ELSE 0 END) AS low_q
         FROM dataset_records dr
         JOIN open_datasets od ON od.id = dr.dataset_id
         WHERE od.status != 'deleted'`
      )
      .get() as { total?: number; high_q?: number; low_q?: number } | undefined;

    const cats = db
      .prepare(
        `SELECT dr.category AS category, COUNT(*) AS cnt, AVG(dr.quality_score) AS avg_q
         FROM dataset_records dr
         JOIN open_datasets od ON od.id = dr.dataset_id
         WHERE od.status != 'deleted'
         GROUP BY dr.category`
      )
      .all() as Array<{ category?: string; cnt?: number; avg_q?: number }>;

    return {
      totalRecords: Number(totals?.total ?? 0),
      highQualityRecords: Number(totals?.high_q ?? 0),
      lowQualityOrQuarantined: Number(totals?.low_q ?? 0),
      byCategory: cats.map((c) => ({
        category: String(c.category || "general"),
        count: Number(c.cnt ?? 0),
        avgQuality: Number(Number(c.avg_q ?? 0).toFixed(3)),
      })),
    };
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return { totalRecords: 0, highQualityRecords: 0, lowQualityOrQuarantined: 0, byCategory: [] };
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
        if (!Array.isArray(conv.messages) || conv.messages.length === 0) continue;
        stmt.run(
          conv.id,
          conv.title,
          conv.projectId ?? null,
          conv.pinned ? 1 : 0,
          conv.archived ? 1 : 0,
          conv.messages.length,
          JSON.stringify(conv.messages),
          conv.updatedAt
        );
      }
      db.exec("DELETE FROM conversations WHERE message_count = 0");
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
      .prepare("SELECT * FROM conversations WHERE message_count > 0 ORDER BY pinned DESC, updated_at DESC LIMIT 100")
      .all() as Array<Record<string, unknown>>;
    const out: Array<{
      id: string;
      title: string;
      projectId?: string;
      pinned: boolean;
      archived: boolean;
      messages: unknown[];
      updatedAt: number;
    }> = [];
    for (const r of rows) {
      let messages: unknown[] = [];
      try {
        const parsed = JSON.parse(String(r.messages_json || "[]"));
        messages = Array.isArray(parsed) ? parsed : [];
      } catch {
        messages = [];
      }
      if (messages.length === 0) continue;
      out.push({
        id: String(r.id),
        title: String(r.title),
        projectId: r.project_id != null ? String(r.project_id) : undefined,
        pinned: Boolean(r.pinned),
        archived: Boolean(r.archived),
        messages,
        updatedAt: Number(r.updated_at ?? Date.now()),
      });
    }
    return out;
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

export function listDbKnowledgeChunksForEntryIds(entryIds: string[]): DbKnowledgeChunkRow[] {
  if (!Array.isArray(entryIds) || entryIds.length === 0) return [];
  const cleanIds = [...new Set(entryIds.filter((id) => typeof id === "string" && id.length > 0))].slice(0, 64);
  if (cleanIds.length === 0) return [];
  try {
    const db = getAetherDatabase();
    const placeholders = cleanIds.map(() => "?").join(",");
    const rows = db
      .prepare(
        `SELECT * FROM knowledge_chunks WHERE entry_id IN (${placeholders}) ORDER BY entry_id ASC, chunk_index ASC`
      )
      .all(...cleanIds) as Array<Record<string, unknown>>;
    return rows.map(mapKnowledgeChunkRow);
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export function batchUpsertDbKnowledgeEntriesWithChunks(
  items: Array<{
    entry: DbKnowledgeEntryRow;
    chunks: Array<Omit<DbKnowledgeChunkRow, "entryId">>;
  }>
): { upsertedEntries: number; upsertedChunks: number } {
  if (!Array.isArray(items) || items.length === 0) {
    return { upsertedEntries: 0, upsertedChunks: 0 };
  }
  let upsertedEntries = 0;
  let upsertedChunks = 0;
  try {
    const db = getAetherDatabase();
    const upsertEntryStmt = db.prepare(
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
    );
    const deleteChunksStmt = db.prepare("DELETE FROM knowledge_chunks WHERE entry_id = ?");
    const insertChunkStmt = db.prepare(
      `INSERT INTO knowledge_chunks (
        id, entry_id, chunk_index, content, token_estimate, vector_json, embedding_dim, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    db.exec("BEGIN");
    try {
      for (const { entry, chunks } of items) {
        upsertEntryStmt.run(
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
        deleteChunksStmt.run(entry.id);
        for (const ch of chunks) {
          insertChunkStmt.run(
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
          upsertedChunks++;
        }
        upsertedEntries++;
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
  return { upsertedEntries, upsertedChunks };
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
      "acquisition_sources",
      "open_datasets",
      "dataset_records",
      "acquisition_models",
      "acquisition_jobs",
      "knowledge_subjects",
      "knowledge_gaps",
      "fine_tune_runs",
      "model_versions",
      "evaluation_runs",
      "dataset_inventory_files",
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

// --- Open-Source AI Acquisition System Persistence Helpers ---

export function upsertAcquisitionSourcesBatch(rows: DbAcquisitionSourceRow[]): number {
  if (rows.length === 0) return 0;
  try {
    const db = getAetherDatabase();
    const stmt = db.prepare(
      `INSERT INTO acquisition_sources (
        id, source_provider, resource_type, external_id, title, category, url,
        download_urls_json, version, license, license_verified, restrictions,
        format, runtime, estimated_bytes, checksum, metadata_json, discovered_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        category = excluded.category,
        url = excluded.url,
        download_urls_json = excluded.download_urls_json,
        version = excluded.version,
        license = excluded.license,
        license_verified = excluded.license_verified,
        restrictions = excluded.restrictions,
        format = excluded.format,
        runtime = excluded.runtime,
        estimated_bytes = excluded.estimated_bytes,
        checksum = excluded.checksum,
        metadata_json = excluded.metadata_json,
        updated_at = excluded.updated_at`
    );
    db.exec("BEGIN");
    try {
      for (const r of rows) {
        stmt.run(
          r.id,
          r.sourceProvider,
          r.resourceType,
          r.externalId,
          r.title,
          r.category,
          r.url,
          r.downloadUrlsJson,
          r.version,
          r.license,
          r.licenseVerified ? 1 : 0,
          r.restrictions,
          r.format,
          r.runtime,
          r.estimatedBytes,
          r.checksum,
          r.metadataJson,
          r.discoveredAt,
          r.updatedAt
        );
      }
      db.exec("COMMIT");
      return rows.length;
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore rollback failure
      }
      throw err;
    }
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return 0;
  }
}

export function listAcquisitionSources(filter?: {
  provider?: string;
  resourceType?: string;
  query?: string;
  limit?: number;
}): DbAcquisitionSourceRow[] {
  try {
    const db = getAetherDatabase();
    const clauses: string[] = [];
    const args: Array<string | number> = [];
    if (filter?.provider && filter.provider !== "all") {
      clauses.push("source_provider = ?");
      args.push(filter.provider);
    }
    if (filter?.resourceType && filter.resourceType !== "all") {
      clauses.push("resource_type = ?");
      args.push(filter.resourceType);
    }
    if (filter?.query?.trim()) {
      clauses.push("(LOWER(title) LIKE ? OR LOWER(external_id) LIKE ? OR LOWER(category) LIKE ?)");
      const like = `%${filter.query.trim().toLowerCase()}%`;
      args.push(like, like, like);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const limit = Math.min(200, Math.max(1, filter?.limit ?? 80));
    const rows = db
      .prepare(`SELECT * FROM acquisition_sources ${where} ORDER BY updated_at DESC LIMIT ?`)
      .all(...args, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      sourceProvider: String(r.source_provider),
      resourceType: String(r.resource_type) as DbAcquisitionSourceRow["resourceType"],
      externalId: String(r.external_id),
      title: String(r.title),
      category: String(r.category),
      url: String(r.url),
      downloadUrlsJson: String(r.download_urls_json || "[]"),
      version: String(r.version || "1.0"),
      license: String(r.license || "unknown"),
      licenseVerified: Boolean(r.license_verified),
      restrictions: String(r.restrictions || ""),
      format: String(r.format || "unknown"),
      runtime: String(r.runtime || "dataset"),
      estimatedBytes: Number(r.estimated_bytes ?? 0),
      checksum: String(r.checksum || ""),
      metadataJson: String(r.metadata_json || "{}"),
      discoveredAt: Number(r.discovered_at ?? 0),
      updatedAt: Number(r.updated_at ?? 0),
    }));
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export function getAcquisitionSourceById(id: string): DbAcquisitionSourceRow | null {
  try {
    const db = getAetherDatabase();
    const r = db.prepare("SELECT * FROM acquisition_sources WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      sourceProvider: String(r.source_provider),
      resourceType: String(r.resource_type) as DbAcquisitionSourceRow["resourceType"],
      externalId: String(r.external_id),
      title: String(r.title),
      category: String(r.category),
      url: String(r.url),
      downloadUrlsJson: String(r.download_urls_json || "[]"),
      version: String(r.version || "1.0"),
      license: String(r.license || "unknown"),
      licenseVerified: Boolean(r.license_verified),
      restrictions: String(r.restrictions || ""),
      format: String(r.format || "unknown"),
      runtime: String(r.runtime || "dataset"),
      estimatedBytes: Number(r.estimated_bytes ?? 0),
      checksum: String(r.checksum || ""),
      metadataJson: String(r.metadata_json || "{}"),
      discoveredAt: Number(r.discovered_at ?? 0),
      updatedAt: Number(r.updated_at ?? 0),
    };
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return null;
  }
}

function mapOpenDatasetRow(r: Record<string, unknown>): DbOpenDatasetRow {
  return {
    id: String(r.id),
    sourceId: String(r.source_id),
    sourceProvider: String(r.source_provider),
    externalId: String(r.external_id),
    title: String(r.title),
    category: String(r.category),
    version: String(r.version || "1.0"),
    license: String(r.license || "unknown"),
    licenseRestrictions: String(r.license_restrictions || ""),
    sourceUrl: String(r.source_url),
    downloadUrl: String(r.download_url),
    format: String(r.format || "jsonl"),
    storagePath: String(r.storage_path || ""),
    rawBytes: Number(r.raw_bytes ?? 0),
    downloadedBytes: Number(r.downloaded_bytes ?? 0),
    totalBytes: Number(r.total_bytes ?? 0),
    extractedRecords: Number(r.extracted_records ?? 0),
    duplicatesSkipped: Number(r.duplicates_skipped ?? 0),
    rejectedRecords: Number(r.rejected_records ?? 0),
    checksumSha256: String(r.checksum_sha256 || ""),
    expectedSha256: String(r.expected_sha256 || ""),
    checksumVerified: Boolean(r.checksum_verified),
    etag: String(r.etag || ""),
    resumeSupported: Boolean(r.resume_supported),
    status: String(r.status) as DbOpenDatasetRow["status"],
    fineTuneJsonlPath: String(r.fine_tune_jsonl_path || ""),
    duplicateOf: r.duplicate_of ? String(r.duplicate_of) : null,
    errorMessage: r.error_message ? String(r.error_message) : null,
    metadataJson: String(r.metadata_json || "{}"),
    deletedAt: r.deleted_at != null ? Number(r.deleted_at) : null,
    createdAt: Number(r.created_at ?? 0),
    updatedAt: Number(r.updated_at ?? 0),
  };
}

export function upsertOpenDataset(row: DbOpenDatasetRow): boolean {
  try {
    const db = getAetherDatabase();
    db.prepare(
      `INSERT INTO open_datasets (
        id, source_id, source_provider, external_id, title, category, version,
        license, license_restrictions, source_url, download_url, format, storage_path,
        raw_bytes, downloaded_bytes, total_bytes, extracted_records, duplicates_skipped,
        rejected_records, checksum_sha256, expected_sha256, checksum_verified, etag,
        resume_supported, status, fine_tune_jsonl_path, duplicate_of, error_message,
        metadata_json, deleted_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        category = excluded.category,
        version = excluded.version,
        license = excluded.license,
        license_restrictions = excluded.license_restrictions,
        source_url = excluded.source_url,
        download_url = excluded.download_url,
        format = excluded.format,
        storage_path = excluded.storage_path,
        raw_bytes = excluded.raw_bytes,
        downloaded_bytes = excluded.downloaded_bytes,
        total_bytes = excluded.total_bytes,
        extracted_records = excluded.extracted_records,
        duplicates_skipped = excluded.duplicates_skipped,
        rejected_records = excluded.rejected_records,
        checksum_sha256 = excluded.checksum_sha256,
        expected_sha256 = excluded.expected_sha256,
        checksum_verified = excluded.checksum_verified,
        etag = excluded.etag,
        resume_supported = excluded.resume_supported,
        status = excluded.status,
        fine_tune_jsonl_path = excluded.fine_tune_jsonl_path,
        duplicate_of = excluded.duplicate_of,
        error_message = excluded.error_message,
        metadata_json = excluded.metadata_json,
        deleted_at = excluded.deleted_at,
        updated_at = excluded.updated_at`
    ).run(
      row.id,
      row.sourceId,
      row.sourceProvider,
      row.externalId,
      row.title,
      row.category,
      row.version,
      row.license,
      row.licenseRestrictions,
      row.sourceUrl,
      row.downloadUrl,
      row.format,
      row.storagePath,
      row.rawBytes,
      row.downloadedBytes,
      row.totalBytes,
      row.extractedRecords,
      row.duplicatesSkipped,
      row.rejectedRecords,
      row.checksumSha256,
      row.expectedSha256,
      row.checksumVerified ? 1 : 0,
      row.etag,
      row.resumeSupported ? 1 : 0,
      row.status,
      row.fineTuneJsonlPath,
      row.duplicateOf,
      row.errorMessage,
      row.metadataJson,
      row.deletedAt,
      row.createdAt,
      row.updatedAt
    );
    return true;
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return false;
  }
}

export function getOpenDatasetById(id: string): DbOpenDatasetRow | null {
  try {
    const db = getAetherDatabase();
    const r = db.prepare("SELECT * FROM open_datasets WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    return r ? mapOpenDatasetRow(r) : null;
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return null;
  }
}

export function findOpenDatasetByChecksum(sha256: string, excludeId?: string): DbOpenDatasetRow | null {
  if (!sha256) return null;
  try {
    const db = getAetherDatabase();
    const r = excludeId
      ? (db
          .prepare(
            "SELECT * FROM open_datasets WHERE checksum_sha256 = ? AND id != ? AND status != 'deleted' LIMIT 1"
          )
          .get(sha256, excludeId) as Record<string, unknown> | undefined)
      : (db
          .prepare("SELECT * FROM open_datasets WHERE checksum_sha256 = ? AND status != 'deleted' LIMIT 1")
          .get(sha256) as Record<string, unknown> | undefined);
    return r ? mapOpenDatasetRow(r) : null;
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return null;
  }
}

export function findExistingOpenDatasetByIdentity(identity: {
  sourceId?: string;
  externalId?: string;
  sourceProvider?: string;
  downloadUrl?: string;
  sourceUrl?: string;
  title?: string;
}): DbOpenDatasetRow | null {
  try {
    const db = getAetherDatabase();
    const candidates = db
      .prepare(
        `SELECT * FROM open_datasets
         WHERE status != 'deleted' AND status != 'duplicate' AND duplicate_of IS NULL
         ORDER BY CASE WHEN status = 'ready' THEN 0 ELSE 1 END, updated_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const normTitle = (identity.title || "").trim().toLowerCase();
    const normDownload = (identity.downloadUrl || "").trim();
    const normSourceUrl = (identity.sourceUrl || "").trim();
    const normSourceId = (identity.sourceId || "").trim();
    const normExternalId = (identity.externalId || "").trim();

    for (const r of candidates) {
      const ds = mapOpenDatasetRow(r);
      if (normSourceId && ds.sourceId === normSourceId) return ds;
      if (normDownload && ds.downloadUrl === normDownload) return ds;
      if (
        normExternalId &&
        ds.externalId === normExternalId &&
        (!identity.sourceProvider || ds.sourceProvider === identity.sourceProvider)
      ) {
        return ds;
      }
      if (normSourceUrl && !normSourceUrl.startsWith("local://") && ds.sourceUrl === normSourceUrl) {
        return ds;
      }
      if (normTitle && ds.title.trim().toLowerCase() === normTitle && ds.status === "ready") {
        return ds;
      }
    }
    return null;
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return null;
  }
}

export function listOpenDatasets(options?: {
  includeDeleted?: boolean;
  includeDuplicates?: boolean;
  category?: string;
  limit?: number;
}): DbOpenDatasetRow[] {
  try {
    const db = getAetherDatabase();
    const clauses: string[] = [];
    const args: Array<string | number> = [];
    if (!options?.includeDeleted) {
      clauses.push("status != 'deleted'");
    }
    if (!options?.includeDuplicates) {
      clauses.push("status != 'duplicate'");
      clauses.push("duplicate_of IS NULL");
    }
    if (options?.category && options.category !== "all") {
      clauses.push("category = ?");
      args.push(options.category);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const limit = Math.min(200, Math.max(1, options?.limit ?? 100));
    const rows = db
      .prepare(`SELECT * FROM open_datasets ${where} ORDER BY updated_at DESC LIMIT ?`)
      .all(...args, limit) as Array<Record<string, unknown>>;
    return rows.map(mapOpenDatasetRow);
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export function countDuplicateOpenDatasets(): number {
  try {
    const db = getAetherDatabase();
    const row = db
      .prepare(
        "SELECT COUNT(*) AS c FROM open_datasets WHERE status != 'deleted' AND (status = 'duplicate' OR duplicate_of IS NOT NULL)"
      )
      .get() as { c?: number } | undefined;
    return Number(row?.c ?? 0);
  } catch {
    return 0;
  }
}

export function getDatasetRecordStatsByDataset(): Map<
  string,
  { actualCount: number; languages: Array<{ language: string; count: number }> }
> {
  const out = new Map<string, { actualCount: number; languages: Array<{ language: string; count: number }> }>();
  try {
    const db = getAetherDatabase();
    const rows = db
      .prepare(
        `SELECT dataset_id, language, COUNT(*) AS cnt
         FROM dataset_records
         WHERE quality_score >= 0.35
         GROUP BY dataset_id, language`
      )
      .all() as Array<{ dataset_id: string; language: string; cnt: number }>;
    for (const r of rows) {
      const dsId = String(r.dataset_id);
      const lang = String(r.language || "en");
      const cnt = Number(r.cnt ?? 0);
      const entry = out.get(dsId) ?? { actualCount: 0, languages: [] };
      entry.actualCount += cnt;
      entry.languages.push({ language: lang, count: cnt });
      out.set(dsId, entry);
    }
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
  }
  return out;
}

export function permanentlyDeleteOpenDataset(id: string): boolean {
  try {
    const db = getAetherDatabase();
    db.exec("BEGIN");
    try {
      db.prepare("DELETE FROM dataset_records_fts WHERE dataset_id = ?").run(id);
      db.prepare("DELETE FROM dataset_records WHERE dataset_id = ?").run(id);
      const res = db.prepare("DELETE FROM open_datasets WHERE id = ?").run(id);
      db.exec("COMMIT");
      return Number(res.changes ?? 0) > 0;
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore rollback failure
      }
      throw err;
    }
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return false;
  }
}

export function clearDatasetRecordsForDataset(datasetId: string): void {
  try {
    const db = getAetherDatabase();
    db.exec("BEGIN");
    try {
      db.prepare("DELETE FROM dataset_records_fts WHERE dataset_id = ?").run(datasetId);
      db.prepare("DELETE FROM dataset_records WHERE dataset_id = ?").run(datasetId);
      db.exec("COMMIT");
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore
      }
      throw err;
    }
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
  }
}

export function insertDatasetRecordsBatch(rows: DbDatasetRecordRow[]): {
  inserted: number;
  duplicatesSkipped: number;
} {
  if (rows.length === 0) return { inserted: 0, duplicatesSkipped: 0 };
  try {
    const db = getAetherDatabase();
    const checkDup = db.prepare("SELECT id FROM dataset_records WHERE content_hash = ? LIMIT 1");
    const insertRec = db.prepare(
      `INSERT INTO dataset_records (
        id, dataset_id, record_index, category, title, instruction, input_text,
        output_text, content_text, language, quality_score, content_hash,
        metadata_json, vector_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertFts = db.prepare(
      `INSERT INTO dataset_records_fts (record_id, dataset_id, category, title, content_text)
       VALUES (?, ?, ?, ?, ?)`
    );

    let inserted = 0;
    let duplicatesSkipped = 0;
    db.exec("BEGIN");
    try {
      for (const r of rows) {
        const existing = checkDup.get(r.contentHash) as { id?: string } | undefined;
        if (existing?.id) {
          duplicatesSkipped++;
          continue;
        }
        insertRec.run(
          r.id,
          r.datasetId,
          r.recordIndex,
          r.category,
          r.title,
          r.instruction,
          r.inputText,
          r.outputText,
          r.contentText,
          r.language,
          r.qualityScore,
          r.contentHash,
          r.metadataJson,
          r.vectorJson,
          r.createdAt
        );
        insertFts.run(r.id, r.datasetId, r.category, r.title, r.contentText);
        inserted++;
      }
      db.exec("COMMIT");
      return { inserted, duplicatesSkipped };
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore rollback failure
      }
      throw err;
    }
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return { inserted: 0, duplicatesSkipped: 0 };
  }
}

export function listDatasetRecordsByDataset(
  datasetId: string,
  offset = 0,
  limit = 50
): DbDatasetRecordRow[] {
  try {
    const db = getAetherDatabase();
    const safeLimit = Math.min(200, Math.max(1, limit));
    const safeOffset = Math.max(0, offset);
    const rows = db
      .prepare(
        "SELECT * FROM dataset_records WHERE dataset_id = ? ORDER BY record_index ASC LIMIT ? OFFSET ?"
      )
      .all(datasetId, safeLimit, safeOffset) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      datasetId: String(r.dataset_id),
      recordIndex: Number(r.record_index ?? 0),
      category: String(r.category),
      title: String(r.title),
      instruction: String(r.instruction || ""),
      inputText: String(r.input_text || ""),
      outputText: String(r.output_text || ""),
      contentText: String(r.content_text),
      language: String(r.language || "en"),
      qualityScore: Number(r.quality_score ?? 0.8),
      contentHash: String(r.content_hash),
      metadataJson: String(r.metadata_json || "{}"),
      vectorJson: String(r.vector_json || "[]"),
      createdAt: Number(r.created_at ?? 0),
    }));
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export function searchDatasetRecordsFts(
  tokens: string[],
  limit = 20
): EnrichedDatasetRecord[] {
  const cleanTokens = tokens
    .map((t) => t.replace(/[^\p{L}\p{N}_-]/gu, "").trim())
    .filter((t) => t.length >= 2)
    .slice(0, 16);
  if (cleanTokens.length === 0) return [];
  try {
    const db = getAetherDatabase();
    const ftsQuery = cleanTokens.map((t) => `"${t}"`).join(" OR ");
    const safeLimit = Math.min(60, Math.max(1, limit));
    const rows = db
      .prepare(
        `SELECT dr.*,
                bm25(dataset_records_fts) AS fts_rank,
                od.title AS dataset_title,
                od.license AS dataset_license,
                od.source_url AS dataset_url,
                od.source_provider AS dataset_source,
                od.version AS dataset_version,
                od.license_restrictions AS dataset_attribution
         FROM dataset_records_fts fts
         JOIN dataset_records dr ON dr.id = fts.record_id
         JOIN open_datasets od ON od.id = dr.dataset_id
         WHERE dataset_records_fts MATCH ?
           AND od.status != 'deleted'
           AND od.status != 'duplicate'
           AND od.duplicate_of IS NULL
           AND dr.quality_score >= 0.35
         ORDER BY bm25(dataset_records_fts) ASC
         LIMIT ?`
      )
      .all(ftsQuery, safeLimit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      datasetId: String(r.dataset_id),
      recordIndex: Number(r.record_index ?? 0),
      category: String(r.category),
      title: String(r.title),
      instruction: String(r.instruction || ""),
      inputText: String(r.input_text || ""),
      outputText: String(r.output_text || ""),
      contentText: String(r.content_text),
      language: String(r.language || "en"),
      qualityScore: Number(r.quality_score ?? 0.8),
      contentHash: String(r.content_hash),
      metadataJson: String(r.metadata_json || "{}"),
      vectorJson: String(r.vector_json || "[]"),
      createdAt: Number(r.created_at ?? 0),
      datasetTitle: String(r.dataset_title || "Open Dataset"),
      datasetLicense: String(r.dataset_license || "unknown"),
      datasetUrl: String(r.dataset_url || ""),
      datasetSource: String(r.dataset_source || "open_source"),
      datasetVersion: String(r.dataset_version || "1.0"),
      datasetAttribution: String(r.dataset_attribution || ""),
      ftsRank: typeof r.fts_rank === "number" ? r.fts_rank : Number(r.fts_rank ?? 0),
    }));
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export function searchDatasetRecordsSemanticCandidates(
  queryVector: number[],
  options?: {
    limit?: number;
    minScore?: number;
    excludeIds?: Set<string>;
    maxScan?: number;
  }
): EnrichedDatasetRecord[] {
  if (!Array.isArray(queryVector) || queryVector.length === 0) return [];
  try {
    const db = getAetherDatabase();
    const maxScan = Math.min(8000, Math.max(100, options?.maxScan ?? 3500));
    const limit = Math.min(40, Math.max(1, options?.limit ?? 12));
    const minScore = options?.minScore ?? 0.16;

    const rows = db
      .prepare(
        `SELECT dr.*,
                od.title AS dataset_title,
                od.license AS dataset_license,
                od.source_url AS dataset_url,
                od.source_provider AS dataset_source,
                od.version AS dataset_version,
                od.license_restrictions AS dataset_attribution
         FROM dataset_records dr
         JOIN open_datasets od ON od.id = dr.dataset_id
         WHERE od.status != 'deleted'
           AND od.status != 'duplicate'
           AND od.duplicate_of IS NULL
           AND dr.quality_score >= 0.35
         ORDER BY dr.quality_score DESC, dr.created_at DESC
         LIMIT ?`
      )
      .all(maxScan) as Array<Record<string, unknown>>;

    const scored: Array<{ score: number; row: EnrichedDatasetRecord }> = [];
    let onDemandEmbeddings = 0;
    for (const r of rows) {
      const id = String(r.id);
      if (options?.excludeIds?.has(id)) continue;
      let recVec: number[] = [];
      const rawVec = String(r.vector_json || "[]");
      if (rawVec.length > 4) {
        try {
          recVec = JSON.parse(rawVec) as number[];
        } catch {
          recVec = [];
        }
      }
      if (!Array.isArray(recVec) || recVec.length === 0) {
        if (onDemandEmbeddings >= 800) continue;
        onDemandEmbeddings++;
        recVec = computeMultilingualEmbedding(
          `${String(r.title || "")} ${String(r.instruction || "")} ${String(r.content_text || "").slice(0, 600)}`
        );
      }
      const sim = cosineSimilarity(queryVector, recVec);
      if (sim < minScore) continue;
      scored.push({
        score: sim,
        row: {
          id,
          datasetId: String(r.dataset_id),
          recordIndex: Number(r.record_index ?? 0),
          category: String(r.category),
          title: String(r.title),
          instruction: String(r.instruction || ""),
          inputText: String(r.input_text || ""),
          outputText: String(r.output_text || ""),
          contentText: String(r.content_text),
          language: String(r.language || "en"),
          qualityScore: Number(r.quality_score ?? 0.8),
          contentHash: String(r.content_hash),
          metadataJson: String(r.metadata_json || "{}"),
          vectorJson: String(r.vector_json || "[]"),
          createdAt: Number(r.created_at ?? 0),
          datasetTitle: String(r.dataset_title || "Open Dataset"),
          datasetLicense: String(r.dataset_license || "unknown"),
          datasetUrl: String(r.dataset_url || ""),
          datasetSource: String(r.dataset_source || "open_source"),
          datasetVersion: String(r.dataset_version || "1.0"),
          datasetAttribution: String(r.dataset_attribution || ""),
          semanticScore: Number(sim.toFixed(4)),
        },
      });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map((s) => s.row);
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export function getDatasetRecordNeighbors(
  datasetId: string,
  recordIndex: number
): { prev?: DbDatasetRecordRow; next?: DbDatasetRecordRow } {
  try {
    const db = getAetherDatabase();
    const rows = db
      .prepare(
        `SELECT * FROM dataset_records
         WHERE dataset_id = ? AND record_index IN (?, ?)
         ORDER BY record_index ASC`
      )
      .all(datasetId, recordIndex - 1, recordIndex + 1) as Array<Record<string, unknown>>;
    const mapRow = (r: Record<string, unknown>): DbDatasetRecordRow => ({
      id: String(r.id),
      datasetId: String(r.dataset_id),
      recordIndex: Number(r.record_index ?? 0),
      category: String(r.category),
      title: String(r.title),
      instruction: String(r.instruction || ""),
      inputText: String(r.input_text || ""),
      outputText: String(r.output_text || ""),
      contentText: String(r.content_text),
      language: String(r.language || "en"),
      qualityScore: Number(r.quality_score ?? 0.8),
      contentHash: String(r.content_hash),
      metadataJson: String(r.metadata_json || "{}"),
      vectorJson: String(r.vector_json || "[]"),
      createdAt: Number(r.created_at ?? 0),
    });
    const out: { prev?: DbDatasetRecordRow; next?: DbDatasetRecordRow } = {};
    for (const r of rows) {
      const mapped = mapRow(r);
      if (mapped.recordIndex === recordIndex - 1) out.prev = mapped;
      else if (mapped.recordIndex === recordIndex + 1) out.next = mapped;
    }
    return out;
  } catch {
    return {};
  }
}

export function upsertDatasetInventoryFile(row: DbDatasetInventoryFileRow): boolean {
  try {
    const db = getAetherDatabase();
    db.prepare(
      `INSERT INTO dataset_inventory_files (
        id, file_path, file_name, folder_group, detected_format, magic_signature,
        size_bytes, detected_languages_json, content_preview, status, dataset_id,
        extracted_records, indexed_chunks, license, error_reason, file_sha256,
        file_mtime_ms, last_inspected_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(file_path) DO UPDATE SET
        file_name = excluded.file_name,
        folder_group = excluded.folder_group,
        detected_format = excluded.detected_format,
        magic_signature = excluded.magic_signature,
        size_bytes = excluded.size_bytes,
        detected_languages_json = excluded.detected_languages_json,
        content_preview = excluded.content_preview,
        status = excluded.status,
        dataset_id = excluded.dataset_id,
        extracted_records = excluded.extracted_records,
        indexed_chunks = excluded.indexed_chunks,
        license = excluded.license,
        error_reason = excluded.error_reason,
        file_sha256 = excluded.file_sha256,
        file_mtime_ms = excluded.file_mtime_ms,
        last_inspected_at = excluded.last_inspected_at`
    ).run(
      row.id,
      row.filePath,
      row.fileName,
      row.folderGroup,
      row.detectedFormat,
      row.magicSignature,
      row.sizeBytes,
      row.detectedLanguagesJson,
      row.contentPreview.slice(0, 600),
      row.status,
      row.datasetId,
      row.extractedRecords,
      row.indexedChunks,
      row.license,
      row.errorReason ? row.errorReason.slice(0, 500) : null,
      row.fileSha256,
      row.fileMtimeMs,
      row.lastInspectedAt
    );
    return true;
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return false;
  }
}

export function listDatasetInventoryFiles(limit = 300): DbDatasetInventoryFileRow[] {
  try {
    const db = getAetherDatabase();
    const safeLimit = Math.min(500, Math.max(1, limit));
    const rows = db
      .prepare("SELECT * FROM dataset_inventory_files ORDER BY last_inspected_at DESC LIMIT ?")
      .all(safeLimit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      filePath: String(r.file_path),
      fileName: String(r.file_name),
      folderGroup: String(r.folder_group || "datasets"),
      detectedFormat: String(r.detected_format || "unknown"),
      magicSignature: String(r.magic_signature || ""),
      sizeBytes: Number(r.size_bytes ?? 0),
      detectedLanguagesJson: String(r.detected_languages_json || "[]"),
      contentPreview: String(r.content_preview || ""),
      status: String(r.status || "failed") as DbDatasetInventoryFileRow["status"],
      datasetId: r.dataset_id ? String(r.dataset_id) : null,
      extractedRecords: Number(r.extracted_records ?? 0),
      indexedChunks: Number(r.indexed_chunks ?? 0),
      license: String(r.license || "unknown"),
      errorReason: r.error_reason ? String(r.error_reason) : null,
      fileSha256: String(r.file_sha256 || ""),
      fileMtimeMs: Number(r.file_mtime_ms ?? 0),
      lastInspectedAt: Number(r.last_inspected_at ?? 0),
    }));
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export function getDatasetInventoryFileByPath(filePath: string): DbDatasetInventoryFileRow | null {
  try {
    const db = getAetherDatabase();
    const r = db
      .prepare("SELECT * FROM dataset_inventory_files WHERE file_path = ?")
      .get(filePath) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      filePath: String(r.file_path),
      fileName: String(r.file_name),
      folderGroup: String(r.folder_group || "datasets"),
      detectedFormat: String(r.detected_format || "unknown"),
      magicSignature: String(r.magic_signature || ""),
      sizeBytes: Number(r.size_bytes ?? 0),
      detectedLanguagesJson: String(r.detected_languages_json || "[]"),
      contentPreview: String(r.content_preview || ""),
      status: String(r.status || "failed") as DbDatasetInventoryFileRow["status"],
      datasetId: r.dataset_id ? String(r.dataset_id) : null,
      extractedRecords: Number(r.extracted_records ?? 0),
      indexedChunks: Number(r.indexed_chunks ?? 0),
      license: String(r.license || "unknown"),
      errorReason: r.error_reason ? String(r.error_reason) : null,
      fileSha256: String(r.file_sha256 || ""),
      fileMtimeMs: Number(r.file_mtime_ms ?? 0),
      lastInspectedAt: Number(r.last_inspected_at ?? 0),
    };
  } catch {
    return null;
  }
}

export function upsertAcquisitionModelsBatch(rows: DbAcquisitionModelRow[]): number {
  if (rows.length === 0) return 0;
  try {
    const db = getAetherDatabase();
    const stmt = db.prepare(
      `INSERT INTO acquisition_models (
        id, source_provider, repo_id, name, architecture, parameter_count, quantization,
        format, supported_runtime, license, usage_restrictions, download_bytes, min_ram_mb,
        min_storage_mb, languages_json, capabilities_json, is_compatible_host,
        compatibility_reason, download_url, file_name, sha256, status, local_model_id,
        metadata_json, discovered_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        architecture = excluded.architecture,
        parameter_count = excluded.parameter_count,
        quantization = excluded.quantization,
        format = excluded.format,
        supported_runtime = excluded.supported_runtime,
        license = excluded.license,
        usage_restrictions = excluded.usage_restrictions,
        download_bytes = excluded.download_bytes,
        min_ram_mb = excluded.min_ram_mb,
        min_storage_mb = excluded.min_storage_mb,
        languages_json = excluded.languages_json,
        capabilities_json = excluded.capabilities_json,
        is_compatible_host = excluded.is_compatible_host,
        compatibility_reason = excluded.compatibility_reason,
        download_url = excluded.download_url,
        file_name = excluded.file_name,
        sha256 = CASE WHEN excluded.sha256 != '' THEN excluded.sha256 ELSE acquisition_models.sha256 END,
        status = excluded.status,
        local_model_id = COALESCE(excluded.local_model_id, acquisition_models.local_model_id),
        metadata_json = excluded.metadata_json,
        updated_at = excluded.updated_at`
    );
    db.exec("BEGIN");
    try {
      for (const r of rows) {
        stmt.run(
          r.id,
          r.sourceProvider,
          r.repoId,
          r.name,
          r.architecture,
          r.parameterCount,
          r.quantization,
          r.format,
          r.supportedRuntime,
          r.license,
          r.usageRestrictions,
          r.downloadBytes,
          r.minRamMb,
          r.minStorageMb,
          r.languagesJson,
          r.capabilitiesJson,
          r.isCompatibleHost ? 1 : 0,
          r.compatibilityReason,
          r.downloadUrl,
          r.fileName,
          r.sha256,
          r.status,
          r.localModelId,
          r.metadataJson,
          r.discoveredAt,
          r.updatedAt
        );
      }
      db.exec("COMMIT");
      return rows.length;
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore
      }
      throw err;
    }
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return 0;
  }
}

export function listAcquisitionModels(formatFilter?: string): DbAcquisitionModelRow[] {
  try {
    const db = getAetherDatabase();
    const hasFilter = formatFilter && formatFilter !== "all";
    const rows = (
      hasFilter
        ? db
            .prepare("SELECT * FROM acquisition_models WHERE format = ? ORDER BY updated_at DESC LIMIT 150")
            .all(formatFilter)
        : db.prepare("SELECT * FROM acquisition_models ORDER BY updated_at DESC LIMIT 150").all()
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      sourceProvider: String(r.source_provider),
      repoId: String(r.repo_id),
      name: String(r.name),
      architecture: String(r.architecture),
      parameterCount: String(r.parameter_count),
      quantization: String(r.quantization),
      format: String(r.format) as DbAcquisitionModelRow["format"],
      supportedRuntime: String(r.supported_runtime) as DbAcquisitionModelRow["supportedRuntime"],
      license: String(r.license),
      usageRestrictions: String(r.usage_restrictions || ""),
      downloadBytes: Number(r.download_bytes ?? 0),
      minRamMb: Number(r.min_ram_mb ?? 0),
      minStorageMb: Number(r.min_storage_mb ?? 0),
      languagesJson: String(r.languages_json || "[]"),
      capabilitiesJson: String(r.capabilities_json || "[]"),
      isCompatibleHost: Boolean(r.is_compatible_host),
      compatibilityReason: String(r.compatibility_reason || ""),
      downloadUrl: String(r.download_url),
      fileName: String(r.file_name),
      sha256: String(r.sha256 || ""),
      status: String(r.status) as DbAcquisitionModelRow["status"],
      localModelId: r.local_model_id ? String(r.local_model_id) : null,
      metadataJson: String(r.metadata_json || "{}"),
      discoveredAt: Number(r.discovered_at ?? 0),
      updatedAt: Number(r.updated_at ?? 0),
    }));
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}

export function clearAcquisitionCatalogEntries(): { clearedSources: number; clearedModels: number } {
  try {
    const db = getAetherDatabase();
    const srcInfo = db.prepare("DELETE FROM acquisition_sources").run();
    const modInfo = db.prepare("DELETE FROM acquisition_models").run();
    return {
      clearedSources: Number(srcInfo.changes ?? 0),
      clearedModels: Number(modInfo.changes ?? 0),
    };
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return { clearedSources: 0, clearedModels: 0 };
  }
}

export function getAcquisitionModelById(id: string): DbAcquisitionModelRow | null {
  try {
    const db = getAetherDatabase();
    const r = db.prepare("SELECT * FROM acquisition_models WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      sourceProvider: String(r.source_provider),
      repoId: String(r.repo_id),
      name: String(r.name),
      architecture: String(r.architecture),
      parameterCount: String(r.parameter_count),
      quantization: String(r.quantization),
      format: String(r.format) as DbAcquisitionModelRow["format"],
      supportedRuntime: String(r.supported_runtime) as DbAcquisitionModelRow["supportedRuntime"],
      license: String(r.license),
      usageRestrictions: String(r.usage_restrictions || ""),
      downloadBytes: Number(r.download_bytes ?? 0),
      minRamMb: Number(r.min_ram_mb ?? 0),
      minStorageMb: Number(r.min_storage_mb ?? 0),
      languagesJson: String(r.languages_json || "[]"),
      capabilitiesJson: String(r.capabilities_json || "[]"),
      isCompatibleHost: Boolean(r.is_compatible_host),
      compatibilityReason: String(r.compatibility_reason || ""),
      downloadUrl: String(r.download_url),
      fileName: String(r.file_name),
      sha256: String(r.sha256 || ""),
      status: String(r.status) as DbAcquisitionModelRow["status"],
      localModelId: r.local_model_id ? String(r.local_model_id) : null,
      metadataJson: String(r.metadata_json || "{}"),
      discoveredAt: Number(r.discovered_at ?? 0),
      updatedAt: Number(r.updated_at ?? 0),
    };
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return null;
  }
}

export function upsertAcquisitionJob(job: DbAcquisitionJobRow): boolean {
  try {
    const db = getAetherDatabase();
    db.prepare(
      `INSERT INTO acquisition_jobs (
        id, job_type, target_id, title, status, progress_percent, downloaded_bytes,
        total_bytes, records_processed, attempts, max_attempts, error_message,
        payload_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        status = excluded.status,
        progress_percent = excluded.progress_percent,
        downloaded_bytes = excluded.downloaded_bytes,
        total_bytes = excluded.total_bytes,
        records_processed = excluded.records_processed,
        attempts = excluded.attempts,
        error_message = excluded.error_message,
        payload_json = excluded.payload_json,
        updated_at = excluded.updated_at`
    ).run(
      job.id,
      job.jobType,
      job.targetId,
      job.title.slice(0, 260),
      job.status,
      job.progressPercent,
      job.downloadedBytes,
      job.totalBytes,
      job.recordsProcessed,
      job.attempts,
      job.maxAttempts,
      job.errorMessage ? job.errorMessage.slice(0, 500) : null,
      job.payloadJson,
      job.createdAt,
      job.updatedAt
    );
    return true;
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return false;
  }
}

export function listAcquisitionJobs(limit = 60): DbAcquisitionJobRow[] {
  try {
    const db = getAetherDatabase();
    const safeLimit = Math.min(200, Math.max(1, limit));
    const rows = db
      .prepare("SELECT * FROM acquisition_jobs ORDER BY created_at DESC LIMIT ?")
      .all(safeLimit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      jobType: String(r.job_type) as DbAcquisitionJobRow["jobType"],
      targetId: String(r.target_id),
      title: String(r.title),
      status: String(r.status) as DbAcquisitionJobRow["status"],
      progressPercent: Number(r.progress_percent ?? 0),
      downloadedBytes: Number(r.downloaded_bytes ?? 0),
      totalBytes: Number(r.total_bytes ?? 0),
      recordsProcessed: Number(r.records_processed ?? 0),
      attempts: Number(r.attempts ?? 0),
      maxAttempts: Number(r.max_attempts ?? 3),
      errorMessage: r.error_message ? String(r.error_message) : null,
      payloadJson: String(r.payload_json || "{}"),
      createdAt: Number(r.created_at ?? 0),
      updatedAt: Number(r.updated_at ?? 0),
    }));
  } catch (err) {
    lastDbError = err instanceof Error ? err.message : String(err);
    return [];
  }
}
