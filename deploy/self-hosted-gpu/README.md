# AETHER + AERIS — Single Free GPU Setup (Kaggle T4 x2)

## Selected Platform (One Only)
**Kaggle Free GPU (`NVIDIA T4 x2` — 16 GB VRAM each, ~29 GB host RAM, ~30 GPU hours/week free quota, resets Saturday 00:00 UTC).**

Why Kaggle was chosen over Google Colab Free (`1x T4`):
- Explicit weekly GPU quota (~30 hrs/week) instead of opaque dynamic cooldowns.
- Dual T4 GPUs with more host RAM so **Images** and **3D/TTS** avoid colliding or exhausting memory.
- Supports background execution for clean session management and **no paid billing or API keys**.

*(Note: Do NOT run a duplicate Colab environment at the same time. Google Cloud Always Free `e2-micro` includes 0 GPUs.)*

## Files in This Folder
- **`aether_kaggle_t4x2_unified.ipynb`** — One-click unified notebook providing:
  - **ComfyUI** (SDXL-Lightning 4-step fp16 / SDXL Base fp16 + optional Flux Schnell quantized when VRAM allows, CPU offload, single heavy model loaded at a time)
  - **3D Server (`POST /generate`)** — **TripoSR** Image-to-3D + chained Text-to-3D (SDXL → TripoSR) with `trimesh` cleanup & normal repair, returning binary `.GLB` (`glTF` magic header)
  - **Open-Source Voice Server (`POST /tts`)** — **Meta MMS-TTS** (`hin` Hindi, `mar` Marathi, `eng` English, lazy-loaded per language and unloaded automatically to preserve RAM) with distinct ORION / LYRA / SERA prosody presets
  - **Auto-Unload & Memory Monitor (`GET /health`, `POST /unload`)** — live RAM/VRAM/storage telemetry + instant cache purge
  - **Auto-Shutdown Timer (`IDLE_SHUTDOWN_MINUTES = 20`)** — stops tunnels and exits cleanly after idle timeout so your weekly 30-hour quota is never wasted

## Quick Setup (Zero API Keys)
1. Upload `aether_kaggle_t4x2_unified.ipynb` to **Kaggle Notebooks**.
2. In **Settings**:
   - **Accelerator:** `GPU T4 x2`
   - **Internet:** `On` (phone-verified Kaggle account required for free GPU)
3. Click **Run All**.
4. The final cell prints free temporary Cloudflare Quick Tunnel URLs. Add them to AETHER's server environment (`.env` / Secrets):

```env
SELF_HOSTED_COMFYUI_URL=https://xxxx.trycloudflare.com
SELF_HOSTED_COMFYUI_CKPT=sd_xl_turbo_1.0_fp16.safetensors
SELF_HOSTED_3D_URL=https://yyyy.trycloudflare.com
SELF_HOSTED_TTS_URL=https://yyyy.trycloudflare.com
SELF_HOSTED_AUTH_TOKEN=optional-random-shared-secret
```

*(Optional)* Set the same `AETHER_SELF_HOSTED_TOKEN` in the Kaggle notebook Secrets if you want Bearer authentication between AETHER and your tunnel URLs.

### Collect Real GPU Evidence (9 WAV + 7 PNG + 3 GLB)
After Cell 5 prints your live Quick Tunnel URLs, run:

```bash
SELF_HOSTED_COMFYUI_URL=https://xxxx.trycloudflare.com \
SELF_HOSTED_COMFYUI_CKPT=sd_xl_turbo_1.0_fp16.safetensors \
SELF_HOSTED_3D_URL=https://yyyy.trycloudflare.com \
SELF_HOSTED_TTS_URL=https://yyyy.trycloudflare.com \
node deploy/self-hosted-gpu/verify_live_gpu.mjs
```

Artifacts and `VERIFICATION_REPORT.md` are saved inside `./gpu-evidence/`.

## Automatic Fallback & Quota Protection
- When the Kaggle notebook stops (manual stop or 20-minute idle auto-shutdown), AETHER **automatically falls back** to its built-in local engines:
  - **Images:** AETHER Local Procedural Image Engine v3 (fBm noise, 8 scenes, offline edit/inpaint-mask/2x upscale)
  - **3D:** AETHER Local Modular Three.js PBR Engine (27 sculpted archetypes, 512px textures, roughness maps, 5 modular attachments, GLB/GLTF/OBJ/STL export)
  - **Voice:** Browser Native Speech Synthesis with Hindi/Marathi/English locale selection
  - **Hologram:** Live 3D AERIS procedural angelic rig (zero external files required)
- When you restart the notebook and update the URLs, AETHER's cached `/api/creative/self-hosted/status` check automatically detects reconnection.
