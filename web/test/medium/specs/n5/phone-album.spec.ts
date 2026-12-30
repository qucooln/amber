import type { LibrarySetConditions } from '#lib/n5/library/library-set.svelte.ts';
import { Route } from '#lib/route.ts';
import { MockData } from '#test/common/data.ts';
import { factory } from '#test/common/factories.ts';
import { expect, test } from '#test/medium/fixtures.ts';

test('phone album info expands, dismisses over the same album and filters by person ID in that album', async ({
  page,
  data,
}) => {
  const person = factory.person({ name: '林' });
  const first = factory.asset({
    fileCreatedAt: '2025-01-02T00:00:00.000Z',
    people: [person],
    thumbhash: '1QcSHQRnh493V4dIh4eXh1h4kJUI',
  });
  const other = factory.asset({ fileCreatedAt: '2024-01-01T00:00:00.000Z' });
  const album = factory.album({ albumName: 'Outdoors', description: 'Sunday walks' });
  data.addAssets([first, other]).addAlbums(album).addToAlbum(album.id, [first, other]);
  const phone = await page.context().newPage();
  try {
    await phone.setViewportSize({ width: 390, height: 844 });
    const cdp = await phone.context().newCDPSession(phone);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    const posts: LibrarySetConditions[] = [];
    await phone.route('**/api/n5/library/set', (route) => {
      const conditions = route.request().postDataJSON() as LibrarySetConditions;
      posts.push(conditions);
      const count = conditions.people ? 1 : 2;
      return route.fulfill({
        json: { key: 'a'.repeat(32), count, photos: count, videos: 0, years: [2025], relax: [] },
      });
    });
    await phone.route('**/api/n5/library/vocab', (route) => route.fulfill({ json: { places: [], people: [person] } }));
    await phone.route('**/api/n5/library/summary*', (route) =>
      route.fulfill({
        json: {
          count: 2,
          bytes: 1_000_000,
          from: other.fileCreatedAt,
          to: first.fileCreatedAt,
          types: [{ type: 'photo', count: 2 }],
          cameras: [{ key: 'iPhone 15PM', label: 'iPhone 15 Pro Max', count: 2 }],
          places: [{ label: 'Hefei', count: 1 }],
        },
      }),
    );
    const subset = new MockData().addAssets([first]);
    await phone.route('**/api/n5/timeline/bucket*', (route) => {
      const month = new URL(route.request().url()).searchParams.get('timeBucket');
      return route.fulfill({ json: month ? subset.timeBucket(month) : subset.timeBuckets() });
    });
    await phone.goto(Route.viewAlbum(album));
    const open = phone.locator('[data-n5-album-info-open]');
    const sheet = phone.locator('[data-n5-album-sheet]');
    const handle = sheet.locator('[data-n5-album-handle]');
    const pull = async (dy: number) => {
      const box = (await handle.boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + dy, id: 1 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await open.click();
    await expect(sheet).toBeVisible();
    await expect(handle).toHaveAttribute('aria-expanded', 'false');
    expect((await handle.boundingBox())!.y).toBeGreaterThan(320);
    await expect(sheet.locator('[data-n5-album-description]')).toContainText('Sunday walks');
    await expect(sheet.locator('[data-n5-ins-tones]')).toBeVisible();
    await expect(sheet.locator('[data-n5-ins-row="type:photo"]')).toContainText('2');
    await pull(-170);
    await expect(handle).toHaveAttribute('aria-expanded', 'true');
    expect((await handle.boundingBox())!.y).toBeLessThan(110);
    await expect(sheet.locator('[data-n5-album-years]')).toContainText('2024');
    await expect(sheet.locator('[data-n5-album-years] a').first()).toHaveAttribute(
      'href',
      Route.photos() + '?album=' + album.id + '&q=2024',
    );
    await expect(sheet.locator('[data-n5-album-stat="cameras"] a')).toHaveAttribute(
      'href',
      Route.photos() + '?album=' + album.id + '&camera=iPhone+15+Pro+Max',
    );
    await expect(sheet.locator('[data-n5-album-stat="places"] a')).toHaveAttribute(
      'href',
      Route.photos() + '?album=' + album.id + '&place=Hefei',
    );
    await pull(250);
    await expect(sheet).toHaveCount(0);
    await expect(open).toBeVisible();
    await open.click();
    await phone.mouse.click(180, 80);
    await expect(sheet).toHaveCount(0);
    await open.click();
    await handle.click();
    await sheet.locator('[data-n5-album-stat="people"] a').click();
    await expect.poll(() => posts.at(-1)).toMatchObject({ albums: [album.id], people: [person.id] });
    await expect(phone.locator('[data-n5-album-scope="person"]')).toContainText('林');
    await expect(phone.locator('#asset-grid [data-asset-id]')).toHaveCount(1);
    await phone.locator('[data-n5-album-scope="person"] button').click();
    await expect.poll(() => posts.at(-1)).toEqual({ albums: [album.id] });
  } finally {
    await phone.close();
  }
});
