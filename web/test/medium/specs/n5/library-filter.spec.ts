import { factory } from '#test/common/factories.ts';
import { expect, test } from '#test/medium/fixtures.ts';

// n5: the photos page filtered by a camera with thousands of photos (a very large one froze the phone). The
// results scroll in a box of their own: only what is in it is drawn, and the next page is asked for at its end only.
// (A computer: on a phone a filter keeps the timeline, showing only what it finds: photos-search.spec.ts)

const TOTAL = 3000;
const ids = Array.from({ length: TOTAL }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);

test('a camera with thousands of photos: only what shows is drawn, the next page comes at the end', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const asked: number[] = [];
  await page.route('**/api/n5/library/videos', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/n5/library/filter', (route) => {
    const { cameras } = route.request().postDataJSON() as { cameras: string[] };
    return route.fulfill({
      json: {
        cameras: [{ value: 'X-T50', photos: TOTAL, videos: 0 }],
        months: [],
        assetIds: cameras.length > 0 ? ids : null,
      },
    });
  });
  await page.route('**/api/n5/footage/assets', (route) => {
    const { assetIds } = route.request().postDataJSON() as { assetIds: string[] };
    asked.push(ids.indexOf(assetIds[0]));
    return route.fulfill({ json: assetIds.map((id) => factory.asset({ id })) });
  });

  await page.goto('/photos?camera=X-T50');
  const thumbnails = page.locator('[data-n5-footage-results] [data-asset]');
  await expect(thumbnails.first()).toBeVisible();
  await page.waitForTimeout(1500);
  // a screen of thumbnails, not the 400 of the page, nor the pages after it, asked for one after the other
  expect(await thumbnails.count()).toBeLessThan(100);
  expect(asked.length).toBeLessThanOrEqual(2);

  await page.evaluate(() => {
    const box = document.querySelector('[data-n5-footage-results]')!.parentElement!;
    box.scrollTop = box.scrollHeight;
  });
  await expect.poll(() => asked.length).toBeGreaterThan(1);
  await page.waitForTimeout(1500);
  expect(asked).toEqual([...asked].sort((a, b) => a - b));
  expect(new Set(asked).size).toBe(asked.length);
  expect(await thumbnails.count()).toBeLessThan(100);
});
