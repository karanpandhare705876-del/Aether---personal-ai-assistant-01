import { getAiClient, getGeminiApiKey } from "./gemini.ts";
import { getDecryptedSecret, getIntegrationRecord, listIntegrations } from "./integrationsVault.ts";
import {
  executeStructuredProviderTurn,
  isOfflinePolicyActive,
  resolveModelCandidates,
} from "./modelRouter.ts";
import {
  compareAndRecommendOptions,
  isComparisonOrRecommendationQuery,
  isFreshSearchRequested,
  performLiveWebSearch,
  type OptionComparisonReport,
  type WebSearchResult,
} from "./webSearch.ts";
import { getManagedLocalLlmEndpoint } from "./localLlmManager.ts";

export type ProviderMode =
  | "online-gemini"
  | "online-openai"
  | "online-claude"
  | "online-multi"
  | "online-opensource"
  | "online-web-fallback"
  | "offline-llama-cpp"
  | "offline-builtin";

export interface ProviderStatus {
  mode: ProviderMode;
  online: boolean;
  activeProvider: string;
  modelLabel: string;
  configuredProviders: {
    gemini: boolean;
    openai: boolean;
    anthropic: boolean;
    openrouter: boolean;
    groq: boolean;
    mistral: boolean;
    deepseek: boolean;
    ollama: boolean;
    llama_cpp?: boolean;
    opensource_llm: boolean;
  };
  capabilities: {
    chat: boolean;
    deepThinking: boolean;
    webSearch: boolean;
    vision: boolean;
    tts: boolean;
    imageGeneration: boolean;
  };
}

export function getOpenAiApiKey(): string | undefined {
  const vaultSecret = getDecryptedSecret("openai");
  if (vaultSecret?.apiKey) return vaultSecret.apiKey;
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key || key === "MY_OPENAI_API_KEY") return undefined;
  return key;
}

export function getProviderHealth(): ProviderStatus {
  const all = listIntegrations();
  const managedLocal = getManagedLocalLlmEndpoint();
  const isReady = (id: string) => {
    const rec = all.find((x) => x.id === id);
    if (id === "llama_cpp" && managedLocal.operational) {
      return rec?.enabled !== false;
    }
    return Boolean(rec?.connected && rec?.enabled);
  };

  const configuredProviders = {
    gemini: isReady("gemini"),
    openai: isReady("openai"),
    anthropic: isReady("anthropic"),
    openrouter: isReady("openrouter"),
    groq: isReady("groq"),
    mistral: isReady("mistral"),
    deepseek: isReady("deepseek"),
    ollama: isReady("ollama"),
    llama_cpp: isReady("llama_cpp"),
    opensource_llm: isReady("opensource_llm"),
  };

  const activeList = Object.entries(configuredProviders)
    .filter(([, v]) => v)
    .map(([k]) => k);

  if (activeList.length > 0) {
    const primary = activeList[0];
    const mode: ProviderMode =
      primary === "gemini"
        ? "online-gemini"
        : primary === "openai"
        ? "online-openai"
        : primary === "anthropic"
        ? "online-claude"
        : primary === "llama_cpp" && managedLocal.operational
        ? "offline-llama-cpp"
        : activeList.length > 1
        ? "online-multi"
        : "online-opensource";

    return {
      mode,
      online: activeList.some((p) => p !== "ollama" && p !== "llama_cpp"),
      activeProvider: primary,
      modelLabel:
        primary === "llama_cpp" && managedLocal.operational
          ? managedLocal.modelName || managedLocal.modelId || "AETHER Local LLM"
          : "AETHER",
      configuredProviders,
      capabilities: {
        chat: true,
        deepThinking:
          configuredProviders.gemini ||
          configuredProviders.anthropic ||
          configuredProviders.deepseek,
        webSearch: true,
        vision:
          configuredProviders.gemini ||
          configuredProviders.openai ||
          configuredProviders.anthropic,
        tts: true,
        imageGeneration: configuredProviders.gemini || configuredProviders.openai,
      },
    };
  }

  return {
    mode: "offline-builtin",
    online: false,
    activeProvider: "builtin",
    modelLabel: "AETHER",
    configuredProviders,
    capabilities: {
      chat: true,
      deepThinking: false,
      webSearch: true,
      vision: false,
      tts: false,
      imageGeneration: false,
    },
  };
}

export function formatFriendlyAiError(err: unknown): {
  status: number;
  friendlyMessage: string;
  isQuotaOrAuth: boolean;
} {
  const raw = err instanceof Error ? err.message : String(err);
  if (/429|RESOURCE_EXHAUSTED|rate limit|quota/i.test(raw)) {
    return {
      status: 429,
      friendlyMessage:
        "The connected AI service reached its usage limit for this request.",
      isQuotaOrAuth: true,
    };
  }
  if (/401|403|API_KEY_INVALID|PERMISSION_DENIED|invalid x-api-key|incorrect api key/i.test(raw)) {
    return {
      status: 403,
      friendlyMessage:
        "The configured API key is invalid or lacks permission for this service.",
      isQuotaOrAuth: true,
    };
  }
  return {
    status: 500,
    friendlyMessage: raw.length > 220 ? `${raw.slice(0, 220)}...` : raw,
    isQuotaOrAuth: false,
  };
}

export async function runLiveSearchWithSynthesis(
  query: string,
  options?: { fresh?: boolean }
): Promise<{
  query: string;
  subQueries: string[];
  providersSucceeded: string[];
  freshnessNote?: string;
  results: WebSearchResult[];
  conflictNotes: string[];
  recommendations?: OptionComparisonReport["recommendations"];
  cacheHit: boolean;
  summary: string;
  providerMode: ProviderMode;
  modelLabel: string;
  warning?: string;
}> {
  const bypassCache = Boolean(options?.fresh) || isFreshSearchRequested(query);
  const live = await performLiveWebSearch(query, {
    bypassCache,
    readTopPages: true,
  });

  if (live.results.length === 0) {
    return {
      query: live.query,
      subQueries: live.subQueries,
      providersSucceeded: live.providersSucceeded,
      freshnessNote: live.freshnessNote,
      results: [],
      conflictNotes: [],
      cacheHit: live.cacheHit,
      summary: "",
      providerMode: getGeminiApiKey() ? "online-gemini" : "offline-builtin",
      modelLabel: "AETHER",
      warning:
        live.errors.length > 0
          ? `Live search providers could not be reached (${live.errors[0]}). Please retry.`
          : "No matching web results were found for this query.",
    };
  }

  const wantsComparison = isComparisonOrRecommendationQuery(live.query);
  let recommendations: OptionComparisonReport["recommendations"] | undefined;
  if (wantsComparison) {
    const comp = await compareAndRecommendOptions(live.query, {
      deepRead: true,
      bypassCache: false,
    });
    recommendations = comp.recommendations;
  }

  const contextLines = live.results
    .map((r, i) => {
      const dateStr = r.publishedAt ? ` | Date: ${r.publishedAt}` : "";
      const factsStr =
        r.keyFacts && r.keyFacts.length > 0
          ? `\nExtracted Facts: ${r.keyFacts.slice(0, 2).join(" ")}`
          : r.excerpt
          ? `\nPage Excerpt: ${r.excerpt.slice(0, 240)}`
          : "";
      return `[${i + 1}] ${r.title} (${r.source}${dateStr} | Reliability: ${
        r.reliabilityScore ?? 65
      }/100)\nURL: ${r.url}\nSnippet: ${r.snippet}${factsStr}`;
    })
    .join("\n\n");

  const prompt = [
    `User Query: "${live.query}"`,
    `Detected Language: ${live.language} | Search Intent: ${live.intent}`,
    `Sub-queries Searched: ${live.subQueries.join(" | ")}`,
    live.freshnessNote ? `Freshness: ${live.freshnessNote}` : "",
    "",
    "Retrieved Multi-Website Evidence:",
    contextLines,
    live.conflictNotes.length > 0
      ? `\nConflict / Freshness Alerts: ${live.conflictNotes.join(" ")}`
      : "",
    "",
    [
      "Instructions for AETHER:",
      "- Answer naturally in the user's language (English, Hindi, or Hinglish) using ONLY verified facts from the retrieved evidence above.",
      "- Include publication/update dates where available, and note uncertainty or missing facts honestly instead of guessing.",
      wantsComparison
        ? "- Compare relevant candidates (features, pricing/free tier, reliability, pros & limitations) and highlight Best Overall / Best Free / Best Performance / Best Value / Best Alternative only where relevant."
        : "- Synthesize clear direct answers with inline clickable Markdown source links.",
      "- Never fabricate URLs, benchmarks, or prices not present in the retrieved evidence.",
    ].join("\n"),
  ]
    .filter(Boolean)
    .join("\n");

  const offline = isOfflinePolicyActive();
  const routing = resolveModelCandidates({
    hasImages: false,
    needsDeepThinking: wantsComparison,
    isCoding: live.intent === "code_repo",
    forceOffline: offline,
  });

  const geminiRec = getIntegrationRecord("gemini");
  if (!offline && getGeminiApiKey() && (geminiRec?.enabled ?? true)) {
    try {
      const ai = getAiClient();
      const resp = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
      });

      if (resp.text && resp.text.trim()) {
        return {
          query: live.query,
          subQueries: live.subQueries,
          providersSucceeded: live.providersSucceeded,
          freshnessNote: live.freshnessNote,
          results: live.results,
          conflictNotes: live.conflictNotes,
          recommendations,
          cacheHit: live.cacheHit,
          summary: resp.text.trim(),
          providerMode: "online-gemini",
          modelLabel: "AETHER",
        };
      }
    } catch {
      // Fall through to connected non-Gemini providers or structured evidence summary
    }
  }

  for (const cand of routing.candidates.filter((c) => c.provider !== "gemini")) {
    try {
      const summary = await executeStructuredProviderTurn({
        provider: cand.provider,
        model: cand.model,
        systemInstruction:
          "You synthesize verified multi-website research accurately. Only cite URLs explicitly provided in the retrieved evidence, highlight dates, and never present unverified claims as confirmed facts.",
        messages: [{ role: "user", content: prompt }],
      });
      if (summary) {
        return {
          query: live.query,
          subQueries: live.subQueries,
          providersSucceeded: live.providersSucceeded,
          freshnessNote: live.freshnessNote,
          results: live.results,
          conflictNotes: live.conflictNotes,
          recommendations,
          cacheHit: live.cacheHit,
          summary,
          providerMode:
            cand.provider === "openai"
              ? "online-openai"
              : cand.provider === "anthropic"
              ? "online-claude"
              : "online-multi",
          modelLabel: "AETHER",
        };
      }
    } catch {
      // Try next provider
    }
  }

  const fallbackLines: string[] = [];
  if (recommendations?.bestOverall) {
    fallbackLines.push(
      `**Best Overall Candidate:** [${recommendations.bestOverall.title}](${recommendations.bestOverall.url}) — ${recommendations.bestOverall.pricingCue}`
    );
    if (
      recommendations.bestFree &&
      recommendations.bestFree.url !== recommendations.bestOverall.url
    ) {
      fallbackLines.push(
        `**Best Free / Open-Source:** [${recommendations.bestFree.title}](${recommendations.bestFree.url}) — ${recommendations.bestFree.licenseOrOpenSource}`
      );
    }
    if (
      recommendations.bestAlternative &&
      recommendations.bestAlternative.url !== recommendations.bestOverall.url
    ) {
      fallbackLines.push(
        `**Alternative:** [${recommendations.bestAlternative.title}](${recommendations.bestAlternative.url})`
      );
    }
    fallbackLines.push("");
  }

  fallbackLines.push(
    ...live.results.slice(0, 6).map((r) => {
      const meta = [
        r.source,
        r.publishedAt ? `Updated ${r.publishedAt}` : null,
        `Reliability ${r.reliabilityScore ?? 65}/100`,
      ]
        .filter(Boolean)
        .join(" · ");
      const fact =
        r.keyFacts && r.keyFacts.length > 0 ? r.keyFacts[0] : r.snippet;
      return `- **[${r.title}](${r.url})** (${meta}): ${fact}`;
    })
  );

  return {
    query: live.query,
    subQueries: live.subQueries,
    providersSucceeded: live.providersSucceeded,
    freshnessNote: live.freshnessNote,
    results: live.results,
    conflictNotes: live.conflictNotes,
    recommendations,
    cacheHit: live.cacheHit,
    summary: fallbackLines.join("\n"),
    providerMode: "online-web-fallback",
    modelLabel: "AETHER",
  };
}
