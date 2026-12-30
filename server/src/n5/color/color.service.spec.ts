import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AssetType, ColorPrimaries, ColorTransfer, JobName } from 'src/enum.js';
import { N5ColorTagRepository } from 'src/n5/color/color-tags.repository.js';
import { N5ColorRepository } from 'src/n5/color/color.repository.js';
import { N5ColorService } from 'src/n5/color/color.service.js';
import { N5SpaceRepository } from 'src/n5/space.repository.js';
import { AccessRepository } from 'src/repositories/access.repository.js';
import { JobRepository } from 'src/repositories/job.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { MediaRepository } from 'src/repositories/media.repository.js';
import { StorageRepository } from 'src/repositories/storage.repository.js';
import { checkAccess } from 'src/utils/access.js';
import { authStub } from 'test/fixtures/auth.stub.js';
import { automock } from 'test/utils.js';

vi.mock('src/utils/access.js', () => ({ checkAccess: vi.fn() }));

const V1 = 'DJI OSMO Pocket 4P D-Log to Rec.709 V1.0 size33.cube';
const V2 = 'DJI OSMO Pocket 4P D-Log to Rec.709 V2.0 size33.cube';
const clip = {
  assetId: 'clip-1',
  ownerId: 'owner-1',
  originalPath: '/footage/video/DJI_0001_D.MP4',
  type: AssetType.Video,
};
const color = {
  assetId: 'clip-1',
  ownerId: 'owner-1',
  profile: 'dji-dlog',
  camera: 'Pocket 4P',
  detectedAt: new Date(),
  restore: null,
  lut: null,
  ownerEnabled: true,
  ownerLut: V2,
};

describe(N5ColorService.name, () => {
  let sut: N5ColorService;
  let colors: Record<string, ReturnType<typeof vi.fn>>;
  let tags: { read: ReturnType<typeof vi.fn>; end: ReturnType<typeof vi.fn> };
  let spaces: { getForMember: ReturnType<typeof vi.fn> };
  let media: { probe: ReturnType<typeof vi.fn> };
  let jobs: { queue: ReturnType<typeof vi.fn>; queueAll: ReturnType<typeof vi.fn> };
  let storage: { readdir: ReturnType<typeof vi.fn>; readFile: ReturnType<typeof vi.fn> };
  let logger: LoggingRepository;

  beforeEach(() => {
    colors = {
      getAsset: vi.fn().mockResolvedValue(clip),
      saveDetection: vi.fn().mockResolvedValue(undefined),
      listUndetected: vi.fn().mockResolvedValue([]),
      ensureOwnerProfile: vi.fn().mockResolvedValue(undefined),
      getAssetColor: vi.fn().mockResolvedValue(color),
      getOwnerSummary: vi.fn().mockResolvedValue({ counts: [], settings: [] }),
      setOwnerProfile: vi.fn().mockResolvedValue(undefined),
      listOwnerProfileAssets: vi.fn().mockResolvedValue([]),
      setAssetOverrides: vi.fn().mockResolvedValue(undefined),
    };
    tags = {
      read: vi.fn().mockResolvedValue({ DjiCameraColorGammaSxS: 'D-Log', Encoder: 'DJI OsmoPocket4P' }),
      end: vi.fn(),
    };
    spaces = { getForMember: vi.fn().mockResolvedValue({ id: 'space-1', ownerUserId: 'owner-1' }) };
    vi.mocked(checkAccess).mockImplementation((_access, { ids }) => Promise.resolve(new Set(ids)));
    media = { probe: vi.fn().mockResolvedValue({ videoStreams: [{ colorPrimaries: ColorPrimaries.Bt709 }] }) };
    jobs = { queue: vi.fn(), queueAll: vi.fn() };
    storage = {
      readdir: vi.fn().mockResolvedValue([V2, V1]),
      readFile: vi.fn().mockResolvedValue(Buffer.from('cube')),
    };
    // eslint-disable-next-line no-sparse-arrays
    logger = automock(LoggingRepository, { args: [, { getEnv: () => ({}) }], strict: false });
    sut = new N5ColorService(
      colors as unknown as N5ColorRepository,
      tags as unknown as N5ColorTagRepository,
      spaces as unknown as N5SpaceRepository,
      {} as AccessRepository,
      media as unknown as MediaRepository,
      jobs as unknown as JobRepository,
      storage as unknown as StorageRepository,
      logger,
    );
  });

  describe('detect', () => {
    it('saves the color mode and gives a new owner the default setting with the newest LUT', async () => {
      await sut.detect('clip-1');

      expect(tags.read).toHaveBeenCalledWith(clip.originalPath);
      expect(colors.saveDetection).toHaveBeenCalledWith('clip-1', 'dji-dlog', 'Pocket 4P');
      expect(colors.ensureOwnerProfile).toHaveBeenCalledWith('owner-1', 'dji-dlog', true, V2);
    });

    it('regenerates the thumbnails of a clip that gets restored', async () => {
      colors.getAssetColor.mockResolvedValueOnce({ ...color, profile: null, detectedAt: null });

      await sut.detect('clip-1');

      expect(jobs.queue).toHaveBeenCalledWith({ name: JobName.AssetGenerateThumbnails, data: { id: 'clip-1' } });
    });

    it('leaves the thumbnails of an upload to upstream, which makes them next with the LUT', async () => {
      colors.getAssetColor.mockResolvedValueOnce({ ...color, profile: null, detectedAt: null });

      await sut.onAssetMetadataExtracted({ assetId: 'clip-1', userId: 'u', source: 'upload' });

      expect(colors.saveDetection).toHaveBeenCalled();
      expect(jobs.queue).not.toHaveBeenCalled();
    });

    it('does not make the thumbnails again when nothing changed, and skips a clip read again for its sidecar', async () => {
      await sut.detect('clip-1');
      expect(jobs.queue).not.toHaveBeenCalled();

      await sut.onAssetMetadataExtracted({ assetId: 'clip-1', userId: 'u', source: 'sidecar-write' });
      expect(tags.read).toHaveBeenCalledOnce();
    });

    it('leaves Rec.709 clips alone', async () => {
      tags.read.mockResolvedValue({ DjiCameraColorGammaSxS: 'Rec.709', Encoder: 'DJI OsmoPocket4P' });
      colors.getAssetColor.mockResolvedValue({ ...color, profile: 'rec709', ownerEnabled: null, ownerLut: null });

      await sut.detect('clip-1');

      expect(colors.saveDetection).toHaveBeenCalledWith('clip-1', 'rec709', 'Pocket 4P');
      expect(colors.ensureOwnerProfile).not.toHaveBeenCalled();
      expect(jobs.queue).not.toHaveBeenCalled();
    });

    it('uses the video color tags for Apple Log, which is not restored by default', async () => {
      tags.read.mockResolvedValue({ Model: 'Apple iPhone 15 Pro Max 13mm' });
      media.probe.mockResolvedValue({
        videoStreams: [{ colorPrimaries: ColorPrimaries.Bt2020, colorTransfer: ColorTransfer.Unknown }],
      });
      storage.readdir.mockRejectedValue(new Error('ENOENT'));

      await sut.detect('clip-1');

      expect(colors.saveDetection).toHaveBeenCalledWith('clip-1', 'apple-log', 'iPhone 15 Pro Max 13mm');
      expect(colors.ensureOwnerProfile).toHaveBeenCalledWith('owner-1', 'apple-log', false, null);
    });

    it('looks at the videos of the photo library too, and skips photos and assets that are gone', async () => {
      colors.getAsset
        .mockResolvedValueOnce({ ...clip, type: AssetType.Image })
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce({ ...clip, ownerId: 'person-1', originalPath: '/data/library/u/DJI_0002_D.MP4' });

      await sut.detect('photo');
      await sut.detect('gone');
      expect(tags.read).not.toHaveBeenCalled();
      expect(colors.saveDetection).not.toHaveBeenCalled();

      await sut.detect('library-clip');
      expect(tags.read).toHaveBeenCalledWith('/data/library/u/DJI_0002_D.MP4');
      expect(colors.ensureOwnerProfile).toHaveBeenCalledWith('person-1', 'dji-dlog', true, V2);
    });

    it('never fails the metadata job when a clip cannot be read', async () => {
      tags.read.mockRejectedValue(new Error('timeout'));

      await expect(sut.onAssetMetadataExtracted({ assetId: 'clip-1', userId: 'u' })).resolves.toBeUndefined();
      expect(colors.saveDetection).not.toHaveBeenCalled();
    });
  });

  it('looks at every clip not looked at yet, paging past the ones that fail', async () => {
    colors.listUndetected.mockResolvedValueOnce(['a', 'b']).mockResolvedValueOnce(['c']).mockResolvedValueOnce([]);
    tags.read.mockRejectedValueOnce(new Error('broken file'));

    await sut.backfill();

    expect(colors.listUndetected).toHaveBeenNthCalledWith(1, null, 100);
    expect(colors.listUndetected).toHaveBeenNthCalledWith(2, 'b', 100);
    expect(colors.listUndetected).toHaveBeenNthCalledWith(3, 'c', 100);
    expect(colors.saveDetection).toHaveBeenCalledTimes(2);
  });

  describe('getThumbnailLutPath', () => {
    it('gives the path of the LUT the clip uses', async () => {
      await expect(sut.getThumbnailLutPath('clip-1')).resolves.toBe(`/data/n5/luts/dji-dlog/${V2}`);
    });

    it('gives nothing when the LUT file is gone', async () => {
      storage.readdir.mockResolvedValue([V1]);

      await expect(sut.getThumbnailLutPath('clip-1')).resolves.toBeNull();
    });

    it('gives nothing for clips without a color mode or assets that are gone', async () => {
      colors.getAssetColor.mockResolvedValueOnce({ ...color, profile: null }).mockResolvedValueOnce(undefined);

      await expect(sut.getThumbnailLutPath('clip-1')).resolves.toBeNull();
      await expect(sut.getThumbnailLutPath('photo')).resolves.toBeNull();
    });
  });

  describe('settings', () => {
    it('describes each color mode of a space with its count and LUTs', async () => {
      colors.getOwnerSummary.mockResolvedValue({
        counts: [
          { profile: 'dji-dlog', camera: 'Pocket 4P', count: 210 },
          { profile: 'rec709', camera: 'Pocket 4P', count: 6 },
        ],
        settings: [{ profile: 'dji-dlog', enabled: true, lut: V2 }],
      });

      const result = await sut.getSpaceColor(authStub.user1, 'space-1');

      expect(colors.getOwnerSummary).toHaveBeenCalledWith('owner-1');
      expect(result.spaceId).toBe('space-1');

      expect(result.profiles).toEqual([
        {
          profile: 'dji-dlog',
          restorable: true,
          count: 210,
          cameras: ['Pocket 4P'],
          enabled: true,
          lut: V2,
          luts: [V1, V2],
        },
        { profile: 'rec709', restorable: false, count: 6, cameras: ['Pocket 4P'], enabled: false, lut: null, luts: [] },
      ]);
    });

    it('changes the default of a space and regenerates its clips', async () => {
      colors.listOwnerProfileAssets.mockResolvedValue(['a', 'b']);

      await expect(
        sut.setSpaceColor(authStub.user1, 'space-1', { profile: 'dji-dlog', enabled: true, lut: V1 }),
      ).resolves.toEqual({ regenerated: 2 });

      expect(colors.setOwnerProfile).toHaveBeenCalledWith('owner-1', 'dji-dlog', true, V1);
      expect(jobs.queueAll).toHaveBeenCalledWith([
        { name: JobName.AssetGenerateThumbnails, data: { id: 'a' } },
        { name: JobName.AssetGenerateThumbnails, data: { id: 'b' } },
      ]);
    });

    it('only accepts LUTs that are in the folder of that color mode', async () => {
      await expect(
        sut.setSpaceColor(authStub.user1, 'space-1', { profile: 'dji-dlog', enabled: true, lut: 'other.cube' }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        sut.setSpaceColor(authStub.user1, 'space-1', { profile: 'rec709', enabled: true, lut: null }),
      ).rejects.toThrow(BadRequestException);
      expect(colors.setOwnerProfile).not.toHaveBeenCalled();
    });

    it('refuses spaces you are not a member of', async () => {
      spaces.getForMember.mockResolvedValue(undefined);

      await expect(sut.getSpaceColor(authStub.user1, 'space-1')).rejects.toThrow(ForbiddenException);
      await expect(
        sut.setSpaceColor(authStub.user1, 'space-1', { profile: 'dji-dlog', enabled: false, lut: null }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('clips', () => {
    it('tells the viewer which LUT a clip uses and which it could use', async () => {
      await expect(sut.getAssetColor(authStub.user1, 'clip-1')).resolves.toEqual({
        assetId: 'clip-1',
        profile: 'dji-dlog',
        camera: 'Pocket 4P',
        restorable: true,
        restore: null,
        lut: null,
        effectiveLut: V2,
        luts: [V1, V2],
      });
    });

    it('says nothing about assets you cannot see', async () => {
      vi.mocked(checkAccess).mockResolvedValue(new Set());

      await expect(sut.getAssetColor(authStub.user1, 'photo')).resolves.toEqual({
        assetId: 'photo',
        profile: null,
        camera: null,
        restorable: false,
        restore: null,
        lut: null,
        effectiveLut: null,
        luts: [],
      });
      expect(colors.getAssetColor).not.toHaveBeenCalled();
    });

    it('saves a setting for several clips and regenerates them', async () => {
      await expect(
        sut.setAssetsColor(authStub.user1, { assetIds: ['a', 'b'], restore: false, lut: null }),
      ).resolves.toEqual({ updated: 2 });

      expect(checkAccess).toHaveBeenCalledWith(expect.anything(), {
        auth: authStub.user1,
        permission: 'asset.update',
        ids: ['a', 'b'],
      });
      expect(colors.setAssetOverrides).toHaveBeenCalledWith(['a', 'b'], false, null);
      expect(jobs.queueAll).toHaveBeenCalledOnce();
    });

    it('refuses clips you may not change', async () => {
      vi.mocked(checkAccess).mockResolvedValue(new Set(['a']));

      await expect(
        sut.setAssetsColor(authStub.user1, { assetIds: ['a', 'not-mine'], restore: true, lut: null }),
      ).rejects.toThrow(ForbiddenException);
      expect(colors.setAssetOverrides).not.toHaveBeenCalled();
    });
  });

  describe('the photo library', () => {
    it('keeps the setting of your own videos under you', async () => {
      colors.getOwnerSummary.mockResolvedValue({
        counts: [{ profile: 'dji-dlog', camera: 'Pocket 4P', count: 12 }],
        settings: [{ profile: 'dji-dlog', enabled: false, lut: V1 }],
      });

      await expect(sut.getLibraryColor(authStub.user1)).resolves.toEqual({
        profiles: [
          {
            profile: 'dji-dlog',
            restorable: true,
            count: 12,
            cameras: ['Pocket 4P'],
            enabled: false,
            lut: V1,
            luts: [V1, V2],
          },
        ],
      });
      expect(colors.getOwnerSummary).toHaveBeenCalledWith(authStub.user1.user.id);
    });

    it('changes it and regenerates your videos of that color mode', async () => {
      colors.listOwnerProfileAssets.mockResolvedValue(['v']);

      await expect(
        sut.setLibraryColor(authStub.user1, { profile: 'dji-dlog', enabled: true, lut: V2 }),
      ).resolves.toEqual({ regenerated: 1 });
      expect(colors.setOwnerProfile).toHaveBeenCalledWith(authStub.user1.user.id, 'dji-dlog', true, V2);
      expect(colors.listOwnerProfileAssets).toHaveBeenCalledWith(authStub.user1.user.id, 'dji-dlog');
    });
  });

  it('serves the LUTs of the LUT folder only', async () => {
    await expect(sut.getLut('dji-dlog', V2)).resolves.toBe('cube');
    expect(storage.readFile).toHaveBeenCalledWith(`/data/n5/luts/dji-dlog/${V2}`);

    storage.readdir.mockResolvedValue([]);
    await expect(sut.getLut('dji-dlog', 'missing.cube')).rejects.toThrow();
  });
});
