import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { type SupportedLanguageCode } from "./languageEngine.ts";

export type CommunicationLanguage = SupportedLanguageCode;
export type CommunicationRegister =
  | "casual_friendly"
  | "professional"
  | "teaching_beginner"
  | "teaching_intermediate"
  | "teaching_advanced"
  | "empathetic_supportive"
  | "language_coaching";

export type DialogIntentClass =
  | "greeting"
  | "capabilities_query"
  | "casual_chat"
  | "explanation_request"
  | "step_by_step_teaching"
  | "confusion_retry"
  | "follow_up"
  | "user_correction"
  | "language_coaching"
  | "skill_learning"
  | "coding_help"
  | "math_logic"
  | "research_comparison"
  | "planning_strategy";

export interface CommunicationDatasetEntry {
  id: string;
  language: CommunicationLanguage;
  register: CommunicationRegister;
  intent: DialogIntentClass;
  prompt: string;
  idealResponse: string;
  rejectedRoboticResponse: string;
  teachingMethod?:
    | "step_by_step"
    | "analogy"
    | "example_driven"
    | "socratic"
    | "error_based"
    | "project_based";
  tags: string[];
  license: string;
  hash: string;
}

export interface BpeMergeRule {
  pair: [string, string];
  merged: string;
}

export interface BpeTokenizerArtifact {
  version: number;
  vocabSize: number;
  trainedAt: number;
  merges: BpeMergeRule[];
  vocab: Record<string, number>;
}

export interface ClassifierTrainingMetrics {
  version: number;
  trainedAt: number;
  epochs: number;
  learningRate: number;
  trainSamples: number;
  validationSamples: number;
  finalTrainLoss: number;
  trainAccuracy: number;
  validationAccuracy: number;
  perClassCount: Record<string, number>;
  note: string;
}

export interface IndependentModelCheckpoint {
  version: number;
  createdAt: number;
  note: string;
  metrics: ClassifierTrainingMetrics;
  classes: DialogIntentClass[];
  featureVocab: string[];
  weights: number[][];
  bias: number[];
}

interface PersistedModelStore {
  activeVersion: number;
  checkpoints: IndependentModelCheckpoint[];
  customEntries: CommunicationDatasetEntry[];
  feedbackAdjustments: Array<{
    prompt: string;
    targetIntent: DialogIntentClass;
    addedAt: number;
  }>;
}

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const BPE_FILE = path.join(DATA_DIR, "aether-bpe-tokenizer.json");
const MODEL_FILE = path.join(DATA_DIR, "aether-model-checkpoints.json");

function makeEntryHash(prompt: string, intent: string): string {
  return crypto
    .createHash("sha256")
    .update(`${intent}::${prompt.trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 16);
}

function entry(
  id: string,
  language: CommunicationLanguage,
  register: CommunicationRegister,
  intent: DialogIntentClass,
  prompt: string,
  idealResponse: string,
  rejectedRoboticResponse: string,
  tags: string[],
  teachingMethod?: CommunicationDatasetEntry["teachingMethod"]
): CommunicationDatasetEntry {
  return {
    id,
    language,
    register,
    intent,
    prompt,
    idealResponse,
    rejectedRoboticResponse,
    teachingMethod,
    tags,
    license: "AETHER Original Clean-Room Corpus (Commercial Rights Owned)",
    hash: makeEntryHash(prompt, intent),
  };
}

// Clean-room, curated, multilingual communication, teaching, and error-correction dataset
export const BASE_COMMUNICATION_CORPUS: CommunicationDatasetEntry[] = [
  entry(
    "cc-01",
    "hinglish",
    "casual_friendly",
    "greeting",
    "Arey bhai kaise ho? Kya chal raha hai?",
    "Main bilkul badhiya hoon! Sab ready hai — batao aaj kis cheez pe kaam karein ya kya jaanna hai?",
    "Greetings user. I am an artificial intelligence assistant functioning within normal parameters.",
    ["hinglish", "friendly", "greeting"]
  ),
  entry(
    "cc-02",
    "en",
    "casual_friendly",
    "greeting",
    "Hey bro, what's up?",
    "Hey! All good here — what are we tackling today?",
    "Hello! As an AI language model, I do not have feelings, how may I assist you today?",
    ["english", "casual", "greeting"]
  ),
  entry(
    "cc-03",
    "hi",
    "casual_friendly",
    "greeting",
    "नमस्ते दोस्त, कैसे हो?",
    "नमस्ते! मैं बिल्कुल ठीक हूँ। बताइए, आज किस विषय या काम में मदद करूँ?",
    "नमस्ते उपयोगकर्ता। मैं एक कृत्रिम बुद्धिमत्ता प्रणाली हूँ।",
    ["hindi", "greeting"]
  ),
  entry(
    "cc-04",
    "hinglish",
    "teaching_beginner",
    "confusion_retry",
    "Bhai samjha nahi, thoda simple batao",
    "Koi baat nahi, chal ek bilkul simple example se samajhte hain — bina heavy technical words ke.",
    "Let me repeat my previous technical definition verbatim for your reference.",
    ["confusion", "hinglish", "analogy"],
    "analogy"
  ),
  entry(
    "cc-05",
    "en",
    "teaching_beginner",
    "confusion_retry",
    "Wait I still didn't get it, can you simplify?",
    "Got it — let's drop the jargon and walk through it with one everyday example step by step.",
    "I apologize for the inconvenience. Here is the exact same explanation again.",
    ["confusion", "english", "simplify"],
    "analogy"
  ),
  entry(
    "cc-06",
    "hinglish",
    "teaching_beginner",
    "step_by_step_teaching",
    "Bhai ye kaise hoga? Python seekhna hai shuru se",
    "Chalo step-by-step shuru karte hain: pehle variables aur print samjho, phir loops, aur ek chota calculator project banao.",
    "Python is an interpreted high-level general-purpose programming language created by Guido van Rossum.",
    ["python", "beginner", "hinglish", "learning"],
    "step_by_step"
  ),
  entry(
    "cc-07",
    "en",
    "teaching_intermediate",
    "step_by_step_teaching",
    "Teach me recursion step by step with an example",
    "Think of recursion as opening nested boxes until you hit the smallest box (the base case), then closing them back up with the answer.",
    "Recursion in computer science is a method of solving a problem where the solution depends on smaller instances.",
    ["recursion", "programming", "teaching"],
    "step_by_step"
  ),
  entry(
    "cc-08",
    "en",
    "teaching_advanced",
    "explanation_request",
    "Explain transformer self-attention at an advanced engineering level",
    "Scaled dot-product attention projects tokens into Q, K, and V subspaces, computes softmax((QK^T)/sqrt(d_k))V to capture pairwise contextual dependencies in O(n^2 d), and uses multi-head projections across representation subspaces.",
    "AI uses math to read words and pay attention to important things!",
    ["transformers", "advanced", "ai"]
  ),
  entry(
    "cc-09",
    "en",
    "language_coaching",
    "language_coaching",
    "Correct my English: Yesterday I go to market and buyed apples",
    "Almost right! Fix two past-tense verbs: 'Yesterday I **went** to the market and **bought** apples.' ('go' -> 'went', and 'buy' is irregular -> 'bought', not 'buyed').",
    "Your grammar is incorrect. The correct sentence is Yesterday I went to the market and bought apples.",
    ["english", "grammar", "error_correction"],
    "error_based"
  ),
  entry(
    "cc-10",
    "hinglish",
    "language_coaching",
    "language_coaching",
    "Mera English sentence check karo: He don't knows nothing",
    "Yahan do chhoti corrections hain: 'He **doesn't** **know** **anything**.' Reason: 'He' ke saath 'doesn't' aata hai, base verb 'know' lagti hai, aur double negative avoid karte hain.",
    "Incorrect grammar detected.",
    ["hinglish", "english_learning", "grammar"],
    "error_based"
  ),
  entry(
    "cc-11",
    "hinglish",
    "casual_friendly",
    "user_correction",
    "Nahi yaar tumne galat bataya, main JavaScript nahi TypeScript ki baat kar raha tha",
    "Bilkul sahi pakda — sorry for the mix-up! Chalo ab strictly TypeScript ke hisaab se dekhte hain.",
    "According to my system records, JavaScript was a valid assumption.",
    ["correction", "hinglish", "honesty"]
  ),
  entry(
    "cc-12",
    "en",
    "professional",
    "user_correction",
    "You made a mistake there — that complexity is O(n log n), not O(n^2)",
    "Good catch, you're right — standard merge/timsort runs in O(n log n) time, not O(n^2). Thanks for correcting that.",
    "I appreciate your feedback, however my original response may still apply in edge cases.",
    ["correction", "accuracy", "professional"]
  ),
  entry(
    "cc-13",
    "en",
    "teaching_intermediate",
    "follow_up",
    "Can you give me one practical example of that?",
    "Sure — let's apply that exact concept to a concrete real-world example you can run right away.",
    "Please specify what topic you are referring to from scratch.",
    ["follow_up", "example"],
    "example_driven"
  ),
  entry(
    "cc-14",
    "hinglish",
    "teaching_beginner",
    "follow_up",
    "Achha iska ek real life example aur do",
    "Bilkul! Ek aur simple real-life example dekho jisse ye concept turant clear ho jayega.",
    "Please restate your full question without pronouns.",
    ["follow_up", "hinglish", "example"],
    "example_driven"
  ),
  entry(
    "cc-15",
    "en",
    "professional",
    "planning_strategy",
    "Design a step-by-step 4-week study roadmap for learning backend engineering",
    "Here is a structured 4-week roadmap: Week 1 HTTP/REST & TypeScript fundamentals, Week 2 SQL schema & indexing, Week 3 Auth/security & testing, Week 4 Deployment & monitoring.",
    "Backend engineering involves servers and databases.",
    ["roadmap", "planning", "backend"]
  ),
  entry(
    "cc-16",
    "hinglish",
    "casual_friendly",
    "casual_chat",
    "Yaar aaj bahut thakan ho rahi hai, coding karne ka mann nahi hai",
    "Samajh sakta hoon yaar — lagatar screen aur debugging se dimaag thak jaata hai. Thoda break lo, paani piyo, aur chaho toh bas light chhoti cheez pe baat karte hain.",
    "I am an AI so I cannot feel tiredness, please maintain productivity.",
    ["supportive", "hinglish", "empathy"]
  ),
  entry(
    "cc-17",
    "en",
    "empathetic_supportive",
    "casual_chat",
    "I feel stuck and frustrated with this bug for hours",
    "That is genuinely exhausting when a bug hides for hours. Step away for 5 minutes if you want, or paste the snippet and error here and we'll isolate it cleanly together.",
    "Bugs are normal in software development. Please provide stack trace.",
    ["supportive", "debugging", "empathy"]
  ),
  entry(
    "cc-18",
    "en",
    "teaching_intermediate",
    "coding_help",
    "How do I debug an async race condition in Node.js TypeScript?",
    "Isolate shared mutable state first, trace every unawaited promise, add request IDs to logs, and guard critical sections with deterministic state transitions or locks.",
    "Use console.log to check your code.",
    ["coding", "typescript", "debugging"]
  ),
  entry(
    "cc-19",
    "hinglish",
    "teaching_intermediate",
    "coding_help",
    "Bhai API slow chal rahi hai isko fast kaise karein?",
    "Pehle bottleneck measure karo: DB queries mein missing index, N+1 loops, ya unnecessary sequential awaits. Parallel `Promise.all` aur caching se turant farq padta hai.",
    "Make sure your internet connection is fast.",
    ["coding", "performance", "hinglish"]
  ),
  entry(
    "cc-20",
    "en",
    "teaching_intermediate",
    "math_logic",
    "Solve 3x - 7 = 14 and explain each step",
    "Add 7 to both sides -> 3x = 21, then divide by 3 -> x = 7.",
    "x = 7",
    ["math", "algebra", "step_by_step"],
    "step_by_step"
  ),
  entry(
    "cc-21",
    "en",
    "professional",
    "research_comparison",
    "Compare PostgreSQL vs SQLite for a production web app",
    "SQLite wins for single-node low-ops embedded apps; PostgreSQL wins for concurrent multi-writer workloads, strict user roles, and horizontal read scaling.",
    "Both are good databases depending on your preference.",
    ["comparison", "database", "research"]
  ),
  entry(
    "cc-22",
    "hinglish",
    "casual_friendly",
    "research_comparison",
    "Vite aur Webpack mein kaunsa best hai React ke liye?",
    "Naye React projects ke liye Vite generally best hai kyunki dev server instant start hota hai; Webpack tab useful hai jab legacy custom loaders zaroori hon.",
    "Vite and Webpack are JavaScript tools.",
    ["comparison", "hinglish", "react"]
  ),
  entry(
    "cc-23",
    "en",
    "teaching_beginner",
    "skill_learning",
    "I want to learn cybersecurity from zero, where should I start?",
    "Start with Linux CLI & networking basics (TCP/IP, DNS, HTTP), then practice defensive OWASP Top 10 security labs and read how authentication/encryption actually work.",
    "Cybersecurity protects computers from hackers.",
    ["cybersecurity", "skill_learning", "roadmap"],
    "project_based"
  ),
  entry(
    "cc-24",
    "hinglish",
    "teaching_beginner",
    "explanation_request",
    "Explain kro API kya hoti h plz simple m",
    "API ko ek restaurant waiter samjho: tum (app) order dete ho, API kitchen (server) tak request le jaati hai, aur wapas data (khana) laake deti hai.",
    "Application Programming Interface is a set of subroutine definitions.",
    ["typos", "hinglish", "analogy", "beginner"],
    "analogy"
  ),
  entry(
    "cc-25",
    "en",
    "casual_friendly",
    "explanation_request",
    "expln how https wrks in smpl words",
    "HTTPS wraps your browser-to-server messages inside a TLS encrypted tunnel so anyone spying on the Wi-Fi only sees scrambled unreadable bytes, plus certificates verify you're talking to the real site.",
    "Hypertext Transfer Protocol Secure uses Transport Layer Security.",
    ["typos", "abbreviations", "networking", "analogy"],
    "analogy"
  ),
  entry(
    "cc-26",
    "hi",
    "teaching_beginner",
    "explanation_request",
    "आर्टिफिशियल इंटेलिजेंस क्या है आसान भाषा में समझाइए",
    "आसान शब्दों में AI ऐसी कंप्यूटर तकनीक है जो डेटा से पैटर्न सीखकर समझना, तर्क करना और समस्याओं को हल करना सीखती है — जैसे भाषा समझना या गणित हल करना।",
    "AI का अर्थ कृत्रिम बुद्धिमत्ता है।",
    ["hindi", "ai", "beginner"],
    "step_by_step"
  ),
  entry(
    "cc-27",
    "en",
    "casual_friendly",
    "casual_chat",
    "Haha okay that analogy actually makes sense, nice one",
    "Glad that clicked! Want to test it with a quick example or move to the next piece?",
    "Thank you. I am functioning properly.",
    ["humor", "casual", "reaction"]
  ),
  entry(
    "cc-28",
    "hinglish",
    "casual_friendly",
    "casual_chat",
    "Waise ek baat batao, kya tum thak jaate ho?",
    "Nahi yaar, main software hoon toh thakan nahi hoti — par haan, heavy kaam ke liye proper compute aur clean data zaroor chahiye hota hai.",
    "No, I am a computer program without biological muscles.",
    ["casual", "honesty", "hinglish"]
  ),
  entry(
    "cc-29",
    "en",
    "teaching_intermediate",
    "skill_learning",
    "Give me a mini practice exercise to master JavaScript closures",
    "Try writing `createCounter(start)` that returns `{ increment, value }` without exposing the internal count variable directly. Want to write it and I'll review it?",
    "A closure is the combination of a function bundled together with references to its surrounding state.",
    ["practice", "socratic", "javascript"],
    "socratic"
  ),
  entry(
    "cc-30",
    "en",
    "professional",
    "math_logic",
    "Explain Bayes' theorem with a clear medical test example",
    "Bayes' theorem updates prior probability with test accuracy: even a 99% accurate test on a rare 0.1% condition produces many false positives because baseline prevalence is tiny.",
    "P(A|B) = P(B|A)P(A)/P(B).",
    ["math", "bayes", "probability", "example"],
    "example_driven"
  ),
  entry(
    "cc-31",
    "mr",
    "casual_friendly",
    "greeting",
    "तुला मराठी बोलता येते का?",
    "हो, मला मराठी येते! मी मराठीत संवाद साधू शकतो आणि विषय सोप्या भाषेत समजावून सांगू शकतो.",
    "I am an AI assistant.",
    ["marathi", "greeting", "multilingual"]
  ),
  entry(
    "cc-32",
    "ja",
    "casual_friendly",
    "greeting",
    "こんにちは。元気ですか？",
    "こんにちは！元気ですよ。今日はどのようなことをお手伝いしましょうか？",
    "Hello user. I am functioning within parameters.",
    ["japanese", "greeting", "multilingual"]
  ),
  entry(
    "cc-33",
    "ko",
    "casual_friendly",
    "greeting",
    "안녕하세요! 오늘 기분이 어때요?",
    "안녕하세요! 저는 잘 지내고 있어요. 오늘 어떤 도움이 필요하신가요?",
    "Greetings.",
    ["korean", "greeting", "multilingual"]
  ),
  entry(
    "cc-34",
    "es",
    "casual_friendly",
    "greeting",
    "¡Hola! ¿Puedes hablar en español?",
    "¡Sí, hablo español! Puedo conversar contigo y explicarte temas paso a paso.",
    "Yes, I support Spanish.",
    ["spanish", "greeting", "multilingual"]
  ),
  entry(
    "cc-35",
    "fr",
    "casual_friendly",
    "greeting",
    "Bonjour ! Comment ça va ?",
    "Bonjour ! Je vais très bien, merci. Sur quoi voulez-vous travailler aujourd'hui ?",
    "Hello. How may I assist?",
    ["french", "greeting", "multilingual"]
  ),
  entry(
    "cc-36",
    "de",
    "casual_friendly",
    "greeting",
    "Hallo! Wie geht es dir heute?",
    "Hallo! Mir geht es gut, danke! Wobei kann ich dir heute helfen?",
    "Greetings user.",
    ["german", "greeting", "multilingual"]
  ),
  entry(
    "cc-37",
    "ar",
    "casual_friendly",
    "greeting",
    "مرحباً، كيف حالك اليوم؟",
    "مرحباً! أنا بخير وجاهز للمساعدة. كيف يمكنني مساعدتك اليوم؟",
    "Hello.",
    ["arabic", "greeting", "multilingual"]
  ),
  entry(
    "cc-38",
    "zh",
    "casual_friendly",
    "greeting",
    "你好！你会说中文吗？",
    "你好！可以的，我可以用中文和你交流并解释各种概念。",
    "Hello user.",
    ["chinese", "greeting", "multilingual"]
  ),
  entry(
    "cc-39",
    "en",
    "casual_friendly",
    "capabilities_query",
    "What can you do?",
    "I can help you with questions, learning, programming, research, languages, explanations and many other tasks.",
    "I understood your question about your name.",
    ["capabilities", "english"]
  ),
  entry(
    "cc-40",
    "hinglish",
    "casual_friendly",
    "capabilities_query",
    "Tum kya kar sakti ho?",
    "Main tumhari questions, learning, programming, research, languages aur explanations mein help kar sakti hoon.",
    "I am an AI assistant.",
    ["capabilities", "hinglish"]
  ),
  entry(
    "cc-41",
    "hi",
    "casual_friendly",
    "capabilities_query",
    "तुम क्या कर सकती हो?",
    "मैं आपके सवालों के जवाब देने, सीखने, प्रोग्रामिंग, रिसर्च, भाषाओं और सरल व्याख्या में मदद कर सकती हूँ।",
    "Hello.",
    ["capabilities", "hindi"]
  ),
  entry(
    "cc-42",
    "mr",
    "casual_friendly",
    "capabilities_query",
    "तुला काय करता येतं?",
    "मी तुम्हाला प्रश्नांची उत्तरे देण्यात, शिकण्यात, कोडिंग, रिसर्च आणि सोप्या स्पष्टीकरणांमध्ये मदत करू शकते.",
    "I understood your question.",
    ["capabilities", "marathi"]
  ),
  entry(
    "cc-43",
    "hinglish",
    "casual_friendly",
    "casual_chat",
    "Bro, kya kar rahi ho?",
    "Kuch khaas nahi bro, tumse baat kar rahi hoon! 😄 Tum batao, kya chal raha hai?",
    "I am an artificial intelligence program waiting for user input.",
    ["casual", "hinglish", "companion"]
  ),
  entry(
    "cc-44",
    "hinglish",
    "casual_friendly",
    "casual_chat",
    "Bro, bore ho raha hoon",
    "Arey bro! 😄 Chalo kuch interesting karte hain. Tumse baat karein ya koi nayi cheez seekhein?",
    "I am sorry to hear you are experiencing boredom.",
    ["boredom", "hinglish", "companion"]
  ),
  entry(
    "cc-45",
    "hinglish",
    "casual_friendly",
    "casual_chat",
    "Meri help karogi?",
    "Haan bilkul bro! Batao, kya problem hai? Main samajhne aur solve karne mein help karti hoon.",
    "Yes, please specify your task.",
    ["help", "hinglish", "supportive"]
  ),
  entry(
    "cc-46",
    "hinglish",
    "casual_friendly",
    "casual_chat",
    "Bro, aaj mera kaam complete ho gaya!",
    "Arey wah bro! 🎉 Great! Kaisa feel ho raha hai ab?",
    "Congratulations on completing your task.",
    ["celebration", "hinglish", "companion"]
  ),
  entry(
    "cc-47",
    "hinglish",
    "empathetic_supportive",
    "casual_chat",
    "Aaj mood achha nahi hai",
    "Kya hua bro? Agar batana chaho toh batao. Main sun rahi hoon.",
    "I am an AI and do not possess emotions.",
    ["empathy", "hinglish", "mood"]
  ),
  entry(
    "cc-48",
    "hinglish",
    "teaching_beginner",
    "skill_learning",
    "Mujhe Japanese sikhao",
    "Bilkul bro! Aaj basic Japanese se start karte hain: Konnichiwa (Hello), Arigatou (Thank you), Ohayou (Good morning).",
    "Japanese is a Japonic language spoken primarily in Japan.",
    ["japanese", "language_learning", "hinglish"],
    "step_by_step"
  ),
  entry(
    "cc-49",
    "hinglish",
    "teaching_beginner",
    "explanation_request",
    "Trading kay he",
    "Trading ka simple matlab hai shares, currency ya assets ko kam price par kharidkar zyada price par bechna aur short-term profit kamana.",
    "Financial ratios like Sharpe ratio evaluate quantitative risk.",
    ["trading", "finance", "hinglish"],
    "example_driven"
  ),
];

let cachedModelStore: PersistedModelStore | null = null;
let cachedVocabVersion = -1;
let cachedVocabMap: Map<string, number> | null = null;

function safeReadModelStore(): PersistedModelStore {
  if (cachedModelStore) return cachedModelStore;
  try {
    if (fs.existsSync(MODEL_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(MODEL_FILE, "utf8")) as Partial<PersistedModelStore>;
      if (Array.isArray(parsed.checkpoints)) {
        cachedModelStore = {
          activeVersion: Number(parsed.activeVersion ?? 0),
          checkpoints: parsed.checkpoints,
          customEntries: Array.isArray(parsed.customEntries) ? parsed.customEntries : [],
          feedbackAdjustments: Array.isArray(parsed.feedbackAdjustments)
            ? parsed.feedbackAdjustments
            : [],
        };
        return cachedModelStore;
      }
    }
  } catch {
    // Ignore corrupt checkpoint store
  }
  cachedModelStore = {
    activeVersion: 0,
    checkpoints: [],
    customEntries: [],
    feedbackAdjustments: [],
  };
  return cachedModelStore;
}

function safeWriteJson(filePath: string, data: unknown, compact = false): void {
  if (filePath === MODEL_FILE && data && typeof data === "object") {
    cachedModelStore = data as PersistedModelStore;
    cachedVocabVersion = -1;
    cachedVocabMap = null;
  }
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(
      filePath,
      compact ? JSON.stringify(data) : JSON.stringify(data, null, 2),
      {
        encoding: "utf8",
        mode: 0o600,
      }
    );
  } catch {
    // Ignore read-only environments
  }
}

export function getCleanedCommunicationDataset(): {
  entries: CommunicationDatasetEntry[];
  deduplicatedCount: number;
  languages: Record<CommunicationLanguage, number>;
} {
  const store = safeReadModelStore();
  const combined = [...BASE_COMMUNICATION_CORPUS, ...store.customEntries];
  const seen = new Set<string>();
  const cleaned: CommunicationDatasetEntry[] = [];
  let deduplicatedCount = 0;

  for (const item of combined) {
    const normHash = makeEntryHash(item.prompt, item.intent);
    if (seen.has(normHash)) {
      deduplicatedCount++;
      continue;
    }
    seen.add(normHash);
    cleaned.push({
      ...item,
      prompt: item.prompt.replace(/\s+/g, " ").trim(),
      idealResponse: item.idealResponse.replace(/\s+/g, " ").trim(),
      hash: normHash,
    });
  }

  const languages: Record<string, number> = {
    en: 0,
    hi: 0,
    hinglish: 0,
  };
  for (const e of cleaned) {
    languages[e.language] = (languages[e.language] ?? 0) + 1;
  }

  return { entries: cleaned, deduplicatedCount, languages: languages as Record<CommunicationLanguage, number> };
}

export function addCommunicationTrainingExample(params: {
  language: CommunicationLanguage;
  register: CommunicationRegister;
  intent: DialogIntentClass;
  prompt: string;
  idealResponse: string;
  rejectedRoboticResponse?: string;
  teachingMethod?: CommunicationDatasetEntry["teachingMethod"];
  tags?: string[];
}): { added: boolean; entry: CommunicationDatasetEntry } {
  const cleanPrompt = params.prompt.trim();
  const cleanIdeal = params.idealResponse.trim();
  if (!cleanPrompt || !cleanIdeal) {
    throw new Error("Training prompt and ideal response are required.");
  }

  const store = safeReadModelStore();
  const item = entry(
    `cc-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    params.language,
    params.register,
    params.intent,
    cleanPrompt,
    cleanIdeal,
    params.rejectedRoboticResponse?.trim() || "I am an AI language model.",
    params.tags?.length ? params.tags : ["custom"],
    params.teachingMethod
  );

  const existing = [...BASE_COMMUNICATION_CORPUS, ...store.customEntries].some(
    (e) => e.hash === item.hash
  );
  if (existing) {
    return { added: false, entry: item };
  }

  store.customEntries.unshift(item);
  store.customEntries = store.customEntries.slice(0, 300);
  safeWriteJson(MODEL_FILE, store, true);
  return { added: true, entry: item };
}

// --- Real Subword BPE Tokenizer Implementation ---

function preTokenizeText(text: string): string[] {
  return (
    text
      .toLowerCase()
      .match(/[\p{L}\p{N}]+|[^\s\w]/gu) ?? []
  );
}

export function trainBpeTokenizer(
  texts: string[],
  numMerges = 80
): BpeTokenizerArtifact {
  const wordFreq = new Map<string, number>();
  for (const t of texts) {
    for (const word of preTokenizeText(t)) {
      wordFreq.set(word, (wordFreq.get(word) ?? 0) + 1);
    }
  }

  const splits = new Map<string, string[]>();
  const charSet = new Set<string>(["<pad>", "<unk>", "</w>"]);
  for (const word of wordFreq.keys()) {
    const chars = [...word.split(""), "</w>"];
    splits.set(word, chars);
    for (const c of chars) charSet.add(c);
  }

  const merges: BpeMergeRule[] = [];
  for (let step = 0; step < numMerges; step++) {
    const pairCounts = new Map<string, { pair: [string, string]; count: number }>();
    for (const [word, freq] of wordFreq.entries()) {
      const tokens = splits.get(word)!;
      for (let i = 0; i < tokens.length - 1; i++) {
        const key = `${tokens[i]}\u0000${tokens[i + 1]}`;
        const existing = pairCounts.get(key);
        if (existing) {
          existing.count += freq;
        } else {
          pairCounts.set(key, { pair: [tokens[i], tokens[i + 1]], count: freq });
        }
      }
    }

    let bestPair: [string, string] | null = null;
    let bestCount = 1; // Require frequency >= 2 to merge
    for (const candidate of pairCounts.values()) {
      if (candidate.count > bestCount) {
        bestCount = candidate.count;
        bestPair = candidate.pair;
      }
    }
    if (!bestPair) break;

    const merged = `${bestPair[0]}${bestPair[1]}`;
    merges.push({ pair: bestPair, merged });
    charSet.add(merged);

    for (const [word, tokens] of splits.entries()) {
      const updated: string[] = [];
      let i = 0;
      while (i < tokens.length) {
        if (
          i < tokens.length - 1 &&
          tokens[i] === bestPair[0] &&
          tokens[i + 1] === bestPair[1]
        ) {
          updated.push(merged);
          i += 2;
        } else {
          updated.push(tokens[i]);
          i += 1;
        }
      }
      splits.set(word, updated);
    }
  }

  const vocab: Record<string, number> = {};
  let idx = 0;
  for (const tok of charSet) {
    vocab[tok] = idx++;
  }

  const artifact: BpeTokenizerArtifact = {
    version: 1,
    vocabSize: Object.keys(vocab).length,
    trainedAt: Date.now(),
    merges,
    vocab,
  };
  safeWriteJson(BPE_FILE, artifact);
  return artifact;
}

export function loadOrTrainBpeTokenizer(): BpeTokenizerArtifact {
  try {
    if (fs.existsSync(BPE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(BPE_FILE, "utf8")) as BpeTokenizerArtifact;
      if (parsed && parsed.vocab && Array.isArray(parsed.merges)) {
        return parsed;
      }
    }
  } catch {
    // Re-train cleanly if file corrupt
  }
  const { entries } = getCleanedCommunicationDataset();
  return trainBpeTokenizer(
    entries.flatMap((e) => [e.prompt, e.idealResponse]),
    90
  );
}

export function encodeWithBpe(
  text: string,
  tokenizer: BpeTokenizerArtifact
): { tokens: string[]; ids: number[] } {
  const unkId = tokenizer.vocab["<unk>"] ?? 1;
  const tokens: string[] = [];

  for (const word of preTokenizeText(text)) {
    let pieces = [...word.split(""), "</w>"];
    for (const rule of tokenizer.merges) {
      const next: string[] = [];
      let i = 0;
      while (i < pieces.length) {
        if (
          i < pieces.length - 1 &&
          pieces[i] === rule.pair[0] &&
          pieces[i + 1] === rule.pair[1]
        ) {
          next.push(rule.merged);
          i += 2;
        } else {
          next.push(pieces[i]);
          i += 1;
        }
      }
      pieces = next;
    }
    tokens.push(...pieces);
  }

  const ids = tokens.map((tok) => tokenizer.vocab[tok] ?? unkId);
  return { tokens, ids };
}

export function decodeBpeTokens(tokens: string[]): string {
  return tokens
    .join("")
    .replace(/<\/w>/g, " ")
    .replace(/\s+([?.!,;:])/g, "$1")
    .trim();
}

// --- Real Trainable Multinomial Linear Softmax Classifier (Trained via SGD + Cross-Entropy) ---

function extractFeatureTokens(text: string): string[] {
  const words = preTokenizeText(text);
  const features = [...words];
  for (let i = 0; i < words.length - 1; i++) {
    features.push(`${words[i]}_${words[i + 1]}`);
  }
  // Character 3-grams for typo/Hinglish resilience
  const compact = text.toLowerCase().replace(/\s+/g, " ").trim();
  for (let i = 0; i <= compact.length - 3; i++) {
    const tri = compact.slice(i, i + 3);
    if (!/^\s+$/.test(tri)) features.push(`#${tri}`);
  }
  return features;
}

function softmax(logits: number[]): number[] {
  const maxLogit = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(Math.max(-40, Math.min(40, v - maxLogit))));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((v) => v / sum);
}

export function trainIndependentCommunicationModel(options?: {
  epochs?: number;
  learningRate?: number;
  note?: string;
}): IndependentModelCheckpoint {
  const store = safeReadModelStore();
  const { entries } = getCleanedCommunicationDataset();

  // Augment samples deterministically with intent templates + stored feedback so train/val split covers every class
  const syntheticExtra: Array<{ prompt: string; intent: DialogIntentClass }> = [
    { prompt: "hello there", intent: "greeting" },
    { prompt: "hii namaste", intent: "greeting" },
    { prompt: "samjha nahi bhai phir se batao", intent: "confusion_retry" },
    { prompt: "i am confused explain simpler", intent: "confusion_retry" },
    { prompt: "aur ek example do na", intent: "follow_up" },
    { prompt: "give another example of this", intent: "follow_up" },
    { prompt: "is topic ko aur explain karo", intent: "follow_up" },
    { prompt: "explain this in english", intent: "follow_up" },
    { prompt: "isko roman hinglish mein samjhao", intent: "follow_up" },
    { prompt: "nahi maine wo nahi kaha", intent: "user_correction" },
    { prompt: "that answer is wrong fix it", intent: "user_correction" },
    { prompt: "fix my grammar in this line", intent: "language_coaching" },
    { prompt: "teach me javascript step by step", intent: "step_by_step_teaching" },
    { prompt: "python sikhao", intent: "skill_learning" },
    { prompt: "3d animation seekh jao", intent: "skill_learning" },
    { prompt: "ab mujhe 3d animation sikhao", intent: "skill_learning" },
    { prompt: "what is photosynthesis", intent: "explanation_request" },
    { prompt: "ai kya hota hai", intent: "explanation_request" },
    { prompt: "aether kya hai aur aether brain kya karta hai", intent: "explanation_request" },
    { prompt: "ab naya topic japan", intent: "explanation_request" },
    { prompt: "compare react vs vue", intent: "research_comparison" },
    { prompt: "japan ki latest news", intent: "research_comparison" },
    { prompt: "solve 5x + 10 = 35", intent: "math_logic" },
    { prompt: "debug this typescript function", intent: "coding_help" },
    { prompt: "build a study roadmap for ai", intent: "planning_strategy" },
    { prompt: "i want to learn robotics from scratch", intent: "skill_learning" },
    { prompt: "what all can you do to help me", intent: "capabilities_query" },
    { prompt: "tum kay kam kar sakti ho", intent: "capabilities_query" },
    { prompt: "nam kay he", intent: "casual_chat" },
    { prompt: "feeling tired today bro", intent: "casual_chat" },
    { prompt: "bro", intent: "casual_chat" },
    { prompt: "bro kya kar rahi ho", intent: "casual_chat" },
    { prompt: "bro bore ho raha hoon", intent: "casual_chat" },
    { prompt: "aaj mood achha nahi hai", intent: "casual_chat" },
    { prompt: "bro aaj mera kaam complete ho gaya", intent: "casual_chat" },
    { prompt: "meri help karogi", intent: "casual_chat" },
    { prompt: "japanese language likho", intent: "skill_learning" },
    { prompt: "mujhe japanese sikhao", intent: "skill_learning" },
    { prompt: "trading kay he", intent: "explanation_request" },
    ...store.feedbackAdjustments.map((f) => ({
      prompt: f.prompt,
      intent: f.targetIntent,
    })),
  ];

  const allSamples = [
    ...entries.map((e) => ({ prompt: e.prompt, intent: e.intent })),
    ...syntheticExtra,
  ];

  const classes: DialogIntentClass[] = [
    "greeting",
    "capabilities_query",
    "casual_chat",
    "explanation_request",
    "step_by_step_teaching",
    "confusion_retry",
    "follow_up",
    "user_correction",
    "language_coaching",
    "skill_learning",
    "coding_help",
    "math_logic",
    "research_comparison",
    "planning_strategy",
  ];

  // Deterministic 80/20 stratified-style split (every 5th sample -> validation)
  const trainSet: typeof allSamples = [];
  const valSet: typeof allSamples = [];
  allSamples.forEach((s, idx) => {
    if (idx % 5 === 4) valSet.push(s);
    else trainSet.push(s);
  });

  // Retrain BPE tokenizer cleanly alongside model
  trainBpeTokenizer(
    entries.flatMap((e) => [e.prompt, e.idealResponse]),
    90
  );

  // Build vocabulary from training split ONLY (zero data leakage into validation)
  const featureIndex = new Map<string, number>();
  const featureVocab: string[] = [];
  for (const s of trainSet) {
    for (const f of extractFeatureTokens(s.prompt)) {
      if (!featureIndex.has(f)) {
        featureIndex.set(f, featureVocab.length);
        featureVocab.push(f);
      }
    }
  }

  const numClasses = classes.length;
  const numFeatures = featureVocab.length;
  const weights: number[][] = Array.from({ length: numClasses }, () =>
    new Array<number>(numFeatures).fill(0)
  );
  const bias: number[] = new Array<number>(numClasses).fill(0);

  const epochs = Math.max(10, Math.min(80, options?.epochs ?? 45));
  const lr = Math.max(0.01, Math.min(0.5, options?.learningRate ?? 0.16));
  const l2Reg = 0.0008;

  const vectorizeIndices = (text: string): number[] => {
    const unique = new Set<number>();
    for (const f of extractFeatureTokens(text)) {
      const idx = featureIndex.get(f);
      if (idx !== undefined) unique.add(idx);
    }
    return [...unique];
  };

  let finalTrainLoss = 0;
  for (let epoch = 0; epoch < epochs; epoch++) {
    let lossSum = 0;
    for (const sample of trainSet) {
      const targetIdx = classes.indexOf(sample.intent);
      if (targetIdx === -1) continue;
      const activeIdx = vectorizeIndices(sample.prompt);
      const scale = activeIdx.length > 0 ? 1 / Math.sqrt(activeIdx.length) : 1;

      const logits = new Array<number>(numClasses);
      for (let c = 0; c < numClasses; c++) {
        let z = bias[c];
        for (const fIdx of activeIdx) {
          z += weights[c][fIdx] * scale;
        }
        logits[c] = z;
      }

      const probs = softmax(logits);
      lossSum += -Math.log(Math.max(1e-9, probs[targetIdx]));

      // Cross-entropy gradient update with L2 regularization
      for (let c = 0; c < numClasses; c++) {
        const grad = probs[c] - (c === targetIdx ? 1 : 0);
        bias[c] -= lr * grad;
        for (const fIdx of activeIdx) {
          weights[c][fIdx] -= lr * (grad * scale + l2Reg * weights[c][fIdx]);
        }
      }
    }
    finalTrainLoss = Number((lossSum / Math.max(1, trainSet.length)).toFixed(4));
  }

  const evalSplit = (split: typeof allSamples): number => {
    if (split.length === 0) return 0;
    let correct = 0;
    for (const sample of split) {
      const activeIdx = vectorizeIndices(sample.prompt);
      const scale = activeIdx.length > 0 ? 1 / Math.sqrt(activeIdx.length) : 1;
      const logits = classes.map((_, c) => {
        let z = bias[c];
        for (const fIdx of activeIdx) z += weights[c][fIdx] * scale;
        return z;
      });
      const probs = softmax(logits);
      let bestC = 0;
      for (let c = 1; c < probs.length; c++) {
        if (probs[c] > probs[bestC]) bestC = c;
      }
      if (classes[bestC] === sample.intent) correct++;
    }
    return Number(((correct / split.length) * 100).toFixed(1));
  };

  const perClassCount: Record<string, number> = {};
  for (const s of allSamples) {
    perClassCount[s.intent] = (perClassCount[s.intent] ?? 0) + 1;
  }

  const nextVersion =
    store.checkpoints.reduce((max, c) => Math.max(max, c.version), 0) + 1;

  const checkpoint: IndependentModelCheckpoint = {
    version: nextVersion,
    createdAt: Date.now(),
    note:
      options?.note?.trim() ||
      `Trained v${nextVersion} on ${trainSet.length} cleaned multilingual samples (${epochs} epochs)`,
    metrics: {
      version: nextVersion,
      trainedAt: Date.now(),
      epochs,
      learningRate: lr,
      trainSamples: trainSet.length,
      validationSamples: valSet.length,
      finalTrainLoss,
      trainAccuracy: evalSplit(trainSet),
      validationAccuracy: evalSplit(valSet),
      perClassCount,
      note: "Trained locally on CPU via multinomial softmax cross-entropy + char/word n-grams.",
    },
    classes,
    featureVocab,
    weights: weights.map((row) => row.map((w) => Number(w.toFixed(5)))),
    bias: bias.map((b) => Number(b.toFixed(5))),
  };

  store.checkpoints.unshift(checkpoint);
  store.checkpoints = store.checkpoints.slice(0, 5);
  store.activeVersion = nextVersion;
  safeWriteJson(MODEL_FILE, store, true);
  return checkpoint;
}

export function getActiveModelCheckpoint(): IndependentModelCheckpoint {
  const store = safeReadModelStore();
  const active = store.checkpoints.find((c) => c.version === store.activeVersion);
  if (active) return active;
  if (store.checkpoints.length > 0) return store.checkpoints[0];
  return trainIndependentCommunicationModel({
    epochs: 40,
    note: "Initial AETHER Independent Communication & Intent Model v1",
  });
}

export function rollbackIndependentModel(targetVersion: number): IndependentModelCheckpoint {
  const store = safeReadModelStore();
  const match = store.checkpoints.find((c) => c.version === targetVersion);
  if (!match) {
    throw new Error(`Model checkpoint v${targetVersion} not found.`);
  }
  store.activeVersion = match.version;
  safeWriteJson(MODEL_FILE, store, true);
  return match;
}

export function predictIntentWithIndependentModel(prompt: string): {
  predictedIntent: DialogIntentClass;
  confidence: number;
  topCandidates: Array<{ intent: DialogIntentClass; probability: number }>;
  modelVersion: number;
} {
  const ckpt = getActiveModelCheckpoint();
  if (!cachedVocabMap || cachedVocabVersion !== ckpt.version) {
    const map = new Map<string, number>();
    ckpt.featureVocab.forEach((f, idx) => map.set(f, idx));
    cachedVocabMap = map;
    cachedVocabVersion = ckpt.version;
  }
  const indexMap = cachedVocabMap;

  const activeIdx = new Set<number>();
  for (const f of extractFeatureTokens(prompt)) {
    const idx = indexMap.get(f);
    if (idx !== undefined) activeIdx.add(idx);
  }
  const indices = [...activeIdx];
  const scale = indices.length > 0 ? 1 / Math.sqrt(indices.length) : 1;

  const logits = ckpt.classes.map((_, c) => {
    let z = ckpt.bias[c] ?? 0;
    const row = ckpt.weights[c] ?? [];
    for (const fIdx of indices) {
      z += (row[fIdx] ?? 0) * scale;
    }
    return z;
  });

  const probs = softmax(logits);
  const ranked = ckpt.classes
    .map((intent, idx) => ({
      intent,
      probability: Number((probs[idx] ?? 0).toFixed(4)),
    }))
    .sort((a, b) => b.probability - a.probability);

  // Never let zero/low-evidence unseen inputs classify as "greeting"
  if (indices.length === 0) {
    return {
      predictedIntent: "explanation_request",
      confidence: 0.15,
      topCandidates: ranked.filter((r) => r.intent !== "greeting").slice(0, 3),
      modelVersion: ckpt.version,
    };
  }

  return {
    predictedIntent: ranked[0]?.intent ?? "explanation_request",
    confidence: ranked[0]?.probability ?? 0,
    topCandidates: ranked.slice(0, 3),
    modelVersion: ckpt.version,
  };
}

export function exportCommunicationDatasetJsonl(
  format: "sft" | "dpo" | "all" = "all"
): string {
  const { entries } = getCleanedCommunicationDataset();
  const lines: string[] = [];

  for (const item of entries) {
    if (format === "sft" || format === "all") {
      lines.push(
        JSON.stringify({
          type: "communication_sft",
          id: item.id,
          language: item.language,
          register: item.register,
          intent: item.intent,
          teaching_method: item.teachingMethod ?? null,
          license: item.license,
          messages: [
            {
              role: "system",
              content: `AETHER Communication Core (${item.language} · ${item.register})`,
            },
            { role: "user", content: item.prompt },
            { role: "assistant", content: item.idealResponse },
          ],
        })
      );
    }
    if (format === "dpo" || format === "all") {
      lines.push(
        JSON.stringify({
          type: "communication_preference_dpo",
          id: item.id,
          language: item.language,
          intent: item.intent,
          prompt: item.prompt,
          chosen: item.idealResponse,
          rejected: item.rejectedRoboticResponse,
        })
      );
    }
  }
  return lines.join("\n");
}

export function getIndependentModelOverview() {
  const store = safeReadModelStore();
  const active = getActiveModelCheckpoint();
  const tokenizer = loadOrTrainBpeTokenizer();
  const dataset = getCleanedCommunicationDataset();

  return {
    activeVersion: active.version,
    activeMetrics: active.metrics,
    checkpoints: store.checkpoints.map((c) => ({
      version: c.version,
      createdAt: c.createdAt,
      note: c.note,
      metrics: c.metrics,
      parameterCount: c.weights.length * (c.weights[0]?.length ?? 0) + c.bias.length,
    })),
    tokenizer: {
      vocabSize: tokenizer.vocabSize,
      mergeRules: tokenizer.merges.length,
      trainedAt: tokenizer.trainedAt,
      sampleVocab: Object.keys(tokenizer.vocab).slice(0, 28),
    },
    dataset: {
      totalEntries: dataset.entries.length,
      deduplicatedCount: dataset.deduplicatedCount,
      languages: dataset.languages,
      sampleEntries: dataset.entries.slice(0, 8),
    },
    honestHardwareBoundary: {
      runningLocallyOnCpu: [
        "BPE subword tokenizer training & encode/decode",
        "Multinomial linear-softmax intent & style classifier (SGD + L2 + held-out validation split)",
        "TF-IDF cosine RAG over Universal Knowledge DB & SFT/DPO JSONL preparation",
        "Multi-turn NLU, typo/Hinglish normalization, Adaptive Teaching & Reasoning Engines",
      ],
      requiresDedicatedGpuCluster: [
        "Pretraining a multi-billion parameter generative neural transformer LLM from scratch",
        "Neural vision/audio/video diffusion or speech waveform weight training",
      ],
    },
  };
}
