import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { DB } from 'src/schema/index.js';

export type CameraTimeRow = {
  type: string;
  originalFileName: string;
  libraryId: string | null;
  localDateTime: Date;
  // the moment the clip says (UTC)
  dateTimeOriginal: Date | null;
  timeZone: string | null;
  // being changed by hand right now
  locked: boolean;
  // a sidecar is written once a time or a place is set (by hand, or by us): from then on it is never touched again
  sidecar: boolean;
};

// n5: upstream's own tables, read with plain SQL
@Injectable()
export class N5CameraTimeRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  async get(assetId: string): Promise<CameraTimeRow | undefined> {
    const { rows } = await sql<CameraTimeRow>`
      SELECT asset.type, asset."originalFileName", asset."libraryId", asset."localDateTime",
        exif."dateTimeOriginal", exif."timeZone",
        COALESCE('dateTimeOriginal' = ANY(exif."lockedProperties"), false) AS locked,
        EXISTS (
          SELECT 1 FROM asset_file file WHERE file."assetId" = asset.id AND file.type = 'sidecar'
        ) AS sidecar
      FROM asset
      LEFT JOIN asset_exif exif ON exif."assetId" = asset.id
      WHERE asset.id = ${assetId} AND asset."deletedAt" IS NULL
    `.execute(this.db);
    return rows[0];
  }
}
