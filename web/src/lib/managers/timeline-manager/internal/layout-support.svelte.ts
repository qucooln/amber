import { monthGrid, monthGridHeight } from '#lib/n5/workbench/square-grid.ts';
import type { TimelineDay } from '../timeline-day.svelte.ts';
import type { TimelineManager } from '../timeline-manager.svelte.ts';
import type { TimelineMonth } from '../timeline-month.svelte';
import type { UpdateGeometryOptions } from '../types';

export function updateGeometry(timelineManager: TimelineManager, month: TimelineMonth, options: UpdateGeometryOptions) {
  const { invalidateHeight, noDefer = false } = options;
  if (invalidateHeight) {
    month.isHeightActual = false;
  }
  if (!month.isLoaded) {
    const viewportWidth = timelineManager.viewportWidth;
    // n5 (immich#33061, from the unmerged immich#30855): a hidden timeline has no width, and dividing by it made
    // the estimated height infinite. That propagated as an infinite top to every following month, the browser
    // dropped the invalid transform and the empty months piled up over the grid, swallowing every click.
    // updateViewportGeometry recomputes the heights once the viewport is back.
    if (!month.isHeightActual && viewportWidth > 0 && timelineManager.monthGrid) {
      // n5: the month level: as tall as its rows of five
      month.height = monthGridHeight(month.assetsCount, viewportWidth);
      return;
    }
    if (!month.isHeightActual && viewportWidth > 0) {
      const unwrappedWidth = (3 / 2) * month.assetsCount * timelineManager.rowHeight * (7 / 10);
      const rows = Math.ceil(unwrappedWidth / viewportWidth);
      const height = timelineManager.headerHeight + Math.max(1, rows) * timelineManager.rowHeight;
      month.height = height;
    }
    return;
  }
  layoutTimelineMonth(timelineManager, month, noDefer);
}

export function layoutTimelineMonth(timelineManager: TimelineManager, month: TimelineMonth, noDefer: boolean = false) {
  if (timelineManager.monthGrid) {
    // n5: the month level of the new photos page: the whole month in five columns, the days going on one after the other
    const width = timelineManager.viewportWidth;
    const grid = monthGrid(
      month.timelineDays.map((timelineDay) => timelineDay.viewerAssets.length),
      width,
    );
    for (const [index, timelineDay] of month.timelineDays.entries()) {
      const day = grid.days[index];
      timelineDay.row = index;
      timelineDay.col = 0;
      timelineDay.start = 0;
      timelineDay.top = day.top;
      timelineDay.layoutCells(day.positions, width, day.height);
    }
    month.height = grid.height;
    month.isHeightActual = true;
    return;
  }
  const options = timelineManager.justifiedLayoutOptions;
  for (const timelineDay of month.timelineDays) {
    timelineDay.layout(options, noDefer);
  }
  month.height = positionDays(
    month.timelineDays,
    timelineManager.viewportWidth,
    timelineManager.gap,
    timelineManager.headerHeight,
  );
  month.isHeightActual = true;
}

export function positionDays(
  days: Pick<TimelineDay, 'width' | 'height' | 'row' | 'col' | 'start' | 'top'>[],
  width: number,
  gap: number,
  headerHeight: number,
) {
  let cumulativeHeight = 0;
  let cumulativeWidth = 0;
  let currentRowHeight = 0;

  let timelineDayRow = 0;
  let timelineDayCol = 0;

  for (const timelineDay of days) {
    // Calculate space needed for this item (including gap if not first in row)
    const spaceNeeded = timelineDay.width + (timelineDayCol > 0 ? gap : 0);
    const fitsInCurrentRow = cumulativeWidth + spaceNeeded <= width;

    if (fitsInCurrentRow) {
      timelineDay.row = timelineDayRow;
      timelineDay.col = timelineDayCol++;
      timelineDay.start = cumulativeWidth;
      timelineDay.top = cumulativeHeight;
    } else {
      // Move to next row
      cumulativeHeight += currentRowHeight;
      cumulativeWidth = 0;
      timelineDayRow++;
      timelineDayCol = 0;

      // Position at start of new row
      timelineDay.row = timelineDayRow;
      timelineDay.col = timelineDayCol;
      timelineDay.start = 0;
      timelineDay.top = cumulativeHeight;

      timelineDayCol++;
    }
    cumulativeWidth += timelineDay.width + gap;
    currentRowHeight = timelineDay.height + headerHeight;
  }

  // Add the height of the final row
  cumulativeHeight += currentRowHeight;

  return cumulativeHeight;
}
