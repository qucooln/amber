import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { CameraSource } from 'src/n5/library/camera-label.js';
import { DB } from 'src/schema/index.js';

// what tells the camera of an asset apart (see camera-label.ts), with the month it was taken in and how many there are
export type LibraryGroup = CameraSource & { month: string; count: number };
export type CameraCombo = Omit<CameraSource, 'type'> & { type: string };

// both queries count the same assets as the statistics in the photos page header (upstream's getStatistics with
// timeline visibility): your own, in the timeline, not in the trash, photos and videos

@Injectable()
export class N5LibraryFilterRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  async groups(ownerId: string): Promise<LibraryGroup[]> {
    const { rows } = await sql<LibraryGroup>`
      SELECT
        asset.type::text AS type,
        exif.make,
        exif.model,
        color.camera,
        (asset.type = 'VIDEO' AND asset."originalFileName" ~* '^DJI_') AS "djiName",
        to_char(asset."localDateTime" AT TIME ZONE 'UTC', 'YYYY-MM') AS month,
        count(*)::int AS count
      FROM asset
      LEFT JOIN asset_exif exif ON exif."assetId" = asset.id
      LEFT JOIN n5.asset_color color ON color.asset_id = asset.id
      WHERE asset."ownerId" = ${ownerId} AND asset."deletedAt" IS NULL AND asset.visibility = 'timeline'
        AND asset.type IN ('IMAGE', 'VIDEO')
      GROUP BY 1, 2, 3, 4, 5, 6
    `.execute(this.db);
    return rows;
  }

  // combos: the cameras chosen, as the make/model/camera tags that name them (null: any camera)
  async assetIds(ownerId: string, combos: CameraCombo[] | null, months: string[]): Promise<string[]> {
    const { rows } = await sql<{ id: string }>`
      SELECT asset.id
      FROM asset
      LEFT JOIN asset_exif exif ON exif."assetId" = asset.id
      LEFT JOIN n5.asset_color color ON color.asset_id = asset.id
      WHERE asset."ownerId" = ${ownerId} AND asset."deletedAt" IS NULL AND asset.visibility = 'timeline'
        AND asset.type IN ('IMAGE', 'VIDEO')
        AND (cardinality(${months}::text[]) = 0
          OR to_char(asset."localDateTime" AT TIME ZONE 'UTC', 'YYYY-MM') = ANY(${months}::text[]))
        AND (${combos === null} OR EXISTS (
          SELECT 1
          -- (sent as text: a parameter typed jsonb is JSON-encoded once more by the driver, and arrives as one string)
          FROM jsonb_to_recordset(${JSON.stringify(combos ?? [])}::text::jsonb)
            AS combo(type text, make text, model text, camera text, "djiName" boolean)
          WHERE combo.type = asset.type::text
            AND combo.make IS NOT DISTINCT FROM exif.make
            AND combo.model IS NOT DISTINCT FROM exif.model
            AND combo.camera IS NOT DISTINCT FROM color.camera
            AND combo."djiName" = (asset.type = 'VIDEO' AND asset."originalFileName" ~* '^DJI_')
        ))
      ORDER BY asset."localDateTime" DESC, asset.id
    `.execute(this.db);
    return rows.map((row) => row.id);
  }
}
