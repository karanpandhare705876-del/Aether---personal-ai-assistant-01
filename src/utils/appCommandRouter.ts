import type {
  ActivePage,
  AnimationSettingsState,
  ChatbotWorkspaceTab,
} from "../types/aether";
import type { SelfEngineMode } from "./selfEngineMode";
import {
  type AerisCommandType,
  classifyVoiceCommand,
  normalizeVoiceTranscript,
} from "./aerisVoiceCommands";

export type CommandLang = "hi" | "hinglish" | "en";

export type AnimationEffectKey = keyof AnimationSettingsState["effects"];

export type AppCommand =
  // Navigation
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
  // Display & Hologram Appearance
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
  | { type: "spatial_command"; command: AerisCommandType }
  // Voice & Audio (preserves single Universal AI Voice)
  | { type: "set_muted"; muted: boolean }
  | { type: "set_auto_speak"; enabled: boolean }
  | { type: "set_streaming_tts"; enabled: boolean }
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
  // AI & Interaction Modes
  | { type: "set_engine_mode"; mode: SelfEngineMode }
  | { type: "set_web_search"; enabled: boolean }
  | { type: "set_deep_thinking"; enabled: boolean }
  | { type: "set_comm_mode"; mode: "text" | "voice" | "text_voice" }
  | { type: "set_mic_mode"; mode: "push_to_talk" | "continuous" | "disabled" }
  | { type: "set_paused"; paused: boolean }
  // Destructive / Security-Sensitive / External (require explicit confirmation!)
  | { type: "clear_all_chats"; requiresConfirmation: true; confirmPrompt: string }
  | { type: "clear_tasks"; requiresConfirmation: true; confirmPrompt: string }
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
}

const DEVANAGARI_RE = /[\u0900-\u097F]/;

const HINGLISH_HINT_RE =
  /\b(karo|kardo|kar\s+do|kholo|khol\s+do|band|chalu|dikhao|chhupao|chupao|badhao|badha\s+do|kam|ghatao|bada|chhota|wapas|jao|hatao|lagao|rakho|bhejo|saare|sabhi|sab|mein|ko|ki|ka|ke|par|pe|mera|meri|apna|nahi|haan|hai|ho|ruko|bolo|sunao|chup|dikhana|karna|chahiye|banao|naya|purani)\b/i;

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
    /\b(open|launch|close|hide|show|enable|disable|turn\s+on|turn\s+off|switch|set|increase|decrease|raise|lower|boost|dim|brighten|reset|clear|delete|remove|mute|unmute|stop|pause|resume|go\s+(?:to|back)|navigate|toggle|change|kholo|khol\s+do|band\s+karo|chalu\s+karo|chupao|chhupao|dikhao|badhao|badha\s+do|kam\s+karo|ghatao|lagao|wapas\s+jao|hatao|delete\s+karo|clear\s+karo|reset\s+karo|bhejo|ruko)\b/i.test(
      lower
    ) ||
    /(खोलो|खोल दो|बंद करो|चालू करो|छुपाओ|दिखाओ|बढ़ाओ|कम करो|घटाओ|वापस जाओ|हटाओ|डिलीट करो|क्लियर करो|रीसेट करो|रोको|म्यूट करो|अनम्यूट करो)/.test(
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
    /\b(enable|turn\s+on|switch\s+on|activate|start|on\s+karo|on\s+kar\s+do|chalu|lagao|shuru|unhide)\b/i.test(
      text
    ) || /\bon\b/i.test(text) || /(ऑन करो|चालू करो|सक्रिय करो|लगाओ|शुरू करो)/.test(text)
  );
}

function detectTurnOff(text: string): boolean {
  return (
    /\b(disable|turn\s+off|switch\s+off|deactivate|stop|off\s+karo|off\s+kar\s+do|band\s+karo|band\s+kar\s+do|hatao)\b/i.test(
      text
    ) || /\boff\b/i.test(text) || /(ऑफ करो|ऑफ़ करो|बंद करो|हटाओ|रोको)/.test(text)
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

/**
 * Centralized natural-language app command router (Hindi, English, Hinglish).
 * Returns:
 *  - kind: "command" -> execute directly (or ask inline confirmation if destructive/sensitive)
 *  - kind: "clarify" -> ask one short clarification question
 *  - kind: "none"    -> normal conversation, forward untouched to shared Intelligence Core
 */
export function routeAppCommand(rawText: string): AppCommandRouteResult {
  const trimmed = rawText.trim();
  const lang = detectCommandLanguage(trimmed);
  if (!trimmed) return { kind: "none", lang };

  const { cleaned } = normalizeVoiceTranscript(trimmed);
  const lower = cleaned.toLowerCase().replace(/[.!?,।]+$/g, "").trim();

  // Never hijack informational questions or long paragraphs into accidental app actions
  if (cleaned.split(/\s+/).length > 16) return { kind: "none", lang };
  if (isInformationalQuestion(lower, cleaned)) return { kind: "none", lang };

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
      rx: /\b(image\s*studio|images\s*studio|3d\s*studio|3\s*d\s*studio|photo\s*studio|picture\s*studio|images\s*tab)\b/i,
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
