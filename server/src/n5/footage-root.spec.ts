import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FOOTAGE_ROOT, isInFootageRoot } from 'src/n5/footage-root.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { StorageRepository } from 'src/repositories/storage.repository.js';
import { automock } from 'test/utils.js';

describe('footage root', () => {
  it('defaults to /footage', () => {
    expect(FOOTAGE_ROOT).toBe('/footage');
  });

  it.each([
    ['/footage', true],
    ['/footage/video/DJI_0001.MP4', true],
    ['/footage/video/../video/a.mp4', true],
    ['/footage-x/a.mp4', false],
    ['/footage/../data/upload/a.jpg', false],
    ['/data/upload/a.jpg', false],
    ['footage/video/a.mp4', false],
  ])('%s is in the footage root: %s', (path, expected) => {
    expect(isInFootageRoot(path)).toBe(expected);
  });
});

describe('storage repository never removes footage originals', () => {
  let sut: StorageRepository;
  let logger: LoggingRepository;

  beforeEach(() => {
    // eslint-disable-next-line no-sparse-arrays
    logger = automock(LoggingRepository, { args: [, { getEnv: () => ({}) }], strict: false });
    sut = new StorageRepository(logger);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not unlink a file in the footage root', async () => {
    const unlink = vi.spyOn(fs, 'unlink').mockResolvedValue();

    await sut.unlink('/footage/video/trip/DJI_0001.MP4');

    expect(unlink).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalled();
  });

  it('still unlinks files outside the footage root', async () => {
    const unlink = vi.spyOn(fs, 'unlink').mockResolvedValue();

    await sut.unlink('/data/thumbs/a.webp');

    expect(unlink).toHaveBeenCalledWith('/data/thumbs/a.webp');
  });

  it('does not remove a folder in the footage root', async () => {
    const remove = vi.spyOn(fs, 'rm').mockResolvedValue();

    await sut.unlinkDir('/footage/video/trip', { recursive: true, force: true });

    expect(remove).not.toHaveBeenCalled();
  });

  it('does not clean up empty folders in the footage root', async () => {
    const inspect = vi.spyOn(fs, 'lstat').mockRejectedValue(new Error('cannot walk footage'));

    await sut.removeEmptyDirs('/footage/video');

    expect(inspect).not.toHaveBeenCalled();
  });

  it('still cleans up empty folders outside the footage root', async () => {
    await using root = await fs.mkdtempDisposable(join(tmpdir(), 'amber-storage-'));
    const empty = join(root.path, 'empty');
    await fs.mkdir(empty);

    await sut.removeEmptyDirs(root.path);

    await expect(fs.stat(empty)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('refuses to move a file out of the footage root', async () => {
    const rename = vi.spyOn(fs, 'rename').mockResolvedValue();

    await expect(sut.rename('/footage/video/trip/DJI_0001.MP4', '/data/DJI_0001.MP4')).rejects.toThrow();

    expect(rename).not.toHaveBeenCalled();
  });
});
