import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Boxes,
  Brain,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Code2,
  Cpu,
  Database,
  Gauge,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Library,
  Loader2,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Palette,
  Plug,
  Search,
  Send,
  Settings2,
  Sliders,
  Sparkles,
  Square,
  Upload,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { SourceExportMenu } from "./SourceExportMenu";
import { AgentCoreIcon } from "./AgentCoreIcon";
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
import {
  isNativeAndroidSttAvailable,
  startNativeAndroidRecognition,
  type NativeRecognitionHandle,
} from "../utils/nativeAndroidVoice";
import { AetherCoreOrb3D } from "./AetherCoreOrb3D";
import { AerisHologram3D } from "./AerisHologram3D";
import { DeviceAutomationCard } from "./DeviceAutomationCard";
import { DisplayAppearanceCard } from "./DisplayAppearanceCard";
import {
  describeChatbotDisplayLevel,
  getChatbotInputBackgroundStyle,
  getChatbotPanelBackgroundStyle,
  loadChatbotDisplayLevel,
  loadChatbotOpacity,
  saveChatbotDisplayLevel,
  saveChatbotOpacity,
} from "../utils/chatbotAppearance";
import { VoiceSettingsView } from "./VoiceSettingsView";
const LazyCreateApiView = lazy(() =>
  import("./CreateApiView").then((m) => ({ default: m.CreateApiView }))
);
import { useAerisHologramAttachment } from "../utils/hologramAttachment";
import {
  type AppDisplaySettings,
  DEFAULT_DISPLAY_SETTINGS,
  clampHologramBrightness,
} from "../utils/displaySettings";
import { HologramSettingsPanel } from "./HologramSettingsPanel";
import type { HologramVisualSettings } from "../utils/hologramTheme";

interface AetherCoreStageProps {
  mode?: CoreVisualMode;
  onModeChange?: (mode: CoreVisualMode) => void;
  onOpenChatbot?: () => void;
  onOpenWorkspaceTab?: (tab: ChatbotWorkspaceTab) => void;
  onOpenVoiceSettings?: () => void;
  settingsOpen?: boolean;
  initialSettingsView?: "main" | "voice" | "create-api";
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
  displaySettings?: AppDisplaySettings;
  onUpdateDisplaySettings?: (next: AppDisplaySettings) => void;
  hologramVisualSettings?: HologramVisualSettings;
  onUpdateHologramVisualSettings?: (next: HologramVisualSettings) => void;
  shortChatbotOpenTick?: number;
  shortChatbotCloseTick?: number;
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
  initialSettingsView = "main",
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
  displaySettings = DEFAULT_DISPLAY_SETTINGS,
  onUpdateDisplaySettings,
  hologramVisualSettings,
  onUpdateHologramVisualSettings,
  shortChatbotOpenTick = 0,
  shortChatbotCloseTick = 0,
}) => {
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hologramFileRef = useRef<HTMLInputElement | null>(null);
  const stageInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetRef = useRef<"aeris" | "core">("aeris");
  const [webglError, setWebglError] = useState(false);
  const [cameraPreset] = useState<HologramCameraPreset>("front");
  const [autoOrbit] = useState(true);
  const [resetCameraSignal] = useState(0);
  const [stageInput, setStageInput] = useState("");
  const [stageSending, setStageSending] = useState(false);
  const [replyCaptionOpen, setReplyCaptionOpen] = useState(true);
  const [replyExpanded, setReplyExpanded] = useState(false);

  useEffect(() => {
    if (shortChatbotOpenTick <= 0) return;
    setReplyCaptionOpen(true);
    setReplyExpanded(false);
    window.setTimeout(() => stageInputRef.current?.focus(), 60);
  }, [shortChatbotOpenTick]);

  useEffect(() => {
    if (shortChatbotCloseTick <= 0) return;
    setReplyCaptionOpen(false);
    setReplyExpanded(false);
  }, [shortChatbotCloseTick]);

  const [chatbotDisplayLevel, setChatbotDisplayLevel] = useState<number>(() =>
    loadChatbotDisplayLevel()
  );
  const [chatbotBgOpacity, setChatbotBgOpacity] = useState<number>(() =>
    loadChatbotOpacity()
  );

  const handleChatbotDisplayLevelChange = (next: number) => {
    setChatbotDisplayLevel(saveChatbotDisplayLevel(next));
  };

  const handleChatbotOpacityChange = (next: number) => {
    setChatbotBgOpacity(saveChatbotOpacity(next));
  };

  const [customAerisModel, setCustomAerisModel] = useState<StoredAerisModel | null>(null);
  const [customCoreVisual, setCustomCoreVisual] = useState<StoredCoreVisual | null>(null);
  const {
    attachment: holoAttachment,
    patchAttachment: patchHoloAttachment,
    removeAttachment: removeHoloAttachment,
    restoreAngelPreset: restoreAngelHoloPreset,
  } = useAerisHologramAttachment();
  const [companionMenuOpen, setCompanionMenuOpen] = useState(false);

  const [modelStatus, setModelStatus] = useState<{
    loadedType: "procedural" | "vrm" | "glb" | "image";
    modelName: string;
    error?: string;
  }>({
    loadedType: "procedural",
    modelName: mode === "hologram" ? "AERIS" : "AETHER",
  });

  // Settings Panel state (opened via TopBar Settings icon)
  type SettingsViewId =
    | "main"
    | "hologram"
    | "animation"
    | "display"
    | "voice"
    | "tools"
    | "providers"
    | "performance"
    | "advanced"
    | "create-api";
  const [internalSettingsOpen, setInternalSettingsOpen] = useState(false);
  const [settingsView, setSettingsView] = useState<SettingsViewId>(initialSettingsView);
  const [settingsBackTarget, setSettingsBackTarget] = useState<SettingsViewId>("main");
  const settingsOpen = controlledSettingsOpen ?? internalSettingsOpen;
  const setSettingsOpen = (open: boolean) => {
    if (!open) {
      setSettingsQuery("");
      setSettingsView("main");
      setSettingsBackTarget("main");
    }
    setInternalSettingsOpen(open);
    onSettingsOpenChange?.(open);
  };
  const openSettingsPanel = (view: SettingsViewId, backTo: SettingsViewId = "main") => {
    setSettingsBackTarget(backTo);
    setSettingsView(view);
  };
  useEffect(() => {
    if (settingsOpen && initialSettingsView === "voice") {
      setSettingsBackTarget("main");
      setSettingsView("voice");
    }
  }, [settingsOpen, initialSettingsView]);
  const [settingsQuery, setSettingsQuery] = useState("");
  const [googleServices, setGoogleServices] = useState<
    Array<{
      id: string;
      name: string;
      pricingTier: string;
      configured: boolean;
      availableInApp: boolean;
      requirement: string;
      quotaNote: string;
      statusLabel: string;
    }>
  >([]);
  const [googleServicesLoading, setGoogleServicesLoading] = useState(false);

  useEffect(() => {
    if (!settingsOpen || settingsView !== "providers") return;
    let cancelled = false;
    setGoogleServicesLoading(true);
    fetch("/api/google-services/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.ok && Array.isArray(data.services)) {
          setGoogleServices(data.services);
        }
      })
      .catch(() => {
        // Leave empty honestly on network error
      })
      .finally(() => {
        if (!cancelled) setGoogleServicesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [settingsOpen, settingsView]);

  // Character Mic ON/OFF state — controls Core & Hologram voice & live mic listening
  const [micActive, setMicActive] = useState(false);
  const [micAmp, setMicAmp] = useState(0);

  const micStreamRef = useRef<MediaStream | null>(null);
  const micAudioCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number>(0);
  const speechRecRef = useRef<StageSpeechRec | null>(null);
  const nativeRecRef = useRef<NativeRecognitionHandle | null>(null);
  const liveVoiceRef = useRef<LiveVoiceSessionClient | null>(null);
  const vadRef = useRef<AdaptiveVad>(new AdaptiveVad());
  const micActiveRef = useRef(false);
  const quickAskInFlightRef = useRef(false);
  const lastSpokenTextRef = useRef("");
  const bargeInFramesRef = useRef(0);
  const [stageVoiceNotice, setStageVoiceNotice] = useState<string | null>(null);
  useEffect(() => {
    let clearTimer: number | null = null;
    const unsub = voiceAudioController.onNotice((msg) => {
      setStageVoiceNotice(msg);
      if (clearTimer !== null) window.clearTimeout(clearTimer);
      clearTimer = window.setTimeout(() => {
        setStageVoiceNotice(null);
      }, 4500);
    });
    return () => {
      unsub();
      if (clearTimer !== null) window.clearTimeout(clearTimer);
    };
  }, []);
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
    if (nativeRecRef.current) {
      nativeRecRef.current.cancel();
      nativeRecRef.current = null;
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
    if (!Rec) {
      if (isNativeAndroidSttAvailable() && !nativeRecRef.current) {
        const activeProf = voiceSettings
          ? voiceSettings.profiles[voiceSettings.activeVoice]
          : undefined;
        const lang =
          activeProf?.language && activeProf.language !== "auto"
            ? activeProf.language
            : preferredLanguage && preferredLanguage !== "auto"
            ? preferredLanguage
            : "en-IN";
        let heardFinal = "";
        nativeRecRef.current = startNativeAndroidRecognition({
          lang,
          onRms: (level) => setMicAmp(level),
          onFinal: (text) => {
            heardFinal = text.trim();
            if (!heardFinal || !micActiveRef.current) return;
            if (voiceAudioController.isPlaying() && voiceSettings?.bargeInEnabled !== false) {
              voiceAudioController.stop(false);
              onSpeechAmplitude?.(0);
            }
            const normalized = normalizeVoiceTranscript(heardFinal);
            if (normalized.cleaned && onQuickAsk) {
              void onQuickAsk(normalized.cleaned);
            }
          },
          onEnd: () => {
            nativeRecRef.current = null;
            if (micActiveRef.current && voiceSettings?.continuousConversation !== false) {
              setTimeout(() => {
                if (micActiveRef.current) startStageSpeechListener();
              }, 450);
            }
          },
        });
      }
      return;
    }
    if (speechRecRef.current) return;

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
              streamingTts: voiceSettings.streamingTts,
              onAmplitude: onSpeechAmplitude,
              onProviderUsed: (label) => {
                if (/fallback|browser-speech/i.test(label)) {
                  console.info(`[Voice] AetherCoreStage active engine: ${label}`);
                }
              },
              onWarning: (msg) => {
                console.warn(`[Voice] AetherCoreStage fallback: ${msg}`);
              },
              onError: (msg) => {
                console.warn(`[Voice] AetherCoreStage error: ${msg}`);
              },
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
          if (
            vadRes.bargeIn &&
            voiceSettings?.bargeInEnabled !== false &&
            voiceAudioController.playingDurationMs() > 900
          ) {
            bargeInFramesRef.current += 1;
            if (bargeInFramesRef.current >= 3) {
              bargeInFramesRef.current = 0;
              voiceAudioController.stop(false);
              onSpeechAmplitude?.(0);
              onActivityChange?.("listening");
            }
          } else if (!vadRes.bargeIn) {
            bargeInFramesRef.current = 0;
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

    // Unlock Web Audio & SpeechSynthesis synchronously inside user tap gesture for Android Chrome / iOS Safari
    voiceAudioController.unlock();

    // Turn Character Mic ON and unmute + enable spoken replies immediately
    setMicActive(true);
    setStageVoiceNotice(null);
    const activeProf = voiceSettings ? getActiveVoiceProfile(voiceSettings) : undefined;
    if (voiceSettings && onUpdateVoiceSettings && activeProf) {
      const updated: VoiceSettingsState = {
        ...voiceSettings,
        muted: false,
        autoSpeakReplies: true,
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

    // Unlock Web Audio & SpeechSynthesis inside the Send tap gesture so async reply speech is allowed on mobile
    if (voiceSettings && !voiceSettings.muted && voiceSettings.autoSpeakReplies) {
      voiceAudioController.unlock();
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
        {!displaySettings.hologramVisible ? (
          <div
            data-testid="hologram-hidden-placeholder"
            className="relative z-20 flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center"
          >
            <p className="text-sm font-medium text-neutral-300">
              {isHologram ? "AERIS Hologram is hidden." : "AETHER Core is hidden."}
            </p>
            {onUpdateDisplaySettings && (
              <button
                type="button"
                data-testid="show-hologram-btn"
                onClick={() =>
                  onUpdateDisplaySettings({
                    ...displaySettings,
                    hologramVisible: true,
                  })
                }
                className="rounded-lg border border-sky-400/50 bg-sky-500/15 px-4 py-2 text-xs font-medium text-sky-100 hover:bg-sky-500/25 cursor-pointer"
              >
                Show {isHologram ? "Hologram" : "Core"}
              </button>
            )}
          </div>
        ) : !webglError ? (
          <div
            data-testid="hologram-brightness-wrapper"
            style={{
              filter: `brightness(${clampHologramBrightness(
                displaySettings.hologramBrightness
              )})`,
            }}
            className="relative z-20 h-full w-full transition-[filter] duration-150"
          >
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
                hologramLayer={hologramVisualSettings?.core}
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
                attachedHologram={holoAttachment}
                animationSettings={animationSettings}
                hologramLayer={hologramVisualSettings?.aeris}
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
            style={{
              filter: `brightness(${clampHologramBrightness(
                displaySettings.hologramBrightness
              )})`,
            }}
            className="relative z-20 h-full w-full pointer-events-none"
          />
        )}

        {/* Minimal Collapsible Companion 3D Hologram Control Chip (AERIS mode only) */}
        {isHologram && (
          <div className="pointer-events-auto absolute top-3 right-3 z-30 flex flex-col items-end gap-1.5">
            <button
              type="button"
              onClick={() => setCompanionMenuOpen((v) => !v)}
              data-testid="companion-hologram-toggle"
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/35 bg-[#050b18]/90 px-2.5 py-1.5 text-[11px] font-medium text-sky-100 hover:border-sky-400 cursor-pointer"
            >
              <Boxes className="h-3.5 w-3.5 text-sky-400" />
              <span className="max-w-[140px] truncate">
                {holoAttachment
                  ? holoAttachment.enabled
                    ? holoAttachment.name
                    : `${holoAttachment.name} (Hidden)`
                  : "Attach 3D Hologram"}
              </span>
              {companionMenuOpen ? (
                <ChevronUp className="h-3 w-3 text-slate-400" />
              ) : (
                <ChevronDown className="h-3 w-3 text-slate-400" />
              )}
            </button>

            {companionMenuOpen && (
              <div className="w-64 rounded-2xl border border-slate-700/80 bg-[#050b18]/95 p-3 text-[11px] text-slate-200 shadow-2xl space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white">AERIS 3D Companion</span>
                  <button
                    type="button"
                    onClick={() => setCompanionMenuOpen(false)}
                    className="rounded p-0.5 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {holoAttachment ? (
                  <>
                    <div className="rounded-lg border border-slate-800 bg-[#091224] px-2 py-1.5 text-[10px] text-slate-300 space-y-0.5">
                      <div className="font-medium text-sky-200 truncate">{holoAttachment.name}</div>
                      <div className="text-slate-400 leading-snug">
                        {holoAttachment.conversionMethod}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-slate-400">
                          <span>Size</span>
                          <span className="font-mono text-slate-200">{holoAttachment.scale.toFixed(2)}x</span>
                        </div>
                        <input
                          type="range"
                          min="0.3"
                          max="1.4"
                          step="0.02"
                          value={holoAttachment.scale}
                          onChange={(e) => patchHoloAttachment({ scale: Number(e.target.value) })}
                          className="w-full accent-sky-500"
                        />
                      </label>

                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-slate-400">
                          <span>Position X</span>
                          <span className="font-mono text-slate-200">{holoAttachment.offsetX.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min="-2.4"
                          max="2.4"
                          step="0.05"
                          value={holoAttachment.offsetX}
                          onChange={(e) => patchHoloAttachment({ offsetX: Number(e.target.value) })}
                          className="w-full accent-sky-500"
                        />
                      </label>

                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-slate-400">
                          <span>Height Y</span>
                          <span className="font-mono text-slate-200">{holoAttachment.offsetY.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min="-0.9"
                          max="1.2"
                          step="0.05"
                          value={holoAttachment.offsetY}
                          onChange={(e) => patchHoloAttachment({ offsetY: Number(e.target.value) })}
                          className="w-full accent-sky-500"
                        />
                      </label>

                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-slate-400">
                          <span>Opacity</span>
                          <span className="font-mono text-slate-200">{Math.round(holoAttachment.opacity * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min="0.25"
                          max="1"
                          step="0.05"
                          value={holoAttachment.opacity}
                          onChange={(e) => patchHoloAttachment({ opacity: Number(e.target.value) })}
                          className="w-full accent-sky-500"
                        />
                      </label>

                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-slate-400">
                          <span>Rotation Speed</span>
                          <span className="font-mono text-slate-200">{holoAttachment.rotationSpeed.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="1.6"
                          step="0.05"
                          value={holoAttachment.rotationSpeed}
                          onChange={(e) => patchHoloAttachment({ rotationSpeed: Number(e.target.value) })}
                          className="w-full accent-sky-500"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-800">
                      <button
                        type="button"
                        onClick={() => patchHoloAttachment({ enabled: !holoAttachment.enabled })}
                        className="flex-1 rounded-lg border border-slate-700 bg-[#0b152a] px-2 py-1 text-[10px] text-slate-200 hover:border-sky-500 cursor-pointer"
                      >
                        {holoAttachment.enabled ? "Hide" : "Show"}
                      </button>
                      <button
                        type="button"
                        onClick={() => restoreAngelHoloPreset()}
                        className="flex-1 rounded-lg border border-sky-700/60 bg-sky-950/50 px-2 py-1 text-[10px] text-sky-200 hover:bg-sky-900/50 cursor-pointer"
                      >
                        Angel Preset
                      </button>
                      <button
                        type="button"
                        onClick={() => removeHoloAttachment()}
                        className="rounded-lg border border-neutral-700 bg-neutral-900 px-2 py-1 text-[10px] text-neutral-300 hover:border-neutral-500 hover:text-white cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="space-y-2">
                    <p className="text-[10px] text-slate-400">
                      No companion 3D object is attached right now.
                    </p>
                    <button
                      type="button"
                      onClick={() => restoreAngelHoloPreset()}
                      className="w-full rounded-lg bg-sky-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-sky-500 cursor-pointer"
                    >
                      Attach Celestial Angel Hologram
                    </button>
                  </div>
                )}

                {onOpenWorkspaceTab && (
                  <button
                    type="button"
                    onClick={() => {
                      setCompanionMenuOpen(false);
                      onOpenWorkspaceTab("images");
                    }}
                    className="w-full rounded-lg border border-slate-700 bg-[#0b152a] px-2.5 py-1.5 text-[10px] text-sky-300 hover:border-sky-500 hover:text-white cursor-pointer"
                  >
                    Replace in 3D Studio
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Unified First-Page Chatbot & Voice Controls (Opaque Dark Blue/Black AETHER Styling) */}
        {(() => {
          const displayModeLabel = describeChatbotDisplayLevel(chatbotDisplayLevel);
          // Map 0..100 slider smoothly to reply panel height: compact 12vh -> medium 36vh -> full-screen 72vh
          const replyHeightVh = Math.round(12 + (chatbotDisplayLevel / 100) * 60);
          const isWideDisplay = chatbotDisplayLevel >= 65;
          const isFullDisplay = chatbotDisplayLevel >= 86;
          const isCompactDisplay = chatbotDisplayLevel <= 20;

          const speakerEnabled = voiceSettings
            ? !voiceSettings.muted && voiceSettings.autoSpeakReplies
            : false;

          const panelBackgroundStyle = getChatbotPanelBackgroundStyle(chatbotBgOpacity);
          const inputBackgroundStyle = getChatbotInputBackgroundStyle(chatbotBgOpacity);
          const lowOpacityTextShadow =
            chatbotBgOpacity < 45 ? "[text-shadow:0_1px_4px_rgba(0,0,0,0.95)]" : "";

          return (
            <div
              data-testid="unified-stage-bar"
              data-chatbot-display-level={chatbotDisplayLevel}
              data-chatbot-display-mode={displayModeLabel.toLowerCase()}
              data-chatbot-bg-opacity={chatbotBgOpacity}
              className={`pointer-events-auto absolute inset-x-0 bottom-0 z-30 mx-auto w-full transition-[max-width,padding] duration-150 ${
                replyExpanded || isFullDisplay
                  ? "max-w-4xl space-y-2"
                  : isWideDisplay
                  ? "max-w-2xl space-y-1.5"
                  : isCompactDisplay
                  ? "max-w-lg space-y-1"
                  : "max-w-xl space-y-1.5"
              } px-2.5 sm:px-3 pb-[calc(0.65rem+env(safe-area-inset-bottom))] pt-1`}
            >
              {modelStatus.error && (
                <div className="rounded-lg border border-amber-400/40 bg-[#1a1406]/95 px-3 py-1 text-center text-[11px] text-amber-100">
                  {modelStatus.error}
                </div>
              )}

              {stageVoiceNotice && (
                <div
                  data-testid="stage-voice-notice"
                  className="rounded-lg border border-sky-500/35 bg-[#061124]/95 px-3 py-1 text-center text-[11px] text-white"
                >
                  {stageVoiceNotice}
                </div>
              )}

              {/* Smoothly Resizable Readable First-Page Reply Panel */}
              {(latestSyncedReply || latestAutomation) && replyCaptionOpen ? (
                <div
                  data-testid="stage-reply-panel"
                  style={panelBackgroundStyle}
                  className="rounded-2xl border px-3.5 py-2.5 transition-[padding,background-color,border-color,box-shadow] duration-150"
                >
                  <div
                    data-testid="stage-latest-reply"
                    style={{
                      maxHeight: replyExpanded ? "68dvh" : `${replyHeightVh}dvh`,
                    }}
                    className={`no-scrollbar overflow-y-auto overscroll-contain text-white transition-[max-height] duration-150 ${
                      isCompactDisplay ? "text-xs" : "text-[13px] sm:text-sm"
                    } ${lowOpacityTextShadow}`}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-white">
                      <span className="truncate">
                        {isHologram ? "AERIS" : "AETHER"}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {activity === "speaking" && onInterruptSpeech && (
                          <button
                            type="button"
                            data-testid="stage-interrupt-btn"
                            onClick={onInterruptSpeech}
                            title="Stop speaking"
                            className="inline-flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-950/80 px-2 py-0.5 text-[10px] text-white hover:bg-sky-900 cursor-pointer"
                          >
                            <Square className="h-2.5 w-2.5 fill-current" />
                            <span>Stop</span>
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid="stage-reply-expand-btn"
                          onClick={() => setReplyExpanded((prev) => !prev)}
                          title={replyExpanded ? "Restore panel size" : "Expand full reply"}
                          aria-label={replyExpanded ? "Restore panel size" : "Expand full reply"}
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
                          replyExpanded || chatbotDisplayLevel >= 35
                            ? "line-clamp-none whitespace-pre-wrap"
                            : "line-clamp-3"
                        } leading-relaxed text-slate-100`}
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
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-500/35 bg-[#050a16]/95 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:border-sky-400 cursor-pointer"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                    <span>Show Reply</span>
                  </button>
                </div>
              ) : null}

              {/* Clean First-Page Conversation Bar (Mic, Speaker, Input, Send) */}
              <form
                data-testid="stage-chat-form"
                onSubmit={handleStageTextSubmit}
                style={panelBackgroundStyle}
                className="flex items-center gap-1.5 rounded-2xl border p-1.5 transition-[background-color,border-color,box-shadow] duration-150"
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
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    micActive
                      ? "border-emerald-400/70 bg-emerald-600/25 text-emerald-200"
                      : "border-neutral-800 bg-black/85 text-neutral-200 hover:border-sky-400 hover:text-white"
                  }`}
                >
                  {micActive ? (
                    <Mic className="h-[18px] w-[18px] animate-pulse" />
                  ) : (
                    <MicOff className="h-[18px] w-[18px]" />
                  )}
                </button>

                {voiceSettings && onUpdateVoiceSettings && (
                  <button
                    type="button"
                    data-testid="stage-speaker-btn"
                    onClick={() => {
                      const enableNext = !speakerEnabled;
                      if (enableNext) {
                        voiceAudioController.unlock();
                        setStageVoiceNotice(null);
                      } else {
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
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                      speakerEnabled
                        ? "border-sky-400/70 bg-sky-600/25 text-sky-200"
                        : "border-neutral-800 bg-black/85 text-neutral-300 hover:border-sky-400 hover:text-white"
                    }`}
                  >
                    {speakerEnabled ? (
                      <Volume2 className="h-[18px] w-[18px]" />
                    ) : (
                      <VolumeX className="h-[18px] w-[18px]" />
                    )}
                  </button>
                )}

                <input
                  ref={stageInputRef}
                  type="text"
                  data-testid="stage-chat-input"
                  value={stageInput}
                  onChange={(e) => setStageInput(e.target.value)}
                  style={inputBackgroundStyle}
                  placeholder={
                    interactionSettings.paused
                      ? "Paused — type to resume..."
                      : isHologram
                      ? "Ask AERIS..."
                      : "Ask AETHER..."
                  }
                  className={`min-w-0 flex-1 rounded-xl border border-neutral-800/90 px-3 py-2.5 text-xs sm:text-sm text-white placeholder:text-neutral-400 focus:border-sky-400/70 focus:outline-none ${lowOpacityTextShadow}`}
                />

                <button
                  type="submit"
                  data-testid="stage-chat-send"
                  disabled={!stageInput.trim() || stageSending || isChatStreaming}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500 text-white hover:bg-sky-400 disabled:opacity-40 cursor-pointer transition-colors"
                  aria-label="Send message"
                >
                  {stageSending || isChatStreaming ? (
                    <Loader2 className="h-[18px] w-[18px] animate-spin" />
                  ) : (
                    <Send className="h-[18px] w-[18px]" />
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
        const matchesAny = (terms: string[]) => !q || terms.some((t) => t.includes(q));

        const switchModeLabel = `Switch to ${isHologram ? "AETHER Core" : "AERIS Hologram"}`;
        const showChatbot = matchesAny(["switch to chatbot", "chat", "chatbot"]);
        const showSwitchMode = matchesAny([switchModeLabel.toLowerCase(), "core", "hologram", "aeris", "aether"]);
        const showCodingAgent =
          Boolean(onOpenWorkspaceTab) &&
          matchesAny(["coding agent", "autonomous", "agent", "coder", "build", "game", "code", "ide", "auto"]);
        const showCoreSection = showChatbot || showSwitchMode || showCodingAgent;

        const showToolsSection = matchesAny([
          "chatbot & tools",
          "3d creation",
          "creation studio",
          "character mic",
          "microphone",
          "studio",
          "images",
          "audio",
          "games",
          "tools",
        ]);
        const showHologramPanelCard =
          Boolean(onUpdateHologramVisualSettings || true) &&
          matchesAny([
            "hologram",
            "core hologram",
            "upload or change hologram",
            "aeris hologram",
            "aether core visual",
            "customize",
            "color",
            "theme",
            "rainbow",
            "golden",
            "purple",
            "cyan",
            "green",
            "red",
            "white",
            "aura",
            "cycle",
            "timer",
            "glow",
          ]);
        const showAnimationPanelCard =
          Boolean(onUpdateAnimationSettings || onUpdateDisplaySettings) &&
          matchesAny([
            "animation",
            "motion",
            "particles",
            "rings",
            "lightning",
            "wave",
            "scan",
            "reduced motion",
            "quality",
            "fps",
            "speed",
          ]);
        const showDisplayAppearanceCard = matchesAny([
          "appearance",
          "display",
          "visibility",
          "opacity",
          "transparent",
          "dark",
          "light",
          "theme",
          "size",
          "chatbot",
          "brightness",
        ]);
        const showProvidersSection = matchesAny([
          "ai providers",
          "providers",
          "plugins",
          "apis",
          "models",
          "router",
          "create api",
          "key",
          "token",
          "external",
          "developer",
        ]);
        const showGpuSection =
          Boolean(onOpenWorkspaceTab) &&
          matchesAny(["gpu", "connections", "kaggle", "colab", "free gpu", "self-hosted", "sdxl", "triposr"]);
        const showVoiceSection = matchesAny([
          "voice",
          "audio",
          "character studio",
          "orion",
          "lyra",
          "sera",
          "itachi",
          "mikasa",
          "hinata",
        ]);
        const showPerformanceSection =
          Boolean(onUpdateAnimationSettings) &&
          matchesAny(["performance", "optimization", "sleep", "timeout", "mobile", "battery", "auto-adapt"]);
        const showAdvancedSection = matchesAny([
          "advanced",
          "export",
          "apk",
          "zip",
          "source",
          "android",
          "download",
        ]);

        const noMatches =
          !showCoreSection &&
          !showToolsSection &&
          !showHologramPanelCard &&
          !showAnimationPanelCard &&
          !showDisplayAppearanceCard &&
          !showProvidersSection &&
          !showGpuSection &&
          !showVoiceSection &&
          !showPerformanceSection &&
          !showAdvancedSection;

        const openTab = (tab: ChatbotWorkspaceTab) => {
          setSettingsOpen(false);
          onOpenWorkspaceTab?.(tab);
        };

        const animFx = animationSettings.effects;

        const panelMeta: Record<
          Exclude<typeof settingsView, "main">,
          { title: string; subtitle: string; icon: React.ComponentType<{ className?: string }> }
        > = {
          hologram: {
            title: "Hologram",
            subtitle: "Custom 3D models, color themes, glow & playback",
            icon: Sparkles,
          },
          animation: {
            title: "Animation & Motion",
            subtitle: "Render quality, wave effects & reduced motion",
            icon: Zap,
          },
          display: {
            title: "Appearance & Display",
            subtitle: "Theme, scale, hologram brightness & chat opacity",
            icon: Palette,
          },
          voice: {
            title: "Voice & Character Studio",
            subtitle: "Manage voices, tones & neural speech",
            icon: Mic,
          },
          tools: {
            title: "Chatbot & Tools",
            subtitle: "Creative workspaces & live mic controls",
            icon: Boxes,
          },
          providers: {
            title: "AI Providers & APIs",
            subtitle: "Models, routing, plugins & external API access",
            icon: Cpu,
          },
          performance: {
            title: "Performance & Optimization",
            subtitle: "Adaptive mobile GPU budget & idle sleep",
            icon: Gauge,
          },
          advanced: {
            title: "Advanced Settings",
            subtitle: "Package & export full application source",
            icon: Settings2,
          },
          "create-api": {
            title: "Create API",
            subtitle: "Generate and manage external API credentials",
            icon: KeyRound,
          },
        };

        const activePanelMeta = settingsView === "main" ? null : panelMeta[settingsView];
        const ActivePanelIcon = activePanelMeta?.icon;

        const renderOptionCard = (cfg: {
          testId: string;
          title: string;
          subtitle: string;
          icon: React.ComponentType<{ className?: string }>;
          onClick: () => void;
        }) => {
          const IconComp = cfg.icon;
          return (
            <button
              key={cfg.testId}
              type="button"
              data-testid={cfg.testId}
              onClick={cfg.onClick}
              className="w-full flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0b0e14] p-3 text-left hover:border-white/30 hover:bg-white/[0.04] transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/[0.06] text-white group-hover:border-white/35 transition-colors">
                  <IconComp className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">{cfg.title}</div>
                  <p className="text-[10.5px] text-neutral-400 truncate">{cfg.subtitle}</p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-neutral-400 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0" />
            </button>
          );
        };

        return (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/78 backdrop-blur-sm p-2.5 sm:p-4"
            onClick={() => setSettingsOpen(false)}
          >
            <div
              data-testid="core-hold-settings-panel"
              onClick={(e) => e.stopPropagation()}
              className={`flex w-full ${
                settingsView === "create-api"
                  ? "max-w-4xl"
                  : settingsView === "voice"
                  ? "max-w-3xl"
                  : "max-w-lg"
              } max-h-[min(90dvh,calc(100dvh-1.25rem))] flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#050811] shadow-[0_24px_80px_rgba(2,6,23,0.92)] aether-fade-in`}
            >
              {/* Fixed Top Header */}
              <div className="shrink-0 space-y-2.5 border-b border-white/10 bg-[#060b16] p-4 sm:px-5 sm:pt-4 sm:pb-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {settingsView !== "main" && (
                      <button
                        type="button"
                        data-testid="settings-back-to-main"
                        onClick={() => {
                          if (settingsView === "create-api" && settingsBackTarget !== "main") {
                            setSettingsView(settingsBackTarget);
                            setSettingsBackTarget("main");
                            return;
                          }
                          setSettingsView("main");
                        }}
                        aria-label="Back to Settings"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-black/70 text-neutral-300 hover:border-white/40 hover:text-white cursor-pointer shrink-0"
                      >
                        <ArrowLeft className="h-4 w-4" />
                      </button>
                    )}
                    {ActivePanelIcon && (
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/[0.06] text-white">
                        <ActivePanelIcon className="h-4 w-4" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <h2 className="font-display text-base font-semibold text-white truncate">
                        {activePanelMeta ? activePanelMeta.title : "Settings"}
                      </h2>
                      <p className="text-[11px] text-neutral-400 truncate">
                        {activePanelMeta
                          ? activePanelMeta.subtitle
                          : "Control core, agent, visuals, models & performance"}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(false)}
                    aria-label="Close settings"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-black/70 text-neutral-300 hover:border-white/40 hover:text-white cursor-pointer shrink-0"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {settingsView === "main" && (
                  <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/80 px-3 py-2 focus-within:border-white/35 transition-colors">
                    <Search className="h-3.5 w-3.5 text-neutral-500 shrink-0" />
                    <input
                      type="text"
                      value={settingsQuery}
                      onChange={(e) => setSettingsQuery(e.target.value)}
                      placeholder="Search settings, tools, models..."
                      aria-label="Search settings"
                      className="w-full bg-transparent text-xs text-white placeholder:text-neutral-500 focus:outline-none"
                    />
                    {settingsQuery && (
                      <button
                        type="button"
                        onClick={() => setSettingsQuery("")}
                        className="text-neutral-500 hover:text-white cursor-pointer"
                        aria-label="Clear search"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="min-h-0 flex-1 aether-scroll-panel p-4 sm:p-5 pt-3.5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-3">
                {settingsView === "create-api" ? (
                  <Suspense
                    fallback={
                      <div className="flex items-center gap-2 py-8 text-xs text-neutral-400">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Loading Create API...</span>
                      </div>
                    }
                  >
                    <LazyCreateApiView />
                  </Suspense>
                ) : settingsView === "voice" && voiceSettings && onUpdateVoiceSettings ? (
                  <VoiceSettingsView
                    embedded
                    settings={voiceSettings}
                    onUpdateSettings={onUpdateVoiceSettings}
                    onAmplitudeChange={onSpeechAmplitude ?? (() => {})}
                    onActivityChange={(busy) => onActivityChange?.(busy)}
                    onOpenIntegrations={() => openSettingsPanel("create-api", "voice")}
                  />
                ) : settingsView === "hologram" ? (
                  <div className="space-y-3.5" data-testid="settings-panel-hologram">
                    {hologramVisualSettings && onUpdateHologramVisualSettings && (
                      <HologramSettingsPanel
                        settings={hologramVisualSettings}
                        onChange={onUpdateHologramVisualSettings}
                        animationSettings={animationSettings}
                        onUpdateAnimationSettings={onUpdateAnimationSettings}
                        displaySettings={displaySettings}
                        onUpdateDisplaySettings={onUpdateDisplaySettings}
                      />
                    )}

                    <section className="rounded-xl border border-white/10 bg-[#0b0e14] p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Upload className="h-3.5 w-3.5 text-white shrink-0" />
                          <div className="min-w-0">
                            <h3 className="text-xs font-semibold text-white">Custom 3D Models &amp; Core Visuals</h3>
                            <p className="text-[10.5px] text-neutral-400">Upload custom 3D avatar or core visuals</p>
                          </div>
                        </div>
                        {(customAerisModel || customCoreVisual) && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (isHologram && customAerisModel) {
                                await clearCustomHologramModel("aeris");
                                setCustomAerisModel(null);
                                setModelStatus({ loadedType: "procedural", modelName: "AERIS" });
                              } else if (customCoreVisual) {
                                await clearCustomCoreVisual();
                                setCustomCoreVisual(null);
                                setModelStatus({ loadedType: "procedural", modelName: "AETHER Core" });
                              }
                            }}
                            className="text-[11px] text-neutral-300 hover:text-white cursor-pointer shrink-0"
                          >
                            Restore Default
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => triggerHologramUpload("aeris")}
                          data-testid="upload-aeris-hologram-btn"
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/[0.06] px-3 py-2.5 text-xs font-medium text-white hover:border-white/40 hover:bg-white/[0.1] cursor-pointer"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>AERIS Hologram</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => triggerHologramUpload("core")}
                          data-testid="upload-core-visual-btn"
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-xs font-medium text-neutral-100 hover:border-white/40 cursor-pointer"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          <span>AETHER Core Visual</span>
                        </button>
                      </div>
                    </section>
                  </div>
                ) : settingsView === "animation" ? (
                  <section
                    data-testid="settings-panel-animation"
                    className="rounded-xl border border-white/10 bg-[#0b0e14] p-3.5 space-y-3"
                  >
                    {onUpdateAnimationSettings && (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-neutral-200">Render Quality</span>
                          <div className="inline-flex rounded-lg border border-white/10 bg-black/70 p-0.5">
                            {(["low", "medium", "high"] as const).map((tier) => (
                              <button
                                key={tier}
                                type="button"
                                onClick={() =>
                                  onUpdateAnimationSettings({
                                    ...animationSettings,
                                    quality: tier,
                                  })
                                }
                                className={`rounded-md px-2.5 py-1 text-[11px] font-medium capitalize cursor-pointer transition-colors ${
                                  animationSettings.quality === tier
                                    ? "bg-white text-black"
                                    : "text-neutral-400 hover:text-white"
                                }`}
                              >
                                {tier}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          {(
                            [
                              { key: "particles", label: "Particles" },
                              { key: "orbitalRings", label: "Orbital Rings" },
                              { key: "lightningWaves", label: "Energy Waves" },
                              { key: "scanSweep", label: "Scan Sweep" },
                            ] as const
                          ).map((fxItem) => {
                            const on = animFx[fxItem.key];
                            return (
                              <button
                                key={fxItem.key}
                                type="button"
                                aria-pressed={on}
                                onClick={() =>
                                  onUpdateAnimationSettings({
                                    ...animationSettings,
                                    effects: { ...animFx, [fxItem.key]: !on },
                                  })
                                }
                                className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-[11px] font-medium cursor-pointer transition-colors ${
                                  on
                                    ? "border-white/35 bg-white/[0.1] text-white"
                                    : "border-white/10 bg-black/50 text-neutral-400 hover:text-white"
                                }`}
                              >
                                <span>{fxItem.label}</span>
                                <span className={on ? "text-white font-semibold" : "text-neutral-500"}>
                                  {on ? "ON" : "OFF"}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </>
                    )}

                    {displaySettings && onUpdateDisplaySettings && (
                      <button
                        type="button"
                        data-testid="settings-reduced-motion-btn"
                        aria-pressed={Boolean(displaySettings.reducedMotion)}
                        onClick={() =>
                          onUpdateDisplaySettings({
                            ...displaySettings,
                            reducedMotion: !displaySettings.reducedMotion,
                          })
                        }
                        className={`w-full flex items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-medium cursor-pointer transition-colors ${
                          displaySettings.reducedMotion
                            ? "border-white/35 bg-white/[0.1] text-white"
                            : "border-white/10 bg-black/50 text-neutral-200 hover:border-white/30"
                        }`}
                      >
                        <span>Reduced Motion</span>
                        <span className={displaySettings.reducedMotion ? "text-white font-semibold" : "text-neutral-400"}>
                          {displaySettings.reducedMotion ? "ON" : "OFF"}
                        </span>
                      </button>
                    )}
                  </section>
                ) : settingsView === "display" ? (
                  <div data-testid="settings-panel-display">
                    <DisplayAppearanceCard
                      backgroundOpacity={chatbotBgOpacity}
                      displaySize={chatbotDisplayLevel}
                      onChangeOpacity={handleChatbotOpacityChange}
                      onChangeDisplaySize={handleChatbotDisplayLevelChange}
                      displaySettings={displaySettings}
                      onUpdateDisplaySettings={onUpdateDisplaySettings}
                    />
                  </div>
                ) : settingsView === "tools" ? (
                  <section
                    data-testid="settings-panel-tools"
                    className="rounded-xl border border-white/10 bg-[#0b0e14] p-3.5 space-y-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {onOpenWorkspaceTab && (
                        <>
                          <button
                            type="button"
                            data-testid="settings-open-3d-studio-btn"
                            onClick={() => openTab("3d-studio")}
                            className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-black/60 px-3 py-2.5 text-left hover:border-white/35 transition-colors cursor-pointer"
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.08] text-white">
                              <Boxes className="h-4 w-4" />
                            </span>
                            <span className="text-xs font-medium text-white truncate">3D Creation</span>
                          </button>
                          <button
                            type="button"
                            data-testid="settings-open-creation-studio-btn"
                            onClick={() => openTab("creation-studio")}
                            className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-black/60 px-3 py-2.5 text-left hover:border-white/35 transition-colors cursor-pointer"
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.08] text-white">
                              <Sparkles className="h-4 w-4" />
                            </span>
                            <span className="text-xs font-medium text-white truncate">Creation Studio</span>
                          </button>
                          <button
                            type="button"
                            data-testid="settings-open-images-btn"
                            onClick={() => openTab("images")}
                            className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-black/60 px-3 py-2.5 text-left hover:border-white/35 transition-colors cursor-pointer"
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.08] text-white">
                              <ImageIcon className="h-4 w-4" />
                            </span>
                            <span className="text-xs font-medium text-white truncate">Image Creation</span>
                          </button>
                          <button
                            type="button"
                            data-testid="settings-open-ide-btn"
                            onClick={() => openTab("ide")}
                            className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-black/60 px-3 py-2.5 text-left hover:border-white/35 transition-colors cursor-pointer"
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.08] text-white">
                              <Code2 className="h-4 w-4" />
                            </span>
                            <span className="text-xs font-medium text-white truncate">Code &amp; Development</span>
                          </button>
                          <button
                            type="button"
                            data-testid="settings-open-cognitive-btn"
                            onClick={() => openTab("cognitive")}
                            className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-black/60 px-3 py-2.5 text-left hover:border-white/35 transition-colors cursor-pointer sm:col-span-2"
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.08] text-white">
                              <Brain className="h-4 w-4" />
                            </span>
                            <span className="text-xs font-medium text-white truncate">Cognitive OS</span>
                          </button>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleToggleMicrophone()}
                      data-testid="stage-mic-toggle-btn"
                      aria-pressed={micActive}
                      aria-label={micActive ? "Character Mic ON, tap to turn OFF" : "Character Mic OFF, tap to turn ON"}
                      className={`w-full inline-flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium cursor-pointer transition-colors ${
                        micActive
                          ? "border-emerald-400/60 bg-emerald-600/20 text-emerald-100"
                          : "border-white/10 bg-black/60 text-neutral-200 hover:border-white/35 hover:text-white"
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        {micActive ? <Mic className="h-4 w-4 text-emerald-300" /> : <MicOff className="h-4 w-4 text-neutral-400" />}
                        <span>Character Mic</span>
                      </span>
                      <span className={`text-[11px] font-semibold ${micActive ? "text-emerald-300" : "text-neutral-400"}`}>
                        {micActive ? "ON" : "OFF"}
                      </span>
                    </button>
                  </section>
                ) : settingsView === "providers" ? (
                  <section
                    data-testid="settings-panel-providers"
                    className="rounded-xl border border-white/10 bg-[#0b0e14] p-3.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {onOpenWorkspaceTab && (
                        <>
                          <button
                            type="button"
                            data-testid="settings-open-providers-btn"
                            onClick={() => openTab("providers")}
                            className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-black/60 px-3 py-2.5 text-left hover:border-white/35 transition-colors cursor-pointer"
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.08] text-white">
                              <Cpu className="h-4 w-4" />
                            </span>
                            <span className="text-xs font-medium text-white truncate">Providers</span>
                          </button>
                          <button
                            type="button"
                            data-testid="settings-open-plugins-btn"
                            onClick={() => openTab("integrations")}
                            className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-black/60 px-3 py-2.5 text-left hover:border-white/35 transition-colors cursor-pointer"
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.08] text-white">
                              <Plug className="h-4 w-4" />
                            </span>
                            <span className="text-xs font-medium text-white truncate">Plugins &amp; APIs</span>
                          </button>
                          <button
                            type="button"
                            data-testid="settings-open-models-btn"
                            onClick={() => openTab("models")}
                            className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-black/60 px-3 py-2.5 text-left hover:border-white/35 transition-colors cursor-pointer"
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.08] text-white">
                              <Sliders className="h-4 w-4" />
                            </span>
                            <span className="text-xs font-medium text-white truncate">AI Models &amp; Router</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        data-testid="settings-open-create-api-btn"
                        onClick={() => openSettingsPanel("create-api", "providers")}
                        className="flex items-center gap-2.5 rounded-xl border border-white/20 bg-white/[0.06] px-3 py-2.5 text-left hover:border-white/40 transition-colors cursor-pointer"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.1] text-white">
                          <KeyRound className="h-4 w-4" />
                        </span>
                        <span className="text-xs font-medium text-white truncate">Create API</span>
                      </button>
                      {onOpenWorkspaceTab && (
                        <>
                          <button
                            type="button"
                            data-testid="settings-open-acquisition-btn"
                            onClick={() => openTab("acquisition")}
                            className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-black/60 px-3 py-2.5 text-left hover:border-white/35 transition-colors cursor-pointer"
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.08] text-white">
                              <Library className="h-4 w-4" />
                            </span>
                            <span className="text-xs font-medium text-white truncate">Acquisition &amp; Training</span>
                          </button>
                          <button
                            type="button"
                            data-testid="settings-open-datacenter-btn"
                            onClick={() => openTab("datacenter")}
                            className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-black/60 px-3 py-2.5 text-left hover:border-white/35 transition-colors cursor-pointer"
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.08] text-white">
                              <Database className="h-4 w-4" />
                            </span>
                            <span className="text-xs font-medium text-white truncate">Data Control Center</span>
                          </button>
                        </>
                      )}
                    </div>

                    <div
                      data-testid="google-services-status-card"
                      className="mt-3 pt-3 border-t border-white/10 space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <Globe className="h-3.5 w-3.5 text-white shrink-0" />
                        <h3 className="text-xs font-semibold text-white">Google Search &amp; Services</h3>
                      </div>
                      {googleServicesLoading ? (
                        <div className="flex items-center gap-2 py-2 text-[11px] text-neutral-400">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Checking live configuration...</span>
                        </div>
                      ) : googleServices.length === 0 ? (
                        <p className="text-[11px] text-neutral-400">
                          Live service status unavailable right now.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {googleServices.map((svc) => (
                            <div
                              key={svc.id}
                              className="rounded-lg border border-white/10 bg-black/60 px-2.5 py-2 space-y-0.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11.5px] font-medium text-white truncate">
                                  {svc.name}
                                </span>
                                <span
                                  className={`text-[10px] font-semibold shrink-0 ${
                                    svc.configured ? "text-emerald-300" : "text-neutral-400"
                                  }`}
                                >
                                  {svc.configured ? "Configured" : "Not Set"}
                                </span>
                              </div>
                              <p className="text-[10px] text-neutral-400 leading-snug">
                                {svc.statusLabel} · {svc.quotaNote}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>
                ) : settingsView === "performance" && onUpdateAnimationSettings ? (
                  <section
                    data-testid="settings-panel-performance"
                    className="rounded-xl border border-white/10 bg-[#0b0e14] p-3.5 space-y-2.5"
                  >
                    <button
                      type="button"
                      aria-pressed={animationSettings.autoAdaptMobile}
                      onClick={() =>
                        onUpdateAnimationSettings({
                          ...animationSettings,
                          autoAdaptMobile: !animationSettings.autoAdaptMobile,
                        })
                      }
                      className="w-full flex items-center justify-between rounded-xl border border-white/10 bg-black/60 px-3 py-2.5 text-xs text-neutral-200 hover:border-white/35 cursor-pointer"
                    >
                      <span>Auto-Adapt for Mobile GPU</span>
                      <span className={animationSettings.autoAdaptMobile ? "font-semibold text-white" : "text-neutral-500"}>
                        {animationSettings.autoAdaptMobile ? "ON" : "OFF"}
                      </span>
                    </button>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-xs text-neutral-200">Idle Sleep Timeout</span>
                      <select
                        value={animationSettings.sleepTimeoutSec}
                        onChange={(e) =>
                          onUpdateAnimationSettings({
                            ...animationSettings,
                            sleepTimeoutSec: Number(e.target.value),
                          })
                        }
                        aria-label="Idle sleep timeout"
                        className="rounded-lg border border-white/15 bg-black px-2.5 py-1.5 text-xs text-neutral-100"
                      >
                        <option value={30}>30s</option>
                        <option value={90}>90s</option>
                        <option value={300}>5m</option>
                        <option value={0}>Never</option>
                      </select>
                    </div>
                  </section>
                ) : settingsView === "advanced" ? (
                  <section
                    data-testid="settings-panel-advanced"
                    className="rounded-xl border border-white/10 bg-[#0b0e14] p-3.5"
                  >
                    <SourceExportMenu
                      label="Export Source (APK / ZIP)"
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/[0.06] px-4 py-2.5 text-xs font-semibold text-white hover:border-white/45 hover:bg-white/[0.1] cursor-pointer transition-colors"
                    />
                  </section>
                ) : (
                  <>
                    {noMatches && (
                      <div className="rounded-xl border border-white/10 bg-black/60 p-5 text-center text-xs text-neutral-400">
                        No matching settings found.
                      </div>
                    )}

                    {/* Quick Actions */}
                    {showCoreSection && (
                      <section data-testid="settings-quick-actions" className="space-y-2 pb-1">
                        {showChatbot && (
                          <button
                            type="button"
                            onClick={() => {
                              setSettingsOpen(false);
                              onOpenChatbot?.();
                            }}
                            data-testid="settings-switch-chatbot-btn"
                            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-white px-4 py-2.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer transition-colors"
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
                            className="w-full rounded-xl border border-white/20 bg-white/[0.08] px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/[0.14] cursor-pointer transition-colors"
                          >
                            {switchModeLabel}
                          </button>
                        )}

                        {showCodingAgent && onOpenWorkspaceTab && (
                          <button
                            type="button"
                            onClick={() => openTab("agent")}
                            data-testid="settings-open-coding-agent-btn"
                            className="group relative w-full overflow-hidden rounded-2xl border border-white/15 bg-[#0b0e14] p-3 text-left hover:border-white/35 hover:bg-white/[0.05] transition-all cursor-pointer"
                          >
                            <div className="relative flex items-center gap-3.5">
                              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/[0.06]">
                                <AgentCoreIcon className="h-8 w-8 grayscale brightness-[1.9] contrast-125" animated={!displaySettings?.reducedMotion} />
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="font-display text-[13.5px] font-semibold tracking-tight text-white truncate">
                                  Autonomous Coding Agent
                                </div>
                                <div className="mt-0.5 text-[11px] leading-snug text-neutral-400 truncate">
                                  Plan, build, test &amp; auto-fix inside sandbox
                                </div>
                              </div>
                              <ChevronRight className="h-4 w-4 text-neutral-400 group-hover:translate-x-0.5 group-hover:text-white transition-all shrink-0" />
                            </div>
                          </button>
                        )}
                      </section>
                    )}

                    {/* Uniform Dedicated Feature Option Cards */}
                    <div className="space-y-2">
                      {showHologramPanelCard &&
                        renderOptionCard({
                          testId: "settings-open-hologram-btn",
                          title: "Hologram",
                          subtitle: "Custom 3D models, color themes, glow & playback",
                          icon: Sparkles,
                          onClick: () => openSettingsPanel("hologram"),
                        })}

                      {showAnimationPanelCard &&
                        renderOptionCard({
                          testId: "settings-open-animation-btn",
                          title: "Animation & Motion",
                          subtitle: "Render quality, wave effects & reduced motion",
                          icon: Zap,
                          onClick: () => openSettingsPanel("animation"),
                        })}

                      {showDisplayAppearanceCard &&
                        renderOptionCard({
                          testId: "settings-open-display-btn",
                          title: "Appearance & Display",
                          subtitle: "Theme, scale, hologram brightness & chat opacity",
                          icon: Palette,
                          onClick: () => openSettingsPanel("display"),
                        })}

                      {showVoiceSection &&
                        renderOptionCard({
                          testId: "settings-open-voice-studio-btn",
                          title: "Voice & Character Studio",
                          subtitle: "Manage voices, tones & neural speech",
                          icon: Mic,
                          onClick: () => openSettingsPanel("voice"),
                        })}

                      {showToolsSection &&
                        renderOptionCard({
                          testId: "settings-open-tools-btn",
                          title: "Chatbot & Tools",
                          subtitle: "Creative workspaces & live mic controls",
                          icon: Boxes,
                          onClick: () => openSettingsPanel("tools"),
                        })}

                      {showProvidersSection &&
                        renderOptionCard({
                          testId: "settings-open-providers-panel-btn",
                          title: "AI Providers & APIs",
                          subtitle: "Models, routing, plugins & external API access",
                          icon: Cpu,
                          onClick: () => openSettingsPanel("providers"),
                        })}

                      {showGpuSection &&
                        onOpenWorkspaceTab &&
                        renderOptionCard({
                          testId: "settings-open-gpu-btn",
                          title: "GPU Connections",
                          subtitle: "Connect Kaggle / remote Free GPU endpoint",
                          icon: Plug,
                          onClick: () => openTab("images"),
                        })}

                      {showPerformanceSection &&
                        renderOptionCard({
                          testId: "settings-open-performance-btn",
                          title: "Performance & Optimization",
                          subtitle: "Adaptive mobile GPU budget & idle sleep",
                          icon: Gauge,
                          onClick: () => openSettingsPanel("performance"),
                        })}

                      {showAdvancedSection &&
                        renderOptionCard({
                          testId: "settings-open-advanced-btn",
                          title: "Advanced Settings",
                          subtitle: "Package & export full application source",
                          icon: Settings2,
                          onClick: () => openSettingsPanel("advanced"),
                        })}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
};
