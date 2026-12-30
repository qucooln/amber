import { BadRequestException, Injectable } from '@nestjs/common';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { AssetType, Permission } from 'src/enum.js';
import { N5LiveFrameRepository } from 'src/n5/live/live-frame.repository.js';
import { AccessRepository } from 'src/repositories/access.repository.js';
import { AssetRepository } from 'src/repositories/asset.repository.js';
import { requireAccess } from 'src/utils/access.js';

// n5: a camera's live photo is a short clip and the number of the frame that is the photo (DJI Pocket: the lthm box).
// Importing one, the browser asks for that frame and uploads it as the photo of an upstream live photo.
@Injectable()
export class N5LiveService {
  constructor(
    private accessRepository: AccessRepository,
    private assetRepository: AssetRepository,
    private frameRepository: N5LiveFrameRepository,
  ) {}

  async frame(auth: AuthDto, assetId: string, index: number): Promise<Buffer> {
    await requireAccess(this.accessRepository, { auth, permission: Permission.AssetDownload, ids: [assetId] });
    const asset = await this.assetRepository.getById(assetId);
    if (!asset || asset.type !== AssetType.Video) {
      throw new BadRequestException('Not a video');
    }
    return this.frameRepository.extract(asset.originalPath, index);
  }
}
