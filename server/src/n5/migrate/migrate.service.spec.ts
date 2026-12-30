import { ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { StorageCore } from 'src/cores/storage.core.js';
import { AssetMediaStatus } from 'src/dtos/asset-media-response.dto.js';
import { N5CameraTimeService } from 'src/n5/library/camera-time.service.js';
import { cloneVerified, sha1File } from 'src/n5/migrate/migrate-copy.js';
import {
  CameraNamedRow,
  FootageAssetRow,
  MigrationRow,
  N5MigrateRepository,
} from 'src/n5/migrate/migrate.repository.js';
import { N5MigrateService, isRenamedCameraClip } from 'src/n5/migrate/migrate.service.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { TrashRepository } from 'src/repositories/trash.repository.js';
import { UserRepository } from 'src/repositories/user.repository.js';
import { AlbumService } from 'src/services/album.service.js';
import { AssetMediaService } from 'src/services/asset-media.service.js';
import { authStub } from 'test/fixtures/auth.stub.js';
import { automock } from 'test/utils.js';

vi.mock('src/n5/migrate/migrate-copy.js', () => ({ cloneVerified: vi.fn(), sha1File: vi.fn() }));

const sha1 = (text: string) => createHash('sha1').update(text).digest();
const USER = authStub.admin.user.id;

const clip = (id: string, name: string, size = 100): FootageAssetRow => ({
  id,
  originalPath: `/footage/video/青岚&白屿_201510/source/${name}`,
  originalFileName: name,
  fileCreatedAt: new Date('2015-10-17T03:20:28.000Z'),
  fileModifiedAt: new Date('2015-10-17T03:22:00.000Z'),
  duration: null,
  size,
});

// the footage of the space, and what the photo library has
const NEW = clip('f-new', 'DJI_20151017112028_0152_D.MP4', 300);
const MIMO = clip('f-mimo', 'DJI_20151107145752_0064_D.MP4', 200);
const IPHONE = clip('f-iphone', 'B207_IMG_9313.MOV', 50);
const TRASHED = clip('f-trashed', 'DJI_20151017110000_0167_D.MP4', 10);
const MIMO_NAME = 'Video_2048613_DJI_20151107145752_0064_D_MP4_518204736_14000_2015110714581_video_original.mp4';

const albumAssetIds = () => Promise.resolve(['l-new', 'l-mimo', 'a-photo']);
const originalPath = (id: string) => Promise.resolve(`/data/library/admin/${id}`);

class FakeRepository {
  footageList = [NEW, MIMO, IPHONE, TRASHED];
  map = new Map<string, MigrationRow>();
  library = new Map<string, { id: string; originalFileName: string; trashed: boolean }>([
    [sha1(MIMO.id).toString('hex'), { id: 'l-mimo', originalFileName: MIMO_NAME, trashed: false }],
    [sha1(IPHONE.id).toString('hex'), { id: 'l-iphone', originalFileName: 'IMG_9313.MOV', trashed: false }],
    [sha1(TRASHED.id).toString('hex'), { id: 'l-trashed', originalFileName: TRASHED.originalFileName, trashed: true }],
  ]);
  renamed: [string, string][] = [];
  albums = new Map<string, string>();
  visibility = new Map<string, string>();
  collectionList = [{ id: 'c1', name: '青岚&白屿', assetIds: [NEW.id, MIMO.id, 'a-photo'] }];
  cameraNamedList: CameraNamedRow[] = [];

  footage = vi.fn(() => Promise.resolve(this.footageList));
  libraryByChecksum = vi.fn((_userId: string, checksum: Buffer) => {
    const match = this.library.get(checksum.toString('hex'));
    return Promise.resolve(match ? { ...match, checksum } : undefined);
  });
  rows = vi.fn(() =>
    Promise.resolve(
      this.map
        .values()
        .map((row) => ({ ...row }))
        .toArray(),
    ),
  );
  plan = vi.fn((row: Omit<MigrationRow, 'renamedFrom' | 'error'>) => {
    const before = this.map.get(row.footageAssetId);
    if (!before || before.status === 'planned' || before.status === 'failed') {
      this.map.set(row.footageAssetId, { ...row, renamedFrom: null, error: null });
    }
    return Promise.resolve();
  });
  done = vi.fn((id: string, status: 'copied' | 'existing', libraryAssetId: string) => {
    Object.assign(this.map.get(id)!, { status, libraryAssetId, error: null });
    return Promise.resolve();
  });
  failed = vi.fn((id: string, error: string) => {
    Object.assign(this.map.get(id)!, { status: 'failed', error });
    return Promise.resolve();
  });
  rename = vi.fn((id: string, libraryAssetId: string, from: string, to: string) => {
    this.renamed.push([libraryAssetId, to]);
    this.map.get(id)!.renamedFrom = from;
    return Promise.resolve();
  });
  cameraNamed = vi.fn(() => Promise.resolve(this.cameraNamedList));
  collections = vi.fn(() =>
    Promise.resolve(this.collectionList.map((item) => ({ ...item, albumId: this.albums.get(item.id) ?? null }))),
  );
  rememberAlbum = vi.fn((collectionId: string, albumId: string) => {
    this.albums.set(collectionId, albumId);
    return Promise.resolve();
  });
  hiddenCount = vi.fn((ids: string[]) =>
    Promise.resolve(ids.filter((id) => this.visibility.get(id) === 'hidden').length),
  );
  setFootageVisibility = vi.fn((ids: string[], visibility: string) => {
    for (const id of ids) {
      this.visibility.set(id, visibility);
    }
    return Promise.resolve(ids.length);
  });
  check = vi.fn(() =>
    Promise.resolve(
      this.map
        .values()
        .map((row) => ({
          footageAssetId: row.footageAssetId,
          fileName: row.fileName,
          size: row.size,
          checksum: row.checksum,
          libraryAssetId: row.libraryAssetId,
          libraryChecksum: row.libraryAssetId ? row.checksum : null,
          librarySize: row.libraryAssetId ? row.size : null,
          ownerId: row.libraryAssetId ? USER : null,
          deletedAt: null,
        }))
        .toArray(),
    ),
  );
  albumAssetIds = vi.fn(albumAssetIds);
  originalPath = vi.fn(originalPath);
}

describe(N5MigrateService.name, () => {
  let sut: N5MigrateService;
  let repo: FakeRepository;
  let media: { uploadAsset: ReturnType<typeof vi.fn> };
  let albums: { create: ReturnType<typeof vi.fn>; addAssets: ReturnType<typeof vi.fn> };
  let trash: { restoreAll: ReturnType<typeof vi.fn> };
  let cameraTime: { fix: ReturnType<typeof vi.fn> };
  const auth = authStub.admin;

  const settle = async () => {
    await vi.waitFor(async () => {
      const { progress } = await sut.status(auth);
      expect(progress.phase).toBe('idle');
    });
    return sut.status(auth);
  };

  beforeEach(() => {
    StorageCore.setMediaLocation('/data');
    repo = new FakeRepository();
    // a clip's content is told by its id here
    vi.mocked(sha1File).mockImplementation((file: string) =>
      Promise.resolve(sha1([NEW, MIMO, IPHONE, TRASHED].find(({ originalPath }) => originalPath === file)!.id)),
    );
    vi.mocked(cloneVerified).mockResolvedValue(undefined);
    media = { uploadAsset: vi.fn().mockResolvedValue({ id: 'l-new', status: AssetMediaStatus.CREATED }) };
    albums = {
      create: vi.fn().mockResolvedValue({ id: 'album-1' }),
      addAssets: vi.fn().mockResolvedValue([]),
    };
    trash = { restoreAll: vi.fn().mockResolvedValue(1) };
    cameraTime = { fix: vi.fn().mockResolvedValue(true) };
    const users = {
      get: vi.fn().mockResolvedValue({ ...authStub.admin.user, quotaUsageInBytes: 0, quotaSizeInBytes: null }),
    };
    // eslint-disable-next-line no-sparse-arrays
    const logger = automock(LoggingRepository, { args: [, { getEnv: () => ({}) }], strict: false });
    sut = new N5MigrateService(
      repo as unknown as N5MigrateRepository,
      users as unknown as UserRepository,
      trash as unknown as TrashRepository,
      media as unknown as AssetMediaService,
      albums as unknown as AlbumService,
      cameraTime as unknown as N5CameraTimeService,
      logger,
    );
  });

  it('tells a Mimo copy of a camera clip by the camera name in it, and nothing else', () => {
    expect(isRenamedCameraClip(MIMO_NAME, MIMO.originalFileName)).toBe(true);
    expect(isRenamedCameraClip('IMG_9313.MOV', 'B207_IMG_9313.MOV')).toBe(false);
    expect(isRenamedCameraClip(MIMO.originalFileName, MIMO.originalFileName)).toBe(false);
  });

  describe('plan', () => {
    it('reads every clip and sorts it: to copy, already in the photo library, in its trash', async () => {
      sut.plan(auth);
      const { report } = await settle();

      expect(report).toMatchObject({
        footage: 4,
        unplanned: 0,
        planned: { count: 2, bytes: 310 },
        existing: { count: 2, bytes: 250 },
        copied: { count: 0, bytes: 0 },
        trashed: [TRASHED.originalFileName],
        renames: [{ from: MIMO_NAME, to: MIMO.originalFileName, done: false }],
        albums: [{ name: '青岚&白屿', assets: 3, albumId: null }],
      });
      expect(repo.map.get(MIMO.id)).toMatchObject({ status: 'existing', libraryAssetId: 'l-mimo' });
      // nothing is copied by a plan
      expect(cloneVerified).not.toHaveBeenCalled();
      expect(media.uploadAsset).not.toHaveBeenCalled();
    });

    it('does not run twice at once', async () => {
      sut.plan(auth);
      expect(() => sut.start(auth)).toThrow(ConflictException);
      await settle();
    });
  });

  describe('start', () => {
    beforeEach(async () => {
      sut.plan(auth);
      await settle();
    });

    it('copies in what the photo library does not have, the way an upload does', async () => {
      sut.start(auth);
      const { report, progress } = await settle();

      expect(cloneVerified).toHaveBeenCalledOnce();
      const [source, target, checksum] = vi.mocked(cloneVerified).mock.calls[0];
      expect(source).toBe(NEW.originalPath);
      expect(target.startsWith(`/data/upload/${USER}/`) && target.endsWith('.MP4')).toBe(true);
      expect(checksum).toEqual(sha1(NEW.id));
      expect(media.uploadAsset).toHaveBeenCalledWith(
        expect.objectContaining({ user: expect.objectContaining({ id: USER }) }),
        expect.objectContaining({ filename: NEW.originalFileName, fileCreatedAt: NEW.fileCreatedAt }),
        expect.objectContaining({ originalPath: target, checksum: sha1(NEW.id), size: NEW.size }),
      );
      expect(report.copied).toEqual({ count: 1, bytes: 300 });
      expect(progress.last).toMatchObject({ phase: 'copying', error: null });
    });

    it('brings back from the trash what is there instead of copying it again', async () => {
      sut.start(auth);
      await settle();

      expect(trash.restoreAll).toHaveBeenCalledWith(['l-trashed']);
      expect(repo.map.get(TRASHED.id)).toMatchObject({ status: 'existing', libraryAssetId: 'l-trashed' });
    });

    it('gives Mimo copies their camera name back and the time of it; iPhone names stay', async () => {
      repo.cameraNamedList = [
        // a live photo put in the photo library before its time was right
        {
          id: 'l-live',
          originalFileName: 'DJI_20151107122253_0009_D.JPG',
          localDateTime: new Date('2015-11-07T04:22:53Z'),
          dateTimeOriginal: new Date('2015-11-07T04:22:53Z'),
          timeZone: 'UTC+0',
        },
        {
          id: 'l-right',
          originalFileName: 'DJI_20151107171403_0131_D.JPG',
          localDateTime: new Date('2015-11-07T17:14:03Z'),
          dateTimeOriginal: new Date('2015-11-07T09:14:03Z'),
          timeZone: 'UTC+8',
        },
        // just copied: its time is set once upstream has read it
        {
          id: 'l-new',
          originalFileName: NEW.originalFileName,
          localDateTime: new Date('2015-10-17T03:20:28Z'),
          dateTimeOriginal: null,
          timeZone: null,
        },
      ];
      sut.start(auth);
      await settle();

      expect(repo.renamed).toEqual([['l-mimo', MIMO.originalFileName]]);
      expect(new Set(cameraTime.fix.mock.calls.map(([id]) => id))).toEqual(new Set(['l-live', 'l-mimo']));
      expect(cameraTime.fix).toHaveBeenCalledWith('l-mimo', { force: true });
    });

    it('turns the collections into albums of what the footage became', async () => {
      sut.start(auth);
      await settle();

      expect(albums.create).toHaveBeenCalledWith(expect.anything(), {
        albumName: '青岚&白屿',
        assetIds: ['l-new', 'l-mimo', 'a-photo'],
      });
      expect(repo.albums.get('c1')).toBe('album-1');

      // run again: the album is added to, not made twice
      sut.start(auth);
      await settle();
      expect(albums.create).toHaveBeenCalledOnce();
      expect(albums.addAssets).toHaveBeenCalledWith(expect.anything(), 'album-1', {
        ids: ['l-new', 'l-mimo', 'a-photo'],
      });
    });

    it('notes a clip that could not be copied, and tries it again next time', async () => {
      vi.mocked(cloneVerified).mockRejectedValueOnce(new Error('copy-mismatch'));
      sut.start(auth);
      const first = await settle();
      expect(first.report.failed).toEqual([{ fileName: NEW.originalFileName, error: 'copy-mismatch' }]);

      sut.start(auth);
      const second = await settle();
      expect(second.report.failed).toEqual([]);
      expect(second.report.copied.count).toBe(1);
    });

    it('stops when cancelled', async () => {
      vi.mocked(cloneVerified).mockImplementation(
        (_source, _target, _checksum, signal) =>
          new Promise((_resolve, reject) => signal?.addEventListener('abort', () => reject(new Error('aborted')))),
      );
      sut.start(auth);
      await vi.waitFor(() => expect(cloneVerified).toHaveBeenCalled());
      expect(sut.cancel()).toEqual({ cancelled: true });

      const { progress } = await settle();
      expect(progress.last).toMatchObject({ phase: 'copying', error: 'cancelled' });
      expect(repo.map.get(NEW.id)?.status).toBe('planned');
    });
  });

  describe('after the move', () => {
    beforeEach(async () => {
      sut.plan(auth);
      await settle();
      sut.start(auth);
      await settle();
    });

    it('checks every copy against its clip, and the albums', async () => {
      sut.verify(auth, false);
      const { verify } = await settle();

      expect(verify).toEqual({
        checked: 4,
        deep: false,
        problems: [],
        albums: [{ name: '青岚&白屿', expected: 3, inAlbum: 3 }],
      });
    });

    it('reads the files themselves when asked to', async () => {
      vi.mocked(sha1File).mockResolvedValue(sha1('something else'));
      sut.verify(auth, true);
      const { verify } = await settle();

      expect(verify?.problems.map(({ problem }) => problem)).toEqual(['file', 'file', 'file', 'file']);
    });

    it('hides the moved footage from the footage pages, and shows it again', async () => {
      await expect(sut.hide(auth, true)).resolves.toEqual({ changed: 4 });
      const hidden = await sut.status(auth);
      expect(hidden.report.hidden).toBe(4);

      await sut.hide(auth, false);
      const shown = await sut.status(auth);
      expect(shown.report.hidden).toBe(0);
    });
  });
});
