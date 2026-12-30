import { expect, test } from '#test/medium/fixtures.ts';
import { fingers, phoneWithLens, type Seeded } from './lens-phone.ts';

// n5: on a phone the info is the design's card: the date as its title, the camera and beside
// it the little rings (the photo's year and where in it), the place, the file and its copies (lib/n5/viewer/info; the
// server: server/src/n5/info, played here by a route)

const info = {
  years: [2022, 2023, 2024, 2025],
  copies: {
    disk: 1,
    sha1: 'ab',
    check: 'ok',
    source: 'icloud',
    backups: [{ disk: 2, offsite: false, done: true, last: '2026-12-09T18:30:02Z', next: null, stale: false }],
  },
};

test('on a phone the info is the design’s card, over the photos page, and a drag down closes it', async ({
  page,
  data,
}) => {
  const assets = data.addTimeline({ years: 3 });
  for (const asset of assets) {
    Object.assign(asset.exifInfo ?? {}, {
      make: 'Apple',
      model: 'iPhone 13 Pro',
      lensModel: 'iPhone 13 Pro back triple camera 5.7mm f/1.5',
      focalLength: 5.7,
      fNumber: 1.5,
      exposureTime: '1/120',
      iso: 50,
      city: 'Vík',
      country: 'Iceland',
      latitude: 63.81,
      longitude: -21.22,
    });
  }
  const asked: string[] = [];
  await page.context().route('**/api/n5/assets/*/info', (route) => {
    asked.push(new URL(route.request().url()).pathname);
    return route.fulfill({ json: info });
  });
  const phone = await phoneWithLens(page, assets as unknown as Seeded, { touch: true });
  try {
    const finger = await fingers(phone);
    const thumbnail = phone.locator('#asset-grid [data-asset-id]').first();
    const id = await thumbnail.getAttribute('data-asset-id');
    await thumbnail.click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    // the viewer is over the photos page: its floating title and ruler under it too
    await expect(phone.locator('[data-n5-user-area]')).toHaveCSS('isolation', 'isolate');

    await phone.getByTestId('asset-viewer-navbar-actions').getByRole('button', { name: 'info', exact: true }).click();
    const card = phone.locator('[data-n5-phone-info]');
    await expect(card).toBeVisible();
    expect(asked).toEqual([`/api/n5/assets/${id}/info`]);

    const viewed = assets.find((asset) => asset.id === id)!;
    const year = viewed.localDateTime.slice(0, 4);
    await expect(card.locator('[data-n5-info-date]')).toContainText(year);
    await expect(card.locator('[data-n5-info-camera]')).toContainText('Apple iPhone 13 Pro');
    await expect(card.locator('[data-n5-info-camera]')).toContainText('Back camera · 5.7 mm');
    await expect(card.locator('[data-n5-info-camera]')).toContainText('ƒ/1.5 · 1/120 s · ISO 50');
    // the little rings: a ring a year, the photo's year with the dot
    await expect(card.locator('[data-n5-info-rings] path')).toHaveCount(4);
    await expect(card.locator('[data-n5-info-ring-dot]')).toHaveCount(1);
    await expect(card.locator('[data-n5-info-ring]')).toContainText(year);
    await expect(card.locator('[data-n5-info-place]')).toContainText('Vík · Iceland');
    await expect(card.locator('[data-n5-info-place]')).toContainText('63.81°N 21.22°W');
    await expect(card.locator('[data-n5-info-file]')).toContainText(viewed.originalFileName);
    await expect(card.locator('[data-n5-info-copies]')).toContainText(
      'Original on disk 1 + backup on disk 2 · 2 copies · checksum matches',
    );
    await expect(card.locator('[data-n5-info-copies]')).toContainText('from iCloud · no off-site copy');
    await expect(card.locator('[data-n5-info-copies] [data-tone]')).toHaveAttribute('data-tone', 'good');

    // its top dragged down a little: it comes back; further: it closes
    const head = (await card.locator('[data-n5-info-head]').boundingBox())!;
    const x = head.x + head.width / 2;
    const y = head.y + head.height / 2;
    await finger.swipe({ x, y }, { x, y: y + 40 }, 10);
    await phone.waitForTimeout(400);
    await expect(card).toBeVisible();
    await finger.swipe({ x, y }, { x, y: y + 200 }, 10);
    await expect(phone.locator('[data-n5-detail-panel]')).toHaveCount(0);
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
  } finally {
    await phone.close();
  }
});
