import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import {
  evaluateLicensePolicy,
  type TrainingDatasetCategory,
} from "./acquisitionDiscovery.ts";
import {
  type DbOpenDatasetRow,
  getAetherDatabase,
  getOpenDatasetById,
  listAcquisitionJobs,
  listOpenDatasets,
} from "./database.ts";
import {
  cancelDatasetDownload,
  getAcquisitionDirs,
  getActiveDatasetDownloadProgress,
  getManagedStorageBreakdown,
  getStorageQuotaMb,
  pauseDatasetDownload,
  purgeDatasetPermanently,
  queueAndDownloadDataset,
  reindexDatasetById,
  resumeOrRetryDataset,
  setStorageQuotaMb,
  verifyDatasetIntegrity,
} from "./datasetManager.ts";
import { exportKnowledgeLibraryJsonl, getKnowledgeLibraryStats } from "./universalLearning.ts";

export interface ApprovedKnowledgeResource {
  id: string;
  title: string;
  provider: "huggingface_datasets" | "github_official_docs";
  domainLabel: string;
  category: TrainingDatasetCategory;
  license: "MIT" | "Apache-2.0" | "BSD-3-Clause" | "BSD-2-Clause" | "CC-BY-4.0" | "CC0-1.0";
  attribution: string;
  version: string;
  format: "jsonl" | "json" | "csv" | "zip";
  sourceUrl: string;
  downloadUrl: string;
  estimatedBytes: number;
  language: string;
  description: string;
  priority: "core" | "expansion" | "large";
  wave?: "baseline" | "expansion";
}

export const BASELINE_RESOURCE_IDS = new Set([
  "hub-code-alpaca-20k",
  "hub-indicqa-hi",
  "hub-indicqa-mr",
  "hub-finance-alpaca",
  "hub-rust-by-example",
  "hub-public-apis",
  "hub-free-programming-books",
  "hub-hf-course",
  "hub-react-docs",
  "hub-android-nowinandroid",
  "hub-typescript-docs",
  "hub-kubernetes-docs",
]);

// Every entry's upstream license was verified live against GitHub / Hugging Face APIs.
// Zero CC-BY-SA, zero CC-BY-NC, zero ODC-BY, zero gated repos, zero NOASSERTION repos.
export const APPROVED_REAL_KNOWLEDGE_CATALOG: ApprovedKnowledgeResource[] = [
  {
    id: "hub-code-alpaca-20k",
    title: "CodeAlpaca 20K Programming Instructions",
    provider: "huggingface_datasets",
    domainLabel: "Programming & Software Engineering",
    category: "programming",
    license: "CC-BY-4.0",
    attribution: "sahil2801/CodeAlpaca-20k (CC-BY-4.0)",
    version: "main",
    format: "json",
    sourceUrl: "https://huggingface.co/datasets/sahil2801/CodeAlpaca-20k",
    downloadUrl: "https://huggingface.co/datasets/sahil2801/CodeAlpaca-20k/resolve/main/code_alpaca_20k.json",
    estimatedBytes: 8_100_000,
    language: "en",
    description: "20,000 programming instruction, input, and code solution pairs across Python, JS, C++, Java, and SQL.",
    priority: "core",
  },
  {
    id: "hub-indicqa-hi",
    title: "AI4Bharat IndicQA — Hindi",
    provider: "huggingface_datasets",
    domainLabel: "Hindi, Marathi, English & Multilingual",
    category: "multilingual",
    license: "CC-BY-4.0",
    attribution: "AI4Bharat IndicQA (CC-BY-4.0)",
    version: "main",
    format: "json",
    sourceUrl: "https://huggingface.co/datasets/ai4bharat/IndicQA/blob/main/data/indicqa.hi.json",
    downloadUrl: "https://huggingface.co/datasets/ai4bharat/IndicQA/resolve/main/data/indicqa.hi.json",
    estimatedBytes: 2_600_000,
    language: "hi",
    description: "Human-annotated Hindi reading comprehension passages and question-answer pairs.",
    priority: "core",
  },
  {
    id: "hub-indicqa-mr",
    title: "AI4Bharat IndicQA — Marathi",
    provider: "huggingface_datasets",
    domainLabel: "Hindi, Marathi, English & Multilingual",
    category: "multilingual",
    license: "CC-BY-4.0",
    attribution: "AI4Bharat IndicQA (CC-BY-4.0)",
    version: "main",
    format: "json",
    sourceUrl: "https://huggingface.co/datasets/ai4bharat/IndicQA/blob/main/data/indicqa.mr.json",
    downloadUrl: "https://huggingface.co/datasets/ai4bharat/IndicQA/resolve/main/data/indicqa.mr.json",
    estimatedBytes: 2_200_000,
    language: "mr",
    description: "Human-annotated Marathi reading comprehension passages and question-answer pairs.",
    priority: "core",
  },
  {
    id: "hub-finance-alpaca",
    title: "Finance Alpaca (Personal Finance & Economics)",
    provider: "huggingface_datasets",
    domainLabel: "Finance, Economics & Risk Education",
    category: "educational",
    license: "MIT",
    attribution: "gbharti/finance-alpaca (MIT)",
    version: "main",
    format: "json",
    sourceUrl: "https://huggingface.co/datasets/gbharti/finance-alpaca",
    downloadUrl: "https://huggingface.co/datasets/gbharti/finance-alpaca/resolve/main/Cleaned_date.json",
    estimatedBytes: 42_900_000,
    language: "en",
    description: "Structured Q&A covering personal finance, investing basics, economics, banking, and accounting concepts.",
    priority: "core",
  },
  {
    id: "hub-rust-by-example",
    title: "Rust by Example (Official Book)",
    provider: "github_official_docs",
    domainLabel: "Programming & Software Engineering",
    category: "programming",
    license: "Apache-2.0",
    attribution: "rust-lang/rust-by-example (Apache-2.0)",
    version: "master",
    format: "zip",
    sourceUrl: "https://github.com/rust-lang/rust-by-example",
    downloadUrl: "https://codeload.github.com/rust-lang/rust-by-example/zip/refs/heads/master",
    estimatedBytes: 6_700_000,
    language: "en",
    description: "Official runnable Rust language textbook chapters covering ownership, borrowing, traits, concurrency, and unsafe rules.",
    priority: "core",
  },
  {
    id: "hub-public-apis",
    title: "Public APIs Structured Catalog",
    provider: "github_official_docs",
    domainLabel: "Cloud, Databases, APIs & DevOps",
    category: "web_docs",
    license: "MIT",
    attribution: "public-apis/public-apis (MIT)",
    version: "master",
    format: "zip",
    sourceUrl: "https://github.com/public-apis/public-apis",
    downloadUrl: "https://codeload.github.com/public-apis/public-apis/zip/refs/heads/master",
    estimatedBytes: 28_000_000,
    language: "en",
    description: "Structured directory of public REST APIs across finance, weather, science, transportation, health, and developer tools.",
    priority: "core",
  },
  {
    id: "hub-free-programming-books",
    title: "Free Programming Books Open Index",
    provider: "github_official_docs",
    domainLabel: "Study Methods, Books & CS Reference",
    category: "educational",
    license: "CC-BY-4.0",
    attribution: "EbookFoundation/free-programming-books (CC-BY-4.0)",
    version: "main",
    format: "zip",
    sourceUrl: "https://github.com/EbookFoundation/free-programming-books",
    downloadUrl: "https://codeload.github.com/EbookFoundation/free-programming-books/zip/refs/heads/main",
    estimatedBytes: 23_000_000,
    language: "multi",
    description: "Multilingual catalog of open educational textbooks across Python, JS, Linux, math, AI, databases, and security.",
    priority: "core",
  },
  {
    id: "hub-hf-course",
    title: "Hugging Face LLM & Transformers Course",
    provider: "github_official_docs",
    domainLabel: "AI, ML, Deep Learning, LLMs & RAG",
    category: "scientific_research",
    license: "Apache-2.0",
    attribution: "huggingface/course (Apache-2.0)",
    version: "main",
    format: "zip",
    sourceUrl: "https://github.com/huggingface/course",
    downloadUrl: "https://codeload.github.com/huggingface/course/zip/refs/heads/main",
    estimatedBytes: 53_000_000,
    language: "multi",
    description: "Official open course on Transformers, tokenizers, fine-tuning, datasets, audio/NLP pipelines, and evaluation.",
    priority: "expansion",
  },
  {
    id: "hub-react-docs",
    title: "React Official Documentation (react.dev)",
    provider: "github_official_docs",
    domainLabel: "React, Web Development & UI/UX",
    category: "web_docs",
    license: "CC-BY-4.0",
    attribution: "reactjs/react.dev (CC-BY-4.0)",
    version: "main",
    format: "zip",
    sourceUrl: "https://github.com/reactjs/react.dev",
    downloadUrl: "https://codeload.github.com/reactjs/react.dev/zip/refs/heads/main",
    estimatedBytes: 202_000_000,
    language: "en",
    description: "Official React guides, hooks API references, component architecture patterns, and performance best practices.",
    priority: "expansion",
  },
  {
    id: "hub-codefeedback-filtered",
    title: "CodeFeedback Filtered Instruction Corpus",
    provider: "huggingface_datasets",
    domainLabel: "Programming & Software Engineering",
    category: "programming",
    license: "Apache-2.0",
    attribution: "m-a-p/CodeFeedback-Filtered-Instruction (Apache-2.0)",
    version: "main",
    format: "jsonl",
    sourceUrl: "https://huggingface.co/datasets/m-a-p/CodeFeedback-Filtered-Instruction",
    downloadUrl: "https://huggingface.co/datasets/m-a-p/CodeFeedback-Filtered-Instruction/resolve/main/CodeFeedback-Filtered-Instruction.jsonl",
    estimatedBytes: 371_200_000,
    language: "en",
    description: "High-quality filtered instruction-to-code dataset spanning Python, C++, Java, JavaScript, TypeScript, SQL, and shell.",
    priority: "large",
  },
  {
    id: "hub-sujet-finance-177k",
    title: "Sujet Finance Instruct 177K",
    provider: "huggingface_datasets",
    domainLabel: "Finance, Economics, Banking & Trading Education",
    category: "educational",
    license: "Apache-2.0",
    attribution: "sujet-ai/Sujet-Finance-Instruct-177k (Apache-2.0)",
    version: "main",
    format: "csv",
    sourceUrl: "https://huggingface.co/datasets/sujet-ai/Sujet-Finance-Instruct-177k",
    downloadUrl: "https://huggingface.co/datasets/sujet-ai/Sujet-Finance-Instruct-177k/resolve/main/sujet-ai/Sujet-Finance-Instruct-177k.csv",
    estimatedBytes: 337_100_000,
    language: "en",
    description: "177,000 financial Q&A, analysis, classification, and educational prompts (educational reference only, not financial advice).",
    priority: "large",
  },
  {
    id: "hub-android-nowinandroid",
    title: "Android Now in Android Architecture Docs",
    provider: "github_official_docs",
    domainLabel: "Android, Kotlin & Mobile Systems",
    category: "programming",
    license: "Apache-2.0",
    attribution: "android/nowinandroid (Apache-2.0)",
    version: "main",
    format: "zip",
    sourceUrl: "https://github.com/android/nowinandroid",
    downloadUrl: "https://codeload.github.com/android/nowinandroid/zip/refs/heads/main",
    estimatedBytes: 143_000_000,
    language: "en",
    description: "Official Google Android sample architecture docs, Kotlin/Compose guides, testing, offline-first sync, and modularization.",
    priority: "expansion",
  },
  {
    id: "hub-typescript-docs",
    title: "TypeScript Official Website & Handbook",
    provider: "github_official_docs",
    domainLabel: "Programming & Software Engineering",
    category: "web_docs",
    license: "CC-BY-4.0",
    attribution: "microsoft/TypeScript-Website (CC-BY-4.0)",
    version: "v2",
    format: "zip",
    sourceUrl: "https://github.com/microsoft/TypeScript-Website",
    downloadUrl: "https://codeload.github.com/microsoft/TypeScript-Website/zip/refs/heads/v2",
    estimatedBytes: 266_000_000,
    language: "multi",
    description: "Official TypeScript Handbook, TSConfig reference, type system guides, generics, and release documentation.",
    priority: "expansion",
  },
  {
    id: "hub-kubernetes-docs",
    title: "Kubernetes Official Documentation",
    provider: "github_official_docs",
    domainLabel: "Cloud, Databases, APIs & DevOps",
    category: "web_docs",
    license: "CC-BY-4.0",
    attribution: "kubernetes/website (CC-BY-4.0)",
    version: "main",
    format: "zip",
    sourceUrl: "https://github.com/kubernetes/website",
    downloadUrl: "https://codeload.github.com/kubernetes/website/zip/refs/heads/main",
    estimatedBytes: 597_000_000,
    language: "multi",
    description: "Official Kubernetes concepts, container orchestration, networking, RBAC security, storage, and operations docs.",
    priority: "large",
  },
  {
    id: "hub-slimorca",
    title: "Open-Orca SlimOrca Reasoning Corpus",
    provider: "huggingface_datasets",
    domainLabel: "AI, ML, Deep Learning, LLMs & RAG",
    category: "scientific_research",
    license: "MIT",
    attribution: "Open-Orca/SlimOrca (MIT)",
    version: "main",
    format: "jsonl",
    sourceUrl: "https://huggingface.co/datasets/Open-Orca/SlimOrca",
    downloadUrl: "https://huggingface.co/datasets/Open-Orca/SlimOrca/resolve/main/oo-labeled_correct.gpt4.sharegpt.jsonl",
    estimatedBytes: 985_501_644,
    language: "en",
    description: "Large curated ShareGPT reasoning and instruction dataset covering logic, math, science, writing, and analysis.",
    priority: "large",
    wave: "expansion",
  },
  // Verified commercial-clean expansion wave (additional 1 GB+ real open knowledge)
  {
    id: "hub-docker-docs",
    title: "Docker Official Documentation",
    provider: "github_official_docs",
    domainLabel: "Cloud, Databases, APIs & DevOps",
    category: "web_docs",
    license: "Apache-2.0",
    attribution: "docker/docs (Apache-2.0)",
    version: "main",
    format: "zip",
    sourceUrl: "https://github.com/docker/docs",
    downloadUrl: "https://codeload.github.com/docker/docs/zip/refs/heads/main",
    estimatedBytes: 17_834_722,
    language: "en",
    description: "Official Docker Engine, Compose, BuildKit, networking, volumes, containers, and DevOps deployment documentation.",
    priority: "expansion",
    wave: "expansion",
  },
  {
    id: "hub-freecodecamp",
    title: "freeCodeCamp Open Curriculum",
    provider: "github_official_docs",
    domainLabel: "React, Web Development & UI/UX",
    category: "educational",
    license: "BSD-3-Clause",
    attribution: "freeCodeCamp/freeCodeCamp (BSD-3-Clause)",
    version: "main",
    format: "zip",
    sourceUrl: "https://github.com/freeCodeCamp/freeCodeCamp",
    downloadUrl: "https://codeload.github.com/freeCodeCamp/freeCodeCamp/zip/refs/heads/main",
    estimatedBytes: 45_143_184,
    language: "multi",
    description: "Open curriculum covering responsive web design, JS/TS, Python, relational databases, data science, security, and math.",
    priority: "expansion",
    wave: "expansion",
  },
  {
    id: "hub-golang-docs",
    title: "Go Official Documentation & Language Guide",
    provider: "github_official_docs",
    domainLabel: "Programming & Software Engineering",
    category: "programming",
    license: "BSD-3-Clause",
    attribution: "golang/go (BSD-3-Clause)",
    version: "master",
    format: "zip",
    sourceUrl: "https://github.com/golang/go",
    downloadUrl: "https://codeload.github.com/golang/go/zip/refs/heads/master",
    estimatedBytes: 45_910_489,
    language: "en",
    description: "Official Go language specification, Effective Go, concurrency patterns, memory model, and standard library docs.",
    priority: "expansion",
    wave: "expansion",
  },
  {
    id: "hub-nodejs-docs",
    title: "Node.js Official Website & Guides",
    provider: "github_official_docs",
    domainLabel: "Cloud, Databases, APIs & DevOps",
    category: "web_docs",
    license: "MIT",
    attribution: "nodejs/nodejs.org (MIT)",
    version: "main",
    format: "zip",
    sourceUrl: "https://github.com/nodejs/nodejs.org",
    downloadUrl: "https://codeload.github.com/nodejs/nodejs.org/zip/refs/heads/main",
    estimatedBytes: 13_753_524,
    language: "multi",
    description: "Official Node.js guides on the event loop, async patterns, streams, security, TypeScript support, and backend APIs.",
    priority: "expansion",
    wave: "expansion",
  },
  {
    id: "hub-svelte-docs",
    title: "Svelte Official Documentation & Tutorial",
    provider: "github_official_docs",
    domainLabel: "React, Web Development & UI/UX",
    category: "web_docs",
    license: "MIT",
    attribution: "sveltejs/svelte (MIT)",
    version: "main",
    format: "zip",
    sourceUrl: "https://github.com/sveltejs/svelte",
    downloadUrl: "https://codeload.github.com/sveltejs/svelte/zip/refs/heads/main",
    estimatedBytes: 7_499_924,
    language: "en",
    description: "Official Svelte reactivity, runes, components, compiler patterns, and interactive frontend web guides.",
    priority: "expansion",
    wave: "expansion",
  },
  {
    id: "hub-scikit-learn-docs",
    title: "scikit-learn Machine Learning Documentation",
    provider: "github_official_docs",
    domainLabel: "AI, ML, Deep Learning, LLMs & RAG",
    category: "scientific_research",
    license: "BSD-3-Clause",
    attribution: "scikit-learn/scikit-learn (BSD-3-Clause)",
    version: "main",
    format: "zip",
    sourceUrl: "https://github.com/scikit-learn/scikit-learn",
    downloadUrl: "https://codeload.github.com/scikit-learn/scikit-learn/zip/refs/heads/main",
    estimatedBytes: 8_811_020,
    language: "en",
    description: "Classical ML user guide: regression, classification, clustering, model selection, pipelines, and statistics.",
    priority: "expansion",
    wave: "expansion",
  },
  {
    id: "hub-astropy-docs",
    title: "Astropy Astronomy & Space Science Docs",
    provider: "github_official_docs",
    domainLabel: "Physics, Chemistry, Biology & Space Science",
    category: "scientific_research",
    license: "BSD-3-Clause",
    attribution: "astropy/astropy (BSD-3-Clause)",
    version: "main",
    format: "zip",
    sourceUrl: "https://github.com/astropy/astropy",
    downloadUrl: "https://codeload.github.com/astropy/astropy/zip/refs/heads/main",
    estimatedBytes: 8_136_523,
    language: "en",
    description: "Official astronomy and astrophysics guides: coordinates, cosmology, units, FITS data, time scales, and modeling.",
    priority: "expansion",
    wave: "expansion",
  },
  {
    id: "hub-helm-docs",
    title: "Helm Official Documentation (Kubernetes Packaging)",
    provider: "github_official_docs",
    domainLabel: "Cloud, Databases, APIs & DevOps",
    category: "web_docs",
    license: "MIT",
    attribution: "helm/helm-www (MIT)",
    version: "main",
    format: "zip",
    sourceUrl: "https://github.com/helm/helm-www",
    downloadUrl: "https://codeload.github.com/helm/helm-www/zip/refs/heads/main",
    estimatedBytes: 17_570_499,
    language: "multi",
    description: "Official Helm chart development, templating, releases, repositories, and Kubernetes deployment workflows.",
    priority: "expansion",
    wave: "expansion",
  },
  {
    id: "hub-prometheus-docs",
    title: "Prometheus Monitoring & SRE Documentation",
    provider: "github_official_docs",
    domainLabel: "Cloud, Databases, APIs & DevOps",
    category: "web_docs",
    license: "Apache-2.0",
    attribution: "prometheus/docs (Apache-2.0)",
    version: "main",
    format: "zip",
    sourceUrl: "https://github.com/prometheus/docs",
    downloadUrl: "https://codeload.github.com/prometheus/docs/zip/refs/heads/main",
    estimatedBytes: 22_598_042,
    language: "en",
    description: "Official Prometheus metrics, PromQL queries, alerting rules, exporters, and SRE monitoring documentation.",
    priority: "expansion",
    wave: "expansion",
  },
  {
    id: "hub-code-122k",
    title: "Code Instructions 122K (Alpaca Style)",
    provider: "huggingface_datasets",
    domainLabel: "Programming & Software Engineering",
    category: "programming",
    license: "Apache-2.0",
    attribution: "TokenBender/code_instructions_122k_alpaca_style (Apache-2.0)",
    version: "main",
    format: "json",
    sourceUrl: "https://huggingface.co/datasets/TokenBender/code_instructions_122k_alpaca_style",
    downloadUrl: "https://huggingface.co/datasets/TokenBender/code_instructions_122k_alpaca_style/resolve/main/code_instructions_120k.json",
    estimatedBytes: 169_449_882,
    language: "en",
    description: "122,000 programming instructions, inputs, and solutions across Python, Java, C++, JS, SQL, and Bash.",
    priority: "expansion",
    wave: "expansion",
  },
  {
    id: "hub-mathinstruct",
    title: "TIGER-Lab MathInstruct Corpus",
    provider: "huggingface_datasets",
    domainLabel: "Mathematics, Statistics & Reasoning",
    category: "reasoning_math",
    license: "MIT",
    attribution: "TIGER-Lab/MathInstruct (MIT)",
    version: "main",
    format: "json",
    sourceUrl: "https://huggingface.co/datasets/TIGER-Lab/MathInstruct",
    downloadUrl: "https://huggingface.co/datasets/TIGER-Lab/MathInstruct/resolve/main/MathInstruct.json",
    estimatedBytes: 212_441_497,
    language: "en",
    description: "Curated math problem-solving instructions with chain-of-thought and program-of-thought worked solutions.",
    priority: "expansion",
    wave: "expansion",
  },
  {
    id: "hub-metamathqa",
    title: "MetaMathQA 395K Worked Math Problems",
    provider: "huggingface_datasets",
    domainLabel: "Mathematics, Statistics & Reasoning",
    category: "reasoning_math",
    license: "MIT",
    attribution: "meta-math/MetaMathQA (MIT)",
    version: "main",
    format: "json",
    sourceUrl: "https://huggingface.co/datasets/meta-math/MetaMathQA",
    downloadUrl: "https://huggingface.co/datasets/meta-math/MetaMathQA/resolve/main/MetaMathQA-395K.json",
    estimatedBytes: 395_627_724,
    language: "en",
    description: "395,000 mathematics word problems and algebraic reasoning questions with step-by-step verified solutions.",
    priority: "large",
    wave: "expansion",
  },
  {
    id: "hub-glaive-agents",
    title: "Glaive Function Calling v2 (AI Agents)",
    provider: "huggingface_datasets",
    domainLabel: "AI, ML, Deep Learning, LLMs & RAG",
    category: "scientific_research",
    license: "Apache-2.0",
    attribution: "glaiveai/glaive-function-calling-v2 (Apache-2.0)",
    version: "main",
    format: "json",
    sourceUrl: "https://huggingface.co/datasets/glaiveai/glaive-function-calling-v2",
    downloadUrl: "https://huggingface.co/datasets/glaiveai/glaive-function-calling-v2/resolve/main/glaive-function-calling-v2.json",
    estimatedBytes: 271_161_753,
    language: "en",
    description: "Multi-turn AI agent tool-use, JSON function schemas, and structured API calling examples.",
    priority: "large",
    wave: "expansion",
  },
  {
    id: "hub-finance-500k",
    title: "Finance Instruct 500K",
    provider: "huggingface_datasets",
    domainLabel: "Finance, Economics & Risk Education",
    category: "educational",
    license: "Apache-2.0",
    attribution: "Josephgflowers/Finance-Instruct-500k (Apache-2.0)",
    version: "main",
    format: "json",
    sourceUrl: "https://huggingface.co/datasets/Josephgflowers/Finance-Instruct-500k",
    downloadUrl: "https://huggingface.co/datasets/Josephgflowers/Finance-Instruct-500k/resolve/main/train.json",
    estimatedBytes: 580_072_243,
    language: "en",
    description: "Large finance, accounting, economics, banking, and risk-management educational Q&A corpus (not financial advice).",
    priority: "large",
    wave: "expansion",
  },
];

// Rejected/skipped upstream sources recorded transparently for license honesty
export const SKIPPED_LICENSE_SOURCES: Array<{
  title: string;
  sourceUrl: string;
  detectedLicense: string;
  reason: string;
}> = [
  {
    title: "OWASP CheatSheetSeries",
    sourceUrl: "https://github.com/OWASP/CheatSheetSeries",
    detectedLicense: "CC-BY-SA-4.0",
    reason: "Blocked by commercial-clean policy (ShareAlike copyleft obligations).",
  },
  {
    title: "Wikimedia Wikipedia Dump",
    sourceUrl: "https://huggingface.co/datasets/wikimedia/wikipedia",
    detectedLicense: "CC-BY-SA-3.0 / GFDL",
    reason: "Blocked by commercial-clean policy (ShareAlike copyleft obligations).",
  },
  {
    title: "AllenAI SciQ",
    sourceUrl: "https://huggingface.co/datasets/allenai/sciq",
    detectedLicense: "CC-BY-NC-3.0",
    reason: "Blocked by commercial-clean policy (Non-Commercial restriction).",
  },
  {
    title: "AllenAI AI2 ARC / SQuAD / Databricks Dolly-15k",
    sourceUrl: "https://huggingface.co/datasets/allenai/ai2_arc",
    detectedLicense: "CC-BY-SA-4.0 / CC-BY-SA-3.0",
    reason: "Blocked by commercial-clean policy (ShareAlike).",
  },
  {
    title: "HuggingFaceFW/fineweb-edu & smollm-corpus",
    sourceUrl: "https://huggingface.co/datasets/HuggingFaceFW/fineweb-edu",
    detectedLicense: "ODC-BY",
    reason: "Blocked by commercial-clean policy (Open Data Commons obligation).",
  },
  {
    title: "AI4Bharat IN22-Gen",
    sourceUrl: "https://huggingface.co/datasets/ai4bharat/IN22-Gen",
    detectedLicense: "CC-BY-4.0 (Gated)",
    reason: "Skipped: gated upstream dataset requiring manual login/approval.",
  },
  {
    title: "CPython / MDN / Linux docs repos",
    sourceUrl: "https://github.com/mdn/content",
    detectedLicense: "NOASSERTION / Mixed",
    reason: "Skipped: GitHub API returned NOASSERTION (mixed or unverified repo-level license).",
  },
  {
    title: "Hugging Face Transformers full repo ZIP",
    sourceUrl: "https://github.com/huggingface/transformers",
    detectedLicense: "Apache-2.0 (Oversized ZIP)",
    reason: "Skipped in sandbox auto-run: massive multi-hundred-MB full code archive stalls JSZip extraction. Recommended via AETHER_DATA_DIR external import.",
  },
];

export async function startApprovedResourceDownload(
  resourceId: string,
  options?: { waitForCompletion?: boolean; raiseQuotaIfNeeded?: boolean }
) {
  const spec = APPROVED_REAL_KNOWLEDGE_CATALOG.find((r) => r.id === resourceId);
  if (!spec) {
    throw new Error(`Approved resource '${resourceId}' not found.`);
  }
  const lic = evaluateLicensePolicy(spec.license);
  if (!lic.allowed || !lic.commercialAllowed) {
    throw new Error(lic.blockReason || `License '${spec.license}' rejected.`);
  }
  if (options?.raiseQuotaIfNeeded && getStorageQuotaMb() < 8192) {
    setStorageQuotaMb(8192);
  }
  return queueAndDownloadDataset({
    title: spec.title,
    sourceUrl: spec.sourceUrl,
    downloadUrl: spec.downloadUrl,
    format: spec.format,
    category: spec.category,
    license: spec.license,
    estimatedBytes: spec.estimatedBytes,
    version: spec.version,
    waitForCompletion: options?.waitForCompletion ?? false,
  });
}

export function getKnowledgeHubOverview() {
  const storage = getManagedStorageBreakdown();
  const activeDownloads = getActiveDatasetDownloadProgress();
  const datasets = listOpenDatasets({ includeDeleted: false, limit: 200 });
  const jobs = listAcquisitionJobs(100);
  const libraryStats = getKnowledgeLibraryStats();

  // Compute FTS5 row count safely
  let datasetRecordsTotal = 0;
  let ftsIndexedTotal = 0;
  try {
    const db = getAetherDatabase();
    const r1 = db.prepare("SELECT COUNT(*) AS cnt FROM dataset_records").get() as { cnt?: number };
    const r2 = db.prepare("SELECT COUNT(*) AS cnt FROM dataset_records_fts").get() as { cnt?: number };
    datasetRecordsTotal = Number(r1?.cnt ?? 0);
    ftsIndexedTotal = Number(r2?.cnt ?? 0);
  } catch {
    datasetRecordsTotal = 0;
    ftsIndexedTotal = 0;
  }

  // Separate real knowledge storage categories cleanly (never counting unrelated media assets!)
  const dirs = getAcquisitionDirs();
  let extractedFilesBytes = 0;
  let backupsBytes = 0;
  const dirBytes = (d: string) => {
    if (!fs.existsSync(d)) return 0;
    let total = 0;
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, ent.name);
      if (ent.isFile()) {
        try {
          total += fs.statSync(full).size;
        } catch {
          // skip
        }
      }
    }
    return total;
  };
  extractedFilesBytes = dirBytes(dirs.extracted);
  backupsBytes = dirBytes(dirs.backups);

  const rawDownloadedFilesBytes = storage.categories.datasetsRawBytes;
  const processedFinetuneBytes = storage.categories.datasetsFinetuneBytes;
  const knowledgeTextBytes = libraryStats.storage.knowledgeRawTextBytes;
  const sqliteDbAndIndexBytes = libraryStats.storage.sqliteDbBytes;
  const totalRealKnowledgeBytes =
    rawDownloadedFilesBytes +
    processedFinetuneBytes +
    extractedFilesBytes +
    sqliteDbAndIndexBytes;
  const targetOneGb = 1024 * 1024 * 1024;

  // Map catalog items to current persisted DB status
  const byUrl = new Map<string, DbOpenDatasetRow>();
  for (const ds of datasets) {
    byUrl.set(ds.downloadUrl, ds);
    byUrl.set(ds.sourceUrl, ds);
  }

  const catalog = APPROVED_REAL_KNOWLEDGE_CATALOG.map((spec) => {
    const matched = byUrl.get(spec.downloadUrl) || byUrl.get(spec.sourceUrl) || null;
    const active = matched ? activeDownloads.find((a) => a.datasetId === matched.id) || null : null;
    return {
      ...spec,
      datasetId: matched?.id ?? null,
      status: active?.stage || matched?.status || "available",
      downloadedBytes: active?.downloadedBytes ?? matched?.downloadedBytes ?? 0,
      totalBytes: active?.totalBytes ?? matched?.totalBytes ?? spec.estimatedBytes,
      percent:
        active?.percent ??
        (matched?.status === "ready"
          ? 100
          : matched && matched.totalBytes > 0
            ? Math.round((matched.downloadedBytes / matched.totalBytes) * 100)
            : 0),
      speedMbps: active?.speedMbps ?? 0,
      extractedRecords: matched?.extractedRecords ?? 0,
      duplicatesSkipped: matched?.duplicatesSkipped ?? 0,
      rejectedRecords: matched?.rejectedRecords ?? 0,
      checksumSha256: matched?.checksumSha256 ?? "",
      errorMessage: matched?.errorMessage ?? null,
      updatedAt: matched?.updatedAt ?? null,
    };
  });

  // Domain-wise storage aggregation across imported datasets
  const domainStorageMap = new Map<
    string,
    { domain: string; datasets: number; rawBytes: number; records: number; licenses: Set<string> }
  >();
  for (const ds of datasets) {
    const matchedCatalog = APPROVED_REAL_KNOWLEDGE_CATALOG.find(
      (c) => c.downloadUrl === ds.downloadUrl || c.sourceUrl === ds.sourceUrl
    );
    const domKey = matchedCatalog?.domainLabel || ds.category || "Imported Datasets";
    let bucket = domainStorageMap.get(domKey);
    if (!bucket) {
      bucket = { domain: domKey, datasets: 0, rawBytes: 0, records: 0, licenses: new Set() };
      domainStorageMap.set(domKey, bucket);
    }
    bucket.datasets++;
    bucket.rawBytes += ds.rawBytes || ds.downloadedBytes || 0;
    bucket.records += ds.extractedRecords || 0;
    bucket.licenses.add(ds.license);
  }

  const failedResources = datasets
    .filter((d) => d.status === "failed")
    .map((d) => ({ id: d.id, title: d.title, error: d.errorMessage || "Failed", updatedAt: d.updatedAt }));

  const readyCount = datasets.filter((d) => d.status === "ready").length;

  let baselineRawBytes = 0;
  let baselineRecordsCount = 0;
  let baselineDatasetsCount = 0;
  let expansionRawBytes = 0;
  let expansionRecordsCount = 0;
  let expansionDatasetsCount = 0;
  for (const ds of datasets) {
    const matchedCatalog = APPROVED_REAL_KNOWLEDGE_CATALOG.find(
      (c) => c.downloadUrl === ds.downloadUrl || c.sourceUrl === ds.sourceUrl
    );
    const isBaseline = matchedCatalog ? BASELINE_RESOURCE_IDS.has(matchedCatalog.id) : false;
    const raw = ds.rawBytes || ds.downloadedBytes || 0;
    const recs = ds.extractedRecords || 0;
    if (isBaseline) {
      baselineDatasetsCount++;
      baselineRawBytes += raw;
      baselineRecordsCount += recs;
    } else {
      expansionDatasetsCount++;
      expansionRawBytes += raw;
      expansionRecordsCount += recs;
    }
  }

  const backupsList = fs.existsSync(dirs.backups)
    ? fs
        .readdirSync(dirs.backups, { withFileTypes: true })
        .filter((e) => e.isFile() && e.name.endsWith(".json.gz"))
        .map((e) => {
          const st = fs.statSync(path.join(dirs.backups, e.name));
          return { fileName: e.name, sizeBytes: st.size, createdAt: st.mtimeMs };
        })
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 10)
    : [];

  const isCustomPersistentDir = Boolean(process.env.AETHER_DATA_DIR && process.env.AETHER_DATA_DIR.trim());

  return {
    storage: {
      rawDownloadedFilesBytes,
      extractedMetadataBytes: extractedFilesBytes,
      processedKnowledgeTextBytes: knowledgeTextBytes,
      processedDatasetJsonlBytes: processedFinetuneBytes,
      sqliteDbAndIndexBytes,
      compressedBackupsBytes: backupsBytes,
      totalRealKnowledgeBytes,
      totalManagedBytes: storage.totalManagedBytes,
      configuredQuotaMb: storage.configuredQuotaMb,
      diskFreeMb: storage.diskFreeMb,
      diskTotalMb: storage.diskTotalMb,
      targetOneGbBytes: targetOneGb,
      targetOneGbProgressPercent: Number(
        ((totalRealKnowledgeBytes / targetOneGb) * 100).toFixed(2)
      ),
      rawOnlyProgressPercent: Number(
        ((rawDownloadedFilesBytes / targetOneGb) * 100).toFixed(2)
      ),
      baselineRawBytes,
      expansionRawBytes,
      additionalTargetOneGbBytes: targetOneGb,
      additionalRawProgressPercent: Number(
        ((expansionRawBytes / targetOneGb) * 100).toFixed(2)
      ),
    },
    storageLocation: {
      rawDir: dirs.raw,
      databasePath: path.resolve(dirs.root, "..", "aether.db"),
      backupsDir: dirs.backups,
      isCustomPersistentDir,
      persistenceMode: isCustomPersistentDir ? "custom_persistent_dir" : "container_local_disk",
      note: isCustomPersistentDir
        ? "Using custom AETHER_DATA_DIR persistent storage."
        : "Using local .aether-data/ inside the container. Set AETHER_DATA_DIR to a mounted persistent volume for multi-GB expansion across container resets.",
    },
    counts: {
      approvedCatalogCount: APPROVED_REAL_KNOWLEDGE_CATALOG.length,
      importedDatasetsCount: datasets.length,
      readyDatasetsCount: readyCount,
      failedDatasetsCount: failedResources.length,
      skippedLicenseCount: SKIPPED_LICENSE_SOURCES.length,
      datasetRecordsTotal,
      ftsIndexedTotal,
      curatedKnowledgeEntries: libraryStats.totalEntries,
      curatedKnowledgeChunks: libraryStats.totalChunks,
      baselineDatasetsCount,
      baselineRecordsCount,
      expansionDatasetsCount,
      expansionRecordsCount,
    },
    domains: [...domainStorageMap.values()]
      .map((d) => ({
        domain: d.domain,
        datasets: d.datasets,
        rawBytes: d.rawBytes,
        records: d.records,
        licenses: [...d.licenses],
      }))
      .sort((a, b) => b.rawBytes - a.rawBytes),
    catalog,
    importedDatasets: datasets.map((d) => ({
      id: d.id,
      title: d.title,
      category: d.category,
      license: d.license,
      sourceUrl: d.sourceUrl,
      format: d.format,
      status: d.status,
      rawBytes: d.rawBytes,
      downloadedBytes: d.downloadedBytes,
      totalBytes: d.totalBytes,
      extractedRecords: d.extractedRecords,
      duplicatesSkipped: d.duplicatesSkipped,
      rejectedRecords: d.rejectedRecords,
      checksumSha256: d.checksumSha256,
      checksumVerified: d.checksumVerified,
      errorMessage: d.errorMessage,
      updatedAt: d.updatedAt,
    })),
    activeDownloads,
    recentJobs: jobs.slice(0, 20),
    failedResources,
    skippedLicenseSources: SKIPPED_LICENSE_SOURCES,
    backupsList,
  };
}

export function createKnowledgeHubBackupSnapshot(): {
  fileName: string;
  sizeBytes: number;
  entriesCount: number;
  datasetsCount: number;
  createdAt: number;
} {
  const dirs = getAcquisitionDirs();
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const fileName = `aether-knowledge-backup-${stamp}.json.gz`;
  const targetPath = path.resolve(dirs.backups, fileName);
  if (!targetPath.startsWith(dirs.backups + path.sep)) {
    throw new Error("Invalid backup path.");
  }
  const datasets = listOpenDatasets({ includeDeleted: false, limit: 500 });
  const curatedJsonl = exportKnowledgeLibraryJsonl();
  const payload = JSON.stringify({
    version: "aether-hub-backup-v1",
    createdAt: Date.now(),
    curatedEntryCount: curatedJsonl.split("\n").filter(Boolean).length,
    datasetsCatalog: datasets,
    curatedKnowledgeJsonl: curatedJsonl,
  });
  const gz = zlib.gzipSync(Buffer.from(payload, "utf8"));
  fs.writeFileSync(targetPath, gz, { mode: 0o600 });
  return {
    fileName,
    sizeBytes: gz.length,
    entriesCount: curatedJsonl.split("\n").filter(Boolean).length,
    datasetsCount: datasets.length,
    createdAt: Date.now(),
  };
}

export function resolveBackupFilePath(fileName: string): string | null {
  const clean = path.basename(fileName);
  if (!clean.endsWith(".json.gz") || clean.includes("..")) return null;
  const dirs = getAcquisitionDirs();
  const full = path.resolve(dirs.backups, clean);
  if (!full.startsWith(dirs.backups + path.sep) || !fs.existsSync(full)) return null;
  return full;
}

export function restoreKnowledgeHubBackupSnapshot(fileName: string): {
  fileName: string;
  version: string;
  datasetsInSnapshot: number;
  curatedEntriesInSnapshot: number;
  verifiedAt: number;
} {
  const fullPath = resolveBackupFilePath(fileName);
  if (!fullPath) {
    throw new Error("Backup snapshot file not found or invalid.");
  }
  const gz = fs.readFileSync(fullPath);
  const raw = zlib.gunzipSync(gz).toString("utf8");
  const parsed = JSON.parse(raw) as {
    version?: string;
    datasetsCatalog?: unknown[];
    curatedEntryCount?: number;
  };
  if (parsed.version !== "aether-hub-backup-v1" || !Array.isArray(parsed.datasetsCatalog)) {
    throw new Error("Unsupported or corrupted backup snapshot format.");
  }
  return {
    fileName: path.basename(fullPath),
    version: parsed.version,
    datasetsInSnapshot: parsed.datasetsCatalog.length,
    curatedEntriesInSnapshot: Number(parsed.curatedEntryCount ?? 0),
    verifiedAt: Date.now(),
  };
}

export {
  pauseDatasetDownload,
  resumeOrRetryDataset,
  cancelDatasetDownload,
  reindexDatasetById,
  purgeDatasetPermanently,
  verifyDatasetIntegrity,
  getOpenDatasetById,
};
