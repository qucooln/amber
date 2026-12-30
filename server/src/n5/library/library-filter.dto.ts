import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import { z } from 'zod';

// n5: the camera and date filters of the photos page, over the photos and the videos of your library
export const LibraryFilterSchema = z
  .object({
    cameras: z.array(z.string().min(1).max(200)).max(500).default([]),
    months: z
      .array(z.string().regex(/^\d{4}-\d{2}$/))
      .max(2000)
      .default([]),
  })
  .strict();

export class LibraryFilterDto extends createZodDto(LibraryFilterSchema) {}

// how many photos and videos one choice holds
export type LibraryFacetValue = { value: string; photos: number; videos: number };

export type LibraryFilterResponseDto = {
  cameras: LibraryFacetValue[];
  months: LibraryFacetValue[];
  // the photos and videos matching the chosen cameras and months, newest first; null when none is chosen
  assetIds: string[] | null;
};
