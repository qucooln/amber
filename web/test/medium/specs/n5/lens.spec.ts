import { expect, test } from '#test/medium/fixtures.ts';
import { go, phoneWithLens, where, type Seeded } from './lens-phone.ts';

// n5 (the new photos page, lib/n5/lens): rings, year, month and all on a phone. Each level remembers where it was:
// going round them with the switch comes back to the same photos, however many times.

const sameAs = (spot: { level: string | null; id: string; y: number }) =>
  expect.objectContaining({ level: spot.level, id: spot.id, y: expect.closeTo(spot.y, 2) });

test.describe('the new photos page', () => {
  test('comes back to where each level was, going round them with the switch', async ({ page, data }) => {
    const assets = data.addTimeline({ years: 3 });
    const phone = await phoneWithLens(page, assets as unknown as Seeded);
    try {
      const all = await where(phone);
      const month = await go(phone, 'month');
      const year = await go(phone, 'year');

      expect(await go(phone, 'month')).toEqual(sameAs(month));
      expect(await go(phone, 'all')).toEqual(sameAs(all));
      // by way of the rings too, and round again
      await go(phone, 'rings');
      expect(await go(phone, 'all')).toEqual(sameAs(all));
      expect(await go(phone, 'year')).toEqual(sameAs(year));
      expect(await go(phone, 'all')).toEqual(sameAs(all));
      expect(await go(phone, 'month')).toEqual(sameAs(month));
    } finally {
      await phone.close();
    }
  });

  test('comes back to a place scrolled to, not to the top', async ({ page, data }) => {
    const assets = data.addTimeline({ years: 3 });
    const phone = await phoneWithLens(page, assets as unknown as Seeded);
    try {
      await phone.mouse.move(200, 500);
      await phone.mouse.wheel(0, 2300);
      await phone.waitForTimeout(800);
      const all = await where(phone);
      expect(all.y).toBeLessThanOrEqual(0);

      const month = await go(phone, 'month');
      await go(phone, 'year');
      expect(await go(phone, 'month')).toEqual(sameAs(month));
      expect(await go(phone, 'all')).toEqual(sameAs(all));
    } finally {
      await phone.close();
    }
  });

  test('hands every move to the compositor: no linear() easing, which Safari runs on the main thread', async ({
    page,
    data,
  }) => {
    const assets = data.addTimeline({ years: 3 });
    const phone = await phoneWithLens(page, assets as unknown as Seeded);
    try {
      // every easing the page asks an animation for, the animation's own and its keyframes'
      await phone.evaluate(() => {
        const seen: string[] = [];
        const animate = Element.prototype.animate;
        const watched = function (
          this: Element,
          keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
          options?: number | KeyframeAnimationOptions,
        ) {
          for (const frame of Array.isArray(keyframes) ? keyframes : []) {
            if (typeof frame.easing === 'string') {
              seen.push(frame.easing);
            }
          }
          if (typeof options === 'object' && options.easing) {
            seen.push(options.easing);
          }
          return animate.call(this, keyframes, options);
        };
        Element.prototype.animate = Object.assign(watched, { seen });
      });
      // all ↔ month ↔ year: the moves run as animations (the roll and the take to the rings are drawn)
      await go(phone, 'month');
      await go(phone, 'year');
      await go(phone, 'month');
      await go(phone, 'all');
      const easings = await phone.evaluate(() => (Element.prototype.animate as unknown as { seen: string[] }).seen);
      expect(easings.length).toBeGreaterThan(0);
      expect(easings.filter((easing) => easing.includes('linear('))).toEqual([]);
    } finally {
      await phone.close();
    }
  });

  test('goes from a scrolled place, not back to an old one, once the photos have been moved', async ({
    page,
    data,
  }) => {
    const assets = data.addTimeline({ years: 3 });
    const phone = await phoneWithLens(page, assets as unknown as Seeded);
    try {
      const top = await where(phone);
      await go(phone, 'month');
      // moved at "month": "all" is no longer where it was left
      await phone.mouse.move(200, 500);
      await phone.mouse.wheel(0, 1600);
      await phone.waitForTimeout(800);
      const all = await go(phone, 'all');
      expect(all.id).not.toBe(top.id);
    } finally {
      await phone.close();
    }
  });
});
