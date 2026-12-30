// n5: uploads into footage folders (POST /api/n5/spaces/:id/upload, the file as the body), and what is on a memory card
// (videos, photos, live photos) into the photo library (POST /api/assets, as upstream's uploader). XMLHttpRequest, because fetch cannot report upload
// progress. Four at a time (two left a card of photos slow; more would keep the page's own requests waiting,
// a browser opens six connections to a plain-HTTP site); each can be cancelled.

import { linkLivePhoto } from '../import/live-photo.ts';

export type UploadStatus = 'waiting' | 'uploading' | 'done' | 'error' | 'cancelled';

export type UploadItem = {
  id: string;
  // footage: the space it is uploaded into
  spaceId?: string;
  // footage: into a footage folder; the others into the photo library (live: a camera's live photo, the clip and its
  // marked frame as the photo)
  kind: 'footage' | 'video' | 'photo' | 'live';
  // a folder inside the footage folder; none = 上传/<date>
  folder?: string;
  // live photos: the frame that is the photo; linking = the clip is up, its photo is being made
  frame?: number;
  linking?: boolean;
  file: File;
  status: UploadStatus;
  loaded: number;
  total: number;
  // the name it was saved as (another number when the name was taken)
  savedAs?: string;
  // a photo the library already had
  duplicate?: boolean;
  error?: string;
  // called once it is safely on the NAS (memory card import remembers it)
  onDone?: (item: UploadItem) => void;
};

export const uploads = $state<{ items: UploadItem[] }>({ items: [] });

const CONCURRENCY = 4;
// bookkeeping, not shown: plain collections
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const requests = new Map<string, XMLHttpRequest>();
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const finishedListeners = new Set<() => void>();
let nextId = 1;

const itemOf = (id: string) => uploads.items.find((item) => item.id === id);

const isBusy = () => uploads.items.some(({ status }) => status === 'waiting' || status === 'uploading');

const errorOf = (xhr: XMLHttpRequest) => {
  try {
    const { message } = JSON.parse(xhr.responseText) as { message?: string | string[] };
    return Array.isArray(message) ? message.join(', ') : (message ?? `HTTP ${xhr.status}`);
  } catch {
    return `HTTP ${xhr.status}`;
  }
};

const settle = (id: string, change: Partial<UploadItem>) => {
  requests.delete(id);
  const item = itemOf(id);
  if (item) {
    Object.assign(item, change);
    if (item.status === 'done') {
      item.onDone?.(item);
    }
  }
  pump();
  if (!isBusy()) {
    for (const listener of finishedListeners) {
      listener();
    }
  }
};

// footage: the file is the body
const footageRequest = (xhr: XMLHttpRequest, item: UploadItem) => {
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- built once for the request URL
  const params = new URLSearchParams({ name: item.file.name });
  if (item.folder) {
    params.set('folder', item.folder);
  }
  xhr.open('POST', `/api/n5/spaces/${item.spaceId}/upload?${params}`);
  xhr.setRequestHeader('Content-Type', 'application/octet-stream');
  return item.file;
};

// into the photo library: the same form upstream's web uploader sends; the server finds what it already has by checksum
// (and gives DJI clips the capture time of their name once it has read them, see server/src/n5/library)
const libraryRequest = (xhr: XMLHttpRequest, { file }: UploadItem) => {
  const time = new Date(file.lastModified).toISOString();
  const form = new FormData();
  form.append('fileCreatedAt', time);
  form.append('fileModifiedAt', time);
  form.append('isFavorite', 'false');
  form.append('assetData', file, file.name);
  xhr.open('POST', '/api/assets');
  return form;
};

// A proxy can return an HTML page with HTTP 200. Never mark a file as
// imported without a receipt, or strand a slot on a JSON parsing exception.
const resultOf = (item: UploadItem, xhr: XMLHttpRequest): Partial<UploadItem> | undefined => {
  try {
    if (item.kind !== 'footage') {
      const { id, status } = JSON.parse(xhr.responseText) as { id?: string; status?: string };
      if (!id || typeof id !== 'string' || (status !== 'created' && status !== 'duplicate')) return;
      return { savedAs: item.file.name, duplicate: status === 'duplicate' };
    }
    const { name } = JSON.parse(xhr.responseText) as { name?: string };
    return typeof name === 'string' && name ? { savedAs: name } : undefined;
  } catch {
    return;
  }
};

// the clip is in the photo library: its marked frame becomes the photo; it counts as uploading until then
const makeLive = (item: UploadItem, xhr: XMLHttpRequest, result: Partial<UploadItem>) => {
  const { id } = item;
  const { id: videoId } = JSON.parse(xhr.responseText) as { id: string };
  const current = itemOf(id);
  if (current) {
    current.loaded = current.total;
    current.linking = true;
  }
  linkLivePhoto(videoId, item.file, item.frame ?? 0)
    .then(() => settle(id, { status: 'done', linking: false, ...result }))
    .catch(() => settle(id, { status: 'error', linking: false, error: 'live' }));
};

const start = (item: UploadItem) => {
  item.status = 'uploading';
  const { id } = item;
  const xhr = new XMLHttpRequest();
  const body = item.kind === 'footage' ? footageRequest(xhr, item) : libraryRequest(xhr, item);
  xhr.upload.addEventListener('progress', ({ loaded }) => {
    // A busy item remains in the queue across page changes and cleanups.
    item.loaded = Math.min(loaded, item.total);
  });
  xhr.addEventListener('load', () => {
    if (xhr.status >= 200 && xhr.status < 300) {
      const result = resultOf(item, xhr);
      if (!result) {
        settle(id, { status: 'error', error: 'network' });
        return;
      }
      if (item.kind === 'live' && !result.duplicate) {
        makeLive(item, xhr, result);
        return;
      }
      settle(id, { status: 'done', loaded: item.total, ...result });
    } else {
      settle(id, { status: 'error', error: errorOf(xhr) });
    }
  });
  xhr.addEventListener('timeout', () => settle(id, { status: 'error', error: 'network' }));
  xhr.addEventListener('error', () => settle(id, { status: 'error', error: 'network' }));
  xhr.addEventListener('abort', () => settle(id, { status: 'cancelled' }));
  requests.set(id, xhr);
  xhr.send(body);
};

const pump = () => {
  let running = uploads.items.filter(({ status }) => status === 'uploading').length;
  for (const item of uploads.items) {
    if (running >= CONCURRENCY) {
      return;
    }
    if (item.status !== 'waiting') {
      continue;
    }
    try {
      start(item);
      running++;
    } catch {
      // Synchronous open/send failures (e.g. an unavailable file) should
      // advance this loop, never recursively restart it for every file.
      requests.delete(item.id);
      item.status = 'error';
      item.error = 'network';
    }
  }
};

export const enqueueUploads = (spaceId: string, files: File[], folder?: string) => {
  for (const file of files) {
    uploads.items.push({
      id: String(nextId++),
      spaceId,
      kind: 'footage',
      folder,
      file,
      status: 'waiting',
      loaded: 0,
      total: file.size,
    });
  }
  pump();
};

// a memory card: everything into the photo library; onDone for each that made it
export const enqueueImport = (
  entries: { file: File; kind: 'video' | 'photo' | 'live'; frame?: number }[],
  onDone: (item: UploadItem) => void,
) => {
  const ids: string[] = [];
  for (const { file, kind, frame } of entries) {
    const id = String(nextId++);
    ids.push(id);
    uploads.items.push({
      id,
      kind,
      frame,
      file,
      status: 'waiting',
      loaded: 0,
      total: file.size,
      onDone,
    });
  }
  pump();
  return ids;
};

export const cancelUpload = (id: string) => {
  const item = itemOf(id);
  if (item?.status === 'waiting') {
    item.status = 'cancelled';
  } else if (item?.status === 'uploading') {
    requests.get(id)?.abort();
  }
};

// finished uploads that something else replaced (a retry)
export const dismissUploads = (ids: string[]) => {
  uploads.items = uploads.items.filter(
    ({ id, status }) => !ids.includes(id) || status === 'waiting' || status === 'uploading',
  );
};

export const clearFinishedUploads = () => {
  uploads.items = uploads.items.filter(({ status }) => status === 'waiting' || status === 'uploading');
};

// when the queue has gone quiet: the page loads its clips again
export const onUploadsFinished = (listener: () => void) => {
  finishedListeners.add(listener);
  return () => {
    finishedListeners.delete(listener);
  };
};
