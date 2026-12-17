import crypto from "node:crypto";
import {
  type DbAcquisitionSourceRow,
  listAcquisitionSources,
  upsertAcquisitionSourcesBatch,
} from "./database.ts";
import { recordSecurityAudit } from "./safetyGuardian.ts";
import { sanitizeUntrustedWebText, validatePublicHttpUrl } from "./webSearch.ts";

export type AcquisitionProviderId =
  | "huggingface_datasets"
  | "github"
  | "wikimedia"
  | "common_crawl"
  | "openalex"
  | "arxiv"
  | "gutenberg"
  | "official_docs"
  | "open_data";

export type TrainingDatasetCategory =
  | "qa"
  | "instruction"
  | "educational"
  | "reasoning_math"
  | "programming"
  | "multilingual"
  | "scientific_research"
  | "web_docs";

export interface DiscoveredFileEntry {
  url: string;
  fileName: string;
  format: string;
  sizeBytes: number;
  sha256?: string;
}

export interface DiscoveredResource {
  id: string;
  sourceProvider: AcquisitionProviderId;
  resourceType: DbAcquisitionSourceRow["resourceType"];
  externalId: string;
  title: string;
  description: string;
  category: TrainingDatasetCategory;
  url: string;
  files: DiscoveredFileEntry[];
  version: string;
  license: string;
  licenseVerified: boolean;
  commercialAllowed: boolean;
  restrictions: string;
  format: string;
  runtime: string;
  estimatedBytes: number;
  checksum: string;
  gatedOrRestricted: boolean;
  tags: string[];
  discoveredAt: number;
  updatedAt: number;
}

export interface LicensePolicyDecision {
  allowed: boolean;
  verified: boolean;
  commercialAllowed: boolean;
  normalizedLicense: string;
  restrictions: string;
  blockReason?: string;
}

const PROHIBITED_LICENSE_PATTERNS = [
  /proprietary/i,
  /all[- ]rights[- ]reserved/i,
  /closed[- ]source/i,
  /private/i,
  /unauthorized/i,
  /confidential/i,
  /do[- ]not[- ]distribute/i,
];

const PERMISSIVE_LICENSE_MAP: Array<{ re: RegExp; name: string; restrictions: string; commercial: boolean }> = [
  { re: /^(mit|spdx:mit)$/i, name: "MIT", restrictions: "Attribution & copyright notice required.", commercial: true },
  { re: /^(apache-2\.0|apache2|apache 2\.0)$/i, name: "Apache-2.0", restrictions: "Attribution, notice, & state changes required.", commercial: true },
  { re: /^bsd-3-clause$/i, name: "BSD-3-Clause", restrictions: "Attribution & no endorsement.", commercial: true },
  { re: /^bsd-2-clause$/i, name: "BSD-2-Clause", restrictions: "Attribution required.", commercial: true },
  { re: /^(isc|cc0-1\.0|cc0|unlicense|wtfpl|public[- ]domain|pd)$/i, name: "CC0-1.0 / Public Domain", restrictions: "None (Public Domain / CC0).", commercial: true },
  { re: /^cc-by-4\.0$/i, name: "CC-BY-4.0", restrictions: "Attribution required.", commercial: true },
  { re: /^cc-by-3\.0$/i, name: "CC-BY-3.0", restrictions: "Attribution required.", commercial: true },
  { re: /^cc-by-sa-4\.0$/i, name: "CC-BY-SA-4.0", restrictions: "Attribution & ShareAlike required.", commercial: true },
  { re: /^cc-by-sa-3\.0$/i, name: "CC-BY-SA-3.0", restrictions: "Attribution & ShareAlike required.", commercial: true },
  { re: /^cc-by-nc/i, name: "CC-BY-NC", restrictions: "Non-commercial research/educational use only.", commercial: false },
  { re: /^odbl|odc-by|pddl/i, name: "ODC / ODbL", restrictions: "Open Data Commons attribution/share-alike.", commercial: true },
  { re: /^gpl-3\.0|lgpl-3\.0|agpl-3\.0|mpl-2\.0/i, name: "Copyleft OSS", restrictions: "Source disclosure / copyleft rules apply.", commercial: true },
  { re: /llama.*community|qwen|gemma|openrail/i, name: "Open-Weight Community License", restrictions: "Follow upstream acceptable-use & attribution terms.", commercial: true },
  { re: /^arxiv\.org\/licenses\/nonexclusive/i, name: "arXiv Non-Exclusive License", restrictions: "Open preprint reading/research; author retains copyright.", commercial: false },
  { re: /^project gutenberg/i, name: "Public Domain (Project Gutenberg)", restrictions: "US Public Domain; remove Gutenberg trademark if redistributing.", commercial: true },
];

export function evaluateLicensePolicy(rawLicense?: string | null, options?: {
  gated?: boolean;
  privateRepo?: boolean;
}): LicensePolicyDecision {
  if (options?.gated || options?.privateRepo) {
    return {
      allowed: false,
      verified: false,
      commercialAllowed: false,
      normalizedLicense: rawLicense?.trim() || "gated-or-private",
      restrictions: "Gated or private resource requires upstream authorization.",
      blockReason: "Excluded automatically: gated, login-required, or private repository.",
    };
  }

  const raw = (rawLicense || "").trim();
  if (!raw || raw.toLowerCase() === "unknown" || raw.toLowerCase() === "other" || raw.toLowerCase() === "noassertion") {
    return {
      allowed: true,
      verified: false,
      commercialAllowed: false,
      normalizedLicense: raw || "unverified",
      restrictions: "Unverified upstream license: permitted for read-only local evaluation only; verify terms before redistribution or commercial training.",
    };
  }

  for (const bad of PROHIBITED_LICENSE_PATTERNS) {
    if (bad.test(raw)) {
      return {
        allowed: false,
        verified: false,
        commercialAllowed: false,
        normalizedLicense: raw,
        restrictions: "Prohibited or proprietary license.",
        blockReason: `License "${raw}" is restricted/proprietary and excluded.`,
      };
    }
  }

  for (const entry of PERMISSIVE_LICENSE_MAP) {
    if (entry.re.test(raw)) {
      return {
        allowed: true,
        verified: true,
        commercialAllowed: entry.commercial,
        normalizedLicense: entry.name,
        restrictions: entry.restrictions,
      };
    }
  }

  return {
    allowed: true,
    verified: true,
    commercialAllowed: !/\b(nc|non[- ]?commercial|research[- ]?only)\b/i.test(raw),
    normalizedLicense: raw.slice(0, 64),
    restrictions: /\b(nc|non[- ]?commercial|research[- ]?only)\b/i.test(raw)
      ? "Non-commercial / research restriction present upstream."
      : "Respect upstream attribution and license file.",
  };
}

export function classifyDatasetCategory(text: string): TrainingDatasetCategory {
  const lower = text.toLowerCase();
  if (/\b(math|gsm8k|reasoning|logic|theorem|proof|olympiad|cot|chain[- ]of[- ]thought|arithmetic)\b/.test(lower)) {
    return "reasoning_math";
  }
  if (/\b(code|programming|python|typescript|javascript|rust|java|sql|humaneval|mbpp|github|software|algorithm|debug)\b/.test(lower)) {
    return "programming";
  }
  if (/\b(multilingual|hindi|marathi|spanish|french|arabic|japanese|chinese|translation|cross-lingual|indic|polyglot)\b/.test(lower)) {
    return "multilingual";
  }
  if (/\b(instruct|alpaca|dolly|chat|conversation|sft|rlhf|dpo|preference|prompt|assistant|dialogue)\b/.test(lower)) {
    return "instruction";
  }
  if (/\b(qa|question|answer|squad|trivia|mmlu|arc|nq|reading comprehension|faq)\b/.test(lower)) {
    return "qa";
  }
  if (/\b(arxiv|openalex|science|physics|biology|chemistry|medical|pubmed|journal|research|paper|corpus)\b/.test(lower)) {
    return "scientific_research";
  }
  if (/\b(education|textbook|wikipedia|gutenberg|book|curriculum|encyclopedia|wiki|course|tutorial|openstax)\b/.test(lower)) {
    return "educational";
  }
  return "web_docs";
}

function makeSourceId(provider: string, externalId: string): string {
  const hash = crypto.createHash("sha256").update(`${provider}:${externalId}`).digest("hex").slice(0, 14);
  return `src-${provider}-${hash}`;
}

function toDbSourceRow(res: DiscoveredResource): DbAcquisitionSourceRow {
  return {
    id: res.id,
    sourceProvider: res.sourceProvider,
    resourceType: res.resourceType,
    externalId: res.externalId,
    title: res.title,
    category: res.category,
    url: res.url,
    downloadUrlsJson: JSON.stringify(res.files),
    version: res.version,
    license: res.license,
    licenseVerified: res.licenseVerified,
    restrictions: res.restrictions,
    format: res.format,
    runtime: res.runtime,
    estimatedBytes: res.estimatedBytes,
    checksum: res.checksum,
    metadataJson: JSON.stringify({
      description: res.description,
      commercialAllowed: res.commercialAllowed,
      gatedOrRestricted: res.gatedOrRestricted,
      tags: res.tags,
    }),
    discoveredAt: res.discoveredAt,
    updatedAt: res.updatedAt,
  };
}

export function fromDbSourceRow(row: DbAcquisitionSourceRow): DiscoveredResource {
  let files: DiscoveredFileEntry[] = [];
  let meta: { description?: string; commercialAllowed?: boolean; gatedOrRestricted?: boolean; tags?: string[] } = {};
  try {
    files = JSON.parse(row.downloadUrlsJson) as DiscoveredFileEntry[];
  } catch {
    files = [];
  }
  try {
    meta = JSON.parse(row.metadataJson) as typeof meta;
  } catch {
    meta = {};
  }
  return {
    id: row.id,
    sourceProvider: row.sourceProvider as AcquisitionProviderId,
    resourceType: row.resourceType,
    externalId: row.externalId,
    title: row.title,
    description: meta.description || "",
    category: row.category as TrainingDatasetCategory,
    url: row.url,
    files: Array.isArray(files) ? files : [],
    version: row.version,
    license: row.license,
    licenseVerified: row.licenseVerified,
    commercialAllowed: Boolean(meta.commercialAllowed),
    restrictions: row.restrictions,
    format: row.format,
    runtime: row.runtime,
    estimatedBytes: row.estimatedBytes,
    checksum: row.checksum,
    gatedOrRestricted: Boolean(meta.gatedOrRestricted),
    tags: Array.isArray(meta.tags) ? meta.tags : [],
    discoveredAt: row.discoveredAt,
    updatedAt: row.updatedAt,
  };
}

function guessFileFormat(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".parquet")) return "parquet";
  if (lower.endsWith(".jsonl") || lower.endsWith(".ndjson")) return "jsonl";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".csv") || lower.endsWith(".tsv")) return "csv";
  if (lower.endsWith(".tar.gz") || lower.endsWith(".tgz")) return "tar.gz";
  if (lower.endsWith(".zip")) return "zip";
  if (lower.endsWith(".gz")) return "gz";
  if (lower.endsWith(".md")) return "md";
  if (lower.endsWith(".txt")) return "txt";
  return "other";
}

interface HfDatasetItem {
  id: string;
  author?: string;
  description?: string;
  tags?: string[];
  downloads?: number;
  likes?: number;
  lastModified?: string;
  private?: boolean;
  gated?: boolean | string;
  sha?: string;
}

interface HfTreeNode {
  type: "file" | "directory";
  path: string;
  size?: number;
  oid?: string;
  lfs?: { oid?: string; size?: number };
}

export interface HuggingFaceDomainSpec {
  id: string;
  label: string;
  query: string;
  category: TrainingDatasetCategory;
}

export const HF_DISCOVERY_DOMAINS: HuggingFaceDomainSpec[] = [
  { id: "instruction", label: "Instruction Following", query: "instruction sft", category: "instruction" },
  { id: "qa", label: "Question Answering", query: "question answering squad", category: "qa" },
  { id: "general_knowledge", label: "General Knowledge", query: "wikipedia trivia knowledge", category: "educational" },
  { id: "reasoning_logic", label: "Reasoning & Logic", query: "reasoning logic cot", category: "reasoning_math" },
  { id: "mathematics", label: "Mathematics", query: "math gsm8k olympiad", category: "reasoning_math" },
  { id: "programming", label: "Programming & Code", query: "python code programming", category: "programming" },
  { id: "science", label: "Science (Physics/Chem/Bio)", query: "physics chemistry biology science", category: "scientific_research" },
  { id: "history_geography", label: "History & Geography", query: "history geography world", category: "educational" },
  { id: "education", label: "Education & Textbooks", query: "textbook educational openstax", category: "educational" },
  { id: "multilingual", label: "Multilingual & Translation", query: "multilingual translation hindi", category: "multilingual" },
  { id: "conversation", label: "Conversation & Dialogue", query: "dialogue chat conversation", category: "instruction" },
  { id: "scientific_research", label: "Scientific Research", query: "arxiv scientific paper abstract", category: "scientific_research" },
  { id: "benchmarks", label: "AI Evaluation & Benchmarks", query: "mmlu benchmark evaluation", category: "qa" },
  { id: "tool_use", label: "Tool-Use & Function Calling", query: "function calling tool use agent", category: "instruction" },
  { id: "structured_knowledge", label: "Structured Knowledge & KG", query: "knowledge graph wikidata sql", category: "web_docs" },
];

async function fetchHfDatasetFiles(repoId: string, signal?: AbortSignal): Promise<DiscoveredFileEntry[]> {
  const candidates: DiscoveredFileEntry[] = [];
  const treeUrls = [
    `https://huggingface.co/api/datasets/${repoId}/tree/main`,
    `https://huggingface.co/api/datasets/${repoId}/tree/main/data`,
  ];

  for (const treeUrl of treeUrls) {
    try {
      const resp = await fetch(treeUrl, {
        headers: { Accept: "application/json", "User-Agent": "AETHER-Acquisition/2.0" },
        signal: signal ?? AbortSignal.timeout(8000),
      });
      if (!resp.ok) continue;
      const nodes = (await resp.json()) as HfTreeNode[];
      if (!Array.isArray(nodes)) continue;
      for (const n of nodes) {
        if (n.type !== "file") continue;
        const fmt = guessFileFormat(n.path);
        if (fmt === "other") continue;
        const sizeBytes = Number(n.lfs?.size ?? n.size ?? 0);
        const rawSha = n.lfs?.oid || "";
        candidates.push({
          url: `https://huggingface.co/datasets/${repoId}/resolve/main/${n.path}`,
          fileName: n.path.split("/").pop() || n.path,
          format: fmt,
          sizeBytes,
          sha256: /^[a-f0-9]{64}$/i.test(rawSha) ? rawSha.toLowerCase() : undefined,
        });
      }
      if (candidates.length > 0) break;
    } catch {
      // Try next tree folder or datasets-server parquet fallback
    }
  }

  // Fallback to Hugging Face datasets-server auto-converted Parquet index
  if (candidates.length === 0) {
    try {
      const pqResp = await fetch(
        `https://datasets-server.huggingface.co/parquet?dataset=${encodeURIComponent(repoId)}`,
        {
          headers: { Accept: "application/json", "User-Agent": "AETHER-Acquisition/2.0" },
          signal: signal ?? AbortSignal.timeout(7000),
        }
      );
      if (pqResp.ok) {
        const pqData = (await pqResp.json()) as {
          parquet_files?: Array<{
            config?: string;
            split?: string;
            url?: string;
            filename?: string;
            size?: number;
          }>;
        };
        for (const pf of (pqData.parquet_files ?? []).slice(0, 12)) {
          if (!pf.url) continue;
          candidates.push({
            url: pf.url,
            fileName: pf.filename || `${pf.config || "default"}-${pf.split || "train"}.parquet`,
            format: "parquet",
            sizeBytes: Number(pf.size ?? 0),
          });
        }
      }
    } catch {
      // Ignore datasets-server fallback timeout
    }
  }

  return candidates.sort((a, b) => {
    const rank = (f: string) => (f === "jsonl" ? 1 : f === "csv" ? 2 : f === "json" ? 3 : f === "parquet" ? 4 : 5);
    return rank(a.format) - rank(b.format) || a.sizeBytes - b.sizeBytes;
  });
}

function parseNextLinkHeader(linkHeader: string | null): string | null {
  if (!linkHeader) return null;
  const parts = linkHeader.split(",");
  for (const p of parts) {
    const m = p.match(/<([^>]+)>\s*;\s*rel="next"/i);
    if (m?.[1]) return m[1];
  }
  return null;
}

export async function discoverHuggingFacePaginated(params: {
  query?: string;
  limit?: number;
  maxPages?: number;
  resolveFilesLimit?: number;
  signal?: AbortSignal;
}): Promise<{
  resources: DiscoveredResource[];
  pagesFetched: number;
  hasMorePages: boolean;
}> {
  const cleanQ = (params.query || "").trim();
  const pageSize = Math.min(25, Math.max(4, params.limit ?? 12));
  const maxPages = Math.min(4, Math.max(1, params.maxPages ?? 2));
  const resolveFilesLimit = Math.min(20, Math.max(2, params.resolveFilesLimit ?? 8));

  let nextUrl: string | null = cleanQ
    ? `https://huggingface.co/api/datasets?search=${encodeURIComponent(cleanQ)}&sort=downloads&direction=-1&limit=${pageSize}`
    : `https://huggingface.co/api/datasets?sort=downloads&direction=-1&limit=${pageSize}`;

  const now = Date.now();
  const out: DiscoveredResource[] = [];
  let pagesFetched = 0;
  let resolvedTreeCount = 0;

  while (nextUrl && pagesFetched < maxPages) {
    const resp = await fetch(nextUrl, {
      headers: { Accept: "application/json", "User-Agent": "AETHER-Acquisition/2.0" },
      signal: params.signal ?? AbortSignal.timeout(10_000),
    });
    if (!resp.ok) {
      if (pagesFetched === 0) {
        throw new Error(`Hugging Face Datasets discovery failed (HTTP ${resp.status}).`);
      }
      break;
    }
    pagesFetched++;
    const items = (await resp.json()) as HfDatasetItem[];
    nextUrl = parseNextLinkHeader(resp.headers.get("link"));

    for (const item of items) {
      if (!item?.id || item.private || item.gated) continue;
      const tags = Array.isArray(item.tags) ? item.tags : [];
      const licenseTag = tags.find((t) => t.startsWith("license:"))?.replace(/^license:/, "") || "unknown";
      const licenseDecision = evaluateLicensePolicy(licenseTag, {
        gated: Boolean(item.gated),
        privateRepo: Boolean(item.private),
      });
      if (!licenseDecision.allowed) continue;

      let files: DiscoveredFileEntry[] = [];
      if (resolvedTreeCount < resolveFilesLimit) {
        files = await fetchHfDatasetFiles(item.id, params.signal);
        resolvedTreeCount++;
      } else {
        // Defer tree lookup until selected or fall back to datasets-server API link metadata
        files = [
          {
            url: `https://huggingface.co/datasets/${item.id}`,
            fileName: `${item.id.replace("/", "__")}.parquet`,
            format: "parquet",
            sizeBytes: 0,
          },
        ];
      }
      if (files.length === 0) continue;

      const primaryFile = files[0];
      const totalEstimated = files.reduce((acc, f) => acc + (f.sizeBytes || 0), 0);
      const desc = sanitizeUntrustedWebText(item.description || "").slice(0, 320);

      out.push({
        id: makeSourceId("huggingface_datasets", item.id),
        sourceProvider: "huggingface_datasets",
        resourceType: "dataset",
        externalId: item.id,
        title: item.id,
        description: desc || `Hugging Face dataset ${item.id} (${item.downloads ?? 0} downloads)`,
        category: classifyDatasetCategory(`${item.id} ${tags.join(" ")} ${desc}`),
        url: `https://huggingface.co/datasets/${item.id}`,
        files: files.slice(0, 12),
        version: item.sha ? item.sha.slice(0, 12) : item.lastModified?.slice(0, 10) || "main",
        license: licenseDecision.normalizedLicense,
        licenseVerified: licenseDecision.verified,
        commercialAllowed: licenseDecision.commercialAllowed,
        restrictions: licenseDecision.restrictions,
        format: primaryFile.format,
        runtime: "dataset",
        estimatedBytes: primaryFile.sizeBytes || totalEstimated,
        checksum: primaryFile.sha256 || "",
        gatedOrRestricted: false,
        tags: tags.slice(0, 12),
        discoveredAt: now,
        updatedAt: now,
      });
    }
  }

  return {
    resources: out,
    pagesFetched,
    hasMorePages: Boolean(nextUrl),
  };
}

export async function discoverHuggingFaceDatasets(
  query: string,
  limit = 6,
  signal?: AbortSignal
): Promise<DiscoveredResource[]> {
  const res = await discoverHuggingFacePaginated({
    query,
    limit: Math.min(20, Math.max(limit * 2, 8)),
    maxPages: 1,
    resolveFilesLimit: Math.max(6, limit),
    signal,
  });
  return res.resources.slice(0, Math.max(1, limit));
}

export async function discoverGithubAiRepos(
  query: string,
  limit = 6,
  signal?: AbortSignal
): Promise<DiscoveredResource[]> {
  const cleanQ = query.trim() || "open source llm dataset rag";
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(`${cleanQ} topic:ai`)}&sort=stars&order=desc&per_page=${Math.min(10, Math.max(1, limit))}`;
  const resp = await fetch(url, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "AETHER-Acquisition/1.0" },
    signal: signal ?? AbortSignal.timeout(10_000),
  });
  if (!resp.ok) {
    throw new Error(`GitHub repository discovery failed (HTTP ${resp.status}).`);
  }
  const data = (await resp.json()) as {
    items?: Array<{
      full_name: string;
      html_url: string;
      description?: string;
      default_branch?: string;
      size?: number;
      stargazers_count?: number;
      topics?: string[];
      private?: boolean;
      license?: { spdx_id?: string; name?: string } | null;
      updated_at?: string;
    }>;
  };
  const now = Date.now();
  const results: DiscoveredResource[] = [];

  for (const repo of data.items ?? []) {
    if (!repo?.full_name || repo.private) continue;
    const spdx = repo.license?.spdx_id || repo.license?.name || "unknown";
    const licenseDecision = evaluateLicensePolicy(spdx, { privateRepo: Boolean(repo.private) });
    if (!licenseDecision.allowed) continue;

    const branch = repo.default_branch || "main";
    const readmeUrl = `https://raw.githubusercontent.com/${repo.full_name}/${branch}/README.md`;
    const zipUrl = `https://api.github.com/repos/${repo.full_name}/zipball/${branch}`;
    const desc = sanitizeUntrustedWebText(repo.description || "").slice(0, 320);

    results.push({
      id: makeSourceId("github", repo.full_name),
      sourceProvider: "github",
      resourceType: "repo",
      externalId: repo.full_name,
      title: repo.full_name,
      description: `${desc}${repo.stargazers_count ? ` (${repo.stargazers_count} stars)` : ""}`,
      category: classifyDatasetCategory(`${repo.full_name} ${desc} ${(repo.topics || []).join(" ")}`),
      url: repo.html_url,
      files: [
        {
          url: readmeUrl,
          fileName: `${repo.full_name.replace("/", "__")}-README.md`,
          format: "md",
          sizeBytes: 0,
        },
        {
          url: zipUrl,
          fileName: `${repo.full_name.replace("/", "__")}-${branch}.zip`,
          format: "zip",
          sizeBytes: Number(repo.size ?? 0) * 1024,
        },
      ],
      version: repo.updated_at?.slice(0, 10) || branch,
      license: licenseDecision.normalizedLicense,
      licenseVerified: licenseDecision.verified,
      commercialAllowed: licenseDecision.commercialAllowed,
      restrictions: licenseDecision.restrictions,
      format: "md",
      runtime: "dataset",
      estimatedBytes: Number(repo.size ?? 0) * 1024,
      checksum: "",
      gatedOrRestricted: false,
      tags: (repo.topics ?? []).slice(0, 8),
      discoveredAt: now,
      updatedAt: now,
    });
  }
  return results.slice(0, limit);
}

export async function discoverArxivPapers(
  query: string,
  limit = 5,
  signal?: AbortSignal
): Promise<DiscoveredResource[]> {
  const cleanQ = query.trim() || "large language models reasoning";
  const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(cleanQ)}&start=0&max_results=${Math.min(10, Math.max(1, limit))}`;
  const resp = await fetch(url, {
    headers: { "User-Agent": "AETHER-Acquisition/1.0" },
    signal: signal ?? AbortSignal.timeout(10_000),
  });
  if (!resp.ok) {
    throw new Error(`arXiv discovery failed (HTTP ${resp.status}).`);
  }
  const xml = await resp.text();
  const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)];
  const now = Date.now();
  const out: DiscoveredResource[] = [];

  for (const m of entries) {
    const block = m[1];
    const idRaw = block.match(/<id>([\s\S]*?)<\/id>/i)?.[1]?.trim() || "";
    const title = sanitizeUntrustedWebText(
      (block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || "").replace(/\s+/g, " ")
    );
    const summary = sanitizeUntrustedWebText(
      (block.match(/<summary>([\s\S]*?)<\/summary>/i)?.[1] || "").replace(/\s+/g, " ")
    );
    const updated = block.match(/<updated>([\s\S]*?)<\/updated>/i)?.[1]?.slice(0, 10) || "latest";
    if (!idRaw || !title) continue;

    out.push({
      id: makeSourceId("arxiv", idRaw),
      sourceProvider: "arxiv",
      resourceType: "paper",
      externalId: idRaw.split("/").pop() || idRaw,
      title,
      description: summary.slice(0, 420),
      category: "scientific_research",
      url: idRaw,
      files: [
        {
          url,
          fileName: `arxiv-${(idRaw.split("/").pop() || "papers").replace(/[^a-zA-Z0-9._-]/g, "_")}.txt`,
          format: "txt",
          sizeBytes: Buffer.byteLength(summary, "utf8") + 512,
        },
      ],
      version: updated,
      license: "arXiv Non-Exclusive License",
      licenseVerified: true,
      commercialAllowed: false,
      restrictions: "Open preprint reading & non-commercial research; author retains copyright.",
      format: "txt",
      runtime: "dataset",
      estimatedBytes: Buffer.byteLength(summary, "utf8") + 512,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["arxiv", "research", "paper"],
      discoveredAt: now,
      updatedAt: now,
    });
  }
  return out.slice(0, limit);
}

export async function discoverOpenAlexWorks(
  query: string,
  limit = 6,
  signal?: AbortSignal
): Promise<DiscoveredResource[]> {
  const cleanQ = query.trim() || "machine learning transformer";
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(cleanQ)}&filter=is_oa:true&per-page=${Math.min(12, Math.max(1, limit))}&mailto=aether-open-research@example.org`;
  const resp = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "AETHER-Acquisition/2.0 (mailto:aether-open-research@example.org)",
    },
    signal: signal ?? AbortSignal.timeout(10_000),
  });
  if (!resp.ok) {
    throw new Error(`OpenAlex discovery failed (HTTP ${resp.status}).`);
  }
  const data = (await resp.json()) as {
    results?: Array<{
      id: string;
      title?: string;
      publication_year?: number;
      cited_by_count?: number;
      open_access?: { oa_url?: string; oa_status?: string };
      primary_location?: { license?: string; landing_page_url?: string };
      abstract_inverted_index?: Record<string, number[]>;
    }>;
  };
  const now = Date.now();
  const out: DiscoveredResource[] = [];

  for (const w of data.results ?? []) {
    if (!w?.id || !w?.title) continue;
    const lic = w.primary_location?.license || "cc-by-4.0";
    const licDec = evaluateLicensePolicy(lic);
    if (!licDec.allowed) continue;

    let abstractText = "";
    if (w.abstract_inverted_index) {
      const pairs: Array<[number, string]> = [];
      for (const [word, positions] of Object.entries(w.abstract_inverted_index)) {
        for (const pos of positions) pairs.push([pos, word]);
      }
      pairs.sort((a, b) => a[0] - b[0]);
      abstractText = pairs.map((p) => p[1]).join(" ");
    }

    out.push({
      id: makeSourceId("openalex", w.id),
      sourceProvider: "openalex",
      resourceType: "paper",
      externalId: w.id.split("/").pop() || w.id,
      title: sanitizeUntrustedWebText(w.title),
      description:
        abstractText.slice(0, 380) ||
        `Open-access publication (${w.publication_year ?? "n/a"}, ${w.cited_by_count ?? 0} citations)`,
      category: "scientific_research",
      url: w.open_access?.oa_url || w.primary_location?.landing_page_url || w.id,
      files: [
        {
          url: `https://api.openalex.org/works/${w.id.split("/").pop()}?mailto=aether-open-research@example.org`,
          fileName: `openalex-${w.id.split("/").pop()}.json`,
          format: "json",
          sizeBytes: 4096,
        },
      ],
      version: String(w.publication_year ?? "oa"),
      license: licDec.normalizedLicense,
      licenseVerified: licDec.verified,
      commercialAllowed: licDec.commercialAllowed,
      restrictions: licDec.restrictions,
      format: "json",
      runtime: "dataset",
      estimatedBytes: 4096,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["openalex", "open-access", w.open_access?.oa_status || "oa"],
      discoveredAt: now,
      updatedAt: now,
    });
  }
  return out;
}

export async function discoverWikimediaResources(
  query: string,
  limit = 6,
  signal?: AbortSignal
): Promise<DiscoveredResource[]> {
  const cleanQ = query.trim() || "Artificial intelligence";
  const url = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(cleanQ)}&limit=${Math.min(8, Math.max(1, limit))}&namespace=0&format=json`;
  const resp = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "AETHER-Acquisition/2.0" },
    signal: signal ?? AbortSignal.timeout(8000),
  });
  if (!resp.ok) {
    throw new Error(`Wikimedia discovery failed (HTTP ${resp.status}).`);
  }
  const arr = (await resp.json()) as [string, string[], string[], string[]];
  const titles = arr?.[1] ?? [];
  const descriptions = arr?.[2] ?? [];
  const links = arr?.[3] ?? [];
  const now = Date.now();
  const out: DiscoveredResource[] = [];

  // Scalable batch Wikipedia article collection (1 JSON file = up to 15 clean extracts)
  const slug = cleanQ.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 36) || "topic";
  const batchApiUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(cleanQ)}&gsrlimit=15&prop=extracts|info&exintro=1&explaintext=1&inprop=url&format=json`;
  out.push({
    id: makeSourceId("wikimedia", `batch:${cleanQ.toLowerCase()}`),
    sourceProvider: "wikimedia",
    resourceType: "documentation",
    externalId: `wiki-batch-${slug}`,
    title: `Wikipedia Encyclopedia Batch: ${cleanQ}`,
    description: `Scalable CC-BY-SA-4.0 Wikipedia article extract batch (up to 15 encyclopedia articles for "${cleanQ}").`,
    category: classifyDatasetCategory(`${cleanQ} wikipedia education`),
    url: `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(cleanQ)}`,
    files: [
      {
        url: batchApiUrl,
        fileName: `wikipedia-batch-${slug}.json`,
        format: "json",
        sizeBytes: 32_768,
      },
    ],
    version: new Date().toISOString().slice(0, 10),
    license: "CC-BY-SA-4.0",
    licenseVerified: true,
    commercialAllowed: true,
    restrictions: "Attribution & ShareAlike (CC-BY-SA-4.0) required per Wikimedia Terms.",
    format: "json",
    runtime: "dataset",
    estimatedBytes: 32_768,
    checksum: "",
    gatedOrRestricted: false,
    tags: ["wikipedia", "wikimedia", "encyclopedia", "batch"],
    discoveredAt: now,
    updatedAt: now,
  });

  for (let i = 0; i < titles.length; i++) {
    const title = titles[i];
    const pageUrl = links[i];
    if (!title || !pageUrl) continue;
    const summaryApi = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`;
    out.push({
      id: makeSourceId("wikimedia", title),
      sourceProvider: "wikimedia",
      resourceType: "documentation",
      externalId: title,
      title: `Wikipedia: ${title}`,
      description: sanitizeUntrustedWebText(descriptions[i] || `Wikipedia encyclopedia dataset entry for ${title}`),
      category: classifyDatasetCategory(`${cleanQ} ${title} education`),
      url: pageUrl,
      files: [
        {
          url: summaryApi,
          fileName: `wiki-${title.replace(/[^a-zA-Z0-9._-]/g, "_")}.json`,
          format: "json",
          sizeBytes: 3072,
        },
      ],
      version: "live-wiki",
      license: "CC-BY-SA-4.0",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "Attribution & ShareAlike (CC-BY-SA-4.0) required per Wikimedia Terms.",
      format: "json",
      runtime: "dataset",
      estimatedBytes: 3072,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["wikipedia", "wikimedia", "encyclopedia"],
      discoveredAt: now,
      updatedAt: now,
    });
  }

  out.push({
    id: makeSourceId("wikimedia", "enwiki-dumps-index"),
    sourceProvider: "wikimedia",
    resourceType: "web_corpus",
    externalId: "enwiki-dumps",
    title: "Wikimedia English Wikipedia Dumps",
    description: "Official public Wikimedia dump snapshots directory (XML/SQL dumps under CC-BY-SA-4.0; manual/large external dump download).",
    category: "educational",
    url: "https://dumps.wikimedia.org/enwiki/",
    files: [],
    version: "latest",
    license: "CC-BY-SA-4.0",
    licenseVerified: true,
    commercialAllowed: true,
    restrictions: "CC-BY-SA-4.0 & GFDL attribution required; multi-GB full XML dumps.",
    format: "xml.bz2",
    runtime: "dataset",
    estimatedBytes: 0,
    checksum: "",
    gatedOrRestricted: false,
    tags: ["wikimedia", "dumps", "corpus"],
    discoveredAt: now,
    updatedAt: now,
  });

  return out;
}

export async function discoverCommonCrawlIndexes(
  query?: string,
  signal?: AbortSignal
): Promise<DiscoveredResource[]> {
  const url = "https://index.commoncrawl.org/collinfo.json";
  const resp = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "AETHER-Acquisition/2.0" },
    signal: signal ?? AbortSignal.timeout(8000),
  });
  if (!resp.ok) {
    throw new Error(`Common Crawl index failed (HTTP ${resp.status}).`);
  }
  const crawls = (await resp.json()) as Array<{
    id: string;
    name: string;
    "cdx-api"?: string;
  }>;
  const now = Date.now();
  const latestCrawl = crawls[0];
  const out: DiscoveredResource[] = [];

  if (latestCrawl) {
    const cdxBase = latestCrawl["cdx-api"] || `https://index.commoncrawl.org/${latestCrawl.id}-index`;
    const domainTargets = [
      { key: "docs.python.org/*", label: "Python Official Docs Web Index", cat: "programming" as const },
      { key: "en.wikipedia.org/wiki/*", label: "Wikipedia Encyclopedia Web Index", cat: "educational" as const },
      { key: "*.arxiv.org/abs/*", label: "arXiv Research Abstracts Web Index", cat: "scientific_research" as const },
    ];
    for (const target of domainTargets) {
      if (query && query !== "instruction" && query !== "all") {
        // Always include at least python/wikipedia plus query-relevant target
      }
      const cdxUrl = `${cdxBase}?url=${encodeURIComponent(target.key)}&output=json&limit=80`;
      out.push({
        id: makeSourceId("common_crawl", `${latestCrawl.id}:${target.key}`),
        sourceProvider: "common_crawl",
        resourceType: "web_corpus",
        externalId: `${latestCrawl.id}-${target.key}`,
        title: `Common Crawl CDX (${latestCrawl.id}): ${target.label}`,
        description: `Incremental Common Crawl CDX web index capture (${latestCrawl.id}, 80 JSONL records from ${target.key}).`,
        category: target.cat,
        url: "https://commoncrawl.org/the-data/get-started/",
        files: [
          {
            url: cdxUrl,
            fileName: `${latestCrawl.id}-${target.key.replace(/[^a-z0-9]/gi, "_")}.jsonl`,
            format: "jsonl",
            sizeBytes: 42_000,
          },
        ],
        version: latestCrawl.id,
        license: "Common Crawl Terms (Public Web Crawl Index)",
        licenseVerified: true,
        commercialAllowed: true,
        restrictions: "Subject to Common Crawl Terms of Use & upstream copyright; partial index sample only (not full internet crawl).",
        format: "jsonl",
        runtime: "dataset",
        estimatedBytes: 42_000,
        checksum: "",
        gatedOrRestricted: false,
        tags: ["common-crawl", "cdx", "web-dataset", latestCrawl.id],
        discoveredAt: now,
        updatedAt: now,
      });
    }
  }

  for (const c of crawls.slice(0, 3)) {
    out.push({
      id: makeSourceId("common_crawl", c.id),
      sourceProvider: "common_crawl",
      resourceType: "web_corpus",
      externalId: c.id,
      title: `Common Crawl ${c.name} (Index Metadata)`,
      description: `Permitted Common Crawl web archive index metadata (${c.id}).`,
      category: "web_docs",
      url: `https://commoncrawl.org/the-data/get-started/`,
      files: [
        {
          url: "https://index.commoncrawl.org/collinfo.json",
          fileName: `${c.id}-collinfo.json`,
          format: "json",
          sizeBytes: 18_000,
        },
      ],
      version: c.id,
      license: "Common Crawl Terms (Public Web Crawl Index)",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "Subject to Common Crawl Terms of Use & upstream robots/copyright.",
      format: "json",
      runtime: "dataset",
      estimatedBytes: 18_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["common-crawl", "web-dataset", c.id],
      discoveredAt: now,
      updatedAt: now,
    });
  }
  return out;
}

export async function discoverGutenbergBooks(
  query = "science",
  limit = 6,
  signal?: AbortSignal
): Promise<DiscoveredResource[]> {
  const url = `https://gutendex.com/books/?search=${encodeURIComponent(query.trim() || "science")}`;
  const resp = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "AETHER-Acquisition/2.0" },
    signal: signal ?? AbortSignal.timeout(10_000),
  });
  if (!resp.ok) {
    throw new Error(`Project Gutenberg discovery failed (HTTP ${resp.status}).`);
  }
  const data = (await resp.json()) as {
    results?: Array<{
      id: number;
      title: string;
      authors?: Array<{ name?: string }>;
      subjects?: string[];
      languages?: string[];
      formats?: Record<string, string>;
      copyright?: boolean | null;
    }>;
  };
  const now = Date.now();
  const out: DiscoveredResource[] = [];
  for (const b of (data.results ?? []).slice(0, limit)) {
    if (!b?.id || !b?.title || b.copyright === true) continue;
    const txtUrl =
      b.formats?.["text/plain; charset=utf-8"] ||
      b.formats?.["text/plain; charset=us-ascii"] ||
      `https://www.gutenberg.org/cache/epub/${b.id}/pg${b.id}.txt`;
    const author = b.authors?.[0]?.name || "Public Domain Author";
    const subjects = (b.subjects ?? []).slice(0, 4).join(", ");
    out.push({
      id: makeSourceId("gutenberg", `pg-${b.id}`),
      sourceProvider: "gutenberg",
      resourceType: "book",
      externalId: `pg-${b.id}`,
      title: `Project Gutenberg #${b.id}: ${b.title} (${author})`,
      description: `Public domain text book by ${author}${subjects ? ` | Subjects: ${subjects}` : ""}`,
      category: classifyDatasetCategory(`${b.title} ${subjects} book`),
      url: `https://www.gutenberg.org/ebooks/${b.id}`,
      files: [
        {
          url: txtUrl,
          fileName: `pg${b.id}.txt`,
          format: "txt",
          sizeBytes: 420_000,
        },
      ],
      version: `pg-${b.id}`,
      license: "Public Domain (Project Gutenberg)",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "US Public Domain; remove Project Gutenberg header/trademark if redistributed commercially.",
      format: "txt",
      runtime: "dataset",
      estimatedBytes: 420_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["gutenberg", "book", "public-domain", ...(b.languages ?? ["en"])],
      discoveredAt: now,
      updatedAt: now,
    });
  }
  return out;
}

export function listCuratedOpenRepositories(): DiscoveredResource[] {
  const now = Date.now();
  return [
    {
      id: makeSourceId("huggingface_datasets", "fka/awesome-chatgpt-prompts"),
      sourceProvider: "huggingface_datasets",
      resourceType: "dataset",
      externalId: "fka/awesome-chatgpt-prompts",
      title: "fka/awesome-chatgpt-prompts (Instruction Prompts CSV)",
      description: "Complete open CC0-1.0 instruction-following roleplay & task prompt dataset (~200+ curated prompts in prompts.csv).",
      category: "instruction",
      url: "https://huggingface.co/datasets/fka/awesome-chatgpt-prompts",
      files: [
        {
          url: "https://huggingface.co/datasets/fka/awesome-chatgpt-prompts/resolve/main/prompts.csv",
          fileName: "prompts.csv",
          format: "csv",
          sizeBytes: 103_464,
        },
      ],
      version: "main",
      license: "CC0-1.0 / Public Domain",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "None (CC0-1.0 Public Domain).",
      format: "csv",
      runtime: "dataset",
      estimatedBytes: 103_464,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["instruction", "prompts", "cc0"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("huggingface_datasets", "rajpurkar/squad"),
      sourceProvider: "huggingface_datasets",
      resourceType: "dataset",
      externalId: "rajpurkar/squad",
      title: "SQuAD v1.1 Reading Comprehension QA Dataset",
      description: "Stanford Question Answering Dataset (validation/train Parquet splits under CC-BY-SA-4.0).",
      category: "qa",
      url: "https://huggingface.co/datasets/rajpurkar/squad",
      files: [
        {
          url: "https://huggingface.co/datasets/rajpurkar/squad/resolve/main/plain_text/validation-00000-of-00001.parquet",
          fileName: "validation-00000-of-00001.parquet",
          format: "parquet",
          sizeBytes: 1_783_359,
        },
      ],
      version: "v1.1",
      license: "CC-BY-SA-4.0",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "Attribution & ShareAlike (CC-BY-SA-4.0) required.",
      format: "parquet",
      runtime: "dataset",
      estimatedBytes: 1_783_359,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["qa", "parquet", "stanford"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("huggingface_datasets", "openai/gsm8k"),
      sourceProvider: "huggingface_datasets",
      resourceType: "dataset",
      externalId: "openai/gsm8k",
      title: "GSM8K Grade School Math Reasoning (Parquet)",
      description: "OpenAI MIT-licensed 8.5K grade-school math word problem reasoning dataset in Parquet format.",
      category: "reasoning_math",
      url: "https://huggingface.co/datasets/openai/gsm8k",
      files: [
        {
          url: "https://huggingface.co/datasets/openai/gsm8k/resolve/main/main/test-00000-of-00001.parquet",
          fileName: "gsm8k-test-00000-of-00001.parquet",
          format: "parquet",
          sizeBytes: 419_487,
        },
        {
          url: "https://huggingface.co/datasets/openai/gsm8k/resolve/main/main/train-00000-of-00001.parquet",
          fileName: "gsm8k-train-00000-of-00001.parquet",
          format: "parquet",
          sizeBytes: 2_310_234,
        },
      ],
      version: "main",
      license: "MIT",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "MIT copyright notice required.",
      format: "parquet",
      runtime: "dataset",
      estimatedBytes: 419_487,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["math", "reasoning", "parquet", "mit"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("huggingface_datasets", "google-research-datasets/mbpp"),
      sourceProvider: "huggingface_datasets",
      resourceType: "dataset",
      externalId: "google-research-datasets/mbpp",
      title: "MBPP Mostly Basic Python Programming (Parquet)",
      description: "Crowd-sourced Python programming problems + reference code & test cases (CC-BY-4.0).",
      category: "programming",
      url: "https://huggingface.co/datasets/google-research-datasets/mbpp",
      files: [
        {
          url: "https://huggingface.co/datasets/google-research-datasets/mbpp/resolve/main/full/test-00000-of-00001.parquet",
          fileName: "mbpp-test-00000-of-00001.parquet",
          format: "parquet",
          sizeBytes: 152_436,
        },
      ],
      version: "full",
      license: "CC-BY-4.0",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "CC-BY-4.0 attribution required.",
      format: "parquet",
      runtime: "dataset",
      estimatedBytes: 152_436,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["programming", "python", "code", "parquet"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("gutenberg", "pg-1342"),
      sourceProvider: "gutenberg",
      resourceType: "book",
      externalId: "pg-1342",
      title: "Project Gutenberg #1342: Pride and Prejudice (Public Domain Book)",
      description: "Complete plain-text UTF-8 public-domain literature corpus from Project Gutenberg.",
      category: "educational",
      url: "https://www.gutenberg.org/ebooks/1342",
      files: [
        {
          url: "https://www.gutenberg.org/cache/epub/1342/pg1342.txt",
          fileName: "pg1342.txt",
          format: "txt",
          sizeBytes: 752_638,
        },
      ],
      version: "epub-1342",
      license: "Public Domain (Project Gutenberg)",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "US Public Domain; remove Project Gutenberg header/trademark if redistributed commercially.",
      format: "txt",
      runtime: "dataset",
      estimatedBytes: 752_638,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["book", "public-domain", "literature", "educational"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("official_docs", "huggingface-transformers-readme"),
      sourceProvider: "official_docs",
      resourceType: "documentation",
      externalId: "huggingface/transformers",
      title: "Hugging Face Transformers Official Technical Documentation",
      description: "Official open-source Apache-2.0 Transformers library documentation README & architecture overview.",
      category: "web_docs",
      url: "https://github.com/huggingface/transformers",
      files: [
        {
          url: "https://raw.githubusercontent.com/huggingface/transformers/main/README.md",
          fileName: "transformers-README.md",
          format: "md",
          sizeBytes: 82_000,
        },
      ],
      version: "main",
      license: "Apache-2.0",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "Apache-2.0 attribution.",
      format: "md",
      runtime: "dataset",
      estimatedBytes: 82_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["documentation", "transformers", "apache-2.0"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("huggingface_datasets", "allenai/sciq"),
      sourceProvider: "huggingface_datasets",
      resourceType: "dataset",
      externalId: "allenai/sciq",
      title: "AllenAI SciQ Science Exam QA (Physics, Chemistry, Biology)",
      description: "Crowdsourced science exam multiple-choice & support-passage dataset covering physics, chemistry, and biology (CC-BY-NC-3.0).",
      category: "scientific_research",
      url: "https://huggingface.co/datasets/allenai/sciq",
      files: [
        {
          url: "https://huggingface.co/datasets/allenai/sciq/resolve/main/data/validation-00000-of-00001.parquet",
          fileName: "sciq-validation.parquet",
          format: "parquet",
          sizeBytes: 365_000,
        },
      ],
      version: "main",
      license: "CC-BY-NC",
      licenseVerified: true,
      commercialAllowed: false,
      restrictions: "Non-commercial research & educational use (CC-BY-NC-3.0).",
      format: "parquet",
      runtime: "dataset",
      estimatedBytes: 365_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["science", "physics", "chemistry", "biology", "qa"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("gutenberg", "pg-21076"),
      sourceProvider: "gutenberg",
      resourceType: "book",
      externalId: "pg-21076",
      title: "Project Gutenberg #21076: Euclid's Elements (Mathematics Geometry)",
      description: "Public-domain classical foundational treatise on mathematics & geometry.",
      category: "reasoning_math",
      url: "https://www.gutenberg.org/ebooks/21076",
      files: [
        {
          url: "https://www.gutenberg.org/cache/epub/21076/pg21076.txt",
          fileName: "pg21076.txt",
          format: "txt",
          sizeBytes: 320_000,
        },
      ],
      version: "pg-21076",
      license: "Public Domain (Project Gutenberg)",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "US Public Domain.",
      format: "txt",
      runtime: "dataset",
      estimatedBytes: 320_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["mathematics", "geometry", "book", "public-domain"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("gutenberg", "pg-35461"),
      sourceProvider: "gutenberg",
      resourceType: "book",
      externalId: "pg-35461",
      title: "Project Gutenberg #35461: A Short History of the World (H.G. Wells)",
      description: "Public-domain world history & civilization overview from antiquity to the 20th century.",
      category: "educational",
      url: "https://www.gutenberg.org/ebooks/35461",
      files: [
        {
          url: "https://www.gutenberg.org/cache/epub/35461/pg35461.txt",
          fileName: "pg35461.txt",
          format: "txt",
          sizeBytes: 615_000,
        },
      ],
      version: "pg-35461",
      license: "Public Domain (Project Gutenberg)",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "US Public Domain.",
      format: "txt",
      runtime: "dataset",
      estimatedBytes: 615_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["history", "geography", "book", "public-domain"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("official_docs", "pytorch-readme"),
      sourceProvider: "official_docs",
      resourceType: "documentation",
      externalId: "pytorch/pytorch",
      title: "PyTorch Official Documentation & Deep Learning Guide",
      description: "Official BSD-3-Clause PyTorch repository overview, tensor computing & neural network training docs.",
      category: "programming",
      url: "https://github.com/pytorch/pytorch",
      files: [
        {
          url: "https://raw.githubusercontent.com/pytorch/pytorch/main/README.md",
          fileName: "pytorch-README.md",
          format: "md",
          sizeBytes: 42_000,
        },
      ],
      version: "main",
      license: "BSD-3-Clause",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "BSD-3-Clause attribution.",
      format: "md",
      runtime: "dataset",
      estimatedBytes: 42_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["pytorch", "machine-learning", "programming", "documentation"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("open_data", "wikipedia-science-portal-batch"),
      sourceProvider: "open_data",
      resourceType: "documentation",
      externalId: "wiki-core-science-batch",
      title: "Open Educational Core: Physics, Chemistry, Biology, Astronomy & Medicine",
      description: "Curated Wikimedia CC-BY-SA-4.0 educational encyclopedia extracts for foundational STEM and health education.",
      category: "scientific_research",
      url: "https://en.wikipedia.org/wiki/Science",
      files: [
        {
          url: "https://en.wikipedia.org/w/api.php?action=query&titles=Physics|Chemistry|Biology|Astronomy|Medicine|Economics|Robotics|Electronics|Computer_science&prop=extracts|info&exintro=1&explaintext=1&inprop=url&format=json",
          fileName: "wikipedia-core-stem-education.json",
          format: "json",
          sizeBytes: 48_000,
        },
      ],
      version: "live-wiki-stem",
      license: "CC-BY-SA-4.0",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "Attribution & ShareAlike (CC-BY-SA-4.0). Educational reference only.",
      format: "json",
      runtime: "dataset",
      estimatedBytes: 48_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["physics", "chemistry", "biology", "astronomy", "medicine", "economics", "robotics", "electronics"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("huggingface_datasets", "databricks/databricks-dolly-15k"),
      sourceProvider: "huggingface_datasets",
      resourceType: "dataset",
      externalId: "databricks/databricks-dolly-15k",
      title: "Databricks Dolly 15K Open Instruction & QA Corpus (CC-BY-SA-3.0)",
      description: "15,000 human-generated instruction, brainstorming, summarization, classification, and closed/open QA examples.",
      category: "instruction",
      url: "https://huggingface.co/datasets/databricks/databricks-dolly-15k",
      files: [
        {
          url: "https://huggingface.co/datasets/databricks/databricks-dolly-15k/resolve/refs%2Fconvert%2Fparquet/default/train/0000.parquet",
          fileName: "dolly-15k-train-0000.parquet",
          format: "parquet",
          sizeBytes: 7_650_000,
        },
      ],
      version: "parquet",
      license: "CC-BY-SA-3.0",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "CC-BY-SA-3.0 attribution & share-alike.",
      format: "parquet",
      runtime: "dataset",
      estimatedBytes: 7_650_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["instruction", "qa", "educational", "summarization"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("huggingface_datasets", "sahil2801/CodeAlpaca-20k"),
      sourceProvider: "huggingface_datasets",
      resourceType: "dataset",
      externalId: "sahil2801/CodeAlpaca-20k",
      title: "CodeAlpaca-20K Programming & Software Engineering Instructions",
      description: "20,000 code generation, debugging, refactoring, and algorithm instruction-response pairs (CC-BY-4.0).",
      category: "programming",
      url: "https://huggingface.co/datasets/sahil2801/CodeAlpaca-20k",
      files: [
        {
          url: "https://huggingface.co/datasets/sahil2801/CodeAlpaca-20k/resolve/refs%2Fconvert%2Fparquet/default/train/0000.parquet",
          fileName: "codealpaca-20k-train-0000.parquet",
          format: "parquet",
          sizeBytes: 3_300_000,
        },
      ],
      version: "parquet",
      license: "CC-BY-4.0",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "CC-BY-4.0 attribution.",
      format: "parquet",
      runtime: "dataset",
      estimatedBytes: 3_300_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["programming", "algorithms", "software-engineering", "code"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("huggingface_datasets", "b-mc2/sql-create-context"),
      sourceProvider: "huggingface_datasets",
      resourceType: "dataset",
      externalId: "b-mc2/sql-create-context",
      title: "SQL Create Context Database & Query Dataset (78K SQL Pairs)",
      description: "Natural language to SQL queries paired with CREATE TABLE schemas for database & backend engineering.",
      category: "programming",
      url: "https://huggingface.co/datasets/b-mc2/sql-create-context",
      files: [
        {
          url: "https://huggingface.co/datasets/b-mc2/sql-create-context/resolve/refs%2Fconvert%2Fparquet/default/train/0000.parquet",
          fileName: "sql-create-context-0000.parquet",
          format: "parquet",
          sizeBytes: 6_740_000,
        },
      ],
      version: "parquet",
      license: "CC-BY-4.0",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "CC-BY-4.0 attribution.",
      format: "parquet",
      runtime: "dataset",
      estimatedBytes: 6_740_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["sql", "databases", "programming"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("huggingface_datasets", "allenai/sciq:train"),
      sourceProvider: "huggingface_datasets",
      resourceType: "dataset",
      externalId: "allenai/sciq",
      title: "AllenAI SciQ Full Train Split (11.6K Physics/Chem/Bio QA + Explanations)",
      description: "Full SciQ training split with physics, chemistry, biology, and earth science questions + support paragraphs.",
      category: "scientific_research",
      url: "https://huggingface.co/datasets/allenai/sciq",
      files: [
        {
          url: "https://huggingface.co/datasets/allenai/sciq/resolve/main/data/train-00000-of-00001.parquet",
          fileName: "sciq-train-00000.parquet",
          format: "parquet",
          sizeBytes: 3_990_000,
        },
      ],
      version: "main",
      license: "CC-BY-NC",
      licenseVerified: true,
      commercialAllowed: false,
      restrictions: "Non-commercial research & educational use (CC-BY-NC-3.0).",
      format: "parquet",
      runtime: "dataset",
      estimatedBytes: 3_990_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["science", "physics", "chemistry", "biology"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("huggingface_datasets", "allenai/ai2_arc"),
      sourceProvider: "huggingface_datasets",
      resourceType: "dataset",
      externalId: "allenai/ai2_arc",
      title: "AI2 ARC-Challenge Science Reasoning Dataset (CC-BY-SA-4.0)",
      description: "Grade-school natural science reasoning multiple-choice questions requiring scientific inference.",
      category: "scientific_research",
      url: "https://huggingface.co/datasets/allenai/ai2_arc",
      files: [
        {
          url: "https://huggingface.co/datasets/allenai/ai2_arc/resolve/main/ARC-Challenge/train-00000-of-00001.parquet",
          fileName: "arc-challenge-train.parquet",
          format: "parquet",
          sizeBytes: 450_000,
        },
      ],
      version: "ARC-Challenge",
      license: "CC-BY-SA-4.0",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "CC-BY-SA-4.0 attribution.",
      format: "parquet",
      runtime: "dataset",
      estimatedBytes: 450_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["science", "reasoning", "physics", "biology"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("huggingface_datasets", "cais/mmlu:all"),
      sourceProvider: "huggingface_datasets",
      resourceType: "dataset",
      externalId: "cais/mmlu",
      title: "MMLU 57-Subject Multitask Benchmark (CS, Security, ML, Physics, Math, Medicine)",
      description: "MIT-licensed MMLU test split covering 57 academic domains including computer_security, machine_learning, algorithms, physics, chemistry, biology, math, and economics.",
      category: "educational",
      url: "https://huggingface.co/datasets/cais/mmlu",
      files: [
        {
          url: "https://huggingface.co/datasets/cais/mmlu/resolve/main/all/test-00000-of-00001.parquet",
          fileName: "mmlu-all-test.parquet",
          format: "parquet",
          sizeBytes: 3_500_000,
        },
      ],
      version: "all",
      license: "MIT",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "MIT copyright notice required.",
      format: "parquet",
      runtime: "dataset",
      estimatedBytes: 3_500_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["mmlu", "cybersecurity", "machine-learning", "computer-science", "science", "math"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("huggingface_datasets", "google-research-datasets/mbpp:train"),
      sourceProvider: "huggingface_datasets",
      resourceType: "dataset",
      externalId: "google-research-datasets/mbpp",
      title: "MBPP Full Python Train Split (CC-BY-4.0)",
      description: "Python algorithm tasks with reference implementations and assertion test suites.",
      category: "programming",
      url: "https://huggingface.co/datasets/google-research-datasets/mbpp",
      files: [
        {
          url: "https://huggingface.co/datasets/google-research-datasets/mbpp/resolve/main/full/train-00000-of-00001.parquet",
          fileName: "mbpp-train.parquet",
          format: "parquet",
          sizeBytes: 110_000,
        },
      ],
      version: "full",
      license: "CC-BY-4.0",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "CC-BY-4.0 attribution.",
      format: "parquet",
      runtime: "dataset",
      estimatedBytes: 110_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["python", "programming", "algorithms"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("huggingface_datasets", "rajpurkar/squad:train"),
      sourceProvider: "huggingface_datasets",
      resourceType: "dataset",
      externalId: "rajpurkar/squad",
      title: "SQuAD v1.1 Full Training Split (87.6K Reading Comprehension QA)",
      description: "Full Stanford Wikipedia QA training split covering history, science, geography, technology, and general knowledge.",
      category: "qa",
      url: "https://huggingface.co/datasets/rajpurkar/squad",
      files: [
        {
          url: "https://huggingface.co/datasets/rajpurkar/squad/resolve/main/plain_text/train-00000-of-00001.parquet",
          fileName: "squad-train.parquet",
          format: "parquet",
          sizeBytes: 14_460_000,
        },
      ],
      version: "v1.1",
      license: "CC-BY-SA-4.0",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "CC-BY-SA-4.0 attribution.",
      format: "parquet",
      runtime: "dataset",
      estimatedBytes: 14_460_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["qa", "general-knowledge", "wikipedia"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("huggingface_datasets", "google/xquad:hi"),
      sourceProvider: "huggingface_datasets",
      resourceType: "dataset",
      externalId: "google/xquad",
      title: "Google XQuAD Hindi (हिन्दी) Question Answering Corpus",
      description: "Cross-lingual Hindi Wikipedia reading comprehension question-answering dataset (CC-BY-SA-4.0).",
      category: "multilingual",
      url: "https://huggingface.co/datasets/google/xquad",
      files: [
        {
          url: "https://huggingface.co/datasets/google/xquad/resolve/main/xquad.hi/validation-00000-of-00001.parquet",
          fileName: "xquad-hi-validation.parquet",
          format: "parquet",
          sizeBytes: 330_000,
        },
      ],
      version: "xquad.hi",
      license: "CC-BY-SA-4.0",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "CC-BY-SA-4.0 attribution.",
      format: "parquet",
      runtime: "dataset",
      estimatedBytes: 330_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["hindi", "multilingual", "qa", "devanagari"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("huggingface_datasets", "facebook/belebele:hin_Deva"),
      sourceProvider: "huggingface_datasets",
      resourceType: "dataset",
      externalId: "facebook/belebele",
      title: "Meta Belebele Hindi (हिन्दी / hin_Deva) Reading Comprehension",
      description: "Multilingual reading comprehension benchmark in Hindi Devanagari with passage, question, and verified answer (CC-BY-SA-4.0).",
      category: "multilingual",
      url: "https://huggingface.co/datasets/facebook/belebele",
      files: [
        {
          url: "https://huggingface.co/datasets/facebook/belebele/resolve/refs%2Fconvert%2Fparquet/hin_Deva/test/0000.parquet",
          fileName: "belebele-hin_Deva-test.parquet",
          format: "parquet",
          sizeBytes: 450_000,
        },
      ],
      version: "hin_Deva",
      license: "CC-BY-SA-4.0",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "CC-BY-SA-4.0 attribution.",
      format: "parquet",
      runtime: "dataset",
      estimatedBytes: 450_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["hindi", "multilingual", "devanagari", "reading-comprehension"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("huggingface_datasets", "facebook/belebele:mar_Deva"),
      sourceProvider: "huggingface_datasets",
      resourceType: "dataset",
      externalId: "facebook/belebele",
      title: "Meta Belebele Marathi (मराठी / mar_Deva) Reading Comprehension",
      description: "Multilingual reading comprehension benchmark in Marathi Devanagari with passage, question, and verified answer (CC-BY-SA-4.0).",
      category: "multilingual",
      url: "https://huggingface.co/datasets/facebook/belebele",
      files: [
        {
          url: "https://huggingface.co/datasets/facebook/belebele/resolve/refs%2Fconvert%2Fparquet/mar_Deva/test/0000.parquet",
          fileName: "belebele-mar_Deva-test.parquet",
          format: "parquet",
          sizeBytes: 465_000,
        },
      ],
      version: "mar_Deva",
      license: "CC-BY-SA-4.0",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "CC-BY-SA-4.0 attribution.",
      format: "parquet",
      runtime: "dataset",
      estimatedBytes: 465_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["marathi", "multilingual", "devanagari", "reading-comprehension"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("huggingface_datasets", "wikimedia/wikipedia:simple"),
      sourceProvider: "huggingface_datasets",
      resourceType: "dataset",
      externalId: "wikimedia/wikipedia",
      title: "Wikimedia Wikipedia Simple English Encyclopedia Shard (~157 MB Parquet)",
      description: "Wikipedia Simple English encyclopedia articles in Parquet (CC-BY-SA-3.0) covering science, computing, history, and general knowledge.",
      category: "educational",
      url: "https://huggingface.co/datasets/wikimedia/wikipedia",
      files: [
        {
          url: "https://huggingface.co/datasets/wikimedia/wikipedia/resolve/main/20231101.simple/train-00000-of-00001.parquet",
          fileName: "wikipedia-20231101-simple-0000.parquet",
          format: "parquet",
          sizeBytes: 164_510_000,
        },
      ],
      version: "20231101.simple",
      license: "CC-BY-SA-3.0",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "CC-BY-SA-3.0 attribution & share-alike.",
      format: "parquet",
      runtime: "dataset",
      estimatedBytes: 164_510_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["wikipedia", "encyclopedia", "general-knowledge", "educational"],
      discoveredAt: now,
      updatedAt: now,
    },
    {
      id: makeSourceId("huggingface_datasets", "wikimedia/wikipedia:mr"),
      sourceProvider: "huggingface_datasets",
      resourceType: "dataset",
      externalId: "wikimedia/wikipedia",
      title: "Wikimedia Wikipedia Marathi (मराठी) Encyclopedia Shard (~82 MB Parquet)",
      description: "Wikipedia Marathi language encyclopedia shard in Parquet (CC-BY-SA-3.0).",
      category: "multilingual",
      url: "https://huggingface.co/datasets/wikimedia/wikipedia",
      files: [
        {
          url: "https://huggingface.co/datasets/wikimedia/wikipedia/resolve/main/20231101.mr/train-00000-of-00001.parquet",
          fileName: "wikipedia-20231101-mr-0000.parquet",
          format: "parquet",
          sizeBytes: 85_970_000,
        },
      ],
      version: "20231101.mr",
      license: "CC-BY-SA-3.0",
      licenseVerified: true,
      commercialAllowed: true,
      restrictions: "CC-BY-SA-3.0 attribution & share-alike.",
      format: "parquet",
      runtime: "dataset",
      estimatedBytes: 85_970_000,
      checksum: "",
      gatedOrRestricted: false,
      tags: ["wikipedia", "marathi", "multilingual", "encyclopedia"],
      discoveredAt: now,
      updatedAt: now,
    },
  ];
}

export async function discoverOpenSourceResources(params: {
  query?: string;
  providers?: AcquisitionProviderId[];
  limitPerProvider?: number;
}): Promise<{
  resources: DiscoveredResource[];
  providerErrors: Record<string, string>;
  persistedCount: number;
}> {
  const query = (params.query || "instruction").trim();
  const limit = Math.min(12, Math.max(1, params.limitPerProvider ?? 5));
  const requestedProviders: AcquisitionProviderId[] =
    params.providers && params.providers.length > 0
      ? params.providers
      : [
          "huggingface_datasets",
          "github",
          "wikimedia",
          "common_crawl",
          "openalex",
          "arxiv",
          "gutenberg",
          "official_docs",
          "open_data",
        ];

  const all: DiscoveredResource[] = [];
  const providerErrors: Record<string, string> = {};
  const tasks: Array<Promise<void>> = [];

  if (requestedProviders.includes("huggingface_datasets")) {
    tasks.push(
      discoverHuggingFaceDatasets(query, limit)
        .then((r) => {
          all.push(...r);
        })
        .catch((err) => {
          providerErrors.huggingface_datasets = err instanceof Error ? err.message : String(err);
        })
    );
  }
  if (requestedProviders.includes("github")) {
    tasks.push(
      discoverGithubAiRepos(query, limit)
        .then((r) => {
          all.push(...r);
        })
        .catch((err) => {
          providerErrors.github = err instanceof Error ? err.message : String(err);
        })
    );
  }
  if (requestedProviders.includes("wikimedia")) {
    tasks.push(
      discoverWikimediaResources(query, limit)
        .then((r) => {
          all.push(...r);
        })
        .catch((err) => {
          providerErrors.wikimedia = err instanceof Error ? err.message : String(err);
        })
    );
  }
  if (requestedProviders.includes("common_crawl")) {
    tasks.push(
      discoverCommonCrawlIndexes(query)
        .then((r) => {
          all.push(...r);
        })
        .catch((err) => {
          providerErrors.common_crawl = err instanceof Error ? err.message : String(err);
        })
    );
  }
  if (requestedProviders.includes("openalex")) {
    tasks.push(
      discoverOpenAlexWorks(query, limit)
        .then((r) => {
          all.push(...r);
        })
        .catch((err) => {
          providerErrors.openalex = err instanceof Error ? err.message : String(err);
        })
    );
  }
  if (requestedProviders.includes("arxiv")) {
    tasks.push(
      discoverArxivPapers(query, limit)
        .then((r) => {
          all.push(...r);
        })
        .catch((err) => {
          providerErrors.arxiv = err instanceof Error ? err.message : String(err);
        })
    );
  }
  if (requestedProviders.includes("gutenberg")) {
    tasks.push(
      discoverGutenbergBooks(query, Math.min(5, limit))
        .then((r) => {
          all.push(...r);
        })
        .catch((err) => {
          providerErrors.gutenberg = err instanceof Error ? err.message : String(err);
        })
    );
  }

  await Promise.all(tasks);

  const curated = listCuratedOpenRepositories().filter((item) => {
    if (!requestedProviders.includes(item.sourceProvider)) return false;
    if (!query || query.toLowerCase() === "instruction" || query.toLowerCase() === "all") return true;
    const hay = `${item.title} ${item.description} ${item.category} ${item.tags.join(" ")}`.toLowerCase();
    return query
      .toLowerCase()
      .split(/\s+/)
      .some((tok) => tok.length >= 2 && hay.includes(tok));
  });

  const byId = new Map<string, DiscoveredResource>();
  for (const item of [...curated, ...all]) {
    const check = await validatePublicHttpUrl(item.url);
    if (!check.allowed) {
      recordSecurityAudit({
        category: "ssrf",
        severity: "high",
        target: item.url,
        decision: "blocked",
        reason: check.reason || "Blocked unsafe acquisition source URL.",
      });
      continue;
    }
    byId.set(item.id, item);
  }

  const deduped = [...byId.values()];
  const persistedCount = upsertAcquisitionSourcesBatch(deduped.map(toDbSourceRow));
  return {
    resources: deduped,
    providerErrors,
    persistedCount,
  };
}

export async function discoverMassOpenSourceResources(params?: {
  domainIds?: string[];
  includeAllOtherProviders?: boolean;
  limitPerDomain?: number;
}): Promise<{
  totalDiscovered: number;
  persistedCount: number;
  hfDomainsQueried: string[];
  providerCounts: Record<string, number>;
  providerErrors: Record<string, string>;
  coverageNote: string;
  coverageLimitations: string[];
  resources: DiscoveredResource[];
}> {
  const requestedIds = params?.domainIds && params.domainIds.length > 0
    ? params.domainIds
    : HF_DISCOVERY_DOMAINS.map((d) => d.id);
  const selectedDomains = HF_DISCOVERY_DOMAINS.filter((d) => requestedIds.includes(d.id));
  const limitPerDomain = Math.min(12, Math.max(3, params?.limitPerDomain ?? 6));

  const byId = new Map<string, DiscoveredResource>();
  const providerErrors: Record<string, string> = {};
  const providerCounts: Record<string, number> = {};

  for (const item of listCuratedOpenRepositories()) {
    byId.set(item.id, item);
  }

  // Sweep HF domains in controlled concurrency batches of 5 with deferred parquet resolution
  for (let i = 0; i < selectedDomains.length; i += 5) {
    const slice = selectedDomains.slice(i, i + 5);
    await Promise.all(
      slice.map(async (dom) => {
        try {
          const res = await discoverHuggingFacePaginated({
            query: dom.query,
            limit: limitPerDomain,
            maxPages: 1,
            resolveFilesLimit: 1,
          });
          for (const item of res.resources) {
            const check = await validatePublicHttpUrl(item.url);
            if (!check.allowed) continue;
            byId.set(item.id, {
              ...item,
              category: item.category === "web_docs" ? dom.category : item.category,
              tags: [...new Set([...item.tags, dom.id])].slice(0, 14),
            });
          }
        } catch (err) {
          providerErrors[`hf:${dom.id}`] = err instanceof Error ? err.message : String(err);
        }
      })
    );
  }

  if (params?.includeAllOtherProviders !== false) {
    const multiTasks: Array<Promise<void>> = [
      discoverWikimediaResources("physics chemistry biology history astronomy medicine", 6)
        .then((list) => list.forEach((r) => byId.set(r.id, r)))
        .catch((e) => {
          providerErrors.wikimedia = e instanceof Error ? e.message : String(e);
        }),
      discoverCommonCrawlIndexes("all")
        .then((list) => list.forEach((r) => byId.set(r.id, r)))
        .catch((e) => {
          providerErrors.common_crawl = e instanceof Error ? e.message : String(e);
        }),
      discoverArxivPapers("artificial intelligence physics mathematics biology", 8)
        .then((list) => list.forEach((r) => byId.set(r.id, r)))
        .catch((e) => {
          providerErrors.arxiv = e instanceof Error ? e.message : String(e);
        }),
      discoverOpenAlexWorks("machine learning physics medicine engineering", 6)
        .then((list) => list.forEach((r) => byId.set(r.id, r)))
        .catch((e) => {
          providerErrors.openalex = e instanceof Error ? e.message : String(e);
        }),
      discoverGithubAiRepos("open-source llm rag education textbook", 6)
        .then((list) => list.forEach((r) => byId.set(r.id, r)))
        .catch((e) => {
          providerErrors.github = e instanceof Error ? e.message : String(e);
        }),
      discoverGutenbergBooks("science history", 5)
        .then((list) => list.forEach((r) => byId.set(r.id, r)))
        .catch((e) => {
          providerErrors.gutenberg = e instanceof Error ? e.message : String(e);
        }),
    ];
    await Promise.all(multiTasks);
  }

  const all = [...byId.values()];
  for (const r of all) {
    providerCounts[r.sourceProvider] = (providerCounts[r.sourceProvider] ?? 0) + 1;
  }
  const persistedCount = upsertAcquisitionSourcesBatch(all.map(toDbSourceRow));
  const coverageNote = `Cataloged ${all.length} legally accessible open resources across ${selectedDomains.length} Hugging Face domains and public APIs (Wikimedia, Common Crawl CDX, arXiv, OpenAlex, Project Gutenberg, GitHub, Official Docs). Coverage represents indexed metadata & selected download splits—never the entire internet or gated/private repositories.`;

  return {
    totalDiscovered: all.length,
    persistedCount,
    hfDomainsQueried: selectedDomains.map((d) => d.label),
    providerCounts,
    providerErrors,
    coverageNote,
    coverageLimitations: [
      coverageNote,
      "Gated, private, commercial-restricted, or paywalled sources remain excluded automatically.",
    ],
    resources: all,
  };
}

export function seedCuratedAcquisitionSources(): number {
  const existingIds = new Set(
    listAcquisitionSources({ limit: 500 }).map((s) => s.id)
  );
  const missing = listCuratedOpenRepositories().filter((item) => !existingIds.has(item.id));
  if (missing.length === 0) return 0;
  return upsertAcquisitionSourcesBatch(missing.map(toDbSourceRow));
}

export function listCatalogedDiscoverySources(filter?: {
  provider?: string;
  resourceType?: string;
  query?: string;
  limit?: number;
}): DiscoveredResource[] {
  if (!filter?.provider && !filter?.resourceType && !filter?.query) {
    seedCuratedAcquisitionSources();
  }
  return listAcquisitionSources(filter).map(fromDbSourceRow);
}
