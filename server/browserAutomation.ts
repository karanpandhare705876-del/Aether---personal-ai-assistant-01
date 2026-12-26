import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";

export type BrowserStepAction =
  | "goto"
  | "new_tab"
  | "switch_tab"
  | "close_tab"
  | "click"
  | "fill"
  | "type"
  | "press"
  | "select"
  | "check"
  | "wait"
  | "wait_for_selector"
  | "wait_for_load"
  | "extract_text"
  | "extract_structured"
  | "read_page"
  | "paginate_extract"
  | "screenshot"
  | "download"
  | "upload"
  | "scroll"
  | "verify_text"
  | "verify_url";

export interface BrowserAutomationStep {
  id?: string;
  action: BrowserStepAction;
  label?: string;
  url?: string;
  selector?: string;
  text?: string;
  value?: string;
  key?: string;
  tabIndex?: number;
  maxPages?: number;
  fileName?: string;
  folderName?: string;
  timeoutMs?: number;
  retries?: number;
  direction?: "up" | "down";
  amount?: number;
  fullPage?: boolean;
  optional?: boolean;
}

export interface BrowserChallengeInfo {
  kind: "captcha" | "mfa" | "login";
  url: string;
  detail: string;
  detectedAt: number;
}

export interface BrowserStructuredData {
  title: string;
  url: string;
  headings: string[];
  links: Array<{ text: string; href: string }>;
  metaDescription: string;
  excerpt: string;
}

export interface BrowserStepExecutionResult {
  stepIndex: number;
  id: string;
  action: BrowserStepAction;
  label: string;
  status: "completed" | "failed" | "skipped" | "paused_for_user";
  attempts: number;
  durationMs: number;
  verified: boolean;
  detail?: string;
  extractedText?: string;
  structuredData?: BrowserStructuredData;
  artifactId?: string;
  artifactDownloadUrl?: string;
  sha256?: string;
  challenge?: BrowserChallengeInfo;
  error?: string;
}

export interface BrowserWorkflowRequest {
  steps: BrowserAutomationStep[];
  profileId?: string;
  headless?: boolean;
  timeoutMs?: number;
  retries?: number;
  viewport?: { width: number; height: number };
  userAgent?: string;
  /** Internal flag for automated loopback unit tests only (never accepted from public requests). */
  allowLoopbackForTest?: boolean;
  onStepUpdate?: (progress: {
    completedCount: number;
    totalCount: number;
    currentStep: string;
    stepResult?: BrowserStepExecutionResult;
  }) => void;
  signal?: AbortSignal;
}

export interface BrowserArtifactRecord {
  id: string;
  kind: "screenshot" | "download";
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  createdAt: number;
  downloadUrl: string;
}

export interface BrowserProfileSummary {
  id: string;
  pathExists: boolean;
  sizeBytes: number;
  updatedAt: number;
  cookieCountHint: number;
}

export interface BrowserWorkflowResult {
  ok: boolean;
  pausedForUser?: boolean;
  challenge?: BrowserChallengeInfo;
  executablePath: string | null;
  profileId?: string;
  tabCount: number;
  finalUrl: string;
  pageTitle: string;
  pageExcerpt: string;
  structuredPages: BrowserStructuredData[];
  comparisonReport?: string;
  totalDurationMs: number;
  stepsCompleted: number;
  stepsTotal: number;
  stepResults: BrowserStepExecutionResult[];
  artifacts: BrowserArtifactRecord[];
  crashRecoveries: number;
  error?: string;
}

export interface BrowserAutomationHealth {
  playwrightInstalled: boolean;
  chromiumAvailable: boolean;
  executablePath: string | null;
  browserRunning: boolean;
  activeRuns: number;
  maxConcurrentRuns: number;
  queuedRuns: number;
  artifactsDir: string;
  artifactCount: number;
  profileCount: number;
  lastError: string | null;
  checkedAt: number;
}

const MAX_CONCURRENT_RUNS = 1;
const IDLE_CLOSE_MS = 90_000;
const MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024;
const MAX_STEPS = 30;
const MAX_ARTIFACTS_KEEP = 100;
const ALLOWED_PRESS_KEYS = new Set([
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

let sharedBrowserPromise: Promise<import("playwright").Browser> | null = null;
let sharedBrowserRef: import("playwright").Browser | null = null;
let idleCloseTimer: NodeJS.Timeout | null = null;
let activeRunsCount = 0;
let queuedRunsCount = 0;
let runMutexChain: Promise<void> = Promise.resolve();
let lastBrowserError: string | null = null;

function getDataDir(): string {
  return path.resolve(process.env.AETHER_DATA_DIR?.trim() || ".aether-data");
}

function getArtifactsDir(): string {
  return path.join(getDataDir(), "automation-artifacts");
}

function getProfilesRootDir(): string {
  return path.join(getDataDir(), "browser-profiles");
}

function getArtifactsIndexPath(): string {
  return path.join(getArtifactsDir(), "index.json");
}

function getManagedFilesRoot(): string {
  return path.join(getDataDir(), "managed-files");
}

function ensureArtifactsDir(): void {
  const dir = getArtifactsDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function sanitizeProfileId(raw?: string): string | null {
  if (!raw) return null;
  const clean = String(raw).trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
  return clean.length >= 2 ? clean : null;
}

function getProfileStorageStatePath(profileId: string): string {
  const root = path.resolve(getProfilesRootDir());
  if (!fs.existsSync(root)) fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  const profileDir = path.resolve(root, profileId);
  if (!profileDir.startsWith(root + path.sep)) {
    throw new Error("Invalid profile path.");
  }
  if (!fs.existsSync(profileDir)) fs.mkdirSync(profileDir, { recursive: true, mode: 0o700 });
  return path.join(profileDir, "storage-state.json");
}

export function listBrowserProfiles(): BrowserProfileSummary[] {
  const root = path.resolve(getProfilesRootDir());
  if (!fs.existsSync(root)) return [];
  const entries = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory());
  return entries.map((e) => {
    const stateFile = path.join(root, e.name, "storage-state.json");
    let sizeBytes = 0;
    let updatedAt = 0;
    let cookieCountHint = 0;
    if (fs.existsSync(stateFile)) {
      const stat = fs.statSync(stateFile);
      sizeBytes = stat.size;
      updatedAt = Math.round(stat.mtimeMs);
      try {
        const parsed = JSON.parse(fs.readFileSync(stateFile, "utf8")) as { cookies?: unknown[] };
        cookieCountHint = Array.isArray(parsed.cookies) ? parsed.cookies.length : 0;
      } catch {
        // ignore unreadable state
      }
    }
    return {
      id: e.name,
      pathExists: fs.existsSync(stateFile),
      sizeBytes,
      updatedAt,
      cookieCountHint,
    };
  });
}

export function deleteBrowserProfile(profileId: string): boolean {
  const clean = sanitizeProfileId(profileId);
  if (!clean) return false;
  const root = path.resolve(getProfilesRootDir());
  const dir = path.resolve(root, clean);
  if (!dir.startsWith(root + path.sep) || !fs.existsSync(dir)) return false;
  fs.rmSync(dir, { recursive: true, force: true });
  return true;
}

function sanitizeFileName(raw: string, fallbackExt = ".bin"): string {
  const base = path
    .basename(String(raw || "artifact"))
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 80);
  if (!base) return `artifact_${Date.now()}${fallbackExt}`;
  return path.extname(base) ? base : `${base}${fallbackExt}`;
}

function computeFileSha256(filePath: string): string {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function isPrivateOrBlockedIp(ip: string): boolean {
  const clean = ip.toLowerCase().trim();
  if (!clean) return true;
  if (clean === "::1" || clean === "::" || clean === "0:0:0:0:0:0:0:1") return true;
  if (clean.startsWith("fe80:") || clean.startsWith("fc") || clean.startsWith("fd")) return true;
  if (clean.startsWith("::ffff:")) {
    return isPrivateOrBlockedIp(clean.slice(7));
  }
  const parts = clean.split(".").map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export function validateBrowserTargetUrl(
  rawUrl: string,
  options?: { allowLoopbackForTest?: boolean }
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return { ok: false, error: "URL is required." };
  if (/^(javascript|data|vbscript|file|blob|about|ftp):/i.test(trimmed)) {
    return { ok: false, error: "Only http:// and https:// URLs are permitted." };
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: "Invalid URL syntax." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "Only http:// and https:// URLs are permitted." };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return { ok: false, error: "Missing hostname in URL." };

  if (host === "169.254.169.254" || host === "metadata.google.internal" || host.endsWith(".internal")) {
    return { ok: false, error: "Internal metadata addresses are blocked for safety." };
  }

  const allowLoopback =
    Boolean(options?.allowLoopbackForTest) ||
    process.env.AETHER_ALLOW_TEST_LOCALHOST === "true";

  const isLoopbackHost =
    host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "0.0.0.0";

  if (isLoopbackHost) {
    if (!allowLoopback) {
      return { ok: false, error: "Local loopback URLs are blocked by default for security." };
    }
    return { ok: true, url: parsed.toString() };
  }

  if (net.isIP(host) && isPrivateOrBlockedIp(host)) {
    return { ok: false, error: "Private network IP addresses are blocked for security." };
  }

  return { ok: true, url: parsed.toString() };
}

function findFilesByBasename(rootDir: string, targets: Set<string>, maxDepth = 3): string[] {
  const hits: string[] = [];
  if (!fs.existsSync(rootDir)) return hits;

  const walk = (dir: string, depth: number) => {
    if (depth > maxDepth) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isFile() && targets.has(entry.name)) {
        hits.push(full);
      } else if (entry.isDirectory() || entry.isSymbolicLink()) {
        walk(full, depth + 1);
      }
    }
  };
  walk(rootDir, 0);
  return hits;
}

export async function discoverChromiumExecutable(): Promise<{
  playwrightInstalled: boolean;
  executablePath: string | null;
}> {
  let playwrightMod: typeof import("playwright");
  try {
    playwrightMod = await import("playwright");
  } catch {
    return { playwrightInstalled: false, executablePath: null };
  }

  const directCandidates: string[] = [];
  const envCustom = process.env.PLAYWRIGHT_EXECUTABLE_PATH?.trim();
  if (envCustom) directCandidates.push(envCustom);

  try {
    directCandidates.push(playwrightMod.chromium.executablePath());
  } catch {
    // Ignore default lookup errors
  }

  directCandidates.push(
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  );

  for (const candidate of directCandidates) {
    if (candidate && fs.existsSync(candidate)) {
      return { playwrightInstalled: true, executablePath: candidate };
    }
  }

  const browserRoots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH?.trim(),
    "/ms-playwright",
    path.join(getDataDir(), "ms-playwright"),
  ].filter((v): v is string => Boolean(v));

  const targetNames = new Set(["chrome-headless-shell", "chrome", "chromium", "chrome.exe"]);
  for (const root of browserRoots) {
    const found = findFilesByBasename(root, targetNames, 3).sort().reverse();
    const runnable = found.find((p) => {
      try {
        fs.accessSync(p, fs.constants.X_OK);
        return true;
      } catch {
        return false;
      }
    });
    if (runnable) {
      return { playwrightInstalled: true, executablePath: runnable };
    }
  }

  return { playwrightInstalled: true, executablePath: null };
}

function readArtifactsIndex(): BrowserArtifactRecord[] {
  const indexPath = getArtifactsIndexPath();
  try {
    if (!fs.existsSync(indexPath)) return [];
    const parsed = JSON.parse(fs.readFileSync(indexPath, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeArtifactsIndex(records: BrowserArtifactRecord[]): void {
  ensureArtifactsDir();
  const bounded = records.slice(-MAX_ARTIFACTS_KEEP);
  const indexPath = getArtifactsIndexPath();
  const tmpPath = `${indexPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(bounded, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmpPath, indexPath);
}

function saveArtifactRecord(record: BrowserArtifactRecord): void {
  const current = readArtifactsIndex();
  current.push(record);
  writeArtifactsIndex(current);
}

export function listBrowserArtifacts(limit = 30): BrowserArtifactRecord[] {
  const safeLimit = Math.max(1, Math.min(100, limit));
  return readArtifactsIndex().slice(-safeLimit).reverse();
}

export function resolveBrowserArtifactForDownload(artifactId: string): {
  filePath: string;
  fileName: string;
  mimeType: string;
  sha256?: string;
} | null {
  const cleanId = String(artifactId || "").trim();
  if (!/^[a-zA-Z0-9_-]{4,64}$/.test(cleanId)) return null;
  const record = readArtifactsIndex().find((r) => r.id === cleanId);
  if (!record) return null;
  const baseDir = path.resolve(getArtifactsDir());
  const filePath = path.resolve(baseDir, record.fileName);
  if (!filePath.startsWith(baseDir + path.sep) || !fs.existsSync(filePath)) return null;
  return { filePath, fileName: record.fileName, mimeType: record.mimeType, sha256: record.sha256 };
}

function clearIdleTimer(): void {
  if (idleCloseTimer) {
    clearTimeout(idleCloseTimer);
    idleCloseTimer = null;
  }
}

function scheduleIdleClose(): void {
  clearIdleTimer();
  idleCloseTimer = setTimeout(() => {
    if (activeRunsCount === 0 && sharedBrowserRef) {
      void closeSharedBrowser();
    }
  }, IDLE_CLOSE_MS);
  idleCloseTimer.unref?.();
}

export async function closeSharedBrowser(): Promise<void> {
  clearIdleTimer();
  const browser = sharedBrowserRef;
  sharedBrowserRef = null;
  sharedBrowserPromise = null;
  if (browser) {
    try {
      await browser.close();
    } catch {
      // Ignore already-closed browser errors
    }
  }
}

async function getSharedBrowser(headless: boolean, forceRestart = false): Promise<{
  browser: import("playwright").Browser;
  executablePath: string;
}> {
  clearIdleTimer();
  if (forceRestart) {
    await closeSharedBrowser();
  }
  const discovery = await discoverChromiumExecutable();
  if (!discovery.playwrightInstalled) {
    throw new Error("Playwright package is not installed. Run: npm install playwright");
  }
  if (!discovery.executablePath) {
    throw new Error(
      "Chromium browser binary not found. Run: PLAYWRIGHT_BROWSERS_PATH=.aether-data/ms-playwright npx playwright install chromium"
    );
  }

  if (sharedBrowserRef && sharedBrowserRef.isConnected()) {
    return { browser: sharedBrowserRef, executablePath: discovery.executablePath };
  }

  if (!sharedBrowserPromise) {
    const execPath = discovery.executablePath;
    sharedBrowserPromise = (async () => {
      const { chromium } = await import("playwright");
      const browser = await chromium.launch({
        executablePath: execPath,
        headless,
        args: [
          "--no-sandbox",
          "--disable-setuid-sandbox",
          "--disable-dev-shm-usage",
          "--disable-gpu-sandbox",
        ],
      });
      browser.on("disconnected", () => {
        if (sharedBrowserRef === browser) {
          sharedBrowserRef = null;
          sharedBrowserPromise = null;
        }
      });
      sharedBrowserRef = browser;
      return browser;
    })();
  }

  const browser = await sharedBrowserPromise;
  return { browser, executablePath: discovery.executablePath };
}

export async function getBrowserAutomationHealth(): Promise<BrowserAutomationHealth> {
  const discovery = await discoverChromiumExecutable();
  const artifacts = readArtifactsIndex();
  const profiles = listBrowserProfiles();
  return {
    playwrightInstalled: discovery.playwrightInstalled,
    chromiumAvailable: Boolean(discovery.executablePath),
    executablePath: discovery.executablePath,
    browserRunning: Boolean(sharedBrowserRef && sharedBrowserRef.isConnected()),
    activeRuns: activeRunsCount,
    maxConcurrentRuns: MAX_CONCURRENT_RUNS,
    queuedRuns: queuedRunsCount,
    artifactsDir: getArtifactsDir(),
    artifactCount: artifacts.length,
    profileCount: profiles.length,
    lastError: lastBrowserError,
    checkedAt: Date.now(),
  };
}

function resolveSafeUploadPath(folderName?: string, fileName?: string): string {
  const root = path.resolve(getManagedFilesRoot());
  if (!fileName) throw new Error("Upload step requires fileName.");
  const safeFolder = String(folderName || "")
    .trim()
    .replace(/[^a-zA-Z0-9 _.-]/g, "_")
    .replace(/\.+/g, ".")
    .slice(0, 48);
  const safeFile = path.basename(String(fileName)).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
  const candidate = safeFolder
    ? path.resolve(root, safeFolder, safeFile)
    : path.resolve(root, safeFile);
  if (!candidate.startsWith(root + path.sep) || !fs.existsSync(candidate)) {
    throw new Error("Upload file not found inside managed-files workspace.");
  }
  return candidate;
}

/**
 * Detects CAPTCHA, MFA, or authentication challenges without attempting to bypass them.
 */
async function detectPageChallenge(page: import("playwright").Page): Promise<BrowserChallengeInfo | null> {
  try {
    const info = await page.evaluate(() => {
      const text = (document.body?.innerText || "").toLowerCase();
      const hasPassword = Boolean(document.querySelector('input[type="password"]'));
      const hasCaptchaFrame = Boolean(
        document.querySelector('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"], .g-recaptcha, .h-captcha')
      );
      const hasOtpField = Boolean(
        document.querySelector('input[autocomplete="one-time-code"], input[name*="otp" i], input[name*="totp" i]')
      );
      return {
        url: location.href,
        hasCaptchaFrame,
        captchaText: /verify you are human|i am not a robot|security check|captcha challenge/.test(text),
        hasOtpField,
        mfaText: /two-factor|2-step verification|enter verification code|authenticator app|one-time password/.test(text),
        hasPassword,
      };
    });
    if (info.hasCaptchaFrame || info.captchaText) {
      return {
        kind: "captcha",
        url: info.url,
        detail: "CAPTCHA verification detected. User interaction is required; AETHER never bypasses CAPTCHAs.",
        detectedAt: Date.now(),
      };
    }
    if (info.hasOtpField || info.mfaText) {
      return {
        kind: "mfa",
        url: info.url,
        detail: "MFA / OTP verification detected. Please complete verification manually.",
        detectedAt: Date.now(),
      };
    }
    if (info.hasPassword) {
      return {
        kind: "login",
        url: info.url,
        detail: "Login password prompt detected. Sign in manually or reuse an authorized isolated profile.",
        detectedAt: Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function extractStructuredPage(page: import("playwright").Page): Promise<BrowserStructuredData> {
  return page.evaluate(() => {
    const headings = Array.from(document.querySelectorAll("h1, h2, h3"))
      .map((el) => (el.textContent || "").trim())
      .filter(Boolean)
      .slice(0, 20);
    const links = Array.from(document.querySelectorAll("a[href]"))
      .map((el) => ({
        text: (el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 100),
        href: (el as HTMLAnchorElement).href || "",
      }))
      .filter((l) => l.text && /^https?:\/\//i.test(l.href))
      .slice(0, 25);
    const metaDesc =
      document.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() || "";
    const excerpt = (document.body?.innerText || "")
      .replace(/\s+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, 1800);
    return {
      title: document.title || "",
      url: location.href,
      headings,
      links,
      metaDescription: metaDesc.slice(0, 300),
      excerpt,
    };
  });
}

function buildComparisonReport(pages: BrowserStructuredData[]): string | undefined {
  if (pages.length < 2) return undefined;
  const lines = [
    `Comparison Report (${pages.length} captured pages/tabs):`,
    "",
    "| # | Title | URL | Key Headings | Summary |",
    "|---|---|---|---|---|",
  ];
  pages.forEach((p, idx) => {
    const title = (p.title || "Untitled").replace(/\|/g, "/").slice(0, 50);
    const url = p.url.slice(0, 60);
    const heads = p.headings.slice(0, 3).join(" · ").replace(/\|/g, "/").slice(0, 70) || "—";
    const summary = (p.metaDescription || p.excerpt).replace(/\s+/g, " ").replace(/\|/g, "/").slice(0, 90);
    lines.push(`| ${idx + 1} | ${title} | ${url} | ${heads} | ${summary} |`);
  });
  return lines.join("\n");
}

export function buildBrowserPlanFromPrompt(
  prompt: string,
  targetUrl?: string,
  previousContextUrl?: string
): BrowserAutomationStep[] {
  const text = String(prompt || "").trim();
  const lower = text.toLowerCase();
  const steps: BrowserAutomationStep[] = [];

  const urls = Array.from(text.matchAll(/https?:\/\/[^\s"'<>]+/gi)).map((m) => m[0]);
  const domainMatches = Array.from(
    text.matchAll(/\b([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|io|in|dev|ai|edu|gov|co|app)(?:\/[^\s"'<>]*)?)\b/gi)
  ).map((m) => `https://${m[1]}`);

  const allUrls = Array.from(
    new Set([...(targetUrl ? [targetUrl] : []), ...urls, ...domainMatches])
  ).slice(0, 4);

  // Follow-up: "pehla result kholo" / "open first result" / "click first link"
  if (
    /\b(pehla|first|1st|top)\s+(?:result|link|video|website|site)\b/i.test(lower) &&
    allUrls.length === 0 &&
    previousContextUrl
  ) {
    steps.push({ action: "goto", url: previousContextUrl, label: `Re-open ${previousContextUrl}` });
    steps.push({ action: "wait_for_load", label: "Wait for results to load" });
    steps.push({
      action: "click",
      selector: previousContextUrl.includes("youtube.com") ? "ytd-video-renderer a#video-title" : "a h3, main a",
      label: "Open first result",
    });
    steps.push({ action: "wait_for_load", label: "Wait for destination page" });
    steps.push({ action: "extract_structured", label: "Read main page content" });
    steps.push({ action: "screenshot", label: "Capture verification screenshot" });
    return steps;
  }

  // YouTube search (e.g., "YouTube par Naruto search karo")
  if (/\byoutube\b/i.test(lower) && /\b(search|dhoondo|dhundo|khojo|play|chala|dekho|shodha)\b/i.test(lower)) {
    const query = text
      .replace(/\b(chrome|browser|open|kholo|aur|and|youtube|par|pe|on|in|search|karo|dhoondo|dhundo|khojo|play|chala|dekho|shodha|jao)\b/gi, " ")
      .replace(/[,।!?]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const ytUrl = query
      ? `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`
      : "https://www.youtube.com/";
    steps.push({ action: "goto", url: ytUrl, label: query ? `Search YouTube for "${query}"` : "Open YouTube" });
    steps.push({ action: "wait_for_load", label: "Wait for YouTube results" });
    if (/\b(pehla|first|1st|play|chala)\b/i.test(lower)) {
      steps.push({
        action: "click",
        selector: "ytd-video-renderer a#video-title",
        label: "Open first YouTube result",
        optional: true,
      });
    }
    steps.push({ action: "extract_structured", label: "Inspect video results" });
    steps.push({ action: "screenshot", label: "Capture verification screenshot" });
    return steps;
  }

  // Direct popular site intents when no explicit URL is written
  if (allUrls.length === 0) {
    if (/\byoutube\b/i.test(lower)) allUrls.push("https://www.youtube.com/");
    else if (/\bgithub\b/i.test(lower)) allUrls.push("https://github.com/");
    else if (/\bgmail\b/i.test(lower)) allUrls.push("https://mail.google.com/");
    else if (/\bwhatsapp\b/i.test(lower)) allUrls.push("https://web.whatsapp.com/");
    else if (/\bspotify\b/i.test(lower)) allUrls.push("https://open.spotify.com/");
    else if (/\bgoogle\s+maps\b|\bmaps\b/i.test(lower)) allUrls.push("https://maps.google.com/");
  }

  // Multi-tab comparison
  if (allUrls.length >= 2 && /\b(compare|comparison|vs|tulna)\b/i.test(lower)) {
    allUrls.forEach((u, idx) => {
      steps.push(
        idx === 0
          ? { action: "goto", url: u, label: `Open source #${idx + 1}: ${u}` }
          : { action: "new_tab", url: u, label: `Open tab #${idx + 1}: ${u}` }
      );
      steps.push({ action: "extract_structured", label: `Extract structured info #${idx + 1}` });
    });
    steps.push({ action: "screenshot", label: "Capture comparison screenshot" });
    return steps;
  }

  // Search (Google / web) including multi-step "search karo aur pehli website open karo"
  const isGoogleSearch =
    (/\b(google|search|dhoondo|dhundo|khojo|shodha|courses?|tutorials?)\b/i.test(lower) ||
      /(सर्च|खोजो|शोधा)/.test(text)) &&
    allUrls.length === 0;
  if (isGoogleSearch) {
    const cleanedQuery = text
      .replace(
        /\b(chrome|browser|google|par|pe|on|open|kholo|aur|and|search|karo|find|dhoondo|dhundo|khojo|shodha|for|comparison|compare|report|banao|pehli|first|1st|website|site|result|uska|main|content|mujhe|batao|jao|please)\b/gi,
        " "
      )
      .replace(/[,।!?]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(cleanedQuery || text)}`;
    steps.push(
      { action: "goto", url: searchUrl, label: `Search Google for "${cleanedQuery || text}"` },
      { action: "wait_for_load", label: "Wait for dynamic search results" }
    );
    if (/\b(pehli|pehla|first|1st|open result|result kholo)\b/i.test(lower)) {
      steps.push(
        { action: "click", selector: "a h3", label: "Open first search result", optional: true },
        { action: "wait_for_load", label: "Wait for opened website" }
      );
    }
    steps.push(
      { action: "extract_structured", label: "Extract headings, links & main content" },
      { action: "screenshot", label: "Capture verification screenshot" }
    );
    return steps;
  }

  // Explicit URL or site shortcut (including login page & GitHub repository workflows)
  const effectiveUrl = allUrls[0] || previousContextUrl;
  if (effectiveUrl) {
    steps.push({ action: "goto", url: effectiveUrl, label: `Navigate to ${effectiveUrl}` });
    steps.push({ action: "wait_for_load", label: "Wait for page to settle" });

    if (/\b(login|sign\s*in|signin|account login|लॉगिन)\b/i.test(lower)) {
      steps.push({
        action: "click",
        text: "Sign in",
        label: "Open login / sign-in page (user enters password/MFA)",
        optional: true,
      });
      steps.push({ action: "wait_for_load", label: "Wait for login page" });
    } else if (/\b(repo|repository|latest changes|commits?)\b/i.test(lower) && effectiveUrl.includes("github.com")) {
      steps.push({
        action: "click",
        text: "Repositories",
        label: "Open Repositories tab on GitHub",
        optional: true,
      });
      steps.push({ action: "wait_for_load", label: "Wait for repositories list" });
    }

    if (/\b(pagination|paginate|scroll|more|all pages|neeche)\b/i.test(lower)) {
      steps.push({ action: "paginate_extract", maxPages: 2, label: "Scroll & collect paginated content" });
    } else {
      steps.push({ action: "extract_structured", label: "Extract structured page content" });
    }
    steps.push({ action: "screenshot", label: "Capture verification screenshot" });
    return steps;
  }

  return [
    { action: "goto", url: "https://www.google.com/", label: "Open Google in Chrome" },
    { action: "extract_structured", label: "Inspect page state & headings" },
    { action: "screenshot", label: "Capture verification screenshot" },
  ];
}

function isBrowserCrashError(errMsg: string): boolean {
  return /target closed|browser has been closed|connection closed|crashed|context closed/i.test(errMsg);
}

/**
 * Serialized queue wrapper so independent concurrent browser requests wait cleanly instead of colliding.
 */
export async function runBrowserWorkflow(req: BrowserWorkflowRequest): Promise<BrowserWorkflowResult> {
  queuedRunsCount += 1;
  let release!: () => void;
  const prev = runMutexChain;
  runMutexChain = new Promise<void>((resolve) => {
    release = resolve;
  });

  await prev;
  queuedRunsCount = Math.max(0, queuedRunsCount - 1);
  try {
    return await runBrowserWorkflowInternal(req);
  } finally {
    release();
  }
}

async function runBrowserWorkflowInternal(
  req: BrowserWorkflowRequest
): Promise<BrowserWorkflowResult> {
  const rawSteps = Array.isArray(req.steps) ? req.steps.slice(0, MAX_STEPS) : [];
  if (rawSteps.length === 0) {
    return {
      ok: false,
      executablePath: null,
      tabCount: 0,
      finalUrl: "",
      pageTitle: "",
      pageExcerpt: "",
      structuredPages: [],
      totalDurationMs: 0,
      stepsCompleted: 0,
      stepsTotal: 0,
      stepResults: [],
      artifacts: [],
      crashRecoveries: 0,
      error: "At least one browser step is required.",
    };
  }

  const startAll = Date.now();
  const headless = req.headless !== false;
  const defaultTimeout = Math.max(2000, Math.min(30000, req.timeoutMs ?? 12000));
  const defaultRetries = Math.max(0, Math.min(3, req.retries ?? 1));
  const profileId = sanitizeProfileId(req.profileId) || undefined;
  const storageStatePath = profileId ? getProfileStorageStatePath(profileId) : undefined;

  const stepResults: BrowserStepExecutionResult[] = [];
  const artifacts: BrowserArtifactRecord[] = [];
  const structuredPages: BrowserStructuredData[] = [];
  let context: import("playwright").BrowserContext | null = null;
  const getContext = (): import("playwright").BrowserContext | null => context;
  let pages: import("playwright").Page[] = [];
  let activePageIndex = 0;
  let execPath: string | null = null;
  let finalUrl = "";
  let pageTitle = "";
  let pageExcerpt = "";
  let crashRecoveries = 0;

  const setupContextAndPage = async (forceRestart = false) => {
    const launched = await getSharedBrowser(headless, forceRestart);
    execPath = launched.executablePath;
    const contextOpts: import("playwright").BrowserContextOptions = {
      acceptDownloads: true,
      viewport: req.viewport || { width: 1280, height: 720 },
      userAgent: req.userAgent,
    };
    if (storageStatePath && fs.existsSync(storageStatePath)) {
      contextOpts.storageState = storageStatePath;
    }
    context = await launched.browser.newContext(contextOpts);
    await context.route("**/*", async (route) => {
      const reqUrl = route.request().url();
      if (reqUrl.startsWith("about:") || reqUrl.startsWith("blob:") || reqUrl.startsWith("data:")) {
        await route.continue();
        return;
      }
      const check = validateBrowserTargetUrl(reqUrl, {
        allowLoopbackForTest: req.allowLoopbackForTest,
      });
      if (!check.ok) {
        await route.abort("blockedbyclient");
        return;
      }
      await route.continue();
    });
    const firstPage = await context.newPage();
    firstPage.setDefaultTimeout(defaultTimeout);
    pages = [firstPage];
    activePageIndex = 0;
    return firstPage;
  };

  activeRunsCount += 1;
  try {
    await setupContextAndPage(false);

    for (let i = 0; i < rawSteps.length; i++) {
      if (req.signal?.aborted) {
        throw new Error("Task cancelled by user.");
      }

      const step = rawSteps[i];
      const stepId = step.id || `bstep-${i + 1}`;
      const label =
        step.label ||
        `${step.action}${step.selector ? ` (${step.selector})` : step.url ? ` (${step.url})` : ""}`;
      const maxAttempts = 1 + (step.retries ?? defaultRetries);
      const stepStart = Date.now();

      req.onStepUpdate?.({
        completedCount: stepResults.filter((s) => s.status === "completed").length,
        totalCount: rawSteps.length,
        currentStep: label,
      });

      let attempt = 0;
      let succeeded = false;
      let lastErr = "";
      let detail = "";
      let extractedText: string | undefined;
      let structuredData: BrowserStructuredData | undefined;
      let artifactId: string | undefined;
      let artifactDownloadUrl: string | undefined;
      let sha256: string | undefined;
      let verified = false;
      let challenge: BrowserChallengeInfo | null = null;

      while (attempt < maxAttempts && !succeeded) {
        attempt += 1;
        try {
          if (req.signal?.aborted) throw new Error("Task cancelled by user.");

          let page = pages[activePageIndex] || pages[0];
          if (!page || page.isClosed()) {
            crashRecoveries += 1;
            page = await setupContextAndPage(true);
          }

          switch (step.action) {
            case "goto": {
              const check = validateBrowserTargetUrl(step.url || "", {
                allowLoopbackForTest: req.allowLoopbackForTest,
              });
              if (!check.ok) throw new Error(check.error);
              const resp = await page.goto(check.url, {
                waitUntil: "domcontentloaded",
                timeout: step.timeoutMs ?? defaultTimeout,
              });
              const status = resp?.status() ?? 0;
              finalUrl = page.url();
              pageTitle = await page.title().catch(() => "");
              verified = Boolean(finalUrl) && (status === 0 || status < 500);
              if (!verified) throw new Error(`Navigation returned HTTP ${status}`);
              detail = `Loaded ${finalUrl} (title: "${pageTitle || "untitled"}", HTTP ${status || "ok"})`;
              challenge = await detectPageChallenge(page);
              break;
            }
            case "new_tab": {
              const activeCtx = getContext();
              if (!activeCtx) throw new Error("Browser context unavailable.");
              const newPage = await activeCtx.newPage();
              newPage.setDefaultTimeout(defaultTimeout);
              pages.push(newPage);
              activePageIndex = pages.length - 1;
              if (step.url) {
                const check = validateBrowserTargetUrl(step.url, {
                  allowLoopbackForTest: req.allowLoopbackForTest,
                });
                if (!check.ok) throw new Error(check.error);
                await newPage.goto(check.url, {
                  waitUntil: "domcontentloaded",
                  timeout: step.timeoutMs ?? defaultTimeout,
                });
              }
              finalUrl = newPage.url();
              pageTitle = await newPage.title().catch(() => "");
              verified = true;
              detail = `Opened tab #${activePageIndex + 1} (${finalUrl || "blank"})`;
              break;
            }
            case "switch_tab": {
              const idx = Math.max(0, Math.min(pages.length - 1, Number(step.tabIndex ?? 0)));
              if (!pages[idx] || pages[idx].isClosed()) throw new Error(`Tab #${idx + 1} is closed.`);
              activePageIndex = idx;
              await pages[idx].bringToFront().catch(() => {});
              finalUrl = pages[idx].url();
              pageTitle = await pages[idx].title().catch(() => "");
              verified = true;
              detail = `Switched to tab #${idx + 1} (${pageTitle || finalUrl})`;
              break;
            }
            case "close_tab": {
              if (pages.length <= 1) {
                detail = "Kept last remaining tab open";
                verified = true;
                break;
              }
              const idx =
                typeof step.tabIndex === "number"
                  ? Math.max(0, Math.min(pages.length - 1, step.tabIndex))
                  : activePageIndex;
              await pages[idx].close().catch(() => {});
              pages.splice(idx, 1);
              activePageIndex = Math.max(0, Math.min(pages.length - 1, activePageIndex));
              verified = true;
              detail = `Closed tab #${idx + 1} (${pages.length} tab(s) remaining)`;
              break;
            }
            case "click": {
              const target = step.selector
                ? page.locator(step.selector).first()
                : step.text
                ? page.getByText(step.text, { exact: false }).first()
                : null;
              if (!target) throw new Error("click requires selector or text.");
              await target.click({ timeout: step.timeoutMs ?? defaultTimeout });
              verified = true;
              finalUrl = page.url();
              detail = `Clicked ${step.selector || `"${step.text}"`}`;
              break;
            }
            case "fill": {
              if (!step.selector) throw new Error("fill requires selector.");
              const loc = page.locator(step.selector).first();
              const desired = String(step.value ?? step.text ?? "");
              await loc.fill(desired, { timeout: step.timeoutMs ?? defaultTimeout });
              const actual = await loc.inputValue().catch(() => desired);
              verified = actual === desired;
              if (!verified) {
                throw new Error(`Field verification mismatch (expected "${desired}", got "${actual}")`);
              }
              detail = `Filled ${step.selector} and verified value`;
              break;
            }
            case "type": {
              if (step.selector) {
                await page.locator(step.selector).first().type(String(step.text ?? step.value ?? ""), {
                  timeout: step.timeoutMs ?? defaultTimeout,
                });
              } else {
                await page.keyboard.type(String(step.text ?? step.value ?? ""));
              }
              verified = true;
              detail = `Typed text${step.selector ? ` into ${step.selector}` : ""}`;
              break;
            }
            case "press": {
              const keyName = String(step.key || "Enter").trim();
              if (
                !ALLOWED_PRESS_KEYS.has(keyName) &&
                !/^(Control|Shift|Alt|Meta)\+[a-zA-Z0-9]$/.test(keyName)
              ) {
                throw new Error(`Unsupported key shortcut: ${keyName}`);
              }
              await page.keyboard.press(keyName);
              verified = true;
              detail = `Pressed ${keyName}`;
              break;
            }
            case "select": {
              if (!step.selector) throw new Error("select requires selector.");
              await page.locator(step.selector).first().selectOption(String(step.value ?? step.text ?? ""));
              verified = true;
              detail = `Selected option in ${step.selector}`;
              break;
            }
            case "check": {
              if (!step.selector) throw new Error("check requires selector.");
              const loc = page.locator(step.selector).first();
              await loc.check();
              verified = await loc.isChecked();
              detail = `Checked ${step.selector}`;
              break;
            }
            case "wait": {
              const ms = Math.max(100, Math.min(8000, step.timeoutMs ?? 800));
              await page.waitForTimeout(ms);
              verified = true;
              detail = `Waited ${ms}ms`;
              break;
            }
            case "wait_for_load": {
              await page
                .waitForLoadState("networkidle", { timeout: Math.min(8000, step.timeoutMs ?? 5000) })
                .catch(() => {});
              verified = true;
              finalUrl = page.url();
              detail = "Dynamic page content settled";
              break;
            }
            case "wait_for_selector": {
              if (!step.selector) throw new Error("wait_for_selector requires selector.");
              await page.locator(step.selector).first().waitFor({
                state: "visible",
                timeout: step.timeoutMs ?? defaultTimeout,
              });
              verified = true;
              detail = `Verified visible selector ${step.selector}`;
              break;
            }
            case "scroll": {
              const dir = step.direction === "up" ? -1 : 1;
              const amt = Math.max(100, Math.min(4000, step.amount ?? 600));
              await page.mouse.wheel(0, dir * amt);
              verified = true;
              detail = `Scrolled ${dir > 0 ? "down" : "up"} ${amt}px`;
              break;
            }
            case "extract_text":
            case "read_page": {
              const rawText = step.selector
                ? await page.locator(step.selector).first().innerText({ timeout: step.timeoutMs ?? defaultTimeout })
                : await page.locator("body").innerText({ timeout: step.timeoutMs ?? defaultTimeout });
              const clean = String(rawText || "")
                .replace(/\s+\n/g, "\n")
                .replace(/\n{3,}/g, "\n\n")
                .trim()
                .slice(0, 4000);
              extractedText = clean;
              if (!step.selector || !pageExcerpt) {
                pageExcerpt = clean.slice(0, 1400);
              }
              finalUrl = page.url();
              pageTitle = await page.title().catch(() => pageTitle);
              verified = clean.length > 0;
              detail = `Extracted ${clean.length} characters from ${step.selector || "page body"}`;
              break;
            }
            case "extract_structured": {
              const struct = await extractStructuredPage(page);
              structuredData = struct;
              structuredPages.push(struct);
              extractedText = struct.excerpt;
              pageExcerpt = struct.excerpt.slice(0, 1400);
              finalUrl = struct.url;
              pageTitle = struct.title;
              verified = Boolean(struct.title || struct.excerpt || struct.headings.length);
              detail = `Collected ${struct.headings.length} headings, ${struct.links.length} links`;
              break;
            }
            case "paginate_extract": {
              const maxPages = Math.max(1, Math.min(4, Number(step.maxPages ?? 2)));
              const chunks: string[] = [];
              for (let p = 0; p < maxPages; p++) {
                const body = await page.locator("body").innerText().catch(() => "");
                chunks.push(`--- Page ${p + 1} ---\n${body.trim().slice(0, 1200)}`);
                if (p < maxPages - 1) {
                  await page.mouse.wheel(0, 900);
                  await page.waitForTimeout(350);
                  if (step.selector) {
                    const nextBtn = page.locator(step.selector).first();
                    if ((await nextBtn.count()) > 0 && (await nextBtn.isVisible().catch(() => false))) {
                      await nextBtn.click().catch(() => {});
                      await page.waitForLoadState("domcontentloaded").catch(() => {});
                    }
                  }
                }
              }
              extractedText = chunks.join("\n\n").slice(0, 4000);
              pageExcerpt = extractedText.slice(0, 1400);
              verified = chunks.length > 0;
              detail = `Collected content across ${chunks.length} scroll/page step(s)`;
              break;
            }
            case "verify_text": {
              const expected = String(step.text || step.value || "").trim();
              if (!expected) throw new Error("verify_text requires text.");
              const bodyText = await page.locator("body").innerText({ timeout: step.timeoutMs ?? defaultTimeout });
              verified = bodyText.toLowerCase().includes(expected.toLowerCase());
              if (!verified) throw new Error(`Expected text "${expected}" not found on page.`);
              detail = `Verified text "${expected}" is present`;
              break;
            }
            case "verify_url": {
              const expectedPart = String(step.url || step.text || "").trim().toLowerCase();
              finalUrl = page.url();
              verified = Boolean(expectedPart) && finalUrl.toLowerCase().includes(expectedPart);
              if (!verified) {
                throw new Error(`Current URL "${finalUrl}" does not match "${expectedPart}".`);
              }
              detail = `Verified URL contains "${expectedPart}"`;
              break;
            }
            case "screenshot": {
              ensureArtifactsDir();
              const id = `scr_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
              const fileName = `${id}.png`;
              const filePath = path.join(getArtifactsDir(), fileName);
              await page.screenshot({ path: filePath, fullPage: Boolean(step.fullPage) });
              const stat = fs.statSync(filePath);
              const digest = computeFileSha256(filePath);
              const rec: BrowserArtifactRecord = {
                id,
                kind: "screenshot",
                fileName,
                mimeType: "image/png",
                sizeBytes: stat.size,
                sha256: digest,
                createdAt: Date.now(),
                downloadUrl: `/api/automation/artifacts/${encodeURIComponent(id)}`,
              };
              saveArtifactRecord(rec);
              artifacts.push(rec);
              artifactId = rec.id;
              artifactDownloadUrl = rec.downloadUrl;
              sha256 = digest;
              verified = stat.size > 0;
              detail = `Saved screenshot (${Math.round(stat.size / 1024)} KB, sha256:${digest.slice(0, 8)})`;
              break;
            }
            case "download": {
              ensureArtifactsDir();
              const downloadPromise = page.waitForEvent("download", {
                timeout: step.timeoutMs ?? defaultTimeout,
              });
              if (step.selector) {
                await page.locator(step.selector).first().click({ timeout: step.timeoutMs ?? defaultTimeout });
              } else if (step.text) {
                await page.getByText(step.text, { exact: false }).first().click({ timeout: step.timeoutMs ?? defaultTimeout });
              } else {
                throw new Error("download requires selector or text pointing to a download link/button.");
              }
              const dl = await downloadPromise;
              const id = `dl_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
              const suggested = sanitizeFileName(step.fileName || dl.suggestedFilename() || "download.bin");
              const fileName = `${id}_${suggested}`;
              const destPath = path.resolve(getArtifactsDir(), fileName);
              if (!destPath.startsWith(path.resolve(getArtifactsDir()) + path.sep)) {
                throw new Error("Invalid download destination path.");
              }
              await dl.saveAs(destPath);
              const stat = fs.statSync(destPath);
              if (stat.size <= 0) {
                fs.unlinkSync(destPath);
                throw new Error("Downloaded file was empty (verification failed).");
              }
              if (stat.size > MAX_DOWNLOAD_BYTES) {
                fs.unlinkSync(destPath);
                throw new Error("Downloaded file exceeds 25MB safety limit.");
              }
              const digest = computeFileSha256(destPath);
              const rec: BrowserArtifactRecord = {
                id,
                kind: "download",
                fileName,
                mimeType: "application/octet-stream",
                sizeBytes: stat.size,
                sha256: digest,
                createdAt: Date.now(),
                downloadUrl: `/api/automation/artifacts/${encodeURIComponent(id)}`,
              };
              saveArtifactRecord(rec);
              artifacts.push(rec);
              artifactId = rec.id;
              artifactDownloadUrl = rec.downloadUrl;
              sha256 = digest;
              verified = true;
              detail = `Downloaded & verified ${suggested} (${stat.size} bytes, sha256:${digest.slice(0, 8)})`;
              break;
            }
            case "upload": {
              if (!step.selector) throw new Error("upload requires selector.");
              const uploadPath = resolveSafeUploadPath(step.folderName, step.fileName);
              await page.locator(step.selector).first().setInputFiles(uploadPath);
              const inputFileCount = await page
                .locator(step.selector)
                .first()
                .evaluate((el) => (el as HTMLInputElement).files?.length ?? 0)
                .catch(() => 1);
              verified = inputFileCount > 0;
              if (!verified) throw new Error("Upload verification failed (no file attached).");
              detail = `Uploaded & verified ${path.basename(uploadPath)} to ${step.selector}`;
              break;
            }
            default:
              throw new Error(`Unsupported browser step action: ${String(step.action)}`);
          }
          succeeded = true;
        } catch (err) {
          lastErr = err instanceof Error ? err.message : String(err);
          if (isBrowserCrashError(lastErr) && crashRecoveries < 2) {
            crashRecoveries += 1;
            await setupContextAndPage(true).catch(() => {});
          }
          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, 350 * attempt));
          }
        }
      }

      if (challenge && !step.optional && (challenge.kind === "captcha" || challenge.kind === "mfa")) {
        const pausedResult: BrowserStepExecutionResult = {
          stepIndex: i,
          id: stepId,
          action: step.action,
          label,
          status: "paused_for_user",
          attempts: attempt,
          durationMs: Date.now() - stepStart,
          verified,
          detail: challenge.detail,
          challenge,
        };
        stepResults.push(pausedResult);
        return {
          ok: false,
          pausedForUser: true,
          challenge,
          executablePath: execPath,
          profileId,
          tabCount: pages.length,
          finalUrl,
          pageTitle,
          pageExcerpt,
          structuredPages,
          totalDurationMs: Date.now() - startAll,
          stepsCompleted: stepResults.filter((s) => s.status === "completed").length,
          stepsTotal: rawSteps.length,
          stepResults,
          artifacts,
          crashRecoveries,
          error: challenge.detail,
        };
      }

      const result: BrowserStepExecutionResult = {
        stepIndex: i,
        id: stepId,
        action: step.action,
        label,
        status: succeeded ? "completed" : step.optional ? "skipped" : "failed",
        attempts: attempt,
        durationMs: Date.now() - stepStart,
        verified,
        detail: succeeded ? detail : undefined,
        extractedText,
        structuredData,
        artifactId,
        artifactDownloadUrl,
        sha256,
        challenge: challenge || undefined,
        error: succeeded ? undefined : lastErr,
      };
      stepResults.push(result);

      req.onStepUpdate?.({
        completedCount: stepResults.filter((s) => s.status === "completed").length,
        totalCount: rawSteps.length,
        currentStep: label,
        stepResult: result,
      });

      if (!succeeded && !step.optional) {
        lastBrowserError = lastErr;
        return {
          ok: false,
          executablePath: execPath,
          profileId,
          tabCount: pages.length,
          finalUrl,
          pageTitle,
          pageExcerpt,
          structuredPages,
          comparisonReport: buildComparisonReport(structuredPages),
          totalDurationMs: Date.now() - startAll,
          stepsCompleted: stepResults.filter((s) => s.status === "completed").length,
          stepsTotal: rawSteps.length,
          stepResults,
          artifacts,
          crashRecoveries,
          error: `Step "${label}" failed after ${attempt} attempt(s): ${lastErr}`,
        };
      }
    }

    const activeCtx = getContext();
    if (storageStatePath && activeCtx) {
      await activeCtx.storageState({ path: storageStatePath }).catch(() => {});
    }

    const activePage = pages[activePageIndex] || pages[0];
    finalUrl = activePage && !activePage.isClosed() ? activePage.url() : finalUrl;
    pageTitle = activePage && !activePage.isClosed() ? await activePage.title().catch(() => pageTitle) : pageTitle;
    lastBrowserError = null;

    return {
      ok: true,
      executablePath: execPath,
      profileId,
      tabCount: pages.length,
      finalUrl,
      pageTitle,
      pageExcerpt,
      structuredPages,
      comparisonReport: buildComparisonReport(structuredPages),
      totalDurationMs: Date.now() - startAll,
      stepsCompleted: stepResults.filter((s) => s.status === "completed").length,
      stepsTotal: rawSteps.length,
      stepResults,
      artifacts,
      crashRecoveries,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    lastBrowserError = message;
    return {
      ok: false,
      executablePath: execPath,
      profileId,
      tabCount: pages.length,
      finalUrl,
      pageTitle,
      pageExcerpt,
      structuredPages,
      comparisonReport: buildComparisonReport(structuredPages),
      totalDurationMs: Date.now() - startAll,
      stepsCompleted: stepResults.filter((s) => s.status === "completed").length,
      stepsTotal: rawSteps.length,
      stepResults,
      artifacts,
      crashRecoveries,
      error: message,
    };
  } finally {
    if (context) {
      await (context as import("playwright").BrowserContext).close().catch(() => {});
    }
    activeRunsCount = Math.max(0, activeRunsCount - 1);
    scheduleIdleClose();
  }
}
