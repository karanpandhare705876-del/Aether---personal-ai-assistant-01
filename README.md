# AETHER — Personal AI Assistant & Universal Web Research Engine

AETHER is a unified Node + Express + React + TypeScript AI workspace featuring:
- **AERIS & AETHER CORE Unified Intelligence**: Shared 10-layer memory, multi-provider model routing (Gemini, OpenAI, Anthropic, OpenRouter, Groq, Mistral, DeepSeek, Ollama), original AETHER voice profiles (`AERIS`, `AETHER`, `LYRA`, `SERA`, `ORION`), and multimodal chat.
- **Universal Multi-Website Search & Research Engine (`server/webSearch.ts`)**:
  - Automatic query intent/language detection (English, Hindi, Hinglish) and multi-query decomposition for complex or comparative questions.
  - Parallel aggregation across independent public web & knowledge connectors (DuckDuckGo Web & Instant Answer, Wikipedia EN & HI, Google News RSS, Reddit, MDN Web Docs, GitHub, Stack Overflow, Hacker News, arXiv, OpenAlex, npm, PyPI, plus optional Tavily & Brave Search APIs).
  - SSRF-hardened Safe Webpage Reader (`readPublicWebpage`) extracting structured content, publication/update timestamps, specs, pricing cues, and prompt-injection filtering.
  - Conditional **Best Option Recommendation Engine** (`Best Overall`, `Best Free`, `Best Performance`, `Best Value`, `Best Alternative`) with reliability scoring, freshness checks, and conflict detection.
- **GitHub & Android Companion Support**: Built-in clean source ZIP export (`/api/system/export-github.zip`), configurable `VITE_API_BASE_URL` for Capacitor/Android APK builds, and native Android floating overlay source (`android-companion/`).

## Quick Start (Local Development)

```bash
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:3000`. All public web research, math/algebra utilities, Universal Knowledge DB, and verification tools run immediately without mandatory paid API keys. Add `GEMINI_API_KEY`, `OPENAI_API_KEY`, `TAVILY_API_KEY`, or `BRAVE_SEARCH_API_KEY` in `.env` or via **Plugins & APIs** in the app to enable full online LLM synthesis and premium search connectors.

## Production Build & Hosting

```bash
npm run build
npm start
```

Set `PORT=3000` and `NODE_ENV=production` on Render, Railway, Fly.io, or a VPS.

## Automated Tests

```bash
npm run lint
npm test
```

## Portability, Persistence & Commercial License Compliance

See [PORTABILITY.md](./PORTABILITY.md) and [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) for complete instructions on:
- Persistent volume configuration (`AETHER_DATA_DIR`, `AETHER_MODELS_DIR`, `AETHER_RUNTIME_DIR`) across cloud hosts (Render, Railway, Fly.io, Cloud Run)
- Commercial-clean runtime manifest (`local-models.manifest.json`, third-party open-weight downloads disabled)
- Permanent Firebase Auth / Firestore / Storage hybrid sync (`firebase-applet-config.json` & `firestore.rules`)
- Permanent SQLite v2 Knowledge Learning & RAG (`knowledge_entries`, `knowledge_chunks`, `learning_jobs`)

## Universal Cross-Platform Ecosystem & Download Center

All platforms share the **exact same AETHER Central Brain & unified HTTPS backend** (no duplicate AI engines, no API keys embedded inside client builds).

| Platform | Package | Build / Status | Workflow |
| --- | --- | --- | --- |
| **Web App (PWA)** | Installable HTTPS Web App (`manifest.webmanifest`, offline `sw.js`) | **Live** | Deployed HTTPS backend + browser install |
| **Android** | Signed `.apk` (Quick Settings tile, launcher shortcuts, share intake, floating overlays, Accessibility automation) | **Build via CI / Android Studio** | `.github/workflows/build-android-apk.yml` |
| **Windows** | NSIS `.exe` (tray, global shortcuts, notifications, file/folder dialogs) | **Build via CI** | `.github/workflows/build-desktop-apps.yml` |
| **macOS** | `.dmg` (arm64 / x64, menu bar tray, shortcuts, notifications) | **Build via CI** | `.github/workflows/build-desktop-apps.yml` |
| **Linux** | `.AppImage` & `.deb` (x64, tray, shortcuts, notifications) | **Build via CI** | `.github/workflows/build-desktop-apps.yml` |

### Publish Verified Native Builds to GitHub Releases
1. Push this repository to GitHub (`karanpandhare705876-del/Aether---personal-ai-assistant-01`).
2. (Optional for signed release APK) Add repository secrets: `AETHER_KEYSTORE_BASE64`, `AETHER_KEYSTORE_PASSWORD`, `AETHER_KEY_ALIAS`, `AETHER_KEY_PASSWORD`.
3. (Optional) Set repository variable `AETHER_ANDROID_HOST_URL` / `AETHER_SERVER_URL` to your deployed HTTPS backend URL.
4. Push a version tag (`git tag v1.0.0 && git push origin v1.0.0`) or manually run **Build & Publish AETHER & AERIS Android APK** and **Build & Publish AETHER & AERIS Desktop Apps** in GitHub Actions to generate verified binaries with SHA-256 checksums and attach them to [GitHub Releases](https://github.com/karanpandhare705876-del/Aether---personal-ai-assistant-01/releases).

See `android-companion/README.md` and `desktop/README.md` for local build instructions.

