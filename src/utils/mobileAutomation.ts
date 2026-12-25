import type {
  AutomationStepItem,
  DeviceAutomationActionMeta,
} from "../types/aether";
import { apiUrl } from "./apiClient";

export interface AetherAndroidBridgeApi {
  speak?: (text: string) => void;
  speakWithOptions?: (
    text: string,
    langTag: string,
    rate: number,
    pitch: number,
    volume: number
  ) => boolean;
  pauseSpeaking?: () => void;
  resumeSpeaking?: () => boolean;
  stopSpeaking?: () => void;
  setMediaVolumePercent?: (percent: number) => boolean;
  getMediaVolumePercent?: () => number;
  startListening?: (langTag: string) => boolean;
  stopListening?: () => void;
  cancelListening?: () => void;
  isSpeechRecognitionAvailable?: () => boolean;
  getAudioDiagnostics?: () => string;
  requestMicPermission?: () => boolean;
  shareText?: (title: string, body: string) => void;
  openOverlaySettings?: () => void;
  openAccessibilitySettings?: () => void;
  isAccessibilityEnabled?: () => boolean;
  launchApp?: (packageName: string, fallbackUrl: string) => boolean;
  launchAppByLabel?: (appName: string) => boolean;
  openUrl?: (url: string) => boolean;
  toggleFlashlight?: (enable: boolean) => boolean;
  adjustVolume?: (direction: string) => boolean;
  mediaControl?: (action: string) => boolean;
  openDeviceSetting?: (setting: string) => boolean;
  setAlarm?: (hour: number, minute: number, label: string) => boolean;
  setTimer?: (seconds: number, label: string) => boolean;
  performAccessibilityAction?: (action: string, targetText: string) => boolean;
  dumpScreenHierarchy?: () => string;
  createMediaFolder?: (folderName: string, category?: string) => boolean;
  downloadFile?: (url: string, fileName: string) => boolean;
  listInstalledApps?: () => string;
  getCapabilities?: () => string;
  getVersionName?: () => string;
}

declare global {
  interface Window {
    AetherAndroid?: AetherAndroidBridgeApi;
  }
}

export interface ScreenAnalysisSummary {
  ok: boolean;
  packageName?: string;
  detectedAppName?: string;
  screenSummary: string;
  blockedBySecurityGate: boolean;
  securityGateReason?: string;
  interactiveTargets: Array<{
    label: string;
    kind: "button" | "input" | "scrollable";
    viewId?: string;
  }>;
  recommendedNextAction?: {
    action: "click_text" | "type_into" | "scroll_down" | "confirm" | "user_assist";
    target?: string;
    reason: string;
  };
  userAssistedFallback?: string;
}

export interface MobileAutomationExecutionResult {
  status:
    | "executed"
    | "awaiting_confirmation"
    | "popup_blocked"
    | "android_required"
    | "requires_user_action"
    | "failed"
    | "cancelled";
  note: string;
  runtimeUsed: "android_native" | "web_browser";
  alreadyExecuted?: boolean;
  copiedDraft?: boolean;
  steps?: AutomationStepItem[];
  resolvedHandle?: string;
  resolvedMessage?: string;
  organizedFiles?: Array<{
    name: string;
    folder: string;
    mimeType: string;
    sizeBytes: number;
    downloadUrl: string;
  }>;
  verificationReport?: DeviceAutomationActionMeta["verificationReport"];
  snapshotId?: string;
  screenAnalysis?: ScreenAnalysisSummary;
}

const RECENT_EXECUTION_TIMESTAMPS = new Map<string, number>();
const EXECUTED_CONFIRMATION_KEYS = new Set<string>();
const REPEAT_GUARD_MS = 2500;

export const DIRECT_ACTION_STORAGE_KEY = "aether-direct-action-mode-v1";
export const DIRECT_ACTION_CHANGED_EVENT = "aether-direct-action-changed";

export function loadDirectActionMode(): boolean {
  try {
    if (typeof localStorage === "undefined") return false;
    return localStorage.getItem(DIRECT_ACTION_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function saveDirectActionMode(enabled: boolean): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(DIRECT_ACTION_STORAGE_KEY, enabled ? "true" : "false");
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent(DIRECT_ACTION_CHANGED_EVENT, { detail: { enabled } })
      );
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearAutomationExecutionHistory(): void {
  RECENT_EXECUTION_TIMESTAMPS.clear();
  EXECUTED_CONFIRMATION_KEYS.clear();
}

export function isAllowedSafeLaunchUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (/^(javascript|data|vbscript|file|blob|about):/i.test(trimmed)) return false;
  if (
    trimmed.startsWith("/api/ide/projects/") &&
    (trimmed.includes("/preview") || trimmed.endsWith("/export.zip"))
  ) {
    return true;
  }
  if (trimmed.startsWith("/api/automation/files/download")) {
    return true;
  }
  if (trimmed.startsWith("#chatbot")) return true;
  return /^(https?:|tel:|mailto:|sms:|geo:|vscode:)/i.test(trimmed);
}

export function getAndroidBridge(): AetherAndroidBridgeApi | null {
  if (typeof window === "undefined") return null;
  const bridge = window.AetherAndroid;
  if (!bridge || typeof bridge !== "object") return null;
  if (
    typeof bridge.launchApp === "function" ||
    typeof bridge.openUrl === "function" ||
    typeof bridge.getCapabilities === "function"
  ) {
    return bridge;
  }
  return null;
}

export function copyDraftToClipboard(text?: string): boolean {
  if (!text || typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
    return false;
  }
  try {
    void navigator.clipboard.writeText(text).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

function triggerProtocolLinkSafely(uri: string): boolean {
  if (typeof document === "undefined" || !isAllowedSafeLaunchUrl(uri)) return false;
  try {
    const anchor = document.createElement("a");
    anchor.href = uri;
    anchor.rel = "noopener noreferrer";
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    return true;
  } catch {
    return false;
  }
}

function openExternalUrlSafely(url: string): boolean {
  if (typeof window === "undefined" || !isAllowedSafeLaunchUrl(url)) return false;
  try {
    const opened = window.open(url, "_blank");
    if (opened) {
      try {
        opened.opener = null;
      } catch {
        // Cross-origin opener clearing best-effort
      }
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function buildEffectiveTargetUrl(
  cmd: DeviceAutomationActionMeta,
  resolvedHandle?: string,
  resolvedMessage?: string
): string | undefined {
  const handle = resolvedHandle?.trim();
  const msg = resolvedMessage?.trim();

  if (cmd.appId === "instagram") {
    if (
      handle &&
      !handle.includes(" ") &&
      (cmd.actionType === "open_chat" || cmd.actionType === "prepare_message")
    ) {
      return `https://www.instagram.com/${encodeURIComponent(handle.replace(/^@/, ""))}/`;
    }
    return cmd.webUrl || "https://www.instagram.com/direct/inbox/";
  }

  if (cmd.appId === "whatsapp") {
    const phoneDigits = (handle || cmd.phoneNumber || "").replace(/[^\d]/g, "");
    if (phoneDigits.length >= 7) {
      return msg
        ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(msg)}`
        : `https://wa.me/${phoneDigits}`;
    }
    return "https://web.whatsapp.com/";
  }

  if (cmd.appId === "telegram") {
    const clean = handle?.replace(/^@/, "");
    if (clean && /^[a-zA-Z0-9_]{3,32}$/.test(clean)) {
      return `https://t.me/${encodeURIComponent(clean)}`;
    }
    return "https://web.telegram.org/k/";
  }

  if (cmd.appId === "gmail") {
    const candidateEmail = handle || cmd.recipientHandle || cmd.recipientName || "";
    const toEmail = candidateEmail.includes("@") ? candidateEmail : "";
    const mailParams: string[] = [];
    if (cmd.subjectText) mailParams.push(`subject=${encodeURIComponent(cmd.subjectText)}`);
    if (msg) mailParams.push(`body=${encodeURIComponent(msg)}`);
    return `mailto:${toEmail}${mailParams.length ? `?${mailParams.join("&")}` : ""}`;
  }

  if (cmd.actionType === "send_sms" && cmd.phoneNumber) {
    return msg
      ? `sms:${cmd.phoneNumber}?body=${encodeURIComponent(msg)}`
      : `sms:${cmd.phoneNumber}`;
  }

  return cmd.webUrl || cmd.deepLinkUrl;
}

export function executeDeviceAutomation(
  cmd: DeviceAutomationActionMeta,
  options?: {
    userInitiated?: boolean;
    directAction?: boolean;
    executionKey?: string;
    allowRepeat?: boolean;
    selectedHandle?: string;
    allowInboxFallback?: boolean;
    editedMessage?: string;
    cancelled?: boolean;
  }
): MobileAutomationExecutionResult {
  const isProtectedDestructive =
    cmd.safetyRisk === "confirm_delete" || cmd.safetyRisk === "confirm_profile";
  const allowDirect = Boolean(options?.directAction) && !isProtectedDestructive;
  const userInitiated = Boolean(options?.userInitiated) || allowDirect;
  const bridge = getAndroidBridge();
  const runtimeUsed: "android_native" | "web_browser" = bridge
    ? "android_native"
    : "web_browser";

  const clonedSteps: AutomationStepItem[] | undefined = cmd.steps?.map((s) => ({ ...s }));
  const effectiveHandle = (
    options?.selectedHandle ??
    cmd.recipientHandle ??
    ""
  ).trim() || undefined;
  const effectiveMessage = (
    options?.editedMessage ??
    cmd.messageText ??
    ""
  ).trim() || undefined;

  if (options?.cancelled || cmd.actionType === "cancel_workflow" || cmd.executionStatus === "cancelled") {
    return {
      status: "cancelled",
      note: cmd.executionNote || "Workflow cancelled. No message or device action was executed.",
      runtimeUsed,
      steps: clonedSteps?.map((s) => ({
        ...s,
        status: s.status === "completed" ? "completed" : "cancelled",
      })),
    };
  }

  if (cmd.actionType === "workspace_build") {
    const previewTarget = cmd.previewUrl || cmd.webUrl;
    if (userInitiated && previewTarget && isAllowedSafeLaunchUrl(previewTarget)) {
      const opened = openExternalUrlSafely(previewTarget);
      if (opened) {
        return {
          status: "executed",
          note: `Opened Live 2D Game Preview for "${cmd.query || cmd.targetName}".`,
          runtimeUsed,
          steps: clonedSteps?.map((s) => ({ ...s, status: "completed" })),
        };
      }
      return {
        status: "popup_blocked",
        note: "Browser blocked opening the 2D game tab automatically — click Play 2D Game below.",
        runtimeUsed,
        steps: clonedSteps,
      };
    }
    return {
      status: "executed",
      note:
        cmd.executionNote ||
        "Playable 2D Canvas game built inside AETHER IDE Workspace and ready to launch.",
      runtimeUsed,
      steps: clonedSteps?.map((s) => ({ ...s, status: "completed" })),
    };
  }

  const actionSignature =
    options?.executionKey ||
    cmd.workflowId ||
    `${cmd.actionType}:${cmd.targetName}:${cmd.webUrl || cmd.deepLinkUrl || cmd.accessibilityAction || ""}`;

  // Duplicate guard applies strictly to repeated sends unless explicitly overridden via Retry
  if (!options?.allowRepeat) {
    if (cmd.requiresConfirmation && EXECUTED_CONFIRMATION_KEYS.has(actionSignature)) {
      return {
        status: "executed",
        alreadyExecuted: true,
        note: `Already executed "${cmd.label}". Prevented duplicate accidental send.`,
        runtimeUsed,
        resolvedHandle: effectiveHandle,
        resolvedMessage: effectiveMessage,
        steps: clonedSteps,
      };
    }
    const lastTs = RECENT_EXECUTION_TIMESTAMPS.get(actionSignature);
    if (lastTs && Date.now() - lastTs < REPEAT_GUARD_MS) {
      return {
        status: "executed",
        alreadyExecuted: true,
        note: `Action "${cmd.label}" was just executed — skipped duplicate trigger.`,
        runtimeUsed,
        resolvedHandle: effectiveHandle,
        resolvedMessage: effectiveMessage,
        steps: clonedSteps,
      };
    }
  }

  // Require missing message text before confirmation if send was asked without text
  if (cmd.actionType === "prepare_message" && !effectiveMessage) {
    return {
      status: "requires_user_action",
      note: `Waiting for message text before opening ${cmd.targetName} for ${cmd.recipientName || "recipient"}.`,
      runtimeUsed,
      resolvedHandle: effectiveHandle,
      steps: clonedSteps,
    };
  }

  // Hold before sending if safety confirmation is required and turn wasn't explicitly confirmed
  if (cmd.requiresConfirmation && !userInitiated) {
    return {
      status: "awaiting_confirmation",
      note: cmd.requiresDisambiguation && !effectiveHandle
        ? `Verify exact recipient (${cmd.recipientName}) and confirm before proceeding.`
        : cmd.safetyRisk === "confirm_profile"
        ? "Preview your selected profile photo and click Confirm & Run to proceed."
        : cmd.safetyRisk === "confirm_delete"
        ? "Confirm carefully before deleting files or folders."
        : "Review details below, then click Confirm & Send / Run.",
      runtimeUsed,
      resolvedHandle: effectiveHandle,
      resolvedMessage: effectiveMessage,
      steps: clonedSteps,
    };
  }

  // Disambiguation check when user clicks Confirm without choosing handle OR inbox-search option
  if (
    userInitiated &&
    !allowDirect &&
    cmd.requiresDisambiguation &&
    !effectiveHandle &&
    !options?.allowInboxFallback
  ) {
    const blockedSteps = clonedSteps?.map((s) =>
      s.actionKind === "find_recipient" ? { ...s, status: "awaiting_confirmation" as const } : s
    );
    return {
      status: "awaiting_confirmation",
      note: `Select a match or enter the exact handle/email/number for "${cmd.recipientName}" first.`,
      runtimeUsed,
      resolvedHandle: effectiveHandle,
      resolvedMessage: effectiveMessage,
      steps: blockedSteps,
    };
  }

  // Profile / DP Change Workflow (honest Android Accessibility navigation or Web Edit-Profile handoff)
  if (cmd.actionType === "profile_update") {
    if (!cmd.selectedMedia || cmd.selectedMedia.length === 0) {
      return {
        status: "requires_user_action",
        note: "Please attach or select a photo first so AETHER can preview your new profile picture.",
        runtimeUsed,
        steps: clonedSteps,
      };
    }
    if (bridge) {
      const launched = cmd.packageName
        ? Boolean(bridge.launchApp?.(cmd.packageName, cmd.webUrl ?? ""))
        : Boolean(bridge.launchAppByLabel?.(cmd.targetName));
      if (!launched) {
        if (clonedSteps?.[0]) clonedSteps[0].status = "failed";
        return {
          status: "failed",
          note: `Could not launch ${cmd.targetName} on this Android device.`,
          runtimeUsed: "android_native",
          steps: clonedSteps,
        };
      }
      if (clonedSteps?.[0]) clonedSteps[0].status = "completed";

      if (typeof bridge.dumpScreenHierarchy === "function") {
        try {
          const rawTree = bridge.dumpScreenHierarchy();
          const parsed = JSON.parse(rawTree) as {
            hasPasswordField?: boolean;
            hasOtpOrCaptcha?: boolean;
            hasSensitiveGate?: boolean;
          };
          if (parsed.hasPasswordField || parsed.hasOtpOrCaptcha || parsed.hasSensitiveGate) {
            return {
              status: "requires_user_action",
              note: "Login, OTP, or security gate detected on screen — complete it manually, then resume.",
              runtimeUsed: "android_native",
              steps: clonedSteps,
            };
          }
        } catch {
          // Ignore malformed hierarchy string
        }
      }

      if (bridge.isAccessibilityEnabled?.()) {
        for (const step of clonedSteps ?? []) {
          if (step.actionKind === "navigate_ui" && step.accessibilityAction && step.accessibilityTargetText) {
            const ok = Boolean(
              bridge.performAccessibilityAction?.(step.accessibilityAction, step.accessibilityTargetText)
            );
            step.status = ok ? "completed" : "requires_user_action";
          } else if (step.actionKind === "select_media" || step.actionKind === "preview" || step.actionKind === "confirm") {
            step.status = "completed";
          }
        }
        return {
          status: "requires_user_action",
          note: `Opened ${cmd.targetName} and navigated profile controls. Pick/confirm the photo inside ${cmd.targetName} to finalize your DP.`,
          runtimeUsed: "android_native",
          steps: clonedSteps,
        };
      }

      return {
        status: "requires_user_action",
        note: `Opened ${cmd.targetName}. Enable Android Accessibility Control for automatic Profile -> Edit Profile taps, or select "${cmd.selectedMedia[0].name}" manually.`,
        runtimeUsed: "android_native",
        steps: clonedSteps,
      };
    }

    const editUrl = cmd.webUrl || "https://www.instagram.com/accounts/edit/";
    const opened = openExternalUrlSafely(editUrl);
    if (!opened) {
      return {
        status: "popup_blocked",
        note: `Browser blocked opening ${cmd.targetName} Edit Profile automatically — click Retry or launch link.`,
        runtimeUsed: "web_browser",
        steps: clonedSteps,
      };
    }
    const nextSteps = clonedSteps?.map((s) =>
      s.code === "EXECUTE_ACTION"
        ? { ...s, status: "requires_user_action" as const, detail: `Upload "${cmd.selectedMedia?.[0]?.name || "selected photo"}" in Edit Profile.` }
        : { ...s, status: "completed" as const }
    );
    return {
      status: "requires_user_action",
      note: `Opened ${cmd.targetName} Edit Profile in a new tab. Upload & confirm "${cmd.selectedMedia[0].name}" in your logged-in ${cmd.targetName} session.`,
      runtimeUsed: "web_browser",
      steps: nextSteps,
    };
  }

  const effectiveTargetUrl = buildEffectiveTargetUrl(cmd, effectiveHandle, effectiveMessage);

  const markConfirmedExecution = (res: MobileAutomationExecutionResult): MobileAutomationExecutionResult => {
    if (res.status === "executed" || res.status === "requires_user_action") {
      RECENT_EXECUTION_TIMESTAMPS.set(actionSignature, Date.now());
      if (cmd.requiresConfirmation) {
        EXECUTED_CONFIRMATION_KEYS.add(actionSignature);
      }
    }
    return res;
  };

  // Multi-step execution helper that NEVER marks downstream steps completed on failure
  if (clonedSteps && clonedSteps.length > 1) {
    const isMessagingSend =
      cmd.actionType === "prepare_message" ||
      cmd.actionType === "send_whatsapp_message" ||
      cmd.actionType === "send_sms" ||
      cmd.actionType === "send_email";

    if (effectiveTargetUrl && !isAllowedSafeLaunchUrl(effectiveTargetUrl)) {
      const failIdx = clonedSteps.findIndex(
        (s) => s.actionKind === "send_message" || s.actionKind === "search_content" || s.actionKind === "find_recipient"
      );
      if (failIdx >= 0) clonedSteps[failIdx].status = "failed";
      return {
        status: "failed",
        note: "Blocked unsafe URL scheme for security protection.",
        runtimeUsed,
        steps: clonedSteps,
      };
    }

    let copiedDraft = false;
    if (effectiveMessage) {
      copiedDraft = copyDraftToClipboard(effectiveMessage);
    }

    // Native Android multi-step pipeline
    if (bridge) {
      let launchedApp = false;
      for (let i = 0; i < clonedSteps.length; i += 1) {
        const step = clonedSteps[i];
        if (step.actionKind === "native_hardware" && step.accessibilityAction) {
          let ok = false;
          if (step.accessibilityAction === "volume:mute") {
            ok = Boolean(bridge.adjustVolume?.("mute"));
          } else if (step.accessibilityAction === "volume:unmute") {
            ok = Boolean(bridge.adjustVolume?.("unmute"));
          } else if (step.accessibilityAction === "flashlight:off") {
            ok = Boolean(bridge.toggleFlashlight?.(false));
          } else if (step.accessibilityAction === "flashlight:on") {
            ok = Boolean(bridge.toggleFlashlight?.(true));
          }
          step.status = ok ? "completed" : "requires_user_action";
          step.detail = ok
            ? `Executed ${step.title} on Android.`
            : "Hardware action unavailable on this device.";
        } else if (step.actionKind === "open_app") {
          const isInternalRoute = Boolean(step.targetUrl?.startsWith("#chatbot"));
          const stepPkg = step.packageName || (isInternalRoute ? undefined : cmd.packageName);
          const ok = stepPkg
            ? Boolean(bridge.launchApp?.(stepPkg, step.targetUrl || cmd.webUrl || ""))
            : step.targetUrl && isAllowedSafeLaunchUrl(step.targetUrl)
            ? Boolean(bridge.openUrl?.(step.targetUrl))
            : Boolean(bridge.launchAppByLabel?.(cmd.targetName));
          if (!ok) {
            step.status = "failed";
            step.detail = `${step.title} could not be opened on this device.`;
            return {
              status: "failed",
              note: `Step "${step.title}" failed — stopped remaining steps cleanly.`,
              runtimeUsed,
              steps: clonedSteps,
            };
          }
          launchedApp = true;
          step.status = "completed";
        } else if (
          step.actionKind === "open_messages" ||
          step.actionKind === "find_recipient" ||
          step.actionKind === "search_content"
        ) {
          const url =
            step.actionKind === "open_messages"
              ? step.deepLinkUrl || step.targetUrl || effectiveTargetUrl
              : effectiveTargetUrl || step.deepLinkUrl || step.targetUrl;
          let ok = launchedApp;
          if (url && isAllowedSafeLaunchUrl(url)) {
            ok = Boolean(bridge.openUrl?.(url)) || ok;
          }
          if (
            step.accessibilityAction &&
            step.accessibilityTargetText &&
            bridge.isAccessibilityEnabled?.()
          ) {
            bridge.performAccessibilityAction?.(
              step.accessibilityAction,
              effectiveHandle || step.accessibilityTargetText
            );
          }
          if (!ok) {
            step.status = "failed";
            return {
              status: "failed",
              note: `Could not complete "${step.title}" on Android — stopped workflow.`,
              runtimeUsed,
              steps: clonedSteps,
            };
          }
          step.status = "completed";
        } else if (step.actionKind === "prepare_message" || step.actionKind === "confirm") {
          step.status = "completed";
        } else if (step.actionKind === "send_message") {
          if (isMessagingSend) {
            if (allowDirect && bridge.isAccessibilityEnabled?.()) {
              let hasGate = false;
              if (typeof bridge.dumpScreenHierarchy === "function") {
                try {
                  const parsed = JSON.parse(bridge.dumpScreenHierarchy()) as {
                    hasPasswordField?: boolean;
                    hasOtpOrCaptcha?: boolean;
                    hasSensitiveGate?: boolean;
                  };
                  hasGate = Boolean(
                    parsed.hasPasswordField || parsed.hasOtpOrCaptcha || parsed.hasSensitiveGate
                  );
                } catch {
                  hasGate = false;
                }
              }
              if (!hasGate) {
                const typed = effectiveMessage
                  ? Boolean(
                      bridge.performAccessibilityAction?.(
                        "type_into",
                        `Message::${effectiveMessage}`
                      )
                    )
                  : false;
                const tappedSend = typed
                  ? Boolean(bridge.performAccessibilityAction?.("click_text", "Send"))
                  : false;
                if (typed && tappedSend) {
                  step.status = "completed";
                  step.detail = `Direct Action typed "${effectiveMessage}" and tapped Send inside ${cmd.targetName}.`;
                  return markConfirmedExecution({
                    status: "executed",
                    copiedDraft,
                    resolvedHandle: effectiveHandle,
                    resolvedMessage: effectiveMessage,
                    note: `Direct Action executed: typed & sent message inside ${cmd.targetName}.`,
                    runtimeUsed,
                    steps: clonedSteps,
                  });
                }
              } else {
                step.status = "requires_user_action";
                step.detail = "Paused at login, OTP, or security gate for safety.";
                return markConfirmedExecution({
                  status: "requires_user_action",
                  copiedDraft,
                  resolvedHandle: effectiveHandle,
                  resolvedMessage: effectiveMessage,
                  note: `Login/OTP/CAPTCHA detected in ${cmd.targetName} — complete it manually for safety.`,
                  runtimeUsed,
                  steps: clonedSteps,
                });
              }
            }
            // Honest handoff when Accessibility auto-send isn't available or layout didn't expose Send
            step.status = "requires_user_action";
            step.detail = copiedDraft
              ? "Draft copied to clipboard. Tap Send inside the opened app to deliver."
              : "Opened target composer/chat. Tap Send inside the app to complete delivery.";
            return markConfirmedExecution({
              status: "requires_user_action",
              copiedDraft,
              resolvedHandle: effectiveHandle,
              resolvedMessage: effectiveMessage,
              note: `Opened ${cmd.targetName}${effectiveHandle ? ` for @${effectiveHandle}` : ""}${
                copiedDraft ? " with draft copied to clipboard" : ""
              }. Complete the final Send inside ${cmd.targetName}.`,
              runtimeUsed,
              steps: clonedSteps,
            });
          }
          const finalUrl = effectiveTargetUrl || step.deepLinkUrl || step.targetUrl;
          const ok = finalUrl ? Boolean(bridge.openUrl?.(finalUrl)) : true;
          step.status = ok ? "completed" : "failed";
          if (!ok) {
            return {
              status: "failed",
              note: `Failed at step "${step.title}".`,
              runtimeUsed,
              steps: clonedSteps,
            };
          }
        }
      }
      return markConfirmedExecution({
        status: "executed",
        copiedDraft,
        resolvedHandle: effectiveHandle,
        resolvedMessage: effectiveMessage,
        note: `Completed ${clonedSteps.length}-step ${cmd.targetName} workflow on Android.`,
        runtimeUsed,
        steps: clonedSteps,
      });
    }

    // Web Browser multi-step execution
    if (effectiveTargetUrl) {
      let opened = false;
      if (/^(tel:|sms:|mailto:)/i.test(effectiveTargetUrl)) {
        opened = triggerProtocolLinkSafely(effectiveTargetUrl);
      } else {
        opened = openExternalUrlSafely(effectiveTargetUrl);
      }

      if (!opened) {
        // Mark first navigation step as requires_user_action / pending, stop cleanly
        return {
          status: "popup_blocked",
          copiedDraft,
          resolvedHandle: effectiveHandle,
          resolvedMessage: effectiveMessage,
          note: `Browser popup guard blocked automatic opening for ${cmd.targetName} — click Retry or the Open link below.`,
          runtimeUsed,
          steps: clonedSteps,
        };
      }

      for (const step of clonedSteps) {
        if (step.actionKind === "send_message") {
          step.status = "requires_user_action";
          step.detail = isMessagingSend
            ? cmd.appId === "whatsapp" && cmd.phoneNumber
              ? "Pre-filled WhatsApp chat opened — tap Send in WhatsApp to deliver."
              : copiedDraft
              ? `${cmd.targetName} opened & message copied to clipboard — paste & tap Send in ${cmd.targetName}.`
              : `${cmd.targetName} opened — paste draft & tap Send inside ${cmd.targetName}.`
            : "Handed off to device handler.";
        } else {
          step.status = "completed";
        }
      }

      if (isMessagingSend) {
        return markConfirmedExecution({
          status: "requires_user_action",
          copiedDraft,
          resolvedHandle: effectiveHandle,
          resolvedMessage: effectiveMessage,
          note:
            cmd.appId === "whatsapp" && cmd.phoneNumber
              ? `Opened pre-filled WhatsApp chat for ${cmd.phoneNumber} ("${effectiveMessage}"). Tap Send in WhatsApp to finish.`
              : `Opened ${cmd.targetName}${effectiveHandle ? ` (@${effectiveHandle})` : ""}${
                  copiedDraft ? ` and copied "${effectiveMessage}" to clipboard` : ""
                }. Final Send must be tapped inside ${cmd.targetName}.`,
          runtimeUsed,
          steps: clonedSteps,
        });
      }

      return markConfirmedExecution({
        status: "executed",
        resolvedHandle: effectiveHandle,
        resolvedMessage: effectiveMessage,
        note: `Completed ${cmd.targetName} workflow in a new browser tab.`,
        runtimeUsed,
        steps: clonedSteps,
      });
    }
  }

  // 1. Native Android Single-Step Execution
  if (bridge) {
    try {
      if (cmd.actionType === "open_app") {
        const ok = cmd.packageName
          ? Boolean(bridge.launchApp?.(cmd.packageName, cmd.webUrl ?? ""))
          : Boolean(bridge.launchAppByLabel?.(cmd.targetName));
        if (ok) {
          if (clonedSteps?.[0]) clonedSteps[0].status = "completed";
          return markConfirmedExecution({
            status: "executed",
            note: `Launched ${cmd.targetName} on your Android device.`,
            runtimeUsed: "android_native",
            steps: clonedSteps,
          });
        }
        if (clonedSteps?.[0]) clonedSteps[0].status = "failed";
        return {
          status: "failed",
          note: `${cmd.targetName} could not be launched — check if it is installed on this phone.`,
          runtimeUsed: "android_native",
          steps: clonedSteps,
        };
      }

      if (
        cmd.actionType === "search_in_app" ||
        cmd.actionType === "open_maps" ||
        cmd.actionType === "open_messages" ||
        cmd.actionType === "open_chat" ||
        cmd.actionType === "prepare_message" ||
        cmd.actionType === "send_whatsapp_message" ||
        cmd.actionType === "dial_call" ||
        cmd.actionType === "send_sms" ||
        cmd.actionType === "send_email"
      ) {
        const targetUrl = effectiveTargetUrl || cmd.deepLinkUrl || cmd.webUrl;
        if (targetUrl && isAllowedSafeLaunchUrl(targetUrl)) {
          const opened = Boolean(bridge.openUrl?.(targetUrl));
          if (opened) {
            return markConfirmedExecution({
              status: "executed",
              note: `Opened ${cmd.targetName} action natively on Android.`,
              runtimeUsed: "android_native",
              steps: clonedSteps?.map((s) => ({ ...s, status: "completed" })),
            });
          }
        }
        if (cmd.packageName && bridge.launchApp?.(cmd.packageName, cmd.webUrl ?? "")) {
          return markConfirmedExecution({
            status: "executed",
            note: `Opened ${cmd.targetName} on Android.`,
            runtimeUsed: "android_native",
            steps: clonedSteps?.map((s) => ({ ...s, status: "completed" })),
          });
        }
        return {
          status: "failed",
          note: `No Android handler available to open ${cmd.targetName}.`,
          runtimeUsed: "android_native",
          steps: clonedSteps?.map((s) => ({ ...s, status: "failed" })),
        };
      }

      if (cmd.actionType === "flashlight") {
        const ok = Boolean(bridge.toggleFlashlight?.(Boolean(cmd.flashlightOn)));
        return markConfirmedExecution({
          status: ok ? "executed" : "failed",
          note: ok
            ? `Flashlight turned ${cmd.flashlightOn ? "ON" : "OFF"}.`
            : "Camera flashlight hardware unavailable or in use by another app.",
          runtimeUsed: "android_native",
          steps: clonedSteps?.map((s) => ({ ...s, status: ok ? "completed" : "failed" })),
        });
      }

      if (cmd.actionType === "volume" && cmd.volumeDirection) {
        const ok = Boolean(bridge.adjustVolume?.(cmd.volumeDirection));
        return markConfirmedExecution({
          status: ok ? "executed" : "failed",
          note: ok
            ? `Device media volume adjusted (${cmd.volumeDirection}).`
            : "Volume control failed on this device.",
          runtimeUsed: "android_native",
          steps: clonedSteps?.map((s) => ({ ...s, status: ok ? "completed" : "failed" })),
        });
      }

      if (cmd.actionType === "media" && cmd.mediaCommand) {
        const ok = Boolean(bridge.mediaControl?.(cmd.mediaCommand));
        return markConfirmedExecution({
          status: ok ? "executed" : "failed",
          note: ok
            ? `Executed media command (${cmd.mediaCommand.replace("_", " ")}).`
            : "No active media session responded.",
          runtimeUsed: "android_native",
          steps: clonedSteps?.map((s) => ({ ...s, status: ok ? "completed" : "failed" })),
        });
      }

      if (cmd.actionType === "device_setting" && cmd.settingTarget) {
        const ok = Boolean(bridge.openDeviceSetting?.(cmd.settingTarget));
        return markConfirmedExecution({
          status: ok ? "executed" : "failed",
          note: ok
            ? `Opened ${cmd.targetName}.`
            : "Could not open Android system settings screen.",
          runtimeUsed: "android_native",
          steps: clonedSteps?.map((s) => ({ ...s, status: ok ? "completed" : "failed" })),
        });
      }

      if (
        cmd.actionType === "set_alarm" &&
        typeof cmd.alarmHour === "number" &&
        typeof cmd.alarmMinute === "number"
      ) {
        const ok = Boolean(
          bridge.setAlarm?.(cmd.alarmHour, cmd.alarmMinute, cmd.label || "AETHER Alarm")
        );
        return markConfirmedExecution({
          status: ok ? "executed" : "failed",
          note: ok ? `Opened Clock app to set ${cmd.targetName}.` : "Clock alarm intent unavailable.",
          runtimeUsed: "android_native",
          steps: clonedSteps?.map((s) => ({ ...s, status: ok ? "completed" : "failed" })),
        });
      }

      if (cmd.actionType === "set_timer" && typeof cmd.timerSeconds === "number") {
        const ok = Boolean(bridge.setTimer?.(cmd.timerSeconds, cmd.label || "AETHER Timer"));
        return markConfirmedExecution({
          status: ok ? "executed" : "failed",
          note: ok ? `Started ${cmd.targetName}.` : "Clock timer intent unavailable.",
          runtimeUsed: "android_native",
          steps: clonedSteps?.map((s) => ({ ...s, status: ok ? "completed" : "failed" })),
        });
      }

      if (
        (cmd.actionType === "accessibility" || cmd.actionType === "ui_interaction") &&
        cmd.accessibilityAction
      ) {
        if (cmd.accessibilityAction === "inspect_screen") {
          const hierarchy = bridge.dumpScreenHierarchy?.();
          if (hierarchy) {
            return {
              status: "executed",
              note: "Captured live Android UI hierarchy for screen understanding.",
              runtimeUsed: "android_native",
              steps: clonedSteps?.map((s) => ({ ...s, status: "completed" })),
            };
          }
          return {
            status: "android_required",
            note: "Enable 'AETHER Mobile Automation' in Android Accessibility Settings to inspect UI hierarchy.",
            runtimeUsed: "android_native",
            steps: clonedSteps,
          };
        }
        const accEnabled = bridge.isAccessibilityEnabled ? bridge.isAccessibilityEnabled() : false;
        if (!accEnabled) {
          return {
            status: "android_required",
            note: "Accessibility Service disconnected or not enabled. Turn ON 'AETHER Mobile Automation' in Android Accessibility Settings.",
            runtimeUsed: "android_native",
            steps: clonedSteps,
          };
        }
        const ok = Boolean(
          bridge.performAccessibilityAction?.(
            cmd.accessibilityAction,
            cmd.accessibilityTargetText ?? ""
          )
        );
        return markConfirmedExecution({
          status: ok ? "executed" : "failed",
          note: ok
            ? `Executed screen control: ${cmd.label}.`
            : `Accessibility target "${cmd.accessibilityTargetText || cmd.accessibilityAction}" not found or window not scrollable.`,
          runtimeUsed: "android_native",
          steps: clonedSteps?.map((s) => ({ ...s, status: ok ? "completed" : "failed" })),
        });
      }
    } catch {
      return {
        status: "failed",
        note: `Android native bridge failed while running ${cmd.label}.`,
        runtimeUsed: "android_native",
        steps: clonedSteps?.map((s) => ({ ...s, status: "failed" })),
      };
    }
  }

  // 2. Web Browser Single-Step Fallback
  const webTarget = effectiveTargetUrl || cmd.webUrl || cmd.deepLinkUrl;
  if (cmd.supportsWeb && isAllowedSafeLaunchUrl(webTarget) && webTarget) {
    if (/^(tel:|sms:|mailto:)/i.test(webTarget)) {
      if (userInitiated && triggerProtocolLinkSafely(webTarget)) {
        return markConfirmedExecution({
          status: "executed",
          note: `Handed off ${cmd.label} to your device's default app handler.`,
          runtimeUsed: "web_browser",
          steps: clonedSteps?.map((s) => ({ ...s, status: "completed" })),
        });
      }
      return {
        status: "popup_blocked",
        note: `Click Confirm & Run to hand off ${cmd.label} to your device's handler.`,
        runtimeUsed: "web_browser",
        steps: clonedSteps,
      };
    }

    if (openExternalUrlSafely(webTarget)) {
      return markConfirmedExecution({
        status: "executed",
        note: `Opened ${cmd.targetName} in a new browser tab.`,
        runtimeUsed: "web_browser",
        steps: clonedSteps?.map((s) => ({ ...s, status: "completed" })),
      });
    }

    return {
      status: "popup_blocked",
      note: "Browser popup guard blocked automatic opening — click the button below to launch immediately.",
      runtimeUsed: "web_browser",
      steps: clonedSteps,
    };
  }

  if (webTarget && !isAllowedSafeLaunchUrl(webTarget)) {
    return {
      status: "failed",
      note: "Blocked unsafe URL scheme for security protection.",
      runtimeUsed: "web_browser",
      steps: clonedSteps?.map((s) => ({ ...s, status: "failed" })),
    };
  }

  return {
    status: "android_required",
    note: `Browsers restrict direct OS/hardware access (${cmd.label}). Install & open the AETHER Android Companion APK (/android-companion/) to control installed mobile apps, flashlight, volume, settings, and screen gestures.`,
    runtimeUsed: "web_browser",
    steps: clonedSteps,
  };
}

export async function executeDeviceAutomationAsync(
  cmd: DeviceAutomationActionMeta,
  options?: {
    userInitiated?: boolean;
    executionKey?: string;
    allowRepeat?: boolean;
    selectedHandle?: string;
    allowInboxFallback?: boolean;
    editedMessage?: string;
    cancelled?: boolean;
    verifyAndFix?: boolean;
    inspectScreen?: boolean;
    hierarchyJson?: string;
    screenshotDataUrl?: string;
  }
): Promise<MobileAutomationExecutionResult> {
  const bridge = getAndroidBridge();
  const runtimeUsed: "android_native" | "web_browser" = bridge ? "android_native" : "web_browser";
  const clonedSteps = cmd.steps?.map((s) => ({ ...s }));

  if (options?.cancelled) {
    return executeDeviceAutomation(cmd, { cancelled: true, executionKey: options.executionKey });
  }

  // 1. Inspect Screen via Android Accessibility hierarchy or permitted screenshot
  if (
    options?.inspectScreen ||
    (cmd.actionType === "ui_interaction" && cmd.accessibilityAction === "inspect_screen")
  ) {
    const hierarchyJson = options?.hierarchyJson ?? bridge?.dumpScreenHierarchy?.();
    if (!hierarchyJson && !options?.screenshotDataUrl) {
      return {
        status: "android_required",
        note: "Enable 'AETHER Mobile Automation' in Android Accessibility Settings (or capture a permitted screenshot) to inspect live UI elements.",
        runtimeUsed,
        steps: clonedSteps,
      };
    }
    try {
      const resp = await fetch(apiUrl("/api/automation/screen/analyze"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hierarchyJson,
          screenshotDataUrl: options?.screenshotDataUrl,
          currentGoal: cmd.goalSummary || cmd.label,
        }),
      });
      const analysis = (await resp.json()) as ScreenAnalysisSummary;
      return {
        status: analysis.blockedBySecurityGate
          ? "requires_user_action"
          : analysis.ok
          ? "executed"
          : "failed",
        note: analysis.screenSummary,
        runtimeUsed,
        screenAnalysis: analysis,
        steps: clonedSteps?.map((s) => ({
          ...s,
          status: analysis.blockedBySecurityGate
            ? "requires_user_action"
            : analysis.ok
            ? "completed"
            : "failed",
        })),
      };
    } catch (err) {
      return {
        status: "failed",
        note: err instanceof Error ? err.message : "Screen analysis request failed.",
        runtimeUsed,
        steps: clonedSteps,
      };
    }
  }

  // 2. IDE Project Run + Test + Auto-Fix + Snapshot Verification
  if (cmd.actionType === "workspace_build" && options?.verifyAndFix && cmd.projectId) {
    try {
      const resp = await fetch(
        apiUrl(`/api/ide/projects/${encodeURIComponent(cmd.projectId)}/verify-fix`),
        { method: "POST" }
      );
      const data = (await resp.json()) as {
        ok?: boolean;
        report?: NonNullable<DeviceAutomationActionMeta["verificationReport"]> & {
          snapshotId?: string;
        };
        error?: string;
      };
      if (!resp.ok || !data.report) {
        return {
          status: "failed",
          note: data.error || "Verification run failed.",
          runtimeUsed,
          steps: clonedSteps,
        };
      }
      const rep = data.report;
      return {
        status: rep.ok ? "executed" : "requires_user_action",
        note: `Diagnostics: ${rep.diagnosticsOk ? "PASS" : "FAIL"} · Tests: ${rep.testsOk ? "PASS" : "FAIL"}${rep.fixesApplied.length ? ` · Fixed: ${rep.fixesApplied.join(", ")}` : ""}`,
        runtimeUsed,
        verificationReport: {
          ok: rep.ok,
          diagnosticsOk: rep.diagnosticsOk,
          testsOk: rep.testsOk,
          diagnosticsSummary: rep.diagnosticsSummary,
          testOutput: rep.testOutput,
          securityFindingsCount: rep.securityFindingsCount,
          fixesApplied: rep.fixesApplied,
        },
        snapshotId: rep.snapshotId,
        steps: clonedSteps?.map((s) => {
          if (s.code === "RUN_DIAGNOSTICS") {
            return { ...s, status: rep.diagnosticsOk ? "completed" : "failed", detail: rep.diagnosticsSummary };
          }
          if (s.code === "RUN_TESTS") {
            return { ...s, status: rep.testsOk ? "completed" : "failed", detail: rep.testOutput };
          }
          if (s.code === "FIX_ERRORS") {
            return {
              ...s,
              status: rep.ok ? "completed" : "requires_user_action",
              title: rep.fixesApplied.length > 0 ? `Auto-fixed: ${rep.fixesApplied.join("; ")}` : s.title,
            };
          }
          return { ...s, status: rep.ok ? "completed" : s.status };
        }),
      };
    } catch (err) {
      return {
        status: "failed",
        note: err instanceof Error ? err.message : "IDE verification failed.",
        runtimeUsed,
        steps: clonedSteps,
      };
    }
  }

  // 3. Managed Folder & Photo Organization / Confirmed Deletion
  if (cmd.actionType === "file_management") {
    if (cmd.requiresConfirmation && !options?.userInitiated) {
      return {
        status: "awaiting_confirmation",
        note: `Confirm before deleting "${cmd.targetFolderName}".`,
        runtimeUsed,
        steps: clonedSteps,
      };
    }

    if (cmd.safetyRisk === "confirm_delete") {
      try {
        const resp = await fetch(apiUrl("/api/automation/files"), {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            confirmed: true,
            folderName: cmd.targetFolderName,
          }),
        });
        const data = (await resp.json()) as { ok?: boolean; deleted?: string; error?: string };
        if (!resp.ok || !data.ok) {
          return {
            status: "failed",
            note: data.error || "Delete operation failed.",
            runtimeUsed,
            steps: clonedSteps?.map((s) => ({ ...s, status: "failed" })),
          };
        }
        return {
          status: "executed",
          note: `Deleted "${data.deleted}" after explicit user confirmation.`,
          runtimeUsed,
          steps: clonedSteps?.map((s) => ({ ...s, status: "completed" })),
        };
      } catch (err) {
        return {
          status: "failed",
          note: err instanceof Error ? err.message : "Delete request failed.",
          runtimeUsed,
          steps: clonedSteps,
        };
      }
    }

    const folderName = cmd.targetFolderName || "Organized_Photos";
    const androidCreated = Boolean(bridge?.createMediaFolder?.(folderName, "pictures"));
    try {
      const resp = await fetch(apiUrl("/api/automation/files/organize"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folderName,
          files: (cmd.selectedMedia ?? []).map((m) => ({
            name: m.name,
            mimeType: m.mimeType,
            dataBase64: m.dataBase64,
            dataUrl: m.previewDataUrl,
          })),
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        folder?: string;
        savedFiles?: MobileAutomationExecutionResult["organizedFiles"];
        errors?: string[];
        error?: string;
      };
      if (!resp.ok) {
        return {
          status: "failed",
          note: data.error || "Could not create folder.",
          runtimeUsed,
          steps: clonedSteps,
        };
      }
      const saved = data.savedFiles ?? [];
      if (androidCreated && bridge?.downloadFile && typeof window !== "undefined") {
        for (const f of saved.slice(0, 6)) {
          bridge.downloadFile(`${window.location.origin}${f.downloadUrl}`, f.name);
        }
      }
      const hasMedia = (cmd.selectedMedia ?? []).length > 0;
      const done = saved.length > 0 || !hasMedia;
      return {
        status: saved.length > 0 ? "executed" : hasMedia ? "requires_user_action" : "requires_user_action",
        note:
          saved.length > 0
            ? `Folder "${data.folder || folderName}" ready with ${saved.length} organized file(s)${androidCreated ? " (synced to Android Pictures folder)" : ""}.`
            : `Folder "${data.folder || folderName}" created${androidCreated ? " on Android Pictures" : " in managed workspace"}. Attach photos to organize them in.`,
        runtimeUsed,
        organizedFiles: saved,
        steps: clonedSteps?.map((s) => {
          if (s.code === "CREATE_FOLDER") return { ...s, status: "completed" };
          if (saved.length > 0) return { ...s, status: "completed" };
          return { ...s, status: done ? "requires_user_action" : "pending" };
        }),
      };
    } catch (err) {
      return {
        status: "failed",
        note: err instanceof Error ? err.message : "Folder organization failed.",
        runtimeUsed,
        steps: clonedSteps,
      };
    }
  }

  return executeDeviceAutomation(cmd, options);
}

