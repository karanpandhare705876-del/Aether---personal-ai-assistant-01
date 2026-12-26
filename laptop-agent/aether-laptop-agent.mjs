#!/usr/bin/env node
/**
 * Aether Local Laptop / PC Agent v2
 *
 * Connects your computer securely to the AETHER Device Bridge using a single-use
 * pairing code and a scoped device Bearer token stored in ~/.aether-laptop-agent.json.
 *
 * Capabilities:
 * - Real Playwright browser automation (browser-runner.mjs)
 * - Cross-platform Desktop/OS control (desktop-control.mjs)
 * - Safe allowlisted apps, URLs, clipboard, prepare_message
 * - n8n / Home Assistant / Node-RED webhook forwarding
 * - Automatic exponential-backoff reconnection & live capability heartbeat
 *
 * Security:
 * - No hardcoded keys or tokens
 * - Allowlisted actions only (no arbitrary shell execution)
 * - Uses execFile (never shell: true)
 */

import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { probePlaywright, redactSensitiveText, runLaptopBrowserTask } from "./browser-runner.mjs";
import { detectDesktopCapabilities, runDesktopAction } from "./desktop-control.mjs";

const CONFIG_PATH = path.join(os.homedir(), ".aether-laptop-agent.json");
const BASE_POLL_MS = 2000;
const MAX_BACKOFF_MS = 30000;

const ALLOWED_APP_URLS = {
  instagram: "https://www.instagram.com/direct/inbox/",
  whatsapp: "https://web.whatsapp.com/",
  telegram: "https://web.telegram.org/",
  gmail: "https://mail.google.com/",
  youtube: "https://www.youtube.com/",
  github: "https://github.com/",
  spotify: "https://open.spotify.com/",
  maps: "https://maps.google.com/",
  calendar: "https://calendar.google.com/",
};

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const key = argv[i];
    if (key === "--doctor") {
      args.doctor = true;
    } else if (key.startsWith("--") && argv[i + 1]) {
      args[key.slice(2)] = argv[i + 1];
      i++;
    }
  }
  return args;
}

function loadConfig() {
  try {
    if (!fs.existsSync(CONFIG_PATH)) return null;
    return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  } catch {
    return null;
  }
}

function saveConfig(cfg) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), {
    encoding: "utf8",
    mode: 0o600,
  });
}

function isSafeHttpUrl(raw) {
  try {
    const parsed = new URL(String(raw || "").trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function runExecFile(cmd, args, stdinText) {
  return new Promise((resolve, reject) => {
    const child = execFile(cmd, args, { windowsHide: true, timeout: 10000 }, (err) => {
      if (err) reject(err);
      else resolve();
    });
    if (typeof stdinText === "string" && child.stdin) {
      child.stdin.write(stdinText);
      child.stdin.end();
    }
  });
}

async function openUrlInBrowser(rawUrl) {
  if (!isSafeHttpUrl(rawUrl)) {
    throw new Error("Blocked non-HTTP(S) URL for safety.");
  }
  const safeUrl = new URL(rawUrl).toString();
  const platform = process.platform;
  if (platform === "win32") {
    await runExecFile("rundll32.exe", ["url.dll,FileProtocolHandler", safeUrl]);
  } else if (platform === "darwin") {
    await runExecFile("open", [safeUrl]);
  } else {
    await runExecFile("xdg-open", [safeUrl]);
  }
  return `Opened ${safeUrl}`;
}

async function copyToClipboard(text) {
  const safeText = String(text || "").slice(0, 4000);
  const platform = process.platform;
  if (platform === "win32") {
    await runExecFile("clip", [], safeText);
  } else if (platform === "darwin") {
    await runExecFile("pbcopy", [], safeText);
  } else {
    try {
      await runExecFile("wl-copy", [], safeText);
    } catch {
      await runExecFile("xclip", ["-selection", "clipboard"], safeText);
    }
  }
  return "Copied draft text to laptop clipboard.";
}

async function buildCapabilitiesList() {
  const pw = await probePlaywright();
  const desk = await detectDesktopCapabilities();
  const caps = [
    "open_url",
    "open_app",
    "prepare_message",
    "clipboard_copy",
    "browser_task",
    "desktop_gui",
    "workflow_webhook",
    "n8n_webhook",
  ];
  if (pw.isRealChrome) caps.push("chrome:real");
  if (pw.ready) caps.push("playwright:chromium");
  if (desk.hasDisplay) caps.push("desktop:ready");
  if (desk.tools.adb) caps.push("android:adb");
  if (desk.tools.scrcpy) caps.push("android:scrcpy");
  if (desk.tools.nutJs) caps.push("desktop:nutjs");
  if (desk.tools.xdotool) caps.push("desktop:xdotool");
  if (desk.tools.autohotkey) caps.push("desktop:autohotkey");
  if (desk.tools.osascript) caps.push("desktop:applescript");
  if (desk.tools.powershell) caps.push("desktop:powershell");
  return caps.slice(0, 20);
}

async function reportProgress(cfg, cmdId, evt) {
  try {
    await fetch(`${cfg.serverUrl}/api/bridge/agent/commands/${encodeURIComponent(cmdId)}/progress`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.deviceToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(evt),
    });
  } catch {
    // Non-fatal progress telemetry
  }
}

async function executeCommand(cmd, onProgress) {
  const { actionType, payload = {} } = cmd;

  if (actionType === "open_url") {
    await onProgress({ stage: "opening_website", pct: 40, note: "Opening URL in default browser..." });
    return { ok: true, note: await openUrlInBrowser(payload.targetUrl) };
  }

  if (actionType === "open_app") {
    await onProgress({ stage: "executing_actions", pct: 45, note: `Launching ${payload.appName || payload.appId || "app"}...` });
    const url =
      payload.targetUrl ||
      ALLOWED_APP_URLS[String(payload.appId || payload.appName || "").toLowerCase()];
    if (url && isSafeHttpUrl(url)) {
      return { ok: true, note: await openUrlInBrowser(url) };
    }
    return await runDesktopAction({ desktopAction: "app_open", appName: payload.appName || payload.appId });
  }

  if (actionType === "prepare_message") {
    const appId = String(payload.appId || "instagram").toLowerCase();
    const targetUrl = payload.targetUrl || ALLOWED_APP_URLS[appId];
    const parts = [];
    if (payload.messageText) {
      await copyToClipboard(payload.messageText);
      parts.push("Copied message draft to clipboard");
    }
    if (targetUrl && isSafeHttpUrl(targetUrl)) {
      await openUrlInBrowser(targetUrl);
      parts.push(`opened ${appId}`);
    }
    return {
      ok: true,
      note: parts.length
        ? `${parts.join(" & ")}. Review, paste, and send manually.`
        : `Prepared message draft for ${payload.recipientName || payload.recipientHandle || appId}.`,
    };
  }

  if (actionType === "clipboard_copy") {
    return { ok: true, note: await copyToClipboard(payload.clipboardText) };
  }

  if (actionType === "browser_task") {
    return await runLaptopBrowserTask(payload, onProgress);
  }

  if (actionType === "desktop_gui") {
    await onProgress({ stage: "executing_actions", pct: 40, note: `Running desktop action: ${payload.desktopAction}` });
    return await runDesktopAction(payload);
  }

  if (actionType === "n8n_webhook" || actionType === "workflow_webhook") {
    if (!isSafeHttpUrl(payload.targetUrl)) {
      throw new Error("Invalid workflow webhook URL.");
    }
    const resp = await fetch(payload.targetUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: "aether-laptop-agent",
        provider: payload.provider || "n8n",
        label: payload.workflowLabel || cmd.label,
        instruction: redactSensitiveText(payload.instruction || ""),
        eventPayload: payload.eventPayload || undefined,
        timestamp: new Date().toISOString(),
      }),
    });
    if (!resp.ok) {
      throw new Error(`Webhook returned HTTP ${resp.status}`);
    }
    return { ok: true, note: `Triggered ${payload.provider || "n8n"} workflow (HTTP ${resp.status}).` };
  }

  throw new Error(`Action "${actionType}" is not supported on Laptop Agent.`);
}

async function pairDevice(serverUrl, code, name) {
  const cleanServer = serverUrl.replace(/\/+$/, "");
  const capabilities = await buildCapabilitiesList();
  const resp = await fetch(`${cleanServer}/api/bridge/devices/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      code,
      name: name || os.hostname() || "My Laptop",
      type: "laptop",
      platform: process.platform,
      capabilities,
    }),
  });
  const data = await resp.json();
  if (!resp.ok || !data.ok || !data.deviceToken) {
    throw new Error(data.error || `Pairing failed (HTTP ${resp.status})`);
  }
  const cfg = {
    serverUrl: cleanServer,
    deviceId: data.device.id,
    deviceName: data.device.name,
    deviceToken: data.deviceToken,
  };
  saveConfig(cfg);
  console.log(`Paired successfully as "${cfg.deviceName}" (${cfg.deviceId}).`);
  console.log(`Capabilities: ${capabilities.join(", ")}`);
  console.log(`Saved credentials to ${CONFIG_PATH} (owner-only permissions).`);
  return cfg;
}

async function sendHeartbeat(cfg) {
  try {
    const capabilities = await buildCapabilitiesList();
    await fetch(`${cfg.serverUrl}/api/bridge/agent/heartbeat`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.deviceToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ platform: process.platform, capabilities }),
    });
  } catch {
    // Non-fatal
  }
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.doctor) {
    const pw = await probePlaywright();
    const desk = await detectDesktopCapabilities();
    console.log(JSON.stringify({ ok: true, platform: process.platform, node: process.version, playwright: pw, desktop: desk }, null, 2));
    return;
  }

  const envServer = process.env.AETHER_SERVER_URL?.trim();
  const envToken = process.env.AETHER_DEVICE_TOKEN?.trim();

  let cfg = loadConfig();

  if (args.pair) {
    const serverUrl = args.server || envServer;
    if (!serverUrl || !isSafeHttpUrl(serverUrl)) {
      console.error("Error: --server https://YOUR-AETHER-URL is required when pairing.");
      process.exit(1);
    }
    cfg = await pairDevice(serverUrl, args.pair, args.name);
  } else if (envServer && envToken) {
    cfg = { serverUrl: envServer.replace(/\/+$/, ""), deviceToken: envToken, deviceName: os.hostname() };
  }

  if (!cfg?.serverUrl || !cfg?.deviceToken) {
    console.error("Not paired yet. Run with: --server https://YOUR-AETHER-URL --pair XXXX-YYYY");
    console.error("Or run --doctor to inspect local Chrome, Playwright & Desktop capabilities.");
    process.exit(1);
  }

  await sendHeartbeat(cfg);
  let lastHeartbeatAt = Date.now();

  console.log(`Aether Laptop Agent v3 running for "${cfg.deviceName || "Laptop"}" -> ${cfg.serverUrl}`);
  console.log("Polling with live progress & automatic reconnection... Press Ctrl+C to stop.");

  let failures = 0;
  while (true) {
    try {
      const pollResp = await fetch(`${cfg.serverUrl}/api/bridge/agent/poll`, {
        headers: { Authorization: `Bearer ${cfg.deviceToken}` },
      });
      if (pollResp.status === 401) {
        console.error("Device token was revoked or invalid. Re-pair to reconnect.");
        process.exit(1);
      }
      if (pollResp.ok) {
        if (failures > 0 || Date.now() - lastHeartbeatAt > 60_000) {
          await sendHeartbeat(cfg);
          lastHeartbeatAt = Date.now();
        }
        failures = 0;
        const data = await pollResp.json();
        const cmd = data?.command;
        if (cmd?.id) {
          console.log(`Executing: ${redactSensitiveText(cmd.label || cmd.actionType)} (${cmd.id})`);
          const onProgress = (evt) => reportProgress(cfg, cmd.id, evt);
          await onProgress({ stage: "connecting_laptop", pct: 5, note: `Received on ${cfg.deviceName || "Laptop"}` });
          let result;
          try {
            result = await executeCommand(cmd, onProgress);
          } catch (err) {
            result = { ok: false, note: redactSensitiveText(err instanceof Error ? err.message : String(err)) };
          }
          await fetch(`${cfg.serverUrl}/api/bridge/agent/commands/${encodeURIComponent(cmd.id)}/result`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${cfg.deviceToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(result),
          });
          console.log(`Result: ${result.ok ? "OK" : "FAILED"} — ${redactSensitiveText(result.note || "")}`);
        }
      } else {
        failures += 1;
      }
    } catch (err) {
      failures += 1;
      console.warn("Poll warning (auto-reconnecting):", err instanceof Error ? err.message : String(err));
    }

    const delay =
      failures === 0 ? BASE_POLL_MS : Math.min(MAX_BACKOFF_MS, BASE_POLL_MS * Math.pow(1.6, Math.min(failures, 6)));
    await new Promise((r) => setTimeout(r, delay));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
