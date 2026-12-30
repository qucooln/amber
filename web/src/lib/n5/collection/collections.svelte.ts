import { eventManager } from '#lib/managers/event-manager.svelte.ts';
import type { AssetResponseDto } from '@immich/sdk';

// n5: personal collections in the footage section (server/src/n5/collection); left out of the OpenAPI spec and SDK
export type Collection = {
  id: string;
  name: string;
  // the chosen cover, or the first item
  coverAssetId: string | null;
  footageCount: number;
  photoCount: number;
  durationMs: number;
  updatedAt: string;
};

export type CollectionDetail = Collection & { assets: AssetResponseDto[] };

// your collections, for the sidebar and the "add to collection" picker
export const collections = $state<{ list?: Collection[] }>({});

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

export const loadCollections = async () => {
  collections.list = await request<Collection[]>('GET', '/api/n5/collections');
  return collections.list;
};

const thenRefresh = async <T>(result: Promise<T>) => {
  const value = await result;
  await loadCollections().catch(() => {});
  return value;
};

export const getCollection = (id: string) => request<CollectionDetail>('GET', `/api/n5/collections/${id}`);

export const createCollection = (name: string) =>
  thenRefresh(request<Collection>('POST', '/api/n5/collections', { name }));

export const renameCollection = (id: string, name: string) =>
  thenRefresh(request<Collection>('PATCH', `/api/n5/collections/${id}`, { name }));

export const setCollectionCover = (id: string, coverAssetId: string) =>
  thenRefresh(request<Collection>('PATCH', `/api/n5/collections/${id}`, { coverAssetId }));

export const deleteCollection = (id: string) => thenRefresh(request<void>('DELETE', `/api/n5/collections/${id}`));

export const addToCollection = (id: string, assetIds: string[]) =>
  thenRefresh(request<{ added: number }>('PUT', `/api/n5/collections/${id}/assets`, { assetIds }));

export const removeFromCollection = (id: string, assetIds: string[]) =>
  thenRefresh(request<{ removed: number }>('DELETE', `/api/n5/collections/${id}/assets`, { assetIds }));

const pad = (value: number) => String(value).padStart(2, '0');

// 0:20, 1:05, 1:02:03
export const formatDuration = (ms: number) => {
  const total = Math.round(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
};

eventManager.on({
  AuthLogout: () => {
    collections.list = undefined;
  },
});
