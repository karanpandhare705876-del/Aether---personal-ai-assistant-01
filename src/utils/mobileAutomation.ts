import type {
  AutomationStepItem,
  DeviceAutomationActionMeta,
} from "../types/aether";

export interface AetherAndroidBridgeApi {
  speak?: (text: string) => void;
  stopSpeaking?: () => void;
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
  listInstalledApps?: () => string;
  getCapabilities?: () => string;
  getVersionName?: () => string;
}

declare global {
  interface Window {
    AetherAndroid?: AetherAndroidBridgeApi;
  }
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
}

const RECENT_EXECUTION_TIMESTAMPS = new Map<string, number>();
const EXECUTED_CONFIRMATION_KEYS = new Set<string>();
const REPEAT_GUARD_MS = 2500;

export function clearAutomationExecutionHistory(): void {
  RECENT_EXECUTION_TIMESTAMPS.clear();
  EXECUTED_CONFIRMATION_KEYS.clear();
}

export function isAllowedSafeLaunchUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (/^(javascript|data|vbscript|file|blob|about):/i.test(trimmed)) return false;
  if (trimmed.startsWith("/api/ide/projects/") && trimmed.includes("/preview")) return true;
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
    if (handle && !handle.includes(" ") && cmd.actionType === "open_chat") {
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

  if (cmd.appId === "gmail" && (cmd.recipientHandle || cmd.recipientName || "").includes("@")) {
    const toEmail = cmd.recipientHandle || cmd.recipientName || "";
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
    executionKey?: string;
    allowRepeat?: boolean;
    selectedHandle?: string;
    allowInboxFallback?: boolean;
    editedMessage?: string;
    cancelled?: boolean;
  }
): MobileAutomationExecutionResult {
  const userInitiated = Boolean(options?.userInitiated);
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
        ? `Verify exact recipient (${cmd.recipientName}) and confirm message before sending.`
        : "Review recipient and message, then click Confirm & Send / Run.",
      runtimeUsed,
      resolvedHandle: effectiveHandle,
      resolvedMessage: effectiveMessage,
      steps: clonedSteps,
    };
  }

  // Disambiguation check when user clicks Confirm without choosing handle OR inbox-search option
  if (
    userInitiated &&
    cmd.requiresDisambiguation &&
    !effectiveHandle &&
    !options?.allowInboxFallback
  ) {
    const blockedSteps = clonedSteps?.map((s) =>
      s.actionKind === "find_recipient" ? { ...s, status: "awaiting_confirmation" as const } : s
    );
    return {
      status: "awaiting_confirmation",
      note: `Select a match or enter the exact handle/number for "${cmd.recipientName}" first.`,
      runtimeUsed,
      resolvedHandle: effectiveHandle,
      resolvedMessage: effectiveMessage,
      steps: blockedSteps,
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
        if (step.actionKind === "open_app") {
          const ok = cmd.packageName
            ? Boolean(bridge.launchApp?.(cmd.packageName, cmd.webUrl ?? ""))
            : Boolean(bridge.launchAppByLabel?.(cmd.targetName));
          if (!ok) {
            step.status = "failed";
            step.detail = `${cmd.targetName} is not installed or could not be opened on this device.`;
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
            // Honest handoff: never fake autonomous delivery inside encrypted/third-party DMs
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

      if (cmd.actionType === "accessibility" && cmd.accessibilityAction) {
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
