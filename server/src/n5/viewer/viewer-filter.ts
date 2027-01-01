import { sql } from 'kysely';
import { z } from 'zod';

const day = z.iso.date().refine((value) => !value.startsWith('0000-'));
const rule = z.discriminatedUnion('field', [
  z.strictObject({
    field: z.literal('kind'),
    value: z.enum(['iphone', 'screenshot', 'image', 'video', 'favorite', 'noCamera', 'noLocation']),
  }),
  z.strictObject({
    field: z.enum(['make', 'model', 'lens', 'city', 'country', 'filename']),
    value: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .refine((value) => !value.includes('\0')),
  }),
  z.strictObject({ field: z.enum(['from', 'to']), value: day }),
  z.strictObject({ field: z.literal('rating'), value: z.enum(['1', '2', '3', '4', '5']) }),
]);

export const viewerFilterSchema = z
  .strictObject({
    mode: z.enum(['allow', 'deny']),
    match: z.enum(['any', 'all']),
    rules: z.array(rule).max(20),
  })
  .refine(({ mode, rules }) => mode === 'allow' || rules.length > 0);

export type ViewerFilter = z.infer<typeof viewerFilterSchema>;
export const emptyFilter: ViewerFilter = { mode: 'allow', match: 'any', rules: [] };

const textColumns = {
  make: sql`e.make`,
  model: sql`e.model`,
  lens: sql`e."lensModel"`,
  city: sql`e.city`,
  country: sql`e.country`,
  filename: sql`a."originalFileName"`,
};

const noCamera = sql`(nullif(trim(e.make), '') IS NULL AND nullif(trim(e.model), '') IS NULL)`;
const kinds = {
  image: sql`a.type = 'IMAGE'`,
  video: sql`a.type = 'VIDEO'`,
  favorite: sql`a."isFavorite" IS TRUE`,
  noLocation: sql`(e.latitude IS NULL OR e.longitude IS NULL)`,
  noCamera,
  iphone: sql`(a.type = 'IMAGE' AND (
    e.model ILIKE '%iphone%' OR e."lensModel" ILIKE '%iphone%' OR e.make ILIKE '%iphone%'
  ))`,
  screenshot: sql`(a.type = 'IMAGE' AND (
    (${noCamera} AND right(lower(a."originalFileName"), 4) = '.png')
    OR a."originalFileName" ~* '(^|[^[:alpha:]])screen[ ._-]*(shot|capture)|截图|截圖|截屏|屏幕快照|螢幕快照|^Snipaste[_-]'
    OR EXISTS (
      SELECT 1 FROM album_asset sm
      JOIN album sb ON sb.id = sm."albumId"
      JOIN album_user su ON su."albumId" = sb.id
      WHERE sm."assetId" = a.id AND su."userId" = a."ownerId" AND su.role = 'owner' AND sb."deletedAt" IS NULL
        AND lower(trim(sb."albumName")) IN ('截屏', '截图', '截圖', '屏幕截图', '螢幕截圖', 'screenshots', 'screenshot', 'screen shots')
    )
  ))`,
};

function predicate({ field, value }: ViewerFilter['rules'][number]) {
  switch (field) {
    case 'kind': {
      return kinds[value];
    }
    case 'rating': {
      return sql`e.rating >= ${Number(value)}::int`;
    }
    case 'from': {
      return sql`(a."localDateTime" AT TIME ZONE 'UTC')::date >= ${value}::date`;
    }
    case 'to': {
      return sql`(a."localDateTime" AT TIME ZONE 'UTC')::date <= ${value}::date`;
    }
    default: {
      return sql`strpos(lower(${textColumns[field]}), lower(${value}::text)) > 0`;
    }
  }
}

export function matchesFilter({ rules, match }: ViewerFilter) {
  if (rules.length === 0) {
    return sql<boolean>`false`;
  }
  const clauses = rules.map((item) => predicate(item));
  return sql<boolean>`coalesce((${sql.join(clauses, match === 'all' ? sql` AND ` : sql` OR `)}), false)`;
}
