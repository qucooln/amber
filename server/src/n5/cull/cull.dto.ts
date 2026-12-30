import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import z from 'zod';

// n5 (culling): a photo kept or rejected while culling (the stars are the photo's
// own rating). No .meta id: the endpoint is left out of the OpenAPI spec
export const CULL_FLAGS = ['pick', 'reject'] as const;
export type CullFlag = (typeof CULL_FLAGS)[number];

export const CullFlagsUpdateSchema = z
  .object({
    ids: z.array(z.uuid()).min(1).max(5000),
    // null: the mark taken off
    flag: z.enum(CULL_FLAGS).nullable(),
  })
  .strict();
export class CullFlagsUpdateDto extends createZodDto(CullFlagsUpdateSchema) {}

export const CullFlagsQuerySchema = z
  .object({
    // a comma separated list of the photos asked about; none: all of them
    ids: z.string().max(200_000).optional(),
  })
  .strict();
export class CullFlagsQueryDto extends createZodDto(CullFlagsQuerySchema) {}

export type CullFlags = Record<string, CullFlag>;
