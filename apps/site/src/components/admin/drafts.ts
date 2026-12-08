export type LocalDraft<T> = { key: string; fields: T; baseVersion: string; savedAt: number };
let active = true;
function openStore() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('yunyue-next-studio', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('drafts', { keyPath: 'key' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function useStore<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openStore();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('drafts', mode),
        req = operation(tx.objectStore('drafts'));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export async function readDraft<T>(key: string) {
  return (await useStore('readonly', (store) => store.get(key))) as LocalDraft<T> | undefined;
}
export async function writeDraft<T>(draft: LocalDraft<T>) {
  if (active) await useStore('readwrite', (store) => (active ? store.put(draft) : store.get(draft.key)));
}
export async function removeDraft(key: string) {
  await useStore('readwrite', (store) => store.delete(key));
}
export async function clearDrafts() {
  active = false;
  await useStore('readwrite', (store) => store.clear());
}

export async function listPostDrafts() {
  const drafts = (await useStore('readonly', (store) => store.getAll())) as LocalDraft<{ title: string }>[];
  return drafts.filter((d) => d.key.startsWith('post:')).sort((a, b) => b.savedAt - a.savedAt);
}
