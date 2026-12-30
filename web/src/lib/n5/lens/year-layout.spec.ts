import { YEAR_HEAD, localIso, slotOf, yearLayout, type LensRep } from './year-layout.ts';

const rep = (id: string, from: string, to = from): LensRep => ({ id, thumbhash: null, from, to });
// a rep a month, its run the whole month
const monthly = (year: number) =>
  Array.from({ length: 12 }, (_, m) => {
    const mm = String(m + 1).padStart(2, '0');
    return rep(`${year}-${mm}`, `${year}-${mm}-01T00:00:00.000`, `${year}-${mm}-28T23:00:00.000`);
  });

describe('yearLayout', () => {
  const layout = yearLayout(
    [
      { year: 2025, count: 400, reps: monthly(2025) },
      { year: 2024, count: 3, reps: monthly(2024).slice(0, 3) },
    ],
    430,
  );

  it('gives a phone seven columns of squares', () => {
    expect(layout.bands[0].size).toBe(Math.floor((430 - 32 + 2) / 7) - 2);
  });

  it('fills a column of three before the next, in time order', () => {
    const { rects, size, top } = layout.bands[0];
    const step = size + 2;
    expect(rects[0]).toEqual({ x: 16, y: top, w: size, h: size });
    expect(rects[2]).toEqual({ x: 16, y: top + 2 * step, w: size, h: size });
    expect(rects[3]).toEqual({ x: 16 + step, y: top, w: size, h: size });
  });

  it('puts each year under the one before it, its title above its photos', () => {
    const [first, second] = layout.bands;
    expect(first.head).toBe(0);
    expect(first.top).toBe(YEAR_HEAD);
    expect(second.head).toBe(first.bottom);
    expect(layout.height).toBe(second.bottom);
  });

  it('marks the months under the photos where their photos are', () => {
    const { ticks, rects } = layout.bands[0];
    // April's run starts with the fourth photo
    expect(ticks[3].x).toBeCloseTo(rects[3].x);
    expect(ticks.map((tick) => tick.month)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });
});

describe('slotOf', () => {
  const reps = [
    rep('a', '2024-01-01T00:00:00.000', '2024-01-31T00:00:00.000'),
    rep('b', '2024-03-01T00:00:00.000', '2024-03-31T00:00:00.000'),
  ];

  it('finds the slot whose run holds a photo', () => {
    expect(slotOf(reps, '2024-01-15T10:00:00.000')).toBe(0);
    expect(slotOf(reps, '2024-03-31T00:00:00.000')).toBe(1);
  });

  it('takes the next slot for a photo between two runs, the last after them', () => {
    expect(slotOf(reps, '2024-02-10T00:00:00.000')).toBe(1);
    expect(slotOf(reps, '2024-12-10T00:00:00.000')).toBe(1);
  });
});

describe('localIso', () => {
  it("writes a timeline photo's local time as the server does", () => {
    expect(localIso({ year: 2024, month: 3, day: 5, hour: 7, minute: 8, second: 9, millisecond: 12 })).toBe(
      '2024-03-05T07:08:09.012',
    );
  });
});
