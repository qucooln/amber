import { ConflictException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { StorageCore } from 'src/cores/storage.core.js';
import { AssetMediaStatus } from 'src/dtos/asset-media-response.dto.js';
import { AssetMediaCreateDto } from 'src/dtos/asset-media.dto.js';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { StorageFolder } from 'src/enum.js';
import { cameraTime, cameraTimeOf, zoneOf } from 'src/n5/library/camera-time.js';
import { N5CameraTimeService } from 'src/n5/library/camera-time.service.js';
import { cloneVerified, sha1File } from 'src/n5/migrate/migrate-copy.js';
import {
  MigratePhase,
  MigrateProgressDto,
  MigrateReportDto,
  MigrateStatusDto,
  MigrateVerifyDto,
} from 'src/n5/migrate/migrate.dto.js';
import {
  CameraNamedRow,
  FootageAssetRow,
  MigrationRow,
  N5MigrateRepository,
} from 'src/n5/migrate/migrate.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { TrashRepository } from 'src/repositories/trash.repository.js';
import { UserRepository } from 'src/repositories/user.repository.js';
import { AlbumService } from 'src/services/album.service.js';
import { AssetMediaService } from 'src/services/asset-media.service.js';

const isMoved = (row: MigrationRow) => row.status === 'copied' || row.status === 'existing';

// DJI Mimo exports a clip as Video_<n>_DJI_<time>_<number>_D_MP4_..._video_original.mp4: the same clip, named after it
export const isRenamedCameraClip = (libraryName: string, cameraName: string) =>
  libraryName !== cameraName &&
  cameraTimeOf(cameraName) !== undefined &&
  libraryName.includes(cameraName.slice(0, cameraName.lastIndexOf('.')));

// a DJI clip whose capture time is not its wall clock yet (see camera-time.ts): the wall clock it should have
const wrongTime = ({ originalFileName, localDateTime, dateTimeOriginal, timeZone }: CameraNamedRow) => {
  const wanted = cameraTime(originalFileName, dateTimeOriginal);
  return wanted && (localDateTime.toISOString().slice(0, 23) !== wanted.local || timeZone !== zoneOf(wanted.offset))
    ? wanted.local
    : undefined;
};

const sum = (list: MigrationRow[]) => ({ count: list.length, bytes: list.reduce((total, row) => total + row.size, 0) });

const idle = (): MigrateProgressDto => ({
  phase: 'idle',
  done: 0,
  total: 0,
  bytesDone: 0,
  bytesTotal: 0,
  current: null,
  last: null,
});

// n5: moving the footage into the photo library (an admin, for the spaces they are in). Plan: the sha1 of every clip,
// matched against the photo library. Start: the clips it does not have are copied in (cloned where the disk can, checked
// against the plan) and handed to upstream's upload, the same code as an upload from the web; Mimo copies get their
// camera name back; DJI clips the time of their name; the collections become albums. Nothing in the footage folder is
// changed; every clip has a row, so a stop goes on where it was, and the copies can be told apart to undo.
@Injectable()
export class N5MigrateService {
  private progress = idle();
  private controller?: AbortController;
  private lastVerify: MigrateVerifyDto | null = null;

  constructor(
    private migrateRepository: N5MigrateRepository,
    private userRepository: UserRepository,
    private trashRepository: TrashRepository,
    private assetMediaService: AssetMediaService,
    private albumService: AlbumService,
    private cameraTimeService: N5CameraTimeService,
    private logger: LoggingRepository,
  ) {
    this.logger.setContext(N5MigrateService.name);
  }

  async status(auth: AuthDto): Promise<MigrateStatusDto> {
    return { progress: this.progress, report: await this.report(auth.user.id), verify: this.lastVerify };
  }

  plan(auth: AuthDto) {
    return this.run('planning', (signal) => this.makePlan(auth.user.id, signal));
  }

  start(auth: AuthDto) {
    return this.run('copying', (signal) => this.migrate(auth.user.id, signal));
  }

  verify(auth: AuthDto, deep: boolean) {
    return this.run('verifying', async (signal) => {
      this.lastVerify = await this.check(auth.user.id, deep, signal);
    });
  }

  cancel() {
    this.controller?.abort();
    return { cancelled: !!this.controller };
  }

  // the footage that is in the photo library leaves the footage pages (and comes back with show)
  async hide(auth: AuthDto, hidden: boolean) {
    const rows = await this.migrateRepository.rows(auth.user.id);
    const ids = rows.filter((row) => isMoved(row)).map(({ footageAssetId }) => footageAssetId);
    const changed = await this.migrateRepository.setFootageVisibility(ids, hidden ? 'hidden' : 'timeline');
    this.logger.log(`${hidden ? 'Hid' : 'Showed'} ${changed} footage clip(s) moved into the photo library`);
    return { changed };
  }

  private run(phase: MigratePhase, work: (signal: AbortSignal) => Promise<void>) {
    if (this.progress.phase !== 'idle') {
      throw new ConflictException(`busy-${this.progress.phase}`);
    }
    const controller = new AbortController();
    this.controller = controller;
    this.progress = { ...idle(), phase, last: this.progress.last };
    void work(controller.signal)
      .then(() => null)
      .catch((error: Error) => {
        this.logger.error(`Moving the footage (${phase}) stopped: ${error}`);
        return controller.signal.aborted ? 'cancelled' : (error.message ?? String(error));
      })
      .then((error) => {
        this.controller = undefined;
        this.progress = { ...idle(), last: { phase, finishedAt: new Date().toISOString(), error } };
      });
    return { started: phase };
  }

  private async makePlan(userId: string, signal: AbortSignal) {
    const footage = await this.migrateRepository.footage(userId);
    const rows = await this.migrateRepository.rows(userId);
    const done = new Set(rows.filter((row) => isMoved(row)).map((row) => row.footageAssetId));
    const todo = footage.filter(({ id }) => !done.has(id));
    this.progress.total = todo.length;
    this.progress.bytesTotal = todo.reduce((sum, { size }) => sum + size, 0);
    for (const asset of todo) {
      signal.throwIfAborted();
      this.progress.current = asset.originalFileName;
      const checksum = await sha1File(asset.originalPath, signal);
      const match = await this.migrateRepository.libraryByChecksum(userId, checksum);
      await this.migrateRepository.plan({
        footageAssetId: asset.id,
        userId,
        footagePath: asset.originalPath,
        fileName: asset.originalFileName,
        size: asset.size,
        checksum,
        // one in the trash is brought back on start (uploading it again would only find the one in the trash)
        status: match && !match.trashed ? 'existing' : 'planned',
        libraryAssetId: match?.id ?? null,
        libraryName: match?.originalFileName ?? null,
      });
      this.progress.done++;
      this.progress.bytesDone += asset.size;
    }
    this.logger.log(`Planned moving ${todo.length} footage clip(s) into the photo library`);
  }

  private async migrate(userId: string, signal: AbortSignal) {
    const auth = await this.authFor(userId);
    const assets = await this.migrateRepository.footage(userId);
    const footage = new Map(assets.map((asset) => [asset.id, asset]));
    const rows = await this.migrateRepository.rows(userId);
    const todo = rows.filter(({ status }) => status === 'planned' || status === 'failed');
    this.progress.total = todo.length;
    this.progress.bytesTotal = todo.reduce((sum, { size }) => sum + size, 0);

    const copied = new Set<string>();
    for (const row of todo) {
      signal.throwIfAborted();
      this.progress.current = row.fileName;
      try {
        if (row.libraryAssetId) {
          await this.trashRepository.restoreAll([row.libraryAssetId]);
          await this.migrateRepository.done(row.footageAssetId, 'existing', row.libraryAssetId);
        } else {
          const { id, status } = await this.copyIn(auth, row, footage.get(row.footageAssetId), signal);
          await this.migrateRepository.done(row.footageAssetId, status === 'copied' ? 'copied' : 'existing', id);
          if (status === 'copied') {
            copied.add(id);
          }
        }
      } catch (error) {
        if (signal.aborted) {
          throw error;
        }
        this.logger.warn(`Could not move ${row.footagePath}: ${error}`);
        await this.migrateRepository.failed(row.footageAssetId, (error as Error).message ?? String(error));
      }
      this.progress.done++;
      this.progress.bytesDone += row.size;
    }

    this.progress.current = null;
    const renamed = await this.renameBack(userId);
    await this.fixTimes(userId, renamed, copied);
    await this.makeAlbums(auth, userId);
    this.logger.log(`Moved ${copied.size} footage clip(s) into the photo library`);
  }

  private async copyIn(auth: AuthDto, row: MigrationRow, asset: FootageAssetRow | undefined, signal: AbortSignal) {
    if (!asset) {
      throw new Error('footage-gone');
    }
    const uuid = randomUUID();
    const folder = StorageCore.getNestedFolder(StorageFolder.Upload, auth.user.id, uuid);
    const target = path.join(folder, `${uuid}${path.extname(row.fileName)}`);
    await cloneVerified(row.footagePath, target, row.checksum, signal);
    const result = await this.assetMediaService.uploadAsset(
      auth,
      {
        fileCreatedAt: asset.fileCreatedAt,
        fileModifiedAt: asset.fileModifiedAt,
        filename: row.fileName,
        isFavorite: false,
      } as unknown as AssetMediaCreateDto,
      { uuid, checksum: row.checksum, originalPath: target, originalName: row.fileName, size: row.size },
    );
    return { id: result.id, status: result.status === AssetMediaStatus.CREATED ? 'copied' : 'existing' };
  }

  // Mimo copies in the photo library get the camera name of their clip
  private async renameBack(userId: string) {
    const renamed: string[] = [];
    for (const row of await this.migrateRepository.rows(userId)) {
      const { libraryAssetId, libraryName } = row;
      if (
        row.status !== 'existing' ||
        !libraryAssetId ||
        !libraryName ||
        row.renamedFrom ||
        !isRenamedCameraClip(libraryName, row.fileName)
      ) {
        continue;
      }
      await this.migrateRepository.rename(row.footageAssetId, libraryAssetId, libraryName, row.fileName);
      renamed.push(libraryAssetId);
    }
    return renamed;
  }

  // the copies get the time of their name when upstream has read them (N5CameraTimeService); the rest now: clips renamed
  // back, and DJI clips and live photos put in the photo library before (their time 8 hours early)
  private async fixTimes(userId: string, renamed: string[], copied: Set<string>) {
    const named = await this.migrateRepository.cameraNamed(userId);
    const wrong = named.filter((row) => !copied.has(row.id) && wrongTime(row) !== undefined);
    for (const id of new Set([...renamed, ...wrong.map(({ id }) => id)])) {
      await this.cameraTimeService.fix(id, { force: true });
    }
  }

  private async makeAlbums(auth: AuthDto, userId: string) {
    const rows = await this.migrateRepository.rows(userId);
    const libraryOf = new Map(
      rows
        .filter((row) => isMoved(row) && row.libraryAssetId)
        .map((row) => [row.footageAssetId, row.libraryAssetId as string]),
    );
    for (const collection of await this.migrateRepository.collections(userId)) {
      // photos in a collection are in the photo library already; footage goes by what it became
      const assetIds = [...new Set(collection.assetIds.map((id) => libraryOf.get(id) ?? id))];
      if (collection.albumId) {
        await this.albumService.addAssets(auth, collection.albumId, { ids: assetIds });
      } else {
        const album = await this.albumService.create(auth, { albumName: collection.name, assetIds });
        await this.migrateRepository.rememberAlbum(collection.id, album.id);
      }
    }
  }

  private async check(userId: string, deep: boolean, signal: AbortSignal): Promise<MigrateVerifyDto> {
    const rows = await this.migrateRepository.check(userId);
    const moved = await this.migrateRepository.rows(userId);
    const status = new Map(moved.map((row) => [row.footageAssetId, row.status]));
    this.progress.total = rows.length;
    this.progress.bytesTotal = rows.reduce((sum, { size }) => sum + size, 0);
    const problems: MigrateVerifyDto['problems'] = [];
    for (const row of rows) {
      signal.throwIfAborted();
      this.progress.current = row.fileName;
      const problem = await this.problemOf(row, status.get(row.footageAssetId), userId, deep, signal);
      if (problem) {
        problems.push({ fileName: row.fileName, problem });
      }
      this.progress.done++;
      this.progress.bytesDone += row.size;
    }

    const libraryOf = new Map(
      moved.filter((row) => row.libraryAssetId).map((row) => [row.footageAssetId, row.libraryAssetId]),
    );
    const albums: MigrateVerifyDto['albums'] = [];
    for (const collection of await this.migrateRepository.collections(userId)) {
      const expected = new Set(collection.assetIds.map((id) => libraryOf.get(id) ?? id));
      const inAlbum = collection.albumId
        ? new Set(await this.migrateRepository.albumAssetIds(collection.albumId))
        : new Set();
      albums.push({
        name: collection.name,
        expected: expected.size,
        inAlbum: [...expected].filter((id) => inAlbum.has(id)).length,
      });
    }
    return { checked: rows.length, deep, problems, albums };
  }

  private async problemOf(
    row: Awaited<ReturnType<N5MigrateRepository['check']>>[number],
    status: string | undefined,
    userId: string,
    deep: boolean,
    signal: AbortSignal,
  ) {
    if (status !== 'copied' && status !== 'existing') {
      return 'not-moved';
    }
    if (!row.libraryAssetId) {
      return 'missing';
    }
    if (row.deletedAt) {
      return 'trashed';
    }
    if (row.ownerId !== userId) {
      return 'owner';
    }
    if (!row.libraryChecksum?.equals(row.checksum)) {
      return 'checksum';
    }
    if (row.librarySize !== null && row.librarySize !== row.size) {
      return 'size';
    }
    if (!deep) {
      return;
    }
    // the file itself, wherever the storage template put it
    const file = await this.migrateRepository.originalPath(row.libraryAssetId);
    const actual = file ? await sha1File(file, signal).catch(() => null) : null;
    if (!actual?.equals(row.checksum)) {
      return 'file';
    }
  }

  private async report(userId: string): Promise<MigrateReportDto> {
    const [footage, rows, cameraNamed] = await Promise.all([
      this.migrateRepository.footage(userId),
      this.migrateRepository.rows(userId),
      this.migrateRepository.cameraNamed(userId),
    ]);
    const planned = new Set(rows.map(({ footageAssetId }) => footageAssetId));
    const byStatus = (status: string) => rows.filter((row) => row.status === status);
    const collections = await this.migrateRepository.collections(userId);
    return {
      footage: footage.length,
      footageBytes: footage.reduce((total, { size }) => total + size, 0),
      unplanned: footage.filter(({ id }) => !planned.has(id)).length,
      planned: sum(byStatus('planned')),
      copied: sum(byStatus('copied')),
      existing: sum(byStatus('existing')),
      failed: byStatus('failed').map(({ fileName, error }) => ({ fileName, error })),
      trashed: byStatus('planned')
        .filter((row) => row.libraryAssetId)
        .map(({ fileName }) => fileName),
      renames: rows
        .filter((row) => row.libraryName && (row.renamedFrom || isRenamedCameraClip(row.libraryName, row.fileName)))
        .map((row) => ({
          from: row.renamedFrom ?? (row.libraryName as string),
          to: row.fileName,
          done: !!row.renamedFrom,
        })),
      times: cameraNamed
        .map((row) => ({ row, wanted: wrongTime(row) }))
        .filter(({ wanted }) => wanted !== undefined)
        .map(({ row, wanted }) => ({
          fileName: row.originalFileName,
          now: row.localDateTime.toISOString().slice(0, 19),
          name: (wanted as string).slice(0, 19),
        })),
      albums: collections.map(({ name, assetIds, albumId }) => ({ name, assets: assetIds.length, albumId })),
      hidden: await this.migrateRepository.hiddenCount(
        rows.filter((row) => isMoved(row)).map((row) => row.footageAssetId),
      ),
    };
  }

  private async authFor(userId: string): Promise<AuthDto> {
    const user = await this.userRepository.get(userId, {});
    if (!user) {
      throw new Error('user-gone');
    }
    return {
      user: {
        id: user.id,
        isAdmin: user.isAdmin,
        name: user.name,
        email: user.email,
        quotaUsageInBytes: user.quotaUsageInBytes,
        quotaSizeInBytes: user.quotaSizeInBytes,
      },
    };
  }
}
