/** Where a preview visitor's changes live: IndexedDB in their own browser. */

const DB_NAME = "cavvie-preview";
const STORE = "changes";

export interface SavedStore {
  load(): Promise<Map<string, unknown>>;
  /** `undefined` forgets the key. */
  save(key: string, value: unknown): void;
}

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return opening;
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });

/** Private windows and full disks refuse storage. The preview then lasts for the visit. */
export const browserStore: SavedStore = {
  async load() {
    const out = new Map<string, unknown>();
    try {
      const store = (await open()).transaction(STORE).objectStore(STORE);
      await new Promise<void>((resolve, reject) => {
        const req = store.openCursor();
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) return resolve();
          out.set(String(cursor.key), cursor.value);
          cursor.continue();
        };
      });
    } catch {
      /* start from the sample group */
    }
    return out;
  },
  save(key, value) {
    open()
      .then((db) => {
        const tx = db.transaction(STORE, "readwrite");
        if (value === undefined) tx.objectStore(STORE).delete(key);
        else tx.objectStore(STORE).put(value, key);
        return done(tx);
      })
      .catch(() => undefined);
  },
};

export async function clearSaved() {
  try {
    const tx = (await open()).transaction(STORE, "readwrite");
    tx.objectStore(STORE).clear();
    await done(tx);
  } catch {
    /* nothing was stored */
  }
}
