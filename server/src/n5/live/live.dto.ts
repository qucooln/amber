import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import z from 'zod';

// n5: the frame number a camera marked as the photo of a live photo (no .meta ids: left out of the OpenAPI spec)
export const LiveFrameSchema = z.object({ index: z.coerce.number().int().min(0).max(10_000) });
export class LiveFrameDto extends createZodDto(LiveFrameSchema) {}
