type View = 'saver' | 'browse';
type Item = { id: string; thumbhash: string | null };
type Entry = [id: string, hash: string];
type Atlas = { user: string; view: View; entries: Entry[]; image: Blob; written: number };
type AtlasTile = { sheet: HTMLCanvasElement; x: number; y: number; width: number; height: number };
export type RingTile = HTMLCanvasElement | AtlasTile;

const storeName = 'atlases';
const side = 48;
const columns = 64;
const maxItems = columns * columns;
const maxAtlases = 4;
let epoch = 0;

function access<T>(
  mode: 'readonly' | 'readwrite',
  signal: AbortSignal | undefined,
  work: (store: IDBObjectStore) => IDBRequest<T>,
) {
  const version = epoch;
  return new Promise<T | undefined>((resolve) => {
    if (signal?.aborted) return resolve(undefined);
    const open = indexedDB.open('amber-ring-cache', 1);
    let tx: IDBTransaction | undefined;
    let done = false;
    const finish = (result?: T) => {
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      resolve(result);
    };
    const stop = () => {
      finish();
      try {
        tx?.abort();
      } catch {
        return;
      }
    };
    const timer = setTimeout(stop, mode === 'readonly' ? 250 : 1500);
    signal?.addEventListener('abort', stop, { once: true });
    open.addEventListener('upgradeneeded', () => {
      open.result.createObjectStore(storeName).createIndex('written', 'written');
    });
    open.addEventListener('blocked', stop);
    open.addEventListener('error', stop);
    open.addEventListener('success', () => {
      const db = open.result;
      try {
        if (done || version !== epoch) return finish();
        tx = db.transaction(storeName, mode);
        const request = work(tx.objectStore(storeName));
        tx.addEventListener('complete', () => finish(request.result));
        tx.addEventListener('abort', () => finish());
      } catch {
        stop();
      } finally {
        db.close();
      }
    });
  }).catch(() => undefined);
}

function canvas(width = side, height = side) {
  const tile = document.createElement('canvas');
  tile.width = width;
  tile.height = height;
  return tile;
}

const x = (index: number) => (index % columns) * side;
const y = (index: number) => Math.floor(index / columns) * side;
const width = (count: number) => Math.min(count, columns) * side;
const height = (count: number) => Math.ceil(count / columns) * side;

export function ringSheet(count: number) {
  const sheet = canvas(width(count), height(count));
  const ctx = sheet.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  let next = 0;
  return (tile: RingTile): AtlasTile => {
    const left = x(next);
    const top = y(next++);
    drawRingTile(ctx, tile, 0, 0, tile.width, tile.height, left, top, side, side);
    return { sheet, x: left, y: top, width: side, height: side };
  };
}

export function drawRingTile(
  ctx: CanvasRenderingContext2D,
  tile: RingTile | HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
) {
  if ('sheet' in tile) ctx.drawImage(tile.sheet, tile.x + sx, tile.y + sy, sw, sh, dx, dy, dw, dh);
  else ctx.drawImage(tile, sx, sy, sw, sh, dx, dy, dw, dh);
}

function hasPixels(strip: ImageData, left: number) {
  const { data, width } = strip;
  for (let row = 0; row < side; row++) {
    const start = 4 * (row * width + left) + 3;
    for (let i = start; i < start + 4 * side; i += 4) {
      if (data[i] > 0) return true;
    }
  }
  return false;
}

async function decode(image: Blob) {
  let expired = false;
  const bitmap = createImageBitmap(image).then((tile) => {
    if (expired) return tile.close();
    return tile;
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, 350);
  });
  try {
    return await Promise.race([bitmap, timeout]);
  } finally {
    expired = true;
    clearTimeout(timer);
  }
}

export async function readRingCache(
  user: string,
  view: View,
  items: Item[],
  signal: AbortSignal,
  onTile: (id: string, tile: AtlasTile) => void,
): Promise<void> {
  if (!user || items.length === 0 || signal.aborted) return;
  const version = epoch;
  const atlas = await access<Atlas>('readonly', signal, (store) => store.get([user, view]));
  if (!atlas || signal.aborted || version !== epoch || atlas.user !== user || atlas.view !== view) return;
  if (
    !Array.isArray(atlas.entries) ||
    atlas.entries.length === 0 ||
    atlas.entries.length > maxItems ||
    !(atlas.image instanceof Blob)
  )
    return;
  const wanted = new Map(items.map(({ id, thumbhash }) => [id, thumbhash]));
  const matches = atlas.entries.flatMap<{ id: string; i: number }>((entry, i) => {
    if (!Array.isArray(entry)) return [];
    const [id, hash] = entry;
    if (!hash || wanted.get(id) !== hash) return [];
    wanted.delete(id);
    return { id, i };
  });
  if (matches.length === 0) return;
  const bitmap = await decode(atlas.image).catch(() => undefined);
  if (!bitmap) return;
  try {
    if (signal.aborted || version !== epoch) return;
    if (bitmap.width !== width(atlas.entries.length) || bitmap.height !== height(atlas.entries.length)) return;
    const sheet = canvas(bitmap.width, bitmap.height);
    const ctx = sheet.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(bitmap, 0, 0);
    let strip: ImageData | undefined;
    let top = -1;
    for (const { id, i } of matches) {
      if (signal.aborted || version !== epoch) break;
      if (!strip || top !== y(i)) {
        top = y(i);
        strip = ctx.getImageData(0, top, sheet.width, side);
      }
      const left = x(i);
      if (hasPixels(strip, left)) onTile(id, { sheet, x: left, y: top, width: side, height: side });
    }
  } catch {
    return;
  } finally {
    bitmap.close();
  }
}

export async function writeRingCache(
  user: string,
  view: View,
  items: Item[],
  tiles: ReadonlyMap<string, RingTile>,
  signal: AbortSignal,
): Promise<void> {
  if (!user || signal.aborted || tiles.size === 0) return;
  const version = epoch;
  const selected = new Map<string, string>();
  for (const { id, thumbhash } of items) {
    const tile = tiles.get(id);
    if (thumbhash && tile?.width && tile.height) selected.set(id, thumbhash);
    if (selected.size === maxItems) break;
  }
  if (selected.size === 0) return;
  const entries = [...selected];
  const sheet = canvas(width(entries.length), height(entries.length));
  try {
    const ctx = sheet.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    for (const [i, [id]] of entries.entries()) {
      const tile = tiles.get(id)!;
      drawRingTile(ctx, tile, 0, 0, tile.width, tile.height, x(i), y(i), side, side);
    }
    const image = await new Promise<Blob | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), 1500);
      sheet.toBlob((blob) => {
        clearTimeout(timer);
        resolve(blob);
      }, 'image/png');
    });
    if (!image || signal.aborted || version !== epoch) return;
    const atlas: Atlas = { user, view, entries, image, written: Date.now() };
    await access('readwrite', signal, (store) => {
      const request = store.put(atlas, [user, view]);
      const keys = store.index('written').getAllKeys();
      keys.addEventListener('success', () => {
        for (const key of keys.result.slice(0, -maxAtlases)) store.delete(key);
      });
      return request;
    });
  } catch {
    return;
  } finally {
    sheet.width = 0;
  }
}

export async function clearRingCache(): Promise<void> {
  epoch++;
  await access('readwrite', undefined, (store) => store.clear());
}
