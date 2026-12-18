import {
  clearAcquisitionCatalogEntries,
  type DbAcquisitionSourceRow,
  listAcquisitionSources,
} from "./database.ts";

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

const PERMISSIVE_LICENSE_MAP: Array<{
  re: RegExp;
  name: string;
  restrictions: string;
  allowed: boolean;
  commercial: boolean;
  blockReason?: string;
}> = [
  {
    re: /^(aether[- ]?proprietary|aether[- ]?original|original|owner[- ]?supplied|internal|cc0-1\.0|cc0|unlicense|0bsd|public[- ]?domain|pd)$/i,
    name: "AETHER Original / CC0-1.0",
    restrictions: "Commercial rights owned / zero third-party license obligation.",
    allowed: true,
    commercial: true,
  },
  {
    re: /^(mit|spdx:mit)$/i,
    name: "MIT",
    restrictions: "Third-party MIT notice & copyright retention required.",
    allowed: true,
    commercial: true,
  },
  {
    re: /^(apache-2\.0|apache2|apache 2\.0)$/i,
    name: "Apache-2.0",
    restrictions: "Third-party Apache-2.0 notice, license & change notice required.",
    allowed: true,
    commercial: true,
  },
  {
    re: /^bsd-3-clause$/i,
    name: "BSD-3-Clause",
    restrictions: "Third-party BSD-3-Clause copyright notice required.",
    allowed: true,
    commercial: true,
  },
  {
    re: /^bsd-2-clause$/i,
    name: "BSD-2-Clause",
    restrictions: "Third-party BSD-2-Clause copyright notice required.",
    allowed: true,
    commercial: true,
  },
  {
    re: /^cc-by-4\.0$/i,
    name: "CC-BY-4.0",
    restrictions: "Third-party CC-BY-4.0 attribution required on distributed copies.",
    allowed: true,
    commercial: true,
  },
  {
    re: /^cc-by-3\.0$/i,
    name: "CC-BY-3.0",
    restrictions: "Third-party CC-BY-3.0 attribution required on distributed copies.",
    allowed: true,
    commercial: true,
  },
  {
    re: /^cc-by-sa/i,
    name: "CC-BY-SA",
    restrictions: "ShareAlike copyleft obligation applies to derivative works.",
    allowed: false,
    commercial: false,
    blockReason: "Blocked by AETHER commercial cleanup policy: CC-BY-SA ShareAlike copyleft obligations apply.",
  },
  {
    re: /^cc-by-nc/i,
    name: "CC-BY-NC",
    restrictions: "Non-commercial restriction prohibits commercial distribution.",
    allowed: false,
    commercial: false,
    blockReason: "Blocked by AETHER commercial cleanup policy: Non-Commercial (CC-BY-NC) prohibits commercial use.",
  },
  {
    re: /^odbl|odc-by|pddl/i,
    name: "ODC / ODbL",
    restrictions: "Open Data Commons share-alike/attribution obligations apply.",
    allowed: false,
    commercial: false,
    blockReason: "Blocked by AETHER commercial cleanup policy: Open Data Commons obligations apply.",
  },
  {
    re: /^(gpl|lgpl|agpl|mpl)/i,
    name: "Copyleft OSS",
    restrictions: "Copyleft source disclosure rules apply.",
    allowed: false,
    commercial: false,
    blockReason: "Blocked by AETHER commercial cleanup policy: Copyleft license imposes redistribution obligations.",
  },
  {
    re: /llama.*community|qwen|gemma|openrail/i,
    name: "Third-Party Model Community License",
    restrictions: "Upstream model license & acceptable-use obligations apply.",
    allowed: false,
    commercial: false,
    blockReason: "Blocked by AETHER commercial cleanup policy: Third-party model community license obligations apply.",
  },
  {
    re: /^arxiv\.org\/licenses\/nonexclusive/i,
    name: "arXiv Non-Exclusive License",
    restrictions: "Author retains copyright; not cleared for commercial dataset redistribution.",
    allowed: false,
    commercial: false,
    blockReason: "Blocked by AETHER commercial cleanup policy: arXiv third-party copyright applies.",
  },
  {
    re: /^project gutenberg/i,
    name: "Project Gutenberg",
    restrictions: "Project Gutenberg trademark/redistribution terms apply.",
    allowed: false,
    commercial: false,
    blockReason: "Blocked by AETHER commercial cleanup policy: Project Gutenberg third-party terms apply.",
  },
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
      allowed: false,
      verified: false,
      commercialAllowed: false,
      normalizedLicense: raw || "unverified",
      restrictions: "Unverified upstream license rejected under AETHER commercial license cleanup policy.",
      blockReason: "Excluded automatically: unverified or unknown license.",
    };
  }

  for (const bad of PROHIBITED_LICENSE_PATTERNS) {
    if (bad.test(raw)) {
      return {
        allowed: false,
        verified: false,
        commercialAllowed: false,
        normalizedLicense: raw,
        restrictions: "Prohibited or third-party proprietary license.",
        blockReason: `License "${raw}" is restricted/proprietary and excluded.`,
      };
    }
  }

  for (const entry of PERMISSIVE_LICENSE_MAP) {
    if (entry.re.test(raw)) {
      return {
        allowed: entry.allowed,
        verified: entry.allowed,
        commercialAllowed: entry.commercial,
        normalizedLicense: entry.name,
        restrictions: entry.restrictions,
        blockReason: entry.blockReason,
      };
    }
  }

  const isRestricted = /\b(nc|non[- ]?commercial|research[- ]?only|sa|share[- ]?alike|gpl|agpl|lgpl)\b/i.test(raw);
  return {
    allowed: !isRestricted,
    verified: !isRestricted,
    commercialAllowed: !isRestricted,
    normalizedLicense: raw.slice(0, 64),
    restrictions: isRestricted
      ? "Commercial restriction or copyleft share-alike present."
      : "Verify commercial clearance and notice requirements.",
    blockReason: isRestricted ? `License "${raw}" imposes non-commercial or copyleft restrictions.` : undefined,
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

export interface HuggingFaceDomainSpec {
  id: string;
  label: string;
  query: string;
  category: TrainingDatasetCategory;
}

export const HF_DISCOVERY_DOMAINS: HuggingFaceDomainSpec[] = [];

export function listCuratedOpenRepositories(): DiscoveredResource[] {
  return [];
}

export async function discoverOpenSourceResources(_params: {
  query?: string;
  providers?: AcquisitionProviderId[];
  limitPerProvider?: number;
}): Promise<{
  resources: DiscoveredResource[];
  providerErrors: Record<string, string>;
  persistedCount: number;
}> {
  seedCuratedAcquisitionSources();
  return {
    resources: [],
    providerErrors: {
      policy:
        "Third-party open-source dataset discovery (Hugging Face, Wikimedia, Common Crawl, arXiv, Gutenberg, GitHub) was disabled during AETHER commercial license cleanup. Upload or point to your own commercial-clean datasets.",
    },
    persistedCount: 0,
  };
}

export async function discoverMassOpenSourceResources(_params?: {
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
  seedCuratedAcquisitionSources();
  const coverageNote =
    "Third-party open-source dataset scraping was disabled during AETHER commercial license cleanup. Only user-supplied or AETHER-authored datasets are permitted.";
  return {
    totalDiscovered: 0,
    persistedCount: 0,
    hfDomainsQueried: [],
    providerCounts: {},
    providerErrors: { policy: coverageNote },
    coverageNote,
    coverageLimitations: [coverageNote],
    resources: [],
  };
}

export function seedCuratedAcquisitionSources(): number {
  try {
    clearAcquisitionCatalogEntries();
  } catch {
    // Ignore if DB not initialized
  }
  return 0;
}

export function listCatalogedDiscoverySources(filter?: {
  provider?: string;
  resourceType?: string;
  query?: string;
  limit?: number;
}): DiscoveredResource[] {
  return listAcquisitionSources(filter).map(fromDbSourceRow);
}
