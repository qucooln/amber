import { NotFoundException } from '@nestjs/common';
import { AssetType } from 'src/enum.js';
import { LibraryGroup, N5LibraryFilterRepository } from 'src/n5/library/library-filter.repository.js';
import { N5LibrarySetRepository } from 'src/n5/library/library-set.repository.js';
import {
  CONTENT_LIMIT,
  CONTENT_MARGIN,
  CONTENT_MAX_DISTANCE,
  N5LibrarySetService,
  canonical,
  keyOf,
  placeStem,
} from 'src/n5/library/library-set.service.js';
import { ConfigRepository } from 'src/repositories/config.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { MachineLearningRepository } from 'src/repositories/machine-learning.repository.js';
import { SystemMetadataRepository } from 'src/repositories/system-metadata.repository.js';
import { factory } from 'test/small.factory.js';

vi.mock('src/utils/config.js', () => ({
  getConfig: vi.fn().mockResolvedValue({
    machineLearning: { enabled: true, urls: ['http://ml'], clip: { enabled: true, modelName: 'clip-model' } },
  }),
}));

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

describe(N5LibrarySetService.name, () => {
  const repository = { rows: vi.fn(), places: vi.fn(), people: vi.fn(), faceCounts: vi.fn(), utilities: vi.fn() };
  const filterRepository = { groups: vi.fn() };
  const machineLearning = { encodeText: vi.fn() };
  const logger = { setContext: vi.fn(), warn: vi.fn() };
  const auth = factory.auth();
  let sut: N5LibrarySetService;

  beforeEach(() => {
    repository.rows.mockReset().mockResolvedValue([
      { id: 'a1', video: false, year: 2025, month: 3 },
      { id: 'a2', video: true, year: 2025, month: 4 },
      { id: 'a3', video: false, year: 2019, month: 12 },
    ]);
    repository.places.mockReset();
    repository.people.mockReset();
    filterRepository.groups
      .mockReset()
      .mockResolvedValue([
        group({ make: 'SONY', model: 'ILCE-7RM4A' }),
        group({ make: 'SONY', model: 'ILCE-7RM4A', month: '2026-09' }),
        group({ make: 'Apple', model: 'iPhone 15 Pro Max' }),
      ]);
    machineLearning.encodeText
      .mockReset()
      .mockImplementation((text: string) =>
        Promise.resolve(text === '照片' || text === 'a photo' ? '[0.5,0.5]' : '[0.1,0.2]'),
      );
    logger.warn.mockReset();
    sut = new N5LibrarySetService(
      repository as unknown as N5LibrarySetRepository,
      filterRepository as unknown as N5LibraryFilterRepository,
      machineLearning as unknown as MachineLearningRepository,
      {} as ConfigRepository,
      {} as SystemMetadataRepository,
      logger as unknown as LoggingRepository,
    );
  });

  it('reads places without their endings, and the same conditions give the same key', () => {
    expect(placeStem('合肥市')).toBe('合肥');
    expect(placeStem('西藏自治区')).toBe('西藏');
    expect(placeStem(' Paris ')).toBe('Paris');
    expect(placeStem('市')).toBe('市');
    expect(canonical({ places: ['合肥市', '合肥'], months: ['2025-02', '2024-01'], text: '  ' })).toEqual(
      expect.objectContaining({ places: ['合肥'], months: ['2024-01', '2025-02'], text: undefined }),
    );
    expect(keyOf('u1', { months: ['2025-02', '2024-01'] })).toBe(keyOf('u1', { months: ['2024-01', '2025-02'] }));
    expect(keyOf('u1', { months: ['2024-01'] })).not.toBe(keyOf('u2', { months: ['2024-01'] }));
    expect(keyOf('u1', {})).toMatch(/^[0-9a-f]{32}$/);
  });

  it('counts the photos, videos and years of a set and keeps its photos under its key', async () => {
    const result = await sut.create(auth, { cameras: ['α7R IVA'], places: ['合肥市'] });

    expect(result).toEqual({
      key: keyOf(auth.user.id, { cameras: ['α7R IVA'], places: ['合肥'] }),
      count: 3,
      photos: 2,
      videos: 1,
      years: [2019, 2025],
      from: expect.any(Number),
      spark: expect.any(Array),
      relax: [],
    });
    expect(repository.rows).toHaveBeenCalledWith(auth.user.id, {
      combos: [{ type: AssetType.Image, make: 'SONY', model: 'ILCE-7RM4A', camera: null, djiName: false }],
      places: ['合肥'],
      months: undefined,
      ids: undefined,
      when: undefined,
      people: undefined,
      types: undefined,
    });
    expect(sut.idsOf(auth, result.key)).toEqual(['a1', 'a2', 'a3']);
  });

  it('finds nothing for a camera the library does not have, without asking the database', async () => {
    const result = await sut.create(auth, { cameras: ['Leica Q3'] });
    expect(result).toMatchObject({ count: 0, relax: [{ field: 'cameras', count: 3 }] });
    expect(repository.rows).toHaveBeenCalledTimes(1);
  });

  it('finds nothing for no cameras and no photos, not everything', async () => {
    expect(await sut.create(auth, { cameras: [] })).toMatchObject({ count: 0 });
    expect(repository.rows).toHaveBeenCalledTimes(1);
    repository.rows.mockClear();
    await sut.create(auth, { ids: [] });
    expect(repository.rows).toHaveBeenCalledWith(auth.user.id, expect.objectContaining({ ids: [] }));
  });

  it('tells how many there would be without each condition when nothing is found', async () => {
    repository.rows.mockImplementation((_owner: string, query: { places?: string[] }) =>
      Promise.resolve(query.places ? [] : [{ id: 'a1', video: false, year: 2025, month: 3 }]),
    );
    const result = await sut.create(auth, { places: ['火星'], types: ['video'] });
    expect(result.count).toBe(0);
    expect(result.relax).toEqual([
      { field: 'places', count: 1 },
      { field: 'types', count: 0 },
    ]);
  });

  it('searches what is in the photos by the words, remembering their embedding', async () => {
    await sut.create(auth, { text: '海边日落', language: 'zh-CN' });
    await sut.create(auth, { text: '海边日落', language: 'zh-CN', types: ['photo'] });

    // the words and plain words in their language («照片»), once each
    expect(machineLearning.encodeText).toHaveBeenCalledTimes(2);
    expect(machineLearning.encodeText).toHaveBeenCalledWith('海边日落', { modelName: 'clip-model', language: 'zh-CN' });
    expect(machineLearning.encodeText).toHaveBeenCalledWith('照片', { modelName: 'clip-model', language: 'zh-CN' });
    expect(repository.rows).toHaveBeenLastCalledWith(
      auth.user.id,
      expect.objectContaining({
        types: ['photo'],
        content: {
          embedding: '[0.1,0.2]',
          plain: '[0.5,0.5]',
          maxDistance: CONTENT_MAX_DISTANCE,
          margin: CONTENT_MARGIN,
          limit: CONTENT_LIMIT,
        },
      }),
    );
    await sut.create(auth, { text: 'sunset', language: 'en' });
    expect(machineLearning.encodeText).toHaveBeenCalledWith('a photo', { modelName: 'clip-model', language: 'en' });
  });

  it('finds nothing by words when smart search fails', async () => {
    machineLearning.encodeText.mockRejectedValue(new Error('down'));
    const result = await sut.create(auth, { text: 'cat' });
    expect(result).toMatchObject({ count: 0, relax: [{ field: 'text', count: 3 }] });
    // only to count the photos without the words
    expect(repository.rows).toHaveBeenCalledTimes(1);
    expect(repository.rows).toHaveBeenCalledWith(
      auth.user.id,
      expect.not.objectContaining({ content: expect.anything() }),
    );
    expect(logger.warn).toHaveBeenCalled();
  });

  it('does not give a set to someone else, nor an unknown one', async () => {
    const { key } = await sut.create(auth, {});
    expect(() => sut.idsOf(factory.auth(), key)).toThrow(NotFoundException);
    expect(() => sut.idsOf(auth, 'f'.repeat(32))).toThrow(NotFoundException);
    expect(() => sut.idsOf(auth, 'not-a-key')).toThrow();
  });

  it('forgets the sets used longest ago', async () => {
    const first = await sut.create(auth, { months: ['2000-01'] });
    for (let month = 1; month <= 50; month++) {
      await sut.create(auth, { months: [`2001-${String(month % 12 || 12).padStart(2, '0')}`], ids: [] });
      await sut.create(auth, { months: [`${2002 + month}-01`] });
    }
    expect(() => sut.idsOf(auth, first.key)).toThrow(NotFoundException);
  });

  it('counts what the utilities page shows', async () => {
    repository.utilities.mockResolvedValue({ duplicates: 3, largest: 1024, noPlace: 7 });
    await expect(sut.utilities(auth)).resolves.toEqual({ duplicates: 3, largest: 1024, noPlace: 7 });
    expect(repository.utilities).toHaveBeenCalledWith(auth.user.id);
  });

  it('counts the photos of every person, named or not', async () => {
    repository.faceCounts.mockResolvedValue([
      { id: 'p1', count: 9 },
      { id: 'p2', count: 1 },
    ]);
    await expect(sut.peopleCounts(auth)).resolves.toEqual({ p1: 9, p2: 1 });
    expect(repository.faceCounts).toHaveBeenCalledWith(auth.user.id);
  });

  it('names the places and the people the search knows', async () => {
    repository.places.mockResolvedValue([
      { city: '合肥市 蜀山区', state: '安徽省', country: '中国', count: 5 },
      { city: '合肥市', state: '安徽省', country: '中国', count: 2 },
      { city: null, state: null, country: 'Italy', count: 1 },
    ]);
    repository.people.mockResolvedValue([{ id: 'p1', name: '小明', count: 9 }]);

    const { places, people } = await sut.vocabulary(auth);
    expect(places).toEqual(
      expect.arrayContaining([
        { name: '合肥', kind: 'city', count: 7 },
        { name: '蜀山', kind: 'city', count: 5 },
        { name: '安徽', kind: 'state', count: 7 },
        { name: '中国', kind: 'country', count: 7 },
        { name: 'Italy', kind: 'country', count: 1 },
      ]),
    );
    expect(places).toHaveLength(5);
    expect(people).toEqual([{ id: 'p1', name: '小明', count: 9 }]);
  });
});
