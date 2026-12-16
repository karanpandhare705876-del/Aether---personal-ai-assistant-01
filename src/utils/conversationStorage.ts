import { ChatConversation } from "../types/aether";

const DB_NAME = "aether-conversations-db";
const DB_VERSION = 1;
const STORE_NAME = "conversations";
const RECORD_KEY = "all-conversations-v1";

function openConvDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

export async function loadConversationsFromIndexedDb(): Promise<ChatConversation[]> {
  try {
    const db = await openConvDb();
    return await new Promise<ChatConversation[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(RECORD_KEY);
      req.onsuccess = () => {
        const list = req.result;
        resolve(Array.isArray(list) ? (list as ChatConversation[]) : []);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveConversationsToIndexedDb(
  conversations: ChatConversation[]
): Promise<void> {
  try {
    const db = await openConvDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(conversations, RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore read-only/private-mode IndexedDB failures cleanly
  }
}
