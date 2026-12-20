# AETHER / AERIS Portability, Persistence & Recovery Guide

This document explains how **AETHER / AERIS** preserves its Firebase connection, Local LLM (`llama.cpp` + GGUF weights), SQLite database, and Knowledge Learning RAG index across:

- ZIP export and re-import (`/api/system/export-github.zip`)
- GitHub push and fresh `git clone`
- `npm install` + `npm run build`
- Server restarts and cloud hosting migrations (Render, Railway, Fly.io, Cloud Run, Heroku, VPS)

---

## 1. What Lives in Git / ZIP vs Persistent Storage

| Artifact | Stored in Git / Clean ZIP? | Persistent Location (Runtime) | Recovery After Fresh Clone |
| :--- | :--- | :--- | :--- |
| Application Source (`src/`, `server/`, `server.ts`) | Yes | Repo root | Included |
| Model Catalog & SHA-256 Manifest (`local-models.manifest.json`) | Yes | Repo root | Included |
| Firebase Public Client Config (`firebase-applet-config.json`) | Yes | Repo root (or `VITE_FIREBASE_*` env overrides) | Auto-loaded on boot |
| Firestore Security Rules (`firestore.rules`) & Schema (`firebase-blueprint.json`) | Yes | Repo root | Deploy via Firebase CLI if needed |
| SQLite Database (`aether.db`) & Uploaded Knowledge Files | **No** (excluded from Git/ZIP) | `AETHER_DATA_DIR` / `AETHER_DB_PATH` (default `.aether-data/`) | Auto-initialized via SQLite Migrations v1 & v2 + restored via Firestore hybrid sync when signed in |
| `llama.cpp` Binary (`llama-server`) | **No** | `AETHER_RUNTIME_DIR` (default `.aether-runtime/`) | Re-installable with 1 click or `/api/local-models/install-runtime` |
| GGUF Model Weights (`*.gguf`, 300 MB–4 GB+) | **No** (exceeds Git limits) | `AETHER_MODELS_DIR` (default `.aether-models/`) | Auto-verified on startup via SHA-256; re-downloaded cleanly via manifest URLs with `.part` resume |
| Secret Keys (`GEMINI_API_KEY`, `AETHER_VAULT_SECRET`, etc.) | **No** (`.env` excluded) | Host environment variables or `.aether-vault/` | Set in hosting env vars or in-app Plugins & APIs |

---

## 2. Cloud Hosting & Persistent Volumes (Render, Railway, Fly.io, Cloud Run)

Cloud platforms often wipe ephemeral containers on every redeploy. Mount a persistent disk/volume (for example at `/var/data/aether`) and set:

```bash
AETHER_DATA_DIR=/var/data/aether/data
AETHER_DB_PATH=/var/data/aether/data/aether.db
AETHER_MODELS_DIR=/var/data/aether/models
AETHER_RUNTIME_DIR=/var/data/aether/runtime
```

If no persistent volume is configured on a detected cloud host, AETHER automatically warns in **AI Models & Smart Router** and **System Diagnostics** (`ephemeralStorageWarning`) so weights are never mistakenly assumed permanent in ephemeral container storage.

---

## 3. Keeping Firebase Connected Across Environments

1. **Configuration**: `firebase-applet-config.json` contains the public Firebase client config (`projectId`, `apiKey`, `authDomain`, `storageBucket`, `firestoreDatabaseId`) and is safe to include in source exports.
2. **Firebase Authentication Authorized Domains** *(Important on New Domains)*:
   - Whenever you deploy to a new URL (e.g. `https://my-aether.onrender.com` or `http://localhost:3000`), add that exact hostname inside **Firebase Console -> Authentication -> Settings -> Authorized domains**.
   - Without adding the new hostname to Authorized domains, Google `signInWithPopup` will be blocked by Firebase Auth on the new origin.
3. **Firestore Database & Security Rules**:
   - Rules in `firestore.rules` enforce strict `request.auth.uid == userId` isolation across `users/{userId}/conversations`, `users/{userId}/brainMemories`, `users/{userId}/knowledgeEntries`, `users/{userId}/projects`, `users/{userId}/tasks`, and `users/{userId}/library`.
   - When signed in inside **Data Control Center** (Firebase remains invisible in the main chat interface), hybrid sync pushes & pulls records cleanly and merges conflicts deterministically.

---

## 4. Local Runtime & Commercial-Clean Manifest Policy

1. **Manifest Policy**:
   - `local-models.manifest.json` uses the commercial-clean schema (`"commercialOriginOnly": true`, `"thirdPartyWeightsRemoved": true`, `"models": []`).
   - Third-party pretrained model downloads (`SmolLM`, `Qwen`, `Llama`, `Gemma`, `DeepSeek`) and automated third-party binary downloads are disabled.
2. **User-Supplied / Local Endpoints**:
   - You can still connect your own locally hosted OpenAI-compatible or Ollama endpoint in **Plugins & APIs** / **AI Models & Smart Router**, or upload your own commercial-clean datasets.

---

## 5. Fresh Clone / Reinstall Runbook

```bash
git clone <your-repo-url>
cd <repo-dir>
npm install
cp .env.example .env
# Required for Gemini features: GEMINI_API_KEY=<your-key>
# Optional for portable encrypted third-party vault: AETHER_VAULT_SECRET=<16+ char passphrase>
# Optional persistent volumes: AETHER_DATA_DIR, AETHER_MODELS_DIR, AETHER_RUNTIME_DIR
npm run build
npm start
```

Verify health right after startup:
```bash
curl http://127.0.0.1:3000/api/health
curl http://127.0.0.1:3000/api/integrations/portability
curl http://127.0.0.1:3000/api/system/diagnostics
```

---

## 6. Portable API Configuration (Zero Secrets)

- **Persists automatically** in Git / ZIP / reinstall:
  - Backend API integration code (Gemini, Live Voice, Streaming TTS, Model Router, Integrations Vault)
  - `.env.example`, `.gitignore` secret guards, `firebase-applet-config.json`, `firestore.rules`
  - Non-secret config blueprint (`aether-api-config.json`): enabled flags, model selections, validated endpoints, permissions, operating mode
- **Persists automatically** across logout / account switch (when signed in):
  - Profile, memory, conversations, projects, tasks, and character voice personas via Firestore hybrid sync
- **Must be configured securely in each new environment** (never committed to Git or bundled into frontend JS):
  - `GEMINI_API_KEY` (required for Gemini chat, Live Voice, Streaming TTS, image/3D AI)
  - `AETHER_VAULT_SECRET` (optional passphrase keeping third-party encrypted vault keys readable across deploys & container rebuilds)
  - Optional provider keys (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `ELEVENLABS_API_KEY`, etc.)
- **Export / Restore endpoints**:
  - `GET /api/integrations/portability` — live status & recovery checklist (no secrets)
  - `GET /api/integrations/portable-config` — download zero-secret `aether-api-config.json`
  - `POST /api/integrations/portable-config/restore` — restore non-secret settings without overwriting existing credentials

