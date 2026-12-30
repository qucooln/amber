import { Route } from '#lib/route.ts';
import { minimalMp4 } from '#test/common/helpers.ts';
import { expect, test } from '#test/medium/fixtures.ts';
import type { Locator } from '@playwright/test';
import { overviewOf } from './lens-phone.ts';

test.afterEach(async ({ page, viewport }) => {
  await page.evaluate(async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  if (viewport) await page.setViewportSize(viewport);
});

async function expectPlayback(scene: Locator, lutIds: string[]) {
  const current = await scene.getAttribute('data-current');
  await expect(scene.locator('.hero, .tiles .tile.current')).toHaveAttribute('data-id', current!);
  const tiles = scene.locator('.hero, .corner, .tiles .tile[data-id]');
  const read = () =>
    tiles.evaluateAll(
      (items: HTMLElement[], corrected) =>
        items.flatMap((tile) => {
          const { left, right, top, bottom } = tile.getBoundingClientRect();
          if (left >= innerWidth || right <= 0 || top >= innerHeight || bottom <= 0) return [];
          const id = tile.dataset.id!;
          const video = tile.querySelector('video');
          const output = corrected.includes(id) ? tile.querySelector('canvas[data-n5-saver-color]') : video;
          const playing = !!(
            video &&
            !video.paused &&
            !video.error &&
            video.readyState >= 2 &&
            video.currentTime > 0 &&
            video.currentSrc.includes('/assets/' + id + '/') &&
            output &&
            getComputedStyle(output).opacity === '1'
          );
          return { id, playing, time: video?.currentTime ?? 0, duration: video?.duration ?? 0 };
        }),
      lutIds,
    );
  await expect
    .poll(async () => {
      const samples = await read();
      return (
        samples.length > 2 && samples.some(({ id }) => lutIds.includes(id)) && samples.every(({ playing }) => playing)
      );
    })
    .toBe(true);
  const baseline = await read();
  await expect
    .poll(
      async () => {
        const now = await read();
        return baseline
          .filter(({ id, time, duration }) => {
            const sample = now.find((video) => video.id === id);
            if (!sample?.playing) return true;
            const delta = sample.time - time;
            return (delta < 0 ? delta + duration : delta) <= 0.08;
          })
          .map(({ id }) => id);
      },
      { message: 'Every visible tile must advance on its own stream' },
    )
    .toEqual([]);
  await expect(scene).toHaveAttribute('data-current', current!);
  return current!;
}

for (const mode of ['ring', 'wall']) {
  test(`screensaver ${mode} videos keep playing after next, rapid navigation and timed advance`, async ({
    page,
    data,
  }) => {
    test.setTimeout(45_000);
    const assets = data.addTimeline({ years: 4 });
    const photos = assets
      .slice(0, 9)
      .map(({ id, thumbhash }) => [id, '2025-08-06T11:35', false, thumbhash, 640, 480, null, null, 1]);
    const lutIds = [assets[0].id, assets[3].id, assets[6].id];
    const settings = { mode: 'dark', accent: [212, 150, 63], pinned: [], lensPhotos: true };
    await page.route('**/api/n5/me/settings', (route) =>
      route.fulfill({ json: route.request().method() === 'GET' ? settings : {} }),
    );
    const overview = overviewOf(assets);
    await page.route('**/api/n5/lens/overview*', (route) => route.fulfill({ json: overview }));
    await page.route('**/api/n5/assets/*/info', (route) =>
      route.fulfill({
        json: {
          years: overview.rings.map(({ year }) => year),
          copies: { disk: 1, sha1: null, check: 'ok', backups: [], source: null },
        },
      }),
    );
    await page.route('**/api/n5/lens/saver*', (route) => route.fulfill({ json: { photos, albums: [] } }));
    await page.route('**/api/n5/me/cull*', (route) => route.fulfill({ json: {} }));
    await page.route('**/api/n5/assets/*/color', (route) => {
      const assetId = new URL(route.request().url()).pathname.split('/').at(-2)!;
      const name = 'test.cube';
      return route.fulfill({
        json: lutIds.includes(assetId)
          ? { assetId, restorable: true, profile: 'dji-dlog', effectiveLut: name, luts: [name] }
          : null,
      });
    });
    await page.route('**/api/n5/luts/**', (route) =>
      route.fulfill({ body: 'LUT_3D_SIZE 2\n' + '0 1 0\n'.repeat(8), contentType: 'text/plain' }),
    );
    await page.route('**/api/assets/*/original*', (route) =>
      route.fulfill({ body: Buffer.from(minimalMp4), contentType: 'video/mp4' }),
    );
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 1560, height: 920 });
    await page.goto(Route.photos());
    await page.waitForSelector('#asset-grid [data-asset-id]');
    await page.locator('[data-n5-focal-level="rings"]').click();
    await page.locator('[data-n5-ring-saver-start]').click();
    const saver = page.locator('[data-n5-ring-saver]');
    const scene = saver.locator('[data-n5-saver-scene]');
    await expect(scene).toBeVisible();
    if (mode === 'wall') await page.keyboard.press('2');
    await expect(saver.locator('.screen')).toHaveAttribute('data-mode', mode);
    const first = await expectPlayback(scene, lutIds);
    const sides = scene.locator('.corner video');
    if (mode === 'ring') {
      await sides.evaluateAll((videos: HTMLVideoElement[]) => {
        for (const video of videos) {
          video.dataset.initialId = video.closest<HTMLElement>('[data-id]')!.dataset.id;
          const reset = () => delete video.dataset.initialId;
          video.addEventListener('emptied', reset, { once: true });
          video.addEventListener('loadstart', reset, { once: true });
        }
      });
    }
    await page.keyboard.press('ArrowRight');
    await expect(scene).not.toHaveAttribute('data-current', first);
    const second = await expectPlayback(scene, lutIds);
    if (mode === 'ring') {
      const unchanged = await sides.evaluateAll(
        (videos: HTMLVideoElement[], previous) =>
          videos
            .filter((video) => video.closest<HTMLElement>('[data-id]')!.dataset.id !== previous)
            .map((video) => video.dataset.initialId === video.closest<HTMLElement>('[data-id]')!.dataset.id),
        first,
      );
      expect(unchanged.length).toBeGreaterThan(0);
      expect(unchanged.every(Boolean)).toBe(true);
    }
    for (let step = 0; step < 3; step++) await page.keyboard.press('ArrowRight');
    await expect(scene).not.toHaveAttribute('data-current', second);
    const manual = await expectPlayback(scene, lutIds);
    await page.keyboard.press('Tab');
    await saver.locator('.speed').click();
    await saver.locator('.speeds button').first().click();
    await expect(scene).not.toHaveAttribute('data-current', manual);
    await expectPlayback(scene, lutIds);
    await page.keyboard.press('Escape');
    await expect(saver).toHaveCount(0);
  });
}
