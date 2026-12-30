import FootageTimeline from '#lib/n5/FootageTimeline.svelte';
import { factory } from '#test/unit/factories.ts';
import { renderWithTooltips } from '#test/unit/helpers.ts';
import { screen } from '#test/unit/n5/dom.ts';
import { setPath, useNavigation } from '#test/unit/n5/navigation.ts';
import { AssetTypeEnum } from '@immich/sdk';
import type { Mock } from 'vitest';
import type { FootageItem } from './footage/footage-filter.ts';

const goto = useNavigation('/footage?color=dlog');

const INTERNAL = 'internal-user';
const space = { id: 'space-1', name: '素材', ownerUserId: INTERNAL, folders: [] };

const item = (overrides: Partial<FootageItem>): FootageItem => ({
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

const items = [
  item({ id: 'dlog-new', takenAt: '2015-10-17T19:20:28.000Z' }),
  item({ id: 'hlg', color: 'hlg' }),
  item({ id: 'dlog-old', takenAt: '2015-09-21T19:26:03.000Z' }),
];
const clips = Object.fromEntries(
  items.map(({ id }) => [id, factory.asset({ id, ownerId: INTERNAL, type: AssetTypeEnum.Video, isFavorite: false })]),
);

const json = (body: unknown) => Response.json(body);

describe('FootageTimeline with a filter in the address', () => {
  let fetchMock: Mock<(url: string, init?: RequestInit) => Promise<Response>>;

  beforeEach(() => {
    fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/n5/spaces/space-1/footage') {
        return Promise.resolve(json(items));
      }
      if (url === '/api/n5/footage/assets') {
        const { assetIds } = JSON.parse(init!.body as string) as { assetIds: string[] };
        return Promise.resolve(json(assetIds.map((id) => clips[id])));
      }
      return Promise.resolve(json([]));
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the matching clips, newest first, with their badges', async () => {
    await renderWithTooltips(FootageTimeline, { spaces: [space] });

    await expect.poll(() => screen.queryByText('2 clips')).toBeInTheDocument();
    const assetsCall = fetchMock.mock.calls.find(([url]) => url === '/api/n5/footage/assets')!;
    expect(JSON.parse(assetsCall[1]!.body as string)).toEqual({ assetIds: ['dlog-new', 'dlog-old'] });
    await expect.poll(() => document.querySelectorAll('[data-n5-footage-badge]').length).toBe(2);
  });

  it('keeps the search rank and applies the other filters to it', async () => {
    setPath('/footage?q=%E6%B5%B7%E8%BE%B9&color=dlog');
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/n5/spaces/space-1/footage') {
        return Promise.resolve(json(items));
      }
      if (url === '/api/n5/footage/search') {
        return Promise.resolve(json({ assetIds: ['dlog-old', 'hlg', 'dlog-new'] }));
      }
      if (url === '/api/n5/footage/assets') {
        const { assetIds } = JSON.parse(init!.body as string) as { assetIds: string[] };
        return Promise.resolve(json(assetIds.map((id) => clips[id])));
      }
      return Promise.resolve(json([]));
    });

    await renderWithTooltips(FootageTimeline, { spaces: [space] });

    await expect.poll(() => screen.queryByText('2 clips')).toBeInTheDocument();
    const searchCall = fetchMock.mock.calls.find(([url]) => url === '/api/n5/footage/search')!;
    expect(JSON.parse(searchCall[1]!.body as string)).toMatchObject({ query: '海边', spaceId: 'space-1' });
    const assetsCall = fetchMock.mock.calls.find(([url]) => url === '/api/n5/footage/assets')!;
    expect(JSON.parse(assetsCall[1]!.body as string)).toEqual({ assetIds: ['dlog-old', 'dlog-new'] });
  });

  it('writes a changed filter into the address, keeping the page', async () => {
    await renderWithTooltips(FootageTimeline, { spaces: [space] });
    await expect.poll(() => screen.queryByText('2 clips')).toBeInTheDocument();

    screen.getByRole('button', { name: 'Clear all' }).click();

    await expect.poll(() => goto.mock.calls.at(-1)?.[0]).toBe('/footage');
  });
});
