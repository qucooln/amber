import type { TimelineDateTime } from '#lib/utils/timeline-util.ts';
import type { Rect } from './geometry.ts';

// n5: the year level of the new photos page (the design's): a year a band of three rows
// of squares, seven across on a phone, filled a column at a time in time order; each square a photo standing for a
// run of photos (server/src/n5/lens/lens-overview.ts). Under the band, the months where their photos are.

export type LensRep = { id: string; thumbhash: string | null; from: string; to: string };
// the year's further photos for its ring, each at its own time (to the minute), in time order
export type LensMore = { id: string; thumbhash: string | null; at: string };
export type LensYear = { year: number; count: number; reps: LensRep[]; more?: LensMore[] };
export type LensRing = { year: number; days: number[] };
export type LensOverview = { years: LensYear[]; rings: LensRing[] };

export const YEAR_COLUMNS = 7;
export const YEAR_LANES = 3;
export const YEAR_SLOTS = YEAR_COLUMNS * YEAR_LANES;
export const YEAR_GAP = 2;
export const YEAR_MARGIN = 16;
// Match the overview API's 60-photo limit. The final column reaches the
// right margin even when the screen is wider than twenty 82px squares.
const YEAR_TARGET_SQUARE = 82;
const MAX_COLUMNS = 60 / YEAR_LANES;
export const yearColumns = (width: number) =>
  Math.min(
    MAX_COLUMNS,
    Math.max(YEAR_COLUMNS, Math.floor((width - 2 * YEAR_MARGIN + YEAR_GAP) / (YEAR_TARGET_SQUARE + YEAR_GAP))),
  );
// the year's title, the months under its photos, the space before the next year
export const YEAR_HEAD = 34;
export const YEAR_TICKS = 22;
export const YEAR_AFTER = 10;

export type YearBand = {
  year: number;
  count: number;
  // the top of its title, of its photos, and of the next year
  head: number;
  top: number;
  bottom: number;
  size: number;
  rects: Rect[];
  // each month's start under the photos
  ticks: { month: number; x: number }[];
};

// how far through its year a local time is (0 = 1 January, 1 = the next one)
export const tauOf = (at: string) => {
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

// n5: room kept clear at the top and the bottom of the photos page's box on a phone (photos to the screen's
// edges): its title floats over the top, the tab bar over the bottom, and the photos scroll on under both
export type LensInset = { top: number; bottom: number };
export const NO_INSET: LensInset = { top: 0, bottom: 0 };

export const yearLayout = (years: LensYear[], width: number, inset: LensInset = NO_INSET) => {
  const len = width - 2 * YEAR_MARGIN;
  // A narrower window can still be showing the previous, denser response.
  // Keep those representatives inside the grid until the replacement arrives.
  const columns = Math.max(yearColumns(width), ...years.map(({ reps }) => Math.ceil(reps.length / YEAR_LANES)));
  const square = (len + YEAR_GAP) / columns - YEAR_GAP;
  const size = Math.max(1, columns === YEAR_COLUMNS && square <= YEAR_TARGET_SQUARE ? Math.floor(square) : square);
  const step = size + YEAR_GAP;
  const bandHeight = YEAR_LANES * step - YEAR_GAP;
  let y = inset.top;
  const bands: YearBand[] = years.map(({ year, count, reps }) => {
    const head = y;
    const top = y + YEAR_HEAD;
    const rects = reps.map((_, q) => ({
      x: YEAR_MARGIN + Math.floor(q / YEAR_LANES) * step,
      y: top + (q % YEAR_LANES) * step,
      w: size,
      h: size,
    }));
    // time of the year → x along the band, through the runs the photos stand for
    const map: [number, number][] = [[0, 0]];
    for (const [q, { from, to }] of reps.entries()) {
      const x = rects[q].x - YEAR_MARGIN;
      map.push([tauOf(from), x], [Math.max(tauOf(to), tauOf(from) + 1e-4), x + size]);
    }
    map.push([1, Math.max(len, (rects.at(-1)?.x ?? YEAR_MARGIN) - YEAR_MARGIN + size)]);
    for (let k = 1; k < map.length; k++) {
      map[k][0] = Math.max(map[k][0], map[k - 1][0] + 1e-6);
      map[k][1] = Math.max(map[k][1], map[k - 1][1]);
    }
    const xOf = (tau: number) => {
      for (let k = 1; k < map.length; k++) {
        if (tau <= map[k][0]) {
          const [a, xa] = map[k - 1];
          const [b, xb] = map[k];
          return xa + ((tau - a) / (b - a)) * (xb - xa);
        }
      }
      return len;
    };
    const ticks = Array.from({ length: 12 }, (_, month) => ({
      month,
      x:
        YEAR_MARGIN +
        xOf((Date.UTC(year, month, 1) - Date.UTC(year, 0, 1)) / (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1))),
    }));
    y = top + bandHeight + YEAR_TICKS + YEAR_AFTER;
    return { year, count, head, top, bottom: y, size, rects, ticks };
  });
  return { bands, height: y + inset.bottom, size };
};

// the slot of a year whose run holds a photo taken at `at` (the next one between two runs, the last after them)
export const slotOf = (reps: LensRep[], at: string) => {
  let lo = 0;
  let hi = reps.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (reps[mid].to < at) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
};

const pad = (value: number, width = 2) => String(value).padStart(width, '0');
// a timeline photo's local time, written as the server writes it
export const localIso = (at: TimelineDateTime) =>
  `${pad(at.year, 4)}-${pad(at.month)}-${pad(at.day)}T${pad(at.hour)}:${pad(at.minute)}:${pad(at.second)}.${pad(at.millisecond, 3)}`;
