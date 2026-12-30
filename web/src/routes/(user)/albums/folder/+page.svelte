<script lang="ts">
  import { scrollMemory } from '#lib/actions/scroll-memory.svelte.ts';
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import ButtonContextMenu from '#lib/components/shared-components/context-menu/ButtonContextMenu.svelte';
  import MenuOption from '#lib/components/shared-components/context-menu/MenuOption.svelte';
  import FolderNameModal from '#lib/n5/FolderNameModal.svelte';
  import { SEPARATOR, albumNameSegments, folderHref, joinAlbumName } from '#lib/n5/album-path.ts';
  import AlbumsHome from '#lib/n5/albums/AlbumsHome.svelte';
  import { photosOfAlbums } from '#lib/n5/desk/lens-filter.svelte.ts';
  import { createAlbumInFolder, newFolder, renameFolder } from '#lib/n5/folder-actions.ts';
  import { n5t } from '#lib/n5/i18n.ts';
  import { isPinned, togglePin } from '#lib/n5/settings/user-settings.svelte.ts';
  import { getAllAlbumsQuery } from '#lib/queries/album.query.ts';
  import { createPreloadedQuery } from '#lib/queries/client.ts';
  import { Route } from '#lib/route.ts';
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import { Button, Icon, IconButton, modalManager, toastManager } from '@immich/ui';
  import {
    mdiDotsHorizontal,
    mdiFolderOutline,
    mdiImageAlbum,
    mdiImageMultipleOutline,
    mdiPin,
    mdiPinOff,
    mdiPlus,
    mdiRenameOutline,
  } from '@mdi/js';
  import { locale, t } from 'svelte-i18n';
  import { goto } from '$app/navigation';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  const query = createPreloadedQuery(() => getAllAlbumsQuery());
  const albums = $derived(query.data ?? []);
  const inside = $derived(albums.filter((album) => album.albumName.startsWith(`${data.path}${SEPARATOR}`)));
  const items = $derived(inside.reduce((sum, album) => sum + album.assetCount, 0));

  // 相册 › Traveling › 2026 …: every folder above this one
  const crumbs = $derived([
    { href: Route.albums(), label: $n5t('n5_nav_albums') },
    ...albumNameSegments(data.path)
      .slice(0, -1)
      .map((name, index, all) => ({ href: folderHref(all.slice(0, index + 1).join(SEPARATOR)), label: name })),
  ]);

  const pin = $derived({ type: 'folder' as const, id: data.path });

  const newAlbum = async () => {
    const name = await modalManager.show(FolderNameModal, {
      title: $n5t('n5_new_album_here'),
      label: $t('album_name'),
      submitText: $t('create'),
    });
    if (name) {
      await createAlbumInFolder(data.path, name);
    }
  };

  const current = $derived(albumNameSegments(data.path).at(-1)!);
  const renameTo = async (name: string) => {
    const count = await renameFolder(albums, data.path, name);
    toastManager.success($n5t('n5_folder_renamed', { count }));
    const parent = albumNameSegments(data.path).slice(0, -1).join(SEPARATOR);
    await goto(folderHref(joinAlbumName(parent, name.trim())), { replaceState: true });
  };

  const rename = async () => {
    const name = await modalManager.show(FolderNameModal, {
      title: $n5t('n5_rename_folder'),
      label: $t('name'),
      submitText: $t('save'),
      value: current,
    });
    if (name && name !== current) {
      const count = await renameFolder(albums, data.path, name);
      toastManager.success($n5t('n5_folder_renamed', { count }));
      const parent = albumNameSegments(data.path).slice(0, -1).join(SEPARATOR);
      await goto(folderHref(joinAlbumName(parent, name.trim())), { replaceState: true });
    }
  };
</script>

<UserPageLayout
  title={data.meta.title}
  description="{$n5t('n5_albums_count', { count: inside.length })} · {$n5t('n5_items', {
    count: items.toLocaleString($locale ?? undefined),
  })}"
  {crumbs}
  onRename={mediaQueryManager.maxMd ? undefined : (name) => void renameTo(name)}
  {@attach scrollMemory({ routeStartsWith: '/albums/folder' })}
>
  {#snippet buttons()}
    <!-- a computer: a new album and a new subfolder apart, the photos of the folder -->
    <div class="hidden items-center gap-1.5 md:flex" data-n5-folder-actions>
      <Button size="small" variant="ghost" color="secondary" leadingIcon={mdiImageAlbum} onclick={newAlbum}>
        {$n5t('n5_new_album')}
      </Button>
      <Button
        size="small"
        variant="ghost"
        color="secondary"
        leadingIcon={mdiFolderOutline}
        onclick={() => newFolder(data.path)}
      >
        {$n5t('n5_new_subfolder')}
      </Button>
      <Button
        size="small"
        variant="ghost"
        color="secondary"
        leadingIcon={mdiImageMultipleOutline}
        onclick={() => photosOfAlbums(inside.map(({ id }) => id))}
        disabled={inside.length === 0}
      >
        {$n5t('n5_see_in_photos')}
      </Button>
    </div>
    <IconButton
      class="md:hidden"
      icon={mdiPlus}
      shape="round"
      variant="ghost"
      color="secondary"
      aria-label={$n5t('n5_new_album_here')}
      onclick={newAlbum}
    />
    <ButtonContextMenu
      icon={mdiDotsHorizontal}
      title={$n5t('n5_folder_options')}
      variant="ghost"
      color="secondary"
      align="bottom-right"
      direction="left"
    >
      <MenuOption
        icon={isPinned(pin) ? mdiPinOff : mdiPin}
        text={$n5t(isPinned(pin) ? 'n5_unpin' : 'n5_pin')}
        onClick={() => togglePin(pin)}
      />
      <MenuOption icon={mdiRenameOutline} text={$n5t('n5_rename_folder')} onClick={rename} />
    </ButtonContextMenu>
  {/snippet}

  <div class="px-2 md:px-5">
    <AlbumsHome {albums} path={data.path}>
      {#snippet empty()}
        <!-- an empty folder -->
        <div
          class="mt-6 flex flex-col items-center gap-2 rounded-2xl border border-dashed border-n5-line px-6 py-14 text-center"
          data-n5-folder-empty
        >
          <Icon icon={mdiFolderOutline} size="34" class="text-n5-muted" aria-hidden />
          <b class="text-[14px] text-n5-fg">{$n5t('n5_folder_empty')}</b>
          <Button size="small" onclick={newAlbum} class="mt-2 bg-n5-fg! text-n5-bg!">{$n5t('n5_new_album')}</Button>
        </div>
      {/snippet}
    </AlbumsHome>
  </div>
</UserPageLayout>
