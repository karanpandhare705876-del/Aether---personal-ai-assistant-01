import { VoiceIdentityId, VoiceProfileConfig, VoiceProviderId } from "../types/aether";
import { apiUrl } from "./apiClient";
import { Pcm24kStreamPlayer } from "./liveVoiceClient";
import {
  detectClientSpeechLanguage,
  getRelatedFallbackLanguages,
  normalizeSpeechLangTag,
  splitTextIntoNaturalClauses,
  splitTextIntoProgressiveTtsChunks,
  transliterateDevanagariToLatin,
} from "./voiceProfiles";
import { getSelfEngineMode, shouldUseCloudApi } from "./selfEngineMode";
import {
  isNativeAndroidTtsAvailable,
  pauseNativeAndroidTts,
  resumeNativeAndroidTts,
  speakViaNativeAndroidTts,
  stopNativeAndroidTts,
  subscribeNativeVoiceEvents,
} from "./nativeAndroidVoice";

export type VoicePlaybackStatus = "idle" | "loading" | "playing" | "paused";

const AUTHORIZED_AUDIO_CACHE = "aether-authorized-voices-v1";
const CLOUD_TTS_COOLDOWN_KEY = "aether-cloud-tts-cooldown-v2";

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

export function isVerySlowOrOfflineNetwork(): boolean {
  if (typeof navigator === "undefined") return false;
  if (navigator.onLine === false) return true;
  const conn = (
    navigator as Navigator & {
      connection?: { effectiveType?: string; downlink?: number; saveData?: boolean };
    }
  ).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  if (conn.effectiveType && ["slow-2g", "2g"].includes(conn.effectiveType)) {
    return true;
  }
  if (typeof conn.downlink === "number" && conn.downlink > 0 && conn.downlink < 1.0) {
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
  explicitApi?: boolean;
  preferWavOverStream?: boolean;
  phoneticFallback?: string;
  onStatusChange?: (status: VoicePlaybackStatus) => void;
  onAmplitude?: (amp: number) => void;
  onProgress?: (info: { ratio: number; spokenCharIndex: number; textLength: number }) => void;
  onProviderUsed?: (providerLabel: string) => void;
  onWarning?: (warning: string) => void;
  onError?: (message: string) => void;
  onDone?: () => void;
  onMetrics?: (metrics: {
    firstAudioMs: number;
    totalMs?: number;
    path: "stream" | "wav-chunked" | "browser-speech" | "formant" | "cache";
    cacheHit?: boolean;
  }) => void;
}

export interface SynthesizedTtsChunk {
  audioBase64: string;
  mimeType: string;
  providerUsed?: string;
  voicePreset?: string;
  modelUsed?: string;
  cacheHit?: boolean;
  detectedLanguage?: string;
  voiceModelTier?: string;
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const clean = base64.replace(/^data:[^;]+;base64,/i, "").trim();
  const binary = atob(clean);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || "audio/wav" });
  return URL.createObjectURL(blob);
}

function isAndroidDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /android/i.test(navigator.userAgent || "");
}

function configureAudioElementForPlayback(
  audio: HTMLAudioElement,
  volume: number,
  muted: boolean,
  speed: number
): void {
  audio.preload = "auto";
  (audio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
  audio.volume = muted ? 0 : Math.max(0, Math.min(1, volume));
  audio.playbackRate = Math.max(0.65, Math.min(1.6, speed));
  const pitchAware = audio as HTMLAudioElement & {
    preservesPitch?: boolean;
    mozPreservesPitch?: boolean;
    webkitPreservesPitch?: boolean;
  };
  if ("preservesPitch" in pitchAware) pitchAware.preservesPitch = true;
  if ("mozPreservesPitch" in pitchAware) pitchAware.mozPreservesPitch = true;
  if ("webkitPreservesPitch" in pitchAware) pitchAware.webkitPreservesPitch = true;
}

const CHARACTER_CLAUSE_PAUSE_MS: Record<VoiceIdentityId, number> = {
  aether: 160,
  aeris: 160,
  lyra: 160,
  sera: 160,
  orion: 160,
};

interface AcousticSignature {
  lowFreq: number;
  lowGainDb: number;
  presenceFreq: number;
  presenceGainDb: number;
  fundamentalHz: number;
  formantShift: number;
}

const UNIVERSAL_ACOUSTIC_SIGNATURE: AcousticSignature = {
  lowFreq: 205,
  lowGainDb: 0.6,
  presenceFreq: 2700,
  presenceGainDb: 0.9,
  fundamentalHz: 202,
  formantShift: 1.0,
};

const VOICE_ACOUSTIC_SIGNATURES: Record<VoiceIdentityId, AcousticSignature> = {
  aether: UNIVERSAL_ACOUSTIC_SIGNATURE,
  aeris: UNIVERSAL_ACOUSTIC_SIGNATURE,
  lyra: UNIVERSAL_ACOUSTIC_SIGNATURE,
  sera: UNIVERSAL_ACOUSTIC_SIGNATURE,
  orion: UNIVERSAL_ACOUSTIC_SIGNATURE,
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
  private nativeTtsActive = false;
  private nativeTtsPaused = false;
  private nativeTtsUnsub: (() => void) | null = null;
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
  private streamProgressTimer: number | null = null;
  private streamActive = false;
  private streamPaused = false;
  private streamFinishResolve: (() => void) | null = null;
  private streamTextLength = 0;
  private playSeq = 0;
  private playStartedAtMs = 0;
  private cloudTtsCooldownUntil = 0;
  private speechSynthUnlocked = false;
  private cachedVoices: SpeechSynthesisVoice[] = [];
  private noticeListeners = new Set<(msg: string) => void>();
  private activeBlobUrl: string | null = null;
  private pausedByVisibility = false;
  private ttsChunkCache = new Map<string, SynthesizedTtsChunk>();
  private pcmStreamCache = new Map<
    string,
    Array<{ pcmBase64: string; sampleRate: number }>
  >();

  constructor() {
    this.cloudTtsCooldownUntil = this.loadCloudCooldown();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        const list = window.speechSynthesis.getVoices();
        if (list.length > 0) this.cachedVoices = list;
        window.speechSynthesis.addEventListener?.("voiceschanged", () => {
          const updated = window.speechSynthesis.getVoices();
          if (updated.length > 0) this.cachedVoices = updated;
        });
      } catch {
        // Ignore browser voice warmup errors
      }
    }
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.handleVisibilityChange);
    }
  }

  private handleVisibilityChange = () => {
    if (typeof document === "undefined") return;
    if (document.hidden) {
      // Android Chrome often suspends audio when backgrounded; pause cleanly so state stays truthful.
      if (this.audioEl && !this.audioEl.paused && !this.audioEl.ended) {
        this.pausedByVisibility = true;
        this.pause();
      } else if (this.streamActive && !this.streamPaused) {
        this.pausedByVisibility = true;
        this.pause();
      } else if (this.synthSpeaking && !this.synthPaused) {
        this.pausedByVisibility = true;
        this.pause();
      }
    } else if (this.pausedByVisibility) {
      this.pausedByVisibility = false;
      // Leave paused cleanly so user can tap Resume without unexpected autoplay block on Android.
      if (this.audioCtx && this.audioCtx.state === "suspended") {
        void this.audioCtx.resume().catch(() => {});
      }
    }
  };

  private loadCloudCooldown(): number {
    if (typeof window === "undefined") return 0;
    try {
      const raw = window.localStorage.getItem(CLOUD_TTS_COOLDOWN_KEY);
      const val = raw ? Number(raw) : 0;
      if (Number.isFinite(val) && val > Date.now()) {
        return val;
      }
    } catch {
      // Ignore storage access failures
    }
    return 0;
  }

  public clearCloudCooldown(): void {
    this.cloudTtsCooldownUntil = 0;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(CLOUD_TTS_COOLDOWN_KEY);
      } catch {
        // Ignore
      }
    }
  }

  private setCloudCooldown(durationMs: number): void {
    const cappedMs = Math.max(4_000, Math.min(180_000, durationMs));
    const next = Date.now() + cappedMs;
    this.cloudTtsCooldownUntil = next;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(CLOUD_TTS_COOLDOWN_KEY, String(next));
      } catch {
        // Ignore storage quota failures
      }
    }
  }

  public onNotice(listener: (msg: string) => void): () => void {
    this.noticeListeners.add(listener);
    return () => {
      this.noticeListeners.delete(listener);
    };
  }

  private emitNotice(msg: string, cb?: (m: string) => void): void {
    cb?.(msg);
    for (const listener of this.noticeListeners) {
      listener(msg);
    }
  }

  /**
   * Unlocks Web Audio & SpeechSynthesis inside a user tap/click gesture so Android Chrome
   * and iOS Safari allow asynchronous AI replies to play out loud.
   */
  public unlock(primeSpeech = true): void {
    if (typeof window === "undefined") return;
    this.pcmStreamPlayer.unlock();
    try {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioContextCtor) {
        if (!this.audioCtx || this.audioCtx.state === "closed") {
          this.audioCtx = new AudioContextCtor();
        }
        if (this.audioCtx.state === "suspended") {
          void this.audioCtx.resume().catch(() => {});
        }
        const buf = this.audioCtx.createBuffer(1, 1, this.audioCtx.sampleRate);
        const src = this.audioCtx.createBufferSource();
        src.buffer = buf;
        src.connect(this.audioCtx.destination);
        src.start(0);
      }
    } catch {
      // Ignore unlock failures
    }
    try {
      if ("speechSynthesis" in window) {
        const list = window.speechSynthesis.getVoices();
        if (list.length > 0) this.cachedVoices = list;
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
        if (
          primeSpeech &&
          !this.speechSynthUnlocked &&
          !this.isPlaying() &&
          !window.speechSynthesis.speaking
        ) {
          const primer = new SpeechSynthesisUtterance(" ");
          primer.volume = 0;
          primer.rate = 10;
          primer.lang = "en-US";
          primer.onend = () => {
            this.speechSynthUnlocked = true;
          };
          primer.onerror = () => {
            // Keep flag false so next gesture can retry
          };
          window.speechSynthesis.speak(primer);
        }
      }
    } catch {
      // Ignore
    }
  }

  public playingDurationMs(): number {
    if (!this.isPlaying() || this.playStartedAtMs === 0) return 0;
    return Math.max(0, Date.now() - this.playStartedAtMs);
  }

  private getFromLru<T>(cache: Map<string, T>, key: string): T | undefined {
    const val = cache.get(key);
    if (val === undefined) return undefined;
    cache.delete(key);
    cache.set(key, val);
    return val;
  }

  private setInLru<T>(cache: Map<string, T>, key: string, value: T, maxSize: number): void {
    if (cache.has(key)) {
      cache.delete(key);
    }
    cache.set(key, value);
    if (cache.size > maxSize) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) {
        cache.delete(oldestKey);
      }
    }
  }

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
      this.audioEl.onpause = null;
      this.audioEl.onplay = null;
      this.audioEl.src = "";
      this.audioEl = null;
    }
    if (this.activeBlobUrl) {
      try {
        URL.revokeObjectURL(this.activeBlobUrl);
      } catch {
        // Ignore
      }
      this.activeBlobUrl = null;
    }
  }

  private stopStreamTimers() {
    if (this.streamWaitTimer !== null) {
      window.clearTimeout(this.streamWaitTimer);
      this.streamWaitTimer = null;
    }
    if (this.streamProgressTimer !== null) {
      window.clearInterval(this.streamProgressTimer);
      this.streamProgressTimer = null;
    }
  }

  private startStreamProgressTick(seq: number) {
    if (this.streamProgressTimer !== null) {
      window.clearInterval(this.streamProgressTimer);
    }
    this.streamProgressTimer = window.setInterval(() => {
      if (seq !== this.playSeq || !this.streamActive) {
        this.stopStreamTimers();
        return;
      }
      if (this.streamPaused) return;
      const elapsed = this.pcmStreamPlayer.elapsedMs();
      const total = Math.max(elapsed + 120, this.pcmStreamPlayer.totalScheduledMs());
      const ratio = total > 0 ? Math.min(0.98, Math.max(0, elapsed / total)) : 0;
      const textLen = Math.max(1, this.streamTextLength);
      this.activeProgressCallback?.({
        ratio,
        spokenCharIndex: Math.min(textLen, Math.round(ratio * textLen)),
        textLength: textLen,
      });
    }, 120);
  }

  private scheduleStreamCompletion(seq: number) {
    if (this.streamWaitTimer !== null) {
      window.clearTimeout(this.streamWaitTimer);
      this.streamWaitTimer = null;
    }
    if (seq !== this.playSeq || !this.streamActive || this.streamPaused) return;
    const waitMs = this.pcmStreamPlayer.remainingMs();
    this.streamWaitTimer = window.setTimeout(() => {
      this.streamWaitTimer = null;
      if (seq !== this.playSeq || this.streamPaused) return;
      const moreLeft = this.pcmStreamPlayer.remainingMs();
      if (moreLeft > 60) {
        this.scheduleStreamCompletion(seq);
        return;
      }
      this.stopStreamTimers();
      this.streamActive = false;
      this.streamPaused = false;
      const resolve = this.streamFinishResolve;
      this.streamFinishResolve = null;
      resolve?.();
    }, Math.max(80, waitMs + 45));
  }

  public stop(triggerDone = false) {
    this.playSeq += 1;
    this.stopStreamTimers();
    this.streamActive = false;
    this.streamPaused = false;
    if (this.streamFinishResolve) {
      const resolve = this.streamFinishResolve;
      this.streamFinishResolve = null;
      resolve();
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
    if (
      typeof window !== "undefined" &&
      "speechSynthesis" in window &&
      (this.synthSpeaking || window.speechSynthesis.speaking || window.speechSynthesis.pending)
    ) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancel race on Android WebView
      }
    }
    this.synthSpeaking = false;
    this.synthPaused = false;
    if (this.nativeTtsUnsub) {
      this.nativeTtsUnsub();
      this.nativeTtsUnsub = null;
    }
    if (this.nativeTtsActive) {
      this.nativeTtsActive = false;
      this.nativeTtsPaused = false;
      stopNativeAndroidTts();
    }
    this.activeStatusCallback?.("idle");
    this.activeAmpCallback?.(0);
    this.activeProgressCallback?.({ ratio: 0, spokenCharIndex: 0, textLength: 0 });
    const done = this.activeDoneCallback;
    this.activeDoneCallback = null;
    if (triggerDone && done) done();
  }

  public isPlaying(): boolean {
    return (
      this.streamActive ||
      this.synthSpeaking ||
      this.nativeTtsActive ||
      this.formantPlaying ||
      this.pcmStreamPlayer.isPlaying() ||
      Boolean(this.audioEl && !this.audioEl.paused && !this.audioEl.ended)
    );
  }

  public pause() {
    if (this.nativeTtsActive && !this.nativeTtsPaused) {
      this.nativeTtsPaused = true;
      pauseNativeAndroidTts();
      this.stopMeters();
      this.activeStatusCallback?.("paused");
      return;
    }
    if (this.streamActive && !this.streamPaused) {
      if (this.pcmStreamPlayer.pause()) {
        this.streamPaused = true;
        if (this.streamWaitTimer !== null) {
          window.clearTimeout(this.streamWaitTimer);
          this.streamWaitTimer = null;
        }
        this.activeAmpCallback?.(0);
        this.activeStatusCallback?.("paused");
        return;
      }
    }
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
    this.pausedByVisibility = false;
    if (this.nativeTtsActive && this.nativeTtsPaused) {
      this.nativeTtsPaused = false;
      if (resumeNativeAndroidTts()) {
        this.activeStatusCallback?.("playing");
        return;
      }
      this.nativeTtsActive = false;
      this.activeStatusCallback?.("idle");
      return;
    }
    if (this.audioCtx && this.audioCtx.state === "suspended") {
      void this.audioCtx.resume().catch(() => {});
    }
    if (this.streamActive && this.streamPaused) {
      if (this.pcmStreamPlayer.resume()) {
        this.streamPaused = false;
        this.activeStatusCallback?.("playing");
        if (this.streamFinishResolve) {
          this.scheduleStreamCompletion(this.playSeq);
        }
        return;
      }
    }
    if (this.audioEl && this.audioEl.paused) {
      const p = this.audioEl.play();
      if (p && typeof p.then === "function") {
        void p
          .then(() => {
            this.startAnalyserLoop();
            this.activeStatusCallback?.("playing");
          })
          .catch(() => {
            this.activeStatusCallback?.("paused");
          });
      } else {
        this.startAnalyserLoop();
        this.activeStatusCallback?.("playing");
      }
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
    this.pcmStreamPlayer.updateGain(this.currentVolume, this.currentMuted);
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
    if (immediate.length > 0) {
      this.cachedVoices = immediate;
      return immediate;
    }
    if (this.cachedVoices.length > 0) {
      return this.cachedVoices;
    }
    return await new Promise<SpeechSynthesisVoice[]>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        const found = window.speechSynthesis.getVoices();
        if (found.length > 0) this.cachedVoices = found;
        resolve(found.length > 0 ? found : this.cachedVoices);
      };
      const prev = window.speechSynthesis.onvoiceschanged;
      window.speechSynthesis.onvoiceschanged = (ev) => {
        if (typeof prev === "function") {
          prev.call(window.speechSynthesis, ev);
        }
        finish();
      };
      window.setTimeout(finish, 420);
    });
  }

  private pickBrowserVoice(
    voices: SpeechSynthesisVoice[],
    lang: string,
    voiceType: "Female" | "Male",
    profileName: string,
    options?: { localOnly?: boolean; preferLocal?: boolean; voiceId?: VoiceIdentityId }
  ): {
    voice?: SpeechSynthesisVoice;
    warning?: string;
    isGenderMatched?: boolean;
    langMatched?: boolean;
    hasDistinctFemalePair?: boolean;
  } {
    if (!voices.length) {
      return {
        warning: `No local OS speech voices found for ${profileName}; using Web Audio formant synthesis.`,
        isGenderMatched: false,
        langMatched: false,
      };
    }

    const pool = options?.localOnly ? voices.filter((v) => v.localService) : voices;
    if (pool.length === 0) {
      return { voice: undefined, isGenderMatched: false, langMatched: false };
    }

    const targetLang = normalizeSpeechLangTag(lang).toLowerCase();
    const baseLang = targetLang.split("-")[0];
    const normTag = (v: SpeechSynthesisVoice) => normalizeSpeechLangTag(v.lang).toLowerCase();

    // Match voices for the requested language first.
    // Normalize Android underscores (e.g. "mr_IN" -> "mr-in") before matching!
    let langPool = pool.filter((v) => normTag(v).startsWith(baseLang));
    const relatedFallbackLangs = getRelatedFallbackLanguages(targetLang).map((l) => l.toLowerCase());
    if (langPool.length === 0 && relatedFallbackLangs.length > 0) {
      for (const rel of relatedFallbackLangs) {
        const relBase = rel.split("-")[0];
        const found = pool.filter((v) => normTag(v).startsWith(relBase));
        if (found.length > 0) {
          langPool = found;
          break;
        }
      }
    }

    // CRITICAL: Never pin an English voice onto Hindi/Marathi/Japanese/Korean/etc. text!
    // Leaving utter.voice undefined lets Android/OS TTS auto-route via utter.lang.
    if (langPool.length === 0 && baseLang !== "en") {
      return {
        voice: undefined,
        isGenderMatched: false,
        langMatched: false,
      };
    }

    const candidatePool = langPool.length > 0 ? langPool : pool;
    const preferLocal = Boolean(options?.preferLocal || isSlowNetwork() || isVerySlowOrOfflineNetwork());
    const neuralBoostRegex = /(neural|natural|google|microsoft)/i;
    // Recognize standard OS names AND Android Google TTS voice code IDs (e.g. hi-in-x-hia-local, en-us-x-iom-local)
    const femaleHints =
      /(?:^|[-_\s#(])(female|woman|girl|aeris|lyra|sera|kore|nova|swara|neerja|veena|heera|lekha|kalpana|kyoko|haruka|sayaka|nanami|ayumi|o-ren|samantha|victoria|karen|zira|aria|jenny|natasha|fiona|tessa|monica|amelie|kathy|susan|helen|ava|allison|mei-jia|yuna|heami|paulina|sfg|tpf|tpc|iob|iol|sfb|sfc|sfd|hia|hib|hie|ena|enb|enc|jab|jad)(?:$|[-_\s#)])|(google\s*हिन्दी|google\s*日本語)/i;
    const maleHints =
      /(?:^|[-_\s#(])(male|man|boy|aether|orion|charon|onyx|madhur|prabhat|rishi|otoya|ichiro|keita|hattori|daniel|alex|david|guy|ryan|thomas|george|arthur|mark|fred|oliver|william|james|aaron|gordon|evan|lee|jorge|diego|luca|pavel|yuri|iom|iog|ioh|hid|hic|end|enf|jac|jae|tpd)(?:$|[-_\s#)])/i;
    const genderRegex = voiceType === "Female" ? femaleHints : maleHints;

    const scoreVoice = (v: SpeechSynthesisVoice): number => {
      let s = 0;
      const vLang = normTag(v);
      if (vLang === targetLang) s += 48;
      else if (vLang.startsWith(baseLang)) s += 32;
      else if (relatedFallbackLangs.some((r) => vLang.startsWith(r.split("-")[0]))) s += 20;
      if (genderRegex.test(v.name)) s += 32;
      if (v.localService) {
        s += preferLocal ? 35 : 18;
      } else if (preferLocal) {
        s -= 25;
      }
      if (neuralBoostRegex.test(v.name)) s += preferLocal && !v.localService ? 4 : 10;
      return s;
    };

    const sorted = [...candidatePool].sort((a, b) => scoreVoice(b) - scoreVoice(a));
    const femaleMatches = sorted.filter((v) => femaleHints.test(v.name));
    const maleMatches = sorted.filter((v) => maleHints.test(v.name));

    // Give ORION, LYRA, and SERA distinct OS voice slots whenever multiple voices exist!
    const vId = options?.voiceId;
    if (vId === "orion" || voiceType === "Male") {
      if (maleMatches.length > 0) {
        return { voice: maleMatches[0], isGenderMatched: true, langMatched: langPool.length > 0 };
      }
      // Pick a voice that isn't explicitly female if any neutral one exists
      const nonFemale = sorted.find((v) => !femaleHints.test(v.name));
      return {
        voice: nonFemale ?? sorted[0],
        isGenderMatched: false,
        langMatched: langPool.length > 0,
      };
    }

    if (vId === "sera" && femaleMatches.length >= 2) {
      return {
        voice: femaleMatches[1],
        isGenderMatched: true,
        langMatched: langPool.length > 0,
        hasDistinctFemalePair: true,
      };
    }

    if (vId === "sera" && sorted.length >= 2 && femaleMatches.length === 0) {
      return {
        voice: sorted[1],
        isGenderMatched: false,
        langMatched: langPool.length > 0,
        hasDistinctFemalePair: true,
      };
    }

    if (femaleMatches.length > 0) {
      return {
        voice: femaleMatches[0],
        isGenderMatched: true,
        langMatched: langPool.length > 0,
        hasDistinctFemalePair: femaleMatches.length >= 2,
      };
    }

    return {
      voice: sorted[0],
      isGenderMatched: false,
      langMatched: langPool.length > 0,
      hasDistinctFemalePair: sorted.length >= 2,
    };
  }

  public async playBase64Audio(opts: {
    audioBase64: string;
    mimeType?: string;
    volume?: number;
    muted?: boolean;
    speed?: number;
    voiceIdentity?: VoiceIdentityId;
    onStatusChange?: (status: VoicePlaybackStatus) => void;
    onAmplitude?: (amp: number) => void;
    onError?: (message: string) => void;
    onDone?: () => void;
  }): Promise<void> {
    this.stop(false);
    const seq = ++this.playSeq;
    this.currentVolume = opts.volume ?? 1;
    this.currentMuted = Boolean(opts.muted);
    this.activeStatusCallback = opts.onStatusChange ?? null;
    this.activeAmpCallback = opts.onAmplitude ?? null;
    this.activeDoneCallback = opts.onDone ?? null;
    this.pausedByVisibility = false;

    const mime = opts.mimeType || "audio/wav";
    const blobUrl = base64ToBlobUrl(opts.audioBase64, mime);
    const audio = new Audio(blobUrl);
    configureAudioElementForPlayback(
      audio,
      this.currentVolume,
      this.currentMuted,
      opts.speed ?? 1
    );
    this.activeBlobUrl = blobUrl;
    this.audioEl = audio;
    opts.onStatusChange?.("loading");

    await this.attachAnalyser(audio, opts.voiceIdentity ?? "aeris");
    if (seq !== this.playSeq) {
      this.cleanupAudioNodes();
      return;
    }
    audio.onended = () => {
      if (seq !== this.playSeq) return;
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
      opts.onError?.("Could not decode or play generated audio.");
      const done = this.activeDoneCallback;
      this.activeDoneCallback = null;
      done?.();
    };
    audio.onpause = () => {
      if (seq !== this.playSeq || audio.ended) return;
      this.stopMeters();
      this.activeStatusCallback?.("paused");
    };
    audio.onplay = () => {
      if (seq !== this.playSeq) return;
      this.activeStatusCallback?.("playing");
      this.startAnalyserLoop();
    };
    try {
      await audio.play();
      if (seq === this.playSeq) {
        this.activeStatusCallback?.("playing");
        this.startAnalyserLoop();
      }
    } catch (err) {
      if (seq !== this.playSeq) return;
      this.cleanupAudioNodes();
      this.activeStatusCallback?.("idle");
      opts.onError?.(
        err instanceof Error ? err.message : "Audio playback was blocked or interrupted."
      );
      const done = this.activeDoneCallback;
      this.activeDoneCallback = null;
      done?.();
    }
  }

  public async requestNeuralTtsAudio(params: {
    text: string;
    profile: VoiceProfileConfig;
    language: string;
    provider?: VoiceProviderId;
    signal?: AbortSignal;
    bypassCache?: boolean;
  }): Promise<SynthesizedTtsChunk> {
    const provider = params.provider ?? "auto";
    const chunkCacheKey = [
      params.profile.id,
      provider,
      params.profile.geminiVoiceOverride || "",
      params.language,
      params.profile.emotion,
      params.profile.speed.toFixed(2),
      params.profile.pitch.toFixed(2),
      params.profile.customElevenLabsVoiceId || "",
      params.text,
    ].join("|");

    if (!params.bypassCache) {
      const cached = this.getFromLru(this.ttsChunkCache, chunkCacheKey);
      if (cached) {
        return { ...cached, cacheHit: true };
      }
    }

    const resp = await fetch(apiUrl("/api/tts"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: params.signal,
      body: JSON.stringify({
        text: params.text,
        voiceIdentity: params.profile.id,
        provider,
        language: params.language,
        emotion: params.profile.emotion,
        speed: params.profile.speed,
        pitch: params.profile.pitch,
        geminiVoiceOverride: params.profile.geminiVoiceOverride,
        customElevenLabsVoiceId: params.profile.customElevenLabsVoiceId,
        bypassCache: Boolean(params.bypassCache),
      }),
    });

    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      reason?: string;
      statusCode?: number;
      retryAfterSeconds?: number;
      audioBase64?: string;
      mimeType?: string;
      providerUsed?: string;
      voicePreset?: string;
      modelUsed?: string;
      cacheHit?: boolean;
      detectedLanguage?: string;
      voiceModelTier?: string;
    };

    const retryHeader = Number(resp.headers.get("Retry-After") || 0);
    const retrySec =
      typeof data.retryAfterSeconds === "number" && data.retryAfterSeconds > 0
        ? data.retryAfterSeconds
        : Number.isFinite(retryHeader) && retryHeader > 0
        ? retryHeader
        : 0;

    if (!resp.ok || data.ok === false || !data.audioBase64) {
      const errMsg =
        data.error ||
        data.reason ||
        `Selected provider unavailable (${resp.status}).`;
      const isRateLimit =
        resp.status === 429 ||
        data.statusCode === 429 ||
        /429|rate limit|quota/i.test(errMsg);
      if (isRateLimit) {
        this.setCloudCooldown(retrySec > 0 ? retrySec * 1000 : 25_000);
      }
      throw Object.assign(new Error(errMsg), {
        statusCode: resp.status === 200 ? data.statusCode ?? (isRateLimit ? 429 : 502) : resp.status,
        retryAfterSeconds: retrySec || undefined,
      });
    }

    const result: SynthesizedTtsChunk = {
      audioBase64: data.audioBase64,
      mimeType: data.mimeType || "audio/wav",
      providerUsed: data.providerUsed,
      voicePreset: data.voicePreset,
      modelUsed: data.modelUsed,
      cacheHit: Boolean(data.cacheHit),
      detectedLanguage: data.detectedLanguage,
      voiceModelTier: data.voiceModelTier,
    };
    if (data.audioBase64.length <= 650_000) {
      this.setInLru(this.ttsChunkCache, chunkCacheKey, result, 24);
    }
    return result;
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
    this.playStartedAtMs = Date.now();
    this.activeDoneCallback = opts.onDone ?? null;
    this.activeStatusCallback = opts.onStatusChange ?? null;
    this.activeAmpCallback = opts.onAmplitude ?? null;
    this.activeProgressCallback = opts.onProgress ?? null;

    opts.onStatusChange?.("loading");

    this.pausedByVisibility = false;
    const engineMode = getSelfEngineMode();
    const speechLang = detectClientSpeechLanguage(cleaned, opts.profile.language);
    const verySlowOrOffline = isVerySlowOrOfflineNetwork();
    const slowLink = isSlowNetwork();
    const explicitNamedCloudProvider =
      opts.provider === "self-hosted-tts" ||
      opts.provider === "gemini-tts" ||
      opts.provider === "elevenlabs" ||
      opts.provider === "openai-tts";
    // When user taps explicit Play/Neural API in Voice Studio, don't let an old cooldown silently block them.
    if (opts.explicitApi) {
      this.clearCloudCooldown();
    }
    let allowCloudVoice =
      engineMode === "local-only"
        ? false
        : explicitNamedCloudProvider ||
          shouldUseCloudApi("voice", { explicitApi: opts.explicitApi, mode: engineMode });

    // In local-first mode, only use device SpeechSynthesis when the device actually has a native
    // voice matching the detected language. Otherwise automatically promote to Gemini neural TTS (Sulafat).
    if (
      !allowCloudVoice &&
      engineMode !== "local-only" &&
      opts.provider !== "browser-speech" &&
      !verySlowOrOffline
    ) {
      const voicesNow = await this.getLoadedBrowserVoices();
      const targetBase = speechLang.split("-")[0].toLowerCase();
      const matchingLangVoices = voicesNow.filter((v) => {
        const vl = normalizeSpeechLangTag(v.lang).toLowerCase();
        return vl === speechLang.toLowerCase() || vl.startsWith(`${targetBase}-`) || vl === targetBase;
      });
      if (matchingLangVoices.length < 1) {
        allowCloudVoice = true;
      }
    }

    const skipCloudBecauseLocalFirst = !allowCloudVoice;
    const skipCloudBecauseNetwork = allowCloudVoice && opts.provider === "auto" && verySlowOrOffline;
    const skipCloudBecauseCooldown =
      allowCloudVoice &&
      !opts.explicitApi &&
      opts.provider === "auto" &&
      Date.now() < this.cloudTtsCooldownUntil;
    const skipCloudAuto =
      skipCloudBecauseLocalFirst || skipCloudBecauseNetwork || skipCloudBecauseCooldown;
    if (skipCloudBecauseNetwork) {
      this.emitNotice(
        `Low/offline network — speaking ${opts.profile.name} via offline voice.`,
        opts.onWarning
      );
    } else if (skipCloudBecauseCooldown) {
      this.emitNotice(
        `Cloud TTS paused briefly after rate limit — speaking ${opts.profile.name} via local voice.`,
        opts.onWarning
      );
    }

    // On Android or when preferWavOverStream / explicitApi is requested (e.g. Voice Studio previews),
    // skip raw PCM WebAudio streaming and use cached RIFF WAV Blob playback via /api/tts for maximum reliability.
    const preferWav =
      Boolean(opts.preferWavOverStream) ||
      Boolean(opts.explicitApi) ||
      isAndroidDevice();

    // Low-latency PCM streaming TTS path (/api/tts/stream) for desktop live chat only
    if (
      !skipCloudAuto &&
      !preferWav &&
      opts.streamingTts !== false &&
      (opts.provider === "auto" || opts.provider === "gemini-tts")
    ) {
      const targetQuality = slowLink ? "low" : "auto";
      const minPrebufferChunks = slowLink ? 2 : 1;
      const maxAttempts = 1;
      const streamCacheKey = [
        opts.profile.id,
        opts.profile.geminiVoiceOverride || "",
        speechLang,
        opts.profile.emotion,
        opts.profile.speed.toFixed(2),
        opts.profile.pitch.toFixed(2),
        targetQuality,
        cleaned.slice(0, 600),
      ].join("|");
      const canCacheStream = cleaned.length <= 600;

      const cachedStreamChunks = canCacheStream
        ? this.getFromLru(this.pcmStreamCache, streamCacheKey)
        : undefined;

      this.streamTextLength = cleaned.length;
      this.pcmStreamPlayer.updateGain(this.currentVolume, this.currentMuted);
      this.pcmStreamPlayer.setAmplitudeCallback(opts.onAmplitude);

      if (cachedStreamChunks && cachedStreamChunks.length > 0) {
        let queuedAny = false;
        for (const item of cachedStreamChunks) {
          if (this.pcmStreamPlayer.enqueuePcmBase64(item.pcmBase64, item.sampleRate)) {
            queuedAny = true;
          }
        }
        if (queuedAny && seq === this.playSeq) {
          this.streamActive = true;
          this.streamPaused = false;
          opts.onProviderUsed?.(`cached ${slowLink ? "16kHz" : "24kHz"} PCM (${opts.profile.name})`);
          opts.onMetrics?.({
            firstAudioMs: Math.max(0, Date.now() - this.playStartedAtMs),
            path: "cache",
            cacheHit: true,
          });
          opts.onStatusChange?.("playing");
          this.startStreamProgressTick(seq);
          await new Promise<void>((resolve) => {
            this.streamFinishResolve = resolve;
            this.scheduleStreamCompletion(seq);
          });
          if (seq === this.playSeq) {
            this.stopStreamTimers();
            this.streamActive = false;
            this.streamPaused = false;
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
      }

      const streamAbort = new AbortController();
      this.ttsAbortCtrl = streamAbort;

      try {
        let gotAudio = false;
        const collectedChunks: Array<{ pcmBase64: string; sampleRate: number }> = [];
        let collectedBytes = 0;

        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          if (seq !== this.playSeq || streamAbort.signal.aborted) break;
          if (attempt > 0) {
            const backoffMs = attempt === 1 ? 400 : 900;
            await new Promise((r) => window.setTimeout(r, backoffMs));
            if (seq !== this.playSeq || streamAbort.signal.aborted) break;
          }

          const streamTimeoutMs = slowLink ? 10000 : 16500;
          const fetchTimeout = window.setTimeout(() => {
            if (!gotAudio && this.ttsAbortCtrl === streamAbort) {
              this.setCloudCooldown(slowLink ? 45_000 : 60_000);
              streamAbort.abort();
            }
          }, streamTimeoutMs);
          try {
            let resp: Response;
            try {
              resp = await fetch(apiUrl("/api/tts/stream"), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                signal: streamAbort.signal,
                body: JSON.stringify({
                  text: cleaned.slice(0, 2400),
                  voiceIdentity: opts.profile.id,
                  language: speechLang,
                  emotion: opts.profile.emotion,
                  speed: opts.profile.speed,
                  pitch: opts.profile.pitch,
                  geminiVoiceOverride: opts.profile.geminiVoiceOverride,
                  quality: targetQuality,
                }),
              });
            } finally {
              window.clearTimeout(fetchTimeout);
            }

            if (!resp.ok || !resp.body) {
              if (resp.status === 429) {
                this.setCloudCooldown(180_000);
                this.emitNotice(
                  `Speaking ${opts.profile.name} via local voice.`,
                  opts.onWarning
                );
                break;
              }
              if (resp.status >= 400 && resp.status < 500 && resp.status !== 408) {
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
                  this.streamActive = true;
                  this.streamPaused = false;
                  opts.onProviderUsed?.(
                    slowLink
                      ? `streaming 16kHz PCM (${opts.profile.name}, slow-network)`
                      : `streaming 24kHz PCM (${opts.profile.name})`
                  );
                  opts.onMetrics?.({
                    firstAudioMs: Math.max(0, Date.now() - this.playStartedAtMs),
                    path: "stream",
                    cacheHit: false,
                  });
                  opts.onStatusChange?.("playing");
                  this.startStreamProgressTick(seq);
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
                    /429|rate limit|quota|timed out|timeout/i.test(payload.reason)
                  ) {
                    this.setCloudCooldown(180_000);
                    attempt = maxAttempts;
                    this.emitNotice(
                      `Speaking ${opts.profile.name} via local voice.`,
                      opts.onWarning
                    );
                  }
                  break;
                }
                if (payload.type === "audio" && payload.pcmBase64) {
                  const sr = payload.sampleRate ?? (slowLink ? 16000 : 24000);
                  if (canCacheStream && collectedBytes < 420_000) {
                    collectedChunks.push({ pcmBase64: payload.pcmBase64, sampleRate: sr });
                    collectedBytes += payload.pcmBase64.length;
                  }
                  if (!flushedPrebuffer) {
                    prebuffer.push({ pcmBase64: payload.pcmBase64, sampleRate: sr });
                    if (prebuffer.length >= minPrebufferChunks) {
                      flushPrebuffer();
                    }
                  } else {
                    const queued = this.pcmStreamPlayer.enqueuePcmBase64(payload.pcmBase64, sr);
                    if (queued && !gotAudio) {
                      gotAudio = true;
                      this.streamActive = true;
                      this.streamPaused = false;
                      opts.onStatusChange?.("playing");
                      this.startStreamProgressTick(seq);
                    }
                  }
                }
              }
            }

            if (prebuffer.length > 0 && seq === this.playSeq && !streamAbort.signal.aborted) {
              flushPrebuffer();
            }

            if (gotAudio) {
              if (canCacheStream && collectedChunks.length > 0 && collectedBytes <= 450_000) {
                this.setInLru(this.pcmStreamCache, streamCacheKey, collectedChunks, 10);
              }
              break;
            }
          } catch {
            if (!gotAudio && opts.provider === "auto") {
              this.setCloudCooldown(60_000);
            }
            if (streamAbort.signal.aborted || seq !== this.playSeq) break;
            if (gotAudio) break;
          }
        }

        if (gotAudio && seq === this.playSeq && !streamAbort.signal.aborted) {
          // If Web Audio stayed suspended (mobile autoplay block), fall back cleanly to local speech
          if (!this.pcmStreamPlayer.isContextRunning()) {
            this.pcmStreamPlayer.stopAndClear();
            this.stopStreamTimers();
            this.streamActive = false;
            this.streamPaused = false;
            this.emitNotice(
              `Audio unlocked via local voice for ${opts.profile.name}.`,
              opts.onWarning
            );
          } else {
            await new Promise<void>((resolve) => {
              this.streamFinishResolve = resolve;
              this.scheduleStreamCompletion(seq);
            });
            if (seq === this.playSeq) {
              this.stopStreamTimers();
              this.streamActive = false;
              this.streamPaused = false;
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
        }
      } finally {
        if (this.ttsAbortCtrl === streamAbort) {
          this.ttsAbortCtrl = null;
        }
      }
      if (seq !== this.playSeq) return;
    }

    // Progressive chunked server neural TTS with lookahead prefetch, LRU + disk cache, WAV Blob playback & AbortController barge-in
    const skipChunkedBecauseCooldown =
      skipCloudBecauseLocalFirst ||
      (opts.provider === "auto" &&
        (verySlowOrOffline ||
          (!opts.explicitApi && Date.now() < this.cloudTtsCooldownUntil)));
    if (opts.provider !== "browser-speech" && !skipChunkedBecauseCooldown) {
      const abortCtrl = new AbortController();
      this.ttsAbortCtrl = abortCtrl;
      const chunks = splitTextIntoProgressiveTtsChunks(cleaned, 190, 650);

      const fetchTtsChunk = async (chunkText: string): Promise<SynthesizedTtsChunk> => {
        const chunkTimeoutMs = slowLink ? 18000 : 28000;
        const chunkTimeout = window.setTimeout(() => {
          if (this.ttsAbortCtrl === abortCtrl) {
            abortCtrl.abort();
          }
        }, chunkTimeoutMs);
        try {
          return await this.requestNeuralTtsAudio({
            text: chunkText,
            profile: opts.profile,
            language: speechLang,
            provider: opts.provider,
            signal: abortCtrl.signal,
          });
        } finally {
          window.clearTimeout(chunkTimeout);
        }
      };

      try {
        let nextChunkPromise: Promise<SynthesizedTtsChunk> | null = fetchTtsChunk(chunks[0]);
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
            const presetText = chunkData.voicePreset ? ` · ${chunkData.voicePreset}` : "";
            const cacheText = chunkData.cacheHit ? " · cached" : "";
            const langText = chunkData.detectedLanguage ? ` · ${chunkData.detectedLanguage}` : "";
            opts.onProviderUsed?.(
              `${chunkData.providerUsed || "neural-tts"}${presetText}${langText}${cacheText}`
            );
            opts.onMetrics?.({
              firstAudioMs: Math.max(0, Date.now() - this.playStartedAtMs),
              path: chunkData.cacheHit ? "cache" : "wav-chunked",
              cacheHit: Boolean(chunkData.cacheHit),
            });
            opts.onStatusChange?.("playing");
          }

          await new Promise<void>((resolve, reject) => {
            const blobUrl = base64ToBlobUrl(
              chunkData.audioBase64,
              chunkData.mimeType || "audio/wav"
            );
            const audio = new Audio(blobUrl);
            configureAudioElementForPlayback(
              audio,
              this.currentVolume,
              this.currentMuted,
              opts.profile.speed
            );
            this.cleanupAudioNodes();
            this.activeBlobUrl = blobUrl;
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

            audio.onpause = () => {
              if (seq !== this.playSeq || audio.ended) return;
              this.stopMeters();
              this.activeStatusCallback?.("paused");
            };

            audio.onplay = () => {
              if (seq !== this.playSeq) return;
              this.activeStatusCallback?.("playing");
              this.startAnalyserLoop();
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
        const reason = err instanceof Error ? err.message : "Neural TTS unavailable.";
        opts.onWarning?.(
          `${reason} Falling back to local device voice (${opts.profile.name} may sound similar to other profiles on this device).`
        );
      }
    }

    if (seq !== this.playSeq) return;

    // Graceful Browser SpeechSynthesis Fallback with natural clause pacing & character pause gaps
    if ("speechSynthesis" in window) {
      const lang = normalizeSpeechLangTag(speechLang);
      const voices = await this.getLoadedBrowserVoices();
      if (seq !== this.playSeq) return;

      const picked = this.pickBrowserVoice(
        voices,
        lang,
        opts.profile.voiceType,
        opts.profile.name,
        { preferLocal: verySlowOrOffline || slowLink, voiceId: opts.profile.id }
      );
      if (picked.warning) {
        opts.onWarning?.(picked.warning);
      }

      // Build ordered Android/browser fallback attempts:
      // 1) Exact requested lang (e.g. mr-IN) with picked voice (or auto)
      // 2) Related script language (e.g. mr-IN -> hi-IN) — huge fix on Indian Android phones!
      // 3) Phonetic Devanagari->Latin via en-IN/en-US if device has ZERO matching OS voice packs
      const isDevanagariScript =
        lang.toLowerCase().startsWith("hi") ||
        lang.toLowerCase().startsWith("mr") ||
        /[\u0900-\u097F]/.test(cleaned);
      const isEnglishTarget = lang.toLowerCase().startsWith("en");
      // Strictly ONLY allow phonetic transliteration fallback for Devanagari (hi-IN/mr-IN)
      // when explicitly missing — NEVER silently speak Japanese/Korean/Chinese via English!
      const allowPhoneticFallback = isDevanagariScript && !isEnglishTarget;
      const relatedLangs = getRelatedFallbackLanguages(lang);
      const fallbackLangQueue: string[] = [...relatedLangs];
      let usedPhoneticFallback = false;
      let activeLang = picked.voice ? normalizeSpeechLangTag(picked.voice.lang) : lang;
      let activeVoice: SpeechSynthesisVoice | undefined = picked.voice;

      const hasExactOrRelatedVoice = voices.some((v) => {
        const vl = normalizeSpeechLangTag(v.lang).toLowerCase();
        const targetBase = lang.split("-")[0].toLowerCase();
        return (
          vl === lang.toLowerCase() ||
          vl.startsWith(`${targetBase}-`) ||
          vl === targetBase ||
          relatedLangs.some((r) => {
            const rb = r.split("-")[0].toLowerCase();
            return vl === r.toLowerCase() || vl.startsWith(`${rb}-`) || vl === rb;
          })
        );
      });

      let spokenSnippet = cleaned.slice(0, 1800);
      if (!hasExactOrRelatedVoice && !isEnglishTarget && !allowPhoneticFallback) {
        opts.onError?.(
          `No ${lang} voice is installed on this device. Install ${lang} in Android Settings → System → Languages → Text-to-speech, or configure a Neural API key (Gemini / OpenAI / ElevenLabs) for native ${lang} speech. (Refusing to read ${lang} with an English voice.)`
        );
        opts.onStatusChange?.("idle");
        opts.onDone?.();
        return;
      }

      if (!hasExactOrRelatedVoice && allowPhoneticFallback) {
        const enVoice = this.pickBrowserVoice(
          voices,
          "en-IN",
          opts.profile.voiceType,
          opts.profile.name,
          { voiceId: opts.profile.id }
        ).voice;
        spokenSnippet = (opts.phoneticFallback || transliterateDevanagariToLatin(spokenSnippet)).slice(0, 1800);
        activeLang = enVoice ? normalizeSpeechLangTag(enVoice.lang) : "en-IN";
        activeVoice = enVoice;
        usedPhoneticFallback = true;
        opts.onWarning?.(
          `No ${lang} voice installed on this device — speaking phonetic pronunciation via ${activeLang}. Install ${lang} in Android Text-to-speech settings or add a Neural TTS API key for native ${lang} audio.`
        );
      } else if (!picked.langMatched && !isEnglishTarget) {
        if (allowPhoneticFallback) {
          opts.onWarning?.(
            `This device has no native ${lang} voice pack installed — trying closest compatible voice (${activeLang}).`
          );
        } else {
          // Ensure we never bind an unrelated English voice to Japanese/Korean/etc.
          activeLang = lang;
          activeVoice = undefined;
        }
      }

      if (voices.length > 0) {
        let clauses = splitTextIntoNaturalClauses(spokenSnippet);
        const pauseMs = CHARACTER_CLAUSE_PAUSE_MS[opts.profile.id] ?? 150;

        this.synthSpeaking = true;
        this.synthPaused = false;
        opts.onProviderUsed?.(
          usedPhoneticFallback
            ? `browser-speech phonetic (${opts.profile.name} · ${lang} → ${activeLang})`
            : `browser-speech (${opts.profile.name} · ${activeLang})`
        );
        opts.onStatusChange?.("playing");
        this.startSpeechSynthCadenceLoop();

        let clauseIndex = 0;
        let charsSoFar = 0;
        let triedLocalVoiceFallback = Boolean(activeVoice?.localService);
        let triedDefaultEngineFallback = false;
        let triedNeutralProsodyFallback = false;
        const triedFallbackLangs = new Set<string>([activeLang.toLowerCase()]);

        // Compute unmistakably distinct character pitch & pace for browser-speech
        const userRate = Math.max(0.68, Math.min(1.45, opts.profile.speed));
        const userPitch = Math.max(0.6, Math.min(1.45, opts.profile.pitch));
        const sharedFemaleFallback =
          !picked.hasDistinctFemalePair && (opts.profile.id === "lyra" || opts.profile.id === "sera");
        let charRate = userRate;
        let charPitch = userPitch;

        if (opts.profile.id === "orion") {
          charPitch = picked.isGenderMatched
            ? Math.max(0.62, Math.min(0.84, userPitch))
            : Math.max(0.58, Math.min(0.72, userPitch * 0.72));
          charRate = Math.max(0.78, Math.min(0.95, userRate));
        } else if (opts.profile.id === "lyra") {
          charPitch = sharedFemaleFallback
            ? Math.max(0.86, Math.min(1.0, userPitch))
            : Math.max(0.82, Math.min(1.08, userPitch));
          charRate = Math.max(0.93, Math.min(1.12, userRate));
        } else if (opts.profile.id === "sera") {
          charPitch = sharedFemaleFallback
            ? Math.max(1.18, Math.min(1.36, userPitch))
            : Math.max(1.08, Math.min(1.38, userPitch));
          charRate = Math.max(0.82, Math.min(0.94, userRate));
        }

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
          utter.lang = activeLang;
          const baseRate = charRate;
          const basePitch = charPitch;
          utter.rate = baseRate;
          utter.pitch = clause.endsWith("?")
            ? Math.min(1.45, basePitch + 0.04)
            : clause.endsWith("...")
            ? Math.max(0.58, basePitch - 0.03)
            : basePitch;
          utter.volume = this.currentMuted ? 0 : this.currentVolume;
          if (activeVoice) utter.voice = activeVoice;

          const clauseStartChars = charsSoFar;
          utter.onstart = () => {
            this.speechSynthUnlocked = true;
          };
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
          utter.onerror = (ev) => {
            if (seq !== this.playSeq) return;
            if (this.synthWatchdogTimer !== null) {
              window.clearTimeout(this.synthWatchdogTimer);
              this.synthWatchdogTimer = null;
            }
            const errType = String((ev as SpeechSynthesisErrorEvent)?.error || "unknown");
            if (errType === "canceled" || errType === "interrupted") {
              this.synthSpeaking = false;
              this.synthPaused = false;
              this.stopMeters();
              this.activeStatusCallback?.("idle");
              const done = this.activeDoneCallback;
              this.activeDoneCallback = null;
              done?.();
              return;
            }
            // Retry 1: Try another installed local voice strictly within the current language
            if (!triedLocalVoiceFallback) {
              triedLocalVoiceFallback = true;
              const localAlt = this.pickBrowserVoice(
                voices,
                activeLang,
                opts.profile.voiceType,
                opts.profile.name,
                { localOnly: true, preferLocal: true, voiceId: opts.profile.id }
              );
              if (localAlt.langMatched && localAlt.voice && localAlt.voice !== activeVoice) {
                activeVoice = localAlt.voice;
                window.setTimeout(speakNextClause, 45);
                return;
              }
            }
            // Retry 2: Clear pinned voice and let OS TTS route strictly via utter.lang
            if (!triedDefaultEngineFallback && activeVoice) {
              triedDefaultEngineFallback = true;
              activeVoice = undefined;
              window.setTimeout(speakNextClause, 45);
              return;
            }
            // Retry 3: Android TTS sometimes rejects extreme pitch/rate (<0.75) on ja-JP/ko-KR — retry neutral 1.0/1.0
            if (!triedNeutralProsodyFallback && (Math.abs(charPitch - 1.0) > 0.08 || Math.abs(charRate - 1.0) > 0.08)) {
              triedNeutralProsodyFallback = true;
              charPitch = 1.0;
              charRate = 1.0;
              window.setTimeout(speakNextClause, 55);
              return;
            }
            // Retry 4: Switch to related script language (ONLY e.g. mr-IN -> hi-IN for Devanagari)
            while (fallbackLangQueue.length > 0) {
              const nextLang = fallbackLangQueue.shift()!;
              if (triedFallbackLangs.has(nextLang.toLowerCase())) continue;
              triedFallbackLangs.add(nextLang.toLowerCase());
              const nextPick = this.pickBrowserVoice(
                voices,
                nextLang,
                opts.profile.voiceType,
                opts.profile.name,
                { voiceId: opts.profile.id }
              );
              if (!nextPick.langMatched) continue;
              activeLang = nextPick.voice ? normalizeSpeechLangTag(nextPick.voice.lang) : nextLang;
              activeVoice = nextPick.voice;
              triedDefaultEngineFallback = false;
              opts.onWarning?.(
                `No working ${lang} voice on this device — switching to compatible ${activeLang} voice.`
              );
              opts.onProviderUsed?.(`browser-speech (${opts.profile.name} · ${activeLang})`);
              window.setTimeout(speakNextClause, 60);
              return;
            }
            // Retry 5: Phonetic Devanagari->Latin ONLY for Hindi/Marathi — NEVER for Japanese/Korean/Chinese!
            if (!usedPhoneticFallback && allowPhoneticFallback && !activeLang.toLowerCase().startsWith("en")) {
              usedPhoneticFallback = true;
              const enPick = this.pickBrowserVoice(
                voices,
                "en-IN",
                opts.profile.voiceType,
                opts.profile.name,
                { voiceId: opts.profile.id }
              );
              activeLang = enPick.voice ? normalizeSpeechLangTag(enPick.voice.lang) : "en-IN";
              activeVoice = enPick.voice;
              spokenSnippet = (opts.phoneticFallback || transliterateDevanagariToLatin(cleaned)).slice(0, 1800);
              clauses = splitTextIntoNaturalClauses(spokenSnippet);
              clauseIndex = 0;
              charsSoFar = 0;
              opts.onWarning?.(
                `Device lacked ${lang} speech data (${errType}) — speaking phonetic pronunciation via ${activeLang}. Install ${lang} in Android TTS settings or connect a Neural API key for native voice.`
              );
              opts.onProviderUsed?.(
                `browser-speech phonetic (${opts.profile.name} · ${lang} → ${activeLang})`
              );
              window.setTimeout(speakNextClause, 65);
              return;
            }
            // Honest error reporting — never blame autoplay and never fake Japanese/Korean with English!
            if (errType === "not-allowed") {
              this.emitNotice(
                `Tap screen or Speaker once to allow ${opts.profile.name} audio.`,
                opts.onWarning
              );
            } else {
              const msg = `No playable native ${lang} voice on this device (${errType}). Install ${lang} voice data in Android Settings → System → Languages → Text-to-speech, or configure a Gemini / OpenAI / ElevenLabs API key for real neural ${lang} voices.`;
              opts.onError?.(msg);
            }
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

          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
          window.speechSynthesis.speak(utter);
        };

        // Brief delay prevents Android Chromium's cancel()->speak() silent drop race
        window.setTimeout(speakNextClause, 55);
        return;
      }
    }

    // Real native Android TextToSpeech bridge (fixes silent/0-voice Android WebView)
    if (isNativeAndroidTtsAvailable()) {
      const targetLang = normalizeSpeechLangTag(speechLang);
      const started = await this.speakViaNativeBridge(seq, cleaned, targetLang, opts);
      if (started) return;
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

  private async speakViaNativeBridge(
    seq: number,
    text: string,
    langTag: string,
    opts: PlayOptions
  ): Promise<boolean> {
    if (this.nativeTtsUnsub) {
      this.nativeTtsUnsub();
      this.nativeTtsUnsub = null;
    }
    this.nativeTtsActive = true;
    this.nativeTtsPaused = false;

    const finish = (errored?: string) => {
      if (seq !== this.playSeq) return;
      if (this.nativeTtsUnsub) {
        this.nativeTtsUnsub();
        this.nativeTtsUnsub = null;
      }
      this.nativeTtsActive = false;
      this.nativeTtsPaused = false;
      this.stopMeters();
      if (errored) {
        opts.onError?.(errored);
      } else {
        this.activeProgressCallback?.({
          ratio: 1,
          spokenCharIndex: text.length,
          textLength: text.length,
        });
      }
      this.activeStatusCallback?.("idle");
      const done = this.activeDoneCallback;
      this.activeDoneCallback = null;
      done?.();
    };

    this.nativeTtsUnsub = subscribeNativeVoiceEvents((ev) => {
      if (seq !== this.playSeq) return;
      if (ev.type === "tts_start") {
        this.activeStatusCallback?.("playing");
        opts.onProviderUsed?.(`android-native-tts (${opts.profile.name} · ${langTag})`);
      } else if (ev.type === "tts_lang_fallback") {
        opts.onWarning?.(
          `Android TTS lacked ${ev.requested || langTag} voice data — speaking via ${ev.used || "default"}.`
        );
      } else if (ev.type === "tts_paused") {
        this.nativeTtsPaused = true;
        this.activeStatusCallback?.("paused");
      } else if (ev.type === "tts_done" || ev.type === "tts_stopped" || ev.type === "tts_interrupted") {
        finish();
      } else if (ev.type === "tts_error" || ev.type === "tts_unavailable") {
        finish(`Android native TTS error (${ev.error || ev.reason || "unavailable"}).`);
      }
    });

    const ok = speakViaNativeAndroidTts({
      text: text.slice(0, 3900),
      langTag,
      rate: Math.max(0.65, Math.min(1.6, opts.profile.speed)),
      pitch: Math.max(0.65, Math.min(1.45, opts.profile.pitch)),
      volume: this.currentMuted ? 0 : Math.max(0, Math.min(1, this.currentVolume)),
    });

    if (!ok) {
      if (this.nativeTtsUnsub) {
        this.nativeTtsUnsub();
        this.nativeTtsUnsub = null;
      }
      this.nativeTtsActive = false;
      this.nativeTtsPaused = false;
      return false;
    }
    this.activeStatusCallback?.("playing");
    opts.onProviderUsed?.(`android-native-tts (${opts.profile.name} · ${langTag})`);
    return true;
  }

  public async playAuthorizedRecording(opts: {
    url: string;
    volume?: number;
    muted?: boolean;
    playbackRate?: number;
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
      configureAudioElementForPlayback(
        audio,
        this.currentVolume,
        this.currentMuted,
        typeof opts.playbackRate === "number" && Number.isFinite(opts.playbackRate)
          ? opts.playbackRate
          : 1
      );
      this.cleanupAudioNodes();
      this.audioEl = audio;

      await this.attachAnalyser(audio, opts.voiceIdentity ?? "lyra");
      if (seq !== this.playSeq) {
        cleanupObjectUrl();
        return;
      }

      audio.onpause = () => {
        if (seq !== this.playSeq || audio.ended) return;
        this.stopMeters();
        this.activeStatusCallback?.("paused");
      };

      audio.onplay = () => {
        if (seq !== this.playSeq) return;
        this.activeStatusCallback?.("playing");
        this.startAnalyserLoop();
      };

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
