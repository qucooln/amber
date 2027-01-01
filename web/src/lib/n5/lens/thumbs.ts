import { authManager } from '#lib/managers/auth-manager.svelte.ts';
import { eventManager } from '#lib/managers/event-manager.svelte.ts';
import { clearRingCache, readRingCache, ringSheet, writeRingCache, type RingTile } from '#lib/n5/lens/ring-cache.ts';
import { getAssetMediaUrl } from '#lib/utils.ts';
import { AssetMediaSize } from '@immich/sdk';
import { thumbHashToRGBA } from 'thumbhash';

// n5: thumbnails for drawing on a canvas (the photos on the rings of the new photos page). Asked for once each, by the
// address the timeline's own thumbnails have (so they come from the browser's cache when those were shown).
const cacheKey = (id: string, hash: string | null) => id + '/' + (hash ?? '');
const requested = new Set<string>();
const pending: RingThumb[] = [];
let loading = 0;
let batch = new AbortController();
// each thumbnail cropped to a square and scaled once, the size a photo has at most on the canvas (a year's slot on a
// phone): drawn from the full thumbnail at every size of the roll, a frame where the size crossed a step had all of
// them scaled again at once (150 ms in Chrome, in `restore`)
const SQUARE = 160;
const squares = new Map<string, HTMLCanvasElement>();
const square = (image: HTMLImageElement, size = SQUARE) => {
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.min(size, side);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return;
  }
  ctx.drawImage(
    image,
    (image.naturalWidth - side) / 2,
    (image.naturalHeight - side) / 2,
    side,
    side,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  return canvas;
};
const listeners = new Set<() => void>();

async function decodeNext(signal: AbortSignal) {
  loading++;
  try {
    while (pending.length > 0 && !signal.aborted) {
      const photo = pending.shift()!;
      const key = cacheKey(photo.id, photo.thumbhash);
      if (squares.has(key)) continue;
      const tile = await loadCrop(photo, signal, SQUARE);
      if (signal.aborted) return;
      if (!tile) {
        setTimeout(() => {
          if (!signal.aborted && !squares.has(key)) requested.delete(key);
        }, 30_000);
        continue;
      }
      if (squares.has(key)) continue;

      squares.set(key, tile);
      for (const listener of listeners) listener();
    }
  } finally {
    if (!signal.aborted) loading--;
  }
}

export const thumb = (id: string, thumbhash: string | null) => {
  const key = cacheKey(id, thumbhash);
  if (!requested.has(key)) {
    requested.add(key);
    pending.push({ id, thumbhash });
    if (loading < 6) void decodeNext(batch.signal);
  }
  return squares.get(key) ?? hashThumb(id, thumbhash);
};

export function rememberYearThumb(id: string, thumbhash: string | null, image: HTMLImageElement) {
  const key = cacheKey(id, thumbhash);
  if (!image.naturalWidth || squares.has(key)) return;
  const tile = square(image);
  if (tile) {
    requested.add(key);
    squares.set(key, tile);
    for (const listener of listeners) listener();
  }
}

// The further photos on the rings (ring-layout.ts): drawn from their thumbhash, not their thumbnail (a ring holds
// hundreds of them: their thumbnails would be megabytes; a few pixels across, the thumbhash shows the same). Each
// worked out once, cropped to a square, a few at a time when the page has a moment (4 ms at most a go: all at once
// would hold up a frame); its thumbnail instead once that is loaded anyway.
const hashed = new Map<string, HTMLCanvasElement>();
const queued = new Set<string>();
const queue: { id: string; thumbhash: string }[] = [];
let next = 0;
let pumping = 0;
let scratch: HTMLCanvasElement | undefined;
const squareOfHash = (thumbhash: string) => {
  const { w, h, rgba } = thumbHashToRGBA(Uint8Array.from(atob(thumbhash), (char) => char.codePointAt(0)!));
  scratch ??= document.createElement('canvas');
  scratch.width = w;
  scratch.height = h;
  const ctx = scratch.getContext('2d', { willReadFrequently: true });
  const side = Math.min(w, h);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const out = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || !out) {
    return;
  }
  ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
  out.drawImage(scratch, (w - side) / 2, (h - side) / 2, side, side, 0, 0, side, side);
  return canvas;
};
const pump = () => {
  pumping = 0;
  const until = performance.now() + 4;
  let made = false;
  while (next < queue.length && performance.now() < until) {
    const { id, thumbhash } = queue[next++];
    if (!queued.delete(id) || squares.has(id) || fine.has(id)) continue;
    const canvas = squareOfHash(thumbhash);
    if (!canvas) {
      continue;
    }
    hashed.set(id, canvas);
    made = true;
  }
  if (next >= queue.length) {
    queue.length = 0;
    next = 0;
  } else {
    pumping = setTimeout(pump, 16) as unknown as number;
  }
  if (made) {
    for (const listener of listeners) {
      listener();
    }
  }
};
// a further photo as it can be drawn now: its thumbnail if loaded, else its thumbhash once worked out (asking
// queues that), else nothing yet (its colour, then)
export const hashThumb = (id: string, thumbhash: string | null) => {
  const key = cacheKey(id, thumbhash);
  const square = squares.get(key) ?? fine.get(key) ?? hashed.get(key);
  if (square || !thumbhash || queued.has(key)) {
    return square;
  }
  queued.add(key);
  queue.push({ id: key, thumbhash });
  pumping ||= setTimeout(pump, 0) as unknown as number;
};

// told when another thumbnail has arrived (to draw again)
export const onThumb = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

// a photo as a square of `size` centred on (x, y), turned by `angle` (on a ring a photo lies along it): its
// thumbnail cropped to a square, or `color` until it is loaded. `base`: the canvas's transform under it (read once
// for a run of photos: each sets its own on top, no save and restore a photo; a ring level draws thousands a frame).
// The canvas is left with the photo's transform: set `base` back after the run.
export const paintPhoto = (
  ctx: CanvasRenderingContext2D,
  base: DOMMatrix,
  image: HTMLImageElement | HTMLCanvasElement | undefined,
  color: string,
  x: number,
  y: number,
  size: number,
  angle = 0,
) => {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  ctx.setTransform(
    base.a * cos + base.c * sin,
    base.b * cos + base.d * sin,
    base.c * cos - base.a * sin,
    base.d * cos - base.b * sin,
    base.a * x + base.c * y + base.e,
    base.b * x + base.d * y + base.f,
  );
  const half = size / 2;
  if (image instanceof HTMLCanvasElement) {
    // (its square already)
    ctx.drawImage(image, -half, -half, size, size);
  } else if (image) {
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    ctx.drawImage(
      image,
      (image.naturalWidth - side) / 2,
      (image.naturalHeight - side) / 2,
      side,
      side,
      -half,
      -half,
      size,
      size,
    );
  } else {
    ctx.fillStyle = color;
    ctx.fillRect(-half, -half, size, size);
  }
};

const fine = new Map<string, HTMLCanvasElement>();
type RingThumb = { id: string; thumbhash: string | null; viewer?: { thumb: string } };

let generation = 0;
eventManager.on({
  AuthLogout: () => {
    generation++;
    clearTimeout(pumping);
    pumping = next = queue.length = 0;
    queued.clear();
    hashed.clear();
    squares.clear();
    batch.abort();
    batch = new AbortController();
    loading = pending.length = 0;
    requested.clear();
    fine.clear();
    void clearRingCache();
  },
});

function cachedCrop({ id, thumbhash, viewer }: RingThumb) {
  if (viewer) return;
  const key = cacheKey(id, thumbhash);
  return squares.get(key) ?? fine.get(key);
}

function releasePlaceholder({ id, thumbhash }: RingThumb) {
  const key = cacheKey(id, thumbhash);
  queued.delete(key);
  hashed.delete(key);
}

function remember({ id, thumbhash }: RingThumb, tile: HTMLCanvasElement) {
  const key = cacheKey(id, thumbhash);
  if (squares.has(key) || fine.has(key)) return;
  if (fine.size >= 4096) {
    const first = fine.keys().next();
    if (!first.done) fine.delete(first.value);
  }
  fine.set(key, tile);
  hashed.delete(key);
}

async function loadCrop({ id, thumbhash, viewer }: RingThumb, signal: AbortSignal, size = 48) {
  const image = new Image();
  image.decoding = 'async';
  image.fetchPriority = 'low';
  let cancel!: () => void;
  const stopped = new Promise<false>((resolve) => {
    cancel = () => {
      image.removeAttribute('src');
      resolve(false);
    };
  });
  const timer = setTimeout(cancel, 8000);
  signal.addEventListener('abort', cancel, { once: true });
  try {
    image.src = viewer?.thumb ?? getAssetMediaUrl({ id, size: AssetMediaSize.Thumbnail, cacheKey: thumbhash });
    const loaded = await Promise.race([image.decode().then(() => true), stopped]);
    if (loaded && !signal.aborted) return square(image, size);
  } catch {
    return;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}

export async function sharpenStrip(
  rows: RingThumb[],
  signal: AbortSignal,
  onTile?: (id: string, tile: HTMLCanvasElement) => void,
  concurrency = 1,
  view: 'saver' | 'browse' = 'browse',
) {
  if (signal.aborted) return;
  const missing: RingThumb[] = [];
  for (const photo of new Map(rows.map((item) => [item.id, item])).values()) {
    const cached = cachedCrop(photo);
    if (cached) onTile?.(photo.id, cached);
    else missing.push(photo);
  }
  const version = generation;
  const initial = missing.length;
  let next = 0;
  async function worker() {
    while (!signal.aborted && next < missing.length) {
      const index = next++;
      const photo = missing[index];
      const tile = cachedCrop(photo) ?? (await loadCrop(photo, signal));
      if (signal.aborted || generation !== version) return;
      if (!tile) {
        if (index < initial) missing.push(photo);
        continue;
      }
      if (view === 'browse' && !photo.viewer) remember(photo, tile);
      if (onTile) onTile(photo.id, tile);
      else for (const listener of listeners) listener();
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, initial) }, worker));
}

export async function fillRingTiles(
  view: 'saver' | 'browse',
  rows: RingThumb[],
  tiles: Map<string, RingTile>,
  signal: AbortSignal,
  schedule: () => void,
  session?: Map<string, RingTile>,
) {
  if (signal.aborted) return;
  const version = generation;
  const user = rows.every((row) => !row.viewer) && authManager.authenticated ? authManager.user.id : undefined;
  const byId = new Map(rows.map((item) => [item.id, item]));
  const items = [...byId.values()];
  const pack = view === 'saver' && items.length > 0 ? ringSheet(items.length) : undefined;
  const previous = session && new Map(session);
  session?.clear();
  if (view === 'saver') {
    signal.addEventListener(
      'abort',
      () => {
        for (const photo of items) releasePlaceholder(photo);
      },
      { once: true },
    );
  }
  const accept = (id: string, tile: RingTile) => {
    const photo = byId.get(id)!;
    releasePlaceholder(photo);
    const crop = pack?.(tile) ?? tile;
    tiles.set(id, crop);
    if (pack) session?.set(cacheKey(id, photo.thumbhash), crop);
  };
  const missing = items.filter((photo) => {
    if (tiles.has(photo.id)) return false;
    const tile = previous?.get(cacheKey(photo.id, photo.thumbhash)) ?? cachedCrop(photo);
    if (tile) accept(photo.id, tile);
    return !tile;
  });
  previous?.clear();
  if (user && missing.some((photo) => photo.thumbhash)) {
    await readRingCache(user, view, missing, signal, accept);
  }
  if (signal.aborted || version !== generation) return;
  schedule();
  const pending = missing.filter((photo) => !tiles.has(photo.id));
  if (pending.length === 0) return;
  if (view === 'browse') {
    await new Promise((resolve) => setTimeout(resolve, 400));
    if (signal.aborted || version !== generation) return;
  }
  const restored = tiles.size;
  await sharpenStrip(
    pending,
    signal,
    (id, tile) => {
      accept(id, tile);
      schedule();
    },
    view === 'saver' ? 4 : 3,
    view,
  );
  if (user && !signal.aborted && version === generation && tiles.size > restored) {
    await writeRingCache(user, view, items, tiles, signal);
  }
}
