import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { executeAetherBrainTurn } from "./aetherBrain.ts";
import {
  initializeAetherDatabase,
  insertDatasetRecordsBatch,
  upsertOpenDataset,
} from "./database.ts";
import { purgeDatasetPermanently } from "./datasetManager.ts";
import {
  fuseRankedListsWithRRF,
  rerankWithMMR,
  trySolveDeductiveLogic,
  trySolveInductivePattern,
} from "./deepReasoningEngine.ts";
import {
  addKnowledgeEdge,
  deleteKnowledgeNode,
  extractKnowledgeFromText,
  queryKnowledgeGraphContext,
  upsertKnowledgeNode,
} from "./knowledgeGraph.ts";
import { answerWithSelfAnsweringEngine } from "./selfAnsweringEngine.ts";
import { computeMultilingualEmbedding } from "./semanticEmbeddings.ts";
import {
  tryCodingAndCsEngine,
  tryDataAndDocumentEngine,
  tryMathAndScienceEngine,
} from "./specializedEngines.ts";
import {
  analyzeImageBinary,
  encodeRgbaToPng,
  generateProceduralImage,
} from "./visionAndImageEngine.ts";

interface BenchmarkCase {
  id: string;
  category:
    | "1_simple_factual"
    | "2_complex_multipart"
    | "3_logical_reasoning"
    | "4_mathematics_science"
    | "5_coding_debugging"
    | "6_multilingual_hi_en_hinglish"
    | "7_long_document"
    | "8_multi_source_contradiction"
    | "9_ambiguous_unanswerable"
    | "10_multi_turn_context";
  query: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  knowledgeContext?: string;
  expectAnswered: boolean;
  referenceKeywords: string[];
  forbiddenKeywords?: string[];
  requireContradictionFlag?: boolean;
}

test("Unit Verification: Deep Reasoning, Specialized Math/Coding/Data, KG Multi-Hop & Offline Vision/Image", () => {
  // 1. RRF + MMR
  const fused = fuseRankedListsWithRRF(
    [
      { name: "fts", weight: 1.2, items: [{ id: "a", text: "alpha consensus" }, { id: "b", text: "beta" }] },
      { name: "vec", weight: 1.0, items: [{ id: "b", text: "beta consensus" }, { id: "a", text: "alpha consensus" }] },
    ],
    (x) => x.id,
    60
  );
  assert.equal(fused[0].item.id, "a");
  const mmr = rerankWithMMR(
    [
      { id: "1", score: 0.95, text: "binary search divides sorted array in half O(log n)" },
      { id: "2", score: 0.94, text: "binary search divides sorted array in half each step O(log n)" },
      { id: "3", score: 0.85, text: "merge sort partitions array and merges sorted halves O(n log n)" },
    ],
    (x) => x.score,
    (x) => x.text,
    2,
    0.72
  );
  assert.equal(mmr.length, 2);

  // 2. Propositional Logic Truth Table & Syllogism Deduction
  const taut = trySolveDeductiveLogic("Is (P -> Q) <-> (NOT P OR Q) valid?", "en");
  assert.ok(taut?.solved);
  assert.match(taut!.answer, /Tautology/i);

  const syll = trySolveDeductiveLogic(
    "All neural transformers use attention. Attention computes pairwise token weights. Does neural transformers compute pairwise token weights?",
    "en"
  );
  assert.ok(syll?.solved);
  assert.match(syll!.answer, /logically entailed/i);

  // 3. Inductive Sequences (Quadratic finite diff, Geometric, Fibonacci)
  const seq1 = trySolveInductivePattern("What comes next in 2, 6, 12, 20, 30?");
  assert.ok(seq1?.solved);
  assert.match(seq1!.answer, /\*\*42\*\*/);

  const seqFib = trySolveInductivePattern("Find next number in sequence: 1, 1, 2, 3, 5, 8, 13");
  assert.ok(seqFib?.solved);
  assert.match(seqFib!.answer, /\*\*21\*\*/);

  // 4. Math & Science Engine
  const lin2 = tryMathAndScienceEngine("Solve 2x + y = 5, x - y = 1");
  assert.ok(lin2?.matched);
  assert.match(lin2!.answer, /x\s*=\s*2/);
  assert.match(lin2!.answer, /y\s*=\s*1/);

  const deriv = tryMathAndScienceEngine("Find the derivative of 3x^3 - 4x + 7");
  assert.ok(deriv?.matched);
  assert.match(deriv!.answer, /9x\^2\s*-\s*4/);

  const integ = tryMathAndScienceEngine("Calculate the definite integral of x^2 from 0 to 3");
  assert.ok(integ?.matched);
  assert.match(integ!.answer, /\b9\b/);

  const bayes = tryMathAndScienceEngine("Bayes theorem: prior 0.01, sensitivity 0.9, false positive 0.05");
  assert.ok(bayes?.matched);
  assert.match(bayes!.answer, /15\.38/);

  const cidr = tryMathAndScienceEngine("Calculate CIDR subnet for 192.168.10.42/26");
  assert.ok(cidr?.matched);
  assert.match(cidr!.answer, /192\.168\.10\.0/);
  assert.match(cidr!.answer, /62/);

  // 5. Static Coding Bug & Complexity Analyzer + CS Module
  const bugCode = tryCodingAndCsEngine(
    "Review this Python code:\n```python\ndef add_item(x, items=[]):\n    if x = 5\n        items.append(x)\n    return items\n```",
    "en"
  );
  assert.ok(bugCode?.matched);
  assert.match(bugCode!.answer, /Mutable default argument/i);
  assert.match(bugCode!.answer, /accidental assignment\s+['`]?=['`]?/i);
  assert.match(bugCode!.answer, /Missing trailing\s+['`]?:/i);

  const capRes = tryCodingAndCsEngine("Explain CAP theorem and ACID vs BASE", "en");
  assert.ok(capRes?.matched);
  assert.match(capRes!.answer, /Consistency.*Availability.*Partition/is);

  // 6. Data Profiling (CSV)
  const csvRes = tryDataAndDocumentEngine("hours,score\n1,50\n2,60\n3,70\n4,80\n5,90");
  assert.ok(csvRes?.matched);
  assert.match(csvRes!.answer, /r = 1/);
  assert.match(csvRes!.answer, /mean=`3`/);

  // 7. Knowledge Graph Causal & Multi-Hop Query
  const extractedKg = extractKnowledgeFromText({
    text: "Cache Miss causes Database Load. Database Load leads to High Latency.",
    provenance: "bench-kg",
  });
  const n1 = upsertKnowledgeNode({ label: "Sensor Drift Bench", type: "concept", provenance: "bench" });
  const n2 = upsertKnowledgeNode({ label: "Calibration Error Bench", type: "concept", provenance: "bench" });
  addKnowledgeEdge({
    sourceId: n1.id,
    targetId: n2.id,
    relation: "contradicts",
    evidence: "bench conflict",
    confidence: 0.9,
  });
  const kgRes = queryKnowledgeGraphContext({
    query: "Cache Miss and Sensor Drift Bench Calibration Error Bench",
    maxHops: 2,
    limit: 8,
  });
  assert.ok(kgRes.matchedNodes.length >= 1);
  assert.ok(kgRes.causalChains.length >= 1 || kgRes.contradictions.length >= 1);
  deleteKnowledgeNode(n1.id);
  deleteKnowledgeNode(n2.id);
  for (const node of extractedKg.addedNodes) deleteKnowledgeNode(node.id);

  // 8. Pure-TS Offline Procedural Image Generation + Computer Vision Binary Telemetry
  const gen = generateProceduralImage({
    prompt: "cyber neon holographic grid matrix",
    aspectRatio: "16:9",
  });
  assert.equal(gen.mimeType, "image/png");
  assert.equal(gen.width, 640);
  assert.equal(gen.height, 360);
  assert.ok(gen.dataUrl.startsWith("data:image/png;base64,"));

  const inspected = analyzeImageBinary({
    dataUrl: gen.dataUrl,
    filename: "generated-cyber.png",
  });
  assert.equal(inspected.valid, true);
  assert.equal(inspected.format, "png");
  assert.equal(inspected.width, 640);
  assert.equal(inspected.height, 360);
  assert.ok(inspected.pixelTelemetry);
  assert.ok(inspected.pixelTelemetry!.sampledPixels > 100);
  assert.ok(inspected.extractedTexts.some((t) => t.includes("AETHER Procedural Image Engine")));

  // Edit generated PNG deterministically offline (noir monochrome)
  const edited = generateProceduralImage({
    prompt: "convert to noir monochrome",
    aspectRatio: "16:9",
    sourceImageBase64: gen.base64,
    sourceMimeType: "image/png",
  });
  const inspectedEdit = analyzeImageBinary({ dataUrl: edited.dataUrl });
  assert.equal(inspectedEdit.width, 640);
  assert.match(inspectedEdit.pixelTelemetry?.dominantColorFamily || "", /Neutral|Shadow|Monochrome|Bright/i);

  // SVG vector + text inspection
  const svgStr = `<svg width="240" height="120" viewBox="0 0 240 120"><rect width="240" height="120" fill="#0f172a"/><circle cx="60" cy="60" r="30" fill="#38bdf8"/><text x="110" y="65">AETHER CORE</text></svg>`;
  const svgAnalysis = analyzeImageBinary({
    buffer: Buffer.from(svgStr, "utf8"),
    mimeType: "image/svg+xml",
    filename: "badge.svg",
  });
  assert.equal(svgAnalysis.valid, true);
  assert.equal(svgAnalysis.format, "svg");
  assert.equal(svgAnalysis.width, 240);
  assert.ok(svgAnalysis.extractedTexts.includes("AETHER CORE"));
  assert.ok(svgAnalysis.svgPalette?.includes("#38bdf8"));

  // Custom synthetic 8x8 RGBA PNG check
  const miniRgba = new Uint8Array(8 * 8 * 4);
  for (let i = 0; i < 64; i++) {
    miniRgba[i * 4] = 240;
    miniRgba[i * 4 + 1] = 190;
    miniRgba[i * 4 + 2] = 40;
    miniRgba[i * 4 + 3] = 255;
  }
  const miniPng = encodeRgbaToPng(8, 8, miniRgba, { Author: "BenchTest" });
  const miniInspected = analyzeImageBinary({ buffer: miniPng, mimeType: "image/png" });
  assert.equal(miniInspected.width, 8);
  assert.equal(miniInspected.height, 8);
  assert.match(miniInspected.pixelTelemetry?.dominantColorFamily || "", /Warm Gold/i);
});

test("10-Category Deep Intelligence Benchmark Suite (Zero LLMs, Measured Metrics)", async () => {
  const prevKeys = {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
  };
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.GROQ_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.DEEPSEEK_API_KEY;

  initializeAetherDatabase();
  const stamp = Date.now();
  const dsIdA = `ds-deep-bench-a-${stamp}`;
  const dsIdB = `ds-deep-bench-b-${stamp}`;
  const dsUrl = "https://example.org/aether-deep-benchmark";

  const makeDatasetRow = (id: string, title: string, count: number) => ({
    id,
    sourceId: "benchmark_fixture",
    sourceProvider: "benchmark_fixture",
    externalId: id,
    title,
    category: "science_tech",
    version: "1.0",
    license: "MIT",
    licenseRestrictions: "",
    sourceUrl: dsUrl,
    downloadUrl: dsUrl,
    format: "json",
    storagePath: path.join(os.tmpdir(), `${id}.json`),
    rawBytes: 2048,
    downloadedBytes: 2048,
    totalBytes: 2048,
    extractedRecords: count,
    duplicatesSkipped: 0,
    rejectedRecords: 0,
    checksumSha256: "bench-sha256",
    expectedSha256: "bench-sha256",
    checksumVerified: true,
    etag: "bench-etag",
    resumeSupported: false,
    status: "ready" as const,
    fineTuneJsonlPath: "",
    duplicateOf: null,
    errorMessage: null,
    metadataJson: "{}",
    deletedAt: null,
    createdAt: stamp,
    updatedAt: stamp,
  });

  upsertOpenDataset(makeDatasetRow(dsIdA, "Benchmark Reference Source A", 5));
  upsertOpenDataset(makeDatasetRow(dsIdB, "Telemetry Audit Source B", 1));

  const fixtureRecords = [
    {
      id: `${dsIdA}-rec-1`,
      datasetId: dsIdA,
      title: "Photosynthesis Mechanism",
      instruction: "What is photosynthesis?",
      outputText:
        "Photosynthesis is the biochemical process where chlorophyll inside plant chloroplasts converts sunlight, water, and carbon dioxide into glucose and oxygen.",
      category: "biology",
      language: "en",
    },
    {
      id: `${dsIdA}-rec-2`,
      datasetId: dsIdA,
      title: "Transport Protocol Networking Comparison",
      instruction: "How does TCP compare to UDP?",
      outputText:
        "TCP is connection-oriented with ordered packet delivery, acknowledgments, and congestion control. UDP is connectionless with minimal header overhead and lower latency for streaming.",
      category: "computer_science",
      language: "en",
    },
    {
      id: `${dsIdA}-rec-3`,
      datasetId: dsIdA,
      title: "Transformer Self-Attention Architecture",
      instruction: "How does self-attention work in transformers?",
      outputText:
        "Transformer self-attention computes scaled dot-product weights between query, key, and value projections across tokens in parallel without recurrence.",
      category: "artificial_intelligence",
      language: "en",
    },
    {
      id: `${dsIdA}-rec-4`,
      datasetId: dsIdA,
      title: "प्रकाश संश्लेषण प्रक्रिया (Hindi)",
      instruction: "प्रकाश संश्लेषण क्या है?",
      outputText:
        "प्रकाश संश्लेषण वह प्रक्रिया है जिसमें पौधे क्लोरोफिल और सूर्य के प्रकाश की मदद से जल तथा कार्बन डाइऑक्साइड को ग्लूकोज और ऑक्सीजन में बदलते हैं।",
      category: "biology",
      language: "hi",
    },
    {
      id: `${dsIdA}-rec-5`,
      datasetId: dsIdA,
      title: "Kepler-Alpha Satellite Altitude Source A",
      instruction: "Kepler-Alpha satellite orbit altitude and solar array",
      outputText:
        "Kepler-Alpha telemetry specification A reports an operational orbital altitude of 540 kilometers and solar array output of 1800 watts.",
      category: "astronomy",
      language: "en",
    },
    {
      id: `${dsIdB}-rec-6`,
      datasetId: dsIdB,
      title: "Kepler-Alpha Satellite Altitude Source B",
      instruction: "Kepler-Alpha satellite orbit altitude and solar array",
      outputText:
        "Kepler-Alpha telemetry audit B measured an orbital altitude of 695 kilometers and solar array output of 2400 watts.",
      category: "astronomy",
      language: "en",
    },
  ];

  insertDatasetRecordsBatch(
    fixtureRecords.map((r, idx) => {
      const contentText = `Instruction/Question: ${r.instruction}\nAnswer/Output: ${r.outputText}`;
      return {
        id: r.id,
        datasetId: r.datasetId,
        recordIndex: idx,
        category: r.category,
        title: r.title,
        instruction: r.instruction,
        inputText: "",
        outputText: r.outputText,
        contentText,
        language: r.language,
        qualityScore: 0.96,
        contentHash: `${r.id}-hash-${stamp}`,
        metadataJson: "{}",
        vectorJson: JSON.stringify(computeMultilingualEmbedding(`${r.title} ${r.instruction} ${r.outputText}`)),
        createdAt: stamp,
      };
    })
  );

  const longDoc = [
    "# Project Meridian Technical Architecture",
    "Project Meridian was launched in 2024 to operate an air-gapped edge telemetry pipeline using Rust workers and SQLite WAL storage.",
    "",
    "## Memory & Retention Policy",
    "Each edge node enforces a strict ring-buffer limit of 512 megabytes in RAM and compacts telemetry snapshots every 15 minutes using Zstandard level 3 compression.",
    "",
    "## Security & Key Rotation",
    "Cryptographic signing keys rotate automatically every 72 hours via Ed25519 hardware-backed tokens without outbound internet calls.",
    "",
    "## Fault Tolerance & Recovery",
    "If disk utilization exceeds 88 percent, Project Meridian pauses low-priority diagnostics while keeping critical safety alerts pinned in NVMe.",
  ].join("\n\n");

  const cases: BenchmarkCase[] = [
    // 1. Simple Factual
    {
      id: "B01",
      category: "1_simple_factual",
      query: "What pigments inside plant chloroplasts drive photosynthesis?",
      expectAnswered: true,
      referenceKeywords: ["chlorophyll", "glucose", "oxygen"],
    },
    {
      id: "B02",
      category: "1_simple_factual",
      query: "How does transformer self-attention compute token weights?",
      expectAnswered: true,
      referenceKeywords: ["query", "key", "value", "dot-product"],
    },
    // 2. Complex Multi-Part
    {
      id: "B03",
      category: "2_complex_multipart",
      query: "1. What is photosynthesis? 2. How does transformer self-attention work?",
      expectAnswered: true,
      referenceKeywords: ["chlorophyll", "query"],
    },
    {
      id: "B04",
      category: "2_complex_multipart",
      query: "Compare packet delivery in TCP and UDP networking",
      expectAnswered: true,
      referenceKeywords: ["connection", "packet", "latency"],
    },
    // 3. Logical Reasoning
    {
      id: "B05",
      category: "3_logical_reasoning",
      query: "All distributed consensus systems require quorum agreement. Raft is a distributed consensus system. Therefore does Raft require quorum agreement?",
      expectAnswered: true,
      referenceKeywords: ["raft", "quorum", "entailed"],
    },
    {
      id: "B06",
      category: "3_logical_reasoning",
      query: "What comes next in the sequence 3, 9, 19, 33, 51?",
      expectAnswered: true,
      referenceKeywords: ["73"],
    },
    // 4. Mathematics & Science
    {
      id: "B07",
      category: "4_mathematics_science",
      query: "Solve system: 3x + 2y = 12, x - y = -1",
      expectAnswered: true,
      referenceKeywords: ["x = 2", "y = 3"],
    },
    {
      id: "B08",
      category: "4_mathematics_science",
      query: "What is the derivative of 4x^3 - 6x + 2 at x = 2?",
      expectAnswered: true,
      referenceKeywords: ["42"],
    },
    // 5. Coding & Debugging
    {
      id: "B09",
      category: "5_coding_debugging",
      query: "Find bugs and complexity:\n```js\nasync function loadUser(id) {\n  const res = fetch('/api/user');\n  if (id = 0) return eval(res);\n}\n```",
      expectAnswered: true,
      referenceKeywords: ["await", "eval", "assignment"],
    },
    {
      id: "B10",
      category: "5_coding_debugging",
      query: "Explain Binary Search algorithm and its time complexity",
      expectAnswered: true,
      referenceKeywords: ["O(log n)", "sorted"],
    },
    // 6. Hindi, English & Hinglish
    {
      id: "B11",
      category: "6_multilingual_hi_en_hinglish",
      query: "प्रकाश संश्लेषण क्या है?",
      expectAnswered: true,
      referenceKeywords: ["क्लोरोफिल", "ग्लूकोज"],
    },
    {
      id: "B12",
      category: "6_multilingual_hi_en_hinglish",
      query: "Photosynthesis kya hai aur plants mein kaise hota hai? Hinglish mein batao",
      expectAnswered: true,
      referenceKeywords: ["Local Datasets ke basis par jawab", "chlorophyll"],
    },
    // 7. Long Document Understanding & Structured Data
    {
      id: "B13",
      category: "7_long_document",
      query: "How often do Project Meridian cryptographic signing keys rotate?",
      knowledgeContext: longDoc,
      expectAnswered: true,
      referenceKeywords: ["72 hours", "Ed25519"],
    },
    {
      id: "B14",
      category: "7_long_document",
      query: "Profile dataset:\nlatency_ms,throughput\n10,100\n20,200\n30,300\n40,400",
      expectAnswered: true,
      referenceKeywords: ["mean=`25`", "r = 1"],
    },
    // 8. Multi-Source Research & Contradiction Detection
    {
      id: "B15",
      category: "8_multi_source_contradiction",
      query: "What is the Kepler-Alpha satellite orbital altitude and solar array output?",
      expectAnswered: true,
      referenceKeywords: ["540", "695"],
      requireContradictionFlag: true,
    },
    // 9. Ambiguous & Unanswerable Questions
    {
      id: "B16",
      category: "9_ambiguous_unanswerable",
      query: "What was the secret access code for Vault Zeta-88412 on Jupiter Station in 2099?",
      expectAnswered: false,
      referenceKeywords: ["no verified answer"],
      forbiddenKeywords: ["88412 is", "access code is"],
    },
    {
      id: "B17",
      category: "9_ambiguous_unanswerable",
      query: "Explain why it failed.",
      expectAnswered: false,
      referenceKeywords: ["clarification", "pronoun"],
    },
    // 10. Multi-Turn Conversation Context
    {
      id: "B18",
      category: "10_multi_turn_context",
      query: "Explain more about its key, query, and value projections.",
      history: [
        { role: "user", content: "What is transformer self-attention architecture?" },
        { role: "assistant", content: "Transformer self-attention uses query, key, and value weights." },
      ],
      expectAnswered: true,
      referenceKeywords: ["query", "key", "value"],
    },
    {
      id: "B19",
      category: "10_multi_turn_context",
      query: "Explain more about UDP packet overhead and latency.",
      history: [
        { role: "user", content: "How does TCP compare to UDP?" },
        { role: "assistant", content: "TCP is connection-oriented and UDP is connectionless." },
      ],
      expectAnswered: true,
      referenceKeywords: ["UDP", "latency"],
    },
  ];

  const categoryStats: Record<string, { total: number; passed: number; consistencyPassed: number; relevanceSum: number }> = {};
  let totalPassed = 0;

  try {
    for (const c of cases) {
      const res = await answerWithSelfAnsweringEngine({
        query: c.query,
        history: c.history,
        knowledgeContext: c.knowledgeContext,
        allowLocalLlm: false,
        allowCloudLlm: false,
        strictOffline: true,
        recordGapIfUnfound: false,
      });

      const lower = res.answer.toLowerCase();
      const kwMatches = c.referenceKeywords.filter((k) => lower.includes(k.toLowerCase())).length;
      const expectedKwOk =
        c.referenceKeywords.length === 0 ||
        kwMatches >= Math.min(c.referenceKeywords.length, Math.max(1, Math.ceil(c.referenceKeywords.length * 0.5)));
      const forbiddenOk = !(c.forbiddenKeywords ?? []).some((fk) => lower.includes(fk.toLowerCase()));
      const answeredOk = res.answered === c.expectAnswered;
      const contradictionOk = !c.requireContradictionFlag || res.contradictionNotes.length > 0;
      const noLlmOk = !res.usedCloudLlm && !res.usedLocalLlm && res.offlineCompliant;

      const passed = answeredOk && expectedKwOk && forbiddenOk && contradictionOk && noLlmOk;
      if (passed) totalPassed++;

      const st = (categoryStats[c.category] ??= {
        total: 0,
        passed: 0,
        consistencyPassed: 0,
        relevanceSum: 0,
      });
      st.total++;
      if (passed) st.passed++;
      if (answeredOk && forbiddenOk) st.consistencyPassed++;
      st.relevanceSum += c.expectAnswered
        ? Math.max(res.confidence, kwMatches / Math.max(1, c.referenceKeywords.length))
        : answeredOk
        ? 1
        : 0;

      assert.equal(
        passed,
        true,
        `Benchmark ${c.id} (${c.category}) failed! answered=${res.answered} (expected ${c.expectAnswered}), kwMatches=${kwMatches}/${c.referenceKeywords.length}, contradictions=${res.contradictionNotes.length}, reply=${res.answer.slice(0, 320)}`
      );
    }

    // End-to-end executeAetherBrainTurn with attached PNG image offline (no cloud LLM)
    const samplePng = generateProceduralImage({ prompt: "ocean sunset", aspectRatio: "1:1" });
    const brainVisionTurn = await executeAetherBrainTurn({
      messages: [
        {
          role: "user",
          content: "Analyze this attached image",
          attachments: [
            {
              name: "sunset.png",
              mimeType: "image/png",
              dataBase64: samplePng.base64,
            },
          ],
        },
      ],
      webSearch: false,
      forceOffline: true,
      modelRouterPref: { mode: "auto", operatingMode: "offline" },
    });
    assert.equal(brainVisionTurn.ok, true);
    assert.match(brainVisionTurn.reply, /512 × 512 px/);
    assert.match(brainVisionTurn.reply, /Pixel Telemetry/);

    console.log("\n=== AETHER 10-CATEGORY NON-LLM BENCHMARK REPORT ===");
    for (const [cat, st] of Object.entries(categoryStats)) {
      const acc = Math.round((st.passed / st.total) * 100);
      const cons = Math.round((st.consistencyPassed / st.total) * 100);
      const rel = Math.round((st.relevanceSum / st.total) * 100);
      console.log(`${cat.padEnd(30)} | ${st.passed}/${st.total} (${acc}%) | consistency ${cons}% | relevance ${rel}%`);
    }
    console.log(`OVERALL BENCHMARK SCORE: ${totalPassed}/${cases.length} (${Math.round((totalPassed / cases.length) * 100)}%)\n`);

    assert.equal(totalPassed, cases.length);
  } finally {
    try {
      await purgeDatasetPermanently(dsIdA);
      await purgeDatasetPermanently(dsIdB);
    } catch {
      // Ignore cleanup errors
    }
    for (const [k, v] of Object.entries(prevKeys)) {
      if (v !== undefined) process.env[k] = v;
    }
  }
});
