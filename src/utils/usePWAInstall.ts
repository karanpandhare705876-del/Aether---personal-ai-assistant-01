import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export function detectRuntimePlatform(): {
  platform: "desktop-electron" | "android-native" | "ios-safari" | "web";
  os: "windows" | "macos" | "linux" | "android" | "ios" | "unknown";
  isStandalone: boolean;
} {
  if (typeof window === "undefined") {
    return { platform: "web", os: "unknown", isStandalone: false };
  }
  const win = window as unknown as {
    aetherDesktop?: { isDesktop?: boolean; platform?: string };
    AetherAndroid?: unknown;
    navigator: Navigator & { standalone?: boolean };
  };
  const ua = win.navigator.userAgent.toLowerCase();
  const isStandalone =
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    win.navigator.standalone === true;

  if (win.aetherDesktop?.isDesktop) {
    const p = (win.aetherDesktop.platform || "").toLowerCase();
    const os =
      p.includes("win") ? "windows" : p.includes("darwin") || p.includes("mac") ? "macos" : "linux";
    return { platform: "desktop-electron", os, isStandalone: true };
  }
  if (win.AetherAndroid) {
    return { platform: "android-native", os: "android", isStandalone: true };
  }
  const os = /android/.test(ua)
    ? "android"
    : /iphone|ipad|ipod/.test(ua)
    ? "ios"
    : /windows/.test(ua)
    ? "windows"
    : /macintosh|mac os x/.test(ua)
    ? "macos"
    : /linux/.test(ua)
    ? "linux"
    : "unknown";
  if (os === "ios") {
    return { platform: "ios-safari", os, isStandalone };
  }
  return { platform: "web", os, isStandalone };
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const runtime = detectRuntimePlatform();
    setIsInstalled(runtime.isStandalone);
    setIsIOS(runtime.os === "ios");

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return isOnline;
}
