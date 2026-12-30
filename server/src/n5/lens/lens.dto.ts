import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import { z } from 'zod';

// n5: how many photos a year shows at the year level (3 rows × 7 on a phone)
export const LensOverviewQuerySchema = z
  .object({
    slots: z.coerce.number().int().min(1).max(60).default(21),
    // into how many stretches of time each year's further photos for its ring are picked, one a stretch
    // (lens-overview.ts pickMore); none unless asked for
    ring: z.coerce.number().int().min(0).max(400).default(0),
    // a filtered or searched photos page: only its photos (src/n5/library/library-set.service.ts)
    set: z
      .string()
      .regex(/^[0-9a-f]{32}$/)
      .optional(),
  })
  .strict();

export class LensOverviewQueryDto extends createZodDto(LensOverviewQuerySchema) {}

export const SaverQuerySchema = LensOverviewQuerySchema.pick({ set: true }).extend({
  after: z.uuid().optional(),
});

export class SaverQueryDto extends createZodDto(SaverQuerySchema) {}
