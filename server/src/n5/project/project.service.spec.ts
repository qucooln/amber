import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { AssetType } from 'src/enum.js';
import { ExportAssetRow, N5ProjectRepository, ProjectFileRow, ProjectRow } from 'src/n5/project/project.repository.js';
import { N5ProjectService } from 'src/n5/project/project.service.js';
import { AccessRepository } from 'src/repositories/access.repository.js';
import { AssetRepository } from 'src/repositories/asset.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { checkAccess } from 'src/utils/access.js';
import { authStub } from 'test/fixtures/auth.stub.js';

const lutDir = vi.hoisted(() => {
  const dir = `${process.env.TMPDIR ?? '/tmp'}/n5-luts-${process.pid}-${Date.now()}`;
  process.env.IMMICH_N5_LUT_DIR = dir;
  return dir;
});

vi.mock('src/utils/access.js', () => ({ checkAccess: vi.fn() }));

const sha1 = (data: Buffer | string) => createHash('sha1').update(data).digest();

// the project tables, in memory
class FakeProjects {
  projects: ProjectRow[] = [];
  files: ProjectFileRow[] = [];
  assets = new Map<string, ExportAssetRow>();
  private seq = 0;

  all = () => Promise.resolve(this.projects.map((project) => ({ ...project })));
  summaries = () =>
    Promise.resolve(
      this.projects.map((project) => {
        const done = this.files.filter((file) => file.projectId === project.id && file.status === 'done');
        return {
          ...project,
          files: done.length,
          bytes: done.reduce((sum, file) => sum + file.size, 0),
          coverAssetId: null,
        };
      }),
    );
  get = async (id: string) => {
    const projects = await this.summaries();
    return projects.find((project) => project.id === id);
  };
  create = (folder: string, createdBy: string | null) => {
    const project = {
      id: `p${++this.seq}`,
      folder,
      createdBy,
      createdAt: new Date(),
      updatedAt: new Date(),
      missingSince: null,
    };
    this.projects.push(project);
    return Promise.resolve({ ...project });
  };
  setFolder = (id: string, folder: string) => {
    Object.assign(
      this.projects.find((project) => project.id === id)!,
      { folder, missingSince: null },
    );
    return Promise.resolve();
  };
  setMissing = (id: string, missing: boolean) => {
    const project = this.projects.find((p) => p.id === id)!;
    project.missingSince = missing ? (project.missingSince ?? new Date()) : null;
    return Promise.resolve();
  };
  touch = () => Promise.resolve();
  filesOf = (projectId: string) =>
    Promise.resolve(this.files.filter((file) => file.projectId === projectId).map((file) => ({ ...file })));
  queue = (projectId: string, files: { path: string; assetId: string; size: number }[]) => {
    for (const file of files) {
      if (this.files.every((other) => !(other.projectId === projectId && other.path === file.path))) {
        this.files.push({
          projectId,
          ...file,
          checksum: null,
          status: 'queued',
          error: null,
          createdAt: new Date(),
          doneAt: null,
        });
      }
    }
    return Promise.resolve();
  };
  remove = (projectId: string, paths: string[]) => {
    this.files = this.files.filter((file) => !(file.projectId === projectId && paths.includes(file.path)));
    return Promise.resolve();
  };
  next = () => {
    const file = this.files.find(
      (f) => f.status === 'queued' && !this.projects.find((project) => project.id === f.projectId)!.missingSince,
    );
    return Promise.resolve(
      file && { ...file, folder: this.projects.find((project) => project.id === file.projectId)!.folder },
    );
  };
  private update = (projectId: string, filePath: string, change: Partial<ProjectFileRow>) => {
    const file = this.files.find((f) => f.projectId === projectId && f.path === filePath);
    if (file) {
      Object.assign(file, change);
    }
    return Promise.resolve();
  };
  markCopying = (projectId: string, filePath: string) => this.update(projectId, filePath, { status: 'copying' });
  markDone = (projectId: string, filePath: string, size: number, checksum: Buffer) =>
    this.update(projectId, filePath, { status: 'done', size, checksum, doneAt: new Date() });
  markFailed = (projectId: string, filePath: string, error: string) =>
    this.update(projectId, filePath, { status: 'failed', error, doneAt: new Date() });
  requeueInterrupted = () => {
    for (const file of this.files) {
      if (file.status === 'copying') {
        file.status = 'queued';
      }
    }
    return Promise.resolve();
  };
  cancel = () => {
    const before = this.files.length;
    this.files = this.files.filter((file) => file.status !== 'queued' && file.status !== 'copying');
    return Promise.resolve(before - this.files.length);
  };
  recent = () =>
    Promise.resolve(
      this.files.map((file) => ({
        ...file,
        folder: this.projects.find((project) => project.id === file.projectId)!.folder,
      })),
    );
  exportAssets = (ids: string[]) =>
    Promise.resolve(ids.flatMap((id) => (this.assets.has(id) ? [this.assets.get(id)!] : [])));
  manifest = (projectId: string) =>
    Promise.resolve(
      this.files
        .filter((file) => file.projectId === projectId && file.status === 'done')
        .map((file) => ({
          path: file.path,
          assetId: file.assetId,
          originalFileName: file.assetId ? (this.assets.get(file.assetId)?.originalFileName ?? null) : null,
          localDateTime: null,
          size: file.size,
          checksum: file.checksum,
          doneAt: file.doneAt,
        })),
    );
}

describe(N5ProjectService.name, () => {
  let sut: N5ProjectService;
  let repo: FakeProjects;
  let dir: string;
  let root: string;
  let library: string;
  const auth = authStub.user1;

  const addAsset = async (id: string, name: string, content: string, extra: Partial<ExportAssetRow> = {}) => {
    const file = path.join(library, `${id}-${name}`);
    await writeFile(file, content);
    repo.assets.set(id, {
      id,
      type: AssetType.Video,
      originalPath: file,
      originalFileName: name,
      localDateTime: new Date('2015-10-18T10:00:00.000Z'),
      size: Buffer.byteLength(content),
      checksum: sha1(content),
      external: false,
      profile: null,
      ...extra,
    });
  };

  const settle = () =>
    vi.waitFor(async () => {
      const { running } = await sut.exports();
      expect(running).toBe(false);
    });

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'n5-projects-'));
    root = path.join(dir, 'projects');
    library = path.join(dir, 'library');
    await mkdir(root);
    await mkdir(library);
    repo = new FakeProjects();
    // the fake keeps its state on itself (its methods are bound arrow functions); files() is filesOf()
    const repository = { ...repo, files: repo.filesOf } as unknown as N5ProjectRepository;
    vi.mocked(checkAccess).mockImplementation((_access, { ids }) => Promise.resolve(new Set(ids)));
    sut = new N5ProjectService(
      repository,
      {} as AccessRepository,
      { getByIdsWithAllRelationsButStacks: vi.fn().mockResolvedValue([]) } as unknown as AssetRepository,
      { setContext: vi.fn(), error: vi.fn() } as unknown as LoggingRepository,
    );
    (sut as unknown as { root: string }).root = root;
  });

  afterEach(async () => {
    await settle();
    await rm(dir, { recursive: true, force: true });
    await rm(lutDir, { recursive: true, force: true });
  });

  describe('list', () => {
    it('registers the folders under the root as projects, marking each, and leaves the share folders out', async () => {
      await mkdir(path.join(root, 'Seashore_201509'));
      await mkdir(path.join(root, '.@#local'));
      await mkdir(path.join(root, '#recycle'));

      const projects = await sut.list(auth);

      expect(projects.map((project) => project.name)).toEqual(['Seashore_201509']);
      expect(JSON.parse(await readFile(path.join(root, 'Seashore_201509', '.n5-project'), 'utf8'))).toEqual({
        id: projects[0].id,
      });
    });

    it('follows a folder renamed in the file explorer, by its marker', async () => {
      await mkdir(path.join(root, '青岚'));
      const [before] = await sut.list(auth);

      await rename(path.join(root, '青岚'), path.join(root, '青岚&白屿_201510'));
      const after = await sut.list(auth);

      expect(after).toEqual([expect.objectContaining({ id: before.id, name: '青岚&白屿_201510', missing: false })]);
    });

    it('says a project is missing while its folder is gone, and takes it back when it returns', async () => {
      await mkdir(path.join(root, 'A'));
      await sut.list(auth);

      await rename(path.join(root, 'A'), path.join(dir, 'A'));
      const [gone] = await sut.list(auth);
      expect(gone.missing).toBe(true);

      await rename(path.join(dir, 'A'), path.join(root, 'A'));
      const [back] = await sut.list(auth);
      expect(back.missing).toBe(false);
    });

    it('takes a copied folder (same marker) for a project of its own', async () => {
      await mkdir(path.join(root, 'A'));
      const [original] = await sut.list(auth);
      await mkdir(path.join(root, 'B'));
      await writeFile(path.join(root, 'B', '.n5-project'), JSON.stringify({ id: original.id }));

      const projects = await sut.list(auth);

      expect(new Set(projects.map((project) => project.id)).size).toBe(2);
    });
  });

  describe('create', () => {
    it('makes the folder with its sub folders and marker', async () => {
      const project = await sut.create(auth, { name: '剪辑 / 青岚' });

      expect(project.name).toBe('剪辑 _ 青岚');
      const made = await readdir(path.join(root, '剪辑 _ 青岚'));
      expect(made.toSorted()).toEqual(['.n5-project', 'LUT', '导出', '工程', '照片', '素材'].toSorted());
    });

    it('refuses a name that is nothing but forbidden characters', async () => {
      await expect(sut.create(auth, { name: ' . ' })).rejects.toThrow('invalid-name');
    });
  });

  describe('export', () => {
    it('copies into 素材 by day under the camera name, checks it and writes the manifest', async () => {
      const project = await sut.create(auth, { name: 'P' });
      await addAsset('a1', 'DJI_20151018100000_0001_D.MP4', 'clip one');

      await expect(sut.export(auth, project.id, { assetIds: ['a1'] })).resolves.toEqual({
        queued: 1,
        skipped: 0,
        bytes: 8,
        notAllowed: 0,
      });
      await settle();

      const copy = path.join(root, 'P', '素材', '2015-10-18', 'DJI_20151018100000_0001_D.MP4');
      expect(await readFile(copy, 'utf8')).toBe('clip one');
      expect(repo.files[0]).toMatchObject({ status: 'done', checksum: sha1('clip one') });
      const manifest = await readFile(path.join(root, 'P', '素材清单.csv'), 'utf8');
      expect(manifest.startsWith('\u{FEFF}文件,照片库资源ID')).toBe(true);
      expect(manifest).toContain(`素材/2015-10-18/DJI_20151018100000_0001_D.MP4,a1,DJI_20151018100000_0001_D.MP4`);
    });

    it('keeps projects, export history and file paths intact after remounting a legacy root', async () => {
      const project = await sut.create(auth, { name: 'Travel 2015' });
      await addAsset('a1', 'A.MP4', 'one');
      await sut.export(auth, project.id, { assetIds: ['a1'] });
      await settle();

      const moved = path.join(dir, 'projects');
      await rename(root, moved);
      (sut as unknown as { root: string }).root = moved;

      await expect(sut.get(auth, project.id)).resolves.toMatchObject({
        id: project.id,
        name: 'Travel 2015',
        missing: false,
        items: [{ path: '素材/2015-10-18/A.MP4', gone: false, status: 'done' }],
      });
      await addAsset('a2', 'B.MP4', 'two');
      await expect(sut.export(auth, project.id, { assetIds: ['a1', 'a2'] })).resolves.toMatchObject({
        skipped: 1,
        queued: 1,
      });
      await settle();
      expect(await readFile(path.join(moved, project.name, '素材', '2015-10-18', 'B.MP4'), 'utf8')).toBe('two');
    });

    it('skips what is already in the project', async () => {
      const project = await sut.create(auth, { name: 'P' });
      await addAsset('a1', 'A.MP4', 'one');
      await sut.export(auth, project.id, { assetIds: ['a1'] });
      await settle();
      await addAsset('a2', 'B.MP4', 'two');

      await expect(sut.export(auth, project.id, { assetIds: ['a1', 'a2'] })).resolves.toMatchObject({
        queued: 1,
        skipped: 1,
      });
    });

    it('gives another clip with the same name a numbered name, never overwriting', async () => {
      const project = await sut.create(auth, { name: 'P' });
      await addAsset('a1', 'IMG_1234.MOV', 'from 2014');
      await addAsset('a2', 'IMG_1234.MOV', 'from 2015');

      await sut.export(auth, project.id, { assetIds: ['a1', 'a2'] });
      await settle();

      const day = path.join(root, 'P', '素材', '2015-10-18');
      const names = await readdir(day);
      expect(names.toSorted()).toEqual(['IMG_1234 (2).MOV', 'IMG_1234.MOV']);
      expect(await readFile(path.join(day, 'IMG_1234.MOV'), 'utf8')).toBe('from 2014');
    });

    it('copies again what was deleted from the folder meanwhile', async () => {
      const project = await sut.create(auth, { name: 'P' });
      await addAsset('a1', 'A.MP4', 'one');
      await sut.export(auth, project.id, { assetIds: ['a1'] });
      await settle();
      await rm(path.join(root, 'P', '素材', '2015-10-18', 'A.MP4'));

      await expect(sut.export(auth, project.id, { assetIds: ['a1'] })).resolves.toMatchObject({
        queued: 1,
        skipped: 0,
      });
      await settle();
      expect(await readFile(path.join(root, 'P', '素材', '2015-10-18', 'A.MP4'), 'utf8')).toBe('one');
    });

    it('leaves out what the person may not download', async () => {
      const project = await sut.create(auth, { name: 'P' });
      await addAsset('a1', 'A.MP4', 'one');
      vi.mocked(checkAccess).mockResolvedValue(new Set());

      await expect(sut.export(auth, project.id, { assetIds: ['a1'] })).resolves.toMatchObject({
        queued: 0,
        notAllowed: 1,
      });
    });

    it('marks a copy failed when the original is not what the photo library says', async () => {
      const project = await sut.create(auth, { name: 'P' });
      await addAsset('a1', 'A.MP4', 'one', { checksum: sha1('something else') });

      await sut.export(auth, project.id, { assetIds: ['a1'] });
      await settle();

      expect(repo.files[0]).toMatchObject({ status: 'failed', error: 'source-mismatch' });
      expect(await readdir(path.join(root, 'P', '素材', '2015-10-18'))).toEqual([]);
    });

    it('does not check external files against their checksum (it is of the path)', async () => {
      const project = await sut.create(auth, { name: 'P' });
      await addAsset('a1', 'A.MP4', 'one', { checksum: sha1('path:/footage/video/A.MP4'), external: true });

      await sut.export(auth, project.id, { assetIds: ['a1'] });
      await settle();

      expect(repo.files[0]).toMatchObject({ status: 'done' });
    });

    it('puts photos into 照片', async () => {
      const project = await sut.create(auth, { name: 'P' });
      await addAsset('p1', 'IMG_9387.HEIC', 'photo', { type: AssetType.Image });

      await sut.export(auth, project.id, { assetIds: ['p1'] });
      await settle();

      expect(await readdir(path.join(root, 'P', '照片', '2015-10-18'))).toEqual(['IMG_9387.HEIC']);
    });

    it('puts the LUTs of log footage into LUT once', async () => {
      await mkdir(path.join(lutDir, 'dji-dlog'), { recursive: true });
      await writeFile(path.join(lutDir, 'dji-dlog', 'Pocket D-Log to Rec.709.cube'), 'lut');
      const project = await sut.create(auth, { name: 'P' });
      await addAsset('a1', 'A.MP4', 'one', { profile: 'dji-dlog' });

      await sut.export(auth, project.id, { assetIds: ['a1'] });
      await settle();

      expect(await readdir(path.join(root, 'P', 'LUT'))).toEqual(['Pocket D-Log to Rec.709.cube']);
    });

    it('refuses a project whose folder is gone', async () => {
      await mkdir(path.join(root, 'A'));
      const [project] = await sut.list(auth);
      await rm(path.join(root, 'A'), { recursive: true });
      await sut.list(auth);

      await expect(sut.export(auth, project.id, { assetIds: ['a1'] })).rejects.toThrow('project-missing');
    });
  });

  describe('deleteFiles', () => {
    it('deletes only copies it made, never anything outside them', async () => {
      const project = await sut.create(auth, { name: 'P' });
      await addAsset('a1', 'A.MP4', 'one');
      await sut.export(auth, project.id, { assetIds: ['a1'] });
      await settle();
      await writeFile(path.join(root, 'P', '工程', 'edit.drp'), 'my edit');

      await expect(
        sut.deleteFiles(auth, project.id, { paths: ['素材/2015-10-18/A.MP4', '工程/edit.drp', '../P/工程/edit.drp'] }),
      ).resolves.toEqual({ deleted: 1 });

      expect(await readdir(path.join(root, 'P', '素材', '2015-10-18'))).toEqual([]);
      expect(await readFile(path.join(root, 'P', '工程', 'edit.drp'), 'utf8')).toBe('my edit');
      expect(repo.files).toEqual([]);
    });
  });

  describe('get', () => {
    it('says which copies are gone and counts the files that are not copies, leaving out hidden folders and LUT', async () => {
      const project = await sut.create(auth, { name: 'P' });
      await addAsset('a1', 'A.MP4', 'one');
      await addAsset('a2', 'B.MP4', 'two');
      await sut.export(auth, project.id, { assetIds: ['a1', 'a2'] });
      await settle();
      await rm(path.join(root, 'P', '素材', '2015-10-18', 'B.MP4'));
      await writeFile(path.join(root, 'P', '工程', 'edit.drp'), 'x');
      await mkdir(path.join(root, 'P', 'cut', '.venv'), { recursive: true });
      await writeFile(path.join(root, 'P', 'cut', '.venv', 'python.exe'), 'x');
      await writeFile(path.join(root, 'P', 'cut', 'build.py'), 'x');
      await writeFile(path.join(root, 'P', 'LUT', 'Pocket D-Log to Rec.709.cube'), 'x');

      const detail = await sut.get(auth, project.id);

      expect(detail.items.map(({ path: p, gone }) => [p, gone])).toEqual([
        ['素材/2015-10-18/A.MP4', false],
        ['素材/2015-10-18/B.MP4', true],
      ]);
      expect(detail.otherFiles).toBe(2);
    });
  });

  describe('after a restart', () => {
    it('takes up what was being copied and throws away half written copies', async () => {
      const project = await sut.create(auth, { name: 'P' });
      await addAsset('a1', 'A.MP4', 'one');
      repo.files.push({
        projectId: project.id,
        path: '素材/2015-10-18/A.MP4',
        assetId: 'a1',
        size: 3,
        checksum: null,
        status: 'copying',
        error: null,
        createdAt: new Date(),
        doneAt: null,
      });
      const stray = path.join(root, 'P', '素材', '2014-01-01', 'old.MP4.n5part');
      await mkdir(path.dirname(stray), { recursive: true });
      await writeFile(stray, 'half');

      await sut.onBootstrap();
      await settle();

      expect(repo.files[0].status).toBe('done');
      expect(await readdir(path.dirname(stray))).toEqual([]);
    });
  });

  it('cancel drops what is waiting', async () => {
    const project = await sut.create(auth, { name: 'P' });
    await repo.queue(project.id, [{ path: '素材/x.MP4', assetId: 'nope', size: 1 }]);

    await expect(sut.cancel()).resolves.toEqual({ cancelled: 1 });
  });
});
