<script lang="ts">
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
  import type { TimelineManager } from '#lib/managers/timeline-manager/timeline-manager.svelte.ts';
  import { desktopKey } from '#lib/n5/shell/desktop-key.ts';
  import { selectAllAssets } from '#lib/utils/asset-utils.ts';
  import { untrack } from 'svelte';
  import { locale } from 'svelte-i18n';
  import { isFiltered } from '../footage/footage-filter.ts';
  import { n5t } from '../i18n.ts';
  import type { LensLevel } from '../lens/geometry.ts';
  import { lensBar } from '../lens/lens-bar.svelte.ts';
  import { currentFilter, showFilter } from './lens-filter.svelte.ts';

  // n5: the time axis under the photos (its d-time): a bar a month, as tall as the
  // month has photos, the years under them, a box round what the photos show. Over it: the month and how many. A click
  // goes to that month; the box dragged takes the photos along; dragged elsewhere, a span of months is brushed: the
  // photos page shows only it (the filter's months), «select this» selects all of it, «clear range» resets only the month filter.
  interface Props {
    timelineManager: TimelineManager | undefined;
    level: LensLevel;
    topYear?: { year: number; count: number };
  }
  let { timelineManager, level, topYear }: Props = $props();

  let width = $state(0);
  let bars = $state<HTMLElement>();

  // the whole library, even while a span is brushed (the bars are of everything; the span lights)
  let all = $state<{ first: number; last: number; counts: number[] }>();
  const filter = $derived(currentFilter());
  $effect(() => {
    const months = (timelineManager?.months ?? []).filter(({ yearMonth }) => yearMonth.year >= 1900);
    // filtered (a span, a year, a camera…): the axis stays the whole library's, as it was before (read without
    // following it: this effect sets it)
    if (months.length === 0 || (untrack(() => all) && isFiltered(filter))) {
      return;
    }
    const first = months.at(-1)!.yearMonth.year;
    const last = months[0].yearMonth.year;
    const counts = Array.from({ length: (last - first + 1) * 12 }, () => 0);
    for (const month of months) {
      counts[(month.yearMonth.year - first) * 12 + month.yearMonth.month - 1] += month.assetsCount;
    }
    all = { first, last, counts };
  });
  const total = $derived(all?.counts.length ?? 0);
  const max = $derived(Math.max(1, ...(all?.counts ?? [])));
  const step = $derived(total > 0 ? width / total : 0);
  const indexOf = (year: number, month: number) => (all ? (year - all.first) * 12 + month - 1 : 0);
  const yearMonthOf = (index: number) => ({
    year: (all?.first ?? 0) + Math.floor(index / 12),
    month: (index % 12) + 1,
  });
  const key = (index: number) => {
    const { year, month } = yearMonthOf(index);
    return `${year}-${String(month).padStart(2, '0')}`;
  };
  const name = (index: number) => {
    const { year, month } = yearMonthOf(index);
    return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString($locale ?? undefined, {
      year: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
  };

  // An empty result or a filtered URL opened directly may have no bars.
  // The URL still owns the range and must always offer a way out.
  const hasRange = $derived(filter.month.length > 0);
  const brushed = $derived.by(() => {
    if (!all || !hasRange) {
      return;
    }
    const indexes = filter.month.map((value) => indexOf(Number(value.slice(0, 4)), Number(value.slice(5, 7))));
    return { from: Math.min(...indexes), to: Math.max(...indexes) };
  });
  // Count the filtered timeline, not the unfiltered background histogram.
  const brushedCount = $derived.by(() => {
    let sum = 0;
    if (brushed) {
      for (const month of timelineManager?.months ?? []) {
        const index = indexOf(month.yearMonth.year, month.yearMonth.month);
        if (index >= brushed.from && index <= brushed.to) {
          sum += month.assetsCount;
        }
      }
    }
    return sum;
  });

  // the months the photos show
  const view = $derived.by(() => {
    if (!all) {
      return;
    }
    if (level === 'rings') {
      return brushed ?? { from: 0, to: total - 1 };
    }
    if (level === 'year') {
      return topYear ? { from: indexOf(topYear.year, 1), to: indexOf(topYear.year, 12) } : undefined;
    }
    const shown = (timelineManager?.months ?? []).filter((month) => month.isInViewport && month.yearMonth.year >= 1900);
    if (shown.length === 0) {
      return;
    }
    return {
      from: indexOf(shown.at(-1)!.yearMonth.year, shown.at(-1)!.yearMonth.month),
      to: indexOf(shown[0].yearMonth.year, shown[0].yearMonth.month),
    };
  });

  const indexAt = (clientX: number) => {
    const rect = bars!.getBoundingClientRect();
    return Math.max(0, Math.min(total - 1, Math.floor((clientX - rect.left) / step)));
  };

  // to a month: the nearest one with photos
  const goTo = async (index: number) => {
    if (!timelineManager) {
      return;
    }
    let target: (typeof timelineManager.months)[number] | undefined;
    let nearest = Infinity;
    for (const candidate of timelineManager.months) {
      const distance = Math.abs(indexOf(candidate.yearMonth.year, candidate.yearMonth.month) - index);
      if (!(distance < nearest)) {
        continue;
      }

      nearest = distance;
      target = candidate;
    }
    if (!target) {
      return;
    }
    if ((level === 'year' || level === 'rings') && lensBar.goTo) {
      await lensBar.goTo('month');
    }
    timelineManager.scrollTo(target.top * timelineManager.maxScrollPercent);
  };

  let hover = $state<number>();
  let drag = $state<{ mode: 'brush' | 'scrub'; start: number; end: number; x: number; moved: boolean }>();
  let frame = 0;

  const onPointerDown = (event: PointerEvent) => {
    if (!all || step === 0 || event.button !== 0) {
      return;
    }
    const index = indexAt(event.clientX);
    const inView = !!view && level !== 'rings' && index >= view.from - 1 && index <= view.to + 1;
    drag = { mode: inView ? 'scrub' : 'brush', start: index, end: index, x: event.clientX, moved: false };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!all || step === 0) {
      return;
    }
    const index = indexAt(event.clientX);
    hover = index;
    if (!drag) {
      return;
    }
    drag.end = index;
    drag.moved ||= Math.abs(event.clientX - drag.x) > 4;
    if (drag.mode === 'scrub' && drag.moved) {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => void goTo(index));
    }
  };
  const onPointerUp = () => {
    const done = drag;
    drag = undefined;
    if (!done) {
      return;
    }
    if (!done.moved) {
      void goTo(done.end);
      return;
    }
    if (done.mode === 'brush') {
      const [from, to] = [Math.min(done.start, done.end), Math.max(done.start, done.end)];
      showFilter({ ...currentFilter(), month: Array.from({ length: to - from + 1 }, (_, i) => key(from + i)) });
    }
  };

  const brushBox = $derived(
    drag?.mode === 'brush' && drag.moved
      ? { from: Math.min(drag.start, drag.end), to: Math.max(drag.start, drag.end) }
      : brushed,
  );

  const clearBrush = () => showFilter({ ...currentFilter(), month: [] });

  // TimelineKeyboardActions consumes Escape on document even without selected
  // photos. Check the active layer before it handles the same key.
  const onEscape = (event: KeyboardEvent) => {
    if (
      event.key !== 'Escape' ||
      // Older browsers without repeat treat a held Escape like an ordinary press.
      ('repeat' in event && event.repeat) ||
      (!hasRange && !drag) ||
      !desktopKey(event) ||
      assetViewerManager.isViewing ||
      assetMultiSelectManager.selectionActive ||
      (event.target instanceof Element &&
        event.target.closest('input, textarea, select, [contenteditable], [role="textbox"]')) ||
      [
        ...document.querySelectorAll(
          '[role="menu"], [data-n5-desk-filters], [data-n5-appearance-menu], [data-n5-ins-pin][aria-pressed="true"], [data-n5-rings].hot, .desk-ruler.held',
        ),
      ].some((layer) => layer.getClientRects().length > 0 && getComputedStyle(layer).visibility === 'visible')
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (drag) {
      cancelAnimationFrame(frame);
      drag = undefined;
      hover = undefined;
    } else {
      clearBrush();
    }
  };
  const selectSpan = () => {
    if (timelineManager) {
      void selectAllAssets(timelineManager, assetMultiSelectManager);
    }
  };

  const number = (value: number) => value.toLocaleString($locale ?? undefined);
  const range = (from: number, to: number) => (from === to ? name(from) : `${name(from)} – ${name(to)}`);
</script>

<svelte:window onkeydowncapture={onEscape} />

<section class="n5-time" data-n5-time aria-label={$n5t('n5_time_label')}>
  <div class="hd">
    <b>{$n5t('n5_time_label')}</b>
    {#if hasRange}
      {#if brushed}
        <span class="span" data-n5-time-brushed>
          {range(brushed.from, brushed.to)} · {$n5t('n5_wb_day_items', { count: number(brushedCount) })}
        </span>
      {/if}
      {#if brushedCount > 0}
        <button type="button" class="act" onclick={selectSpan} data-n5-time-select>{$n5t('n5_time_select')}</button>
      {/if}
      <button
        type="button"
        class="act clear"
        onclick={clearBrush}
        title="{$n5t('n5_time_clear')} (Esc)"
        data-n5-time-clear
      >
        {$n5t('n5_time_clear')}
      </button>
    {:else if view}
      <span data-n5-time-range>{range(view.from, view.to)}</span>
    {/if}
  </div>
  <div
    class="bars"
    class:scrubbing={drag?.mode === 'scrub'}
    bind:this={bars}
    bind:clientWidth={width}
    role="slider"
    tabindex="-1"
    aria-label={$n5t('n5_time_label')}
    aria-valuemin={0}
    aria-valuemax={Math.max(0, total - 1)}
    aria-valuenow={view?.from ?? 0}
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointercancel={() => (drag = undefined)}
    onpointerleave={() => (hover = undefined)}
    data-n5-time-bars
  >
    {#if all && step > 0}
      {#each { length: all.last - all.first + 1 } as _, y (y)}
        <span class="yl" style:left="{y * 12 * step}px">{all.first + y}</span>
      {/each}
      {#each all.counts as count, index (index)}
        {#if count > 0}
          <i
            class="b"
            class:hit={brushBox && index >= brushBox.from && index <= brushBox.to}
            class:dim={brushBox && (index < brushBox.from || index > brushBox.to)}
            style:left="{index * step + Math.min(1.5, step * 0.2)}px"
            style:width="{Math.max(1, step - Math.min(3, step * 0.4))}px"
            style:height="{3 + (count / max) * 34}px"
          ></i>
        {/if}
      {/each}
      {#if brushBox}
        <div
          class="brush"
          style:left="{brushBox.from * step}px"
          style:width="{(brushBox.to - brushBox.from + 1) * step}px"
          data-n5-time-brush
        ></div>
      {/if}
      {#if view}
        <div
          class="view"
          data-n5-time-view
          style:left="{view.from * step}px"
          style:width="{Math.max(4, (view.to - view.from + 1) * step)}px"
        ></div>
      {/if}
      {#if hover !== undefined && !drag}
        <div class="tip" style:left="{Math.min(width - 120, Math.max(0, hover * step - 40))}px" data-n5-time-tip>
          <b>{name(hover)}</b>
          {$n5t('n5_wb_day_items', { count: number(all.counts[hover] ?? 0) })}
        </div>
      {/if}
    {/if}
  </div>
</section>

<style>
  .n5-time {
    position: relative;
    flex: none;
    container-type: inline-size;
    height: 122px;
    padding: 8px 16px 0;
    border-top: 0.5px solid var(--n5-line);
    user-select: none;
  }
  .hd {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 26px;
    white-space: nowrap;
    font-size: 11.5px;
    color: var(--n5-muted);
  }
  .hd b {
    font-weight: 650;
    color: var(--n5-fg);
  }
  .hd span {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .span {
    flex: 1;
    text-align: end;
    color: var(--n5-fg);
    font-variant-numeric: tabular-nums;
  }
  .act {
    flex: none;
    height: 26px;
    padding: 0 8px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--n5-fg) 7%, transparent);
    color: var(--n5-fg);
  }
  .act:hover {
    background: color-mix(in srgb, var(--n5-fg) 12%, transparent);
  }
  .clear {
    margin-inline-start: auto;
    background: var(--n5-accent-bg);
    color: var(--n5-nav-active);
    font-weight: 600;
  }
  .clear:hover,
  .clear:focus-visible {
    background: rgb(var(--n5-accent-rgb) / 0.24);
    box-shadow: inset 0 0 0 1px var(--n5-accent-line);
  }
  @container (width < 320px) {
    .hd:has(.clear) b {
      display: none;
    }
    .act:not(.clear) {
      flex-shrink: 1;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
  .bars {
    position: relative;
    height: 70px;
    margin-top: 4px;
    cursor: crosshair;
    touch-action: none;
    outline: none;
  }
  .bars.scrubbing {
    cursor: grabbing;
  }
  .b {
    position: absolute;
    bottom: 24px;
    border-radius: 1px 1px 0 0;
    background: color-mix(in srgb, var(--n5-fg) 32%, transparent);
    pointer-events: none;
  }
  .b.hit {
    background: var(--n5-fg);
  }
  .b.dim {
    opacity: 0.35;
  }
  .yl {
    position: absolute;
    bottom: 0;
    display: flex;
    align-items: flex-end;
    height: 50px;
    padding-left: 3px;
    border-left: 0.5px solid var(--n5-line);
    font-size: 10.5px;
    color: var(--n5-faint);
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }
  .view {
    position: absolute;
    bottom: 24px;
    height: 42px;
    border: 1px solid color-mix(in srgb, var(--n5-fg) 50%, transparent);
    border-radius: 3px;
    cursor: grab;
  }
  .brush {
    position: absolute;
    bottom: 22px;
    height: 46px;
    border: 1px solid var(--n5-accent);
    border-radius: 3px;
    background: var(--n5-accent-bg);
    pointer-events: none;
  }
  .tip {
    position: absolute;
    bottom: calc(100% + 34px);
    padding: 3px 8px;
    border-radius: 6px;
    background: var(--n5-surface);
    box-shadow: 0 2px 8px rgb(0 0 0 / 0.18);
    font-size: 11.5px;
    white-space: nowrap;
    color: var(--n5-muted);
    pointer-events: none;
    font-variant-numeric: tabular-nums;
  }
  .tip b {
    color: var(--n5-fg);
    font-weight: 650;
  }
</style>
