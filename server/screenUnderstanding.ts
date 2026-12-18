import { analyzeImageBinary } from "./visionAndImageEngine.ts";

export interface ScreenNodeSummary {
  className: string;
  viewId: string;
  text: string;
  contentDescription: string;
  hint: string;
  clickable: boolean;
  editable: boolean;
  scrollable: boolean;
  bounds?: number[];
}

export interface ScreenAnalysisResult {
  ok: boolean;
  packageName?: string;
  detectedAppName?: string;
  screenSummary: string;
  blockedBySecurityGate: boolean;
  securityGateReason?: string;
  interactiveTargets: Array<{
    label: string;
    kind: "button" | "input" | "scrollable";
    viewId?: string;
  }>;
  recommendedNextAction?: {
    action: "click_text" | "type_into" | "scroll_down" | "confirm" | "user_assist";
    target?: string;
    reason: string;
  };
  visualTelemetry?: {
    width: number;
    height: number;
    brightness: string;
    orientation: string;
  };
  userAssistedFallback?: string;
}

const SENSITIVE_GATE_RE =
  /\b(password|passcode|pin|otp|one[- ]time|verification\s+code|enter\s+code|captcha|i'?m\s+not\s+a\s+robot|two[- ]factor|2fa|sign\s+in|log\s+in|allow\s+.*\s+to\s+access|permission)\b/i;

function inferAppNameFromPackage(pkg?: string): string | undefined {
  if (!pkg) return undefined;
  const p = pkg.toLowerCase();
  if (p.includes("instagram")) return "Instagram";
  if (p.includes("youtube")) return "YouTube";
  if (p.includes("whatsapp")) return "WhatsApp";
  if (p.includes("google.android.gm")) return "Gmail";
  if (p.includes("telegram")) return "Telegram";
  if (p.includes("maps")) return "Google Maps";
  if (p.includes("photos")) return "Google Photos";
  if (p.includes("chrome")) return "Google Chrome";
  if (p.includes("settings")) return "Android Settings";
  return pkg;
}

export function analyzeScreenContext(params: {
  hierarchyJson?: string;
  screenshotDataUrl?: string;
  currentGoal?: string;
  currentStepCode?: string;
}): ScreenAnalysisResult {
  let pkg = "";
  let nodes: ScreenNodeSummary[] = [];
  let hasSensitiveGate = false;
  let securityGateReason: string | undefined;

  if (params.hierarchyJson && params.hierarchyJson.trim()) {
    try {
      const parsed = JSON.parse(params.hierarchyJson) as {
        ok?: boolean;
        packageName?: string;
        hasSensitiveGate?: boolean;
        hasPasswordField?: boolean;
        hasOtpOrCaptcha?: boolean;
        nodes?: ScreenNodeSummary[];
      };
      pkg = parsed.packageName || "";
      nodes = Array.isArray(parsed.nodes) ? parsed.nodes : [];
      if (parsed.hasPasswordField) {
        hasSensitiveGate = true;
        securityGateReason = "Password or credential field detected — AETHER never fills or bypasses logins.";
      } else if (parsed.hasOtpOrCaptcha || parsed.hasSensitiveGate) {
        hasSensitiveGate = true;
        securityGateReason = "Login, OTP, CAPTCHA, or system permission prompt detected — requires manual user completion.";
      }
    } catch {
      // Treat as raw text description if not JSON
    }
  }

  const interactiveTargets: ScreenAnalysisResult["interactiveTargets"] = [];
  for (const n of nodes) {
    const label = (n.text || n.contentDescription || n.hint || n.viewId || "").trim();
    if (!label) continue;
    if (SENSITIVE_GATE_RE.test(label) && !hasSensitiveGate) {
      hasSensitiveGate = true;
      securityGateReason = `Sensitive screen gate ("${label.slice(0, 40)}") detected — AETHER pauses for manual user handling.`;
    }
    if (n.editable) {
      interactiveTargets.push({ label, kind: "input", viewId: n.viewId || undefined });
    } else if (n.clickable) {
      interactiveTargets.push({ label, kind: "button", viewId: n.viewId || undefined });
    } else if (n.scrollable) {
      interactiveTargets.push({ label: label || "Scrollable container", kind: "scrollable" });
    }
  }

  let visualTelemetry: ScreenAnalysisResult["visualTelemetry"];
  if (params.screenshotDataUrl && params.screenshotDataUrl.trim()) {
    try {
      const vision = analyzeImageBinary({ dataUrl: params.screenshotDataUrl });
      if (vision.width && vision.height) {
        visualTelemetry = {
          width: vision.width,
          height: vision.height,
          brightness: vision.pixelTelemetry?.brightnessLabel || "balanced",
          orientation:
            vision.width > vision.height
              ? "landscape"
              : vision.width < vision.height
              ? "portrait"
              : "square",
        };
      }
    } catch {
      // Non-fatal visual metadata parse
    }
  }

  const detectedAppName = inferAppNameFromPackage(pkg);
  const goalLower = (params.currentGoal || "").toLowerCase();

  let recommendedNextAction: ScreenAnalysisResult["recommendedNextAction"];
  if (hasSensitiveGate) {
    recommendedNextAction = {
      action: "user_assist",
      reason: securityGateReason || "Manual user input required for security gate.",
    };
  } else if (interactiveTargets.length > 0) {
    // Match target relevant to current goal/step
    const stepLower = (params.currentStepCode || "").toLowerCase();
    const keywords: string[] = [];
    if (goalLower.includes("dp") || goalLower.includes("profile") || stepLower.includes("profile")) {
      keywords.push("profile", "edit profile", "change profile photo", "change photo", "choose from library", "done", "save");
    }
    if (goalLower.includes("gmail") || goalLower.includes("email") || stepLower.includes("compose")) {
      keywords.push("compose", "to", "subject", "compose email", "send");
    }
    if (goalLower.includes("youtube") || goalLower.includes("search") || stepLower.includes("search")) {
      keywords.push("search", "search youtube");
    }
    let bestMatch: { target: (typeof interactiveTargets)[number]; score: number } | null = null;
    for (const t of interactiveTargets) {
      const labelLower = t.label.toLowerCase();
      let score = 0;
      if (goalLower) {
        if (labelLower === goalLower) score = Math.max(score, 100);
        else if (labelLower.includes(goalLower)) score = Math.max(score, 80 + goalLower.length);
        else if (goalLower.includes(labelLower)) score = Math.max(score, 40 + labelLower.length);
      }
      for (const kw of keywords) {
        if (labelLower === kw) score = Math.max(score, 60 + kw.length);
        else if (labelLower.includes(kw)) score = Math.max(score, 20 + kw.length);
      }
      if (score > 0 && (!bestMatch || score > bestMatch.score)) {
        bestMatch = { target: t, score };
      }
    }
    const matchedBtn = bestMatch?.target;
    if (matchedBtn) {
      recommendedNextAction = {
        action: matchedBtn.kind === "input" ? "type_into" : "click_text",
        target: matchedBtn.label,
        reason: `Found matching UI element "${matchedBtn.label}" for active goal.`,
      };
    } else {
      const firstInput = interactiveTargets.find((t) => t.kind === "input");
      const firstBtn = interactiveTargets.find((t) => t.kind === "button");
      if (firstInput && (goalLower.includes("type") || goalLower.includes("search"))) {
        recommendedNextAction = {
          action: "type_into",
          target: firstInput.label,
          reason: `Focused editable input "${firstInput.label}".`,
        };
      } else if (firstBtn) {
        recommendedNextAction = {
          action: "click_text",
          target: firstBtn.label,
          reason: `Interactive target "${firstBtn.label}" visible on screen.`,
        };
      }
    }
  } else if (visualTelemetry) {
    recommendedNextAction = {
      action: "user_assist",
      reason: `Captured permitted ${visualTelemetry.width}x${visualTelemetry.height} (${visualTelemetry.orientation}) screen visual. Enable Accessibility Service for structured element targeting.`,
    };
  }

  const screenSummary = hasSensitiveGate
    ? `Security gate active${detectedAppName ? ` in ${detectedAppName}` : ""}: ${securityGateReason}`
    : nodes.length > 0
    ? `${detectedAppName || "Active app"} screen analyzed: ${interactiveTargets.length} interactive elements detected.`
    : visualTelemetry
    ? `Visual screenshot analyzed (${visualTelemetry.width}x${visualTelemetry.height}, ${visualTelemetry.brightness}).`
    : "No Accessibility UI hierarchy or permitted screenshot received yet.";

  return {
    ok: nodes.length > 0 || Boolean(visualTelemetry),
    packageName: pkg || undefined,
    detectedAppName,
    screenSummary,
    blockedBySecurityGate: hasSensitiveGate,
    securityGateReason,
    interactiveTargets: interactiveTargets.slice(0, 24),
    recommendedNextAction,
    visualTelemetry,
    userAssistedFallback: hasSensitiveGate
      ? "Complete login / OTP / CAPTCHA / permission manually in the app, then tap Resume Automation."
      : nodes.length === 0 && !visualTelemetry
      ? "Enable 'AETHER Mobile Automation' in Android Accessibility Settings (or attach a permitted screenshot) to inspect live UI elements."
      : undefined,
  };
}
