import { expect, test } from '#test/medium/fixtures.ts';
import { overviewOf } from './lens-phone.ts';

for (const resize of [false, true]) {
  test(`desktop years fill a wide grid on ${resize ? 'resize while the first overview is pending' : 'direct entry'}`, async ({
    page,
    data,
  }) => {
    const previous = page.viewportSize();
    const assets = data.addTimeline({ years: 3 });
    const wide = { width: 2560, height: 1060 };
    const requests: number[] = [];
    const release = Promise.withResolvers<void>();
    await page.route('**/api/n5/me/settings', (route) =>
      route.fulfill({ json: { mode: 'light', accent: [212, 150, 63], pinned: [], lensPhotos: true } }),
    );
    await page.route('**/api/n5/lens/overview*', async (route) => {
      const slots = Number(new URL(route.request().url()).searchParams.get('slots'));
      requests.push(slots);
      if (requests.length === 1) await release.promise;
      await route.fulfill({ json: overviewOf(assets, slots) });
    });
    try {
      await page.setViewportSize(resize ? { ...wide, width: 850 } : wide);
      await page.goto('/photos');
      await page.waitForSelector('#asset-grid [data-asset-id]');
      await expect.poll(() => requests.length).toBeGreaterThan(0);
      if (resize) {
        await page.setViewportSize(wide);
        await expect.poll(() => page.locator('#asset-grid').evaluate((el) => el.clientWidth)).toBeGreaterThan(1710);
      }
      release.resolve();
      const go = async (level: string) => {
        await page.locator(`[data-n5-focal-level="${level}"]`).click();
        await expect(page.locator(`[data-n5-lens="${level}"]`)).toBeVisible();
        await expect(page.getByTestId('lens-layer')).toHaveCount(0);
      };
      const year = page.locator('[data-n5-year-grid]');
      const edge = () =>
        year.evaluate((el) => {
          const tiles = [...el.querySelectorAll<HTMLElement>('[data-lens-id]')];
          return Math.round(
            el.getBoundingClientRect().right - Math.max(...tiles.map((tile) => tile.getBoundingClientRect().right)),
          );
        });
      await go('year');
      expect(requests[0]).toBe(resize ? 21 : 60);
      await expect.poll(() => requests.at(-1), { timeout: 3000 }).toBe(60);
      await expect(year.locator('[data-lens-id]')).toHaveCount(180);
      await expect.poll(edge).toBe(16);
      await expect(page.locator('[data-n5-photos-title]')).toHaveText('Photos');
      await expect(year.locator('.n5-year-title').first()).toContainText(/20\d{2}/);
      await go('rings');
      await go('year');
      await expect.poll(edge).toBe(16);
      if (!resize) {
        // Return to Years at the instant the month transition layer disappears.
        await page.evaluate(
          () =>
            new Promise<void>((resolve) => {
              const observer = new MutationObserver(() => {
                if (
                  document.querySelector('[data-n5-lens="month"]') &&
                  !document.querySelector('[data-testid="lens-layer"]')
                ) {
                  observer.disconnect();
                  document.body.dispatchEvent(
                    new KeyboardEvent('keydown', { key: '[', bubbles: true, cancelable: true }),
                  );
                  resolve();
                }
              });
              observer.observe(document.body, { childList: true, subtree: true });
              document.querySelector<HTMLButtonElement>('[data-n5-focal-level="month"]')!.click();
            }),
        );
        await expect(page.locator('[data-n5-lens="year"]')).toBeVisible({ timeout: 3000 });
        await expect(page.getByTestId('lens-layer')).toHaveCount(0);
        await expect.poll(edge).toBe(16);
      }
      expect(requests.filter((n) => n === 60)).toHaveLength(1);
    } finally {
      release.resolve();
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      if (previous) await page.setViewportSize(previous);
    }
  });
}
