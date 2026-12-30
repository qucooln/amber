<script lang="ts">
  import DeskRuler from '#lib/n5/desk/DeskRuler.svelte';
  import { amberOptions } from '#lib/n5/desk/amber-options.svelte.ts';
  import { lensBar } from '#lib/n5/lens/lens-bar.svelte.ts';
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { AssetMediaSize } from '@immich/sdk';
  import { locale } from 'svelte-i18n';
  import { n5t } from '../i18n.ts';
  import { itemAt } from '../library/photos-place.ts';
  import YearRuler from './YearRuler.svelte';
  import { averageColor } from './color.ts';
  import { rememberYearThumb } from './thumbs.ts';
  import { NO_INSET, YEAR_GAP, YEAR_LANES, yearLayout, type LensInset, type LensYear } from './year-layout.ts';

  // n5: the year level of the new photos page (year-layout.ts): a year a band of squares, its title above, its months
  // under it. A tap on a photo zooms into it at the month level.
  interface Props {
    years: LensYear[];
    width: number;
    onPick: (id: string) => void;
    // a tap is coming: the level below can get that photo's month ready
    onPrepare?: (id: string) => void;
    grid?: HTMLElement;
    // room kept clear at the top and the bottom (the page's floating title, the tab bar)
    inset?: LensInset;
    // the year under the top's lower edge (the photos page's title says it), told as it changes
    onTopYear?: (year: { year: number; count: number } | undefined) => void;
  }

  let { years, width, onPick, onPrepare, grid = $bindable(), inset = NO_INSET, onTopYear }: Props = $props();

  const layout = $derived(yearLayout(years, width, inset));
  const yearName = $derived(new Intl.DateTimeFormat($locale ?? undefined, { year: 'numeric', timeZone: 'UTC' }));
  const monthName = $derived(new Intl.DateTimeFormat($locale ?? undefined, { month: 'short', timeZone: 'UTC' }));
  let height = $state(0);
  let scroll = $state(0);
  let topYear: { year: number; count: number } | undefined;
  const reportTopYear = () => {
    if (!grid) {
      return;
    }
    scroll = grid.scrollTop;
    const band = itemAt(layout.bands, scroll + inset.top, (b) => b.head);
    const next = band && { year: band.year, count: band.count };
    if (next?.year !== topYear?.year || next?.count !== topYear?.count) {
      topYear = next;
      onTopYear?.(next);
    }
  };
  $effect(() => {
    void layout;
    reportTopYear();
  });
  const bandHeight = $derived(YEAR_LANES * (layout.size + YEAR_GAP) - YEAR_GAP);
  // a label every third month, unless it would run into the one before (the months bunch up where few photos are)
  const labelled = (ticks: { month: number; x: number }[]) => {
    const shown: number[] = [];
    let last = -Infinity;
    for (const tick of ticks) {
      if (tick.month % 3 !== 0 || tick.x - last < 28) {
        continue;
      }

      shown.push(tick.month);
      last = tick.x;
    }
    return shown;
  };
</script>

<div
  class="n5-year-grid scrollbar-hidden"
  bind:this={grid}
  bind:clientHeight={height}
  onscroll={reportTopYear}
  data-n5-year-grid
>
  <div class="relative" style:height={layout.height + 60 + 'px'}>
    {#each layout.bands as band, b (band.year)}
      <div class="n5-year-title" style:top={band.head + 'px'} data-n5-chrome="title">
        <b>{yearName.format(new Date(Date.UTC(band.year, 6, 1)))}</b>
        <span>{$n5t('n5_wb_day_items', { count: band.count.toLocaleString($locale ?? undefined) })}</span>
      </div>
      {const near = $derived(band.bottom >= scroll - bandHeight && band.head <= scroll + height + bandHeight)}
      {#each near ? years[b].reps : [] as rep, q (rep.id)}
        {const rect = $derived(band.rects[q])}
        <button
          type="button"
          class="n5-year-photo"
          style:left={rect.x + 'px'}
          style:top={rect.y + 'px'}
          style:width={rect.w + 'px'}
          style:height={rect.h + 'px'}
          style:background-color={averageColor(rep.thumbhash)}
          data-lens-id={rep.id}
          onpointerdown={() => onPrepare?.(rep.id)}
          onclick={() => onPick(rep.id)}
        >
          <img
            src={getAssetMediaUrl({ id: rep.id, size: AssetMediaSize.Thumbnail, cacheKey: rep.thumbhash })}
            alt=""
            draggable="false"
            loading="lazy"
            decoding="async"
            onload={(event) => rememberYearThumb(rep.id, rep.thumbhash, event.currentTarget as HTMLImageElement)}
          />
        </button>
      {/each}
      {const labels = $derived(labelled(band.ticks))}
      <div class="n5-year-ticks" style:top={band.top + bandHeight + 4 + 'px'} data-n5-chrome="title">
        {#each band.ticks as tick (tick.month)}
          <i style:left={tick.x + 'px'}></i>
          {#if labels.includes(tick.month)}
            <span style:left={tick.x + 'px'}>{monthName.format(new Date(Date.UTC(band.year, tick.month, 1)))}</span>
          {/if}
        {/each}
      </div>
    {/each}
  </div>
</div>
{#if mediaQueryManager.maxMd}
  <YearRuler {grid} bands={layout.bands} {inset} />
{:else if amberOptions.ruler && lensBar.level === 'year'}
  <DeskRuler {grid} years={layout.bands} />
{/if}

<style>
  .n5-year-grid {
    position: absolute;
    inset: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .n5-year-title {
    position: absolute;
    left: 16px;
    display: flex;
    align-items: baseline;
    gap: 8px;
    height: 34px;
    padding-top: 6px;
    white-space: nowrap;
  }
  .n5-year-title b {
    font-size: 17px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .n5-year-title span {
    font-size: 13px;
    color: var(--n5-muted);
    font-variant-numeric: tabular-nums;
  }
  .n5-year-photo {
    position: absolute;
    overflow: hidden;
    padding: 0;
  }
  .n5-year-photo img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .n5-year-ticks {
    position: absolute;
    left: 0;
    right: 0;
    height: 16px;
  }
  .n5-year-ticks i {
    position: absolute;
    top: 0;
    width: 1px;
    height: 4px;
    background: var(--n5-faint);
  }
  .n5-year-ticks span {
    position: absolute;
    top: 3px;
    padding-left: 3px;
    font-size: 10px;
    color: var(--n5-muted);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
</style>
