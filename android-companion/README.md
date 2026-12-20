# AETHER Android Companion & Standalone APK Project

This directory is a complete standalone **Android Gradle + Kotlin** project (`ai.aether.companion`, `minSdk = 26`, `targetSdk = 34`, AGP `8.5.2`, Gradle `8.7`, Kotlin `1.9.25`, JDK `17`) containing:

- **Launcher App (`MainActivity.kt`)**: Splash transition, full-screen interactive AETHER/AERIS WebView, runtime microphone/camera/notification permissions, Android back navigation, offline fallback (`assets/offline.html`), and native `AetherAndroid` JS bridge (`launchApp`, `launchAppByLabel`, `openUrl`, `toggleFlashlight`, `adjustVolume`, `mediaControl`, `openDeviceSetting`, `setAlarm`, `setTimer`, `performAccessibilityAction`, TTS, share sheet, host URL persistence, and floating overlay launcher).
- **Floating System Overlay (`OverlayPermissionActivity.kt`, `AetherOverlayService.kt`)**: Foreground service supporting `SYSTEM_ALERT_WINDOW` draggable floating overlay.
- **Accessibility Service (`AetherAccessibilityService.kt`)**: User-enabled screen automation (`go_back`, `go_home`, `recents`, `scroll_down`, `scroll_up`, `click_text`, `screenshot`) with `accessibility_service` disclosure config.

## Quick Verification & Build

- Run offline static verification anywhere (no Android SDK needed):
  ```bash
  bash android-companion/scripts/verify-android-project.sh
  ```
- Compile and verify a debug or signed release APK on a JDK 17 + Android SDK 34 machine (or Android Studio):
  - See [BUILD_GUIDE.md](./BUILD_GUIDE.md) for full `assembleDebug`, `assembleRelease` (with mandatory HTTPS `AETHER_ANDROID_HOST_URL` validation), `scripts/build-apk.sh verify`, and `adb install -r` steps.

## Device Bridge Protocol (Android + Laptop)

Your Aether server exposes a token-protected Device Bridge so this APK can receive queued commands alongside your laptop agent:

1. In the Aether web UI, open **Devices** on any automation card and generate a one-time pairing code (`expectedType: "android"`).
2. Call `POST /api/bridge/devices/register` with `{ code, name, type: "android", capabilities }` to receive a single-use scoped `deviceToken` (store it in Android EncryptedSharedPreferences).
3. Poll `GET /api/bridge/agent/poll` with `Authorization: Bearer <deviceToken>` and report completion via `POST /api/bridge/agent/commands/:id/result`.
4. High-risk actions (`confirm_delete`, `confirm_profile`, `password_otp_gate`) stay paused in `awaiting_approval` until approved in the web UI.

