import { collections } from '#lib/n5/collection/collections.svelte.ts';
import { footageSpaces } from '#lib/n5/footage-spaces.svelte.ts';
import { resetImportSession } from '#lib/n5/import/import-session.svelte.ts';
import { libraryFilter } from '#lib/n5/library/library-filter.svelte.ts';
import { exportsState, projects } from '#lib/n5/project/projects.svelte.ts';
import { albumOrder, openAlbumFolders, sidebarAlbums } from '#lib/n5/sidebar-albums.svelte.ts';

// n5: module level caches that production clears on logout; tests share modules within a file (browser only)
export const resetN5State = () => {
  sidebarAlbums.albums = undefined;
  albumOrder.value = undefined;
  openAlbumFolders.set([]);
  footageSpaces.spaces = undefined;
  collections.list = undefined;
  projects.list = undefined;
  exportsState.data = undefined;
  exportsState.dismissed = false;
  libraryFilter.filtered = false;
  libraryFilter.results = [];
  resetImportSession();
};
