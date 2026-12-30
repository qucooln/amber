import { AssetFileType, JobStatus } from 'src/enum.js';
import { MetadataService } from 'src/services/metadata.service.js';
import { AssetFactory } from 'test/factories/asset.factory.js';
import { getForSidecarWrite } from 'test/mappers.js';
import { newTestService } from 'test/utils.js';

describe('MetadataService sidecars (n5)', () => {
  it('never writes an .xmp next to footage (rating and notes stay in the database)', async () => {
    const { sut, mocks } = newTestService(MetadataService);
    const asset = AssetFactory.from({ originalPath: '/footage/video/青岚/DJI_0001.MP4' })
      .file({ type: AssetFileType.Sidecar })
      .exif({ description: '日落', rating: 5 })
      .build();
    mocks.assetJob.getLockedPropertiesForMetadataExtraction.mockResolvedValue(['description', 'rating']);
    mocks.assetJob.getForSidecarWriteJob.mockResolvedValue(getForSidecarWrite(asset));

    await expect(sut.handleSidecarWrite({ id: asset.id })).resolves.toBe(JobStatus.Skipped);
    expect(mocks.metadata.writeTags).not.toHaveBeenCalled();
  });
});
