import { LibraryItem } from "../types/aether";

const DB_NAME = "aether-library-db";
const DB_VERSION = 2;
const STORE_NAME = "library_items";
const FALLBACK_KEY = "aether-library-fallback-v1";

function openLibraryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

export async function loadLibraryItems(): Promise<LibraryItem[]> {
  try {
    const db = await openLibraryDb();
    return await new Promise<LibraryItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as LibraryItem[]) ?? [];
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      const raw = localStorage.getItem(FALLBACK_KEY);
      return raw ? (JSON.parse(raw) as LibraryItem[]) : [];
    } catch {
      return [];
    }
  }
}

export async function saveLibraryItem(item: LibraryItem): Promise<void> {
  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    try {
      const current = await loadLibraryItems();
      const next = [item, ...current.filter((i) => i.id !== item.id)].slice(0, 30);
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota exceeded
    }
  }
}

export async function deleteLibraryItem(id: string): Promise<void> {
  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    try {
      const current = await loadLibraryItems();
      localStorage.setItem(
        FALLBACK_KEY,
        JSON.stringify(current.filter((i) => i.id !== id))
      );
    } catch {
      // Ignore
    }
  }
}

export type HologramIdentityTarget = "aeris" | "aether";

export interface StoredAerisModel {
  name: string;
  format: "vrm" | "glb" | "image";
  buffer?: ArrayBuffer;
  dataUrl?: string;
  updatedAt: number;
}

export interface StoredCoreVisual {
  name: string;
  format: "image" | "glb";
  mimeType: string;
  dataUrl?: string;
  buffer?: ArrayBuffer;
  updatedAt: number;
}

const AERIS_MODEL_DB = "aether-aeris-model-db";
const AERIS_MODEL_STORE = "models";
const AERIS_MODEL_KEY = "active-aeris-3d";
const AETHER_MODEL_KEY = "active-aether-3d";
const CORE_VISUAL_KEY = "active-core-visual";

function getHologramStorageKey(target: HologramIdentityTarget): string {
  return target === "aether" ? AETHER_MODEL_KEY : AERIS_MODEL_KEY;
}

function openAerisModelDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(AERIS_MODEL_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(AERIS_MODEL_STORE)) {
        db.createObjectStore(AERIS_MODEL_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

export async function saveCustomHologramModel(
  model: StoredAerisModel,
  target: HologramIdentityTarget = "aeris"
): Promise<void> {
  const db = await openAerisModelDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(AERIS_MODEL_STORE, "readwrite");
    tx.objectStore(AERIS_MODEL_STORE).put(model, getHologramStorageKey(target));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadCustomHologramModel(
  target: HologramIdentityTarget = "aeris"
): Promise<StoredAerisModel | null> {
  try {
    const db = await openAerisModelDb();
    return await new Promise<StoredAerisModel | null>((resolve, reject) => {
      const tx = db.transaction(AERIS_MODEL_STORE, "readonly");
      const req = tx.objectStore(AERIS_MODEL_STORE).get(getHologramStorageKey(target));
      req.onsuccess = () => resolve((req.result as StoredAerisModel) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function clearCustomHologramModel(
  target: HologramIdentityTarget = "aeris"
): Promise<void> {
  try {
    const db = await openAerisModelDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AERIS_MODEL_STORE, "readwrite");
      tx.objectStore(AERIS_MODEL_STORE).delete(getHologramStorageKey(target));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

export async function saveCustomAerisModel(model: StoredAerisModel): Promise<void> {
  return saveCustomHologramModel(model, "aeris");
}

export async function loadCustomAerisModel(): Promise<StoredAerisModel | null> {
  return loadCustomHologramModel("aeris");
}

export async function clearCustomAerisModel(): Promise<void> {
  return clearCustomHologramModel("aeris");
}

export async function saveCustomCoreVisual(core: StoredCoreVisual): Promise<void> {
  const db = await openAerisModelDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(AERIS_MODEL_STORE, "readwrite");
    tx.objectStore(AERIS_MODEL_STORE).put(core, CORE_VISUAL_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadCustomCoreVisual(): Promise<StoredCoreVisual | null> {
  try {
    const db = await openAerisModelDb();
    return await new Promise<StoredCoreVisual | null>((resolve, reject) => {
      const tx = db.transaction(AERIS_MODEL_STORE, "readonly");
      const req = tx.objectStore(AERIS_MODEL_STORE).get(CORE_VISUAL_KEY);
      req.onsuccess = () => resolve((req.result as StoredCoreVisual) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function clearCustomCoreVisual(): Promise<void> {
  try {
    const db = await openAerisModelDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AERIS_MODEL_STORE, "readwrite");
      tx.objectStore(AERIS_MODEL_STORE).delete(CORE_VISUAL_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}
