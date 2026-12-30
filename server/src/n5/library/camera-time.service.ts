import { Injectable } from '@nestjs/common';
import { OnEvent } from 'src/decorators.js';
import { AssetType, ImmichWorker, JobName } from 'src/enum.js';
import { cameraTime, zoneOf } from 'src/n5/library/camera-time.js';
import { N5CameraTimeRepository } from 'src/n5/library/camera-time.repository.js';
import { AssetRepository } from 'src/repositories/asset.repository.js';
import type { ArgOf } from 'src/repositories/event.repository.js';
import { JobRepository } from 'src/repositories/job.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { updateLockedColumns } from 'src/utils/database.js';
import { extractTimeZone } from 'src/utils/date.js';

// n5: DJI clips in the photo library get their wall clock as the capture time (see camera-time.ts), once upstream has
// read them: memory card imports, uploads and footage moved into the photo library alike. Done the way upstream's "change
// date" does it, with an offset (written to the sidecar, read again, moved by the storage template). Only clips nobody
// set a time or a place for (no sidecar yet): a time set by hand stays.
@Injectable()
export class N5CameraTimeService {
  constructor(
    private cameraTimeRepository: N5CameraTimeRepository,
    private assetRepository: AssetRepository,
    private jobRepository: JobRepository,
    private logger: LoggingRepository,
  ) {
    this.logger.setContext(N5CameraTimeService.name);
  }

  @OnEvent({ name: 'AssetMetadataExtracted', workers: [ImmichWorker.Microservices] })
  async onAssetMetadataExtracted({ assetId }: ArgOf<'AssetMetadataExtracted'>) {
    // never fail upstream's metadata job
    await this.fix(assetId).catch((error) => this.logger.warn(`Could not set the camera time of ${assetId}: ${error}`));
  }

  // force: also when a time or a place was set before, and for live photos' photos (moving footage into the photo
  // library: clips renamed back to their camera name, live photos imported before their time was right)
  async fix(assetId: string, { force = false }: { force?: boolean } = {}) {
    const asset = await this.cameraTimeRepository.get(assetId);
    // footage (an external library) keeps its files as they are
    if (!asset || asset.libraryId !== null || asset.locked) {
      return false;
    }
    if (!force && (asset.type !== AssetType.Video || asset.sidecar)) {
      return false;
    }
    const wanted = cameraTime(asset.originalFileName, asset.dateTimeOriginal);
    if (
      !wanted ||
      (asset.localDateTime.toISOString().slice(0, 23) === wanted.local && asset.timeZone === zoneOf(wanted.offset))
    ) {
      return false;
    }

    const { dateTimeOriginal } = wanted;
    await this.assetRepository.upsertExif({
      exif: updateLockedColumns({
        assetId,
        dateTimeOriginal,
        timeZone: extractTimeZone(dateTimeOriginal)?.name,
      }),
      lockedPropertiesBehavior: 'append',
    });
    await this.jobRepository.queue({ name: JobName.SidecarWrite, data: { id: assetId } });
    this.logger.log(`Capture time of ${asset.originalFileName} set: ${dateTimeOriginal}`);
    return true;
  }
}
