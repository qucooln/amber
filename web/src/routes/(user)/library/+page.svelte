<script lang="ts">
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import UserAvatar from '#lib/components/shared-components/UserAvatar.svelte';
  import ButtonContextMenu from '#lib/components/shared-components/context-menu/ButtonContextMenu.svelte';
  import MenuOption from '#lib/components/shared-components/context-menu/MenuOption.svelte';
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import { buildAlbumTree } from '#lib/n5/album-tree.ts';
  import { newFolder } from '#lib/n5/folder-actions.ts';
  import { n5t } from '#lib/n5/i18n.ts';
  import LibraryHome from '#lib/n5/library/LibraryHome.svelte';
  import { newProject } from '#lib/n5/project/project-actions.ts';
  import { projects } from '#lib/n5/project/projects.svelte.ts';
  import { getAllAlbumsQuery } from '#lib/queries/album.query.ts';
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import { createAlbumAndRedirect } from '#lib/utils/album-utils.ts';
  import { mdiFilmstripBoxMultiple, mdiFolderOutline, mdiImageAlbum, mdiPlus } from '@mdi/js';
  import { createQuery } from '@tanstack/svelte-query';
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import type { PageData } from './$types';

  // n5: the collections tab: the account is the avatar at the top right (a phone; a computer has it in the
  // sidebar)
  let { data }: { data: PageData } = $props();

  // n5: a computer has no «collections» tab; the albums page is the way in (the phone keeps this
  // page as its collections tab)
  onMount(() => {
    if (!mediaQueryManager.maxMd) {
      void goto('/albums', { replace: true });
    }
  });

  // n5: what is here, in a line under the title, and «new» for each kind of it
  const albumsQuery = createQuery(() => getAllAlbumsQuery());
  const stats = $derived.by(() => {
    const albums = albumsQuery.data;
    if (!albums) {
      return;
    }
    const folders = buildAlbumTree(albums).filter((node) => node.kind === 'folder').length;
    const parts = [$n5t('n5_albums_stats', { albums: albums.length, folders })];
    if (projects.list) {
      parts.push($n5t('n5_projects_count', { count: projects.list.length }));
    }
    return parts.join(' · ');
  });
</script>

<UserPageLayout title={data.meta.title} description={stats}>
  {#snippet buttons()}
    <!-- a computer's only (rendered there only: a hidden menu would be the page's first) -->
    {#if !mediaQueryManager.maxMd}
      <div data-n5-col-new>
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
          <MenuOption icon={mdiFilmstripBoxMultiple} text={$n5t('n5_kind_project')} onClick={newProject} />
        </ButtonContextMenu>
      </div>
    {/if}
    {#if authManager.authenticated}
      <a href="/settings" class="rounded-full md:hidden" aria-label={$n5t('n5_col_account')} data-n5-account>
        <UserAvatar user={authManager.user} size="md" noTitle />
      </a>
    {/if}
  {/snippet}
  <!-- edge to edge on a phone: the sections keep 18px (as the design) and their rows of cards scroll to the edge -->
  <div class="max-md:-mx-2">
    <LibraryHome explore={data.explore} people={data.people} />
  </div>
</UserPageLayout>
