import type { N5Message } from '../../i18n.ts';

// n5: the years of the library (the rings of the little ring picture)
// and where a photo's copies are (GET /api/n5/assets/:id/info: server/src/n5/info). Left out of the OpenAPI spec and SDK.

export type AssetBackup = {
  disk: number | null;
  offsite: boolean;
  done: boolean;
  last: string | null;
  next: string | null;
  stale: boolean;
};
export type AssetCopies = {
  disk: number | null;
  sha1: string | null;
  check: 'ok' | 'mismatch' | 'missing' | null;
  // null: the NAS does not say
  backups: AssetBackup[] | null;
  source: 'icloud' | null;
};
// what kind of picture (server/src/n5/info/kinds.ts), the most telling first
export type AssetKind =
  | 'screenshot'
  | 'screenRecording'
  | 'panorama'
  | 'portrait'
  | 'slomo'
  | 'timelapse'
  | 'burst'
  | 'animated'
  | 'raw'
  | 'live'
  | 'video'
  | 'photo';
// A live pair is known from the timeline even before extended details arrive.
export function photoKinds(
  asset: { livePhotoVideoId?: string | null; type: string },
  kinds?: AssetKind[],
): AssetKind[] {
  if (asset.livePhotoVideoId) {
    return ['live', ...(kinds ?? []).filter((kind) => kind !== 'live' && kind !== 'video' && kind !== 'photo')];
  }
  return kinds?.length ? kinds : [asset.type === 'VIDEO' ? 'video' : 'photo'];
}

export const KIND_LABEL: Record<AssetKind, N5Message> = {
  screenshot: 'n5_pic_screenshot',
  screenRecording: 'n5_pic_screenRecording',
  panorama: 'n5_pic_panorama',
  portrait: 'n5_pic_portrait',
  slomo: 'n5_pic_slomo',
  timelapse: 'n5_pic_timelapse',
  burst: 'n5_pic_burst',
  animated: 'n5_pic_animated',
  raw: 'n5_pic_raw',
  live: 'n5_pic_live',
  video: 'n5_pic_video',
  photo: 'n5_pic_photo',
};
// kinds and albums: none from an older server
export type AssetInfo = {
  years: number[];
  kinds?: AssetKind[];
  albums?: { id: string; name: string }[];
  copies: AssetCopies;
};

type Exif = {
  make?: string | null;
  model?: string | null;
  lensModel?: string | null;
  focalLength?: number | null;
  fNumber?: number | null;
  exposureTime?: string | null;
  iso?: number | null;
};

// the lens: an iPhone's as back or front and its focal length («iPhone 13 Pro back triple camera 5.7mm f/1.5»: the
// aperture is with the exposure); another's without the camera's name it may start with, and the focal length it was
// at when its name does not say it (a zoom)
export const lensName = (exif: Exif | null | undefined, t: Translate, locale: string | undefined) => {
  let name = exif?.lensModel?.trim() ?? '';
  const focal = exif?.focalLength ? `${exif.focalLength.toLocaleString(locale)} mm` : '';
  const phone = /\b(back|front)\b[\w\s]*?camera\s+([\d.]+)\s*mm/i.exec(name);
  if (phone) {
    const side = phone[1].toLowerCase() === 'front' ? t('n5_info_front_camera') : t('n5_info_back_camera');
    return `${side} · ${Number(phone[2]).toLocaleString(locale)} mm`;
  }
  for (const prefix of [exif?.model, exif?.make]) {
    if (prefix && name.toLowerCase().startsWith(prefix.toLowerCase())) {
      name = name.slice(prefix.length).trim();
    }
  }
  if (!name) {
    return focal;
  }
  const said = exif?.focalLength !== undefined && exif.focalLength !== null && name.includes(String(exif.focalLength));
  return !focal || said ? name : `${name} · ${focal}`;
};

// the exposure as the design's four numbers: ISO, aperture, shutter, focal length (those written)
export const exposureChips = (exif: Exif | null | undefined, locale: string | undefined) =>
  [
    exif?.iso ? `ISO ${exif.iso}` : '',
    exif?.fNumber ? `ƒ/${exif.fNumber.toLocaleString(locale)}` : '',
    exif?.exposureTime ? `${exif.exposureTime} s` : '',
    exif?.focalLength ? `${exif.focalLength.toLocaleString(locale)} mm` : '',
  ].filter(Boolean);

export const loadAssetInfo = async (id: string, signal?: AbortSignal): Promise<AssetInfo> => {
  const response = await fetch(`/api/n5/assets/${id}/info`, { signal });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return (await response.json()) as AssetInfo;
};

type Translate = (key: N5Message, values?: Record<string, string | number>) => string;

// the copies row: a dot (good: two copies or more and the backups keeping up; wait: one, until tonight's backup;
// bad: the original changed or gone; unknown: the NAS does not say), what the copies are, and notes under it
export type CopiesLine = { tone: 'good' | 'wait' | 'bad' | 'unknown'; main: string; notes: string[] };

const DAY = 24 * 60 * 60 * 1000;
const clock = (date: Date) => `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;

export const copiesLine = (copies: AssetCopies, t: Translate, locale: string | undefined, now = new Date()) => {
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale, { month: 'short', day: 'numeric' });
  const missing = copies.check === 'missing';
  const kept: string[] = [];
  if (!missing) {
    kept.push(copies.disk ? t('n5_info_original', { disk: copies.disk }) : t('n5_info_original_nas'));
  }
  const notes: string[] = [];
  for (const backup of copies.backups ?? []) {
    if (backup.done) {
      kept.push(
        backup.offsite
          ? t('n5_info_backup_offsite')
          : backup.disk
            ? t('n5_info_backup', { disk: backup.disk })
            : t('n5_info_backup_other'),
      );
    } else if (backup.next) {
      const next = new Date(backup.next);
      notes.push(
        next.getTime() - now.getTime() <= DAY
          ? t('n5_info_backup_tonight', { disk: backup.disk ?? '?', time: clock(next) })
          : t('n5_info_backup_on', { disk: backup.disk ?? '?', date: day(backup.next) }),
      );
    }
  }
  const stale = (copies.backups ?? []).find((backup) => backup.stale);
  if (stale) {
    notes.push(t('n5_info_backup_stale', { date: stale.last ? day(stale.last) : '—' }));
  }
  if (copies.source === 'icloud') {
    notes.push(t('n5_info_from_icloud'));
  }
  if (copies.backups?.every((backup) => !backup.offsite)) {
    notes.push(t('n5_info_no_offsite'));
  }

  const check =
    copies.check === 'ok'
      ? t('n5_info_check_ok')
      : copies.check === 'mismatch'
        ? t('n5_info_check_bad')
        : missing
          ? t('n5_info_check_missing')
          : undefined;
  const count = copies.backups
    ? kept.length === 1
      ? t('n5_info_copy_one')
      : t('n5_info_copy_many', { count: kept.length })
    : undefined;
  const parts = missing ? [check, kept.join(' + '), count] : [kept.join(' + '), count, check];
  const main = parts.filter(Boolean).join(' · ');

  let tone: CopiesLine['tone'];
  if (copies.check === 'mismatch' || missing) {
    tone = 'bad';
  } else if (copies.backups) {
    tone = kept.length >= 2 && !stale ? 'good' : 'wait';
  } else {
    tone = 'unknown';
  }
  return { tone, main: main.charAt(0).toLocaleUpperCase(locale) + main.slice(1), notes } satisfies CopiesLine;
};
