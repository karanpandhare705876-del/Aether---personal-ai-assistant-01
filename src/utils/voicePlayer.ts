import { VoiceIdentityId, VoiceProfileConfig, VoiceProviderId } from "../types/aether";
import { apiUrl } from "./apiClient";
import { Pcm24kStreamPlayer } from "./liveVoiceClient";
import {
  detectClientSpeechLanguage,
  splitTextIntoNaturalClauses,
  splitTextIntoTtsChunks,
} from "./voiceProfiles";

export type VoicePlaybackStatus = "idle" | "loading" | "playing" | "paused";

const AUTHORIZED_AUDIO_CACHE = "aether-authorized-voices-v1";

export function isSlowNetwork(): boolean {
  if (typeof navigator === "undefined") return false;
  const conn = (
    navigator as Navigator & {
      connection?: { effectiveType?: string; downlink?: number; saveData?: boolean };
    }
  ).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  if (conn.effectiveType && ["slow-2g", "2g", "3g"].includes(conn.effectiveType)) {
    return true;
  }
  if (typeof conn.downlink === "number" && conn.downlink > 0 && conn.downlink < 1.5) {
    return true;
  }
  return false;
}

interface PlayOptions {
  text: string;
  profile: VoiceProfileConfig;
  provider: VoiceProviderId;
  muted: boolean;
  streamingTts?: boolean;
  onStatusChange?: (status: VoicePlaybackStatus) => void;
  onAmplitude?: (amp: number) => void;
  onProgress?: (info: { ratio: number; spokenCharIndex: number; textLength: number }) => void;
  onProviderUsed?: (providerLabel: string) => void;
  onWarning?: (warning: string) => void;
  onError?: (message: string) => void;
  onDone?: () => void;
}

const CHARACTER_CLAUSE_PAUSE_MS: Record<VoiceIdentityId, number> = {
  aether: 165,
  aeris: 145,
  lyra: 155,
  sera: 185,
  orion: 230,
};

interface AcousticSignature {
  lowFreq: number;
  lowGainDb: number;
  presenceFreq: number;
  presenceGainDb: number;
  fundamentalHz: number;
  formantShift: number;
}

const VOICE_ACOUSTIC_SIGNATURES: Record<VoiceIdentityId, AcousticSignature> = {
  aether: {
    lowFreq: 160,
    lowGainDb: 3.0,
    presenceFreq: 2300,
    presenceGainDb: 2.0,
    fundamentalHz: 126,
    formantShift: 0.92,
  },
  aeris: {
    lowFreq: 210,
    lowGainDb: 0.8,
    presenceFreq: 2800,
    presenceGainDb: 2.6,
    fundamentalHz: 214,
    formantShift: 1.06,
  },
  lyra: {
    lowFreq: 210,
    lowGainDb: 2.0,
    presenceFreq: 2500,
    presenceGainDb: 1.5,
    fundamentalHz: 215,
    formantShift: 0.96,
  },
  sera: {
    lowFreq: 290,
    lowGainDb: -1.0,
    presenceFreq: 3300,
    presenceGainDb: 2.8,
    fundamentalHz: 305,
    formantShift: 1.18,
  },
  orion: {
    lowFreq: 120,
    lowGainDb: 4.8,
    presenceFreq: 1950,
    presenceGainDb: -1.5,
    fundamentalHz: 96,
    formantShift: 0.82,
  },
};

class VoiceAudioController {
  private audioEl: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private warmthFilter: BiquadFilterNode | null = null;
  private presenceFilter: BiquadFilterNode | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private rafId: number | null = null;
  private synthFallbackRaf: number | null = null;
  private synthProgressInterval: number | null = null;
  private clausePauseTimer: number | null = null;
  private synthWatchdogTimer: number | null = null;
  private formantGain: GainNode | null = null;
  private formantOsc: OscillatorNode | null = null;
  private formantSubOsc: OscillatorNode | null = null;
  private formantTimer: number | null = null;
  private formantPlaying = false;
  private formantPaused = false;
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
  private ttsAbortCtrl: AbortController | null = null;
  private pcmStreamPlayer = new Pcm24kStreamPlayer();
  private streamWaitTimer: number | null = null;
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
    if (this.synthWatchdogTimer !== null) {
      window.clearTimeout(this.synthWatchdogTimer);
      this.synthWatchdogTimer = null;
    }
    this.activeAmpCallback?.(0);
  }

  private cleanupFormantNodes() {
    if (this.formantTimer !== null) {
      window.clearInterval(this.formantTimer);
      this.formantTimer = null;
    }
    if (this.formantOsc) {
      try {
        this.formantOsc.stop();
        this.formantOsc.disconnect();
      } catch {
        // Ignore
      }
      this.formantOsc = null;
    }
    if (this.formantSubOsc) {
      try {
        this.formantSubOsc.stop();
        this.formantSubOsc.disconnect();
      } catch {
        // Ignore
      }
      this.formantSubOsc = null;
    }
    if (this.formantGain) {
      try {
        this.formantGain.disconnect();
      } catch {
        // Ignore
      }
      this.formantGain = null;
    }
    this.formantPlaying = false;
    this.formantPaused = false;
  }

  private cleanupAudioNodes() {
    this.stopMeters();
    this.cleanupFormantNodes();
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore disconnect error
      }
      this.sourceNode = null;
    }
    if (this.warmthFilter) {
      try {
        this.warmthFilter.disconnect();
      } catch {
        // Ignore
      }
      this.warmthFilter = null;
    }
    if (this.presenceFilter) {
      try {
        this.presenceFilter.disconnect();
      } catch {
        // Ignore
      }
      this.presenceFilter = null;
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
    if (this.streamWaitTimer !== null) {
      window.clearTimeout(this.streamWaitTimer);
      this.streamWaitTimer = null;
    }
    this.pcmStreamPlayer.stopAndClear();
    if (this.ttsAbortCtrl) {
      try {
        this.ttsAbortCtrl.abort();
      } catch {
        // Ignore abort error
      }
      this.ttsAbortCtrl = null;
    }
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
      this.formantPlaying ||
      this.pcmStreamPlayer.isPlaying() ||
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
    } else if (this.formantPlaying && !this.formantPaused) {
      this.formantPaused = true;
      if (this.formantGain && this.audioCtx) {
        this.formantGain.gain.setTargetAtTime(0, this.audioCtx.currentTime, 0.02);
      }
      this.activeAmpCallback?.(0);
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
    } else if (this.formantPlaying && this.formantPaused) {
      this.formantPaused = false;
      this.activeStatusCallback?.("playing");
    }
  }

  public updateGain(volume: number, muted: boolean) {
    this.currentVolume = Math.max(0, Math.min(1, volume));
    this.currentMuted = muted;
    if (this.audioEl) {
      this.audioEl.volume = muted ? 0 : this.currentVolume;
    }
    if (this.formantGain && this.audioCtx) {
      this.formantGain.gain.setTargetAtTime(
        muted ? 0 : this.currentVolume * 0.14,
        this.audioCtx.currentTime,
        0.02
      );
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
      if (this.currentMuted) {
        this.activeAmpCallback?.(0);
        this.rafId = requestAnimationFrame(tick);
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
      if (this.currentMuted) {
        this.activeAmpCallback?.(0);
        this.synthFallbackRaf = requestAnimationFrame(tick);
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
        warning: `No local OS speech voices found for ${profileName}; using Web Audio formant synthesis. Configure Gemini/OpenAI/ElevenLabs for full neural voices.`,
      };
    }

    const neuralBoostRegex = /(neural|natural|online|google|microsoft)/i;
    const femaleHints =
      /(female|aeris|lyra|sera|kore|nova|swara|neerja|veena|heera|lekha|kalpana|google हिन्दी|samantha|victoria|karen|zira|aria|jenny|natasha|fiona|tessa|monica|amelie|kathy|susan|helen)/i;
    const maleHints =
      /(male|aether|orion|charon|onyx|madhur|prabhat|rishi|daniel|alex|david|guy|ryan|thomas|george|arthur|mark|fred|oliver|william|james|aaron)/i;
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
    voiceIdentity?: VoiceIdentityId;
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

    await this.attachAnalyser(audio, opts.voiceIdentity ?? "aeris");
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

  private async attachAnalyser(
    audio: HTMLAudioElement,
    voiceId: VoiceIdentityId = "aeris"
  ): Promise<void> {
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
        const sig = VOICE_ACOUSTIC_SIGNATURES[voiceId] ?? VOICE_ACOUSTIC_SIGNATURES.aeris;
        const warmth = this.audioCtx.createBiquadFilter();
        warmth.type = "lowshelf";
        warmth.frequency.value = sig.lowFreq;
        warmth.gain.value = sig.lowGainDb;

        const presence = this.audioCtx.createBiquadFilter();
        presence.type = "peaking";
        presence.frequency.value = sig.presenceFreq;
        presence.Q.value = 1.2;
        presence.gain.value = sig.presenceGainDb;

        const analyser = this.audioCtx.createAnalyser();
        analyser.fftSize = 128;

        const src = this.audioCtx.createMediaElementSource(audio);
        src.connect(warmth);
        warmth.connect(presence);
        presence.connect(analyser);
        analyser.connect(this.audioCtx.destination);

        this.warmthFilter = warmth;
        this.presenceFilter = presence;
        this.analyser = analyser;
        this.sourceNode = src;
      }
    } catch {
      // If Web Audio analyser fails, raw Audio element still plays cleanly
    }
  }

  /**
   * Real Web Audio API formant-modulated acoustic fallback used when browser OS
   * exposes zero SpeechSynthesis voices and neural TTS servers are not configured.
   */
  private async playFormantFallback(
    seq: number,
    text: string,
    profile: VoiceProfileConfig,
    opts: PlayOptions
  ): Promise<boolean> {
    try {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) return false;
      if (!this.audioCtx) {
        this.audioCtx = new AudioContextCtor();
      }
      if (this.audioCtx.state === "suspended") {
        await this.audioCtx.resume();
      }
      if (seq !== this.playSeq) return false;

      const sig = VOICE_ACOUSTIC_SIGNATURES[profile.id] ?? VOICE_ACOUSTIC_SIGNATURES.aeris;
      const baseF0 = sig.fundamentalHz * Math.max(0.75, Math.min(1.3, profile.pitch));

      const osc = this.audioCtx.createOscillator();
      const subOsc = this.audioCtx.createOscillator();
      osc.type = "sawtooth";
      subOsc.type = "triangle";
      osc.frequency.value = baseF0;
      subOsc.frequency.value = baseF0 * 0.5;

      const f1 = this.audioCtx.createBiquadFilter();
      f1.type = "bandpass";
      f1.frequency.value = 540 * sig.formantShift;
      f1.Q.value = 4.5;

      const gain = this.audioCtx.createGain();
      gain.gain.value = 0;

      osc.connect(f1);
      subOsc.connect(f1);
      f1.connect(gain);
      gain.connect(this.audioCtx.destination);

      osc.start();
      subOsc.start();

      this.formantOsc = osc;
      this.formantSubOsc = subOsc;
      this.formantGain = gain;
      this.formantPlaying = true;
      this.formantPaused = false;

      opts.onProviderUsed?.(`offline-formant-synthesizer (${profile.name} acoustic preset)`);
      opts.onStatusChange?.("playing");

      const words = text.split(/\s+/).filter(Boolean).slice(0, 60);
      const stepMs = Math.max(85, Math.round(145 / Math.max(0.7, profile.speed)));
      let wordIdx = 0;
      let charsElapsed = 0;

      this.formantTimer = window.setInterval(() => {
        if (seq !== this.playSeq || !this.formantPlaying) {
          this.cleanupFormantNodes();
          return;
        }
        if (this.formantPaused || !this.audioCtx) {
          return;
        }
        if (wordIdx >= words.length) {
          this.activeProgressCallback?.({
            ratio: 1,
            spokenCharIndex: text.length,
            textLength: text.length,
          });
          this.cleanupFormantNodes();
          this.activeAmpCallback?.(0);
          this.activeStatusCallback?.("idle");
          const done = this.activeDoneCallback;
          this.activeDoneCallback = null;
          done?.();
          return;
        }

        const word = words[wordIdx];
        charsElapsed = Math.min(text.length, charsElapsed + word.length + 1);
        const charSeed = word.charCodeAt(0) || 65;
        const pitchMod = baseF0 * (0.94 + ((charSeed % 11) / 11) * 0.14);
        const formantHz = (420 + (charSeed % 7) * 95) * sig.formantShift;
        const t = this.audioCtx.currentTime;
        osc.frequency.setTargetAtTime(pitchMod, t, 0.025);
        subOsc.frequency.setTargetAtTime(pitchMod * 0.5, t, 0.025);
        f1.frequency.setTargetAtTime(formantHz, t, 0.025);
        const level = this.currentMuted ? 0 : this.currentVolume * 0.11;
        gain.gain.setTargetAtTime(level, t, 0.015);
        gain.gain.setTargetAtTime(level * 0.25, t + stepMs * 0.0006, 0.03);

        this.activeAmpCallback?.(this.currentMuted ? 0 : 0.35 + ((charSeed % 5) / 5) * 0.45);
        this.activeProgressCallback?.({
          ratio: Math.min(1, charsElapsed / Math.max(1, text.length)),
          spokenCharIndex: charsElapsed,
          textLength: text.length,
        });
        wordIdx += 1;
      }, stepMs);

      return true;
    } catch {
      this.cleanupFormantNodes();
      return false;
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

    // Low-latency PCM streaming TTS path (/api/tts/stream) with slow-network 16kHz mode, adaptive buffering & retry
    if (
      opts.streamingTts !== false &&
      (opts.provider === "auto" || opts.provider === "gemini-tts")
    ) {
      const slowLink = isSlowNetwork();
      const targetQuality = slowLink ? "low" : "auto";
      const minPrebufferChunks = slowLink ? 3 : 1;
      const maxAttempts = 3;

      const streamAbort = new AbortController();
      this.ttsAbortCtrl = streamAbort;
      this.pcmStreamPlayer.updateGain(this.currentVolume, this.currentMuted);
      this.pcmStreamPlayer.setAmplitudeCallback(opts.onAmplitude);

      try {
        let gotAudio = false;

        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          if (seq !== this.playSeq || streamAbort.signal.aborted) break;
          if (attempt > 0) {
            const backoffMs = attempt === 1 ? 400 : 900;
            await new Promise((r) => window.setTimeout(r, backoffMs));
            if (seq !== this.playSeq || streamAbort.signal.aborted) break;
          }

          try {
            const resp = await fetch(apiUrl("/api/tts/stream"), {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal: streamAbort.signal,
              body: JSON.stringify({
                text: cleaned.slice(0, 2400),
                voiceIdentity: opts.profile.id,
                language: opts.profile.language,
                emotion: opts.profile.emotion,
                speed: opts.profile.speed,
                pitch: opts.profile.pitch,
                quality: targetQuality,
              }),
            });

            if (!resp.ok || !resp.body) {
              if (resp.status >= 400 && resp.status < 500 && resp.status !== 408 && resp.status !== 429) {
                break;
              }
              continue;
            }

            const reader = resp.body.getReader();
            const decoder = new TextDecoder();
            let buffer = "";
            const prebuffer: Array<{ pcmBase64: string; sampleRate: number }> = [];
            let flushedPrebuffer = false;

            const flushPrebuffer = () => {
              if (flushedPrebuffer) return;
              flushedPrebuffer = true;
              for (const item of prebuffer) {
                const queued = this.pcmStreamPlayer.enqueuePcmBase64(item.pcmBase64, item.sampleRate);
                if (queued && !gotAudio) {
                  gotAudio = true;
                  opts.onProviderUsed?.(
                    slowLink
                      ? "streaming 16kHz PCM (slow-network mode)"
                      : "streaming 24kHz PCM"
                  );
                  opts.onStatusChange?.("playing");
                }
              }
              prebuffer.length = 0;
            };

            while (seq === this.playSeq && !streamAbort.signal.aborted) {
              const { done, value } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split("\n");
              buffer = lines.pop() ?? "";
              for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed) continue;
                let payload: {
                  type?: string;
                  pcmBase64?: string;
                  sampleRate?: number;
                  reason?: string;
                };
                try {
                  payload = JSON.parse(trimmed) as {
                    type?: string;
                    pcmBase64?: string;
                    sampleRate?: number;
                    reason?: string;
                  };
                } catch {
                  continue;
                }
                if (payload.type === "error") {
                  if (
                    typeof payload.reason === "string" &&
                    /429|rate limit|quota/i.test(payload.reason)
                  ) {
                    attempt = maxAttempts;
                    opts.onWarning?.(payload.reason);
                  }
                  break;
                }
                if (payload.type === "audio" && payload.pcmBase64) {
                  const sr = payload.sampleRate ?? (slowLink ? 16000 : 24000);
                  if (!flushedPrebuffer) {
                    prebuffer.push({ pcmBase64: payload.pcmBase64, sampleRate: sr });
                    if (prebuffer.length >= minPrebufferChunks) {
                      flushPrebuffer();
                    }
                  } else {
                    const queued = this.pcmStreamPlayer.enqueuePcmBase64(payload.pcmBase64, sr);
                    if (queued && !gotAudio) {
                      gotAudio = true;
                      opts.onStatusChange?.("playing");
                    }
                  }
                }
              }
            }

            if (prebuffer.length > 0 && seq === this.playSeq && !streamAbort.signal.aborted) {
              flushPrebuffer();
            }

            if (gotAudio) break;
          } catch {
            if (streamAbort.signal.aborted || seq !== this.playSeq) break;
            if (gotAudio) break;
          }
        }

        if (gotAudio && seq === this.playSeq && !streamAbort.signal.aborted) {
          const waitMs = this.pcmStreamPlayer.remainingMs();
          await new Promise<void>((resolve) => {
            this.streamWaitTimer = window.setTimeout(() => {
              this.streamWaitTimer = null;
              resolve();
            }, Math.max(80, waitMs + 40));
          });
          if (seq === this.playSeq) {
            this.ttsAbortCtrl = null;
            this.activeProgressCallback?.({
              ratio: 1,
              spokenCharIndex: cleaned.length,
              textLength: cleaned.length,
            });
            this.activeStatusCallback?.("idle");
            this.activeAmpCallback?.(0);
            const done = this.activeDoneCallback;
            this.activeDoneCallback = null;
            done?.();
          }
          return;
        }
      } finally {
        if (this.ttsAbortCtrl === streamAbort) {
          this.ttsAbortCtrl = null;
        }
      }
      if (seq !== this.playSeq || streamAbort.signal.aborted) return;
    }

    // Progressive chunked server neural TTS with lookahead prefetch & AbortController barge-in
    if (opts.provider !== "browser-speech") {
      const abortCtrl = new AbortController();
      this.ttsAbortCtrl = abortCtrl;
      const chunks = splitTextIntoTtsChunks(cleaned, 210);

      type ChunkTtsResult = {
        audioBase64: string;
        mimeType: string;
        providerUsed?: string;
        voiceModelTier?: string;
      };

      const fetchTtsChunk = async (chunkText: string): Promise<ChunkTtsResult> => {
        const resp = await fetch(apiUrl("/api/tts"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: abortCtrl.signal,
          body: JSON.stringify({
            text: chunkText,
            voiceIdentity: opts.profile.id,
            provider: opts.provider,
            language: opts.profile.language,
            emotion: opts.profile.emotion,
            speed: opts.profile.speed,
            pitch: opts.profile.pitch,
            customElevenLabsVoiceId: opts.profile.customElevenLabsVoiceId,
          }),
        });
        if (!resp.ok) {
          const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || `Selected provider unavailable (${resp.status}).`);
        }
        const data = (await resp.json()) as {
          audioBase64?: string;
          mimeType?: string;
          providerUsed?: string;
          voiceModelTier?: string;
        };
        if (!data.audioBase64) {
          throw new Error("Empty audio payload returned from voice server.");
        }
        return {
          audioBase64: data.audioBase64,
          mimeType: data.mimeType || "audio/wav",
          providerUsed: data.providerUsed,
          voiceModelTier: data.voiceModelTier,
        };
      };

      try {
        let nextChunkPromise: Promise<ChunkTtsResult> | null = fetchTtsChunk(chunks[0]);
        let completedChars = 0;

        for (let idx = 0; idx < chunks.length; idx++) {
          if (seq !== this.playSeq || abortCtrl.signal.aborted) return;
          const chunkText = chunks[idx];
          const chunkData = await nextChunkPromise!;
          if (seq !== this.playSeq || abortCtrl.signal.aborted) return;

          // Prefetch chunk i+1 in parallel while chunk i plays
          nextChunkPromise =
            idx + 1 < chunks.length ? fetchTtsChunk(chunks[idx + 1]) : null;
          if (nextChunkPromise) {
            nextChunkPromise.catch(() => {
              // Handled cleanly when iteration reaches idx + 1 or aborted
            });
          }

          if (idx === 0) {
            const tierNote =
              chunkData.voiceModelTier === "custom-voice-model"
                ? "custom voice model"
                : chunkData.voiceModelTier === "similar-style"
                ? "similar synthesized style"
                : "neural voice";
            opts.onProviderUsed?.(`${chunkData.providerUsed || "neural-tts"} (${tierNote})`);
            opts.onStatusChange?.("playing");
          }

          await new Promise<void>((resolve, reject) => {
            const audio = new Audio(`data:${chunkData.mimeType};base64,${chunkData.audioBase64}`);
            audio.volume = this.currentMuted ? 0 : this.currentVolume;
            audio.playbackRate = Math.max(0.65, Math.min(1.6, opts.profile.speed));
            this.cleanupAudioNodes();
            this.audioEl = audio;

            const chunkStartChars = completedChars;
            audio.ontimeupdate = () => {
              if (seq !== this.playSeq) return;
              const chunkRatio =
                audio.duration && Number.isFinite(audio.duration) && audio.duration > 0
                  ? Math.min(1, Math.max(0, audio.currentTime / audio.duration))
                  : 0;
              const spokenCharIndex = Math.min(
                cleaned.length,
                chunkStartChars + Math.round(chunkText.length * chunkRatio)
              );
              this.activeProgressCallback?.({
                ratio: Math.min(1, spokenCharIndex / Math.max(1, cleaned.length)),
                spokenCharIndex,
                textLength: cleaned.length,
              });
            };

            audio.onended = () => {
              if (seq !== this.playSeq) {
                resolve();
                return;
              }
              completedChars = Math.min(cleaned.length, chunkStartChars + chunkText.length + 1);
              this.cleanupAudioNodes();
              resolve();
            };

            audio.onerror = () => {
              this.cleanupAudioNodes();
              reject(new Error("Audio playback stream encountered an error."));
            };

            void this.attachAnalyser(audio, opts.profile.id)
              .then(() => {
                if (seq !== this.playSeq || abortCtrl.signal.aborted) {
                  resolve();
                  return;
                }
                return audio.play();
              })
              .then(() => {
                if (seq === this.playSeq && !abortCtrl.signal.aborted) {
                  this.startAnalyserLoop();
                }
              })
              .catch(reject);
          });
        }

        if (seq !== this.playSeq || abortCtrl.signal.aborted) return;
        this.ttsAbortCtrl = null;
        this.activeProgressCallback?.({
          ratio: 1,
          spokenCharIndex: cleaned.length,
          textLength: cleaned.length,
        });
        this.activeStatusCallback?.("idle");
        this.activeAmpCallback?.(0);
        const done = this.activeDoneCallback;
        this.activeDoneCallback = null;
        done?.();
        return;
      } catch (err) {
        if (this.ttsAbortCtrl === abortCtrl) {
          this.ttsAbortCtrl = null;
        }
        if (seq !== this.playSeq || abortCtrl.signal.aborted) return;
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

      if (voices.length > 0) {
        const spokenSnippet = cleaned.slice(0, 1800);
        const clauses = splitTextIntoNaturalClauses(spokenSnippet);
        const pauseMs = CHARACTER_CLAUSE_PAUSE_MS[opts.profile.id] ?? 150;

        this.synthSpeaking = true;
        this.synthPaused = false;
        opts.onProviderUsed?.(`browser-speech (${opts.profile.name} clause-paced)`);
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

          const advanceClause = () => {
            if (seq !== this.playSeq) return;
            if (this.synthWatchdogTimer !== null) {
              window.clearTimeout(this.synthWatchdogTimer);
              this.synthWatchdogTimer = null;
            }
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

          utter.onend = advanceClause;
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

          // Watchdog in case OS speech engine swallows onend
          const expectedMs = Math.max(2500, Math.round((clause.length / 10) * 1000 / baseRate) + 1800);
          this.synthWatchdogTimer = window.setTimeout(() => {
            if (seq === this.playSeq && this.synthSpeaking && !this.synthPaused) {
              advanceClause();
            }
          }, expectedMs);

          window.speechSynthesis.speak(utter);
        };

        speakNextClause();
        return;
      }
    }

    // Real Web Audio formant fallback when OS has 0 browser voices
    const playedFormant = await this.playFormantFallback(seq, cleaned, opts.profile, opts);
    if (playedFormant) {
      return;
    }

    opts.onError?.("Audio playback is unavailable in this environment.");
    opts.onStatusChange?.("idle");
    opts.onDone?.();
  }

  public async playAuthorizedRecording(opts: {
    url: string;
    volume?: number;
    muted?: boolean;
    voiceIdentity?: VoiceIdentityId;
    onStatusChange?: (status: VoicePlaybackStatus) => void;
    onAmplitude?: (amp: number) => void;
    onDone?: () => void;
    onError?: (message: string) => void;
  }): Promise<void> {
    this.stop(false);
    const seq = ++this.playSeq;
    this.currentVolume = typeof opts.volume === "number" ? opts.volume : 1;
    this.currentMuted = Boolean(opts.muted);
    this.activeDoneCallback = opts.onDone ?? null;
    this.activeStatusCallback = opts.onStatusChange ?? null;
    this.activeAmpCallback = opts.onAmplitude ?? null;
    opts.onStatusChange?.("loading");

    let objectUrl: string | null = null;
    const cleanupObjectUrl = () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
    };

    try {
      const fullUrl = apiUrl(opts.url);
      let blob: Blob | null = null;

      if (typeof caches !== "undefined") {
        try {
          const cache = await caches.open(AUTHORIZED_AUDIO_CACHE);
          const cached = await cache.match(fullUrl);
          if (cached && cached.ok) {
            blob = await cached.blob();
          } else {
            const resp = await fetch(fullUrl);
            if (!resp.ok) throw new Error("Authorized recording could not be loaded.");
            await cache.put(fullUrl, resp.clone());
            blob = await resp.blob();
          }
        } catch {
          blob = null;
        }
      }

      if (!blob) {
        const resp = await fetch(fullUrl);
        if (!resp.ok) throw new Error("Authorized recording could not be loaded.");
        blob = await resp.blob();
      }

      if (seq !== this.playSeq) return;
      objectUrl = URL.createObjectURL(blob);
      const audio = new Audio(objectUrl);
      audio.volume = this.currentMuted ? 0 : this.currentVolume;
      this.cleanupAudioNodes();
      this.audioEl = audio;

      await this.attachAnalyser(audio, opts.voiceIdentity ?? "lyra");
      if (seq !== this.playSeq) {
        cleanupObjectUrl();
        return;
      }

      audio.onended = () => {
        cleanupObjectUrl();
        if (seq !== this.playSeq) return;
        this.cleanupAudioNodes();
        this.activeStatusCallback?.("idle");
        this.activeAmpCallback?.(0);
        const done = this.activeDoneCallback;
        this.activeDoneCallback = null;
        done?.();
      };

      audio.onerror = () => {
        cleanupObjectUrl();
        if (seq !== this.playSeq) return;
        this.cleanupAudioNodes();
        this.activeStatusCallback?.("idle");
        this.activeAmpCallback?.(0);
        opts.onError?.("Could not play this authorized audio recording.");
        const done = this.activeDoneCallback;
        this.activeDoneCallback = null;
        done?.();
      };

      opts.onStatusChange?.("playing");
      await audio.play();
      if (seq === this.playSeq) {
        this.startAnalyserLoop();
      }
    } catch (err) {
      cleanupObjectUrl();
      if (seq !== this.playSeq) return;
      this.activeStatusCallback?.("idle");
      this.activeAmpCallback?.(0);
      opts.onError?.(
        err instanceof Error ? err.message : "Could not play authorized recording."
      );
      const done = this.activeDoneCallback;
      this.activeDoneCallback = null;
      done?.();
    }
  }
}

export const voiceAudioController = new VoiceAudioController();
