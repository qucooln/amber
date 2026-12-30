import { Permission } from 'src/enum.js';
import { checkAccess } from 'src/utils/access.js';
import { authStub } from 'test/fixtures/auth.stub.js';
import { IAccessRepositoryMock, newAccessRepositoryMock } from 'test/repositories/access.repository.mock.js';

// n5: members of a footage space may look at, download and rate its footage, but never delete, share or copy it
describe('footage space access', () => {
  let access: IAccessRepositoryMock;
  const footage = 'footage-asset-id';
  const spaceOwner = 'space-owner-id';

  const check = (permission: Permission, ids: string[]) =>
    checkAccess(access as never, { auth: authStub.user1, permission, ids: new Set(ids) });

  beforeEach(() => {
    access = newAccessRepositoryMock();
    access.n5Space.checkMemberAssetAccess.mockResolvedValue(new Set([footage]));
    access.n5Space.checkMemberTimelineAccess.mockResolvedValue(new Set([spaceOwner]));
  });

  it.each([Permission.AssetRead, Permission.AssetView, Permission.AssetDownload, Permission.AssetUpdate])(
    'lets a member %s footage',
    async (permission) => {
      await expect(check(permission, [footage])).resolves.toEqual(new Set([footage]));
      expect(access.n5Space.checkMemberAssetAccess).toHaveBeenCalledWith(authStub.user1.user.id, new Set([footage]));
    },
  );

  it('lets a member read the timeline of the space', async () => {
    await expect(check(Permission.TimelineRead, [spaceOwner])).resolves.toEqual(new Set([spaceOwner]));
  });

  it.each([Permission.AssetDelete, Permission.AssetShare, Permission.AssetCopy])(
    'never lets a member %s footage',
    async (permission) => {
      await expect(check(permission, [footage])).resolves.toEqual(new Set());
      expect(access.n5Space.checkMemberAssetAccess).not.toHaveBeenCalled();
    },
  );

  it('does not change access to your own photos', async () => {
    access.asset.checkOwnerAccess.mockResolvedValue(new Set(['photo']));
    access.n5Space.checkMemberAssetAccess.mockResolvedValue(new Set());

    await expect(check(Permission.AssetRead, ['photo'])).resolves.toEqual(new Set(['photo']));
    expect(access.n5Space.checkMemberAssetAccess).toHaveBeenCalledWith(authStub.user1.user.id, new Set());
  });

  it('does not grant footage that is not in one of your spaces', async () => {
    access.n5Space.checkMemberAssetAccess.mockResolvedValue(new Set());

    await expect(check(Permission.AssetView, ['other-footage'])).resolves.toEqual(new Set());
  });
});
