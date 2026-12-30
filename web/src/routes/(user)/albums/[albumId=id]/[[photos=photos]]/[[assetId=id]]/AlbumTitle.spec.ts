import { factory } from '#test/unit/factories.ts';
import { fireEvent, screen } from '#test/unit/n5/dom.ts';
import * as sdk from '@immich/sdk';
import { tick } from 'svelte';
import { render } from 'vitest-browser-svelte';
import AlbumTitle from './AlbumTitle.svelte';

vi.mock('@immich/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@immich/sdk')>()),
  createAlbum: vi.fn(),
  getAllAlbums: vi.fn(),
  updateAlbumInfo: vi.fn(),
}));
// n5: the upstream test fixtures dispatch requests by OpenAPI operation; these specs mock the SDK calls they need
const sdkMock = vi.mocked(sdk);

// n5: albums in folders are named "Folder / Subfolder / Album"; the title shows the album's own name and its folder path
describe('AlbumTitle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sdkMock.updateAlbumInfo.mockImplementation(({ id, updateAlbumDto }) =>
      Promise.resolve(factory.album({ id, albumName: updateAlbumDto.albumName })),
    );
  });

  // Amber: the folder path is the breadcrumb of the album's header (BackLinks), not a line under the title
  it("shows only the album's own name", async () => {
    await render(AlbumTitle, { id: 'a1', albumName: 'Events / 2018.3聚会 / 聚会当天', isEditor: true });

    expect(screen.getByRole('textbox')).toHaveValue('聚会当天');
    expect(screen.queryByText('Events › 2018.3聚会')).toBeNull();
  });

  it('renames only the album, keeping it in its folder', async () => {
    await render(AlbumTitle, { id: 'a1', albumName: 'Traveling / 2020.12北国', isEditor: true });

    const input = screen.getByRole('textbox');
    await fireEvent.input(input, { target: { value: '2020.12 札幌' } });
    await fireEvent.blur(input);
    await tick();

    expect(sdkMock.updateAlbumInfo).toHaveBeenCalledWith({
      id: 'a1',
      updateAlbumDto: { albumName: 'Traveling / 2020.12 札幌' },
    });
  });

  it('keeps albums outside folders as they were', async () => {
    await render(AlbumTitle, { id: 'a1', albumName: 'Vlogs', isEditor: false });

    expect(screen.getByText('Vlogs')).toBeInTheDocument();
    expect(screen.queryByText(/›/)).not.toBeInTheDocument();
  });
});
