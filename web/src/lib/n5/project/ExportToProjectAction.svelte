<script lang="ts">
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import PhotoButton from '#lib/n5/theme/PhotoButton.svelte';
  import { modalManager } from '@immich/ui';
  import { mdiExport } from '@mdi/js';
  import { n5t } from '../i18n.ts';
  import ExportPickerModal from './ExportPickerModal.svelte';

  // n5: in a selection bar, next to "add to album": export copies the selection into an edit project folder (an album
  // only refers to things)
  const exportSelected = async () => {
    const assetIds = assetMultiSelectManager.assets.map(({ id }) => id);
    if (assetIds.length === 0) {
      return;
    }
    const done = await modalManager.show(ExportPickerModal, { assetIds });
    if (done) {
      assetMultiSelectManager.clear();
    }
  };
</script>

<PhotoButton
  aria-label={$n5t('n5_export_to_project')}
  title={$n5t('n5_export_to_project')}
  icon={mdiExport}
  onclick={exportSelected}
/>
