import type { FootageItem } from '#lib/n5/footage/footage-filter.ts';
import type { LibrarySetConditions } from '#lib/n5/library/library-set.svelte.ts';
import { Route } from '#lib/route.ts';
import { MockData } from '#test/common/data.ts';
import { factory } from '#test/common/factories.ts';
import { expect, test } from '#test/medium/fixtures.ts';
import { AssetTypeEnum } from '@immich/sdk';
import { overviewOf } from './lens-phone.ts';

test.afterEach(async ({ page, viewport }) => {
  // The next spec shares this page. Do not leave its virtual timeline in the narrow layout.
  if (viewport) await page.setViewportSize(viewport);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('desktop filters open over the current photos and update the timeline in place', async ({ page, data }) => {
  const clips: FootageItem[] = [
    { width: 3840, height: 2160, fps: 60, color: 'hlg' as const, durationMs: 9000, takenAt: '2024-02-10' },
    { width: 1920, height: 1080, fps: 30, color: 'sdr' as const, durationMs: 65_000, takenAt: '2024-01-08' },
  ].map((clip) => ({
    ...clip,
    id: crypto.randomUUID(),
    camera: 'X-T50',
    rating: null,
    collectionIds: [],
    folder: '',
    dir: '',
    size: null,
    takenAt: clip.takenAt + 'T12:00:00.000Z',
  }));
  const assets = [
    factory.asset({ fileCreatedAt: '2024-01-05T00:00:00.000Z' }),
    ...clips.map(({ id, takenAt, width, height, durationMs }) =>
      factory.asset({
        id,
        fileCreatedAt: takenAt,
        type: AssetTypeEnum.Video,
        width,
        height,
        duration: durationMs,
        isFavorite: id === clips[0].id,
      }),
    ),
  ];
  data.addAssets(assets);
  await page.route('**/api/n5/me/settings', (route) =>
    route.fulfill({ json: { mode: 'light', accent: [212, 150, 63], pinned: [], lensPhotos: true } }),
  );
  await page.route('**/api/n5/library/videos', (route) => route.fulfill({ json: clips }));
  await page.route('**/api/n5/library/filter', (route) =>
    route.fulfill({
      json: {
        cameras: [
          { value: 'X-T50', photos: 0, videos: 2 },
          { value: 'EOS R5', photos: 1, videos: 0 },
        ],
        months: [
          { value: '2024-02', photos: 0, videos: 1 },
          { value: '2024-01', photos: 1, videos: 1 },
          ...Array.from({ length: 12 }, (_, index) => ({
            value: '2023-' + String(index + 1).padStart(2, '0'),
            photos: 1,
            videos: 0,
          })),
        ],
        assetIds: null,
      },
    }),
  );

  // Serve the actual subset selected by each request, so a stale grid cannot pass on URL changes alone.
  const posted: LibrarySetConditions[] = [];
  const sets = new Map<string, MockData>();
  await page.route('**/api/n5/library/set', (route) => {
    const conditions = route.request().postDataJSON() as LibrarySetConditions;
    posted.push(conditions);
    const { types, ids, cameras, marks } = conditions;
    const rows = assets.filter(({ id, type, isFavorite }) => {
      const video = type === AssetTypeEnum.Video;
      return (
        (!types || types.includes(video ? 'video' : 'photo')) &&
        (!ids || ids.includes(id)) &&
        (!cameras || cameras.includes(video ? 'X-T50' : 'EOS R5')) &&
        (!marks?.includes('fav') || isFavorite)
      );
    });
    const key = posted.length.toString(16).padStart(32, '0');
    sets.set(key, new MockData().addAssets(rows));
    const videos = rows.filter(({ type }) => type === AssetTypeEnum.Video).length;
    return route.fulfill({
      json: { key, count: rows.length, photos: rows.length - videos, videos, years: [2024], relax: [] },
    });
  });
  await page.route('**/api/n5/timeline/bucket*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    const set = sets.get(params.get('set')!)!;
    const month = params.get('timeBucket');
    return route.fulfill({ json: month ? set.timeBucket(month) : set.timeBuckets() });
  });
  await page.route('**/api/n5/lens/overview*', (route) => {
    const key = new URL(route.request().url()).searchParams.get('set');
    return route.fulfill({ json: overviewOf(key ? sets.get(key)!.timelineAssets() : assets) });
  });

  await page.goto(Route.photos());
  const grid = page.locator('#asset-grid [data-asset-id]');
  const toggle = page.locator('[data-n5-desk-filter-toggle]');
  const panel = page.locator('[data-n5-desk-filters]');
  const facet = (key: string) => panel.locator(`[data-n5-filter="${key}"]`);
  const menu = (key: string) => panel.locator(`[data-n5-filter-menu="${key}"]`);
  await expect(page.locator('[data-n5-focal-level="all"]')).toHaveAttribute('aria-checked', 'true');
  await expect(grid).toHaveCount(3);
  await expect(panel).toBeHidden();
  await toggle.click();
  await expect(panel).toBeVisible();
  await expect(page).toHaveURL(Route.photos());
  await expect(grid.first()).toBeVisible();
  for (const key of ['camera', 'resolution', 'fps', 'color', 'duration', 'month']) {
    await expect(facet(key)).toBeVisible();
  }
  await facet('month').click();
  await panel.locator('[data-n5-desk-find]').fill('2024-02');
  await expect(menu('month').getByRole('menuitemcheckbox')).toHaveCount(1);
  await facet('duration').click();
  await expect(menu('duration').getByText('Under 10 s')).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(menu('duration')).toBeHidden();
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  expect(posted).toHaveLength(0);

  const search = page.locator('[data-n5-desk-search] input');
  await search.fill('2024');
  await search.press('Enter');
  const when = [{ from: '2024-01-01', to: '2024-12-31' }];
  await expect.poll(() => posted.at(-1)).toEqual({ when });
  await toggle.click();
  await facet('camera').click();
  await menu('camera').getByRole('menuitemcheckbox', { name: /X-T50/ }).click();
  await expect.poll(() => posted.at(-1)).toEqual({ when, cameras: ['X-T50'] });
  await expect(grid).toHaveCount(2);
  await page.keyboard.press('Escape');
  await facet('resolution').click();
  await menu('resolution').getByRole('menuitemcheckbox', { name: /4K/ }).click();
  await expect(grid).toHaveCount(1);
  await expect(grid).toHaveAttribute('data-asset-id', clips[0].id);
  await page.keyboard.press('Escape');
  await panel.locator('[data-n5-desk-kind="video"]').click();
  await expect.poll(() => posted.at(-1)?.types).toEqual(['video']);
  await panel.locator('[data-n5-desk-favorite]').click();
  await expect
    .poll(() => posted.at(-1))
    .toEqual({
      when,
      cameras: ['X-T50'],
      ids: [clips[0].id],
      types: ['video'],
      marks: ['fav'],
    });
  await panel.locator('[data-n5-desk-filter-done]').click();
  await expect(panel).toBeHidden();
  await expect(page.locator('[data-n5-desk-filter-count]')).toBeVisible();
  const url = new URL(page.url());
  expect(url.pathname).toBe(Route.photos());
  expect(url.searchParams.get('camera')).toBe('X-T50');
  expect(url.searchParams.get('resolution')).toBe('4k');
  expect(url.searchParams.get('mark')).toBe('fav');
  expect(url.searchParams.get('q')).toContain('2024');
  await toggle.click();
  await expect(facet('resolution')).toContainText('4K');
  await expect(panel.locator('[data-n5-desk-favorite]')).toHaveAttribute('aria-pressed', 'true');
  await page.setViewportSize({ width: 850, height: 520 });
  const searchBox = await page.locator('[data-n5-desk-search]').boundingBox();
  const button = await toggle.boundingBox();
  expect(button!.x + button!.width).toBeLessThanOrEqual(searchBox!.x + searchBox!.width);
  await panel.locator('[data-n5-desk-filter-clear]').click();
  await expect(page).toHaveURL(`${Route.photos()}?q=2024`);
  await expect(grid).toHaveCount(3);
  await expect(panel).toBeVisible();
  await page.locator('[data-n5-topbar]').click({ position: { x: 5, y: 5 } });
  await expect(panel).toBeHidden();
});
