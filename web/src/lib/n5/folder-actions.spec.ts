import { createAlbumInFolder, moveAlbumToFolder, renameFolder } from '#lib/n5/folder-actions.ts';
import { albumOrder, openAlbumFolders } from '#lib/n5/sidebar-albums.svelte.ts';
import { getAllAlbumsQuery } from '#lib/queries/album.query.ts';
import { queryClient } from '#lib/queries/client.ts';
import { factory } from '#test/unit/factories.ts';
import { resetPage } from '#test/unit/mocks/app-state.svelte.ts';
import { MockRouter } from '#test/unit/mocks/router.ts';
import * as sdk from '@immich/sdk';
import { get } from 'svelte/store';

vi.mock('@immich/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@immich/sdk')>()),
  createAlbum: vi.fn(),
  getAllAlbums: vi.fn(),
  updateAlbumInfo: vi.fn(),
}));
// n5: the upstream test fixtures dispatch requests by OpenAPI operation; these specs mock the SDK calls they need
const sdkMock = vi.mocked(sdk);

let router: MockRouter;
beforeEach(async () => {
  router = new MockRouter();
  router.setup();
  await router.goto('/photos');
});
afterEach(() => {
  router.teardown();
  resetPage();
});

describe('folder actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    openAlbumFolders.set([]);
    albumOrder.value = undefined;
    sdkMock.updateAlbumInfo.mockImplementation(({ id, updateAlbumDto }) =>
      Promise.resolve(factory.album({ id, albumName: updateAlbumDto.albumName })),
    );
  });

  it('moves an album by renaming it, and refreshes the sidebar', async () => {
    const album = factory.album({ albumName: 'Traveling / 2020.12北国' });
    const key = getAllAlbumsQuery().queryKey;
    queryClient.setQueryData(key, [album]);

    const moved = await moveAlbumToFolder(album, '旅行/亚洲');

    expect(sdkMock.updateAlbumInfo).toHaveBeenCalledWith({
      id: album.id,
      updateAlbumDto: { albumName: '旅行 / 亚洲 / 2020.12北国' },
    });
    expect(moved?.albumName).toBe('旅行 / 亚洲 / 2020.12北国');
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    expect(get(openAlbumFolders)).toEqual(['旅行', '旅行 / 亚洲']);
  });

  it('does nothing when the album is already in that folder', async () => {
    const album = factory.album({ albumName: 'Traveling / 2020.12北国' });

    await moveAlbumToFolder(album, 'Traveling');

    expect(sdkMock.updateAlbumInfo).not.toHaveBeenCalled();
  });

  it('renames a folder for every album inside it and keeps it open', async () => {
    const albums = [
      factory.album({ albumName: 'Events / 2018.3聚会 / 聚会当天' }),
      factory.album({ albumName: 'Events / 2021.5露营' }),
      factory.album({ albumName: 'Events 2 / x' }),
      factory.album({ albumName: 'Vlogs' }),
    ];
    openAlbumFolders.set(['Events', 'Events / 2018.3聚会', 'Traveling']);

    const count = await renameFolder(albums, 'Events', ' 活动 ');

    expect(count).toBe(2);
    expect(sdkMock.updateAlbumInfo.mock.calls.map(([{ updateAlbumDto }]) => updateAlbumDto.albumName)).toEqual([
      '活动 / 2018.3聚会 / 聚会当天',
      '活动 / 2021.5露营',
    ]);
    expect(get(openAlbumFolders)).toEqual(['活动', '活动 / 2018.3聚会', 'Traveling']);
  });

  it('keeps the custom order of a renamed folder', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}'));
    vi.stubGlobal('fetch', fetchMock);
    albumOrder.value = { '': ['folder:Events', 'album:v'], Events: ['album:b', 'album:a'] };

    await renameFolder([factory.album({ albumName: 'Events / x' })], 'Events', '活动');

    expect(albumOrder.value).toEqual({ '': ['folder:活动', 'album:v'], 活动: ['album:b', 'album:a'] });
    expect(fetchMock).toHaveBeenCalledWith('/api/n5/album-order', expect.objectContaining({ method: 'PUT' }));
    vi.unstubAllGlobals();
  });

  it('renames a subfolder in place', async () => {
    const albums = [factory.album({ albumName: 'Events / 2018.3聚会 / 聚会当天' })];

    await renameFolder(albums, 'Events / 2018.3聚会', '聚会');

    expect(sdkMock.updateAlbumInfo).toHaveBeenCalledWith(
      expect.objectContaining({ updateAlbumDto: { albumName: 'Events / 聚会 / 聚会当天' } }),
    );
  });

  it('creates an album inside a folder and opens it', async () => {
    const created = factory.album({ albumName: 'Traveling / 2015.11 青岚' });
    sdkMock.createAlbum.mockResolvedValue(created);

    await createAlbumInFolder('Traveling', ' 2015.11 青岚 ');

    expect(sdkMock.createAlbum).toHaveBeenCalledWith({
      createAlbumDto: { albumName: 'Traveling / 2015.11 青岚', assetIds: undefined },
    });
    expect(router.url.pathname).toBe(`/albums/${created.id}`);
  });
});
