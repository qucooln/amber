import { expect, test } from '#test/medium/fixtures.ts';
import { overviewOf, type Seeded } from './lens-phone.ts';

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('Cmd K uses the search field, with inline commands, suggestions, relaxation and history', async ({
  page,
  data,
}) => {
  const assets = data.addTimeline({ years: 2 }) as unknown as Seeded;
  const posted: string[] = [];
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('**/api/n5/me/settings', (route) =>
    route.fulfill({ json: { mode: 'light', accent: [212, 150, 63], pinned: [], lensPhotos: true } }),
  );
  await page.route('**/api/n5/library/vocab', (route) =>
    route.fulfill({ json: { places: [{ name: 'Paris', kind: 'city', count: 3 }], people: [] } }),
  );
  await page.route('**/api/n5/library/filter', (route) =>
    route.fulfill({ json: { cameras: [], months: [], assetIds: null } }),
  );
  await page.route('**/api/n5/library/set', (route) => {
    const conditions = route.request().postDataJSON() as { text?: string };
    posted.push(JSON.stringify(conditions));
    const count = conditions.text ? 0 : assets.length;
    return route.fulfill({
      json: {
        key: posted.length.toString().padStart(32, '0'),
        count,
        photos: count,
        videos: 0,
        years: count ? [2023, 2024] : [],
        relax: count ? [] : [{ field: 'text', count: assets.length }],
      },
    });
  });
  await page.route('**/api/n5/lens/overview*', (route) => route.fulfill({ json: overviewOf(assets) }));
  await page.route('**/api/n5/timeline/bucket*', (route) =>
    route.fallback({ url: route.request().url().replace('/api/n5/timeline/', '/api/timeline/') }),
  );
  await page.goto('/photos');
  await page.waitForSelector('#asset-grid [data-asset-id]');
  const search = page.locator('[data-n5-desk-search] > input');
  const panel = page.locator('[data-n5-desk-filters]');
  for (const key of ['Meta+k', 'Control+k', '/']) {
    await page.keyboard.press(key);
    await expect(search).toBeFocused();
    await expect(panel.locator('[data-n5-desk-help]')).toBeVisible();
    await expect(page.locator('dialog[open], [role=dialog][aria-modal=true]')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
  }
  await search.click();
  await search.fill('>photos');
  await expect(panel.locator('[data-n5-desk-commands] :is(a, button)').first()).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(search).toHaveValue('');
  await expect(panel).toBeVisible();
  expect(posted).toHaveLength(0);
  await search.fill('Paris sunset');
  const relax = panel.locator('[data-n5-desk-relax="text"]');
  await expect(relax).toContainText('sunset');
  await relax.click();
  await expect(panel.locator('[data-n5-desk-preview]')).toContainText('2023–2024');
  await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('Paris');
  await search.focus();
  await search.press('Enter');
  await expect(panel).toBeHidden();
  await page.locator('[data-n5-desk-search] > button').first().click();
  await expect(panel.locator('[data-n5-desk-recent]')).toContainText('Paris');
  await panel.locator('[data-n5-desk-recent]').getByText('Paris', { exact: true }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('Paris');
  await page.locator('[data-n5-topbar]').click({ position: { x: 5, y: 5 } });
  await expect(panel).toBeHidden();

  // A full-width prefix from a Chinese keyboard works alongside the existing photo query.
  await page.keyboard.press('Meta+k');
  await search.fill('＞albums');
  await expect(panel.locator('[data-n5-desk-commands] :is(a, button)').first()).toContainText(/albums/i);
  await search.press('Enter');
  await expect(page).toHaveURL(/\/albums$/);
  await expect(panel).toBeHidden();
  await page.keyboard.press('Meta+k');
  await expect(search).toBeFocused();
  await expect(page.locator('dialog[open], [role=dialog][aria-modal=true]')).toHaveCount(0);
});
