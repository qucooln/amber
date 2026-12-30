import { describe, expect, it } from 'vitest';
import {
  emptyScope,
  needsSaverPreview,
  playOrder,
  playWindow,
  readScope,
  ringSample,
  selectedItems,
  type SaverPhoto,
} from './saver-types.ts';

describe('screensaver image quality', () => {
  const landscape = { width: 4000, height: 3000 };
  it('uses the short edge of the image after cover cropping', () => {
    expect(needsSaverPreview(landscape, 320, 250, 1)).toBe(false);
    expect(needsSaverPreview(landscape, 340, 200, 1)).toBe(true);
    expect(needsSaverPreview(landscape, 800, 200, 1)).toBe(true);
    expect(needsSaverPreview({ width: 3000, height: 4000 }, 320, 200, 1)).toBe(true);
  });
  it('accounts for high density displays without upgrading small tiles', () => {
    expect(needsSaverPreview(landscape, 300, 210, 1)).toBe(false);
    expect(needsSaverPreview(landscape, 300, 210, 2)).toBe(true);
    expect(needsSaverPreview(landscape, 120, 80, 2)).toBe(false);
  });
  it('uses the longer display side if the library has no dimensions', () => {
    expect(needsSaverPreview({ width: 1, height: 1 }, 800, 180, 1)).toBe(true);
  });
});

const photo = (i: number): SaverPhoto => ({
  id: String(i),
  year: 2020 + (i % 5),
  date: String(2020 + (i % 5)) + '-06-01',
  time: '18:00',
  city: '',
  country: '',
  albums: i % 3 === 0 ? ['a', 'b'] : ['b'],
  fav: i % 2 === 0,
  src: '',
  preview: '',
  width: 600,
  height: 400,
  thumbhash: null,
});

describe('screensaver selection', () => {
  const items = Array.from({ length: 20 }, (_, i) => photo(i));
  it('retains a spread of ring tiles across shuffled play orders and keeps the current wall', () => {
    const library = Array.from({ length: 5000 }, (_, i) => photo(i));
    const sample = ringSample(library);
    expect(sample).toHaveLength(800);
    for (const queue of [library, library.toReversed()]) {
      const { wall, rings } = playWindow(queue, 0, sample);
      const visible = new Set(rings);
      expect(sample.every((item) => visible.has(item))).toBe(true);
      expect(wall.every((item) => visible.has(item))).toBe(true);
    }
    expect(Number(sample[159].id) - Number(sample[0].id)).toBeGreaterThan(4900);
  });
  it('supports media filters, including old selections without a media type', () => {
    const mixed = [photo(0), { ...photo(1), video: false }, { ...photo(2), video: true }, { ...photo(3), video: true }];
    const saved = (media?: string) => readScope(JSON.stringify({ ...emptyScope(), media }));
    expect(selectedItems(mixed, saved())).toEqual(mixed);
    expect(selectedItems(mixed, saved('photo'))).toEqual(mixed.slice(0, 2));
    expect(selectedItems(mixed, saved('video'))).toEqual(mixed.slice(2));
    expect(selectedItems(mixed, { ...saved('video'), favorites: true, albums: ['b'] })).toEqual([mixed[2]]);
    expect(selectedItems(mixed, { ...saved('photo'), manual: true, ids: ['1', '3'] })).toEqual([mixed[1]]);
    expect(() => saved('audio')).toThrow();
  });
  it('unions overlapping albums, then intersects dates, favorites and per-photo exceptions', () => {
    const scope = {
      ...emptyScope(),
      albums: ['a', 'b'],
      favorites: true,
      from: '2022-06-01',
      to: '2023-06-01',
      ids: ['2'],
    };
    expect(selectedItems(items, readScope(JSON.stringify(scope))).map((item) => item.id)).toEqual(['8', '12', '18']);
    expect(selectedItems(items, { ...scope, manual: true })).toEqual([items[2]]);
  });
  it('does not replace missing or empty saved ranges with the whole library', () => {
    expect(selectedItems(items, { ...emptyScope(), albums: ['removed'] })).toEqual([]);
    expect(selectedItems(items, { ...emptyScope(), manual: true })).toEqual([]);
    expect(() => readScope('{"albums":1}')).toThrow();
    expect(readScope(null)).toEqual(emptyScope());
  });
  it('keeps the current photo in both layouts without loading the entire queue into the views', () => {
    const large = Array.from({ length: 10_001 }, (_, i) => photo(i));
    const queue = playOrder(large);
    expect(new Set(queue).size).toBe(large.length);
    for (const index of [0, 71, 800, queue.length - 1]) {
      const { wall, rings } = playWindow(queue, index);
      expect(new Set(wall).size).toBe(72);
      expect(wall).toContain(queue[index]);
      expect(rings).toContain(queue[index]);
      expect(rings.length).toBeLessThanOrEqual(1800);
      expect(new Set(rings.map((item) => item.year)).size).toBe(5);
    }
  });
});
