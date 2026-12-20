import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "aether-custom-plugins-test-"));
process.env.AETHER_DATA_DIR = tmpDir;

const {
  CUSTOM_PLUGIN_TEMPLATES,
  createCustomPlugin,
  deleteCustomPlugin,
  listCustomPlugins,
  resetCustomPluginCacheForTest,
  runCustomPlugin,
  toggleCustomPluginEnabled,
  updateCustomPlugin,
  validateCustomHeaderName,
  validateCustomPluginUrl,
} = await import("./customPlugins.ts");

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("validateCustomPluginUrl enforces HTTPS and blocks internal/loopback/credential URLs", () => {
  assert.equal(validateCustomPluginUrl("https://api.github.com/zen").hostname, "api.github.com");
  assert.throws(() => validateCustomPluginUrl("http://api.github.com/zen"), /HTTPS/i);
  assert.throws(() => validateCustomPluginUrl("https://127.0.0.1/admin"), /blocked/i);
  assert.throws(() => validateCustomPluginUrl("https://localhost:3000/api"), /blocked/i);
  assert.throws(() => validateCustomPluginUrl("https://169.254.169.254/latest/meta-data"), /blocked/i);
  assert.throws(() => validateCustomPluginUrl("https://10.0.0.5/hook"), /blocked/i);
  assert.throws(() => validateCustomPluginUrl("https://192.168.1.1/hook"), /blocked/i);
  assert.throws(() => validateCustomPluginUrl("https://100.64.0.1/hook"), /blocked/i);
  assert.throws(() => validateCustomPluginUrl("https://user:pass@example.com/hook"), /credentials/i);
  assert.throws(() => validateCustomPluginUrl("javascript:alert(1)"), /HTTPS/i);
});

test("validateCustomHeaderName blocks reserved and malformed headers", () => {
  assert.equal(validateCustomHeaderName("X-Webhook-Secret"), "X-Webhook-Secret");
  assert.throws(() => validateCustomHeaderName("Host"), /reserved/i);
  assert.throws(() => validateCustomHeaderName("Cookie"), /reserved/i);
  assert.throws(() => validateCustomHeaderName("Bad Header\r\nX-Inject: 1"), /letters/i);
});

test("custom plugin CRUD encrypts tokens at rest and never exposes plaintext secrets", () => {
  assert.ok(CUSTOM_PLUGIN_TEMPLATES.length >= 5);
  const rawSecret = "whsec_super_secret_token_98765";
  const created = createCustomPlugin({
    name: "Test n8n Hook",
    description: "Automation webhook",
    method: "POST",
    endpointUrl: "https://example.com/webhook/aether",
    authType: "header",
    headerName: "X-Webhook-Secret",
    token: rawSecret,
    defaultPayload: JSON.stringify({ event: "ping" }),
  });

  assert.equal(created.hasToken, true);
  assert.ok(created.maskedToken?.includes("••••"));
  assert.ok(!JSON.stringify(created).includes(rawSecret));

  const diskText = fs.readFileSync(path.join(tmpDir, "custom-plugins.json"), "utf8");
  assert.ok(!diskText.includes(rawSecret), "Token must be encrypted on disk");

  resetCustomPluginCacheForTest();
  const listed = listCustomPlugins();
  assert.equal(listed.length, 1);
  assert.equal(listed[0].id, created.id);

  const updated = updateCustomPlugin(created.id, {
    name: "Updated n8n Hook",
    defaultPayload: JSON.stringify({ event: "pong" }),
  });
  assert.equal(updated.name, "Updated n8n Hook");
  assert.equal(updated.hasToken, true, "Blank token update preserves existing encrypted secret");

  const disabled = toggleCustomPluginEnabled(created.id, false);
  assert.equal(disabled.enabled, false);

  const deleted = deleteCustomPlugin(created.id);
  assert.equal(deleted.deleted, true);
  assert.equal(listCustomPlugins().length, 0);
});

test("runCustomPlugin blocks disabled plugins and redirects without leaking tokens", async () => {
  const created = createCustomPlugin({
    name: "Redirect Test",
    method: "POST",
    endpointUrl: "https://example.com/hook",
    authType: "bearer",
    token: "sk-test-token-123456",
    defaultPayload: JSON.stringify({ hello: "world" }),
  });

  toggleCustomPluginEnabled(created.id, false);
  const blockedDisabled = await runCustomPlugin(created.id);
  assert.equal(blockedDisabled.ok, false);
  assert.match(blockedDisabled.error || "", /disabled/i);

  toggleCustomPluginEnabled(created.id, true);
  const blockedRedirect = await runCustomPlugin(created.id, undefined, async () => {
    return new Response("", {
      status: 302,
      headers: { Location: "http://169.254.169.254/latest/meta-data" },
    });
  });
  assert.equal(blockedRedirect.ok, false);
  assert.match(blockedRedirect.error || "", /redirect/i);

  const okRes = await runCustomPlugin(created.id, JSON.stringify({ custom: true }), async () => {
    return new Response(JSON.stringify({ accepted: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.statusCode, 200);
  assert.match(okRes.preview, /accepted/);

  deleteCustomPlugin(created.id);
});
