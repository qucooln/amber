import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { enqueueImport, uploads, type UploadItem } from '../upload/upload-queue.svelte.ts';
import { classifyCard, findLivePhotos, stemOf, type CardItem } from './card-files.ts';
import { rememberCardFolder, type CardFolder } from './card-handle.ts';
import { imagePreview, videoPreview, type Preview } from './card-preview.ts';
import { filesOf, type DirectoryHandle } from './card-source.ts';
import { checkImported, recordImported } from './import-api.ts';

// n5: the memory card being imported, kept outside the page: going to another page and back finds the same pictures,
// picks and progress (the uploads go on meanwhile). Cleared when another card is read.
export type Entry = CardItem & { key: string; imported: boolean };
export type View = 'all' | 'new' | 'imported';

export const session = $state({
  phase: 'pick' as 'pick' | 'checking' | 'review',
  checking: 0,
  entries: [] as Entry[],
  skipped: { proxies: 0, other: 0 },
  view: 'all' as View,
  // the card's folder name, and whether it was taken out since it was read
  card: '',
  gone: false,
});
export const selected = new SvelteSet<string>();
export const previews = new SvelteMap<string, Preview>();
// imported since the card was read (they stay on screen, marked)
export const done = new SvelteSet<string>();

// bookkeeping, not shown
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const proxies = new Map<string, File>();
let folder: CardFolder | undefined;

export const cardFolder = () => folder;

// Files from different DCIM folders may have identical names, sizes and timestamps.
let nextKey = 0;

export const isImported = (entry: Entry) => entry.imported || done.has(entry.key);

// Index once per queue change. Remounting the page must not subscribe every
// thumbnail to every other file in the queue. The newest attempt wins.
const latest = $derived(new Map(uploads.items.map((item) => [item.file, item])));
const cardEntries = $derived(new Map(session.entries.map((entry) => [entry.file, entry])));
export const uploadOf = (entry: Entry) => latest.get(entry.file);

const freePreviews = () => {
  for (const { url } of previews.values()) {
    if (url) {
      URL.revokeObjectURL(url);
    }
  }
  previews.clear();
};

// a card's files: what is on it, and what of it was imported before; the new ones are picked, as on the iPhone
export const readCard = async (files: File[], from?: { name: string; folder?: CardFolder }) => {
  freePreviews();
  selected.clear();
  done.clear();
  session.phase = 'checking';
  session.checking = files.length;
  try {
    const card = await findLivePhotos(classifyCard(files));
    const candidates = [...card.videos, ...card.live, ...card.photos];
    const imported = candidates.length > 0 ? await checkImported(candidates) : [];
    session.entries = candidates.map((item, index) => ({
      ...item,
      key: String(++nextKey),
      imported: !!imported[index],
    }));
    proxies.clear();
    for (const [stem, file] of card.proxyFiles) {
      proxies.set(stem, file);
    }
    session.skipped = { proxies: card.proxies, other: card.other };
    for (const entry of session.entries) {
      if (!entry.imported) {
        selected.add(entry.key);
      }
    }
    session.view = 'all';
    session.card = from?.name ?? '';
    session.gone = false;
    folder = from?.folder;
    if (folder) {
      await rememberCardFolder(folder);
    }
    session.phase = 'review';
  } catch (error) {
    session.phase = 'pick';
    throw error;
  }
};

// a folder picked before (the card put back in)
export const readCardFolder = async (picked: CardFolder) =>
  readCard(await filesOf(picked as unknown as DirectoryHandle), { name: picked.name, folder: picked });

export const loadPreview = (entry: Entry) => {
  if (previews.has(entry.key)) {
    return;
  }
  previews.set(entry.key, {});
  const proxy = proxies.get(stemOf(entry.file.name));
  const making =
    entry.kind === 'photo'
      ? imagePreview(entry.file)
      : entry.kind === 'live'
        ? imagePreview(entry.cover ?? new Blob())
        : videoPreview(proxy ?? entry.file);
  void making.then((preview) => {
    if (previews.has(entry.key)) {
      previews.set(entry.key, preview);
    } else if (preview.url) {
      // A delayed decode completed after a different card was selected.
      URL.revokeObjectURL(preview.url);
    }
  });
};

export const toggle = (entry: Entry) => {
  if (uploadOf(entry)?.status === 'uploading') {
    return;
  }
  if (selected.has(entry.key)) {
    selected.delete(entry.key);
  } else {
    selected.add(entry.key);
  }
};

export const pickNew = () => {
  selected.clear();
  for (const entry of session.entries) {
    if (!isImported(entry)) {
      selected.add(entry.key);
    }
  }
};

export const toggleDay = (items: Entry[]) => {
  const candidates = items.filter((entry) => !isImported(entry));
  const all = candidates.length > 0 && candidates.every(({ key }) => selected.has(key));
  for (const { key } of candidates) {
    if (all) {
      selected.delete(key);
    } else {
      selected.add(key);
    }
  }
};

// each one is remembered once it is safely on the NAS, and turns imported on screen
const remember = (item: UploadItem) => {
  void recordImported([item.file]);
  const entry = cardEntries.get(item.file);
  if (entry) {
    done.add(entry.key);
    selected.delete(entry.key);
  }
};

export const startImport = () => {
  const chosen = session.entries.filter((entry) => {
    const status = uploadOf(entry)?.status;
    return selected.has(entry.key) && status !== 'waiting' && status !== 'uploading';
  });
  enqueueImport(
    chosen.map(({ file, kind, frame }) => ({ file, kind, frame })),
    remember,
  );
};

export const resetImportSession = () => {
  freePreviews();
  selected.clear();
  done.clear();
  session.phase = 'pick';
  session.entries = [];
  session.card = '';
  session.gone = false;
  proxies.clear();
  folder = undefined;
};
