import fs from "node:fs";
import path from "node:path";

const MANAGED_FILES_ROOT = path.resolve(process.cwd(), ".aether-data", "managed-files");

export interface ManagedFileEntry {
  name: string;
  folder: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: number;
  downloadUrl: string;
}

export interface ManagedFolderSummary {
  folder: string;
  fileCount: number;
  files: ManagedFileEntry[];
}

function ensureRoot(): void {
  if (!fs.existsSync(MANAGED_FILES_ROOT)) {
    fs.mkdirSync(MANAGED_FILES_ROOT, { recursive: true });
  }
}

export function sanitizeFolderName(raw: string): string {
  const clean = String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9 _.-]/g, "_")
    .replace(/\.+/g, ".")
    .replace(/^[-._\s]+|[-._\s]+$/g, "")
    .slice(0, 48);
  return clean || "Organized_Photos";
}

export function sanitizeFileName(raw: string, fallbackExt = ".bin"): string {
  const base = path.basename(String(raw || "file"))
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(0, 80);
  if (!base || base === "." || base === "..") {
    return `asset_${Date.now()}${fallbackExt}`;
  }
  return base;
}

function resolveSafeFolder(folderName: string): { folder: string; folderPath: string } {
  ensureRoot();
  const folder = sanitizeFolderName(folderName);
  const folderPath = path.resolve(MANAGED_FILES_ROOT, folder);
  const rootReal = fs.realpathSync(MANAGED_FILES_ROOT);
  if (!folderPath.startsWith(rootReal + path.sep) && !folderPath.startsWith(MANAGED_FILES_ROOT + path.sep)) {
    throw new Error("Invalid folder path.");
  }
  return { folder, folderPath };
}

function guessMimeType(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  const map: Record<string, string> = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".json": "application/json",
    ".pdf": "application/pdf",
  };
  return map[ext] || "application/octet-stream";
}

function extFromMime(mimeType?: string): string {
  const m = (mimeType || "").toLowerCase();
  if (m.includes("png")) return ".png";
  if (m.includes("jpeg") || m.includes("jpg")) return ".jpg";
  if (m.includes("webp")) return ".webp";
  if (m.includes("gif")) return ".gif";
  if (m.includes("svg")) return ".svg";
  if (m.includes("pdf")) return ".pdf";
  if (m.includes("json")) return ".json";
  if (m.includes("text")) return ".txt";
  return ".png";
}

export function createManagedFolder(folderName: string): { ok: boolean; folder: string; path: string } {
  const { folder, folderPath } = resolveSafeFolder(folderName);
  fs.mkdirSync(folderPath, { recursive: true });
  return { ok: true, folder, path: folderPath };
}

export function listManagedFolders(): ManagedFolderSummary[] {
  ensureRoot();
  const dirs = fs.readdirSync(MANAGED_FILES_ROOT, { withFileTypes: true }).filter((d) => d.isDirectory());
  return dirs.map((d) => {
    const folder = d.name;
    const folderPath = path.join(MANAGED_FILES_ROOT, folder);
    const entries = fs
      .readdirSync(folderPath, { withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => {
        const stat = fs.statSync(path.join(folderPath, f.name));
        return {
          name: f.name,
          folder,
          mimeType: guessMimeType(f.name),
          sizeBytes: stat.size,
          createdAt: Math.round(stat.mtimeMs),
          downloadUrl: `/api/automation/files/download?folder=${encodeURIComponent(folder)}&file=${encodeURIComponent(f.name)}`,
        };
      });
    return {
      folder,
      fileCount: entries.length,
      files: entries,
    };
  });
}

export interface OrganizeFileInput {
  name: string;
  mimeType?: string;
  dataBase64?: string;
  dataUrl?: string;
  textContent?: string;
}

export function organizeFilesIntoManagedFolder(params: {
  folderName: string;
  files: OrganizeFileInput[];
}): {
  ok: boolean;
  folder: string;
  savedFiles: ManagedFileEntry[];
  errors: string[];
} {
  const { folder, folderPath } = resolveSafeFolder(params.folderName);
  fs.mkdirSync(folderPath, { recursive: true });
  const savedFiles: ManagedFileEntry[] = [];
  const errors: string[] = [];

  for (const item of params.files.slice(0, 25)) {
    try {
      const ext = extFromMime(item.mimeType);
      let safeName = sanitizeFileName(item.name, ext);
      if (!path.extname(safeName)) {
        safeName = `${safeName}${ext}`;
      }
      const targetPath = path.resolve(folderPath, safeName);
      if (!targetPath.startsWith(folderPath + path.sep)) {
        throw new Error(`Unsafe file path: ${item.name}`);
      }

      let rawBuf: Buffer | null = null;
      if (item.dataUrl && item.dataUrl.includes(",")) {
        const b64 = item.dataUrl.split(",")[1] || "";
        rawBuf = Buffer.from(b64, "base64");
      } else if (item.dataBase64) {
        const b64 = item.dataBase64.includes(",") ? item.dataBase64.split(",")[1] || "" : item.dataBase64;
        rawBuf = Buffer.from(b64, "base64");
      } else if (typeof item.textContent === "string") {
        rawBuf = Buffer.from(item.textContent, "utf8");
      }

      if (!rawBuf || rawBuf.length === 0) {
        errors.push(`Skipped "${item.name}": empty or missing file content.`);
        continue;
      }

      if (rawBuf.length > 15 * 1024 * 1024) {
        errors.push(`Skipped "${item.name}": exceeds 15MB safety limit.`);
        continue;
      }

      fs.writeFileSync(targetPath, rawBuf);
      savedFiles.push({
        name: safeName,
        folder,
        mimeType: item.mimeType || guessMimeType(safeName),
        sizeBytes: rawBuf.length,
        createdAt: Date.now(),
        downloadUrl: `/api/automation/files/download?folder=${encodeURIComponent(folder)}&file=${encodeURIComponent(safeName)}`,
      });
    } catch (err) {
      errors.push(err instanceof Error ? err.message : `Failed to organize ${item.name}`);
    }
  }

  return {
    ok: errors.length === 0 || savedFiles.length > 0,
    folder,
    savedFiles,
    errors,
  };
}

export function readManagedFileForDownload(folderName: string, fileName: string): {
  filePath: string;
  mimeType: string;
  safeName: string;
} {
  const { folderPath } = resolveSafeFolder(folderName);
  const safeName = sanitizeFileName(fileName);
  const filePath = path.resolve(folderPath, safeName);
  if (!filePath.startsWith(folderPath + path.sep) || !fs.existsSync(filePath)) {
    throw new Error("Managed file not found.");
  }
  return {
    filePath,
    mimeType: guessMimeType(safeName),
    safeName,
  };
}

export function deleteManagedItem(params: { folderName: string; fileName?: string }): {
  ok: boolean;
  deleted: string;
} {
  const { folder, folderPath } = resolveSafeFolder(params.folderName);
  if (!fs.existsSync(folderPath)) {
    throw new Error(`Folder '${folder}' not found.`);
  }
  if (params.fileName) {
    const safeName = sanitizeFileName(params.fileName);
    const target = path.resolve(folderPath, safeName);
    if (!target.startsWith(folderPath + path.sep) || !fs.existsSync(target)) {
      throw new Error(`File '${safeName}' not found.`);
    }
    fs.unlinkSync(target);
    return { ok: true, deleted: `${folder}/${safeName}` };
  }
  fs.rmSync(folderPath, { recursive: true, force: true });
  return { ok: true, deleted: folder };
}
