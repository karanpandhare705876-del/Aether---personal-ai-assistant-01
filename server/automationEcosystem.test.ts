import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import JSZip from "jszip";
import crypto from "node:crypto";
import {
  closeSharedBrowser,
  deleteBrowserProfile,
  getBrowserAutomationHealth,
  listBrowserProfiles,
  resolveBrowserArtifactForDownload,
  runBrowserWorkflow,
  validateBrowserTargetUrl,
} from "./browserAutomation.ts";
import {
  WORKFLOW_TEMPLATES,
  approveAutomationTask,
  classifyAutomationRoute,
  createAutomationSchedule,
  createAutomationTask,
  deleteAutomationSchedule,
  exportAutomationBackup,
  getAutomationConfig,
  getAutomationEcosystemHealth,
  getAutomationTask,
  listAutomationAudit,
  listAutomationSchedules,
  recoverInterruptedAutomationTasks,
  restoreAutomationBackup,
  retryAutomationTask,
  runDueSchedules,
  updateAutomationConfig,
} from "./automationOrchestrator.ts";
import {
  authenticateBridgeDevice,
  completeBridgeCommand,
  createPairingCode,
  enqueueBridgeCommand,
  pollNextBridgeCommand,
  registerPairedDevice,
  revokeBridgeDevice,
  transferBridgeCommand,
  updateBridgeDeviceCapabilities,
  verifyBridgePayloadHmac,
} from "./deviceBridge.ts";
import { buildFullGithubSourceZipBuffer } from "./githubExport.ts";

const TMP_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aether-auto-test-"));
process.env.AETHER_DATA_DIR = TMP_DATA_DIR;

test.after(async () => {
  await closeSharedBrowser();
  try {
    fs.rmSync(TMP_DATA_DIR, { recursive: true, force: true });
  } catch {
    // ignore cleanup errors
  }
});

test("SSRF & URL validation blocks unsafe schemes, private IPs, and metadata endpoints", () => {
  assert.equal(validateBrowserTargetUrl("javascript:alert(1)").ok, false);
  assert.equal(validateBrowserTargetUrl("file:///etc/passwd").ok, false);
  assert.equal(validateBrowserTargetUrl("http://169.254.169.254/latest/meta-data/").ok, false);
  assert.equal(validateBrowserTargetUrl("http://10.0.0.5/admin").ok, false);
  assert.equal(validateBrowserTargetUrl("http://192.168.1.1/").ok, false);
  assert.equal(validateBrowserTargetUrl("http://127.0.0.1:3000/").ok, false);
  assert.equal(validateBrowserTargetUrl("https://example.com").ok, true);
  assert.equal(
    validateBrowserTargetUrl("http://127.0.0.1:12345/", { allowLoopbackForTest: true }).ok,
    true
  );
});

test("Real Playwright Chromium multi-step workflow: navigate, fill form, click, verify, screenshot & download", async () => {
  const health = await getBrowserAutomationHealth();
  assert.equal(health.playwrightInstalled, true, "Playwright must be installed");
  assert.equal(health.chromiumAvailable, true, "Chromium binary must be available");

  // Spin up an isolated local HTTP fixture server to test real form submit + real file download
  const server = http.createServer((req, res) => {
    if (req.url === "/download.txt") {
      res.writeHead(200, {
        "Content-Type": "text/plain",
        "Content-Disposition": 'attachment; filename="aether-report.txt"',
      });
      res.end("AETHER live download payload verified.");
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!DOCTYPE html>
      <html>
        <head><title>Aether E2E Test Portal</title></head>
        <body>
          <h1>Automation Portal</h1>
          <form id="f">
            <input id="nameInput" placeholder="Enter name" />
            <button id="submitBtn" type="button" onclick="document.getElementById('out').textContent = 'Hello ' + document.getElementById('nameInput').value">Submit</button>
          </form>
          <div id="out">Waiting...</div>
          <a id="dlLink" href="/download.txt">Download Report</a>
        </body>
      </html>`);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const result = await runBrowserWorkflow({
      allowLoopbackForTest: true,
      headless: true,
      retries: 1,
      steps: [
        { action: "goto", url: baseUrl, label: "Navigate to test portal" },
        { action: "fill", selector: "#nameInput", value: "Karan", label: "Fill name input" },
        { action: "click", selector: "#submitBtn", label: "Submit form" },
        { action: "verify_text", text: "Hello Karan", label: "Verify form output" },
        { action: "read_page", label: "Extract page text" },
        { action: "screenshot", label: "Capture screenshot" },
        { action: "download", selector: "#dlLink", label: "Download report file" },
      ],
    });

    assert.equal(result.ok, true, result.error);
    assert.equal(result.stepsCompleted, 7);
    assert.equal(result.stepsTotal, 7);
    assert.equal(result.pageTitle, "Aether E2E Test Portal");
    assert.match(result.pageExcerpt, /Hello Karan/);
    assert.equal(result.artifacts.length, 2);

    const scr = result.artifacts.find((a) => a.kind === "screenshot");
    const dl = result.artifacts.find((a) => a.kind === "download");
    assert.ok(scr && dl);

    const resolvedScr = resolveBrowserArtifactForDownload(scr.id);
    const resolvedDl = resolveBrowserArtifactForDownload(dl.id);
    assert.ok(resolvedScr && fs.existsSync(resolvedScr.filePath));
    assert.ok(resolvedDl && fs.existsSync(resolvedDl.filePath));
    assert.match(fs.readFileSync(resolvedDl.filePath, "utf8"), /AETHER live download payload verified/);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("Device Bridge supports pairing, desktop_gui, heartbeat capabilities, persistence key, and revocation", () => {
  const pair = createPairingCode({ label: "Test Laptop", expectedType: "laptop" });
  const reg = registerPairedDevice({
    code: pair.code,
    name: "Karan Workstation",
    type: "laptop",
    platform: "linux",
    capabilities: ["browser_task", "desktop_gui"],
  });
  assert.equal(reg.ok, true);
  if (!reg.ok) return;

  // Verify persisted HMAC key file exists specifically inside TMP_DATA_DIR (lazy per-dir key)
  assert.equal(fs.existsSync(path.join(TMP_DATA_DIR, ".bridge-key")), true);
  const keyHex = fs.readFileSync(path.join(TMP_DATA_DIR, ".bridge-key"), "utf8").trim();
  const sampleBody = JSON.stringify({ hello: "aether" });
  const validSig = crypto
    .createHmac("sha256", Buffer.from(keyHex, "hex"))
    .update(sampleBody)
    .digest("hex");
  assert.equal(verifyBridgePayloadHmac(sampleBody, validSig), true);
  assert.equal(verifyBridgePayloadHmac(sampleBody, "0".repeat(64)), false);

  const authDev = authenticateBridgeDevice(`Bearer ${reg.deviceToken}`);
  assert.ok(authDev && authDev.id === reg.device.id);

  const updated = updateBridgeDeviceCapabilities(reg.device.id, ["playwright:chromium", "desktop:xdotool"], "linux");
  assert.ok(updated && updated.capabilities.includes("playwright:chromium"));

  const cmd = enqueueBridgeCommand({
    deviceId: reg.device.id,
    actionType: "desktop_gui",
    label: "Check desktop capabilities",
    payload: { desktopAction: "capabilities" },
  });
  assert.equal(cmd.ok, true);
  if (!cmd.ok) return;

  const polled = pollNextBridgeCommand(reg.device.id);
  assert.ok(polled && polled.id === cmd.command.id);

  const done = completeBridgeCommand(reg.device.id, cmd.command.id, {
    ok: true,
    note: "Capabilities reported.",
  });
  assert.equal(done?.status, "completed");

  assert.equal(revokeBridgeDevice(reg.device.id), true);
  assert.equal(authenticateBridgeDevice(`Bearer ${reg.deviceToken}`), null);
});

test("Unified Automation Orchestrator routes commands, enforces approvals, persists config, and recovers interrupted tasks", async () => {
  assert.equal(classifyAutomationRoute("Chrome kholo aur Google par Python search karo").route, "playwright_browser");
  assert.equal(classifyAutomationRoute("Check active window and brightness").route, "desktop_os");
  assert.equal(classifyAutomationRoute("Set alarm on Android and turn on flashlight").route, "android_companion");
  assert.equal(classifyAutomationRoute("Trigger n8n webhook workflow").route, "workflow_n8n");
  assert.equal(classifyAutomationRoute("Organize my downloads folder").route, "file_automation");

  const updatedCfg = updateAutomationConfig({
    defaultRetries: 2,
    requireApprovalForSend: true,
    n8nWebhookUrl: "https://example.com/webhook/aether",
  });
  assert.equal(updatedCfg.defaultRetries, 2);
  assert.equal(getAutomationConfig().n8nWebhookUrl, "https://example.com/webhook/aether");

  assert.throws(() => updateAutomationConfig({ n8nWebhookUrl: "http://127.0.0.1:5678/webhook" }));

  // Sensitive task pauses for approval
  const sendTask = createAutomationTask({
    prompt: "Send message to Karan saying Hello",
    agent: "aeris",
    startImmediately: false,
  });
  assert.equal(sendTask.status, "awaiting_approval");
  assert.equal(sendTask.risk, "send_message");
  const approved = approveAutomationTask(sendTask.id);
  assert.equal(approved?.status, "queued");

  // Simulate restart recovery on an orphaned running task
  const statePath = path.join(TMP_DATA_DIR, "automation-state.json");
  const state = JSON.parse(fs.readFileSync(statePath, "utf8"));
  state.tasks.push({
    id: "task-orphan-1",
    agent: "aether",
    prompt: "Organize folder Demo",
    route: "file_automation",
    title: "Orphaned Task",
    status: "running",
    risk: "low",
    progressPct: 33,
    currentStep: "Halfway",
    totalSteps: 3,
    completedSteps: 1,
    attempts: 1,
    maxRetries: 1,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    payload: {},
  });
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2));

  assert.equal(recoverInterruptedAutomationTasks(), 1);
  assert.equal(getAutomationTask("task-orphan-1")?.status, "interrupted_restart");
  assert.equal(retryAutomationTask("task-orphan-1")?.status, "queued");

  const health = await getAutomationEcosystemHealth();
  assert.equal(health.ok, true);
  assert.equal(health.workflows.n8nConfigured, true);
  assert.ok(listAutomationAudit(20).length >= 2);
});

test("ZIP export includes laptop-agent, scripts, android-companion, and excludes secrets & runtime data", async () => {
  const { buffer } = await buildFullGithubSourceZipBuffer(process.cwd());
  const zip = await JSZip.loadAsync(buffer);
  const paths = Object.keys(zip.files);

  assert.ok(paths.includes("laptop-agent/aether-laptop-agent.mjs"));
  assert.ok(paths.includes("laptop-agent/browser-runner.mjs"));
  assert.ok(paths.includes("laptop-agent/desktop-control.mjs"));
  assert.ok(paths.includes("laptop-agent/package.json"));
  assert.ok(paths.includes("scripts/setup-automation.mjs"));
  assert.ok(paths.includes(".github/workflows/build-android-apk.yml"));
  assert.ok(paths.includes("android-companion/app/src/main/java/ai/aether/companion/AetherBridgeClient.kt"));
  assert.equal(paths.some((p) => p === ".env" || p.startsWith(".aether-data/")), false);
});

test("Laptop Agent --doctor runs cleanly and mobile client bundle stays free of heavy desktop/browser deps", () => {
  const out = execFileSync(process.execPath, ["laptop-agent/aether-laptop-agent.mjs", "--doctor"], {
    encoding: "utf8",
  });
  const parsed = JSON.parse(out);
  assert.equal(parsed.ok, true);
  assert.ok(Array.isArray(parsed.desktop.supportedActions));

  // Ensure client src/ never imports playwright or nut-js
  let srcMatches = "";
  try {
    srcMatches = execFileSync(
      "grep",
      ["-rnE", 'from ["\'](playwright|@nut-tree-fork/nut-js)["\']', "src/"],
      { encoding: "utf8" }
    ).trim();
  } catch (err: any) {
    // grep exits with status 1 when no matches are found (expected)
    if (err?.status !== 1) throw err;
  }
  assert.equal(srcMatches, "");
});

test("Multi-tab comparison report, SHA-256 verification, isolated browser profiles, and CAPTCHA pause detection", async () => {
  const server = http.createServer((req, res) => {
    if (req.url === "/page-b") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<html><head><title>Course B</title></head><body><h1>Advanced Python</h1><p>Project-based curriculum</p></body></html>`);
      return;
    }
    if (req.url === "/captcha") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<html><head><title>Check</title></head><body><div class="g-recaptcha"></div><p>Please verify you are human</p></body></html>`);
      return;
    }
    if (req.url === "/dl.bin") {
      res.writeHead(200, {
        "Content-Type": "text/plain",
        "Content-Disposition": 'attachment; filename="sha-check.txt"',
      });
      res.end("SHA256-CHECK-CONTENT");
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<html><head><title>Course A</title></head><body><h1>Python Basics</h1><a id="d" href="/dl.bin">Get</a></body></html>`);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // Multi-tab comparison + SHA-256 + isolated profile
    const compareRes = await runBrowserWorkflow({
      allowLoopbackForTest: true,
      headless: true,
      profileId: "test-prof-1",
      steps: [
        { action: "goto", url: baseUrl, label: "Open Course A" },
        { action: "extract_structured", label: "Extract Course A" },
        { action: "new_tab", url: `${baseUrl}/page-b`, label: "Open Course B" },
        { action: "extract_structured", label: "Extract Course B" },
        { action: "switch_tab", tabIndex: 0, label: "Back to tab 0" },
        { action: "download", selector: "#d", label: "Download SHA file" },
        { action: "screenshot", label: "Capture shot" },
      ],
    });
    assert.equal(compareRes.ok, true, compareRes.error);
    assert.equal(compareRes.structuredPages?.length, 2);
    assert.ok(compareRes.comparisonReport && compareRes.comparisonReport.includes("Course A") && compareRes.comparisonReport.includes("Course B"));
    const dl = compareRes.artifacts.find((a) => a.kind === "download");
    const scr = compareRes.artifacts.find((a) => a.kind === "screenshot");
    assert.ok(dl?.sha256 && dl.sha256.length === 64);
    assert.ok(scr?.sha256 && scr.sha256.length === 64);
    assert.equal(
      dl.sha256,
      crypto.createHash("sha256").update("SHA256-CHECK-CONTENT").digest("hex")
    );
    assert.ok(listBrowserProfiles().some((p) => p.id === "test-prof-1"));
    assert.equal(deleteBrowserProfile("test-prof-1"), true);

    // CAPTCHA challenge pauses cleanly instead of bypassing
    const captchaRes = await runBrowserWorkflow({
      allowLoopbackForTest: true,
      headless: true,
      steps: [{ action: "goto", url: `${baseUrl}/captcha`, label: "Open captcha page" }],
    });
    assert.equal(captchaRes.ok, false);
    assert.equal(captchaRes.pausedForUser, true);
    assert.equal(captchaRes.challenge?.kind, "captcha");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("Command transfer between compatible devices rejects mismatched device types", () => {
  const p1 = createPairingCode({ label: "Lap A", expectedType: "laptop" });
  const p2 = createPairingCode({ label: "Lap B", expectedType: "laptop" });
  const p3 = createPairingCode({ label: "Phone A", expectedType: "android" });
  const lapA = registerPairedDevice({ code: p1.code, name: "Lap A", type: "laptop" });
  const lapB = registerPairedDevice({ code: p2.code, name: "Lap B", type: "laptop" });
  const phoneA = registerPairedDevice({ code: p3.code, name: "Phone A", type: "android" });
  assert.ok(lapA.ok && lapB.ok && phoneA.ok);

  const cmd = enqueueBridgeCommand({
    deviceId: lapA.device.id,
    actionType: "desktop_gui",
    label: "Check monitors",
    payload: { desktopAction: "monitors" },
  });
  assert.equal(cmd.ok, true);
  if (!cmd.ok) return;

  const badTransfer = transferBridgeCommand(cmd.command.id, phoneA.device.id);
  assert.equal(badTransfer.ok, false);

  const goodTransfer = transferBridgeCommand(cmd.command.id, lapB.device.id);
  assert.equal(goodTransfer.ok, true);
  if (goodTransfer.ok) {
    assert.equal(goodTransfer.command.deviceId, lapB.device.id);
  }
  revokeBridgeDevice(lapA.device.id);
  revokeBridgeDevice(lapB.device.id);
  revokeBridgeDevice(phoneA.device.id);
});

test("Task deduplication, priority, templates, schedules, and non-secret backup/restore", () => {
  const t1 = createAutomationTask({
    prompt: "Check monitor setup on desktop",
    priority: "high",
    startImmediately: false,
  });
  const t2 = createAutomationTask({
    prompt: "Check monitor setup on desktop",
    priority: "low",
    startImmediately: false,
  });
  assert.equal(t1.id, t2.id, "Duplicate prompt within dedupe window should return existing task");
  assert.equal(t1.priority, "high");
  assert.ok(t1.plan.length >= 1);

  assert.ok(WORKFLOW_TEMPLATES.length >= 3);
  const sch = createAutomationSchedule({
    name: "Hourly Check",
    prompt: "Open https://example.com and extract info",
    intervalMinutes: 60,
  });
  assert.ok(listAutomationSchedules().some((s) => s.id === sch.id));

  // Backup must not contain secrets and must round-trip config & schedules
  const backup = exportAutomationBackup();
  assert.equal(backup.secretsIncluded, false);
  assert.equal(deleteAutomationSchedule(sch.id), true);
  const restored = restoreAutomationBackup({ config: backup.config, schedules: backup.schedules });
  assert.equal(restored.ok, true);
  assert.ok(listAutomationSchedules().some((s) => s.name === "Hourly Check"));

  // Force schedule due by editing nextRunAt directly
  const statePath = path.join(TMP_DATA_DIR, "automation-state.json");
  const raw = JSON.parse(fs.readFileSync(statePath, "utf8"));
  raw.schedules[0].nextRunAt = Date.now() - 1000;
  fs.writeFileSync(statePath, JSON.stringify(raw, null, 2));
  assert.equal(runDueSchedules() >= 1, true);
});

