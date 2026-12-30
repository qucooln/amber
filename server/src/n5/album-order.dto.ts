import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import z from 'zod';

// n5: the user's own order of the sidebar album tree: folder path ('' = top level) -> 'folder:<name>' / 'album:<id>'
// (no .meta id: the endpoint is left out of the OpenAPI spec)
export const AlbumOrderSchema = z.object({
  order: z
    .record(z.string().max(1000), z.array(z.string().max(1000)).max(5000))
    .refine((order) => Object.keys(order).length <= 2000, 'Too many folders'),
});

export class AlbumOrderDto extends createZodDto(AlbumOrderSchema) {}
