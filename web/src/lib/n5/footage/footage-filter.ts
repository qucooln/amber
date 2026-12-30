// n5: badges and filters of the footage page, worked out in the browser from GET /api/n5/spaces/:id/footage

export type FootageColor = 'dlog' | 'dlogm' | 'dlog2' | 'apple-log' | 'hlg' | 'hdr10' | 'dolby-vision' | 'sdr';

export type FootageItem = {
  id: string;
  width: number | null;
  height: number | null;
  fps: number | null;
  color: FootageColor;
  camera: string | null;
  durationMs: number | null;
  rating: number | null;
  // local capture time (the wall clock written as UTC, like asset.localDateTime)
  takenAt: string;
  // first folder under the footage folder, '' for files right in it
  folder: string;
  // the folder the clip is in (a path inside the container, like the folder tree)
  dir: string;
  // bytes
  size: number | null;
  collectionIds: string[];
};

export const FILTER_KEYS = [
  'camera',
  'resolution',
  'fps',
  'color',
  'duration',
  'rating',
  'collection',
  'folder',
  'month',
] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];

// several values in one filter mean "any of them"; rating holds one value: 'none' or the least number of stars
export type FootageFilter = Record<FilterKey, string[]> & { q: string };

export const emptyFilter = (): FootageFilter => ({
  q: '',
  ...(Object.fromEntries(FILTER_KEYS.map((key) => [key, []])) as unknown as Record<FilterKey, string[]>),
});

export const RESOLUTIONS = ['4k', '2.7k', '1080p', '720p', 'lower'] as const;
export const COLORS: FootageColor[] = ['dlog', 'dlogm', 'dlog2', 'apple-log', 'hlg', 'hdr10', 'dolby-vision', 'sdr'];
export const DURATIONS = ['lt10', '10to60', '60to300', 'gt300'] as const;
const RATINGS = ['5', '4', '3', '2', '1', 'none'];
const STANDARD_FPS = [24, 25, 30, 48, 50, 60, 100, 120, 240];
export const UNKNOWN_CAMERA = 'unknown';
// a clip whose resolution, frame rate or length cannot be read: counted, so every menu adds up to the number of clips
export const UNKNOWN_VALUE = 'unknown';
export const NO_COLLECTION = 'none';

export const resolutionOf = ({ width, height }: Pick<FootageItem, 'width' | 'height'>) => {
  if (!width || !height) {
    return null;
  }
  // by the long side, so clips shot vertically count the same
  const long = Math.max(width, height);
  if (long >= 3840) {
    return '4k';
  }
  if (long >= 2688) {
    return '2.7k';
  }
  if (long >= 1920) {
    return '1080p';
  }
  return long >= 1280 ? '720p' : 'lower';
};

// 59.94 -> 60, 23.976 -> 24; iPhone's variable frame rate (58.64) also counts as 60
export const fpsOf = ({ fps }: Pick<FootageItem, 'fps'>) => {
  if (!fps) {
    return null;
  }
  let nearest = STANDARD_FPS[0];
  for (const value of STANDARD_FPS) {
    if (Math.abs(value - fps) < Math.abs(nearest - fps)) {
      nearest = value;
    }
  }
  return Math.abs(nearest - fps) / nearest <= 0.05 ? nearest : Math.round(fps);
};

export const durationOf = ({ durationMs }: FootageItem) => {
  if (durationMs === null) {
    return null;
  }
  if (durationMs < 10_000) {
    return 'lt10';
  }
  if (durationMs < 60_000) {
    return '10to60';
  }
  return durationMs < 300_000 ? '60to300' : 'gt300';
};

export const monthOf = ({ takenAt }: FootageItem) => takenAt.slice(0, 7);

const RESOLUTION_LABELS: Record<string, string> = { '4k': '4K', '2.7k': '2.7K', '1080p': '1080p', '720p': '720p' };

export const badgeOf = (item: FootageItem) => {
  const resolution = resolutionOf(item);
  const shortSide = Math.min(item.width ?? 0, item.height ?? 0);
  const label = resolution ? (RESOLUTION_LABELS[resolution] ?? `${shortSide}p`) : '';
  const fps = fpsOf(item);
  return { quality: `${label}${fps ?? ''}`, color: item.color === 'sdr' ? null : item.color };
};

// the values a clip has for a filter (a clip can be in several collections)
const valuesOf = (item: FootageItem, key: Exclude<FilterKey, 'rating'>): string[] => {
  switch (key) {
    case 'camera': {
      return [item.camera ?? UNKNOWN_CAMERA];
    }
    case 'resolution': {
      return [resolutionOf(item) ?? UNKNOWN_VALUE];
    }
    case 'fps': {
      const fps = fpsOf(item);
      return [fps === null ? UNKNOWN_VALUE : String(fps)];
    }
    case 'color': {
      return [item.color];
    }
    case 'duration': {
      return [durationOf(item) ?? UNKNOWN_VALUE];
    }
    case 'collection': {
      return item.collectionIds.length > 0 ? item.collectionIds : [NO_COLLECTION];
    }
    case 'folder': {
      return [item.folder];
    }
    case 'month': {
      return [monthOf(item)];
    }
  }
};

const matchesRating = (rating: number | null, value: string) =>
  value === 'none' ? !rating : (rating ?? 0) >= Number(value);

const matchesKey = (item: FootageItem, key: FilterKey, selected: string[]) => {
  if (selected.length === 0) {
    return true;
  }
  if (key === 'rating') {
    return matchesRating(item.rating, selected[0]);
  }
  const values = valuesOf(item, key);
  return selected.some((value) => values.includes(value));
};

export const matches = (item: FootageItem, filter: FootageFilter, except?: FilterKey) =>
  FILTER_KEYS.every((key) => key === except || matchesKey(item, key, filter[key]));

// count: the clips (videos); photos: the photos too, where the photos page counts them (camera and month)
export type FacetValue = { value: string; count: number; photos?: number };

const FIXED_ORDER: Partial<Record<FilterKey, readonly string[]>> = {
  resolution: RESOLUTIONS,
  color: COLORS,
  duration: DURATIONS,
};

// «unknown» last
const unknownLast = (a: FacetValue, b: FacetValue) =>
  Number(a.value === UNKNOWN_VALUE) - Number(b.value === UNKNOWN_VALUE);

const sortFacet = (key: FilterKey, values: FacetValue[]) => {
  const fixed = FIXED_ORDER[key];
  if (fixed) {
    return [...values].sort((a, b) => unknownLast(a, b) || fixed.indexOf(a.value) - fixed.indexOf(b.value));
  }
  switch (key) {
    case 'fps': {
      return [...values].sort((a, b) => unknownLast(a, b) || Number(a.value) - Number(b.value));
    }
    case 'month': {
      return [...values].sort((a, b) => b.value.localeCompare(a.value));
    }
    case 'folder': {
      // files right in the footage folder ('') last
      return [...values].sort(
        (a, b) => Number(a.value === '') - Number(b.value === '') || a.value.localeCompare(b.value, 'zh'),
      );
    }
    default: {
      // camera and collection: most used first, "unknown" / "in no collection" last
      const last = (value: string) => value === UNKNOWN_CAMERA || value === NO_COLLECTION;
      return [...values].sort(
        (a, b) => Number(last(a.value)) - Number(last(b.value)) || b.count - a.count || a.value.localeCompare(b.value),
      );
    }
  }
};

// how many clips each choice would show, given the other filters (the usual faceted search)
export const facet = (items: FootageItem[], filter: FootageFilter, key: FilterKey): FacetValue[] => {
  const pool = items.filter((item) => matches(item, filter, key));
  const counts = new Map<string, number>();

  if (key === 'rating') {
    for (const value of RATINGS) {
      const count = pool.filter((item) => matchesRating(item.rating, value)).length;
      if (count > 0) {
        counts.set(value, count);
      }
    }
    for (const value of filter.rating) {
      counts.set(value, counts.get(value) ?? 0);
    }
    return RATINGS.filter((value) => counts.has(value)).map((value) => ({ value, count: counts.get(value)! }));
  }

  for (const item of pool) {
    for (const value of valuesOf(item, key)) {
      if (value !== '' || key === 'folder') {
        counts.set(value, (counts.get(value) ?? 0) + 1);
      }
    }
  }
  // a chosen value stays visible, so it can be unticked
  for (const value of filter[key]) {
    counts.set(value, counts.get(value) ?? 0);
  }
  return sortFacet(
    key,
    [...counts].map(([value, count]) => ({ value, count })),
  );
};

export const isFiltered = (filter: FootageFilter) =>
  filter.q.trim() !== '' || FILTER_KEYS.some((key) => filter[key].length > 0);

// the page address is read-only in SvelteKit, so only reading is asked for
export const filterFromParams = (params: Pick<URLSearchParams, 'get' | 'getAll'>): FootageFilter => {
  const filter = emptyFilter();
  filter.q = params.get('q') ?? '';
  for (const key of FILTER_KEYS) {
    filter[key] = params.getAll(key);
  }
  return filter;
};

// the other parameters of the page (like the scroll target) are kept
export const filterToParams = (filter: FootageFilter, base: { toString(): string }) => {
  const params = new URLSearchParams(base.toString());
  params.delete('q');
  for (const key of FILTER_KEYS) {
    params.delete(key);
  }
  if (filter.q.trim()) {
    params.set('q', filter.q);
  }
  for (const key of FILTER_KEYS) {
    for (const value of filter[key]) {
      params.append(key, value);
    }
  }
  return params;
};
