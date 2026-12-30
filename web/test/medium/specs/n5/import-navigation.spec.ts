import { Route } from '#lib/route.ts';
import { factory } from '#test/common/factories.ts';
import { expect, test } from '#test/medium/fixtures.ts';

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('card uploads continue across repeated visits to Photos while an upload event races the timeline', async ({
  page,
  data,
  api,
}) => {
  const assets = Array.from({ length: 6 }, (_, i) =>
    factory.asset({ fileCreatedAt: '2026-12-20T08:00:0' + i + '.000Z' }),
  );
  data.addAssets(assets);
  const count = 12;
  let checks = 0;
  let sent = 0;
  let saved = 0;
  let buckets = 0;
  // Finish one request each time the import screen is unmounted.
  const steps = Array.from({ length: 3 }, () => Promise.withResolvers<void>());
  const ready = Promise.withResolvers<void>();
  await page.route('**/api/n5/me/settings', (route) =>
    route.fulfill({ json: { mode: 'light', accent: [212, 150, 63], pinned: [], lensPhotos: true } }),
  );
  await page.route('**/api/n5/import/check', (route) => {
    checks++;
    return route.fulfill({ json: { imported: Array.from({ length: count }, () => false) } });
  });
  await page.route('**/api/n5/import/records', (route) => {
    saved++;
    return route.fulfill({ json: {} });
  });
  await page.route('**/api/assets', async (route) => {
    const id = ++sent;
    await (steps[id - 1] ?? ready).promise;
    await route.fulfill({ status: 201, json: { id: String(id), status: 'created' } });
  });
  api.on({
    getTimeBucket: async ({ params }) => {
      buckets++;
      // Both the live event and the initial HTTP response carry this photo.
      api.emit('on_upload_success', assets.at(-1));
      await new Promise((resolve) => setTimeout(resolve, 150));
      return { json: data.timeBucket(params.timeBucket) };
    },
  });
  await page.goto('/import');
  const card = page.locator('[data-n5-import]');
  await card.locator('input[type=file]').evaluate((element, count) => {
    const transfer = new DataTransfer();
    for (let i = 0; i < count; i++) {
      transfer.items.add(new File(['test'], 'DSC_' + i + '.jpg', { type: 'image/jpeg' }));
    }
    (element as HTMLInputElement).files = transfer.files;
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }, count);
  await card.locator('[data-n5-import-start]').click();
  await expect.poll(() => sent).toBe(4);
  try {
    for (const [i, step] of steps.entries()) {
      await page.locator('[data-n5-primary="1"]').click();
      await expect(page).toHaveURL(Route.photos());
      const photos = page.locator('#asset-grid [data-asset-id]');
      await expect(photos).toHaveCount(assets.length);
      const ids = await photos.evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.assetId));
      expect(new Set(ids)).toEqual(new Set(assets.map(({ id }) => id)));
      await expect(page.locator('[data-n5-uploads]')).toHaveCount(1);
      step.resolve();
      await expect.poll(() => saved).toBe(i + 1);
      await expect.poll(() => sent).toBe(4 + i + 1);
      await page.locator('[data-n5-nav][href="/import"]').click();
      await expect(card.locator('[data-n5-card-progress]')).toHaveCount(count - i - 1);
      await expect(card.locator('[data-n5-card-imported]')).toHaveCount(i + 1);
    }
  } finally {
    for (const step of steps) step.resolve();
    ready.resolve();
  }
  await expect.poll(() => saved).toBe(count);
  await expect(card.locator('[data-n5-card-imported]')).toHaveCount(count);
  expect(checks).toBe(1);
  expect(sent).toBe(count);
  expect(buckets).toBeGreaterThanOrEqual(3);
});
