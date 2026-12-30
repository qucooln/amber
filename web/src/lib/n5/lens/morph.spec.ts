import type { Rect } from './geometry.ts';
import { placeMorph, scrollFor, visibleFraction } from './morph.ts';

const W = 430;
const H = 800;

describe('visibleFraction', () => {
  it('counts a photo on the screen (or within 40px of it) as seen', () => {
    expect(visibleFraction({ x: 0, y: 100, w: 100, h: 100 }, W, H)).toBe(1);
    expect(visibleFraction({ x: 0, y: -130, w: 100, h: 100 }, W, H)).toBe(1);
  });

  it('fades out over the next 160px', () => {
    expect(visibleFraction({ x: 0, y: -220, w: 100, h: 100 }, W, H)).toBeCloseTo(0.5);
    expect(visibleFraction({ x: 0, y: H + 400, w: 100, h: 100 }, W, H)).toBe(0);
  });
});

describe('placeMorph', () => {
  const zoom = { x: 200, y: 400, k: 0.6 };

  it('takes a photo seen at both ends straight from one place to the other', () => {
    const placed = placeMorph({ x: 0, y: 100, w: 80, h: 80 }, { x: 100, y: 300, w: 136, h: 136 }, 0.5, zoom, W, H);
    expect(placed).toEqual({ x: 50, y: 200, w: 108, h: 108, op: 1 });
  });

  it('shrinks a photo seen only at the start towards the fingers, fading it, instead of flying it off', () => {
    const a = { x: 100, y: 500, w: 136, h: 136 };
    const b = { x: 100, y: 3000, w: 80, h: 80 };
    const end = placeMorph(a, b, 1, zoom, W, H);
    expect(end.op).toBe(0);
    // A's layout around the fingers, at B's scale
    expect(end.x).toBeCloseTo(200 + (100 - 200) / 0.6);
    expect(end.y).toBeCloseTo(400 + (500 - 400) / 0.6);
    expect(placeMorph(a, b, 0, zoom, W, H)).toEqual({ ...a, op: 1 });
    // gone a little past half way
    expect(placeMorph(a, b, 0.6, zoom, W, H).op).toBe(0);
  });

  it('brings a photo seen only at the end in from B laid out at A scale, transparent at first', () => {
    const a = { x: 100, y: -3000, w: 136, h: 136 };
    const b = { x: 100, y: 300, w: 80, h: 80 };
    const start = placeMorph(a, b, 0, zoom, W, H);
    expect(start.op).toBe(0);
    expect(start.y).toBeCloseTo(400 + (300 - 400) * 0.6);
    expect(placeMorph(a, b, 1, zoom, W, H)).toEqual({ ...b, op: 1 });
    // still not there at a third of the way
    expect(placeMorph(a, b, 0.33, zoom, W, H).op).toBe(0);
  });
});

describe('the path of a photo', () => {
  const zoom = { x: 200, y: 400, k: 0.6 };
  const between = (a: Rect, b: Rect, t: number) => placeMorph(a, b, t, zoom, W, H);

  it('runs at a steady rate between its ends, so an animation needs only the two of them', () => {
    const pairs: [Rect, Rect][] = [
      // seen at both ends
      [
        { x: 0, y: 100, w: 80, h: 80 },
        { x: 100, y: 300, w: 136, h: 136 },
      ],
      // seen at the start only
      [
        { x: 100, y: 500, w: 136, h: 136 },
        { x: 100, y: 3000, w: 80, h: 80 },
      ],
      // seen at the end only
      [
        { x: 100, y: -3000, w: 136, h: 136 },
        { x: 100, y: 300, w: 80, h: 80 },
      ],
    ];
    for (const [a, b] of pairs) {
      const start = between(a, b, 0);
      const end = between(a, b, 1);
      for (const t of [0.13, 0.37, 0.5, 0.82]) {
        const now = between(a, b, t);
        for (const key of ['x', 'y', 'w', 'h'] as const) {
          expect(now[key]).toBeCloseTo(start[key] + (end[key] - start[key]) * t, 6);
        }
      }
    }
  });
});

describe('scrollFor', () => {
  it('scrolls so that the photo lands where it was asked to', () => {
    expect(scrollFor({ absoluteTop: 5000, total: 20_000, height: H, top: 300 })).toBe(4700);
  });

  it('stops at the top of the timeline', () => {
    // the photo is 100px from the top: the page cannot scroll up enough to bring it down to 300
    expect(scrollFor({ absoluteTop: 100, total: 20_000, height: H, top: 300 })).toBe(0);
  });

  it('stops at the end of the timeline', () => {
    expect(scrollFor({ absoluteTop: 19_900, total: 20_000, height: H, top: 300 })).toBe(19_200);
  });
});
