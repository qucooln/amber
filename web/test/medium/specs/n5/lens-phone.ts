import { expect } from '#test/medium/fixtures.ts';
import type { CDPSession, Page } from '@playwright/test';

// n5: the new photos page on a phone, for the tests of lib/n5/lens (lens.spec.ts, photos-gestures.spec.ts)

export type Seeded = { id: string; thumbhash: string | null; localDateTime: string }[];
// what GET /api/n5/lens/overview answers for these photos (server/src/n5/lens/lens-overview.ts): 21 a year
export const overviewOf = (assets: Seeded, slots = 21) => {
  const rows = assets
    .map((asset) => ({ id: asset.id, thumbhash: asset.thumbhash, at: asset.localDateTime.slice(0, 23) }))
    .sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  const byYear = new Map<number, typeof rows>();
  for (const row of rows) {
    const year = Number(row.at.slice(0, 4));
    byYear.set(year, [...(byYear.get(year) ?? []), row]);
  }
  const ascending = [...byYear.keys()].sort((a, b) => a - b);
  const years = ascending.toReversed().map((year) => {
    const list = byYear.get(year)!;
    const n = Math.min(slots, list.length);
    const reps = Array.from({ length: n }, (_, q) => {
      const run = list.slice(Math.floor((q * list.length) / n), Math.floor(((q + 1) * list.length) / n));
      return { id: run[0].id, thumbhash: run[0].thumbhash, from: run[0].at, to: run.at(-1)!.at };
    });
    return { year, count: list.length, reps };
  });
  const rings = ascending.map((year) => ({ year, days: [180, byYear.get(year)!.length, 0x80_80_80] }));
  return { years, rings };
};

// touch: a touch screen (fingers by CDP: touches) with an iPhone's status bar and home indicator
export const phoneWithLens = async (page: Page, assets: Seeded, { touch = false } = {}) => {
  const phone = await page.context().newPage();
  await phone.setViewportSize({ width: 390, height: 844 });
  if (touch) {
    const cdp = await phone.context().newCDPSession(phone);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await cdp.send(
      'Emulation.setSafeAreaInsetsOverride' as never,
      { insets: { top: 59, bottom: 34, left: 0, right: 0 } } as never,
    );
  }
  await phone.route('**/api/n5/me/settings', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({
          json: { mode: 'dark', accent: [212, 150, 63], pinned: [], lensPhotos: true },
        })
      : route.fulfill({ json: {} }),
  );
  await phone.route('**/api/n5/lens/overview*', (route) => route.fulfill({ json: overviewOf(assets) }));
  await phone.goto('/photos');
  await phone.waitForSelector('[data-n5-lens-levels]', { state: 'attached' });
  await phone.waitForSelector('#asset-grid [data-asset-id]');
  return phone;
};

// the level shown, and where it is: the first photo on the screen and its place (the year: how far it is scrolled)
export const where = (phone: Page) =>
  phone.evaluate(() => {
    const level = document.querySelector<HTMLElement>('[data-n5-lens]')!.dataset.n5Lens ?? null;
    if (level === 'year') {
      return { level, id: '', y: Math.round(document.querySelector('[data-n5-year-grid]')!.scrollTop) };
    }
    const grid = document.querySelector('#asset-grid')!.getBoundingClientRect();
    let first: { id: string; y: number; x: number } | undefined;
    for (const element of document.querySelectorAll('#asset-grid [data-asset-id]')) {
      const r = element.getBoundingClientRect();
      const y = Math.round(r.top - grid.top);
      if (r.bottom > grid.top && (!first || y < first.y || (y === first.y && r.left < first.x))) {
        first = { id: element.dataset.assetId!, y, x: r.left };
      }
    }
    return { level, id: first?.id ?? '', y: first?.y ?? 0 };
  });

// the levels called up (the photos tab tapped again, if they are not up still), a tap on one, and the change done
export const go = async (phone: Page, level: 'rings' | 'year' | 'month' | 'all') => {
  const levels = phone.locator('[data-n5-lens-levels]');
  if ((await levels.getAttribute('aria-hidden')) === 'true') {
    await phone.locator('[data-n5-tabbar] [data-n5-tab="photos"]').click();
    await expect(levels).toHaveAttribute('aria-hidden', 'false');
    // (the capsule's own move in)
    await phone.waitForTimeout(400);
  }
  await levels.locator(`[data-n5-level="${level}"]`).click();
  await expect(phone.locator(`[data-n5-lens="${level}"]`)).toBeVisible();
  await expect(phone.locator('[data-testid="lens-layer"]')).toHaveCount(0);
  // (the last frames of the hand-over)
  await phone.waitForTimeout(150);
  return where(phone);
};

type Point = { x: number; y: number };
// fingers, by CDP (a phone opened with touch)
export const fingers = async (phone: Page) => {
  const cdp: CDPSession = await phone.context().newCDPSession(phone);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: (Point & { id?: number })[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const tap = async (at: Point) => {
    await send('touchStart', [at]);
    await phone.waitForTimeout(40);
    await send('touchEnd', []);
  };
  const twoTap = async (at: Point) => {
    await send('touchStart', [
      { x: at.x - 30, y: at.y, id: 1 },
      { x: at.x + 30, y: at.y, id: 2 },
    ]);
    await phone.waitForTimeout(80);
    await send('touchEnd', []);
  };
  const swipe = async (from: Point, to: Point, steps = 12, lift = true) => {
    await send('touchStart', [from]);
    for (let step = 1; step <= steps; step++) {
      await phone.waitForTimeout(16);
      await send('touchMove', [
        { x: from.x + ((to.x - from.x) * step) / steps, y: from.y + ((to.y - from.y) * step) / steps },
      ]);
    }
    if (lift) {
      await send('touchEnd', []);
    }
  };
  const lift = () => send('touchEnd', []);
  return { tap, twoTap, swipe, lift };
};
