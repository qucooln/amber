// n5: moving the footage into the photo library (server/src/n5/migrate; admins only, left out of the OpenAPI spec)
export type MigratePhase = 'idle' | 'planning' | 'copying' | 'verifying';

export type MigrateStatus = {
  progress: {
    phase: MigratePhase;
    done: number;
    total: number;
    bytesDone: number;
    bytesTotal: number;
    current: string | null;
    last: { phase: MigratePhase; finishedAt: string; error: string | null } | null;
  };
  report: {
    footage: number;
    footageBytes: number;
    unplanned: number;
    planned: { count: number; bytes: number };
    copied: { count: number; bytes: number };
    existing: { count: number; bytes: number };
    failed: { fileName: string; error: string | null }[];
    trashed: string[];
    renames: { from: string; to: string; done: boolean }[];
    times: { fileName: string; now: string; name: string }[];
    albums: { name: string; assets: number; albumId: string | null }[];
    hidden: number;
  };
  verify: {
    checked: number;
    deep: boolean;
    problems: { fileName: string; problem: string }[];
    albums: { name: string; expected: number; inAlbum: number }[];
  } | null;
};

const BASE = '/api/admin/n5/migrate';

const send = async (path: string, body?: unknown) => {
  const response = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json() as Promise<unknown>;
};

export const getMigrateStatus = async () => {
  const response = await fetch(BASE);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return (await response.json()) as MigrateStatus;
};

export const planMigration = () => send('/plan');
export const startMigration = () => send('/start');
export const verifyMigration = (deep: boolean) => send('/verify', { deep });
export const cancelMigration = () => send('/cancel');
export const hideMovedFootage = (hidden: boolean) => send(hidden ? '/hide' : '/show');
