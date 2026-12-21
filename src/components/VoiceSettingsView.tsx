import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Languages,
  Loader2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Save,
  Sliders,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  VoiceIdentityId,
  VoiceLanguage,
  VoiceSettingsState,
} from "../types/aether";
import { DEFAULT_VOICE_SETTINGS, LANGUAGE_OPTIONS } from "../utils/voiceProfiles";
import { VoicePlaybackStatus, voiceAudioController } from "../utils/voicePlayer";

interface VoiceSettingsViewProps {
  settings: VoiceSettingsState;
  onUpdateSettings: (next: VoiceSettingsState) => void;
  onAmplitudeChange: (amp: number) => void;
  onActivityChange: (busy: "idle" | "speaking") => void;
  onOpenIntegrations?: () => void;
  embedded?: boolean;
}

type StudioVoiceId = "orion" | "lyra" | "sera";
type StudioPlaybackState = "idle" | "loading" | "playing" | "paused" | "stopped" | "error";

interface StudioCharacterSpec {
  id: StudioVoiceId;
  codeName: "ORION" | "LYRA" | "SERA";
  inspiredLabel: string;
  assistant: "AETHER" | "AERIS";
  samples: Record<string, string>;
}

interface AuthorizedRecordingMeta {
  characterId: StudioVoiceId;
  characterName: string;
  assistant: "AETHER" | "AERIS";
  hasAuthorizedRecording: boolean;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  updatedAt?: number;
  audioUrl?: string;
}

interface StagedRecording {
  file: File;
  source: "upload" | "mic";
}

// Strictly ONLY the three requested studio profiles: ORION, LYRA, SERA.
const STUDIO_PROFILES: StudioCharacterSpec[] = [
  {
    id: "orion",
    codeName: "ORION",
    inspiredLabel: "Itachi-inspired Male AI voice",
    assistant: "AETHER",
    samples: {
      "en-US": "Look closely beneath the surface. Clarity arrives when the mind becomes still.",
      "en-IN": "Look closely beneath the surface. Clarity arrives when the mind becomes still.",
      "hi-IN": "सतह से आगे ध्यान से देखिए। जब मन शांत होता है, तभी स्पष्टता मिलती है।",
      "mr-IN": "वरवरच्या पलीकडे नीट पहा. मन पूर्ण शांत झाल्यावरच खरी स्पष्टता दिसते.",
      "ja-JP": "表面の奥を静かに見つめてください。心が澄むとき、答えが見えてきます。",
      "ko-KR": "표면 너머를 차분히 보세요. 마음이 고요해질 때 진정한 명확함이 보입니다.",
      "es-ES": "Mira más allá de la superficie. La claridad llega cuando la mente está en calma.",
      "fr-FR": "Regardez au-delà de la surface. La clarté vient lorsque l'esprit est calme.",
      "de-DE": "Schau genau unter die Oberfläche. Klarheit entsteht, wenn der Geist still wird.",
      "auto": "सतह से आगे ध्यान से देखिए। जब मन शांत होता है, तभी असली स्पष्टता मिलती है।",
    },
  },
  {
    id: "lyra",
    codeName: "LYRA",
    inspiredLabel: "Mikasa-inspired Female AI voice",
    assistant: "AERIS",
    samples: {
      "en-US": "Stay calm and focused. Tell me what needs to be done, and I will handle it cleanly.",
      "en-IN": "Stay calm and focused. Tell me what needs to be done, and I will handle it cleanly.",
      "hi-IN": "शांत और केंद्रित रहें। बताइए क्या करना है, मैं इसे साफ-सुथरे तरीके से संभाल लूँगी।",
      "mr-IN": "शांत आणि केंद्रित राहा. काय करायचे ते सांगा, मी ते अचूकपणे पूर्ण करेन.",
      "ja-JP": "落ち着いて集中してください。必要なことを教えてくれれば、きちんと対応します。",
      "ko-KR": "침착하게 집중하세요. 해야 할 일을 알려주시면 깔끔하게 처리하겠습니다.",
      "es-ES": "Mantén la calma y concéntrate. Dime qué hay que hacer y lo resolveré bien.",
      "fr-FR": "Restez calme et concentré. Dites-moi ce qu'il faut faire et je m'en occuperai.",
      "de-DE": "Bleib ruhig und konzentriert. Sag mir, was zu tun ist, und ich erledige es sauber.",
      "auto": "शांत और केंद्रित रहें। बताइए क्या करना है, मैं इसे साफ-सुथरे तरीके से संभाल लूँगी।",
    },
  },
  {
    id: "sera",
    codeName: "SERA",
    inspiredLabel: "Hinata-inspired Female AI voice",
    assistant: "AERIS",
    samples: {
      "en-US": "I am right here with you. Take your time, and we will work through everything together.",
      "en-IN": "I am right here with you. Take your time, and we will work through everything together.",
      "hi-IN": "मैं यहीं आपके साथ हूँ। आराम से बताइए, हम हर काम साथ मिलकर पूरा करेंगे।",
      "mr-IN": "मी इथेच तुमच्या सोबत आहे. निवांत सांगा, आपण प्रत्येक गोष्ट नीट पूर्ण करू.",
      "ja-JP": "私はすぐそばにいます。焦らずに、ひとつずつ一緒に進めていきましょう。",
      "ko-KR": "제가 바로 곁에 있어요. 천천히 하나씩 함께 해봐요.",
      "es-ES": "Estoy aquí contigo. Tómate tu tiempo y lo resolveremos todo juntos.",
      "fr-FR": "Je suis là avec vous. Prenez votre temps, nous allons avancer ensemble.",
      "de-DE": "Ich bin direkt hier bei dir. Lass dir Zeit, wir schaffen das zusammen.",
      "auto": "मैं यहीं आपके साथ हूँ। आराम से बताइए, हम हर काम साथ मिलकर पूरा करेंगे।",
    },
  },
];

const STUDIO_LANGUAGES: Array<{ value: VoiceLanguage; label: string }> = LANGUAGE_OPTIONS.map(
  (opt) => ({
    value: opt.value,
    label: opt.value === "auto" ? opt.label : `${opt.label} (${opt.nativeLabel})`,
  })
);

function normalizeStudioLanguage(lang: VoiceLanguage | undefined): VoiceLanguage {
  if (!lang || lang === "auto") return "auto";
  if (STUDIO_LANGUAGES.some((opt) => opt.value === lang)) return lang;
  return "auto";
}

function getShortLangBadge(lang: VoiceLanguage): string {
  if (lang === "auto") return "AUTO";
  return lang.split("-")[0].toUpperCase();
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read audio file."));
    reader.readAsDataURL(file);
  });
}

function mapControllerStatus(status: VoicePlaybackStatus): StudioPlaybackState {
  if (status === "loading") return "loading";
  if (status === "playing") return "playing";
  if (status === "paused") return "paused";
  return "idle";
}

export const VoiceSettingsView: React.FC<VoiceSettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onAmplitudeChange,
  onActivityChange,
  embedded = false,
}) => {
  const [recordings, setRecordings] = useState<Partial<Record<StudioVoiceId, AuthorizedRecordingMeta>>>({});
  const [staged, setStaged] = useState<Partial<Record<StudioVoiceId, StagedRecording>>>({});
  const [savingId, setSavingId] = useState<StudioVoiceId | null>(null);
  const [deletingId, setDeletingId] = useState<StudioVoiceId | null>(null);
  const [recordingId, setRecordingId] = useState<StudioVoiceId | null>(null);

  const [playbackOwnerId, setPlaybackOwnerId] = useState<StudioVoiceId | null>(null);
  const [playbackState, setPlaybackState] = useState<StudioPlaybackState>("idle");

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fileInputsRef = useRef<Partial<Record<StudioVoiceId, HTMLInputElement | null>>>({});
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  const activeStudioId: StudioVoiceId =
    settings.activeVoice === "sera"
      ? "sera"
      : settings.activeVoice === "lyra"
      ? "lyra"
      : "orion";
  const activeProfile = settings.profiles[activeStudioId];

  const stopAllPlayback = (markStopped = false) => {
    voiceAudioController.stop(false);
    setPlaybackOwnerId(null);
    setPlaybackState(markStopped ? "stopped" : "idle");
    onActivityChange("idle");
    onAmplitudeChange(0);
  };

  const stopMicCapture = () => {
    const rec = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {
        // Ignore stop race
      }
    }
    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }
    setRecordingId(null);
  };

  const loadRecordings = async () => {
    try {
      const resp = await fetch("/api/voice/recordings");
      if (!resp.ok) return;
      const data = (await resp.json()) as { recordings?: AuthorizedRecordingMeta[] };
      if (!Array.isArray(data.recordings)) return;
      const mapped: Partial<Record<StudioVoiceId, AuthorizedRecordingMeta>> = {};
      for (const rec of data.recordings) {
        if (rec.characterId === "orion" || rec.characterId === "lyra" || rec.characterId === "sera") {
          mapped[rec.characterId] = rec;
        }
      }
      setRecordings(mapped);
    } catch {
      // Non-fatal offline state
    }
  };

  useEffect(() => {
    void loadRecordings();

    return () => {
      stopAllPlayback(false);
      stopMicCapture();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectProfile = (id: StudioVoiceId) => {
    if (playbackOwnerId && playbackOwnerId !== id) {
      stopAllPlayback(false);
    }
    onUpdateSettings({
      ...settings,
      activeVoice: id as VoiceIdentityId,
      aetherVoice: "orion",
      aerisVoice: id === "sera" ? "sera" : id === "lyra" ? "lyra" : settings.aerisVoice ?? "lyra",
      updatedAt: Date.now(),
    });
    setError(null);
    const spec = STUDIO_PROFILES.find((p) => p.id === id);
    setNotice(`${spec?.codeName ?? id.toUpperCase()} selected for ${spec?.assistant ?? "assistant"}.`);
  };

  const handleSetAerisDefault = (id: "lyra" | "sera") => {
    if (playbackOwnerId && playbackOwnerId !== "orion" && playbackOwnerId !== id) {
      stopAllPlayback(false);
    }
    onUpdateSettings({
      ...settings,
      aetherVoice: "orion",
      aerisVoice: id,
      updatedAt: Date.now(),
    });
    setError(null);
    setNotice(`AERIS default voice set to ${id === "sera" ? "SERA" : "LYRA"}. AETHER uses ORION.`);
  };

  const handleLanguageChange = (id: StudioVoiceId, language: VoiceLanguage) => {
    onUpdateSettings({
      ...settings,
      profiles: {
        ...settings.profiles,
        [id]: {
          ...settings.profiles[id],
          language,
        },
      },
      updatedAt: Date.now(),
    });
    setError(null);
    const label = STUDIO_LANGUAGES.find((l) => l.value === language)?.label ?? language;
    const spec = STUDIO_PROFILES.find((p) => p.id === id);
    setNotice(`${spec?.codeName} language set to ${label} (profile stays ${spec?.codeName}).`);
  };

  const handleResetCharacterDefaults = () => {
    stopAllPlayback(false);
    onUpdateSettings({
      ...settings,
      profiles: {
        ...settings.profiles,
        orion: { ...DEFAULT_VOICE_SETTINGS.profiles.orion },
        lyra: { ...DEFAULT_VOICE_SETTINGS.profiles.lyra },
        sera: { ...DEFAULT_VOICE_SETTINGS.profiles.sera },
      },
      updatedAt: Date.now(),
    });
    setError(null);
    setNotice("Reset ORION, LYRA, and SERA to distinct multilingual defaults.");
  };

  const updateProfileField = <K extends "speed" | "pitch" | "volume">(
    id: StudioVoiceId,
    field: K,
    value: VoiceSettingsState["profiles"][StudioVoiceId][K]
  ) => {
    onUpdateSettings({
      ...settings,
      profiles: {
        ...settings.profiles,
        [id]: {
          ...settings.profiles[id],
          [field]: value,
        },
      },
      updatedAt: Date.now(),
    });
  };

  const handleUploadSelection = (spec: StudioCharacterSpec, file: File | null) => {
    if (!file) return;
    setError(null);
    setNotice(null);
    if (file.size > 15 * 1024 * 1024) {
      setError("Audio file must be 15 MB or smaller.");
      return;
    }
    setStaged((prev) => ({
      ...prev,
      [spec.id]: { file, source: "upload" },
    }));
    setNotice(`Selected ${file.name} for ${spec.codeName}. Tap Save Voice to store permanently.`);
    const input = fileInputsRef.current[spec.id];
    if (input) input.value = "";
  };

  const handleToggleRecordVoice = async (spec: StudioCharacterSpec) => {
    setError(null);
    setNotice(null);

    if (recordingId === spec.id) {
      stopMicCapture();
      return;
    }

    stopAllPlayback(false);
    stopMicCapture();

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("Microphone recording is not supported in this browser.");
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      setError("MediaRecorder API is unavailable on this device.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micStreamRef.current = stream;
      recordedChunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const chunks = recordedChunksRef.current;
        recordedChunksRef.current = [];
        if (micStreamRef.current) {
          for (const track of micStreamRef.current.getTracks()) {
            track.stop();
          }
          micStreamRef.current = null;
        }
        setRecordingId(null);
        if (chunks.length === 0) return;
        const resolvedMime = recorder.mimeType || "audio/webm";
        const blob = new Blob(chunks, { type: resolvedMime });
        const ext = resolvedMime.includes("mp4") ? "m4a" : resolvedMime.includes("ogg") ? "ogg" : "webm";
        const recordedFile = new File([blob], `${spec.id}-recording-${Date.now()}.${ext}`, {
          type: resolvedMime,
        });
        setStaged((prev) => ({
          ...prev,
          [spec.id]: { file: recordedFile, source: "mic" },
        }));
        setNotice(`Captured recording for ${spec.codeName}. Tap Save Voice to store permanently.`);
      };

      recorder.start();
      setRecordingId(spec.id);
      setNotice(`Recording ${spec.codeName}... Tap Stop Rec when finished.`);
    } catch (err) {
      stopMicCapture();
      setError(
        err instanceof Error
          ? `Microphone permission error: ${err.message}`
          : "Could not access microphone."
      );
    }
  };

  const handleSaveVoice = async (spec: StudioCharacterSpec) => {
    const stagedItem = staged[spec.id];
    if (!stagedItem) {
      onUpdateSettings({
        ...settings,
        activeVoice: spec.id as VoiceIdentityId,
        aetherVoice: "orion",
        aerisVoice: spec.id === "sera" ? "sera" : spec.id === "lyra" ? "lyra" : settings.aerisVoice ?? "lyra",
        updatedAt: Date.now(),
      });
      setNotice(`${spec.codeName} settings saved.`);
      return;
    }

    setError(null);
    setNotice(null);
    setSavingId(spec.id);
    try {
      const dataBase64 = await fileToBase64(stagedItem.file);
      const mimeType = stagedItem.file.type || "audio/webm";
      const resp = await fetch(`/api/voice/recordings/${spec.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataBase64,
          fileName: stagedItem.file.name,
          mimeType,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        recording?: AuthorizedRecordingMeta;
      };
      if (!resp.ok || !data.recording) {
        throw new Error(data.error || "Could not save authorized recording.");
      }

      setRecordings((prev) => ({ ...prev, [spec.id]: data.recording }));
      setStaged((prev) => {
        const next = { ...prev };
        delete next[spec.id];
        return next;
      });
      setNotice(`Saved authorized recording permanently for ${spec.codeName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save voice recording.");
    } finally {
      setSavingId(null);
    }
  };

  const handleRemoveRecording = async (spec: StudioCharacterSpec) => {
    setError(null);
    setNotice(null);

    if (staged[spec.id]) {
      setStaged((prev) => {
        const next = { ...prev };
        delete next[spec.id];
        return next;
      });
      setNotice(`Discarded unsaved clip for ${spec.codeName}.`);
      return;
    }

    setDeletingId(spec.id);
    try {
      const resp = await fetch(`/api/voice/recordings/${spec.id}`, { method: "DELETE" });
      const data = (await resp.json()) as { recording?: AuthorizedRecordingMeta; error?: string };
      if (!resp.ok) {
        throw new Error(data.error || "Could not remove recording.");
      }
      if (data.recording) {
        setRecordings((prev) => ({ ...prev, [spec.id]: data.recording }));
      }
      setNotice(`Removed saved recording for ${spec.codeName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove recording.");
    } finally {
      setDeletingId(null);
    }
  };

  const handlePlayAiVoice = async (spec: StudioCharacterSpec) => {
    setError(null);
    setNotice(null);

    const isSameOwner = playbackOwnerId === spec.id;
    if (isSameOwner && playbackState === "paused") {
      voiceAudioController.resume();
      setPlaybackState("playing");
      onActivityChange("speaking");
      return;
    }
    if (isSameOwner && playbackState === "playing") {
      voiceAudioController.pause();
      setPlaybackState("paused");
      onActivityChange("idle");
      return;
    }

    stopMicCapture();
    stopAllPlayback(false);

    const profile = settings.profiles[spec.id];
    const lang = normalizeStudioLanguage(profile?.language);
    const sampleText = spec.samples[lang] ?? spec.samples["en-US"];

    setPlaybackOwnerId(spec.id);
    setPlaybackState("loading");

    await voiceAudioController.play({
      text: sampleText,
      profile: {
        ...profile,
        id: spec.id,
        language: lang,
      },
      provider: settings.provider,
      muted: false,
      streamingTts: settings.streamingTts,
      onWarning: (msg) => setNotice(msg),
      onStatusChange: (status) => {
        setPlaybackState(mapControllerStatus(status));
        onActivityChange(status === "playing" || status === "loading" ? "speaking" : "idle");
      },
      onAmplitude: onAmplitudeChange,
      onError: (msg) => {
        setPlaybackState("error");
        setError(msg);
      },
      onDone: () => {
        setPlaybackOwnerId(null);
        setPlaybackState("idle");
        onActivityChange("idle");
        onAmplitudeChange(0);
      },
    });
  };

  return (
    <div
      data-testid="voice-character-studio"
      className={embedded ? "space-y-4" : "mx-auto max-w-5xl px-4 py-6 sm:px-6 space-y-5"}
    >
      {!embedded && (
        <header className="space-y-1.5">
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-white">
            Voice &amp; Character Studio
          </h1>
          <p className="text-xs sm:text-sm text-neutral-400">
            Configure ORION (AETHER), LYRA (AERIS), and SERA (AERIS).
          </p>
        </header>
      )}

      {notice && (
        <div className="rounded-xl border border-sky-500/35 bg-sky-950/25 px-3.5 py-2 text-xs text-sky-200">
          {notice}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-950/25 px-3.5 py-2 text-xs text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Strictly ONLY Three Profiles: ORION (AETHER), LYRA (AERIS), SERA (AERIS) */}
      <div className={embedded ? "grid grid-cols-1 gap-3.5" : "grid grid-cols-1 md:grid-cols-3 gap-4"}>
        {STUDIO_PROFILES.map((spec) => {
          const savedRec = recordings[spec.id];
          const stagedRec = staged[spec.id];
          const hasSaved = Boolean(savedRec?.hasAuthorizedRecording && savedRec.audioUrl);
          const hasRemovableRec = Boolean(stagedRec || hasSaved);
          const isSelected = activeStudioId === spec.id;
          const isRecording = recordingId === spec.id;
          const isSaving = savingId === spec.id;
          const isDeleting = deletingId === spec.id;
          const isAerisDefault = spec.id !== "orion" && (settings.aerisVoice ?? "lyra") === spec.id;
          const currentLang = normalizeStudioLanguage(settings.profiles[spec.id]?.language);

          const isOwner = playbackOwnerId === spec.id;
          const isPlayingAi = isOwner && playbackState === "playing";
          const isPausedAi = isOwner && playbackState === "paused";
          const isLoadingAi = isOwner && playbackState === "loading";

          return (
            <section
              key={spec.id}
              data-testid={`voice-card-${spec.id}`}
              className={`flex flex-col gap-3 rounded-2xl border p-4 transition-colors ${
                isSelected
                  ? "border-sky-400/70 bg-[#0b1328]"
                  : "border-neutral-800 bg-[#0a1020]"
              }`}
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-base font-semibold tracking-wide text-white">
                      {spec.codeName}
                    </h2>
                    <span className="rounded-md border border-sky-500/35 bg-sky-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200">
                      {spec.assistant}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-sky-300">
                    {spec.inspiredLabel}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {spec.id !== "orion" && (
                    <button
                      type="button"
                      data-testid={`default-aeris-${spec.id}`}
                      onClick={() => handleSetAerisDefault(spec.id as "lyra" | "sera")}
                      className={`rounded-lg border px-2 py-1 text-[10px] font-medium cursor-pointer transition-colors ${
                        isAerisDefault
                          ? "border-sky-500/50 bg-sky-500/20 text-sky-200"
                          : "border-neutral-700 bg-black text-neutral-400 hover:text-white"
                      }`}
                    >
                      {isAerisDefault ? "Default" : "Set Default"}
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid={`select-character-${spec.id}`}
                    onClick={() => handleSelectProfile(spec.id)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-sky-600 text-white"
                        : "border border-neutral-700 bg-[#060913] text-neutral-200 hover:border-sky-500/60 hover:text-white"
                    }`}
                  >
                    {isSelected && <Check className="h-3.5 w-3.5" />}
                    <span>{isSelected ? "Active" : "Select"}</span>
                  </button>
                </div>
              </div>

              {/* Clean Voice Actions */}
              <div className="rounded-xl border border-neutral-800/90 bg-[#050914] p-3 space-y-2.5">
                {(stagedRec?.file.name || (hasSaved && savedRec?.fileName)) && (
                  <div className="truncate text-[11px] text-neutral-300">
                    {stagedRec?.file.name ?? savedRec?.fileName}
                  </div>
                )}

                <input
                  ref={(el) => {
                    fileInputsRef.current[spec.id] = el;
                  }}
                  type="file"
                  accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/mp4,audio/m4a,audio/ogg,audio/webm"
                  className="hidden"
                  onChange={(e) => handleUploadSelection(spec, e.target.files?.[0] ?? null)}
                />

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    data-testid={`upload-recording-${spec.id}`}
                    disabled={isSaving || isRecording}
                    onClick={() => fileInputsRef.current[spec.id]?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1.5 text-[11px] font-medium text-sky-200 hover:bg-sky-500/20 cursor-pointer disabled:opacity-45"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload Voice</span>
                  </button>

                  <button
                    type="button"
                    data-testid={`record-voice-${spec.id}`}
                    disabled={isSaving}
                    onClick={() => void handleToggleRecordVoice(spec)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium cursor-pointer disabled:opacity-45 ${
                      isRecording
                        ? "border-rose-400/70 bg-rose-600/25 text-rose-100"
                        : "border-neutral-700 bg-[#0b1120] text-neutral-200 hover:border-sky-500/60 hover:text-white"
                    }`}
                  >
                    {isRecording ? (
                      <Square className="h-3.5 w-3.5 fill-current text-rose-300" />
                    ) : (
                      <Mic className="h-3.5 w-3.5 text-sky-300" />
                    )}
                    <span>{isRecording ? "Stop Rec" : "Record Voice"}</span>
                  </button>

                  <button
                    type="button"
                    data-testid={`save-voice-${spec.id}`}
                    disabled={isSaving || isRecording}
                    onClick={() => void handleSaveVoice(spec)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/25 cursor-pointer disabled:opacity-45"
                  >
                    {isSaving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    <span>Save Voice</span>
                  </button>

                  {hasRemovableRec && (
                    <button
                      type="button"
                      data-testid={`delete-recording-${spec.id}`}
                      disabled={isDeleting || isSaving}
                      onClick={() => void handleRemoveRecording(spec)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2 py-1.5 text-[11px] font-medium text-rose-300 hover:bg-rose-500/20 cursor-pointer disabled:opacity-45"
                      aria-label={`Remove ${spec.codeName} recording`}
                    >
                      {isDeleting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      <span>Remove</span>
                    </button>
                  )}
                </div>

                {/* Play AI Voice + Stop */}
                <div className="flex flex-wrap items-center gap-1.5 border-t border-neutral-800/80 pt-2">
                  <button
                    type="button"
                    data-testid={`preview-ai-${spec.id}`}
                    disabled={isRecording}
                    onClick={() => void handlePlayAiVoice(spec)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-600/20 px-2.5 py-1.5 text-[11px] font-medium text-sky-100 hover:bg-sky-600/30 cursor-pointer disabled:opacity-45"
                  >
                    {isLoadingAi ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-300" />
                    ) : isPlayingAi ? (
                      <Pause className="h-3.5 w-3.5 text-sky-200" />
                    ) : (
                      <Play className="h-3.5 w-3.5 fill-current text-sky-300" />
                    )}
                    <span>
                      {isPlayingAi
                        ? "Pause"
                        : isPausedAi
                        ? "Resume"
                        : `Play ${spec.codeName} (${getShortLangBadge(currentLang)})`}
                    </span>
                  </button>

                  {isOwner && (playbackState === "loading" || playbackState === "playing" || playbackState === "paused") && (
                    <button
                      type="button"
                      data-testid={`stop-playback-${spec.id}`}
                      onClick={() => stopAllPlayback(true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-[11px] font-medium text-neutral-200 hover:border-rose-400 hover:text-white cursor-pointer"
                    >
                      <Square className="h-3 w-3 fill-current text-rose-400" />
                      <span>Stop</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Language */}
              <label className="block space-y-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-neutral-300">
                  <Languages className="h-3.5 w-3.5 text-sky-400" />
                  <span>Language</span>
                </span>
                <select
                  data-testid={`language-select-${spec.id}`}
                  value={currentLang}
                  onChange={(e) =>
                    handleLanguageChange(spec.id, e.target.value as VoiceLanguage)
                  }
                  className="w-full rounded-lg border border-neutral-800 bg-[#060913] px-2.5 py-2 text-xs text-neutral-100 focus:border-sky-500 focus:outline-none"
                >
                  {STUDIO_LANGUAGES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </section>
          );
        })}
      </div>

      {/* Engine & Playback Tuning */}
      <section className="rounded-2xl border border-neutral-800 bg-[#060913] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-white">
            <Sliders className="h-4 w-4 text-sky-400" />
            <span>
              Voice Quality &amp; Playback ({STUDIO_PROFILES.find((c) => c.id === activeStudioId)?.codeName})
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  muted: !settings.muted,
                  updatedAt: Date.now(),
                })
              }
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                settings.muted
                  ? "border-neutral-700 bg-neutral-900 text-neutral-400"
                  : "border-sky-500/50 bg-sky-500/15 text-sky-200"
              }`}
            >
              {settings.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              <span>{settings.muted ? "Muted" : "Speaker ON"}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  autoSpeakReplies: !settings.autoSpeakReplies,
                  updatedAt: Date.now(),
                })
              }
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                settings.autoSpeakReplies
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200"
                  : "border-neutral-700 bg-neutral-900 text-neutral-400"
              }`}
            >
              Auto-Speak: {settings.autoSpeakReplies ? "ON" : "OFF"}
            </button>

            <button
              type="button"
              onClick={handleResetCharacterDefaults}
              className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 py-1 text-[11px] font-medium text-neutral-300 hover:border-sky-500/50 hover:text-white cursor-pointer"
              title="Reset ORION, LYRA & SERA pitch, speed & language to defaults"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px]">
          <label className="space-y-1">
            <div className="flex justify-between text-neutral-300">
              <span>Speed</span>
              <span className="font-mono text-sky-300">{(activeProfile?.speed ?? 1).toFixed(2)}×</span>
            </div>
            <input
              type="range"
              min={0.75}
              max={1.3}
              step={0.01}
              value={activeProfile?.speed ?? 1}
              onChange={(e) => updateProfileField(activeStudioId, "speed", Number(e.target.value))}
              className="w-full accent-sky-400 cursor-pointer"
            />
          </label>
          <label className="space-y-1">
            <div className="flex justify-between text-neutral-300">
              <span>Pitch</span>
              <span className="font-mono text-sky-300">{(activeProfile?.pitch ?? 1).toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.6}
              max={1.35}
              step={0.01}
              value={activeProfile?.pitch ?? 1}
              onChange={(e) => updateProfileField(activeStudioId, "pitch", Number(e.target.value))}
              className="w-full accent-sky-400 cursor-pointer"
            />
          </label>
          <label className="space-y-1">
            <div className="flex justify-between text-neutral-300">
              <span>Volume</span>
              <span className="font-mono text-sky-300">{Math.round((activeProfile?.volume ?? 1) * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={activeProfile?.volume ?? 1}
              onChange={(e) => updateProfileField(activeStudioId, "volume", Number(e.target.value))}
              className="w-full accent-sky-400 cursor-pointer"
            />
          </label>
        </div>
      </section>
    </div>
  );
};
