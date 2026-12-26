import React, { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import {
  AlertTriangle,
  AudioLines,
  BookmarkPlus,
  Check,
  Copy,
  Database,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Loader2,
  MoreVertical,
  Music,
  Pause,
  Play,
  Plug,
  RotateCw,
  Share2,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  VolumeX,
  Type as TypeIcon,
} from "lucide-react";
import { AssistantCompanionId, ChatMessage, DeviceAutomationActionMeta } from "../types/aether";
import { authFetch } from "../utils/apiClient";
import { VoicePlaybackStatus, voiceAudioController } from "../utils/voicePlayer";
import { DeviceAutomationCard } from "./DeviceAutomationCard";

function formatSourceRetrievedAt(ts?: number): string | null {
  if (!ts || !Number.isFinite(ts)) return null;
  return new Date(ts).toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

const DISLIKE_REASONS = ["Too long", "Inaccurate", "Code error", "Off-topic"];
const MARKDOWN_REMARK_PLUGINS = [remarkGfm];
const MARKDOWN_REHYPE_PLUGINS = [rehypeHighlight];

function stripInlineToolTrace(raw: string): string {
  return raw
    .replace(/(?:^|\n)\s*\[Read tool\][^\n]*(?:\n|$)/gi, "\n")
    .replace(/(?:^|\n)\s*\[Tool:\s*read[^\]]*\][^\n]*(?:\n|$)/gi, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface ChatMessageRowProps {
  msg: ChatMessage;
  activeCompanion: AssistantCompanionId;
  isConversationStreaming: boolean;
  deepThinking: boolean;
  webSearchEnabled?: boolean;
  isSpeakingThis: boolean;
  isLoadingTtsThis: boolean;
  playbackStatus: VoicePlaybackStatus;
  activeVoiceLabel?: string;
  speechProgress: { msgId: string; ratio: number; spokenSnippet: string } | null;
  isCopied: boolean;
  isEditing: boolean;
  dislikeOpen: boolean;
  copiedCodeKey: string | null;
  onCopy: (msgId: string, content: string) => void;
  onCopyCode: (key: string, code: string) => void;
  onToggleVoicePlayback: (msg: ChatMessage) => void;
  onStopVoicePlayback: () => void;
  onShare: (msg: ChatMessage) => void;
  onRateMessage: (
    msgId: string,
    rating: "like" | "dislike",
    reason?: string,
    details?: string
  ) => void;
  onReportMessage: (msgId: string, reason: string) => void;
  onRegenerateResponse: (
    assistantMsgId: string,
    options: { deepThinking: boolean; webSearch: boolean; forceWebSearch?: boolean }
  ) => void;
  onStartEdit: (msgId: string, content: string) => void;
  onCancelEdit: () => void;
  onSaveEdit: (
    msgId: string,
    nextText: string,
    options: { deepThinking: boolean; webSearch: boolean }
  ) => void;
  onToggleDislikePicker: (msgId: string) => void;
  onCloseDislikePicker: () => void;
  onOpenIntegrations: () => void;
  onLongPressMessage: (msg: ChatMessage, clientX: number, clientY: number) => void;
  onSelectText?: (msg: ChatMessage) => void;
  onUpdateAutomation?: (msgId: string, updated: DeviceAutomationActionMeta) => void;
  onOpenIdeWorkspace?: (projectId?: string) => void;
  isFindMatched?: boolean;
  isFindCurrent?: boolean;
}

const ChatMessageRowInner: React.FC<ChatMessageRowProps> = ({
  msg,
  activeCompanion: _activeCompanion,
  isConversationStreaming,
  deepThinking,
  webSearchEnabled = true,
  isSpeakingThis,
  isLoadingTtsThis,
  playbackStatus,
  activeVoiceLabel,
  speechProgress,
  isCopied,
  isEditing,
  dislikeOpen,
  copiedCodeKey,
  onCopy,
  onCopyCode,
  onToggleVoicePlayback,
  onStopVoicePlayback,
  onShare,
  onRateMessage,
  onReportMessage,
  onRegenerateResponse,
  onStartEdit: _onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onToggleDislikePicker,
  onCloseDislikePicker,
  onOpenIntegrations,
  onLongPressMessage,
  onSelectText,
  onUpdateAutomation,
  onOpenIdeWorkspace,
  isFindMatched = false,
  isFindCurrent = false,
}) => {
  const [editingText] = useState(msg.content);
  const [editDraft, setEditDraft] = useState(msg.content);
  const [dislikeReason, setDislikeReason] = useState("Inaccurate");
  const [dislikeDetails, setDislikeDetails] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);
  const [inspectedSourceKey, setInspectedSourceKey] = useState<string | null>(null);
  const [savedSourceState, setSavedSourceState] = useState<
    Record<string, "saving" | "saved" | "exists" | "error">
  >({});
  const [savedSourceNote, setSavedSourceNote] = useState<Record<string, string>>({});

  const moreMenuRef = useRef<HTMLDivElement>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdOriginRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setEditDraft(msg.content);
  }, [msg.content, isEditing]);

  useEffect(() => {
    if (!moreOpen) return;
    const onOutside = (ev: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(ev.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [moreOpen]);

  const cancelHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    holdOriginRef.current = null;
  };

  const isUser = msg.role === "user";
  let codeBlockIdx = 0;

  return (
    <article
      id={`chat-msg-${msg.id}`}
      className={`aether-fade-in flex w-full min-w-0 flex-col rounded-2xl transition-all duration-150 ${
        isUser ? "items-end" : "items-start"
      } ${
        isFindCurrent
          ? "ring-2 ring-sky-400/80 bg-sky-950/20 px-2 py-1"
          : isFindMatched
          ? "ring-1 ring-sky-500/40 bg-sky-950/10 px-2 py-1"
          : ""
      }`}
    >
      <div
        onPointerDown={(e) => {
          if (isEditing || msg.isStreaming) return;
          if ((e.target as HTMLElement)?.closest("button, a, textarea, input")) return;
          const cx = e.clientX;
          const cy = e.clientY;
          holdOriginRef.current = { x: cx, y: cy };
          holdTimerRef.current = window.setTimeout(() => {
            holdOriginRef.current = null;
            onLongPressMessage(msg, cx, cy);
          }, 460);
        }}
        onPointerMove={(e) => {
          if (!holdOriginRef.current) return;
          if (
            Math.hypot(
              e.clientX - holdOriginRef.current.x,
              e.clientY - holdOriginRef.current.y
            ) > 10
          ) {
            cancelHold();
          }
        }}
        onPointerUp={cancelHold}
        onPointerCancel={cancelHold}
        onContextMenu={(e) => {
          if (isEditing || msg.isStreaming) return;
          if ((e.target as HTMLElement)?.closest("a")) return;
          e.preventDefault();
          cancelHold();
          onLongPressMessage(msg, e.clientX, e.clientY);
        }}
        className={
          isUser
            ? "max-w-[85%] sm:max-w-[70%] min-w-0 break-words [overflow-wrap:anywhere] rounded-[22px] px-4 py-2.5 bg-[#163a9c] text-white select-text shadow-[0_2px_12px_rgba(22,58,156,0.28)]"
            : "w-full min-w-0 max-w-full break-words [overflow-wrap:anywhere] py-1 text-neutral-100 select-text"
        }
      >
        {msg.attachments && msg.attachments.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2">
            {msg.attachments.map((att) =>
              att.kind === "image" && att.previewUrl ? (
                <img
                  key={att.id}
                  src={att.previewUrl}
                  alt={att.name}
                  className="h-32 w-32 rounded-xl object-cover border border-neutral-700"
                />
              ) : att.kind === "audio" && att.previewUrl ? (
                <div
                  key={att.id}
                  className="flex flex-col gap-1.5 rounded-xl border border-neutral-700 bg-black p-2.5 text-xs text-neutral-200 max-w-xs"
                >
                  <div className="flex items-center gap-1.5">
                    <Music className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                    <span className="truncate">{att.name}</span>
                  </div>
                  <audio
                    controls
                    src={att.previewUrl}
                    className="h-8 w-56 max-w-full"
                  />
                </div>
              ) : att.kind === "video" && att.previewUrl ? (
                <div
                  key={att.id}
                  className="flex flex-col gap-1.5 rounded-xl border border-neutral-700 bg-black p-2 text-xs text-neutral-200 max-w-xs"
                >
                  <video
                    controls
                    src={att.previewUrl}
                    className="max-h-40 rounded-lg bg-black"
                  />
                  <span className="truncate text-[11px] text-neutral-400">
                    {att.name}
                  </span>
                </div>
              ) : (
                <div
                  key={att.id}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 bg-black px-2.5 py-1.5 text-xs text-neutral-200"
                >
                  <FileText className="h-3.5 w-3.5 text-neutral-400 shrink-0" />
                  <span className="max-w-[180px] truncate">{att.name}</span>
                </div>
              )
            )}
          </div>
        )}

        {msg.generatedImages && msg.generatedImages.length > 0 && (
          <div className="mb-3 space-y-2">
            {msg.generatedImages.map((img) => (
              <div
                key={img.id}
                className="overflow-hidden rounded-xl border border-neutral-700 bg-black"
              >
                <img
                  src={img.dataUrl}
                  alt={img.prompt}
                  className="max-h-96 w-full object-contain"
                />
              </div>
            ))}
          </div>
        )}

        {isEditing && isUser ? (
          <div className="space-y-2 min-w-[240px]">
            <textarea
              rows={3}
              value={editDraft || editingText}
              onChange={(e) => setEditDraft(e.target.value)}
              className="w-full rounded-xl border border-white/25 bg-black/50 p-2.5 text-sm text-white focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onCancelEdit}
                className="rounded-lg border border-white/20 px-3 py-1 text-xs text-neutral-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!editDraft.trim() || isConversationStreaming}
                onClick={() => {
                  const nextTxt = editDraft.trim();
                  if (!nextTxt) return;
                  onSaveEdit(msg.id, nextTxt, {
                    deepThinking,
                    webSearch: webSearchEnabled,
                  });
                }}
                className="rounded-lg bg-white px-3 py-1 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
              >
                Save & Send
              </button>
            </div>
          </div>
        ) : isUser ? (
          <p className="text-[15px] leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-white">
            {msg.content}
          </p>
        ) : (
          <>
            {(msg.content || (msg.isStreaming && !msg.error)) && (
              <div className="aether-prose aether-prose-mono max-w-full min-w-0 break-words [overflow-wrap:anywhere]">
                {msg.content ? (
                  <ReactMarkdown
                    remarkPlugins={MARKDOWN_REMARK_PLUGINS}
                    rehypePlugins={MARKDOWN_REHYPE_PLUGINS}
                    components={{
                      pre({ children }) {
                        return <>{children}</>;
                      },
                      table({ children }) {
                        return (
                          <div className="my-3 w-full max-w-full overflow-x-auto rounded-lg border border-neutral-800">
                            <table className="!my-0">{children}</table>
                          </div>
                        );
                      },
                      code({ className, children, ...props }) {
                        const match = /language-(\w+)/.exec(className || "");
                        const codeText = String(children).replace(/\n$/, "");
                        const isBlock = Boolean(match) || codeText.includes("\n");
                        if (!isBlock) {
                          return (
                            <code className={className} {...props}>
                              {children}
                            </code>
                          );
                        }
                        const lang = match?.[1] ?? "code";
                        const key = `${msg.id}-cb-${codeBlockIdx++}`;
                        return (
                          <div className="my-3 max-w-full overflow-hidden rounded-xl border border-neutral-800 bg-black">
                            <div className="flex items-center justify-between border-b border-neutral-800 bg-[#0d0d0f] px-3 py-1.5 text-[11px] text-neutral-400">
                              <span className="font-mono">{lang}</span>
                              <button
                                type="button"
                                aria-label="Copy code block"
                                onClick={() => onCopyCode(key, codeText)}
                                className="inline-flex items-center gap-1 text-neutral-300 hover:text-white cursor-pointer"
                              >
                                {copiedCodeKey === key ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                            <pre className="!m-0 !border-0 !rounded-none p-3.5 overflow-x-auto">
                              <code className={className} {...props}>
                                {codeText}
                              </code>
                            </pre>
                          </div>
                        );
                      },
                    }}
                  >
                    {stripInlineToolTrace(msg.content)}
                  </ReactMarkdown>
                ) : msg.isStreaming ? (
                  <span className="inline-flex items-center gap-2 text-sm text-neutral-400">
                    <Loader2 className="h-4 w-4 animate-spin text-white" />
                    <span>Thinking...</span>
                  </span>
                ) : null}
              </div>
            )}

            {msg.error && (
              <div className={`${msg.content ? "mt-3 border-t border-amber-500/25 pt-2.5" : ""} space-y-2.5`}>
                <div className="flex items-start gap-2 text-sm text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                  <p>
                    {msg.content.trim()
                      ? `Response interrupted: ${msg.error}`
                      : msg.error}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isConversationStreaming}
                    onClick={() =>
                      onRegenerateResponse(msg.id, {
                        deepThinking,
                        webSearch: webSearchEnabled,
                      })
                    }
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    <span>Retry</span>
                  </button>
                  {(msg.errorCode === "NO_PROVIDER_CONFIGURED" ||
                    msg.errorCode === "AUTH_OR_QUOTA") && (
                    <button
                      type="button"
                      onClick={onOpenIntegrations}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-neutral-700 bg-black px-3 py-1.5 text-xs font-medium text-neutral-200 hover:border-neutral-500 hover:text-white cursor-pointer"
                    >
                      <Plug className="h-3.5 w-3.5" />
                      <span>
                        {msg.errorCode === "AUTH_OR_QUOTA"
                          ? "Fix API Key"
                          : "Open Plugins & APIs"}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {isSpeakingThis && speechProgress?.msgId === msg.id && (
              <div className="mt-3 rounded-xl border border-sky-500/35 bg-sky-950/20 px-3 py-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px] text-white">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <AudioLines className="h-3.5 w-3.5" />
                    <span>
                      {playbackStatus === "paused"
                        ? "Speech paused"
                        : `Speaking (${activeVoiceLabel || "ORION"})`}
                    </span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono tabular-nums">
                      {Math.round(speechProgress.ratio * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        playbackStatus === "paused"
                          ? voiceAudioController.resume()
                          : voiceAudioController.pause()
                      }
                      aria-label={
                        playbackStatus === "paused"
                          ? "Resume speech"
                          : "Pause speech"
                      }
                      className="rounded-md border border-sky-500/40 bg-black px-1.5 py-0.5 text-[10px] text-white hover:border-sky-400 cursor-pointer inline-flex items-center gap-1"
                    >
                      {playbackStatus === "paused" ? (
                        <Play className="h-2.5 w-2.5" />
                      ) : (
                        <Pause className="h-2.5 w-2.5" />
                      )}
                      <span>
                        {playbackStatus === "paused" ? "Resume" : "Pause"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={onStopVoicePlayback}
                      aria-label="Stop speech"
                      className="rounded-md border border-neutral-700 bg-black px-1.5 py-0.5 text-[10px] text-neutral-300 hover:text-white cursor-pointer"
                    >
                      Stop
                    </button>
                  </div>
                </div>
                <div className="h-1 w-full overflow-hidden rounded-full bg-neutral-800">
                  <div
                    className="h-full bg-sky-400 transition-all duration-150"
                    style={{
                      width: `${Math.max(
                        4,
                        Math.round(speechProgress.ratio * 100)
                      )}%`,
                    }}
                  />
                </div>
                {speechProgress.spokenSnippet && (
                  <p className="text-[11px] text-white/95 italic truncate">
                    “...{speechProgress.spokenSnippet}”
                  </p>
                )}
              </div>
            )}
          </>
        )}

        {/* Source Conflict Notice */}
        {msg.conflictNotes && msg.conflictNotes.length > 0 && !msg.isStreaming && (
          <div className="mt-3 rounded-xl border border-neutral-700 bg-black px-3 py-2 text-[11px] text-neutral-300 space-y-1">
            <div className="flex items-center gap-1.5 font-medium text-white">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
              <span>Source Comparison Notice</span>
            </div>
            {msg.conflictNotes.map((note, idx) => (
              <p key={idx} className="text-neutral-400">
                {note}
              </p>
            ))}
          </div>
        )}

        {/* Search Error with Retry */}
        {msg.searchError && !msg.isStreaming && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-700 bg-black px-3 py-2 text-xs text-neutral-200">
            <span>{msg.searchError}</span>
            <button
              type="button"
              onClick={() =>
                onRegenerateResponse(msg.id, {
                  deepThinking,
                  webSearch: true,
                  forceWebSearch: true,
                })
              }
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
            >
              <RotateCw className="h-3 w-3" />
              <span>Retry Search</span>
            </button>
          </div>
        )}

        {/* Mobile & Web Automation Action Card */}
        {msg.deviceAutomation?.isCommand && !msg.isStreaming && (
          <DeviceAutomationCard
            automation={msg.deviceAutomation}
            executionKey={msg.id}
            onOpenIdeWorkspace={
              onOpenIdeWorkspace
                ? () => onOpenIdeWorkspace(msg.deviceAutomation?.projectId)
                : undefined
            }
            onUpdateAutomation={
              onUpdateAutomation
                ? (updated) => onUpdateAutomation(msg.id, updated)
                : undefined
            }
          />
        )}

        {/* Verified Internal & Web Sources */}
        {msg.sources && msg.sources.length > 0 && (
          <div className="mt-3 border-t border-neutral-800 pt-2.5 space-y-2">
            <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">
              Evidence &amp; Grounding Sources ({msg.sources.length})
            </div>
            <div className="space-y-1.5">
              {msg.sources.map((src, idx) => {
                const sourceKey = `${src.uri}-${idx}`;
                const isInternal =
                  src.originKind === "internal" || src.uri.startsWith("local://");
                const isPublicWeb = /^https?:\/\//i.test(src.uri) && !isInternal;
                const isInspected = inspectedSourceKey === sourceKey;
                const saveState = savedSourceState[sourceKey];
                const retrievedLabel = formatSourceRetrievedAt(src.retrievedAt);
                const meta = [
                  src.sourceName || src.source,
                  src.publishedAt ? `Published: ${src.publishedAt}` : null,
                  retrievedLabel ? `Retrieved: ${retrievedLabel}` : null,
                  src.reliabilityScore
                    ? `${src.reliabilityTier ?? "Source"} · ${src.reliabilityScore}/100`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ");

                const handleSaveSourceToKnowledge = async () => {
                  if (!isPublicWeb || saveState === "saving") return;
                  setSavedSourceState((prev) => ({ ...prev, [sourceKey]: "saving" }));
                  try {
                    const resp = await authFetch("/api/learning/universal/ingest-url", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        url: src.uri,
                        title: src.title,
                      }),
                    });
                    const data = (await resp.json()) as {
                      ok?: boolean;
                      action?: "created" | "updated" | "duplicate_skipped";
                      error?: string;
                    };
                    if (!resp.ok || !data.ok) {
                      throw new Error(data.error || "Could not save source.");
                    }
                    const nextState =
                      data.action === "duplicate_skipped" ? "exists" : "saved";
                    setSavedSourceState((prev) => ({ ...prev, [sourceKey]: nextState }));
                    setSavedSourceNote((prev) => ({
                      ...prev,
                      [sourceKey]:
                        nextState === "exists"
                          ? "Already indexed in Knowledge Center."
                          : "Saved to permanent Knowledge Center.",
                    }));
                  } catch (err) {
                    setSavedSourceState((prev) => ({ ...prev, [sourceKey]: "error" }));
                    setSavedSourceNote((prev) => ({
                      ...prev,
                      [sourceKey]:
                        err instanceof Error ? err.message : "Failed to save source.",
                    }));
                  }
                };

                return (
                  <div
                    key={sourceKey}
                    className="rounded-xl border border-neutral-800 bg-black p-2.5 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-mono ${
                            isInternal
                              ? "border-amber-500/35 bg-amber-950/20 text-amber-300"
                              : "border-sky-500/35 bg-sky-950/20 text-sky-300"
                          }`}
                        >
                          {isInternal ? (
                            <Database className="h-2.5 w-2.5" />
                          ) : (
                            <Globe className="h-2.5 w-2.5" />
                          )}
                          <span>{isInternal ? "Internal KB" : "Live Web"}</span>
                        </span>

                        {isPublicWeb ? (
                          <a
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-neutral-200 hover:text-white truncate"
                          >
                            <span className="truncate">{src.title}</span>
                            <ExternalLink className="h-3 w-3 shrink-0 text-neutral-400" />
                          </a>
                        ) : (
                          <span className="text-xs font-medium text-neutral-200 truncate">
                            {src.title}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setInspectedSourceKey(isInspected ? null : sourceKey)
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-neutral-800 bg-[#0d0d0f] px-2 py-1 text-[10px] text-neutral-300 hover:border-neutral-600 hover:text-white cursor-pointer"
                        >
                          <Eye className="h-3 w-3" />
                          <span>{isInspected ? "Hide" : "Inspect"}</span>
                        </button>

                        {isPublicWeb && (
                          <button
                            type="button"
                            disabled={saveState === "saving" || saveState === "saved" || saveState === "exists"}
                            onClick={() => void handleSaveSourceToKnowledge()}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] cursor-pointer disabled:opacity-70 ${
                              saveState === "saved" || saveState === "exists"
                                ? "border-emerald-500/40 bg-emerald-950/20 text-emerald-300"
                                : saveState === "error"
                                ? "border-amber-500/40 bg-amber-950/20 text-amber-200"
                                : "border-neutral-800 bg-[#0d0d0f] text-neutral-300 hover:border-neutral-600 hover:text-white"
                            }`}
                          >
                            {saveState === "saving" ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : saveState === "saved" || saveState === "exists" ? (
                              <Check className="h-3 w-3" />
                            ) : (
                              <BookmarkPlus className="h-3 w-3" />
                            )}
                            <span>
                              {saveState === "saving"
                                ? "Saving..."
                                : saveState === "saved"
                                ? "Saved"
                                : saveState === "exists"
                                ? "In KB"
                                : saveState === "error"
                                ? "Retry Save"
                                : "Save to KB"}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    {meta && (
                      <div className="text-[10px] font-mono text-neutral-400 tabular-nums">
                        {meta}
                      </div>
                    )}

                    {savedSourceNote[sourceKey] && (
                      <div
                        className={`text-[10px] ${
                          saveState === "error" ? "text-amber-200" : "text-emerald-300"
                        }`}
                      >
                        {savedSourceNote[sourceKey]}
                      </div>
                    )}

                    {isInspected && (
                      <div className="rounded-lg border border-neutral-800 bg-[#0d0d0f] p-2 text-[11px] text-neutral-300 space-y-1">
                        {src.snippet && <p className="leading-relaxed">{src.snippet}</p>}
                        <div className="font-mono text-[10px] text-neutral-500 break-all">
                          {src.uri}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>


      {/* Assistant Monochrome 6-Icon Action Row matching screenshot: Copy, Like, Dislike, Speak, Share, More (⋮) */}
      {!isUser && !msg.isStreaming && (msg.content.trim() || msg.error) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {msg.content.trim() && (
            <button
              type="button"
              title={isCopied ? "Copied" : "Copy"}
              aria-label={isCopied ? "Copied" : "Copy message"}
              onClick={() => onCopy(msg.id, msg.content)}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-900 hover:text-white transition-colors cursor-pointer"
            >
              {isCopied ? (
                <Check className="h-[17px] w-[17px] text-emerald-400" />
              ) : (
                <Copy className="h-[17px] w-[17px]" />
              )}
            </button>
          )}

          <button
            type="button"
            title="Like response"
            aria-label="Like response"
            onClick={() => {
              onCloseDislikePicker();
              onRateMessage(msg.id, "like");
            }}
            className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg p-1.5 transition-colors cursor-pointer ${
              msg.feedback === "like"
                ? "bg-neutral-800 text-white"
                : "text-neutral-400 hover:bg-neutral-900 hover:text-white"
            }`}
          >
            <ThumbsUp className="h-[17px] w-[17px]" />
          </button>

          <button
            type="button"
            title="Dislike response"
            aria-label="Dislike response"
            onClick={() => {
              setDislikeDetails("");
              onToggleDislikePicker(msg.id);
            }}
            className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg p-1.5 transition-colors cursor-pointer ${
              msg.feedback === "dislike"
                ? "bg-neutral-800 text-amber-300"
                : "text-neutral-400 hover:bg-neutral-900 hover:text-white"
            }`}
          >
            <ThumbsDown className="h-[17px] w-[17px]" />
          </button>

          {msg.content.trim() && (
            <>
              <button
                type="button"
                title={isSpeakingThis ? "Stop playback" : "Speak reply"}
                aria-label={
                  isSpeakingThis ? "Stop playback" : "Speak reply"
                }
                onClick={() => onToggleVoicePlayback(msg)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-900 hover:text-white transition-colors cursor-pointer"
              >
                {isLoadingTtsThis ? (
                  <Loader2 className="h-[17px] w-[17px] animate-spin text-white" />
                ) : isSpeakingThis ? (
                  <VolumeX className="h-[17px] w-[17px] text-white" />
                ) : (
                  <Volume2 className="h-[17px] w-[17px]" />
                )}
              </button>

              <button
                type="button"
                title="Share"
                aria-label="Share message"
                onClick={() => onShare(msg)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-900 hover:text-white transition-colors cursor-pointer"
              >
                <Share2 className="h-[17px] w-[17px]" />
              </button>
            </>
          )}

          <div ref={moreMenuRef} className="relative">
            <button
              type="button"
              title="More options"
              aria-label="More message actions"
              onClick={() => setMoreOpen((v) => !v)}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-900 hover:text-white transition-colors cursor-pointer"
            >
              <MoreVertical className="h-[17px] w-[17px]" />
            </button>
            {moreOpen && (
              <div className="absolute left-0 bottom-10 z-30 w-52 rounded-2xl border border-white/10 bg-[#212124] p-1.5 text-xs text-neutral-100 shadow-2xl">
                {msg.content.trim() && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        onCopy(msg.id, stripInlineToolTrace(msg.content));
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-white/10 cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5 text-neutral-300" />
                      <span>Copy</span>
                    </button>
                    {onSelectText && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoreOpen(false);
                          onSelectText(msg);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-white/10 cursor-pointer"
                      >
                        <TypeIcon className="h-3.5 w-3.5 text-neutral-300" />
                        <span>Select text</span>
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onRegenerateResponse(msg.id, {
                      deepThinking,
                      webSearch: webSearchEnabled,
                    });
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-white/10 cursor-pointer"
                >
                  <RotateCw className="h-3.5 w-3.5 text-neutral-300" />
                  <span>Regenerate</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onRegenerateResponse(msg.id, {
                      deepThinking: true,
                      webSearch: true,
                      forceWebSearch: true,
                    });
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-white/10 cursor-pointer"
                >
                  <Globe className="h-3.5 w-3.5 text-neutral-300" />
                  <span>Fresh Web Search</span>
                </button>
                {msg.content.trim() && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        onToggleVoicePlayback(msg);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-white/10 cursor-pointer"
                    >
                      <Volume2 className="h-3.5 w-3.5 text-neutral-300" />
                      <span>{isSpeakingThis ? "Stop playback" : "Speak reply"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        onShare(msg);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-white/10 cursor-pointer"
                    >
                      <Share2 className="h-3.5 w-3.5 text-neutral-300" />
                      <span>Share</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onToggleDislikePicker(msg.id);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-neutral-200 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>Report issue</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Inline Dislike Reason & Report Picker */}
      {dislikeOpen && (
        <div className="mt-2 w-full max-w-md rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-3 text-xs space-y-2.5">
          <div className="font-medium text-white">What could be improved?</div>
          <div className="flex flex-wrap gap-1.5">
            {DISLIKE_REASONS.map((reason) => (
              <button
                key={reason}
                type="button"
                onClick={() => setDislikeReason(reason)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer ${
                  dislikeReason === reason
                    ? "border-white bg-white text-black font-semibold"
                    : "border-neutral-800 bg-black text-neutral-300"
                }`}
              >
                {reason}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={dislikeDetails}
            onChange={(e) => setDislikeDetails(e.target.value)}
            placeholder="Optional note (guides future response style)..."
            className="w-full min-h-[36px] rounded-xl border border-neutral-800 bg-black px-2.5 py-1.5 text-xs text-white focus:border-neutral-600 focus:outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onReportMessage(
                  msg.id,
                  dislikeDetails.trim()
                    ? `${dislikeReason}: ${dislikeDetails.trim()}`
                    : dislikeReason
                );
                onCloseDislikePicker();
                setDislikeDetails("");
              }}
              className="rounded-lg border border-white/20 px-2.5 py-1 text-[11px] text-white hover:bg-white/10 cursor-pointer"
            >
              {msg.reported ? "Reported" : "Report Issue"}
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCloseDislikePicker}
                className="rounded-lg border border-neutral-800 px-2.5 py-1 text-[11px] text-neutral-400 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onRateMessage(
                    msg.id,
                    "dislike",
                    dislikeReason,
                    dislikeDetails.trim() || undefined
                  );
                  onCloseDislikePicker();
                  setDislikeDetails("");
                }}
                className="rounded-lg bg-white px-3 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
              >
                Submit Feedback
              </button>
            </div>
          </div>
        </div>
      )}
    </article>
  );
};

export const ChatMessageRow = React.memo(ChatMessageRowInner);
