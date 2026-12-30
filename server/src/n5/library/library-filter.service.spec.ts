import { AssetType } from 'src/enum.js';
import { LibraryGroup, N5LibraryFilterRepository } from 'src/n5/library/library-filter.repository.js';
import { N5LibraryFilterService } from 'src/n5/library/library-filter.service.js';
import { factory } from 'test/small.factory.js';

const group = (over: Partial<LibraryGroup>): LibraryGroup => ({
  type: AssetType.Image,
  make: null,
  model: null,
  camera: null,
  djiName: false,
  month: '2026-10',
  count: 1,
  ...over,
});

const GROUPS: LibraryGroup[] = [
  group({ make: 'SONY', model: 'ILCE-7RM4A', count: 300 }),
  group({ make: 'SONY', model: 'ILCE-7RM4A', month: '2026-09', count: 25 }),
  group({ make: 'Apple', model: 'iPhone 15 Pro Max', count: 60 }),
  group({ type: AssetType.Video, make: 'Apple', model: 'iPhone 15 Pro Max', count: 8 }),
  group({ type: AssetType.Video, make: 'Apple', model: 'Apple iPhone 15 Pro Max 24mm', month: '2026-09', count: 17 }),
  group({ type: AssetType.Video, camera: 'Pocket 4P', count: 34 }),
  group({ count: 12 }),
  group({ type: AssetType.Video, count: 4 }),
];

describe(N5LibraryFilterService.name, () => {
  const repository = { groups: vi.fn(), assetIds: vi.fn() };
  const sut = new N5LibraryFilterService(repository as unknown as N5LibraryFilterRepository);
  const auth = factory.auth();

  beforeEach(() => {
    repository.groups.mockReset().mockResolvedValue(GROUPS);
    repository.assetIds.mockReset().mockResolvedValue(['a1', 'a2']);
  });

  it('counts photos and videos per camera, adding up to the whole library', async () => {
    const { cameras, months, assetIds } = await sut.filter(auth, { cameras: [], months: [] });

    expect(cameras).toEqual([
      { value: 'α7R IVA', photos: 325, videos: 0 },
      { value: 'iPhone 15 Pro Max', photos: 60, videos: 25 },
      { value: 'Pocket 4P', photos: 0, videos: 34 },
      { value: 'unknown', photos: 12, videos: 4 },
    ]);
    const sum = (values: typeof cameras, key: 'photos' | 'videos') => values.reduce((total, v) => total + v[key], 0);
    const photos = GROUPS.filter((g) => g.type === AssetType.Image).reduce((total, g) => total + g.count, 0);
    const videos = GROUPS.filter((g) => g.type === AssetType.Video).reduce((total, g) => total + g.count, 0);
    expect([sum(cameras, 'photos'), sum(cameras, 'videos')]).toEqual([photos, videos]);
    expect([sum(months, 'photos'), sum(months, 'videos')]).toEqual([photos, videos]);
    expect(assetIds).toBeNull();
    expect(repository.assetIds).not.toHaveBeenCalled();
  });

  it('counts the cameras of the chosen months and the months of the chosen cameras', async () => {
    const { cameras, months } = await sut.filter(auth, { cameras: ['iPhone 15 Pro Max'], months: ['2026-09'] });

    expect(cameras).toEqual([
      { value: 'α7R IVA', photos: 25, videos: 0 },
      { value: 'iPhone 15 Pro Max', photos: 0, videos: 17 },
    ]);
    expect(months).toEqual([
      { value: '2026-10', photos: 60, videos: 8 },
      { value: '2026-09', photos: 0, videos: 17 },
    ]);
  });

  it('finds the assets of a camera by every tag that names it', async () => {
    const { assetIds } = await sut.filter(auth, { cameras: ['iPhone 15 Pro Max'], months: [] });

    expect(assetIds).toEqual(['a1', 'a2']);
    const [ownerId, combos, chosenMonths] = repository.assetIds.mock.calls[0];
    expect(ownerId).toBe(auth.user.id);
    expect(chosenMonths).toEqual([]);
    expect(combos).toHaveLength(3);
    expect(combos).toContainEqual({
      type: AssetType.Video,
      make: 'Apple',
      model: 'Apple iPhone 15 Pro Max 24mm',
      camera: null,
      djiName: false,
    });
  });

  it('finds the assets without a camera, and nothing for a camera there is no asset of', async () => {
    await sut.filter(auth, { cameras: ['unknown'], months: [] });
    expect(repository.assetIds.mock.calls[0][1]).toEqual([
      { type: AssetType.Image, make: null, model: null, camera: null, djiName: false },
      { type: AssetType.Video, make: null, model: null, camera: null, djiName: false },
    ]);

    const { assetIds } = await sut.filter(auth, { cameras: ['Leica M11'], months: [] });
    expect(assetIds).toEqual([]);
    expect(repository.assetIds).toHaveBeenCalledTimes(1);
  });

  it('finds every asset of the chosen months whatever the camera', async () => {
    await sut.filter(auth, { cameras: [], months: ['2026-09'] });
    expect(repository.assetIds).toHaveBeenCalledWith(auth.user.id, null, ['2026-09']);
  });
});
