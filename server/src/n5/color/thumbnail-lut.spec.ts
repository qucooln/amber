import { defaults } from 'src/dtos/config.dto.js';
import { AssetType } from 'src/enum.js';
import { N5ColorService } from 'src/n5/color/color.service.js';
import { MediaService } from 'src/services/media.service.js';
import { ThumbnailConfig } from 'src/utils/media.js';
import { AssetFactory } from 'test/factories/asset.factory.js';
import { probeStub } from 'test/fixtures/media.stub.js';
import { getForGenerateThumbnail } from 'test/mappers.js';
import { ServiceMocks, newTestService } from 'test/utils.js';

const LUT = '/data/n5/luts/dji-dlog/DJI OSMO Pocket 4P D-Log to Rec.709 V2.0 size33.cube';
const RESTORE = `format=rgb48le,lut3d=file=${LUT}:interp=tetrahedral,setparams=color_primaries=bt709:color_trc=bt709:colorspace=gbr:range=pc,format=rgb48be`;

const filtersOf = (options: { outputOptions: string[] }) =>
  options.outputOptions[options.outputOptions.indexOf('-vf') + 1];

describe('thumbnails of log footage', () => {
  describe(ThumbnailConfig.name, () => {
    const ffmpeg = { ...defaults.ffmpeg, targetResolution: '250' };

    it('restores the colors with the LUT after scaling, instead of tone mapping', () => {
      const config = ThumbnailConfig.createWithLut(ffmpeg, LUT);

      const filters = config.getFilterOptions(probeStub.videoStreamHDR.videoStream!).join(',');

      expect(filters).toBe(`scale=-2:250:flags=lanczos+accurate_rnd+full_chroma_int:out_range=pc,${RESTORE}`);
      expect(filters).not.toContain('tonemapx');
    });

    it('escapes LUT paths ffmpeg would otherwise split', () => {
      const config = ThumbnailConfig.createWithLut(ffmpeg, "/luts/dji-dlog/it's:a,b.cube");

      expect(config.getFilterOptions(probeStub.videoStream2160p.videoStream!).join(',')).toContain(
        String.raw`lut3d=file=/luts/dji-dlog/it\\\'s\\:a\,b.cube:interp=tetrahedral`,
      );
    });

    it('is unchanged without a LUT', () => {
      const video = probeStub.videoStreamHDR.videoStream!;

      expect(ThumbnailConfig.createWithLut(ffmpeg, null).getFilterOptions(video)).toEqual(
        (ThumbnailConfig.create(ffmpeg) as ThumbnailConfig).getFilterOptions(video),
      );
    });
  });

  describe(MediaService.name, () => {
    let sut: MediaService;
    let mocks: ServiceMocks;
    const asset = AssetFactory.from({ type: AssetType.Video, originalPath: '/footage/video/DJI_0001_D.MP4' })
      .exif()
      .build();

    beforeEach(() => {
      ({ sut, mocks } = newTestService(MediaService));
      mocks.assetJob.getForGenerateThumbnailJob.mockResolvedValue({
        ...getForGenerateThumbnail(asset),
        ...probeStub.videoStream2160p,
      });
      mocks.person.getFaces.mockResolvedValue([]);
      mocks.ocr.getByAssetId.mockResolvedValue([]);
    });

    it('asks which LUT the clip uses and puts it in both the preview and the thumbnail', async () => {
      const getThumbnailLutPath = vi.fn().mockResolvedValue(LUT);
      (sut as unknown as { n5ColorService: Partial<N5ColorService> }).n5ColorService = { getThumbnailLutPath };

      await sut.handleGenerateThumbnails({ id: asset.id });

      expect(getThumbnailLutPath).toHaveBeenCalledWith(asset.id);
      expect(mocks.media.getVideoFrame).toHaveBeenCalledOnce();
      const filters = filtersOf(mocks.media.getVideoFrame.mock.calls[0][1]);
      expect(filters).toContain(`scale=-2:1440:flags=lanczos+accurate_rnd+full_chroma_int:out_range=pc,${RESTORE}`);
      expect(mocks.media.generateThumbnail).toHaveBeenCalledTimes(2);
      expect(mocks.media.generateThumbnail.mock.calls[0][0]).toBe(mocks.media.generateThumbnail.mock.calls[1][0]);
    });

    it('makes the usual thumbnails for clips without a LUT', async () => {
      (sut as unknown as { n5ColorService: Partial<N5ColorService> }).n5ColorService = {
        getThumbnailLutPath: vi.fn().mockResolvedValue(null),
      };

      await sut.handleGenerateThumbnails({ id: asset.id });

      expect(mocks.media.getVideoFrame).toHaveBeenCalledOnce();
      expect(filtersOf(mocks.media.getVideoFrame.mock.calls[0][1])).not.toContain('lut3d');
    });
  });
});
