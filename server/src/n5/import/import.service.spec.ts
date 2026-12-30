import { N5ImportRepository } from 'src/n5/import/import.repository.js';
import { N5ImportService } from 'src/n5/import/import.service.js';
import { N5SpaceRepository } from 'src/n5/space.repository.js';
import { authStub } from 'test/fixtures/auth.stub.js';

const OWNER = 'space-internal-user';
const clip = { name: 'DJI_20151107103000_0001_D.MP4', size: 3_000_000_000, modifiedAt: 1_795_000_000_000 };
const photo = { name: 'DJI_20151107103500_0002_D.JPG', size: 5_000_000, modifiedAt: 1_795_000_300_000 };
const fresh = { name: 'DJI_20151107110000_0003_D.MP4', size: 2_000_000_000, modifiedAt: 1_795_002_000_000 };

describe(N5ImportService.name, () => {
  let sut: N5ImportService;
  let imports: Record<'recorded' | 'onNas' | 'record', ReturnType<typeof vi.fn>>;
  let spaces: { listForMember: ReturnType<typeof vi.fn> };
  const auth = authStub.user1;

  beforeEach(() => {
    spaces = { listForMember: vi.fn().mockResolvedValue([{ id: 'space-1', ownerUserId: OWNER, folders: [] }]) };
    imports = {
      recorded: vi.fn().mockResolvedValue([]),
      onNas: vi.fn().mockResolvedValue([]),
      record: vi.fn().mockResolvedValue(undefined),
    };
    sut = new N5ImportService(imports as unknown as N5ImportRepository, spaces as unknown as N5SpaceRepository);
  });

  describe('check', () => {
    it('says which files were imported before, in the order they were sent', async () => {
      imports.recorded.mockResolvedValue([clip]);

      await expect(sut.check(auth, { files: [clip, fresh] })).resolves.toEqual({ imported: [true, false] });
      expect(imports.recorded).toHaveBeenCalledWith(auth.user.id, [clip, fresh]);
    });

    it('counts a file as imported when the same name and size are already on the NAS', async () => {
      imports.onNas.mockResolvedValue([{ name: photo.name, size: photo.size, ownerId: auth.user.id }]);

      await expect(sut.check(auth, { files: [photo, fresh] })).resolves.toEqual({ imported: [true, false] });
      // your own photo library, and (until it is moved there) the footage of your spaces
      expect(imports.onNas).toHaveBeenCalledWith([auth.user.id, OWNER], [photo.name, fresh.name]);
    });

    it('does not take a file with the same name but another size for the same file', async () => {
      imports.onNas.mockResolvedValue([{ name: clip.name, size: clip.size + 1, ownerId: OWNER }]);

      await expect(sut.check(auth, { files: [clip] })).resolves.toEqual({ imported: [false] });
    });

    it('counts a live photo as imported only when it is in your photo library, not when it is footage', async () => {
      const live = { ...fresh, kind: 'live' as const };
      imports.onNas.mockResolvedValue([{ name: live.name, size: live.size, ownerId: OWNER }]);

      await expect(sut.check(auth, { files: [live] })).resolves.toEqual({ imported: [false] });

      imports.onNas.mockResolvedValue([{ name: live.name, size: live.size, ownerId: auth.user.id }]);
      await expect(sut.check(auth, { files: [live] })).resolves.toEqual({ imported: [true] });
    });

    it('needs no footage space: your photo library is enough', async () => {
      spaces.listForMember.mockResolvedValue([]);
      imports.onNas.mockResolvedValue([{ name: clip.name, size: clip.size, ownerId: auth.user.id }]);

      await expect(sut.check(auth, { files: [{ ...clip, kind: 'video' }] })).resolves.toEqual({ imported: [true] });
      expect(imports.onNas).toHaveBeenCalledWith([auth.user.id], [clip.name]);
    });
  });

  describe('record', () => {
    it('remembers the files you imported', async () => {
      await sut.record(auth, { files: [clip, photo] });

      expect(imports.record).toHaveBeenCalledWith(auth.user.id, [clip, photo]);
    });
  });
});
