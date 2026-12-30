// Tiny IndexedDB wrapper. Two stores:
//  kv     -> app state (habits, profiles, logs, ...) as one JSON object
//  proofs -> proof photos as Blobs, keyed by proof id
// Falls back to memory if IndexedDB is unavailable (private mode, old browsers).

const DB_NAME = "steady";
const DB_VERSION = 1;
let dbPromise = null;
const memory = { kv: new Map(), proofs: new Map() };

function open() {
  if (window.previewMode || !("indexedDB" in window)) return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
        if (!db.objectStoreNames.contains("proofs")) db.createObjectStore("proofs");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  }
  return dbPromise;
}

function run(store, mode, fn) {
  return open().then((db) => {
    if (!db) {
      const r = fn(null, memory[store]);
      return r && "result" in r ? r.result : undefined;
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const req = fn(tx.objectStore(store));
      tx.oncomplete = () => resolve(req && "result" in req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
    });
  });
}

export const db = {
  get: (store, key) =>
    run(store, "readonly", (s, mem) => (s ? s.get(key) : { result: mem.get(key) })),
  put: (store, key, value) =>
    run(store, "readwrite", (s, mem) => (s ? s.put(value, key) : (mem.set(key, value), null))),
  del: (store, key) =>
    run(store, "readwrite", (s, mem) => (s ? s.delete(key) : (mem.delete(key), null))),
  keys: (store) =>
    run(store, "readonly", (s, mem) => (s ? s.getAllKeys() : { result: [...mem.keys()] })),
};
