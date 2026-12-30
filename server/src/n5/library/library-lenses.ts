import { cameraLabel, type CameraSource } from 'src/n5/library/camera-label.js';
import { LIBRARY_MARKS, type LibraryMark } from 'src/n5/library/library-set.dto.js';

// n5 (the lens bar): what the photos can be looked at through, each with how many
// photos it has and, quarter by quarter over the last ten years, when they were taken (the design's little bars). The
// kinds, the cameras (named as the photos page's filter names them) and the places most of the photos are.
export const QUARTERS = 40;
const TOP = 8;

type Counted = { quarter: number; count: number };
export type LensRows = {
  kinds: (Counted & { kind: 'photo' | 'live' | 'video' })[];
  cameras: (CameraSource & Counted)[];
  places: (Counted & { place: string })[];
  // n5: each year (1900 on) month by month
  months?: { year: number; month: number; count: number }[];
  // n5: your albums
  albums?: (Counted & { id: string; name: string; thumb?: string | null })[];
  // n5: marked in culling or not, favorite, the stars
  marks?: (Counted & { cull: 'pick' | 'reject' | null; fav: boolean; rating: number | null })[];
};
export type Lens = { count: number; spark: number[] };
export type LibraryLenses = {
  // the year of the first quarter
  from: number;
  total: Lens;
  types: (Lens & { key: 'photo' | 'live' | 'video' })[];
  cameras: (Lens & { label: string })[];
  places: (Lens & { label: string })[];
  // the newest first; spark: its twelve months
  years: (Lens & { year: number })[];
  // n5: each album, the most recently filled first
  albums: (Lens & { id: string; name: string; thumb: string | null })[];
  marks: (Lens & { key: LibraryMark })[];
};

const empty = (): Lens => ({ count: 0, spark: Array.from({ length: QUARTERS }, () => 0) });
const add = (lens: Lens, { quarter, count }: Counted) => {
  lens.count += count;
  if (quarter >= 0 && quarter < QUARTERS) {
    lens.spark[quarter] += count;
  }
};
const top = <T extends string>(lenses: Map<T, Lens>) =>
  [...lenses].toSorted((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0])).slice(0, TOP);

export const lensesOf = (
  { kinds, cameras, places, months = [], albums = [], marks = [] }: LensRows,
  from: number,
): LibraryLenses => {
  const total = empty();
  const byKind = new Map<'photo' | 'live' | 'video', Lens>();
  for (const row of kinds) {
    add(total, row);
    const lens = byKind.get(row.kind) ?? empty();
    add(lens, row);
    byKind.set(row.kind, lens);
  }
  const byCamera = new Map<string, Lens>();
  for (const row of cameras) {
    const label = cameraLabel(row);
    if (!label) {
      continue;
    }
    const lens = byCamera.get(label) ?? empty();
    add(lens, row);
    byCamera.set(label, lens);
  }
  const byPlace = new Map<string, Lens>();
  for (const row of places) {
    const lens = byPlace.get(row.place) ?? empty();
    add(lens, row);
    byPlace.set(row.place, lens);
  }
  const byYear = new Map<number, Lens>();
  for (const { year, month, count } of months) {
    if (year < 1900) {
      continue;
    }
    const lens = byYear.get(year) ?? { count: 0, spark: Array.from({ length: 12 }, () => 0) };
    lens.count += count;
    lens.spark[month - 1] += count;
    byYear.set(year, lens);
  }
  const byAlbum = new Map<string, Lens & { id: string; name: string; thumb: string | null; last: number }>();
  for (const row of albums) {
    const lens = byAlbum.get(row.id) ?? { id: row.id, name: row.name, thumb: row.thumb ?? null, last: -1, ...empty() };
    add(lens, row);
    lens.last = Math.max(lens.last, row.quarter);
    byAlbum.set(row.id, lens);
  }
  const byMark = new Map<LibraryMark, Lens>(LIBRARY_MARKS.map((key) => [key, empty()]));
  for (const row of marks) {
    const keys: LibraryMark[] = [row.cull ?? 'none'];
    if (row.rating !== null && row.rating >= 5) {
      keys.push('r5');
    }
    if (row.rating !== null && row.rating >= 4) {
      keys.push('r4');
    }
    if (row.fav) {
      keys.push('fav');
    }
    for (const key of keys) {
      add(byMark.get(key)!, row);
    }
  }
  return {
    from,
    total,
    albums: byAlbum
      .values()
      .toArray()
      .sort((a, b) => b.last - a.last || b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 200)
      .map(({ id, name, thumb, count, spark }) => ({ id, name, thumb, count, spark })),
    marks: LIBRARY_MARKS.map((key) => ({ key, ...byMark.get(key)! })),
    years: [...byYear].toSorted((a, b) => b[0] - a[0]).map(([year, lens]) => ({ year, ...lens })),
    types: (['photo', 'live', 'video'] as const)
      .filter((key) => byKind.has(key))
      .map((key) => ({ key, ...byKind.get(key)! })),
    cameras: top(byCamera).map(([label, lens]) => ({ label, ...lens })),
    places: top(byPlace).map(([label, lens]) => ({ label, ...lens })),
  };
};
