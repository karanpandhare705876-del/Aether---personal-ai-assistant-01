import fs from "node:fs";
import path from "node:path";
import si from "systeminformation";
import { getKnowledgePersistenceSummary, listDatabaseBackups, type DatabaseBackupEntry } from "./knowledgeDatasetSync.ts";
import { getAllLocalEngineStatuses } from "./localEngineManager.ts";

export interface StorageBreakdownEntry {
  key: string;
  label: string;
  bytes: number;
  files: number;
}

export interface EngineResourceState {
  id: string;
  name: string;
  version: string;
  license: string;
  installed: boolean;
  loaded: boolean;
  estimatedRamMB: number;
  installKind: string;
  compatible: boolean;
  compatibilityNote: string;
}

export interface ResourceManagerSnapshot {
  ok: boolean;
  collectedAt: number;
  host: {
    cpuCores: number;
    cpuLoadPct: number;
    totalRamMB: number;
    usedRamMB: number;
    freeRamMB: number;
    nodeRssMB: number;
    nodeHeapMB: number;
    diskTotalGB: number;
    diskFreeGB: number;
  };
  storage: {
    dataDir: string;
    totalBytes: number;
    breakdown: StorageBreakdownEntry[];
  };
  knowledge: {
    knowledgeEntries: number;
    knowledgeChunks: number;
    openDatasetsCount: number;
    datasetRecordsCount: number;
    ftsRecordsCount: number;
    ftsConsistent: boolean;
  };
  engines: EngineResourceState[];
  backups: DatabaseBackupEntry[];
}

function getDataDir(): string {
  return process.env.AETHER_DATA_DIR?.trim()
    ? path.resolve(process.env.AETHER_DATA_DIR.trim())
    : path.resolve(process.cwd(), ".aether-data");
}

function getLoadedStatePath(): string {
  return path.join(getDataDir(), "engine-load-state.json");
}

function readLoadedMap(): Record<string, boolean> {
  try {
    const p = getLoadedStatePath();
    if (!fs.existsSync(p)) return {};
    const parsed = JSON.parse(fs.readFileSync(p, "utf8")) as Record<string, unknown>;
    const out: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(parsed || {})) {
      if (typeof v === "boolean") out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function writeLoadedMap(map: Record<string, boolean>): void {
  const dir = getDataDir();
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(getLoadedStatePath(), JSON.stringify(map, null, 2), "utf8");
}

function measurePath(target: string): { bytes: number; files: number } {
  if (!fs.existsSync(target)) return { bytes: 0, files: 0 };
  try {
    const stat = fs.statSync(target);
    if (stat.isFile()) return { bytes: stat.size, files: 1 };
    let bytes = 0;
    let files = 0;
    const walk = (dir: string, depth: number) => {
      if (depth > 4) return;
      for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        try {
          const st = fs.statSync(full);
          if (st.isFile()) {
            bytes += st.size;
            files += 1;
          } else if (st.isDirectory()) {
            walk(full, depth + 1);
          }
        } catch {
          // ignore
        }
      }
    };
    walk(target, 0);
    return { bytes, files };
  } catch {
    return { bytes: 0, files: 0 };
  }
}

const ESTIMATED_RAM_BY_ENGINE: Record<string, number> = {
  "node-red": 120,
  "aedes-mqtt": 35,
  croner: 10,
  playwright: 380,
  "tesseract-ocr": 180,
  "sharp-vision": 65,
  "simple-git": 20,
  "fuse-search": 25,
  "csv-parse": 20,
  "js-yaml": 15,
  systeminformation: 20,
  clipboardy: 10,
  "opencv-js": 260,
  skyvern: 1200,
};

export async function getResourceManagerSnapshot(): Promise<ResourceManagerSnapshot> {
  const [cpuInfo, loadInfo, memInfo, fsInfo] = await Promise.all([
    si.cpu(),
    si.currentLoad(),
    si.mem(),
    si.fsSize().catch(() => []),
  ]);

  const dataDir = getDataDir();
  const dbStat = measurePath(path.join(dataDir, "aether.db"));
  const walStat = measurePath(path.join(dataDir, "aether.db-wal"));
  const rawDsStat = measurePath(path.join(dataDir, "datasets", "raw"));
  const backupsStat = measurePath(path.join(dataDir, "backups"));
  const ocrStat = measurePath(path.join(dataDir, "ocr-cache"));
  const enginesDirStat = measurePath(path.join(dataDir, "engines"));

  const breakdown: StorageBreakdownEntry[] = [
    { key: "sqlite_db", label: "SQLite Knowledge DB (+WAL)", bytes: dbStat.bytes + walStat.bytes, files: dbStat.files + walStat.files },
    { key: "datasets_raw", label: "Downloaded Open Datasets", bytes: rawDsStat.bytes, files: rawDsStat.files },
    { key: "backups", label: "Automatic DB Backups", bytes: backupsStat.bytes, files: backupsStat.files },
    { key: "ocr_cache", label: "OCR Traineddata Cache", bytes: ocrStat.bytes, files: ocrStat.files },
    { key: "engines_state", label: "Local Engine Manifest/State", bytes: enginesDirStat.bytes, files: enginesDirStat.files },
  ];

  const totalBytes = breakdown.reduce((s, b) => s + b.bytes, 0);
  const mem = process.memoryUsage();
  const freeRamMB = Math.round(memInfo.available / (1024 * 1024));
  const totalRamMB = Math.round(memInfo.total / (1024 * 1024));
  const usedRamMB = Math.round(memInfo.used / (1024 * 1024));

  const primaryDisk = (fsInfo || []).find((d: any) => d.mount === "/") || (fsInfo || [])[0];
  const diskTotalGB = primaryDisk ? Math.round((Number(primaryDisk.size || 0) / 1024 ** 3) * 10) / 10 : 0;
  const diskFreeGB = primaryDisk ? Math.round((Number(primaryDisk.available || 0) / 1024 ** 3) * 10) / 10 : 0;

  const kb = getKnowledgePersistenceSummary();
  const loadedMap = readLoadedMap();
  const engineStatusResp = await getAllLocalEngineStatuses();
  const catalog = Array.isArray(engineStatusResp?.engines) ? engineStatusResp.engines : [];
  const engines: EngineResourceState[] = catalog.map((e: any) => {
    const estRam = ESTIMATED_RAM_BY_ENGINE[e.id] ?? 40;
    const isInstalled = Boolean(e.installed);
    const compatible = e.installKind === "license_rejected" ? false : freeRamMB >= Math.min(estRam, 512);
    const compatibilityNote =
      e.installKind === "license_rejected"
        ? `Excluded by license policy (${e.license})`
        : !isInstalled
        ? e.installKind === "lazy_npm"
          ? "Optional lazy package — install only when needed"
          : "Requires host dependency / hardware"
        : compatible
        ? `Ready (${estRam} MB est. RAM)`
        : `Low free RAM (${freeRamMB} MB free vs ${estRam} MB est.)`;
    return {
      id: String(e.id),
      name: String(e.name),
      version: String(e.version || "n/a"),
      license: String(e.license || "unknown"),
      installed: isInstalled,
      loaded: Boolean(loadedMap[e.id] ?? isInstalled),
      estimatedRamMB: estRam,
      installKind: String(e.installKind || "embedded"),
      compatible,
      compatibilityNote,
    };
  });

  return {
    ok: true,
    collectedAt: Date.now(),
    host: {
      cpuCores: cpuInfo.cores,
      cpuLoadPct: Math.round(Number(loadInfo.currentLoad || 0) * 100) / 100,
      totalRamMB,
      usedRamMB,
      freeRamMB,
      nodeRssMB: Math.round(mem.rss / (1024 * 1024)),
      nodeHeapMB: Math.round(mem.heapUsed / (1024 * 1024)),
      diskTotalGB,
      diskFreeGB,
    },
    storage: {
      dataDir,
      totalBytes,
      breakdown,
    },
    knowledge: {
      knowledgeEntries: kb.knowledgeEntries,
      knowledgeChunks: kb.knowledgeChunks,
      openDatasetsCount: kb.openDatasetsCount,
      datasetRecordsCount: kb.datasetRecordsCount,
      ftsRecordsCount: kb.ftsRecordsCount,
      ftsConsistent: kb.ftsConsistent,
    },
    engines,
    backups: listDatabaseBackups(),
  };
}

export function setEngineLoadedPreference(engineId: string, loaded: boolean): {
  ok: boolean;
  engineId: string;
  loaded: boolean;
} {
  const cleanId = String(engineId || "").trim().slice(0, 64);
  if (!cleanId) return { ok: false, engineId: "", loaded: false };
  const map = readLoadedMap();
  map[cleanId] = Boolean(loaded);
  writeLoadedMap(map);
  return { ok: true, engineId: cleanId, loaded: Boolean(loaded) };
}

export function cleanTemporaryCaches(): {
  ok: boolean;
  removedFiles: number;
  freedBytes: number;
  preservedNote: string;
} {
  const dataDir = getDataDir();
  const safeTempDirs = [path.join(dataDir, "temp"), path.join(dataDir, "cache")];
  let removedFiles = 0;
  let freedBytes = 0;
  for (const dir of safeTempDirs) {
    if (!fs.existsSync(dir)) continue;
    try {
      for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        const st = fs.statSync(full);
        if (st.isFile()) {
          freedBytes += st.size;
          fs.unlinkSync(full);
          removedFiles += 1;
        }
      }
    } catch {
      // ignore
    }
  }
  return {
    ok: true,
    removedFiles,
    freedBytes,
    preservedNote: "All SQLite KB entries, downloaded raw datasets, backups, and engine files preserved.",
  };
}
