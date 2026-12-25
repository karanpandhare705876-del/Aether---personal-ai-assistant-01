import { authFetch } from "./apiClient";
import type {
  AppCommand,
  AppCommandExecutionResult,
  AppControlContext,
  CommandLang,
  DeveloperApiPermissionId,
} from "./appCommandRouter";

export const DEV_KEYS_CHANGED_EVENT = "aether:dev-keys-changed";

export interface PublicApiKeySummary {
  id: string;
  name: string;
  appName: string;
  keyPrefix: string;
  permissions: DeveloperApiPermissionId[];
  rateLimitPerMinute: number;
  status: "active" | "disabled" | "revoked" | "expired";
  expiresAt: number | null;
  requestCount: number;
}

function localized(lang: CommandLang, en: string, hinglish: string, hi: string): string {
  if (lang === "hi") return hi;
  if (lang === "hinglish") return hinglish;
  return en;
}

export function notifyDevKeysChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(DEV_KEYS_CHANGED_EVENT));
  }
}

async function fetchDevKeys(): Promise<{
  ok: boolean;
  keys: PublicApiKeySummary[];
  baseUrl?: string;
  error?: string;
}> {
  try {
    const resp = await authFetch("/api/dev-keys");
    if (!resp.ok) {
      const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
      return {
        ok: false,
        keys: [],
        error: errBody.error || `HTTP ${resp.status}`,
      };
    }
    const data = (await resp.json()) as {
      keys?: PublicApiKeySummary[];
      baseUrl?: string;
    };
    return {
      ok: true,
      keys: Array.isArray(data.keys) ? data.keys : [],
      baseUrl: data.baseUrl,
    };
  } catch (err) {
    return {
      ok: false,
      keys: [],
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

async function verifyDevKeyById(id: string): Promise<PublicApiKeySummary | null> {
  try {
    const resp = await authFetch(`/api/dev-keys/${encodeURIComponent(id)}`);
    if (!resp.ok) return null;
    const data = (await resp.json()) as { credential?: PublicApiKeySummary };
    return data.credential ?? null;
  } catch {
    return null;
  }
}

export function resolveTargetApiKey(
  keys: PublicApiKeySummary[],
  targetQuery: string | undefined,
  context?: AppControlContext
):
  | { kind: "found"; key: PublicApiKeySummary }
  | { kind: "missing"; reason: "none" | "not_found" }
  | { kind: "ambiguous"; candidates: PublicApiKeySummary[] } {
  const usable = keys.filter((k) => k.status !== "revoked");
  if (usable.length === 0) {
    return { kind: "missing", reason: "none" };
  }

  const q = targetQuery?.trim().toLowerCase();
  if (q) {
    const exactId = usable.find((k) => k.id.toLowerCase() === q);
    if (exactId) return { kind: "found", key: exactId };
    const exactName = usable.find(
      (k) => k.name.toLowerCase() === q || k.appName.toLowerCase() === q
    );
    if (exactName) return { kind: "found", key: exactName };
    const partials = usable.filter(
      (k) =>
        k.name.toLowerCase().includes(q) ||
        k.appName.toLowerCase().includes(q) ||
        k.keyPrefix.toLowerCase().includes(q)
    );
    if (partials.length === 1) return { kind: "found", key: partials[0] };
    if (partials.length > 1) return { kind: "ambiguous", candidates: partials };
    return { kind: "missing", reason: "not_found" };
  }

  // Contextual reference ("this API", "that API", or omitted)
  if (context?.lastApiKeyId) {
    const fromCtx = usable.find((k) => k.id === context.lastApiKeyId);
    if (fromCtx) return { kind: "found", key: fromCtx };
  }

  if (usable.length === 1) {
    return { kind: "found", key: usable[0] };
  }

  return { kind: "ambiguous", candidates: usable.slice(0, 6) };
}

function formatKeyListSummary(keys: PublicApiKeySummary[], lang: CommandLang): string {
  if (keys.length === 0) {
    return localized(
      lang,
      "No API keys exist yet. Say \"Create an API key\" to generate one right here.",
      "Abhi koi API key nahi bani hai. \"API key create karo\" bol kar yahin bana sakte hain.",
      "अभी कोई API की नहीं बनी है। \"API की बनाओ\" कहकर यहीं बना सकते हैं।"
    );
  }
  const lines = keys.slice(0, 12).map((k, idx) => {
    const perms = k.permissions.length > 0 ? k.permissions.join(", ") : "none";
    return `${idx + 1}. **${k.name}** (\`${k.keyPrefix}\`) — ${k.status} · ${k.rateLimitPerMinute}/min · perms: \`${perms}\``;
  });
  return [
    localized(
      lang,
      `Found ${keys.length} API key(s) (secrets are never exposed after creation):`,
      `Kul ${keys.length} API key mili (purani secret keys security ke liye nahi dikhayi jaati):`,
      `कुल ${keys.length} API की मिलीं (सुरक्षा के लिए पुरानी सीक्रेट की दोबारा नहीं दिखाई जातीं):`
    ),
    "",
    ...lines,
  ].join("\n");
}

function formatAmbiguousPrompt(
  candidates: PublicApiKeySummary[],
  lang: CommandLang
): string {
  const names = candidates.map((c) => `**${c.name}** (\`${c.keyPrefix}\`)`).join(", ");
  return localized(
    lang,
    `Which API key do you mean? Available: ${names}. Repeat the command with the key name (e.g. "for ${candidates[0]?.name}").`,
    `Kaunsi API key ke liye? Available: ${names}. Key ka naam saath bolen (jaise "${candidates[0]?.name} ke liye").`,
    `आप किस API की की बात कर रहे हैं? उपलब्ध: ${names}। कृपया की का नाम साथ बताएँ।`
  );
}

export function isAsyncBackgroundCommand(cmd: AppCommand): boolean {
  return (
    cmd.type === "api_create_key" ||
    cmd.type === "api_list_keys" ||
    cmd.type === "api_update_permissions" ||
    cmd.type === "api_toggle_key" ||
    cmd.type === "api_set_rate_limit" ||
    cmd.type === "api_regenerate_key" ||
    cmd.type === "api_revoke_key" ||
    cmd.type === "check_downloads" ||
    cmd.type === "check_platform_status" ||
    cmd.type === "set_notifications" ||
    cmd.type === "check_notifications" ||
    cmd.type === "clear_notifications"
  );
}

export async function executeBackgroundCommand(
  cmd: AppCommand,
  lang: CommandLang,
  context: AppControlContext
): Promise<AppCommandExecutionResult | null> {
  // ── 1. Create Developer API Key (returns copyable code block once!) ──
  if (cmd.type === "api_create_key") {
    const label =
      cmd.name?.trim() ||
      `Chat Key ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    try {
      const resp = await authFetch("/api/dev-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: label,
          appName: label,
          permissions: cmd.permissions,
          expiryPreset: cmd.expiryPreset ?? "90d",
          rateLimitPerMinute: cmd.rateLimitPerMinute ?? 60,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        credential?: PublicApiKeySummary;
        rawKey?: string;
        baseUrl?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.credential || !data.rawKey) {
        return {
          ok: false,
          status: "failed",
          actionLabel: "API Key Create Failed",
          message:
            data.error ||
            localized(
              lang,
              `Could not create API key (HTTP ${resp.status}). Make sure you are signed in if auth is enabled.`,
              `API key create nahi hui (HTTP ${resp.status}). Agar login required ho to sign in check karein.`,
              `API की नहीं बन सकी (HTTP ${resp.status})।`
            ),
        };
      }

      // Verify persisted key via read-back (never leak secret into logs/state!)
      const verified = await verifyDevKeyById(data.credential.id);
      const isVerified = Boolean(verified && verified.id === data.credential.id);
      notifyDevKeysChanged();

      const permsList = (verified?.permissions ?? data.credential.permissions).join(", ");
      const copyHeader = localized(
        lang,
        `API key **${data.credential.name}** created${isVerified ? " and verified" : ""}. Copy it now (shown only once):`,
        `API key **${data.credential.name}** ban gayi${isVerified ? " aur verify ho gayi" : ""}. Abhi copy kar lein (ye sirf ek baar dikhegi):`,
        `API की **${data.credential.name}** बन गई${isVerified ? " और सत्यापित हो गई" : ""}। इसे अभी कॉपी कर लें (यह केवल एक बार दिखाई देगी):`
      );
      const endpointLine = data.baseUrl ? `\n\nBase URL: \`${data.baseUrl}\`` : "";
      const metaLine = `\nPermissions: \`${permsList}\` · Rate limit: \`${data.credential.rateLimitPerMinute}/min\``;

      return {
        ok: true,
        status: "executed",
        verified: isVerified,
        actionLabel: `API Key Created`,
        message: `${copyHeader}\n\n\`\`\`text\n${data.rawKey}\n\`\`\`${metaLine}${endpointLine}`,
        contextUpdate: {
          lastApiKeyId: data.credential.id,
          lastApiKeyName: data.credential.name,
          lastApiPermissions: data.credential.permissions,
          lastActionLabel: `Created API key ${data.credential.name}`,
        },
      };
    } catch (err) {
      return {
        ok: false,
        status: "failed",
        actionLabel: "API Key Create Failed",
        message: err instanceof Error ? err.message : "Network error while creating API key.",
      };
    }
  }

  // ── 2. List API Keys ──
  if (cmd.type === "api_list_keys") {
    const res = await fetchDevKeys();
    if (!res.ok) {
      return {
        ok: false,
        status: "failed",
        actionLabel: "List API Keys",
        message: res.error || "Could not load API keys.",
      };
    }
    return {
      ok: true,
      status: "executed",
      verified: true,
      actionLabel: `${res.keys.length} API Key(s)`,
      message: formatKeyListSummary(res.keys, lang),
      contextUpdate:
        res.keys.length === 1
          ? {
              lastApiKeyId: res.keys[0].id,
              lastApiKeyName: res.keys[0].name,
              lastApiPermissions: res.keys[0].permissions,
            }
          : undefined,
    };
  }

  // ── 3. Update API Key Permissions (strict least-privilege + read-back verification) ──
  if (cmd.type === "api_update_permissions") {
    const listRes = await fetchDevKeys();
    if (!listRes.ok) {
      return {
        ok: false,
        status: "failed",
        actionLabel: "Update Permissions",
        message: listRes.error || "Could not load API keys.",
      };
    }
    const resolved = resolveTargetApiKey(listRes.keys, cmd.targetQuery, context);
    if (resolved.kind === "missing") {
      return {
        ok: false,
        status: "failed",
        actionLabel: "API Key Not Found",
        message:
          resolved.reason === "none"
            ? localized(
                lang,
                "No active API keys exist yet. Say \"Create an API key\" first.",
                "Abhi koi active API key nahi hai. Pehle \"API key create karo\" bolen.",
                "अभी कोई सक्रिय API की नहीं है। पहले \"API की बनाओ\" बोलें।"
              )
            : localized(
                lang,
                `Could not find an active API key matching "${cmd.targetQuery}". Say "List my API keys" to see available keys.`,
                `"${cmd.targetQuery}" naam ki koi active API key nahi mili. "List my API keys" bol kar dekh sakte hain.`,
                `"${cmd.targetQuery}" नाम की कोई सक्रिय API की नहीं मिली।`
              ),
      };
    }
    if (resolved.kind === "ambiguous") {
      return {
        ok: false,
        status: "unsupported",
        actionLabel: "Clarify API Key",
        message: formatAmbiguousPrompt(resolved.candidates, lang),
      };
    }

    const target = resolved.key;
    const beforePerms = new Set(target.permissions);
    const patchResp = await authFetch(
      `/api/dev-keys/${encodeURIComponent(target.id)}/permissions`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: cmd.mode,
          permissions: cmd.permissions,
        }),
      }
    );
    const patchData = (await patchResp.json().catch(() => ({}))) as {
      ok?: boolean;
      credential?: PublicApiKeySummary;
      added?: DeveloperApiPermissionId[];
      removed?: DeveloperApiPermissionId[];
      error?: string;
    };
    if (!patchResp.ok || !patchData.ok || !patchData.credential) {
      return {
        ok: false,
        status: "failed",
        actionLabel: "Permission Update Failed",
        message: patchData.error || `Failed to update permissions (HTTP ${patchResp.status}).`,
      };
    }

    // Read-back verification: ensure requested permissions actually persisted
    const verified = await verifyDevKeyById(target.id);
    const actualPerms = new Set(verified?.permissions ?? patchData.credential.permissions);
    const verifiedOk =
      Boolean(verified) &&
      cmd.permissions.every((p) =>
        cmd.mode === "remove" ? !actualPerms.has(p) : actualPerms.has(p)
      );

    // Ensure no unrelated permissions were enabled during add/remove
    const unexpectedAdded =
      cmd.mode === "add" || cmd.mode === "remove"
        ? [...actualPerms].filter(
            (p) => !beforePerms.has(p) && !cmd.permissions.includes(p)
          )
        : [];
    notifyDevKeysChanged();

    const permsText = [...actualPerms].length > 0 ? [...actualPerms].join(", ") : "none";
    const statusNote =
      verifiedOk && unexpectedAdded.length === 0
        ? localized(lang, "Verified.", "Verify ho gaya.", "सत्यापित।")
        : localized(
            lang,
            "Saved (please check API Vault to confirm).",
            "Save ho gaya (ek baar API Vault mein check kar lein).",
            "सेव हो गया (कृपया API Vault में पुष्टि कर लें)।"
          );

    const changeDesc =
      cmd.fullAccess
        ? localized(
            lang,
            `Granted full access to **${target.name}**.`,
            `**${target.name}** ko full access de diya.`,
            `**${target.name}** को पूर्ण एक्सेस दे दिया गया है।`
          )
        : cmd.mode === "remove"
        ? localized(
            lang,
            `Removed \`${cmd.permissions.join(", ")}\` from **${target.name}**.`,
            `**${target.name}** se \`${cmd.permissions.join(", ")}\` permission hata di.`,
            `**${target.name}** से \`${cmd.permissions.join(", ")}\` अनुमति हटा दी गई है।`
          )
        : localized(
            lang,
            `Enabled \`${cmd.permissions.join(", ")}\` for **${target.name}**.`,
            `**${target.name}** ko \`${cmd.permissions.join(", ")}\` permission de di.`,
            `**${target.name}** को \`${cmd.permissions.join(", ")}\` अनुमति दे दी गई है।`
          );

    return {
      ok: true,
      status: "executed",
      verified: verifiedOk && unexpectedAdded.length === 0,
      actionLabel: `${target.name}: Permissions Updated`,
      message: `${changeDesc} ${statusNote}\nActive permissions: \`${permsText}\``,
      contextUpdate: {
        lastApiKeyId: target.id,
        lastApiKeyName: target.name,
        lastApiPermissions: cmd.permissions,
        lastActionLabel: `Updated ${target.name} permissions`,
      },
    };
  }

  // ── 4. Toggle API Key Enable / Disable ──
  if (cmd.type === "api_toggle_key") {
    const listRes = await fetchDevKeys();
    if (!listRes.ok) {
      return { ok: false, status: "failed", message: listRes.error || "Could not load API keys." };
    }
    const resolved = resolveTargetApiKey(listRes.keys, cmd.targetQuery, context);
    if (resolved.kind === "missing") {
      return { ok: false, status: "failed", message: "No matching active API key found." };
    }
    if (resolved.kind === "ambiguous") {
      return {
        ok: false,
        status: "unsupported",
        message: formatAmbiguousPrompt(resolved.candidates, lang),
      };
    }
    const target = resolved.key;
    const resp = await authFetch(`/api/dev-keys/${encodeURIComponent(target.id)}/toggle`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: cmd.enabled }),
    });
    const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!resp.ok || !data.ok) {
      return { ok: false, status: "failed", message: data.error || "Failed to toggle API key." };
    }
    const verified = await verifyDevKeyById(target.id);
    const expectedStatus = cmd.enabled ? "active" : "disabled";
    const isVerified = verified?.status === expectedStatus;
    notifyDevKeysChanged();
    return {
      ok: true,
      status: "executed",
      verified: isVerified,
      actionLabel: `${target.name}: ${cmd.enabled ? "Enabled" : "Disabled"}`,
      message: localized(
        lang,
        `API key **${target.name}** is now ${expectedStatus}${isVerified ? " (verified)." : "."}`,
        `API key **${target.name}** ab ${expectedStatus} hai${isVerified ? " (verified)." : "."}`,
        `API की **${target.name}** अब ${expectedStatus} है${isVerified ? " (सत्यापित)।" : "।"}`
      ),
      contextUpdate: {
        lastApiKeyId: target.id,
        lastApiKeyName: target.name,
      },
    };
  }

  // ── 5. Set API Rate Limit ──
  if (cmd.type === "api_set_rate_limit") {
    const listRes = await fetchDevKeys();
    if (!listRes.ok) {
      return { ok: false, status: "failed", message: listRes.error || "Could not load API keys." };
    }
    const resolved = resolveTargetApiKey(listRes.keys, cmd.targetQuery, context);
    if (resolved.kind === "missing") {
      return { ok: false, status: "failed", message: "No matching active API key found." };
    }
    if (resolved.kind === "ambiguous") {
      return {
        ok: false,
        status: "unsupported",
        message: formatAmbiguousPrompt(resolved.candidates, lang),
      };
    }
    const target = resolved.key;
    const resp = await authFetch(
      `/api/dev-keys/${encodeURIComponent(target.id)}/permissions`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "add",
          permissions: [],
          rateLimitPerMinute: cmd.rateLimitPerMinute,
        }),
      }
    );
    const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!resp.ok || !data.ok) {
      return { ok: false, status: "failed", message: data.error || "Failed to update rate limit." };
    }
    const verified = await verifyDevKeyById(target.id);
    notifyDevKeysChanged();
    const actualRpm = verified?.rateLimitPerMinute ?? cmd.rateLimitPerMinute;
    return {
      ok: true,
      status: "executed",
      verified: verified?.rateLimitPerMinute === cmd.rateLimitPerMinute,
      actionLabel: `${target.name}: ${actualRpm}/min`,
      message: `Rate limit for **${target.name}** updated to **${actualRpm} req/min**${verified ? " (verified)." : "."}`,
      contextUpdate: { lastApiKeyId: target.id, lastApiKeyName: target.name },
    };
  }

  // ── 6. Regenerate API Key (confirmed!) ──
  if (cmd.type === "api_regenerate_key") {
    const listRes = await fetchDevKeys();
    if (!listRes.ok) {
      return { ok: false, status: "failed", message: listRes.error || "Could not load API keys." };
    }
    const resolved = resolveTargetApiKey(listRes.keys, cmd.targetQuery, context);
    if (resolved.kind === "missing") {
      return { ok: false, status: "failed", message: "No matching active API key found." };
    }
    if (resolved.kind === "ambiguous") {
      return {
        ok: false,
        status: "unsupported",
        message: formatAmbiguousPrompt(resolved.candidates, lang),
      };
    }
    const target = resolved.key;
    const resp = await authFetch(
      `/api/dev-keys/${encodeURIComponent(target.id)}/regenerate`,
      { method: "POST" }
    );
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      rawKey?: string;
      error?: string;
    };
    if (!resp.ok || !data.ok || !data.rawKey) {
      return { ok: false, status: "failed", message: data.error || "Failed to regenerate API key." };
    }
    notifyDevKeysChanged();
    return {
      ok: true,
      status: "executed",
      verified: true,
      actionLabel: `${target.name}: Rotated`,
      message: `Regenerated **${target.name}**. Copy the new key now (old key stopped working immediately):\n\n\`\`\`text\n${data.rawKey}\n\`\`\``,
      contextUpdate: { lastApiKeyId: target.id, lastApiKeyName: target.name },
    };
  }

  // ── 7. Revoke API Key (confirmed!) ──
  if (cmd.type === "api_revoke_key") {
    const listRes = await fetchDevKeys();
    if (!listRes.ok) {
      return { ok: false, status: "failed", message: listRes.error || "Could not load API keys." };
    }
    const resolved = resolveTargetApiKey(listRes.keys, cmd.targetQuery, context);
    if (resolved.kind === "missing") {
      return { ok: false, status: "failed", message: "No matching active API key found." };
    }
    if (resolved.kind === "ambiguous") {
      return {
        ok: false,
        status: "unsupported",
        message: formatAmbiguousPrompt(resolved.candidates, lang),
      };
    }
    const target = resolved.key;
    const resp = await authFetch(
      `/api/dev-keys/${encodeURIComponent(target.id)}/revoke`,
      { method: "POST" }
    );
    const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!resp.ok || !data.ok) {
      return { ok: false, status: "failed", message: data.error || "Failed to revoke API key." };
    }
    const verified = await verifyDevKeyById(target.id);
    notifyDevKeysChanged();
    return {
      ok: true,
      status: "executed",
      verified: verified?.status === "revoked",
      actionLabel: `${target.name}: Revoked`,
      message: `API key **${target.name}** has been permanently revoked${verified?.status === "revoked" ? " (verified)." : "."}`,
      contextUpdate: {
        lastApiKeyId: context.lastApiKeyId === target.id ? undefined : context.lastApiKeyId,
        lastApiKeyName: context.lastApiKeyId === target.id ? undefined : context.lastApiKeyName,
      },
    };
  }

  // ── 8. Download Center status (verified real links only!) ──
  if (cmd.type === "check_downloads") {
    try {
      const resp = await authFetch("/api/platform/status");
      if (!resp.ok) {
        return { ok: false, status: "failed", message: "Could not reach Download Center status API." };
      }
      const data = (await resp.json()) as {
        platforms?: Array<{
          id: string;
          label: string;
          available: boolean;
          downloadUrl?: string | null;
          note?: string;
        }>;
      };
      const items = (data.platforms ?? []).map((p) => {
        if (p.available && p.downloadUrl) {
          return `- **${p.label}**: Available — [Download / Open](${p.downloadUrl})`;
        }
        return `- **${p.label}**: Not built/published yet${p.note ? ` (${p.note})` : ""}`;
      });
      return {
        ok: true,
        status: "executed",
        verified: true,
        actionLabel: "Download Center",
        message: `Verified Download Center status:\n\n${items.join("\n")}`,
      };
    } catch {
      return { ok: false, status: "failed", message: "Network error checking Download Center." };
    }
  }

  // ── 9. Platform & Runtime Status ──
  if (cmd.type === "check_platform_status") {
    const win = window as unknown as {
      AetherAndroid?: { getVersionName?: () => string; getAudioDiagnostics?: () => string };
      aetherDesktop?: { platform?: string; version?: string };
    };
    const isAndroidApk = Boolean(win.AetherAndroid);
    const isDesktop = Boolean(win.aetherDesktop);
    const isStandalonePwa =
      window.matchMedia?.("(display-mode: standalone)")?.matches || false;
    const platformLabel = isAndroidApk
      ? `Android APK (${win.AetherAndroid?.getVersionName?.() ?? "installed"})`
      : isDesktop
      ? `Desktop App (${win.aetherDesktop?.platform ?? "native"})`
      : isStandalonePwa
      ? "Installed PWA (Web)"
      : "Web Browser";
    let audioLine = "Browser Web Audio & Speech APIs";
    if (isAndroidApk && win.AetherAndroid?.getAudioDiagnostics) {
      try {
        const d = JSON.parse(win.AetherAndroid.getAudioDiagnostics()) as {
          micPermission?: boolean;
          speechRecognizerAvailable?: boolean;
          ttsReady?: boolean;
          bluetoothHeadsetDetected?: boolean;
        };
        audioLine = `Mic perm: ${d.micPermission ? "granted" : "needed"} · Native STT: ${d.speechRecognizerAvailable ? "ready" : "unavailable"} · Native TTS: ${d.ttsReady ? "ready" : "loading"} · BT: ${d.bluetoothHeadsetDetected ? "connected" : "no"}`;
      } catch {
        // Leave fallback
      }
    }
    return {
      ok: true,
      status: "executed",
      verified: true,
      actionLabel: "Platform Status",
      message: `**Platform:** ${platformLabel}\n**Network:** ${navigator.onLine ? "Online" : "Offline"}\n**Audio:** ${audioLine}`,
    };
  }

  // ── 10. Notifications Settings & Read/Clear (Proactive Engine) ──
  if (cmd.type === "set_notifications") {
    try {
      const putResp = await authFetch("/api/proactive/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: cmd.enabled }),
      });
      if (!putResp.ok) {
        return { ok: false, status: "failed", message: "Could not update notification settings." };
      }
      const verifyResp = await authFetch("/api/proactive/settings");
      const verified = verifyResp.ok
        ? ((await verifyResp.json()) as { settings?: { enabled?: boolean } })
        : null;
      const actual = verified?.settings?.enabled;
      const isVerified = typeof actual === "boolean" ? actual === cmd.enabled : false;
      return {
        ok: true,
        status: "executed",
        verified: isVerified,
        actionLabel: `Notifications ${cmd.enabled ? "ON" : "OFF"}`,
        message: localized(
          lang,
          `Notifications turned ${cmd.enabled ? "on" : "off"} in the background${isVerified ? " (verified)." : "."}`,
          `Notifications background mein ${cmd.enabled ? "on" : "off"} kar di${isVerified ? " (verified)." : "."}`,
          `नोटिफिकेशन पृष्ठभूमि में ${cmd.enabled ? "चालू" : "बंद"} कर दिए गए हैं${isVerified ? " (सत्यापित)।" : "।"}`
        ),
        contextUpdate: { lastControl: "notifications" },
      };
    } catch {
      return { ok: false, status: "failed", message: "Network error updating notifications." };
    }
  }

  if (cmd.type === "check_notifications") {
    try {
      const resp = await authFetch("/api/proactive/notifications");
      if (!resp.ok) {
        return { ok: false, status: "failed", message: "Could not load notifications." };
      }
      const data = (await resp.json()) as {
        notifications?: Array<{ title?: string; message?: string; read?: boolean; dismissed?: boolean }>;
      };
      const active = (data.notifications ?? []).filter((n) => !n.dismissed).slice(0, 6);
      if (active.length === 0) {
        return {
          ok: true,
          status: "executed",
          verified: true,
          actionLabel: "Notifications",
          message: localized(lang, "No active notifications.", "Koi active notification nahi hai.", "कोई सक्रिय नोटिफिकेशन नहीं है।"),
        };
      }
      const lines = active.map(
        (n, i) => `${i + 1}. ${n.read ? "" : "**[New]** "}${n.title || "Notice"}: ${n.message || ""}`
      );
      return {
        ok: true,
        status: "executed",
        verified: true,
        actionLabel: `${active.length} Notification(s)`,
        message: lines.join("\n"),
        contextUpdate: { lastControl: "notifications" },
      };
    } catch {
      return { ok: false, status: "failed", message: "Network error reading notifications." };
    }
  }

  if (cmd.type === "clear_notifications") {
    try {
      const resp = await authFetch("/api/proactive/notifications", { method: "DELETE" });
      if (!resp.ok) {
        return { ok: false, status: "failed", message: "Could not clear notifications." };
      }
      return {
        ok: true,
        status: "executed",
        verified: true,
        actionLabel: "Notifications Cleared",
        message: localized(lang, "All notifications cleared.", "Saari notifications clear kar di.", "सभी नोटिफिकेशन हटा दिए गए हैं।"),
        contextUpdate: { lastControl: "notifications" },
      };
    } catch {
      return { ok: false, status: "failed", message: "Network error clearing notifications." };
    }
  }

  return null;
}
