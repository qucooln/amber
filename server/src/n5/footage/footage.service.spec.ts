import { ForbiddenException } from '@nestjs/common';
import type { MockInstance } from 'vitest';
import { AssetType, AssetVisibility, ColorTransfer } from 'src/enum.js';
import { FootageRow, N5FootageRepository } from 'src/n5/footage/footage.repository.js';
import { N5FootageService } from 'src/n5/footage/footage.service.js';
import { N5SpaceRepository, SpaceRow } from 'src/n5/space.repository.js';
import { AccessRepository } from 'src/repositories/access.repository.js';
import { AssetRepository } from 'src/repositories/asset.repository.js';
import { ConfigRepository } from 'src/repositories/config.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { MachineLearningRepository } from 'src/repositories/machine-learning.repository.js';
import { SearchRepository } from 'src/repositories/search.repository.js';
import { SystemMetadataRepository } from 'src/repositories/system-metadata.repository.js';
import { AssetFactory } from 'test/factories/asset.factory.js';
import { authStub } from 'test/fixtures/auth.stub.js';
import { IAccessRepositoryMock, newAccessRepositoryMock } from 'test/repositories/access.repository.mock.js';

const INTERNAL = 'space-internal-user';
const OTHER_INTERNAL = 'other-space-internal-user';
const space: SpaceRow = {
  id: 'space-1',
  name: '素材',
  ownerUserId: INTERNAL,
  libraryId: 'library-1',
  folders: [{ id: 'f1', path: '/footage/video', label: 'video' }],
};
const otherSpace: SpaceRow = { ...space, id: 'space-2', ownerUserId: OTHER_INTERNAL, folders: [] };

const row = (overrides: Partial<FootageRow> = {}): FootageRow => ({
  id: 'clip-1',
  originalPath: '/footage/video/青岚&白屿_201510/source/pocket/DJI_20151017112028_0152_D.MP4',
  takenAt: new Date('2015-10-17T19:20:28.000Z'),
  durationMs: 98_440,
  width: 3840,
  height: 2160,
  fps: 59.94,
  rating: null,
  size: 1_480_256_091,
  profile: 'dji-dlog',
  camera: 'Pocket 4P',
  colorTransfer: ColorTransfer.Bt709,
  dvProfile: null,
  collectionIds: ['c1'],
  type: 'VIDEO',
  make: null,
  model: null,
  originalFileName: 'DJI_20151017112028_0152_D.MP4',
  ...overrides,
});

describe(N5FootageService.name, () => {
  let sut: N5FootageService;
  let footage: { listItems: ReturnType<typeof vi.fn>; searchPaths: ReturnType<typeof vi.fn> };
  let spaces: { getForMember: ReturnType<typeof vi.fn>; listForMember: ReturnType<typeof vi.fn> };
  let access: IAccessRepositoryMock;
  let assets: { getByIdsWithAllRelationsButStacks: ReturnType<typeof vi.fn> };
  let search: { searchSmart: ReturnType<typeof vi.fn> };
  let ml: { encodeText: ReturnType<typeof vi.fn> };
  let logger: { setContext: ReturnType<typeof vi.fn>; warn: ReturnType<typeof vi.fn> };
  let clipModel: MockInstance<() => Promise<string | null>>;

  beforeEach(() => {
    footage = { listItems: vi.fn().mockResolvedValue([row()]), searchPaths: vi.fn().mockResolvedValue([]) };
    spaces = {
      getForMember: vi.fn().mockResolvedValue(space),
      listForMember: vi.fn().mockResolvedValue([space, otherSpace]),
    };
    access = newAccessRepositoryMock();
    assets = { getByIdsWithAllRelationsButStacks: vi.fn().mockResolvedValue([]) };
    search = { searchSmart: vi.fn().mockResolvedValue({ items: [], hasNextPage: false }) };
    ml = { encodeText: vi.fn().mockResolvedValue('[0.1,0.2]') };
    logger = { setContext: vi.fn(), warn: vi.fn() };
    sut = new N5FootageService(
      footage as unknown as N5FootageRepository,
      spaces as unknown as N5SpaceRepository,
      access as unknown as AccessRepository,
      assets as unknown as AssetRepository,
      search as unknown as SearchRepository,
      ml as unknown as MachineLearningRepository,
      {} as ConfigRepository,
      {} as SystemMetadataRepository,
      logger as unknown as LoggingRepository,
    );
    clipModel = vi
      .spyOn(sut as unknown as { clipModel: () => Promise<string | null> }, 'clipModel')
      .mockResolvedValue('XLM-Roberta-Large-Vit-B-16Plus');
  });

  describe('list', () => {
    it('refuses people who are not members of the space', async () => {
      spaces.getForMember.mockResolvedValue(undefined);

      await expect(sut.list(authStub.user1, 'space-1')).rejects.toBeInstanceOf(ForbiddenException);
      expect(footage.listItems).not.toHaveBeenCalled();
    });

    it('describes every clip of the space, with only your own collections', async () => {
      await expect(sut.list(authStub.user1, 'space-1')).resolves.toEqual([
        {
          id: 'clip-1',
          width: 3840,
          height: 2160,
          fps: 59.94,
          color: 'dlog',
          camera: 'Pocket 4P',
          durationMs: 98_440,
          rating: null,
          takenAt: '2015-10-17T19:20:28.000Z',
          folder: '青岚&白屿_201510',
          dir: '/footage/video/青岚&白屿_201510/source/pocket',
          size: 1_480_256_091,
          collectionIds: ['c1'],
        },
      ]);
      expect(spaces.getForMember).toHaveBeenCalledWith('space-1', authStub.user1.user.id);
      expect(footage.listItems).toHaveBeenCalledWith(INTERNAL, authStub.user1.user.id);
    });

    it('groups iPhone HDR as HLG and drops the lens from the camera', async () => {
      footage.listItems.mockResolvedValue([
        row({ profile: null, camera: 'iPhone 15 Pro Max 24mm', colorTransfer: ColorTransfer.AribStdB67, dvProfile: 8 }),
      ]);

      const [item] = await sut.list(authStub.user1, 'space-1');

      expect(item).toMatchObject({ color: 'hlg', camera: 'iPhone 15 Pro Max' });
    });
  });

  describe('search', () => {
    it('puts file and folder name matches first, then smart search, without repeats', async () => {
      footage.searchPaths.mockResolvedValue(['a', 'b']);
      search.searchSmart.mockResolvedValue({ items: [{ id: 'b' }, { id: 'c' }], hasNextPage: false });

      await expect(sut.search(authStub.user1, { query: '青岚' })).resolves.toEqual({ assetIds: ['a', 'b', 'c'] });
    });

    it('searches every space you are a member of, and only those', async () => {
      await sut.search(authStub.user1, { query: '海边', limit: 12, language: 'zh-CN' });

      expect(spaces.listForMember).toHaveBeenCalledWith(authStub.user1.user.id);
      expect(footage.searchPaths).toHaveBeenCalledWith([INTERNAL, OTHER_INTERNAL], '海边', 12);
      expect(ml.encodeText).toHaveBeenCalledWith('海边', {
        modelName: 'XLM-Roberta-Large-Vit-B-16Plus',
        language: 'zh-CN',
      });
      expect(search.searchSmart).toHaveBeenCalledWith(
        { page: 1, size: 12 },
        { userIds: [INTERNAL, OTHER_INTERNAL], embedding: '[0.1,0.2]', visibility: AssetVisibility.Timeline },
      );
    });

    it('can be limited to one space', async () => {
      await sut.search(authStub.user1, { query: '海边', spaceId: 'space-2' });

      expect(footage.searchPaths).toHaveBeenCalledWith([OTHER_INTERNAL], '海边', 100);
    });

    it('refuses a space you are not a member of', async () => {
      await expect(sut.search(authStub.user1, { query: '海边', spaceId: 'space-9' })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('finds nothing when you are in no footage space', async () => {
      spaces.listForMember.mockResolvedValue([]);

      await expect(sut.search(authStub.user1, { query: '海边' })).resolves.toEqual({ assetIds: [] });
      expect(footage.searchPaths).not.toHaveBeenCalled();
    });

    it('keeps at most the limit', async () => {
      footage.searchPaths.mockResolvedValue(['a', 'b']);
      search.searchSmart.mockResolvedValue({ items: [{ id: 'c' }], hasNextPage: false });

      await expect(sut.search(authStub.user1, { query: 'x', limit: 2 })).resolves.toEqual({ assetIds: ['a', 'b'] });
    });

    it('still finds names when smart search is off', async () => {
      clipModel.mockResolvedValue(null);
      footage.searchPaths.mockResolvedValue(['a']);

      await expect(sut.search(authStub.user1, { query: 'DJI' })).resolves.toEqual({ assetIds: ['a'] });
      expect(ml.encodeText).not.toHaveBeenCalled();
    });

    it('still finds names when machine learning is down', async () => {
      footage.searchPaths.mockResolvedValue(['a']);
      ml.encodeText.mockRejectedValue(new Error('ML unreachable'));

      await expect(sut.search(authStub.user1, { query: 'DJI' })).resolves.toEqual({ assetIds: ['a'] });
      expect(logger.warn).toHaveBeenCalled();
    });
  });

  describe('the photo library', () => {
    it('lists your own videos only, without footage folders', async () => {
      footage.listItems.mockResolvedValue([
        row({ id: 'v1', originalPath: '/data/library/u/2015/2015-10/DJI_0001_D.MP4', collectionIds: [] }),
      ]);

      const [item] = await sut.libraryVideos(authStub.user1);

      expect(footage.listItems).toHaveBeenCalledWith(authStub.user1.user.id, authStub.user1.user.id, true);
      expect(item).toMatchObject({ id: 'v1', color: 'dlog', camera: 'Pocket 4P', folder: '', dir: '' });
    });

    it('names the camera of a video as the filter of the photos page names the photos (same name, same count)', async () => {
      footage.listItems.mockResolvedValue([
        row({ id: 'v1', make: 'Apple', model: 'Apple iPhone 15 Pro Max 24mm', camera: 'Apple iPhone 15 Pro Max 24mm' }),
        row({ id: 'v2', camera: 'DJIMavic 3Pro' }),
        row({ id: 'v3', camera: null, originalFileName: 'IMG_0001.MOV' }),
      ]);

      const items = await sut.libraryVideos(authStub.user1);

      expect(items.map((item) => item.camera)).toEqual(['iPhone 15 Pro Max', 'Mavic 3Pro', null]);
    });

    it('searches your own photo library instead of the spaces', async () => {
      footage.searchPaths.mockResolvedValue(['v1']);

      await expect(sut.search(authStub.user1, { query: 'DJI', library: true })).resolves.toEqual({ assetIds: ['v1'] });
      expect(footage.searchPaths).toHaveBeenCalledWith([authStub.user1.user.id], 'DJI', 100);
      expect(spaces.listForMember).not.toHaveBeenCalled();
    });
  });

  describe('assets', () => {
    const clip1 = AssetFactory.from({ id: 'clip-1', ownerId: INTERNAL, type: AssetType.Video }).exif().build();
    const clip2 = AssetFactory.from({ id: 'clip-2', ownerId: INTERNAL, type: AssetType.Video }).exif().build();

    it('returns only what you may see (footage of your spaces, your own photos), in the order asked for', async () => {
      access.n5Space.checkMemberAssetAccess.mockResolvedValue(new Set(['clip-1', 'clip-2']));
      assets.getByIdsWithAllRelationsButStacks.mockResolvedValue([clip1, clip2]);

      const result = await sut.assets(authStub.user1, { assetIds: ['clip-2', 'photo', 'clip-1'] });

      expect(result.map(({ id }) => id)).toEqual(['clip-2', 'clip-1']);
      expect(access.n5Space.checkMemberAssetAccess).toHaveBeenCalledWith(
        authStub.user1.user.id,
        new Set(['clip-2', 'photo', 'clip-1']),
      );
      expect(assets.getByIdsWithAllRelationsButStacks).toHaveBeenCalledWith(
        ['clip-2', 'clip-1'],
        authStub.user1.user.id,
      );
    });

    it('leaves out deleted clips', async () => {
      const deleted = AssetFactory.from({ id: 'clip-1', ownerId: INTERNAL, deletedAt: new Date() }).exif().build();
      access.n5Space.checkMemberAssetAccess.mockResolvedValue(new Set(['clip-1']));
      assets.getByIdsWithAllRelationsButStacks.mockResolvedValue([deleted]);

      await expect(sut.assets(authStub.user1, { assetIds: ['clip-1'] })).resolves.toEqual([]);
    });
  });
});
