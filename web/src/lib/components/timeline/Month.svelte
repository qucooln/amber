<script lang="ts">
  import AssetLayout from '#lib/components/timeline/AssetLayout.svelte';
  import type { VirtualScrollManager } from '#lib/managers/VirtualScrollManager/VirtualScrollManager.svelte.ts';
  import type { AssetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import { TimelineDay } from '#lib/managers/timeline-manager/timeline-day.svelte.ts';
  import type { TimelineMonth } from '#lib/managers/timeline-manager/timeline-month.svelte.ts';
  import type { TimelineAsset } from '#lib/managers/timeline-manager/types.ts';
  import { assetsSnapshot, filterIsInOrNearViewport } from '#lib/managers/timeline-manager/utils.svelte.ts';
  import { n5t } from '#lib/n5/i18n.ts';
  import DayMeta from '#lib/n5/workbench/DayMeta.svelte';
  import { MONTH_HEAD } from '#lib/n5/workbench/square-grid.ts';
  import { uploadAssetsStore } from '#lib/stores/upload.ts';
  import type { CommonPosition } from '#lib/utils/layout-utils.ts';
  import { fromTimelinePlainDate, getDateLocaleString } from '#lib/utils/timeline-util.ts';
  import { Icon } from '@immich/ui';
  import { mdiCheckCircle, mdiCircleOutline } from '@mdi/js';
  import type { Snippet } from 'svelte';
  import { locale } from 'svelte-i18n';

  type Props = {
    thumbnail: Snippet<
      [
        {
          asset: TimelineAsset;
          position: CommonPosition;
          timelineDay: TimelineDay;
          groupIndex: number;
        },
      ]
    >;
    customThumbnailLayout?: Snippet<[TimelineAsset]>;
    singleSelect: boolean;
    assetInteraction: AssetMultiSelectManager;
    timelineMonth: TimelineMonth;
    manager: VirtualScrollManager;
    onTimelineDaySelect: (timelineDay: TimelineDay, assets: TimelineAsset[]) => void;
  };
  let {
    thumbnail: thumbnailWithGroup,
    customThumbnailLayout,
    singleSelect,
    assetInteraction,
    timelineMonth,
    manager,
    onTimelineDaySelect,
  }: Props = $props();

  let { isUploading } = uploadAssetsStore;
  let hoveredTimelineDay = $state<string | null>(null);

  const transitionDuration = $derived(timelineMonth.timelineManager.suspendTransitions && !$isUploading ? 0 : 150);

  const getTimelineDayFullDate = (timelineDay: TimelineDay): string => {
    const { month, year } = timelineDay.timelineMonth.yearMonth;
    const date = fromTimelinePlainDate({
      year,
      month,
      day: timelineDay.day,
    });
    return getDateLocaleString(date);
  };
  // n5: the day as the design writes it, the date and the weekday apart
  const dayTitle = (timelineDay: TimelineDay): [string, string] => {
    const { month, year } = timelineDay.timelineMonth.yearMonth;
    const date = fromTimelinePlainDate({ year, month, day: timelineDay.day });
    const opts = { locale: $locale ?? undefined };
    return [
      date.toLocaleString({ year: 'numeric', month: 'long', day: 'numeric' }, opts),
      date.toLocaleString({ weekday: 'long' }, opts),
    ];
  };
</script>

<!-- n5: the month level of the new photos page: the month's title above its grid, no day titles -->
{#if timelineMonth.timelineManager.monthGrid}
  <div class="n5-month-title" style:height={MONTH_HEAD + 'px'} data-testid="month-title" data-n5-chrome="title">
    <b>{timelineMonth.title}</b><span>
      {$n5t('n5_wb_day_items', { count: timelineMonth.assetsCount.toLocaleString($locale ?? undefined) })}
    </span>
  </div>
{/if}
{#each filterIsInOrNearViewport(timelineMonth.timelineDays) as timelineDay, groupIndex (timelineDay.day)}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <section
    class={[
      { 'transition-all': !timelineMonth.timelineManager.suspendTransitions },
      { 'n5-month-day': timelineMonth.timelineManager.monthGrid },
    ]}
    style:transition-delay={timelineMonth.timelineManager.suspendTransitions ? undefined : `${transitionDuration}ms`}
    data-testid="timeline-day"
    style:position="absolute"
    style:inset-inline-start={timelineDay.start + 'px'}
    style:top={timelineDay.top + 'px'}
    onmouseenter={() => (hoveredTimelineDay = timelineDay.groupTitle)}
    onmouseleave={() => (hoveredTimelineDay = null)}
  >
    <!-- Day title (n5: none at the month level; data-n5-chrome: text the new photos page carries through a change of level) -->
    {#if !timelineMonth.timelineManager.monthGrid}
      {const days = timelineMonth.timelineDays}
      <div
        data-n5-chrome="title"
        class={[
          'flex h-6 place-items-center pt-7 pb-5 text-xs font-medium text-immich-fg max-md:pt-5 max-md:pb-3 md:text-sm dark:text-immich-dark-fg',
          {
            'n5-day-row-start': timelineDay.col === 0,
            'n5-day-row-end': days[days.indexOf(timelineDay) + 1]?.row !== timelineDay.row,
          },
        ]}
        style:width={timelineDay.width + 'px'}
      >
        {#if !singleSelect}
          {const isTimelineDaySelected = $derived(assetInteraction.selectedGroup.has(timelineDay.groupTitle))}
          <div
            class="w-0 overflow-hidden transition-all duration-200 ease-out hover:cursor-pointer"
            class:w-8={hoveredTimelineDay === timelineDay.groupTitle || isTimelineDaySelected}
            data-testid="select-day"
            onclick={() => onTimelineDaySelect(timelineDay, assetsSnapshot(timelineDay.getAssets()))}
            onkeydown={() => onTimelineDaySelect(timelineDay, assetsSnapshot(timelineDay.getAssets()))}
          >
            {#if isTimelineDaySelected}
              <Icon icon={mdiCheckCircle} size="24" class="text-primary" />
            {:else}
              <Icon icon={mdiCircleOutline} size="24" class="text-light-500" />
            {/if}
          </div>
        {/if}

        <!-- n5: «2024年12月11日 星期三», the weekday a shade lighter -->
        {const [dayDate, dayWeekday] = dayTitle(timelineDay)}
        <span class="shrink-0 truncate" title={getTimelineDayFullDate(timelineDay)} data-n5-day-title>
          {dayDate}<span class="ms-1.5 font-normal text-n5-muted">{dayWeekday}</span>
        </span>
        <!-- n5: where the day was and how many there are -->
        <DayMeta assets={timelineDay.getAssets()} />
      </div>
    {/if}

    <AssetLayout
      {manager}
      viewerAssets={timelineDay.activeViewerAssets}
      height={timelineDay.height}
      width={timelineDay.width}
      {customThumbnailLayout}
    >
      {#snippet thumbnail({ asset, position })}
        {@render thumbnailWithGroup({ asset, position, timelineDay, groupIndex })}
      {/snippet}
    </AssetLayout>
  </section>
{/each}

<style>
  section {
    contain: layout paint style;
  }
  /* n5: at the month level a day can start half way along a row, so the next day's box lies over the end of this
     one's last row: only the photos take taps (else a tap there landed on the box) */
  .n5-month-day {
    pointer-events: none;
  }
  .n5-month-day :global([data-asset-id]) {
    pointer-events: auto;
  }
  .n5-month-title {
    position: absolute;
    inset-inline: 0;
    top: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    padding-inline: 14px;
    white-space: nowrap;
  }
  /* n5: the photos to a phone's edges (UserPageLayout's bleed): their titles kept off them, in line with the
     page's own (LibraryFilterView), a day's where it starts or ends a row */
  @media (width < 768px) {
    :global([data-n5-bleed]) .n5-month-title {
      padding-inline: 16px;
    }
    :global([data-n5-bleed]) .n5-day-row-start {
      padding-inline-start: 16px;
    }
    :global([data-n5-bleed]) .n5-day-row-end {
      padding-inline-end: 16px;
    }
  }
  .n5-month-title b {
    font-size: 17px;
    font-weight: 700;
  }
  .n5-month-title span {
    font-size: 13px;
    color: var(--n5-muted);
    font-variant-numeric: tabular-nums;
  }
</style>
