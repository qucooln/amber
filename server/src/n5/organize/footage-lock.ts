import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { DB } from 'src/schema/index.js';

type Release = () => Promise<void>;

// n5: organizing footage and scanning its library never overlap, so a scan never sees a file that is already moved
// on disk but not yet in the database (and puts the clip in the trash as missing). Postgres advisory locks span the
// api and microservices processes: organizing and library diffs take the lock exclusively; import batches share it.
// A session lock needs one connection for as long as it is held; all imports of a library in one process share a
// single connection (reference counted), so the scan jobs running in parallel do not use up the pool.
@Injectable()
export class N5FootageLock {
  private shared = new Map<string, { count: number; acquired: Promise<Release> }>();

  constructor(@InjectKysely() private db: Kysely<DB>) {}

  private hold(libraryId: string, mode: 'shared' | 'exclusive'): Promise<Release> {
    const key = `n5-footage:${libraryId}`;
    return new Promise<Release>((resolve, reject) => {
      let letGo!: () => void;
      const released = new Promise<void>((done) => (letGo = done));
      const session = this.db.connection().execute(async (connection) => {
        await (
          mode === 'shared'
            ? sql`SELECT pg_advisory_lock_shared(hashtextextended(${key}, 0))`
            : sql`SELECT pg_advisory_lock(hashtextextended(${key}, 0))`
        ).execute(connection);
        resolve(async () => {
          letGo();
          await session;
        });
        await released;
        await (
          mode === 'shared'
            ? sql`SELECT pg_advisory_unlock_shared(hashtextextended(${key}, 0))`
            : sql`SELECT pg_advisory_unlock(hashtextextended(${key}, 0))`
        ).execute(connection);
      });
      session.catch(reject);
    });
  }

  async exclusive<T>(libraryId: string, work: () => Promise<T>): Promise<T> {
    const release = await this.hold(libraryId, 'exclusive');
    try {
      return await work();
    } finally {
      await release();
    }
  }

  async whileScanning<T>(libraryId: string, work: () => Promise<T>): Promise<T> {
    let entry = this.shared.get(libraryId);
    if (entry) {
      entry.count++;
    } else {
      entry = { count: 1, acquired: this.hold(libraryId, 'shared') };
      this.shared.set(libraryId, entry);
    }
    try {
      await entry.acquired;
      return await work();
    } finally {
      entry.count--;
      if (entry.count === 0) {
        this.shared.delete(libraryId);
        const release = await entry.acquired.catch(() => null);
        await release?.();
      }
    }
  }
}
