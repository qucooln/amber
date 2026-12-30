import type { FootageItem } from '../footage/footage-filter.ts';

// n5: the footage folders on disk (GET /api/n5/spaces/:id/folders) and what is in them

export type FolderNode = { name: string; path: string; children: FolderNode[] };
export type FolderRoot = { label: string; path: string; children: FolderNode[] };
export type FolderTree = { roots: FolderRoot[] };

export type OrganizeError =
  | 'invalid-name'
  | 'exists'
  | 'source-missing'
  | 'target-missing'
  | 'not-in-space'
  | 'cross-folder'
  | 'into-itself'
  | 'failed';

// one clip (with its companions) or one folder, done completely or not at all
export type OrganizeResult = {
  kind: 'file' | 'folder';
  id?: string;
  path: string;
  to: string;
  ok: boolean;
  error?: OrganizeError;
};

export const isSameOrInside = (folder: string, target: string) => target === folder || target.startsWith(`${folder}/`);

const rootOf = (tree: FolderTree, folder: string) => tree.roots.find((root) => isSameOrInside(root.path, folder));

export const findFolder = (tree: FolderTree, folder: string): FolderNode | undefined => {
  const root = rootOf(tree, folder);
  if (!root) {
    return;
  }
  let node: FolderNode = { name: root.label, path: root.path, children: root.children };
  while (node.path !== folder) {
    const next = node.children.find((child) => isSameOrInside(child.path, folder));
    if (!next) {
      return;
    }
    node = next;
  }
  return node;
};

// from the footage folder down to the folder
export const crumbs = (tree: FolderTree, folder: string) => {
  const root = rootOf(tree, folder);
  if (!root) {
    return [];
  }
  const trail = [{ name: root.label, path: root.path }];
  let children = root.children;
  while (trail.at(-1)!.path !== folder) {
    const next = children.find((child) => isSameOrInside(child.path, folder));
    if (!next) {
      break;
    }
    trail.push({ name: next.name, path: next.path });
    children = next.children;
  }
  return trail;
};

// everything under a folder, its subfolders included
export const folderStats = (items: FootageItem[], folder: string) => {
  let count = 0;
  let size = 0;
  for (const item of items) {
    if (!isSameOrInside(folder, item.dir)) {
      continue;
    }

    count++;
    size += item.size ?? 0;
  }
  return { count, size };
};

// the clips right in a folder, newest first
export const clipsIn = (items: FootageItem[], folder: string) =>
  items.filter((item) => item.dir === folder).sort((a, b) => b.takenAt.localeCompare(a.takenAt));

const baseName = (target: string) => target.slice(target.lastIndexOf('/') + 1);

export const summarize = (results: OrganizeResult[]) => ({
  done: results.filter(({ ok }) => ok).length,
  failed: results
    .filter(({ ok }) => !ok)
    .map(({ path, to, error = 'failed' }) => ({ name: baseName(path || to), error })),
});
