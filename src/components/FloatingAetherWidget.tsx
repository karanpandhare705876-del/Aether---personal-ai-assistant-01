import React, { useEffect, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  Minimize2,
  Maximize2,
  X,
  Eye,
  Volume2,
  VolumeX,
  Send,
  Loader2,
  Smartphone,
  MessageSquare,
} from "lucide-react";
import {
  AetherActivityState,
  CoreVisualMode,
  DeviceAutomationActionMeta,
  VoiceSettingsState,
} from "../types/aether";
import { voiceAudioController } from "../utils/voicePlayer";
import {
  isNativeAndroidSttAvailable,
  startNativeAndroidRecognition,
} from "../utils/nativeAndroidVoice";
import {
  AerisSpatialState,
  AppVoiceCommandType,
  applyAerisCommand,
  classifyVoiceCommand,
} from "../utils/aerisVoiceCommands";
import { AetherLogo } from "./AetherLogo";
import { DeviceAutomationCard } from "./DeviceAutomationCard";

interface FloatingAetherWidgetProps {
  open: boolean;
  mode: CoreVisualMode;
  brandLabel?: string;
  activity: AetherActivityState;
  speechAmplitude: number;
  voiceSettings: VoiceSettingsState;
  latestAutomation?: { id: string; automation: DeviceAutomationActionMeta };
  onModeChange: (mode: CoreVisualMode) => void;
  onUpdateAerisState?: React.Dispatch<React.SetStateAction<AerisSpatialState>>;
  onAppVoiceCommand?: (command: AppVoiceCommandType, rawText: string) => void;
  onClose: () => void;
  onOpenFullChatbot: () => void;
  onQuickAsk: (prompt: string) => Promise<string | null>;
  onAmplitudeChange: (amp: number) => void;
  onActivityChange: (state: AetherActivityState) => void;
  onUpdateAutomation?: (msgId: string, updated: DeviceAutomationActionMeta) => void;
  onOpenIdeWorkspace?: () => void;
}

export const FloatingAetherWidget: React.FC<FloatingAetherWidgetProps> = ({
  open,
  brandLabel = "AERIS",
  activity,
  speechAmplitude,
  voiceSettings,
  latestAutomation,
  onUpdateAerisState,
  onAppVoiceCommand,
  onClose,
  onOpenFullChatbot,
  onQuickAsk,
  onAmplitudeChange,
  onActivityChange,
  onUpdateAutomation,
  onOpenIdeWorkspace,
}) => {
  const [pos, setPos] = useState({ x: 24, y: 84 });
  const [size, setSize] = useState({ w: 310, h: 390 });
  const [minimized, setMinimized] = useState(false);
  const [transparentBg, setTransparentBg] = useState(false);
  const [input, setInput] = useState("");
  const [replyText, setReplyText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [androidGuideOpen, setAndroidGuideOpen] = useState(false);

  const dragStateRef = useRef<{
    type: "move" | "resize" | null;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  }>({
    type: null,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
    origW: 310,
    origH: 390,
  });

  useEffect(() => {
    if (!open) return;
    const onMove = (e: PointerEvent) => {
      const st = dragStateRef.current;
      if (!st.type) return;
      const dx = e.clientX - st.startX;
      const dy = e.clientY - st.startY;
      if (st.type === "move") {
        const maxX = Math.max(8, window.innerWidth - (minimized ? 96 : st.origW));
        const maxY = Math.max(8, window.innerHeight - (minimized ? 56 : st.origH));
        setPos({
          x: Math.max(8, Math.min(maxX, st.origX + dx)),
          y: Math.max(8, Math.min(maxY, st.origY + dy)),
        });
      } else if (st.type === "resize") {
        setSize({
          w: Math.max(250, Math.min(520, st.origW + dx)),
          h: Math.max(300, Math.min(620, st.origH + dy)),
        });
      }
    };
    const onUp = () => {
      dragStateRef.current.type = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [open, minimized]);

  if (!open) return null;

  const startDrag = (type: "move" | "resize", e: React.PointerEvent) => {
    e.stopPropagation();
    dragStateRef.current = {
      type,
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
      origW: size.w,
      origH: size.h,
    };
  };

  const applyWidgetVoiceCommand = (transcript: string): boolean => {
    const parsed = classifyVoiceCommand(transcript);
    if (!parsed) return false;

    if (parsed.kind === "app") {
      onAppVoiceCommand?.(parsed.command, transcript);
      setReplyText(`Executed command "${transcript.trim()}".`);
      return true;
    }

    const cmd = parsed.command;
    onUpdateAerisState?.((prev) => applyAerisCommand(prev, cmd));

    if (cmd === "move_left") {
      setPos((p) => ({ ...p, x: Math.max(12, p.x - 110) }));
    } else if (cmd === "move_right") {
      setPos((p) => ({
        ...p,
        x: Math.min(Math.max(12, window.innerWidth - size.w - 12), p.x + 110),
      }));
    } else if (cmd === "move_up") {
      setPos((p) => ({ ...p, y: Math.max(12, p.y - 85) }));
    } else if (cmd === "move_down") {
      setPos((p) => ({
        ...p,
        y: Math.min(Math.max(12, window.innerHeight - size.h - 12), p.y + 85),
      }));
    } else if (cmd === "come_here") {
      setPos({
        x: Math.max(12, Math.round((window.innerWidth - size.w) / 2)),
        y: Math.max(72, Math.round((window.innerHeight - size.h) / 2)),
      });
    } else if (cmd === "reset") {
      setPos({ x: 24, y: 84 });
    }
    setReplyText(`Executed command "${cmd.replace(/_/g, " ")}".`);
    return true;
  };

  const handleVoiceMic = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      if (isNativeAndroidSttAvailable()) {
        let heardNative = "";
        const handle = startNativeAndroidRecognition({
          lang: voiceSettings?.profiles?.[voiceSettings.activeVoice]?.language || "en-IN",
          onPartial: (t) => setInput(t),
          onFinal: (t) => {
            heardNative = t.trim();
            setInput(heardNative);
          },
          onEnd: () => {
            setListening(false);
            onActivityChange("idle");
            if (heardNative) {
              if (!applyWidgetVoiceCommand(heardNative)) {
                void submitQuickPrompt(heardNative);
              } else {
                setInput("");
              }
            }
          },
        });
        if (handle) {
          setListening(true);
          onActivityChange("listening");
          return;
        }
      }
      setReplyText("Type your message below or open Full Chatbot for voice transcription.");
      return;
    }
    const rec = new Rec();
    rec.lang = "en-IN";
    rec.interimResults = false;
    let heard = "";
    rec.onresult = (ev) => {
      heard = ev.results?.[0]?.[0]?.transcript ?? "";
      setInput(heard);
    };
    rec.onerror = () => {
      setListening(false);
      onActivityChange("idle");
    };
    rec.onend = () => {
      setListening(false);
      onActivityChange("idle");
      if (heard.trim()) {
        if (!applyWidgetVoiceCommand(heard.trim())) {
          void submitQuickPrompt(heard.trim());
        } else {
          setInput("");
        }
      }
    };
    setListening(true);
    onActivityChange("listening");
    rec.start();
  };

  const submitQuickPrompt = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || busy) return;
    if (applyWidgetVoiceCommand(clean)) {
      setInput("");
      return;
    }
    setInput("");
    setBusy(true);
    onActivityChange("thinking");
    try {
      const answer = await onQuickAsk(clean);
      if (answer) {
        setReplyText(answer);
      }
    } finally {
      setBusy(false);
    }
  };

  if (minimized) {
    return (
      <div
        style={{ left: pos.x, top: pos.y }}
        onPointerDown={(e) => startDrag("move", e)}
        className="fixed z-50 flex items-center gap-2 rounded-full border border-neutral-700 bg-black/95 px-3.5 py-2 shadow-2xl cursor-move select-none"
      >
        <span
          className={`h-2.5 w-2.5 rounded-full ${
            activity !== "idle" ? "bg-sky-400" : "bg-neutral-400"
          }`}
        />
        <span className="text-xs font-semibold text-white">
          {brandLabel}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setMinimized(false);
          }}
          aria-label="Restore floating widget"
          className="rounded-full p-1 text-neutral-300 hover:bg-neutral-800 hover:text-white cursor-pointer"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div
      style={{ left: pos.x, top: pos.y, width: size.w, height: size.h }}
      className={`fixed z-50 flex flex-col overflow-hidden rounded-2xl border transition-colors shadow-[0_20px_70px_rgba(0,0,0,0.8)] ${
        transparentBg
          ? "border-sky-400/35 bg-[#050814]/82"
          : "border-neutral-800 bg-[#09090b]/96"
      }`}
    >
      {/* Drag Handle & Controls */}
      <div
        onPointerDown={(e) => startDrag("move", e)}
        className="flex items-center justify-between gap-2 border-b border-neutral-800 bg-black/90 px-3 py-2 cursor-move select-none"
      >
        <div className="flex items-center gap-1.5">
          <AetherLogo className="h-4 w-4" animated={activity !== "idle" && activity !== "offline"} />
          <span className="ml-0.5 text-[11px] font-semibold text-neutral-200">
            {brandLabel} · {voiceSettings.activeVoice.toUpperCase()}
          </span>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setTransparentBg((v) => !v)}
            title={transparentBg ? "Solid Background" : "Transparent Background"}
            className={`rounded p-1 cursor-pointer ${
              transparentBg ? "text-sky-400" : "text-neutral-400 hover:text-white"
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setAndroidGuideOpen((v) => !v)}
            title="Android System Overlay Info"
            className={`rounded p-1 cursor-pointer ${
              androidGuideOpen ? "text-sky-400" : "text-neutral-400 hover:text-white"
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMinimized(true)}
            title="Minimize"
            className="rounded p-1 text-neutral-400 hover:text-white cursor-pointer"
          >
            <Minimize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close Floating Window"
            className="rounded p-1 text-neutral-400 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Android Native Overlay Info Drawer */}
      {androidGuideOpen && (
        <div className="border-b border-neutral-800 bg-black p-3 text-[11px] text-neutral-300 space-y-1">
          <div className="font-semibold text-white">
            Android App Overlay Mode (/android-companion/)
          </div>
          <p className="text-neutral-400 leading-relaxed">
            Browsers keep floating panels inside this tab. For system-wide floating over Android apps, build the included Kotlin service (`SYSTEM_ALERT_WINDOW`).
          </p>
        </div>
      )}

      {/* AETHER Plasma Core Visual */}
      <div className="relative flex flex-1 min-h-[140px] items-center justify-center overflow-hidden p-2">
        <div
          style={{
            transform: `scale(${1 + speechAmplitude * 0.16})`,
          }}
          className="flex h-36 w-36 items-center justify-center rounded-full border border-sky-400/40 bg-sky-950/25 transition-transform duration-150 shadow-[0_0_40px_rgba(56,189,248,0.4)]"
        >
          <AetherLogo className="h-28 w-28" animated={activity !== "idle" && activity !== "offline"} />
        </div>

        {(isSpeaking || activity === "speaking") && (
          <button
            type="button"
            onClick={() => {
              voiceAudioController.stop();
              setIsSpeaking(false);
              onAmplitudeChange(0);
              onActivityChange("idle");
            }}
            className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-lg border border-neutral-700 bg-black/90 px-2 py-1 text-[11px] text-white cursor-pointer"
          >
            <VolumeX className="h-3 w-3" />
            <span>Stop</span>
          </button>
        )}
      </div>

      {/* Latest Reply Snippet & Automation Card */}
      {(replyText || latestAutomation) && (
        <div
          className={`${
            latestAutomation ? "max-h-60" : "max-h-40"
          } overflow-y-auto border-t border-neutral-800 bg-black/90 px-3 py-2 text-xs text-neutral-200`}
        >
          {replyText && <p className="leading-relaxed">{replyText}</p>}
          {latestAutomation && (
            <DeviceAutomationCard
              automation={latestAutomation.automation}
              executionKey={latestAutomation.id}
              compact
              onOpenIdeWorkspace={onOpenIdeWorkspace}
              onUpdateAutomation={
                onUpdateAutomation
                  ? (updated) => onUpdateAutomation(latestAutomation.id, updated)
                  : undefined
              }
            />
          )}
        </div>
      )}

      {/* Quick Voice & Text Input */}
      <div className="border-t border-neutral-800 bg-black/95 p-2 space-y-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuickPrompt(input);
          }}
          className="flex items-center gap-1.5"
        >
          <button
            type="button"
            onClick={handleVoiceMic}
            className={`rounded-lg p-1.5 cursor-pointer transition-colors ${
              listening ? "bg-white text-black ring-2 ring-sky-400/60" : "text-neutral-300 hover:bg-neutral-800"
            }`}
            title="Speak or say AERIS motion command"
          >
            {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask anything"
            className="min-w-0 flex-1 rounded-lg border border-neutral-800 bg-neutral-950 px-2.5 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="rounded-lg bg-white p-1.5 text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
            title="Send"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          </button>
        </form>

        <div className="flex items-center justify-between text-[11px] text-neutral-400 px-0.5">
          <button
            type="button"
            onClick={onOpenFullChatbot}
            className="inline-flex items-center gap-1 text-white hover:text-neutral-300 cursor-pointer"
          >
            <MessageSquare className="h-3 w-3" />
            <span>Open Full Chatbot</span>
          </button>

          <span className="inline-flex items-center gap-1">
            <Volume2 className="h-3 w-3" />
            <span>{voiceSettings.muted ? "Muted" : activity !== "idle" ? activity : "Ready"}</span>
          </span>
        </div>
      </div>

      {/* Bottom-Right Resize Grip */}
      <div
        onPointerDown={(e) => startDrag("resize", e)}
        title="Drag to resize"
        className="absolute bottom-0 right-0 h-4 w-4 cursor-nwse-resize"
      >
        <div className="absolute bottom-1 right-1 h-2 w-2 border-b-2 border-r-2 border-neutral-500" />
      </div>
    </div>
  );
};
