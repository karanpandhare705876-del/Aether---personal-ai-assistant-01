import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import JSZip from "jszip";
import { executeAetherBrainTurn } from "./aetherBrain.ts";
import {
  closeAetherDatabase,
  getDatasetRecordNeighbors,
  initializeAetherDatabase,
  listDatasetInventoryFiles,
  listDatasetRecordsByDataset,
  searchDatasetRecordsFts,
  searchDatasetRecordsSemanticCandidates,
} from "./database.ts";
import { purgeDatasetPermanently } from "./datasetManager.ts";
import {
  inspectDownloadedDatasets,
  runOpenSourceKnowledgePipeline,
} from "./openSourceKnowledgePipeline.ts";
import { answerWithSelfAnsweringEngine } from "./selfAnsweringEngine.ts";
import { computeMultilingualEmbedding, detectTextLanguageDetailed } from "./semanticEmbeddings.ts";

test("Complete Open-Source Data to AETHER Knowledge-to-Answer Pipeline (offline, zero cloud LLM)", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "aether-kb-pipeline-"));
  const createdDatasetIds: string[] = [];

  // Disable ALL cloud LLM keys during the entire offline test
  const prevEnv = {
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

  try {
    // 1. Markdown documentation (multi-section -> tests heading-aware overlapping chunking & prev/next context)
    const mdFile = path.join(tmpDir, "solar-physics-guide.md");
    const uniqueTag = `AeroHelios-${Date.now().toString(36)}`;
    fs.writeFileSync(
      mdFile,
      [
        `# ${uniqueTag} Solar Fusion & Gravity Overview`,
        "nuclear fusion in stellar cores fuses hydrogen nuclei into helium under extreme temperature and pressure, releasing electromagnetic energy and neutrinos. Inside main-sequence stars such as the Sun, the proton-proton chain reaction dominates hydrogen burning across tens of millions of Kelvin, maintaining hydrostatic equilibrium against inward gravitational collapse over billions of years of stellar evolution.",
        "",
        "## Gravity & Orbital Mechanics",
        "Newton's law of universal gravitation states that every mass attracts every other mass with a force proportional to the product of their masses and inversely proportional to the square of the distance. Planetary orbits follow Kepler's elliptical laws, sweeping equal areas in equal intervals of time while orbital periods scale with the three-halves power of the semi-major axis in heliocentric dynamics.",
        "",
        "## Thermodynamics & Heat Transfer",
        "Conduction, convection, and radiation transfer thermal energy across matter and space. Radiative cooling dominates in vacuum environments where fluids are absent, whereas stellar convective envelopes transport plasma heat upward from deep radiative zones toward the photosphere before photons escape into planetary space.",
      ].join("\n\n"),
      "utf8"
    );

    // 2. HTML file (with <script> noise that MUST be stripped)
    const htmlFile = path.join(tmpDir, "botany-chloroplast.html");
    fs.writeFileSync(
      htmlFile,
      `<!DOCTYPE html><html><head><title>Chloroplast Photosynthesis Reference</title><script>var secretTracker='bad';</script><style>.hidden{display:none}</style></head><body><h1>Photosynthesis in Plant Cells</h1><p>Photosynthesis converts solar light energy, water, and carbon dioxide into glucose and oxygen inside chloroplasts using chlorophyll pigments.</p><p>Light-dependent reactions occur in thylakoid membranes, while the Calvin cycle fixes carbon in the stroma.</p></body></html>`,
      "utf8"
    );

    // 3. JSONL file (with 1 valid, 1 duplicate, 1 corrupted null-byte record)
    const jsonlFile = path.join(tmpDir, "quantum-computing-notes.jsonl");
    fs.writeFileSync(
      jsonlFile,
      [
        JSON.stringify({
          title: "Quantum Computing Qubit Superposition",
          question: "How does a quantum computer differ from a classical computer?",
          answer:
            "A classical computer stores binary bits (0 or 1), whereas a quantum computer uses qubits that leverage superposition and entanglement to explore parallel state amplitudes.",
        }),
        JSON.stringify({
          title: "Quantum Computing Qubit Superposition Duplicate",
          question: "How does a quantum computer differ from a classical computer?",
          answer:
            "A classical computer stores binary bits (0 or 1), whereas a quantum computer uses qubits that leverage superposition and entanglement to explore parallel state amplitudes.",
        }),
        JSON.stringify({
          title: "Corrupted Record",
          text: "broken\0\0\0payload\ufffd\ufffd\ufffd\ufffd",
        }),
      ].join("\n"),
      "utf8"
    );

    // 4. CSV structured dataset
    const csvFile = path.join(tmpDir, "robotics-sensors.csv");
    fs.writeFileSync(
      csvFile,
      [
        "title,question,answer",
        '"LiDAR Sensor Principle","What is LiDAR used for in robotics?","LiDAR measures distance by emitting pulsed laser light and timing the reflected return photons for 3D SLAM mapping."',
        '"PID Control Loop","How does a PID controller stabilize actuators?","A PID controller computes proportional, integral, and derivative error terms to drive actuator output smoothly toward the setpoint."',
      ].join("\n"),
      "utf8"
    );

    // 5. ZIP archive containing nested ZIP + TXT + unsupported PNG inside archive
    const innerZip = new JSZip();
    innerZip.file(
      "hindi-science-facts.txt",
      "प्रकाश संश्लेषण वह जैविक प्रक्रिया है जिसमें हरे पौधे सूर्य के प्रकाश, जल और कार्बन डाइऑक्साइड की सहायता से क्लोरोफिल द्वारा ग्लूकोज और ऑक्सीजन बनाते हैं।"
    );
    const innerZipBuf = await innerZip.generateAsync({ type: "nodebuffer" });

    const outerZip = new JSZip();
    outerZip.file("nested-hindi.zip", innerZipBuf);
    outerZip.file(
      "classical-computing-notes.json",
      JSON.stringify([
        {
          title: "Classical Computer Architecture",
          question: "How does a classical von Neumann computer operate?",
          answer:
            "A classical computer executes deterministic binary instructions stored in memory using a CPU arithmetic logic unit and clock cycle.",
        },
      ])
    );
    // Fake PNG signature inside zip -> MUST be tracked in unsupportedEntries, never silently skipped
    outerZip.file("diagram.png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]));
    const zipFile = path.join(tmpDir, "archive-bundle.zip");
    fs.writeFileSync(zipFile, await outerZip.generateAsync({ type: "nodebuffer" }));

    // 6. Top-level unsupported binary file (.bin) -> MUST appear explicitly in inventory & failed/unsupported report
    const unsupportedBin = path.join(tmpDir, "sensor-dump.bin");
    fs.writeFileSync(unsupportedBin, Buffer.from([0x00, 0x01, 0x02, 0xff, 0xfe, 0xfd, 0x11, 0x22]));

    // Stage 1: Inspection
    const inspected = await inspectDownloadedDatasets({ extraDirs: [tmpDir] });
    const tmpItems = inspected.filter((i) => i.filePath.startsWith(tmpDir));
    assert.equal(tmpItems.length, 6, "All 6 files in extraDirs must appear in inspection inventory");
    const binItem = tmpItems.find((i) => i.fileName === "sensor-dump.bin");
    assert.ok(binItem);
    assert.ok(binItem.status === "unsupported" || binItem.status === "corrupted");
    assert.ok(binItem.errorReason && binItem.errorReason.length > 0);

    // Stage 2, 3, 4: Run Full Pipeline (Extraction -> Cleaning -> Chunking -> SQLite FTS5 + Embeddings)
    const report = await runOpenSourceKnowledgePipeline({ extraDirs: [tmpDir] });
    const pipelineInv = listDatasetInventoryFiles(500).filter((f) => f.filePath.startsWith(tmpDir));
    for (const row of pipelineInv) {
      if (row.datasetId) createdDatasetIds.push(row.datasetId);
    }

    assert.ok(report.datasetCount >= 5, `Expected >= 5 indexed datasets, got ${report.datasetCount}`);
    assert.ok(report.indexedChunks >= 6);
    assert.equal(report.ftsConsistent, true);
    assert.ok(
      report.failedAndUnsupportedFiles.some((f) => f.fileName === "sensor-dump.bin"),
      "Unsupported .bin file must never be silently skipped"
    );
    assert.ok(
      report.failedAndUnsupportedFiles.some((f) => f.fileName === "diagram.png"),
      "Unsupported diagram.png inside ZIP must never be silently skipped"
    );

    // Verify original downloaded files remain untouched
    for (const orig of [mdFile, htmlFile, jsonlFile, csvFile, zipFile, unsupportedBin]) {
      assert.equal(fs.existsSync(orig), true, `Original dataset file must NEVER be deleted: ${orig}`);
    }

    // Verify corrupted null-byte record was rejected & HTML <script> was stripped
    const htmlInv = pipelineInv.find((f) => f.fileName === "botany-chloroplast.html");
    assert.ok(htmlInv?.datasetId);
    const htmlRecs = listDatasetRecordsByDataset(htmlInv.datasetId, 0, 50);
    assert.ok(htmlRecs.length >= 1);
    assert.ok(!htmlRecs.some((r) => r.contentText.includes("secretTracker")));

    const mdInv = pipelineInv.find((f) => f.fileName === "solar-physics-guide.md");
    assert.ok(mdInv?.datasetId);
    const mdRecs = listDatasetRecordsByDataset(mdInv.datasetId, 0, 50);
    assert.ok(mdRecs.length >= 2, `Expected multi-chunk splitting for multi-section markdown, got ${mdRecs.length}`);
    // Test real neighbor chunk retrieval across chunks 0 and 1
    const neighborRes0 = getDatasetRecordNeighbors(mdInv.datasetId, 0);
    assert.ok(neighborRes0.next, "Chunk 0 must link to next chunk 1");
    const neighborRes1 = getDatasetRecordNeighbors(mdInv.datasetId, 1);
    assert.ok(neighborRes1.prev, "Chunk 1 must link back to prev chunk 0");

    // Verify multilingual language detection & semantic embeddings
    assert.equal(detectTextLanguageDetailed("Physics kya hai aur gravity kaise kaam karti hai?"), "hinglish");
    assert.equal(detectTextLanguageDetailed("प्रकाश संश्लेषण क्या है?"), "hi");
    const qEmb = computeMultilingualEmbedding("प्रकाश संश्लेषण");
    const semHits = searchDatasetRecordsSemanticCandidates(qEmb, { limit: 10, minScore: 0.15 });
    assert.ok(semHits.length >= 1, "Multilingual semantic search should match chlorophyll/photosynthesis chunks");

    // Persistence verification across SQLite close & restart
    closeAetherDatabase();
    const reboot = initializeAetherDatabase();
    assert.equal(reboot.ok, true);
    assert.ok(searchDatasetRecordsFts([uniqueTag], 5).length >= 1);

    // Stage 5 & 6: Offline Answers WITHOUT Cloud LLM across Factual, Definition, Comparison, Calculation, Multi-step, Multilingual, Follow-up, and Hallucination Trap

    // A) Factual question from ingested HTML
    const factual = await answerWithSelfAnsweringEngine({
      query: "What pigments do plant chloroplasts use during photosynthesis?",
      allowCloudLlm: false,
      allowLocalLlm: false,
      strictOffline: true,
    });
    assert.equal(factual.answered, true);
    assert.equal(factual.usedCloudLlm, false);
    assert.equal(factual.offlineCompliant, true);
    assert.match(factual.answer, /chlorophyll/i);
    assert.ok(factual.answer.includes("**Metadata & Attribution:**"));

    // B) Definition question from CSV
    const defRes = await answerWithSelfAnsweringEngine({
      query: "What is LiDAR used for in robotics?",
      allowCloudLlm: false,
      allowLocalLlm: false,
      strictOffline: true,
    });
    assert.equal(defRes.answered, true);
    assert.match(defRes.answer, /laser|SLAM/i);

    // C) Comparison question combining JSONL + nested ZIP JSON records
    const compRes = await answerWithSelfAnsweringEngine({
      query: "Compare classical computer and quantum computer",
      allowCloudLlm: false,
      allowLocalLlm: false,
      strictOffline: true,
    });
    assert.equal(compRes.answered, true);
    assert.equal(compRes.queryType, "comparison");
    assert.match(compRes.answer, /qubit|superposition/i);
    assert.match(compRes.answer, /binary|von Neumann|deterministic/i);

    // D) Calculation question (Hinglish & English)
    const calcRes = await answerWithSelfAnsweringEngine({
      query: "What is 15% of 480?",
      allowCloudLlm: false,
      allowLocalLlm: false,
      strictOffline: true,
    });
    assert.equal(calcRes.answered, true);
    assert.equal(calcRes.methodUsed, "deterministic_math");
    assert.match(calcRes.answer, /72/);

    // E) Multi-step question
    const multiRes = await answerWithSelfAnsweringEngine({
      query: "1. Explain LiDAR in robotics 2. Explain PID controller in actuators",
      allowCloudLlm: false,
      allowLocalLlm: false,
      strictOffline: true,
    });
    assert.equal(multiRes.answered, true);
    assert.equal(multiRes.queryType, "multi_step");
    assert.match(multiRes.answer, /laser|SLAM/i);
    assert.match(multiRes.answer, /proportional|integral/i);

    // F) Hindi (Devanagari) & Roman Hinglish questions
    const hindiRes = await answerWithSelfAnsweringEngine({
      query: "प्रकाश संश्लेषण क्या है?",
      allowCloudLlm: false,
      allowLocalLlm: false,
      strictOffline: true,
    });
    assert.equal(hindiRes.answered, true);
    assert.equal(hindiRes.responseLanguage, "hi");
    assert.match(hindiRes.answer, /(प्रकाश|क्लोरोफिल|chlorophyll|photosynthesis)/i);

    const hinglishRes = await answerWithSelfAnsweringEngine({
      query: "Photosynthesis kya hai aur chloroplasts kaise kaam karte hain?",
      allowCloudLlm: false,
      allowLocalLlm: false,
      strictOffline: true,
    });
    assert.equal(hinglishRes.answered, true);
    assert.equal(hinglishRes.responseLanguage, "hinglish");
    assert.match(hinglishRes.answer, /Local Datasets ke basis par jawab/i);
    assert.match(hinglishRes.answer, /chlorophyll/i);

    // G) Follow-up with conversation history
    const followUpRes = await answerWithSelfAnsweringEngine({
      query: "Explain more about this in detail",
      history: [
        { role: "user", content: "What does LiDAR do in robotics?" },
        { role: "assistant", content: defRes.answer },
      ],
      allowCloudLlm: false,
      allowLocalLlm: false,
      strictOffline: true,
    });
    assert.equal(followUpRes.answered, true);
    assert.equal(followUpRes.queryType, "follow_up");
    assert.match(followUpRes.answer, /LiDAR|laser|SLAM/i);

    // H) Hallucination trap -> MUST NOT fabricate
    const trapRes = await answerWithSelfAnsweringEngine({
      query: "What is the exact serial number of HyperChip-Z9999 on planet Zorgon-Prime-9?",
      allowCloudLlm: false,
      allowLocalLlm: false,
      strictOffline: true,
      recordGapIfUnfound: false,
    });
    assert.equal(trapRes.answered, false);
    assert.equal(trapRes.methodUsed, "not_found");

    // Stage 8: Permanent Integration via AETHER Central Brain & AERIS Chat offline
    const aerisTurn = await executeAetherBrainTurn({
      messages: [
        {
          role: "user",
          content: "What pigments do plant chloroplasts use during photosynthesis?",
        },
      ],
      activeCompanion: "aeris",
      webSearch: false,
      forceOffline: true,
    });
    assert.equal(aerisTurn.ok, true);
    assert.match(aerisTurn.reply, /chlorophyll/i);
    assert.doesNotMatch(aerisTurn.reply, /configure GEMINI_API_KEY/i);
  } finally {
    // Restore env
    if (prevEnv.GEMINI_API_KEY !== undefined) process.env.GEMINI_API_KEY = prevEnv.GEMINI_API_KEY;
    if (prevEnv.OPENAI_API_KEY !== undefined) process.env.OPENAI_API_KEY = prevEnv.OPENAI_API_KEY;
    if (prevEnv.ANTHROPIC_API_KEY !== undefined) process.env.ANTHROPIC_API_KEY = prevEnv.ANTHROPIC_API_KEY;
    if (prevEnv.GROQ_API_KEY !== undefined) process.env.GROQ_API_KEY = prevEnv.GROQ_API_KEY;
    if (prevEnv.OPENROUTER_API_KEY !== undefined) process.env.OPENROUTER_API_KEY = prevEnv.OPENROUTER_API_KEY;
    if (prevEnv.DEEPSEEK_API_KEY !== undefined) process.env.DEEPSEEK_API_KEY = prevEnv.DEEPSEEK_API_KEY;

    for (const id of [...new Set(createdDatasetIds)]) {
      try {
        purgeDatasetPermanently(id);
      } catch {
        // Ignore cleanup errors
      }
    }
    try {
      const db = initializeAetherDatabase();
      if (db.ok) {
        const { getAetherDatabase } = await import("./database.ts");
        getAetherDatabase()
          .prepare("DELETE FROM dataset_inventory_files WHERE file_path LIKE ?")
          .run(`${tmpDir}%`);
      }
    } catch {
      // Ignore cleanup errors
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
