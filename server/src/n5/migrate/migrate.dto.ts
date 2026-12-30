// n5: moving the footage into the photo library (admin only; no .meta ids: the endpoints are left out of the OpenAPI spec)
export type MigratePhase = 'idle' | 'planning' | 'copying' | 'verifying';

export type MigrateProgressDto = {
  phase: MigratePhase;
  done: number;
  total: number;
  bytesDone: number;
  bytesTotal: number;
  current: string | null;
  // what the last run ended with
  last: { phase: MigratePhase; finishedAt: string; error: string | null } | null;
};

export type MigrateReportDto = {
  // the footage of your spaces
  footage: number;
  footageBytes: number;
  // not looked at yet (no plan)
  unplanned: number;
  planned: { count: number; bytes: number };
  copied: { count: number; bytes: number };
  existing: { count: number; bytes: number };
  failed: { fileName: string; error: string | null }[];
  // in the photo library's trash: brought back instead of copied again
  trashed: string[];
  // the photo library keeps them under another name (DJI Mimo): their camera name again
  renames: { from: string; to: string; done: boolean }[];
  // DJI clips (and live photos) in the photo library whose capture time is not the time of their name
  times: { fileName: string; now: string; name: string }[];
  albums: { name: string; assets: number; albumId: string | null }[];
  // moved footage hidden from the footage pages
  hidden: number;
};

export type MigrateVerifyDto = {
  checked: number;
  deep: boolean;
  problems: { fileName: string; problem: string }[];
  albums: { name: string; expected: number; inAlbum: number }[];
};

export type MigrateStatusDto = {
  progress: MigrateProgressDto;
  report: MigrateReportDto;
  verify: MigrateVerifyDto | null;
};
