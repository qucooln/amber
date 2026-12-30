import { clearRingCache, readRingCache, writeRingCache } from '#lib/n5/lens/ring-cache.ts';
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
  const result = new Map<string, HTMLCanvasElement>();
  const save = (id: string, tile: HTMLCanvasElement) => result.set(id, tile);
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
  expect(crop.getContext('2d')!.getImageData(12, 12, 1, 1).data[2]).toBeGreaterThan(240);
  expect(result.get('0')!.getContext('2d')!.getImageData(12, 12, 1, 1).data[0]).toBeGreaterThan(240);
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

it('caps atlas size and evicts the oldest view when capacity is reached', async () => {
  const ids = Array.from({ length: 4097 }, (_, i) => ({ id: String(i), thumbhash: 'hash-' + i }));
  const found = vi.fn();
  await writeRingCache('a', 'saver', ids, new Map(ids.map(({ id }) => [id, red])), signal);
  await readRingCache('a', 'saver', ids.slice(-2), signal, found);
  expect(found).toHaveBeenCalledOnce();
  expect(found).toHaveBeenCalledWith('4095', expect.any(HTMLCanvasElement));
  for (const user of ['b', 'c', 'd', 'e']) {
    await writeRingCache(user, 'saver', items.slice(0, 1), tiles, signal);
  }
  await readRingCache('a', 'saver', [ids[0]], signal, found);
  expect(found).toHaveBeenCalledOnce();
  await readRingCache('e', 'saver', [ids[0]], signal, found);
  expect(found).toHaveBeenCalledTimes(2);
});
