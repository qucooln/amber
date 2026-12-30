<script lang="ts">
  import ButtonContextMenu from '#lib/components/shared-components/context-menu/ButtonContextMenu.svelte';
  import MenuOption from '#lib/components/shared-components/context-menu/MenuOption.svelte';
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import { AlbumFilter, albumViewSettings } from '#lib/stores/preferences.store.ts';
  import type { AlbumResponseDto } from '@immich/sdk';
  import { mdiCheck, mdiSort } from '@mdi/js';
  import type { Snippet } from 'svelte';
  import { buildAlbumTree, type AlbumTreeAlbum, type AlbumTreeFolder, type AlbumTreeNode } from '../album-tree.ts';
  import { n5t, type N5Message } from '../i18n.ts';
  import { userSettings } from '../settings/user-settings.svelte.ts';
  import { albumOrder, loadAlbumOrder } from '../sidebar-albums.svelte';
  import AlbumTile from './AlbumTile.svelte';
  import AlbumsTable from './AlbumsTable.svelte';
  import FavoritesTile from './FavoritesTile.svelte';
  import FolderTile from './FolderTile.svelte';
  import { albumView, albumSort as sort, type AlbumSort as Sort } from './album-view.svelte.ts';

  // n5: the albums tab. On top what the account pinned
  // (favorites by default), then folders as mosaics, then albums. A folder's page is the same view one level down.
  interface Props {
    albums: AlbumResponseDto[];
    // '' = the albums tab itself, else the folder shown
    path?: string;
    // filters every album by name, folders left out
    query?: string;
    empty?: Snippet;
  }

  let { albums, path = '', query = '', empty }: Props = $props();

  $effect(() => {
    if (!albumOrder.value) {
      void loadAlbumOrder();
    }
  });

  const SORTS: [Sort, N5Message][] = [
    ['custom', 'n5_sort_custom'],
    ['recent', 'n5_sort_recent'],
    ['name', 'n5_sort_name'],
  ];
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

  const home = $derived(path === '');
  // the owner is always the first album user (as upstream's isAlbumOwner)
  const isOwned = (album: AlbumResponseDto) =>
    authManager.authenticated && album.albumUsers[0]?.user.id === authManager.user.id;
  const filter = $derived(home ? $albumViewSettings.filter : AlbumFilter.All);
  const inFilter = (album: AlbumResponseDto) => {
    if (filter === AlbumFilter.Owned) {
      return isOwned(album);
    }
    return filter !== AlbumFilter.Shared || album.shared;
  };
  const visible = $derived(albums.filter((album) => inFilter(album)));

  const fullTree = $derived(buildAlbumTree(albums, albumOrder.value ?? {}));
  const tree = $derived(buildAlbumTree(visible, albumOrder.value ?? {}));

  const findFolder = (nodes: AlbumTreeNode[], target: string): AlbumTreeFolder | undefined => {
    for (const node of nodes) {
      if (node.kind !== 'folder') {
        continue;
      }

      if (node.path === target) {
        return node;
      }
      const found = target.startsWith(`${node.path} / `) ? findFolder(node.children, target) : undefined;
      if (found) {
        return found;
      }
    }
  };

  const here = $derived(home ? tree : (findFolder(tree, path)?.children ?? []));
  const folders = $derived(here.filter((node): node is AlbumTreeFolder => node.kind === 'folder'));
  const sortAlbums = (list: AlbumResponseDto[]) => {
    if ($sort === 'recent') {
      return [...list].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    }
    if ($sort === 'name') {
      return [...list].sort((a, b) => collator.compare(a.albumName, b.albumName));
    }
    return list;
  };
  const albumsHere = $derived(
    sortAlbums(here.filter((node): node is AlbumTreeAlbum => node.kind === 'album').map((node) => node.album)),
  );

  const search = $derived(query.trim().toLocaleLowerCase());
  const found = $derived(search ? visible.filter((album) => album.albumName.toLocaleLowerCase().includes(search)) : []);

  // pinned: favorites, albums, folders, in the order they were pinned; only on the tab itself, all albums shown
  type PinTile =
    | { key: string; kind: 'favorites' }
    | { key: string; kind: 'album'; album: AlbumResponseDto }
    | { key: string; kind: 'folder'; folder: AlbumTreeFolder };
  const pins = $derived<PinTile[]>(
    home && filter === AlbumFilter.All
      ? userSettings.value.pinned.flatMap((pin): PinTile[] => {
          if (pin.type === 'favorites') {
            return [{ key: 'favorites', kind: 'favorites' as const }];
          }
          if (pin.type === 'album') {
            const album = albums.find(({ id }) => id === pin.id);
            return album ? [{ key: `album:${album.id}`, kind: 'album' as const, album }] : [];
          }
          const folder = findFolder(fullTree, pin.id);
          return folder ? [{ key: `folder:${folder.path}`, kind: 'folder' as const, folder }] : [];
        })
      : [],
  );

  // a computer: cards from 168px, as many to a row as fit
  const grid =
    'grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 md:grid-cols-[repeat(auto-fill,minmax(168px,1fr))] md:gap-x-4 md:gap-y-5';
  // a computer can list them as a table instead (the order and the view are in the page header there)
  const table = $derived(!mediaQueryManager.maxMd && $albumView === 'list');
</script>

{#snippet heading(title: N5Message, controls?: Snippet)}
  <div class="flex h-11 items-center justify-between pt-3 pb-1">
    <h2 class="text-[17px] font-semibold text-n5-fg">{$n5t(title)}</h2>
    {@render controls?.()}
  </div>
{/snippet}

{#snippet sortMenu()}
  <div class="md:hidden">
    <ButtonContextMenu
      icon={mdiSort}
      title={$n5t(SORTS.find(([value]) => value === $sort)![1])}
      size="small"
      variant="ghost"
      color="secondary"
      align="bottom-right"
      direction="left"
    >
      {#each SORTS as [value, label] (value)}
        <MenuOption icon={$sort === value ? mdiCheck : undefined} text={$n5t(label)} onClick={() => sort.set(value)} />
      {/each}
    </ButtonContextMenu>
  </div>
{/snippet}

<div class="flex flex-col pb-4" data-n5-albums-home>
  {#if search}
    {@render heading('n5_albums_albums')}
    {#if found.length > 0}
      <div class={grid}>
        {#each found as album (album.id)}
          <AlbumTile {album} fullName />
        {/each}
      </div>
    {:else}
      <p class="py-10 text-center text-sm text-n5-muted">{$n5t('n5_albums_none_match')}</p>
    {/if}
  {:else if table}
    <AlbumsTable favorites={home && filter === AlbumFilter.All} {folders} albums={albumsHere} />
    {#if folders.length === 0 && albumsHere.length === 0}
      {@render empty?.()}
    {/if}
  {:else}
    {#if pins.length > 0}
      <section data-n5-pinned>
        {@render heading('n5_albums_pinned')}
        <div class={grid}>
          {#each pins as pin (pin.key)}
            {#if pin.kind === 'favorites'}
              <FavoritesTile />
            {:else if pin.kind === 'album'}
              <AlbumTile album={pin.album} fullName />
            {:else}
              <FolderTile folder={pin.folder} />
            {/if}
          {/each}
        </div>
      </section>
    {/if}

    {#if folders.length > 0}
      <section data-n5-folders>
        {@render heading('n5_albums_folders')}
        <div class={grid}>
          {#each folders as folder (folder.path)}
            <FolderTile {folder} />
          {/each}
        </div>
      </section>
    {/if}

    {#if albumsHere.length > 0}
      <section data-n5-albums>
        {@render heading('n5_albums_albums', sortMenu)}
        <div class={grid}>
          {#each albumsHere as album (album.id)}
            <AlbumTile {album} />
          {/each}
        </div>
      </section>
    {/if}

    {#if folders.length === 0 && albumsHere.length === 0}
      {@render empty?.()}
    {/if}
  {/if}
</div>
