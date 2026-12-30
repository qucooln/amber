import { frameAt, makeFilm, parts, wrap } from './film.ts';
import { ringLayout } from './ring-layout.ts';
import type { LensYear } from './year-layout.ts';

const layout = ringLayout([{ year: 2022, days: [0, 4, 0] }], 820, 770, undefined, 1);
const rep = (id: string, date = '2022-01-01') => ({ id, thumbhash: null, from: date, to: date });
const year: LensYear = {
  year: 2022,
  count: 4,
  reps: [rep('a'), rep('d', '2022-12-31')],
  more: [rep('a'), rep('b'), rep('c')].map(({ id, from }) => ({ id, thumbhash: null, at: from })),
};
describe('desktop rings', () => {
  it.each([true, false])(
    'keeps each thumbnail once and fills the entire year even for sparse months (calendar %s)',
    (calendar) => {
      const [rows] = makeFilm(layout, [year], calendar).frames;
      expect(rows.map((p) => p.id)).toEqual(['a', 'b', 'c', 'd']);
      expect(rows.map((p) => p.slot)).toEqual([0, 0, 0, 1]);
      expect(rows[0].left).toEqual(0);
      expect(rows.at(-1)?.right).toEqual(1);
      for (const [i, row] of rows.entries()) {
        expect(row.right).toBeGreaterThan(row.left);
        if (i > 0) expect(row.left).toEqual(rows[i - 1].right);
        expect(frameAt(rows, row.tau)).toBe(row);
      }
    },
  );
  it('uses month boundaries in calendar mode, even for a burst of identical timestamps', () => {
    const rows = [rep('a'), rep('b'), rep('c', '2022-02-26'), rep('d', '2022-12-20')];
    const calendar = makeFilm(layout, [{ year: 2022, reps: rows, count: rows.length }], true);
    expect(calendar.frames[0][0].right).toBeCloseTo(1 / 24);
    expect(calendar.frames[0][1].right).toBeCloseTo(1 / 12);
    expect(calendar.ticks[0]).toHaveLength(12);
    const fill = makeFilm(layout, [year], false);
    expect(fill.ticks[0].map(({ month }) => month)).toEqual([0, 11]);
    expect(fill.ticks[0][0].middle).toBeCloseTo(3 / 8);
  });
  it('keeps the two sides of the rotating seam selectable in both directions', () => {
    const [rows] = makeFilm(layout, [year], false).frames;
    for (const phase of [-0.07, 0.2]) {
      let count = 0,
        coverage = 0;
      for (const row of rows) {
        parts(row, phase, (u, length) => {
          expect(frameAt(rows, wrap(u - phase))).toBe(row);
          coverage += length;
          count++;
        });
      }
      expect(coverage).toBeCloseTo(1);
      expect(count).toEqual(rows.length + 1);
    }
  });
  it('draws a single photo around a sparse year and never invents an asset', () => {
    const [rows] = makeFilm(layout, [{ year: 2022, count: 1, reps: [rep('only')] }], false).frames;
    expect(frameAt(rows, 0.99)?.id).toBe('only');
    expect(frameAt(makeFilm(layout, [], false).frames[0], 0.5)).toBeUndefined();
  });
});
