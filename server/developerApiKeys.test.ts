import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  authenticateDeveloperApiKey,
  createDeveloperApiKey,
  getDeveloperApiKeyPublic,
  hasDeveloperPermission,
  listDeveloperApiAudit,
  listDeveloperApiKeys,
  parseManualPermissions,
  regenerateDeveloperApiKey,
  revokeDeveloperApiKey,
  toggleDeveloperApiKey,
  updateDeveloperApiKeyPermissions,
} from "./developerApiKeys.ts";

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const KEYS_FILE = path.join(DATA_DIR, "developer-api-keys.json");
const AUDIT_FILE = path.join(DATA_DIR, "developer-api-audit.json");

function snapshotFile(filePath: string): string | null {
  try {
    return fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : null;
  } catch {
    return null;
  }
}

function restoreFile(filePath: string, content: string | null) {
  if (content === null) {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } else {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content, { encoding: "utf8", mode: 0o600 });
  }
}

test("developer API key lifecycle, least-privilege, hashing, rate limit, and revocation", () => {
  const prevKeys = snapshotFile(KEYS_FILE);
  const prevAudit = snapshotFile(AUDIT_FILE);

  try {
    const created = createDeveloperApiKey({
      name: "Unit Test Key",
      appName: "UnitTestApp",
      description: "Temporary verification key",
      rateLimitPerMinute: 3, // Should clamp to minimum 5 req/min
      expiryPreset: "7d",
    });

    assert.match(created.rawKey, /^aether_sk_[A-Za-z0-9_-]{30,}$/);
    assert.deepEqual(created.credential.permissions, ["chat"]);
    assert.equal(created.credential.status, "active");
    assert.equal(created.credential.rateLimitPerMinute, 5);
    assert.ok(created.credential.expiresAt);

    // Ensure raw key is never returned in public views or persisted on disk
    const pub = getDeveloperApiKeyPublic(created.credential.id);
    assert.ok(pub);
    assert.equal("rawKey" in pub, false);
    assert.equal("keyHash" in pub, false);
    assert.equal("keySalt" in pub, false);

    const diskContent = fs.readFileSync(KEYS_FILE, "utf8");
    assert.equal(diskContent.includes(created.rawKey), false);

    const list = listDeveloperApiKeys();
    assert.ok(list.some((k) => k.id === created.credential.id));

    // Invalid key rejected
    const badAuth = authenticateDeveloperApiKey("aether_sk_invalid_test_key_123456");
    assert.equal(badAuth.ok, false);
    if (!badAuth.ok) {
      assert.equal(badAuth.statusCode, 401);
      assert.equal(badAuth.errorCode, "INVALID_API_KEY");
    }

    // Valid key accepted & least-privilege checked
    const ok1 = authenticateDeveloperApiKey(created.rawKey);
    assert.equal(ok1.ok, true);
    if (ok1.ok) {
      assert.equal(hasDeveloperPermission(ok1.credential, "chat"), true);
      assert.equal(hasDeveloperPermission(ok1.credential, "reasoning"), false);
      assert.equal(hasDeveloperPermission(ok1.credential, "memory_access"), false);
    }

    // Rate limit enforcement (5 req/min)
    for (let i = 0; i < 4; i++) {
      const ok = authenticateDeveloperApiKey(created.rawKey);
      assert.equal(ok.ok, true);
    }
    const limited = authenticateDeveloperApiKey(created.rawKey);
    assert.equal(limited.ok, false);
    if (!limited.ok) {
      assert.equal(limited.statusCode, 429);
      assert.equal(limited.errorCode, "RATE_LIMIT_EXCEEDED");
      assert.ok(typeof limited.retryAfterSec === "number" && limited.retryAfterSec >= 1);
    }

    // Disable & re-enable
    const disabled = toggleDeveloperApiKey(created.credential.id, false);
    assert.equal(disabled?.status, "disabled");
    const whileDisabled = authenticateDeveloperApiKey(created.rawKey);
    assert.equal(whileDisabled.ok, false);
    if (!whileDisabled.ok) {
      assert.equal(whileDisabled.statusCode, 403);
      assert.equal(whileDisabled.errorCode, "KEY_DISABLED");
    }

    const reenabled = toggleDeveloperApiKey(created.credential.id, true);
    assert.equal(reenabled?.status, "active");

    // Regenerate invalidates old key & issues a new one
    const regen = regenerateDeveloperApiKey(created.credential.id);
    assert.ok(regen);
    assert.notEqual(regen.rawKey, created.rawKey);
    const oldAfterRegen = authenticateDeveloperApiKey(created.rawKey);
    assert.equal(oldAfterRegen.ok, false);
    if (!oldAfterRegen.ok) {
      assert.equal(oldAfterRegen.statusCode, 401);
    }

    const newAfterRegen = authenticateDeveloperApiKey(regen.rawKey);
    assert.equal(newAfterRegen.ok, true);

    // Revoke permanently blocks key
    const revoked = revokeDeveloperApiKey(created.credential.id);
    assert.equal(revoked?.status, "revoked");
    const afterRevoke = authenticateDeveloperApiKey(regen.rawKey);
    assert.equal(afterRevoke.ok, false);
    if (!afterRevoke.ok) {
      assert.equal(afterRevoke.statusCode, 401);
      assert.equal(afterRevoke.errorCode, "KEY_REVOKED");
    }

    // Audit log must never contain raw keys
    const audit = listDeveloperApiAudit(50);
    const auditJson = JSON.stringify(audit);
    assert.equal(auditJson.includes(created.rawKey), false);
    assert.equal(auditJson.includes(regen.rawKey), false);
  } finally {
    restoreFile(KEYS_FILE, prevKeys);
    restoreFile(AUDIT_FILE, prevAudit);
  }
});

test("manual permissions parse Allow/Deny rules strictly with deny-by-default", () => {
  const prevKeys = snapshotFile(KEYS_FILE);
  const prevAudit = snapshotFile(AUDIT_FILE);

  try {
    const parsed = parseManualPermissions(`
      # Example rules
      - Chat: Allow
      - Image Generation: Allow
      - Voice: Deny
      - Web Search: Allow
      - File Access: Deny
      - 3D Generation: Deny
    `);
    assert.deepEqual(parsed.invalidLines, []);
    assert.deepEqual(parsed.allowed.sort(), ["chat", "image_generate", "web_search"]);
    assert.ok(parsed.denied.includes("voice_tts"));
    assert.ok(parsed.denied.includes("file_access"));
    assert.ok(parsed.denied.includes("three_d_generate"));
    assert.ok(parsed.denied.includes("reasoning"));
    assert.ok(parsed.denied.includes("memory_access"));

    // Invalid rule rejected
    assert.throws(() => {
      createDeveloperApiKey({
        name: "Invalid Manual Key",
        manualPermissions: "Teleport: Allow",
      });
    }, /Unrecognized permission rule/);

    // Empty manual rules grant ZERO permissions (no silent chat fallback)
    const emptyKey = createDeveloperApiKey({
      name: "All Denied Key",
      manualPermissions: "",
    });
    assert.deepEqual(emptyKey.credential.permissions, []);
    assert.equal(hasDeveloperPermission(emptyKey.credential, "chat"), false);
    assert.equal(hasDeveloperPermission(emptyKey.credential, "voice_tts"), false);

    // Explicit manual permissions stored & enforced
    const custom = createDeveloperApiKey({
      name: "Manual Custom Key",
      manualPermissions: "Chat: Allow\nImage Generation: Allow\nVoice: Deny\nWeb Search: Allow",
    });
    assert.deepEqual(custom.credential.permissions.sort(), ["chat", "image_generate", "web_search"]);
    assert.equal(custom.credential.appName, "Manual Custom Key");
    assert.ok(custom.credential.permissionRulesText?.includes("Voice: Deny"));
    assert.equal(hasDeveloperPermission(custom.credential, "chat"), true);
    assert.equal(hasDeveloperPermission(custom.credential, "image_generate"), true);
    assert.equal(hasDeveloperPermission(custom.credential, "web_search"), true);
    assert.equal(hasDeveloperPermission(custom.credential, "voice_tts"), false);
    assert.equal(hasDeveloperPermission(custom.credential, "reasoning"), false);
  } finally {
    restoreFile(KEYS_FILE, prevKeys);
    restoreFile(AUDIT_FILE, prevAudit);
  }
});

test("updateDeveloperApiKeyPermissions modifies only requested scopes and blocks revoked keys", () => {
  const prevKeys = snapshotFile(KEYS_FILE);
  const prevAudit = snapshotFile(AUDIT_FILE);

  try {
    const created = createDeveloperApiKey({
      name: "Scoped Chat Key",
      permissions: ["chat"],
    });
    const addedImg = updateDeveloperApiKeyPermissions({
      id: created.credential.id,
      mode: "add",
      permissions: ["image_generate"],
    });
    assert.deepEqual(addedImg.added, ["image_generate"]);
    assert.deepEqual(addedImg.removed, []);
    assert.deepEqual(addedImg.credential.permissions.sort(), ["chat", "image_generate"]);

    const removedImg = updateDeveloperApiKeyPermissions({
      id: created.credential.id,
      mode: "remove",
      permissions: ["image_generate"],
    });
    assert.deepEqual(removedImg.removed, ["image_generate"]);
    assert.deepEqual(removedImg.credential.permissions, ["chat"]);

    const updatedRpm = updateDeveloperApiKeyPermissions({
      id: created.credential.id,
      mode: "add",
      permissions: [],
      rateLimitPerMinute: 120,
    });
    assert.equal(updatedRpm.credential.rateLimitPerMinute, 120);
    assert.deepEqual(updatedRpm.credential.permissions, ["chat"]);

    revokeDeveloperApiKey(created.credential.id);
    assert.throws(() => {
      updateDeveloperApiKeyPermissions({
        id: created.credential.id,
        mode: "add",
        permissions: ["voice_tts"],
      });
    }, /Revoked API keys cannot be modified/);
  } finally {
    restoreFile(KEYS_FILE, prevKeys);
    restoreFile(AUDIT_FILE, prevAudit);
  }
});
