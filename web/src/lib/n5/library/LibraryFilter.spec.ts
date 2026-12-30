import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
import LibraryFilterView from '#lib/n5/library/LibraryFilterView.svelte';
import LibrarySelectAll from '#lib/n5/library/LibrarySelectAll.svelte';
import { libraryFilter } from '#lib/n5/library/library-filter.svelte.ts';
import { factory } from '#test/unit/factories.ts';
import { renderWithTooltips } from '#test/unit/helpers.ts';
import { fireEvent, screen } from '#test/unit/n5/dom.ts';
import { setPath, useNavigation } from '#test/unit/n5/navigation.ts';
import { AssetTypeEnum } from '@immich/sdk';
import { createRawSnippet } from 'svelte';
import type { Mock } from 'vitest';
import { page } from 'vitest/browser';
import type { FootageItem } from '../footage/footage-filter.ts';

const goto = useNavigation();

const ME = 'me';
const item = (overrides: Partial<FootageItem>): FootageItem => ({
  id: 'clip',
  width: 3840,
  height: 2160,
  fps: 59.94,
  color: 'dlog',
  camera: 'Pocket 4P',
  durationMs: 20_000,
  rating: null,
  takenAt: '2015-10-17T19:20:28.000Z',
  folder: '',
  dir: '',
  size: 1_000_000,
  collectionIds: [],
  ...overrides,
});
const videos = [
  item({ id: 'dlog-new' }),
  item({ id: 'iphone', color: 'dolby-vision', camera: 'iPhone 15 Pro Max' }),
  item({ id: 'dlog-old', takenAt: '2015-09-21T19:26:03.000Z' }),
];
const assets = Object.fromEntries([
  ...videos.map(({ id }) => [id, factory.asset({ id, ownerId: ME, type: AssetTypeEnum.Video, isFavorite: false })]),
  ...['photo-1', 'photo-2'].map((id) => [id, factory.asset({ id, ownerId: ME, type: AssetTypeEnum.Image })]),
]);
const timeline = createRawSnippet(() => ({ render: () => '<div data-testid="timeline">timeline</div>' }));
const json = (body: unknown) => Response.json(body);

describe('the video filter of the photos page', () => {
  let fetchMock: Mock<(url: string, init?: RequestInit) => Promise<Response>>;
  const urls = () => fetchMock.mock.calls.map(([url]) => url);

  // a computer: the chips under the title (a phone has them in the search panel: below)
  beforeEach(async () => {
    await page.viewport(1280, 800);
  });

  beforeEach(() => {
    fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/n5/library/videos') {
        return Promise.resolve(json(videos));
      }
      if (url === '/api/n5/footage/search') {
        // the search finds photos too
        return Promise.resolve(json({ assetIds: ['a-photo', 'dlog-old', 'iphone', 'dlog-new'] }));
      }
      if (url === '/api/n5/library/filter') {
        const { cameras, months } = JSON.parse(init!.body as string) as { cameras: string[]; months: string[] };
        return Promise.resolve(
          json({
            cameras: [
              { value: 'α7R IVA', photos: 28_140, videos: 0 },
              { value: 'iPhone 15 Pro Max', photos: 5204, videos: 3186 },
              { value: 'Pocket 4P', photos: 0, videos: 270 },
              { value: 'unknown', photos: 4903, videos: 1085 },
            ],
            months: [{ value: '2015-10', photos: 900, videos: 40 }],
            assetIds: cameras.length > 0 || months.length > 0 ? ['photo-1', 'dlog-new', 'photo-2'] : null,
          }),
        );
      }
      if (url === '/api/n5/footage/assets') {
        const { assetIds } = JSON.parse(init!.body as string) as { assetIds: string[] };
        return Promise.resolve(json(assetIds.map((id) => assets[id])));
      }
      return Promise.resolve(json([]));
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    libraryFilter.filtered = false;
    libraryFilter.results = [];
    assetMultiSelectManager.clear();
  });

  it('heads the timeline with the page title and the filter chips, loading the videos for them', async () => {
    await renderWithTooltips(LibraryFilterView, { children: timeline });

    expect(document.querySelector('[data-testid="timeline"]')).toBeInTheDocument();
    expect(document.querySelector('[data-n5-photos-header]')).toBeInTheDocument();
    await expect.poll(() => urls()).toContain('/api/n5/library/videos');
    // the chips that tell something (more than one choice) show once the videos are in
    await expect.poll(() => document.querySelector('[data-n5-filter="camera"]')).toBeInTheDocument();
    // the search is upstream's, at the top: none in the chips row
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(document.querySelector('[data-testid="timeline"]')).toBeInTheDocument();
  });

  it('shows the videos that match instead of the timeline, newest first', async () => {
    setPath('/photos?color=dlog');
    await renderWithTooltips(LibraryFilterView, { children: timeline });

    await expect.poll(() => screen.queryByText('2 videos')).toBeInTheDocument();
    expect(document.querySelector('[data-testid="timeline"]')).toBeNull();
    const assetsCall = fetchMock.mock.calls.find(([url]) => url === '/api/n5/footage/assets')!;
    expect(JSON.parse(assetsCall[1]!.body as string)).toEqual({ assetIds: ['dlog-new', 'dlog-old'] });
    expect(libraryFilter.results.map(({ id }) => id)).toEqual(['dlog-new', 'dlog-old']);
  });

  it('searches the photo library, keeping only videos', async () => {
    setPath('/photos?q=%E6%B5%B7%E8%BE%B9&color=dlog');
    await renderWithTooltips(LibraryFilterView, { children: timeline });

    await expect.poll(() => screen.queryByText('2 videos')).toBeInTheDocument();
    const searchCall = fetchMock.mock.calls.find(([url]) => url === '/api/n5/footage/search')!;
    expect(JSON.parse(searchCall[1]!.body as string)).toMatchObject({ query: '海边', library: true });
    const assetsCall = fetchMock.mock.calls.find(([url]) => url === '/api/n5/footage/assets')!;
    expect(JSON.parse(assetsCall[1]!.body as string)).toEqual({ assetIds: ['dlog-old', 'dlog-new'] });
  });

  // the user: the menus must add up to the header (N photos · N videos), and say which they count
  it('counts photos and videos per camera, the menu adding up to the library', async () => {
    await renderWithTooltips(LibraryFilterView, { children: timeline });
    await expect.poll(() => document.querySelector('[data-n5-filter="camera"]')).toBeInTheDocument();
    await expect.poll(() => urls()).toContain('/api/n5/library/filter');

    await fireEvent.click(document.querySelector('[data-n5-filter="camera"]')!);

    const rows = () =>
      [...document.querySelectorAll('[data-n5-filter-menu="camera"] [role="menuitemcheckbox"]')].map((row) =>
        row.textContent?.replaceAll(/\s+/g, ' ').trim(),
      );
    await expect
      .poll(rows)
      .toEqual([
        'α7R IVA 28,140 photos',
        'iPhone 15 Pro Max 5,204 photos · 3,186 videos',
        'Pocket 4P 270 videos',
        'Unknown camera 4,903 photos · 1,085 videos',
      ]);
    expect(document.querySelector('[data-n5-filter-total]')!.textContent).toBe('38,247 photos · 4,541 videos');
  });

  it('finds the photos and the videos of a camera, as the server orders them', async () => {
    setPath('/photos?camera=%CE%B17R+IVA');
    await renderWithTooltips(LibraryFilterView, { children: timeline });

    await expect.poll(() => fetchMock.mock.calls.some(([url]) => url === '/api/n5/footage/assets')).toBe(true);
    const filterCall = fetchMock.mock.calls.findLast(([url]) => url === '/api/n5/library/filter')!;
    expect(JSON.parse(filterCall[1]!.body as string)).toEqual({ cameras: ['α7R IVA'], months: [] });
    const assetsCall = fetchMock.mock.calls.find(([url]) => url === '/api/n5/footage/assets')!;
    expect(JSON.parse(assetsCall[1]!.body as string)).toEqual({ assetIds: ['photo-1', 'dlog-new', 'photo-2'] });
    await expect.poll(() => screen.queryByText('28,140 photos')).toBeInTheDocument();
  });

  // the user: a camera picked and «searching…» for ever, the server having failed
  it('says the filter did not go through when the server fails, instead of searching for ever', async () => {
    const answer = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url, init) =>
      url === '/api/n5/library/filter' && (JSON.parse(init!.body as string) as { cameras: string[] }).cameras.length > 0
        ? Promise.resolve(new Response('', { status: 500 }))
        : answer(url, init),
    );
    setPath('/photos?camera=%CE%B17R+IVA');
    await renderWithTooltips(LibraryFilterView, { children: timeline });

    await expect
      .poll(() => screen.queryByText('The filter did not go through. Try again in a moment.'))
      .toBeInTheDocument();
    expect(screen.queryByText('Searching…')).toBeNull();
  });

  it('keeps to the videos once a filter only videos have is on, and says so', async () => {
    setPath('/photos?color=dlog');
    await renderWithTooltips(LibraryFilterView, { children: timeline });
    await expect.poll(() => screen.queryByText('2 videos')).toBeInTheDocument();

    await fireEvent.click(document.querySelector('[data-n5-filter="color"]')!);

    expect(urls()).not.toContain('/api/n5/library/filter');
    // the videos the other filters leave: all three, whatever their color
    await expect
      .poll(() => document.querySelector('[data-n5-filter-total]')?.textContent)
      .toBe('Videos only · 3 in all');
  });

  it('clears the filter from the address', async () => {
    setPath('/photos?color=dlog');
    await renderWithTooltips(LibraryFilterView, { children: timeline });

    await expect.poll(() => screen.queryByRole('button', { name: 'Clear all' })).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));

    await expect.poll(() => goto.mock.calls.at(-1)?.[0]).toBe('/photos');
  });

  describe('on a phone', () => {
    beforeEach(async () => {
      await page.viewport(390, 844);
    });

    it('keeps the chips in the search panel the button at the top right drops', async () => {
      await renderWithTooltips(LibraryFilterView, { children: timeline });
      expect(document.querySelector('[data-n5-photos-header]')).toBeInTheDocument();
      expect(document.querySelector('[data-n5-filter="camera"]')).toBeNull();

      await fireEvent.click(document.querySelector('[data-n5-photos-search]')!);

      expect(document.querySelector('[data-n5-search-panel]')).toBeInTheDocument();
      await expect.poll(() => document.querySelector('[data-n5-filter="camera"]')).toBeInTheDocument();
      expect(screen.getByRole('searchbox', { name: 'Search photos' })).toBeInTheDocument();
    });

    // the search in place: the words read into chips, how many they find, the page kept
    const answerSets = (answer: (body: Record<string, unknown>) => unknown) => {
      const base = fetchMock.getMockImplementation()!;
      fetchMock.mockImplementation((url: string, init?: RequestInit) => {
        if (url === '/api/n5/library/vocab') {
          return Promise.resolve(json({ places: [{ name: 'Iceland', kind: 'country', count: 3 }], people: [] }));
        }
        if (url === '/api/n5/library/set') {
          return Promise.resolve(json(answer(JSON.parse(init!.body as string) as Record<string, unknown>)));
        }
        return base(url, init);
      });
    };
    const found = (count: number, relax: unknown[] = []) => ({
      key: 'a'.repeat(32),
      count,
      photos: count > 0 ? 1 : 0,
      videos: count > 0 ? count - 1 : 0,
      years: count > 0 ? [2013, 2014] : [],
      relax,
    });
    const sets = () =>
      fetchMock.mock.calls
        .filter(([url]) => url === '/api/n5/library/set')
        .map(([, init]) => JSON.parse(init!.body as string) as Record<string, unknown>);

    it('reads what is typed into chips, tells how many it finds, and keeps the page', async () => {
      answerSets(() => found(2));
      await renderWithTooltips(LibraryFilterView, { children: timeline });
      await fireEvent.click(document.querySelector('[data-n5-photos-search]')!);
      const field = screen.getByRole('searchbox', { name: 'Search photos' }) as HTMLInputElement;
      await fireEvent.input(field, { target: { value: 'Iceland sunset' } });

      await expect
        .poll(() =>
          [...document.querySelectorAll('[data-n5-search-chips] [data-n5-query-chip]')].map((chip) =>
            chip.textContent?.replaceAll(/\s+/g, ' ').trim(),
          ),
        )
        .toEqual(['Where Iceland', 'What sunset']);
      await expect
        .poll(() => document.querySelector('[data-n5-search-found]')?.textContent?.trim())
        .toBe('1 photos · 1 videos · 2013–2014');
      expect(sets().at(-1)).toMatchObject({ places: ['Iceland'], text: 'sunset' });

      await fireEvent.submit(field.form!);
      await expect.poll(() => goto.mock.calls.at(-1)?.[0]).toBe('/photos?q=Iceland+sunset');
      // the timeline stays
      expect(screen.getByTestId('timeline')).toBeInTheDocument();
    });

    it('found nothing, tells what to take away to find some', async () => {
      answerSets((body) =>
        body.places
          ? found(0, [
              { field: 'places', count: 5 },
              { field: 'text', count: 0 },
            ])
          : found(5),
      );
      await renderWithTooltips(LibraryFilterView, { children: timeline });
      await fireEvent.click(document.querySelector('[data-n5-photos-search]')!);
      const field = screen.getByRole('searchbox', { name: 'Search photos' }) as HTMLInputElement;
      await fireEvent.input(field, { target: { value: 'Iceland sunset' } });

      await expect
        .poll(() => document.querySelector('[data-n5-search-relax="places"]')?.textContent, { timeout: 3000 })
        .toBe('Without “Iceland”: 5 items');
      const without = document.querySelector<HTMLButtonElement>('[data-n5-search-relax="places"]')!;
      expect(document.querySelector('[data-n5-search-relax="text"]')).toBeNull();
      await fireEvent.click(without);
      expect(field.value).toBe('sunset');
    });

    it("shows the search's chips and the filters under the title, each with its cross", async () => {
      answerSets(() => found(2));
      setPath('/photos?color=dlog&q=Iceland');
      await renderWithTooltips(LibraryFilterView, { children: timeline });

      await expect
        .poll(() =>
          [...document.querySelectorAll('[data-n5-search-chip] [data-n5-query-chip]')].map((chip) =>
            chip.textContent?.replaceAll(/\s+/g, ' ').trim(),
          ),
        )
        .toEqual(['Where Iceland', 'D-Log']);
      // filtered on a phone, the timeline stays (only what is found: the set)
      expect(screen.getByTestId('timeline')).toBeInTheDocument();
      await expect.poll(() => sets().at(-1)).toMatchObject({ places: ['Iceland'], ids: ['dlog-new', 'dlog-old'] });

      await fireEvent.click(screen.getByRole('button', { name: 'Remove D-Log' }));
      await expect.poll(() => goto.mock.calls.at(-1)?.[0]).toBe('/photos?q=Iceland');
      await fireEvent.click(screen.getByRole('button', { name: 'Remove Iceland' }));
      await expect.poll(() => goto.mock.calls.at(-1)?.[0]).toBe('/photos?color=dlog');
    });
  });

  it('selects all the results, not the timeline, while filtered', async () => {
    const upstream = createRawSnippet(() => ({ render: () => '<button>upstream select all</button>' }));
    await renderWithTooltips(LibrarySelectAll, { children: upstream });
    expect(screen.getByRole('button', { name: 'upstream select all' })).toBeInTheDocument();

    libraryFilter.filtered = true;
    libraryFilter.results = [assets['dlog-new'], assets['dlog-old']];
    await expect
      .poll(() => [...document.querySelectorAll('button')].map((button) => button.getAttribute('aria-label')))
      .toContain('select_all');
    await fireEvent.click(document.querySelector('button[aria-label="select_all"]')!);

    expect(assetMultiSelectManager.assets.map(({ id }) => id).toSorted()).toEqual(['dlog-new', 'dlog-old']);
    await expect
      .poll(() => [...document.querySelectorAll('button')].map((button) => button.getAttribute('aria-label')))
      .toContain('unselect_all');
  });
});
