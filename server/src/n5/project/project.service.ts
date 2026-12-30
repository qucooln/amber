import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { copyFile, mkdir, readFile, readdir, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { OnEvent } from 'src/decorators.js';
import { mapAsset } from 'src/dtos/asset-response.dto.js';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { ImmichWorker, Permission } from 'src/enum.js';
import { isColorProfile } from 'src/n5/color/color-profile.js';
import { LUT_DIR, isSafeLutName } from 'src/n5/color/lut-dir.js';
import { copyVerified } from 'src/n5/project/project-copy.js';
import {
  PART_SUFFIX,
  PROJECTS_ROOT,
  PROJECT_DIRS,
  PROJECT_LUT_DIR,
  PROJECT_MANIFEST,
  PROJECT_MARKER,
  cleanProjectName,
  exportPath,
  isProjectFolderName,
  numberedPath,
  safeRelative,
} from 'src/n5/project/project-paths.js';
import {
  ExportsDto,
  ProjectCreateDto,
  ProjectDetailDto,
  ProjectDto,
  ProjectExportDto,
  ProjectExportResultDto,
  ProjectFilesDeleteDto,
} from 'src/n5/project/project.dto.js';
import { N5ProjectRepository, ProjectRow, ProjectSummaryRow } from 'src/n5/project/project.repository.js';
import { AccessRepository } from 'src/repositories/access.repository.js';
import { AssetRepository } from 'src/repositories/asset.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { checkAccess } from 'src/utils/access.js';

// how long finished exports stay in the panel
const RECENT_MS = 15 * 60 * 1000;
// room left on the disk beyond what an export needs
const SPACE_MARGIN = 1.02;

const toDto = (project: ProjectRow & Partial<ProjectSummaryRow>): ProjectDto => ({
  id: project.id,
  name: project.folder,
  files: project.files ?? 0,
  bytes: project.bytes ?? 0,
  coverAssetId: project.coverAssetId ?? null,
  updatedAt: project.updatedAt.toISOString(),
  missing: project.missingSince !== null,
});

const sizeOf = (file: string) =>
  stat(file)
    .then((info) => info.size)
    .catch(() => null);

const csvCell = (value: string) => (/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);

// n5: edit projects. A project is a folder under the projects root; clips are exported into it as copies (the photo
// library keeps the originals), one at a time in the background, each written aside, read back, checked and only then
// given its name. Folders made or renamed in the file explorer are picked up (renames by the hidden marker file).
@Injectable()
export class N5ProjectService {
  private root = PROJECTS_ROOT;
  private draining = false;
  private current?: { projectId: string; path: string; copied: number; abort: AbortController };

  constructor(
    private projectRepository: N5ProjectRepository,
    private accessRepository: AccessRepository,
    private assetRepository: AssetRepository,
    private logger: LoggingRepository,
  ) {
    this.logger.setContext(N5ProjectService.name);
  }

  private dir(folder: string) {
    return path.join(this.root, folder);
  }

  private file(folder: string, relative: string) {
    return path.join(this.root, folder, ...relative.split('/'));
  }

  async list(auth: AuthDto): Promise<ProjectDto[]> {
    await this.sync(auth.user.id);
    const projects = await this.projectRepository.summaries();
    return projects.map((project) => toDto(project));
  }

  async create(auth: AuthDto, { name }: ProjectCreateDto): Promise<ProjectDto> {
    const folder = cleanProjectName(name);
    if (!folder) {
      throw new BadRequestException('invalid-name');
    }
    await this.sync(auth.user.id);
    const known = await this.projectRepository.all();
    const existing = known.find((project) => project.folder === folder);
    for (const sub of PROJECT_DIRS) {
      await mkdir(path.join(this.dir(folder), sub), { recursive: true });
    }
    const project = existing ?? (await this.projectRepository.create(folder, auth.user.id));
    if (existing?.missingSince) {
      await this.projectRepository.setMissing(project.id, false);
    }
    await this.writeMarker(folder, project.id);
    await this.projectRepository.touch(project.id);
    return toDto((await this.projectRepository.get(project.id)) ?? project);
  }

  async get(auth: AuthDto, id: string): Promise<ProjectDetailDto> {
    await this.sync(auth.user.id);
    const project = await this.requireProject(id);
    const files = await this.projectRepository.files(id);
    const items = await Promise.all(
      files.map(async (file) => ({
        path: file.path,
        assetId: file.assetId,
        size: file.size,
        status: file.status,
        error: file.error,
        gone: file.status === 'done' && (await sizeOf(this.file(project.folder, file.path))) !== file.size,
      })),
    );
    const ids = [
      ...new Set(files.map(({ assetId }) => assetId).filter((assetId): assetId is string => assetId !== null)),
    ];
    const visible =
      ids.length > 0
        ? await checkAccess(this.accessRepository, { auth, permission: Permission.AssetRead, ids: new Set(ids) })
        : new Set<string>();
    const found = await this.assetRepository.getByIdsWithAllRelationsButStacks([...visible], auth.user.id);
    const otherFiles = project.missingSince
      ? 0
      : await this.countOthers(this.dir(project.folder), new Set(files.map((file) => file.path)), '', { left: 50_000 });
    return {
      ...toDto(project),
      items,
      assets: found.filter((asset) => !asset.deletedAt).map((asset) => mapAsset(asset, { auth })),
      otherFiles,
    };
  }

  async export(auth: AuthDto, id: string, { assetIds }: ProjectExportDto): Promise<ProjectExportResultDto> {
    const project = await this.requireProject(id);
    if (project.missingSince) {
      throw new BadRequestException('project-missing');
    }
    const ids = new Set(assetIds);
    const allowed = await checkAccess(this.accessRepository, { auth, permission: Permission.AssetDownload, ids });
    const assets = await this.projectRepository.exportAssets([...allowed]);
    const files = await this.projectRepository.files(id);
    const byAsset = new Map(
      files.filter((file) => file.assetId && file.status !== 'failed').map((file) => [file.assetId, file]),
    );
    const taken = new Set(files.map((file) => file.path));
    const queue: { path: string; assetId: string; size: number }[] = [];
    let skipped = 0;
    for (const asset of assets) {
      const had = byAsset.get(asset.id);
      if (had && (had.status !== 'done' || (await sizeOf(this.file(project.folder, had.path))) === had.size)) {
        skipped++;
        continue;
      }
      if (had) {
        // copied before, but the copy is gone or was changed: copied again
        await this.projectRepository.remove(id, [had.path]);
        taken.delete(had.path);
      }
      const base = exportPath(asset);
      let n = 1;
      while (
        taken.has(numberedPath(base, n)) ||
        (await sizeOf(this.file(project.folder, numberedPath(base, n)))) !== null
      ) {
        n++;
      }
      const relative = numberedPath(base, n);
      taken.add(relative);
      const size = asset.size ?? (await sizeOf(asset.originalPath)) ?? 0;
      queue.push({ path: relative, assetId: asset.id, size });
    }
    const bytes = queue.reduce((sum, file) => sum + file.size, 0);
    if (queue.length > 0) {
      const { bavail, bsize } = await statfs(this.root);
      if (bytes * SPACE_MARGIN > bavail * bsize) {
        throw new BadRequestException('no-space');
      }
      await this.projectRepository.queue(id, queue, auth.user.id);
      await this.projectRepository.touch(id);
      this.kick();
    }
    return { queued: queue.length, skipped, bytes, notAllowed: ids.size - allowed.size };
  }

  async exports(): Promise<ExportsDto> {
    const rows = await this.projectRepository.recent(new Date(Date.now() - RECENT_MS));
    return {
      running: rows.some((row) => row.status === 'queued' || row.status === 'copying'),
      items: rows.map((row) => ({
        projectId: row.projectId,
        project: row.folder,
        path: row.path,
        size: row.size,
        status: row.status,
        error: row.error,
        copied:
          row.status === 'done'
            ? row.size
            : this.current?.projectId === row.projectId && this.current.path === row.path
              ? this.current.copied
              : 0,
      })),
    };
  }

  async cancel(): Promise<{ cancelled: number }> {
    const cancelled = await this.projectRepository.cancel();
    this.current?.abort.abort();
    return { cancelled };
  }

  // only copies this service made, and never one being written
  async deleteFiles(auth: AuthDto, id: string, { paths }: ProjectFilesDeleteDto): Promise<{ deleted: number }> {
    const project = await this.requireProject(id);
    const rows = await this.projectRepository.files(id);
    const files = new Map(rows.map((file) => [file.path, file]));
    const wanted = paths
      .map((relative) => safeRelative(relative))
      .filter((safe): safe is string => {
        const file = safe ? files.get(safe) : undefined;
        return file?.status === 'done' || file?.status === 'failed';
      });
    for (const relative of wanted) {
      await rm(this.file(project.folder, relative), { force: true });
    }
    if (wanted.length > 0) {
      await this.projectRepository.remove(id, wanted);
      await this.writeManifest(project.id, project.folder);
    }
    return { deleted: wanted.length };
  }

  @OnEvent({ name: 'AppBootstrap', workers: [ImmichWorker.Api] })
  async onBootstrap() {
    await this.projectRepository.requeueInterrupted();
    for (const project of await this.projectRepository.all()) {
      for (const sub of ['素材', '照片']) {
        await this.removeParts(path.join(this.dir(project.folder), sub));
      }
    }
    this.kick();
  }

  // one copy at a time until the queue is empty
  private kick() {
    if (this.draining) {
      return;
    }
    this.draining = true;
    void this.drain()
      .catch((error) => this.logger.error(`Exporting stopped: ${error}`))
      .finally(() => {
        this.draining = false;
      });
  }

  private async drain() {
    for (let next = await this.projectRepository.next(); next; next = await this.projectRepository.next()) {
      const { projectId, path: relative, folder, assetId } = next;
      await this.projectRepository.markCopying(projectId, relative);
      const abort = new AbortController();
      this.current = { projectId, path: relative, copied: 0, abort };
      try {
        const [asset] = await this.projectRepository.exportAssets(assetId ? [assetId] : []);
        if (!asset) {
          throw new Error('asset-gone');
        }
        const result = await copyVerified(asset.originalPath, this.file(folder, relative), {
          signal: abort.signal,
          expected: asset.external ? undefined : asset.checksum,
          onProgress: (bytes) => {
            if (this.current) {
              this.current.copied = bytes;
            }
          },
        });
        await this.projectRepository.markDone(projectId, relative, result.size, result.checksum);
        await this.placeLuts(folder, asset.profile);
        await this.writeManifest(projectId, folder);
      } catch (error) {
        if (!abort.signal.aborted) {
          const message = error instanceof Error ? error.message : String(error);
          this.logger.error(`Copying ${relative} into ${folder} failed: ${message}`);
          await this.projectRepository.markFailed(projectId, relative, message.includes('EEXIST') ? 'exists' : message);
        }
      } finally {
        this.current = undefined;
      }
    }
  }

  // the folders right under the root are the projects: new ones are registered, renamed ones followed by their
  // marker, the ones gone are marked missing (and come back if the folder does)
  private async sync(userId: string) {
    const entries = await readdir(this.root, { withFileTypes: true }).catch(() => []);
    const folders = entries
      .filter((entry) => entry.isDirectory() && isProjectFolderName(entry.name))
      .map((entry) => entry.name);
    const known = await this.projectRepository.all();
    const byId = new Map(known.map((project) => [project.id, project]));
    const seen = new Set<string>();
    for (const folder of folders) {
      const marked = await this.readMarker(folder);
      let project = marked && !seen.has(marked) ? byId.get(marked) : undefined;
      if (project && project.folder !== folder) {
        await this.projectRepository.setFolder(project.id, folder);
      }
      if (!project) {
        project = known.find((other) => other.folder === folder && !seen.has(other.id));
        project ??= await this.projectRepository.create(folder, userId);
        await this.writeMarker(folder, project.id);
      }
      seen.add(project.id);
      if (project.missingSince) {
        await this.projectRepository.setMissing(project.id, false);
      }
    }
    for (const project of known) {
      if (!seen.has(project.id) && !project.missingSince) {
        await this.projectRepository.setMissing(project.id, true);
      }
    }
  }

  private async requireProject(id: string) {
    const project = await this.projectRepository.get(id);
    if (!project) {
      throw new NotFoundException('project-not-found');
    }
    return project;
  }

  private async readMarker(folder: string): Promise<string | null> {
    try {
      const { id } = JSON.parse(await readFile(path.join(this.dir(folder), PROJECT_MARKER), 'utf8')) as {
        id?: unknown;
      };
      return typeof id === 'string' ? id : null;
    } catch {
      return null;
    }
  }

  private async writeMarker(folder: string, id: string) {
    await writeFile(path.join(this.dir(folder), PROJECT_MARKER), `${JSON.stringify({ id })}\n`);
  }

  // the LUTs for log footage, once per project (they belong to the camera maker, see LUT_DIR)
  private async placeLuts(folder: string, profile: string | null) {
    if (!profile || !isColorProfile(profile)) {
      return;
    }
    const listed = await readdir(path.join(LUT_DIR, profile)).catch(() => [] as string[]);
    const names = listed.filter((name) => isSafeLutName(name));
    if (names.length === 0) {
      return;
    }
    await mkdir(path.join(this.dir(folder), PROJECT_LUT_DIR), { recursive: true });
    for (const name of names) {
      const target = path.join(this.dir(folder), PROJECT_LUT_DIR, name);
      if ((await sizeOf(target)) === null) {
        await copyFile(path.join(LUT_DIR, profile, name), target);
      }
    }
  }

  // 素材清单.csv: every copy, what it is a copy of and its checksum (with a BOM, so Excel reads it as UTF-8)
  private async writeManifest(projectId: string, folder: string) {
    const rows = await this.projectRepository.manifest(projectId);
    const lines = [
      ['文件', '照片库资源ID', '原文件名', '拍摄时间', '大小(字节)', 'SHA1', '导出时间'].join(','),
      ...rows.map((row) =>
        [
          row.path,
          row.assetId ?? '',
          row.originalFileName ?? '',
          row.localDateTime ? row.localDateTime.toISOString().slice(0, 19).replace('T', ' ') : '',
          String(row.size),
          row.checksum?.toString('hex') ?? '',
          row.doneAt ? row.doneAt.toISOString() : '',
        ]
          .map((cell) => csvCell(cell))
          .join(','),
      ),
    ];
    const target = path.join(this.dir(folder), PROJECT_MANIFEST);
    await writeFile(`${target}${PART_SUFFIX}`, `\u{FEFF}${lines.join('\r\n')}\r\n`);
    await rename(`${target}${PART_SUFFIX}`, target);
  }

  // files there that this service did not copy (hidden folders such as a Python venv are left out of the count,
  // and so is LUT: the LUTs put there with log footage are not files of the edit)
  private async countOthers(
    dir: string,
    tracked: Set<string>,
    prefix: string,
    budget: { left: number },
  ): Promise<number> {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    let count = 0;
    for (const entry of entries) {
      if (budget.left-- <= 0 || entry.name.startsWith('.')) {
        continue;
      }
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (relative === PROJECT_LUT_DIR) {
          continue;
        }
        count += await this.countOthers(path.join(dir, entry.name), tracked, relative, budget);
      } else if (!tracked.has(relative) && relative !== PROJECT_MANIFEST && !entry.name.endsWith(PART_SUFFIX)) {
        count++;
      }
    }
    return count;
  }

  private async removeParts(dir: string) {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await this.removeParts(full);
      } else if (entry.name.endsWith(PART_SUFFIX)) {
        await rm(full, { force: true });
      }
    }
  }
}
