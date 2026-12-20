import type http from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import {
  Behavior,
  type FunctionDeclaration,
  type LiveServerMessage,
  Modality,
  ThinkingLevel,
  Type,
} from "@google/genai";
import { getGeminiApiKey, getLiveAiClient } from "./gemini.ts";
import { isOfflinePolicyActive } from "./modelRouter.ts";
import {
  VOICE_IDENTITIES,
  type ConversationStyle,
  type VoiceIdentityId,
  normalizeServerVoiceId,
  normalizeVoiceTranscript,
} from "./voiceEngine.ts";

interface LiveClientSetupMsg {
  type: "setup" | "audio" | "text" | "switch_voice" | "stop";
  mode?: "conversation" | "transcribe";
  voiceIdentity?: string;
  language?: string;
  conversationStyle?: ConversationStyle;
  thinkingLevel?: "minimal" | "low" | "medium" | "high";
  historySummary?: string;
  audio?: string; // base64 16kHz PCM L16
  text?: string;
}

const LIVE_VOICE_TOOLS: FunctionDeclaration[] = [
  {
    name: "execute_voice_action",
    description:
      "Execute a user-requested voice command inside AETHER such as opening an app, searching the web, generating an image, generating a 3D model, creating a reminder, managing files, switching voice (AIRA/ATLAS), or navigating AETHER tabs.",
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description:
            "One of: open_app, send_message, search_web, manage_files, create_reminder, generate_image, generate_3d, navigate_aether, switch_voice",
        },
        query: { type: Type.STRING, description: "Target app, prompt, search query, or tab name." },
        requiresConfirmation: {
          type: Type.BOOLEAN,
          description: "True for sensitive actions like sending messages or deleting files.",
        },
      },
      required: ["action", "query"],
    },
  },
];

function buildLiveSystemInstruction(
  voiceId: VoiceIdentityId,
  style: ConversationStyle = "natural",
  language = "auto",
  historySummary?: string
): string {
  const desc = VOICE_IDENTITIES[voiceId];
  const styleLine =
    style === "concise"
      ? "Keep spoken answers crisp and brief (1-3 natural sentences)."
      : style === "detailed"
      ? "Give thorough yet conversational spoken explanations."
      : style === "calm"
      ? "Use a gentle, unhurried, reassuring cadence with calm pauses."
      : style === "energetic"
      ? "Use bright, engaged, upbeat conversational energy."
      : style === "empathetic"
      ? "Prioritize emotional warmth, active listening, and gentle encouragement."
      : "Speak naturally like a real-time intelligent human companion.";

  const langLine =
    language && language !== "auto"
      ? `Prefer responding in locale ${language} unless the user switches languages.`
      : "Automatically understand and mirror English, Hindi, Hinglish, Marathi, Japanese, and Korean seamlessly.";

  return [
    desc.baseStylePrompt,
    styleLine,
    langLine,
    "You support natural interruption (barge-in), incomplete spoken sentences, and minor speech transcription typos without questioning the user pedantically.",
    "When the user asks to open an app, search the web, create a reminder, generate an image, generate a 3D model, send a message, manage files, or navigate AETHER, invoke the execute_voice_action tool (mark requiresConfirmation=true for sending messages or destructive file actions).",
    historySummary ? `Recent conversation context:\n${historySummary.slice(0, 1200)}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function safeSend(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === 1) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // socket closed mid-send
    }
  }
}

export function attachLiveVoiceWebSocketServer(server: http.Server): WebSocketServer {
  const wss = new WebSocketServer({
    server,
    path: "/ws/live-voice",
    maxPayload: 2 * 1024 * 1024, // 2MB safety cap
  });

  wss.on("connection", (clientWs: WebSocket, req) => {
    const reqUrl = new URL(req.url || "/ws/live-voice", "http://localhost");
    const initialMode = reqUrl.searchParams.get("mode") === "transcribe" ? "transcribe" : "conversation";
    let activeSession: Awaited<ReturnType<ReturnType<typeof getLiveAiClient>["live"]["connect"]>> | null = null;
    let activeVoiceId: VoiceIdentityId = normalizeServerVoiceId(reqUrl.searchParams.get("voice"));
    let activeStyle: ConversationStyle = "natural";
    let activeLang = reqUrl.searchParams.get("lang") || "auto";
    let closed = false;
    let connecting = false;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (activeSession) {
        try {
          activeSession.close();
        } catch {
          // ignore close error
        }
        activeSession = null;
      }
    };

    const pingTimer = setInterval(() => {
      if (clientWs.readyState === 1) {
        try {
          clientWs.ping();
        } catch {
          cleanup();
        }
      }
    }, 25000);

    clientWs.on("close", () => {
      clearInterval(pingTimer);
      cleanup();
    });
    clientWs.on("error", () => {
      clearInterval(pingTimer);
      cleanup();
    });

    const connectLiveSession = async (setup: LiveClientSetupMsg) => {
      if (connecting || closed) return;
      if (isOfflinePolicyActive()) {
        safeSend(clientWs, {
          type: "unavailable",
          reason: "Strict Offline Mode is active. Using local continuous voice recognition.",
          fallback: "browser-continuous",
        });
        return;
      }
      if (!getGeminiApiKey()) {
        safeSend(clientWs, {
          type: "unavailable",
          reason:
            "GEMINI_API_KEY is not configured in Settings > Secrets. Falling back to local continuous SpeechRecognition + adaptive VAD.",
          fallback: "browser-continuous",
        });
        return;
      }

      connecting = true;
      const mode = setup.mode || initialMode;
      activeVoiceId = normalizeServerVoiceId(setup.voiceIdentity || activeVoiceId);
      activeStyle = setup.conversationStyle || activeStyle;
      activeLang = setup.language || activeLang;

      try {
        const liveAi = getLiveAiClient();
        if (mode === "transcribe") {
          const langCodes =
            activeLang && activeLang !== "auto" ? [activeLang] : [];
          activeSession = await liveAi.live.connect({
            model: "gemini-3.5-transcribe-live",
            config: {
              responseModalities: [Modality.TEXT],
              inputAudioTranscription: {
                languageCodes: langCodes,
              },
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;
                if (content?.interimInputTranscription?.text) {
                  safeSend(clientWs, {
                    type: "interim_transcript",
                    text: content.interimInputTranscription.text,
                  });
                }
                if (content?.inputTranscription?.text) {
                  const norm = normalizeVoiceTranscript(content.inputTranscription.text);
                  safeSend(clientWs, {
                    type: "final_transcript",
                    text: norm.cleaned,
                    corrections: norm.correctionsApplied,
                    looksIncomplete: norm.looksIncomplete,
                  });
                }
              },
              onerror: (ev) => {
                safeSend(clientWs, {
                  type: "error",
                  message: ev instanceof Error ? ev.message : "Live transcription stream error.",
                });
              },
              onclose: () => {
                if (!closed) {
                  safeSend(clientWs, { type: "closed", reason: "Upstream live transcription closed." });
                }
              },
            },
          });
          safeSend(clientWs, {
            type: "ready",
            mode: "transcribe",
            model: "gemini-3.5-transcribe-live",
          });
          return;
        }

        const desc = VOICE_IDENTITIES[activeVoiceId];
        const useThinking =
          setup.thinkingLevel === "low" ||
          setup.thinkingLevel === "medium" ||
          setup.thinkingLevel === "high";

        activeSession = await liveAi.live.connect({
          model: "gemini-4-live",
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: desc.geminiVoice },
              },
            },
            ...(useThinking
              ? {
                  thinkingConfig: {
                    thinkingLevel:
                      setup.thinkingLevel === "high"
                        ? ThinkingLevel.HIGH
                        : setup.thinkingLevel === "medium"
                        ? ThinkingLevel.MEDIUM
                        : ThinkingLevel.LOW,
                  },
                }
              : {}),
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [{ functionDeclarations: LIVE_VOICE_TOOLS }],
            systemInstruction: buildLiveSystemInstruction(
              activeVoiceId,
              activeStyle,
              activeLang,
              setup.historySummary
            ),
          },
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                const norm = normalizeVoiceTranscript(content.inputTranscription.text);
                safeSend(clientWs, {
                  type: "input_transcript",
                  text: norm.cleaned,
                  corrections: norm.correctionsApplied,
                });
              }
              if (content?.outputTranscription?.text) {
                safeSend(clientWs, {
                  type: "output_transcript",
                  text: content.outputTranscription.text,
                });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend(clientWs, {
                    type: "audio",
                    audio: part.inlineData.data,
                    sampleRate: 24000,
                  });
                }
              }
              if (content?.interrupted) {
                safeSend(clientWs, { type: "interrupted" });
              }
              if (content?.turnComplete) {
                safeSend(clientWs, { type: "turn_complete" });
              }
              if (content?.interactionStatus) {
                safeSend(clientWs, {
                  type: "interaction_status",
                  status: content.interactionStatus,
                });
              }
              for (const call of message.toolCall?.functionCalls ?? []) {
                safeSend(clientWs, {
                  type: "tool_call",
                  id: call.id,
                  name: call.name,
                  args: call.args ?? {},
                });
                // Acknowledge non-blocking tool call so live dialogue keeps flowing
                try {
                  activeSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: {
                          status: "dispatched_to_client",
                          note: "Action dispatched to AETHER client automation router.",
                        },
                      },
                    ],
                  });
                } catch {
                  // ignore send error if session already closed
                }
              }
            },
            onerror: (ev) => {
              safeSend(clientWs, {
                type: "error",
                message: ev instanceof Error ? ev.message : "Gemini Live voice session error.",
              });
            },
            onclose: () => {
              if (!closed) {
                safeSend(clientWs, { type: "closed", reason: "Upstream Gemini Live session closed." });
              }
            },
          },
        });

        safeSend(clientWs, {
          type: "ready",
          mode: "conversation",
          model: "gemini-4-live",
          voiceIdentity: activeVoiceId,
          personaName: desc.personaName,
          geminiVoice: desc.geminiVoice,
          sampleRateOut: 24000,
          sampleRateIn: 16000,
        });
      } catch (err) {
        safeSend(clientWs, {
          type: "unavailable",
          reason: err instanceof Error ? err.message : "Could not connect to Gemini Live API.",
          fallback: "browser-continuous",
        });
      } finally {
        connecting = false;
      }
    };

    clientWs.on("message", (rawData) => {
      let msg: LiveClientSetupMsg;
      try {
        msg = JSON.parse(rawData.toString()) as LiveClientSetupMsg;
      } catch {
        return;
      }
      if (msg.type === "setup") {
        void connectLiveSession(msg);
      } else if (msg.type === "audio" && msg.audio && activeSession) {
        try {
          activeSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: "audio/pcm;rate=16000" },
          });
        } catch {
          // ignore stale session error
        }
      } else if (msg.type === "text" && msg.text && activeSession) {
        try {
          activeSession.sendRealtimeInput({ text: msg.text });
        } catch {
          // ignore
        }
      } else if (msg.type === "switch_voice" && activeSession) {
        activeVoiceId = normalizeServerVoiceId(msg.voiceIdentity || activeVoiceId);
        activeStyle = msg.conversationStyle || activeStyle;
        activeLang = msg.language || activeLang;
        try {
          activeSession.sendContextUpdate({
            systemInstruction: buildLiveSystemInstruction(activeVoiceId, activeStyle, activeLang),
          });
          safeSend(clientWs, {
            type: "voice_updated",
            voiceIdentity: activeVoiceId,
            personaName: VOICE_IDENTITIES[activeVoiceId].personaName,
          });
        } catch {
          // ignore
        }
      } else if (msg.type === "stop") {
        cleanup();
        safeSend(clientWs, { type: "closed", reason: "Stopped by user." });
      }
    });
  });

  return wss;
}
