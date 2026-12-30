import { lensesOf } from 'src/n5/library/library-lenses.js';

describe('lensesOf', () => {
  it('counts each lens, all along and quarter by quarter over the last ten years', () => {
    const lenses = lensesOf(
      {
        kinds: [
          { kind: 'photo', quarter: 39, count: 5 },
          { kind: 'photo', quarter: -3, count: 2 },
          { kind: 'video', quarter: 0, count: 1 },
        ],
        cameras: [
          { type: 'IMAGE', make: 'FUJIFILM', model: 'X-T50', camera: null, djiName: false, quarter: 39, count: 4 },
          { type: 'IMAGE', make: null, model: null, camera: null, djiName: false, quarter: 39, count: 9 },
        ],
        places: [{ place: '合肥市', quarter: 38, count: 3 }],
        months: [
          { year: 2024, month: 3, count: 4 },
          { year: 2026, month: 12, count: 2 },
          { year: 1, month: 1, count: 9 },
        ],
      },
      2017,
    );
    expect(lenses.from).toBe(2017);
    expect(lenses.total.count).toBe(8);
    expect(lenses.total.spark).toHaveLength(40);
    expect(lenses.total.spark[39]).toBe(5);
    expect(lenses.total.spark[0]).toBe(1);
    expect(lenses.types).toEqual([
      { key: 'photo', count: 7, spark: expect.any(Array) },
      { key: 'video', count: 1, spark: expect.any(Array) },
    ]);
    // a photo with no camera has no lens of its own
    expect(lenses.cameras.map(({ label, count }) => [label, count])).toEqual([['X-T50', 4]]);
    expect(lenses.places[0]).toMatchObject({ label: '合肥市', count: 3 });
    expect(lenses.places[0].spark[38]).toBe(3);
    // the years, the newest first, month by month; none before 1900 (a camera whose clock was never set)
    expect(lenses.years.map(({ year, count }) => [year, count])).toEqual([
      [2026, 2],
      [2024, 4],
    ]);
    expect(lenses.years[1].spark[2]).toBe(4);
  });

  it('counts the albums, the most recently filled first, and the marks', () => {
    const lenses = lensesOf(
      {
        kinds: [],
        cameras: [],
        places: [],
        albums: [
          { id: 'old', name: '旅行', thumb: 'thumb-old', quarter: 10, count: 5 },
          { id: 'new', name: '要冲印的', quarter: 39, count: 2 },
          { id: 'old', name: '旅行', thumb: 'thumb-old', quarter: 12, count: 1 },
        ],
        marks: [
          { cull: 'pick', fav: true, rating: 5, quarter: 39, count: 2 },
          { cull: null, fav: false, rating: 4, quarter: 30, count: 3 },
          { cull: 'reject', fav: false, rating: null, quarter: 30, count: 1 },
        ],
      },
      2017,
    );
    expect(lenses.albums.map(({ id, thumb, count }) => [id, thumb, count])).toEqual([
      ['new', null, 2],
      ['old', 'thumb-old', 6],
    ]);
    expect(Object.fromEntries(lenses.marks.map(({ key, count }) => [key, count]))).toEqual({
      pick: 2,
      reject: 1,
      none: 3,
      r5: 2,
      r4: 5,
      fav: 2,
    });
  });
});
