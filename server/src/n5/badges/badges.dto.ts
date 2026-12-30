import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import z from 'zod';

// n5: the thumbnails on screen ask for their badges together (no .meta ids: left out of the OpenAPI spec)
export const BadgesRequestSchema = z.object({ assetIds: z.array(z.uuidv4()).min(1).max(1000) });
export class BadgesRequestDto extends createZodDto(BadgesRequestSchema) {}

export type BadgeColor = 'dlog' | 'dlogm' | 'dlog2' | 'apple-log' | 'dolby-vision' | 'hlg' | 'hdr10';

export type AssetBadgeDto = {
  // short camera name ("α7R IVA", "iPhone 15PM")
  device: string;
  raw?: true;
  video?: { width: number | null; height: number | null; fps: number | null; color: BadgeColor | null };
};
