import { Route } from '#lib/route.ts';
import { expect, test } from '#test/medium/fixtures.ts';
import { MaintenanceAction } from '@immich/sdk';

test('restore from onboarding follows the server into maintenance without a reconnect event', async ({
  context,
  page,
  data,
  api,
  app,
  baseURL,
}) => {
  await context.clearCookies();
  data.serverConfig.isInitialized = false;
  await page.goto(baseURL!);
  await page.getByRole('button', { name: 'maintenance_restore_from_backup' }).click();
  await expect.poll(() => api.startDatabaseRestoreFlow.calls.length).toBe(1);
  await expect(page.getByText('server_restarting_description')).toBeVisible();

  data.serverConfig.maintenanceMode = true;
  await expect(app.maintenanceMode.title).toBeVisible();
  await expect(page).toHaveURL((url) => url.pathname === Route.maintenanceMode());
  expect(api.maintenanceLogin).toHaveBeenCalledWith({ body: {} });
  expect(api.startDatabaseRestoreFlow).toHaveBeenCalledWith({});
  expect(api.startDatabaseRestoreFlow.calls).toHaveLength(1);
});

test('shows the restore progress pushed over the websocket', async ({ page, data, api, app }) => {
  data.serverConfig.maintenanceMode = true;
  await page.goto(Route.maintenanceMode());
  await expect(app.maintenanceMode.title).toBeVisible();
  expect(api.maintenanceLogin).toHaveBeenCalledWith({ body: {} });

  await expect(() =>
    api.emit('MaintenanceStatusV1', {
      action: MaintenanceAction.RestoreDatabase,
      active: true,
      progress: 0.5,
      task: 'restore',
    }),
  ).toPass();

  await expect(app.maintenanceMode.restoreTask).toBeVisible();
});
