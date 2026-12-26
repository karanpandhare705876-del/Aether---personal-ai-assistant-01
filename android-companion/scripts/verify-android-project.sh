#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

echo "=== AETHER Android Companion Static Project Verification ==="

required_files=(
  "build.gradle.kts"
  "settings.gradle.kts"
  "gradle.properties"
  "gradle/wrapper/gradle-wrapper.properties"
  "app/build.gradle.kts"
  "app/proguard-rules.pro"
  "app/src/main/AndroidManifest.xml"
  "app/src/main/java/ai/aether/companion/MainActivity.kt"
  "app/src/main/java/ai/aether/companion/OverlayPermissionActivity.kt"
  "app/src/main/java/ai/aether/companion/BaseCompanionOverlayService.kt"
  "app/src/main/java/ai/aether/companion/AetherOverlayService.kt"
  "app/src/main/java/ai/aether/companion/AerisOverlayService.kt"
  "app/src/main/java/ai/aether/companion/AetherAccessibilityService.kt"
  "app/src/main/java/ai/aether/companion/AetherNotificationListenerService.kt"
  "app/src/main/java/ai/aether/companion/AetherBridgeClient.kt"
  "app/src/main/java/ai/aether/companion/AetherDeviceControlHelper.kt"
  "app/src/main/java/ai/aether/companion/AetherQuickTileService.kt"
  "app/src/main/java/ai/aether/companion/AetherAudioManager.kt"
  "app/src/main/assets/offline.html"
  "app/src/main/assets/hologram_core.html"
  "app/src/main/res/xml/aether_accessibility_config.xml"
  "app/src/main/res/xml/shortcuts.xml"
  "app/src/main/res/values/strings.xml"
  "app/src/main/res/values/themes.xml"
  "app/src/main/res/drawable/ic_launcher_aether.xml"
  "scripts/build-apk.sh"
  "BUILD_GUIDE.md"
)

for f in "${required_files[@]}"; do
  if [[ ! -f "$f" ]]; then
    echo "FAIL: Missing required Android file: $f"
    exit 1
  fi
done

grep -q '8.5.2' build.gradle.kts || { echo "FAIL: Expected AGP 8.5.2 in build.gradle.kts"; exit 1; }
grep -q '1.9.25' build.gradle.kts || { echo "FAIL: Expected Kotlin 1.9.25 in build.gradle.kts"; exit 1; }
grep -q 'gradle-8.7' gradle/wrapper/gradle-wrapper.properties || { echo "FAIL: Expected Gradle 8.7 in gradle-wrapper.properties"; exit 1; }
grep -q 'compileSdk = 34' app/build.gradle.kts || { echo "FAIL: Expected compileSdk = 34"; exit 1; }
grep -q 'targetSdk = 34' app/build.gradle.kts || { echo "FAIL: Expected targetSdk = 34"; exit 1; }
grep -q 'minSdk = 26' app/build.gradle.kts || { echo "FAIL: Expected minSdk = 26"; exit 1; }
grep -q 'VERSION_17' app/build.gradle.kts || { echo "FAIL: Expected JavaVersion.VERSION_17"; exit 1; }
grep -q 'isReleaseTask' app/build.gradle.kts || { echo "FAIL: Expected release host URL guard in app/build.gradle.kts"; exit 1; }
grep -q 'usesCleartextTraffic' app/src/main/AndroidManifest.xml || { echo "FAIL: Missing usesCleartextTraffic attribute"; exit 1; }
grep -q 'JavascriptInterface' app/proguard-rules.pro || { echo "FAIL: Missing JavascriptInterface keep rule"; exit 1; }

if command -v python3 >/dev/null 2>&1; then
  python3 - <<'PY'
import glob, xml.etree.ElementTree as ET
xml_files = sorted(glob.glob("app/src/main/**/*.xml", recursive=True))
assert xml_files, "No XML files found"
for x in xml_files:
    ET.parse(x)
print(f"XML validation passed ({len(xml_files)} files).")
PY
fi

bash -n scripts/build-apk.sh
echo "PASS: All Android project structure, Gradle/AGP versions, XML files, and release guards verified."
if [[ ! -f "gradle/wrapper/gradle-wrapper.jar" ]]; then
  echo "INFO: gradle/wrapper/gradle-wrapper.jar is absent in this Node container; Android Studio or 'gradle wrapper --gradle-version 8.7' generates it on the build machine."
fi
