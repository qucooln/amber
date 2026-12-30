import { getAssetMediaUrl } from '#lib/utils.ts';
import { AssetMediaSize } from '@immich/sdk';
import { fetchInSet } from '../library/library-set.svelte.ts';
import type { SaverAlbum, SaverPhoto } from './saver-types.ts';

type Row = [string, string, boolean, string | null, number | null, number | null, string | null, string | null, 1?];
type Page = { photos: Row[]; albums: (SaverAlbum & { assets: string[] })[]; next?: string };

class LibraryPhoto implements SaverPhoto {
  readonly albums: string[] = [];
  readonly id: string;
  readonly date: string;
  readonly time: string;
  readonly year: number;
  readonly fav: boolean;
  readonly thumbhash: string | null;
  readonly width: number;
  readonly height: number;
  readonly video: boolean;
  readonly city: string;
  readonly country: string;
  constructor([id, at, fav, hash, width, height, city, country, video]: Row) {
    this.id = id;
    this.video = video === 1;
    this.date = at.slice(0, 10);
    this.time = at.slice(11, 16);
    this.year = Number(at.slice(0, 4));
    this.fav = fav;
    this.thumbhash = hash;
    this.width = width || 1;
    this.height = height || 1;
    this.city = city ?? '';
    this.country = country ?? '';
  }
  get src() {
    return getAssetMediaUrl({ id: this.id, size: AssetMediaSize.Thumbnail, cacheKey: this.thumbhash });
  }
  get preview() {
    return getAssetMediaUrl({ id: this.id, size: AssetMediaSize.Preview, cacheKey: this.thumbhash });
  }
}

export async function loadSaver(set: string | undefined, signal: AbortSignal, initial: (photos: SaverPhoto[]) => void) {
  const path = '/api/n5/lens/saver';
  const albums = new Map<string, string>();
  const photos: SaverPhoto[] = [];
  let after: string | undefined;
  do {
    let page: Page;
    if (set) {
      page = await fetchInSet<Page>(path, { after }, set, { signal });
    } else {
      const response = await fetch(after ? `${path}?after=${encodeURIComponent(after)}` : path, { signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      page = (await response.json()) as Page;
    }
    const batch = page.photos.map((row) => new LibraryPhoto(row));
    const lookup = new Map(batch.map((item) => [item.id, item]));
    for (const { id, name, assets } of page.albums) {
      albums.set(id, name);
      for (const asset of assets) lookup.get(asset)?.albums.push(id);
    }
    if (!after && page.next) initial(batch);
    photos.push(...batch);
    if (page.next && page.next === after) throw new Error('Screensaver cursor did not advance');
    after = page.next;
    signal.throwIfAborted();
  } while (after);
  photos.sort((a, b) => (a.date === b.date ? b.time.localeCompare(a.time) : b.date.localeCompare(a.date)));
  return {
    photos,
    albums: [...albums].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}
