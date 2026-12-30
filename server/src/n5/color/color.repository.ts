import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { ColorProfile } from 'src/n5/color/color-profile.js';
import { DB } from 'src/schema/index.js';

export type ColorAssetRow = { assetId: string; ownerId: string; originalPath: string; type: string };
export type AssetColorRow = {
  assetId: string;
  ownerId: string;
  profile: ColorProfile | null;
  camera: string | null;
  detectedAt: Date | null;
  restore: boolean | null;
  lut: string | null;
  ownerEnabled: boolean | null;
  ownerLut: string | null;
};
export type ProfileCount = { profile: ColorProfile; camera: string | null; count: number };
export type OwnerColorRow = { profile: ColorProfile; enabled: boolean; lut: string | null };

// n5: the color mode of each video and the restore setting of whoever owns it (the internal user of a footage space,
// or a person for their own photo library). The n5 schema is not part of the generated DB types, so its tables are
// reached with plain SQL.
@Injectable()
export class N5ColorRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  async getAsset(assetId: string): Promise<ColorAssetRow | undefined> {
    const { rows } = await sql<ColorAssetRow>`
      SELECT asset.id AS "assetId", asset."ownerId", asset."originalPath", asset.type
      FROM asset
      WHERE asset.id = ${assetId}
    `.execute(this.db);
    return rows[0];
  }

  async saveDetection(assetId: string, profile: ColorProfile | null, camera: string | null) {
    await sql`
      INSERT INTO n5.asset_color (asset_id, profile, camera, detected_at)
      VALUES (${assetId}, ${profile}, ${camera}, now())
      ON CONFLICT (asset_id) DO UPDATE
        SET profile = EXCLUDED.profile, camera = EXCLUDED.camera, detected_at = EXCLUDED.detected_at
    `.execute(this.db);
  }

  // videos not looked at yet, in id order so a caller can page past the ones that fail
  async listUndetected(afterId: string | null, limit: number) {
    const { rows } = await sql<{ assetId: string }>`
      SELECT asset.id AS "assetId"
      FROM asset
      LEFT JOIN n5.asset_color color ON color.asset_id = asset.id
      WHERE color.detected_at IS NULL
        AND asset.type = 'VIDEO'
        AND asset."deletedAt" IS NULL
        AND (${afterId}::uuid IS NULL OR asset.id > ${afterId}::uuid)
      ORDER BY asset.id
      LIMIT ${limit}
    `.execute(this.db);
    return rows.map(({ assetId }) => assetId);
  }

  async getAssetColor(assetId: string): Promise<AssetColorRow | undefined> {
    const { rows } = await sql<AssetColorRow>`
      SELECT
        asset.id AS "assetId",
        asset."ownerId",
        color.profile,
        color.camera,
        color.detected_at AS "detectedAt",
        color.restore,
        color.lut,
        setting.enabled AS "ownerEnabled",
        setting.lut AS "ownerLut"
      FROM asset
      LEFT JOIN n5.asset_color color ON color.asset_id = asset.id
      LEFT JOIN n5.owner_color setting ON setting.owner_id = asset."ownerId" AND setting.profile = color.profile
      WHERE asset.id = ${assetId}
    `.execute(this.db);
    return rows[0];
  }

  async ensureOwnerProfile(ownerId: string, profile: ColorProfile, enabled: boolean, lut: string | null) {
    await sql`
      INSERT INTO n5.owner_color (owner_id, profile, enabled, lut)
      VALUES (${ownerId}, ${profile}, ${enabled}, ${lut})
      ON CONFLICT (owner_id, profile) DO NOTHING
    `.execute(this.db);
  }

  async setOwnerProfile(ownerId: string, profile: ColorProfile, enabled: boolean, lut: string | null) {
    await sql`
      INSERT INTO n5.owner_color (owner_id, profile, enabled, lut)
      VALUES (${ownerId}, ${profile}, ${enabled}, ${lut})
      ON CONFLICT (owner_id, profile) DO UPDATE SET enabled = EXCLUDED.enabled, lut = EXCLUDED.lut
    `.execute(this.db);
  }

  async getOwnerSummary(ownerId: string) {
    const { rows: counts } = await sql<ProfileCount>`
      SELECT color.profile, color.camera, count(*)::int AS count
      FROM n5.asset_color color
      JOIN asset ON asset.id = color.asset_id
      WHERE asset."ownerId" = ${ownerId} AND asset."deletedAt" IS NULL AND color.profile IS NOT NULL
      GROUP BY color.profile, color.camera
      ORDER BY count DESC, color.profile
    `.execute(this.db);
    const { rows: settings } = await sql<OwnerColorRow>`
      SELECT profile, enabled, lut FROM n5.owner_color WHERE owner_id = ${ownerId} ORDER BY profile
    `.execute(this.db);
    return { counts, settings };
  }

  async listOwnerProfileAssets(ownerId: string, profile: ColorProfile) {
    const { rows } = await sql<{ assetId: string }>`
      SELECT asset.id AS "assetId"
      FROM n5.asset_color color
      JOIN asset ON asset.id = color.asset_id
      WHERE asset."ownerId" = ${ownerId} AND color.profile = ${profile} AND asset."deletedAt" IS NULL
    `.execute(this.db);
    return rows.map(({ assetId }) => assetId);
  }

  // null restore / lut = follow the owner's setting again
  async setAssetOverrides(assetIds: string[], restore: boolean | null, lut: string | null) {
    await sql`
      INSERT INTO n5.asset_color (asset_id, restore, lut)
      SELECT id, ${restore}::boolean, ${lut}::text FROM unnest(${assetIds}::uuid[]) AS id
      ON CONFLICT (asset_id) DO UPDATE SET restore = EXCLUDED.restore, lut = EXCLUDED.lut
    `.execute(this.db);
  }
}
