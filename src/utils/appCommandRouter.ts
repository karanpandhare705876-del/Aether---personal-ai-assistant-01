import type {
  ActivePage,
  AnimationSettingsState,
  ChatbotWorkspaceTab,
} from "../types/aether";
import type { SelfEngineMode } from "./selfEngineMode";
import type {
  HologramAnimationStyle,
  HologramPresetId,
  HologramTarget,
} from "./hologramTheme";
import {
  type AerisCommandType,
  classifyVoiceCommand,
  normalizeVoiceTranscript,
} from "./aerisVoiceCommands";

export type CommandLang = "hi" | "hinglish" | "en";

export type AnimationEffectKey = keyof AnimationSettingsState["effects"];

export type DeveloperApiPermissionId =
  | "chat"
  | "reasoning"
  | "knowledge_search"
  | "memory_access"
  | "image_generate"
  | "voice_tts"
  | "web_search"
  | "three_d_generate"
  | "file_access";

export const ALL_API_PERMISSION_IDS: readonly DeveloperApiPermissionId[] = [
  "chat",
  "reasoning",
  "knowledge_search",
  "web_search",
  "memory_access",
  "image_generate",
  "voice_tts",
  "three_d_generate",
  "file_access",
];

export type ContextControlTarget =
  | "chatbot_display_size"
  | "chatbot_opacity"
  | "display_scale"
  | "hologram_brightness"
  | "voice_volume"
  | "voice_speed"
  | "voice_pitch"
  | "web_search"
  | "deep_thinking"
  | "hologram_visibility"
  | "sidebar"
  | "fullscreen"
  | "notifications"
  | "memory"
  | "auto_speak"
  | "streaming_tts"
  | "muted"
  | "particles"
  | "orbitalRings"
  | "lightningWaves"
  | "energyWings"
  | "scanSweep"
  | "facialExpressions";

export interface AppControlContext {
  activePage?: ActivePage;
  activeTab?: ChatbotWorkspaceTab;
  lastControl?: ContextControlTarget;
  lastApiKeyId?: string;
  lastApiKeyName?: string;
  lastApiPermissions?: DeveloperApiPermissionId[];
  lastActionLabel?: string;
}

export type AppCommand =
  // Navigation (ONLY when the user explicitly requests changing screens)
  | { type: "navigate"; target: ActivePage; tab?: ChatbotWorkspaceTab }
  | { type: "open_core" }
  | { type: "open_hologram" }
  | { type: "open_settings" }
  | { type: "close_settings" }
  | { type: "open_voice_studio" }
  | { type: "open_short_chatbot" }
  | { type: "open_full_chatbot" }
  | { type: "close_chatbot" }
  | { type: "new_chat" }
  | { type: "set_sidebar"; open: boolean }
  // Display, Chatbot Visibility & Hologram Appearance (background, keeps chatbot open)
  | { type: "set_theme"; theme: "dark" | "light" | "toggle" }
  | {
      type: "display_scale";
      mode: "increase" | "decrease" | "set" | "reset";
      value?: number;
    }
  | {
      type: "hologram_brightness";
      mode: "increase" | "decrease" | "set" | "reset";
      value?: number;
    }
  | { type: "hologram_visibility"; visible: boolean | "toggle" }
  | {
      type: "chatbot_visibility";
      mode: "full" | "less" | "more" | "compact" | "normal";
    }
  | {
      type: "chatbot_display_size";
      mode: "increase" | "decrease" | "set" | "reset";
      value?: number;
    }
  | {
      type: "chatbot_opacity";
      mode: "increase" | "decrease" | "set" | "reset";
      value?: number;
    }
  | { type: "set_fullscreen"; enabled: boolean | "toggle" }
  // 3D Animation & Spatial Control
  | { type: "set_animation_quality"; quality: AnimationSettingsState["quality"] }
  | { type: "set_animation_effect"; effect: AnimationEffectKey; enabled: boolean }
  | { type: "set_auto_adapt_mobile"; enabled: boolean }
  | { type: "spatial_command"; command: AerisCommandType }
  | {
      type: "set_hologram_theme";
      target: HologramTarget;
      preset: HologramPresetId;
      customColor?: string;
      animationStyle?: HologramAnimationStyle;
      durationMinutes?: number | null;
    }
  | {
      type: "set_hologram_animation";
      target: HologramTarget;
      action:
        | "start"
        | "pause"
        | "stop"
        | "reset"
        | "restore"
        | "cycle_on"
        | "cycle_off"
        | "style"
        | "speed"
        | "intensity"
        | "particle_speed"
        | "normal";
      style?: HologramAnimationStyle;
      mode?: "increase" | "decrease" | "set" | "reset";
      value?: number;
      durationMinutes?: number | null;
    }
  // Voice & Audio (preserves single Universal AI Voice / Sulafat)
  | { type: "set_muted"; muted: boolean }
  | { type: "set_auto_speak"; enabled: boolean }
  | { type: "set_streaming_tts"; enabled: boolean }
  | { type: "set_barge_in"; enabled: boolean }
  | { type: "set_echo_cancellation"; enabled: boolean }
  | { type: "set_noise_suppression"; enabled: boolean }
  | { type: "set_voice_emotion"; emotion: "adaptive" | "warm" | "calm" | "confident" | "cheerful" | "serious" }
  | {
      type: "voice_speed";
      mode: "increase" | "decrease" | "set" | "reset";
      value?: number;
    }
  | {
      type: "voice_pitch";
      mode: "increase" | "decrease" | "set" | "reset";
      value?: number;
    }
  | {
      type: "voice_volume";
      mode: "increase" | "decrease" | "set" | "reset";
      value?: number;
    }
  | { type: "set_voice_language"; language: string }
  | { type: "set_voice_provider"; provider: "auto" | "gemini-tts" | "browser-speech" }
  | { type: "interrupt_speech" }
  // AI, Model Selection, Notifications, Memory & Platform Status (background)
  | { type: "set_engine_mode"; mode: SelfEngineMode }
  | { type: "set_web_search"; enabled: boolean }
  | { type: "set_deep_thinking"; enabled: boolean }
  | { type: "set_comm_mode"; mode: "text" | "voice" | "text_voice" }
  | { type: "set_mic_mode"; mode: "push_to_talk" | "continuous" | "disabled" }
  | { type: "set_paused"; paused: boolean }
  | { type: "set_notifications"; enabled: boolean }
  | { type: "check_notifications" }
  | { type: "set_memory_enabled"; enabled: boolean }
  | {
      type: "select_ai_model";
      mode: "auto" | "fast" | "balanced" | "quality" | "provider";
      provider?: string;
      model?: string;
    }
  | { type: "check_downloads" }
  | { type: "check_platform_status" }
  | { type: "list_capabilities" }
  | { type: "open_download_center" }
  // Live Developer API Key & Permission Control (background, verified against backend!)
  | {
      type: "api_create_key";
      name?: string;
      permissions: DeveloperApiPermissionId[];
      rateLimitPerMinute?: number;
      expiryPreset?: "7d" | "30d" | "90d" | "1y" | "never";
      copyFormat?: boolean;
    }
  | { type: "api_list_keys" }
  | {
      type: "api_update_permissions";
      targetQuery?: string;
      mode: "add" | "remove" | "set";
      permissions: DeveloperApiPermissionId[];
      fullAccess?: boolean;
      requiresConfirmation?: boolean;
      confirmPrompt?: string;
    }
  | {
      type: "api_toggle_key";
      targetQuery?: string;
      enabled: boolean;
    }
  | {
      type: "api_set_rate_limit";
      targetQuery?: string;
      rateLimitPerMinute: number;
    }
  | {
      type: "api_regenerate_key";
      targetQuery?: string;
      requiresConfirmation: true;
      confirmPrompt: string;
    }
  | {
      type: "api_revoke_key";
      targetQuery?: string;
      requiresConfirmation: true;
      confirmPrompt: string;
    }
  // Destructive / Security-Sensitive / External (require explicit confirmation!)
  | { type: "clear_all_chats"; requiresConfirmation: true; confirmPrompt: string }
  | { type: "clear_tasks"; requiresConfirmation: true; confirmPrompt: string }
  | { type: "clear_notifications"; requiresConfirmation: true; confirmPrompt: string }
  | { type: "reset_voice_settings"; requiresConfirmation: true; confirmPrompt: string }
  | { type: "reset_display_settings"; requiresConfirmation: true; confirmPrompt: string }
  | { type: "reset_all_settings"; requiresConfirmation: true; confirmPrompt: string }
  | { type: "sign_out"; requiresConfirmation: true; confirmPrompt: string }
  | { type: "clear_cloud_backup"; requiresConfirmation: true; confirmPrompt: string }
  | {
      type: "external_action_blocked";
      requiresConfirmation: true;
      actionLabel: string;
      confirmPrompt: string;
    };

export type AppCommandRouteResult =
  | {
      kind: "command";
      command: AppCommand;
      lang: CommandLang;
      requiresConfirmation: boolean;
      confirmPrompt?: string;
    }
  | {
      kind: "clarify";
      lang: CommandLang;
      question: string;
    }
  | {
      kind: "none";
      lang: CommandLang;
    };

export interface AppCommandExecutionResult {
  ok: boolean;
  status: "executed" | "failed" | "unsupported";
  message: string;
  actionLabel?: string;
  verified?: boolean;
  contextUpdate?: Partial<AppControlContext>;
}

const DEVANAGARI_RE = /[\u0900-\u097F]/;

const HINGLISH_HINT_RE =
  /\b(karo|kardo|kar\s+do|kholo|khol\s+do|band|chalu|dikhao|chhupao|chupao|badhao|badha\s+do|kam|ghatao|bada|chhota|wapas|jao|hatao|lagao|rakho|bhejo|saare|sabhi|sab|mein|ko|ki|ka|ke|par|pe|mera|meri|apna|nahi|haan|hai|ho|ruko|bolo|sunao|chup|dikhana|karna|chahiye|banao|bana|naya|purani|mujhe|de|dedo|do|sida|seedha|format|iska|isko|iski|usko|uska|jisme)\b/i;

export function detectCommandLanguage(text: string): CommandLang {
  if (DEVANAGARI_RE.test(text)) return "hi";
  if (HINGLISH_HINT_RE.test(text)) return "hinglish";
  return "en";
}

/**
 * Recognizes when the user explicitly addresses AETHER or AERIS (including common
 * voice-transcription spelling variants) so the matching identity & hologram activate
 * while keeping one shared Central Intelligence Core.
 */
export function detectAddressedCompanion(
  rawText: string
): "aether" | "aeris" | null {
  const { cleaned } = normalizeVoiceTranscript(rawText);
  const lower = cleaned.trim().toLowerCase();
  if (!lower) return null;
  if (
    /^(?:hey\s+|hi\s+|hello\s+|ok\s+|okay\s+|open\s+|switch\s+to\s+|call\s+)?aeris\b/.test(
      lower
    ) ||
    /(?:^|\s)एरिस(?:\s|,|$|।)/.test(cleaned)
  ) {
    return "aeris";
  }
  if (
    /^(?:hey\s+|hi\s+|hello\s+|ok\s+|okay\s+|open\s+|switch\s+to\s+|call\s+)?aether\b/.test(
      lower
    ) ||
    /(?:^|\s)(?:एथर|ईथर)(?:\s|,|$|।)/.test(cleaned)
  ) {
    return "aether";
  }
  return null;
}

function localized(
  lang: CommandLang,
  en: string,
  hinglish: string,
  hi: string
): string {
  if (lang === "hi") return hi;
  if (lang === "hinglish") return hinglish;
  return en;
}

/** Detect simple confirmation replies to a pending destructive/external command. */
export function parseConfirmationReply(
  rawText: string
): "confirm" | "cancel" | null {
  const clean = rawText
    .trim()
    .toLowerCase()
    .replace(/[.!?,।]+$/g, "")
    .trim();
  if (!clean || clean.split(/\s+/).length > 4) return null;
  if (
    /^(yes|yep|yeah|confirm|confirmed|proceed|ok|okay|do it|go ahead|sure|haan|ha|han|haanji|ha ji|ji haan|theek hai|thik hai|kar do|kardo|haan kar do|हां|हाँ|जी हां|ठीक है|कर दो|कन्फर्म)$/i.test(
      clean
    )
  ) {
    return "confirm";
  }
  if (
    /^(no|nope|cancel|stop|abort|nevermind|never mind|dont|don't|mat karo|nahi|nahin|na|rehne do|chhodo|नहीं|ना|मत करो|रद्द करो|कैंसल)$/i.test(
      clean
    )
  ) {
    return "cancel";
  }
  return null;
}

function isInformationalQuestion(lower: string, raw: string): boolean {
  const hasExplicitActionVerb =
    /\b(open|launch|close|hide|show|enable|disable|allow|grant|permit|give|revoke|regenerate|rotate|turn\s+on|turn\s+off|switch|set|make|create|generate|list|check|increase|decrease|raise|lower|boost|dim|brighten|reset|clear|delete|remove|mute|unmute|stop|pause|resume|go\s+(?:to|back)|navigate|toggle|change|kholo|khol\s+do|band\s+karo|chalu\s+karo|chupao|chhupao|dikhao|badhao|badha\s+do|kam\s+karo|ghatao|lagao|wapas\s+jao|hatao|delete\s+karo|clear\s+karo|reset\s+karo|bhejo|ruko|banao|bana|de\s+do|dedo)\b/i.test(
      lower
    ) ||
    /(खोलो|खोल दो|बंद करो|चालू करो|छुपाओ|दिखाओ|बढ़ाओ|कम करो|घटाओ|वापस जाओ|हटाओ|डिलीट करो|क्लियर करो|रीसेट करो|रोको|म्यूट करो|अनम्यूट करो|बनाओ|बना दो|दे दो)/.test(
      raw
    );
  // Explicit action verbs win over accidental question marks; otherwise pure questions go to chat AI.
  if (hasExplicitActionVerb) {
    if (
      /^(what|why|how|when|where|who|which|can you explain|explain|tell me about|batao|bataiye|samjhao|kya hai|kaise|kyu|kyun)\b/i.test(
        lower
      ) ||
      /(क्या है|कैसे काम|कैसे करें|क्यों|समझाओ|के बारे में बताओ)/.test(raw)
    ) {
      return true;
    }
    return false;
  }
  return (
    raw.includes("?") ||
    /\b(what|why|how|when|where|who|which|explain|meaning|difference|compare|kya|kaise|kyu|kyun|batao|samjhao)\b/i.test(
      lower
    ) ||
    /(क्या|कैसे|क्यों|कब|कहाँ|बताओ|समझाओ)/.test(raw)
  );
}

function extractPercentOrNumber(lower: string): number | undefined {
  const pct = lower.match(/(\d+(?:\.\d+)?)\s*(%|percent|pratishat|प्रतिशत)/i);
  if (pct) return Number(pct[1]);
  const num = lower.match(/\b(\d+(?:\.\d+)?)\b/);
  if (num) return Number(num[1]);
  return undefined;
}

function detectIncrease(text: string): boolean {
  return (
    /\b(increase|raise|up|higher|more|boost|brighten|brighter|bigger|larger|enlarge|zoom\s+in|plus|badhao|badha\s+do|bada|badao|zyada|jyada|tez|tezi|unche|uncha)\b/i.test(
      text
    ) || /(बढ़ाओ|बढ़ा दो|बड़ा|ज़्यादा|ज्यादा|तेज़|तेज|ऊंचा)/.test(text)
  );
}

function detectDecrease(text: string): boolean {
  return (
    /\b(decrease|lower|down|less|reduce|dim|dimmer|darker|smaller|shrink|zoom\s+out|minus|kam\s+karo|kam\s+kar\s+do|ghatao|ghata\s+do|chhota|chota|dheere|dhime|halka|slow)\b/i.test(
      text
    ) || /(कम करो|कम कर दो|घटाओ|घटा दो|छोटा|धीमा|धीमे|हल्का)/.test(text)
  );
}

function detectReset(text: string): boolean {
  return /\b(reset|default|normal|original|standard|restore)\b/i.test(text) || /(रीसेट|डिफ़ॉल्ट|सामान्य|नॉर्मल)/.test(text);
}

function detectTurnOn(text: string): boolean {
  return (
    /\b(enable|allow|grant|permit|turn\s+on|switch\s+on|activate|start|on\s+karo|on\s+kar\s+do|chalu|lagao|shuru|unhide|add|give)\b/i.test(
      text
    ) || /\bon\b/i.test(text) || /(ऑन करो|चालू करो|सक्रिय करो|लगाओ|शुरू करो|अनुमति दो|दो)/.test(text)
  );
}

function detectTurnOff(text: string): boolean {
  return (
    /\b(disable|remove|revoke|block|deny|disallow|turn\s+off|switch\s+off|deactivate|stop|off\s+karo|off\s+kar\s+do|band\s+karo|band\s+kar\s+do|hatao|hata\s+do)\b/i.test(
      text
    ) || /\boff\b/i.test(text) || /(ऑफ करो|ऑफ़ करो|बंद करो|हटाओ|हटा दो|रोको)/.test(text)
  );
}

function commandResult(
  command: AppCommand,
  lang: CommandLang
): AppCommandRouteResult {
  const requiresConfirmation =
    "requiresConfirmation" in command && command.requiresConfirmation === true;
  const confirmPrompt =
    "confirmPrompt" in command ? command.confirmPrompt : undefined;
  return {
    kind: "command",
    command,
    lang,
    requiresConfirmation,
    confirmPrompt,
  };
}

function extractBrightnessOrScaleMode(
  lower: string,
  raw: string
): { mode: "increase" | "decrease" | "set" | "reset"; value?: number } | null {
  if (detectReset(raw)) return { mode: "reset" };
  const num = extractPercentOrNumber(lower);
  if (num !== undefined && !detectIncrease(raw) && !detectDecrease(raw)) {
    return { mode: "set", value: num };
  }
  if (detectIncrease(raw)) return { mode: "increase", value: num };
  if (detectDecrease(raw)) return { mode: "decrease", value: num };
  return null;
}

const API_PERMISSION_PATTERNS: ReadonlyArray<[RegExp, DeveloperApiPermissionId]> = [
  [/\b(image\s*gen(?:eration|erate)?|image_generate|images?|photo|picture|tasveer)\b/i, "image_generate"],
  [/\b(3d\s*gen(?:eration|erate)?|three_d_generate|3d\s*model|3d)\b/i, "three_d_generate"],
  [/\b(voice\s*(?:gen(?:eration|erate)?|tts|output|synthesis)?|voice_tts|tts|speech|audio|sulafat)\b/i, "voice_tts"],
  [/\b(web\s*search|web_search|internet\s*search|live\s*search)\b/i, "web_search"],
  [/\b(knowledge\s*search|knowledge_search|knowledge\s*base|rag|kb)\b/i, "knowledge_search"],
  [/\b(memory\s*access|memory_access|memory)\b/i, "memory_access"],
  [/\b(file\s*access|file_access|files?|storage)\b/i, "file_access"],
  [/\b(reasoning|deep\s*thinking|reason)\b/i, "reasoning"],
  [/\b(chat|ai\s*responses?|conversation)\b/i, "chat"],
];

function extractApiPermissionsFromText(lower: string): DeveloperApiPermissionId[] {
  const found = new Set<DeveloperApiPermissionId>();
  for (const [rx, perm] of API_PERMISSION_PATTERNS) {
    if (rx.test(lower)) found.add(perm);
  }
  // Generic bare "search permission" maps to web_search + knowledge_search when neither specific one matched
  if (
    !found.has("web_search") &&
    !found.has("knowledge_search") &&
    /\bsearch(?:\s+permission)?\b/i.test(lower)
  ) {
    found.add("web_search");
    found.add("knowledge_search");
  }
  return [...found];
}

function extractQuotedOrNamedApi(raw: string): string | undefined {
  const quoted = raw.match(/["'“”]([^"'“”]{1,60})["'“”]/);
  if (quoted) return quoted[1].trim();
  const named = raw.match(
    /\b(?:named|called|name|naam|for\s+key|for\s+api)\s+([A-Za-z0-9][A-Za-z0-9 _-]{0,40}?)(?=\s+(?:with|having|permission|permissions|jisme|mein|ke|ki|and|aur|copy|expiry|expires|limit|rate|to|allow|enable|disable|remove|$)|$)/i
  );
  if (named) {
    const candidate = named[1].trim();
    if (
      !/^(this|that|it|the|my|a|an|api|key|this\s+api|that\s+api|mera|meri)$/i.test(
        candidate
      )
    ) {
      return candidate;
    }
  }
  const keyId = raw.match(/\b(akey_[a-f0-9]{6,})\b/i);
  if (keyId) return keyId[1];
  return undefined;
}

function extractExpiryPreset(
  lower: string
): "7d" | "30d" | "90d" | "1y" | "never" | undefined {
  if (/\b(never\s+expir|no\s+expir|lifetime|permanent)\b/i.test(lower)) return "never";
  if (/\b(7\s*d|7\s*days?|1\s*week|one\s*week)\b/i.test(lower)) return "7d";
  if (/\b(30\s*d|30\s*days?|1\s*month|one\s*month)\b/i.test(lower)) return "30d";
  if (/\b(90\s*d|90\s*days?|3\s*months?)\b/i.test(lower)) return "90d";
  if (/\b(1\s*y|1\s*year|one\s*year|365\s*days?)\b/i.test(lower)) return "1y";
  return undefined;
}

function extractRateLimit(lower: string): number | undefined {
  const m = lower.match(/\b(\d{1,3})\s*(?:req(?:uests?)?(?:\s*\/\s*|\s+per\s+)(?:min(?:ute)?|m)|rpm)\b/i);
  if (m) return Math.min(300, Math.max(5, Number(m[1])));
  return undefined;
}

function buildContextToggleCommand(
  target: ContextControlTarget,
  enabled: boolean
): AppCommand | null {
  switch (target) {
    case "web_search":
      return { type: "set_web_search", enabled };
    case "deep_thinking":
      return { type: "set_deep_thinking", enabled };
    case "hologram_visibility":
      return { type: "hologram_visibility", visible: enabled };
    case "sidebar":
      return { type: "set_sidebar", open: enabled };
    case "fullscreen":
      return { type: "set_fullscreen", enabled };
    case "notifications":
      return { type: "set_notifications", enabled };
    case "memory":
      return { type: "set_memory_enabled", enabled };
    case "auto_speak":
      return { type: "set_auto_speak", enabled };
    case "streaming_tts":
      return { type: "set_streaming_tts", enabled };
    case "muted":
      return { type: "set_muted", muted: !enabled };
    case "particles":
    case "orbitalRings":
    case "lightningWaves":
    case "energyWings":
    case "scanSweep":
    case "facialExpressions":
      return { type: "set_animation_effect", effect: target, enabled };
    default:
      return null;
  }
}

function buildContextAdjustCommand(
  target: ContextControlTarget,
  mode: "increase" | "decrease" | "reset"
): AppCommand | null {
  switch (target) {
    case "chatbot_display_size":
      return { type: "chatbot_display_size", mode };
    case "chatbot_opacity":
      return { type: "chatbot_opacity", mode };
    case "display_scale":
      return { type: "display_scale", mode };
    case "hologram_brightness":
      return { type: "hologram_brightness", mode };
    case "voice_volume":
      return { type: "voice_volume", mode };
    case "voice_speed":
      return { type: "voice_speed", mode };
    case "voice_pitch":
      return { type: "voice_pitch", mode };
    default:
      return null;
  }
}

/**
 * Centralized natural-language app command router (Hindi, English, Hinglish).
 * Supports background app control without leaving the chatbot, live API key creation
 * & permission management, and contextual follow-ups ("this API", "make it bigger", etc.).
 */
export function routeAppCommand(
  rawText: string,
  context?: AppControlContext
): AppCommandRouteResult {
  const trimmed = rawText.trim();
  const lang = detectCommandLanguage(trimmed);
  if (!trimmed) return { kind: "none", lang };

  const { cleaned } = normalizeVoiceTranscript(trimmed);
  const lower = cleaned.toLowerCase().replace(/[.!?,।]+$/g, "").trim();

  // Never hijack informational questions or long paragraphs into accidental app actions
  if (cleaned.split(/\s+/).length > 28) return { kind: "none", lang };
  if (isInformationalQuestion(lower, cleaned)) return { kind: "none", lang };

  // ── 0. Developer API Key Creation, Listing & Permission Control (Background, Verified!) ──
  const mentionsApiKeyWord =
    /\b(api\s*keys?|api\s*kiy|aether\s*api|developer\s*api|dev\s*key|api\s*token|api\s*credential)\b/i.test(
      lower
    ) || /(एपीआई\s*की|API\s*की)/.test(cleaned);
  const mentionsApiRef =
    /\b(this\s+api|that\s+api|the\s+api|is\s+api|us\s+api|my\s+api|current\s+api|last\s+api|selected\s+api|api)\b/i.test(
      lower
    ) || /(इस\s*एपीआई|उस\s*एपीआई|एपीआई)/.test(cleaned);
  const mentionsPermissionWord =
    /\b(permission|permissions|access|scope|scopes|anumati|allow|grant|permit|revoke|disable|remove|enable)\b/i.test(
      lower
    ) || /(परमिशन|अनुमति|एक्सेस)/.test(cleaned);

  // Create API key ("api key create karo or mujhe copy format me do")
  if (
    mentionsApiKeyWord &&
    (/\b(create|generate|make|new|issue|banao|bana|banado|bana\s+do|nikalo|chahiye)\b/i.test(
      lower
    ) ||
      /(बनाओ|बना दो|नई|नया|जनरेट|चाहिए)/.test(cleaned)) &&
    !/\b(revoke|delete|disable|enable|regenerate|rotate|remove)\b/i.test(lower)
  ) {
    const requestedPerms = extractApiPermissionsFromText(lower);
    const hasExplicitFull = /\bfull\s+access\b/i.test(lower);
    const perms: DeveloperApiPermissionId[] = hasExplicitFull
      ? ["chat", "reasoning", "knowledge_search", "web_search", "image_generate", "voice_tts"]
      : requestedPerms.length > 0
      ? requestedPerms
      : ["chat"];
    const name = extractQuotedOrNamedApi(cleaned);
    const copyFormat =
      /\b(copy|format|clipboard|sida|seedha|direct|text|code)\b/i.test(lower) ||
      /(कॉपी|सीधा)/.test(cleaned);
    return commandResult(
      {
        type: "api_create_key",
        name,
        permissions: perms,
        rateLimitPerMinute: extractRateLimit(lower),
        expiryPreset: extractExpiryPreset(lower),
        copyFormat,
      },
      lang
    );
  }

  // List API keys
  if (
    (mentionsApiKeyWord || /\b(my\s+apis|all\s+apis|api\s+list)\b/i.test(lower)) &&
    (/\b(list|show|view|check|see|dikhao|batao|dekhna)\b/i.test(lower) ||
      /(दिखाओ|लिस्ट|बताओ|देखो)/.test(cleaned)) &&
    !/\b(create|new|make|banao|revoke|delete|regenerate|enable|disable|permission)\b/i.test(
      lower
    )
  ) {
    return commandResult({ type: "api_list_keys" }, lang);
  }

  // Revoke API key (ALWAYS confirm!)
  if (
    (mentionsApiKeyWord || mentionsApiRef) &&
    (/\b(revoke|delete|remove\s+api|destroy)\b/i.test(lower) ||
      /(रिवोक|डिलीट)/.test(cleaned)) &&
    !/\b(permission|permissions|image|voice|search|chat|memory|file|3d|reasoning)\b/i.test(
      lower
    )
  ) {
    const targetQuery = extractQuotedOrNamedApi(cleaned);
    return commandResult(
      {
        type: "api_revoke_key",
        targetQuery,
        requiresConfirmation: true,
        confirmPrompt: localized(
          lang,
          `Permanently revoke ${targetQuery ? `API key "${targetQuery}"` : "the selected API key"}? This cannot be undone.`,
          `Kya ${targetQuery ? `"${targetQuery}"` : "selected"} API key permanently revoke kar doon? Ye wapas active nahi hogi.`,
          `क्या ${targetQuery ? `"${targetQuery}"` : "चुनी गई"} API की को स्थायी रूप से रिवोक कर दूँ? इसे वापस चालू नहीं किया जा सकता।`
        ),
      },
      lang
    );
  }

  // Regenerate / rotate API key (ALWAYS confirm!)
  if (
    (mentionsApiKeyWord || mentionsApiRef) &&
    /\b(regenerate|rotate|reset\s+key|new\s+secret)\b/i.test(lower)
  ) {
    const targetQuery = extractQuotedOrNamedApi(cleaned);
    return commandResult(
      {
        type: "api_regenerate_key",
        targetQuery,
        requiresConfirmation: true,
        confirmPrompt: localized(
          lang,
          `Regenerate ${targetQuery ? `API key "${targetQuery}"` : "the selected API key"}? The old key will stop working immediately.`,
          `Kya ${targetQuery ? `"${targetQuery}"` : "selected"} API key regenerate kar doon? Purani key turant band ho jayegi.`,
          `क्या ${targetQuery ? `"${targetQuery}"` : "चुनी गई"} API की रीजनरेट कर दूँ? पुरानी की तुरंत काम करना बंद कर देगी।`
        ),
      },
      lang
    );
  }

  // Update API rate limit
  if ((mentionsApiKeyWord || mentionsApiRef) && /\b(rate\s*limit|rpm|requests?\s+per\s+min)\b/i.test(lower)) {
    const rpm = extractRateLimit(lower) ?? extractPercentOrNumber(lower);
    if (rpm && rpm >= 5 && rpm <= 300) {
      return commandResult(
        {
          type: "api_set_rate_limit",
          targetQuery: extractQuotedOrNamedApi(cleaned),
          rateLimitPerMinute: Math.round(rpm),
        },
        lang
      );
    }
  }

  // Enable / disable API key itself (not a permission)
  if (
    (mentionsApiKeyWord || /\b(this\s+api|that\s+api|my\s+api)\b/i.test(lower)) &&
    !mentionsPermissionWord &&
    /\b(enable|disable|turn\s+on|turn\s+off|pause|resume|activate|deactivate|band|chalu)\b/i.test(
      lower
    ) &&
    extractApiPermissionsFromText(lower).length === 0
  ) {
    const off = detectTurnOff(cleaned) || /\bpause\b/i.test(lower);
    return commandResult(
      {
        type: "api_toggle_key",
        targetQuery: extractQuotedOrNamedApi(cleaned),
        enabled: !off,
      },
      lang
    );
  }

  // API Permission updates:
  // Examples:
  // - "Give this API permission to generate one image."
  // - "Give this API chat permission."
  // - "Remove image permission from this API."
  // - "Give this API full access."
  // - "Allow voice generation."
  // - "Disable search permission."
  const explicitPermPhrases =
    /\b(full\s+access|image\s+permission|chat\s+permission|voice\s+(?:generation|permission|tts)|search\s+permission|web\s+search\s+permission|knowledge\s+search\s+permission|memory\s+(?:permission|access)|file\s+(?:permission|access)|3d\s+(?:permission|generation)|reasoning\s+permission|generate\s+(?:an?|one)\s+image|that\s+permission)\b/i.test(
      lower
    );

  if (
    explicitPermPhrases ||
    ((mentionsApiRef || mentionsApiKeyWord) &&
      mentionsPermissionWord &&
      !/\b(web\s*search\s+(?:on|off)|turn\s+(?:on|off)\s+web\s*search)\b/i.test(lower))
  ) {
    const targetQuery = extractQuotedOrNamedApi(cleaned);
    const isFullAccess = /\bfull\s+access\b/i.test(lower);
    const isRemove =
      /\b(remove|revoke|disable|deny|block|disallow|turn\s+off|take\s+away|hatao|hata\s+do|band)\b/i.test(
        lower
      ) || /(हटाओ|हटा दो|बंद करो)/.test(cleaned);
    const isAdd =
      !isRemove &&
      (/\b(give|allow|grant|permit|enable|add|turn\s+on|de\s+do|dedo|chalu|do)\b/i.test(
        lower
      ) ||
        /(दो|दे दो|अनुमति|चालू)/.test(cleaned));

    if (isFullAccess) {
      return commandResult(
        {
          type: "api_update_permissions",
          targetQuery,
          mode: "set",
          permissions: [...ALL_API_PERMISSION_IDS],
          fullAccess: true,
          requiresConfirmation: true,
          confirmPrompt: localized(
            lang,
            `Grant FULL ACCESS (all 9 permissions including memory & file access) to ${targetQuery ? `"${targetQuery}"` : "the selected API key"}?`,
            `Kya ${targetQuery ? `"${targetQuery}"` : "selected API key"} ko FULL ACCESS (saari 9 permissions, memory aur file access sahit) de doon?`,
            `क्या ${targetQuery ? `"${targetQuery}"` : "चुनी गई API की"} को FULL ACCESS (मेमोरी और फ़ाइल एक्सेस सहित सभी 9 अनुमतियाँ) दे दूँ?`
          ),
        },
        lang
      );
    }

    let perms = extractApiPermissionsFromText(lower);
    if (
      perms.length === 0 &&
      /\b(that\s+permission|this\s+permission|same\s+permission)\b/i.test(lower) &&
      context?.lastApiPermissions?.length
    ) {
      perms = [...context.lastApiPermissions];
    }

    if (perms.length > 0 && (isAdd || isRemove)) {
      const touchesSensitive =
        isAdd && (perms.includes("memory_access") || perms.includes("file_access"));
      if (touchesSensitive) {
        return commandResult(
          {
            type: "api_update_permissions",
            targetQuery,
            mode: "add",
            permissions: perms,
            requiresConfirmation: true,
            confirmPrompt: localized(
              lang,
              `Grant sensitive permission (${perms.join(", ")}) to ${targetQuery ? `"${targetQuery}"` : "the selected API key"}?`,
              `Kya sensitive permission (${perms.join(", ")}) ${targetQuery ? `"${targetQuery}"` : "selected API key"} ko de doon?`,
              `क्या संवेदनशील अनुमति (${perms.join(", ")}) ${targetQuery ? `"${targetQuery}"` : "चुनी गई API की"} को दे दूँ?`
            ),
          },
          lang
        );
      }
      return commandResult(
        {
          type: "api_update_permissions",
          targetQuery,
          mode: isRemove ? "remove" : "add",
          permissions: perms,
        },
        lang
      );
    }

    if (mentionsApiRef && mentionsPermissionWord && perms.length === 0) {
      return {
        kind: "clarify",
        lang,
        question: localized(
          lang,
          "Which permission should I change — chat, image_generate, voice_tts, web_search, knowledge_search, reasoning, memory_access, 3D, or file_access?",
          "Kaunsi permission change karoon — chat, image_generate, voice_tts, web_search, knowledge_search, reasoning, memory_access, 3D, ya file_access?",
          "कौन-सी अनुमति बदलूँ — chat, image_generate, voice_tts, web_search, knowledge_search, reasoning, memory_access, 3D, या file_access?"
        ),
      };
    }
  }

  // ── 0b. Real-Time Chatbot Visibility Controls (ALWAYS keeps chatbot open!) ──
  const mentionsChatTarget =
    /\b(this\s+chat(?:bot)?|the\s+chat(?:bot)?|chat(?:bot)?|chat\s+panel|chat\s+window)\b/i.test(
      lower
    ) || /(चैटबॉट|इस\s*चैटबॉट)/.test(cleaned);
  if (
    mentionsChatTarget &&
    (/\b(fully\s+visible|full\s+visible|100%\s+visible|completely\s+visible|poora\s+dikhe|pura\s+dikhe|saaf\s+dikhe|clear\s+visible)\b/i.test(
      lower
    ) ||
      /(पूरी\s*तरह\s*दिखे|पूरा\s*दिखे)/.test(cleaned))
  ) {
    return commandResult({ type: "chatbot_visibility", mode: "full" }, lang);
  }
  if (
    mentionsChatTarget &&
    (/\b(less\s+visible|more\s+transparent|dim|fade|kam\s+dikhe|thoda\s+transparent|semi\s*transparent)\b/i.test(
      lower
    ) ||
      /(कम\s*दिखे|धुंधला|पारदर्शी)/.test(cleaned))
  ) {
    return commandResult({ type: "chatbot_visibility", mode: "less" }, lang);
  }
  if (
    mentionsChatTarget &&
    /\b(more\s+visible|solid|opaque|zyada\s+dikhe|jyada\s+dikhe)\b/i.test(lower)
  ) {
    return commandResult({ type: "chatbot_visibility", mode: "more" }, lang);
  }
  if (
    mentionsChatTarget &&
    /\b(compact(?:\s+mode)?|mini\s+mode|smaller|chhota|chota)\b/i.test(lower) &&
    !/\b(close|band|open|kholo)\b/i.test(lower)
  ) {
    return commandResult({ type: "chatbot_visibility", mode: "compact" }, lang);
  }
  if (
    mentionsChatTarget &&
    /\b(normal(?:\s+mode|\s+size)?|default\s+visibility|medium(?:\s+mode)?)\b/i.test(lower)
  ) {
    return commandResult({ type: "chatbot_visibility", mode: "normal" }, lang);
  }

  // ── 0c. Context-Aware Follow-ups ("make it bigger", "turn it off", "enable that option") ──
  if (
    /^(make\s+it|ise|isko)\s+(bigger|larger|brighter|louder|faster|higher|more|bada|badhao|zyada|jyada|tez)$/i.test(
      lower
    ) ||
    /^(bigger|larger|increase\s+it|more\s+of\s+that|badha\s+do)$/i.test(lower)
  ) {
    if (context?.lastControl) {
      const cmd = buildContextAdjustCommand(context.lastControl, "increase");
      if (cmd) return commandResult(cmd, lang);
    }
    return {
      kind: "clarify",
      lang,
      question: localized(
        lang,
        "What should I make bigger or increase — chatbot size, display size, hologram brightness, or voice volume?",
        "Kisko bada ya increase karoon — chatbot size, display size, hologram brightness, ya voice volume?",
        "किसे बड़ा या ज़्यादा करूँ — चैटबॉट साइज, डिस्प्ले साइज, होलोग्राम ब्राइटनेस, या वॉल्यूम?"
      ),
    };
  }
  if (
    /^(make\s+it|ise|isko)\s+(smaller|dimmer|quieter|slower|lower|less|chhota|chota|kam|ghatao|dheere)$/i.test(
      lower
    ) ||
    /^(smaller|decrease\s+it|less\s+of\s+that|kam\s+kar\s+do)$/i.test(lower)
  ) {
    if (context?.lastControl) {
      const cmd = buildContextAdjustCommand(context.lastControl, "decrease");
      if (cmd) return commandResult(cmd, lang);
    }
    return {
      kind: "clarify",
      lang,
      question: localized(
        lang,
        "What should I reduce — chatbot size, display size, hologram brightness, or voice volume?",
        "Kisko kam karoon — chatbot size, display size, hologram brightness, ya voice volume?",
        "किसे कम करूँ — चैटबॉट साइज, डिस्प्ले साइज, होलोग्राम ब्राइटनेस, या वॉल्यूम?"
      ),
    };
  }
  if (
    /^(turn\s+it\s+off|disable\s+it|disable\s+that(?:\s+option)?|switch\s+it\s+off|band\s+kar\s+do|off\s+kar\s+do|ise\s+band\s+karo|isko\s+band\s+karo)$/i.test(
      lower
    )
  ) {
    if (context?.lastControl) {
      const cmd = buildContextToggleCommand(context.lastControl, false);
      if (cmd) return commandResult(cmd, lang);
    }
    return {
      kind: "clarify",
      lang,
      question: localized(
        lang,
        "Which option should I turn off?",
        "Kaunsa option band karoon?",
        "कौन-सा विकल्प बंद करूँ?"
      ),
    };
  }
  if (
    /^(turn\s+it\s+on|enable\s+it|enable\s+that(?:\s+option)?|switch\s+it\s+on|chalu\s+kar\s+do|on\s+kar\s+do|ise\s+on\s+karo|isko\s+on\s+karo)$/i.test(
      lower
    )
  ) {
    if (context?.lastControl) {
      const cmd = buildContextToggleCommand(context.lastControl, true);
      if (cmd) return commandResult(cmd, lang);
    }
    return {
      kind: "clarify",
      lang,
      question: localized(
        lang,
        "Which option should I turn on?",
        "Kaunsa option chalu karoon?",
        "कौन-सा विकल्प चालू करूँ?"
      ),
    };
  }

  // ── 0d. Notifications, Memory, AI Model Selection, Download Center, Capabilities ──
  if (/\bnotifications?\b/i.test(lower) || /(नोटिफिकेशन)/.test(cleaned)) {
    if (/\b(clear|delete|dismiss\s+all|saaf|hatao)\b/i.test(lower)) {
      return commandResult(
        {
          type: "clear_notifications",
          requiresConfirmation: true,
          confirmPrompt: localized(
            lang,
            "Clear all saved notifications?",
            "Kya saari notifications clear kar doon?",
            "क्या सभी नोटिफिकेशन हटा दूँ?"
          ),
        },
        lang
      );
    }
    if (detectTurnOff(cleaned)) {
      return commandResult({ type: "set_notifications", enabled: false }, lang);
    }
    if (detectTurnOn(cleaned)) {
      return commandResult({ type: "set_notifications", enabled: true }, lang);
    }
    if (/\b(check|show|list|read|view|dikhao|batao)\b/i.test(lower)) {
      return commandResult({ type: "check_notifications" }, lang);
    }
  }

  if (
    /\b(memory|auto\s*memory|long\s*term\s*memory)\b/i.test(lower) &&
    !mentionsApiRef &&
    !mentionsPermissionWord &&
    (detectTurnOn(cleaned) || detectTurnOff(cleaned))
  ) {
    return commandResult({ type: "set_memory_enabled", enabled: !detectTurnOff(cleaned) }, lang);
  }

  if (
    /\b(download\s+center|apk\s+download|download\s+apk|desktop\s+download|download\s+links?)\b/i.test(
      lower
    ) ||
    /(डाउनलोड\s*सेंटर|एपीके\s*डाउनलोड)/.test(cleaned)
  ) {
    if (/\b(open|kholo|go\s+to)\b/i.test(lower)) {
      return commandResult({ type: "open_download_center" }, lang);
    }
    return commandResult({ type: "check_downloads" }, lang);
  }

  if (
    /\b(platform\s+status|device\s+status|app\s+status|system\s+capabilities|app\s+capabilities|list\s+capabilities)\b/i.test(
      lower
    )
  ) {
    return commandResult(
      { type: /capabilit/i.test(lower) ? "list_capabilities" : "check_platform_status" },
      lang
    );
  }

  if (
    /\b(ai\s+model|model\s+selection|switch\s+model|set\s+model|change\s+model|use\s+model|fast\s+model|best\s+model|quality\s+model)\b/i.test(
      lower
    )
  ) {
    if (/\b(auto|automatic|default)\b/i.test(lower)) {
      return commandResult({ type: "select_ai_model", mode: "auto" }, lang);
    }
    if (/\b(fast|quick|speed|fastest|light)\b/i.test(lower)) {
      return commandResult({ type: "select_ai_model", mode: "fast" }, lang);
    }
    if (/\b(balanced|normal|medium)\b/i.test(lower)) {
      return commandResult({ type: "select_ai_model", mode: "balanced" }, lang);
    }
    if (/\b(quality|best|smartest|deep|pro)\b/i.test(lower)) {
      return commandResult({ type: "select_ai_model", mode: "quality" }, lang);
    }
    const provMatch = lower.match(
      /\b(gemini|openai|anthropic|claude|groq|openrouter|mistral|deepseek|ollama)\b/i
    );
    if (provMatch) {
      const provider = provMatch[1].toLowerCase() === "claude" ? "anthropic" : provMatch[1].toLowerCase();
      return commandResult({ type: "select_ai_model", mode: "provider", provider }, lang);
    }
  }

  // Advanced Voice Studio toggles (background, keeps chatbot open)
  if (/\bbarge[\s-]*in\b/i.test(lower) && (detectTurnOn(cleaned) || detectTurnOff(cleaned))) {
    return commandResult({ type: "set_barge_in", enabled: !detectTurnOff(cleaned) }, lang);
  }
  if (/\becho\s*cancel(?:lation)?\b/i.test(lower) && (detectTurnOn(cleaned) || detectTurnOff(cleaned))) {
    return commandResult({ type: "set_echo_cancellation", enabled: !detectTurnOff(cleaned) }, lang);
  }
  if (/\bnoise\s*suppression\b/i.test(lower) && (detectTurnOn(cleaned) || detectTurnOff(cleaned))) {
    return commandResult({ type: "set_noise_suppression", enabled: !detectTurnOff(cleaned) }, lang);
  }
  if (/\b(voice\s+emotion|emotion\s+tone|tone)\b/i.test(lower)) {
    const em = lower.match(/\b(adaptive|warm|calm|confident|cheerful|serious)\b/i);
    if (em) {
      return commandResult(
        {
          type: "set_voice_emotion",
          emotion: em[1].toLowerCase() as "adaptive" | "warm" | "calm" | "confident" | "cheerful" | "serious",
        },
        lang
      );
    }
  }
  if (/\bauto[\s-]*adapt(?:\s+mobile)?\b/i.test(lower) && (detectTurnOn(cleaned) || detectTurnOff(cleaned))) {
    return commandResult({ type: "set_auto_adapt_mobile", enabled: !detectTurnOff(cleaned) }, lang);
  }

  // ── 1. Destructive / Security-Sensitive / External Actions (ALWAYS confirm) ──
  const wantsClearOrDelete =
    /\b(clear|delete|wipe|erase|purge|remove\s+all|saaf|hata\s+do|mitao)\b/i.test(
      lower
    ) || /(क्लियर|डिलीट|हटाओ|हटा दो|मिटाओ|साफ़|साफ)/.test(cleaned);

  if (
    wantsClearOrDelete &&
    (/\b(chat|chats|conversation|conversations|history|messages|baat|chatein)\b/i.test(
      lower
    ) ||
      /(चैट|हिस्ट्री|बातचीत|मैसेज)/.test(cleaned))
  ) {
    return commandResult(
      {
        type: "clear_all_chats",
        requiresConfirmation: true,
        confirmPrompt: localized(
          lang,
          "Clear all unlocked chat history? This cannot be undone.",
          "Kya saari unlocked chat history clear kar doon? Ye wapas nahi aa sakti.",
          "क्या मैं सभी अनलॉक की गई चैट हिस्ट्री हटा दूँ? इसे वापस नहीं लाया जा सकता।"
        ),
      },
      lang
    );
  }

  if (
    wantsClearOrDelete &&
    (/\b(task|tasks|todo|reminder|reminders)\b/i.test(lower) ||
      /(टास्क|रिमाइंडर)/.test(cleaned))
  ) {
    return commandResult(
      {
        type: "clear_tasks",
        requiresConfirmation: true,
        confirmPrompt: localized(
          lang,
          "Delete all saved tasks?",
          "Kya saare saved tasks delete kar doon?",
          "क्या सभी सेव किए गए टास्क हटा दूँ?"
        ),
      },
      lang
    );
  }

  if (
    wantsClearOrDelete &&
    /\b(cloud\s+backup|backup)\b/i.test(lower)
  ) {
    return commandResult(
      {
        type: "clear_cloud_backup",
        requiresConfirmation: true,
        confirmPrompt: localized(
          lang,
          "Delete your cloud backup? Local data will remain on this device.",
          "Kya aapka cloud backup delete kar doon? Local data safe rahega.",
          "क्या आपका क्लाउड बैकअप हटा दूँ? लोकल डेटा सुरक्षित रहेगा।"
        ),
      },
      lang
    );
  }

  if (
    /\b(sign\s*out|log\s*out|logout)\b/i.test(lower) ||
    /(लॉग आउट|साइन आउट)/.test(cleaned)
  ) {
    return commandResult(
      {
        type: "sign_out",
        requiresConfirmation: true,
        confirmPrompt: localized(
          lang,
          "Sign out of your Google account?",
          "Kya aap apne Google account se sign out karna chahte hain?",
          "क्या आप अपने Google खाते से साइन आउट करना चाहते हैं?"
        ),
      },
      lang
    );
  }

  if (
    detectReset(cleaned) &&
    /\b(voice|audio|sound|tts|speech)\b/i.test(lower)
  ) {
    return commandResult(
      {
        type: "reset_voice_settings",
        requiresConfirmation: true,
        confirmPrompt: localized(
          lang,
          "Reset all Voice Studio settings to defaults?",
          "Kya saari Voice Studio settings default par reset kar doon?",
          "क्या सभी वॉइस स्टूडियो सेटिंग्स डिफ़ॉल्ट पर रीसेट कर दूँ?"
        ),
      },
      lang
    );
  }

  if (
    detectReset(cleaned) &&
    (/\b(display|appearance|theme|brightness)\b/i.test(lower) ||
      /(डिस्प्ले|थीम|ब्राइटनेस)/.test(cleaned))
  ) {
    // Only require confirmation for full display settings reset; single brightness/size reset is safe.
    if (/\b(display\s+settings|appearance|theme|all\s+display)\b/i.test(lower)) {
      return commandResult(
        {
          type: "reset_display_settings",
          requiresConfirmation: true,
          confirmPrompt: localized(
            lang,
            "Reset theme, display size, brightness, and hologram visibility to defaults?",
            "Kya theme, display size, brightness aur hologram visibility reset kar doon?",
            "क्या थीम, डिस्प्ले साइज, ब्राइटनेस और होलोग्राम दृश्यता रीसेट कर दूँ?"
          ),
        },
        lang
      );
    }
  }

  if (
    detectReset(cleaned) &&
    (/\b(all\s+settings|settings|app\s+settings|factory|everything|sab|sabhi)\b/i.test(
      lower
    ) ||
      /(सभी सेटिंग्स|सारी सेटिंग्स|सब रीसेट)/.test(cleaned)) &&
    !/\b(camera|hologram\s+position|position|pose|zoom|speed|pitch|volume|brightness|size)\b/i.test(
      lower
    )
  ) {
    return commandResult(
      {
        type: "reset_all_settings",
        requiresConfirmation: true,
        confirmPrompt: localized(
          lang,
          "Reset display, voice, and animation settings to defaults?",
          "Kya display, voice aur animation settings default par reset kar doon?",
          "क्या डिस्प्ले, वॉइस और एनिमेशन सेटिंग्स डिफ़ॉल्ट पर रीसेट कर दूँ?"
        ),
      },
      lang
    );
  }

  // External / security-sensitive actions (send email/sms/whatsapp, delete file)
  if (
    /\b(send\s+(?:an?\s+)?(?:email|mail|sms|whatsapp|message)|email\s+bhejo|mail\s+bhejo|whatsapp\s+(?:karo|bhejo|message)|sms\s+bhejo|message\s+bhejo)\b/i.test(
      lower
    ) ||
    /(ईमेल भेज|मेल भेज|व्हाट्सएप भेज|मैसेज भेज|संदेश भेज)/.test(cleaned)
  ) {
    return commandResult(
      {
        type: "external_action_blocked",
        requiresConfirmation: true,
        actionLabel: "External Message / Email",
        confirmPrompt: localized(
          lang,
          "Sending an external message requires confirmation and an active app bridge. Continue to check?",
          "Bahar message/email bhejne ke liye confirmation zaroori hai. Kya main Device/Integrations check karoon?",
          "बाहरी संदेश या ईमेल भेजने के लिए पुष्टि आवश्यक है। क्या मैं इंटीग्रेशन जांचूँ?"
        ),
      },
      lang
    );
  }

  if (
    wantsClearOrDelete &&
    (/\b(file|files|folder|document|recording|recordings|asset|library)\b/i.test(
      lower
    ) ||
      /(फाइल|फ़ाइल|फोल्डर|रिकॉर्डिंग|लाइब्रेरी)/.test(cleaned))
  ) {
    return commandResult(
      {
        type: "external_action_blocked",
        requiresConfirmation: true,
        actionLabel: "Delete File / Asset",
        confirmPrompt: localized(
          lang,
          "Deleting files or saved items is destructive and requires manual selection. Open Library to manage safely?",
          "File ya saved item delete karne ke liye manual selection chahiye. Kya Library khol doon?",
          "फ़ाइल या सेव किया गया आइटम हटाने के लिए मैनुअल चयन ज़रूरी है। क्या मैं लाइब्रेरी खोल दूँ?"
        ),
      },
      lang
    );
  }

  // ── 2. Navigation Commands (Screens, Core, Hologram, Settings, Tabs) ──
  const wantsOpenOrGo =
    /\b(open|launch|show|go\s+to|go|take\s+me|navigate|switch\s+to|back\s+to|return\s+to|kholo|khol\s+do|dikhao|chalo|jao|wapas|le\s+chalo|aao)\b/i.test(
      lower
    ) || /(खोलो|खोल दो|दिखाओ|वापस|जाओ|ले चलो|चलो)/.test(cleaned);

  // Voice Settings / Voice Studio (check BEFORE generic "settings")
  if (
    (/\b(voice\s*(?:settings?|studio|controls?|panel|profile|options?)|sound\s+settings?|tts\s+settings?)\b/i.test(
      lower
    ) ||
      /(वॉइस\s*सेटिंग्स?|वॉइस\s*स्टूडियो|आवाज़\s*सेटिंग)/.test(cleaned)) &&
    (wantsOpenOrGo || cleaned.split(/\s+/).length <= 4)
  ) {
    return commandResult({ type: "open_voice_studio" }, lang);
  }

  // Close Settings
  if (
    (/\b(settings?|setting)\b/i.test(lower) || /(सेटिंग्स?|सेटिंग)/.test(cleaned)) &&
    (/\b(close|exit|hide|band|hataye|hatao)\b/i.test(lower) || /(बंद करो|बंद|हटाओ)/.test(cleaned))
  ) {
    return commandResult({ type: "close_settings" }, lang);
  }

  // Short Chatbot vs Full Chatbot vs Close Chatbot (check BEFORE generic Home/Core/Tabs!)
  const mentionsShortChat =
    /\b(short\s*(?:chat(?:bot)?|mode)|compact\s*chat(?:bot)?|mini\s*chat(?:bot)?|small\s*chat(?:bot)?|home\s*chat(?:bot)?|chhota\s*chat(?:bot)?|chota\s*chat(?:bot)?)\b/i.test(
      lower
    ) || /(छोटा\s*चैटबॉट|शॉर्ट\s*चैटबॉट|मिनी\s*चैटबॉट)/.test(cleaned);
  const mentionsFullChat =
    /\b(full\s*(?:screen\s*)?chat(?:bot)?|complete\s*chat(?:bot)?|big\s*chat(?:bot)?|bada\s*chat(?:bot)?|poora\s*chat(?:bot)?|pura\s*chat(?:bot)?)\b/i.test(
      lower
    ) || /(फुल\s*चैटबॉट|पूरा\s*चैटबॉट|पूर्ण\s*चैटबॉट|बड़ा\s*चैटबॉट)/.test(cleaned);
  const mentionsAnyChat =
    /\b(chat(?:bot)?|chat\s*screen|chat\s*window|chat\s*panel|chat\s*interface)\b/i.test(
      lower
    ) || /(चैटबॉट|चैट\s*स्क्रीन|चैट)/.test(cleaned);
  const wantsCloseChat =
    /\b(close|exit|hide|dismiss|minimize|band|hatao|chupao|chhupao)\b/i.test(lower) ||
    /(बंद\s*करो|बंद|हटाओ|छुपाओ)/.test(cleaned);

  if (
    (mentionsShortChat || mentionsFullChat || mentionsAnyChat) &&
    wantsCloseChat &&
    !/\b(history|chats|messages|sidebar|settings|hologram|core|voice)\b/i.test(lower) &&
    !/(हिस्ट्री|मैसेज|साइडबार|सेटिंग्स|होलोग्राम|कोर)/.test(cleaned)
  ) {
    return commandResult({ type: "close_chatbot" }, lang);
  }

  if (
    mentionsShortChat &&
    (wantsOpenOrGo || cleaned.split(/\s+/).length <= 5)
  ) {
    return commandResult({ type: "open_short_chatbot" }, lang);
  }

  if (
    mentionsFullChat &&
    (wantsOpenOrGo || cleaned.split(/\s+/).length <= 5)
  ) {
    return commandResult({ type: "open_full_chatbot" }, lang);
  }

  if (
    mentionsAnyChat &&
    wantsOpenOrGo &&
    !/\b(new|naya|nayi|history|clear|delete|reset|voice|size|opacity|transparency|ide|images?|library|projects?|models?|integrations?|hub|datacenter|cognitive|intelligence|acquisition)\b/i.test(
      lower
    )
  ) {
    return commandResult({ type: "open_full_chatbot" }, lang);
  }

  // Open Settings
  if (
    (/\b(settings?|setting|preferences)\b/i.test(lower) ||
      /(सेटिंग्स?|सेटिंग)/.test(cleaned)) &&
    (wantsOpenOrGo || cleaned.split(/\s+/).length <= 3) &&
    !/\b(voice|memory|reset|clear|display\s+size|brightness|theme)\b/i.test(lower)
  ) {
    return commandResult({ type: "open_settings" }, lang);
  }

  // Home / Dashboard / Back
  if (
    /\b(home(?:\s+screen|\s+page)?|dashboard|main\s+screen|main\s+page|start\s+screen)\b/i.test(
      lower
    ) ||
    /(होम\s*स्क्रीन|होम\s*पेज|होम|मुख्य\s*स्क्रीन|डैशबोर्ड)/.test(cleaned) ||
    /^(go\s+back|back|wapas\s+jao|peeche\s+jao|waapis\s+jao|वापस\s*जाओ)$/i.test(lower)
  ) {
    return commandResult({ type: "navigate", target: "dashboard" }, lang);
  }

  // Hologram Visibility (check BEFORE "open hologram")
  const mentionsHologram =
    /\b(hologram|holo|aeris\s+hologram|3d\s+hologram|3d\s+model)\b/i.test(lower) ||
    /(होलोग्राम|एएरिस)/.test(cleaned);
  const mentionsCore =
    /\b(aether\s+core|core\s+orb|the\s+core|core)\b/i.test(lower) ||
    /(एथर\s*कोर|कोर)/.test(cleaned);

  if (
    (mentionsHologram || mentionsCore) &&
    (/\b(hide|invisible|conceal|off|chupao|chhupao|chupa\s+do|chhupa\s+do|gayab|hatao|band\s+karo)\b/i.test(
      lower
    ) ||
      /(छुपाओ|छुपा दो|हाइड|गायब|हटाओ|बंद करो)/.test(cleaned))
  ) {
    return commandResult({ type: "hologram_visibility", visible: false }, lang);
  }

  if (
    (mentionsHologram || mentionsCore) &&
    (/\b(unhide|reveal|visible|show\s+again|wapas\s+dikhao|dikhao|show\s+back|show)\b/i.test(
      lower
    ) ||
      /(फिर दिखाओ|वापस दिखाओ|शो करो|दृश्य करो)/.test(cleaned)) &&
    !/\b(open|kholo|switch|brightness|aeris|aether)\b/i.test(lower)
  ) {
    return commandResult({ type: "hologram_visibility", visible: true }, lang);
  }

  // Hologram Brightness (check BEFORE generic open hologram)
  if (
    /\b(brightness|bright|dim|dimmer|luminance|glow)\b/i.test(lower) ||
    /(ब्राइटनेस|चमक|रोशनी)/.test(cleaned)
  ) {
    const parsed = extractBrightnessOrScaleMode(lower, cleaned);
    if (parsed) {
      return commandResult({ type: "hologram_brightness", ...parsed }, lang);
    }
    return {
      kind: "clarify",
      lang,
      question: localized(
        lang,
        "Should I increase, decrease, or reset the hologram brightness?",
        "Hologram ki brightness badhaoon, kam karoon, ya reset karoon?",
        "होलोग्राम की ब्राइटनेस बढ़ाऊँ, कम करूँ या रीसेट करूँ?"
      ),
    };
  }

  // Theme: Dark / Light Mode
  if (
    /\b(dark\s*mode|night\s*mode|dark\s*theme)\b/i.test(lower) ||
    /(डार्क\s*मोड|डार्क\s*थीम)/.test(cleaned)
  ) {
    if (detectTurnOff(cleaned)) {
      return commandResult({ type: "set_theme", theme: "light" }, lang);
    }
    return commandResult({ type: "set_theme", theme: "dark" }, lang);
  }

  if (
    /\b(light\s*mode|day\s*mode|light\s*theme|white\s*theme)\b/i.test(lower) ||
    /(लाइट\s*मोड|लाइट\s*थीम)/.test(cleaned)
  ) {
    if (detectTurnOff(cleaned)) {
      return commandResult({ type: "set_theme", theme: "dark" }, lang);
    }
    return commandResult({ type: "set_theme", theme: "light" }, lang);
  }

  if (
    /\b(toggle\s+theme|switch\s+theme|change\s+theme|theme\s+(?:badlo|change))\b/i.test(
      lower
    ) ||
    /(थीम\s*बदलो)/.test(cleaned)
  ) {
    return commandResult({ type: "set_theme", theme: "toggle" }, lang);
  }

  // Display Size / UI Scale / Font Size vs Chatbot Display Size
  const mentionsChatbotSize =
    /\b(chat(?:bot)?\s*(?:display\s*)?size|panel\s+size|chat\s+box\s+size)\b/i.test(
      lower
    );
  const mentionsDisplaySize =
    /\b(display\s*size|screen\s*size|ui\s*size|ui\s*scale|app\s*size|font\s*size|text\s*size|scale)\b/i.test(
      lower
    ) || /(डिस्प्ले\s*साइज|फ़ॉन्ट\s*साइज|टेक्स्ट\s*साइज|अक्षर\s*बड़े|अक्षर\s*छोटे)/.test(cleaned);

  if (mentionsChatbotSize) {
    const parsed = extractBrightnessOrScaleMode(lower, cleaned);
    if (parsed) {
      return commandResult({ type: "chatbot_display_size", ...parsed }, lang);
    }
  }

  if (mentionsDisplaySize) {
    const parsed = extractBrightnessOrScaleMode(lower, cleaned);
    if (parsed) {
      return commandResult({ type: "display_scale", ...parsed }, lang);
    }
    return {
      kind: "clarify",
      lang,
      question: localized(
        lang,
        "Should I increase, decrease, or reset the display size?",
        "Display size badhaoon, kam karoon, ya reset karoon?",
        "डिस्प्ले साइज बढ़ाऊँ, कम करूँ या रीसेट करूँ?"
      ),
    };
  }

  // Chatbot opacity / transparency
  if (
    /\b(opacity|transparency|transparent|blur\s+bg)\b/i.test(lower) ||
    /(ओपेसिटी|पारदर्शिता)/.test(cleaned)
  ) {
    const parsed = extractBrightnessOrScaleMode(lower, cleaned);
    if (parsed) {
      return commandResult({ type: "chatbot_opacity", ...parsed }, lang);
    }
  }

  // Ambiguous bare "size badhao / kam karo" -> ask one short clarification!
  if (
    /\bsize\b/i.test(lower) &&
    (detectIncrease(cleaned) || detectDecrease(cleaned))
  ) {
    return {
      kind: "clarify",
      lang,
      question: localized(
        lang,
        "Do you want to change Display size, Chatbot size, or Hologram zoom?",
        "Kiska size badloon — Display size, Chatbot size, ya Hologram zoom?",
        "किसका साइज बदलूँ — डिस्प्ले साइज, चैटबॉट साइज, या होलोग्राम ज़ूम?"
      ),
    };
  }

  // Open AETHER Core or bare "Open AETHER"
  if (
    (mentionsCore ||
      /^(?:open|show|switch\s+to|launch|kholo)\s+aether$/i.test(lower) ||
      /^aether[\s,]+(?:open|show|activate)\s+(?:your\s+)?(?:core|hologram|yourself)$/i.test(
        lower
      )) &&
    (wantsOpenOrGo || cleaned.split(/\s+/).length <= 5) &&
    !/\b(brightness|hide|opacity|size|reset)\b/i.test(lower)
  ) {
    return commandResult({ type: "open_core" }, lang);
  }

  // Open AERIS Hologram or bare "Open AERIS"
  if (
    (mentionsHologram ||
      /^(?:open|show|switch\s+to|launch|kholo)\s+aeris$/i.test(lower) ||
      /^aeris[\s,]+(?:open|show|activate)\s+(?:your\s+)?(?:hologram|core|yourself)$/i.test(
        lower
      )) &&
    (wantsOpenOrGo || cleaned.split(/\s+/).length <= 5) &&
    !/\b(brightness|hide|opacity|size|reset|zoom|move|rotate|left|right|up|down|closer|away)\b/i.test(
      lower
    )
  ) {
    return commandResult({ type: "open_hologram" }, lang);
  }

  // Bare "Change the AI mode" clarification
  if (
    /^(?:change|switch|set|badlo)\s+(?:the\s+)?ai\s*mode$|^ai\s*mode\s+(?:change\s+karo|badlo)$/i.test(
      lower
    )
  ) {
    return {
      kind: "clarify",
      lang,
      question: localized(
        lang,
        "Which AI mode should I switch to — local-first, local-only (offline), api-preferred, cloud-preferred, or hybrid-auto?",
        "Kaunse AI mode mein switch karoon — local-first, local-only (offline), api-preferred, cloud-preferred, ya hybrid-auto?",
        "किस AI मोड पर स्विच करूँ — local-first, local-only (ऑफलाइन), api-preferred, cloud-preferred, या hybrid-auto?"
      ),
    };
  }

  // Bare "Generate an image" clarification (actual prompts go straight to AI/image pipeline)
  if (
    /^(?:generate|create|make|draw)\s+(?:an?\s+)?(?:image|picture|photo|artwork)$|^(?:image|photo|tasveer)\s+banao$/i.test(
      lower
    )
  ) {
    return {
      kind: "clarify",
      lang,
      question: localized(
        lang,
        "What image should I generate? Describe it or say 'Open Image Studio'.",
        "Kaisi image generate karoon? Describe karein ya 'Open Image Studio' bolen.",
        "कैसी इमेज बनाऊँ? विवरण बताएं या 'Open Image Studio' बोलें।"
      ),
    };
  }

  // Workspace tabs & sub-screens
  const tabRoutes: Array<{ rx: RegExp; tab: ChatbotWorkspaceTab }> = [
    { rx: /\b(master\s*ide|ide|code\s*editor|coding\s*workspace)\b/i, tab: "ide" },
    {
      rx: /\b(3d\s*studio|3\s*d\s*studio|3d\s*creation|3d\s*gallery|3d\s*models?|3d\s*creator)\b/i,
      tab: "3d-studio",
    },
    {
      rx: /\b(creation\s*studio|create\s*studio|creator\s*studio|universal\s*creation)\b/i,
      tab: "creation-studio",
    },
    {
      rx: /\b(creative\s*providers?|providers?\s*hub|providers?)\b/i,
      tab: "providers",
    },
    {
      rx: /\b(image\s*studio|images\s*studio|images\s*gallery|photo\s*studio|picture\s*studio|images\s*tab)\b/i,
      tab: "images",
    },
    { rx: /\b(intelligence\s*lab|intel\s*lab)\b/i, tab: "intelligence" },
    { rx: /\b(cognitive\s*os|cognitive)\b/i, tab: "cognitive" },
    { rx: /\b(acquisition(?:\s*manager)?)\b/i, tab: "acquisition" },
    { rx: /\b(library|saved\s*items|assets)\b/i, tab: "library" },
    { rx: /\b(projects|project\s*manager)\b/i, tab: "projects" },
    { rx: /\b(models?\s*router|model\s*router|models\s*tab|ai\s*models)\b/i, tab: "models" },
    { rx: /\b(integrations|plugins|connectors|api\s*vault)\b/i, tab: "integrations" },
    {
      rx: /\b(data\s*(?:control\s*)?center|data\s*(?:&|and)\s*profile|profile\s*settings?|my\s*profile|memory\s*center)\b/i,
      tab: "datacenter",
    },
    { rx: /\b(workspace\s*hub|hub)\b/i, tab: "hub" },
    {
      rx: /\b(chat\s*screen|chatbot|search\s*bar|chat\s*tab|main\s*chat)\b/i,
      tab: "chat",
    },
  ];

  if (wantsOpenOrGo) {
    for (const r of tabRoutes) {
      if (r.rx.test(lower)) {
        return commandResult({ type: "navigate", target: "chatbot", tab: r.tab }, lang);
      }
    }
  }

  // New chat
  if (
    /\b(new\s+chat|new\s+conversation|fresh\s+chat|naya\s+chat|nayi\s+chat)\b/i.test(
      lower
    ) ||
    /(नई\s*चैट|नया\s*चैट)/.test(cleaned)
  ) {
    return commandResult({ type: "new_chat" }, lang);
  }

  // Sidebar
  if (/\bsidebar\b/i.test(lower) || /(साइडबार)/.test(cleaned)) {
    if (detectTurnOff(cleaned) || /\b(close|hide|band)\b/i.test(lower)) {
      return commandResult({ type: "set_sidebar", open: false }, lang);
    }
    return commandResult({ type: "set_sidebar", open: true }, lang);
  }

  // Fullscreen
  if (
    /\b(full\s*screen|fullscreen)\b/i.test(lower) ||
    /(फुल\s*स्क्रीन)/.test(cleaned)
  ) {
    if (detectTurnOff(cleaned) || /\b(exit|leave|close|band)\b/i.test(lower)) {
      return commandResult({ type: "set_fullscreen", enabled: false }, lang);
    }
    if (detectTurnOn(cleaned) || /\b(enter|enable|start|open|kholo)\b/i.test(lower)) {
      return commandResult({ type: "set_fullscreen", enabled: true }, lang);
    }
    return commandResult({ type: "set_fullscreen", enabled: "toggle" }, lang);
  }

  // ── 3. Voice & Audio Controls ──
  if (
    /\b(unmute|awaaz\s+(?:on|chalu|kholo)|voice\s+on|sound\s+on)\b/i.test(lower) ||
    /(अनम्यूट|आवाज़\s*(?:ऑन|चालू))/.test(cleaned)
  ) {
    return commandResult({ type: "set_muted", muted: false }, lang);
  }

  if (
    /\b(mute|awaaz\s+(?:band|off)|voice\s+off|sound\s+off|silence)\b/i.test(lower) ||
    /(म्यूट|आवाज़\s*(?:बंद|ऑफ))/.test(cleaned)
  ) {
    return commandResult({ type: "set_muted", muted: true }, lang);
  }

  if (
    /\b(stop\s+speaking|stop\s+talking|be\s+quiet|shut\s+up|chup\s+ho\s+jao|bolna\s+band\s+karo)\b/i.test(
      lower
    ) ||
    /(चुप हो जाओ|बोलना बंद करो)/.test(cleaned)
  ) {
    return commandResult({ type: "interrupt_speech" }, lang);
  }

  if (/\b(auto\s*speak|auto\s*read|bolkar\s+batao)\b/i.test(lower)) {
    if (detectTurnOff(cleaned)) {
      return commandResult({ type: "set_auto_speak", enabled: false }, lang);
    }
    return commandResult({ type: "set_auto_speak", enabled: true }, lang);
  }

  if (/\b(stream(?:ing)?\s*tts|voice\s*streaming)\b/i.test(lower)) {
    if (detectTurnOff(cleaned)) {
      return commandResult({ type: "set_streaming_tts", enabled: false }, lang);
    }
    return commandResult({ type: "set_streaming_tts", enabled: true }, lang);
  }

  if (/\b(voice\s+speed|speaking\s+speed|speech\s+speed|speed)\b/i.test(lower)) {
    const parsed = extractBrightnessOrScaleMode(lower, cleaned);
    if (parsed) {
      return commandResult({ type: "voice_speed", ...parsed }, lang);
    }
  }

  if (/\b(voice\s+pitch|pitch)\b/i.test(lower)) {
    const parsed = extractBrightnessOrScaleMode(lower, cleaned);
    if (parsed) {
      return commandResult({ type: "voice_pitch", ...parsed }, lang);
    }
  }

  if (/\b(volume|awaaz|sound\s+level|loudness)\b/i.test(lower) || /(वॉल्यूम|आवाज़)/.test(cleaned)) {
    const parsed = extractBrightnessOrScaleMode(lower, cleaned);
    if (parsed) {
      return commandResult({ type: "voice_volume", ...parsed }, lang);
    }
  }

  // Voice Language switch (preserves single Universal AI Voice!)
  const langSwitchMatch =
    /\b(hindi|english|hinglish|marathi|japanese|korean|auto(?:\s+language)?)\b/i.exec(
      lower
    );
  if (
    langSwitchMatch &&
    /\b(language|voice|speak|reply|talk|bolo|mein|bhasha|mode|switch|set|change)\b/i.test(
      lower
    )
  ) {
    const token = langSwitchMatch[1].toLowerCase();
    const map: Record<string, string> = {
      hindi: "hi-IN",
      english: "en-IN",
      hinglish: "en-IN",
      marathi: "mr-IN",
      japanese: "ja-JP",
      korean: "ko-KR",
      auto: "auto",
      "auto language": "auto",
    };
    if (map[token]) {
      return commandResult(
        { type: "set_voice_language", language: map[token] },
        lang
      );
    }
  }

  // ── 4. AI Engine & Interaction Modes ──
  if (
    /\b(local\s+only|offline\s+mode|no\s*-?\s*api(?:\s+only)?|zero\s+api)\b/i.test(
      lower
    ) &&
    (detectTurnOn(cleaned) || /\b(mode|switch|use|set|karo|lagao)\b/i.test(lower))
  ) {
    return commandResult({ type: "set_engine_mode", mode: "local-only" }, lang);
  }
  if (
    /\blocal\s*-?\s*first\b/i.test(lower) &&
    /\b(mode|switch|use|set|karo|lagao)\b/i.test(lower)
  ) {
    return commandResult({ type: "set_engine_mode", mode: "local-first" }, lang);
  }
  if (
    /\b(api\s*-?\s*preferred|api\s+first|api\s+mode)\b/i.test(lower) &&
    /\b(mode|switch|use|set|karo|lagao|enable|on)\b/i.test(lower)
  ) {
    return commandResult({ type: "set_engine_mode", mode: "api-preferred" }, lang);
  }
  if (
    /\b(cloud\s*-?\s*preferred|cloud\s+mode|cloud\s+first)\b/i.test(lower) &&
    /\b(mode|switch|use|set|karo|lagao|enable|on)\b/i.test(lower)
  ) {
    return commandResult({ type: "set_engine_mode", mode: "cloud-preferred" }, lang);
  }
  if (
    /\b(hybrid(?:\s*-?\s*auto)?(?:\s+mode)?)\b/i.test(lower) &&
    /\b(mode|switch|use|set|karo|lagao|enable|on)\b/i.test(lower)
  ) {
    return commandResult({ type: "set_engine_mode", mode: "hybrid-auto" }, lang);
  }

  if (/\b(web\s*search|internet\s*search|live\s*search|google\s*search)\b/i.test(lower)) {
    if (detectTurnOff(cleaned)) {
      return commandResult({ type: "set_web_search", enabled: false }, lang);
    }
    if (detectTurnOn(cleaned)) {
      return commandResult({ type: "set_web_search", enabled: true }, lang);
    }
  }

  if (/\b(deep\s*think(?:ing)?|reasoning\s*mode|think\s*hard)\b/i.test(lower)) {
    if (detectTurnOff(cleaned)) {
      return commandResult({ type: "set_deep_thinking", enabled: false }, lang);
    }
    if (detectTurnOn(cleaned)) {
      return commandResult({ type: "set_deep_thinking", enabled: true }, lang);
    }
  }

  // ── 4.8. Smart Hologram Color, Animation & Duration Control (EN / Hinglish / HI) ──
  const holoCmd = parseHologramControlCommand(cleaned, lower);
  if (holoCmd) {
    return commandResult(holoCmd, lang);
  }

  // ── 5. 3D Animation Quality & Effects ──
  if (/\b(quality|graphics|performance)\b/i.test(lower)) {
    if (/\b(low|battery|save|fast|halka)\b/i.test(lower)) {
      return commandResult({ type: "set_animation_quality", quality: "low" }, lang);
    }
    if (/\b(medium|balanced|normal)\b/i.test(lower)) {
      return commandResult({ type: "set_animation_quality", quality: "medium" }, lang);
    }
    if (/\b(high|ultra|max|best|full)\b/i.test(lower)) {
      return commandResult({ type: "set_animation_quality", quality: "high" }, lang);
    }
  }

  const effectMap: Array<[RegExp, AnimationEffectKey]> = [
    [/\bparticles?\b/i, "particles"],
    [/\b(orbital\s*rings?|rings?)\b/i, "orbitalRings"],
    [/\b(lightning(?:\s*waves?)?|bijli)\b/i, "lightningWaves"],
    [/\b(energy\s*wings?|wings?)\b/i, "energyWings"],
    [/\b(scan\s*sweep|scanner|scan\s*line)\b/i, "scanSweep"],
    [/\b(facial\s*expressions?|expressions?)\b/i, "facialExpressions"],
  ];
  for (const [rx, effect] of effectMap) {
    if (rx.test(lower) && (detectTurnOn(cleaned) || detectTurnOff(cleaned))) {
      return commandResult(
        {
          type: "set_animation_effect",
          effect,
          enabled: !detectTurnOff(cleaned),
        },
        lang
      );
    }
  }

  // ── 6. Delegate existing spatial & voice commands cleanly ──
  const legacy = classifyVoiceCommand(cleaned);
  if (legacy) {
    if (legacy.kind === "spatial") {
      return commandResult({ type: "spatial_command", command: legacy.command }, lang);
    }
    if (legacy.command === "hey_aether" || legacy.command === "switch_core") {
      return commandResult({ type: "open_core" }, lang);
    }
    if (legacy.command === "hey_aeris" || legacy.command === "switch_hologram") {
      return commandResult({ type: "open_hologram" }, lang);
    }
    if (legacy.command === "switch_search") {
      return commandResult({ type: "navigate", target: "chatbot", tab: "chat" }, lang);
    }
    if (legacy.command === "switch_voice") {
      return commandResult({ type: "open_voice_studio" }, lang);
    }
    if (legacy.command === "start_voice_chat") {
      return commandResult({ type: "set_comm_mode", mode: "voice" }, lang);
    }
    if (legacy.command === "reply_text_only") {
      return commandResult({ type: "set_comm_mode", mode: "text" }, lang);
    }
    if (legacy.command === "reply_speak") {
      return commandResult({ type: "set_comm_mode", mode: "text_voice" }, lang);
    }
    if (legacy.command === "pause_conversation") {
      return commandResult({ type: "set_paused", paused: true }, lang);
    }
    if (legacy.command === "resume_conversation") {
      return commandResult({ type: "set_paused", paused: false }, lang);
    }
    if (legacy.command === "interrupt_speech") {
      return commandResult({ type: "interrupt_speech" }, lang);
    }
  }

  // ── 7. Ambiguous Bare App-Control Intent -> Ask ONE Short Clarification ──
  if (
    /^(open|open\s+karo|launch|start\s+karo|chalu\s+karo|kholo|khol\s+do|close|band\s+karo|hide|chupao|chhupao|show|dikhao|delete|clear|reset|change|badlo|setting\s+badlo|mode\s+change\s+karo|mode\s+badlo|isko\s+badhao|isko\s+kam\s+karo|ise\s+badhao|ise\s+kam\s+karo|badhao|kam\s+karo|on\s+karo|off\s+karo|खोलो|बंद करो|छुपाओ|दिखाओ|बदलो|मोड बदलो|बढ़ाओ|कम करो)$/i.test(
      lower
    )
  ) {
    return {
      kind: "clarify",
      lang,
      question: localized(
        lang,
        "Which screen or setting should I control — for example Settings, Voice Studio, AERIS Hologram, Dark Mode, or Brightness?",
        "Kaunsi screen ya setting control karoon — jaise Settings, Voice Studio, AERIS Hologram, Dark Mode, ya Brightness?",
        "कौन-सी स्क्रीन या सेटिंग कंट्रोल करूँ — जैसे Settings, Voice Studio, AERIS Hologram, Dark Mode, या Brightness?"
      ),
    };
  }

  return { kind: "none", lang };
}

function parseWordNumber(word: string): number | null {
  const w = word.toLowerCase().trim();
  const map: Record<string, number> = {
    a: 1,
    an: 1,
    one: 1,
    ek: 1,
    एक: 1,
    two: 2,
    do: 2,
    दो: 2,
    three: 3,
    teen: 3,
    तीन: 3,
    four: 4,
    char: 4,
    chaar: 4,
    चार: 4,
    five: 5,
    paanch: 5,
    panch: 5,
    पांच: 5,
    six: 6,
    chhe: 6,
    half: 0.5,
    aadha: 0.5,
    adha: 0.5,
    आधा: 0.5,
  };
  if (w in map) return map[w];
  const n = Number(w);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseDurationMinutes(text: string): number | null {
  const lower = text.toLowerCase();
  // Half hour shortcuts
  if (/\b(half\s+(?:an\s+)?hour|aadha?\s+ghant[ae]|adha\s+ghant[ae])\b|आधा\s*घंट[ाे]/i.test(lower)) {
    return 30;
  }
  const numTok = "(\\d+(?:\\.\\d+)?|one|two|three|four|five|six|ek|do|teen|char|chaar|paanch|panch|half|aadha|adha|a|an|एक|दो|तीन|चार|पांच|आधा)";
  const hrMatch = lower.match(new RegExp(`\\b${numTok}\\s*(?:hours?|hrs?|hr|ghante|ghanta|ghantay|घंटा|घंटे)\\b`, "i"));
  if (hrMatch) {
    const n = parseWordNumber(hrMatch[1]);
    if (n && n > 0) return Math.min(1440, n * 60);
  }
  const minMatch = lower.match(new RegExp(`\\b${numTok}\\s*(?:minutes?|mins?|min|मिनट)\\b`, "i"));
  if (minMatch) {
    const n = parseWordNumber(minMatch[1]);
    if (n && n > 0) return Math.min(1440, n);
  }
  const secMatch = lower.match(new RegExp(`\\b${numTok}\\s*(?:seconds?|secs?|sec|सेकंड)\\b`, "i"));
  if (secMatch) {
    const n = parseWordNumber(secMatch[1]);
    if (n && n > 0) return Math.max(1 / 60, Math.min(60, n / 60));
  }
  return null;
}

function detectHologramTarget(lower: string): HologramTarget {
  const hasAeris = /\baeris\b|एरिस/i.test(lower);
  const hasCore = /\b(aether\s*core|core(?:\s*hologram)?|central\s*core|orb)\b|कोर/i.test(lower);
  if (hasAeris && hasCore) return "both";
  if (/\b(both|dono|donon)\b|दोनों/i.test(lower)) return "both";
  if (hasAeris) return "aeris";
  if (hasCore) return "core";
  return "both";
}

function detectColorPreset(lower: string): { preset: HologramPresetId; customColor?: string } | null {
  const hexMatch = lower.match(/#([0-9a-f]{6})\b/i);
  if (hexMatch) {
    return { preset: "custom", customColor: `#${hexMatch[1].toLowerCase()}` };
  }
  // If user says "blue se purple" / "from blue to purple", prefer the destination color after "se"/"to"
  const transitionMatch = lower.match(/(?:\bse\b|\bto\b)\s+([a-z\u0900-\u097f]+)/i);
  const scanSource = transitionMatch ? transitionMatch[1] : lower;

  const map: ReadonlyArray<[RegExp, HologramPresetId]> = [
    [/\b(rainbow|multicolou?r|multi\s*colou?r|rgb|indradhanush)\b|इंद्रधनुष/i, "rainbow"],
    [/\b(golden|gold|amber|yellow|soneri|sunehra|peela)\b|सुनहरा|गोल्डन|पीला/i, "golden"],
    [/\b(purple|violet|magenta|baingani|jamuni)\b|बैंगनी|पर्पल/i, "purple"],
    [/\b(cyan|aqua|turquoise|firozi)\b|सियान/i, "cyan"],
    [/\b(red|crimson|lal|laal)\b|लाल|रेड/i, "red"],
    [/\b(green|emerald|hara)\b|हरा|ग्रीन/i, "green"],
    [/\b(white|silver|safed)\b|सफेद|सफ़ेद/i, "white"],
    [/\b(blue|sapphire|neela|nila)\b|नीला|ब्लू/i, "blue"],
  ];
  for (const [rx, preset] of map) {
    if (rx.test(scanSource)) return { preset };
  }
  if (transitionMatch) {
    for (const [rx, preset] of map) {
      if (rx.test(lower)) return { preset };
    }
  }
  return null;
}

function parseHologramControlCommand(cleaned: string, lower: string): AppCommand | null {
  // Never treat pure questions as hologram commands
  if (
    /^(what|why|how|who|when|where|explain|tell\s+me\s+about|describe|define|kya|kyun|kaise)\b/i.test(
      cleaned.trim()
    ) &&
    !/\b(kar\s*do|karo|bana\s*do|rakho|chalao|badlo|change|set|keep|make|turn|activate|start|stop|pause|reset|restore)\b/i.test(
      lower
    )
  ) {
    return null;
  }

  const mentionsHoloDomain =
    /\b(hologram|aeris|aether\s*core|core|aura|particles?|energy\s*animation|rainbow\s*animation|golden\s*animation|color\s*cycling|auto\s*cycle|color\s*animation|orbital\s*rings?|theme\s*restore)\b|होलोग्राम|एरिस|रंग|एनिमेशन|ऑरा|पार्टिकल/i.test(
      lower
    );
  const mentionsTimedTheme =
    parseDurationMinutes(lower) !== null &&
    (detectColorPreset(lower) !== null || /\b(animation|rainbow|cycle)\b/i.test(lower));

  if (!mentionsHoloDomain && !mentionsTimedTheme) {
    return null;
  }

  const target = detectHologramTarget(lower);
  const durationMinutes = parseDurationMinutes(lower);

  // Restore / cancel temporary hologram theme
  if (
    /\b(restore|revert|cancel|wapas|purana|previous)\b/i.test(lower) &&
    /\b(theme|color|colour|hologram|animation|red|blue|golden|rainbow|purple|green|cyan|white|previous|purana|rang)\b/i.test(
      lower
    )
  ) {
    return { type: "set_hologram_animation", target, action: "restore" };
  }

  // Reset hologram appearance
  if (
    /\b(reset|default)\b/i.test(lower) &&
    /\b(hologram|aeris|core|color|colour|animation|appearance)\b/i.test(lower)
  ) {
    return { type: "set_hologram_animation", target, action: "reset" };
  }

  // Normalize hologram animation speed/intensity
  if (
    /\b(normal|standard|default)\b/i.test(lower) &&
    /\b(animation|speed|hologram|particles?|aura)\b/i.test(lower)
  ) {
    return { type: "set_hologram_animation", target, action: "normal" };
  }

  // Start / pause / stop animation
  if (
    /\b(pause)\b/i.test(lower) &&
    /\b(hologram|animation|core|aeris|cycle|color)\b/i.test(lower)
  ) {
    return { type: "set_hologram_animation", target, action: "pause" };
  }
  if (
    /\b(stop|band\s*karo|band\s*kar\s*do|rok\s*do|roko)\b/i.test(lower) &&
    /\b(hologram\s*animation|animation|rainbow|auto\s*cycle|color\s*cycling|cycling)\b/i.test(
      lower
    )
  ) {
    return { type: "set_hologram_animation", target, action: "stop" };
  }

  // Particle speed commands
  if (/\bparticles?\b/i.test(lower)) {
    if (/\b(slow|dheema|dhima|kam|decrease|slower|reduce)\b/i.test(lower)) {
      return {
        type: "set_hologram_animation",
        target,
        action: "particle_speed",
        mode: "decrease",
      };
    }
    if (/\b(fast|tez|increase|faster|badhao|speed\s*up)\b/i.test(lower)) {
      return {
        type: "set_hologram_animation",
        target,
        action: "particle_speed",
        mode: "increase",
      };
    }
  }

  // Aura / glow / energy intensity commands
  if (/\b(aura|glow|energy)\s*(intensity|brightness|level)?\b/i.test(lower)) {
    if (/\b(increase|badhao|zyada|jyada|high|boost|brighter|up)\b/i.test(lower)) {
      return {
        type: "set_hologram_animation",
        target,
        action: "intensity",
        mode: "increase",
      };
    }
    if (/\b(decrease|kam|low|reduce|dim|down)\b/i.test(lower)) {
      return {
        type: "set_hologram_animation",
        target,
        action: "intensity",
        mode: "decrease",
      };
    }
  }

  // Animation speed commands ("Core hologram ki energy animation fast karo")
  if (
    /\b(animation|energy\s*animation|rotation|spin|hologram)\b/i.test(lower) &&
    /\b(fast|faster|tez|speed\s*up|slow|slower|dheema|dhima)\b/i.test(lower)
  ) {
    const isSlow = /\b(slow|slower|dheema|dhima)\b/i.test(lower);
    return {
      type: "set_hologram_animation",
      target,
      action: "speed",
      mode: isSlow ? "decrease" : "increase",
    };
  }

  // Automatic color cycling toggle
  if (/\b(auto\s*colou?r|colou?r\s*cycl(?:e|ing)|auto\s*cycl(?:e|ing))\b/i.test(lower)) {
    const off = /\b(off|stop|band|disable)\b/i.test(lower);
    return {
      type: "set_hologram_animation",
      target,
      action: off ? "cycle_off" : "cycle_on",
      durationMinutes,
    };
  }

  // Color / Preset / Rainbow / Timed Animation commands
  const color = detectColorPreset(lower);
  const hasActionVerb =
    /\b(kar\s*do|karo|bana\s*do|banao|rakho|rakhna|chalao|chala\s*do|badlo|change|set|keep|make|turn|switch|activate|start|apply|run|lagao|laga\s*do)\b|करो|कर दो|बना दो|रखो|चलाओ|बदलो|लगाओ/i.test(
      lower
    );

  if (color && (hasActionVerb || durationMinutes !== null)) {
    const isRainbow = color.preset === "rainbow";
    return {
      type: "set_hologram_theme",
      target,
      preset: color.preset,
      customColor: color.customColor,
      animationStyle: isRainbow ? "rainbow" : undefined,
      durationMinutes,
    };
  }

  // Animation style commands without explicit color
  const styleMap: ReadonlyArray<[RegExp, HologramAnimationStyle]> = [
    [/\baurora\b/i, "aurora"],
    [/\bpulse\b/i, "pulse"],
    [/\borbital\b/i, "orbital"],
    [/\bwave\b/i, "wave"],
    [/\bcalm\b/i, "calm"],
  ];
  if (hasActionVerb && /\banimation\b/i.test(lower)) {
    for (const [rx, style] of styleMap) {
      if (rx.test(lower)) {
        return {
          type: "set_hologram_animation",
          target,
          action: "style",
          style,
          durationMinutes,
        };
      }
    }
  }

  return null;
}

