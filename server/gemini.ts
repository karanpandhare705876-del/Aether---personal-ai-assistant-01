import { GoogleGenAI } from "@google/genai";

const cachedAiClients = new Map<string, GoogleGenAI>();
const cachedTtsClients = new Map<string, GoogleGenAI>();

export function getGeminiApiKey(): string | undefined {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === "MY_GEMINI_API_KEY") {
    return undefined;
  }
  return key;
}

export function getAiClient(apiKeyOverride?: string): GoogleGenAI {
  const apiKey = apiKeyOverride?.trim() || getGeminiApiKey();
  if (!apiKey) {
    throw new Error(
      "Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets or connect Google Gemini in Plugins & APIs."
    );
  }
  let client = cachedAiClients.get(apiKey);
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
    cachedAiClients.set(apiKey, client);
  }
  return client;
}

export function getTtsAiClient(apiKeyOverride?: string): GoogleGenAI {
  const apiKey = apiKeyOverride?.trim() || getGeminiApiKey();
  if (!apiKey) {
    throw new Error(
      "Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets or connect Google Gemini in Plugins & APIs."
    );
  }
  let client = cachedTtsClients.get(apiKey);
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
        retryOptions: {
          attempts: 1,
        },
      },
    });
    cachedTtsClients.set(apiKey, client);
  }
  return client;
}

const cachedLiveClients = new Map<string, GoogleGenAI>();

export function getLiveAiClient(apiKeyOverride?: string): GoogleGenAI {
  const apiKey = apiKeyOverride?.trim() || getGeminiApiKey();
  if (!apiKey) {
    throw new Error(
      "Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets to enable Gemini Live voice."
    );
  }
  let client = cachedLiveClients.get(apiKey);
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
    cachedLiveClients.set(apiKey, client);
  }
  return client;
}
