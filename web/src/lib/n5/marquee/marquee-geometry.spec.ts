import { autoScrollStep, intersects, rectBetween, selectedIn, type Box } from './marquee-geometry.ts';

describe('marquee geometry', () => {
  it('makes a box from two corners in any direction', () => {
    expect(rectBetween({ x: 50, y: 80 }, { x: 10, y: 20 })).toEqual({ left: 10, top: 20, right: 50, bottom: 80 });
  });

  it('knows when two boxes overlap, touching edges not counted', () => {
    const a: Box = { left: 0, top: 0, right: 10, bottom: 10 };
    expect(intersects(a, { left: 5, top: 5, right: 20, bottom: 20 })).toBe(true);
    expect(intersects(a, { left: 10, top: 0, right: 20, bottom: 10 })).toBe(false);
    expect(intersects(a, { left: 20, top: 20, right: 30, bottom: 30 })).toBe(false);
  });

  it('selects what the box touches, by where things sit in the content (also off screen now)', () => {
    const seen = new Map<string, Box>([
      ['a', { left: 0, top: 0, right: 100, bottom: 100 }],
      ['b', { left: 0, top: 900, right: 100, bottom: 1000 }],
      ['c', { left: 0, top: 2000, right: 100, bottom: 2100 }],
    ]);

    expect(selectedIn(seen, { left: 50, top: 50, right: 60, bottom: 950 })).toEqual(['a', 'b']);
  });

  it('scrolls faster the closer the pointer gets to an edge, and not at all away from them', () => {
    const area = { top: 100, bottom: 700 };

    expect(autoScrollStep(400, area)).toBe(0);
    expect(autoScrollStep(110, area)).toBeLessThan(0);
    expect(autoScrollStep(690, area)).toBeGreaterThan(0);
    expect(Math.abs(autoScrollStep(101, area))).toBeGreaterThan(Math.abs(autoScrollStep(130, area)));
    // past the edge: the fastest
    expect(autoScrollStep(800, area)).toBe(autoScrollStep(700, area));
  });
});
