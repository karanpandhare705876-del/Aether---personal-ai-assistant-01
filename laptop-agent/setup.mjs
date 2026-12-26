#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { probePlaywright } from "./browser-runner.mjs";
import { detectDesktopCapabilities } from "./desktop-control.mjs";

const scriptsDir = path.join(os.homedir(), ".aether-laptop-scripts");
const artifactsDir = path.join(os.homedir(), ".aether-laptop-artifacts");
const uploadsDir = path.join(os.homedir(), ".aether-laptop-uploads");

fs.mkdirSync(scriptsDir, { recursive: true });
fs.mkdirSync(artifactsDir, { recursive: true });
fs.mkdirSync(uploadsDir, { recursive: true });

console.log("=== AETHER Laptop Agent Setup & Diagnostics ===");
console.log(`Platform: ${process.platform} (${os.arch()})`);
console.log(`Node: ${process.version}`);
console.log(`Allowlisted Scripts Dir: ${scriptsDir}`);
console.log(`Artifacts Dir: ${artifactsDir}`);
console.log(`Uploads Dir: ${uploadsDir}`);

const pw = await probePlaywright();
console.log(`Playwright installed: ${pw.installed}`);
console.log(`Chromium ready: ${pw.ready}${pw.chromiumPath ? ` (${pw.chromiumPath})` : ""}`);

if (pw.installed && !pw.ready && process.argv.includes("--install-browsers")) {
  console.log("Installing Chromium via Playwright...");
  execFileSync("npx", ["playwright", "install", "chromium"], { stdio: "inherit" });
}

const desk = await detectDesktopCapabilities();
console.log(`Detected Desktop Actions: ${desk.supportedActions.join(", ")}`);
console.log("Detected Tools:", JSON.stringify(desk.tools));
console.log("\nNext steps:");
console.log('1) Pair once: node aether-laptop-agent.mjs --server https://YOUR-AETHER-URL --pair XXXX-YYYY --name "My Laptop"');
console.log("2) Run anytime: node aether-laptop-agent.mjs");
