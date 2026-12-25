# AETHER & AERIS Desktop Companion (Windows / macOS / Linux)

Native Electron desktop wrapper that connects directly to the **same shared AETHER HTTPS Central Brain** (zero hardcoded API keys, zero duplicate AI engine).

## Native Features
- **Window Management**: Resizable window with saved bounds, single-instance lock, and minimize-to-tray behavior.
- **System Tray & Quick Launch**: Tray menu to open AETHER Core, Chat with AERIS, Voice Controls, or reload connection.
- **Global Shortcuts**:
  - `Ctrl/Cmd + Shift + A`: Toggle AETHER window visibility.
  - `Ctrl/Cmd + Shift + Space`: Jump directly into AERIS Chat.
- **Notifications**: Native OS notifications via `window.aetherDesktop.notify()`.
- **Media & File Permissions**: Camera, microphone, clipboard, and native open/save file & folder dialogs scoped to the configured backend origin.
- **Offline Recovery**: Dedicated recovery screen with automatic reconnect on network restoration and configurable backend URL.

## Build Installers Locally
```bash
cd desktop
cp ../public/pwa-512x512.png icon.png
npm install
npm run build:win    # Windows .exe (NSIS)
npm run build:mac    # macOS .dmg
npm run build:linux  # Linux .AppImage & .deb
```

Automated native builds for all three operating systems are configured in `.github/workflows/build-desktop-apps.yml` and publish verified assets + SHA-256 checksums to GitHub Releases.
