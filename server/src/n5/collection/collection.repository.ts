import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { DB } from 'src/schema/index.js';

export type CollectionRow = {
  id: string;
  name: string;
  coverAssetId: string | null;
  firstAssetId: string | null;
  footageCount: number;
  photoCount: number;
  durationMs: number;
  updatedAt: Date;
};

// n5: the n5 schema is not part of the generated DB types, so its tables are reached with plain SQL.
// Footage = assets owned by the internal user of a footage space; items in the trash are left out.
@Injectable()
export class N5CollectionRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  private async select(where: ReturnType<typeof sql>) {
    const { rows } = await sql<CollectionRow>`
      SELECT
        c.id,
        c.name,
        -- a cover that went to the trash falls back to the first item
        CASE WHEN bool_or(a.id = c.cover_asset_id) THEN c.cover_asset_id END AS "coverAssetId",
        c.updated_at AS "updatedAt",
        (array_agg(a.id ORDER BY a."fileCreatedAt", a.id) FILTER (WHERE a.id IS NOT NULL))[1] AS "firstAssetId",
        count(a.id) FILTER (WHERE s.id IS NOT NULL)::int AS "footageCount",
        count(a.id) FILTER (WHERE s.id IS NULL)::int AS "photoCount",
        COALESCE(sum(a.duration) FILTER (WHERE a.type = 'VIDEO'), 0)::float8 AS "durationMs"
      FROM n5.collection c
      LEFT JOIN n5.collection_item i ON i.collection_id = c.id
      LEFT JOIN asset a ON a.id = i.asset_id AND a."deletedAt" IS NULL
      LEFT JOIN n5.space s ON s.owner_user_id = a."ownerId"
      WHERE ${where}
      GROUP BY c.id
      ORDER BY c.updated_at DESC
    `.execute(this.db);
    return rows;
  }

  list(ownerId: string) {
    return this.select(sql`c.owner_id = ${ownerId}`);
  }

  async get(id: string, ownerId: string): Promise<CollectionRow | undefined> {
    const rows = await this.select(sql`c.id = ${id} AND c.owner_id = ${ownerId}`);
    return rows[0];
  }

  async create(ownerId: string, name: string) {
    const { rows } = await sql<{ id: string }>`
      INSERT INTO n5.collection (owner_id, name) VALUES (${ownerId}::uuid, ${name}) RETURNING id
    `.execute(this.db);
    const created = await this.get(rows[0].id, ownerId);
    return created!;
  }

  async update(id: string, { name, coverAssetId }: { name?: string; coverAssetId?: string | null }) {
    if (name !== undefined) {
      await sql`UPDATE n5.collection SET name = ${name}, updated_at = now() WHERE id = ${id}`.execute(this.db);
    }
    if (coverAssetId !== undefined) {
      await sql`UPDATE n5.collection SET cover_asset_id = ${coverAssetId}, updated_at = now() WHERE id = ${id}`.execute(
        this.db,
      );
    }
  }

  async delete(id: string) {
    await sql`DELETE FROM n5.collection WHERE id = ${id}`.execute(this.db);
  }

  async assetIds(id: string) {
    const { rows } = await sql<{ id: string }>`
      SELECT a.id
      FROM n5.collection_item i
      JOIN asset a ON a.id = i.asset_id AND a."deletedAt" IS NULL
      WHERE i.collection_id = ${id}
      ORDER BY a."fileCreatedAt", a.id
    `.execute(this.db);
    return rows.map(({ id }) => id);
  }

  async addItems(id: string, assetIds: string[]) {
    const result = await sql`
      INSERT INTO n5.collection_item (collection_id, asset_id)
      SELECT ${id}::uuid, asset_id FROM unnest(${assetIds}::uuid[]) AS asset_id
      ON CONFLICT DO NOTHING
    `.execute(this.db);
    await sql`UPDATE n5.collection SET updated_at = now() WHERE id = ${id}`.execute(this.db);
    return Number(result.numAffectedRows ?? 0);
  }

  async removeItems(id: string, assetIds: string[]) {
    const result = await sql`
      DELETE FROM n5.collection_item WHERE collection_id = ${id} AND asset_id = ANY(${assetIds}::uuid[])
    `.execute(this.db);
    // a removed cover falls back to the first item
    await sql`
      UPDATE n5.collection
      SET updated_at = now(), cover_asset_id = CASE WHEN cover_asset_id = ANY(${assetIds}::uuid[]) THEN NULL ELSE cover_asset_id END
      WHERE id = ${id}
    `.execute(this.db);
    return Number(result.numAffectedRows ?? 0);
  }

  async spaceOwnerIds() {
    const { rows } = await sql<{ id: string }>`SELECT owner_user_id AS id FROM n5.space`.execute(this.db);
    return new Set(rows.map(({ id }) => id));
  }
}
