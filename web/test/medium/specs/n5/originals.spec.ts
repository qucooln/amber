import { IPAD_HVCC, makeDng, makeHeic } from '#lib/n5/original/test-files.ts';
import { Route } from '#lib/route.ts';
import { factory } from '#test/common/factories.ts';
import { expect, test } from '#test/medium/fixtures.ts';
import type { Page, Route as Routed } from '@playwright/test';

// n5 (lib/n5/original): on a computer at home the viewer goes on from a photo's preview to its original by itself; a
// DNG shows the JPEG it carries, a HEIC its own HEVC where the browser can decode it (this Chromium cannot: the
// preview stays, nothing shows broken). Away from home, as upstream.

// a 16 × 12 JPEG of one colour
const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYwLjMxLjEwMgD/2wBDAAgICAkICQsLCwsLCw0MDQ0NDQ0NDQ0NDQ0ODg4REREODg4NDQ4OEBARERITEhERERETExQUFBgYFxccHB0iIin/xABLAAEBAAAAAAAAAAAAAAAAAAAABQEBAAAAAAAAAAAAAAAAAAAABhABAAAAAAAAAAAAAAAAAAAAABEBAAAAAAAAAAAAAAAAAAAAAP/AABEIAAwAEAMBIgACEQADEQD/2gAMAwEAAhEDEQA/AJ4BcIv/2Q==',
  'base64',
);

const atHome = (page: Page) => page.route('**/api/n5/me/network', (route) => route.fulfill({ json: { lan: true } }));

// an original as the server sends it: a range when one is asked for
const serveOriginal = (page: Page, id: string, bytes: Uint8Array, contentType: string) => {
  const requests: string[] = [];
  const handler = (route: Routed) => {
    const range = /bytes=(\d+)-(\d+)/.exec(route.request().headers().range ?? '');
    requests.push(range ? range[0] : 'all');
    if (range) {
      const start = Number(range[1]);
      const end = Math.min(Number(range[2]), bytes.length - 1);
      return route.fulfill({
        status: 206,
        body: Buffer.from(bytes.subarray(start, end + 1)),
        headers: { 'Content-Range': `bytes ${start}-${end}/${bytes.length}`, 'Content-Type': contentType },
      });
    }
    return route.fulfill({ status: 200, body: Buffer.from(bytes), contentType });
  };
  return { requests, ready: page.route(new RegExp(`/api/assets/${id}/original`), handler) };
};

test.describe('originals on a computer at home', () => {
  // the page is shared between the tests: what these routes answer is for these tests only
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('a photo goes on from its preview to its original by itself', async ({ page, data, app }) => {
    await atHome(page);
    const asset = factory.asset();
    data.addAssets(asset);
    await page.goto(Route.viewAsset({ id: asset.id }));
    await expect(app.viewer.image('original')).toHaveAttribute('src', /original/);
  });

  test('a DNG shows the JPEG it carries, cut from the file', async ({ page, data, app }) => {
    await atHome(page);
    const asset = factory.asset({ originalFileName: 'IMG_1.DNG', originalMimeType: 'image/x-adobe-dng' });
    data.addAssets(asset);
    const original = serveOriginal(page, asset.id, makeDng(JPEG), 'image/dng');
    await original.ready;
    await page.goto(Route.viewAsset({ id: asset.id }));
    await expect(app.viewer.image('original')).toHaveAttribute('src', /^blob:/);
    await expect(app.viewer.image('original')).toHaveAttribute('data-n5-original', 'jpeg');
    // the directories, then the JPEG: never the whole file
    expect(original.requests).toEqual(['bytes=0-65535', `bytes=${4096 + 2 * JPEG.length}-${4095 + 3 * JPEG.length}`]);
  });

  test('a HEIC this browser cannot decode stays at its preview, nothing broken', async ({ page, data, app }) => {
    await atHome(page);
    const asset = factory.asset({ originalFileName: 'IMG_2.HEIC', originalMimeType: 'image/heic' });
    data.addAssets(asset);
    const heic = makeHeic({
      columns: 2,
      rows: 1,
      tileWidth: 64,
      tileHeight: 64,
      width: 100,
      height: 64,
      tiles: [new Uint8Array([0, 0, 0, 2, 1, 2]), new Uint8Array([0, 0, 0, 2, 1, 2])],
      hvcC: IPAD_HVCC,
    });
    const original = serveOriginal(page, asset.id, heic, 'image/heic');
    await original.ready;
    await page.goto(Route.viewAsset({ id: asset.id }));
    await expect.poll(() => original.requests).toEqual(['all']);
    await expect(app.viewer.image('preview')).toHaveAttribute('src', /.+/);
    await page.waitForTimeout(500);
    await expect(app.viewer.image('preview')).toBeVisible();
    await expect(app.viewer.image('original')).toHaveCount(0);
    await expect(page.locator('[data-n5-original="canvas"]')).toBeHidden();
  });
});

test.describe('away from home', () => {
  test('a photo stays at its preview until zoomed in, as upstream', async ({ page, data, app }) => {
    // (the page is shared between the tests: the ones above told it it was at home)
    await page.route('**/api/n5/me/network', (route) => route.fulfill({ json: { lan: false } }));
    const asset = factory.asset();
    data.addAssets(asset);
    await page.goto(Route.viewAsset({ id: asset.id }));
    await expect(app.viewer.image('preview')).toHaveAttribute('src', /.+/);
    await page.waitForTimeout(500);
    await expect(app.viewer.image('original')).toHaveCount(0);
  });
});
