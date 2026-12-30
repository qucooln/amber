import { LoginResponseDto } from '@immich/sdk';
import { expect, test } from '@playwright/test';
import { utils } from 'src/utils.js';

test.describe('Websocket', () => {
  let admin: LoginResponseDto;

  test.beforeAll(async () => {
    utils.initSdk();
    await utils.resetDatabase();
    admin = await utils.adminSetup();
  });

  for (const [family, host] of [
    ['ipv4', '127.0.0.1'],
    ['ipv6', '[::1]'],
  ]) {
    test(`connects using ${family}`, async ({ page, context }) => {
      await utils.setAuthCookies(context, admin.accessToken, host);
      let receivedVersion = false;
      page.on('websocket', (socket) => {
        const url = new URL(socket.url());
        if (url.hostname === host && url.pathname.startsWith('/api/socket.io')) {
          socket.on('framereceived', ({ payload }) => {
            if (payload.toString().includes('"on_server_version"')) {
              receivedVersion = true;
            }
          });
        }
      });

      await page.goto(`http://${host}:2285/`);
      await expect.poll(() => receivedVersion).toBe(true);
    });
  }
});
