import { factory } from '#test/unit/factories.ts';
import { getTimeBuckets, searchAssets } from '@immich/sdk';
import { render } from 'vitest-browser-svelte';
import { inspectorOpen } from '../desk/inspector-state.ts';
import AlbumAside from './AlbumAside.svelte';
import { albumSummary } from './album-summary.ts';

vi.mock('@immich/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@immich/sdk')>()),
  getTimeBuckets: vi.fn(),
  searchAssets: vi.fn(),
}));
vi.mock('./album-summary.ts', () => ({ albumSummary: vi.fn() }));
vi.mock('#lib/stores/media-query-manager.svelte.ts', () => ({ mediaQueryManager: { maxMd: false } }));

describe('AlbumAside', () => {
  const album = factory.album({ albumName: 'Traveling / Hefei', assetCount: 300 });

  beforeEach(() => {
    vi.clearAllMocks();
    inspectorOpen.set(true);
    vi.mocked(getTimeBuckets).mockResolvedValue([]);
    vi.mocked(albumSummary).mockResolvedValue({
      count: 300,
      bytes: 123,
      from: null,
      to: null,
      types: [
        { type: 'photo', count: 298 },
        { type: 'live', count: 2 },
      ],
      places: [{ label: 'Hefei', count: 300 }],
      cameras: [{ label: 'iPhone 15 Pro Max', key: 'iPhone 15PM', count: 15 }],
    });
  });

  it('scopes the one bounded lookup to this album and labels a partial sample', async () => {
    const person = factory.person({ name: 'Alex' });
    const asset = factory.asset({ people: [person], thumbhash: '1QcSHQRnh493V4dIh4eXh1h4kJUI' });
    vi.mocked(searchAssets).mockResolvedValue({
      assets: { count: 1, items: [asset], nextCursor: 'next', nextPage: null },
    });
    await render(AlbumAside, { album, isEditor: true });
    await vi.waitFor(() =>
      expect(document.querySelector('[data-n5-album-stat="people"]')?.textContent).toContain('Alex'),
    );
    expect(searchAssets).toHaveBeenCalledTimes(1);
    expect(vi.mocked(searchAssets).mock.calls[0][0].metadataSearchDto).toMatchObject({
      filter: { albumIds: { any: [album.id] } },
      size: 256,
      withPeople: true,
    });
    expect(document.querySelector('[data-n5-ins-tones] small')?.textContent).toContain('1');
    expect(document.querySelector('[data-n5-ins-row="type:video"]')?.hasAttribute('disabled')).toBe(true);
    expect(document.querySelector('[data-n5-ins-row="type:live"]')?.textContent).toContain('2');
    expect(document.querySelector('[data-n5-album-stat="cameras"] a')?.getAttribute('href')).toContain(
      'album=' + album.id + '&camera=iPhone+15+Pro+Max',
    );
  });

  it('does not show people or colors if the SDK request is unavailable', async () => {
    vi.mocked(searchAssets).mockRejectedValue(new Error('Unavailable'));
    await render(AlbumAside, { album });
    await vi.waitFor(() => expect(document.querySelector('[data-n5-album-stat="places"]')).not.toBeNull());
    expect(document.querySelector('[data-n5-album-stat="people"]')).toBeNull();
    expect(document.querySelector('[data-n5-ins-tones]')).toBeNull();
  });
});
