import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import z from 'zod';
import { COLOR_PROFILES, ColorProfile } from 'src/n5/color/color-profile.js';
import { isSafeLutName } from 'src/n5/color/lut-dir.js';

// n5: color restore of log footage (no .meta ids: the endpoints are left out of the OpenAPI spec)
const LutName = z
  .string()
  .max(255)
  .refine((name) => isSafeLutName(name), 'Invalid LUT file name');

export const ColorSettingUpdateSchema = z.object({
  profile: z.enum(COLOR_PROFILES),
  enabled: z.boolean(),
  lut: LutName.nullable(),
});
export class ColorSettingUpdateDto extends createZodDto(ColorSettingUpdateSchema) {}

export const AssetsColorUpdateSchema = z.object({
  assetIds: z.array(z.uuidv4()).min(1).max(5000),
  // null = follow the owner's setting again
  restore: z.boolean().nullable(),
  lut: LutName.nullable(),
});
export class AssetsColorUpdateDto extends createZodDto(AssetsColorUpdateSchema) {}

export const LutParamsSchema = z.object({ profile: z.enum(COLOR_PROFILES), name: LutName });
export class LutParamsDto extends createZodDto(LutParamsSchema) {}

export type ProfileSettingDto = {
  profile: ColorProfile;
  restorable: boolean;
  count: number;
  cameras: string[];
  enabled: boolean;
  lut: string | null;
  luts: string[];
};
export type ColorSettingsDto = { profiles: ProfileSettingDto[] };
export type SpaceColorDto = ColorSettingsDto & { spaceId: string };

export type AssetColorDto = {
  assetId: string;
  profile: ColorProfile | null;
  camera: string | null;
  restorable: boolean;
  restore: boolean | null;
  lut: string | null;
  // the LUT the clip uses now (null = shown as shot)
  effectiveLut: string | null;
  luts: string[];
};
