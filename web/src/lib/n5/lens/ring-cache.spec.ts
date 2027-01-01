import { authManager } from '#lib/managers/auth-manager.svelte.ts';
import { clearRingCache, drawRingTile, readRingCache, writeRingCache, type RingTile } from '#lib/n5/lens/ring-cache.ts';
import { fillRingTiles } from '#lib/n5/lens/thumbs.ts';
import { test } from '#test/unit/fixtures.ts';
import { afterEach, expect, it, vi } from 'vitest';

const tile = (color: string) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
};
const items = Array.from({ length: 70 }, (_, i) => ({ id: String(i), thumbhash: 'hash-' + i }));
const signal = new AbortController().signal;
const red = tile('red');
const blue = tile('blue');
const tiles = new Map(items.map(({ id }) => [id, id === '64' ? blue : red]));

afterEach(async () => {
  vi.restoreAllMocks();
  await clearRingCache();
});

it('reuses only the current hashes and keeps independent user and view atlases', async () => {
  await writeRingCache('a', 'browse', [...items, { id: 'missing', thumbhash: 'hash' }], tiles, signal);
  await writeRingCache('b', 'browse', [items[0]], tiles, signal);
  const result = new Map<string, RingTile>();
  const save = (id: string, tile: RingTile) => result.set(id, tile);
  await readRingCache('a', 'saver', items, signal, save);
  await readRingCache('b', 'browse', [items[1]], signal, save);
  expect(result.size).toBe(0);
  await readRingCache(
    'a',
    'browse',
    [
      items[64],
      items[64],
      items[0],
      { id: '1', thumbhash: 'changed' },
      { id: '2', thumbhash: null },
      { id: 'missing', thumbhash: 'hash' },
    ],
    signal,
    save,
  );
  expect([...result.keys()]).toEqual(['0', '64']);
  const crop = result.get('64')!;
  expect([crop.width, crop.height]).toEqual([48, 48]);
  const pixel = (item: RingTile) => {
    const ctx = tile('transparent').getContext('2d')!;
    drawRingTile(ctx, item, 0, 0, 48, 48, 0, 0, 48, 48);
    return ctx.getImageData(12, 12, 1, 1).data;
  };
  expect(pixel(crop)[2]).toBeGreaterThan(240);
  expect(pixel(result.get('0')!)[0]).toBeGreaterThan(240);
  await writeRingCache('a', 'browse', [items[64], items[0]], result, signal);
  result.clear();
  await readRingCache('a', 'browse', items, signal, save);
  expect(pixel(result.get('64')!)[2]).toBeGreaterThan(240);
  expect(pixel(result.get('0')!)[0]).toBeGreaterThan(240);
});

it('replaces an atlas, skips aborted work, and fences in-flight writes on logout', async () => {
  await writeRingCache('a', 'saver', items, tiles, signal);
  await writeRingCache('a', 'saver', items.slice(0, 2), tiles, signal);
  const controller = new AbortController();
  const stop = vi.fn(() => controller.abort());
  await readRingCache('a', 'saver', items, controller.signal, stop);
  await writeRingCache('a', 'saver', items, tiles, controller.signal);
  expect(stop).toHaveBeenCalledOnce();
  const found = vi.fn();
  await readRingCache('a', 'saver', items, signal, found);
  expect(found).toHaveBeenCalledTimes(2);
  const write = writeRingCache('a', 'saver', items, tiles, signal);
  await clearRingCache();
  await write;
  await readRingCache('a', 'saver', items, signal, found);
  expect(found).toHaveBeenCalledTimes(2);
});

it('treats unavailable storage as a cache miss', async () => {
  vi.spyOn(indexedDB, 'open').mockImplementation(() => {
    throw new DOMException('Unavailable');
  });
  const found = vi.fn();
  await writeRingCache('a', 'saver', items, tiles, signal);
  await readRingCache('a', 'saver', items, signal, found);
  await clearRingCache();
  expect(found).not.toHaveBeenCalled();
});

test('repairs only empty slots and keeps black and partially transparent photos', async ({ data }) => {
  await authManager.load();
  const photos = items.slice(0, 66);
  const broken = new Map(tiles);
  const empty = tile('transparent');
  const sparse = tile('transparent');
  const ctx = sparse.getContext('2d')!;
  ctx.fillStyle = 'black';
  ctx.fillRect(0, 0, 10, 10);
  broken.set('0', tile('black'));
  broken.set('1', empty);
  broken.set('63', empty);
  broken.set('64', sparse);
  await writeRingCache(data.user.id, 'saver', photos, broken, signal);
  const found = new Map<string, RingTile>();
  const image = red.toDataURL();
  const src = vi.spyOn(HTMLImageElement.prototype, 'src', 'set').mockImplementation(function (this: HTMLImageElement) {
    this.setAttribute('src', image);
  });
  await fillRingTiles('saver', photos, found, signal, vi.fn());
  expect(src.mock.calls).toEqual([[expect.stringContaining('/1/')], [expect.stringContaining('/63/')]]);
  expect(found.size).toBe(photos.length);
  found.clear();
  const sheets = new Set<HTMLCanvasElement>();
  await readRingCache(data.user.id, 'saver', photos, signal, (id, crop) => {
    found.set(id, crop);
    sheets.add(crop.sheet);
  });
  expect(sheets.size).toBe(1);
  expect([...found.keys()]).toEqual(photos.map(({ id }) => id));
});

it('retains only the current screensaver batch when disk caching is unavailable', async () => {
  vi.spyOn(indexedDB, 'open').mockImplementation(() => {
    throw new DOMException('Unavailable');
  });
  const image = red.toDataURL();
  const src = vi.spyOn(HTMLImageElement.prototype, 'src', 'set').mockImplementation(function (this: HTMLImageElement) {
    this.setAttribute('src', image);
  });
  const session = new Map<string, RingTile>();
  for (let i = 0; i < 6; i++) {
    const controller = new AbortController();
    const batch = items.slice(i, i + 64);
    const loaded = new Map<string, RingTile>();
    await fillRingTiles('saver', batch, loaded, controller.signal, vi.fn(), session);
    expect(src).toHaveBeenCalledTimes(64 + i);
    expect(session.size).toBe(64);
    expect(new Set([...session.values()].map((tile) => ('sheet' in tile ? tile.sheet : tile))).size).toBe(1);
    expect(new Set(loaded.keys())).toEqual(new Set(batch.map(({ id }) => id)));
    controller.abort();
  }
  await fillRingTiles('saver', [{ ...items[6], thumbhash: 'changed' }, items[0]], new Map(), signal, vi.fn(), session);
  expect(src).toHaveBeenCalledTimes(71);
  expect(session.size).toBe(2);
});

it('caps atlas size and evicts the oldest view when capacity is reached', async () => {
  const ids = Array.from({ length: 4097 }, (_, i) => ({ id: String(i), thumbhash: 'hash-' + i }));
  const found = vi.fn();
  await writeRingCache('a', 'saver', ids, new Map(ids.map(({ id }) => [id, red])), signal);
  await readRingCache('a', 'saver', ids.slice(-2), signal, found);
  expect(found).toHaveBeenCalledOnce();
  expect(found).toHaveBeenCalledWith('4095', expect.objectContaining({ width: 48, height: 48 }));
  for (const user of ['b', 'c', 'd', 'e']) {
    await writeRingCache(user, 'saver', items.slice(0, 1), tiles, signal);
  }
  await readRingCache('a', 'saver', [ids[0]], signal, found);
  expect(found).toHaveBeenCalledOnce();
  await readRingCache('e', 'saver', [ids[0]], signal, found);
  expect(found).toHaveBeenCalledTimes(2);
});
