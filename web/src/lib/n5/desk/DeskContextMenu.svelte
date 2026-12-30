<script lang="ts">
  import { focusTrap } from '#lib/actions/focus-trap.ts';
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import AlbumOptionsModal from '#lib/modals/AlbumOptionsModal.svelte';
  import AssetAddToAlbumModal from '#lib/modals/AssetAddToAlbumModal.svelte';
  import SharedLinkCreateModal from '#lib/modals/SharedLinkCreateModal.svelte';
  import PhotoIcon from '#lib/n5/theme/PhotoIcon.svelte';
  import { Route } from '#lib/route.ts';
  import { getAlbumActions } from '#lib/services/album.service.ts';
  import { downloadArchive } from '#lib/utils/asset-utils.ts';
  import { handleError } from '#lib/utils/handle-error.ts';
  import { deleteAssets, restoreAssets, updateAssets, type AlbumResponseDto } from '@immich/sdk';
  import { modalManager, toastManager } from '@immich/ui';
  import {
    mdiDeleteOutline,
    mdiDownload,
    mdiExport,
    mdiFolderMoveOutline,
    mdiHeartOutline,
    mdiImageAlbum,
    mdiImageMultipleOutline,
    mdiMagnify,
    mdiOpenInNew,
    mdiPlus,
    mdiRenameOutline,
    mdiShareVariantOutline,
  } from '@mdi/js';
  import { t } from 'svelte-i18n';
  import { goto } from '$app/navigation';
  import FolderNameModal from '../FolderNameModal.svelte';
  import MoveAlbumModal from '../MoveAlbumModal.svelte';
  import { SEPARATOR, albumNameSegments, folderHref, folderOf, joinAlbumName, leafOf } from '../album-path.ts';
  import { createAlbumInFolder, renameAlbum, renameFolder } from '../folder-actions.ts';
  import { n5t } from '../i18n.ts';
  import ExportPickerModal from '../project/ExportPickerModal.svelte';
  import { sidebarAlbums } from '../sidebar-albums.svelte';
  import { closeContextMenu, contextMenu, openContextMenu, type ContextItem } from './context-menu.svelte.ts';
  import { photosOfAlbums } from './lens-filter.svelte.ts';

  // n5: a right click on a photo (or the selection it is in), an album card or a
  // folder card opens what can be done with it, where the pointer is. Mounted once with the sidebar (a computer)

  // ---- a photo, or the photos chosen when it is one of them
  const photoItems = (cell: HTMLElement): ContextItem[] => {
    const id = cell.dataset.asset!;
    const chosen = assetMultiSelectManager.assets.map((asset) => asset.id);
    const ids = chosen.includes(id) ? chosen : [id];
    const many = ids.length > 1;
    const trash = async () => {
      try {
        await deleteAssets({ assetBulkDeleteDto: { ids, force: false } });
        assetMultiSelectManager.clear();
        toastManager.primary(
          {
            description: $t('assets_trashed_count', { values: { count: ids.length } }),
            button: {
              label: $t('undo'),
              color: 'secondary',
              onclick: () =>
                void restoreAssets({ bulkIdsDto: { ids } }).catch((error) =>
                  handleError(error, $t('errors.unable_to_restore_assets')),
                ),
            },
          },
          { timeout: 5000 },
        );
      } catch (error) {
        handleError(error, $t('errors.unable_to_delete_assets'));
      }
    };
    return [
      ...(many
        ? []
        : [
            { label: $n5t('n5_ctx_open'), icon: mdiOpenInNew, onclick: () => cell.click() },
            {
              label: $n5t('n5_ctx_locate'),
              icon: mdiMagnify,
              onclick: () => void goto(`${Route.photos()}?at=${id}`),
            },
            '-' as const,
          ]),
      {
        label: $n5t('n5_ins_add_album'),
        icon: mdiImageAlbum,
        onclick: () => void modalManager.show(AssetAddToAlbumModal, { assetIds: ids }),
      },
      {
        label: $n5t('n5_ctx_add_project'),
        icon: mdiExport,
        onclick: () => void modalManager.show(ExportPickerModal, { assetIds: ids }),
      },
      {
        label: $n5t('n5_ctx_favorite'),
        icon: mdiHeartOutline,
        onclick: () =>
          void updateAssets({ assetBulkUpdateDto: { ids, isFavorite: true } })
            .then(() => toastManager.primary($n5t('n5_dropped_favorites', { count: ids.length })))
            .catch((error) => handleError(error, $n5t('n5_drop_failed'))),
      },
      {
        label: $t('share'),
        icon: mdiShareVariantOutline,
        onclick: () => void modalManager.show(SharedLinkCreateModal, { assetIds: ids }),
      },
      { label: $t('download'), icon: mdiDownload, onclick: () => void downloadArchive('immich', { assetIds: ids }) },
      '-',
      { label: $t('delete'), icon: mdiDeleteOutline, danger: true, onclick: () => void trash() },
    ];
  };

  // ---- an album card
  const albumItems = (album: AlbumResponseDto): ContextItem[] => {
    const actions = getAlbumActions($t, album);
    const owned = authManager.authenticated && album.albumUsers[0]?.user.id === authManager.user.id;
    const rename = async () => {
      const current = leafOf(album.albumName);
      const name = await modalManager.show(FolderNameModal, {
        title: $n5t('n5_ctx_rename'),
        label: $t('album_name'),
        submitText: $t('save'),
        value: current,
      });
      if (name?.trim() && name.trim() !== current) {
        await renameAlbum(album, joinAlbumName(folderOf(album.albumName), name.trim()));
      }
    };
    return [
      { label: $n5t('n5_ctx_open'), icon: mdiOpenInNew, onclick: () => void goto(Route.viewAlbum(album)) },
      { label: $n5t('n5_see_in_photos'), icon: mdiImageMultipleOutline, onclick: () => photosOfAlbums([album.id]) },
      '-',
      ...(owned
        ? [
            { label: $n5t('n5_ctx_rename'), icon: mdiRenameOutline, onclick: () => void rename() },
            {
              label: $n5t('n5_move_to_folder'),
              icon: mdiFolderMoveOutline,
              onclick: () => void modalManager.show(MoveAlbumModal, { album }),
            },
            {
              label: $t('share'),
              icon: mdiShareVariantOutline,
              onclick: () => void modalManager.show(AlbumOptionsModal, { album }),
            },
          ]
        : []),
      ...(album.assetCount > 0
        ? [
            {
              label: $t('download'),
              icon: mdiDownload,
              onclick: () => actions.Download.onAction({ event: new MouseEvent('click'), action: actions.Download }),
            },
          ]
        : []),
      ...(owned
        ? [
            '-' as const,
            {
              label: $t('delete_album'),
              icon: mdiDeleteOutline,
              danger: true,
              onclick: () => actions.Delete.onAction({ event: new MouseEvent('click'), action: actions.Delete }),
            },
          ]
        : []),
    ];
  };

  // ---- a folder card
  const folderItems = (path: string): ContextItem[] => {
    const albums = sidebarAlbums.albums ?? [];
    const inside = albums.filter((album) => album.albumName.startsWith(`${path}${SEPARATOR}`));
    const rename = async () => {
      const current = albumNameSegments(path).at(-1)!;
      const name = await modalManager.show(FolderNameModal, {
        title: $n5t('n5_rename_folder'),
        label: $t('name'),
        submitText: $t('save'),
        value: current,
      });
      if (name?.trim() && name.trim() !== current) {
        const count = await renameFolder(albums, path, name);
        toastManager.success($n5t('n5_folder_renamed', { count }));
      }
    };
    const newAlbum = async () => {
      const name = await modalManager.show(FolderNameModal, {
        title: $n5t('n5_new_album_here'),
        label: $t('album_name'),
        submitText: $t('create'),
      });
      if (name) {
        await createAlbumInFolder(path, name);
      }
    };
    return [
      { label: $n5t('n5_ctx_open'), icon: mdiOpenInNew, onclick: () => void goto(folderHref(path)) },
      ...(inside.length > 0
        ? [
            {
              label: $n5t('n5_see_in_photos'),
              icon: mdiImageMultipleOutline,
              onclick: () => photosOfAlbums(inside.map(({ id }) => id)),
            },
          ]
        : []),
      '-',
      { label: $n5t('n5_new_album_here'), icon: mdiPlus, onclick: () => void newAlbum() },
      { label: $n5t('n5_rename_folder'), icon: mdiRenameOutline, onclick: () => void rename() },
    ];
  };

  const onContext = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || target.closest('input, textarea, [contenteditable], [data-n5-context-menu]')) {
      return;
    }
    const photo = target.closest<HTMLElement>('[data-asset]');
    const albumTile = target.closest<HTMLElement>('[data-n5-album-tile], [data-n5-album-row]');
    const folderTile = target.closest<HTMLElement>('[data-n5-folder-tile]');
    let items: ContextItem[] = [];
    if (photo?.dataset.asset) {
      items = photoItems(photo);
    } else if (albumTile) {
      const id = albumTile.dataset.n5AlbumTile ?? albumTile.dataset.n5AlbumRow;
      const album = sidebarAlbums.albums?.find((candidate) => candidate.id === id);
      items = album ? albumItems(album) : [];
    } else if (folderTile?.dataset.n5FolderTile) {
      items = folderItems(folderTile.dataset.n5FolderTile);
    }
    if (items.length > 0) {
      event.preventDefault();
      openContextMenu(event.clientX, event.clientY, items);
    }
  };

  let menu = $state<HTMLElement>();
  // kept inside the window
  const position = $derived.by(() => {
    const width = menu?.offsetWidth ?? 220;
    const height = menu?.offsetHeight ?? 0;
    return {
      left: Math.max(8, Math.min(contextMenu.x, innerWidth - width - 8)),
      top: Math.max(8, Math.min(contextMenu.y, innerHeight - height - 8)),
    };
  });

  const onMenuKey = (event: KeyboardEvent) => {
    // Keep menu navigation and Escape local so the grid keeps its selection.
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      closeContextMenu();
      return;
    }
    if (!menu || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) {
      return;
    }
    event.preventDefault();
    const items = [...menu.querySelectorAll('button')];
    const index = document.activeElement instanceof HTMLButtonElement ? items.indexOf(document.activeElement) : -1;
    const step = event.key === 'ArrowDown' ? 1 : -1;
    items.at(index === -1 ? (step > 0 ? 0 : -1) : (index + step) % items.length)?.focus();
  };

  const choose = (item: Exclude<ContextItem, '-'>) => {
    closeContextMenu();
    item.onclick();
  };
</script>

<svelte:document oncontextmenu={onContext} />
<svelte:window onblur={closeContextMenu} onresize={closeContextMenu} />

{#if contextMenu.open}
  <!-- a click anywhere else closes it -->
  <div
    class="fixed inset-0 z-60"
    role="presentation"
    onpointerdown={closeContextMenu}
    oncontextmenu={(event) => {
      event.preventDefault();
      closeContextMenu();
    }}
  ></div>
  <div
    bind:this={menu}
    {@attach focusTrap()}
    role="menu"
    tabindex="-1"
    onkeydown={onMenuKey}
    class="fixed z-61 max-h-[calc(100dvh-16px)] overflow-y-auto overscroll-contain p-1.25"
    style:left="{position.left}px"
    style:top="{position.top}px"
    data-n5-context-menu
    data-n5-photo-menu
  >
    {#each contextMenu.items as item, index (index)}
      {#if item === '-'}
        <div class="mx-2 my-1 h-px bg-n5-line" role="separator"></div>
      {:else}
        <button
          type="button"
          role="menuitem"
          class="flex w-full items-center text-start"
          data-danger={item.danger || undefined}
          onclick={() => choose(item)}
        >
          {#if item.icon}
            <PhotoIcon icon={item.icon} size={18} />
          {:else}
            <span class="size-4.5" aria-hidden="true"></span>
          {/if}
          <span class="flex-1">{item.label}</span>
        </button>
      {/if}
    {/each}
  </div>
{/if}

<style>
  [role='menuitem']:focus-visible {
    outline: 2px solid var(--n5-accent-line);
    outline-offset: -2px;
  }
  [role='menuitem'][data-danger] {
    color: light-dark(#b7352f, #ff9590);
  }
  [data-danger]:focus-visible {
    outline-color: currentColor;
  }
</style>
