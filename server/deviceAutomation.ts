import { detectTextLanguage, type SupportedLanguageCode } from "./languageEngine.ts";
import { findTrustedContact } from "./trustedContacts.ts";

export type DeviceAutomationActionType =
  | "open_app"
  | "open_messages"
  | "open_chat"
  | "prepare_message"
  | "search_in_app"
  | "open_maps"
  | "send_whatsapp_message"
  | "dial_call"
  | "send_sms"
  | "send_email"
  | "profile_update"
  | "file_management"
  | "ui_interaction"
  | "device_setting"
  | "flashlight"
  | "volume"
  | "media"
  | "set_alarm"
  | "set_timer"
  | "accessibility"
  | "workspace_build"
  | "cancel_workflow";

export type DeviceSettingTarget =
  | "wifi"
  | "bluetooth"
  | "display"
  | "sound"
  | "battery"
  | "location"
  | "accessibility"
  | "overlay"
  | "general";

export type AccessibilityActionKind =
  | "home"
  | "back"
  | "recents"
  | "notifications"
  | "scroll_down"
  | "scroll_up"
  | "swipe_up"
  | "swipe_down"
  | "swipe_left"
  | "swipe_right"
  | "click_text"
  | "scroll_and_click"
  | "tap_xy"
  | "type_text"
  | "type_into"
  | "inspect_screen"
  | "screenshot";

export type AutomationStepStatus =
  | "pending"
  | "running"
  | "awaiting_confirmation"
  | "completed"
  | "failed"
  | "requires_user_action"
  | "cancelled";

export type AutomationStepKind =
  | "open_app"
  | "open_messages"
  | "navigate_ui"
  | "find_recipient"
  | "prepare_message"
  | "fill_field"
  | "select_media"
  | "file_operation"
  | "confirm"
  | "send_message"
  | "search_content"
  | "build_project"
  | "run_tests"
  | "fix_errors"
  | "save_export"
  | "verify"
  | "preview"
  | "native_hardware";

export interface AutomationMediaItem {
  id?: string;
  name: string;
  mimeType: string;
  size?: number;
  dataBase64?: string;
  previewDataUrl?: string;
}

export interface AutomationAttachmentInput {
  id?: string;
  name: string;
  mimeType: string;
  size?: number;
  dataBase64?: string;
  previewDataUrl?: string;
  textContent?: string;
}

export interface AutomationStepItem {
  id: string;
  code: string;
  title: string;
  actionKind: AutomationStepKind;
  targetUrl?: string;
  deepLinkUrl?: string;
  packageName?: string;
  accessibilityAction?: string;
  accessibilityTargetText?: string;
  requiresConfirmation?: boolean;
  status: AutomationStepStatus;
  detail?: string;
}

export interface AutomationRecipientCandidate {
  id: string;
  label: string;
  handle: string;
  subtitle?: string;
}

export interface AutomationHistoryTurn {
  role: string;
  content: string;
  deviceAutomation?: Partial<DeviceAutomationCommand> | Record<string, unknown>;
}

export interface DeviceAutomationCommand {
  isCommand: boolean;
  workflowId?: string;
  appId?: string;
  actionType: DeviceAutomationActionType;
  targetName: string;
  label: string;
  goalSummary?: string;
  category?: "app_navigation" | "creation_ide" | "communication" | "file_media" | "device_control" | "ui_interaction";
  safetyRisk?: "safe" | "confirm_send" | "confirm_call" | "confirm_delete" | "confirm_profile" | "confirm_publish";
  packageName?: string;
  webUrl?: string;
  deepLinkUrl?: string;
  query?: string;
  recipientName?: string;
  recipientHandle?: string;
  subjectText?: string;
  phoneNumber?: string;
  messageText?: string;
  settingTarget?: DeviceSettingTarget;
  flashlightOn?: boolean;
  volumeDirection?: "up" | "down" | "mute" | "unmute";
  mediaCommand?: "play_pause" | "next" | "previous";
  alarmHour?: number;
  alarmMinute?: number;
  timerSeconds?: number;
  accessibilityAction?: AccessibilityActionKind;
  accessibilityTargetText?: string;
  gestureDirection?: "up" | "down" | "left" | "right";
  fieldHint?: string;
  inputText?: string;
  selectedMedia?: AutomationMediaItem[];
  targetFolderName?: string;
  downloadUrl?: string;
  organizedFiles?: Array<{
    name: string;
    folder: string;
    mimeType: string;
    sizeBytes: number;
    downloadUrl: string;
  }>;
  requiresConfirmation: boolean;
  requiresDisambiguation?: boolean;
  ambiguousCandidates?: AutomationRecipientCandidate[];
  userAssistedFallback?: string;
  steps?: AutomationStepItem[];
  projectId?: string;
  projectKind?: "game-3d" | "game" | "threejs-scene" | "website" | "webapp";
  previewUrl?: string;
  exportZipUrl?: string;
  snapshotId?: string;
  verificationReport?: {
    ok: boolean;
    diagnosticsOk: boolean;
    testsOk: boolean;
    diagnosticsSummary: string;
    testOutput?: string;
    securityFindingsCount: number;
    fixesApplied: string[];
  };
  ideTabTarget?: string;
  vscodeUri?: string;
  executionStatus?:
    | "executed"
    | "awaiting_confirmation"
    | "popup_blocked"
    | "android_required"
    | "requires_user_action"
    | "failed"
    | "cancelled";
  executionNote?: string;
  supportsWeb: boolean;
  supportsAndroidNative: boolean;
  requiresAccessibility?: boolean;
  confirmationReply: string;
}

export interface KnownAppEntry {
  id: string;
  name: string;
  aliases: string[];
  packageName: string;
  webUrl: string;
  messagesUrl?: string;
  searchUrlTemplate?: string;
  profileUrlTemplate?: string;
}

export const KNOWN_MOBILE_APPS: KnownAppEntry[] = [
  {
    id: "instagram",
    name: "Instagram",
    aliases: ["instagram", "insta", "ig", "ingarram", "engarram", "instgram", "instagrm", "instagarm", "intagram", "instragram"],
    packageName: "com.instagram.android",
    webUrl: "https://www.instagram.com/",
    messagesUrl: "https://www.instagram.com/direct/inbox/",
    profileUrlTemplate: "https://www.instagram.com/{query}/",
  },
  {
    id: "youtube",
    name: "YouTube",
    aliases: ["youtube", "yt", "youtub", "utube"],
    packageName: "com.google.android.youtube",
    webUrl: "https://www.youtube.com/",
    searchUrlTemplate: "https://www.youtube.com/results?search_query={query}",
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    aliases: ["whatsapp", "whatsap", "watsapp", "whtsapp", "wa"],
    packageName: "com.whatsapp",
    webUrl: "https://web.whatsapp.com/",
    messagesUrl: "https://web.whatsapp.com/",
  },
  {
    id: "facebook",
    name: "Facebook",
    aliases: ["facebook", "fb", "facebok"],
    packageName: "com.facebook.katana",
    webUrl: "https://www.facebook.com/",
  },
  {
    id: "x",
    name: "X (Twitter)",
    aliases: ["twitter", "x"],
    packageName: "com.twitter.android",
    webUrl: "https://x.com/",
    messagesUrl: "https://x.com/messages",
    searchUrlTemplate: "https://x.com/search?q={query}",
  },
  {
    id: "telegram",
    name: "Telegram",
    aliases: ["telegram", "telgram", "tele"],
    packageName: "org.telegram.messenger",
    webUrl: "https://web.telegram.org/",
    messagesUrl: "https://web.telegram.org/k/",
    profileUrlTemplate: "https://t.me/{query}",
  },
  {
    id: "snapchat",
    name: "Snapchat",
    aliases: ["snapchat", "snaphat", "snap"],
    packageName: "com.snapchat.android",
    webUrl: "https://web.snapchat.com/",
  },
  {
    id: "spotify",
    name: "Spotify",
    aliases: ["spotify", "spotfy", "spotifi"],
    packageName: "com.spotify.music",
    webUrl: "https://open.spotify.com/",
    searchUrlTemplate: "https://open.spotify.com/search/{query}",
  },
  {
    id: "yt_music",
    name: "YouTube Music",
    aliases: ["youtube music", "yt music"],
    packageName: "com.google.android.apps.youtube.music",
    webUrl: "https://music.youtube.com/",
    searchUrlTemplate: "https://music.youtube.com/search?q={query}",
  },
  {
    id: "linkedin",
    name: "LinkedIn",
    aliases: ["linkedin", "linkdin"],
    packageName: "com.linkedin.android",
    webUrl: "https://www.linkedin.com/",
    messagesUrl: "https://www.linkedin.com/messaging/",
  },
  {
    id: "reddit",
    name: "Reddit",
    aliases: ["reddit", "redit"],
    packageName: "com.reddit.frontpage",
    webUrl: "https://www.reddit.com/",
    searchUrlTemplate: "https://www.reddit.com/search/?q={query}",
  },
  {
    id: "netflix",
    name: "Netflix",
    aliases: ["netflix", "netflx"],
    packageName: "com.netflix.mediaclient",
    webUrl: "https://www.netflix.com/",
  },
  {
    id: "chrome",
    name: "Google Chrome",
    aliases: ["chrome", "google chrome", "browser"],
    packageName: "com.android.chrome",
    webUrl: "https://www.google.com/",
    searchUrlTemplate: "https://www.google.com/search?q={query}",
  },
  {
    id: "google",
    name: "Google",
    aliases: ["google"],
    packageName: "com.google.android.googlequicksearchbox",
    webUrl: "https://www.google.com/",
    searchUrlTemplate: "https://www.google.com/search?q={query}",
  },
  {
    id: "gmail",
    name: "Gmail",
    aliases: ["gmail", "g-mail", "email", "mail"],
    packageName: "com.google.android.gm",
    webUrl: "https://mail.google.com/",
    messagesUrl: "https://mail.google.com/mail/u/0/#inbox",
  },
  {
    id: "maps",
    name: "Google Maps",
    aliases: ["google maps", "maps", "map"],
    packageName: "com.google.android.apps.maps",
    webUrl: "https://maps.google.com/",
    searchUrlTemplate: "https://www.google.com/maps/search/?api=1&query={query}",
  },
  {
    id: "drive",
    name: "Google Drive",
    aliases: ["google drive", "drive"],
    packageName: "com.google.android.apps.docs",
    webUrl: "https://drive.google.com/",
  },
  {
    id: "github",
    name: "GitHub",
    aliases: ["github", "git hub"],
    packageName: "com.github.android",
    webUrl: "https://github.com/",
    searchUrlTemplate: "https://github.com/search?q={query}",
  },
  {
    id: "vscode",
    name: "VS Code + AETHER IDE",
    aliases: ["vs code", "vscode", "visual studio code", "code editor", "aether ide", "ide"],
    packageName: "com.microsoft.vscode",
    webUrl: "#chatbot/ide",
  },
  {
    id: "play_store",
    name: "Google Play Store",
    aliases: ["play store", "playstore", "google play"],
    packageName: "com.android.vending",
    webUrl: "https://play.google.com/store",
    searchUrlTemplate: "https://play.google.com/store/search?q={query}",
  },
  {
    id: "camera",
    name: "Camera",
    aliases: ["camera", "camra"],
    packageName: "com.android.camera",
    webUrl: "",
  },
  {
    id: "photos",
    name: "Photos / Gallery",
    aliases: ["photos", "google photos", "gallery"],
    packageName: "com.google.android.apps.photos",
    webUrl: "https://photos.google.com/",
  },
  {
    id: "calculator",
    name: "Calculator",
    aliases: ["calculator", "calc"],
    packageName: "com.google.android.calculator",
    webUrl: "",
  },
  {
    id: "clock",
    name: "Clock",
    aliases: ["clock", "alarm app"],
    packageName: "com.google.android.deskclock",
    webUrl: "",
  },
  {
    id: "calendar",
    name: "Calendar",
    aliases: ["calendar", "google calendar"],
    packageName: "com.google.android.calendar",
    webUrl: "https://calendar.google.com/",
  },
  {
    id: "phone",
    name: "Phone Dialer",
    aliases: ["dialer", "phone app", "phone dialer", "phone"],
    packageName: "com.google.android.dialer",
    webUrl: "",
  },
  {
    id: "messages",
    name: "Messages",
    aliases: ["messages", "sms app", "messaging"],
    packageName: "com.google.android.apps.messaging",
    webUrl: "",
  },
  {
    id: "settings",
    name: "Settings",
    aliases: ["settings", "phone settings", "system settings"],
    packageName: "com.android.settings",
    webUrl: "",
  },
  {
    id: "paytm",
    name: "Paytm",
    aliases: ["paytm"],
    packageName: "net.one97.paytm",
    webUrl: "https://paytm.com/",
  },
  {
    id: "phonepe",
    name: "PhonePe",
    aliases: ["phonepe", "phone pe"],
    packageName: "com.phonepe.app",
    webUrl: "https://www.phonepe.com/",
  },
  {
    id: "gpay",
    name: "Google Pay",
    aliases: ["gpay", "google pay"],
    packageName: "com.google.android.apps.nbu.paisa.user",
    webUrl: "https://pay.google.com/",
  },
  {
    id: "amazon",
    name: "Amazon",
    aliases: ["amazon"],
    packageName: "in.amazon.mShop.android.shopping",
    webUrl: "https://www.amazon.in/",
    searchUrlTemplate: "https://www.amazon.in/s?k={query}",
  },
  {
    id: "flipkart",
    name: "Flipkart",
    aliases: ["flipkart", "flipcart"],
    packageName: "com.flipkart.android",
    webUrl: "https://www.flipkart.com/",
    searchUrlTemplate: "https://www.flipkart.com/search?q={query}",
  },
];

const RESERVED_NON_APP_WORDS = new Set([
  "file",
  "files",
  "folder",
  "account",
  "door",
  "window",
  "tab",
  "page",
  "link",
  "url",
  "hologram",
  "core",
  "orb",
  "chatbot",
  "search bar",
  "searchbar",
  "web search",
  "source",
  "ai",
  "api",
  "code",
  "terminal",
  "editor",
  "project",
  "workspace",
  "image",
  "video",
  "audio",
  "document",
  "pdf",
  "mind",
  "eyes",
  "this",
  "that",
  "it",
  "something",
  "new chat",
  "aether",
  "aeris",
  "plugins",
  "integrations",
  "dashboard",
  "voice",
  "library",
  "memory",
  "hub",
  "models",
  "datacenter",
  "projects",
  "settings",
]);

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 3) return 99;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

export function resolveKnownMobileApp(rawTarget: string): KnownAppEntry | null {
  const norm = rawTarget
    .toLowerCase()
    .replace(/\b(the|app|application|website|site|mobile|phone)\b/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!norm || RESERVED_NON_APP_WORDS.has(norm)) return null;

  for (const app of KNOWN_MOBILE_APPS) {
    if (app.aliases.some((a) => a === norm)) {
      return app;
    }
  }

  const tokens = norm.split(" ");
  if (tokens.length === 1 && tokens[0].length >= 5) {
    let best: { app: KnownAppEntry; dist: number } | null = null;
    for (const app of KNOWN_MOBILE_APPS) {
      for (const alias of app.aliases) {
        if (alias.includes(" ") || alias.length < 5) continue;
        const dist = levenshtein(tokens[0], alias);
        const maxDist = alias.length >= 8 ? 2 : 1;
        if (dist <= maxDist && (!best || dist < best.dist)) {
          best = { app, dist };
        }
      }
    }
    if (best) return best.app;
  }

  return null;
}

export function isAllowedAutomationUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (/^(javascript|data|vbscript|file|blob|about):/i.test(trimmed)) return false;
  return /^(https?:|tel:|mailto:|sms:|geo:|vscode:|#chatbot)/i.test(trimmed);
}

export function normalizeValidPhoneNumber(raw: string): string | null {
  const cleaned = raw.trim().replace(/[^\d+]/g, "");
  if (!cleaned) return null;
  const hasPlus = cleaned.startsWith("+");
  const digits = hasPlus ? cleaned.slice(1) : cleaned;
  if (!/^\d{7,15}$/.test(digits)) return null;
  if (/^0+$/.test(digits) || /^(\d)\1{6,}$/.test(digits)) return null;
  return hasPlus ? `+${digits}` : digits;
}

export function isSafeEmailAddress(raw: string): boolean {
  const trimmed = raw.trim();
  return /^[a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{1,190}\.[a-zA-Z]{2,24}$/.test(trimmed);
}

export function normalizeSafeWebsiteUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/[),.;!?]+$/, "");
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file|blob|about|ftp):/i.test(trimmed)) return null;
  if (/[\s<>"'`]/.test(trimmed)) return null;

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (
      /^[a-zA-Z0-9.-]+\.(?:com|org|net|io|in|edu|gov|ai|dev|co|app|me|tv)(?:\/[^\s]*)?$/i.test(
        candidate
      )
    ) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.")
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function buildLangText(
  lang: SupportedLanguageCode,
  variants: { en: string; hi: string; hin: string }
): string {
  if (lang === "hi" || lang === "mr") return variants.hi;
  if (lang === "hinglish") return variants.hin;
  return variants.en;
}

function createWorkflowId(prefix = "wf"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function isConceptualQuestion(lower: string): boolean {
  const hasExplicitAutomationVerb =
    /\b(kholo|khol|launch|turn on|turn off|band karo|chalu karo|set alarm|set timer|scroll|go back|go home|bhejo|dikhao|chalao)\b/i.test(
      lower
    ) || /\b(?:open|launch|start)\s+(?:vs\s*code|vscode|instagram|whatsapp|telegram|youtube|maps|gmail)\b/i.test(lower);
  if (hasExplicitAutomationVerb) return false;
  return /\b(what is|how does|how to build|how to create|algorithm|architecture|explain|difference between|kyon|meaning of|kya hota hai|kya hai|api docs|documentation|code example)\b/i.test(
    lower
  );
}

function buildCandidateHandles(
  appId: string,
  recipientName: string
): {
  requiresDisambiguation: boolean;
  recipientHandle?: string;
  candidates?: AutomationRecipientCandidate[];
} {
  const clean = recipientName.trim();
  if (!clean) {
    return { requiresDisambiguation: false };
  }
  if (clean.startsWith("@") && clean.length >= 3) {
    const handle = clean.slice(1).replace(/[^a-zA-Z0-9._]/g, "");
    return {
      requiresDisambiguation: false,
      recipientHandle: handle,
    };
  }
  if (isSafeEmailAddress(clean) || normalizeValidPhoneNumber(clean)) {
    return {
      requiresDisambiguation: false,
      recipientHandle: clean,
    };
  }

  const slug = clean
    .toLowerCase()
    .replace(/[^a-z0-9._]/g, "")
    .slice(0, 24);
  if (!slug) {
    return { requiresDisambiguation: true };
  }

  if (appId === "instagram" || appId === "telegram") {
    return {
      requiresDisambiguation: true,
      candidates: [
        {
          id: "inbox_search",
          label: `Search "${clean}" in ${appId === "instagram" ? "Direct Inbox" : "Telegram Chats"}`,
          handle: clean,
          subtitle: "Recommended when multiple accounts share the same first name",
        },
        {
          id: "exact_handle",
          label: `Use @${slug}`,
          handle: `@${slug}`,
          subtitle: `Open direct profile https://${appId === "instagram" ? "instagram.com" : "t.me"}/${slug}`,
        },
      ],
    };
  }

  if (appId === "whatsapp" || appId === "sms" || appId === "phone") {
    return {
      requiresDisambiguation: true,
      candidates: [
        {
          id: "app_search",
          label: `Search contact "${clean}" manually in ${appId === "whatsapp" ? "WhatsApp" : "Messages"}`,
          handle: clean,
          subtitle: "Or type exact 10+ digit phone number with country code below",
        },
      ],
    };
  }

  if (appId === "gmail") {
    return {
      requiresDisambiguation: true,
      candidates: [
        {
          id: "gmail_suggested",
          label: `Use ${slug}@gmail.com`,
          handle: `${slug}@gmail.com`,
          subtitle: `Verify exact email address for "${clean}" or edit below before sending`,
        },
      ],
    };
  }

  return { requiresDisambiguation: true };
}

function buildMessagingWorkflow(params: {
  workflowId?: string;
  appId: "instagram" | "whatsapp" | "telegram" | "gmail" | "sms" | "phone";
  lang: SupportedLanguageCode;
  intentMode: "open_messages" | "open_chat" | "prepare_message" | "dial_call";
  recipientRaw?: string;
  recipientHandleOverride?: string;
  messageText?: string;
  subjectText?: string;
}): DeviceAutomationCommand {
  const wfId = params.workflowId || createWorkflowId(params.appId);
  const appEntry =
    KNOWN_MOBILE_APPS.find((a) => a.id === params.appId) ?? KNOWN_MOBILE_APPS[0];
  const recipientName = params.recipientRaw?.trim() || undefined;
  const rawMessage = params.messageText?.trim() || undefined;
  const cleanSubject = params.subjectText?.trim() || undefined;

  const savedTrusted =
    !params.recipientHandleOverride && recipientName
      ? findTrustedContact(params.appId, recipientName)
      : null;

  const explicitHandle =
    params.recipientHandleOverride?.trim() ||
    savedTrusted?.handle ||
    (recipientName?.startsWith("@") ? recipientName : undefined);

  let phoneNumber: string | undefined;
  if (recipientName) {
    const validNum = normalizeValidPhoneNumber(recipientName);
    if (validNum) phoneNumber = validNum;
  }
  if (!phoneNumber && savedTrusted?.handle) {
    const savedNum = normalizeValidPhoneNumber(savedTrusted.handle);
    if (savedNum) phoneNumber = savedNum;
  }

  const disambiguation =
    explicitHandle
      ? {
          requiresDisambiguation: false,
          recipientHandle: explicitHandle.replace(/^@/, ""),
          candidates: undefined,
        }
      : phoneNumber || (recipientName && isSafeEmailAddress(recipientName))
      ? {
          requiresDisambiguation: false,
          recipientHandle: recipientName,
          candidates: undefined,
        }
      : recipientName && (params.intentMode === "open_chat" || params.intentMode === "prepare_message" || params.intentMode === "dial_call")
      ? buildCandidateHandles(params.appId, recipientName)
      : { requiresDisambiguation: false };

  const activeHandle = disambiguation.recipientHandle;

  // Determine exact safe URLs per platform
  let targetUrl = appEntry.messagesUrl || appEntry.webUrl;
  let deepLinkUrl = targetUrl;
  let userAssistedFallback: string | undefined;

  if (params.appId === "instagram") {
    const inboxUrl = "https://www.instagram.com/direct/inbox/";
    if (activeHandle && params.intentMode === "open_chat") {
      targetUrl = `https://www.instagram.com/${encodeURIComponent(activeHandle)}/`;
    } else {
      targetUrl = inboxUrl;
    }
    deepLinkUrl = targetUrl;
    if (params.intentMode === "prepare_message") {
      userAssistedFallback =
        "Instagram does not permit external websites to silently submit DMs without login. AETHER opens Instagram Direct and copies your draft to clipboard so you can paste & tap Send after confirming.";
    }
  } else if (params.appId === "whatsapp") {
    const digits = phoneNumber ? phoneNumber.replace(/[^\d]/g, "") : "";
    if (digits) {
      targetUrl = rawMessage
        ? `https://wa.me/${digits}?text=${encodeURIComponent(rawMessage)}`
        : `https://wa.me/${digits}`;
      deepLinkUrl = targetUrl;
    } else {
      targetUrl = "https://web.whatsapp.com/";
      deepLinkUrl = "https://web.whatsapp.com/";
      userAssistedFallback =
        "Enter the recipient's phone number above for a direct wa.me pre-filled chat, or AETHER will open WhatsApp and copy the message draft to your clipboard.";
    }
  } else if (params.appId === "telegram") {
    if (activeHandle && /^[a-zA-Z0-9_]{3,32}$/.test(activeHandle)) {
      targetUrl = `https://t.me/${encodeURIComponent(activeHandle)}`;
    } else {
      targetUrl = "https://web.telegram.org/k/";
    }
    deepLinkUrl = targetUrl;
    if (params.intentMode === "prepare_message") {
      userAssistedFallback =
        "Telegram opens the chat and copies your message draft to clipboard so you can verify & send inside Telegram.";
    }
  } else if (params.appId === "gmail") {
    const toEmail =
      savedTrusted?.handle && isSafeEmailAddress(savedTrusted.handle)
        ? savedTrusted.handle
        : recipientName && isSafeEmailAddress(recipientName)
        ? recipientName
        : "";
    const mailParams: string[] = [];
    if (cleanSubject) mailParams.push(`subject=${encodeURIComponent(cleanSubject)}`);
    if (rawMessage) mailParams.push(`body=${encodeURIComponent(rawMessage)}`);
    const mailto = `mailto:${toEmail}${mailParams.length ? `?${mailParams.join("&")}` : ""}`;
    const gmailParams = new URLSearchParams({ view: "cm", fs: "1" });
    if (toEmail) gmailParams.set("to", toEmail);
    if (cleanSubject) gmailParams.set("su", cleanSubject);
    if (rawMessage) gmailParams.set("body", rawMessage);
    targetUrl = toEmail
      ? `https://mail.google.com/mail/?${gmailParams.toString()}`
      : "https://mail.google.com/mail/u/0/#inbox";
    deepLinkUrl = mailto;
  } else if (params.appId === "sms") {
    const num = phoneNumber || "";
    const smsUrl = rawMessage
      ? `sms:${num}?body=${encodeURIComponent(rawMessage)}`
      : `sms:${num}`;
    targetUrl = smsUrl;
    deepLinkUrl = smsUrl;
  } else if (params.appId === "phone") {
    const num = phoneNumber || "";
    targetUrl = num ? `tel:${num}` : "";
    deepLinkUrl = num ? `tel:${num}` : "";
  }

  // Build ordered reusable multi-step execution plan
  const steps: AutomationStepItem[] = [];
  steps.push({
    id: `${wfId}-step-1`,
    code: "OPEN_APP",
    title: `Open ${appEntry.name}`,
    actionKind: "open_app",
    targetUrl: appEntry.webUrl || targetUrl,
    deepLinkUrl: appEntry.webUrl || deepLinkUrl,
    packageName: appEntry.packageName,
    status: "pending",
    detail: `Launch ${appEntry.name}`,
  });

  if (params.appId !== "gmail" && params.appId !== "phone") {
    steps.push({
      id: `${wfId}-step-2`,
      code: "OPEN_MESSAGES",
      title:
        params.appId === "instagram"
          ? "Navigate to Direct Messages"
          : `Open ${appEntry.name} Chats`,
      actionKind: "open_messages",
      targetUrl: appEntry.messagesUrl || targetUrl,
      deepLinkUrl: appEntry.messagesUrl || targetUrl,
      packageName: appEntry.packageName,
      status: "pending",
    });
  }

  if (
    params.intentMode === "open_chat" ||
    params.intentMode === "prepare_message" ||
    params.intentMode === "dial_call"
  ) {
    const recLabel = activeHandle
      ? `${recipientName || activeHandle} (${activeHandle})`
      : recipientName || "Recipient";
    steps.push({
      id: `${wfId}-step-3`,
      code: "FIND_RECIPIENT",
      title: disambiguation.requiresDisambiguation
        ? `Find & verify recipient: ${recipientName}`
        : `Select recipient: ${recLabel}`,
      actionKind: "find_recipient",
      targetUrl,
      deepLinkUrl,
      packageName: appEntry.packageName,
      accessibilityAction: recipientName ? "click_text" : undefined,
      accessibilityTargetText: recipientName,
      status: disambiguation.requiresDisambiguation ? "awaiting_confirmation" : "pending",
      detail: disambiguation.requiresDisambiguation
        ? `Verify exact ${appEntry.name} handle or contact for "${recipientName}" before messaging.`
        : undefined,
    });
  }

  const missingMessageForSend =
    params.intentMode === "prepare_message" && !rawMessage;

  if (params.intentMode === "prepare_message") {
    steps.push({
      id: `${wfId}-step-4`,
      code: "PREPARE_MESSAGE",
      title: rawMessage
        ? `Prepare message: "${rawMessage}"`
        : "Waiting for message text from user",
      actionKind: "prepare_message",
      targetUrl,
      deepLinkUrl,
      status: missingMessageForSend ? "requires_user_action" : "pending",
      detail: missingMessageForSend
        ? `Tell me what message you want to send to ${recipientName || "this contact"}.`
        : cleanSubject
        ? `Subject: ${cleanSubject} | Message: ${rawMessage}`
        : `Message draft: "${rawMessage}"`,
    });
  }

  const needsConfirmation =
    params.intentMode === "prepare_message" ||
    params.intentMode === "dial_call" ||
    Boolean(disambiguation.requiresDisambiguation);

  if (needsConfirmation && !missingMessageForSend) {
    steps.push({
      id: `${wfId}-step-5`,
      code: "CONFIRM",
      title:
        params.intentMode === "dial_call"
          ? `Confirm call to ${phoneNumber || recipientName}`
          : "Confirm recipient & exact message",
      actionKind: "confirm",
      requiresConfirmation: true,
      status: "awaiting_confirmation",
      detail:
        params.intentMode === "dial_call"
          ? `Dial ${phoneNumber || recipientName} after explicit confirmation.`
          : `Recipient: ${activeHandle || recipientName || "Not specified"}${
              rawMessage ? ` · Message: "${rawMessage}"` : ""
            }`,
    });
  }

  if (params.intentMode === "prepare_message" && !missingMessageForSend) {
    steps.push({
      id: `${wfId}-step-6`,
      code: "SEND_MESSAGE",
      title:
        params.appId === "instagram" || params.appId === "telegram"
          ? `Hand off to ${appEntry.name} to send`
          : `Open pre-filled ${appEntry.name} draft to send`,
      actionKind: "send_message",
      targetUrl,
      deepLinkUrl,
      packageName: appEntry.packageName,
      requiresConfirmation: true,
      status: "pending",
    });
  }

  const actionType: DeviceAutomationActionType =
    params.intentMode === "open_messages"
      ? "open_messages"
      : params.intentMode === "open_chat"
      ? "open_chat"
      : params.intentMode === "dial_call"
      ? "dial_call"
      : params.appId === "whatsapp"
      ? "send_whatsapp_message"
      : params.appId === "gmail"
      ? "send_email"
      : params.appId === "sms"
      ? "send_sms"
      : "prepare_message";

  const label =
    params.intentMode === "open_messages"
      ? `Open ${appEntry.name} Messages`
      : params.intentMode === "open_chat"
      ? `Open ${recipientName || "Chat"} on ${appEntry.name}`
      : params.intentMode === "dial_call"
      ? `Call ${phoneNumber || recipientName}`
      : rawMessage
      ? `${appEntry.name} -> ${recipientName || "Draft"}`
      : `${appEntry.name}: Specify Message`;

  let confirmationReply: string;
  if (missingMessageForSend) {
    confirmationReply = buildLangText(params.lang, {
      en: `**${appEntry.name}** workflow updated for **${recipientName || "recipient"}**. What exact message would you like me to prepare?`,
      hi: `**${appEntry.name}** वर्कफ़्लो **${recipientName || "संपर्क"}** के लिए अपडेट हो गया है। आप क्या संदेश तैयार करवाना चाहते हैं?`,
      hin: `**${appEntry.name}** par **${recipientName || "recipient"}** selected hai. Batao exact kya message likhna hai?`,
    });
  } else if (params.intentMode === "prepare_message") {
    const recText = activeHandle ? `@${activeHandle}` : recipientName || "recipient";
    confirmationReply = buildLangText(params.lang, {
      en: `Prepared ${steps.length}-step **${appEntry.name}** plan for **${recText}** with draft _"${rawMessage}"_.${
        disambiguation.requiresDisambiguation
          ? " Confirm the recipient handle and click **Confirm & Send** to proceed."
          : " Review recipient and message below, then click **Confirm & Send**."
      }`,
      hi: `**${recText}** के लिए **${appEntry.name}** संदेश _"${rawMessage}"_ के साथ ${steps.length}-चरण योजना तैयार है। भेजने के लिए नीचे **Confirm & Send** दबाएँ।`,
      hin: `**${appEntry.name}** par **${recText}** ke liye ${steps.length}-step plan ready hai: _"${rawMessage}"_.${
        disambiguation.requiresDisambiguation
          ? " Sahi account verify karke **Confirm & Send** dabao."
          : " Recipient aur message verify karke **Confirm & Send** dabao."
      }`,
    });
  } else if (params.intentMode === "open_chat") {
    confirmationReply = buildLangText(params.lang, {
      en: `Prepared **${appEntry.name}** chat workflow for **${recipientName}**.${
        disambiguation.requiresDisambiguation
          ? " Confirm the matching account below before opening."
          : " Click **Confirm & Run** to open."
      }`,
      hi: `**${appEntry.name}** पर **${recipientName}** की चैट खोलने की योजना तैयार है।`,
      hin: `**${appEntry.name}** par **${recipientName}** ki chat kholne ka plan ready hai.`,
    });
  } else {
    confirmationReply = buildLangText(params.lang, {
      en: `Opening **${appEntry.name} Direct Messages** (${steps.length} steps).`,
      hi: `**${appEntry.name} संदेश (Messages)** खोले जा रहे हैं।`,
      hin: `**${appEntry.name} Messages** open kar raha hoon.`,
    });
  }

  return {
    isCommand: true,
    workflowId: wfId,
    appId: params.appId,
    actionType,
    targetName: appEntry.name,
    label,
    packageName: appEntry.packageName,
    webUrl: targetUrl || undefined,
    deepLinkUrl: deepLinkUrl || undefined,
    recipientName,
    recipientHandle: activeHandle,
    subjectText: cleanSubject,
    phoneNumber,
    messageText: rawMessage,
    requiresConfirmation: needsConfirmation || missingMessageForSend,
    requiresDisambiguation: disambiguation.requiresDisambiguation,
    ambiguousCandidates: disambiguation.candidates,
    userAssistedFallback,
    steps,
    executionStatus: missingMessageForSend
      ? "requires_user_action"
      : needsConfirmation
      ? "awaiting_confirmation"
      : undefined,
    supportsWeb: Boolean(targetUrl && isAllowedAutomationUrl(targetUrl)),
    supportsAndroidNative: true,
    confirmationReply,
  };
}

function extractImageMediaFromAttachments(
  attachments?: AutomationAttachmentInput[]
): AutomationMediaItem[] {
  if (!Array.isArray(attachments) || attachments.length === 0) return [];
  return attachments
    .filter((a) => a && typeof a.name === "string")
    .map((a) => ({
      id: a.id,
      name: a.name,
      mimeType: a.mimeType || "application/octet-stream",
      size: a.size,
      dataBase64: a.dataBase64,
      previewDataUrl:
        a.previewDataUrl ||
        (a.dataBase64 && a.mimeType?.startsWith("image/")
          ? `data:${a.mimeType};base64,${a.dataBase64}`
          : undefined),
    }));
}

function buildProfileUpdateWorkflow(params: {
  lang: SupportedLanguageCode;
  appId?: "instagram" | "whatsapp" | "telegram";
  attachments?: AutomationAttachmentInput[];
}): DeviceAutomationCommand {
  const appId = params.appId || "instagram";
  const appEntry = KNOWN_MOBILE_APPS.find((a) => a.id === appId) ?? KNOWN_MOBILE_APPS[0];
  const wfId = createWorkflowId(`${appId}-dp`);
  const media = extractImageMediaFromAttachments(params.attachments).filter((m) =>
    m.mimeType.startsWith("image/")
  );
  const hasPhoto = media.length > 0;
  const chosenPhoto = media[0];
  const editProfileUrl =
    appId === "instagram"
      ? "https://www.instagram.com/accounts/edit/"
      : appEntry.webUrl || "https://www.instagram.com/accounts/edit/";

  const steps: AutomationStepItem[] = [
    {
      id: `${wfId}-1`,
      code: "OPEN_APP",
      title: `Open ${appEntry.name}`,
      actionKind: "open_app",
      targetUrl: editProfileUrl,
      deepLinkUrl: editProfileUrl,
      packageName: appEntry.packageName,
      status: "pending",
    },
    {
      id: `${wfId}-2`,
      code: "NAVIGATE_UI",
      title: "Navigate to Profile tab",
      actionKind: "navigate_ui",
      packageName: appEntry.packageName,
      accessibilityAction: "click_text",
      accessibilityTargetText: "Profile",
      status: "pending",
    },
    {
      id: `${wfId}-3`,
      code: "NAVIGATE_UI",
      title: "Tap Edit Profile -> Change profile photo",
      actionKind: "navigate_ui",
      packageName: appEntry.packageName,
      accessibilityAction: "scroll_and_click",
      accessibilityTargetText: "Edit profile",
      status: "pending",
    },
    {
      id: `${wfId}-4`,
      code: "SELECT_MEDIA",
      title: hasPhoto
        ? `Selected photo ready: ${chosenPhoto.name}`
        : "Select or attach profile photo",
      actionKind: "select_media",
      status: hasPhoto ? "pending" : "requires_user_action",
      detail: hasPhoto
        ? `Image bound: ${chosenPhoto.name} (${chosenPhoto.mimeType})`
        : "Attach a photo using the paperclip/photo button so AETHER can preview your new DP.",
    },
    {
      id: `${wfId}-5`,
      code: "PREVIEW",
      title: "Preview new profile photo before applying",
      actionKind: "preview",
      status: hasPhoto ? "pending" : "pending",
    },
    {
      id: `${wfId}-6`,
      code: "CONFIRM",
      title: `Confirm ${appEntry.name} DP / profile photo change`,
      actionKind: "confirm",
      requiresConfirmation: true,
      status: hasPhoto ? "awaiting_confirmation" : "pending",
      detail: hasPhoto
        ? `Confirm changing your ${appEntry.name} profile photo to "${chosenPhoto.name}".`
        : "Waiting for photo selection and confirmation.",
    },
    {
      id: `${wfId}-7`,
      code: "EXECUTE_ACTION",
      title: `Apply new profile photo in ${appEntry.name}`,
      actionKind: "navigate_ui",
      targetUrl: editProfileUrl,
      packageName: appEntry.packageName,
      accessibilityAction: "click_text",
      accessibilityTargetText: "Change profile photo",
      requiresConfirmation: true,
      status: "pending",
    },
  ];

  return {
    isCommand: true,
    workflowId: wfId,
    appId: appEntry.id,
    actionType: "profile_update",
    category: "app_navigation",
    safetyRisk: "confirm_profile",
    targetName: appEntry.name,
    label: `Change ${appEntry.name} Profile Photo (DP)`,
    goalSummary: `Open ${appEntry.name} -> Profile -> Edit Profile -> Change Photo -> Preview -> Confirm`,
    packageName: appEntry.packageName,
    webUrl: editProfileUrl,
    deepLinkUrl: editProfileUrl,
    selectedMedia: media,
    requiresConfirmation: true,
    requiresAccessibility: true,
    supportsWeb: true,
    supportsAndroidNative: true,
    executionStatus: hasPhoto ? "awaiting_confirmation" : "requires_user_action",
    userAssistedFallback:
      "Changing a social profile photo requires your active logged-in account session and explicit confirmation. AETHER prepares the preview, navigates via Android Accessibility when enabled, or opens the Edit Profile screen for safe one-tap selection.",
    steps,
    confirmationReply: hasPhoto
      ? buildLangText(params.lang, {
          en: `Prepared **${appEntry.name} Profile Picture (DP)** update with **${chosenPhoto.name}**. Review the photo preview below and click **Confirm & Run** to navigate and apply it.`,
          hi: `**${appEntry.name}** की प्रोफ़ाइल फोटो (DP) को **${chosenPhoto.name}** से बदलने की योजना तैयार है। नीचे प्रिव्यू देखें और आगे बढ़ने के लिए **Confirm & Run** दबाएँ।`,
          hin: `**${appEntry.name}** DP change ke liye **${chosenPhoto.name}** ke saath 7-step plan ready hai. Neeche preview dekh kar **Confirm & Run** dabao.`,
        })
      : buildLangText(params.lang, {
          en: `Prepared **${appEntry.name} Profile Picture (DP)** workflow (Open -> Profile -> Edit Profile -> Change Photo). Please attach/select the photo first so I can preview it before confirming.`,
          hi: `**${appEntry.name}** की DP बदलने के लिए कार्यप्रवाह तैयार है। कृपया पहले वह फोटो संलग्न (attach) करें जिसे आप DP में लगाना चाहते हैं।`,
          hin: `**${appEntry.name}** DP change plan ready hai (Profile -> Edit Profile -> Change Photo). Pehle chat mein photo attach/select karo taaki main preview dikha kar confirm kar sakoon.`,
        }),
  };
}

function buildFileManagementWorkflow(params: {
  lang: SupportedLanguageCode;
  folderName: string;
  isDelete?: boolean;
  targetFileName?: string;
  attachments?: AutomationAttachmentInput[];
}): DeviceAutomationCommand {
  const wfId = createWorkflowId("files");
  const folder = params.folderName.trim() || "Organized_Photos";
  const media = extractImageMediaFromAttachments(params.attachments);

  if (params.isDelete) {
    return {
      isCommand: true,
      workflowId: wfId,
      appId: "photos",
      actionType: "file_management",
      category: "file_media",
      safetyRisk: "confirm_delete",
      targetName: params.targetFileName ? `${folder}/${params.targetFileName}` : folder,
      label: params.targetFileName
        ? `Delete file "${params.targetFileName}"`
        : `Delete folder "${folder}"`,
      goalSummary: `Confirm before deleting ${params.targetFileName || folder}`,
      targetFolderName: folder,
      selectedMedia: media,
      requiresConfirmation: true,
      executionStatus: "awaiting_confirmation",
      supportsWeb: true,
      supportsAndroidNative: true,
      steps: [
        {
          id: `${wfId}-1`,
          code: "PREVIEW",
          title: `Review target for deletion: ${params.targetFileName ? `${folder}/${params.targetFileName}` : folder}`,
          actionKind: "preview",
          status: "completed",
        },
        {
          id: `${wfId}-2`,
          code: "CONFIRM",
          title: "Confirm permanent file/folder deletion",
          actionKind: "confirm",
          requiresConfirmation: true,
          status: "awaiting_confirmation",
        },
        {
          id: `${wfId}-3`,
          code: "DELETE_ITEM",
          title: "Delete selected item safely",
          actionKind: "file_operation",
          requiresConfirmation: true,
          status: "pending",
        },
      ],
      confirmationReply: buildLangText(params.lang, {
        en: `Please confirm before deleting **${params.targetFileName ? `${folder}/${params.targetFileName}` : folder}**.`,
        hi: `**${params.targetFileName || folder}** को हटाने (delete) से पहले कृपया पुष्टि करें।`,
        hin: `**${params.targetFileName || folder}** delete karne se pehle confirm karna zaroori hai — neeche **Confirm & Run** dabao.`,
      }),
    };
  }

  const hasFiles = media.length > 0;
  return {
    isCommand: true,
    workflowId: wfId,
    appId: "photos",
    actionType: "file_management",
    category: "file_media",
    safetyRisk: "safe",
    targetName: `Folder: ${folder}`,
    label: `Create Folder "${folder}" & Organize Photos`,
    goalSummary: `Create folder "${folder}" -> Bind ${media.length} file(s) -> Organize & Verify`,
    targetFolderName: folder,
    selectedMedia: media,
    requiresConfirmation: false,
    supportsWeb: true,
    supportsAndroidNative: true,
    executionStatus: hasFiles ? undefined : "requires_user_action",
    userAssistedFallback:
      "In Android Companion, this creates the folder inside Pictures/<folder> via MediaStore and saves/copies selected photos; in Browser mode, AETHER creates the managed workspace folder on disk with instant download links.",
    steps: [
      {
        id: `${wfId}-1`,
        code: "CREATE_FOLDER",
        title: `Create folder "${folder}"`,
        actionKind: "file_operation",
        status: "pending",
      },
      {
        id: `${wfId}-2`,
        code: "SELECT_MEDIA",
        title: hasFiles
          ? `Bind ${media.length} selected photo(s)/file(s)`
          : "Select/attach photos to organize into folder",
        actionKind: "select_media",
        status: hasFiles ? "pending" : "requires_user_action",
        detail: hasFiles
          ? media.map((m) => m.name).join(", ")
          : "Attach photos in chat or pick them inside Android Companion.",
      },
      {
        id: `${wfId}-3`,
        code: "ORGANIZE_FILES",
        title: `Organize selected photos into "${folder}"`,
        actionKind: "file_operation",
        status: "pending",
      },
      {
        id: `${wfId}-4`,
        code: "VERIFY",
        title: "Verify organized folder & download links",
        actionKind: "verify",
        status: "pending",
      },
    ],
    confirmationReply: hasFiles
      ? buildLangText(params.lang, {
          en: `Creating folder **${folder}** and organizing **${media.length}** selected file(s) into it.`,
          hi: `फ़ोल्डर **${folder}** बनाकर उसमें **${media.length}** चुनी हुई फ़ोटो/फ़ाइलें व्यवस्थित की जा रही हैं।`,
          hin: `Folder **${folder}** create karke **${media.length}** selected photo(s) usmein organize kar raha hoon.`,
        })
      : buildLangText(params.lang, {
          en: `Prepared folder **${folder}** workflow. Attach the photos you want to organize (or click **Create Folder & Organize** below to initialize the folder now).`,
          hi: `फ़ोल्डर **${folder}** तैयार करने की योजना बन गई है। कृपया फ़ोटो संलग्न करें या नीचे बटन दबाकर फ़ोल्डर बनाएँ।`,
          hin: `Folder **${folder}** ke liye plan ready hai. Photos attach karo ya neeche button se folder abhi create karo.`,
        }),
  };
}

function buildWorkspaceBuildWorkflow(params: {
  lang: SupportedLanguageCode;
  projectTitle: string;
  rawPrompt: string;
}): DeviceAutomationCommand {
  const wfId = createWorkflowId("ide");
  const lower = params.rawPrompt.toLowerCase();
  const is3dRacingOr3dGame =
    /\b(3d|three\.?js|racing|car\s+game|webgl)\b/i.test(lower) &&
    (/\b(game|racing|car|play|runner|shooter)\b/i.test(lower) || !/\bscene\b/i.test(lower));
  const is3dSceneOnly = /\b(3d|three\.?js|webgl)\b/i.test(lower) && /\bscene\b/i.test(lower) && !is3dRacingOr3dGame;
  const isWebsite = !is3dRacingOr3dGame && !is3dSceneOnly && /\b(website|web\s*app|landing\s*page|portfolio|dashboard)\b/i.test(lower) && !/\bgame\b/i.test(lower);

  const projectKind: DeviceAutomationCommand["projectKind"] = is3dRacingOr3dGame
    ? "game-3d"
    : is3dSceneOnly
    ? "threejs-scene"
    : isWebsite
    ? "website"
    : "game";

  const defaultTitle =
    projectKind === "game-3d"
      ? "Apex 3D Racing"
      : projectKind === "threejs-scene"
      ? "AETHER 3D Spatial Scene"
      : projectKind === "website"
      ? "AETHER Web Studio Site"
      : "Neon 2D Arcade Game";

  const title = params.projectTitle.trim() || defaultTitle;
  const modeDesc =
    projectKind === "game-3d"
      ? "3D Three.js racing game (track, car, physics, controls, HUD & tests)"
      : projectKind === "threejs-scene"
      ? "3D Three.js WebGL scene"
      : projectKind === "website"
      ? "responsive multi-section website"
      : "playable 2D Canvas game";

  const steps: AutomationStepItem[] = [
    {
      id: `${wfId}-step-1`,
      code: "OPEN_IDE_WORKSPACE",
      title: "Open AETHER IDE Workspace & VS Code link",
      actionKind: "open_app",
      targetUrl: "#chatbot/ide",
      status: "running",
    },
    {
      id: `${wfId}-step-2`,
      code: projectKind === "game-3d" ? "GENERATE_3D_GAME" : "GENERATE_2D_GAME",
      title: `Create ${modeDesc}: "${title}"`,
      actionKind: "build_project",
      status: "pending",
    },
    {
      id: `${wfId}-step-3`,
      code: "RUN_DIAGNOSTICS",
      title: "Run syntax diagnostics & security audit",
      actionKind: "build_project",
      status: "pending",
    },
    {
      id: `${wfId}-step-4`,
      code: "RUN_TESTS",
      title: "Execute automated physics & project tests",
      actionKind: "run_tests",
      status: "pending",
    },
    {
      id: `${wfId}-step-5`,
      code: "FIX_ERRORS",
      title: "Auto-fix errors & verify clean pass",
      actionKind: "fix_errors",
      status: "pending",
    },
    {
      id: `${wfId}-step-6`,
      code: "SAVE_AND_EXPORT",
      title: "Save IDE snapshot & prepare ZIP export",
      actionKind: "save_export",
      status: "pending",
    },
    {
      id: `${wfId}-step-7`,
      code: "READY_TO_PREVIEW",
      title: "Launch Live Playable Preview",
      actionKind: "preview",
      status: "pending",
    },
  ];

  return {
    isCommand: true,
    workflowId: wfId,
    appId: "vscode",
    actionType: "workspace_build",
    category: "creation_ide",
    safetyRisk: "safe",
    targetName: "VS Code + AETHER IDE",
    label: `Build, Test & Play: ${title}`,
    goalSummary: `Create ${modeDesc} -> Run -> Test -> Fix -> Save & Export`,
    packageName: "com.microsoft.vscode",
    query: title,
    projectKind,
    webUrl: "#chatbot/ide",
    ideTabTarget: "#chatbot/ide",
    requiresConfirmation: false,
    supportsWeb: true,
    supportsAndroidNative: true,
    steps,
    confirmationReply: buildLangText(params.lang, {
      en: `Creating **${title}** (${modeDesc}) inside AETHER Workspace, running automated diagnostics/tests, and preparing live play + ZIP export.`,
      hi: `AETHER वर्कस्पेस में **${title}** (${modeDesc}) बनाया जा रहा है, परीक्षण चलाकर लाइव प्रिव्यू और ZIP एक्सपोर्ट तैयार किया जा रहा है।`,
      hin: `**${title}** (${modeDesc}) AETHER Workspace mein bana kar test, fix, save aur export ready kar raha hoon.`,
    }),
  };
}

function reconstructPreviousAutomation(
  history?: AutomationHistoryTurn[]
): DeviceAutomationCommand | null {
  if (!history || history.length === 0) return null;
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const turn = history[i];
    if (turn.deviceAutomation && typeof turn.deviceAutomation === "object") {
      const da = turn.deviceAutomation as Partial<DeviceAutomationCommand>;
      if (
        da.isCommand &&
        da.actionType !== "cancel_workflow" &&
        da.executionStatus !== "cancelled"
      ) {
        return {
          ...(da as DeviceAutomationCommand),
          isCommand: true,
        };
      }
      if (da.actionType === "cancel_workflow" || da.executionStatus === "cancelled") {
        return null;
      }
    }
  }
  // Text-only fallback if frontend sent plain message history without metadata
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const turn = history[i];
    if (turn.role === "user" && turn.content) {
      if (/\b(cancel\s+karo|cancel\s+this|abort\s+automation|rehne\s+do)\b/i.test(turn.content)) {
        return null;
      }
      const parsed = parseDeviceAutomationCommand(turn.content);
      if (parsed && parsed.actionType !== "cancel_workflow") {
        return parsed;
      }
    }
  }
  return null;
}

function rebuildFromAppSwitch(
  prev: DeviceAutomationCommand,
  targetAppId: "instagram" | "whatsapp" | "telegram" | "gmail" | "sms" | "phone",
  lang: SupportedLanguageCode
): DeviceAutomationCommand {
  const rec = prev.phoneNumber || (prev.recipientHandle ? `@${prev.recipientHandle}` : prev.recipientName);
  const intentMode: "open_messages" | "open_chat" | "prepare_message" | "dial_call" =
    prev.messageText
      ? "prepare_message"
      : targetAppId === "phone"
      ? "dial_call"
      : rec
      ? "open_chat"
      : "open_messages";

  return buildMessagingWorkflow({
    workflowId: createWorkflowId(targetAppId),
    appId: targetAppId,
    lang,
    intentMode,
    recipientRaw: prev.phoneNumber || prev.recipientName || prev.recipientHandle,
    recipientHandleOverride: prev.recipientHandle,
    messageText: prev.messageText,
    subjectText: prev.subjectText,
  });
}

function inferMessagingAppId(
  app: KnownAppEntry
): "instagram" | "whatsapp" | "telegram" | "gmail" | "sms" | "phone" | null {
  if (
    app.id === "instagram" ||
    app.id === "whatsapp" ||
    app.id === "telegram" ||
    app.id === "gmail" ||
    app.id === "sms" ||
    app.id === "phone"
  ) {
    return app.id;
  }
  if (app.id === "messages") return "sms";
  return null;
}

function tryParseFollowUpAutomation(
  trimmed: string,
  lower: string,
  lang: SupportedLanguageCode,
  history?: AutomationHistoryTurn[],
  attachments?: AutomationAttachmentInput[]
): DeviceAutomationCommand | null {
  const prev = reconstructPreviousAutomation(history);

  // 1. Cancel active workflow
  if (
    /^(?:cancel(?:\s+kar(?:o|do))?|stop\s+automation|abort(?:\s+automation)?|rehne\s+do|mat\s+bhejo|ruko\s+cancel\s+karo|cancel\s+this(?:\s+action)?)[.!?]*$/i.test(
      lower
    )
  ) {
    const cancelledSteps = (prev?.steps ?? []).map((s) => ({
      ...s,
      status: (s.status === "completed" ? "completed" : "cancelled") as AutomationStepStatus,
    }));
    return {
      isCommand: true,
      workflowId: prev?.workflowId || createWorkflowId("cancel"),
      appId: prev?.appId,
      actionType: "cancel_workflow",
      targetName: prev?.targetName || "Automation Workflow",
      label: prev ? `Cancelled: ${prev.label}` : "Automation Cancelled",
      requiresConfirmation: false,
      supportsWeb: false,
      supportsAndroidNative: false,
      steps: cancelledSteps,
      executionStatus: "cancelled",
      executionNote: "Workflow cancelled cleanly before execution. No message was sent.",
      confirmationReply: buildLangText(lang, {
        en: "Cancelled the active automation workflow. Nothing was sent or executed.",
        hi: "सक्रिय ऑटोमेशन कार्य रद्द कर दिया गया है। कोई संदेश नहीं भेजा गया।",
        hin: "Active automation workflow cancel kar diya hai — kuch bhi send nahi hua.",
      }),
    };
  }

  if (!prev) return null;

  // 1a. Voice/text send confirmation follow-up (e.g. "sent massage", "send message", "bhej do", "send it")
  if (
    (prev.actionType === "prepare_message" ||
      prev.actionType === "send_whatsapp_message" ||
      prev.actionType === "send_sms" ||
      prev.actionType === "send_email") &&
    /^(?:yes\s+|haan?\s+|ha\s+|ok\s+|okay\s+|please\s+)?(?:send|sent|bhej(?:o|do)?|kar\s*do)(?:\s+(?:the\s+)?(?:message|massage|masage|messege|mesage|msg|dm|it|now|karo|kar\s*do|bhej\s*do|plz))?[.!?]*$/i.test(
      lower
    )
  ) {
    const appId =
      (prev.appId as "instagram" | "whatsapp" | "telegram" | "gmail" | "sms" | "phone") ||
      "instagram";
    return buildMessagingWorkflow({
      workflowId: prev.workflowId,
      appId,
      lang,
      intentMode: "prepare_message",
      recipientRaw: prev.recipientName || prev.recipientHandle,
      recipientHandleOverride: prev.recipientHandle,
      subjectText: prev.subjectText,
      messageText: prev.messageText,
    });
  }

  // 1b. Attachment continuation for waiting profile_update or file_management
  if (attachments && attachments.length > 0 && (prev.actionType === "profile_update" || prev.actionType === "file_management")) {
    if (prev.actionType === "profile_update") {
      return buildProfileUpdateWorkflow({
        lang,
        appId: (prev.appId as "instagram" | "whatsapp" | "telegram") || "instagram",
        attachments,
      });
    }
    return buildFileManagementWorkflow({
      lang,
      folderName: prev.targetFolderName || "Organized_Photos",
      attachments,
    });
  }

  // 1c. Email follow-up updates (recipient email / subject / body)
  if (prev.actionType === "send_email") {
    const combinedEmailFollow = trimmed.match(
      /^([^\s@]+@[^\s@]+\.[^\s@]+)(?:\s+(?:par|pe|ko))?(?:\s+(?:subject|sub)\s+["']?([^"'\n]{1,80}?)["']?)?(?:\s+(?:aur|and)?\s*(?:body|message)\s+["']?(.{1,240})["']?)?(?:\s+(?:bhej(?:o|do)|send(?:\s+karo)?|likh(?:o|do)))?[.!?]*$/i
    );
    const emailParMatch = trimmed.match(/([^\s@]+@[^\s@]+\.[^\s@]+)\s+(?:par|pe|ko)\s+(?:bhej(?:o|do)|send)/i);
    const updatedEmail = combinedEmailFollow?.[1] || emailParMatch?.[1];
    if (updatedEmail && isSafeEmailAddress(updatedEmail)) {
      return buildMessagingWorkflow({
        workflowId: prev.workflowId,
        appId: "gmail",
        lang,
        intentMode: "prepare_message",
        recipientRaw: updatedEmail,
        subjectText: combinedEmailFollow?.[2]?.trim() || prev.subjectText,
        messageText: combinedEmailFollow?.[3]?.trim() || prev.messageText || "Hello",
      });
    }
    const subBodyMatch = trimmed.match(
      /^subject\s+["']?([^"'\n]{1,80}?)["']?\s+(?:aur|and)?\s*(?:body|message)\s+["']?(.{1,240})["']?[.!?]*$/i
    );
    if (subBodyMatch?.[1] && subBodyMatch?.[2]) {
      return buildMessagingWorkflow({
        workflowId: prev.workflowId,
        appId: "gmail",
        lang,
        intentMode: "prepare_message",
        recipientRaw: prev.recipientHandle || prev.recipientName,
        recipientHandleOverride: prev.recipientHandle,
        subjectText: subBodyMatch[1].trim(),
        messageText: subBodyMatch[2].trim(),
      });
    }
    const subjectOnly = trimmed.match(/^(?:subject|sub)\s+(?:set\s+to\s+|change\s+to\s+)?["']?(.{1,90}?)["']?\s*(?:rakho|karo|kar\s+do)?$/i);
    if (subjectOnly?.[1]) {
      return buildMessagingWorkflow({
        workflowId: prev.workflowId,
        appId: "gmail",
        lang,
        intentMode: "prepare_message",
        recipientRaw: prev.recipientHandle || prev.recipientName,
        recipientHandleOverride: prev.recipientHandle,
        subjectText: subjectOnly[1].trim(),
        messageText: prev.messageText,
      });
    }
  }

  // 1d. Folder rename follow-up for file_management
  if (prev.actionType === "file_management") {
    const renameFolder = trimmed.match(
      /^(?:folder(?:\s+ka\s+naam)?|rename\s+folder(?:\s+to)?)\s+["']?([a-zA-Z0-9 _.-]{2,40})["']?(?:\s+(?:rakho|karo|kar\s+do))?$/i
    );
    if (renameFolder?.[1]) {
      return buildFileManagementWorkflow({
        lang,
        folderName: renameFolder[1].trim(),
        attachments: prev.selectedMedia,
      });
    }
  }

  // 2. Edit message replacement: "Message mein Hello ki jagah Hi likho" / "replace Hello with Hi"
  const replaceMatch =
    trimmed.match(
      /(?:message|msg|text|draft)\s+(?:mein|me|in)\s+["']?(.{1,80}?)["']?\s+(?:ki\s+jagah|ke\s+badle)\s+["']?(.{1,120}?)["']?\s*(?:likh(?:o|do)|kar(?:o|do)|rakho|bhejo)?[.!?]*$/i
    ) ??
    trimmed.match(
      /^(?:replace|change)\s+["']?(.{1,80}?)["']?\s+(?:with|to)\s+["']?(.{1,120}?)["']?(?:\s+in\s+(?:the\s+)?message)?[.!?]*$/i
    );
  if (replaceMatch?.[1] && replaceMatch?.[2]) {
    const prevAppId = (prev.appId as "instagram" | "whatsapp" | "telegram" | "gmail" | "sms") || "whatsapp";
    const oldPart = replaceMatch[1].trim();
    const newPart = replaceMatch[2].trim();
    let updatedMsg = newPart;
    if (prev.messageText) {
      const idx = prev.messageText.toLowerCase().indexOf(oldPart.toLowerCase());
      if (idx !== -1) {
        updatedMsg =
          prev.messageText.slice(0, idx) +
          newPart +
          prev.messageText.slice(idx + oldPart.length);
      } else {
        updatedMsg = newPart;
      }
    }
    return buildMessagingWorkflow({
      workflowId: prev.workflowId,
      appId: prevAppId,
      lang,
      intentMode: "prepare_message",
      recipientRaw: prev.phoneNumber || prev.recipientName || prev.recipientHandle,
      recipientHandleOverride: prev.recipientHandle,
      messageText: updatedMsg.trim(),
      subjectText: prev.subjectText,
    });
  }

  // Whole message override: "change message to Hi bro" / "message Hi bro kar do" / "say Hi bro"
  const setMsgMatch =
    trimmed.match(
      /^(?:change|update|set|edit)\s+(?:the\s+)?(?:message|massage|messege|mesage|msg|text|draft)\s+(?:to|as)\s+["']?(.{1,180}?)["']?$/i
    ) ??
    trimmed.match(
      /^(?:message|massage|messege|mesage|msg)\s+["'](.{1,180})["']\s*(?:likh(?:o|do)|kar(?:o|do)|rakh(?:o|do))?$/i
    ) ??
    (prev.actionType === "prepare_message" && !prev.messageText
      ? trimmed.match(
          /^(?:say|saying|send|write|text|message|massage|msg)\s+["']?(.{1,180}?)["']?[.!?]*$/i
        )
      : null);
  if (setMsgMatch?.[1]) {
    const prevAppId = (prev.appId as "instagram" | "whatsapp" | "telegram" | "gmail" | "sms") || "whatsapp";
    return buildMessagingWorkflow({
      workflowId: prev.workflowId,
      appId: prevAppId,
      lang,
      intentMode: "prepare_message",
      recipientRaw: prev.phoneNumber || prev.recipientName || prev.recipientHandle,
      recipientHandleOverride: prev.recipientHandle,
      messageText: setMsgMatch[1].trim(),
      subjectText: prev.subjectText,
    });
  }

  // 3. Switch target app while preserving recipient + message: "Nahi, WhatsApp par bhejo."
  const switchAppMatch = trimmed.match(
    /^(?:nahi|no|instead|use|switch\s+to)?[,\s]*([a-z0-9\s._+-]{2,24}?)\s+(?:par|pe|on|via|se)\s+(?:bhej(?:o|do)|send(?:\s+karo)?|kar(?:o|do)|open\s+karo)[.!?]*$/i
  ) ?? trimmed.match(
    /^(?:nahi|no)[,\s]+(?:send|do\s+it)\s+(?:on|via)\s+([a-z0-9\s._+-]{2,24})[.!?]*$/i
  );
  if (switchAppMatch?.[1]) {
    const candidateApp = resolveKnownMobileApp(switchAppMatch[1].trim());
    const targetAppId = candidateApp ? inferMessagingAppId(candidateApp) : null;
    if (targetAppId) {
      return rebuildFromAppSwitch(prev, targetAppId, lang);
    }
  }

  // 4. First step reorder: "Pehle Instagram kholo." -> refocus app launch step
  const firstOpenMatch =
    trimmed.match(/^(?:pehle|first)\s+([a-z0-9\s._+-]{2,26}?)\s+(?:open\s+karo|kholo|khol|launch(?:\s+karo)?)[.!?]*$/i) ??
    trimmed.match(/^(?:pehle|first)\s+(?:open|launch)\s+([a-z0-9\s._+-]{2,26})[.!?]*$/i);
  if (firstOpenMatch?.[1]) {
    const app = resolveKnownMobileApp(firstOpenMatch[1].trim());
    const appMsgId = app ? inferMessagingAppId(app) : null;
    if (app && appMsgId) {
      return buildMessagingWorkflow({
        workflowId: createWorkflowId(appMsgId),
        appId: appMsgId,
        lang,
        intentMode: prev.messageText
          ? "prepare_message"
          : prev.recipientName || prev.recipientHandle
          ? "open_chat"
          : "open_messages",
        recipientRaw: prev.phoneNumber || prev.recipientName || prev.recipientHandle,
        recipientHandleOverride: prev.recipientHandle,
        messageText: prev.messageText,
        subjectText: prev.subjectText,
      });
    }
  }

  // 5. Contextual recipient / follow-up message inheriting active app:
  // "Ab Rahul ko message bhejo." / "Ab Rahul ko Hi bhejo" / "Now message @rahul_dev: Hello"
  const contextualMsg =
    trimmed.match(
      /^(?:ab|now|next|fir|phir|aur)\s+(@?[a-z0-9_.+-]{2,40}|[a-z][a-z\s]{1,28}?)\s+ko\s+(?:message\s+(?:bhej(?:o|do)|kar(?:o|do))(?:\s*[:,-]\s*(.{1,180}))?|(.{1,160}?)\s+bhej(?:o|do))[.!?]*$/i
    ) ??
    trimmed.match(
      /^(?:ab|now)\s+(?:message|send\s+(?:a\s+)?message\s+to)\s+(@?[a-z0-9_.+\s-]{2,40})(?:\s*[:,-]\s*(.{1,180}))?[.!?]*$/i
    );
  if (contextualMsg) {
    const prevAppId =
      (prev.appId && ["instagram", "whatsapp", "telegram", "gmail", "sms"].includes(prev.appId)
        ? (prev.appId as "instagram" | "whatsapp" | "telegram" | "gmail" | "sms")
        : null);
    if (prevAppId) {
      const rec = contextualMsg[1].trim();
      const explicitMsg = (contextualMsg[2] || contextualMsg[3] || "").trim();
      // Do NOT invent or recycle stale message from a different recipient unless it wasn't just "ab X ko message bhejo"
      const messageToUse = explicitMsg || undefined;
      return buildMessagingWorkflow({
        workflowId: createWorkflowId(prevAppId),
        appId: prevAppId,
        lang,
        intentMode: "prepare_message",
        recipientRaw: rec,
        messageText: messageToUse,
      });
    }
  }

  // 6. Disambiguation handle reply when previous turn required disambiguation: "@rahul_dev"
  if (prev.requiresDisambiguation && /^@[a-zA-Z0-9._]{2,32}$/.test(trimmed)) {
    const prevAppId = (prev.appId as "instagram" | "whatsapp" | "telegram") || "instagram";
    return buildMessagingWorkflow({
      workflowId: prev.workflowId,
      appId: prevAppId,
      lang,
      intentMode: prev.messageText ? "prepare_message" : "open_chat",
      recipientRaw: prev.recipientName || trimmed,
      recipientHandleOverride: trimmed,
      messageText: prev.messageText,
      subjectText: prev.subjectText,
    });
  }

  return null;
}

export function parseDeviceAutomationCommand(
  rawPrompt: string,
  options?: { history?: AutomationHistoryTurn[]; attachments?: AutomationAttachmentInput[] }
): DeviceAutomationCommand | null {
  const trimmed = rawPrompt.trim();
  if (!trimmed || trimmed.length > 420) return null;

  const lower = trimmed.toLowerCase();
  if (isConceptualQuestion(lower)) return null;

  const lang = detectTextLanguage(trimmed);

  // 0. Context-aware follow-up commands ("Ab Rahul ko message bhejo", "Message mein Hello ki jagah Hi likho", "Nahi, WhatsApp par bhejo", "Cancel karo", email/folder/attachment follow-ups)
  const followUp = tryParseFollowUpAutomation(
    trimmed,
    lower,
    lang,
    options?.history,
    options?.attachments
  );
  if (followUp) return followUp;

  // 0-jarvis. Built-in Jarvis Multi-Step Routines (English & Hinglish, zero LLM needed)
  const cleanRoutineLower = lower.replace(/[.!?]+$/, "").trim();
  const isMorningRoutine =
    /^(?:good\s+morning(?:\s+jarvis|\s+aether|\s+aeris)?|morning\s+(?:mode|routine)|subah\s+ka\s+routine|start\s+my\s+day)$/i.test(
      cleanRoutineLower
    );
  const isFocusRoutine =
    /^(?:(?:start|activate|enable|on\s+karo)\s+)?(?:focus|study|work|coding|padhai|kaam)\s+(?:mode|routine)(?:\s+(?:on\s+karo|chalu\s+karo|start\s+karo))?$/i.test(
      cleanRoutineLower
    );
  const isChillRoutine =
    /^(?:(?:start|activate|enable)\s+)?(?:chill|entertainment|music|relax)\s+(?:mode|routine)(?:\s+(?:on\s+karo|chalu\s+karo|start\s+karo))?$/i.test(
      cleanRoutineLower
    );
  const isNightRoutine =
    /^(?:good\s+night(?:\s+jarvis|\s+aether|\s+aeris)?|night\s+(?:mode|routine)|sleep\s+(?:mode|routine)|sone\s+ka\s+time(?:\s+hai)?)$/i.test(
      cleanRoutineLower
    );

  if (isMorningRoutine || isFocusRoutine || isChillRoutine || isNightRoutine) {
    const wfId = createWorkflowId("jarvis");
    if (isMorningRoutine) {
      return {
        isCommand: true,
        workflowId: wfId,
        appId: "youtube",
        actionType: "open_app",
        category: "app_navigation",
        safetyRisk: "safe",
        targetName: "Good Morning Routine",
        label: "Jarvis Routine: Good Morning",
        goalSummary: "Open Gmail Inbox + WhatsApp Web + YouTube News",
        webUrl: "https://mail.google.com/mail/u/0/#inbox",
        requiresConfirmation: false,
        supportsWeb: true,
        supportsAndroidNative: true,
        steps: [
          {
            id: `${wfId}-1`,
            code: "OPEN_GMAIL",
            title: "Open Gmail Inbox",
            actionKind: "open_app",
            targetUrl: "https://mail.google.com/mail/u/0/#inbox",
            packageName: "com.google.android.gm",
            status: "pending",
          },
          {
            id: `${wfId}-2`,
            code: "OPEN_WHATSAPP",
            title: "Open WhatsApp",
            actionKind: "open_app",
            targetUrl: "https://web.whatsapp.com/",
            packageName: "com.whatsapp",
            status: "pending",
          },
          {
            id: `${wfId}-3`,
            code: "OPEN_YOUTUBE",
            title: "Open YouTube Morning Feed",
            actionKind: "open_app",
            targetUrl: "https://www.youtube.com/results?search_query=today+top+news",
            packageName: "com.google.android.youtube",
            status: "pending",
          },
        ],
        confirmationReply: buildLangText(lang, {
          en: "Good morning. Starting your **Morning Routine**: opening Gmail, WhatsApp, and YouTube News.",
          hi: "सुप्रभात! आपकी **Morning Routine** शुरू कर रहा हूँ: Gmail, WhatsApp और YouTube न्यूज़ खोले जा रहे हैं।",
          hin: "Good morning! **Morning Routine** start kar raha hoon — Gmail, WhatsApp aur YouTube News open kar raha hoon.",
        }),
      };
    }
    if (isFocusRoutine) {
      return {
        isCommand: true,
        workflowId: wfId,
        appId: "vscode",
        actionType: "open_app",
        category: "app_navigation",
        safetyRisk: "safe",
        targetName: "Focus / Work Mode",
        label: "Jarvis Routine: Focus Mode",
        goalSummary: "Mute media (Android) + Open AETHER IDE + Open GitHub",
        webUrl: "https://github.com/",
        requiresConfirmation: false,
        supportsWeb: true,
        supportsAndroidNative: true,
        steps: [
          {
            id: `${wfId}-1`,
            code: "MUTE_VOLUME",
            title: "Mute device media volume (Android)",
            actionKind: "native_hardware",
            accessibilityAction: "volume:mute",
            status: "pending",
          },
          {
            id: `${wfId}-2`,
            code: "OPEN_IDE",
            title: "Open AETHER IDE Workspace",
            actionKind: "open_app",
            targetUrl: "#chatbot/ide",
            status: "pending",
          },
          {
            id: `${wfId}-3`,
            code: "OPEN_GITHUB",
            title: "Open GitHub",
            actionKind: "open_app",
            targetUrl: "https://github.com/",
            packageName: "com.github.android",
            status: "pending",
          },
        ],
        confirmationReply: buildLangText(lang, {
          en: "Activating **Focus Mode**: muting media (on Android), opening AETHER IDE, and launching GitHub.",
          hi: "**Focus Mode** चालू किया जा रहा है: वॉल्यूम म्यूट (Android), AETHER IDE और GitHub।",
          hin: "**Focus Mode** active kar raha hoon — volume mute (Android), AETHER IDE aur GitHub open kar raha hoon.",
        }),
      };
    }
    if (isChillRoutine) {
      return {
        isCommand: true,
        workflowId: wfId,
        appId: "spotify",
        actionType: "open_app",
        category: "app_navigation",
        safetyRisk: "safe",
        targetName: "Chill / Music Mode",
        label: "Jarvis Routine: Chill Mode",
        goalSummary: "Open Spotify + YouTube Lofi",
        webUrl: "https://open.spotify.com/",
        requiresConfirmation: false,
        supportsWeb: true,
        supportsAndroidNative: true,
        steps: [
          {
            id: `${wfId}-1`,
            code: "OPEN_SPOTIFY",
            title: "Open Spotify",
            actionKind: "open_app",
            targetUrl: "https://open.spotify.com/",
            packageName: "com.spotify.music",
            status: "pending",
          },
          {
            id: `${wfId}-2`,
            code: "OPEN_YOUTUBE",
            title: "Open YouTube Lofi Mix",
            actionKind: "open_app",
            targetUrl: "https://www.youtube.com/results?search_query=lofi+chill+music",
            packageName: "com.google.android.youtube",
            status: "pending",
          },
        ],
        confirmationReply: buildLangText(lang, {
          en: "Starting **Chill Mode**: opening Spotify and YouTube Lofi.",
          hi: "**Chill Mode** शुरू किया जा रहा है: Spotify और YouTube Lofi।",
          hin: "**Chill Mode** start kar raha hoon — Spotify aur YouTube Lofi open kar raha hoon.",
        }),
      };
    }
    return {
      isCommand: true,
      workflowId: wfId,
      actionType: "volume",
      category: "device_control",
      safetyRisk: "safe",
      targetName: "Night Mode",
      label: "Jarvis Routine: Night Mode",
      goalSummary: "Turn Flashlight OFF + Mute Media Volume (Android)",
      volumeDirection: "mute",
      flashlightOn: false,
      requiresConfirmation: false,
      supportsWeb: false,
      supportsAndroidNative: true,
      steps: [
        {
          id: `${wfId}-1`,
          code: "FLASHLIGHT_OFF",
          title: "Turn Flashlight OFF (Android)",
          actionKind: "native_hardware",
          accessibilityAction: "flashlight:off",
          status: "pending",
        },
        {
          id: `${wfId}-2`,
          code: "MUTE_VOLUME",
          title: "Mute device volume (Android)",
          actionKind: "native_hardware",
          accessibilityAction: "volume:mute",
          status: "pending",
        },
      ],
      confirmationReply: buildLangText(lang, {
        en: "Good night. Activating **Night Mode**: turning Flashlight OFF and muting volume on Android.",
        hi: "शुभ रात्रि! **Night Mode** चालू किया जा रहा है: फ़्लैशलाइट बंद और वॉल्यूम म्यूट।",
        hin: "Good night! **Night Mode** ON kar raha hoon — flashlight OFF aur volume mute (Android).",
      }),
    };
  }

  // 0a. Instagram / Social Profile Picture (DP) Update Workflow
  const dpUpdateMatch =
    /\b(instagram|insta|ig|whatsapp|telegram)\b/i.test(lower) &&
    /\b(dp|profile\s*pic(?:ture)?|profile\s*photo|avatar|display\s*pic)\b/i.test(lower) &&
    /\b(change|update|badal|laga|lagao|set|replace|edit|upload)\b/i.test(lower);
  if (dpUpdateMatch) {
    const appToken = lower.includes("whatsapp")
      ? "whatsapp"
      : lower.includes("telegram")
      ? "telegram"
      : "instagram";
    return buildProfileUpdateWorkflow({
      lang,
      appId: appToken,
      attachments: options?.attachments,
    });
  }

  // 0a2. Phone / Workspace File & Photo Organization or Confirmed Deletion
  const deleteFileMatch =
    trimmed.match(
      /(?:folder|directory)\s+["']?([a-zA-Z0-9 _.-]{2,40})["']?\s+(?:delete|remove|hatao|hata\s+do|mitao)/i
    ) ??
    trimmed.match(
      /(?:delete|remove)\s+(?:the\s+)?(?:folder|directory)\s+["']?([a-zA-Z0-9 _.-]{2,40})["']?/i
    );
  if (deleteFileMatch?.[1]) {
    return buildFileManagementWorkflow({
      lang,
      folderName: deleteFileMatch[1].trim(),
      isDelete: true,
      attachments: options?.attachments,
    });
  }

  const organizeFolderMatch =
    trimmed.match(
      /(?:mere\s+phone\s+mein|phone\s+mein|device\s+mein|yahan|create|make|banao|bana\s+do).*?(?:["']([a-zA-Z0-9 _.-]{2,40})["']\s+(?:naam\s+ka\s+)?\bfolder\b|\bfolder\b(?:\s+(?:named|called|naam\s+ka)\s+["']?([a-zA-Z0-9 _.-]{2,40})["']?)?).*\b(organize|save|move|daal|rakh|photos?|pictures?|images?|files?|documents?)\b/i
    ) ??
    trimmed.match(
      /(?:organize|save|move)\s+(?:selected\s+|these\s+|my\s+)?(?:photos?|pictures?|images?|files?|documents?)\s+(?:into|in|to)\s+(?:a\s+)?(?:folder\s+)?["']?([a-zA-Z0-9 _.-]{2,40})["']?/i
    );
  if (organizeFolderMatch) {
    const namedFolder =
      (organizeFolderMatch[1] || organizeFolderMatch[2] || "").trim() ||
      (trimmed.match(/["']([a-zA-Z0-9 _.-]{2,40})["']\s*(?:naam\s+ka\s+)?folder/i)?.[1] ?? "") ||
      (trimmed.match(/folder\s+(?:named|called|naam)\s+["']?([a-zA-Z0-9 _.-]{2,40})["']?/i)?.[1] ?? "");
    const cleanFolder = /^(selected|these|my|photos?|pictures?|images?|files?|ek|new)$/i.test(namedFolder)
      ? "Organized_Photos"
      : namedFolder || "Organized_Photos";
    return buildFileManagementWorkflow({
      lang,
      folderName: cleanFolder,
      attachments: options?.attachments,
    });
  }

  // 0b. Workspace / VS Code + Coding Build Automation ("VS Code kholo aur ek complete playable 3D racing game banao", "Open VS Code and make 2D game")
  const workspaceBuildMatch =
    trimmed.match(
      /\b(?:vs\s*code|vscode|visual\s+studio\s+code|aether\s+ide|ide)\b.*?\b(?:make|create|build|write|code)\b\s+(?:an?\s+|ek\s+)?(.{2,110})/i
    ) ??
    trimmed.match(
      /\b(?:vs\s*code|vscode|visual\s+studio\s+code|aether\s+ide|ide)\b(?:\s+(?:open\s+kar(?:o|do)?|khol(?:o|do)?|open|launch))?\s*(?:,|aur|and|then|mein|me|par)?\s*(?:ek\s+|an?\s+)?(.{2,110}?)\s+\b(?:banao|bana\s+do|banake|create\s+karo|make|build)\b[.!?]*$/i
    ) ??
    trimmed.match(
      /^(?:please\s+|ek\s+)?(?:complete\s+|playable\s+|full\s+)+(?:3d|2d)\s+(?:racing\s+|arcade\s+|space\s+)?gam[ae]\s+(?:banao|bana\s+do|create\s+karo|make|build|create)[.!?]*$/i
    );
  if (workspaceBuildMatch) {
    let projRaw = (workspaceBuildMatch[1] || trimmed)
      .replace(/[.!?]+$/, "")
      .replace(/\b(to\s+vo\s+bana\s+ke|bana\s+ke|banao|bana\s+do|please|for\s+me|complete|playable|full|ek)\b/gi, " ")
      .replace(/\b2d\s+gam[ae]s?\b/gi, "2D Arcade Game")
      .replace(/\b3d\s+racing\s+gam[ae]s?\b/gi, "Apex 3D Racing")
      .replace(/\s+/g, " ")
      .trim();
    if (!projRaw || projRaw.length < 3) {
      projRaw = /\b3d\b/i.test(lower) ? "Apex 3D Racing" : "2D Arcade Game";
    }
    return buildWorkspaceBuildWorkflow({
      lang,
      projectTitle: projRaw,
      rawPrompt: trimmed,
    });
  }

  // 0c. Multi-Action App Workflows (Instagram / WhatsApp / Telegram / Gmail / YouTube / Maps / Phone / Messages)

  // Helper: split trailing greeting or saved trusted-contact prefix when user omits ':' or 'saying'
  // e.g. "Open ingarram and massage sagar jagat hi" -> recipient "sagar jagat", message "hi"
  const splitRecipientAndTrailingMessage = (
    appId: "instagram" | "whatsapp" | "telegram" | "gmail" | "sms" | "phone",
    rawRecipient: string,
    explicitMessage?: string
  ): { recipientName: string; messageText?: string } => {
    const cleanRaw = rawRecipient.trim().replace(/\s+/g, " ");
    const cleanMsg = explicitMessage?.trim() || undefined;
    if (cleanMsg) {
      return { recipientName: cleanRaw, messageText: cleanMsg };
    }

    const words = cleanRaw.split(" ").filter(Boolean);
    if (words.length < 2) {
      return { recipientName: cleanRaw };
    }

    // 1. Longest saved trusted-contact prefix match
    for (let len = words.length - 1; len >= 1; len--) {
      const prefix = words.slice(0, len).join(" ");
      const remainder = words.slice(len).join(" ").trim();
      const matched = findTrustedContact(appId, prefix);
      if (matched && remainder) {
        return { recipientName: matched.name, messageText: remainder };
      }
    }

    // 2. Trailing multi-word short message phrases (checked longest first)
    const lowerRaw = cleanRaw.toLowerCase();
    const multiWordTrailingPhrases = [
      "kya chal raha hai",
      "kya haal hai",
      "happy birthday",
      "good morning",
      "good afternoon",
      "good evening",
      "good night",
      "how are you",
      "please reply",
      "thank you",
      "kaise ho",
      "kahan ho",
      "call me",
      "miss you",
      "what's up",
      "whats up",
      "see you",
    ];
    for (const phrase of multiWordTrailingPhrases) {
      if (lowerRaw.endsWith(` ${phrase}`) && cleanRaw.length > phrase.length + 1) {
        const namePart = cleanRaw.slice(0, cleanRaw.length - phrase.length).trim();
        const msgPart = cleanRaw.slice(cleanRaw.length - phrase.length).trim();
        if (namePart.length >= 2) {
          return { recipientName: namePart, messageText: msgPart };
        }
      }
    }

    // 3. Greeting token followed by up to 5 trailing message words
    // e.g. "sagar jagat hi" -> ("sagar jagat", "hi"), "sagar jagat hello bro" -> ("sagar jagat", "hello bro")
    const greetingTokenRe =
      /^(?:hi+|hey+|hello+|helo+|hlo|namaste|namaskar|yo|sup|gm|gn|bye+|ok+|okay|thanks|thx|sorry|bhai|bro)$/i;
    for (let i = 1; i < words.length; i++) {
      const tailLen = words.length - i;
      if (greetingTokenRe.test(words[i]) && tailLen <= 6) {
        const namePart = words.slice(0, i).join(" ").trim();
        const msgPart = words.slice(i).join(" ").trim();
        // Avoid splitting if the entire remainder is just "bro"/"bhai" AND it's the only word after a 1-word name with no greeting
        if (
          (words[i].toLowerCase() === "bro" || words[i].toLowerCase() === "bhai") &&
          tailLen === 1
        ) {
          continue;
        }
        if (namePart.length >= 2 && msgPart.length >= 1) {
          return { recipientName: namePart, messageText: msgPart };
        }
      }
    }

    return { recipientName: cleanRaw };
  };

  // English-order multi-step open + message/DM (handles voice typos like "Open ingarram and massage sagar jagat")
  const msgVerbRe = "(?:send\\s+(?:a\\s+|an\\s+)?(?:message|massage|masage|messege|mesage|messge|msg|dm|text)\\s+to|message|massage|masage|messege|mesage|messge|msg|dm|text)";
  const enOpenAndMsgMatch =
    trimmed.match(
      new RegExp(
        `^(?:please\\s+|hey\\s+|bro\\s+|bhai\\s+)?(?:open|launch|start)\\s+(?:the\\s+|my\\s+)?([a-z0-9._+-]{2,24})\\s*(?:,|and|or|then|aur|fir|\\+)\\s*${msgVerbRe}\\s+(@?[a-z0-9_.+][a-z0-9_.+\\s-]{1,48}?)(?:\\s*(?::|;|,|\\s+saying\\s+|\\s+that\\s+|\\s+text\\s+|\\s+body\\s+|\\s+-\\s+)\\s*["']?(.{1,200}?)["']?)?[.!?]*$`,
        "i"
      )
    );
  if (enOpenAndMsgMatch?.[1] && enOpenAndMsgMatch?.[2]) {
    const app = resolveKnownMobileApp(enOpenAndMsgMatch[1].trim());
    const appMsgId = app ? inferMessagingAppId(app) : null;
    if (appMsgId) {
      const split = splitRecipientAndTrailingMessage(
        appMsgId,
        enOpenAndMsgMatch[2],
        enOpenAndMsgMatch[3]
      );
      if (split.recipientName && !/^(?:inbox|messages?|dms?|chat\s+list|latest\s+messages?)$/i.test(split.recipientName)) {
        return buildMessagingWorkflow({
          appId: appMsgId,
          lang,
          intentMode: "prepare_message",
          recipientRaw: split.recipientName,
          messageText: split.messageText,
        });
      }
    }
  }

  // Direct English "message/massage/dm Sagar Jagat on Instagram" (optional ": Hello" or "saying Hello")
  const enMsgOnAppMatch = trimmed.match(
    new RegExp(
      `^(?:please\\s+)?${msgVerbRe}\\s+(@?[a-z0-9_.+][a-z0-9_.+\\s-]{1,48}?)\\s+(?:on|in|via)\\s+([a-z0-9._+-]{2,24})(?:\\s*(?::|;|,|\\s+saying\\s+|\\s+that\\s+|\\s+text\\s+|\\s+body\\s+|\\s+-\\s+)\\s*["']?(.{1,200}?)["']?)?[.!?]*$`,
      "i"
    )
  );
  if (enMsgOnAppMatch?.[1] && enMsgOnAppMatch?.[2]) {
    const app = resolveKnownMobileApp(enMsgOnAppMatch[2].trim());
    const appMsgId = app ? inferMessagingAppId(app) : null;
    if (appMsgId) {
      const split = splitRecipientAndTrailingMessage(
        appMsgId,
        enMsgOnAppMatch[1],
        enMsgOnAppMatch[3]
      );
      if (split.recipientName && !/^(?:inbox|messages?|dms?|chat\s+list)$/i.test(split.recipientName)) {
        return buildMessagingWorkflow({
          appId: appMsgId,
          lang,
          intentMode: "prepare_message",
          recipientRaw: split.recipientName,
          messageText: split.messageText,
        });
      }
    }
  }

  // Hinglish open + recipient ko message/masage karo/bhejo <optional text>
  // e.g. "ingarram open karo or Sagar jagtap ko masage Karo hi"
  const hiOpenKoMsgMatch = trimmed.match(
    /^(?:please\s+|hey\s+|bro\s+|bhai\s+)?([a-z0-9._+-]{2,24})\s+(?:open\s+kar(?:o|do)?|khol(?:o|do)?|launch(?:\s+karo)?|open|chalu\s+karo)\s*(?:,|aur|or|and|then|fir)\s*(@?[a-z0-9_.+][a-z0-9_.+\s-]{1,48}?)\s+(?:ko|to)\s+(?:message|massage|masage|messege|mesage|messge|msg|dm|text)\s+(?:kar(?:o|do)?|bhej(?:o|do)?|send(?:\s+karo)?)(?:\s*[:,-]?\s*["']?(.{1,200}?)["']?)?[.!?]*$/i
  );
  if (hiOpenKoMsgMatch?.[1] && hiOpenKoMsgMatch?.[2]) {
    const app = resolveKnownMobileApp(hiOpenKoMsgMatch[1].trim());
    const appMsgId = app ? inferMessagingAppId(app) : null;
    if (appMsgId) {
      const split = splitRecipientAndTrailingMessage(
        appMsgId,
        hiOpenKoMsgMatch[2],
        hiOpenKoMsgMatch[3]
      );
      if (split.recipientName && !/^(?:inbox|messages?|dms?|chat\s+list)$/i.test(split.recipientName)) {
        return buildMessagingWorkflow({
          appId: appMsgId,
          lang,
          intentMode: "prepare_message",
          recipientRaw: split.recipientName,
          messageText: split.messageText,
        });
      }
    }
  }

  // Instagram multi-step: latest messages / DMs
  if (
    /\b(?:instagram|insta|ig|ingarram|engarram|instgram|instagrm|instagarm|intagram|instragram)\b/i.test(lower) &&
    /\b(?:dm|dms|direct\s+messages?|latest\s+messages?|messages?|inbox|chat\s+list)\b/i.test(lower) &&
    !/\b(?:bhejo|send|ko\s+message|ko\s+massage|ko\s+masage|ko\s+msg)\b/i.test(lower)
  ) {
    return buildMessagingWorkflow({
      appId: "instagram",
      lang,
      intentMode: "open_messages",
    });
  }

  // Open <MessagingApp> and/par <Recipient> ki chat kholo
  const openChatMulti =
    trimmed.match(
      /^(?:please\s+|bro\s+|bhai\s+)?(instagram|insta|ig|ingarram|engarram|instgram|instagarm|whatsapp|whatsap|telegram|tele)\s+(?:open\s+kar(?:o|do)?|khol(?:o|do)?|chalu\s+karo|par|pe)\s+(?:(?:aur|or|and|,)\s+)?(@?[a-z0-9_.+]{2,40}|[a-z][a-z\s]{1,30}?)\s+(?:ki\s+|ka\s+)?(?:chat|dm|profile|messages?|massages?|masages?)\s+(?:open\s+kar(?:o|do)?|khol(?:o|do)?|dikhao)[.!?]*$/i
    ) ??
    trimmed.match(
      /^open\s+(@?[a-z0-9_.+\s]{2,32}?)(?:'s)?\s+(?:chat|dm)\s+(?:on|in)\s+(instagram|insta|ingarram|engarram|whatsapp|telegram)[.!?]*$/i
    );
  if (openChatMulti) {
    const isEnPattern = /^open\s+/i.test(trimmed);
    const appToken = isEnPattern ? openChatMulti[2] : openChatMulti[1];
    const recToken = isEnPattern ? openChatMulti[1] : openChatMulti[2];
    const app = resolveKnownMobileApp(appToken);
    const appMsgId = app ? inferMessagingAppId(app) : null;
    if (appMsgId && recToken) {
      return buildMessagingWorkflow({
        appId: appMsgId,
        lang,
        intentMode: "open_chat",
        recipientRaw: recToken.trim(),
      });
    }
  }

  // Multi-step send message in Hinglish / Hindi / English:
  // "Instagram kholo aur Rahul ko message bhejo: Hello bro."
  // "Instagram kholo, Rahul ki chat open karo aur Hello bhejo."
  // "WhatsApp kholo aur 9876543210 ko message bhejo: Hello."
  // "Telegram open and send Hi to @rahul_dev"
  const multiSendMatch =
    trimmed.match(
      /^(?:please\s+)?(instagram|insta|ig|ingarram|engarram|instgram|instagarm|whatsapp|whatsap|watsapp|telegram|tele|messages|sms)\s+(?:open\s+kar(?:o|do)?|khol(?:o|do)?|launch(?:\s+karo)?|open)(?:\s*(?:,|aur|or|and|then|fir)\s*)?(?:(@?[a-z0-9_.+-]{2,40}|[a-z][a-z\s]{1,28}?)\s+(?:ki\s+chat\s+(?:open\s+kar(?:o|do)?|khol(?:o|do)?)\s*(?:,|aur|or|and)\s*|ko\s+))?(?:(?:message|massage|masage|messege|mesage|messge|msg)\s+)?(?:bhej(?:o|do)|send(?:\s+karo)?)(?:\s*[:,-]\s*(.{1,200}?))?[.!?]*$/i
    ) ??
    trimmed.match(
      /^(?:please\s+)?(instagram|insta|ig|ingarram|engarram|instgram|instagarm|whatsapp|whatsap|watsapp|telegram|tele)\s*(?:,|aur|or|and|khol(?:o|do)?|open(?:\s+kar(?:o|do)?)?)+\s*(@?[a-z0-9_.+-]{2,40}|[a-z][a-z\s]{1,28}?)\s+(?:ki\s+chat\s+(?:open\s+kar(?:o|do)?|khol(?:o|do)?)\s*(?:,|aur|or|and)\s*)(.{1,180}?)\s+(?:bhej(?:o|do)|send(?:\s+karo)?)[.!?]*$/i
    ) ??
    trimmed.match(
      /^(?:please\s+)?(instagram|insta|ig|ingarram|engarram|instgram|instagarm|whatsapp|whatsap|telegram)\s+(?:open\s+kar(?:o|do)?|khol(?:o|do)?|open)\s+(?:aur|or|and|then)\s+(?:send\s+(?:a\s+)?(?:message|massage|masage|messege|mesage|msg|dm|text)\s+to|message|massage|masage|messege|mesage|msg|dm|text)\s+(@?[a-z0-9_.+-]{2,40}|[a-z][a-z\s]{1,28}?)(?:\s*[:,-]\s*(?:saying\s+)?["']?(.{1,200}?)["']?)?[.!?]*$/i
    );
  if (multiSendMatch) {
    const app = resolveKnownMobileApp(multiSendMatch[1]);
    const appMsgId = app ? inferMessagingAppId(app) : null;
    const rec = multiSendMatch[2]?.trim();
    const msg = multiSendMatch[3]?.trim() || undefined;
    if (appMsgId && rec) {
      return buildMessagingWorkflow({
        appId: appMsgId,
        lang,
        intentMode: "prepare_message",
        recipientRaw: rec,
        messageText: msg,
      });
    }
  }

  // Multi-step YouTube / App open & search/play:
  // "YouTube kholo aur Minecraft tutorials search karke chalao."
  // "YouTube kholo aur lofi music chalao."
  const ytMulti = trimmed.match(
    /^(youtube|yt|spotify|github|google|reddit|amazon|flipkart|play\s*store)\s+(?:open\s+kar(?:o|do)?|khol(?:o|do)?|open|launch)\s*(?:,|aur|and|then|fir)\s+(.{2,100}?)\s+(?:search\s+karke\s+(?:chalao|play(?:\s+karo)?|dikhao|open(?:\s+karo)?)|chalao|play(?:\s+karo)?|search(?:\s+karo)?|dikhao|find|open)[.!?]*$/i
  );
  if (ytMulti?.[1] && ytMulti?.[2]) {
    const app = resolveKnownMobileApp(ytMulti[1].trim());
    const q = ytMulti[2].trim();
    if (app && app.searchUrlTemplate) {
      const wfId = createWorkflowId(app.id);
      const targetUrl = app.searchUrlTemplate.replace("{query}", encodeURIComponent(q));
      const steps: AutomationStepItem[] = [
        {
          id: `${wfId}-step-1`,
          code: "OPEN_APP",
          title: `Open ${app.name}`,
          actionKind: "open_app",
          targetUrl: app.webUrl,
          packageName: app.packageName,
          status: "pending",
        },
        {
          id: `${wfId}-step-2`,
          code: "NAVIGATE_UI",
          title: `Open ${app.name} Search`,
          actionKind: "navigate_ui",
          packageName: app.packageName,
          accessibilityAction: "click_text",
          accessibilityTargetText: "Search",
          status: "pending",
        },
        {
          id: `${wfId}-step-3`,
          code: "FILL_FIELD",
          title: `Type query "${q}"`,
          actionKind: "fill_field",
          packageName: app.packageName,
          accessibilityAction: "type_into",
          accessibilityTargetText: `Search::${q}`,
          status: "pending",
        },
        {
          id: `${wfId}-step-4`,
          code: "SEARCH_AND_OPEN",
          title: `Search & play/open "${q}" on ${app.name}`,
          actionKind: "search_content",
          targetUrl,
          deepLinkUrl: targetUrl,
          packageName: app.packageName,
          status: "pending",
        },
      ];
      return {
        isCommand: true,
        workflowId: wfId,
        appId: app.id,
        actionType: "search_in_app",
        category: "app_navigation",
        safetyRisk: "safe",
        targetName: app.name,
        label: `${app.name}: ${q}`,
        goalSummary: `Open ${app.name} -> Search -> "${q}" -> Play`,
        packageName: app.packageName,
        query: q,
        webUrl: targetUrl,
        deepLinkUrl: targetUrl,
        steps,
        requiresConfirmation: false,
        supportsWeb: true,
        supportsAndroidNative: true,
        confirmationReply: buildLangText(lang, {
          en: `Opening **${app.name}**, searching **${q}**, and launching playback/results.`,
          hi: `**${app.name}** खोलकर **${q}** खोजा और चलाया जा रहा है।`,
          hin: `**${app.name}** kholkar **${q}** search karke play kar raha hoon.`,
        }),
      };
    }
  }

  // Multi-step Maps open & navigate: "Maps kholo aur Pune railway station dikhao."
  const mapsMulti = trimmed.match(
    /^(?:google\s+)?maps?\s+(?:open\s+kar(?:o|do)?|khol(?:o|do)?|open|launch)\s*(?:,|aur|and|then|fir)\s+(.{2,100}?)\s+(?:dikhao|search(?:\s+karo)?|navigate(?:\s+karo)?|open|find)[.!?]*$/i
  );
  if (mapsMulti?.[1]) {
    const q = mapsMulti[1].trim();
    const wfId = createWorkflowId("maps");
    const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
    const geoUrl = `geo:0,0?q=${encodeURIComponent(q)}`;
    const steps: AutomationStepItem[] = [
      {
        id: `${wfId}-step-1`,
        code: "OPEN_APP",
        title: "Open Google Maps",
        actionKind: "open_app",
        targetUrl: "https://maps.google.com/",
        packageName: "com.google.android.apps.maps",
        status: "pending",
      },
      {
        id: `${wfId}-step-2`,
        code: "OPEN_LOCATION",
        title: `Show "${q}" on Maps`,
        actionKind: "search_content",
        targetUrl: mapsUrl,
        deepLinkUrl: geoUrl,
        packageName: "com.google.android.apps.maps",
        status: "pending",
      },
    ];
    return {
      isCommand: true,
      workflowId: wfId,
      appId: "maps",
      actionType: "open_maps",
      targetName: "Google Maps",
      label: `Maps: ${q}`,
      packageName: "com.google.android.apps.maps",
      query: q,
      webUrl: mapsUrl,
      deepLinkUrl: geoUrl,
      steps,
      requiresConfirmation: false,
      supportsWeb: true,
      supportsAndroidNative: true,
      confirmationReply: buildLangText(lang, {
        en: `Opening **Google Maps** for **${q}**.`,
        hi: `**Google Maps** खोलकर **${q}** दिखाया जा रहा है।`,
        hin: `**Google Maps** kholkar **${q}** dikha raha hoon.`,
      }),
    };
  }

  // Gmail multi-step with email address OR named recipient ("Gmail kholo aur Rahul ko email likhkar bhejo")
  const gmailMulti = trimmed.match(
    /^(?:gmail|mail|email)\s+(?:open\s+kar(?:o|do)?|khol(?:o|do)?|open)\s*(?:,|aur|and|then)\s*([^\s@]+@[^\s@]+\.[^\s@]+)\s+(?:ko\s+)?(?:e-?mail|mail)?\s*(?:likh(?:kar|ke)\s+)?(?:bhej(?:o|do)|send(?:\s+karo)?)(?:\s+(?:subject|sub)\s+["']?([^"'\n]{1,80}?)["']?)?(?:\s+(?:body|message|text|[:,-])\s*["']?(.{1,200})["']?)?$/i
  );
  if (gmailMulti?.[1] && isSafeEmailAddress(gmailMulti[1])) {
    return buildMessagingWorkflow({
      appId: "gmail",
      lang,
      intentMode: "prepare_message",
      recipientRaw: gmailMulti[1].trim(),
      subjectText: gmailMulti[2]?.trim(),
      messageText: gmailMulti[3]?.trim() || gmailMulti[2]?.trim() || "Email message",
    });
  }

  const gmailNamedMulti =
    trimmed.match(
      /^(?:gmail|e-?mail|mail)\s+(?:open\s+kar(?:o|do)?|khol(?:o|do)?|open)\s*(?:,|aur|and|then)+\s*([a-z][a-z\s._-]{1,32}?)\s+ko\s+(?:ek\s+)?(?:e-?mail|mail)\s+(?:likh(?:kar|ke)?\s+)?(?:bhej(?:o|do)|compose(?:\s+karo)?|send(?:\s+karo)?|likh(?:o|do))(?:\s*(?:subject|sub)\s+["']?([^"'\n]{1,80}?)["']?)?(?:\s*(?:body|message|[:,-])\s*["']?(.{1,200})["']?)?[.!?]*$/i
    ) ??
    trimmed.match(
      /^(?:send|write|compose)\s+(?:an?\s+)?(?:e-?mail|gmail)\s+to\s+([a-z][a-z\s._-]{1,32}?)(?:\s+(?:about|subject)\s+["']?([^"'\n]{1,80}?)["']?)?(?:\s+(?:saying|body|message)\s+["']?(.{1,200})["']?)?[.!?]*$/i
    );
  if (gmailNamedMulti?.[1]) {
    return buildMessagingWorkflow({
      appId: "gmail",
      lang,
      intentMode: "prepare_message",
      recipientRaw: gmailNamedMulti[1].trim(),
      subjectText: gmailNamedMulti[2]?.trim(),
      messageText: gmailNamedMulti[3]?.trim(),
    });
  }

  // Multi-step Phone Call: "Phone kholo aur +919876543210 par call karo"
  const phoneMulti = trimmed.match(
    /^(?:phone|dialer)\s+(?:open\s+kar(?:o|do)?|khol(?:o|do)?|open)\s*(?:,|aur|and|then)\s*(\+?[0-9][0-9\s-]{5,18}[0-9])\s*(?:par|pe|ko)?\s*(?:call|dial)\s*(?:kar(?:o|do)|lagao)?$/i
  );
  if (phoneMulti?.[1]) {
    const cleanNum = normalizeValidPhoneNumber(phoneMulti[1]);
    if (!cleanNum) return null;
    return buildMessagingWorkflow({
      appId: "phone",
      lang,
      intentMode: "dial_call",
      recipientRaw: cleanNum,
    });
  }

  // 1. Flashlight / Torch
  if (/\b(flashlight|torch|flash light)\b/i.test(lower)) {
    const off = /\b(off|band|disable|stop|close)\b/i.test(lower);
    const on = /\b(on|chalu|start|enable|jalao|open)\b/i.test(lower);
    if (on || off) {
      const enable = !off;
      const label = enable ? "Turn Flashlight ON" : "Turn Flashlight OFF";
      return {
        isCommand: true,
        workflowId: createWorkflowId("flash"),
        actionType: "flashlight",
        targetName: "Flashlight",
        label,
        flashlightOn: enable,
        requiresConfirmation: false,
        supportsWeb: false,
        supportsAndroidNative: true,
        steps: [
          {
            id: "flash-1",
            code: "FLASHLIGHT",
            title: label,
            actionKind: "native_hardware",
            status: "pending",
          },
        ],
        confirmationReply: buildLangText(lang, {
          en: enable
            ? "Turning **Flashlight ON** via Android Companion device controls."
            : "Turning **Flashlight OFF** via Android Companion device controls.",
          hi: enable
            ? "Android Companion के माध्यम से **फ़्लैशलाइट चालू** की जा रही है।"
            : "Android Companion के माध्यम से **फ़्लैशलाइट बंद** की जा रही है।",
          hin: enable
            ? "Android Companion ke through **Flashlight ON** kar raha hoon."
            : "Android Companion ke through **Flashlight OFF** kar raha hoon.",
        }),
      };
    }
  }

  // 2. Volume Controls
  if (
    /\b(volume|awaaz|awaz|sound)\b/i.test(lower) &&
    /\b(up|down|badhao|badha|kam|decrease|increase|raise|lower|mute|unmute|silent)\b/i.test(lower)
  ) {
    let dir: "up" | "down" | "mute" | "unmute" = "up";
    if (/\b(unmute)\b/i.test(lower)) dir = "unmute";
    else if (/\b(mute|silent)\b/i.test(lower)) dir = "mute";
    else if (/\b(down|kam|decrease|lower)\b/i.test(lower)) dir = "down";

    return {
      isCommand: true,
      workflowId: createWorkflowId("vol"),
      actionType: "volume",
      targetName: "Device Volume",
      label: `Volume ${dir.toUpperCase()}`,
      volumeDirection: dir,
      requiresConfirmation: false,
      supportsWeb: false,
      supportsAndroidNative: true,
      steps: [
        {
          id: "vol-1",
          code: "VOLUME",
          title: `Adjust volume (${dir.toUpperCase()})`,
          actionKind: "native_hardware",
          status: "pending",
        },
      ],
      confirmationReply: buildLangText(lang, {
        en: `Adjusting device volume (**${dir}**) via Android Companion.`,
        hi: `Android Companion द्वारा वॉल्यूम (**${dir}**) बदला जा रहा है।`,
        hin: `Android Companion ke through device volume **${dir}** kar raha hoon.`,
      }),
    };
  }

  // 3. Media Playback Controls
  if (
    /\b(music|song|gaana|media|track)\b/i.test(lower) &&
    /\b(play|pause|stop|next|previous|prev|agla|pichla|rok|roko|chala)\b/i.test(lower)
  ) {
    const mediaCommand: "play_pause" | "next" | "previous" = /\b(next|agla|skip)\b/i.test(lower)
      ? "next"
      : /\b(prev|previous|pichla)\b/i.test(lower)
      ? "previous"
      : "play_pause";
    const label =
      mediaCommand === "next"
        ? "Next Track"
        : mediaCommand === "previous"
        ? "Previous Track"
        : "Play / Pause Media";
    return {
      isCommand: true,
      workflowId: createWorkflowId("media"),
      actionType: "media",
      targetName: "Media Playback",
      label,
      mediaCommand,
      requiresConfirmation: false,
      supportsWeb: false,
      supportsAndroidNative: true,
      steps: [
        {
          id: "media-1",
          code: "MEDIA",
          title: label,
          actionKind: "native_hardware",
          status: "pending",
        },
      ],
      confirmationReply: buildLangText(lang, {
        en: `Sending media control (**${mediaCommand.replace("_", " ")}**) to your device.`,
        hi: `मीडिया कंट्रोल (**${mediaCommand.replace("_", " ")}**) डिवाइस पर भेजा जा रहा है।`,
        hin: `Device par media control (**${mediaCommand.replace("_", " ")}**) bhej raha hoon.`,
      }),
    };
  }

  // 4. Device Settings
  const settingMatch = lower.match(
    /\b(wi-?fi|bluetooth|display|brightness|sound|audio|battery|location|gps|accessibility|overlay)\b.*\b(setting|settings|kholo|khol|open|on|manage)\b|\b(open|kholo|khol|show)\b.*\b(wi-?fi|bluetooth|display|brightness|sound|battery|location|gps|accessibility|overlay)\b\s*(?:settings?)?/i
  );
  if (settingMatch) {
    const matchedWord = (settingMatch[1] || settingMatch[4] || "").toLowerCase();
    let settingTarget: DeviceSettingTarget = "general";
    if (/wi-?fi/.test(matchedWord)) settingTarget = "wifi";
    else if (/bluetooth/.test(matchedWord)) settingTarget = "bluetooth";
    else if (/display|brightness/.test(matchedWord)) settingTarget = "display";
    else if (/sound|audio/.test(matchedWord)) settingTarget = "sound";
    else if (/battery/.test(matchedWord)) settingTarget = "battery";
    else if (/location|gps/.test(matchedWord)) settingTarget = "location";
    else if (/accessibility/.test(matchedWord)) settingTarget = "accessibility";
    else if (/overlay/.test(matchedWord)) settingTarget = "overlay";

    const label = `${settingTarget.charAt(0).toUpperCase()}${settingTarget.slice(1)} Settings`;
    return {
      isCommand: true,
      workflowId: createWorkflowId("setting"),
      actionType: "device_setting",
      targetName: label,
      label: `Open ${label}`,
      settingTarget,
      requiresConfirmation: false,
      supportsWeb: false,
      supportsAndroidNative: true,
      steps: [
        {
          id: "setting-1",
          code: "OPEN_SETTING",
          title: `Open ${label}`,
          actionKind: "native_hardware",
          status: "pending",
        },
      ],
      confirmationReply: buildLangText(lang, {
        en: `Opening **${label}** on Android Companion.`,
        hi: `Android Companion पर **${label}** खोली जा रही है।`,
        hin: `Android Companion par **${label}** open kar raha hoon.`,
      }),
    };
  }

  // 5. Alarm & Timer
  const alarmMatch = lower.match(
    /\b(?:set|lagao|laga\s+do)\s+(?:an?\s+)?alarm\s+(?:for\s+|at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i
  );
  if (alarmMatch) {
    let hour = Number(alarmMatch[1]);
    const minute = alarmMatch[2] ? Number(alarmMatch[2]) : 0;
    const ampm = alarmMatch[3]?.toLowerCase();
    if (ampm === "pm" && hour < 12) hour += 12;
    if (ampm === "am" && hour === 12) hour = 0;
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      const hh = String(hour).padStart(2, "0");
      const mm = String(minute).padStart(2, "0");
      return {
        isCommand: true,
        workflowId: createWorkflowId("alarm"),
        actionType: "set_alarm",
        targetName: `Alarm ${hh}:${mm}`,
        label: `Set Alarm for ${hh}:${mm}`,
        alarmHour: hour,
        alarmMinute: minute,
        requiresConfirmation: false,
        supportsWeb: false,
        supportsAndroidNative: true,
        steps: [
          {
            id: "alarm-1",
            code: "SET_ALARM",
            title: `Set alarm for ${hh}:${mm}`,
            actionKind: "native_hardware",
            status: "pending",
          },
        ],
        confirmationReply: buildLangText(lang, {
          en: `Setting Android alarm for **${hh}:${mm}**.`,
          hi: `**${hh}:${mm}** के लिए अलार्म सेट किया जा रहा है।`,
          hin: `**${hh}:${mm}** ke liye mobile alarm set kar raha hoon.`,
        }),
      };
    }
  }

  const timerMatch = lower.match(
    /\b(?:set|start|lagao)\s+(?:a\s+)?timer\s+(?:for\s+)?(\d{1,4})\s*(sec|secs|second|seconds|min|mins|minute|minutes|hr|hour|hours)\b/i
  );
  if (timerMatch) {
    const val = Number(timerMatch[1]);
    const unit = timerMatch[2].toLowerCase();
    const mult = unit.startsWith("h") ? 3600 : unit.startsWith("m") ? 60 : 1;
    const seconds = Math.min(86400, Math.max(1, val * mult));
    return {
      isCommand: true,
      workflowId: createWorkflowId("timer"),
      actionType: "set_timer",
      targetName: `Timer ${val} ${unit}`,
      label: `Start ${val} ${unit} Timer`,
      timerSeconds: seconds,
      requiresConfirmation: false,
      supportsWeb: false,
      supportsAndroidNative: true,
      steps: [
        {
          id: "timer-1",
          code: "SET_TIMER",
          title: `Start ${val} ${unit} timer`,
          actionKind: "native_hardware",
          status: "pending",
        },
      ],
      confirmationReply: buildLangText(lang, {
        en: `Starting Android countdown timer for **${val} ${unit}**.`,
        hi: `**${val} ${unit}** का टाइमर शुरू किया जा रहा है।`,
        hin: `**${val} ${unit}** ka timer start kar raha hoon.`,
      }),
    };
  }

  // 6. Accessibility UI Screen Control
  if (
    /^(?:go\s+home|home\s+screen\s+(?:par\s+jao|open\s+karo|jao)|press\s+home)$/i.test(lower) ||
    /^(?:go\s+back|back\s+jao|peeche\s+jao|press\s+back)$/i.test(lower) ||
    /^(?:open\s+recents|recent\s+apps\s+(?:kholo|dikhao)|recents)$/i.test(lower) ||
    /^(?:open\s+notifications|notification\s+(?:panel|shade)\s+(?:kholo|open\s+karo))$/i.test(lower) ||
    /^(?:scroll\s+down|neeche\s+scroll\s+karo|niche\s+scroll\s+karo)$/i.test(lower) ||
    /^(?:scroll\s+up|upar\s+scroll\s+karo|oopar\s+scroll\s+karo)$/i.test(lower) ||
    /^(?:take\s+a?\s*screenshot|screenshot\s+(?:le|lo|kheecho))$/i.test(lower)
  ) {
    let acc: AccessibilityActionKind = "home";
    let label = "Go Home";
    if (/back|peeche/.test(lower)) {
      acc = "back";
      label = "Press Back";
    } else if (/recent/.test(lower)) {
      acc = "recents";
      label = "Open Recent Apps";
    } else if (/notification/.test(lower)) {
      acc = "notifications";
      label = "Open Notifications";
    } else if (/scroll\s+down|neeche|niche/.test(lower)) {
      acc = "scroll_down";
      label = "Scroll Screen Down";
    } else if (/scroll\s+up|upar|oopar/.test(lower)) {
      acc = "scroll_up";
      label = "Scroll Screen Up";
    } else if (/screenshot/.test(lower)) {
      acc = "screenshot";
      label = "Take Device Screenshot";
    }

    return {
      isCommand: true,
      workflowId: createWorkflowId("acc"),
      actionType: "accessibility",
      targetName: "Screen Control",
      label,
      accessibilityAction: acc,
      requiresConfirmation: false,
      supportsWeb: false,
      supportsAndroidNative: true,
      requiresAccessibility: true,
      steps: [
        {
          id: "acc-1",
          code: acc.toUpperCase(),
          title: label,
          actionKind: "native_hardware",
          accessibilityAction: acc,
          status: "pending",
        },
      ],
      confirmationReply: buildLangText(lang, {
        en: `Executing **${label}** via Android Accessibility Control.`,
        hi: `Android Accessibility Control द्वारा **${label}** चलाया जा रहा है।`,
        hin: `Android Accessibility Control ke through **${label}** execute kar raha hoon.`,
      }),
    };
  }

  // 6b. Swipe / Screen Inspect / Type-Into UI Interactions
  const swipeMatch = lower.match(/\bswipe\s+(up|down|left|right)\b/i);
  if (swipeMatch?.[1]) {
    const dir = swipeMatch[1].toLowerCase() as "up" | "down" | "left" | "right";
    const acc = `swipe_${dir}` as AccessibilityActionKind;
    return {
      isCommand: true,
      workflowId: createWorkflowId("swipe"),
      actionType: "ui_interaction",
      category: "ui_interaction",
      safetyRisk: "safe",
      targetName: "Screen Gesture",
      label: `Swipe ${dir.toUpperCase()}`,
      accessibilityAction: acc,
      gestureDirection: dir,
      requiresConfirmation: false,
      supportsWeb: false,
      supportsAndroidNative: true,
      requiresAccessibility: true,
      steps: [
        {
          id: "swipe-1",
          code: acc.toUpperCase(),
          title: `Perform swipe ${dir} via Android Accessibility`,
          actionKind: "navigate_ui",
          accessibilityAction: acc,
          status: "pending",
        },
      ],
      confirmationReply: buildLangText(lang, {
        en: `Executing **Swipe ${dir.toUpperCase()}** via Android Accessibility.`,
        hi: `स्क्रीन पर **${dir.toUpperCase()} स्वाइप** किया जा रहा है।`,
        hin: `Screen par **Swipe ${dir.toUpperCase()}** execute kar raha hoon.`,
      }),
    };
  }

  if (
    /^(?:inspect\s+screen|read\s+screen|analyze\s+screen|what'?s\s+on\s+(?:my\s+)?screen|screen\s+(?:dekho|padho|samjho|analyze\s+karo|read\s+karo))[.!?]*$/i.test(
      lower
    )
  ) {
    return {
      isCommand: true,
      workflowId: createWorkflowId("inspect"),
      actionType: "ui_interaction",
      category: "ui_interaction",
      safetyRisk: "safe",
      targetName: "Screen Understanding",
      label: "Inspect & Understand Screen",
      accessibilityAction: "inspect_screen",
      requiresConfirmation: false,
      supportsWeb: true,
      supportsAndroidNative: true,
      requiresAccessibility: true,
      steps: [
        {
          id: "inspect-1",
          code: "INSPECT_SCREEN",
          title: "Capture UI hierarchy / screen context & detect security gates",
          actionKind: "verify",
          accessibilityAction: "inspect_screen",
          status: "pending",
        },
      ],
      confirmationReply: buildLangText(lang, {
        en: "Ready to inspect the active screen via Android Accessibility UI hierarchy (or permitted screenshot).",
        hi: "सक्रिय स्क्रीन को Android Accessibility द्वारा पढ़ने के लिए तैयार है।",
        hin: "Active screen ki UI hierarchy inspect karne ke liye ready hoon.",
      }),
    };
  }

  const typeIntoMatch =
    trimmed.match(/^(?:type|enter|fill|likho)\s+["'](.{1,120})["']\s+(?:in|into)\s+["']?(.{2,50}?)["']?$/i) ??
    trimmed.match(/^["']?(.{2,50}?)["']?\s+(?:mein|me|field\s+mein)\s+["']?(.{1,120}?)["']?\s+(?:type\s+karo|likho|fill\s+karo)$/i);
  if (typeIntoMatch?.[1] && typeIntoMatch?.[2]) {
    const isHiFirst = /\b(?:mein|me|field)\b/i.test(trimmed);
    const inputText = (isHiFirst ? typeIntoMatch[2] : typeIntoMatch[1]).trim();
    const fieldHint = (isHiFirst ? typeIntoMatch[1] : typeIntoMatch[2]).trim();
    return {
      isCommand: true,
      workflowId: createWorkflowId("type"),
      actionType: "ui_interaction",
      category: "ui_interaction",
      safetyRisk: "safe",
      targetName: fieldHint,
      label: `Type into "${fieldHint}"`,
      accessibilityAction: "type_into",
      accessibilityTargetText: `${fieldHint}::${inputText}`,
      fieldHint,
      inputText,
      requiresConfirmation: false,
      supportsWeb: false,
      supportsAndroidNative: true,
      requiresAccessibility: true,
      steps: [
        {
          id: "type-1",
          code: "TYPE_INTO",
          title: `Type "${inputText}" into "${fieldHint}"`,
          actionKind: "fill_field",
          accessibilityAction: "type_into",
          accessibilityTargetText: `${fieldHint}::${inputText}`,
          status: "pending",
        },
      ],
      confirmationReply: buildLangText(lang, {
        en: `Ready to type _"${inputText}"_ into **"${fieldHint}"** (password/OTP fields are always skipped for safety).`,
        hi: `**"${fieldHint}"** फ़ील्ड में _"${inputText}"_ लिखने के लिए तैयार है।`,
        hin: `**"${fieldHint}"** mein _"${inputText}"_ type karne ke liye ready hoon.`,
      }),
    };
  }

  const tapTextMatch =
    trimmed.match(/^(?:tap|click|press)\s+(?:on\s+)?["']?(.{2,60}?)["']?\s*(?:button|tab|link)?$/i) ??
    trimmed.match(/^["']?(.{2,60}?)["']?\s+(?:par|pe)\s+(?:tap|click)\s+(?:karo|kar)$/i);
  if (tapTextMatch?.[1] && !/^(here|this|that|it|enter|home|back)$/i.test(tapTextMatch[1].trim())) {
    const targetTxt = tapTextMatch[1].trim();
    return {
      isCommand: true,
      workflowId: createWorkflowId("tap"),
      actionType: "accessibility",
      targetName: targetTxt,
      label: `Tap "${targetTxt}" on Screen`,
      accessibilityAction: "click_text",
      accessibilityTargetText: targetTxt,
      requiresConfirmation: true,
      supportsWeb: false,
      supportsAndroidNative: true,
      requiresAccessibility: true,
      executionStatus: "awaiting_confirmation",
      steps: [
        {
          id: "tap-confirm",
          code: "CONFIRM",
          title: `Confirm tap on "${targetTxt}"`,
          actionKind: "confirm",
          requiresConfirmation: true,
          status: "awaiting_confirmation",
        },
        {
          id: "tap-exec",
          code: "CLICK_TEXT",
          title: `Tap "${targetTxt}" via Accessibility`,
          actionKind: "native_hardware",
          accessibilityAction: "click_text",
          accessibilityTargetText: targetTxt,
          status: "pending",
        },
      ],
      confirmationReply: buildLangText(lang, {
        en: `Ready to tap **"${targetTxt}"** on screen. Click **Confirm & Run** to execute safely via Android Accessibility.`,
        hi: `स्क्रीन पर **"${targetTxt}"** पर टैप करने के लिए तैयार है। सुरक्षित रूप से चलाने के लिए **Confirm & Run** दबाएँ।`,
        hin: `Screen par **"${targetTxt}"** tap karne ke liye ready hoon — safety ke liye **Confirm & Run** dabao.`,
      }),
    };
  }

  // 7. Phone Call / Dialer
  const callMatch =
    trimmed.match(/^(?:call|dial|ring)\s+(\+?[0-9][0-9\s-]{4,20}[0-9])$/i) ??
    trimmed.match(
      /^(\+?[0-9][0-9\s-]{4,20}[0-9])\s*(?:par|pe|ko)?\s*(?:call|dial)\s*(?:karo|kar|lagao)?$/i
    );
  if (callMatch?.[1]) {
    const cleanNum = normalizeValidPhoneNumber(callMatch[1]);
    if (!cleanNum) return null;
    return {
      isCommand: true,
      workflowId: createWorkflowId("call"),
      appId: "phone",
      actionType: "dial_call",
      targetName: cleanNum,
      label: `Call ${cleanNum}`,
      phoneNumber: cleanNum,
      recipientName: cleanNum,
      recipientHandle: cleanNum,
      deepLinkUrl: `tel:${cleanNum}`,
      webUrl: `tel:${cleanNum}`,
      requiresConfirmation: true,
      supportsWeb: true,
      supportsAndroidNative: true,
      executionStatus: "awaiting_confirmation",
      steps: [
        {
          id: "call-confirm",
          code: "CONFIRM",
          title: `Confirm call to ${cleanNum}`,
          actionKind: "confirm",
          requiresConfirmation: true,
          status: "awaiting_confirmation",
        },
        {
          id: "call-exec",
          code: "DIAL_CALL",
          title: `Open phone dialer for ${cleanNum}`,
          actionKind: "send_message",
          targetUrl: `tel:${cleanNum}`,
          deepLinkUrl: `tel:${cleanNum}`,
          status: "pending",
        },
      ],
      confirmationReply: buildLangText(lang, {
        en: `Dialer ready for **${cleanNum}**. Click **Confirm & Run** to open your phone dialer.`,
        hi: `**${cleanNum}** पर कॉल करने के लिए डायलर तैयार है। आगे बढ़ने के लिए **Confirm & Run** दबाएँ।`,
        hin: `**${cleanNum}** par call karne ke liye dialer ready hai — **Confirm & Run** par tap karo.`,
      }),
    };
  }

  // 7b. SMS Message
  const smsMatch =
    trimmed.match(
      /^(?:send\s+)?sms\s+(?:to\s+)?(\+?[0-9][0-9\s-]{5,18}[0-9])(?:\s+(?:saying|text|ko)\s+|\s*[:,-]?\s+)(.{1,180})$/i
    ) ??
    trimmed.match(
      /^(\+?[0-9][0-9\s-]{5,18}[0-9])\s+(?:ko|par|pe)\s+sms\s+(?:karo\s+|bhejo\s+)?["']?(.{1,180}?)["']?$/i
    ) ??
    trimmed.match(/^(?:send\s+)?sms\s+(?:to\s+)?(\+?[0-9][0-9\s-]{5,18}[0-9])$/i);
  if (smsMatch?.[1]) {
    const cleanNum = normalizeValidPhoneNumber(smsMatch[1]);
    if (!cleanNum) return null;
    const smsBody = (smsMatch[2] || "").trim().replace(/\s+(?:bhejo|karo)$/i, "").trim();
    const smsUrl = smsBody
      ? `sms:${cleanNum}?body=${encodeURIComponent(smsBody)}`
      : `sms:${cleanNum}`;
    return {
      isCommand: true,
      workflowId: createWorkflowId("sms"),
      appId: "sms",
      actionType: "send_sms",
      targetName: `SMS ${cleanNum}`,
      label: `Send SMS to ${cleanNum}`,
      phoneNumber: cleanNum,
      recipientName: cleanNum,
      recipientHandle: cleanNum,
      messageText: smsBody || undefined,
      deepLinkUrl: smsUrl,
      webUrl: smsUrl,
      requiresConfirmation: true,
      supportsWeb: true,
      supportsAndroidNative: true,
      executionStatus: "awaiting_confirmation",
      steps: [
        {
          id: "sms-prep",
          code: "PREPARE_MESSAGE",
          title: smsBody ? `Prepare SMS: "${smsBody}"` : `Prepare SMS to ${cleanNum}`,
          actionKind: "prepare_message",
          targetUrl: smsUrl,
          status: "pending",
        },
        {
          id: "sms-confirm",
          code: "CONFIRM",
          title: `Confirm SMS to ${cleanNum}`,
          actionKind: "confirm",
          requiresConfirmation: true,
          status: "awaiting_confirmation",
        },
        {
          id: "sms-send",
          code: "SEND_MESSAGE",
          title: "Open Messages app to send SMS",
          actionKind: "send_message",
          targetUrl: smsUrl,
          deepLinkUrl: smsUrl,
          status: "pending",
        },
      ],
      confirmationReply: buildLangText(lang, {
        en: `Prepared SMS to **${cleanNum}**${smsBody ? `: _"${smsBody}"_` : ""}. Click **Confirm & Run** to open your Messages app.`,
        hi: `**${cleanNum}** के लिए SMS तैयार है${smsBody ? `: _"${smsBody}"_` : ""}। आगे बढ़ने के लिए **Confirm & Run** दबाएँ।`,
        hin: `**${cleanNum}** ke liye SMS ready hai${smsBody ? `: _"${smsBody}"_` : ""}. Send karne ke liye **Confirm & Run** dabao.`,
      }),
    };
  }

  // 7c. Email / Gmail Compose
  const mailMatchEn = trimmed.match(
    /^(?:send\s+)?(?:e-?mail|mail)\s+(?:to\s+)?([^\s@]+@[^\s@]+\.[^\s@]+)(?:\s+(?:subject|sub)\s+["']?([^"'\n]{1,80}?)["']?)?(?:\s+(?:body|saying|message|text)\s+(.{1,180}))?$/i
  );
  const mailMatchHi = trimmed.match(
    /^([^\s@]+@[^\s@]+\.[^\s@]+)\s+(?:ko|par|pe)\s+(?:e-?mail|mail)\s+(?:karo|bhejo)(?:\s+(.{1,180}))?$/i
  );
  const emailAddr = (mailMatchEn?.[1] || mailMatchHi?.[1] || "").trim();
  if (emailAddr && isSafeEmailAddress(emailAddr)) {
    const subject = mailMatchEn?.[2]?.trim();
    const body = (mailMatchEn?.[3] || mailMatchHi?.[2] || "").trim() || undefined;
    const queryParts: string[] = [];
    if (subject) queryParts.push(`subject=${encodeURIComponent(subject)}`);
    if (body) queryParts.push(`body=${encodeURIComponent(body)}`);
    const mailUrl = `mailto:${emailAddr}${queryParts.length > 0 ? `?${queryParts.join("&")}` : ""}`;
    return {
      isCommand: true,
      workflowId: createWorkflowId("email"),
      appId: "gmail",
      actionType: "send_email",
      targetName: emailAddr,
      label: `Email ${emailAddr}`,
      recipientName: emailAddr,
      recipientHandle: emailAddr,
      subjectText: subject,
      messageText: body || subject,
      deepLinkUrl: mailUrl,
      webUrl: mailUrl,
      requiresConfirmation: true,
      supportsWeb: true,
      supportsAndroidNative: true,
      executionStatus: "awaiting_confirmation",
      steps: [
        {
          id: "mail-prep",
          code: "PREPARE_MESSAGE",
          title: `Prepare email draft to ${emailAddr}`,
          actionKind: "prepare_message",
          targetUrl: mailUrl,
          status: "pending",
        },
        {
          id: "mail-confirm",
          code: "CONFIRM",
          title: "Confirm recipient, subject, and body",
          actionKind: "confirm",
          requiresConfirmation: true,
          status: "awaiting_confirmation",
        },
        {
          id: "mail-send",
          code: "SEND_MESSAGE",
          title: "Open email composer",
          actionKind: "send_message",
          targetUrl: mailUrl,
          deepLinkUrl: mailUrl,
          status: "pending",
        },
      ],
      confirmationReply: buildLangText(lang, {
        en: `Prepared email draft to **${emailAddr}**. Click **Confirm & Run** to open your email client.`,
        hi: `**${emailAddr}** के लिए ईमेल ड्राफ्ट तैयार है। खोलने के लिए **Confirm & Run** दबाएँ।`,
        hin: `**${emailAddr}** ke liye email draft ready hai — **Confirm & Run** par click karo.`,
      }),
    };
  }

  // 8. WhatsApp Quick Message ("whatsapp par 9876543210 ko hello bhejo" or "whatsapp par Rahul ko hello bhejo")
  const waMatch =
    trimmed.match(
      /^whatsapp\s+(?:par|pe|on|to)\s+(\+?[0-9]{5,18})\s+(?:ko\s+)?(?:message\s+)?["']?(.{1,180}?)["']?\s*(?:bhejo|send(?:\s+karo)?)?$/i
    ) ??
    trimmed.match(
      /^send\s+whatsapp\s+(?:message\s+)?to\s+(\+?[0-9]{5,18})\s+(?:saying\s+|text\s+)?["']?(.{1,180})["']?$/i
    );
  if (waMatch?.[1] && waMatch?.[2]) {
    const validPhone = normalizeValidPhoneNumber(waMatch[1]);
    if (!validPhone) return null;
    const text = waMatch[2].trim();
    return buildMessagingWorkflow({
      appId: "whatsapp",
      lang,
      intentMode: "prepare_message",
      recipientRaw: validPhone,
      messageText: text,
    });
  }

  // WhatsApp with named recipient ("whatsapp par Rahul ko hello bhejo")
  const waNameMatch = trimmed.match(
    /^whatsapp\s+(?:par|pe|on|to)\s+([a-z][a-z\s]{1,28}?)\s+ko\s+(?:message\s+)?["']?(.{1,180}?)["']?\s*(?:bhejo|send(?:\s+karo)?)?$/i
  );
  if (waNameMatch?.[1] && waNameMatch?.[2]) {
    return buildMessagingWorkflow({
      appId: "whatsapp",
      lang,
      intentMode: "prepare_message",
      recipientRaw: waNameMatch[1].trim(),
      messageText: waNameMatch[2].trim(),
    });
  }

  // 9. Maps Navigation / Search
  const mapsMatch =
    trimmed.match(
      /^(?:google\s+)?maps?\s+(?:par|pe|mein|me|on)\s+(.{2,90}?)\s*(?:dikhao|search\s+karo|open\s+karo|kholo|find)?$/i
    ) ??
    trimmed.match(/^(?:navigate\s+to|directions\s+to|show\s+on\s+maps?)\s+(.{2,90})$/i);
  if (mapsMatch?.[1]) {
    const q = mapsMatch[1].trim();
    const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
    const geoUrl = `geo:0,0?q=${encodeURIComponent(q)}`;
    return {
      isCommand: true,
      workflowId: createWorkflowId("maps"),
      appId: "maps",
      actionType: "open_maps",
      targetName: "Google Maps",
      label: `Maps: ${q}`,
      packageName: "com.google.android.apps.maps",
      query: q,
      webUrl: mapsUrl,
      deepLinkUrl: geoUrl,
      requiresConfirmation: false,
      supportsWeb: true,
      supportsAndroidNative: true,
      steps: [
        {
          id: "maps-1",
          code: "OPEN_LOCATION",
          title: `Show "${q}" on Google Maps`,
          actionKind: "search_content",
          targetUrl: mapsUrl,
          deepLinkUrl: geoUrl,
          packageName: "com.google.android.apps.maps",
          status: "pending",
        },
      ],
      confirmationReply: buildLangText(lang, {
        en: `Opening **Google Maps** for **${q}**.`,
        hi: `**${q}** के लिए **Google Maps** खोला जा रहा है।`,
        hin: `**${q}** ke liye **Google Maps** open kar raha hoon.`,
      }),
    };
  }

  // 10. In-App Search / Play ("YouTube par lofi music chalao", "Instagram par @nasa open karo")
  const inAppSearch =
    trimmed.match(
      /^([a-z0-9\s._+-]{2,26}?)\s+(?:par|pe|mein|me)\s+(.{2,100}?)\s+(?:search|find|dikhao|chalao|play|kholo|open(?:\s+karo)?)$/i
    ) ??
    trimmed.match(
      /^(?:search|play|find)\s+(.{2,100}?)\s+(?:on|in)\s+([a-z0-9\s._+-]{2,26})$/i
    );
  if (inAppSearch) {
    const isFirstApp = /\b(par|pe|mein|me)\b/i.test(trimmed);
    const rawApp = (isFirstApp ? inAppSearch[1] : inAppSearch[2]).trim();
    const rawQuery = (isFirstApp ? inAppSearch[2] : inAppSearch[1]).trim();
    const app = resolveKnownMobileApp(rawApp);
    if (app && (app.searchUrlTemplate || app.profileUrlTemplate)) {
      const cleanHandle = rawQuery.replace(/^@/, "").replace(/\s+profile$/i, "").trim();
      const targetUrl =
        (app.id === "instagram" || app.id === "telegram") && app.profileUrlTemplate
          ? app.profileUrlTemplate.replace("{query}", encodeURIComponent(cleanHandle))
          : (app.searchUrlTemplate ?? app.webUrl).replace("{query}", encodeURIComponent(rawQuery));
      return {
        isCommand: true,
        workflowId: createWorkflowId(app.id),
        appId: app.id,
        actionType: "search_in_app",
        targetName: app.name,
        label: `Open ${app.name}: ${rawQuery}`,
        packageName: app.packageName,
        query: rawQuery,
        webUrl: targetUrl,
        deepLinkUrl: targetUrl,
        requiresConfirmation: false,
        supportsWeb: Boolean(targetUrl),
        supportsAndroidNative: true,
        steps: [
          {
            id: "search-1",
            code: "OPEN_APP",
            title: `Open ${app.name}`,
            actionKind: "open_app",
            targetUrl: app.webUrl,
            packageName: app.packageName,
            status: "pending",
          },
          {
            id: "search-2",
            code: "SEARCH_AND_OPEN",
            title: `Open "${rawQuery}" in ${app.name}`,
            actionKind: "search_content",
            targetUrl,
            deepLinkUrl: targetUrl,
            packageName: app.packageName,
            status: "pending",
          },
        ],
        confirmationReply: buildLangText(lang, {
          en: `Opening **${app.name}** for **${rawQuery}**.`,
          hi: `**${rawQuery}** के लिए **${app.name}** खोला जा रहा है।`,
          hin: `**${rawQuery}** ke liye **${app.name}** open kar raha hoon.`,
        }),
      };
    }
  }

  // 10b. Direct Safe Website URL Opening
  const urlOpenMatch =
    trimmed.match(/^(?:open|visit|launch|browse)\s+(\S+)$/i) ??
    trimmed.match(/^(\S+)\s+(?:open\s+kar(?:o|do)?|khol(?:o|do)?)$/i);
  if (urlOpenMatch?.[1]) {
    const candidateRaw = urlOpenMatch[1].trim();
    if (/^(javascript|data|vbscript|file|blob|about):/i.test(candidateRaw)) {
      return null;
    }
    const safeUrl = normalizeSafeWebsiteUrl(candidateRaw);
    if (safeUrl) {
      const hostname = new URL(safeUrl).hostname.replace(/^www\./i, "");
      return {
        isCommand: true,
        workflowId: createWorkflowId("web"),
        actionType: "open_app",
        targetName: hostname,
        label: `Open ${hostname}`,
        webUrl: safeUrl,
        deepLinkUrl: safeUrl,
        requiresConfirmation: false,
        supportsWeb: true,
        supportsAndroidNative: true,
        steps: [
          {
            id: "web-1",
            code: "OPEN_WEBSITE",
            title: `Open ${hostname}`,
            actionKind: "open_app",
            targetUrl: safeUrl,
            deepLinkUrl: safeUrl,
            status: "pending",
          },
        ],
        confirmationReply: buildLangText(lang, {
          en: `Opening **${hostname}** now.`,
          hi: `**${hostname}** अभी खोला जा रहा है।`,
          hin: `**${hostname}** abhi open kar raha hoon.`,
        }),
      };
    }
  }

  // 11. Generic App Launcher ("Instagram open karo.", "engarram open karo", "open YouTube")
  const cleanLauncherInput = trimmed.replace(/[.!?]+$/, "");
  const appOpenMatch =
    cleanLauncherInput.match(
      /^(?:please\s+|bhai\s+|bro\s+|yaar\s+|ab\s+|meri\s+)?(?:open|launch|start|run)\s+(?:the\s+|my\s+)?([a-z0-9][a-z0-9\s._+-]{1,30}?)(?:\s+(?:app|karo|kar|please))?$/i
    ) ??
    cleanLauncherInput.match(
      /^(?:please\s+|bhai\s+|bro\s+|yaar\s+|ab\s+)?([a-z0-9][a-z0-9\s._+-]{1,30}?)\s+(?:app\s+)?(?:open\s+kar(?:o|do|na)?|khol(?:o|do|na)?|chalu\s+kar(?:o|do)?|chalao|launch\s+kar(?:o|do)?)(?:\s+(?:please|bro|bhai|yaar))?$/i
    );

  if (appOpenMatch?.[1]) {
    const rawTarget = appOpenMatch[1]
      .replace(/\b(the|my|app|application|mobile|phone)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (rawTarget && !RESERVED_NON_APP_WORDS.has(rawTarget.toLowerCase())) {
      const known = resolveKnownMobileApp(rawTarget);
      if (known) {
        return {
          isCommand: true,
          workflowId: createWorkflowId(known.id),
          appId: known.id,
          actionType: "open_app",
          targetName: known.name,
          label: `Open ${known.name}`,
          packageName: known.packageName,
          webUrl: known.webUrl || undefined,
          deepLinkUrl: known.webUrl || undefined,
          requiresConfirmation: false,
          supportsWeb: Boolean(known.webUrl),
          supportsAndroidNative: true,
          steps: [
            {
              id: `${known.id}-1`,
              code: "OPEN_APP",
              title: `Open ${known.name}`,
              actionKind: "open_app",
              targetUrl: known.webUrl || undefined,
              deepLinkUrl: known.webUrl || undefined,
              packageName: known.packageName,
              status: "pending",
            },
          ],
          confirmationReply: buildLangText(lang, {
            en: `Launching **${known.name}** now.${known.webUrl ? " If your browser blocks auto-open, click the launch button below." : ""}`,
            hi: `**${known.name}** अभी खोला जा रहा है।${known.webUrl ? " यदि ब्राउज़र पॉपअप रोके, तो नीचे दिए बटन पर क्लिक करें।" : ""}`,
            hin: `**${known.name}** abhi open kar raha hoon!${known.webUrl ? " Agar browser popup block kare toh neeche button par click karo." : ""}`,
          }),
        };
      }

      const isSingleOrTwoWordName =
        rawTarget.split(/\s+/).length <= 3 && /^[a-z0-9\s._+-]{2,28}$/i.test(rawTarget);
      if (isSingleOrTwoWordName) {
        const displayName = rawTarget
          .split(/\s+/)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(" ");
        return {
          isCommand: true,
          workflowId: createWorkflowId("app"),
          actionType: "open_app",
          targetName: displayName,
          label: `Open ${displayName} (Android App)`,
          requiresConfirmation: false,
          supportsWeb: false,
          supportsAndroidNative: true,
          steps: [
            {
              id: "app-1",
              code: "OPEN_APP",
              title: `Launch ${displayName} (Android App)`,
              actionKind: "open_app",
              status: "pending",
            },
          ],
          confirmationReply: buildLangText(lang, {
            en: `Attempting to launch installed app **${displayName}** via Android Companion. (Browser-only tabs cannot launch unknown native mobile apps directly.)`,
            hi: `Android Companion के ज़रिए इंस्टॉल ऐप **${displayName}** खोलने का प्रयास किया जा रहा है।`,
            hin: `Android Companion ke through installed app **${displayName}** open karne ki koshish kar raha hoon. (Normal browser bina APK ke phone apps launch nahi kar sakta.)`,
          }),
        };
      }
    }
  }

  return null;
}
