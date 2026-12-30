import { Injectable } from '@nestjs/common';
import { Kysely, RawBuilder, sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { VectorIndex } from 'src/enum.js';
import { CameraCombo } from 'src/n5/library/library-filter.repository.js';
import type { LensRows } from 'src/n5/library/library-lenses.js';
import type { LibraryMark } from 'src/n5/library/library-set.dto.js';
import type { SummaryRows } from 'src/n5/library/library-summary.js';
import { probes } from 'src/repositories/database.repository.js';
import { DB } from 'src/schema/index.js';

// n5: the photos and videos of a filtered or searched photos page, over the same assets as its header
// (library-filter.repository.ts): your own, in the timeline, not in the trash, a stack by its first one (as the
// timeline shows them)
export type SetRow = { id: string; video: boolean; year: number; month: number };

export type SetQuery = {
  months?: string[];
  // null: any camera
  combos?: CameraCombo[] | null;
  ids?: string[];
  when?: { from: string; to: string }[];
  places?: string[];
  people?: string[];
  albums?: string[];
  types?: ('photo' | 'video' | 'live')[];
  // n5: any of these marks; the photos kept and rejected in culling (system_metadata, cull.service.ts)
  marks?: { keys: LibraryMark[]; pick: string[]; reject: string[] };
  // a smart search: the text's embedding, and how near a photo must be to it; and nearer by margin than to plain words
  // («照片», «a photo»: the dark, blank and empty pictures are near any words, and nearer still to those)
  content?: { embedding: string; plain: string; maxDistance: number; margin: number; limit: number };
};

const like = (value: string) => `%${value.replaceAll(/[\\%_]/g, (character) => `\\${character}`)}%`;
const any = (parts: RawBuilder<unknown>[]) => sql`(${sql.join(parts, sql` OR `)})`;

@Injectable()
export class N5LibrarySetRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  rows(ownerId: string, query: SetQuery): Promise<SetRow[]> {
    const conditions: RawBuilder<unknown>[] = [];
    if (query.months) {
      conditions.push(sql`to_char(asset."localDateTime" AT TIME ZONE 'UTC', 'YYYY-MM') = ANY(${query.months}::text[])`);
    }
    if (query.combos) {
      conditions.push(sql`EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(${JSON.stringify(query.combos)}::text::jsonb)
          AS combo(type text, make text, model text, camera text, "djiName" boolean)
        WHERE combo.type = asset.type::text
          AND combo.make IS NOT DISTINCT FROM exif.make
          AND combo.model IS NOT DISTINCT FROM exif.model
          AND combo.camera IS NOT DISTINCT FROM color.camera
          AND combo."djiName" = (asset.type = 'VIDEO' AND asset."originalFileName" ~* '^DJI_')
      )`);
    }
    if (query.ids) {
      conditions.push(sql`asset.id = ANY(${query.ids}::uuid[])`);
    }
    if (query.when) {
      conditions.push(
        any(
          query.when.map(
            ({ from, to }) =>
              sql`(asset."localDateTime" AT TIME ZONE 'UTC' >= ${from}::date
                AND asset."localDateTime" AT TIME ZONE 'UTC' < ${to}::date + 1)`,
          ),
        ),
      );
    }
    if (query.places) {
      conditions.push(
        any(
          query.places.map(
            (place) =>
              sql`(exif.city ILIKE ${like(place)} OR exif.state ILIKE ${like(place)} OR exif.country ILIKE ${like(place)})`,
          ),
        ),
      );
    }
    for (const person of query.people ?? []) {
      conditions.push(sql`EXISTS (
        SELECT 1 FROM asset_face face
        WHERE face."assetId" = asset.id AND face."personGroupId" = ${person}
          AND face."deletedAt" IS NULL AND face."isVisible" IS TRUE
      )`);
    }
    if (query.albums) {
      conditions.push(sql`EXISTS (
        SELECT 1 FROM album_asset
        WHERE album_asset."assetId" = asset.id AND album_asset."albumId" = ANY(${query.albums}::uuid[])
      )`);
    }
    if (query.types) {
      const kinds = {
        photo: sql`(asset.type = 'IMAGE' AND asset."livePhotoVideoId" IS NULL)`,
        live: sql`(asset.type = 'IMAGE' AND asset."livePhotoVideoId" IS NOT NULL)`,
        video: sql`asset.type = 'VIDEO'`,
      };
      conditions.push(any(query.types.map((type) => kinds[type])));
    }
    if (query.marks) {
      const { pick, reject } = query.marks;
      const marked = [...pick, ...reject];
      const parts: Record<LibraryMark, RawBuilder<unknown>> = {
        pick: sql`asset.id = ANY(${pick}::uuid[])`,
        reject: sql`asset.id = ANY(${reject}::uuid[])`,
        none: sql`NOT (asset.id = ANY(${marked}::uuid[]))`,
        r5: sql`exif.rating >= 5`,
        r4: sql`exif.rating >= 4`,
        fav: sql`asset."isFavorite" IS TRUE`,
      };
      conditions.push(any(query.marks.keys.map((key) => parts[key])));
    }
    const content = query.content;
    if (content) {
      // the nearest ones first (the index's way), then only those near enough
      conditions.push(sql`asset.id IN (
        SELECT near."assetId" FROM (
          SELECT "assetId", embedding <=> ${content.embedding} AS distance, embedding <=> ${content.plain} AS plain
          FROM smart_search
          ORDER BY embedding <=> ${content.embedding}
          LIMIT ${content.limit}
        ) near
        WHERE near.distance < ${content.maxDistance} AND near.distance < near.plain - ${content.margin}
      )`);
    }

    const select = sql<SetRow>`
      SELECT asset.id, asset.type = 'VIDEO' AS video,
        extract(year FROM asset."localDateTime" AT TIME ZONE 'UTC')::int AS year,
        extract(month FROM asset."localDateTime" AT TIME ZONE 'UTC')::int AS month
      FROM asset
      LEFT JOIN asset_exif exif ON exif."assetId" = asset.id
      LEFT JOIN n5.asset_color color ON color.asset_id = asset.id
      LEFT JOIN stack ON stack.id = asset."stackId"
      WHERE asset."ownerId" = ${ownerId} AND asset."deletedAt" IS NULL AND asset.visibility = 'timeline'
        AND asset.type IN ('IMAGE', 'VIDEO')
        AND (asset."stackId" IS NULL OR stack."primaryAssetId" = asset.id)
        ${conditions.length > 0 ? sql`AND ${sql.join(conditions, sql` AND `)}` : sql``}
      ORDER BY asset."localDateTime" DESC, asset.id
    `;
    if (!content) {
      return select.execute(this.db).then(({ rows }) => rows);
    }
    return this.db.transaction().execute(async (trx) => {
      await sql`set local vchordrq.probes = ${sql.lit(probes[VectorIndex.Clip])}`.execute(trx);
      const { rows } = await select.execute(trx);
      return rows;
    });
  }

  // n5: what a span of days of your photos page holds (library-summary.ts), from to both in; none: everything
  async summary(ownerId: string, span: { from: string; to: string } | undefined, ids?: string[]): Promise<SummaryRows> {
    const where = sql`asset."ownerId" = ${ownerId} AND asset."deletedAt" IS NULL AND asset.visibility = 'timeline'
      AND asset.type IN ('IMAGE', 'VIDEO')
      AND (asset."stackId" IS NULL OR stack."primaryAssetId" = asset.id)
      ${span ? sql`AND asset."localDateTime" AT TIME ZONE 'UTC' >= ${span.from}::date AND asset."localDateTime" AT TIME ZONE 'UTC' < ${span.to}::date + 1` : sql``}
      ${ids ? sql`AND asset.id = ANY(${ids}::uuid[])` : sql``}`;
    const from = sql`FROM asset
      LEFT JOIN asset_exif exif ON exif."assetId" = asset.id
      LEFT JOIN n5.asset_color color ON color.asset_id = asset.id
      LEFT JOIN stack ON stack.id = asset."stackId"`;
    const [totals, cameras, places] = await Promise.all([
      sql<SummaryRows['totals']>`
        SELECT count(*)::int AS count, sum(exif."fileSizeInByte")::text AS bytes,
          min(asset."localDateTime") FILTER (WHERE asset."localDateTime" >= '1900-01-01') AS first, max(asset."localDateTime") AS last,
          (count(*) FILTER (WHERE asset.type = 'VIDEO'))::int AS videos,
          (count(*) FILTER (WHERE asset.type = 'IMAGE' AND asset."livePhotoVideoId" IS NOT NULL))::int AS live
        ${from} WHERE ${where}`.execute(this.db),
      sql<SummaryRows['cameras'][number]>`
        SELECT asset.type::text AS type, exif.make, exif.model, color.camera,
          (asset.type = 'VIDEO' AND asset."originalFileName" ~* '^DJI_') AS "djiName", count(*)::int AS count
        ${from} WHERE ${where} GROUP BY 1, 2, 3, 4, 5`.execute(this.db),
      sql<SummaryRows['places'][number]>`
        SELECT coalesce(exif.city, exif.state, exif.country) AS place, count(*)::int AS count
        ${from} WHERE ${where} AND coalesce(exif.city, exif.state, exif.country) IS NOT NULL
        GROUP BY 1 ORDER BY 2 DESC LIMIT 8`.execute(this.db),
    ]);
    const row = totals.rows[0];
    return {
      totals: {
        ...row,
        first: row.first ? new Date(row.first).toISOString() : null,
        last: row.last ? new Date(row.last).toISOString() : null,
      },
      cameras: cameras.rows,
      places: places.rows,
    };
  }

  // n5: your photos counted by kind, camera and place, quarter by quarter from the year given (library-lenses.ts)
  async lenses(ownerId: string, fromYear: number, culled?: { pick: string[]; reject: string[] }): Promise<LensRows> {
    culled ??= { pick: [], reject: [] };
    const where = sql`asset."ownerId" = ${ownerId} AND asset."deletedAt" IS NULL AND asset.visibility = 'timeline'
      AND asset.type IN ('IMAGE', 'VIDEO')
      AND (asset."stackId" IS NULL OR stack."primaryAssetId" = asset.id)`;
    const from = sql`FROM asset
      LEFT JOIN asset_exif exif ON exif."assetId" = asset.id
      LEFT JOIN n5.asset_color color ON color.asset_id = asset.id
      LEFT JOIN stack ON stack.id = asset."stackId"`;
    const quarter = sql`((extract(year FROM asset."localDateTime" AT TIME ZONE 'UTC')::int - ${fromYear}) * 4
      + (extract(month FROM asset."localDateTime" AT TIME ZONE 'UTC')::int - 1) / 3)`;
    const [kinds, cameras, places, months, albums, marks] = await Promise.all([
      sql<LensRows['kinds'][number]>`
        SELECT CASE WHEN asset.type = 'VIDEO' THEN 'video' WHEN asset."livePhotoVideoId" IS NOT NULL THEN 'live'
          ELSE 'photo' END AS kind, ${quarter} AS quarter, count(*)::int AS count
        ${from} WHERE ${where} GROUP BY 1, 2`.execute(this.db),
      sql<LensRows['cameras'][number]>`
        SELECT asset.type::text AS type, exif.make, exif.model, color.camera,
          (asset.type = 'VIDEO' AND asset."originalFileName" ~* '^DJI_') AS "djiName", ${quarter} AS quarter,
          count(*)::int AS count
        ${from} WHERE ${where} GROUP BY 1, 2, 3, 4, 5, 6`.execute(this.db),
      sql<LensRows['places'][number]>`
        SELECT coalesce(exif.city, exif.state, exif.country) AS place, ${quarter} AS quarter, count(*)::int AS count
        ${from} WHERE ${where} AND coalesce(exif.city, exif.state, exif.country) IS NOT NULL GROUP BY 1, 2`.execute(
        this.db,
      ),
      sql<NonNullable<LensRows['months']>[number]>`
        SELECT extract(year FROM asset."localDateTime" AT TIME ZONE 'UTC')::int AS year,
          extract(month FROM asset."localDateTime" AT TIME ZONE 'UTC')::int AS month, count(*)::int AS count
        ${from} WHERE ${where} GROUP BY 1, 2`.execute(this.db),
      sql<NonNullable<LensRows['albums']>[number]>`
        SELECT album.id, album."albumName" AS name, album."albumThumbnailAssetId" AS thumb,
          ${quarter} AS quarter, count(*)::int AS count
        ${from} JOIN album_asset ON album_asset."assetId" = asset.id
        JOIN album ON album.id = album_asset."albumId" AND album."deletedAt" IS NULL
        JOIN album_user owner ON owner."albumId" = album.id AND owner."userId" = ${ownerId} AND owner.role = 'owner'
        WHERE ${where} GROUP BY 1, 2, 3, 4`.execute(this.db),
      sql<NonNullable<LensRows['marks']>[number]>`
        SELECT CASE WHEN asset.id = ANY(${culled.pick}::uuid[]) THEN 'pick'
            WHEN asset.id = ANY(${culled.reject}::uuid[]) THEN 'reject' END AS cull,
          asset."isFavorite" AS fav, exif.rating, ${quarter} AS quarter, count(*)::int AS count
        ${from} WHERE ${where} GROUP BY 1, 2, 3, 4`.execute(this.db),
    ]);
    return {
      kinds: kinds.rows,
      cameras: cameras.rows,
      places: places.rows,
      months: months.rows,
      albums: albums.rows,
      marks: marks.rows,
    };
  }

  // the places of your photos, as the search reads them: cities, provinces, countries, with how many photos each
  async places(
    ownerId: string,
  ): Promise<{ city: string | null; state: string | null; country: string | null; count: number }[]> {
    const { rows } = await sql<{ city: string | null; state: string | null; country: string | null; count: number }>`
      SELECT exif.city, exif.state, exif.country, count(*)::int AS count
      FROM asset
      JOIN asset_exif exif ON exif."assetId" = asset.id
      WHERE asset."ownerId" = ${ownerId} AND asset."deletedAt" IS NULL AND asset.visibility = 'timeline'
        AND (exif.city IS NOT NULL OR exif.state IS NOT NULL OR exif.country IS NOT NULL)
      GROUP BY 1, 2, 3
    `.execute(this.db);
    return rows;
  }

  // n5: how many of your photos each person is in, named or
  // not (asset_face carries the owner, the visibility and the deletion of its photo)
  async faceCounts(ownerId: string): Promise<{ id: string; count: number }[]> {
    const { rows } = await sql<{ id: string; count: number }>`
      SELECT face."personGroupId" AS id, count(DISTINCT face."assetId")::int AS count
      FROM asset_face face
      WHERE face."ownerId" = ${ownerId} AND face."deletedAt" IS NULL AND face."isVisible" IS TRUE
        AND face."assetVisibility" = 'timeline' AND face."assetDeletedAt" IS NULL AND face."personGroupId" IS NOT NULL
      GROUP BY 1
    `.execute(this.db);
    return rows;
  }

  // n5: the duplicate groups, the size of the 20 largest
  // files, the photos with no place
  async utilities(ownerId: string): Promise<{ duplicates: number; largest: number; noPlace: number }> {
    const { rows } = await sql<{ duplicates: number; largest: string | number; noPlace: number }>`
      SELECT
        (SELECT count(DISTINCT asset."duplicateId")::int FROM asset
          WHERE asset."ownerId" = ${ownerId} AND asset."deletedAt" IS NULL AND asset."duplicateId" IS NOT NULL
        ) AS duplicates,
        (SELECT coalesce(sum(size), 0) FROM (
          SELECT exif."fileSizeInByte" AS size FROM asset
          JOIN asset_exif exif ON exif."assetId" = asset.id
          WHERE asset."ownerId" = ${ownerId} AND asset."deletedAt" IS NULL AND exif."fileSizeInByte" IS NOT NULL
          ORDER BY exif."fileSizeInByte" DESC LIMIT 20
        ) largest) AS largest,
        (SELECT count(*)::int FROM asset
          LEFT JOIN asset_exif exif ON exif."assetId" = asset.id
          WHERE asset."ownerId" = ${ownerId} AND asset."deletedAt" IS NULL AND asset.visibility = 'timeline'
            AND (exif.latitude IS NULL OR exif.longitude IS NULL)
        ) AS "noPlace"
    `.execute(this.db);
    const [row] = rows;
    return { duplicates: row.duplicates, largest: Number(row.largest), noPlace: row.noPlace };
  }

  // the people with a name, with how many of your photos they are in
  async people(ownerId: string): Promise<{ id: string; name: string; count: number }[]> {
    const { rows } = await sql<{ id: string; name: string; count: number }>`
      SELECT person."personGroupId" AS id, person.name, count(DISTINCT face."assetId")::int AS count
      FROM person
      JOIN asset_face face ON face."personGroupId" = person."personGroupId"
        AND face."deletedAt" IS NULL AND face."isVisible" IS TRUE
      JOIN asset ON asset.id = face."assetId" AND asset."ownerId" = ${ownerId}
        AND asset."deletedAt" IS NULL AND asset.visibility = 'timeline'
      WHERE person."ownerId" = ${ownerId} AND person.name <> ''
      GROUP BY 1, 2
      ORDER BY 3 DESC
    `.execute(this.db);
    return rows;
  }
}
