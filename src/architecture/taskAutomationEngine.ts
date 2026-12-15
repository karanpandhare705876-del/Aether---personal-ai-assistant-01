import { TaskManagerItem } from "../types/aether";

const TASKS_STORAGE_KEY = "aether-tasks-v1";

export const aetherTaskStore = {
  load(): TaskManagerItem[] {
    try {
      const raw = localStorage.getItem(TASKS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as TaskManagerItem[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage error
    }
    return [];
  },

  save(items: TaskManagerItem[]): void {
    try {
      localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(items.slice(0, 100)));
    } catch {
      // Ignore storage error
    }
  },

  createTask(
    title: string,
    priority: TaskManagerItem["priority"] = "medium",
    notes?: string
  ): TaskManagerItem {
    const now = Date.now();
    return {
      id: `task-${now}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim(),
      priority,
      status: "pending",
      notes: notes?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    };
  },
};
