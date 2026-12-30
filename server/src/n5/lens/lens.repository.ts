import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { LensRow } from 'src/n5/lens/lens-overview.js';
import { DB } from 'src/schema/index.js';

type SaverRow = {
  id: string;
  at: string;
  fav: boolean;
  video: boolean;
  hash: string | null;
  city: string | null;
  country: string | null;
  width: number | null;
  height: number | null;
};

@Injectable()
export class N5LensRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  // the photos and videos of the timeline (your own, not in the trash, a stack by its first one) in time order;
  // ids: only those (a filtered or searched photos page)
  async rows(ownerId: string, ids?: string[]): Promise<LensRow[]> {
    const { rows } = await sql<LensRow>`
      SELECT
        asset.id,
        asset.thumbhash,
        asset."isFavorite" AS favorite,
        COALESCE(exif.rating, 0)::int AS rating,
        to_char(asset."localDateTime" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS at
      FROM asset
      LEFT JOIN asset_exif exif ON exif."assetId" = asset.id
      LEFT JOIN stack ON stack.id = asset."stackId"
      WHERE asset."ownerId" = ${ownerId} AND asset."deletedAt" IS NULL AND asset.visibility = 'timeline'
        AND asset.type IN ('IMAGE', 'VIDEO')
        AND (asset."stackId" IS NULL OR stack."primaryAssetId" = asset.id)
        ${ids ? sql`AND asset.id = ANY(${ids}::uuid[])` : sql``}
      ORDER BY asset."localDateTime", asset.id
    `.execute(this.db);
    return rows;
  }

  async saverRows(ownerId: string, ids: string[] | undefined, after: string | undefined, limit: number) {
    const { rows } = await sql<SaverRow>`
      WITH photos AS MATERIALIZED (
        SELECT asset.id, asset."localDateTime", asset."isFavorite" AS fav, asset.width, asset.height,
          encode(asset.thumbhash, 'base64') AS hash, asset.type = 'VIDEO' AS video
        FROM asset
        LEFT JOIN stack ON stack.id = asset."stackId"
        WHERE asset."ownerId" = ${ownerId} AND asset."deletedAt" IS NULL AND asset.visibility = 'timeline'
          AND NOT asset."isOffline"
          AND (asset.type = 'IMAGE' OR (asset.type = 'VIDEO' AND NOT EXISTS (
            SELECT 1 FROM asset still
            WHERE still."livePhotoVideoId" IS NOT NULL AND still."livePhotoVideoId" = asset.id
          )))
          AND asset."localDateTime" >= TIMESTAMPTZ '1900-01-01 00:00:00+00'
          AND (asset."stackId" IS NULL OR stack."primaryAssetId" = asset.id)
          ${ids ? sql`AND asset.id = ANY(${ids}::uuid[])` : sql``}
          ${after ? sql`AND asset.id > ${after}::uuid` : sql``}
        ORDER BY asset.id LIMIT ${limit}
      )
      SELECT photos.id, photos.fav, photos.width, photos.height, photos.hash, photos.video,
        to_char(photos."localDateTime" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI') AS at,
        coalesce(exif.city, exif.state) AS city, exif.country
      FROM photos LEFT JOIN asset_exif exif ON exif."assetId" = photos.id
      ORDER BY photos.id
    `.execute(this.db);
    return rows;
  }

  async saverAlbums(ownerId: string, ids: string[]) {
    const { rows } = await sql<{ id: string; name: string; assets: string[] }>`
      SELECT album.id, album."albumName" AS name, array_agg(member."assetId") AS assets
      FROM album JOIN album_user owner ON owner."albumId" = album.id AND owner."userId" = ${ownerId}
      JOIN album_asset member ON member."albumId" = album.id
      WHERE album."deletedAt" IS NULL AND member."assetId" = ANY(${ids}::uuid[])
      GROUP BY album.id
    `.execute(this.db);
    return rows;
  }
}
