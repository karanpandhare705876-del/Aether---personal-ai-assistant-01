# AETHER — Personal AI Assistant & Universal Web Research Engine

AETHER is a unified Node + Express + React + TypeScript AI workspace featuring:
- **AERIS & AETHER CORE Unified Intelligence**: Shared 10-layer memory, multi-provider model routing (Gemini, OpenAI, Anthropic, OpenRouter, Groq, Mistral, DeepSeek, Ollama), voice profiles (`MIKASA`, `HINATA`, `ITACHI`), and multimodal chat.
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
node --experimental-strip-types --test server/*.test.ts src/**/*.test.ts
```

## Portability, Persistence & Local LLM Setup

See [PORTABILITY.md](./PORTABILITY.md) for complete instructions on:
- Persistent volume configuration (`AETHER_DATA_DIR`, `AETHER_MODELS_DIR`, `AETHER_RUNTIME_DIR`) across cloud hosts (Render, Railway, Fly.io, Cloud Run)
- Automatic `llama.cpp` + SHA-256-verified GGUF recovery via `local-models.manifest.json`
- Permanent Firebase Auth / Firestore / Storage hybrid sync (`firebase-applet-config.json` & `firestore.rules`)
- Permanent SQLite v2 Knowledge Learning & RAG (`knowledge_entries`, `knowledge_chunks`, `learning_jobs`)

## Android APK & Companion

See `android-companion/README.md` for both standalone Capacitor APK setup (`VITE_API_BASE_URL`) and the native Kotlin system overlay service.
