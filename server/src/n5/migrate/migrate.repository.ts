import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { DB } from 'src/schema/index.js';

// planned: to be copied; copied: copied into the photo library; existing: the photo library had it already;
// failed: could not be copied (tried again on the next start)
export type MigrationStatus = 'planned' | 'copied' | 'existing' | 'failed';

export type FootageAssetRow = {
  id: string;
  originalPath: string;
  originalFileName: string;
  fileCreatedAt: Date;
  fileModifiedAt: Date;
  duration: string | null;
  size: number;
};

export type LibraryMatchRow = { id: string; checksum: Buffer; originalFileName: string; trashed: boolean };

export type MigrationRow = {
  footageAssetId: string;
  userId: string;
  footagePath: string;
  fileName: string;
  size: number;
  checksum: Buffer;
  status: MigrationStatus;
  libraryAssetId: string | null;
  libraryName: string | null;
  renamedFrom: string | null;
  error: string | null;
};

export type LibraryCheckRow<Size = number> = {
  footageAssetId: string;
  fileName: string;
  size: Size;
  checksum: Buffer;
  libraryAssetId: string | null;
  libraryChecksum: Buffer | null;
  librarySize: Size | null;
  ownerId: string | null;
  deletedAt: Date | null;
};

export type CameraNamedRow = {
  id: string;
  originalFileName: string;
  localDateTime: Date;
  dateTimeOriginal: Date | null;
  timeZone: string | null;
};

const toNumber = <T extends { size: unknown }>(row: T) => ({ ...row, size: Number(row.size) });

// n5: the n5 schema is not part of the generated DB types, so its tables (and upstream's, here) are reached with plain SQL
@Injectable()
export class N5MigrateRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  // the footage of the spaces this person is in (not deleted)
  async footage(userId: string): Promise<FootageAssetRow[]> {
    const { rows } = await sql<FootageAssetRow>`
      SELECT asset.id, asset."originalPath", asset."originalFileName", asset."fileCreatedAt", asset."fileModifiedAt",
        asset.duration, COALESCE(exif."fileSizeInByte", 0) AS size
      FROM asset
      JOIN n5.space space ON space.owner_user_id = asset."ownerId"
      JOIN n5.space_member member ON member.space_id = space.id AND member.user_id = ${userId}
      LEFT JOIN asset_exif exif ON exif."assetId" = asset.id
      WHERE asset."deletedAt" IS NULL
      ORDER BY asset."fileCreatedAt", asset.id
    `.execute(this.db);
    return rows.map((row) => toNumber(row));
  }

  // whether the photo library of this person has this content (also in the trash)
  async libraryByChecksum(userId: string, checksum: Buffer): Promise<LibraryMatchRow | undefined> {
    const { rows } = await sql<LibraryMatchRow>`
      SELECT id, checksum, "originalFileName", ("deletedAt" IS NOT NULL) AS trashed
      FROM asset
      WHERE "ownerId" = ${userId} AND "libraryId" IS NULL AND checksum = ${checksum}
      ORDER BY "deletedAt" NULLS FIRST
      LIMIT 1
    `.execute(this.db);
    return rows[0];
  }

  async rows(userId: string): Promise<MigrationRow[]> {
    const { rows } = await sql<MigrationRow>`
      SELECT footage_asset_id AS "footageAssetId", user_id AS "userId", footage_path AS "footagePath",
        file_name AS "fileName", size, checksum, status, library_asset_id AS "libraryAssetId",
        library_name AS "libraryName", renamed_from AS "renamedFrom", error
      FROM n5.migration_map
      WHERE user_id = ${userId}
      ORDER BY footage_path
    `.execute(this.db);
    return rows.map((row) => toNumber(row));
  }

  // a plan never replaces what was done already
  async plan(row: Omit<MigrationRow, 'renamedFrom' | 'error'>) {
    await sql`
      INSERT INTO n5.migration_map
        (footage_asset_id, user_id, footage_path, file_name, size, checksum, status, library_asset_id, library_name)
      VALUES (${row.footageAssetId}, ${row.userId}, ${row.footagePath}, ${row.fileName}, ${row.size}, ${row.checksum},
        ${row.status}, ${row.libraryAssetId}, ${row.libraryName})
      ON CONFLICT (footage_asset_id) DO UPDATE SET
        footage_path = EXCLUDED.footage_path, file_name = EXCLUDED.file_name, size = EXCLUDED.size,
        checksum = EXCLUDED.checksum, status = EXCLUDED.status, library_asset_id = EXCLUDED.library_asset_id,
        library_name = EXCLUDED.library_name, error = NULL, planned_at = now()
      WHERE n5.migration_map.status IN ('planned', 'failed')
    `.execute(this.db);
  }

  async done(footageAssetId: string, status: 'copied' | 'existing', libraryAssetId: string) {
    await sql`
      UPDATE n5.migration_map
      SET status = ${status}, library_asset_id = ${libraryAssetId}, error = NULL, done_at = now()
      WHERE footage_asset_id = ${footageAssetId}
    `.execute(this.db);
  }

  async failed(footageAssetId: string, error: string) {
    await sql`
      UPDATE n5.migration_map SET status = 'failed', error = ${error} WHERE footage_asset_id = ${footageAssetId}
    `.execute(this.db);
  }

  // the photo library kept a camera clip under another name (exported by DJI Mimo): its camera name again
  async rename(footageAssetId: string, libraryAssetId: string, from: string, to: string) {
    await sql`UPDATE asset SET "originalFileName" = ${to} WHERE id = ${libraryAssetId}`.execute(this.db);
    await sql`
      UPDATE n5.migration_map SET renamed_from = ${from} WHERE footage_asset_id = ${footageAssetId}
    `.execute(this.db);
  }

  // the photo library's assets named by a DJI camera (DJI_<date><time>_...), to check their capture time
  async cameraNamed(userId: string): Promise<CameraNamedRow[]> {
    const { rows } = await sql<CameraNamedRow>`
      SELECT asset.id, asset."originalFileName", asset."localDateTime", exif."dateTimeOriginal", exif."timeZone"
      FROM asset
      LEFT JOIN asset_exif exif ON exif."assetId" = asset.id
      WHERE asset."ownerId" = ${userId} AND asset."libraryId" IS NULL AND asset."deletedAt" IS NULL
        AND asset."originalFileName" ~ '^DJI_[0-9]{14}_'
    `.execute(this.db);
    return rows;
  }

  // each copy as it is now in the photo library, to check it against its clip
  async check(userId: string): Promise<LibraryCheckRow[]> {
    const { rows } = await sql<LibraryCheckRow<string | number>>`
      SELECT map.footage_asset_id AS "footageAssetId", map.file_name AS "fileName", map.size, map.checksum,
        asset.id AS "libraryAssetId", asset.checksum AS "libraryChecksum", exif."fileSizeInByte" AS "librarySize",
        asset."ownerId", asset."deletedAt"
      FROM n5.migration_map map
      LEFT JOIN asset ON asset.id = map.library_asset_id
      LEFT JOIN asset_exif exif ON exif."assetId" = asset.id
      WHERE map.user_id = ${userId}
      ORDER BY map.footage_path
    `.execute(this.db);
    return rows.map((row) => ({
      ...toNumber(row),
      librarySize: row.librarySize === null ? null : Number(row.librarySize),
    }));
  }

  async collections(userId: string) {
    const { rows } = await sql<{ id: string; name: string; assetIds: string[]; albumId: string | null }>`
      SELECT collection.id, collection.name,
        COALESCE(array_agg(item.asset_id) FILTER (WHERE item.asset_id IS NOT NULL), '{}') AS "assetIds",
        made.album_id AS "albumId"
      FROM n5.collection collection
      LEFT JOIN n5.collection_item item ON item.collection_id = collection.id
      LEFT JOIN n5.migration_album made ON made.collection_id = collection.id
      WHERE collection.owner_id = ${userId}
      GROUP BY collection.id, collection.name, made.album_id
      ORDER BY collection.name
    `.execute(this.db);
    return rows;
  }

  async rememberAlbum(collectionId: string, albumId: string) {
    await sql`
      INSERT INTO n5.migration_album (collection_id, album_id) VALUES (${collectionId}, ${albumId})
      ON CONFLICT (collection_id) DO UPDATE SET album_id = EXCLUDED.album_id
    `.execute(this.db);
  }

  async hiddenCount(footageAssetIds: string[]) {
    if (footageAssetIds.length === 0) {
      return 0;
    }
    const { rows } = await sql<{ count: number }>`
      SELECT count(*)::int AS count FROM asset WHERE id = ANY(${footageAssetIds}::uuid[]) AND visibility = 'hidden'
    `.execute(this.db);
    return rows[0]?.count ?? 0;
  }

  async albumAssetIds(albumId: string) {
    const { rows } = await sql<{ assetId: string }>`
      SELECT "assetId" FROM album_asset WHERE "albumId" = ${albumId}
    `.execute(this.db);
    return rows.map(({ assetId }) => assetId);
  }

  // the file of a copy, wherever the storage template moved it
  async originalPath(assetId: string) {
    const { rows } = await sql<{ originalPath: string }>`
      SELECT "originalPath" FROM asset WHERE id = ${assetId}
    `.execute(this.db);
    return rows[0]?.originalPath;
  }

  // the footage moved into the photo library leaves the footage pages (hidden, not deleted: the files stay)
  async setFootageVisibility(footageAssetIds: string[], visibility: 'hidden' | 'timeline') {
    if (footageAssetIds.length === 0) {
      return 0;
    }
    const { numAffectedRows } = await sql`
      UPDATE asset SET visibility = ${visibility}::asset_visibility_enum WHERE id = ANY(${footageAssetIds}::uuid[])
    `.execute(this.db);
    return Number(numAffectedRows ?? 0);
  }
}
