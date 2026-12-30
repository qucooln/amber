import { albumOrder, loadAlbumOrder, saveAlbumOrder } from './sidebar-albums.svelte';

describe('album order storage', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    albumOrder.value = undefined;
  });

  afterAll(() => vi.unstubAllGlobals());

  it('loads the order saved on the server', async () => {
    fetchMock.mockResolvedValue(Response.json({ order: { '': ['album:a1'] } }));

    await loadAlbumOrder();

    expect(fetchMock).toHaveBeenCalledWith('/api/n5/album-order');
    expect(albumOrder.value).toEqual({ '': ['album:a1'] });
  });

  it('falls back to the default order when the server has none to give', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 404 }));

    await loadAlbumOrder();

    expect(albumOrder.value).toEqual({});
  });

  it('shows the new order at once and saves it on the server', async () => {
    fetchMock.mockResolvedValue(Response.json({ order: {} }));

    const saving = saveAlbumOrder({ '': ['folder:Traveling'] });
    expect(albumOrder.value).toEqual({ '': ['folder:Traveling'] });
    await saving;

    expect(fetchMock).toHaveBeenCalledWith('/api/n5/album-order', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order: { '': ['folder:Traveling'] } }),
    });
  });
});
