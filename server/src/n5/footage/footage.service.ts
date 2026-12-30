import { ForbiddenException, Injectable } from '@nestjs/common';
import path from 'node:path';
import { AssetResponseDto, mapAsset } from 'src/dtos/asset-response.dto.js';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { AssetVisibility, Permission } from 'src/enum.js';
import { cameraModelOf, footageColorOf, topFolderOf } from 'src/n5/footage/footage-meta.js';
import {
  FootageAssetsDto,
  FootageItemDto,
  FootageSearchDto,
  FootageSearchResponseDto,
} from 'src/n5/footage/footage.dto.js';
import { N5FootageRepository } from 'src/n5/footage/footage.repository.js';
import { cameraLabel, isDjiName } from 'src/n5/library/camera-label.js';
import { N5SpaceRepository } from 'src/n5/space.repository.js';
import { AccessRepository } from 'src/repositories/access.repository.js';
import { AssetRepository } from 'src/repositories/asset.repository.js';
import { ConfigRepository } from 'src/repositories/config.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { MachineLearningRepository } from 'src/repositories/machine-learning.repository.js';
import { SearchRepository } from 'src/repositories/search.repository.js';
import { SystemMetadataRepository } from 'src/repositories/system-metadata.repository.js';
import { checkAccess } from 'src/utils/access.js';
import { getConfig } from 'src/utils/config.js';
import { isSmartSearchEnabled } from 'src/utils/misc.js';

const DEFAULT_SEARCH_LIMIT = 100;

// n5: everything the footage page needs for badges and filtering, in one request; the filtering happens in the browser
@Injectable()
export class N5FootageService {
  constructor(
    private footageRepository: N5FootageRepository,
    private spaceRepository: N5SpaceRepository,
    private accessRepository: AccessRepository,
    private assetRepository: AssetRepository,
    private searchRepository: SearchRepository,
    private machineLearningRepository: MachineLearningRepository,
    private configRepository: ConfigRepository,
    private systemMetadataRepository: SystemMetadataRepository,
    private logger: LoggingRepository,
  ) {
    this.logger.setContext(N5FootageService.name);
  }

  async list(auth: AuthDto, spaceId: string): Promise<FootageItemDto[]> {
    const space = await this.spaceRepository.getForMember(spaceId, auth.user.id);
    if (!space) {
      throw new ForbiddenException('Not a member of this footage space');
    }

    const folders = space.folders.map((folder) => folder.path);
    const rows = await this.footageRepository.listItems(space.ownerUserId, auth.user.id);
    return rows.map((row) => ({
      id: row.id,
      width: row.width,
      height: row.height,
      fps: row.fps,
      color: footageColorOf(row),
      camera: cameraModelOf(row.camera),
      durationMs: row.durationMs,
      rating: row.rating,
      takenAt: row.takenAt.toISOString(),
      folder: topFolderOf(row.originalPath, folders),
      dir: path.dirname(row.originalPath),
      size: row.size,
      collectionIds: row.collectionIds,
    }));
  }

  // the videos of your own photo library, for the filter of the photos page (same shape as the footage of a space)
  async libraryVideos(auth: AuthDto): Promise<FootageItemDto[]> {
    const rows = await this.footageRepository.listItems(auth.user.id, auth.user.id, true);
    return rows.map((row) => ({
      id: row.id,
      width: row.width,
      height: row.height,
      fps: row.fps,
      color: footageColorOf(row),
      // the same name as the camera filter gives the photos (POST /api/n5/library/filter), so the counts add up
      camera: cameraLabel({ ...row, djiName: isDjiName(row.originalFileName) }, { short: false }),
      durationMs: row.durationMs,
      rating: row.rating,
      takenAt: row.takenAt.toISOString(),
      folder: '',
      dir: '',
      size: row.size,
      collectionIds: row.collectionIds,
    }));
  }

  async search(auth: AuthDto, dto: FootageSearchDto): Promise<FootageSearchResponseDto> {
    const { query, spaceId, language, library } = dto;
    const limit = dto.limit ?? DEFAULT_SEARCH_LIMIT;
    const ownerIds = library ? [auth.user.id] : await this.spaceOwners(auth, spaceId);
    if (ownerIds.length === 0) {
      return { assetIds: [] };
    }

    const [byPath, bySmart] = await Promise.all([
      this.footageRepository.searchPaths(ownerIds, query, limit),
      this.searchSmart(ownerIds, query, limit, language),
    ]);
    return { assetIds: [...new Set([...byPath, ...bySmart])].slice(0, limit) };
  }

  // footage of your spaces and anything else you may see (the filter of the photos page shows your own videos)
  async assets(auth: AuthDto, { assetIds }: FootageAssetsDto): Promise<AssetResponseDto[]> {
    const ids = [...new Set(assetIds)];
    const allowed = await checkAccess(this.accessRepository, { auth, permission: Permission.AssetRead, ids });
    const found = await this.assetRepository.getByIdsWithAllRelationsButStacks(
      ids.filter((id) => allowed.has(id)),
      auth.user.id,
    );
    const byId = new Map(found.filter((asset) => !asset.deletedAt).map((asset) => [asset.id, asset]));
    return ids.flatMap((id) => {
      const asset = byId.get(id);
      return asset ? [mapAsset(asset, { auth })] : [];
    });
  }

  private async spaceOwners(auth: AuthDto, spaceId?: string) {
    const spaces = await this.spaceRepository.listForMember(auth.user.id);
    const scope = spaceId ? spaces.filter((space) => space.id === spaceId) : spaces;
    if (spaceId && scope.length === 0) {
      throw new ForbiddenException('Not a member of this footage space');
    }
    return scope.map((space) => space.ownerUserId);
  }

  private async searchSmart(ownerIds: string[], query: string, limit: number, language?: string) {
    const modelName = await this.clipModel();
    if (!modelName) {
      return [];
    }
    try {
      const embedding = await this.machineLearningRepository.encodeText(query, { modelName, language });
      const { items } = await this.searchRepository.searchSmart(
        { page: 1, size: limit },
        { userIds: ownerIds, embedding, visibility: AssetVisibility.Timeline },
      );
      return items.map(({ id }) => id);
    } catch (error) {
      // name matches are still worth showing
      this.logger.warn(`Footage smart search failed: ${error}`);
      return [];
    }
  }

  private async clipModel(): Promise<string | null> {
    const { machineLearning } = await getConfig(
      { configRepo: this.configRepository, metadataRepo: this.systemMetadataRepository, logger: this.logger },
      { withCache: true },
    );
    return isSmartSearchEnabled(machineLearning) ? machineLearning.clip.modelName : null;
  }
}
