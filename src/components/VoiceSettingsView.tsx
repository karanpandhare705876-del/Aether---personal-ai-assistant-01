import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Languages,
  Loader2,
  Play,
  Square,
  Trash2,
  Upload,
} from "lucide-react";
import {
  VoiceIdentityId,
  VoiceLanguage,
  VoiceSettingsState,
} from "../types/aether";
import { VoicePlaybackStatus, voiceAudioController } from "../utils/voicePlayer";

interface VoiceSettingsViewProps {
  settings: VoiceSettingsState;
  onUpdateSettings: (next: VoiceSettingsState) => void;
  onAmplitudeChange: (amp: number) => void;
  onActivityChange: (busy: "idle" | "speaking") => void;
  onOpenIntegrations?: () => void;
}

type CharacterVoiceId = "orion" | "lyra" | "sera";

interface CharacterSpec {
  id: CharacterVoiceId;
  name: string;
  assistant: "AETHER" | "AERIS";
}

interface AuthorizedRecordingMeta {
  characterId: CharacterVoiceId;
  characterName: string;
  assistant: "AETHER" | "AERIS";
  hasAuthorizedRecording: boolean;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  updatedAt?: number;
  audioUrl?: string;
}

const CHARACTERS: CharacterSpec[] = [
  { id: "orion", name: "Itachi", assistant: "AETHER" },
  { id: "lyra", name: "Mikasa", assistant: "AERIS" },
  { id: "sera", name: "Hinata", assistant: "AERIS" },
];

const SUPPORTED_LANGUAGES: Array<{ value: VoiceLanguage; label: string }> = [
  { value: "hi-IN", label: "Hindi (हिन्दी)" },
  { value: "en-US", label: "English" },
  { value: "ja-JP", label: "Japanese (日本語)" },
  { value: "mr-IN", label: "Marathi (मराठी)" },
  { value: "ko-KR", label: "Korean (한국어)" },
];

function normalizeSelectedLanguage(lang: VoiceLanguage): VoiceLanguage {
  if (lang === "hi-IN" || lang === "mr-IN" || lang === "ja-JP" || lang === "ko-KR") {
    return lang;
  }
  return "en-US";
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read audio file."));
    reader.readAsDataURL(file);
  });
}

function formatSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const VoiceSettingsView: React.FC<VoiceSettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onAmplitudeChange,
  onActivityChange,
}) => {
  const [recordings, setRecordings] = useState<Partial<Record<CharacterVoiceId, AuthorizedRecordingMeta>>>({});
  const [playingId, setPlayingId] = useState<CharacterVoiceId | null>(null);
  const [playbackStatus, setPlaybackStatus] = useState<VoicePlaybackStatus>("idle");
  const [uploadingId, setUploadingId] = useState<CharacterVoiceId | null>(null);
  const [deletingId, setDeletingId] = useState<CharacterVoiceId | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputsRef = useRef<Partial<Record<CharacterVoiceId, HTMLInputElement | null>>>({});

  const activeCharacterId: CharacterVoiceId =
    settings.activeVoice === "sera"
      ? "sera"
      : settings.activeVoice === "lyra"
      ? "lyra"
      : "orion";

  const loadRecordings = async () => {
    try {
      const resp = await fetch("/api/voice/recordings");
      if (!resp.ok) return;
      const data = (await resp.json()) as { recordings?: AuthorizedRecordingMeta[] };
      if (!Array.isArray(data.recordings)) return;
      const mapped: Partial<Record<CharacterVoiceId, AuthorizedRecordingMeta>> = {};
      for (const rec of data.recordings) {
        mapped[rec.characterId] = rec;
      }
      setRecordings(mapped);
    } catch {
      // Keep UI usable even if status request fails temporarily
    }
  };

  useEffect(() => {
    void loadRecordings();
    return () => {
      voiceAudioController.stop(false);
    };
  }, []);

  const handleSelectCharacter = (id: CharacterVoiceId) => {
    onUpdateSettings({
      ...settings,
      activeVoice: id as VoiceIdentityId,
      aetherVoice: "orion",
      aerisVoice: id === "sera" ? "sera" : id === "lyra" ? "lyra" : settings.aerisVoice ?? "lyra",
      updatedAt: Date.now(),
    });
    setError(null);
    setNotice(`${CHARACTERS.find((c) => c.id === id)?.name} selected.`);
  };

  const handleLanguageChange = (id: CharacterVoiceId, language: VoiceLanguage) => {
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
    const label = SUPPORTED_LANGUAGES.find((l) => l.value === language)?.label ?? language;
    const charName = CHARACTERS.find((c) => c.id === id)?.name ?? "";
    setNotice(`${charName} language set to ${label}.`);
  };

  const handlePreviewToggle = async (char: CharacterSpec) => {
    setError(null);
    setNotice(null);

    if (playingId === char.id && playbackStatus !== "idle") {
      voiceAudioController.stop(false);
      setPlayingId(null);
      setPlaybackStatus("idle");
      onActivityChange("idle");
      onAmplitudeChange(0);
      return;
    }

    const rec = recordings[char.id];
    if (!rec?.hasAuthorizedRecording || !rec.audioUrl) {
      setError(
        `Original voice recording for ${char.name} is not uploaded yet. Upload a licensed recording to preview the original voice.`
      );
      return;
    }

    setPlayingId(char.id);
    await voiceAudioController.playAuthorizedRecording({
      url: rec.audioUrl,
      volume: settings.profiles[char.id]?.volume ?? 1,
      muted: settings.muted,
      voiceIdentity: char.id,
      onStatusChange: (status) => {
        setPlaybackStatus(status);
        onActivityChange(status === "playing" || status === "loading" ? "speaking" : "idle");
      },
      onAmplitude: onAmplitudeChange,
      onError: (msg) => {
        setError(msg);
      },
      onDone: () => {
        setPlayingId(null);
        setPlaybackStatus("idle");
        onActivityChange("idle");
        onAmplitudeChange(0);
      },
    });
  };

  const handleUploadFile = async (char: CharacterSpec, file: File | null) => {
    if (!file) return;
    setError(null);
    setNotice(null);
    if (file.size > 15 * 1024 * 1024) {
      setError("Audio file must be 15 MB or smaller.");
      return;
    }

    setUploadingId(char.id);
    try {
      const dataBase64 = await fileToBase64(file);
      const mimeType = file.type || "audio/mpeg";
      const resp = await fetch(`/api/voice/recordings/${char.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataBase64,
          fileName: file.name,
          mimeType,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        recording?: AuthorizedRecordingMeta;
      };
      if (!resp.ok || !data.recording) {
        throw new Error(data.error || "Could not upload authorized recording.");
      }
      setRecordings((prev) => ({ ...prev, [char.id]: data.recording }));
      setNotice(`Authorized recording saved for ${char.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploadingId(null);
      const input = fileInputsRef.current[char.id];
      if (input) input.value = "";
    }
  };

  const handleDeleteRecording = async (char: CharacterSpec) => {
    setError(null);
    setNotice(null);
    if (playingId === char.id) {
      voiceAudioController.stop(false);
      setPlayingId(null);
      setPlaybackStatus("idle");
      onActivityChange("idle");
      onAmplitudeChange(0);
    }

    setDeletingId(char.id);
    try {
      const resp = await fetch(`/api/voice/recordings/${char.id}`, {
        method: "DELETE",
      });
      const data = (await resp.json()) as { recording?: AuthorizedRecordingMeta; error?: string };
      if (!resp.ok) {
        throw new Error(data.error || "Could not remove recording.");
      }
      if (data.recording) {
        setRecordings((prev) => ({ ...prev, [char.id]: data.recording }));
      }
      setNotice(`Removed recording for ${char.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove recording.");
    } finally {
      setDeletingId(null);
    }
  };

  const missingCount = CHARACTERS.filter((c) => !recordings[c.id]?.hasAuthorizedRecording).length;

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 space-y-5">
      <header className="space-y-1.5">
        <h1 className="font-display text-xl sm:text-2xl font-semibold text-white">
          Voice &amp; Character Studio
        </h1>
        <p className="text-xs sm:text-sm text-neutral-400">
          Select one of the three characters, manage its authorized original voice recording, and choose its spoken language.
        </p>
      </header>

      {missingCount > 0 && (
        <div
          data-testid="missing-original-recordings-notice"
          className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-950/25 px-4 py-3 text-xs text-amber-100"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <p className="leading-relaxed">
            Authorized original voice recordings are not included in this project for licensing reasons. No AI-generated voice is labeled as original. Upload your licensed recording (MP3, WAV, M4A, OGG, or WebM) directly on any character card below.
          </p>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-sky-500/35 bg-sky-950/25 px-4 py-2.5 text-xs text-sky-200">
          {notice}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-950/25 px-4 py-2.5 text-xs text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {CHARACTERS.map((char) => {
          const rec = recordings[char.id];
          const hasRecording = Boolean(rec?.hasAuthorizedRecording && rec.audioUrl);
          const isSelected = activeCharacterId === char.id;
          const isPlaying = playingId === char.id && playbackStatus === "playing";
          const isLoading = playingId === char.id && playbackStatus === "loading";
          const isUploading = uploadingId === char.id;
          const isDeleting = deletingId === char.id;
          const currentLang = normalizeSelectedLanguage(
            settings.profiles[char.id]?.language ?? "en-US"
          );

          return (
            <section
              key={char.id}
              data-testid={`voice-card-${char.id}`}
              className={`flex flex-col justify-between gap-5 rounded-2xl border p-5 transition-colors ${
                isSelected
                  ? "border-sky-500/70 bg-[#0b1326]"
                  : "border-neutral-800 bg-[#0b1120]"
              }`}
            >
              {/* 1. Character Name */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">
                    {char.name}
                  </h2>
                  <p className="text-xs text-sky-300">{char.assistant}</p>
                </div>
                <button
                  type="button"
                  data-testid={`select-character-${char.id}`}
                  onClick={() => handleSelectCharacter(char.id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                    isSelected
                      ? "bg-sky-600 text-white"
                      : "border border-neutral-700 bg-[#060913] text-neutral-200 hover:border-sky-500/60 hover:text-white"
                  }`}
                >
                  {isSelected && <Check className="h-3.5 w-3.5" />}
                  <span>{isSelected ? "Active" : "Select"}</span>
                </button>
              </div>

              {/* 2. Original Voice Recording / Preview */}
              <div className="space-y-3 rounded-xl border border-neutral-800/90 bg-[#060913] p-3.5">
                <div className="text-[11px] font-medium text-neutral-300">
                  Original Voice Recording
                </div>
                <div
                  data-testid={`recording-status-${char.id}`}
                  className={`text-xs ${hasRecording ? "text-emerald-300" : "text-amber-300"}`}
                >
                  {hasRecording
                    ? `Authorized recording ready${rec?.sizeBytes ? ` · ${formatSize(rec.sizeBytes)}` : ""}`
                    : "Not uploaded — authorized original recording unavailable"}
                </div>

                {hasRecording && rec?.fileName && (
                  <div className="truncate text-[11px] text-neutral-400">
                    {rec.fileName}
                  </div>
                )}

                <input
                  ref={(el) => {
                    fileInputsRef.current[char.id] = el;
                  }}
                  type="file"
                  accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/mp4,audio/m4a,audio/ogg,audio/webm"
                  className="hidden"
                  onChange={(e) => void handleUploadFile(char, e.target.files?.[0] ?? null)}
                />

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    data-testid={`preview-recording-${char.id}`}
                    disabled={!hasRecording}
                    onClick={() => void handlePreviewToggle(char)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 bg-[#0b1120] px-3 py-1.5 text-xs font-medium text-neutral-200 hover:border-sky-500/60 hover:text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {isLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                    ) : isPlaying ? (
                      <Square className="h-3.5 w-3.5 fill-current text-rose-400" />
                    ) : (
                      <Play className="h-3.5 w-3.5 fill-current text-sky-400" />
                    )}
                    <span>{isPlaying ? "Stop" : "Preview"}</span>
                  </button>

                  <button
                    type="button"
                    data-testid={`upload-recording-${char.id}`}
                    disabled={isUploading}
                    onClick={() => fileInputsRef.current[char.id]?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/20 cursor-pointer disabled:opacity-50"
                  >
                    {isUploading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    <span>{hasRecording ? "Replace" : "Upload"}</span>
                  </button>

                  {hasRecording && (
                    <button
                      type="button"
                      data-testid={`delete-recording-${char.id}`}
                      disabled={isDeleting}
                      onClick={() => void handleDeleteRecording(char)}
                      aria-label={`Remove ${char.name} recording`}
                      className="inline-flex items-center justify-center rounded-lg border border-rose-500/35 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 cursor-pointer disabled:opacity-50"
                    >
                      {isDeleting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                </div>
              </div>

              {/* 3. Supported Language Selection */}
              <label className="block space-y-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-300">
                  <Languages className="h-3.5 w-3.5 text-sky-400" />
                  <span>Language</span>
                </span>
                <select
                  data-testid={`language-select-${char.id}`}
                  value={currentLang}
                  onChange={(e) => handleLanguageChange(char.id, e.target.value as VoiceLanguage)}
                  className="w-full rounded-lg border border-neutral-800 bg-[#060913] px-3 py-2 text-xs text-neutral-100 focus:border-sky-500 focus:outline-none"
                >
                  {SUPPORTED_LANGUAGES.map((opt) => (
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
    </div>
  );
};
