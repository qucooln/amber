import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import type { CardFile } from 'src/n5/import/import.dto.js';
import { DB } from 'src/schema/index.js';

// n5: the n5 schema is not part of the generated DB types, so its tables are reached with plain SQL
@Injectable()
export class N5ImportRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  // which of these files this person imported before
  async recorded(userId: string, files: CardFile[]): Promise<CardFile[]> {
    const { rows } = await sql<{ name: string; size: string; modifiedAt: string }>`
      SELECT r.name, r.size, r.modified_at AS "modifiedAt"
      FROM n5.import_record r
      JOIN unnest(${files.map(({ name }) => name)}::text[], ${files.map(({ size }) => size)}::bigint[],
                  ${files.map(({ modifiedAt }) => modifiedAt)}::bigint[]) AS f(name, size, modified_at)
        ON f.name = r.name AND f.size = r.size AND f.modified_at = r.modified_at
      WHERE r.user_id = ${userId}
    `.execute(this.db);
    return rows.map(({ name, size, modifiedAt }) => ({ name, size: Number(size), modifiedAt: Number(modifiedAt) }));
  }

  // files with one of these names that these owners already have (also in the trash): name, size and whose it is
  async onNas(ownerIds: string[], names: string[]): Promise<{ name: string; size: number; ownerId: string }[]> {
    const { rows } = await sql<{ name: string; size: string | null; ownerId: string }>`
      SELECT a."originalFileName" AS name, e."fileSizeInByte" AS size, a."ownerId" AS "ownerId"
      FROM asset a
      JOIN asset_exif e ON e."assetId" = a.id
      WHERE a."ownerId" = ANY(${ownerIds}::uuid[]) AND a."originalFileName" = ANY(${names}::text[])
    `.execute(this.db);
    return rows
      .filter((row): row is { name: string; size: string; ownerId: string } => row.size !== null)
      .map(({ name, size, ownerId }) => ({ name, size: Number(size), ownerId }));
  }

  async record(userId: string, files: CardFile[]) {
    await sql`
      INSERT INTO n5.import_record (user_id, name, size, modified_at)
      SELECT ${userId}::uuid, f.name, f.size, f.modified_at
      FROM unnest(${files.map(({ name }) => name)}::text[], ${files.map(({ size }) => size)}::bigint[],
                  ${files.map(({ modifiedAt }) => modifiedAt)}::bigint[]) AS f(name, size, modified_at)
      ON CONFLICT DO NOTHING
    `.execute(this.db);
  }
}
