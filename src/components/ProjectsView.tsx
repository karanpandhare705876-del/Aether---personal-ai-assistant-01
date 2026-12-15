import React, { useRef, useState } from "react";
import {
  FolderPlus,
  MessageSquarePlus,
  Upload,
  Trash2,
  FileText,
  FolderKanban,
} from "lucide-react";
import { ChatConversation, ChatProject, ChatProjectFile } from "../types/aether";

interface ProjectsViewProps {
  projects: ChatProject[];
  conversations: ChatConversation[];
  activeProjectId: string | null;
  onSelectProject: (id: string | null) => void;
  onCreateProject: (name: string, description: string, instructions: string) => void;
  onUpdateProject: (id: string, updater: (p: ChatProject) => ChatProject) => void;
  onDeleteProject: (id: string) => void;
  onStartChatInProject: (projectId: string) => void;
  onOpenConversation: (convId: string) => void;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  conversations,
  activeProjectId,
  onSelectProject,
  onCreateProject,
  onUpdateProject,
  onDeleteProject,
  onStartChatInProject,
  onOpenConversation,
}) => {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  const selected =
    projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onCreateProject(name.trim(), description.trim(), instructions.trim());
    setName("");
    setDescription("");
    setInstructions("");
    setCreating(false);
  };

  const handleUploadProjectFiles = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    if (!selected || !e.target.files) return;
    const added: ChatProjectFile[] = [];
    for (const file of Array.from(e.target.files)) {
      const isText =
        file.type.startsWith("text/") ||
        /\.(md|txt|json|ts|tsx|js|py|css|html|csv)$/i.test(file.name);
      if (isText) {
        const textContent = await file.text();
        added.push({
          id: `pf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          mimeType: file.type || "text/plain",
          sizeBytes: file.size,
          textContent: textContent.slice(0, 64000),
          createdAt: Date.now(),
        });
      } else {
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result ?? ""));
          reader.readAsDataURL(file);
        });
        added.push({
          id: `pf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          mimeType: file.type || "application/octet-stream",
          sizeBytes: file.size,
          dataUrl,
          createdAt: Date.now(),
        });
      }
    }
    onUpdateProject(selected.id, (p) => ({
      ...p,
      files: [...p.files, ...added],
      updatedAt: Date.now(),
    }));
    e.target.value = "";
  };

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-[#070b15] p-4 sm:p-8">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-50">
              Projects
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-400">
              Group chats, custom instructions, and reference files into dedicated workspaces.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-3.5 py-2 text-xs sm:text-sm font-medium text-white hover:bg-sky-500 cursor-pointer"
          >
            <FolderPlus className="h-4 w-4" />
            <span>New Project</span>
          </button>
        </div>

        {creating && (
          <form
            onSubmit={handleCreate}
            className="rounded-2xl border border-slate-800 bg-[#0b1120] p-5 space-y-3"
          >
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Project name (e.g., Q4 Product Launch)"
              className="w-full rounded-xl border border-slate-800 bg-[#060913] px-3.5 py-2.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description (optional)"
              className="w-full rounded-xl border border-slate-800 bg-[#060913] px-3.5 py-2.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <textarea
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Custom instructions applied to every chat in this project..."
              className="w-full rounded-xl border border-slate-800 bg-[#060913] px-3.5 py-2.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-500 cursor-pointer"
              >
                Create Project
              </button>
            </div>
          </form>
        )}

        {projects.length === 0 ? (
          <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-10 text-center text-xs sm:text-sm text-slate-500">
            Create your first project to organize focused chats, instructions, and files.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Project List */}
            <div className="lg:col-span-4 space-y-2">
              {projects.map((p) => {
                const isActive = selected?.id === p.id;
                const convCount = conversations.filter(
                  (c) => c.projectId === p.id
                ).length;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectProject(p.id)}
                    className={`flex w-full items-start justify-between gap-2 rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                      isActive
                        ? "border-sky-500/50 bg-sky-500/10 text-white"
                        : "border-slate-800 bg-[#0b1120] text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-medium text-sm truncate">
                        <FolderKanban className="h-4 w-4 text-sky-400 shrink-0" />
                        <span className="truncate">{p.name}</span>
                      </div>
                      {p.description && (
                        <p className="mt-1 text-xs text-slate-400 line-clamp-1">
                          {p.description}
                        </p>
                      )}
                      <div className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
                        {convCount} chats · {p.files.length} files
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Project Workspace */}
            {selected && (
              <div className="lg:col-span-8 rounded-2xl border border-slate-800 bg-[#0b1120] p-5 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-slate-50">
                      {selected.name}
                    </h2>
                    {selected.description && (
                      <p className="text-xs text-slate-400 mt-0.5">
                        {selected.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onStartChatInProject(selected.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500 cursor-pointer"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" />
                      <span>New Chat in Project</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProject(selected.id)}
                      aria-label={`Delete ${selected.name}`}
                      className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Custom Instructions */}
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Project Instructions
                  </label>
                  <textarea
                    rows={3}
                    value={selected.instructions}
                    onChange={(e) =>
                      onUpdateProject(selected.id, (p) => ({
                        ...p,
                        instructions: e.target.value,
                        updatedAt: Date.now(),
                      }))
                    }
                    placeholder="Define guidelines, tone, architecture rules, or goals for chats in this project..."
                    className="w-full rounded-xl border border-slate-800 bg-[#060913] px-3.5 py-2.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                {/* Project Reference Files */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-300">
                      Project Files ({selected.files.length})
                    </span>
                    <input
                      ref={fileRef}
                      type="file"
                      multiple
                      onChange={handleUploadProjectFiles}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#060913] px-2.5 py-1.5 text-xs text-slate-200 hover:border-sky-500/50 cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5 text-sky-400" />
                      <span>Add Files</span>
                    </button>
                  </div>

                  {selected.files.length === 0 ? (
                    <p className="rounded-xl border border-slate-800/80 bg-[#060913] px-3.5 py-3 text-xs text-slate-500">
                      Attach reference docs or code files so chats in this project automatically reference them.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {selected.files.map((pf) => (
                        <div
                          key={pf.id}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#060913] px-3 py-1.5 text-xs text-slate-200"
                        >
                          <FileText className="h-3.5 w-3.5 text-sky-400" />
                          <span className="max-w-[180px] truncate">{pf.name}</span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateProject(selected.id, (p) => ({
                                ...p,
                                files: p.files.filter((f) => f.id !== pf.id),
                                updatedAt: Date.now(),
                              }))
                            }
                            aria-label={`Remove ${pf.name}`}
                            className="text-slate-500 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Linked Conversations */}
                <div className="space-y-2">
                  <span className="text-xs font-medium text-slate-300">
                    Project Conversations
                  </span>
                  {conversations.filter((c) => c.projectId === selected.id)
                    .length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No chats linked to this project yet.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {conversations
                        .filter((c) => c.projectId === selected.id)
                        .map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => onOpenConversation(c.id)}
                            className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-[#060913] px-3.5 py-2.5 text-xs text-slate-200 hover:border-sky-500/50 cursor-pointer"
                          >
                            <span className="truncate font-medium">{c.title}</span>
                            <span className="text-slate-500 tabular-nums shrink-0">
                              {c.messages.length} msgs
                            </span>
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
