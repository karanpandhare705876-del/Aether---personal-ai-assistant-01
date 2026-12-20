import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Copy,
  Download,
  Laptop,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Workflow,
  X,
} from "lucide-react";
import { apiUrl, authFetch } from "../utils/apiClient";

export interface PairedDeviceItem {
  id: string;
  name: string;
  type: "android" | "laptop" | "n8n";
  platform?: string;
  capabilities: string[];
  createdAt: number;
  lastSeenAt: number;
  online: boolean;
}

export interface BridgeCommandItem {
  id: string;
  deviceId: string;
  deviceName: string;
  deviceType: "android" | "laptop" | "n8n";
  actionType: string;
  label: string;
  status:
    | "awaiting_approval"
    | "queued"
    | "dispatched"
    | "completed"
    | "failed"
    | "cancelled";
  safetyRisk: string;
  resultNote?: string;
  createdAt: number;
}

interface DeviceBridgePanelProps {
  open: boolean;
  onClose: () => void;
  onDevicesChanged?: (devices: PairedDeviceItem[]) => void;
}

export const DeviceBridgePanel: React.FC<DeviceBridgePanelProps> = ({
  open,
  onClose,
  onDevicesChanged,
}) => {
  const [devices, setDevices] = useState<PairedDeviceItem[]>([]);
  const [commands, setCommands] = useState<BridgeCommandItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [pairType, setPairType] = useState<"laptop" | "android">("laptop");
  const [pairLabel, setPairLabel] = useState("");
  const [pairBusy, setPairBusy] = useState(false);
  const [pairingResult, setPairingResult] = useState<{
    code: string;
    expiresAt: number;
    type: "laptop" | "android";
  } | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const [devRes, cmdRes] = await Promise.all([
        authFetch("/api/bridge/devices"),
        authFetch("/api/bridge/commands?limit=12"),
      ]);
      const devData = (await devRes.json()) as {
        ok?: boolean;
        devices?: PairedDeviceItem[];
      };
      const cmdData = (await cmdRes.json()) as {
        ok?: boolean;
        commands?: BridgeCommandItem[];
      };
      const nextDevices = Array.isArray(devData.devices) ? devData.devices : [];
      setDevices(nextDevices);
      setCommands(Array.isArray(cmdData.commands) ? cmdData.commands : []);
      onDevicesChanged?.(nextDevices);
    } catch {
      setErrorMsg("Could not load paired devices.");
    } finally {
      setLoading(false);
    }
  }, [onDevicesChanged]);

  useEffect(() => {
    if (!open) return;
    void refreshAll();
    const timer = window.setInterval(() => {
      void refreshAll();
    }, 6000);
    return () => window.clearInterval(timer);
  }, [open, refreshAll]);

  if (!open) return null;

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://YOUR-AETHER-URL";

  const handleGenerateCode = async () => {
    setPairBusy(true);
    setErrorMsg("");
    setCopiedCmd(false);
    try {
      const resp = await authFetch("/api/bridge/devices/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedType: pairType,
          label:
            pairLabel.trim() ||
            (pairType === "laptop" ? "My Laptop" : "My Android Phone"),
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        pairing?: { code: string; expiresAt: number };
      };
      if (!resp.ok || !data.ok || !data.pairing) {
        setErrorMsg(data.error || "Could not create pairing code.");
        return;
      }
      setPairingResult({
        code: data.pairing.code,
        expiresAt: data.pairing.expiresAt,
        type: pairType,
      });
    } catch {
      setErrorMsg("Network error creating pairing code.");
    } finally {
      setPairBusy(false);
    }
  };

  const handleRevoke = async (id: string) => {
    try {
      await authFetch(`/api/bridge/devices/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      await refreshAll();
    } catch {
      setErrorMsg("Could not revoke device.");
    }
  };

  const handleApproveCommand = async (id: string) => {
    try {
      await authFetch(`/api/bridge/commands/${encodeURIComponent(id)}/approve`, {
        method: "POST",
      });
      await refreshAll();
    } catch {
      setErrorMsg("Could not approve command.");
    }
  };

  const handleCancelCommand = async (id: string) => {
    try {
      await authFetch(`/api/bridge/commands/${encodeURIComponent(id)}/cancel`, {
        method: "POST",
      });
      await refreshAll();
    } catch {
      setErrorMsg("Could not cancel command.");
    }
  };

  const laptopPairCommand = pairingResult
    ? `node aether-laptop-agent.mjs --server ${origin} --pair ${pairingResult.code} --name "${pairLabel.trim() || "My Laptop"}"`
    : "";

  const copyText = (text: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1800);
    }
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Device Bridge"
    >
      <div className="w-full max-w-xl rounded-2xl border border-sky-500/35 bg-[#080d16] text-neutral-100 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-neutral-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-sky-400" />
            <div>
              <h2 className="text-sm font-semibold text-white">
                Device Bridge (Mobile + Laptop)
              </h2>
              <p className="text-[11px] text-neutral-400">
                Pair your phone APK or laptop agent with one-time codes.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void refreshAll()}
              aria-label="Refresh devices"
              className="rounded-lg border border-neutral-700 bg-black p-1.5 text-neutral-300 hover:border-sky-500/50 hover:text-white cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Device Bridge"
              className="rounded-lg border border-neutral-700 bg-black p-1.5 text-neutral-300 hover:border-neutral-500 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-4 space-y-4 text-xs">
          {errorMsg && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* Pair New Device */}
          <div className="rounded-xl border border-neutral-800 bg-black/60 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-white">Pair New Device</span>
              <a
                href={apiUrl("/api/bridge/agent/download/laptop-agent.mjs")}
                download="aether-laptop-agent.mjs"
                className="inline-flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-950/30 px-2 py-1 text-[11px] text-sky-200 hover:bg-sky-900/40"
              >
                <Download className="h-3 w-3" />
                <span>Download Laptop Agent</span>
              </a>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPairType("laptop")}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 cursor-pointer ${
                  pairType === "laptop"
                    ? "border-sky-400 bg-sky-500/20 text-white"
                    : "border-neutral-700 bg-neutral-950 text-neutral-400"
                }`}
              >
                <Laptop className="h-3.5 w-3.5" />
                <span>Laptop / PC</span>
              </button>
              <button
                type="button"
                onClick={() => setPairType("android")}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 cursor-pointer ${
                  pairType === "android"
                    ? "border-sky-400 bg-sky-500/20 text-white"
                    : "border-neutral-700 bg-neutral-950 text-neutral-400"
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>Android APK</span>
              </button>
              <input
                type="text"
                value={pairLabel}
                onChange={(e) => setPairLabel(e.target.value)}
                placeholder={pairType === "laptop" ? "My Laptop" : "My Phone"}
                className="flex-1 min-w-[140px] rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-white placeholder:text-neutral-500 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={pairBusy}
                onClick={() => void handleGenerateCode()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 font-semibold text-black hover:bg-neutral-200 disabled:opacity-60 cursor-pointer"
              >
                {pairBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Get Code</span>
              </button>
            </div>

            {pairingResult && (
              <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/20 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-emerald-200">
                    One-time pairing code (valid 10 min):
                  </span>
                  <span className="font-mono text-sm font-bold tracking-wider text-white">
                    {pairingResult.code}
                  </span>
                </div>
                {pairingResult.type === "laptop" ? (
                  <div className="space-y-1">
                    <div className="rounded bg-black px-2 py-1.5 font-mono text-[10px] text-sky-200 break-all">
                      {laptopPairCommand}
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(laptopPairCommand)}
                      className="inline-flex items-center gap-1 rounded border border-neutral-700 bg-black px-2 py-1 text-[10px] text-neutral-200 hover:border-sky-500/50 cursor-pointer"
                    >
                      {copiedCmd ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedCmd ? "Copied command!" : "Copy setup command"}</span>
                    </button>
                  </div>
                ) : (
                  <div className="text-[11px] text-neutral-300">
                    Enter this code in your Aether Android Companion APK pairing settings
                    (`POST /api/bridge/devices/register` with <code>type: "android"</code>).
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Paired Devices */}
          <div className="space-y-2">
            <div className="font-semibold text-white">
              Paired Devices ({devices.length})
            </div>
            {devices.length === 0 ? (
              <div className="rounded-lg border border-neutral-800 bg-black/40 p-3 text-neutral-400">
                No devices paired yet. Generate a code above to connect your laptop or phone.
              </div>
            ) : (
              <div className="space-y-1.5">
                {devices.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-black/60 px-3 py-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {d.type === "laptop" ? (
                        <Laptop className="h-4 w-4 text-sky-400 shrink-0" />
                      ) : d.type === "n8n" ? (
                        <Workflow className="h-4 w-4 text-violet-400 shrink-0" />
                      ) : (
                        <Smartphone className="h-4 w-4 text-emerald-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="font-medium text-white truncate">{d.name}</div>
                        <div className="text-[10px] font-mono text-neutral-400">
                          {d.type}
                          {d.platform ? ` · ${d.platform}` : ""} ·{" "}
                          <span className={d.online ? "text-emerald-300" : "text-neutral-500"}>
                            {d.online ? "Online" : "Offline"}
                          </span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRevoke(d.id)}
                      className="inline-flex items-center gap-1 rounded border border-neutral-700 bg-neutral-950 px-2 py-1 text-[10px] text-neutral-300 hover:border-rose-500/50 hover:text-rose-300 cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Revoke</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Commands */}
          {commands.length > 0 && (
            <div className="space-y-2">
              <div className="font-semibold text-white">Recent Device Queue</div>
              <div className="space-y-1.5">
                {commands.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-black/50 px-2.5 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-neutral-100 truncate">
                        {c.label}{" "}
                        <span className="text-[10px] text-neutral-400">
                          → {c.deviceName}
                        </span>
                      </div>
                      {c.resultNote && (
                        <div className="text-[10px] text-neutral-400 truncate">
                          {c.resultNote}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {c.status === "awaiting_approval" && (
                        <button
                          type="button"
                          onClick={() => void handleApproveCommand(c.id)}
                          className="rounded border border-emerald-500/40 bg-emerald-950/40 px-2 py-0.5 text-[10px] text-emerald-200 hover:bg-emerald-900/40 cursor-pointer"
                        >
                          Approve
                        </button>
                      )}
                      {(c.status === "queued" ||
                        c.status === "awaiting_approval" ||
                        c.status === "dispatched") && (
                        <button
                          type="button"
                          onClick={() => void handleCancelCommand(c.id)}
                          className="rounded border border-neutral-700 bg-black px-2 py-0.5 text-[10px] text-neutral-300 hover:border-rose-500/50 hover:text-rose-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[9px] font-mono ${
                          c.status === "completed"
                            ? "border-emerald-500/40 text-emerald-300"
                            : c.status === "failed"
                            ? "border-rose-500/40 text-rose-300"
                            : c.status === "awaiting_approval"
                            ? "border-amber-500/40 text-amber-300"
                            : "border-sky-500/40 text-sky-300"
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document === "undefined") return null;
  return createPortal(modalContent, document.body);
};
