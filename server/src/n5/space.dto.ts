import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import z from 'zod';

// n5: a footage space indexes footage in place from folders under the footage root
// (no .meta id: the endpoints are left out of the OpenAPI spec)
export const SpaceCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  folders: z
    .array(
      z.object({
        path: z.string().min(1).max(1000),
        label: z.string().trim().min(1).max(100).optional(),
      }),
    )
    .min(1)
    .max(20),
});

export class SpaceCreateDto extends createZodDto(SpaceCreateSchema) {}

export type SpaceFolderDto = { id: string; path: string; label: string };

export type SpaceDto = { id: string; name: string; ownerUserId: string; folders: SpaceFolderDto[] };
