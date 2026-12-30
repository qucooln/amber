<script lang="ts">
  import { scrollMemory } from '#lib/actions/scroll-memory.svelte.ts';
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import EmptyPlaceholder from '#lib/components/shared-components/EmptyPlaceholder.svelte';
  import ButtonContextMenu from '#lib/components/shared-components/context-menu/ButtonContextMenu.svelte';
  import MenuOption from '#lib/components/shared-components/context-menu/MenuOption.svelte';
  import { buildAlbumTree } from '#lib/n5/album-tree.ts';
  import AlbumsHome from '#lib/n5/albums/AlbumsHome.svelte';
  import AlbumsSegment from '#lib/n5/albums/AlbumsSegment.svelte';
  import SegButtons from '#lib/n5/albums/SegButtons.svelte';
  import { albumSort, albumView, type AlbumSort, type AlbumView } from '#lib/n5/albums/album-view.svelte.ts';
  import { newFolder } from '#lib/n5/folder-actions.ts';
  import { n5t } from '#lib/n5/i18n.ts';
  import { getAllAlbumsQuery } from '#lib/queries/album.query.ts';
  import { createPreloadedQuery } from '#lib/queries/client.ts';
  import { Route } from '#lib/route.ts';
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import { createAlbumAndRedirect } from '#lib/utils/album-utils.ts';
  import { Button, IconButton } from '@immich/ui';
  import {
    mdiClose,
    mdiFolderOutline,
    mdiImageAlbum,
    mdiMagnify,
    mdiPlus,
    mdiViewGridOutline,
    mdiViewList,
  } from '@mdi/js';
  import { t } from 'svelte-i18n';
  import type { PageData } from './$types';

  // n5 (Amber): the albums tab is AlbumsHome: pinned, folders, albums (upstream: a list of album cards)
  let { data }: { data: PageData } = $props();

  const query = createPreloadedQuery(() => getAllAlbumsQuery());
  const albums = $derived(query.data ?? []);
  const folderCount = $derived(buildAlbumTree(albums).filter((node) => node.kind === 'folder').length);

  let searching = $state(false);
  let searchQuery = $state('');
  // n5: the order and the view as segments in the header
  const SORTS: { value: AlbumSort; label: string }[] = $derived([
    { value: 'recent', label: $n5t('n5_sort_recent') },
    { value: 'name', label: $n5t('n5_sort_name') },
    { value: 'custom', label: $n5t('n5_sort_custom') },
  ]);
  const VIEWS: { value: AlbumView; label: string; icon: string }[] = $derived([
    { value: 'grid', label: $n5t('n5_view_grid'), icon: mdiViewGridOutline },
    { value: 'list', label: $n5t('n5_view_list'), icon: mdiViewList },
  ]);

  const toggleSearch = () => {
    searching = !searching;
    searchQuery = '';
  };
</script>

<UserPageLayout
  title={data.meta.title}
  description={$n5t('n5_albums_stats', { albums: albums.length, folders: folderCount })}
  {@attach scrollMemory({ routeStartsWith: Route.albums() })}
>
  {#snippet buttons()}
    <AlbumsSegment class="hidden md:grid" />
    <div class="hidden items-center gap-2 md:flex">
      <SegButtons name="sort" options={SORTS} value={$albumSort} onchange={(value) => albumSort.set(value)} />
      <SegButtons name="view" options={VIEWS} value={$albumView} onchange={(value) => albumView.set(value)} />
    </div>
    <IconButton
      icon={searching ? mdiClose : mdiMagnify}
      shape="round"
      variant="ghost"
      color="secondary"
      aria-label={$n5t('n5_albums_search')}
      onclick={toggleSearch}
    />
    <Button
      leadingIcon={mdiPlus}
      size="small"
      variant="ghost"
      color="secondary"
      aria-label={$t('create_album')}
      onclick={() => createAlbumAndRedirect()}
      class="md:hidden"
    />
    <!-- a computer's only (rendered there only: a hidden menu would be the page's first) -->
    {#if !mediaQueryManager.maxMd}
      <div data-n5-albums-new>
        <ButtonContextMenu
          icon={mdiPlus}
          title={$n5t('n5_new')}
          variant="ghost"
          color="secondary"
          align="bottom-right"
          direction="left"
        >
          <MenuOption icon={mdiImageAlbum} text={$n5t('n5_kind_album')} onClick={() => createAlbumAndRedirect()} />
          <MenuOption icon={mdiFolderOutline} text={$n5t('n5_kind_folder')} onClick={() => newFolder('')} />
        </ButtonContextMenu>
      </div>
    {/if}
  {/snippet}

  <div class="px-2 md:px-5">
    {#if searching}
      <!-- svelte-ignore a11y_autofocus -->
      <input
        bind:value={searchQuery}
        autofocus
        type="search"
        placeholder={$n5t('n5_albums_search')}
        class="mb-2 h-10 w-full rounded-[10px] border border-n5-line bg-n5-surface px-3 text-[15px] text-n5-fg outline-none placeholder:text-n5-faint focus:border-n5-accent-line md:max-w-sm"
      />
    {/if}
    <AlbumsSegment class="mb-1 md:hidden" />
    <AlbumsHome {albums} query={searchQuery}>
      {#snippet empty()}
        <EmptyPlaceholder
          actionText={$n5t('n5_new_album')}
          text={$t('no_albums_message')}
          onClick={() => createAlbumAndRedirect()}
          class="mx-auto mt-10"
        />
      {/snippet}
    </AlbumsHome>
  </div>
</UserPageLayout>
