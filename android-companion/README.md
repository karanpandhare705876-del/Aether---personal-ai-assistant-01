# AETHER Android Companion & Standalone APK Project

This directory is a complete standalone **Android Gradle + Kotlin** project (`ai.aether.companion`, `minSdk = 26`, `targetSdk = 34`) containing:

- **Launcher App (`MainActivity.kt`)**: Splash transition, full-screen interactive AETHER/AERIS WebView, runtime microphone/camera/notification permissions, Android back navigation, offline fallback (`assets/offline.html`), and native `AetherAndroid` JS bridge (native TTS, share sheet, host URL persistence, and floating overlay launcher).
- **Floating System Overlay (`OverlayPermissionActivity.kt`, `AetherOverlayService.kt`)**: Foreground service supporting `SYSTEM_ALERT_WINDOW` draggable floating overlay.

## Building an Installable `.apk`

Because this Node/Linux workspace container does not bundle Android SDK or Gradle (`gradleInstalled: false` reported honestly in IDE diagnostics), compile the binary `.apk` on a host with **Android Studio** or **Android SDK + JDK 17**:

1. Set your deployed AETHER backend URL (optional at build time, also configurable inside the app):
   ```bash
   export AETHER_ANDROID_HOST_URL="https://your-aether-host.example.com"
   ```
2. Open `/android-companion/` in Android Studio (`Build > Build APK(s)`), **or** run:
   ```bash
   cd android-companion
   bash scripts/build-apk.sh debug
   ```
3. For signed release builds (`assembleRelease`), export keystore environment variables without committing secrets:
   - `AETHER_KEYSTORE_FILE`
   - `AETHER_KEYSTORE_PASSWORD`
   - `AETHER_KEY_ALIAS`
   - `AETHER_KEY_PASSWORD`
