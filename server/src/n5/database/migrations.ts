import { Kysely, sql } from 'kysely';
import { Migration } from 'kysely/migration';

// n5: our tables live in their own schema with their own migration table, never in upstream's migration folder:
// upstream migrations must stay strictly ordered in production, and images without our migrations must still start.
// Only add tables/columns here; never alter upstream tables.
export const N5_SCHEMA = 'n5';

export const n5Migrations: Record<string, Migration> = {
  '0001-footage-space': {
    async up(db: Kysely<any>) {
      await sql`CREATE SCHEMA IF NOT EXISTS n5`.execute(db);
      await sql`
        CREATE TABLE n5.space (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          name text NOT NULL,
          owner_user_id uuid NOT NULL UNIQUE REFERENCES public."user"(id) ON DELETE CASCADE,
          library_id uuid REFERENCES public.library(id) ON DELETE SET NULL,
          created_at timestamptz NOT NULL DEFAULT now()
        )`.execute(db);
      await sql`
        CREATE TABLE n5.space_member (
          space_id uuid NOT NULL REFERENCES n5.space(id) ON DELETE CASCADE,
          user_id uuid NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
          created_at timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (space_id, user_id)
        )`.execute(db);
      await sql`CREATE INDEX space_member_user_id_idx ON n5.space_member (user_id)`.execute(db);
      await sql`
        CREATE TABLE n5.space_folder (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          space_id uuid NOT NULL REFERENCES n5.space(id) ON DELETE CASCADE,
          path text NOT NULL UNIQUE,
          label text NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now()
        )`.execute(db);
    },
    async down(db: Kysely<any>) {
      await sql`DROP TABLE IF EXISTS n5.space_folder`.execute(db);
      await sql`DROP TABLE IF EXISTS n5.space_member`.execute(db);
      await sql`DROP TABLE IF EXISTS n5.space`.execute(db);
    },
  },
  '0002-footage-color': {
    async up(db: Kysely<any>) {
      // detected_at is null until the clip has been looked at (a batch setting may create the row first)
      await sql`
        CREATE TABLE n5.asset_color (
          asset_id uuid PRIMARY KEY REFERENCES public.asset(id) ON DELETE CASCADE,
          profile text,
          camera text,
          detected_at timestamptz,
          restore boolean,
          lut text
        )`.execute(db);
      await sql`CREATE INDEX asset_color_profile_idx ON n5.asset_color (profile)`.execute(db);
      await sql`
        CREATE TABLE n5.space_color (
          space_id uuid NOT NULL REFERENCES n5.space(id) ON DELETE CASCADE,
          profile text NOT NULL,
          enabled boolean NOT NULL,
          lut text,
          PRIMARY KEY (space_id, profile)
        )`.execute(db);
    },
    async down(db: Kysely<any>) {
      await sql`DROP TABLE IF EXISTS n5.space_color`.execute(db);
      await sql`DROP TABLE IF EXISTS n5.asset_color`.execute(db);
    },
  },
  '0003-collections': {
    async up(db: Kysely<any>) {
      // personal collections in the footage section: references to footage and to photos you can see
      await sql`
        CREATE TABLE n5.collection (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          owner_id uuid NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
          name text NOT NULL,
          cover_asset_id uuid REFERENCES public.asset(id) ON DELETE SET NULL,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )`.execute(db);
      await sql`CREATE INDEX collection_owner_id_idx ON n5.collection (owner_id)`.execute(db);
      await sql`
        CREATE TABLE n5.collection_item (
          collection_id uuid NOT NULL REFERENCES n5.collection(id) ON DELETE CASCADE,
          asset_id uuid NOT NULL REFERENCES public.asset(id) ON DELETE CASCADE,
          added_at timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (collection_id, asset_id)
        )`.execute(db);
      await sql`CREATE INDEX collection_item_asset_id_idx ON n5.collection_item (asset_id)`.execute(db);
    },
    async down(db: Kysely<any>) {
      await sql`DROP TABLE IF EXISTS n5.collection_item`.execute(db);
      await sql`DROP TABLE IF EXISTS n5.collection`.execute(db);
    },
  },
  '0004-footage-organize': {
    async up(db: Kysely<any>) {
      // size + hash of the first and the last MiB: finds footage moved in the file explorer
      await sql`
        CREATE TABLE n5.asset_fingerprint (
          asset_id uuid PRIMARY KEY REFERENCES public.asset(id) ON DELETE CASCADE,
          size bigint NOT NULL,
          head_hash text NOT NULL,
          tail_hash text NOT NULL,
          computed_at timestamptz NOT NULL DEFAULT now()
        )`.execute(db);
      await sql`CREATE INDEX asset_fingerprint_match_idx ON n5.asset_fingerprint (size, head_hash, tail_hash)`.execute(
        db,
      );
      // every organizing step (and every footage linked back after a move); pending ones are finished at startup
      await sql`
        CREATE TABLE n5.footage_move (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          space_id uuid NOT NULL REFERENCES n5.space(id) ON DELETE CASCADE,
          user_id uuid REFERENCES public."user"(id) ON DELETE SET NULL,
          asset_id uuid REFERENCES public.asset(id) ON DELETE SET NULL,
          kind text NOT NULL,
          from_path text NOT NULL,
          to_path text NOT NULL,
          companions jsonb NOT NULL DEFAULT '[]',
          state text NOT NULL DEFAULT 'pending',
          error text,
          created_at timestamptz NOT NULL DEFAULT now(),
          finished_at timestamptz
        )`.execute(db);
      await sql`CREATE INDEX footage_move_pending_idx ON n5.footage_move (state) WHERE state = 'pending'`.execute(db);
      await sql`CREATE INDEX footage_move_space_idx ON n5.footage_move (space_id, created_at)`.execute(db);
      // a new file that could be one of several missing clips: you decide (storage page)
      await sql`
        CREATE TABLE n5.footage_conflict (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          space_id uuid NOT NULL REFERENCES n5.space(id) ON DELETE CASCADE,
          path text NOT NULL,
          candidate_ids uuid[] NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now(),
          resolved_at timestamptz,
          UNIQUE (space_id, path)
        )`.execute(db);
    },
    async down(db: Kysely<any>) {
      await sql`DROP TABLE IF EXISTS n5.footage_conflict`.execute(db);
      await sql`DROP TABLE IF EXISTS n5.footage_move`.execute(db);
      await sql`DROP TABLE IF EXISTS n5.asset_fingerprint`.execute(db);
    },
  },
  '0005-import-records': {
    async up(db: Kysely<any>) {
      // files you imported from a memory card, as the card shows them (name, size, modified time in ms), so the
      // next import of the same card only offers what is new, even after you moved, renamed or deleted them here
      await sql`
        CREATE TABLE n5.import_record (
          user_id uuid NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
          name text NOT NULL,
          size bigint NOT NULL,
          modified_at bigint NOT NULL,
          imported_at timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (user_id, name, size, modified_at)
        )`.execute(db);
    },
    async down(db: Kysely<any>) {
      await sql`DROP TABLE IF EXISTS n5.import_record`.execute(db);
    },
  },
  // edit projects: folders under the projects root, and every file copied into one (what it is a copy of, its
  // checksum). A row is queued before it is copied, so an export interrupted by a restart picks up where it stopped.
  '0006-projects': {
    async up(db: Kysely<any>) {
      await sql`
        CREATE TABLE n5.project (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          folder text NOT NULL UNIQUE,
          created_by uuid REFERENCES public."user"(id) ON DELETE SET NULL,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now(),
          missing_since timestamptz
        )`.execute(db);
      await sql`
        CREATE TABLE n5.project_file (
          project_id uuid NOT NULL REFERENCES n5.project(id) ON DELETE CASCADE,
          path text NOT NULL,
          asset_id uuid REFERENCES public.asset(id) ON DELETE SET NULL,
          size bigint NOT NULL,
          checksum bytea,
          status text NOT NULL,
          error text,
          added_by uuid REFERENCES public."user"(id) ON DELETE SET NULL,
          created_at timestamptz NOT NULL DEFAULT now(),
          done_at timestamptz,
          PRIMARY KEY (project_id, path)
        )`.execute(db);
      await sql`CREATE INDEX project_file_status_idx ON n5.project_file (status, created_at)`.execute(db);
      await sql`CREATE INDEX project_file_asset_id_idx ON n5.project_file (asset_id)`.execute(db);
    },
    async down(db: Kysely<any>) {
      await sql`DROP TABLE IF EXISTS n5.project_file`.execute(db);
      await sql`DROP TABLE IF EXISTS n5.project`.execute(db);
    },
  },
  '0007-owner-color': {
    async up(db: Kysely<any>) {
      // the color restore setting belongs to whoever owns the clips: the internal user of a footage space, or a
      // person for the videos of their own photo library. space_color stays for older images to fall back on
      await sql`
        CREATE TABLE n5.owner_color (
          owner_id uuid NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
          profile text NOT NULL,
          enabled boolean NOT NULL,
          lut text,
          PRIMARY KEY (owner_id, profile)
        )`.execute(db);
      await sql`
        INSERT INTO n5.owner_color (owner_id, profile, enabled, lut)
        SELECT space.owner_user_id, setting.profile, setting.enabled, setting.lut
        FROM n5.space_color setting JOIN n5.space space ON space.id = setting.space_id
        ON CONFLICT DO NOTHING`.execute(db);
      // the members start their own photo library with the setting of their footage
      await sql`
        INSERT INTO n5.owner_color (owner_id, profile, enabled, lut)
        SELECT member.user_id, setting.profile, setting.enabled, setting.lut
        FROM n5.space_color setting JOIN n5.space_member member ON member.space_id = setting.space_id
        ON CONFLICT DO NOTHING`.execute(db);
    },
    async down(db: Kysely<any>) {
      await sql`DROP TABLE IF EXISTS n5.owner_color`.execute(db);
    },
  },
  '0008-migration-map': {
    async up(db: Kysely<any>) {
      // moving the footage into the photo library: one row per clip, so it can go on after a stop and be undone
      await sql`
        CREATE TABLE n5.migration_map (
          footage_asset_id uuid PRIMARY KEY,
          user_id uuid NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
          footage_path text NOT NULL,
          file_name text NOT NULL,
          size bigint NOT NULL,
          checksum bytea NOT NULL,
          status text NOT NULL,
          library_asset_id uuid REFERENCES public.asset(id) ON DELETE SET NULL,
          library_name text,
          renamed_from text,
          error text,
          planned_at timestamptz NOT NULL DEFAULT now(),
          done_at timestamptz
        )`.execute(db);
      await sql`CREATE INDEX migration_map_status_idx ON n5.migration_map (status)`.execute(db);
      // the albums made from the collections
      await sql`
        CREATE TABLE n5.migration_album (
          collection_id uuid PRIMARY KEY,
          album_id uuid REFERENCES public.album(id) ON DELETE SET NULL,
          created_at timestamptz NOT NULL DEFAULT now()
        )`.execute(db);
    },
    async down(db: Kysely<any>) {
      await sql`DROP TABLE IF EXISTS n5.migration_album`.execute(db);
      await sql`DROP TABLE IF EXISTS n5.migration_map`.execute(db);
    },
  },
  // the moves logged so far kept their companions as one JSON string (the parameter was encoded twice): made the
  // arrays they stand for, which recovering and purging a move read
  '0009-move-companions-array': {
    async up(db: Kysely<any>) {
      await sql`
        UPDATE n5.footage_move SET companions = (companions #>> '{}')::jsonb
        WHERE jsonb_typeof(companions) = 'string'`.execute(db);
    },
    // (nothing to undo: the arrays are what was meant all along)
    async down() {},
  },
  '0010-viewer-accounts': {
    async up(db: Kysely<any>) {
      await sql`
        CREATE TABLE n5.viewer_account (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          owner_id uuid NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
          name text NOT NULL,
          login text NOT NULL UNIQUE CHECK (login = lower(login)),
          password_hash text NOT NULL,
          revision integer NOT NULL DEFAULT 1,
          enabled boolean NOT NULL DEFAULT false,
          flags jsonb NOT NULL,
          auto boolean NOT NULL DEFAULT false,
          albums uuid[] NOT NULL DEFAULT '{}',
          included uuid[] NOT NULL DEFAULT '{}',
          included_versions uuid[] NOT NULL DEFAULT '{}',
          excluded uuid[] NOT NULL DEFAULT '{}',
          CHECK (NOT (flags->>'downloadArchive')::boolean OR (flags->>'downloadOriginal')::boolean)
        )`.execute(db);
      await sql`CREATE INDEX viewer_account_owner_idx ON n5.viewer_account(owner_id)`.execute(db);
      await sql`
        CREATE TABLE n5.viewer_approval (
          account_id uuid NOT NULL REFERENCES n5.viewer_account(id) ON DELETE CASCADE,
          asset_id uuid NOT NULL REFERENCES public.asset(id) ON DELETE CASCADE,
          album_id uuid NOT NULL REFERENCES public.album(id) ON DELETE CASCADE,
          membership uuid NOT NULL,
          version uuid NOT NULL,
          PRIMARY KEY (account_id, asset_id, album_id)
        )`.execute(db);
      await sql`CREATE INDEX viewer_approval_album_idx ON n5.viewer_approval(album_id)`.execute(db);
      await sql`CREATE INDEX viewer_approval_asset_idx ON n5.viewer_approval(asset_id)`.execute(db);
      await sql`
        CREATE TABLE n5.viewer_session (
          token_hash text PRIMARY KEY,
          account_id uuid NOT NULL REFERENCES n5.viewer_account(id) ON DELETE CASCADE,
          expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days'
        )`.execute(db);
      await sql`CREATE INDEX viewer_session_account_idx ON n5.viewer_session(account_id)`.execute(db);
      await sql`CREATE INDEX viewer_session_expiry_idx ON n5.viewer_session(expires_at)`.execute(db);
    },
    async down(db: Kysely<any>) {
      await sql`DROP TABLE IF EXISTS n5.viewer_session`.execute(db);
      await sql`DROP TABLE IF EXISTS n5.viewer_approval`.execute(db);
      await sql`DROP TABLE IF EXISTS n5.viewer_account`.execute(db);
    },
  },
  '0011-viewer-filters': {
    async up(db: Kysely<any>) {
      await sql`
        ALTER TABLE n5.viewer_account ADD COLUMN filter jsonb NOT NULL
        DEFAULT '{"mode":"allow","match":"any","rules":[]}'::jsonb,
        ADD COLUMN denied_albums uuid[] NOT NULL DEFAULT '{}'
      `.execute(db);
      await sql`
        CREATE TABLE n5.viewer_filter_approval (
          account_id uuid NOT NULL REFERENCES n5.viewer_account(id) ON DELETE CASCADE,
          asset_id uuid NOT NULL REFERENCES public.asset(id) ON DELETE CASCADE,
          version uuid NOT NULL,
          exif_version uuid,
          PRIMARY KEY (account_id, asset_id)
        )
      `.execute(db);
      await sql`CREATE INDEX viewer_filter_asset_idx ON n5.viewer_filter_approval(asset_id)`.execute(db);
    },
    async down(db: Kysely<any>) {
      await sql`UPDATE n5.viewer_account SET enabled=false, revision=revision+1 WHERE filter->'rules' <> '[]'::jsonb`.execute(
        db,
      );
      await sql`DELETE FROM n5.viewer_session WHERE account_id IN (SELECT id FROM n5.viewer_account WHERE NOT enabled)`.execute(
        db,
      );
      await sql`DROP TABLE n5.viewer_filter_approval`.execute(db);
      await sql`ALTER TABLE n5.viewer_account DROP COLUMN filter, DROP COLUMN denied_albums`.execute(db);
    },
  },
};
