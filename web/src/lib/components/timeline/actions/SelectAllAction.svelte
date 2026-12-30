<script lang="ts">
  import type { AssetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import { TimelineManager } from '#lib/managers/timeline-manager/timeline-manager.svelte.ts';
  import PhotoButton from '#lib/n5/theme/PhotoButton.svelte';
  import { selectAllAssets } from '#lib/utils/asset-utils.ts';
  import { Button } from '@immich/ui';
  import { mdiSelectAll, mdiSelectRemove } from '@mdi/js';
  import { t } from 'svelte-i18n';

  type Props = {
    timelineManager: TimelineManager;
    assetInteraction: AssetMultiSelectManager;
    withText?: boolean;
  };

  let { timelineManager, assetInteraction, withText = false }: Props = $props();
  const allAssetsSelected = $derived(assetInteraction.selectAll);

  const icon = $derived(allAssetsSelected ? mdiSelectRemove : mdiSelectAll);
  const label = $derived(allAssetsSelected ? $t('unselect_all') : $t('select_all'));
  const onclick = async () => {
    if (allAssetsSelected) {
      assetInteraction.clear();
    } else {
      await selectAllAssets(timelineManager, assetInteraction);
    }
  };
</script>

{#if withText}
  <Button leadingIcon={icon} size="medium" color="secondary" variant="ghost" {onclick}>{label}</Button>
{:else}
  <PhotoButton aria-label={label} {icon} active={allAssetsSelected} {onclick} />
{/if}
