import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import { executeAetherBrainTurn } from "./aetherBrain.ts";
import { connectIntegration, disconnectIntegration } from "./integrationsVault.ts";

const ACCEPTANCE_PROMPTS = [
  "Coding kya hai?",
  "Python kya hai?",
  "AI aur LLM mein kya difference hai?",
  "Mujhe ek simple calculator ka code samjhao.",
  "Explain how a computer works.",
] as const;

function snapshotFile(filePath: string): string | null {
  try {
    return fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : null;
  } catch {
    return null;
  }
}

function restoreFile(filePath: string, content: string | null): void {
  try {
    if (content === null) {
      if (fs.existsSync(filePath)) fs.rmSync(filePath, { force: true });
    } else {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, content, { encoding: "utf8", mode: 0o600 });
    }
  } catch {
    // Non-fatal cleanup
  }
}

function makeSseBody(text: string): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const payload =
    `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n` +
    `data: [DONE]\n\n`;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(payload));
      controller.close();
    },
  });
}

test("Unconfigured Auto & Offline modes never blame empty KB and emit honest fallback diagnostics", async () => {
  const prevOllama = process.env.OLLAMA_BASE_URL;
  const prevLlama = process.env.LLAMA_CPP_BASE_URL;
  delete process.env.OLLAMA_BASE_URL;
  delete process.env.LLAMA_CPP_BASE_URL;

  try {
    for (const mode of ["auto", "offline"] as const) {
      for (const prompt of [
        "Coding kya hai?",
        "Coding kay he",
        "AI aur LLM mein kya difference hai?",
        "Mujhe ek simple calculator ka code samjhao.",
        "Explain how a computer works.",
      ]) {
        const metas: Array<{
          activeModel: string;
          activeProviderName: string;
          operatingMode: string;
          usedFallback: boolean;
          fallbackReason?: string;
        }> = [];
        const res = await executeAetherBrainTurn({
          messages: [{ role: "user", content: prompt }],
          webSearch: false,
          forceOffline: mode === "offline",
          modelRouterPref: { mode: "auto", operatingMode: mode },
          onMeta: (m) => metas.push(m),
        });

        assert.equal(res.ok, true, `${mode} should return honest diagnostic notice for: ${prompt}`);
        assert.equal(res.operatingMode, mode);
        assert.equal(res.usedFallback, true);
        assert.ok(res.fallbackReason && res.fallbackReason.length > 10);
        assert.equal(metas.length > 0, true);
        assert.equal(metas[0].usedFallback, true);
        assert.doesNotMatch(
          res.reply,
          /built-in offline knowledge base abhi direct verified facts store nahi karta|built-in offline library doesn't have verified reference data/i,
          `Must NEVER blame an empty knowledge base (${mode} · ${prompt})`
        );
        assert.match(res.reply, /Generative LLM|GEMINI_API_KEY|Ollama|Verified Knowledge Entry/i);
      }

      // Multi-turn continuation when unconfigured must still preserve honest diagnostics
      const cont = await executeAetherBrainTurn({
        messages: [
          { role: "user", content: "Explain how a computer works." },
          { role: "assistant", content: "No active Generative LLM is configured." },
          { role: "user", content: "Continue explaining the previous answer." },
        ],
        webSearch: false,
        forceOffline: mode === "offline",
        modelRouterPref: { mode: "auto", operatingMode: mode },
      });
      assert.equal(cont.ok, true);
      assert.equal(cont.usedFallback, true);
      assert.equal(cont.operatingMode, mode);
      assert.doesNotMatch(cont.reply, /built-in offline knowledge base/i);
    }
  } finally {
    if (prevOllama !== undefined) process.env.OLLAMA_BASE_URL = prevOllama;
    if (prevLlama !== undefined) process.env.LLAMA_CPP_BASE_URL = prevLlama;
  }
});

test("Unconfigured Online mode fails explicitly with NO_PROVIDER_CONFIGURED instead of falling back offline", async () => {
  for (const prompt of [
    ...ACCEPTANCE_PROMPTS,
    "Continue explaining the previous answer.",
  ]) {
    const metas: Array<{
      operatingMode: string;
      usedFallback: boolean;
      inferenceStatus: string;
      fallbackReason?: string;
    }> = [];
    const res = await executeAetherBrainTurn({
      messages: [
        ...(prompt === "Continue explaining the previous answer."
          ? [
              { role: "user" as const, content: "Explain how a computer works." },
              { role: "assistant" as const, content: "CPUs fetch, decode, and execute instructions." },
            ]
          : []),
        { role: "user", content: prompt },
      ],
      webSearch: false,
      modelRouterPref: { mode: "auto", operatingMode: "online" },
      onMeta: (m) => metas.push(m),
    });

    assert.equal(res.ok, false, `Online mode without Cloud LLM key must fail explicitly for: ${prompt}`);
    assert.equal(res.errorCode, "NO_PROVIDER_CONFIGURED");
    assert.equal(res.operatingMode, "online");
    assert.equal(res.usedFallback, false);
    assert.equal(res.inferenceStatus, "error");
    assert.match(res.error ?? "", /Cloud LLM|GEMINI_API_KEY|OpenAI/i);
    assert.equal(metas[0]?.inferenceStatus, "error");
    assert.equal(metas[0]?.operatingMode, "online");
  }
});

test("Offline and Auto modes execute real HTTP LLM streaming via localhost Ollama server across all 6 acceptance tests", async () => {
  const prevOllama = process.env.OLLAMA_BASE_URL;
  const capturedPayloads: Array<{ model: string; messages: Array<{ role: string; content: string }> }> = [];

  const server = http.createServer((req, res) => {
    if (req.url === "/v1/chat/completions" && req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk.toString("utf8");
      });
      req.on("end", () => {
        const parsed = JSON.parse(body) as {
          model: string;
          messages: Array<{ role: string; content: string }>;
        };
        capturedPayloads.push(parsed);
        const lastMsg = parsed.messages[parsed.messages.length - 1]?.content ?? "";
        const priorContextCount = parsed.messages.filter((m) => m.role !== "system").length;

        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
        });
        const responseText = `[LOCAL-LLM:${parsed.model}:turns=${priorContextCount}] Real inference answer for: ${lastMsg}`;
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: responseText } }] })}\n\n`);
        res.write("data: [DONE]\n\n");
        res.end();
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  process.env.OLLAMA_BASE_URL = `http://127.0.0.1:${address.port}`;

  try {
    for (const mode of ["offline", "auto"] as const) {
      for (const prompt of ACCEPTANCE_PROMPTS) {
        const streamedChunks: string[] = [];
        const res = await executeAetherBrainTurn({
          messages: [{ role: "user", content: prompt }],
          webSearch: false,
          forceOffline: mode === "offline",
          modelRouterPref: { mode: "auto", operatingMode: mode },
          onChunk: (c) => streamedChunks.push(c),
        });

        assert.equal(res.ok, true, `${mode} LLM inference must succeed for ${prompt}: ${res.error}`);
        assert.equal(res.activeProvider, "ollama");
        assert.equal(res.activeModel, "llama3.2");
        assert.equal(res.operatingMode, mode);
        assert.equal(res.usedFallback, false);
        assert.equal(res.inferenceStatus, "llm");
        assert.match(res.reply, new RegExp(`\\[LOCAL-LLM:llama3\\.2:turns=1\\] Real inference answer for: ${prompt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
        assert.ok(streamedChunks.join("").length > 0);
      }

      // Multi-turn continuation test: "Continue explaining the previous answer."
      const cont = await executeAetherBrainTurn({
        messages: [
          { role: "user", content: "Explain how a computer works." },
          {
            role: "assistant",
            content: "A computer executes programs via CPU fetch-decode-execute cycles, RAM, and I/O buses.",
          },
          { role: "user", content: "Continue explaining the previous answer." },
        ],
        webSearch: false,
        forceOffline: mode === "offline",
        modelRouterPref: { mode: "auto", operatingMode: mode },
      });
      assert.equal(cont.ok, true);
      assert.equal(cont.activeProvider, "ollama");
      assert.equal(cont.usedFallback, false);
      assert.equal(cont.operatingMode, mode);
      assert.match(cont.reply, /\[LOCAL-LLM:llama3\.2:turns=3\] Real inference answer for: Continue explaining the previous answer\./);
    }

    assert.equal(capturedPayloads.length, (ACCEPTANCE_PROMPTS.length + 1) * 2);
  } finally {
    if (prevOllama === undefined) {
      delete process.env.OLLAMA_BASE_URL;
    } else {
      process.env.OLLAMA_BASE_URL = prevOllama;
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("Online mode routes all 6 acceptance tests to Cloud LLM with diagnostics and surfaces provider errors honestly", async () => {
  const dataDir = path.resolve(process.cwd(), ".aether-data");
  const vaultFile = path.join(dataDir, "integrations-vault.json");
  const brainMemFile = path.join(dataDir, "brain-memory.json");
  const vaultBackup = snapshotFile(vaultFile);
  const memBackup = snapshotFile(brainMemFile);
  const originalFetch = globalThis.fetch;

  let simulateAuthFailure = false;
  const seenPrompts: string[] = [];

  try {
    await connectIntegration({
      id: "openai",
      apiKey: "sk-test-acceptance-token",
      modelName: "gpt-4o-mini",
    });

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith("https://api.openai.com/v1/chat/completions")) {
        if (simulateAuthFailure) {
          return new Response(JSON.stringify({ error: { message: "Incorrect API key provided (401)." } }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          });
        }
        const parsed = JSON.parse(String(init?.body ?? "{}")) as {
          model: string;
          messages: Array<{ role: string; content: string }>;
        };
        const nonSystem = parsed.messages.filter((m) => m.role !== "system");
        const lastPrompt = nonSystem[nonSystem.length - 1]?.content ?? "";
        seenPrompts.push(lastPrompt);
        return new Response(
          makeSseBody(`[CLOUD-LLM:${parsed.model}:turns=${nonSystem.length}] Real online answer for: ${lastPrompt}`),
          { status: 200, headers: { "Content-Type": "text/event-stream" } }
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    for (const prompt of ACCEPTANCE_PROMPTS) {
      const res = await executeAetherBrainTurn({
        messages: [{ role: "user", content: prompt }],
        webSearch: false,
        modelRouterPref: { mode: "auto", operatingMode: "online" },
      });

      assert.equal(res.ok, true, `Online Cloud LLM turn must succeed for ${prompt}: ${res.error}`);
      assert.equal(res.activeProvider, "openai");
      assert.equal(res.activeModel, "gpt-4o-mini");
      assert.equal(res.operatingMode, "online");
      assert.equal(res.usedFallback, false);
      assert.equal(res.inferenceStatus, "llm");
      assert.match(res.reply, /\[CLOUD-LLM:gpt-4o-mini:turns=1\]/);
    }

    const cont = await executeAetherBrainTurn({
      messages: [
        { role: "user", content: "Explain how a computer works." },
        { role: "assistant", content: "A CPU executes instructions from RAM." },
        { role: "user", content: "Continue explaining the previous answer." },
      ],
      webSearch: false,
      modelRouterPref: { mode: "auto", operatingMode: "online" },
    });
    assert.equal(cont.ok, true);
    assert.equal(cont.usedFallback, false);
    assert.equal(cont.operatingMode, "online");
    assert.match(cont.reply, /\[CLOUD-LLM:gpt-4o-mini:turns=3\]/);
    assert.equal(seenPrompts.length, ACCEPTANCE_PROMPTS.length + 1);

    // Verify upstream 401 failure is NEVER masked by deterministic/empty-KB fallback in Auto or Online mode
    simulateAuthFailure = true;
    for (const mode of ["online", "auto"] as const) {
      const errRes = await executeAetherBrainTurn({
        messages: [{ role: "user", content: "Coding kya hai?" }],
        webSearch: false,
        modelRouterPref: { mode: "auto", operatingMode: mode },
      });
      assert.equal(errRes.ok, false, `${mode} mode must surface upstream provider error instead of silent fallback`);
      assert.equal(errRes.errorCode, "AUTH_OR_QUOTA");
      assert.equal(errRes.usedFallback, false);
      assert.equal(errRes.inferenceStatus, "error");
      assert.doesNotMatch(errRes.reply, /built-in offline knowledge base/i);
    }
  } finally {
    globalThis.fetch = originalFetch;
    try {
      disconnectIntegration("openai");
    } catch {
      // Ignore if already disconnected
    }
    restoreFile(vaultFile, vaultBackup);
    restoreFile(brainMemFile, memBackup);
  }
});
