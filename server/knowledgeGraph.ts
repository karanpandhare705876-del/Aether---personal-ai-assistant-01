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
  | "created_by"
  | "causes"
  | "is_a"
  | "related_to";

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

  // Extract explicit capitalized phrases and natural causal/structural triples cleanly
  const triplePatterns: Array<{ re: RegExp; relation: KnowledgeEdgeRelation }> = [
    { re: /([A-Z][A-Za-z0-9 _-]{2,32})\s+(?:uses|utilizes)\s+([A-Z][A-Za-z0-9 _-]{2,32})/g, relation: "uses" },
    { re: /([A-Z][A-Za-z0-9 _-]{2,32})\s+(?:depends on|requires)\s+([A-Z][A-Za-z0-9 _-]{2,32})/g, relation: "depends_on" },
    { re: /([A-Z][A-Za-z0-9 _-]{2,32})\s+(?:supports|confirms)\s+([A-Z][A-Za-z0-9 _-]{2,32})/g, relation: "supports" },
    { re: /([A-Z][A-Za-z0-9 _-]{2,32})\s+(?:contradicts|conflicts with)\s+([A-Z][A-Za-z0-9 _-]{2,32})/g, relation: "contradicts" },
    { re: /([A-Z][A-Za-z0-9 _-]{2,32})\s+(?:is part of|belongs to)\s+([A-Z][A-Za-z0-9 _-]{2,32})/g, relation: "part_of" },
    { re: /\b([A-Za-z][A-Za-z0-9 _-]{2,30})\s+(?:causes|leads to|results in|triggers)\s+([A-Za-z][A-Za-z0-9 _-]{2,30})\b/gi, relation: "causes" },
    { re: /\b([A-Z][A-Za-z0-9 _-]{2,28})\s+is\s+(?:a|an)\s+([A-Za-z][A-Za-z0-9 _-]{2,28})\b/g, relation: "is_a" },
  ];

  const sanitizeEndpoint = (s: string): string =>
    s
      .replace(/^(?:the|a|an)\s+/i, "")
      .replace(/[.,;:!?]+$/, "")
      .trim()
      .slice(0, 60);

  for (const pat of triplePatterns) {
    let m: RegExpExecArray | null;
    while ((m = pat.re.exec(raw)) !== null && addedEdges.length < 12) {
      const sLabel = sanitizeEndpoint(m[1]);
      const tLabel = sanitizeEndpoint(m[2]);
      if (sLabel.length < 2 || tLabel.length < 2 || sLabel.toLowerCase() === tLabel.toLowerCase()) continue;
      const sNode = upsertKnowledgeNode({
        label: sLabel,
        type: params.type ?? "concept",
        provenance: params.provenance || "Text Extractor",
      });
      const tNode = upsertKnowledgeNode({
        label: tLabel,
        type: params.type ?? "concept",
        provenance: params.provenance || "Text Extractor",
      });
      addedNodes.push(sNode, tNode);
      addedEdges.push(
        addKnowledgeEdge({
          sourceId: sNode.id,
          targetId: tNode.id,
          relation: pat.relation,
          evidence: m[0].slice(0, 220),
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

export interface KnowledgeGraphQueryMatch {
  node: KnowledgeGraphNode;
  score: number;
  hopDistance: number;
}

export interface KnowledgeGraphQueryContext {
  matchedNodes: KnowledgeGraphQueryMatch[];
  paths: string[];
  contradictions: Array<{
    edgeId: string;
    sourceLabel: string;
    targetLabel: string;
    evidence: string;
  }>;
  causalChains: string[];
}

const KG_STOPWORDS = new Set([
  "the", "is", "are", "was", "were", "what", "who", "when", "where", "why", "how",
  "and", "or", "for", "from", "with", "about", "does", "explain", "kya", "hai", "kaise",
]);

export function queryKnowledgeGraphContext(params: {
  query: string;
  maxHops?: number;
  limit?: number;
}): KnowledgeGraphQueryContext {
  const maxHops = Math.max(1, Math.min(3, params.maxHops ?? 2));
  const limit = Math.max(1, Math.min(12, params.limit ?? 6));
  const tokens = Array.from(
    new Set(
      String(params.query || "")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}_-]+/gu, " ")
        .split(/\s+/)
        .filter((t) => t.length >= 2 && !KG_STOPWORDS.has(t))
    )
  );

  if (tokens.length === 0 || graphStore.nodes.length === 0) {
    return { matchedNodes: [], paths: [], contradictions: [], causalChains: [] };
  }

  const nodeMap = new Map(graphStore.nodes.map((n) => [n.id, n]));
  const seedScores = new Map<string, number>();

  for (const node of graphStore.nodes) {
    const labelLower = node.label.toLowerCase();
    const hay = `${labelLower} ${node.summary.toLowerCase()} ${node.tags.join(" ").toLowerCase()}`;
    let hits = 0;
    let labelExactHits = 0;
    for (const tok of tokens) {
      if (labelLower.includes(tok)) {
        labelExactHits += 1;
        hits += 1;
      } else if (hay.includes(tok)) {
        hits += 1;
      }
    }
    if (hits > 0) {
      const score = Number(
        Math.min(1, (hits / Math.min(tokens.length, 4)) * 0.65 + (labelExactHits > 0 ? 0.25 : 0) + (node.reliabilityScore / 100) * 0.1).toFixed(3)
      );
      seedScores.set(node.id, score);
    }
  }

  const seeds = [...seedScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit);

  if (seeds.length === 0) {
    return { matchedNodes: [], paths: [], contradictions: [], causalChains: [] };
  }

  // Adjacency list for undirected multi-hop BFS traversal with edge labels
  const adj = new Map<string, Array<{ neighborId: string; edge: KnowledgeGraphEdge; forward: boolean }>>();
  for (const edge of graphStore.edges) {
    if (!adj.has(edge.sourceId)) adj.set(edge.sourceId, []);
    if (!adj.has(edge.targetId)) adj.set(edge.targetId, []);
    adj.get(edge.sourceId)!.push({ neighborId: edge.targetId, edge, forward: true });
    adj.get(edge.targetId)!.push({ neighborId: edge.sourceId, edge, forward: false });
  }

  const visitedDist = new Map<string, number>();
  const bestNodeScore = new Map<string, number>();
  const queue: Array<{ id: string; hop: number; pathStr: string; score: number }> = [];

  for (const [id, score] of seeds) {
    const node = nodeMap.get(id);
    if (!node) continue;
    visitedDist.set(id, 0);
    bestNodeScore.set(id, score);
    queue.push({ id, hop: 0, pathStr: node.label, score });
  }

  const paths: string[] = [];
  const causalChains: string[] = [];
  const touchedEdgeIds = new Set<string>();

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr.hop >= maxHops) continue;
    const neighbors = adj.get(curr.id) ?? [];
    for (const nb of neighbors) {
      const targetNode = nodeMap.get(nb.neighborId);
      if (!targetNode) continue;
      touchedEdgeIds.add(nb.edge.id);

      const relText = nb.forward ? `--[${nb.edge.relation}]-->` : `<--[${nb.edge.relation}]--`;
      const nextPath = `${curr.pathStr} ${relText} ${targetNode.label}`;
      if (paths.length < 10) paths.push(`${nextPath}${nb.edge.evidence ? ` (${nb.edge.evidence})` : ""}`);

      if (nb.edge.relation === "causes" || nb.edge.relation === "depends_on") {
        if (causalChains.length < 6) causalChains.push(nextPath);
      }

      const nextHop = curr.hop + 1;
      const decayedScore = Number((curr.score * 0.72 * nb.edge.confidence).toFixed(3));
      const prevDist = visitedDist.get(nb.neighborId);
      if (prevDist === undefined || nextHop < prevDist) {
        visitedDist.set(nb.neighborId, nextHop);
        bestNodeScore.set(nb.neighborId, Math.max(bestNodeScore.get(nb.neighborId) ?? 0, decayedScore));
        queue.push({ id: nb.neighborId, hop: nextHop, pathStr: nextPath, score: decayedScore });
      }
    }
  }

  const matchedNodes: KnowledgeGraphQueryMatch[] = [...bestNodeScore.entries()]
    .map(([id, score]) => {
      const node = nodeMap.get(id);
      return node
        ? { node, score, hopDistance: visitedDist.get(id) ?? 0 }
        : null;
    })
    .filter((m): m is KnowledgeGraphQueryMatch => m !== null)
    .sort((a, b) => b.score - a.score || a.hopDistance - b.hopDistance)
    .slice(0, limit);

  const contradictions = graphStore.edges
    .filter(
      (e) =>
        e.relation === "contradicts" &&
        (touchedEdgeIds.has(e.id) || visitedDist.has(e.sourceId) || visitedDist.has(e.targetId))
    )
    .map((e) => ({
      edgeId: e.id,
      sourceLabel: nodeMap.get(e.sourceId)?.label ?? e.sourceId,
      targetLabel: nodeMap.get(e.targetId)?.label ?? e.targetId,
      evidence: e.evidence,
    }));

  return {
    matchedNodes,
    paths: Array.from(new Set(paths)).slice(0, 8),
    contradictions,
    causalChains: Array.from(new Set(causalChains)).slice(0, 6),
  };
}

export function deleteKnowledgeNode(nodeId: string): void {
  graphStore.nodes = graphStore.nodes.filter((n) => n.id !== nodeId);
  graphStore.edges = graphStore.edges.filter((e) => e.sourceId !== nodeId && e.targetId !== nodeId);
  saveGraph();
}
