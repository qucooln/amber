import {
  addToCollection,
  collections,
  createCollection,
  deleteCollection,
  formatDuration,
  getCollection,
  loadCollections,
  removeFromCollection,
  renameCollection,
  setCollectionCover,
} from '#lib/n5/collection/collections.svelte.ts';

const item = {
  id: 'c1',
  name: '海岸徒步精选',
  coverAssetId: 'clip',
  footageCount: 2,
  photoCount: 1,
  durationMs: 65_000,
  updatedAt: '2015-11-15T00:00:00.000Z',
};
const ok = (json: unknown) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(json) });

describe('collections', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    collections.list = undefined;
    fetchMock.mockReset();
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      url === '/api/n5/collections' && (init?.method ?? 'GET') === 'GET' ? ok([item]) : ok({}),
    );
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads your collections into the shared list', async () => {
    await expect(loadCollections()).resolves.toEqual([item]);

    expect(collections.list).toEqual([item]);
  });

  it('reads one collection', async () => {
    fetchMock.mockImplementation(() => ok({ ...item, assets: [] }));

    await expect(getCollection('c1')).resolves.toEqual({ ...item, assets: [] });
    expect(fetchMock).toHaveBeenCalledWith('/api/n5/collections/c1', expect.objectContaining({ method: 'GET' }));
  });

  it('fails on an error response', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404, json: () => Promise.resolve({}) });

    await expect(getCollection('c1')).rejects.toThrow('404');
  });

  it.each([
    ['creates', () => createCollection('海边航拍'), 'POST', '/api/n5/collections', { name: '海边航拍' }],
    ['renames', () => renameCollection('c1', '海岸'), 'PATCH', '/api/n5/collections/c1', { name: '海岸' }],
    ['sets the cover', () => setCollectionCover('c1', 'a1'), 'PATCH', '/api/n5/collections/c1', { coverAssetId: 'a1' }],
    [
      'adds',
      () => addToCollection('c1', ['a1', 'a2']),
      'PUT',
      '/api/n5/collections/c1/assets',
      { assetIds: ['a1', 'a2'] },
    ],
    [
      'removes',
      () => removeFromCollection('c1', ['a1']),
      'DELETE',
      '/api/n5/collections/c1/assets',
      { assetIds: ['a1'] },
    ],
  ])('%s and refreshes the shared list', async (_, action, method, url, body) => {
    await action();

    const call = fetchMock.mock.calls.find(([, init]) => init?.method === method);
    expect(call?.[0]).toBe(url);
    expect(JSON.parse(call?.[1].body)).toEqual(body);
    expect(collections.list).toEqual([item]);
  });

  it('deletes and refreshes the shared list', async () => {
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      init?.method === 'DELETE' ? Promise.resolve({ ok: true, status: 204 }) : ok([]),
    );

    await deleteCollection('c1');

    expect(fetchMock).toHaveBeenCalledWith('/api/n5/collections/c1', expect.objectContaining({ method: 'DELETE' }));
    expect(collections.list).toEqual([]);
  });

  it.each([
    [0, '0:00'],
    [20_000, '0:20'],
    [65_400, '1:05'],
    [3_723_000, '1:02:03'],
  ])('formats %d ms as %s', (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });
});
