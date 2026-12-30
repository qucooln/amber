import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { OnEvent } from 'src/decorators.js';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { AssetType, ImmichWorker, JobName, Permission } from 'src/enum.js';
import { ColorProfile, PROFILE_DEFAULTS, detectColorProfile, resolveLut } from 'src/n5/color/color-profile.js';
import { N5ColorTagRepository } from 'src/n5/color/color-tags.repository.js';
import {
  AssetColorDto,
  AssetsColorUpdateDto,
  ColorSettingUpdateDto,
  ColorSettingsDto,
  SpaceColorDto,
} from 'src/n5/color/color.dto.js';
import { N5ColorRepository } from 'src/n5/color/color.repository.js';
import { listLutNames, lutPath } from 'src/n5/color/lut-dir.js';
import { N5SpaceRepository } from 'src/n5/space.repository.js';
import { AccessRepository } from 'src/repositories/access.repository.js';
import type { ArgOf } from 'src/repositories/event.repository.js';
import { JobRepository } from 'src/repositories/job.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { MediaRepository } from 'src/repositories/media.repository.js';
import { StorageRepository } from 'src/repositories/storage.repository.js';
import { checkAccess } from 'src/utils/access.js';

const BATCH = 100;

// n5: tells log footage (DJI D-Log...) apart and decides which LUT its thumbnails and playback use. The setting
// belongs to whoever owns the clip: the internal user of a footage space, or a person for their own photo library
@Injectable()
export class N5ColorService {
  constructor(
    private colorRepository: N5ColorRepository,
    private tagRepository: N5ColorTagRepository,
    private spaceRepository: N5SpaceRepository,
    private accessRepository: AccessRepository,
    private mediaRepository: MediaRepository,
    private jobRepository: JobRepository,
    private storageRepository: StorageRepository,
    private logger: LoggingRepository,
  ) {
    this.logger.setContext(N5ColorService.name);
  }

  // before upstream's handlers (priority 0): its storage template job queues the thumbnails of an upload, which must
  // find the color mode already known to get the LUT
  @OnEvent({ name: 'AssetMetadataExtracted', workers: [ImmichWorker.Microservices], priority: -1 })
  async onAssetMetadataExtracted({ assetId, source }: ArgOf<'AssetMetadataExtracted'>) {
    // read again after its sidecar was written (a time or a place set): the clip itself did not change
    if (source === 'sidecar-write') {
      return;
    }
    // uploads and copies get their thumbnails from upstream right after this (with the LUT, as this runs first): a
    // second thumbnail job for the same clip would only rewrite the same files beside it
    const thumbnailsComing = source === 'upload' || source === 'copy';
    // never fail upstream's metadata job; clips that could not be read are retried on the next start
    await this.detect(assetId, { thumbnailsComing }).catch((error) =>
      this.logger.warn(`Could not detect the color of ${assetId}: ${error}`),
    );
  }

  @OnEvent({ name: 'AppBootstrap', workers: [ImmichWorker.Microservices] })
  onBootstrap() {
    // in the background: starting the server must not wait for thousands of videos
    void this.backfill().catch((error) => this.logger.error(`Color detection backfill failed: ${error}`));
  }

  @OnEvent({ name: 'AppShutdown' })
  async onShutdown() {
    await this.tagRepository.end();
  }

  async detect(assetId: string, { thumbnailsComing = false }: { thumbnailsComing?: boolean } = {}) {
    const asset = await this.colorRepository.getAsset(assetId);
    if (!asset || asset.type !== AssetType.Video) {
      return;
    }
    const before = await this.colorRepository.getAssetColor(assetId);

    const tags = await this.tagRepository.read(asset.originalPath);
    const info = await this.mediaRepository.probe(asset.originalPath).catch(() => {});
    const { profile, camera } = detectColorProfile(tags, info?.videoStreams[0]);
    await this.colorRepository.saveDetection(assetId, profile, camera);

    if (profile && PROFILE_DEFAULTS[profile].restorable) {
      const luts = await listLutNames(this.storageRepository, profile);
      await this.colorRepository.ensureOwnerProfile(
        asset.ownerId,
        profile,
        PROFILE_DEFAULTS[profile].enabled,
        luts.at(-1) ?? null,
      );
    }

    // its thumbnails may already have been made without the LUT: only when they are not about to be made, and the
    // color mode is new to us
    if (thumbnailsComing || (before?.detectedAt && before.profile === profile)) {
      return;
    }
    if (await this.getThumbnailLutPath(assetId)) {
      await this.jobRepository.queue({ name: JobName.AssetGenerateThumbnails, data: { id: assetId } });
    }
  }

  async backfill() {
    let after: string | null = null;
    let detected = 0;
    for (;;) {
      const ids: string[] = await this.colorRepository.listUndetected(after, BATCH);
      if (ids.length === 0) {
        break;
      }
      for (const id of ids) {
        try {
          await this.detect(id);
          detected++;
        } catch (error) {
          this.logger.warn(`Could not detect the color of ${id}: ${error}`);
        }
      }
      after = ids.at(-1) ?? null;
    }
    if (detected > 0) {
      this.logger.log(`Detected the color of ${detected} video(s)`);
    }
  }

  async getThumbnailLutPath(assetId: string) {
    const row = await this.colorRepository.getAssetColor(assetId);
    if (!row?.profile) {
      return null;
    }

    const luts = await listLutNames(this.storageRepository, row.profile);
    const name = resolveLut(row, luts);
    if (!name) {
      const wanted = (row.restore ?? row.ownerEnabled) ? (row.lut ?? row.ownerLut) : null;
      if (wanted) {
        this.logger.warn(`LUT ${row.profile}/${wanted} is missing, ${assetId} is shown as shot`);
      }
      return null;
    }
    return lutPath(row.profile, name);
  }

  async getSpaceColor(auth: AuthDto, spaceId: string): Promise<SpaceColorDto> {
    const ownerId = await this.spaceOwner(auth, spaceId);
    return { spaceId, ...(await this.getSettings(ownerId)) };
  }

  async setSpaceColor(auth: AuthDto, spaceId: string, dto: ColorSettingUpdateDto) {
    return this.setSetting(await this.spaceOwner(auth, spaceId), dto);
  }

  // the videos of your own photo library
  getLibraryColor(auth: AuthDto): Promise<ColorSettingsDto> {
    return this.getSettings(auth.user.id);
  }

  setLibraryColor(auth: AuthDto, dto: ColorSettingUpdateDto) {
    return this.setSetting(auth.user.id, dto);
  }

  async getAssetColor(auth: AuthDto, assetId: string): Promise<AssetColorDto> {
    const none = {
      assetId,
      profile: null,
      camera: null,
      restorable: false,
      restore: null,
      lut: null,
      effectiveLut: null,
      luts: [],
    };
    const visible = await checkAccess(this.accessRepository, {
      auth,
      permission: Permission.AssetRead,
      ids: [assetId],
    });
    if (!visible.has(assetId)) {
      return none;
    }

    const row = await this.colorRepository.getAssetColor(assetId);
    if (!row?.profile) {
      return { ...none, camera: row?.camera ?? null, restore: row?.restore ?? null, lut: row?.lut ?? null };
    }
    const { restorable } = PROFILE_DEFAULTS[row.profile];
    const luts = restorable ? await listLutNames(this.storageRepository, row.profile) : [];
    return {
      assetId,
      profile: row.profile,
      camera: row.camera,
      restorable,
      restore: row.restore,
      lut: row.lut,
      effectiveLut: resolveLut(row, luts),
      luts,
    };
  }

  async setAssetsColor(auth: AuthDto, { assetIds, restore, lut }: AssetsColorUpdateDto) {
    // your own videos, and the footage of the spaces you are in
    const allowed = await checkAccess(this.accessRepository, {
      auth,
      permission: Permission.AssetUpdate,
      ids: assetIds,
    });
    if (assetIds.some((id) => !allowed.has(id))) {
      throw new ForbiddenException('Not your videos');
    }

    await this.colorRepository.setAssetOverrides(assetIds, restore, lut);
    await this.regenerate(assetIds);
    return { updated: assetIds.length };
  }

  async getLut(profile: ColorProfile, name: string) {
    const luts = await listLutNames(this.storageRepository, profile);
    const path = luts.includes(name) ? lutPath(profile, name) : null;
    if (!path) {
      throw new NotFoundException('LUT not found');
    }
    const content = await this.storageRepository.readFile(path);
    return content.toString('utf8');
  }

  private async spaceOwner(auth: AuthDto, spaceId: string) {
    const space = await this.spaceRepository.getForMember(spaceId, auth.user.id);
    if (!space) {
      throw new ForbiddenException('Not a member of this footage space');
    }
    return space.ownerUserId;
  }

  private async getSettings(ownerId: string): Promise<ColorSettingsDto> {
    const { counts, settings } = await this.colorRepository.getOwnerSummary(ownerId);

    const profiles = [...new Set([...counts.map(({ profile }) => profile), ...settings.map(({ profile }) => profile)])];
    const result = await Promise.all(
      profiles.map(async (profile) => {
        const rows = counts.filter((row) => row.profile === profile);
        const setting = settings.find((row) => row.profile === profile);
        const { restorable } = PROFILE_DEFAULTS[profile];
        return {
          profile,
          restorable,
          count: rows.reduce((sum, row) => sum + row.count, 0),
          cameras: rows.map(({ camera }) => camera).filter((camera): camera is string => !!camera),
          enabled: restorable && (setting?.enabled ?? false),
          lut: restorable ? (setting?.lut ?? null) : null,
          luts: restorable ? await listLutNames(this.storageRepository, profile) : [],
        };
      }),
    );
    return { profiles: result.toSorted((a, b) => b.count - a.count) };
  }

  private async setSetting(ownerId: string, { profile, enabled, lut }: ColorSettingUpdateDto) {
    await this.requireLut(profile, lut);
    await this.colorRepository.setOwnerProfile(ownerId, profile, enabled, lut);
    const ids = await this.colorRepository.listOwnerProfileAssets(ownerId, profile);
    await this.regenerate(ids);
    return { regenerated: ids.length };
  }

  private async requireLut(profile: ColorProfile, lut: string | null) {
    if (!PROFILE_DEFAULTS[profile].restorable) {
      throw new BadRequestException(`${profile} footage is not restored`);
    }
    const luts = await listLutNames(this.storageRepository, profile);
    if (lut && !luts.includes(lut)) {
      throw new BadRequestException(`No LUT ${lut} for ${profile}`);
    }
  }

  private async regenerate(assetIds: string[]) {
    if (assetIds.length > 0) {
      await this.jobRepository.queueAll(
        assetIds.map((id) => ({ name: JobName.AssetGenerateThumbnails, data: { id } }) as const),
      );
    }
  }
}
