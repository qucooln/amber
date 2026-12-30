<script lang="ts">
  import AssetViewerEvents from '#lib/components/AssetViewerEvents.svelte';
  import Thumbnail from '#lib/components/assets/thumbnail/Thumbnail.svelte';
  import Month from '#lib/components/timeline/Month.svelte';
  import Scrubber from '#lib/components/timeline/Scrubber.svelte';
  import TimelineAssetViewer from '#lib/components/timeline/TimelineAssetViewer.svelte';
  import TimelineKeyboardActions from '#lib/components/timeline/actions/TimelineKeyboardActions.svelte';
  import { focusAsset } from '#lib/components/timeline/actions/focus-actions.ts';
  import HotModuleReload from '#lib/elements/HotModuleReload.svelte';
  import Portal from '#lib/elements/Portal.svelte';
  import Skeleton from '#lib/elements/Skeleton.svelte';
  import type { AssetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import { isIntersecting } from '#lib/managers/timeline-manager/internal/intersection-support.svelte.ts';
  import type { TimelineDay } from '#lib/managers/timeline-manager/timeline-day.svelte.ts';
  import { TimelineManager } from '#lib/managers/timeline-manager/timeline-manager.svelte.ts';
  import type { TimelineMonth } from '#lib/managers/timeline-manager/timeline-month.svelte.ts';
  import type {
    TimelineAsset,
    TimelineManagerOptions,
    ViewportTopMonth,
  } from '#lib/managers/timeline-manager/types.ts';
  import { assetsSnapshot } from '#lib/managers/timeline-manager/utils.svelte.ts';
  import DeskRuler from '#lib/n5/desk/DeskRuler.svelte';
  import { touchSelect } from '#lib/n5/lens/touch-select.ts';
  import { itemAt } from '#lib/n5/library/photos-place.ts';
  import { keptTab } from '#lib/n5/shell/kept-tabs.svelte.ts';
  import { getAssetInfoQuery } from '#lib/queries/asset.query.ts';
  import { queryClient } from '#lib/queries/client.ts';
  import { keyboardManager } from '#lib/stores/keyboard-manager.svelte.ts';
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import { isAssetViewerRoute, navigate } from '#lib/utils/navigation.ts';
  import { getTimes, toTimelineAsset, type ScrubberListener } from '#lib/utils/timeline-util.ts';
  import {
    type AlbumResponseDto,
    type AssetResponseDto,
    type PersonResponseDto,
    type UserResponseDto,
  } from '@immich/sdk';
  import { DateTime } from 'luxon';
  import { onDestroy, onMount, tick, type Snippet } from 'svelte';
  import type { UpdatePayload } from 'vite';
  import { afterNavigate, beforeNavigate } from '$app/navigation';
  import { page } from '$app/state';

  interface Props {
    isSelectionMode?: boolean;
    singleSelect?: boolean;
    /** `true` if this asset grid is responds to navigation events; if `true`, then look at the
    `AssetViewingStore.gridScrollTarget` and load and scroll to the asset specified, and
    additionally, update the page location/url with the asset as the timeline is scrolled */
    enableRouting: boolean;
    timelineManager?: TimelineManager;
    options?: TimelineManagerOptions;
    assetInteraction: AssetMultiSelectManager;
    withStacked?: boolean;
    // n5: the month level of the new photos page (a phone shows each month in five columns under its title)
    monthGrid?: boolean;
    // n5: what covers the top and the bottom of the grid, kept clear by the scrubber
    scrubberInset?: { top: number; bottom: number };
    // n5: the month under what covers the top (the photos page's title says it), told as it changes
    onTopMonth?: (month: TimelineMonth | undefined) => void;
    // Phone: style the upstream scrubber. Desktop: overlay the ruler in the existing gutter.
    ruler?: boolean;
    // n5: no scrubber (the time axis under the photos takes its place), and room
    // on either side of the photos
    scrubber?: boolean;
    gutter?: number;
    // n5: on a computer the photos in squares of about 167px (an album's, a
    // person's, a tag's), not justified rows; on a phone they are squares anyway
    squares?: boolean;
    // n5: two fingers tapped start selecting, a finger drawn sideways selects a run (a phone: lib/n5/lens/touch-select.ts)
    fingerSelect?: boolean;
    showArchiveIcon?: boolean;
    isShared?: boolean;
    album?: AlbumResponseDto;
    albumUsers?: UserResponseDto[];
    person?: PersonResponseDto;
    onSelect?: (asset: TimelineAsset) => void;
    onEscape?: () => void;
    children?: Snippet;
    empty?: Snippet;
    customThumbnailLayout?: Snippet<[TimelineAsset]>;
    onThumbnailClick?: (
      asset: TimelineAsset,
      timelineManager: TimelineManager,
      timelineDay: TimelineDay,
      onClick: (
        timelineManager: TimelineManager,
        assets: TimelineAsset[],
        groupTitle: string,
        asset: TimelineAsset,
      ) => void,
    ) => void;
  }

  let {
    isSelectionMode = false,
    singleSelect = false,
    enableRouting,
    timelineManager: boundTimelineManager = $bindable(),
    options,
    assetInteraction,
    withStacked = false,
    monthGrid = false,
    scrubberInset,
    onTopMonth,
    ruler = false,
    scrubber = true,
    gutter = 0,
    squares = false,
    fingerSelect = false,
    showArchiveIcon = false,
    isShared = false,
    album,
    albumUsers = [],
    person,
    onSelect = () => {},
    onEscape = () => assetInteraction.clear(),
    children,
    empty,
    customThumbnailLayout,
    onThumbnailClick,
  }: Props = $props();

  const timelineManager = new TimelineManager();
  boundTimelineManager = timelineManager;
  onDestroy(() => {
    timelineManager.destroy();
    clearTimeout(rulerEndTimer);
  });
  $effect(() => options && void timelineManager.updateOptions(options));

  const onAssetReturn = async (asset: AssetResponseDto) => {
    timelineManager.upsertAssets([toTimelineAsset(asset)]);
    assetViewerManager.setAsset(await queryClient.query(getAssetInfoQuery({ ...authManager.params, id: asset.id })));
    await navigate({ targetRoute: 'current', assetId: asset.id });
  };

  let scrollableElement: HTMLElement | undefined = $state();
  let invisible = $state(true);
  // The percentage of scroll through the month that is currently intersecting the top boundary of the viewport.
  // Note: There may be multiple months visible within the viewport at any given time.
  let viewportTopMonthScrollPercent = $state(0);
  // The timeline month intersecting the top position of the viewport
  let viewportTopMonth: ViewportTopMonth = $state(undefined);
  // Overall scroll percentage through the entire timeline (0-1)
  let timelineScrollPercent: number = $state(0);
  let scrubberWidth = $state(0);

  const isEmpty = $derived(timelineManager.isInitialized && timelineManager.months.length === 0);
  const maxMd = $derived(mediaQueryManager.maxMd);
  const DESK_SQUARE = 167;
  const usingMobileDevice = $derived(mediaQueryManager.pointerCoarse);

  $effect(() => {
    const layoutOptions = maxMd
      ? {
          rowHeight: 100,
          // n5: the month level has a title per month, none per day
          headerHeight: monthGrid ? 0 : 32,
          // n5: three equal squares a row on a phone (workbench look)
          squareGrid: true,
          monthGrid,
        }
      : monthGrid
        ? // n5: the month level on a computer too, wider (lib/n5/workbench/square-grid.ts monthColumns)
          { rowHeight: 235, headerHeight: 0, monthGrid }
        : squares
          ? { rowHeight: DESK_SQUARE, headerHeight: 48, squareGrid: true, squareSize: DESK_SQUARE }
          : {
              rowHeight: 235,
              headerHeight: 48,
            };
    timelineManager.setLayoutOptions(layoutOptions);
  });

  $effect(() => {
    timelineManager.scrollableElement = scrollableElement;
  });

  const getAssetPosition = (assetId: string, timelineMonth: TimelineMonth) =>
    timelineMonth.findAssetAbsolutePosition(assetId);

  const scrollToAssetPosition = (assetId: string, timelineMonth: TimelineMonth) => {
    const position = getAssetPosition(assetId, timelineMonth);

    if (!position) {
      return;
    }

    // Need to update window positions/intersections because <Portal> may have
    // gone from invisible to visible.
    timelineManager.updateSlidingWindow();

    const assetTop = position.top;
    const assetBottom = position.top + position.height;
    const visibleTop = timelineManager.visibleWindow.top;
    const visibleBottom = timelineManager.visibleWindow.bottom;

    // Check if the asset is already at least partially visible in the viewport
    if (isIntersecting(assetTop, assetBottom, visibleTop, visibleBottom)) {
      return;
    }

    const currentTop = scrollableElement?.scrollTop || 0;
    const viewportHeight = visibleBottom - visibleTop;

    // Calculate the minimum scroll needed to bring the asset into view.
    // Compare two alignment strategies and choose whichever requires less scroll distance:
    // 1. Align asset top with viewport top
    // 2. Align asset bottom with viewport bottom

    // Option 1: Scroll so the top of the asset is at the top of the viewport
    const scrollToAlignTop = assetTop;
    const distanceToAlignTop = Math.abs(scrollToAlignTop - currentTop);

    // Option 2: Scroll so the bottom of the asset is at the bottom of the viewport
    const scrollToAlignBottom = assetBottom - viewportHeight;
    const distanceToAlignBottom = Math.abs(scrollToAlignBottom - currentTop);

    // Choose whichever option requires the minimum scroll distance
    const scrollTarget = distanceToAlignTop < distanceToAlignBottom ? scrollToAlignTop : scrollToAlignBottom;

    timelineManager.scrollTo(scrollTarget);
  };

  const scrollAndLoadAsset = async (assetId: string) => {
    try {
      // This flag prevents layout deferral to fix scroll positioning issues.
      // When layouts are deferred and we scroll to an asset at the end of the timeline,
      // we can calculate the asset's position, but the scrollableElement's scrollHeight
      // hasn't been updated yet to reflect the new layout. This creates a mismatch that
      // breaks scroll positioning. By disabling layout deferral in this case, we maintain
      // the performance benefits of deferred layouts while still supporting deep linking
      // to assets at the end of the timeline.
      timelineManager.isScrollingOnLoad = true;
      const timelineMonth = await timelineManager.findTimelineMonthForAsset({ id: assetId });
      if (!timelineMonth) {
        return false;
      }
      scrollToAssetPosition(assetId, timelineMonth);
      // n5: the months around the target load right after and can change height; when one of them crosses the top
      // of the viewport the timeline keeps the place in that month, not the target, which then ends up cut off
      // (an album opened at its last photo). Bring the target fully into view again once they have loaded.
      for (const delay of [150, 500]) {
        setTimeout(() => keepAssetInView(assetId), delay);
      }
      return true;
    } finally {
      timelineManager.isScrollingOnLoad = false;
    }
  };

  // n5: scroll the least to show the whole asset (scrollToAssetPosition stops at a partly visible one)
  const keepAssetInView = (assetId: string) => {
    const timelineMonth = timelineManager.getTimelineMonthByAssetId(assetId);
    const position = timelineMonth ? getAssetPosition(assetId, timelineMonth) : undefined;
    if (!position) {
      return;
    }
    const { top, bottom } = timelineManager.visibleWindow;
    if (position.top + position.height > bottom) {
      timelineManager.scrollTo(position.top + position.height - (bottom - top));
    } else if (position.top < top) {
      timelineManager.scrollTo(position.top);
    }
  };

  // n5: the asset's thumbnail on the screen: where it is on the page (the timeline's own window may lag behind quick
  // comings and goings of the viewer), else in the timeline's own window
  const assetInSight = (assetId: string) => {
    // (this timeline's own: a kept tab's hidden photos may have it too)
    const thumbnail = scrollableElement?.querySelector(
      `[data-thumbnail-focus-container][data-asset="${CSS.escape(assetId)}"]`,
    );
    const box = thumbnail?.getBoundingClientRect();
    if (box && box.height > 0 && box.bottom > 0 && box.top < innerHeight) {
      return true;
    }
    const timelineMonth = timelineManager.getTimelineMonthByAssetId(assetId);
    const position = timelineMonth ? getAssetPosition(assetId, timelineMonth) : undefined;
    if (!position) {
      return false;
    }
    const { top, bottom } = timelineManager.visibleWindow;
    return isIntersecting(position.top, position.top + position.height, top, bottom);
  };

  const scrollToAsset = (asset: TimelineAsset) => {
    const timelineMonth = timelineManager.getTimelineMonthByAssetId(asset.id);
    if (!timelineMonth) {
      return false;
    }
    scrollToAssetPosition(asset.id, timelineMonth);
    return true;
  };

  export const scrollAfterNavigate = async () => {
    if (timelineManager.viewportHeight === 0 || timelineManager.viewportWidth === 0) {
      // this can happen if you do the following navigation order
      // /photos?at=<id>, /photos/<id>, https://example.com, browser back, browser back
      const rect = scrollableElement?.getBoundingClientRect();
      if (rect) {
        timelineManager.viewportHeight = rect.height;
        timelineManager.viewportWidth = rect.width;
      }
    }
    // n5 (motion B): the viewer opened from the photos leaves them alone (they stay laid out under it, where they
    // were: upstream had them hidden, their scroll lost, and went back to the top), and closing on a photo in sight
    // leaves them where they are (the photo flew back into its thumbnail there). Paging in the viewer (from one photo
    // to another, no way in or out) leaves them too: they follow the photo shown (the effect further down); upstream
    // sent them to the top, and closing then jumped them to the photo
    if (isAssetViewerRoute(page)) {
      invisible = false;
      return;
    }
    const scrollTarget = assetViewerManager.gridScrollTarget?.at;
    if (scrollTarget && hasNavigatedToOrFromAssetViewer && assetInSight(scrollTarget)) {
      invisible = false;
      // focus only: a focus scrolling a partly shown thumbnail into view would move the photos after all
      scrollableElement
        ?.querySelector<HTMLElement>(`[data-thumbnail-focus-container][data-asset="${CSS.escape(scrollTarget)}"]`)
        ?.focus({ preventScroll: true, focusVisible: isTimelineJump || undefined });
      return;
    }
    const scrolled = scrollTarget ? await scrollAndLoadAsset(scrollTarget) : false;
    if (!scrolled) {
      timelineManager.scrollTo(scrollTarget ? lastVisibleScrollTop : 0);
    }

    invisible = false;

    if (scrolled && scrollTarget) {
      await tick();
      focusAsset(scrollTarget);
    }
  };

  // note: only modified once in afterNavigate()
  let initialLoadWasAssetViewer: boolean | null = null;
  // only modified in beforeNavigate()
  let hasNavigatedToOrFromAssetViewer: boolean = false;
  // The layout sets `display: none` on this subtree while the viewer is open.
  // Browsers drop the scroll offset of a hidden element.
  let lastVisibleScrollTop = 0;

  const setTopSectionHeight = (height: number) => {
    if (height > 0 || !assetViewerManager.isViewing) {
      timelineManager.topSectionHeight = height;
    }
  };

  // beforeNavigate is only called AFTER a svelte route has already been loaded
  // and a new route is being navigated to. It will never be called on direct
  // navigations by the browser.
  // n5: the photos of a kept tab (lib/n5/shell/kept-tabs.svelte.ts): hidden, they take no part in navigations
  // (upstream's scroll after one sent them to the top, its viewer opened over another page's photo); shown again from
  // another tab, they stay where they were, unless sent to a photo (?at=)
  const kept = keptTab();
  let shownBefore = true;
  let isTimelineJump = false;
  beforeNavigate(({ from, to, shallow, type }) => {
    shownBefore = !kept || kept.active;
    if (!shownBefore) return;
    if (shallow && type === 'goto') return;

    timelineManager.suspendTransitions = true;
    const isNavigatingToAssetViewer = isAssetViewerRoute(to);
    const isNavigatingFromAssetViewer = isAssetViewerRoute(from);
    hasNavigatedToOrFromAssetViewer = isNavigatingToAssetViewer !== isNavigatingFromAssetViewer;
    isTimelineJump = isNavigatingFromAssetViewer && type === 'link' && !!to?.url.searchParams.has('at');
  });

  // afterNavigate is only called after navigation to a new URL, {complete} will resolve
  // after successful navigation.
  afterNavigate(({ complete, shallow, type }) => {
    if (shallow && type === 'goto') return;

    void complete.finally(() => {
      if (kept && !kept.active) return;
      if (kept && !shownBefore && !page.url.searchParams.has('at')) {
        invisible = false;
        return;
      }
      const isAssetViewerPage = isAssetViewerRoute(page);

      // Set initial load state only once - if initialLoadWasAssetViewer is null, then
      // this is a direct browser navigation.
      const isDirectNavigation = initialLoadWasAssetViewer === null;
      if (isDirectNavigation) {
        initialLoadWasAssetViewer = isAssetViewerPage && !hasNavigatedToOrFromAssetViewer;
      }

      void scrollAfterNavigate();
    });
  });

  const updateIsScrolling = () => (timelineManager.scrolling = true);

  // note: don't throttle, debounch, or otherwise do this function async - it causes flicker
  onMount(() => {
    if (!enableRouting) {
      invisible = false;
    }
    scrollableElement?.focus({ preventScroll: true });
  });

  const scrollToSegmentPercentage = (segmentTop: number, segmentHeight: number, timelineMonthScrollPercent: number) => {
    const topOffset = segmentTop;
    const maxScrollPercent = timelineManager.maxScrollPercent;
    const delta = segmentHeight * timelineMonthScrollPercent;
    const scrollToTop = (topOffset + delta) * maxScrollPercent;

    timelineManager.scrollTo(scrollToTop);
  };

  // note: don't throttle, debounce, or otherwise make this function async - it causes flicker
  // this function scrolls the timeline to the specified month group and offset, based on scrubber interaction
  let rulerEndTimer: ReturnType<typeof setTimeout> | undefined;
  const onScrub: ScrubberListener = (scrubberData) => {
    const { scrubberMonth, overallScrollPercent, scrubberMonthScrollPercent } = scrubberData;

    const leadIn = scrubberMonth === 'lead-in';
    const leadOut = scrubberMonth === 'lead-out';
    const noMonth = !scrubberMonth;

    // n5: the ruler drawn to its foot: the end (again once the last months have come in and taken their height)
    if (ruler && noMonth && overallScrollPercent >= 0.999 && scrollableElement) {
      const element = scrollableElement;
      const toEnd = () => element.scrollTo({ top: element.scrollHeight });
      toEnd();
      clearTimeout(rulerEndTimer);
      rulerEndTimer = setTimeout(toEnd, 500);
      return;
    }
    clearTimeout(rulerEndTimer);
    if (noMonth || timelineManager.limitedScroll) {
      // edge case - scroll limited due to size of content, must adjust - use use the overall percent instead
      const maxScroll = timelineManager.maxScrollPercent;
      const offset = maxScroll * overallScrollPercent * timelineManager.totalViewerHeight;
      timelineManager.scrollTo(offset);
    } else if (leadIn) {
      scrollToSegmentPercentage(0, timelineManager.topSectionHeight, scrubberMonthScrollPercent);
    } else if (leadOut) {
      scrollToSegmentPercentage(
        timelineManager.topSectionHeight + timelineManager.bodySectionHeight,
        timelineManager.bottomSectionHeight,
        scrubberMonthScrollPercent,
      );
    } else {
      const timelineMonth = timelineManager.months.find(
        ({ yearMonth: { year, month } }) => year === scrubberMonth.year && month === scrubberMonth.month,
      );
      if (!timelineMonth) {
        return;
      }
      scrollToSegmentPercentage(timelineMonth.top, timelineMonth.height, scrubberMonthScrollPercent);
    }
  };

  // n5: the month whose photos run under the lower edge of what covers the top
  let topMonth: TimelineMonth | undefined;
  const reportTopMonth = () => {
    if (!onTopMonth || !scrollableElement) {
      return;
    }
    const month = itemAt(timelineManager.months, scrollableElement.scrollTop + (scrubberInset?.top ?? 0), (m) => m.top);
    if (month !== topMonth) {
      topMonth = month;
      onTopMonth(month);
    }
  };
  // again as the months come and their heights change (no scroll then)
  $effect(() => {
    void timelineManager.months.length;
    void timelineManager.topSectionHeight;
    reportTopMonth();
  });

  // note: don't throttle, debounce, or otherwise make this function async - it causes flicker
  const handleTimelineScroll = () => {
    if (!scrollableElement) {
      return;
    }
    reportTopMonth();
    if (!assetViewerManager.isViewing) {
      lastVisibleScrollTop = scrollableElement.scrollTop;
    }

    if (timelineManager.limitedScroll) {
      // edge case - scroll limited due to size of content, must adjust -  use the overall percent instead
      const maxScroll = timelineManager.maxScroll;

      timelineScrollPercent = Math.min(1, scrollableElement.scrollTop / maxScroll);
      viewportTopMonth = undefined;
      viewportTopMonthScrollPercent = 0;
    } else {
      timelineScrollPercent = 0;

      let top = scrollableElement.scrollTop;
      let maxScrollPercent = timelineManager.maxScrollPercent;

      const monthsLength = timelineManager.months.length;
      for (let i = -1; i < monthsLength + 1; i++) {
        let timelineMonth: ViewportTopMonth;
        let timelineMonthHeight: number;
        if (i === -1) {
          // lead-in
          timelineMonth = 'lead-in';
          timelineMonthHeight = timelineManager.topSectionHeight;
        } else if (i === monthsLength) {
          // lead-out
          timelineMonth = 'lead-out';
          timelineMonthHeight = timelineManager.bottomSectionHeight;
        } else {
          timelineMonth = timelineManager.months[i].yearMonth;
          timelineMonthHeight = timelineManager.months[i].height;
        }

        let next = top - timelineMonthHeight * maxScrollPercent;
        // instead of checking for < 0, add a little wiggle room for subpixel resolution
        if (next < -1 && timelineMonth) {
          viewportTopMonth = timelineMonth;

          // allowing next to be at least 1 may cause percent to go negative, so ensure positive percentage
          viewportTopMonthScrollPercent = Math.max(0, top / (timelineMonthHeight * maxScrollPercent));

          // compensate for lost precision/rounding errors advance to the next bucket, if present
          if (viewportTopMonthScrollPercent > 0.9999 && i + 1 < monthsLength - 1) {
            viewportTopMonth = timelineManager.months[i + 1].yearMonth;
            viewportTopMonthScrollPercent = 0;
          }
          break;
        }
        top = next;
      }
    }
  };

  const handleSelectAsset = (asset: TimelineAsset) => {
    if (!timelineManager.albumAssets.has(asset.id)) {
      assetInteraction.selectAsset(asset);
    }
  };

  let lastAssetMouseEvent: TimelineAsset | null = $state(null);

  const handleSelectAssetCandidates = (asset: TimelineAsset | null) => {
    if (asset) {
      void selectAssetCandidates(asset);
    }
    lastAssetMouseEvent = asset;
  };

  const handleGroupSelect = (timelineDay: TimelineDay, assets: TimelineAsset[]) => {
    const group = timelineDay.groupTitle;
    if (assetInteraction.selectedGroup.has(group)) {
      assetInteraction.removeGroupFromMultiselectGroup(group);
      for (const asset of assets) {
        assetInteraction.removeAssetFromMultiselectGroup(asset.id);
      }
    } else {
      assetInteraction.addGroupToMultiselectGroup(group);
      for (const asset of assets) {
        handleSelectAsset(asset);
      }
    }

    assetInteraction.selectAll = timelineManager.assetCount === assetInteraction.assets.length;
  };

  // n5: the days' «all selected» after a finger selected a run
  const syncDayGroups = () => {
    for (const month of timelineManager.months) {
      if (!month.isLoaded) {
        continue;
      }
      for (const day of month.timelineDays) {
        if (day.getAssets().every((asset) => assetInteraction.hasSelectedAsset(asset.id))) {
          assetInteraction.addGroupToMultiselectGroup(day.groupTitle);
        } else {
          assetInteraction.removeGroupFromMultiselectGroup(day.groupTitle);
        }
      }
    }
    assetInteraction.selectAll = timelineManager.assetCount === assetInteraction.assets.length;
  };
  $effect(() => {
    const element = scrollableElement;
    if (!fingerSelect || !element) {
      return;
    }
    return touchSelect(element, {
      order: () => timelineManager.months.flatMap((month) => (month.isLoaded ? month.getAssets() : [])),
      isSelected: (id) => assetInteraction.hasSelectedAsset(id),
      select: (asset, on) =>
        on ? handleSelectAsset(asset) : assetInteraction.removeAssetFromMultiselectGroup(asset.id),
      selecting: () => assetInteraction.selectionActive,
      inset: () => scrubberInset ?? { top: 0, bottom: 0 },
      done: syncDayGroups,
    });
  });
  // while selecting, a sideways drag is the finger's (above), an upright one the browser's scrolling
  $effect(() => {
    if (fingerSelect && scrollableElement) {
      scrollableElement.style.touchAction = assetInteraction.selectionActive ? 'pan-y' : '';
    }
  });

  const onSelectAssets = async (asset: TimelineAsset) => {
    if (!asset) {
      return;
    }
    onSelect(asset);

    const rangeSelection = assetInteraction.candidates.length > 0;
    const deselect = assetInteraction.hasSelectedAsset(asset.id);

    // Select/deselect already loaded assets
    if (deselect) {
      for (const candidate of assetInteraction.candidates) {
        assetInteraction.removeAssetFromMultiselectGroup(candidate.id);
      }
      assetInteraction.removeAssetFromMultiselectGroup(asset.id);
    } else {
      for (const candidate of assetInteraction.candidates) {
        handleSelectAsset(candidate);
      }
      handleSelectAsset(asset);
    }

    assetInteraction.clearCandidates();

    if (assetInteraction.startAsset && rangeSelection) {
      const startBucket = timelineManager.getTimelineMonthByAssetId(assetInteraction.startAsset.id);
      const endBucket = timelineManager.getTimelineMonthByAssetId(asset.id);

      if (!startBucket || !endBucket) {
        return;
      }

      const timelineMonths = timelineManager.months;
      const startBucketIndex = timelineMonths.indexOf(startBucket);
      const endBucketIndex = timelineMonths.indexOf(endBucket);

      if (startBucketIndex === -1 || endBucketIndex === -1) {
        return;
      }

      const rangeStartIndex = Math.min(startBucketIndex, endBucketIndex);
      const rangeEndIndex = Math.max(startBucketIndex, endBucketIndex);

      // Select/deselect assets in range (start,end)
      for (let index = rangeStartIndex + 1; index < rangeEndIndex; index++) {
        const timelineMonth = timelineMonths[index];
        await timelineManager.loadTimelineMonth(timelineMonth.yearMonth);
        for (const monthAsset of timelineMonth.assetsIterator()) {
          if (deselect) {
            assetInteraction.removeAssetFromMultiselectGroup(monthAsset.id);
          } else {
            handleSelectAsset(monthAsset);
          }
        }
      }

      // Update date group selection in range [start,end]
      for (let index = rangeStartIndex; index <= rangeEndIndex; index++) {
        const timelineMonth = timelineMonths[index];

        // Split month group into day groups and check each group
        for (const timelineDay of timelineMonth.timelineDays) {
          const timelineDayTitle = timelineDay.groupTitle;
          if (timelineDay.getAssets().every((a) => assetInteraction.hasSelectedAsset(a.id))) {
            assetInteraction.addGroupToMultiselectGroup(timelineDayTitle);
          } else {
            assetInteraction.removeGroupFromMultiselectGroup(timelineDayTitle);
          }
        }
      }
    }

    assetInteraction.setAssetSelectionStart(deselect ? null : asset);
  };

  const selectAssetCandidates = async (endAsset: TimelineAsset) => {
    if (!keyboardManager.shift) {
      return;
    }

    const startAsset = assetInteraction.startAsset;
    if (!startAsset) {
      return;
    }

    const assets = assetsSnapshot(await timelineManager.retrieveRange(startAsset, endAsset));
    assetInteraction.setAssetSelectionCandidates(assets);
  };

  $effect(() => {
    if (!lastAssetMouseEvent) {
      assetInteraction.clearCandidates();
    }
  });

  $effect(() => {
    if (!keyboardManager.shift) {
      assetInteraction.clearCandidates();
    }
  });

  $effect(() => {
    if (keyboardManager.shift && lastAssetMouseEvent) {
      void selectAssetCandidates(lastAssetMouseEvent);
    }
  });

  $effect(() => {
    if (!(assetViewerManager.asset && assetViewerManager.isViewing) || (kept && !kept.active)) {
      return;
    }

    const { localDateTime } = getTimes(assetViewerManager.asset.fileCreatedAt, DateTime.local().offset / 60);
    // n5 (motion B): the photos under the viewer follow the photo shown (out of sight): a drag down shows its place
    // and closing flies back into its thumbnail, as on iOS
    const asset = toTimelineAsset(assetViewerManager.asset);
    void timelineManager
      .loadTimelineMonth({ year: localDateTime.year, month: localDateTime.month })
      .then(() => scrollToAsset(asset));
  });

  const assetSelectHandler = (
    timelineManager: TimelineManager,
    asset: TimelineAsset,
    assetsInTimelineDay: TimelineAsset[],
    groupTitle: string,
  ) => {
    void onSelectAssets(asset);

    // Check if all assets are selected in a group to toggle the group selection's icon
    let selectedAssetsInGroupCount = assetsInTimelineDay.filter(({ id }) =>
      assetInteraction.hasSelectedAsset(id),
    ).length;

    // if all assets are selected in a group, add the group to selected group
    if (selectedAssetsInGroupCount === assetsInTimelineDay.length) {
      assetInteraction.addGroupToMultiselectGroup(groupTitle);
    } else {
      assetInteraction.removeGroupFromMultiselectGroup(groupTitle);
    }

    assetInteraction.selectAll = timelineManager.assetCount === assetInteraction.assets.length;
  };

  const _onClick = (
    timelineManager: TimelineManager,
    assets: TimelineAsset[],
    groupTitle: string,
    asset: TimelineAsset,
  ) => {
    if (isSelectionMode || assetInteraction.selectionActive) {
      assetSelectHandler(timelineManager, asset, assets, groupTitle);
      return;
    }
    void navigate({ targetRoute: 'current', assetId: asset.id });
  };
</script>

<HotModuleReload
  onAfterUpdate={() => {
    const asset = page.url.searchParams.get('at');
    if (asset) {
      assetViewerManager.gridScrollTarget = { at: asset };
    }
    void scrollAfterNavigate();
  }}
  onBeforeUpdate={(payload: UpdatePayload) => {
    const timelineUpdate = payload.updates.some((update) => update.path.endsWith('Timeline.svelte'));
    if (timelineUpdate) {
      timelineManager.destroy();
    }
  }}
/>

<AssetViewerEvents {onAssetReturn} />

<TimelineKeyboardActions
  scrollToAsset={(asset) => scrollToAsset(asset) ?? false}
  {timelineManager}
  {assetInteraction}
  {onEscape}
/>

{#if ruler && !scrubber && timelineManager.months.length > 0}
  <DeskRuler grid={scrollableElement} months={timelineManager.months} />
{:else if scrubber && timelineManager.months.length > 0}
  <Scrubber
    {timelineManager}
    height={timelineManager.viewportHeight}
    timelineTopOffset={timelineManager.topSectionHeight}
    timelineBottomOffset={timelineManager.bottomSectionHeight}
    insetTop={scrubberInset?.top}
    insetBottom={scrubberInset?.bottom}
    {ruler}
    {timelineScrollPercent}
    {viewportTopMonthScrollPercent}
    {viewportTopMonth}
    {onScrub}
    bind:scrubberWidth
    onScrubKeyDown={(evt) => {
      evt.preventDefault();
      let amount = keyboardManager.shift ? 500 : 50;
      if (evt.key === 'ArrowUp') {
        amount = -amount;
        if (keyboardManager.shift) {
          scrollableElement?.scrollBy({ top: amount, behavior: 'smooth' });
        }
      } else if (evt.key === 'ArrowDown') {
        scrollableElement?.scrollBy({ top: amount, behavior: 'smooth' });
      }
    }}
  />
{/if}

<!-- Right margin MUST be equal to the width of scrubber -->
<section
  id="asset-grid"
  class={['h-full scrollbar-hidden overflow-y-auto outline-none', { 'm-0': isEmpty }, { 'ms-0': !isEmpty }]}
  style:margin-inline-end={(scrubber ? (usingMobileDevice ? 0 : scrubberWidth) : gutter) + 'px'}
  style:margin-inline-start={gutter ? gutter + 'px' : undefined}
  tabindex="-1"
  bind:clientHeight={timelineManager.viewportHeight}
  bind:clientWidth={timelineManager.viewportWidth}
  bind:this={scrollableElement}
  onscroll={() => (handleTimelineScroll(), timelineManager.updateSlidingWindow(), updateIsScrolling())}
>
  <section id="virtual-timeline" class:invisible style:height={timelineManager.totalViewerHeight + 'px'}>
    <!-- n5: data-n5-top: the new photos page carries it along when it changes level (lib/n5/lens/LensZoom.svelte) -->
    <section
      bind:clientHeight={null, setTopSectionHeight}
      data-n5-top
      class:invisible
      style:position="absolute"
      style:left="0"
      style:right="0"
    >
      {@render children?.()}
      {#if isEmpty}
        <!-- (optional) empty placeholder -->
        {@render empty?.()}
      {/if}
    </section>

    {#each timelineManager.months as timelineMonth (timelineMonth.viewId)}
      {#if !timelineMonth.isLoaded}
        <div
          style:height={timelineMonth.height + 'px'}
          style:position="absolute"
          style:transform={`translate3d(0,${timelineMonth.top}px,0)`}
          style:width="100%"
        >
          <Skeleton {invisible} height={timelineMonth.height} title={timelineMonth.title} />
        </div>
      {:else if timelineMonth.isInOrNearViewport}
        <div
          class="timeline-month"
          style:height={timelineMonth.height + 'px'}
          style:position="absolute"
          style:transform={`translate3d(0,${timelineMonth.top}px,0)`}
          style:width="100%"
        >
          <Month
            {assetInteraction}
            {customThumbnailLayout}
            {singleSelect}
            {timelineMonth}
            manager={timelineManager}
            onTimelineDaySelect={handleGroupSelect}
          >
            {#snippet thumbnail({ asset, position, timelineDay, groupIndex })}
              {const isAssetSelectionCandidate = $derived(assetInteraction.hasSelectionCandidate(asset.id))}
              {const isAssetSelected = $derived(
                assetInteraction.hasSelectedAsset(asset.id) || timelineManager.albumAssets.has(asset.id),
              )}
              {const isAssetDisabled = $derived(timelineManager.albumAssets.has(asset.id))}
              <Thumbnail
                showStackedIcon={withStacked}
                {showArchiveIcon}
                {asset}
                {albumUsers}
                {groupIndex}
                onClick={(asset) => {
                  if (typeof onThumbnailClick === 'function') {
                    onThumbnailClick(asset, timelineManager, timelineDay, _onClick);
                  } else {
                    _onClick(timelineManager, timelineDay.getAssets(), timelineDay.groupTitle, asset);
                  }
                }}
                onSelect={() => {
                  if (isSelectionMode || assetInteraction.selectionActive) {
                    assetSelectHandler(timelineManager, asset, timelineDay.getAssets(), timelineDay.groupTitle);
                    return;
                  }
                  void onSelectAssets(asset);
                }}
                onMouseEvent={() => handleSelectAssetCandidates(asset)}
                onPreview={isSelectionMode || assetInteraction.selectionActive
                  ? (asset) => void navigate({ targetRoute: 'current', assetId: asset.id })
                  : undefined}
                selected={isAssetSelected}
                selectionCandidate={isAssetSelectionCandidate}
                disabled={isAssetDisabled}
                thumbnailWidth={position.width}
                thumbnailHeight={position.height}
              />
            {/snippet}
          </Month>
        </div>
      {/if}
    {/each}
    <!-- spacer for leadout -->
    <div
      style:height={timelineManager.bottomSectionHeight + 'px'}
      style:position="absolute"
      style:left="0"
      style:right="0"
      style:transform={`translate3d(0,${timelineManager.topSectionHeight + timelineManager.bodySectionHeight}px,0)`}
    ></div>
  </section>
</section>

<Portal target="body">
  {#if assetViewerManager.isViewing && (!kept || kept.active)}
    <TimelineAssetViewer bind:invisible {timelineManager} {withStacked} {isShared} {album} {person} />
  {/if}
</Portal>

<style>
  #asset-grid {
    contain: strict;
    scrollbar-width: none;
  }

  .timeline-month {
    contain: layout size paint;
    transform-style: flat;
    backface-visibility: hidden;
    transform-origin: center center;
  }
</style>
