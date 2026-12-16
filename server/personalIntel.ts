import fs from "node:fs";
import path from "node:path";
import {
  executeStructuredProviderTurn,
  isOfflinePolicyActive,
  resolveModelCandidates,
} from "./modelRouter.ts";

export interface HabitItem {
  id: string;
  name: string;
  cadence: "daily" | "weekly";
  streak: number;
  lastCompletedDate?: string;
  createdAt: number;
}

export interface DecisionJournalEntry {
  id: string;
  title: string;
  optionsConsidered: string;
  chosenOption: string;
  expectedOutcome: string;
  actualOutcome?: string;
  createdAt: number;
}

export interface MeetingSummaryRecord {
  id: string;
  title: string;
  summary: string;
  actionItems: string[];
  createdAt: number;
}

interface PersonalIntelStore {
  trackingEnabled: boolean;
  habits: HabitItem[];
  decisions: DecisionJournalEntry[];
  meetings: MeetingSummaryRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const PERSONAL_FILE = path.join(DATA_DIR, "personal-intel.json");

let store: PersonalIntelStore = (() => {
  try {
    if (fs.existsSync(PERSONAL_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PERSONAL_FILE, "utf8")) as Partial<PersonalIntelStore>;
      return {
        trackingEnabled: parsed.trackingEnabled !== false,
        habits: Array.isArray(parsed.habits) ? parsed.habits : [],
        decisions: Array.isArray(parsed.decisions) ? parsed.decisions : [],
        meetings: Array.isArray(parsed.meetings) ? parsed.meetings : [],
      };
    }
  } catch {
    // ignore
  }
  return { trackingEnabled: true, habits: [], decisions: [], meetings: [] };
})();

function saveStore(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(PERSONAL_FILE, JSON.stringify(store, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // non-fatal
  }
}

export function getPersonalIntelSnapshot(): PersonalIntelStore {
  return structuredClone(store);
}

export function setPersonalTrackingEnabled(enabled: boolean): PersonalIntelStore {
  store.trackingEnabled = Boolean(enabled);
  saveStore();
  return getPersonalIntelSnapshot();
}

export function addHabit(name: string, cadence: "daily" | "weekly" = "daily"): HabitItem {
  if (!store.trackingEnabled) {
    throw new Error("Personal habit tracking is paused by user preference.");
  }
  const clean = String(name || "").trim().slice(0, 100);
  if (!clean) throw new Error("Habit name is required.");
  const item: HabitItem = {
    id: `hab-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    name: clean,
    cadence,
    streak: 0,
    createdAt: Date.now(),
  };
  store.habits.unshift(item);
  saveStore();
  return item;
}

export function checkInHabit(habitId: string): HabitItem {
  const item = store.habits.find((h) => h.id === habitId);
  if (!item) throw new Error("Habit not found.");
  const today = new Date().toISOString().slice(0, 10);
  if (item.lastCompletedDate !== today) {
    item.streak += 1;
    item.lastCompletedDate = today;
    saveStore();
  }
  return item;
}

export function deleteHabit(habitId: string): void {
  store.habits = store.habits.filter((h) => h.id !== habitId);
  saveStore();
}

export function addDecisionJournalEntry(params: {
  title: string;
  optionsConsidered: string;
  chosenOption: string;
  expectedOutcome: string;
}): DecisionJournalEntry {
  const title = String(params.title || "").trim().slice(0, 120);
  if (!title) throw new Error("Decision title is required.");
  const entry: DecisionJournalEntry = {
    id: `dec-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    title,
    optionsConsidered: String(params.optionsConsidered || "").slice(0, 500),
    chosenOption: String(params.chosenOption || "").slice(0, 300),
    expectedOutcome: String(params.expectedOutcome || "").slice(0, 400),
    createdAt: Date.now(),
  };
  store.decisions.unshift(entry);
  if (store.decisions.length > 60) store.decisions.length = 60;
  saveStore();
  return entry;
}

export async function summarizeMeetingTranscript(params: {
  title?: string;
  transcript: string;
}): Promise<MeetingSummaryRecord> {
  const transcript = String(params.transcript || "").trim();
  if (!transcript) throw new Error("Meeting transcript or notes text is required.");
  const title = String(params.title || "Meeting Notes").trim().slice(0, 100);

  let summary = "";
  let actionItems: string[] = [];

  const routing = resolveModelCandidates({
    hasImages: false,
    needsDeepThinking: false,
    isCoding: false,
    forceOffline: isOfflinePolicyActive(),
  });
  const primary = routing.candidates[0];
  if (primary) {
    try {
      const out = await executeStructuredProviderTurn({
        provider: primary.provider,
        model: primary.model,
        systemInstruction:
          'Return strict JSON {"summary": string, "actionItems": string[]}. Extract concise factual summary and explicit action items from the meeting notes.',
        messages: [{ role: "user", content: transcript.slice(0, 8000) }],
      });
      const match = out.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]) as { summary?: string; actionItems?: string[] };
        if (parsed.summary) summary = parsed.summary;
        if (Array.isArray(parsed.actionItems)) actionItems = parsed.actionItems.slice(0, 10);
      }
    } catch {
      // Fall back to deterministic extractive summarization
    }
  }

  if (!summary) {
    const lines = transcript.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    actionItems = lines
      .filter((l) => /\b(todo|action|follow up|will|assign|deadline|fix|ship|review)\b/i.test(l))
      .slice(0, 8);
    if (actionItems.length === 0 && lines.length > 0) {
      actionItems = lines.slice(0, 3);
    }
    summary = lines.slice(0, 4).join(" ").slice(0, 420);
  }

  const record: MeetingSummaryRecord = {
    id: `mtg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    title,
    summary,
    actionItems,
    createdAt: Date.now(),
  };
  store.meetings.unshift(record);
  if (store.meetings.length > 40) store.meetings.length = 40;
  saveStore();
  return record;
}

export async function translateText(params: {
  text: string;
  targetLanguage: string;
}): Promise<{ translatedText: string; usedOnlineModel: boolean; targetLanguage: string; note: string }> {
  const text = String(params.text || "").trim();
  const targetLanguage = String(params.targetLanguage || "English").trim();
  if (!text) throw new Error("Text to translate is required.");

  const routing = resolveModelCandidates({
    hasImages: false,
    needsDeepThinking: false,
    isCoding: false,
    forceOffline: isOfflinePolicyActive(),
  });
  const primary = routing.candidates[0];
  if (primary) {
    try {
      const out = await executeStructuredProviderTurn({
        provider: primary.provider,
        model: primary.model,
        systemInstruction: `Translate the user's text accurately into ${targetLanguage}. Return only the translation.`,
        messages: [{ role: "user", content: text.slice(0, 4000) }],
      });
      return {
        translatedText: out.trim(),
        usedOnlineModel: true,
        targetLanguage,
        note: `Translated using ${primary.providerName} (${primary.model}).`,
      };
    } catch {
      // fall through
    }
  }

  return {
    translatedText: text,
    usedOnlineModel: false,
    targetLanguage,
    note: `No online LLM or Ollama model is connected for full ${targetLanguage} neural translation; original text returned unchanged.`,
  };
}
