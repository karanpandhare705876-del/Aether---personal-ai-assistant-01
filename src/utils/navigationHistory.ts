import { ActivePage, ChatbotWorkspaceTab } from "../types/aether";

export const VALID_CHATBOT_TABS: readonly ChatbotWorkspaceTab[] = [
  "chat",
  "agent",
  "ide",
  "intelligence",
  "cognitive",
  "acquisition",
  "images",
  "library",
  "projects",
  "models",
  "integrations",
  "datacenter",
  "hub",
  "more",
];

export interface AetherHistoryState {
  aetherNav: true;
  isBase: boolean;
  page: ActivePage;
  tab: ChatbotWorkspaceTab;
}

export function isValidChatbotTab(raw?: string | null): raw is ChatbotWorkspaceTab {
  if (!raw) return false;
  return (VALID_CHATBOT_TABS as readonly string[]).includes(raw);
}

export function parseLocationHash(rawHash: string): {
  page: ActivePage;
  tab: ChatbotWorkspaceTab;
} {
  const clean = rawHash.replace(/^#/, "").trim().toLowerCase();
  if (!clean || clean === "dashboard") {
    return { page: "dashboard", tab: "chat" };
  }
  if (clean === "voice") {
    return { page: "voice", tab: "chat" };
  }
  if (clean === "chatbot") {
    return { page: "chatbot", tab: "chat" };
  }
  if (clean.startsWith("chatbot/")) {
    const maybeTab = clean.slice("chatbot/".length);
    return {
      page: "chatbot",
      tab: isValidChatbotTab(maybeTab) ? maybeTab : "chat",
    };
  }
  if (isValidChatbotTab(clean)) {
    return { page: "chatbot", tab: clean };
  }
  return { page: "dashboard", tab: "chat" };
}

export function buildLocationHash(
  page: ActivePage,
  tab: ChatbotWorkspaceTab = "chat"
): string {
  if (page === "voice") return "#voice";
  if (page === "chatbot") {
    return tab && tab !== "chat" ? `#chatbot/${tab}` : "#chatbot";
  }
  return "#dashboard";
}

export function createHistoryState(
  page: ActivePage,
  tab: ChatbotWorkspaceTab = "chat",
  isBase = page === "dashboard"
): AetherHistoryState {
  return {
    aetherNav: true,
    isBase,
    page,
    tab: page === "chatbot" ? tab : "chat",
  };
}
