import React, { useState } from "react";
import { CheckCircle2, Download, WifiOff, X } from "lucide-react";
import { useOnlineStatus, usePWAInstall } from "../utils/usePWAInstall";

interface PWAInstallButtonProps {
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ className = "" }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-950/50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-200">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Installed App
      </span>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        data-testid="pwa-install-btn"
        className={
          className ||
          "inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-500 cursor-pointer transition-colors"
        }
      >
        <Download className="h-3.5 w-3.5" />
        <span>Install Web App (PWA)</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            className ||
            "inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-sky-500/45 bg-sky-600/20 px-3 py-2 text-xs font-semibold text-sky-100 hover:bg-sky-600/30 cursor-pointer transition-colors"
          }
        >
          <Download className="h-3.5 w-3.5" />
          <span>Install on iPhone / iPad</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-[140] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl border border-neutral-700 bg-[#0a0f1d] p-5 shadow-2xl space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-white">
                  Install on iPhone / iPad
                </h3>
                <button
                  type="button"
                  aria-label="Close iOS install instructions"
                  onClick={() => setShowIOSGuide(false)}
                  className="rounded-lg border border-neutral-800 p-1 text-neutral-400 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs text-neutral-300 leading-relaxed">
                1. Tap the <strong>Share</strong> button in the Safari toolbar.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
                <br />
                3. Tap <strong>Add</strong> to launch AETHER &amp; AERIS full-screen.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-lg bg-sky-600 py-2 text-xs font-semibold text-white hover:bg-sky-500 cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-[110] flex items-center gap-2 rounded-lg border border-amber-400/50 bg-amber-950/95 px-3 py-1.5 text-xs font-medium text-amber-100 shadow-lg backdrop-blur-sm"
    >
      <WifiOff className="h-3.5 w-3.5 text-amber-300 shrink-0" />
      <span>Offline Mode — Local data and cached shell active. Auto-reconnecting…</span>
    </div>
  );
};
