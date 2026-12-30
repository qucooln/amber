import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { DB } from 'src/schema/index.js';

export type FootageRow = {
  id: string;
  originalPath: string;
  takenAt: Date;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  rating: number | null;
  size: number | null;
  profile: string | null;
  camera: string | null;
  colorTransfer: number | null;
  dvProfile: number | null;
  collectionIds: string[];
  // what names the camera (see library/camera-label.ts)
  type: string;
  make: string | null;
  model: string | null;
  originalFileName: string;
};

const escapeLike = (value: string) => value.replaceAll(/[\\%_]/g, (char) => `\\${char}`);

// n5: the n5 schema is not part of the generated DB types, so it is reached with plain SQL
@Injectable()
export class N5FootageRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  // what the timeline of the space shows (not deleted, timeline visibility), newest first; videosOnly for the filter of
  // the photo library, whose photos are far too many to send
  async listItems(ownerUserId: string, viewerUserId: string, videosOnly = false): Promise<FootageRow[]> {
    const { rows } = await sql<FootageRow>`
      SELECT
        asset.id,
        asset."originalPath" AS "originalPath",
        asset."originalFileName" AS "originalFileName",
        asset.type::text AS type,
        exif.make,
        exif.model,
        asset."localDateTime" AS "takenAt",
        asset.duration AS "durationMs",
        exif."exifImageWidth" AS width,
        exif."exifImageHeight" AS height,
        exif.fps,
        exif.rating,
        exif."fileSizeInByte"::float8 AS size,
        color.profile,
        color.camera,
        video."colorTransfer" AS "colorTransfer",
        video."dvProfile" AS "dvProfile",
        COALESCE(
          (
            SELECT array_agg(item.collection_id ORDER BY item.collection_id)
            FROM n5.collection_item item
            JOIN n5.collection collection ON collection.id = item.collection_id
            WHERE item.asset_id = asset.id AND collection.owner_id = ${viewerUserId}
          ),
          '{}'
        ) AS "collectionIds"
      FROM asset
      LEFT JOIN asset_exif exif ON exif."assetId" = asset.id
      LEFT JOIN n5.asset_color color ON color.asset_id = asset.id
      LEFT JOIN asset_video video ON video."assetId" = asset.id
      WHERE asset."ownerId" = ${ownerUserId} AND asset."deletedAt" IS NULL AND asset.visibility = 'timeline'
        AND (${!videosOnly} OR asset.type = 'VIDEO')
      ORDER BY asset."localDateTime" DESC, asset.id
    `.execute(this.db);
    return rows;
  }

  // file and folder names (the whole path below the footage root), newest first
  async searchPaths(ownerUserIds: string[], query: string, limit: number): Promise<string[]> {
    if (ownerUserIds.length === 0) {
      return [];
    }
    const { rows } = await sql<{ id: string }>`
      SELECT asset.id
      FROM asset
      WHERE asset."ownerId" = ANY(${ownerUserIds}::uuid[])
        AND asset."deletedAt" IS NULL
        AND asset.visibility = 'timeline'
        AND asset."originalPath" ILIKE ${`%${escapeLike(query)}%`} ESCAPE '\\'
      ORDER BY asset."localDateTime" DESC, asset.id
      LIMIT ${limit}
    `.execute(this.db);
    return rows.map(({ id }) => id);
  }
}
