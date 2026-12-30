import { expect, test } from '#test/medium/fixtures.ts';
import type { Page } from '@playwright/test';
import { overviewOf, type Seeded } from './lens-phone.ts';

// n5: the photos page on a computer: its focal lengths at the top (rings, year,
// month, day; [ and ] step), the status bar along the bottom saying which one and where

// a change of level done (a key while one moves is let go, as a tap on the phone's levels)
const settled = (page: Page) => expect(page.locator('[data-testid="lens-layer"]')).toHaveCount(0);

test.describe('the photos page on a computer', () => {
  // the page is shared between the tests: what these routes answer is for these tests only
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('changes level from the focal lengths at the top and from the keyboard', async ({ page, data }) => {
    const assets = data.addTimeline({ years: 3 });
    await page.route('**/api/n5/me/settings', (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({ json: { mode: 'dark', accent: [212, 150, 63], pinned: [], lensPhotos: true } })
        : route.fulfill({ json: {} }),
    );
    await page.route('**/api/n5/lens/overview*', (route) =>
      route.fulfill({ json: overviewOf(assets as unknown as Seeded) }),
    );
    await page.goto('/photos');
    await page.waitForSelector('#asset-grid [data-asset-id]');

    const focal = page.locator('[data-n5-focal]');
    await expect(focal.locator('[data-n5-focal-level="all"]')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('[data-n5-status-focal]')).toContainText('Days');

    await focal.locator('[data-n5-focal-level="rings"]').click();
    await expect(page.locator('[data-n5-lens="rings"]')).toBeVisible();
    await expect(focal.locator('[data-n5-focal-level="rings"]')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('[data-n5-status-focal]')).toContainText('Rings');
    await settled(page);

    await page.keyboard.press(']');
    await expect(page.locator('[data-n5-lens="year"]')).toBeVisible();
    await settled(page);
    await page.keyboard.press(']');
    await expect(page.locator('[data-n5-lens="month"]')).toBeVisible();
    await settled(page);
    await page.keyboard.press('[');
    await expect(page.locator('[data-n5-lens="year"]')).toBeVisible();
  });

  test('sums up the screen on the right and shows where it is on the time axis below', async ({ page, data }) => {
    const assets = data.addTimeline({ years: 3 });
    await page.route('**/api/n5/me/settings', (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({ json: { mode: 'dark', accent: [212, 150, 63], pinned: [], lensPhotos: true } })
        : route.fulfill({ json: {} }),
    );
    await page.route('**/api/n5/lens/overview*', (route) =>
      route.fulfill({ json: overviewOf(assets as unknown as Seeded) }),
    );
    const asked: string[] = [];
    await page.route('**/api/n5/library/summary*', (route) => {
      asked.push(new URL(route.request().url()).search);
      return route.fulfill({
        json: {
          count: 12,
          bytes: 3_200_000_000,
          from: '2024-10-02T10:00:00.000Z',
          to: '2024-12-11T18:00:00.000Z',
          cameras: [{ key: 'X100V', label: 'X100V', count: 9 }],
          places: [{ label: 'Hefei', count: 7 }],
          types: [{ type: 'photo', count: 12 }],
        },
      });
    });
    await page.goto('/photos');
    await page.waitForSelector('#asset-grid [data-asset-id]');

    await expect(page.locator('[data-n5-ins-count]')).toContainText('12');
    await expect(page.locator('[data-n5-ins-cameras]')).toContainText('X100V');
    await expect(page.locator('[data-n5-time-view]')).toBeVisible();
    // the screen's months (the newest ones)
    expect(asked[0]).toMatch(/^\?from=\d{4}-\d{2}-01&to=\d{4}-\d{2}-\d{2}$/);

    // at the rings: everything
    await page.locator('[data-n5-focal-level="rings"]').click();
    await expect(page.locator('[data-n5-lens="rings"]')).toBeVisible();
    await expect.poll(() => asked.at(-1)).toBe('');
  });

  test('looks through a lens of the lens bar on the left: the photos page filtered in place, the inspector with it', async ({
    page,
    data,
  }) => {
    const assets = data.addTimeline({ years: 3 });
    await page.route('**/api/n5/me/settings', (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({ json: { mode: 'dark', accent: [212, 150, 63], pinned: [], lensPhotos: true } })
        : route.fulfill({ json: {} }),
    );
    await page.route('**/api/n5/lens/overview*', (route) =>
      route.fulfill({ json: overviewOf(assets as unknown as Seeded) }),
    );
    const spark = Array.from({ length: 40 }, (_, i) => i % 5);
    await page.route('**/api/n5/library/lenses', (route) =>
      route.fulfill({
        json: {
          from: 2017,
          total: { count: 30, spark },
          types: [
            { key: 'photo', count: 20, spark },
            { key: 'video', count: 10, spark },
          ],
          cameras: [{ label: 'X-T50', count: 12, spark }],
          places: [],
        },
      }),
    );
    const posted: unknown[] = [];
    await page.route('**/api/n5/library/set', (route) => {
      posted.push(route.request().postDataJSON());
      return route.fulfill({
        json: { key: 'c'.repeat(32), count: 10, photos: 0, videos: 10, years: [2024], relax: [] },
      });
    });
    await page.route('**/api/n5/library/vocab', (route) => route.fulfill({ json: { places: [], people: [] } }));
    // the timeline of the set: asked for with its key (here: nothing in it)
    const timelines: string[] = [];
    await page.route('**/api/n5/timeline/buckets*', (route) => {
      timelines.push(new URL(route.request().url()).search);
      return route.fulfill({ json: [] });
    });
    await page.goto('/photos');
    await page.waitForSelector('#asset-grid [data-asset-id]');

    // The directory opens first. Select the lens pane before using its filters.
    const lenses = page.locator('[data-n5-sidebar-mode-option="lenses"]');
    await lenses.click();
    await expect(lenses).toHaveAttribute('aria-checked', 'true');
    const video = page.locator('[data-n5-lensbar] [data-n5-lens-row="type:video"]');
    // nothing looked through: no lens lit («all» is the way back to it, never lit itself)
    await expect(video).toHaveAttribute('aria-pressed', 'false');
    await video.click();
    await expect(video).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => posted.at(-1)).toEqual({ types: ['video'] });
    await expect.poll(() => timelines.at(-1)).toContain(`set=${'c'.repeat(32)}`);

    // again: off, the whole library
    await video.click();
    await expect(video).toHaveAttribute('aria-pressed', 'false');
  });
});
