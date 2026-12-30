import type { LensLevel } from '#lib/n5/lens/geometry.ts';
import { Route } from '#lib/route.ts';
import { expect, test } from '#test/medium/fixtures.ts';
import { overviewOf } from './lens-phone.ts';

test('desktop lens animates every ordered pair and honors the latest pick during a transition', async ({
  page,
  data,
  viewport,
}) => {
  test.setTimeout(45_000);
  const assets = data.addTimeline({ years: 3 });
  await page.route('**/api/n5/me/settings', (route) =>
    route.fulfill({ json: { mode: 'light', accent: [212, 150, 63], pinned: [], lensPhotos: true } }),
  );
  await page.route('**/api/n5/lens/overview*', (route) => {
    const slots = Number(new URL(route.request().url()).searchParams.get('slots'));
    return route.fulfill({ json: overviewOf(assets, slots) });
  });
  const button = (level: LensLevel) => page.locator(`[data-n5-focal-level="${level}"]`);
  const content = {
    all: '#asset-grid [data-n5-day-title]',
    month: '#asset-grid [data-testid="month-title"]',
    year: '[data-n5-lens-view="year"][aria-hidden="false"] [data-lens-id]',
    rings: '[data-n5-ring-tools]',
  };
  const settled = async (level: LensLevel) => {
    await page.waitForFunction(
      (target) =>
        document.querySelector<HTMLElement>('[data-n5-lens]')?.dataset.n5Lens === target &&
        !document.querySelector('[data-testid="lens-layer"]'),
      level,
      { timeout: 10_000 },
    );
    await expect(button(level)).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator(content[level]).first()).toBeVisible();
  };
  try {
    await page.setViewportSize({ width: 1500, height: 900 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(Route.photos());
    await page.waitForSelector('#asset-grid [data-asset-id]');
    await settled('all');
    const walk: LensLevel[] = [
      'rings',
      'year',
      'month',
      'all',
      'month',
      'rings',
      'all',
      'year',
      'rings',
      'month',
      'year',
      'all',
    ];
    const revisited = new Set<LensLevel>();
    for (const level of walk) {
      await button(level).click();
      await settled(level);
      if (revisited.has(level)) continue;
      revisited.add(level);
      const taps = () => page.evaluate(() => performance.getEntriesByName('n5-lens:tap').length);
      const before = await taps();
      await button(level).click();
      await settled(level);
      expect(await taps()).toBe(before);
    }
    for (const last of ['all', 'year'] as const) {
      await button('rings').click();
      await page.getByTestId('lens-layer').evaluate((_, target) => {
        for (const level of ['month', target]) {
          document.querySelector<HTMLButtonElement>(`[data-n5-focal-level="${CSS.escape(level)}"]`)!.click();
        }
      }, last);
      await settled(last);
    }
  } finally {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    if (viewport) await page.setViewportSize(viewport);
  }
});
