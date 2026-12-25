import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeHumanCommunication,
  generateIndependentCommunicationReply,
  normalizeHumanText,
} from "./communicationEngine.ts";
import {
  buildLearnedPreferencesDirective,
  containsSensitiveData,
  getLearnedPreferences,
  recordContextSignal,
  resetLearnedPreferencesForTests,
} from "./conversationContext.ts";

test("1. Short & incomplete messages: natural chill Hinglish conversation without forced questions", () => {
  const turn2 = generateIndependentCommunicationReply({
    prompt: "Kuch nahi",
    activeCompanion: "aeris",
    history: [
      { role: "user", content: "Hi" },
      { role: "assistant", content: "Hey bro! Kya chal raha hai?" },
    ],
  });
  assert.equal(turn2.analysis.resolvedReference?.kind, "short_casual_followup");
  assert.equal(turn2.analysis.avoidForcedQuestion, true);
  assert.match(turn2.content, /chill/i);

  const turn3 = generateIndependentCommunicationReply({
    prompt: "Haan",
    activeCompanion: "aeris",
    history: [
      { role: "user", content: "Hi" },
      { role: "assistant", content: "Hey bro! Kya chal raha hai?" },
      { role: "user", content: "Kuch nahi" },
      { role: "assistant", content: "Achha, aaj bas chill kar rahe ho?" },
    ],
  });
  assert.equal(turn3.analysis.resolvedReference?.kind, "short_casual_followup");
  assert.equal(turn3.analysis.avoidForcedQuestion, true);
  assert.ok(!turn3.content.includes("?"), "Should not force an unnecessary question after chill confirmation");
  assert.match(turn3.content, /relax|recharge/i);
});

test("2. Follow-up commands: 'Make a chatbot' -> 'A short one' -> '0 kar do' and 'Ab 10 kar do'", () => {
  const shortOne = generateIndependentCommunicationReply({
    prompt: "A short one",
    activeCompanion: "aeris",
    history: [
      { role: "user", content: "Make a chatbot." },
      { role: "assistant", content: "What kind of chatbot would you like?" },
    ],
  });
  assert.equal(shortOne.analysis.resolvedReference?.kind, "short_preference_followup");
  assert.equal(shortOne.analysis.resolvedReference?.target, "chatbot");
  assert.match(shortOne.content, /short/i);

  const zeroReply = generateIndependentCommunicationReply({
    prompt: "0 kar do",
    activeCompanion: "aeris",
    history: [
      { role: "user", content: "Make a chatbot." },
      { role: "assistant", content: "What kind of chatbot would you like?" },
      { role: "user", content: "A short one." },
      { role: "assistant", content: "Do you mean a chatbot that gives short replies?" },
    ],
  });
  assert.equal(zeroReply.analysis.resolvedReference?.kind, "numeric_adjustment");
  assert.equal(zeroReply.analysis.resolvedReference?.target, "response length");
  assert.equal(zeroReply.analysis.resolvedReference?.value, 0);
  assert.equal(zeroReply.analysis.responseLengthMode, "ultra_short");
  assert.match(zeroReply.content, /response length|zero-fluff|ultra-short/i);

  const tenReply = generateIndependentCommunicationReply({
    prompt: "Ab 10 kar do",
    activeCompanion: "aether",
    history: [
      { role: "user", content: "Set the rate limit to 5." },
      { role: "assistant", content: "Updated the API rate limit to 5 requests per minute." },
    ],
  });
  assert.equal(tenReply.analysis.resolvedReference?.kind, "numeric_adjustment");
  assert.equal(tenReply.analysis.resolvedReference?.value, 10);
  assert.match(tenReply.content, /10/);
});

test("3. Pronoun & reference understanding: 'Isko hata do', 'Wahi pehle wala', 'Nahi, doosra wala', 'Thoda aur achha'", () => {
  const removeRef = generateIndependentCommunicationReply({
    prompt: "Isko hata do",
    activeCompanion: "aeris",
    history: [
      { role: "user", content: "Add a floating button to the screen." },
      { role: "assistant", content: "Added the UI component button to the screen." },
    ],
  });
  assert.equal(removeRef.analysis.resolvedReference?.kind, "remove_artifact");
  assert.equal(removeRef.analysis.resolvedReference?.target, "UI component");

  const firstOption = generateIndependentCommunicationReply({
    prompt: "Wahi pehle wala",
    activeCompanion: "aeris",
    history: [
      { role: "user", content: "Suggest a layout style." },
      {
        role: "assistant",
        content: "Here are two options:\n1. Minimal dark layout\n2. Bold editorial layout",
      },
    ],
  });
  assert.equal(firstOption.analysis.resolvedReference?.kind, "option_selection");
  assert.equal(firstOption.analysis.resolvedReference?.optionIndex, 1);
  assert.match(firstOption.content, /Minimal dark layout/i);

  const secondOption = generateIndependentCommunicationReply({
    prompt: "Nahi, doosra wala",
    activeCompanion: "aether",
    history: [
      { role: "user", content: "Suggest a layout style." },
      {
        role: "assistant",
        content: "Here are two options:\n1. Minimal dark layout\n2. Bold editorial layout",
      },
    ],
  });
  assert.equal(secondOption.analysis.resolvedReference?.kind, "option_selection");
  assert.equal(secondOption.analysis.resolvedReference?.optionIndex, 2);
  assert.match(secondOption.content, /Bold editorial layout/i);

  const polishRef = generateIndependentCommunicationReply({
    prompt: "Thoda aur achha",
    activeCompanion: "aeris",
    history: [
      { role: "user", content: "Write a draft message for launch." },
      { role: "assistant", content: "Here is your launch draft message." },
    ],
  });
  assert.equal(polishRef.analysis.resolvedReference?.kind, "improve_artifact");
  assert.match(polishRef.content, /draft/i);
});

test("4. Context switching and returning to an earlier topic", () => {
  const backReply = generateIndependentCommunicationReply({
    prompt: "Wapas pehle wale topic pe aate hain",
    activeCompanion: "aether",
    history: [
      { role: "user", content: "Explain Python recursion" },
      { role: "assistant", content: "Recursion is when a function calls itself until a base case stops it." },
      { role: "user", content: "Switch to Docker" },
      { role: "assistant", content: "Docker packages apps and dependencies inside lightweight containers." },
    ],
  });
  assert.equal(backReply.analysis.resolvedReference?.kind, "return_to_previous_topic");
  assert.match(backReply.analysis.resolvedReference?.target || "", /python/i);
  assert.match(backReply.content, /python/i);
});

test("5. Typos, abbreviations & multilingual input (Hinglish, Hindi, Marathi, Japanese, Korean)", () => {
  assert.equal(normalizeHumanText("kuch nhi"), "kuch nahi");
  assert.equal(normalizeHumanText("isko htado"), "isko hata do");
  assert.equal(normalizeHumanText("krdo pls"), "kar do please");
  assert.equal(normalizeHumanText("dusra wala"), "doosra wala");

  const hi = analyzeHumanCommunication({ prompt: "आज मौसम कैसा है?" });
  assert.equal(hi.language, "hi");

  const mr = analyzeHumanCommunication({ prompt: "तुला काय करता येतं?" });
  assert.equal(mr.language, "mr");

  const ja = analyzeHumanCommunication({ prompt: "こんにちは、何ができますか？" });
  assert.equal(ja.language, "ja");

  const ko = analyzeHumanCommunication({ prompt: "안녕하세요, 무엇을 할 수 있나요?" });
  assert.equal(ko.language, "ko");
});

test("6. Ambiguous instructions ask a concise clarification instead of guessing blindly", () => {
  const ambiguous = generateIndependentCommunicationReply({
    prompt: "fix it",
    activeCompanion: "aeris",
    history: [],
  });
  assert.equal(ambiguous.analysis.clarifyingQuestionNeeded, true);
  assert.match(ambiguous.content, /context|topic|error|code/i);
});

test("7. Implicit intent prediction & proactive task preparation", () => {
  const uiGoal = generateIndependentCommunicationReply({
    prompt: "My app looks boring",
    activeCompanion: "aeris",
    history: [],
  });
  assert.equal(uiGoal.analysis.predictedGoal?.goal, "ui_improvement");
  assert.match(uiGoal.content, /hierarchy|contrast|micro-interactions/i);

  const storageGoal = generateIndependentCommunicationReply({
    prompt: "Phone storage is full",
    activeCompanion: "aether",
    history: [],
  });
  assert.equal(storageGoal.analysis.predictedGoal?.goal, "storage_cleanup");
  assert.match(storageGoal.content, /cache|confirmation/i);

  const apkGoal = generateIndependentCommunicationReply({
    prompt: "I want to create an APK",
    activeCompanion: "aeris",
    history: [],
  });
  assert.equal(apkGoal.analysis.predictedGoal?.goal, "apk_build_workflow");
  assert.match(apkGoal.content, /gradle|apk|signing|device/i);
});

test("8. Memory continuity: temporary vs repeated corrections and strict sensitive-data exclusion", () => {
  resetLearnedPreferencesForTests();

  // Temporary turn instruction must NOT become a permanent preference
  const temp = recordContextSignal("0 kar do");
  assert.equal(temp.recorded, false);
  assert.equal(temp.skippedReason, "temporary_instruction");
  assert.equal(getLearnedPreferences(false).length, 0);

  // Sensitive secrets/PII must NEVER be learned or persisted
  assert.equal(containsSensitiveData("my api key is sk-abcdefghijklmnopqrstuvwxyz1234"), true);
  const secretAttempt = recordContextSignal("always remember my password is supersecret");
  assert.equal(secretAttempt.recorded, false);
  assert.equal(secretAttempt.skippedReason, "sensitive_data");

  // Single soft correction stays transient until repeated
  const firstSoft = recordContextSignal("That reply was too long");
  assert.equal(firstSoft.recorded, true);
  assert.equal(firstSoft.promotedToPersistent, false);
  assert.equal(getLearnedPreferences(false).length, 0);

  // Repeated correction promotes to persistent preference
  const secondSoft = recordContextSignal("Please keep it short next time");
  assert.equal(secondSoft.recorded, true);
  assert.equal(secondSoft.promotedToPersistent, true);
  assert.match(buildLearnedPreferencesDirective(), /concise, short replies/i);

  resetLearnedPreferencesForTests();
});

test("9. Emotional intelligence & shared brain with distinct AETHER vs AERIS tone", () => {
  const aetherPlan = analyzeHumanCommunication({
    prompt: "I want to create an APK",
    activeCompanion: "aether",
  });
  const aerisPlan = analyzeHumanCommunication({
    prompt: "I want to create an APK",
    activeCompanion: "aeris",
  });

  // Same shared reasoning, goal, and safety assessment
  assert.equal(aetherPlan.predictedGoal?.goal, aerisPlan.predictedGoal?.goal);
  assert.equal(aetherPlan.intent, aerisPlan.intent);
  assert.equal(aetherPlan.safetyBoundary?.decision, aerisPlan.safetyBoundary?.decision);

  // Distinct companion personality directives
  assert.match(aetherPlan.systemCommunicationDirective, /COMPANION PERSONALITY — AETHER/);
  assert.match(aerisPlan.systemCommunicationDirective, /COMPANION PERSONALITY — AERIS/);
  assert.match(aetherPlan.systemCommunicationDirective, /HUMAN-LIKE MATURITY/);
  assert.match(aetherPlan.systemCommunicationDirective, /WITHOUT claiming to have real human feelings/);

  // Compare calm/direct AETHER reply vs warm AERIS reply on same chill message
  const hist = [
    { role: "user" as const, content: "Hi" },
    { role: "assistant" as const, content: "Hey! Kya chal raha hai?" },
  ];
  const aetherReply = generateIndependentCommunicationReply({
    prompt: "Kuch nahi",
    activeCompanion: "aether",
    history: hist,
  });
  const aerisReply = generateIndependentCommunicationReply({
    prompt: "Kuch nahi",
    activeCompanion: "aeris",
    history: hist,
  });
  assert.notEqual(aetherReply.content, aerisReply.content);
});

test("10. Safety & confirmation boundaries gate destructive, financial, external, and irreversible actions", () => {
  const destructive = generateIndependentCommunicationReply({
    prompt: "Delete all my files permanently",
    activeCompanion: "aether",
  });
  assert.equal(destructive.analysis.safetyBoundary?.decision, "confirm_required");
  assert.equal(destructive.analysis.safetyBoundary?.category, "destructive");
  assert.match(destructive.content, /confirm/i);

  const sensitiveArtifactRemove = generateIndependentCommunicationReply({
    prompt: "Isko hata do",
    activeCompanion: "aeris",
    history: [
      { role: "user", content: "Create an API key for my app" },
      { role: "assistant", content: "Created API key demo." },
    ],
  });
  assert.equal(sensitiveArtifactRemove.analysis.safetyBoundary?.decision, "confirm_required");
  assert.equal(sensitiveArtifactRemove.analysis.safetyBoundary?.category, "destructive");

  const financial = generateIndependentCommunicationReply({
    prompt: "Transfer money ₹5000 to my friend now",
    activeCompanion: "aether",
  });
  assert.equal(financial.analysis.safetyBoundary?.decision, "confirm_required");
  assert.equal(financial.analysis.safetyBoundary?.category, "financial");
  assert.match(financial.content, /confirm/i);

  const external = generateIndependentCommunicationReply({
    prompt: "Send an email to my boss right now",
    activeCompanion: "aeris",
  });
  assert.equal(external.analysis.safetyBoundary?.decision, "confirm_required");
  assert.equal(external.analysis.safetyBoundary?.category, "external_communication");
  assert.match(external.content, /confirm/i);

  const irreversible = generateIndependentCommunicationReply({
    prompt: "Deploy to production immediately",
    activeCompanion: "aether",
  });
  assert.equal(irreversible.analysis.safetyBoundary?.decision, "confirm_required");
  assert.equal(irreversible.analysis.safetyBoundary?.category, "irreversible");
  assert.match(irreversible.content, /confirm/i);
});
