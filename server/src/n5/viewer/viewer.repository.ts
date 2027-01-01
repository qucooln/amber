import { Injectable } from '@nestjs/common';
import { Kysely, RawBuilder, sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { createHash } from 'node:crypto';
import { DB } from 'src/schema/index.js';

export type Flags = { downloadOriginal: boolean; downloadArchive: boolean; showCity: boolean; useScreensaver: boolean };
export type Policy = {
  name: string;
  login: string;
  enabled: boolean;
  flags: Flags;
  albums: string[];
  include: string[];
  exclude: string[];
  auto: boolean;
};
export type Profile = Policy & { id: string; revision: number };
export type Draft = Policy & { id?: string; revision?: number };
export type Album = { id: string; name: string; count: number; coverId: string | null };
export type Item = {
  id: string;
  at: string;
  video: boolean;
  city: string | null;
  width: number | null;
  height: number | null;
  albums: string[];
  playable: boolean;
};
export type Preview = { items: Item[]; total: number; videos: number; pending: number; digest: string };
export type Me = { id: string; name: string; revision: number; flags: Flags };

export type PreviewOptions = {
  mode: 'visible' | 'pending' | 'library' | 'excluded';
  limit: number;
  offset: number;
  approve: boolean;
  albumId?: string;
};
export type MediaFile = {
  id: string;
  video: boolean;
  thumb: string | null;
  preview: string | null;
  encoded: string | null;
  original: string;
};

const profile = sql`id, name, login, enabled, flags, albums, included AS include, excluded AS exclude, auto, revision`;

const activeOwner = sql`
  JOIN public."user" u ON u.id = v.owner_id AND u."isAdmin" AND u.status='active' AND u."deletedAt" IS NULL`;

const eligible = sql`
  a."deletedAt" IS NULL AND a.status = 'active' AND a.visibility='timeline' AND NOT a."isOffline"
  AND (a."stackId" IS NULL OR EXISTS (SELECT 1 FROM stack st WHERE st.id = a."stackId" AND st."primaryAssetId" = a.id))
  AND (a.type = 'IMAGE' OR (a.type = 'VIDEO' AND NOT EXISTS (
    SELECT 1 FROM asset still WHERE still."livePhotoVideoId" = a.id
  )))`;

const approvedAlbums = (owner: RawBuilder<unknown>) => sql`
  FROM album b JOIN album_user au ON au."albumId" = b.id AND au."userId" = ${owner} AND au.role = 'owner'
  WHERE b."deletedAt" IS NULL`;

const live = (me: Me) => sql`
  SELECT v.id, v.owner_id, v.flags, v.albums, v.included, v.included_versions, v.included AS manual_review, v.excluded,
    CASE WHEN v.auto THEN '{}'::uuid[] ELSE v.albums END AS review
  FROM n5.viewer_account v ${activeOwner}
  WHERE v.id = ${me.id} AND v.revision = ${me.revision} AND v.enabled`;

function editing(ownerId: string, draft: Draft, approve: boolean) {
  return sql`
    SELECT v.id, ${ownerId}::uuid AS owner_id, ${JSON.stringify(draft.flags)}::text::jsonb AS flags,
      ${draft.albums}::uuid[] AS albums, ${draft.include}::uuid[] AS included, v.included_versions,
      CASE WHEN ${approve}::boolean THEN '{}'::uuid[] ELSE coalesce(v.included,'{}') END AS manual_review, ${draft.exclude}::uuid[] AS excluded,
      CASE WHEN v.auto OR ${draft.auto || approve}::boolean THEN '{}'::uuid[] ELSE coalesce(v.albums, '{}'::uuid[]) END AS review
    FROM (SELECT 1) stub
    LEFT JOIN n5.viewer_account v ON v.id = ${draft.id ?? null} AND v.owner_id = ${ownerId}`;
}

const scope = (policy: RawBuilder<unknown>, ids?: string[]) => sql`
  policy AS (${policy}),
  selected AS (
    SELECT b.id, b."albumName" AS name FROM policy p CROSS JOIN LATERAL (
      SELECT b.* ${approvedAlbums(sql`p.owner_id`)} AND b.id=ANY(p.albums)
    ) b
  ),
  candidates AS (
    SELECT a.id, a."updateId" AS version, b.id AS album_id, m."updateId" AS membership,
      (NOT b.id = ANY(p.review) OR approved.account_id IS NOT NULL) AS granted
    FROM policy p CROSS JOIN selected b
    JOIN album_asset m ON m."albumId" = b.id
    JOIN asset a ON a.id = m."assetId"
    LEFT JOIN n5.viewer_approval approved ON approved.account_id = p.id AND approved.asset_id = a.id
      AND approved.album_id = b.id AND approved.membership = m."updateId" AND approved.version = a."updateId"
    WHERE a."ownerId" = p.owner_id AND ${eligible} ${ids ? sql`AND a.id=ANY(${ids}::uuid[])` : sql``}
    UNION ALL
    SELECT a.id, a."updateId", NULL, NULL,
      (NOT a.id = ANY(p.manual_review) OR a."updateId" = ANY(p.included_versions))
    FROM policy p JOIN asset a ON a.id = ANY(p.included)
    WHERE a."ownerId" = p.owner_id AND ${eligible} ${ids ? sql`AND a.id=ANY(${ids}::uuid[])` : sql``}
  ),
  grouped AS (
    SELECT c.id, bool_or(granted) AS granted, bool_or(NOT granted) AS pending,
      coalesce(array_agg(c.album_id ORDER BY c.album_id) FILTER (WHERE granted AND c.album_id IS NOT NULL),'{}') AS albums
    FROM candidates c CROSS JOIN policy p WHERE NOT c.id = ANY(p.excluded)
    GROUP BY c.id
  )`;

const itemColumns = sql`
  a.id, a.type='VIDEO' AS video, a.width, a.height, g.albums,
  to_char(a."localDateTime" AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI') AS at,
  CASE WHEN (p.flags->>'showCity')::boolean THEN e.city END AS city,
  a.type='VIDEO' AND EXISTS (
    SELECT 1 FROM asset_file f WHERE f."assetId" = a.id AND f.type = 'encoded_video'
      AND f."isEdited" = a."isEdited" AND f.path <> a."originalPath"
  ) AS playable`;

const pageOf = (offset: number, limit: number) => sql`
  SELECT ${itemColumns}
  FROM filtered g JOIN asset a ON a.id = g.id CROSS JOIN policy p
  LEFT JOIN asset_exif e ON e."assetId"=a.id
  ORDER BY a."localDateTime" DESC, a.id DESC LIMIT ${limit} OFFSET ${offset}`;

function filterPreview({ mode, albumId }: PreviewOptions) {
  if (mode === 'visible' || mode === 'pending') {
    return sql`SELECT id, albums FROM grouped WHERE ${mode === 'visible' ? sql`granted` : sql`pending`}`;
  }
  return sql`SELECT a.id, '{}'::uuid[] AS albums FROM policy p JOIN asset a ON a."ownerId"=p.owner_id
      WHERE ${eligible}
      ${mode === 'excluded' ? sql`AND a.id=ANY(p.excluded)` : sql``}
      ${
        albumId
          ? sql`AND EXISTS (
        SELECT 1 ${approvedAlbums(sql`p.owner_id`)} AND b.id=${albumId}
          AND EXISTS (SELECT 1 FROM album_asset m WHERE m."albumId"=b.id AND m."assetId"=a.id)
      )`
          : sql``
      }`;
}

const digest = sql`encode(sha256(convert_to(coalesce((
  SELECT string_agg(concat_ws(':', id, version, album_id, membership, granted), ',' ORDER BY id,album_id)
  FROM candidates
),''),'UTF8')), 'hex')`;

function fingerprint(ownerId: string, d: Draft, approve: boolean, state: string) {
  const { downloadOriginal, downloadArchive, showCity, useScreensaver } = d.flags;
  return createHash('sha256')
    .update(
      JSON.stringify([
        ownerId,
        d.id,
        d.revision,
        d.name,
        d.login,
        d.enabled,
        d.auto,
        downloadOriginal,
        downloadArchive,
        showCity,
        useScreensaver,
        d.albums.toSorted(),
        d.include.toSorted(),
        d.exclude.toSorted(),
        approve,
        state,
      ]),
    )
    .digest('hex');
}

const hasUnknownIds = (ids: string[], valid: string[], previous: string[] = []) => {
  const allowed = new Set([...valid, ...previous]);
  return ids.some((id) => !allowed.has(id));
};

@Injectable()
export class N5ViewerRepository {
  constructor(@InjectKysely() private db: Kysely<DB>) {}

  async list(ownerId: string) {
    const { rows } = await sql<Profile>`
      SELECT v.id,v.name,v.login,v.enabled,v.flags,v.auto,v.revision,
        ARRAY(SELECT b.id ${approvedAlbums(sql`v.owner_id`)} AND b.id=ANY(v.albums) ORDER BY array_position(v.albums,b.id)) AS albums,
        ARRAY(SELECT a.id FROM asset a WHERE a."ownerId"=v.owner_id AND a.id=ANY(v.included)
          AND a."updateId"=ANY(v.included_versions) AND ${eligible} ORDER BY array_position(v.included,a.id)) AS include,
        ARRAY(SELECT a.id FROM asset a WHERE a."ownerId"=v.owner_id AND a.id=ANY(v.excluded)
          ORDER BY array_position(v.excluded,a.id)) AS exclude
      FROM n5.viewer_account v WHERE v.owner_id=${ownerId} ORDER BY v.name,v.id`.execute(this.db);
    return rows;
  }

  async albums(ownerId: string) {
    const { rows } = await sql<Album>`
      SELECT b.id,b."albumName" AS name,visible.count,visible."coverId"
      FROM (SELECT b.* ${approvedAlbums(sql`${ownerId}`)}) b
      CROSS JOIN LATERAL (
        SELECT count(*)::int AS count, (array_agg(a.id ORDER BY (a.id=b."albumThumbnailAssetId") DESC,a."localDateTime" DESC,a.id))[1] AS "coverId"
        FROM album_asset m JOIN asset a ON a.id=m."assetId"
        WHERE m."albumId"=b.id AND a."ownerId"=${ownerId} AND ${eligible}
      ) visible
      ORDER BY b."albumName", b.id`.execute(this.db);
    return rows;
  }

  async preview(ownerId: string, draft: Draft, opts: PreviewOptions): Promise<Preview> {
    const {
      rows: [result],
    } = await sql<Preview>`
      WITH ${scope(editing(ownerId, draft, opts.approve))},
        filtered AS (${filterPreview(opts)}),
        page AS (${pageOf(opts.offset, opts.limit)})
      SELECT coalesce((SELECT json_agg(page) FROM page),'[]') AS items,
        count(*)::int AS total, count(*) FILTER (WHERE a.type='VIDEO')::int AS videos,
        (SELECT count(*)::int FROM grouped WHERE pending) AS pending, ${digest} AS digest
      FROM filtered f JOIN asset a ON a.id=f.id`.execute(this.db);
    return { ...result, digest: fingerprint(ownerId, draft, opts.approve, result.digest) };
  }

  async save(
    ownerId: string,
    proposal: Draft,
    options: { approve: boolean; digest: string; passwordHash?: string },
  ): Promise<Profile | undefined> {
    if (
      (!proposal.id && !options.passwordHash) ||
      (proposal.flags.downloadArchive && !proposal.flags.downloadOriginal)
    ) {
      return;
    }
    return this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .execute(async (trx) => {
        let before: Profile | undefined;
        if (proposal.id) {
          const { rows } = await sql<Profile>`
            SELECT ${profile} FROM n5.viewer_account
            WHERE id=${proposal.id} AND owner_id=${ownerId} AND revision=${proposal.revision ?? null} FOR UPDATE`.execute(
            trx,
          );
          before = rows.at(0);
        }
        if (proposal.id && !before) {
          return;
        }

        const policy = editing(ownerId, proposal, options.approve);
        const {
          rows: [check],
        } = await sql<{ albums: string[]; include: string[]; exclude: string[]; selected: string[]; state: string }>`
          WITH ${scope(policy)}
          SELECT ARRAY(SELECT id FROM selected ORDER BY array_position(p.albums,id)) AS albums,
            ARRAY(SELECT id FROM candidates WHERE album_id IS NULL ORDER BY array_position(p.included,id)) AS selected,
            ARRAY(SELECT id FROM candidates WHERE album_id IS NULL AND granted ORDER BY array_position(p.included,id)) AS include,
            ARRAY(SELECT a.id FROM asset a WHERE a."ownerId"=p.owner_id AND a.id=ANY(p.excluded)
              ORDER BY array_position(p.excluded,a.id)) AS exclude,
            ${digest} AS state
          FROM policy p`.execute(trx);
        if (
          hasUnknownIds(proposal.albums, check.albums, before?.albums) ||
          hasUnknownIds(proposal.include, check.selected, before?.include) ||
          hasUnknownIds(proposal.exclude, check.exclude, before?.exclude)
        ) {
          return;
        }
        if (fingerprint(ownerId, proposal, options.approve, check.state) !== options.digest) {
          if (before && !proposal.enabled) {
            const { rows } = await sql<Profile>`
              UPDATE n5.viewer_account SET enabled=false, revision=revision+1
              WHERE id=${before.id} AND owner_id=${ownerId} RETURNING ${profile}`.execute(trx);
            await sql`DELETE FROM n5.viewer_session WHERE account_id=${before.id}`.execute(trx);
            return rows[0];
          }
          return;
        }
        const draft = { ...proposal, albums: check.albums, include: check.include, exclude: check.exclude };
        const flags = JSON.stringify(draft.flags);
        const versions = sql`ARRAY(SELECT a."updateId" FROM asset a WHERE a.id=ANY(${draft.include}::uuid[]) AND a."ownerId"=${ownerId})`;
        const {
          rows: [saved],
        } = await (
          before
            ? sql<Profile>`
        UPDATE n5.viewer_account SET
          name=${draft.name}, login=${draft.login}, password_hash=coalesce(${options.passwordHash ?? null},password_hash),
          enabled=${draft.enabled}, flags=${flags}::text::jsonb, auto=${draft.auto}, albums=${draft.albums}::uuid[],
          included=${draft.include}::uuid[], included_versions=${versions}, excluded=${draft.exclude}::uuid[], revision=revision+1
        WHERE id=${before.id} AND owner_id=${ownerId} RETURNING ${profile}`
            : sql<Profile>`
        INSERT INTO n5.viewer_account (owner_id,name,login,password_hash,enabled,flags,auto,albums,included,included_versions,excluded)
        VALUES (${ownerId},${draft.name},${draft.login},${options.passwordHash},${draft.enabled},${flags}::text::jsonb,${draft.auto},
          ${draft.albums}::uuid[],${draft.include}::uuid[],${versions},${draft.exclude}::uuid[])
        RETURNING ${profile}`
        ).execute(trx);
        if (before && (!saved.enabled || before.login !== saved.login || options.passwordHash)) {
          await sql`DELETE FROM n5.viewer_session WHERE account_id=${saved.id}`.execute(trx);
        }

        const reset = options.approve || before?.auto || !before;
        await sql`DELETE FROM n5.viewer_approval WHERE account_id=${saved.id}
        AND NOT album_id=ANY(${draft.auto || reset ? [] : draft.albums}::uuid[])`.execute(trx);
        if (!draft.auto) {
          const fresh = draft.albums.filter((id) => reset || !before?.albums.includes(id));
          if (fresh.length > 0) {
            await sql`WITH ${scope(editing(ownerId, { ...draft, albums: fresh, include: [] }, true))}
            INSERT INTO n5.viewer_approval(account_id,asset_id,album_id,membership,version)
              SELECT ${saved.id}, id, album_id, membership, version FROM candidates
              WHERE album_id IS NOT NULL`.execute(trx);
          }
        }
        return saved;
      });
  }

  async credentials(login: string) {
    const { rows } = await sql<{ id: string; passwordHash: string; revision: number }>`
      SELECT v.id, v.password_hash AS "passwordHash", v.revision FROM n5.viewer_account v ${activeOwner}
      WHERE v.enabled AND v.login=${login}`.execute(this.db);
    return rows.at(0);
  }

  async startSession(id: string, revision: number, tokenHash: string) {
    return this.db.transaction().execute(async (trx) => {
      await sql`DELETE FROM n5.viewer_session WHERE expires_at<=now()`.execute(trx);
      const { rows } = await sql`
        INSERT INTO n5.viewer_session (account_id,token_hash)
          SELECT v.id,${tokenHash} FROM n5.viewer_account v ${activeOwner}
          WHERE v.id=${id} AND v.revision=${revision} AND v.enabled FOR UPDATE OF v
        RETURNING account_id`.execute(trx);
      return rows.length === 1;
    });
  }

  async logout(tokenHash: string) {
    await sql`DELETE FROM n5.viewer_session WHERE token_hash=${tokenHash}`.execute(this.db);
  }

  async session(tokenHash: string) {
    const { rows } = await sql<Me>`
      SELECT v.id,v.name,v.revision,v.flags FROM n5.viewer_session s
      JOIN n5.viewer_account v ON v.id=s.account_id ${activeOwner}
      WHERE s.token_hash=${tokenHash} AND s.expires_at>now() AND v.enabled`.execute(this.db);
    return rows.at(0);
  }

  async items(me: Me, offset: number, limit: number) {
    const {
      rows: [page],
    } = await sql<{ items: Item[]; albums: { id: string; name: string }[] }>`
      WITH ${scope(live(me))},
        filtered AS (SELECT id,albums FROM grouped WHERE granted),
        page AS (${pageOf(offset, limit)})
      SELECT coalesce((SELECT json_agg(page) FROM page),'[]') AS items,
        coalesce((SELECT json_agg(selected ORDER BY name,id) FROM selected
          WHERE id IN (SELECT unnest(albums) FROM filtered)),'[]') AS albums`.execute(this.db);
    return page;
  }

  async files(me: Me, ids: string[]) {
    const { rows } = await sql<MediaFile>`
      WITH ${scope(live(me), ids)}
      SELECT a.id,a.type='VIDEO' AS video, a."originalPath" AS original,
        max(f.path) FILTER (WHERE f.type='thumbnail') AS thumb,
        max(f.path) FILTER (WHERE f.type='preview') AS preview,
        max(f.path) FILTER (WHERE f.type='encoded_video') AS encoded
      FROM grouped g JOIN asset a ON a.id=g.id
      LEFT JOIN asset_file f ON f."assetId"=a.id AND f."isEdited"=a."isEdited" AND f.path<>a."originalPath"
      WHERE g.granted
      GROUP BY a.id`.execute(this.db);
    return rows;
  }
}
