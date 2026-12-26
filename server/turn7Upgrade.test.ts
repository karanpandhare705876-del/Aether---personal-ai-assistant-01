import test from "node:test";
import assert from "node:assert/strict";
import {
  classifySearchIntent,
  decomposeSearchQueries,
  detectSourceConflicts,
  getGoogleServicesCatalog,
  isSimpleDefinitionQuery,
  normalizeSearchQuery,
  performLiveWebSearch,
  searchGeminiGoogleGrounding,
  type WebSearchResult,
} from "./webSearch.ts";
import { searchUniversalKnowledge } from "./universalLearning.ts";
import {
  synthesizeWebSearchAnswer,
  tryFinancialAndQuantitativeCalculation,
} from "./extractiveNlgEngine.ts";

test("Hinglish typo normalization fixes 'Chatbot kay he' and stops English grammar KB leakage", () => {
  assert.equal(normalizeSearchQuery("Chatbot kay he"), "what is Chatbot");
  assert.equal(
    normalizeSearchQuery("web par search karo python kya hai"),
    "what is python"
  );
  assert.equal(isSimpleDefinitionQuery("Chatbot kay he"), true);
  assert.equal(classifySearchIntent("Chatbot kay he"), "general");

  const subQueries = decomposeSearchQueries("Chatbot kay he");
  assert.ok(subQueries.some((q) => /chatbot/i.test(q)));
  assert.ok(
    subQueries.every((q) => !/official docs github/i.test(q)),
    `Unexpected noisy sub-queries: ${JSON.stringify(subQueries)}`
  );

  const kbHits = searchUniversalKnowledge("Chatbot kay he", 3);
  for (const hit of kbHits) {
    assert.ok(
      !/english modal verbs|12 tense overview|creative writing/i.test(hit.entry.title),
      `Unrelated KB entry leaked for 'Chatbot kay he': ${hit.entry.title}`
    );
  }
});

test("synthesizeWebSearchAnswer blocks unrelated internal KB leakage and deduplicates conflict timelines", () => {
  const sampleResults: WebSearchResult[] = [
    {
      title: "Chatbot — Wikipedia",
      url: "https://en.wikipedia.org/wiki/Chatbot",
      snippet:
        "A chatbot is a software application or web interface designed to mimic human conversation through text or voice interactions.",
      excerpt:
        "Modern chatbots often use natural language processing and large language models. They were widely deployed from 2019 through 2024 in customer support.",
      keyFacts: [
        "A chatbot mimics human conversation via text or voice interfaces.",
      ],
      source: "Wikipedia",
      publishedAt: "2020-03-01",
      reliabilityScore: 89,
      reliabilityTier: "Primary / Reference",
      retrievedAt: Date.now(),
    },
    {
      title: "IBM: What is a chatbot?",
      url: "https://www.ibm.com/topics/chatbots",
      snippet:
        "Chatbots simulate human conversation with end users using rules or AI, launched across enterprise apps in 2017, 2021, and 2023.",
      source: "Web",
      publishedAt: "2021-05-10",
      reliabilityScore: 84,
      reliabilityTier: "Technical / Verified",
      retrievedAt: Date.now(),
    },
    {
      title: "Google Cloud: Chatbot overview",
      url: "https://cloud.google.com/use-cases/chatbots",
      snippet:
        "A chatbot interprets user questions and automates answers in 2026.",
      source: "Web",
      publishedAt: "2026-01-12",
      reliabilityScore: 86,
      reliabilityTier: "Technical / Verified",
      retrievedAt: Date.now(),
    },
  ];

  const synthesized = synthesizeWebSearchAnswer("Chatbot kay he", sampleResults, {
    internalKnowledge: [
      {
        title: "English Modal Verbs: can, could, should, must, might",
        domain: "Languages & Multilingual Communication",
        content: "Modals take base verb form ('should go', never 'should to go').",
      },
    ],
    // Simulate a slightly different timeline string from a wider slice
    conflictNotes: [
      "Sources reference multiple timelines (2017, 2019, 2020, 2021, 2023, 2024); verify dates on cited links.",
    ],
  });

  assert.match(synthesized, /\*\*Direct Answer:\*\*/);
  assert.match(synthesized, /chatbot/i);
  assert.doesNotMatch(synthesized, /Modals take base verb/i);
  assert.doesNotMatch(synthesized, /English Modal Verbs/i);
  assert.match(synthesized, /\*\*Verified Findings:\*\*/);
  assert.match(synthesized, /\*\*Important Details:\*\*/);
  assert.match(synthesized, /\*\*Reliability \/ Confidence:\*\*/);
  assert.match(synthesized, /\*\*\[Live Web Evidence\]\*\*/);

  const timelineMatches = synthesized.match(/multiple timelines/gi) ?? [];
  assert.equal(
    timelineMatches.length,
    1,
    `Expected exactly 1 deduplicated timeline note, found ${timelineMatches.length}`
  );
});

test("Conflict detection flags numeric disagreements and calculator computes accurately", () => {
  const conflicts = detectSourceConflicts([
    {
      title: "Store A",
      url: "https://example.com/a",
      snippet: "Widget Alpha costs ₹49,999 in India.",
      source: "Web",
    },
    {
      title: "Store B",
      url: "https://example.com/b",
      snippet: "Widget Alpha costs ₹59,999 in India.",
      source: "Web",
    },
  ]);
  assert.ok(conflicts.some((c) => /numeric discrepancy/i.test(c)));

  const calc = tryFinancialAndQuantitativeCalculation("18% of 2500");
  assert.ok(calc && calc.includes("450"));
});

test("Offline/search failure returns honest empty result without fabricating facts", async () => {
  const res = await performLiveWebSearch("latest news today", { forceOffline: true });
  assert.equal(res.results.length, 0);
  assert.ok(res.errors.length >= 1);
  assert.match(res.errors[0], /offline/i);
});

test("Google services catalog reports honest status and Gemini grounding degrades cleanly without key", async () => {
  const catalog = getGoogleServicesCatalog();
  const names = catalog.map((c) => c.id);
  assert.ok(names.includes("gemini_google_search_grounding"));
  assert.ok(names.includes("google_custom_search"));
  assert.ok(names.includes("google_knowledge_graph"));
  assert.ok(names.includes("google_maps_grounding"));
  assert.ok(names.includes("google_workspace"));
  assert.ok(names.includes("google_trends"));

  const trends = catalog.find((c) => c.id === "google_trends")!;
  assert.equal(trends.configured, false);
  assert.equal(trends.pricingTier, "no_official_public_api");

  if (!process.env.GEMINI_API_KEY?.trim()) {
    const geminiSearch = catalog.find((c) => c.id === "gemini_google_search_grounding")!;
    assert.equal(geminiSearch.configured, false);
    const results = await searchGeminiGoogleGrounding("what is a chatbot");
    assert.deepEqual(results, []);
  }
});

test("Live end-to-end 'Chatbot kay he' search returns clean Chatbot definition without npm or grammar noise", async () => {
  const live = await performLiveWebSearch("Chatbot kay he", { readTopPages: true });
  console.log("LIVE 'Chatbot kay he' providersSucceeded:", live.providersSucceeded);
  console.log("LIVE 'Chatbot kay he' top 4:", live.results.slice(0, 4).map((r) => `${r.source}: ${r.title}`));
  if (live.results.length > 0) {
    assert.ok(
      live.results.every((r) => r.source !== "npm" && r.source !== "PyPI"),
      `Unexpected package registry result on definition query: ${JSON.stringify(live.results.map((r) => r.source))}`
    );
    const answer = synthesizeWebSearchAnswer("Chatbot kay he", live.results);
    assert.match(answer, /chatbot/i);
    assert.doesNotMatch(answer, /Modals take base verb/i);
    assert.doesNotMatch(answer, /English Modal Verbs/i);
    assert.ok((answer.match(/multiple timelines/gi) ?? []).length <= 1);
  }
});
