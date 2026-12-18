import React, { useEffect, useState } from "react";
import {
  Ban,
  CheckCircle2,
  ClipboardCopy,
  Code2,
  ExternalLink,
  Gamepad2,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  XCircle,
} from "lucide-react";
import type {
  AutomationStepStatus,
  DeviceAutomationActionMeta,
} from "../types/aether";
import {
  copyDraftToClipboard,
  executeDeviceAutomation,
  getAndroidBridge,
  isAllowedSafeLaunchUrl,
  type MobileAutomationExecutionResult,
} from "../utils/mobileAutomation";

interface DeviceAutomationCardProps {
  automation: DeviceAutomationActionMeta;
  executionKey?: string;
  compact?: boolean;
  onOpenIdeWorkspace?: () => void;
}

function getStepBadgeMeta(status: AutomationStepStatus): {
  label: string;
  cls: string;
} {
  switch (status) {
    case "completed":
      return {
        label: "Completed",
        cls: "border-emerald-500/40 bg-emerald-950/35 text-emerald-300",
      };
    case "running":
      return {
        label: "Running",
        cls: "border-sky-500/40 bg-sky-950/35 text-sky-300",
      };
    case "awaiting_confirmation":
      return {
        label: "Needs Confirmation",
        cls: "border-amber-500/40 bg-amber-950/35 text-amber-300",
      };
    case "requires_user_action":
      return {
        label: "Requires User Action",
        cls: "border-violet-500/40 bg-violet-950/35 text-violet-300",
      };
    case "failed":
      return {
        label: "Failed",
        cls: "border-rose-500/40 bg-rose-950/35 text-rose-300",
      };
    case "cancelled":
      return {
        label: "Cancelled",
        cls: "border-neutral-600 bg-neutral-900 text-neutral-400",
      };
    default:
      return {
        label: "Pending",
        cls: "border-neutral-700 bg-black text-neutral-400",
      };
  }
}

export const DeviceAutomationCard: React.FC<DeviceAutomationCardProps> = ({
  automation,
  executionKey,
  compact = false,
  onOpenIdeWorkspace,
}) => {
  const [localState, setLocalState] = useState<MobileAutomationExecutionResult | null>(null);
  const [handleInput, setHandleInput] = useState(automation.recipientHandle || "");
  const [selectedInboxAssist, setSelectedInboxAssist] = useState(false);
  const [draftMessage, setDraftMessage] = useState(automation.messageText || "");
  const [copiedJustNow, setCopiedJustNow] = useState(false);

  useEffect(() => {
    setLocalState(null);
    setHandleInput(automation.recipientHandle || "");
    setSelectedInboxAssist(false);
    setDraftMessage(automation.messageText || "");
    setCopiedJustNow(false);
  }, [
    executionKey,
    automation.workflowId,
    automation.actionType,
    automation.targetName,
    automation.webUrl,
    automation.messageText,
    automation.recipientHandle,
  ]);

  if (!automation.isCommand) return null;

  const effectiveStatus = localState?.status ?? automation.executionStatus ?? "popup_blocked";
  const effectiveNote = localState?.note ?? automation.executionNote;
  const displaySteps = localState?.steps ?? automation.steps ?? [];
  const androidBridge = getAndroidBridge();
  const safeUrl = automation.webUrl || automation.deepLinkUrl;
  const hasSafeWebUrl = automation.supportsWeb && isAllowedSafeLaunchUrl(safeUrl);

  const handleConfirmOrRun = (retry = false) => {
    const outcome = executeDeviceAutomation(automation, {
      userInitiated: true,
      executionKey,
      allowRepeat: retry,
      selectedHandle: handleInput.trim() || undefined,
      allowInboxFallback: selectedInboxAssist || !automation.requiresDisambiguation,
      editedMessage: draftMessage.trim() || automation.messageText,
    });
    setLocalState(outcome);
  };

  const handleCancel = () => {
    const cancelledOutcome = executeDeviceAutomation(automation, {
      cancelled: true,
      executionKey,
    });
    setLocalState(cancelledOutcome);
  };

  const handleCopyDraft = () => {
    const txt = draftMessage.trim() || automation.messageText;
    if (txt && copyDraftToClipboard(txt)) {
      setCopiedJustNow(true);
      window.setTimeout(() => setCopiedJustNow(false), 1800);
    }
  };

  const badgeClass =
    effectiveStatus === "executed"
      ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-300"
      : effectiveStatus === "awaiting_confirmation"
      ? "border-amber-500/40 bg-amber-950/30 text-amber-300"
      : effectiveStatus === "requires_user_action"
      ? "border-violet-500/40 bg-violet-950/30 text-violet-300"
      : effectiveStatus === "failed"
      ? "border-rose-500/40 bg-rose-950/30 text-rose-300"
      : effectiveStatus === "cancelled"
      ? "border-neutral-600 bg-neutral-900 text-neutral-400"
      : effectiveStatus === "android_required"
      ? "border-neutral-700 bg-black text-neutral-300"
      : "border-sky-500/40 bg-sky-950/30 text-sky-300";

  const badgeLabel =
    effectiveStatus === "executed"
      ? localState?.alreadyExecuted
        ? "Already Executed"
        : "Completed"
      : effectiveStatus === "awaiting_confirmation"
      ? "Needs Confirmation"
      : effectiveStatus === "requires_user_action"
      ? "Requires User Action"
      : effectiveStatus === "failed"
      ? "Failed"
      : effectiveStatus === "cancelled"
      ? "Cancelled"
      : effectiveStatus === "android_required"
      ? androidBridge
        ? "Android Permission Needed"
        : "Android APK Action"
      : "Ready to Open";

  const isTerminal =
    effectiveStatus === "executed" ||
    effectiveStatus === "requires_user_action" ||
    effectiveStatus === "cancelled";

  const openIdeNow = () => {
    if (onOpenIdeWorkspace) {
      onOpenIdeWorkspace();
      return;
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("aether:open-ide"));
    }
  };

  return (
    <div
      data-testid="device-automation-card"
      className={`${
        compact ? "mt-2 rounded-lg p-2 space-y-2" : "mt-3 rounded-xl p-3.5 space-y-3"
      } border border-sky-500/35 bg-[#0a0f18]`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {automation.actionType === "workspace_build" ? (
            <Gamepad2 className="h-4 w-4 text-sky-400 shrink-0" />
          ) : (
            <Smartphone className="h-4 w-4 text-sky-400 shrink-0" />
          )}
          <span className="text-xs font-semibold text-white truncate">
            {automation.label}
          </span>
        </div>
        <span
          data-testid="automation-status-badge"
          className={`rounded-md px-2 py-0.5 text-[10px] font-mono border ${badgeClass}`}
        >
          {badgeLabel}
        </span>
      </div>

      {/* Exact Recipient & Message Draft Preview before Confirm */}
      {(automation.recipientName || automation.messageText || automation.subjectText) && (
        <div className="rounded-lg border border-neutral-800 bg-black/70 p-2.5 space-y-1.5 text-[11px]">
          {automation.recipientName && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-neutral-400">
                Recipient:{" "}
                <strong className="text-white">
                  {handleInput.trim() || automation.recipientName}
                </strong>
              </span>
              <span className="text-[10px] font-mono text-sky-300">
                {automation.targetName}
              </span>
            </div>
          )}
          {automation.subjectText && (
            <div className="text-neutral-300">
              Subject: <span className="text-white">{automation.subjectText}</span>
            </div>
          )}
          {automation.messageText && (
            <div className="space-y-1">
              <span className="text-neutral-400">Message Preview:</span>
              {!compact &&
              automation.requiresConfirmation &&
              effectiveStatus === "awaiting_confirmation" ? (
                <input
                  type="text"
                  value={draftMessage}
                  onChange={(e) => setDraftMessage(e.target.value)}
                  aria-label="Edit automation message"
                  className="w-full rounded-md border border-neutral-700 bg-neutral-950 px-2 py-1 text-xs text-white focus:border-sky-500 focus:outline-none"
                />
              ) : (
                <div className="rounded border border-neutral-800 bg-neutral-950 px-2 py-1 text-white">
                  "{draftMessage || automation.messageText}"
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Recipient Disambiguation Options */}
      {automation.requiresDisambiguation &&
        effectiveStatus === "awaiting_confirmation" && (
          <div className="rounded-lg border border-amber-500/35 bg-amber-950/15 p-2.5 space-y-2 text-[11px]">
            <div className="font-semibold text-amber-200">
              Confirm exact {automation.targetName} recipient for "{automation.recipientName}"
            </div>
            {automation.ambiguousCandidates &&
              automation.ambiguousCandidates.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {automation.ambiguousCandidates.map((cand) => {
                    const isInboxOpt = cand.id.includes("inbox") || cand.id.includes("search");
                    const isActive = isInboxOpt
                      ? selectedInboxAssist && !handleInput.trim()
                      : handleInput.trim() === cand.handle;
                    return (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() => {
                          if (isInboxOpt) {
                            setSelectedInboxAssist(true);
                            setHandleInput("");
                          } else {
                            setSelectedInboxAssist(false);
                            setHandleInput(cand.handle);
                          }
                        }}
                        className={`rounded-md border px-2 py-1 text-[11px] cursor-pointer transition-colors ${
                          isActive
                            ? "border-sky-400 bg-sky-500/20 text-white"
                            : "border-neutral-700 bg-black text-neutral-300 hover:border-neutral-500"
                        }`}
                      >
                        {cand.label}
                      </button>
                    );
                  })}
                </div>
              )}
            <input
              type="text"
              value={handleInput}
              onChange={(e) => {
                setHandleInput(e.target.value);
                setSelectedInboxAssist(false);
              }}
              placeholder={
                automation.appId === "whatsapp"
                  ? "Or enter exact phone number (+91...)"
                  : "Or enter exact @username handle"
              }
              className="w-full rounded-md border border-neutral-700 bg-black px-2 py-1 text-[11px] text-white placeholder:text-neutral-500 focus:border-sky-500 focus:outline-none"
            />
          </div>
        )}

      {/* Multi-Step Action Plan Timeline */}
      {displaySteps.length > 0 && (
        <div data-testid="automation-steps-list" className="space-y-1">
          {displaySteps.map((step, idx) => {
            const st = getStepBadgeMeta(step.status);
            return (
              <div
                key={step.id}
                className="flex items-center justify-between gap-2 rounded-md border border-neutral-800/80 bg-black/50 px-2 py-1 text-[11px]"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {step.status === "completed" ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  ) : step.status === "running" ? (
                    <Loader2 className="h-3.5 w-3.5 text-sky-400 animate-spin shrink-0" />
                  ) : step.status === "failed" ? (
                    <XCircle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                  ) : step.status === "cancelled" ? (
                    <Ban className="h-3.5 w-3.5 text-neutral-500 shrink-0" />
                  ) : (
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-neutral-700 text-[9px] font-mono text-neutral-400 shrink-0">
                      {idx + 1}
                    </span>
                  )}
                  <span className="text-neutral-200 truncate">{step.title}</span>
                </div>
                <span className={`rounded px-1.5 py-0.5 text-[9px] font-mono border shrink-0 ${st.cls}`}>
                  {st.label}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Honest Runtime / User-Assisted Status Note */}
      {(effectiveNote || automation.userAssistedFallback) && (
        <p className="text-[11px] text-neutral-300 leading-relaxed">
          {effectiveNote || automation.userAssistedFallback}
        </p>
      )}

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2">
        {automation.actionType === "workspace_build" && effectiveStatus !== "cancelled" ? (
          <>
            {automation.previewUrl && isAllowedSafeLaunchUrl(automation.previewUrl) && (
              <a
                href={automation.previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
              >
                <Gamepad2 className="h-3.5 w-3.5" />
                <span>Play 2D Game</span>
              </a>
            )}
            <button
              type="button"
              onClick={openIdeNow}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-950/30 px-2.5 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-900/40 cursor-pointer"
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>Open in AETHER IDE</span>
            </button>
            {automation.vscodeUri && isAllowedSafeLaunchUrl(automation.vscodeUri) && (
              <a
                href={automation.vscodeUri}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-xs text-neutral-200 hover:border-neutral-500 cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Open in VS Code</span>
              </a>
            )}
          </>
        ) : effectiveStatus === "cancelled" ? (
          <span className="text-[11px] font-mono text-neutral-400">
            Workflow cancelled cleanly — no action executed.
          </span>
        ) : automation.requiresConfirmation && effectiveStatus === "awaiting_confirmation" ? (
          <>
            <button
              type="button"
              onClick={() => handleConfirmOrRun(false)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>
                {automation.actionType === "prepare_message" ||
                automation.actionType === "send_whatsapp_message" ||
                automation.actionType === "send_sms" ||
                automation.actionType === "send_email"
                  ? "Confirm & Send"
                  : "Confirm & Run"}
              </span>
            </button>
            <button
              type="button"
              onClick={handleCancel}
              className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-xs text-neutral-300 hover:border-rose-500/50 hover:text-rose-300 cursor-pointer"
            >
              <Ban className="h-3.5 w-3.5" />
              <span>Cancel</span>
            </button>
          </>
        ) : effectiveStatus === "failed" || effectiveStatus === "popup_blocked" ? (
          <>
            <button
              type="button"
              onClick={() => handleConfirmOrRun(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Retry</span>
            </button>
            {hasSafeWebUrl && safeUrl && !/^(tel:|sms:|mailto:)/i.test(safeUrl) && (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-black px-2.5 py-1.5 text-xs text-sky-200 hover:bg-neutral-900 cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>{automation.label}</span>
              </a>
            )}
            <button
              type="button"
              onClick={handleCancel}
              className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-xs text-neutral-300 hover:border-rose-500/50 hover:text-rose-300 cursor-pointer"
            >
              <Ban className="h-3.5 w-3.5" />
              <span>Cancel</span>
            </button>
          </>
        ) : isTerminal ? (
          <span
            className={`text-[11px] font-mono ${
              effectiveStatus === "requires_user_action"
                ? "text-violet-300"
                : "text-emerald-300"
            }`}
          >
            {effectiveStatus === "requires_user_action"
              ? "Handed off cleanly — complete the final tap in the opened app."
              : "Confirmed & executed (duplicate sends guarded)."}
          </span>
        ) : androidBridge ? (
          <button
            type="button"
            onClick={() => handleConfirmOrRun(false)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span>{automation.label}</span>
          </button>
        ) : hasSafeWebUrl && safeUrl && !/^(tel:|sms:|mailto:)/i.test(safeUrl) ? (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              setLocalState({
                status: "executed",
                note: `Opened ${automation.targetName} in a new browser tab.`,
                runtimeUsed: "web_browser",
                steps: displaySteps.map((s) => ({ ...s, status: "completed" })),
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>{automation.label}</span>
          </a>
        ) : hasSafeWebUrl ? (
          <button
            type="button"
            onClick={() => handleConfirmOrRun(false)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>{automation.label}</span>
          </button>
        ) : (
          <span className="text-[11px] font-mono text-neutral-400">
            Package / Action:{" "}
            {automation.packageName ||
              automation.accessibilityAction ||
              automation.settingTarget ||
              automation.actionType}
          </span>
        )}

        {(draftMessage.trim() || automation.messageText) &&
          effectiveStatus !== "cancelled" && (
            <button
              type="button"
              onClick={handleCopyDraft}
              className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-[11px] text-neutral-200 hover:border-neutral-500 cursor-pointer"
            >
              <ClipboardCopy className="h-3 w-3" />
              <span>{copiedJustNow ? "Copied!" : "Copy Draft"}</span>
            </button>
          )}

        {androidBridge &&
          automation.requiresAccessibility &&
          !androidBridge.isAccessibilityEnabled?.() && (
            <button
              type="button"
              onClick={() => androidBridge.openAccessibilitySettings?.()}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-black px-2.5 py-1.5 text-[11px] text-sky-300 hover:bg-neutral-900 cursor-pointer"
            >
              <span>Enable Accessibility Control</span>
            </button>
          )}
      </div>
    </div>
  );
};
