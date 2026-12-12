/**
 * Small promise-based IndexedDB wrapper. All user data stays in the browser.
 * Stores:
 *  - session:  current game tree + selected node (keys "current" and "coanalysis")
 *  - games:    saved games (incl. hint usage)
 *  - books:    opening books (lines + weights)
 *  - sacCache: cached sacrifice analyses
 *  - meta:     misc flags (e.g. books seeded)
 */
const DB_NAME = 'schach-analyse';
const DB_VERSION = 1;
export type StoreName = 'session' | 'games' | 'books' | 'sacCache' | 'meta';

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDb(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = factory.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('session')) db.createObjectStore('session');
      if (!db.objectStoreNames.contains('games')) db.createObjectStore('games', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('books')) db.createObjectStore('books', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('sacCache')) db.createObjectStore('sacCache');
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('IndexedDB nicht verfügbar'));
    };
  });
  return dbPromise;
}

/** For tests: forget the cached connection. */
export function resetDbConnection() {
  dbPromise = null;
}

function tx<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const r = fn(t.objectStore(store));
        t.oncomplete = () => resolve(r.result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

export const idbGet = <T>(store: StoreName, key: IDBValidKey) => tx<T | undefined>(store, 'readonly', (s) => s.get(key));
export const idbGetAll = <T>(store: StoreName) => tx<T[]>(store, 'readonly', (s) => s.getAll());
export const idbPut = <T>(store: StoreName, value: T, key?: IDBValidKey) => tx<IDBValidKey>(store, 'readwrite', (s) => s.put(value, key));
export const idbDelete = (store: StoreName, key: IDBValidKey) => tx<undefined>(store, 'readwrite', (s) => s.delete(key));
export const idbCount = (store: StoreName) => tx<number>(store, 'readonly', (s) => s.count());
export const idbClear = (store: StoreName) => tx<undefined>(store, 'readwrite', (s) => s.clear());
export const idbKeys = (store: StoreName) => tx<IDBValidKey[]>(store, 'readonly', (s) => s.getAllKeys());
