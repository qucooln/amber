import { Route } from '#lib/route.ts';
import { factory } from '#test/common/factories.ts';
import { expect, test } from '#test/medium/fixtures.ts';
import { overviewOf, type Seeded } from './lens-phone.ts';

test.describe('desktop photo ruler', () => {
  test.beforeEach(async ({ page, data }) => {
    const assets = data.addTimeline({ years: 5 });
    data.addMemories(factory.memory({ assets: assets.slice(0, 6), memoryAt: new Date().toISOString() }));
    await page.route('**/api/n5/me/settings', (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({ json: { mode: 'dark', accent: [212, 150, 63], pinned: [], lensPhotos: true } })
        : route.fulfill({ json: {} }),
    );
    await page.route('**/api/n5/lens/overview*', (route) =>
      route.fulfill({ json: overviewOf(assets as unknown as Seeded) }),
    );
    await page.goto(Route.photos());
    await page.waitForSelector('#asset-grid [data-asset-id]');
  });

  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('scroll to reveal, hold for dates, drag back to the memory and fade out', async ({ page }) => {
    const grid = page.locator('#asset-grid');
    const rail = page.locator('[data-n5-desk-ruler="timeline"]');
    const bubble = rail.locator('[data-n5-ruler-bubble]');
    const knob = rail.locator('[data-n5-ruler-knob]');
    const top = () => grid.evaluate((el) => el.scrollTop);
    await expect(knob).toHaveCSS('opacity', '0');
    await expect(rail).toHaveCSS('pointer-events', 'none');
    await grid.hover();
    await page.mouse.wheel(0, 460);
    await expect.poll(top).toBeGreaterThan(0);
    await expect(knob).toHaveCSS('opacity', '1');
    await expect(rail.locator('[data-n5-ruler-mark]')).toHaveCount(0);

    const box = (await rail.boundingBox())!;
    const handle = rail.locator('[data-n5-ruler-handle]');
    // Grab off centre. Pressing alone should not jump several months.
    await handle.hover({ position: { x: 12, y: 29 } });
    const before = await top();
    await page.mouse.down();
    await expect(rail.locator('[data-n5-ruler-mark]').first()).toBeVisible();
    expect(await top()).toEqual(before);
    await page.mouse.move(box.x - 75, box.y + box.height * 0.55);
    await expect(bubble).toHaveText(/\d{4}/);
    await page.mouse.move(box.x - 75, box.y + box.height + 14);
    await expect(bubble).toHaveText('Bottom');
    await expect.poll(() => grid.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThan(2);
    await page.mouse.move(box.x - 75, box.y - 12);
    await expect(bubble).toHaveText('Top');
    await page.mouse.up();
    await expect(bubble).toHaveCount(0);
    await expect.poll(top).toBe(0);
    await expect(page.locator('[data-n5-featured]')).toBeInViewport();
    await expect(knob).toHaveCSS('opacity', '0');
  });

  test('only the active level handles the ruler, Escape cancels the drag', async ({ page }) => {
    for (const level of ['month', 'year']) {
      await page.locator(`[data-n5-focal-level="${level}"]`).click();
      await expect(page.locator(`[data-n5-lens="${level}"]`)).toBeVisible();
      await expect(page.locator('[data-testid="lens-layer"]')).toHaveCount(0);
      const grid = page.locator(level === 'month' ? '#asset-grid' : '[data-n5-year-grid]');
      const rail = page.locator('[data-n5-desk-ruler]');
      await expect(rail).toHaveCount(1);
      await grid.hover();
      await page.mouse.wheel(0, 140);
      await expect(rail).toHaveCSS('pointer-events', 'auto');
      const top = () => grid.evaluate((el) => el.scrollTop);
      await expect.poll(top).toBeGreaterThan(0);
      const box = (await rail.boundingBox())!;
      await rail.locator('[data-n5-ruler-handle]').hover();
      const before = await top();
      await page.mouse.down();
      await page.mouse.move(box.x, box.y - 2);
      await expect.poll(top).toBe(0);
      await page.keyboard.press('Escape');
      await page.mouse.up();
      await expect.poll(top).toBe(before);
      await expect(rail.locator('[data-n5-ruler-bubble]')).toHaveCount(0);
    }
  });
});
