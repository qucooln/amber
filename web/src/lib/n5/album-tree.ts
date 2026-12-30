import type { AlbumResponseDto } from '@immich/sdk';
import { SEPARATOR, albumNameSegments } from './album-path.ts';

export type AlbumTreeFolder = {
  kind: 'folder';
  name: string;
  path: string;
  albumCount: number;
  children: AlbumTreeNode[];
};
export type AlbumTreeAlbum = { kind: 'album'; name: string; album: AlbumResponseDto };
export type AlbumTreeNode = AlbumTreeFolder | AlbumTreeAlbum;

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

const segmentsOf = ({ albumName }: AlbumResponseDto) => albumNameSegments(albumName);

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// the date people put in album names: "2015.07雾松岭", "2018.3聚会", "August, 2010", "Janvier, 2010" -> months since year 0
export const dateInName = (name: string): number | undefined => {
  const numeric = /^(\d{4})(?:[.\-/_年]\s*(\d{1,2}))?/.exec(name);
  if (numeric) {
    const month = Number(numeric[2] ?? 1);
    return Number(numeric[1]) * 12 + (month >= 1 && month <= 12 ? month - 1 : 0);
  }
  const named = /^([a-z]{3})[a-z]*\.?,?\s+(\d{4})\b/i.exec(name);
  const month = named ? MONTHS.indexOf(named[1].toLowerCase()) : -1;
  return named && month !== -1 ? Number(named[2]) * 12 + month : undefined;
};

const monthsOf = (iso: string | null | undefined) => {
  const date = iso ? new Date(iso) : undefined;
  return date && !Number.isNaN(date.getTime()) ? date.getUTCFullYear() * 12 + date.getUTCMonth() : undefined;
};

// the time of an album: the date in its name (the photos inside can be older), else its newest photo; a folder's: its
// newest album
const timeOf = (node: AlbumTreeNode): number =>
  node.kind === 'album'
    ? (dateInName(node.name) ?? monthsOf(node.album.endDate) ?? -Infinity)
    : Math.max(-Infinity, ...node.children.map((child) => timeOf(child)));

// folders first, then albums; newest first in both, then by name
const compareNodes = (a: AlbumTreeNode, b: AlbumTreeNode) => {
  if (a.kind !== b.kind) {
    return a.kind === 'folder' ? -1 : 1;
  }
  const [timeA, timeB] = [timeOf(a), timeOf(b)];
  if (timeA !== timeB) {
    return timeA > timeB ? -1 : 1;
  }
  return collator.compare(a.name, b.name);
};

// n5: the user's own order, per folder path ('' = top level): 'folder:<name>' / 'album:<id>'
export type AlbumOrder = Record<string, string[]>;

export const nodeKey = (node: AlbumTreeNode) =>
  node.kind === 'folder' ? `folder:${node.name}` : `album:${node.album.id}`;

// sorted items first in the saved order, the rest after them in the default order (new albums go to the end)
const sortTree = (nodes: AlbumTreeNode[], path: string, order: AlbumOrder) => {
  nodes.sort(compareNodes);
  const rank = new Map((order[path] ?? []).map((key, index) => [key, index]));
  if (rank.size > 0) {
    // the saved order is within folders and within albums: a folder never goes under the loose albums (the
    // folders were lost behind a long list of albums)
    nodes.sort(
      (a, b) =>
        (a.kind === b.kind ? 0 : a.kind === 'folder' ? -1 : 1) ||
        (rank.get(nodeKey(a)) ?? Infinity) - (rank.get(nodeKey(b)) ?? Infinity) ||
        0,
    );
  }
  for (const node of nodes) {
    if (node.kind === 'folder') {
      sortTree(node.children, node.path, order);
    }
  }
};

// put `key` before or after `target` among `siblings` (the children of `path` as shown)
export const reorder = (
  order: AlbumOrder,
  path: string,
  siblings: AlbumTreeNode[],
  key: string,
  target: string,
  after: boolean,
): AlbumOrder => {
  const keys = siblings.map((node) => nodeKey(node)).filter((sibling) => sibling !== key);
  const at = keys.indexOf(target);
  keys.splice(at === -1 ? keys.length : at + (after ? 1 : 0), 0, key);
  return { ...order, [path]: keys };
};

export const renameFolderInOrder = (order: AlbumOrder, from: string, to: string): AlbumOrder => {
  const parent = albumNameSegments(from).slice(0, -1).join(SEPARATOR);
  const [oldName, newName] = [from, to].map((path) => albumNameSegments(path).at(-1));
  return Object.fromEntries(
    Object.entries(order).map(([path, keys]) => [
      path === from || path.startsWith(`${from}${SEPARATOR}`) ? to + path.slice(from.length) : path,
      path === parent ? keys.map((key) => (key === `folder:${oldName}` ? `folder:${newName}` : key)) : keys,
    ]),
  );
};

export const buildAlbumTree = (albums: AlbumResponseDto[], order: AlbumOrder = {}): AlbumTreeNode[] => {
  const root: AlbumTreeFolder = { kind: 'folder', name: '', path: '', albumCount: 0, children: [] };
  for (const album of albums) {
    const segments = segmentsOf(album);
    let folder = root;
    for (const segment of segments.slice(0, -1)) {
      folder.albumCount++;
      let child = folder.children.find(
        (node): node is AlbumTreeFolder => node.kind === 'folder' && node.name === segment,
      );
      if (!child) {
        const path = folder.path ? `${folder.path}${SEPARATOR}${segment}` : segment;
        child = { kind: 'folder', name: segment, path, albumCount: 0, children: [] };
        folder.children.push(child);
      }
      folder = child;
    }
    folder.albumCount++;
    folder.children.push({ kind: 'album', name: segments.at(-1)!, album });
  }
  sortTree(root.children, '', order);
  return root.children;
};

export const folderPathsOf = (album: AlbumResponseDto): string[] =>
  segmentsOf(album)
    .slice(0, -1)
    .map((_, index, folders) => folders.slice(0, index + 1).join(SEPARATOR));
