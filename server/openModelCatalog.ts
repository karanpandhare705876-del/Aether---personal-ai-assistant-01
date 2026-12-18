import {
  clearAcquisitionCatalogEntries,
  type DbAcquisitionModelRow,
  listAcquisitionModels,
} from "./database.ts";

export type ModelRoleCategory =
  | "slm"
  | "general"
  | "coding"
  | "reasoning"
  | "multilingual"
  | "embedding"
  | "reranker"
  | "asr"
  | "tts"
  | "vision";

export interface CatalogedPretrainedModel {
  id: string;
  sourceProvider: string;
  repoId: string;
  name: string;
  modelRole?: ModelRoleCategory;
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
  languages: string[];
  capabilities: string[];
  isCompatibleHost: boolean;
  compatibilityReason: string;
  downloadUrl: string;
  fileName: string;
  sha256: string;
  status: "discovered" | "registered" | "installed" | "incompatible" | "blocked";
  localModelId: string | null;
  discoveredAt: number;
  updatedAt: number;
}

export const MODEL_ECOSYSTEM_CATEGORIES: Array<{
  role: ModelRoleCategory;
  label: string;
  searchQuery: string;
  hfFilter: "GGUF" | "all";
}> = [];

export function inferModelRoleCategory(repoId: string, capabilities: string[]): ModelRoleCategory {
  const hay = `${repoId} ${capabilities.join(" ")}`.toLowerCase();
  if (/embed|vector/i.test(hay)) return "embedding";
  if (/rerank/i.test(hay)) return "reranker";
  if (/asr|speech-recognition|audio/i.test(hay)) return "asr";
  if (/tts|speech-synthesis|voice/i.test(hay)) return "tts";
  if (/vlm|vision|multimodal/i.test(hay)) return "vision";
  if (/coder|code/i.test(hay)) return "coding";
  if (/reason|math|logic/i.test(hay)) return "reasoning";
  if (/multilingual/i.test(hay)) return "multilingual";
  if (/slm|compact/i.test(hay)) return "slm";
  return "general";
}

const KNOWN_SPECIALIZED_ECOSYSTEM_MODELS: Array<
  Omit<CatalogedPretrainedModel, "isCompatibleHost" | "compatibilityReason" | "discoveredAt" | "updatedAt">
> = [];

const KNOWN_WEBLLM_MODELS: Array<
  Omit<CatalogedPretrainedModel, "isCompatibleHost" | "compatibilityReason" | "discoveredAt" | "updatedAt">
> = [];

export function fromDbModelRow(r: DbAcquisitionModelRow): CatalogedPretrainedModel {
  const safeParseArr = (raw: string): string[] => {
    try {
      const p = JSON.parse(raw) as unknown;
      return Array.isArray(p) ? p.map(String) : [];
    } catch {
      return [];
    }
  };
  let meta: { modelRole?: ModelRoleCategory } = {};
  try {
    meta = JSON.parse(r.metadataJson || "{}") as typeof meta;
  } catch {
    meta = {};
  }
  const caps = safeParseArr(r.capabilitiesJson);
  return {
    id: r.id,
    sourceProvider: r.sourceProvider,
    repoId: r.repoId,
    name: r.name,
    modelRole: meta.modelRole || inferModelRoleCategory(r.repoId, caps),
    architecture: r.architecture,
    parameterCount: r.parameterCount,
    quantization: r.quantization,
    format: r.format,
    supportedRuntime: r.supportedRuntime,
    license: r.license,
    usageRestrictions: r.usageRestrictions,
    downloadBytes: r.downloadBytes,
    minRamMb: r.minRamMb,
    minStorageMb: r.minStorageMb,
    languages: safeParseArr(r.languagesJson),
    capabilities: caps,
    isCompatibleHost: r.isCompatibleHost,
    compatibilityReason: r.compatibilityReason,
    downloadUrl: r.downloadUrl,
    fileName: r.fileName,
    sha256: r.sha256,
    status: r.status,
    localModelId: r.localModelId,
    discoveredAt: r.discoveredAt,
    updatedAt: r.updatedAt,
  };
}

export function syncBundledAndWebLlmModelsIntoCatalog(): CatalogedPretrainedModel[] {
  if (
    KNOWN_SPECIALIZED_ECOSYSTEM_MODELS.length === 0 &&
    KNOWN_WEBLLM_MODELS.length === 0
  ) {
    try {
      clearAcquisitionCatalogEntries();
    } catch {
      // Non-fatal if DB not yet initialized
    }
    return [];
  }
  return [];
}

export async function discoverHuggingFaceModels(_params: {
  query?: string;
  format?: "all" | "GGUF" | "MLC-WebGPU" | "Safetensors";
  limit?: number;
}): Promise<{
  models: CatalogedPretrainedModel[];
  error?: string;
}> {
  syncBundledAndWebLlmModelsIntoCatalog();
  return {
    models: [],
    error:
      "Third-party open-weight Hugging Face model discovery was removed during AETHER commercial license cleanup.",
  };
}

export async function discoverEcosystemModelsAcrossCategories(
  _roles?: ModelRoleCategory[]
): Promise<{
  totalCataloged: number;
  categoriesCovered: string[];
  errors: Record<string, string>;
  models: CatalogedPretrainedModel[];
}> {
  syncBundledAndWebLlmModelsIntoCatalog();
  return {
    totalCataloged: 0,
    categoriesCovered: [],
    errors: {
      policy:
        "Third-party pretrained weight discovery was removed during AETHER commercial license cleanup.",
    },
    models: [],
  };
}

export function listCatalogedPretrainedModels(formatFilter?: string): CatalogedPretrainedModel[] {
  syncBundledAndWebLlmModelsIntoCatalog();
  return listAcquisitionModels(formatFilter).map(fromDbModelRow);
}

export async function approveAndDownloadCatalogModel(params: {
  catalogModelId: string;
  userApproved: boolean;
  autoActivate?: boolean;
  waitForCompletion?: boolean;
}): Promise<{
  ok: boolean;
  modelId: string;
  error?: string;
  sha256?: string;
  storageBytes?: number;
}> {
  syncBundledAndWebLlmModelsIntoCatalog();
  return {
    ok: false,
    modelId: params.catalogModelId,
    error:
      "Third-party pretrained weight downloads were removed during AETHER commercial license cleanup.",
  };
}
