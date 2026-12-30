import { thumbHashToAverageRGBA } from 'thumbhash';

// n5: the year and ring levels of the new photos page (web lib/n5/lens). A year shows a few photos in a fixed number of
// slots (3 rows × 7 on a phone); a ring is a year of days, each a dot coloured by its photos (their thumbhashes'
// average, no model). The rules are the design's, with months for its events.

// a photo or video of the timeline: `at` is its local time, ISO without a zone (as the timeline buckets read it)
export type LensRow = { id: string; thumbhash: Buffer | null; favorite: boolean; rating: number; at: string };
// a slot of a year: the photo shown, and the run of photos it stands for (its first and last local time)
export type LensRep = { id: string; thumbhash: string | null; from: string; to: string };
// the year's further photos for its ring (the design's 「收在代表照片后面」: at the year level hidden behind the slot that
// stands for them, on the ring each at its own time): the photo and its local time, to the minute
export type LensMore = { id: string; thumbhash: string | null; at: string };
export type LensYear = { year: number; count: number; reps: LensRep[]; more?: LensMore[] };
// a ring: for each day with photos, its day of the year (0 = 1 January), how many, and their average colour
// (0xRRGGBB, -1 without one), flattened in threes
export type LensRing = { year: number; days: number[] };
export type LensOverview = { years: LensYear[]; rings: LensRing[] };

// favourites first, then the best rated (the earliest of equals: the first of the run)
const priority = (row: LensRow) => (row.favorite ? 10 : 0) + row.rating;

// rows: one year's photos in time order. Each slot a run of them and the photo that stands for it
const pickRuns = (rows: LensRow[], slots: number) => {
  const months: LensRow[][] = [];
  for (const row of rows) {
    const current = months.at(-1);
    if (current && current[0].at.slice(5, 7) === row.at.slice(5, 7)) {
      current.push(row);
    } else {
      months.push([row]);
    }
  }
  // how many slots each month gets: all its photos when the year fits, else one each and the rest by count
  let shares = months.map((month) => month.length);
  if (rows.length > slots) {
    const left = slots - months.length;
    shares = months.map(() => 1);
    if (left > 0) {
      const extra = months.map((month) => Math.max(0, (month.length / rows.length) * slots - 1));
      const total = extra.reduce((sum, value) => sum + value, 0) || 1;
      const give = extra.map((value) => Math.floor((value / total) * left));
      let rest = left - give.reduce((sum, value) => sum + value, 0);
      const order = extra
        .map((value, index) => [(value / total) * left - give[index], index] as const)
        .sort((p, q) => q[0] - p[0]);
      for (const [, index] of order) {
        if (rest <= 0) {
          break;
        }
        give[index] += 1;
        rest -= 1;
      }
      shares = months.map((month, index) => Math.min(month.length, 1 + give[index]));
    }
  }
  const reps: { rep: LensRow; run: LensRow[] }[] = [];
  for (const [index, month] of months.entries()) {
    const n = Math.max(1, Math.min(shares[index], month.length));
    for (let q = 0; q < n; q++) {
      const run = month.slice(Math.floor((q * month.length) / n), Math.floor(((q + 1) * month.length) / n));
      let rep = run[0];
      for (const row of run) {
        if (priority(row) > priority(rep)) {
          rep = row;
        }
      }
      reps.push({ rep, run });
    }
  }
  // more months than slots: the last runs join the one before them
  while (reps.length > slots) {
    const last = reps.pop()!;
    reps.at(-1)!.run.push(...last.run);
  }
  return reps;
};

const base64 = (thumbhash: Buffer | null) => (thumbhash ? thumbhash.toString('base64') : null);

export const pickReps = (rows: LensRow[], slots: number): LensRep[] =>
  pickRuns(rows, slots).map(({ rep, run }) => ({
    id: rep.id,
    thumbhash: base64(rep.thumbhash),
    from: run[0].at,
    to: run.at(-1)!.at,
  }));

// how far through its year a local time is (0 = 1 January, 1 = the next one), as web lens/year-layout.ts has it
const tauOf = (at: string) => {
  const year = Number(at.slice(0, 4));
  const time = Date.UTC(
    year,
    Number(at.slice(5, 7)) - 1,
    Number(at.slice(8, 10)),
    Number(at.slice(11, 13)) || 0,
    Number(at.slice(14, 16)) || 0,
  );
  return (time - Date.UTC(year, 0, 1)) / (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1));
};

// The year's photos for its ring besides its slots' own: the year cut into `bins` equal stretches of time, and from
// each with photos the one to show (a favourite first, then the best rated, then the earliest; not one the slots
// show); in time order. The ring lays them out a stretch a place, as many stretches as it has room for, so that it
// is covered wherever the year has photos (web lens/ring-layout.ts).
export const pickMore = (rows: LensRow[], bins: number, reps: LensRep[]): LensMore[] => {
  const shown = new Set(reps.map((rep) => rep.id));
  const best = Array.from<LensRow | undefined>({ length: bins });
  for (const row of rows) {
    if (shown.has(row.id)) {
      continue;
    }
    const bin = Math.min(bins - 1, Math.max(0, Math.floor(tauOf(row.at) * bins)));
    const current = best[bin];
    if (!current || priority(row) > priority(current)) {
      best[bin] = row;
    }
  }
  return best
    .filter((row): row is LensRow => row !== undefined)
    .map((row) => ({ id: row.id, thumbhash: base64(row.thumbhash), at: row.at.slice(0, 16) }));
};

const dayOfYear = (at: string) => {
  const year = Number(at.slice(0, 4));
  return Math.round(
    (Date.UTC(year, Number(at.slice(5, 7)) - 1, Number(at.slice(8, 10))) - Date.UTC(year, 0, 1)) / 86_400_000,
  );
};

// rows: the whole timeline in time order; ring: into how many stretches of time each year's further photos for its
// ring are picked, one a stretch (0: none)
export const lensOverview = (rows: LensRow[], slots: number, ring = 0): LensOverview => {
  const byYear = new Map<number, LensRow[]>();
  for (const row of rows) {
    const year = Number(row.at.slice(0, 4));
    // a date before 1900 is a broken one (0001-01-01): it stays in the timeline, not among the years
    if (year < 1900) {
      continue;
    }
    const list = byYear.get(year) ?? [];
    list.push(row);
    byYear.set(year, list);
  }
  const ascending = byYear
    .keys()
    .toArray()
    .sort((a, b) => a - b);
  const rings = ascending.map((year) => {
    const days = new Map<number, { count: number; colored: number; r: number; g: number; b: number }>();
    for (const row of byYear.get(year)!) {
      const day = dayOfYear(row.at);
      const entry = days.get(day) ?? { count: 0, colored: 0, r: 0, g: 0, b: 0 };
      entry.count += 1;
      if (row.thumbhash && row.thumbhash.length >= 5) {
        const { r, g, b } = thumbHashToAverageRGBA(row.thumbhash);
        entry.colored += 1;
        entry.r += r;
        entry.g += g;
        entry.b += b;
      }
      days.set(day, entry);
    }
    const flat: number[] = [];
    for (const [day, { count, colored, r, g, b }] of [...days].sort((p, q) => p[0] - q[0])) {
      const channel = (sum: number) => Math.round((sum / colored) * 255);
      flat.push(day, count, colored === 0 ? -1 : (channel(r) << 16) | (channel(g) << 8) | channel(b));
    }
    return { year, days: flat };
  });
  const years = ascending.toReversed().map((year): LensYear => {
    const list = byYear.get(year)!;
    const reps = pickReps(list, slots);
    return ring > 0
      ? { year, count: list.length, reps, more: pickMore(list, ring, reps) }
      : { year, count: list.length, reps };
  });
  return { years, rings };
};
