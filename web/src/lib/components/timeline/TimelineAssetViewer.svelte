<script lang="ts">
  import AssetViewerEvents from '#lib/components/AssetViewerEvents.svelte';
  import OnEvents from '#lib/components/OnEvents.svelte';
  import type { AssetCursor } from '#lib/components/asset-viewer/AssetViewer.svelte';
  import { assetCacheManager } from '#lib/managers/AssetCacheManager.svelte.ts';
  import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import { TimelineManager } from '#lib/managers/timeline-manager/timeline-manager.svelte.ts';
  import FilmStrip from '#lib/n5/viewer/FilmStrip.svelte';
  import { websocketEvents } from '#lib/stores/websocket.ts';
  import { handlePromiseError } from '#lib/utils.ts';
  import { navigateToAsset } from '#lib/utils/asset-utils.ts';
  import { handleErrorAsync } from '#lib/utils/handle-error.ts';
  import { navigate } from '#lib/utils/navigation.ts';
  import { toTimelineAsset } from '#lib/utils/timeline-util.ts';
  import { AssetVisibility, type AlbumResponseDto, type AssetResponseDto, type PersonResponseDto } from '@immich/sdk';
  import { onDestroy, onMount, untrack } from 'svelte';
  import { t } from 'svelte-i18n';

  interface Props {
    timelineManager: TimelineManager;
    invisible: boolean;
    withStacked?: boolean;
    isShared?: boolean;
    album?: AlbumResponseDto;
    person?: PersonResponseDto;
  }

  let {
    timelineManager,

    invisible = $bindable(false),
    withStacked = false,
    isShared = false,
    album,
    person,
  }: Props = $props();

  const getAsset = (id: string) => {
    return handleErrorAsync(
      () => assetCacheManager.getAsset({ ...authManager.params, id }),
      $t('error_retrieving_asset_information'),
    );
  };

  const getNextAsset = async (currentAsset: AssetResponseDto) => {
    const earlierTimelineAsset = await timelineManager.getEarlierAsset(currentAsset);
    if (!earlierTimelineAsset) {
      return;
    }
    return getAsset(earlierTimelineAsset.id);
  };

  const getPreviousAsset = async (currentAsset: AssetResponseDto) => {
    const laterTimelineAsset = await timelineManager.getLaterAsset(currentAsset);
    if (!laterTimelineAsset) {
      return;
    }
    return getAsset(laterTimelineAsset.id);
  };

  const loadNeighbors = async (asset: AssetResponseDto) => {
    const [nextAsset, previousAsset] = await Promise.all([getNextAsset(asset), getPreviousAsset(asset)]);
    return { nextAsset, previousAsset };
  };

  let assetCursor = $state<AssetCursor>({ current: assetViewerManager.asset!, loadingNeighbors: true });
  let neighborRequest: ReturnType<typeof loadNeighbors> | undefined;

  const loadCloseAssets = async (currentAsset: AssetResponseDto) => {
    // Show the selected photo immediately, even while either neighbor needs a new month or metadata.
    if (assetCursor.current.id !== currentAsset.id) {
      assetCursor = { current: currentAsset, loadingNeighbors: true };
    }
    const request = loadNeighbors(currentAsset);
    neighborRequest = request;
    const neighbors = await request;
    if (request !== neighborRequest) return;
    neighborRequest = undefined;
    const hasLeftTimeline =
      assetCursor.current.id === currentAsset.id && !timelineManager.getTimelineMonthByAssetId(currentAsset.id);

    assetCursor = hasLeftTimeline
      ? { ...assetCursor, current: currentAsset, loadingNeighbors: false }
      : { current: currentAsset, ...neighbors };
  };

  $effect.pre(() => {
    const asset = assetViewerManager.asset;
    void timelineManager.assetCount;
    if (asset) {
      untrack(() => handlePromiseError(loadCloseAssets(asset)));
    }
  });

  const handleRandom = async () => {
    const randomAsset = await timelineManager.getRandomAsset();
    if (!randomAsset) {
      return;
    }

    await navigate({ targetRoute: 'current', assetId: randomAsset.id });
    return { id: randomAsset.id };
  };

  const handleClose = async (assetId: string) => {
    // n5 (motion B): a photo in sight in the timeline (it flew back into it) keeps the timeline shown; upstream hides it
    // until it has scrolled to the photo
    invisible = !document.querySelector(
      `[data-n5-user-area] [data-thumbnail-focus-container][data-asset="${CSS.escape(assetId)}"]`,
    );
    assetViewerManager.gridScrollTarget = { at: assetId };
    await navigate({
      targetRoute: 'current',
      assetId: null,
      assetGridRouteSearchParams: assetViewerManager.gridScrollTarget,
    });
  };

  const showNextOrClose = async (assetId: string) => {
    const { nextAsset, previousAsset } =
      assetCursor.loadingNeighbors && neighborRequest ? await neighborRequest : assetCursor;
    if (!assetViewerManager.isViewing || assetViewerManager.asset?.id !== assetId) return;
    if ((await navigateToAsset(nextAsset)) || (await navigateToAsset(previousAsset))) {
      return;
    }

    await handleClose(assetId);
  };

  const onAlbumRemoveAssets = async ({ assetIds, albumIds }: { assetIds: string[]; albumIds: string[] }) => {
    if (!!album && albumIds.includes(album.id) && assetIds.includes(assetCursor.current.id)) {
      await showNextOrClose(assetCursor.current.id);
    }
  };

  const onAssetLeave = async ({ asset, reason }: { asset: AssetResponseDto; reason: string }) => {
    if (reason === 'archive') {
      timelineManager.update([asset.id], (timelineAsset) => (timelineAsset.visibility = AssetVisibility.Archive));
    } else {
      timelineManager.removeAssets([asset.id]);
    }
    await showNextOrClose(asset.id);
  };

  const invalidateAssetCache = () => assetCacheManager.invalidate();

  const handleUpdateOrUpload = (asset: AssetResponseDto) => {
    if (asset.id === assetCursor.current.id) {
      void loadCloseAssets(asset);
    }
  };

  onMount(() => {
    const unsubscribes = [
      websocketEvents.on('on_upload_success', (asset: AssetResponseDto) => handleUpdateOrUpload(asset)),
      websocketEvents.on('on_asset_update', (asset: AssetResponseDto) => handleUpdateOrUpload(asset)),
    ];
    return () => {
      for (const unsubscribe of unsubscribes) {
        unsubscribe();
      }
    };
  });

  onDestroy(() => {
    assetCacheManager.invalidate();
  });
</script>

<OnEvents {onAlbumRemoveAssets} onAssetsDelete={invalidateAssetCache} onAssetsRestore={invalidateAssetCache} />
<AssetViewerEvents {onAssetLeave} />

{#await import('#lib/components/asset-viewer/AssetViewer.svelte') then { default: AssetViewer }}
  <AssetViewer
    {withStacked}
    cursor={assetCursor}
    {isShared}
    {album}
    {person}
    onAssetChange={(asset) => {
      timelineManager?.upsertAssets([toTimelineAsset(asset)]);
    }}
    onRandom={handleRandom}
    onClose={handleClose}
  >
    {#snippet filmstrip(currentId: string, livePhoto: boolean)}
      <FilmStrip {timelineManager} {currentId} {livePhoto} />
    {/snippet}
  </AssetViewer>
{/await}
