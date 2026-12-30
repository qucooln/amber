import { createLibrarySet } from '../library/library-set.svelte.ts';

// n5: what an album holds (GET /api/n5/library/summary of its set: your own photos in it), asked once for the
// page head and the aside together; asked again when the album grows or shrinks, or when the asking failed
export type AlbumSummary = {
  count: number;
  bytes: number;
  from: string | null;
  to: string | null;
  cameras?: { label: string; key: string; count: number }[];
  // the 8 places with the most photos, the most first
  places: { label: string; count: number }[];
  types: { type: 'photo' | 'live' | 'video'; count: number }[];
};

const asked = new Map<string, Promise<AlbumSummary | undefined>>();

export const albumSummary = (id: string, assetCount: number) => {
  const key = `${id}:${assetCount}`;
  let answer = asked.get(key);
  if (!answer) {
    if (asked.size > 50) {
      asked.clear();
    }
    answer = createLibrarySet({ albums: [id] })
      .then(({ key: set }) => fetch(`/api/n5/library/summary?set=${set}`))
      .then((response) => (response.ok ? (response.json() as Promise<AlbumSummary>) : undefined))
      .catch(() => undefined)
      .then((summary) => {
        if (!summary) {
          asked.delete(key);
        }
        return summary;
      });
    asked.set(key, answer);
  }
  return answer;
};
