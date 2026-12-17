import {
  getAetherDatabase,
  listKnowledgeSubjects,
  listOpenDatasets,
  searchDatasetRecordsFts,
  upsertKnowledgeSubjectsBatch,
  type DbKnowledgeSubjectRow,
} from "./database.ts";

export interface KnowledgeSubjectSpec {
  id: string;
  name: string;
  description: string;
  targetRecords: number;
  keywords: string[];
  categories: string[];
  preferredSearchQuery: string;
}

export const KNOWLEDGE_SUBJECT_SPECS: KnowledgeSubjectSpec[] = [
  {
    id: "computer_science",
    name: "Computer Science",
    description: "Algorithms, data structures, operating systems, compilers, distributed systems, and complexity theory.",
    targetRecords: 300,
    keywords: ["algorithm", "computer science", "complexity", "data structure", "operating system", "compiler", "database", "network", "turing", "graph"],
    categories: ["programming", "web_docs"],
    preferredSearchQuery: "computer science algorithms data structures",
  },
  {
    id: "programming",
    name: "Programming",
    description: "Python, TypeScript, JavaScript, Rust, C++, SQL, debugging, software engineering, and API design.",
    targetRecords: 400,
    keywords: ["python", "typescript", "javascript", "code", "function", "programming", "mbpp", "def ", "class ", "sql", "rust", "software"],
    categories: ["programming"],
    preferredSearchQuery: "python programming code software engineering",
  },
  {
    id: "mathematics",
    name: "Mathematics",
    description: "Arithmetic, algebra, calculus, linear algebra, geometry, probability, statistics, and proof reasoning.",
    targetRecords: 500,
    keywords: ["math", "mathematics", "gsm8k", "algebra", "geometry", "calculus", "equation", "prime", "theorem", "euclid", "integral", "probability"],
    categories: ["reasoning_math"],
    preferredSearchQuery: "mathematics reasoning gsm8k algebra geometry",
  },
  {
    id: "physics",
    name: "Physics",
    description: "Classical mechanics, electromagnetism, thermodynamics, quantum mechanics, optics, and relativity.",
    targetRecords: 250,
    keywords: ["physics", "newton", "gravity", "quantum", "thermodynamics", "velocity", "acceleration", "electromagnetic", "photon", "relativity", "force", "energy"],
    categories: ["scientific_research"],
    preferredSearchQuery: "physics mechanics thermodynamics quantum",
  },
  {
    id: "chemistry",
    name: "Chemistry",
    description: "Atomic structure, chemical bonding, stoichiometry, organic chemistry, reactions, and thermodynamics.",
    targetRecords: 200,
    keywords: ["chemistry", "molecule", "atom", "chemical", "reaction", "periodic table", "acid", "electron", "bond", "covalent", "polymer"],
    categories: ["scientific_research"],
    preferredSearchQuery: "chemistry organic inorganic reactions",
  },
  {
    id: "biology",
    name: "Biology",
    description: "Cell biology, genetics, DNA/RNA, evolution, ecology, microbiology, and biochemistry.",
    targetRecords: 200,
    keywords: ["biology", "cell", "dna", "rna", "gene", "genetics", "evolution", "mitochondria", "protein", "photosynthesis", "ecosystem", "enzyme"],
    categories: ["scientific_research"],
    preferredSearchQuery: "biology genetics cell molecular",
  },
  {
    id: "medicine_health",
    name: "Medicine & Health Education",
    description: "Reliable open-access anatomy, physiology, public health, and medical education (non-diagnostic reference only).",
    targetRecords: 180,
    keywords: ["medicine", "medical", "health", "anatomy", "physiology", "disease", "vaccine", "immune", "clinical", "nutrition", "symptom"],
    categories: ["scientific_research", "educational"],
    preferredSearchQuery: "medical health education open access",
  },
  {
    id: "engineering",
    name: "Engineering",
    description: "Mechanical, civil, aerospace, structural, systems, and control engineering principles.",
    targetRecords: 180,
    keywords: ["engineering", "mechanical", "structural", "control system", "aerospace", "turbine", "torque", "bridge", "cad", "stress"],
    categories: ["scientific_research", "web_docs"],
    preferredSearchQuery: "engineering systems mechanics design",
  },
  {
    id: "artificial_intelligence",
    name: "Artificial Intelligence",
    description: "LLM architectures, RAG retrieval, search heuristics, planning agents, evaluation, and AI safety.",
    targetRecords: 300,
    keywords: ["artificial intelligence", "llm", "transformer", "rag", "agent", "reasoning", "prompt", "alignment", "ai safety", "inference"],
    categories: ["instruction", "qa", "scientific_research"],
    preferredSearchQuery: "artificial intelligence large language model",
  },
  {
    id: "machine_learning",
    name: "Machine Learning",
    description: "Neural networks, LoRA/PEFT fine-tuning, gradient descent, transformers, embeddings, and benchmarks.",
    targetRecords: 300,
    keywords: ["machine learning", "neural network", "pytorch", "lora", "gradient", "backpropagation", "embedding", "classification", "training", "dataset"],
    categories: ["scientific_research", "programming"],
    preferredSearchQuery: "machine learning deep learning pytorch",
  },
  {
    id: "robotics",
    name: "Robotics",
    description: "Kinematics, SLAM, ROS, motion planning, actuators, sensors, and autonomous control.",
    targetRecords: 150,
    keywords: ["robotics", "robot", "kinematics", "slam", "actuator", "sensor", "autonomous", "lidar", "ros", "trajectory"],
    categories: ["scientific_research", "programming"],
    preferredSearchQuery: "robotics kinematics autonomous control",
  },
  {
    id: "electronics",
    name: "Electronics",
    description: "Circuits, semiconductors, transistors, microcontrollers, PCB design, and signal processing.",
    targetRecords: 150,
    keywords: ["electronics", "circuit", "voltage", "current", "resistor", "capacitor", "transistor", "microcontroller", "semiconductor", "ohm"],
    categories: ["scientific_research", "educational"],
    preferredSearchQuery: "electronics circuits semiconductors microcontrollers",
  },
  {
    id: "astronomy",
    name: "Astronomy",
    description: "Astrophysics, planetary science, cosmology, exoplanets, telescopes, and orbital mechanics.",
    targetRecords: 150,
    keywords: ["astronomy", "planet", "galaxy", "star", "nebula", "cosmos", "orbit", "telescope", "black hole", "exoplanet", "solar system"],
    categories: ["scientific_research", "educational"],
    preferredSearchQuery: "astronomy astrophysics solar system",
  },
  {
    id: "history",
    name: "History",
    description: "World civilizations, historical timelines, revolutions, cultural heritage, and primary historical texts.",
    targetRecords: 250,
    keywords: ["history", "century", "empire", "civilization", "war", "treaty", "ancient", "medieval", "renaissance", "revolution", "dynasty"],
    categories: ["educational", "qa"],
    preferredSearchQuery: "world history civilization timeline",
  },
  {
    id: "geography",
    name: "Geography",
    description: "Continents, countries, capitals, climate zones, oceans, topography, and human geography.",
    targetRecords: 200,
    keywords: ["geography", "continent", "capital", "ocean", "mountain", "river", "climate", "latitude", "longitude", "country", "population"],
    categories: ["educational", "qa"],
    preferredSearchQuery: "world geography countries capitals climate",
  },
  {
    id: "economics",
    name: "Economics",
    description: "Microeconomics, macroeconomics, inflation, monetary policy, markets, trade, and finance basics.",
    targetRecords: 180,
    keywords: ["economics", "inflation", "gdp", "market", "supply", "demand", "monetary", "fiscal", "trade", "interest rate", "capital"],
    categories: ["educational", "qa"],
    preferredSearchQuery: "economics macroeconomics finance open textbook",
  },
  {
    id: "language_literature",
    name: "Language & Literature",
    description: "Grammar, linguistics, classical literature, multilingual translation, and reading comprehension.",
    targetRecords: 300,
    keywords: ["literature", "grammar", "novel", "poetry", "language", "translation", "english", "hindi", "linguistics", "bennet", "austen"],
    categories: ["educational", "multilingual", "qa"],
    preferredSearchQuery: "literature linguistics multilingual translation",
  },
  {
    id: "general_education",
    name: "General Education",
    description: "Encyclopedic knowledge, open textbooks, study guides, trivia, and foundational literacy.",
    targetRecords: 400,
    keywords: ["education", "wikipedia", "textbook", "encyclopedia", "study", "curriculum", "learn", "knowledge", "definition", "explain"],
    categories: ["educational", "qa", "instruction"],
    preferredSearchQuery: "wikipedia general knowledge textbook",
  },
  {
    id: "research_technology",
    name: "Research & Technology",
    description: "Open-access scientific preprints, technical documentation, hardware standards, and web archives.",
    targetRecords: 250,
    keywords: ["research", "arxiv", "openalex", "documentation", "technology", "paper", "study", "standard", "common crawl", "benchmark"],
    categories: ["scientific_research", "web_docs"],
    preferredSearchQuery: "arxiv openalex research technology documentation",
  },
];

export interface SubjectCoverageReportItem extends DbKnowledgeSubjectRow {
  coveragePercent: number;
  preferredSearchQuery: string;
  sampleDatasets: Array<{ id: string; title: string; records: number; license: string }>;
}

export function classifyQuerySubject(text: string): KnowledgeSubjectSpec {
  const lower = text.toLowerCase();
  let best = KNOWLEDGE_SUBJECT_SPECS[KNOWLEDGE_SUBJECT_SPECS.length - 2]; // general_education fallback
  let bestScore = 0;

  for (const spec of KNOWLEDGE_SUBJECT_SPECS) {
    let score = 0;
    for (const kw of spec.keywords) {
      if (lower.includes(kw)) {
        score += kw.includes(" ") ? 2.2 : 1.3;
      }
    }
    if (lower.includes(spec.name.toLowerCase())) {
      score += 3;
    }
    if (score > bestScore) {
      bestScore = score;
      best = spec;
    }
  }
  return best;
}

export function detectRecordContradictionsForSubject(subject: KnowledgeSubjectSpec): number {
  const hits = searchDatasetRecordsFts(subject.keywords.slice(0, 4), 24);
  if (hits.length < 2) return 0;

  const byNormQuestion = new Map<string, Array<{ datasetId: string; output: string }>>();
  for (const h of hits) {
    const q = (h.instruction || h.title || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "")
      .trim();
    if (q.length < 12) continue;
    const out = (h.outputText || "").toLowerCase().trim().slice(0, 120);
    if (!out) continue;
    const arr = byNormQuestion.get(q) ?? [];
    arr.push({ datasetId: h.datasetId, output: out });
    byNormQuestion.set(q, arr);
  }

  let contradictions = 0;
  for (const group of byNormQuestion.values()) {
    if (group.length < 2) continue;
    const distinctOutputs = new Set(group.map((g) => g.output));
    if (distinctOutputs.size >= 2) {
      contradictions++;
    }
  }
  return contradictions;
}

export function refreshSubjectCatalogSnapshot(): SubjectCoverageReportItem[] {
  const db = getAetherDatabase();
  const datasets = listOpenDatasets({ includeDeleted: false, limit: 200 });
  const now = Date.now();

  // Read lightweight sample or aggregate keyword counts using SQL LIKE / FTS
  const rowsToUpsert: DbKnowledgeSubjectRow[] = [];
  const reportItems: SubjectCoverageReportItem[] = [];

  // Fetch universal knowledge entries count too
  const universalEntries = db
    .prepare("SELECT id, title, domain, content, verified, updated_at FROM knowledge_entries")
    .all() as Array<{
    id?: string;
    title?: string;
    domain?: string;
    content?: string;
    verified?: number;
    updated_at?: number;
  }>;

  const enriched = KNOWLEDGE_SUBJECT_SPECS.map((spec) => {
    const matchingDatasets = datasets.filter((ds) => {
      const hay = `${ds.title} ${ds.category} ${ds.externalId} ${ds.sourceProvider}`.toLowerCase();
      return (
        spec.categories.includes(ds.category) ||
        spec.keywords.some((kw) => hay.includes(kw))
      );
    });

    // Count dataset_records matching top subject keywords efficiently via FTS
    let ftsMatchedRecords = 0;
    let avgQuality = 0.75;
    try {
      const ftsQuery = spec.keywords
        .slice(0, 6)
        .map((k) => `"${k.replace(/[^a-z0-9 ]/gi, "").trim()}"`)
        .filter((k) => k.length > 3)
        .join(" OR ");
      if (ftsQuery) {
        const countRow = db
          .prepare(
            `SELECT COUNT(*) AS cnt, AVG(dr.quality_score) AS avg_q
             FROM dataset_records_fts fts
             JOIN dataset_records dr ON dr.id = fts.record_id
             JOIN open_datasets od ON od.id = dr.dataset_id
             WHERE dataset_records_fts MATCH ? AND od.status != 'deleted'`
          )
          .get(ftsQuery) as { cnt?: number; avg_q?: number } | undefined;
        ftsMatchedRecords = Number(countRow?.cnt ?? 0);
        if (countRow?.avg_q != null) avgQuality = Number(countRow.avg_q);
      }
    } catch {
      ftsMatchedRecords = 0;
    }

    const matchingUniversal = universalEntries.filter((u) => {
      const hay = `${u.title || ""} ${u.domain || ""} ${u.content || ""}`.toLowerCase();
      return spec.keywords.some((kw) => hay.includes(kw));
    });

    const recordCount = ftsMatchedRecords + matchingUniversal.length;
    const verifiedCount =
      Math.round(ftsMatchedRecords * (avgQuality >= 0.7 ? 0.85 : 0.45)) +
      matchingUniversal.filter((u) => Boolean(u.verified)).length;

    const latestTs = Math.max(
      0,
      ...matchingDatasets.map((d) => d.updatedAt),
      ...matchingUniversal.map((u) => Number(u.updated_at ?? 0))
    );
    const ageDays = latestTs > 0 ? Math.max(0, (now - latestTs) / 86_400_000) : 365;
    const freshnessScore = latestTs > 0 ? Number(Math.max(0.25, 1 - ageDays / 365).toFixed(2)) : 0;

    const ratio = recordCount / Math.max(1, spec.targetRecords);
    const gapLevel: DbKnowledgeSubjectRow["gapLevel"] =
      recordCount === 0 || ratio < 0.15
        ? "critical_gap"
        : ratio < 0.90
        ? "partial"
        : "covered";

    const contradictionsCount = detectRecordContradictionsForSubject(spec);

    return {
      spec,
      matchingDatasets,
      recordCount,
      verifiedCount,
      freshnessScore,
      confidenceAvg: recordCount > 0 ? Number(avgQuality.toFixed(3)) : 0,
      contradictionsCount,
      gapLevel,
      ratio,
    };
  });

  // Rank priority: critical_gap & lowest ratio first
  const sortedForPriority = [...enriched].sort((a, b) => a.ratio - b.ratio || a.recordCount - b.recordCount);
  const rankMap = new Map<string, number>();
  sortedForPriority.forEach((item, idx) => rankMap.set(item.spec.id, idx + 1));

  for (const item of enriched) {
    const priorityRank = rankMap.get(item.spec.id) ?? 19;
    const row: DbKnowledgeSubjectRow = {
      id: item.spec.id,
      name: item.spec.name,
      description: item.spec.description,
      targetRecords: item.spec.targetRecords,
      datasetCount: item.matchingDatasets.length,
      recordCount: item.recordCount,
      verifiedCount: item.verifiedCount,
      freshnessScore: item.freshnessScore,
      confidenceAvg: item.confidenceAvg,
      contradictionsCount: item.contradictionsCount,
      gapLevel: item.gapLevel,
      priorityRank,
      keywordsJson: JSON.stringify(item.spec.keywords),
      updatedAt: now,
    };
    rowsToUpsert.push(row);
    reportItems.push({
      ...row,
      coveragePercent: Math.min(100, Math.round((item.recordCount / Math.max(1, item.spec.targetRecords)) * 100)),
      preferredSearchQuery: item.spec.preferredSearchQuery,
      sampleDatasets: item.matchingDatasets.slice(0, 4).map((d) => ({
        id: d.id,
        title: d.title,
        records: d.extractedRecords,
        license: d.license,
      })),
    });
  }

  upsertKnowledgeSubjectsBatch(rowsToUpsert);
  return reportItems.sort((a, b) => a.priorityRank - b.priorityRank);
}

export function getPrioritizedSubjectGaps(limit = 5): SubjectCoverageReportItem[] {
  const existing = listKnowledgeSubjects();
  const report =
    existing.length === KNOWLEDGE_SUBJECT_SPECS.length
      ? refreshSubjectCatalogSnapshot()
      : refreshSubjectCatalogSnapshot();
  return report
    .filter((s) => s.gapLevel === "critical_gap" || s.gapLevel === "partial")
    .slice(0, limit);
}
