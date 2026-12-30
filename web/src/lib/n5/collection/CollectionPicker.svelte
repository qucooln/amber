<script lang="ts">
  import ControlAppBar from '#lib/components/shared-components/ControlAppBar.svelte';
  import Timeline from '#lib/components/timeline/Timeline.svelte';
  import { AssetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import type { TimelineManagerOptions } from '#lib/managers/timeline-manager/types.ts';
  import { Button } from '@immich/ui';
  import { t } from 'svelte-i18n';
  import { n5t } from '../i18n.ts';

  // n5: pick footage or photos from a timeline to put in a collection (like adding photos to an album)
  type Props = {
    name: string;
    options: TimelineManagerOptions;
    assetInteraction?: AssetMultiSelectManager;
    onAdd: (assetIds: string[]) => Promise<unknown>;
    onClose: () => void;
  };

  const { name, options, assetInteraction = new AssetMultiSelectManager(), onAdd, onClose }: Props = $props();

  let adding = $state(false);

  const add = async () => {
    adding = true;
    try {
      await onAdd(assetInteraction.assets.map(({ id }) => id));
    } finally {
      adding = false;
    }
  };
</script>

<main class="relative h-dvh overflow-hidden px-2 pt-(--navbar-height) max-md:pt-(--navbar-height-md) md:px-6">
  <Timeline
    enableRouting={false}
    {options}
    {assetInteraction}
    isSelectionMode={true}
    withStacked={true}
    onEscape={onClose}
  />
</main>

<ControlAppBar {onClose}>
  {#snippet leading()}
    <p class="truncate text-lg dark:text-immich-dark-fg">
      {#if assetInteraction.selectionActive}
        {$t('selected_count', { values: { count: assetInteraction.assets.length } })}
      {:else}
        {$n5t('n5_add_to', { name })}
      {/if}
    </p>
  {/snippet}
  {#snippet trailing()}
    <Button size="small" disabled={!assetInteraction.selectionActive || adding} onclick={add}>
      {$n5t('n5_collection_add')}
    </Button>
  {/snippet}
</ControlAppBar>
