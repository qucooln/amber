import { Injectable } from '@nestjs/common';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { AssetType, ColorTransfer, Permission } from 'src/enum.js';
import { AssetBadgeDto, BadgeColor, BadgesRequestDto } from 'src/n5/badges/badges.dto.js';
import { BadgeRow, N5BadgesRepository } from 'src/n5/badges/badges.repository.js';
import { cameraLabel, isDjiName } from 'src/n5/library/camera-label.js';
import { AccessRepository } from 'src/repositories/access.repository.js';
import { checkAccess } from 'src/utils/access.js';

const RAW_EXTENSIONS = new Set([
  'arw',
  'cr2',
  'cr3',
  'crw',
  'dng',
  'erf',
  'iiq',
  'kdc',
  'mrw',
  'nef',
  'nrw',
  'orf',
  'pef',
  'raf',
  'rw2',
  'rwl',
  'sr2',
  'srf',
  'srw',
  'x3f',
  '3fr',
]);

const isRaw = (fileName: string) => RAW_EXTENSIONS.has(fileName.slice(fileName.lastIndexOf('.') + 1).toLowerCase());

const LOG_COLORS: Record<string, BadgeColor> = {
  'dji-dlog': 'dlog',
  'dji-dlogm': 'dlogm',
  'dji-dlog2': 'dlog2',
  'apple-log': 'apple-log',
};

// log footage first (picked by our own detection); iPhone HDR is Dolby Vision 8.4 on an HLG base layer: shown as
// Dolby Vision
const colorOf = ({ colorTransfer, dvProfile, profile }: BadgeRow): BadgeColor | null => {
  if (profile && LOG_COLORS[profile]) {
    return LOG_COLORS[profile];
  }
  if (dvProfile !== null) {
    return 'dolby-vision';
  }
  if (colorTransfer === ColorTransfer.AribStdB67) {
    return 'hlg';
  }
  if (colorTransfer === ColorTransfer.Smpte2084) {
    return 'hdr10';
  }
  return null;
};

const badgeOf = (row: BadgeRow): AssetBadgeDto | undefined => {
  const device = cameraLabel({ ...row, djiName: isDjiName(row.originalFileName) });
  if (!device) {
    return;
  }
  const badge: AssetBadgeDto = { device };
  if (isRaw(row.originalFileName)) {
    badge.raw = true;
  }
  if (row.type === AssetType.Video) {
    badge.video = { width: row.width, height: row.height, fps: row.fps, color: colorOf(row) };
  }
  return badge;
};

// n5: the badges on the thumbnails of the photo library (the camera, RAW, and for videos size, frame rate and HDR)
@Injectable()
export class N5BadgesService {
  constructor(
    private accessRepository: AccessRepository,
    private badgesRepository: N5BadgesRepository,
  ) {}

  async badges(auth: AuthDto, { assetIds }: BadgesRequestDto): Promise<Record<string, AssetBadgeDto>> {
    const visible = await checkAccess(this.accessRepository, {
      auth,
      permission: Permission.AssetRead,
      ids: new Set(assetIds),
    });
    if (visible.size === 0) {
      return {};
    }
    const rows = await this.badgesRepository.read([...visible]);
    const badges: Record<string, AssetBadgeDto> = {};
    for (const row of rows) {
      const badge = badgeOf(row);
      if (badge) {
        badges[row.id] = badge;
      }
    }
    return badges;
  }
}
