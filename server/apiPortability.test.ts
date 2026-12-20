import assert from "node:assert/strict";
import test from "node:test";
import {
  exportPortableApiConfig,
  getIntegrationPortabilityStatus,
  restorePortableApiConfig,
} from "./integrationsVault.ts";
import { buildFullGithubSourceZipBuffer } from "./githubExport.ts";

test("exportPortableApiConfig excludes all secrets and encrypted blobs", () => {
  const exported = exportPortableApiConfig("auto");
  const serialized = JSON.stringify(exported);

  assert.equal(exported.schemaVersion, 1);
  assert.equal(exported.secretsIncluded, false);
  assert.ok(Array.isArray(exported.providers) && exported.providers.length > 0);
  assert.ok(!serialized.includes("encryptedSecret"), "Must not leak encryptedSecret");
  assert.ok(!serialized.includes("maskedKey"), "Must not leak maskedKey");
  assert.ok(!serialized.includes("apiSecret"), "Must not leak apiSecret");
  assert.ok(!serialized.includes("apiKey"), "Must not leak raw apiKey");

  const activeGemini = process.env.GEMINI_API_KEY?.trim();
  if (activeGemini && activeGemini.length > 8) {
    assert.ok(!serialized.includes(activeGemini), "Must never include GEMINI_API_KEY value");
  }
});

test("restorePortableApiConfig updates safe fields and blocks unsafe endpoint URLs", () => {
  const before = getIntegrationPortabilityStatus();
  const res = restorePortableApiConfig({
    schemaVersion: 1,
    providers: [
      {
        id: "gemini",
        enabled: before.gemini.enabled,
        modelName: before.gemini.modelName || "gemini-4-hydrogen",
        permissions: { readData: true, generateContent: true, executeActions: true },
        requiredEnvVars: ["GEMINI_API_KEY"],
      },
      {
        id: "custom_api",
        enabled: false,
        endpointUrl: "http://169.254.169.254/latest/meta-data",
        permissions: { readData: false, generateContent: false, executeActions: false },
        requiredEnvVars: [],
      },
    ],
  });

  assert.equal(res.restoredCount, 2);
  assert.ok(
    res.warnings.some((w) => /Custom REST API/i.test(w)),
    "Should block metadata/HTTP endpoint during restore"
  );
  const after = getIntegrationPortabilityStatus();
  assert.equal(after.gemini.configured, before.gemini.configured);
});

test("getIntegrationPortabilityStatus reports automatic vs env-required setup", () => {
  const status = getIntegrationPortabilityStatus();
  assert.equal(status.gemini.envVar, "GEMINI_API_KEY");
  assert.equal(status.gemini.source, "env");
  assert.ok(status.persistsAutomatically.length >= 3);
  assert.ok(status.requiresEnvSetup.some((r) => r.envVar === "GEMINI_API_KEY"));
  assert.ok(status.requiresEnvSetup.some((r) => r.envVar === "AETHER_VAULT_SECRET"));
});

test("GitHub source ZIP excludes .env, .vault-key, and .aether-data", async () => {
  const { files, manifest } = await buildFullGithubSourceZipBuffer();
  assert.equal(manifest.secretsExcluded, true);
  assert.ok(files.includes(".env.example"));
  assert.ok(files.includes(".gitignore"));
  assert.ok(files.includes("PORTABILITY.md"));
  assert.ok(files.every((f) => !f.startsWith(".aether-data/")));
  assert.ok(files.every((f) => !f.startsWith(".aether-vault/")));
  assert.ok(files.every((f) => f === ".env.example" || !f.startsWith(".env")));
  assert.ok(files.every((f) => !f.endsWith(".vault-key")));
});
