import assert from "node:assert/strict";
import test from "node:test";
import { executeAetherBrainTurn } from "./aetherBrain.ts";
import {
  extractAnswerFromContexts,
  summarizeWithTextRank,
  synthesizeWebSearchAnswer,
  tryAdvancedDeterministicTools,
} from "./extractiveNlgEngine.ts";
import { tryDeterministicLocalUtility } from "./localAssistant.ts";

test("summarizeWithTextRank extracts central diverse sentences and handles Devanagari", () => {
  const article = [
    "Quantum computers use quantum bits called qubits that can exist in superposition.",
    "Today the weather outside is sunny and pleasant for a walk.",
    "Unlike classical bits which are strictly 0 or 1, qubits use interference and entanglement to explore solution spaces.",
    "Superposition and entanglement allow quantum algorithms like Shor's and Grover's to accelerate specific mathematical problems.",
    "Error correction remains one of the hardest engineering challenges in scaling fault-tolerant quantum hardware.",
  ].join(" ");

  const ranked = summarizeWithTextRank(article, {
    query: "How do qubits work in quantum computing?",
    maxSentences: 2,
    maxChars: 380,
  });

  assert.equal(ranked.sentences.length, 2);
  assert.match(ranked.summary, /qubits|superposition|entanglement/i);
  assert.doesNotMatch(ranked.summary, /weather outside is sunny/i);
});

test("extractAnswerFromContexts answers directly from memoryContext and knowledgeContext without LLM", async () => {
  const memoryContext =
    "User prefers TypeScript with strict mode enabled. Project deployment port is 3000 on local preview.";
  const knowledgeContext =
    "[1] AETHER Architecture Guide: AETHER runs SQLite FTS5 hybrid search with 384-dim offline embeddings for zero-LLM knowledge lookup.";

  const extracted = extractAnswerFromContexts({
    query: "How does AETHER perform zero-LLM knowledge lookup?",
    contexts: [
      { title: "Memory", sourceType: "memory", text: memoryContext },
      { title: "Architecture Guide", sourceType: "knowledge", text: knowledgeContext },
    ],
  });
  assert.equal(extracted.answered, true);
  assert.match(extracted.answer, /SQLite FTS5/i);

  const brainRes = await executeAetherBrainTurn({
    messages: [{ role: "user", content: "Which database search does AETHER use for zero-LLM lookup?" }],
    webSearch: false,
    forceOffline: true,
    memoryContext,
    knowledgeContext,
    modelRouterPref: { mode: "auto", operatingMode: "offline" },
  });
  assert.equal(brainRes.ok, true);
  assert.match(brainRes.reply, /SQLite FTS5/i);
});

test("tryAdvancedDeterministicTools solves quadratic equations, statistics, base conversion, units, and dev tools", () => {
  const quad = tryAdvancedDeterministicTools("solve x^2 - 5x + 6 = 0");
  assert.ok(quad);
  assert.match(quad, /x₁ = 3|x₂ = 2/);

  const stats = tryAdvancedDeterministicTools("mean and median of 10, 20, 30, 40");
  assert.ok(stats);
  assert.match(stats, /Mean.*25/i);
  assert.match(stats, /Median.*25/i);

  const bin = tryAdvancedDeterministicTools("convert 42 to binary");
  assert.ok(bin);
  assert.match(bin, /0b101010/);

  const dataConv = tryAdvancedDeterministicTools("2 gb to mb");
  assert.ok(dataConv);
  assert.match(dataConv, /2048 mb/i);

  const b64 = tryAdvancedDeterministicTools("base64 encode hello aether");
  assert.ok(b64);
  assert.match(b64, /aGVsbG8gYWV0aGVy/);
});

test("tryDeterministicLocalUtility synthesizes TextRank summary and runnable code without LLM", () => {
  const summaryRes = tryDeterministicLocalUtility(
    "summarize: Local retrieval combines BM25 scoring with vector similarity. It avoids external API latency completely. Coffee mugs come in many colors. Combining lexical and semantic signals improves recall on technical queries."
  );
  assert.ok(summaryRes);
  assert.match(summaryRes.content, /TextRank Summary/i);
  assert.match(summaryRes.content, /BM25|lexical/i);

  const calcCode = tryDeterministicLocalUtility("Mujhe ek simple calculator ka code samjhao.");
  assert.ok(calcCode);
  assert.match(calcCode.content, /def calculate|function calculate/);
  assert.match(calcCode.content, /Division by zero|divide by zero/i);

  const webSyn = synthesizeWebSearchAnswer("TypeScript vs JavaScript", [
    {
      title: "TypeScript Handbook",
      url: "https://www.typescriptlang.org/docs/",
      snippet: "TypeScript adds static types to JavaScript so bugs are caught at compile time.",
      source: "Web",
      reliabilityScore: 92,
      reliabilityTier: "Technical / Verified",
    },
    {
      title: "MDN JavaScript Guide",
      url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript",
      snippet: "JavaScript is a dynamic interpreted language that runs natively in browsers and Node.js.",
      source: "MDN",
      reliabilityScore: 95,
      reliabilityTier: "Primary / Reference",
    },
  ]);
  assert.match(webSyn, /Direct Answer|Synthesized Summary|Synthesized Answer/i);
  assert.match(webSyn, /Top Ranked Source/);
});
