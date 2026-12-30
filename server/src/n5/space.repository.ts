import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { DB } from 'src/schema/index.js';

export type SpaceRow = {
  id: string;
  name: string;
  ownerUserId: string;
  libraryId: string | null;
  folders: { id: string; path: string; label: string }[];
};

export type SpaceCreate = {
  id: string;
  name: string;
  internalUser: { email: string; name: string };
  importPaths: string[];
  exclusionPatterns: string[];
  memberUserId: string;
  folders: { path: string; label: string }[];
};

// n5: the n5 schema is not part of the generated DB types, so its tables are reached with plain SQL
@Injectable()
export class N5SpaceRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  private select(where: ReturnType<typeof sql>) {
    return sql<SpaceRow>`
      SELECT
        space.id,
        space.name,
        space.owner_user_id AS "ownerUserId",
        space.library_id AS "libraryId",
        COALESCE(
          json_agg(json_build_object('id', folder.id, 'path', folder.path, 'label', folder.label) ORDER BY folder.path)
            FILTER (WHERE folder.id IS NOT NULL),
          '[]'
        ) AS folders
      FROM n5.space space
      JOIN n5.space_member member ON member.space_id = space.id
      LEFT JOIN n5.space_folder folder ON folder.space_id = space.id
      WHERE ${where}
      GROUP BY space.id
      ORDER BY space.created_at
    `.execute(this.db);
  }

  async listForMember(userId: string) {
    const { rows } = await this.select(sql`member.user_id = ${userId}`);
    return rows;
  }

  async getForMember(spaceId: string, userId: string): Promise<SpaceRow | undefined> {
    const { rows } = await this.select(sql`member.user_id = ${userId} AND space.id = ${spaceId}`);
    return rows[0];
  }

  async findFolders(paths: string[]) {
    const { rows } = await sql<{ path: string }>`
      SELECT path FROM n5.space_folder WHERE path = ANY(${paths}::text[])
    `.execute(this.db);
    return rows.map(({ path }) => path);
  }

  // the internal user, its external library and the space are created together, so a failure leaves nothing behind
  async create(dto: SpaceCreate): Promise<SpaceRow> {
    const libraryId = await this.db.transaction().execute(async (trx) => {
      // every user needs a cluster group of its own since v3.3 (see BaseService.createUser)
      const clusterGroup = await trx
        .insertInto('cluster_group')
        .defaultValues()
        .returning('id')
        .executeTakeFirstOrThrow();
      const user = await trx
        .insertInto('user')
        .values({ email: dto.internalUser.email, name: dto.internalUser.name, clusterGroupId: clusterGroup.id })
        .returning('id')
        .executeTakeFirstOrThrow();

      const library = await trx
        .insertInto('library')
        .values({
          name: dto.name,
          ownerId: user.id,
          importPaths: dto.importPaths,
          exclusionPatterns: dto.exclusionPatterns,
        })
        .returning('id')
        .executeTakeFirstOrThrow();

      await sql`
        INSERT INTO n5.space (id, name, owner_user_id, library_id)
        VALUES (${dto.id}, ${dto.name}, ${user.id}, ${library.id})
      `.execute(trx);
      await sql`INSERT INTO n5.space_member (space_id, user_id) VALUES (${dto.id}, ${dto.memberUserId})`.execute(trx);
      for (const folder of dto.folders) {
        await sql`
          INSERT INTO n5.space_folder (space_id, path, label) VALUES (${dto.id}, ${folder.path}, ${folder.label})
        `.execute(trx);
      }

      return library.id;
    });

    const space = await this.getForMember(dto.id, dto.memberUserId);
    if (!space) {
      throw new Error(`Footage space ${dto.id} (library ${libraryId}) was not created`);
    }
    return space;
  }
}
