import crypto from "node:crypto";

export interface StructuredKnowledgeInput {
  id: string;
  title: string;
  domain: string;
  level: "basic" | "intermediate" | "advanced";
  sourceKind: "book" | "paper" | "documentation" | "course" | "dataset" | "web" | "code" | "experiment";
  explanation: string;
  concepts: string[];
  example: string;
  application: string;
  related: string[];
  mistakes: string;
  safety?: string;
  license?: string;
  provenance?: string;
  tags: string[];
  language?: string;
}

export interface CompiledKnowledgeEntry {
  id: string;
  title: string;
  domain: string;
  sourceKind: "book" | "paper" | "documentation" | "course" | "dataset" | "web" | "code" | "experiment";
  level: "basic" | "intermediate" | "advanced";
  content: string;
  citation: string;
  language: string;
  contentType: string;
  tags: string[];
  contentHash: string;
  version: number;
  verified: boolean;
  license: string;
  history: Array<{
    version: number;
    content: string;
    citation: string;
    updatedAt: number;
  }>;
  createdAt: number;
  updatedAt: number;
}

const DEFAULT_TIMESTAMP = 1766200000000;
const DEFAULT_LICENSE = "AETHER Original Clean-Room Knowledge (Commercial Rights Owned)";

function makeHash(title: string, content: string): string {
  return crypto
    .createHash("sha256")
    .update(`${title.trim().toLowerCase()}::${content.trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 24);
}

export function buildKnowledgeEntry(input: StructuredKnowledgeInput): CompiledKnowledgeEntry {
  const parts: string[] = [
    input.explanation.trim(),
    `Key Concepts: ${input.concepts.join("; ")}.`,
    `Example: ${input.example.trim()}`,
    `Practical Application: ${input.application.trim()}`,
    `Related Topics: ${input.related.join(", ")}.`,
    `Common Mistakes: ${input.mistakes.trim()}`,
  ];
  if (input.safety && input.safety.trim()) {
    parts.push(`Safety & Scope Note: ${input.safety.trim()}`);
  }
  const license = input.license || DEFAULT_LICENSE;
  const provenance =
    input.provenance ||
    `AETHER Original Clean-Room Library · ${input.domain} · License: ${license}`;
  parts.push(`Provenance & License: ${provenance}`);

  const content = parts.join(" ");
  return {
    id: input.id,
    title: input.title.trim(),
    domain: input.domain,
    sourceKind: input.sourceKind,
    level: input.level,
    content,
    citation: provenance,
    language: input.language || "en",
    contentType: "structured_reference",
    tags: [...new Set(input.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))],
    contentHash: makeHash(input.title, content),
    version: 1,
    verified: true,
    license,
    history: [
      {
        version: 1,
        content,
        citation: provenance,
        updatedAt: DEFAULT_TIMESTAMP,
      },
    ],
    createdAt: DEFAULT_TIMESTAMP,
    updatedAt: DEFAULT_TIMESTAMP,
  };
}
