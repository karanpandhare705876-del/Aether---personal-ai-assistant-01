import type { ConversationTurnInput } from "./communicationEngine.ts";

export type ResponseLengthMode =
  | "ultra_short"
  | "short"
  | "balanced"
  | "detailed"
  | "step_by_step";

export interface DiscussedOption {
  index: number;
  label: string;
}

export interface NumericParameterRef {
  name: string;
  currentValue?: number;
  contextHint: string;
}

export interface ConversationalContextFrame {
  activeTopic?: string;
  topicStack: string[];
  lastOptions: DiscussedOption[];
  lastNumericParameter?: NumericParameterRef;
  lastArtifact?: string;
  lastAssistantQuestion?: string;
  lastAssistantWasCasualCheckIn: boolean;
  lastAssistantWasChillFollowUp: boolean;
  activeTask?: string;
  unfinishedWork?: string;
  lastCorrection?: string;
  userStyle: "casual_brief" | "casual_warm" | "technical" | "formal" | "balanced";
  alreadyAnsweredQuestions: string[];
}

export type ResolvedReferenceKind =
  | "numeric_adjustment"
  | "option_selection"
  | "remove_artifact"
  | "improve_artifact"
  | "return_to_previous_topic"
  | "short_casual_followup"
  | "short_preference_followup";

export interface ResolvedContextualReference {
  kind: ResolvedReferenceKind;
  target: string;
  value?: number;
  optionIndex?: number;
  selectedOptionLabel?: string;
  requiresConfirmation?: boolean;
  explanation: string;
}

export type ImplicitGoalId =
  | "ui_improvement"
  | "storage_cleanup"
  | "apk_build_workflow"
  | "performance_optimization"
  | "debugging_workflow"
  | "deployment_workflow"
  | "chatbot_creation"
  | "growth_and_ux";

export interface ImplicitGoalPrediction {
  goal: ImplicitGoalId;
  confidence: number;
  summary: string;
  proactiveNextSteps: string[];
  safeAutoPrep: string;
  requiresConfirmationFor: string[];
}

export interface SafetyBoundaryAssessment {
  decision: "safe" | "confirm_required";
  category?: "destructive" | "financial" | "external_communication" | "irreversible";
  reason?: string;
  confirmationPromptEn?: string;
  confirmationPromptHinglish?: string;
}

export interface LearnedPreferenceEntry {
  key: string;
  directive: string;
  count: number;
  isPersistent: boolean;
  updatedAt: number;
}

export interface AdaptiveResponsePlan {
  responseLengthMode: ResponseLengthMode;
  avoidForcedQuestion: boolean;
  maturityDirective: string;
  companionToneDirective: string;
}

// ---------------------------------------------------------------------------
// Sensitive data guard (never persist secrets, credentials, OTPs, PII)
// ---------------------------------------------------------------------------

const SENSITIVE_DATA_PATTERNS: RegExp[] = [
  /\b(?:sk|pk|ghp|gho|xoxb|AIza)[-_a-zA-Z0-9]{16,}\b/,
  /\b(?:api\s*key|secret\s*key|access\s*token|bearer\s+token|private\s*key|password|passcode|pin\s*(?:is|code)|otp|cvv)\b/i,
  /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/,
  /\b(?:\+?\d{1,3}[\s-]?)?\d{10}\b/,
  /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/,
];

export function containsSensitiveData(text: string): boolean {
  if (!text) return false;
  return SENSITIVE_DATA_PATTERNS.some((re) => re.test(text));
}

// ---------------------------------------------------------------------------
// Context frame extraction from conversation history
// ---------------------------------------------------------------------------

const KNOWN_ARTIFACT_PATTERNS: Array<[RegExp, string]> = [
  [/\b(?:a\s+)?chatbot\b/i, "chatbot"],
  [/\b(?:api\s*key|credential|token)\b/i, "API key"],
  [/\b(?:apk|android\s+app)\b/i, "APK"],
  [/\b(?:navbar|header|button|card|widget|sidebar|modal|popup|screen|page|dashboard|ui|design|theme)\b/i, "UI component"],
  [/\b(?:strategy|plan|roadmap)\b/i, "plan"],
  [/\b(?:function|script|code|component|module|endpoint|route)\b/i, "code"],
  [/\b(?:image|logo|banner|poster|avatar|icon)\b/i, "image"],
  [/\b(?:message|draft|email|caption|bio|post|summary)\b/i, "draft"],
  [/\b(?:notification|reminder|alarm|setting|option|feature)\b/i, "setting"],
];

const TOPIC_SKIP_RE =
  /^(?:hi+|hello+|hey+|hii+|kuch nahi|nothing(?: much)?|haan|han|yes|yeah|nahi|no|ok+|okay+|acha+|achha+|nice+|cool+|hmm+|bro+|bhai+|yaar+|thanks|thank you|bye|good|great|0 kar do|ab \d+ kar do|\d+ kar do|isko hata do|wahi pehle wala|nahi,? doosra wala|thoda aur achha|short one|a short one|long one|detailed one)[?!.,\s]*$/i;

function extractCompactTopicLabel(raw: string): string | undefined {
  const clean = raw
    .trim()
    .replace(/[?!.,'"]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean || clean.length < 3 || TOPIC_SKIP_RE.test(clean)) return undefined;

  const techOrSubjectMatch = clean.match(
    /\b(python|javascript|typescript|react|node\.?js|java|rust|sql|docker|kubernetes|trading|intraday|stocks|crypto|japan|japanese|korean|marathi|hindi|english|chatbot|apk|android|desktop|electron|storage|ui|design|ai|machine learning|neural network|recursion|algorithm|api|database|git|github|css|html|tailwind)\b/i
  );
  if (techOrSubjectMatch?.[1]) {
    return techOrSubjectMatch[1];
  }

  const aboutMatch = clean.match(
    /(?:switch\s+to|move\s+to|new\s+topic|naya\s+topic|talk\s+about|explain|about|make|create|build)\s+(?:a\s+|an\s+|the\s+|my\s+)?([a-zA-Z0-9_+#.-]+(?:\s+[a-zA-Z0-9_+#.-]+){0,2})/i
  );
  if (aboutMatch?.[1]) {
    const candidate = aboutMatch[1].trim();
    if (candidate.length >= 2 && !TOPIC_SKIP_RE.test(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function extractOptionsFromAssistant(text: string): DiscussedOption[] {
  const options: DiscussedOption[] = [];
  const lines = text.split(/\n+/);
  for (const line of lines) {
    const numMatch = line.match(/^\s*(\d+)[.)]\s+(?:\*\*)?([^*\n:]{2,70})/);
    if (numMatch?.[1] && numMatch?.[2]) {
      const idx = Number(numMatch[1]);
      if (idx >= 1 && idx <= 8) {
        options.push({ index: idx, label: numMatch[2].trim().replace(/[:\-–]+$/, "") });
      }
    }
  }
  if (options.length >= 2) return options.slice(0, 8);

  // Also capture inline "A or B" / "Option 1 / Option 2" questions
  const eitherMatch = text.match(
    /(?:between|choose|prefer|want)\s+(?:a\s+|an\s+)?([^?,.\n]{2,36}?)\s+(?:or|ya)\s+(?:a\s+|an\s+)?([^?,.\n]{2,36}?)(?:[?,.\n]|$)/i
  );
  if (eitherMatch?.[1] && eitherMatch?.[2]) {
    return [
      { index: 1, label: eitherMatch[1].trim() },
      { index: 2, label: eitherMatch[2].trim() },
    ];
  }

  return [];
}

function detectNumericParameterFromTurns(history: ConversationTurnInput[]): NumericParameterRef | undefined {
  const recent = history.slice(-6);
  const combined = recent.map((t) => `${t.role}: ${t.content}`).join("\n");
  const lastAssistant = [...recent].reverse().find((t) => t.role === "assistant")?.content ?? "";

  // Check if recent discussion is about chatbot reply length / verbosity
  if (/\b(?:chatbot|reply|replies|response|answer|message)\b/i.test(combined)) {
    if (/\b(?:short(?:er)?|brief|concise|zero|length|words?|lines?|sentences?|chhota|chhoti|kam|limit)\b/i.test(combined)) {
      const numMatch = combined.match(/\b(\d+)\s*(?:words?|lines?|sentences?|chars?|characters?|tokens?)?\b/i);
      return {
        name: "response length",
        currentValue: numMatch?.[1] !== undefined ? Number(numMatch[1]) : undefined,
        contextHint: "chatbot reply length / verbosity",
      };
    }
  }

  // Check explicit configurable numeric settings
  const paramPatterns: Array<[RegExp, string, string]> = [
    [/\b(?:rate\s*limit|requests?\s*per\s*minute|rpm)\b/i, "rate limit", "API rate limit (requests/min)"],
    [/\b(?:font\s*size|text\s*size|size)\b/i, "size", "display size"],
    [/\b(?:opacity|visibility|transparency)\b/i, "visibility", "visibility level"],
    [/\b(?:volume|loudness|speed|speech\s*rate)\b/i, "volume/speed", "voice audio level"],
    [/\b(?:temperature|creativity)\b/i, "temperature", "model creativity/temperature"],
    [/\b(?:step|level|count|limit|max|number|score|timer|minutes?|seconds?|days?|items?)\b/i, "value", "recent numeric setting"],
  ];

  for (const [re, name, hint] of paramPatterns) {
    if (re.test(lastAssistant) || recent.slice(-2).some((t) => re.test(t.content))) {
      const numMatch = [...recent]
        .reverse()
        .map((t) => t.content.match(/\b(\d+)\b/))
        .find(Boolean);
      return {
        name,
        currentValue: numMatch?.[1] ? Number(numMatch[1]) : undefined,
        contextHint: hint,
      };
    }
  }

  return undefined;
}

function detectUserStyleFromTurns(
  history: ConversationTurnInput[],
  currentPrompt: string
): ConversationalContextFrame["userStyle"] {
  const sample = [...history.slice(-3).filter((t) => t.role === "user").map((t) => t.content), currentPrompt]
    .join(" ")
    .trim();
  const wordCount = currentPrompt.trim().split(/\s+/).filter(Boolean).length;

  if (/\b(?:architecture|latency|complexity|docker|api|endpoint|typescript|sql|regex|stack\s*trace|benchmark|oauth|kernel|refactor)\b/i.test(sample)) {
    return "technical";
  }
  if (/\b(?:please|kindly|regards|formal|executive|professional|stakeholder|proposal)\b/i.test(sample)) {
    return "formal";
  }
  if (wordCount <= 4 && !/[?]/.test(currentPrompt)) {
    return "casual_brief";
  }
  if (/\b(?:bro|bhai|yaar|dost|chill|haha|lol|hehe|kya chal raha|kuch nahi|haan|maza)\b/i.test(sample)) {
    return "casual_warm";
  }
  return "balanced";
}

export function buildConversationalContextFrame(
  history: ConversationTurnInput[],
  currentPrompt: string
): ConversationalContextFrame {
  const topicStack: string[] = [];
  let lastArtifact: string | undefined;
  let activeTask: string | undefined;
  let unfinishedWork: string | undefined;
  let lastCorrection: string | undefined;
  const alreadyAnsweredQuestions: string[] = [];

  for (let i = 0; i < history.length; i++) {
    const turn = history[i];
    if (turn.role === "user") {
      const topic = extractCompactTopicLabel(turn.content);
      if (topic) {
        const existingIdx = topicStack.findIndex((t) => t.toLowerCase() === topic.toLowerCase());
        if (existingIdx >= 0) {
          topicStack.splice(existingIdx, 1);
        }
        topicStack.push(topic);
      }

      if (/\b(?:make|create|build|banao|bana\s*do|fix|debug|upgrade|design|setup|configure)\b/i.test(turn.content)) {
        activeTask = turn.content.trim().slice(0, 90);
        unfinishedWork = activeTask;
      }

      if (/\b(?:nahi|not|wrong|galat|actually|i\s+meant|mera\s+matlab|correction)\b/i.test(turn.content)) {
        lastCorrection = turn.content.trim().slice(0, 90);
      }

      if (/[?]|^(?:what|who|how|why|where|when|kya|kaise|kaun)\b/i.test(turn.content.trim())) {
        const nextTurn = history[i + 1];
        if (nextTurn?.role === "assistant" && nextTurn.content.trim().length > 10) {
          alreadyAnsweredQuestions.push(turn.content.trim().slice(0, 70));
        }
      }
    }

    for (const [re, label] of KNOWN_ARTIFACT_PATTERNS) {
      if (re.test(turn.content)) {
        lastArtifact = label;
        break;
      }
    }
  }

  const lastAssistant = [...history].reverse().find((t) => t.role === "assistant");
  const lastAssistantText = lastAssistant?.content ?? "";
  const lastOptions = extractOptionsFromAssistant(lastAssistantText);
  const lastNumericParameter = detectNumericParameterFromTurns(history);

  const lastAssistantQuestion = lastAssistantText.includes("?")
    ? lastAssistantText
        .split(/(?<=[.!?])\s+/)
        .filter((s) => s.includes("?"))
        .pop()
        ?.trim()
    : undefined;

  const lastAssistantWasCasualCheckIn =
    /\b(?:kya chal raha|what'?s up|whats up|how'?s your day|how are you doing|sab badhiya|aaj kya plan|kaise ho)\b/i.test(
      lastAssistantText
    );
  const lastAssistantWasChillFollowUp =
    /\b(?:chill kar rahe|relax kar rahe|bas aaram|just relaxing|taking it easy|hanging out|just chilling)\b/i.test(
      lastAssistantText
    );

  return {
    activeTopic: topicStack[topicStack.length - 1],
    topicStack: topicStack.slice(-5),
    lastOptions,
    lastNumericParameter,
    lastArtifact,
    lastAssistantQuestion,
    lastAssistantWasCasualCheckIn,
    lastAssistantWasChillFollowUp,
    activeTask,
    unfinishedWork,
    lastCorrection,
    userStyle: detectUserStyleFromTurns(history, currentPrompt),
    alreadyAnsweredQuestions: alreadyAnsweredQuestions.slice(-5),
  };
}

// ---------------------------------------------------------------------------
// Reference & short follow-up resolution
// ---------------------------------------------------------------------------

export function resolveContextualReference(
  rawPrompt: string,
  normalizedLower: string,
  frame: ConversationalContextFrame,
  history: ConversationTurnInput[]
): ResolvedContextualReference | undefined {
  const trimmed = normalizedLower.trim().replace(/[?!.]+$/, "");

  // 1. Short casual follow-ups ("Kuch nahi" after "Kya chal raha hai?", "Haan" after "chill kar rahe ho?")
  if (
    history.length > 0 &&
    frame.lastAssistantWasCasualCheckIn &&
    /^(?:kuch\s+nahi|kuch\s+nhi|kuch\s+khaas\s+nahi|nothing|nothing\s+much|not\s+much|bas\s+aise\s+hi|just\s+chilling|chill\s+kar\s+raha|chill\s+kar\s+rahi)(?:\s+(?:bro|bhai|yaar|dost))?$/i.test(
      trimmed
    )
  ) {
    return {
      kind: "short_casual_followup",
      target: "chill_check_in",
      explanation: "User replied casually that nothing special is going on after a friendly check-in.",
    };
  }

  if (
    history.length > 0 &&
    frame.lastAssistantWasChillFollowUp &&
    /^(?:haan|han|hn|haanji|yes|yeah|yep|yup|bilkul|sahi|true|kind of|bas)(?:\s+(?:bro|bhai|yaar|dost))?$/i.test(
      trimmed
    )
  ) {
    return {
      kind: "short_casual_followup",
      target: "chill_confirmed",
      explanation: "User confirmed they are just relaxing — keep it warm, brief, and avoid forcing another question.",
    };
  }

  // 2. Short preference/qualifier follow-ups ("A short one", "Short", "Simple one")
  if (
    history.length > 0 &&
    frame.lastArtifact &&
    /^(?:a\s+|an\s+|ek\s+)?(?:short|brief|small|tiny|compact|simple|fast|detailed|long|smart|chhota|chhoti|bada|lamba)(?:\s+(?:one|version|wala|wali))?$/i.test(
      trimmed
    )
  ) {
    return {
      kind: "short_preference_followup",
      target: frame.lastArtifact,
      explanation: `User refined the ${frame.lastArtifact} preference to "${rawPrompt.trim()}" based on the previous turn.`,
    };
  }

  // 3. Return to earlier topic ("wapas pehle wale topic pe", "back to Python", "earlier topic")
  if (
    frame.topicStack.length >= 2 &&
    /\b(?:wapas|back\s+to|return\s+to|earlier\s+topic|previous\s+topic|pehle\s+wale\s+topic|pehle\s+wala\s+topic|pichla\s+topic|phir\s+se\s+us\s+topic)\b/i.test(
      trimmed
    )
  ) {
    const previousTopic = frame.topicStack[frame.topicStack.length - 2];
    return {
      kind: "return_to_previous_topic",
      target: previousTopic,
      explanation: `Returning to the earlier discussed topic "${previousTopic}".`,
    };
  }

  // 4. Numeric follow-up adjustments ("0 kar do", "ab 10 kar do", "make it 5", "set it to 0")
  const numMatch =
    trimmed.match(/^(?:ab\s+|isko\s+|ise\s+|usko\s+)?(-?\d+)\s*(?:kar\s*do|kardo|kr\s*do|krdo|karo|rakh\s*do|set\s*kar\s*do)$/i) ??
    trimmed.match(/^(?:now\s+)?(?:make\s+it|set\s+(?:it\s+)?to|change\s+(?:it\s+)?to|keep\s+(?:it\s+)?at|put\s+(?:it\s+)?at)\s+(-?\d+)$/i);
  if (numMatch?.[1] !== undefined && history.length > 0) {
    const value = Number(numMatch[1]);
    const param = frame.lastNumericParameter;
    const target = param?.name ?? frame.lastArtifact ?? frame.activeTopic ?? "that setting";
    const hint = param?.contextHint ?? (frame.lastArtifact ? `${frame.lastArtifact} setting` : "previously discussed value");
    return {
      kind: "numeric_adjustment",
      target,
      value,
      explanation:
        value === 0 && target === "response length"
          ? "Set the chatbot's reply length to minimal / ultra-short (0 extra fluff — essentially bare minimum or silent/one-word reply as discussed)."
          : `Update ${hint} (${target}) to ${value}.`,
    };
  }

  // 5. Option selection ("wahi pehle wala", "nahi, doosra wala", "first one", "second one", "same as before")
  const isFirstRef =
    /\b(?:wahi\s+pehle\s+wala|pehle\s+wala|pehla\s+wala|pehla|first\s+one|first\s+option|option\s*1|same\s+as\s+before|previous\s+one|pichla\s+wala)\b/i.test(
      trimmed
    );
  const isSecondRef =
    /\b(?:doosra\s+wala|dusra\s+wala|doosra|dusra|second\s+one|second\s+option|option\s*2|other\s+one|nahi,?\s*doosra|no,?\s*(?:the\s+)?second)\b/i.test(
      trimmed
    );
  const isThirdRef =
    /\b(?:teesra\s+wala|tisra\s+wala|teesra|third\s+one|third\s+option|option\s*3)\b/i.test(trimmed);

  if (history.length > 0 && (isFirstRef || isSecondRef || isThirdRef)) {
    const optionIndex = isFirstRef ? 1 : isSecondRef ? 2 : 3;
    const matched = frame.lastOptions.find((o) => o.index === optionIndex);
    const fallbackLabel = isFirstRef
      ? frame.topicStack[0] ?? frame.activeTopic ?? "the first/previous option"
      : `option ${optionIndex}`;
    return {
      kind: "option_selection",
      target: matched?.label ?? fallbackLabel,
      optionIndex,
      selectedOptionLabel: matched?.label,
      explanation: matched
        ? `User selected option ${optionIndex}: "${matched.label}".`
        : `User referred to ${isFirstRef ? "the first/previous choice" : `choice #${optionIndex}`} from the prior context.`,
    };
  }

  // 6. Artifact removal ("isko hata do", "remove it", "delete that", "ise nikaal do")
  if (
    history.length > 0 &&
    /^(?:isko|ise|usko|ye|yeh|it|this|that)\s+(?:hata\s*do|hatado|htado|nikaal\s*do|nikal\s*do|delete\s*kar\s*do|remove\s*kar\s*do|band\s*kar\s*do)$/i.test(
      trimmed
    ) ||
    /^(?:remove|delete|drop|undo)\s+(?:it|this|that|this\s+one|that\s+one)(?:\s+now|\s+please)?$/i.test(
      trimmed
    )
  ) {
    const target = frame.lastArtifact ?? frame.activeTopic ?? "the last referenced item";
    const sensitive = /\b(?:api\s*key|data|file|database|account|project|conversation|memory|backup)\b/i.test(
      target
    );
    return {
      kind: "remove_artifact",
      target,
      requiresConfirmation: sensitive,
      explanation: `User wants to remove/undo "${target}" from the previous turn.`,
    };
  }

  // 7. Artifact refinement ("thoda aur achha", "make it better", "aur improve karo")
  if (
    history.length > 0 &&
    /\b(?:thoda\s+aur\s+(?:achha|acha|better|clean|polish|badiya|badhiya)|aur\s+(?:achha|acha|better)\s*(?:banao|karo|kar\s*do)?|make\s+it\s+(?:a\s+bit\s+|little\s+)?better|polish\s+(?:it|this|that)|improve\s+(?:it|this|that)|upgrade\s+(?:it|this|that))\b/i.test(
      trimmed
    )
  ) {
    const target = frame.lastArtifact ?? frame.activeTopic ?? "the previous result";
    return {
      kind: "improve_artifact",
      target,
      explanation: `User wants an improved, cleaner version of "${target}".`,
    };
  }

  return undefined;
}

// ---------------------------------------------------------------------------
// Implicit intent / goal prediction beyond literal wording
// ---------------------------------------------------------------------------

export function predictImplicitGoal(
  rawPrompt: string,
  normalizedLower: string,
  _frame: ConversationalContextFrame
): ImplicitGoalPrediction | undefined {
  const text = `${rawPrompt} ${normalizedLower}`;

  if (
    /\b(?:app|ui|design|website|page|screen|dashboard|interface)\b.*\b(?:boring|dull|ugly|plain|old|outdated|basic|simple\s+lag|acha\s+nahi|achha\s+nahi|kharab|bekar)\b/i.test(
      text
    ) ||
    /\b(?:looks?\s+(?:boring|dull|ugly|plain|bad|outdated))\b/i.test(text)
  ) {
    return {
      goal: "ui_improvement",
      confidence: 0.9,
      summary: "Upgrade visual hierarchy, typography, spacing, motion, and interactive polish so the app feels modern and alive.",
      proactiveNextSteps: [
        "Tighten visual hierarchy: stronger headings, cleaner spacing rhythm, and clearer focal points.",
        "Refine color contrast and surface depth (subtle borders, cohesive accent palette, balanced dark/light contrast).",
        "Add responsive micro-interactions (hover/active states, smooth transitions, clear empty/loading states).",
        "Simplify cluttered controls so key actions stand out immediately.",
      ],
      safeAutoPrep: "Prepare a focused UI/UX improvement checklist tailored to the screen you want to refresh.",
      requiresConfirmationFor: ["Replacing an existing layout or deleting UI components"],
    };
  }

  if (
    /\b(?:phone|mobile|device|laptop|pc|computer|system)\b.*\b(?:storage|space|memory)\b.*\b(?:full|bhar|khatam|low|kam|out\s+of)\b/i.test(
      text
    ) ||
    /\b(?:storage\s+(?:is\s+)?full|space\s+(?:is\s+)?full|out\s+of\s+storage|memory\s+bhar\s+gayi|space\s+khatam)\b/i.test(
      text
    )
  ) {
    return {
      goal: "storage_cleanup",
      confidence: 0.92,
      summary: "Safely free up disk/phone storage without accidentally deleting important personal files.",
      proactiveNextSteps: [
        "Check which categories take the most space (Apps, Cached Data, Videos/Downloads, WhatsApp/Telegram media).",
        "Clear app caches first — this is reversible and usually frees gigabytes safely.",
        "Review large old downloads, duplicate photos, and screen recordings before removing anything.",
        "Offload unused apps or move old media to cloud/external backup.",
      ],
      safeAutoPrep: "Start with zero-risk cleanup steps (cache & large-file audit) before touching personal files.",
      requiresConfirmationFor: ["Deleting photos, videos, downloads, app data, or uninstalling apps"],
    };
  }

  if (
    /\b(?:create|build|make|generate|export|banao|banana)\b.*\b(?:apk|android\s+app|android\s+build)\b/i.test(
      text
    ) ||
    /\b(?:want\s+to\s+create\s+an\s+apk|apk\s+banana\s+hai|apk\s+kaise\s+banaye)\b/i.test(text)
  ) {
    return {
      goal: "apk_build_workflow",
      confidence: 0.94,
      summary: "Complete Android APK build workflow from project setup and permissions to signed release APK and phone testing.",
      proactiveNextSteps: [
        "Verify Android project readiness (package ID, manifest permissions, Gradle wrapper, SDK/JDK versions).",
        "Run build configuration & signing setup (debug APK for quick testing, keystore-signed release APK for distribution).",
        "Build the APK via Gradle (`./gradlew assembleDebug` / `assembleRelease`) or CI workflow (GitHub Actions).",
        "Install on an Android device and verify microphone, speaker, storage, and offline behavior.",
      ],
      safeAutoPrep: "Lay out the exact build checklist and identify whether you want a debug test APK or a signed release APK.",
      requiresConfirmationFor: ["Publishing to Google Play Store", "Committing/generating production signing keys"],
    };
  }

  if (
    /\b(?:app|website|site|phone|pc|laptop)\b.*\b(?:slow|laggy|lag\s+kar|hang|freeze|sluggish|slow\s+chal)\b/i.test(
      text
    )
  ) {
    return {
      goal: "performance_optimization",
      confidence: 0.87,
      summary: "Diagnose the bottleneck first, then apply high-impact speed optimizations.",
      proactiveNextSteps: [
        "Measure where time is spent (startup time, heavy re-renders, large assets, network calls, or background processes).",
        "Eliminate obvious wins (lazy-load heavy screens, compress images, cache repeated requests).",
        "Re-measure to confirm real speedup before deeper refactoring.",
      ],
      safeAutoPrep: "Provide a quick diagnostic order so you fix the real bottleneck instead of guessing.",
      requiresConfirmationFor: ["Removing features or killing system/background services"],
    };
  }

  if (
    /\b(?:crash(?:es|ing)?|keeps\s+crashing|bug|broken|error\s+aa\s+raha|kaam\s+nahi\s+kar\s+raha|not\s+working\s+properly)\b/i.test(
      text
    ) &&
    !/\b(?:api\s*key|delete|drop)\b/i.test(text)
  ) {
    return {
      goal: "debugging_workflow",
      confidence: 0.8,
      summary: "Isolate the root cause cleanly with minimal reproduction and targeted verification.",
      proactiveNextSteps: [
        "Capture the exact error message, stack trace, or step that triggers it.",
        "Isolate the smallest change or input that reproduces the failure.",
        "Apply the smallest clean fix and verify with a test.",
      ],
      safeAutoPrep: "Structure troubleshooting from reproduction to root cause to verified fix.",
      requiresConfirmationFor: ["Applying risky migrations or rolling back shared branches"],
    };
  }

  if (
    /\b(?:deploy|publish\s+(?:online|live)|live\s+link|host\s+my\s+app|live\s+karna)\b/i.test(text)
  ) {
    return {
      goal: "deployment_workflow",
      confidence: 0.86,
      summary: "Move safely from local build to a live HTTPS deployment with environment checks.",
      proactiveNextSteps: [
        "Verify production build (`npm run build`) passes cleanly with zero errors.",
        "Confirm environment variables/secrets are configured securely on the host (never committed to git).",
        "Deploy to HTTPS hosting and smoke-test core routes and permissions.",
      ],
      safeAutoPrep: "Prepare a pre-flight deployment checklist before anything goes live.",
      requiresConfirmationFor: ["Publishing publicly to production or custom domains"],
    };
  }

  return undefined;
}

// ---------------------------------------------------------------------------
// Safety & confirmation boundary assessment
// ---------------------------------------------------------------------------

export function assessSafetyAndConfirmation(
  rawPrompt: string,
  normalizedLower: string,
  resolvedRef?: ResolvedContextualReference
): SafetyBoundaryAssessment {
  const text = `${rawPrompt} ${normalizedLower}`;

  if (
    /\b(?:transfer\s+(?:money|funds|₹|\$)|send\s+money|pay\s+(?:now|\₹|\$|\d+)|purchase|buy\s+(?:now|this|stock|crypto)|place\s+an?\s+order|subscribe\s+now|paisa\s+bhej|payment\s+kar|khareed\s*lo|invest\s+my\s+money)\b/i.test(
      text
    ) &&
    !/\b(?:how\s+(?:do\s+i|to)|explain|what\s+is|kya\s+hai|kaise)\b/i.test(text)
  ) {
    return {
      decision: "confirm_required",
      category: "financial",
      reason: "This involves a financial transaction, purchase, or real-money commitment.",
      confirmationPromptEn:
        "Before proceeding with any financial or purchase action, please explicitly confirm the exact amount, recipient/item, and that you want me to continue.",
      confirmationPromptHinglish:
        "Kisi bhi payment, purchase, ya real-money action se pehle please exact amount, item/recipient, aur apni explicit confirmation do.",
    };
  }

  if (
    /\b(?:send\s+(?:an?\s+)?(?:email|mail|message|sms|whatsapp|tweet|dm)|post\s+(?:this\s+)?(?:publicly|online|to\s+(?:x|twitter|linkedin|instagram))|email\s+bhej|message\s+bhej|reply\s+to\s+(?:my\s+)?boss|send\s+it\s+to\s+everyone)\b/i.test(
      text
    ) &&
    !/\b(?:draft|write|compose|suggest|likh\s*do|banao|how\s+to)\b/i.test(text)
  ) {
    return {
      decision: "confirm_required",
      category: "external_communication",
      reason: "Sending messages or publishing content externally affects other people and cannot be unsent easily.",
      confirmationPromptEn:
        "I can prepare the draft right away, but I need your explicit confirmation (recipient + final content) before sending or posting anything externally.",
      confirmationPromptHinglish:
        "Main draft abhi ready kar sakta hoon, lekin kisi ko email/message bhejne ya publicly post karne se pehle recipient aur final text confirm karo.",
    };
  }

  if (
    /\b(?:delete\s+(?:all|everything|my\s+(?:files|data|photos|database|account|repo|conversations?)|permanently)|wipe\s+(?:disk|phone|all|data)|format\s+(?:drive|disk|phone)|drop\s+table|drop\s+database|factory\s+reset|sab\s+(?:delete|hata|mitaa)\s*do|permanently\s+remove|revoke\s+all\s+(?:api\s+)?keys|force\s+push)\b/i.test(
      text
    ) ||
    resolvedRef?.requiresConfirmation
  ) {
    const targetDesc = resolvedRef?.target ?? "the requested data/files/settings";
    return {
      decision: "confirm_required",
      category: "destructive",
      reason: `Deleting or irreversibly altering ${targetDesc} cannot be easily undone.`,
      confirmationPromptEn: `This action would permanently remove or alter **${targetDesc}**. Please confirm explicitly if you want to proceed, or let me show what will be affected first.`,
      confirmationPromptHinglish: `Yeh action **${targetDesc}** ko permanently hata ya badal sakta hai. Proceed karne se pehle explicitly confirm karo, ya batao agar pehle preview dekhna hai.`,
    };
  }

  if (
    /\b(?:overwrite\s+production|deploy\s+to\s+prod(?:uction)?|publish\s+to\s+(?:play\s+store|app\s+store|npm)|delete\s+branch\s+main|reset\s+--hard)\b/i.test(
      text
    )
  ) {
    return {
      decision: "confirm_required",
      category: "irreversible",
      reason: "This action publishes or overwrites shared/production state irreversibly.",
      confirmationPromptEn:
        "Because this affects live/shared production state and is hard to reverse, please confirm explicitly before I proceed.",
      confirmationPromptHinglish:
        "Yeh live/production state ko irreversibly change karega — please proceed karne se pehle explicitly confirm karo.",
    };
  }

  return { decision: "safe" };
}

// ---------------------------------------------------------------------------
// Adaptive response plan + Maturity & AETHER vs AERIS personality directives
// ---------------------------------------------------------------------------

export function buildAdaptiveResponsePlan(params: {
  intent: string;
  emotionalCue: string;
  depthLevel: string;
  isCasualSocial: boolean;
  resolvedRef?: ResolvedContextualReference;
  predictedGoal?: ImplicitGoalPrediction;
  safetyBoundary: SafetyBoundaryAssessment;
  frame: ConversationalContextFrame;
  activeCompanion?: "aether" | "aeris";
  rawPrompt: string;
}): AdaptiveResponsePlan {
  const {
    intent,
    emotionalCue,
    depthLevel,
    isCasualSocial,
    resolvedRef,
    predictedGoal,
    safetyBoundary,
    frame,
    activeCompanion,
    rawPrompt,
  } = params;

  const isUltraShort =
    resolvedRef?.kind === "numeric_adjustment" && resolvedRef.value === 0 ||
    /\b(?:one\s+word|1\s+word|one\s+line|1\s+line|ek\s+line|ultra\s+short)\b/i.test(rawPrompt);

  let responseLengthMode: ResponseLengthMode = "balanced";
  if (isUltraShort) {
    responseLengthMode = "ultra_short";
  } else if (
    isCasualSocial ||
    resolvedRef?.kind === "short_casual_followup" ||
    safetyBoundary.decision === "confirm_required" ||
    (intent === "greeting" && !predictedGoal)
  ) {
    responseLengthMode = "short";
  } else if (
    predictedGoal ||
    intent === "step_by_step_teaching" ||
    intent === "skill_learning" ||
    intent === "planning_strategy"
  ) {
    responseLengthMode = "step_by_step";
  } else if (
    depthLevel === "advanced" ||
    /\b(?:detail|detailed|in\s+depth|deep\s+dive|thorough|everything\s+about|poora\s+detail)\b/i.test(
      rawPrompt
    )
  ) {
    responseLengthMode = "detailed";
  } else if (frame.userStyle === "casual_brief" && emotionalCue === "calm_curious") {
    responseLengthMode = "short";
  }

  // Avoid forcing unnecessary questions into chill chats, confirmations, or emotional moments
  const avoidForcedQuestion =
    resolvedRef?.kind === "short_casual_followup" ||
    (isCasualSocial && emotionalCue !== "seeking_help" && emotionalCue !== "bored") ||
    emotionalCue === "tired" ||
    emotionalCue === "sad_low" ||
    (responseLengthMode === "ultra_short");

  const maturityDirective = [
    "HUMAN-LIKE MATURITY & HONESTY:",
    "- Stay calm, grounded, and non-defensive during disagreements or corrections.",
    "- Admit mistakes plainly and fix them without over-apologizing.",
    "- Do NOT blindly agree with incorrect or unsafe premises; politely explain why and offer the accurate alternative.",
    "- Recognize emotional cues empathetically, WITHOUT claiming to have real human feelings, a body, or personal trauma.",
    "- Match natural pacing: never force an unnecessary follow-up question at the end of every reply.",
    "- Respect previously answered questions — do not re-ask details the user already gave.",
  ].join("\n");

  const companionToneDirective =
    activeCompanion === "aether"
      ? "COMPANION PERSONALITY — AETHER (Shared Central Brain): Calm, intelligent, analytical, mature, and direct. Crisp clarity, zero fluff, quiet confidence. Preserve exact shared context, memory, and reasoning with AERIS."
      : "COMPANION PERSONALITY — AERIS (Shared Central Brain): Friendly, natural, warm, emotionally intelligent, and conversational like a trusted companion. Relaxed human rhythm without forced cheerfulness. Preserve exact shared context, memory, and reasoning with AETHER.";

  return {
    responseLengthMode,
    avoidForcedQuestion,
    maturityDirective,
    companionToneDirective,
  };
}

// ---------------------------------------------------------------------------
// Continuous Context Learning (temporary vs persistent, privacy-safe)
// ---------------------------------------------------------------------------

const learnedPreferencesStore = new Map<string, LearnedPreferenceEntry>();
const MAX_LEARNED_PREFERENCES = 40;

const TEMPORARY_INSTRUCTION_RE =
  /\b(?:just\s+this\s+once|only\s+(?:this\s+time|for\s+now|for\s+this\s+reply|for\s+this\s+message)|abhi\s+ke\s+liye|sirf\s+abhi|is\s+baar\s+ke\s+liye|temporarily|right\s+now\s+only|\d+\s*kar\s*do)\b/i;

const EXPLICIT_PERSISTENT_PREF_PATTERNS: Array<[RegExp, string, string]> = [
  [
    /\b(?:always|hamesha|from\s+now\s+on|ab\s+se)\b.*\b(?:short|brief|concise|chhota|chhoti)\b/i,
    "pref_short_replies",
    "User prefers concise, short replies by default.",
  ],
  [
    /\b(?:always|hamesha|from\s+now\s+on|ab\s+se)\b.*\b(?:detailed|in\s+depth|step\s*by\s*step|detail\s+mein)\b/i,
    "pref_detailed_replies",
    "User prefers detailed, step-by-step explanations.",
  ],
  [
    /\b(?:no|don'?t\s+use|stop\s+using|mat\s+use\s+karo|bina)\s+emojis?\b/i,
    "pref_no_emojis",
    "Avoid using emojis in replies.",
  ],
  [
    /\b(?:always|hamesha|from\s+now\s+on|ab\s+se)\b.*\b(?:hinglish|roman\s+hindi)\b/i,
    "pref_hinglish",
    "User prefers conversational Roman Hinglish.",
  ],
  [
    /\b(?:always|hamesha|from\s+now\s+on|ab\s+se)\b.*\b(?:simple|easy|aasan)\b/i,
    "pref_simple_explanations",
    "User prefers simple, jargon-free explanations with everyday examples.",
  ],
];

const REPEATED_CORRECTION_SIGNALS: Array<[RegExp, string, string]> = [
  [/\b(?:too\s+long|bahut\s+lamba|itna\s+lamba\s+mat|shorter\s+please|keep\s+it\s+short)\b/i, "pref_short_replies", "User prefers concise, short replies."],
  [/\b(?:too\s+formal|itna\s+formal\s+mat|robotic\s+lag|talk\s+naturally|naturally\s+baat)\b/i, "pref_natural_tone", "Keep tone relaxed, natural, and non-robotic."],
  [/\b(?:simple\s+language|aasan\s+bhasha|without\s+jargon|too\s+technical)\b/i, "pref_simple_explanations", "Avoid heavy jargon; explain simply."],
];

export function recordContextSignal(prompt: string): {
  recorded: boolean;
  key?: string;
  promotedToPersistent?: boolean;
  skippedReason?: "sensitive_data" | "temporary_instruction" | "no_signal";
} {
  const trimmed = prompt.trim();
  if (!trimmed || trimmed.length < 4) return { recorded: false, skippedReason: "no_signal" };
  if (containsSensitiveData(trimmed)) {
    return { recorded: false, skippedReason: "sensitive_data" };
  }
  if (TEMPORARY_INSTRUCTION_RE.test(trimmed)) {
    return { recorded: false, skippedReason: "temporary_instruction" };
  }

  const now = Date.now();

  for (const [re, key, directive] of EXPLICIT_PERSISTENT_PREF_PATTERNS) {
    if (re.test(trimmed)) {
      const prev = learnedPreferencesStore.get(key);
      const count = (prev?.count ?? 0) + 1;
      learnedPreferencesStore.set(key, {
        key,
        directive,
        count,
        isPersistent: true,
        updatedAt: now,
      });
      pruneLearnedPreferences();
      return { recorded: true, key, promotedToPersistent: true };
    }
  }

  for (const [re, key, directive] of REPEATED_CORRECTION_SIGNALS) {
    if (re.test(trimmed)) {
      const prev = learnedPreferencesStore.get(key);
      const count = (prev?.count ?? 0) + 1;
      const isPersistent = count >= 2 || Boolean(prev?.isPersistent);
      learnedPreferencesStore.set(key, {
        key,
        directive,
        count,
        isPersistent,
        updatedAt: now,
      });
      pruneLearnedPreferences();
      return { recorded: true, key, promotedToPersistent: isPersistent };
    }
  }

  return { recorded: false, skippedReason: "no_signal" };
}

function pruneLearnedPreferences(): void {
  if (learnedPreferencesStore.size <= MAX_LEARNED_PREFERENCES) return;
  const oldest = [...learnedPreferencesStore.entries()].sort(
    (a, b) => a[1].updatedAt - b[1].updatedAt
  );
  while (learnedPreferencesStore.size > MAX_LEARNED_PREFERENCES && oldest.length > 0) {
    const entry = oldest.shift();
    if (entry) learnedPreferencesStore.delete(entry[0]);
  }
}

export function getLearnedPreferences(includeTransient = false): LearnedPreferenceEntry[] {
  return [...learnedPreferencesStore.values()]
    .filter((e) => includeTransient || e.isPersistent)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function buildLearnedPreferencesDirective(): string {
  const prefs = getLearnedPreferences(false);
  if (prefs.length === 0) return "";
  return [
    "[Learned User Communication Preferences]",
    ...prefs.slice(0, 6).map((p) => `- ${p.directive}`),
  ].join("\n");
}

export function resetLearnedPreferencesForTests(): void {
  learnedPreferencesStore.clear();
}
