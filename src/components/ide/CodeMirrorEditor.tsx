import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { basicSetup } from "codemirror";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { indentWithTab, redo, undo } from "@codemirror/commands";
import { openSearchPanel, search } from "@codemirror/search";
import { oneDark } from "@codemirror/theme-one-dark";
import { javascript } from "@codemirror/lang-javascript";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { json } from "@codemirror/lang-json";
import { python } from "@codemirror/lang-python";
import { markdown } from "@codemirror/lang-markdown";
import { Minus, Plus, Redo2, Search, Undo2, WrapText } from "lucide-react";

export interface CodeMirrorEditorHandle {
  openFind: () => void;
  focus: () => void;
}

export interface CodeMirrorEditorProps {
  filePath: string;
  language?: string;
  value: string;
  onChange: (value: string) => void;
  onSave?: () => void;
  readOnly?: boolean;
}

const FONT_SIZE_KEY = "aether-ide-font-size-v1";
const WRAP_KEY = "aether-ide-word-wrap-v1";

function detectLanguageInfo(filePath: string, hint?: string): {
  label: string;
  extension: Extension;
} {
  const lower = (filePath || "").toLowerCase();
  const h = (hint || "").toLowerCase();

  if (lower.endsWith(".tsx") || h === "tsx") {
    return { label: "TSX", extension: javascript({ typescript: true, jsx: true }) };
  }
  if (lower.endsWith(".ts") || lower.endsWith(".mts") || lower.endsWith(".cts") || h === "typescript" || h === "ts") {
    return { label: "TypeScript", extension: javascript({ typescript: true }) };
  }
  if (lower.endsWith(".jsx") || h === "jsx") {
    return { label: "JSX", extension: javascript({ jsx: true }) };
  }
  if (lower.endsWith(".js") || lower.endsWith(".mjs") || lower.endsWith(".cjs") || h === "javascript" || h === "js") {
    return { label: "JavaScript", extension: javascript() };
  }
  if (lower.endsWith(".html") || lower.endsWith(".htm") || lower.endsWith(".svg") || h === "html" || h === "svg") {
    return { label: lower.endsWith(".svg") ? "SVG" : "HTML", extension: html() };
  }
  if (lower.endsWith(".css") || h === "css") {
    return { label: "CSS", extension: css() };
  }
  if (lower.endsWith(".json") || h === "json") {
    return { label: "JSON", extension: json() };
  }
  if (lower.endsWith(".py") || h === "python" || h === "py") {
    return { label: "Python", extension: python() };
  }
  if (lower.endsWith(".md") || lower.endsWith(".markdown") || h === "markdown" || h === "md") {
    return { label: "Markdown", extension: markdown() };
  }
  return { label: h ? h.toUpperCase() : "Plain Text", extension: [] };
}

function createAetherEditorTheme(fontSize: number): Extension {
  return EditorView.theme(
    {
      "&": {
        height: "100%",
        backgroundColor: "#04070f",
        color: "#e5e7eb",
        fontSize: `${fontSize}px`,
        fontFamily:
          'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
      },
      ".cm-scroller": {
        overflow: "auto",
        lineHeight: "1.6",
        fontFamily: "inherit",
        WebkitOverflowScrolling: "touch",
      },
      ".cm-content": {
        padding: "12px 0",
        caretColor: "#38bdf8",
      },
      ".cm-line": {
        padding: "0 12px 0 8px",
      },
      ".cm-gutters": {
        backgroundColor: "#090d16",
        color: "#52525b",
        borderRight: "1px solid rgba(39, 39, 42, 0.8)",
        fontVariantNumeric: "tabular-nums",
        userSelect: "none",
      },
      ".cm-activeLineGutter": {
        backgroundColor: "rgba(56, 189, 248, 0.08)",
        color: "#e4e4e7",
      },
      ".cm-activeLine": {
        backgroundColor: "rgba(56, 189, 248, 0.05)",
      },
      ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {
        backgroundColor: "rgba(14, 165, 233, 0.28) !important",
      },
      ".cm-cursor": {
        borderLeftColor: "#38bdf8",
        borderLeftWidth: "2px",
      },
      ".cm-panels": {
        backgroundColor: "#09090b",
        color: "#e4e4e7",
        borderTop: "1px solid #27272a",
        borderBottom: "1px solid #27272a",
      },
      ".cm-search": {
        padding: "6px 10px",
        display: "flex",
        flexWrap: "wrap",
        gap: "6px",
        alignItems: "center",
        fontSize: "12px",
      },
      ".cm-textfield": {
        backgroundColor: "#000000",
        color: "#f4f4f5",
        border: "1px solid #3f3f46",
        borderRadius: "6px",
        padding: "3px 8px",
        outline: "none",
      },
      ".cm-button": {
        backgroundImage: "none",
        backgroundColor: "#18181b",
        color: "#f4f4f5",
        border: "1px solid #3f3f46",
        borderRadius: "6px",
        padding: "3px 8px",
        cursor: "pointer",
      },
      ".cm-button:hover": {
        backgroundColor: "#27272a",
      },
    },
    { dark: true }
  );
}

const QUICK_KEYS: Array<{ label: string; insert: string; cursorOffset?: number; aria: string }> = [
  { label: "Tab", insert: "  ", aria: "Insert indentation" },
  { label: "{ }", insert: "{}", cursorOffset: -1, aria: "Insert braces" },
  { label: "( )", insert: "()", cursorOffset: -1, aria: "Insert parentheses" },
  { label: "[ ]", insert: "[]", cursorOffset: -1, aria: "Insert brackets" },
  { label: "< >", insert: "<>", cursorOffset: -1, aria: "Insert angle brackets" },
  { label: "=>", insert: " => ", aria: "Insert arrow function" },
  { label: "=", insert: "=", aria: "Insert equals" },
  { label: ";", insert: ";", aria: "Insert semicolon" },
  { label: ":", insert: ":", aria: "Insert colon" },
  { label: '"', insert: '""', cursorOffset: -1, aria: "Insert double quotes" },
  { label: "'", insert: "''", cursorOffset: -1, aria: "Insert single quotes" },
  { label: "/", insert: "/", aria: "Insert slash" },
];

function readSavedFontSize(): number {
  try {
    const raw = Number(localStorage.getItem(FONT_SIZE_KEY));
    if (Number.isFinite(raw) && raw >= 12 && raw <= 18) return Math.round(raw);
  } catch {
    // ignore storage errors
  }
  return 13;
}

function readSavedWrap(): boolean {
  try {
    const raw = localStorage.getItem(WRAP_KEY);
    if (raw === "false") return false;
  } catch {
    // ignore storage errors
  }
  return true;
}

export const CodeMirrorEditor = React.forwardRef<CodeMirrorEditorHandle, CodeMirrorEditorProps>(
  function CodeMirrorEditor({ filePath, language, value, onChange, onSave, readOnly = false }, ref) {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const viewRef = useRef<EditorView | null>(null);
    const onChangeRef = useRef(onChange);
    const onSaveRef = useRef(onSave);
    const isApplyingExternalRef = useRef(false);

    const languageCompartmentRef = useRef(new Compartment());
    const wrapCompartmentRef = useRef(new Compartment());
    const themeCompartmentRef = useRef(new Compartment());
    const readOnlyCompartmentRef = useRef(new Compartment());

    const [fontSize, setFontSize] = useState<number>(readSavedFontSize);
    const [wordWrap, setWordWrap] = useState<boolean>(readSavedWrap);
    const [cursorInfo, setCursorInfo] = useState<{ line: number; col: number; lines: number }>({
      line: 1,
      col: 1,
      lines: Math.max(1, value.split("\n").length),
    });

    onChangeRef.current = onChange;
    onSaveRef.current = onSave;

    const langInfo = useMemo(() => detectLanguageInfo(filePath, language), [filePath, language]);

    useImperativeHandle(ref, () => ({
      openFind: () => {
        const view = viewRef.current;
        if (!view) return;
        view.focus();
        openSearchPanel(view);
      },
      focus: () => {
        viewRef.current?.focus();
      },
    }));

    // Create EditorView once per mounted file editor
    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;

      const updateListener = EditorView.updateListener.of((update) => {
        if (update.selectionSet || update.docChanged) {
          const head = update.state.selection.main.head;
          const lineObj = update.state.doc.lineAt(head);
          setCursorInfo({
            line: lineObj.number,
            col: head - lineObj.from + 1,
            lines: update.state.doc.lines,
          });
        }
        if (update.docChanged && !isApplyingExternalRef.current) {
          onChangeRef.current(update.state.doc.toString());
        }
      });

      const saveKeymap = keymap.of([
        {
          key: "Mod-s",
          preventDefault: true,
          run: () => {
            onSaveRef.current?.();
            return true;
          },
        },
        indentWithTab,
      ]);

      const state = EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          oneDark,
          search({ top: true }),
          saveKeymap,
          languageCompartmentRef.current.of(langInfo.extension),
          wrapCompartmentRef.current.of(wordWrap ? EditorView.lineWrapping : []),
          themeCompartmentRef.current.of(createAetherEditorTheme(fontSize)),
          readOnlyCompartmentRef.current.of(EditorState.readOnly.of(readOnly)),
          EditorView.contentAttributes.of({
            "aria-label": `Code editor for ${filePath}`,
            autocapitalize: "off",
            autocorrect: "off",
            spellcheck: "false",
          }),
          updateListener,
        ],
      });

      const view = new EditorView({
        state,
        parent: host,
      });
      viewRef.current = view;

      setCursorInfo({
        line: 1,
        col: 1,
        lines: view.state.doc.lines,
      });

      return () => {
        view.destroy();
        viewRef.current = null;
      };
      // Recreate state when switching file path so each file has a clean undo history.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [filePath]);

    // Sync external value updates (e.g. rollback / README / agent edits) without disrupting typing
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const current = view.state.doc.toString();
      if (current === value) return;
      isApplyingExternalRef.current = true;
      try {
        view.dispatch({
          changes: { from: 0, to: current.length, insert: value },
        });
      } finally {
        isApplyingExternalRef.current = false;
      }
    }, [value]);

    // Reconfigure language dynamically
    useEffect(() => {
      viewRef.current?.dispatch({
        effects: languageCompartmentRef.current.reconfigure(langInfo.extension),
      });
    }, [langInfo.extension]);

    // Reconfigure word wrap dynamically
    useEffect(() => {
      try {
        localStorage.setItem(WRAP_KEY, String(wordWrap));
      } catch {
        // ignore
      }
      viewRef.current?.dispatch({
        effects: wrapCompartmentRef.current.reconfigure(
          wordWrap ? EditorView.lineWrapping : []
        ),
      });
    }, [wordWrap]);

    // Reconfigure font size dynamically
    useEffect(() => {
      try {
        localStorage.setItem(FONT_SIZE_KEY, String(fontSize));
      } catch {
        // ignore
      }
      viewRef.current?.dispatch({
        effects: themeCompartmentRef.current.reconfigure(createAetherEditorTheme(fontSize)),
      });
    }, [fontSize]);

    // Reconfigure readOnly dynamically
    useEffect(() => {
      viewRef.current?.dispatch({
        effects: readOnlyCompartmentRef.current.reconfigure(EditorState.readOnly.of(readOnly)),
      });
    }, [readOnly]);

    const handleInsertSnippet = (insert: string, cursorOffset = 0) => {
      const view = viewRef.current;
      if (!view || readOnly) return;
      const { from, to } = view.state.selection.main;
      const selected = view.state.sliceDoc(from, to);
      const wrapPair = cursorOffset === -1 && insert.length === 2 && selected.length > 0;
      const text = wrapPair ? `${insert[0]}${selected}${insert[1]}` : insert;
      const nextAnchor = wrapPair ? from + text.length : from + text.length + cursorOffset;
      view.dispatch({
        changes: { from, to, insert: text },
        selection: { anchor: nextAnchor },
        scrollIntoView: true,
      });
      view.focus();
    };

    const handleUndo = () => {
      const view = viewRef.current;
      if (!view) return;
      undo(view);
      view.focus();
    };

    const handleRedo = () => {
      const view = viewRef.current;
      if (!view) return;
      redo(view);
      view.focus();
    };

    return (
      <div className="flex flex-1 min-h-0 min-w-0 flex-col bg-[#04070f] overflow-hidden">
        {/* CodeMirror mount surface */}
        <div ref={hostRef} className="flex-1 min-h-0 min-w-0 overflow-hidden" />

        {/* Touch-friendly mobile quick-key accessory bar */}
        <div className="flex items-center gap-1 overflow-x-auto border-t border-neutral-800/90 bg-[#090d16] px-2 py-1.5 shrink-0">
          <button
            type="button"
            onClick={handleUndo}
            aria-label="Undo"
            title="Undo"
            className="inline-flex h-7 shrink-0 items-center justify-center rounded-md border border-neutral-800 bg-black px-2 text-neutral-300 active:bg-neutral-800 hover:border-neutral-600 hover:text-white cursor-pointer"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            aria-label="Redo"
            title="Redo"
            className="inline-flex h-7 shrink-0 items-center justify-center rounded-md border border-neutral-800 bg-black px-2 text-neutral-300 active:bg-neutral-800 hover:border-neutral-600 hover:text-white cursor-pointer"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              const view = viewRef.current;
              if (!view) return;
              view.focus();
              openSearchPanel(view);
            }}
            aria-label="Find and replace"
            title="Find & Replace (Ctrl+F)"
            className="inline-flex h-7 shrink-0 items-center justify-center rounded-md border border-neutral-800 bg-black px-2 text-neutral-300 active:bg-neutral-800 hover:border-neutral-600 hover:text-white cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" />
          </button>
          <div className="mx-0.5 h-4 w-px shrink-0 bg-neutral-800" />
          {QUICK_KEYS.map((k) => (
            <button
              key={k.label}
              type="button"
              disabled={readOnly}
              aria-label={k.aria}
              onClick={() => handleInsertSnippet(k.insert, k.cursorOffset)}
              className="inline-flex h-7 shrink-0 items-center justify-center rounded-md border border-neutral-800 bg-black px-2.5 font-mono text-[11px] font-medium text-neutral-200 active:bg-neutral-800 hover:border-sky-500/50 hover:text-white disabled:opacity-40 cursor-pointer"
            >
              {k.label}
            </button>
          ))}
        </div>

        {/* Compact Editor Status Bar */}
        <div className="flex items-center justify-between gap-2 border-t border-neutral-800 bg-[#09090b] px-3 py-1 text-[10px] font-mono text-neutral-400 shrink-0">
          <div className="flex items-center gap-3 tabular-nums">
            <span className="text-sky-300 font-semibold">{langInfo.label}</span>
            <span>
              Ln {cursorInfo.line}, Col {cursorInfo.col}
            </span>
            <span className="hidden sm:inline">{cursorInfo.lines} lines</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setWordWrap((v) => !v)}
              title="Toggle word wrap"
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 cursor-pointer ${
                wordWrap ? "bg-sky-950/50 text-sky-300" : "text-neutral-400 hover:text-white"
              }`}
            >
              <WrapText className="h-3 w-3" />
              <span className="hidden sm:inline">Wrap</span>
            </button>
            <button
              type="button"
              aria-label="Decrease editor font size"
              onClick={() => setFontSize((s) => Math.max(12, s - 1))}
              className="rounded p-0.5 text-neutral-400 hover:bg-neutral-800 hover:text-white cursor-pointer"
            >
              <Minus className="h-3 w-3" />
            </button>
            <span className="tabular-nums w-6 text-center">{fontSize}</span>
            <button
              type="button"
              aria-label="Increase editor font size"
              onClick={() => setFontSize((s) => Math.min(18, s + 1))}
              className="rounded p-0.5 text-neutral-400 hover:bg-neutral-800 hover:text-white cursor-pointer"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>
    );
  }
);
