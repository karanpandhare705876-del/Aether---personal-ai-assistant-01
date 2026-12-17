import crypto from "node:crypto";
import { evaluateLicensePolicy } from "./acquisitionDiscovery.ts";
import {
  type DbAcquisitionModelRow,
  getAcquisitionModelById,
  listAcquisitionModels,
  upsertAcquisitionModelsBatch,
} from "./database.ts";
import {
  downloadLocalModel,
  getLocalLlmDiagnostics,
  inspectServerHardware,
  LOCAL_MODEL_CATALOG,
  type LocalModelCatalogEntry,
  registerDynamicLocalModelEntry,
} from "./localLlmManager.ts";
import { sanitizeUntrustedWebText } from "./webSearch.ts";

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
}> = [
  { role: "slm", label: "Small Language Models", searchQuery: "SmolLM2 GGUF", hfFilter: "GGUF" },
  { role: "general", label: "General-Purpose LLMs", searchQuery: "Qwen2.5 Instruct GGUF", hfFilter: "GGUF" },
  { role: "coding", label: "Coding Models", searchQuery: "Qwen2.5-Coder Instruct GGUF", hfFilter: "GGUF" },
  { role: "reasoning", label: "Mathematics & Reasoning", searchQuery: "DeepSeek-R1-Distill GGUF", hfFilter: "GGUF" },
  { role: "multilingual", label: "Multilingual Models", searchQuery: "Gemma-2 Multilingual GGUF", hfFilter: "GGUF" },
  { role: "embedding", label: "Embedding Models", searchQuery: "nomic-embed-text GGUF", hfFilter: "GGUF" },
  { role: "reranker", label: "Reranking Models", searchQuery: "bge-reranker", hfFilter: "all" },
  { role: "asr", label: "Speech Recognition (ASR)", searchQuery: "whisper ggml", hfFilter: "all" },
  { role: "tts", label: "Text-to-Speech (TTS)", searchQuery: "OuteTTS GGUF", hfFilter: "GGUF" },
  { role: "vision", label: "Vision & Multimodal", searchQuery: "SmolVLM GGUF", hfFilter: "GGUF" },
];

export function inferModelRoleCategory(repoId: string, capabilities: string[]): ModelRoleCategory {
  const hay = `${repoId} ${capabilities.join(" ")}`.toLowerCase();
  if (/embed|bge-small|bge-large|nomic-embed|e5-/i.test(hay)) return "embedding";
  if (/rerank/i.test(hay)) return "reranker";
  if (/whisper|asr|speech-recognition|wav2vec/i.test(hay)) return "asr";
  if (/tts|outetts|kokoro|piper|bark|speech-synthesis/i.test(hay)) return "tts";
  if (/vlm|vision|llava|moondream|vl-|multimodal|internvl/i.test(hay)) return "vision";
  if (/coder|code|starcoder|codellama/i.test(hay)) return "coding";
  if (/r1|reason|math|wizardmath/i.test(hay)) return "reasoning";
  if (/multilingual|aya|indic|bloom|nllb/i.test(hay)) return "multilingual";
  if (/135m|360m|0\.5b|tinyllama|smollm/i.test(hay)) return "slm";
  return "general";
}

const KNOWN_SPECIALIZED_ECOSYSTEM_MODELS: Array<
  Omit<CatalogedPretrainedModel, "isCompatibleHost" | "compatibilityReason" | "discoveredAt" | "updatedAt">
> = [
  {
    id: "gguf-qwen2.5-coder-0.5b-instruct-q4_k_m",
    sourceProvider: "huggingface",
    repoId: "Qwen/Qwen2.5-Coder-0.5B-Instruct-GGUF",
    name: "Qwen 2.5 Coder 0.5B Instruct (Q4_K_M)",
    modelRole: "coding",
    architecture: "Qwen2ForCausalLM",
    parameterCount: "0.5B",
    quantization: "Q4_K_M",
    format: "GGUF",
    supportedRuntime: "llama.cpp",
    license: "Apache-2.0",
    usageRestrictions: "Apache-2.0 open-weight model for llama.cpp local code generation.",
    downloadBytes: 491_000_000,
    minRamMb: 900,
    minStorageMb: 560,
    languages: ["en", "code"],
    capabilities: ["Coding", "Python / JS / TS", "Algorithms"],
    downloadUrl: "https://huggingface.co/Qwen/Qwen2.5-Coder-0.5B-Instruct-GGUF/resolve/main/qwen2.5-coder-0.5b-instruct-q4_k_m.gguf",
    fileName: "qwen2.5-coder-0.5b-instruct-q4_k_m.gguf",
    sha256: "",
    status: "registered",
    localModelId: "qwen2.5-coder-0.5b-instruct-q4_k_m",
  },
  {
    id: "gguf-deepseek-r1-distill-qwen-1.5b",
    sourceProvider: "huggingface",
    repoId: "bartowski/DeepSeek-R1-Distill-Qwen-1.5B-GGUF",
    name: "DeepSeek-R1-Distill-Qwen 1.5B (Q4_K_M)",
    modelRole: "reasoning",
    architecture: "Qwen2ForCausalLM",
    parameterCount: "1.5B",
    quantization: "Q4_K_M",
    format: "GGUF",
    supportedRuntime: "llama.cpp",
    license: "MIT",
    usageRestrictions: "MIT License. Chain-of-thought math & logic reasoning GGUF for llama.cpp.",
    downloadBytes: 1_120_000_000,
    minRamMb: 1850,
    minStorageMb: 1200,
    languages: ["en", "zh"],
    capabilities: ["Mathematics", "Chain-of-Thought Reasoning", "Logic"],
    downloadUrl: "https://huggingface.co/bartowski/DeepSeek-R1-Distill-Qwen-1.5B-GGUF/resolve/main/DeepSeek-R1-Distill-Qwen-1.5B-Q4_K_M.gguf",
    fileName: "DeepSeek-R1-Distill-Qwen-1.5B-Q4_K_M.gguf",
    sha256: "",
    status: "registered",
    localModelId: "deepseek-r1-distill-qwen-1.5b",
  },
  {
    id: "gguf-nomic-embed-text-v1.5",
    sourceProvider: "huggingface",
    repoId: "nomic-ai/nomic-embed-text-v1.5-GGUF",
    name: "Nomic Embed Text v1.5 (Q4_K_M GGUF)",
    modelRole: "embedding",
    architecture: "NomicBertModel",
    parameterCount: "137M",
    quantization: "Q4_K_M",
    format: "GGUF",
    supportedRuntime: "llama.cpp",
    license: "Apache-2.0",
    usageRestrictions: "Apache-2.0 local embedding GGUF for llama.cpp --embeddings mode.",
    downloadBytes: 84_000_000,
    minRamMb: 350,
    minStorageMb: 140,
    languages: ["en"],
    capabilities: ["Dense Text Embeddings", "Semantic RAG Retrieval"],
    downloadUrl: "https://huggingface.co/nomic-ai/nomic-embed-text-v1.5-GGUF/resolve/main/nomic-embed-text-v1.5.Q4_K_M.gguf",
    fileName: "nomic-embed-text-v1.5.Q4_K_M.gguf",
    sha256: "",
    status: "registered",
    localModelId: "nomic-embed-text-v1.5",
  },
  {
    id: "hf-bge-reranker-v2-m3",
    sourceProvider: "huggingface",
    repoId: "BAAI/bge-reranker-v2-m3",
    name: "BAAI BGE Reranker v2 M3 (Multilingual)",
    modelRole: "reranker",
    architecture: "XLMRobertaForSequenceClassification",
    parameterCount: "568M",
    quantization: "FP16/Safetensors",
    format: "Safetensors",
    supportedRuntime: "Transformers-Python",
    license: "MIT",
    usageRestrictions: "MIT License. Requires Python Transformers runtime (cataloged separately from GGUF).",
    downloadBytes: 1_140_000_000,
    minRamMb: 1800,
    minStorageMb: 1300,
    languages: ["en", "multilingual"],
    capabilities: ["Cross-Encoder Reranking", "Multilingual Retrieval"],
    downloadUrl: "https://huggingface.co/BAAI/bge-reranker-v2-m3",
    fileName: "model.safetensors",
    sha256: "",
    status: "incompatible",
    localModelId: null,
  },
  {
    id: "hf-whisper-tiny-en",
    sourceProvider: "huggingface",
    repoId: "ggerganov/whisper.cpp",
    name: "OpenAI Whisper Tiny (Speech Recognition GGML)",
    modelRole: "asr",
    architecture: "WhisperASR",
    parameterCount: "39M",
    quantization: "F16",
    format: "Other",
    supportedRuntime: "Catalog-Only",
    license: "MIT",
    usageRestrictions: "MIT License. Requires whisper.cpp binary (separate from llama.cpp text generation).",
    downloadBytes: 77_000_000,
    minRamMb: 300,
    minStorageMb: 120,
    languages: ["en", "multilingual"],
    capabilities: ["Speech Recognition", "Audio Transcription"],
    downloadUrl: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin",
    fileName: "ggml-tiny.bin",
    sha256: "",
    status: "incompatible",
    localModelId: null,
  },
  {
    id: "hf-outetts-0.2-500m-gguf",
    sourceProvider: "huggingface",
    repoId: "OuteAI/OuteTTS-0.2-500M-GGUF",
    name: "OuteTTS 0.2 500M (Text-to-Speech GGUF)",
    modelRole: "tts",
    architecture: "Qwen2TTS",
    parameterCount: "500M",
    quantization: "Q4_K_M",
    format: "GGUF",
    supportedRuntime: "llama.cpp",
    license: "Apache-2.0",
    usageRestrictions: "Apache-2.0 License. Compatible with llama-tts runtime + WavTokenizer vocoder.",
    downloadBytes: 380_000_000,
    minRamMb: 900,
    minStorageMb: 480,
    languages: ["en"],
    capabilities: ["Text-to-Speech", "Neural Voice Synthesis"],
    downloadUrl: "https://huggingface.co/OuteAI/OuteTTS-0.2-500M-GGUF",
    fileName: "OuteTTS-0.2-500M-Q4_K_M.gguf",
    sha256: "",
    status: "registered",
    localModelId: null,
  },
  {
    id: "hf-smolvlm-256m-instruct-gguf",
    sourceProvider: "huggingface",
    repoId: "ggml-org/SmolVLM-256M-Instruct-GGUF",
    name: "SmolVLM 256M Instruct (Vision Multimodal GGUF)",
    modelRole: "vision",
    architecture: "Idefics3VisionLLM",
    parameterCount: "256M",
    quantization: "Q8_0",
    format: "GGUF",
    supportedRuntime: "llama.cpp",
    license: "Apache-2.0",
    usageRestrictions: "Apache-2.0 License. Multimodal vision-language GGUF for llama-mtmd-cli (requires mmproj).",
    downloadBytes: 185_000_000,
    minRamMb: 700,
    minStorageMb: 300,
    languages: ["en"],
    capabilities: ["Vision & Multimodal", "Image Understanding", "OCR"],
    downloadUrl: "https://huggingface.co/ggml-org/SmolVLM-256M-Instruct-GGUF/resolve/main/SmolVLM-256M-Instruct-Q8_0.gguf",
    fileName: "SmolVLM-256M-Instruct-Q8_0.gguf",
    sha256: "",
    status: "registered",
    localModelId: "smolvlm-256m-instruct",
  },
];

const KNOWN_WEBLLM_MODELS: Array<Omit<CatalogedPretrainedModel, "isCompatibleHost" | "compatibilityReason" | "discoveredAt" | "updatedAt">> = [
  {
    id: "webllm-qwen2.5-1.5b-q4f16",
    sourceProvider: "mlc-ai",
    repoId: "mlc-ai/Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
    name: "Qwen 2.5 1.5B Instruct (WebLLM MLC-WebGPU)",
    modelRole: "general",
    architecture: "Qwen2ForCausalLM",
    parameterCount: "1.5B",
    quantization: "q4f16_1",
    format: "MLC-WebGPU",
    supportedRuntime: "WebLLM-WebGPU",
    license: "Apache-2.0",
    usageRestrictions: "Apache-2.0 attribution. Requires WebGPU-capable client browser; NOT interchangeable with GGUF/llama.cpp.",
    downloadBytes: 980 * 1024 * 1024,
    minRamMb: 1900,
    minStorageMb: 1100,
    languages: ["en", "zh", "multilingual"],
    capabilities: ["Browser WebGPU Inference", "Instruction Following", "Offline Chat"],
    downloadUrl: "https://huggingface.co/mlc-ai/Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
    fileName: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
    sha256: "",
    status: "registered",
    localModelId: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
  },
  {
    id: "webllm-gemma-2-2b-q4f16",
    sourceProvider: "mlc-ai",
    repoId: "mlc-ai/gemma-2-2b-it-q4f16_1-MLC",
    name: "Gemma 2 2B IT (WebLLM MLC-WebGPU)",
    modelRole: "multilingual",
    architecture: "Gemma2ForCausalLM",
    parameterCount: "2.0B",
    quantization: "q4f16_1",
    format: "MLC-WebGPU",
    supportedRuntime: "WebLLM-WebGPU",
    license: "Gemma Terms of Use",
    usageRestrictions: "Subject to Google Gemma Prohibited Use Policy. Client WebGPU only; incompatible with llama.cpp.",
    downloadBytes: 1550 * 1024 * 1024,
    minRamMb: 2600,
    minStorageMb: 1700,
    languages: ["en"],
    capabilities: ["Browser WebGPU Inference", "Reasoning", "Summarization"],
    downloadUrl: "https://huggingface.co/mlc-ai/gemma-2-2b-it-q4f16_1-MLC",
    fileName: "gemma-2-2b-it-q4f16_1-MLC",
    sha256: "",
    status: "registered",
    localModelId: "gemma-2-2b-it-q4f16_1-MLC",
  },
  {
    id: "webllm-llama-3.2-1b-q4f16",
    sourceProvider: "mlc-ai",
    repoId: "mlc-ai/Llama-3.2-1B-Instruct-q4f16_1-MLC",
    name: "Llama 3.2 1B Instruct (WebLLM MLC-WebGPU)",
    modelRole: "slm",
    architecture: "LlamaForCausalLM",
    parameterCount: "1.0B",
    quantization: "q4f16_1",
    format: "MLC-WebGPU",
    supportedRuntime: "WebLLM-WebGPU",
    license: "Llama 3.2 Community License",
    usageRestrictions: "Follow Meta Llama 3.2 Acceptable Use Policy. Runs in browser WebGPU only.",
    downloadBytes: 880 * 1024 * 1024,
    minRamMb: 1400,
    minStorageMb: 1000,
    languages: ["en", "multilingual"],
    capabilities: ["Fast Browser Chat", "Offline WebGPU"],
    downloadUrl: "https://huggingface.co/mlc-ai/Llama-3.2-1B-Instruct-q4f16_1-MLC",
    fileName: "Llama-3.2-1B-Instruct-q4f16_1-MLC",
    sha256: "",
    status: "registered",
    localModelId: "Llama-3.2-1B-Instruct-q4f16_1-MLC",
  },
];

function inferArchitectureAndParams(repoId: string, tags: string[]): {
  architecture: string;
  parameterCount: string;
  languages: string[];
  capabilities: string[];
} {
  const hay = `${repoId} ${tags.join(" ")}`.toLowerCase();
  let architecture = "TransformerForCausalLM";
  if (hay.includes("qwen3")) architecture = "Qwen3ForCausalLM";
  else if (hay.includes("qwen2")) architecture = "Qwen2ForCausalLM";
  else if (hay.includes("llama")) architecture = "LlamaForCausalLM";
  else if (hay.includes("gemma")) architecture = "Gemma2ForCausalLM";
  else if (hay.includes("phi")) architecture = "Phi3ForCausalLM";
  else if (hay.includes("mistral")) architecture = "MistralForCausalLM";
  else if (hay.includes("smollm")) architecture = "LlamaForCausalLM (SmolLM2)";
  else if (hay.includes("deepseek")) architecture = "DeepseekV2ForCausalLM";

  const paramMatch = repoId.match(/(\d+(?:\.\d+)?)\s*([BM])\b/i);
  const parameterCount = paramMatch ? `${paramMatch[1]}${paramMatch[2].toUpperCase()}` : "Unknown";

  const langs = tags
    .filter((t) => /^[a-z]{2}$/.test(t))
    .slice(0, 6);
  if (langs.length === 0) langs.push("en");

  const capabilities: string[] = [];
  if (hay.includes("coder") || hay.includes("code")) capabilities.push("Code Generation");
  if (hay.includes("instruct") || hay.includes("chat")) capabilities.push("Instruction Chat");
  if (hay.includes("reason") || hay.includes("r1") || hay.includes("math")) capabilities.push("Reasoning & Math");
  if (capabilities.length === 0) capabilities.push("Text Generation");

  return { architecture, parameterCount, languages: langs, capabilities };
}

function evaluateHostFit(params: {
  format: CatalogedPretrainedModel["format"];
  downloadBytes: number;
  minRamMb: number;
}): { compatible: boolean; reason: string } {
  const hw = inspectServerHardware();
  const minStorageMb = Math.ceil(params.downloadBytes / (1024 * 1024)) + 64;
  if (params.format === "MLC-WebGPU") {
    return {
      compatible: true,
      reason: `Client-side browser WebLLM format (~${Math.round(params.minRamMb)} MB GPU VRAM needed). Managed separately from server GGUF/llama.cpp.`,
    };
  }
  if (params.format !== "GGUF") {
    return {
      compatible: false,
      reason: `Format "${params.format}" is cataloged for reference/Python runtimes only; AETHER local router executes GGUF via llama.cpp or MLC-WebGPU via WebLLM.`,
    };
  }
  if (hw.diskFreeMb !== null && hw.diskFreeMb < minStorageMb) {
    return {
      compatible: false,
      reason: `Insufficient disk space (${hw.diskFreeMb} MB free, need ${minStorageMb} MB).`,
    };
  }
  if (hw.freeRamMb < params.minRamMb * 0.8) {
    return {
      compatible: false,
      reason: `Host free RAM (${hw.freeRamMb} MB) is below model minimum (${params.minRamMb} MB).`,
    };
  }
  return {
    compatible: true,
    reason: `Compatible with host (${hw.freeRamMb} MB free RAM, ${hw.cpuCores} CPU cores, ${hw.diskFreeMb ?? "?"} MB free disk).`,
  };
}

function toDbModelRow(m: CatalogedPretrainedModel): DbAcquisitionModelRow {
  return {
    id: m.id,
    sourceProvider: m.sourceProvider,
    repoId: m.repoId,
    name: m.name,
    architecture: m.architecture,
    parameterCount: m.parameterCount,
    quantization: m.quantization,
    format: m.format,
    supportedRuntime: m.supportedRuntime,
    license: m.license,
    usageRestrictions: m.usageRestrictions,
    downloadBytes: m.downloadBytes,
    minRamMb: m.minRamMb,
    minStorageMb: m.minStorageMb,
    languagesJson: JSON.stringify(m.languages),
    capabilitiesJson: JSON.stringify(m.capabilities),
    isCompatibleHost: m.isCompatibleHost,
    compatibilityReason: m.compatibilityReason,
    downloadUrl: m.downloadUrl,
    fileName: m.fileName,
    sha256: m.sha256,
    status: m.status,
    localModelId: m.localModelId,
    metadataJson: JSON.stringify({ modelRole: m.modelRole || inferModelRoleCategory(m.repoId, m.capabilities) }),
    discoveredAt: m.discoveredAt,
    updatedAt: m.updatedAt,
  };
}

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
  const now = Date.now();
  const diag = getLocalLlmDiagnostics();
  const items: CatalogedPretrainedModel[] = [];

  for (const m of LOCAL_MODEL_CATALOG) {
    const view = diag.models.find((v) => v.id === m.id);
    const fit = evaluateHostFit({
      format: "GGUF",
      downloadBytes: m.expectedBytes,
      minRamMb: m.minRamMb,
    });
    const isInstalled =
      view?.lifecycleState === "INSTALLED" ||
      view?.lifecycleState === "READY" ||
      view?.lifecycleState === "INFERENCE_VERIFIED" ||
      view?.lifecycleState === "INFERENCE_TEST_PASSED";

    items.push({
      id: `gguf-${m.id}`,
      sourceProvider: "huggingface",
      repoId: m.repoId,
      name: m.name,
      modelRole: inferModelRoleCategory(m.repoId, m.capabilities),
      architecture: `${m.family}ForCausalLM`,
      parameterCount: m.parameterCount,
      quantization: m.quantization,
      format: "GGUF",
      supportedRuntime: "llama.cpp",
      license: m.license,
      usageRestrictions: `See ${m.licenseUrl}. Native GGUF for llama.cpp only.`,
      downloadBytes: m.expectedBytes,
      minRamMb: m.minRamMb,
      minStorageMb: Math.ceil(m.expectedBytes / (1024 * 1024)) + 64,
      languages: m.capabilities.some((c) => /multilingual/i.test(c)) ? ["en", "hi", "multilingual"] : ["en"],
      capabilities: m.capabilities,
      isCompatibleHost: fit.compatible,
      compatibilityReason: fit.reason,
      downloadUrl: m.downloadUrl,
      fileName: m.fileName,
      sha256: m.expectedSha256,
      status: isInstalled ? "installed" : fit.compatible ? "registered" : "incompatible",
      localModelId: m.id,
      discoveredAt: now,
      updatedAt: now,
    });
  }

  for (const s of KNOWN_SPECIALIZED_ECOSYSTEM_MODELS) {
    const fit = evaluateHostFit({
      format: s.format,
      downloadBytes: s.downloadBytes,
      minRamMb: s.minRamMb,
    });
    const view = s.localModelId ? diag.models.find((v) => v.id === s.localModelId) : undefined;
    const isInstalled =
      view?.lifecycleState === "INSTALLED" ||
      view?.lifecycleState === "READY" ||
      view?.lifecycleState === "INFERENCE_VERIFIED" ||
      view?.lifecycleState === "INFERENCE_TEST_PASSED";
    items.push({
      ...s,
      isCompatibleHost: fit.compatible,
      compatibilityReason: fit.reason,
      status: isInstalled ? "installed" : fit.compatible ? "registered" : "incompatible",
      discoveredAt: now,
      updatedAt: now,
    });
  }

  for (const w of KNOWN_WEBLLM_MODELS) {
    const fit = evaluateHostFit({
      format: "MLC-WebGPU",
      downloadBytes: w.downloadBytes,
      minRamMb: w.minRamMb,
    });
    items.push({
      ...w,
      isCompatibleHost: fit.compatible,
      compatibilityReason: fit.reason,
      discoveredAt: now,
      updatedAt: now,
    });
  }

  upsertAcquisitionModelsBatch(items.map(toDbModelRow));
  return items;
}

interface HfModelSearchItem {
  id: string;
  tags?: string[];
  downloads?: number;
  private?: boolean;
  gated?: boolean | string;
}

interface HfModelTreeNode {
  type: "file" | "directory";
  path: string;
  size?: number;
  lfs?: { oid?: string; size?: number };
}

export async function discoverHuggingFaceModels(params: {
  query?: string;
  format?: "all" | "GGUF" | "MLC-WebGPU" | "Safetensors";
  limit?: number;
}): Promise<{
  models: CatalogedPretrainedModel[];
  error?: string;
}> {
  syncBundledAndWebLlmModelsIntoCatalog();
  const query = (params.query || "").trim();
  const limit = Math.min(10, Math.max(1, params.limit ?? 6));
  const formatFilter = params.format ?? "GGUF";

  const filterParam =
    formatFilter === "GGUF"
      ? "&filter=gguf"
      : formatFilter === "MLC-WebGPU"
      ? "&author=mlc-ai"
      : "";
  const url = `https://huggingface.co/api/models?${query ? `search=${encodeURIComponent(query)}&` : ""}sort=downloads&direction=-1&limit=${limit}${filterParam}`;

  try {
    const resp = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "AETHER-ModelDiscovery/1.0" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) {
      throw new Error(`Hugging Face model discovery failed (HTTP ${resp.status}).`);
    }
    const items = (await resp.json()) as HfModelSearchItem[];
    const now = Date.now();
    const discovered: CatalogedPretrainedModel[] = [];

    for (const item of items) {
      if (!item?.id || item.private || item.gated) continue;
      const tags = Array.isArray(item.tags) ? item.tags : [];
      const licenseTag = tags.find((t) => t.startsWith("license:"))?.replace(/^license:/, "") || "unknown";
      const licDec = evaluateLicensePolicy(licenseTag, {
        gated: Boolean(item.gated),
        privateRepo: Boolean(item.private),
      });
      if (!licDec.allowed) continue;

      const isMlc = item.id.startsWith("mlc-ai/") || item.id.toLowerCase().includes("-mlc");
      const inferred = inferArchitectureAndParams(item.id, tags);

      if (isMlc) {
        const fit = evaluateHostFit({
          format: "MLC-WebGPU",
          downloadBytes: 980 * 1024 * 1024,
          minRamMb: 1900,
        });
        discovered.push({
          id: `hf-mlc-${crypto.createHash("sha256").update(item.id).digest("hex").slice(0, 12)}`,
          sourceProvider: "huggingface",
          repoId: item.id,
          name: item.id,
          architecture: inferred.architecture,
          parameterCount: inferred.parameterCount,
          quantization: item.id.match(/q\d+f\d+_\d+/i)?.[0] || "q4f16_1",
          format: "MLC-WebGPU",
          supportedRuntime: "WebLLM-WebGPU",
          license: licDec.normalizedLicense,
          usageRestrictions: `${licDec.restrictions} WebGPU client runtime only.`,
          downloadBytes: 980 * 1024 * 1024,
          minRamMb: 1900,
          minStorageMb: 1100,
          languages: inferred.languages,
          capabilities: inferred.capabilities,
          isCompatibleHost: fit.compatible,
          compatibilityReason: fit.reason,
          downloadUrl: `https://huggingface.co/${item.id}`,
          fileName: item.id.split("/").pop() || item.id,
          sha256: "",
          status: "discovered",
          localModelId: null,
          discoveredAt: now,
          updatedAt: now,
        });
        continue;
      }

      // Inspect files in repo to pick exact smallest safe Q4_K_M / Q8_0 GGUF or catalog safetensors
      let chosenFile: HfModelTreeNode | null = null;
      let chosenFormat: CatalogedPretrainedModel["format"] = "Other";
      try {
        const treeResp = await fetch(`https://huggingface.co/api/models/${item.id}/tree/main`, {
          headers: { Accept: "application/json", "User-Agent": "AETHER-ModelDiscovery/1.0" },
          signal: AbortSignal.timeout(7000),
        });
        if (treeResp.ok) {
          const nodes = (await treeResp.json()) as HfModelTreeNode[];
          const ggufs = nodes
            .filter((n) => n.type === "file" && n.path.toLowerCase().endsWith(".gguf"))
            .sort((a, b) => {
              const score = (p: string) =>
                /q4_k_m/i.test(p) ? 1 : /q4_k_s|q4_0/i.test(p) ? 2 : /q8_0/i.test(p) ? 3 : 4;
              return score(a.path) - score(b.path) || Number(a.lfs?.size ?? a.size ?? 0) - Number(b.lfs?.size ?? b.size ?? 0);
            });
          if (ggufs.length > 0) {
            chosenFile = ggufs[0];
            chosenFormat = "GGUF";
          } else {
            const safeNode = nodes.find(
              (n) => n.type === "file" && (n.path.endsWith(".safetensors") || n.path.endsWith(".onnx"))
            );
            if (safeNode) {
              chosenFile = safeNode;
              chosenFormat = safeNode.path.endsWith(".onnx") ? "ONNX" : "Safetensors";
            }
          }
        }
      } catch {
        // Ignore per-repo tree lookup failure
      }

      const fileSize = Number(chosenFile?.lfs?.size ?? chosenFile?.size ?? 0);
      const estRamMb =
        fileSize > 0
          ? Math.max(600, Math.round((fileSize / (1024 * 1024)) * 1.45) + 300)
          : 2048;
      const fit = evaluateHostFit({
        format: chosenFormat,
        downloadBytes: fileSize,
        minRamMb: estRamMb,
      });

      const quantMatch = (chosenFile?.path || item.id).match(/Q\d_[A-Z0-9_]+|Q8_0/i);
      const fileName = chosenFile?.path.split("/").pop() || `${item.id.split("/").pop()}.gguf`;
      const rawSha = chosenFile?.lfs?.oid || "";
      const safeLocalId = item.id
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, "-")
        .slice(0, 64);

      discovered.push({
        id: `hf-mod-${crypto.createHash("sha256").update(`${item.id}:${fileName}`).digest("hex").slice(0, 12)}`,
        sourceProvider: "huggingface",
        repoId: item.id,
        name: sanitizeUntrustedWebText(item.id),
        modelRole: inferModelRoleCategory(item.id, inferred.capabilities),
        architecture: inferred.architecture,
        parameterCount: inferred.parameterCount,
        quantization: quantMatch ? quantMatch[0].toUpperCase() : chosenFormat,
        format: chosenFormat,
        supportedRuntime:
          chosenFormat === "GGUF"
            ? "llama.cpp"
            : chosenFormat === "Safetensors"
            ? "Transformers-Python"
            : "Catalog-Only",
        license: licDec.normalizedLicense,
        usageRestrictions: licDec.restrictions,
        downloadBytes: fileSize,
        minRamMb: estRamMb,
        minStorageMb: Math.ceil(fileSize / (1024 * 1024)) + 64,
        languages: inferred.languages,
        capabilities: inferred.capabilities,
        isCompatibleHost: fit.compatible,
        compatibilityReason: fit.reason,
        downloadUrl: chosenFile
          ? `https://huggingface.co/${item.id}/resolve/main/${chosenFile.path}`
          : `https://huggingface.co/${item.id}`,
        fileName,
        sha256: /^[a-f0-9]{64}$/i.test(rawSha) ? rawSha.toLowerCase() : "",
        status: fit.compatible ? "discovered" : "incompatible",
        localModelId: chosenFormat === "GGUF" ? safeLocalId : null,
        discoveredAt: now,
        updatedAt: now,
      });
    }

    upsertAcquisitionModelsBatch(discovered.map(toDbModelRow));
    return { models: discovered };
  } catch (err) {
    return {
      models: listCatalogedPretrainedModels(formatFilter === "all" ? undefined : formatFilter),
      error: err instanceof Error ? err.message : "Hugging Face model discovery failed.",
    };
  }
}

export async function discoverEcosystemModelsAcrossCategories(
  roles?: ModelRoleCategory[]
): Promise<{
  totalCataloged: number;
  categoriesCovered: string[];
  errors: Record<string, string>;
  models: CatalogedPretrainedModel[];
}> {
  syncBundledAndWebLlmModelsIntoCatalog();
  const targets = roles && roles.length > 0
    ? MODEL_ECOSYSTEM_CATEGORIES.filter((c) => roles.includes(c.role))
    : MODEL_ECOSYSTEM_CATEGORIES;
  const errors: Record<string, string> = {};

  for (let i = 0; i < targets.length; i += 3) {
    const batch = targets.slice(i, i + 3);
    await Promise.all(
      batch.map(async (cat) => {
        const res = await discoverHuggingFaceModels({
          query: cat.searchQuery,
          format: cat.hfFilter,
          limit: 3,
        });
        if (res.error) errors[cat.role] = res.error;
      })
    );
  }
  const all = listCatalogedPretrainedModels();
  return {
    totalCataloged: all.length,
    categoriesCovered: targets.map((c) => c.label),
    errors,
    models: all,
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
  if (params.userApproved !== true) {
    return {
      ok: false,
      modelId: params.catalogModelId,
      error: "Explicit user approval (userApproved: true) is required before downloading pretrained model weights.",
    };
  }
  syncBundledAndWebLlmModelsIntoCatalog();
  const model = getAcquisitionModelById(params.catalogModelId);
  if (!model) {
    return { ok: false, modelId: params.catalogModelId, error: "Catalog model not found." };
  }
  if (model.format !== "GGUF" || model.supportedRuntime !== "llama.cpp") {
    return {
      ok: false,
      modelId: params.catalogModelId,
      error: `Model format "${model.format}" (${model.supportedRuntime}) cannot be downloaded as server GGUF weights. Format compatibility is strictly enforced.`,
    };
  }
  let expectedSha256 = model.sha256;
  // If SHA-256 wasn't cached during summary catalog sync, fetch LFS OID live from HF tree API
  if (!expectedSha256 || !/^[a-f0-9]{64}$/i.test(expectedSha256)) {
    try {
      const treeResp = await fetch(`https://huggingface.co/api/models/${model.repoId}/tree/main`, {
        headers: { Accept: "application/json", "User-Agent": "AETHER-ModelDiscovery/2.0" },
        signal: AbortSignal.timeout(7000),
      });
      if (treeResp.ok) {
        const nodes = (await treeResp.json()) as HfModelTreeNode[];
        const exact = nodes.find((n) => n.type === "file" && n.path.endsWith(model.fileName));
        if (exact?.lfs?.oid && /^[a-f0-9]{64}$/i.test(exact.lfs.oid)) {
          expectedSha256 = exact.lfs.oid.toLowerCase();
        }
      }
    } catch {
      // Proceed to validation check below
    }
  }

  if (!expectedSha256 || !/^[a-f0-9]{64}$/i.test(expectedSha256)) {
    return {
      ok: false,
      modelId: params.catalogModelId,
      error: "Upstream LFS SHA-256 checksum is required before automated GGUF weight download.",
    };
  }

  const localId =
    model.localModelId ||
    model.repoId
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .slice(0, 64);

  const existingLocal = LOCAL_MODEL_CATALOG.find((m) => m.id === localId);
  if (!existingLocal) {
    const newEntry: LocalModelCatalogEntry = {
      id: localId,
      name: model.name,
      family: model.architecture.includes("Qwen")
        ? "Qwen"
        : model.architecture.includes("Llama")
        ? "Llama"
        : "SmolLM",
      parameterCount: model.parameterCount,
      quantization: model.quantization,
      format: "GGUF",
      runtime: "llama.cpp",
      repoId: model.repoId,
      fileName: model.fileName,
      downloadUrl: model.downloadUrl,
      expectedBytes: model.downloadBytes,
      expectedSha256,
      license: model.license,
      licenseUrl: `https://huggingface.co/${model.repoId}`,
      contextWindow: 4096,
      minRamMb: model.minRamMb,
      recommendedRamMb: Math.round(model.minRamMb * 1.4),
      capabilities: JSON.parse(model.capabilitiesJson) as string[],
      description: `Discovered GGUF model (${model.architecture}) acquired via Open-Source Model Library.`,
    };
    registerDynamicLocalModelEntry(newEntry);
  }

  if (params.waitForCompletion) {
    return downloadLocalModel(localId, {
      userApproved: true,
      autoActivate: params.autoActivate !== false,
    });
  }
  void downloadLocalModel(localId, {
    userApproved: true,
    autoActivate: params.autoActivate !== false,
  });
  return { ok: true, modelId: localId };
}
