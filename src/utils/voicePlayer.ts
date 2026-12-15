import { VoiceIdentityId, VoiceProfileConfig, VoiceProviderId } from "../types/aether";
import {
  detectClientSpeechLanguage,
  splitTextIntoNaturalClauses,
} from "./voiceProfiles";

export type VoicePlaybackStatus = "idle" | "loading" | "playing" | "paused";

interface PlayOptions {
  text: string;
  profile: VoiceProfileConfig;
  provider: VoiceProviderId;
  muted: boolean;
  onStatusChange?: (status: VoicePlaybackStatus) => void;
  onAmplitude?: (amp: number) => void;
  onProgress?: (info: { ratio: number; spokenCharIndex: number; textLength: number }) => void;
  onProviderUsed?: (providerLabel: string) => void;
  onWarning?: (warning: string) => void;
  onError?: (message: string) => void;
  onDone?: () => void;
}

const CHARACTER_CLAUSE_PAUSE_MS: Record<VoiceIdentityId, number> = {
  mikasa: 155,
  hinata: 175,
  itachi: 220,
};

class VoiceAudioController {
  private audioEl: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private rafId: number | null = null;
  private synthFallbackRaf: number | null = null;
  private synthProgressInterval: number | null = null;
  private clausePauseTimer: number | null = null;
  private synthSpeaking = false;
  private synthPaused = false;
  private currentVolume = 1;
  private currentMuted = false;
  private activeDoneCallback: (() => void) | null = null;
  private activeStatusCallback: ((s: VoicePlaybackStatus) => void) | null = null;
  private activeAmpCallback: ((a: number) => void) | null = null;
  private activeProgressCallback:
    | ((info: { ratio: number; spokenCharIndex: number; textLength: number }) => void)
    | null = null;
  private playSeq = 0;

  private stopMeters() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.synthFallbackRaf !== null) {
      cancelAnimationFrame(this.synthFallbackRaf);
      this.synthFallbackRaf = null;
    }
    if (this.synthProgressInterval !== null) {
      window.clearInterval(this.synthProgressInterval);
      this.synthProgressInterval = null;
    }
    if (this.clausePauseTimer !== null) {
      window.clearTimeout(this.clausePauseTimer);
      this.clausePauseTimer = null;
    }
    this.activeAmpCallback?.(0);
  }

  private cleanupAudioNodes() {
    this.stopMeters();
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore disconnect error
      }
      this.sourceNode = null;
    }
    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // Ignore
      }
      this.analyser = null;
    }
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.onended = null;
      this.audioEl.onerror = null;
      this.audioEl.ontimeupdate = null;
      this.audioEl.src = "";
      this.audioEl = null;
    }
  }

  public stop(triggerDone = false) {
    this.playSeq += 1;
    this.cleanupAudioNodes();
    if ("speechSynthesis" in window && (this.synthSpeaking || window.speechSynthesis.speaking)) {
      window.speechSynthesis.cancel();
    }
    this.synthSpeaking = false;
    this.synthPaused = false;
    this.activeStatusCallback?.("idle");
    this.activeAmpCallback?.(0);
    this.activeProgressCallback?.({ ratio: 0, spokenCharIndex: 0, textLength: 0 });
    const done = this.activeDoneCallback;
    this.activeDoneCallback = null;
    if (triggerDone && done) done();
  }

  public isPlaying(): boolean {
    return (
      this.synthSpeaking ||
      Boolean(this.audioEl && !this.audioEl.paused && !this.audioEl.ended)
    );
  }

  public pause() {
    if (this.audioEl && !this.audioEl.paused) {
      this.audioEl.pause();
      this.stopMeters();
      this.activeStatusCallback?.("paused");
    } else if (this.synthSpeaking && "speechSynthesis" in window) {
      window.speechSynthesis.pause();
      this.synthPaused = true;
      this.stopMeters();
      this.activeStatusCallback?.("paused");
    }
  }

  public resume() {
    if (this.audioEl && this.audioEl.paused) {
      void this.audioEl.play();
      this.startAnalyserLoop();
      this.activeStatusCallback?.("playing");
    } else if (this.synthSpeaking && this.synthPaused && "speechSynthesis" in window) {
      window.speechSynthesis.resume();
      this.synthPaused = false;
      this.startSpeechSynthCadenceLoop();
      this.activeStatusCallback?.("playing");
    }
  }

  public updateGain(volume: number, muted: boolean) {
    this.currentVolume = Math.max(0, Math.min(1, volume));
    this.currentMuted = muted;
    if (this.audioEl) {
      this.audioEl.volume = muted ? 0 : this.currentVolume;
    }
  }

  private startAnalyserLoop() {
    if (!this.analyser) return;
    const bins = new Uint8Array(this.analyser.frequencyBinCount);
    const tick = () => {
      if (!this.analyser || !this.audioEl || this.audioEl.paused || this.audioEl.ended) {
        this.activeAmpCallback?.(0);
        return;
      }
      this.analyser.getByteTimeDomainData(bins);
      let sumSq = 0;
      for (let i = 0; i < bins.length; i++) {
        const norm = (bins[i] - 128) / 128;
        sumSq += norm * norm;
      }
      const rms = Math.sqrt(sumSq / bins.length);
      const amp = Math.min(1, rms * 3.8);
      this.activeAmpCallback?.(amp);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private startSpeechSynthCadenceLoop() {
    let phase = 0;
    const tick = () => {
      if (!this.synthSpeaking || this.synthPaused) {
        this.activeAmpCallback?.(0);
        return;
      }
      phase += 0.24;
      const envelope = 0.28 + Math.abs(Math.sin(phase) * Math.cos(phase * 0.43)) * 0.68;
      this.activeAmpCallback?.(envelope);
      this.synthFallbackRaf = requestAnimationFrame(tick);
    };
    this.synthFallbackRaf = requestAnimationFrame(tick);
  }

  private async getLoadedBrowserVoices(): Promise<SpeechSynthesisVoice[]> {
    if (!("speechSynthesis" in window)) return [];
    const immediate = window.speechSynthesis.getVoices();
    if (immediate.length > 0) return immediate;
    return await new Promise<SpeechSynthesisVoice[]>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve(window.speechSynthesis.getVoices());
      };
      const prev = window.speechSynthesis.onvoiceschanged;
      window.speechSynthesis.onvoiceschanged = (ev) => {
        if (typeof prev === "function") {
          prev.call(window.speechSynthesis, ev);
        }
        finish();
      };
      window.setTimeout(finish, 380);
    });
  }

  private pickBrowserVoice(
    voices: SpeechSynthesisVoice[],
    lang: string,
    voiceType: "Female" | "Male",
    profileName: string
  ): { voice?: SpeechSynthesisVoice; warning?: string } {
    if (!voices.length) {
      return {
        warning: `No local OS speech voices available for ${profileName}. Configure Gemini/OpenAI/ElevenLabs for neural character voices.`,
      };
    }

    const neuralBoostRegex = /(neural|natural|online|google|microsoft)/i;
    const femaleHints = /(female|aeris|mikasa|hinata|kore|nova|swara|neerja|veena|heera|lekha|kalpana|google हिन्दी|samantha|victoria|karen|zira|aria|jenny|natasha|fiona|tessa|monica|amelie|kathy|susan|helen)/i;
    const maleHints = /(male|aether|itachi|charon|onyx|madhur|prabhat|rishi|daniel|alex|david|guy|ryan|thomas|george|arthur|mark|fred|oliver|william|james|aaron)/i;
    const genderRegex = voiceType === "Female" ? femaleHints : maleHints;

    const scoreVoice = (v: SpeechSynthesisVoice): number => {
      let s = 0;
      if (v.lang.toLowerCase() === lang.toLowerCase()) s += 40;
      else if (v.lang.toLowerCase().startsWith(lang.split("-")[0].toLowerCase())) s += 20;
      if (genderRegex.test(v.name)) s += 30;
      if (neuralBoostRegex.test(v.name)) s += 15;
      return s;
    };

    const sorted = [...voices].sort((a, b) => scoreVoice(b) - scoreVoice(a));
    const best = sorted[0];
    if (best && scoreVoice(best) >= 50) {
      return { voice: best };
    }

    const anyGender = sorted.find((v) => genderRegex.test(v.name));
    if (anyGender) {
      return {
        voice: anyGender,
        warning: `Using local fallback voice ${anyGender.name} for ${profileName}. Neural server voice provides stronger character expression.`,
      };
    }

    return {
      voice: best,
      warning: `Browser OS lacks a distinct ${voiceType} voice for ${profileName}; pacing '${best.name}' locally. Connect OpenAI or ElevenLabs for full neural character synthesis.`,
    };
  }

  public async playBase64Audio(opts: {
    audioBase64: string;
    mimeType?: string;
    volume?: number;
    muted?: boolean;
    speed?: number;
    onAmplitude?: (amp: number) => void;
    onDone?: () => void;
  }): Promise<void> {
    this.stop(false);
    const seq = ++this.playSeq;
    this.currentVolume = opts.volume ?? 1;
    this.currentMuted = Boolean(opts.muted);
    this.activeAmpCallback = opts.onAmplitude ?? null;
    this.activeDoneCallback = opts.onDone ?? null;

    const mime = opts.mimeType || "audio/wav";
    const audio = new Audio(`data:${mime};base64,${opts.audioBase64}`);
    audio.volume = this.currentMuted ? 0 : this.currentVolume;
    audio.playbackRate = Math.max(0.65, Math.min(1.6, opts.speed ?? 1));
    this.audioEl = audio;

    await this.attachAnalyser(audio);
    audio.onended = () => {
      if (seq !== this.playSeq) return;
      this.cleanupAudioNodes();
      const done = this.activeDoneCallback;
      this.activeDoneCallback = null;
      done?.();
    };
    audio.onerror = () => {
      if (seq !== this.playSeq) return;
      this.cleanupAudioNodes();
      const done = this.activeDoneCallback;
      this.activeDoneCallback = null;
      done?.();
    };
    await audio.play();
    this.startAnalyserLoop();
  }

  private async attachAnalyser(audio: HTMLAudioElement): Promise<void> {
    try {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioContextCtor) {
        if (!this.audioCtx) {
          this.audioCtx = new AudioContextCtor();
        }
        if (this.audioCtx.state === "suspended") {
          await this.audioCtx.resume();
        }
        const analyser = this.audioCtx.createAnalyser();
        analyser.fftSize = 128;
        const src = this.audioCtx.createMediaElementSource(audio);
        src.connect(analyser);
        analyser.connect(this.audioCtx.destination);
        this.analyser = analyser;
        this.sourceNode = src;
      }
    } catch {
      // If Web Audio analyser fails, raw Audio element still plays cleanly
    }
  }

  public async play(opts: PlayOptions): Promise<void> {
    this.stop(false);
    const seq = ++this.playSeq;
    const cleaned = opts.text
      .replace(/```[\s\S]*?```/g, " [code block] ")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[*_#>~]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (!cleaned) {
      opts.onDone?.();
      return;
    }

    this.currentVolume = opts.profile.volume;
    this.currentMuted = opts.muted;
    this.activeDoneCallback = opts.onDone ?? null;
    this.activeStatusCallback = opts.onStatusChange ?? null;
    this.activeAmpCallback = opts.onAmplitude ?? null;
    this.activeProgressCallback = opts.onProgress ?? null;

    opts.onStatusChange?.("loading");

    // Try server neural TTS unless user explicitly chose browser-speech
    if (opts.provider !== "browser-speech") {
      try {
        const resp = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: cleaned,
            voiceIdentity: opts.profile.id,
            provider: opts.provider,
            language: opts.profile.language,
            emotion: opts.profile.emotion,
            speed: opts.profile.speed,
            pitch: opts.profile.pitch,
            customElevenLabsVoiceId: opts.profile.customElevenLabsVoiceId,
          }),
        });

        if (seq !== this.playSeq) return;

        if (resp.ok) {
          const data = (await resp.json()) as {
            audioBase64?: string;
            mimeType?: string;
            providerUsed?: string;
            voiceModelTier?: string;
          };
          if (data.audioBase64) {
            const mime = data.mimeType || "audio/wav";
            const audio = new Audio(`data:${mime};base64,${data.audioBase64}`);
            audio.volume = this.currentMuted ? 0 : this.currentVolume;
            audio.playbackRate = Math.max(0.65, Math.min(1.6, opts.profile.speed));
            this.audioEl = audio;

            audio.ontimeupdate = () => {
              if (seq !== this.playSeq) return;
              const ratio =
                audio.duration && Number.isFinite(audio.duration) && audio.duration > 0
                  ? Math.min(1, Math.max(0, audio.currentTime / audio.duration))
                  : 0;
              this.activeProgressCallback?.({
                ratio,
                spokenCharIndex: Math.round(cleaned.length * ratio),
                textLength: cleaned.length,
              });
            };

            await this.attachAnalyser(audio);

            audio.onended = () => {
              if (seq !== this.playSeq) return;
              this.activeProgressCallback?.({
                ratio: 1,
                spokenCharIndex: cleaned.length,
                textLength: cleaned.length,
              });
              this.cleanupAudioNodes();
              this.activeStatusCallback?.("idle");
              const done = this.activeDoneCallback;
              this.activeDoneCallback = null;
              done?.();
            };
            audio.onerror = () => {
              if (seq !== this.playSeq) return;
              this.cleanupAudioNodes();
              this.activeStatusCallback?.("idle");
              opts.onError?.("Audio playback stream encountered an error.");
              const done = this.activeDoneCallback;
              this.activeDoneCallback = null;
              done?.();
            };

            const tierNote =
              data.voiceModelTier === "custom-voice-model"
                ? "custom voice model"
                : data.voiceModelTier === "similar-style"
                ? "similar synthesized style"
                : "neural voice";
            opts.onProviderUsed?.(`${data.providerUsed || "neural-tts"} (${tierNote})`);
            opts.onStatusChange?.("playing");
            await audio.play();
            this.startAnalyserLoop();
            return;
          }
        } else {
          const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
          if (opts.provider !== "auto") {
            opts.onWarning?.(
              `${errJson.error || `Selected provider unavailable (${resp.status}).`} Switched gracefully to local voice fallback.`
            );
          }
        }
      } catch (err) {
        if (seq !== this.playSeq) return;
        if (opts.provider !== "auto") {
          opts.onWarning?.(
            `${err instanceof Error ? err.message : "Voice API unavailable."} Switched gracefully to local voice fallback.`
          );
        }
      }
    }

    if (seq !== this.playSeq) return;

    // Graceful Browser SpeechSynthesis Fallback with natural clause pacing & character pause gaps
    if ("speechSynthesis" in window) {
      const lang = detectClientSpeechLanguage(cleaned, opts.profile.language);
      const voices = await this.getLoadedBrowserVoices();
      if (seq !== this.playSeq) return;

      const picked = this.pickBrowserVoice(
        voices,
        lang,
        opts.profile.voiceType,
        opts.profile.name
      );
      if (picked.warning) {
        opts.onWarning?.(picked.warning);
      }

      const spokenSnippet = cleaned.slice(0, 1800);
      const clauses = splitTextIntoNaturalClauses(spokenSnippet);
      const pauseMs = CHARACTER_CLAUSE_PAUSE_MS[opts.profile.id] ?? 150;

      this.synthSpeaking = true;
      this.synthPaused = false;
      opts.onProviderUsed?.("browser-speech (clause-paced fallback)");
      opts.onStatusChange?.("playing");
      this.startSpeechSynthCadenceLoop();

      let clauseIndex = 0;
      let charsSoFar = 0;

      const speakNextClause = () => {
        if (seq !== this.playSeq || !this.synthSpeaking) return;
        if (clauseIndex >= clauses.length) {
          this.activeProgressCallback?.({
            ratio: 1,
            spokenCharIndex: spokenSnippet.length,
            textLength: spokenSnippet.length,
          });
          this.synthSpeaking = false;
          this.synthPaused = false;
          this.stopMeters();
          this.activeStatusCallback?.("idle");
          const done = this.activeDoneCallback;
          this.activeDoneCallback = null;
          done?.();
          return;
        }

        const clause = clauses[clauseIndex];
        const utter = new SpeechSynthesisUtterance(clause);
        utter.lang = lang;
        const baseRate = Math.max(0.65, Math.min(1.6, opts.profile.speed));
        const basePitch = Math.max(0.6, Math.min(1.5, opts.profile.pitch));
        utter.rate = baseRate;
        // Subtle natural inflection on questions vs statements
        utter.pitch = clause.endsWith("?")
          ? Math.min(1.45, basePitch + 0.04)
          : clause.endsWith("...")
          ? Math.max(0.65, basePitch - 0.02)
          : basePitch;
        utter.volume = this.currentMuted ? 0 : this.currentVolume;
        if (picked.voice) utter.voice = picked.voice;

        const clauseStartChars = charsSoFar;
        utter.onboundary = (ev) => {
          if (seq !== this.playSeq) return;
          if (typeof ev.charIndex === "number" && spokenSnippet.length > 0) {
            const totalChars = Math.min(spokenSnippet.length, clauseStartChars + ev.charIndex);
            this.activeProgressCallback?.({
              ratio: Math.min(1, Math.max(0, totalChars / spokenSnippet.length)),
              spokenCharIndex: totalChars,
              textLength: spokenSnippet.length,
            });
          }
        };

        utter.onend = () => {
          if (seq !== this.playSeq) return;
          charsSoFar = Math.min(spokenSnippet.length, clauseStartChars + clause.length + 1);
          clauseIndex += 1;
          this.activeProgressCallback?.({
            ratio: Math.min(1, charsSoFar / Math.max(1, spokenSnippet.length)),
            spokenCharIndex: charsSoFar,
            textLength: spokenSnippet.length,
          });
          if (clauseIndex < clauses.length) {
            this.clausePauseTimer = window.setTimeout(speakNextClause, pauseMs);
          } else {
            speakNextClause();
          }
        };

        utter.onerror = () => {
          if (seq !== this.playSeq) return;
          this.synthSpeaking = false;
          this.synthPaused = false;
          this.stopMeters();
          this.activeStatusCallback?.("idle");
          const done = this.activeDoneCallback;
          this.activeDoneCallback = null;
          done?.();
        };

        window.speechSynthesis.speak(utter);
      };

      speakNextClause();
      return;
    }

    opts.onError?.("Speech synthesis is unavailable in this browser.");
    opts.onStatusChange?.("idle");
    opts.onDone?.();
  }
}

export const voiceAudioController = new VoiceAudioController();
