import React from "react";
import { Eye, Maximize2 } from "lucide-react";
import {
  clampChatbotDisplayLevel,
  clampChatbotOpacity,
} from "../utils/chatbotAppearance";

interface DisplayAppearanceCardProps {
  backgroundOpacity: number;
  displaySize: number;
  onChangeOpacity: (next: number) => void;
  onChangeDisplaySize: (next: number) => void;
}

export const DisplayAppearanceCard: React.FC<DisplayAppearanceCardProps> = ({
  backgroundOpacity,
  displaySize,
  onChangeOpacity,
  onChangeDisplaySize,
}) => {
  const safeOpacity = clampChatbotOpacity(backgroundOpacity);
  const safeSize = clampChatbotDisplayLevel(displaySize);

  return (
    <div
      data-testid="settings-display-appearance-card"
      className="rounded-xl border border-sky-500/35 bg-[#060b18] p-3.5 space-y-4"
    >
      {/* Chatbot Visibility & Opacity */}
      <div className="space-y-2.5">
        <label
          htmlFor="chatbot-opacity-slider"
          className="inline-flex items-center gap-2 text-xs font-medium text-sky-100"
        >
          <Eye className="h-3.5 w-3.5 text-sky-300 shrink-0" />
          <span>Chatbot Visibility &amp; Opacity</span>
        </label>

        <input
          id="chatbot-opacity-slider"
          type="range"
          data-testid="settings-chatbot-opacity-slider"
          min={0}
          max={100}
          step={1}
          value={safeOpacity}
          onChange={(e) => onChangeOpacity(clampChatbotOpacity(Number(e.target.value)))}
          aria-label="Chatbot background visibility and opacity"
          className="w-full cursor-pointer accent-sky-400"
        />
      </div>

      {/* Chatbot Display Size */}
      <div className="space-y-2.5 border-t border-neutral-800/90 pt-3.5">
        <label
          htmlFor="chatbot-size-slider"
          className="inline-flex items-center gap-2 text-xs font-medium text-sky-100"
        >
          <Maximize2 className="h-3.5 w-3.5 text-sky-300 shrink-0" />
          <span>Chatbot Display Size</span>
        </label>

        <input
          id="chatbot-size-slider"
          type="range"
          data-testid="settings-chatbot-size-slider"
          min={0}
          max={100}
          step={1}
          value={safeSize}
          onChange={(e) => onChangeDisplaySize(clampChatbotDisplayLevel(Number(e.target.value)))}
          aria-label="Chatbot display size"
          className="w-full cursor-pointer accent-sky-400"
        />
      </div>
    </div>
  );
};
