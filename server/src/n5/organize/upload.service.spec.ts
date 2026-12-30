import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { JobName } from 'src/enum.js';
import { N5FootageLock } from 'src/n5/organize/footage-lock.js';
import { pathExists } from 'src/n5/organize/organize-fs.js';
import { UPLOAD_STAGING } from 'src/n5/organize/organize-paths.js';
import { N5UploadService } from 'src/n5/organize/upload.service.js';
import { N5SpaceRepository } from 'src/n5/space.repository.js';
import { JobRepository } from 'src/repositories/job.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { authStub } from 'test/fixtures/auth.stub.js';

const OWNER = 'space-internal-user';
const body = (text: string) => Readable.from([Buffer.from(text)]);

describe(N5UploadService.name, () => {
  let sut: N5UploadService;
  let base: string;
  let root: string;
  let spaces: { getForMember: ReturnType<typeof vi.fn> };
  let jobs: { queue: ReturnType<typeof vi.fn> };
  const at = (...parts: string[]) => path.join(root, ...parts);
  const auth = authStub.user1;

  beforeEach(async () => {
    base = await mkdtemp(path.join(tmpdir(), 'n5-upload-'));
    root = path.join(base, 'video');
    await mkdir(at('青岚'), { recursive: true });
    spaces = {
      getForMember: vi.fn().mockResolvedValue({
        id: 'space-1',
        name: '素材',
        ownerUserId: OWNER,
        libraryId: 'library-1',
        folders: [{ id: 'f1', path: root, label: 'video' }],
      }),
    };
    jobs = { queue: vi.fn().mockResolvedValue(undefined) };
    const lock = { exclusive: (_id: string, work: () => unknown) => work() };
    sut = new N5UploadService(
      spaces as unknown as N5SpaceRepository,
      lock as unknown as N5FootageLock,
      jobs as unknown as JobRepository,
      { setContext: vi.fn(), log: vi.fn() } as unknown as LoggingRepository,
    );
  });

  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('writes the file into the folder and hands it to the import at once', async () => {
    const result = await sut.upload(auth, 'space-1', { folder: at('青岚'), name: 'DJI_0001.MP4' }, body('a clip'), 6);

    expect(result).toEqual({ path: at('青岚', 'DJI_0001.MP4'), name: 'DJI_0001.MP4', size: 6 });
    expect(await readFile(at('青岚', 'DJI_0001.MP4'), 'utf8')).toBe('a clip');
    expect(jobs.queue).toHaveBeenCalledWith({
      name: JobName.LibrarySyncFiles,
      data: { libraryId: 'library-1', paths: [at('青岚', 'DJI_0001.MP4')] },
    });
    // nothing left in the staging folder
    expect(await readdir(at(UPLOAD_STAGING))).toEqual([]);
  });

  it('no longer takes a day (memory cards are imported into the photo library)', async () => {
    const dto = { day: '2015-11-07', name: 'DJI_0001.MP4' } as unknown as { name: string };
    const result = await sut.upload(auth, 'space-1', dto, body('a clip'), 6);

    expect(result.path.startsWith(at('上传'))).toBe(true);
  });

  it('never replaces a file: the new one gets a number', async () => {
    await writeFile(at('青岚', 'DJI_0001.MP4'), 'the first');
    await writeFile(at('青岚', 'DJI_0001 (2).MP4'), 'the second');

    const result = await sut.upload(auth, 'space-1', { folder: at('青岚'), name: 'DJI_0001.MP4' }, body('the third'));

    expect(result.name).toBe('DJI_0001 (3).MP4');
    expect(await readFile(at('青岚', 'DJI_0001.MP4'), 'utf8')).toBe('the first');
    expect(await readFile(at('青岚', 'DJI_0001 (3).MP4'), 'utf8')).toBe('the third');
  });

  it('puts uploads to all footage into 上传/<date>', async () => {
    const result = await sut.upload(auth, 'space-1', { name: 'a.MP4' }, body('clip'));

    expect(result.path).toMatch(new RegExp(String.raw`^${root}/上传/\d{4}-\d{2}-\d{2}/a\.MP4$`));
    expect(await pathExists(result.path)).toBe(true);
  });

  it('throws away an upload that did not arrive whole', async () => {
    await expect(
      sut.upload(auth, 'space-1', { folder: at('青岚'), name: 'a.MP4' }, body('half'), 1000),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(await pathExists(at('青岚', 'a.MP4'))).toBe(false);
    expect(await readdir(at(UPLOAD_STAGING))).toEqual([]);
    expect(jobs.queue).not.toHaveBeenCalled();
  });

  it('throws away an upload whose connection broke', async () => {
    const broken = new Readable({ read: () => {} });
    broken.push(Buffer.from('part of a clip'));
    setTimeout(() => broken.destroy(new Error('connection reset')), 10);

    await expect(sut.upload(auth, 'space-1', { folder: at('青岚'), name: 'a.MP4' }, broken)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(await readdir(at(UPLOAD_STAGING))).toEqual([]);
  });

  // built when the test runs: the folders exist only from beforeEach on
  it.each([
    ['outside the footage folder', () => ({ folder: base, name: 'a.MP4' })],
    ['into the recycle folder', () => ({ folder: at('.n5回收站'), name: 'a.MP4' })],
    ['with a name that leaves the folder', () => ({ folder: at('青岚'), name: '../a.MP4' })],
    ['with a hidden name', () => ({ folder: at('青岚'), name: '.a.MP4' })],
    ['into a folder that is not there', () => ({ folder: at('没有'), name: 'a.MP4' })],
  ])('refuses uploads %s', async (_, dto) => {
    await expect(sut.upload(auth, 'space-1', dto(), body('x'))).rejects.toBeInstanceOf(BadRequestException);
    expect(jobs.queue).not.toHaveBeenCalled();
  });

  it('refuses people who are not members of the space', async () => {
    spaces.getForMember.mockResolvedValue(undefined);

    await expect(sut.upload(auth, 'space-1', { folder: at('青岚'), name: 'a.MP4' }, body('x'))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
