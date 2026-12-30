import path from 'node:path';

// n5: names and paths for organizing footage folders

// deleted footage waits here for 30 days (hidden: the library scan skips it, and it never shows in the folder tree)
export const RECYCLE_FOLDER = '.n5回收站';
export const RECYCLE_DAYS = 30;

const pad = (value: number) => String(value).padStart(2, '0');

// <footage folder>/.n5回收站/<date>/<time>: one folder per delete, the date decides when it is emptied
export const recycleBatch = (root: string, now: Date) => {
  const date = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
  const time = `${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`;
  return path.join(root, RECYCLE_FOLDER, date, time);
};

export const isInRecycle = (target: string) => target.split(path.sep).includes(RECYCLE_FOLDER);

// uploads are written here first, then put in place in one step (hidden, on the same file system)
export const UPLOAD_STAGING = '.n5上传中';
// uploads to "all footage" go to <footage folder>/上传/<date>
export const UPLOAD_FOLDER = '上传';

export const dayOf = (now: Date) => `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;

// "DJI_0001.MP4" -> "DJI_0001 (2).MP4"
export const numberedName = (name: string, number: number) => {
  if (number < 2) {
    return name;
  }
  const { name: stem, ext } = path.parse(name);
  return `${stem} (${number})${ext}`;
};

// NAS system folders and names the footage scan skips (see the exclusion patterns of a footage space)
const RESERVED = new Set(['@eaDir', '#recycle', '#snapshot']);
const MAX_NAME_BYTES = 255;

export type OrganizeError =
  | 'invalid-name'
  | 'exists'
  | 'source-missing'
  | 'target-missing'
  | 'not-in-space'
  | 'cross-folder'
  | 'into-itself'
  | 'failed';

export const validateName = (name: string): OrganizeError | null => {
  const trimmed = name.trim();
  if (
    !trimmed ||
    trimmed !== name ||
    /[/\\\0]/.test(trimmed) ||
    trimmed.startsWith('.') ||
    RESERVED.has(trimmed) ||
    Buffer.byteLength(trimmed) > MAX_NAME_BYTES
  ) {
    return 'invalid-name';
  }
  return null;
};

export const isSameOrInside = (folder: string, target: string) =>
  target === folder || target.startsWith(`${folder}${path.sep}`);

// the footage folder (space root) the path is in; paths with ".." or outside every root have none
export const rootOf = (roots: string[], target: string) => {
  if (!path.isAbsolute(target) || path.normalize(target) !== target) {
    return;
  }
  return roots.find((root) => isSameOrInside(root, target));
};

// DJI proxies and subtitles, and sidecars, that travel with a clip: same name, other extension (any letter case)
const COMPANION_EXTENSIONS = new Set(['.lrf', '.srt', '.xmp']);

export const companionsOf = (file: string, siblings: string[]) => {
  const stem = path.parse(file).name.toLowerCase();
  const full = file.toLowerCase();
  return siblings.filter((sibling) => {
    if (sibling === file) {
      return false;
    }
    const { name, ext } = path.parse(sibling);
    if (!COMPANION_EXTENSIONS.has(ext.toLowerCase())) {
      return false;
    }
    // DJI_0001.LRF / DJI_0001.xmp, or DJI_0001.MP4.xmp
    return name.toLowerCase() === stem || name.toLowerCase() === full;
  });
};

// the new name of a clip (keeping its extension), or of one of its companions when the clip is renamed
export const renamedFile = (current: string, newName: string, clip: string = current) => {
  const clipExt = path.extname(clip);
  const base = newName.toLowerCase().endsWith(clipExt.toLowerCase()) ? newName.slice(0, -clipExt.length) : newName;
  const clipName = path.parse(clip).name;
  if (current === clip) {
    return `${base}${newName.toLowerCase().endsWith(clipExt.toLowerCase()) ? newName.slice(-clipExt.length) : clipExt}`;
  }
  // a companion: replace the part that matched the clip
  if (current.toLowerCase().startsWith(`${clip.toLowerCase()}.`)) {
    return `${base}${clipExt}${current.slice(clip.length)}`;
  }
  return `${base}${current.slice(clipName.length)}`;
};
