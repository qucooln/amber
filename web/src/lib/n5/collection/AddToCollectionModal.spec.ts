import AddToCollectionModal from '#lib/n5/collection/AddToCollectionModal.svelte';
import { collections, type Collection } from '#lib/n5/collection/collections.svelte.ts';
import { fireEvent, screen } from '#test/unit/n5/dom.ts';
import { tick } from 'svelte';
import { render } from 'vitest-browser-svelte';

const make = (id: string, name: string): Collection => ({
  id,
  name,
  coverAssetId: null,
  footageCount: 1,
  photoCount: 0,
  durationMs: 1000,
  updatedAt: '2015-11-15T00:00:00.000Z',
});
const coastline = make('c1', '海岸徒步精选');
const sea = make('c2', '海边航拍');
const json = (value: unknown) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(value) });

const settle = async () => {
  for (let i = 0; i < 6; i++) {
    await tick();
  }
};

describe('AddToCollectionModal', () => {
  const fetchMock = vi.fn();
  const sent = (method: string) => fetchMock.mock.calls.filter(([, init]) => init?.method === method);

  beforeEach(() => {
    collections.list = [coastline, sea];
    fetchMock.mockReset();
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return json(make('c3', '新的'));
      }
      if (init?.method === 'PUT') {
        return json({ added: 2 });
      }
      return json([coastline, sea]);
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists your collections with the most recent one chosen', async () => {
    await render(AddToCollectionModal, { assetIds: ['a1'], onClose: vi.fn() });
    await tick();

    expect(screen.getAllByRole('radio').map((radio) => radio.closest('label')?.textContent?.trim())).toEqual([
      '海岸徒步精选',
      '海边航拍',
    ]);
    expect(screen.getByRole('radio', { checked: true })).toHaveAttribute('value', 'c1');
  });

  it('adds the selected items to the chosen collection', async () => {
    const onClose = vi.fn();
    await render(AddToCollectionModal, { assetIds: ['a1', 'a2'], onClose });
    await tick();

    await fireEvent.click(screen.getAllByRole('radio')[1]);
    await fireEvent.submit(screen.getAllByRole('radio')[1].closest('form')!);
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledWith({ collection: sea, added: 2 }));

    expect(sent('PUT').map(([url, init]) => [url, JSON.parse(init.body)])).toEqual([
      ['/api/n5/collections/c2/assets', { assetIds: ['a1', 'a2'] }],
    ]);
  });

  it('makes a new collection when you type a name', async () => {
    const onClose = vi.fn();
    await render(AddToCollectionModal, { assetIds: ['a1'], onClose });
    await tick();

    await fireEvent.input(screen.getByRole('textbox'), { target: { value: ' 新的 ' } });
    await fireEvent.submit(screen.getByRole('textbox').closest('form')!);
    await vi.waitFor(() =>
      expect(onClose).toHaveBeenCalledWith({ collection: expect.objectContaining({ id: 'c3' }), added: 2 }),
    );

    expect(JSON.parse(sent('POST')[0][1].body)).toEqual({ name: '新的' });
    expect(sent('PUT')[0][0]).toBe('/api/n5/collections/c3/assets');
  });

  it('loads your collections when they are not loaded yet', async () => {
    collections.list = undefined;

    await render(AddToCollectionModal, { assetIds: ['a1'], onClose: vi.fn() });
    await settle();

    expect(fetchMock).toHaveBeenCalledWith('/api/n5/collections', { method: 'GET' });
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.getByRole('radio', { checked: true })).toHaveAttribute('value', 'c1');
  });
});
