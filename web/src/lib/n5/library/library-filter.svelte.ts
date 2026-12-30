import type { AssetResponseDto } from '@immich/sdk';
import { loadLibraryVideos, type LibraryFacetValue } from '../footage/footage-data.ts';
import type { FacetValue, FootageItem } from '../footage/footage-filter.ts';
import type { LibrarySetResult } from './library-set.svelte.ts';

// A chosen value stays in the menu even when a second filter leaves it with no matches.
export const toFacet = (values: LibraryFacetValue[], chosen: string[]): FacetValue[] => {
  const facet = values.map(({ value, photos, videos }) => ({ value, photos, count: videos }));
  for (const value of chosen) {
    if (facet.every((entry) => entry.value !== value)) {
      facet.push({ value, photos: 0, count: 0 });
    }
  }
  return facet;
};

// The search in the top bar can be opened outside /photos too. Share the same
// video metadata across visits and don't cache a failed request.
let items = $state.raw<FootageItem[]>();
let request: Promise<void> | undefined;
export const libraryVideos = {
  get items() {
    return items;
  },
  load() {
    request ??= loadLibraryVideos()
      .then((loaded) => {
        items = loaded;
      })
      .catch((error: unknown) => {
        request = undefined;
        throw error;
      });
    return request;
  },
};

// Reuse the photo page's counts in the toolbar. Only the current result set
// knows about both search terms and the active album, ratings and favorites.
type DesktopFilters = {
  facets?: { camera: FacetValue[]; month: FacetValue[] };
  count?: number;
  result?: LibrarySetResult;
  failed: boolean;
  facetsFailed: boolean;
  videoOnly: boolean;
};

// filtered and results are used for "select all" in the selection bar.
export const libraryFilter = $state<{ filtered: boolean; results: AssetResponseDto[]; desktop?: DesktopFilters }>({
  filtered: false,
  results: [],
});
