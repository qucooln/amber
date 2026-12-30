import { Injectable, NotFoundException } from '@nestjs/common';
import { join } from 'node:path';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { Permission } from 'src/enum.js';
import { N5AssetFilesRepository } from 'src/n5/info/asset-files.repository.js';
import { AssetInfoRow, N5AssetInfoRepository } from 'src/n5/info/asset-info.repository.js';
import { AssetBackup, backupSummary, backupsOf, diskOf, hostPath, icloudFolders } from 'src/n5/info/copies.js';
import { AssetKind, assetKinds, isSmartAlbum } from 'src/n5/info/kinds.js';
import { AccessRepository } from 'src/repositories/access.repository.js';
import { requireAccess } from 'src/utils/access.js';

// n5: the rings a photo is on (the years of the library) and where its
// copies are: the original on which disk (read again to check it against its SHA1), the backups it is in or waits
// for, and whether it came from iCloud. Left out of the OpenAPI spec and SDK.

// iCloud's downloads leave a placeholder of the same name and size, mounted read-only here
const ICLOUD_IMPORT = process.env.N5_ICLOUD_IMPORT ?? '/icloud-import';
// read again to check: up to this big (a photo, a short clip; a long video takes the disk for too long)
export const VERIFY_LIMIT = 256 * 1024 * 1024;
const CHECKED = 500;
const YEARS_AGE = 60_000;

export type AssetCopies = {
  // the disk the original is on
  disk: number | null;
  // its SHA1 (hex), when the library has that of its content (a folder's footage has that of its path)
  sha1: string | null;
  // read again just now (or by upstream's integrity check): it matches, it does not, it is not there; null: not read
  check: 'ok' | 'mismatch' | 'missing' | null;
  // null: the NAS does not say
  backups: AssetBackup[] | null;
  source: 'icloud' | null;
};
// kinds: what kind of picture it is (kinds.ts); albums: the albums it is in, but the iCloud smart ones (its kinds)
export type AssetInfo = {
  years: number[];
  kinds: AssetKind[];
  albums: { id: string; name: string }[];
  copies: AssetCopies;
};

@Injectable()
export class N5AssetInfoService {
  // checked originals (id, size and checksum: a replaced file is checked again): whether they matched
  private checked = new Map<string, boolean>();
  // one at a time (a disk read at once by many is slower for all)
  private queue: Promise<unknown> = Promise.resolve();
  private years = new Map<string, { at: number; years: number[] }>();

  constructor(
    private accessRepository: AccessRepository,
    private repository: N5AssetInfoRepository,
    private files: N5AssetFilesRepository,
  ) {}

  // the photo library's backups, for the computer's status bar (copies.ts backupSummary)
  async status(now = new Date()) {
    return { backup: backupSummary(await this.files.backupStatus(), now) };
  }

  async info(auth: AuthDto, id: string, now = new Date()): Promise<AssetInfo> {
    await requireAccess(this.accessRepository, { auth, permission: Permission.AssetRead, ids: [id] });
    const asset = await this.repository.asset(id);
    if (!asset) {
      throw new NotFoundException('Asset not found');
    }
    const [years, status, size, albums] = await Promise.all([
      this.yearsOf(auth.user.id),
      this.files.backupStatus(),
      this.files.size(asset.originalPath),
      this.repository.albums(id, auth.user.id),
    ]);
    const [check, source] = await Promise.all([this.check(asset, size), this.source(asset, size)]);
    const host = status ? hostPath(asset.originalPath, status.immich) : null;
    // (a camera's clock unset: year 1; no ring for it)
    const sane = (year: number) => year >= 1900 && year <= now.getFullYear() + 1;
    const year = Number(asset.localDateTime.slice(0, 4));
    const rings = years.filter((year) => sane(year));
    return {
      years: !sane(year) || rings.includes(year) ? rings : [...rings, year].sort((a, b) => a - b),
      kinds: assetKinds({
        type: asset.type,
        originalFileName: asset.originalFileName,
        make: asset.make,
        live: asset.live,
        albums: albums.map(({ name }) => name),
      }),
      albums: albums.filter(({ name }) => !isSmartAlbum(name)),
      copies: {
        disk: status ? diskOf(host, status.disks) : null,
        sha1: asset.checksumAlgorithm === 'sha1' ? asset.checksum.toString('hex') : null,
        check,
        backups: status ? backupsOf(host, asset.createdAt, status, now) : null,
        source,
      },
    };
  }

  private async yearsOf(ownerId: string) {
    const cached = this.years.get(ownerId);
    if (cached && Date.now() - cached.at < YEARS_AGE) {
      return cached.years;
    }
    const years = await this.repository.years(ownerId);
    this.years.set(ownerId, { at: Date.now(), years });
    return years;
  }

  private async check(asset: AssetInfoRow, size: number | null): Promise<AssetCopies['check']> {
    if (size === null) {
      return 'missing';
    }
    if (asset.checksumAlgorithm !== 'sha1' || size > VERIFY_LIMIT) {
      return asset.mismatch ? 'mismatch' : null;
    }
    const key = `${asset.id}:${size}:${asset.checksum.toString('hex')}`;
    let ok = this.checked.get(key);
    if (ok === undefined) {
      const run = this.queue.then(() => this.files.sha1(asset.originalPath));
      this.queue = run.catch(() => {});
      try {
        const digest = await run;
        ok = digest.equals(asset.checksum);
      } catch {
        return null;
      }
      this.checked.set(key, ok);
      if (this.checked.size > CHECKED) {
        this.checked.delete(this.checked.keys().next().value!);
      }
    }
    return ok ? 'ok' : 'mismatch';
  }

  private async source(asset: AssetInfoRow, size: number | null): Promise<AssetCopies['source']> {
    if (asset.iCloudId) {
      return 'icloud';
    }
    const name = asset.originalFileName;
    const want = size ?? asset.fileSizeInByte;
    if (!name || name.includes('/') || name.startsWith('..') || want === null) {
      return null;
    }
    for (const folder of icloudFolders(asset.localDateTime, asset.fileCreatedAt)) {
      if ((await this.files.size(join(ICLOUD_IMPORT, folder, name))) === want) {
        return 'icloud';
      }
    }
    return null;
  }
}
