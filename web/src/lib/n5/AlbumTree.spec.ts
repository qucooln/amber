import AlbumTree from '#lib/n5/AlbumTree.svelte';
import { albumOrder, openAlbumFolders, sidebarAlbums } from '#lib/n5/sidebar-albums.svelte.ts';
import { getAllAlbumsQuery, invalidateAlbums } from '#lib/queries/album.query.ts';
import { queryClient } from '#lib/queries/client.ts';
import { factory } from '#test/unit/factories.ts';
import { renderWithTooltips } from '#test/unit/helpers.ts';
import { resetPage } from '#test/unit/mocks/app-state.svelte.ts';
import { MockRouter } from '#test/unit/mocks/router.ts';
import { fireEvent, screen } from '#test/unit/n5/dom.ts';
import * as sdk from '@immich/sdk';
import { modalManager } from '@immich/ui';
import { tick } from 'svelte';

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

const reunion = factory.album({ albumName: 'Events / 2018.3聚会 / 聚会当天' });
const party = factory.album({ albumName: 'Events / 2021.5露营' });
const vlogs = factory.album({ albumName: 'Vlogs' });

const settle = async () => {
  await vi.waitFor(() => expect(sidebarAlbums.albums).toBeDefined());
  await tick();
};

const fetchMock = vi.fn();
const savedOrder = () => {
  const call = fetchMock.mock.calls.findLast(([, init]) => init?.method === 'PUT');
  return call ? (JSON.parse(call[1].body) as { order: Record<string, string[]> }).order : undefined;
};
// rows are 40px high, starting at the top of the viewport
const rowRect = () =>
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    top: 0,
    bottom: 40,
    height: 40,
    left: 0,
    right: 200,
    width: 200,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect);

// drag the handle of Vlogs in reorder mode and let go over `target` at `clientY` (rows are 0-40px, see rowRect)
const dragVlogs = async (target: Element, clientY: number) => {
  document.elementFromPoint = vi.fn(() => target);
  const handle = screen.getByRole('button', { name: 'Drag to reorder Vlogs' });
  await fireEvent.pointerDown(handle, { pointerId: 1, clientY: 60 });
  await fireEvent.pointerMove(handle, { pointerId: 1, clientY });
  await fireEvent.pointerUp(handle, { pointerId: 1, clientY });
  await settle();
};
const row = (name: RegExp) => screen.getByRole('button', { name }).closest('[data-n5-row]')!;

describe('AlbumTree', () => {
  beforeEach(() => {
    localStorage.clear();
    openAlbumFolders.set([]);
    queryClient.removeQueries({ queryKey: getAllAlbumsQuery().queryKey });
    sidebarAlbums.albums = undefined;
    albumOrder.value = {};
    fetchMock.mockReset().mockResolvedValue(new Response('{}'));
    vi.stubGlobal('fetch', fetchMock);
    vi.clearAllMocks();
    vi.restoreAllMocks();
    sdkMock.updateAlbumInfo.mockImplementation(({ id, updateAlbumDto }) =>
      Promise.resolve(factory.album({ id, albumName: updateAlbumDto.albumName })),
    );
    sdkMock.getAllAlbums.mockResolvedValue([reunion, party, vlogs]);
  });

  it('shows every top level folder and album, and opens folders level by level', async () => {
    await renderWithTooltips(AlbumTree, {});
    await settle();

    expect(screen.getByRole('link', { name: 'Vlogs' })).toHaveAttribute('href', `/albums/${vlogs.id}`);
    const events = screen.getByRole('button', { name: /Events/ });
    expect(events).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: '2021.5露营' })).not.toBeInTheDocument();

    await fireEvent.click(events);
    expect(events).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: '2021.5露营' })).toHaveAttribute('href', `/albums/${party.id}`);
    expect(screen.queryByRole('link', { name: '聚会当天' })).not.toBeInTheDocument();

    await fireEvent.click(screen.getByRole('button', { name: /2018\.3聚会/ }));
    expect(screen.getByRole('link', { name: '聚会当天' })).toHaveAttribute('href', `/albums/${reunion.id}`);

    await fireEvent.click(events);
    expect(screen.queryByRole('link', { name: '2021.5露营' })).not.toBeInTheDocument();
  });

  it('opens the folders of the album being viewed and marks it as current', async () => {
    await router.goto(`/albums/${reunion.id}`);

    await renderWithTooltips(AlbumTree, {});
    await settle();

    expect(screen.getByRole('link', { name: '聚会当天' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Vlogs' })).not.toHaveAttribute('aria-current');
  });

  it('reloads the albums after one is created', async () => {
    await renderWithTooltips(AlbumTree, {});
    await settle();
    expect(sdkMock.getAllAlbums).toHaveBeenCalledTimes(1);

    const created = factory.album({ albumName: 'Traveling / 2025.04 海湾' });
    sdkMock.getAllAlbums.mockResolvedValue([reunion, party, vlogs, created]);
    await invalidateAlbums();
    await settle();

    expect(sdkMock.getAllAlbums).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(screen.getByRole('button', { name: /Traveling/ })).toBeInTheDocument());
  });

  it('renames a folder from its menu', async () => {
    vi.spyOn(modalManager, 'show').mockResolvedValue('活动' as never);
    await renderWithTooltips(AlbumTree, {});
    await settle();

    await fireEvent.click(screen.getAllByRole('button', { name: 'Folder options' })[0]);
    await fireEvent.click(screen.getByText('Rename folder'));
    await settle();

    await vi.waitFor(() => expect(sdkMock.updateAlbumInfo).toHaveBeenCalledTimes(2));
    expect(modalManager.show).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ value: 'Events' }));
    expect(
      sdkMock.updateAlbumInfo.mock.calls
        .map(([{ updateAlbumDto }]) => updateAlbumDto.albumName)
        .sort((a, b) => a!.localeCompare(b!)),
    ).toEqual(['活动 / 2018.3聚会 / 聚会当天', '活动 / 2021.5露营']);
  });

  it('creates an album inside a folder from its menu', async () => {
    vi.spyOn(modalManager, 'show').mockResolvedValue('2015.11 青岚' as never);
    sdkMock.createAlbum.mockResolvedValue(factory.album({ albumName: 'Events / 2015.11 青岚' }));
    await renderWithTooltips(AlbumTree, {});
    await settle();

    await fireEvent.click(screen.getAllByRole('button', { name: 'Folder options' })[0]);
    await fireEvent.click(screen.getByText('New album in this folder'));
    await settle();

    await vi.waitFor(() => expect(router.url.pathname).toMatch(/^\/albums\//));
    expect(sdkMock.createAlbum).toHaveBeenCalledWith({
      createAlbumDto: { albumName: 'Events / 2015.11 青岚', assetIds: undefined },
    });
  });

  it('keeps the folders above the albums whatever order was saved', async () => {
    albumOrder.value = { '': [`album:${vlogs.id}`, 'folder:Events'] };
    await renderWithTooltips(AlbumTree, {});
    await settle();

    const vlogsLink = screen.getByRole('link', { name: 'Vlogs' });
    const events = screen.getByRole('button', { name: /^Events/ });
    expect(vlogsLink.compareDocumentPosition(events)).toBe(Node.DOCUMENT_POSITION_PRECEDING);
  });

  it('cannot drag anything outside reorder mode', async () => {
    await renderWithTooltips(AlbumTree, {});
    await settle();

    expect(document.querySelectorAll('[draggable="true"]')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /^Drag to reorder/ })).not.toBeInTheDocument();
  });

  it('reorders with the drag handles in reorder mode', async () => {
    await renderWithTooltips(AlbumTree, {});
    await settle();

    await fireEvent.click(screen.getByRole('button', { name: 'Reorder' }));
    expect(screen.queryByRole('link', { name: 'Vlogs' })).not.toBeInTheDocument();

    rowRect();
    await dragVlogs(row(/^Events/), 35);
    expect(savedOrder()).toEqual({ '': ['folder:Events', `album:${vlogs.id}`] });

    await dragVlogs(row(/^Events/), 2);
    expect(savedOrder()).toEqual({ '': [`album:${vlogs.id}`, 'folder:Events'] });
    expect(sdkMock.updateAlbumInfo).not.toHaveBeenCalled();

    await fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('link', { name: 'Vlogs' })).toBeInTheDocument();
  });

  it('moves an album into a folder by dropping it on the middle of the folder in reorder mode', async () => {
    await renderWithTooltips(AlbumTree, {});
    await settle();
    await fireEvent.click(screen.getByRole('button', { name: 'Reorder' }));

    rowRect();
    await dragVlogs(row(/^Events/), 20);

    expect(sdkMock.updateAlbumInfo).toHaveBeenCalledWith({
      id: vlogs.id,
      updateAlbumDto: { albumName: 'Events / Vlogs' },
    });
  });
});
