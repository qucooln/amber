import type { FolderTree, OrganizeResult } from './organize-tree.ts';

// n5: server/src/n5/organize; left out of the OpenAPI spec and SDK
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
  return (response.status === 204 ? undefined : await response.json()) as T;
};

export const loadFolderTree = (spaceId: string) => request<FolderTree>('GET', `/api/n5/spaces/${spaceId}/folders`);

export const createFolder = (spaceId: string, parent: string, name: string) =>
  request<OrganizeResult>('POST', `/api/n5/spaces/${spaceId}/folders`, { parent, name });

export const moveToFolder = (spaceId: string, move: { assetIds?: string[]; folders?: string[]; target: string }) =>
  request<{ results: OrganizeResult[] }>('POST', `/api/n5/spaces/${spaceId}/organize/move`, move);

export const renameItem = (spaceId: string, rename: { assetId?: string; folder?: string; name: string }) =>
  request<OrganizeResult>('POST', `/api/n5/spaces/${spaceId}/organize/rename`, rename);

export const scanSpace = (spaceId: string) => request<void>('POST', `/api/n5/spaces/${spaceId}/scan`);

// into the recycle folder for 30 days, then gone
export const deleteItems = (spaceId: string, items: { assetIds?: string[]; folders?: string[] }) =>
  request<{ results: OrganizeResult[] }>('POST', `/api/n5/spaces/${spaceId}/organize/delete`, items);
