import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import { z } from 'zod';

// n5: what the photos page is filtered by, searched for in place; each field narrows the others
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const LIBRARY_MARKS = ['pick', 'reject', 'none', 'r5', 'r4', 'fav'] as const;
export type LibraryMark = (typeof LIBRARY_MARKS)[number];
export const LIBRARY_SET_FIELDS = [
  'cameras',
  'months',
  'ids',
  'when',
  'places',
  'people',
  'types',
  'text',
  'albums',
  'marks',
] as const;
export type LibrarySetField = (typeof LIBRARY_SET_FIELDS)[number];

export const LibrarySetSchema = z
  .object({
    // the camera labels of the photos page's filter (library-filter.service.ts)
    cameras: z.array(z.string().min(1).max(200)).max(500).optional(),
    months: z
      .array(z.string().regex(/^\d{4}-\d{2}$/))
      .max(2000)
      .optional(),
    // found by the page itself (the videos' resolution, frame rate, color...)
    ids: z.array(z.uuid()).max(100_000).optional(),
    // spans of days, the last one in; any of them
    when: z
      .array(z.object({ from: day, to: day }).strict())
      .max(50)
      .optional(),
    // a city, a province or a country (any of them)
    places: z.array(z.string().min(1).max(100)).max(20).optional(),
    // all of them in the photo
    people: z.array(z.uuid()).max(20).optional(),
    // n5: in any of these albums (an album's or a folder's «see in photos»)
    albums: z.array(z.uuid()).max(500).optional(),
    // n5 («ratings and marks»): kept or rejected in culling, not culled yet, five stars, four and
    // more, favorites (any of them)
    marks: z.array(z.enum(LIBRARY_MARKS)).max(6).optional(),
    types: z
      .array(z.enum(['photo', 'video', 'live']))
      .max(3)
      .optional(),
    // what is in the photos (smart search)
    text: z.string().trim().min(1).max(200).optional(),
    language: z.string().max(20).optional(),
  })
  .strict();

export class LibrarySetDto extends createZodDto(LibrarySetSchema) {}
export type LibrarySetConditions = z.infer<typeof LibrarySetSchema>;

export type LibrarySetResponseDto = {
  key: string;
  count: number;
  photos: number;
  videos: number;
  years: number[];
  // n5: quarter by quarter over the last ten years, from the year given (the lens bar's little bars)
  from: number;
  spark: number[];
  // nothing found: how many there would be without each field given
  relax: { field: LibrarySetField; count: number }[];
};

export type LibraryVocabularyDto = {
  places: { name: string; kind: 'city' | 'state' | 'country'; count: number }[];
  people: { id: string; name: string; count: number }[];
};

// n5 («rule collections»): searches kept, the photos page's address (its filter) under a name
export const LibraryRulesSchema = z
  .object({
    rules: z
      .array(
        z
          .object({
            id: z.string().min(1).max(40),
            name: z.string().trim().min(1).max(200),
            search: z.string().max(4000),
          })
          .strict(),
      )
      .max(100),
  })
  .strict();
export class LibraryRulesDto extends createZodDto(LibraryRulesSchema) {}
export type LibraryRules = z.infer<typeof LibraryRulesSchema>;

export const LibrarySetKeySchema = z.object({ set: z.string().regex(/^[0-9a-f]{32}$/) });

// n5: a span of days of the photos page to sum up (library-summary.ts); none: everything
export const LibrarySummaryQuerySchema = z
  .object({
    from: day.optional(),
    to: day.optional(),
    set: z
      .string()
      .regex(/^[\da-f]{32}$/)
      .optional(),
  })
  .strict();
export class LibrarySummaryQueryDto extends createZodDto(LibrarySummaryQuerySchema) {}
