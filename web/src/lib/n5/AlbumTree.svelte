<script lang="ts">
  import ButtonContextMenu from '#lib/components/shared-components/context-menu/ButtonContextMenu.svelte';
  import MenuOption from '#lib/components/shared-components/context-menu/MenuOption.svelte';
  import { getAllAlbumsQuery } from '#lib/queries/album.query.ts';
  import { createQuery } from '#lib/queries/client.ts';
  import { Route } from '#lib/route.ts';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { Icon, modalManager, toastManager } from '@immich/ui';
  import {
    mdiCheck,
    mdiChevronDown,
    mdiChevronRight,
    mdiDotsHorizontal,
    mdiDrag,
    mdiFolderOutline,
    mdiPlus,
    mdiRenameOutline,
    mdiSwapVertical,
  } from '@mdi/js';
  import { untrack } from 'svelte';
  import { t } from 'svelte-i18n';
  import { page } from '$app/state';
  import FolderNameModal from './FolderNameModal.svelte';
  import { folderOf } from './album-path.ts';
  import {
    buildAlbumTree,
    folderPathsOf,
    nodeKey,
    reorder,
    type AlbumTreeFolder,
    type AlbumTreeNode,
  } from './album-tree.ts';
  import { createAlbumInFolder, moveAlbumToFolder, renameFolder, toastMovedWithUndo } from './folder-actions.ts';
  import { n5t } from './i18n.ts';
  import { albumOrder, loadAlbumOrder, openAlbumFolders, saveAlbumOrder, sidebarAlbums } from './sidebar-albums.svelte';

  // n5: every album in the sidebar as an iCloud-style folder tree (upstream only shows the 3 most recent albums)

  // Observe the same album list as the albums page. Immich invalidates this query on create, edit and delete.
  const albums = createQuery(() => ({ ...getAllAlbumsQuery(), meta: { error: { toast: 'failed_to_load_assets' } } }));
  $effect(() => {
    sidebarAlbums.albums = albums.data;
  });

  $effect(() => {
    if (!albumOrder.value) {
      void loadAlbumOrder();
    }
  });

  const tree = $derived(buildAlbumTree(sidebarAlbums.albums ?? [], albumOrder.value ?? {}));
  const isCurrent = (id: string) => page.url.pathname.startsWith(Route.viewAlbum({ id }));
  const currentAlbum = $derived(sidebarAlbums.albums?.find(({ id }) => isCurrent(id)));

  // reveal the album being viewed
  $effect(() => {
    const folders = currentAlbum ? folderPathsOf(currentAlbum) : [];
    const open = untrack(() => $openAlbumFolders);
    const missing = folders.filter((path) => !open.includes(path));
    if (missing.length > 0) {
      openAlbumFolders.update((paths) => [...paths, ...missing]);
    }
  });

  const toggle = (path: string) =>
    openAlbumFolders.update((paths) => (paths.includes(path) ? paths.filter((p) => p !== path) : [...paths, path]));

  const newAlbumIn = async (folder: AlbumTreeFolder) => {
    const name = await modalManager.show(FolderNameModal, {
      title: $n5t('n5_new_album_here'),
      label: $t('album_name'),
      submitText: $t('create'),
    });
    if (name) {
      await createAlbumInFolder(folder.path, name);
    }
  };

  const rename = async (folder: AlbumTreeFolder) => {
    const name = await modalManager.show(FolderNameModal, {
      title: $n5t('n5_rename_folder'),
      label: $t('name'),
      submitText: $t('save'),
      value: folder.name,
    });
    if (name && name !== folder.name) {
      const count = await renameFolder(sidebarAlbums.albums ?? [], folder.path, name);
      toastManager.success($n5t('n5_folder_renamed', { count }));
    }
  };

  // ---- moving and ordering, only in reorder mode ----
  // drag a row by its handle (pointer events, so it works with a finger as well as a mouse): the upper/lower edge of
  // another row puts it before/after, the middle of a folder moves an album into it
  type Zone = 'before' | 'after' | 'into';
  type Row = { node: AlbumTreeNode; parent: string; siblings: AlbumTreeNode[] };

  // reordering: the sidebar puts the switch on its «albums» row (Amber); ownSwitch: draw our own switch instead
  let { reordering = $bindable(false), ownSwitch = true }: { reordering?: boolean; ownSwitch?: boolean } = $props();
  let dragged = $state<Row>();
  let hint = $state<{ row: string; zone: Zone }>();

  $effect(() => {
    if (!reordering) {
      untrack(() => (dragged = hint = undefined));
    }
  });

  const rowId = (parent: string, node: AlbumTreeNode) => `${parent}|${nodeKey(node)}`;

  const rows = $derived.by(() => {
    const map: Record<string, Row> = {};
    const walk = (siblings: AlbumTreeNode[], parent: string) => {
      for (const node of siblings) {
        map[rowId(parent, node)] = { node, parent, siblings };
        if (node.kind === 'folder') {
          walk(node.children, node.path);
        }
      }
    };
    walk(tree, '');
    return map;
  });

  const zoneOf = (target: AlbumTreeNode, rect: DOMRect, y: number): Zone => {
    const at = rect.height > 0 ? (y - rect.top) / rect.height : 0.5;
    if (target.kind === 'folder' && dragged?.node.kind === 'album') {
      return at < 0.25 ? 'before' : at > 0.75 ? 'after' : 'into';
    }
    return at < 0.5 ? 'before' : 'after';
  };

  // folders only move among their siblings; albums can also go into or next to another folder's items
  const canDrop = ({ node, parent }: Row, zone: Zone) => {
    if (!dragged || (nodeKey(node) === nodeKey(dragged.node) && parent === dragged.parent)) {
      return false;
    }
    if (zone === 'into') {
      return node.kind === 'folder' && dragged.node.kind === 'album';
    }
    return dragged.node.kind === 'album' || parent === dragged.parent;
  };

  const place = async (item: Row, target: Row, zone: Zone) => {
    if (item.node.kind === 'album' && zone === 'into' && target.node.kind === 'folder') {
      const from = folderOf(item.node.album.albumName);
      const moved = await moveAlbumToFolder(item.node.album, target.node.path);
      if (moved) {
        toastMovedWithUndo([{ album: moved, from }], target.node.path);
      }
      return;
    }
    if (
      item.node.kind === 'album' &&
      target.parent !== item.parent &&
      !(await moveAlbumToFolder(item.node.album, target.parent))
    ) {
      return;
    }
    const order = albumOrder.value ?? {};
    await saveAlbumOrder(
      reorder(order, target.parent, target.siblings, nodeKey(item.node), nodeKey(target.node), zone === 'after'),
    );
  };

  const onHandleDown = (event: PointerEvent, row: Row) => {
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    dragged = row;
  };

  const onHandleMove = (event: PointerEvent) => {
    if (!dragged) {
      return;
    }
    const element = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-n5-row]');
    const target = element ? rows[element.dataset.n5Row ?? ''] : undefined;
    const zone = target && element ? zoneOf(target.node, element.getBoundingClientRect(), event.clientY) : undefined;
    hint = target && zone && canDrop(target, zone) ? { row: rowId(target.parent, target.node), zone } : undefined;
    // keep the list scrolling while dragging near the edges of the sidebar
    const sidebar = document.querySelector('#sidebar');
    const bounds = sidebar?.getBoundingClientRect();
    if (sidebar && bounds && bounds.height > 0) {
      if (event.clientY < bounds.top + 48) {
        sidebar.scrollBy(0, -12);
      } else if (event.clientY > bounds.bottom - 48) {
        sidebar.scrollBy(0, 12);
      }
    }
  };

  const onHandleUp = async () => {
    const item = dragged;
    const target = hint ? rows[hint.row] : undefined;
    const zone = hint?.zone;
    dragged = hint = undefined;
    if (item && target && zone) {
      await place(item, target, zone);
    }
  };

  // n5 (Amber): rows like the sidebar's own items; the top level sits level with «favorites» (an icon at 30px), each
  // folder level 18px further in, the same steps as the sidebar
  const rowClass =
    'flex w-full place-items-center gap-2 rounded-md py-1.5 pe-2.5 text-n5-fg/75 hover:bg-n5-fg/5 hover:text-n5-fg';
  const indent = (depth: number) => `padding-inline-start: ${9 + depth * 18}px`;
  const hintClass = (row: string) => {
    if (hint?.row !== row) {
      return '';
    }
    if (hint.zone === 'into') {
      return 'bg-primary/10 text-primary';
    }
    const edge = hint.zone === 'before' ? 'before:top-0' : 'before:bottom-0';
    return `before:absolute before:inset-x-0 before:h-0.5 before:bg-primary ${edge}`;
  };
</script>

{#snippet handle(row: Row)}
  <button
    type="button"
    class="flex shrink-0 cursor-grab touch-none items-center rounded-full p-1.5 text-n5-muted hover:text-n5-fg"
    aria-label="{$n5t('n5_drag_handle')} {row.node.name}"
    onpointerdown={(event) => onHandleDown(event, row)}
    onpointermove={onHandleMove}
    onpointerup={onHandleUp}
    onpointercancel={() => (dragged = hint = undefined)}
  >
    <Icon icon={mdiDrag} size="1.25em" aria-hidden />
  </button>
{/snippet}

{#snippet nodes(list: AlbumTreeNode[], depth: number, parent: string)}
  {#each list as node (node.kind === 'folder' ? `folder:${node.path}` : node.album.id)}
    {const id = $derived(rowId(parent, node))}
    {const moving = $derived(dragged && rowId(dragged.parent, dragged.node) === id)}
    {#if node.kind === 'folder'}
      {const open = $derived($openAlbumFolders.includes(node.path))}
      <div
        role="group"
        data-n5-row={id}
        class="group relative flex w-full items-center rounded-md hover:bg-n5-fg/5 {hintClass(id)} {moving
          ? 'opacity-50'
          : ''}"
      >
        <button
          type="button"
          class="{rowClass} min-w-0 grow hover:bg-transparent"
          style={indent(depth)}
          title={node.path}
          aria-expanded={open}
          onclick={() => toggle(node.path)}
        >
          <Icon icon={open ? mdiChevronDown : mdiChevronRight} size="1em" class="shrink-0" aria-hidden />
          <Icon icon={mdiFolderOutline} size="1.25em" class="shrink-0" aria-hidden />
          <span class="grow truncate text-start text-[13.5px]">{node.name}</span>
          {#if !reordering}
            <span class="font-mono text-[11px] text-n5-muted tabular-nums">{node.albumCount}</span>
          {/if}
        </button>
        {#if reordering}
          {@render handle({ node, parent, siblings: list })}
        {:else}
          <ButtonContextMenu
            icon={mdiDotsHorizontal}
            title={$n5t('n5_folder_options')}
            size="small"
            variant="ghost"
            color="secondary"
            align="bottom-right"
            direction="left"
            class="pointer-fine:hidden pointer-fine:group-focus-within:block pointer-fine:group-hover:block"
          >
            <MenuOption icon={mdiPlus} text={$n5t('n5_new_album_here')} onClick={() => newAlbumIn(node)} />
            <MenuOption icon={mdiRenameOutline} text={$n5t('n5_rename_folder')} onClick={() => rename(node)} />
          </ButtonContextMenu>
        {/if}
      </div>
      {#if open}
        {@render nodes(node.children, depth + 1, node.path)}
      {/if}
    {:else}
      {const current = $derived(isCurrent(node.album.id))}
      {#snippet albumRow()}
        <span class="w-[1em] shrink-0" aria-hidden="true"></span>
        <span
          class="size-5 shrink-0 rounded-sm bg-gray-200 bg-cover dark:bg-gray-600"
          style={node.album.albumThumbnailAssetId
            ? `background-image:url('${getAssetMediaUrl({ id: node.album.albumThumbnailAssetId })}')`
            : ''}
          aria-hidden="true"
        ></span>
        <span class="grow truncate text-[13.5px]">{node.name}</span>
      {/snippet}
      {#if reordering}
        <div
          data-n5-row={id}
          class="relative flex w-full items-center rounded-md {hintClass(id)} {moving ? 'opacity-50' : ''}"
        >
          <div class="{rowClass} min-w-0 grow hover:bg-transparent hover:text-inherit" style={indent(depth)}>
            {@render albumRow()}
          </div>
          {@render handle({ node, parent, siblings: list })}
        </div>
      {:else}
        <a
          href={Route.viewAlbum(node.album)}
          title={node.album.albumName}
          aria-current={current ? 'page' : undefined}
          draggable="false"
          data-n5-drop-album={node.album.id}
          class="{rowClass} {current ? 'bg-n5-fg/7 text-n5-fg' : ''}"
          style={indent(depth)}
        >
          {@render albumRow()}
        </a>
      {/if}
    {/if}
  {/each}
{/snippet}

<!-- sits on the right of the "Albums" row above (the tree is rendered right below it) -->
{#if ownSwitch}
  <div class="relative h-0">
    <button
      type="button"
      class="absolute inset-e-3 top-[-2.4rem] z-1 flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium {reordering
        ? 'bg-primary text-light'
        : 'text-gray-500 hover:bg-subtle hover:text-primary dark:text-gray-400'}"
      onclick={() => (reordering = !reordering)}
    >
      <Icon icon={reordering ? mdiCheck : mdiSwapVertical} size="1.2em" aria-hidden />
      {reordering ? $n5t('n5_done') : $n5t('n5_reorder')}
    </button>
  </div>
{/if}
{@render nodes(tree, 0, '')}
