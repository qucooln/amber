import { Route } from '#lib/route.ts';
import { factory } from '#test/common/factories.ts';
import { expect, test } from '#test/medium/fixtures.ts';
import { AssetTypeEnum } from '@immich/sdk';
import type { Locator } from '@playwright/test';

test.afterEach(async ({ page, viewport }) => {
  if (viewport) await page.setViewportSize(viewport);
});

const waitForMenu = async (menu: Locator) => {
  await expect(menu).toBeVisible();
  await menu.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
  });
};

const livePair = () => {
  const shot = (day: number) => ({ fileCreatedAt: '2026-10-1' + day + 'T10:00:00.000Z', width: 1200, height: 1000 });
  return [
    factory.asset({ ...shot(4), livePhotoVideoId: crypto.randomUUID(), duration: 2100 }),
    factory.asset({ ...shot(3) }),
    factory.asset({ ...shot(2), type: AssetTypeEnum.Video, duration: 2100 }),
  ];
};

test('Live Photo stays distinct from a short video across selection, viewer, details and filmstrip', async ({
  page,
  app,
  data,
}) => {
  const assets = livePair();
  const [live, still, video] = assets;
  data.addAssets(assets);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(Route.photos());
  const tile = (id: string) => page.locator(`[data-asset="${id}"][data-thumbnail-focus-container]`);
  await expect(tile(live.id).locator('[data-n5-live]')).toHaveText('LIVE');
  await expect(tile(live.id)).not.toContainText('0:02');
  await expect(tile(still.id).locator('[data-n5-live]')).toHaveCount(0);
  await expect(tile(video.id).locator('[data-n5-live]')).toHaveCount(0);
  await expect(tile(video.id)).toContainText('0:02');
  await tile(live.id).hover();
  await expect(tile(live.id).locator('video')).toHaveAttribute('src', new RegExp(live.livePhotoVideoId!));
  await app.timeline.select(live);
  const bar = page.locator('[data-n5-selection-bar]');
  await expect(bar.locator('[data-n5-photo-tool]')).toHaveCount(6);
  await bar.getByRole('button', { name: 'menu', exact: true }).click();
  const menu = page.locator('[data-n5-photo-menu]:visible');
  await waitForMenu(menu);
  await expect(menu.locator('[role="menuitem"]:not(:has([data-n5-photo-icon]))')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(bar).toBeVisible();
  await bar.getByRole('button', { name: 'close', exact: true }).click();
  await expect(bar).toHaveCount(0);
  await tile(live.id).click();
  const control = page.locator('[data-n5-live-control]');
  await expect(control).toHaveAccessibleName('play_motion_photo');
  await expect(page.locator('[data-n5-info-kinds]')).toContainText('Live Photo');
  await expect(page.locator('[data-n5-filmstrip] [data-n5-live]')).toHaveCount(1);
  const actions = app.viewer.navbarActions;
  await expect(actions.getByRole('button', { name: 'info', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await actions.getByRole('button', { name: 'more', exact: true }).click();
  await waitForMenu(menu);
  await expect(menu.locator('[role="menuitem"]:not(:has([data-n5-photo-icon]))')).toHaveCount(0);
  const toolbar = (await actions.boundingBox())!;
  expect((await menu.boundingBox())!.y).toBeGreaterThanOrEqual(toolbar.y + toolbar.height);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await app.viewer.waitForAsset(still);
  await expect(control).toHaveCount(0);
  await expect(page.locator('[data-n5-info-kinds]')).not.toContainText('Live Photo');
  await expect(page.locator(`[data-n5-filmstrip-cell="${live.id}"] [data-n5-live]`)).toBeVisible();
});

const menuContrast = (menu: Locator, mode: string) =>
  menu.evaluate((element, theme) => {
    const context = document.createElement('canvas').getContext('2d')!;
    const luminance = (color: string) => {
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b] = Array.from(context.getImageData(0, 0, 1, 1).data, (channel) => {
        const c = channel / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const background = luminance(getComputedStyle(element).backgroundColor);
    const text = luminance(getComputedStyle(element.querySelector('[role="menuitem"]')!).color);
    const ratio = (text + 0.05) / (background + 0.05);
    return theme === 'dark' ? ratio : 1 / ratio;
  }, mode);

for (const mode of ['light', 'dark']) {
  test(`daylight toolbar hints and the overflow menu follow the viewer shortcuts and keyboard focus (${mode})`, async ({
    page,
    app,
    data,
  }) => {
    await page.route('**/api/n5/me/settings', (route) =>
      route.fulfill({ json: { mode: 'light', accent: [212, 150, 63], pinned: [] } }),
    );
    const assets = livePair();
    data.addAssets(assets);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(Route.photos());
    const html = page.locator('html');
    await expect(html).toContainClass('light');
    if (mode === 'dark') {
      await page.locator('[data-n5-appearance]').click();
      await page.locator('[data-n5-look="dark"]').click();
      await expect(html).toContainClass('dark');
      await expect(html).not.toContainClass('light');
    }
    await page.locator(`[data-asset="${assets[1].id}"][data-thumbnail-focus-container]`).click();
    const actions = app.viewer.navbarActions;
    const info = actions.getByRole('button', { name: 'info', exact: true });
    await expect(info.locator('svg')).toHaveAttribute('stroke-width', '1.7');
    await info.hover();
    await expect(page.locator('#sun-tip kbd')).toHaveText('I');
    const more = actions.getByRole('button', { name: 'more', exact: true });
    await more.click();
    const menu = page.locator('[data-n5-photo-menu]:visible');
    await waitForMenu(menu);
    await expect(page.locator('#sun-tip')).toHaveCount(0);
    await expect(menu.getByRole('menu')).toBeFocused();
    await expect(menu.getByRole('menuitem', { name: 'add_to_album', exact: true })).toHaveAttribute(
      'data-sun-key',
      'L',
    );
    expect(await menuContrast(menu, mode)).toBeGreaterThanOrEqual(4.5);
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('menuitem').first()).toHaveAttribute('data-active', 'true');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(more).toBeFocused();
    await expect(page.locator('#sun-tip')).toHaveText('more');
  });
}

test('dark sharing controls keep the thumb inside the track after switching from paper', async ({
  page,
  app,
  data,
}) => {
  await page.route('**/api/n5/me/settings', (route) =>
    route.fulfill({ json: { mode: 'light', accent: [212, 150, 63], pinned: [] } }),
  );
  const still = livePair()[1];
  data.addAssets([still]);
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.goto(Route.photos());
  for (const look of ['paper', 'dark']) {
    await page.locator('[data-n5-appearance]').click();
    await page.locator(`[data-n5-look="${look}"]`).click();
  }
  await expect(page.locator('html')).toContainClass('dark');
  await expect(page.locator('[data-n5-page]')).toHaveCSS('--n5-top', '62px');
  await page.locator(`[data-asset="${still.id}"][data-thumbnail-focus-container]`).click();
  await app.viewer.navbarActions.getByRole('button', { name: 'share', exact: true }).click();
  const toggle = page.locator('[data-dialog-content] [role=switch]').first();
  await expect(toggle).toBeVisible();
  const aligned = () =>
    toggle.evaluate((track) => {
      const thumb = track.querySelector('[data-switch-thumb]')!.getBoundingClientRect();
      const rect = track.getBoundingClientRect();
      const left = thumb.left - rect.left;
      const right = rect.right - thumb.right;
      const checked = track.getAttribute('aria-checked') === 'true';
      return left > 0 && right > 0 && thumb.top > rect.top && thumb.bottom < rect.bottom && checked === left > right;
    });
  await expect.poll(aligned).toBe(true);
  const checked = await toggle.isChecked();
  await toggle.click();
  await expect(toggle).toBeChecked({ checked: !checked });
  await expect.poll(aligned).toBe(true);
});

test('phone keeps the Live control, the info sheet, and every overflow action reachable', async ({
  page,
  app,
  data,
}) => {
  const assets = livePair();
  data.addAssets(assets);
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto(Route.photos());
  await page.locator('[data-thumbnail-focus-container] [data-n5-live]').first().click();
  const control = page.locator('[data-n5-live-control]');
  await expect(control).toBeVisible();
  const more = app.viewer.navbarActions.getByRole('button', { name: 'more', exact: true });
  await expect(more).toBeInViewport();
  await more.click();
  const menu = page.locator('[data-n5-photo-menu]:visible');
  await expect(menu).toBeInViewport();
  await waitForMenu(menu);
  const bounds = (await menu.boundingBox())!;
  expect(bounds.y + bounds.height).toBeLessThanOrEqual((await app.viewer.navbarActions.boundingBox())!.y);
  await page.keyboard.press('Escape');
  await app.viewer.navbarActions.getByRole('button', { name: 'info', exact: true }).click();
  await expect(page.locator('[data-n5-info-kinds]')).toContainText('Live Photo');
});

test('a new Live pair replaces the clip in an already open timeline', async ({ page, data, api }) => {
  const [, still, clip] = livePair();
  data.addAssets([still, clip]);
  await page.goto(Route.photos());
  const tiles = page.locator('[data-thumbnail-focus-container]');
  await expect(tiles).toHaveCount(2);
  api.emit('on_asset_hidden', clip.id);
  api.emit('on_asset_update', { ...still, livePhotoVideoId: clip.id });
  await expect(tiles).toHaveCount(1);
  await expect(tiles).toHaveAttribute('data-asset', still.id);
  await expect(tiles.locator('[data-n5-live]')).toBeVisible();
});
