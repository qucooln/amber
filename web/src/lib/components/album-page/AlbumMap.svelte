<script lang="ts">
  import MenuOption from '#lib/components/shared-components/context-menu/MenuOption.svelte';
  import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
  import MapModal from '#lib/modals/MapModal.svelte';
  import { getAlbumMapMarkersQuery } from '#lib/queries/album.query.ts';
  import { createQuery } from '#lib/queries/client.ts';
  import { navigate } from '#lib/utils/navigation.ts';
  import { type AlbumResponseDto } from '@immich/sdk';
  import { IconButton, modalManager } from '@immich/ui';
  import { mdiMapOutline } from '@mdi/js';
  import { onDestroy } from 'svelte';
  import { t } from 'svelte-i18n';

  interface Props {
    album: AlbumResponseDto;
    // n5: an item of the album's «…» menu instead of a button of its own
    menuItem?: boolean;
  }

  let { album, menuItem = false }: Props = $props();

  let returnToMap = $state(false);
  const query = createQuery(() => getAlbumMapMarkersQuery(album.id));
  const mapMarkers = $derived(query.data ?? []);

  onDestroy(() => {
    assetViewerManager.showAssetViewer(false);
  });

  $effect(() => {
    if (assetViewerManager.isViewing || !returnToMap) {
      return;
    }

    returnToMap = false;
    void onClick();
  });

  const onClick = async () => {
    const assetIds = await modalManager.show(MapModal, { mapMarkers });
    if (assetIds) {
      await navigate({ targetRoute: 'current', assetId: assetIds[0] });
      returnToMap = true;
    } else {
      returnToMap = false;
    }
  };
</script>

{#if menuItem}
  <MenuOption icon={mdiMapOutline} text={$t('map')} onClick={() => void onClick()} />
{:else}
  <IconButton
    variant="ghost"
    shape="round"
    color="secondary"
    icon={mdiMapOutline}
    onclick={onClick}
    aria-label={$t('map')}
  />
{/if}
