import React from "react";
import { Eye, EyeOff, Maximize2, Moon, Sun, Type } from "lucide-react";
import {
  clampChatbotDisplayLevel,
  clampChatbotOpacity,
} from "../utils/chatbotAppearance";
import {
  type AppDisplaySettings,
  DISPLAY_SCALE_MAX,
  DISPLAY_SCALE_MIN,
  HOLOGRAM_BRIGHTNESS_MAX,
  HOLOGRAM_BRIGHTNESS_MIN,
  clampDisplayScale,
  clampHologramBrightness,
} from "../utils/displaySettings";

interface DisplayAppearanceCardProps {
  backgroundOpacity: number;
  displaySize: number;
  onChangeOpacity: (next: number) => void;
  onChangeDisplaySize: (next: number) => void;
  displaySettings?: AppDisplaySettings;
  onUpdateDisplaySettings?: (next: AppDisplaySettings) => void;
}

export const DisplayAppearanceCard: React.FC<DisplayAppearanceCardProps> = ({
  backgroundOpacity,
  displaySize,
  onChangeOpacity,
  onChangeDisplaySize,
  displaySettings,
  onUpdateDisplaySettings,
}) => {
  const safeOpacity = clampChatbotOpacity(backgroundOpacity);
  const safeSize = clampChatbotDisplayLevel(displaySize);
  const isDark = (displaySettings?.theme ?? "dark") === "dark";
  const scalePct = Math.round(
    clampDisplayScale(displaySettings?.displayScale ?? 1) * 100
  );
  const brightnessPct = Math.round(
    clampHologramBrightness(displaySettings?.hologramBrightness ?? 1) * 100
  );
  const holoVisible = displaySettings?.hologramVisible ?? true;

  return (
    <div
      data-testid="settings-display-appearance-card"
      className="rounded-xl border border-sky-500/35 bg-[#060b18] p-3.5 space-y-4"
    >
      {displaySettings && onUpdateDisplaySettings && (
        <>
          {/* Theme Mode */}
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-sky-100">
              {isDark ? (
                <Moon className="h-3.5 w-3.5 text-sky-300 shrink-0" />
              ) : (
                <Sun className="h-3.5 w-3.5 text-amber-300 shrink-0" />
              )}
              <span>Theme Mode</span>
            </span>
            <div className="inline-flex rounded-lg border border-neutral-800 bg-black/70 p-0.5">
              <button
                type="button"
                data-testid="settings-theme-dark-btn"
                onClick={() =>
                  onUpdateDisplaySettings({ ...displaySettings, theme: "dark" })
                }
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                  isDark
                    ? "bg-sky-500/25 text-sky-100"
                    : "text-neutral-400 hover:text-white"
                }`}
              >
                Dark
              </button>
              <button
                type="button"
                data-testid="settings-theme-light-btn"
                onClick={() =>
                  onUpdateDisplaySettings({ ...displaySettings, theme: "light" })
                }
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                  !isDark
                    ? "bg-amber-400/25 text-amber-100"
                    : "text-neutral-400 hover:text-white"
                }`}
              >
                Light
              </button>
            </div>
          </div>

          {/* App Display Size / Scale */}
          <div className="space-y-2 border-t border-neutral-800/90 pt-3.5">
            <label
              htmlFor="app-display-scale-slider"
              className="flex items-center justify-between text-xs font-medium text-sky-100"
            >
              <span className="inline-flex items-center gap-2">
                <Type className="h-3.5 w-3.5 text-sky-300 shrink-0" />
                <span>Display Size</span>
              </span>
              <span className="font-mono text-[11px] text-sky-300 tabular-nums">
                {scalePct}%
              </span>
            </label>
            <input
              id="app-display-scale-slider"
              type="range"
              data-testid="settings-display-scale-slider"
              min={Math.round(DISPLAY_SCALE_MIN * 100)}
              max={Math.round(DISPLAY_SCALE_MAX * 100)}
              step={5}
              value={scalePct}
              onChange={(e) =>
                onUpdateDisplaySettings({
                  ...displaySettings,
                  displayScale: clampDisplayScale(Number(e.target.value) / 100),
                })
              }
              aria-label="App display size"
              className="w-full cursor-pointer accent-sky-400"
            />
          </div>

          {/* Hologram Brightness */}
          <div className="space-y-2 border-t border-neutral-800/90 pt-3.5">
            <label
              htmlFor="hologram-brightness-slider"
              className="flex items-center justify-between text-xs font-medium text-sky-100"
            >
              <span className="inline-flex items-center gap-2">
                <Sun className="h-3.5 w-3.5 text-sky-300 shrink-0" />
                <span>Hologram Brightness</span>
              </span>
              <span className="font-mono text-[11px] text-sky-300 tabular-nums">
                {brightnessPct}%
              </span>
            </label>
            <input
              id="hologram-brightness-slider"
              type="range"
              data-testid="settings-hologram-brightness-slider"
              min={Math.round(HOLOGRAM_BRIGHTNESS_MIN * 100)}
              max={Math.round(HOLOGRAM_BRIGHTNESS_MAX * 100)}
              step={5}
              value={brightnessPct}
              onChange={(e) =>
                onUpdateDisplaySettings({
                  ...displaySettings,
                  hologramBrightness: clampHologramBrightness(
                    Number(e.target.value) / 100
                  ),
                })
              }
              aria-label="Hologram brightness"
              className="w-full cursor-pointer accent-sky-400"
            />
          </div>

          {/* Hologram Visibility */}
          <div className="flex items-center justify-between gap-2 border-t border-neutral-800/90 pt-3.5">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-sky-100">
              {holoVisible ? (
                <Eye className="h-3.5 w-3.5 text-sky-300 shrink-0" />
              ) : (
                <EyeOff className="h-3.5 w-3.5 text-neutral-400 shrink-0" />
              )}
              <span>Hologram / Core Visibility</span>
            </span>
            <button
              type="button"
              data-testid="settings-hologram-visibility-btn"
              onClick={() =>
                onUpdateDisplaySettings({
                  ...displaySettings,
                  hologramVisible: !holoVisible,
                })
              }
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                holoVisible
                  ? "border-sky-400/50 bg-sky-500/20 text-sky-100"
                  : "border-neutral-700 bg-neutral-900 text-neutral-300 hover:border-sky-400"
              }`}
            >
              {holoVisible ? "Visible" : "Hidden"}
            </button>
          </div>
        </>
      )}

      {/* Chatbot Visibility & Opacity */}
      <div
        className={`space-y-2.5 ${
          displaySettings && onUpdateDisplaySettings
            ? "border-t border-neutral-800/90 pt-3.5"
            : ""
        }`}
      >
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
