import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { AssetType } from 'src/enum.js';
import { DB } from 'src/schema/index.js';

export type BadgeRow = {
  id: string;
  type: AssetType;
  originalFileName: string;
  make: string | null;
  model: string | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  colorTransfer: number | null;
  dvProfile: number | null;
  // our own detection (log footage says plain bt709 in its standard color tags), and the camera it read from the clip's
  // own tags (DJI clips have no make or model in their standard ones)
  profile: string | null;
  camera: string | null;
};

// n5: what a thumbnail badge is made of, from upstream's own tables (the camera from the metadata, the color of videos)
@Injectable()
export class N5BadgesRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  async read(assetIds: string[]): Promise<BadgeRow[]> {
    const { rows } = await sql<BadgeRow>`
      SELECT
        asset.id,
        asset.type,
        asset."originalFileName" AS "originalFileName",
        exif.make,
        exif.model,
        exif."exifImageWidth" AS width,
        exif."exifImageHeight" AS height,
        exif.fps,
        video."colorTransfer" AS "colorTransfer",
        video."dvProfile" AS "dvProfile",
        color.profile,
        color.camera
      FROM asset
      LEFT JOIN asset_exif exif ON exif."assetId" = asset.id
      LEFT JOIN asset_video video ON video."assetId" = asset.id
      LEFT JOIN n5.asset_color color ON color.asset_id = asset.id
      WHERE asset.id = ANY(${assetIds}::uuid[])
    `.execute(this.db);
    return rows;
  }
}
