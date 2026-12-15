import React from "react";
import { MessageSquare, ArrowRight } from "lucide-react";

interface DashboardWorkspaceLinksProps {
  onOpenChatbot: () => void;
}

export const DashboardWorkspaceLinks: React.FC<DashboardWorkspaceLinksProps> = ({
  onOpenChatbot,
}) => {
  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 pt-10 pb-8 sm:px-6 sm:pt-12">
      <button
        type="button"
        onClick={onOpenChatbot}
        aria-label="Open AERIS Chatbot"
        className="flex min-h-[42px] w-full items-center justify-between gap-2.5 rounded-xl border border-neutral-800 bg-[#09090b] px-3 py-1.5 sm:px-4 text-left hover:border-neutral-500 hover:bg-neutral-950 transition-colors cursor-pointer group"
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-6 w-6 items-center justify-center rounded-md border border-neutral-800 bg-black text-white shrink-0">
            <MessageSquare className="h-3.5 w-3.5" />
          </div>
          <div className="flex items-baseline gap-2 min-w-0">
            <h2 className="font-display text-xs font-semibold text-white leading-none shrink-0">
              Chatbot
            </h2>
            <p className="text-[10px] text-neutral-400 truncate leading-none">
              Chat with AERIS
            </p>
          </div>
        </div>

        <span className="inline-flex min-h-[26px] items-center gap-1 rounded-md border border-neutral-700 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-black group-hover:bg-neutral-200 transition-colors shrink-0">
          <span>Open</span>
          <ArrowRight className="h-3 w-3" />
        </span>
      </button>
    </div>
  );
};
