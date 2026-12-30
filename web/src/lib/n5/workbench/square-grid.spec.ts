import { getJustifiedLayoutFromAssets } from '#lib/utils/layout-utils.ts';
import {
  MONTH_GAP_AFTER,
  MONTH_HEAD,
  monthGrid,
  monthGridHeight,
  squareColumns,
  squareGridFor,
  squareGridLayout,
} from './square-grid.ts';

describe('the square grid of the phone timeline', () => {
  it('puts three equal squares in a row, 3px apart, across the whole width', () => {
    const layout = squareGridLayout(7, 390);

    // (390 - 2 gaps of 3) / 3
    expect(layout.getPosition(0)).toEqual({ top: 0, left: 0, width: 128, height: 128 });
    expect(layout.getPosition(2)).toEqual({ top: 0, left: 262, width: 128, height: 128 });
    expect(layout.getPosition(4)).toEqual({ top: 131, left: 131, width: 128, height: 128 });
    expect(layout.getPosition(6)).toEqual({ top: 262, left: 0, width: 128, height: 128 });
    // a day takes the whole width (so the next day starts a row of its own), as tall as its rows
    expect(layout.containerWidth).toBe(390);
    expect(layout.containerHeight).toBe(3 * 128 + 2 * 3);
  });

  it('is for phone widths (below upstream md, 767px), as the timeline does it', () => {
    expect(squareGridFor(390)).toBe(true);
    expect(squareGridFor(766)).toBe(true);
    expect(squareGridFor(767)).toBe(false);
    expect(squareGridFor(1440)).toBe(false);
  });

  it('is empty without photos', () => {
    expect(squareGridLayout(0, 390).containerHeight).toBe(0);
  });

  it('is what the timeline lays out when asked for squares, whatever the shape of the photos', () => {
    const assets = [{ ratio: 3 / 2 }, { ratio: 9 / 16 }, { ratio: 1 }, { ratio: 16 / 9 }] as never[];
    const options = { rowHeight: 100, rowWidth: 390, spacing: 2, heightTolerance: 0.5 };

    const squares = getJustifiedLayoutFromAssets(assets, { ...options, squareGrid: true });
    expect([0, 1, 2, 3].map((i) => squares.getWidth(i))).toEqual([128, 128, 128, 128]);
    expect(squares.getTop(3)).toBe(131);

    // without it, upstream's justified rows keep the shapes
    const justified = getJustifiedLayoutFromAssets(assets, options);
    expect(justified.getWidth(0)).not.toBe(justified.getWidth(1));
  });
});

describe('the square grid of a computer (an album, a person, a tag)', () => {
  it('fits as many squares of about the given size as the width holds, four at least', () => {
    // 1100 / 167 = 6.6
    expect(squareColumns(1100, 167)).toBe(7);
    expect(squareColumns(1500, 167)).toBe(9);
    expect(squareColumns(500, 167)).toBe(4);
    // without a size, the phone's three
    expect(squareColumns(1100)).toBe(3);

    const layout = squareGridLayout(9, 1100, 167);
    // (1100 - 6 gaps of 3) / 7
    expect(layout.getWidth(0)).toBeCloseTo(154.57, 1);
    expect(layout.getPosition(7).top).toBeCloseTo(154.57 + 3, 1);
    expect(layout.getPosition(7).left).toBe(0);
  });
});

describe('the month grid of the new photos page', () => {
  it('puts a whole month in five columns, 2px apart, under a month title, without breaking at the days', () => {
    // 390 wide: (390 - 4 gaps of 2) / 5 = 76.4 a square, 78.4 a step
    const grid = monthGrid([3, 4, 1], 390);

    expect(grid.size).toBeCloseTo(76.4);
    // the second day starts in the first row, right after the first day's three
    expect(grid.days[1].top).toBe(MONTH_HEAD);
    expect(grid.days[1].positions[0]).toEqual({ top: 0, left: 3 * 78.4, width: 76.4, height: 76.4 });
    expect(grid.days[1].positions[1].left).toBeCloseTo(4 * 78.4);
    // and wraps onto the next row, still measured from where the day starts
    expect(grid.days[1].positions[2]).toEqual({ top: 78.4, left: 0, width: 76.4, height: 76.4 });
    expect(grid.days[1].height).toBeCloseTo(78.4 + 76.4);
    // the third day sits in the second row
    expect(grid.days[2].top).toBeCloseTo(MONTH_HEAD + 78.4);
    expect(grid.days[2].positions[0].left).toBeCloseTo(2 * 78.4);
    // eight photos: two rows, then the gap before the next month
    expect(grid.height).toBeCloseTo(MONTH_HEAD + 2 * 78.4 - 2 + MONTH_GAP_AFTER);
  });

  it('estimates a month not loaded yet from its count alone, the same way', () => {
    expect(monthGridHeight(8, 390)).toBeCloseTo(monthGrid([3, 4, 1], 390).height);
    expect(monthGridHeight(0, 390)).toBe(0);
  });
});
