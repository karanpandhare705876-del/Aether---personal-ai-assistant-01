#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if ! command -v gradle >/dev/null 2>&1 && [[ ! -x "./gradlew" ]]; then
  echo "Android SDK / Gradle is not installed in this environment."
  echo "Open android-companion/ in Android Studio or run inside an Android SDK container."
  exit 1
fi

CMD="gradle"
if [[ -x "./gradlew" ]]; then
  CMD="./gradlew"
fi

BUILD_TYPE="${1:-debug}"
if [[ "$BUILD_TYPE" == "release" ]]; then
  "$CMD" assembleRelease
  echo "Release APK output: app/build/outputs/apk/release/"
else
  "$CMD" assembleDebug
  echo "Debug APK output: app/build/outputs/apk/debug/app-debug.apk"
fi
