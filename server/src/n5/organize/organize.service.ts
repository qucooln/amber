import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { constants } from 'node:fs';
import { access, mkdir, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { OnEvent } from 'src/decorators.js';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { ImmichWorker, JobName } from 'src/enum.js';
import { fingerprintFile } from 'src/n5/organize/fingerprint.js';
import { N5FootageLock } from 'src/n5/organize/footage-lock.js';
import {
  dropName,
  dropOldNames,
  linkAll,
  moveFolder,
  pathExists,
  sameFile,
  type NamePair,
} from 'src/n5/organize/organize-fs.js';
import {
  RECYCLE_DAYS,
  RECYCLE_FOLDER,
  UPLOAD_STAGING,
  companionsOf,
  isInRecycle,
  isSameOrInside,
  recycleBatch,
  renamedFile,
  rootOf,
  validateName,
  type OrganizeError,
} from 'src/n5/organize/organize-paths.js';
import {
  FolderCreateDto,
  FolderNode,
  FolderTreeDto,
  OrganizeDeleteDto,
  OrganizeMoveDto,
  OrganizeRenameDto,
  OrganizeResponseDto,
  OrganizeResultDto,
  RecycleIdsDto,
  RecycleItemDto,
} from 'src/n5/organize/organize.dto.js';
import { MoveEntry, MoveKind, N5OrganizeRepository } from 'src/n5/organize/organize.repository.js';
import { N5SpaceRepository, SpaceRow } from 'src/n5/space.repository.js';
import type { ArgOf } from 'src/repositories/event.repository.js';
import { JobRepository } from 'src/repositories/job.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';

const MAX_DEPTH = 24;

type Space = SpaceRow & { libraryId: string; roots: string[] };
type Clip = { id: string; originalPath: string };

// a plain move, a delete (into the recycle folder, the clips into the trash) or a restore (back out of both)
type MoveMode = 'move' | 'trash' | 'untrash';
const FILE_KIND = { move: 'file', trash: 'delete', untrash: 'restore' } as const;
const FOLDER_KIND = { move: 'folder', trash: 'delete-folder', untrash: 'restore-folder' } as const;
const STATE_OF = { move: {}, trash: { trash: true }, untrash: { untrash: true } } as const;
const MODE_OF_KIND: Partial<Record<MoveKind, MoveMode>> = {
  delete: 'trash',
  'delete-folder': 'trash',
  restore: 'untrash',
  'restore-folder': 'untrash',
};
const FOLDER_KINDS = new Set<MoveKind>(['folder', 'delete-folder', 'restore-folder']);

const errorOf = (error: unknown): OrganizeError => {
  switch ((error as NodeJS.ErrnoException)?.code) {
    case 'EEXIST':
    case 'ENOTEMPTY': {
      return 'exists';
    }
    case 'ENOENT': {
      return 'source-missing';
    }
    case 'EXDEV': {
      return 'cross-folder';
    }
    default: {
      return 'failed';
    }
  }
};

const isWritable = async (target: string) => {
  try {
    const stats = await stat(target);
    if (!stats.isDirectory() || (stats.mode & 0o222) === 0) {
      return false;
    }
    await access(target, constants.W_OK);
    return true;
  } catch {
    return false;
  }
};

const isFolder = async (target: string) => {
  const stats = await stat(target).catch(() => null);
  return stats?.isDirectory() ?? false;
};

// n5: organizing footage folders from the web, and linking back footage moved in the file explorer.
// The smallest unit that is done completely or not at all is one clip with its companions (or one folder);
// several clips are several units, each reported on its own.
@Injectable()
export class N5OrganizeService {
  constructor(
    private repository: N5OrganizeRepository,
    private spaceRepository: N5SpaceRepository,
    private lock: N5FootageLock,
    private jobRepository: JobRepository,
    private logger: LoggingRepository,
  ) {
    this.logger.setContext(N5OrganizeService.name);
  }

  private async requireSpace(auth: AuthDto, spaceId: string): Promise<Space> {
    const space = await this.spaceRepository.getForMember(spaceId, auth.user.id);
    if (!space) {
      throw new ForbiddenException('Not a member of this footage space');
    }
    if (!space.libraryId) {
      throw new BadRequestException('This footage space has no library');
    }
    return { ...space, libraryId: space.libraryId, roots: space.folders.map((folder) => folder.path) };
  }

  // ---- what is on disk ----

  async tree(auth: AuthDto, spaceId: string): Promise<FolderTreeDto> {
    const space = await this.requireSpace(auth, spaceId);
    return {
      roots: await Promise.all(
        space.folders.map(async ({ label, path: root }) => ({
          label,
          path: root,
          children: await this.readTree(root, 0),
        })),
      ),
    };
  }

  // real folders, empty ones too; hidden and NAS system folders left out (the scan skips them as well)
  private async readTree(folder: string, depth: number): Promise<FolderNode[]> {
    if (depth >= MAX_DEPTH) {
      return [];
    }
    const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
    const folders = entries
      .filter((entry) => entry.isDirectory() && validateName(entry.name) === null)
      .map((entry) => entry.name)
      .toSorted((a, b) => a.localeCompare(b, 'zh'));
    return Promise.all(
      folders.map(async (name) => {
        const child = path.join(folder, name);
        return { name, path: child, children: await this.readTree(child, depth + 1) };
      }),
    );
  }

  // ---- organizing ----

  async createFolder(auth: AuthDto, spaceId: string, { parent, name }: FolderCreateDto): Promise<OrganizeResultDto> {
    const space = await this.requireSpace(auth, spaceId);
    const target = path.join(parent, name);
    const result = { kind: 'folder' as const, path: target, to: target };
    const invalid = validateName(name) ?? (rootOf(space.roots, parent) ? null : 'not-in-space');
    if (invalid) {
      return { ...result, ok: false, error: invalid };
    }
    return this.lock.exclusive(space.libraryId, async () => {
      if (!(await isFolder(parent))) {
        return { ...result, ok: false, error: 'target-missing' as const };
      }
      try {
        // fails when the name is taken
        await mkdir(target);
        return { ...result, ok: true };
      } catch (error) {
        return { ...result, ok: false, error: errorOf(error) };
      }
    });
  }

  async move(auth: AuthDto, spaceId: string, dto: OrganizeMoveDto): Promise<OrganizeResponseDto> {
    const space = await this.requireSpace(auth, spaceId);
    const { target } = dto;
    // the target as given (no "..", inside a footage folder), before any path is put together from it
    if (!rootOf(space.roots, target)) {
      return {
        results: [
          ...dto.folders.map((folder) => ({ kind: 'folder' as const, path: folder, to: target })),
          ...dto.assetIds.map((id) => ({ kind: 'file' as const, id, path: '', to: target })),
        ].map((result) => ({ ...result, ok: false, error: 'not-in-space' as const })),
      };
    }
    return this.lock.exclusive(space.libraryId, async () => {
      // one unit after the other
      const folderResults = await Array.fromAsync(dto.folders, (folder) =>
        this.moveFolderUnit(space, auth, folder, path.join(target, path.basename(folder))),
      );
      // read again inside the lock: what was asked for may have moved meanwhile
      const found = await this.repository.footageAssets(space.ownerUserId, dto.assetIds);
      const clips = new Map(found.map((clip) => [clip.id, clip]));
      const fileResults = await Array.fromAsync(dto.assetIds, (id): Promise<OrganizeResultDto> | OrganizeResultDto => {
        const clip = clips.get(id);
        return clip
          ? this.moveFileUnit(space, auth, clip, path.join(target, path.basename(clip.originalPath)))
          : { kind: 'file', id, path: '', to: target, ok: false, error: 'source-missing' };
      });
      return { results: [...folderResults, ...fileResults] };
    });
  }

  async rename(
    auth: AuthDto,
    spaceId: string,
    { assetId, folder, name }: OrganizeRenameDto,
  ): Promise<OrganizeResultDto> {
    const space = await this.requireSpace(auth, spaceId);
    const invalid = validateName(name);
    return this.lock.exclusive(space.libraryId, async () => {
      if (folder !== undefined) {
        const to = path.join(path.dirname(folder), name);
        return invalid
          ? { kind: 'folder', path: folder, to, ok: false, error: invalid }
          : this.moveFolderUnit(space, auth, folder, to);
      }
      const [clip] = await this.repository.footageAssets(space.ownerUserId, [assetId!]);
      if (!clip) {
        return { kind: 'file', id: assetId, path: '', to: name, ok: false, error: 'source-missing' };
      }
      const from = clip.originalPath;
      const to = path.join(path.dirname(from), renamedFile(path.basename(from), name));
      return invalid
        ? { kind: 'file', id: clip.id, path: from, to, ok: false, error: invalid }
        : this.moveFileUnit(space, auth, clip, to);
    });
  }

  private checkMove(space: Space, from: string, to: string): OrganizeError | null {
    const rootFrom = rootOf(space.roots, from);
    const rootTo = rootOf(space.roots, to);
    if (!rootFrom || !rootTo) {
      return 'not-in-space';
    }
    // a hard link or a rename cannot cross file systems; one footage folder is one file system
    return rootFrom === rootTo ? null : 'cross-folder';
  }

  // one clip with its companions: 1) log the move 2) give every file its new name 3) in one transaction, update
  // the path in the database, drop the old names and close the log entry. A crash leaves files with one or two
  // names, never none; recover() decides from the path the database has.
  private async moveFileUnit(
    space: Space,
    auth: AuthDto,
    clip: Clip,
    to: string,
    mode: MoveMode = 'move',
  ): Promise<OrganizeResultDto> {
    const from = clip.originalPath;
    const result = { kind: 'file' as const, id: clip.id, path: from, to };
    const invalid = this.checkMove(space, from, to);
    if (invalid) {
      return { ...result, ok: false, error: invalid };
    }
    if (from === to) {
      return { ...result, ok: true };
    }
    if (!(await isFolder(path.dirname(to)))) {
      return { ...result, ok: false, error: 'target-missing' };
    }

    const folder = path.dirname(from);
    const siblings = await readdir(folder).catch(() => []);
    const pairs: NamePair[] = [
      { from, to },
      ...companionsOf(path.basename(from), siblings).map((name) => ({
        from: path.join(folder, name),
        to: path.join(path.dirname(to), renamedFile(name, path.basename(to), path.basename(from))),
      })),
    ];
    const entry = {
      spaceId: space.id,
      userId: auth.user.id,
      assetId: clip.id,
      kind: FILE_KIND[mode],
      fromPath: from,
      toPath: to,
      companions: pairs.slice(1),
    };
    const moveId = await this.repository.startMove(entry);

    try {
      await linkAll(pairs);
    } catch (error) {
      await this.repository.finishMove(moveId, 'failed', String(error));
      return { ...result, ok: false, error: errorOf(error) };
    }

    try {
      await this.repository.transaction(async (trx) => {
        await this.repository.updatePaths(trx, [{ id: clip.id, originalPath: to }], STATE_OF[mode]);
        await dropOldNames(pairs);
        await this.repository.finishMove(moveId, 'done', undefined, trx);
      });
      return { ...result, ok: true };
    } catch (error) {
      this.logger.error(`Moving ${from} to ${to} failed, putting it right: ${error}`);
      const moved = await this.recoverMove({
        ...entry,
        id: moveId,
        ownerUserId: space.ownerUserId,
        libraryId: space.libraryId,
      }).catch(() => false);
      return moved ? { ...result, ok: true } : { ...result, ok: false, error: 'failed' };
    }
  }

  // one folder: one rename on disk (the whole tree at once), then one transaction for the paths below it
  private async moveFolderUnit(
    space: Space,
    auth: AuthDto,
    from: string,
    to: string,
    mode: MoveMode = 'move',
  ): Promise<OrganizeResultDto> {
    const result = { kind: 'folder' as const, path: from, to };
    const invalid =
      this.checkMove(space, from, to) ??
      (space.roots.includes(from) ? 'not-in-space' : null) ??
      (isSameOrInside(from, to) && from !== to ? 'into-itself' : null);
    if (invalid) {
      return { ...result, ok: false, error: invalid };
    }
    if (from === to) {
      return { ...result, ok: true };
    }
    if (!(await isFolder(from))) {
      return { ...result, ok: false, error: 'source-missing' };
    }
    if (!(await isFolder(path.dirname(to)))) {
      return { ...result, ok: false, error: 'target-missing' };
    }

    const entry = {
      spaceId: space.id,
      userId: auth.user.id,
      assetId: null,
      kind: FOLDER_KIND[mode],
      fromPath: from,
      toPath: to,
      companions: [],
    };
    const moveId = await this.repository.startMove(entry);
    try {
      await moveFolder(from, to);
    } catch (error) {
      await this.repository.finishMove(moveId, 'failed', String(error));
      return { ...result, ok: false, error: errorOf(error) };
    }
    try {
      await this.repository.transaction(async (trx) => {
        await this.updateFolderPaths(trx, space.ownerUserId, from, to, mode);
        await this.repository.finishMove(moveId, 'done', undefined, trx);
      });
      return { ...result, ok: true };
    } catch (error) {
      this.logger.error(`Moving folder ${from} to ${to}: the database update failed, retrying: ${error}`);
      const moved = await this.recoverMove({
        ...entry,
        id: moveId,
        ownerUserId: space.ownerUserId,
        libraryId: space.libraryId,
      }).catch(() => false);
      return moved ? { ...result, ok: true } : { ...result, ok: false, error: 'failed' };
    }
  }

  private async updateFolderPaths(
    trx: Parameters<Parameters<N5OrganizeRepository['transaction']>[0]>[0],
    ownerUserId: string,
    from: string,
    to: string,
    mode: MoveMode = 'move',
  ) {
    const clips = await this.repository.assetsUnder(ownerUserId, from);
    await this.repository.updatePaths(
      trx,
      clips.map(({ id, originalPath }) => ({ id, originalPath: `${to}${originalPath.slice(from.length)}` })),
      STATE_OF[mode],
    );
  }

  // ---- deleting: into the recycle folder for 30 days, then gone ----

  async remove(auth: AuthDto, spaceId: string, dto: OrganizeDeleteDto): Promise<OrganizeResponseDto> {
    const space = await this.requireSpace(auth, spaceId);
    return this.lock.exclusive(space.libraryId, async () => {
      // one recycle folder per delete; the same moment for every unit of it
      const now = new Date();
      const recycled = async (from: string) => {
        const root = rootOf(space.roots, from);
        if (!root || from === root || isInRecycle(from)) {
          return null;
        }
        const to = path.join(recycleBatch(root, now), path.relative(root, from));
        await mkdir(path.dirname(to), { recursive: true });
        return to;
      };

      const folderResults = await Array.fromAsync(dto.folders, async (folder): Promise<OrganizeResultDto> => {
        const to = await recycled(folder);
        return to
          ? this.moveFolderUnit(space, auth, folder, to, 'trash')
          : { kind: 'folder', path: folder, to: folder, ok: false, error: 'not-in-space' };
      });
      const found = await this.repository.footageAssets(space.ownerUserId, dto.assetIds);
      const clips = new Map(found.map((clip) => [clip.id, clip]));
      const fileResults = await Array.fromAsync(dto.assetIds, async (id): Promise<OrganizeResultDto> => {
        const clip = clips.get(id);
        if (!clip) {
          return { kind: 'file', id, path: '', to: '', ok: false, error: 'source-missing' };
        }
        const to = await recycled(clip.originalPath);
        return to
          ? this.moveFileUnit(space, auth, clip, to, 'trash')
          : { kind: 'file', id, path: clip.originalPath, to: '', ok: false, error: 'not-in-space' };
      });
      return { results: [...folderResults, ...fileResults] };
    });
  }

  // after RECYCLE_DAYS: the records (and their thumbnails) go through upstream's asset deletion, which leaves the
  // original alone (deleteOnDisk: false), then this deletes the files of that day. Only ever inside the recycle folder.
  async purgeRecycle(now = new Date()) {
    const cutoff = new Date(now.getTime() - RECYCLE_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    for (const space of await this.repository.allSpaces()) {
      for (const root of space.folders) {
        // a footage folder mounted read-only (once the footage is in the photo library) is left as it is
        if (!(await isWritable(root))) {
          continue;
        }
        const base = path.join(root, RECYCLE_FOLDER);
        const names = await readdir(base).catch(() => [] as string[]);
        const days = names.filter((name) => /^\d{4}-\d{2}-\d{2}$/.test(name) && name < cutoff);
        for (const day of days) {
          const folder = path.join(base, day);
          const purge = async () => {
            const clips = await this.repository.assetsUnder(space.ownerUserId, folder);
            await this.jobRepository.queueAll(
              clips.map(({ id }) => ({ name: JobName.AssetDelete, data: { id, deleteOnDisk: false } })),
            );
            await rm(folder, { recursive: true, force: true });
            const moveId = await this.repository.startMove({
              spaceId: space.id,
              userId: null,
              assetId: null,
              kind: 'purge',
              fromPath: folder,
              toPath: '',
              companions: [],
            });
            await this.repository.finishMove(moveId, 'done');
            this.logger.log(`Emptied ${folder} from the footage recycle folder (${clips.length} clip(s))`);
          };
          await (space.libraryId ? this.lock.exclusive(space.libraryId, purge) : purge());
        }
        await this.dropStaleUploads(path.join(root, UPLOAD_STAGING), now);
      }
    }
  }

  // uploads that broke off without cleaning up (the server stopped): staging files older than a day
  private async dropStaleUploads(staging: string, now: Date) {
    const names = await readdir(staging).catch(() => [] as string[]);
    for (const name of names) {
      const file = path.join(staging, name);
      const stats = name.endsWith('.part') ? await stat(file).catch(() => null) : null;
      if (!stats || now.getTime() - stats.mtimeMs <= 24 * 60 * 60 * 1000) {
        continue;
      }
      await rm(file, { force: true });
      this.logger.log(`Removed the leftover upload ${file}`);
    }
  }

  // ---- the recycle folder ----

  // the day of the recycle folder it is in decides when it is emptied
  private purgeDate(recyclePath: string) {
    const day = recyclePath.split(path.sep).find((part) => /^\d{4}-\d{2}-\d{2}$/.test(part));
    if (!day) {
      return '';
    }
    const date = new Date(`${day}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + RECYCLE_DAYS);
    return date.toISOString().slice(0, 10);
  }

  private async clipIdsUnder(ownerUserId: string, folder: string) {
    const clips = await this.repository.assetsUnder(ownerUserId, folder);
    return clips.map((clip) => clip.id);
  }

  private async sizeOf(target: string) {
    const stats = await stat(target);
    return stats.size;
  }

  private async deletedById(spaceId: string, ids: string[]) {
    const entries = await this.repository.deletedEntries(spaceId, ids);
    return new Map(entries.map((entry) => [entry.id, entry]));
  }

  async recycle(auth: AuthDto, spaceId: string): Promise<RecycleItemDto[]> {
    const space = await this.requireSpace(auth, spaceId);
    const items: RecycleItemDto[] = [];
    for (const entry of await this.repository.deletedEntries(space.id)) {
      // restored or emptied since
      if (!(await pathExists(entry.toPath))) {
        continue;
      }
      const isFolderEntry = entry.kind === 'delete-folder';
      const summary = isFolderEntry
        ? await this.repository.summaryUnder(space.ownerUserId, entry.toPath)
        : { count: 1, size: await this.sizeOf(entry.toPath), firstId: entry.assetId };
      items.push({
        id: entry.id,
        kind: isFolderEntry ? 'folder' : 'file',
        name: path.basename(entry.fromPath),
        originalPath: entry.fromPath,
        deletedAt: entry.createdAt,
        purgeAt: this.purgeDate(entry.toPath),
        assetId: summary.firstId,
        count: summary.count,
        size: summary.size,
      });
    }
    return items;
  }

  // back to where it was (its folder is made again if it is gone); nothing there is replaced
  async restore(auth: AuthDto, spaceId: string, { ids }: RecycleIdsDto): Promise<OrganizeResponseDto> {
    const space = await this.requireSpace(auth, spaceId);
    return this.lock.exclusive(space.libraryId, async () => {
      const entries = await this.deletedById(space.id, ids);
      const results = await Array.fromAsync(ids, async (id): Promise<OrganizeResultDto> => {
        const entry = entries.get(id);
        const kind = entry?.kind === 'delete-folder' ? 'folder' : 'file';
        if (!entry || !(await pathExists(entry.toPath))) {
          return { kind, path: entry?.toPath ?? '', to: entry?.fromPath ?? '', ok: false, error: 'source-missing' };
        }
        if (!rootOf(space.roots, entry.fromPath)) {
          return { kind, path: entry.toPath, to: entry.fromPath, ok: false, error: 'not-in-space' };
        }
        await mkdir(path.dirname(entry.fromPath), { recursive: true });
        if (kind === 'folder') {
          return this.moveFolderUnit(space, auth, entry.toPath, entry.fromPath, 'untrash');
        }
        const clip = entry.assetId ? await this.repository.assetPath(entry.assetId) : undefined;
        if (!clip || clip.originalPath !== entry.toPath) {
          return { kind, path: entry.toPath, to: entry.fromPath, ok: false, error: 'source-missing' };
        }
        return this.moveFileUnit(
          space,
          auth,
          { id: entry.assetId!, originalPath: clip.originalPath },
          entry.fromPath,
          'untrash',
        );
      });
      return { results };
    });
  }

  // gone for good now instead of after 30 days (asked twice in the web)
  async purgeNow(auth: AuthDto, spaceId: string, { ids }: RecycleIdsDto): Promise<OrganizeResponseDto> {
    const space = await this.requireSpace(auth, spaceId);
    return this.lock.exclusive(space.libraryId, async () => {
      const entries = await this.deletedById(space.id, ids);
      const results = await Array.fromAsync(ids, async (id): Promise<OrganizeResultDto> => {
        const entry = entries.get(id);
        const kind = entry?.kind === 'delete-folder' ? 'folder' : 'file';
        const paths = entry ? [entry.toPath, ...entry.companions.map((pair) => pair.to)] : [];
        // only ever inside the recycle folder of this space
        if (
          !entry ||
          !(await pathExists(entry.toPath)) ||
          paths.some((target) => !isInRecycle(target) || !rootOf(space.roots, target))
        ) {
          return { kind, path: entry?.toPath ?? '', to: '', ok: false, error: 'source-missing' };
        }
        const clipIds = kind === 'folder' ? await this.clipIdsUnder(space.ownerUserId, entry.toPath) : [entry.assetId!];
        await this.jobRepository.queueAll(
          clipIds.map((clipId) => ({ name: JobName.AssetDelete, data: { id: clipId, deleteOnDisk: false } })),
        );
        for (const target of paths) {
          await rm(target, { recursive: true, force: true });
        }
        const moveId = await this.repository.startMove({
          spaceId: space.id,
          userId: auth.user.id,
          assetId: entry.assetId,
          kind: 'purge',
          fromPath: entry.toPath,
          toPath: '',
          companions: [],
        });
        await this.repository.finishMove(moveId, 'done');
        return { kind, path: entry.toPath, to: '', ok: true };
      });
      return { results };
    });
  }

  // ---- unfinished moves (a crash, or a failed database update) ----

  @OnEvent({ name: 'AppBootstrap', workers: [ImmichWorker.Api] })
  onBootstrap() {
    void this.recoverAll().catch((error) => this.logger.error(`Finishing unfinished footage moves failed: ${error}`));
  }

  async recoverAll() {
    for (const entry of await this.repository.pendingMoves()) {
      const run = () => this.recoverMove(entry);
      const moved = await (entry.libraryId ? this.lock.exclusive(entry.libraryId, run) : run()).catch((error) => {
        this.logger.error(`Could not finish moving ${entry.fromPath}: ${error}`);
        return null;
      });
      if (moved !== null) {
        this.logger.log(`Unfinished move of ${entry.fromPath} ${moved ? 'completed' : 'undone'}`);
      }
    }
  }

  // makes disk and database agree again; true when the move ended up done, false when it was undone
  async recoverMove(entry: MoveEntry): Promise<boolean> {
    const pairs: NamePair[] = [{ from: entry.fromPath, to: entry.toPath }, ...entry.companions];
    const mode = MODE_OF_KIND[entry.kind] ?? 'move';

    if (FOLDER_KINDS.has(entry.kind)) {
      const atNew = await pathExists(entry.toPath);
      const atOld = await pathExists(entry.fromPath);
      if (atNew && !atOld) {
        await this.repository.transaction(async (trx) => {
          await this.updateFolderPaths(trx, entry.ownerUserId, entry.fromPath, entry.toPath, mode);
          await this.repository.finishMove(entry.id, 'done', undefined, trx);
        });
        return true;
      }
      await this.repository.finishMove(entry.id, 'failed', 'the folder was not moved');
      return false;
    }

    const current = entry.assetId ? await this.repository.assetPath(entry.assetId) : undefined;
    const done = current?.originalPath === entry.toPath;
    for (const pair of pairs) {
      const [atOld, atNew] = await Promise.all([pathExists(pair.from), pathExists(pair.to)]);
      if (atOld && atNew && (await sameFile(pair.from, pair.to))) {
        // two names of one file: keep the one the database has
        await (done ? dropName(pair.from, pair.to) : dropName(pair.to, pair.from));
      }
    }
    const mainAtNew = await pathExists(entry.toPath);
    const mainAtOld = await pathExists(entry.fromPath);
    if (!done && mainAtNew && !mainAtOld && entry.assetId && current) {
      // the old name was dropped but the database update was lost
      await this.repository.transaction(async (trx) => {
        await this.repository.updatePaths(trx, [{ id: entry.assetId!, originalPath: entry.toPath }], STATE_OF[mode]);
        await this.repository.finishMove(entry.id, 'done', undefined, trx);
      });
      return true;
    }
    await this.repository.finishMove(entry.id, done ? 'done' : 'failed', done ? undefined : 'undone');
    return done;
  }

  // ---- footage moved in the file explorer ----

  // runs inside a scan of the library (LibraryService): new files that are a missing clip of the space come back
  // as that clip (same id: collections, rating, notes kept) instead of being imported again
  async claimMoved(libraryId: string, paths: string[]): Promise<Set<string>> {
    const claimed = new Set<string>();
    const space = paths.length > 0 ? await this.repository.spaceForLibrary(libraryId) : undefined;
    if (!space) {
      return claimed;
    }

    const clips = await this.repository.libraryAssets(space.ownerUserId);
    const missing = new Set<string>();
    for (const clip of clips) {
      // deleted footage (in the recycle folder, or already emptied from it) never comes back this way
      if (isInRecycle(clip.originalPath)) {
        continue;
      }
      if (clip.isOffline || !(await pathExists(clip.originalPath))) {
        missing.add(clip.id);
      }
    }
    if (missing.size === 0) {
      return claimed;
    }

    for (const newPath of paths) {
      const fingerprint = await fingerprintFile(newPath).catch(() => null);
      if (!fingerprint) {
        continue;
      }
      const matches = await this.repository.matchingFingerprints(space.ownerUserId, fingerprint);
      const candidates = matches.filter((id) => missing.has(id));
      if (candidates.length === 1) {
        const [id] = candidates;
        const before = clips.find((clip) => clip.id === id)?.originalPath ?? '';
        await this.repository.transaction(async (trx) => {
          await this.repository.relink(trx, id, newPath);
          const moveId = await this.repository.startMove(
            {
              spaceId: space.id,
              userId: null,
              assetId: id,
              kind: 'relink',
              fromPath: before,
              toPath: newPath,
              companions: [],
            },
            trx,
          );
          await this.repository.finishMove(moveId, 'done', undefined, trx);
        });
        missing.delete(id);
        claimed.add(newPath);
        this.logger.log(`Footage moved outside N5 linked back: ${before} -> ${newPath}`);
      } else if (candidates.length > 1) {
        await this.repository.recordConflict(space.id, newPath, candidates);
      }
    }
    return claimed;
  }

  // v4 queues imports while streaming the library diff. A batch could relink a moved
  // file before the diff marks its old path offline by asset ID. Run the diff alone
  // for footage spaces. Ordinary external libraries have no relinking or organizer.
  async whileDiffing<T>(libraryId: string, work: () => Promise<T>) {
    return (await this.repository.spaceForLibrary(libraryId)) ? this.lock.exclusive(libraryId, work) : work();
  }

  whileScanning<T>(libraryId: string, work: () => Promise<T>) {
    return this.lock.whileScanning(libraryId, work);
  }

  // ---- fingerprints ----

  @OnEvent({ name: 'AssetMetadataExtracted', workers: [ImmichWorker.Microservices] })
  async onAssetMetadataExtracted({ assetId }: ArgOf<'AssetMetadataExtracted'>) {
    // never fail upstream's metadata job; missing fingerprints are made on the next start
    await this.fingerprint(assetId).catch((error) => this.logger.warn(`Could not fingerprint ${assetId}: ${error}`));
  }

  @OnEvent({ name: 'AppBootstrap', workers: [ImmichWorker.Microservices] })
  onMicroservicesBootstrap() {
    void this.backfillFingerprints().catch((error) => this.logger.error(`Fingerprint backfill failed: ${error}`));
    // the recycle folder is emptied of what is older than 30 days: a while after start, then daily
    const purge = () =>
      void this.purgeRecycle().catch((error) => this.logger.error(`Emptying the recycle failed: ${error}`));
    setTimeout(purge, 10 * 60 * 1000).unref();
    setInterval(purge, 24 * 60 * 60 * 1000).unref();
  }

  async fingerprint(assetId: string) {
    const clip = await this.repository.assetPath(assetId);
    const owners = await this.repository.spaceOwnerIds();
    if (!clip || clip.deletedAt || !owners.has(clip.ownerId)) {
      return;
    }
    await this.repository.saveFingerprint(assetId, await fingerprintFile(clip.originalPath));
  }

  async backfillFingerprints() {
    const owners = await this.repository.spaceOwnerIds();
    const clips = await this.repository.withoutFingerprint([...owners]);
    let done = 0;
    for (const { id, originalPath } of clips) {
      try {
        await this.repository.saveFingerprint(id, await fingerprintFile(originalPath));
        done++;
      } catch (error) {
        this.logger.warn(`Could not fingerprint ${originalPath}: ${error}`);
      }
    }
    if (clips.length > 0) {
      this.logger.log(`Fingerprinted ${done} of ${clips.length} footage clip(s)`);
    }
  }
}
