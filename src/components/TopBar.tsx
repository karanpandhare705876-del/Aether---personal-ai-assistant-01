import React from "react";
import {
  ArrowLeft,
  PanelLeft,
  Search,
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
  onToggleChatbotSearch?: () => void;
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
  onToggleChatbotSearch,
  onOpenDashboardSettings,
}) => {
  const isChatbot = activePage === "chatbot";
  const isDashboard = activePage === "dashboard";
  const showTopLeftBack = !isDashboard && !(isChatbot && workspaceTab === "chat");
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
    <header className="sticky top-0 z-30 w-full shrink-0 bg-black">
      <div className="mx-auto flex h-[56px] w-full max-w-[1440px] items-center justify-between gap-2 px-3 sm:px-6">
        {/* Left: Arrow-only Back (Voice + subpages) + Logo & AI Name */}
        <div className="flex items-center gap-2 min-w-0">
          {showTopLeftBack && (
            <button
              type="button"
              onClick={() => (onBack ? onBack() : onNavigate("dashboard"))}
              data-testid={isChatbot ? "chatbot-back-btn" : "topbar-back-btn"}
              aria-label="Back to Dashboard"
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-neutral-800 bg-neutral-950 text-white hover:border-neutral-600 hover:bg-neutral-900 transition-colors duration-150 shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}

          <button
            type="button"
            onClick={handleBrandClick}
            data-testid="topbar-identity-btn"
            aria-label={
              isDashboard
                ? brandTitle === "AETHER"
                  ? "Switch to AERIS hologram"
                  : "Switch to AETHER Core and hologram"
                : isChatbot
                ? "AERIS Chatbot Home"
                : "AETHER Dashboard"
            }
            className="flex min-h-[40px] items-center gap-2.5 shrink-0 rounded-xl px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer group"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-sky-500/40 bg-[#040914] p-0.5 transition-transform duration-150 group-hover:scale-105">
              <AetherLogo className="h-full w-full" />
            </span>
            <span className="font-display text-base sm:text-lg font-semibold tracking-wider text-white">
              {brandTitle}
            </span>
          </button>
        </div>

        {/* Right on First Page: Purple-styled Settings Icon opposite Logo & AI Name */}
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

        {/* Right on Chatbot Page: Search icon ONLY inside open menu/desktop, plus mobile Sidebar toggle */}
        {isChatbot && (
          <div className="flex items-center gap-2 shrink-0">
            {onToggleChatbotSearch && (
              <button
                type="button"
                onClick={onToggleChatbotSearch}
                data-testid="topbar-search-btn"
                aria-label="Search chats"
                title="Search"
                className={`${
                  sidebarOpen ? "inline-flex" : "hidden md:inline-flex"
                } h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#1c1c1e] text-neutral-200 hover:border-white/35 hover:bg-neutral-800 hover:text-white transition-colors shrink-0 cursor-pointer`}
              >
                <Search className="h-4 w-4" />
              </button>
            )}
            {onToggleSidebar && (
              <button
                type="button"
                onClick={onToggleSidebar}
                data-testid="topbar-sidebar-toggle-btn"
                aria-label="Toggle workspace sidebar"
                className="md:hidden inline-flex h-11 w-11 items-center justify-center rounded-full border border-neutral-700 bg-neutral-950 text-white hover:border-neutral-500 hover:bg-neutral-900 transition-colors shrink-0 cursor-pointer"
              >
                <PanelLeft className="h-5 w-5" />
              </button>
            )}
          </div>
        )}
      </div>
    </header>
  );
};


