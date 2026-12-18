#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

SUBCMD="${1:-debug}"

check_jdk17() {
  if ! command -v java >/dev/null 2>&1; then
    echo "ERROR: JDK 17+ is not installed in this environment."
    echo "Open android-companion/ in Android Studio (JDK 17 + Android SDK 34) to build the APK."
    exit 1
  fi
  local ver_raw major
  ver_raw="$(java -version 2>&1 | head -n 1 || true)"
  major="$(echo "$ver_raw" | sed -E 's/.*"([0-9]+).*/\1/' || echo "0")"
  if [[ -z "$major" || "$major" -lt 17 ]]; then
    echo "ERROR: JDK 17 or newer required (detected: $ver_raw)."
    exit 1
  fi
}

check_android_sdk() {
  local sdk_dir="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
  if [[ -z "$sdk_dir" || ! -d "$sdk_dir" ]]; then
    echo "ERROR: ANDROID_HOME / ANDROID_SDK_ROOT is not configured."
    echo "Install Android SDK Platform 34 or open android-companion/ in Android Studio."
    exit 1
  fi
  if [[ ! -d "$sdk_dir/platforms/android-34" ]]; then
    echo "ERROR: Android SDK Platform 34 ($sdk_dir/platforms/android-34) is missing."
    exit 1
  fi
}

resolve_gradle_cmd() {
  if [[ -x "./gradlew" && -f "./gradle/wrapper/gradle-wrapper.jar" ]]; then
    echo "./gradlew"
    return
  fi
  if command -v gradle >/dev/null 2>&1; then
    echo "gradle"
    return
  fi
  echo ""
}

verify_apk() {
  local apk_path="${1:-}"
  if [[ -z "$apk_path" || ! -f "$apk_path" ]]; then
    echo "Usage: bash scripts/build-apk.sh verify <path-to-apk>"
    exit 1
  fi
  echo "Verifying APK artifact: $apk_path"
  if command -v unzip >/dev/null 2>&1; then
    unzip -l "$apk_path" | grep -q "AndroidManifest.xml" || {
      echo "ERROR: AndroidManifest.xml missing inside APK archive."
      exit 1
    }
    unzip -l "$apk_path" | grep -q "classes.dex" || {
      echo "ERROR: classes.dex missing inside APK archive."
      exit 1
    }
  fi
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$apk_path"
  fi
  local sdk_dir="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
  if [[ -n "$sdk_dir" ]]; then
    local apksigner aapt2
    apksigner="$(find "$sdk_dir/build-tools" -name "apksigner" 2>/dev/null | sort -V | tail -n 1 || true)"
    aapt2="$(find "$sdk_dir/build-tools" -name "aapt2" 2>/dev/null | sort -V | tail -n 1 || true)"
    if [[ -n "$aapt2" ]]; then
      echo "--- APK Badging ---"
      "$aapt2" dump badging "$apk_path" | head -n 5
    fi
    if [[ -n "$apksigner" ]]; then
      echo "--- APK Signature ---"
      "$apksigner" verify --verbose "$apk_path"
    fi
  fi
  echo "APK structural checks passed."
}

if [[ "$SUBCMD" == "verify" ]]; then
  verify_apk "${2:-}"
  exit 0
fi

check_jdk17
check_android_sdk
CMD="$(resolve_gradle_cmd)"
if [[ -z "$CMD" ]]; then
  echo "ERROR: Neither Gradle 8.7 nor ./gradlew (+ gradle/wrapper/gradle-wrapper.jar) was found."
  echo "Run 'gradle wrapper --gradle-version 8.7' or open android-companion/ in Android Studio."
  exit 1
fi

if [[ "$SUBCMD" == "release" ]]; then
  HOST="${AETHER_ANDROID_HOST_URL:-${APP_URL:-}}"
  if [[ -z "$HOST" || "$HOST" =~ (10\.0\.2\.2|localhost|127\.0\.0\.1|0\.0\.0\.0) ]]; then
    echo "ERROR: Release APK requires AETHER_ANDROID_HOST_URL set to a reachable HTTPS server URL."
    exit 1
  fi
  "$CMD" assembleRelease
  APK_OUT="$(find app/build/outputs/apk/release -name '*.apk' 2>/dev/null | head -n 1 || true)"
  echo "Release APK output: ${APK_OUT:-app/build/outputs/apk/release/}"
  if [[ -n "$APK_OUT" && -f "$APK_OUT" ]]; then
    verify_apk "$APK_OUT"
  fi
else
  "$CMD" assembleDebug
  APK_OUT="app/build/outputs/apk/debug/app-debug.apk"
  echo "Debug APK output: $APK_OUT"
  if [[ -f "$APK_OUT" ]]; then
    verify_apk "$APK_OUT"
  fi
fi
