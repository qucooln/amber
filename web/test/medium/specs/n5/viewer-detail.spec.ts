import { Route } from '#lib/route.ts';
import { factory } from '#test/common/factories.ts';
import { expect, test } from '#test/medium/fixtures.ts';

test('desktop opens with the info panel and only keeps a manual close until the viewer closes', async ({
  page,
  data,
  app,
}) => {
  const first = factory.asset({
    fileCreatedAt: '2026-11-12T12:00:00.000Z',
    exifInfo: { description: 'first photo' },
  });
  const second = factory.asset({
    fileCreatedAt: '2026-11-11T12:00:00.000Z',
    exifInfo: { description: 'second photo' },
  });
  data.addAssets([first, second]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(Route.photos());
  const thumbnail = page.locator(`#asset-grid [data-asset-id="${first.id}"]`);
  await thumbnail.click();
  const { detailPanel, description, content } = app.viewer;
  await expect(detailPanel).toBeVisible();
  await expect(description).toHaveValue('first photo');
  const panel = (await detailPanel.boundingBox())!;
  const photo = (await content.boundingBox())!;
  expect(photo.x + photo.width).toBeLessThanOrEqual(panel.x + 1);
  await page.keyboard.press('ArrowRight');
  await expect(description).toHaveValue('second photo');
  await expect(page).toHaveURL(Route.viewAsset({ id: second.id }));
  await description.focus();
  await description.press('End');
  await description.press('ArrowLeft');
  expect(await description.evaluate((box: HTMLTextAreaElement) => box.selectionStart)).toBe('second photo'.length - 1);
  await expect(page).toHaveURL(Route.viewAsset({ id: second.id }));
  await description.blur();
  await page.keyboard.press('ArrowLeft');
  await expect(description).toHaveValue('first photo');
  await detailPanel.getByRole('button', { name: 'close', exact: true }).first().click();
  await expect(detailPanel).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await app.viewer.waitForAsset(second);
  await expect(detailPanel).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(app.viewer.root).toHaveCount(0);
  await thumbnail.click();
  await expect(description).toHaveValue('first photo');
});

test('an arrow pressed before neighboring metadata loads still advances a single photo', async ({
  page,
  data,
  app,
}) => {
  const first = factory.asset({ fileCreatedAt: '2026-09-30T17:00:00.000Z' });
  const second = factory.asset({ fileCreatedAt: '2026-09-29T17:00:00.000Z' });
  const third = factory.asset({ fileCreatedAt: '2026-09-28T17:00:00.000Z' });
  data.addAssets([first, second, third]);
  await page.setViewportSize({ width: 1360, height: 820 });
  const gate = Promise.withResolvers<void>();
  const url = `**/api/assets/${second.id}`;
  await page.route(url, async (route) => {
    await gate.promise;
    await route.fallback();
  });
  try {
    await page.goto(Route.viewAsset(first));
    await expect(app.viewer.detailPanel).toBeVisible();
    await expect(app.viewer.nextButton).toHaveCount(0);
    await page.keyboard.press('ArrowRight');
    gate.resolve();
    await app.viewer.waitForAsset(second);
    await expect(page).toHaveURL(Route.viewAsset(second));
    await page.keyboard.press('ArrowLeft');
    await app.viewer.waitForAsset(first);
  } finally {
    gate.resolve();
    await page.unroute(url);
  }
});

test('deleting while the next photo is loading keeps the viewer open on that photo', async ({
  page,
  data,
  app,
  api,
}) => {
  const first = factory.asset({ fileCreatedAt: '2026-09-30T17:00:00.000Z' });
  const second = factory.asset({ fileCreatedAt: '2026-09-29T17:00:00.000Z' });
  data.addAssets([first, second]);
  const gate = Promise.withResolvers<void>();
  const url = `**/api/assets/${second.id}`;
  await page.route(url, async (route) => {
    await gate.promise;
    await route.fallback();
  });
  try {
    const loading = page.waitForRequest(url);
    await page.goto(Route.viewAsset(first));
    await app.viewer.waitForAsset(first);
    await loading;
    await expect(app.viewer.nextButton).toHaveCount(0);
    await page.keyboard.press('Delete');
    await expect.poll(() => api.deleteAssets.calls.length).toBe(1);
    gate.resolve();
    await app.viewer.waitForAsset(second);
    await expect(page).toHaveURL(Route.viewAsset(second));
    expect(api.deleteAssets).toHaveBeenCalledWith({ body: { ids: [first.id], force: false } });
  } finally {
    gate.resolve();
    await page.unroute(url);
  }
});
