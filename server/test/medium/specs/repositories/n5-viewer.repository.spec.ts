import { Kysely } from 'kysely';
import { randomUUID } from 'node:crypto';
import { AssetFileType, AssetType, AssetVisibility } from 'src/enum.js';
import { Draft, N5ViewerRepository } from 'src/n5/viewer/viewer.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { DB } from 'src/schema/index.js';
import { BaseService } from 'src/services/base.service.js';
import { newMediumService } from 'test/medium.factory.js';
import { getKyselyDB } from 'test/utils.js';

let db: Kysely<DB>;
const options = { mode: 'visible' as const, offset: 0, limit: 100, approve: false };

beforeAll(async () => {
  db = await getKyselyDB();
});

afterAll(async () => {
  await db.destroy();
});

async function setup() {
  const { ctx } = newMediumService(BaseService, { database: db, real: [], mock: [LoggingRepository] });
  const repository = new N5ViewerRepository(db);
  const { user: owner } = await ctx.newUser({ isAdmin: true });
  const { user: other } = await ctx.newUser();
  const ownerId = owner.id;
  // an asset as the library holds it once its file has been read (`ctx.newAsset` alone: one that was only just added)
  const newAsset = async (dto: Parameters<typeof ctx.newAsset>[0]) => {
    const made = await ctx.newAsset(dto);
    await ctx.newJobStatus({ assetId: made.asset.id });
    return made;
  };
  const { asset: photo } = await newAsset({ ownerId });
  const { asset: manual } = await newAsset({ ownerId });
  const { asset: denied } = await newAsset({ ownerId });
  const { asset: foreign } = await newAsset({ ownerId: other.id });
  const { asset: motion } = await newAsset({ ownerId, type: AssetType.Video });
  await newAsset({ ownerId, livePhotoVideoId: motion.id });
  const { album: first } = await ctx.newAlbum({ ownerId }, [photo.id, denied.id, foreign.id, motion.id]);
  const { album: second } = await ctx.newAlbum({ ownerId }, [photo.id, denied.id]);
  const { album: external } = await ctx.newAlbum({ ownerId: other.id }, [foreign.id]);
  const draft: Draft = {
    name: 'Viewer',
    filter: { mode: 'allow', match: 'any', rules: [] },
    login: randomUUID(),
    enabled: true,
    flags: { downloadOriginal: false, downloadArchive: false, showCity: false, useScreensaver: true },
    albums: [first.id, second.id],
    include: [manual.id],
    exclude: [denied.id],
    auto: false,
  };
  const preview = (policy: Draft, approve = false) => repository.preview(ownerId, policy, { ...options, approve });
  const save = async (policy: Draft, approve = false, passwordHash?: string) => {
    const { digest } = await preview(policy, approve);
    return repository.save(ownerId, policy, { approve, digest, passwordHash: policy.id ? passwordHash : randomUUID() });
  };
  const profile = await save(draft);
  assert.isDefined(profile);
  return {
    ctx,
    newAsset,
    ownerId,
    repository,
    preview,
    save,
    profile,
    first,
    second,
    external,
    photo,
    manual,
    denied,
    foreign,
    motion,
  };
}

describe(N5ViewerRepository.name, () => {
  it('excludes iPhone shots and screenshots independently across every source and rechecks cached lists', async () => {
    const { ctx, newAsset, ownerId, repository, save, profile, photo, manual, denied, foreign, motion } = await setup();
    await ctx.newExif({ assetId: photo.id, make: 'Apple', model: 'iPhone 15 Pro' });
    await db.updateTable('asset').set({ originalFileName: 'Screenshot_01.jpg' }).where('id', '=', manual.id).execute();
    const { asset: video } = await newAsset({ ownerId, type: AssetType.Video });
    await ctx.newExif({ assetId: video.id, model: 'iPhone 12' });
    const filter: Draft['filter'] = {
      mode: 'deny',
      match: 'any',
      rules: [
        { field: 'kind', value: 'iphone' },
        { field: 'kind', value: 'screenshot' },
      ],
    };
    const policy = { ...profile, filter, albums: [], include: [] };
    const blocked = await repository.preview(ownerId, policy, { ...options, mode: 'blocked' });
    expect(blocked.blocked).toBe(3);
    expect(blocked.items.map((item) => item.id).toSorted()).toEqual([photo.id, manual.id, denied.id].toSorted());
    const saved = await save(policy);
    assert.isDefined(saved);
    const page = await repository.items(saved, 0, 100);
    expect(page.items.map((item) => item.id)).toContain(video.id);
    expect(page.albums).toEqual([]);
    expect(await repository.files(saved, [photo.id, manual.id, denied.id, foreign.id, motion.id])).toEqual([]);
    expect(await repository.items(saved, 0, 100, page.stamp)).toMatchObject({ unchanged: true, items: [] });
    await db.updateTable('asset').set({ visibility: AssetVisibility.Locked }).where('id', '=', video.id).execute();
    const next = await repository.items(saved, 0, 100, page.stamp);
    expect(next.unchanged).toBe(false);
    expect(next.items.map((item) => item.id)).not.toContain(video.id);
    expect(await repository.files(saved, [video.id])).toEqual([]);
  });

  it('combines rule matches with album and individual grants, and keeps later matches pending', async () => {
    const { ctx, newAsset, ownerId, repository, save, preview, profile, manual, photo, denied } = await setup();
    const filter: Draft['filter'] = {
      mode: 'allow',
      match: 'all',
      rules: [
        { field: 'model', value: 'x-t' },
        { field: 'city', value: 'bay' },
      ],
    };
    const { asset: match } = await newAsset({ ownerId });
    const { asset: partial } = await newAsset({ ownerId });
    await ctx.newExif({ assetId: match.id, model: 'X-T5', city: 'Bay' });
    await ctx.newExif({ assetId: partial.id, model: 'X-T5', city: 'Hill' });
    const saved = await save({ ...profile, filter });
    assert.isDefined(saved);
    const page = await repository.items(saved, 0, 100);
    expect(page.items.map((a) => a.id).toSorted()).toEqual([match.id, manual.id, photo.id].toSorted());
    await db.updateTable('asset_exif').set({ city: 'Bay' }).where('assetId', '=', partial.id).execute();
    const review = await preview(saved);
    expect(review.pending).toBe(1);
    expect(await repository.files(saved, [partial.id, denied.id])).toEqual([]);
    const approved = await save(saved, true);
    assert.isDefined(approved);
    expect(await repository.files(approved, [partial.id])).toHaveLength(1);
    await db.updateTable('asset_exif').set({ model: 'Other' }).where('assetId', '=', partial.id).execute();
    expect(await repository.files(approved, [partial.id])).toEqual([]);
  });

  it('keeps a newly added asset out of every rule-based grant until its metadata has been read', async () => {
    const { ctx, newAsset, ownerId, repository, save, preview, profile } = await setup();
    const open = { ...profile, albums: [], include: [], exclude: [], auto: true };
    const deny = await save({
      ...open,
      filter: { mode: 'deny', match: 'any', rules: [{ field: 'kind', value: 'iphone' }] },
    });
    assert.isDefined(deny);
    // (no camera is known of it yet: the rule cannot tell that it is to be kept back)
    const { asset: added } = await ctx.newAsset({ ownerId });
    expect(await repository.files(deny, [added.id])).toEqual([]);
    const listed = await repository.items(deny, 0, 100);
    expect(listed.items.map((item) => item.id)).not.toContain(added.id);
    const reviewed = await preview(deny);
    expect(reviewed.items.map((item) => item.id)).not.toContain(added.id);
    await ctx.newExif({ assetId: added.id, make: 'Apple', model: 'iPhone 12' });
    await ctx.newJobStatus({ assetId: added.id });
    expect(await repository.files(deny, [added.id])).toEqual([]);
    const { asset: camera } = await newAsset({ ownerId });
    await ctx.newExif({ assetId: camera.id, make: 'Sample', model: 'SC-1' });
    expect(await repository.files(deny, [camera.id])).toHaveLength(1);

    // (nor is "has no location" known of it before then)
    const allow = await save({
      ...deny,
      filter: { mode: 'allow', match: 'any', rules: [{ field: 'kind', value: 'noLocation' }] },
    });
    assert.isDefined(allow);
    const { asset: later } = await ctx.newAsset({ ownerId });
    expect(await repository.files(allow, [later.id])).toEqual([]);
    await ctx.newExif({ assetId: later.id, latitude: 10, longitude: 20 });
    await ctx.newJobStatus({ assetId: later.id });
    expect(await repository.files(allow, [later.id])).toEqual([]);
    expect(await repository.files(allow, [camera.id])).toHaveLength(1);
  });

  it('names the edited rendition of an asset that has been edited', async () => {
    const { ctx, repository, profile, save, photo } = await setup();
    const open = await save({ ...profile, auto: true });
    assert.isDefined(open);
    await ctx.newAssetFile({ assetId: photo.id, type: AssetFileType.FullSize, path: 'full.jpg' });
    await ctx.newAssetFile({ assetId: photo.id, type: AssetFileType.FullSize, path: 'edited.jpg', isEdited: true });
    expect(await repository.files(open, [photo.id])).toMatchObject([{ edited: false, rendition: null }]);
    await db.updateTable('asset').set({ isEdited: true }).where('id', '=', photo.id).execute();
    expect(await repository.files(open, [photo.id])).toMatchObject([
      { edited: true, rendition: 'edited.jpg', original: photo.originalPath },
    ]);
    await db.deleteFrom('asset_file').where('assetId', '=', photo.id).where('isEdited', '=', true).execute();
    expect(await repository.files(open, [photo.id])).toMatchObject([{ edited: true, rendition: null }]);
  });

  it('never interprets a blocked album as an allowed album when changing modes', async () => {
    const { repository, save, profile, first, photo, manual } = await setup();
    const saved = await save({
      ...profile,
      albums: [first.id],
      include: [],
      auto: true,
      filter: { mode: 'deny', match: 'any', rules: [{ field: 'kind', value: 'screenshot' }] },
    });
    assert.isDefined(saved);
    expect(await repository.files(saved, [photo.id])).toEqual([]);
    expect(await repository.files(saved, [manual.id])).toHaveLength(1);
    const positive = await save({ ...saved, filter: { mode: 'allow', match: 'any', rules: [] }, auto: false });
    assert.isDefined(positive);
    expect(await repository.files(positive, [manual.id])).toEqual([]);
    expect(await repository.files(positive, [photo.id])).toHaveLength(1);
  });

  it('applies exclusions to all grants and never expands foreign albums, items or paired motion', async () => {
    const { repository, ownerId, profile, save, photo, manual, denied, foreign, motion, external } = await setup();
    expect(await repository.list(ownerId)).toEqual([profile]);
    expect(await repository.albums(ownerId)).toHaveLength(2);
    expect(await save({ ...profile, include: [foreign.id] })).toBeUndefined();
    expect(await save({ ...profile, albums: [external.id] })).toBeUndefined();
    const page = await repository.items(profile, 0, 100);
    expect(page.items.map((item) => item.id).toSorted()).toEqual([photo.id, manual.id].toSorted());
    expect(page.items.find((item) => item.id === photo.id)?.albums).toHaveLength(2);
    expect(await repository.files(profile, [denied.id, foreign.id, motion.id])).toEqual([]);
    expect(await repository.files(profile, [photo.id])).toMatchObject([
      { id: photo.id, thumb: null, preview: null, encoded: null },
    ]);
    const empty = await save({ ...profile, albums: [], include: [] });
    assert.isDefined(empty);
    expect(await repository.items(empty, 0, 100)).toMatchObject({ items: [], albums: [] });
    expect(await repository.files(profile, [photo.id])).toEqual([]);
  });

  it('requires the current preview and a fresh approval after removal and re-addition', async () => {
    const { ctx, ownerId, repository, preview, save, profile, first } = await setup();
    const { asset } = await ctx.newAsset({ ownerId });
    const { digest } = await preview(profile, true);
    const membership = { albumId: first.id, assetId: asset.id };
    await ctx.newAlbumAsset(membership);
    expect(await repository.save(ownerId, profile, { digest, approve: true })).toBeUndefined();
    expect(await preview(profile)).toMatchObject({ pending: 1, total: 2 });
    expect(await repository.files(profile, [asset.id])).toEqual([]);
    const approved = await save(profile, true);
    assert.isDefined(approved);
    expect(await repository.files(approved, [asset.id])).toHaveLength(1);
    await db.deleteFrom('album_asset').where('albumId', '=', first.id).where('assetId', '=', asset.id).execute();
    await ctx.newAlbumAsset(membership);
    expect(await repository.files(approved, [asset.id])).toEqual([]);
    const automatic = await save({ ...approved, auto: true });
    assert.isDefined(automatic);
    expect(await repository.files(automatic, [asset.id])).toHaveLength(1);
    const back = await save({ ...automatic, auto: false });
    assert.isDefined(back);
    expect(await repository.files(back, [asset.id])).toHaveLength(1);
  });

  it('uses derivatives only and drops individual and album approvals after assets are hidden', async () => {
    const { ctx, repository, profile, photo, manual } = await setup();
    await ctx.newAssetFile({ assetId: photo.id, type: AssetFileType.Thumbnail, path: 'thumb.jpg' });
    await ctx.newAssetFile({ assetId: photo.id, type: AssetFileType.Preview, path: photo.originalPath });
    expect(await repository.files(profile, [photo.id])).toMatchObject([{ thumb: 'thumb.jpg', preview: null }]);
    const ids = [manual.id, photo.id];
    for (const visibility of [AssetVisibility.Locked, AssetVisibility.Timeline]) {
      await db.updateTable('asset').set({ visibility }).where('id', 'in', ids).execute();
      expect(await repository.files(profile, ids)).toEqual([]);
    }
  });

  it('does not restore stale single approvals or let deleted sources block account deactivation', async () => {
    const { repository, profile, manual, first, second, save, preview, ownerId } = await setup();
    for (const visibility of [AssetVisibility.Archive, AssetVisibility.Timeline]) {
      await db.updateTable('asset').set({ visibility }).where('id', '=', manual.id).execute();
    }
    await db.updateTable('album').set({ deletedAt: new Date() }).where('id', '=', first.id).execute();
    expect(await repository.list(ownerId)).toMatchObject([{ albums: [second.id], include: [] }]);
    const edited = await save({ ...profile, name: 'Guest' });
    assert.isDefined(edited);
    expect(edited.albums).toEqual([second.id]);
    expect(await repository.files(edited, [manual.id])).toEqual([]);
    const proposal = { ...edited, enabled: false };
    const { digest } = await preview(proposal);
    await db.updateTable('album').set({ deletedAt: new Date() }).where('id', '=', second.id).execute();
    const paused = await repository.save(ownerId, proposal, { approve: false, digest });
    expect(paused?.enabled).toBe(false);
    expect(await repository.credentials(profile.login)).toBeUndefined();
  });

  it('rejects stale login, expires sessions on password change and denies a paused account', async () => {
    const { repository, profile, save } = await setup();
    const token = randomUUID();
    expect(await repository.startSession(profile.id, profile.revision, token)).toBe(true);
    expect(await repository.session(token)).toEqual({
      id: profile.id,
      filter: profile.filter,
      name: profile.name,
      revision: profile.revision,
      flags: profile.flags,
    });
    const next = await save(profile, false, randomUUID());
    assert.isDefined(next);
    expect(await repository.session(token)).toBeUndefined();
    expect(await repository.startSession(profile.id, profile.revision, token)).toBe(false);
    expect(await repository.startSession(next.id, next.revision, token)).toBe(true);
    const disabled = await save({ ...next, enabled: false });
    assert.isDefined(disabled);
    expect(await repository.session(token)).toBeUndefined();
    expect(await repository.credentials(profile.login)).toBeUndefined();
    expect(await repository.items(disabled, 0, 100)).toMatchObject({ albums: [], items: [] });
  });
});
