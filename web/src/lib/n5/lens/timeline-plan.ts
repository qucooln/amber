import { positionDays } from '#lib/managers/timeline-manager/internal/layout-support.svelte.ts';
import type { TimelineManager } from '#lib/managers/timeline-manager/timeline-manager.svelte.ts';
import type { TimelineMonth } from '#lib/managers/timeline-manager/timeline-month.svelte.ts';
import type { TimelineAsset } from '#lib/managers/timeline-manager/types.ts';
import { getJustifiedLayoutFromAssets } from '#lib/utils/layout-utils.ts';
import { monthHeight, runLayout, type Rect } from './geometry.ts';

export type Found = { asset: TimelineAsset; a: Rect; month: number; day: number; index: number };
type Run = Pick<ReturnType<typeof runLayout>, 'height' | 'rect'>;

function firstInRange(count: number, before: (index: number) => boolean) {
  let lo = 0;
  let hi = count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (before(mid)) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function timelineNow(
  manager: TimelineManager,
  grid: Pick<HTMLElement, 'scrollTop'>,
  height: number,
  above = 1.5,
  below = 2.5,
) {
  const scroll = grid.scrollTop;
  const low = scroll - above * height;
  const high = scroll + below * height;
  const found: Found[] = [];
  for (const [m, month] of manager.months.entries()) {
    if (!month.isLoaded || month.top + month.height < low || month.top > high) continue;
    for (const [d, day] of month.timelineDays.entries()) {
      const top = month.top + manager.headerHeight + day.top;
      if (top + day.height < low || top > high) continue;
      const assets = day.viewerAssets;
      const first = firstInRange(assets.length, (i) => {
        const p = assets[i].position;
        return !!p && top + p.top + p.height < low;
      });
      for (let i = first; i < assets.length; i++) {
        const { asset, position } = assets[i];
        if (!position || !asset) continue;
        if (top + position.top > high) break;
        found.push({
          asset,
          a: { x: day.start + position.left, y: top + position.top - scroll, w: position.width, h: position.height },
          month: m,
          day: d,
          index: i,
        });
      }
    }
  }
  return found;
}

function justifiedRun(manager: TimelineManager, month: TimelineMonth, width: number, header: number): Run {
  if (
    !manager.monthGrid &&
    manager.headerHeight === header &&
    month.isHeightActual &&
    month.timelineDays.every((day) => !day.deferredLayout && day.viewerAssets[0]?.position)
  ) {
    return {
      height: month.height,
      rect(_, d, i) {
        const day = month.timelineDays[d];
        const p = day.viewerAssets[i].position!;
        return { x: day.start + p.left, y: day.top + header + p.top, w: p.width, h: p.height };
      },
    };
  }
  const options = { ...manager.justifiedLayoutOptions, rowWidth: Math.floor(width), squareGrid: false };
  const days = month.timelineDays.map((day) => {
    const grid = getJustifiedLayoutFromAssets(day.getAssets(), options);
    return {
      grid,
      width: grid.containerWidth,
      height: day.viewerAssets.length === 0 ? 0 : grid.containerHeight,
      row: 0,
      col: 0,
      start: 0,
      top: 0,
    };
  });
  const height = positionDays(days, width, manager.gap, header);
  return {
    height,
    rect(_, d, i) {
      const day = days[d];
      const p = day.grid.getPosition(i);
      return { x: day.start + p.left, y: day.top + header + p.top, w: p.width, h: p.height };
    },
  };
}

export function planTimeline(manager: TimelineManager, to: 'all' | 'month', width: number, desktop: boolean) {
  const months = manager.months;
  const rowWidth = manager.viewportWidth || width;
  const header = desktop ? 48 : 32;
  const justified = desktop && to === 'all';
  const runs: Run[] = [];
  const counts = (m: number) => months[m].timelineDays.map((day) => day.viewerAssets.length);
  const runOf = (m: number) =>
    (runs[m] ??= justified
      ? justifiedRun(manager, months[m], rowWidth, header)
      : runLayout([counts(m)], to, rowWidth, header));
  const tops: number[] = [];
  let end = manager.topSectionHeight;
  const heights = months.map((month, m) => {
    const loaded = month.isLoaded;
    const days = loaded && !desktop && to === 'all' ? counts(m) : [];
    const height =
      loaded && justified
        ? runOf(m).height
        : monthHeight({ loaded, count: month.assetsCount, days }, to, rowWidth, header, manager.rowHeight);
    tops.push(end);
    end += height;
    return height;
  });
  const timelineThen = (scroll: number, height: number) => {
    const found: { asset: TimelineAsset; b: Rect }[] = [];
    const low = scroll - 1.5 * height;
    const high = scroll + 2.5 * height;
    for (const [m, month] of months.entries()) {
      if (!month.isLoaded || tops[m] + heights[m] < low || tops[m] > high) continue;
      const run = runOf(m);
      for (const [d, day] of month.timelineDays.entries()) {
        const assets = day.viewerAssets;
        const first = firstInRange(assets.length, (i) => {
          const r = run.rect(0, d, i);
          return tops[m] + r.y + r.h < low;
        });
        for (let i = first; i < assets.length; i++) {
          const r = run.rect(0, d, i);
          if (tops[m] + r.y > high) break;
          found.push({ asset: assets[i].asset, b: { ...r, y: tops[m] + r.y - scroll } });
        }
      }
    }
    return found;
  };
  return { months, tops, heights, total: end + manager.bottomSectionHeight, runOf, timelineThen };
}
