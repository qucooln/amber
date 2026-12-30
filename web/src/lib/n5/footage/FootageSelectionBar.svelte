<script lang="ts">
  import AssetSelectControlBar from '#lib/components/timeline/AssetSelectControlBar.svelte';
  import DownloadAction from '#lib/components/timeline/actions/DownloadAction.svelte';
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import PhotoButton from '#lib/n5/theme/PhotoButton.svelte';
  import { modalManager } from '@immich/ui';
  import { mdiDeleteOutline, mdiImagePlusOutline } from '@mdi/js';
  import type { Snippet } from 'svelte';
  import AddToCollectionModal from '../collection/AddToCollectionModal.svelte';
  import FootageColorMenu from '../color/FootageColorMenu.svelte';
  import { n5t } from '../i18n.ts';
  import { deleteFootage } from '../organize/delete-footage.ts';
  import ExportToProjectAction from '../project/ExportToProjectAction.svelte';

  interface Props {
    spaceId: string;
    // more buttons, first (the folder page: move, rename)
    extra?: Snippet;
    // after a delete: the page reloads what it shows
    onDeleted?: () => unknown;
  }

  let { spaceId, extra, onDeleted }: Props = $props();

  const selectedIds = () => assetMultiSelectManager.assets.map(({ id }) => id);

  const remove = async () => {
    const assetIds = selectedIds();
    const deleted = await deleteFootage(
      spaceId,
      { assetIds },
      { title: $n5t('n5_delete_clips_title'), prompt: $n5t('n5_delete_clips_prompt', { count: assetIds.length }) },
    );
    if (deleted) {
      assetMultiSelectManager.clear();
      await onDeleted?.();
    }
  };

  const addToCollection = async () => {
    const result = await modalManager.show(AddToCollectionModal, { assetIds: selectedIds() });
    if (result) {
      assetMultiSelectManager.clear();
    }
  };
</script>

<!-- footage: collect, color restore, download, delete (into the recycle folder); no share, album or archive actions -->
{#if assetMultiSelectManager.selectionActive}
  <!-- pinned to the top of the screen, where the hidden navigation bar was (like upstream's search page) -->
  <div class="fixed inset-s-0 top-0 z-2 w-full">
    <AssetSelectControlBar>
      {@render extra?.()}
      <ExportToProjectAction />
      <PhotoButton aria-label={$n5t('n5_add_to_collection')} icon={mdiImagePlusOutline} onclick={addToCollection} />
      <FootageColorMenu {spaceId} assetIds={selectedIds} onDone={() => assetMultiSelectManager.clear()} />
      <DownloadAction />
      <PhotoButton aria-label={$n5t('n5_delete')} icon={mdiDeleteOutline} onclick={remove} />
    </AssetSelectControlBar>
  </div>
{/if}
