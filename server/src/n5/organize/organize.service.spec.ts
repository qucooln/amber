// the fake repository keeps the async signatures of the real one
/* eslint-disable @typescript-eslint/require-await */
import { chmod, link, mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { JobName } from 'src/enum.js';
import { fingerprintFile } from 'src/n5/organize/fingerprint.js';
import { N5FootageLock } from 'src/n5/organize/footage-lock.js';
import { pathExists } from 'src/n5/organize/organize-fs.js';
import { RECYCLE_FOLDER, UPLOAD_STAGING } from 'src/n5/organize/organize-paths.js';
import { MoveEntry, N5OrganizeRepository, PathUpdate } from 'src/n5/organize/organize.repository.js';
import { N5OrganizeService } from 'src/n5/organize/organize.service.js';
import { N5SpaceRepository } from 'src/n5/space.repository.js';
import { JobRepository } from 'src/repositories/job.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { authStub } from 'test/fixtures/auth.stub.js';

const OWNER = 'space-internal-user';

type Row = { id: string; ownerId: string; originalPath: string; deletedAt: Date | null; isOffline: boolean };
const LIBRARY = 'library-1';
type Move = MoveEntry & { state: string; error?: string };

// the database, in memory; a transaction is undone when its work throws
class FakeRepository {
  assets = new Map<string, Row>();
  moves = new Map<string, Move>();
  fingerprints = new Map<string, { size: number; head: string; tail: string }>();
  conflicts: { spaceId: string; path: string; candidateIds: string[] }[] = [];
  failUpdates = false;
  private nextMove = 1;

  async transaction<T>(work: (trx: unknown) => Promise<T>) {
    const assets = new Map([...this.assets].map(([id, row]) => [id, { ...row }]));
    const moves = new Map([...this.moves].map(([id, move]) => [id, { ...move }]));
    try {
      return await work('trx');
    } catch (error) {
      this.assets = assets;
      this.moves = moves;
      throw error;
    }
  }
  async spaceForLibrary(libraryId: string) {
    return libraryId === 'library-1' ? { id: 'space-1', ownerUserId: OWNER, folders: [] } : undefined;
  }
  async spaceOwnerIds() {
    return new Set([OWNER]);
  }
  async footageAssets(ownerUserId: string, ids: string[]) {
    return ids
      .map((id) => this.assets.get(id))
      .filter((row): row is Row => !!row && row.ownerId === ownerUserId && !row.deletedAt)
      .map((row) => ({ ...row, originalFileName: path.basename(row.originalPath) }));
  }
  async assetsUnder(ownerUserId: string, folder: string) {
    return this.assets
      .values()
      .filter((row) => row.ownerId === ownerUserId && row.originalPath.startsWith(`${folder}/`))
      .toArray();
  }
  async assetPath(id: string) {
    return this.assets.get(id);
  }
  async libraryAssets(ownerUserId: string) {
    return this.assets
      .values()
      .filter((row) => row.ownerId === ownerUserId)
      .toArray();
  }
  async updatePaths(
    _trx: unknown,
    updates: PathUpdate[],
    { trash = false, untrash = false }: { trash?: boolean; untrash?: boolean } = {},
  ) {
    if (this.failUpdates) {
      throw new Error('database is down');
    }
    for (const { id, originalPath } of updates) {
      Object.assign(
        this.assets.get(id)!,
        { originalPath },
        trash ? { deletedAt: new Date() } : {},
        untrash ? { deletedAt: null } : {},
      );
    }
  }
  async deletedEntries(spaceId: string, ids?: string[]) {
    return this.moves
      .values()
      .filter(
        (move) => ['delete', 'delete-folder'].includes(move.kind) && move.state === 'done' && move.spaceId === spaceId,
      )
      .filter((move) => !ids || ids.includes(move.id))
      .map((move) => ({ ...move, createdAt: new Date('2015-11-18T12:00:00Z') }))
      .toArray();
  }
  async summaryUnder(ownerUserId: string, folder: string) {
    const rows = this.assets
      .values()
      .filter((row) => row.ownerId === ownerUserId && row.originalPath.startsWith(`${folder}/`))
      .toArray();
    return { count: rows.length, size: rows.length * 10, firstId: rows[0]?.id ?? null };
  }
  spacesForPurge: { id: string; ownerUserId: string; libraryId: string | null; folders: string[] }[] = [];
  async allSpaces() {
    return this.spacesForPurge;
  }
  async relink(_trx: unknown, id: string, originalPath: string) {
    Object.assign(this.assets.get(id)!, { originalPath, isOffline: false, deletedAt: null });
  }
  async saveFingerprint(assetId: string, fingerprint: { size: number; head: string; tail: string }) {
    this.fingerprints.set(assetId, fingerprint);
  }
  async withoutFingerprint() {
    return this.assets
      .values()
      .filter((row) => !this.fingerprints.has(row.id) && !row.deletedAt)
      .toArray();
  }
  async matchingFingerprints(_owner: string, { size, head, tail }: { size: number; head: string; tail: string }) {
    return this.fingerprints
      .entries()
      .filter(([, f]) => f.size === size && f.head === head && f.tail === tail)
      .map(([id]) => id)
      .toArray();
  }
  async startMove(entry: Omit<MoveEntry, 'id' | 'ownerUserId' | 'libraryId'>) {
    const id = `move-${this.nextMove++}`;
    this.moves.set(id, { ...entry, id, ownerUserId: OWNER, libraryId: 'library-1', state: 'pending' });
    return id;
  }
  async finishMove(id: string, state: string, error?: string) {
    Object.assign(this.moves.get(id)!, { state, error });
  }
  async pendingMoves() {
    return this.moves
      .values()
      .filter((move) => move.state === 'pending')
      .toArray();
  }
  async recordConflict(spaceId: string, newPath: string, candidateIds: string[]) {
    this.conflicts.push({ spaceId, path: newPath, candidateIds });
  }
}

describe(N5OrganizeService.name, () => {
  let sut: N5OrganizeService;
  let repository: FakeRepository;
  let exclusive: ReturnType<typeof vi.fn>;
  let jobs: { queueAll: ReturnType<typeof vi.fn> };
  let base: string;
  let root: string;
  let otherRoot: string;
  const at = (...parts: string[]) => path.join(root, ...parts);
  const auth = authStub.user1;

  const addClip = async (id: string, relative: string, content = `clip ${id}`) => {
    await mkdir(path.dirname(at(relative)), { recursive: true });
    await writeFile(at(relative), content);
    repository.assets.set(id, { id, ownerId: OWNER, originalPath: at(relative), deletedAt: null, isOffline: false });
  };

  beforeEach(async () => {
    base = await mkdtemp(path.join(tmpdir(), 'n5-organize-service-'));
    root = path.join(base, 'video');
    otherRoot = path.join(base, 'drone');
    await mkdir(root);
    await mkdir(otherRoot);
    await mkdir(at('青岚'));
    await mkdir(at('精选'));
    repository = new FakeRepository();
    const spaces = {
      getForMember: vi.fn().mockResolvedValue({
        id: 'space-1',
        name: '素材',
        ownerUserId: OWNER,
        libraryId: 'library-1',
        folders: [
          { id: 'f1', path: root, label: 'video' },
          { id: 'f2', path: otherRoot, label: 'drone' },
        ],
      }),
    };
    exclusive = vi.fn((_id: string, work: () => unknown) => work());
    const lock = {
      exclusive,
      whileScanning: (_id: string, work: () => unknown) => work(),
    };
    jobs = { queueAll: vi.fn().mockResolvedValue(undefined) };
    sut = new N5OrganizeService(
      repository as unknown as N5OrganizeRepository,
      spaces as unknown as N5SpaceRepository,
      lock as unknown as N5FootageLock,
      jobs as unknown as JobRepository,
      { setContext: vi.fn(), log: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as LoggingRepository,
    );
  });

  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('serializes footage comparisons with moves and relinking, and leaves ordinary libraries alone', async () => {
    const scan = vi.fn().mockResolvedValue('scanned');

    await expect(sut.whileDiffing('ordinary', scan)).resolves.toBe('scanned');
    expect(exclusive).not.toHaveBeenCalled();

    await expect(sut.whileDiffing(LIBRARY, scan)).resolves.toBe('scanned');
    expect(exclusive).toHaveBeenCalledWith(LIBRARY, scan);
    expect(scan).toHaveBeenCalledTimes(2);
  });

  describe('moving clips', () => {
    it('moves a clip with its companions, keeping its id, and logs it', async () => {
      await addClip('clip', '青岚/DJI_0001.MP4');
      await writeFile(at('青岚', 'DJI_0001.LRF'), 'proxy');

      const { results } = await sut.move(auth, 'space-1', { assetIds: ['clip'], folders: [], target: at('精选') });

      expect(results).toEqual([
        { kind: 'file', id: 'clip', path: at('青岚/DJI_0001.MP4'), to: at('精选/DJI_0001.MP4'), ok: true },
      ]);
      expect(repository.assets.get('clip')!.originalPath).toBe(at('精选/DJI_0001.MP4'));
      expect(await readFile(at('精选', 'DJI_0001.LRF'), 'utf8')).toBe('proxy');
      expect(await pathExists(at('青岚', 'DJI_0001.MP4'))).toBe(false);
      expect(await pathExists(at('青岚', 'DJI_0001.LRF'))).toBe(false);
      expect(repository.moves.values().toArray()).toMatchObject([{ kind: 'file', state: 'done', assetId: 'clip' }]);
    });

    it('never replaces a file, and leaves everything as it was', async () => {
      await addClip('clip', '青岚/DJI_0001.MP4');
      await writeFile(at('精选', 'DJI_0001.MP4'), 'another clip');

      const { results } = await sut.move(auth, 'space-1', { assetIds: ['clip'], folders: [], target: at('精选') });

      expect(results[0]).toMatchObject({ ok: false, error: 'exists' });
      expect(await readFile(at('精选', 'DJI_0001.MP4'), 'utf8')).toBe('another clip');
      expect(await readFile(at('青岚', 'DJI_0001.MP4'), 'utf8')).toBe('clip clip');
      expect(repository.assets.get('clip')!.originalPath).toBe(at('青岚/DJI_0001.MP4'));
      expect(repository.moves.values().toArray()).toMatchObject([{ state: 'failed' }]);
    });

    it('moves several clips each on its own: one that cannot move does not stop the others', async () => {
      await addClip('a', '青岚/a.MP4');
      await addClip('b', '青岚/b.MP4');
      await addClip('c', '青岚/c.MP4');
      await writeFile(at('精选', 'b.MP4'), 'taken');

      const { results } = await sut.move(auth, 'space-1', {
        assetIds: ['a', 'b', 'c', 'gone'],
        folders: [],
        target: at('精选'),
      });

      expect(results.map(({ ok, error }) => (ok ? 'ok' : error))).toEqual(['ok', 'exists', 'ok', 'source-missing']);
      expect(repository.assets.get('a')!.originalPath).toBe(at('精选/a.MP4'));
      expect(repository.assets.get('b')!.originalPath).toBe(at('青岚/b.MP4'));
      expect(repository.assets.get('c')!.originalPath).toBe(at('精选/c.MP4'));
    });

    it('stays inside the footage folder it started in', async () => {
      await addClip('clip', '青岚/a.MP4');

      const outside = await sut.move(auth, 'space-1', { assetIds: ['clip'], folders: [], target: base });
      const otherFolder = await sut.move(auth, 'space-1', { assetIds: ['clip'], folders: [], target: otherRoot });
      const sneaky = await sut.move(auth, 'space-1', { assetIds: ['clip'], folders: [], target: `${root}/../drone` });

      expect(outside.results[0].error).toBe('not-in-space');
      expect(otherFolder.results[0].error).toBe('cross-folder');
      expect(sneaky.results[0].error).toBe('not-in-space');
      expect(await pathExists(at('青岚', 'a.MP4'))).toBe(true);
    });

    it('needs the target folder to exist', async () => {
      await addClip('clip', '青岚/a.MP4');

      const { results } = await sut.move(auth, 'space-1', { assetIds: ['clip'], folders: [], target: at('没有') });

      expect(results[0].error).toBe('target-missing');
    });

    it('puts everything back when the database update fails', async () => {
      await addClip('clip', '青岚/DJI_0001.MP4');
      await writeFile(at('青岚', 'DJI_0001.LRF'), 'proxy');
      repository.failUpdates = true;

      const { results } = await sut.move(auth, 'space-1', { assetIds: ['clip'], folders: [], target: at('精选') });

      expect(results[0]).toMatchObject({ ok: false, error: 'failed' });
      expect(await pathExists(at('青岚', 'DJI_0001.MP4'))).toBe(true);
      expect(await pathExists(at('青岚', 'DJI_0001.LRF'))).toBe(true);
      expect(await pathExists(at('精选', 'DJI_0001.MP4'))).toBe(false);
      expect(await pathExists(at('精选', 'DJI_0001.LRF'))).toBe(false);
      expect(repository.assets.get('clip')!.originalPath).toBe(at('青岚/DJI_0001.MP4'));
      expect(repository.moves.values().toArray()).toMatchObject([{ state: 'failed' }]);
    });
  });

  describe('renaming', () => {
    it('renames a clip and its companions, keeping the extension', async () => {
      await addClip('clip', '青岚/DJI_0001.MP4');
      await writeFile(at('青岚', 'DJI_0001.SRT'), 'subtitles');

      const result = await sut.rename(auth, 'space-1', { assetId: 'clip', name: '日落' });

      expect(result).toMatchObject({ ok: true, to: at('青岚/日落.MP4') });
      expect(repository.assets.get('clip')!.originalPath).toBe(at('青岚/日落.MP4'));
      expect(await readFile(at('青岚', '日落.SRT'), 'utf8')).toBe('subtitles');
    });

    it('refuses names that would leave the folder or hide the file', async () => {
      await addClip('clip', '青岚/a.MP4');

      for (const name of ['../a', '.hidden', '']) {
        expect(await sut.rename(auth, 'space-1', { assetId: 'clip', name })).toMatchObject({
          ok: false,
          error: 'invalid-name',
        });
      }
      expect(await pathExists(at('青岚', 'a.MP4'))).toBe(true);
    });

    it('renames a folder, and every clip under it follows', async () => {
      await addClip('a', '青岚/day1/a.MP4');
      await addClip('b', '青岚/b.MP4');

      const result = await sut.rename(auth, 'space-1', { folder: at('青岚'), name: '青岚&白屿' });

      expect(result).toMatchObject({ kind: 'folder', ok: true });
      expect(repository.assets.get('a')!.originalPath).toBe(at('青岚&白屿/day1/a.MP4'));
      expect(repository.assets.get('b')!.originalPath).toBe(at('青岚&白屿/b.MP4'));
      expect(await readFile(at('青岚&白屿', 'day1', 'a.MP4'), 'utf8')).toBe('clip a');
    });
  });

  describe('moving folders', () => {
    it('moves a whole folder', async () => {
      await addClip('a', '青岚/day1/a.MP4');

      const { results } = await sut.move(auth, 'space-1', {
        assetIds: [],
        folders: [at('青岚/day1')],
        target: at('精选'),
      });

      expect(results[0]).toMatchObject({ ok: true, to: at('精选/day1') });
      expect(repository.assets.get('a')!.originalPath).toBe(at('精选/day1/a.MP4'));
    });

    it('refuses to move a folder into itself, the footage folder itself, or onto a folder that is there', async () => {
      await mkdir(at('精选', '青岚'));

      const intoItself = await sut.move(auth, 'space-1', { assetIds: [], folders: [at('青岚')], target: at('青岚') });
      const theRoot = await sut.move(auth, 'space-1', { assetIds: [], folders: [root], target: at('精选') });
      const taken = await sut.move(auth, 'space-1', { assetIds: [], folders: [at('青岚')], target: at('精选') });

      expect(intoItself.results[0].error).toBe('into-itself');
      expect(theRoot.results[0].error).toBe('not-in-space');
      expect(taken.results[0].error).toBe('exists');
      expect(await pathExists(at('青岚'))).toBe(true);
    });
  });

  describe('folders', () => {
    it('makes a folder, but never over one that is there', async () => {
      expect(await sut.createFolder(auth, 'space-1', { parent: at('青岚'), name: 'day2' })).toMatchObject({ ok: true });
      expect(await pathExists(at('青岚', 'day2'))).toBe(true);
      expect(await sut.createFolder(auth, 'space-1', { parent: at('青岚'), name: 'day2' })).toMatchObject({
        error: 'exists',
      });
      expect(await sut.createFolder(auth, 'space-1', { parent: at('没有'), name: 'x' })).toMatchObject({
        error: 'target-missing',
      });
      expect(await sut.createFolder(auth, 'space-1', { parent: base, name: 'x' })).toMatchObject({
        error: 'not-in-space',
      });
      expect(await sut.createFolder(auth, 'space-1', { parent: at('青岚'), name: '@eaDir' })).toMatchObject({
        error: 'invalid-name',
      });
    });

    it('lists the real folders, empty ones too, without hidden and NAS system folders', async () => {
      await mkdir(at('青岚', 'day1'));
      await mkdir(at('.@#local'));
      await mkdir(at('@eaDir'));

      const { roots } = await sut.tree(auth, 'space-1');

      expect(roots[0]).toEqual({
        label: 'video',
        path: root,
        children: [
          { name: '精选', path: at('精选'), children: [] },
          { name: '青岚', path: at('青岚'), children: [{ name: 'day1', path: at('青岚/day1'), children: [] }] },
        ],
      });
    });
  });

  // the one recycle folder a delete made
  const recycled = async () => {
    const [day] = await readdir(at(RECYCLE_FOLDER));
    const [time] = await readdir(at(RECYCLE_FOLDER, day));
    return at(RECYCLE_FOLDER, day, time);
  };

  const pending = (overrides: Partial<Move> = {}) => {
    const move: Move = {
      id: 'move-9',
      spaceId: 'space-1',
      ownerUserId: OWNER,
      libraryId: 'library-1',
      assetId: 'clip',
      kind: 'file',
      fromPath: at('青岚/a.MP4'),
      toPath: at('精选/a.MP4'),
      companions: [],
      state: 'pending',
      ...overrides,
    };
    repository.moves.set(move.id, move);
    return move;
  };

  describe('unfinished moves', () => {
    it('undoes a move that stopped before the database update (two names, database has the old one)', async () => {
      await addClip('clip', '青岚/a.MP4');
      await link(at('青岚/a.MP4'), at('精选/a.MP4'));
      pending();

      await sut.recoverAll();

      expect(await pathExists(at('精选', 'a.MP4'))).toBe(false);
      expect(await pathExists(at('青岚', 'a.MP4'))).toBe(true);
      expect(repository.moves.get('move-9')!.state).toBe('failed');
    });

    it('finishes a move whose database update went through (two names, database has the new one)', async () => {
      await addClip('clip', '青岚/a.MP4');
      await link(at('青岚/a.MP4'), at('精选/a.MP4'));
      repository.assets.get('clip')!.originalPath = at('精选/a.MP4');
      pending();

      await sut.recoverAll();

      expect(await pathExists(at('青岚', 'a.MP4'))).toBe(false);
      expect(await pathExists(at('精选', 'a.MP4'))).toBe(true);
      expect(repository.moves.get('move-9')!.state).toBe('done');
    });

    it('catches the database up when only the new name is left', async () => {
      await addClip('clip', '精选/a.MP4');
      repository.assets.get('clip')!.originalPath = at('青岚/a.MP4');
      pending();

      await sut.recoverAll();

      expect(repository.assets.get('clip')!.originalPath).toBe(at('精选/a.MP4'));
      expect(repository.moves.get('move-9')!.state).toBe('done');
    });

    it('catches the database up for a folder that was moved on disk', async () => {
      await addClip('clip', '精选/青岚/a.MP4');
      repository.assets.get('clip')!.originalPath = at('青岚/a.MP4');
      pending({ kind: 'folder', assetId: null, fromPath: at('青岚'), toPath: at('精选/青岚') });
      await rm(at('青岚'), { recursive: true });

      await sut.recoverAll();

      expect(repository.assets.get('clip')!.originalPath).toBe(at('精选/青岚/a.MP4'));
    });
  });

  describe('deleting', () => {
    it('moves a clip and its companions into the recycle folder, and the clip into the trash', async () => {
      await addClip('clip', '青岚/DJI_0001.MP4');
      await writeFile(at('青岚', 'DJI_0001.LRF'), 'proxy');

      const { results } = await sut.remove(auth, 'space-1', { assetIds: ['clip'], folders: [] });

      const batch = await recycled();
      expect(results).toEqual([
        {
          kind: 'file',
          id: 'clip',
          path: at('青岚/DJI_0001.MP4'),
          to: path.join(batch, '青岚/DJI_0001.MP4'),
          ok: true,
        },
      ]);
      expect(await readFile(path.join(batch, '青岚', 'DJI_0001.LRF'), 'utf8')).toBe('proxy');
      expect(await pathExists(at('青岚', 'DJI_0001.MP4'))).toBe(false);
      expect(repository.assets.get('clip')).toMatchObject({ originalPath: path.join(batch, '青岚/DJI_0001.MP4') });
      expect(repository.assets.get('clip')!.deletedAt).toBeInstanceOf(Date);
      expect(repository.moves.values().toArray()).toMatchObject([{ kind: 'delete', state: 'done' }]);
    });

    it('deletes a whole folder, and every clip under it goes to the trash', async () => {
      await addClip('a', '青岚/day1/a.MP4');
      await addClip('b', '精选/b.MP4');

      const { results } = await sut.remove(auth, 'space-1', { assetIds: [], folders: [at('青岚')] });

      expect(results[0]).toMatchObject({ kind: 'folder', ok: true });
      expect(await pathExists(at('青岚'))).toBe(false);
      expect(repository.assets.get('a')!.originalPath).toBe(path.join(await recycled(), '青岚/day1/a.MP4'));
      expect(repository.assets.get('a')!.deletedAt).toBeInstanceOf(Date);
      expect(repository.assets.get('b')!.deletedAt).toBeNull();
    });

    it('never deletes the footage folder itself, or what is already in the recycle folder', async () => {
      await mkdir(at(RECYCLE_FOLDER, '2015-11-01'), { recursive: true });

      const { results } = await sut.remove(auth, 'space-1', {
        assetIds: ['gone'],
        folders: [root, at(RECYCLE_FOLDER, '2015-11-01'), base],
      });

      expect(results.map(({ error }) => error)).toEqual([
        'not-in-space',
        'not-in-space',
        'not-in-space',
        'source-missing',
      ]);
      expect(await pathExists(at(RECYCLE_FOLDER, '2015-11-01'))).toBe(true);
    });

    it('puts the clip back when the database update fails', async () => {
      await addClip('clip', '青岚/a.MP4');
      repository.failUpdates = true;

      const { results } = await sut.remove(auth, 'space-1', { assetIds: ['clip'], folders: [] });

      expect(results[0]).toMatchObject({ ok: false, error: 'failed' });
      expect(await readFile(at('青岚', 'a.MP4'), 'utf8')).toBe('clip clip');
      expect(repository.assets.get('clip')).toMatchObject({ originalPath: at('青岚/a.MP4'), deletedAt: null });
    });

    it('finishes a delete that stopped after its database update', async () => {
      await addClip('clip', '青岚/a.MP4');
      const to = at(RECYCLE_FOLDER, '2015-11-18', '120000', '青岚', 'a.MP4');
      await mkdir(path.dirname(to), { recursive: true });
      await link(at('青岚/a.MP4'), to);
      repository.assets.get('clip')!.originalPath = to;
      pending({ kind: 'delete', toPath: to });

      await sut.recoverAll();

      expect(await pathExists(at('青岚', 'a.MP4'))).toBe(false);
      expect(repository.moves.get('move-9')!.state).toBe('done');
    });

    it('does not bring deleted footage back when the same file turns up again', async () => {
      await addClip('clip', '青岚/a.MP4', 'the clip');
      repository.fingerprints.set('clip', await fingerprintFile(at('青岚/a.MP4')));
      await sut.remove(auth, 'space-1', { assetIds: ['clip'], folders: [] });
      // emptied from the recycle folder, then a copy of the same clip comes in
      await rm(at(RECYCLE_FOLDER), { recursive: true });
      await writeFile(at('精选/a.MP4'), 'the clip');

      expect(await sut.claimMoved('library-1', [at('精选/a.MP4')])).toEqual(new Set());
    });

    it('empties what is older than 30 days: upstream deletes the records (not the files), this the files', async () => {
      await addClip('old', `${RECYCLE_FOLDER}/2015-10-14/101500/青岚/old.MP4`);
      await addClip('recent', `${RECYCLE_FOLDER}/2015-11-10/090000/青岚/recent.MP4`);
      await addClip('kept', '青岚/kept.MP4');
      repository.spacesForPurge = [{ id: 'space-1', ownerUserId: OWNER, libraryId: LIBRARY, folders: [root] }];

      await sut.purgeRecycle(new Date('2015-11-18T12:00:00Z'));

      expect(jobs.queueAll).toHaveBeenCalledWith([
        { name: JobName.AssetDelete, data: { id: 'old', deleteOnDisk: false } },
      ]);
      expect(await pathExists(at(RECYCLE_FOLDER, '2015-10-14'))).toBe(false);
      expect(await pathExists(at(RECYCLE_FOLDER, '2015-11-10', '090000', '青岚', 'recent.MP4'))).toBe(true);
      expect(await pathExists(at('青岚', 'kept.MP4'))).toBe(true);
    });

    it('leaves a footage folder mounted read-only alone (the footage is in the photo library now)', async () => {
      await addClip('old', `${RECYCLE_FOLDER}/2015-10-14/101500/青岚/old.MP4`);
      repository.spacesForPurge = [{ id: 'space-1', ownerUserId: OWNER, libraryId: LIBRARY, folders: [root] }];
      await chmod(root, 0o555);
      try {
        await sut.purgeRecycle(new Date('2015-11-18T12:00:00Z'));
      } finally {
        await chmod(root, 0o755);
      }

      expect(jobs.queueAll).not.toHaveBeenCalled();
      expect(await pathExists(at(RECYCLE_FOLDER, '2015-10-14', '101500', '青岚', 'old.MP4'))).toBe(true);
    });
  });

  describe('the recycle folder', () => {
    it('lists what was deleted, with when it is emptied, and not what came back', async () => {
      await addClip('clip', '青岚/DJI_0001.MP4');
      await addClip('a', '精选/day1/a.MP4');
      await addClip('back', '青岚/back.MP4');
      await sut.remove(auth, 'space-1', { assetIds: ['clip', 'back'], folders: [at('精选')] });
      const backEntry = repository.moves.values().find((move) => move.assetId === 'back')!;
      await sut.restore(auth, 'space-1', { ids: [backEntry.id] });

      const items = await sut.recycle(auth, 'space-1');

      expect(items.map(({ kind, name, originalPath, count }) => ({ kind, name, originalPath, count }))).toEqual([
        { kind: 'folder', name: '精选', originalPath: at('精选'), count: 1 },
        { kind: 'file', name: 'DJI_0001.MP4', originalPath: at('青岚/DJI_0001.MP4'), count: 1 },
      ]);
      const [day] = await readdir(at(RECYCLE_FOLDER));
      const purge = new Date(`${day}T00:00:00Z`);
      purge.setUTCDate(purge.getUTCDate() + 30);
      expect(items[0].purgeAt).toBe(purge.toISOString().slice(0, 10));
    });

    it('restores a clip and its companions to where they were, out of the trash', async () => {
      await addClip('clip', '青岚/DJI_0001.MP4');
      await writeFile(at('青岚', 'DJI_0001.LRF'), 'proxy');
      await sut.remove(auth, 'space-1', { assetIds: ['clip'], folders: [] });
      const [item] = await sut.recycle(auth, 'space-1');

      const { results } = await sut.restore(auth, 'space-1', { ids: [item.id] });

      expect(results[0]).toMatchObject({ ok: true, to: at('青岚/DJI_0001.MP4') });
      expect(await readFile(at('青岚', 'DJI_0001.LRF'), 'utf8')).toBe('proxy');
      expect(repository.assets.get('clip')).toMatchObject({ originalPath: at('青岚/DJI_0001.MP4'), deletedAt: null });
      expect(await sut.recycle(auth, 'space-1')).toEqual([]);
    });

    it('makes the folder again when it is gone, and never replaces what is there now', async () => {
      await addClip('a', '青岚/day1/a.MP4');
      await addClip('b', '青岚/day1/b.MP4');
      await sut.remove(auth, 'space-1', { assetIds: ['a', 'b'], folders: [] });
      await rm(at('青岚'), { recursive: true });
      await mkdir(at('青岚', 'day1'), { recursive: true });
      await writeFile(at('青岚', 'day1', 'b.MP4'), 'a new b');
      const items = await sut.recycle(auth, 'space-1');
      const idOf = (name: string) => items.find((item) => item.name === name)!.id;

      const { results } = await sut.restore(auth, 'space-1', { ids: [idOf('a.MP4'), idOf('b.MP4')] });

      expect(results.map(({ ok, error }) => (ok ? 'ok' : error))).toEqual(['ok', 'exists']);
      expect(await readFile(at('青岚', 'day1', 'b.MP4'), 'utf8')).toBe('a new b');
      expect(repository.assets.get('b')!.deletedAt).toBeInstanceOf(Date);
    });

    it('restores a whole folder', async () => {
      await addClip('a', '精选/day1/a.MP4');
      await sut.remove(auth, 'space-1', { assetIds: [], folders: [at('精选')] });
      const [item] = await sut.recycle(auth, 'space-1');

      const { results } = await sut.restore(auth, 'space-1', { ids: [item.id] });

      expect(results[0]).toMatchObject({ kind: 'folder', ok: true });
      expect(repository.assets.get('a')).toMatchObject({ originalPath: at('精选/day1/a.MP4'), deletedAt: null });
    });

    it('empties chosen items for good now: upstream deletes the records, this the files', async () => {
      await addClip('clip', '青岚/DJI_0001.MP4');
      await writeFile(at('青岚', 'DJI_0001.LRF'), 'proxy');
      await sut.remove(auth, 'space-1', { assetIds: ['clip'], folders: [] });
      const [item] = await sut.recycle(auth, 'space-1');

      const { results } = await sut.purgeNow(auth, 'space-1', { ids: [item.id] });

      expect(results[0]).toMatchObject({ ok: true });
      expect(jobs.queueAll).toHaveBeenCalledWith([
        { name: JobName.AssetDelete, data: { id: 'clip', deleteOnDisk: false } },
      ]);
      const batch = await recycled();
      expect(await readdir(path.join(batch, '青岚'))).toEqual([]);
      expect(await sut.recycle(auth, 'space-1')).toEqual([]);
    });

    it('removes uploads that were left half done for more than a day', async () => {
      await mkdir(at(UPLOAD_STAGING));
      await writeFile(at(UPLOAD_STAGING, 'old.part'), 'x');
      await writeFile(at(UPLOAD_STAGING, 'new.part'), 'y');
      const dayAgo = new Date(Date.now() - 25 * 60 * 60 * 1000);
      await utimes(at(UPLOAD_STAGING, 'old.part'), dayAgo, dayAgo);
      repository.spacesForPurge = [{ id: 'space-1', ownerUserId: OWNER, libraryId: LIBRARY, folders: [root] }];

      await sut.purgeRecycle(new Date());

      expect(await readdir(at(UPLOAD_STAGING))).toEqual(['new.part']);
    });
  });

  describe('footage moved in the file explorer', () => {
    it('comes back as the same clip, out of the trash', async () => {
      await addClip('clip', '青岚/a.MP4', 'the clip');
      repository.fingerprints.set('clip', await fingerprintFile(at('青岚/a.MP4')));
      // moved in Explorer, and the scan already put the missing clip in the trash
      await link(at('青岚/a.MP4'), at('精选/a.MP4'));
      await rm(at('青岚/a.MP4'));
      Object.assign(repository.assets.get('clip')!, { isOffline: true, deletedAt: new Date() });

      const claimed = await sut.claimMoved('library-1', [at('精选/a.MP4')]);

      expect([...claimed]).toEqual([at('精选/a.MP4')]);
      expect(repository.assets.get('clip')).toMatchObject({
        originalPath: at('精选/a.MP4'),
        isOffline: false,
        deletedAt: null,
      });
      expect(repository.moves.values().toArray()).toMatchObject([{ kind: 'relink', state: 'done', assetId: 'clip' }]);
    });

    it('does not take a copy for a move', async () => {
      await addClip('clip', '青岚/a.MP4', 'the clip');
      repository.fingerprints.set('clip', await fingerprintFile(at('青岚/a.MP4')));
      await writeFile(at('精选/a.MP4'), 'the clip');

      expect(await sut.claimMoved('library-1', [at('精选/a.MP4')])).toEqual(new Set());
      expect(repository.assets.get('clip')!.originalPath).toBe(at('青岚/a.MP4'));
    });

    it('leaves it to you when the new file could be one of several missing clips', async () => {
      await addClip('a', '青岚/a.MP4', 'same');
      await addClip('b', '青岚/b.MP4', 'same');
      repository.fingerprints.set('a', await fingerprintFile(at('青岚/a.MP4')));
      repository.fingerprints.set('b', await fingerprintFile(at('青岚/b.MP4')));
      await writeFile(at('精选/a.MP4'), 'same');
      await rm(at('青岚/a.MP4'));
      await rm(at('青岚/b.MP4'));

      expect(await sut.claimMoved('library-1', [at('精选/a.MP4')])).toEqual(new Set());
      expect(repository.conflicts).toEqual([{ spaceId: 'space-1', path: at('精选/a.MP4'), candidateIds: ['a', 'b'] }]);
    });

    it('leaves other libraries alone', async () => {
      expect(await sut.claimMoved('photo-library', [at('精选/a.MP4')])).toEqual(new Set());
    });
  });

  it('fingerprints the footage that has none yet', async () => {
    await addClip('clip', '青岚/a.MP4', 'the clip');

    await sut.backfillFingerprints();

    expect(repository.fingerprints.get('clip')).toEqual(await fingerprintFile(at('青岚/a.MP4')));
  });
});
