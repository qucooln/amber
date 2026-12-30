import { Route } from '#lib/route.ts';
import { factory } from '#test/common/factories.ts';
import { expect, test } from '#test/medium/fixtures.ts';

test('arrow keys move between the assets of a duplicate group', async ({ page, data, app }) => {
  const [first, second] = [factory.asset(), factory.asset()];
  const photoPath = (id: string) => Route.duplicatesUtility() + Route.viewAsset({ id });
  data.addDuplicates([first, second]);
  await page.goto(Route.duplicatesUtility());

  await app.duplicates.viewButton.first().click();
  await expect(app.viewer.root).toBeVisible();
  await expect(page).toHaveURL((url) => url.pathname === photoPath(first.id));

  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL((url) => url.pathname === photoPath(second.id));
  await page.keyboard.press('ArrowLeft');
  await expect(page).toHaveURL((url) => url.pathname === photoPath(first.id));
});
