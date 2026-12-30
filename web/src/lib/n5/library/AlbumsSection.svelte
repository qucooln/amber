<script lang="ts">
  import { getAllAlbumsQuery } from '#lib/queries/album.query.ts';
  import { Route } from '#lib/route.ts';
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import type { AlbumResponseDto } from '@immich/sdk';
  import { createQuery } from '@tanstack/svelte-query';
  import { buildAlbumTree, type AlbumTreeFolder, type AlbumTreeNode } from '../album-tree.ts';
  import AlbumTile from '../albums/AlbumTile.svelte';
  import FavoritesTile from '../albums/FavoritesTile.svelte';
  import FolderTile from '../albums/FolderTile.svelte';
  import { userSettings } from '../settings/user-settings.svelte.ts';
  import { albumOrder, loadAlbumOrder } from '../sidebar-albums.svelte';
  import SectionHead from './SectionHead.svelte';

  // n5: the albums on top of the collections tab: big covers two to a row, four of them:
  // what is pinned (favorites unless unpinned), then the outermost folders (the sub-albums, " / " in the name) and
  // albums, in the albums page's own order. "All" opens the albums page, every folder and album there as before.
  // four on a phone; a computer a row or two of them (twelve)
  const shown = $derived(mediaQueryManager.maxMd ? 4 : 12);
  const albumsQuery = createQuery(() => getAllAlbumsQuery());
  const albums = $derived(albumsQuery.data ?? []);

  $effect(() => {
    if (!albumOrder.value) {
      void loadAlbumOrder();
    }
  });

  type Tile =
    | { key: string; kind: 'favorites' }
    | { key: string; kind: 'album'; album: AlbumResponseDto }
    | { key: string; kind: 'folder'; folder: AlbumTreeFolder };

  const findFolder = (nodes: AlbumTreeNode[], path: string): AlbumTreeFolder | undefined => {
    for (const node of nodes) {
      if (node.kind !== 'folder') {
        continue;
      }
      const found = node.path === path ? node : findFolder(node.children, path);
      if (found) {
        return found;
      }
    }
  };

  const tiles = $derived.by(() => {
    const tree = buildAlbumTree(albums, albumOrder.value ?? {});
    const list: Tile[] = userSettings.value.pinned.flatMap((pin): Tile[] => {
      if (pin.type === 'favorites') {
        return [{ key: 'favorites', kind: 'favorites' }];
      }
      if (pin.type === 'album') {
        const album = albums.find(({ id }) => id === pin.id);
        return album ? [{ key: `album:${album.id}`, kind: 'album', album }] : [];
      }
      const folder = findFolder(tree, pin.id);
      return folder ? [{ key: `folder:${folder.path}`, kind: 'folder', folder }] : [];
    });
    const root = [
      ...tree.filter((node) => node.kind === 'folder'),
      ...tree.filter((node) => node.kind === 'album'),
    ].map((node): Tile =>
      node.kind === 'folder'
        ? { key: `folder:${node.path}`, kind: 'folder', folder: node }
        : { key: `album:${node.album.id}`, kind: 'album', album: node.album },
    );
    for (const tile of root) {
      if (list.every(({ key }) => key !== tile.key)) {
        list.push(tile);
      }
    }
    return list.slice(0, shown);
  });
</script>

<section class="pt-2 pb-3.5" data-n5-col-albums>
  <SectionHead title="n5_nav_albums" href={Route.albums()} count={albumsQuery.data?.length} />
  <div
    class="grid grid-cols-2 gap-x-3 gap-y-3.5 px-[18px] md:grid-cols-[repeat(auto-fill,minmax(168px,1fr))] md:gap-x-4 md:gap-y-5"
  >
    {#each tiles as tile (tile.key)}
      {#if tile.kind === 'favorites'}
        <FavoritesTile />
      {:else if tile.kind === 'folder'}
        <FolderTile folder={tile.folder} />
      {:else}
        <AlbumTile album={tile.album} />
      {/if}
    {/each}
  </div>
</section>
