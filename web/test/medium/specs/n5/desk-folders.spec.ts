import { Route } from '#lib/route.ts';
import { expect, test } from '#test/medium/fixtures.ts';

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('desktop opens the library and keeps its tree, cards and breadcrumbs on one real path', async ({ page }) => {
  const root = '/data/library/admin';
  const photo = root + '/IMAGE';
  const video = root + '/VIDEO';
  await page.route('**/api/view/folder/unique-paths*', (route) =>
    route.fulfill({
      json: [photo + '/1/1-01', photo + '/2022', photo + '/2026', video + '/2021', video + '/2024'],
    }),
  );
  await page.goto(Route.folders());
  const bar = page.locator('[data-n5-pathbar]');
  const cards = page.locator('[data-n5-tree-cards]');
  const row = (path: string) => page.locator(`[data-n5-tree-row="${path}"]`);
  await expect(bar.locator('nav')).toHaveText('Photo library');
  await expect(bar.locator('input')).toHaveValue(root);
  await expect(row(root)).toHaveAttribute('aria-current', 'page');
  await expect(row(root).locator('button')).toHaveAttribute('aria-expanded', 'true');
  await expect(row(photo)).toBeVisible();
  await expect(cards.locator('b')).toHaveText(['Photos', 'Videos']);
  await expect(cards.locator('small')).toHaveText(['3 subfolders · 2022–2026', '2 subfolders · 2021–2024']);

  const labelsFit = await cards
    .locator('small')
    .evaluateAll((labels) => labels.every((item) => item.scrollWidth <= item.clientWidth));
  expect(labelsFit).toBe(true);
  await row(root).locator('button').click();
  await expect(row(photo)).toHaveCount(0);
  await cards.getByText('Photos', { exact: true }).click();
  await expect(page).toHaveURL(Route.folders({ path: photo }));
  await expect(row(photo)).toHaveAttribute('aria-current', 'page');
  await expect(row(photo + '/2022')).toBeVisible();
  await expect(bar.locator('input')).toHaveValue(photo);
  await expect(bar.locator('[aria-current]')).toHaveText('Photos');
  await expect(cards.locator('b')).toHaveText(['unknown_date', '2022', '2026']);
  await expect(row(photo + '/1/1-01')).toHaveText('unknown_date');
  await expect(cards.locator('a').first()).toHaveAttribute('href', Route.folders({ path: photo + '/1/1-01' }));

  await row(video).click();
  await expect(cards.locator('b')).toHaveText(['2021', '2024']);
  await bar.getByText('Photo library').click();
  await expect(row(root)).toHaveAttribute('aria-current', 'page');
  await page.goBack();
  await expect(row(video)).toHaveAttribute('aria-current', 'page');
  await bar.locator('a[aria-label="to_parent"]').click();
  await expect(bar.locator('input')).toHaveValue(root);
});

test('custom media-named folders keep their names and phones keep the original folder picker', async ({ page }) => {
  const root = '/mnt/Family';
  await page.route('**/api/view/folder/unique-paths*', (route) =>
    route.fulfill({ json: [root + '/IMAGE', root + '/VIDEO'] }),
  );
  await page.goto(Route.folders({ path: root }));
  const cards = page.locator('[data-n5-tree-cards]');
  await expect(cards.locator('b')).toHaveText(['IMAGE', 'VIDEO']);
  const size = page.viewportSize();
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(cards).toBeHidden();
    await expect(page.locator('[data-n5-pathbar]')).toBeHidden();
    const image = page.getByRole('link', { name: 'IMAGE', exact: true });
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute('href', Route.folders({ path: root + '/IMAGE' }));
  } finally {
    if (size) {
      await page.setViewportSize(size);
    }
  }
});
