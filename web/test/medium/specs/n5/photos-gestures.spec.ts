import { expect, test } from '#test/medium/fixtures.ts';
import type { Page } from '@playwright/test';
import { fingers, go, phoneWithLens, type Seeded } from './lens-phone.ts';

// n5: on a phone the photos page's title says where you are looking; the timeline and the
// year level have a ruler down the right edge, the years along it; two fingers tapped start selecting and a finger
// drawn sideways selects a run (lib/n5/library/photos-place.ts, lib/n5/lens/RulerFace.svelte, YearRuler.svelte,
// touch-select.ts)

type Dated = { id: string; localDateTime: string };
const newestFirst = (assets: Dated[]) => assets.toSorted((a, b) => b.localDateTime.localeCompare(a.localDateTime));
const countIn = (assets: Dated[], prefix: string) =>
  assets.filter((asset) => asset.localDateTime.startsWith(prefix)).length;
// as the page words them (the test locale has no words of its own: the browser's)
const monthName = (phone: Page, iso: string) =>
  phone.evaluate(
    (at) =>
      new Intl.DateTimeFormat('dev', { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(
        new Date(Date.UTC(Number(at.slice(0, 4)), Number(at.slice(5, 7)) - 1, 1)),
      ),
    iso,
  );
const items = (count: number) => `${count.toLocaleString('en-US')} items`;

// the photos fully on the screen between the title and the tab bar, row by row
const rows = (phone: Page) =>
  phone.evaluate(() => {
    const top = document.querySelector('[data-n5-photos-spacer]')!.getBoundingClientRect().bottom + 10;
    const bottom = innerHeight - 140;
    const byRow = new Map<number, { x: number; y: number }[]>();
    for (const element of document.querySelectorAll<HTMLElement>('#asset-grid [data-asset-id]')) {
      const r = element.getBoundingClientRect();
      if (r.top < top || r.bottom > bottom) {
        continue;
      }
      const row = Math.round(r.top);
      byRow.set(row, [...(byRow.get(row) ?? []), { x: r.left + r.width / 2, y: r.top + r.height / 2 }]);
    }
    return [...byRow]
      .sort(([a], [b]) => a - b)
      .map(([, row]) => row.sort((a, b) => a.x - b.x))
      .filter((row) => row.length === 3);
  });

test.describe('the new photos page on a phone', () => {
  test('the title says where the photos are looking', async ({ page, data }) => {
    const assets = data.addTimeline({ years: 3 }) as unknown as Dated[];
    const phone = await phoneWithLens(page, assets as unknown as Seeded);
    try {
      const title = phone.locator('[data-n5-photos-title]');
      const place = phone.locator('[data-n5-photos-place]');
      const newest = newestFirst(assets)[0].localDateTime;
      await expect(title).toHaveText(await monthName(phone, newest));
      await expect(place).toHaveText(items(countIn(assets, newest.slice(0, 7))));

      // further down, an older month
      await phone.mouse.move(200, 500);
      // (a month holds up to a hundred and more photos)
      for (let turn = 0; turn < 4; turn++) {
        await phone.mouse.wheel(0, 4000);
        await phone.waitForTimeout(100);
      }
      await expect(title).not.toHaveText(await monthName(phone, newest));

      const years = [...new Set(assets.map((asset) => Number(asset.localDateTime.slice(0, 4))))].sort((a, b) => a - b);
      await go(phone, 'year');
      await phone.locator('[data-n5-year-grid]').evaluate((grid) => (grid.scrollTop = 0));
      await expect(title).toHaveText(String(years.at(-1)));
      await expect(place).toHaveText(items(countIn(assets, String(years.at(-1)))));

      await go(phone, 'rings');
      await expect(title).toHaveText(`${years[0]} — ${years.at(-1)}`);
      await expect(place).toHaveText(items(assets.length));
    } finally {
      await phone.close();
    }
  });

  test('the timeline has a ruler: the years down the edge, its pill dragged', async ({ page, data }) => {
    const assets = data.addTimeline({ years: 3 }) as unknown as Dated[];
    const phone = await phoneWithLens(page, assets as unknown as Seeded, { touch: true });
    try {
      expect(await phone.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
      const finger = await fingers(phone);
      const ruler = phone.locator('[data-id="scrubber"] [data-n5-ruler]');
      const grid = phone.locator('#asset-grid');
      const knob = ruler.locator('[data-n5-ruler-knob]');
      const marks = ruler.locator('[data-n5-ruler-mark]');
      const handleBox = phone.locator('[data-n5-ruler-handle]');
      // out of sight at rest, and its pill takes no finger; a number for each year, newest at the top
      await expect(knob).toHaveCSS('opacity', '0');
      await expect(marks.first()).toHaveCSS('opacity', '0');
      await expect(handleBox).toHaveCSS('pointer-events', 'none');
      const years = [...new Set(assets.map((asset) => asset.localDateTime.slice(0, 4)))].sort().reverse();
      await expect(marks).toHaveText(years);
      // the old round handle is not there
      await expect(phone.locator('#time-label')).toHaveCount(0);

      // the photos scrolled: only the pill shows, and can be taken
      await finger.swipe({ x: 150, y: 600 }, { x: 150, y: 450 });
      await expect(knob).toHaveCSS('opacity', '1');
      await expect(marks.first()).toHaveCSS('opacity', '0');
      await expect(handleBox).toHaveCSS('pointer-events', 'auto');

      // held, nothing moves and the track and its years show; dragged to the foot, the bubble names the month and the
      // photos go to their end
      // (once the swipe's glide has stopped; the pill stays a moment after)
      let settled = -1;
      await expect
        .poll(
          async () => {
            const top = await grid.evaluate((element) => element.scrollTop);
            const still = top === settled;
            settled = top;
            return still;
          },
          { intervals: [100] },
        )
        .toBe(true);
      const handle = (await handleBox.boundingBox())!;
      const from = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
      const before = await grid.evaluate((element) => element.scrollTop);
      await finger.swipe(from, { x: from.x, y: from.y + 1 }, 1, false);
      await phone.waitForTimeout(150);
      // (a pixel's rounding aside: the finger moved one)
      expect(Math.abs((await grid.evaluate((element) => element.scrollTop)) - before)).toBeLessThanOrEqual(2);
      await expect(marks.first()).toHaveCSS('opacity', '1');
      await finger.lift();
      const box = (await ruler.boundingBox())!;
      await finger.swipe(from, { x: from.x, y: box.y + box.height + 40 }, 16, false);
      const bubble = phone.locator('[data-n5-ruler-bubble]');
      await expect(bubble).toBeVisible();
      const oldest = assets.map((asset) => asset.localDateTime).sort()[0];
      await expect(bubble).toHaveText(await monthName(phone, oldest));
      await finger.lift();
      await expect(bubble).toHaveCount(0);
      await expect
        .poll(() => grid.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop))
        .toBeLessThan(2);
      await expect(phone.locator('[data-n5-photos-title]')).toContainText(years.at(-1)!);
      // the track and the years gone with the finger; the pill too, once the photos rest (3 s after their last move)
      await expect(marks.first()).toHaveCSS('opacity', '0');
      await expect(knob).toHaveCSS('opacity', '0', { timeout: 6000 });
    } finally {
      await phone.close();
    }
  });

  test('the year level has a ruler of its own, going from year to year', async ({ page, data }) => {
    const assets = data.addTimeline({ years: 12 }) as unknown as Dated[];
    const phone = await phoneWithLens(page, assets as unknown as Seeded, { touch: true });
    try {
      const finger = await fingers(phone);
      await go(phone, 'year');
      const face = phone.locator('[data-n5-year-ruler] [data-n5-ruler]');
      const knob = face.locator('[data-n5-ruler-knob]');
      const marks = face.locator('[data-n5-ruler-mark]');
      await expect(knob).toHaveCSS('opacity', '0');
      await expect(marks.first()).toHaveCSS('opacity', '0');

      // scrolled by a finger, its pill shows (the years not yet)
      await finger.swipe({ x: 150, y: 600 }, { x: 150, y: 450 });
      await expect(knob).toHaveCSS('opacity', '1');
      await expect(marks.first()).toHaveCSS('opacity', '0');

      // its pill drawn to the foot, the years go to their end (the last ones under the year at the top, which the
      // title names)
      const rail = (await face.boundingBox())!;
      const handle = (await phone.locator('[data-n5-year-ruler-handle]').boundingBox())!;
      const x = handle.x + handle.width / 2;
      await finger.swipe({ x, y: handle.y + handle.height / 2 }, { x, y: rail.y + rail.height + 30 }, 16, false);
      await expect(phone.locator('[data-n5-ruler-bubble]')).toBeVisible();
      await expect(marks.first()).toHaveCSS('opacity', '1');
      await finger.lift();
      const grid = phone.locator('[data-n5-year-grid]');
      await expect
        .poll(() => grid.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop))
        .toBeLessThan(2);
      const newest = Math.max(...assets.map((asset) => Number(asset.localDateTime.slice(0, 4))));
      const shown = Number(await phone.locator('[data-n5-photos-title]').textContent());
      expect(shown).toBeLessThan(newest - 3);
      // and goes out of sight again once it rests
      await expect(knob).toHaveCSS('opacity', '0', { timeout: 6000 });
      await expect(marks.first()).toHaveCSS('opacity', '0');
    } finally {
      await phone.close();
    }
  });

  test('two fingers tapped start selecting; a finger drawn sideways selects a run', async ({ page, data }) => {
    const assets = data.addTimeline({ years: 2 });
    const phone = await phoneWithLens(page, assets as unknown as Seeded, { touch: true });
    try {
      const finger = await fingers(phone);
      const stats = phone.locator('[data-n5-photos-stats]');
      const [first, second] = await rows(phone);

      await finger.twoTap(first[1]);
      await expect(stats).toHaveText('1 selected');
      // no photo opened by it
      await expect(phone).toHaveURL(/\/photos$/);

      // a run, from where the finger started to where it is
      await finger.swipe(second[0], second[2]);
      await expect(stats).toHaveText('4 selected');

      // started on a selected one: the run goes
      await finger.swipe(second[0], second[1]);
      await expect(stats).toHaveText('2 selected');

      // up and down, the photos scroll as ever
      const before = await phone.locator('#asset-grid').evaluate((grid) => grid.scrollTop);
      await finger.swipe({ x: 200, y: 650 }, { x: 205, y: 350 });
      await expect
        .poll(() => phone.locator('#asset-grid').evaluate((grid) => grid.scrollTop))
        .toBeGreaterThan(before + 100);
      await expect(stats).toHaveText('2 selected');
    } finally {
      await phone.close();
    }
  });
});
