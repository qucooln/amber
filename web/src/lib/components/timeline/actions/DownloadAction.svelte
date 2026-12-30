<script lang="ts">
  import MenuOption from '#lib/components/shared-components/context-menu/MenuOption.svelte';
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import { canSaveToPhotos, saveAssetIdsToPhotos } from '#lib/n5/save/save-to-photos.svelte.ts';
  import PhotoButton from '#lib/n5/theme/PhotoButton.svelte';
  import { getAssetInfoQuery } from '#lib/queries/asset.query.ts';
  import { queryClient } from '#lib/queries/client.ts';
  import { handleDownloadAsset } from '#lib/services/asset.service.ts';
  import { downloadArchive } from '#lib/utils/asset-utils.ts';
  import { shortcut } from '@immich/ui';
  import { mdiDownload } from '@mdi/js';
  import { t } from 'svelte-i18n';

  interface Props {
    filename?: string;
    menuItem?: boolean;
  }

  let { filename = 'immich', menuItem = false }: Props = $props();

  const handleDownloadFiles = async () => {
    const assets = assetMultiSelectManager.assets;
    // n5: on an iPhone or iPad, all of them into the photo library through one share sheet (not a zip)
    if (canSaveToPhotos()) {
      assetMultiSelectManager.clear();
      await saveAssetIdsToPhotos(assets.map(({ id }) => id));
      return;
    }
    if (assets.length === 1) {
      assetMultiSelectManager.clear();
      let asset = await queryClient.query(getAssetInfoQuery({ ...authManager.params, id: assets[0].id }));
      await handleDownloadAsset(asset, { edited: true });
      return;
    }

    assetMultiSelectManager.clear();
    await downloadArchive(filename, { assetIds: assets.map((asset) => asset.id) });
  };
</script>

<svelte:window {@attach shortcut({ shortcut: { key: 'd', shift: true }, onShortcut: handleDownloadFiles })} />

{#if menuItem}
  <MenuOption text={$t('download')} icon={mdiDownload} onClick={handleDownloadFiles} />
{:else}
  <PhotoButton aria-label={$t('download')} icon={mdiDownload} onclick={handleDownloadFiles} />
{/if}
