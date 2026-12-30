import type { AssetResponseDto } from '@immich/sdk';
import type { FootageItem } from './footage-filter.ts';

// n5: server/src/n5/footage; left out of the OpenAPI spec and SDK
const json = async <T>(response: Response) => {
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return (await response.json()) as T;
};

const post = (url: string, body: unknown) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const loadFootageItems = async (spaceId: string) =>
  json<FootageItem[]>(await fetch(`/api/n5/spaces/${spaceId}/footage`));

// the videos of your own photo library, in the same shape (no folders), for the filter of the photos page
export const loadLibraryVideos = async () => json<FootageItem[]>(await fetch('/api/n5/library/videos'));

// file and folder names first, then smart search
export const searchFootage = async (
  query: string,
  options: { spaceId?: string; library?: boolean; limit?: number; language?: string } = {},
) => {
  const { assetIds } = await json<{ assetIds: string[] }>(await post('/api/n5/footage/search', { query, ...options }));
  return assetIds;
};

const CHUNK = 1000;

export const getFootageAssets = async (assetIds: string[]) => {
  const chunks: string[][] = [];
  for (let index = 0; index < assetIds.length; index += CHUNK) {
    chunks.push(assetIds.slice(index, index + CHUNK));
  }
  const results = await Promise.all(
    chunks.map(async (chunk) => json<AssetResponseDto[]>(await post('/api/n5/footage/assets', { assetIds: chunk }))),
  );
  return results.flat();
};

// the camera and date filters of the photos page over its photos and videos (server/src/n5/library/library-filter)
export type LibraryFacetValue = { value: string; photos: number; videos: number };
export type LibraryFilterResponse = {
  cameras: LibraryFacetValue[];
  months: LibraryFacetValue[];
  assetIds: string[] | null;
};

export const filterLibrary = async (cameras: string[], months: string[]) =>
  json<LibraryFilterResponse>(await post('/api/n5/library/filter', { cameras, months }));
