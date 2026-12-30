import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { JobName } from 'src/enum.js';
import { N5SpaceRepository } from 'src/n5/space.repository.js';
import { N5SpaceService } from 'src/n5/space.service.js';
import { JobRepository } from 'src/repositories/job.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { StorageRepository } from 'src/repositories/storage.repository.js';
import { authStub } from 'test/fixtures/auth.stub.js';
import { automock } from 'test/utils.js';

describe(N5SpaceService.name, () => {
  let sut: N5SpaceService;
  let spaces: { listForMember: any; getForMember: any; create: any; findFolders: any };
  let jobs: { queue: any };
  let storage: { stat: any };

  const space = {
    id: 'space-1',
    name: '素材',
    ownerUserId: 'internal-user',
    libraryId: 'library-1',
    folders: [{ id: 'folder-1', path: '/footage/video', label: 'video' }],
  };

  beforeEach(() => {
    spaces = {
      listForMember: vi.fn().mockResolvedValue([space]),
      getForMember: vi.fn().mockResolvedValue(space),
      create: vi.fn().mockResolvedValue(space),
      findFolders: vi.fn().mockResolvedValue([]),
    };
    jobs = { queue: vi.fn().mockResolvedValue(undefined) };
    storage = { stat: vi.fn().mockResolvedValue({ isDirectory: () => true }) };
    // eslint-disable-next-line no-sparse-arrays
    const logger = automock(LoggingRepository, { args: [, { getEnv: () => ({}) }], strict: false });
    sut = new N5SpaceService(
      spaces as unknown as N5SpaceRepository,
      jobs as unknown as JobRepository,
      storage as unknown as StorageRepository,
      logger,
    );
  });

  describe('create', () => {
    it('only accepts folders inside the footage root', async () => {
      await expect(sut.create(authStub.admin, { name: '素材', folders: [{ path: '/data/upload' }] })).rejects.toThrow(
        BadRequestException,
      );
      expect(spaces.create).not.toHaveBeenCalled();
    });

    it('only accepts folders that exist', async () => {
      storage.stat.mockRejectedValue(Object.assign(new Error('missing'), { code: 'ENOENT' }));

      await expect(sut.create(authStub.admin, { name: '素材', folders: [{ path: '/footage/nope' }] })).rejects.toThrow(
        BadRequestException,
      );
      expect(spaces.create).not.toHaveBeenCalled();
    });

    it('creates the space, its internal user and its external library together, then scans it', async () => {
      await sut.create(authStub.admin, { name: '素材', folders: [{ path: '/footage/video/' }] });

      const [created] = spaces.create.mock.calls[0];
      expect(created).toEqual(
        expect.objectContaining({
          name: '素材',
          memberUserId: authStub.admin.user.id,
          folders: [{ path: '/footage/video', label: 'video' }],
          importPaths: ['/footage/video'],
          exclusionPatterns: expect.arrayContaining(['**/@eaDir/**', '**/.@#*/**']),
        }),
      );
      expect(created.internalUser.email).toBe(`space-${created.id}@spaces.n5.internal`);
      expect(created.internalUser.password ?? null).toBeNull();
      expect(created.internalUser.isAdmin ?? false).toBe(false);

      expect(jobs.queue).toHaveBeenCalledWith({ name: JobName.LibrarySyncFilesQueueAll, data: { id: 'library-1' } });
      expect(jobs.queue).toHaveBeenCalledTimes(1);
    });

    it('rejects a folder that is not a directory', async () => {
      storage.stat.mockResolvedValue({ isDirectory: () => false });

      await expect(sut.create(authStub.admin, { name: '素材', folders: [{ path: '/footage/a.mov' }] })).rejects.toThrow(
        BadRequestException,
      );
      expect(spaces.create).not.toHaveBeenCalled();
    });

    it('rejects a folder that is already in a space', async () => {
      spaces.findFolders = vi.fn().mockResolvedValue(['/footage/video']);

      await expect(sut.create(authStub.admin, { name: '素材', folders: [{ path: '/footage/video' }] })).rejects.toThrow(
        BadRequestException,
      );
      expect(spaces.create).not.toHaveBeenCalled();
    });
  });

  describe('scan', () => {
    it('scans the library of a space you belong to', async () => {
      await sut.scan(authStub.user1, 'space-1');

      expect(spaces.getForMember).toHaveBeenCalledWith('space-1', authStub.user1.user.id);
      expect(jobs.queue).toHaveBeenCalledWith({ name: JobName.LibrarySyncFilesQueueAll, data: { id: 'library-1' } });
    });

    it('refuses spaces you do not belong to', async () => {
      spaces.getForMember.mockResolvedValue(undefined);

      await expect(sut.scan(authStub.user1, 'space-1')).rejects.toThrow(ForbiddenException);
      expect(jobs.queue).not.toHaveBeenCalled();
    });
  });

  it('lists the spaces you belong to', async () => {
    await expect(sut.listForUser(authStub.user1)).resolves.toEqual([
      { id: 'space-1', name: '素材', ownerUserId: 'internal-user', folders: space.folders },
    ]);
    expect(spaces.listForMember).toHaveBeenCalledWith(authStub.user1.user.id);
  });
});
