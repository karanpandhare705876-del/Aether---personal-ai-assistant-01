import { AI_ML_KNOWLEDGE } from "./aiMl.ts";
import { CAREER_HEALTH_KNOWLEDGE } from "./careerHealth.ts";
import { DEEP_COMPENDIUM_KNOWLEDGE } from "./deepReferenceCompendium.ts";
import { DEEP_MULTILINGUAL_QA_KNOWLEDGE } from "./deepReferenceMultilingualAndQA.ts";
import { DEEP_HUMANITIES_LANGUAGES_KNOWLEDGE } from "./deepReferenceHumanitiesLanguages.ts";
import { DEEP_SCIENCE_FINANCE_KNOWLEDGE } from "./deepReferenceScienceFinance.ts";
import { DEEP_TECH_KNOWLEDGE } from "./deepReferenceTech.ts";
import { FINANCE_TRADING_KNOWLEDGE } from "./financeTrading.ts";
import { HARDWARE_CLOUD_DESIGN_KNOWLEDGE } from "./hardwareCloudDesign.ts";
import { LANGUAGES_STUDY_KNOWLEDGE } from "./languagesStudy.ts";
import { MATH_SCIENCE_KNOWLEDGE } from "./mathScience.ts";
import { PRODUCTIVITY_WORLD_KNOWLEDGE } from "./productivityWorld.ts";
import { PROGRAMMING_WEB_KNOWLEDGE } from "./programmingWeb.ts";
import { SECURITY_LINUX_KNOWLEDGE } from "./securityLinux.ts";
import { SYSTEMS_DEVOPS_KNOWLEDGE } from "./systemsDevops.ts";
import type { CompiledKnowledgeEntry } from "./types.ts";

const RAW_LIBRARY: CompiledKnowledgeEntry[] = [
  ...AI_ML_KNOWLEDGE,
  ...PROGRAMMING_WEB_KNOWLEDGE,
  ...SYSTEMS_DEVOPS_KNOWLEDGE,
  ...MATH_SCIENCE_KNOWLEDGE,
  ...SECURITY_LINUX_KNOWLEDGE,
  ...FINANCE_TRADING_KNOWLEDGE,
  ...LANGUAGES_STUDY_KNOWLEDGE,
  ...PRODUCTIVITY_WORLD_KNOWLEDGE,
  ...CAREER_HEALTH_KNOWLEDGE,
  ...HARDWARE_CLOUD_DESIGN_KNOWLEDGE,
  ...DEEP_TECH_KNOWLEDGE,
  ...DEEP_SCIENCE_FINANCE_KNOWLEDGE,
  ...DEEP_HUMANITIES_LANGUAGES_KNOWLEDGE,
  ...DEEP_COMPENDIUM_KNOWLEDGE,
  ...DEEP_MULTILINGUAL_QA_KNOWLEDGE,
];

// Deterministic deduplication by id and contentHash
const seenIds = new Set<string>();
const seenHashes = new Set<string>();
export const EXPANDED_KNOWLEDGE_LIBRARY: CompiledKnowledgeEntry[] = [];
for (const item of RAW_LIBRARY) {
  if (seenIds.has(item.id) || seenHashes.has(item.contentHash)) continue;
  seenIds.add(item.id);
  seenHashes.add(item.contentHash);
  EXPANDED_KNOWLEDGE_LIBRARY.push(item);
}

export function getKnowledgeLibraryDomains(): string[] {
  return [...new Set(EXPANDED_KNOWLEDGE_LIBRARY.map((e) => e.domain))];
}

export type { CompiledKnowledgeEntry } from "./types.ts";
