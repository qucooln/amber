import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import z from 'zod';
import type { AssetResponseDto } from 'src/dtos/asset-response.dto.js';

// n5: personal collections in the footage section (no .meta ids: the endpoints are left out of the OpenAPI spec)
const Name = z.string().trim().min(1).max(100);

export const CollectionCreateSchema = z.object({ name: Name });
export class CollectionCreateDto extends createZodDto(CollectionCreateSchema) {}

export const CollectionUpdateSchema = z
  .object({ name: Name.optional(), coverAssetId: z.uuidv4().nullable().optional() })
  .refine((dto) => dto.name !== undefined || dto.coverAssetId !== undefined, 'Nothing to update');
export class CollectionUpdateDto extends createZodDto(CollectionUpdateSchema) {}

export const CollectionAssetsSchema = z.object({ assetIds: z.array(z.uuidv4()).min(1).max(5000) });
export class CollectionAssetsDto extends createZodDto(CollectionAssetsSchema) {}

export type CollectionDto = {
  id: string;
  name: string;
  // the chosen cover, or the first item
  coverAssetId: string | null;
  footageCount: number;
  photoCount: number;
  durationMs: number;
  updatedAt: Date;
};

export type CollectionDetailDto = CollectionDto & { assets: AssetResponseDto[] };
