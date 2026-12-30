import { monthGridHeight, monthGridLayout, squareGridLayout } from '#lib/n5/workbench/square-grid.ts';
import type { CommonPosition } from '#lib/utils/layout-utils.ts';

// n5: the new photos page: where the same photos sit at each level, so a pinch can carry each one from its place at
// one level to its place at the other. The layouts are the timeline's own (the phone's squares a day at "all", the
// month grid at "month"), computed here for a run of months without touching the timeline.
export type LensLevel = 'rings' | 'year' | 'month' | 'all';
export type Rect = { x: number; y: number; w: number; h: number };

type Day = { top: number; getPosition(index: number): CommonPosition };
type Month = { top: number; height: number; days: Day[] };

// months: for each month, how many photos each of its days has (in the timeline's order)
export const runLayout = (months: number[][], level: LensLevel, width: number, dayTitle: number) => {
  let top = 0;
  const laid: Month[] = months.map((dayCounts) => {
    const month = level === 'month' ? monthGridLayout(dayCounts, width) : allLevel(dayCounts, width, dayTitle);
    const placed = { ...month, top };
    top += month.height;
    return placed;
  });
  return {
    months: laid,
    height: top,
    // a photo's rectangle in the run (the first month's top is 0)
    rect(month: number, day: number, index: number): Rect {
      const m = laid[month];
      const d = m.days[day];
      const cell = d.getPosition(index);
      return { x: cell.left, y: m.top + d.top + cell.top, w: cell.width, h: cell.height };
    },
  };
};

// "all": a day a block (the phone's days each take the whole width), its title above its rows of three
const allLevel = (dayCounts: number[], width: number, dayTitle: number) => {
  let top = 0;
  const days = dayCounts.map((count) => {
    const grid = squareGridLayout(count, width);
    const getPosition = (i: number) => {
      const position = grid.getPosition(i);
      return { ...position, top: position.top + dayTitle };
    };
    const day = { top, getPosition };
    top += dayTitle + (count === 0 ? 0 : grid.containerHeight);
    return day;
  });
  return { height: top, days };
};

// a month as the timeline sees it: loaded (its days' counts known) or only counted
export type MonthShape = { loaded: boolean; count: number; days: number[] };

// the height the timeline gives a month at a level (layout-support.svelte.ts): laid out when loaded, else estimated
// from its count (rowHeight: the phone timeline's 100)
export const monthHeight = (month: MonthShape, level: LensLevel, width: number, dayTitle: number, rowHeight = 100) => {
  if (level === 'month') {
    return monthGridHeight(month.count, width);
  }
  if (month.loaded) {
    let height = 0;
    for (const count of month.days) {
      height += dayTitle + squareGridLayout(count, width).containerHeight;
    }
    return height;
  }
  const rows = Math.ceil(((3 / 2) * month.count * rowHeight * (7 / 10)) / width);
  return dayTitle + Math.max(1, rows) * rowHeight;
};

// how far to move a layout so that the point (u, v) of a rectangle sits at a point of the screen
export const alignTo = (rect: Rect, at: { u: number; v: number }, to: { x: number; y: number }) => ({
  dx: to.x - (rect.x + rect.w * at.u),
  dy: to.y - (rect.y + rect.h * at.v),
});

export const lerpRect = (a: Rect, b: Rect, t: number): Rect => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  w: a.w + (b.w - a.w) * t,
  h: a.h + (b.h - a.h) * t,
});

// the fingers' scale (now / at the start) → 0 at the level the pinch started from, 1 at the other one. grow: how big
// the photo under the fingers is at the level to come against now; the fingers spreading or closing by it go the whole
// way, logarithmically (a camera's zoom), so the middle of the change is at the square root.
export const pinchProgress = (scale: number, grow: number) =>
  // (+ 0: no -0 when the fingers have not moved)
  Math.log(scale) / Math.log(grow) + 0;
