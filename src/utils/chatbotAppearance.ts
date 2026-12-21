import type { CSSProperties } from "react";

export const CHATBOT_DISPLAY_STORAGE_KEY = "aether_chatbot_display_level_v1";
export const DEFAULT_CHATBOT_DISPLAY_LEVEL = 40;

export const CHATBOT_OPACITY_STORAGE_KEY = "aether_chatbot_bg_opacity_v1";
export const DEFAULT_CHATBOT_BG_OPACITY = 96;

export const CHATBOT_APPEARANCE_CHANGE_EVENT = "aether:chatbot-appearance-change";

export interface ChatbotAppearanceState {
  displaySize: number;
  backgroundOpacity: number;
}

export function clampChatbotDisplayLevel(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_CHATBOT_DISPLAY_LEVEL;
  return Math.min(100, Math.max(0, Math.round(val)));
}

export function clampChatbotOpacity(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_CHATBOT_BG_OPACITY;
  return Math.min(100, Math.max(0, Math.round(val)));
}

export function loadChatbotDisplayLevel(): number {
  try {
    const raw = localStorage.getItem(CHATBOT_DISPLAY_STORAGE_KEY);
    if (raw === null || raw.trim() === "") return DEFAULT_CHATBOT_DISPLAY_LEVEL;
    return clampChatbotDisplayLevel(Number(raw));
  } catch {
    return DEFAULT_CHATBOT_DISPLAY_LEVEL;
  }
}

export function saveChatbotDisplayLevel(val: number): number {
  const clamped = clampChatbotDisplayLevel(val);
  try {
    localStorage.setItem(CHATBOT_DISPLAY_STORAGE_KEY, String(clamped));
  } catch {
    // Ignore storage failures
  }
  dispatchAppearanceUpdate();
  return clamped;
}

export function loadChatbotOpacity(): number {
  try {
    const raw = localStorage.getItem(CHATBOT_OPACITY_STORAGE_KEY);
    if (raw === null || raw.trim() === "") return DEFAULT_CHATBOT_BG_OPACITY;
    return clampChatbotOpacity(Number(raw));
  } catch {
    return DEFAULT_CHATBOT_BG_OPACITY;
  }
}

export function saveChatbotOpacity(val: number): number {
  const clamped = clampChatbotOpacity(val);
  try {
    localStorage.setItem(CHATBOT_OPACITY_STORAGE_KEY, String(clamped));
  } catch {
    // Ignore storage failures
  }
  dispatchAppearanceUpdate();
  return clamped;
}

export function resetChatbotAppearance(): ChatbotAppearanceState {
  const next: ChatbotAppearanceState = {
    displaySize: DEFAULT_CHATBOT_DISPLAY_LEVEL,
    backgroundOpacity: DEFAULT_CHATBOT_BG_OPACITY,
  };
  try {
    localStorage.setItem(CHATBOT_DISPLAY_STORAGE_KEY, String(next.displaySize));
    localStorage.setItem(CHATBOT_OPACITY_STORAGE_KEY, String(next.backgroundOpacity));
  } catch {
    // Ignore storage failures
  }
  dispatchAppearanceUpdate();
  return next;
}

function dispatchAppearanceUpdate(): void {
  if (typeof window === "undefined") return;
  const detail: ChatbotAppearanceState = {
    displaySize: loadChatbotDisplayLevel(),
    backgroundOpacity: loadChatbotOpacity(),
  };
  window.dispatchEvent(
    new CustomEvent<ChatbotAppearanceState>(CHATBOT_APPEARANCE_CHANGE_EVENT, { detail })
  );
}

export function describeChatbotDisplayLevel(
  level: number
): "Compact" | "Medium" | "Expanded" | "Full Screen" {
  const clamped = clampChatbotDisplayLevel(level);
  if (clamped <= 20) return "Compact";
  if (clamped <= 55) return "Medium";
  if (clamped <= 85) return "Expanded";
  return "Full Screen";
}

export function describeChatbotOpacity(
  opacityPercent: number
): "Transparent" | "Translucent" | "Balanced" | "Opaque" {
  const clamped = clampChatbotOpacity(opacityPercent);
  if (clamped <= 15) return "Transparent";
  if (clamped <= 45) return "Translucent";
  if (clamped <= 80) return "Balanced";
  return "Opaque";
}

/**
 * Returns background-only styling so message text, icons, buttons, and inputs
 * remain fully opaque and readable even when background opacity is 0%.
 */
export function getChatbotPanelBackgroundStyle(opacityPercent: number): CSSProperties {
  const clamped = clampChatbotOpacity(opacityPercent);
  const alpha = clamped / 100;
  const borderAlpha = Math.max(0.26, Math.min(0.45, alpha * 0.45));
  const shadowAlpha = Math.max(0.18, Math.min(0.85, alpha * 0.85));
  return {
    backgroundColor: `rgba(5, 10, 22, ${alpha.toFixed(2)})`,
    borderColor: `rgba(56, 189, 248, ${borderAlpha.toFixed(2)})`,
    boxShadow: `0 12px 34px rgba(0, 0, 0, ${shadowAlpha.toFixed(2)})`,
    backdropFilter: clamped > 0 && clamped < 98 ? "blur(10px)" : undefined,
    WebkitBackdropFilter: clamped > 0 && clamped < 98 ? "blur(10px)" : undefined,
  };
}

export function getChatbotInputBackgroundStyle(opacityPercent: number): CSSProperties {
  const clamped = clampChatbotOpacity(opacityPercent);
  const alpha = Math.max(0.28, Math.min(0.92, (clamped / 100) * 0.92));
  return {
    backgroundColor: `rgba(2, 6, 16, ${alpha.toFixed(2)})`,
  };
}
