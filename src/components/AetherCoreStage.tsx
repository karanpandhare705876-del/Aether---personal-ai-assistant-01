import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Boxes,
  ChevronDown,
  ChevronUp,
  Code2,
  Database,
  Eye,
  Loader2,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Pause,
  Play,
  Search,
  Send,
  Sliders,
  Sparkles,
  Square,
  Upload,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  AetherActivityState,
  AnimationSettingsState,
  ChatMessage,
  ChatbotWorkspaceTab,
  CoreVisualMode,
  DeviceAutomationActionMeta,
  HologramCameraPreset,
  HologramExpression,
  InteractionSettingsState,
  VoiceSettingsState,
} from "../types/aether";
import {
  DEFAULT_ANIMATION_SETTINGS,
  DEFAULT_INTERACTION_SETTINGS,
} from "../utils/aether3dAnimation";
import {
  AerisCommandType,
  AerisSpatialState,
  AppVoiceCommandType,
  classifyAutomationVoiceCommand,
  classifyVoiceCommand,
  normalizeVoiceTranscript,
  parseLanguageSwitchCommand,
} from "../utils/aerisVoiceCommands";
import {
  StoredAerisModel,
  StoredCoreVisual,
  clearCustomCoreVisual,
  clearCustomHologramModel,
  loadCustomCoreVisual,
  loadCustomHologramModel,
  saveCustomCoreVisual,
  saveCustomHologramModel,
} from "../utils/assetStorage";
import {
  AdaptiveVad,
  LiveVoiceSessionClient,
  claimMicOwner,
  releaseMicOwner,
  requestEchoCancelledMicStream,
} from "../utils/liveVoiceClient";
import { performanceManager } from "../utils/performanceManager";
import { voiceAudioController } from "../utils/voicePlayer";
import { getActiveVoiceProfile } from "../utils/voiceProfiles";
import { AetherCoreOrb3D } from "./AetherCoreOrb3D";
import { AerisHologram3D } from "./AerisHologram3D";
import { DeviceAutomationCard } from "./DeviceAutomationCard";

interface AetherCoreStageProps {
  mode?: CoreVisualMode;
  onModeChange?: (mode: CoreVisualMode) => void;
  onOpenChatbot?: () => void;
  onOpenWorkspaceTab?: (tab: ChatbotWorkspaceTab) => void;
  onOpenVoiceSettings?: () => void;
  settingsOpen?: boolean;
  onSettingsOpenChange?: (open: boolean) => void;
  activity: AetherActivityState;
  onActivityChange?: (state: AetherActivityState) => void;
  expression?: HologramExpression;
  speechAmplitude?: number;
  onSpeechAmplitude?: (amp: number) => void;
  aerisState: AerisSpatialState;
  onUpdateAerisState: React.Dispatch<React.SetStateAction<AerisSpatialState>>;
  onAerisVoiceCommand?: (cmd: AerisCommandType) => void;
  onAppVoiceCommand?: (command: AppVoiceCommandType, rawText: string) => void;
  voiceSettings?: VoiceSettingsState;
  onUpdateVoiceSettings?: (next: VoiceSettingsState) => void;
  interactionSettings?: InteractionSettingsState;
  onUpdateInteractionSettings?: (next: InteractionSettingsState) => void;
  animationSettings?: AnimationSettingsState;
  onUpdateAnimationSettings?: (next: AnimationSettingsState) => void;
  activeMessages?: ChatMessage[];
  isChatStreaming?: boolean;
  onQuickAsk?: (prompt: string) => Promise<string | null>;
  onInterruptSpeech?: () => void;
  onClearConversation?: () => void;
  muted?: boolean;
  onToggleMute?: () => void;
  preferredLanguage?: string;
  onUpdateAutomation?: (msgId: string, updated: DeviceAutomationActionMeta) => void;
}

interface StageSpeechRec {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { resultIndex?: number; results: ArrayLike<{ isFinal?: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const AetherCoreStage: React.FC<AetherCoreStageProps> = ({
  mode = "core",
  onModeChange,
  onOpenChatbot,
  onOpenWorkspaceTab,
  onOpenVoiceSettings,
  settingsOpen: controlledSettingsOpen,
  onSettingsOpenChange,
  activity,
  onActivityChange,
  expression = "normal",
  speechAmplitude = 0,
  onSpeechAmplitude,
  aerisState,
  onUpdateAerisState,
  onAerisVoiceCommand,
  onAppVoiceCommand,
  voiceSettings,
  onUpdateVoiceSettings,
  interactionSettings = DEFAULT_INTERACTION_SETTINGS,
  onUpdateInteractionSettings,
  animationSettings = DEFAULT_ANIMATION_SETTINGS,
  onUpdateAnimationSettings,
  activeMessages = [],
  isChatStreaming = false,
  onQuickAsk,
  onInterruptSpeech,
  preferredLanguage,
  onUpdateAutomation,
}) => {
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hologramFileRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetRef = useRef<"aeris" | "core">("aeris");
  const [webglError, setWebglError] = useState(false);
  const [cameraPreset] = useState<HologramCameraPreset>("front");
  const [autoOrbit] = useState(true);
  const [resetCameraSignal] = useState(0);
  const [stageInput, setStageInput] = useState("");
  const [stageSending, setStageSending] = useState(false);
  const [replyCaptionOpen, setReplyCaptionOpen] = useState(true);
  const [replyExpanded, setReplyExpanded] = useState(false);

  type StageOverlaySize = "normal" | "compact";
  type StageOverlayVisibility = "transparent" | "full" | "clear";

  const [overlaySize, setOverlaySize] = useState<StageOverlaySize>(() => {
    try {
      const saved = localStorage.getItem("aether_stage_overlay_size");
      return saved === "compact" ? "compact" : "normal";
    } catch {
      return "normal";
    }
  });
  const [overlayVisibility, setOverlayVisibility] = useState<StageOverlayVisibility>(() => {
    try {
      const saved = localStorage.getItem("aether_stage_overlay_visibility");
      if (saved === "full" || saved === "clear" || saved === "transparent") return saved;
    } catch {
      // Ignore storage failures
    }
    return "transparent";
  });

  useEffect(() => {
    try {
      localStorage.setItem("aether_stage_overlay_size", overlaySize);
    } catch {
      // Ignore
    }
  }, [overlaySize]);

  useEffect(() => {
    try {
      localStorage.setItem("aether_stage_overlay_visibility", overlayVisibility);
    } catch {
      // Ignore
    }
  }, [overlayVisibility]);

  const [customAerisModel, setCustomAerisModel] = useState<StoredAerisModel | null>(null);
  const [customCoreVisual, setCustomCoreVisual] = useState<StoredCoreVisual | null>(null);

  const [modelStatus, setModelStatus] = useState<{
    loadedType: "procedural" | "vrm" | "glb" | "image";
    modelName: string;
    error?: string;
  }>({
    loadedType: "procedural",
    modelName: mode === "hologram" ? "AERIS" : "AETHER",
  });

  // Settings Panel state (opened via TopBar Settings icon)
  const [internalSettingsOpen, setInternalSettingsOpen] = useState(false);
  const settingsOpen = controlledSettingsOpen ?? internalSettingsOpen;
  const setSettingsOpen = (open: boolean) => {
    if (!open) setSettingsQuery("");
    setInternalSettingsOpen(open);
    onSettingsOpenChange?.(open);
  };
  const [settingsQuery, setSettingsQuery] = useState("");

  // Character Mic ON/OFF state — controls Core & Hologram voice & live mic listening
  const [micActive, setMicActive] = useState(false);
  const [micAmp, setMicAmp] = useState(0);

  const micStreamRef = useRef<MediaStream | null>(null);
  const micAudioCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number>(0);
  const speechRecRef = useRef<StageSpeechRec | null>(null);
  const liveVoiceRef = useRef<LiveVoiceSessionClient | null>(null);
  const vadRef = useRef<AdaptiveVad>(new AdaptiveVad());
  const micActiveRef = useRef(false);
  const quickAskInFlightRef = useRef(false);
  const lastSpokenTextRef = useRef("");
  micActiveRef.current = micActive;
  const STAGE_MIC_OWNER = "aether-core-stage-mic";

  const pointerTapRef = useRef<{
    startX: number;
    startY: number;
    pointerDown: boolean;
    travel: number;
  }>({
    startX: 0,
    startY: 0,
    pointerDown: false,
    travel: 0,
  });

  const isHologram = mode === "hologram";
  const combinedAmplitude = Math.max(speechAmplitude, micAmp);
  const effectiveActivity: AetherActivityState =
    micActive && activity === "idle" ? "listening" : activity;

  const latestAssistantMsg = useMemo(() => {
    const rev = [...activeMessages].reverse();
    return rev.find(
      (m) =>
        m.role === "assistant" &&
        (m.content.trim().length > 0 || m.error || m.deviceAutomation?.isCommand)
    );
  }, [activeMessages]);

  const latestSyncedReply = (
    latestAssistantMsg?.content.trim() ||
    latestAssistantMsg?.error ||
    ""
  )
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/(^|\s)_([^_\n]+)_(?=\s|[.,!?]|$)/g, "$1$2");

  const latestAutomation = useMemo(() => {
    const rev = [...activeMessages].reverse();
    const lastAssistant = rev.find((m) => m.role === "assistant");
    return lastAssistant?.deviceAutomation?.isCommand && !lastAssistant.isStreaming
      ? { id: lastAssistant.id, automation: lastAssistant.deviceAutomation }
      : null;
  }, [activeMessages]);

  const lastAutoOpenedIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!latestAssistantMsg?.id) return;
    if (lastAutoOpenedIdRef.current !== latestAssistantMsg.id) {
      lastAutoOpenedIdRef.current = latestAssistantMsg.id;
      setReplyCaptionOpen(true);
    }
  }, [latestAssistantMsg?.id]);

  const syncedTurnCount = activeMessages.length;

  // Load persisted custom AERIS hologram and custom AETHER Core visual from IndexedDB
  useEffect(() => {
    let mounted = true;
    void Promise.all([
      loadCustomHologramModel("aeris"),
      loadCustomCoreVisual(),
    ]).then(([aerisMod, coreVis]) => {
      if (!mounted) return;
      if (aerisMod) setCustomAerisModel(aerisMod);
      if (coreVis) setCustomCoreVisual(coreVis);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const stopStageMicrophone = (muteVoice = true) => {
    if (liveVoiceRef.current) {
      liveVoiceRef.current.stop();
      liveVoiceRef.current = null;
    }
    if (speechRecRef.current) {
      const rec = speechRecRef.current;
      speechRecRef.current = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // Ignore stop race
      }
    }
    if (micRafRef.current) {
      cancelAnimationFrame(micRafRef.current);
      micRafRef.current = 0;
    }
    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }
    if (micAudioCtxRef.current) {
      void micAudioCtxRef.current.close().catch(() => {});
      micAudioCtxRef.current = null;
    }
    vadRef.current.reset();
    releaseMicOwner(STAGE_MIC_OWNER);
    setMicAmp(0);
    setMicActive(false);

    if (muteVoice) {
      voiceAudioController.stop();
      onSpeechAmplitude?.(0);
      onActivityChange?.("idle");
      if (voiceSettings && onUpdateVoiceSettings && !voiceSettings.muted) {
        onUpdateVoiceSettings({ ...voiceSettings, muted: true });
      }
    }
  };

  useEffect(() => {
    if (liveVoiceRef.current?.isActive() && voiceSettings) {
      const activeProf = getActiveVoiceProfile(voiceSettings);
      liveVoiceRef.current.switchVoice(
        activeProf.id,
        voiceSettings.conversationStyle ?? "natural",
        activeProf.language
      );
      liveVoiceRef.current.updateGain(activeProf.volume, voiceSettings.muted);
    }
  }, [voiceSettings?.activeVoice, voiceSettings?.conversationStyle, voiceSettings?.muted]);

  useEffect(() => {
    return () => {
      stopStageMicrophone(false);
    };
  }, []);

  const startStageSpeechListener = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => StageSpeechRec;
      webkitSpeechRecognition?: new () => StageSpeechRec;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec || speechRecRef.current) return;

    try {
      const rec = new Rec();
      rec.continuous = true;
      rec.interimResults = true;
      const activeProf = voiceSettings
        ? voiceSettings.profiles[voiceSettings.activeVoice]
        : undefined;
      rec.lang =
        activeProf?.language && activeProf.language !== "auto"
          ? activeProf.language
          : preferredLanguage && preferredLanguage !== "auto"
          ? preferredLanguage
          : "en-IN";

      rec.onresult = (ev) => {
        if (!micActiveRef.current) return;
        const lastIdx = ev.results.length - 1;
        const item = ev.results[lastIdx];
        const rawSpoken = item?.[0]?.transcript?.trim() ?? "";
        if (!rawSpoken) return;

        const normalized = normalizeVoiceTranscript(rawSpoken);
        const spoken = normalized.cleaned;
        vadRef.current.setHangTimeMs(normalized.looksIncomplete ? 1400 : 650);

        // Real-time voice barge-in interruption: stop AI playback immediately if user speaks over AI
        if (voiceAudioController.isPlaying() && voiceSettings?.bargeInEnabled !== false) {
          const lowerSpoken = spoken.toLowerCase();
          const lastSpoken = lastSpokenTextRef.current.toLowerCase();
          const wordCount = spoken.split(/\s+/).length;
          const looksLikeEcho = lastSpoken.length > 0 && lastSpoken.includes(lowerSpoken);
          if (!looksLikeEcho && (wordCount >= 2 || /^(stop|wait|ruko|hey|pause)$/i.test(lowerSpoken))) {
            voiceAudioController.stop(false);
            onSpeechAmplitude?.(0);
            onActivityChange?.("listening");
          }
          if (!item?.isFinal || looksLikeEcho) return;
        }

        if (!item?.isFinal) return;

        const langSwitch = parseLanguageSwitchCommand(spoken);
        if (langSwitch && voiceSettings && onUpdateVoiceSettings) {
          const activeId = voiceSettings.activeVoice;
          onUpdateVoiceSettings({
            ...voiceSettings,
            profiles: {
              ...voiceSettings.profiles,
              [activeId]: {
                ...voiceSettings.profiles[activeId],
                language: langSwitch.locale,
              },
            },
            updatedAt: Date.now(),
          });
          lastSpokenTextRef.current = langSwitch.confirmation;
          if (!voiceSettings.muted && voiceSettings.autoSpeakReplies) {
            const updatedProf = {
              ...getActiveVoiceProfile(voiceSettings),
              language: langSwitch.locale,
            };
            onActivityChange?.("speaking");
            void voiceAudioController.play({
              text: langSwitch.confirmation,
              profile: updatedProf,
              provider: voiceSettings.provider,
              muted: false,
              onAmplitude: onSpeechAmplitude,
              onDone: () => {
                onSpeechAmplitude?.(0);
                onActivityChange?.("idle");
              },
            });
          }
          return;
        }

        const classified = classifyVoiceCommand(spoken);
        if (classified && spoken.split(/\s+/).length <= 8) {
          if (classified.kind === "spatial") {
            onAerisVoiceCommand?.(classified.command);
            return;
          }
          if (classified.kind === "app") {
            onAppVoiceCommand?.(classified.command, spoken);
            return;
          }
        }

        const autoCmd = classifyAutomationVoiceCommand(spoken);
        if (autoCmd?.action === "navigate_aether") {
          const lowerQ = autoCmd.query.toLowerCase();
          if (lowerQ.includes("voice")) {
            onOpenVoiceSettings?.();
            return;
          }
          if (lowerQ.includes("image") || lowerQ.includes("3d") || lowerQ.includes("creation")) {
            onOpenWorkspaceTab?.("images");
            return;
          }
          if (lowerQ.includes("ide")) {
            onOpenWorkspaceTab?.("ide");
            return;
          }
        }

        if (onQuickAsk && !quickAskInFlightRef.current) {
          quickAskInFlightRef.current = true;
          voiceAudioController.stop(false);
          onActivityChange?.("thinking");
          void onQuickAsk(spoken)
            .then((answer) => {
              if (answer) lastSpokenTextRef.current = answer;
            })
            .finally(() => {
              quickAskInFlightRef.current = false;
              if (
                interactionSettings.micMode === "push_to_talk" ||
                voiceSettings?.continuousConversation === false
              ) {
                stopStageMicrophone(false);
              }
            });
        }
      };

      rec.onerror = () => {
        speechRecRef.current = null;
      };

      rec.onend = () => {
        speechRecRef.current = null;
        if (micActiveRef.current && voiceSettings?.continuousConversation !== false) {
          setTimeout(() => {
            if (micActiveRef.current) startStageSpeechListener();
          }, 350);
        }
      };

      speechRecRef.current = rec;
      rec.start();
    } catch {
      speechRecRef.current = null;
    }
  };

  const startLocalContinuousVoice = async () => {
    if (!micActiveRef.current) return;
    startStageSpeechListener();

    if (!navigator.mediaDevices?.getUserMedia || !claimMicOwner(STAGE_MIC_OWNER)) {
      return;
    }

    try {
      const stream = await requestEchoCancelledMicStream({
        echoCancellation: voiceSettings?.echoCancellation !== false,
        noiseSuppression: voiceSettings?.noiseSuppression !== false,
        autoGainControl: true,
        sampleRate: 16000,
      });
      if (!micActiveRef.current) {
        for (const t of stream.getTracks()) t.stop();
        releaseMicOwner(STAGE_MIC_OWNER);
        return;
      }
      const liveTrack = stream.getAudioTracks().find((t) => t.readyState === "live");
      if (!liveTrack) {
        for (const t of stream.getTracks()) t.stop();
        releaseMicOwner(STAGE_MIC_OWNER);
        return;
      }

      liveTrack.onended = () => {
        stopStageMicrophone(true);
      };

      micStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        micAudioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);

        const sampleMic = () => {
          if (!micStreamRef.current) return;
          analyser.getByteTimeDomainData(data);
          let sumSq = 0;
          for (let i = 0; i < data.length; i++) {
            const norm = (data[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / data.length);
          const vadRes = vadRef.current.processRms(
            rms,
            Date.now(),
            voiceAudioController.isPlaying()
          );
          if (vadRes.bargeIn && voiceSettings?.bargeInEnabled !== false) {
            voiceAudioController.stop(false);
            onSpeechAmplitude?.(0);
            onActivityChange?.("listening");
          }
          setMicAmp(vadRes.normalizedLevel);
          micRafRef.current = requestAnimationFrame(sampleMic);
        };
        micRafRef.current = requestAnimationFrame(sampleMic);
      }
    } catch {
      releaseMicOwner(STAGE_MIC_OWNER);
      // Keep voice unmuted even if browser mic capture is unavailable/denied
    }
  };

  const handleToggleMicrophone = async () => {
    if (interactionSettings.micMode === "disabled") return;
    if (micActive) {
      stopStageMicrophone(true);
      return;
    }

    // Turn Character Mic ON and unmute Hologram & Core voice immediately
    setMicActive(true);
    const activeProf = voiceSettings ? getActiveVoiceProfile(voiceSettings) : undefined;
    if (voiceSettings && onUpdateVoiceSettings && activeProf) {
      const updated: VoiceSettingsState = {
        ...voiceSettings,
        muted: false,
        activeVoice: activeProf.id,
      };
      onUpdateVoiceSettings(updated);
      voiceAudioController.updateGain(activeProf.volume, false);
    }

    // Prefer genuine Gemini 4 Live WebSocket session when enabled; automatically fall back
    // to local continuous SpeechRecognition + echo-cancelled VAD when key is unset or offline.
    if (voiceSettings?.liveModeEnabled !== false && activeProf) {
      const liveClient = new LiveVoiceSessionClient();
      liveVoiceRef.current = liveClient;
      const historySummary = activeMessages
        .slice(-4)
        .map((m) => `${m.role}: ${m.content.slice(0, 140)}`)
        .join("\n");

      const connected = await liveClient.start(
        {
          mode: "conversation",
          voiceIdentity: activeProf.id,
          language: activeProf.language,
          conversationStyle: voiceSettings?.conversationStyle ?? "natural",
          historySummary,
          echoCancellation: voiceSettings?.echoCancellation !== false,
          noiseSuppression: voiceSettings?.noiseSuppression !== false,
          bargeInEnabled: voiceSettings?.bargeInEnabled !== false,
          volume: activeProf.volume,
          muted: false,
        },
        {
          onStatus: (status) => {
            if (!micActiveRef.current) return;
            if (status === "live") {
              onActivityChange?.("listening");
            }
          },
          onUnavailable: () => {
            if (liveVoiceRef.current === liveClient) {
              liveVoiceRef.current = null;
            }
            if (micActiveRef.current) {
              void startLocalContinuousVoice();
            }
          },
          onAudioAmplitude: (amp) => {
            onSpeechAmplitude?.(amp);
            if (amp > 0.05) onActivityChange?.("speaking");
          },
          onMicAmplitude: (amp) => {
            setMicAmp(amp);
          },
          onInterrupted: () => {
            onSpeechAmplitude?.(0);
            onActivityChange?.("listening");
          },
          onTurnComplete: () => {
            if (micActiveRef.current) onActivityChange?.("listening");
          },
          onToolCall: (call) => {
            if (call.action === "switch_voice") {
              onAppVoiceCommand?.("switch_voice", `switch to ${call.query} voice`);
            } else if (call.action === "navigate_aether" && call.query.toLowerCase().includes("voice")) {
              onOpenVoiceSettings?.();
            } else if (
              call.action === "navigate_aether" &&
              /image|3d|creation/i.test(call.query)
            ) {
              onOpenWorkspaceTab?.("images");
            } else if (onQuickAsk && !call.requiresConfirmation) {
              void onQuickAsk(call.query);
            } else if (onQuickAsk && call.requiresConfirmation) {
              void onQuickAsk(`Please confirm before executing: ${call.query}`);
            }
          },
        }
      );

      if (connected || !micActiveRef.current) {
        return;
      }
    }

    await startLocalContinuousVoice();
  };

  const handleStageTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = stageInput.trim();
    if (!clean || !onQuickAsk || stageSending || isChatStreaming) return;

    const classified = classifyVoiceCommand(clean);
    if (classified?.kind === "spatial" && clean.split(/\s+/).length <= 6) {
      setStageInput("");
      onAerisVoiceCommand?.(classified.command);
      return;
    }

    setStageInput("");
    setStageSending(true);
    setReplyCaptionOpen(true);
    try {
      const answer = await onQuickAsk(clean);
      if (answer) {
        lastSpokenTextRef.current = answer;
      }
    } finally {
      setStageSending(false);
    }
  };

  // Fallback 2D Core canvas ONLY if WebGL context cannot be created
  useEffect(() => {
    if (!webglError) return;
    const canvas = fallbackCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    let time = 0;
    const qualityProfile = performanceManager.getQualityProfile();
    const particles = Array.from({ length: qualityProfile.particleCount }, (_, idx) => ({
      angle: (idx / qualityProfile.particleCount) * Math.PI * 2,
      radius: 86 + (idx % 6) * 14,
      speed: (0.0045 + (idx % 4) * 0.0018) * (idx % 2 === 0 ? 1 : -1),
      size: 1.0 + (idx % 3) * 0.65,
      alpha: 0.36 + (idx % 4) * 0.14,
      isWhite: idx % 4 === 0,
    }));

    const render = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(280, rect.width);
      const height = Math.max(240, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      time += 0.018;
      const baseR = Math.min(width, height) * 0.31;
      const cx = width / 2;
      const cy = height / 2;

      for (let arc = 0; arc < 4; arc++) {
        const start = time * (1 + arc * 0.25) * (arc % 2 === 0 ? 1 : -1);
        ctx.beginPath();
        ctx.arc(cx, cy, baseR + 6 + arc * 8, start, start + Math.PI * 0.75);
        ctx.strokeStyle = arc === 0 ? "rgba(255,255,255,0.88)" : "rgba(56,189,248,0.78)";
        ctx.lineWidth = arc === 0 ? 2 : 1.25;
        ctx.stroke();
      }
      for (const p of particles) {
        p.angle += p.speed;
        const r = (p.radius / 145) * baseR;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(p.angle) * r, cy + Math.sin(p.angle) * r, p.size, 0, Math.PI * 2);
        ctx.fillStyle = p.isWhite ? "rgba(240,249,255,0.75)" : `rgba(56,189,248,${p.alpha})`;
        ctx.fill();
      }
      animId = requestAnimationFrame(render);
    };
    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [webglError]);

  const handleIdentitySwitch = () => {
    setModelStatus((prev) => (prev.error ? { ...prev, error: undefined } : prev));
    onModeChange?.(isHologram ? "core" : "hologram");
  };

  const handleStagePointerDownCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest("button, input, label, form, [data-testid='unified-stage-bar']")) return;

    const pt = pointerTapRef.current;
    pt.pointerDown = true;
    pt.startX = e.clientX;
    pt.startY = e.clientY;
    pt.travel = 0;
  };

  const handleStagePointerMoveCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = pointerTapRef.current;
    if (!pt.pointerDown) return;
    pt.travel = Math.hypot(e.clientX - pt.startX, e.clientY - pt.startY);
  };

  const handleStagePointerUpCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement | null;
    const pt = pointerTapRef.current;
    const wasTapOnCoreStage =
      pt.pointerDown &&
      pt.travel < 8 &&
      !targetEl?.closest("button, input, label, form, [data-testid='unified-stage-bar']");

    pt.pointerDown = false;

    // Wake from sleeping if tapped, or tap Core to open AERIS Hologram
    if (wasTapOnCoreStage && activity === "sleeping") {
      onActivityChange?.("waking");
      window.setTimeout(() => {
        onActivityChange?.("idle");
      }, 1100);
      return;
    }

    if (wasTapOnCoreStage && !isHologram) {
      onModeChange?.("hologram");
    }
  };

  const triggerHologramUpload = (target: "aeris" | "core") => {
    uploadTargetRef.current = target;
    hologramFileRef.current?.click();
  };

  const handleHologramFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const target = uploadTargetRef.current;
    const lower = file.name.toLowerCase();
    const isModel3d =
      lower.endsWith(".vrm") || lower.endsWith(".glb") || lower.endsWith(".gltf");
    const isImage =
      file.type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(lower);

    if (!isModel3d && !isImage) {
      setModelStatus((prev) => ({
        ...prev,
        error: "Upload a .vrm, .glb, or image (.png/.jpg/.webp) hologram file.",
      }));
      return;
    }

    if (file.size > 65 * 1024 * 1024) {
      setModelStatus((prev) => ({
        ...prev,
        error: "Hologram file exceeds 65 MB limit.",
      }));
      return;
    }

    try {
      if (target === "core") {
        if (lower.endsWith(".vrm")) {
          setModelStatus((prev) => ({
            ...prev,
            error: "AETHER Core supports .glb or image (.png/.jpg/.webp) visuals.",
          }));
          return;
        }
        let storedCore: StoredCoreVisual;
        if (isModel3d) {
          const buffer = await file.arrayBuffer();
          storedCore = {
            name: file.name,
            format: "glb",
            mimeType: file.type || "model/gltf-binary",
            buffer,
            updatedAt: Date.now(),
          };
        } else {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result ?? ""));
            reader.onerror = () => reject(new Error("Could not read image file."));
            reader.readAsDataURL(file);
          });
          storedCore = {
            name: file.name,
            format: "image",
            mimeType: file.type || "image/png",
            dataUrl,
            updatedAt: Date.now(),
          };
        }
        await saveCustomCoreVisual(storedCore);
        setCustomCoreVisual(storedCore);
        onModeChange?.("core");
        setModelStatus({
          loadedType: storedCore.format,
          modelName: storedCore.name,
        });
        return;
      }

      let stored: StoredAerisModel;
      if (isModel3d) {
        const buffer = await file.arrayBuffer();
        stored = {
          name: file.name,
          format: lower.endsWith(".vrm") ? "vrm" : "glb",
          buffer,
          updatedAt: Date.now(),
        };
      } else {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result ?? ""));
          reader.onerror = () => reject(new Error("Could not read image file."));
          reader.readAsDataURL(file);
        });
        stored = {
          name: file.name,
          format: "image",
          dataUrl,
          updatedAt: Date.now(),
        };
      }

      await saveCustomHologramModel(stored, "aeris");
      setCustomAerisModel(stored);
      onModeChange?.("hologram");
      setModelStatus({
        loadedType: stored.format,
        modelName: stored.name,
      });
    } catch (err) {
      setModelStatus((prev) => ({
        ...prev,
        error:
          err instanceof Error
            ? `Failed to load hologram: ${err.message}`
            : "Failed to load hologram.",
      }));
    }
  };

  return (
    <section
      id="core-stage"
      className="relative flex-1 w-full min-h-0 overflow-hidden"
    >
      <input
        ref={hologramFileRef}
        type="file"
        accept=".vrm,.glb,.gltf,image/*"
        onChange={handleHologramFileSelect}
        className="hidden"
      />

      {/* Full-Screen Unified Interactive AETHER Core <-> AERIS 3D Hologram Stage */}
      <div
        data-testid="aether-orb-stage"
        data-mode={mode}
        data-identity={isHologram ? "AERIS" : "AETHER"}
        data-activity={effectiveActivity}
        data-expression={expression}
        onPointerDownCapture={handleStagePointerDownCapture}
        onPointerMoveCapture={handleStagePointerMoveCapture}
        onPointerUpCapture={handleStagePointerUpCapture}
        onPointerCancelCapture={() => {
          pointerTapRef.current.pointerDown = false;
        }}
        className="relative flex h-full w-full items-center justify-center overflow-hidden select-none bg-[radial-gradient(circle_at_50%_45%,rgba(56,189,248,0.14)_0%,#02040a_58%,#000000_100%)]"
      >
        {/* Dedicated 3D AETHER Core Orb vs AERIS 3D Hologram */}
        {!webglError ? (
          <div className="relative z-20 h-full w-full">
            {!isHologram ? (
              <AetherCoreOrb3D
                activity={effectiveActivity}
                speechAmplitude={combinedAmplitude}
                aerisState={aerisState}
                autoOrbit={autoOrbit}
                cameraPreset={cameraPreset}
                resetSignal={resetCameraSignal}
                customCoreVisual={customCoreVisual}
                animationSettings={animationSettings}
                onModelStatusChange={(st) => {
                  setModelStatus(st);
                  if (st.error?.includes("WebGL renderer unavailable")) {
                    setWebglError(true);
                  }
                }}
              />
            ) : (
              <AerisHologram3D
                activity={effectiveActivity}
                expression={expression}
                speechAmplitude={combinedAmplitude}
                aerisState={aerisState}
                autoOrbit={autoOrbit}
                cameraPreset={cameraPreset}
                resetSignal={resetCameraSignal}
                customModel={customAerisModel}
                customCoreVisual={customCoreVisual}
                animationSettings={animationSettings}
                onModelStatusChange={(st) => {
                  setModelStatus(st);
                  if (st.error?.includes("WebGL renderer unavailable")) {
                    setWebglError(true);
                  }
                }}
              />
            )}
          </div>
        ) : (
          <canvas
            ref={fallbackCanvasRef}
            className="relative z-20 h-full w-full pointer-events-none"
          />
        )}

        {/* Unified Direct Conversation & Interface Bar (No backdrop-blur over WebGL) */}
        {(() => {
          const isCompactOverlay = overlaySize === "compact";
          const overlaySurfaceClass =
            overlayVisibility === "full"
              ? "border-sky-500/35 bg-[#060914]/95 shadow-[0_8px_28px_rgba(0,0,0,0.8)]"
              : overlayVisibility === "clear"
              ? "border-transparent bg-transparent shadow-none opacity-45 hover:opacity-100 focus-within:opacity-100 transition-opacity"
              : "border-sky-400/20 bg-black/20 shadow-[0_4px_18px_rgba(0,0,0,0.28)]";
          const overlayPillGroupClass =
            overlayVisibility === "full"
              ? "border-neutral-800 bg-black"
              : overlayVisibility === "clear"
              ? "border-white/15 bg-black/15"
              : "border-sky-400/20 bg-black/30";
          const overlayChipClass =
            overlayVisibility === "full"
              ? "border-neutral-800 bg-black text-neutral-300"
              : overlayVisibility === "clear"
              ? "border-white/15 bg-black/20 text-white/85"
              : "border-sky-400/20 bg-black/30 text-neutral-200";
          const cycleVisibility = () => {
            setOverlayVisibility((prev) =>
              prev === "transparent" ? "full" : prev === "full" ? "clear" : "transparent"
            );
          };
          const visibilityLabel =
            overlayVisibility === "full"
              ? "Full Visibility"
              : overlayVisibility === "clear"
              ? "Full Transparency"
              : "Transparent";

          const activeCharacterLabel =
            voiceSettings?.activeVoice === "sera"
              ? "Hinata"
              : voiceSettings?.activeVoice === "lyra"
              ? "Mikasa"
              : "Itachi";
          const speakerEnabled = voiceSettings
            ? !voiceSettings.muted && voiceSettings.autoSpeakReplies
            : false;

          return (
            <div
              data-testid="unified-stage-bar"
              data-overlay-size={overlaySize}
              data-overlay-visibility={overlayVisibility}
              className={`pointer-events-auto absolute inset-x-0 bottom-0 z-30 mx-auto w-full ${
                replyExpanded
                  ? "max-w-2xl space-y-1.5"
                  : isCompactOverlay
                  ? "max-w-lg space-y-1"
                  : "max-w-xl space-y-1.5"
              } px-3 pb-[calc(0.65rem+env(safe-area-inset-bottom))] pt-1`}
            >
              {modelStatus.error && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-950/95 px-3 py-1 text-center text-[11px] text-rose-200">
                  {modelStatus.error}
                </div>
              )}

              {/* Expandable Reply Caption (Red-marked utility row removed for clean view) */}
              {(latestSyncedReply || latestAutomation) && replyCaptionOpen ? (
                <div
                  data-testid="stage-pink-overlay"
                  className={`rounded-2xl border ${
                    replyExpanded
                      ? "border-sky-500/45 bg-[#060914]/95 shadow-[0_12px_36px_rgba(0,0,0,0.85)]"
                      : overlaySurfaceClass
                  } px-3 py-2`}
                >
                  <div
                    data-testid="stage-latest-reply"
                    className={`${
                      replyExpanded
                        ? "max-h-[56vh] text-sm"
                        : isCompactOverlay
                        ? "max-h-[24vh] text-[11px]"
                        : "max-h-[38vh] text-xs"
                    } overflow-y-auto overscroll-contain text-neutral-100`}
                  >
                    <div className="mb-1 flex items-center justify-between gap-2 text-[11px] font-medium text-sky-300">
                      <span>
                        {isHologram ? "AERIS" : "AETHER"} · {activeCharacterLabel} · {effectiveActivity}
                      </span>
                      <div className="flex items-center gap-1">
                        {activity === "speaking" && onInterruptSpeech && (
                          <button
                            type="button"
                            data-testid="stage-interrupt-btn"
                            onClick={onInterruptSpeech}
                            title="Stop speaking"
                            className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-950/80 px-1.5 py-0.5 text-[10px] text-rose-200 hover:bg-rose-900 cursor-pointer"
                          >
                            <Square className="h-2.5 w-2.5 fill-current" />
                            <span>Stop</span>
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid="stage-reply-expand-btn"
                          onClick={() => setReplyExpanded((prev) => !prev)}
                          title={replyExpanded ? "Collapse reply" : "Expand full reply"}
                          aria-label={replyExpanded ? "Collapse reply" : "Expand full reply"}
                          className="rounded-md p-1 text-neutral-300 hover:bg-white/10 hover:text-white cursor-pointer"
                        >
                          {replyExpanded ? (
                            <Minimize2 className="h-3.5 w-3.5" />
                          ) : (
                            <Maximize2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          data-testid="stage-overlay-visibility-btn"
                          onClick={cycleVisibility}
                          title={`Surface: ${visibilityLabel}`}
                          aria-label={`Surface visibility: ${visibilityLabel}`}
                          className="rounded-md p-1 text-neutral-300 hover:bg-white/10 hover:text-white cursor-pointer"
                        >
                          <Eye
                            className={`h-3.5 w-3.5 ${
                              overlayVisibility === "full"
                                ? "text-sky-300"
                                : overlayVisibility === "clear"
                                ? "text-neutral-300"
                                : "text-emerald-300"
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => setReplyCaptionOpen(false)}
                          aria-label="Hide reply caption"
                          className="rounded-md p-1 text-neutral-300 hover:bg-white/10 hover:text-white cursor-pointer"
                        >
                          <ChevronDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    {latestSyncedReply && (
                      <p
                        className={`${
                          replyExpanded
                            ? "line-clamp-none whitespace-pre-wrap"
                            : isCompactOverlay
                            ? "line-clamp-2"
                            : "line-clamp-3"
                        } leading-relaxed text-neutral-100 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]`}
                      >
                        {latestSyncedReply}
                      </p>
                    )}
                    {latestAutomation && (
                      <DeviceAutomationCard
                        automation={latestAutomation.automation}
                        executionKey={latestAutomation.id}
                        compact
                        onOpenIdeWorkspace={
                          onOpenWorkspaceTab
                            ? () => onOpenWorkspaceTab("ide")
                            : undefined
                        }
                        onUpdateAutomation={
                          onUpdateAutomation
                            ? (updated) => onUpdateAutomation(latestAutomation.id, updated)
                            : undefined
                        }
                      />
                    )}
                  </div>
                </div>
              ) : latestSyncedReply && !replyCaptionOpen ? (
                <div className="flex justify-start">
                  <button
                    type="button"
                    data-testid="stage-show-reply-btn"
                    onClick={() => setReplyCaptionOpen(true)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:border-sky-400 cursor-pointer ${overlayChipClass}`}
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                    <span>Show Reply</span>
                  </button>
                </div>
              ) : null}

              {/* Direct Text + Independent Mic & Speaker Input Bar */}
              <form
                onSubmit={handleStageTextSubmit}
                className={`flex items-center gap-1.5 rounded-2xl border p-1.5 ${
                  overlayVisibility === "clear"
                    ? "border-white/15 bg-black/25"
                    : overlayVisibility === "transparent"
                    ? "border-sky-500/25 bg-[#060914]/75"
                    : "border-sky-500/30 bg-[#060914]/95 shadow-[0_8px_32px_rgba(0,0,0,0.75)]"
                }`}
              >
                <button
                  type="button"
                  data-testid="stage-mic-btn"
                  disabled={interactionSettings.micMode === "disabled"}
                  onClick={() => void handleToggleMicrophone()}
                  title={
                    interactionSettings.micMode === "disabled"
                      ? "Microphone disabled in settings"
                      : micActive
                      ? "Turn microphone off"
                      : "Turn microphone on"
                  }
                  aria-label={micActive ? "Turn microphone off" : "Turn microphone on"}
                  aria-pressed={micActive}
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    micActive
                      ? "border-emerald-400/70 bg-emerald-600/25 text-emerald-200"
                      : "border-neutral-800 bg-black/80 text-neutral-300 hover:border-sky-400 hover:text-white"
                  }`}
                >
                  {micActive ? (
                    <Mic className="h-4 w-4 animate-pulse" />
                  ) : (
                    <MicOff className="h-4 w-4" />
                  )}
                </button>

                {voiceSettings && onUpdateVoiceSettings && (
                  <button
                    type="button"
                    data-testid="stage-speaker-btn"
                    onClick={() => {
                      const enableNext = !speakerEnabled;
                      if (!enableNext) {
                        voiceAudioController.stop(false);
                        onSpeechAmplitude?.(0);
                        onActivityChange?.("idle");
                      }
                      onUpdateVoiceSettings({
                        ...voiceSettings,
                        muted: !enableNext,
                        autoSpeakReplies: enableNext,
                        updatedAt: Date.now(),
                      });
                    }}
                    title={speakerEnabled ? "Mute spoken replies" : "Enable spoken replies"}
                    aria-label={speakerEnabled ? "Mute spoken replies" : "Enable spoken replies"}
                    aria-pressed={speakerEnabled}
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                      speakerEnabled
                        ? "border-sky-400/70 bg-sky-600/25 text-sky-200"
                        : "border-neutral-800 bg-black/80 text-neutral-400 hover:border-sky-400 hover:text-white"
                    }`}
                  >
                    {speakerEnabled ? (
                      <Volume2 className="h-4 w-4" />
                    ) : (
                      <VolumeX className="h-4 w-4" />
                    )}
                  </button>
                )}

                <input
                  type="text"
                  data-testid="stage-chat-input"
                  value={stageInput}
                  onChange={(e) => setStageInput(e.target.value)}
                  placeholder={
                    interactionSettings.paused
                      ? "Conversation paused — type to resume..."
                      : isHologram
                      ? `Talk or type with ${activeCharacterLabel}...`
                      : `Ask ${activeCharacterLabel} directly...`
                  }
                  className="min-w-0 flex-1 rounded-xl border border-neutral-800 bg-black/85 px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-sky-400/60 focus:outline-none"
                />

                <button
                  type="submit"
                  data-testid="stage-chat-send"
                  disabled={!stageInput.trim() || stageSending || isChatStreaming}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500 text-white hover:bg-sky-400 disabled:opacity-40 cursor-pointer transition-colors"
                  aria-label="Send message"
                >
                  {stageSending || isChatStreaming ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </button>
              </form>
            </div>
          );
        })()}
      </div>

      {/* Stage Settings Panel (opened via TopBar Settings icon) */}
      {settingsOpen && (() => {
        const q = settingsQuery.trim().toLowerCase();
        const showHologramCard =
          !q ||
          "upload or change hologram".includes(q) ||
          "aeris hologram".includes(q) ||
          "aether hologram".includes(q);
        const showOverlayCard =
          !q ||
          "overlay".includes(q) ||
          "size".includes(q) ||
          "compact".includes(q) ||
          "visibility".includes(q) ||
          "transparent".includes(q) ||
          "transparency".includes(q);
        const systemItems: Array<{
          key: string;
          label: string;
          icon: React.ComponentType<{ className?: string }>;
          spanTwo?: boolean;
          onClick: () => void;
        }> = [
          {
            key: "voice",
            label: "Voice & Character",
            icon: Sliders,
            onClick: () => {
              setSettingsOpen(false);
              onOpenVoiceSettings?.();
            },
          },
          {
            key: "datacenter",
            label: "Data & Profile",
            icon: Database,
            onClick: () => {
              setSettingsOpen(false);
              onOpenWorkspaceTab?.("datacenter");
            },
          },
          {
            key: "hub",
            label: "Workspace Hub",
            icon: Boxes,
            onClick: () => {
              setSettingsOpen(false);
              onOpenWorkspaceTab?.("hub");
            },
          },
          {
            key: "intelligence",
            label: "Intelligence Lab",
            icon: Sparkles,
            onClick: () => {
              setSettingsOpen(false);
              onOpenWorkspaceTab?.("intelligence");
            },
          },
          {
            key: "ide",
            label: "MASTER IDE",
            icon: Code2,
            onClick: () => {
              setSettingsOpen(false);
              onOpenWorkspaceTab?.("ide");
            },
          },
          {
            key: "cognitive",
            label: "Cognitive OS",
            icon: Boxes,
            onClick: () => {
              setSettingsOpen(false);
              onOpenWorkspaceTab?.("cognitive");
            },
          },
        ].filter(
          (item) =>
            !q ||
            item.label.toLowerCase().includes(q) ||
            "system & workspace".includes(q)
        );
        const showCharMic = !q || "character mic".includes(q) || "microphone".includes(q);
        const showChatbot = !q || "switch to chatbot".includes(q) || "chat".includes(q);
        const switchModeLabel = `Switch to ${isHologram ? "AETHER Core" : "AERIS Hologram"}`;
        const showSwitchMode = !q || switchModeLabel.toLowerCase().includes(q);
        const noMatches =
          !showHologramCard &&
          !showOverlayCard &&
          systemItems.length === 0 &&
          !showCharMic &&
          !showChatbot &&
          !showSwitchMode;

        return (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-3 sm:p-4"
            onClick={() => setSettingsOpen(false)}
          >
            <div
              data-testid="core-hold-settings-panel"
              onClick={(e) => e.stopPropagation()}
              className="flex w-full max-w-md max-h-[min(86dvh,calc(100dvh-1.5rem))] flex-col overflow-hidden rounded-2xl border border-purple-500/40 bg-[#090714] shadow-[0_0_50px_rgba(168,85,247,0.22)] aether-fade-in"
            >
              {/* Fixed Top Header: "Settings" + Search Bar */}
              <div className="shrink-0 space-y-2.5 border-b border-purple-500/25 p-4 sm:px-5 sm:pt-4 sm:pb-3.5">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-semibold text-white">
                    Settings
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(false)}
                    aria-label="Close settings"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-purple-500/30 bg-black text-neutral-300 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2 rounded-xl border border-neutral-800 bg-black px-3 py-2 focus-within:border-purple-400/60 transition-colors">
                  <Search className="h-3.5 w-3.5 text-neutral-500 shrink-0" />
                  <input
                    type="text"
                    value={settingsQuery}
                    onChange={(e) => setSettingsQuery(e.target.value)}
                    placeholder="Search..."
                    aria-label="Search..."
                    className="w-full bg-transparent text-xs text-white placeholder:text-neutral-500 focus:outline-none"
                  />
                </div>
              </div>

              <div
                style={{ WebkitOverflowScrolling: "touch" }}
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y scroll-smooth p-4 sm:p-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-3"
              >
                {noMatches && (
                  <div className="rounded-xl border border-neutral-800 bg-black/60 p-4 text-center text-xs text-neutral-400">
                    No matching settings.
                  </div>
                )}

                {/* Quick Actions Moved Directly Below Search Bar: Character Mic + Switch to Chatbot + Switch Mode */}
                {(showCharMic || showChatbot || showSwitchMode) && (
                  <div data-testid="settings-quick-actions" className="space-y-2">
                    {showCharMic && (
                      <button
                        type="button"
                        onClick={() => void handleToggleMicrophone()}
                        data-testid="stage-mic-toggle-btn"
                        aria-pressed={micActive}
                        aria-label={
                          micActive
                            ? "Character Mic ON, tap to turn OFF"
                            : "Character Mic OFF, tap to turn ON"
                        }
                        className={`w-full inline-flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold cursor-pointer transition-colors ${
                          micActive
                            ? "border-emerald-400/70 bg-emerald-600/25 text-emerald-100 hover:bg-emerald-600/35 shadow-[0_0_18px_rgba(16,185,129,0.2)]"
                            : "border-neutral-700 bg-[#0d1222] text-neutral-200 hover:border-sky-400 hover:text-white"
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          {micActive ? (
                            <Mic className="h-4 w-4 text-emerald-300" />
                          ) : (
                            <MicOff className="h-4 w-4 text-neutral-400" />
                          )}
                          <span>Character Mic</span>
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wide ${
                            micActive
                              ? "bg-emerald-500/30 text-emerald-200"
                              : "bg-neutral-800 text-neutral-400"
                          }`}
                        >
                          {micActive ? "ON" : "OFF"}
                        </span>
                      </button>
                    )}

                    {showChatbot && (
                      <button
                        type="button"
                        onClick={() => {
                          setSettingsOpen(false);
                          onOpenChatbot?.();
                        }}
                        data-testid="settings-switch-chatbot-btn"
                        className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-sky-400/60 bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-sky-500 cursor-pointer transition-colors shadow-[0_0_20px_rgba(56,189,248,0.22)]"
                      >
                        <MessageSquare className="h-4 w-4" />
                        <span>Switch to Chatbot</span>
                      </button>
                    )}

                    {showSwitchMode && (
                      <button
                        type="button"
                        onClick={() => {
                          handleIdentitySwitch();
                          setSettingsOpen(false);
                        }}
                        data-testid="settings-switch-mode-btn"
                        className="w-full rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer transition-colors"
                      >
                        {switchModeLabel}
                      </button>
                    )}
                  </div>
                )}

                {/* Upload or Change Visuals (AERIS Hologram / AETHER Core) */}
                {showHologramCard && (
                  <div className="rounded-xl border border-neutral-800 bg-[#05060f] p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-white">
                        Customize Hologram & Core
                      </span>
                      {(customAerisModel || customCoreVisual) && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (isHologram && customAerisModel) {
                              await clearCustomHologramModel("aeris");
                              setCustomAerisModel(null);
                              setModelStatus({
                                loadedType: "procedural",
                                modelName: "AERIS",
                              });
                            } else if (customCoreVisual) {
                              await clearCustomCoreVisual();
                              setCustomCoreVisual(null);
                              setModelStatus({
                                loadedType: "procedural",
                                modelName: "AETHER Core",
                              });
                            }
                          }}
                          className="text-[11px] text-sky-300 hover:text-white cursor-pointer"
                        >
                          Restore Default
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => triggerHologramUpload("aeris")}
                        data-testid="upload-aeris-hologram-btn"
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-200 hover:bg-sky-500/20 cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>AERIS Hologram</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => triggerHologramUpload("core")}
                        data-testid="upload-core-visual-btn"
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs font-medium text-neutral-200 hover:border-sky-400 cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>AETHER Core Visual</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Stage Overlay Size & Visibility Controls */}
                {showOverlayCard && (
                  <div
                    data-testid="settings-overlay-controls"
                    className="rounded-xl border border-sky-500/25 bg-[#050814] p-3 space-y-2.5"
                  >
                    <div className="text-xs font-semibold text-sky-200">
                      Stage Overlay
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-neutral-400">Size</span>
                      <div className="flex gap-1">
                        {(
                          [
                            { id: "normal", label: "Normal" },
                            { id: "compact", label: "Compact" },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setOverlaySize(opt.id)}
                            className={`rounded-md px-2.5 py-1 cursor-pointer transition-colors ${
                              overlaySize === opt.id
                                ? "bg-sky-600 text-white"
                                : "bg-black text-neutral-400 hover:text-white"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-neutral-400">Visibility</span>
                      <div className="flex flex-wrap justify-end gap-1">
                        {(
                          [
                            { id: "transparent", label: "Transparent" },
                            { id: "full", label: "Full Visibility" },
                            { id: "clear", label: "Full Transparency" },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setOverlayVisibility(opt.id)}
                            className={`rounded-md px-2 py-1 cursor-pointer transition-colors ${
                              overlayVisibility === opt.id
                                ? "bg-sky-600 text-white"
                                : "bg-black text-neutral-400 hover:text-white"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* System & Workspace Options */}
                {systemItems.length > 0 && (
                  <div className="rounded-xl border border-purple-500/30 bg-purple-950/15 p-3 space-y-2">
                    <div className="text-xs font-semibold text-purple-200">
                      System &amp; Workspace
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {systemItems.map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={item.onClick}
                            className={`${
                              item.spanTwo ? "col-span-2 justify-center" : ""
                            } inline-flex items-center gap-2 rounded-xl border border-purple-500/25 bg-black/70 px-2.5 py-2 text-xs font-medium text-neutral-200 hover:border-purple-400 hover:text-white cursor-pointer`}
                          >
                            <Icon className="h-3.5 w-3.5 text-purple-300 shrink-0" />
                            <span className="truncate">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
};
