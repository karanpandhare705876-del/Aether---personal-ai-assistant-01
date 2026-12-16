import React, { useEffect, useState } from "react";
import {
  Play,
  Pause,
  Square,
  Check,
  Volume2,
  VolumeX,
  Sliders,
  Sparkles,
  Cpu,
  AlertCircle,
  Loader2,
  Languages,
  ShieldCheck,
  KeyRound,
} from "lucide-react";
import {
  VoiceEmotion,
  VoiceIdentityId,
  VoiceLanguage,
  VoiceProfileConfig,
  VoiceProviderId,
  VoiceProviderStatus,
  VoiceSettingsState,
} from "../types/aether";
import { LANGUAGE_OPTIONS, VOICE_IDENTITY_METADATA } from "../utils/voiceProfiles";
import { VoicePlaybackStatus, voiceAudioController } from "../utils/voicePlayer";

interface VoiceSettingsViewProps {
  settings: VoiceSettingsState;
  onUpdateSettings: (next: VoiceSettingsState) => void;
  onAmplitudeChange: (amp: number) => void;
  onActivityChange: (busy: "idle" | "speaking") => void;
  onOpenIntegrations?: () => void;
}

const PROVIDER_LABELS: Record<VoiceProviderId, string> = {
  auto: "Auto (Best Connected Neural Engine)",
  "gemini-tts": "Neural Speech Engine (Primary)",
  "openai-tts": "OpenAI Neural Speech (gpt-4o-mini-tts)",
  elevenlabs: "ElevenLabs Multilingual v2",
  "browser-speech": "Browser Native Speech",
};

const VOICE_ORDER: VoiceIdentityId[] = ["aeris", "aether", "mikasa", "hinata", "itachi"];

export const VoiceSettingsView: React.FC<VoiceSettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onAmplitudeChange,
  onActivityChange,
  onOpenIntegrations,
}) => {
  const [providerStatuses, setProviderStatuses] = useState<VoiceProviderStatus[]>([]);
  const [samplingId, setSamplingId] = useState<VoiceIdentityId | null>(null);
  const [verifyingId, setVerifyingId] = useState<VoiceIdentityId | null>(null);
  const [playbackStatus, setPlaybackStatus] = useState<VoicePlaybackStatus>("idle");
  const [sampleLang, setSampleLang] = useState<"en" | "hi" | "mr" | "ja">("en");
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [warningNotice, setWarningNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/voice/status")
      .then((r) => r.json())
      .then((data: { providers?: VoiceProviderStatus[] }) => {
        if (active && Array.isArray(data.providers)) {
          setProviderStatuses(data.providers);
        }
      })
      .catch(() => {
        // Ignore transient status fetch failure
      });
    return () => {
      active = false;
    };
  }, []);

  const updateProfile = (
    id: VoiceIdentityId,
    patch: Partial<VoiceProfileConfig>
  ) => {
    const nextProfile = { ...settings.profiles[id], ...patch };
    const nextState: VoiceSettingsState = {
      ...settings,
      profiles: {
        ...settings.profiles,
        [id]: nextProfile,
      },
    };
    onUpdateSettings(nextState);
    if (samplingId === id) {
      voiceAudioController.updateGain(nextProfile.volume, settings.muted);
    }
  };

  const handleStopAudio = () => {
    voiceAudioController.stop();
    setSamplingId(null);
    setPlaybackStatus("idle");
    onActivityChange("idle");
    onAmplitudeChange(0);
  };

  const handlePauseResume = (id: VoiceIdentityId) => {
    if (samplingId !== id) return;
    if (playbackStatus === "playing") {
      voiceAudioController.pause();
      setPlaybackStatus("paused");
      onActivityChange("idle");
    } else if (playbackStatus === "paused") {
      voiceAudioController.resume();
      setPlaybackStatus("playing");
      onActivityChange("speaking");
    }
  };

  const handlePlaySample = async (id: VoiceIdentityId) => {
    if (samplingId === id && playbackStatus !== "idle") {
      handleStopAudio();
      return;
    }

    setErrorNotice(null);
    setWarningNotice(null);
    setStatusNotice(null);
    setSamplingId(id);

    const meta = VOICE_IDENTITY_METADATA[id];
    const profile = settings.profiles[id];
    const text =
      sampleLang === "hi"
        ? meta.sampleHi
        : sampleLang === "mr"
        ? meta.sampleMr
        : sampleLang === "ja"
        ? meta.sampleJa
        : meta.sampleEn;

    await voiceAudioController.play({
      text,
      profile,
      provider: settings.provider,
      muted: settings.muted,
      onStatusChange: (status) => {
        setPlaybackStatus(status);
        onActivityChange(status === "playing" || status === "loading" ? "speaking" : "idle");
      },
      onAmplitude: onAmplitudeChange,
      onProviderUsed: (used) => {
        setStatusNotice(`Sample played via ${used} (${meta.name} · ${meta.belongsTo}).`);
      },
      onWarning: (warn) => {
        setWarningNotice(warn);
      },
      onError: (msg) => {
        setErrorNotice(msg);
      },
      onDone: () => {
        setSamplingId(null);
        setPlaybackStatus("idle");
        onActivityChange("idle");
        onAmplitudeChange(0);
      },
    });
  };

  const handleVerifyVoice = async (id: VoiceIdentityId) => {
    setErrorNotice(null);
    setWarningNotice(null);
    setStatusNotice(null);
    setVerifyingId(id);

    const profile = settings.profiles[id];
    const meta = VOICE_IDENTITY_METADATA[id];

    try {
      const resp = await fetch("/api/tts/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voiceIdentity: id,
          provider: settings.provider,
          language:
            sampleLang === "hi"
              ? "hi-IN"
              : sampleLang === "mr"
              ? "mr-IN"
              : sampleLang === "ja"
              ? "ja-JP"
              : "en-IN",
          customElevenLabsVoiceId: profile.customElevenLabsVoiceId,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        providerUsed?: string;
        audioBytes?: number;
        latencyMs?: number;
        audioBase64?: string;
        mimeType?: string;
        message?: string;
      };

      if (data.ok && data.audioBase64) {
        setStatusNotice(data.message || `Verified neural output for ${meta.name}.`);
        onActivityChange("speaking");
        await voiceAudioController.playBase64Audio({
          audioBase64: data.audioBase64,
          mimeType: data.mimeType,
          volume: profile.volume,
          muted: settings.muted,
          speed: profile.speed,
          voiceIdentity: id,
          onAmplitude: onAmplitudeChange,
          onDone: () => {
            onActivityChange("idle");
            onAmplitudeChange(0);
          },
        });
      } else if (data.ok) {
        setStatusNotice(data.message || `Verified ${data.providerUsed} for ${meta.name}.`);
      } else {
        setWarningNotice(
          data.message ||
            `Neural voice verification unavailable for ${meta.name}; playing local fallback.`
        );
        await handlePlaySample(id);
      }
    } catch (err) {
      setErrorNotice(
        err instanceof Error ? err.message : `Could not verify ${meta.name} neural voice.`
      );
    } finally {
      setVerifyingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 space-y-6">
      {/* Header & Global Voice System Controls */}
      <section className="rounded-2xl border border-neutral-800 bg-[#0b1120] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-semibold text-white">
              Character &amp; Voice Profiles
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-neutral-400">
              Choose distinct native AI voices (<span className="text-white font-medium">AERIS</span> &amp; <span className="text-white font-medium">AETHER</span>) or inspired character vocal presets (<span className="text-white font-medium">Mikasa</span>, <span className="text-white font-medium">Hinata</span>, <span className="text-white font-medium">Itachi</span>). Switch anytime by clicking Select or asking in chat/voice (e.g. &ldquo;AETHER ki voice mein bolo&rdquo;).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-neutral-800 bg-[#060913] p-1 text-xs">
              {(
                [
                  { id: "en", label: "English" },
                  { id: "hi", label: "Hindi" },
                  { id: "mr", label: "मराठी" },
                  { id: "ja", label: "日本語" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSampleLang(item.id)}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                    sampleLang === item.id ? "bg-sky-600 text-white" : "text-neutral-400 hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                const nextMuted = !settings.muted;
                onUpdateSettings({ ...settings, muted: nextMuted });
                voiceAudioController.updateGain(
                  settings.profiles[settings.activeVoice].volume,
                  nextMuted
                );
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                settings.muted
                  ? "border-rose-500/50 bg-rose-500/15 text-rose-200"
                  : "border-neutral-700 bg-[#060913] text-neutral-200 hover:border-sky-500/50"
              }`}
            >
              {settings.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5 text-sky-400" />}
              <span>{settings.muted ? "Muted" : "Audio On"}</span>
            </button>

            {playbackStatus !== "idle" && (
              <button
                type="button"
                onClick={handleStopAudio}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/50 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/25 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Stop Audio</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-neutral-800/80 pt-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-neutral-300">
              Voice Synthesis Provider
            </label>
            <select
              value={settings.provider}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  provider: e.target.value as VoiceProviderId,
                })
              }
              className="w-full rounded-lg border border-neutral-800 bg-[#060913] px-3 py-2 text-xs text-neutral-100 focus:border-sky-500 focus:outline-none"
            >
              {(Object.keys(PROVIDER_LABELS) as VoiceProviderId[]).map((pid) => (
                <option key={pid} value={pid}>
                  {PROVIDER_LABELS[pid]}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-neutral-800 bg-[#060913] px-3.5 py-2.5 cursor-pointer">
            <div>
              <div className="text-xs font-medium text-neutral-200">
                Auto-Speak New Responses
              </div>
              <div className="text-[11px] text-neutral-400">
                Play replies via {VOICE_IDENTITY_METADATA[settings.activeVoice].name}
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.autoSpeakReplies}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  autoSpeakReplies: e.target.checked,
                })
              }
              className="accent-sky-500 h-4 w-4 shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-neutral-800 bg-[#060913] px-3.5 py-2.5 cursor-pointer">
            <div>
              <div className="text-xs font-medium text-neutral-200">
                Sync Voice with Companion View
              </div>
              <div className="text-[11px] text-neutral-400">
                AETHER Core defaults Male · AERIS defaults Female
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.syncWithVisualMode}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  syncWithVisualMode: e.target.checked,
                })
              }
              className="accent-sky-500 h-4 w-4 shrink-0"
            />
          </label>
        </div>

        {providerStatuses.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
            {providerStatuses.map((st) => (
              <span
                key={st.provider}
                title={st.reason}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 ${
                  st.available
                    ? "border-emerald-500/30 bg-emerald-950/20 text-emerald-300"
                    : "border-neutral-800 bg-[#060913] text-neutral-500"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    st.available ? "bg-emerald-400" : "bg-neutral-600"
                  }`}
                />
                <span>{st.label}</span>
              </span>
            ))}
            {onOpenIntegrations && (
              <button
                type="button"
                onClick={onOpenIntegrations}
                className="text-sky-400 hover:text-sky-300 underline-offset-2 hover:underline cursor-pointer ml-1"
              >
                Configure OpenAI / ElevenLabs Keys
              </button>
            )}
          </div>
        )}

        {statusNotice && (
          <div className="rounded-xl border border-sky-500/30 bg-sky-950/25 px-3.5 py-2.5 text-xs text-sky-200">
            {statusNotice}
          </div>
        )}

        {warningNotice && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-950/25 px-3.5 py-2.5 text-xs text-amber-200">
            <AlertCircle className="h-4 w-4 text-amber-400 shrink-0" />
            <span>{warningNotice}</span>
          </div>
        )}

        {errorNotice && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-950/25 px-3.5 py-2.5 text-xs text-rose-200">
            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            <span>{errorNotice}</span>
          </div>
        )}
      </section>

      {/* Selectable Voice Identity Cards: AERIS, AETHER, MIKASA, HINATA, ITACHI */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {VOICE_ORDER.map((id) => {
          const meta = VOICE_IDENTITY_METADATA[id];
          const profile = settings.profiles[id];
          const isSelected = settings.activeVoice === id;
          const isSamplingThis = samplingId === id;
          const isLoadingThis = isSamplingThis && playbackStatus === "loading";
          const isPlayingThis = isSamplingThis && playbackStatus === "playing";
          const isPausedThis = isSamplingThis && playbackStatus === "paused";
          const isVerifyingThis = verifyingId === id;
          const hasCustomVoiceId = Boolean(
            profile.customElevenLabsVoiceId && profile.customElevenLabsVoiceId.trim().length >= 8
          );

          return (
            <section
              key={id}
              data-testid={`voice-card-${id}`}
              className={`rounded-2xl border p-5 space-y-5 transition-colors flex flex-col justify-between ${
                isSelected
                  ? "border-sky-500/60 bg-[#0b1326]"
                  : "border-neutral-800 bg-[#0b1120]"
              }`}
            >
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl border shrink-0 ${
                        meta.voiceType === "Male"
                          ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                          : "border-cyan-400/40 bg-cyan-500/15 text-cyan-300"
                      }`}
                    >
                      {meta.voiceType === "Male" ? (
                        <Cpu className="h-5 w-5" />
                      ) : (
                        <Sparkles className="h-5 w-5" />
                      )}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-lg font-semibold text-white">
                          {meta.name}
                        </h2>
                        <span
                          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${
                            hasCustomVoiceId
                              ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-300"
                              : meta.authenticityType === "native-ai"
                              ? "border-sky-500/40 bg-sky-950/40 text-sky-300"
                              : "border-neutral-700 bg-neutral-900 text-neutral-300"
                          }`}
                        >
                          {hasCustomVoiceId ? "Custom Voice Model" : meta.authenticityBadge}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-sky-300">
                        {meta.voiceType} · {meta.tagline}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handlePlaySample(id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 bg-[#060913] px-3 py-1.5 text-xs font-medium text-neutral-200 hover:border-sky-500/60 hover:text-white cursor-pointer"
                  >
                    {isLoadingThis ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                    ) : isPlayingThis || isPausedThis ? (
                      <Square className="h-3.5 w-3.5 text-rose-400 fill-current" />
                    ) : (
                      <Play className="h-3.5 w-3.5 text-sky-400 fill-current" />
                    )}
                    <span>{isPlayingThis || isPausedThis ? "Stop" : "Play Sample"}</span>
                  </button>

                  {(isPlayingThis || isPausedThis) && (
                    <button
                      type="button"
                      onClick={() => handlePauseResume(id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 bg-[#060913] px-3 py-1.5 text-xs font-medium text-neutral-200 hover:border-sky-500/60 hover:text-white cursor-pointer"
                    >
                      {isPausedThis ? (
                        <Play className="h-3.5 w-3.5 text-emerald-400 fill-current" />
                      ) : (
                        <Pause className="h-3.5 w-3.5 text-amber-400" />
                      )}
                      <span>{isPausedThis ? "Resume" : "Pause"}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleVerifyVoice(id)}
                    disabled={isVerifyingThis}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 bg-[#060913] px-3 py-1.5 text-xs font-medium text-neutral-300 hover:border-sky-500/60 hover:text-white cursor-pointer disabled:opacity-50"
                  >
                    {isVerifyingThis ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                    <span>Verify Engine</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        activeVoice: id,
                      })
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-sky-600 text-white"
                        : "border border-sky-500/40 bg-sky-500/10 text-sky-200 hover:bg-sky-600 hover:text-white"
                    }`}
                  >
                    {isSelected && <Check className="h-3.5 w-3.5" />}
                    <span>{isSelected ? "Active Voice" : "Select Voice"}</span>
                  </button>
                </div>

                <div className="space-y-3 rounded-xl border border-neutral-800/80 bg-[#060913] p-3.5 text-xs">
                  <div className="space-y-1">
                    <div className="font-semibold text-neutral-200">Character</div>
                    <ul className="space-y-1 text-neutral-400 list-disc pl-4">
                      {meta.personality.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-1">
                    <div className="font-semibold text-neutral-200">Vocal Style</div>
                    <ul className="space-y-1 text-neutral-400 list-disc pl-4">
                      {meta.styleNotes.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              <div className="space-y-4 border-t border-neutral-800/80 pt-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-neutral-300">
                  <Sliders className="h-3.5 w-3.5 text-sky-400" />
                  <span>{meta.name} Acoustic Controls</span>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <label className="space-y-1 text-[11px]">
                    <div className="flex justify-between text-neutral-300">
                      <span>Speed</span>
                      <span className="font-mono text-sky-300">{profile.speed.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min={0.7}
                      max={1.4}
                      step={0.02}
                      value={profile.speed}
                      onChange={(e) =>
                        updateProfile(id, { speed: Number(e.target.value) })
                      }
                      className="w-full accent-sky-500 cursor-pointer"
                    />
                  </label>

                  <label className="space-y-1 text-[11px]">
                    <div className="flex justify-between text-neutral-300">
                      <span>Pitch</span>
                      <span className="font-mono text-sky-300">{profile.pitch.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.7}
                      max={1.35}
                      step={0.02}
                      value={profile.pitch}
                      onChange={(e) =>
                        updateProfile(id, { pitch: Number(e.target.value) })
                      }
                      className="w-full accent-sky-500 cursor-pointer"
                    />
                  </label>

                  <label className="space-y-1 text-[11px]">
                    <div className="flex justify-between text-neutral-300">
                      <span>Vol</span>
                      <span className="font-mono text-sky-300">{Math.round(profile.volume * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1.0}
                      step={0.05}
                      value={profile.volume}
                      onChange={(e) =>
                        updateProfile(id, { volume: Number(e.target.value) })
                      }
                      className="w-full accent-sky-500 cursor-pointer"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="space-y-1 text-xs">
                    <span className="inline-flex items-center gap-1 text-neutral-300 text-[11px]">
                      <Languages className="h-3 w-3 text-sky-400" />
                      <span>Language</span>
                    </span>
                    <select
                      value={profile.language}
                      onChange={(e) =>
                        updateProfile(id, {
                          language: e.target.value as VoiceLanguage,
                        })
                      }
                      className="w-full rounded-lg border border-neutral-800 bg-[#060913] px-2.5 py-1.5 text-xs text-neutral-100 focus:border-sky-500 focus:outline-none"
                    >
                      {LANGUAGE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label} ({opt.nativeLabel})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="text-neutral-300 text-[11px] block">
                      Expression
                    </span>
                    <select
                      value={profile.emotion}
                      onChange={(e) =>
                        updateProfile(id, {
                          emotion: e.target.value as VoiceEmotion,
                        })
                      }
                      className="w-full rounded-lg border border-neutral-800 bg-[#060913] px-2.5 py-1.5 text-xs text-neutral-100 focus:border-sky-500 focus:outline-none"
                    >
                      <option value="adaptive">Adaptive</option>
                      <option value="warm">Warm</option>
                      <option value="calm">Calm</option>
                      <option value="confident">Confident</option>
                      <option value="cheerful">Expressive</option>
                      <option value="serious">Serious</option>
                    </select>
                  </label>
                </div>

                <label className="block space-y-1 text-xs">
                  <span className="inline-flex items-center gap-1 text-neutral-400 text-[11px]">
                    <KeyRound className="h-3 w-3 text-sky-400" />
                    <span>Authorized ElevenLabs Voice ID (Optional)</span>
                  </span>
                  <input
                    type="text"
                    value={profile.customElevenLabsVoiceId ?? ""}
                    onChange={(e) =>
                      updateProfile(id, {
                        customElevenLabsVoiceId: e.target.value,
                      })
                    }
                    placeholder="e.g. 21m00Tcm4TlvDq8ikWAM"
                    className="w-full rounded-lg border border-neutral-800 bg-[#060913] px-2.5 py-1.5 font-mono text-[11px] text-neutral-100 placeholder:text-neutral-600 focus:border-sky-500 focus:outline-none"
                  />
                </label>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
