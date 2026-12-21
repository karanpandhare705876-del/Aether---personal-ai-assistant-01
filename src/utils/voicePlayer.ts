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
  private ttsChunkCache = new Map<
    string,
    {
      audioBase64: string;
      mimeType: string;
      providerUsed?: string;
      voiceModelTier?: string;
    }
  >();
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
  }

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

  private setCloudCooldown(durationMs: number): void {
    const next = Date.now() + durationMs;
    if (next <= this.cloudTtsCooldownUntil) return;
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
      this.audioEl.src = "";
      this.audioEl = null;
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
      this.streamActive ||
      this.synthSpeaking ||
      this.formantPlaying ||
      this.pcmStreamPlayer.isPlaying() ||
      Boolean(this.audioEl && !this.audioEl.paused && !this.audioEl.ended)
    );
  }

  public pause() {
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

    const targetLang = lang.toLowerCase();
    const baseLang = targetLang.split("-")[0];

    // Match voices for the requested language first.
    // For Marathi (mr), allow Hindi (hi) Devanagari voices if no dedicated mr voice is installed.
    let langPool = pool.filter((v) => v.lang.toLowerCase().startsWith(baseLang));
    if (langPool.length === 0 && baseLang === "mr") {
      langPool = pool.filter((v) => v.lang.toLowerCase().startsWith("hi"));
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
      const vLang = v.lang.toLowerCase();
      if (vLang === targetLang) s += 44;
      else if (vLang.startsWith(baseLang)) s += 28;
      else if (baseLang === "mr" && vLang.startsWith("hi")) s += 20;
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
    this.playStartedAtMs = Date.now();
    this.activeDoneCallback = opts.onDone ?? null;
    this.activeStatusCallback = opts.onStatusChange ?? null;
    this.activeAmpCallback = opts.onAmplitude ?? null;
    this.activeProgressCallback = opts.onProgress ?? null;

    opts.onStatusChange?.("loading");

    const speechLang = detectClientSpeechLanguage(cleaned, opts.profile.language);
    const verySlowOrOffline = isVerySlowOrOfflineNetwork();
    const slowLink = isSlowNetwork();
    const skipCloudBecauseNetwork = opts.provider === "auto" && verySlowOrOffline;
    const skipCloudBecauseCooldown =
      opts.provider === "auto" && Date.now() < this.cloudTtsCooldownUntil;
    const skipCloudAuto = skipCloudBecauseNetwork || skipCloudBecauseCooldown;
    if (skipCloudBecauseNetwork) {
      this.emitNotice(
        `Low/offline network — speaking ${opts.profile.name} via offline voice.`,
        opts.onWarning
      );
    } else if (skipCloudBecauseCooldown) {
      this.emitNotice(
        `Cloud TTS paused — speaking ${opts.profile.name} via local voice.`,
        opts.onWarning
      );
    }

    // Low-latency PCM streaming TTS path (/api/tts/stream) with slow-network 16kHz mode, adaptive buffering & retry
    if (
      !skipCloudAuto &&
      opts.streamingTts !== false &&
      (opts.provider === "auto" || opts.provider === "gemini-tts")
    ) {
      const targetQuality = slowLink ? "low" : "auto";
      const minPrebufferChunks = slowLink ? 2 : 1;
      const maxAttempts = 1;
      const streamCacheKey = [
        opts.profile.id,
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

          const streamTimeoutMs = slowLink ? 8000 : 11500;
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

    // Progressive chunked server neural TTS with lookahead prefetch, LRU cache & AbortController barge-in
    const skipChunkedBecauseCooldown =
      opts.provider === "auto" &&
      (verySlowOrOffline || Date.now() < this.cloudTtsCooldownUntil);
    if (opts.provider !== "browser-speech" && !skipChunkedBecauseCooldown) {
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
        const chunkCacheKey = [
          opts.profile.id,
          opts.provider,
          speechLang,
          opts.profile.emotion,
          opts.profile.speed.toFixed(2),
          opts.profile.pitch.toFixed(2),
          opts.profile.customElevenLabsVoiceId || "",
          chunkText,
        ].join("|");
        const cached = this.getFromLru(this.ttsChunkCache, chunkCacheKey);
        if (cached) {
          return cached;
        }
        const chunkTimeoutMs = slowLink ? 9500 : 13000;
        const chunkTimeout = window.setTimeout(() => {
          if (this.ttsAbortCtrl === abortCtrl) {
            this.setCloudCooldown(45_000);
            abortCtrl.abort();
          }
        }, chunkTimeoutMs);
        let resp: Response;
        try {
          resp = await fetch(apiUrl("/api/tts"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: abortCtrl.signal,
            body: JSON.stringify({
              text: chunkText,
              voiceIdentity: opts.profile.id,
              provider: opts.provider,
              language: speechLang,
              emotion: opts.profile.emotion,
              speed: opts.profile.speed,
              pitch: opts.profile.pitch,
              customElevenLabsVoiceId: opts.profile.customElevenLabsVoiceId,
            }),
          });
        } finally {
          window.clearTimeout(chunkTimeout);
        }
        if (!resp.ok) {
          const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
          const errMsg = errJson.error || `Selected provider unavailable (${resp.status}).`;
          if (resp.status === 429 || /429|rate limit|quota/i.test(errMsg)) {
            this.setCloudCooldown(180_000);
          }
          throw new Error(errMsg);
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
        const result: ChunkTtsResult = {
          audioBase64: data.audioBase64,
          mimeType: data.mimeType || "audio/wav",
          providerUsed: data.providerUsed,
          voiceModelTier: data.voiceModelTier,
        };
        if (data.audioBase64.length <= 450_000) {
          this.setInLru(this.ttsChunkCache, chunkCacheKey, result, 16);
        }
        return result;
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
      const lang = speechLang;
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

      if (voices.length > 0) {
        const spokenSnippet = cleaned.slice(0, 1800);
        const clauses = splitTextIntoNaturalClauses(spokenSnippet);
        const pauseMs = CHARACTER_CLAUSE_PAUSE_MS[opts.profile.id] ?? 150;

        this.synthSpeaking = true;
        this.synthPaused = false;
        opts.onProviderUsed?.(`browser-speech (${opts.profile.name} · ${lang})`);
        opts.onStatusChange?.("playing");
        this.startSpeechSynthCadenceLoop();

        let clauseIndex = 0;
        let charsSoFar = 0;
        let activeVoice: SpeechSynthesisVoice | undefined = picked.voice;
        let triedLocalVoiceFallback = Boolean(picked.voice?.localService);
        let triedDefaultEngineFallback = false;

        // Compute unmistakably distinct character pitch & pace for browser-speech
        // (especially crucial on Android phones where hi-IN/ja-JP expose a single shared OS voice).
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
          utter.lang = lang;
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
            const errType = (ev as SpeechSynthesisErrorEvent)?.error;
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
            if (!triedLocalVoiceFallback) {
              triedLocalVoiceFallback = true;
              const localAlt = this.pickBrowserVoice(
                voices,
                lang,
                opts.profile.voiceType,
                opts.profile.name,
                { localOnly: true, preferLocal: true, voiceId: opts.profile.id }
              ).voice;
              if (localAlt && localAlt !== activeVoice) {
                activeVoice = localAlt;
                speakNextClause();
                return;
              }
            }
            if (!triedDefaultEngineFallback) {
              triedDefaultEngineFallback = true;
              activeVoice = undefined;
              speakNextClause();
              return;
            }
            this.emitNotice(
              `Tap screen or Speaker once to allow ${opts.profile.name} audio.`,
              opts.onWarning
            );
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
