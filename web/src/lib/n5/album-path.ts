// n5: Immich has no nested albums. Folders arrive as album names joined with ' / '
// (e.g. "Events / 2018.3聚会 / 聚会当天"); the sidebar shows them as folders, and moving an album is renaming it.
export const SEPARATOR = ' / ';

export const albumNameSegments = (albumName: string) => {
  const segments = albumName
    .split(SEPARATOR)
    .map((segment) => segment.trim())
    .filter(Boolean);
  return segments.length > 0 ? segments : [albumName];
};

export const folderOf = (albumName: string) => albumNameSegments(albumName).slice(0, -1).join(SEPARATOR);

export const leafOf = (albumName: string) => albumNameSegments(albumName).at(-1)!;

export const joinAlbumName = (folderPath: string, name: string) =>
  folderPath ? `${folderPath}${SEPARATOR}${name}` : name;

// what people type: "旅行/冰岛", "旅行 / 冰岛 /"
export const normalizeFolderPath = (path: string) =>
  path
    .split('/')
    .map((segment) => segment.trim())
    .filter(Boolean)
    .join(SEPARATOR);

export const moveAlbumName = (albumName: string, folderPath: string) =>
  joinAlbumName(normalizeFolderPath(folderPath), leafOf(albumName));

// the new name of an album when the folder `from` becomes `to`; null when the album is not inside it
export const renameFolderInName = (albumName: string, from: string, to: string) => {
  const folder = folderOf(albumName);
  if (folder !== from && !folder.startsWith(`${from}${SEPARATOR}`)) {
    return null;
  }
  return joinAlbumName(`${to}${folder.slice(from.length)}`, leafOf(albumName));
};

export const allFolderPaths = (albumNames: string[]) => {
  const paths = new Set<string>();
  for (const albumName of albumNames) {
    const folders = albumNameSegments(albumName).slice(0, -1);
    for (let i = 1; i <= folders.length; i++) {
      paths.add(folders.slice(0, i).join(SEPARATOR));
    }
  }
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  return [...paths].sort((a, b) => collator.compare(a, b));
};

// n5 (Amber): a folder's own page; the path goes in the query, a folder name may hold a slash
export const folderHref = (path: string) => `/albums/folder?${new URLSearchParams({ path }).toString()}`;

// the deepest folder all these albums are in ('' when none)
export const commonFolder = (albumNames: string[]) => {
  const paths = albumNames.map((name) => albumNameSegments(name).slice(0, -1));
  const first = paths[0] ?? [];
  let depth = 0;
  while (depth < first.length && paths.every((path) => path[depth] === first[depth])) {
    depth++;
  }
  return first.slice(0, depth).join(SEPARATOR);
};
