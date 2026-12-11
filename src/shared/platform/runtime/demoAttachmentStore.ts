import { logRuntimeWarning } from '../runtimeLogging';

export interface DemoAttachmentStoreBackend {
  clear: () => Promise<void>;
  get: (storageKey: string) => Promise<Blob | null>;
  put: (storageKey: string, blob: Blob) => Promise<void>;
}

export interface DemoAttachmentStore {
  clear: () => Promise<boolean>;
  get: (storageKey: string) => Promise<Blob | null>;
  put: (storageKey: string, data: Blob | Uint8Array, mimeType: string) => Promise<boolean>;
}

const DB_NAME = 'foliole-demo-attachments';
const STORE_NAME = 'attachments';

function requestToPromise<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed'));
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export function createIndexedDbDemoAttachmentBackend(
  factory: IDBFactory | undefined = typeof indexedDB === 'undefined' ? undefined : indexedDB
): DemoAttachmentStoreBackend {
  let dbPromise: Promise<IDBDatabase> | null = null;
  const open = () => {
    if (!factory) return Promise.reject(new Error('IndexedDB unavailable'));
    if (!dbPromise) {
      dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
        const request = factory.open(DB_NAME, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
        request.onblocked = () => reject(new Error('IndexedDB open blocked'));
      });
      dbPromise.catch(() => {
        dbPromise = null;
      });
    }
    return dbPromise;
  };

  return {
    async clear() {
      const db = await open();
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).clear();
      await transactionDone(transaction);
    },
    async get(storageKey) {
      const db = await open();
      const result: unknown = await requestToPromise(db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(storageKey));
      return result instanceof Blob ? result : null;
    },
    async put(storageKey, blob) {
      const db = await open();
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).put(blob, storageKey);
      await transactionDone(transaction);
    }
  };
}

export function createDemoAttachmentStore(backend: DemoAttachmentStoreBackend): DemoAttachmentStore {
  const warn = (action: string, storageKey: string | null, error: unknown) => {
    logRuntimeWarning('demo attachment store failed', {
      area: 'persistence',
      action,
      ...(storageKey ? { storage_key: storageKey } : {}),
      fallback: 'soft_fail',
      error
    });
  };

  return {
    async clear() {
      try {
        await backend.clear();
        return true;
      } catch (error) {
        warn('demo_attachment_clear', null, error);
        return false;
      }
    },
    async get(storageKey) {
      try {
        return await backend.get(storageKey);
      } catch (error) {
        warn('demo_attachment_get', storageKey, error);
        return null;
      }
    },
    async put(storageKey, data, mimeType) {
      try {
        const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type: mimeType });
        await backend.put(storageKey, blob);
        return true;
      } catch (error) {
        warn('demo_attachment_put', storageKey, error);
        return false;
      }
    }
  };
}

let defaultStore: DemoAttachmentStore | null = null;
let overrideStore: DemoAttachmentStore | null = null;

export function getDemoAttachmentStore() {
  if (overrideStore) return overrideStore;
  defaultStore ??= createDemoAttachmentStore(createIndexedDbDemoAttachmentBackend());
  return defaultStore;
}

export function setDemoAttachmentStoreForTest(store: DemoAttachmentStore | null) {
  overrideStore = store;
}
