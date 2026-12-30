import { fingerVelocity, pageSettle } from './motion.ts';

// the way a photo goes on once the finger lets go of it, as iOS's scroll physics (a spring, from the finger's speed)
const speeds = (distance: number, speed: number) => {
  const { duration, path } = pageSettle(distance, speed);
  const at = (ms: number) => {
    const next = path.findIndex(({ t }) => t >= ms);
    if (next <= 0) {
      return next === 0 ? path[0].p : 1;
    }
    const [a, b] = [path[next - 1], path[next]];
    return a.p + ((b.p - a.p) * (ms - a.t)) / Math.max(1e-6, b.t - a.t);
  };
  const result: number[] = [];
  for (let ms = 0; ms < duration; ms += 8) {
    result.push(((at(ms + 8) - at(ms)) * distance) / 8);
  }
  return { duration, path, result, at };
};

describe('pageSettle', () => {
  it('starts at the finger’s speed', () => {
    const { result } = speeds(260, 1.2);
    expect(result[0]).toBeGreaterThan(1.2 * 0.9);
    expect(result[0]).toBeLessThan(1.2 * 1.2);
  });

  it('does not shoot off after a swipe of ordinary speed: hardly faster than the finger, gliding to a stop', () => {
    const { result, at } = speeds(260, 1.2);
    expect(Math.max(...result)).toBeLessThan(1.2 * 1.25);
    // most of the way in a third of a second and more, not in a fifth
    expect(at(250)).toBeLessThan(0.95);
  });

  it('a flick slows down from the start', () => {
    const { result } = speeds(280, 3);
    expect(Math.max(...result)).toBeLessThanOrEqual(result[0] + 0.01);
  });

  it('never goes past the photo, and ends on it', () => {
    for (const [distance, speed] of [
      [260, 1.2],
      [280, 6],
      [246, 0.15],
      [30, 0],
    ]) {
      const { path } = pageSettle(distance, speed);
      expect(Math.max(...path.map(({ p }) => p))).toBeLessThanOrEqual(1);
      expect(path.at(-1)!.p).toBe(1);
      expect(path[0]).toEqual({ t: 0, p: 0 });
    }
  });
});

// the speed a finger lets go at, as iOS reckons it (scrollViewWillEndDragging's velocity, as Flutter has it: the
// last three steps weighed 0.6 / 0.35 / 0.05, the earliest most; a finger still for 40 ms before lifting, none)
describe('fingerVelocity', () => {
  it('weighs the last step least: a jump as the finger lifts does not throw the photo', () => {
    const track = fingerVelocity();
    // 1 px/ms, then a last step of 40 px in 5 ms
    for (const [t, x] of [
      [0, 0],
      [16, -16],
      [32, -32],
      [48, -48],
      [53, -88],
    ]) {
      track.add(t, x, 0);
    }
    const { x } = track.at(55);
    expect(x).toBeLessThan(-1);
    expect(x).toBeGreaterThan(-1.6);
  });

  it('is nothing for a finger that stopped before it lifted', () => {
    const track = fingerVelocity();
    for (const [t, x] of [
      [0, 0],
      [16, -16],
      [32, -32],
    ]) {
      track.add(t, x, 0);
    }
    expect(track.at(80)).toEqual({ x: 0, y: 0 });
  });

  it('a page too busy to draw does not make a moving finger look stopped: no frame since its last move, the gap is the page’s', () => {
    const track = fingerVelocity();
    for (let step = 0; step <= 4; step++) {
      track.add(step * 16, step * -10, 0);
    }
    // the lift 60 ms after the last move, with no frame drawn in between: the page was busy, not the finger still
    expect(track.at(124, 0).x).toBeCloseTo(-0.625, 2);
    // frames drawn in between: the finger had stopped
    expect(track.at(124, 3)).toEqual({ x: 0, y: 0 });
  });

  it('follows a steady finger', () => {
    const track = fingerVelocity();
    for (let step = 0; step <= 6; step++) {
      track.add(step * 16, step * 8, step * -4);
    }
    const { x, y } = track.at(100);
    expect(x).toBeCloseTo(0.5, 2);
    expect(y).toBeCloseTo(-0.25, 2);
  });
});
