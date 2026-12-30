import FootageNav from '#lib/n5/FootageNav.svelte';
import { collections } from '#lib/n5/collection/collections.svelte.ts';
import { footageSpaces } from '#lib/n5/footage-spaces.svelte.ts';
import { renderWithTooltips } from '#test/unit/helpers.ts';
import { screen } from '#test/unit/n5/dom.ts';
import { tick } from 'svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/photos') } }));

const space = { id: 'space-1', name: '素材', ownerUserId: 'internal-user', folders: [] };

describe('FootageNav', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    footageSpaces.spaces = undefined;
    collections.list = undefined;
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('links to all footage once you are in a footage space', async () => {
    footageSpaces.spaces = [space];

    await renderWithTooltips(FootageNav, {});

    expect(screen.getByText('Footage')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All footage' })).toHaveAttribute('href', '/footage');
    // memory cards are imported into the photo library, from the edit section
    expect(screen.queryByRole('link', { name: 'Import memory card' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Footage settings' })).toHaveAttribute('href', '/footage/settings');
  });

  it('shows nothing when you are in no footage space', async () => {
    footageSpaces.spaces = [];

    await renderWithTooltips(FootageNav, {});

    expect(screen.queryByText('Footage')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'All footage' })).not.toBeInTheDocument();
  });

  it('loads your footage spaces from the server', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: () => Promise.resolve([space]) });

    await renderWithTooltips(FootageNav, {});
    for (let i = 0; i < 4; i++) {
      await tick();
    }

    expect(fetchMock).toHaveBeenCalledWith('/api/n5/spaces');
    expect(screen.getByRole('link', { name: 'All footage' })).toBeInTheDocument();
  });

  it('lists your collections under Collections', async () => {
    footageSpaces.spaces = [space];
    collections.list = [
      {
        id: 'c1',
        name: '海岸徒步精选',
        coverAssetId: null,
        footageCount: 12,
        photoCount: 3,
        durationMs: 0,
        updatedAt: '2015-11-15T00:00:00.000Z',
      },
    ];

    await renderWithTooltips(FootageNav, {});

    expect(screen.getByRole('link', { name: 'Collections' })).toHaveAttribute('href', '/footage/collections');
    expect(screen.getByRole('link', { name: '海岸徒步精选 15' })).toHaveAttribute('href', '/footage/collections/c1');
    expect(screen.getByRole('button', { name: 'New collection' })).toBeInTheDocument();
  });

  it('loads your collections once you are in a footage space', async () => {
    footageSpaces.spaces = [space];
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve([]) });

    await renderWithTooltips(FootageNav, {});
    for (let i = 0; i < 4; i++) {
      await tick();
    }

    expect(fetchMock).toHaveBeenCalledWith('/api/n5/collections', { method: 'GET' });
  });
});
