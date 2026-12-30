// n5: the folder of the memory card picked last (a File System Access handle), kept in the browser so the import page
// can read the card again by itself: when it is opened, and when the card is put back in (same drive). Read only.

export type CardFolder = {
  kind: 'directory';
  name: string;
  values: () => AsyncIterable<{ kind: 'directory' | 'file'; name: string }>;
  queryPermission?: (options: { mode: 'read' }) => Promise<PermissionState>;
  requestPermission?: (options: { mode: 'read' }) => Promise<PermissionState>;
};

const DB = 'n5-import';
const STORE = 'handles';
const KEY = 'card';

const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.addEventListener('upgradeneeded', () => request.result.createObjectStore(STORE));
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(request.error ?? new Error('indexedDB')));
  });

const run = async <T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) => {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction(STORE, mode).objectStore(STORE));
      request.addEventListener('success', () => resolve(request.result));
      request.addEventListener('error', () => reject(request.error ?? new Error('indexedDB')));
    });
  } finally {
    db.close();
  }
};

export const rememberCardFolder = (folder: CardFolder) =>
  run('readwrite', (store) => store.put(folder, KEY)).catch(() => {});

export const rememberedCardFolder = () =>
  run<CardFolder | undefined>('readonly', (store) => store.get(KEY) as IDBRequest<CardFolder | undefined>).catch(
    () => undefined,
  );

// granted: it can be read now; prompt: one click asks again (the browser forgets between visits unless allowed for good)
export const permissionOf = async (folder: CardFolder) =>
  (await folder.queryPermission?.({ mode: 'read' }).catch(() => 'denied' as const)) ?? 'denied';

export const askPermission = async (folder: CardFolder) =>
  (await folder.requestPermission?.({ mode: 'read' }).catch(() => 'denied' as const)) ?? 'denied';

// whether the card is in (its folder can be read)
export const isPresent = async (folder: CardFolder) => {
  try {
    for await (const entry of folder.values()) {
      return !!entry;
    }
    return true;
  } catch {
    return false;
  }
};
