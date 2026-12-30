import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AssetType } from 'src/enum.js';
import { N5CollectionRepository } from 'src/n5/collection/collection.repository.js';
import { N5CollectionService } from 'src/n5/collection/collection.service.js';
import { AccessRepository } from 'src/repositories/access.repository.js';
import { AssetRepository } from 'src/repositories/asset.repository.js';
import { AssetFactory } from 'test/factories/asset.factory.js';
import { authStub } from 'test/fixtures/auth.stub.js';
import { IAccessRepositoryMock, newAccessRepositoryMock } from 'test/repositories/access.repository.mock.js';

const INTERNAL = 'space-internal-user';
const row = {
  id: 'c1',
  name: '海岸徒步精选',
  coverAssetId: null,
  firstAssetId: 'clip',
  footageCount: 1,
  photoCount: 1,
  durationMs: 20_000,
  updatedAt: new Date('2015-11-15T00:00:00Z'),
};

describe(N5CollectionService.name, () => {
  let sut: N5CollectionService;
  let collections: Record<string, ReturnType<typeof vi.fn>>;
  let access: IAccessRepositoryMock;
  let assets: { getByIdsWithAllRelationsButStacks: ReturnType<typeof vi.fn> };

  const clip = AssetFactory.from({ id: 'clip', ownerId: INTERNAL, type: AssetType.Video, duration: 20_000 })
    .exif()
    .build();
  const photo = AssetFactory.from({ id: 'photo', ownerId: authStub.user1.user.id, type: AssetType.Image })
    .exif()
    .build();

  beforeEach(() => {
    collections = {
      list: vi.fn().mockResolvedValue([row]),
      get: vi.fn().mockResolvedValue(row),
      create: vi.fn().mockResolvedValue({ ...row, footageCount: 0, photoCount: 0, durationMs: 0, firstAssetId: null }),
      update: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
      assetIds: vi.fn().mockResolvedValue(['clip', 'photo']),
      addItems: vi.fn().mockResolvedValue(2),
      removeItems: vi.fn().mockResolvedValue(1),
      spaceOwnerIds: vi.fn().mockResolvedValue(new Set([INTERNAL])),
    };
    access = newAccessRepositoryMock();
    access.asset.checkOwnerAccess.mockResolvedValue(new Set(['photo']));
    access.n5Space.checkMemberAssetAccess.mockResolvedValue(new Set(['clip']));
    assets = { getByIdsWithAllRelationsButStacks: vi.fn().mockResolvedValue([photo, clip]) };
    sut = new N5CollectionService(
      collections as unknown as N5CollectionRepository,
      access as unknown as AccessRepository,
      assets as unknown as AssetRepository,
    );
  });

  it('lists only your own collections, with the first item as the default cover', async () => {
    await expect(sut.list(authStub.user1)).resolves.toEqual([
      {
        id: 'c1',
        name: '海岸徒步精选',
        coverAssetId: 'clip',
        footageCount: 1,
        photoCount: 1,
        durationMs: 20_000,
        updatedAt: row.updatedAt,
      },
    ]);
    expect(collections.list).toHaveBeenCalledWith(authStub.user1.user.id);
  });

  it('creates a collection for you', async () => {
    await sut.create(authStub.user1, { name: '海边航拍' });

    expect(collections.create).toHaveBeenCalledWith(authStub.user1.user.id, '海边航拍');
  });

  it('does not reveal collections of other people', async () => {
    collections.get.mockResolvedValue(undefined);

    await expect(sut.get(authStub.user1, 'c1')).rejects.toThrow(NotFoundException);
    await expect(sut.remove(authStub.user1, 'c1')).rejects.toThrow(NotFoundException);
    await expect(sut.addAssets(authStub.user1, 'c1', { assetIds: ['photo'] })).rejects.toThrow(NotFoundException);
    expect(collections.get).toHaveBeenCalledWith('c1', authStub.user1.user.id);
    expect(collections.delete).not.toHaveBeenCalled();
    expect(collections.addItems).not.toHaveBeenCalled();
  });

  describe('get', () => {
    it('returns the items you can still see, in shooting order, with counts', async () => {
      const result = await sut.get(authStub.user1, 'c1');

      expect(result.assets.map(({ id }) => id)).toEqual(['clip', 'photo']);
      expect(result).toEqual(expect.objectContaining({ footageCount: 1, photoCount: 1, durationMs: 20_000 }));
    });

    it('leaves out items you lost access to', async () => {
      access.asset.checkOwnerAccess.mockResolvedValue(new Set());

      const result = await sut.get(authStub.user1, 'c1');

      expect(result.assets.map(({ id }) => id)).toEqual(['clip']);
      expect(result.photoCount).toBe(0);
    });
  });

  describe('addAssets', () => {
    it('adds things you can see', async () => {
      await expect(sut.addAssets(authStub.user1, 'c1', { assetIds: ['clip', 'photo'] })).resolves.toEqual({ added: 2 });

      expect(collections.addItems).toHaveBeenCalledWith('c1', ['clip', 'photo']);
    });

    it('refuses the whole batch when you cannot see one of them', async () => {
      await expect(sut.addAssets(authStub.user1, 'c1', { assetIds: ['clip', 'someone-elses'] })).rejects.toThrow(
        BadRequestException,
      );
      expect(collections.addItems).not.toHaveBeenCalled();
    });
  });

  it('removes items without touching the assets', async () => {
    await expect(sut.removeAssets(authStub.user1, 'c1', { assetIds: ['photo'] })).resolves.toEqual({ removed: 1 });

    expect(collections.removeItems).toHaveBeenCalledWith('c1', ['photo']);
  });

  describe('update', () => {
    it('renames', async () => {
      await sut.update(authStub.user1, 'c1', { name: '海岸' });

      expect(collections.update).toHaveBeenCalledWith('c1', { name: '海岸' });
    });

    it('only takes a cover from the collection', async () => {
      await expect(sut.update(authStub.user1, 'c1', { coverAssetId: 'elsewhere' })).rejects.toThrow(
        BadRequestException,
      );
      expect(collections.update).not.toHaveBeenCalled();

      await sut.update(authStub.user1, 'c1', { coverAssetId: 'photo' });
      expect(collections.update).toHaveBeenCalledWith('c1', { coverAssetId: 'photo' });
    });
  });

  it('deletes the collection, not its items', async () => {
    await sut.remove(authStub.user1, 'c1');

    expect(collections.delete).toHaveBeenCalledWith('c1');
  });
});
