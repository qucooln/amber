import type { LensLevel } from '../lens/geometry.ts';

// n5: on a phone the photos page's title says where you are looking: at all and the month
// level the month under the title (its lower edge), at the year level the year there, at the rings the years they span;
// beside it, how many photos and videos that is

export type PhotosPlace =
  | { level: Exclude<LensLevel, 'year' | 'rings'>; year: number; month: number; count: number }
  | { level: 'year'; year: number; count: number }
  | { level: 'rings'; from: number; to: number; count: number };

// the last of the items (laid out top to bottom) whose top is at or above y; the first when y is above them all
export const itemAt = <T>(items: readonly T[], y: number, topOf: (item: T) => number): T | undefined => {
  if (items.length === 0) {
    return;
  }
  let low = 0;
  let high = items.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (topOf(items[middle]) <= y) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return items[low];
};

// the title: «2025年12月», «2025年», «2011 — 2026» (the locale's own words for the month and the year)
export const placeTitle = (place: PhotosPlace, locale?: string) => {
  switch (place.level) {
    case 'year': {
      return new Intl.DateTimeFormat(locale, { year: 'numeric', timeZone: 'UTC' }).format(
        new Date(Date.UTC(place.year, 6, 1)),
      );
    }
    case 'rings': {
      return place.from === place.to ? String(place.from) : `${place.from} — ${place.to}`;
    }
    default: {
      return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(
        new Date(Date.UTC(place.year, place.month - 1, 1)),
      );
    }
  }
};
