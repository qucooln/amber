import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { AssetStatus } from 'src/enum.js';
import type { Fingerprint } from 'src/n5/organize/fingerprint.js';
import type { NamePair } from 'src/n5/organize/organize-fs.js';
import { DB } from 'src/schema/index.js';

export type MoveKind =
  'file' | 'folder' | 'relink' | 'delete' | 'delete-folder' | 'restore' | 'restore-folder' | 'purge';
export type MoveState = 'pending' | 'done' | 'failed';

export type MoveEntry = {
  id: string;
  spaceId: string;
  ownerUserId: string;
  libraryId: string | null;
  assetId: string | null;
  kind: MoveKind;
  fromPath: string;
  toPath: string;
  companions: NamePair[];
};

export type PathUpdate = { id: string; originalPath: string };

const escapeLike = (value: string) => value.replaceAll(/[\\%_]/g, (char) => `\\${char}`);

// external library assets are identified by their path (see LibraryService.processEntity)
export const pathChecksum = (originalPath: string) => createHash('sha1').update(`path:${originalPath}`).digest();

// n5: the n5 schema is not part of the generated DB types, so its tables are reached with plain SQL
@Injectable()
export class N5OrganizeRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  transaction<T>(work: (trx: Kysely<DB>) => Promise<T>) {
    return this.db.transaction().execute(work);
  }

  async spaceForLibrary(libraryId: string) {
    const { rows } = await sql<{ id: string; ownerUserId: string; folders: string[] }>`
      SELECT space.id, space.owner_user_id AS "ownerUserId",
        COALESCE(array_agg(folder.path) FILTER (WHERE folder.path IS NOT NULL), '{}') AS folders
      FROM n5.space space
      LEFT JOIN n5.space_folder folder ON folder.space_id = space.id
      WHERE space.library_id = ${libraryId}
      GROUP BY space.id
    `.execute(this.db);
    return rows[0];
  }

  async allSpaces() {
    const { rows } = await sql<{ id: string; ownerUserId: string; libraryId: string | null; folders: string[] }>`
      SELECT space.id, space.owner_user_id AS "ownerUserId", space.library_id AS "libraryId",
        COALESCE(array_agg(folder.path) FILTER (WHERE folder.path IS NOT NULL), '{}') AS folders
      FROM n5.space space
      LEFT JOIN n5.space_folder folder ON folder.space_id = space.id
      GROUP BY space.id
    `.execute(this.db);
    return rows;
  }

  async spaceOwnerIds() {
    const { rows } = await sql<{ id: string }>`SELECT owner_user_id AS id FROM n5.space`.execute(this.db);
    return new Set(rows.map(({ id }) => id));
  }

  // clips of the space, not in the trash
  async footageAssets(ownerUserId: string, ids: string[]) {
    if (ids.length === 0) {
      return [];
    }
    return this.db
      .selectFrom('asset')
      .select(['id', 'originalPath', 'originalFileName'])
      .where('ownerId', '=', ownerUserId)
      .where('id', 'in', ids)
      .where('deletedAt', 'is', null)
      .execute();
  }

  // every clip under a folder (also the ones in the trash, so their paths stay right if they come back)
  assetsUnder(ownerUserId: string, folder: string) {
    return this.db
      .selectFrom('asset')
      .select(['id', 'originalPath'])
      .where('ownerId', '=', ownerUserId)
      .where(sql<boolean>`"originalPath" LIKE ${`${escapeLike(folder)}/%`} ESCAPE '\\'`)
      .execute();
  }

  // where the database has a clip now (undefined once it is gone)
  async assetPath(id: string) {
    const row = await this.db
      .selectFrom('asset')
      .select(['ownerId', 'originalPath', 'deletedAt'])
      .where('id', '=', id)
      .executeTakeFirst();
    return row;
  }

  libraryAssets(ownerUserId: string) {
    return this.db
      .selectFrom('asset')
      .select(['id', 'originalPath', 'isOffline', 'deletedAt'])
      .where('ownerId', '=', ownerUserId)
      .execute();
  }

  // trash: the clip was deleted (moved into the recycle folder) and goes to the trash with it; untrash: restored
  async updatePaths(
    trx: Kysely<DB>,
    updates: PathUpdate[],
    { trash = false, untrash = false }: { trash?: boolean; untrash?: boolean } = {},
  ) {
    for (const { id, originalPath } of updates) {
      await trx
        .updateTable('asset')
        .set({
          originalPath,
          originalFileName: path.basename(originalPath),
          checksum: pathChecksum(originalPath),
          ...(trash && { deletedAt: new Date(), status: AssetStatus.Trashed }),
          ...(untrash && { deletedAt: null, status: AssetStatus.Active }),
        })
        .where('id', '=', id)
        .execute();
    }
  }

  // a clip found again at a new place: back online and out of the trash
  async relink(trx: Kysely<DB>, id: string, originalPath: string) {
    await trx
      .updateTable('asset')
      .set({
        originalPath,
        originalFileName: path.basename(originalPath),
        checksum: pathChecksum(originalPath),
        isOffline: false,
        deletedAt: null,
      })
      .where('id', '=', id)
      .execute();
  }

  async saveFingerprint(assetId: string, { size, head, tail }: Fingerprint) {
    await sql`
      INSERT INTO n5.asset_fingerprint (asset_id, size, head_hash, tail_hash)
      VALUES (${assetId}, ${size}, ${head}, ${tail})
      ON CONFLICT (asset_id) DO UPDATE
        SET size = excluded.size, head_hash = excluded.head_hash, tail_hash = excluded.tail_hash, computed_at = now()
    `.execute(this.db);
  }

  async withoutFingerprint(ownerUserIds: string[]) {
    if (ownerUserIds.length === 0) {
      return [];
    }
    const { rows } = await sql<{ id: string; originalPath: string }>`
      SELECT asset.id, asset."originalPath" AS "originalPath"
      FROM asset
      LEFT JOIN n5.asset_fingerprint fingerprint ON fingerprint.asset_id = asset.id
      WHERE asset."ownerId" = ANY(${ownerUserIds}::uuid[]) AND asset."deletedAt" IS NULL AND fingerprint.asset_id IS NULL
    `.execute(this.db);
    return rows;
  }

  async matchingFingerprints(ownerUserId: string, { size, head, tail }: Fingerprint) {
    const { rows } = await sql<{ id: string }>`
      SELECT asset.id
      FROM n5.asset_fingerprint fingerprint
      JOIN asset ON asset.id = fingerprint.asset_id
      WHERE asset."ownerId" = ${ownerUserId}
        AND fingerprint.size = ${size} AND fingerprint.head_hash = ${head} AND fingerprint.tail_hash = ${tail}
    `.execute(this.db);
    return rows.map(({ id }) => id);
  }

  async startMove(
    entry: Omit<MoveEntry, 'id' | 'ownerUserId' | 'libraryId'> & { userId: string | null },
    trx: Kysely<DB> = this.db,
  ): Promise<string> {
    const { rows } = await sql<{ id: string }>`
      -- (the companions sent as text: a parameter typed jsonb is JSON-encoded once more by the driver, a string)
      INSERT INTO n5.footage_move (space_id, user_id, asset_id, kind, from_path, to_path, companions)
      VALUES (${entry.spaceId}, ${entry.userId}, ${entry.assetId}, ${entry.kind}, ${entry.fromPath}, ${entry.toPath},
        ${JSON.stringify(entry.companions)}::text::jsonb)
      RETURNING id
    `.execute(trx);
    return rows[0].id;
  }

  async finishMove(id: string, state: Exclude<MoveState, 'pending'>, error?: string, trx: Kysely<DB> = this.db) {
    await sql`
      UPDATE n5.footage_move SET state = ${state}, error = ${error ?? null}, finished_at = now() WHERE id = ${id}
    `.execute(trx);
  }

  async pendingMoves(): Promise<MoveEntry[]> {
    const { rows } = await sql<MoveEntry>`
      SELECT move.id, move.space_id AS "spaceId", space.owner_user_id AS "ownerUserId", space.library_id AS "libraryId",
        move.asset_id AS "assetId", move.kind, move.from_path AS "fromPath", move.to_path AS "toPath", move.companions
      FROM n5.footage_move move
      JOIN n5.space space ON space.id = move.space_id
      WHERE move.state = 'pending'
      ORDER BY move.created_at
    `.execute(this.db);
    return rows;
  }

  // deletes that are done (their files may since have been restored or emptied: the caller checks the disk)
  async deletedEntries(spaceId: string, ids?: string[]) {
    const { rows } = await sql<MoveEntry & { createdAt: Date }>`
      SELECT move.id, move.space_id AS "spaceId", space.owner_user_id AS "ownerUserId", space.library_id AS "libraryId",
        move.asset_id AS "assetId", move.kind, move.from_path AS "fromPath", move.to_path AS "toPath", move.companions,
        move.created_at AS "createdAt"
      FROM n5.footage_move move
      JOIN n5.space space ON space.id = move.space_id
      WHERE move.space_id = ${spaceId} AND move.kind IN ('delete', 'delete-folder') AND move.state = 'done'
        ${ids ? sql`AND move.id = ANY(${ids}::uuid[])` : sql``}
      ORDER BY move.created_at DESC
      LIMIT 2000
    `.execute(this.db);
    return rows;
  }

  // how many clips (and bytes) under a folder, and one of them for a picture
  async summaryUnder(ownerUserId: string, folder: string) {
    const { rows } = await sql<{ count: number; size: number; firstId: string | null }>`
      SELECT count(*)::int AS count, COALESCE(sum(exif."fileSizeInByte"), 0)::float8 AS size, min(asset.id::text) AS "firstId"
      FROM asset
      LEFT JOIN asset_exif exif ON exif."assetId" = asset.id
      WHERE asset."ownerId" = ${ownerUserId} AND asset."originalPath" LIKE ${`${escapeLike(folder)}/%`} ESCAPE '\\'
    `.execute(this.db);
    return rows[0];
  }

  async recordConflict(spaceId: string, newPath: string, candidateIds: string[]) {
    await sql`
      INSERT INTO n5.footage_conflict (space_id, path, candidate_ids) VALUES (${spaceId}, ${newPath}, ${candidateIds})
      ON CONFLICT (space_id, path) DO UPDATE SET candidate_ids = excluded.candidate_ids, resolved_at = NULL
    `.execute(this.db);
  }
}
