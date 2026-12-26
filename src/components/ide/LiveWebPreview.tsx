import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Monitor,
  RefreshCw,
  Smartphone,
  Tablet,
  Terminal,
  Trash2,
} from "lucide-react";

type ViewportPreset = "full" | "tablet" | "mobile";

export interface PreviewConsoleEntry {
  id: number;
  level: "log" | "info" | "warn" | "error";
  text: string;
  ts: string;
}

export interface LiveWebPreviewProps {
  projectId: string;
  previewKey: number;
  srcDoc: string;
  entryLabel?: string;
  onReload: () => void;
  onConsoleErrorsChange?: (errors: string[]) => void;
}

function escapeScriptTag(code: string): string {
  return code.replace(/<\/script>/gi, "<\\/script>");
}

/**
 * Normalizes a relative asset reference inside HTML (e.g. "./styles.css" -> "styles.css").
 */
function normalizeRelAssetPath(rawHref: string): string | null {
  const clean = rawHref.trim().split("?")[0].split("#")[0];
  if (!clean || /^([a-z]+:)?\/\//i.test(clean) || clean.startsWith("data:")) return null;
  return clean.replace(/^\.?\//, "");
}

/**
 * Bundles local CSS/JS references inside an HTML file so a sandboxed iframe
 * (`sandbox="allow-scripts"`, no `allow-same-origin`) can run multi-file web projects safely.
 */
export async function buildSandboxedPreviewHtml(params: {
  entryPath: string;
  availableFilePaths: string[];
  readFile: (relPath: string) => Promise<string | null>;
}): Promise<{ html: string; label: string } | null> {
  const { entryPath, availableFilePaths, readFile } = params;
  const raw = await readFile(entryPath);
  if (raw === null) return null;

  if (entryPath.toLowerCase().endsWith(".svg")) {
    const svgDoc = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    html, body { margin: 0; height: 100%; display: grid; place-items: center; background: #070b14; color: #e5e7eb; }
    svg { max-width: 92vw; max-height: 92vh; }
  </style>
</head>
<body>${raw}</body>
</html>`;
    return { html: svgDoc, label: entryPath };
  }

  let composed = raw;
  const fileSet = new Set(availableFilePaths);

  // Inline local <link rel="stylesheet" href="..."> tags
  const linkMatches = [...composed.matchAll(/<link\b[^>]*href=["']([^"']+)["'][^>]*>/gi)];
  for (const match of linkMatches) {
    const tag = match[0];
    if (!/stylesheet/i.test(tag)) continue;
    const rel = normalizeRelAssetPath(match[1]);
    if (!rel || !fileSet.has(rel)) continue;
    const cssText = await readFile(rel);
    if (cssText !== null) {
      composed = composed.replace(tag, `<style data-src="${rel}">\n${cssText}\n</style>`);
    }
  }

  // Fallback: inline styles.css if present in project and not yet included
  if (fileSet.has("styles.css") && !composed.includes('data-src="styles.css"')) {
    const cssText = await readFile("styles.css");
    if (cssText !== null) {
      const styleBlock = `<style data-src="styles.css">\n${cssText}\n</style>`;
      composed = /<\/head>/i.test(composed)
        ? composed.replace(/<\/head>/i, `${styleBlock}\n</head>`)
        : `${styleBlock}\n${composed}`;
    }
  }

  // Inline local <script src="..."></script> tags
  const scriptMatches = [
    ...composed.matchAll(/<script\b[^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi),
  ];
  for (const match of scriptMatches) {
    const tag = match[0];
    const rel = normalizeRelAssetPath(match[1]);
    if (!rel || !fileSet.has(rel)) continue;
    const jsText = await readFile(rel);
    if (jsText !== null) {
      composed = composed.replace(
        tag,
        `<script data-src="${rel}">\n${escapeScriptTag(jsText)}\n</script>`
      );
    }
  }

  // Fallback: inline app.js if present in project and not yet included
  if (fileSet.has("app.js") && !composed.includes('data-src="app.js"')) {
    const jsText = await readFile("app.js");
    if (jsText !== null) {
      const scriptBlock = `<script data-src="app.js">\n${escapeScriptTag(jsText)}\n</script>`;
      composed = /<\/body>/i.test(composed)
        ? composed.replace(/<\/body>/i, `${scriptBlock}\n</body>`)
        : `${composed}\n${scriptBlock}`;
    }
  }

  return { html: composed, label: entryPath };
}

function injectConsoleBridge(srcDoc: string, token: string): string {
  const safeToken = JSON.stringify(token);
  const bridgeScript = `<script>
(function () {
  function createMemoryStorage() {
    var map = Object.create(null);
    return {
      getItem: function (k) {
        var key = String(k);
        return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
      },
      setItem: function (k, v) { map[String(k)] = String(v); },
      removeItem: function (k) { delete map[String(k)]; },
      clear: function () { map = Object.create(null); },
      key: function (i) { var keys = Object.keys(map); return keys[i] || null; },
      get length() { return Object.keys(map).length; }
    };
  }
  ["localStorage", "sessionStorage"].forEach(function (name) {
    var needsShim = false;
    try {
      var probe = window[name];
      if (!probe) needsShim = true;
      else probe.getItem("__aether_probe__");
    } catch (_) {
      needsShim = true;
    }
    if (needsShim) {
      var mem = createMemoryStorage();
      try {
        Object.defineProperty(window, name, {
          configurable: true,
          enumerable: true,
          get: function () { return mem; }
        });
      } catch (_) {
        try {
          if (typeof Window !== "undefined" && Window.prototype) {
            Object.defineProperty(Window.prototype, name, {
              configurable: true,
              enumerable: true,
              get: function () { return mem; }
            });
          }
        } catch (__) {}
      }
    }
  });
  var CHANNEL = "aether-ide-preview-console";
  var TOKEN = ${safeToken};
  function serialize(val) {
    if (val === undefined) return "undefined";
    if (val === null) return "null";
    if (val instanceof Error) return val.name + ": " + val.message;
    if (typeof val === "object") {
      try { return JSON.stringify(val); } catch (_) { return String(val); }
    }
    return String(val);
  }
  function emit(level, args) {
    try {
      var parts = [];
      for (var i = 0; i < args.length; i++) parts.push(serialize(args[i]));
      window.parent.postMessage({ channel: CHANNEL, token: TOKEN, level: level, text: parts.join(" ") }, "*");
    } catch (_) {}
  }
  ["log", "info", "warn", "error"].forEach(function (level) {
    var orig = console[level];
    console[level] = function () {
      emit(level, arguments);
      if (typeof orig === "function") return orig.apply(console, arguments);
    };
  });
  window.addEventListener("error", function (ev) {
    var loc = ev.lineno ? " (line " + ev.lineno + ")" : "";
    emit("error", [(ev.message || "Script error") + loc]);
  });
  window.addEventListener("unhandledrejection", function (ev) {
    emit("error", ["Unhandled Promise Rejection: " + serialize(ev.reason)]);
  });
})();
</script>`;

  if (/<head[^>]*>/i.test(srcDoc)) {
    return srcDoc.replace(/<head[^>]*>/i, (m) => `${m}\n${bridgeScript}`);
  }
  return `${bridgeScript}\n${srcDoc}`;
}

export const LiveWebPreview: React.FC<LiveWebPreviewProps> = ({
  projectId,
  previewKey,
  srcDoc,
  entryLabel,
  onReload,
  onConsoleErrorsChange,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const msgCounterRef = useRef(0);
  const [viewport, setViewport] = useState<ViewportPreset>("full");
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [logs, setLogs] = useState<PreviewConsoleEntry[]>([]);

  const bridgeToken = useMemo(
    () => `${projectId}-${previewKey}-${Math.random().toString(36).slice(2, 10)}`,
    [projectId, previewKey]
  );

  const bridgedSrcDoc = useMemo(
    () => (srcDoc ? injectConsoleBridge(srcDoc, bridgeToken) : ""),
    [srcDoc, bridgeToken]
  );

  useEffect(() => {
    setLogs([]);
  }, [bridgeToken]);

  useEffect(() => {
    if (!onConsoleErrorsChange) return;
    onConsoleErrorsChange(logs.filter((e) => e.level === "error").map((e) => e.text));
  }, [logs, onConsoleErrorsChange]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data as {
        channel?: string;
        token?: string;
        level?: PreviewConsoleEntry["level"];
        text?: string;
      } | null;
      if (!data || data.channel !== "aether-ide-preview-console" || data.token !== bridgeToken) {
        return;
      }
      const level: PreviewConsoleEntry["level"] =
        data.level === "warn" || data.level === "error" || data.level === "info"
          ? data.level
          : "log";
      const text = typeof data.text === "string" ? data.text.slice(0, 1200) : "";
      if (!text) return;
      msgCounterRef.current += 1;
      const ts = new Date().toLocaleTimeString([], {
        hour12: false,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      setLogs((prev) => [
        ...prev.slice(-79),
        { id: msgCounterRef.current, level, text, ts },
      ]);
      if (level === "error") {
        setConsoleOpen(true);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [bridgeToken]);

  const errorCount = useMemo(() => logs.filter((l) => l.level === "error").length, [logs]);

  const frameWidthClass =
    viewport === "mobile"
      ? "w-[390px] max-w-full border-x border-neutral-800 shadow-2xl"
      : viewport === "tablet"
      ? "w-[768px] max-w-full border-x border-neutral-800 shadow-2xl"
      : "w-full";

  return (
    <div className="flex flex-1 min-h-0 min-w-0 flex-col bg-[#050811] overflow-hidden">
      {/* Preview Toolbar */}
      <div className="flex items-center justify-between gap-2 border-b border-neutral-800 bg-[#09090b] px-2.5 py-1.5 text-[11px] text-neutral-300 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-emerald-400 truncate">
            {entryLabel ? entryLabel : "Preview"}
          </span>
          <span className="hidden sm:inline rounded border border-neutral-800 bg-black px-1.5 py-0.5 font-mono text-[10px] text-neutral-500">
            Sandboxed
          </span>
        </div>

        <div className="flex items-center gap-1">
          {(
            [
              { id: "mobile", icon: Smartphone, title: "Mobile width (390px)" },
              { id: "tablet", icon: Tablet, title: "Tablet width (768px)" },
              { id: "full", icon: Monitor, title: "Full width" },
            ] as const
          ).map((vp) => {
            const Icon = vp.icon;
            const active = viewport === vp.id;
            return (
              <button
                key={vp.id}
                type="button"
                title={vp.title}
                aria-label={vp.title}
                onClick={() => setViewport(vp.id)}
                className={`rounded p-1 cursor-pointer ${
                  active
                    ? "bg-sky-950/60 text-sky-300 border border-sky-500/30"
                    : "text-neutral-400 hover:bg-neutral-800 hover:text-white border border-transparent"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            );
          })}
          <button
            type="button"
            onClick={onReload}
            title="Reload preview"
            aria-label="Reload preview"
            className="ml-1 inline-flex items-center gap-1 rounded border border-neutral-800 bg-black px-2 py-1 text-[11px] text-neutral-300 hover:border-neutral-600 hover:text-white cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
            <span className="hidden sm:inline">Reload</span>
          </button>
        </div>
      </div>

      {/* Sandboxed iframe stage */}
      <div className="flex-1 min-h-0 flex justify-center bg-black overflow-auto">
        {bridgedSrcDoc ? (
          <iframe
            ref={iframeRef}
            key={bridgeToken}
            title="MASTER IDE Live Preview"
            sandbox="allow-scripts"
            srcDoc={bridgedSrcDoc}
            className={`h-full bg-[#050811] ${frameWidthClass}`}
          />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-neutral-500">
            <Monitor className="h-7 w-7 mb-2 text-neutral-600" />
            <p className="text-neutral-300 font-medium">No web file to preview</p>
            <p className="mt-1 max-w-xs text-[11px] text-neutral-500">
              Open or create an <span className="font-mono text-neutral-400">.html</span> or{" "}
              <span className="font-mono text-neutral-400">.svg</span> file (or select a{" "}
              <span className="font-mono text-neutral-400">web-starter</span> project) to see a live preview here.
            </p>
          </div>
        )}
      </div>

      {/* Live Sandboxed Console Strip */}
      <div className="border-t border-neutral-800 bg-[#09090b] shrink-0">
        <div className="flex items-center justify-between px-2.5 py-1 text-[11px]">
          <button
            type="button"
            onClick={() => setConsoleOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 font-mono text-neutral-300 hover:text-white cursor-pointer"
          >
            <Terminal className="h-3 w-3 text-sky-400" />
            <span>Console ({logs.length})</span>
            {errorCount > 0 && (
              <span className="inline-flex items-center gap-0.5 rounded bg-rose-950/70 px-1.5 py-0.5 text-[10px] text-rose-300">
                <AlertTriangle className="h-2.5 w-2.5" />
                {errorCount}
              </span>
            )}
            {consoleOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronUp className="h-3 w-3" />}
          </button>
          {logs.length > 0 && (
            <button
              type="button"
              onClick={() => setLogs([])}
              title="Clear preview console"
              aria-label="Clear preview console"
              className="inline-flex items-center gap-1 text-[10px] text-neutral-400 hover:text-white cursor-pointer"
            >
              <Trash2 className="h-3 w-3" />
              <span>Clear</span>
            </button>
          )}
        </div>

        {consoleOpen && (
          <div className="max-h-28 overflow-y-auto border-t border-neutral-800/80 bg-black px-2.5 py-1.5 font-mono text-[11px] space-y-1">
            {logs.length === 0 ? (
              <div className="text-neutral-500">No console messages yet.</div>
            ) : (
              logs.map((entry) => (
                <div
                  key={entry.id}
                  className={`flex gap-2 whitespace-pre-wrap break-words ${
                    entry.level === "error"
                      ? "text-rose-300"
                      : entry.level === "warn"
                      ? "text-amber-300"
                      : entry.level === "info"
                      ? "text-sky-300"
                      : "text-neutral-200"
                  }`}
                >
                  <span className="shrink-0 text-neutral-600 tabular-nums">{entry.ts}</span>
                  <span className="flex-1">{entry.text}</span>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
