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

## 4. Local LLM (`llama.cpp` + GGUF) Bootstrap & Recovery

1. **Startup Sequence**:
   - `bootstrapLocalLlmOnStartup()` checks SQLite `model_registry` + `local-models.manifest.json`.
   - For any installed GGUF model, it verifies the `.gguf` header and SHA-256 checksum (`smollm2-360m-instruct-q8_0.gguf`, `qwen2.5-1.5b-instruct-q4_k_m.gguf`, etc.).
   - If `llama-server` and the active verified model are present, it starts `llama-server` and runs a real inference health check before marking the state `INFERENCE_VERIFIED`.
   - Models are **never** marked `READY` solely from registry entries.
2. **Fresh Environment Recovery**:
   - Run **Install Runtime (`llama.cpp`)** + **Download & Activate Model** in **AI Models & Smart Router**, or call:
     - `POST /api/local-models/install-runtime` with `{ "userApproved": true }`
     - `POST /api/local-models/download` with `{ "modelId": "smollm2-360m-instruct-q8_0", "userApproved": true, "autoActivate": true }`
   - Interrupted downloads write to `.part` files and support HTTP `Range` resumption.

---

## 5. Fresh Clone / Reinstall Runbook

```bash
git clone <your-repo-url>
cd <repo-dir>
npm install
cp .env.example .env
# Optional: set GEMINI_API_KEY, AETHER_DATA_DIR, AETHER_MODELS_DIR, AETHER_RUNTIME_DIR
npm run build
npm start
```

Verify health right after startup:
```bash
curl http://127.0.0.1:3000/api/health
curl http://127.0.0.1:3000/api/system/diagnostics
```
