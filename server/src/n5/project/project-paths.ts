import path from 'node:path';
import { AssetType } from 'src/enum.js';

export const PROJECTS_ROOT = path.resolve(process.env.IMMICH_PROJECTS_ROOT || '/video_cut');

// what a new project starts with
export const PROJECT_LUT_DIR = 'LUT';
export const PROJECT_DIRS = ['素材', '照片', PROJECT_LUT_DIR, '工程', '导出'] as const;
// a hidden file holding the project id, so a folder renamed in the file explorer is still the same project
export const PROJECT_MARKER = '.n5-project';
// every copied file: where it came from in the photo library and its checksum (rewritten after each change)
export const PROJECT_MANIFEST = '素材清单.csv';
// a copy being written: it only gets its real name once it was read back and checked
export const PART_SUFFIX = '.n5part';

const FORBIDDEN = /[\\/:*?"<>|]/g;
// control characters (below the space) are not allowed in folder names either
const withoutControls = (name: string) =>
  [...name].map((char) => ((char.codePointAt(0) ?? 0) < 32 ? '_' : char)).join('');

// a folder name Windows and the share accept: no path separators or reserved characters, no trailing dot or space
export const cleanProjectName = (name: string): string | null => {
  const cleaned = withoutControls(name)
    .replaceAll(FORBIDDEN, '_')
    .replaceAll(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
  if (!cleaned || cleaned.startsWith('.') || cleaned.length > 120) {
    return null;
  }
  return cleaned;
};

// folders of the share itself (.@#local, #recycle, @eaDir) are not projects
export const isProjectFolderName = (name: string) => !/^[.#@]/.test(name) && cleanProjectName(name) === name;

// the day it was taken by the camera's clock (Immich keeps the local time in localDateTime as if it were UTC)
export const takenDay = (localDateTime: Date) => localDateTime.toISOString().slice(0, 10);

// videos go to 素材\<day>\, everything else to 照片\<day>\, under the name it had on the camera or phone
export const exportPath = (asset: { type: AssetType | string; localDateTime: Date; originalFileName: string }) =>
  [
    asset.type === AssetType.Video ? '素材' : '照片',
    takenDay(asset.localDateTime),
    path.basename(asset.originalFileName),
  ].join('/');

// the n-th name for a path that is taken: a.MP4, a (2).MP4, a (3).MP4 …
export const numberedPath = (relative: string, n: number) => {
  if (n < 2) {
    return relative;
  }
  const extension = path.posix.extname(relative);
  return `${relative.slice(0, relative.length - extension.length)} (${n})${extension}`;
};

// a path sent from the web: only a plain relative path inside the project, never above it or into hidden files
export const safeRelative = (relative: string): string | null => {
  const normalized = path.posix.normalize(relative.replaceAll('\\', '/'));
  const parts = normalized.split('/');
  if (path.posix.isAbsolute(normalized) || parts.some((part) => !part || part === '..' || part.startsWith('.'))) {
    return null;
  }
  return normalized;
};
