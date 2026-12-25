import React, { useEffect, useState } from "react";
import {
  Archive,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Info,
  Laptop,
  Monitor,
  Smartphone,
  Terminal,
  X,
} from "lucide-react";
import { PWAInstallButton } from "./PWAInstallButton";

type PlatformId = "web" | "android" | "windows" | "macos" | "linux";

interface PlatformArtifactInfo {
  id: PlatformId;
  label: string;
  packageFormat: string;
  status: "live" | "ready" | "ci_required";
  ready: boolean;
  fileName: string | null;
  sizeBytes: number;
  sha256: string | null;
  downloadUrl: string | null;
  workflowFile: string | null;
  reason: string;
  nativeFeatures: string[];
  limitations: string | null;
}

interface PlatformStatusResponse {
  ok: boolean;
  ecosystem: string;
  version: string;
  backendUrl: string;
  unifiedBrain: boolean;
  secretsExposedInClients: boolean;
  githubRepo: string;
  githubReleasesUrl: string;
  platforms: PlatformArtifactInfo[];
  checkedAt: string;
}

interface SourceExportMenuProps {
  label?: string;
  compact?: boolean;
  className?: string;
}

function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function platformIcon(id: PlatformId) {
  switch (id) {
    case "web":
      return <Globe className="h-4 w-4 text-sky-400 shrink-0" />;
    case "android":
      return <Smartphone className="h-4 w-4 text-emerald-400 shrink-0" />;
    case "windows":
      return <Monitor className="h-4 w-4 text-indigo-300 shrink-0" />;
    case "macos":
      return <Laptop className="h-4 w-4 text-slate-200 shrink-0" />;
    case "linux":
      return <Terminal className="h-4 w-4 text-amber-300 shrink-0" />;
  }
}

export const SourceExportMenu: React.FC<SourceExportMenuProps> = ({
  label = "Download Center",
  compact = false,
  className = "",
}) => {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<PlatformStatusResponse | null>(null);
  const [selectedInfoId, setSelectedInfoId] = useState<PlatformId | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoadError(null);
    setSelectedInfoId(null);
    void fetch("/api/platform/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: PlatformStatusResponse | null) => {
        if (data?.ok) {
          setStatus(data);
        } else {
          setLoadError("Could not read platform build status. Check that the backend server is running.");
        }
      })
      .catch(() => {
        setLoadError("Could not reach the platform distribution API. Verify your connection.");
      });
  }, [open]);

  const handleCopyBackendUrl = () => {
    if (!status?.backendUrl) return;
    void navigator.clipboard?.writeText(status.backendUrl).then(() => {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    });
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
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <div
            data-testid="source-export-modal"
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-neutral-700 bg-[#0a0f1d] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  Universal Download Center — AETHER &amp; AERIS
                </h3>
                <p className="mt-0.5 text-xs text-neutral-400">
                  One Central Brain across Web, Android, Windows, macOS &amp; Linux. Download links appear only for verified builds.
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

            {status?.backendUrl && (
              <div className="rounded-xl border border-sky-500/25 bg-[#060b16] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-400">
                    Unified HTTPS Backend
                  </div>
                  <div className="truncate font-mono text-[11px] text-neutral-200">
                    {status.backendUrl}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyBackendUrl}
                  className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 py-1 text-[11px] font-medium text-neutral-100 hover:border-sky-400/60 cursor-pointer shrink-0"
                >
                  {copiedUrl ? <CheckCircle2 className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedUrl ? "Copied" : "Copy URL"}</span>
                </button>
              </div>
            )}

            {loadError && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-950/30 p-2.5 text-[11px] text-amber-100">
                <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
                <p>{loadError}</p>
              </div>
            )}

            {/* Platform Matrix */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(status?.platforms ?? []).map((plat) => {
                const isExpanded = selectedInfoId === plat.id;
                const badgeClass =
                  plat.status === "live" || plat.status === "ready"
                    ? "border-emerald-500/40 bg-emerald-950/50 text-emerald-200"
                    : "border-amber-500/40 bg-amber-950/50 text-amber-200";
                const badgeText =
                  plat.status === "live"
                    ? "Live"
                    : plat.status === "ready"
                    ? `Verified${plat.sizeBytes ? ` · ${formatSize(plat.sizeBytes)}` : ""}`
                    : "Build via CI";

                return (
                  <div
                    key={plat.id}
                    data-testid={`platform-card-${plat.id}`}
                    className={`rounded-xl border border-neutral-800 bg-[#060b16] p-3.5 space-y-2.5 ${
                      plat.id === "web" ? "sm:col-span-2 border-sky-500/35" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold text-white min-w-0">
                        {platformIcon(plat.id)}
                        <span className="truncate">{plat.label}</span>
                      </div>
                      <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] shrink-0 ${badgeClass}`}>
                        {(plat.status === "live" || plat.status === "ready") && (
                          <CheckCircle2 className="h-3 w-3" />
                        )}
                        {badgeText}
                      </span>
                    </div>

                    <div className="text-[11px] text-neutral-400 leading-relaxed">
                      <span className="text-neutral-300 font-medium">{plat.packageFormat}.</span>{" "}
                      {plat.reason}
                    </div>

                    {plat.sha256 && (
                      <div className="rounded bg-black/60 border border-neutral-800 px-2 py-1 font-mono text-[10px] text-neutral-400 truncate">
                        SHA-256: {plat.sha256}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      {plat.id === "web" && (
                        <>
                          <a
                            href={plat.downloadUrl || "/"}
                            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 transition-colors"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>Open Web App</span>
                          </a>
                          <div className="flex-1 min-w-[160px]">
                            <PWAInstallButton />
                          </div>
                        </>
                      )}

                      {plat.id !== "web" && plat.ready && plat.downloadUrl && (
                        <a
                          href={plat.downloadUrl}
                          download={plat.fileName || undefined}
                          data-testid={`export-option-${plat.id}`}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Download {plat.label}</span>
                        </a>
                      )}

                      {plat.id !== "web" && !plat.ready && (
                        <a
                          href={status?.githubReleasesUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 py-1.5 text-[11px] font-medium text-neutral-200 hover:border-sky-400/50 transition-colors"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>GitHub Releases</span>
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => setSelectedInfoId(isExpanded ? null : plat.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-neutral-800 px-2 py-1.5 text-[11px] text-neutral-400 hover:text-white cursor-pointer"
                      >
                        <Info className="h-3 w-3" />
                        <span>{isExpanded ? "Hide details" : "Details"}</span>
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="rounded-lg border border-neutral-800/80 bg-black/50 p-2.5 space-y-1.5 text-[11px]">
                        <div className="font-medium text-neutral-200">Native capabilities:</div>
                        <ul className="list-disc pl-4 space-y-0.5 text-neutral-400">
                          {plat.nativeFeatures.map((feat) => (
                            <li key={feat}>{feat}</li>
                          ))}
                        </ul>
                        {plat.limitations && (
                          <p className="pt-1 text-amber-200/90 leading-snug">
                            Note: {plat.limitations}
                          </p>
                        )}
                        {plat.workflowFile && (
                          <p className="font-mono text-[10px] text-sky-300/85">
                            CI workflow: {plat.workflowFile}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Source Code & Project Exports */}
            <div className="rounded-xl border border-neutral-800 bg-[#060b16] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Archive className="h-4 w-4 text-sky-400 shrink-0" />
                  <span>Complete Source &amp; Build Projects (Zero Secrets)</span>
                </div>
                <span className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-950/50 px-1.5 py-0.5 text-[10px] text-emerald-200">
                  <CheckCircle2 className="h-3 w-3" />
                  Ready
                </span>
              </div>
              <p className="text-[11px] text-neutral-400 leading-relaxed">
                Includes frontend, unified Express backend, PWA manifest &amp; service worker, <code className="text-sky-200">android-companion/</code> Gradle project, <code className="text-sky-200">desktop/</code> Electron app, and GitHub Actions release workflows. Private keys and personal recordings are excluded.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <a
                  href="/api/system/export-github.zip"
                  download="aether-aeris-complete-source.zip"
                  data-testid="export-option-full-zip"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-500 transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Complete Source ZIP</span>
                </a>
                <a
                  href="/api/system/export-android.zip"
                  download="aether-aeris-android-companion.zip"
                  data-testid="export-option-android-zip"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-indigo-400/50 bg-indigo-600/20 px-3 py-2 text-xs font-semibold text-indigo-100 hover:bg-indigo-600/30 transition-colors"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>Android Project ZIP</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
