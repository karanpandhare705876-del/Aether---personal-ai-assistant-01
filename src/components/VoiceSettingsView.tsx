import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Save,
  Sliders,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  VoiceEmotion,
  VoiceLanguage,
  VoiceProviderId,
  VoiceSettingsState,
} from "../types/aether";
import {
  DEFAULT_VOICE_SETTINGS,
  LANGUAGE_OPTIONS,
  UNIVERSAL_GEMINI_VOICE,
  getActiveVoiceProfile,
} from "../utils/voiceProfiles";
import { VoicePlaybackStatus, voiceAudioController } from "../utils/voicePlayer";
import {
  SELF_ENGINE_MODE_META,
  type SelfEngineMode,
  useSelfEngineMode,
} from "../utils/selfEngineMode";

interface VoiceSettingsViewProps {
  settings: VoiceSettingsState;
  onUpdateSettings: (next: VoiceSettingsState) => void;
  onAmplitudeChange: (amp: number) => void;
  onActivityChange: (busy: "idle" | "speaking") => void;
  onOpenIntegrations?: () => void;
  embedded?: boolean;
}

interface LanguageSample {
  id: "hi" | "en" | "hinglish" | "mr" | "ja" | "ko";
  label: string;
  locale: VoiceLanguage;
  text: string;
}

const LANGUAGE_SAMPLES: LanguageSample[] = [
  {
    id: "hi",
    label: "Hindi",
    locale: "hi-IN",
    text: "नमस्ते! मैं ईथर और एरिस की एकल, स्पष्ट और प्राकृतिक एआई आवाज़ हूँ। बताइए, आज हम किस विषय पर बात करें या क्या तैयार करें?",
  },
  {
    id: "en",
    label: "English",
    locale: "en-IN",
    text: "Hello! I am your universal AI voice for AETHER and AERIS. Ask me anything and I will answer quickly, clearly, and naturally.",
  },
  {
    id: "hinglish",
    label: "Hinglish",
    locale: "hi-IN",
    text: "Hello! Main AETHER aur AERIS ki single universal AI voice hoon. Aap jis bhi language mein baat karenge, main usi mein natural jawab dungi.",
  },
  {
    id: "mr",
    label: "Marathi",
    locale: "mr-IN",
    text: "नमस्कार! मी ईथर आणि एरिसचा एकच, स्पष्ट आणि नैसर्गिक एआय आवाज आहे. सांगा आज कशात मदत करू?",
  },
  {
    id: "ja",
    label: "Japanese",
    locale: "ja-JP",
    text: "こんにちは！AETHERとAERISの統合AI音声です。何でも自然に聞いてください。",
  },
  {
    id: "ko",
    label: "Korean",
    locale: "ko-KR",
    text: "안녕하세요! AETHER와 AERIS의 통합 AI 음성입니다. 무엇이든 편하게 물어보세요.",
  },
];

const EMOTION_OPTIONS: Array<{ value: VoiceEmotion; label: string }> = [
  { value: "adaptive", label: "Adaptive (Recommended)" },
  { value: "warm", label: "Warm & Friendly" },
  { value: "calm", label: "Calm & Composed" },
  { value: "confident", label: "Confident & Clear" },
  { value: "cheerful", label: "Cheerful" },
  { value: "serious", label: "Serious & Focused" },
];

const PROVIDER_OPTIONS: Array<{ value: VoiceProviderId; label: string }> = [
  { value: "auto", label: "Auto (Self-Hosted MMS → Gemini → Local)" },
  { value: "self-hosted-tts", label: "Self-Hosted MMS-TTS (Open-Source · 0 API Key)" },
  { value: "gemini-tts", label: "Gemini Neural TTS (Sulafat)" },
  { value: "browser-speech", label: "Browser Native Speech (Offline)" },
];

const ENGINE_MODE_ORDER: SelfEngineMode[] = ["local-first", "api-preferred", "local-only"];

function applyUnifiedProfilePatch(
  settings: VoiceSettingsState,
  patch: Partial<{
    speed: number;
    pitch: number;
    volume: number;
    language: VoiceLanguage;
    emotion: VoiceEmotion;
  }>
): VoiceSettingsState {
  const current = getActiveVoiceProfile(settings);
  const nextValues = {
    speed: patch.speed ?? current.speed,
    pitch: patch.pitch ?? current.pitch,
    volume: patch.volume ?? current.volume,
    language: patch.language ?? current.language,
    emotion: patch.emotion ?? current.emotion,
    geminiVoiceOverride: UNIVERSAL_GEMINI_VOICE,
  };
  return {
    ...settings,
    activeVoice: "aeris",
    aetherVoice: "aether",
    aerisVoice: "lyra",
    syncWithVisualMode: false,
    updatedAt: Date.now(),
    profiles: {
      aether: { ...settings.profiles.aether, ...nextValues },
      aeris: { ...settings.profiles.aeris, ...nextValues },
      lyra: { ...settings.profiles.lyra, ...nextValues },
      sera: { ...settings.profiles.sera, ...nextValues },
      orion: { ...settings.profiles.orion, ...nextValues },
    },
  };
}

export const VoiceSettingsView: React.FC<VoiceSettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onAmplitudeChange,
  onActivityChange,
  embedded = false,
}) => {
  const [engineMode, setEngineMode] = useSelfEngineMode();
  const [selectedSampleId, setSelectedSampleId] = useState<LanguageSample["id"]>("hi");
  const [sampleText, setSampleText] = useState<string>(LANGUAGE_SAMPLES[0].text);
  const [playbackStatus, setPlaybackStatus] = useState<VoicePlaybackStatus>("idle");
  const [providerUsed, setProviderUsed] = useState<string>("");
  const [warningText, setWarningText] = useState<string>("");
  const [errorText, setErrorText] = useState<string>("");
  const [savedNotice, setSavedNotice] = useState<boolean>(false);
  const [metrics, setMetrics] = useState<{
    firstAudioMs: number;
    totalMs?: number;
    path: string;
    cacheHit?: boolean;
  } | null>(null);

  const profile = getActiveVoiceProfile(settings);

  useEffect(() => {
    return () => {
      onAmplitudeChange(0);
    };
  }, [onAmplitudeChange]);

  const handleSelectSample = (sample: LanguageSample) => {
    setSelectedSampleId(sample.id);
    setSampleText(sample.text);
    setErrorText("");
    setWarningText("");
  };

  const handlePlaySample = async (override?: LanguageSample) => {
    const activeSample =
      override ?? LANGUAGE_SAMPLES.find((s) => s.id === selectedSampleId) ?? LANGUAGE_SAMPLES[0];
    const textToSpeak = (override ? override.text : sampleText).trim();
    if (!textToSpeak) return;

    voiceAudioController.unlock(false);
    setErrorText("");
    setWarningText("");
    setProviderUsed("");
    setMetrics(null);
    setPlaybackStatus("loading");
    onActivityChange("speaking");

    await voiceAudioController.play({
      text: textToSpeak,
      profile: {
        ...profile,
        id: "aeris",
        name: "AERIS",
        geminiVoiceOverride: UNIVERSAL_GEMINI_VOICE,
        language: override ? override.locale : profile.language,
      },
      provider: settings.provider,
      muted: settings.muted,
      streamingTts: settings.streamingTts !== false,
      explicitApi: settings.provider !== "browser-speech" && engineMode !== "local-only",
      onStatusChange: (status) => {
        setPlaybackStatus(status);
        if (status === "idle") {
          onActivityChange("idle");
          onAmplitudeChange(0);
        } else if (status === "playing") {
          onActivityChange("speaking");
        }
      },
      onAmplitude: (amp) => onAmplitudeChange(amp),
      onProviderUsed: (label) => setProviderUsed(label),
      onWarning: (msg) => setWarningText(msg),
      onError: (msg) => {
        setErrorText(msg);
        setPlaybackStatus("idle");
        onActivityChange("idle");
        onAmplitudeChange(0);
      },
      onMetrics: (m) => setMetrics(m),
      onDone: () => {
        setPlaybackStatus("idle");
        onActivityChange("idle");
        onAmplitudeChange(0);
      },
    });
  };

  const handleStop = () => {
    voiceAudioController.stop(false);
    setPlaybackStatus("idle");
    onActivityChange("idle");
    onAmplitudeChange(0);
  };

  const handlePauseResume = () => {
    if (playbackStatus === "playing") {
      voiceAudioController.pause();
    } else if (playbackStatus === "paused") {
      voiceAudioController.resume();
    }
  };

  const handleSave = () => {
    onUpdateSettings(applyUnifiedProfilePatch(settings, {}));
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleReset = () => {
    handleStop();
    onUpdateSettings({
      ...DEFAULT_VOICE_SETTINGS,
      updatedAt: Date.now(),
    });
    setProviderUsed("");
    setWarningText("");
    setErrorText("");
    setMetrics(null);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  const isBusy = playbackStatus === "loading" || playbackStatus === "playing" || playbackStatus === "paused";

  return (
    <div className={embedded ? "w-full space-y-5 text-slate-100" : "mx-auto w-full max-w-4xl space-y-5 px-4 py-6 text-slate-100 sm:px-6"}>
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div>
          <p className="text-[11px] font-medium tracking-[0.2em] text-cyan-400/90 uppercase">
            Voice Studio
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
            Universal AI Voice
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            One natural, professional voice shared by AETHER, AERIS, ORION, LYRA, and SERA.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onUpdateSettings({ ...settings, muted: !settings.muted, updatedAt: Date.now() })}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/70 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-800"
          >
            {settings.muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4 text-cyan-400" />}
            {settings.muted ? "Muted" : "Sound On"}
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/70 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400"
          >
            {savedNotice ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            {savedNotice ? "Saved" : "Save"}
          </button>
        </div>
      </div>

      {/* Single Active Profile Summary */}
      <section className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <Volume2 className="h-5 w-5 text-cyan-400" />
              <h2 className="text-lg font-semibold text-white">
                {UNIVERSAL_GEMINI_VOICE}
              </h2>
            </div>
            <p className="mt-1 text-sm text-slate-300">
              Warm, clear, calm, and expressive neural voice · active everywhere across AETHER &amp; AERIS.
            </p>
            <p className="mt-2 text-xs tracking-wide text-slate-400">
              Hindi &middot; English &middot; Hinglish &middot; Marathi &middot; Japanese &middot; Korean
            </p>
          </div>
          <div className="text-left text-xs text-slate-400 sm:text-right">
            <div className="font-medium text-slate-200">Auto-Language Match</div>
            <div className="mt-0.5">Identical voice across all companions</div>
          </div>
        </div>
      </section>

      {/* Live Multilingual Voice Preview */}
      <section className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">Live Voice Test</h3>
          <span className="text-xs text-slate-400">
            Tap any language to preview {UNIVERSAL_GEMINI_VOICE}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {LANGUAGE_SAMPLES.map((sample) => {
            const active = selectedSampleId === sample.id;
            return (
              <button
                key={sample.id}
                type="button"
                onClick={() => {
                  handleSelectSample(sample);
                  void handlePlaySample(sample);
                }}
                className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition ${
                  active
                    ? "border-cyan-400/80 bg-cyan-500/15 text-cyan-200"
                    : "border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-600 hover:text-white"
                }`}
              >
                {sample.label}
              </button>
            );
          })}
        </div>

        <textarea
          value={sampleText}
          onChange={(e) => setSampleText(e.target.value)}
          rows={3}
          placeholder="Type Hindi, English, Hinglish, Marathi, Japanese, or Korean text to hear it spoken..."
          className="mt-3 w-full resize-none rounded-lg border border-slate-800 bg-slate-900/70 px-3.5 py-2.5 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-cyan-400/70 focus:outline-none"
        />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handlePlaySample()}
              disabled={!sampleText.trim() || playbackStatus === "loading"}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {playbackStatus === "loading" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              {playbackStatus === "loading" ? "Generating..." : "Play"}
            </button>

            {(playbackStatus === "playing" || playbackStatus === "paused") && (
              <button
                type="button"
                onClick={handlePauseResume}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:border-slate-500"
              >
                {playbackStatus === "paused" ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                {playbackStatus === "paused" ? "Resume" : "Pause"}
              </button>
            )}

            {isBusy && (
              <button
                type="button"
                onClick={handleStop}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:border-rose-500/70 hover:text-rose-200"
              >
                <Square className="h-3.5 w-3.5" />
                Stop
              </button>
            )}
          </div>

          <div className="text-xs text-slate-400">
            {providerUsed && <span>{providerUsed}</span>}
            {metrics && (
              <span className={providerUsed ? "ml-2 border-l border-slate-700 pl-2" : ""}>
                First audio: {metrics.firstAudioMs} ms
                {metrics.totalMs ? ` · Total: ${metrics.totalMs} ms` : ""}
                {metrics.cacheHit ? " (cached)" : ""}
              </span>
            )}
          </div>
        </div>

        {warningText && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{warningText}</span>
          </div>
        )}
        {errorText && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{errorText}</span>
          </div>
        )}
      </section>

      {/* Voice Tuning & Routing */}
      <section className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-5">
        <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3">
          <Sliders className="h-4 w-4 text-cyan-400" />
          <h3 className="text-sm font-semibold text-white">Voice Controls</h3>
        </div>

        <div className="mt-4 grid gap-5 md:grid-cols-3">
          <label className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">Speed</span>
              <span className="font-mono text-cyan-300">{profile.speed.toFixed(2)}×</span>
            </div>
            <input
              type="range"
              min={0.75}
              max={1.35}
              step={0.01}
              value={profile.speed}
              onChange={(e) =>
                onUpdateSettings(applyUnifiedProfilePatch(settings, { speed: Number(e.target.value) }))
              }
              className="w-full accent-cyan-400"
            />
          </label>

          <label className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">Pitch</span>
              <span className="font-mono text-cyan-300">{profile.pitch.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.8}
              max={1.2}
              step={0.01}
              value={profile.pitch}
              onChange={(e) =>
                onUpdateSettings(applyUnifiedProfilePatch(settings, { pitch: Number(e.target.value) }))
              }
              className="w-full accent-cyan-400"
            />
          </label>

          <label className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">Volume</span>
              <span className="font-mono text-cyan-300">{Math.round(profile.volume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.2}
              max={1.0}
              step={0.02}
              value={profile.volume}
              onChange={(e) =>
                onUpdateSettings(applyUnifiedProfilePatch(settings, { volume: Number(e.target.value) }))
              }
              className="w-full accent-cyan-400"
            />
          </label>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <label className="space-y-1.5">
            <span className="text-xs text-slate-300">Language</span>
            <select
              value={profile.language}
              onChange={(e) =>
                onUpdateSettings(
                  applyUnifiedProfilePatch(settings, { language: e.target.value as VoiceLanguage })
                )
              }
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-cyan-400/70 focus:outline-none"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="text-xs text-slate-300">Speaking Tone</span>
            <select
              value={profile.emotion}
              onChange={(e) =>
                onUpdateSettings(
                  applyUnifiedProfilePatch(settings, { emotion: e.target.value as VoiceEmotion })
                )
              }
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-cyan-400/70 focus:outline-none"
            >
              {EMOTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="text-xs text-slate-300">Voice Engine</span>
            <select
              value={settings.provider}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  provider: e.target.value as VoiceProviderId,
                  updatedAt: Date.now(),
                })
              }
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-cyan-400/70 focus:outline-none"
            >
              {PROVIDER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-1.5">
            <span className="text-xs text-slate-300">Routing Mode</span>
            <div className="grid grid-cols-3 gap-1.5">
              {ENGINE_MODE_ORDER.map((mode) => {
                const active = engineMode === mode;
                const meta = SELF_ENGINE_MODE_META[mode];
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setEngineMode(mode)}
                    title={meta.description}
                    className={`rounded-lg border px-2 py-2 text-xs font-medium transition ${
                      active
                        ? "border-cyan-400/80 bg-cyan-500/15 text-cyan-200"
                        : "border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    {meta.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mt-5 grid gap-3 border-t border-slate-800/80 pt-4 sm:grid-cols-2">
          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-slate-900/50 px-3.5 py-2.5">
            <div>
              <div className="text-xs font-medium text-slate-100">Auto-speak replies</div>
              <div className="text-[11px] text-slate-400">
                Start speaking as soon as the first sentence is ready
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.autoSpeakReplies}
              onChange={(e) => {
                const checked = e.target.checked;
                if (checked) voiceAudioController.unlock(false);
                onUpdateSettings({ ...settings, autoSpeakReplies: checked, updatedAt: Date.now() });
              }}
              className="h-4 w-4 accent-cyan-400"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-slate-900/50 px-3.5 py-2.5">
            <div>
              <div className="text-xs font-medium text-slate-100">Low-latency streaming TTS</div>
              <div className="text-[11px] text-slate-400">
                Stream neural audio chunks progressively for faster response
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.streamingTts !== false}
              onChange={(e) =>
                onUpdateSettings({ ...settings, streamingTts: e.target.checked, updatedAt: Date.now() })
              }
              className="h-4 w-4 accent-cyan-400"
            />
          </label>
        </div>
      </section>
    </div>
  );
};

export default VoiceSettingsView;
