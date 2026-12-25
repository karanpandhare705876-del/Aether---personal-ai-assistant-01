import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Play,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { authFetch } from "../utils/apiClient";
import { DEV_KEYS_CHANGED_EVENT } from "../utils/backgroundAppActions";

type DeveloperApiPermission =
  | "chat"
  | "reasoning"
  | "knowledge_search"
  | "memory_access"
  | "image_generate"
  | "voice_tts"
  | "web_search"
  | "three_d_generate"
  | "file_access";

const ALL_EDITABLE_PERMS: readonly DeveloperApiPermission[] = [
  "chat",
  "reasoning",
  "knowledge_search",
  "web_search",
  "memory_access",
  "image_generate",
  "voice_tts",
  "three_d_generate",
  "file_access",
];

interface DeveloperApiKeyView {
  id: string;
  name: string;
  description: string;
  appName: string;
  keyPrefix: string;
  permissions: DeveloperApiPermission[];
  permissionRulesText?: string;
  rateLimitPerMinute: number;
  status: "active" | "disabled" | "revoked" | "expired";
  storedStatus: "active" | "disabled" | "revoked";
  expiresAt: number | null;
  createdAt: number;
  updatedAt: number;
  regeneratedAt?: number;
  revokedAt?: number;
  lastUsedAt?: number;
  requestCount: number;
  remainingInCurrentWindow: number;
}

interface AuditEntry {
  id: string;
  keyId: string;
  keyName: string;
  appName: string;
  method: string;
  endpoint: string;
  statusCode: number;
  latencyMs: number;
  outcome: "ok" | "denied" | "error" | "rate_limited";
  errorCode?: string;
  timestamp: number;
}

interface TestResult {
  name: string;
  ok: boolean;
  statusCode: number;
  latencyMs: number;
  detail: string;
}

type CreateApiTab = "create" | "my-apis" | "docs" | "usage" | "security";

const EXPIRY_OPTIONS: Array<{ id: "7d" | "30d" | "90d" | "1y" | "never"; label: string }> = [
  { id: "7d", label: "7 Days" },
  { id: "30d", label: "30 Days" },
  { id: "90d", label: "90 Days" },
  { id: "1y", label: "1 Year" },
  { id: "never", label: "Never Expires" },
];

const PERMISSION_ALIASES: ReadonlyArray<[RegExp, DeveloperApiPermission]> = [
  [/^(chat|ai\s*chat|chat\s*\/?\s*ai\s*responses?|responses?|conversation)$/, "chat"],
  [/^(reasoning|reason|aether\s*reasoning|deep\s*thinking|thinking)$/, "reasoning"],
  [/^(knowledge\s*search|knowledge|knowledge_search|kb|rag|docs)$/, "knowledge_search"],
  [/^(web\s*search|web|web_search|search|internet\s*search)$/, "web_search"],
  [/^(memory\s*access|memory|memory_access|context\s*memory)$/, "memory_access"],
  [/^(image\s*generation|image\s*generate|image_generate|images?|image\s*gen)$/, "image_generate"],
  [/^(voice|voice\s*\/?\s*tts|tts|voice_tts|speech|audio\s*tts)$/, "voice_tts"],
  [/^(3d\s*generation|3d\s*generate|three_d_generate|3d|three\s*d)$/, "three_d_generate"],
  [/^(file\s*access|files?|file_access|storage|file\s*read)$/, "file_access"],
];

function previewManualRules(rawText: string): {
  allowed: DeveloperApiPermission[];
  explicitlyDenied: DeveloperApiPermission[];
  invalidLines: string[];
} {
  const lines = rawText
    .replace(/\r\n/g, "\n")
    .split(/\n|;/)
    .map((line) => line.trim().replace(/^[-*•]\s*/, "").trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));

  const decisions = new Map<DeveloperApiPermission, boolean>();
  const invalidLines: string[] = [];

  for (const line of lines) {
    const colonMatch = line.match(/^([^:=]+?)\s*[:=]\s*(.+)$/);
    let targetRaw = "";
    let actionRaw = "";

    if (colonMatch) {
      targetRaw = colonMatch[1].trim();
      actionRaw = colonMatch[2].trim().toLowerCase();
    } else {
      const prefixMatch = line.match(/^(allow|grant|enable|permit|deny|block|disable|disallow|no)\s+(.+)$/i);
      if (prefixMatch) {
        actionRaw = prefixMatch[1].trim().toLowerCase();
        targetRaw = prefixMatch[2].trim();
      } else {
        targetRaw = line;
        actionRaw = "allow";
      }
    }

    const normalized = targetRaw.trim().toLowerCase().replace(/[\s_-]+/g, " ");
    let matched: DeveloperApiPermission | null = null;
    for (const [pattern, perm] of PERMISSION_ALIASES) {
      if (pattern.test(normalized)) {
        matched = perm;
        break;
      }
    }
    if (!matched) {
      invalidLines.push(line);
      continue;
    }

    if (/^(allow|allowed|grant|granted|enable|enabled|permit|yes|true|on|1)$/.test(actionRaw)) {
      decisions.set(matched, true);
    } else if (/^(deny|denied|block|blocked|disable|disabled|disallow|no|false|off|0|none)$/.test(actionRaw)) {
      decisions.set(matched, false);
    } else {
      invalidLines.push(line);
    }
  }

  const allowed: DeveloperApiPermission[] = [];
  const explicitlyDenied: DeveloperApiPermission[] = [];
  for (const [perm, isAllowed] of decisions.entries()) {
    if (isAllowed) allowed.push(perm);
    else explicitlyDenied.push(perm);
  }
  return { allowed, explicitlyDenied, invalidLines };
}

export const CreateApiView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<CreateApiTab>("create");
  const [loading, setLoading] = useState(true);
  const [baseUrl, setBaseUrl] = useState("");
  const [keys, setKeys] = useState<DeveloperApiKeyView[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [stats, setStats] = useState({
    totalKeys: 0,
    activeKeys: 0,
    revokedKeys: 0,
    totalRequests: 0,
  });

  // Simplified create form state (manual permissions — empty by default, deny unless explicitly allowed)
  const [name, setName] = useState("");
  const [manualPermissions, setManualPermissions] = useState("");
  const [expiryPreset, setExpiryPreset] = useState<"7d" | "30d" | "90d" | "1y" | "never">("90d");
  const [rateLimit, setRateLimit] = useState(60);
  const [creating, setCreating] = useState(false);

  // One-time revealed secret state
  const [oneTimeKey, setOneTimeKey] = useState<{
    name: string;
    rawKey: string;
    action: "created" | "regenerated";
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [revokeConfirmId, setRevokeConfirmId] = useState<string | null>(null);

  // Real test suite state
  const [testApiKey, setTestApiKey] = useState("");
  const [testIncludeChat, setTestIncludeChat] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResults, setTestResults] = useState<TestResult[] | null>(null);

  const parsedPreview = useMemo(() => previewManualRules(manualPermissions), [manualPermissions]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await authFetch("/api/dev-keys");
      if (resp.ok) {
        const data = (await resp.json()) as {
          baseUrl?: string;
          stats?: typeof stats;
          keys?: DeveloperApiKeyView[];
          audit?: AuditEntry[];
        };
        if (data.baseUrl) setBaseUrl(data.baseUrl);
        if (data.stats) setStats(data.stats);
        setKeys(data.keys ?? []);
        setAudit(data.audit ?? []);
      }
    } catch {
      setFeedback({ type: "error", text: "Could not load API credentials." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
    const onChanged = () => {
      void loadData();
    };
    window.addEventListener(DEV_KEYS_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(DEV_KEYS_CHANGED_EVENT, onChanged);
  }, [loadData]);

  const handleTogglePermission = async (
    item: DeveloperApiKeyView,
    perm: DeveloperApiPermission
  ) => {
    const hasPerm = item.permissions.includes(perm);
    setBusyId(item.id);
    setFeedback(null);
    try {
      const resp = await authFetch(`/api/dev-keys/${encodeURIComponent(item.id)}/permissions`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: hasPerm ? "remove" : "add",
          permissions: [perm],
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        setFeedback({ type: "error", text: data.error || "Could not update permission." });
        return;
      }
      await loadData();
      setFeedback({
        type: "ok",
        text: `${hasPerm ? "Removed" : "Enabled"} ${perm} for ${item.name}.`,
      });
    } catch {
      setFeedback({ type: "error", text: "Network error updating permission." });
    } finally {
      setBusyId(null);
    }
  };

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      setFeedback({ type: "error", text: "Copy unavailable." });
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFeedback({ type: "error", text: "API Name is required." });
      return;
    }
    if (parsedPreview.invalidLines.length > 0) {
      setFeedback({
        type: "error",
        text: `Invalid rule: "${parsedPreview.invalidLines[0]}"`,
      });
      return;
    }
    setCreating(true);
    setFeedback(null);
    try {
      const resp = await authFetch("/api/dev-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          manualPermissions,
          expiryPreset,
          rateLimitPerMinute: rateLimit,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        credential?: DeveloperApiKeyView;
        rawKey?: string;
        error?: string;
      };
      if (!resp.ok || !data.rawKey || !data.credential) {
        throw new Error(data.error || "Failed to create API key.");
      }
      setOneTimeKey({ name: data.credential.name, rawKey: data.rawKey, action: "created" });
      setName("");
      setManualPermissions("");
      setExpiryPreset("90d");
      setRateLimit(60);
      await loadData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Could not create API key.",
      });
    } finally {
      setCreating(false);
    }
  };

  const handleRegenerate = async (item: DeveloperApiKeyView) => {
    setBusyId(item.id);
    setFeedback(null);
    try {
      const resp = await authFetch(`/api/dev-keys/${encodeURIComponent(item.id)}/regenerate`, {
        method: "POST",
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        rawKey?: string;
        error?: string;
      };
      if (!resp.ok || !data.rawKey) {
        throw new Error(data.error || "Failed to regenerate key.");
      }
      setOneTimeKey({ name: item.name, rawKey: data.rawKey, action: "regenerated" });
      await loadData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Regeneration failed.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggle = async (item: DeveloperApiKeyView) => {
    setBusyId(item.id);
    setFeedback(null);
    try {
      const nextEnabled = item.storedStatus !== "active";
      const resp = await authFetch(`/api/dev-keys/${encodeURIComponent(item.id)}/toggle`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      const data = (await resp.json()) as { error?: string };
      if (!resp.ok) throw new Error(data.error || "Status update failed.");
      setFeedback({
        type: "ok",
        text: `${item.name} is now ${nextEnabled ? "active" : "disabled"}.`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update status.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRevoke = async (id: string) => {
    setBusyId(id);
    setFeedback(null);
    try {
      const resp = await authFetch(`/api/dev-keys/${encodeURIComponent(id)}/revoke`, {
        method: "POST",
      });
      const data = (await resp.json()) as { error?: string };
      if (!resp.ok) throw new Error(data.error || "Revocation failed.");
      setRevokeConfirmId(null);
      setFeedback({ type: "ok", text: "API key revoked permanently." });
      await loadData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Revocation failed.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRunTestSuite = async () => {
    setTesting(true);
    setTestResults(null);
    setFeedback(null);
    try {
      const resp = await authFetch("/api/dev-keys/test-suite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey: testApiKey.trim() || undefined,
          includeChat: testIncludeChat,
        }),
      });
      const data = (await resp.json()) as {
        results?: TestResult[];
        error?: string;
      };
      if (!resp.ok || !data.results) {
        throw new Error(data.error || "Test failed.");
      }
      setTestResults(data.results);
      await loadData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Test execution failed.",
      });
    } finally {
      setTesting(false);
    }
  };

  const effectiveBaseUrl = baseUrl || `${window.location.origin}/api/v1`;

  const jsExample = `const res = await fetch("${effectiveBaseUrl}/chat", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Authorization": "Bearer YOUR_AETHER_API_KEY"
  },
  body: JSON.stringify({ prompt: "Hello", companion: "aether" })
});
console.log(await res.json());`;

  const kotlinExample = `val client = OkHttpClient()
val body = """{"prompt":"Hello","companion":"aeris"}"""
    .toRequestBody("application/json".toMediaType())
val req = Request.Builder()
    .url("${effectiveBaseUrl}/chat")
    .addHeader("Authorization", "Bearer YOUR_AETHER_API_KEY")
    .post(body)
    .build()
client.newCall(req).execute().use { println(it.body?.string()) }`;

  const tabs: Array<{ id: CreateApiTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "create", label: "Create New API", icon: Plus },
    { id: "my-apis", label: `My APIs (${keys.length})`, icon: KeyRound },
    { id: "docs", label: "API Documentation", icon: BookOpen },
    { id: "usage", label: "API Usage", icon: Activity },
    { id: "security", label: "API Security", icon: ShieldCheck },
  ];

  const statusBadgeClass = (status: DeveloperApiKeyView["status"]) => {
    if (status === "active") return "border-emerald-500/40 bg-emerald-500/15 text-emerald-300";
    if (status === "disabled") return "border-amber-500/40 bg-amber-500/15 text-amber-300";
    return "border-rose-500/40 bg-rose-500/15 text-rose-300";
  };

  return (
    <div className="space-y-4 text-neutral-100" data-testid="create-api-system">
      {/* Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`create-api-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? "bg-white text-black"
                  : "border border-neutral-800 bg-black text-neutral-300 hover:border-neutral-600 hover:text-white"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Feedback */}
      {feedback && (
        <div
          className={`flex items-start justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
            feedback.type === "ok"
              ? "border-emerald-500/35 bg-emerald-950/20 text-emerald-200"
              : "border-rose-500/40 bg-rose-950/30 text-rose-200"
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.type === "ok" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 text-rose-400 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss"
            className="text-neutral-400 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* One-Time Key Reveal */}
      {oneTimeKey && (
        <div
          data-testid="one-time-api-key-banner"
          className="rounded-2xl border border-emerald-400/50 bg-[#061812] p-4 space-y-2.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-emerald-200">
                {oneTimeKey.action === "created" ? "API Key Created" : "API Key Regenerated"}: {oneTimeKey.name}
              </div>
              <p className="text-[11px] text-emerald-100/80 mt-0.5">
                Copy now. Only a hash is stored — this key won&apos;t be shown again.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOneTimeKey(null)}
              aria-label="Close key display"
              className="rounded-lg border border-emerald-500/30 p-1 text-emerald-200 hover:bg-emerald-500/15 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-black px-3 py-2.5">
            <code className="flex-1 break-all font-mono text-xs text-emerald-300" data-testid="one-time-raw-key">
              {oneTimeKey.rawKey}
            </code>
            <button
              type="button"
              data-testid="copy-one-time-key-btn"
              onClick={() => void copyText(oneTimeKey.rawKey, "onetime")}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1.5 text-xs font-semibold text-black hover:bg-emerald-400 cursor-pointer"
            >
              {copiedId === "onetime" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedId === "onetime" ? "Copied" : "Copy"}</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 1: Create New API */}
      {activeTab === "create" && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="rounded-2xl border border-neutral-800 bg-[#0d0d12] p-4 space-y-4"
        >
          <h3 className="text-sm font-semibold text-white">Create AETHER API Credential</h3>

          <label className="block space-y-1 text-xs">
            <span className="text-neutral-300">API Name *</span>
            <input
              type="text"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              data-testid="create-api-name-input"
              placeholder="e.g. Mobile Companion Production"
              className="w-full rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
            />
          </label>

          {/* Manual Permissions Textarea */}
          <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <label htmlFor="manual-permissions-input" className="font-medium text-neutral-200">
                Permissions
              </label>
              <span className="text-[10px] text-neutral-500">Unlisted = Denied</span>
            </div>
            <textarea
              id="manual-permissions-input"
              rows={5}
              value={manualPermissions}
              onChange={(e) => setManualPermissions(e.target.value)}
              data-testid="manual-permissions-textarea"
              placeholder={`Chat: Allow\nImage Generation: Allow\nVoice: Deny\nWeb Search: Allow\nReasoning: Deny`}
              className="w-full resize-y rounded-xl border border-neutral-800 bg-black px-3 py-2.5 font-mono text-xs text-neutral-100 placeholder:text-neutral-600 focus:border-sky-400 focus:outline-none leading-relaxed"
            />
            <p className="text-[11px] text-neutral-500">
              One rule per line (<code className="text-neutral-400">Name: Allow</code> or <code className="text-neutral-400">Name: Deny</code>). Available: chat, reasoning, web search, knowledge search, image generation, voice, memory access.
            </p>
            {(parsedPreview.allowed.length > 0 ||
              parsedPreview.explicitlyDenied.length > 0 ||
              parsedPreview.invalidLines.length > 0) && (
              <div className="flex flex-wrap gap-1.5 pt-0.5" data-testid="manual-permissions-preview">
                {parsedPreview.allowed.map((p) => (
                  <span
                    key={`allow-${p}`}
                    className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-300"
                  >
                    Allow: {p}
                  </span>
                ))}
                {parsedPreview.explicitlyDenied.map((p) => (
                  <span
                    key={`deny-${p}`}
                    className="rounded-md border border-neutral-700 bg-neutral-900 px-2 py-0.5 text-[10px] text-neutral-400"
                  >
                    Deny: {p}
                  </span>
                ))}
                {parsedPreview.invalidLines.map((line) => (
                  <span
                    key={`inv-${line}`}
                    className="rounded-md border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-[10px] text-rose-300"
                  >
                    Unknown: {line}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 text-xs">
              <span className="text-neutral-300">Expiration</span>
              <select
                value={expiryPreset}
                onChange={(e) => setExpiryPreset(e.target.value as typeof expiryPreset)}
                className="w-full rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
              >
                {EXPIRY_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-neutral-300">Rate Limit (req / min)</span>
              <input
                type="number"
                min={5}
                max={300}
                value={rateLimit}
                onChange={(e) => setRateLimit(Number(e.target.value))}
                className="w-full rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={creating}
            data-testid="create-api-submit-btn"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
          >
            {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
            <span>{creating ? "Generating..." : "Create API"}</span>
          </button>
        </form>
      )}

      {/* TAB 2: My APIs */}
      {activeTab === "my-apis" && (
        <div className="space-y-3">
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-xs text-neutral-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading APIs...</span>
            </div>
          ) : keys.length === 0 ? (
            <div className="rounded-2xl border border-neutral-800 bg-[#0d0d12] p-6 text-center space-y-2">
              <p className="text-xs text-neutral-300">No API keys yet.</p>
              <button
                type="button"
                onClick={() => setActiveTab("create")}
                className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
              >
                Create API
              </button>
            </div>
          ) : (
            keys.map((item) => {
              const isBusy = busyId === item.id;
              const isDetails = detailsId === item.id;
              return (
                <div
                  key={item.id}
                  data-testid={`dev-api-card-${item.id}`}
                  className="rounded-2xl border border-neutral-800 bg-[#0d0d12] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">{item.name}</div>
                      <div className="text-[11px] font-mono text-neutral-400">{item.keyPrefix}</div>
                    </div>
                    <span className={`rounded-md border px-2 py-0.5 text-[11px] font-medium capitalize ${statusBadgeClass(item.status)}`}>
                      {item.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    <div className="rounded-lg border border-neutral-800 bg-black px-2.5 py-1.5">
                      <div className="text-neutral-500">Requests</div>
                      <div className="font-semibold text-white">{item.requestCount}</div>
                    </div>
                    <div className="rounded-lg border border-neutral-800 bg-black px-2.5 py-1.5">
                      <div className="text-neutral-500">Rate Limit</div>
                      <div className="font-semibold text-white">{item.remainingInCurrentWindow}/{item.rateLimitPerMinute}/m</div>
                    </div>
                    <div className="rounded-lg border border-neutral-800 bg-black px-2.5 py-1.5">
                      <div className="text-neutral-500">Created</div>
                      <div className="font-medium text-neutral-200">{new Date(item.createdAt).toLocaleDateString()}</div>
                    </div>
                    <div className="rounded-lg border border-neutral-800 bg-black px-2.5 py-1.5">
                      <div className="text-neutral-500">Last Used</div>
                      <div className="font-medium text-neutral-200">
                        {item.lastUsedAt ? new Date(item.lastUsedAt).toLocaleDateString() : "Never"}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {item.permissions.length === 0 ? (
                      <span className="rounded-md border border-neutral-800 bg-black px-2 py-0.5 text-[10px] text-neutral-400">
                        All denied
                      </span>
                    ) : (
                      item.permissions.map((p) => (
                        <span
                          key={p}
                          className="rounded-md border border-neutral-800 bg-black px-2 py-0.5 text-[10px] text-sky-300"
                        >
                          {p}
                        </span>
                      ))
                    )}
                  </div>

                  {isDetails && (
                    <div className="rounded-xl border border-neutral-800 bg-black p-3 text-[11px] space-y-1 text-neutral-300">
                      <div>ID: <span className="font-mono text-neutral-200">{item.id}</span></div>
                      <div>Expires: {item.expiresAt ? new Date(item.expiresAt).toLocaleString() : "Never"}</div>
                      <div>Base URL: <span className="font-mono text-sky-300">{effectiveBaseUrl}</span></div>
                      {item.storedStatus !== "revoked" && (
                        <div className="pt-2 space-y-1.5">
                          <div className="text-neutral-500">Toggle Permissions:</div>
                          <div className="flex flex-wrap gap-1.5">
                            {ALL_EDITABLE_PERMS.map((perm) => {
                              const enabled = item.permissions.includes(perm);
                              return (
                                <button
                                  key={perm}
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleTogglePermission(item, perm)}
                                  className={`rounded-md border px-2 py-0.5 text-[10px] font-medium transition cursor-pointer ${
                                    enabled
                                      ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                                      : "border-neutral-800 bg-[#0d0d12] text-neutral-500 hover:border-neutral-600 hover:text-neutral-300"
                                  }`}
                                >
                                  {enabled ? "✓ " : "+ "}
                                  {perm}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      {item.permissionRulesText && (
                        <div className="pt-1">
                          <div className="text-neutral-500 mb-1">Rules:</div>
                          <pre className="rounded-lg border border-neutral-800 bg-[#0d0d12] p-2 font-mono text-[10px] text-neutral-200 whitespace-pre-wrap">
                            {item.permissionRulesText}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}

                  {revokeConfirmId === item.id && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-950/25 px-3 py-2 text-xs">
                      <span className="text-rose-200">Permanently revoke this key?</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setRevokeConfirmId(null)}
                          className="rounded-lg border border-neutral-700 px-2.5 py-1 text-[11px] text-neutral-200 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          data-testid={`confirm-revoke-${item.id}`}
                          onClick={() => void handleRevoke(item.id)}
                          className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-500 cursor-pointer"
                        >
                          Revoke
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 border-t border-neutral-800 pt-2.5">
                    <button
                      type="button"
                      onClick={() => setDetailsId(isDetails ? null : item.id)}
                      className="rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-[11px] text-neutral-200 hover:border-neutral-600 cursor-pointer"
                    >
                      {isDetails ? "Hide Details" : "View Details"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyText(effectiveBaseUrl, `url-${item.id}`)}
                      className="inline-flex items-center gap-1 rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-[11px] text-neutral-200 hover:border-neutral-600 cursor-pointer"
                    >
                      {copiedId === `url-${item.id}` ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      <span>Copy Base URL</span>
                    </button>
                    {item.storedStatus !== "revoked" && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRegenerate(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-[11px] text-neutral-200 hover:border-sky-500 cursor-pointer disabled:opacity-40"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>Regenerate</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggle(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-neutral-800 bg-black px-2.5 py-1 text-[11px] text-neutral-200 hover:border-amber-500 cursor-pointer disabled:opacity-40"
                        >
                          <Power className="h-3 w-3" />
                          <span>{item.storedStatus === "active" ? "Disable" : "Enable"}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          data-testid={`revoke-btn-${item.id}`}
                          onClick={() => setRevokeConfirmId(item.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20 cursor-pointer disabled:opacity-40"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Revoke</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: API Documentation */}
      {activeTab === "docs" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-neutral-800 bg-[#0d0d12] p-4 space-y-2">
            <div className="text-xs font-semibold text-white">Base URL</div>
            <div className="flex items-center gap-2 rounded-xl border border-neutral-800 bg-black px-3 py-2">
              <code className="flex-1 text-xs font-mono text-sky-300 break-all">{effectiveBaseUrl}</code>
              <button
                type="button"
                onClick={() => void copyText(effectiveBaseUrl, "doc-base")}
                className="rounded-lg border border-neutral-700 px-2 py-1 text-[11px] text-neutral-200 cursor-pointer"
              >
                {copiedId === "doc-base" ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="text-[11px] text-neutral-400">
              Header: <code className="text-neutral-200">Authorization: Bearer aether_sk_...</code> or <code className="text-neutral-200">X-API-Key</code>
            </p>
          </div>

          <div className="rounded-2xl border border-neutral-800 bg-[#0d0d12] p-4 space-y-2">
            <div className="text-xs font-semibold text-white">Endpoints</div>
            <div className="space-y-1.5 text-[11px]">
              {[
                ["GET /api/v1/status", "Any valid key"],
                ["POST /api/v1/chat", "chat"],
                ["POST /api/v1/reason", "reasoning"],
                ["POST /api/v1/search", "web_search / knowledge_search"],
                ["POST /api/v1/images/generate", "image_generate"],
                ["POST /api/v1/voice", "voice_tts"],
              ].map(([route, perm]) => (
                <div key={route} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-black px-3 py-2">
                  <code className="font-mono text-sky-300">{route}</code>
                  <span className="text-neutral-400">{perm}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-800 bg-[#0d0d12] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">JavaScript</span>
              <button
                type="button"
                onClick={() => void copyText(jsExample, "doc-js")}
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 px-2 py-1 text-[11px] text-neutral-200 cursor-pointer"
              >
                {copiedId === "doc-js" ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                <span>{copiedId === "doc-js" ? "Copied" : "Copy"}</span>
              </button>
            </div>
            <pre className="overflow-x-auto rounded-xl border border-neutral-800 bg-black p-3 text-[11px] text-neutral-200 font-mono">
              {jsExample}
            </pre>
          </div>

          <div className="rounded-2xl border border-neutral-800 bg-[#0d0d12] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">Kotlin (OkHttp)</span>
              <button
                type="button"
                onClick={() => void copyText(kotlinExample, "doc-kt")}
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 px-2 py-1 text-[11px] text-neutral-200 cursor-pointer"
              >
                {copiedId === "doc-kt" ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                <span>{copiedId === "doc-kt" ? "Copied" : "Copy"}</span>
              </button>
            </div>
            <pre className="overflow-x-auto rounded-xl border border-neutral-800 bg-black p-3 text-[11px] text-neutral-200 font-mono">
              {kotlinExample}
            </pre>
          </div>
        </div>
      )}

      {/* TAB 4: API Usage */}
      {activeTab === "usage" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-neutral-800 bg-[#0d0d12] px-3 py-2.5">
              <div className="text-[11px] text-neutral-400">Requests</div>
              <div className="text-lg font-semibold text-white">{stats.totalRequests}</div>
            </div>
            <div className="rounded-xl border border-neutral-800 bg-[#0d0d12] px-3 py-2.5">
              <div className="text-[11px] text-neutral-400">Active</div>
              <div className="text-lg font-semibold text-emerald-400">{stats.activeKeys}</div>
            </div>
            <div className="rounded-xl border border-neutral-800 bg-[#0d0d12] px-3 py-2.5">
              <div className="text-[11px] text-neutral-400">Total Keys</div>
              <div className="text-lg font-semibold text-white">{stats.totalKeys}</div>
            </div>
            <div className="rounded-xl border border-neutral-800 bg-[#0d0d12] px-3 py-2.5">
              <div className="text-[11px] text-neutral-400">Revoked</div>
              <div className="text-lg font-semibold text-rose-400">{stats.revokedKeys}</div>
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-800 bg-[#0d0d12] p-4 space-y-2">
            <div className="text-xs font-semibold text-white">Recent Activity</div>
            {audit.length === 0 ? (
              <p className="text-xs text-neutral-500">No activity yet.</p>
            ) : (
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {audit.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-black px-3 py-2 text-[11px]"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-sky-300">{entry.method} {entry.endpoint}</span>
                      <span className="ml-2 text-neutral-400">{entry.keyName}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={entry.outcome === "ok" ? "text-emerald-400" : "text-rose-400"}>
                        HTTP {entry.statusCode}
                      </span>
                      <span className="text-neutral-500">{entry.latencyMs}ms</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: API Security */}
      {activeTab === "security" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-neutral-800 bg-[#0d0d12] p-4 space-y-1.5 text-[11px] text-neutral-400">
            <div className="text-xs font-semibold text-white mb-1">Protection</div>
            <div>• Keys are shown once and stored as salted <code className="text-neutral-200">scrypt</code> hashes.</div>
            <div>• Unlisted permissions are strictly denied (HTTP 403).</div>
            <div>• Internal provider keys are never exposed via <code className="text-neutral-200">/api/v1/*</code>.</div>
            <div>• Per-key rate limits and instant revocation are enforced.</div>
          </div>

          <div className="rounded-2xl border border-neutral-800 bg-[#0d0d12] p-4 space-y-3">
            <div className="text-xs font-semibold text-white">Test API Connection</div>
            <input
              type="password"
              value={testApiKey}
              onChange={(e) => setTestApiKey(e.target.value)}
              placeholder="Paste aether_sk_... key (optional)"
              className="w-full rounded-xl border border-neutral-800 bg-black px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
            />
            <label className="flex items-center gap-2 text-[11px] text-neutral-300 cursor-pointer">
              <input
                type="checkbox"
                checked={testIncludeChat}
                onChange={(e) => setTestIncludeChat(e.target.checked)}
                className="accent-sky-400"
              />
              <span>Include live chat request</span>
            </label>
            <button
              type="button"
              disabled={testing}
              data-testid="run-api-test-suite-btn"
              onClick={() => void handleRunTestSuite()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
            >
              {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              <span>{testing ? "Testing..." : "Run Verification"}</span>
            </button>

            {testResults && (
              <div className="space-y-1.5 pt-1" data-testid="api-test-results">
                {testResults.map((r) => (
                  <div
                    key={r.name}
                    className={`rounded-xl border px-3 py-2 text-[11px] ${
                      r.ok
                        ? "border-emerald-500/35 bg-emerald-950/20 text-emerald-200"
                        : "border-rose-500/40 bg-rose-950/25 text-rose-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-medium">
                      <span>{r.name}</span>
                      <span>HTTP {r.statusCode} · {r.latencyMs}ms</span>
                    </div>
                    <div className="opacity-85 mt-0.5">{r.detail}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
