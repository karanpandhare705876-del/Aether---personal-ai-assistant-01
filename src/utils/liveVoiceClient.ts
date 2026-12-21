import type { ConversationStyle, VoiceIdentityId } from "../types/aether";

// Single-owner microphone session guard so two components never capture overlapping mic streams.
let activeMicOwnerId: string | null = null;

export function claimMicOwner(ownerId: string): boolean {
  if (activeMicOwnerId && activeMicOwnerId !== ownerId) {
    return false;
  }
  activeMicOwnerId = ownerId;
  return true;
}

export function releaseMicOwner(ownerId: string): void {
  if (activeMicOwnerId === ownerId) {
    activeMicOwnerId = null;
  }
}

export interface EchoCancelledMicOptions {
  echoCancellation?: boolean;
  noiseSuppression?: boolean;
  autoGainControl?: boolean;
  sampleRate?: number;
}

export async function requestEchoCancelledMicStream(
  opts: EchoCancelledMicOptions = {}
): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone capture is unavailable in this browser.");
  }
  return navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: opts.echoCancellation !== false,
      noiseSuppression: opts.noiseSuppression !== false,
      autoGainControl: opts.autoGainControl !== false,
      channelCount: 1,
      sampleRate: opts.sampleRate ?? 16000,
    },
  });
}

export function pcmFloat32ToInt16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function downsampleTo16k(input: Float32Array, inputSampleRate: number): Float32Array {
  if (inputSampleRate === 16000) return input;
  const ratio = inputSampleRate / 16000;
  const outputLength = Math.floor(input.length / ratio);
  const result = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count += 1;
    }
    result[i] = count > 0 ? sum / count : input[start] ?? 0;
  }
  return result;
}

/**
 * Adaptive Voice Activity Detector with rolling noise-floor tracking and hang-time
 * turn detection (automatically lengthens pause window when a phrase looks incomplete).
 */
export class AdaptiveVad {
  private noiseFloor = 0.012;
  private speaking = false;
  private lastSpeechAt = 0;
  private lastOnsetAt = 0;
  private hangTimeMs: number;
  private onsetThresholdMultiplier: number;

  constructor(options?: { hangTimeMs?: number; onsetThresholdMultiplier?: number }) {
    this.hangTimeMs = options?.hangTimeMs ?? 650;
    this.onsetThresholdMultiplier = options?.onsetThresholdMultiplier ?? 2.8;
  }

  public setHangTimeMs(ms: number): void {
    this.hangTimeMs = Math.max(350, Math.min(2200, ms));
  }

  public processRms(
    rms: number,
    nowMs: number = Date.now(),
    aiIsSpeaking = false
  ): {
    isSpeaking: boolean;
    speechStarted: boolean;
    turnEnded: boolean;
    bargeIn: boolean;
    normalizedLevel: number;
  } {
    // Slowly track ambient noise floor when user is not speaking
    if (!this.speaking) {
      this.noiseFloor = this.noiseFloor * 0.96 + Math.min(rms, 0.08) * 0.04;
    }
    const baseThreshold = Math.max(
      0.018,
      Math.min(0.14, this.noiseFloor * this.onsetThresholdMultiplier)
    );
    const effectiveThreshold = aiIsSpeaking ? baseThreshold * 1.65 : baseThreshold;
    const above = rms >= effectiveThreshold;

    let speechStarted = false;
    let turnEnded = false;
    let bargeIn = false;

    if (above) {
      this.lastSpeechAt = nowMs;
      if (!this.speaking) {
        this.speaking = true;
        this.lastOnsetAt = nowMs;
        speechStarted = true;
        if (aiIsSpeaking) {
          bargeIn = true;
        }
      }
    } else if (this.speaking && nowMs - this.lastSpeechAt >= this.hangTimeMs) {
      this.speaking = false;
      turnEnded = nowMs - this.lastOnsetAt >= 200;
    }

    const normalizedLevel = Math.max(0, Math.min(1, rms / 0.2));
    return {
      isSpeaking: this.speaking,
      speechStarted,
      turnEnded,
      bargeIn,
      normalizedLevel,
    };
  }

  public reset(): void {
    this.speaking = false;
    this.lastSpeechAt = 0;
    this.lastOnsetAt = 0;
  }
}

/**
 * Dedicated 24kHz gapless raw L16 PCM AudioContext scheduler for Gemini Live
 * and Streaming Neural TTS (/api/tts/stream).
 */
export class Pcm24kStreamPlayer {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private nextStartTime = 0;
  private scheduledSources = new Set<AudioBufferSourceNode>();
  private volume = 1;
  private muted = false;
  private onAmp?: (amp: number) => void;
  private ampTimer: number | null = null;
  private currentAmp = 0;
  private paused = false;
  private pausedAtCtxTime = 0;
  private pausedDurationMs = 0;
  private streamStartCtxTime: number | null = null;
  private scheduledDurationSec = 0;

  constructor(opts?: { volume?: number; muted?: boolean; onAmplitude?: (amp: number) => void }) {
    if (typeof opts?.volume === "number") this.volume = opts.volume;
    if (typeof opts?.muted === "boolean") this.muted = opts.muted;
    this.onAmp = opts?.onAmplitude;
  }

  public setAmplitudeCallback(cb?: (amp: number) => void): void {
    this.onAmp = cb;
  }

  public updateGain(volume: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.015);
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx || this.ctx.state === "closed") {
      try {
        this.ctx = new AudioCtx({ sampleRate: 24000 });
      } catch {
        this.ctx = new AudioCtx();
      }
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.muted ? 0 : this.volume;
      this.gainNode.connect(this.ctx.destination);
      this.nextStartTime = this.ctx.currentTime;
    }
    if (!this.paused && this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }
      const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Ignore unlock failures on restricted browsers
    }
  }

  public isContextRunning(): boolean {
    return Boolean(this.ctx && this.ctx.state === "running");
  }

  public enqueuePcmBase64(pcmBase64: string, sampleRate = 24000): boolean {
    const ctx = this.ensureContext();
    if (!ctx || !this.gainNode) return false;
    try {
      const binary = atob(pcmBase64);
      const len = binary.length;
      if (len < 2) return false;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const samples = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
      if (samples.length === 0) return false;

      const audioBuffer = ctx.createBuffer(1, samples.length, sampleRate);
      const channel = audioBuffer.getChannelData(0);
      let sumSq = 0;
      for (let i = 0; i < samples.length; i++) {
        const v = samples[i] / 32768;
        channel[i] = v;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / samples.length);
      this.currentAmp = Math.min(1, rms * 4.2);

      const src = ctx.createBufferSource();
      src.buffer = audioBuffer;
      src.connect(this.gainNode);

      const startAt = Math.max(ctx.currentTime + 0.015, this.nextStartTime);
      if (this.streamStartCtxTime === null) {
        this.streamStartCtxTime = startAt;
      }
      src.start(startAt);
      this.nextStartTime = startAt + audioBuffer.duration;
      this.scheduledDurationSec += audioBuffer.duration;
      this.scheduledSources.add(src);
      src.onended = () => {
        this.scheduledSources.delete(src);
        if (this.scheduledSources.size === 0) {
          this.currentAmp = 0;
          this.onAmp?.(0);
        }
      };

      if (this.ampTimer === null && this.onAmp) {
        this.ampTimer = window.setInterval(() => {
          if (this.scheduledSources.size === 0) {
            if (this.ampTimer !== null) {
              window.clearInterval(this.ampTimer);
              this.ampTimer = null;
            }
            this.onAmp?.(0);
            return;
          }
          if (this.paused) {
            this.onAmp?.(0);
            return;
          }
          this.onAmp?.(this.muted ? 0 : this.currentAmp);
        }, 65);
      }
      return true;
    } catch {
      return false;
    }
  }

  public isPlaying(): boolean {
    return this.scheduledSources.size > 0;
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public pause(): boolean {
    if (!this.ctx || this.paused || this.scheduledSources.size === 0) return false;
    this.paused = true;
    this.pausedAtCtxTime = this.ctx.currentTime;
    void this.ctx.suspend().catch(() => {});
    this.onAmp?.(0);
    return true;
  }

  public resume(): boolean {
    if (!this.ctx || !this.paused) return false;
    this.paused = false;
    if (this.pausedAtCtxTime > 0) {
      this.pausedDurationMs += Math.max(0, Math.round((this.ctx.currentTime - this.pausedAtCtxTime) * 1000));
      this.pausedAtCtxTime = 0;
    }
    void this.ctx.resume().catch(() => {});
    return true;
  }

  public elapsedMs(): number {
    if (!this.ctx || this.streamStartCtxTime === null) return 0;
    const nowTime = this.paused && this.pausedAtCtxTime > 0 ? this.pausedAtCtxTime : this.ctx.currentTime;
    return Math.max(0, Math.round((nowTime - this.streamStartCtxTime) * 1000) - this.pausedDurationMs);
  }

  public totalScheduledMs(): number {
    return Math.max(0, Math.round(this.scheduledDurationSec * 1000));
  }

  public remainingMs(): number {
    if (!this.ctx) return 0;
    const refTime = this.paused && this.pausedAtCtxTime > 0 ? this.pausedAtCtxTime : this.ctx.currentTime;
    return Math.max(0, Math.round((this.nextStartTime - refTime) * 1000));
  }

  public stopAndClear(): void {
    if (this.ampTimer !== null) {
      window.clearInterval(this.ampTimer);
      this.ampTimer = null;
    }
    for (const src of this.scheduledSources) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.scheduledSources.clear();
    this.paused = false;
    this.pausedAtCtxTime = 0;
    this.pausedDurationMs = 0;
    this.streamStartCtxTime = null;
    this.scheduledDurationSec = 0;
    if (this.ctx) {
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => {});
      }
      this.nextStartTime = this.ctx.currentTime;
    }
    this.currentAmp = 0;
    this.onAmp?.(0);
  }

  public dispose(): void {
    this.stopAndClear();
    if (this.gainNode) {
      try {
        this.gainNode.disconnect();
      } catch {
        // Ignore
      }
      this.gainNode = null;
    }
    if (this.ctx && this.ctx.state !== "closed") {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
  }
}

export interface LiveVoiceToolCall {
  callId: string;
  action: string;
  query: string;
  requiresConfirmation?: boolean;
}

export interface LiveVoiceSessionCallbacks {
  onStatus?: (status: "connecting" | "live" | "reconnecting" | "fallback" | "closed", detail?: string) => void;
  onUnavailable?: (reason: string) => void;
  onInputTranscript?: (text: string, isFinal: boolean) => void;
  onOutputTranscript?: (text: string, isFinal: boolean) => void;
  onAudioAmplitude?: (amp: number) => void;
  onMicAmplitude?: (amp: number) => void;
  onInterrupted?: () => void;
  onTurnComplete?: () => void;
  onToolCall?: (call: LiveVoiceToolCall) => void;
  onError?: (reason: string) => void;
}

export interface LiveVoiceSessionConfig {
  mode?: "conversation" | "transcribe";
  voiceIdentity: VoiceIdentityId;
  language?: string;
  conversationStyle?: ConversationStyle;
  historySummary?: string;
  echoCancellation?: boolean;
  noiseSuppression?: boolean;
  bargeInEnabled?: boolean;
  volume?: number;
  muted?: boolean;
}

/**
 * Bidirectional WebSocket client for /ws/live-voice (Gemini 4 Live & Gemini 3.5 Transcribe Live)
 * with single-owner mic capture, 16kHz PCM upload, 24kHz gapless playback, adaptive VAD barge-in,
 * exponential-backoff reconnect, and clean fallback signal when server keys aren't configured.
 */
export class LiveVoiceSessionClient {
  private ws: WebSocket | null = null;
  private micStream: MediaStream | null = null;
  private inputCtx: AudioContext | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private pcmPlayer: Pcm24kStreamPlayer;
  private vad = new AdaptiveVad();
  private config: LiveVoiceSessionConfig | null = null;
  private callbacks: LiveVoiceSessionCallbacks = {};
  private manualStop = false;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private readonly ownerId = "live-voice-ws-client";

  constructor() {
    this.pcmPlayer = new Pcm24kStreamPlayer();
  }

  public isActive(): boolean {
    return Boolean(this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING));
  }

  public isAiSpeaking(): boolean {
    return this.pcmPlayer.isPlaying();
  }

  public updateGain(volume: number, muted: boolean): void {
    this.pcmPlayer.updateGain(volume, muted);
  }

  public switchVoice(voiceIdentity: VoiceIdentityId, conversationStyle?: ConversationStyle, language?: string): void {
    if (this.config) {
      this.config.voiceIdentity = voiceIdentity;
      if (conversationStyle) this.config.conversationStyle = conversationStyle;
      if (language) this.config.language = language;
    }
    this.sendJson({
      type: "switch_voice",
      voiceIdentity,
      conversationStyle,
      language,
    });
  }

  public sendTextTurn(text: string): void {
    if (!text.trim()) return;
    this.sendJson({ type: "text", text: text.trim() });
  }

  public interruptPlayback(): void {
    this.pcmPlayer.stopAndClear();
    this.callbacks.onInterrupted?.();
  }

  private sendJson(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(payload));
      } catch {
        // Ignore closed socket
      }
    }
  }

  private buildWsUrl(mode: "conversation" | "transcribe", voice: string, lang: string): string {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const params = new URLSearchParams({ mode, voice, lang });
    return `${protocol}//${window.location.host}/ws/live-voice?${params.toString()}`;
  }

  public async start(
    config: LiveVoiceSessionConfig,
    callbacks: LiveVoiceSessionCallbacks
  ): Promise<boolean> {
    this.stop();
    this.manualStop = false;
    this.reconnectAttempts = 0;
    this.config = { ...config };
    this.callbacks = callbacks;
    this.pcmPlayer.updateGain(config.volume ?? 1, Boolean(config.muted));
    this.pcmPlayer.setAmplitudeCallback(callbacks.onAudioAmplitude);

    return this.connectSocket();
  }

  private async connectSocket(): Promise<boolean> {
    if (!this.config || this.manualStop) return false;
    const cfg = this.config;
    const mode = cfg.mode ?? "conversation";
    const url = this.buildWsUrl(mode, cfg.voiceIdentity, cfg.language ?? "auto");

    this.callbacks.onStatus?.(this.reconnectAttempts > 0 ? "reconnecting" : "connecting");

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (!settled) {
          settled = true;
          resolve(ok);
        }
      };

      const ws = new WebSocket(url);
      this.ws = ws;

      const handshakeTimer = window.setTimeout(() => {
        if (!settled) {
          this.callbacks.onUnavailable?.("Live voice server handshake timed out.");
          this.callbacks.onStatus?.("fallback", "Handshaking timed out — using continuous local voice.");
          this.stopSocketOnly();
          finish(false);
        }
      }, 6500);

      ws.onopen = () => {
        if (this.manualStop) {
          ws.close();
          window.clearTimeout(handshakeTimer);
          finish(false);
          return;
        }
        this.sendJson({
          type: "setup",
          mode,
          voiceIdentity: cfg.voiceIdentity,
          language: cfg.language ?? "auto",
          conversationStyle: cfg.conversationStyle ?? "natural",
          historySummary: cfg.historySummary,
        });
      };

      ws.onmessage = async (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = String(msg.type || "");

        if (type === "ready") {
          window.clearTimeout(handshakeTimer);
          this.reconnectAttempts = 0;
          const startedMic = await this.startMicCapture();
          if (!startedMic) {
            this.callbacks.onError?.("Microphone access unavailable or busy.");
          }
          this.callbacks.onStatus?.("live", mode === "transcribe" ? "Gemini 3.5 Live STT" : "Gemini 4 Live");
          finish(true);
          return;
        }

        if (type === "unavailable") {
          window.clearTimeout(handshakeTimer);
          const reason = String(msg.reason || "Live cloud voice unavailable.");
          this.callbacks.onStatus?.("fallback", reason);
          this.callbacks.onUnavailable?.(reason);
          this.stop();
          finish(false);
          return;
        }

        if (type === "audio" && typeof msg.audio === "string") {
          const sampleRate = typeof msg.sampleRate === "number" ? msg.sampleRate : 24000;
          this.pcmPlayer.enqueuePcmBase64(msg.audio, sampleRate);
          return;
        }

        if (type === "input_transcript" && typeof msg.text === "string") {
          this.callbacks.onInputTranscript?.(msg.text, Boolean(msg.isFinal));
          return;
        }

        if (type === "output_transcript" && typeof msg.text === "string") {
          this.callbacks.onOutputTranscript?.(msg.text, Boolean(msg.isFinal));
          return;
        }

        if (type === "interrupted") {
          this.pcmPlayer.stopAndClear();
          this.callbacks.onInterrupted?.();
          return;
        }

        if (type === "turn_complete") {
          this.callbacks.onTurnComplete?.();
          return;
        }

        if (type === "tool_call" && typeof msg.action === "string") {
          this.callbacks.onToolCall?.({
            callId: String(msg.callId || ""),
            action: msg.action,
            query: String(msg.query || ""),
            requiresConfirmation: Boolean(msg.requiresConfirmation),
          });
          return;
        }

        if (type === "error") {
          this.callbacks.onError?.(String(msg.reason || "Live voice error."));
        }
      };

      ws.onerror = () => {
        if (!settled) {
          window.clearTimeout(handshakeTimer);
          this.callbacks.onStatus?.("fallback", "Live voice WebSocket unreachable — using local browser voice.");
          this.callbacks.onUnavailable?.("Live voice WebSocket unreachable.");
          finish(false);
        }
      };

      ws.onclose = () => {
        window.clearTimeout(handshakeTimer);
        if (this.ws === ws) this.ws = null;
        if (!settled) {
          finish(false);
          return;
        }
        if (!this.manualStop && this.config && this.reconnectAttempts < 3) {
          this.reconnectAttempts += 1;
          const delayMs = Math.min(4000, 600 * Math.pow(2, this.reconnectAttempts - 1));
          this.callbacks.onStatus?.("reconnecting", `Reconnecting (${this.reconnectAttempts}/3)...`);
          this.reconnectTimer = window.setTimeout(() => {
            this.reconnectTimer = null;
            void this.connectSocket();
          }, delayMs);
        } else if (!this.manualStop) {
          this.stopMicCapture();
          this.callbacks.onStatus?.("fallback", "Connection dropped — switched to local continuous voice.");
          this.callbacks.onUnavailable?.("Live voice disconnected after retries.");
        }
      };
    });
  }

  private async startMicCapture(): Promise<boolean> {
    if (this.micStream) return true;
    if (!claimMicOwner(this.ownerId)) {
      return false;
    }
    try {
      const stream = await requestEchoCancelledMicStream({
        echoCancellation: this.config?.echoCancellation !== false,
        noiseSuppression: this.config?.noiseSuppression !== false,
        autoGainControl: true,
        sampleRate: 16000,
      });
      if (this.manualStop) {
        stream.getTracks().forEach((t) => t.stop());
        releaseMicOwner(this.ownerId);
        return false;
      }
      this.micStream = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return false;
      const ctx = new AudioCtx({ sampleRate: 16000 });
      this.inputCtx = ctx;
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(2048, 1, 1);
      this.sourceNode = source;
      this.processorNode = processor;

      processor.onaudioprocess = (ev) => {
        if (this.manualStop || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        const raw = ev.inputBuffer.getChannelData(0);
        let sumSq = 0;
        for (let i = 0; i < raw.length; i++) {
          sumSq += raw[i] * raw[i];
        }
        const rms = Math.sqrt(sumSq / raw.length);
        const vadRes = this.vad.processRms(rms, Date.now(), this.pcmPlayer.isPlaying());
        this.callbacks.onMicAmplitude?.(vadRes.normalizedLevel);

        if (vadRes.bargeIn && this.config?.bargeInEnabled !== false) {
          this.pcmPlayer.stopAndClear();
          this.callbacks.onInterrupted?.();
        }

        const pcm16k = downsampleTo16k(raw, ctx.sampleRate);
        this.sendJson({
          type: "audio",
          audio: pcmFloat32ToInt16Base64(pcm16k),
        });
      };

      source.connect(processor);
      processor.connect(ctx.destination);
      return true;
    } catch {
      releaseMicOwner(this.ownerId);
      return false;
    }
  }

  private stopMicCapture(): void {
    if (this.processorNode) {
      try {
        this.processorNode.onaudioprocess = null;
        this.processorNode.disconnect();
      } catch {
        // Ignore
      }
      this.processorNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore
      }
      this.sourceNode = null;
    }
    if (this.inputCtx && this.inputCtx.state !== "closed") {
      void this.inputCtx.close().catch(() => {});
    }
    this.inputCtx = null;
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    this.vad.reset();
    releaseMicOwner(this.ownerId);
    this.callbacks.onMicAmplitude?.(0);
  }

  private stopSocketOnly(): void {
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "stop" }));
        }
        ws.close();
      } catch {
        // Ignore
      }
    }
  }

  public stop(): void {
    this.manualStop = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopSocketOnly();
    this.stopMicCapture();
    this.pcmPlayer.stopAndClear();
    this.callbacks.onStatus?.("closed");
  }
}
