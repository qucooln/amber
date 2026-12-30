import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { DB } from 'src/schema/index.js';

export type AssetInfoRow = {
  id: string;
  originalPath: string;
  originalFileName: string;
  checksum: Buffer;
  checksumAlgorithm: string;
  // when it came into the library
  createdAt: Date;
  fileCreatedAt: Date;
  // its local time, as written (no zone)
  localDateTime: string;
  fileSizeInByte: number | null;
  // uploaded by the phone app: its photo in iCloud
  iCloudId: string | null;
  // upstream's integrity check found it changed
  mismatch: boolean;
  // what kind of picture (kinds.ts): upstream's type, its camera's make, a live photo
  type: string;
  make: string | null;
  live: boolean;
};

@Injectable()
export class N5AssetInfoRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  async asset(id: string): Promise<AssetInfoRow | undefined> {
    const { rows } = await sql<AssetInfoRow>`
      SELECT
        asset.id,
        asset."originalPath",
        asset."originalFileName",
        asset.checksum,
        asset."checksumAlgorithm",
        asset."createdAt",
        asset."fileCreatedAt",
        to_char(asset."localDateTime" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') AS "localDateTime",
        exif."fileSizeInByte"::bigint::float8 AS "fileSizeInByte",
        (SELECT metadata.value->>'iCloudId' FROM asset_metadata metadata
          WHERE metadata."assetId" = asset.id AND metadata.key = 'mobile-app' LIMIT 1) AS "iCloudId",
        EXISTS (SELECT 1 FROM integrity_report report
          WHERE report."assetId" = asset.id AND report.type = 'checksum_mismatch') AS mismatch,
        asset.type,
        exif.make,
        asset."livePhotoVideoId" IS NOT NULL AS live
      FROM asset
      LEFT JOIN asset_exif exif ON exif."assetId" = asset.id
      WHERE asset.id = ${id}
    `.execute(this.db);
    return rows[0];
  }

  // the albums it is in that this account sees (its own and those shared with it: album_user has both, the owner's role
  // «owner»)
  async albums(id: string, userId: string): Promise<{ id: string; name: string }[]> {
    const { rows } = await sql<{ id: string; name: string }>`
      SELECT album.id, album."albumName" AS name
      FROM album
      JOIN album_asset ON album_asset."albumId" = album.id
      WHERE album_asset."assetId" = ${id} AND album."deletedAt" IS NULL
        AND EXISTS (SELECT 1 FROM album_user WHERE album_user."albumId" = album.id AND album_user."userId" = ${userId})
      ORDER BY album."albumName"
    `.execute(this.db);
    return rows;
  }

  // the years of the timeline (as the rings: your own photos and videos, not in the trash)
  async years(ownerId: string): Promise<number[]> {
    const { rows } = await sql<{ year: number }>`
      SELECT DISTINCT extract(year FROM asset."localDateTime" AT TIME ZONE 'UTC')::int AS year
      FROM asset
      WHERE asset."ownerId" = ${ownerId} AND asset."deletedAt" IS NULL AND asset.visibility = 'timeline'
        AND asset.type IN ('IMAGE', 'VIDEO')
      ORDER BY year
    `.execute(this.db);
    return rows.map(({ year }) => year);
  }
}
