import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import { z } from 'zod';
import { emptyFilter, viewerFilterSchema } from 'src/n5/viewer/viewer-filter.js';

const id = z.uuid().toLowerCase();
const identifiers = (max: number) =>
  z
    .array(id)
    .max(max)
    .refine((ids) => new Set(ids).size === ids.length);
const login = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9@._+-]{3,80}$/);
const password = z
  .string()
  .min(10)
  .max(72)
  .refine((value) => value.trim().length >= 10 && Buffer.byteLength(value) <= 72);
const flags = z
  .strictObject({
    downloadOriginal: z.boolean(),
    downloadArchive: z.boolean(),
    showCity: z.boolean(),
    useScreensaver: z.boolean(),
  })
  .refine((value) => !value.downloadArchive || value.downloadOriginal);

const profile = {
  id: id.optional(),
  revision: z.number().int().positive().optional(),
  name: z.string().trim().min(1).max(64),
  login,
  enabled: z.boolean(),
  flags,
  albums: identifiers(500),
  include: identifiers(2000),
  exclude: identifiers(2000),
  filter: viewerFilterSchema.default(emptyFilter),
  auto: z.boolean(),
  approve: z.boolean().default(false),
};

const versioned = (value: { id?: string; revision?: number; filter: { mode: string }; include: string[] }) =>
  Boolean(value.id) === Boolean(value.revision) && (value.filter.mode === 'allow' || value.include.length === 0);
const offset = z.coerce.number().int().min(0).max(100_000_000).default(0);
const revision = z.coerce.number().int().positive();

export const viewerPreviewSchema = z
  .strictObject({
    ...profile,
    mode: z.enum(['visible', 'pending', 'library', 'excluded', 'blocked']).default('visible'),
    limit: z.number().int().min(1).max(100).default(48),
    offset,
    albumId: id.optional(),
  })
  .refine(versioned);
export const viewerSaveSchema = z
  .strictObject({
    ...profile,
    password: password.optional(),
    digest: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .refine(versioned)
  .refine((value) => Boolean(value.id || value.password));

export class ViewerPreviewDto extends createZodDto(viewerPreviewSchema) {}
export class ViewerSaveDto extends createZodDto(viewerSaveSchema) {}
export class ViewerLoginDto extends createZodDto(z.strictObject({ login, password })) {}
export class ViewerPageDto extends createZodDto(
  z.strictObject({
    offset,
    revision,
    account: id,
    saver: z.literal('1').optional(),
    stamp: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  }),
) {}
export class ViewerVersionDto extends createZodDto(
  z.strictObject({ account: id, revision, saver: z.literal('1').optional() }),
) {}
export class ViewerAssetDto extends createZodDto(
  z.strictObject({ id, kind: z.enum(['thumb', 'preview', 'video', 'original']) }),
) {}
export class ViewerArchiveDto extends createZodDto(
  z.strictObject({ ids: identifiers(500).refine((values) => values.length > 0) }),
) {}
