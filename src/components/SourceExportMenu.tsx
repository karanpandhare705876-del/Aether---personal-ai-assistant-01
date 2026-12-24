import React, { useEffect, useState } from "react";
import { Archive, CheckCircle2, Download, Info, Smartphone, X } from "lucide-react";

interface ExportOptionsStatus {
  zipReady: boolean;
  githubWorkflowIncluded: boolean;
  apkReady: boolean;
  apkFileName: string | null;
  apkSizeBytes: number;
  reason: string;
}

interface SourceExportMenuProps {
  label?: string;
  compact?: boolean;
  className?: string;
}

export const SourceExportMenu: React.FC<SourceExportMenuProps> = ({
  label = "Download Center",
  compact = false,
  className = "",
}) => {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<ExportOptionsStatus | null>(null);
  const [apkMessage, setApkMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setApkMessage(null);
    void fetch("/api/system/export-options")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ExportOptionsStatus | null) => {
        if (data) setStatus(data);
      })
      .catch(() => {
        setApkMessage("Could not check APK build status. Verify the server is running.");
      });
  }, [open]);

  const handleDownloadApk = () => {
    if (status?.apkReady) {
      const a = document.createElement("a");
      a.href = "/api/system/export-apk";
      a.download = status.apkFileName || "aether-aeris-companion.apk";
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }
    setApkMessage(
      status?.reason ||
        "Android SDK / JDK 17 is not installed on this server, so a compiled .apk cannot be generated here. Use Option 1 (Complete Source Code) and build the installable APK with Android Studio or the included GitHub Actions workflow (.github/workflows/build-android-apk.yml)."
    );
  };

  return (
    <>
      <button
        type="button"
        data-testid="open-source-export-menu"
        onClick={() => setOpen(true)}
        className={
          className ||
          `inline-flex items-center gap-1.5 rounded-xl border border-neutral-800 bg-black text-xs font-medium text-white hover:border-neutral-600 cursor-pointer ${
            compact ? "min-h-[32px] px-2.5 py-1" : "min-h-[38px] px-3.5 py-2"
          }`
        }
      >
        <Download className="h-3.5 w-3.5" />
        <span>{label}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <div
            data-testid="source-export-modal"
            className="w-full max-w-md rounded-2xl border border-neutral-700 bg-[#0a0f1d] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  Download Center
                </h3>
                <p className="mt-0.5 text-xs text-neutral-400">
                  AETHER &amp; AERIS production packages (zero secrets included).
                </p>
              </div>
              <button
                type="button"
                aria-label="Close download center"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-neutral-800 p-1.5 text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3">
              {/* Option 1: Download Complete Source Code */}
              <div className="rounded-xl border border-sky-500/35 bg-[#060b16] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Archive className="h-4 w-4 text-sky-400 shrink-0" />
                    <span>1. Download Complete Source Code</span>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-950/50 px-1.5 py-0.5 text-[10px] text-emerald-200 shrink-0">
                    <CheckCircle2 className="h-3 w-3" />
                    Ready
                  </span>
                </div>
                <p className="text-[11px] text-neutral-400 leading-relaxed">
                  Complete clean ZIP with frontend, backend, APIs, database schema, AI routing, 3D holograms, voice engine, Android Gradle project, GitHub Actions APK workflow, README, and <code className="text-sky-200">.env.example</code>. No private keys or personal recordings included.
                </p>
                <a
                  href="/api/system/export-github.zip"
                  download="aether-aeris-complete-source.zip"
                  data-testid="export-option-full-zip"
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-500 cursor-pointer transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download Complete Source Code (ZIP)</span>
                </a>
              </div>

              {/* Option 2: Download Complete Android APK */}
              <div className="rounded-xl border border-indigo-500/35 bg-[#060b16] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Smartphone className="h-4 w-4 text-indigo-300 shrink-0" />
                    <span>2. Download Complete Android APK</span>
                  </div>
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] shrink-0 ${
                      status?.apkReady
                        ? "border-emerald-500/40 bg-emerald-950/50 text-emerald-200"
                        : "border-amber-500/40 bg-amber-950/50 text-amber-200"
                    }`}
                  >
                    {status?.apkReady ? "Ready" : "SDK Required"}
                  </span>
                </div>
                <p className="text-[11px] text-neutral-400 leading-relaxed">
                  {status?.apkReady
                    ? `Verified installable APK (${Math.max(1, Math.round((status.apkSizeBytes || 0) / 1024 / 1024))} MB) built from the current production source code without embedded API keys.`
                    : "Compiled .apk is not available on this Linux server because JDK 17 / Android SDK are not installed here. Build the real APK from Option 1 via Android Studio or GitHub Actions."}
                </p>
                <button
                  type="button"
                  data-testid="export-option-apk"
                  onClick={handleDownloadApk}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-400/55 bg-indigo-600/25 px-3 py-2 text-xs font-semibold text-indigo-100 hover:bg-indigo-600/35 cursor-pointer transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>
                    {status?.apkReady
                      ? "Download Complete Android APK"
                      : "Download Complete Android APK (Check Status)"}
                  </span>
                </button>
                {apkMessage && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-950/30 p-2.5 text-[11px] text-amber-100 leading-snug">
                    <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
                    <p>{apkMessage}</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
