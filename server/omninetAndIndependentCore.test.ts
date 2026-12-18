import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aether-omninet-test-"));
process.env.AETHER_DATA_DIR = TEST_DATA_DIR;

const { executeAetherBrainTurn } = await import("./aetherBrain.ts");
const { synthesizeWebSearchAnswer } = await import("./extractiveNlgEngine.ts");
const {
  checkRobotsTxtPermission,
  parseRobotsTxtPolicy,
  performLiveWebSearch,
  readPublicWebpage,
  searchGoogleCustomSearch,
} = await import("./webSearch.ts");

after(() => {
  try {
    fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  } catch {
    // Non-fatal temp cleanup
  }
});

const FORBIDDEN_LLM_DIAGNOSTIC_RE =
  /No active Generative LLM|GEMINI_API_KEY|OpenAI API key|Groq missing|Ollama not connected|Missing LLM dependency/i;

test("Independent Non-LLM engine answers networking, math, multi-turn, Hindi/Hinglish, and unsupported questions cleanly with 0 LLMs", async () => {
  const net = await executeAetherBrainTurn({
    messages: [{ role: "user", content: "What is a network?" }],
    webSearch: false,
    modelRouterPref: { mode: "auto", operatingMode: "auto" },
  });
  assert.equal(net.ok, true);
  assert.match(net.reply, /network/i);
  assert.match(net.reply, /nodes|devices|protocol|data/i);
  assert.doesNotMatch(net.reply, FORBIDDEN_LLM_DIAGNOSTIC_RE);

  const simpleNet = await executeAetherBrainTurn({
    messages: [{ role: "user", content: "Explain computer networks in simple language." }],
    webSearch: false,
    modelRouterPref: { mode: "auto", operatingMode: "auto" },
  });
  assert.equal(simpleNet.ok, true);
  assert.match(simpleNet.reply, /computer network|connected|share/i);
  assert.doesNotMatch(simpleNet.reply, FORBIDDEN_LLM_DIAGNOSTIC_RE);

  const lanWan = await executeAetherBrainTurn({
    messages: [{ role: "user", content: "What is the difference between LAN and WAN?" }],
    webSearch: false,
    modelRouterPref: { mode: "auto", operatingMode: "auto" },
  });
  assert.equal(lanWan.ok, true);
  assert.match(lanWan.reply, /LAN/i);
  assert.match(lanWan.reply, /WAN/i);
  assert.doesNotMatch(lanWan.reply, FORBIDDEN_LLM_DIAGNOSTIC_RE);

  const stepFollowUp = await executeAetherBrainTurn({
    messages: [
      { role: "user", content: "What is the difference between LAN and WAN?" },
      { role: "assistant", content: lanWan.reply },
      { role: "user", content: "Explain this step by step." },
    ],
    webSearch: false,
    modelRouterPref: { mode: "auto", operatingMode: "auto" },
  });
  assert.equal(stepFollowUp.ok, true);
  assert.match(stepFollowUp.reply, /1\.|Step/i);
  assert.match(stepFollowUp.reply, /LAN|WAN|network/i);
  assert.doesNotMatch(stepFollowUp.reply, FORBIDDEN_LLM_DIAGNOSTIC_RE);

  const math = await executeAetherBrainTurn({
    messages: [{ role: "user", content: "What is 25 × 48?" }],
    webSearch: false,
    modelRouterPref: { mode: "auto", operatingMode: "auto" },
  });
  assert.equal(math.ok, true);
  assert.match(math.reply, /1200|1,200/);
  assert.doesNotMatch(math.reply, FORBIDDEN_LLM_DIAGNOSTIC_RE);

  const hindiHinglish = await executeAetherBrainTurn({
    messages: [
      {
        role: "user",
        content: "What is a computer network? Answer in Hindi and Hinglish.",
      },
    ],
    webSearch: false,
    modelRouterPref: { mode: "auto", operatingMode: "auto" },
  });
  assert.equal(hindiHinglish.ok, true);
  assert.match(hindiHinglish.reply, /[\u0900-\u097F]/, "Expected Devanagari Hindi script");
  assert.match(hindiHinglish.reply, /Hinglish|hai|hoti|hain|devices/i);
  assert.doesNotMatch(hindiHinglish.reply, FORBIDDEN_LLM_DIAGNOSTIC_RE);

  const unsupported = await executeAetherBrainTurn({
    messages: [
      {
        role: "user",
        content: "What is my private Wi-Fi router password taped under my desk right now?",
      },
    ],
    webSearch: false,
    forceOffline: true,
    modelRouterPref: { mode: "auto", operatingMode: "offline" },
  });
  assert.equal(unsupported.ok, true);
  assert.match(unsupported.reply, /cannot|don't have|outside|enable Web Search|paste/i);
  assert.doesNotMatch(unsupported.reply, FORBIDDEN_LLM_DIAGNOSTIC_RE);
});

test("OMNINET robots.txt policy parser and webpage reader enforce Disallow rules safely", async () => {
  const wildcardRobots = [
    "User-agent: *",
    "Disallow: /private",
    "Allow: /private/public-guide",
  ].join("\n");

  const botRobots = [
    "User-agent: aether",
    "Disallow: /restricted-bot",
  ].join("\n");

  assert.equal(parseRobotsTxtPolicy(wildcardRobots, "/docs/intro").allowed, true);
  assert.equal(parseRobotsTxtPolicy(wildcardRobots, "/private/secrets").allowed, false);
  assert.equal(parseRobotsTxtPolicy(wildcardRobots, "/private/public-guide").allowed, true);
  assert.equal(parseRobotsTxtPolicy(botRobots, "/restricted-bot/data").allowed, false);

  const prevFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith("/robots.txt")) {
      return new Response("User-agent: *\nDisallow: /blocked-area\n", { status: 200 });
    }
    return new Response("<html><title>Ok</title><body><p>Hello world</p></body></html>", {
      status: 200,
      headers: { "Content-Type": "text/html" },
    });
  }) as typeof fetch;

  try {
    const permBlocked = await checkRobotsTxtPermission("https://93.184.216.34/blocked-area/file.html");
    assert.equal(permBlocked.allowed, false);
    assert.match(permBlocked.reason ?? "", /robots\.txt/i);

    const pageBlocked = await readPublicWebpage("https://93.184.216.34/blocked-area/file.html");
    assert.equal(pageBlocked.ok, false);
    assert.match(pageBlocked.reason ?? "", /robots\.txt/i);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test("OMNINET webpage extraction strips Parsoid data-mw JSON attributes and MediaWiki markup artifacts", async () => {
  const { readPublicWebpage } = await import("./webSearch.ts");
  const { synthesizeWebSearchAnswer } = await import("./extractiveNlgEngine.ts");
  const prevFetch = globalThis.fetch;

  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith("/robots.txt")) {
      return new Response("User-agent: *\nAllow: /\n", { status: 200 });
    }
    if (url.startsWith("https://93.184.216.34/wiki/TypeScript_Parsoid")) {
      return new Response(
        [
          "<html><head><title>TypeScript - Wikipedia</title></head><body><main>",
          '<table><tr><td data-mw=\'{"parts":[{"template":{"target":{"wt":"Infobox"},"params":{"developer":{"wt":"[[Anders Hejlsberg]],<br />Luke Hoban"},"released":{"wt":"{{Start date|2012|10|01}}"}}}}]}\'>Microsoft</td></tr></table>',
          "<p>TypeScript is a free and open-source high-level programming language developed by Microsoft that adds static typing with optional type annotations to JavaScript.</p>",
          "<p>TypeScript 5.8 adds checked returns for conditional and indexed access types along with --module nodenext support for require() of ECMAScript modules.</p>",
          "</main></body></html>",
        ].join(""),
        { status: 200, headers: { "Content-Type": "text/html" } }
      );
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;

  try {
    const page = await readPublicWebpage("https://93.184.216.34/wiki/TypeScript_Parsoid");
    assert.equal(page.ok, true);
    assert.ok(page.excerpt && page.excerpt.includes("static typing"));
    assert.doesNotMatch(page.excerpt ?? "", /"wt":|"parts":|\[\[|<br\s*\/?>/i);
    for (const fact of page.keyFacts ?? []) {
      assert.doesNotMatch(fact, /"wt":|"parts":|\[\[|<br\s*\/?>/i);
    }

    const answer = synthesizeWebSearchAnswer("TypeScript 5.8 features", [
      {
        title: "TypeScript - Wikipedia",
        url: "https://93.184.216.34/wiki/TypeScript_Parsoid",
        snippet: "TypeScript adds static typing to JavaScript.",
        source: "Wikipedia",
        excerpt: page.excerpt,
        keyFacts: page.keyFacts,
        retrievedAt: Date.now(),
        reliabilityScore: 89,
      },
    ]);
    assert.match(answer, /static typing|checked returns/i);
    assert.doesNotMatch(answer, /"wt":|"parts":|\[\[|<br\s*\/?>/i);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test("OMNINET Google Custom Search returns empty safely when unconfigured and maps paginated results when configured", async () => {
  const prevKey = process.env.GOOGLE_SEARCH_API_KEY;
  const prevCx = process.env.GOOGLE_SEARCH_CX;
  delete process.env.GOOGLE_SEARCH_API_KEY;
  delete process.env.GOOGLE_SEARCH_CX;

  try {
    const unconfigured = await searchGoogleCustomSearch("TypeScript 5.8 release", {
      maxPages: 1,
    });
    assert.deepEqual(unconfigured, []);

    process.env.GOOGLE_SEARCH_API_KEY = "test-google-key-123";
    process.env.GOOGLE_SEARCH_CX = "test-cx-456";

    const requestedUrls: string[] = [];
    const prevFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      requestedUrls.push(url);
      if (url.startsWith("https://www.googleapis.com/customsearch/v1")) {
        const u = new URL(url);
        const start = Number(u.searchParams.get("start") || "1");
        return new Response(
          JSON.stringify({
            items:
              start === 1
                ? [
                    {
                      title: "TypeScript 5.8 Announcement",
                      link: "https://devblogs.microsoft.com/typescript/announcing-typescript-5-8/",
                      snippet: "TypeScript 5.8 introduces checked returns and Node ESM interop.",
                      pagemap: {
                        metatags: [{ "article:published_time": "2025-03-03T18:00:00Z" }],
                      },
                    },
                    {
                      title: "TypeScript 5.8 Overview",
                      link: "https://www.typescriptlang.org/docs/overview.html",
                      snippet: "Overview of TypeScript compiler improvements.",
                    },
                  ]
                : [
                    {
                      title: "TypeScript Release Notes Page 2",
                      link: "https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-8.html",
                      snippet: "Detailed handbook release notes for TypeScript 5.8.",
                    },
                  ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("{}", { status: 404 });
    }) as typeof fetch;

    try {
      const results = await searchGoogleCustomSearch("TypeScript 5.8 features", {
        maxPages: 2,
        num: 2,
        dateRestrict: "y1",
      });
      assert.equal(results.length, 3);
      assert.equal(results[0].source, "Google Search");
      assert.equal(results[0].publishedAt, "2025-03-03");
      assert.ok(typeof results[0].retrievedAt === "number" && results[0].retrievedAt > 0);
      assert.ok(requestedUrls.some((u) => u.includes("start=3")));
      assert.ok(requestedUrls.some((u) => u.includes("dateRestrict=y1")));
    } finally {
      globalThis.fetch = prevFetch;
    }
  } finally {
    if (prevKey !== undefined) process.env.GOOGLE_SEARCH_API_KEY = prevKey;
    else delete process.env.GOOGLE_SEARCH_API_KEY;
    if (prevCx !== undefined) process.env.GOOGLE_SEARCH_CX = prevCx;
    else delete process.env.GOOGLE_SEARCH_CX;
  }
});

test("OMNINET synthesis distinguishes Internal Knowledge vs Live Web Evidence and enforces Offline web guard", async () => {
  const synth = synthesizeWebSearchAnswer("Compare Node 22 and TypeScript", [
    {
      title: "Node.js 22 Native TypeScript Docs",
      url: "https://nodejs.org/en/learn/typescript/run-natively",
      snippet: "Node.js 22.6+ executes stripped TypeScript syntax directly with type-stripping.",
      source: "Google Search",
      publishedAt: "2025-02-10",
      retrievedAt: Date.now(),
      reliabilityScore: 86,
      reliabilityTier: "Technical / Verified",
    },
  ], {
    internalKnowledge: [
      {
        title: "Internal Node Architecture Note",
        domain: "Backend",
        content: "Our workspace standard uses Node 22 with tsx in dev and node server.ts in production.",
        citation: "Local KB Entry",
      },
    ],
    conflictNotes: ["Older guides from 2023 required ts-node, whereas Node 22 supports native type stripping."],
  });

  assert.match(synth, /\[Internal Knowledge\]/);
  assert.match(synth, /\[Live Web Evidence\]/);
  assert.match(synth, /Retrieved:\s*\d{4}-\d{2}-\d{2}/);
  assert.match(synth, /Source Notes \/ Discrepancies/);

  // Strict Offline mode blocks live internet search even if performLiveWebSearch is called
  const blockedOffline = await performLiveWebSearch("latest node 22", {
    forceOffline: true,
  });
  assert.equal(blockedOffline.results.length, 0);
  assert.ok(blockedOffline.errors.some((e) => /offline/i.test(e)));
});

test("Google Search Vault validates Missing, Invalid, Connection Failed, and Connected statuses without exposing secrets", async () => {
  const {
    connectIntegration,
    disconnectIntegration,
    listIntegrations,
    redactSecrets,
    testIntegrationConnection,
  } = await import("./integrationsVault.ts");

  const prevKey = process.env.GOOGLE_SEARCH_API_KEY;
  const prevCx = process.env.GOOGLE_SEARCH_CX;
  delete process.env.GOOGLE_SEARCH_API_KEY;
  delete process.env.GOOGLE_SEARCH_CX;
  disconnectIntegration("google_search");

  const prevFetch = globalThis.fetch;
  try {
    // 1. Missing Credentials when neither key nor CX is set
    let gs = listIntegrations().find((i) => i.id === "google_search");
    assert.equal(gs?.connected, false);
    assert.equal(gs?.connectionStatus, "missing_credentials");

    // 2. Partial env credentials (API key without CX) still reports missing_credentials accurately
    process.env.GOOGLE_SEARCH_API_KEY = "AIzaSyFakePartialKeyForTestOnly123";
    gs = listIntegrations().find((i) => i.id === "google_search");
    assert.equal(gs?.connected, false);
    assert.equal(gs?.connectionStatus, "missing_credentials");
    assert.match(gs?.statusDetail ?? "", /CX/i);
    delete process.env.GOOGLE_SEARCH_API_KEY;

    // 3. Vault connect requires both key and CX
    assert.throws(
      () => connectIntegration({ id: "google_search", apiKey: "AIzaSyTestKeyOnly1234" }),
      /Search Engine ID \(CX\)/i
    );

    // 4. Connect valid format credentials -> masked in public view, secret never exposed
    const saved = connectIntegration({
      id: "google_search",
      apiKey: "AIzaSyMockGoogleApiKeySecret9999",
      apiSecret: "0123456789abcdef:cxid",
    });
    assert.equal(saved.connected, true);
    assert.equal(saved.connectionStatus, "connected");
    assert.ok(!JSON.stringify(saved).includes("AIzaSyMockGoogleApiKeySecret9999"));
    assert.ok(!JSON.stringify(saved).includes("0123456789abcdef:cxid"));

    // 5. Invalid Google credentials (HTTP 400 API key not valid) -> invalid_credentials
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { message: "API key not valid. Please pass a valid API key." } }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch;
    const testedInvalid = await testIntegrationConnection("google_search");
    assert.equal(testedInvalid.lastTestStatus, "error");
    assert.equal(testedInvalid.connectionStatus, "invalid_credentials");
    assert.match(testedInvalid.lastTestMessage ?? "", /Invalid Credentials/i);

    // 6. Rate-limit / 503 failure -> connection_failed
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { message: "Backend service unavailable." } }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch;
    const testedFailed = await testIntegrationConnection("google_search");
    assert.equal(testedFailed.lastTestStatus, "error");
    assert.equal(testedFailed.connectionStatus, "connection_failed");

    // 7. Valid response -> Connected
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ items: [{ title: "AETHER", link: "https://example.org" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch;
    const testedOk = await testIntegrationConnection("google_search");
    assert.equal(testedOk.lastTestStatus, "ok");
    assert.equal(testedOk.connectionStatus, "connected");

    // Secret redaction strips Google key= and cx= query parameters cleanly
    const cleanUrl = redactSecrets(
      "https://www.googleapis.com/customsearch/v1?key=AIzaSyMockSecret999&cx=mycx123&q=test"
    );
    assert.ok(!cleanUrl.includes("AIzaSyMockSecret999"));
    assert.ok(!cleanUrl.includes("mycx123"));
  } finally {
    globalThis.fetch = prevFetch;
    disconnectIntegration("google_search");
    if (prevKey !== undefined) process.env.GOOGLE_SEARCH_API_KEY = prevKey;
    else delete process.env.GOOGLE_SEARCH_API_KEY;
    if (prevCx !== undefined) process.env.GOOGLE_SEARCH_CX = prevCx;
    else delete process.env.GOOGLE_SEARCH_CX;
  }
});

test("OMNINET saves permitted webpage into SQLite KB, recalls offline across AETHER & AERIS, and executes AUTO/WEB/OFFLINE routing", async () => {
  const { ingestWebUrl, searchUniversalKnowledge } = await import("./universalLearning.ts");
  const prevFetch = globalThis.fetch;

  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith("/robots.txt")) {
      return new Response("User-agent: *\nAllow: /\n", { status: 200 });
    }
    if (url.startsWith("https://93.184.216.34/helios-protocol")) {
      return new Response(
        [
          "<html><head><title>Helios Mesh Protocol v4 Specification</title>",
          '<meta property="article:published_time" content="2026-04-01T10:00:00Z" />',
          "</head><body><main>",
          "<h1>Helios Mesh Protocol v4</h1>",
          "<p>Helios Mesh Protocol v4 operates strictly on UDP port 7442 using ChaCha20-Poly1305 authenticated encryption and automatic peer discovery.</p>",
          "</main></body></html>",
        ].join(""),
        { status: 200, headers: { "Content-Type": "text/html" } }
      );
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;

  try {
    // 1. Save webpage to Universal Knowledge Base (after robots.txt check)
    const ingested = await ingestWebUrl({
      url: "https://93.184.216.34/helios-protocol",
      domain: "Networking",
    });
    assert.ok(ingested.entry.id);
    assert.match(ingested.entry.citation, /Retrieved:/);

    // 2. Verify persistence in Universal Knowledge search
    const kbHits = searchUniversalKnowledge("Helios Mesh Protocol port", 3);
    assert.ok(kbHits.length > 0);
    assert.match(kbHits[0].entry.content, /7442/);

    // 3. Offline query retrieves saved webpage knowledge without internet for both AETHER & AERIS
    for (const companion of ["aether", "aeris"] as const) {
      const offlineRecall = await executeAetherBrainTurn({
        activeCompanion: companion,
        voiceIdentity: companion,
        messages: [
          {
            role: "user",
            content: "Which UDP port does Helios Mesh Protocol v4 operate on?",
          },
        ],
        webSearch: false,
        forceOffline: true,
        modelRouterPref: { mode: "auto", operatingMode: "offline" },
      });
      assert.equal(offlineRecall.ok, true);
      assert.match(offlineRecall.reply, /7442/);
      assert.doesNotMatch(offlineRecall.reply, FORBIDDEN_LLM_DIAGNOSTIC_RE);
    }

    // 4. AUTO mode uses internal knowledge first when KB matches strongly (even with webSearch=true)
    const autoKbHit = await executeAetherBrainTurn({
      messages: [
        {
          role: "user",
          content: "What encryption does Helios Mesh Protocol v4 use on UDP port 7442?",
        },
      ],
      webSearch: true,
      forceWebSearch: false,
      modelRouterPref: { mode: "auto", operatingMode: "auto" },
    });
    assert.equal(autoKbHit.ok, true);
    assert.match(autoKbHit.reply, /ChaCha20-Poly1305/i);
    assert.equal(autoKbHit.webResults.length, 0);

    // 5. Offline mode blocks explicit forceWebSearch=true internet lookup
    const blockedExplicitOffline = await executeAetherBrainTurn({
      messages: [{ role: "user", content: "Search latest TypeScript 5.8 news" }],
      webSearch: true,
      forceWebSearch: true,
      forceOffline: true,
      modelRouterPref: { mode: "auto", operatingMode: "offline" },
    });
    assert.equal(blockedExplicitOffline.ok, true);
    assert.equal(blockedExplicitOffline.webResults.length, 0);
  } finally {
    globalThis.fetch = prevFetch;
  }
});
