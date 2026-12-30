import { expect, test } from '#test/medium/fixtures.ts';
import type { Page } from '@playwright/test';
import { fingers, go, phoneWithLens } from './lens-phone.ts';

const ringCenter = async (phone: Page) => {
  const total = (await phone.locator('[data-n5-rings] .n5-ring-total').boundingBox())!;
  return { x: total.x + total.width / 2, y: total.y + total.height / 2 };
};

test('hold a phone ring, scrub across other years, then tap the center to view the selected picture', async ({
  page,
  data,
}) => {
  // Sixteen tight bands with all seasons represented, without loading a full library.
  const assets = data.addTimeline({
    months: Array.from({ length: 16 * 12 }, (_, i) => ({
      year: 2011 + Math.floor(i / 12),
      month: (i % 12) + 1,
      distribution: 'sparse',
      pattern: 'sparse-scattered',
    })),
  });
  for (const asset of assets) {
    asset.exifInfo = { ...asset.exifInfo, city: 'Hefei' };
  }
  const phone = await phoneWithLens(page, assets, { touch: true });
  try {
    await go(phone, 'rings');
    const center = await ringCenter(phone);
    const hint = (await phone.locator('[data-n5-rings] .hint').boundingBox())!;
    const labelsBottom = await phone
      .locator('[data-n5-ring-year], [data-n5-rings] .n5-ring-month')
      .evaluateAll((labels) => Math.max(...labels.map((label) => label.getBoundingClientRect().bottom)));
    const tabbar = (await phone.locator('[data-n5-tabbar]').boundingBox())!;
    expect(hint.y).toBeGreaterThan(labelsBottom + 4);
    expect(hint.y + hint.height).toBeLessThan(tabbar.y);
    const outer = center.x - 34;
    const cdp = await phone.context().newCDPSession(phone);
    const preview = phone.locator('[data-n5-ring-preview]');
    const start = { x: center.x, y: center.y - outer, id: 1 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
    await expect(preview).toContainText('Hefei');
    const first = await preview.getAttribute('data-n5-ring-preview');
    const year = assets[0].localDateTime.slice(0, 4);
    await expect(preview).toHaveAttribute('data-n5-ring-year-focus', year);
    // A quarter-turn, drifting four bands towards the center.
    const end = { x: center.x + outer - 31, y: center.y, id: 1 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [end] });
    await expect(preview).not.toHaveAttribute('data-n5-ring-preview', first!);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(preview).toContainText('Hefei');
    await expect(preview).toHaveAttribute('data-n5-ring-year-focus', year);
    const id = await preview.getAttribute('data-n5-ring-preview');
    const asset = assets.find((candidate) => candidate.id === id)!;
    await expect(preview).toContainText(asset.localDateTime.slice(0, 10).replaceAll('-', '.'));
    await expect(phone.locator('[data-n5-lens="rings"]')).toBeVisible();
    const touch = await fingers(phone);
    await touch.tap(center);
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    expect(new URL(phone.url()).pathname).toContain(id);
  } finally {
    await phone.close();
  }
});

test('a second touch releases the preview, a short tap still unfolds a year', async ({ page, data }) => {
  const phone = await phoneWithLens(page, data.addTimeline({ years: 3 }), { touch: true });
  try {
    await go(phone, 'rings');
    const center = await ringCenter(phone);
    const cdp = await phone.context().newCDPSession(phone);
    const first = { x: center.x, y: center.y - center.x + 34, id: 1 };
    const second = { ...first, x: center.x + 40, id: 2 };
    const preview = phone.locator('[data-n5-ring-preview]');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [first] });
    await expect(preview).toBeVisible();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [first, second] });
    await expect(preview).toHaveCount(0);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(phone.locator('[data-n5-lens="rings"]')).toBeVisible();
    const touch = await fingers(phone);
    await touch.tap(first);
    await expect(phone.locator('[data-n5-lens="year"]')).toBeVisible();
  } finally {
    await phone.close();
  }
});

test('phone details locate the original picture even when it is not a ring sample', async ({ page, data }) => {
  const assets = data.addTimeline({ years: 3 });
  const years = [...new Set(assets.map((asset) => Number(asset.localDateTime.slice(0, 4))))].toSorted((a, b) => a - b);
  const phone = await phoneWithLens(page, assets, { touch: true });
  try {
    await phone.route('**/api/n5/assets/*/info', (route) =>
      route.fulfill({ json: { years, copies: { disk: 1, sha1: null, check: 'ok', backups: [], source: null } } }),
    );
    const thumbnail = phone.locator('#asset-grid [data-asset-id]').first();
    const id = await thumbnail.getAttribute('data-asset-id');
    await thumbnail.click();
    await phone.getByTestId('asset-viewer-navbar-actions').getByRole('button', { name: 'info', exact: true }).click();
    await phone.locator('[data-n5-info-ring]').click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toHaveCount(0);
    await expect(phone.locator('[data-n5-lens="rings"]')).toBeVisible();
    await expect(phone.locator('[data-n5-ring-preview]')).toHaveAttribute('data-n5-ring-preview', id!);
    await expect(phone.locator('[data-n5-ring-preview]')).toContainText(
      assets
        .find((asset) => asset.id === id)!
        .localDateTime.slice(0, 10)
        .replaceAll('-', '.'),
    );
  } finally {
    await phone.close();
  }
});

test('a two-finger spread takes over a held ring and zooms to the year', async ({ page, data }) => {
  const phone = await phoneWithLens(page, data.addTimeline({ years: 3 }), { touch: true });
  try {
    await go(phone, 'rings');
    const center = await ringCenter(phone);
    const cdp = await phone.context().newCDPSession(phone);
    const at = (x: number, id: number) => ({ x: center.x + x, y: center.y - center.x + 35, id });
    const preview = phone.locator('[data-n5-ring-preview]');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at(-18, 1)] });
    await expect(preview).toBeVisible();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at(-18, 1), at(18, 2)] });
    for (const dx of [24, 32, 42, 50]) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at(-dx, 1), at(dx, 2)] });
    }
    await expect(preview).toHaveCount(0);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(phone.locator('[data-n5-lens="year"]')).toBeVisible();
    await expect(phone.getByTestId('lens-layer')).toHaveCount(0);
  } finally {
    await phone.close();
  }
});
