import { CronTime } from 'cron';

// n5: where a photo's copies are. The host writes down, in a status file, which
// backup plan backs up what, onto which disk, when it last succeeded, and where the server's paths are on the host
// (mounted read-only at /n5-status, or wherever N5_BACKUP_STATUS points).

export type BackupPlan = {
  id: string;
  // what it backs up, on the NAS
  paths: string[];
  repo: string;
  offsite: boolean;
  disk: number | null;
  cron: string | null;
  // its last snapshot (when it started), if any
  last: string | null;
  error: string | null;
};
export type BackupStatus = {
  at: string;
  // a volume and what the disk under it is called
  disks: Record<string, number>;
  // immich_server's mounts
  immich: { container: string; host: string }[];
  plans: BackupPlan[];
};

export type AssetBackup = {
  disk: number | null;
  offsite: boolean;
  // in a snapshot: the photo came before the last one started
  done: boolean;
  last: string | null;
  // not yet: the next run
  next: string | null;
  // the plan has not succeeded for more than a day and a bit (a run missed)
  stale: boolean;
};

const STALE = 30 * 60 * 60 * 1000;

const under = (path: string, prefix: string) => {
  const base = prefix.replace(/\/+$/, '');
  return path === base || path.startsWith(`${base}/`);
};

// a path in immich_server, on the NAS (its deepest mount)
export const hostPath = (path: string, mounts: BackupStatus['immich']) => {
  let best: BackupStatus['immich'][number] | undefined;
  for (const mount of mounts) {
    if (under(path, mount.container) && (!best || mount.container.length > best.container.length)) {
      best = mount;
    }
  }
  if (!best) {
    return null;
  }
  return best.host.replace(/\/+$/, '') + path.slice(best.container.replace(/\/+$/, '').length);
};

export const diskOf = (path: string | null, disks: BackupStatus['disks']) => {
  if (!path) {
    return null;
  }
  const volume = Object.keys(disks).find((prefix) => under(path, prefix));
  return volume === undefined ? null : disks[volume];
};

const nextRun = (cron: string | null, now: Date) => {
  if (!cron) {
    return null;
  }
  try {
    return new CronTime(cron).getNextDateFrom(now).toJSDate().toISOString();
  } catch {
    return null;
  }
};

// the backups a file is in or is waiting for (a photo added since the last run is not in it yet)
export const backupsOf = (host: string | null, addedAt: Date, status: BackupStatus, now: Date): AssetBackup[] => {
  if (!host) {
    return [];
  }
  return status.plans
    .filter((plan) => plan.paths.some((path) => under(host, path)))
    .map((plan) => {
      const last = plan.last ? new Date(plan.last) : null;
      const done = !!last && addedAt.getTime() < last.getTime();
      return {
        disk: plan.disk,
        offsite: plan.offsite,
        done,
        last: last ? last.toISOString() : null,
        next: done ? null : nextRun(plan.cron, now),
        stale: !last || now.getTime() - last.getTime() > STALE,
      };
    });
};

// the folders iCloud's downloads may be in (icloudpd: {:%Y/%m} by the photo's date, which can be a day off its local
// time: the month before and after too)
export const icloudFolders = (localDateTime: string, created: Date) => {
  const year = Number(localDateTime.slice(0, 4));
  const month = Number(localDateTime.slice(5, 7)) - 1;
  const folder = (offset: number) => {
    const date = new Date(Date.UTC(year, month + offset, 1));
    return `${date.getUTCFullYear()}/${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  };
  const local = `${created.getFullYear()}/${String(created.getMonth() + 1).padStart(2, '0')}`;
  return [...new Set([folder(0), local, folder(-1), folder(1)])];
};

// n5 (the status bar): the photo library's backups at a glance: the last one that
// went through, how many have it, how many of those are off site, and whether one has not run for too long
export type BackupSummary = { last: string | null; copies: number; offsite: number; stale: boolean };
const LIBRARY = '/data';

export const backupSummary = (status: BackupStatus | null, now: Date): BackupSummary | null => {
  if (!status) {
    return null;
  }
  const plans = backupsOf(hostPath(LIBRARY, status.immich), new Date(0), status, now);
  const done = plans.filter((plan) => plan.last);
  return {
    last:
      done
        .map((plan) => plan.last!)
        .toSorted()
        .at(-1) ?? null,
    copies: done.length,
    offsite: done.filter((plan) => plan.offsite).length,
    stale: plans.length === 0 || plans.some((plan) => plan.stale),
  };
};
