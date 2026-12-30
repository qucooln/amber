<script lang="ts">
  import ActionMenuItem from '#lib/components/ActionMenuItem.svelte';
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import EmptyPlaceholder from '#lib/components/shared-components/EmptyPlaceholder.svelte';
  import ButtonContextMenu from '#lib/components/shared-components/context-menu/ButtonContextMenu.svelte';
  import AssetSelectControlBar from '#lib/components/timeline/AssetSelectControlBar.svelte';
  import Timeline from '#lib/components/timeline/Timeline.svelte';
  import DeleteAssetsAction from '#lib/components/timeline/actions/DeleteAssetsAction.svelte';
  import DownloadAction from '#lib/components/timeline/actions/DownloadAction.svelte';
  import LinkLivePhotoAction from '#lib/components/timeline/actions/LinkLivePhotoAction.svelte';
  import SelectAllAction from '#lib/components/timeline/actions/SelectAllAction.svelte';
  import SetVisibilityAction from '#lib/components/timeline/actions/SetVisibilityAction.svelte';
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import { memoryManager } from '#lib/managers/memory-manager.svelte.ts';
  import { TimelineManager } from '#lib/managers/timeline-manager/timeline-manager.svelte.ts';
  import type { TimelineMonth } from '#lib/managers/timeline-manager/timeline-month.svelte.ts';
  import CullView from '#lib/n5/desk/CullView.svelte';
  import Inspector from '#lib/n5/desk/Inspector.svelte';
  import TimeAxis from '#lib/n5/desk/TimeAxis.svelte';
  import { amberOptions } from '#lib/n5/desk/amber-options.svelte.ts';
  import { deskStatus } from '#lib/n5/desk/desk-status.svelte.ts';
  import { currentFilter } from '#lib/n5/desk/lens-filter.svelte.ts';
  import { isFiltered } from '#lib/n5/footage/footage-filter.ts';
  import LensZoom from '#lib/n5/lens/LensZoom.svelte';
  import type { LensLevel } from '#lib/n5/lens/geometry.ts';
  import { lensBar } from '#lib/n5/lens/lens-bar.svelte.ts';
  import { lensOverview } from '#lib/n5/lens/overview.svelte.ts';
  import { NO_INSET, type LensInset } from '#lib/n5/lens/year-layout.ts';
  import LibraryBadge from '#lib/n5/library/LibraryBadge.svelte';
  import LibraryFilterView from '#lib/n5/library/LibraryFilterView.svelte';
  import LibrarySelectAll from '#lib/n5/library/LibrarySelectAll.svelte';
  import { librarySet } from '#lib/n5/library/library-set.svelte.ts';
  import { placeTitle, type PhotosPlace } from '#lib/n5/library/photos-place.ts';
  import { marquee } from '#lib/n5/marquee/marquee.ts';
  import { timelineMarquee } from '#lib/n5/marquee/select-by-marquee.ts';
  import { userSettings } from '#lib/n5/settings/user-settings.svelte.ts';
  import { keptTab } from '#lib/n5/shell/kept-tabs.svelte.ts';
  import PhotoAction from '#lib/n5/theme/PhotoAction.svelte';
  import FeaturedMemory from '#lib/n5/workbench/FeaturedMemory.svelte';
  import { createQuery } from '#lib/queries/client.ts';
  import { searchMemoriesQuery } from '#lib/queries/memory.query.ts';
  import { Route } from '#lib/route.ts';
  import { getAssetBulkActions } from '#lib/services/asset.service.ts';
  import { getStackBulkActions } from '#lib/services/stack.service.ts';
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import { getAssetMediaUrl, memoryLaneTitle } from '#lib/utils.ts';
  import { type OnLink, type OnUnlink } from '#lib/utils/actions.ts';
  import { openFileUploadDialog } from '#lib/utils/file-uploader.ts';
  import { AssetMediaSize, AssetTypeEnum, AssetVisibility } from '@immich/sdk';
  import { CommandPaletteDefaultProvider } from '@immich/ui';
  import { mdiDotsVertical } from '@mdi/js';
  import { DateTime } from 'luxon';
  import { locale, t } from 'svelte-i18n';
  import { page } from '$app/state';

  let timelineManager = $state<TimelineManager>() as TimelineManager;

  // n5: the new photos page (turned on in the settings; a phone only for now): pinch, or the levels at the bottom (the
  // photos tab tapped again: lib/n5/lens/lens-bar.svelte.ts), between rings, year, month and all
  // (lib/n5/lens/LensZoom.svelte); a tap on a photo at "month" zooms into it
  // n5: on a computer too, its levels at the top (lib/n5/desk/FocalSegments.svelte), as the design's computer
  const lens = $derived(userSettings.value.lensPhotos);
  // a computer with it: the design's computer (lib/n5/desk)
  const desk = $derived(lens && !mediaQueryManager.maxMd);
  // n5: a screen with no photo because of a lens is «nothing found», not a library with nothing in it
  const filtered = $derived(
    isFiltered(currentFilter()) || page.url.searchParams.has('mark') || page.url.searchParams.has('album'),
  );
  let level = $state<LensLevel>('all');
  // the timeline's own level (kept under the year and the rings)
  let timelineLevel = $state<'all' | 'month'>('all');
  const monthGrid = $derived(lens && timelineLevel === 'month');
  const monthLevel = $derived(lens && level === 'month');
  let zoom = $state<LensZoom>();
  // the aperture while the photos change level (the tab bar's, turning with them)
  let aperture = $state<number>();
  // n5: on a phone the photos go to the screen's edges: what the floating title and the tab bar take of it
  // (LibraryFilterView). The timeline starts below the title (a spacer at its top, scrolling with it) and ends above
  // the tab bar; the year and the rings lay out around it
  let inset = $state<LensInset>(NO_INSET);
  $effect(() => {
    if (timelineManager) {
      timelineManager.bottomSectionHeight = Math.max(60, inset.bottom + 16);
    }
  });

  // n5: what the title says on a phone: where you are looking (the month under it, the year
  // under it, the years of the rings: lib/n5/library/photos-place.ts)
  let topMonth = $state.raw<TimelineMonth>();
  let topYear = $state.raw<{ year: number; count: number }>();
  const place = $derived.by((): PhotosPlace | undefined => {
    if (!lens) {
      return;
    }
    if (level === 'year') {
      return topYear && { level, ...topYear };
    }
    if (level === 'rings') {
      // (a photo dated before 1900 is a camera whose clock was never set: not where the years begin)
      const months = (timelineManager?.months ?? []).filter(({ yearMonth }) => yearMonth.year >= 1900);
      const [newest, oldest] = [months[0], months.at(-1)];
      if (!newest || !oldest) {
        return;
      }
      const count = months.reduce((sum, month) => sum + month.assetsCount, 0);
      return { level, from: oldest.yearMonth.year, to: newest.yearMonth.year, count };
    }
    return topMonth && { level, ...topMonth.yearMonth, count: topMonth.assetsCount };
  });

  // n5: where the photos look, in the status bar too
  $effect(() => {
    deskStatus.place = place ? placeTitle(place, $locale ?? undefined) : undefined;
    return () => (deskStatus.place = undefined);
  });

  // n5: the levels at the bottom (the tab bar shows them) change this page's level while it shows
  const kept = keptTab();
  $effect(() => {
    if (!lens || (kept && !kept.active)) {
      return;
    }
    const goTo = async (to: LensLevel) => {
      await zoom?.goTo(to);
      lensBar.level = level;
    };
    lensBar.goTo = goTo;
    return () => {
      if (lensBar.goTo === goTo) {
        lensBar.goTo = undefined;
      }
    };
  });
  $effect(() => {
    lensBar.level = level;
  });
  $effect(() => {
    lensBar.f = aperture;
  });
  const options = { visibility: AssetVisibility.Timeline, withStacked: true, withPartners: true };
  // n5: filtered or searched on a phone, the timeline, the year and the rings show only what
  // is found (lib/n5/library/library-set.svelte.ts, LibraryFilterView)
  // (on a computer with the new photos page too, through its lens bar)
  // n5: drag a box from the space between the photos (a mouse)
  const selectByBox = timelineMarquee({ blankOnly: true });
  const n5Set = $derived(librarySet.result?.key);
  const timelineOptions = $derived(n5Set ? { ...options, n5Set } : options);
  $effect(() => {
    lensOverview.useSet(n5Set);
  });

  let selectedAssets = $derived(assetMultiSelectManager.assets);
  let isLinkActionAvailable = $derived.by(() => {
    const isLivePhoto = selectedAssets.length === 1 && !!selectedAssets[0].livePhotoVideoId;
    const isLivePhotoCandidate =
      selectedAssets.length === 2 &&
      selectedAssets.some((asset) => asset.isImage) &&
      selectedAssets.some((asset) => asset.isVideo);

    return assetMultiSelectManager.isAllUserOwned && (isLivePhoto || isLivePhotoCandidate);
  });

  const handleLink: OnLink = ({ still, motion }) => {
    timelineManager.removeAssets([motion.id]);
    timelineManager.upsertAssets([still]);
  };

  const handleUnlink: OnUnlink = ({ still, motion }) => {
    timelineManager.upsertAssets([motion]);
    timelineManager.upsertAssets([still]);
  };

  const handleSetVisibility = (assetIds: string[]) => {
    timelineManager.removeAssets(assetIds);
    assetMultiSelectManager.clear();
  };

  const memoryLaneFilters = { $for: DateTime.now().toISODate() };
  memoryManager.setFilters(memoryLaneFilters);
  const memoryLane = createQuery(() => searchMemoriesQuery(memoryLaneFilters));

  // n5: one memory at the top, as a featured strip (upstream: a row of memory cards)
  const featured = $derived.by(() => {
    const memory = memoryLane.data?.[0];
    const first = memory?.assets[0];
    if (!memory || !first) {
      return;
    }
    return {
      title: $memoryLaneTitle(memory),
      href: Route.viewMemory({ id: memory.id, assetId: first.id }),
      src: getAssetMediaUrl({ id: first.id, size: AssetMediaSize.Preview }),
      date: first.localDateTime.slice(0, 10),
      images: memory.assets.filter((asset) => asset.type === AssetTypeEnum.Image).length,
      videos: memory.assets.filter((asset) => asset.type === AssetTypeEnum.Video).length,
      place: memory.assets.find((asset) => asset.exifInfo?.city)?.exifInfo?.city ?? null,
    };
  });
</script>

<!-- n5: the navigation bar stays while selecting: the selection bar sits at the bottom (workbench look) -->
<UserPageLayout scrollbar={false} header={false} bleed>
  <!-- n5: the inspector on the right of a computer's photos -->
  <div class="flex size-full min-h-0">
    <div class="relative flex h-full min-h-0 min-w-0 flex-1 flex-col">
      <!-- n5: the video filter over the timeline (picking clips for an edit project), and drag a box to select -->
      <LibraryFilterView bind:inset {place} deskLens={lens && !mediaQueryManager.maxMd}>
        <!-- n5: a box dragged from the space between the photos selects them -->
        <div class="contents" use:marquee={selectByBox}>
          <LensZoom
            bind:this={zoom}
            {timelineManager}
            bind:level
            bind:timelineLevel
            bind:aperture
            enabled={lens}
            {inset}
            onTopYear={(year) => (topYear = year)}
          >
            <Timeline
              {monthGrid}
              scrubberInset={inset}
              onTopMonth={(month) => (topMonth = month)}
              ruler={lens && (!desk || (amberOptions.ruler && (level === 'all' || level === 'month')))}
              scrubber={!desk}
              gutter={desk ? 24 : 0}
              fingerSelect={lens}
              onThumbnailClick={monthLevel && mediaQueryManager.maxMd
                ? (asset) => void zoom?.goTo('all', asset.id)
                : undefined}
              enableRouting={true}
              bind:timelineManager
              options={timelineOptions}
              assetInteraction={assetMultiSelectManager}
              withStacked
            >
              <!-- n5: the camera at the bottom left of each thumbnail -->
              {#snippet customThumbnailLayout(asset)}
                <LibraryBadge assetId={asset.id} icons={asset.isFavorite ? 1 : 0} />
              {/snippet}
              {#if inset.top > 0}
                <div style:height={inset.top + 'px'} aria-hidden="true" data-n5-photos-spacer></div>
              {/if}
              <!-- n5: the memory at the top of the photos, on a computer too (the inspector on the right is the
                   screen's details, not a place for it); not while the photos are looked through a lens -->
              {#if authManager.preferences.memories.enabled && !(desk && filtered)}
                <FeaturedMemory memory={featured} />
              {/if}
              {#snippet empty()}
                {#if !filtered}
                  <EmptyPlaceholder
                    actionText={$t('upload')}
                    text={$t('no_assets_message')}
                    onClick={() => openFileUploadDialog()}
                    class="mx-auto mt-10"
                  />
                {/if}
              {/snippet}
            </Timeline>
          </LensZoom>
        </div>
      </LibraryFilterView>
      {#if lens && !mediaQueryManager.maxMd}
        <TimeAxis {timelineManager} {level} {topYear} />
        <!-- n5: culling, «C» -->
        <CullView />
      {/if}
    </div>
    {#if lens && !mediaQueryManager.maxMd}
      <Inspector {timelineManager} {level} {topYear} set={n5Set} selected={assetMultiSelectManager.assets.length} />
    {/if}
  </div>
</UserPageLayout>

{#if assetMultiSelectManager.selectionActive}
  <AssetSelectControlBar>
    {const Actions = $derived(getAssetBulkActions($t))}
    {const StackActions = $derived(getStackBulkActions($t))}
    <CommandPaletteDefaultProvider name={$t('assets')} actions={Object.values(Actions)} />

    <PhotoAction action={Actions.CreateSharedLink} />
    <!-- n5: filtered, select all means the filter results -->
    <LibrarySelectAll>
      <SelectAllAction {timelineManager} assetInteraction={assetMultiSelectManager} />
    </LibrarySelectAll>
    <PhotoAction action={Actions.AddToAlbum} />

    {#if assetMultiSelectManager.isAllUserOwned}
      <PhotoAction action={Actions.Favorite} />
      <PhotoAction action={Actions.Unfavorite} />

      <ButtonContextMenu icon={mdiDotsVertical} title={$t('menu')}>
        <DownloadAction menuItem />
        <ActionMenuItem action={StackActions.Stack} />
        <ActionMenuItem action={StackActions.Unstack} />
        {#if isLinkActionAvailable}
          <LinkLivePhotoAction
            menuItem
            unlink={assetMultiSelectManager.assets.length === 1}
            onLink={handleLink}
            onUnlink={handleUnlink}
          />
        {/if}
        <ActionMenuItem action={Actions.ChangeDate} />
        <ActionMenuItem action={Actions.ChangeDescription} />
        <ActionMenuItem action={Actions.ChangeLocation} />
        <ActionMenuItem action={Actions.Archive} />
        <ActionMenuItem action={Actions.Unarchive} />
        <ActionMenuItem action={Actions.Tag} />
        <DeleteAssetsAction
          menuItem
          onAssetDelete={(assetIds) => timelineManager.removeAssets(assetIds)}
          onUndoDelete={(assets) => timelineManager.upsertAssets(assets)}
        />
        <SetVisibilityAction menuItem onVisibilitySet={handleSetVisibility} />
        <hr />
        <ActionMenuItem action={Actions.RegenerateThumbnailJob} />
        <ActionMenuItem action={Actions.RefreshMetadataJob} />
        <ActionMenuItem action={Actions.TranscodeVideoJob} />
      </ButtonContextMenu>
    {:else}
      <DownloadAction />
    {/if}
  </AssetSelectControlBar>
{/if}
