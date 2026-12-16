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

export function parseVoiceSwitchTarget(rawText: string): "aether" | "aeris" | "mikasa" | "hinata" | "itachi" | null {
  const lower = rawText.trim().toLowerCase();
  if (!lower) return null;
  const hasVoiceIntent =
    /\b(voice|aawaz|awaz|avaj|bol|bolo|bola|speak|switch|change|use|set|select)\b/i.test(lower) ||
    /(आवाज|वॉइस|बोलो|बोला)/.test(rawText);
  if (!hasVoiceIntent) return null;
  if (/\bitachi\b/.test(lower) || /इताची/.test(rawText)) return "itachi";
  if (/\bhinata\b/.test(lower) || /हिनाता/.test(rawText)) return "hinata";
  if (/\bmikasa\b/.test(lower) || /मिकासा/.test(rawText)) return "mikasa";
  if (/\baether\b/.test(lower) || /ईथर/.test(rawText)) return "aether";
  if (/\baeris\b/.test(lower) || /एरिस/.test(rawText)) return "aeris";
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

  if (/^(hey|hi|hello|yo)\s+aether[!.\s]*$/i.test(lower) || /\bwake aether\b/.test(lower)) {
    return { kind: "app", command: "hey_aether" };
  }
  if (/^(hey|hi|hello|yo)\s+aeris[!.\s]*$/i.test(lower) || /\bwake aeris\b/.test(lower)) {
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
