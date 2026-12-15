import fs from "node:fs";
import path from "node:path";

export type KnowledgeNodeType =
  | "concept"
  | "entity"
  | "document"
  | "project"
  | "memory"
  | "research";

export type KnowledgeEdgeRelation =
  | "uses"
  | "depends_on"
  | "supports"
  | "contradicts"
  | "part_of"
  | "created_by";

export interface KnowledgeGraphNode {
  id: string;
  label: string;
  type: KnowledgeNodeType;
  summary: string;
  provenance: string;
  reliabilityScore: number; // 0-100
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export interface KnowledgeGraphEdge {
  id: string;
  sourceId: string;
  targetId: string;
  relation: KnowledgeEdgeRelation;
  evidence: string;
  confidence: number; // 0-1
  createdAt: number;
}

interface KnowledgeGraphStore {
  nodes: KnowledgeGraphNode[];
  edges: KnowledgeGraphEdge[];
}

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const KG_FILE = path.join(DATA_DIR, "knowledge-graph.json");

function createBaselineGraph(): KnowledgeGraphStore {
  const now = Date.now();
  const nodes: KnowledgeGraphNode[] = [
    {
      id: "kg-aether",
      label: "AETHER CORE",
      type: "concept",
      summary: "Central Unified Personal AI Brain & Orchestration Engine.",
      provenance: "AETHER System Architecture",
      reliabilityScore: 98,
      tags: ["core", "orchestration", "brain"],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "kg-aeris",
      label: "AERIS Companion",
      type: "entity",
      summary: "Interactive 3D & Voice Interface Embodiment of AETHER.",
      provenance: "AETHER Identity Spec",
      reliabilityScore: 98,
      tags: ["3d", "voice", "companion"],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "kg-memory",
      label: "10-Layer Memory",
      type: "memory",
      summary: "Persistent semantic, episodic, procedural & project memory engine.",
      provenance: "Memory Architecture",
      reliabilityScore: 96,
      tags: ["vector", "memory", "persistence"],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "kg-ide",
      label: "MASTER IDE 1.0",
      type: "project",
      summary: "Sandboxed code editor, Coding Agent & live runtime verification.",
      provenance: "IDE Module",
      reliabilityScore: 95,
      tags: ["code", "sandbox", "testing"],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "kg-safety",
      label: "Safety Guardian",
      type: "concept",
      summary: "Permission gates, SSRF protection, prompt injection scan & emergency stop.",
      provenance: "Security Architecture",
      reliabilityScore: 99,
      tags: ["security", "auth", "privacy"],
      createdAt: now,
      updatedAt: now,
    },
  ];

  const edges: KnowledgeGraphEdge[] = [
    {
      id: "kge-1",
      sourceId: "kg-aeris",
      targetId: "kg-aether",
      relation: "part_of",
      evidence: "One Intelligence, Multiple Forms",
      confidence: 0.99,
      createdAt: now,
    },
    {
      id: "kge-2",
      sourceId: "kg-aether",
      targetId: "kg-memory",
      relation: "uses",
      evidence: "Retrieves relevant persistent context across conversations",
      confidence: 0.97,
      createdAt: now,
    },
    {
      id: "kge-3",
      sourceId: "kg-ide",
      targetId: "kg-safety",
      relation: "depends_on",
      evidence: "Sandboxed inside .aether-projects/ with path confinement",
      confidence: 0.99,
      createdAt: now,
    },
  ];

  return { nodes, edges };
}

let graphStore: KnowledgeGraphStore = (() => {
  try {
    if (fs.existsSync(KG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(KG_FILE, "utf8")) as Partial<KnowledgeGraphStore>;
      if (Array.isArray(parsed.nodes) && Array.isArray(parsed.edges)) {
        return { nodes: parsed.nodes.slice(0, 300), edges: parsed.edges.slice(0, 600) };
      }
    }
  } catch {
    // ignore
  }
  return createBaselineGraph();
})();

function saveGraph(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(KG_FILE, JSON.stringify(graphStore, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // non-fatal
  }
}

export function getKnowledgeGraphSnapshot(query?: string): {
  nodes: KnowledgeGraphNode[];
  edges: KnowledgeGraphEdge[];
  contradictions: Array<{
    edgeId: string;
    sourceLabel: string;
    targetLabel: string;
    evidence: string;
  }>;
  stats: { nodeCount: number; edgeCount: number; contradictionCount: number };
} {
  const q = String(query || "").trim().toLowerCase();
  const nodes = q
    ? graphStore.nodes.filter(
        (n) =>
          n.label.toLowerCase().includes(q) ||
          n.summary.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q))
      )
    : [...graphStore.nodes];

  const nodeIds = new Set(nodes.map((n) => n.id));
  const edges = q
    ? graphStore.edges.filter((e) => nodeIds.has(e.sourceId) || nodeIds.has(e.targetId))
    : [...graphStore.edges];

  const nodeMap = new Map(graphStore.nodes.map((n) => [n.id, n]));
  const contradictions = graphStore.edges
    .filter((e) => e.relation === "contradicts")
    .map((e) => ({
      edgeId: e.id,
      sourceLabel: nodeMap.get(e.sourceId)?.label ?? e.sourceId,
      targetLabel: nodeMap.get(e.targetId)?.label ?? e.targetId,
      evidence: e.evidence,
    }));

  return {
    nodes,
    edges,
    contradictions,
    stats: {
      nodeCount: graphStore.nodes.length,
      edgeCount: graphStore.edges.length,
      contradictionCount: contradictions.length,
    },
  };
}

export function upsertKnowledgeNode(params: {
  label: string;
  type?: KnowledgeNodeType;
  summary?: string;
  provenance?: string;
  reliabilityScore?: number;
  tags?: string[];
}): KnowledgeGraphNode {
  const label = String(params.label || "").trim().slice(0, 80);
  if (!label) throw new Error("Node label is required.");
  const now = Date.now();
  const existing = graphStore.nodes.find(
    (n) => n.label.toLowerCase() === label.toLowerCase()
  );
  if (existing) {
    if (params.summary) existing.summary = params.summary.slice(0, 400);
    if (params.provenance) existing.provenance = params.provenance.slice(0, 140);
    if (typeof params.reliabilityScore === "number") {
      existing.reliabilityScore = Math.max(0, Math.min(100, Math.round(params.reliabilityScore)));
    }
    if (Array.isArray(params.tags) && params.tags.length > 0) {
      existing.tags = Array.from(new Set([...existing.tags, ...params.tags])).slice(0, 12);
    }
    existing.updatedAt = now;
    saveGraph();
    return existing;
  }

  const node: KnowledgeGraphNode = {
    id: `kg-${now}-${Math.random().toString(36).slice(2, 6)}`,
    label,
    type: params.type ?? "concept",
    summary: String(params.summary || label).slice(0, 400),
    provenance: String(params.provenance || "User Knowledge Input").slice(0, 140),
    reliabilityScore: Math.max(0, Math.min(100, Math.round(params.reliabilityScore ?? 80))),
    tags: Array.isArray(params.tags) ? params.tags.slice(0, 12) : [],
    createdAt: now,
    updatedAt: now,
  };
  graphStore.nodes.unshift(node);
  if (graphStore.nodes.length > 300) graphStore.nodes.length = 300;
  saveGraph();
  return node;
}

export function addKnowledgeEdge(params: {
  sourceId?: string;
  sourceLabel?: string;
  targetId?: string;
  targetLabel?: string;
  relation: KnowledgeEdgeRelation;
  evidence?: string;
  confidence?: number;
}): KnowledgeGraphEdge {
  const source =
    (params.sourceId && graphStore.nodes.find((n) => n.id === params.sourceId)) ||
    (params.sourceLabel
      ? upsertKnowledgeNode({ label: params.sourceLabel })
      : null);
  const target =
    (params.targetId && graphStore.nodes.find((n) => n.id === params.targetId)) ||
    (params.targetLabel
      ? upsertKnowledgeNode({ label: params.targetLabel })
      : null);

  if (!source || !target) {
    throw new Error("Both source and target nodes are required.");
  }

  const edge: KnowledgeGraphEdge = {
    id: `kge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sourceId: source.id,
    targetId: target.id,
    relation: params.relation,
    evidence: String(params.evidence || `${source.label} ${params.relation} ${target.label}`).slice(0, 240),
    confidence: Math.max(0, Math.min(1, Number(params.confidence ?? 0.85))),
    createdAt: Date.now(),
  };

  graphStore.edges.unshift(edge);
  if (graphStore.edges.length > 600) graphStore.edges.length = 600;
  saveGraph();
  return edge;
}

export function extractKnowledgeFromText(params: {
  text: string;
  provenance?: string;
  type?: KnowledgeNodeType;
}): { addedNodes: KnowledgeGraphNode[]; addedEdges: KnowledgeGraphEdge[] } {
  const raw = String(params.text || "").trim();
  if (!raw) throw new Error("Input text is required for extraction.");

  const addedNodes: KnowledgeGraphNode[] = [];
  const addedEdges: KnowledgeGraphEdge[] = [];

  // Extract explicit capitalized phrases or key relation triples cleanly
  const triplePatterns: Array<{ re: RegExp; relation: KnowledgeEdgeRelation }> = [
    { re: /([A-Z][A-Za-z0-9 _-]{2,32})\s+(?:uses|utilizes)\s+([A-Z][A-Za-z0-9 _-]{2,32})/g, relation: "uses" },
    { re: /([A-Z][A-Za-z0-9 _-]{2,32})\s+(?:depends on|requires)\s+([A-Z][A-Za-z0-9 _-]{2,32})/g, relation: "depends_on" },
    { re: /([A-Z][A-Za-z0-9 _-]{2,32})\s+(?:supports|confirms)\s+([A-Z][A-Za-z0-9 _-]{2,32})/g, relation: "supports" },
    { re: /([A-Z][A-Za-z0-9 _-]{2,32})\s+(?:contradicts|conflicts with)\s+([A-Z][A-Za-z0-9 _-]{2,32})/g, relation: "contradicts" },
    { re: /([A-Z][A-Za-z0-9 _-]{2,32})\s+(?:is part of|belongs to)\s+([A-Z][A-Za-z0-9 _-]{2,32})/g, relation: "part_of" },
  ];

  for (const pat of triplePatterns) {
    let m: RegExpExecArray | null;
    while ((m = pat.re.exec(raw)) !== null && addedEdges.length < 12) {
      const sNode = upsertKnowledgeNode({
        label: m[1].trim(),
        type: params.type ?? "concept",
        provenance: params.provenance || "Text Extractor",
      });
      const tNode = upsertKnowledgeNode({
        label: m[2].trim(),
        type: params.type ?? "concept",
        provenance: params.provenance || "Text Extractor",
      });
      addedNodes.push(sNode, tNode);
      addedEdges.push(
        addKnowledgeEdge({
          sourceId: sNode.id,
          targetId: tNode.id,
          relation: pat.relation,
          evidence: m[0],
        })
      );
    }
  }

  // Also ensure top entities become nodes if no triples matched
  if (addedNodes.length === 0) {
    const candidates = Array.from(new Set(raw.match(/\b[A-Z][A-Za-z0-9_-]{3,28}\b/g) ?? [])).slice(0, 6);
    for (const label of candidates) {
      addedNodes.push(
        upsertKnowledgeNode({
          label,
          type: params.type ?? "entity",
          summary: raw.slice(0, 240),
          provenance: params.provenance || "Text Extractor",
        })
      );
    }
  }

  return { addedNodes, addedEdges };
}

export function deleteKnowledgeNode(nodeId: string): void {
  graphStore.nodes = graphStore.nodes.filter((n) => n.id !== nodeId);
  graphStore.edges = graphStore.edges.filter((e) => e.sourceId !== nodeId && e.targetId !== nodeId);
  saveGraph();
}
