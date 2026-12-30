import { MONTH_HEAD, monthGrid, monthGridHeight, squareGridLayout } from '#lib/n5/workbench/square-grid.ts';
import { alignTo, lerpRect, monthHeight, pinchProgress, runLayout } from './geometry.ts';

describe('the geometry of the new photos page', () => {
  it('lays a run of months out as the phone timeline does at "all": a day a block, its title, rows of three', () => {
    const run = runLayout([[2, 4], [1]], 'all', 390, 32);
    const square = squareGridLayout(4, 390);

    // the second day of the first month starts under the first day's single row
    expect(run.months[0].days[1].top).toBe(32 + 128);
    expect(run.rect(0, 1, 3)).toEqual({ x: 0, y: run.months[0].days[1].top + 32 + square.getTop(3), w: 128, h: 128 });
    // the second month starts right after the first
    expect(run.months[1].top).toBe(run.months[0].height);
    expect(run.months[0].height).toBe(32 + 128 + 32 + square.containerHeight);
  });

  it('lays the same months out at "month": five columns under a month title, the days going on', () => {
    const run = runLayout([[2, 4], [1]], 'month', 390, 32);
    const grid = monthGrid([2, 4], 390);

    expect(run.months[0].height).toBeCloseTo(grid.height);
    expect(run.rect(0, 1, 0)).toEqual({ x: grid.days[1].positions[0].left, y: MONTH_HEAD, w: grid.size, h: grid.size });
    expect(run.months[1].top).toBeCloseTo(grid.height);
  });

  it('gives a month the height the timeline will give it at a level, loaded or not', () => {
    const loaded = { loaded: true, count: 6, days: [2, 4] };
    expect(monthHeight(loaded, 'month', 390, 32)).toBeCloseTo(runLayout([[2, 4]], 'month', 390, 32).height);
    expect(monthHeight(loaded, 'all', 390, 32)).toBe(runLayout([[2, 4]], 'all', 390, 32).height);
    // not loaded yet: the timeline's estimates from the count
    const later = { loaded: false, count: 40, days: [] };
    expect(monthHeight(later, 'month', 390, 32)).toBeCloseTo(monthGridHeight(40, 390));
    expect(monthHeight(later, 'all', 390, 32)).toBe(32 + Math.ceil((1.5 * 40 * 100 * 0.7) / 390) * 100);
  });

  it('moves a whole layout so that a point of one photo sits under the fingers', () => {
    const rect = { x: 100, y: 200, w: 50, h: 50 };
    // the point a quarter in from the left, half way down, goes to (40, 300)
    const shift = alignTo(rect, { u: 0.25, v: 0.5 }, { x: 40, y: 300 });
    expect(shift).toEqual({ dx: 40 - 112.5, dy: 300 - 225 });
  });

  it('goes from one rectangle to the other as the pinch goes', () => {
    const a = { x: 0, y: 0, w: 100, h: 100 };
    const b = { x: 50, y: 100, w: 60, h: 60 };
    expect(lerpRect(a, b, 0)).toEqual(a);
    expect(lerpRect(a, b, 1)).toEqual(b);
    expect(lerpRect(a, b, 0.5)).toEqual({ x: 25, y: 50, w: 80, h: 80 });
  });

  it('turns the fingers spreading or closing into how far along the change of level is', () => {
    // from "all" (128px squares) to "month" (76.4px): closing the fingers by that ratio is the whole way
    const grow = 76.4 / 128;
    expect(pinchProgress(1, grow)).toBe(0);
    expect(pinchProgress(grow, grow)).toBeCloseTo(1);
    // logarithmic, as a camera's zoom: half way at the square root
    expect(pinchProgress(Math.sqrt(grow), grow)).toBeCloseTo(0.5);
    // the other way it goes back past the start
    expect(pinchProgress(1.5, grow)).toBeLessThan(0);
    // from "month" to "all" the photos grow: spreading the fingers goes there
    expect(pinchProgress(1 / grow, 1 / grow)).toBeCloseTo(1);
  });
});
