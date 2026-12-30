import type { CommonJustifiedLayout } from '#lib/utils/layout-utils.ts';

// n5: the phone's timeline in the workbench look: three equal squares a row, 3px apart, whatever the
// shape of the photos. A day takes the whole width, so every day starts a row of its own under its title
export const SQUARE_COLUMNS = 3;
export const SQUARE_GAP = 3;
// upstream's md breakpoint (its maxMd media query): below it, a phone
const PHONE_MAX_WIDTH = 767;

// for grids sized by their own width (search results, the photos page filter): squares on a phone
export const squareGridFor = (width: number) => width < PHONE_MAX_WIDTH;

// n5 (an album's, a person's, a tag's photos in squares of about 167px): given a
// square's size, as many columns as fit it, four at least; without, the phone's three
export const squareColumns = (rowWidth: number, square?: number) =>
  square ? Math.max(SQUARE_COLUMNS + 1, Math.round(rowWidth / square)) : SQUARE_COLUMNS;

export const squareGridLayout = (count: number, rowWidth: number, square?: number): CommonJustifiedLayout => {
  const columns = squareColumns(rowWidth, square);
  const size = Math.max(0, (rowWidth - SQUARE_GAP * (columns - 1)) / columns);
  const rows = Math.ceil(count / columns);
  const top = (index: number) => Math.floor(index / columns) * (size + SQUARE_GAP);
  const left = (index: number) => (index % columns) * (size + SQUARE_GAP);

  return {
    containerWidth: rowWidth,
    containerHeight: rows === 0 ? 0 : rows * size + (rows - 1) * SQUARE_GAP,
    getTop: top,
    getLeft: left,
    getWidth: () => size,
    getHeight: () => size,
    getPosition: (index) => ({ top: top(index), left: left(index), width: size, height: size }),
  };
};

// n5: the month level of the new photos page: a whole month in five columns, 2px apart, under a month title. The days
// do not break the rows (a day goes on where the one before stopped); each day keeps its own block, measured from the
// row it starts in, so the timeline's day sections, selection and viewer keep working unchanged.
export const MONTH_COLUMNS = 5;
export const MONTH_GAP = 2;
// n5: wider, as many squares of about 130px as fit, six at least
const DESK_SQUARE = 130;
export const monthColumns = (rowWidth: number) =>
  rowWidth < PHONE_MAX_WIDTH ? MONTH_COLUMNS : Math.max(MONTH_COLUMNS + 1, Math.round(rowWidth / DESK_SQUARE));
// the month title above the grid, and the room after the last row before the next month
export const MONTH_HEAD = 44;
export const MONTH_GAP_AFTER = 14;

type Cell = { top: number; left: number; width: number; height: number };
export type MonthGrid = { size: number; height: number; days: { top: number; height: number; positions: Cell[] }[] };

const monthSquare = (rowWidth: number) => {
  const columns = monthColumns(rowWidth);
  return Math.max(0, (rowWidth - MONTH_GAP * (columns - 1)) / columns);
};

export const monthGridLayout = (dayCounts: number[], rowWidth: number) => {
  const columns = monthColumns(rowWidth);
  const size = monthSquare(rowWidth);
  const step = size + MONTH_GAP;
  let index = 0;
  const days = dayCounts.map((count) => {
    const first = index;
    const firstRow = Math.floor(first / columns);
    const getPosition = (i: number) => {
      const cell = first + i;
      return {
        top: (Math.floor(cell / columns) - firstRow) * step,
        left: (cell % columns) * step,
        width: size,
        height: size,
      };
    };
    const rows = count === 0 ? 0 : Math.floor((index + count - 1) / columns) - firstRow + 1;
    index += count;
    return { top: MONTH_HEAD + firstRow * step, height: rows === 0 ? 0 : rows * step - MONTH_GAP, getPosition };
  });
  return { size, height: monthGridHeight(index, rowWidth), days };
};

export const monthGrid = (dayCounts: number[], rowWidth: number): MonthGrid => {
  const grid = monthGridLayout(dayCounts, rowWidth);
  const days = grid.days.map(({ top, height, getPosition }, d) => ({
    top,
    height,
    positions: Array.from({ length: dayCounts[d] }, (_, i) => getPosition(i)),
  }));
  return { ...grid, days };
};

export const monthGridHeight = (count: number, rowWidth: number) => {
  if (count === 0) {
    return 0;
  }
  const rows = Math.ceil(count / monthColumns(rowWidth));
  return MONTH_HEAD + rows * (monthSquare(rowWidth) + MONTH_GAP) - MONTH_GAP + MONTH_GAP_AFTER;
};
