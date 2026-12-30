import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import z from 'zod';
import type { FootageColor } from 'src/n5/footage/footage-meta.js';

// n5: footage badges, filter and search (no .meta ids: the endpoints are left out of the OpenAPI spec)
export const FootageSearchSchema = z.object({
  query: z.string().trim().min(1).max(200),
  spaceId: z.uuidv4().optional(),
  // your own photo library instead of the footage spaces
  library: z.boolean().optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
  language: z.string().max(20).optional(),
});
export class FootageSearchDto extends createZodDto(FootageSearchSchema) {}

export const FootageAssetsSchema = z.object({ assetIds: z.array(z.uuidv4()).min(1).max(5000) });
export class FootageAssetsDto extends createZodDto(FootageAssetsSchema) {}

export type FootageItemDto = {
  id: string;
  width: number | null;
  height: number | null;
  fps: number | null;
  color: FootageColor;
  camera: string | null;
  durationMs: number | null;
  rating: number | null;
  // local capture time (like asset.localDateTime: the wall clock written as UTC)
  takenAt: string;
  // first folder under the footage folder, '' for files right in it
  folder: string;
  // the folder the clip is in (a path inside the container, like the folder tree)
  dir: string;
  // bytes
  size: number | null;
  // only your own collections
  collectionIds: string[];
};

export type FootageSearchResponseDto = { assetIds: string[] };
