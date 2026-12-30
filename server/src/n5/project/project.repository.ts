import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { DB } from 'src/schema/index.js';

export type ProjectFileStatus = 'queued' | 'copying' | 'done' | 'failed';

export type ProjectRow = {
  id: string;
  folder: string;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  missingSince: Date | null;
};

export type ProjectSummaryRow = ProjectRow & { files: number; bytes: number; coverAssetId: string | null };

export type ProjectFileRow = {
  projectId: string;
  path: string;
  assetId: string | null;
  size: number;
  checksum: Buffer | null;
  status: ProjectFileStatus;
  error: string | null;
  createdAt: Date;
  doneAt: Date | null;
};

export type QueuedFileRow = ProjectFileRow & { folder: string };

export type ExportAssetRow = {
  id: string;
  type: string;
  originalPath: string;
  originalFileName: string;
  localDateTime: Date;
  size: number | null;
  checksum: Buffer;
  // in an external library (footage): its checksum is of the path, not of the content
  external: boolean;
  profile: string | null;
};

export type ManifestRow = {
  path: string;
  assetId: string | null;
  originalFileName: string | null;
  localDateTime: Date | null;
  size: number;
  checksum: Buffer | null;
  doneAt: Date | null;
};

type FileRowRaw = Omit<ProjectFileRow, 'size'> & { size: string };

const toFile = <T extends FileRowRaw>(row: T) => ({ ...row, size: Number(row.size) });

const FILE_COLUMNS = sql`
  f.project_id AS "projectId", f.path, f.asset_id AS "assetId", f.size, f.checksum, f.status, f.error,
  f.created_at AS "createdAt", f.done_at AS "doneAt"`;

const PROJECT_COLUMNS = sql`
  p.id, p.folder, p.created_by AS "createdBy", p.created_at AS "createdAt", p.updated_at AS "updatedAt",
  p.missing_since AS "missingSince"`;

// n5: the n5 schema is not part of the generated DB types, so its tables are reached with plain SQL
@Injectable()
export class N5ProjectRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  async all(): Promise<ProjectRow[]> {
    const { rows } = await sql<ProjectRow>`SELECT ${PROJECT_COLUMNS} FROM n5.project p`.execute(this.db);
    return rows;
  }

  // newest first, with what is in each (copies done) and a clip to show
  async summaries(): Promise<ProjectSummaryRow[]> {
    const { rows } = await sql<ProjectRow & { files: number; bytes: string; coverAssetId: string | null }>`
      SELECT ${PROJECT_COLUMNS},
        count(f.path) FILTER (WHERE f.status = 'done')::int AS files,
        coalesce(sum(f.size) FILTER (WHERE f.status = 'done'), 0)::bigint AS bytes,
        (SELECT c.asset_id FROM n5.project_file c JOIN asset a ON a.id = c.asset_id
          WHERE c.project_id = p.id AND c.status = 'done'
          ORDER BY (a.type = 'VIDEO') DESC, c.done_at DESC LIMIT 1) AS "coverAssetId"
      FROM n5.project p
      LEFT JOIN n5.project_file f ON f.project_id = p.id
      GROUP BY p.id
      ORDER BY p.updated_at DESC
    `.execute(this.db);
    return rows.map((row) => ({ ...row, bytes: Number(row.bytes) }));
  }

  async get(id: string): Promise<ProjectSummaryRow | undefined> {
    const projects = await this.summaries();
    return projects.find((project) => project.id === id);
  }

  async create(folder: string, userId: string | null): Promise<ProjectRow> {
    const { rows } = await sql<ProjectRow>`
      INSERT INTO n5.project AS p (folder, created_by) VALUES (${folder}, ${userId})
      ON CONFLICT (folder) DO UPDATE SET folder = EXCLUDED.folder
      RETURNING ${PROJECT_COLUMNS}
    `.execute(this.db);
    return rows[0];
  }

  async setFolder(id: string, folder: string) {
    await sql`UPDATE n5.project SET folder = ${folder}, missing_since = NULL WHERE id = ${id}`.execute(this.db);
  }

  async setMissing(id: string, missing: boolean) {
    await sql`
      UPDATE n5.project SET missing_since = CASE WHEN ${missing} THEN coalesce(missing_since, now()) ELSE NULL END
      WHERE id = ${id}
    `.execute(this.db);
  }

  async touch(id: string) {
    await sql`UPDATE n5.project SET updated_at = now() WHERE id = ${id}`.execute(this.db);
  }

  async files(projectId: string): Promise<ProjectFileRow[]> {
    const { rows } = await sql<FileRowRaw>`
      SELECT ${FILE_COLUMNS} FROM n5.project_file f WHERE f.project_id = ${projectId} ORDER BY f.path
    `.execute(this.db);
    return rows.map((row) => toFile(row));
  }

  async queue(projectId: string, files: { path: string; assetId: string; size: number }[], userId: string) {
    await sql`
      INSERT INTO n5.project_file (project_id, path, asset_id, size, status, added_by)
      SELECT ${projectId}::uuid, f.path, f.asset_id, f.size, 'queued', ${userId}::uuid
      FROM unnest(${files.map(({ path }) => path)}::text[], ${files.map(({ assetId }) => assetId)}::uuid[],
                  ${files.map(({ size }) => size)}::bigint[]) AS f(path, asset_id, size)
      ON CONFLICT (project_id, path) DO NOTHING
    `.execute(this.db);
  }

  async remove(projectId: string, paths: string[]) {
    await sql`DELETE FROM n5.project_file WHERE project_id = ${projectId} AND path = ANY(${paths}::text[])`.execute(
      this.db,
    );
  }

  // the next file to copy, oldest first (projects whose folder is gone wait)
  async next(): Promise<QueuedFileRow | undefined> {
    const { rows } = await sql<FileRowRaw & { folder: string }>`
      SELECT ${FILE_COLUMNS}, p.folder
      FROM n5.project_file f JOIN n5.project p ON p.id = f.project_id
      WHERE f.status = 'queued' AND p.missing_since IS NULL
      ORDER BY f.created_at, f.path
      LIMIT 1
    `.execute(this.db);
    return rows[0] && toFile(rows[0]);
  }

  async markCopying(projectId: string, path: string) {
    await sql`UPDATE n5.project_file SET status = 'copying', error = NULL WHERE project_id = ${projectId} AND path = ${path}`.execute(
      this.db,
    );
  }

  async markDone(projectId: string, path: string, size: number, checksum: Buffer) {
    await sql`
      UPDATE n5.project_file SET status = 'done', size = ${size}, checksum = ${checksum}, error = NULL, done_at = now()
      WHERE project_id = ${projectId} AND path = ${path}
    `.execute(this.db);
  }

  async markFailed(projectId: string, path: string, error: string) {
    await sql`
      UPDATE n5.project_file SET status = 'failed', error = ${error}, done_at = now()
      WHERE project_id = ${projectId} AND path = ${path}
    `.execute(this.db);
  }

  // after a restart: what was being copied goes back in the queue
  async requeueInterrupted() {
    await sql`UPDATE n5.project_file SET status = 'queued' WHERE status = 'copying'`.execute(this.db);
  }

  async cancel(): Promise<number> {
    const { rows } = await sql<{ path: string }>`
      DELETE FROM n5.project_file WHERE status IN ('queued', 'copying') RETURNING path
    `.execute(this.db);
    return rows.length;
  }

  // what the export panel shows: what is waiting or under way, and what finished since
  async recent(since: Date): Promise<QueuedFileRow[]> {
    const { rows } = await sql<FileRowRaw & { folder: string }>`
      SELECT ${FILE_COLUMNS}, p.folder
      FROM n5.project_file f JOIN n5.project p ON p.id = f.project_id
      WHERE f.status IN ('queued', 'copying') OR f.done_at >= ${since}
      ORDER BY f.created_at, f.path
    `.execute(this.db);
    return rows.map((row) => toFile(row));
  }

  async exportAssets(ids: string[]): Promise<ExportAssetRow[]> {
    if (ids.length === 0) {
      return [];
    }
    const { rows } = await sql<Omit<ExportAssetRow, 'size'> & { size: string | null }>`
      SELECT a.id, a.type, a."originalPath" AS "originalPath", a."originalFileName" AS "originalFileName",
        a."localDateTime" AS "localDateTime", e."fileSizeInByte" AS size, a.checksum,
        (a."libraryId" IS NOT NULL) AS external, c.profile
      FROM asset a
      LEFT JOIN asset_exif e ON e."assetId" = a.id
      LEFT JOIN n5.asset_color c ON c.asset_id = a.id
      WHERE a.id = ANY(${ids}::uuid[]) AND a."deletedAt" IS NULL
    `.execute(this.db);
    return rows.map((row) => ({ ...row, size: row.size === null ? null : Number(row.size) }));
  }

  async manifest(projectId: string): Promise<ManifestRow[]> {
    const { rows } = await sql<Omit<ManifestRow, 'size'> & { size: string }>`
      SELECT f.path, f.asset_id AS "assetId", a."originalFileName" AS "originalFileName",
        a."localDateTime" AS "localDateTime", f.size, f.checksum, f.done_at AS "doneAt"
      FROM n5.project_file f LEFT JOIN asset a ON a.id = f.asset_id
      WHERE f.project_id = ${projectId} AND f.status = 'done'
      ORDER BY f.path
    `.execute(this.db);
    return rows.map((row) => ({ ...row, size: Number(row.size) }));
  }
}
