import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { BackupStatus } from 'src/n5/info/copies.js';

// what the NAS wrote down about its backups (copies.ts)
const STATUS = process.env.N5_BACKUP_STATUS ?? '/n5-status/backup.json';

@Injectable()
export class N5AssetFilesRepository {
  private status?: { at: number; value: BackupStatus | null };

  // read again a minute later (written every 15); null when the NAS does not write it (or it is not mounted)
  async backupStatus(): Promise<BackupStatus | null> {
    if (this.status && Date.now() - this.status.at < 60_000) {
      return this.status.value;
    }
    let value: BackupStatus | null = null;
    try {
      const parsed = JSON.parse(await readFile(STATUS, 'utf8')) as Partial<BackupStatus>;
      if (Array.isArray(parsed.plans) && Array.isArray(parsed.immich) && parsed.disks) {
        value = parsed as BackupStatus;
      }
    } catch {
      value = null;
    }
    this.status = { at: Date.now(), value };
    return value;
  }

  // a file's size, null when it is not there
  async size(path: string): Promise<number | null> {
    try {
      const stats = await stat(path);
      return stats.isFile() ? stats.size : null;
    } catch {
      return null;
    }
  }

  async sha1(path: string): Promise<Buffer> {
    const hash = createHash('sha1');
    await pipeline(
      createReadStream(path),
      new Writable({
        write(chunk: Buffer, _encoding, callback) {
          hash.update(chunk);
          callback();
        },
      }),
    );
    return hash.digest();
  }
}
