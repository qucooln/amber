import { Route } from '#lib/route.ts';
import { expect, test } from '#test/medium/fixtures.ts';

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('the sidebar mode stays pinned and distributions scroll only vertically after resizing', async ({
  page,
  data,
}) => {
  data.addTimeline({ years: 2 });
  await page.route('**/api/n5/me/settings', (route) =>
    route.fulfill({ json: { mode: 'light', accent: [212, 150, 63], pinned: [], lensPhotos: true } }),
  );
  const spark = [3, 0, 8, 4];
  const places = Array.from({ length: 32 }, (_, i) => ({
    label: `A place with a very long name in the photo library ${i}`,
    count: 48_213 - i,
    spark,
  }));
  await page.route('**/api/n5/library/lenses', (route) =>
    route.fulfill({ json: { from: 2024, total: { count: 3_100_000, spark }, types: [], cameras: [], places } }),
  );
  await page.goto(Route.photos());
  const modes = page.locator('[data-n5-sidebar-mode]');
  const scroller = page.locator('[data-n5-sidebar-scroll]');
  const resize = page.locator('[data-n5-sidebar-resize]');
  const top = () => modes.evaluate((el) => el.getBoundingClientRect().top);
  const initialTop = await top();
  await modes.locator('[data-n5-sidebar-mode-option="lenses"]').click();
  const rows = scroller.locator('[data-n5-lens-row]');
  await expect(rows.last()).toHaveAttribute('title', places.at(-1)!.label);

  const checkWidth = async (width: number) => {
    await expect(resize).toHaveAttribute('aria-valuenow', String(width));
    expect(await scroller.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await rows.evaluateAll((items) => items.every((el) => el.scrollWidth <= el.clientWidth))).toBe(true);
    expect(await top()).toBe(initialTop);
  };
  await resize.press('Home');
  await checkWidth(200);
  await scroller.hover();
  await page.mouse.wheel(500, 2000);
  await expect(rows.last()).toBeInViewport();
  expect(await top()).toBe(initialTop);
  await resize.hover();
  await page.mouse.down();
  await page.mouse.move(550, 200);
  await page.mouse.up();
  await checkWidth(480);
  await modes.locator('[data-n5-sidebar-mode-option="directory"]').click();
  await expect(scroller.locator('[data-n5-sidebar-new-album]')).toBeInViewport();
  await expect(scroller).toHaveJSProperty('scrollTop', 0);
  await scroller.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  expect(await top()).toBe(initialTop);
});

test('account, guide and settings share a row even at the narrowest desktop width', async ({ page, data }) => {
  data.user.name = 'A long account name that does not fit the sidebar';
  data.storage.diskUseRaw = Math.round(1.87 * 1024 ** 4);
  data.storage.diskSizeRaw = Math.round(7.3 * 1024 ** 4);
  await page.goto(Route.photos());
  const footer = page.locator('[data-n5-sidebar-footer]');
  const guide = footer.getByRole('button', { name: 'User guide' });
  const settings = footer.getByRole('link', { name: 'Settings', exact: true });
  const resize = page.locator('[data-n5-sidebar-resize]');
  const capacity = footer.getByTitle('1.87 TiB / 7.3 TiB');
  await expect(footer.getByText(data.user.name)).toBeVisible();
  await expect(capacity).toBeVisible();
  for (const key of ['Home', 'End', 'reset']) {
    if (key === 'reset') await resize.dblclick();
    else await resize.press(key);
    await expect(resize).toHaveAttribute('aria-valuenow', { Home: '200', End: '480', reset: '248' }[key]!);
    const layout = await footer.evaluate((element) => {
      const centers = [...element.children].map((item) => {
        const box = item.getBoundingClientRect();
        return Math.round(box.top + box.height / 2);
      });
      return {
        rows: new Set(centers).size,
        height: element.clientHeight,
        overflow: element.scrollWidth > element.clientWidth,
      };
    });
    expect(layout.rows).toBe(1);
    expect(layout.height).toBeLessThan(60);
    expect(layout.overflow).toBe(false);
    expect(await capacity.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  await page.locator('[data-n5-sidebar-hide]').click();
  await expect(footer).toBeHidden();
  await page.locator('[data-n5-sidebar-show]').click();
  await guide.click();
  await expect(page.locator('[data-n5-guide]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-n5-guide]')).toBeHidden();
  await footer.getByText(data.user.name).click();
  await expect(page).toHaveURL('/settings');
  await page.goBack();
  await settings.click();
  await expect(page).toHaveURL('/settings');
});
