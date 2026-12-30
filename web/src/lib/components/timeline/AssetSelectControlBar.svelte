<script lang="ts">
  import ControlAppBar from '#lib/components/shared-components/ControlAppBar.svelte';
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import { photoTools } from '#lib/n5/theme/photo-icons.ts';
  import { setContext, type Snippet } from 'svelte';
  import { t } from 'svelte-i18n';

  setContext(photoTools, true);
  type Props = {
    children?: Snippet;
  };

  let { children }: Props = $props();

  const onClose = () => assetMultiSelectManager.clear();

  const assets = $derived(assetMultiSelectManager.assets);
</script>

<!-- n5: floats at the bottom with labelled actions (workbench.css) -->
<div data-n5-selection-bar class="contents">
  <ControlAppBar {onClose} photoSelection>
    {#snippet leading()}
      <!-- n5: «N selected» on a phone too, it heads the bottom panel there -->
      <div class="font-medium text-primary" aria-live="polite">
        <p data-n5-selected-count>{$t('selected_count', { values: { count: assets.length } })}</p>
      </div>
    {/snippet}
    {#snippet trailing()}
      {@render children?.()}
    {/snippet}
  </ControlAppBar>
</div>
