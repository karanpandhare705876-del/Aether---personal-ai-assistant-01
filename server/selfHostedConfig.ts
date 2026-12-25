import fs from "node:fs";
import path from "node:path";
import { decryptSecretText, encryptSecretText } from "./integrationsVault.ts";

export interface SelfHostedGpuConfig {
  enabled: boolean;
  comfyuiUrl: string;
  comfyuiCkpt: string;
  worker3dUrl: string;
  ttsUrl: string;
  authToken: string;
  lastConnectedAt: number | null;
}

interface StoredSelfHostedGpuFile {
  enabled?: boolean;
  comfyuiUrl?: string;
  comfyuiCkpt?: string;
  worker3dUrl?: string;
  ttsUrl?: string;
  authTokenEnc?: { iv: string; tag: string; cipher: string } | null;
  lastConnectedAt?: number | null;
  updatedAt?: number;
}

function getConfigFilePath(): string {
  const dataDir = process.env.AETHER_DATA_DIR?.trim()
    ? path.resolve(process.env.AETHER_DATA_DIR.trim())
    : path.resolve(process.cwd(), ".aether-data");
  return path.join(dataDir, "self-hosted-gpu.json");
}

function isBlockedMetadataHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === "169.254.169.254" ||
    h.startsWith("169.254.") ||
    h === "metadata.google.internal" ||
    h === "metadata.goog"
  );
}

export function sanitizeHttpUrl(raw?: string | null): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    if (isBlockedMetadataHost(u.hostname)) return "";
    return trimmed.replace(/\/+$/, "");
  } catch {
    return "";
  }
}

function readStoredFile(): StoredSelfHostedGpuFile {
  try {
    const fp = getConfigFilePath();
    if (!fs.existsSync(fp)) return {};
    const parsed = JSON.parse(fs.readFileSync(fp, "utf8")) as StoredSelfHostedGpuFile;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeStoredFile(next: StoredSelfHostedGpuFile): void {
  const fp = getConfigFilePath();
  fs.mkdirSync(path.dirname(fp), { recursive: true });
  fs.writeFileSync(fp, JSON.stringify(next, null, 2), { encoding: "utf8", mode: 0o600 });
}

/**
 * Resolves self-hosted Kaggle/GPU endpoints with priority:
 *   1. process.env.SELF_HOSTED_* (server environment / secrets)
 *   2. Persisted .aether-data/self-hosted-gpu.json (survives GitHub sync/ZIP re-imports)
 * No URLs or tokens are ever hardcoded in git.
 */
export function getEffectiveSelfHostedConfig(): SelfHostedGpuConfig {
  const stored = readStoredFile();
  const enabled = stored.enabled !== false;
  const envToken = process.env.SELF_HOSTED_AUTH_TOKEN?.trim() || "";
  const storedToken = stored.authTokenEnc ? decryptSecretText(stored.authTokenEnc) || "" : "";

  const envComfy = sanitizeHttpUrl(process.env.SELF_HOSTED_COMFYUI_URL);
  const env3d = sanitizeHttpUrl(process.env.SELF_HOSTED_3D_URL);
  const envTts = sanitizeHttpUrl(process.env.SELF_HOSTED_TTS_URL);
  const envCkpt = process.env.SELF_HOSTED_COMFYUI_CKPT?.trim() || "";

  const rawComfy = envComfy || sanitizeHttpUrl(stored.comfyuiUrl);
  const raw3d = env3d || sanitizeHttpUrl(stored.worker3dUrl);
  const rawTts = envTts || sanitizeHttpUrl(stored.ttsUrl) || raw3d;
  const comfyuiCkpt =
    envCkpt || (stored.comfyuiCkpt?.trim() || "sd_xl_turbo_1.0_fp16.safetensors");
  const authToken = envToken || storedToken;

  return {
    enabled,
    comfyuiUrl: enabled ? rawComfy : "",
    comfyuiCkpt,
    worker3dUrl: enabled ? raw3d : "",
    ttsUrl: enabled ? rawTts : "",
    authToken: enabled ? authToken : "",
    lastConnectedAt: typeof stored.lastConnectedAt === "number" ? stored.lastConnectedAt : null,
  };
}

export function getPublicSelfHostedConfigView(): {
  enabled: boolean;
  comfyuiUrl: string;
  comfyuiCkpt: string;
  worker3dUrl: string;
  ttsUrl: string;
  hasAuthToken: boolean;
  lastConnectedAt: number | null;
  source: "env" | "vault" | "unconfigured";
} {
  const stored = readStoredFile();
  const enabled = stored.enabled !== false;
  const envComfy = sanitizeHttpUrl(process.env.SELF_HOSTED_COMFYUI_URL);
  const env3d = sanitizeHttpUrl(process.env.SELF_HOSTED_3D_URL);
  const envTts = sanitizeHttpUrl(process.env.SELF_HOSTED_TTS_URL);
  const envCkpt = process.env.SELF_HOSTED_COMFYUI_CKPT?.trim() || "";
  const storedToken = stored.authTokenEnc ? decryptSecretText(stored.authTokenEnc) || "" : "";
  const anyEnv = Boolean(envComfy || env3d || envTts);
  const anyStored = Boolean(stored.comfyuiUrl || stored.worker3dUrl || stored.ttsUrl);
  return {
    enabled,
    comfyuiUrl: envComfy || sanitizeHttpUrl(stored.comfyuiUrl),
    comfyuiCkpt: envCkpt || (stored.comfyuiCkpt?.trim() || "sd_xl_turbo_1.0_fp16.safetensors"),
    worker3dUrl: env3d || sanitizeHttpUrl(stored.worker3dUrl),
    ttsUrl: envTts || sanitizeHttpUrl(stored.ttsUrl),
    hasAuthToken: Boolean(process.env.SELF_HOSTED_AUTH_TOKEN?.trim() || storedToken),
    lastConnectedAt: typeof stored.lastConnectedAt === "number" ? stored.lastConnectedAt : null,
    source: anyEnv ? "env" : anyStored ? "vault" : "unconfigured",
  };
}

export function recordSelfHostedConnectedAt(ts = Date.now()): void {
  try {
    const existing = readStoredFile();
    if (existing.lastConnectedAt && ts - existing.lastConnectedAt < 10_000) return;
    writeStoredFile({ ...existing, lastConnectedAt: ts, updatedAt: Date.now() });
  } catch {
    // non-fatal
  }
}

export function setSelfHostedEnabled(enabled: boolean): ReturnType<typeof getPublicSelfHostedConfigView> {
  const existing = readStoredFile();
  writeStoredFile({ ...existing, enabled, updatedAt: Date.now() });
  return getPublicSelfHostedConfigView();
}

export function saveSelfHostedConfig(patch: {
  enabled?: boolean;
  comfyuiUrl?: string;
  comfyuiCkpt?: string;
  worker3dUrl?: string;
  ttsUrl?: string;
  authToken?: string;
  clearAuthToken?: boolean;
}): {
  ok: true;
  config: ReturnType<typeof getPublicSelfHostedConfigView>;
} {
  const existing = readStoredFile();
  const validateOpt = (val: string | undefined, prev: string | undefined): string => {
    if (val === undefined) return prev || "";
    const trimmed = val.trim();
    if (!trimmed) return "";
    const clean = sanitizeHttpUrl(trimmed);
    if (!clean) {
      throw new Error(`Invalid or blocked URL "${trimmed.slice(0, 60)}" — must be a valid http:// or https:// endpoint.`);
    }
    return clean;
  };

  const next: StoredSelfHostedGpuFile = {
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : true,
    comfyuiUrl: validateOpt(patch.comfyuiUrl, existing.comfyuiUrl),
    comfyuiCkpt:
      patch.comfyuiCkpt !== undefined
        ? patch.comfyuiCkpt.trim().slice(0, 140) || "sd_xl_turbo_1.0_fp16.safetensors"
        : existing.comfyuiCkpt || "sd_xl_turbo_1.0_fp16.safetensors",
    worker3dUrl: validateOpt(patch.worker3dUrl, existing.worker3dUrl),
    ttsUrl: validateOpt(patch.ttsUrl, existing.ttsUrl),
    authTokenEnc: patch.clearAuthToken
      ? null
      : patch.authToken !== undefined && patch.authToken.trim().length > 0
      ? encryptSecretText(patch.authToken.trim())
      : existing.authTokenEnc ?? null,
    lastConnectedAt: existing.lastConnectedAt ?? null,
    updatedAt: Date.now(),
  };

  writeStoredFile(next);
  return { ok: true, config: getPublicSelfHostedConfigView() };
}
