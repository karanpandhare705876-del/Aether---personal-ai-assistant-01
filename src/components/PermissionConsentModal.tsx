import React from "react";
import {
  Camera,
  FileUp,
  Mic,
  Monitor,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";

export type PermissionKind = "camera" | "microphone" | "screen" | "files";

interface PermissionConsentModalProps {
  open: boolean;
  kind: PermissionKind;
  deniedHelp?: boolean;
  onAllow: () => void;
  onDeny: () => void;
}

const PERMISSION_COPY: Record<
  PermissionKind,
  {
    title: string;
    summary: string;
    detail: string;
    browserHint: string;
  }
> = {
  camera: {
    title: "Allow Camera Access?",
    summary: "Capture photos directly from your camera to attach and analyze in chat.",
    detail:
      "Only the frames you snap and send are attached to your prompt. Video stream stops immediately when you snap or close the camera.",
    browserHint:
      "Your browser or OS blocked camera access. Open your browser site permissions (lock/camera icon in the address bar) or OS Camera Privacy settings, allow access, and retry.",
  },
  microphone: {
    title: "Allow Microphone Access?",
    summary: "Speak to transcribe voice prompts, control stages, or use hands-free voice chat.",
    detail:
      "Audio is used strictly for live speech recognition or transcription when you activate the microphone and stops immediately when you press Stop or Cancel.",
    browserHint:
      "Your browser or OS blocked microphone access. Enable Microphone access in your address bar site permissions or OS Privacy settings, then tap Retry.",
  },
  screen: {
    title: "Allow Screen Capture?",
    summary: "Choose a browser tab, window, or screen frame to share as an image in chat.",
    detail:
      "Only a single snapshot of the screen/window you select is attached to your message; screen sharing ends immediately after capture.",
    browserHint:
      "Screen sharing permission was declined or unavailable. Re-enable Screen Recording / Display Capture in browser or OS permissions and try again.",
  },
  files: {
    title: "Allow File & Media Picker?",
    summary: "Select images, audio, video, PDFs, or text documents from your device.",
    detail:
      "Files are validated locally in your browser (max 20 MB per file) and only uploaded or analyzed for the messages you send.",
    browserHint:
      "Storage / file picker access was blocked. Allow file selection in your browser or device settings and try again.",
  },
};

export const PermissionConsentModal: React.FC<PermissionConsentModalProps> = ({
  open,
  kind,
  deniedHelp = false,
  onAllow,
  onDeny,
}) => {
  if (!open) return null;
  const copy = PERMISSION_COPY[kind];

  const Icon =
    kind === "camera"
      ? Camera
      : kind === "microphone"
      ? Mic
      : kind === "screen"
      ? Monitor
      : FileUp;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={copy.title}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-neutral-800 bg-[#0d0d0f] shadow-2xl">
        <div className="flex items-center justify-between border-b border-neutral-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-white">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-sky-500/40 bg-sky-950/30">
              {deniedHelp ? (
                <ShieldAlert className="h-4 w-4 text-amber-400" />
              ) : (
                <Icon className="h-4 w-4 text-sky-400" />
              )}
            </div>
            <span>{deniedHelp ? "Permission Required" : copy.title}</span>
          </div>
          <button
            type="button"
            onClick={onDeny}
            aria-label="Close permission dialog"
            className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-5 text-xs leading-relaxed">
          {deniedHelp ? (
            <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 p-3.5 text-amber-100">
              {copy.browserHint}
            </div>
          ) : (
            <>
              <p className="text-sm font-medium text-neutral-100">{copy.summary}</p>
              <div className="flex items-start gap-2 rounded-xl border border-neutral-800 bg-black p-3 text-neutral-400">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>{copy.detail}</span>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-neutral-800 bg-black/50 px-5 py-3.5">
          <button
            type="button"
            onClick={onDeny}
            className="min-h-[38px] rounded-xl border border-neutral-700 bg-black px-4 py-1.5 text-xs font-medium text-neutral-300 hover:border-neutral-500 hover:text-white cursor-pointer"
          >
            {deniedHelp ? "Close" : "Don't Allow"}
          </button>
          <button
            type="button"
            onClick={onAllow}
            className="min-h-[38px] rounded-xl bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
          >
            {deniedHelp ? "Retry" : "Allow"}
          </button>
        </div>
      </div>
    </div>
  );
};
