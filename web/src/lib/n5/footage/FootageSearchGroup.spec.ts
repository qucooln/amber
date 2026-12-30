import { factory } from '#test/unit/factories.ts';
import { AssetTypeEnum } from '@immich/sdk';
import { render } from 'vitest-browser-svelte';
import { footageSpaces } from '../footage-spaces.svelte.ts';
import FootageSearchGroup from './FootageSearchGroup.svelte';

const INTERNAL = 'internal-user';
const clip = factory.asset({
  id: 'clip',
  ownerId: INTERNAL,
  type: AssetTypeEnum.Video,
  originalFileName: 'DJI_0152.MP4',
});
const json = (body: unknown) => Response.json(body);

describe('FootageSearchGroup', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    footageSpaces.spaces = [{ id: 'space-1', name: '素材', ownerUserId: INTERNAL, folders: [] }];
    fetchMock = vi.fn((url: string) => {
      if (url === '/api/n5/footage/search') {
        return Promise.resolve(json({ assetIds: ['clip'] }));
      }
      if (url === '/api/n5/footage/assets') {
        return Promise.resolve(json([clip]));
      }
      return Promise.resolve(json([]));
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    footageSpaces.spaces = undefined;
  });

  it('shows the matching footage, linking to all of it on the footage page', async () => {
    await render(FootageSearchGroup, { query: ' 海边 ' });

    await expect.poll(() => document.querySelector('[data-n5-footage-search] img')).toBeTruthy();
    const search = fetchMock.mock.calls.find(([url]) => url === '/api/n5/footage/search')!;
    expect(JSON.parse(search[1].body as string)).toMatchObject({ query: '海边', limit: 12 });
    const links = [...document.querySelectorAll('[data-n5-footage-search] a')].map((link) => link.getAttribute('href'));
    expect(new Set(links)).toEqual(new Set([`/footage?q=${encodeURIComponent('海边')}`]));
  });

  it('stays out of searches without words', async () => {
    await render(FootageSearchGroup, { query: undefined });

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(document.querySelector('[data-n5-footage-search]')).toBeNull();
  });

  it('stays out when you are in no footage space', async () => {
    footageSpaces.spaces = [];

    await render(FootageSearchGroup, { query: '海边' });

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/n5/footage/search')).toBe(false);
    expect(document.querySelector('[data-n5-footage-search]')).toBeNull();
  });
});
