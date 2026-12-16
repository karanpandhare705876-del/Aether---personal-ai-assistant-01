export interface ParsedSseEvent {
  event: string;
  data: string;
}

export interface ConversationScrollState {
  scrollTop: number;
  isNearBottom: boolean;
  visibleCount: number;
}

/**
 * Incrementally parses Server-Sent Events (SSE) chunks while preserving
 * multi-line `data:` fields, handling CRLF/LF delimiters, and flushing any
 * trailing event when `flush` is true on stream EOF.
 */
export function parseSseBuffer(
  chunkBuffer: string,
  flush = false
): { events: ParsedSseEvent[]; remainder: string } {
  let working = chunkBuffer;
  let heldTrailingCr = "";
  if (!flush && working.endsWith("\r")) {
    heldTrailingCr = "\r";
    working = working.slice(0, -1);
  }
  const normalized = working.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rawBlocks = normalized.split("\n\n");
  const remainder = flush ? "" : (rawBlocks.pop() ?? "") + heldTrailingCr;

  const events: ParsedSseEvent[] = [];
  for (const block of rawBlocks) {
    if (!block.trim()) continue;
    const lines = block.split("\n");
    let eventName = "message";
    const dataLines: string[] = [];

    for (const line of lines) {
      if (!line || line.startsWith(":")) continue;
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim() || "message";
      } else if (line.startsWith("data:")) {
        const afterColon = line.slice(5);
        dataLines.push(afterColon.startsWith(" ") ? afterColon.slice(1) : afterColon);
      }
    }

    if (dataLines.length > 0) {
      events.push({
        event: eventName,
        data: dataLines.join("\n"),
      });
    }
  }

  return { events, remainder };
}

/**
 * Safely parses an SSE JSON payload without throwing on partial/corrupted chunks.
 */
export function safeParseSseJson(rawData: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(rawData);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Computes adjusted height below the top app bar when mobile virtual keyboards
 * or visualViewport offsets shrink the visible area, returning null when full
 * viewport height applies cleanly.
 */
export function computeMobileChatHeight(
  vvHeight: number,
  windowInnerHeight: number,
  vvOffsetTop = 0,
  topBarHeight = 56
): number | null {
  if (!Number.isFinite(vvHeight) || !Number.isFinite(windowInnerHeight) || vvHeight <= 0) {
    return null;
  }
  const keyboardOpen = vvHeight < windowInnerHeight - 70;
  const shifted = vvOffsetTop > 4;
  if (!keyboardOpen && !shifted) {
    return null;
  }
  const effectiveTopBar = Math.max(0, topBarHeight - Math.max(0, vvOffsetTop));
  return Math.max(240, Math.round(vvHeight - effectiveTopBar));
}

/**
 * Prevents background session hydration from overwriting a conversation once
 * the user has started typing, sending, or switching chats.
 */
export function shouldApplyInitialSessionHydration(params: {
  userInteracted: boolean;
  conversationCount: number;
  activeMessagesLength: number;
}): boolean {
  if (params.userInteracted) return false;
  return params.conversationCount === 1 && params.activeMessagesLength === 0;
}
