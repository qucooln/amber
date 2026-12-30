import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import z from 'zod';

// n5: the user's own settings of the Amber web app: color mode, theme color, the albums pinned on top of the albums
// page, the new photos page (no .meta id: the endpoint is left out of the OpenAPI spec)
const channel = z.number().int().min(0).max(255);

export const UserSettingsSchema = z
  .object({
    mode: z.enum(['light', 'dark', 'system']),
    accent: z.tuple([channel, channel, channel]),
    pinned: z
      .array(z.object({ type: z.enum(['favorites', 'album', 'folder']), id: z.string().min(1).max(1000) }))
      .max(100),
    // the new photos page (zoom from all photos out to months, years and the rings), off until the user turns it on
    lensPhotos: z.boolean(),
  })
  .partial()
  .strict();

export type UserSettings = Required<z.infer<typeof UserSettingsSchema>>;

export class UserSettingsDto extends createZodDto(UserSettingsSchema) {}
