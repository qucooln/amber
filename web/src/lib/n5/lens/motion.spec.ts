import { RELEASE_MS, SPRING_MS, springAt, springFrames, springPieces } from './motion.ts';

// a CSS cubic-bezier() at x, as the browser runs it
const bezierAt = (easing: string, x: number) => {
  const [x1, y1, x2, y2] = easing.match(/-?[\d.]+/g)!.map(Number);
  const along = (a: number, b: number, t: number) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const t = (lo + hi) / 2;
    if (along(x1, x2, t) < x) {
      lo = t;
    } else {
      hi = t;
    }
  }
  return along(y1, y2, (lo + hi) / 2);
};

// the pieces as the compositor runs them: how far along at x of the time
const piecesAt = (ms: number, x: number) => {
  const { at, easings } = springPieces(ms);
  const meet = springAt(at, ms);
  return x <= at ? meet * bezierAt(easings[0], x / at) : meet + (1 - meet) * bezierAt(easings[1], (x - at) / (1 - at));
};

describe('springAt', () => {
  it('goes from 0 to 1 without overshooting', () => {
    expect(springAt(0)).toBe(0);
    expect(springAt(1)).toBe(1);
    let last = 0;
    for (let i = 1; i <= 20; i++) {
      const value = springAt(i / 20);
      expect(value).toBeGreaterThanOrEqual(last);
      expect(value).toBeLessThanOrEqual(1);
      last = value;
    }
  });

  it('starts gently (a spring from rest), unlike an ease-out that starts at full speed', () => {
    const easeOut = (x: number) => 1 - (1 - x) ** 3;
    expect(springAt(0.05)).toBeLessThan(easeOut(0.05) / 2);
    // and is most of the way there by half time
    expect(springAt(0.5)).toBeGreaterThan(0.9);
  });
});

describe('springPieces', () => {
  it.each([SPRING_MS, RELEASE_MS])('is the spring itself at %i ms, to within 0.2% of the way', (ms) => {
    for (let i = 0; i <= 400; i++) {
      expect(Math.abs(piecesAt(ms, i / 400) - springAt(i / 400, ms))).toBeLessThan(0.002);
    }
  });

  it.each([SPRING_MS, RELEASE_MS])('never steps back nor overshoots at %i ms', (ms) => {
    let last = 0;
    for (let i = 0; i <= 400; i++) {
      const value = piecesAt(ms, i / 400);
      expect(value).toBeGreaterThanOrEqual(last - 1e-9);
      expect(value).toBeLessThanOrEqual(1 + 1e-9);
      last = value;
    }
  });

  it('is béziers only: Safari runs no linear() easing on the compositor', () => {
    for (const ms of [SPRING_MS, RELEASE_MS, 700]) {
      for (const easing of springPieces(ms).easings) {
        expect(easing).toMatch(/^cubic-bezier\(/);
      }
    }
  });
});

describe('springFrames', () => {
  it('is the start, the meeting point on the spring and the end, each piece eased', () => {
    const frames = springFrames((k) => ({ opacity: k }), SPRING_MS);
    const { at, easings } = springPieces(SPRING_MS);
    expect(frames).toEqual([
      { opacity: 0, offset: 0, easing: easings[0] },
      { opacity: springAt(at, SPRING_MS), offset: at, easing: easings[1] },
      { opacity: 1, offset: 1 },
    ]);
  });
});
