import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { mapAsset } from 'src/dtos/asset-response.dto.js';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { AssetType, Permission } from 'src/enum.js';
import {
  CollectionAssetsDto,
  CollectionCreateDto,
  CollectionDetailDto,
  CollectionDto,
  CollectionUpdateDto,
} from 'src/n5/collection/collection.dto.js';
import { CollectionRow, N5CollectionRepository } from 'src/n5/collection/collection.repository.js';
import { AccessRepository } from 'src/repositories/access.repository.js';
import { AssetRepository } from 'src/repositories/asset.repository.js';
import { checkAccess } from 'src/utils/access.js';

const toDto = ({
  id,
  name,
  coverAssetId,
  firstAssetId,
  footageCount,
  photoCount,
  durationMs,
  updatedAt,
}: CollectionRow) =>
  ({
    id,
    name,
    coverAssetId: coverAssetId ?? firstAssetId,
    footageCount,
    photoCount,
    durationMs,
    updatedAt,
  }) as CollectionDto;

// n5: a collection only references assets; it belongs to the person who made it and nobody else can see it
@Injectable()
export class N5CollectionService {
  constructor(
    private collectionRepository: N5CollectionRepository,
    private accessRepository: AccessRepository,
    private assetRepository: AssetRepository,
  ) {}

  async list(auth: AuthDto): Promise<CollectionDto[]> {
    const rows = await this.collectionRepository.list(auth.user.id);
    return rows.map((row) => toDto(row));
  }

  async create(auth: AuthDto, { name }: CollectionCreateDto): Promise<CollectionDto> {
    return toDto(await this.collectionRepository.create(auth.user.id, name));
  }

  async get(auth: AuthDto, id: string): Promise<CollectionDetailDto> {
    const collection = await this.requireOwn(auth, id);
    const ids = await this.collectionRepository.assetIds(id);
    // items you lost access to (a partner stopped sharing, ...) are left out
    const visible = await checkAccess(this.accessRepository, {
      auth,
      permission: Permission.AssetRead,
      ids: new Set(ids),
    });
    const found = await this.assetRepository.getByIdsWithAllRelationsButStacks([...visible], auth.user.id);
    const byId = new Map(found.map((asset) => [asset.id, asset]));
    const ordered = ids.flatMap((assetId) => (visible.has(assetId) ? (byId.get(assetId) ?? []) : []));

    const spaceOwners = await this.collectionRepository.spaceOwnerIds();
    const footage = ordered.filter((asset) => spaceOwners.has(asset.ownerId));
    return {
      ...toDto(collection),
      footageCount: footage.length,
      photoCount: ordered.length - footage.length,
      durationMs: ordered.reduce((sum, asset) => sum + (asset.type === AssetType.Video ? (asset.duration ?? 0) : 0), 0),
      assets: ordered.map((asset) => mapAsset(asset, { auth })),
    };
  }

  async update(auth: AuthDto, id: string, { name, coverAssetId }: CollectionUpdateDto): Promise<CollectionDto> {
    await this.requireOwn(auth, id);
    if (coverAssetId) {
      const ids = await this.collectionRepository.assetIds(id);
      if (!ids.includes(coverAssetId)) {
        throw new BadRequestException('The cover must be in the collection');
      }
    }
    await this.collectionRepository.update(id, { name, coverAssetId });
    return toDto((await this.collectionRepository.get(id, auth.user.id))!);
  }

  async remove(auth: AuthDto, id: string): Promise<void> {
    await this.requireOwn(auth, id);
    await this.collectionRepository.delete(id);
  }

  async addAssets(auth: AuthDto, id: string, { assetIds }: CollectionAssetsDto) {
    await this.requireOwn(auth, id);
    const ids = [...new Set(assetIds)];
    const visible = await checkAccess(this.accessRepository, {
      auth,
      permission: Permission.AssetRead,
      ids: new Set(ids),
    });
    if (ids.some((assetId) => !visible.has(assetId))) {
      throw new BadRequestException('Not found or no access to some of the assets');
    }
    return { added: await this.collectionRepository.addItems(id, ids) };
  }

  async removeAssets(auth: AuthDto, id: string, { assetIds }: CollectionAssetsDto) {
    await this.requireOwn(auth, id);
    return { removed: await this.collectionRepository.removeItems(id, [...new Set(assetIds)]) };
  }

  private async requireOwn(auth: AuthDto, id: string) {
    const collection = await this.collectionRepository.get(id, auth.user.id);
    if (!collection) {
      throw new NotFoundException('Collection not found');
    }
    return collection;
  }
}
