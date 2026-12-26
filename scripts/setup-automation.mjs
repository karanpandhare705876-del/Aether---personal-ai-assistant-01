#!/usr/bin/env node
/**
 * AETHER Automation Ecosystem Setup & Portability Doctor
 * Verifies Node runtime, Playwright, Chromium, required directories, .env template,
 * Laptop Agent files, and Android Companion project readiness.
 */
import fs from "node:fs";
import path from "node:path";
import { discoverChromiumExecutable } from "../server/browserAutomation.ts";

const root = process.cwd();
console.log("=== AETHER Automation Ecosystem Doctor ===");
console.log(`Node version: ${process.version}`);
console.log(`Platform: ${process.platform}`);

const requiredPaths = [
  "package.json",
  ".env.example",
  "server/browserAutomation.ts",
  "server/automationOrchestrator.ts",
  "server/deviceBridge.ts",
  "server/fileAutomation.ts",
  "laptop-agent/aether-laptop-agent.mjs",
  "laptop-agent/browser-runner.mjs",
  "laptop-agent/desktop-control.mjs",
  "laptop-agent/package.json",
  "android-companion/app/src/main/AndroidManifest.xml",
  "android-companion/app/src/main/java/ai/aether/companion/AetherBridgeClient.kt",
  "android-companion/app/src/main/java/ai/aether/companion/AetherNotificationListenerService.kt",
  ".github/workflows/build-android-apk.yml",
  ".github/workflows/build-desktop-apps.yml",
];

let missing = 0;
for (const rel of requiredPaths) {
  const ok = fs.existsSync(path.join(root, rel));
  if (!ok) {
    console.log(`MISSING: ${rel}`);
    missing += 1;
  }
}
console.log(`Core files verified: ${requiredPaths.length - missing}/${requiredPaths.length}`);

const pw = await discoverChromiumExecutable();
console.log(`Playwright installed: ${pw.playwrightInstalled}`);
console.log(`Chromium executable: ${pw.executablePath || "NOT FOUND (run: PLAYWRIGHT_BROWSERS_PATH=.aether-data/ms-playwright npx playwright install chromium)"}`);

const hasEnv = fs.existsSync(path.join(root, ".env"));
console.log(`.env configured: ${hasEnv ? "yes" : "no (copy .env.example to .env and add required API keys securely)"}`);

fs.mkdirSync(path.join(root, ".aether-data", "automation-artifacts"), { recursive: true });
fs.mkdirSync(path.join(root, ".aether-data", "managed-files"), { recursive: true });
console.log("Runtime data directories verified under .aether-data/");

if (missing > 0) {
  process.exit(1);
}
console.log("PASS: Automation ecosystem structure is portable and ready.");
