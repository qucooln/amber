import MoveAlbumModal from '#lib/n5/MoveAlbumModal.svelte';
import { sidebarAlbums } from '#lib/n5/sidebar-albums.svelte.ts';
import { factory } from '#test/unit/factories.ts';
import { fireEvent, screen } from '#test/unit/n5/dom.ts';
import * as sdk from '@immich/sdk';
import { tick } from 'svelte';
import { render } from 'vitest-browser-svelte';

vi.mock('@immich/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@immich/sdk')>()),
  createAlbum: vi.fn(),
  getAllAlbums: vi.fn(),
  updateAlbumInfo: vi.fn(),
}));
// n5: the upstream test fixtures dispatch requests by OpenAPI operation; these specs mock the SDK calls they need
const sdkMock = vi.mocked(sdk);

vi.mock('$app/navigation', async () => ({ ...(await import('#test/unit/mocks/app-navigation.ts')), goto: vi.fn() }));

const north = factory.album({ albumName: 'Traveling / 2020.12北国' });
const reunion = factory.album({ albumName: 'Events / 2018.3聚会 / 聚会当天' });

describe('MoveAlbumModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sidebarAlbums.albums = [north, reunion];
    sdkMock.updateAlbumInfo.mockImplementation(({ id, updateAlbumDto }) =>
      Promise.resolve(factory.album({ id, albumName: updateAlbumDto.albumName })),
    );
  });

  it('lists the top level and every folder, with the current folder selected', async () => {
    await render(MoveAlbumModal, { album: north, onClose: vi.fn() });
    await tick();

    const options = screen.getAllByRole('radio');
    expect(options.map((option) => (option as HTMLInputElement).value)).toEqual([
      '',
      'Events',
      'Events / 2018.3聚会',
      'Traveling',
    ]);
    expect(screen.getByRole('radio', { checked: true })).toHaveAttribute('value', 'Traveling');
  });

  it('moves the album into the chosen folder', async () => {
    const onClose = vi.fn();
    await render(MoveAlbumModal, { album: north, onClose });
    await tick();

    await fireEvent.click(screen.getAllByRole('radio')[2]);
    await fireEvent.submit(screen.getAllByRole('radio')[2].closest('form')!);
    await tick();

    expect(sdkMock.updateAlbumInfo).toHaveBeenCalledWith({
      id: north.id,
      updateAlbumDto: { albumName: 'Events / 2018.3聚会 / 2020.12北国' },
    });
    await vi.waitFor(() =>
      expect(onClose).toHaveBeenCalledWith(expect.objectContaining({ albumName: 'Events / 2018.3聚会 / 2020.12北国' })),
    );
  });

  it('moves the album into a newly typed folder', async () => {
    await render(MoveAlbumModal, { album: north, onClose: vi.fn() });
    await tick();

    await fireEvent.input(screen.getByRole('textbox'), { target: { value: '旅行/亚洲' } });
    await fireEvent.submit(screen.getByRole('textbox').closest('form')!);
    await tick();

    expect(sdkMock.updateAlbumInfo).toHaveBeenCalledWith({
      id: north.id,
      updateAlbumDto: { albumName: '旅行 / 亚洲 / 2020.12北国' },
    });
  });

  it('closes without renaming when the folder does not change', async () => {
    const onClose = vi.fn();
    await render(MoveAlbumModal, { album: north, onClose });
    await tick();

    await fireEvent.submit(screen.getAllByRole('radio')[0].closest('form')!);
    await tick();

    expect(sdkMock.updateAlbumInfo).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledWith();
  });
});
