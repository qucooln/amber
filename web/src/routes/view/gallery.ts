import type { SaverAlbum, SaverPhoto } from '#lib/n5/lens/saver-types.ts';

export type Viewer = {
  id: string;
  name: string;
  revision: number;
  flags: { downloadOriginal: boolean; downloadArchive: boolean; showCity: boolean; useScreensaver: boolean };
};

export type ViewerItem = {
  id: string;
  at: string;
  video: boolean;
  city: string | null;
  width: number | null;
  height: number | null;
  albums: string[];
  playable: boolean;
};

export type Collection = { photos: SaverPhoto[]; albums: SaverAlbum[]; stamp?: string };
type Page = { items: ViewerItem[]; albums: SaverAlbum[]; next?: number; stamp?: string; unchanged?: boolean };
const base = '/api/n5/viewer';
const scope = (viewer: Viewer) => new URLSearchParams({ account: viewer.id, revision: String(viewer.revision) });

export class AccessChanged extends Error {}

async function request(path: string, signal: AbortSignal, data?: unknown) {
  const response = await fetch(base + path, {
    signal,
    credentials: 'same-origin',
    cache: 'no-store',
    ...(data !== undefined && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  });
  if ([401, 403, 409].includes(response.status)) throw new AccessChanged();
  if (!response.ok) throw new Error('Viewer request failed');
  return response;
}

export async function authenticateViewer(
  signal: AbortSignal,
  credentials?: { login: string; password: string },
): Promise<Viewer> {
  const response = await request(credentials ? '/login' : '/me', signal, credentials);
  return response.json();
}

export async function logoutViewer(signal: AbortSignal) {
  await request('/logout', signal, {});
}

export function originalUrl(viewer: Viewer, id: string) {
  if (!viewer.flags.downloadOriginal) return;
  return base + '/media/' + encodeURIComponent(id) + '/original?' + scope(viewer);
}

export async function downloadArchive(viewer: Viewer, ids: string[], signal: AbortSignal) {
  if (!viewer.flags.downloadArchive || !viewer.flags.downloadOriginal || ids.length === 0 || ids.length > 500)
    throw new AccessChanged();
  const response = await request('/archive?' + scope(viewer), signal, { ids });
  const blob = await response.blob();
  if (signal.aborted) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = 'Amber.zip';
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function toPhoto(viewer: Viewer, item: ViewerItem): SaverPhoto {
  const path = base + '/media/' + encodeURIComponent(item.id) + '/';
  const query = '?' + scope(viewer);
  const thumb = path + 'thumb' + query;
  const date = item.at.slice(0, 10);
  return {
    id: item.id,
    date,
    year: Number(date.slice(0, 4)),
    time: item.at.slice(11, 16),
    country: '',
    city: viewer.flags.showCity ? (item.city ?? '') : '',
    width: item.width ?? 1,
    height: item.height ?? 1,
    video: item.video,
    fav: false,
    thumbhash: null,
    albums: item.albums,
    src: thumb,
    preview: path + 'preview' + query,
    viewer: {
      thumb,
      playback: item.video && (item.playable || viewer.flags.downloadOriginal) ? path + 'video' + query : undefined,
    },
  };
}

export async function listViewer(
  viewer: Viewer,
  signal: AbortSignal,
  saver: boolean,
  previous?: Collection,
): Promise<Collection> {
  if (saver && !viewer.flags.useScreensaver) throw new AccessChanged();
  const query = scope(viewer);
  if (saver) query.set('saver', '1');
  const albums = new Map<string, SaverAlbum>();
  const photos = new Map<string, SaverPhoto>();
  let offset = 0;
  let stamp: string | undefined;
  if (previous?.stamp) query.set('stamp', previous.stamp);
  for (;;) {
    query.set('offset', String(offset));
    const response = await request('/items?' + query, signal);
    const page: Page = await response.json();
    if (page.unchanged) {
      if (offset !== 0 || !previous?.stamp || page.stamp !== previous.stamp) throw new AccessChanged();
      return previous;
    }
    if (offset === 0) stamp = page.stamp;
    query.delete('stamp');
    for (const album of page.albums) albums.set(album.id, album);
    for (const item of page.items) photos.set(item.id, toPhoto(viewer, item));
    if (page.next === undefined || page.next === null) break;
    if (page.next <= offset) throw new AccessChanged();
    offset = page.next;
  }
  const result = { photos: [...photos.values()], albums: [...albums.values()], stamp };
  if (
    previous &&
    previous.stamp === stamp &&
    previous.photos.length === result.photos.length &&
    previous.albums.length === result.albums.length &&
    result.albums.every((album, i) => previous.albums[i].id === album.id && previous.albums[i].name === album.name) &&
    result.photos.every((photo, i) => {
      const before = previous.photos[i];
      return (
        before.id === photo.id &&
        before.src === photo.src &&
        before.date === photo.date &&
        before.time === photo.time &&
        before.city === photo.city &&
        before.video === photo.video &&
        before.width === photo.width &&
        before.height === photo.height &&
        before.viewer?.playback === photo.viewer?.playback &&
        before.albums.join(',') === photo.albums.join(',')
      );
    })
  )
    return previous;
  return result;
}

export function groupPhotos(photos: SaverPhoto[], size: 4 | 7 | 10) {
  const values = new Map<string, SaverPhoto[]>();
  for (const photo of photos) {
    const key = photo.date.slice(0, size);
    const group = values.get(key);
    if (group) group.push(photo);
    else values.set(key, [photo]);
  }
  return [...values];
}

export function forScreensaver(photo: SaverPhoto): SaverPhoto {
  if (!photo.viewer) throw new AccessChanged();
  const thumb = photo.viewer.thumb + '&saver=1';
  const playback = photo.viewer.playback && photo.viewer.playback + '&saver=1';
  return { ...photo, src: thumb, preview: photo.preview + '&saver=1', viewer: { thumb, playback } };
}
