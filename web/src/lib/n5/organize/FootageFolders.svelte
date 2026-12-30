<script lang="ts">
  import EmptyPlaceholder from '#lib/components/shared-components/EmptyPlaceholder.svelte';
  import ButtonContextMenu from '#lib/components/shared-components/context-menu/ButtonContextMenu.svelte';
  import MenuOption from '#lib/components/shared-components/context-menu/MenuOption.svelte';
  import GalleryViewer from '#lib/components/shared-components/gallery-viewer/GalleryViewer.svelte';
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import type { Viewport } from '#lib/managers/timeline-manager/types.ts';
  import PhotoButton from '#lib/n5/theme/PhotoButton.svelte';
  import { getBytesWithUnit } from '#lib/utils/byte-units.ts';
  import { handleError } from '#lib/utils/handle-error.ts';
  import type { AssetResponseDto } from '@immich/sdk';
  import { Icon, IconButton, modalManager, toastManager } from '@immich/ui';
  import {
    mdiChevronRight,
    mdiDeleteOutline,
    mdiDotsVertical,
    mdiFolderMoveOutline,
    mdiFolderOutline,
    mdiFolderPlusOutline,
    mdiRefresh,
    mdiRenameOutline,
  } from '@mdi/js';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import FolderNameModal from '../FolderNameModal.svelte';
  import type { FootageSpace } from '../footage-spaces.svelte';
  import FootageBadge from '../footage/FootageBadge.svelte';
  import FootageSelectionBar from '../footage/FootageSelectionBar.svelte';
  import { getFootageAssets, loadFootageItems } from '../footage/footage-data.ts';
  import type { FootageItem } from '../footage/footage-filter.ts';
  import { n5t, type N5Message } from '../i18n.ts';
  import { marquee } from '../marquee/marquee.ts';
  import { gridMarquee } from '../marquee/select-by-marquee.ts';
  import FootageUploads from '../upload/FootageUploads.svelte';
  import UploadButton from '../upload/UploadButton.svelte';
  import UploadDropZone from '../upload/UploadDropZone.svelte';
  import { enqueueUploads, onUploadsFinished } from '../upload/upload-queue.svelte.ts';
  import FolderTree from './FolderTree.svelte';
  import MoveToFolderModal from './MoveToFolderModal.svelte';
  import { deleteFootage } from './delete-footage.ts';
  import { createFolder, loadFolderTree, moveToFolder, renameItem, scanSpace } from './organize-data.ts';
  import {
    clipsIn,
    crumbs,
    findFolder,
    folderStats,
    isSameOrInside,
    summarize,
    type OrganizeError,
    type OrganizeResult,
    type FolderTree as Tree,
  } from './organize-tree.ts';

  interface Props {
    spaces: FootageSpace[];
  }

  let { spaces }: Props = $props();

  // n5: the footage folders as they are on disk; organizing them changes the files, never deletes any
  const space = $derived(spaces[0]);

  let tree = $state<Tree>();
  let items = $state<FootageItem[]>();

  const reload = async () => {
    const [folders, clipsOfSpace] = await Promise.all([loadFolderTree(space.id), loadFootageItems(space.id)]);
    tree = folders;
    items = clipsOfSpace;
  };

  $effect(() => {
    if (space) {
      void reload().catch((error) => handleError(error, $n5t('n5_organize_error_failed')));
    }
  });

  const current = $derived(page.url.searchParams.get('path') ?? tree?.roots[0]?.path);
  const folder = $derived(tree && current ? findFolder(tree, current) : undefined);
  const isRoot = $derived(!!tree?.roots.some((root) => root.path === current));
  const trail = $derived(tree && current ? crumbs(tree, current) : []);
  const clips = $derived(items && current ? clipsIn(items, current) : []);
  const itemsById = $derived(new Map((items ?? []).map((item) => [item.id, item])));

  // the gallery needs the assets of the clips in this folder
  let assets = $state<AssetResponseDto[]>([]);
  // the whole list is laid out (the wrapper grows with it), like collections do; the page scrolls around it
  const viewport: Viewport = $state({ width: 0, height: 0 });
  $effect(() => {
    const ids = clips.map(({ id }) => id);
    let cancelled = false;
    void (ids.length > 0 ? getFootageAssets(ids) : Promise.resolve([]))
      .catch(() => [] as AssetResponseDto[])
      .then((found) => {
        if (!cancelled) {
          assets = found;
        }
      });
    return () => {
      cancelled = true;
    };
  });

  // drag a box over the clips to select them (mouse)
  const selectByBox = gridMarquee(() => assets);

  const formatSize = (bytes: number) => {
    const [value, unit] = getBytesWithUnit(bytes);
    return `${value} ${unit}`;
  };
  const statsText = (path: string) => {
    const { count, size } = items ? folderStats(items, path) : { count: 0, size: 0 };
    return $n5t('n5_folder_clips', { count, size: formatSize(size) });
  };

  const open = (path: string) => goto(`/footage/folders?path=${encodeURIComponent(path)}`);

  const reason = (error: OrganizeError = 'failed') =>
    $n5t(`n5_organize_error_${error.replaceAll('-', '_')}` as N5Message);

  const report = (results: OrganizeResult[]) => {
    const { done, failed } = summarize(results);
    if (failed.length === 0) {
      toastManager.success($n5t('n5_organize_done', { count: done }));
      return;
    }
    const first = `${failed[0].name}：${reason(failed[0].error)}`;
    toastManager.warning(
      done === 0
        ? $n5t('n5_organize_none', { reason: first })
        : $n5t('n5_organize_partly', { count: done, failed: failed.length, reason: first }),
    );
  };

  const askMove = async ({ assetIds = [], folders = [] }: { assetIds?: string[]; folders?: string[] }) => {
    if (!tree) {
      return;
    }
    const target = await modalManager.show(MoveToFolderModal, {
      tree,
      from: current,
      // a folder cannot go into itself
      disabled: (path: string) => folders.some((moving) => isSameOrInside(moving, path)),
    });
    if (!target) {
      return;
    }
    try {
      const { results } = await moveToFolder(space.id, { assetIds, folders, target });
      report(results);
      assetMultiSelectManager.clear();
      await reload();
      // the folder you were in moved: follow it
      const movedHere = results.find((result) => result.ok && result.kind === 'folder' && result.path === current);
      if (movedHere) {
        await open(movedHere.to);
      }
    } catch (error) {
      handleError(error, reason());
    }
  };

  const askRename = async (item: { assetId?: string; folder?: string; name: string }) => {
    const name = await modalManager.show(FolderNameModal, {
      title: $n5t('n5_rename'),
      label: $n5t('n5_folder_name'),
      submitText: $n5t('n5_rename'),
      value: item.name,
      icon: mdiRenameOutline,
    });
    if (!name || name === item.name) {
      return;
    }
    try {
      const result = await renameItem(space.id, { assetId: item.assetId, folder: item.folder, name });
      if (!result.ok) {
        toastManager.warning(reason(result.error));
        return;
      }
      toastManager.success($n5t('n5_renamed'));
      assetMultiSelectManager.clear();
      await reload();
      if (item.folder && item.folder === current) {
        await open(result.to);
      }
    } catch (error) {
      handleError(error, reason());
    }
  };

  const askNewFolder = async () => {
    if (!current) {
      return;
    }
    const name = await modalManager.show(FolderNameModal, {
      title: $n5t('n5_folder_new'),
      label: $n5t('n5_folder_name'),
      submitText: $n5t('n5_folder_new'),
      icon: mdiFolderPlusOutline,
    });
    if (!name) {
      return;
    }
    try {
      const result = await createFolder(space.id, current, name);
      if (result.ok) {
        await reload();
      } else {
        toastManager.warning(reason(result.error));
      }
    } catch (error) {
      handleError(error, reason());
    }
  };

  const askDeleteFolder = async (folderPath: string) => {
    const { count, size } = items ? folderStats(items, folderPath) : { count: 0, size: 0 };
    const deleted = await deleteFootage(
      space.id,
      { folders: [folderPath] },
      {
        title: $n5t('n5_delete_folder'),
        prompt: $n5t('n5_delete_folder_prompt', { name: nameOf(folderPath), count, size: formatSize(size) }),
      },
    );
    if (!deleted) {
      return;
    }
    await reload();
    // the folder you were in is gone: go up
    if (current && isSameOrInside(folderPath, current)) {
      await open(folderPath.slice(0, folderPath.lastIndexOf('/')));
    }
  };

  // uploads go into the folder you are in; the import runs on the server, so look again a little later too
  const upload = (files: File[]) => {
    if (current) {
      enqueueUploads(space.id, files, current);
    }
  };
  $effect(() =>
    onUploadsFinished(() => {
      for (const delay of [1500, 6000, 15_000]) {
        setTimeout(() => void reload().catch(() => {}), delay);
      }
    }),
  );

  const scan = async () => {
    try {
      await scanSpace(space.id);
      toastManager.primary($n5t('n5_folder_scan_started'));
    } catch (error) {
      handleError(error, reason());
    }
  };

  const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
  // a clip is renamed without its extension (the server keeps it)
  const clipName = (fileName: string) => fileName.replace(/\.[^.]+$/, '');

  const selectedIds = () => assetMultiSelectManager.assets.map(({ id }) => id);
  const renameSelected = () => {
    const [selected] = assetMultiSelectManager.assets;
    const asset = assets.find(({ id }) => id === selected?.id);
    if (asset) {
      void askRename({ assetId: asset.id, name: clipName(asset.originalFileName) });
    }
  };
</script>

{#if space}
  <div class="flex h-full gap-4" data-n5-folders>
    {#if tree}
      <aside
        class="hidden w-64 shrink-0 immich-scrollbar overflow-y-auto border-e border-gray-200 pe-2 sm:block dark:border-gray-700"
      >
        <FolderTree
          {tree}
          {current}
          counts={(path) => (items ? folderStats(items, path).count : undefined)}
          onSelect={open}
        />
      </aside>
    {/if}

    <UploadDropZone target={trail.at(-1)?.name ?? ''} onFiles={upload} class="min-w-0 flex-1">
      <section class="h-full immich-scrollbar overflow-y-auto pb-4" data-n5-folder-view>
        <div class="flex items-start gap-2">
          <div class="min-w-0 flex-1">
            <nav class="flex flex-wrap items-center gap-0.5 text-sm" aria-label={$n5t('n5_folders')} data-n5-crumbs>
              {#each trail as crumb, index (crumb.path)}
                {#if index > 0}
                  <Icon icon={mdiChevronRight} size="1em" class="text-gray-400" aria-hidden />
                {/if}
                <button
                  type="button"
                  class={[
                    'max-w-48 truncate rounded-sm px-1 py-0.5 hover:bg-subtle',
                    index === trail.length - 1 ? 'font-medium' : 'text-gray-500',
                  ]}
                  onclick={() => open(crumb.path)}
                >
                  {crumb.name}
                </button>
              {/each}
            </nav>
            {#if current}
              <p class="px-1 text-xs text-gray-500">{statsText(current)}</p>
            {/if}
          </div>
          <UploadButton onFiles={upload} />
          <IconButton
            shape="round"
            color="secondary"
            variant="ghost"
            aria-label={$n5t('n5_folder_new')}
            icon={mdiFolderPlusOutline}
            onclick={askNewFolder}
          />
          <IconButton
            shape="round"
            color="secondary"
            variant="ghost"
            aria-label={$n5t('n5_folder_scan')}
            icon={mdiRefresh}
            onclick={scan}
          />
          {#if current && !isRoot}
            <ButtonContextMenu icon={mdiDotsVertical} title={$n5t('n5_folder_options')}>
              <MenuOption
                icon={mdiRenameOutline}
                text={$n5t('n5_rename')}
                onClick={() => askRename({ folder: current, name: nameOf(current) })}
              />
              <MenuOption
                icon={mdiFolderMoveOutline}
                text={$n5t('n5_move_to_folder')}
                onClick={() => askMove({ folders: [current] })}
              />
              <MenuOption
                icon={mdiDeleteOutline}
                text={$n5t('n5_delete_folder')}
                onClick={() => askDeleteFolder(current)}
              />
            </ButtonContextMenu>
          {/if}
        </div>

        {#if folder && folder.children.length > 0}
          <div
            class="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))]"
            data-n5-subfolders
          >
            {#each folder.children as child (child.path)}
              <div
                class="flex items-center gap-1 rounded-xl border border-gray-200 py-1 ps-3 pe-1 dark:border-gray-700"
              >
                <button
                  type="button"
                  class="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-start"
                  onclick={() => open(child.path)}
                >
                  <Icon icon={mdiFolderOutline} size="1.5em" class="shrink-0 text-primary" aria-hidden />
                  <span class="min-w-0">
                    <span class="block truncate text-sm font-medium">{child.name}</span>
                    <span class="block truncate text-xs text-gray-500">{statsText(child.path)}</span>
                  </span>
                </button>
                <ButtonContextMenu icon={mdiDotsVertical} title={$n5t('n5_folder_options')}>
                  <MenuOption
                    icon={mdiRenameOutline}
                    text={$n5t('n5_rename')}
                    onClick={() => askRename({ folder: child.path, name: child.name })}
                  />
                  <MenuOption
                    icon={mdiFolderMoveOutline}
                    text={$n5t('n5_move_to_folder')}
                    onClick={() => askMove({ folders: [child.path] })}
                  />
                  <MenuOption
                    icon={mdiDeleteOutline}
                    text={$n5t('n5_delete_folder')}
                    onClick={() => askDeleteFolder(child.path)}
                  />
                </ButtonContextMenu>
              </div>
            {/each}
          </div>
        {/if}

        {#if assets.length > 0}
          <div
            class="mt-3"
            bind:clientHeight={viewport.height}
            bind:clientWidth={viewport.width}
            use:marquee={selectByBox}
          >
            <GalleryViewer {assets} assetInteraction={assetMultiSelectManager} {viewport} allowDeletion={false}>
              {#snippet thumbnailOverlay(asset)}
                <FootageBadge item={itemsById.get(asset.id)} />
              {/snippet}
            </GalleryViewer>
          </div>
        {:else if folder && folder.children.length === 0 && items}
          <EmptyPlaceholder text={$n5t('n5_folder_empty')} class="mx-auto mt-10" />
        {/if}
      </section>
    </UploadDropZone>
  </div>

  <FootageSelectionBar spaceId={space.id} onDeleted={reload}>
    {#snippet extra()}
      <PhotoButton
        aria-label={$n5t('n5_move_to_folder')}
        icon={mdiFolderMoveOutline}
        onclick={() => askMove({ assetIds: selectedIds() })}
      />
      {#if assetMultiSelectManager.assets.length === 1}
        <PhotoButton aria-label={$n5t('n5_rename')} icon={mdiRenameOutline} onclick={renameSelected} />
      {/if}
    {/snippet}
  </FootageSelectionBar>
  <FootageUploads />
{:else}
  <EmptyPlaceholder text={$n5t('n5_footage_empty')} class="mx-auto mt-10" />
{/if}
