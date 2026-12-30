<script lang="ts">
  import { scrollMemoryClearer } from '#lib/actions/scroll-memory.svelte.ts';
  import ActionMenuItem from '#lib/components/ActionMenuItem.svelte';
  import HeaderActionButton from '#lib/components/HeaderActionButton.svelte';
  import OnEvents from '#lib/components/OnEvents.svelte';
  import AlbumMap from '#lib/components/album-page/AlbumMap.svelte';
  import AlbumSummary from '#lib/components/album-page/AlbumSummary.svelte';
  import ActivityStatus from '#lib/components/asset-viewer/ActivityStatus.svelte';
  import ActivityViewer from '#lib/components/asset-viewer/ActivityViewer.svelte';
  import ControlAppBar from '#lib/components/shared-components/ControlAppBar.svelte';
  import UserAvatar from '#lib/components/shared-components/UserAvatar.svelte';
  import ButtonContextMenu from '#lib/components/shared-components/context-menu/ButtonContextMenu.svelte';
  import MenuOption from '#lib/components/shared-components/context-menu/MenuOption.svelte';
  import AssetSelectControlBar from '#lib/components/timeline/AssetSelectControlBar.svelte';
  import Timeline from '#lib/components/timeline/Timeline.svelte';
  import DeleteAssetsAction from '#lib/components/timeline/actions/DeleteAssetsAction.svelte';
  import DownloadAction from '#lib/components/timeline/actions/DownloadAction.svelte';
  import SelectAllAction from '#lib/components/timeline/actions/SelectAllAction.svelte';
  import SetVisibilityAction from '#lib/components/timeline/actions/SetVisibilityAction.svelte';
  import { AlbumPageViewMode } from '#lib/constants.ts';
  import { AssetMultiSelectManager, assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import { onResourceDelete } from '#lib/managers/resource-manager.svelte.ts';
  import { TimelineManager } from '#lib/managers/timeline-manager/timeline-manager.svelte.ts';
  import type { TimelineAsset } from '#lib/managers/timeline-manager/types.ts';
  import MoveAlbumModal from '#lib/n5/MoveAlbumModal.svelte';
  import { SEPARATOR, albumNameSegments, folderHref, leafOf } from '#lib/n5/album-path.ts';
  import AlbumAside from '#lib/n5/albums/AlbumAside.svelte';
  import AlbumInfoSheet from '#lib/n5/albums/AlbumInfoSheet.svelte';
  import { albumSummary, type AlbumSummary as Summary } from '#lib/n5/albums/album-summary.ts';
  import { photosOfAlbums } from '#lib/n5/desk/lens-filter.svelte.ts';
  import { spanText } from '#lib/n5/desk/span-text.ts';
  import { n5t } from '#lib/n5/i18n.ts';
  import LibraryBadge from '#lib/n5/library/LibraryBadge.svelte';
  import { marquee } from '#lib/n5/marquee/marquee.ts';
  import { timelineMarquee } from '#lib/n5/marquee/select-by-marquee.ts';
  import { isPinned, togglePin } from '#lib/n5/settings/user-settings.svelte.ts';
  import BackLinks from '#lib/n5/shell/BackLinks.svelte';
  import ShellFrame from '#lib/n5/shell/ShellFrame.svelte';
  import { tabBarState } from '#lib/n5/shell/tab-bar.svelte.ts';
  import PhotoAction from '#lib/n5/theme/PhotoAction.svelte';
  import PhotoButton from '#lib/n5/theme/PhotoButton.svelte';
  import {
    createActivityMutation,
    deleteActivityMutation,
    getActivityStatisticsQuery,
    getMyLikeQuery,
    invalidateActivities,
  } from '#lib/queries/activity.query.ts';
  import {
    deleteAlbumMutation,
    getAlbumInfoQuery,
    invalidateAlbum,
    updateAlbumInfoMutation,
  } from '#lib/queries/album.query.ts';
  import { createPreloadedQuery, createQuery, executeMutation } from '#lib/queries/client.ts';
  import { getUserConfigQuery } from '#lib/queries/config-user.query.ts';
  import { Route } from '#lib/route.ts';
  import { getAlbumActions, getAlbumAssetsActions, isAlbumEditor, isAlbumOwner } from '#lib/services/album.service.ts';
  import { getGlobalActions } from '#lib/services/app.service.ts';
  import { getAssetBulkActions } from '#lib/services/asset.service.ts';
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import { SlideshowNavigation, SlideshowState, slideshowStore } from '#lib/stores/slideshow.store.ts';
  import { handlePromiseError } from '#lib/utils.ts';
  import { delay } from '#lib/utils/asset-utils.ts';
  import { isAlbumsRoute, navigate, type AssetGridRouteSearchParams } from '#lib/utils/navigation.ts';
  import { AlbumUserRole, AssetOrder, AssetVisibility, ReactionType } from '@immich/sdk';
  import { ActionButton, CommandPaletteDefaultProvider, Icon, IconButton, modalManager } from '@immich/ui';
  import {
    mdiAccountEye,
    mdiAccountEyeOutline,
    mdiArrowLeft,
    mdiCheck,
    mdiDotsHorizontal,
    mdiDotsVertical,
    mdiFolderMoveOutline,
    mdiImageMultipleOutline,
    mdiImageOutline,
    mdiInformationOutline,
    mdiLink,
    mdiPin,
    mdiPinOff,
    mdiPlus,
    mdiPresentationPlay,
  } from '@mdi/js';
  import type { MutationMeta } from '@tanstack/svelte-query';
  import { locale, t } from 'svelte-i18n';
  import { fly } from 'svelte/transition';
  import { goto, onNavigate } from '$app/navigation';
  import type { PageProps } from './$types';
  import AlbumDescription from './AlbumDescription.svelte';
  import AlbumTitle from './AlbumTitle.svelte';

  let { params }: PageProps = $props();

  const albumQuery = createPreloadedQuery(() => getAlbumInfoQuery(params.albumId));
  const album = $derived(albumQuery.data);
  onResourceDelete(
    () => `/albums/${album.id}`,
    () => void goto(Route.albums()),
  );
  let viewMode: AlbumPageViewMode = $state(AlbumPageViewMode.VIEW);
  const isShared = $derived(viewMode !== AlbumPageViewMode.SELECT_ASSETS && album.albumUsers.length > 1);

  const queries = {
    config: createPreloadedQuery(getUserConfigQuery),
    activityStatistics: createQuery(() => ({
      ...getActivityStatisticsQuery({ albumId: album.id }),
      enabled: isShared,
    })),
    myLike: createQuery(() => ({ ...getMyLikeQuery({ albumId: album.id }), enabled: isShared })),
  };
  const config = $derived(queries.config.data);
  const commentCount = $derived(queries.activityStatistics.data?.comments ?? 0);
  const myLike = $derived(queries.myLike.data ?? null);
  let { slideshowState, slideshowNavigation } = slideshowStore;
  let oldAt: AssetGridRouteSearchParams | null | undefined = $state();
  let showAlbumInfo = $state(false);
  // n5: choosing photos or the cover is a full screen task: no tab bar meanwhile
  $effect(() => {
    tabBarState.hiddenByPage = viewMode !== AlbumPageViewMode.VIEW;
    return () => {
      tabBarState.hiddenByPage = false;
    };
  });
  let timelineManager = $state<TimelineManager>() as TimelineManager;
  let showAlbumUsers = $derived(timelineManager?.showAssetOwners ?? false);

  const timelineMultiSelectManager = new AssetMultiSelectManager();

  const handleFavorite = async () => {
    const meta: MutationMeta = { error: { toast: 'errors.cant_change_asset_favorite' } };
    await (myLike
      ? executeMutation(() => deleteActivityMutation(meta), [{ id: myLike.id }])
      : executeMutation(
          () => createActivityMutation(meta),
          [{ activityCreateDto: { albumId: album.id, type: ReactionType.Like } }],
        ));
  };

  const handleStartSlideshow = async () => {
    const asset =
      $slideshowNavigation === SlideshowNavigation.Shuffle
        ? await timelineManager.getRandomAsset()
        : timelineManager.months[0]?.timelineDays[0]?.viewerAssets[0]?.asset;
    if (asset) {
      handlePromiseError(
        assetViewerManager.setAssetId(asset.id).then(() => ($slideshowState = SlideshowState.PlaySlideshow)),
      );
    }
  };

  const handleEscape = async () => {
    if (showAlbumInfo) {
      showAlbumInfo = false;
      return;
    }
    timelineManager.suspendTransitions = true;
    if (viewMode === AlbumPageViewMode.SELECT_THUMBNAIL) {
      viewMode = AlbumPageViewMode.VIEW;
      return;
    }
    if (viewMode === AlbumPageViewMode.SELECT_ASSETS) {
      await handleCloseSelectAssets();
      return;
    }
    if (assetViewerManager.isViewing) {
      return;
    }
    if (assetMultiSelectManager.selectionActive) {
      assetMultiSelectManager.clear();
      return;
    }
    await goto(Route.albums());
  };

  const refreshAlbum = () => invalidateAlbum(album.id);

  const setModeToView = async () => {
    timelineManager.suspendTransitions = true;
    viewMode = AlbumPageViewMode.VIEW;
    await navigate(
      { targetRoute: 'current', assetId: null, assetGridRouteSearchParams: { at: oldAt?.at } },
      { replace: true, forceNavigate: true },
    );
    oldAt = null;
  };

  const handleCloseSelectAssets = async () => {
    timelineMultiSelectManager.clear();
    await setModeToView();
  };

  const handleSetVisibility = (assetIds: string[]) => {
    timelineManager.removeAssets(assetIds);
    assetMultiSelectManager.clear();
  };

  const onAlbumRemoveAssets = async ({ albumIds }: { assetIds: string[]; albumIds: string[] }) => {
    if (albumIds.includes(album.id)) {
      await invalidateActivities({ albumId: album.id });
      await delay(1000);
      await refreshAlbum();
    }
  };

  const handleRemoveAssets = async (assetIds: string[]) => {
    timelineManager.removeAssets(assetIds);
    await refreshAlbum();
  };

  const handleUndoRemoveAssets = async (assets: TimelineAsset[]) => {
    timelineManager.upsertAssets(assets);
    await refreshAlbum();
  };

  const handleUpdateThumbnail = async (assetId: string) => {
    if (viewMode !== AlbumPageViewMode.SELECT_THUMBNAIL) {
      return;
    }

    await updateThumbnail(assetId);

    viewMode = AlbumPageViewMode.VIEW;
    assetMultiSelectManager.clear();
  };

  const updateThumbnailUsingCurrentSelection = async () => {
    if (assetMultiSelectManager.assets.length !== 1) {
      return;
    }

    const [firstAsset] = assetMultiSelectManager.assets;
    assetMultiSelectManager.clear();
    await updateThumbnail(firstAsset.id);
  };

  const updateThumbnail = (assetId: string) =>
    executeMutation(
      () =>
        updateAlbumInfoMutation({
          success: { toast: 'album_cover_updated' },
          error: { toast: 'errors.unable_to_update_album_cover' },
        }),
      [{ id: album.id, updateAlbumDto: { albumThumbnailAssetId: assetId } }],
    );

  onNavigate(async ({ to, shallow, type }) => {
    if (to?.params?.albumId !== album.id || to?.params?.assetId) {
      showAlbumInfo = false;
    }
    if (shallow && type === 'goto') return;

    if (!isAlbumsRoute(to?.route.id) && album.assetCount === 0 && !album.albumName) {
      await executeMutation(() => deleteAlbumMutation({}), [{ id: album.id }]);
    }
  });

  $effect(() => {
    if (!mediaQueryManager.maxMd || assetViewerManager.isViewing || viewMode !== AlbumPageViewMode.VIEW) {
      showAlbumInfo = false;
    }
  });
  const albumId = $derived(album.id);

  const albumHasViewers = $derived(album.albumUsers.some(({ role }) => role === AlbumUserRole.Viewer));
  const containsEditors = $derived(album?.shared && album.albumUsers.some(({ role }) => role === AlbumUserRole.Editor));
  const albumUsers = $derived(showAlbumUsers && containsEditors ? album.albumUsers.map(({ user }) => user) : []);

  $effect(() => {
    if (!album.isActivityEnabled && commentCount === 0) {
      assetViewerManager.closeActivityPanel();
    }
  });

  const options = $derived.by(() => {
    if (viewMode === AlbumPageViewMode.SELECT_ASSETS) {
      return {
        visibility: AssetVisibility.Timeline,
        withPartners: true,
        timelineAlbumId: albumId,
      };
    }
    return { albumId, order: album.order };
  });

  const isOwned = $derived(isAlbumOwner(album));

  let showActivityStatus = $derived(
    album.albumUsers.length > 1 && !assetViewerManager.isViewing && (album.isActivityEnabled || commentCount > 0),
  );
  const isEditor = $derived(isAlbumEditor(album));

  const isSelectionMode = $derived(
    viewMode === AlbumPageViewMode.SELECT_ASSETS || viewMode === AlbumPageViewMode.SELECT_THUMBNAIL,
  );
  const singleSelect = $derived(
    viewMode !== AlbumPageViewMode.SELECT_ASSETS && viewMode === AlbumPageViewMode.SELECT_THUMBNAIL,
  );
  const showArchiveIcon = $derived(viewMode !== AlbumPageViewMode.SELECT_ASSETS);
  const onSelect = ({ id }: { id: string }) => {
    if (viewMode !== AlbumPageViewMode.SELECT_ASSETS) {
      void handleUpdateThumbnail(id);
    }
  };
  const currentAssetIntersection = $derived(
    viewMode === AlbumPageViewMode.SELECT_ASSETS ? timelineMultiSelectManager : assetMultiSelectManager,
  );

  const onAlbumAddAssets = async ({ albumIds }: { albumIds: string[]; assetIds: string[] }) => {
    if (!albumIds.includes(album.id)) {
      return;
    }

    timelineMultiSelectManager.clear();
    await setModeToView();
  };

  const { Cast } = $derived(getGlobalActions($t));
  const selectByBox = timelineMarquee({ blankOnly: true });
  // n5: the days new → old or old → new, the album's own order (in its «…» menu)
  const ORDERS = $derived([
    { value: AssetOrder.Desc, label: $n5t('n5_sort_newest') },
    { value: AssetOrder.Asc, label: $n5t('n5_sort_oldest') },
  ]);
  const setOrder = (order: AssetOrder) =>
    executeMutation(updateAlbumInfoMutation, [{ id: album.id, updateAlbumDto: { order } }]);
  // n5 (Amber): the way back is the album's folder (相册 › Traveling › …), not the browser history
  const albumCrumbs = $derived([
    { href: Route.albums(), label: $n5t('n5_nav_albums') },
    ...albumNameSegments(album.albumName)
      .slice(0, -1)
      .map((name, index, all) => ({ href: folderHref(all.slice(0, index + 1).join(SEPARATOR)), label: name })),
  ]);
  const albumPin = $derived({ type: 'album' as const, id: album.id });
  const startAddPhotos = async () => {
    timelineManager.suspendTransitions = true;
    viewMode = AlbumPageViewMode.SELECT_ASSETS;
    oldAt = { at: assetViewerManager.gridScrollTarget?.at };
    await navigate(
      { targetRoute: 'current', assetId: null, assetGridRouteSearchParams: { at: null } },
      { replace: true },
    );
  };

  // n5: the head of a computer in one row: the title, what
  // the album holds (when · how many · the places with the most of it), then its actions; the order and the map are in
  // its «…» menu, the description in the aside
  let headSummary = $state<Summary>();
  $effect(() => {
    let live = true;
    void albumSummary(album.id, album.assetCount).then((value) => {
      if (live) {
        headSummary = value;
      }
    });
    return () => {
      live = false;
    };
  });
  const albumMeta = $derived.by(() => {
    if (album.assetCount === 0) {
      return $n5t('n5_album_no_photos');
    }
    const places = headSummary?.places.map(({ label }) => label) ?? [];
    const names = places.slice(0, 3).join($n5t('n5_list_sep'));
    return [
      album.startDate ? spanText(album.startDate, album.endDate ?? album.startDate, $locale ?? undefined) : '',
      $n5t('n5_items', { count: album.assetCount.toLocaleString($locale ?? undefined) }),
      places.length > 3 ? $n5t('n5_album_places_more', { names }) : names,
    ]
      .filter(Boolean)
      .join(' · ');
  });
  const deskButton = (primary = false) => [
    'flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold whitespace-nowrap',
    primary ? 'bg-n5-fg text-n5-bg hover:opacity-90' : 'bg-n5-fg/7 text-n5-fg hover:bg-n5-fg/11',
  ];
  const Actions = $derived(getAlbumActions($t, album));
  const { AddAssets, Upload } = $derived(getAlbumAssetsActions($t, album, timelineMultiSelectManager.assets));

  const Close = $derived({
    title: $t('go_back'),
    icon: mdiArrowLeft,
    onAction: handleEscape,
    $if: () => !assetViewerManager.isViewing,
    shortcuts: { key: 'Escape' },
  });
</script>

{#snippet albumMenu()}
  <ActionMenuItem action={Actions.Download} />
  <ActionMenuItem action={Cast} />
  <MenuOption
    icon={isPinned(albumPin) ? mdiPinOff : mdiPin}
    text={$n5t(isPinned(albumPin) ? 'n5_unpin' : 'n5_pin')}
    onClick={() => togglePin(albumPin)}
  />
  {#if isOwned || album.albumUsers.length > 1}
    {#if containsEditors}
      <MenuOption
        icon={showAlbumUsers ? mdiAccountEye : mdiAccountEyeOutline}
        text={showAlbumUsers ? $t('hide_asset_owners') : $t('view_asset_owners')}
        onClick={() => timelineManager.toggleShowAssetOwners()}
      />
    {/if}
    <ActionMenuItem action={Actions.Options} />
    {#if isEditor}
      <!-- n5: albums live in folders through their names -->
      <MenuOption
        icon={mdiFolderMoveOutline}
        text={$n5t('n5_move_to_folder')}
        onClick={() => modalManager.show(MoveAlbumModal, { album })}
      />
    {/if}
    {#if isOwned && album.assetCount > 0}
      <MenuOption
        icon={mdiImageOutline}
        text={$t('select_album_cover')}
        onClick={() => (viewMode = AlbumPageViewMode.SELECT_THUMBNAIL)}
      />
    {/if}
    <ActionMenuItem action={Actions.Delete} />
    <ActionMenuItem action={Actions.Leave} />
  {/if}
{/snippet}

<OnEvents
  {onAlbumAddAssets}
  {onAlbumRemoveAssets}
  onAssetsDelete={() => Promise.all([refreshAlbum(), invalidateActivities({ albumId: album.id })])}
/>

<CommandPaletteDefaultProvider name={$t('album')} actions={[AddAssets, Upload, Close, ...Object.values(Actions)]} />

<!-- n5 (Amber): inside the shell (sidebar and top bar on a desktop); the header is part of the page, see below -->
<ShellFrame>
  <div class="flex min-w-0 flex-1 overflow-hidden" {@attach scrollMemoryClearer({ routeStartsWith: Route.albums() })}>
    <div class="relative w-full shrink">
      <main
        class={[
          'relative h-full overflow-hidden px-2 md:px-6',
          viewMode !== AlbumPageViewMode.VIEW && 'pt-(--navbar-height) max-md:pt-(--navbar-height-md)',
        ]}
      >
        <!-- n5: a box dragged from the space between the photos selects them -->
        <div class="contents" use:marquee={selectByBox}>
          <Timeline
            enableRouting={viewMode === AlbumPageViewMode.SELECT_ASSETS ? false : true}
            {album}
            {albumUsers}
            bind:timelineManager
            {options}
            assetInteraction={currentAssetIntersection}
            {isShared}
            {isSelectionMode}
            {singleSelect}
            {showArchiveIcon}
            {onSelect}
            onEscape={handleEscape}
            withStacked={true}
            squares
            scrubber={mediaQueryManager.maxMd}
          >
            <!-- n5: the camera at the bottom left of each thumbnail -->
            {#snippet customThumbnailLayout(asset)}
              <LibraryBadge
                assetId={asset.id}
                icons={(asset.isFavorite ? 1 : 0) +
                  (showArchiveIcon && asset.visibility === AssetVisibility.Archive ? 1 : 0)}
              />
            {/snippet}
            {#if viewMode !== AlbumPageViewMode.SELECT_ASSETS}
              {#if viewMode !== AlbumPageViewMode.SELECT_THUMBNAIL}
                <!-- n5 (Amber): the album's header (design p4-album / d1-album): the way back to its folder, the title in
                 white, what it holds, and its actions as labeled neutral buttons (upstream: a bar fixed on top) -->
                <section class="pt-1 md:pt-5" data-n5-album-header>
                  <BackLinks crumbs={albumCrumbs} current={leafOf(album.albumName)} />
                  {#if !mediaQueryManager.maxMd}
                    <div class="mb-3.5 flex min-h-9 flex-wrap items-center gap-2" data-n5-album-hrow>
                      <AlbumTitle id={album.id} albumName={album.albumName} {isEditor} inline />
                      <span class="min-w-0 truncate pt-1 text-[12.5px] text-n5-muted tabular-nums" data-n5-album-meta>
                        {albumMeta}
                      </span>
                      <span class="min-w-2 flex-1"></span>
                      <div class="flex shrink-0 items-center gap-2" data-n5-album-actions>
                        {#if isEditor}
                          <button type="button" class={deskButton(true)} onclick={startAddPhotos}>
                            <Icon icon={mdiPlus} size="16" aria-hidden />{$t('add_photos')}
                          </button>
                        {/if}
                        {#if Actions.Share.$if?.() ?? true}
                          <button
                            type="button"
                            class={deskButton()}
                            onclick={(event) => Actions.Share.onAction?.({ event, action: Actions.Share })}
                          >
                            {#if Actions.Share.icon}<Icon
                                icon={Actions.Share.icon}
                                size="16"
                                aria-hidden
                              />{/if}{Actions.Share.title}
                          </button>
                        {/if}
                        {#if album.assetCount > 0}
                          <button type="button" class={deskButton()} onclick={handleStartSlideshow}>
                            <Icon icon={mdiPresentationPlay} size="16" aria-hidden />{$n5t('n5_play')}
                          </button>
                          <button
                            type="button"
                            class={deskButton()}
                            onclick={() => photosOfAlbums([album.id])}
                            data-n5-album-photos
                          >
                            <Icon icon={mdiImageMultipleOutline} size="16" aria-hidden />{$n5t('n5_see_in_photos')}
                          </button>
                        {/if}
                        <ButtonContextMenu
                          icon={mdiDotsHorizontal}
                          title={$t('album_options')}
                          color="secondary"
                          variant="ghost"
                          size="small"
                          align="bottom-right"
                          direction="left"
                        >
                          {#if isOwned}
                            {#each ORDERS as order (order.value)}
                              <MenuOption
                                icon={(album.order ?? AssetOrder.Desc) === order.value ? mdiCheck : 'M0 0'}
                                text={order.label}
                                onClick={() => setOrder(order.value)}
                              />
                            {/each}
                          {/if}
                          {#if config.map.enabled && album.assetCount > 0}
                            <AlbumMap {album} menuItem />
                          {/if}
                          {@render albumMenu()}
                        </ButtonContextMenu>
                      </div>
                    </div>
                  {:else}
                    <div class="flex flex-col gap-3">
                      <div class="min-w-0">
                        <div class="flex min-w-0 items-start gap-2">
                          <div class="min-w-0 flex-1 wrap-break-word">
                            <AlbumTitle id={album.id} albumName={album.albumName} {isEditor} />
                          </div>
                          <!-- On touch screens the 32px scrubber and its date bubble overlay the grid. -->
                          <button
                            type="button"
                            class="grid size-11 shrink-0 place-items-center rounded-full text-n5-muted active:bg-n5-surface pointer-coarse:me-16"
                            aria-label={$n5t('n5_album_info')}
                            aria-haspopup="dialog"
                            aria-expanded={showAlbumInfo}
                            data-n5-album-info-open
                            onclick={() => (showAlbumInfo = true)}
                          >
                            <Icon icon={mdiInformationOutline} size="23" aria-hidden />
                          </button>
                        </div>
                        {#if album.assetCount > 0}
                          <AlbumSummary {album} />
                        {/if}
                      </div>
                      <div
                        class="flex flex-wrap items-center gap-2 pb-1 whitespace-nowrap md:flex-nowrap"
                        data-n5-album-actions
                      >
                        {#if isEditor}
                          <button
                            type="button"
                            class="flex h-10 shrink-0 items-center gap-2 rounded-[10px] bg-n5-surface px-3.5 text-[14.5px] text-n5-fg hover:bg-n5-surface-2"
                            onclick={startAddPhotos}
                          >
                            <Icon icon={mdiPlus} size="18" aria-hidden />{$t('add_photos')}
                          </button>
                        {/if}
                        {#if Actions.Share.$if?.() ?? true}
                          <button
                            type="button"
                            class="flex h-10 shrink-0 items-center gap-2 rounded-[10px] bg-n5-surface px-3.5 text-[14.5px] text-n5-fg hover:bg-n5-surface-2"
                            onclick={(event) => Actions.Share.onAction?.({ event, action: Actions.Share })}
                          >
                            {#if Actions.Share.icon}<Icon
                                icon={Actions.Share.icon}
                                size="18"
                                aria-hidden
                              />{/if}{Actions.Share.title}
                          </button>
                        {/if}
                        {#if album.assetCount > 0}
                          <button
                            type="button"
                            class="flex h-10 shrink-0 items-center gap-2 rounded-[10px] bg-n5-surface px-3.5 text-[14.5px] text-n5-fg hover:bg-n5-surface-2"
                            onclick={handleStartSlideshow}
                          >
                            <Icon icon={mdiPresentationPlay} size="18" aria-hidden />{$t('slideshow')}
                          </button>
                        {/if}
                        <ButtonContextMenu
                          icon={mdiDotsHorizontal}
                          title={$t('album_options')}
                          color="secondary"
                          align="bottom-right"
                          direction="left"
                        >
                          {@render albumMenu()}
                        </ButtonContextMenu>
                      </div>
                    </div>
                  {/if}

                  <!-- ALBUM SHARING (a computer: in the aside, and its «…» menu) -->
                  {#if mediaQueryManager.maxMd && (album.albumUsers.length > 1 || (album.hasSharedLink && isOwned))}
                    <div class="my-3 flex gap-x-1">
                      <button
                        class="flex gap-x-1"
                        type="button"
                        onclick={(event) => Actions.Options.onAction?.({ event, action: Actions.Options })}
                      >
                        <!-- owner & users with write access (collaborators) -->
                        {#each album.albumUsers.filter(({ role }) => role === AlbumUserRole.Editor || role === AlbumUserRole.Owner) as { user } (user.id)}
                          <UserAvatar {user} size="md" />
                        {/each}

                        <!-- display ellipsis if there are readonly users too -->
                        {#if albumHasViewers}
                          <IconButton
                            shape="round"
                            aria-label={$t('view_all_users')}
                            color="secondary"
                            size="medium"
                            icon={mdiDotsHorizontal}
                          />
                        {/if}

                        {#if album.hasSharedLink && isOwned}
                          <IconButton
                            aria-label={$t('shared_link_manage_links')}
                            color="secondary"
                            size="medium"
                            shape="round"
                            icon={mdiLink}
                          />
                        {/if}
                      </button>

                      <ActionButton action={Actions.Share} />
                    </div>
                  {/if}

                  {#if mediaQueryManager.maxMd}
                    <AlbumDescription id={album.id} {isEditor} description={album.description} />
                  {/if}
                </section>
              {/if}

              {#if album.assetCount === 0}
                <section id="empty-album" class="mt-50 flex place-content-center place-items-center">
                  <div class="w-75">
                    <p class="text-xs uppercase dark:text-immich-dark-fg">{$t('add_photos')}</p>
                    <button
                      type="button"
                      onclick={() => (viewMode = AlbumPageViewMode.SELECT_ASSETS)}
                      class="mt-5 flex w-full place-items-center gap-6 rounded-2xl border bg-subtle p-8 text-immich-fg transition-all hover:bg-gray-100 hover:text-immich-primary dark:border-none dark:text-immich-dark-fg dark:hover:bg-gray-500/20 dark:hover:text-immich-dark-primary"
                    >
                      <span class="text-primary">
                        <Icon icon={mdiPlus} size="24" />
                      </span>
                      <span class="text-lg">{$t('select_photos')}</span>
                    </button>
                  </div>
                </section>
              {/if}
            {/if}
          </Timeline>
        </div>

        {#if showActivityStatus}
          <div class="absolute inset-e-0 bottom-0 z-2 me-12 mb-6">
            <ActivityStatus
              disabled={!album.isActivityEnabled}
              isLiked={myLike}
              numberOfComments={commentCount}
              numberOfLikes={undefined}
              onFavorite={handleFavorite}
            />
          </div>
        {/if}
      </main>

      {#if assetMultiSelectManager.selectionActive}
        <AssetSelectControlBar>
          {const Actions = $derived(getAssetBulkActions($t, album))}
          <CommandPaletteDefaultProvider name={$t('assets')} actions={Object.values(Actions)} />
          <PhotoAction action={Actions.CreateSharedLink} />

          <SelectAllAction {timelineManager} assetInteraction={assetMultiSelectManager} />

          <!-- n5: export (copy) to an edit project -->
          <PhotoAction action={Actions.AddToAlbum} />
          {#if assetMultiSelectManager.isAllUserOwned}
            <PhotoAction action={Actions.Favorite} />
            <PhotoAction action={Actions.Unfavorite} />
          {/if}
          <!-- n5: an album's own actions on the bar itself -->
          {#if !mediaQueryManager.maxMd}
            {#if assetMultiSelectManager.assets.length === 1 && isOwned}
              <PhotoButton
                icon={mdiImageOutline}
                aria-label={$n5t('n5_set_cover')}
                onclick={() => updateThumbnailUsingCurrentSelection()}
              />
            {/if}
            <PhotoAction action={Actions.RemoveFromAlbum} />
          {/if}
          <ButtonContextMenu icon={mdiDotsVertical} title={$t('menu')} offset={{ x: 175, y: 25 }}>
            <DownloadAction menuItem filename={album.albumName} />
            {#if assetMultiSelectManager.isAllUserOwned}
              <ActionMenuItem action={Actions.ChangeDate} />
              <ActionMenuItem action={Actions.ChangeDescription} />
              <ActionMenuItem action={Actions.ChangeLocation} />
              <ActionMenuItem action={Actions.Archive} />
              <ActionMenuItem action={Actions.Unarchive} />
              <SetVisibilityAction menuItem onVisibilitySet={handleSetVisibility} />
            {/if}
            {#if assetMultiSelectManager.assets.length === 1 && mediaQueryManager.maxMd}
              <MenuOption
                text={$t('set_as_album_cover')}
                icon={mdiImageOutline}
                onClick={() => updateThumbnailUsingCurrentSelection()}
              />
            {/if}

            <ActionMenuItem action={Actions.Tag} />
            {#if mediaQueryManager.maxMd}
              <ActionMenuItem action={Actions.RemoveFromAlbum} />
            {/if}
            {#if assetMultiSelectManager.isAllUserOwned}
              <DeleteAssetsAction menuItem onAssetDelete={handleRemoveAssets} onUndoDelete={handleUndoRemoveAssets} />
            {/if}
          </ButtonContextMenu>
        </AssetSelectControlBar>
      {:else}
        {#if viewMode === AlbumPageViewMode.SELECT_ASSETS}
          <ControlAppBar onClose={handleCloseSelectAssets}>
            {#snippet leading()}
              <p class="text-lg dark:text-immich-dark-fg">
                {#if !timelineMultiSelectManager.selectionActive}
                  {$t('add_to_album')}
                {:else}
                  {$t('selected_count', { values: { count: timelineMultiSelectManager.assets.length } })}
                {/if}
              </p>
            {/snippet}

            {#snippet trailing()}
              <HeaderActionButton action={Upload} />
              <HeaderActionButton action={AddAssets} />
            {/snippet}
          </ControlAppBar>
        {/if}

        {#if viewMode === AlbumPageViewMode.SELECT_THUMBNAIL}
          <ControlAppBar onClose={() => (viewMode = AlbumPageViewMode.VIEW)}>
            {#snippet leading()}
              {$t('select_album_cover')}
            {/snippet}
          </ControlAppBar>
        {/if}
      {/if}
    </div>
    {#if showAlbumInfo && mediaQueryManager.maxMd}
      <AlbumInfoSheet {album} onClose={() => (showAlbumInfo = false)} />
    {/if}
    {#if viewMode === AlbumPageViewMode.VIEW && !mediaQueryManager.maxMd && !assetViewerManager.isShowActivityPanel}
      <AlbumAside {album} {isEditor} />
    {/if}
    {#if album.albumUsers.length > 1 && album && assetViewerManager.isShowActivityPanel && authManager.authenticated && !assetViewerManager.isViewing}
      <div class="flex">
        <div
          transition:fly={{ duration: 150 }}
          id="activity-panel"
          class="z-2 w-90 overflow-y-auto transition-all md:w-115 dark:border-l dark:border-s-immich-dark-gray"
          translate="yes"
        >
          <ActivityViewer disabled={!album.isActivityEnabled} albumUsers={album.albumUsers} albumId={album.id} />
        </div>
      </div>
    {/if}
  </div>
</ShellFrame>

<style>
  ::placeholder {
    color: rgb(60, 60, 60);
    opacity: 0.6;
  }

  ::-ms-input-placeholder {
    /* Edge 12 -18 */
    color: white;
  }
</style>
