/**
 * Aether Laptop Agent — Real Google Chrome & Playwright Browser Runner v3
 *
 * Executes validated multi-step browser tasks using the user's installed
 * Google Chrome (preferred) or Playwright Chromium / Edge fallback.
 *
 * Features:
 * - Real installed Google Chrome detection across Windows / macOS / Linux
 * - Safe isolated Chrome profile support (~/.aether-chrome-profile or opt-in env)
 * - Multi-tab management (new_tab, switch_tab, close_tab)
 * - Full interaction set (goto, click, fill, type, press, select, check, scroll,
 *   wait, wait_for_load, wait_for_selector, read_page, extract_text,
 *   extract_structured, paginate_extract, verify_text, verify_url,
 *   screenshot, download, upload)
 * - CAPTCHA / MFA / unexpected login challenge detection (pauses cleanly — never bypasses)
 * - Password & OTP redaction in progress/result logs
 * - Real-time progress callbacks for Chatbot Live Status
 * - Safe URL checks (blocks non-HTTP(S), javascript:, file:, metadata IPs)
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ARTIFACTS_DIR = path.join(os.homedir(), ".aether-laptop-artifacts");
const SAFE_CHROME_PROFILE_DIR =
  process.env.AETHER_CHROME_PROFILE_DIR?.trim() ||
  path.join(os.homedir(), ".aether-chrome-profile");

const ALLOWED_KEYS = new Set([
  "Enter",
  "Tab",
  "Escape",
  "Space",
  "Backspace",
  "Delete",
  "ArrowDown",
  "ArrowUp",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageDown",
  "PageUp",
]);

export function redactSensitiveText(text) {
  return String(text || "")
    .replace(/\b(password|passwd|pwd|otp|pin|cvv|secret|token)\s*[:=]\s*\S+/gi, "$1=[REDACTED]")
    .replace(/\b\d{6}\b(?=\s*(?:is|otp|code|verification))/gi, "[REDACTED_OTP]");
}

function isSafeHttpUrl(raw) {
  try {
    const parsed = new URL(String(raw || "").trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    // Block cloud metadata endpoints and raw private link-local targets
    if (host === "169.254.169.254" || host === "metadata.google.internal") return false;
    return true;
  } catch {
    return false;
  }
}

export function detectInstalledChrome() {
  const realChromeCandidates = [];
  if (process.platform === "win32") {
    const localApp = process.env.LOCALAPPDATA || "";
    realChromeCandidates.push(
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
      localApp ? path.join(localApp, "Google\\Chrome\\Application\\chrome.exe") : ""
    );
  } else if (process.platform === "darwin") {
    realChromeCandidates.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      path.join(os.homedir(), "Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    );
  } else {
    realChromeCandidates.push(
      "/usr/bin/google-chrome",
      "/usr/bin/google-chrome-stable",
      "/opt/google/chrome/chrome"
    );
  }
  return realChromeCandidates.find((p) => p && fs.existsSync(p)) || null;
}

function findLocalChromium(playwrightMod) {
  if (process.env.PLAYWRIGHT_EXECUTABLE_PATH && fs.existsSync(process.env.PLAYWRIGHT_EXECUTABLE_PATH)) {
    return { path: process.env.PLAYWRIGHT_EXECUTABLE_PATH, isRealChrome: /chrome(\.exe|-stable)?$/i.test(process.env.PLAYWRIGHT_EXECUTABLE_PATH) };
  }
  const realChrome = detectInstalledChrome();
  if (realChrome) {
    return { path: realChrome, isRealChrome: true };
  }
  const fallbacks = [];
  try {
    fallbacks.push(playwrightMod.chromium.executablePath());
  } catch {
    // ignore
  }
  if (process.platform === "win32") {
    fallbacks.push("C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe");
  } else if (process.platform === "darwin") {
    fallbacks.push("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge");
  } else {
    fallbacks.push(
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell",
      "/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell"
    );
  }
  const found = fallbacks.find((p) => p && fs.existsSync(p)) || null;
  return { path: found, isRealChrome: false };
}

export async function probePlaywright() {
  const realChromePath = detectInstalledChrome();
  try {
    const mod = await import("playwright");
    const discovered = findLocalChromium(mod);
    return {
      installed: true,
      chromiumPath: discovered.path,
      realChromePath,
      isRealChrome: discovered.isRealChrome,
      profileDir: SAFE_CHROME_PROFILE_DIR,
      hasDisplay:
        process.platform === "win32" ||
        process.platform === "darwin" ||
        Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY),
      ready: Boolean(discovered.path),
    };
  } catch {
    return {
      installed: false,
      chromiumPath: realChromePath,
      realChromePath,
      isRealChrome: Boolean(realChromePath),
      profileDir: SAFE_CHROME_PROFILE_DIR,
      hasDisplay:
        process.platform === "win32" ||
        process.platform === "darwin" ||
        Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY),
      ready: false,
    };
  }
}

async function detectChallenge(page) {
  try {
    const url = page.url().toLowerCase();
    const bodyText = ((await page.locator("body").innerText().catch(() => "")) || "").toLowerCase().slice(0, 4000);
    const hasCaptchaFrame = await page
      .locator('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"], .g-recaptcha, .h-captcha')
      .count()
      .catch(() => 0);

    if (hasCaptchaFrame > 0 || /verify you are human|complete the captcha|i'm not a robot|security check/.test(bodyText)) {
      return { kind: "captcha", message: "CAPTCHA detected — please complete verification directly in Chrome." };
    }
    if (/two-factor|2-step verification|enter (?:the )?(?:otp|verification code|security code)|authenticator app/.test(bodyText) || /\/challenge|\/mfa|\/2fa/.test(url)) {
      return { kind: "mfa", message: "MFA / OTP challenge detected — please enter your code directly in Chrome." };
    }
    return null;
  } catch {
    return null;
  }
}

async function extractStructuredSnapshot(page) {
  return await page.evaluate(() => {
    const title = document.title || "";
    const headings = Array.from(document.querySelectorAll("h1, h2, h3"))
      .slice(0, 12)
      .map((el) => (el.textContent || "").trim())
      .filter(Boolean);
    const links = Array.from(document.querySelectorAll("a[href]"))
      .slice(0, 12)
      .map((a) => ({
        text: (a.textContent || "").trim().slice(0, 80),
        href: a.getAttribute("href") || "",
      }))
      .filter((l) => l.text && /^https?:\/\//i.test(l.href));
    const textPreview = (document.body?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 700);
    return { title, url: location.href, headings, links, textPreview };
  });
}

function buildStepsFromPayload(payload) {
  if (Array.isArray(payload.steps) && payload.steps.length > 0) {
    return payload.steps.slice(0, 25);
  }
  const url = payload.targetUrl;
  const instruction = String(payload.instruction || "").trim();
  const steps = [];
  if (url && isSafeHttpUrl(url)) {
    steps.push({ action: "goto", url, label: `Open ${url}` });
  } else if (instruction) {
    const q = encodeURIComponent(instruction);
    steps.push({
      action: "goto",
      url: `https://www.google.com/search?q=${q}`,
      label: `Search for "${redactSensitiveText(instruction)}"`,
    });
  } else {
    throw new Error("browser_task requires targetUrl, instruction, or steps.");
  }
  steps.push({ action: "wait_for_load", label: "Wait for page to settle" });
  steps.push({ action: "extract_structured", label: "Inspect page content" });
  steps.push({ action: "screenshot", label: "Capture verification screenshot" });
  return steps;
}

export async function runLaptopBrowserTask(payload, onProgress) {
  const emit = async (stage, pct, note) => {
    if (typeof onProgress === "function") {
      try {
        await onProgress({ stage, pct, note: redactSensitiveText(note) });
      } catch {
        // Non-fatal progress reporting
      }
    }
  };

  let playwrightMod;
  try {
    playwrightMod = await import("playwright");
  } catch {
    throw new Error(
      "Playwright is not installed in laptop-agent/. Run: npm install && npx playwright install chromium"
    );
  }

  const discovered = findLocalChromium(playwrightMod);
  if (!discovered.path) {
    throw new Error(
      "Google Chrome or Chromium binary not found. Install Google Chrome or run: npx playwright install chromium"
    );
  }

  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  const steps = buildStepsFromPayload(payload);
  const hasDisplay =
    process.platform === "win32" ||
    process.platform === "darwin" ||
    Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
  const headless =
    typeof payload.headless === "boolean" ? payload.headless : !hasDisplay;
  const usePersistentProfile = Boolean(payload.useChromeProfile) && !headless;

  await emit(
    "chrome_launching",
    10,
    `Launching ${discovered.isRealChrome ? "Google Chrome" : "Chromium"} (${headless ? "headless" : "visible window"})...`
  );

  let browser = null;
  let context = null;
  const results = [];
  let lastSummary = "";
  let screenshotsSaved = [];
  let downloadsSaved = [];

  try {
    const launchArgs = [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
    ];
    if (usePersistentProfile) {
      fs.mkdirSync(SAFE_CHROME_PROFILE_DIR, { recursive: true });
      context = await playwrightMod.chromium.launchPersistentContext(SAFE_CHROME_PROFILE_DIR, {
        executablePath: discovered.path,
        headless: false,
        acceptDownloads: true,
        viewport: { width: 1280, height: 760 },
        args: launchArgs,
      });
    } else {
      browser = await playwrightMod.chromium.launch({
        executablePath: discovered.path,
        headless,
        args: launchArgs,
      });
      context = await browser.newContext({
        acceptDownloads: true,
        viewport: { width: 1280, height: 760 },
      });
    }

    let pages = context.pages();
    let page = pages[0] || (await context.newPage());
    page.setDefaultTimeout(18000);

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      const action = String(step.action || "").toLowerCase();
      const basePct = Math.min(92, Math.round(18 + ((i + 0.2) / steps.length) * 72));
      const stageName =
        action === "goto" || action === "new_tab"
          ? "opening_website"
          : action === "read_page" || action === "extract_text" || action === "extract_structured" || action === "paginate_extract"
          ? "inspecting_page"
          : action === "verify_text" || action === "verify_url" || action === "screenshot"
          ? "verifying_result"
          : "executing_actions";

      await emit(stageName, basePct, step.label || `Executing ${action} (${i + 1}/${steps.length})`);

      const maxAttempts = Math.min(3, Math.max(1, Number(step.retries ?? 1) + 1));
      let done = false;
      let errMsg = "";
      let detail = "";

      for (let attempt = 1; attempt <= maxAttempts && !done; attempt++) {
        try {
          if (action === "goto") {
            if (!isSafeHttpUrl(step.url)) throw new Error("Blocked unsafe or non-HTTP(S) URL.");
            await page.goto(new URL(step.url).toString(), { waitUntil: "domcontentloaded" });
            detail = `Opened ${page.url()} (${await page.title().catch(() => "")})`;
          } else if (action === "new_tab") {
            const newPage = await context.newPage();
            newPage.setDefaultTimeout(18000);
            page = newPage;
            if (step.url) {
              if (!isSafeHttpUrl(step.url)) throw new Error("Blocked unsafe or non-HTTP(S) URL.");
              await page.goto(new URL(step.url).toString(), { waitUntil: "domcontentloaded" });
            }
            detail = `Opened tab #${context.pages().length}: ${page.url() || "blank"}`;
          } else if (action === "switch_tab") {
            const allPages = context.pages();
            const idx = Math.max(0, Math.min(allPages.length - 1, Number(step.tabIndex ?? 0)));
            page = allPages[idx];
            await page.bringToFront();
            detail = `Switched to tab #${idx + 1}: ${page.url()}`;
          } else if (action === "close_tab") {
            const allPages = context.pages();
            if (allPages.length > 1) {
              await page.close();
              const remaining = context.pages();
              page = remaining[remaining.length - 1];
              await page.bringToFront();
              detail = `Closed tab (${remaining.length} remaining)`;
            } else {
              detail = "Kept last remaining tab open";
            }
          } else if (action === "click") {
            const loc = step.selector
              ? page.locator(String(step.selector)).first()
              : step.role
              ? page.getByRole(String(step.role), step.text ? { name: String(step.text) } : undefined).first()
              : page.getByText(String(step.text || ""), { exact: false }).first();
            await loc.click();
            await page.waitForLoadState("domcontentloaded").catch(() => {});
            detail = `Clicked ${step.selector || step.text || step.role}`;
          } else if (action === "fill") {
            const loc = page.locator(String(step.selector)).first();
            const val = String(step.value ?? step.text ?? "");
            const isSensitive = /pass|otp|pin|secret|card|cvv/i.test(String(step.selector || "") + " " + String(step.label || ""));
            if (isSensitive) {
              throw new Error("Sensitive password/OTP fields must be entered directly by the user in Chrome.");
            }
            await loc.fill(val);
            const actual = await loc.inputValue().catch(() => val);
            if (actual !== val) throw new Error("Input value verification failed.");
            detail = `Filled ${step.selector}`;
          } else if (action === "type") {
            const txt = String(step.text ?? step.value ?? "");
            const isSensitive = /pass|otp|pin|secret|card|cvv/i.test(String(step.selector || "") + " " + String(step.label || ""));
            if (isSensitive) {
              throw new Error("Sensitive password/OTP fields must be entered directly by the user in Chrome.");
            }
            if (step.selector) {
              await page.locator(String(step.selector)).first().type(txt);
            } else {
              await page.keyboard.type(txt);
            }
            detail = `Typed ${txt.length} char(s)`;
          } else if (action === "select") {
            await page.locator(String(step.selector)).first().selectOption(String(step.value ?? ""));
            detail = `Selected option in ${step.selector}`;
          } else if (action === "check") {
            await page.locator(String(step.selector)).first().check();
            detail = `Checked ${step.selector}`;
          } else if (action === "scroll") {
            const deltaY = Number(step.amount ?? (step.direction === "up" ? -500 : 600));
            await page.mouse.wheel(0, Math.max(-4000, Math.min(4000, deltaY)));
            await page.waitForTimeout(300);
            detail = `Scrolled ${deltaY > 0 ? "down" : "up"}`;
          } else if (action === "press") {
            const key = String(step.key || "Enter");
            if (!ALLOWED_KEYS.has(key) && !/^(Control|Shift|Alt|Meta)\+[a-zA-Z0-9]$/.test(key)) {
              throw new Error(`Unsupported key: ${key}`);
            }
            await page.keyboard.press(key);
            detail = `Pressed ${key}`;
          } else if (action === "wait") {
            await page.waitForTimeout(Math.max(100, Math.min(8000, Number(step.timeoutMs || 800))));
            detail = "Waited";
          } else if (action === "wait_for_load") {
            await page.waitForLoadState("domcontentloaded").catch(() => {});
            await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
            detail = "Page settled";
          } else if (action === "wait_for_selector") {
            await page.locator(String(step.selector)).first().waitFor({ timeout: Number(step.timeoutMs || 10000) });
            detail = `Selector ready: ${step.selector}`;
          } else if (action === "read_page" || action === "extract_text") {
            const txt = step.selector
              ? await page.locator(String(step.selector)).first().innerText()
              : await page.locator("body").innerText();
            const clean = redactSensitiveText(String(txt || "").trim().slice(0, 800));
            lastSummary = clean;
            detail = `Read ${clean.length} chars`;
          } else if (action === "extract_structured") {
            const snap = await extractStructuredSnapshot(page);
            const headingStr = snap.headings.slice(0, 5).join(" | ");
            lastSummary = redactSensitiveText(
              `${snap.title} — ${headingStr || snap.textPreview.slice(0, 350)}`
            ).slice(0, 580);
            detail = `Extracted ${snap.headings.length} headings, ${snap.links.length} links`;
          } else if (action === "paginate_extract") {
            const maxPages = Math.max(1, Math.min(4, Number(step.maxPages || 2)));
            const collected = [];
            for (let p = 0; p < maxPages; p++) {
              const snap = await extractStructuredSnapshot(page);
              collected.push(snap.headings.slice(0, 4).join(" | ") || snap.textPreview.slice(0, 180));
              if (p < maxPages - 1) {
                await page.mouse.wheel(0, 800);
                await page.waitForTimeout(450);
              }
            }
            lastSummary = redactSensitiveText(collected.join(" || ").slice(0, 580));
            detail = `Collected ${collected.length} viewport(s)`;
          } else if (action === "verify_text") {
            const body = await page.locator("body").innerText();
            if (!body.toLowerCase().includes(String(step.text || "").toLowerCase())) {
              throw new Error(`Expected text "${step.text}" not found.`);
            }
            detail = `Verified text "${step.text}"`;
          } else if (action === "verify_url") {
            const expected = String(step.url || step.text || "").toLowerCase();
            if (!page.url().toLowerCase().includes(expected)) {
              throw new Error(`URL mismatch: expected "${expected}", got "${page.url()}"`);
            }
            detail = `Verified URL contains "${expected}"`;
          } else if (action === "screenshot") {
            const file = path.join(ARTIFACTS_DIR, `shot_${Date.now()}.png`);
            await page.screenshot({ path: file, fullPage: Boolean(step.fullPage) });
            screenshotsSaved.push(path.basename(file));
            detail = `Saved screenshot ${path.basename(file)}`;
          } else if (action === "download") {
            const dlPromise = page.waitForEvent("download", { timeout: 15000 });
            if (step.selector) {
              await page.locator(String(step.selector)).first().click();
            } else {
              await page.getByText(String(step.text || ""), { exact: false }).first().click();
            }
            const dl = await dlPromise;
            const safeName = path.basename(dl.suggestedFilename() || "download.bin").replace(/[^a-zA-Z0-9._-]/g, "_");
            const dest = path.resolve(ARTIFACTS_DIR, safeName);
            if (!dest.startsWith(path.resolve(ARTIFACTS_DIR) + path.sep)) {
              throw new Error("Invalid download destination.");
            }
            await dl.saveAs(dest);
            downloadsSaved.push(safeName);
            detail = `Downloaded ${safeName}`;
          } else if (action === "upload") {
            const safeDir = path.join(os.homedir(), ".aether-laptop-uploads");
            const safeName = path.basename(String(step.fileName || "")).replace(/[^a-zA-Z0-9._-]/g, "_");
            const full = path.resolve(safeDir, safeName);
            if (!full.startsWith(path.resolve(safeDir) + path.sep) || !fs.existsSync(full)) {
              throw new Error("Upload file must exist inside ~/.aether-laptop-uploads/");
            }
            await page.locator(String(step.selector)).first().setInputFiles(full);
            detail = `Uploaded ${safeName}`;
          } else {
            throw new Error(`Unsupported browser step: ${action}`);
          }
          done = true;
        } catch (err) {
          errMsg = redactSensitiveText(err instanceof Error ? err.message : String(err));
          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, 350 * attempt));
          }
        }
      }

      results.push({ action, ok: done, detail: done ? detail : errMsg });
      if (!done && !step.optional) {
        await emit("failed", basePct, `Failed at "${action}": ${errMsg}`);
        return {
          ok: false,
          note: `Chrome task failed at "${action}": ${errMsg}`,
          screenSummary: lastSummary || page.url() || undefined,
        };
      }

      // Pause cleanly on CAPTCHA / MFA challenges — never bypass
      if (action === "goto" || action === "click" || action === "new_tab") {
        const challenge = await detectChallenge(page);
        if (challenge) {
          await emit("paused_user_action", basePct, challenge.message);
          return {
            ok: false,
            requiresUserAction: true,
            challengeKind: challenge.kind,
            note: challenge.message,
            screenSummary: `${page.url()} | ${challenge.kind.toUpperCase()} challenge awaiting user`,
          };
        }
      }
    }

    const title = await page.title().catch(() => "");
    const extra = [
      screenshotsSaved.length ? `screenshots: ${screenshotsSaved.join(", ")}` : "",
      downloadsSaved.length ? `downloads: ${downloadsSaved.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join(" | ");
    const summaryText = redactSensitiveText(
      `Completed ${results.length}/${steps.length} steps in ${discovered.isRealChrome ? "Google Chrome" : "Chromium"} (${title || page.url()})${extra ? ` — ${extra}` : ""}.`
    );
    await emit("completed", 100, summaryText);

    return {
      ok: true,
      note: summaryText,
      screenSummary: lastSummary ? `${page.url()} | ${lastSummary.slice(0, 420)}` : page.url(),
    };
  } finally {
    if (usePersistentProfile && context) {
      await context.close().catch(() => {});
    } else if (browser) {
      await browser.close().catch(() => {});
    }
  }
}
