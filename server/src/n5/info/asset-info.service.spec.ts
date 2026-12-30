import { BadRequestException, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { N5AssetFilesRepository } from 'src/n5/info/asset-files.repository.js';
import { AssetInfoRow, N5AssetInfoRepository } from 'src/n5/info/asset-info.repository.js';
import { N5AssetInfoService, VERIFY_LIMIT } from 'src/n5/info/asset-info.service.js';
import { BackupStatus, backupsOf, hostPath, icloudFolders } from 'src/n5/info/copies.js';
import { AccessRepository } from 'src/repositories/access.repository.js';
import { authStub } from 'test/fixtures/auth.stub.js';
import { IAccessRepositoryMock, newAccessRepositoryMock } from 'test/repositories/access.repository.mock.js';

// the status file as the host writes it
const status: BackupStatus = {
  at: '2026-12-10T21:00:00+08:00',
  disks: { '/storage/main': 1, '/storage/archive': 2 },
  immich: [
    { container: '/data', host: '/storage/main/photos/immich' },
    { container: '/footage/video', host: '/storage/main/video' },
    { container: '/projects', host: '/storage/archive/projects' },
  ],
  plans: [
    {
      id: 'media',
      paths: ['/storage/main/photos', '/storage/main/video'],
      repo: '/storage/archive/.restic-media',
      offsite: false,
      disk: 2,
      cron: '30 2 * * *',
      last: '2026-12-10T02:30:02.518203947+08:00',
      error: null,
    },
    {
      id: 'edits',
      paths: ['/storage/archive/projects'],
      repo: '/storage/main/.restic-edits',
      offsite: false,
      disk: 1,
      cron: '30 3 * * *',
      last: '2026-12-10T03:30:01+08:00',
      error: null,
    },
  ],
};
const content = Buffer.from('photo');
const sha1 = createHash('sha1').update(content).digest();
const row = (patch: Partial<AssetInfoRow> = {}): AssetInfoRow => ({
  id: 'a1',
  originalPath: '/data/library/admin/2024/05/IMG_7499.HEIC',
  originalFileName: 'IMG_7499.HEIC',
  checksum: sha1,
  checksumAlgorithm: 'sha1',
  createdAt: new Date('2026-11-01T08:00:00Z'),
  fileCreatedAt: new Date('2024-05-20T02:00:00Z'),
  localDateTime: '2024-05-20T10:00:00',
  fileSizeInByte: 5,
  iCloudId: null,
  mismatch: false,
  type: 'IMAGE',
  make: 'Apple',
  live: false,
  ...patch,
});

describe('copies', () => {
  it('finds a path of immich_server on the NAS by its deepest mount', () => {
    expect(hostPath('/data/library/admin/a.jpg', status.immich)).toBe(
      '/storage/main/photos/immich/library/admin/a.jpg',
    );
    expect(hostPath('/footage/video/x/b.mp4', status.immich)).toBe('/storage/main/video/x/b.mp4');
    expect(hostPath('/database/a', status.immich)).toBeNull();
    expect(hostPath('/datafile', status.immich)).toBeNull();
  });

  it('is backed up when it came before the last run started; otherwise it waits for the next', () => {
    const now = new Date('2026-12-10T21:00:00+08:00');
    const host = '/storage/main/photos/immich/library/admin/a.jpg';
    expect(backupsOf(host, new Date('2026-12-09T12:00:00+08:00'), status, now)).toEqual([
      {
        disk: 2,
        offsite: false,
        done: true,
        last: '2026-12-09T18:30:02.518Z',
        next: null,
        stale: false,
      },
    ]);
    const [waiting] = backupsOf(host, new Date('2026-12-10T12:00:00+08:00'), status, now);
    expect(waiting.done).toBe(false);
    // tonight's run (at half past 2 on the host's clock: the tests run in UTC)
    expect(new Date(waiting.next!).getTime()).toBeGreaterThan(now.getTime());
    expect(new Date(waiting.next!).getTime() - now.getTime()).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
    // what no plan backs up
    expect(backupsOf('/storage/system/compose/x', new Date(), status, now)).toEqual([]);
  });

  it('says when a plan has not succeeded for more than a day', () => {
    const now = new Date('2026-12-12T09:00:00+08:00');
    const [backup] = backupsOf('/storage/archive/projects/p/a.mp4', new Date('2026-12-01T00:00:00Z'), status, now);
    expect(backup).toMatchObject({ disk: 1, done: true, stale: true });
  });

  it("looks for iCloud's download in its month, and the month before and after", () => {
    expect(icloudFolders('2024-05-20T10:00:00', new Date(2024, 4, 20))).toEqual(['2024/05', '2024/04', '2024/06']);
    expect(icloudFolders('2024-01-01T00:30:00', new Date(2023, 11, 31, 23))).toEqual(['2024/01', '2023/12', '2024/02']);
  });
});

describe(N5AssetInfoService.name, () => {
  let sut: N5AssetInfoService;
  let access: IAccessRepositoryMock;
  let repository: {
    asset: ReturnType<typeof vi.fn>;
    years: ReturnType<typeof vi.fn>;
    albums: ReturnType<typeof vi.fn>;
  };
  let files: { backupStatus: ReturnType<typeof vi.fn>; size: ReturnType<typeof vi.fn>; sha1: ReturnType<typeof vi.fn> };
  const auth = authStub.user1;
  const now = new Date('2026-12-10T21:00:00+08:00');

  beforeEach(() => {
    access = newAccessRepositoryMock();
    access.asset.checkOwnerAccess.mockResolvedValue(new Set(['a1']));
    repository = {
      asset: vi.fn().mockResolvedValue(row()),
      years: vi.fn().mockResolvedValue([2014, 2024, 2026]),
      albums: vi.fn().mockResolvedValue([]),
    };
    files = {
      backupStatus: vi.fn().mockResolvedValue(status),
      size: vi.fn((path: string) => Promise.resolve(path.startsWith('/data/') ? 5 : null)),
      sha1: vi.fn().mockResolvedValue(sha1),
    };
    sut = new N5AssetInfoService(
      access as unknown as AccessRepository,
      repository as unknown as N5AssetInfoRepository,
      files as unknown as N5AssetFilesRepository,
    );
  });

  it('says which disk the original is on, that it matches its SHA1, and the backup it is in', async () => {
    await expect(sut.info(auth, 'a1', now)).resolves.toEqual({
      years: [2014, 2024, 2026],
      kinds: ['photo'],
      albums: [],
      copies: {
        disk: 1,
        sha1: sha1.toString('hex'),
        check: 'ok',
        backups: [expect.objectContaining({ disk: 2, done: true, offsite: false })],
        source: null,
      },
    });
    expect(files.sha1).toHaveBeenCalledWith('/data/library/admin/2024/05/IMG_7499.HEIC');
  });

  it('says what kind of picture it is and the albums it is in, the smart ones as its kind', async () => {
    repository.asset.mockResolvedValue(row({ originalFileName: 'IMG_9111.PNG', make: null }));
    repository.albums.mockResolvedValue([
      { id: 'al1', name: '截屏' },
      { id: 'al2', name: 'Traveling / 2015.07雾松岭' },
    ]);
    await expect(sut.info(auth, 'a1', now)).resolves.toMatchObject({
      kinds: ['screenshot'],
      albums: [{ id: 'al2', name: 'Traveling / 2015.07雾松岭' }],
    });
    expect(repository.albums).toHaveBeenCalledWith('a1', auth.user.id);
  });

  it('needs the right to see it', async () => {
    access.asset.checkOwnerAccess.mockResolvedValue(new Set());
    await expect(sut.info(auth, 'a1', now)).rejects.toThrow(BadRequestException);
    repository.asset.mockResolvedValue(undefined);
    access.asset.checkOwnerAccess.mockResolvedValue(new Set(['a1']));
    await expect(sut.info(auth, 'a1', now)).rejects.toThrow(NotFoundException);
  });

  it('reads an original once (until it changes), one at a time', async () => {
    await sut.info(auth, 'a1', now);
    await sut.info(auth, 'a1', now);
    expect(files.sha1).toHaveBeenCalledTimes(1);

    files.sha1.mockResolvedValue(Buffer.from('else'));
    repository.asset.mockResolvedValue(row({ checksum: Buffer.from('other') }));
    await expect(sut.info(auth, 'a1', now)).resolves.toMatchObject({ copies: { check: 'mismatch' } });
  });

  it('does not read a long video; upstream’s integrity check speaks for it', async () => {
    files.size.mockResolvedValue(VERIFY_LIMIT + 1);
    await expect(sut.info(auth, 'a1', now)).resolves.toMatchObject({ copies: { check: null } });
    repository.asset.mockResolvedValue(row({ mismatch: true }));
    await expect(sut.info(auth, 'a1', now)).resolves.toMatchObject({ copies: { check: 'mismatch' } });
    expect(files.sha1).not.toHaveBeenCalled();
  });

  it('says when the original is missing; a folder’s footage has no SHA1 of its content', async () => {
    files.size.mockResolvedValue(null);
    await expect(sut.info(auth, 'a1', now)).resolves.toMatchObject({ copies: { check: 'missing' } });

    files.size.mockResolvedValue(5);
    repository.asset.mockResolvedValue(
      row({ originalPath: '/footage/video/x/a.mp4', checksumAlgorithm: 'sha1-path', checksum: Buffer.from('p') }),
    );
    await expect(sut.info(auth, 'a1', now)).resolves.toMatchObject({ copies: { sha1: null, check: null } });
    expect(files.sha1).not.toHaveBeenCalled();
  });

  it("came from iCloud: its download's placeholder, of the same size, or the phone app's iCloud id", async () => {
    files.size = vi.fn((path: string) =>
      Promise.resolve(path === '/icloud-import/2024/05/IMG_7499.HEIC' || path.startsWith('/data/') ? 5 : null),
    );
    await expect(sut.info(auth, 'a1', now)).resolves.toMatchObject({ copies: { source: 'icloud' } });

    files.size = vi.fn((path: string) =>
      Promise.resolve(path.startsWith('/icloud-import/') ? 9 : path.startsWith('/data/') ? 5 : null),
    );
    await expect(sut.info(auth, 'a1', now)).resolves.toMatchObject({ copies: { source: null } });

    repository.asset.mockResolvedValue(row({ iCloudId: 'A1B2C3D4:001:x' }));
    await expect(sut.info(auth, 'a1', now)).resolves.toMatchObject({ copies: { source: 'icloud' } });
  });

  it('without what the NAS writes down, the backups are not known', async () => {
    files.backupStatus.mockResolvedValue(null);
    await expect(sut.info(auth, 'a1', now)).resolves.toMatchObject({
      copies: { disk: null, backups: null, check: 'ok' },
    });
  });

  it("adds the photo's own year to the rings (another's photo, shared)", async () => {
    repository.asset.mockResolvedValue(row({ localDateTime: '2019-03-01T10:00:00' }));
    await expect(sut.info(auth, 'a1', now)).resolves.toMatchObject({ years: [2014, 2019, 2024, 2026] });
  });

  it('has no ring for a year a camera without its clock set wrote (year 1)', async () => {
    repository.years.mockResolvedValue([1, 2014, 2024, 2026]);
    await expect(sut.info(auth, 'a1', now)).resolves.toMatchObject({ years: [2014, 2024, 2026] });
    repository.asset.mockResolvedValue(row({ localDateTime: '0001-01-01T00:00:00' }));
    await expect(sut.info(auth, 'a1', now)).resolves.toMatchObject({ years: [2014, 2024, 2026] });
  });
});
