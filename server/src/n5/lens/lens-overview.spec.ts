import { LensRow, lensOverview, pickMore, pickReps } from 'src/n5/lens/lens-overview.js';

// 200, 80, 40 as a thumbhash (8×8 of one colour), which averages to 198, 80, 38
const RED = Buffer.from('GusCBwBImT6IeHeId0d3iHiPo4UHaI8H', 'base64');

const row = (id: string, at: string, extra: Partial<LensRow> = {}): LensRow => ({
  id,
  thumbhash: RED,
  favorite: false,
  rating: 0,
  at,
  ...extra,
});

// n photos a day from `start` (a date), one an hour
const photos = (prefix: string, start: string, n: number) =>
  Array.from({ length: n }, (_, i) => row(`${prefix}${i}`, `${start}T${String(i % 24).padStart(2, '0')}:00:00.000`));

describe('pickReps', () => {
  it('keeps every photo of a year that fits in its slots, each standing for itself', () => {
    const rows = photos('a', '2024-03-01', 5);
    const reps = pickReps(rows, 21);
    expect(reps.map((rep) => rep.id)).toEqual(['a0', 'a1', 'a2', 'a3', 'a4']);
    expect(reps[2]).toMatchObject({ from: rows[2].at, to: rows[2].at });
  });

  it('gives every month a slot at least and the rest by how many photos each has', () => {
    // March 2, June 98: 100 photos for 10 slots
    const rows = [...photos('m', '2024-03-01', 2), ...photos('j', '2024-06-01', 98)];
    const reps = pickReps(rows, 10);
    expect(reps).toHaveLength(10);
    expect(reps.filter((rep) => rep.id.startsWith('m'))).toHaveLength(1);
    expect(reps.filter((rep) => rep.id.startsWith('j'))).toHaveLength(9);
  });

  it('covers the year with the slots, in time order, each standing for a run of photos', () => {
    const rows = photos('j', '2024-06-01', 24);
    const reps = pickReps(rows, 4);
    expect(reps.map(({ from, to }) => [from, to])).toEqual([
      [rows[0].at, rows[5].at],
      [rows[6].at, rows[11].at],
      [rows[12].at, rows[17].at],
      [rows[18].at, rows[23].at],
    ]);
  });

  it('shows a favourite first, then the best rated, then the earliest', () => {
    const rows = photos('j', '2024-06-01', 6);
    rows[3].rating = 4;
    expect(pickReps(rows, 1)[0].id).toBe('j3');
    rows[4].favorite = true;
    expect(pickReps(rows, 1)[0].id).toBe('j4');
    expect(pickReps(photos('k', '2024-06-01', 6), 1)[0].id).toBe('k0');
  });

  it('hands the thumbhash on as base64', () => {
    expect(pickReps(photos('a', '2024-03-01', 1), 21)[0].thumbhash).toBe(RED.toString('base64'));
  });
});

describe('pickMore', () => {
  // a year: a photo on the 10th of every month, and a week away in July with 40 a day
  const year = [
    ...Array.from({ length: 12 }, (_, m) => row(`m${m}`, `2024-${String(m + 1).padStart(2, '0')}-10T09:00:00.000`)),
    ...Array.from({ length: 7 }, (_, d) => photos(`j${d}-`, `2024-07-${String(20 + d)}`, 40)).flat(),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const reps = pickReps(year, 21);

  it('gives one photo from each stretch of the year that has photos, in time order, none the slots show', () => {
    const more = pickMore(year, 366, reps);
    const shown = new Set(reps.map((rep) => rep.id));
    expect(more.some((photo) => shown.has(photo.id))).toBe(false);
    expect(more.map((photo) => photo.at)).toEqual(more.map((photo) => photo.at).toSorted());
    // a stretch a day: the twelve 10ths (less the ones a slot shows) and the seven July days
    const days = new Set(more.map((photo) => photo.at.slice(0, 10)));
    expect(days.size).toBe(more.length);
    for (let d = 20; d <= 26; d++) {
      expect(days.has(`2024-07-${d}`)).toBe(true);
    }
    expect(more.length).toBeLessThanOrEqual(19);
  });

  it('shows the favourite of a stretch, else the best rated, else the earliest', () => {
    const day = [
      row('a', '2024-03-01T08:00:00.000'),
      row('b', '2024-03-01T09:00:00.000', { rating: 4 }),
      row('c', '2024-03-01T10:00:00.000', { favorite: true }),
    ];
    expect(pickMore(day, 366, []).map((photo) => photo.id)).toEqual(['c']);
    expect(pickMore(day.slice(0, 2), 366, []).map((photo) => photo.id)).toEqual(['b']);
    expect(pickMore(day.slice(0, 1), 366, []).map((photo) => photo.id)).toEqual(['a']);
  });

  it('gives each its own time, to the minute, and its thumbhash as base64', () => {
    const [first] = pickMore(year, 366, reps);
    expect(first.at).toMatch(/^2024-\d\d-\d\dT\d\d:\d\d$/);
    expect(first.thumbhash).toBe(RED.toString('base64'));
  });

  it('gives none for a year its slots show whole', () => {
    const small = photos('s', '2024-03-01', 15);
    expect(pickMore(small, 366, pickReps(small, 21))).toEqual([]);
  });
});

describe('lensOverview', () => {
  const rows = [...photos('a', '2023-01-01', 2), ...photos('b', '2024-12-31', 3)];

  it('gives the years newest first, with their photos counted', () => {
    const { years } = lensOverview(rows, 21);
    expect(years.map(({ year, count }) => [year, count])).toEqual([
      [2024, 3],
      [2023, 2],
    ]);
  });

  it('gives the rings oldest first: each day with photos, how many, and their average colour', () => {
    const { rings } = lensOverview(rows, 21);
    expect(rings.map((ring) => ring.year)).toEqual([2023, 2024]);
    const red = (198 << 16) | (80 << 8) | 38;
    expect(rings[0].days).toEqual([0, 2, red]);
    // 31 December of a leap year is its 366th day
    expect(rings[1].days).toEqual([365, 3, red]);
  });

  it('leaves out the photos dated before 1900 (a broken date: year 1 would be a ring next to the real ones)', () => {
    const { years, rings } = lensOverview([row('old', '0001-01-01T00:00:00.000'), ...rows], 21);
    expect(years.map(({ year }) => year)).toEqual([2024, 2023]);
    expect(rings.map(({ year }) => year)).toEqual([2023, 2024]);
  });

  it("gives a year's ring its further photos only when asked for", () => {
    const busy = [...photos('c', '2022-06-01', 24), ...photos('d', '2022-06-02', 24), ...photos('e', '2022-09-01', 24)];
    expect(lensOverview(busy, 21).years[0]).not.toHaveProperty('more');
    const [year] = lensOverview(busy, 21, 365).years;
    expect(year.more?.map((photo) => photo.at.slice(0, 10))).toEqual(['2022-06-01', '2022-06-02', '2022-09-01']);
  });

  it('leaves the colour out (-1) of a day whose photos have no thumbhash', () => {
    const { rings } = lensOverview([row('x', '2024-02-01T10:00:00.000', { thumbhash: null })], 21);
    expect(rings[0].days).toEqual([31, 1, -1]);
  });
});
