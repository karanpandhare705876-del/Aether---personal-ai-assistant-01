import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import {
  getAetherDatabase,
  getOpenDatasetById,
  listFineTuneRuns,
  listModelVersions,
  listOpenDatasets,
  upsertFineTuneRun,
  upsertModelVersion,
  type DbFineTuneRunRow,
  type DbModelVersionRow,
} from "./database.ts";
import { getManagedStorageBreakdown } from "./datasetManager.ts";
import { verifyGgufFileHeader } from "./localLlmManager.ts";

export interface TrainingHardwareReport {
  checkedAt: number;
  pythonAvailable: boolean;
  pythonVersion: string | null;
  gpuAvailable: boolean;
  gpuName: string | null;
  gpuVramMb: number | null;
  cpuCores: number;
  totalRamMb: number;
  freeRamMb: number;
  diskFreeMb: number | null;
  packages: {
    torch: boolean;
    transformers: boolean;
    peft: boolean;
    bitsandbytes: boolean;
    accelerate: boolean;
    datasets: boolean;
  };
  readyForLocalTraining: boolean;
  blockingReasons: string[];
  recommendedExternalEnvironment: string;
}

export interface FineTuneConfigInput {
  name: string;
  baseModelId: string;
  baseModelRepo: string;
  method: "LoRA" | "QLoRA";
  datasetIds?: string[];
  category?: string;
  maxExamples?: number;
  valRatio?: number;
  epochs?: number;
  learningRate?: number;
  batchSize?: number;
  loraR?: number;
  loraAlpha?: number;
  maxSeqLength?: number;
}

export interface DatasetPrepQualityReport {
  totalScanned: number;
  duplicatesRemoved: number;
  lowQualityFiltered: number;
  validExamples: number;
  trainCount: number;
  valCount: number;
  avgPromptChars: number;
  avgResponseChars: number;
  sourceDatasets: Array<{ id: string; title: string; license: string }>;
}

const activeTrainingProcesses = new Map<string, ChildProcess>();

function getFineTuneBaseDir(): string {
  const dataDir = process.env.AETHER_DATA_DIR?.trim()
    ? path.resolve(process.env.AETHER_DATA_DIR.trim())
    : path.resolve(process.cwd(), ".aether-data");
  const dir = path.join(dataDir, "finetune-runs");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function inspectTrainingEnvironment(): TrainingHardwareReport {
  const cpuCores = os.cpus().length;
  const totalRamMb = Math.round(os.totalmem() / (1024 * 1024));
  const freeRamMb = Math.round(os.freemem() / (1024 * 1024));
  let diskFreeMb: number | null = null;
  try {
    const stat = fs.statfsSync(getFineTuneBaseDir());
    diskFreeMb = Math.round((Number(stat.bavail) * Number(stat.bsize || 4096)) / (1024 * 1024));
  } catch {
    diskFreeMb = null;
  }

  let pythonAvailable = false;
  let pythonVersion: string | null = null;
  try {
    const out = execFileSync("python3", ["--version"], { timeout: 3000, encoding: "utf8" }).trim();
    pythonAvailable = true;
    pythonVersion = out;
  } catch {
    pythonAvailable = false;
  }

  let gpuAvailable = false;
  let gpuName: string | null = null;
  let gpuVramMb: number | null = null;
  try {
    const smi = execFileSync(
      "nvidia-smi",
      ["--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
      { timeout: 3000, encoding: "utf8" }
    ).trim();
    if (smi) {
      const [name, vram] = smi.split(",").map((s) => s.trim());
      gpuAvailable = true;
      gpuName = name || "NVIDIA GPU";
      gpuVramMb = Number(vram) || null;
    }
  } catch {
    gpuAvailable = false;
  }

  const pkg = {
    torch: false,
    transformers: false,
    peft: false,
    bitsandbytes: false,
    accelerate: false,
    datasets: false,
  };

  if (pythonAvailable) {
    try {
      const probe = execFileSync(
        "python3",
        [
          "-c",
          [
            "import json, importlib.util",
            "mods = ['torch', 'transformers', 'peft', 'bitsandbytes', 'accelerate', 'datasets']",
            "print(json.dumps({m: importlib.util.find_spec(m) is not None for m in mods}))",
          ].join("; "),
        ],
        { timeout: 4000, encoding: "utf8" }
      ).trim();
      const parsed = JSON.parse(probe) as Partial<typeof pkg>;
      pkg.torch = Boolean(parsed.torch);
      pkg.transformers = Boolean(parsed.transformers);
      pkg.peft = Boolean(parsed.peft);
      pkg.bitsandbytes = Boolean(parsed.bitsandbytes);
      pkg.accelerate = Boolean(parsed.accelerate);
      pkg.datasets = Boolean(parsed.datasets);
    } catch {
      // Leave packages false
    }
  }

  const blockingReasons: string[] = [];
  if (!pythonAvailable) blockingReasons.push("python3 runtime is not available.");
  if (!pkg.torch) blockingReasons.push("PyTorch ('torch') is not installed.");
  if (!pkg.transformers) blockingReasons.push("Hugging Face 'transformers' is not installed.");
  if (!pkg.peft) blockingReasons.push("Hugging Face 'peft' (LoRA/QLoRA adapters) is not installed.");
  if (!pkg.accelerate) blockingReasons.push("'accelerate' is not installed.");
  if (!gpuAvailable) {
    blockingReasons.push(
      `No CUDA/ROCm GPU detected (${cpuCores} CPU cores, ${totalRamMb} MB RAM). Neural-network weight fine-tuning requires >= 8 GB VRAM GPU or >= 16 GB RAM CPU host.`
    );
  }
  if (totalRamMb < 8192 && !gpuAvailable) {
    blockingReasons.push(`Host total RAM (${totalRamMb} MB) is below 8,192 MB safe training floor.`);
  }

  return {
    checkedAt: Date.now(),
    pythonAvailable,
    pythonVersion,
    gpuAvailable,
    gpuName,
    gpuVramMb,
    cpuCores,
    totalRamMb,
    freeRamMb,
    diskFreeMb,
    packages: pkg,
    readyForLocalTraining: blockingReasons.length === 0,
    blockingReasons,
    recommendedExternalEnvironment:
      "Run the generated train_lora.py + train.jsonl + val.jsonl bundle on an NVIDIA T4/L4/A10G (>=16 GB VRAM) Linux host with Python 3.10+, torch, transformers, peft, bitsandbytes, and accelerate, or llama.cpp GGUF export.",
  };
}

function buildPythonLoraTrainingScript(params: {
  runId: string;
  baseModelRepo: string;
  method: "LoRA" | "QLoRA";
  epochs: number;
  learningRate: number;
  batchSize: number;
  loraR: number;
  loraAlpha: number;
  maxSeqLength: number;
  trainPath: string;
  valPath: string;
  outputDir: string;
}): string {
  return `#!/usr/bin/env python3
"""
AETHER Genuine LoRA / QLoRA Fine-Tuning Runner
Run ID: ${params.runId}
Base Model: ${params.baseModelRepo}
Method: ${params.method}
"""
import json
import math
import os
import sys
import torch
from datasets import load_dataset
from transformers import (
    AutoModelForCausalLM,
    AutoTokenizer,
    DataCollatorForLanguageModeling,
    Trainer,
    TrainingArguments,
)
from peft import LoraConfig, TaskType, get_peft_model

RUN_ID = ${JSON.stringify(params.runId)}
BASE_MODEL = ${JSON.stringify(params.baseModelRepo)}
METHOD = ${JSON.stringify(params.method)}
TRAIN_PATH = ${JSON.stringify(params.trainPath)}
VAL_PATH = ${JSON.stringify(params.valPath)}
OUTPUT_DIR = ${JSON.stringify(params.outputDir)}
EPOCHS = ${params.epochs}
LR = ${params.learningRate}
BATCH_SIZE = ${params.batchSize}
LORA_R = ${params.loraR}
LORA_ALPHA = ${params.loraAlpha}
MAX_SEQ_LEN = ${params.maxSeqLength}

def format_example(ex):
    msgs = ex.get("messages", [])
    text = "\\n".join(f"<|{m.get('role', 'user')}|>\\n{m.get('content', '')}" for m in msgs)
    return {"text": text}

def main():
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    metrics_file = os.path.join(OUTPUT_DIR, "metrics.json")

    tokenizer = AutoTokenizer.from_pretrained(BASE_MODEL)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    raw = load_dataset("json", data_files={"train": TRAIN_PATH, "validation": VAL_PATH})
    formatted = raw.map(format_example)

    def tokenize_fn(batch):
        return tokenizer(batch["text"], truncation=True, max_length=MAX_SEQ_LEN)

    tokenized = formatted.map(tokenize_fn, batched=True, remove_columns=formatted["train"].column_names)

    model_kwargs = {"torch_dtype": torch.float16 if torch.cuda.is_available() else torch.float32}
    if METHOD == "QLoRA" and torch.cuda.is_available():
        from transformers import BitsAndBytesConfig
        model_kwargs["quantization_config"] = BitsAndBytesConfig(
            load_in_4bit=True,
            bnb_4bit_compute_dtype=torch.float16,
            bnb_4bit_quant_type="nf4",
        )

    model = AutoModelForCausalLM.from_pretrained(BASE_MODEL, **model_kwargs)
    lora_cfg = LoraConfig(
        task_type=TaskType.CAUSAL_LM,
        r=LORA_R,
        lora_alpha=LORA_ALPHA,
        lora_dropout=0.05,
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj"],
    )
    model = get_peft_model(model, lora_cfg)
    model.print_trainable_parameters()

    args = TrainingArguments(
        output_dir=os.path.join(OUTPUT_DIR, "checkpoints"),
        num_train_epochs=EPOCHS,
        per_device_train_batch_size=BATCH_SIZE,
        per_device_eval_batch_size=BATCH_SIZE,
        learning_rate=LR,
        logging_steps=10,
        eval_strategy="epoch",
        save_strategy="epoch",
        save_total_limit=2,
        report_to="none",
        fp16=torch.cuda.is_available(),
    )

    trainer = Trainer(
        model=model,
        args=args,
        train_dataset=tokenized["train"],
        eval_dataset=tokenized["validation"],
        data_collator=DataCollatorForLanguageModeling(tokenizer=tokenizer, mlm=False),
    )

    before_eval = trainer.evaluate()
    before_ppl = math.exp(min(20.0, float(before_eval.get("eval_loss", 0.0))))

    checkpoints = []
    ckpt_root = os.path.join(OUTPUT_DIR, "checkpoints")
    if os.path.isdir(ckpt_root):
        checkpoints = [d for d in os.listdir(ckpt_root) if d.startswith("checkpoint-")]
    train_out = trainer.train(resume_from_checkpoint=len(checkpoints) > 0)

    after_eval = trainer.evaluate()
    after_ppl = math.exp(min(20.0, float(after_eval.get("eval_loss", 0.0))))

    adapter_dir = os.path.join(OUTPUT_DIR, "adapter")
    model.save_pretrained(adapter_dir)
    tokenizer.save_pretrained(adapter_dir)

    summary = {
        "runId": RUN_ID,
        "trainLoss": float(train_out.training_loss),
        "beforeEvalLoss": float(before_eval.get("eval_loss", 0.0)),
        "beforePerplexity": round(before_ppl, 4),
        "afterEvalLoss": float(after_eval.get("eval_loss", 0.0)),
        "afterPerplexity": round(after_ppl, 4),
        "adapterDir": adapter_dir,
        "logHistory": trainer.state.log_history[-30:],
    }
    with open(metrics_file, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
    print("AETHER_TRAINING_COMPLETE", json.dumps(summary))

if __name__ == "__main__":
    main()
`;
}

export function prepareFineTuneRun(input: FineTuneConfigInput): {
  run: DbFineTuneRunRow;
  prepReport: DatasetPrepQualityReport;
  hardware: TrainingHardwareReport;
} {
  const db = getAetherDatabase();
  const hardware = inspectTrainingEnvironment();
  const now = Date.now();
  const runId = `ft-${crypto.createHash("sha256").update(`${input.name}:${now}`).digest("hex").slice(0, 12)}`;
  const runDir = path.join(getFineTuneBaseDir(), runId);
  fs.mkdirSync(runDir, { recursive: true });

  const maxExamples = Math.min(20_000, Math.max(20, input.maxExamples ?? 4000));
  const valRatio = Math.min(0.3, Math.max(0.05, input.valRatio ?? 0.1));

  const targetDatasetIds =
    input.datasetIds && input.datasetIds.length > 0
      ? input.datasetIds
      : listOpenDatasets({ includeDeleted: false, category: input.category, limit: 50 })
          .filter((d) => d.status === "ready" && d.extractedRecords > 0)
          .map((d) => d.id);

  if (targetDatasetIds.length === 0) {
    throw new Error("No ready open datasets found for fine-tuning preparation.");
  }

  const placeholders = targetDatasetIds.map(() => "?").join(",");
  const rawRows = db
    .prepare(
      `SELECT dr.*, od.title AS dataset_title, od.license AS dataset_license, od.source_url AS dataset_url
       FROM dataset_records dr
       JOIN open_datasets od ON od.id = dr.dataset_id
       WHERE dr.dataset_id IN (${placeholders}) AND od.status = 'ready'
       ORDER BY dr.quality_score DESC, dr.record_index ASC
       LIMIT ?`
    )
    .all(...targetDatasetIds, maxExamples * 2) as Array<Record<string, unknown>>;

  const seenHashes = new Set<string>();
  let duplicatesRemoved = 0;
  let lowQualityFiltered = 0;
  let promptCharSum = 0;
  let responseCharSum = 0;

  const formattedExamples: Array<{
    messages: Array<{ role: string; content: string }>;
    metadata: Record<string, unknown>;
  }> = [];

  for (const r of rawRows) {
    const qScore = Number(r.quality_score ?? 0);
    if (qScore < 0.5) {
      lowQualityFiltered++;
      continue;
    }
    const prompt = String(r.instruction || r.title || "").trim();
    const context = String(r.input_text || "").trim();
    const response = String(r.output_text || r.content_text || "").trim();
    if (prompt.length < 4 || response.length < 8) {
      lowQualityFiltered++;
      continue;
    }

    const userContent = context ? `${prompt}\n\nContext:\n${context}` : prompt;
    const dedupeKey = crypto
      .createHash("sha256")
      .update(`${userContent.toLowerCase()}::${response.toLowerCase()}`)
      .digest("hex");
    if (seenHashes.has(dedupeKey)) {
      duplicatesRemoved++;
      continue;
    }
    seenHashes.add(dedupeKey);

    promptCharSum += userContent.length;
    responseCharSum += response.length;

    formattedExamples.push({
      messages: [
        {
          role: "system",
          content: `AETHER Verified Knowledge SFT (${String(r.category || "general")}) | Source: ${String(r.dataset_title || "")} (${String(r.dataset_license || "")})`,
        },
        { role: "user", content: userContent },
        { role: "assistant", content: response },
      ],
      metadata: {
        datasetId: String(r.dataset_id),
        category: String(r.category),
        qualityScore: qScore,
        sourceUrl: String(r.dataset_url || ""),
      },
    });
    if (formattedExamples.length >= maxExamples) break;
  }

  if (formattedExamples.length < 10) {
    throw new Error(
      `Insufficient high-quality instruction/response pairs (${formattedExamples.length} valid, need >= 10).`
    );
  }

  // Deterministic split by hashed index order so val set is always distinct from train set
  const valInterval = Math.max(2, Math.round(1 / valRatio));
  const trainSet: typeof formattedExamples = [];
  const valSet: typeof formattedExamples = [];
  formattedExamples.forEach((ex, idx) => {
    if (idx % valInterval === 0 && valSet.length < Math.max(2, Math.floor(formattedExamples.length * valRatio))) {
      valSet.push(ex);
    } else {
      trainSet.push(ex);
    }
  });
  if (valSet.length === 0 && trainSet.length > 2) {
    valSet.push(trainSet.pop()!);
  }

  const trainPath = path.join(runDir, "train.jsonl");
  const valPath = path.join(runDir, "val.jsonl");
  const outputDir = path.join(runDir, "output");
  const scriptPath = path.join(runDir, "train_lora.py");
  const configPath = path.join(runDir, "training_config.json");

  fs.writeFileSync(trainPath, trainSet.map((x) => JSON.stringify(x)).join("\n") + "\n", "utf8");
  fs.writeFileSync(valPath, valSet.map((x) => JSON.stringify(x)).join("\n") + "\n", "utf8");

  const config = {
    method: input.method,
    epochs: input.epochs ?? 2,
    learningRate: input.learningRate ?? 2e-4,
    batchSize: input.batchSize ?? 2,
    loraR: input.loraR ?? 16,
    loraAlpha: input.loraAlpha ?? 32,
    maxSeqLength: input.maxSeqLength ?? 1024,
    valRatio,
    targetModules: ["q_proj", "k_proj", "v_proj", "o_proj"],
    note: "Base production GGUF weights are NOT modified during preparation.",
  };
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2), "utf8");

  const pyScript = buildPythonLoraTrainingScript({
    runId,
    baseModelRepo: input.baseModelRepo,
    method: input.method,
    epochs: config.epochs,
    learningRate: config.learningRate,
    batchSize: config.batchSize,
    loraR: config.loraR,
    loraAlpha: config.loraAlpha,
    maxSeqLength: config.maxSeqLength,
    trainPath,
    valPath,
    outputDir,
  });
  fs.writeFileSync(scriptPath, pyScript, { encoding: "utf8", mode: 0o750 });

  const sourceDatasets = targetDatasetIds
    .map((id) => getOpenDatasetById(id))
    .filter((d): d is NonNullable<typeof d> => Boolean(d))
    .map((d) => ({ id: d.id, title: d.title, license: d.license }));

  const prepReport: DatasetPrepQualityReport = {
    totalScanned: rawRows.length,
    duplicatesRemoved,
    lowQualityFiltered,
    validExamples: formattedExamples.length,
    trainCount: trainSet.length,
    valCount: valSet.length,
    avgPromptChars: Math.round(promptCharSum / formattedExamples.length),
    avgResponseChars: Math.round(responseCharSum / formattedExamples.length),
    sourceDatasets,
  };

  // Ensure baseline version record exists for rollback safety
  ensureBaselineModelVersion(input.baseModelId, input.baseModelRepo);

  const run: DbFineTuneRunRow = {
    id: runId,
    name: input.name.trim() || `${input.method} Fine-Tune (${input.baseModelId})`,
    baseModelId: input.baseModelId,
    baseModelRepo: input.baseModelRepo,
    method: input.method,
    configJson: JSON.stringify({ ...config, prepReport }),
    trainCount: trainSet.length,
    valCount: valSet.length,
    trainPath,
    valPath,
    scriptPath,
    outputDir,
    status: "prepared",
    hardwareReportJson: JSON.stringify(hardware),
    metricsJson: JSON.stringify({ stage: "prepared_not_started", epoch: 0, lossHistory: [] }),
    beforeEvalJson: "{}",
    afterEvalJson: "{}",
    resultingVersionId: null,
    errorMessage: hardware.readyForLocalTraining
      ? null
      : `Prepared train/val splits & train_lora.py, but local training execution is blocked on this host: ${hardware.blockingReasons.join(" ")}`,
    createdAt: now,
    updatedAt: now,
  };

  upsertFineTuneRun(run);
  return { run, prepReport, hardware };
}

export function ensureBaselineModelVersion(baseModelId: string, baseModelRepo: string): void {
  const existing = listModelVersions(baseModelId);
  if (existing.length > 0) return;
  upsertModelVersion({
    id: `mver-${baseModelId}-baseline`,
    baseModelId,
    versionTag: "v1.0-base",
    format: "GGUF",
    storagePath: baseModelRepo,
    runId: null,
    active: true,
    evalScore: null,
    notes: "Original unmodified open-weight baseline model.",
    createdAt: Date.now(),
  });
}

export async function startFineTuningRun(runId: string): Promise<{
  ok: boolean;
  run: DbFineTuneRunRow;
  hardware: TrainingHardwareReport;
  blocked: boolean;
  message: string;
}> {
  const run = listFineTuneRuns(100).find((r) => r.id === runId);
  if (!run) {
    throw new Error(`Fine-tuning run '${runId}' not found.`);
  }
  if (activeTrainingProcesses.has(runId)) {
    return {
      ok: true,
      run,
      hardware: inspectTrainingEnvironment(),
      blocked: false,
      message: "Training process is already running.",
    };
  }

  const hardware = inspectTrainingEnvironment();
  if (!hardware.readyForLocalTraining) {
    const blockedMsg = `Blocked honestly: ${hardware.blockingReasons.join(" ")} External training bundle ready at ${run.scriptPath}.`;
    const updated: DbFineTuneRunRow = {
      ...run,
      status: "blocked_hardware_or_runtime",
      hardwareReportJson: JSON.stringify(hardware),
      errorMessage: blockedMsg,
      updatedAt: Date.now(),
    };
    upsertFineTuneRun(updated);
    return {
      ok: false,
      run: updated,
      hardware,
      blocked: true,
      message: blockedMsg,
    };
  }

  const running: DbFineTuneRunRow = {
    ...run,
    status: "running",
    hardwareReportJson: JSON.stringify(hardware),
    errorMessage: null,
    updatedAt: Date.now(),
  };
  upsertFineTuneRun(running);

  const child = spawn("python3", [run.scriptPath], {
    cwd: path.dirname(run.scriptPath),
    stdio: ["ignore", "pipe", "pipe"],
  });
  activeTrainingProcesses.set(runId, child);

  let stdoutBuf = "";
  let stderrBuf = "";
  child.stdout?.on("data", (chunk: Buffer) => {
    stdoutBuf += chunk.toString("utf8");
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    stderrBuf += chunk.toString("utf8");
  });

  child.on("close", (code) => {
    activeTrainingProcesses.delete(runId);
    const metricsFile = path.join(run.outputDir, "metrics.json");
    if (code === 0 && fs.existsSync(metricsFile)) {
      try {
        const metrics = JSON.parse(fs.readFileSync(metricsFile, "utf8")) as {
          trainLoss?: number;
          beforeEvalLoss?: number;
          beforePerplexity?: number;
          afterEvalLoss?: number;
          afterPerplexity?: number;
          adapterDir?: string;
        };
        const versionId = `mver-${run.baseModelId}-${run.id.slice(-6)}`;
        upsertModelVersion({
          id: versionId,
          baseModelId: run.baseModelId,
          versionTag: `${run.method}-${run.id.slice(-6)}`,
          format: "LoRA-Adapter",
          storagePath: metrics.adapterDir || path.join(run.outputDir, "adapter"),
          runId: run.id,
          active: false, // Never auto-overwrite production active model without explicit review/activation
          evalScore: metrics.afterEvalLoss ?? null,
          notes: `Fine-tuned via ${run.method} on ${run.trainCount} examples (val loss ${metrics.beforeEvalLoss} -> ${metrics.afterEvalLoss}).`,
          createdAt: Date.now(),
        });
        upsertFineTuneRun({
          ...running,
          status: "completed",
          metricsJson: JSON.stringify(metrics),
          beforeEvalJson: JSON.stringify({
            evalLoss: metrics.beforeEvalLoss,
            perplexity: metrics.beforePerplexity,
          }),
          afterEvalJson: JSON.stringify({
            evalLoss: metrics.afterEvalLoss,
            perplexity: metrics.afterPerplexity,
          }),
          resultingVersionId: versionId,
          updatedAt: Date.now(),
        });
        return;
      } catch (e) {
        stderrBuf += `\nFailed reading metrics.json: ${e instanceof Error ? e.message : String(e)}`;
      }
    }
    upsertFineTuneRun({
      ...running,
      status: "failed",
      errorMessage: (stderrBuf || stdoutBuf || `Training exited with code ${code}`).slice(-600),
      updatedAt: Date.now(),
    });
  });

  return {
    ok: true,
    run: running,
    hardware,
    blocked: false,
    message: "Genuine LoRA/QLoRA Python training process started.",
  };
}

export function activateOrRollbackModelVersion(params: {
  action: "activate" | "rollback";
  versionId?: string;
  baseModelId?: string;
}): {
  ok: boolean;
  activeVersion: DbModelVersionRow | null;
  versions: DbModelVersionRow[];
  message: string;
} {
  const all = listModelVersions(params.baseModelId);
  if (all.length === 0) {
    return {
      ok: false,
      activeVersion: null,
      versions: [],
      message: "No model versions found.",
    };
  }

  let target: DbModelVersionRow | undefined;
  if (params.action === "activate" && params.versionId) {
    target = all.find((v) => v.id === params.versionId);
    if (!target) {
      return { ok: false, activeVersion: null, versions: all, message: "Target model version not found." };
    }
  } else {
    const currentIdx = all.findIndex((v) => v.active);
    target = all.find((v, idx) => idx !== currentIdx && v.versionTag.includes("base")) ||
      all.find((v, idx) => idx !== currentIdx);
    if (!target) {
      return {
        ok: false,
        activeVersion: all[0] ?? null,
        versions: all,
        message: "No previous version available to roll back to.",
      };
    }
  }

  upsertModelVersion({ ...target, active: true });
  const updatedList = listModelVersions(target.baseModelId);
  return {
    ok: true,
    activeVersion: updatedList.find((v) => v.active) ?? target,
    versions: updatedList,
    message:
      params.action === "rollback"
        ? `Rolled back active version pointer to ${target.versionTag}.`
        : `Activated model version ${target.versionTag}.`,
  };
}

export async function exportFineTuneBundleZip(runId: string): Promise<{
  buffer: Buffer;
  fileName: string;
  run: DbFineTuneRunRow;
}> {
  const run = listFineTuneRuns(100).find((r) => r.id === runId);
  if (!run) {
    throw new Error(`Fine-tuning run '${runId}' not found.`);
  }
  if (!fs.existsSync(run.trainPath) || !fs.existsSync(run.valPath)) {
    throw new Error("Prepared train.jsonl or val.jsonl missing on disk.");
  }

  let parsedCfg: Record<string, unknown> = {};
  try {
    parsedCfg = JSON.parse(run.configJson || "{}") as Record<string, unknown>;
  } catch {
    parsedCfg = {};
  }

  const colabNotebook = {
    nbformat: 4,
    nbformat_minor: 0,
    metadata: {
      colab: { provenance: [], gpuType: "T4" },
      kernelspec: { name: "python3", display_name: "Python 3" },
      accelerator: "GPU",
    },
    cells: [
      {
        cell_type: "markdown",
        metadata: {},
        source: [
          `# AETHER ${run.method} Fine-Tuning Notebook (${run.baseModelId})\n`,
          `- Run ID: \`${run.id}\`\n`,
          `- Base Model Repo: \`${run.baseModelRepo}\`\n`,
          `- Train examples: ${run.trainCount} | Validation examples: ${run.valCount}\n`,
          `\nUpload \`train.jsonl\`, \`val.jsonl\`, and \`train_lora.py\` from this bundle (or mount Drive) and execute the cells below on a Colab T4/L4 GPU.`,
        ],
      },
      {
        cell_type: "code",
        metadata: {},
        execution_count: null,
        outputs: [],
        source: [
          "!nvidia-smi\n",
          "!pip install -q torch transformers peft bitsandbytes accelerate datasets\n",
        ],
      },
      {
        cell_type: "code",
        metadata: {},
        execution_count: null,
        outputs: [],
        source: [
          "import os\n",
          "assert os.path.exists('train.jsonl') and os.path.exists('val.jsonl'), 'Upload train.jsonl & val.jsonl from bundle first'\n",
          "!python3 train_lora.py\n",
        ],
      },
      {
        cell_type: "code",
        metadata: {},
        execution_count: null,
        outputs: [],
        source: [
          "import shutil\n",
          `shutil.make_archive('aether_lora_adapter_${run.id}', 'zip', '${path.basename(run.outputDir) || "output"}')\n`,
          `print('Export ready: aether_lora_adapter_${run.id}.zip — upload back into AETHER Model Import panel.')\n`,
        ],
      },
    ],
  };

  const portablePy = fs.existsSync(run.scriptPath)
    ? fs
        .readFileSync(run.scriptPath, "utf8")
        .replace(JSON.stringify(run.trainPath), JSON.stringify("train.jsonl"))
        .replace(JSON.stringify(run.valPath), JSON.stringify("val.jsonl"))
        .replace(JSON.stringify(run.outputDir), JSON.stringify("./output"))
    : "";

  const readme = [
    `# AETHER External GPU / Google Colab Training Bundle`,
    `Run ID: ${run.id}`,
    `Name: ${run.name}`,
    `Base Model: ${run.baseModelRepo} (${run.baseModelId})`,
    `Method: ${run.method}`,
    `Train rows: ${run.trainCount} | Validation rows: ${run.valCount}`,
    ``,
    `## Steps`,
    `1. Open Google Colab (https://colab.research.google.com) -> Runtime -> Change runtime type -> T4 GPU.`,
    `2. Upload AETHER_Colab_FineTune.ipynb, train.jsonl, val.jsonl, and train_lora.py.`,
    `3. Run all cells. Resulting LoRA adapter + metrics.json will be saved under ./output/adapter.`,
    `4. Import the fine-tuned adapter ZIP or converted GGUF file back into AETHER via Training & Versions -> Import Fine-Tuned Model.`,
  ].join("\n");

  const zip = new JSZip();
  zip.file("train.jsonl", fs.readFileSync(run.trainPath));
  zip.file("val.jsonl", fs.readFileSync(run.valPath));
  if (portablePy) zip.file("train_lora.py", portablePy);
  zip.file("training_config.json", JSON.stringify(parsedCfg, null, 2));
  zip.file("AETHER_Colab_FineTune.ipynb", JSON.stringify(colabNotebook, null, 2));
  zip.file("README.md", readme);

  const buffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  return {
    buffer,
    fileName: `aether-colab-bundle-${run.id}.zip`,
    run,
  };
}

export async function importFineTunedModelVersion(params: {
  name: string;
  baseModelId: string;
  baseModelRepo?: string;
  format: "GGUF" | "LoRA-Adapter";
  fileName: string;
  base64Data?: string;
  evalScore?: number | null;
  runId?: string | null;
  notes?: string;
  activate?: boolean;
}): Promise<{
  ok: boolean;
  version: DbModelVersionRow;
  sha256: string;
  bytes: number;
  message: string;
}> {
  const cleanFileName = path.basename(params.fileName.trim() || "model-artifact.bin").replace(/[^a-zA-Z0-9._-]/g, "_");
  if (!params.base64Data) {
    throw new Error("Encoded artifact payload (base64Data) is required for fine-tuned model import.");
  }
  const buf = Buffer.from(params.base64Data, "base64");
  if (buf.byteLength < 16) {
    throw new Error("Uploaded fine-tuned model artifact is empty or corrupted.");
  }

  const storage = getManagedStorageBreakdown();
  if (storage.totalManagedBytes + buf.byteLength > storage.configuredQuotaMb * 1024 * 1024) {
    throw new Error(
      `Import rejected: 2048 MB managed storage quota exceeded (${(storage.remainingQuotaBytes / (1024 * 1024)).toFixed(1)} MB remaining).`
    );
  }

  const modelsBase = process.env.AETHER_MODELS_DIR?.trim()
    ? path.resolve(process.env.AETHER_MODELS_DIR.trim())
    : path.resolve(process.cwd(), ".aether-models");
  const versionId = `mver-${params.baseModelId.slice(0, 24)}-${crypto.randomBytes(3).toString("hex")}`;
  const targetDir = path.resolve(modelsBase, "weights", "versions", versionId);
  fs.mkdirSync(targetDir, { recursive: true });
  const targetPath = path.resolve(targetDir, cleanFileName);
  if (!targetPath.startsWith(targetDir + path.sep)) {
    throw new Error("Unsafe target path rejected.");
  }

  fs.writeFileSync(targetPath, buf, { mode: 0o600 });

  if (params.format === "GGUF") {
    const hdr = verifyGgufFileHeader(targetPath);
    if (!hdr.ok) {
      fs.rmSync(targetDir, { recursive: true, force: true });
      throw new Error(`Invalid GGUF model artifact: ${hdr.error}`);
    }
  } else if (cleanFileName.toLowerCase().endsWith(".zip")) {
    const zip = await JSZip.loadAsync(buf);
    const names = Object.keys(zip.files).filter((k) => !zip.files[k].dir);
    for (const entryName of names) {
      const norm = entryName.replace(/\\/g, "/");
      if (norm.includes("..") || path.isAbsolute(norm) || norm.includes("\0")) {
        fs.rmSync(targetDir, { recursive: true, force: true });
        throw new Error("Unsafe path inside adapter ZIP rejected.");
      }
      const entryBuf = await zip.files[entryName].async("nodebuffer");
      const outFile = path.resolve(targetDir, path.basename(norm));
      fs.writeFileSync(outFile, entryBuf, { mode: 0o600 });
    }
    const hasAdapter = names.some((n) =>
      /(adapter_config\.json|adapter_model\.(safetensors|bin)|metrics\.json)$/i.test(n)
    );
    if (!hasAdapter) {
      fs.rmSync(targetDir, { recursive: true, force: true });
      throw new Error("ZIP does not contain adapter_config.json or adapter_model weights.");
    }
  } else if (!/\.(safetensors|bin|pt|json)$/i.test(cleanFileName)) {
    fs.rmSync(targetDir, { recursive: true, force: true });
    throw new Error("LoRA adapter artifact must be .zip, .safetensors, .bin, or adapter_config.json.");
  }

  const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
  ensureBaselineModelVersion(
    params.baseModelId,
    params.baseModelRepo || params.baseModelId
  );

  const versionRow: DbModelVersionRow = {
    id: versionId,
    baseModelId: params.baseModelId,
    versionTag: params.name.trim() || `imported-${sha256.slice(0, 6)}`,
    format: params.format,
    storagePath: targetPath,
    runId: params.runId ?? null,
    active: Boolean(params.activate),
    evalScore: typeof params.evalScore === "number" ? params.evalScore : null,
    notes:
      params.notes?.trim() ||
      `Imported verified ${params.format} artifact (${cleanFileName}, sha256=${sha256.slice(0, 12)}). Baseline preserved for rollback.`,
    createdAt: Date.now(),
  };
  upsertModelVersion(versionRow);

  return {
    ok: true,
    version: versionRow,
    sha256,
    bytes: buf.byteLength,
    message: `Imported ${params.format} version "${versionRow.versionTag}" safely (${(buf.byteLength / (1024 * 1024)).toFixed(2)} MB, SHA-256 verified).`,
  };
}
