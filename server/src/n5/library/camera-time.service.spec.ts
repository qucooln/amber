import { AssetType, JobName } from 'src/enum.js';
import { N5CameraTimeRepository } from 'src/n5/library/camera-time.repository.js';
import { N5CameraTimeService } from 'src/n5/library/camera-time.service.js';
import { AssetRepository } from 'src/repositories/asset.repository.js';
import { JobRepository } from 'src/repositories/job.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { automock } from 'test/utils.js';

const clip = {
  type: AssetType.Video,
  originalFileName: 'DJI_20151107122253_0009_D.MP4',
  libraryId: null,
  // what upstream made of the clip's UTC time: 8 hours early
  localDateTime: new Date('2015-11-07T04:22:53.000Z'),
  // the moment, in UTC
  dateTimeOriginal: new Date('2015-11-07T04:22:53.000Z'),
  timeZone: 'UTC',
  locked: false,
  sidecar: false,
};

describe(N5CameraTimeService.name, () => {
  let sut: N5CameraTimeService;
  let repository: { get: ReturnType<typeof vi.fn> };
  let assets: { upsertExif: ReturnType<typeof vi.fn> };
  let jobs: { queue: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    repository = { get: vi.fn().mockResolvedValue(clip) };
    assets = { upsertExif: vi.fn().mockResolvedValue(undefined) };
    jobs = { queue: vi.fn().mockResolvedValue(undefined) };
    // eslint-disable-next-line no-sparse-arrays
    const logger = automock(LoggingRepository, { args: [, { getEnv: () => ({}) }], strict: false });
    sut = new N5CameraTimeService(
      repository as unknown as N5CameraTimeRepository,
      assets as unknown as AssetRepository,
      jobs as unknown as JobRepository,
      logger,
    );
  });

  it('sets the time of the name the way "change date" does: with its offset, locked, then written to the sidecar', async () => {
    await expect(sut.fix('a')).resolves.toBe(true);

    expect(assets.upsertExif).toHaveBeenCalledWith({
      exif: {
        assetId: 'a',
        dateTimeOriginal: '2015-11-07T12:22:53.000+08:00',
        timeZone: 'UTC+8',
        lockedProperties: expect.arrayContaining(['dateTimeOriginal', 'timeZone']),
      },
      lockedPropertiesBehavior: 'append',
    });
    expect(jobs.queue).toHaveBeenCalledWith({ name: JobName.SidecarWrite, data: { id: 'a' } });
  });

  it.each([
    ['a time being set by hand', { locked: true }],
    ['a clip someone set a time or a place for (it has a sidecar)', { sidecar: true }],
    ['footage, which is an external library', { libraryId: 'library-1' }],
    ['photos', { type: AssetType.Image }],
    ['other names', { originalFileName: 'IMG_9313.MOV' }],
    ['a clip already at that time', { localDateTime: new Date('2015-11-07T12:22:53.000Z'), timeZone: 'UTC+8' }],
  ])('leaves alone %s', async (_, change) => {
    repository.get.mockResolvedValue({ ...clip, ...change });

    await expect(sut.fix('a')).resolves.toBe(false);
    expect(assets.upsertExif).not.toHaveBeenCalled();
    expect(jobs.queue).not.toHaveBeenCalled();
  });

  it('when forced, also changes what had a time set before, and photos (of live photos)', async () => {
    repository.get.mockResolvedValue({ ...clip, sidecar: true });
    await expect(sut.fix('a', { force: true })).resolves.toBe(true);

    repository.get.mockResolvedValue({
      ...clip,
      type: AssetType.Image,
      originalFileName: 'DJI_20151107122253_0009_D.JPG',
    });
    await expect(sut.fix('b', { force: true })).resolves.toBe(true);

    // a time being changed by hand right now, and footage, stay
    repository.get.mockResolvedValue({ ...clip, locked: true });
    await expect(sut.fix('c', { force: true })).resolves.toBe(false);
    repository.get.mockResolvedValue({ ...clip, libraryId: 'library-1' });
    await expect(sut.fix('d', { force: true })).resolves.toBe(false);
  });

  it('gives the zone to a clip that shows the right wall clock without one', async () => {
    repository.get.mockResolvedValue({ ...clip, localDateTime: new Date('2015-11-07T12:22:53.000Z'), timeZone: 'UTC' });

    await expect(sut.fix('a')).resolves.toBe(true);
    expect(assets.upsertExif.mock.calls[0][0].exif.timeZone).toBe('UTC+8');
  });

  it('takes the offset of the camera from the clip, abroad too', async () => {
    // a camera set to a zone 5 hours ahead of UTC
    repository.get.mockResolvedValue({ ...clip, dateTimeOriginal: new Date('2015-11-07T07:22:53.000Z') });

    await sut.fix('a');

    expect(assets.upsertExif.mock.calls[0][0].exif.dateTimeOriginal).toBe('2015-11-07T12:22:53.000+05:00');
  });

  it('never fails the metadata job', async () => {
    assets.upsertExif.mockRejectedValue(new Error('db down'));

    await expect(sut.onAssetMetadataExtracted({ assetId: 'a', userId: 'u' })).resolves.toBeUndefined();
  });
});
