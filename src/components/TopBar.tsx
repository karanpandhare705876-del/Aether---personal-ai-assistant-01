import React from "react";
import {
  ArrowLeft,
  Settings,
} from "lucide-react";
import { ActivePage, ChatbotWorkspaceTab, CoreVisualMode } from "../types/aether";
import { AetherLogo } from "./AetherLogo";

interface TopBarProps {
  activePage: ActivePage;
  coreMode?: CoreVisualMode;
  workspaceTab?: ChatbotWorkspaceTab;
  onSelectWorkspaceTab?: (tab: ChatbotWorkspaceTab) => void;
  onNavigate: (page: ActivePage) => void;
  onBack?: () => void;
  onToggleIdentity?: () => void;
  onToggleSidebar?: () => void;
  sidebarOpen?: boolean;
  onToggleChatbotMenu?: () => void;
  onTriggerSearch?: () => void;
  onNewConversation?: () => void;
  isFullScreen?: boolean;
  onToggleFullScreen?: () => void;
  onOpenDashboardSettings?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activePage,
  coreMode = "core",
  workspaceTab = "chat",
  onNavigate,
  onBack,
  onToggleIdentity,
  onToggleSidebar,
  sidebarOpen = false,
  onToggleChatbotMenu,
  onTriggerSearch,
  onNewConversation,
  isFullScreen = false,
  onOpenDashboardSettings,
}) => {
  const isChatbot = activePage === "chatbot";
  const isDashboard = activePage === "dashboard";
  if (isDashboard) {
    return null;
  }
  const showTopLeftBack = !(isChatbot && workspaceTab === "chat");
  const brandTitle = isChatbot
    ? "AERIS"
    : coreMode === "hologram"
    ? "AERIS"
    : "AETHER";

  const handleBrandClick = () => {
    if (isDashboard && onToggleIdentity) {
      onToggleIdentity();
      return;
    }
    onNavigate("dashboard");
  };

  return (
    <header className="sticky top-0 z-30 w-full shrink-0 border-b border-white/[0.06] bg-black">
      <div
        className={`flex h-[56px] w-full items-center justify-between gap-2 px-3 sm:px-5 ${
          isFullScreen ? "max-w-none" : "mx-auto max-w-[1440px]"
        }`}
      >
        {/* Left: Back (non-chat tabs) + Enlarged Menu Button (Chatbot) + Glowing Orb & Brand Name */}
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          {showTopLeftBack && (
            <button
              type="button"
              onClick={() => (onBack ? onBack() : onNavigate("dashboard"))}
              data-testid={isChatbot ? "chatbot-back-btn" : "topbar-back-btn"}
              aria-label="Back to Dashboard"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-neutral-800 bg-neutral-950 text-white hover:border-neutral-600 hover:bg-neutral-900 transition-colors duration-150 shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}

          {isChatbot && workspaceTab === "chat" && onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              data-testid="topbar-sidebar-toggle-btn"
              aria-label="Toggle workspace sidebar"
              title={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
              className={`inline-flex h-11 w-11 items-center justify-center rounded-full border transition-colors shrink-0 cursor-pointer ${
                sidebarOpen
                  ? "border-sky-400/60 bg-sky-500/15 text-white"
                  : "border-white/10 bg-[#1b1b1f] text-white hover:border-white/25 hover:bg-[#25252b]"
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                className="h-6 w-6"
                aria-hidden="true"
              >
                <line x1="4" y1="9" x2="20" y2="9" />
                <line x1="4" y1="15" x2="14" y2="15" />
              </svg>
            </button>
          )}

          {!isChatbot && (
            <button
              type="button"
              onClick={handleBrandClick}
              data-testid="topbar-identity-btn"
              aria-label={
                isDashboard
                  ? brandTitle === "AETHER"
                    ? "Switch to AERIS hologram"
                    : "Switch to AETHER Core and hologram"
                  : "AETHER Dashboard"
              }
              className="flex min-h-[42px] items-center gap-2.5 shrink-0 rounded-full px-0.5 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer group"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full border border-sky-400/55 bg-[#040914] p-0.5 shadow-[0_0_14px_rgba(56,189,248,0.28)] transition-transform duration-150 group-hover:scale-105 shrink-0">
                <AetherLogo className="h-full w-full" />
              </span>
              <span className="font-display text-base sm:text-lg font-semibold tracking-wider text-white whitespace-nowrap">
                {brandTitle}
              </span>
            </button>
          )}
        </div>

        {/* Right on Dashboard: Settings Icon */}
        {isDashboard && onOpenDashboardSettings && (
          <button
            type="button"
            onClick={onOpenDashboardSettings}
            data-testid="topbar-settings-btn"
            aria-label="Open Settings"
            title="Settings"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-purple-500/50 bg-purple-950/35 text-purple-200 hover:border-purple-400 hover:bg-purple-900/50 hover:text-white shadow-[0_0_16px_rgba(168,85,247,0.25)] transition-all duration-150 shrink-0 cursor-pointer"
          >
            <Settings className="h-5 w-5" />
          </button>
        )}

        {/* Right on Chatbot Page: AERIS Title + Glowing Logo Orb grouped cleanly on the far right */}
        {isChatbot && (
          <button
            type="button"
            onClick={handleBrandClick}
            data-testid="topbar-identity-btn"
            aria-label="Back to AETHER Dashboard"
            title="Back to AETHER Dashboard"
            className="flex min-h-[44px] items-center gap-2.5 shrink-0 rounded-full pl-2 pr-0.5 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer group"
          >
            <span className="font-display text-base sm:text-lg font-semibold tracking-wider text-white whitespace-nowrap">
              {brandTitle}
            </span>
            <span className="flex h-11 w-11 items-center justify-center rounded-full border border-sky-400/55 bg-[#040914] p-0.5 shadow-[0_0_14px_rgba(56,189,248,0.28)] transition-transform duration-150 group-hover:scale-105 shrink-0">
              <AetherLogo className="h-full w-full" />
            </span>
          </button>
        )}
      </div>
    </header>
  );
};


