export type AerisCommandType =
  | "come_here"
  | "move_left"
  | "move_right"
  | "move_up"
  | "move_down"
  | "follow_me"
  | "stay_here"
  | "come_closer"
  | "move_away"
  | "rotate_cw"
  | "rotate_ccw"
  | "orbit_on"
  | "orbit_off"
  | "walk_mode"
  | "sit_mode"
  | "fly_mode"
  | "hover_mode"
  | "wave_gesture"
  | "stop"
  | "reset";

export type AppVoiceCommandType =
  | "hey_aether"
  | "hey_aeris"
  | "switch_hologram"
  | "switch_core"
  | "switch_search"
  | "switch_voice"
  | "start_voice_chat"
  | "reply_text_only"
  | "reply_speak"
  | "pause_conversation"
  | "resume_conversation"
  | "interrupt_speech";

export type ParsedVoiceCommand =
  | { kind: "spatial"; command: AerisCommandType }
  | { kind: "app"; command: AppVoiceCommandType; arg?: string };

export interface NormalizedTranscriptResult {
  cleaned: string;
  correctionsApplied: string[];
  looksIncomplete: boolean;
}

export function normalizeVoiceTranscript(raw: string): NormalizedTranscriptResult {
  let out = raw.trim().replace(/\s+/g, " ");
  const correctionsApplied: string[] = [];
  const rules: Array<[RegExp, string, string]> = [
    [/\b(?:either|eather|aither|ethar)\b/gi, "AETHER", "AETHER name"],
    [/\b(?:heiress|aris|aerys|earis|airis)\b/gi, "AERIS", "AERIS name"],
    [/\b(?:eye\s+rah|air\s+a|ira)\b/gi, "AIRA", "AIRA persona"],
    [/\b(?:at\s+less|atlus)\b/gi, "ATLAS", "ATLAS persona"],
    [/\b(?:three\s*d|3\s*dee|tree\s*d)\b/gi, "3D", "3D term"],
    [/\b(?:g\s*l\s*b|j\s*l\s*b|glb\s*file)\b/gi, "GLB", "GLB format"],
    [/\b(?:v\s*s\s*code|visual studio code)\b/gi, "VS Code", "VS Code"],
    [/\b(?:n\s*8\s*n|nate\s*n|n\s+eight\s+n)\b/gi, "n8n", "n8n"],
  ];
  for (const [rx, replacement, label] of rules) {
    if (rx.test(out)) {
      out = out.replace(rx, replacement);
      correctionsApplied.push(label);
    }
  }
  const looksIncomplete =
    /\b(and|or|to|with|for|because|like|uh|um|aur|ki|ke|mein|ya|par)$/i.test(out) ||
    /[,—-]$/.test(out);
  return { cleaned: out, correctionsApplied, looksIncomplete };
}

export type VoiceAutomationAction =
  | "open_app"
  | "send_message"
  | "search_web"
  | "manage_files"
  | "create_reminder"
  | "generate_image"
  | "generate_3d"
  | "navigate_aether";

export interface ParsedAutomationVoiceCommand {
  action: VoiceAutomationAction;
  query: string;
  requiresConfirmation: boolean;
}

export function classifyAutomationVoiceCommand(
  rawText: string
): ParsedAutomationVoiceCommand | null {
  const { cleaned } = normalizeVoiceTranscript(rawText);
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();

  // 3D generation (EN/HI/Hinglish/MR/JA/KO)
  if (
    /\b(create|generate|make|build|banao|banado|banav|tayyar)\b.*\b(3d|model|mesh|glb)\b/i.test(lower) ||
    /(3d\s*मॉडल|3Dモデル|3d\s*모델)/i.test(cleaned)
  ) {
    return { action: "generate_3d", query: cleaned, requiresConfirmation: false };
  }

  // Image generation (EN/HI/Hinglish/MR/JA/KO)
  if (
    /\b(create|generate|draw|make|banao|banado|banav)\b.*\b(image|photo|picture|poster|logo|artwork|tasveer|chitra)\b/i.test(
      lower
    ) ||
    /(इमेज\s*बना|फोटो\s*बना|चित्र\s*बना|画像を作成|画像を生成|이미지\s*생성|그림\s*그려)/i.test(cleaned)
  ) {
    return { action: "generate_image", query: cleaned, requiresConfirmation: false };
  }

  // Send message (sensitive -> requiresConfirmation)
  if (
    /\b(send\s+(?:a\s+)?(?:message|email|mail|whatsapp|sms)|message\s+(?:bhejo|pathav)|mail\s+bhejo)\b/i.test(
      lower
    ) ||
    /(मॅसेज\s*पाठव|संदेश\s*भेज|メールを送|メッセージを送|메시지\s*보내)/i.test(cleaned)
  ) {
    return { action: "send_message", query: cleaned, requiresConfirmation: true };
  }

  // Create reminder (EN/HI/Hinglish/MR/JA/KO)
  if (
    /\b(remind\s+me|create\s+(?:a\s+)?reminder|set\s+(?:a\s+)?(?:reminder|alarm)|yaad\s+dila|athvan\s+kar)\b/i.test(
      lower
    ) ||
    /(रिमाइंडर\s*सेट|याद\s*दिला|आठवण\s*करून|リマインダー|알림\s*설정)/i.test(cleaned)
  ) {
    return { action: "create_reminder", query: cleaned, requiresConfirmation: false };
  }

  // File management (destructive delete -> requiresConfirmation)
  if (
    /\b(delete\s+(?:the\s+)?file|remove\s+(?:the\s+)?file|file\s+delete|open\s+(?:the\s+)?file|manage\s+files|list\s+files|file\s+kholo)\b/i.test(
      lower
    ) ||
    /(फाइल\s*डिलीट|फाइल\s*हटवा|फाइल\s*खोलो|ファイルを開|ファイルを削除|파일\s*열|파일\s*삭제)/i.test(cleaned)
  ) {
    const destructive = /\b(delete|remove)\b|डिलीट|हटवा|削除|삭제/i.test(cleaned);
    return { action: "manage_files", query: cleaned, requiresConfirmation: destructive };
  }

  // Search web / YouTube / Google (EN/HI/Hinglish/MR/JA/KO)
  if (
    /\b(search\s+(?:the\s+)?(?:web|google|youtube|for)|look\s+up|google\s+(?:pe|par)\s+search|youtube\s+(?:pe|par)\s+.*search|web\s+par\s+dhundo|search\s+karo|shodha|dhoondo|dhundo)\b/i.test(
      lower
    ) ||
    /(सर्च\s*कर|शोधा|検索して|검색해)/.test(cleaned)
  ) {
    return { action: "search_web", query: cleaned, requiresConfirmation: false };
  }

  // Open apps & websites (EN/HI/Hinglish/MR/JA/KO)
  if (
    /\b(open|launch|start|kholo|chalu\s+karo|ughad|jao)\b.*\b(vscode|vs\s*code|youtube|github|spotify|gmail|calendar|drive|sheets|n8n|chrome|browser|downloads|settings|camera|notes|studio|calculator|maps|whatsapp|login)\b/i.test(
      lower
    ) ||
    /\b(vscode|vs\s*code|youtube|github|spotify|gmail|chrome|browser|downloads|flashlight|torch|bluetooth|wifi|notifications?)\b.*\b(kholo|open|on\s*karo|off\s*karo|dikhao|batao|check\s*karo)\b/i.test(
      lower
    ) ||
    /(खोलो|उघडा|を開いて|열어줘)/.test(cleaned)
  ) {
    return { action: "open_app", query: cleaned, requiresConfirmation: false };
  }

  // Navigate AETHER features
  if (
    /\b(open|go\s+to|show|switch\s+to|navigate\s+to)\b\s+(?:the\s+)?(image\s*studio|3d\s*studio|creation\s*studio|voice\s*settings|integrations|plugins|memory|workflows|ide)\b/i.test(
      lower
    )
  ) {
    return { action: "navigate_aether", query: cleaned, requiresConfirmation: false };
  }

  return null;
}

export function parseVoiceSwitchTarget(rawText: string): "aether" | "aeris" | "lyra" | "sera" | "orion" | null {
  const { cleaned } = normalizeVoiceTranscript(rawText);
  const lower = cleaned.trim().toLowerCase();
  if (!lower) return null;
  const hasVoiceIntent =
    /\b(voice|aawaz|awaz|avaj|bol|bolo|bola|speak|switch|change|use|set|select|persona|back to)\b/i.test(lower) ||
    /(आवाज|वॉइस|बोलो|बोला|声|목소리)/.test(cleaned);
  if (!hasVoiceIntent) return null;
  if (/\b(itachi|orion)\b/.test(lower) || /इटाची|ओरियन|イタチ|이타치/.test(cleaned)) return "orion";
  if (/\b(hinata|sera)\b/.test(lower) || /हिनाता|सेरा|ヒナタ|히나타/.test(cleaned)) return "sera";
  if (/\b(mikasa|lyra)\b/.test(lower) || /मिकासा|लायरा|लीरा|ミカサ|미카사/.test(cleaned)) return "lyra";
  if (/\b(aether|atlas)\b/.test(lower) || /ईथर|एटलस|アトラ/.test(cleaned)) return "aether";
  if (/\b(aeris|aira)\b/.test(lower) || /एरिस|आइरा|आयरा|アイラ/.test(cleaned)) return "aeris";
  return null;
}

export interface AerisSpatialState {
  offsetX: number;
  offsetY: number;
  zoom: number;
  followMode: boolean;
  lockedStay: boolean;
  orbitAuto: boolean;
  rotYDeg: number;
  rotXDeg: number;
  postureMode?: "hover" | "walking" | "sitting" | "flying";
  gestureTrigger?: "wave" | "nod" | "salute" | null;
  lastCommand?: string;
}

export const DEFAULT_AERIS_SPATIAL_STATE: AerisSpatialState = {
  offsetX: 0,
  offsetY: 0,
  zoom: 1,
  followMode: false,
  lockedStay: false,
  orbitAuto: false,
  rotYDeg: 0,
  rotXDeg: 0,
  postureMode: "hover",
  gestureTrigger: null,
};

export function parseAerisVoiceCommand(rawText: string): AerisCommandType | null {
  const lower = rawText.trim().toLowerCase();
  if (!lower) return null;

  if (
    /\b(return to original position|original position|reset position|return to center|return to the center|center yourself|back to center)\b/.test(
      lower
    )
  ) {
    return "reset";
  }
  if (/\b(come here|come center|move to center|aaja|idhar aao)\b/.test(lower)) {
    return "come_here";
  }
  if (/\b(move left|go left|step left|left side)\b/.test(lower)) {
    return "move_left";
  }
  if (/\b(move right|go right|step right|right side)\b/.test(lower)) {
    return "move_right";
  }
  if (/\b(move up|go up|step up|upar)\b/.test(lower)) {
    return "move_up";
  }
  if (/\b(move down|go down|step down|neeche)\b/.test(lower)) {
    return "move_down";
  }
  if (/\b(follow me|track me|follow my voice|follow pointer|mere saath)\b/.test(lower)) {
    return "follow_me";
  }
  if (/\b(stay here|stay there|hold position|lock position|yahin ruko)\b/.test(lower)) {
    return "stay_here";
  }
  if (/\b(come closer|move closer|zoom in|paas aao)\b/.test(lower)) {
    return "come_closer";
  }
  if (/\b(move away|step back|move back|zoom out|door jao)\b/.test(lower)) {
    return "move_away";
  }
  if (/\b(rotate counter|rotate left|counterclockwise|anticlockwise|ghoomo ulta)\b/.test(lower)) {
    return "rotate_ccw";
  }
  if (/\b(stop orbit|stop spinning|pause orbit)\b/.test(lower)) {
    return "orbit_off";
  }
  if (/\b(auto orbit|circle orbit|start orbit|spin continuously|orbit around)\b/.test(lower)) {
    return "orbit_on";
  }
  if (/\b(rotate|spin|turn around|ghoomo)\b/.test(lower)) {
    return "rotate_cw";
  }
  if (/\b(start walking|walk mode|walk around|chalo|tahal)\b/.test(lower)) {
    return "walk_mode";
  }
  if (/\b(sit down|sit mode|take a seat|baitho|baith jao)\b/.test(lower)) {
    return "sit_mode";
  }
  if (/\b(fly mode|start flying|take flight|levitate|udo)\b/.test(lower)) {
    return "fly_mode";
  }
  if (/\b(hover mode|stand mode|float normal)\b/.test(lower)) {
    return "hover_mode";
  }
  if (/\b(wave hello|wave hand|say hi|salute)\b/.test(lower)) {
    return "wave_gesture";
  }
  if (
    /^(?:aeris\s+|aether\s+)?stop[!.\s]*$/i.test(lower) ||
    /\b(stop following|stop moving|freeze)\b/.test(lower)
  ) {
    return "stop";
  }
  return null;
}

export function classifyVoiceCommand(rawText: string): ParsedVoiceCommand | null {
  const clean = rawText.trim();
  const lower = clean.toLowerCase();
  if (!lower) return null;

  if (/^(hey|hi|hello|yo)\s+(?:aether|atlas)[!.\s]*$/i.test(lower) || /\bwake (?:aether|atlas)\b/.test(lower)) {
    return { kind: "app", command: "hey_aether" };
  }
  if (/^(hey|hi|hello|yo)\s+(?:aeris|aira)[!.\s]*$/i.test(lower) || /\bwake (?:aeris|aira)\b/.test(lower)) {
    return { kind: "app", command: "hey_aeris" };
  }

  // Direct voice-identity switch commands (English, Hindi, Hinglish, Marathi)
  const targetVoice = parseVoiceSwitchTarget(clean);
  if (targetVoice && clean.split(/\s+/).length <= 8) {
    return { kind: "app", command: "switch_voice", arg: targetVoice };
  }

  // Natural Unified Interface & Communication Mode Commands (English + Hindi + Hinglish)
  if (
    /\b(hologram\s+(se|par|pe|mein|mode)|switch to hologram|open hologram|talk (?:in|with|on) hologram|aeris hologram)\b/.test(
      lower
    ) ||
    /होलोग्राम\s*(?:से|पर|में|खोलो)/.test(clean)
  ) {
    return { kind: "app", command: "switch_hologram" };
  }
  if (
    /\b(core\s+(se|par|pe|mein|orb|mode)|switch to core|open core|aether core|talk (?:with|to) core)\b/.test(
      lower
    ) ||
    /कोर\s*(?:से|पर|में|खोलो)/.test(clean)
  ) {
    return { kind: "app", command: "switch_core" };
  }
  if (
    /\b(search\s*bar\s*(par|pe|se|mein|switch|open)|switch to (?:search|chat|chatbot)|open (?:search bar|chatbot|chat)|chatbot\s*(par|mein|khole))\b/.test(
      lower
    ) ||
    /(?:सर्च\s*बार|चैटबॉट)\s*(?:पर|में|खोलो)/.test(clean)
  ) {
    return { kind: "app", command: "switch_search" };
  }
  if (
    /\b(voice\s+(?:conversation|chat|mode)\s*(?:start|on|shuru)|start voice\s*(?:conversation|chat)|voice only mode)\b/.test(
      lower
    ) ||
    /वॉइस\s*(?:मोड|बात|कन्वर्सेशन)\s*(?:शुरू|ऑन)/.test(clean)
  ) {
    return { kind: "app", command: "start_voice_chat" };
  }
  if (
    /\b(text\s+(?:mein|me|only)\s+(?:jawab|reply|batao|likho)|reply in text|text only mode|mute voice|chup raho)\b/.test(
      lower
    ) ||
    /टेक्स्ट\s*में\s*जवाब/.test(clean)
  ) {
    return { kind: "app", command: "reply_text_only" };
  }
  if (
    /\b(bolkar\s+(?:jawab|reply|batao)|speak\s+(?:your|the)?\s*repl|voice\s+response\s+on|auto\s*speak)\b/.test(
      lower
    ) ||
    /बोलकर\s*जवाब/.test(clean)
  ) {
    return { kind: "app", command: "reply_speak" };
  }
  if (/\b(pause\s+conversation|conversation\s+pause|baat\s+roko)\b/.test(lower)) {
    return { kind: "app", command: "pause_conversation" };
  }
  if (/\b(resume\s+conversation|continue\s+conversation|baat\s+shuru)\b/.test(lower)) {
    return { kind: "app", command: "resume_conversation" };
  }
  if (/\b(stop\s+speaking|quiet|be\s+quiet|bas\s+karo|ruko\s+mat\s+bolo|bolna\s+band)\b/.test(lower)) {
    return { kind: "app", command: "interrupt_speech" };
  }

  const spatial = parseAerisVoiceCommand(clean);
  if (spatial) {
    return { kind: "spatial", command: spatial };
  }
  return null;
}

export function applyAerisCommand(
  prev: AerisSpatialState,
  command: AerisCommandType
): AerisSpatialState {
  switch (command) {
    case "come_here":
      return {
        ...prev,
        offsetX: 0,
        offsetY: 0,
        zoom: Math.max(prev.zoom, 1.15),
        followMode: false,
        lockedStay: false,
        lastCommand: "Moved to center",
      };
    case "move_left":
      return {
        ...prev,
        offsetX: Math.max(-140, prev.offsetX - 55),
        followMode: false,
        lockedStay: false,
        lastCommand: "Moved left",
      };
    case "move_right":
      return {
        ...prev,
        offsetX: Math.min(140, prev.offsetX + 55),
        followMode: false,
        lockedStay: false,
        lastCommand: "Moved right",
      };
    case "move_up":
      return {
        ...prev,
        offsetY: Math.max(-75, prev.offsetY - 35),
        followMode: false,
        lockedStay: false,
        lastCommand: "Moved up",
      };
    case "move_down":
      return {
        ...prev,
        offsetY: Math.min(75, prev.offsetY + 35),
        followMode: false,
        lockedStay: false,
        lastCommand: "Moved down",
      };
    case "follow_me":
      return {
        ...prev,
        followMode: true,
        lockedStay: false,
        lastCommand: "Following voice / pointer",
      };
    case "stay_here":
      return {
        ...prev,
        followMode: false,
        lockedStay: true,
        orbitAuto: false,
        lastCommand: "Position locked",
      };
    case "come_closer":
      return {
        ...prev,
        zoom: Math.min(2.15, Number((prev.zoom + 0.25).toFixed(2))),
        lastCommand: "Moved closer",
      };
    case "move_away":
      return {
        ...prev,
        zoom: Math.max(0.65, Number((prev.zoom - 0.25).toFixed(2))),
        lastCommand: "Moved away",
      };
    case "rotate_cw":
      return {
        ...prev,
        rotYDeg: (prev.rotYDeg + 45) % 360,
        lastCommand: "Rotated clockwise",
      };
    case "rotate_ccw":
      return {
        ...prev,
        rotYDeg: (prev.rotYDeg - 45 + 360) % 360,
        lastCommand: "Rotated counterclockwise",
      };
    case "orbit_on":
      return {
        ...prev,
        orbitAuto: true,
        lockedStay: false,
        lastCommand: "Auto circular orbit enabled",
      };
    case "orbit_off":
      return {
        ...prev,
        orbitAuto: false,
        lastCommand: "Auto circular orbit paused",
      };
    case "walk_mode":
      return {
        ...prev,
        postureMode: "walking",
        lastCommand: "Posture: Walking",
      };
    case "sit_mode":
      return {
        ...prev,
        postureMode: "sitting",
        orbitAuto: false,
        lastCommand: "Posture: Sitting",
      };
    case "fly_mode":
      return {
        ...prev,
        postureMode: "flying",
        lastCommand: "Posture: Flying",
      };
    case "hover_mode":
      return {
        ...prev,
        postureMode: "hover",
        lastCommand: "Posture: Hovering",
      };
    case "wave_gesture":
      return {
        ...prev,
        gestureTrigger: "wave",
        lastCommand: "Gesture: Wave",
      };
    case "stop":
      return {
        ...prev,
        followMode: false,
        lockedStay: true,
        orbitAuto: false,
        lastCommand: "Stopped & locked",
      };
    case "reset":
      return {
        ...DEFAULT_AERIS_SPATIAL_STATE,
        lastCommand: "Returned to center",
      };
  }
}

export interface ParsedLanguageSwitchCommand {
  locale: "hi-IN" | "en-US" | "ja-JP" | "mr-IN" | "ko-KR";
  label: "Hindi" | "English" | "Japanese" | "Marathi" | "Korean";
  confirmation: string;
}

export function parseLanguageSwitchCommand(
  rawText: string
): ParsedLanguageSwitchCommand | null {
  const text = rawText.trim();
  if (!text) return null;
  const lower = text.toLowerCase();

  const hasSwitchIntent =
    /\b(speak|reply|talk|respond|answer|switch|change|bolo|bol|bat karo|baat karo|bolun)\b/i.test(
      lower
    ) || /(बोलो|बोल|मराठीत|हिंदीत|हिंदी में|日本語で|話して|한국어로|말해)/.test(text);
  if (!hasSwitchIntent) return null;

  if (/\bmarathi\b/i.test(lower) || /मराठी/.test(text)) {
    return {
      locale: "mr-IN",
      label: "Marathi",
      confirmation: "ठीक आहे, आता मी मराठीत बोलेन.",
    };
  }
  if (/\bhindi\b|\bhinglish\b/i.test(lower) || /हिंदी|हिन्दी/.test(text)) {
    return {
      locale: "hi-IN",
      label: "Hindi",
      confirmation: "ठीक है, अब मैं हिंदी में बात करूँगा/करूँगी।",
    };
  }
  if (/\bjapanese\b|\bnihongo\b/i.test(lower) || /日本語/.test(text)) {
    return {
      locale: "ja-JP",
      label: "Japanese",
      confirmation: "分かりました。これからは日本語で話します。",
    };
  }
  if (/\bkorean\b|\bhanguk\b/i.test(lower) || /한국어/.test(text)) {
    return {
      locale: "ko-KR",
      label: "Korean",
      confirmation: "알겠습니다. 이제 한국어로 말할게요.",
    };
  }
  if (/\benglish\b/i.test(lower) || /इंग्लिश|अंग्रेजी|英語|영어/.test(text)) {
    return {
      locale: "en-US",
      label: "English",
      confirmation: "Got it — I will speak in English now.",
    };
  }
  return null;
}

