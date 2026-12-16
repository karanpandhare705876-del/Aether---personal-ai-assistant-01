import {
  ChatFeedbackEntry,
  ModelRouterPreference,
  UserProfileState,
} from "../types/aether";

const PROFILE_STORAGE_KEY = "aether-user-profile-v1";
const FEEDBACK_STORAGE_KEY = "aether-feedback-v1";
const ROUTER_STORAGE_KEY = "aether-model-router-v1";

export const DEFAULT_USER_PROFILE: UserProfileState = {
  displayName: "",
  preferredLanguage: "auto",
  responseStyle: "balanced",
  personalityMode: "companion",
  roleOrFocus: "",
  saveChatHistory: true,
  retentionDays: 90,
};

export const aetherProfileStore = {
  load(): UserProfileState {
    try {
      const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<UserProfileState>;
        return {
          ...DEFAULT_USER_PROFILE,
          ...parsed,
        };
      }
    } catch {
      // Ignore storage error
    }
    return { ...DEFAULT_USER_PROFILE };
  },

  save(profile: UserProfileState): void {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // Ignore storage error
    }
  },
};

export const aetherFeedbackStore = {
  load(): ChatFeedbackEntry[] {
    try {
      const raw = localStorage.getItem(FEEDBACK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ChatFeedbackEntry[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage error
    }
    return [];
  },

  save(entries: ChatFeedbackEntry[]): void {
    try {
      localStorage.setItem(
        FEEDBACK_STORAGE_KEY,
        JSON.stringify(entries.slice(0, 150))
      );
    } catch {
      // Ignore storage error
    }
  },

  buildAdaptationGuidance(entries: ChatFeedbackEntry[]): string {
    if (entries.length === 0) return "";
    const recentDislikes = entries
      .filter((e) => e.rating === "dislike" || e.rating === "report")
      .slice(0, 8);
    const recentLikes = entries.filter((e) => e.rating === "like").slice(0, 5);

    const rules: string[] = [];
    const reasonCounts = new Map<string, number>();
    for (const d of recentDislikes) {
      if (d.reason) {
        reasonCounts.set(d.reason, (reasonCounts.get(d.reason) ?? 0) + 1);
      }
    }

    for (const [reason, count] of reasonCounts.entries()) {
      if (/concise|long/i.test(reason)) {
        rules.push(`User flagged responses as too long (${count}x) — keep answers crisp and well-structured.`);
      } else if (/inaccurate|wrong/i.test(reason)) {
        rules.push(`User flagged accuracy concerns (${count}x) — double-check facts, state uncertainties clearly, and cite sources.`);
      } else if (/code|bug/i.test(reason)) {
        rules.push(`User flagged code quality issues (${count}x) — verify syntax, edge cases, and complete imports.`);
      } else if (/off-topic|missed/i.test(reason)) {
        rules.push(`Stay strictly aligned with the user's explicit constraints (${count}x feedback).`);
      } else {
        rules.push(`Avoid: ${reason}`);
      }
    }

    const customNotes = recentDislikes
      .map((d) => d.details?.trim())
      .filter((x): x is string => Boolean(x))
      .slice(0, 3);
    for (const note of customNotes) {
      rules.push(`User feedback note: "${note}"`);
    }

    if (recentLikes.length > 0 && rules.length === 0) {
      rules.push(`User previously rated ${recentLikes.length} responses positively; maintain current clarity and depth.`);
    }

    return rules.join("\n");
  },

  computeEvaluationMetrics(entries: ChatFeedbackEntry[]): {
    total: number;
    likes: number;
    dislikes: number;
    reports: number;
    satisfactionPercent: number | null;
    topIssue: string | null;
  } {
    const likes = entries.filter((e) => e.rating === "like").length;
    const dislikes = entries.filter((e) => e.rating === "dislike").length;
    const reports = entries.filter((e) => e.rating === "report").length;
    const total = entries.length;
    const rated = likes + dislikes;
    const satisfactionPercent = rated > 0 ? Math.round((likes / rated) * 100) : null;

    const counts = new Map<string, number>();
    for (const item of entries) {
      if (item.reason) {
        counts.set(item.reason, (counts.get(item.reason) ?? 0) + 1);
      }
    }
    let topIssue: string | null = null;
    let best = 0;
    for (const [k, v] of counts.entries()) {
      if (v > best) {
        best = v;
        topIssue = k;
      }
    }

    return {
      total,
      likes,
      dislikes,
      reports,
      satisfactionPercent,
      topIssue,
    };
  },
};

export const aetherModelRouterStore = {
  load(): ModelRouterPreference {
    try {
      const raw = localStorage.getItem(ROUTER_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ModelRouterPreference>;
        const operatingMode =
          parsed.operatingMode === "online" || parsed.operatingMode === "offline"
            ? parsed.operatingMode
            : "auto";
        return {
          mode: parsed.mode === "locked" ? "locked" : "auto",
          operatingMode,
          preferLocalWebLlm: Boolean(parsed.preferLocalWebLlm),
          provider: parsed.provider,
          model: parsed.model,
          speedBias: parsed.speedBias ?? "balanced",
        };
      }
    } catch {
      // Ignore storage error
    }
    return {
      mode: "auto",
      operatingMode: "auto",
      preferLocalWebLlm: false,
      speedBias: "balanced",
    };
  },

  save(pref: ModelRouterPreference): void {
    try {
      localStorage.setItem(ROUTER_STORAGE_KEY, JSON.stringify(pref));
    } catch {
      // Ignore storage error
    }
  },
};
