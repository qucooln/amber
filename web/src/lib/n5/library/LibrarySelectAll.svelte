<script lang="ts">
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import PhotoButton from '#lib/n5/theme/PhotoButton.svelte';
  import { toTimelineAsset } from '#lib/utils/timeline-util.ts';
  import { mdiSelectAll, mdiSelectRemove } from '@mdi/js';
  import type { Snippet } from 'svelte';
  import { t } from 'svelte-i18n';
  import { libraryFilter } from './library-filter.svelte.ts';

  // n5: while the photos page shows filter results, "select all" means the results, not the whole timeline
  interface Props {
    // upstream's select all, for the timeline
    children: Snippet;
  }

  let { children }: Props = $props();

  const allSelected = $derived(
    libraryFilter.results.length > 0 &&
      libraryFilter.results.every(({ id }) => assetMultiSelectManager.hasSelectedAsset(id)),
  );
  const label = $derived(allSelected ? $t('unselect_all') : $t('select_all'));
  const onclick = () => {
    if (allSelected) {
      assetMultiSelectManager.clear();
      return;
    }
    assetMultiSelectManager.selectAssets(libraryFilter.results.map((asset) => toTimelineAsset(asset)));
  };
</script>

{#if libraryFilter.filtered}
  <PhotoButton aria-label={label} icon={allSelected ? mdiSelectRemove : mdiSelectAll} active={allSelected} {onclick} />
{:else}
  {@render children()}
{/if}
