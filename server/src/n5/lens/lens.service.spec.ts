import { N5LensRepository } from 'src/n5/lens/lens.repository.js';
import { N5LensService } from 'src/n5/lens/lens.service.js';
import { N5LibrarySetService } from 'src/n5/library/library-set.service.js';
import { factory } from 'test/small.factory.js';

describe(N5LensService.name, () => {
  const repository = { rows: vi.fn(), saverRows: vi.fn(), saverAlbums: vi.fn() };
  const setService = { idsOf: vi.fn() };
  const sut = new N5LensService(
    repository as unknown as N5LensRepository,
    setService as unknown as N5LibrarySetService,
  );
  const auth = factory.auth();

  it("reads the user's own timeline and lays its years out in the slots asked for", async () => {
    repository.rows.mockResolvedValue(
      Array.from({ length: 30 }, (_, i) => ({
        id: `a${i}`,
        thumbhash: null,
        favorite: false,
        rating: 0,
        at: `2024-05-${String(1 + (i % 28)).padStart(2, '0')}T10:00:00.000`,
      })),
    );
    const { years, rings } = await sut.overview(auth, { slots: 21, ring: 0 });
    expect(repository.rows).toHaveBeenCalledWith(auth.user.id, undefined);
    expect(years).toEqual([expect.objectContaining({ year: 2024, count: 30 })]);
    expect(years[0].reps).toHaveLength(21);
    expect(rings[0].year).toBe(2024);
  });

  it("shows only a filtered page's photos", async () => {
    repository.rows.mockResolvedValue([]);
    setService.idsOf.mockReturnValue(['a1', 'a2']);
    const set = 'f'.repeat(32);
    await sut.overview(auth, { slots: 21, ring: 0, set });
    expect(setService.idsOf).toHaveBeenCalledWith(auth, set);
    expect(repository.rows).toHaveBeenCalledWith(auth.user.id, ['a1', 'a2']);
  });

  it('marks only videos and carries mixed album membership and the last visible cursor across pages', async () => {
    const set = 'f'.repeat(32);
    setService.idsOf.mockReturnValue(['one', 'two']);
    repository.saverRows.mockResolvedValue(
      Array.from({ length: 8193 }, (_, i) => ({
        id: String(i),
        at: '2026-12-19T17:07',
        fav: true,
        video: i >= 8191,
        hash: null,
        width: 400,
        height: 300,
        city: 'Hefei',
        country: 'China',
      })),
    );
    const albums = [{ id: 'trip', name: 'Weekend', assets: ['0', '8191'] }];
    repository.saverAlbums.mockResolvedValue(albums);
    const page = await sut.saver(auth, { set, after: 'cursor' });
    expect(setService.idsOf).toHaveBeenCalledWith(auth, set);
    expect(repository.saverRows).toHaveBeenCalledWith(auth.user.id, ['one', 'two'], 'cursor', 8193);
    expect(page.next).toBe('8191');
    expect(page.photos).toHaveLength(8192);
    expect(page.photos[0]).toEqual(['0', '2026-12-19T17:07', true, null, 400, 300, 'Hefei', 'China']);
    expect(page.photos.at(-1)).toEqual(['8191', '2026-12-19T17:07', true, null, 400, 300, 'Hefei', 'China', 1]);
    expect(repository.saverAlbums).toHaveBeenCalledWith(
      auth.user.id,
      page.photos.map(([id]) => id),
    );
    expect(page.albums).toEqual(albums);
  });

  it('never widens an empty set to the full timeline', async () => {
    setService.idsOf.mockReturnValue([]);
    repository.saverRows.mockResolvedValue([]);
    expect(await sut.saver(auth, { set: 'a'.repeat(32) })).toEqual({ photos: [], albums: [], next: undefined });
    expect(repository.saverRows).toHaveBeenCalledWith(auth.user.id, [], undefined, 8193);
  });
});
