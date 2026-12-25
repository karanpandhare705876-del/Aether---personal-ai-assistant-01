import React, { useMemo, useRef, useState } from "react";
import {
  Search,
  Download,
  Trash2,
  Paperclip,
  FileText,
  Image as ImageIcon,
  Eye,
  X,
  BarChart3,
  Network,
  Upload,
} from "lucide-react";
import {
  AetherMemoryPreferences,
  ChatConversation,
  ChatProject,
  DataSummaryReport,
  LibraryItem,
} from "../types/aether";
import {
  analyzeDatasetContent,
  buildKnowledgeGraph,
} from "../architecture/aetherCapabilities";
import { apiUrl } from "../utils/apiClient";

interface LibraryViewProps {
  items: LibraryItem[];
  chatProjects?: ChatProject[];
  conversations?: ChatConversation[];
  memoryPrefs?: AetherMemoryPreferences;
  onSaveItem?: (item: LibraryItem) => void;
  onDeleteItem: (id: string) => void;
  onAttachToChat: (item: LibraryItem) => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  items,
  chatProjects = [],
  conversations = [],
  memoryPrefs = { enabled: true, autoLearn: true, notes: [], customBehavior: "" },
  onSaveItem,
  onDeleteItem,
  onAttachToChat,
}) => {
  const [filter, setFilter] = useState<"all" | "image" | "generated" | "document" | "graph">("all");
  const [query, setQuery] = useState("");
  const [previewItem, setPreviewItem] = useState<LibraryItem | null>(null);
  const [dataReport, setDataReport] = useState<DataSummaryReport | null>(null);
  const [uploadNotice, setUploadNotice] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === "image" && item.kind !== "image") return false;
      if (filter === "generated" && item.source !== "generated-image") return false;
      if (filter === "document" && item.kind !== "document") return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.collection?.toLowerCase().includes(q) ?? false) ||
        (item.prompt?.toLowerCase().includes(q) ?? false) ||
        (item.textContent?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [items, filter, query]);

  const knowledgeGraph = useMemo(
    () =>
      buildKnowledgeGraph({
        libraryItems: items,
        chatProjects,
        conversations,
        memoryPrefs,
      }),
    [items, chatProjects, conversations, memoryPrefs]
  );

  const handleDownload = (item: LibraryItem) => {
    const a = document.createElement("a");
    if (item.dataUrl) {
      a.href = item.dataUrl;
    } else {
      const blob = new Blob([item.textContent ?? ""], {
        type: item.mimeType || "text/plain",
      });
      a.href = URL.createObjectURL(blob);
    }
    a.download = item.name || "aether-asset";
    a.click();
  };

  const handleDirectUpload = async (fileList: FileList | null) => {
    if (!fileList || !onSaveItem) return;
    setUploading(true);
    setUploadNotice(null);
    try {
      for (const file of Array.from(fileList)) {
        const id = `lib-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        if (file.type.startsWith("image/")) {
          const dataUrl = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result ?? ""));
            reader.readAsDataURL(file);
          });
          onSaveItem({
            id,
            name: file.name,
            kind: "image",
            mimeType: file.type,
            sizeBytes: file.size,
            dataUrl,
            source: "upload",
            createdAt: Date.now(),
          });
          setUploadNotice({
            type: "ok",
            text: `Saved image "${file.name}" into Library.`,
          });
          continue;
        }

        const isBinaryDoc = /\.(pdf|docx|zip)$/i.test(file.name);
        if (isBinaryDoc) {
          const dataUrl = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result ?? ""));
            reader.readAsDataURL(file);
          });
          const base64Data = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
          const resp = await fetch(apiUrl("/api/learning/universal/ingest-file"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              filename: file.name,
              base64Data,
            }),
          });
          const payload = (await resp.json()) as {
            ok?: boolean;
            error?: string;
            summary?: {
              format: string;
              created: number;
              updated: number;
              duplicatesSkipped: number;
              extractedPreview?: string;
            };
          };
          if (!resp.ok || !payload.summary) {
            throw new Error(payload.error || `Could not extract text from ${file.name}.`);
          }
          onSaveItem({
            id,
            name: file.name,
            kind: "document",
            mimeType: file.type || `application/${payload.summary.format}`,
            sizeBytes: file.size,
            textContent: (payload.summary.extractedPreview || "").slice(0, 140000),
            source: "upload",
            createdAt: Date.now(),
          });
          setUploadNotice({
            type: "ok",
            text: `Extracted "${file.name}" (${payload.summary.format.toUpperCase()}) into Library & Shared Knowledge DB (${payload.summary.created} new, ${payload.summary.updated} updated). Retrieval memory updated; base LLM weights are unchanged.`,
          });
        } else {
          const textContent = await file.text();
          onSaveItem({
            id,
            name: file.name,
            kind: "document",
            mimeType: file.type || "text/plain",
            sizeBytes: file.size,
            textContent: textContent.slice(0, 140000),
            source: "upload",
            createdAt: Date.now(),
          });
          // Also index plain text / MD / CSV / JSON into Universal Knowledge DB if supported extension
          if (/\.(txt|md|csv|json)$/i.test(file.name) && textContent.trim().length >= 15) {
            void fetch(apiUrl("/api/learning/universal/ingest-file"), {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                filename: file.name,
                contentText: textContent.slice(0, 140000),
              }),
            }).catch(() => {});
          }
          setUploadNotice({
            type: "ok",
            text: `Saved "${file.name}" to Library & searchable Knowledge context.`,
          });
        }
      }
    } catch (err) {
      setUploadNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Document upload failed.",
      });
    } finally {
      setUploading(false);
    }
  };

  const openPreview = (item: LibraryItem) => {
    setPreviewItem(item);
    if (item.kind === "document" && item.textContent) {
      setDataReport(analyzeDatasetContent(item.textContent, item.name));
    } else {
      setDataReport(null);
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-black p-4 sm:p-8 text-neutral-100">
      <div className="mx-auto w-full max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-semibold text-white">
              Library & Knowledge Graph
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-neutral-400">
              Files, CSV/JSON datasets, camera captures, generated images, and cross-workspace topic links.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onSaveItem && (
              <>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => uploadInputRef.current?.click()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{uploading ? "Extracting..." : "Upload"}</span>
                </button>
                <input
                  ref={uploadInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleDirectUpload(e.target.files);
                    e.target.value = "";
                  }}
                />
              </>
            )}

            <div className="inline-flex flex-wrap items-center rounded-xl border border-neutral-800 bg-[#0d0d0f] p-1">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "generated", label: "Generated" },
                  { id: "image", label: "Images" },
                  { id: "document", label: "Docs & Data" },
                  { id: "graph", label: `Graph (${knowledgeGraph.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                    filter === tab.id
                      ? "bg-white text-black"
                      : "text-neutral-400 hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {uploadNotice && (
          <div
            className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
              uploadNotice.type === "ok"
                ? "border-neutral-700 bg-[#141416] text-neutral-100"
                : "border-rose-500/40 bg-rose-950/30 text-rose-200"
            }`}
          >
            <span>{uploadNotice.text}</span>
            <button
              type="button"
              onClick={() => setUploadNotice(null)}
              className="text-neutral-400 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {filter === "graph" ? (
          <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
            <div className="flex items-center gap-2 text-white font-display font-semibold text-base">
              <Network className="h-4 w-4" />
              <span>Workspace Knowledge Graph</span>
            </div>
            <p className="text-xs text-neutral-400">
              Automatically connects Library files, Chat Projects, Conversations, and Long-Term Memories that share key concepts.
            </p>
            {knowledgeGraph.length === 0 ? (
              <div className="rounded-xl border border-neutral-800 bg-black p-6 text-center text-xs text-neutral-500">
                Add more documents, project instructions, or conversations to map cross-workspace topic connections.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {knowledgeGraph.map((edge, idx) => (
                  <div
                    key={`${edge.sourceLabel}-${edge.targetLabel}-${idx}`}
                    className="rounded-xl border border-neutral-800 bg-black p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-white truncate">
                        [{edge.sourceType}] {edge.sourceLabel}
                      </span>
                      <span className="rounded bg-neutral-900 px-2 py-0.5 text-[10px] font-mono text-neutral-300 border border-neutral-800 shrink-0">
                        #{edge.sharedTag}
                      </span>
                    </div>
                    <div className="text-neutral-400 truncate">
                      Linked with: {edge.targetLabel}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : (
          <>
            <div className="flex items-center gap-2 rounded-xl border border-neutral-800 bg-[#0d0d0f] px-3.5 py-2.5">
              <Search className="h-4 w-4 text-neutral-500 shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search library assets..."
                aria-label="Search library assets"
                className="w-full bg-transparent text-xs sm:text-sm text-white placeholder:text-neutral-500 focus:outline-none"
              />
            </div>

            {filtered.length === 0 ? (
              <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-10 text-center text-xs sm:text-sm text-neutral-500">
                No library items match your view yet. Upload files, capture photos, or generate images to store them here.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {filtered.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between rounded-2xl border border-neutral-800 bg-[#0d0d0f] overflow-hidden"
                  >
                    {item.kind === "image" && item.dataUrl ? (
                      <button
                        type="button"
                        onClick={() => openPreview(item)}
                        className="flex aspect-[4/3] min-h-[240px] sm:min-h-[280px] w-full items-center justify-center bg-neutral-950 p-2 overflow-hidden cursor-pointer"
                      >
                        <img
                          src={item.dataUrl}
                          alt={item.name}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-contain rounded-lg"
                        />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openPreview(item)}
                        className="flex aspect-[4/3] min-h-[180px] w-full flex-col items-start justify-between bg-black p-4 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2 text-neutral-300">
                          <FileText className="h-5 w-5" />
                          <span className="text-xs font-mono">
                            {item.mimeType || "text/plain"}
                          </span>
                        </div>
                        <p className="text-xs text-neutral-400 line-clamp-4 font-mono">
                          {item.textContent?.slice(0, 220) || "Binary document"}
                        </p>
                      </button>
                    )}

                    <div className="p-3.5 space-y-3">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-medium text-white truncate">
                          {item.kind === "image" ? (
                            <ImageIcon className="h-3.5 w-3.5 text-neutral-400 shrink-0" />
                          ) : (
                            <FileText className="h-3.5 w-3.5 text-neutral-400 shrink-0" />
                          )}
                          <span className="truncate">{item.name}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-neutral-500 tabular-nums">
                          {(item.sizeBytes / 1024).toFixed(1)} KB ·{" "}
                          {new Date(item.createdAt).toLocaleDateString()}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-1.5 border-t border-neutral-800 pt-2.5">
                        <button
                          type="button"
                          onClick={() => onAttachToChat(item)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-white px-2.5 py-1.5 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                        >
                          <Paperclip className="h-3 w-3" />
                          <span>Use in Chat</span>
                        </button>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openPreview(item)}
                            aria-label={`Preview ${item.name}`}
                            className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-800 hover:text-white cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownload(item)}
                            aria-label={`Download ${item.name}`}
                            className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-800 hover:text-white cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteItem(item.id)}
                            aria-label={`Delete ${item.name}`}
                            className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-800 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Preview + Data Intelligence Modal */}
      {previewItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewItem.name}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-3xl rounded-2xl border border-neutral-800 bg-[#0d0d0f] overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-800 px-5 py-3.5">
              <span className="text-sm font-medium text-white truncate">
                {previewItem.name}
              </span>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                aria-label="Close preview"
                className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto bg-black p-5 space-y-4">
              {dataReport && (
                <div className="rounded-xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2 font-semibold text-white">
                    <span className="inline-flex items-center gap-1.5">
                      <BarChart3 className="h-4 w-4" />
                      <span>Data Intelligence Summary ({dataReport.format.toUpperCase()})</span>
                    </span>
                    <span className="text-neutral-400 font-normal">
                      {dataReport.rows} rows · {dataReport.columns.length} cols · {dataReport.nullCount} empty cells
                    </span>
                  </div>
                  {dataReport.numericColumns.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                      {dataReport.numericColumns.map((col) => (
                        <div
                          key={col.name}
                          className="rounded-lg border border-neutral-800 bg-black p-2.5 font-mono text-[11px]"
                        >
                          <div className="text-white font-semibold truncate">{col.name}</div>
                          <div className="text-neutral-400 mt-0.5">
                            min {col.min} · max {col.max} · avg {col.avg}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {previewItem.kind === "image" && previewItem.dataUrl ? (
                <img
                  src={previewItem.dataUrl}
                  alt={previewItem.name}
                  className="mx-auto max-h-[65vh] rounded-xl object-contain"
                />
              ) : (
                <pre className="whitespace-pre-wrap font-mono text-xs text-neutral-200 leading-relaxed">
                  {previewItem.textContent || "Binary file preview unavailable."}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
