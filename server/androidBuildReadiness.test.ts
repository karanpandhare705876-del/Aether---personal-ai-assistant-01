import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const ANDROID_DIR = path.resolve(process.cwd(), "android-companion");

test("Android Companion Gradle, AGP, Kotlin, SDK, ProGuard, and Release Guard configuration are consistent", () => {
  const rootGradle = fs.readFileSync(path.join(ANDROID_DIR, "build.gradle.kts"), "utf8");
  assert.match(rootGradle, /com\.android\.application"\)\s+version\s+"8\.5\.2"/);
  assert.match(rootGradle, /org\.jetbrains\.kotlin\.android"\)\s+version\s+"1\.9\.25"/);

  const wrapperProps = fs.readFileSync(
    path.join(ANDROID_DIR, "gradle/wrapper/gradle-wrapper.properties"),
    "utf8"
  );
  assert.match(wrapperProps, /gradle-8\.7-bin\.zip/);

  const appGradle = fs.readFileSync(path.join(ANDROID_DIR, "app/build.gradle.kts"), "utf8");
  assert.match(appGradle, /applicationId\s*=\s*"ai\.aether\.companion"/);
  assert.match(appGradle, /compileSdk\s*=\s*34/);
  assert.match(appGradle, /minSdk\s*=\s*26/);
  assert.match(appGradle, /targetSdk\s*=\s*34/);
  assert.match(appGradle, /JavaVersion\.VERSION_17/);
  assert.match(appGradle, /jvmTarget\s*=\s*"17"/);
  assert.match(appGradle, /isReleaseTask/);
  assert.match(appGradle, /10\.0\.2\.2/);
  assert.match(appGradle, /usesCleartextTraffic/);

  const manifest = fs.readFileSync(
    path.join(ANDROID_DIR, "app/src/main/AndroidManifest.xml"),
    "utf8"
  );
  assert.match(manifest, /\$\{usesCleartextTraffic\}/);
  assert.match(manifest, /android\.permission\.BIND_ACCESSIBILITY_SERVICE/);
  assert.match(manifest, /android\.permission\.BIND_NOTIFICATION_LISTENER_SERVICE/);
  assert.match(manifest, /AetherAccessibilityService/);
  assert.match(manifest, /AetherNotificationListenerService/);
  assert.match(manifest, /AetherOverlayService/);
  assert.ok(fs.existsSync(path.join(ANDROID_DIR, "app/src/main/java/ai/aether/companion/AetherBridgeClient.kt")));
  assert.ok(fs.existsSync(path.join(ANDROID_DIR, "app/src/main/java/ai/aether/companion/AetherNotificationListenerService.kt")));

  const proguard = fs.readFileSync(path.join(ANDROID_DIR, "app/proguard-rules.pro"), "utf8");
  assert.match(proguard, /@android\.webkit\.JavascriptInterface/);
  assert.match(proguard, /AetherAndroidBridge/);

  const out = execFileSync("bash", ["android-companion/scripts/verify-android-project.sh"], {
    encoding: "utf8",
  });
  assert.match(out, /PASS: All Android project structure/);
});
