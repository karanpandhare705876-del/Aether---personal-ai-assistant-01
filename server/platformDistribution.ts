import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type PlatformId = "web" | "android" | "windows" | "macos" | "linux";

export interface PlatformArtifactInfo {
  id: PlatformId;
  label: string;
  packageFormat: string;
  status: "live" | "ready" | "ci_required";
  ready: boolean;
  fileName: string | null;
  absPath: string | null;
  sizeBytes: number;
  sha256: string | null;
  downloadUrl: string | null;
  workflowFile: string | null;
  reason: string;
  nativeFeatures: string[];
  limitations: string | null;
}

export interface PlatformDistributionStatus {
  ecosystem: "AETHER & AERIS";
  version: string;
  backendUrl: string;
  unifiedBrain: true;
  secretsExposedInClients: false;
  githubRepo: string;
  githubReleasesUrl: string;
  platforms: PlatformArtifactInfo[];
  checkedAt: string;
}

const GITHUB_REPO = "karanpandhare705876-del/Aether---personal-ai-assistant-01";
const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases`;

const ARTIFACT_SEARCH_CANDIDATES: Record<Exclude<PlatformId, "web">, string[]> = {
  android: [
    "android-companion/aether-aeris-android-release.apk",
    "android-companion/app/build/outputs/apk/release/app-release.apk",
    "android-companion/aether-aeris-android-debug.apk",
    "android-companion/app/build/outputs/apk/debug/app-debug.apk",
    "dist/releases/aether-aeris-android.apk",
  ],
  windows: [
    "desktop/dist-desktop",
    "dist/releases",
  ],
  macos: [
    "desktop/dist-desktop",
    "dist/releases",
  ],
  linux: [
    "desktop/dist-desktop",
    "dist/releases",
  ],
};

function computeSha256(absPath: string): string | null {
  try {
    const stat = fs.statSync(absPath);
    if (!stat.isFile() || stat.size > 250 * 1024 * 1024) return null;
    const hash = crypto.createHash("sha256");
    hash.update(fs.readFileSync(absPath));
    return hash.digest("hex");
  } catch {
    return null;
  }
}

export function findVerifiedArtifact(
  platform: Exclude<PlatformId, "web">,
  baseDir = process.cwd()
): { exists: true; absPath: string; fileName: string; sizeBytes: number; sha256: string | null } | { exists: false } {
  const rootDir = path.resolve(baseDir);
  const extPattern: Record<Exclude<PlatformId, "web">, RegExp> = {
    android: /\.apk$/i,
    windows: /\.exe$/i,
    macos: /\.dmg$/i,
    linux: /\.(appimage|deb)$/i,
  };
  const pattern = extPattern[platform];

  for (const rel of ARTIFACT_SEARCH_CANDIDATES[platform]) {
    const abs = path.join(rootDir, rel);
    if (!fs.existsSync(abs)) continue;
    const stat = fs.statSync(abs);
    if (stat.isFile() && pattern.test(abs) && stat.size > 0) {
      return {
        exists: true,
        absPath: abs,
        fileName: path.basename(abs),
        sizeBytes: stat.size,
        sha256: computeSha256(abs),
      };
    }
    if (stat.isDirectory()) {
      const files = fs.readdirSync(abs).filter((f) => pattern.test(f));
      for (const f of files) {
        const fileAbs = path.join(abs, f);
        const fStat = fs.statSync(fileAbs);
        if (fStat.isFile() && fStat.size > 0) {
          return {
            exists: true,
            absPath: fileAbs,
            fileName: f,
            sizeBytes: fStat.size,
            sha256: computeSha256(fileAbs),
          };
        }
      }
    }
  }
  return { exists: false };
}

function readPackageVersion(baseDir = process.cwd()): string {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(baseDir, "package.json"), "utf8")) as {
      version?: string;
    };
    return pkg.version && pkg.version !== "0.0.0" ? pkg.version : "1.0.0";
  } catch {
    return "1.0.0";
  }
}

export function getPlatformDistributionStatus(
  resolvedBackendUrl: string,
  baseDir = process.cwd()
): PlatformDistributionStatus {
  const version = readPackageVersion(baseDir);
  const android = findVerifiedArtifact("android", baseDir);
  const windows = findVerifiedArtifact("windows", baseDir);
  const macos = findVerifiedArtifact("macos", baseDir);
  const linux = findVerifiedArtifact("linux", baseDir);

  const platforms: PlatformArtifactInfo[] = [
    {
      id: "web",
      label: "Web App (PWA)",
      packageFormat: "HTTPS Browser / Installable PWA",
      status: "live",
      ready: true,
      fileName: null,
      absPath: null,
      sizeBytes: 0,
      sha256: null,
      downloadUrl: resolvedBackendUrl,
      workflowFile: null,
      reason: "Live now in Chrome, Edge, Firefox, Safari, and installable as a standalone PWA with offline shell caching.",
      nativeFeatures: [
        "Unified AETHER & AERIS Central Brain",
        "Voice I/O & multilingual speech",
        "Camera, microphone & notifications (with permission)",
        "Offline shell cache & auto-reconnect",
        "Cross-device Firebase & server sync",
      ],
      limitations: "System-wide floating overlays and OS Accessibility automation require the native Android APK or Desktop app.",
    },
    {
      id: "android",
      label: "Android (APK)",
      packageFormat: "Signed .apk (API 26–34)",
      status: android.exists ? "ready" : "ci_required",
      ready: android.exists,
      fileName: android.exists ? android.fileName : null,
      absPath: android.exists ? android.absPath : null,
      sizeBytes: android.exists ? android.sizeBytes : 0,
      sha256: android.exists ? android.sha256 : null,
      downloadUrl: android.exists ? "/api/platform/download/android" : null,
      workflowFile: ".github/workflows/build-android-apk.yml",
      reason: android.exists
        ? "Verified compiled APK found on disk and ready for download."
        : "JDK 17 and Android SDK are not installed on this Node.js server. Push to GitHub and run build-android-apk.yml to generate and publish the real signed APK to GitHub Releases.",
      nativeFeatures: [
        "Floating AETHER & AERIS hologram overlays",
        "Quick Settings tile & launcher shortcuts",
        "Android Share Sheet text intake",
        "Accessibility automation & device actions",
        "Native TTS, mic, camera & notifications",
      ],
      limitations: "Some OEM battery managers restrict background overlays unless set to Unrestricted.",
    },
    {
      id: "windows",
      label: "Windows",
      packageFormat: "NSIS Installer (.exe, x64)",
      status: windows.exists ? "ready" : "ci_required",
      ready: windows.exists,
      fileName: windows.exists ? windows.fileName : null,
      absPath: windows.exists ? windows.absPath : null,
      sizeBytes: windows.exists ? windows.sizeBytes : 0,
      sha256: windows.exists ? windows.sha256 : null,
      downloadUrl: windows.exists ? "/api/platform/download/windows" : null,
      workflowFile: ".github/workflows/build-desktop-apps.yml",
      reason: windows.exists
        ? "Verified Windows installer (.exe) found on disk."
        : "Windows .exe installer builds natively on GitHub Actions (windows-latest) via .github/workflows/build-desktop-apps.yml — no Wine/NSIS toolchain on this sandbox server.",
      nativeFeatures: [
        "System tray & quick-launch menu",
        "Global shortcuts (Ctrl+Shift+A / Ctrl+Shift+Space)",
        "Native notifications & window bounds persistence",
        "Permissioned file & folder dialogs",
        "Camera, microphone & offline auto-reconnect",
      ],
      limitations: "Mobile-only Android Accessibility APIs are replaced by native desktop file/tray/shortcut integrations.",
    },
    {
      id: "macos",
      label: "macOS",
      packageFormat: "Disk Image (.dmg, arm64 / x64)",
      status: macos.exists ? "ready" : "ci_required",
      ready: macos.exists,
      fileName: macos.exists ? macos.fileName : null,
      absPath: macos.exists ? macos.absPath : null,
      sizeBytes: macos.exists ? macos.sizeBytes : 0,
      sha256: macos.exists ? macos.sha256 : null,
      downloadUrl: macos.exists ? "/api/platform/download/macos" : null,
      workflowFile: ".github/workflows/build-desktop-apps.yml",
      reason: macos.exists
        ? "Verified macOS installer (.dmg) found on disk."
        : "macOS .dmg requires macOS runner (macos-latest) in .github/workflows/build-desktop-apps.yml to package and publish to GitHub Releases.",
      nativeFeatures: [
        "Menu bar tray & quick-launch controls",
        "Global shortcuts (Cmd+Shift+A / Cmd+Shift+Space)",
        "Native notifications & resizable window",
        "Permissioned file & folder dialogs",
        "Camera, microphone & offline recovery",
      ],
      limitations: "Unsigned builds may require right-click -> Open on first launch until Apple notarization secrets are added.",
    },
    {
      id: "linux",
      label: "Linux",
      packageFormat: "AppImage & .deb (x64)",
      status: linux.exists ? "ready" : "ci_required",
      ready: linux.exists,
      fileName: linux.exists ? linux.fileName : null,
      absPath: linux.exists ? linux.absPath : null,
      sizeBytes: linux.exists ? linux.sizeBytes : 0,
      sha256: linux.exists ? linux.sha256 : null,
      downloadUrl: linux.exists ? "/api/platform/download/linux" : null,
      workflowFile: ".github/workflows/build-desktop-apps.yml",
      reason: linux.exists
        ? "Verified Linux package found on disk."
        : "Linux AppImage/.deb packages build via .github/workflows/build-desktop-apps.yml (ubuntu-latest) and publish to GitHub Releases.",
      nativeFeatures: [
        "System tray (libappindicator compatible)",
        "Global shortcuts (Ctrl+Shift+A / Ctrl+Shift+Space)",
        "Desktop notifications & window management",
        "Permissioned file & folder picker",
        "Camera, microphone & offline recovery",
      ],
      limitations: "Global shortcuts on Wayland depend on desktop compositor portal support.",
    },
  ];

  return {
    ecosystem: "AETHER & AERIS",
    version,
    backendUrl: resolvedBackendUrl,
    unifiedBrain: true,
    secretsExposedInClients: false,
    githubRepo: GITHUB_REPO,
    githubReleasesUrl: GITHUB_RELEASES_URL,
    platforms,
    checkedAt: new Date().toISOString(),
  };
}

export function mimeTypeForPlatform(fileName: string): string {
  if (/\.apk$/i.test(fileName)) return "application/vnd.android.package-archive";
  if (/\.exe$/i.test(fileName)) return "application/vnd.microsoft.portable-executable";
  if (/\.dmg$/i.test(fileName)) return "application/x-apple-diskimage";
  if (/\.deb$/i.test(fileName)) return "application/vnd.debian.binary-package";
  return "application/octet-stream";
}
