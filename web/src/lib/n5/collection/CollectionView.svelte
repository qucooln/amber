<script lang="ts">
  import EmptyPlaceholder from '#lib/components/shared-components/EmptyPlaceholder.svelte';
  import ButtonContextMenu from '#lib/components/shared-components/context-menu/ButtonContextMenu.svelte';
  import MenuOption from '#lib/components/shared-components/context-menu/MenuOption.svelte';
  import GalleryViewer from '#lib/components/shared-components/gallery-viewer/GalleryViewer.svelte';
  import AssetSelectControlBar from '#lib/components/timeline/AssetSelectControlBar.svelte';
  import DownloadAction from '#lib/components/timeline/actions/DownloadAction.svelte';
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import type { Viewport } from '#lib/managers/timeline-manager/types.ts';
  import PhotoButton from '#lib/n5/theme/PhotoButton.svelte';
  import { handleError } from '#lib/utils/handle-error.ts';
  import { modalManager, toastManager } from '@immich/ui';
  import {
    mdiDeleteOutline,
    mdiDotsVertical,
    mdiFilmstripBoxMultiple,
    mdiImageMultipleOutline,
    mdiImageOutline,
    mdiImageRemoveOutline,
    mdiPlus,
    mdiRenameOutline,
  } from '@mdi/js';
  import { t } from 'svelte-i18n';
  import { goto } from '$app/navigation';
  import FolderNameModal from '../FolderNameModal.svelte';
  import { footageSpaces } from '../footage-spaces.svelte';
  import { n5t } from '../i18n.ts';
  import { marquee } from '../marquee/marquee.ts';
  import { gridMarquee } from '../marquee/select-by-marquee.ts';
  import ExportToProjectAction from '../project/ExportToProjectAction.svelte';
  import {
    deleteCollection,
    formatDuration,
    removeFromCollection,
    renameCollection,
    setCollectionCover,
    type CollectionDetail,
  } from './collections.svelte';

  // n5: one collection — footage and photos side by side, by the date they were shot
  type Props = {
    collection: CollectionDetail;
    onReload: () => unknown;
    onPick: (source: 'footage' | 'library') => void;
  };

  const { collection, onReload, onPick }: Props = $props();

  const viewport: Viewport = $state({ width: 0, height: 0 });
  // drag a box over the items to select them (mouse)
  const selectByBox = gridMarquee(() => collection.assets);
  const footageOwners = $derived(new Set((footageSpaces.spaces ?? []).map(({ ownerUserId }) => ownerUserId)));
  const selectedIds = () => assetMultiSelectManager.assets.map(({ id }) => id);

  const save = async (action: () => Promise<unknown>, success?: string) => {
    try {
      await action();
      if (success) {
        toastManager.success(success);
      }
      assetMultiSelectManager.clear();
      await onReload();
    } catch (error) {
      handleError(error, $n5t('n5_collection_not_saved'));
    }
  };

  const removeSelected = () =>
    save(async () => {
      const { removed } = await removeFromCollection(collection.id, selectedIds());
      toastManager.success($n5t('n5_removed_from_collection', { count: removed }));
    });

  const setCover = () => save(() => setCollectionCover(collection.id, selectedIds()[0]), $n5t('n5_cover_set'));

  const rename = async () => {
    const name = await modalManager.show(FolderNameModal, {
      title: $n5t('n5_rename_collection'),
      label: $n5t('n5_collection_name'),
      submitText: $n5t('n5_save'),
      value: collection.name,
      icon: mdiImageMultipleOutline,
    });
    if (name && name !== collection.name) {
      await save(() => renameCollection(collection.id, name));
    }
  };

  const remove = async () => {
    const confirmed = await modalManager.showDialog({
      title: $n5t('n5_delete_collection'),
      prompt: $n5t('n5_delete_collection_confirm', { name: collection.name }),
      confirmText: $t('delete'),
      confirmColor: 'danger',
    });
    if (!confirmed) {
      return;
    }
    try {
      await deleteCollection(collection.id);
      await goto('/footage/collections');
    } catch (error) {
      handleError(error, $n5t('n5_collection_not_saved'));
    }
  };
</script>

<section class="px-2 md:px-4">
  <div class="flex items-start justify-between gap-2 pt-2 pb-4 md:pt-4">
    <div class="min-w-0">
      <h1 class="truncate text-2xl font-medium text-primary md:text-3xl">{collection.name}</h1>
      <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
        {$n5t('n5_collection_stats', {
          footage: collection.footageCount,
          photos: collection.photoCount,
          duration: formatDuration(collection.durationMs),
        })}
      </p>
    </div>
    <div class="flex shrink-0 items-center">
      <ButtonContextMenu icon={mdiPlus} title={$n5t('n5_collection_add')}>
        <MenuOption
          icon={mdiFilmstripBoxMultiple}
          text={$n5t('n5_add_from_footage')}
          onClick={() => onPick('footage')}
        />
        <MenuOption icon={mdiImageOutline} text={$n5t('n5_add_from_library')} onClick={() => onPick('library')} />
      </ButtonContextMenu>
      <ButtonContextMenu icon={mdiDotsVertical} title={$n5t('n5_collection_options')}>
        <MenuOption icon={mdiRenameOutline} text={$n5t('n5_rename')} onClick={rename} />
        <MenuOption icon={mdiDeleteOutline} text={$n5t('n5_delete_collection')} onClick={remove} />
      </ButtonContextMenu>
    </div>
  </div>

  {#if collection.assets.length > 0}
    <div bind:clientHeight={viewport.height} bind:clientWidth={viewport.width} use:marquee={selectByBox}>
      <GalleryViewer
        assets={collection.assets}
        assetInteraction={assetMultiSelectManager}
        {viewport}
        allowDeletion={false}
        {onReload}
      >
        {#snippet thumbnailOverlay(asset)}
          <!-- no z-index: comes after the thumbnail so it is drawn over it, but stays under the phone sidebar (z-1) -->
          <span
            data-n5-badge={footageOwners.has(asset.ownerId) ? 'footage' : 'photo'}
            class={[
              'pointer-events-none absolute inset-s-1.5 rounded-sm px-1.5 py-0.5 text-[11px]/4 font-medium text-white shadow-sm',
              asset.isFavorite ? 'bottom-9' : 'bottom-1.5',
              footageOwners.has(asset.ownerId) ? 'bg-emerald-600/90' : 'bg-violet-600/90',
            ]}
          >
            {footageOwners.has(asset.ownerId) ? $n5t('n5_badge_footage') : $n5t('n5_badge_photo')}
          </span>
        {/snippet}
      </GalleryViewer>
    </div>
  {:else}
    <EmptyPlaceholder text={$n5t('n5_collection_empty')} class="mx-auto mt-10" />
  {/if}
</section>

<!-- a collection only references things: removing never deletes or moves the footage or photo itself -->
<!-- pinned to the top of the screen, where the hidden navigation bar was (like upstream's search page); inside the
     page layout it would scroll away with the grid -->
{#if assetMultiSelectManager.selectionActive}
  <div class="fixed inset-s-0 top-0 z-2 w-full">
    <AssetSelectControlBar>
      <ExportToProjectAction />
      <PhotoButton
        aria-label={$n5t('n5_remove_from_collection')}
        icon={mdiImageRemoveOutline}
        onclick={removeSelected}
      />
      {#if assetMultiSelectManager.assets.length === 1}
        <PhotoButton aria-label={$n5t('n5_set_cover')} icon={mdiImageOutline} onclick={setCover} />
      {/if}
      <DownloadAction />
    </AssetSelectControlBar>
  </div>
{/if}
