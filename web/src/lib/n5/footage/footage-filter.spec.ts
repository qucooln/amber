import {
  badgeOf,
  durationOf,
  emptyFilter,
  facet,
  filterFromParams,
  filterToParams,
  fpsOf,
  isFiltered,
  matches,
  resolutionOf,
  type FootageItem,
} from './footage-filter.ts';

const item = (overrides: Partial<FootageItem> = {}): FootageItem => ({
  id: 'clip',
  width: 3840,
  height: 2160,
  fps: 59.94,
  color: 'dlog',
  camera: 'Pocket 4P',
  durationMs: 98_440,
  rating: null,
  takenAt: '2015-10-17T19:20:28.000Z',
  folder: '青岚&白屿_201510',
  dir: '/footage/video/青岚&白屿_201510',
  size: 1_000_000,
  collectionIds: [],
  ...overrides,
});

describe('buckets', () => {
  it.each([
    [3840, 2160, '4k'],
    [2160, 3840, '4k'], // shot vertically
    [2688, 1512, '2.7k'],
    [1920, 1080, '1080p'],
    [1280, 720, '720p'],
    [640, 480, 'lower'],
    [null, null, null],
  ])('resolution of %s×%s is %s', (width, height, expected) => {
    expect(resolutionOf(item({ width, height }))).toBe(expected);
  });

  it.each([
    [23.976, 24],
    [25, 25],
    [29.97, 30],
    [59.94, 60],
    [58.64, 60], // iPhone variable frame rate
    [119.88, 120],
    [239.76, 240],
    [12.5, 13],
    [null, null],
  ])('frame rate %s is shown as %s', (fps, expected) => {
    expect(fpsOf(item({ fps }))).toBe(expected);
  });

  it.each([
    [2688, 'lt10'],
    [10_000, '10to60'],
    [98_440, '60to300'],
    [300_000, 'gt300'],
    [null, null],
  ])('duration %s ms is %s', (durationMs, expected) => {
    expect(durationOf(item({ durationMs }))).toBe(expected);
  });
});

describe('badgeOf', () => {
  it('shows resolution, frame rate and a non-standard color', () => {
    expect(badgeOf(item())).toEqual({ quality: '4K60', color: 'dlog' });
  });

  it('leaves standard color out', () => {
    expect(badgeOf(item({ color: 'sdr', width: 1920, height: 1080, fps: 29.97 }))).toEqual({
      quality: '1080p30',
      color: null,
    });
  });

  it('copes with missing numbers', () => {
    expect(badgeOf(item({ width: null, height: null, fps: null, color: 'hlg' }))).toEqual({
      quality: '',
      color: 'hlg',
    });
  });
});

describe('matches', () => {
  it('lets everything through without a filter', () => {
    expect(matches(item(), emptyFilter())).toBe(true);
  });

  it('is "or" inside one filter and "and" across filters', () => {
    const filter = { ...emptyFilter(), color: ['dlog', 'hlg'], fps: ['60'] };

    expect(matches(item({ color: 'hlg' }), filter)).toBe(true);
    expect(matches(item({ color: 'apple-log' }), filter)).toBe(false);
    expect(matches(item({ color: 'dlog', fps: 29.97 }), filter)).toBe(false);
  });

  it('filters by camera, folder and month', () => {
    const filter = { ...emptyFilter(), camera: ['Pocket 4P'], folder: ['青岚&白屿_201510'], month: ['2015-10'] };

    expect(matches(item(), filter)).toBe(true);
    expect(matches(item({ camera: 'iPhone 15 Pro Max' }), filter)).toBe(false);
    expect(matches(item({ takenAt: '2015-09-21T19:26:03.000Z' }), filter)).toBe(false);
  });

  it('puts clips with no known camera under "unknown"', () => {
    expect(matches(item({ camera: null }), { ...emptyFilter(), camera: ['unknown'] })).toBe(true);
  });

  it('reads the rating as "at least" or "not rated"', () => {
    expect(matches(item({ rating: 4 }), { ...emptyFilter(), rating: ['3'] })).toBe(true);
    expect(matches(item({ rating: 2 }), { ...emptyFilter(), rating: ['3'] })).toBe(false);
    expect(matches(item({ rating: null }), { ...emptyFilter(), rating: ['none'] })).toBe(true);
    expect(matches(item({ rating: 0 }), { ...emptyFilter(), rating: ['none'] })).toBe(true);
    expect(matches(item({ rating: 1 }), { ...emptyFilter(), rating: ['none'] })).toBe(false);
  });

  it('finds clips in a collection, or in none', () => {
    expect(matches(item({ collectionIds: ['c1', 'c2'] }), { ...emptyFilter(), collection: ['c2'] })).toBe(true);
    expect(matches(item({ collectionIds: [] }), { ...emptyFilter(), collection: ['none'] })).toBe(true);
    expect(matches(item({ collectionIds: ['c1'] }), { ...emptyFilter(), collection: ['none'] })).toBe(false);
  });
});

describe('facet', () => {
  const items = [
    item({ id: 'a', color: 'dlog', camera: 'Pocket 4P' }),
    item({ id: 'b', color: 'dlog', camera: 'Pocket 4P' }),
    item({ id: 'c', color: 'hlg', camera: 'iPhone 15 Pro Max' }),
    item({ id: 'd', color: 'apple-log', camera: 'iPhone 15 Pro Max' }),
  ];

  // the user: every menu adds up to the number of videos; what cannot be read goes under «unknown», last
  it.each(['resolution', 'fps', 'duration'] as const)('counts the clips it cannot tell under "unknown": %s', (key) => {
    const clips = [...items, item({ id: 'e', width: null, height: null, fps: null, durationMs: null })];
    const values = facet(clips, emptyFilter(), key);

    expect(values.reduce((total, { count }) => total + count, 0)).toBe(clips.length);
    expect(values.at(-1)).toEqual({ value: 'unknown', count: 1 });
    expect(matches(clips[4], { ...emptyFilter(), [key]: ['unknown'] })).toBe(true);
    expect(matches(clips[0], { ...emptyFilter(), [key]: ['unknown'] })).toBe(false);
  });

  it('counts each choice in a fixed order', () => {
    expect(facet(items, emptyFilter(), 'color')).toEqual([
      { value: 'dlog', count: 2 },
      { value: 'apple-log', count: 1 },
      { value: 'hlg', count: 1 },
    ]);
  });

  it('counts within the other filters, but not its own', () => {
    const filter = { ...emptyFilter(), camera: ['iPhone 15 Pro Max'], color: ['hlg'] };

    expect(facet(items, filter, 'color')).toEqual([
      { value: 'apple-log', count: 1 },
      { value: 'hlg', count: 1 },
    ]);
    expect(facet(items, filter, 'camera')).toEqual([{ value: 'iPhone 15 Pro Max', count: 1 }]);
  });

  it('keeps a chosen value even when nothing matches it any more', () => {
    const filter = { ...emptyFilter(), camera: ['iPhone 15 Pro Max'], color: ['dlog'] };

    expect(facet(items, filter, 'color')).toContainEqual({ value: 'dlog', count: 0 });
  });

  it('counts ratings as "at least"', () => {
    const rated = [item({ rating: 5 }), item({ rating: 3 }), item({ rating: null })];

    expect(facet(rated, emptyFilter(), 'rating')).toEqual([
      { value: '5', count: 1 },
      { value: '4', count: 1 },
      { value: '3', count: 2 },
      { value: '2', count: 2 },
      { value: '1', count: 2 },
      { value: 'none', count: 1 },
    ]);
  });

  it('puts the newest month first', () => {
    const months = [item({ takenAt: '2015-01-03T10:00:00.000Z' }), item({ takenAt: '2015-10-17T10:00:00.000Z' })];

    expect(facet(months, emptyFilter(), 'month').map(({ value }) => value)).toEqual(['2015-10', '2015-01']);
  });
});

describe('url', () => {
  it('reads and writes every filter and the search', () => {
    const filter = { ...emptyFilter(), q: '海边', color: ['dlog', 'hlg'], rating: ['3'], folder: [''] };
    const params = filterToParams(filter, new URLSearchParams());

    expect(params.toString()).toBe('q=%E6%B5%B7%E8%BE%B9&color=dlog&color=hlg&rating=3&folder=');
    expect(filterFromParams(params)).toEqual(filter);
  });

  it('keeps the other parameters of the page', () => {
    const params = filterToParams({ ...emptyFilter(), fps: ['60'] }, new URLSearchParams('at=asset-1&color=sdr'));

    expect(params.get('at')).toBe('asset-1');
    expect(params.getAll('color')).toEqual([]);
    expect(params.getAll('fps')).toEqual(['60']);
  });

  it('knows when anything is filtered', () => {
    expect(isFiltered(emptyFilter())).toBe(false);
    expect(isFiltered({ ...emptyFilter(), q: ' ' })).toBe(false);
    expect(isFiltered({ ...emptyFilter(), q: 'DJI' })).toBe(true);
    expect(isFiltered({ ...emptyFilter(), month: ['2015-10'] })).toBe(true);
  });
});
