import { Route } from '#lib/route.ts';
import { expect, test } from '#test/medium/fixtures.ts';

test('desktop flight lands beside details before metadata arrives, then lets a slow preview sharpen in place', async ({
  page,
  data,
}) => {
  const assets = data.addTimeline({ years: 1 });
  const asset = assets.filter((item) => item.type === 'IMAGE')[3];
  const screen = await page.context().newPage();
  const metadata = Promise.withResolvers<void>();
  const preview = Promise.withResolvers<void>();
  try {
    await screen.setViewportSize({ width: 1440, height: 900 });
    await screen.emulateMedia({ reducedMotion: 'no-preference' });
    await screen.route('**/api/assets/**', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith(asset.id)) {
        await metadata.promise;
      } else if (url.pathname.includes(asset.id) && url.searchParams.get('size') === 'preview') {
        await preview.promise;
      }
      await route.fallback();
    });
    await screen.goto(Route.photos());
    const thumbnail = screen.locator(`[data-thumbnail-focus-container][data-asset="${asset.id}"]`);
    await expect(thumbnail).toBeVisible();
    await thumbnail
      .locator('img')
      .first()
      .evaluate((image: HTMLImageElement) => image.decode());
    await thumbnail.click();
    // Delay the route until the early animation has landed. Its midpoint must
    // already account for both the default details and the timeline filmstrip.
    const copy = screen.locator('[data-n5-viewer-fly]');
    await expect(copy).toBeVisible();
    await copy.evaluate(async (image) => {
      await Promise.all(image.getAnimations().map((animation) => animation.finished));
    });
    const landing = (await copy.boundingBox())!;
    await expect(screen.locator('#immich-asset-viewer')).toHaveCount(0);
    metadata.resolve();

    const photo = screen.locator('#immich-asset-viewer [data-n5-photo-box]').first();
    await expect(screen.locator('[data-n5-detail-panel]')).toBeVisible();
    await expect(photo).toBeVisible();
    const target = (await photo.boundingBox())!;
    expect(Math.abs(landing.x + landing.width / 2 - target.x - target.width / 2)).toBeLessThan(5);
    expect(Math.abs(landing.y + landing.height / 2 - target.y - target.height / 2)).toBeLessThan(5);
    // The thumbnail is enough to hand off: a missing preview must not hold the
    // opening state for the old 90-frame timeout.
    await expect(screen.locator('[data-n5-viewer-backdrop], [data-n5-viewer-fly], [data-n5-opening]')).toHaveCount(0, {
      timeout: 900,
    });
    await expect(photo.getByTestId('thumbnail')).toBeVisible();
    preview.resolve();
    await expect(photo.getByTestId('thumbnail')).toHaveCount(0);
    await expect(photo.getByTestId('preview')).toBeVisible();
  } finally {
    metadata.resolve();
    preview.resolve();
    await screen.close();
  }
});
