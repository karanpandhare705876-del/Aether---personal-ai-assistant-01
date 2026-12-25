import type { AetherAndroidBridgeApi } from "./mobileAutomation";

export interface NativeVoiceEvent {
  type:
    | "stt_ready"
    | "stt_speech_start"
    | "stt_rms"
    | "stt_speech_end"
    | "stt_partial"
    | "stt_final"
    | "stt_error"
    | "stt_interrupted"
    | "stt_end"
    | "tts_ready"
    | "tts_start"
    | "tts_done"
    | "tts_paused"
    | "tts_stopped"
    | "tts_interrupted"
    | "tts_lang_fallback"
    | "tts_error"
    | "tts_unavailable";
  transcript?: string;
  error?: string;
  reason?: string;
  level?: number;
  requested?: string;
  used?: string;
  utteranceId?: string;
}

type NativeEventListener = (event: NativeVoiceEvent) => void;

const listeners = new Set<NativeEventListener>();

function ensureGlobalDispatcher(): void {
  if (typeof window === "undefined") return;
  const win = window as unknown as {
    __aetherNativeVoiceEvent?: (event: NativeVoiceEvent) => void;
  };
  if (typeof win.__aetherNativeVoiceEvent !== "function") {
    win.__aetherNativeVoiceEvent = (event: NativeVoiceEvent) => {
      if (!event || typeof event.type !== "string") return;
      for (const listener of listeners) {
        try {
          listener(event);
        } catch {
          // Isolate listener errors
        }
      }
    };
  }
}

export function subscribeNativeVoiceEvents(listener: NativeEventListener): () => void {
  ensureGlobalDispatcher();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getRawBridge(): AetherAndroidBridgeApi | null {
  if (typeof window === "undefined") return null;
  const b = window.AetherAndroid;
  return b && typeof b === "object" ? b : null;
}

export function isNativeAndroidSttAvailable(): boolean {
  const b = getRawBridge();
  if (!b || typeof b.startListening !== "function") return false;
  if (typeof b.isSpeechRecognitionAvailable === "function") {
    try {
      return Boolean(b.isSpeechRecognitionAvailable());
    } catch {
      return true;
    }
  }
  return true;
}

export function isNativeAndroidTtsAvailable(): boolean {
  const b = getRawBridge();
  return Boolean(b && (typeof b.speakWithOptions === "function" || typeof b.speak === "function"));
}

export interface NativeRecognitionHandle {
  stop: () => void;
  cancel: () => void;
}

export function startNativeAndroidRecognition(opts: {
  lang: string;
  onReady?: () => void;
  onPartial?: (text: string) => void;
  onFinal?: (text: string) => void;
  onRms?: (level: number) => void;
  onError?: (code: string) => void;
  onEnd?: () => void;
}): NativeRecognitionHandle | null {
  const bridge = getRawBridge();
  if (!bridge || typeof bridge.startListening !== "function") return null;

  let closed = false;
  const unsub = subscribeNativeVoiceEvents((ev) => {
    if (closed) return;
    switch (ev.type) {
      case "stt_ready":
        opts.onReady?.();
        break;
      case "stt_partial":
        if (ev.transcript) opts.onPartial?.(ev.transcript);
        break;
      case "stt_final":
        if (ev.transcript) opts.onFinal?.(ev.transcript);
        break;
      case "stt_rms":
        if (typeof ev.level === "number") opts.onRms?.(ev.level);
        break;
      case "stt_error":
        opts.onError?.(ev.error || "unknown");
        break;
      case "stt_interrupted":
        opts.onError?.(ev.reason || "interrupted");
        cleanup();
        opts.onEnd?.();
        break;
      case "stt_end":
        cleanup();
        opts.onEnd?.();
        break;
      default:
        break;
    }
  });

  const cleanup = () => {
    if (closed) return;
    closed = true;
    unsub();
  };

  try {
    const started = bridge.startListening(opts.lang || "en-IN");
    if (!started) {
      cleanup();
      return null;
    }
  } catch {
    cleanup();
    return null;
  }

  return {
    stop: () => {
      try {
        bridge.stopListening?.();
      } catch {
        // Ignore
      }
    },
    cancel: () => {
      cleanup();
      try {
        bridge.cancelListening?.();
      } catch {
        // Ignore
      }
    },
  };
}

export function stopNativeAndroidRecognition(): void {
  try {
    getRawBridge()?.stopListening?.();
  } catch {
    // Ignore
  }
}

export function speakViaNativeAndroidTts(opts: {
  text: string;
  langTag: string;
  rate: number;
  pitch: number;
  volume: number;
}): boolean {
  const b = getRawBridge();
  if (!b) return false;
  try {
    if (typeof b.speakWithOptions === "function") {
      return Boolean(
        b.speakWithOptions(opts.text, opts.langTag, opts.rate, opts.pitch, opts.volume)
      );
    }
    if (typeof b.speak === "function") {
      b.speak(opts.text);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function pauseNativeAndroidTts(): void {
  try {
    getRawBridge()?.pauseSpeaking?.();
  } catch {
    // Ignore
  }
}

export function resumeNativeAndroidTts(): boolean {
  try {
    return Boolean(getRawBridge()?.resumeSpeaking?.());
  } catch {
    return false;
  }
}

export function stopNativeAndroidTts(): void {
  try {
    getRawBridge()?.stopSpeaking?.();
  } catch {
    // Ignore
  }
}

export function setNativeMediaVolumePercent(percent: number): boolean {
  try {
    return Boolean(getRawBridge()?.setMediaVolumePercent?.(Math.round(percent)));
  } catch {
    return false;
  }
}
