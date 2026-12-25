import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { getPlatformDistributionStatus, mimeTypeForPlatform } from "./platformDistribution.ts";

test("platformDistribution reports all 5 unified platforms truthfully without fabricating binary URLs", () => {
  const status = getPlatformDistributionStatus("https://example.com");
  assert.equal(status.unifiedBrain, true);
  assert.equal(status.secretsExposedInClients, false);
  assert.deepEqual(
    status.platforms.map((p) => p.id),
    ["web", "android", "windows", "macos", "linux"]
  );

  const web = status.platforms.find((p) => p.id === "web");
  assert.ok(web);
  assert.equal(web.ready, true);
  assert.equal(web.status, "live");
  assert.equal(web.downloadUrl, "https://example.com");

  // Unbuilt native installers must never claim to be ready or expose fake links
  for (const id of ["android", "windows", "macos", "linux"] as const) {
    const plat = status.platforms.find((p) => p.id === id);
    assert.ok(plat);
    if (!plat.ready) {
      assert.equal(plat.downloadUrl, null);
      assert.equal(plat.status, "ci_required");
      assert.ok(plat.workflowFile);
    }
  }

  assert.equal(mimeTypeForPlatform("aether.apk"), "application/vnd.android.package-archive");
  assert.equal(mimeTypeForPlatform("aether.exe"), "application/vnd.microsoft.portable-executable");
  assert.equal(mimeTypeForPlatform("aether.dmg"), "application/x-apple-diskimage");
  assert.equal(mimeTypeForPlatform("aether.deb"), "application/vnd.debian.binary-package");
});

test("PWA manifest, icons, service worker, and Desktop Electron configs exist", () => {
  const root = process.cwd();
  const manifest = JSON.parse(
    fs.readFileSync(path.join(root, "public/manifest.webmanifest"), "utf8")
  ) as { id?: string; short_name?: string; display?: string; icons?: Array<{ sizes?: string; purpose?: string }> };
  assert.equal(manifest.id, "/");
  assert.equal(manifest.display, "standalone");
  assert.ok((manifest.short_name || "").length <= 12);
  assert.ok(manifest.icons?.some((i) => i.sizes === "192x192"));
  assert.ok(manifest.icons?.some((i) => i.sizes === "512x512" && i.purpose === "maskable"));

  for (const file of [
    "public/pwa-192x192.png",
    "public/pwa-512x512.png",
    "public/pwa-maskable-512x512.png",
    "public/apple-touch-icon.png",
    "public/sw.js",
    "desktop/package.json",
    "desktop/main.cjs",
    "desktop/preload.cjs",
    "desktop/offline.html",
    "desktop/electron-builder.yml",
    ".github/workflows/build-android-apk.yml",
    ".github/workflows/build-desktop-apps.yml",
  ]) {
    assert.ok(fs.existsSync(path.join(root, file)), `Missing expected file: ${file}`);
  }
});
