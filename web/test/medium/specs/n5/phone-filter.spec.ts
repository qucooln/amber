import type { LibrarySetConditions } from '#lib/n5/library/library-set.svelte.ts';
import { Route } from '#lib/route.ts';
import { MockData } from '#test/common/data.ts';
import { factory } from '#test/common/factories.ts';
import { expect, test } from '#test/medium/fixtures.ts';
import { AssetTypeEnum } from '@immich/sdk';
import { overviewOf } from './lens-phone.ts';

test('phone search combines a typed year with favorites, kinds, cameras, dates and video filters', async ({
  page,
  data,
}) => {
  const phone = await page.context().newPage();
  try {
    await phone.setViewportSize({ width: 390, height: 844 });
    const clip = factory.asset({
      fileCreatedAt: '2024-02-18T08:00:00.000Z',
      type: AssetTypeEnum.Video,
      isFavorite: true,
      width: 3840,
      height: 2160,
      duration: 9000,
    });
    const assets = [clip, factory.asset({ fileCreatedAt: '2024-02-11T08:00:00.000Z' })];
    data.addAssets(assets);
    await phone.route('**/api/n5/me/settings', (route) =>
      route.fulfill({ json: { mode: 'dark', accent: [212, 150, 63], pinned: [], lensPhotos: true } }),
    );
    const person = crypto.randomUUID();
    const album = crypto.randomUUID();
    await phone.route('**/api/n5/library/vocab', (route) =>
      route.fulfill({ json: { places: [], people: [{ id: person, name: 'Alex', count: 2 }] } }),
    );
    await phone.route('**/api/n5/library/videos', (route) =>
      route.fulfill({
        json: [
          {
            id: clip.id,
            takenAt: clip.localDateTime,
            width: 3840,
            height: 2160,
            fps: 60,
            durationMs: 9000,
            color: 'sdr',
            camera: 'X-T50',
            rating: null,
            collectionIds: [],
            folder: '',
            dir: '',
            size: null,
          },
        ],
      }),
    );
    const list = (name: (index: number) => string) =>
      Array.from({ length: 12 }, (_, i) => ({ value: name(i), photos: 1, videos: 1 }));
    await phone.route('**/api/n5/library/filter', (route) =>
      route.fulfill({
        json: {
          cameras: list((i) => (i === 0 ? 'X-T50' : 'A' + String(i))),
          months: list((i) => '2024-' + String(i + 1).padStart(2, '0')),
          assetIds: null,
        },
      }),
    );
    const posted: LibrarySetConditions[] = [];
    const sets = new Map<string, MockData>();
    await phone.route('**/api/n5/library/set', (route) => {
      const conditions = route.request().postDataJSON() as LibrarySetConditions;
      posted.push(conditions);
      const key = posted.length.toString(16).padStart(32, '0');
      const rows = conditions.marks?.includes('fav') || conditions.types?.includes('video') ? [clip] : assets;
      sets.set(key, new MockData().addAssets(rows));
      return route.fulfill({
        json: { key, count: rows.length, photos: rows.length - 1, videos: 1, years: [2024], relax: [] },
      });
    });
    await phone.route('**/api/n5/timeline/bucket*', (route) => {
      const params = new URL(route.request().url()).searchParams;
      const selected = sets.get(params.get('set')!)!;
      const month = params.get('timeBucket');
      return route.fulfill({ json: month ? selected.timeBucket(month) : selected.timeBuckets() });
    });
    await phone.route('**/api/n5/lens/overview*', (route) => {
      const key = new URL(route.request().url()).searchParams.get('set');
      return route.fulfill({ json: overviewOf(key ? sets.get(key)!.timelineAssets() : assets) });
    });
    await phone.goto(Route.photos());
    const grid = phone.locator('#asset-grid [data-asset-id]');
    await expect(grid).toHaveCount(2);
    const open = phone.locator('[data-n5-photos-search]');
    const panel = phone.locator('[data-n5-search-panel]');
    const main = panel.locator('[data-n5-search-input]');
    const favorite = panel.locator('[data-n5-phone-favorite]');
    const group = (key: string) => panel.locator(`[data-n5-filter="${key}"]`);
    const choices = (key: string) => panel.locator(`[data-n5-filter-menu="${key}"]`).getByRole('menuitemcheckbox');

    await open.click();
    await expect(panel.locator('[data-n5-phone-kind]')).toHaveCount(3);
    await expect(panel.locator('[data-n5-phone-video-only]')).toHaveText('Video only');
    await main.fill('2024');
    // No Enter before applying the first condition.
    await favorite.click();
    const when = [{ from: '2024-01-01', to: '2024-12-31' }];
    await expect.poll(() => posted.at(-1)).toEqual({ when, marks: ['fav'] });
    await expect(main).toHaveValue('2024');
    await expect(panel.locator('[data-n5-search-found]')).toContainText('1 videos');
    await panel.locator('[data-n5-phone-kind="video"]').click();
    await expect.poll(() => posted.at(-1)?.types).toEqual(['video']);
    for (const [key, term] of [
      ['camera', 'x-t50'],
      ['month', '2024-02'],
    ]) {
      await group(key).click();
      await panel.locator(`[data-n5-phone-find="${key}"]`).fill(term);
      await expect(choices(key)).toHaveCount(1);
      await choices(key).click();
      await expect(choices(key)).toHaveAttribute('aria-checked', 'true');
    }
    await group('resolution').click();
    await choices('resolution').click();
    await expect
      .poll(() => posted.at(-1))
      .toEqual({
        when,
        types: ['video'],
        marks: ['fav'],
        months: ['2024-02'],
        cameras: ['X-T50'],
        ids: [clip.id],
      });
    await expect(panel.locator('[data-n5-phone-filter-count]')).toHaveText('5 filters');
    await panel.locator('[data-n5-phone-filter-clear-key="resolution"]').click();
    await expect(panel.locator('[data-n5-phone-filter-count]')).toHaveText('4 filters');
    await panel.locator('form').getByRole('button', { name: 'Done' }).click();
    await expect(panel).toBeHidden();
    await expect(grid).toHaveCount(1);
    await expect(grid).toHaveAttribute('data-asset-id', clip.id);
    await open.click();
    await expect(favorite).toHaveAttribute('aria-pressed', 'true');
    await panel.locator('[data-n5-phone-filter-clear]').click();
    await expect(main).toHaveValue('2024');
    await expect(phone).toHaveURL(Route.photos() + '?q=2024');
    await expect(grid).toHaveCount(2);

    // An explicit album drill-down can be removed without losing the rest of the scope.
    await phone.goto(Route.photos() + '?' + new URLSearchParams({ album, person, place: 'New York' }).toString());
    await expect(grid).toHaveCount(2);
    await open.click();
    await expect(panel.locator('[data-n5-search-chips]')).toContainText('Alex');
    await panel.getByRole('button', { name: 'Remove New York' }).click();
    await expect.poll(() => posted.at(-1)).toEqual({ albums: [album], people: [person] });
    await expect(panel.locator('[data-n5-search-chips]')).not.toContainText('New York');
  } finally {
    await phone.close();
  }
});
