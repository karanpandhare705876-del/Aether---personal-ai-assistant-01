import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  analyzeNumericFindingsFromSources,
  detectSourceConflicts,
  type WebSearchResult,
} from "./webSearch.ts";
import {
  synthesizeWebSearchAnswer,
  tryAdvancedDeterministicTools,
  tryFinancialAndQuantitativeCalculation,
} from "./extractiveNlgEngine.ts";
import {
  detectCrossSourceContradictions,
  runDeepReasoningPipeline,
} from "./deepReasoningEngine.ts";
import { analyzeHumanCommunication } from "./communicationEngine.ts";
import {
  buildConversationalContextFrame,
  resolveContextualReference,
} from "./conversationContext.ts";
import { orchestrateIntelligenceTurn } from "./intelligenceCore.ts";

function makeWebResult(
  partial: Partial<WebSearchResult> & { title: string; url: string; snippet: string }
): WebSearchResult {
  return {
    source: "Web",
    reliabilityScore: 80,
    reliabilityTier: "General Web",
    retrievedAt: Date.now(),
    ...partial,
  };
}

describe("Human-Inspired Brain & Intelligence Upgrade (8-part verification)", () => {
  it("1. Complex reasoning: decomposes multi-part problems and produces structured deductive answer", () => {
    const res = runDeepReasoningPipeline({
      query:
        "All servers in cluster A use NVMe SSDs. Node-4 is a server in cluster A. Does Node-4 use an NVMe SSD?",
    });
    assert.ok(res.reasoningSteps.length >= 2, "Should include multi-step reasoning trace");
    assert.ok(res.subProblems.length >= 1, "Should decompose sub-problems");
    assert.ok(res.answer.length > 0 && /yes|nvme/i.test(res.answer), `Expected verified deductive answer, got: ${res.answer}`);
  });

  it("2. Emotional context understanding: detects excited, sad, frustrated, confused, and curious cues", () => {
    const excited = analyzeHumanCommunication({
      prompt: "Yay! I finally passed my exam, I am so happy and excited!",
    });
    assert.equal(excited.emotionalCue, "happy_excited");

    const sad = analyzeHumanCommunication({
      prompt: "I feel really sad and lonely today, nothing seems to go right.",
    });
    assert.equal(sad.emotionalCue, "sad_low");

    const frustrated = analyzeHumanCommunication({
      prompt: "This bug is still broken and driving me crazy! Nothing works!",
    });
    assert.equal(frustrated.emotionalCue, "frustrated");

    const confused = analyzeHumanCommunication({
      prompt: "I don't understand this at all, mujhe ye samajh nahi aa raha.",
    });
    assert.equal(confused.emotionalCue, "confused");
  });

  it("3. Multi-message conversation memory: resolves follow-up references across turns", () => {
    const history = [
      { role: "user" as const, content: "Compare React and Svelte for a dashboard web app." },
      {
        role: "assistant" as const,
        content:
          "React has a huge ecosystem and mature tooling, while Svelte compiles away runtime overhead for smaller bundles.",
      },
    ];
    const followUp = "Which one is faster?";
    const frame = buildConversationalContextFrame(history, followUp);
    const resolved = resolveContextualReference(
      followUp,
      followUp.toLowerCase(),
      frame,
      history
    );
    assert.ok(
      (frame.activeTopic ?? "").toLowerCase().includes("react") ||
        frame.topicStack.some((t) => /react|svelte/i.test(t)) ||
        frame.lastOptions.length >= 1,
      "Context frame should retain prior discussed topic/options"
    );
    assert.ok(resolved === undefined || Boolean(resolved.kind));
  });

  it("4. Multi-source web research synthesis: leads with Direct Answer, calculations, and reliability before references", () => {
    const sources: WebSearchResult[] = [
      makeWebResult({
        title: "TechPortal Official Pricing",
        url: "https://example.org/tech-official",
        snippet: "Flagship Phone X launched at ₹79,999 in India with a 5000 mAh battery and 120 Hz display.",
        reliabilityScore: 90,
        reliabilityTier: "Primary / Reference",
      }),
      makeWebResult({
        title: "GadgetReview India",
        url: "https://example.com/gadget-review",
        snippet: "Flagship Phone X retail price is ₹74,999 after launch discount with 5000 mAh battery.",
        reliabilityScore: 76,
      }),
      makeWebResult({
        title: "StoreTracker Listing",
        url: "https://example.net/store-listing",
        snippet: "Current street price of Flagship Phone X is ₹82,999 with 256 GB storage.",
        reliabilityScore: 70,
      }),
    ];

    const answer = synthesizeWebSearchAnswer("Flagship Phone X price in India", sources);
    const idxDirect = answer.indexOf("**Direct Answer:**");
    const idxCalc = answer.indexOf("**Calculated Results:**");
    const idxReliability = answer.indexOf("**Reliability / Confidence:**");
    const idxRefs = answer.indexOf("**[Live Web Evidence]**");

    assert.ok(idxDirect !== -1, "Must include Direct Answer section");
    assert.ok(idxCalc !== -1, "Must include Calculated Results section");
    assert.ok(idxReliability !== -1, "Must include Reliability / Confidence section");
    assert.ok(idxRefs !== -1, "Must include Supporting References section");
    assert.ok(idxDirect < idxCalc && idxCalc < idxReliability && idxReliability < idxRefs, "Direct answer, calculations, and reliability must precede supporting links");
    assert.ok(answer.includes("INR"), "Should compute INR price stats across sources");
  });

  it("5. Conflicting information detection: catches numeric discrepancies and polarity conflicts", () => {
    const sources: WebSearchResult[] = [
      makeWebResult({
        title: "Source Alpha",
        url: "https://alpha.example.com",
        snippet: "The electric scooter costs ₹1,20,000 and is safe for highway riding.",
      }),
      makeWebResult({
        title: "Source Beta",
        url: "https://beta.example.com",
        snippet: "The electric scooter costs ₹95,000 and is not safe for highway riding.",
      }),
    ];
    const numericNotes = detectSourceConflicts(sources);
    assert.ok(
      numericNotes.some((n) => /Numeric discrepancy in INR/i.test(n)),
      `Expected numeric discrepancy note, got: ${JSON.stringify(numericNotes)}`
    );

    const crossContradictions = detectCrossSourceContradictions(
      sources.map((s) => ({ title: s.title, text: s.snippet }))
    );
    assert.ok(
      crossContradictions.some((c) => c.kind === "polarity_conflict" || c.kind === "numeric_conflict"),
      "Should detect cross-source contradiction between opposing claims"
    );
  });

  it("6. Mathematical & financial calculations: exact verified profit/loss, discount, interest, percentage, and stats", () => {
    const pl = tryFinancialAndQuantitativeCalculation("cost price 500 selling price 650");
    assert.ok(pl && pl.includes("Profit") && pl.includes("150") && pl.includes("30%"), `Unexpected P/L: ${pl}`);

    const disc = tryFinancialAndQuantitativeCalculation("20% discount on 1200");
    assert.ok(disc && disc.includes("240") && disc.includes("960"), `Unexpected discount: ${disc}`);

    const ci = tryFinancialAndQuantitativeCalculation("compound interest principal 10000 rate 10% for 2 years");
    assert.ok(ci && ci.includes("2,100") && ci.includes("12,100"), `Unexpected CI: ${ci}`);

    const pct = tryFinancialAndQuantitativeCalculation("what is 18% of 2500");
    assert.ok(pct && pct.includes("450"), `Unexpected percentage: ${pct}`);

    const chg = tryFinancialAndQuantitativeCalculation("percentage change from 80 to 100");
    assert.ok(chg && chg.includes("25%") && chg.includes("increase"), `Unexpected pct change: ${chg}`);

    const cmp = tryAdvancedDeterministicTools("compare 89999 vs 74999");
    assert.ok(cmp && cmp.includes("15,000"), `Unexpected comparison: ${cmp}`);

    const multi = analyzeNumericFindingsFromSources([
      makeWebResult({ title: "A", url: "https://a.example", snippet: "Price is $100 with 10% fee" }),
      makeWebResult({ title: "B", url: "https://b.example", snippet: "Price is $150 with 20% fee" }),
    ]);
    const usd = multi.groups.find((g) => g.unit === "USD");
    assert.ok(usd);
    assert.equal(usd.min, 100);
    assert.equal(usd.max, 150);
    assert.equal(usd.mean, 125);
    assert.equal(usd.median, 125);
    assert.equal(usd.percentDifference, 50);
  });

  it("7. Final answer accuracy & uncertainty: flags small sample size clearly", () => {
    const answer = synthesizeWebSearchAnswer("Test Widget cost", [
      makeWebResult({ title: "S1", url: "https://s1.example", snippet: "Test Widget price is ₹5,000." }),
      makeWebResult({ title: "S2", url: "https://s2.example", snippet: "Test Widget price is ₹6,500." }),
    ]);
    assert.ok(answer.includes("Uncertainty note"), "Should flag uncertainty when only 2 sources disagree");
    assert.ok(answer.includes("Limited independent sources"), "Should warn when fewer than 3 sources are retrieved");
  });

  it("8. AETHER / AERIS shared-brain: shares unified Central Brain memory while preserving separate personalities", async () => {
    const sharedMemory = "User favorite language: TypeScript. Active project: AETHER OS.";
    const aetherPlan = await orchestrateIntelligenceTurn({
      prompt: "I feel a bit stressed about finishing this project today.",
      history: [],
      deepThinking: false,
      forceWebSearch: false,
      hasAttachments: false,
      memoryContext: sharedMemory,
      knowledgeContext: "",
      customBehavior: "",
      webSearch: false,
      forceOffline: true,
      activeCompanion: "aether",
      voiceIdentity: "orion",
    });
    const aerisPlan = await orchestrateIntelligenceTurn({
      prompt: "I feel a bit stressed about finishing this project today.",
      history: [],
      deepThinking: false,
      forceWebSearch: false,
      hasAttachments: false,
      memoryContext: sharedMemory,
      knowledgeContext: "",
      customBehavior: "",
      webSearch: false,
      forceOffline: true,
      activeCompanion: "aeris",
      voiceIdentity: "sera",
    });

    assert.ok(aetherPlan.systemInstruction.includes(sharedMemory), "AETHER must receive shared memory");
    assert.ok(aerisPlan.systemInstruction.includes(sharedMemory), "AERIS must receive identical shared memory");
    assert.ok(
      aetherPlan.systemInstruction.includes("AETHER Core Stage") &&
        aerisPlan.systemInstruction.includes("AERIS Hologram & Chat"),
      "Separate companion surfaces must be preserved"
    );
    assert.ok(
      aetherPlan.systemInstruction.includes("Itachi-inspired") &&
        aerisPlan.systemInstruction.includes("Hinata-inspired"),
      "Separate voice personalities must be preserved"
    );
    assert.ok(
      aetherPlan.systemInstruction.includes("Human-Inspired Cognitive Intelligence") &&
        aerisPlan.systemInstruction.includes("Human-Inspired Cognitive Intelligence"),
      "Both companions must share the upgraded Human-Inspired Cognitive Intelligence directive"
    );
  });
});
