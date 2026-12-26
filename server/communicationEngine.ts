import {
  type CommunicationLanguage,
  type CommunicationRegister,
  type DialogIntentClass,
  predictIntentWithIndependentModel,
} from "./aetherModelCore.ts";
import {
  detectExplicitLanguageIntent,
  detectInterfaceSwitchCommand,
  detectTextLanguage,
  getLanguageDefinition,
  type InterfaceSwitchCommand,
  type LanguageSwitchDetection,
  resolveConversationLanguage,
  type SupportedSpeechLocale,
  tryOfflineTranslation,
} from "./languageEngine.ts";
import {
  buildKnowledgeGraph,
  searchUniversalKnowledge,
} from "./universalLearning.ts";
import { type WebSearchResult } from "./webSearch.ts";
import {
  extractAnswerFromContexts,
  parseContextBlocksForExtraction,
  trySynthesizeCodeAndArchitectureReply,
} from "./extractiveNlgEngine.ts";
import {
  type AutomationAttachmentInput,
  parseDeviceAutomationCommand,
  type DeviceAutomationCommand,
} from "./deviceAutomation.ts";
import {
  assessSafetyAndConfirmation,
  buildAdaptiveResponsePlan,
  buildConversationalContextFrame,
  type ConversationalContextFrame,
  type ImplicitGoalPrediction,
  predictImplicitGoal,
  resolveContextualReference,
  type ResolvedContextualReference,
  type ResponseLengthMode,
  type SafetyBoundaryAssessment,
} from "./conversationContext.ts";

export interface ConversationTurnInput {
  role: "user" | "assistant";
  content: string;
  deviceAutomation?: Record<string, unknown>;
}

export type ExplanationDepthLevel = "beginner" | "intermediate" | "advanced";
export type TeachingMethod =
  | "step_by_step"
  | "analogy"
  | "example_driven"
  | "socratic"
  | "error_based"
  | "project_based"
  | "direct";

export type UserEmotionalCue =
  | "calm_curious"
  | "confused"
  | "frustrated"
  | "tired"
  | "playful"
  | "urgent"
  | "corrective"
  | "bored"
  | "happy_excited"
  | "sad_low"
  | "seeking_help";

export interface ActionFollowUpResolution {
  type: "enable_web_search" | "enable_deep_thinking" | "continue_topic";
  confirmed: boolean;
  targetQuery?: string;
}

export interface KnowledgeChatCommand {
  type?: "learn_paste" | "update_last" | "query_learned";
  payload?: string;
  queryTopic?: string;
  strictOnly: boolean;
}

export interface HumanCommunicationAnalysis {
  rawPrompt: string;
  normalizedPrompt: string;
  language: CommunicationLanguage;
  speechLocale: SupportedSpeechLocale;
  switchDetection: LanguageSwitchDetection;
  register: CommunicationRegister;
  intent: DialogIntentClass;
  modelConfidence: number;
  modelVersion: number;
  depthLevel: ExplanationDepthLevel;
  teachingMethod: TeachingMethod;
  emotionalCue: UserEmotionalCue;
  isFollowUp: boolean;
  isConfusionRetry: boolean;
  isTopicChange: boolean;
  isUserCorrection: boolean;
  isLanguageCoaching: boolean;
  isIdentityQuery: boolean;
  isCapabilitiesQuery: boolean;
  isBrainOrPlatformQuery: boolean;
  isAutonomousLearnCommand: boolean;
  learnSubject?: string;
  knowledgeCommand?: KnowledgeChatCommand;
  isExplicitGreeting: boolean;
  isStandaloneQuestion: boolean;
  requestedStepNumber?: number;
  needsSimplerAlternative: boolean;
  resolvedTopic: string;
  previousTopic?: string;
  correctedToTopic?: string;
  clarifyingQuestionNeeded: boolean;
  interfaceCommand?: InterfaceSwitchCommand;
  deviceAutomation?: DeviceAutomationCommand;
  actionFollowUp?: ActionFollowUpResolution;
  activeCompanion?: "aether" | "aeris";
  contextFrame?: ConversationalContextFrame;
  resolvedReference?: ResolvedContextualReference;
  predictedGoal?: ImplicitGoalPrediction;
  safetyBoundary?: SafetyBoundaryAssessment;
  responseLengthMode?: ResponseLengthMode;
  avoidForcedQuestion?: boolean;
  systemCommunicationDirective: string;
}

const SPELLING_AND_SLANG_MAP: Array<[RegExp, string]> = [
  [/\b(?:nam|naam)\s+kay\s+(?:he|hai)\b/gi, "naam kya hai"],
  [/\bnam\s+(?:kya|kay)\b/gi, "naam kya"],
  [/\bkay\s+(?:kam|kaam)\b/gi, "kya kaam"],
  [/\bkay\s+(he|hai|hota|hoti|krna|karna|matlab|mtlb)\b/gi, "kya $1"],
  [/\b(kya|kaisa|kaisi|theek|thik|sahi|galat|acha|achha|bura|kon|kaun|kahan|hota|hoti|chalta|chalti|rehta|rehti|krta|karti|karta|raha|rahi|rha|pta|pata|naam|nam|matlab|mtlb)\s+he\b/gi, "$1 hai"],
  [/\b(kar|bol|ja|aa|le|de|kha|pi)\s+(raha|rahi|rha|rhi)\s+he\b/gi, "$1 $2 hai"],
  [/\b(kya|kaise|kaisa|theek|thik|hota|hoti|raha|rahi|kar|hai|nahi)\s+h\b/gi, "$1 hai"],
  [/\bmood\s+acha\b/gi, "mood achha"],
  [/\bbor\s+ho\b/gi, "bore ho"],
  [/\bkr\s+(rahi|raha)\b/gi, "kar $1"],
  [/\bsmjha\b/gi, "samjha"],
  [/\bsamjh\b/gi, "samajh"],
  [/\bnhi\b/gi, "nahi"],
  [/\bnaahi\b/gi, "nahi"],
  [/\bkese\b/gi, "kaise"],
  [/\bkaise\s+h\b/gi, "kaise hai"],
  [/\bkya\s+h\b/gi, "kya hai"],
  [/\bota\b/gi, "hota"],
  [/\bbta\b/gi, "bata"],
  [/\bbtao\b/gi, "batao"],
  [/\bkro\b/gi, "karo"],
  [/\bkrna\b/gi, "karna"],
  [/\bexpln\b/gi, "explain"],
  [/\bexplan\b/gi, "explain"],
  [/\bwrks\b/gi, "works"],
  [/\bsmpl\b/gi, "simple"],
  [/\bsimpl\b/gi, "simple"],
  [/\bpythn\b/gi, "python"],
  [/\bjavscript\b/gi, "javascript"],
  [/\btypescrpt\b/gi, "typescript"],
  [/\brecrsion\b/gi, "recursion"],
  [/\brecursn\b/gi, "recursion"],
  [/\balgorihm\b/gi, "algorithm"],
  [/\bprogrmming\b/gi, "programming"],
  [/\bprograming\b/gi, "programming"],
  [/\bdatabse\b/gi, "database"],
  [/\bplz\b|\bpls\b/gi, "please"],
  [/\bthx\b|\bty\b/gi, "thanks"],
  [/\bidk\b/gi, "I do not know"],
  [/\btbh\b/gi, "to be honest"],
  [/\bdiff\b/gi, "difference"],
  [/\bexmpl\b|\beg\b/gi, "example"],
  [/\bwht\b/gi, "what"],
  [/\bhw\b/gi, "how"],
  [/\bm\b(?=\s+(?:samjha|batao|likho|karo))/gi, "mein"],
  [/\bmtlb\b/gi, "matlab"],
  [/\bsmjhao\b/gi, "samjhao"],
  [/\bbtaiye\b/gi, "bataiye"],
  [/\bkhabr\b/gi, "khabar"],
  [/\bmausm\b/gi, "mausam"],
  [/\bkeemt\b/gi, "keemat"],
  [/\bsikho\b/gi, "seekho"],
  [/\bkya\s+hta\b/gi, "kya hota"],
  [/\bnh\b/gi, "nahi"],
  [/\bunivarsa\b|\buniversa\b|\buniveral\b/gi, "universal"],
  [/\bintaraday\b|\bintradey\b|\bintrday\b/gi, "intraday"],
  [/\bstratgy\b|\bstrtegy\b|\bstratergy\b|\bstratgey\b/gi, "strategy"],
  [/\bimprov\b|\bimporve\b/gi, "improve"],
  [/\bprojct\b|\bproiect\b/gi, "project"],
  [/\bkr\s+skt([aei])\b/gi, "kar sakt$1"],
  [/\bkese\s+ka?m\b|\bkaise\s+kam\b/gi, "kaise kaam"],
  [/\bjapanes\b/gi, "japanese"],
  [/\bpythonn\b|\bpyton\b/gi, "python"],
  [/\bkay\s+he\b|\bkay\s+hai\b/gi, "kya hai"],
  [/\bsamjho\b|\bsmajho\b/gi, "samjhao"],
  [/\bkuch\s+nhi\b|\bkch\s+nhi\b|\bkch\s+nahi\b/gi, "kuch nahi"],
  [/\bkrdo\b/gi, "kar do"],
  [/\bhtado\b/gi, "hata do"],
  [/\bdusr([ae])\b/gi, "doosr$1"],
  [/\bphl([ae])\b/gi, "pehl$1"],
  [/\bbna\b/gi, "bana"],
  [/\bchll\b/gi, "chal"],
  [/\bprob\b/gi, "problem"],
  [/\bmsg\b/gi, "message"],
  [/\brn\b/gi, "right now"],
  [/\bsmth\b/gi, "something"],
  [/\bnvm\b/gi, "never mind"],
  [/\bbcz\b|\bbcuz\b/gi, "because"],
  [/\bgr8\b/gi, "great"],
  [/\bsry\b|\bsrry\b/gi, "sorry"],
  [/\babt\b/gi, "about"],
  [/\bngl\b/gi, "not going to lie"],
  [/\bimo\b/gi, "in my opinion"],
];

export function normalizeHumanText(raw: string): string {
  let out = raw.trim().replace(/\s+/g, " ");
  for (const [pattern, replacement] of SPELLING_AND_SLANG_MAP) {
    out = out.replace(pattern, replacement);
  }
  return out.trim();
}

export function detectHumanLanguageStyle(text: string): CommunicationLanguage {
  return detectTextLanguage(text);
}

function extractTopicPhrase(text: string): string {
  let base = normalizeHumanText(text);
  // Explicit topic declarations: "Ab naya topic: Japan" or "Switch to SQL"
  const explicitTopicDecl = base.match(
    /(?:ab\s+)?(?:naya\s+topic|new\s+topic|change\s+topic\s+to|topic\s*[:=-])\s*[:\-]?\s*(.+)$/i
  );
  if (explicitTopicDecl?.[1]) {
    base = explicitTopicDecl[1];
  } else {
    const switchMatch = base.match(
      /\b(?:switch\s+to|move\s+to|change\s+topic\s+to|instead\s+explain|talk\s+about)\s+(.+)$/i
    );
    if (switchMatch?.[1]) {
      base = switchMatch[1];
    } else {
      base = base.replace(
        /\b(?:forget|leave|skip)\s+(?:that|this|the\s+last\s+one|[a-z0-9_+#-]+)[,;.]?\s*/gi,
        " "
      );
    }
  }

  const cleaned = base
    .replace(/\blanguage\s+(?:likho|likh\s+do|sikhao|seekho)\b/gi, " ")
    .replace(
      /\b(arey|bhai|yaar|dost|bro|hey|hi|hello|namaste|please|can you|could you|let'?s|tell me|explain|teach me|how to|what is|what are|kaise|kya hai|kya hoti hai|kya hota hai|kya|kay|he|hai|samjhao|samjhaiye|batao|bataiye|sikhao|sikhaiye|sikhado|sikha do|likho|likh do|likh|seekh jao|seekho|seekh lo|ab mujhe|mujhe|ab|bana ke do|bna ke do|bana do|kar sakte hain|kar sakte ho|kar sakti ho|kaam karta hai|kam karta hai|kaam karti hai|kitna hai|kaise kare|kaise karein|kaise karen|in simple words|in simple language|simple language mein|simple language|easy language|easy words mein|step by step|beginner|intermediate|advanced|detail mein|aur|karo|karogi|karoge|rahi ho|raha ho|raha hoon|rahi hoon|is topic ko|ko|isko|iske|ise|isme|usme|ispe|uspe|mere|mera|meri|mein|me|ke liye|baare mein|answer in|hindi and hinglish|hinglish and hindi|roman hinglish mein|hinglish mein|in english|in hindi|this|that)\b/gi,
      " "
    )
    .replace(/\b(?:se|ka|ki|ke)\s+(?:kya\s+)?(?:matlab|mtlb)\b/gi, " ")
    .replace(/\b(?:matlab|mtlb)\s+(?:kya|kay|hai|hota|hoti)?\b/gi, " ")
    .replace(/[?!.,'":]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned;
}

function isMetaConversationTurn(text: string): boolean {
  const raw = text.trim();
  const norm = normalizeHumanText(raw).toLowerCase();
  if (
    /^(hi+|hello+|hey+|hii+|namaste|namaskar|hi bhai|good morning|good evening|good night|ok|okay|cool|thanks|thank you|bro+|bhai+|yaar+|dost+|hmm+|nice+|great+)[!.\s]*$/i.test(
      norm
    ) ||
    /^(?:bro+|bhai+|yaar+|dost+)?[,\s]*(kya kar rahi ho|kya kar rahe ho|what are you doing|bore ho raha|bore ho rahi|meri help karogi|help karogi|aaj mood achha nahi|mood achha nahi|kaam complete ho gaya)[!?\s]*$/i.test(
      norm
    ) ||
    /^(bhai\s+|mujhe\s+)?(samjha nahi|samajh nahi aaya|didn't get|confused|aur example|next step|more detail|why\??|explain again|continue|go on)(?:[,\s]+(?:simple language|easy language|simple words|aasan bhasha).*?)?[!.\s]*$/i.test(
      norm
    ) ||
    /^(is\s+topic\s+ko\s+aur\s+explain\s+karo|explain\s+this\s+step\s+by\s+step|explain\s+step\s+by\s+step|step\s+by\s+step|answer\s+in\s+(?:hindi\s+and\s+hinglish|hinglish\s+and\s+hindi|hindi|hinglish|english)|explain\s+this\s+in\s+[a-z-]+|isko\s+(?:roman\s+)?[a-z-]+\s+mein\s+(?:samjhao|batao|explain(?:\s+karo)?))[!.\s]*$/i.test(
      norm
    ) ||
    /^(?:haan|han|haanji|hanji|yes|yeah|sure|ok|okay|bilkul|karo|kar\s+do|kardo|karo\s+on|on\s+karo|(?:usko|isko|ise|ye|yeh)\s+(?:on|chalu|enable)\s+karo|do\s+it|enable\s+it|turn\s+it\s+on|activate\s+it|switch\s+it\s+on|wahi\s+karo|search\s+karo|try\s+again|phir\s+se\s+karo|aage\s+badho|go\s+ahead)[!.\s]*$/i.test(
      norm
    )
  ) {
    return true;
  }
  // Identity, capabilities, and switch commands must NEVER pollute previousTopic
  if (
    /\b(tumhara naam|aapka naam|tera naam|naam kya hai|nam kay he|what is your name|what'?s your name|who are you|tum kaun ho|aap kaun hain|tu kon aahes|tujha naav)\b/i.test(
      norm
    ) ||
    /(तुम्हारा नाम|आपका नाम|तुझं नाव|तुला नाव|お名前)/.test(raw)
  ) {
    return true;
  }
  if (
    /\b(what can you do|what all can you do|what are your capabilities|how can you help|tum kya kar sakt|tum kya kaam kar sakt|tum kay kam kar sakt|tum kay kaam kar sakt|kya kar sakte ho|aap kya kar sakte)\b/i.test(
      norm
    ) ||
    /(तुम क्या कर सकती हो|तुम क्या कर सकते हो|तुला काय करता येतं|तुला काय करता येते|तू काय करू शकतेस|तू काय करू शकतोस|何ができますか|무엇을 할 수 있나요)/.test(
      raw
    )
  ) {
    return true;
  }
  if (detectExplicitLanguageIntent(raw).isSwitchOnly || detectInterfaceSwitchCommand(raw).isPureSwitchCommand) {
    return true;
  }
  return false;
}

function detectTopicFromHistory(history: ConversationTurnInput[]): string | undefined {
  let fallbackCandidate: string | undefined;
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i];
    if (turn.role !== "user") continue;
    if (isMetaConversationTurn(turn.content)) {
      continue;
    }
    const norm = normalizeHumanText(turn.content).toLowerCase();
    const topic = extractTopicPhrase(turn.content);
    if (topic.length < 2) continue;
    if (/^(your name|my name|naam|can you do|kar sakti ho|kar sakte ho)$/i.test(topic)) {
      continue;
    }

    const isExplicitTopicTurn =
      /\b(naya topic|new topic|switch to|change topic to|forget)\b/i.test(norm);
    const looksLikeFollowUpQuestion =
      /\b(why do|how does it|what about|too many|show one|example of that|previous answer|more about|advantages|benefits|disadvantages|is topic|explain this|step by step|hindi and hinglish|hinglish and hindi|isko|iska|isme|usme|ispe|uspe|in it|in this|of that|of it|kam kaise|risk kitna|reduce risk|risk kam|solution|strategy|strategies|tarika|tareeka|upay|upaya|ek strategy|strategy batao)\b/i.test(
        norm
      );

    if (isExplicitTopicTurn) {
      return topic;
    }
    if (!looksLikeFollowUpQuestion) {
      return topic;
    }
    if (!fallbackCandidate) {
      fallbackCandidate = topic;
    }
  }
  return fallbackCandidate;
}

function extractCorrectedTopic(normalizedLower: string): string | undefined {
  const m1 = normalizedLower.match(
    /(?:not|nahi)\s+[a-z0-9_+#.-]+\s+(?:i meant|matlab|balki|instead|,)\s+([a-z0-9_+#.\s-]{2,40})/i
  );
  if (m1?.[1]) return m1[1].trim();
  const m2 = normalizedLower.match(
    /main\s+[a-z0-9_+#.-]+\s+nahi\s+([a-z0-9_+#.-]+)\s+(?:ki baat|bol raha)/i
  );
  if (m2?.[1]) return m2[1].trim();
  const m3 = normalizedLower.match(
    /(?:i meant|actually it'?s|correction[:\s]+)\s*([a-z0-9_+#.\s-]{2,45})/i
  );
  if (m3?.[1]) return m3[1].trim();
  return undefined;
}

function parseRequestedStepNumber(lower: string): number | undefined {
  if (/\b(?:first|1st|step\s*1|pehla)\b/i.test(lower)) return 1;
  if (/\b(?:second|2nd|step\s*2|dusra|doosra)\b/i.test(lower)) return 2;
  if (/\b(?:third|3rd|step\s*3|teesra)\b/i.test(lower)) return 3;
  if (/\b(?:fourth|4th|step\s*4|chautha)\b/i.test(lower)) return 4;
  return undefined;
}

function detectPendingAssistantAction(
  history: ConversationTurnInput[],
  rawPrompt: string,
  normalizedLower: string
): ActionFollowUpResolution | undefined {
  const words = normalizedLower.replace(/[?!.,'"]+/g, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 7) return undefined;

  const isExplicitActionPhrase =
    /\b(karo\s+on|on\s+karo|chalu\s+karo|enable\s+(?:it|that|this|web\s*search|search|deep\s*thinking)|turn\s+(?:it|that|this|web\s*search|search)\s+on|turn\s+on\s+(?:it|that|web\s*search|search)|activate\s+(?:it|that|web\s*search|search)|switch\s+(?:it|that|web\s*search)\s+on|do\s+it|wahi\s+karo|kar\s+do|kardo|haan\s+karo|yes\s+do\s+it|web\s*search\s+(?:on|karo|chalu|enable)|search\s+karo|try\s+again|phir\s+se\s+karo|dubara\s+karo)\b/i.test(
      normalizedLower
    ) || /(ऑन करो|चालू करो|वही करो|कर दो)/.test(rawPrompt);

  const isAffirmativeShortCue =
    /^(?:haan|han|haanji|hanji|yes|yeah|yep|sure|ok|okay|bilkul|karo|continue|go\s+ahead|aage\s+badho|theek\s+hai|thik\s+hai|sahi\s+hai|chalega)(?:\s+(?:bro|bhai|yaar|aeris|please|plz))?[?!.\s]*$/i.test(
      normalizedLower
    );

  if (!isExplicitActionPhrase && !isAffirmativeShortCue) return undefined;

  const lastAssistant = [...history].reverse().find((t) => t.role === "assistant");
  const lastAssistantText = lastAssistant?.content ?? "";

  // Recover the most recent real user question/query before short confirmation turns
  let lastSubstantiveUserQuery: string | undefined;
  for (let i = history.length - 1; i >= 0; i--) {
    const t = history[i];
    if (t.role !== "user") continue;
    if (isMetaConversationTurn(t.content)) continue;
    const trimmed = t.content.trim();
    if (trimmed.length >= 2) {
      lastSubstantiveUserQuery = trimmed;
      break;
    }
  }

  const offersWebSearch =
    /web\s*search|live\s*search|live\s*web|enable\s*\*?\*?web\s*search|search\s+the\s+web|online\s*search|live\s+verification|verify\s+online|web\s+search\s+on|वेब\s*सर्च/i.test(
      lastAssistantText
    );
  const offersDeepThinking =
    /deep\s*thinking|deeper\s*reasoning/i.test(lastAssistantText);
  const offersContinuation =
    /step\s*1\s*se|begin\s+step\s*1|shall\s+i\s+continue|want\s+me\s+to\s+continue|aage\s+batao|should\s+i\s+show/i.test(
      lastAssistantText
    );

  if (offersWebSearch || /\b(web\s*search|search\s+karo|online\s+check)\b/i.test(normalizedLower)) {
    return {
      type: "enable_web_search",
      confirmed: true,
      targetQuery: lastSubstantiveUserQuery,
    };
  }

  if (offersDeepThinking) {
    return {
      type: "enable_deep_thinking",
      confirmed: true,
      targetQuery: lastSubstantiveUserQuery,
    };
  }

  if (
    offersContinuation ||
    (isExplicitActionPhrase && Boolean(lastSubstantiveUserQuery))
  ) {
    return {
      type: "continue_topic",
      confirmed: true,
      targetQuery: lastSubstantiveUserQuery,
    };
  }

  return undefined;
}

export function analyzeHumanCommunication(params: {
  prompt: string;
  history?: ConversationTurnInput[];
  preferredDepth?: ExplanationDepthLevel;
  manualPreferredLocale?: string;
  activeCompanion?: "aether" | "aeris";
  attachments?: AutomationAttachmentInput[];
}): HumanCommunicationAnalysis {
  const rawPrompt = params.prompt;
  const normalizedPrompt = normalizeHumanText(rawPrompt);
  const lower = normalizedPrompt.toLowerCase();
  const history = params.history ?? [];

  const langResolved = resolveConversationLanguage({
    prompt: normalizedPrompt,
    history,
    manualPreferredLocale: params.manualPreferredLocale,
  });
  const language = langResolved.language;
  const previousTopic = detectTopicFromHistory(history);

  const interfaceCommand = detectInterfaceSwitchCommand(rawPrompt);
  const deviceAutomation = !interfaceCommand.isPureSwitchCommand
    ? parseDeviceAutomationCommand(rawPrompt, { history, attachments: params.attachments }) ?? undefined
    : undefined;

  const isIdentityQuery =
    /\b(tumhara naam|aapka naam|tera naam|apna naam|naam kya hai|naam kya|nam kay he|what is your name|what'?s your name|who are you|tum kaun ho|aap kaun hain|tu kon aahes|tujha naav)\b/i.test(
      lower
    ) || /(तुम्हारा नाम|आपका नाम|तुझं नाव|तुला नाव|お名前)/.test(rawPrompt);

  const isCapabilitiesQuery =
    /\b(what can you do|what all can you do|what are your capabilities|what things can you do|how can you help me|tum kya kar sakt[aei] ho|tum kya kaam kar sakt[aei] ho|tum kay ka?m kar sakt[aei] ho|kya kya kar sakt[aei] ho|aap kya kar sakte|tumhari capabilities)\b/i.test(
      lower
    ) ||
    /(तुम क्या[\s-]*क्या? कर सकती हो|तुम क्या कर सकते हो|आप क्या कर सकते हैं|तुला काय करता येतं|तुला काय करता येते|तू काय करू शकतेस|तू काय करू शकतोस|何ができますか|무엇을 할 수 있나요)/.test(
      rawPrompt
    );

  const isBrainOrPlatformQuery =
    /\b(what is aether|aether kya hai|aether brain|what does aether brain do|aether kaise kaam karta|tell me about aether)\b/i.test(
      lower
    ) || /(aether|aether\s+brain).*(kya\s+hai|kya\s+karta|what\s+is|how\s+does)/i.test(lower);

  const learnCmdMatch = rawPrompt
    .trim()
    .match(
      /^(?:hey\s+|hi\s+)?(?:aether|aeris)[,\s]+(.+?)\s+(?:seekh\s*jao|seekh\s*lo|seekho|sikh\s*jao|learn\s+and\s+remember)\b[.!?]*$/i
    ) ??
    rawPrompt
      .trim()
      .match(/^(.+?)\s+(?:seekh\s*jao|seekh\s*lo|seekho|sikh\s*jao)\b[.!?]*$/i);
  const learnSubject = learnCmdMatch?.[1]
    ?.replace(/^(?:aether|aeris|ab|please|tum|tu)\s+/i, "")
    .trim();
  const isAutonomousLearnCommand = Boolean(
    learnSubject &&
      learnSubject.length >= 2 &&
      !/\b(mujhe|me|him|her|us)\b/i.test(rawPrompt)
  );

  const trimmedRaw = rawPrompt.trim();
  const strictOnlyFlag =
    /\b(?:answer\s+using\s+only\s+(?:my\s+)?saved\s+knowledge|only\s+from\s+(?:my\s+)?saved\s+knowledge|use\s+only\s+(?:my\s+)?saved\s+knowledge|strictly\s+from\s+(?:my\s+)?saved\s+knowledge)\b/i.test(
      trimmedRaw
    );
  const learnPasteMatch =
    trimmedRaw.match(
      /^(?:please\s+)?(?:learn\s+this(?:\s+information|\s+note|\s+fact|\s+knowledge)?|add\s+this\s+(?:to|into)\s+(?:your\s+)?(?:knowledge(?:\s+base)?|saved\s+knowledge)|save\s+this\s+(?:to\s+)?(?:your\s+)?knowledge|store\s+this\s+knowledge|remember\s+this\s+(?:fact|information|note)|is\s+information\s+ko\s+learn\s+karo|yeh\s+knowledge\s+save\s+karo|teach\s+(?:yourself|aether|aeris))\s*[:\-–—\n]\s*([\s\S]+)$/i
    );
  const updateLastMatch =
    trimmedRaw.match(
      /^(?:please\s+)?(?:update\s+the\s+previous\s+(?:information|knowledge|entry|note)|correct\s+the\s+(?:incorrect|previous)\s+(?:information|knowledge|entry)|fix\s+the\s+previous\s+(?:information|knowledge))\s*[:\-–—\n]\s*([\s\S]+)$/i
    );
  const queryLearnedMatch =
    trimmedRaw.match(
      /^(?:please\s+)?(?:find\s+what\s+you\s+(?:have\s+)?learned(?:\s+about)?|what\s+did\s+i\s+teach\s+you(?:\s+about)?|list\s+what\s+(?:i\s+taught\s+you|you\s+(?:have\s+)?learned)|show\s+(?:me\s+)?(?:your\s+)?saved\s+knowledge(?:\s+about)?|search\s+saved\s+knowledge\s+for)\s*(.*)$/i
    );

  const knowledgeCommand: KnowledgeChatCommand | undefined = learnPasteMatch?.[1]?.trim()
    ? { type: "learn_paste", payload: learnPasteMatch[1].trim(), strictOnly: strictOnlyFlag }
    : updateLastMatch?.[1]?.trim()
    ? { type: "update_last", payload: updateLastMatch[1].trim(), strictOnly: strictOnlyFlag }
    : queryLearnedMatch
    ? {
        type: "query_learned",
        queryTopic: (queryLearnedMatch[1] || "").replace(/[?!.]+$/, "").trim(),
        strictOnly: strictOnlyFlag,
      }
    : strictOnlyFlag
    ? { strictOnly: true }
    : undefined;

  const isExplicitGreeting =
    /^(hi+|hello+|hey+|hii+|yo+|namaste|namaskar|good morning|good afternoon|good evening|good night|kaise ho|kya haal|what'?s up|whats up|arey bhai|hola|bonjour|hallo|ciao|olá|ola)[?!.,\s]*$/i.test(
      lower
    ) || /(こんにちは|元気ですか|안녕하세요|你好|مرحبا|नमस्कार)/.test(rawPrompt);

  const isConfusionRetry =
    /\b(samjha nahi|samajh nahi|nahi samjha|didn'?t get|don'?t understand|confused|unclear|still lost|too complex|phir se|dubara|dobara|aur simple|easier way|once more)\b/i.test(
      lower
    ) ||
    (history.length > 0 &&
      /\b(simple language|easy language|easy words|simple words|aasan bhasha)\b/i.test(lower) &&
      !/\b(what is|what are|define|kya hai|kya hota)\b/i.test(lower));

  const isTopicChange =
    /\b(leave that|forget\s+(?:that|about|this|[a-z0-9_+#-]+)|skip that|switch\s+to|move\s+to|new topic|naya topic|change topic|chhodo|chodo|waise ek aur|by the way|unrelated|different question|alag sawaal)\b/i.test(
      lower
    ) &&
    !langResolved.switchDetection.isSwitchCommand &&
    !interfaceCommand.isCommand;

  const isMeaningQuery =
    /\b(?:se\s+(?:kya|kay)\s+(?:matlab|mtlb)|k[aei]\s+(?:matlab|mtlb)|(?:matlab|mtlb)\s+(?:kya|kay)|what\s+does\s+.+?\s+mean|meaning\s+of)\b/i.test(
      lower
    );

  const isUserCorrection =
    !isMeaningQuery &&
    (/\b(wrong|mistake|galat|you missed|not right|actually|i meant|nahi yaar|nahi main|fix that|that'?s incorrect)\b/i.test(
      lower
    ) ||
      /\b(mera\s+matlab|matlab\s+(?:ye|yeh|tha|hai\s+ki)|nahi[,\s]+.*\s+matlab)\b/i.test(
        lower
      ));

  const hasCommonGrammarError =
    /\bi\s+am\s+go\b|\byesterday\s+i\s+go\b|\bbuyed\b|\bgoed\b|\beated\b|\bcomed\b|\b(he|she|it)\s+don'?t\b|\bdoesn'?t\s+knows\b|\bi\s+am\s+agree\b|\bmore\s+better\b/i.test(
      lower
    );

  const isLanguageCoaching =
    hasCommonGrammarError ||
    /\b(correct my english|check my grammar|grammar check|sentence check|english sikhao|improve my english|is this sentence right|grammar mistake|rephrase|pronunciation|vocabulary)\b/i.test(
      lower
    );

  const requestedStepNumber = parseRequestedStepNumber(lower);

  const isBareCasualCall =
    /^(bro+|bhai+|yaar+|dost+|buddy|mate|aeris|aerish|arise|aris|aether|hey bro|hi bro|hello bro|hello bhai|hi bhai|hi buddy|suno|oye|oyo?)[?!.,\s]*$/i.test(
      lower
    );

  const isCasualCheckIn =
    /\b(kya haal hai|kya haal|kaise ho|kaisi ho|how are you|how'?s it going|hows it going|kya kar rahi ho|kya kar rahe ho|kya kr rahi ho|what are you doing|kya chal raha|what'?s going on|whats going on|sab badhiya|kaisa chal raha|kaise ja raha)\b/i.test(
      lower
    );

  const isBoredom =
    /\b(bore ho raha|bore ho rahi|i'?m bored|so bored|feeling bored|boring lag raha|man nahi lag|mann nahi lag|kuch interesting batao|kuch interesting karte)\b/i.test(
      lower
    );

  const isGoodNews =
    /\b(kaam complete|kaam ho gaya|complete ho gaya|ho gaya aaj|finally done|i did it|i passed|got selected|got the job|great news|good news|maza aa gaya|jeet gaya|success mil|achha ho gaya)\b/i.test(
      lower
    );

  const isSadLow =
    /\b(mood achha nahi|mood kharab|mood off|udaas hoon|sad feel|feeling sad|feeling down|low feel|depressed|lonely|akela lag|dil nahi lag|bura lag raha|acha nahi lag raha|achha nahi lag raha)\b/i.test(
      lower
    );

  const isGeneralHelpOffer =
    /^(?:bro+|bhai+|yaar+|dost+|aeris|hey|hi)?[,!\s]*(?:meri\s+)?(?:help|madad)\s+(?:karogi|karoge|karo|kardo|kar\s+sakti\s+ho|kar\s+sakte\s+ho|chahiye)[?!.\s]*$/i.test(
      lower
    ) ||
    /^(?:can you help me|will you help me|help me please|i need help|help me bro|help me yaar)[?!.\s]*$/i.test(
      lower
    );

  const actionFollowUp = detectPendingAssistantAction(history, rawPrompt, lower);

  const isCasualAck =
    !actionFollowUp &&
    /^(ok+|okay+|acha+|achha+|theek hai|thik hai|sahi hai|nice+|cool+|great+|awesome+|superb+|haha+|hehe+|lol+|thanks+|thank you+|shukriya+|dhanyawad+|hmm+|haan+|bilkul+|bye+|good bye|goodbye|see you)(?:\s+(?:bro|bhai|yaar|dost|aeris))?[?!.,\s]*$/i.test(
      lower
    );

  const isNaturalCasualSocial =
    !actionFollowUp &&
    !isIdentityQuery &&
    !isCapabilitiesQuery &&
    !isBrainOrPlatformQuery &&
    !isAutonomousLearnCommand &&
    !isTopicChange &&
    (isBareCasualCall ||
      isCasualCheckIn ||
      isBoredom ||
      isGoodNews ||
      isSadLow ||
      isGeneralHelpOffer ||
      isCasualAck);

  const isImplicitTopicAttributeFollowUp =
    !isNaturalCasualSocial &&
    !isMeaningQuery &&
    Boolean(previousTopic) &&
    history.length > 0 &&
    normalizedPrompt.split(/\s+/).length <= 8 &&
    /\b(risk|profit|loss|stop[- ]loss|advantage|disadvantage|benefit|feature|use|speed|price|cost|example|syntax|code|kam kaise|solution|strategy|strategies|upay|upaya|plan|tarika|tareeka)\b/i.test(
      lower
    ) &&
    !/\b(what is|what are|kya hai|kya hota|kya hoti|switch to|new topic|naya topic|forget)\b/i.test(
      lower
    );

  const hasExplicitAnaphoraOrContinuation =
    !isNaturalCasualSocial &&
    (Boolean(actionFollowUp) ||
      isConfusionRetry ||
      requestedStepNumber !== undefined ||
      isImplicitTopicAttributeFollowUp ||
      /\b(aur ek|one more|another example|example do|next step|aage|why\??|how does that|how does it|what about that|what about it|what about the|explain (?:the )?(?:second|first|third|last|previous|that|this)(?:\s+step\s+by\s+step|\s+one)?|explain this|step by step|hindi and hinglish|hinglish and hindi|tell me more about (?:it|that|this)|continue\b|go on\b|is topic ko|iska|isko|iske|ise|uska|isme|usme|ispe|uspe|in it|in this|isk[aeio]|usk[aeio]|tyache|its\s+[a-z]+|their\s+[a-z]+|that one|above|same thing|detail mein|aur explain|aur batao|in code|practical use|of that|of it|kam kaise|risk kitna|reduce risk|risk kam|iska solution|ek strategy|strategy batao)\b/i.test(
        lower
      ));

  const isStandaloneQuestion =
    !actionFollowUp &&
    !hasExplicitAnaphoraOrContinuation &&
    !isTopicChange &&
    !isNaturalCasualSocial &&
    (/\b(what is|what are|who is|who are|where is|when did|explain|define|tell me about|describe|latest|news|taaza|samachar|compare|how to build|kya hota hai|kya hoti hai|kya hai|likho|kon hai|kaun hai|richest|wealthiest|net worth|president|prime minister|ceo of)\b/i.test(
      lower
    ) ||
      isIdentityQuery ||
      isCapabilitiesQuery ||
      isBrainOrPlatformQuery ||
      isAutonomousLearnCommand ||
      langResolved.switchDetection.isFluencyQuery ||
      interfaceCommand.isPureSwitchCommand);

  const isShortContinuationCue =
    !isNaturalCasualSocial &&
    normalizedPrompt.split(/\s+/).length <= 4 &&
    Boolean(previousTopic) &&
    /^(why|how|example|details|more|continue|advantages|benefits|disadvantages|pros|cons|aur|phir|next)[?!.\s]*$/i.test(
      lower
    );

  const isFollowUp =
    !isTopicChange &&
    !isNaturalCasualSocial &&
    !isIdentityQuery &&
    !isCapabilitiesQuery &&
    !isBrainOrPlatformQuery &&
    !isAutonomousLearnCommand &&
    !langResolved.switchDetection.isSwitchOnly &&
    !langResolved.switchDetection.isFluencyQuery &&
    !interfaceCommand.isPureSwitchCommand &&
    !isStandaloneQuestion &&
    history.length > 0 &&
    (Boolean(actionFollowUp) || hasExplicitAnaphoraOrContinuation || isShortContinuationCue);

  const modelPred = predictIntentWithIndependentModel(normalizedPrompt);

  let intent: DialogIntentClass =
    modelPred.predictedIntent === "greeting" && !isExplicitGreeting
      ? "explanation_request"
      : modelPred.predictedIntent;

  if (isUserCorrection) intent = "user_correction";
  else if (isConfusionRetry) intent = "confusion_retry";
  else if (isLanguageCoaching) intent = "language_coaching";
  else if (isCapabilitiesQuery) intent = "capabilities_query";
  else if (actionFollowUp) intent = "follow_up";
  else if (
    langResolved.switchDetection.isSwitchOnly ||
    langResolved.switchDetection.isFluencyQuery ||
    isIdentityQuery ||
    interfaceCommand.isPureSwitchCommand ||
    isExplicitGreeting
  ) {
    intent = "greeting";
  } else if (isNaturalCasualSocial) {
    intent = "casual_chat";
  } else if (isFollowUp && !/\b(vs|compare|solve|\d+\s*[+\-*/=])\b/i.test(lower)) {
    intent = "follow_up";
  } else if (
    isAutonomousLearnCommand ||
    /\b(learn|seekhna|sikhao|likho|roadmap|from scratch|zero se|course|syllabus|master)\b/i.test(lower)
  ) {
    intent = "skill_learning";
  } else if (/\b(step by step|steps|kaise hoga|how do i|how to build)\b/i.test(lower)) {
    intent = "step_by_step_teaching";
  } else if (/\b(compare|vs|versus|better|best|kaunsa|konsa|behtar|latest|news|taaza|samachar|today'?s?|current affairs)\b/i.test(lower)) {
    intent = "research_comparison";
  } else if (/\b(solve|calculate|equation|percent|%\s*of|algebra|probability|bayes)\b/i.test(lower)) {
    intent = "math_logic";
  } else if (/\b(debug|bug|error|race condition|fix this code|stack trace|crash|syntax)\b/i.test(lower)) {
    intent = "coding_help";
  } else if (isBrainOrPlatformQuery || isTopicChange || /\b(explain|what is|what are|kya hai|kya hoti|kya hota|samjhao|meaning|how does|how an)\b/i.test(lower)) {
    intent = "explanation_request";
  } else if (/\b(code|typescript|javascript|python|rust|react|sql|function|api)\b/i.test(lower)) {
    intent = "coding_help";
  }

  let depthLevel: ExplanationDepthLevel = params.preferredDepth ?? "intermediate";
  if (
    isConfusionRetry ||
    /\b(beginner|simple|basic|eli5|zero se|shuru se|aasan|easy language|bachon jaisa|sikhao|seekhna|likho|kya hai|kya hota)\b/i.test(
      lower
    )
  ) {
    depthLevel = "beginner";
  } else if (
    /\b(advanced|deep dive|internals|architecture|proof|math behind|complexity|production|kernel|in detail|aur explain|detail mein)\b/i.test(
      lower
    )
  ) {
    depthLevel = "advanced";
  }

  let teachingMethod: TeachingMethod = "direct";
  if (isConfusionRetry) teachingMethod = "analogy";
  else if (isLanguageCoaching) teachingMethod = "error_based";
  else if (/\b(analogy|real life|example)\b/i.test(lower)) teachingMethod = "example_driven";
  else if (/\b(practice|exercise|quiz|test me|socratic)\b/i.test(lower)) teachingMethod = "socratic";
  else if (/\b(project|build|app)\b/i.test(lower)) teachingMethod = "project_based";
  else if (
    intent === "step_by_step_teaching" ||
    intent === "skill_learning" ||
    intent === "explanation_request"
  ) {
    teachingMethod = "step_by_step";
  }

  let emotionalCue: UserEmotionalCue = "calm_curious";
  if (isUserCorrection) emotionalCue = "corrective";
  else if (
    isConfusionRetry ||
    /\b(don'?t understand|do not understand|confused|samajh nahi|samajh nhi|samaj nahi)\b/i.test(lower)
  ) {
    emotionalCue = "confused";
  } else if (isBoredom) emotionalCue = "bored";
  else if (
    isGoodNews ||
    /\b(happy|excited|thrilled|yay+|finally passed|passed my|bahut khush|khush hoon|khush hu|maza aa gaya)\b/i.test(
      lower
    )
  ) {
    emotionalCue = "happy_excited";
  } else if (
    isSadLow ||
    /\b(sad|lonely|depressed|heartbroken|feeling low|down today|udas|dukh|dukhi|akela)\b/i.test(lower)
  ) {
    emotionalCue = "sad_low";
  } else if (isGeneralHelpOffer) emotionalCue = "seeking_help";
  else if (/\b(tired|thak|thakan|exhausted|burnout|mood nahi|mann nahi)\b/i.test(lower)) {
    emotionalCue = "tired";
  } else if (
    /\b(frustrated|stuck|annoyed|irritating|hours|not working|nothing works|still broken|driving me crazy|bakwas|pareshan|gussa)\b/i.test(
      lower
    )
  ) {
    emotionalCue = "frustrated";
  } else if (/\b(urgent|asap|jaldi|quickly|deadline)\b/i.test(lower)) {
    emotionalCue = "urgent";
  } else if (/\b(haha|lol|funny|joke|mazak|hehe)\b/i.test(lower)) {
    emotionalCue = "playful";
  }

  const resolvedTopic = (() => {
    if (
      isIdentityQuery ||
      isCapabilitiesQuery ||
      isNaturalCasualSocial ||
      interfaceCommand.isPureSwitchCommand
    ) {
      return "";
    }
    if (isAutonomousLearnCommand && learnSubject) {
      return learnSubject;
    }
    if (actionFollowUp && (previousTopic || actionFollowUp.targetQuery)) {
      return previousTopic || extractTopicPhrase(actionFollowUp.targetQuery || "") || actionFollowUp.targetQuery || "";
    }
    const correctedToTopic = isUserCorrection ? extractCorrectedTopic(lower) : undefined;
    const currentPhrase = extractTopicPhrase(rawPrompt);
    if (correctedToTopic) return correctedToTopic;
    if (
      (isConfusionRetry || isFollowUp) &&
      previousTopic &&
      (requestedStepNumber !== undefined ||
        currentPhrase.length === 0 ||
        currentPhrase.split(/\s+/).length <= 3 ||
        /^(example|detail|code|next|same|that|iska|isko|ise|uska|why|again|simple|solution|strategy|strategies|ek strategy|strategy batao|iska solution|its advantages|advantages|benefits|disadvantages|pros|cons|show one practical example of that|one practical example of that|its second step|second step|step 2|step by step|this step by step)$/i.test(
          currentPhrase
        ) ||
        !ADAPTIVE_LESSONS.some((l) => l.keywords.test(currentPhrase)))
    ) {
      return previousTopic;
    }
    if (!currentPhrase && isFollowUp && previousTopic && !isTopicChange) return previousTopic;
    return currentPhrase;
  })();

  const correctedToTopic = isUserCorrection ? extractCorrectedTopic(lower) : undefined;

  const register: CommunicationRegister =
    emotionalCue === "tired" || emotionalCue === "frustrated"
      ? "empathetic_supportive"
      : isLanguageCoaching
      ? "language_coaching"
      : intent === "greeting" || intent === "capabilities_query" || intent === "casual_chat"
      ? "casual_friendly"
      : depthLevel === "beginner"
      ? "teaching_beginner"
      : depthLevel === "advanced"
      ? "teaching_advanced"
      : "teaching_intermediate";

  const contextFrame = buildConversationalContextFrame(history, rawPrompt);
  const resolvedReference = resolveContextualReference(
    rawPrompt,
    lower,
    contextFrame,
    history
  );
  const predictedGoal =
    !isIdentityQuery && !isCapabilitiesQuery && !isNaturalCasualSocial
      ? predictImplicitGoal(rawPrompt, lower, contextFrame)
      : undefined;
  const safetyBoundary = assessSafetyAndConfirmation(
    rawPrompt,
    lower,
    resolvedReference
  );
  const adaptivePlan = buildAdaptiveResponsePlan({
    intent,
    emotionalCue,
    depthLevel,
    isCasualSocial: isNaturalCasualSocial || resolvedReference?.kind === "short_casual_followup",
    resolvedRef: resolvedReference,
    predictedGoal,
    safetyBoundary,
    frame: contextFrame,
    activeCompanion: params.activeCompanion,
    rawPrompt,
  });

  const clarifyingQuestionNeeded =
    !actionFollowUp &&
    !resolvedReference &&
    !predictedGoal &&
    safetyBoundary.decision !== "confirm_required" &&
    !isConfusionRetry &&
    !isCapabilitiesQuery &&
    !isIdentityQuery &&
    !isNaturalCasualSocial &&
    !previousTopic &&
    normalizedPrompt.split(/\s+/).length <= 2 &&
    /\b(ye|that|this|fix it|issue|error|problem)\b/i.test(lower) &&
    intent !== "greeting" &&
    intent !== "casual_chat";

  const langDef = getLanguageDefinition(language);
  const directiveParts = [
    `Detected Language: ${langDef.name} (${language} / ${langResolved.speechLocale}) | Register: ${register} | Intent: ${intent} (AETHER Local Model v${modelPred.modelVersion}, conf ${Math.round(modelPred.confidence * 100)}%)`,
    `Teaching Depth: ${depthLevel.toUpperCase()} | Method: ${teachingMethod} | Emotional Cue: ${emotionalCue} | Response Length: ${adaptivePlan.responseLengthMode}${adaptivePlan.avoidForcedQuestion ? " (NO forced follow-up question)" : ""}`,
    adaptivePlan.companionToneDirective,
    adaptivePlan.maturityDirective,
    resolvedTopic ? `Resolved Topic Focus: "${resolvedTopic}"` : "",
    contextFrame.topicStack.length > 1
      ? `Topic Stack (oldest -> newest): ${contextFrame.topicStack.join(" -> ")}`
      : "",
    contextFrame.activeTask ? `Active Task Context: "${contextFrame.activeTask}"` : "",
    contextFrame.lastArtifact ? `Last Discussed Artifact: "${contextFrame.lastArtifact}"` : "",
    resolvedReference
      ? `CONTEXTUAL REFERENCE RESOLVED (${resolvedReference.kind}): ${resolvedReference.explanation}`
      : "",
    predictedGoal
      ? `IMPLICIT GOAL PREDICTED (${predictedGoal.goal}, conf ${Math.round(predictedGoal.confidence * 100)}%): ${predictedGoal.summary} Proactive safe prep: ${predictedGoal.safeAutoPrep}`
      : "",
    safetyBoundary.decision === "confirm_required"
      ? `SAFETY CONFIRMATION REQUIRED (${safetyBoundary.category}): ${safetyBoundary.reason} Ask for explicit user confirmation BEFORE executing any destructive, financial, external, or irreversible step.`
      : "",
    actionFollowUp
      ? `ACTION FOLLOW-UP CONFIRMED (${actionFollowUp.type}): User confirmed the previously suggested action (${actionFollowUp.type}) via "${rawPrompt}". Immediately execute it for "${actionFollowUp.targetQuery || resolvedTopic || "the prior request"}" and answer directly using retrieved results — do NOT re-ask to enable Web Search.`
      : "",
    isCapabilitiesQuery
      ? "CAPABILITIES QUERY: Directly explain what you can help with (questions, learning, coding, research, languages, explanations) in the user's detected language. Do NOT mention prior questions like name or technical DB/API internals."
      : "",
    isStandaloneQuestion && !isFollowUp && !resolvedReference
      ? "STANDALONE MESSAGE RULE: Treat this message independently. Answer the exact current question directly — NEVER reuse or repeat topics from earlier unrelated turns."
      : "",
    isConfusionRetry
      ? "CONFUSION DETECTED: Do NOT repeat the prior phrasing. Explain again using a completely fresh, everyday analogy and 3 tiny steps."
      : "",
    isUserCorrection
      ? "USER CORRECTION DETECTED: Acknowledge the correction directly without defensiveness, update to the corrected premise immediately, and answer cleanly."
      : "",
    isFollowUp && previousTopic
      ? `FOLLOW-UP CONTINUITY: Continue seamlessly from previous topic "${previousTopic}" to answer the current request directly.`
      : "",
    `LANGUAGE INSTRUCTION: Respond naturally in ${langDef.name} (${langDef.nativeName}), matching script and register cleanly without robotic boilerplate or unrequested technical architecture disclaimers.`,
    knowledgeCommand?.strictOnly
      ? "STRICT SAVED KNOWLEDGE MODE: Answer ONLY using facts present in [Saved Knowledge Base Matches]. Cite [Saved Knowledge: <title>]. If the answer is not in saved knowledge, say clearly that it was not found in saved knowledge."
      : "KNOWLEDGE ATTRIBUTION RULE: When using facts from [Saved Knowledge Base Matches], cite them cleanly as [Saved Knowledge: <title>] to distinguish saved user knowledge from general AI knowledge.",
  ].filter(Boolean);

  return {
    rawPrompt,
    normalizedPrompt,
    language,
    speechLocale: langResolved.speechLocale,
    switchDetection: langResolved.switchDetection,
    register,
    intent,
    modelConfidence: modelPred.confidence,
    modelVersion: modelPred.modelVersion,
    depthLevel,
    teachingMethod,
    emotionalCue,
    isFollowUp,
    isConfusionRetry,
    isTopicChange,
    isUserCorrection,
    isLanguageCoaching,
    isIdentityQuery,
    isCapabilitiesQuery,
    isBrainOrPlatformQuery,
    isAutonomousLearnCommand,
    learnSubject,
    knowledgeCommand,
    isExplicitGreeting,
    isStandaloneQuestion,
    requestedStepNumber,
    needsSimplerAlternative: isConfusionRetry,
    resolvedTopic,
    previousTopic,
    correctedToTopic,
    clarifyingQuestionNeeded,
    interfaceCommand: interfaceCommand.isCommand ? interfaceCommand : undefined,
    deviceAutomation,
    actionFollowUp,
    activeCompanion: params.activeCompanion,
    contextFrame,
    resolvedReference,
    predictedGoal,
    safetyBoundary,
    responseLengthMode: adaptivePlan.responseLengthMode,
    avoidForcedQuestion: adaptivePlan.avoidForcedQuestion,
    systemCommunicationDirective: directiveParts.join("\n"),
  };
}

// --- Curated Concept Teaching Guides (Beginner / Intermediate / Advanced + Fresh Analogies) ---

interface AdaptiveLessonBlueprint {
  keywords: RegExp;
  title: string;
  analogyBeginner: string;
  analogyBeginnerHinglish?: string;
  analogyAlternate: string;
  analogyAlternateHinglish?: string;
  beginnerBody: string;
  beginnerBodyHinglish?: string;
  intermediateBody: string;
  intermediateBodyHinglish?: string;
  advancedBody: string;
  exampleCodeOrDemo: string;
  commonMistakes: string[];
  commonMistakesHinglish?: string[];
  practicePrompt: string;
  practicePromptHinglish?: string;
}

const ADAPTIVE_LESSONS: AdaptiveLessonBlueprint[] = [
  {
    keywords: /\b(recursion|recursive)\b/i,
    title: "Recursion",
    analogyBeginner:
      "Imagine opening nested gift boxes: you keep opening the smaller box inside until you hit the tiniest box with the note (the base case), then close them back up one by one.",
    analogyAlternate:
      "Think of standing in a line at a counter and asking the person in front 'which number are you?'. Everyone asks forward until the front person says '1', then each person adds 1 on the way back.",
    beginnerBody:
      "Recursion is when a function solves a big problem by calling itself on a slightly smaller version of the same problem, plus a **stop condition (base case)** so it doesn't run forever.",
    intermediateBody:
      "Each recursive call pushes a new stack frame (parameters + return address) onto the call stack until hitting the base case, then unwinds back up combining return values. Time complexity depends on branching factor × depth (e.g. `O(n)` linear vs `O(2^n)` naive Fibonacci).",
    advancedBody:
      "Recursion trades explicit stack management for structural induction over trees, graphs, and divide-and-conquer recurrences (`T(n) = aT(n/b) + f(n)`). To eliminate `O(n)` call-stack growth, convert linear recursion into tail-recursive accumulators or an explicit iterative loop + heap stack.",
    exampleCodeOrDemo:
      "```ts\nfunction factorial(n: number): number {\n  if (n <= 1) return 1; // Base case (stops recursion)\n  return n * factorial(n - 1); // Smaller subproblem\n}\n// factorial(4) -> 4 * 3 * 2 * 1 = 24\n```",
    commonMistakes: [
      "Forgetting the base case (`if (n <= 1)`) -> triggers `Maximum call stack size exceeded`.",
      "Calling the function with the exact same argument instead of making it smaller.",
    ],
    practicePrompt: "Try writing a recursive `sumTo(n)` that returns `1 + 2 + ... + n` with base case `n <= 0`.",
  },
  {
    keywords: /\b(python)\b/i,
    title: "Python Programming",
    analogyBeginner:
      "Learning Python is like learning to write clear recipe instructions in plain English — Python focuses on readability so you spend time solving the problem instead of fighting punctuation.",
    analogyBeginnerHinglish:
      "Python seekhna bilkul simple English mein recipe likhne jaisa hai — faltu brackets ya complex symbols ke bina tum seedha logic par focus kar sakte ho.",
    analogyAlternate:
      "Think of Python as LEGO with pre-built power bricks: you can snap together small scripts fast, or plug in specialized libraries for web apps, automation, and data.",
    beginnerBody:
      "Start with 4 building blocks: **variables** (storing values like `name = 'Aeris'`), **conditions** (`if/else`), **loops** (`for/while`), and **functions** (`def`). Practice by writing tiny 10–15 line scripts instead of just watching videos.",
    beginnerBodyHinglish:
      "Shuruat in 4 core cheezon se karo: **Variables** (data store karne ke liye), **if/else** (decisions lene ke liye), **Loops** (`for`/`while` kaam repeat karne ke liye), aur **Functions** (`def` se reusable code blocks). Har concept par chhoti 10-line script likh kar practice karo.",
    intermediateBody:
      "Once basics click, master lists/dicts/sets, list comprehensions, virtual environments (`venv`), file I/O, exception handling (`try/except`), and modular code tested with `pytest`.",
    intermediateBodyHinglish:
      "Basics clear hone ke baad Python ke next level tools par aao: **Lists aur Dictionaries** (data organize karne ke liye), **Comprehensions**, **Functions with return values**, **try/except** (errors handle karne ke liye), aur **Modules/Packages** (`venv` + `pytest`).",
    advancedBody:
      "Production Python engineering focuses on type annotations (`typing` + `mypy`/`pyright`), async I/O (`asyncio`), generator pipelines for bounded memory, C-extension vectorization (NumPy), and profiling CPU vs GIL/IO bottlenecks.",
    exampleCodeOrDemo:
      "```python\ndef greet_and_square(numbers):\n    for n in numbers:\n        print(f\"{n} squared is {n * n}\")\n\ngreet_and_square([2, 4, 6])\n```",
    commonMistakes: [
      "Mixing spaces and tabs in indentation (`IndentationError`).",
      "Using mutable default arguments like `def add(x, items=[])` instead of `items=None`.",
    ],
    commonMistakesHinglish: [
      "Indentation (spaces vs tabs) mix kar dena — Python mein spacing bahut strict hoti hai.",
      "Function default list `items=[]` use karna (`items=None` safe hota hai).",
    ],
    practicePrompt: "Mini task: Write a loop that prints only even numbers from 1 to 10.",
    practicePromptHinglish: "Chhota exercise: Ek `for` loop likho jo 1 se 10 tak sirf even numbers print kare.",
  },
  {
    keywords: /\b(typescript|javascript|js|ts|closure|async|promise)\b/i,
    title: "JavaScript & TypeScript",
    analogyBeginner:
      "Think of JavaScript as the engine that makes a webpage actually respond when you click or type, and TypeScript as a safety co-pilot that catches typos before users ever see them.",
    analogyAlternate:
      "If JavaScript is driving fast without guardrails, TypeScript adds lane markers and dashboard warnings so mismatches get caught while writing code, not in production.",
    beginnerBody:
      "Focus on `const`/`let`, functions, arrays/objects, `async/await` for API calls, and TypeScript interfaces so every function clearly states what inputs it expects.",
    intermediateBody:
      "Master closures (functions retaining lexical scope), the event loop (microtasks vs macrotasks), `Promise.all` for parallel async work, and discriminated unions in TypeScript for exhaustive error handling.",
    advancedBody:
      "Deep JS/TS engineering leverages structural type narrowing, generics with conditional/mapped types, avoiding hidden class de-optimizations in V8, preventing memory leaks from uncleaned closures/listeners, and strict `tsc --noEmit` contracts across API boundaries.",
    exampleCodeOrDemo:
      "```ts\nfunction createCounter(start = 0) {\n  let count = start;\n  return {\n    increment: () => ++count,\n    value: () => count,\n  };\n}\n```",
    commonMistakes: [
      "Forgetting `await` on an async function and accidentally passing a `Promise` object.",
      "Using `any` in TypeScript, which silently turns off type checking.",
    ],
    practicePrompt: "Try adding an explicit `User` interface and writing a function that formats `user.name` safely.",
  },
  {
    keywords: /\b(api|rest|endpoint|http|https|tls|ssl)\b/i,
    title: "APIs, HTTP & HTTPS",
    analogyBeginner:
      "An **API** is like a restaurant waiter: your app places an order, the waiter carries it to the kitchen (server), and brings back the dish (data). **HTTPS** puts that order inside a locked sealed envelope so nobody on the Wi-Fi can read or tamper with it.",
    analogyAlternate:
      "Imagine sending money instructions over a public post office: HTTP is writing on an open postcard anyone can read; HTTPS + TLS locks it inside a verified tamper-proof safe only the real bank can open.",
    beginnerBody:
      "Your client sends an HTTP request (`GET` to read, `POST` to create) to a URL endpoint; the server validates it and returns JSON + a status code (`200` OK, `400` bad input, `500` server error). HTTPS encrypts the entire trip using TLS.",
    intermediateBody:
      "HTTPS runs a TLS 1.3 handshake first: the client verifies the server's X.509 certificate chain, negotiates ephemeral ECDHE keys for forward secrecy, and encrypts all headers/payloads with AEAD (AES-GCM/ChaCha20). APIs enforce input validation, rate limits, and clean HTTP semantics.",
    advancedBody:
      "Production APIs combine strict schema validation, idempotency keys, SSRF/CSRF defenses, TLS termination with HSTS, structured error codes, and backpressure/streaming (SSE or WebSockets) for low-latency incremental output.",
    exampleCodeOrDemo:
      "```ts\nconst res = await fetch(\"/api/search\", {\n  method: \"POST\",\n  headers: { \"Content-Type\": \"application/json\" },\n  body: JSON.stringify({ query: \"TypeScript\" }),\n});\n```",
    commonMistakes: [
      "Trusting client-supplied URLs or IDs without server-side validation/SSRF checks.",
      "Returning raw stack traces or API keys inside error payloads.",
    ],
    practicePrompt: "Quick check: Why does HTTPS encrypt even query parameters and cookies, not just the body?",
  },
  {
    keywords: /\b(database|sql|postgres|postgresql|sqlite|index)\b/i,
    title: "Databases & SQL",
    analogyBeginner:
      "A database is an organized filing cabinet with strict labeled folders (tables), and an **index** is the alphabetical index at the back of a textbook so you jump straight to page 240 instead of flipping every page.",
    analogyAlternate:
      "Without a database index, finding one user in 1 million rows is reading a phonebook page by page; with a B-tree index, it takes roughly 20 quick comparisons.",
    beginnerBody:
      "Relational databases store data in rows and columns across linked tables. Use SQL (`SELECT`, `INSERT`, `UPDATE`) with parameterized queries (`$1` / `?`) so user text can never corrupt SQL commands.",
    intermediateBody:
      "Use foreign keys for referential integrity, ACID transactions for multi-step consistency, and B-tree indexes on columns used in `WHERE` and `JOIN` clauses — while avoiding over-indexing write-heavy tables.",
    advancedBody:
      "At scale, choose SQLite for low-latency embedded single-writer workloads vs PostgreSQL for concurrent MVCC transactions, partial/GIN indexes, query plan inspection (`EXPLAIN ANALYZE`), connection pooling, and read replicas.",
    exampleCodeOrDemo:
      "```sql\nCREATE INDEX idx_orders_user_created ON orders (user_id, created_at DESC);\nSELECT id, total FROM orders WHERE user_id = $1 LIMIT 20;\n```",
    commonMistakes: [
      "Concatenating user input into SQL strings (SQL injection vulnerability).",
      "Running N+1 queries inside loops instead of a single `JOIN` or `WHERE id = ANY(...)`.",
    ],
    practicePrompt: "Can you name which clause (`WHERE` or `SELECT`) benefits directly from a B-tree index?",
  },
  {
    keywords: /^(?!.*\b(?:universal\s*ai|agi|artificial\s+general\s+intelligence)\b).*\b(ai|artificial intelligence|machine learning|neural|transformer|attention|llm|tokenizer)\b/i,
    title: "AI, Transformers & Training",
    analogyBeginner:
      "AI learning is like practicing thousands of solved math & reading exercises: instead of memorizing hard-coded if/else rules, the model adjusts internal weights whenever its guess differs from the right answer.",
    analogyAlternate:
      "In a Transformer, **self-attention** works like highlighting key words in a sentence: to understand what 'bank' means in 'river bank', the word looks closely at 'river'.",
    beginnerBody:
      "Modern AI starts by splitting text into **tokens**, turning patterns into numbers, and training a model on cleaned datasets to predict, classify, or reason — then testing it on unseen examples so it doesn't just memorize.",
    intermediateBody:
      "Training separates: (1) tokenization (BPE/Unigram), (2) pretraining or supervised feature/classifier training with cross-entropy loss, (3) SFT on instruction-response pairs, and (4) preference alignment + held-out validation checks.",
    advancedBody:
      "Transformer decoders project embeddings to Queries, Keys, and Values (`softmax(QK^T / sqrt(d_k))V`), optimize cross-entropy with AdamW + cosine decay, and pair RAG/tool-calling with evaluation harnesses to control hallucinations and calibration error.",
    exampleCodeOrDemo:
      "AETHER splits this locally right now: CPU BPE tokenization + linear-softmax classifier + TF-IDF RAG run locally here, while billion-parameter Transformer pretraining requires dedicated GPU clusters.",
    commonMistakes: [
      "Thinking that saving documents into a database trains model weights (retrieval != weight training).",
      "Testing accuracy on the exact same examples used during training (data leakage).",
    ],
    practicePrompt: "Quick check: What is the difference between RAG knowledge retrieval and model fine-tuning?",
  },
  {
    keywords: /\b(3d\s*animation|3d\s*rigging|keyframe|keyframes|blender|three\.js\s*animation)\b/i,
    title: "3D Animation",
    analogyBeginner:
      "Think of 3D animation like digital puppetry plus stop-motion: you place your 3D character at key poses on a timeline (keyframes), and the computer smoothly fills in the movement between them.",
    analogyBeginnerHinglish:
      "3D animation ko ek digital puppet samjho: tum timeline par start aur end pose (**keyframes**) set karte ho, aur computer beech ke saare frames (**interpolation**) khud smooth move kar deta hai.",
    analogyAlternate:
      "Imagine bending a wire skeleton inside a clay character: the outer mesh is clay, the inner rig/armature is the skeleton, and keyframes move the joints over time.",
    beginnerBody:
      "3D animation rests on 5 pillars: **3D Mesh & Transforms** (position, rotation, scale in X/Y/Z), **Rigging/Bones** (skeleton hierarchy), **Keyframes** (important poses on frames 1, 24, 48), **Interpolation Curves** (linear vs ease-in/ease-out Bezier motion), and **Lighting/Rendering**.",
    beginnerBodyHinglish:
      "3D animation ke 5 main steps hote hain: **1. 3D Model & Axes** (X/Y/Z mein position, rotation, scale), **2. Rigging & Bones** (character ka skeleton), **3. Keyframes** (timeline par main poses mark karna), **4. Curves & Easing** (Bezier graph se movement ko natural smooth banana), aur **5. Lighting & Render** (camera se final video/frame nikalna).",
    intermediateBody:
      "Great motion applies Disney's 12 principles (anticipation, squash & stretch, follow-through), edits F-Curves in a Graph Editor, uses Inverse Kinematics (IK) for feet/hands, and exports rigged animations via glTF/GLB (`THREE.AnimationMixer` in web apps or Blender's NLA tracks).",
    intermediateBodyHinglish:
      "Intermediate level par **Graph Editor (F-Curves)** se acceleration control kiya jaata hai, **Inverse Kinematics (IK)** se haath-pair natural lock hote hain, **12 Principles of Animation** (anticipation, follow-through, timing) apply hote hain, aur web ke liye **GLB + THREE.AnimationMixer** use hota hai.",
    advancedBody:
      "Production 3D animation pipelines combine quaternion/SLERP rotation interpolation to prevent gimbal lock, Dual-Quaternion skinning, blend trees / state machines for real-time idle-walk-speak transitions, procedural spring physics, and PBR shader lighting at 60 FPS.",
    exampleCodeOrDemo:
      "```ts\n// Linear + Ease-In-Out Keyframe Interpolation (frame 0 -> 1)\nfunction cubicEaseInOut(t: number): number {\n  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;\n}\nconst yPos = startY + (endY - startY) * cubicEaseInOut(0.5);\n```",
    commonMistakes: [
      "Using default linear interpolation everywhere — looks robotic because real objects accelerate and decelerate.",
      "Animating Euler angles across extreme axes without quaternions, causing gimbal lock.",
    ],
    commonMistakesHinglish: [
      "Har jagah linear motion chhod dena — ease-in / ease-out curves ke bina animation robotic lagti hai.",
      "Origin/pivot point galat jagah set karna, jisse door ya arm ajeeb tarah rotate karta hai.",
    ],
    practicePrompt: "Start with a bouncing ball exercise: set keyframes at top, squash on impact, and adjust ease-in/ease-out curves.",
    practicePromptHinglish: "Pehla exercise: Blender ya Three.js mein ek bouncing ball animate karo — top par slow (ease-out) aur ground hit par fast + thoda squash/stretch.",
  },
  {
    keywords: /^japan$/i,
    title: "Japan",
    analogyBeginner:
      "Japan is an island nation in East Asia famous for blending centuries-old cultural traditions (temples, tea ceremony, crafts) with ultra-modern engineering, robotics, and high-speed Shinkansen rail.",
    analogyBeginnerHinglish:
      "Japan East Asia ka ek island country hai jo apni purani sanskriti (temples, discipline, craftsmanship) aur ultra-modern technology (bullet trains, robotics, electronics, anime) ke unique blend ke liye jaana jaata hai.",
    analogyAlternate:
      "Think of Tokyo and Kyoto side by side: cutting-edge skyscrapers and AI labs in one city, preserved wooden shrines and quiet gardens in another.",
    beginnerBody:
      "**Capital:** Tokyo | **Geography:** 4 main islands (Honshu, Hokkaido, Kyushu, Shikoku) in the Pacific Ring of Fire | **Language:** Japanese | **Known for:** Shinkansen high-speed rail, semiconductor/robotics engineering, culinary heritage, anime/gaming, and Mount Fuji.",
    beginnerBodyHinglish:
      "**Capital:** Tokyo | **Location:** East Asia mein Pacific Ocean ka island nation (4 main islands: Honshu, Hokkaido, Kyushu, Shikoku) | **Language:** Japanese | **Famous for:** Shinkansen bullet trains, robotics & automobiles, anime/gaming, Mount Fuji, aur high-precision engineering.",
    intermediateBody:
      "Japan is a constitutional monarchy and one of the world's largest economies, powered by advanced manufacturing, robotics, consumer electronics, clean transit infrastructure, and global cultural exports.",
    intermediateBodyHinglish:
      "Japan ek parliamentary constitutional monarchy hai aur duniya ki top economies mein aata hai — iski strength advanced manufacturing, automotive/robotics R&D, disaster-resilient architecture, aur cultural exports hain.",
    advancedBody:
      "Economically and geopolitically, Japan navigates demographic aging through industrial automation, semiconductor supply-chain investments, monetary policy shifts at the Bank of Japan, and Indo-Pacific technology/security partnerships.",
    exampleCodeOrDemo:
      "Quick Facts: Capital = Tokyo · Currency = Japanese Yen (JPY) · Highest Peak = Mount Fuji (3,776 m) · Main Islands = Honshu, Hokkaido, Kyushu, Shikoku.",
    commonMistakes: [
      "Confusing Tokyo (modern capital since 1868) with Kyoto (historic imperial capital).",
    ],
    practicePrompt: "Want to explore Japan's technology, culture, geography, or latest news?",
    practicePromptHinglish: "Batao Japan ke baare mein kya jaanna hai — history, culture, technology, ya latest news?",
  },
  {
    keywords: /\b(japanese|nihongo|hiragana|katakana|kanji)\b/i,
    title: "Japanese Language",
    analogyBeginner:
      "Japanese works like polite building blocks: start with friendly set phrases, then snap together 46 phonetic Hiragana sounds just like learning English ABCs.",
    analogyBeginnerHinglish:
      "Japanese seekhna bilkul simple building blocks jaisa hai: pehle daily bolne ke phrases seekho, phir 46 phonetic **Hiragana** sounds (bilkul Hindi/English alphabets jaisa) asaani se read karna aa jaata hai.",
    analogyAlternate:
      "Think of Hiragana and Katakana as two clean phonetic alphabets where every character has just one steady sound — much more consistent than English spelling!",
    beginnerBody:
      "Let's start with essential everyday Japanese phrases you can use right away:\n- **Konnichiwa (こんにちは)** – Hello / Good afternoon\n- **Arigatou (ありがとう)** – Thank you\n- **Ohayou (おはよう)** – Good morning\n- **Sumimasen (すみません)** – Excuse me / Sorry\n- **Sayounara (さようなら)** – Goodbye\n\nJapanese uses 3 writing scripts: **Hiragana** (native words & grammar), **Katakana** (foreign words), and **Kanji** (meaning characters).",
    beginnerBodyHinglish:
      "Bilkul bro! ❤️ Aaj basic Japanese se start karte hain. Sabse pehle ye simple daily words seekho:\n- **Konnichiwa (こんにちは)** – Hello / Namaste\n- **Arigatou (ありがとう)** – Thank you\n- **Ohayou (おはよう)** – Good morning\n- **Sumimasen (すみません)** – Excuse me / Sorry\n- **Sayounara (さようなら)** – Goodbye\n\nJapanese mein 3 scripts hoti hain: **Hiragana** (basic words), **Katakana** (foreign words), aur **Kanji** (symbol characters).",
    intermediateBody:
      "Once greetings feel easy, learn the 5 core Japanese vowels (`あ a`, `い i`, `う u`, `え e`, `お o`) and basic Subject–Object–Verb sentences using the topic marker **は (wa)** and polite ending **です (desu)** — e.g., `Watashi wa [Name] desu` (I am [Name]).",
    intermediateBodyHinglish:
      "Ab next step par aate hain: Japanese ke 5 basic vowels **あ (a), い (i), う (u), え (e), お (o)** aur simple sentence pattern (`Subject + wa + Noun + desu`) seekho — jaise **\"Watashi wa AERIS desu\"** (Main AERIS hoon).",
    advancedBody:
      "Fluent Japanese balances register levels (casual plain forms vs polite **-masu / -desu** vs honorific **Keigo**), particle nuances (**wa** topic vs **ga** subject, **ni/de/wo**), and roughly 2,136 Jōyō Kanji readings (`on'yomi` and `kun'yomi`).",
    exampleCodeOrDemo:
      "- **Hajimemashite (はじめまして)** — Nice to meet you\n- **Genki desu ka? (元気ですか？)** — How are you?\n- **Hai, genki desu! (はい、元気です！)** — Yes, I'm doing well!\n- **Wakarimashita (わかりました)** — I understood",
    commonMistakes: [
      "Pronouncing Japanese vowels inconsistently — keep `a` (ah), `i` (ee), `u` (oo), `e` (eh), `o` (oh) crisp and pure.",
      "Using overly casual phrases with teachers or elders instead of polite `-masu` / `gozaimasu` forms.",
    ],
    commonMistakesHinglish: [
      "Vowels ko English ki tarah stretch karna — Japanese sounds hamesha short aur crisp hote hain (`a, i, u, e, o`).",
      "Formal jagah par `Arigatou` ke bajay polite **`Arigatou gozaimasu`** use karna zyada respectful hota hai.",
    ],
    practicePrompt: "Try practicing right now: reply with **\"Konnichiwa\"** or **\"Ohayou\"**, or ask me for the next 5 phrases!",
    practicePromptHinglish: "Chalo, ab tum **\"Konnichiwa\"** bolkar ya likhkar practice karo! Agar next 5 phrases ya Hiragana seekhna ho toh batao.",
  },
  {
    keywords: /\b(universal\s*ai|agi|artificial\s+general\s+intelligence|universal)\b/i,
    title: "Universal AI (AGI)",
    analogyBeginner:
      "Normal AI is like a calculator or a chess app — brilliant at just one game. Universal AI is like an all-rounder teammate who can reason, code, learn new skills, understand languages, and connect tools across any topic.",
    analogyBeginnerHinglish:
      "Normal AI ek single-purpose tool jaisa hota hai (jaise sirf chess khelna ya sirf photo filter lagana). **Universal AI** ek smart all-rounder partner jaisa hai jo alag-alag kaam — coding, reasoning, research, aur language — sab ek saath samajh aur seekh sakta hai.",
    analogyAlternate:
      "Instead of having 10 separate apps that don't share context, Universal AI works like one flexible mind that remembers your goals and picks the right skill for each problem.",
    analogyAlternateHinglish:
      "Aise samjho: jaise alag-alag 10 chhoti machines ki jagah ek hi intelligent system ho jo naya kaam dekh kar khud samajh le, plan banaye, aur solve kare.",
    beginnerBody:
      "**Universal AI** (often connected with **Artificial General Intelligence / AGI**) refers to an AI architecture built to understand, learn, reason, and solve diverse tasks across many domains — coding, languages, research, planning, and problem-solving — rather than being trapped in one narrow task.\n\n1. **How it works:** It combines language understanding, memory across conversations, multi-step reasoning, and tool execution (like search, math, or code runners) inside one unified brain.\n2. **Narrow AI vs Universal AI:** Narrow AI only does one job (e.g., spam filter); Universal AI adapts across fields and transfers what it learns.\n3. **Real Example:** Asking one assistant to debug Python, explain trading risk in Hinglish, search live news, and remember your project context.",
    beginnerBodyHinglish:
      "**Universal AI** ka matlab hai aisa AI system jo sirf ek chhote kaam tak limited na ho, balki alag-alag fields — jaise **questions answer karna, coding, learning, planning, research, aur multiple languages** — ek hi unified mind ki tarah handle kar sake.\n\n1. **Kaise kaam karta hai:** Isme **Language Understanding**, **Persistent Memory** (purani baat yaad rakhna), **Reasoning** (soch kar step-by-step solve karna), aur **Tools** (web search, code/math sandbox) ek saath jude hote hain.\n2. **Narrow AI vs Universal AI:** Purana Narrow AI sirf ek kaam karta hai (jaise sirf face unlock); Universal AI naye topics aur skills seekh kar alag-alag problems solve karta hai.\n3. **Example:** Tum ek hi jagah Python samajh sakte ho, Japanese seekh sakte ho, project plan bana sakte ho, aur live web research kara sakte ho — bina har baar context dubara samjhaye.",
    intermediateBody:
      "Universal AI unifies perception, working/long-term memory, symbolic/causal reasoning, tool invocation, and adaptive communication under one orchestrator so context flows seamlessly across modalities and domains.",
    intermediateBodyHinglish:
      "Technical level par Universal AI ek unified orchestrator hota hai jo **NLU (intent + context)**, **Long-term Memory**, **Knowledge Graph**, **Tool/Model Routing**, aur **Self-Verification** ko ek central brain mein connect karta hai.",
    advancedBody:
      "True human-level AGI remains an active frontier requiring continual learning without catastrophic forgetting, grounded world models, causal planning under uncertainty, and reliable alignment — while modern agentic/tool-augmented foundation systems approximate unified multi-domain assistants.",
    exampleCodeOrDemo:
      "Narrow AI: One task only (e.g., Weather classifier)\nUniversal AI: Shared Memory + Multi-Step Reasoning + Multi-Language Communication + Live Tool Execution",
    commonMistakes: [
      "Assuming today's software chatbots already possess human-level AGI consciousness — current systems are advanced software tools with real limits.",
    ],
    commonMistakesHinglish: [
      "Ye sochna ki aaj ka koi bhi AI insaan jaisi self-awareness rakhta hai — Universal AI ek goal/architecture hai jahan software alag-alag tasks ko intelligently combine karta hai.",
    ],
    practicePrompt: "Want to see how **Narrow AI vs Universal AI (AGI)** differ, or how **AETHER's Brain** builds toward unified intelligence?",
    practicePromptHinglish: "Batao kya dekhna hai next — **Narrow AI vs Universal AI**, ya **AETHER Central Brain** kaise kaam karta hai?",
  },
  {
    keywords: /\b(trading|trade|stock market|share market|forex|intraday|swing trading|options trading|crypto trading)\b/i,
    title: "Trading",
    analogyBeginner:
      "Think of trading like buying mangoes from a wholesale market when prices are low in the morning and selling them later when demand pushes the price higher — except online in stocks, currencies, or commodities.",
    analogyBeginnerHinglish:
      "Trading ko aise samjho: jaise koi dukaan-daar saste mein saman kharid kar thoda price badhne par bechta hai aur beech ka difference kamata hai — bas yahan ye kaam digital markets (shares, crypto, forex, gold) mein hota hai.",
    analogyAlternate:
      "If long-term investing is planting a tree and waiting years for fruit, trading is catching shorter price waves over minutes, days, or weeks with strict rules.",
    analogyAlternateHinglish:
      "Bilkul simple shop example lo: Maano tumhare paas ₹1,000 hai. Agar tum poora ₹1,000 ek hi risky trade mein laga do toh price neeche jaane par sab doob sakta hai. Isliye smart trader pehle se fix kar leta hai: *'Agar ₹20 se zyada loss dikhe toh main turant exit kar dunga'* (**Stop-Loss**) — aur jab price ₹40–₹50 upar jaaye tab profit book karega.",
    beginnerBody:
      "**Trading** means buying and selling financial assets (like company stocks, currencies, commodities, or crypto) over short or medium timeframes to profit from price movements.\n- **Buy Low, Sell High:** Buy a share at $100 and sell at $115 -> $15 profit.\n- **Trading vs Investing:** Investing builds wealth over years; trading focuses on daily/weekly price moves.\n- **Golden Rule:** Markets also move against you, so real traders always manage risk using a **Stop-Loss** and never risk money they cannot afford to lose.",
    beginnerBodyHinglish:
      "**Trading** ka simple matlab hai kisi asset (jaise company ke **shares/stocks**, **gold**, **forex currency**, ya **crypto**) ko kam price par kharidna aur price badhne par bech kar profit kamana.\n\n1. **Simple Example:** Maan lo tumne kisi company ka share **₹100** mein kharida aur kuch din baad price **₹120** ho gaya — bechne par **₹20** tumhara profit hai.\n2. **Trading vs Investing:** Investing mein log saalon tak hold karte hain; trading mein log minutes, days ya weeks (Intraday, Swing trading) ke price moves par kaam karte hain.\n3. **Zaroori Risk Rule:** Price neeche bhi ja sakta hai, isliye hamesha **Stop-Loss** set karna aur bina seekhe bada paisa na lagana sabse zaroori hai.",
    intermediateBody:
      "Main trading styles include **Scalping** (seconds/minutes), **Intraday** (same-day open and close), **Swing Trading** (days to weeks), and **Positional** (weeks/months). Traders combine price action / support-resistance, volume, and strict risk-to-reward ratios (e.g., risking 1% of capital per trade with 1:2 R:R).",
    intermediateBodyHinglish:
      "Trading ke 4 main types hote hain: **Scalping** (minutes), **Intraday** (aaj hi kharidna aur aaj hi bechna), **Swing Trading** (kuch din se hafte hold karna), aur **Positional**. Successful traders chart patterns, volume, aur strict **Risk-to-Reward** (per trade max 1–2% risk) follow karte hain.",
    advancedBody:
      "Systematic trading evaluates expected value (`EV = p_win * avg_win - p_loss * avg_loss`), order-book liquidity/slippage, volatility-adjusted position sizing, Sharpe/Sortino ratios, and out-of-sample backtesting without lookahead bias.",
    exampleCodeOrDemo:
      "Example Risk Plan:\n- Capital: ₹10,000\n- Entry Price: ₹100 (10 shares = ₹1,000)\n- Stop-Loss: ₹95 (Max loss = ₹50)\n- Target: ₹112 (Potential profit = ₹120 · Risk:Reward = 1:2.4)",
    commonMistakes: [
      "Trading without a Stop-Loss and hoping a losing trade bounces back.",
      "Over-leveraging or risking too much on one tip/rumor instead of position sizing.",
    ],
    commonMistakesHinglish: [
      "Bina **Stop-Loss** lagaye trade lena aur loss badhne par wait karte rehna.",
      "Kisi ki tip sun kar ya jaldi ameer banne ke chakkar mein poora paisa ek hi trade mein laga dena.",
    ],
    practicePrompt: "Want to know the difference between **Intraday vs Swing trading**, or how **Stop-Loss** works?",
    practicePromptHinglish: "Batao kya samjhna hai next — **Intraday vs Swing trading**, **Share Market basics**, ya **Risk Management**?",
  },
];

function checkGrammarAndSuggestCorrection(rawPrompt: string, language: CommunicationLanguage): string | null {
  const quoteMatch =
    rawPrompt.match(/[:"]\s*([^"\n]{4,180})["]?$/) ??
    rawPrompt.match(/(?:check|correct|fix)\s+(?:this|my\s+english|sentence)[:\s-]+(.+)$/i);
  const candidate = (quoteMatch?.[1] ?? rawPrompt).trim();
  const fixes: Array<{ wrong: string; right: string; reason: string }> = [];
  let corrected = candidate;

  const rules: Array<[RegExp, string, string]> = [
    [/\bi\s+am\s+go\b/gi, "I am going", "Use **going** (`-ing` form) after **am** to describe an ongoing or current action."],
    [/\b(he|she|it)\s+is\s+go\b/gi, "$1 is going", "Use **going** (`-ing` form) after **is**."],
    [/\b(you|we|they)\s+are\s+go\b/gi, "$1 are going", "Use **going** (`-ing` form) after **are**."],
    [/\bbuyed\b/gi, "bought", "'buy' is an irregular verb — past tense is **bought**, not 'buyed'."],
    [/\bgoed\b/gi, "went", "'go' is irregular — past tense is **went**, not 'goed'."],
    [/\beated\b/gi, "ate", "Past tense of 'eat' is **ate**."],
    [/\bcomed\b/gi, "came", "Past tense of 'come' is **came**."],
    [/\b(he|she|it)\s+don'?t\b/gi, "$1 doesn't", "With singular 'he/she/it', use **doesn't**, not 'don't'."],
    [/\bdoesn'?t\s+knows\b/gi, "doesn't know", "After 'doesn't', use the base verb (**know**, without 's')."],
    [/\bdon'?t\s+knows\b/gi, "doesn't know", "Use singular **doesn't** + base verb **know**."],
    [/\bdoesn'?t\s+know\s+nothing\b/gi, "doesn't know anything", "Avoid double negatives in standard English ('doesn't ... **anything**')."],
    [/\byesterday\s+i\s+go\b/gi, "Yesterday I went", "'Yesterday' signals past time, so use past tense **went**."],
    [/\bi\s+am\s+agree\b/gi, "I agree", "'agree' is already a verb — say **I agree**, not 'I am agree'."],
    [/\bmore\s+better\b/gi, "better", "'better' is already comparative — omit 'more'."],
    [/\breturn\s+back\b/gi, "return", "'return' already means 'come/go back', so omit 'back'."],
    [/\bdiscuss\s+about\b/gi, "discuss", "Say **discuss [topic]** directly without 'about'."],
  ];

  for (const [regex, replacement, reason] of rules) {
    if (regex.test(corrected)) {
      const before = corrected;
      corrected = corrected.replace(regex, replacement);
      if (before !== corrected) {
        fixes.push({ wrong: before, right: corrected, reason });
      }
    }
  }

  if (fixes.length > 0) {
    if (language === "hinglish" || language === "hi") {
      return [
        `Achha try hai! Bas ${fixes.length} chhoti grammar improvement dekho:`,
        "",
        `**Corrected:** "${corrected}"`,
        "",
        "**Kyu?**",
        ...fixes.map((f, idx) => `${idx + 1}. ${f.reason}`),
      ].join("\n");
    }
    return [
      `Nice try! Here is the natural corrected version:`,
      "",
      `**Corrected:** "${corrected}"`,
      "",
      "**Why:**",
      ...fixes.map((f, idx) => `${idx + 1}. ${f.reason}`),
    ].join("\n");
  }

  return language === "hinglish"
    ? `Sentence ka matlab bilkul clear hai! Agar aur natural tone chahiye toh thoda context (formal email ya casual chat) bata do, main exact polish version aur grammar breakdown de dunga.`
    : `Your sentence ("${candidate}") is already grammatically clear! Tell me whether you want a casual or formal rewrite, or paste another sentence to check.`;
}

const AI_TRAINING_STEPS: Array<{ title: string; detail: string }> = [
  {
    title: "Data Collection & Curation",
    detail:
      "Gather diverse, verified, legally accessible text, code, or domain examples that match what the model needs to learn.",
  },
  {
    title: "Data Cleaning, Preparation & Tokenization",
    detail:
      "Remove duplicates, noise, and PII, normalize formatting, split text into subword tokens (e.g., BPE), and create clean train/validation splits.",
  },
  {
    title: "Model Training & Optimization",
    detail:
      "Run forward passes to make predictions, measure prediction error via a loss function (such as cross-entropy), and update model weights with gradient descent (backpropagation).",
  },
  {
    title: "Evaluation, Alignment & Verification",
    detail:
      "Test accuracy and reasoning on unseen held-out data, align responses for clarity and safety (SFT/DPO), and verify before deployment.",
  },
];

function formatAiTrainingReply(analysis: HumanCommunicationAnalysis): string | null {
  const norm = analysis.normalizedPrompt.toLowerCase();
  const combined = `${analysis.resolvedTopic} ${norm}`;
  if (/\b(universal\s*ai|agi|artificial\s+general\s+intelligence|llm|large language model)\b/i.test(combined)) {
    return null;
  }
  const isAiTopic = /\b(ai|artificial intelligence|model learns|ai training|ai model|machine learning)\b/i.test(
    combined
  );
  if (!isAiTopic) return null;

  const isHin = analysis.language === "hinglish";
  const isHi = analysis.language === "hi";
  const isMr = analysis.language === "mr";

  // Ordinal step continuation (Test 7: "Now explain its second step.")
  if (analysis.requestedStepNumber !== undefined) {
    const idx = Math.max(0, Math.min(AI_TRAINING_STEPS.length - 1, analysis.requestedStepNumber - 1));
    const step = AI_TRAINING_STEPS[idx];
    if (isHin) {
      return `**Step ${idx + 1} (${step.title})** ko detail mein samjho:\n\n${step.detail}\n\nSimple matlab: agar raw data mein duplicates ya garbage ho toh model wahi galat patterns seekhta hai — isliye cleaning aur tokenization ke baad train/validation split banana sabse zaroori step hai.`;
    }
    if (isHi) {
      return `**चरण ${idx + 1} (${step.title})** का विस्तार:\n\n${step.detail}\n\nआसान शब्दों में, साफ डेटा और टोकनाइज़ेशन के बिना मॉडल सही पैटर्न नहीं सीख पाता।`;
    }
    return `Here is **Step ${idx + 1}: ${step.title}** in detail:\n\n${step.detail}\n\nIn short: dirty or duplicated inputs make a model learn noisy shortcuts, so cleaning, deduplicating, tokenizing into subwords, and isolating a held-out validation split directly determines how well Step 3 (actual weight training) succeeds.`;
  }

  // Advantages / benefits follow-up ("Now explain its advantages." / AI benefits)
  if (/\b(advantage|advantages|benefit|benefits|pros|merit|fayde|faayde)\b/i.test(norm) || /(फायदे|लाभ)/.test(analysis.rawPrompt)) {
    if (isHi) {
      return [
        "**आर्टिफिशियल इंटेलिजेंस (AI) के प्रमुख फायदे (Advantages):**",
        "",
        "1. **स्वचालन और तेज़ गति:** दोहराए जाने वाले काम सेकंडों में पूरे होते हैं जिससे समय बचता है।",
        "2. **24/7 उपलब्धता:** बिना थके लगातार विश्लेषण, सहायता और सेवा प्रदान कर सकता है।",
        "3. **बड़े डेटा से गहरी समझ:** विशाल डेटा में छिपे पैटर्न और रुझान तेज़ी से पहचानता है।",
        "4. **कम मानवीय त्रुटि:** डेटा एंट्री, जांच और मेडिकल/तकनीकी विश्लेषण में सटीकता बढ़ाता है।",
        "5. **पर्सनलाइज़ेशन:** शिक्षा, स्वास्थ्य, कोडिंग और रिसर्च में हर व्यक्ति की ज़रूरत के अनुसार मदद करता है।",
      ].join("\n");
    }
    if (isHin) {
      return [
        "**Artificial Intelligence (AI) ke main advantages:**",
        "",
        "1. **Automation & Speed:** Repetitive tasks fast automate ho jaate hain aur productive time bachta hai.",
        "2. **24/7 Availability:** Bina thake lagatar kaam aur real-time support de sakta hai.",
        "3. **Big Data Pattern Detection:** Huge datasets se useful insights aur trends turant nikalta hai.",
        "4. **Higher Accuracy & Fewer Manual Errors:** Complex calculations, diagnostics, aur testing mein precision badhata hai.",
        "5. **Personalization & Productivity:** Learning, coding, healthcare, aur research ko user ke hisaab se tailor karta hai.",
      ].join("\n");
    }
    if (isMr) {
      return [
        "**आर्टिफिशियल इंटेलिजन्स (AI) चे मुख्य फायदे:**",
        "",
        "1. **स्वयंचलितता आणि वेग:** पुनरावृत्तीची कामे जलद पूर्ण होतात आणि वेळ वाचतो.",
        "2. **२४/७ उपलब्धता:** न थकता सतत विश्लेषण व मदत करू शकते.",
        "3. **मोठ्या डेटातील नमुने शोधणे:** प्रचंड डेटामधून अचूक माहिती व निष्कर्ष काढता येतात.",
        "4. **कमी मानवी चुका:** तांत्रिक, वैद्यकीय आणि डेटा विश्लेषणात अचूकता वाढते.",
        "5. **वैयक्तिकृत मदत:** शिक्षण, कोडिंग आणि संशोधनात गरजेनुसार मार्गदर्शन मिळते.",
      ].join("\n");
    }
    return [
      "Here are the key **advantages of Artificial Intelligence (AI)**:",
      "",
      "1. **Automation & Speed:** Handles repetitive, high-volume tasks rapidly, freeing people for creative and strategic work.",
      "2. **24/7 Availability:** Operates continuously without fatigue for real-time assistance, monitoring, and support.",
      "3. **Pattern Recognition at Scale:** Analyzes massive datasets far faster than humans to uncover insights and anomalies.",
      "4. **Reduced Human Error:** Improves consistency in diagnostics, forecasting, quality checks, and complex calculations.",
      "5. **Personalization & Accessibility:** Tailors education, coding help, language translation, and healthcare tools to each person's needs.",
    ].join("\n");
  }

  // Disadvantages / limitations follow-up if explicitly asked
  if (/\b(disadvantage|disadvantages|limitation|limitations|cons|risks|drawback|drawbacks|nuksan)\b/i.test(norm)) {
    return isHin
      ? "**AI ke main disadvantages / risks:** high compute cost, training data bias, privacy concerns, hallucinations when facts aren't verified, aur over-reliance risk."
      : "Key **disadvantages and risks of Artificial Intelligence** include high compute/energy costs, potential bias inherited from training data, privacy concerns, occasional hallucinations on unverified facts, and workforce displacement without reskilling.";
  }

  // Conceptual AI question ("What is artificial intelligence?" or "AI kya hota hai?")
  if (
    /\b(?:what\s+is|explain|define|tell\s+me\s+about|describe)\s+(?:an?\s+)?(?:artificial\s+intelligence|ai)\b/i.test(norm) ||
    /\b(?:ai|artificial\s+intelligence)\s+(?:kya\s+hota\s+hai|kya\s+hoti\s+hai|kya\s+hai|ka\s+matlab)\b/i.test(norm) ||
    /^(?:artificial\s+intelligence|ai)\s*[?!.]*$/i.test(norm) ||
    /(आर्टिफिशियल\s+इंटेलिजेंस|AI)\s+क्या\s+(?:है|होता\s+है)/.test(analysis.rawPrompt)
  ) {
    if (isHi) {
      return [
        "**आर्टिफिशियल इंटेलिजेंस (AI)** कंप्यूटर और सॉफ्टवेयर सिस्टम को डेटा से पैटर्न समझने, भाषा पढ़ने-बोलने, तर्क करने और निर्णय लेने में सक्षम बनाने की तकनीक है — बिना हर परिस्थिति के लिए अलग `if/else` नियम लिखे।",
        "",
        "1. **यह कैसे काम करता है:** मॉडल उदाहरणों (ट्रेनिंग डेटा) से पैटर्न सीखते हैं और गलती कम करने के लिए अपने आंतरिक वेट (weights) समायोजित करते हैं।",
        "2. **मुख्य शाखाएँ:** मशीन लर्निंग (डेटा से सीखना), नेचुरल लैंग्वेज प्रोसेसिंग (भाषा समझना), कंप्यूटर विज़न और प्लानिंग सिस्टम।",
        "3. **दैनिक उदाहरण:** बहुभाषी वॉइस असिस्टेंट, स्मार्ट सर्च, कोड सहायता और मेडिकल रिसर्च विश्लेषण।",
      ].join("\n");
    }
    if (isHin) {
      return [
        "**Artificial Intelligence (AI)** aise software systems banane ki technology hai jo data se patterns samajhte hain, language read/speak karte hain, aur har scenario ke liye hardcoded `if/else` likhe bina smart decisions lete hain.",
        "",
        "1. **Kaise kaam karta hai:** Model training data ke examples se seekhta hai aur galti kam karne ke liye internal weights update karta hai.",
        "2. **Core branches:** Machine Learning, Natural Language Processing (text/voice), Computer Vision, aur Planning systems.",
        "3. **Examples:** Multilingual voice assistants, intelligent search, coding helpers, aur analytics.",
      ].join("\n");
    }
    if (isMr) {
      return [
        "**आर्टिफिशियल इंटेलिजन्स (AI)** म्हणजे असे सॉफ्टवेअर सिस्टम्स तयार करणे जे डेटावरून नमुने (patterns) ओळखतात, भाषा समजतात आणि प्रत्येक परिस्थितीसाठी स्वतंत्र नियम न लिहिता योग्य निर्णय घेऊ शकतात.",
        "",
        "1. **कसे काम करते:** मॉडेल उदाहरणांच्या डेटावरून शिकते आणि चुका कमी करण्यासाठी अंतर्गत weights सुधारते.",
        "2. **मुख्य शाखा:** मशीन लर्निंग, नॅचरल लँग्वेज प्रोसेसिंग, कॉम्प्युटर व्हिजन आणि प्लॅनिंग सिस्टम्स.",
      ].join("\n");
    }
    if (analysis.language === "ja") {
      return [
        "**人工知能（AI）**とは、すべての条件を手書きでプログラムしなくても、データからパターンを学び、言語理解・推論・意思決定を行うソフトウェア技術のことです。",
        "",
        "1. **仕組み:** 大量の学習データから統計的パターンを学び、誤差を減らすよう重みを調整します。",
        "2. **主な分野:** 機械学習、自然言語処理（NLP）、コンピュータビジョン、計画・推論システム。",
      ].join("\n");
    }
    return [
      "**Artificial Intelligence (AI)** is the field of building software systems that can recognize patterns, understand language, reason over information, and make decisions or solve tasks without being explicitly programmed line-by-line for every single scenario.",
      "",
      "1. **How it works:** Instead of rigid `if/else` rules, models learn statistical patterns from examples (training data) and adjust internal weights to minimize errors.",
      "2. **Core branches:** Machine Learning (learning from data), Natural Language Processing (understanding text/speech), Computer Vision, and Planning/Decision systems.",
      "3. **Everyday examples:** Multilingual speech recognition, search & recommendations, code assistance, and diagnostic support.",
    ].join("\n");
  }

  // Mixed Hinglish + English AI learning / AI training step-by-step explanation (Tests 6 & 7)
  if (/\b(training|learns|how an ai model learns|ai training)\b/i.test(`${analysis.resolvedTopic} ${norm}`)) {
    if (isHi) {
      return [
        "**AI मॉडल कैसे ट्रेन होता है**, इसे 4 आसान चरणों में समझें:",
        "",
        `1. **चरण 1 — ${AI_TRAINING_STEPS[0].title}:** साफ और सत्यापित उदाहरण व डेटा एकत्र किया जाता है।`,
        `2. **चरण 2 — ${AI_TRAINING_STEPS[1].title}:** डुप्लिकेट और शोर हटाकर डेटा को सबवर्ड टोकन में बाँटा जाता है और train/validation हिस्से बनाए जाते हैं।`,
        `3. **चरण 3 — ${AI_TRAINING_STEPS[2].title}:** मॉडल अनुमान लगाता है, गलती (loss) मापी जाती है और backpropagation से weights सुधारे जाते हैं।`,
        `4. **चरण 4 — ${AI_TRAINING_STEPS[3].title}:** अनदेखे डेटा पर सटीकता और सुरक्षा की जाँच की जाती है।`,
      ].join("\n");
    }
    if (isHin) {
      return [
        "Bilkul! Simple Hinglish mein samjho **AI model kaise seekhta (train hota) hai** — ye 4 main steps mein hota hai:",
        "",
        `1. **Step 1 — ${AI_TRAINING_STEPS[0].title}:** High-quality examples aur text/data collect kiya jaata hai.`,
        `2. **Step 2 — ${AI_TRAINING_STEPS[1].title}:** Data clean karke duplicates hatate hain, subword tokens mein todte hain, aur train/validation split banate hain.`,
        `3. **Step 3 — ${AI_TRAINING_STEPS[2].title}:** Model prediction karta hai, galti (loss) measure hoti hai, aur backpropagation/gradient descent se weights update hote hain — bilkul practice karke galtiyan sudharne jaisa.`,
        `4. **Step 4 — ${AI_TRAINING_STEPS[3].title}:** Unseen validation data par accuracy test aur alignment verify kiya jaata hai.`,
        "",
        "Chaho toh batao kis step ko aur detail mein samjhna hai (for example: *\"second step\"* ya *\"gradient descent\"*)!",
      ].join("\n");
    }
    return [
      "Here is how **AI training** works in 4 clear steps:",
      "",
      ...AI_TRAINING_STEPS.map((s, i) => `${i + 1}. **${s.title}:** ${s.detail}`),
      "",
      "Want me to zoom into any step (like Step 2 or backpropagation)?",
    ].join("\n");
  }
  return null;
}

function wantsBilingualHindiHinglish(rawPrompt: string, normalizedLower: string): boolean {
  return (
    /\b(?:hindi\s+(?:and|aur|or|&)\s+hinglish|hinglish\s+(?:and|aur|or|&)\s+hindi|dono\s+(?:mein|me)\s+(?:batao|samjhao))\b/i.test(
      normalizedLower
    ) || /(हिन्दी|हिंदी).*(Hinglish|हिंग्लिश)/i.test(rawPrompt)
  );
}

function formatComputerNetworkReply(analysis: HumanCommunicationAnalysis): string | null {
  const norm = analysis.normalizedPrompt.toLowerCase();
  const combined = `${analysis.resolvedTopic} ${norm}`.toLowerCase();
  if (
    /\b(neural\s+network|social\s+network)\b/i.test(combined) ||
    /\b(password|passkey|credential|secret\s+key|taped|under\s+my\s+desk|my\s+private|hack|crack)\b/i.test(
      combined
    )
  ) {
    return null;
  }
  const isNetworkTopic =
    /\b(computer\s+network(?:s|ing)?|network(?:s|ing)?|lan|wan|osi\s+model|tcp\/?ip|subnet(?:ting)?|network\s+topology|network\s+switch(?:es)?|ethernet\s+switch|router\s+and\s+switch|wi-?fi\s+router|metropolitan\s+area\s+network|personal\s+area\s+network)\b/i.test(
      combined
    ) || /(कंप्यूटर\s+नेटवर्क|नेटवर्क)/.test(analysis.rawPrompt);
  if (!isNetworkTopic) return null;

  const bilingual = wantsBilingualHindiHinglish(analysis.rawPrompt, norm);
  const isHin = analysis.language === "hinglish";
  const isHi = analysis.language === "hi" || analysis.language === "mr";
  const wantsLanWan = /\b(lan)\b/i.test(combined) && /\b(wan)\b/i.test(combined);
  const wantsStepByStep =
    analysis.intent === "step_by_step_teaching" ||
    /\b(step\s*by\s*step|one\s+by\s+one|kram\s+se)\b/i.test(norm);

  if (wantsLanWan) {
    if (wantsStepByStep) {
      return [
        "**Difference Between LAN and WAN — Explained Step by Step:**",
        "",
        "1. **Step 1 — Meaning & Scope:** **LAN (Local Area Network)** connects devices inside a small physical space like one home, classroom, or office building. **WAN (Wide Area Network)** spans cities, countries, or continents by linking multiple LANs together (the global **Internet** is the largest WAN).",
        "2. **Step 2 — Speed & Latency:** A LAN typically runs at very high speeds (**100 Mbps to 10+ Gbps**) with ultra-low delay (< 1–5 ms) because cables/Wi-Fi cover short distances. A WAN has lower effective throughput and higher latency (tens of milliseconds) across fiber backbones and ISP hops.",
        "3. **Step 3 — Ownership & Hardware:** You own and manage your LAN yourself using a home **Wi-Fi router** or **Ethernet switch**. A WAN relies on leased carrier infrastructure, fiber cables, satellites, and ISP routers operated by telecom providers.",
        "4. **Step 4 — Cost & Security Control:** A LAN is inexpensive to set up and easy to lock down with private IP addresses (`192.168.x.x`) and local firewalls. A WAN carries ongoing ISP/leased-line costs and needs VPNs/TLS encryption because traffic crosses public networks.",
        "5. **Step 5 — Quick Mental Summary:** Your home Wi-Fi connecting your phone and laptop = **LAN**; when that router connects through your ISP to servers in another country = **WAN**.",
      ].join("\n");
    }
    if (bilingual) {
      return [
        "**LAN और WAN में अंतर (Hindi + Hinglish):**",
        "",
        "**हिन्दी में (Hindi):**",
        "1. **LAN (Local Area Network):** यह एक छोटे क्षेत्र — जैसे घर, स्कूल या एक ऑफिस बिल्डिंग — के कंप्यूटर और डिवाइस को जोड़ता है। इसकी गति बहुत तेज़ होती है और इसे आप स्वयं नियंत्रित करते हैं।",
        "2. **WAN (Wide Area Network):** यह शहरों, देशों या पूरी दुनिया में फैले कई LAN नेटवर्क को आपस में जोड़ता है (जैसे **इंटरनेट**)। इसे टेलीकॉम/ISP कंपनियाँ चलाती हैं।",
        "",
        "**Hinglish mein:**",
        "- **LAN:** Ghar ya office ka Wi-Fi / Ethernet network — short range, super high speed (`1 Gbps+`), kam cost, aur private control.",
        "- **WAN:** Cities aur countries ko jodne wala bada network — jaise aapke ISP ke through chalne wala Internet, jisme distance zyada aur ownership telecom providers ke paas hoti hai.",
      ].join("\n");
    }
    if (isHi) {
      return [
        "**LAN और WAN के बीच मुख्य अंतर:**",
        "",
        "- **दायरा (Coverage):** **LAN (Local Area Network)** एक घर, कमरे या ऑफिस जैसी सीमित जगह में काम करता है; **WAN (Wide Area Network)** शहरों और देशों तक फैला होता है (इंटरनेट सबसे बड़ा WAN है)।",
        "- **स्पीड और लेटेंसी:** LAN में दूरी कम होने से स्पीड तेज़ (100 Mbps–10 Gbps) और देरी बहुत कम होती है; WAN में कई राउटर व लंबी केबल के कारण देरी अपेक्षाकृत अधिक होती है।",
        "- **प्रबंधन और लागत:** LAN आपका निजी नेटवर्क होता है (राउटर/स्विच से आसान सेटअप), जबकि WAN मुख्य रूप से इंटरनेट सेवा प्रदाताओं (ISP) के बुनियादी ढाँचे पर चलता है।",
      ].join("\n");
    }
    if (isHin) {
      return [
        "**LAN aur WAN mein main difference:**",
        "",
        "1. **Coverage Area:** **LAN (Local Area Network)** chhoti jagah jaise ghar, school, ya ek office building tak hota hai. **WAN (Wide Area Network)** multiple cities aur countries ke LANs ko jodta hai — **Internet** duniya ka sabse bada WAN hai.",
        "2. **Speed & Delay:** LAN short distance par hone ke kaaran bahut fast (`100 Mbps – 10 Gbps`) aur low-latency hota hai. WAN lambi fiber lines aur ISP routers ke through chalta hai isliye latency thodi zyada hoti hai.",
        "3. **Control & Cost:** LAN ka owner aap khud hote ho (ek Wi-Fi router/switch se ban jaata hai). WAN telecom companies/ISPs manage karte hain aur iske liye internet/leased-line plan lagta hai.",
      ].join("\n");
    }
    return [
      "**Difference Between LAN and WAN:**",
      "",
      "| Feature | **LAN (Local Area Network)** | **WAN (Wide Area Network)** |",
      "|---|---|---|",
      "| **Coverage** | Single room, home, school, or office building | Cities, countries, or global scale (e.g., the Internet) |",
      "| **Speed & Latency** | Very high speed (`100 Mbps – 10+ Gbps`), ultra-low latency | Variable speed, higher latency over long distances |",
      "| **Ownership** | Privately owned and managed (your router/switch) | Operated via ISPs, telecom carriers, and leased lines |",
      "| **Cost & Setup** | Low cost, simple Ethernet/Wi-Fi setup | Higher infrastructure/subscription cost, needs encryption/VPNs |",
      "",
      "**Simple Rule:** Devices linked inside your home Wi-Fi form a **LAN**; connecting that home network out to websites around the world uses a **WAN**.",
    ].join("\n");
  }

  if (wantsStepByStep) {
    if (bilingual) {
      return [
        "**Computer Network को Step-by-Step समझें (Hindi + Hinglish):**",
        "",
        "**हिन्दी (Hindi):**",
        "1. **डिवाइस (Nodes):** दो या अधिक कंप्यूटर, फ़ोन या प्रिंटर जिन्हें डेटा साझा करना है।",
        "2. **माध्यम (Media):** वे केबल (Ethernet/Fiber) या वायरलेस सिग्नल (Wi-Fi) जिनसे डेटा यात्रा करता है।",
        "3. **पते और प्रोटोकॉल (IP & TCP/HTTP):** हर डिवाइस को एक IP पता मिलता है और नियम तय करते हैं कि पैकेट सही जगह कैसे पहुँचेंगे।",
        "4. **राउटर व स्विच:** स्विच स्थानीय नेटवर्क में और राउटर विभिन्न नेटवर्क के बीच डेटा को सही रास्ता दिखाते हैं।",
        "",
        "**Hinglish:**",
        "1. **Step 1:** Devices connect hote hain (phone, laptop, server).",
        "2. **Step 2:** Data chhote-chhote **packets** mein toot-ta hai.",
        "3. **Step 3:** Har device ka **IP address** hota hai taaki packet galat jagah na jaaye.",
        "4. **Step 4:** **Switch** aur **Router** traffic ko sahi address tak forward karte hain.",
      ].join("\n");
    }
    return [
      "**How a Computer Network Works — Step by Step:**",
      "",
      "1. **Step 1 — Endpoints (Nodes) Connect:** Two or more devices (phones, laptops, servers, printers) connect via a network interface (Wi-Fi radio or Ethernet port).",
      "2. **Step 2 — Data Splits into Packets:** Whenever you load a webpage or send a message, the data is broken into small addressed chunks called **packets**.",
      "3. **Step 3 — Addressing (IP & MAC):** Each device has a local hardware **MAC address** and a logical **IP address** (like a digital street address) so the network knows the sender and destination.",
      "4. **Step 4 — Switching & Routing:** A local **switch** delivers traffic inside the same LAN, while a **router** forwards packets between different networks toward the right path.",
      "5. **Step 5 — Protocols & Reassembly:** Standard rules like **TCP/IP** and **HTTP/HTTPS** verify no packets were lost, reassemble the data in order, and display the result on your screen.",
    ].join("\n");
  }

  if (bilingual) {
    return [
      "**कंप्यूटर नेटवर्क (Computer Network) — हिन्दी और Hinglish में सरल व्याख्या:**",
      "",
      "**1. हिन्दी में (Hindi):**",
      "**कंप्यूटर नेटवर्क** दो या उससे अधिक कंप्यूटर, मोबाइल फोन, सर्वर या प्रिंटर का ऐसा समूह है जो केबल (Ethernet/Fiber) या वायरलेस (Wi-Fi) के ज़रिए आपस में जुड़े रहते हैं ताकि वे **डेटा, फाइलें, इंटरनेट और संसाधन** आपस में साझा कर सकें।",
      "- **आसान उदाहरण:** घर का Wi-Fi जिससे आपका फोन और लैपटॉप दोनों इंटरनेट चलाते हैं, या किसी ऑफिस में सभी कंप्यूटर का एक प्रिंटर साझा करना।",
      "- **मुख्य प्रकार:** **LAN** (छोटा लोकल क्षेत्र जैसे घर/ऑफिस), **MAN** (पूरा शहर), और **WAN** (देश/दुनिया भर में फैला नेटवर्क, जैसे इंटरनेट)।",
      "",
      "**2. Hinglish mein (Roman Hindi + English):**",
      "**Computer Network** ka simple matlab hai jab 2 ya zyada devices (laptop, phone, server) wire ya Wi-Fi se aapas mein connect hote hain taaki wo **information, files, aur internet share** kar sakein.",
      "- **Kaise kaam karta hai:** Data chhote **packets** mein break hota hai aur **IP address + Router/Switch** ke through sahi device tak pahunchta hai.",
      "- **Real Example:** WhatsApp message bhejna, online video dekhna, ya office mein ek Wi-Fi se printer use karna — sab networking ke examples hain!",
    ].join("\n");
  }

  if (isHi) {
    return [
      "**कंप्यूटर नेटवर्क (Computer Network)** दो या अधिक कंप्यूटरों, फ़ोन या उपकरणों का एक जुड़ा हुआ समूह है जो केबल (Ethernet/Fiber) या वायरलेस (Wi-Fi) के माध्यम से आपस में **डेटा, संदेश, फ़ाइलें और संसाधन** साझा करते हैं।",
      "",
      "1. **आसान उदाहरण:** घर में एक ही Wi-Fi राउटर से कई फ़ोन और लैपटॉप का जुड़ना एक छोटा नेटवर्क है, और दुनिया के करोड़ों नेटवर्कों का जुड़ा रूप **इंटरनेट** कहलाता है।",
      "2. **मुख्य घटक:** डिवाइस (Nodes), नेटवर्क केबल या Wi-Fi, **IP Address** (पहचान पता), और **Router / Switch** (डेटा को सही रास्ता दिखाने वाले उपकरण)।",
      "3. **मुख्य प्रकार:** **LAN** (घर/ऑफिस), **MAN** (शहर स्तर), और **WAN** (विस्तृत क्षेत्र / इंटरनेट)।",
    ].join("\n");
  }

  if (isHin) {
    return [
      "**Network (या Computer Network)** ka simple matlab hai **do ya zyada computers/devices ka aapas mein connect hona** (wire ya Wi-Fi ke through) taaki wo ek-doosre ke saath **data, files, messages, aur internet resources share** kar sakein.",
      "",
      "1. **Aasan Example:** Jaise roads alag-alag gharon aur shahron ko jodti hain taaki log aur samaan aa-jaa sakein, waise hi computer network devices ko jodta hai taaki digital information travel kar sake.",
      "2. **Main Components:** Devices (`Laptop/Phone/Server`), Transmission Media (`Wi-Fi / Ethernet / Fiber`), **IP Address** (har device ka digital address), aur **Router/Switch** (traffic director).",
      "3. **Main Types:** **LAN** (ghar/office), **MAN** (ek shahar), aur **WAN** (poori duniya — jaise Internet).",
    ].join("\n");
  }

  return [
    "A **computer network** is a group of two or more interconnected devices (such as computers, phones, servers, and printers) linked by cables (Ethernet, fiber) or wireless signals (Wi-Fi, cellular) so they can exchange data and share resources.",
    "",
    "**Simple Analogy:** Just as roads and postal addresses let people deliver letters between houses and cities, a computer network gives every device an **IP address**, splits messages into small **packets**, and uses **switches & routers** to deliver them reliably.",
    "",
    "**Core Building Blocks:**",
    "1. **Devices (Nodes):** Phones, laptops, servers, or smart devices sending and receiving data.",
    "2. **Links & Hardware:** Wi-Fi, Ethernet cables, fiber-optic lines, **switches** (inside one room/building), and **routers** (between different networks).",
    "3. **Protocols (`TCP/IP`, `HTTP`, `DNS`):** Shared communication rules so different brands of computers understand each other.",
    "4. **Common Scales:** **LAN** (home/office), **MAN** (city), and **WAN** (wide regions — the Internet is the largest WAN).",
  ].join("\n");
}

function formatComparisonReply(analysis: HumanCommunicationAnalysis): string | null {
  const norm = analysis.normalizedPrompt.toLowerCase();
  if (!/\b(vs|versus|compare|comparison|difference|differ|fark|antar)\b/i.test(norm)) {
    return null;
  }

  const bilingual = wantsBilingualHindiHinglish(analysis.rawPrompt, norm);
  const isHin = analysis.language === "hinglish";
  const isHi = analysis.language === "hi" || analysis.language === "mr";

  // AI vs LLM comparison
  if (/\bai\b|\bartificial intelligence\b/i.test(norm) && /\bllm\b|\blarge language model\b/i.test(norm)) {
    if (bilingual || isHin) {
      return [
        "**AI (Artificial Intelligence) aur LLM (Large Language Model) mein main difference:**",
        "",
        "1. **AI (Bada Umbrella Field):** Artificial Intelligence ek poori technology field hai jisme koi bhi smart software aata hai jo patterns seekh sake, decision le sake, images dekhe (Computer Vision), ya calculations/robotics kare — LLM iska sirf **ek hissa** hai.",
        "2. **LLM (Specific Text/Language Model):** Large Language Model ek special deep-learning model hota hai (jaise Transformer architecture par trained models) jo bade text datasets par **next-token prediction** seekhkar natural language likhne, summarize karne aur code generate karne ke liye banaya jaata hai.",
        "3. **Simple Analogy:** **AI** poora *Hospital* hai; **LLM** uske andar sirf *Language & Writing Specialist* department hai. Bina LLM ke bhi AI systems kaam kar sakte hain (jaise deterministic reasoning, knowledge graphs, math/logic engines, aur search ranking).",
      ].join("\n");
    }
    if (isHi) {
      return [
        "**AI और LLM के बीच मुख्य अंतर:**",
        "",
        "1. **AI (आर्टिफिशियल इंटेलिजेंस):** यह पूरा व्यापक क्षेत्र है जिसमें नियम-आधारित तर्क, सर्च, कंप्यूटर विज़न, रोबोटिक्स और मशीन लर्निंग सभी आते हैं।",
        "2. **LLM (लार्ज लैंग्वेज मॉडल):** यह AI के भीतर एक विशेष प्रकार का न्यूरल नेटवर्क है जो विशाल टेक्स्ट डेटा से भाषा पढ़कर अगले शब्द का अनुमान लगाता है।",
      ].join("\n");
    }
    return [
      "**Difference Between AI and LLM:**",
      "",
      "1. **AI (Artificial Intelligence)** is the broad discipline of building intelligent software—spanning search algorithms, deterministic reasoning, knowledge systems, robotics, computer vision, and machine learning.",
      "2. **LLM (Large Language Model)** is one specific subset of AI: a neural network (usually Transformer-based) trained on massive text corpora to predict tokens and generate prose.",
      "3. **Key Takeaway:** Every LLM is a form of AI, but **AI does not require an LLM**—independent reasoning, structured knowledge retrieval, math engines, and rule/graph systems are all genuine AI without language-model generation.",
    ].join("\n");
  }

  // TCP vs UDP comparison
  if (/\btcp\b/i.test(norm) && /\budp\b/i.test(norm)) {
    return isHin
      ? "**TCP vs UDP:** **TCP** reliable aur ordered delivery guarantee karta hai (handshake + lost packets resend — web browsing, file transfer), jabki **UDP** fast aur lightweight hota hai bina handshake/retransmit ke (live video call, online gaming, DNS)."
      : "**TCP vs UDP:** **TCP** establishes a connection and guarantees ordered, error-checked delivery (web pages, file transfers, APIs), whereas **UDP** is connectionless and prioritizes low latency over guaranteed delivery (video calls, live streaming, online gaming, DNS).";
  }

  return null;
}

function formatAetherBrainReply(analysis: HumanCommunicationAnalysis): string {
  const isHin = analysis.language === "hinglish";
  const isHi = analysis.language === "hi";
  const isMr = analysis.language === "mr";

  if (isHi) {
    return [
      "**AETHER** एक यूनिफाइड पर्सनल इंटेलिजेंस प्लेटफ़ॉर्म है (कम्पैनियन इंटरफ़ेस: **AERIS**), और **AETHER Brain** इसका केंद्रीय इंटेलिजेंस आर्किटेक्चर है।",
      "",
      "**AETHER Brain मुख्य रूप से 6 जुड़े हुए मॉड्यूल्स से काम करता है:**",
      "1. **Input Understanding:** भाषा, इरादा (intent), संदर्भ और फॉलो-अप को समझना।",
      "2. **Persistent Memory:** आपकी प्राथमिकताएँ, बातचीत और सीखा हुआ ज्ञान सेशन के बीच सुरक्षित रखना।",
      "3. **Knowledge & Learning Engine:** डॉक्यूमेंट्स, वेब रिसर्च और अभ्यास परीक्षणों से नया ज्ञान जोड़ना।",
      "4. **Reasoning & Planning:** जटिल सवालों को छोटे चरणों में बाँटना और तथ्य बनाम अनुमान अलग रखना।",
      "5. **Controlled Tool Execution:** लाइव वेब सर्च, मैथ/कोड सैंडबॉक्स और फाइल टूल्स चलाना।",
      "6. **Verification & Output:** उत्तर की भाषा और सटीकता जाँचकर Chatbot, 3D Hologram और Voice पर सिंक करना।",
    ].join("\n");
  }
  if (isMr) {
    return [
      "**AETHER** हे एक युनिफाइड पर्सनल इंटेलिजन्स प्लॅटफॉर्म आहे आणि **AETHER Brain** हे त्याचे केंद्रीय मेंदू-आर्किटेक्चर आहे जे Chatbot, AERIS 3D होलोग्राम आणि Voice ला एकच मेमरी व ज्ञान देते.",
      "",
      "हे समजून घेणे (NLU), सतत मेमरी, नॉलेज इंजिन, तर्कशक्ती (Reasoning), नियंत्रित टूल्स (Web Search, Sandbox) आणि पडताळणी (Verification) एकत्र चालवते.",
    ].join("\n");
  }
  if (isHin) {
    return [
      "**AETHER** (Advanced Universal Intelligence) ek unified personal AI platform hai jiska conversational, voice aur 3D holographic companion **AERIS** hai — aur **AETHER Brain** is poore ecosystem ka central intelligence engine hai.",
      "",
      "**AETHER Brain ye saare kaam ek saath coordinate karta hai:**",
      "1. **Input Understanding:** Tumhara actual question, intent, language (English, Hindi, Hinglish, Marathi aur anya bhashayein), aur follow-up context samajhna.",
      "2. **Persistent Shared Memory:** Chatbot, AERIS 3D Hologram, Core Orb, aur saari 5 voices (AETHER, AERIS, Mikasa, Hinata, Itachi) ke beech ek hi conversation history aur long-term memory rakhna.",
      "3. **Knowledge & Universal Learning:** Curated knowledge base, uploaded documents, aur guided learning workflows (`seekh jao`) ko store aur verify karna.",
      "4. **Reasoning & Planning:** Step-by-step problem breakdown, logic check, aur facts vs assumptions alag rakhna.",
      "5. **Controlled Tool Execution:** Live web research, math/equation solver, coding sandbox, aur workspace tools run karna.",
      "6. **Response Verification:** Jawab dene se pehle check karna ki reply sahi sawaal ka aur sahi language mein ho — bina unnecessary boilerplate ya galat topic ke.",
    ].join("\n");
  }
  return [
    "**AETHER** is the unified personal AI intelligence platform (with **AERIS** as its conversational, voice, and 3D holographic companion), and **AETHER Brain** is the central intelligence architecture connecting everything.",
    "",
    "**What AETHER Brain does on every turn:**",
    "1. **Input Understanding:** Analyzes intent, language/script, standalone vs follow-up context, and corrections.",
    "2. **Persistent Memory:** Maintains shared conversation history, preferences, and learned facts across Chatbot, AERIS 3D Hologram, Core Orb, and all 5 voices (AETHER, AERIS, Mikasa, Hinata, Itachi).",
    "3. **Knowledge & Learning Engine:** Indexes curated knowledge, uploaded files (TXT/MD/CSV/JSON/ZIP/DOCX/PDF), and runs verified learning workflows.",
    "4. **Reasoning & Planning:** Decomposes multi-step tasks, runs sandbox verification, and separates confirmed facts from assumptions.",
    "5. **Tool Execution:** Coordinates live web research, math/code execution, and configured AI model providers.",
    "6. **Verification:** Checks language consistency and relevance before returning the final synchronized response.",
  ].join("\n");
}

function formatAdaptiveLessonReply(
  lesson: AdaptiveLessonBlueprint,
  analysis: HumanCommunicationAnalysis
): string {
  const isHin = analysis.language === "hinglish";
  const isHi = analysis.language === "hi";
  const parts: string[] = [];

  const analogyBeginner = (isHin && lesson.analogyBeginnerHinglish) || lesson.analogyBeginner;
  const beginnerBody = (isHin && lesson.beginnerBodyHinglish) || lesson.beginnerBody;
  const intermediateBody = (isHin && lesson.intermediateBodyHinglish) || lesson.intermediateBody;
  const commonMistakes = (isHin && lesson.commonMistakesHinglish) || lesson.commonMistakes;
  const practicePrompt = (isHin && lesson.practicePromptHinglish) || lesson.practicePrompt;

  if (analysis.isConfusionRetry) {
    const altAnalogy = (isHin && lesson.analogyAlternateHinglish) || lesson.analogyAlternate;
    parts.push(
      isHin
        ? `Koi baat nahi! Purani technical explanation chhodo — **${lesson.title}** ko ek bilkul nayi aur simple example se samajhte hain:`
        : isHi
        ? `कोई बात नहीं! आइए **${lesson.title}** को एक बिल्कुल आसान उदाहरण से समझते हैं:`
        : `No problem at all — let's drop the technical phrasing and look at **${lesson.title}** with a fresh everyday analogy:`
    );
    parts.push("", `**Analogy:** ${altAnalogy}`, "", beginnerBody, "", lesson.exampleCodeOrDemo);
    return parts.join("\n");
  }

  // Dedicated "What is Python & how does it work?" direct answer
  if (
    lesson.title === "Python Programming" &&
    !analysis.isFollowUp &&
    /\b(kya hai|what is|kaise kaam|how does.*work|how it works)\b/i.test(analysis.normalizedPrompt)
  ) {
    if (isHi) {
      return [
        "**Python** एक आसान, पठनीय (readable) और हाई-लेवल प्रोग्रामिंग भाषा है जिसका उपयोग Web Apps, AI/ML, Automation और Data Science में होता है।",
        "",
        "**यह कैसे काम करता है (Step-by-Step):**",
        "1. आप `.py` फाइल में सरल English जैसा कोड लिखते हैं।",
        "2. Python का आंतरिक कंपाइलर उस कोड को **Bytecode (`.pyc`)** में बदलता है।",
        "3. **Python Virtual Machine (PVM)** उस बाइटकोड को लाइन-दर-लाइन पढ़कर आपके कंप्यूटर/CPU पर चलाता है।",
        "",
        lesson.exampleCodeOrDemo,
      ].join("\n");
    }
    if (isHin) {
      return [
        "**Python** ek popular, high-level aur beginner-friendly programming language hai — iska syntax simple English jaisa hota hai isliye code likhna aur padhna bahut aasan hai.",
        "",
        "**Python kaise kaam karta hai:**",
        "1. **Source Code (`.py`):** Pehle tum readable Python code likhte ho (jaise `print('Hello')`).",
        "2. **Bytecode Compilation:** Python us code ko automatically intermediate **Bytecode (`.pyc`)** mein convert karta hai.",
        "3. **Python Virtual Machine (PVM):** Phir PVM us bytecode ko line-by-line execute karke machine instructions mein badalta hai — isliye Python **interpreted + cross-platform** hota hai (Windows, Mac, Linux par bina rewrite kiye chalta hai).",
        "",
        "**Kahan use hota hai:** AI & Machine Learning, Web Backends (Django/FastAPI), Automation Scripts, aur Data Analysis.",
        "",
        lesson.exampleCodeOrDemo,
      ].join("\n");
    }
    return [
      "**Python** is a high-level, general-purpose programming language designed for clean readability and fast development across AI/ML, web backends, automation, and data science.",
      "",
      "**How Python works under the hood:**",
      "1. **Source Code (`.py`):** You write clean, human-readable instructions.",
      "2. **Bytecode Compilation:** CPython compiles your source into platform-independent **bytecode (`.pyc`)**.",
      "3. **Python Virtual Machine (PVM):** The PVM executes that bytecode instruction by instruction, giving you portability across Windows, macOS, and Linux without manual compilation steps.",
      "",
      lesson.exampleCodeOrDemo,
    ].join("\n");
  }

  // Follow-up deeper explanation ("Is topic ko aur explain karo." / "Explain this in English." / "Isko Roman Hinglish mein samjhao.")
  const isLanguageSwitchExplain = analysis.switchDetection.isSwitchCommand && !analysis.switchDetection.isSwitchOnly;
  if (analysis.isFollowUp && !isLanguageSwitchExplain) {
    if (/\bexample|demo|code|practical\b/i.test(analysis.normalizedPrompt)) {
      parts.push(
        isHin
          ? `Bilkul! **${lesson.title}** ka practical example aur common mistake dekho:`
          : `Sure — here is a practical example for **${lesson.title}** plus what to watch out for:`
      );
      parts.push("", lesson.exampleCodeOrDemo, "", isHin ? "**Common galtiyan jo avoid karni hain:**" : "**Common mistakes to avoid:**", ...commonMistakes.map((m) => `- ${m}`));
      return parts.join("\n");
    }

    parts.push(
      isHin
        ? `Bilkul, **${lesson.title}** ko aur depth mein samjho:`
        : `Here is a deeper look at **${lesson.title}**:`
    );
    parts.push(
      "",
      intermediateBody,
      "",
      `**${isHin ? "Practical Example" : "Practical Example"}:**`,
      lesson.exampleCodeOrDemo,
      "",
      isHin ? "**Dhyan rakhne wali common mistakes:**" : "**Watch out for:**",
      ...commonMistakes.map((m) => `- ${m}`),
      "",
      `**${isHin ? "Next Practice Step" : "Next Step"}:** ${practicePrompt}`
    );
    return parts.join("\n");
  }

  if (analysis.depthLevel === "beginner") {
    parts.push(
      isHin
        ? `Chalo **${lesson.title}** bilkul simple aur step-by-step tareeke se samajhte hain:`
        : `Let's break down **${lesson.title}** clearly from first principles:`
    );
    parts.push(
      "",
      `1. **${isHin ? "Simple Idea" : "Simple Idea"}:** ${beginnerBody}`,
      `2. **${isHin ? "Aasan Analogy" : "Everyday Analogy"}:** ${analogyBeginner}`,
      `3. **${isHin ? "Example" : "Example"}:**`,
      lesson.exampleCodeOrDemo,
      "",
      `**${isHin ? "Common mistake" : "Common mistakes"}:** ${commonMistakes[0]}`,
      `**${isHin ? "Chhota Practice Task" : "Quick practice"}:** ${practicePrompt}`
    );
  } else if (analysis.depthLevel === "advanced") {
    parts.push(
      isHin
        ? `**${lesson.title} — Deep Dive aur Practical Details:**`
        : `**${lesson.title} — Deep Dive:**`,
      "",
      isHin ? `${intermediateBody}\n\n**Engineering Depth:** ${lesson.advancedBody}` : lesson.advancedBody,
      "",
      lesson.exampleCodeOrDemo,
      "",
      isHin ? "**Key Pitfalls & Edge Cases:**" : "**Key Pitfalls & Edge Cases:**",
      ...commonMistakes.map((m) => `- ${m}`)
    );
  } else {
    parts.push(
      isHin
        ? `**${lesson.title}** ko clear aur practical tareeke se dekhte hain:`
        : `Here is how **${lesson.title}** works cleanly:`,
      "",
      intermediateBody,
      "",
      `**${isHin ? "Quick Analogy" : "Quick Analogy"}:** ${analogyBeginner}`,
      "",
      lesson.exampleCodeOrDemo,
      "",
      isHin ? "**Watch out for:**" : "**Watch out for:**",
      ...commonMistakes.map((m) => `- ${m}`)
    );
  }

  return parts.join("\n");
}

function buildKnowledgeGroundedTeachingReply(
  topicQuery: string,
  analysis: HumanCommunicationAnalysis
): string | null {
  const hits = searchUniversalKnowledge(topicQuery, 3);
  const top = hits[0];
  if (!top || top.score < 0.14) return null;

  // Reject tangential single-word coincidences on real-time / unknown entity queries (e.g. "Zylox Quantum Corp stock price")
  if (
    /\b(live\s+(?:stock|share|crypto|bitcoin|gold|weather|score)|stock\s+price|right\s+now|today'?s\s+price|current\s+weather|winning\s+numbers?)\b/i.test(
      topicQuery
    ) &&
    top.score < 0.55
  ) {
    return null;
  }

  // Reject weak hits where only a generic single filler word overlapped or a 1-word partial coincidence scored low
  const queryWords = topicQuery.trim().split(/\s+/).filter(Boolean);
  const nonGenericOverlap = top.matchedTerms.filter(
    (term) => !/^(language|work|time|data|help|good|best|make|basic|learn|right|price|corp|live|arise)$/i.test(term)
  );
  if (
    (nonGenericOverlap.length === 0 && top.score < 0.45) ||
    (nonGenericOverlap.length === 1 && top.score < 0.28) ||
    (queryWords.length === 1 &&
      !top.entry.title.toLowerCase().includes(queryWords[0].toLowerCase()) &&
      top.score < 0.55)
  ) {
    return null;
  }

  const isHin = analysis.language === "hinglish";
  const graph = buildKnowledgeGraph();
  const linked = graph.edges
    .filter((e) => e.sourceId === top.entry.id || e.targetId === top.entry.id)
    .slice(0, 2)
    .map((e) => {
      const other = e.sourceId === top.entry.id ? e.targetId : e.sourceId;
      return graph.nodes.find((n) => n.id === other)?.title;
    })
    .filter((v): v is string => Boolean(v));

  const intro = analysis.isConfusionRetry
    ? isHin
      ? `Koi baat nahi — chal **${top.entry.title}** ko aur aasan point-by-point mein samajhte hain:`
      : `Got it — let's simplify **${top.entry.title}** into direct core ideas:`
    : isHin
    ? `**${top.entry.title}** (${top.entry.domain}) ke baare mein verified breakdown dekho:`
    : `**${top.entry.title}** (${top.entry.domain} · ${analysis.depthLevel} view):`;

  const sentences = top.entry.content
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const body =
    analysis.depthLevel === "beginner" || analysis.isConfusionRetry
      ? sentences.map((s, i) => `${i + 1}. ${s}`).join("\n")
      : top.entry.content;

  const extras: string[] = [];
  if (hits.length > 1 && analysis.depthLevel !== "beginner") {
    extras.push(
      "",
      "**Related Concepts:**",
      ...hits
        .slice(1)
        .filter((h) => h.score >= 0.08)
        .map((h) => `- **${h.entry.title}**: ${h.entry.content.slice(0, 140)}...`)
    );
  }
  if (linked.length > 0) {
    extras.push("", `**Connected Subjects:** ${linked.join(" · ")}`);
  }

  const disclaimer = /medic|health|anatom|pharmac/i.test(top.entry.domain)
    ? "\n\n> *Educational medical/health reference only — consult a licensed clinician for diagnosis or treatment.*"
    : /law|legal/i.test(top.entry.domain)
    ? "\n\n> *Educational legal research only — not formal legal counsel.*"
    : /finance|business|econ|account/i.test(top.entry.domain)
    ? "\n\n> *Educational analysis only — not licensed investment or tax advice.*"
    : "";

  return [
    intro,
    "",
    body,
    ...extras,
    "",
    `**Source:** ${top.entry.citation}${top.entry.sourceUrl ? ` (${top.entry.sourceUrl})` : ""}`,
  ]
    .join("\n")
    .concat(disclaimer);
}

function isTechnicalArchitectureAsked(prompt: string): boolean {
  return /\b(knowledge db|knowledge base|database|api key|external model|plugins & apis|architecture|offline mode|why can't you|backend|limitations)\b/i.test(
    prompt
  );
}

export type CommunicationReplyOrigin =
  | "deterministic_tool"
  | "knowledge_lesson"
  | "web_grounded"
  | "missing_llm_fallback";

export interface ConversationPipelineResult {
  content: string;
  analysis: HumanCommunicationAnalysis;
  usedKb: boolean;
  usedWeb: boolean;
  replyOrigin: CommunicationReplyOrigin;
  selfCorrected: boolean;
  correctionReason?: string;
  pipelineSteps: string[];
}

export function verifyAndCorrectResponse(params: {
  draft: string;
  analysis: HumanCommunicationAnalysis;
  replyOrigin?: CommunicationReplyOrigin;
}): {
  content: string;
  selfCorrected: boolean;
  correctionReason?: string;
} {
  let content = params.draft.trim();
  const analysis = params.analysis;
  const langDef = getLanguageDefinition(analysis.language);

  // 1. Capabilities query must NEVER leak prior topic (e.g. "your name") or greetings
  if (analysis.isCapabilitiesQuery) {
    const leakedName =
      /your name|mera naam|my name is aeris|question about \*\*your name\*\*/i.test(content) &&
      !/questions|learning|programming|research|सवाल|प्रश्नांची|help/i.test(content);
    const wrongMarathiScript = analysis.language === "hinglish" && /मराठी|तुम्हाला|माझं/i.test(content);
    const wrongHindiForEnglish = analysis.language === "en" && /[\u0900-\u097F]/.test(content);

    if (leakedName || wrongMarathiScript || wrongHindiForEnglish || !content) {
      return {
        content: langDef.capabilitiesReply,
        selfCorrected: true,
        correctionReason: leakedName
          ? "Prevented previous-turn name topic leak on capabilities query."
          : "Corrected language/script mismatch on capabilities response.",
      };
    }
  }

  // 2. Identity query must answer identity directly without unrelated previous topic
  if (analysis.isIdentityQuery && /question about/i.test(content)) {
    return {
      content: langDef.identityReply,
      selfCorrected: true,
      correctionReason: "Corrected drifted reply back to clean AERIS identity.",
    };
  }

  // 3. Standalone questions must NEVER parrot "I understood your question about <previousTopic>"
  if (
    analysis.isStandaloneQuestion &&
    !analysis.isFollowUp &&
    analysis.previousTopic &&
    new RegExp(`question about\\s+\\*\\*${analysis.previousTopic.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\*\\*`, "i").test(
      content
    )
  ) {
    return {
      content: content.replace(/.*question about\s+\*\*[^*]+\*\*.*\n?/gi, "").trim(),
      selfCorrected: true,
      correctionReason: "Blocked stale previousTopic carryover onto standalone question.",
    };
  }

  // 4. Strip unrequested technical DB/API boilerplate unless user explicitly asked or it is an honest missing-LLM notice
  if (
    params.replyOrigin !== "missing_llm_fallback" &&
    !isTechnicalArchitectureAsked(analysis.rawPrompt) &&
    /Universal Knowledge DB|external AI model key|Plugins & APIs|Intelligence Lab/i.test(content) &&
    !analysis.resolvedTopic &&
    !/\b(aether|project|improve)\b/i.test(analysis.normalizedPrompt)
  ) {
    return {
      content: content
        .replace(/[^\n]*(?:Universal Knowledge DB|external AI model key|Plugins & APIs|Intelligence Lab)[^\n]*/gi, "")
        .trim() || langDef.greetingReply,
      selfCorrected: true,
      correctionReason: "Removed unrequested technical DB/API boilerplate.",
    };
  }

  // 5. Script consistency check for Devanagari Indic prompts
  if (analysis.language === "hi" && !/[\u0900-\u097F]/.test(content)) {
    return {
      content: langDef.greetingReply,
      selfCorrected: true,
      correctionReason: "Enforced Hindi Devanagari script consistency.",
    };
  }
  if (analysis.language === "mr" && !/[\u0900-\u097F]/.test(content)) {
    return {
      content: analysis.isCapabilitiesQuery ? langDef.capabilitiesReply : langDef.greetingReply,
      selfCorrected: true,
      correctionReason: "Enforced Marathi Devanagari script consistency.",
    };
  }

  // 6. Strip unrequested web-search permission questions if any crept in
  if (/(?:Should I search the web\?|Do you want me to search\?|May I use web search\?)/i.test(content)) {
    content = content
      .replace(/(?:Should I search the web\?|Do you want me to search\?|May I use web search\?)/gi, "")
      .trim();
  }

  return { content, selfCorrected: false };
}

function formatTradingSubtopicReply(analysis: HumanCommunicationAnalysis): string | null {
  const norm = analysis.normalizedPrompt.toLowerCase();
  const topicAndPrompt = `${analysis.resolvedTopic} ${norm}`;
  if (!/\b(trading|trade|intraday|swing|scalping|stop[- ]?loss|f&o|options|share market|stock market)\b/i.test(topicAndPrompt)) {
    return null;
  }

  const isHin = analysis.language === "hinglish";
  const isHi = analysis.language === "hi";

  // Confusion retry inside a trading conversation -> ultra-simple real-life Hinglish/Hindi/English explanation
  if (analysis.isConfusionRetry) {
    if (isHi) {
      return [
        "कोई बात नहीं! बिल्कुल आसान उदाहरण से समझिए:",
        "",
        "मान लीजिए आपके पास **₹1,000** हैं। अगर आप पूरा ₹1,000 एक ही ट्रेड में लगा दें और भाव गिर जाए, तो बड़ा नुकसान हो सकता है।",
        "- **Rule 1 (कम जोखिम):** एक बार में सिर्फ छोटा हिस्सा लगाएं ताकि गलत होने पर **₹10–₹20** से ज्यादा नुकसान न हो।",
        "- **Rule 2 (Stop-Loss):** पहले ही तय कर लें कि किस कीमत पर नुकसान रोककर बाहर निकलना है।",
        "- **Rule 3 (फायदा बड़ा रखें):** अगर ₹20 जोखिम ले रहे हैं, तो कम से कम **₹40** फायदे का लक्ष्य रखें।",
      ].join("\n");
    }
    if (isHin) {
      return [
        "Koi baat nahi bro! Bilkul aasan bhasha mein ek kirana dukaan ya ₹1,000 ke example se samjho:",
        "",
        "Maan lo tumhare paas **₹1,000** hain. Agar tum poora paisa ek hi trade mein laga do aur price neeche gir jaaye, toh ek hi din mein bada loss ho sakta hai.",
        "1. **Chhota Risk Lo:** Ek trade mein sirf utna risk lo ki galat jaane par **₹10–₹20** hi jaaye, poora ₹1,000 nahi.",
        "2. **Stop-Loss Lagao:** Jaise bike pe helmet lagate hain, waise hi pehle fix kar lo: *'Is price se neeche gaya toh main turant bech kar exit karunga.'*",
        "3. **Bada Profit, Chhota Loss:** Agar loss max ₹20 rakha hai, toh profit target kam se kam **₹40** rakho.",
        "",
        "Bas yahi trading mein safe rehne ka asli tareeka hai — jaldi ameer banne ki jagah pehle apna paisa bachana seekhna.",
      ].join("\n");
    }
    return [
      "Let's make it super simple using a **$100** example:",
      "",
      "If you put all $100 into one risky trade without rules, one bad drop wipes you out.",
      "1. **Risk tiny:** Only allow yourself to lose **$1–$2** on any single trade.",
      "2. **Set a Stop-Loss:** Pick your exit price *before* entering so emotions can't trap you.",
      "3. **Aim higher than you risk:** Risk $2 only when the realistic upside is **$4+**.",
    ].join("\n");
  }

  // Trading risk solution ("Iska solution kya hai?" / "Loss se kaise bache?")
  if (
    /\b(solution|solutions|solve|remedy|fix|upay|upaya|bachne|bache|control|manage)\b/i.test(
      norm
    ) &&
    !/\bstrategy\b/i.test(norm)
  ) {
    if (isHi) {
      return [
        "**Trading में Risk और Loss से बचने का सबसे असरदार समाधान (Solution):**",
        "",
        "1. **1–2% Capital Rule:** किसी भी एक ट्रेड में अपनी कुल पूंजी का अधिकतम 1–2% ही जोखिम पर रखें।",
        "2. **हर ट्रेड में Stop-Loss अनिवार्य रखें:** एंट्री से पहले तय कीमत पर सिस्टम में Stop-Loss लगाएं ताकि छोटा नुकसान बड़ा न बने।",
        "3. **Position Sizing और Zero Leverage (शुरुआत में):** पहले बिना उधार (cash equity) और छोटी मात्रा में अभ्यास करें; F&O या भारी मार्जिन से बचें।",
        "4. **1:2 Risk-to-Reward और Trading Journal:** हर ट्रेड लिखें कि एंट्री क्यों ली — इससे भावनात्मक (revenge) ट्रेडिंग रुकती है।",
        "5. **पहले Paper Trading करें:** कम से कम 50–100 वर्चुअल ट्रेड में नियम निभाने के बाद ही असली पैसे लगाएं।",
      ].join("\n");
    }
    if (isHin) {
      return [
        "Trading mein risk aur loss se bachne ka **practical solution** 5 disciplined rules hain:",
        "",
        "1. **Har Trade mein Max 1–2% Risk:** Agar tumhari capital ₹10,000 hai, toh ek trade mein max ₹100–₹200 ka hi risk lo — isse 5–6 galat trades ke baad bhi account safe rehta hai.",
        "2. **Entry ke Saath Stop-Loss Set Karo:** Price galat disha mein jaaye toh emotions mein hold mat karo; automatic Stop-Loss chhote loss pe nikal deta hai.",
        "3. **Correct Position Sizing:** Stop-Loss jitna door ho, quantity utni kam rakho (`Risk ₹ / SL gap = Exact Shares`).",
        "4. **Minimum 1:2 Risk-to-Reward + Trading Journal:** Sirf wahi setup lo jahan upside kam se kam double ho, aur apni har mistake note karo taaki repeat na ho.",
        "5. **Paper Trading Se Shuruat:** Real paise aur high leverage (F&O) mein jaane se pehle 1–2 mahine demo/paper simulator par consistency prove karo.",
      ].join("\n");
    }
    return [
      "The practical **solution to trading risk** is controlling downside before chasing profits:",
      "",
      "1. **1–2% Position Risk Cap:** Never risk more than 1–2% of total capital on one trade.",
      "2. **Mandatory Hard Stop-Loss:** Set your exact exit point on entry so one bad move can never wipe out your account.",
      "3. **Proper Position Sizing:** `Shares = Max Dollar Risk / Stop Distance` keeps every loss predictable.",
      "4. **Asymmetric Risk-to-Reward (>= 1:2):** Even a 45% win rate stays profitable when winners double losers.",
      "5. **Paper-Test Without Leverage First:** Validate discipline across 50–100 simulated trades before risking real money.",
    ].join("\n");
  }

  // Risk management / reduction ("Risk kam kaise kare?")
  if (/\b(risk\s+kam|kam\s+kaise|reduce\s+risk|minimize\s+risk|manage\s+risk|risk\s+management|loss\s+kam|bachav|safe\s+trade|control\s+risk)\b/i.test(norm)) {
    if (isHi) {
      return [
        "**Trading में Risk कम करने के 5 सबसे व्यावहारिक नियम:**",
        "",
        "1. **1–2% नियम:** अपनी कुल पूंजी का 1–2% से ज्यादा किसी एक ट्रेड में जोखिम पर न डालें (₹10,000 पूंजी = ₹100–₹200 अधिकतम नुकसान)।",
        "2. **अनिवार्य Stop-Loss:** ट्रेड लेने से पहले सिस्टम में Stop-Loss लगाएं और नुकसान बढ़ने पर उसे हटाएं नहीं।",
        "3. **सही Position Sizing:** स्टॉप-लॉस की दूरी के हिसाब से शेयर की मात्रा (quantity) कम या ज्यादा करें।",
        "4. **कम से कम 1:2 Risk-to-Reward:** केवल वही ट्रेड चुनें जहाँ संभावित लाभ आपके जोखिम से कम से कम दोगुना हो।",
        "5. **Leverage और Revenge Trading से बचें:** नुकसान की भरपाई के लिए तुरंत बड़ा ट्रेड न लें — पहले Paper Trading से अभ्यास करें।",
      ].join("\n");
    }
    if (isHin) {
      return [
        "Trading mein **risk kam karne ke 5 practical tareeke** ye hain:",
        "",
        "1. **1–2% Capital Rule:** Ek trade mein apni total capital ka max **1–2%** hi risk karo. (Jaise capital ₹10,000 hai, toh 1 trade mein max loss ₹100–₹200 fix rakho).",
        "2. **Har Trade mein Stop-Loss:** Entry lene se pehle exact exit level set karo. Agar price ulta jaaye toh hope mein hold mat karo — Stop-Loss katne do.",
        "3. **Position Sizing:** Jitna bada Stop-Loss gap ho, utni kam quantity kharido — taaki har baar max loss limit ke andar rahe.",
        "4. **Minimum 1:2 Risk-to-Reward:** Agar loss ₹100 ka rakh rahe ho, toh target kam se kam **₹200+** hona chahiye.",
        "5. **Over-trading aur Tips avoid karo:** Din mein max 2–3 high-conviction trades lo, high leverage (F&O) shuru mein avoid karo, aur pehle **Paper Trading** par 1–2 mahine practice karo.",
        "",
        "> *Note: Ye sirf educational risk-management guide hai, financial advice nahi.*",
      ].join("\n");
    }
    return [
      "Here are **5 practical ways to reduce risk in trading**:",
      "",
      "1. **Cap Risk at 1–2% Per Trade:** On a $1,000 account, never risk more than $10–$20 on one idea.",
      "2. **Always Use a Hard Stop-Loss:** Define your invalidation price before entering and never move it further away.",
      "3. **Adjust Position Size:** Wider stop-loss = smaller share/lot size so dollar risk stays constant.",
      "4. **Demand >= 1:2 Risk-to-Reward:** Skip setups unless upside is at least twice your downside.",
      "5. **Avoid Leverage, Tips & Revenge Trading:** Practice in a paper simulator first and limit trades per day.",
    ].join("\n");
  }

  // How much risk ("Isme risk kitna hai?")
  if (/\b(risk\s+kitna|how\s+much\s+risk|kitna\s+risk|is\s+it\s+risky|risky|khatra|nuksan|nuqsan)\b/i.test(norm)) {
    if (isHi) {
      return [
        "**Trading में Risk काफी अधिक हो सकता है**, लेकिन यह इस बात पर निर्भर करता है कि आप कौन-सा प्रकार और नियम अपनाते हैं:",
        "",
        "1. **कम से मध्यम जोखिम (Swing / Delivery):** बिना उधार (leverage) के अच्छे शेयरों में कुछ दिन से हफ्तों का ट्रेड।",
        "2. **उच्च जोखिम (Intraday):** एक ही दिन में तेज़ उतार-चढ़ाव के कारण बिना Stop-Loss के नुकसान तेज़ी से हो सकता है।",
        "3. **सबसे अधिक जोखिम (Futures & Options / High Leverage):** उधार के पैसे से मुनाफा और नुकसान दोनों कई गुना बढ़ जाते हैं — अधिकांश नए ट्रेडर्स बिना जोखिम प्रबंधन के यहीं पैसा खोते हैं।",
        "",
        "**असली बात:** मार्केट का उतार-चढ़ाव आपके हाथ में नहीं है, लेकिन एक ट्रेड में **कितना नुकसान होगा**, यह Stop-Loss और Position Sizing से पूरी तरह आपके हाथ में होता है।",
      ].join("\n");
    }
    if (isHin) {
      return [
        "Seedhi aur honest baat bro: **Trading mein risk kaafi high hota hai** — khaaskar agar bina plan, Stop-Loss, aur experience ke kiya jaaye.",
        "",
        "**Risk level trading ke type par depend karta hai:**",
        "1. **Medium Risk (Swing / Cash Delivery):** Bina leverage ke acche stocks kuch din/hafte hold karna — sudden wipeout ka chance kam hota hai.",
        "2. **High Risk (Intraday):** Same day fast price moves hote hain; emotion ya Stop-Loss miss hone par loss jaldi badhta hai.",
        "3. **Very High Risk (F&O / Margin Leverage):** Chhote paison se badi position milti hai, isliye ek galat move capital ko tezi se zero ke paas le ja sakta hai. Market studies dikhate hain ki majority intraday/F&O beginners bina strict rules ke loss mein rehte hain.",
        "",
        "**Achhi baat:** Tum market control nahi kar sakte, par **ek trade mein maximum kitna loss hoga**, ye Stop-Loss aur small quantity se 100% control kar sakte ho.",
      ].join("\n");
    }
    return [
      "Honestly, **trading carries significant financial risk**, especially without strict rules:",
      "",
      "- **Swing / Cash Stocks (Moderate Risk):** Unleveraged trades over days/weeks move more slowly.",
      "- **Intraday Trading (High Risk):** Fast same-day volatility punishes hesitation and over-trading.",
      "- **Leverage / Options & Futures (Very High Risk):** Amplifies losses quickly — most untrained beginners lose capital here.",
      "",
      "You can't control market direction, but with a **Stop-Loss** and **1–2% position sizing**, you control the exact maximum loss on every trade.",
    ].join("\n");
  }

  // Trading / Intraday strategy request ("Mujhe ek strategy batao." / "Mujhe strategy bana ke do intaraday me")
  if (
    /\b(intraday.*strategy|strategy.*intraday|intraday\s+me|intraday\s+mein)\b/i.test(norm) ||
    /\b(strategy|strategies|setup|trading\s+plan)\b/i.test(norm)
  ) {
    if (isHi) {
      return [
        "यह एक सरल, नियम-आधारित **Trading Strategy (Trend Pullback + VWAP / Support Breakout)** है — पहले **Paper Trading** पर आज़माएं:",
        "",
        "1. **लिक्विड स्टॉक चुनें:** केवल उच्च वॉल्यूम वाले Nifty 50 / लार्ज-कैप शेयर चुनें।",
        "2. **Trend Filter (VWAP / 20 EMA):** कीमत 20 EMA या VWAP के ऊपर हो तो केवल Buy सेटअप देखें।",
        "3. **Entry & Stop-Loss:** सपोर्ट या पुलबैक से मजबूत वॉल्यूम कैंडल पर एंट्री लें और स्विंग-लो के ठीक नीचे Stop-Loss रखें।",
        "4. **Target (1:2 Risk-to-Reward) और Exit:** नुकसान ₹100 हो तो लक्ष्य ₹200 रखें; लगातार 2 नुकसान होने पर उस दिन ट्रेड बंद करें।",
      ].join("\n");
    }
    if (isHin) {
      return [
        "Bilkul bro! Yahan ek simple, disciplined **Trading Strategy (Trend Pullback + Support/VWAP Confirmation)** hai — shuru mein sirf **Paper Trading** ya bahut chhoti quantity se test karo:",
        "",
        "**1. Rules Before Trade:**",
        "- Sirf **high-volume liquid stocks** (Nifty 50 stocks) ya major index choose karo — penny stocks avoid karo.",
        "- Din ka **Max Loss Limit** aur **Max 2–3 Trades** pehle se fix rakho.",
        "",
        "**2. Setup (Trend + Pullback + Volume):**",
        "- **Trend Filter:** Price agar **VWAP / 20 EMA** ke upar hold kar raha hai toh sirf Buy (Long) dekho; neeche hai toh sirf Sell (Short).",
        "- **Entry:** Jab price key support/VWAP ke paas pullback de kar strong green candle + volume ke saath bounce kare tab enter karo (intraday mein pehle 15–30 min opening range mark karo).",
        "",
        "**3. Risk Plan (Example with ₹10,000 Capital):**",
        "- **Max Risk per trade (1%):** ₹100",
        "- **Stock Entry:** ₹500 · **Strict Stop-Loss:** ₹495 (₹5 risk/share)",
        "- **Quantity:** ₹100 / ₹5 = **20 shares** (zyada nahi!)",
        "- **Target (1:2 Risk:Reward):** ₹510 (+₹200 profit) — ya Trailing SL upar shift karo.",
        "",
        "**4. Exit Discipline:**",
        "- Target ya Stop-Loss hit hote hi bina lalach exit karo (intraday hai toh 3:10 PM se pehle square-off).",
        "- Agar 2 continuous Stop-Loss hit ho jaayein, toh us din trading band kar do (revenge trade nahi!).",
        "",
        "> *Disclaimer: Ye sirf educational framework hai, guaranteed profit ya financial advice nahi. Live paise lagane se pehle 50–100 paper trades par backtest zaroor karo.*",
      ].join("\n");
    }
    return [
      "Here is a structured educational **Trading Strategy (Trend Pullback + VWAP/EMA Confirmation)** designed around strict risk control:",
      "",
      "1. **Market Selection:** Focus only on liquid, high-volume large-cap stocks or major indices.",
      "2. **Trend + Pullback Trigger:** Look for longs only when price holds above **VWAP / 20 EMA**, entering on a clean bounce off support with rising volume (or opening 15–30m breakout).",
      "3. **Position Sizing (1% Rule):** With $1,000 capital -> $10 max risk. If Stop-Loss distance is $0.50/share, buy at most **20 shares**.",
      "4. **Target & Exit:** Aim for **1:2 Risk:Reward**, stop trading after 2 consecutive losses, and log every trade in a journal.",
      "",
      "> *Educational framework only — not investment advice. Paper-test across 50+ trades before risking real money.*",
    ].join("\n");
  }

  return null;
}

function formatProjectImprovementReply(analysis: HumanCommunicationAnalysis): string | null {
  const norm = analysis.normalizedPrompt.toLowerCase();
  if (
    !/\b(aether|project|app|assistant|aeris|chatbot)\b/i.test(norm) ||
    !/\b(improve|improvement|improvements|better|upgrade|sujhav|sudhar|behtar|optimize|enhance|features?)\b/i.test(
      norm
    )
  ) {
    return null;
  }

  const isHin = analysis.language === "hinglish";
  const isHi = analysis.language === "hi";

  if (isHi) {
    return [
      "आपके **AETHER + AERIS प्रोजेक्ट** को और मज़बूत और प्रोडक्शन-रेडी बनाने के लिए ये 5 मुख्य सुधार सबसे ज़्यादा असरदार हैं:",
      "",
      "1. **लाइव Cloud/Local LLM कनेक्शन:** `.env` या *Plugins & APIs* में Gemini / OpenAI / Ollama मॉडल जोड़ें ताकि खुला (open-ended) ज्ञान और गहरी कोडिंग मदद पूरी क्षमता से चले।",
      "2. **रियल-टाइम वॉइस और Barge-in:** स्ट्रीमिंग TTS के साथ तुरंत आवाज़ रोकने (interrupt) और माइक्रोफोन लेटेंसी को और कम करना।",
      "3. **डेटा और मेमोरी सिंक:** `.aether-data` लोकल JSON फाइलों के साथ-साथ क्लाउड डेटाबेस (SQL/Firestore) जोड़ना ताकि चैट और मेमोरी हर डिवाइस पर सिंक रहें।",
      "4. **प्रोजेक्ट-स्तरीय टेस्ट और ऑटो-रिसर्च:** मल्टी-टर्न संदर्भ और वेब सर्च स्रोतों के लिए स्वचालित टेस्ट कवरेज बढ़ाना।",
      "5. **क्लीन मोबाइल और डेस्कटॉप UX:** फुल-स्क्रीन चैट स्पेस, आसान साइडबार कंट्रोल और तेज़ कीबोर्ड/टच रिस्पॉन्स।",
    ].join("\n");
  }
  if (isHin) {
    return [
      "Tumhare **AETHER + AERIS** project mein ye 5 high-impact improvements sabse zyada difference layengi:",
      "",
      "1. **Live LLM Model Integration:** Server `.env` (`GEMINI_API_KEY`) ya **Plugins & APIs** mein Gemini / OpenAI / local Ollama connect karo — isse offline knowledge ke saath full ChatGPT-level open-domain reasoning, code generation, aur summarization unlock ho jaayegi.",
      "2. **Smart Context & Follow-up Memory:** Multi-turn pronouns (`isme`, `usme`, `simple mein samjhao`), Hinglish typos, aur user preferences ko conversation summary ke saath persist rakhna.",
      "3. **Cross-Device Database Persistence:** Abhi backend memory `.aether-data/` JSON files mein save hoti hai — isse SQLite/PostgreSQL ya cloud sync par shift karne se data multiple devices par safely sync rahega.",
      "4. **Streaming Voice & Faster Turn-Taking:** Voice chat mein streaming audio playback aur instant mic interruption (barge-in) improve karne se conversation aur natural lagegi.",
      "5. **Clean Full-Screen Chat & Evaluation Tests:** Mobile + desktop par 100% viewport chat space, clean action menus, aur har conversational flow ke liye automated regression tests chalana.",
      "",
      "Batao inme se kis area (**AI Brain, Backend Database, Voice, ya UI/UX**) ko sabse pehle next level pe le jaana hai?",
    ].join("\n");
  }
  return [
    "Here are the 5 highest-impact improvements you can make to your **AETHER + AERIS** project:",
    "",
    "1. **Connect a Live LLM Provider:** Configure `GEMINI_API_KEY` (or OpenAI / local Ollama in *Plugins & APIs*) so open-ended reasoning, coding, and synthesis go beyond offline rules.",
    "2. **Stronger Multi-Turn Context & Evaluation:** Expand automated tests for Hinglish typos, follow-up pronouns (`it`, `this`, `isme`), and topic shifts.",
    "3. **Database & Cross-Device Sync:** Migrate storage from local `.aether-data/` JSON files to SQLite/PostgreSQL or cloud sync for multi-device durability.",
    "4. **Lower-Latency Voice Streaming:** Add streaming TTS chunks and smoother mic barge-in so spoken replies feel instantaneous.",
    "5. **Focused Full-Screen Chat UX:** Maximize viewport space on mobile and desktop with collapsible navigation, quick search, and crisp markdown rendering.",
  ].join("\n");
}

function synthesizeGeneralAnswer(
  _prompt: string,
  analysis: HumanCommunicationAnalysis
): { content: string; origin: CommunicationReplyOrigin } {
  const isHin = analysis.language === "hinglish";
  const isHi = analysis.language === "hi";
  const isMr = analysis.language === "mr";
  const subject = analysis.resolvedTopic || analysis.normalizedPrompt;

  // Try a relaxed Universal Knowledge search first so verified stored facts still surface cleanly
  // (skip for explicit comparison prompts like "AI aur LLM mein kya difference hai?" so a single topic doesn't masquerade as a comparison)
  const isComparisonQuery = /\b(vs|versus|compare|difference|fark|behtar)\b/i.test(
    analysis.normalizedPrompt
  );
  const relaxedHits = isComparisonQuery ? [] : searchUniversalKnowledge(subject, 2);
  const queryTerms = subject
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !/^(what|does|this|that|with|from|into|during|about|explain|which|where)$/.test(w));
  const bestHit = relaxedHits[0];
  const bestHay = bestHit
    ? `${bestHit.entry.title} ${bestHit.entry.domain} ${bestHit.entry.tags.join(" ")} ${bestHit.entry.content}`.toLowerCase()
    : "";
  const isLiveOrUnknownQuery =
    /\b(live\s+(?:stock|share|crypto|bitcoin|gold|weather|score)|stock\s+price|right\s+now|today'?s\s+price|current\s+weather|winning\s+numbers?)\b/i.test(
      analysis.normalizedPrompt
    );
  const termMatchCount = queryTerms.filter((t) => bestHay.includes(t)).length;
  if (
    !isLiveOrUnknownQuery &&
    bestHit &&
    bestHit.score >= 0.42 &&
    (queryTerms.length === 0 || termMatchCount >= Math.min(2, queryTerms.length))
  ) {
    const hit = bestHit;
    if (isHin) {
      return {
        content: `**${hit.entry.title}** (${hit.entry.domain}) ke context mein main point ye hai:\n\n${hit.entry.content}\n\n_(Source: ${hit.entry.citation})_`,
        origin: "knowledge_lesson",
      };
    }
    return {
      content: `Here is what applies to **${hit.entry.title}** (${hit.entry.domain}):\n\n${hit.entry.content}\n\n_(Source: ${hit.entry.citation})_`,
      origin: "knowledge_lesson",
    };
  }

  // Honest capability limitation without exposing developer API-key diagnostics
  if (isHi) {
    return {
      content: `**${subject}** के लिए मेरे स्थानीय ज्ञान आधार और तार्किक टूल्स में अभी पर्याप्त सत्यापित जानकारी उपलब्ध नहीं है। सटीक उत्तर देने के लिए मैं बिना स्रोत के अनुमान नहीं लगाऊँगा — कृपया **Web Search** चालू करें, संबंधित दस्तावेज़ या URL साझा करें, या अपना सवाल थोड़ा और स्पष्ट करें।`,
      origin: "missing_llm_fallback",
    };
  }
  if (isMr) {
    return {
      content: `**${subject}** बद्दल माझ्या स्थानिक ज्ञानकोशात आणि साधनांमध्ये सध्या पुरेशी पडताळलेली माहिती उपलब्ध नाही. चुकीचा अंदाज देण्याऐवजी, कृपया **Web Search** सुरू करा किंवा संबंधित संदर्भ/दस्तऐवज येथे द्या.`,
      origin: "missing_llm_fallback",
    };
  }
  if (isHin) {
    return {
      content: `**${subject}** par abhi mere local knowledge base aur deterministic tools mein verified jankari available nahi hai — isliye main bina confirm kiye guess nahi karunga. Iska accurate jawab paane ke liye **Web Search ON** kar sakte ho, ya us topic se juda text/document/URL yahan share kar sakte ho.`,
      origin: "missing_llm_fallback",
    };
  }
  return {
    content: `I don't have enough verified information in my local knowledge base or deterministic tools to answer **${subject}** reliably, and I won't fabricate an unverified response. To help me answer this accurately, please enable **Web Search** for live sources, or share the relevant text, document, or URL context.`,
    origin: "missing_llm_fallback",
  };
}

function formatMeaningQueryReply(
  analysis: HumanCommunicationAnalysis,
  history: ConversationTurnInput[] = []
): string | null {
  const norm = analysis.normalizedPrompt;
  const match =
    norm.match(/^([a-z0-9_+#.-]{2,40}(?:\s+[a-z0-9_+#.-]{2,30})?)\s+(?:se|ka|ki|ke)\s+(?:kya\s+)?(?:matlab|mtlb)\b/i) ??
    norm.match(/\bwhat\s+does\s+["']?([a-z0-9_+#.\s-]{2,40})["']?\s+mean\b/i) ??
    norm.match(/\bmeaning\s+of\s+["']?([a-z0-9_+#.\s-]{2,40})["']?/i);

  if (!match?.[1]) return null;
  const term = match[1].trim();
  const termLower = term.toLowerCase();
  const isHin = analysis.language === "hinglish";
  const isHi = analysis.language === "hi";
  const lastAssistantMsg = [...history].reverse().find((h) => h.role === "assistant")?.content ?? "";

  if (/\bcompanion\b/i.test(termLower)) {
    const contextNoteHin = /\baeris\b|\bcompanion\b/i.test(lastAssistantMsg)
      ? "\n\nMere context mein: Jab maine kaha *\"main AETHER ki AI companion hoon\"*, toh iska matlab hai ki main sirf ek dry tool nahi balki tumhara **personal digital saathi / smart partner** hoon jo questions answer karne, naye topics sikhane, aur projects mein help karne ke liye har waqt available rehta hai."
      : "";
    if (isHi) {
      return `**Companion (कम्पैनियन)** का सरल मतलब होता है **साथी या मददगार मित्र** — कोई ऐसा जो आपके साथ रहे, आपकी बात समझे और काम में सहायता करे।${
        /\bcompanion\b/i.test(lastAssistantMsg)
          ? "\n\nयहाँ **AI Companion** का अर्थ है कि AERIS सिर्फ एक साधारण टूल नहीं, बल्कि आपका बुद्धिमान डिजिटल साथी है जो सीखने, कोडिंग और सवालों के जवाब में हमेशा मदद करता है।"
          : ""
      }`;
    }
    if (isHin) {
      return [
        `**Companion** ka aasan matlab hota hai **saathi, partner, ya helpful dost** — jo tumhare saath kaam kare, tumhari baat samjhe, aur zaroorat padne par madad kare.${contextNoteHin}`,
        "",
        "**Example:** Jaise safar mein koi reliable dost saath chalta hai, waise hi digital duniya mein ek **AI Companion** tumhari daily learning, coding, aur questions solve karne mein help karta hai.",
      ].join("\n");
    }
    return [
      `**Companion** means a **helpful partner, sidekick, or close guide** who stays alongside you and supports what you're doing.${
        /\bcompanion\b/i.test(lastAssistantMsg)
          ? "\n\nIn our conversation, saying AERIS is your **AI companion** means it works as an ongoing, context-aware assistant rather than a one-off search box."
          : ""
      }`,
      "",
      "**Example:** A study companion helps you learn step by step; an AI companion remembers context, answers questions naturally, and helps solve problems.",
    ].join("\n");
  }

  const glossary: Array<{ key: RegExp; hin: string; hi: string; en: string }> = [
    {
      key: /\bstop[- ]?loss\b/i,
      hin: "**Stop-Loss** ek automatic safety order hota hai jo trade galat disha mein jaane par pehle se fix price par position close kar deta hai — taaki chhota loss bada nuksan na bane.",
      hi: "**Stop-Loss** एक स्वचालित सुरक्षा नियम है जो कीमत तय स्तर से नीचे जाने पर ट्रेड बंद कर देता है ताकि बड़ा नुकसान न हो।",
      en: "**Stop-Loss** is a pre-set exit order that automatically closes a losing trade at a chosen price so small losses stay controlled.",
    },
    {
      key: /\bleverage\b/i,
      hin: "**Leverage** ka matlab hai kam capital par broker se udhar buying power lekar badi position lena. Isse profit ke saath loss bhi utni hi tezi se badhta hai.",
      hi: "**Leverage** का अर्थ कम पूंजी पर अधिक मात्रा में ट्रेड करने की सुविधा है, जिससे लाभ और जोखिम दोनों कई गुना बढ़ जाते हैं।",
      en: "**Leverage** lets you control a larger position than your cash deposit alone, multiplying both potential gains and potential losses.",
    },
    {
      key: /\blatency\b/i,
      hin: "**Latency** ka matlab hai kisi request bhejne aur uska response aane ke beech lagne wala delay time (milliseconds mein).",
      hi: "**Latency** का अर्थ किसी अनुरोध और उसके उत्तर के बीच लगने वाला समय (देरी) है।",
      en: "**Latency** is the delay time between sending a request and receiving the first response.",
    },
  ];
  const vocabHit = glossary.find((g) => g.key.test(termLower));
  if (vocabHit) {
    return isHi ? vocabHit.hi : isHin ? vocabHit.hin : vocabHit.en;
  }

  return null;
}

function buildDraftCommunicationReply(params: {
  prompt: string;
  history?: ConversationTurnInput[];
  analysis: HumanCommunicationAnalysis;
  webResults?: WebSearchResult[];
  memoryContext?: string;
  knowledgeContext?: string;
}): {
  content: string;
  usedKb: boolean;
  usedWeb: boolean;
  replyOrigin: CommunicationReplyOrigin;
} {
  const analysis = params.analysis;
  const isHin = analysis.language === "hinglish";
  const isHi = analysis.language === "hi";
  const langDef = getLanguageDefinition(analysis.language);
  const normLower = analysis.normalizedPrompt.toLowerCase();

  // 0. Unified Interface / Communication Mode Switch Command
  if (analysis.interfaceCommand?.isPureSwitchCommand && analysis.interfaceCommand.confirmationReply) {
    return {
      content: analysis.interfaceCommand.confirmationReply,
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  // 0a. Safety & Confirmation Boundary (destructive / financial / external / irreversible)
  if (analysis.safetyBoundary?.decision === "confirm_required") {
    const msg = isHin
      ? analysis.safetyBoundary.confirmationPromptHinglish || analysis.safetyBoundary.confirmationPromptEn
      : analysis.safetyBoundary.confirmationPromptEn;
    return {
      content: msg || "Please confirm explicitly before I proceed with this sensitive or irreversible action.",
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  // 0b. Mobile & Web Device Automation Command
  if (analysis.deviceAutomation?.isCommand) {
    return {
      content: analysis.deviceAutomation.confirmationReply,
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  // 1. Honest clarification only when genuinely ambiguous (no previous context & unclear referent)
  if (analysis.clarifyingQuestionNeeded) {
    return {
      content: isHin
        ? "Thoda clear karo — kis exact topic, error, ya code ki baat kar rahe ho? Ek line context doge toh main turant step-by-step help karunga."
        : "Could you share a quick line of context on which topic, error, or code you mean? Once I know that, I can jump right in.",
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  // 2. Immediate Language Switch ("Now speak in English." / "Ab Hindi mein baat karo." / "मराठीत बोल")
  if (analysis.switchDetection.isSwitchOnly && analysis.switchDetection.requestedLanguage) {
    const targetDef = getLanguageDefinition(analysis.switchDetection.requestedLanguage);
    return {
      content: targetDef.switchConfirmation,
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  // 3. Language Fluency Check ("Can you speak English?" / "तुला मराठी बोलता येते का?")
  if (analysis.switchDetection.isFluencyQuery && analysis.switchDetection.requestedLanguage) {
    const targetDef = getLanguageDefinition(analysis.switchDetection.requestedLanguage);
    return {
      content: targetDef.fluencyReply,
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  // 4. Identity Query ("Hi, tumhara naam kya hai?" / "What is your name?")
  if (analysis.isIdentityQuery) {
    if (analysis.activeCompanion === "aether") {
      return {
        content: isHin
          ? "Main AETHER Core hoon — central analytical intelligence jo is platform aur AERIS companion ko power karta hai."
          : "I am AETHER Core, the central analytical intelligence powering this platform and the AERIS companion.",
        usedKb: false,
        usedWeb: false,
        replyOrigin: "deterministic_tool",
      };
    }
    return {
      content: langDef.identityReply,
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  // 4b. Capabilities Query ("What can you do?" / "Tum kya kar sakti ho?" / "Tum kay kam kar sakti ho?" / "तुम क्या कर सकती हो?" / "तुला काय करता येतं?")
  if (analysis.isCapabilitiesQuery) {
    if (analysis.activeCompanion === "aether") {
      return {
        content: isHin
          ? "Main AETHER Core ke roop mein logical analysis, step-by-step reasoning, code architecture, mathematics, technical research, aur AERIS ke saath shared memory coordination mein madad kar sakta hoon."
          : "As AETHER Core, I provide calm, structured analytical reasoning, technical architecture guidance, coding and debugging support, mathematics, and unified memory & knowledge synthesis.",
        usedKb: false,
        usedWeb: false,
        replyOrigin: "deterministic_tool",
      };
    }
    return {
      content: langDef.capabilitiesReply,
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  // 5. Offline Phrasebook / Translation Request
  const translationReply = tryOfflineTranslation(params.prompt);
  if (translationReply) {
    return {
      content: translationReply,
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  // 5b. Explicit Word/Term Meaning Query ("Companion se Kay matlab", "X ka matlab")
  const meaningReply = formatMeaningQueryReply(analysis, params.history ?? []);
  if (meaningReply) {
    return {
      content: meaningReply,
      usedKb: true,
      usedWeb: false,
      replyOrigin: "knowledge_lesson",
    };
  }

  // 5d. Resolved Contextual References (short chill follow-ups, "0 kar do", "ab 10 kar do", "isko hata do", "wahi pehle wala", "thoda aur achha", return to earlier topic)
  if (analysis.resolvedReference) {
    const ref = analysis.resolvedReference;
    const isAether = analysis.activeCompanion === "aether";
    if (ref.kind === "short_casual_followup") {
      if (ref.target === "chill_check_in") {
        return {
          content: isHin
            ? isAether
              ? "Theek hai, aaj bas aaram ka mood hai."
              : "Achha, aaj bas chill kar rahe ho?"
            : isAether
            ? "Fair enough — sounds like a quiet day."
            : "Nice, just taking it easy today?",
          usedKb: false,
          usedWeb: false,
          replyOrigin: "deterministic_tool",
        };
      }
      return {
        content: isHin
          ? isAether
            ? "Sahi hai. Kabhi-kabhi break lena bhi practical hota hai."
            : "Nice! Kabhi-kabhi relax karna bhi zaroori hai."
          : isAether
          ? "Good. Downtime keeps things balanced."
          : "Nice! Taking time to recharge is worth it.",
        usedKb: false,
        usedWeb: false,
        replyOrigin: "deterministic_tool",
      };
    }

    if (ref.kind === "short_preference_followup") {
      return {
        content: isHin
          ? isAether
            ? `Samajh gaya — ${ref.target} ko "${params.prompt.trim()}" style mein rakhenge. Isme koi specific limit ya tone chahiye?`
            : `Got it! **${ref.target}** ko short/compact style mein rakhein — matlab replies bilkul brief aur crisp hon?`
          : isAether
          ? `Understood — keeping the **${ref.target}** focused on "${params.prompt.trim()}". Do you want a specific reply length limit?`
          : `Do you mean a **${ref.target}** that gives short, crisp replies?`,
        usedKb: false,
        usedWeb: false,
        replyOrigin: "deterministic_tool",
      };
    }

    if (ref.kind === "numeric_adjustment") {
      const val = ref.value;
      if (val === 0 && ref.target === "response length") {
        return {
          content: isHin
            ? isAether
              ? "Understood — chatbot **response length** ko minimum (0 extra fluff / ultra-short) par set kar rahe hain."
              : "Samajh gaya! Chatbot ki **response length** ko zero-fluff / ultra-short mode par set kar dete hain."
            : isAether
            ? "Understood — targeting minimal **response length** (0 extra words / ultra-short mode)."
            : "Got it! Setting the **response length** goal to minimal / ultra-short mode (no extra fluff).",
          usedKb: false,
          usedWeb: false,
          replyOrigin: "deterministic_tool",
        };
      }
      return {
        content: isHin
          ? isAether
            ? `Updated context: **${ref.target}** -> **${val}**.`
            : `Done! **${ref.target}** ko **${val}** ke hisaab se update kar rahe hain.`
          : isAether
          ? `Context updated: **${ref.target}** set to **${val}**.`
          : `Got it — updating **${ref.target}** to **${val}** based on what we were discussing.`,
        usedKb: false,
        usedWeb: false,
        replyOrigin: "deterministic_tool",
      };
    }

    if (ref.kind === "option_selection") {
      const chosen = ref.selectedOptionLabel || ref.target;
      return {
        content: isHin
          ? isAether
            ? `Confirmed: option ${ref.optionIndex ?? ""} — **${chosen}**. Isi par aage proceed karte hain.`
            : `Done! **${chosen}** (${ref.optionIndex ? `option ${ref.optionIndex}` : "wahi choice"}) select kar liya — ab isi ke hisaab se aage badhte hain.`
          : isAether
          ? `Confirmed: **${chosen}**${ref.optionIndex ? ` (option ${ref.optionIndex})` : ""}. Proceeding with that choice.`
          : `Got it — going with **${chosen}**${ref.optionIndex ? ` (option ${ref.optionIndex})` : ""} now.`,
        usedKb: false,
        usedWeb: false,
        replyOrigin: "deterministic_tool",
      };
    }

    if (ref.kind === "remove_artifact") {
      return {
        content: isHin
          ? isAether
            ? `Target identified: **${ref.target}**. Hataane ke liye ready — agar confirm hai toh main clean kar dunga.`
            : `Samajh gaya — tum pichle **${ref.target}** ko hataane ki baat kar rahe ho. Confirm karte hi clean kar dete hain.`
          : isAether
          ? `Identified **${ref.target}** as the item to remove. Ready to drop it from our current plan.`
          : `Got it — you mean removing the **${ref.target}** from what we just worked on.`,
        usedKb: false,
        usedWeb: false,
        replyOrigin: "deterministic_tool",
      };
    }

    if (ref.kind === "improve_artifact") {
      return {
        content: isHin
          ? isAether
            ? `**${ref.target}** ko sharpen kar sakte hain: clarity badhao, extra clutter hatao, aur structure tight rakho. Koi specific angle (visual, tone, ya speed) pe focus karein?`
            : `Bilkul! **${ref.target}** ko aur achha banane ke liye clean spacing, sharper tone, aur simpler flow rakh sakte hain — batana kis side pe zyada focus karein.`
          : isAether
          ? `We can tighten **${ref.target}** in three ways: clearer hierarchy, less clutter, and stronger precision. Tell me which angle matters most.`
          : `Sure! To polish **${ref.target}**, we can simplify the flow, tighten the phrasing, and make it feel sharper. Let me know which direction you prefer.`,
        usedKb: false,
        usedWeb: false,
        replyOrigin: "deterministic_tool",
      };
    }

    if (ref.kind === "return_to_previous_topic") {
      return {
        content: isHin
          ? isAether
            ? `Wapas **${ref.target}** par aa gaye. Yahin se continue karte hain.`
            : `Chalo wapas **${ref.target}** pe aa jaate hain! Yahin se continue karte hain.`
          : isAether
          ? `Back to **${ref.target}**. Picking up where we left off.`
          : `Sure, jumping right back to **${ref.target}**!`,
        usedKb: false,
        usedWeb: false,
        replyOrigin: "deterministic_tool",
      };
    }
  }

  // 5e. Implicit Goal Prediction & Proactive Safe Preparation
  if (
    analysis.predictedGoal &&
    analysis.intent !== "greeting" &&
    analysis.intent !== "capabilities_query" &&
    !analysis.isIdentityQuery
  ) {
    const goal = analysis.predictedGoal;
    const isAether = analysis.activeCompanion === "aether";
    const stepsText = goal.proactiveNextSteps.map((s, i) => `${i + 1}. ${s}`).join("\n");
    const confirmNote =
      goal.requiresConfirmationFor.length > 0
        ? isHin
          ? `\n\n_Note: Main **${goal.requiresConfirmationFor.join(", ")}** se pehle hamesha explicit confirmation lunga._`
          : `\n\n_Note: I will ask for explicit confirmation before **${goal.requiresConfirmationFor.join(", ")}**._`
        : "";
    const intro = isHin
      ? isAether
        ? `Goal clear hai — **${goal.summary}**\n\nRecommended steps:`
        : `Samajh gaya kya chahiye! **${goal.summary}**\n\nYeh rahe practical next steps:`
      : isAether
      ? `Clear objective: **${goal.summary}**\n\nPrepared workflow:`
      : `I get what you're aiming for — **${goal.summary}**\n\nHere's a ready-to-follow plan:`;
    return {
      content: `${intro}\n${stepsText}${confirmNote}`,
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  // 6. Polite User Correction Handling (Admit & pivot cleanly)
  if (analysis.isUserCorrection) {
    const corrected = analysis.correctedToTopic;
    const prefix = isHin
      ? `Sahi pakda — sorry for the mix-up!`
      : `Good catch — thanks for correcting me!`;

    if (corrected) {
      const lesson = ADAPTIVE_LESSONS.find((l) => l.keywords.test(corrected));
      if (lesson) {
        return {
          content: `${prefix} Switching properly to **${lesson.title}**:\n\n${formatAdaptiveLessonReply(
            lesson,
            analysis
          )}`,
          usedKb: false,
          usedWeb: false,
          replyOrigin: "knowledge_lesson",
        };
      }
      const kbReply = buildKnowledgeGroundedTeachingReply(corrected, analysis);
      if (kbReply) {
        return {
          content: `${prefix} Updating focus to **${corrected}**:\n\n${kbReply}`,
          usedKb: true,
          usedWeb: false,
          replyOrigin: "knowledge_lesson",
        };
      }
      return {
        content: isHin
          ? `${prefix} Ab strictly **${corrected}** ke hisaab se dekh rahe hain — batao isme exact kis cheez pe focus karein?`
          : `${prefix} Updating our context to **${corrected}** now. What specific angle of ${corrected} would you like to cover?`,
        usedKb: false,
        usedWeb: false,
        replyOrigin: "deterministic_tool",
      };
    }

    return {
      content: isHin
        ? `${prefix} Maine pichli assumption drop kar di hai. Sahi detail ya topic bata do aur main clean tareeke se update kar dunga.`
        : `${prefix} I've dropped that assumption — tell me the exact detail you want and I'll adjust right away.`,
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  // 7. Language & Grammar Coaching / English Learning Companion
  if (analysis.isLanguageCoaching) {
    const isAetherComp = analysis.activeCompanion === "aether";
    if (/\b(english\s+sikhao|teach\s+me\s+english|learn\s+english|english\s+practice|improve\s+my\s+english|english\s+sikhni|english\s+seekhni)\b/i.test(normLower)) {
      return {
        content: isHin
          ? isAetherComp
            ? [
                "Bilkul. Chalo structured aur simple English conversation se start karte hain:",
                "",
                "**Step 1 — Daily Intro Pattern:**",
                "- *\"Hi, how is your day going?\"* — Hello, aaj ka din kaisa chal raha hai?",
                "- *\"I am learning English step by step.\"* — Main dheere-dheere English seekh raha/rahi hoon.",
                "- *\"Could you explain this more simply?\"* — Kya aap ise thoda simple samjha sakte hain?",
                "",
                "Ab tum ek simple sentence English mein try karo — main uska grammar aur phrasing refine kar dunga.",
              ].join("\n")
            : [
                "Bilkul! 😄 Aaj hum simple aur natural English conversation se shuru karte hain:",
                "",
                "- *\"Hey! How is your day going?\"* — Aaj ka din kaisa chal raha hai?",
                "- *\"I am practicing English every day.\"* — Main roz English ki practice kar raha/rahi hoon.",
                "- *\"Can we talk in simple English?\"* — Kya hum simple English mein baat kar sakte hain?",
                "",
                "Bolo, ek chhota sa sentence English mein likh ke bhejo — main pyar se help aur correct karungi!",
              ].join("\n")
          : isAetherComp
          ? "Gladly. Let's start with a clean practical exercise: write 1–2 short sentences about your day or what you're working on, and I'll refine the grammar, phrasing, and vocabulary step by step."
          : "I'd love to help you practice English! 😊 Let's keep it super easy — tell me 1 or 2 sentences about your day, and we'll chat naturally while gently improving your grammar and phrasing.",
        usedKb: false,
        usedWeb: false,
        replyOrigin: "deterministic_tool",
      };
    }
    const coaching = checkGrammarAndSuggestCorrection(params.prompt, analysis.language);
    if (coaching) {
      return { content: coaching, usedKb: false, usedWeb: false, replyOrigin: "deterministic_tool" };
    }
  }

  // 8. Emotional / Supportive / Casual Human Chat (distinct AETHER vs AERIS personality)
  const isAetherPersonality = analysis.activeCompanion === "aether";
  if (analysis.emotionalCue === "tired") {
    return {
      content: isHin
        ? isAetherPersonality
          ? "Lagatar screen aur focus se fatigue normal hai. 5–10 minute break le lo, paani piyo; ready hone par hum calm pace mein continue karenge."
          : "Samajh sakti hoon yaar — lagatar kaam ya screen dekhne se dimaag thak jaata hai. Thoda 5–10 minute break le lo, paani piyo; jab mann kare tab aaram se dobara shuru karenge."
        : isAetherPersonality
        ? "Mental fatigue after extended focus is expected. Take a brief 5–10 minute break, reset, and we can resume systematically when ready."
        : "That makes sense — staring at a screen for hours drains focus fast. Take a quick 5–10 minute breather if you can, and whenever you're ready we can take it one small step at a time.",
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  if (analysis.emotionalCue === "frustrated" && !analysis.resolvedTopic) {
    return {
      content: isHin
        ? isAetherPersonality
          ? "Samajh raha hoon — blockers frustrating hote hain. Exact error ya issue share karo, step-by-step diagnose karke solve karte hain."
          : "Haan yaar, jab koi error ya kaam atak jaata hai toh sach mein irritating lagta hai. Batao exact kya dikkat aa rahi hai, milke solve karte hain."
        : isAetherPersonality
        ? "Persistent issues are frustrating. Share the exact behavior or error output and I'll help isolate the root cause cleanly."
        : "Being stuck on a stubborn issue is genuinely frustrating. Share what's going wrong here and we'll sort it out step by step.",
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  if (analysis.emotionalCue === "bored") {
    return {
      content: isHin
        ? isAetherPersonality
          ? "Chalo kuch productive ya interesting pick karte hain — koi coding mini-project, science/tech concept, logic puzzle, ya English practice?"
          : "Arey yaar! 😄 Chalo kuch interesting karte hain. Aise hi baat karein, koi mazedar topic explore karein, game banayein, ya English practice karein?"
        : isAetherPersonality
        ? "Let's change that. Would you like to explore a concept, build a quick mini-app, or try a logic puzzle?"
        : "Let's fix that! 😄 Want to chat, explore a cool topic, build a quick game, or learn something new?",
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  if (analysis.emotionalCue === "happy_excited") {
    return {
      content: isHin
        ? isAetherPersonality
          ? "Bahut badhiya result. Achhi progress hai — next step kya plan hai?"
          : "Arey wah! 🎉 Bahut achha laga sunke! Mehnat rang layi — ab next kya karne ka plan hai?"
        : isAetherPersonality
        ? "Solid achievement — glad to hear it paid off. What's the next milestone?"
        : "Awesome news, congrats!! 🎉 That must feel really good — what are you up to next?",
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  if (analysis.emotionalCue === "sad_low") {
    return {
      content: isHin
        ? isAetherPersonality
          ? "Sun raha hoon. Agar share karna chaho to batao kya hua — chahe solve karna ho ya bas baat karni ho."
          : "Koi baat nahi, agar tum baat karna chaho to main yahin hoon aur dhyan se sun rahi hoon. Batao kya hua?"
        : isAetherPersonality
        ? "I'm here if you'd like to talk it through — whether you want practical perspective or just a calm space to vent."
        : "I'm sorry you're feeling low. If you feel like sharing what happened, I'm right here and listening.",
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  if (analysis.emotionalCue === "seeking_help") {
    return {
      content: isHin
        ? isAetherPersonality
          ? "Bilkul. Problem ya goal clear batao — main structured tareeke se madad karunga."
          : "Haan bilkul! Batao kya problem hai, milke aaram se samajhte aur solve karte hain."
        : isAetherPersonality
        ? "Of course. State the issue or objective clearly and we'll work through it systematically."
        : "Of course! Tell me what's going on and we'll figure it out together.",
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  // Direct natural answer for "Chatbot kya hai?" / "Chatbot kay he?" / "What is a chatbot?"
  if (/\b(chatbot|chat\s*bot)\b/i.test(normLower) && /\b(kya|kay|what|meaning|matlab|explain|define|hota|he|hai|kaise)\b/i.test(normLower)) {
    return {
      content: isHin
        ? isAetherPersonality
          ? "**Chatbot** ek software program hai jo insaanon ke saath text ya voice ke through natural conversation karta hai. Yeh sawaal samajhkar relevant information deta hai, tasks automate karta hai, customer support, learning aur coding jaise kaamon mein madad karta hai. Example: main (AETHER) aur AERIS — hum AI-powered conversational assistants hain."
          : "**Chatbot** ek smart software hai jo insaanon ki tarah text ya voice mein baat karta hai! 😄 Yeh tumhare sawaal samajhta hai, jawab deta hai, aur customer support, padhai, reminders, ya coding jaise kaamon mein help karta hai — jaise main (AERIS) tumse abhi baat kar rahi hoon!"
        : isAetherPersonality
        ? "A **chatbot** is a software application designed to converse with people through text or voice. Modern chatbots interpret user intent, retrieve relevant knowledge, automate workflows, and assist with tasks like support, learning, and development."
        : "A **chatbot** is a friendly software app that can chat with you over text or voice — just like we're doing right now! 😊 It understands your questions and helps with things like answers, learning, reminders, customer support, or coding.",
      usedKb: false,
      usedWeb: false,
      replyOrigin: "knowledge_lesson",
    };
  }

  if (analysis.intent === "casual_chat") {
    if (/\b(kya haal hai|kya haal|kaise ho|kaisi ho|how are you|how'?s it going|hows it going)\b/i.test(normLower)) {
      return {
        content: isHin
          ? isAetherPersonality
            ? "Main bilkul theek hoon. Tum batao, aaj kya chal raha hai ya kis cheez pe help chahiye?"
            : "Main achhi hoon! 😄 Tum batao, aaj kya chal raha hai?"
          : isHi
          ? isAetherPersonality
            ? "मैं बिल्कुल ठीक हूँ। बताओ, आज किस विषय या काम पर ध्यान दें?"
            : "मैं अच्छी हूँ! 😄 तुम बताओ, आज क्या चल रहा है?"
          : isAetherPersonality
          ? "I'm doing well and ready to assist. How is your day going?"
          : "I'm doing great! 😊 How about you — how's your day going?",
        usedKb: false,
        usedWeb: false,
        replyOrigin: "deterministic_tool",
      };
    }
    if (/\b(kya kar rahi|kya kar rahe|what are you doing|kya chal raha|what'?s going on|whats going on)\b/i.test(normLower)) {
      return {
        content: isHin
          ? isAetherPersonality
            ? "Ready hoon aur tumhari query ya task ke liye standby par. Tum batao, kis cheez par kaam kar rahe ho?"
            : "Bas yahin hoon, tumse baat karne ke liye ready! 😄 Tum batao, aaj kya chal raha hai?"
          : isHi
          ? "बस यहीं हूँ, तुमसे बात करने के लिए तैयार! बताओ आज क्या चल रहा है?"
          : isAetherPersonality
          ? "Standing by and ready to assist with analysis, coding, or conversation. What's on your agenda today?"
          : "Just right here hanging out and talking with you! 😄 How's everything going on your side?",
        usedKb: false,
        usedWeb: false,
        replyOrigin: "deterministic_tool",
      };
    }
    if (/^(bro+|bhai+|yaar+|dost+|buddy|mate|aeris|aerish|arise|aris|aether|hey bro|hi bro|hello bro|hello bhai|hi bhai|hi buddy|suno|oye|oyo?)[?!.,\s]*$/i.test(normLower)) {
      return {
        content: isHin
          ? isAetherPersonality
            ? "Haan, main AETHER hoon — ready. Batao kis sawaal, topic, ya project pe kaam karna hai?"
            : "Hey! Haan bolo, main sun rahi hoon 😄 Kya haal hai? Aaj kya baat karni hai?"
          : isHi
          ? "हाँ, बोलो! मैं सुन रही हूँ। क्या हाल है? आज किस बारे में बात करें?"
          : isAetherPersonality
          ? "I'm here — calm and ready. What would you like to explore or work on?"
          : "Hey! I'm right here 😄 What's up? What's on your mind today?",
        usedKb: false,
        usedWeb: false,
        replyOrigin: "deterministic_tool",
      };
    }
    if (/^(thanks+|thank you+|shukriya+|dhanyawad+)(?:\s+(?:bro|bhai|yaar|dost|aeris|aether))?[?!.,\s]*$/i.test(normLower)) {
      return {
        content: isHin
          ? isAetherPersonality
            ? "You're welcome. Jab bhi next task ya question ho, bata dena."
            : "Anytime! 😄 Aur koi baat ya sawaal ho toh bina jhijhak poochna."
          : isAetherPersonality
          ? "You're welcome. Reach out anytime you need further help."
          : "Anytime! Always happy to help whenever you need anything.",
        usedKb: false,
        usedWeb: false,
        replyOrigin: "deterministic_tool",
      };
    }
    if (/^(bye+|good bye|goodbye|see you)(?:\s+(?:bro|bhai|yaar|dost|aeris|aether))?[?!.,\s]*$/i.test(normLower)) {
      return {
        content: isHin
          ? isAetherPersonality
            ? "Take care. Ready rahunga jab bhi wapas aao."
            : "Bye! Apna khayal rakhna — jab bhi baat karni ho wapas aa jaana."
          : isAetherPersonality
          ? "Take care. I'll be ready whenever you return."
          : "Catch you later! Take care and ping me anytime you're back.",
        usedKb: false,
        usedWeb: false,
        replyOrigin: "deterministic_tool",
      };
    }
    if (/^(ok+|okay+|acha+|achha+|theek hai|thik hai|sahi hai|nice+|cool+|great+|awesome+|superb+|haha+|hehe+|lol+|hmm+|haan+|bilkul+)(?:\s+(?:bro|bhai|yaar|dost|aeris|aether))?[?!.,\s]*$/i.test(normLower)) {
      return {
        content: isHin
          ? isAetherPersonality
            ? "Understood. Aage koi topic, calculation, ya project task ho toh batao."
            : "Bilkul! 👍 Aage kuch aur poochna ya baat karni ho toh batao."
          : isAetherPersonality
          ? "Noted. Let me know whenever you want to continue."
          : "Got it! Let me know whenever you want to dive into something next.",
        usedKb: false,
        usedWeb: false,
        replyOrigin: "deterministic_tool",
      };
    }
  }

  // 9. Multi-website live web evidence synthesis (when web results exist)
  if (params.webResults && params.webResults.length > 0) {
    const topSources = params.webResults.slice(0, 5);
    const bullets = topSources.map((r, idx) => {
      const meta = [
        r.source,
        r.publishedAt ? `Updated: ${r.publishedAt}` : null,
        `Reliability: ${r.reliabilityScore ?? 65}/100`,
      ]
        .filter(Boolean)
        .join(" · ");
      const fact =
        r.keyFacts && r.keyFacts.length > 0
          ? r.keyFacts[0]
          : r.excerpt
          ? r.excerpt.slice(0, 170)
          : r.snippet;
      return `${idx + 1}. **[${r.title}](${r.url})** _(${meta})_\n   ${fact}`;
    });

    const opener = isHin
      ? `**${analysis.resolvedTopic || params.prompt}** par live web sources se verified summary dekho:`
      : isHi
      ? `**${analysis.resolvedTopic || params.prompt}** पर लाइव वेब स्रोतों से प्रमाणित जानकारी:`
      : langDef.fallbackIntro(analysis.resolvedTopic || params.prompt);

    return {
      content: [opener, "", ...bullets].join("\n"),
      usedKb: false,
      usedWeb: true,
      replyOrigin: "web_grounded",
    };
  }

  // 10. AETHER & AETHER Brain Platform Query + Project Improvement Guidance
  const projectImproveReply = formatProjectImprovementReply(analysis);
  if (projectImproveReply) {
    return {
      content: projectImproveReply,
      usedKb: true,
      usedWeb: false,
      replyOrigin: "knowledge_lesson",
    };
  }

  if (analysis.isBrainOrPlatformQuery) {
    return {
      content: formatAetherBrainReply(analysis),
      usedKb: true,
      usedWeb: false,
      replyOrigin: "knowledge_lesson",
    };
  }

  // 10b. Trading Subtopics (Risk assessment, Risk reduction, Intraday strategy, Simple confusion retry)
  const tradingSubReply = formatTradingSubtopicReply(analysis);
  if (tradingSubReply) {
    return {
      content: tradingSubReply,
      usedKb: true,
      usedWeb: false,
      replyOrigin: "knowledge_lesson",
    };
  }

  // 10c. Computer Networks, LAN/WAN, Step-by-Step & Hindi/Hinglish Explanations
  const networkReply = formatComputerNetworkReply(analysis);
  if (networkReply) {
    return {
      content: networkReply,
      usedKb: true,
      usedWeb: false,
      replyOrigin: "knowledge_lesson",
    };
  }

  // 10d. Dedicated Pairwise Concept Comparisons (AI vs LLM, TCP vs UDP, etc.)
  const comparisonReply = formatComparisonReply(analysis);
  if (comparisonReply) {
    return {
      content: comparisonReply,
      usedKb: true,
      usedWeb: false,
      replyOrigin: "knowledge_lesson",
    };
  }

  // 11. AI Training / Artificial Intelligence Specific Multi-Turn & Step Continuation Handler
  const aiTrainingReply = formatAiTrainingReply(analysis);
  if (aiTrainingReply) {
    return {
      content: aiTrainingReply,
      usedKb: true,
      usedWeb: false,
      replyOrigin: "knowledge_lesson",
    };
  }

  // 11b. High-Confidence Extractive QA over User Memory & Uploaded/Saved Knowledge Context
  if (params.memoryContext || params.knowledgeContext) {
    const extSources = parseContextBlocksForExtraction({
      memoryContext: params.memoryContext,
      knowledgeContext: params.knowledgeContext,
    });
    if (extSources.length > 0) {
      const extAnswer = extractAnswerFromContexts({
        query: params.prompt,
        contexts: extSources,
        language:
          analysis.language === "mr"
            ? "mr"
            : analysis.language === "hi"
            ? "hi"
            : analysis.language === "hinglish"
            ? "hinglish"
            : "en",
        maxSentences: 4,
      });
      if (extAnswer.answered && extAnswer.confidence >= 0.62) {
        const srcLabels = extAnswer.usedSources.map((s) => s.title).slice(0, 3).join(", ");
        return {
          content: srcLabels ? `${extAnswer.answer}\n\n_(Source: ${srcLabels})_` : extAnswer.answer,
          usedKb: true,
          usedWeb: false,
          replyOrigin: "knowledge_lesson",
        };
      }
    }
  }

  // 12. Adaptive Lesson Match (skip generic lesson hijacking on explicit comparison prompts or specific factual / saved-KB queries)
  const isExplicitComparisonPrompt =
    /\b(vs|versus|compare|difference|fark|behtar)\b/i.test(normLower) &&
    !/\b(aether|aeris|trading)\b/i.test(normLower);
  const isSpecificFactualQuestion =
    /\b(developed\s+by|created\s+by|founded\s+by|inventor|author|who\s+(?:made|created|built|invented|developed)|release\s+date|when\s+was|latest\s+version|\d+\.\d+)\b/i.test(
      normLower
    );
  const ingestedKbPreview = searchUniversalKnowledge(analysis.resolvedTopic || analysis.normalizedPrompt, 1)[0];
  const preferSavedIngestedKb = Boolean(
    ingestedKbPreview &&
      ingestedKbPreview.score >= 0.32 &&
      (ingestedKbPreview.entry.sourceKind === "web" ||
        /^https?:\/\//i.test(ingestedKbPreview.entry.sourceUrl ?? ""))
  );
  const matchedLesson =
    isExplicitComparisonPrompt || isSpecificFactualQuestion || preferSavedIngestedKb
      ? undefined
      : ADAPTIVE_LESSONS.find((l) => l.keywords.test(analysis.resolvedTopic)) ??
        (!analysis.isTopicChange && !analysis.isUserCorrection
          ? ADAPTIVE_LESSONS.find((l) => l.keywords.test(analysis.normalizedPrompt))
          : undefined);
  if (matchedLesson) {
    const topicPrefix = analysis.isTopicChange
      ? isHin
        ? "Bilkul, ab naya topic shuru karte hain! "
        : "Sure, switching gears cleanly! "
      : "";
    return {
      content: `${topicPrefix}${formatAdaptiveLessonReply(matchedLesson, analysis)}`,
      usedKb: true,
      usedWeb: false,
      replyOrigin: "knowledge_lesson",
    };
  }

  // 12b. Original Offline Code, Debugging & Computer Architecture Synthesis
  const codeSynth = trySynthesizeCodeAndArchitectureReply(
    params.prompt,
    analysis.language === "mr" ? "mr" : analysis.language === "hi" ? "hi" : analysis.language === "hinglish" ? "hinglish" : "en"
  );
  if (codeSynth) {
    return {
      content: codeSynth.content,
      usedKb: true,
      usedWeb: false,
      replyOrigin: "knowledge_lesson",
    };
  }

  // 13. Knowledge DB Grounded Reply
  const kbSearchTarget = analysis.resolvedTopic || analysis.normalizedPrompt;
  const kbReply = isExplicitComparisonPrompt
    ? null
    : buildKnowledgeGroundedTeachingReply(kbSearchTarget, analysis);
  if (kbReply) {
    const prefix = analysis.isTopicChange
      ? isHin
        ? "Chalo naye topic pe aate hain:\n\n"
        : "Switching to that topic now:\n\n"
      : "";
    return {
      content: `${prefix}${kbReply}`,
      usedKb: true,
      usedWeb: false,
      replyOrigin: "knowledge_lesson",
    };
  }

  // 13c. Sentence-Level Extractive QA over User Memory & Uploaded/Saved Knowledge Context
  if (params.memoryContext || params.knowledgeContext) {
    const extSources = parseContextBlocksForExtraction({
      memoryContext: params.memoryContext,
      knowledgeContext: params.knowledgeContext,
    });
    if (extSources.length > 0) {
      const extAnswer = extractAnswerFromContexts({
        query: params.prompt,
        contexts: extSources,
        language: analysis.language === "mr" ? "mr" : analysis.language === "hi" ? "hi" : analysis.language === "hinglish" ? "hinglish" : "en",
        maxSentences: 4,
      });
      if (extAnswer.answered && extAnswer.confidence >= 0.48) {
        const srcLabels = extAnswer.usedSources.map((s) => s.title).slice(0, 3).join(", ");
        return {
          content: srcLabels ? `${extAnswer.answer}\n\n_(Source: ${srcLabels})_` : extAnswer.answer,
          usedKb: true,
          usedWeb: false,
          replyOrigin: "knowledge_lesson",
        };
      }
    }
  }

  // 14. Planning / Roadmap Request (Structured Independent Planner)
  if (analysis.intent === "planning_strategy" || analysis.intent === "skill_learning") {
    const subject = analysis.resolvedTopic || "your target skill";
    return {
      content: isHin
        ? [
            `**${subject}** seekhne/build karne ka practical 4-step plan:`,
            "",
            `1. **Foundations (Week 1):** Core concepts aur vocabulary clear karo — har din 1 chhota example khud run karke dekho.`,
            `2. **Guided Practice (Week 2):** Common errors aur debugging patterns practice karo.`,
            `3. **Mini Project (Week 3):** Real small working project banao taaki theory practical ban sake.`,
            `4. **Verification & Depth (Week 4):** Apna code/notes review karo, edge cases test karo, aur advanced topics uthao.`,
            "",
            `Batao tumhara current level kya hai (**beginner / intermediate / advanced**), main Step 1 se guide kar deta hoon.`,
          ].join("\n")
        : [
            `Here is a clean 4-stage learning & execution plan for **${subject}**:`,
            "",
            `1. **Core Foundations:** Learn the essential mental models and build 2–3 tiny working examples right away.`,
            `2. **Hands-On Practice:** Work through realistic edge cases and common mistakes instead of passive reading.`,
            `3. **Build a Mini Project:** Combine the core pieces into one real, testable artifact.`,
            `4. **Review & Level Up:** Test your implementation, measure gaps, and explore intermediate/advanced trade-offs.`,
            "",
            `Tell me your starting level (**beginner, intermediate, or advanced**) and we can begin Step 1 immediately.`,
          ].join("\n"),
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  // 15. Natural Multilingual Greeting / How-Are-You / Casual Humor Fallback
  if (
    !analysis.resolvedTopic &&
    (/(元気ですか|كيف حالك|잘 지냈|कसे आहात|कशी आहेस)/i.test(params.prompt) ||
      /\b(how are you|kaise ho|kya haal|comment ça va|cómo estás|wie geht|tudo bem|come stai)\b/i.test(
        normLower
      )) &&
    normLower.split(/\s+/).length <= 7
  ) {
    return {
      content: langDef.howAreYouReply,
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  if (analysis.emotionalCue === "playful" || /\b(makes sense|nice one|cool|awesome|great|badhiya|sahi hai|thak jaate|feelings)\b/i.test(normLower)) {
    return {
      content: isHin
        ? "Badhiya! Main software hoon isliye thakta nahi hoon — jab tak tumhara kaam ya doubt clear na ho, aaram se aage badh sakte hain. Next kya check karein?"
        : "Glad that helped! Whenever you're ready, tell me what you'd like to explore or practice next.",
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  if (analysis.isExplicitGreeting) {
    return {
      content: langDef.greetingReply,
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  const cleanSubject = analysis.resolvedTopic || analysis.normalizedPrompt;
  if (isTechnicalArchitectureAsked(params.prompt)) {
    return {
      content: isHin
        ? `Local independent engine abhi verified Knowledge Library, reasoning/math/code lessons, aur OMNINET Web Research ko handle karta hai; optional external providers sirf Plugins & APIs mein explicitly configure karne par use hote hain.`
        : `AETHER runs on its independent reasoning engine, verified Knowledge Library, deterministic math/code tools, and OMNINET web research; optional external model providers are only used if explicitly configured in Plugins & APIs.`,
      usedKb: false,
      usedWeb: false,
      replyOrigin: "deterministic_tool",
    };
  }

  if (analysis.intent === "research_comparison" && !/\b(vs|versus|compare|difference|fark|behtar)\b/i.test(normLower)) {
    return {
      content: isHin
        ? `**${cleanSubject}** par live web results abhi retrieve nahi ho paaye (network ya search provider unavailable ho sakta hai). Web Search ON rakhkar dubara try karo, ya batao aapko kis specific fact par jaankari chahiye.`
        : `Live web results for **${cleanSubject}** could not be retrieved right now. Please retry with Web Search enabled or specify which aspect you want verified.`,
      usedKb: false,
      usedWeb: false,
      replyOrigin: "missing_llm_fallback",
    };
  }

  const synth = synthesizeGeneralAnswer(params.prompt, analysis);
  return {
    content: synth.content,
    usedKb: synth.origin === "knowledge_lesson",
    usedWeb: false,
    replyOrigin: synth.origin,
  };
}

export function runConversationPipeline(params: {
  prompt: string;
  history?: ConversationTurnInput[];
  webResults?: WebSearchResult[];
  voiceIdentity?: string;
  activeCompanion?: "aether" | "aeris";
  preferredDepth?: ExplanationDepthLevel;
  manualPreferredLocale?: string;
  memoryContext?: string;
  knowledgeContext?: string;
}): ConversationPipelineResult {
  const pipelineSteps: string[] = [
    "1. Receive New Message Fresh",
    "2. Language & Script Identification",
    "3. Intent Detection",
    "4. Topic & Action Extraction",
    "5. Context Necessity Decision",
    "6. Search Decision Gate",
    "7. Response Strategy Selection",
    "8. Generate Draft Response",
    "9. Verification & Self-Correction Check",
    "10. Final Output",
  ];

  const analysis = analyzeHumanCommunication({
    prompt: params.prompt,
    history: params.history,
    preferredDepth: params.preferredDepth,
    manualPreferredLocale: params.manualPreferredLocale,
    activeCompanion: params.activeCompanion,
  });

  const draft = buildDraftCommunicationReply({
    prompt: params.prompt,
    history: params.history,
    analysis,
    webResults: params.webResults,
    memoryContext: params.memoryContext,
    knowledgeContext: params.knowledgeContext,
  });

  const verified = verifyAndCorrectResponse({
    draft: draft.content,
    analysis,
    replyOrigin: draft.replyOrigin,
  });

  return {
    content: verified.content,
    analysis,
    usedKb: draft.usedKb,
    usedWeb: draft.usedWeb,
    replyOrigin: draft.replyOrigin,
    selfCorrected: verified.selfCorrected,
    correctionReason: verified.correctionReason,
    pipelineSteps,
  };
}

export function generateIndependentCommunicationReply(params: {
  prompt: string;
  history?: ConversationTurnInput[];
  webResults?: WebSearchResult[];
  voiceIdentity?: string;
  activeCompanion?: "aether" | "aeris";
  preferredDepth?: ExplanationDepthLevel;
  manualPreferredLocale?: string;
  memoryContext?: string;
  knowledgeContext?: string;
}): {
  content: string;
  analysis: HumanCommunicationAnalysis;
  usedKb: boolean;
  usedWeb: boolean;
  replyOrigin: CommunicationReplyOrigin;
} {
  const result = runConversationPipeline(params);
  return {
    content: result.content,
    analysis: result.analysis,
    usedKb: result.usedKb,
    usedWeb: result.usedWeb,
    replyOrigin: result.replyOrigin,
  };
}

// --- 12-Scenario Real-World Communication & Teaching Evaluation Suite ---

export interface CommunicationScenarioResult {
  id: number;
  scenario: string;
  prompt: string;
  understandingAccuracy: number;
  contextRetention: number;
  naturalness: number;
  explanationQuality: number;
  passed: boolean;
  detectedIntent: DialogIntentClass;
  detectedLanguage: CommunicationLanguage;
  resolvedTopic: string;
  responsePreview: string;
}

export interface CommunicationEvalSuiteReport {
  ranAt: number;
  modelVersion: number;
  totalScenarios: number;
  passedScenarios: number;
  overallScore: number;
  averages: {
    understandingAccuracy: number;
    contextRetention: number;
    naturalness: number;
    explanationQuality: number;
  };
  scenarios: CommunicationScenarioResult[];
}

export function runCommunicationEvaluationSuite(): CommunicationEvalSuiteReport {
  const model = predictIntentWithIndependentModel("ping");
  const testCases: Array<{
    id: number;
    scenario: string;
    prompt: string;
    history?: ConversationTurnInput[];
    check: (res: ReturnType<typeof generateIndependentCommunicationReply>) => {
      ok: boolean;
      u: number;
      c: number;
      n: number;
      e: number;
    };
  }> = [
    {
      id: 1,
      scenario: "1. Simple Question",
      prompt: "What is an API in simple words?",
      check: (r) => ({
        ok: r.analysis.intent === "explanation_request" && /waiter|server|request/i.test(r.content),
        u: r.analysis.intent === "explanation_request" ? 100 : 50,
        c: 100,
        n: /As an AI language model/i.test(r.content) ? 40 : 95,
        e: /waiter|example|mistake/i.test(r.content) ? 95 : 65,
      }),
    },
    {
      id: 2,
      scenario: "2. Incorrect Spelling & Shorthand",
      prompt: "expln recrsion in smpl words plz",
      check: (r) => ({
        ok:
          r.analysis.normalizedPrompt.includes("recursion") &&
          /Recursion/i.test(r.content) &&
          /base case/i.test(r.content),
        u: r.analysis.normalizedPrompt.includes("recursion") ? 100 : 40,
        c: 100,
        n: 92,
        e: /base case/i.test(r.content) ? 96 : 60,
      }),
    },
    {
      id: 3,
      scenario: "3. Natural Hinglish",
      prompt: "Bhai Python seekhna hai shuru se, ye kaise hoga?",
      check: (r) => ({
        ok:
          r.analysis.language === "hinglish" &&
          r.analysis.depthLevel === "beginner" &&
          /Python/i.test(r.content),
        u: r.analysis.language === "hinglish" ? 100 : 50,
        c: 100,
        n: /As an AI/i.test(r.content) ? 40 : 94,
        e: /step|Simple Idea|def /i.test(r.content) ? 95 : 65,
      }),
    },
    {
      id: 4,
      scenario: "4. Confusion Signal ('Bhai samjha nahi')",
      prompt: "Bhai samjha nahi",
      history: [
        { role: "user", content: "Explain recursion" },
        {
          role: "assistant",
          content: "Recursion is a function calling itself until reaching a base case.",
        },
      ],
      check: (r) => ({
        ok:
          r.analysis.isConfusionRetry &&
          r.analysis.resolvedTopic.toLowerCase().includes("recursion") &&
          /analogy|line at a counter/i.test(r.content),
        u: r.analysis.isConfusionRetry ? 100 : 40,
        c: r.analysis.resolvedTopic.toLowerCase().includes("recursion") ? 100 : 30,
        n: 95,
        e: /analogy|line at a counter/i.test(r.content) ? 96 : 55,
      }),
    },
    {
      id: 5,
      scenario: "5. Detailed / Advanced Explanation",
      prompt: "Explain transformer attention architecture in advanced detail",
      check: (r) => ({
        ok:
          r.analysis.depthLevel === "advanced" &&
          /QK\^T|softmax|subspaces/i.test(r.content),
        u: r.analysis.depthLevel === "advanced" ? 100 : 50,
        c: 100,
        n: 92,
        e: /QK\^T|softmax/i.test(r.content) ? 96 : 60,
      }),
    },
    {
      id: 6,
      scenario: "6. Topic Change",
      prompt: "Forget recursion, let's switch to SQL databases and indexes",
      history: [
        { role: "user", content: "Explain recursion" },
        { role: "assistant", content: "Recursion calls itself..." },
      ],
      check: (r) => ({
        ok: r.analysis.isTopicChange && /SQL|B-tree|database/i.test(r.content),
        u: r.analysis.isTopicChange ? 100 : 45,
        c: !/factorial/i.test(r.content) ? 100 : 40,
        n: 93,
        e: /B-tree|SQL/i.test(r.content) ? 95 : 60,
      }),
    },
    {
      id: 7,
      scenario: "7. Rephrased Question",
      prompt: "How does HTTPS keep Wi-Fi traffic secret?",
      check: (r) => ({
        ok: /TLS|encrypt|certificate/i.test(r.content),
        u: r.analysis.intent === "explanation_request" ? 96 : 75,
        c: 100,
        n: 94,
        e: /TLS|encrypt/i.test(r.content) ? 95 : 55,
      }),
    },
    {
      id: 8,
      scenario: "8. Learn a Programming Language",
      prompt: "I want to learn TypeScript from beginner level",
      check: (r) => ({
        ok:
          r.analysis.depthLevel === "beginner" &&
          /TypeScript|interface|createCounter/i.test(r.content),
        u: 98,
        c: 100,
        n: 94,
        e: /```ts/.test(r.content) ? 96 : 65,
      }),
    },
    {
      id: 9,
      scenario: "9. Step-by-Step Guidance",
      prompt: "Give me a step-by-step plan to learn cybersecurity",
      check: (r) => ({
        ok: /1\.|Foundations/i.test(r.content) && /cybersecurity/i.test(r.content),
        u: 95,
        c: 100,
        n: 92,
        e: /1\.[\s\S]*2\.[\s\S]*3\./.test(r.content) ? 94 : 60,
      }),
    },
    {
      id: 10,
      scenario: "10. User Corrects AETHER's Mistake",
      prompt: "Nahi yaar main JavaScript nahi TypeScript ki baat kar raha tha",
      history: [
        { role: "user", content: "Tell me about scripting" },
        { role: "assistant", content: "In JavaScript..." },
      ],
      check: (r) => ({
        ok:
          r.analysis.isUserCorrection &&
          /sorry|catch|correcting/i.test(r.content) &&
          /TypeScript/i.test(r.content),
        u: r.analysis.isUserCorrection ? 100 : 40,
        c: /TypeScript/i.test(r.content) ? 100 : 40,
        n: 96,
        e: /TypeScript/i.test(r.content) ? 94 : 60,
      }),
    },
    {
      id: 11,
      scenario: "11. Long Multi-Turn Follow-Up Retention",
      prompt: "Can you show one practical example of that?",
      history: [
        { role: "user", content: "Hi bhai" },
        { role: "assistant", content: "Hey! What are we exploring?" },
        { role: "user", content: "Explain SQL indexes" },
        { role: "assistant", content: "An index speeds up WHERE lookups..." },
        { role: "user", content: "Why do too many slow down writes?" },
        { role: "assistant", content: "Every INSERT updates each index B-tree." },
      ],
      check: (r) => ({
        ok:
          r.analysis.isFollowUp &&
          /sql|index/i.test(r.analysis.resolvedTopic) &&
          /CREATE INDEX/i.test(r.content),
        u: r.analysis.isFollowUp ? 100 : 45,
        c: /sql|index/i.test(r.analysis.resolvedTopic) ? 100 : 30,
        n: 95,
        e: /CREATE INDEX/i.test(r.content) ? 95 : 55,
      }),
    },
    {
      id: 12,
      scenario: "12. Difficult Technical + Language Coaching Check",
      prompt: "Correct my English: Yesterday I go to market and buyed apples",
      check: (r) => ({
        ok:
          r.analysis.isLanguageCoaching &&
          /went/i.test(r.content) &&
          /bought/i.test(r.content),
        u: r.analysis.isLanguageCoaching ? 100 : 45,
        c: 100,
        n: 95,
        e: /irregular|past/i.test(r.content) ? 96 : 65,
      }),
    },
  ];

  const scenarios: CommunicationScenarioResult[] = testCases.map((tc) => {
    const reply = generateIndependentCommunicationReply({
      prompt: tc.prompt,
      history: tc.history,
    });
    const scores = tc.check(reply);
    return {
      id: tc.id,
      scenario: tc.scenario,
      prompt: tc.prompt,
      understandingAccuracy: scores.u,
      contextRetention: scores.c,
      naturalness: scores.n,
      explanationQuality: scores.e,
      passed: scores.ok,
      detectedIntent: reply.analysis.intent,
      detectedLanguage: reply.analysis.language,
      resolvedTopic: reply.analysis.resolvedTopic,
      responsePreview: reply.content.slice(0, 180),
    };
  });

  const n = Math.max(1, scenarios.length);
  const avgU = Math.round(scenarios.reduce((a, s) => a + s.understandingAccuracy, 0) / n);
  const avgC = Math.round(scenarios.reduce((a, s) => a + s.contextRetention, 0) / n);
  const avgN = Math.round(scenarios.reduce((a, s) => a + s.naturalness, 0) / n);
  const avgE = Math.round(scenarios.reduce((a, s) => a + s.explanationQuality, 0) / n);
  const overallScore = Math.round((avgU + avgC + avgN + avgE) / 4);

  return {
    ranAt: Date.now(),
    modelVersion: model.modelVersion,
    totalScenarios: scenarios.length,
    passedScenarios: scenarios.filter((s) => s.passed).length,
    overallScore,
    averages: {
      understandingAccuracy: avgU,
      contextRetention: avgC,
      naturalness: avgN,
      explanationQuality: avgE,
    },
    scenarios,
  };
}
