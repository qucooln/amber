import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import z from 'zod';

// n5: a file on a memory card as the browser sees it (no .meta ids: the endpoints are left out of the OpenAPI spec)
const CardFile = z.object({
  name: z
    .string()
    .min(1)
    .max(1000)
    .refine((name) => !/[/\\]/.test(name), 'A file name, not a path'),
  size: z.number().int().min(0),
  // last modified, ms since 1970 (File.lastModified)
  modifiedAt: z.number().int(),
  // a video, a photo or a live photo: all go to the photo library ('footage' is what older pages call a video)
  kind: z.enum(['video', 'footage', 'photo', 'live']).optional(),
});
export type CardFile = z.infer<typeof CardFile>;

export const ImportFilesSchema = z.object({ files: z.array(CardFile).min(1).max(20_000) });
export class ImportFilesDto extends createZodDto(ImportFilesSchema) {}

export type ImportCheckResultDto = { imported: boolean[] };
