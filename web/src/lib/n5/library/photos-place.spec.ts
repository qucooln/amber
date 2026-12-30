import { itemAt, placeTitle } from './photos-place.ts';

describe('itemAt', () => {
  const items = [{ top: 100 }, { top: 300 }, { top: 700 }];
  const top = (item: { top: number }) => item.top;

  it('finds the item a line runs through', () => {
    expect(itemAt(items, 100, top)).toBe(items[0]);
    expect(itemAt(items, 299, top)).toBe(items[0]);
    expect(itemAt(items, 300, top)).toBe(items[1]);
    expect(itemAt(items, 5000, top)).toBe(items[2]);
  });

  it('gives the first above them all, nothing without items', () => {
    expect(itemAt(items, 0, top)).toBe(items[0]);
    expect(itemAt([], 0, top)).toBeUndefined();
  });
});

describe('placeTitle', () => {
  it('names the month, the year and the rings', () => {
    expect(placeTitle({ level: 'all', year: 2025, month: 12, count: 3 }, 'zh-CN')).toBe('2025年12月');
    expect(placeTitle({ level: 'month', year: 2022, month: 9, count: 3 }, 'en')).toBe('September 2022');
    expect(placeTitle({ level: 'year', year: 2025, count: 3 }, 'zh-CN')).toBe('2025年');
    expect(placeTitle({ level: 'rings', from: 2011, to: 2026, count: 3 })).toBe('2011 — 2026');
    expect(placeTitle({ level: 'rings', from: 2026, to: 2026, count: 3 })).toBe('2026');
  });
});
