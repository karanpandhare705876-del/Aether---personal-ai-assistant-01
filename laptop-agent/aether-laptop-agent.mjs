#!/usr/bin/env node
/**
 * Aether Local Laptop / PC Agent (Zero-dependency Node.js 18+ starter)
 *
 * Connects your computer securely to your Aether Device Bridge using a
 * single-use pairing code and a scoped device Bearer token.
 *
 * Security design:
 * - No hardcoded keys or tokens
 * - Allowlisted actions only (no arbitrary shell execution)
 * - Strictly validates http:// and https:// URLs before launching
 * - Uses execFile (never shell: true) for OS actions
 *
 * Usage:
 *   1) First-time pair:
 *      node aether-laptop-agent.mjs --server https://YOUR-AETHER-URL --pair XXXX-YYYY --name "My Laptop"
 *   2) Subsequent runs:
 *      node aether-laptop-agent.mjs
 */

import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CONFIG_PATH = path.join(os.homedir(), ".aether-laptop-agent.json");
const POLL_INTERVAL_MS = 2500;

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
    if (key.startsWith("--") && argv[i + 1]) {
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

async function executeCommand(cmd) {
  const { actionType, payload = {} } = cmd;

  if (actionType === "open_url") {
    return { ok: true, note: await openUrlInBrowser(payload.targetUrl) };
  }

  if (actionType === "open_app") {
    const url =
      payload.targetUrl ||
      ALLOWED_APP_URLS[String(payload.appId || payload.appName || "").toLowerCase()];
    if (url && isSafeHttpUrl(url)) {
      return { ok: true, note: await openUrlInBrowser(url) };
    }
    throw new Error(`No safe web URL mapped for app "${payload.appName || payload.appId}".`);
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
        ? `${parts.join(" & ")}. Paste and send inside the logged-in tab.`
        : `Prepared message draft for ${payload.recipientName || payload.recipientHandle || appId}.`,
    };
  }

  if (actionType === "clipboard_copy") {
    return { ok: true, note: await copyToClipboard(payload.clipboardText) };
  }

  if (actionType === "browser_task") {
    if (payload.targetUrl && isSafeHttpUrl(payload.targetUrl)) {
      await openUrlInBrowser(payload.targetUrl);
      return {
        ok: true,
        note: `Opened ${payload.targetUrl}. Optional Playwright plugin can automate steps here.`,
      };
    }
    return {
      ok: true,
      note: `Received browser task: ${String(payload.instruction || "").slice(0, 120)}`,
    };
  }

  if (actionType === "n8n_webhook") {
    if (!isSafeHttpUrl(payload.targetUrl)) {
      throw new Error("Invalid n8n webhook URL.");
    }
    const resp = await fetch(payload.targetUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: "aether-laptop-agent",
        label: payload.workflowLabel || cmd.label,
        instruction: payload.instruction || "",
        timestamp: new Date().toISOString(),
      }),
    });
    if (!resp.ok) {
      throw new Error(`n8n webhook returned HTTP ${resp.status}`);
    }
    return { ok: true, note: `Triggered n8n workflow (${resp.status}).` };
  }

  throw new Error(`Action "${actionType}" is not supported on Laptop Agent.`);
}

async function pairDevice(serverUrl, code, name) {
  const cleanServer = serverUrl.replace(/\/+$/, "");
  const resp = await fetch(`${cleanServer}/api/bridge/devices/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      code,
      name: name || os.hostname() || "My Laptop",
      type: "laptop",
      platform: process.platform,
      capabilities: [
        "open_url",
        "open_app",
        "prepare_message",
        "clipboard_copy",
        "browser_task",
        "n8n_webhook",
      ],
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
  console.log(`Saved credentials to ${CONFIG_PATH} (owner-only permissions).`);
  return cfg;
}

async function main() {
  const args = parseArgs(process.argv);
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
    process.exit(1);
  }

  console.log(`Aether Laptop Agent running for "${cfg.deviceName || "Laptop"}" -> ${cfg.serverUrl}`);
  console.log("Polling for allowlisted commands... Press Ctrl+C to stop.");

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
        const data = await pollResp.json();
        const cmd = data?.command;
        if (cmd?.id) {
          console.log(`Executing: ${cmd.label || cmd.actionType} (${cmd.id})`);
          let result;
          try {
            result = await executeCommand(cmd);
          } catch (err) {
            result = { ok: false, note: err instanceof Error ? err.message : String(err) };
          }
          await fetch(`${cfg.serverUrl}/api/bridge/agent/commands/${encodeURIComponent(cmd.id)}/result`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${cfg.deviceToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(result),
          });
          console.log(`Result: ${result.ok ? "OK" : "FAILED"} — ${result.note}`);
        }
      }
    } catch (err) {
      console.warn("Poll warning:", err instanceof Error ? err.message : String(err));
    }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
