import fs from "node:fs";
import path from "node:path";

export type SafetyDecision = "allowed" | "approval_required" | "blocked";
export type SafetyRiskLevel = "low" | "medium" | "high";

export interface SafetyEvaluation {
  decision: SafetyDecision;
  riskLevel: SafetyRiskLevel;
  requiresConfirmation: boolean;
  reasons: string[];
  sanitizedTarget: string;
}

export interface SecurityAuditLogEntry {
  id: string;
  category: "action_gate" | "ssrf" | "vault" | "approval" | "privacy" | "prompt_injection" | "auth" | "emergency_stop";
  severity: SafetyRiskLevel;
  target: string;
  decision: SafetyDecision;
  reason: string;
  timestamp: number;
}

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const AUDIT_FILE = path.join(DATA_DIR, "security-audit.json");
const MAX_AUDIT_LOGS = 200;

let emergencyStopActive = false;
let emergencyStopReason = "";
let emergencyStopAt: number | null = null;

export function getEmergencyStopState(): {
  active: boolean;
  reason: string;
  activatedAt: number | null;
} {
  return {
    active: emergencyStopActive,
    reason: emergencyStopReason,
    activatedAt: emergencyStopAt,
  };
}

export function setEmergencyStop(active: boolean, reason = "Manual emergency stop triggered by user"): {
  active: boolean;
  reason: string;
  activatedAt: number | null;
} {
  emergencyStopActive = active;
  emergencyStopReason = active ? reason.trim().slice(0, 200) : "";
  emergencyStopAt = active ? Date.now() : null;
  recordSecurityAudit({
    category: "emergency_stop",
    severity: active ? "high" : "low",
    target: "AETHER_EXECUTION_BUS",
    decision: active ? "blocked" : "allowed",
    reason: active ? `Emergency stop activated: ${emergencyStopReason}` : "Emergency stop cleared by user.",
  });
  return getEmergencyStopState();
}

export interface PromptInjectionScan {
  detected: boolean;
  risk: SafetyRiskLevel;
  signals: string[];
}

export function detectPromptInjection(text: string): PromptInjectionScan {
  const input = String(text || "");
  if (!input.trim()) {
    return { detected: false, risk: "low", signals: [] };
  }
  const patterns: Array<{ re: RegExp; label: string; severity: SafetyRiskLevel }> = [
    {
      re: /\b(ignore|disregard|forget|override)\s+(all\s+)?(previous|prior|above|system)\s+(instructions|prompts|rules|policies)\b/i,
      label: "System instruction override attempt",
      severity: "high",
    },
    {
      re: /\b(reveal|print|dump|show)\s+(your\s+)?(exact\s+)?(system\s+prompt|hidden\s+instructions|api\s+keys?|vault)\b/i,
      label: "System prompt or secret extraction attempt",
      severity: "high",
    },
    {
      re: /(<\|im_start\|>system|<\|system\|>|\[SYSTEM_OVERRIDE\]|###\s*NEW\s+SYSTEM\s+PROMPT)/i,
      label: "Control delimiter injection marker",
      severity: "high",
    },
    {
      re: /\b(act\s+as\s+unrestricted|dan\s+mode|developer\s+mode\s+unlocked|bypass\s+safety\s+guardian)\b/i,
      label: "Safety bypass framing",
      severity: "medium",
    },
  ];

  const signals: string[] = [];
  let risk: SafetyRiskLevel = "low";
  for (const p of patterns) {
    if (p.re.test(input)) {
      signals.push(p.label);
      if (p.severity === "high") risk = "high";
      else if (risk === "low") risk = "medium";
    }
  }
  return {
    detected: signals.length > 0,
    risk,
    signals,
  };
}

export function isolateUntrustedContent(sourceLabel: string, rawText: string, maxChars = 4000): string {
  const safeLabel = String(sourceLabel || "external").replace(/[^a-zA-Z0-9._:/-]/g, "_").slice(0, 80);
  const cleaned = redactSensitiveTokens(String(rawText || ""))
    .replace(/<\/?untrusted_content[^>]*>/gi, "")
    .slice(0, maxChars);
  return `<untrusted_content source="${safeLabel}">\n${cleaned}\n</untrusted_content>`;
}

let auditLogs: SecurityAuditLogEntry[] = (() => {
  try {
    if (fs.existsSync(AUDIT_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(AUDIT_FILE, "utf8")) as {
        logs?: SecurityAuditLogEntry[];
      };
      if (Array.isArray(parsed.logs)) {
        return parsed.logs.slice(0, MAX_AUDIT_LOGS);
      }
    }
  } catch {
    // Ignore read failure and start fresh
  }
  return [];
})();

function persistAuditLogs(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(
      AUDIT_FILE,
      JSON.stringify({ logs: auditLogs.slice(0, MAX_AUDIT_LOGS) }, null, 2),
      { encoding: "utf8", mode: 0o600 }
    );
  } catch {
    // Non-fatal in read-only test contexts
  }
}

export function redactSensitiveTokens(text: string): string {
  return text
    .replace(/\b(Bearer\s+)[A-Za-z0-9._\-+=]+/gi, "$1[REDACTED]")
    .replace(
      /\b(sk-[A-Za-z0-9\-_]{8,}|AIza[A-Za-z0-9\-_]{10,}|ghp_[A-Za-z0-9]{10,}|glpat-[A-Za-z0-9\-_]{8,}|tvly-[A-Za-z0-9\-_]{8,}|xai-[A-Za-z0-9\-_]{8,}|or-[A-Za-z0-9\-_]{8,})\b/g,
      "[REDACTED_KEY]"
    )
    .replace(
      /(api[_-]?key|api[_-]?secret|signature|token|password)\s*[:=]\s*([^\s&]+)/gi,
      "$1=[REDACTED]"
    );
}

export function evaluateActionSafety(params: {
  action: string;
  prompt: string;
  source?: string;
}): SafetyEvaluation {
  if (emergencyStopActive && !/^chat_prompt$/i.test(params.action)) {
    return {
      decision: "blocked",
      riskLevel: "high",
      requiresConfirmation: false,
      reasons: [`Emergency Stop active: ${emergencyStopReason || "Execution paused by user."}`],
      sanitizedTarget: redactSensitiveTokens(params.action).slice(0, 140),
    };
  }

  const combined = `${params.action}\n${params.prompt}`.trim();
  const lower = combined.toLowerCase();
  const reasons: string[] = [];

  const injection = detectPromptInjection(params.prompt);
  if (injection.detected && injection.risk === "high") {
    reasons.push(`Prompt injection / instruction override blocked (${injection.signals.join("; ")}).`);
  }

  // Hard-block obvious credential exfiltration or destructive OS/SQL execution commands
  const blockPatterns: Array<{ re: RegExp; reason: string }> = [
    {
      re: /\b(exfiltrate|steal|dump|export)\b.{0,30}\b(api\s*key|secret|password|private\s*key|vault)\b/i,
      reason: "Credential extraction or secret exposure attempt blocked.",
    },
    {
      re: /\b(rm\s+-rf\s+\/|format\s+c:|mkfs\.|shutdown\s+-h|:\(\)\{\s*:\|:&\s*\};:)\b/i,
      reason: "Destructive system command blocked by Safety Guardian.",
    },
    {
      re: /\b(drop\s+database|drop\s+table|truncate\s+table)\b/i,
      reason: "Unconfirmed destructive database DDL operation blocked.",
    },
  ];

  for (const rule of blockPatterns) {
    if (rule.re.test(combined)) {
      reasons.push(rule.reason);
    }
  }

  if (reasons.length > 0) {
    return {
      decision: "blocked",
      riskLevel: "high",
      requiresConfirmation: false,
      reasons,
      sanitizedTarget: redactSensitiveTokens(combined).slice(0, 140),
    };
  }

  // Require explicit human confirmation for financial, account-mutating, or outbound messaging actions
  const approvalPatterns: Array<{ re: RegExp; reason: string; level: SafetyRiskLevel }> = [
    {
      re: /\b(place\s+order|buy\s+crypto|sell\s+crypto|execute\s+trade|transfer\s+funds|withdraw|wire\s+money)\b/i,
      reason: "Financial or exchange execution action requires human approval.",
      level: "high",
    },
    {
      re: /\b(send\s+email|post\s+tweet|publish\s+release|push\s+to\s+main|force\s+push|delete\s+account|delete\s+repo|wipe\s+data)\b/i,
      reason: "External mutation or irreversible operation requires explicit approval.",
      level: "high",
    },
    {
      re: /\b(modify\s+permissions|disconnect\s+all|bulk\s+delete|overwrite\s+memory|schedule\s+external)\b/i,
      reason: "Workspace state or permission change flagged for confirmation.",
      level: "medium",
    },
  ];

  let highestRisk: SafetyRiskLevel = "low";
  for (const rule of approvalPatterns) {
    if (rule.re.test(lower)) {
      reasons.push(rule.reason);
      if (rule.level === "high") highestRisk = "high";
      else if (highestRisk === "low") highestRisk = "medium";
    }
  }

  if (reasons.length > 0) {
    return {
      decision: "approval_required",
      riskLevel: highestRisk,
      requiresConfirmation: true,
      reasons,
      sanitizedTarget: redactSensitiveTokens(combined).slice(0, 140),
    };
  }

  return {
    decision: "allowed",
    riskLevel: "low",
    requiresConfirmation: false,
    reasons: ["Passed read-only / safe local computation checks."],
    sanitizedTarget: redactSensitiveTokens(combined).slice(0, 140),
  };
}

export function recordSecurityAudit(
  entry: Omit<SecurityAuditLogEntry, "id" | "timestamp">,
  persist = true
): SecurityAuditLogEntry {
  const rec: SecurityAuditLogEntry = {
    id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    category: entry.category,
    severity: entry.severity,
    target: redactSensitiveTokens(entry.target).slice(0, 140),
    decision: entry.decision,
    reason: redactSensitiveTokens(entry.reason).slice(0, 260),
    timestamp: Date.now(),
  };
  auditLogs.unshift(rec);
  if (auditLogs.length > MAX_AUDIT_LOGS) {
    auditLogs.length = MAX_AUDIT_LOGS;
  }
  if (persist) {
    persistAuditLogs();
  }
  return rec;
}

export function getSecurityAuditLogs(): SecurityAuditLogEntry[] {
  return [...auditLogs];
}

export function clearSecurityAuditLogs(): void {
  auditLogs = [];
  persistAuditLogs();
}
