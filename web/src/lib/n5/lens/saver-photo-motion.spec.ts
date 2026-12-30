import { motionChoices, photoMotion } from '#lib/n5/lens/saver-photo-motion.ts';

const image = { id: 'trip-1', width: 4000, height: 3000 };
const photos = Array.from({ length: 12 }, (_, i) => ({ ...image, id: `photo-${i}` }));

function properties(motion: NonNullable<ReturnType<typeof photoMotion>>) {
  const style = document.createElement('span').style;
  style.cssText = motion.style;
  return style;
}

describe('screensaver photo motion', () => {
  it('deals all six directions without synchronising adjacent pictures, even when all have the same shape', () => {
    for (let seed = 0; seed < 32; seed++) {
      const choices = motionChoices(photos, seed);
      const axes = photos.map((p, i) => photoMotion(p, 900, 230, choices[i])!.axis);
      for (let i = 0; i < choices.length; i += 6) {
        expect(new Set(choices.slice(i, i + 6))).toEqual(new Set(['down', 'in', 'left', 'out', 'right', 'up']));
        expect(new Set(axes.slice(i, i + 3)).size).toBe(3);
      }
      expect(axes.every((axis, i) => axis !== axes[i - 1])).toBe(true);
    }
  });

  it('keeps choices stable during playback, skips videos, and reshuffles for a new session', () => {
    const choices = motionChoices(photos, 0.371);
    const withVideo = motionChoices([photos[0], { id: 'movie', video: true }, ...photos.slice(1)], 0.371);
    expect(withVideo.splice(1, 1)).toEqual([undefined]);
    expect(withVideo).toEqual(choices);
    expect(motionChoices(photos, 0.936)).not.toEqual(choices);
  });

  it('varies timing even for similarly named photos with identical dimensions', () => {
    const styles = photos.map((p) => properties(photoMotion({ ...p, id: p.id + '-same' }, 900, 230, 'up')!));
    for (const key of ['--pan-duration', '--pan-delay']) {
      expect(new Set(styles.map((style) => style.getPropertyValue(key))).size).toBe(photos.length);
    }
  });

  it('keeps every frame covered and limits added crop when moving across the short axis', () => {
    for (const ratio of [0.08, 0.48, 0.9, 1, 1.3, 1.5, 2.5, 7]) {
      for (const action of ['left', 'right', 'up', 'down'] as const) {
        const motion = photoMotion(image, ratio * 400, 300, action)!;
        const style = properties(motion);
        const horizontal = action === 'left' || action === 'right';
        expect(motion.axis).toBe(horizontal ? 'x' : 'y');
        const size = Number((horizontal ? style.width : style.height).slice(0, -1));
        const shift = Number(/(-[\d.]+)%/.exec(style.getPropertyValue('--pan-target'))![1]);
        const reverse = action === 'right' || action === 'down';
        expect(style.getPropertyValue('--pan-direction')).toBe(reverse ? 'alternate-reverse' : 'alternate');
        expect(size).toBeGreaterThan(100);
        expect(size).toBeLessThanOrEqual(128);
        if (horizontal ? ratio >= 1 : ratio <= 1) expect(size).toBeLessThanOrEqual(109);
        expect(size * (1 + shift / 100)).toBeGreaterThanOrEqual(100);
        expect(size * (1 + shift / 100)).toBeLessThan(100.5);
      }
    }
  });

  it('zooms in and out between a covered frame and modest overscan', () => {
    for (const action of ['in', 'out'] as const) {
      const motion = photoMotion(image, 400, 300, action)!;
      expect(motion.axis).toBe('zoom');
      const style = properties(motion);
      expect(style.getPropertyValue('--pan-direction')).toBe(action === 'out' ? 'alternate-reverse' : 'alternate');
      const target = style.getPropertyValue('--pan-target');
      const scale = Number(/scale\(([\d.]+)\)/.exec(target)![1]);
      expect(scale).toBeGreaterThan(1);
      expect(scale).toBeLessThan(1.09);
    }
  });

  it('falls back to a stable crop-aware motion when there is no group', () => {
    expect(photoMotion(image, 480, 480)?.axis).toBe('x');
    expect(photoMotion(image, 920, 230)?.axis).toBe('y');
    expect(photoMotion(image, 405, 300)?.axis).toBe('zoom');
    expect(photoMotion(image, 1200, 300)).toEqual(photoMotion(image, 600, 150));
  });

  it('leaves videos and missing dimensions unanimated', () => {
    expect(photoMotion({ ...image, video: true }, 800, 200, 'in')).toBeUndefined();
    expect(photoMotion({ ...image, width: 1, height: 1 }, 800, 200)).toBeUndefined();
    expect(photoMotion(image, 0, 200)).toBeUndefined();
  });
});
