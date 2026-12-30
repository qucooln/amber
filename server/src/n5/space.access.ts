import { Kysely, sql } from 'kysely';
import { ChunkedSet } from 'src/decorators.js';
import { DB } from 'src/schema/index.js';

// n5: footage belongs to the internal user of a footage space; its members may reach it (see utils/access.ts)
export class N5SpaceAccess {
  constructor(private db: Kysely<DB>) {}

  @ChunkedSet({ paramIndex: 1 })
  async checkMemberAssetAccess(userId: string, assetIds: Set<string>) {
    if (assetIds.size === 0) {
      return new Set<string>();
    }

    const { rows } = await sql<{ id: string }>`
      SELECT asset.id
      FROM asset
      JOIN n5.space ON n5.space.owner_user_id = asset."ownerId"
      JOIN n5.space_member ON n5.space_member.space_id = n5.space.id
      WHERE n5.space_member.user_id = ${userId} AND asset.id = ANY(${[...assetIds]}::uuid[])
    `.execute(this.db);
    return new Set(rows.map(({ id }) => id));
  }

  @ChunkedSet({ paramIndex: 1 })
  async checkMemberTimelineAccess(userId: string, ownerIds: Set<string>) {
    if (ownerIds.size === 0) {
      return new Set<string>();
    }

    const { rows } = await sql<{ id: string }>`
      SELECT n5.space.owner_user_id AS id
      FROM n5.space
      JOIN n5.space_member ON n5.space_member.space_id = n5.space.id
      WHERE n5.space_member.user_id = ${userId} AND n5.space.owner_user_id = ANY(${[...ownerIds]}::uuid[])
    `.execute(this.db);
    return new Set(rows.map(({ id }) => id));
  }
}
