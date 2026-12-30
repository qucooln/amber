import type { OrganizeResult } from '../organize/organize-tree.ts';

// n5: the recycle folder (server/src/n5/organize); left out of the OpenAPI spec and SDK
export type RecycleItem = {
  id: string;
  kind: 'file' | 'folder';
  name: string;
  originalPath: string;
  deletedAt: string;
  // YYYY-MM-DD: emptied for good on that day
  purgeAt: string;
  assetId: string | null;
  count: number;
  size: number;
};

const request = async <T>(method: string, url: string, body?: unknown): Promise<T> => {
  const response = await fetch(
    url,
    body === undefined
      ? { method }
      : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
  );
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return (await response.json()) as T;
};

export const loadRecycle = (spaceId: string) => request<RecycleItem[]>('GET', `/api/n5/spaces/${spaceId}/recycle`);

export const restoreItems = (spaceId: string, ids: string[]) =>
  request<{ results: OrganizeResult[] }>('POST', `/api/n5/spaces/${spaceId}/recycle/restore`, { ids });

export const purgeItems = (spaceId: string, ids: string[]) =>
  request<{ results: OrganizeResult[] }>('POST', `/api/n5/spaces/${spaceId}/recycle/purge`, { ids });

// days until it is emptied (0 = today)
export const daysLeft = (purgeAt: string, now = new Date()) => {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((Date.parse(`${purgeAt}T00:00:00Z`) - today) / 86_400_000));
};

// where it was, from the footage folder's name on: "video/青岚/day1"
export const placeOf = (originalPath: string, folders: { path: string; label: string }[]) => {
  const folder = originalPath.slice(0, originalPath.lastIndexOf('/'));
  const root = folders.find(({ path }) => folder === path || folder.startsWith(`${path}/`));
  return root ? `${root.label}${folder.slice(root.path.length)}` : folder;
};
