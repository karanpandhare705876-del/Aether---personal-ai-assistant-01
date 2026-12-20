import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  approveBridgeCommand,
  authenticateBridgeDevice,
  completeBridgeCommand,
  createPairingCode,
  enqueueBridgeCommand,
  listBridgeDevices,
  pollNextBridgeCommand,
  registerPairedDevice,
  revokeBridgeDevice,
} from "./deviceBridge.ts";

function withTempBridgeDir(fn: () => void): void {
  const prev = process.env.AETHER_DATA_DIR;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aether-bridge-test-"));
  process.env.AETHER_DATA_DIR = dir;
  try {
    fn();
  } finally {
    if (prev === undefined) delete process.env.AETHER_DATA_DIR;
    else process.env.AETHER_DATA_DIR = prev;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("Device Bridge pairs once, authenticates via Bearer token, and rejects reused codes", () => {
  withTempBridgeDir(() => {
    const pair = createPairingCode({ label: "My Laptop", expectedType: "laptop" });
    assert.match(pair.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);

    // Wrong expected type rejected
    const wrongType = registerPairedDevice({
      code: pair.code,
      name: "Phone",
      type: "android",
    });
    assert.equal(wrongType.ok, false);

    const reg = registerPairedDevice({
      code: pair.code,
      name: "Karan Laptop",
      type: "laptop",
      platform: "windows",
      capabilities: ["open_url", "open_app", "clipboard_copy"],
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;
    assert.ok(reg.deviceToken.startsWith("aether_dev_"));

    // Reuse rejected
    const reused = registerPairedDevice({
      code: pair.code,
      name: "Rogue",
      type: "laptop",
    });
    assert.equal(reused.ok, false);

    // Bearer auth works and invalid token fails
    const authed = authenticateBridgeDevice(`Bearer ${reg.deviceToken}`);
    assert.equal(authed?.id, reg.device.id);
    assert.equal(authed?.online, true);
    assert.equal(authenticateBridgeDevice("Bearer aether_dev_invalidtokenvalue12345"), null);
  });
});

test("Device Bridge enforces URL allowlist, safety approval gates, and ownership checks", () => {
  withTempBridgeDir(() => {
    const p1 = createPairingCode({ expectedType: "laptop" });
    const dev1 = registerPairedDevice({ code: p1.code, name: "Laptop 1", type: "laptop" });
    assert.equal(dev1.ok, true);
    if (!dev1.ok) return;

    const p2 = createPairingCode({ expectedType: "android" });
    const dev2 = registerPairedDevice({ code: p2.code, name: "Phone 1", type: "android" });
    assert.equal(dev2.ok, true);
    if (!dev2.ok) return;

    // Unsafe URL rejected
    const badUrl = enqueueBridgeCommand({
      deviceId: dev1.device.id,
      actionType: "open_url",
      payload: { targetUrl: "javascript:alert(1)" },
    });
    assert.equal(badUrl.ok, false);

    // Safe open_url queues cleanly
    const goodUrl = enqueueBridgeCommand({
      deviceId: dev1.device.id,
      actionType: "open_url",
      label: "Open GitHub",
      payload: { targetUrl: "https://github.com" },
    });
    assert.equal(goodUrl.ok, true);
    if (!goodUrl.ok) return;
    assert.equal(goodUrl.command.status, "queued");

    // High-risk action pauses for approval
    const risky = enqueueBridgeCommand({
      deviceId: dev1.device.id,
      actionType: "prepare_message",
      label: "Profile update",
      safetyRisk: "confirm_profile",
      payload: { appId: "instagram", recipientName: "Sagar" },
    });
    assert.equal(risky.ok, true);
    if (!risky.ok) return;
    assert.equal(risky.command.status, "awaiting_approval");

    // Polling returns ONLY queued command, not awaiting_approval
    const polled1 = pollNextBridgeCommand(dev1.device.id);
    assert.equal(polled1?.id, goodUrl.command.id);
    assert.equal(pollNextBridgeCommand(dev1.device.id), null);

    // Device 2 cannot complete Device 1's command
    const spoofed = completeBridgeCommand(dev2.device.id, goodUrl.command.id, { ok: true });
    assert.equal(spoofed, null);

    // Device 1 completes its own command
    const done = completeBridgeCommand(dev1.device.id, goodUrl.command.id, {
      ok: true,
      note: "Opened in browser",
    });
    assert.equal(done?.status, "completed");

    // Approving risky command releases it to queue
    const approved = approveBridgeCommand(risky.command.id);
    assert.equal(approved?.status, "queued");

    // Revoking cancels remaining queued commands
    assert.equal(revokeBridgeDevice(dev1.device.id), true);
    assert.equal(listBridgeDevices().length, 1);
  });
});
