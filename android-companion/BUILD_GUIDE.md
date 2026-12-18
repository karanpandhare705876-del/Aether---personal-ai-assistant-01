# AETHER Android Companion — Build, Sign & Device Verification Guide

## 1. Configured Toolchain Versions
| Component | Version |
| :--- | :--- |
| Android Gradle Plugin (AGP) | `8.5.2` |
| Gradle Wrapper | `8.7` |
| Kotlin Android Plugin | `1.9.25` |
| Java / JDK | `17` |
| `compileSdk` / `targetSdk` | `34` |
| `minSdk` | `26` |
| Application ID | `ai.aether.companion` (`ai.aether.companion.debug` for debug) |

> **Container Note**: This Node/Linux coding workspace does not bundle JDK 17, Android SDK 34, Gradle, or `adb`. Therefore, `gradle/wrapper/gradle-wrapper.jar` is **not** shipped as a precompiled binary; opening `/android-companion/` in Android Studio or running `gradle wrapper --gradle-version 8.7` on your build machine generates it cleanly.

---

## 2. Option A — Build with Android Studio (Recommended)
1. Open **Android Studio** (JDK 17 bundled) -> **File -> Open** -> select the `android-companion/` folder.
2. Let Gradle Sync complete (downloads Gradle 8.7 + SDK 34 dependencies automatically).
3. Optional: pass your deployed server URL in Gradle properties (`-PaetherHostUrl=https://your-aether.example.com`) or environment variable `AETHER_ANDROID_HOST_URL`.
4. Click **Build -> Build Bundle(s) / APK(s) -> Build APK(s)**.

---

## 3. Option B — Build & Verify from Terminal (JDK 17 + Android SDK 34 Host)

### Debug APK (Local / Emulator `10.0.2.2:3000` or Custom Host)
```bash
cd android-companion
gradle wrapper --gradle-version 8.7   # once, if ./gradlew is missing
export AETHER_ANDROID_HOST_URL="http://192.168.1.50:3000"   # optional; defaults to 10.0.2.2:3000 in debug only
bash scripts/build-apk.sh debug
```
Expected output:
`app/build/outputs/apk/debug/app-debug.apk`

### Signed Release APK (Strict HTTPS Host Required)
Release builds fail intentionally if `AETHER_ANDROID_HOST_URL` is missing or points to `localhost` / `10.0.2.2` / `127.0.0.1`.
```bash
cd android-companion
export AETHER_ANDROID_HOST_URL="https://your-aether-host.example.com"
export AETHER_KEYSTORE_FILE="/path/to/aether-release.jks"
export AETHER_KEYSTORE_PASSWORD="***"
export AETHER_KEY_ALIAS="aether"
export AETHER_KEY_PASSWORD="***"

bash scripts/build-apk.sh release
```
Verify any compiled APK manually:
```bash
bash scripts/build-apk.sh verify app/build/outputs/apk/release/app-release.apk
```

---

## 4. Installing & Testing on a Physical Android Device
1. Enable **USB Debugging** and connect phone (`adb devices`).
2. Install APK:
   ```bash
   adb install -r app/build/outputs/apk/debug/app-debug.apk
   ```
3. Launch **AETHER Companion** (`ai.aether.companion` / `.debug`):
   - Grant **Microphone** & **Camera** permissions when prompted.
   - Open overlay settings to grant **Display over other apps** (`SYSTEM_ALERT_WINDOW`) for the floating bubble (`AetherOverlayService`).
   - Open **Android Accessibility Settings** -> enable **AETHER Mobile Automation** (`AetherAccessibilityService`) for navigation/scroll/screen tap commands.
4. Test real commands via Chatbot, Voice Dashboard, and Floating Bubble:
   - `"Instagram open karo"`
   - `"Instagram kholo aur @username ko message bhejo: Hello bro"` (confirm before handoff)
   - `"Flashlight on karo"` / `"Flashlight off karo"`
   - `"Volume up"` / `"Wi-Fi settings open karo"` / `"Set alarm for 7:30 am"`
   - `"Scroll down"` / `"Go back"` (verify graceful prompt if Accessibility Service is toggled OFF!)
