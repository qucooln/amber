import {
  AssetVisibility,
  getAllPeople,
  getAllSharedLinks,
  getAllTags,
  getAssetStatistics,
  memoriesStatistics,
  type AlbumResponseDto,
} from '@immich/sdk';
import { SvelteDate } from 'svelte/reactivity';

// n5: the numbers beside the sidebar's rows. Asked for when the sidebar shows and
// again at most once a minute as the pages change; a request that fails leaves its number out
export type SidebarCount = 'photos' | 'favorites' | 'people' | 'links' | 'tags' | 'archive' | 'trash' | 'memories';

export const sidebarCounts = $state<Partial<Record<SidebarCount, number>>>({});

const AGAIN_AFTER = 60_000;
let askedAt = 0;

const count = (key: SidebarCount, request: () => Promise<number>) =>
  request()
    .then((value) => (sidebarCounts[key] = value))
    .catch(() => {});

export const loadSidebarCounts = (force = false) => {
  const now = Date.now();
  if (!force && now - askedAt < AGAIN_AFTER) {
    return;
  }
  askedAt = now;
  void count('photos', () => getAssetStatistics({ visibility: AssetVisibility.Timeline }).then(({ total }) => total));
  void count('favorites', () => getAssetStatistics({ isFavorite: true }).then(({ total }) => total));
  void count('archive', () => getAssetStatistics({ visibility: AssetVisibility.Archive }).then(({ total }) => total));
  void count('trash', () => getAssetStatistics({ isTrashed: true }).then(({ total }) => total));
  // today's memories (the photos page shows the first of them at its top)
  void count('memories', () => {
    const today = new SvelteDate();
    const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    return memoriesStatistics({ $for: day }).then(({ total }) => total);
  });
  void count('tags', () => getAllTags().then((tags) => tags.length));
  void count('people', () => getAllPeople({ size: 1, withHidden: false }).then(({ total }) => total));
  void count('links', () =>
    getAllSharedLinks({}).then((links) => {
      const now = Date.now();
      return links.filter((link) => !link.expiresAt || Date.parse(link.expiresAt) > now).length;
    }),
  );
};

export const sharedAlbumCount = (albums: AlbumResponseDto[] | undefined) =>
  albums?.filter((album) => album.shared).length;
