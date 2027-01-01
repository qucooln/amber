import { Route } from '#lib/route.ts';
import type { MockData } from '#test/common/data.ts';
import { validThumbhash } from '#test/common/factories.ts';
import { minimalMp4, opaquePng, placeholderImage } from '#test/common/helpers.ts';
import { expect, test } from '#test/medium/fixtures.ts';
import type { Page } from '@playwright/test';
import { overviewOf } from './lens-phone.ts';

const openRings = async (page: Page, data: MockData, videos = false) => {
  const assets = data.addTimeline({ years: 4 });
  for (const asset of assets) {
    asset.exifInfo = { ...asset.exifInfo, city: 'Hefei', country: 'China' };
  }
  const overview = overviewOf(assets);
  const settings = { mode: 'dark', accent: [212, 150, 63], pinned: [], lensPhotos: true };
  await page.route('**/api/n5/me/settings', (route) =>
    route.fulfill({ json: route.request().method() === 'GET' ? settings : {} }),
  );
  await page.route('**/api/n5/lens/overview*', (route) => route.fulfill({ json: overview }));
  await page.route('**/api/n5/lens/saver*', (route) =>
    route.fulfill({
      json: {
        photos: assets.map((item, index) => [
          item.id,
          item.localDateTime.slice(0, 16),
          index < 3,
          item.thumbhash,
          640,
          480,
          'Hefei',
          'China',
          ...(videos ? [1] : []),
        ]),
        albums: [{ id: 'trip', name: 'Trip', assets: assets.slice(1, 5).map((item) => item.id) }],
      },
    }),
  );
  await page.route('**/api/n5/assets/*/info', (route) =>
    route.fulfill({
      json: {
        years: overview.rings.map(({ year }) => year),
        copies: { disk: 1, sha1: null, check: 'ok', backups: [], source: null },
      },
    }),
  );
  await page.route('**/api/n5/me/cull*', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/n5/assets/*/color', (route) =>
    route.fulfill({ body: 'null', contentType: 'application/json' }),
  );
  await page.route('**/api/assets/*/original*', (route) =>
    route.fulfill({ body: Buffer.from(minimalMp4), contentType: 'video/mp4' }),
  );

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1560, height: 920 });
  await page.goto(Route.photos());
  await page.waitForSelector('#asset-grid [data-asset-id]');
  await page.locator('[data-n5-focal-level="rings"]').click();
  const rings = page.locator('[data-n5-rings]');
  const canvas = rings.locator('canvas').first();
  const preview = rings.locator('[data-n5-ring-preview]');
  const caption = rings.locator('[data-n5-ring-caption]');
  await expect(rings.locator('[data-n5-ring-tools]')).toBeVisible();
  await expect(page.getByTestId('lens-layer')).toHaveCount(0);
  const { width, height } = (await canvas.boundingBox())!;
  const center = { x: width / 2, y: height / 2 };
  const outer = { x: center.x, y: center.y - Math.min(center.x - 34, center.y - 40) };

  return { assets, rings, canvas, preview, caption, center, outer };
};

test.afterEach(async ({ page, viewport }) => {
  await page.evaluate(async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  if (viewport) await page.setViewportSize(viewport);
});

test('desktop rings: hover, pin, release, open the year and locate a photo from its inspector', async ({
  page,
  data,
}) => {
  const { assets, rings, canvas, preview, caption, center, outer } = await openRings(page, data);
  const inspector = page.locator('[data-n5-ins-photo]');
  await canvas.hover({ position: outer });
  await expect(caption).toContainText('Hefei');
  await expect(preview.locator('svg path').first()).toBeAttached();
  const id = await preview.getAttribute('data-n5-ring-preview');
  const hovered = assets.find((asset) => asset.id === id)!;
  await expect(inspector).toContainText(hovered.originalFileName);
  await expect(inspector.locator('[data-n5-ins-place]')).toContainText('Hefei');

  await page.keyboard.press('l');
  await canvas.hover({ position: center });
  await expect(rings).toContainText('Pinned');
  await expect(preview).toHaveAttribute('data-n5-ring-preview', hovered.id);
  await expect(caption).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(preview).toHaveCount(0);

  const { x, y } = (await canvas.boundingBox())!;
  await canvas.hover({ position: outer });
  await page.mouse.down();
  await page.mouse.move(x + outer.x + 117, y + outer.y + 17, { steps: 8 });
  await expect(page.locator('[data-n5-marquee-box]')).toHaveCount(0);
  await page.mouse.up();
  await expect(preview).toBeVisible();
  await expect(preview).not.toHaveAttribute('data-n5-ring-preview', hovered.id);
  await expect(page.locator('[data-n5-lens="rings"]')).toBeVisible();
  await canvas.click({ position: outer });
  await expect(page.locator('[data-n5-lens="year"]')).toBeVisible();
  await expect(page.getByTestId('lens-layer')).toHaveCount(0);

  const tile = page.locator('[data-n5-year-grid] [data-lens-id]').first();
  await tile.hover();
  const tileId = await tile.getAttribute('data-lens-id');
  const chosen = assets.find((asset) => asset.id === tileId)!;
  await expect(inspector).toContainText(chosen.originalFileName);
  await inspector.locator('[data-n5-ins-locate]').click();
  await expect(rings.locator('[data-n5-ring-tools]')).toBeVisible();
  await expect(preview).toHaveAttribute('data-n5-ring-preview', chosen.id);
  await expect(caption).toContainText('Hefei');
  await expect(inspector).toContainText(chosen.originalFileName);
});

test('desktop rings: only the screensaver plays photos and Escape returns to the same view', async ({ page, data }) => {
  test.setTimeout(45_000);
  const { rings } = await openRings(page, data);
  const url = page.url();
  const start = page.locator('[data-n5-ring-saver-start]');
  const saver = page.locator('[data-n5-ring-saver]');
  const automatic = saver.locator('[data-n5-ring-auto]');
  const preview = saver.locator('[data-n5-ring-preview]');

  // Stay on the ordinary rings past the first automatic cycle.
  await page.waitForTimeout(11_000);
  await expect(saver).toBeHidden();
  await expect(rings.locator('[data-n5-ring-preview]')).toHaveCount(0);
  await start.click();
  await expect(saver).toBeVisible();
  await expect(automatic).toBeVisible({ timeout: 4000 });
  await expect(preview).toBeVisible();
  await expect(saver.locator('[data-n5-ring-caption]')).toContainText('Hefei');
  const first = await preview.getAttribute('data-n5-ring-preview');

  const exit = saver.locator('.chrome.top');
  await expect(exit).toHaveCSS('opacity', '0');
  await page.mouse.move(100, 100);
  await expect(exit).toHaveCSS('opacity', '1');
  await expect(preview).toHaveAttribute('data-n5-ring-preview', first!);
  await saver.locator('.speed').click();
  await saver.locator('.speeds button').first().click();
  await expect(preview).not.toHaveAttribute('data-n5-ring-preview', first!);
  const second = await preview.getAttribute('data-n5-ring-preview');
  await expect(preview).not.toHaveAttribute('data-n5-ring-preview', second!);
  await page.keyboard.press('Escape');
  await expect(saver).toBeHidden();
  await expect(start).toBeVisible();
  await expect(page).toHaveURL(url);
  await expect(page.locator('[data-n5-lens="rings"]')).toBeVisible();
});

test('screensavers sharpen large photos and the photo under a steady ring hover', async ({ page, data }) => {
  await openRings(page, data);
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      ...page.viewportSize()!,
      mobile: false,
      deviceScaleFactor: 2,
    });
    await page.locator('[data-n5-ring-saver-start]').click();
    const saver = page.locator('[data-n5-ring-saver]');
    const hero = saver.locator('[data-n5-ring-preview]');
    await expect(hero).toBeVisible();
    await page.keyboard.press('Space');

    const expectLargePreviews = async (selector: string) => {
      const tiles = saver.locator(selector);
      await expect(tiles.first()).toBeVisible();
      const large = await tiles.evaluateAll((items: HTMLElement[]) =>
        items.filter((item) => item.clientWidth > 540).map((item) => item.dataset.id),
      );
      expect(large.length).toBeGreaterThan(0);
      for (const id of large) {
        await expect(tiles.locator(`img[src*="/${id}/"][src*="size=preview"]`)).toBeVisible();
      }
    };
    await expectLargePreviews('.corner');

    const current = await hero.getAttribute('data-n5-ring-preview');
    const row = saver.locator('.rings path:not(.active)').first();
    const { x, y, height } = (await row.boundingBox())!;
    await page.mouse.move(x + 8, y + height / 2);
    await expect(hero).not.toHaveAttribute('data-n5-ring-preview', current!);
    const hovered = await hero.getAttribute('data-n5-ring-preview');
    await expect(hero.locator(`img[src*="/${hovered}/"][src*="size=preview"]`)).toBeVisible();
    await expect(saver.locator(`.leader img[src*="/${hovered}/"]`)).toBeVisible();
    await expect(saver.locator('.leader svg, .leader .ray')).toHaveCount(0);

    await page.keyboard.press('2');
    await expectLargePreviews('[data-n5-saver-wall] .tile:not(.current)');
    await page.keyboard.press('Escape');
    await expect(saver).toHaveCount(0);
  } finally {
    await cdp.send('Emulation.clearDeviceMetricsOverride');
    await cdp.detach();
  }
});

test('screensaver rings restore their thumbnails from disk after a reload', async ({ page, data, api }) => {
  await openRings(page, data);
  const focus = crypto.randomUUID();
  const supporting: string[] = [crypto.randomUUID(), crypto.randomUUID()];
  const photos = [focus, ...supporting].map((id, i) => [
    id,
    `2025-08-06T11:3${5 - i}`,
    false,
    validThumbhash,
    640,
    480,
    'Hefei',
    'China',
  ]);
  await page.route('**/api/n5/lens/saver*', (route) => route.fulfill({ json: { photos, albums: [] } }));
  const requests: string[] = [];
  api.on({
    viewAsset: ({ params }) => {
      if (params.size === 'thumbnail' && supporting.includes(params.id)) {
        requests.push(params.id);
        return { body: opaquePng, contentType: 'image/png' };
      }
      return { body: placeholderImage(undefined, params.id), contentType: 'image/svg+xml' };
    },
  });

  const start = page.locator('[data-n5-ring-saver-start]');
  const saver = page.locator('[data-n5-ring-saver]');
  const open = async () => {
    await start.click();
    await expect(saver.locator('[data-n5-ring-preview]')).toHaveAttribute('data-n5-ring-preview', focus);
    await page.keyboard.press('Space');
    await page.waitForFunction(() => !document.fullscreenEnabled || !!document.fullscreenElement);
  };
  await open();
  await expect.poll(() => new Set(requests)).toEqual(new Set(supporting));
  const stored = (ids: string[]) =>
    new Promise<boolean>((resolve) => {
      const request = indexedDB.open('amber-ring-cache');
      request.onsuccess = () => {
        const db = request.result;
        const read = db.transaction('atlases').objectStore('atlases').getAll();
        db.close();
        read.transaction!.oncomplete = () =>
          resolve(
            read.result.some(
              (atlas: { view: string; entries: [string, string][] }) =>
                atlas.view === 'saver' && ids.every((id) => atlas.entries.some(([key]) => key === id)),
            ),
          );
      };
    });
  await expect.poll(() => page.evaluate(stored, supporting)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(saver).toHaveCount(0);
  expect(await page.evaluate(stored, supporting)).toBe(true);

  requests.length = 0;
  await page.reload();
  expect(await page.evaluate(stored, supporting)).toBe(true);
  await page.locator('[data-n5-focal-level="rings"]').click();
  await open();
  await expect
    .poll(() =>
      saver.locator('.tracks canvas').evaluate((canvas: HTMLCanvasElement) => {
        const pixels = canvas.getContext('2d')!.getImageData(0, canvas.height / 2 - 64, 64, 128).data;
        return pixels.some((red, i) => i % 4 === 0 && red < 80 && pixels[i + 1] > 140 && pixels[i + 2] < 110);
      }),
    )
    .toBe(true);
  expect(requests).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(saver).toHaveCount(0);
});

test('screensavers mix independent pans and zooms, pause together and keep the ring portrait still', async ({
  page,
  data,
}) => {
  const { assets } = await openRings(page, data);
  const photos = [
    [1200, 1200],
    [600, 1000],
    [1600, 1000],
    [600, 1000],
    [600, 1000],
    [1600, 1000],
    [1600, 1000],
    [1600, 1000],
    [600, 1000],
  ].map(([width, height], index) => [
    assets[index].id,
    '2025-08-06T11:35',
    false,
    validThumbhash,
    width,
    height,
    null,
    null,
  ]);
  await page.route('**/api/n5/lens/saver*', (route) => route.fulfill({ json: { photos, albums: [] } }));
  await page.locator('[data-n5-ring-saver-start]').click();
  const saver = page.locator('[data-n5-ring-saver]');
  const checkMotion = async (selector: string) => {
    const positions = () =>
      saver.locator(selector).evaluateAll((items: HTMLElement[]) =>
        items.map((item) => {
          const transform = new DOMMatrixReadOnly(getComputedStyle(item).transform);
          return item.dataset.n5SaverMotion === 'zoom'
            ? transform.m11 * 1000
            : item.dataset.n5SaverMotion === 'x'
              ? transform.m41
              : transform.m42;
        }),
      );
    const moved = async (before: number[]) => {
      const now = await positions();
      return (
        now.length === before.length && now.length > 2 && now.every((value, i) => Math.abs(value - before[i]) > 0.1)
      );
    };
    for (const axis of ['x', 'y', 'zoom']) {
      await expect(saver.locator(`${selector}[data-n5-saver-motion="${axis}"]`).first()).toBeVisible();
    }
    const start = await positions();
    await expect.poll(() => moved(start)).toBe(true);
    await page.keyboard.press('Space');
    await expect(saver.locator(selector).first()).toHaveCSS('animation-play-state', 'paused');
    await expect(saver.locator(selector).last()).toHaveCSS('animation-play-state', 'paused');
    await saver.locator(selector).evaluateAll(async (items) => {
      await Promise.all(items.flatMap((item) => item.getAnimations().map((animation) => animation.ready)));
    });
    const paused = await positions();
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );
    expect(await positions()).toEqual(paused);
    await page.keyboard.press('Space');
    await expect.poll(() => moved(paused)).toBe(true);
  };
  const still = saver.locator('.hero .photo img');
  await expect(still).toBeVisible();
  await expect(still).toHaveCSS('animation-name', 'none');
  await expect(still).toHaveCSS('transform', 'none');
  const marker = saver.locator('.leader img');
  const position = () => marker.evaluate((image: HTMLElement) => image.style.translate);
  await expect.poll(position).not.toBe('');
  const initial = await position();
  await expect.poll(position).not.toBe(initial);
  const directions = () =>
    saver
      .locator('.corner .photo img[data-n5-saver-motion]')
      .evaluateAll(
        (items: HTMLElement[]) =>
          new Set(items.map((item) => item.dataset.n5SaverMotion + getComputedStyle(item).animationDirection)).size,
      );
  await expect.poll(directions).toBe(6);
  await checkMotion('.corner .photo img');
  await expect(still).toHaveCSS('transform', 'none');
  await page.keyboard.press('2');
  await checkMotion('.tiles .tile:not(.current) .picture');
  await page.keyboard.press('Escape');
  await expect(saver).toHaveCount(0);
});

test('screensavers autoplay all visible videos without hover, muted and inline', async ({ page, data }) => {
  await openRings(page, data, true);
  const saver = page.locator('[data-n5-ring-saver]');
  const players = saver.locator('video[data-n5-saver-video]');
  const playing = (originals = false) =>
    players.evaluateAll(
      (videos: HTMLVideoElement[], allOriginals) =>
        videos.filter((video) => {
          const id = video.closest<HTMLElement>('[data-id]')?.dataset.id;
          const source = allOriginals || video.closest('.hero, .tile.current') ? 'original' : 'video/playback';
          return (
            video.muted &&
            video.playsInline &&
            !video.controls &&
            !video.paused &&
            video.currentTime > 0 &&
            new URL(video.currentSrc).searchParams.get('saver') === '1' &&
            new URL(video.currentSrc).pathname.endsWith(`/assets/${id}/${source}`)
          );
        }).length,
      originals,
    );

  await page.locator('[data-n5-ring-saver-start]').click();
  await expect(saver.locator('.hero video')).toHaveCount(1);
  await expect(saver.locator('.corner video')).toHaveCount(8);
  await expect(players).toHaveCount(9);
  await expect.poll(playing).toBe(9);
  await expect(saver.locator('[data-n5-saver-motion]')).toHaveCount(0);
  const originals = saver.locator('[data-n5-saver-originals]');
  await page.mouse.move(50, 70);
  await originals.click();
  await expect(originals).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => playing(true)).toBe(9);
  await page.mouse.move(60, 70);
  await originals.click();
  await expect(originals).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(playing).toBe(9);
  await page.keyboard.press('Space');
  await expect
    .poll(() => players.evaluateAll((videos: HTMLVideoElement[]) => videos.filter((v) => v.paused).length))
    .toBe(9);
  await page.keyboard.press('Space');
  await expect.poll(playing).toBe(9);

  await page.keyboard.press('2');
  const currentTile = saver.locator('.tiles .tile.current');
  const checkWall = async () => {
    await expect(currentTile.locator('video')).toHaveCount(1);
    const visible = await saver.locator('.tiles .tile[data-id]').count();
    expect(visible).toBeGreaterThan(2);
    await expect(players).toHaveCount(visible);
    await expect.poll(playing).toBe(visible);
  };
  await checkWall();
  const first = await currentTile.getAttribute('data-id');
  await page.keyboard.press('ArrowRight');
  await expect(currentTile).not.toHaveAttribute('data-id', first!);
  await checkWall();
  await page.keyboard.press('Escape');
  await expect(saver).toHaveCount(0);
  await expect(page.locator('video[data-n5-saver-video]')).toHaveCount(0);
});

test('both screensavers restore DJI and Apple Log with the configured LUT or a built-in fallback', async ({
  page,
  data,
}) => {
  const { assets } = await openRings(page, data);
  const [dji, apple, builtin, standard] = assets;
  await page.evaluate(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true,
      value(this: HTMLCanvasElement, type: string, options?: object) {
        return Reflect.apply(getContext, this, [
          type,
          type === 'webgl2' ? { ...options, preserveDrawingBuffer: true } : options,
        ]);
      },
    });
  });
  const photos = [dji, apple, builtin, standard].map(({ id, thumbhash }) => [
    id,
    '2025-08-06T11:35',
    false,
    thumbhash,
    640,
    480,
    null,
    null,
    1,
  ]);
  await page.route('**/api/n5/lens/saver*', (route) => route.fulfill({ json: { photos, albums: [] } }));
  await page.route('**/api/n5/assets/*/color', (route) => {
    const assetId = new URL(route.request().url()).pathname.split('/').at(-2);
    const profile = assetId === dji.id ? 'dji-dlog' : assetId === standard.id ? 'rec709' : 'apple-log';
    const effectiveLut = assetId === dji.id || assetId === apple.id ? 'Rec709 V1.0.cube' : null;
    return route.fulfill({
      json: {
        assetId,
        profile,
        restorable: profile !== 'rec709',
        camera: null,
        restore: null,
        lut: null,
        effectiveLut,
        luts: effectiveLut ? [effectiveLut, 'Other.cube'] : [],
      },
    });
  });
  const requested: string[] = [];
  await page.route('**/api/n5/luts/**', (route) => {
    requested.push(decodeURIComponent(new URL(route.request().url()).pathname));
    return route.fulfill({ body: 'LUT_3D_SIZE 2\n' + '0 1 0\n'.repeat(8), contentType: 'text/plain' });
  });
  const saver = page.locator('[data-n5-ring-saver]');
  const checkColors = async () => {
    for (const { id } of [dji, apple, builtin]) {
      const canvas = saver.locator(`[data-id="${id}"] canvas[data-n5-saver-color]`);
      await expect(canvas).toBeVisible();
      await expect(canvas).toHaveCSS('opacity', '1');
      if (id === builtin.id) continue;
      const pixel = await canvas.evaluate((el: HTMLCanvasElement) => {
        const sample = document.createElement('canvas').getContext('2d')!;
        sample.drawImage(el, el.width >> 1, el.height >> 1, 1, 1, 0, 0, 1, 1);
        return [...sample.getImageData(0, 0, 1, 1).data];
      });
      expect(pixel).toEqual([0, 255, 0, 255]);
    }
    const normal = saver.locator(`[data-id="${standard.id}"]`);
    await expect(normal.locator('video')).toHaveJSProperty('paused', false);
    await expect(normal.locator('canvas[data-n5-saver-color]')).toBeHidden();
    await expect(saver.locator('[data-n5-color-toolbar],video[controls]')).toHaveCount(0);
  };

  await page.locator('[data-n5-ring-saver-start]').click();
  await checkColors();
  await page.keyboard.press('2');
  await expect(saver.locator('.tile.current video')).toHaveCount(1);
  await checkColors();
  expect(requested).toHaveLength(2);
  expect(requested).toContain('/api/n5/luts/apple-log/Rec709 V1.0.cube');
  expect(requested).toContain('/api/n5/luts/dji-dlog/Rec709 V1.0.cube');
  await page.keyboard.press('Escape');
  await expect(saver).toHaveCount(0);
});

test('the screensaver can pause a single video after narrowing the media selection', async ({ page, data }) => {
  const { assets } = await openRings(page, data);
  const photos = assets
    .slice(0, 3)
    .map((asset, i) => [
      asset.id,
      asset.localDateTime.slice(0, 16),
      false,
      asset.thumbhash,
      640,
      480,
      null,
      null,
      ...(i === 1 ? [1] : []),
    ]);
  await page.route('**/api/n5/lens/saver*', (route) => route.fulfill({ json: { photos, albums: [] } }));
  await page.locator('[data-n5-ring-saver-start]').click();
  const saver = page.locator('[data-n5-ring-saver]');
  await saver.locator('[data-n5-saver-range-button]').click();
  await expect(saver.locator('video')).toHaveCount(0);
  await saver.locator('.rg-media button').last().click();
  await expect(saver.locator('.rg-pic')).toHaveCount(1);
  await saver.locator('.rg-use').click();
  const player = saver.locator('.hero video');
  await expect(player).toHaveJSProperty('paused', false);
  await expect
    .poll(() => player.evaluate((video: HTMLVideoElement) => video.currentSrc))
    .toContain(`/assets/${assets[1].id}/original`);
  await saver.locator('[data-n5-saver-pause]').click();
  await expect(player).toHaveJSProperty('paused', true);
  await page.keyboard.press('Space');
  await expect(player).toHaveJSProperty('paused', false);
  await page.keyboard.press('Escape');
  await expect(saver).toHaveCount(0);
});

test('screensavers fall back to playable previews for forbidden and undecodable originals', async ({
  page,
  data,
  api,
  logger,
}) => {
  const { assets } = await openRings(page, data);
  const photos = assets
    .slice(0, 2)
    .map(({ id, thumbhash }) => [id, '2025-08-06T11:35', false, thumbhash, 1920, 1080, null, null, 1]);
  await page.route('**/api/n5/lens/saver*', (route) => route.fulfill({ json: { photos, albums: [] } }));
  const originals = new Set<string>();
  await page.route('**/api/assets/*/original*', (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-2)!;
    originals.add(id);
    if (id === assets[0].id) return route.fulfill({ status: 403 });
    return route.fulfill({ body: 'invalid video', contentType: 'video/mp4' });
  });
  await page.locator('[data-n5-ring-saver-start]').click();
  const saver = page.locator('[data-n5-ring-saver]');
  await expect.poll(() => originals).toEqual(new Set(assets.slice(0, 2).map((asset) => asset.id)));
  for (const { id } of assets.slice(0, 2)) {
    const player = saver.locator(`[data-id="${id}"] video`);
    await expect(player).toHaveCSS('opacity', '1');
    await expect.poll(() => player.evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThan(0);
    expect(api.playAssetVideo.calls.some(({ params }) => params.id === id)).toBe(true);
  }
  if (logger.error.calls.some((message) => message.includes('403'))) {
    expect(logger.error).toHaveBeenCalledWith(/403/);
  }
  await page.keyboard.press('Escape');
  await expect(saver).toHaveCount(0);
});

test('the screensaver keeps the preview when a video cannot be decoded', async ({ page, data, api }) => {
  await openRings(page, data, true);
  await page.route('**/api/assets/*/original*', (route) =>
    route.fulfill({ body: 'invalid video', contentType: 'video/mp4' }),
  );
  api.on({ playAssetVideo: () => ({ body: 'invalid video', contentType: 'video/mp4' }) });
  await page.locator('[data-n5-ring-saver-start]').click();
  const saver = page.locator('[data-n5-ring-saver]');
  const hero = saver.locator('.hero');
  await expect(hero).toBeVisible();
  const id = await hero.getAttribute('data-id');
  await expect.poll(() => api.playAssetVideo.calls.some(({ params }) => params.id === id)).toBe(true);
  await expect(hero.locator(`img[src*="/${id}/"][src*="size=preview"]`)).toBeVisible();
  await expect
    .poll(() =>
      hero.locator('video').evaluateAll((videos) => videos.every((video) => getComputedStyle(video).opacity === '0')),
    )
    .toBe(true);
  await page.keyboard.press('Escape');
  await expect(saver).toHaveCount(0);
});

test('the exit button returns to the pinned frame with reduced motion', async ({ page, data }) => {
  const { canvas, outer, preview } = await openRings(page, data);
  await canvas.hover({ position: outer });
  await expect(preview).toBeVisible();
  await page.keyboard.press('l');
  const pinned = await preview.getAttribute('data-n5-ring-preview');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('[data-n5-ring-saver-start]').click();
  const saver = page.locator('[data-n5-ring-saver]');
  await expect(saver.locator('[data-n5-ring-preview]')).toHaveCSS('animation-name', 'none');
  await expect(saver.locator('[data-n5-saver-motion]')).toHaveCount(0);
  await page.waitForFunction(() => !document.fullscreenEnabled || !!document.fullscreenElement);
  const exit = saver.locator('[data-n5-ring-saver-exit]');
  await page.mouse.move(60, 80, { steps: 3 });
  await expect(exit).toHaveCSS('pointer-events', 'auto');
  await exit.click();
  await expect(saver).toHaveCount(0);
  await expect(preview).toHaveAttribute('data-n5-ring-preview', pinned!);
});

test('both screensavers respect the same chosen photos, persist the range and return from inspection', async ({
  page,
  data,
}) => {
  const { assets } = await openRings(page, data);
  const start = page.locator('[data-n5-ring-saver-start]');
  await start.click();
  const saver = page.locator('[data-n5-ring-saver]');
  const scene = saver.locator('[data-n5-saver-scene]');
  const range = saver.locator('dialog[data-n5-saver-range]');
  await expect(scene).toBeVisible();
  await page.keyboard.press('Space');
  await expect(saver.locator('[data-n5-saver-pause]')).toHaveAttribute('aria-pressed', 'true');
  await saver.locator('[data-n5-saver-range-button]').click();
  await range.locator('button.rg-row').nth(1).click();
  await range.locator('.rg-album').first().click();
  await expect(range.locator('.rg-pic')).toHaveCount(2);
  await range.locator('.rg-use').click();
  await expect(range).toHaveCount(0);
  const first = await scene.getAttribute('data-current');
  const ids = assets.slice(1, 3).map((item) => item.id);
  expect(ids).toContain(first);
  await page.keyboard.press('2');
  const wall = saver.locator('[data-n5-saver-wall]');
  await expect(wall).toBeVisible();
  await expect(scene).toHaveAttribute('data-current', first!);
  await page.keyboard.press('ArrowRight');
  const second = ids.find((id) => id !== first)!;
  await expect(scene).toHaveAttribute('data-current', second);
  await wall.locator('button.current').click();
  await expect(saver.locator('[data-n5-saver-inspect]')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(scene).toHaveAttribute('data-current', first!);
  await page.keyboard.press('Escape');
  await expect(saver.locator('[data-n5-saver-inspect]')).toHaveCount(0);
  await page.keyboard.press('1');
  await expect(saver.locator('[data-n5-ring-preview]')).toHaveAttribute('data-n5-ring-preview', first!);
  await saver.locator('[data-n5-saver-range-button]').click();
  await range.locator('.rg-reset').click();
  await page.keyboard.press('Escape');
  await expect(range).toHaveCount(0);
  await expect(scene).toHaveAttribute('data-current', first!);
  await page.keyboard.press('Escape');
  await expect(saver).toHaveCount(0);
  await start.click();
  await expect(saver.locator('[data-n5-saver-range-button] b')).toHaveText('2');
  await page.waitForFunction(() => !document.fullscreenEnabled || !!document.fullscreenElement);
  await page.keyboard.press('Escape');
  await expect(saver).toHaveCount(0);
});
