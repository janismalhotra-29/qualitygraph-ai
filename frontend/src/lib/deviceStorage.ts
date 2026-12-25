/** A key-value store in IndexedDB. Holds more than localStorage, which photos need. */

const DB_NAME = "qualitygraph";
const STORE = "plants";

let connection: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = action(transaction.objectStore(STORE));
    // A write only counts once its transaction completes.
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
    // Finishes at once instead of waiting for more requests that never come.
    transaction.commit();
  });
}

export const deviceStorage = {
  get: <T>(key: string) => run<T | undefined>("readonly", (store) => store.get(key)),
  keys: () => run("readonly", (store) => store.getAllKeys()) as Promise<string[]>,
  set: (key: string, value: unknown) => run("readwrite", (store) => store.put(value, key)),
  delete: (key: string) => run("readwrite", (store) => store.delete(key)),
};
