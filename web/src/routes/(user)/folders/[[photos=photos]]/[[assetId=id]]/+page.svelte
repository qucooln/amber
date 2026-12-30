<script lang="ts">
  import ActionMenuItem from '#lib/components/ActionMenuItem.svelte';
  import OnEvents from '#lib/components/OnEvents.svelte';
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import ButtonContextMenu from '#lib/components/shared-components/context-menu/ButtonContextMenu.svelte';
  import GalleryViewer from '#lib/components/shared-components/gallery-viewer/GalleryViewer.svelte';
  import TreeBreadcrumbs from '#lib/components/shared-components/tree/TreeBreadcrumbs.svelte';
  import TreeItemThumbnails from '#lib/components/shared-components/tree/TreeItemThumbnails.svelte';
  import AssetSelectControlBar from '#lib/components/timeline/AssetSelectControlBar.svelte';
  import DeleteAssetsAction from '#lib/components/timeline/actions/DeleteAssetsAction.svelte';
  import DownloadAction from '#lib/components/timeline/actions/DownloadAction.svelte';
  import SetVisibilityAction from '#lib/components/timeline/actions/SetVisibilityAction.svelte';
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import type { Viewport } from '#lib/managers/timeline-manager/types.ts';
  import DeskTree from '#lib/n5/desk/DeskTree.svelte';
  import { n5t } from '#lib/n5/i18n.ts';
  import PhotoAction from '#lib/n5/theme/PhotoAction.svelte';
  import PhotoButton from '#lib/n5/theme/PhotoButton.svelte';
  import PhotoIcon from '#lib/n5/theme/PhotoIcon.svelte';
  import { createPreloadedQuery, queryClient } from '#lib/queries/client.ts';
  import { QueryKeys } from '#lib/queries/query-keys.ts';
  import { getFolderTreeQuery } from '#lib/queries/view.query.ts';
  import { Route } from '#lib/route.ts';
  import { getAssetBulkActions } from '#lib/services/asset.service.ts';
  import { isAssetViewerRoute } from '#lib/utils/navigation.ts';
  import { toTimelineAsset } from '#lib/utils/timeline-util.ts';
  import { joinPaths, type TreeNode } from '#lib/utils/tree-utils.ts';
  import { CommandPaletteDefaultProvider, toastManager } from '@immich/ui';
  import {
    mdiArrowLeft,
    mdiChevronRight,
    mdiContentCopy,
    mdiDotsVertical,
    mdiFolder,
    mdiFolderHome,
    mdiFolderOutline,
    mdiImageMultipleOutline,
    mdiImageOutline,
    mdiSelectAll,
    mdiVideoOutline,
  } from '@mdi/js';
  import { t } from 'svelte-i18n';
  import { afterNavigate, beforeNavigate, refreshAll } from '$app/navigation';
  import type { PageData } from './$types';

  interface Props {
    data: PageData;
  }

  let { data }: Props = $props();

  const query = createPreloadedQuery(getFolderTreeQuery);
  const root = $derived(query.data);

  // A single branch with no files of its own is already the desktop landing page.
  // Never skip a node whose direct assets need loading by the route.
  const single = $derived(root.size === 1 ? root.children.at(0) : undefined);
  const home = $derived(single && !single.hasAssets ? single : root);
  const current = $derived(data.tree.path ? data.tree : home);
  const crumbs = $derived([...(home.path ? [] : [home]), ...current.parents, ...(current.path ? [current] : [])]);

  // The standard template puts an unset capture date (0001-01-01) here.
  // A custom folder named "1" is still a real folder with that name.
  const unknownDate = (node: TreeNode) => /^\/data\/library\/[^/]+\/(IMAGE|VIDEO)\/1\/1-01$/.test(node.path);

  const folder = (node: TreeNode) => {
    if (unknownDate(node)) {
      return { name: $t('unknown_date'), icon: mdiFolderOutline };
    }
    if (!node.path) {
      return { name: $n5t('n5_folders'), icon: mdiFolderOutline };
    }
    // Only translate the media buckets of the standard library layout. A custom
    // folder called IMAGE or VIDEO keeps its own name. Single branches can be
    // collapsed into the bucket name, e.g. VIDEO/2025/2025-01.
    const bucket = /^\/data\/library\/[^/]+\/(IMAGE|VIDEO)(\/.*)?$/.exec(node.path);
    if (bucket && (!node.parent?.path || /^\/data\/library\/[^/]+$/.test(node.parent.path))) {
      const video = bucket[1] === 'VIDEO';
      return {
        name: $n5t(video ? 'n5_nav_videos' : 'n5_nav_photos') + (bucket[2] ?? ''),
        icon: video ? mdiVideoOutline : mdiImageOutline,
      };
    }
    if (
      /^\/data\/library\/[^/]+$/.test(node.path) &&
      node.children.some(({ value }) => /^(IMAGE|VIDEO)(\/|$)/.test(value))
    ) {
      return { name: $n5t('n5_folder_library'), icon: mdiImageMultipleOutline };
    }
    return { name: node.value, icon: mdiFolderOutline };
  };

  const subfolders = (node: TreeNode) => {
    const count = node.size;
    if (!count) {
      return '';
    }
    const label = count === 1 ? $n5t('n5_folder_child') : $n5t('n5_folder_children', { count });
    const years = node.children
      .filter((child) => !unknownDate(child))
      .map(({ value }) => value.split('/', 1)[0])
      .sort();
    return years.length > 1 && years.every((year) => /^(19|20)\d{2}$/.test(year))
      ? `${label} · ${years[0]}–${years.at(-1)}`
      : label;
  };

  let pathField = $state<HTMLInputElement>();
  const copyPath = async () => {
    // A local NAS over HTTP lacks navigator.clipboard. Leave the original text
    // selected for a manual copy if the browser also disallows the fallback.
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(current.path);
      } else {
        pathField?.select();
        if (!document.execCommand('copy')) {
          return;
        }
      }
      toastManager.info($t('copied_to_clipboard'));
    } catch {
      pathField?.select();
    }
  };

  const viewport: Viewport = $state({ width: 0, height: 0 });
  let folderScrollContainer: HTMLElement | undefined = $state();
  let savedScrollTop = 0;

  const getLinkForPath = (path: string) => Route.folders({ path });

  const getChildLink = (folderName: string) => getLinkForPath(joinPaths(data.tree.path, folderName));

  beforeNavigate(({ to, shallow, type }) => {
    if (shallow && type === 'goto') return;

    if (isAssetViewerRoute(to)) {
      savedScrollTop = folderScrollContainer?.scrollTop ?? 0;
    }
  });

  afterNavigate(({ from, shallow, type }) => {
    if (shallow && type === 'goto') return;

    assetMultiSelectManager.clear();

    if (isAssetViewerRoute(from) && folderScrollContainer) {
      folderScrollContainer.scrollTop = savedScrollTop;
    }
  });

  const triggerAssetUpdate = async () => {
    assetMultiSelectManager.clear();
    if (data.tree.path) {
      await queryClient.invalidateQueries({ queryKey: QueryKeys.folderAssets({ path: data.tree.path }) });
    }
    await refreshAll();
  };

  const handleSetVisibility = () => {
    void triggerAssetUpdate();
  };

  const handleSelectAllAssets = () => {
    if (!data.pathAssets) {
      return;
    }

    assetMultiSelectManager.selectAssets(data.pathAssets.map((asset) => toTimelineAsset(asset)));
  };
</script>

<!-- n5: on a computer the tree sits beside the folder in its
     own soft panel (no «explorer» sidebar next to the app's), the way down above it, the folder's own folders as cards -->
<UserPageLayout title={data.meta.title}>
  <OnEvents
    onAssetsDelete={triggerAssetUpdate}
    onAssetsArchive={triggerAssetUpdate}
    onAssetsUnarchive={triggerAssetUpdate}
    onAssetsUpdate={triggerAssetUpdate}
  />

  <div class="md:hidden">
    <TreeBreadcrumbs node={data.tree} icon={mdiFolderHome} title={$t('folders')} getLink={getLinkForPath} />
  </div>

  <section
    class="mt-2 h-[calc(100%-(--spacing(25)))] immich-scrollbar overflow-auto md:mt-0 md:h-full md:px-5"
    bind:this={folderScrollContainer}
  >
    <div class="md:grid md:grid-cols-[220px_minmax(0,1fr)] md:items-start md:gap-6">
      <nav
        class="sticky top-0 hidden max-h-[calc(100dvh-10rem)] flex-col gap-px overflow-y-auto rounded-xl bg-n5-fg/3 p-1 md:flex"
        aria-label={$t('folders')}
      >
        {#if root}
          <DeskTree
            node={root}
            active={current.path}
            icon={mdiFolderOutline}
            {folder}
            count={(node) => node.size || undefined}
            getLink={getLinkForPath}
          />
        {/if}
      </nav>
      <div class="min-w-0">
        <div class="mb-3 hidden min-h-[34px] flex-wrap items-center gap-2 text-[13px] md:flex" data-n5-pathbar>
          {#if current.parent && current.path !== home.path}
            <a
              href={getLinkForPath(current.parent.path)}
              aria-label={$t('to_parent')}
              title={$t('to_parent')}
              class="rounded-md p-1 hover:bg-n5-fg/5"
            >
              <PhotoIcon icon={mdiArrowLeft} size={16} />
            </a>
          {/if}
          <nav class="flex min-w-0 flex-wrap items-center gap-1" aria-label={$n5t('n5_ins_path')}>
            {#each crumbs as node, i (node.path)}
              {#if i > 0}
                <PhotoIcon icon={mdiChevronRight} size={12} class="text-n5-faint" />
              {/if}
              {#if node.path === current.path}
                <span class="truncate text-sm font-semibold" aria-current="page">{folder(node).name}</span>
              {:else}
                <a
                  href={getLinkForPath(node.path)}
                  title={node.path}
                  class="max-w-52 truncate text-n5-muted hover:text-n5-accent-deep dark:hover:text-n5-accent-text"
                >
                  {folder(node).name}
                </a>
              {/if}
            {/each}
          </nav>
          {#if current.path}
            <div class="ms-auto flex min-w-0 items-center gap-1 text-n5-muted">
              <input
                type="text"
                readonly
                bind:this={pathField}
                value={current.path}
                title={current.path}
                aria-label={$n5t('n5_ins_path')}
                class:sr-only={current.path === folder(current).name}
                class="min-w-0 truncate bg-transparent text-end font-mono text-[11.5px]"
                size={Math.min(current.path.length + 1, 42)}
                onfocus={() => pathField?.select()}
              />
              <button
                type="button"
                class="rounded-md p-1.5 hover:bg-n5-fg/5 hover:text-n5-fg"
                title={$n5t('n5_copy_path')}
                aria-label={$n5t('n5_copy_path')}
                onclick={copyPath}
              >
                <PhotoIcon icon={mdiContentCopy} size={15} />
              </button>
            </div>
          {/if}
        </div>
        <div class="md:hidden">
          <TreeItemThumbnails items={data.tree.children} icon={mdiFolder} href={getChildLink} />
        </div>
        {#if current.size > 0}
          <div
            class="mb-4 hidden grid-cols-[repeat(auto-fill,minmax(min(100%,276px),1fr))] gap-3 md:grid"
            data-n5-tree-cards
          >
            {#each current.children as child (child.path)}
              {const display = $derived(folder(child))}
              <a
                href={getLinkForPath(child.path)}
                title={child.path}
                data-sveltekit-reset={false}
                class="group flex items-center gap-3 rounded-xl border border-n5-line bg-n5-fg/2 p-3 transition-colors hover:bg-n5-fg/5.5"
              >
                <span
                  class="grid size-10 shrink-0 place-items-center rounded-[10px] bg-n5-accent-bg text-n5-accent-deep dark:text-n5-accent-text"
                >
                  <PhotoIcon icon={display.icon} size={21} />
                </span>
                <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                  <b class="truncate text-sm font-semibold">{display.name}</b>
                  {#if child.size > 0}
                    <small class="text-xs text-balance text-n5-muted tabular-nums">{subfolders(child)}</small>
                  {/if}
                </span>
                <PhotoIcon icon={mdiChevronRight} size={14} class="text-n5-faint group-hover:text-n5-fg" />
              </a>
            {/each}
          </div>
        {:else if !data.pathAssets?.length}
          <p class="hidden py-6 text-sm text-n5-muted md:block">{$n5t('n5_folder_empty')}</p>
        {/if}

        <!-- Assets -->
        {#if data.pathAssets && data.pathAssets.length > 0}
          <div bind:clientHeight={viewport.height} bind:clientWidth={viewport.width} class="mt-2">
            <GalleryViewer
              assets={data.pathAssets}
              assetInteraction={assetMultiSelectManager}
              {viewport}
              showAssetName={true}
              pageHeaderOffset={54}
              onReload={triggerAssetUpdate}
            />
          </div>
        {/if}
      </div>
    </div>
  </section>
</UserPageLayout>

{#if assetMultiSelectManager.selectionActive}
  <div class="fixed inset-s-0 top-0 w-full">
    <AssetSelectControlBar>
      {const Actions = $derived(getAssetBulkActions($t))}
      <CommandPaletteDefaultProvider name={$t('assets')} actions={Object.values(Actions)} />
      <PhotoAction action={Actions.CreateSharedLink} />
      <PhotoButton aria-label={$t('select_all')} icon={mdiSelectAll} onclick={handleSelectAllAssets} />
      <PhotoAction action={Actions.AddToAlbum} />
      <PhotoAction action={Actions.Favorite} />
      <PhotoAction action={Actions.Unfavorite} />

      <ButtonContextMenu icon={mdiDotsVertical} title={$t('menu')}>
        <DownloadAction menuItem />
        <ActionMenuItem action={Actions.ChangeDate} />
        <ActionMenuItem action={Actions.ChangeDescription} />
        <ActionMenuItem action={Actions.ChangeLocation} />
        <ActionMenuItem action={Actions.Archive} />
        <ActionMenuItem action={Actions.Unarchive} />
        <SetVisibilityAction menuItem onVisibilitySet={handleSetVisibility} />
        <ActionMenuItem action={Actions.Tag} />
        <DeleteAssetsAction menuItem onAssetDelete={triggerAssetUpdate} onUndoDelete={triggerAssetUpdate} />
        <hr />

        <ActionMenuItem action={Actions.RegenerateThumbnailJob} />
        <ActionMenuItem action={Actions.RefreshMetadataJob} />
        <ActionMenuItem action={Actions.TranscodeVideoJob} />
      </ButtonContextMenu>
    </AssetSelectControlBar>
  </div>
{/if}
