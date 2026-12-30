<script lang="ts">
  import DetailPanelDescription from '#lib/components/asset-viewer/DetailPanelDescription.svelte';
  import DetailPanelPeople from '#lib/components/asset-viewer/DetailPanelPeople.svelte';
  import DetailPanelStarRating from '#lib/components/asset-viewer/DetailPanelStarRating.svelte';
  import DetailPanelTags from '#lib/components/asset-viewer/DetailPanelTags.svelte';
  import { timeToLoadTheMap } from '#lib/constants.ts';
  import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import { canAnnotate } from '#lib/n5/footage/footage-viewer.ts';
  import PhotoButton from '#lib/n5/theme/PhotoButton.svelte';
  import PhoneInfo from '#lib/n5/viewer/info/PhoneInfo.svelte';
  import { viewerMotion } from '#lib/n5/viewer/viewer-motion.svelte.ts';
  import { getAlbumsByAssetQuery } from '#lib/queries/album.query.ts';
  import { getAssetInfoQuery } from '#lib/queries/asset.query.ts';
  import { createPreloadedQuery, createQuery, queryClient } from '#lib/queries/client.ts';
  import { getPublicConfigQuery } from '#lib/queries/config-public.query.ts';
  import { QueryKeys } from '#lib/queries/query-keys.ts';
  import { Route } from '#lib/route.ts';
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { delay } from '#lib/utils/asset-utils.ts';
  import { AssetMediaSize, type AlbumResponseDto, type AssetFaceResponseDto, type AssetResponseDto } from '@immich/sdk';
  import { Link, LoadingSpinner, Text } from '@immich/ui';
  import { mdiClose } from '@mdi/js';
  import { onDestroy } from 'svelte';
  import { t } from 'svelte-i18n';
  import { goto } from '$app/navigation';
  import PersonSidePanel from '../faces-page/PersonSidePanel.svelte';
  import UserAvatar from '../shared-components/UserAvatar.svelte';
  import AlbumListItemDetails from './AlbumListItemDetails.svelte';

  const query = createPreloadedQuery(getPublicConfigQuery);
  const publicConfig = $derived(query.data);

  interface Props {
    asset: AssetResponseDto;
    assetFaces: AssetFaceResponseDto[];
    currentAlbum?: AlbumResponseDto | null;
  }

  let { asset, assetFaces, currentAlbum = null }: Props = $props();

  let isOwner = $derived(authManager.authenticated && authManager.user.id === asset.ownerId);
  let latlng = $derived(
    (() => {
      const lat = asset.exifInfo?.latitude;
      const lng = asset.exifInfo?.longitude;

      if (lat && lng) {
        return { lat: Number(lat.toFixed(7)), lng: Number(lng.toFixed(7)) };
      }
    })(),
  );
  let previousId: string | undefined = $state();
  let previousRoute = $derived(currentAlbum?.id ? Route.viewAlbum(currentAlbum) : Route.photos());

  const albumsQuery = createQuery(() => ({
    ...getAlbumsByAssetQuery(asset.id),
    enabled: !authManager.isSharedLink,
  }));
  const albums = $derived(albumsQuery.data ?? []);

  $effect(() => {
    if (!previousId) {
      previousId = asset.id;
      return;
    }

    if (asset.id === previousId) {
      return;
    }

    assetViewerManager.closeEditFacesPanel();
    previousId = asset.id;
  });

  const handleRefreshPeople = async () => {
    asset = await queryClient.query(getAssetInfoQuery({ id: asset.id }));
    assetViewerManager.closeEditFacesPanel();
    await queryClient.invalidateQueries({ queryKey: QueryKeys.faces({ id: asset.id }) });
  };

  onDestroy(() => {
    assetViewerManager.closeEditFacesPanel();
  });
</script>

{#if !assetViewerManager.isEditFacesPanelOpen}
  {#if mediaQueryManager.maxMd}
    <!-- n5: on a phone the info is the design's card (lib/n5/viewer/info), then upstream's -->
    <PhoneInfo {asset} {isOwner} />
    <section class="relative px-2">
      <DetailPanelDescription {asset} isOwner={canAnnotate(asset, isOwner)} />
      <DetailPanelStarRating {asset} isOwner={canAnnotate(asset, isOwner)} />
      <DetailPanelPeople {asset} {assetFaces} {isOwner} {previousRoute} />
    </section>
  {:else}
    <section class="relative p-2">
      <div class="flex place-items-center gap-2">
        <PhotoButton icon={mdiClose} aria-label={$t('close')} onclick={() => assetViewerManager.closeDetailPanel()} />
        <p class="text-lg text-immich-fg dark:text-immich-dark-fg">{$t('info')}</p>
      </div>

      {#if asset.isOffline}
        <section class="p-4">
          <div role="alert">
            <div class="rounded-t bg-red-500 px-4 py-2 font-bold text-white">
              {$t('asset_offline')}
            </div>
            <div class="border border-t-0 border-red-400 bg-red-100 px-4 py-3 text-red-700">
              <p>
                {#if authManager.authenticated && authManager.user.isAdmin}
                  {$t('admin.asset_offline_description')}
                {:else}
                  {$t('asset_offline_description')}
                {/if}
              </p>
            </div>
            <div class="rounded-b bg-red-500 px-4 py-2 text-sm text-white">
              <p>{asset.originalPath}</p>
            </div>
          </div>
        </section>
      {/if}
    </section>
    <!-- n5: on a computer too the info is the design's card (lib/n5/viewer/info), under the panel's own close -->
    <PhoneInfo {asset} {isOwner} sheet={false} />
    <section class="relative px-2">
      <!-- n5: footage space members may describe and rate footage -->
      <DetailPanelDescription {asset} isOwner={canAnnotate(asset, isOwner)} />
      <DetailPanelStarRating {asset} isOwner={canAnnotate(asset, isOwner)} />
      <DetailPanelPeople {asset} {assetFaces} {isOwner} {previousRoute} />
    </section>
  {/if}

  {#if latlng && publicConfig.map.enabled && viewerMotion.desktopOpening}
    <!-- Reserve the map's height while its WebGL setup waits for the opening. -->
    <div class="h-90" aria-hidden="true"></div>
  {:else if latlng && publicConfig.map.enabled}
    <div class="h-90">
      {#await import('#lib/components/shared-components/map/Map.svelte')}
        {#await delay(timeToLoadTheMap) then}
          <!-- show the loading spinner only if loading the map takes too much time -->
          <div class="flex size-full items-center justify-center">
            <LoadingSpinner />
          </div>
        {/await}
      {:then { default: Map }}
        <Map
          mapMarkers={[
            {
              lat: latlng.lat,
              lon: latlng.lng,
              id: asset.id,
              city: asset.exifInfo?.city ?? null,
              state: asset.exifInfo?.state ?? null,
              country: asset.exifInfo?.country ?? null,
            },
          ]}
          center={latlng}
          showSettings={false}
          zoom={12.5}
          simplified
          useLocationPin
          showSimpleControls={!assetViewerManager.isEditFacesPanelOpen}
          onOpenInMapView={() => goto(Route.map({ ...latlng, zoom: 12.5 }))}
        >
          {#snippet popup({ marker })}
            <div class="flex flex-col items-center gap-1">
              {const { lat, lon } = $derived(marker)}
              <Text fontWeight="bold">{lat.toPrecision(6)}, {lon.toPrecision(6)}</Text>
              <Link
                href="https://www.openstreetmap.org/?mlat={lat}&mlon={lon}&zoom=13#map=15/{lat}/{lon}"
                class="text-primary"
              >
                {$t('open_in_openstreetmap')}
              </Link>
            </div>
          {/snippet}
        </Map>
      {/await}
    </div>
  {/if}

  {#if currentAlbum && currentAlbum.albumUsers.length > 1 && asset.owner}
    <section class="mt-4 px-6 dark:text-immich-dark-fg">
      <Text size="small" color="muted">{$t('shared_by')}</Text>
      <div class="flex gap-4 pt-4">
        <div>
          <UserAvatar user={asset.owner} size="md" />
        </div>

        <div class="my-auto">
          <p>
            {asset.owner.name}
          </p>
        </div>
      </div>
    </section>
  {/if}

  {#if albums.length > 0}
    <section class="p-6 dark:text-immich-dark-fg">
      <div class="pb-4">
        <Text size="small" color="muted">{$t('appears_in')}</Text>
      </div>
      {#each albums as album (album.id)}
        <a href={Route.viewAlbum(album)}>
          <div class="flex items-center gap-4 pt-2 hover:cursor-pointer">
            <div>
              <img
                alt={album.albumName}
                class="size-12.5 rounded-sm object-cover"
                src={album.albumThumbnailAssetId &&
                  getAssetMediaUrl({ id: album.albumThumbnailAssetId, size: AssetMediaSize.Preview })}
                draggable="false"
              />
            </div>

            <div class="my-auto">
              <p class="dark:text-immich-dark-primary">{album.albumName}</p>
              <div class="flex flex-col gap-0 text-sm">
                <div>
                  <AlbumListItemDetails {album} />
                </div>
              </div>
            </div>
          </div>
        </a>
      {/each}
    </section>
  {/if}

  {#if authManager.authenticated && authManager.preferences.tags.enabled}
    <section class="relative px-2 pb-12 dark:bg-immich-dark-bg dark:text-immich-dark-fg">
      <DetailPanelTags {asset} {isOwner} />
    </section>
  {/if}
{/if}

{#if assetViewerManager.isEditFacesPanelOpen}
  <PersonSidePanel
    assetId={asset.id}
    assetType={asset.type}
    onClose={() => assetViewerManager.closeEditFacesPanel()}
    onRefresh={handleRefreshPeople}
  />
{/if}
