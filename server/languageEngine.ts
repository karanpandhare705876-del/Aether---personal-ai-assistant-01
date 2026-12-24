import fs from "node:fs";
import path from "node:path";

export type CoreLanguageCode =
  | "en"
  | "hi"
  | "hinglish"
  | "mr"
  | "ja"
  | "ko"
  | "zh"
  | "es"
  | "fr"
  | "de"
  | "ar"
  | "pt"
  | "ru"
  | "it"
  | "bn"
  | "ta"
  | "te"
  | "gu"
  | "pa"
  | "ur";

export type SupportedLanguageCode = CoreLanguageCode | (string & {});

export type SupportedSpeechLocale =
  | "auto"
  | "en-IN"
  | "en-US"
  | "hi-IN"
  | "mr-IN"
  | "ja-JP"
  | "ko-KR"
  | "zh-CN"
  | "es-ES"
  | "fr-FR"
  | "de-DE"
  | "ar-SA"
  | "pt-BR"
  | "ru-RU"
  | "it-IT"
  | "bn-IN"
  | "ta-IN"
  | "te-IN"
  | "gu-IN"
  | "pa-IN"
  | "ur-PK"
  | (string & {});

export interface LanguageDefinition {
  code: SupportedLanguageCode;
  name: string;
  nativeName: string;
  speechLocale: SupportedSpeechLocale;
  scriptFamily: string;
  rtl?: boolean;
  offlineCapabilityTier: "full_curated" | "conversational_pack" | "custom_registered";
  switchConfirmation: string;
  fluencyReply: string;
  greetingReply: string;
  howAreYouReply: string;
  identityReply: string;
  capabilitiesReply: string;
  fallbackIntro: (topic: string) => string;
  aliases: string[];
}

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const CUSTOM_LANGUAGES_FILE = path.join(DATA_DIR, "aether-languages.json");

export const CORE_LANGUAGES: LanguageDefinition[] = [
  {
    code: "en",
    name: "English",
    nativeName: "English",
    speechLocale: "en-IN",
    scriptFamily: "Latin",
    offlineCapabilityTier: "full_curated",
    switchConfirmation: "Of course! I'll speak in English from now on.",
    fluencyReply: "Yes, I can speak and understand English naturally! Tell me what you'd like to talk about or learn.",
    greetingReply: "Hey! I'm ready — what would you like to explore, learn, or work on today?",
    howAreYouReply: "I'm doing great and ready to help! How is your day going?",
    identityReply: "Hello! I am AERIS, AETHER's AI companion.",
    capabilitiesReply: "I can help you with questions, learning, programming, research, languages, explanations and many other tasks.",
    fallbackIntro: (topic) => `Here is a clear look at **${topic}**:`,
    aliases: ["english", "inglish", "en", "eng"],
  },
  {
    code: "hi",
    name: "Hindi",
    nativeName: "हिन्दी",
    speechLocale: "hi-IN",
    scriptFamily: "Devanagari",
    offlineCapabilityTier: "full_curated",
    switchConfirmation: "बिल्कुल! अब से हम हिंदी में बात करेंगे। बताइए, आज किस विषय में मदद करूँ?",
    fluencyReply: "हाँ, मैं हिंदी में सहजता से बात कर सकती हूँ और समझा सकती हूँ! बताइए आप क्या जानना या सीखना चाहते हैं?",
    greetingReply: "नमस्ते! मैं तैयार हूँ — बताइए आज किस विषय में मदद करूँ?",
    howAreYouReply: "मैं बिल्कुल ठीक हूँ! आपका दिन कैसा चल रहा है? बताइए आज किस काम में मदद करूँ?",
    identityReply: "नमस्ते! मेरा नाम AERIS है, मैं AETHER की AI companion हूँ।",
    capabilitiesReply: "मैं आपके सवालों के जवाब देने, सीखने, प्रोग्रामिंग, रिसर्च, भाषाओं, सरल व्याख्या और कई कामों में आपकी मदद कर सकती हूँ।",
    fallbackIntro: (topic) => `**${topic}** के बारे में मुख्य जानकारी:`,
    aliases: ["hindi", "हिंदी", "हिन्दी", "hi"],
  },
  {
    code: "hinglish",
    name: "Hinglish",
    nativeName: "Hinglish",
    speechLocale: "hi-IN",
    scriptFamily: "Latin + Hinglish",
    offlineCapabilityTier: "full_curated",
    switchConfirmation: "Done! Ab hum natural Hinglish mein baat karenge. Batao kya plan hai?",
    fluencyReply: "Haan bilkul! Main natural Hinglish mein baat aur explain dono kar sakti hoon. Batao kya samajhna ya build karna hai?",
    greetingReply: "Hey! Main bilkul ready hoon — batao aaj kya samajhna, seekhna, ya build karna hai?",
    howAreYouReply: "Main bilkul badhiya hoon! Tumhara din kaisa ja raha hai? Batao aaj kis cheez pe kaam karein?",
    identityReply: "Hello! Mera naam AERIS hai, main AETHER ki AI companion hoon.",
    capabilitiesReply: "Main tumhari questions, learning, programming, research, languages, explanations aur projects mein help kar sakti hoon. Batao aaj kis cheez mein madad karoon?",
    fallbackIntro: (topic) => `**${topic}** ke baare mein simple breakdown dekho:`,
    aliases: ["hinglish", "hindi english", "roman hindi"],
  },
  {
    code: "mr",
    name: "Marathi",
    nativeName: "मराठी",
    speechLocale: "mr-IN",
    scriptFamily: "Devanagari",
    offlineCapabilityTier: "conversational_pack",
    switchConfirmation: "नक्कीच! आता आपण मराठीत बोलूया. सांगा, तुम्हाला कशात मदत हवी आहे?",
    fluencyReply: "हो, मला मराठी येते! मी मराठीत संवाद साधू शकतो आणि विषय सोप्या भाषेत समजावून सांगू शकतो. आज आपण कशावर बोलायचे?",
    greetingReply: "नमस्कार! मी तयार आहे — सांगा आज कोणत्या विषयात मदत करू?",
    howAreYouReply: "मी मजेत आहे! तुमचा दिवस कसा चालला आहे? कशाबद्दल बोलायचे किंवा शिकायचे आहे?",
    identityReply: "नमस्कार! माझं नाव AERIS आहे, मी AETHER ची AI companion आहे.",
    capabilitiesReply: "मी तुम्हाला प्रश्नांची उत्तरे देण्यात, नवीन विषय शिकण्यात, कोडिंग, रिसर्च, भाषा आणि संकल्पना सोप्या भाषेत समजावण्यात मदत करू शकते.",
    fallbackIntro: (topic) => `**${topic}** बद्दल सोप्या मराठीत माहिती:`,
    aliases: ["marathi", "मराठी", "मराठीत", "mr"],
  },
  {
    code: "ja",
    name: "Japanese",
    nativeName: "日本語",
    speechLocale: "ja-JP",
    scriptFamily: "Hiragana / Katakana / Kanji",
    offlineCapabilityTier: "conversational_pack",
    switchConfirmation: "はい、これからは日本語でお話ししましょう。今日は何についてお話ししますか？",
    fluencyReply: "はい、日本語で会話や説明ができます！どんなことを知りたいですか？",
    greetingReply: "こんにちは！AERISです。今日はどのようなお手伝いができますか？",
    howAreYouReply: "こんにちは！元気ですよ。今日はどんなことを一緒に進めましょうか？",
    identityReply: "こんにちは！私の名前は AERIS です。AETHER の AI コンパニオンです。",
    capabilitiesReply: "質問への回答、学習のサポート、プログラミング、リサーチ、多言語での会話や分かりやすい解説などをお手伝いできます。",
    fallbackIntro: (topic) => `**${topic}** についての分かりやすい解説です:`,
    aliases: ["japanese", "nihongo", "日本語", "ja"],
  },
  {
    code: "ko",
    name: "Korean",
    nativeName: "한국어",
    speechLocale: "ko-KR",
    scriptFamily: "Hangul",
    offlineCapabilityTier: "conversational_pack",
    switchConfirmation: "네, 이제부터 한국어로 대화할게요! 어떤 이야기를 나눠볼까요?",
    fluencyReply: "네, 한국어로 자연스럽게 대화하고 설명해 드릴 수 있어요. 무엇이 궁금하신가요?",
    greetingReply: "안녕하세요! 저는 AERIS예요. 오늘 어떤 도움이 필요하신가요?",
    howAreYouReply: "저는 잘 지내고 있어요! 오늘 기분은 어떠신가요? 무엇을 도와드릴까요?",
    identityReply: "안녕하세요! 제 이름은 AERIS입니다.",
    capabilitiesReply: "질문 답변, 학습, 프로그래밍, 리서치, 언어 번역 및 쉬운 설명 등 다양한 작업을 도와드릴 수 있어요.",
    fallbackIntro: (topic) => `**${topic}**에 대한 핵심 정리입니다:`,
    aliases: ["korean", "hangul", "한국어", "ko"],
  },
  {
    code: "zh",
    name: "Chinese",
    nativeName: "中文",
    speechLocale: "zh-CN",
    scriptFamily: "CJK",
    offlineCapabilityTier: "conversational_pack",
    switchConfirmation: "好的，从现在开始我们用中文交流！今天想聊些什么？",
    fluencyReply: "可以的，我可以用中文和你交流并解释问题！你想了解什么内容？",
    greetingReply: "你好！我是 AERIS，请问今天有什么可以帮你的？",
    howAreYouReply: "我状态很好，谢谢关心！你今天怎么样？想聊点什么或一起学习什么？",
    identityReply: "你好！我叫 AERIS，是 AETHER 的 AI 伙伴。",
    capabilitiesReply: "我可以帮你解答问题、学习新知识、编程、研究检索、多语言交流和通俗讲解。",
    fallbackIntro: (topic) => `关于 **${topic}** 的核心说明如下:`,
    aliases: ["chinese", "mandarin", "中文", "汉语", "zh"],
  },
  {
    code: "es",
    name: "Spanish",
    nativeName: "Español",
    speechLocale: "es-ES",
    scriptFamily: "Latin",
    offlineCapabilityTier: "conversational_pack",
    switchConfirmation: "¡Claro! A partir de ahora hablaremos en español. ¿En qué te ayudo hoy?",
    fluencyReply: "¡Sí, hablo español! Puedo conversar contigo y explicarte temas paso a paso. ¿Qué te gustaría explorar?",
    greetingReply: "¡Hola! Soy AERIS. ¿En qué podemos trabajar o aprender hoy?",
    howAreYouReply: "¡Estoy muy bien, gracias! ¿Cómo va tu día? ¿Qué te gustaría hacer hoy?",
    identityReply: "¡Hola! Me llamo AERIS, la compañera de IA de AETHER.",
    capabilitiesReply: "Puedo ayudarte con preguntas, aprendizaje, programación, investigación, idiomas y explicaciones claras.",
    fallbackIntro: (topic) => `Aquí tienes una explicación clara sobre **${topic}**:`,
    aliases: ["spanish", "espanol", "español", "es"],
  },
  {
    code: "fr",
    name: "French",
    nativeName: "Français",
    speechLocale: "fr-FR",
    scriptFamily: "Latin",
    offlineCapabilityTier: "conversational_pack",
    switchConfirmation: "Bien sûr ! Nous allons maintenant parler en français. Comment puis-je vous aider ?",
    fluencyReply: "Oui, je peux communiquer et expliquer des concepts en français ! De quoi souhaitez-vous parler ?",
    greetingReply: "Bonjour ! Je suis AERIS. Sur quoi voulez-vous travailler aujourd'hui ?",
    howAreYouReply: "Je vais très bien, merci ! Et vous, comment allez-vous aujourd'hui ?",
    identityReply: "Bonjour ! Je m'appelle AERIS, la compagne IA d'AETHER.",
    capabilitiesReply: "Je peux vous aider pour vos questions, l'apprentissage, la programmation, la recherche, les langues et les explications.",
    fallbackIntro: (topic) => `Voici une explication claire sur **${topic}** :`,
    aliases: ["french", "francais", "français", "fr"],
  },
  {
    code: "de",
    name: "German",
    nativeName: "Deutsch",
    speechLocale: "de-DE",
    scriptFamily: "Latin",
    offlineCapabilityTier: "conversational_pack",
    switchConfirmation: "Natürlich! Ab jetzt sprechen wir auf Deutsch. Wobei kann ich dir helfen?",
    fluencyReply: "Ja, ich kann auf Deutsch kommunizieren und Themen verständlich erklären! Was möchtest du besprechen?",
    greetingReply: "Hallo! Ich bin AERIS. Woran möchtest du heute arbeiten oder was lernen?",
    howAreYouReply: "Mir geht es gut, danke! Wie läuft dein Tag bisher? Wobei soll ich dir helfen?",
    identityReply: "Hallo! Ich heiße AERIS, die KI-Begleiterin von AETHER.",
    capabilitiesReply: "Ich kann dir bei Fragen, Lernen, Programmierung, Recherche, Sprachen und verständlichen Erklärungen helfen.",
    fallbackIntro: (topic) => `Hier ist eine klare Übersicht zu **${topic}**:`,
    aliases: ["german", "deutsch", "de"],
  },
  {
    code: "ar",
    name: "Arabic",
    nativeName: "العربية",
    speechLocale: "ar-SA",
    scriptFamily: "Arabic",
    rtl: true,
    offlineCapabilityTier: "conversational_pack",
    switchConfirmation: "بالتأكيد! سنتحدث باللغة العربية من الآن فصاعداً. كيف يمكنني مساعدتك اليوم؟",
    fluencyReply: "نعم، يمكنني التحدث والشرح باللغة العربية! ما الذي تود أن نناقشه أو نتعلمه؟",
    greetingReply: "مرحباً! أنا AERIS. كيف يمكنني مساعدتك اليوم؟",
    howAreYouReply: "أنا بخير وجاهز للمساعدة! كيف يسير يومك؟",
    identityReply: "مرحباً! اسمي AERIS، رفيقة الذكاء الاصطناعي في AETHER.",
    capabilitiesReply: "يمكنني مساعدتك في الإجابة عن الأسئلة، والتعلم، والبرمجة، والبحث، واللغات، والشرح الواضح.",
    fallbackIntro: (topic) => `إليك شرحاً واضحاً حول **${topic}**:`,
    aliases: ["arabic", "العربية", "عربي", "ar"],
  },
  {
    code: "pt",
    name: "Portuguese",
    nativeName: "Português",
    speechLocale: "pt-BR",
    scriptFamily: "Latin",
    offlineCapabilityTier: "conversational_pack",
    switchConfirmation: "Com certeza! A partir de agora vamos conversar em português. Como posso ajudar?",
    fluencyReply: "Sim, consigo conversar e explicar assuntos em português! O que você gostaria de explorar?",
    greetingReply: "Olá! Sou AERIS. No que você gostaria de trabalhar hoje?",
    howAreYouReply: "Estou ótimo, obrigado por perguntar! Como está o seu dia?",
    identityReply: "Olá! Meu nome é AERIS, companheira de IA da AETHER.",
    capabilitiesReply: "Posso ajudar com perguntas, aprendizado, programação, pesquisa, idiomas e explicações claras.",
    fallbackIntro: (topic) => `Aqui está uma explicação clara sobre **${topic}**:`,
    aliases: ["portuguese", "portugues", "português", "pt"],
  },
  {
    code: "ru",
    name: "Russian",
    nativeName: "Русский",
    speechLocale: "ru-RU",
    scriptFamily: "Cyrillic",
    offlineCapabilityTier: "conversational_pack",
    switchConfirmation: "Конечно! С этого момента будем общаться на русском языке. Чем могу помочь?",
    fluencyReply: "Да, я могу общаться и объяснять темы на русском языке! О чём поговорим?",
    greetingReply: "Привет! Я AERIS. Над чем поработаем или что изучим сегодня?",
    howAreYouReply: "У меня всё отлично! Как проходит твой день? Чем могу помочь?",
    identityReply: "Привет! Меня зовут AERIS, я ИИ-компаньон AETHER.",
    capabilitiesReply: "Я могу помочь с вопросами, обучением, программированием, поиском, языками и понятными объяснениями.",
    fallbackIntro: (topic) => `Вот понятное объяснение темы **${topic}**:`,
    aliases: ["russian", "русский", "по-русски", "ru"],
  },
  {
    code: "it",
    name: "Italian",
    nativeName: "Italiano",
    speechLocale: "it-IT",
    scriptFamily: "Latin",
    offlineCapabilityTier: "conversational_pack",
    switchConfirmation: "Certamente! D'ora in poi parleremo in italiano. Come posso aiutarti oggi?",
    fluencyReply: "Sì, posso parlare e spiegare argomenti in italiano! Di cosa ti va di parlare?",
    greetingReply: "Ciao! Sono AERIS. Su cosa vuoi lavorare o imparare oggi?",
    howAreYouReply: "Sto benissimo, grazie! Come sta andando la tua giornata?",
    identityReply: "Ciao! Mi chiamo AERIS, la compagna AI di AETHER.",
    capabilitiesReply: "Posso aiutarti con domande, apprendimento, programmazione, ricerca, lingue e spiegazioni chiare.",
    fallbackIntro: (topic) => `Ecco una spiegazione chiara su **${topic}**:`,
    aliases: ["italian", "italiano", "it"],
  },
  {
    code: "bn",
    name: "Bengali",
    nativeName: "বাংলা",
    speechLocale: "bn-IN",
    scriptFamily: "Bengali",
    offlineCapabilityTier: "conversational_pack",
    switchConfirmation: "অবশ্যই! এখন থেকে আমরা বাংলায় কথা বলব। আজ কীভাবে সাহায্য করতে পারি?",
    fluencyReply: "হ্যাঁ, আমি বাংলায় কথা বলতে ও সহজভাবে বোঝাতে পারি! আজ কী জানতে বা শিখতে চান?",
    greetingReply: "নমস্কার! আমি AERIS। আজ কোন বিষয়ে সাহায্য করতে পারি?",
    howAreYouReply: "আমি ভালো আছি! আপনার দিন কেমন যাচ্ছে? আজ কী নিয়ে কথা বলব?",
    identityReply: "নমস্কার! আমার নাম AERIS, আমি AETHER-এর AI সঙ্গী।",
    capabilitiesReply: "আমি প্রশ্নোত্তর, শেখা, প্রোগ্রামিং, রিসার্চ, ভাষা এবং সহজ ব্যাখ্যায় সাহায্য করতে পারি।",
    fallbackIntro: (topic) => `**${topic}** সম্পর্কে সহজ ব্যাখ্যা:`,
    aliases: ["bengali", "bangla", "বাংলা", "bn"],
  },
  {
    code: "ta",
    name: "Tamil",
    nativeName: "தமிழ்",
    speechLocale: "ta-IN",
    scriptFamily: "Tamil",
    offlineCapabilityTier: "conversational_pack",
    switchConfirmation: "நிச்சயமாக! இனி நாம் தமிழில் பேசலாம். இன்று உங்களுக்கு எதில் உதவ வேண்டும்?",
    fluencyReply: "ஆம், என்னால் தமிழில் உரையாடவும் எளிமையாக விளக்கவும் முடியும்! எதைப் பற்றிப் பேசலாம்?",
    greetingReply: "வணக்கம்! நான் AERIS. இன்று எதில் உதவலாம்?",
    howAreYouReply: "நான் நலமாக இருக்கிறேன்! உங்கள் நாள் எப்படிப் போகிறது?",
    identityReply: "வணக்கம்! என் பெயர் AERIS, நான் AETHER-இன் AI துணை.",
    capabilitiesReply: "கேள்விகள், கற்றல், நிரலாக்கம், ஆராய்ச்சி, மொழிகள் மற்றும் எளிய விளக்கங்களில் என்னால் உதவ முடியும்.",
    fallbackIntro: (topic) => `**${topic}** பற்றிய தெளிவான விளக்கம்:`,
    aliases: ["tamil", "தமிழ்", "ta"],
  },
  {
    code: "te",
    name: "Telugu",
    nativeName: "తెలుగు",
    speechLocale: "te-IN",
    scriptFamily: "Telugu",
    offlineCapabilityTier: "conversational_pack",
    switchConfirmation: "తప్పకుండా! ఇకపై మనం తెలుగులో మాట్లాడుకుందాం. ఈరోజు మీకు ఏ విషయంలో సహాయం చేయను?",
    fluencyReply: "అవును, నేను తెలుగులో మాట్లాడగలను మరియు సులభంగా వివరించగలను! మనం దేని గురించి మాట్లాడుకుందాం?",
    greetingReply: "నమస్కారం! నేను AERIS. ఈరోజు మీకు ఎలా సహాయం చేయగలను?",
    howAreYouReply: "నేను బాగున్నాను! మీ రోజు ఎలా గడుస్తోంది?",
    identityReply: "నమస్కారం! నా పేరు AERIS, నేను AETHER యొక్క AI సహచరురాలిని.",
    capabilitiesReply: "ప్రశ్నలు, నేర్చుకోవడం, ప్రోగ్రామింగ్, రీసెర్చ్, భాషలు మరియు సులభమైన వివరణలలో నేను సహాయం చేయగలను.",
    fallbackIntro: (topic) => `**${topic}** గురించి స్పష్టమైన వివరణ:`,
    aliases: ["telugu", "తెలుగు", "te"],
  },
  {
    code: "gu",
    name: "Gujarati",
    nativeName: "ગુજરાતી",
    speechLocale: "gu-IN",
    scriptFamily: "Gujarati",
    offlineCapabilityTier: "conversational_pack",
    switchConfirmation: "ચોક્કસ! હવેથી આપણે ગુજરાતીમાં વાત કરીશું. આજે કયા વિષયમાં મદદ કરું?",
    fluencyReply: "હા, હું ગુજરાતીમાં વાત કરી શકું છું અને સરળ ભાષામાં સમજાવી શકું છું! બોલો શું જાણવું છે?",
    greetingReply: "નમસ્તે! હું AERIS છું. આજે શેમાં મદદ કરું?",
    howAreYouReply: "હું એકદમ મજામાં છું! તમારો દિવસ કેવો ચાલી રહ્યો છે?",
    identityReply: "નમસ્તે! મારું નામ AERIS છે અને હું AETHER ની AI સાથી છું.",
    capabilitiesReply: "હું પ્રશ્નો, શીખવા, પ્રોગ્રામિંગ, રિસર્ચ, ભાષાઓ અને સરળ સમજૂતીમાં મદદ કરી શકું છું.",
    fallbackIntro: (topic) => `**${topic}** વિશે સરળ સમજૂતી:`,
    aliases: ["gujarati", "ગુજરાતી", "gu"],
  },
  {
    code: "pa",
    name: "Punjabi",
    nativeName: "ਪੰਜਾਬੀ",
    speechLocale: "pa-IN",
    scriptFamily: "Gurmukhi",
    offlineCapabilityTier: "conversational_pack",
    switchConfirmation: "ਬਿਲਕੁਲ! ਹੁਣ ਤੋਂ ਆਪਾਂ ਪੰਜਾਬੀ ਵਿੱਚ ਗੱਲ ਕਰਾਂਗੇ। ਦੱਸੋ ਅੱਜ ਕਿਸ ਚੀਜ਼ ਵਿੱਚ ਮਦਦ ਕਰਾਂ?",
    fluencyReply: "ਹਾਂਜੀ, ਮੈਂ ਪੰਜਾਬੀ ਵਿੱਚ ਗੱਲ ਕਰ ਸਕਦਾ ਹਾਂ ਅਤੇ ਸੌਖੇ ਤਰੀਕੇ ਨਾਲ ਸਮਝਾ ਸਕਦਾ ਹਾਂ! ਦੱਸੋ ਕੀ ਸਿੱਖਣਾ ਹੈ?",
    greetingReply: "ਸਤ ਸ੍ਰੀ ਅਕਾਲ! ਮੈਂ AERIS ਹਾਂ। ਅੱਜ ਕਿਸ ਵਿਸ਼ੇ ਵਿੱਚ ਮਦਦ ਕਰਾਂ?",
    howAreYouReply: "ਮੈਂ ਬਿਲਕੁਲ ਠੀਕ ਹਾਂ! ਤੁਹਾਡਾ ਦਿਨ ਕਿਵੇਂ ਜਾ ਰਿਹਾ ਹੈ?",
    identityReply: "ਸਤ ਸ੍ਰੀ ਅਕਾਲ! ਮੇਰਾ ਨਾਮ AERIS ਹੈ, ਮੈਂ AETHER ਦੀ AI ਸਾਥੀ ਹਾਂ।",
    capabilitiesReply: "ਮੈਂ ਸਵਾਲਾਂ ਦੇ ਜਵਾਬ, ਸਿੱਖਣ, ਪ੍ਰੋਗਰਾਮਿੰਗ, ਰਿਸਰਚ, ਭਾਸ਼ਾਵਾਂ ਅਤੇ ਆਸਾਨ ਵਿਆਖਿਆ ਵਿੱਚ ਮਦਦ ਕਰ ਸਕਦਾ ਹਾਂ।",
    fallbackIntro: (topic) => `**${topic}** ਬਾਰੇ ਸੌਖੀ ਜਾਣਕਾਰੀ:`,
    aliases: ["punjabi", "ਪੰਜਾਬੀ", "pa"],
  },
  {
    code: "ur",
    name: "Urdu",
    nativeName: "اردو",
    speechLocale: "ur-PK",
    scriptFamily: "Perso-Arabic",
    rtl: true,
    offlineCapabilityTier: "conversational_pack",
    switchConfirmation: "بالکل! اب سے ہم اردو میں بات کریں گے۔ بتائیے آج کس موضوع پر مدد کروں؟",
    fluencyReply: "جی ہاں، میں اردو میں بات کر سکتا ہوں اور آسان انداز میں سمجھا سکتا ہوں! بتائیے آپ کیا جاننا چاہتے ہیں؟",
    greetingReply: "السلام علیکم! میرا نام AERIS ہے۔ آج میں آپ کی کیا مدد کر سکتا ہوں؟",
    howAreYouReply: "میں بالکل ٹھیک ہوں! آپ کیسے ہیں اور آج کس موضوع پر بات کرنا چاہیں گے؟",
    identityReply: "السلام علیکم! میرا نام AERIS ہے، میں AETHER کی AI ساتھی ہوں۔",
    capabilitiesReply: "میں سوالات کے جوابات، سیکھنے، پروگرا밍، تحقیق، زبانوں اور آسان وضاحت میں آپ کی مدد کر سکتا ہوں۔",
    fallbackIntro: (topic) => `**${topic}** کے بارے میں واضح وضاحت:`,
    aliases: ["urdu", "اردو", "ur"],
  },
];

let cachedCustomLanguages: LanguageDefinition[] | null = null;
let cachedSupportedLanguages: LanguageDefinition[] | null = null;

function safeReadCustomLanguages(): LanguageDefinition[] {
  if (cachedCustomLanguages) return cachedCustomLanguages;
  try {
    if (!fs.existsSync(CUSTOM_LANGUAGES_FILE)) {
      cachedCustomLanguages = [];
      return cachedCustomLanguages;
    }
    const raw = JSON.parse(fs.readFileSync(CUSTOM_LANGUAGES_FILE, "utf8")) as LanguageDefinition[];
    cachedCustomLanguages = Array.isArray(raw) ? raw : [];
    return cachedCustomLanguages;
  } catch {
    cachedCustomLanguages = [];
    return cachedCustomLanguages;
  }
}

export function listSupportedLanguages(): LanguageDefinition[] {
  if (cachedSupportedLanguages) return cachedSupportedLanguages;
  const custom = safeReadCustomLanguages();
  const seen = new Set(CORE_LANGUAGES.map((l) => l.code));
  cachedSupportedLanguages = [...CORE_LANGUAGES, ...custom.filter((c) => c?.code && !seen.has(c.code))];
  return cachedSupportedLanguages;
}

export function getLanguageDefinition(code: string): LanguageDefinition {
  const all = listSupportedLanguages();
  const norm = code.trim().toLowerCase();
  return (
    all.find(
      (l) =>
        l.code.toLowerCase() === norm ||
        l.speechLocale.toLowerCase() === norm ||
        l.aliases.some((a) => a.toLowerCase() === norm)
    ) ?? CORE_LANGUAGES[0]
  );
}

export function registerCustomLanguage(input: {
  code: string;
  name: string;
  nativeName?: string;
  speechLocale?: string;
  scriptFamily?: string;
  greetingReply?: string;
  switchConfirmation?: string;
}): LanguageDefinition {
  const cleanCode = input.code.trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
  const cleanName = input.name.trim();
  if (!cleanCode || cleanCode.length < 2 || !cleanName) {
    throw new Error("Valid language code (e.g. 'nl', 'tr') and name are required.");
  }
  const existing = listSupportedLanguages().find((l) => l.code === cleanCode);
  if (existing) return existing;

  const entry: LanguageDefinition = {
    code: cleanCode,
    name: cleanName,
    nativeName: input.nativeName?.trim() || cleanName,
    speechLocale: input.speechLocale?.trim() || `${cleanCode}-${cleanCode.toUpperCase()}`,
    scriptFamily: input.scriptFamily?.trim() || "Latin / Unicode",
    offlineCapabilityTier: "custom_registered",
    switchConfirmation:
      input.switchConfirmation?.trim() ||
      `Language set to ${cleanName}. Note: Offline rule packs are curated for core languages; connect an online AI provider for full ${cleanName} generation.`,
    fluencyReply: `Registered ${cleanName} (${cleanCode}) in AETHER Language Engine.`,
    greetingReply: input.greetingReply?.trim() || `Hello! (${cleanName} profile active)`,
    howAreYouReply: input.greetingReply?.trim() || `Doing well! (${cleanName} active)`,
    identityReply: `Hello! I am AERIS, AETHER's AI companion (${cleanName}).`,
    capabilitiesReply: `I can help you with questions, learning, programming, research, languages, and clear explanations (${cleanName} profile active).`,
    fallbackIntro: (topic) => `${cleanName} summary for **${topic}**:`,
    aliases: [cleanCode, cleanName.toLowerCase()],
  };

  const current = [...safeReadCustomLanguages(), entry].slice(0, 40);
  cachedCustomLanguages = current;
  cachedSupportedLanguages = null;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(CUSTOM_LANGUAGES_FILE, JSON.stringify(current, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // Ignore read-only filesystem
  }
  return entry;
}

export function mapSpeechLocaleToLanguageCode(locale?: string | null): SupportedLanguageCode | null {
  if (!locale || locale === "auto") return null;
  const norm = locale.trim().toLowerCase();
  const exact = listSupportedLanguages().find(
    (l) => l.speechLocale.toLowerCase() === norm || l.code.toLowerCase() === norm
  );
  if (exact) return exact.code;
  const prefix = norm.split("-")[0];
  const byPrefix = listSupportedLanguages().find((l) => l.code.toLowerCase() === prefix);
  return byPrefix?.code ?? null;
}

export function mapLanguageCodeToSpeechLocale(code: SupportedLanguageCode): SupportedSpeechLocale {
  return getLanguageDefinition(code).speechLocale;
}

const MARATHI_DEVANAGARI_HINTS =
  /(मराठी|तुला|मला|आहे|आहेत|नाही|येते|येतो|येतं|बोल|बोलता|माझं|माझा|माझी|तुझं|तुझा|तुझी|काय|कसा|कशी|कसे|कसं|आपण|सांग|सांगा|करा|करतो|करते|करता|करू|करूया|करेन|शकतेस|शकतोस|नक्की|नक्कीच|होय|छान|खूप|पुढे|मदत|शिकायचं|मी|आणि|राहा|गोष्ट|अचूकपणे|वाटतंय|सगळं|तुमच्या|तुमचं)/;

const MARATHI_ROMAN_CLEAR_REGEX =
  /\b(marathi|marathit|tula|mala|tumhala|aahe|aahet|aahes|yete|yeto|bolta|majha|majhi|tujha|tujhi|kasa|kashi|kase|aapan|sanga|saanga|nakki|madhe|karto|kartos|karte|kartes|tumhi|shikaycha|karu|shaktos|shaktes|naav|mhantat|shikav|samjav|zala|zale|zali|baddal)\b/gi;

const HINGLISH_KEYWORDS_REGEX =
  /\b(bhai|yaar|dost|arey|haan|achha|acha|bilkul|samajh|samjha|nahi|koi|chalo|dekho|suno|waise|kaise|kaisa|kaisi|kya|kay|kyun|kab|kahan|konsa|kaunsa|behtar|batao|bataiye|seekhna|seekho|seekh|sikhna|sikhao|sikha|likho|likh|jao|samjhao|samjhaie|mujhe|mere|mera|meri|tum|tumhara|tumhare|tumhe|tera|teri|aap|aapka|iska|iske|isko|ise|uska|uske|usko|aur|phir|ab|abhi|naya|naye|thoda|bahut|galat|sahi|kar|karo|karna|karti|karta|karogi|karoge|sakti|sakta|sakte|ho|hai|hain|hoon|hu|raha|rahi|rha|rhi|gaya|gayi|khaas|baat|baare|mein|hoga|hoti|hota|banta|banti|chahiye|naam|nam|kaafi|kam|kaam|madad)\b/gi;

const URDU_SPECIFIC = /[\u0679\u0688\u0691\u06BA\u06C1\u06C3\u06D2\u06AF\u0686\u067E\u0698]|(اردو|کیا|ہوں|ہیں|نہیں|کیسے|شکریہ|بتائیں)/;

function scoreRomanIndicLanguage(trimmed: string): "hinglish" | "mr" | null {
  const hinglishMatches = trimmed.match(HINGLISH_KEYWORDS_REGEX) ?? [];
  const marathiMatches = trimmed.match(MARATHI_ROMAN_CLEAR_REGEX) ?? [];

  let hinScore = hinglishMatches.length * 2;
  let mrScore = marathiMatches.length * 2;

  // Ambiguous token 'kay' appears both in Marathi ("tu kay kartos") and informal phonetic Hinglish ("tum kay kam kar sakti ho", "trading kay he")
  if (/\bkay\b/i.test(trimmed)) {
    if (/\b(nam|naam|he|hai|tum|kam|kaam|kar\s+sakt[aei]|karta|karti|trading|hota|hoti|matlab)\b/i.test(trimmed)) {
      hinScore += 3;
    } else if (/\b(kartos|karte|yete|aahe|aahes|zala|zale|karaycha)\b/i.test(trimmed)) {
      mrScore += 2;
    }
  }

  // Sentence-level structural cues
  if (/\b(nam|naam)\s+(kay|kya)\s+(he|hai)\b/i.test(trimmed) || /\bkay\s+he\b/i.test(trimmed)) {
    hinScore += 6;
  }
  if (/\b(tum|aap)\b[\s\S]*\b(kar|bol|samajh|bata|sakt[aei]|ho|hain)\b/i.test(trimmed)) {
    hinScore += 5;
  }
  if (/\b(kar|bol|samajh|bata)\s+sakt[aei]\s+(ho|hain|hai)\b/i.test(trimmed)) {
    hinScore += 5;
  }
  if (/\b(raha|rahi|rha)\s+(hoon|hu|ho|hai|he)\b/i.test(trimmed) || /\bcomplete\s+ho\s+gaya\b/i.test(trimmed) || /\bmood\b[\s\S]*\bnahi\b/i.test(trimmed)) {
    hinScore += 6;
  }
  if (/\b(language|word|words|sentence)\s+likho\b/i.test(trimmed)) {
    hinScore += 5;
  }
  if (/\b(isko|iske|ise|ye|is)\b[\s\S]*\b(samjhao|batao|explain|sikhao)\b/i.test(trimmed)) {
    hinScore += 4;
  }
  if (/\b(tula|mala|tumhala)\b[\s\S]*\b(karta|bolta|yete|yeto|aahe|aahes|madat|havi)\b/i.test(trimmed)) {
    mrScore += 5;
  }
  if (/\bkay\s+(kartos|karte|karta|yete|aahe|zale|karaycha)\b/i.test(trimmed)) {
    mrScore += 5;
  }

  if (hinScore === 0 && mrScore === 0) return null;
  if (mrScore > hinScore && mrScore >= 2) return "mr";
  if (hinScore >= 2) return "hinglish";
  return null;
}

export function detectTextLanguage(text: string): SupportedLanguageCode {
  const trimmed = text.trim();
  if (!trimmed) return "en";

  // 1. Japanese: Hiragana or Katakana (possibly mixed with Kanji)
  if (/[\u3040-\u309F\u30A0-\u30FF]/.test(trimmed)) return "ja";
  // 2. Korean: Hangul
  if (/[\uAC00-\uD7AF\u1100-\u11FF]/.test(trimmed)) return "ko";
  // 3. Chinese: CJK Unified Ideographs without Kana
  if (/[\u4E00-\u9FFF]/.test(trimmed)) return "zh";
  // 4. Indic scripts
  if (/[\u0980-\u09FF]/.test(trimmed)) return "bn";
  if (/[\u0B80-\u0BFF]/.test(trimmed)) return "ta";
  if (/[\u0C00-\u0C7F]/.test(trimmed)) return "te";
  if (/[\u0A80-\u0AFF]/.test(trimmed)) return "gu";
  if (/[\u0A00-\u0A7F]/.test(trimmed)) return "pa";
  // 5. Cyrillic -> Russian
  if (/[\u0400-\u04FF]/.test(trimmed)) return "ru";
  // 6. Arabic vs Urdu (Perso-Arabic)
  if (/[\u0600-\u06FF]/.test(trimmed)) {
    return URDU_SPECIFIC.test(trimmed) ? "ur" : "ar";
  }
  // 7. Devanagari: distinguish Marathi vs Hindi
  if (/[\u0900-\u097F]/.test(trimmed)) {
    if (MARATHI_DEVANAGARI_HINTS.test(trimmed)) return "mr";
    // Mixed Devanagari + English Latin words leans Hinglish only when >1 English non-brand words
    const latinWords = (trimmed.match(/[a-zA-Z]{2,}/g) ?? []).filter(
      (w) => !/^(ai|aeris|aether)$/i.test(w)
    );
    return latinWords.length >= 2 ? "hinglish" : "hi";
  }

  // 8. Latin-script sentence-level scoring (Hinglish vs Roman Marathi)
  const indicRoman = scoreRomanIndicLanguage(trimmed);
  if (indicRoman) return indicRoman;

  const lower = trimmed.toLowerCase();
  if (/[¿¡ñ]|(\bhola\b|\bgracias\b|\bespañol\b|\bcomo estas\b|\bcómo estás\b|\bhablar español\b)/i.test(lower)) {
    return "es";
  }
  if (/(\bbonjour\b|\bsalut\b|\bmerci\b|\bfrançais\b|\bça va\b|\bcomment allez\b|\bparler français\b)/i.test(lower)) {
    return "fr";
  }
  if (/[äöüß]|(\bhallo\b|\bdanke\b|\bdeutsch\b|\bwie geht\b|\bsprechen sie\b|\bguten tag\b)/i.test(lower)) {
    return "de";
  }
  if (/[ãõç]|(\bolá\b|\btudo bem\b|\bobrigado\b|\bobrigada\b|\bportuguês\b|\bfalar português\b)/i.test(lower)) {
    return "pt";
  }
  if (/(\bciao\b|\bgrazie\b|\bitaliano\b|\bcome stai\b|\bparli italiano\b)/i.test(lower)) {
    return "it";
  }

  return "en";
}

export interface InterfaceSwitchCommand {
  isCommand: boolean;
  isPureSwitchCommand: boolean;
  targetInterface?: "hologram" | "core" | "search";
  targetCommMode?: "text" | "voice" | "text_voice";
  targetVoiceResponse?: "auto_speak" | "text_only" | "on_request";
  enableWebSearch?: boolean;
  confirmationReply?: string;
}

export function detectInterfaceSwitchCommand(prompt: string): InterfaceSwitchCommand {
  const trimmed = prompt.trim();
  const lower = trimmed.toLowerCase();
  const lang = detectTextLanguage(trimmed);
  const isHin = lang === "hinglish";
  const isHi = lang === "hi";
  const isMr = lang === "mr";

  let targetInterface: InterfaceSwitchCommand["targetInterface"];
  let targetCommMode: InterfaceSwitchCommand["targetCommMode"];
  let targetVoiceResponse: InterfaceSwitchCommand["targetVoiceResponse"];

  if (
    /\b(?:hologram\s+(?:se|mein|me|par)\s+baat\s+kar(?:o|te|ein)|switch\s+to\s+(?:aeris\s+)?hologram|open\s+(?:aeris\s+)?hologram|use\s+(?:aeris\s+)?hologram|talk\s+(?:to|with|on)\s+hologram)\b/i.test(
      lower
    ) ||
    /होलोग्राम\s*(?:से|में|पर)\s*बात/.test(trimmed)
  ) {
    targetInterface = "hologram";
  } else if (
    /\b(?:(?:ab\s+)?(?:aether\s+)?core(?:\s+orb)?\s+(?:se|mein|me|par)\s+baat\s+kar(?:o|te|tein)|switch\s+to\s+(?:aether\s+)?core(?:\s+orb)?|open\s+(?:aether\s+)?core(?:\s+orb)?|use\s+(?:aether\s+)?core)\b/i.test(
      lower
    ) ||
    /कोर\s*(?:से|में|पर)\s*बात/.test(trimmed)
  ) {
    targetInterface = "core";
  } else if (
    /\b(?:search\s*bar\s+(?:par|pe|mein|me)\s+switch\s+karo|switch\s+to\s+(?:the\s+)?(?:search\s*bar|chatbot|text\s*chat)|open\s+(?:the\s+)?(?:search\s*bar|chat\s*interface)|chatbot\s+(?:kholo|par\s+jao))\b/i.test(
      lower
    ) ||
    /(?:सर्च\s*बार|चैटबॉट)\s*(?:पर|में)/.test(trimmed)
  ) {
    targetInterface = "search";
  }

  if (
    /\b(?:voice\s+(?:conversation|chat|mode)\s+(?:start|shuru|chalu|on)\s+karo|start\s+voice\s+(?:conversation|chat|mode)|(?:ab\s+)?bolkar\s+jawab\s+do|bol\s+kar\s+jawab\s+do|speak\s+(?:your\s+)?replies|enable\s+voice\s+replies)\b/i.test(
      lower
    ) ||
    /(?:बोलकर\s*जवाब\s*दो|वॉइस\s*चैट\s*शुरू)/.test(trimmed)
  ) {
    targetCommMode = "text_voice";
    targetVoiceResponse = "auto_speak";
  } else if (/\b(?:voice\s+only\s+mode|sirf\s+voice\s+(?:mode|mein))\b/i.test(lower)) {
    targetCommMode = "voice";
    targetVoiceResponse = "auto_speak";
  } else if (
    /\b(?:(?:ab\s+)?text\s+(?:mein|me)\s+(?:jawab|reply)\s+do|reply\s+in\s+text\s+only|switch\s+to\s+text\s+only|text\s+only\s+mode|stop\s+speaking\s+replies)\b/i.test(
      lower
    ) ||
    /(?:टेक्स्ट\s*में\s*जवाब\s*दो|सिर्फ\s*टेक्स्ट)/.test(trimmed)
  ) {
    targetCommMode = "text";
    targetVoiceResponse = "text_only";
  }

  const isCommand = Boolean(targetInterface || targetCommMode || targetVoiceResponse);
  if (!isCommand) {
    return { isCommand: false, isPureSwitchCommand: false };
  }

  const wordCount = trimmed.split(/\s+/).length;
  const hasSeparateQuestion = /\b(explain|what is|kaise|why|how does|compare|solve|python|research|news)\b/i.test(
    lower
  );
  const isPureSwitchCommand = wordCount <= 12 && !hasSeparateQuestion;

  let confirmationReply = "";
  if (targetInterface === "hologram") {
    confirmationReply = isHi
      ? "बिल्कुल! अब हम AERIS 3D होलोग्राम से जुड़े हैं — हमारी पूरी बातचीत और मेमोरी यहीं से आगे जारी रहेगी।"
      : isMr
      ? "नक्कीच! आता आपण AERIS 3D होलोग्रामवर बोलत आहोत — आपला आधीचा संदर्भ तसाच जपला आहे."
      : isHin
      ? "Done! Ab main AERIS 3D Hologram interface par hoon — hamari poori conversation aur memory bilkul yahin se continue hogi."
      : "Switched to the AERIS 3D Hologram interface — our conversation and memory continue right where we left off.";
  } else if (targetInterface === "core") {
    confirmationReply = isHi
      ? "ठीक है! अब हम AETHER AI Core पर बात कर रहे हैं — पहले का पूरा संदर्भ सुरक्षित है।"
      : isMr
      ? "नक्कीच! आता आपण AETHER AI Core वर बोलत आहोत — आधीची माहिती व संदर्भ सुरक्षित आहे."
      : isHin
      ? "Done! Ab hum AETHER Core Orb par baat kar rahe hain — pichli saari baat aur context bilkul synced hai."
      : "Switched to the AETHER AI Core Orb — your conversation history and memory remain synced here.";
  } else if (targetInterface === "search") {
    confirmationReply = isHi
      ? "Search Bar और चैट व्यू पर स्विच हो गए हैं — पूरी बातचीत यहीं जारी है।"
      : isHin
      ? "Done! Search Bar / Chat interface par switch ho gaye hain — poori conversation yahin synced hai."
      : "Switched to the Search Bar & Chat view — your full conversation continues seamlessly.";
  } else if (targetCommMode === "text_voice" || targetCommMode === "voice") {
    confirmationReply = isHi
      ? "वॉइस बातचीत शुरू हो गई है — अब मैं बोलकर और टेक्स्ट दोनों में जवाब दूँगी।"
      : isHin
      ? "Voice conversation active hai! Ab main bolkar aur text dono mein jawab doongi. Batao kya baat karein?"
      : "Voice conversation is now active — I'll speak my replies out loud while keeping our chat synced.";
  } else if (targetCommMode === "text") {
    confirmationReply = isHi
      ? "ठीक है, अब से मैं केवल टेक्स्ट में जवाब दूँगी।"
      : isHin
      ? "Done! Ab se main sirf text mein jawab doongi."
      : "Got it — switched to text-only replies for now.";
  }

  return {
    isCommand: true,
    isPureSwitchCommand,
    targetInterface,
    targetCommMode,
    targetVoiceResponse,
    confirmationReply,
  };
}

export interface LanguageSwitchDetection {
  requestedLanguage?: SupportedLanguageCode;
  isSwitchCommand: boolean;
  isSwitchOnly: boolean;
  isFluencyQuery: boolean;
}

export function detectExplicitLanguageIntent(prompt: string): LanguageSwitchDetection {
  const trimmed = prompt.trim();
  const lower = trimmed.toLowerCase();
  const allLangs = listSupportedLanguages();

  const hasTopicAnaphoraOrAction =
    /\b(this|that|it|isko|iske|ise|is|ye|topic|explain|samjhao|batao|what is|how|why|compare|solve|python|recursion|code|ai|japan)\b/i.test(
      lower
    );

  // Direct native switch phrases like "मराठीत बोल" / "हिंदी में बोलो" / "日本語で話して"
  if (/^(मराठीत\s*(बोल|बोला|सांग|बात\s*कर))|speak\s+(?:in\s+)?marathi|marathi\s+(?:mein|me|madhe)\s+(?:bol|baat)/i.test(trimmed)) {
    return { requestedLanguage: "mr", isSwitchCommand: true, isSwitchOnly: trimmed.split(/\s+/).length <= 6 && !hasTopicAnaphoraOrAction, isFluencyQuery: false };
  }
  if (/(हिंदी\s*में\s*(बात\s*करो|बोलो))|((?:now|ab)\s+)?hindi\s+(?:mein|me)\s+(?:baat\s+karo|bolo|baat\s+kar)/i.test(trimmed)) {
    return { requestedLanguage: "hi", isSwitchCommand: true, isSwitchOnly: trimmed.split(/\s+/).length <= 7 && !hasTopicAnaphoraOrAction, isFluencyQuery: false };
  }
  if (/(?:speak|talk|reply|respond|baat\s*karo|bolo|write|explain)\s+(?:in\s+)?hinglish|(?:ab\s+)?(?:roman\s+)?hinglish\s+(?:mein|me)\s+(?:baat|bol|samjhao|explain)/i.test(trimmed)) {
    return {
      requestedLanguage: "hinglish",
      isSwitchCommand: true,
      isSwitchOnly: trimmed.split(/\s+/).length <= 7 && !hasTopicAnaphoraOrAction,
      isFluencyQuery: false,
    };
  }
  if (/日本語で話|にほんごではな/i.test(trimmed)) {
    return { requestedLanguage: "ja", isSwitchCommand: true, isSwitchOnly: true, isFluencyQuery: false };
  }

  // Fluency queries ("Can you speak English?", "तुला मराठी बोलता येते का?", "Do you speak Spanish?")
  const fluencyMatch =
    lower.match(/\b(?:can you|do you|are you able to)\s+(?:speak|understand|talk|write|read)\s+(?:in\s+)?([a-z-]+)\b/i) ??
    lower.match(/\b(?:kya tum|kya aap)\s+([a-z-]+)\s+(?:bol|samajh)\b/i);
  if (fluencyMatch?.[1]) {
    const target = allLangs.find((l) => l.aliases.includes(fluencyMatch[1].toLowerCase()));
    if (target) {
      return {
        requestedLanguage: target.code,
        isSwitchCommand: false,
        isSwitchOnly: false,
        isFluencyQuery: true,
      };
    }
  }
  if (/तुला\s+मराठी\s+(?:बोलता\s+)?येते\s+का|मराठी\s+येते\s+का/i.test(trimmed)) {
    return { requestedLanguage: "mr", isSwitchCommand: false, isSwitchOnly: false, isFluencyQuery: true };
  }
  if (/日本語を話せますか|日本語がわかりますか/.test(trimmed)) {
    return { requestedLanguage: "ja", isSwitchCommand: false, isSwitchOnly: false, isFluencyQuery: true };
  }

  // Generic explicit switch commands: "Now speak in English.", "Explain this in English.", "Isko Roman Hinglish mein samjhao."
  const switchMatch =
    lower.match(
      /\b(?:now\s+)?(?:speak|talk|reply|respond|switch|change\s+language|communicate|chat|answer|explain(?:\s+(?:this|it|that))?)\s+(?:to|in)\s+(?:roman\s+)?([a-z\u00C0-\u024F-]+)\b/i
    ) ??
    lower.match(/\b(?:roman\s+)?([a-z-]+)\s+(?:mein|me)\s+(?:baat\s+karo|bolo|samjhao|explain(?:\s+karo)?)\b/i);
  if (switchMatch?.[1]) {
    const alias = switchMatch[1].toLowerCase();
    const target = allLangs.find((l) => l.aliases.includes(alias));
    if (target) {
      const wordCount = trimmed.split(/\s+/).length;
      const isSwitchOnly =
        wordCount <= 7 &&
        !hasTopicAnaphoraOrAction;
      return {
        requestedLanguage: target.code,
        isSwitchCommand: true,
        isSwitchOnly,
        isFluencyQuery: false,
      };
    }
  }

  return {
    isSwitchCommand: false,
    isSwitchOnly: false,
    isFluencyQuery: false,
  };
}

export function resolveConversationLanguage(params: {
  prompt: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  manualPreferredLocale?: string;
}): {
  language: SupportedLanguageCode;
  speechLocale: SupportedSpeechLocale;
  switchDetection: LanguageSwitchDetection;
  inheritedFromHistory: boolean;
} {
  const switchDetection = detectExplicitLanguageIntent(params.prompt);
  if (switchDetection.requestedLanguage) {
    const lang = switchDetection.requestedLanguage;
    return {
      language: lang,
      speechLocale: mapLanguageCodeToSpeechLocale(lang),
      switchDetection,
      inheritedFromHistory: false,
    };
  }

  const detectedCurrent = detectTextLanguage(params.prompt);
  if (detectedCurrent !== "en") {
    return {
      language: detectedCurrent,
      speechLocale: mapLanguageCodeToSpeechLocale(detectedCurrent),
      switchDetection,
      inheritedFromHistory: false,
    };
  }

  // Check if user recently issued an explicit language switch in history (sticky turn continuity)
  const history = params.history ?? [];
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i];
    if (turn.role !== "user") continue;
    const prevSwitch = detectExplicitLanguageIntent(turn.content);
    if (prevSwitch.requestedLanguage && (prevSwitch.isSwitchCommand || prevSwitch.isFluencyQuery)) {
      const lang = prevSwitch.requestedLanguage;
      return {
        language: lang,
        speechLocale: mapLanguageCodeToSpeechLocale(lang),
        switchDetection,
        inheritedFromHistory: true,
      };
    }
  }

  // For ultra-short casual/ambiguous turns like "Bro", "Okay", "Nice", inherit the recent active language
  const wordCount = params.prompt.trim().split(/\s+/).filter(Boolean).length;
  if (wordCount <= 2) {
    for (let i = history.length - 1; i >= 0; i--) {
      const turn = history[i];
      if (turn.role !== "user") continue;
      const prevLang = detectTextLanguage(turn.content);
      if (prevLang !== "en") {
        return {
          language: prevLang,
          speechLocale: mapLanguageCodeToSpeechLocale(prevLang),
          switchDetection,
          inheritedFromHistory: true,
        };
      }
      if (turn.content.trim().split(/\s+/).length >= 3) break;
    }
  }

  const manualCode = mapSpeechLocaleToLanguageCode(params.manualPreferredLocale);
  const finalLang = manualCode ?? detectedCurrent;
  return {
    language: finalLang,
    speechLocale: mapLanguageCodeToSpeechLocale(finalLang),
    switchDetection,
    inheritedFromHistory: false,
  };
}

// Offline curated phrase/word translation dictionary for fast, honest language practice & common phrases
const TRANSLATION_PHRASEBOOK: Array<{
  en: string;
  hi: string;
  mr: string;
  ja: string;
  es: string;
  fr: string;
  de: string;
}> = [
  {
    en: "hello",
    hi: "नमस्ते",
    mr: "नमस्कार",
    ja: "こんにちは (Konnichiwa)",
    es: "Hola",
    fr: "Bonjour",
    de: "Hallo",
  },
  {
    en: "thank you",
    hi: "धन्यवाद",
    mr: "धन्यवाद / आभार",
    ja: "ありがとうございます (Arigatō gozaimasu)",
    es: "Gracias",
    fr: "Merci",
    de: "Danke",
  },
  {
    en: "how are you",
    hi: "आप कैसे हैं?",
    mr: "तुम्ही कसे आहात?",
    ja: "お元気ですか？ (O-genki desu ka?)",
    es: "¿Cómo estás?",
    fr: "Comment allez-vous ?",
    de: "Wie geht es dir?",
  },
  {
    en: "good morning",
    hi: "सुप्रभात",
    mr: "शुभ सकाळ",
    ja: "おはようございます (Ohayō gozaimasu)",
    es: "Buenos días",
    fr: "Bonjour",
    de: "Guten Morgen",
  },
  {
    en: "my name is aeris",
    hi: "मेरा नाम AERIS है",
    mr: "माझं नाव AERIS आहे",
    ja: "私の名前は AERIS です",
    es: "Me llamo AERIS",
    fr: "Je m'appelle AERIS",
    de: "Ich heiße AERIS",
  },
  {
    en: "i am learning",
    hi: "मैं सीख रहा हूँ / रही हूँ",
    mr: "मी शिकत आहे",
    ja: "私は学んでいます",
    es: "Estoy aprendiendo",
    fr: "J'apprends",
    de: "Ich lerne",
  },
];

export function tryOfflineTranslation(prompt: string): string | null {
  const m = prompt.match(
    /translate\s+["']?([^"'\n]{2,120})["']?\s+(?:into|to)\s+([a-z\u00C0-\u024F-]+)/i
  );
  if (!m) return null;
  const sourceText = m[1].trim();
  const targetAlias = m[2].trim().toLowerCase();
  const targetDef = listSupportedLanguages().find((l) => l.aliases.includes(targetAlias));
  if (!targetDef) return null;

  const key = sourceText.toLowerCase().replace(/[?!.,]+$/, "");
  const entry = TRANSLATION_PHRASEBOOK.find((p) => p.en === key);
  if (entry && targetDef.code in entry) {
    const translated = entry[targetDef.code as keyof typeof entry];
    return `**Translation (${targetDef.name}):** "${translated}"\n\n_Meaning & tone preserved from "${sourceText}"._`;
  }

  return `I recognized your request to translate **"${sourceText}"** into **${targetDef.name} (${targetDef.nativeName})**. Offline phrasebook covers common expressions without inventing uncertain translations — connect an online AI provider in **Plugins & APIs** for full neural sentence translation in ${targetDef.name}.`;
}
