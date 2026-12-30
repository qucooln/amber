import { Route } from '#lib/route.ts';
import { factory } from '#test/common/factories.ts';
import { expect, test } from '#test/medium/fixtures.ts';
import type { Page } from '@playwright/test';

// n5 (Amber): the flows of the redesign on a phone

// the fixtures make their own page and keep it for the next test, so the phone size is set on it and put back after
let desktop: { width: number; height: number } | null = null;
test.beforeEach(async ({ page }) => {
  desktop = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
});
test.afterEach(async ({ page }) => {
  if (desktop) {
    await page.setViewportSize(desktop);
  }
});

const tab = (page: Page, name: string) => page.locator('[data-n5-tabbar]').getByRole('link', { name, exact: true });

// the account settings as the server keeps them, for one test
const serveSettings = async (page: Page) => {
  const saved = {
    mode: 'dark',
    accent: [212, 150, 63],
    pinned: [{ type: 'favorites', id: 'favorites' }] as { type: string; id: string }[],
  };
  await page.route('**/api/n5/me/settings', async (route, request) => {
    if (request.method() === 'PUT') {
      Object.assign(saved, request.postDataJSON());
      return route.fulfill({ json: {} });
    }
    return route.fulfill({ json: saved });
  });
  return saved;
};

test('the tabs lead to the two places and light the one you are in', async ({ page, data }) => {
  data.addTimeline({ years: 1 });
  await page.goto(Route.photos());

  for (const [name, path] of [
    ['Library', '/library'],
    ['Photos', '/photos'],
  ]) {
    await tab(page, name).click();
    await expect(page).toHaveURL(path);
    await expect(tab(page, name)).toHaveAttribute('aria-current', 'page');
  }
});

test('every tab puts its large title in the same place', async ({ page, data }) => {
  data.addTimeline({ years: 1 });
  const places: { top: number; left: number }[] = [];
  for (const path of [Route.photos(), '/library']) {
    await page.goto(path);
    const box = (await page.locator('h1').first().boundingBox())!;
    places.push({ top: Math.round(box.y), left: Math.round(box.x) });
  }
  for (const place of places) {
    expect(Math.abs(place.top - places[0].top)).toBeLessThanOrEqual(1);
    expect(place.left).toBe(places[0].left);
  }
});

// iOS 26 blurs the top of a home screen web app unless WebKit finds, at the top centre 4px down, a fixed element at least
// 90% wide, over 10px tall, opaque and without backdrop-filter (it then paints the status bar in its color instead).
// On the photos too, where it draws nothing (below)
test('the top edge has what iOS needs to leave the titles sharp', async ({ page, data }) => {
  data.addTimeline({ years: 1 });
  for (const path of [Route.photos(), Route.albums(), '/library']) {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    const edge = await page.evaluate(() => {
      // WebKit's first pass ignores pointer-events (the strip has none, so taps go through it)
      // A literal <style> element is rejected by v4's content security policy.
      const probe = new CSSStyleSheet();
      probe.replaceSync('* { pointer-events: auto !important; }');
      document.adoptedStyleSheets.push(probe);
      let element = document.elementFromPoint(innerWidth / 2, 4) as HTMLElement | null;
      document.adoptedStyleSheets.pop();
      while (element && getComputedStyle(element).position !== 'fixed') {
        element = element.parentElement;
      }
      if (!element) {
        return null;
      }
      const style = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      const alpha = Number(/rgba?\([^)]*?,\s*([\d.]+)\)$/.exec(style.backgroundColor)?.[1] ?? 1);
      return { width: box.width, height: box.height, bottom: box.bottom, alpha, backdrop: style.backdropFilter };
    });
    expect(edge, path).not.toBeNull();
    expect(edge!.width).toBeGreaterThanOrEqual(0.9 * (390 - 8));
    expect(edge!.height).toBeGreaterThan(10);
    expect(edge!.alpha).toBeGreaterThanOrEqual(0.75);
    expect(edge!.backdrop).toBe('none');
    const title = (await page.locator('h1').first().boundingBox())!;
    expect(title.y).toBeGreaterThanOrEqual(edge!.bottom);
  }
});

test('on the iPhone home screen it keeps no history, so the edge swipe has nowhere to go back to', async ({
  page,
  data,
}) => {
  data.addTimeline({ years: 1 });
  // a page of its own: the fixtures keep \`page\` for the next test, and this one pretends to be the home screen app
  const app = await page.context().newPage();
  await app.setViewportSize({ width: 390, height: 844 });
  await app.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true, configurable: true }));
  try {
    await app.goto(Route.photos());
    const start = await app.evaluate(() => history.length);

    await tab(app, 'Library').click();
    await expect(app).toHaveURL('/library');
    await app.locator('[data-n5-library-row="n5_nav_trash"]').click();
    await expect(app).toHaveURL(Route.trash());
    expect(await app.evaluate(() => history.length)).toBe(start);

    // the app's own way back still works
    await app.locator('[data-n5-back]').click();
    await expect(app).toHaveURL('/library');
  } finally {
    await app.close();
  }
});

test('in a browser tab the history is kept as usual', async ({ page, data }) => {
  data.addTimeline({ years: 1 });
  // a page of its own: the fixtures' page has the history of every test before (a browser keeps 50 at most)
  const tabPage = await page.context().newPage();
  await tabPage.setViewportSize({ width: 390, height: 844 });
  try {
    await tabPage.goto(Route.photos());
    const start = await tabPage.evaluate(() => history.length);

    await tab(tabPage, 'Library').click();
    await expect(tabPage).toHaveURL('/library');
    expect(await tabPage.evaluate(() => history.length)).toBeGreaterThan(start);
    await tabPage.goBack();
    await expect(tabPage).toHaveURL(Route.photos());
  } finally {
    await tabPage.close();
  }
});

test("on a phone a video's own controls sit above the viewer's bar, not under it", async ({ page, data }) => {
  const video = data.addTimeline({ years: 1 }).find((asset) => asset.type === 'VIDEO')!;
  await page.goto(Route.viewAsset({ id: video.id }));
  await expect(page.locator('media-control-bar').first()).toBeVisible();

  const controls = (await page.locator('media-control-bar').first().boundingBox())!;
  const actions = (await page.getByTestId('asset-viewer-navbar-actions').boundingBox())!;
  expect(controls.y + controls.height).toBeLessThanOrEqual(actions.y);
});

test('a long filter menu ends above the tab bar, scrolling inside', async ({ page, data }) => {
  data.addTimeline({ years: 1 });
  const cameras = Array.from({ length: 48 }, (_, index) => ({
    value: `Camera ${index + 1}`,
    photos: 100 - index,
    videos: 0,
  }));
  await page.route('**/api/n5/library/filter', (route) =>
    route.fulfill({ json: { cameras, months: [{ value: '2026-11', photos: 4800, videos: 0 }], assetIds: null } }),
  );
  await page.goto(Route.photos());
  // on a phone the filters are in the search panel (the button at the top right)
  await page.locator('[data-n5-photos-search]').click();
  await page.locator('[data-n5-filter="camera"]').click();

  const menu = (await page.locator('[data-n5-filter-menu="camera"]').boundingBox())!;
  const bar = (await page.locator('[data-n5-tabbar]').boundingBox())!;
  expect(menu.y + menu.height).toBeLessThanOrEqual(bar.y);
  // the rest is a scroll away
  await page.locator('[data-n5-filter-menu="camera"]').getByText('Camera 48', { exact: true }).scrollIntoViewIfNeeded();
  await expect(page.locator('[data-n5-filter-menu="camera"]').getByText('Camera 48', { exact: true })).toBeInViewport();
});

test('a page under a tab goes back to its parent, not the browser history', async ({ page, data }) => {
  const album = factory.album({ albumName: 'Traveling / Italy' });
  data.addAlbums(album);

  await page.goto('/library');
  await page.locator('[data-n5-library-row="n5_nav_trash"]').click();
  await expect(page).toHaveURL(Route.trash());
  await expect(tab(page, 'Library')).toHaveAttribute('aria-current', 'page');
  await page.locator('[data-n5-back]').click();
  await expect(page).toHaveURL('/library');

  await page.goto(Route.albums());
  await page.locator('[data-n5-folder-tile="Traveling"]').click();
  await expect(page).toHaveURL('/albums/folder?path=Traveling');
  await page.locator(`[data-n5-album-tile="${album.id}"]`).click();
  await expect(page).toHaveURL(Route.viewAlbum(album));
  await expect(tab(page, 'Library')).toHaveAttribute('aria-current', 'page');
  await page.locator('[data-n5-back]').click();
  await expect(page).toHaveURL('/albums/folder?path=Traveling');
  await page.locator('[data-n5-back]').click();
  await expect(page).toHaveURL(Route.albums());
  // the albums are under the collections now
  await page.locator('[data-n5-back]').click();
  await expect(page).toHaveURL('/library');
});

test('the theme color is kept after a reload', async ({ page }) => {
  const saved = await serveSettings(page);
  await page.goto('/settings/theme');

  await page.getByRole('radio', { name: 'Teal', exact: true }).click();
  await expect.poll(() => saved.accent).toEqual([46, 196, 182]);

  await page.reload();
  await expect
    .poll(() =>
      page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--n5-accent-g').trim()),
    )
    .toBe('196');
  await expect(page.getByRole('radio', { name: 'Teal', exact: true })).toHaveAttribute('aria-checked', 'true');
});

test('favorites are pinned on top of the albums, and an album can be pinned', async ({ page, data }) => {
  const saved = await serveSettings(page);
  const album = factory.album({ albumName: 'Pets', albumUsers: [{ role: 'owner' as never, user: data.user }] });
  data.addAlbums(album);

  await page.goto(Route.albums());
  await expect(page.locator('[data-n5-pinned] [data-n5-favorites-tile]')).toBeVisible();

  await page.goto(Route.viewAlbum(album));
  await page.getByRole('button', { name: 'album_options', exact: true }).click();
  await page.getByText('Pin to Albums', { exact: true }).click();
  await expect.poll(() => saved.pinned).toContainEqual({ type: 'album', id: album.id });

  await page.goto(Route.albums());
  await expect(page.locator(`[data-n5-pinned] [data-n5-album-tile="${album.id}"]`)).toBeVisible();
});

test('selecting on a phone swaps the tab bar for the labeled actions', async ({ page, data, app }) => {
  const [asset] = data.addTimeline({ years: 1 });
  await page.goto(Route.photos());
  await expect(tab(page, 'Photos')).toBeVisible();

  await app.timeline.select(asset);

  await expect(page.locator('[data-n5-selection-bar]')).toBeVisible();
  await expect(page.locator('[data-n5-tabbar]')).toHaveCount(0);
  // a compact bottom panel: icons stay icon sized (upstream sizes them in % of the button), two rows at most
  const icons = page.locator('[data-n5-selection-bar] nav > :last-child button[aria-label] svg');
  expect(await icons.count()).toBeGreaterThan(2);
  for (const box of await icons.evaluateAll((svgs) => svgs.map((svg) => svg.getBoundingClientRect().width))) {
    expect(box).toBeLessThanOrEqual(24);
  }
  const panel = (await page.locator('[data-n5-selection-bar] nav').boundingBox())!;
  expect(panel.height).toBeLessThan(140);
});

// an iPhone's status bar over the page (viewport-fit=cover, as in Safari): a page of its own, the override stays on it
const withStatusBar = async (page: Page) => {
  const phone = await page.context().newPage();
  await phone.setViewportSize({ width: 390, height: 844 });
  const cdp = await phone.context().newCDPSession(phone);
  await cdp.send(
    'Emulation.setSafeAreaInsetsOverride' as never,
    { insets: { top: 59, bottom: 34, left: 0, right: 0 } } as never,
  );
  return phone;
};
// the top edge strip (iOS 26's blur) is opaque: what is under it cannot be seen
const edgeBottom = async (phone: Page) => (await phone.locator('#n5-top-edge').boundingBox())!.height;
const middle = async (locator: ReturnType<Page['locator']>) => {
  const box = (await locator.boundingBox())!;
  return box.y + box.height / 2;
};

test("with the iPhone's status bar, the large titles sit right under it, in the clear", async ({ page, data }) => {
  data.addTimeline({ years: 1 });
  const phone = await withStatusBar(page);
  try {
    for (const path of [Route.photos(), '/library']) {
      await phone.goto(path);
      const title = phone.locator('h1').first();
      await expect(title).toBeVisible();
      const box = (await title.boundingBox())!;
      // below the strip that keeps iOS from blurring it, no room wasted between them
      expect(box.y, path).toBeGreaterThanOrEqual(await edgeBottom(phone));
      expect(box.y - 59, path).toBeLessThanOrEqual(8);
    }
  } finally {
    await phone.close();
  }
});

// n5 (as in iPhone Photos): the photos to the screen's edges, the bottom one under the tab bar, the top one
// under the title, where the other pages have theirs, blurring toward the top. iOS's own blur there is kept off (it
// would blur the title too, nothing a page draws can be above it): the strip stays, drawing nothing. The first photos
// start below the title, the scrubber keeps clear of it and of the tab bar
test('the photos go to the top and the bottom of the screen, the title floating over them', async ({ page, data }) => {
  data.addTimeline({ years: 2 });
  const phone = await withStatusBar(page);
  try {
    await phone.goto(Route.photos());
    const grid = phone.locator('#asset-grid');
    await expect(grid.locator('[data-asset-id]').first()).toBeVisible();
    const edge = phone.locator('#n5-top-edge');
    await expect(edge).toBeVisible();
    expect(await edge.evaluate((element) => getComputedStyle(element).backgroundClip)).toBe('text');
    expect(await grid.boundingBox()).toMatchObject({ y: 0, height: 844 });
    const title = (await phone.locator('[data-n5-photos-header] h1').boundingBox())!;
    expect(title.y - 59).toBeGreaterThanOrEqual(0);
    expect(title.y - 59).toBeLessThanOrEqual(8);
    const header = (await phone.locator('[data-n5-photos-header]').boundingBox())!;
    const below = header.y + header.height;
    const first = (await grid.locator('[data-asset-id]').first().boundingBox())!;
    expect(first.y).toBeGreaterThanOrEqual(below - 1);
    const scrubber = phone.locator('[data-id="scrubber"]');
    const padding = await scrubber.evaluate((element) => {
      const style = getComputedStyle(element);
      return { top: Number(style.paddingTop.slice(0, -2)), bottom: Number(style.paddingBottom.slice(0, -2)) };
    });
    expect(padding.top).toBeGreaterThan(below);
    const tabs = (await phone.locator('[data-n5-tabbar] [data-n5-tabs]').boundingBox())!;
    expect(844 - padding.bottom).toBeLessThan(tabs.y);
    // the page's own blur, from the top down to the title's lower edge, not a pixel past it: the photos below the
    // title stay sharp
    const blur = await phone.locator('.n5-photos-edge').evaluate((element) => ({
      top: element.getBoundingClientRect().top,
      bottom: element.getBoundingClientRect().bottom,
      layers: [...element.children].filter((layer) => getComputedStyle(layer).backdropFilter.includes('blur')).length,
    }));
    expect(blur).toMatchObject({ top: 0, layers: 5 });
    expect(blur.bottom).toBeGreaterThanOrEqual(below - 1);
    const lower = await phone.locator('.n5-photos-top').evaluate((element) => element.getBoundingClientRect().bottom);
    expect(Math.abs(blur.bottom - lower)).toBeLessThanOrEqual(1);
    expect(blur.bottom).toBeLessThanOrEqual(first.y + 1);

    // scrolled, the photos run on under the title and the status bar
    await grid.evaluate((element) => element.scrollBy(0, 400));
    await expect
      .poll(() =>
        grid.evaluate(() =>
          [...document.querySelectorAll('#asset-grid [data-asset-id]')].some((thumbnail) => {
            const box = thumbnail.getBoundingClientRect();
            return box.top < 59 && box.bottom > 0;
          }),
        ),
      )
      .toBe(true);
    // the title stays
    expect((await phone.locator('[data-n5-photos-header] h1').boundingBox())!.y).toBe(title.y);
  } finally {
    await phone.close();
  }
});

test("with the iPhone's status bar over the page, the viewer, search and dialogs start below it", async ({
  page,
  data,
}) => {
  const image = data.addTimeline({ years: 1 }).find((asset) => asset.type === 'IMAGE')!;
  data.addAlbums(factory.album({ albumName: 'Traveling / Italy' }));
  const phone = await withStatusBar(page);
  try {
    await phone.goto(Route.viewAsset({ id: image.id }));
    const back = phone.locator('[data-n5-viewer-bar] button').first();
    await expect(back).toBeVisible();
    expect(await edgeBottom(phone)).toBe(59);
    expect(await middle(back)).toBeGreaterThan(await edgeBottom(phone));

    await phone.goto(Route.search());
    const field = phone.getByRole('combobox').first();
    await expect(field).toBeVisible();
    expect(await middle(field)).toBeGreaterThan(await edgeBottom(phone));

    await phone.goto('/albums/folder?path=Traveling');
    await phone.getByRole('button', { name: 'New album in this folder', exact: true }).click();
    const title = phone.locator('[data-dialog-content]').getByText('New album in this folder', { exact: true });
    await expect(title).toBeVisible();
    expect((await title.boundingBox())!.y).toBeGreaterThanOrEqual(await edgeBottom(phone));
  } finally {
    await phone.close();
  }
});

test('a menu opened near the tab bar ends above it', async ({ page, data }) => {
  data.addAlbums(factory.album({ albumName: 'Pets' }));
  await page.setViewportSize({ width: 390, height: 420 });
  await page.goto(Route.albums());
  await page.locator('[data-n5-albums] button').first().click();

  const menu = (await page.getByRole('menu').first().boundingBox())!;
  const bar = (await page.locator('[data-n5-tabbar]').boundingBox())!;
  expect(menu.y + menu.height).toBeLessThanOrEqual(bar.y);
});

test('on a phone each viewing starts without the info panel', async ({ page, data }) => {
  const [first, second] = data.addTimeline({ years: 1 }).filter((asset) => asset.type === 'IMAGE');
  await page.goto(Route.viewAsset({ id: first.id }));
  await page.getByTestId('asset-viewer-navbar-actions').getByRole('button', { name: 'info', exact: true }).click();
  await expect(page.locator('[data-n5-detail-panel]')).toBeVisible();

  await page.goto(Route.viewAsset({ id: second.id }));
  await expect(page.locator('[data-n5-viewer-bar]')).toBeVisible();
  await expect(page.locator('[data-n5-detail-panel]')).toHaveCount(0);
});

test('choosing photos for an album hides the tab bar', async ({ page, data }) => {
  const assets = data.addTimeline({ years: 1 });
  const album = factory.album({ albumName: 'Pets', albumUsers: [{ role: 'owner' as never, user: data.user }] });
  data.addAlbums(album);
  data.addToAlbum(album.id, assets.slice(0, 5));
  await page.goto(Route.viewAlbum(album));
  await expect(tab(page, 'Library')).toBeVisible();

  await page.locator('[data-n5-album-actions]').getByRole('button', { name: 'add_photos' }).click();
  await expect(page.getByTestId('control-bar')).toBeVisible();
  await expect(page.locator('[data-n5-tabbar]')).toHaveCount(0);
});

test('dialogs carry the Amber mark, not the Immich logo', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/user-settings');
  await page.getByRole('button', { name: 'show_keyboard_shortcuts' }).first().click();
  await expect(page.locator('[data-dialog-content] img').first()).toHaveAttribute('src', '/icon.svg');
});

test('the loading screen shows the Amber mark', async ({ page }) => {
  const response = await page.request.get('/');
  const html = await response.text();
  expect(html).toContain('id="stencil-am"');
  // the Immich flower's red petal
  expect(html).not.toContain('#fa2921');
});

test("the old menus follow the dark theme like the app's own", async ({ page, data }) => {
  await serveSettings(page);
  data.addAlbums(factory.album({ albumName: 'Pets' }));
  await page.goto(Route.albums());
  await page.locator('[data-n5-albums] button').first().click();
  const menu = page.getByRole('menu').first();
  await expect(menu).toBeVisible();
  // the menu's own background (on its scroll box) and its options: dark, with light text (colors are oklch: a canvas
  // turns them into rgb)
  const [box, text] = await menu.evaluate((element) => {
    const brightness = (color: string) => {
      const context = document.createElement('canvas').getContext('2d')!;
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
      return (r + g + b) / 3;
    };
    return [
      brightness(getComputedStyle(element.parentElement!).backgroundColor),
      brightness(getComputedStyle(element.querySelector('[role="menuitem"]')!).color),
    ];
  });
  expect(box).toBeLessThan(60);
  expect(text).toBeGreaterThan(180);
});

test("a menu opened from the selection panel or the viewer's bar stays above that bar", async ({ page, data, app }) => {
  const assets = data.addTimeline({ years: 1 });
  await page.goto(Route.photos());
  await app.timeline.select(assets[0]);
  await page.locator('[data-n5-selection-bar]').getByRole('button', { name: 'menu', exact: true }).click();
  const panel = (await page.locator('[data-n5-selection-bar] nav').boundingBox())!;
  let menu = (await page.getByRole('menu').first().boundingBox())!;
  expect(menu.y + menu.height).toBeLessThanOrEqual(panel.y);

  const image = assets.find((asset) => asset.type === 'IMAGE')!;
  await page.goto(Route.viewAsset({ id: image.id }));
  const actions = page.getByTestId('asset-viewer-navbar-actions');
  await actions.getByRole('button').last().click();
  menu = (await page.getByRole('menu').first().boundingBox())!;
  expect(menu.y + menu.height).toBeLessThanOrEqual((await actions.boundingBox())!.y);
});

test("a memory's way down to its photos stays on screen under the iPhone's status bar", async ({ page, data }) => {
  const assets = data.addTimeline({ years: 1 });
  const memory = factory.memory({ assets: assets.slice(0, 12), memoryAt: new Date().toISOString() });
  data.addMemories(memory);
  const phone = await withStatusBar(page);
  try {
    await phone.goto(Route.memories() + `/${memory.id}`);
    const down = phone.getByRole('button', { name: 'show_gallery' });
    await expect(down).toBeVisible();
    const box = (await down.boundingBox())!;
    // above the home indicator
    expect(box.y + box.height).toBeLessThanOrEqual(844 - 34);
  } finally {
    await phone.close();
  }
});

// as iPhone Photos: a photo or a video opens on the theme's own color, white in light mode (not black over a light
// page, black again when closed), its buttons in the theme's ink
for (const [mode, color, ink] of [
  ['light', 'rgb(255, 255, 255)', 'dark'],
  ['dark', 'rgb(0, 0, 0)', 'light'],
] as const) {
  test(`in ${mode} mode the viewer is ${mode === 'light' ? 'white' : 'black'} to the top edge, its icons ${ink}`, async ({
    page,
    data,
  }) => {
    const saved = await serveSettings(page);
    saved.mode = mode;
    await page.setViewportSize({ width: 390, height: 844 });
    const assets = data.addTimeline({ years: 1 });
    const colorOf = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((element) => getComputedStyle(element).backgroundColor);
    // light or dark, whatever the color's notation (a pixel of it)
    const inkOf = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((element) => {
          const context = document.createElement('canvas').getContext('2d')!;
          context.fillStyle = getComputedStyle(element).color;
          context.fillRect(0, 0, 1, 1);
          const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
          return (r + g + b) / 3 > 128 ? 'light' : 'dark';
        });

    await page.goto(Route.viewAsset({ id: assets.find((asset) => asset.type === 'IMAGE')!.id }));
    await expect(page.locator('[data-n5-viewer-bar]')).toBeVisible();
    await expect.poll(() => colorOf('#immich-asset-viewer')).toBe(color);
    await expect.poll(() => colorOf('#n5-top-edge')).toBe(color);
    // what shows under the page while the photo is dragged down
    await expect.poll(() => colorOf('body')).toBe(color);
    expect(await inkOf('[data-testid="asset-viewer-navbar-actions"] button')).toBe(ink);

    // a video: on the same ground, no black box of the player's own, its controls in the same ink
    await page.goto(Route.viewAsset({ id: assets.find((asset) => asset.type === 'VIDEO')!.id }));
    await expect(page.locator('media-controller')).toBeVisible();
    expect(await colorOf('media-controller')).toBe('rgba(0, 0, 0, 0)');
    expect(await inkOf('media-play-button')).toBe(ink);
    // its progress track shows on that ground (white over white, it did not)
    const track = await page.locator('immich-time-range').evaluate((element) => {
      const context = document.createElement('canvas').getContext('2d')!;
      context.fillStyle = getComputedStyle(element).getPropertyValue('--media-range-track-background') || 'transparent';
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return { light: (r + g + b) / 3 > 128, alpha: a };
    });
    expect(track.alpha).toBeGreaterThan(0);
    expect(track.light ? 'light' : 'dark').toBe(ink);
  });
}

test("choosing photos for an album: the bar sits right under the iPhone's status bar", async ({ page, data }) => {
  const assets = data.addTimeline({ years: 1 });
  const album = factory.album({ albumName: 'Pets', albumUsers: [{ role: 'owner' as never, user: data.user }] });
  data.addAlbums(album);
  data.addToAlbum(album.id, assets.slice(0, 5));
  const phone = await withStatusBar(page);
  try {
    await phone.goto(Route.viewAlbum(album));
    await phone.locator('[data-n5-album-actions]').getByRole('button', { name: 'add_photos' }).click();
    const bar = phone.getByTestId('control-bar').locator(':scope > *').first();
    await expect(bar).toBeVisible();
    const top = (await bar.boundingBox())!.y;
    expect(top).toBeGreaterThanOrEqual(59);
    expect(top).toBeLessThanOrEqual(59 + 16);
  } finally {
    await phone.close();
  }
});

test('on a touch screen the album picker shows no keyboard hints', async ({ page, data }) => {
  const image = data.addTimeline({ years: 1 }).find((asset) => asset.type === 'IMAGE')!;
  const phone = await page.context().newPage();
  try {
    await phone.setViewportSize({ width: 390, height: 844 });
    const cdp = await phone.context().newCDPSession(phone);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await phone.goto(Route.viewAsset({ id: image.id }));
    await phone.getByTestId('asset-viewer-navbar-actions').getByRole('button').last().click();
    await phone.getByRole('menuitem', { name: 'add_to_album' }).click();
    await expect(phone.locator('[data-dialog-content]')).toBeVisible();
    await expect(phone.getByText('to_multi_select')).toHaveCount(0);
  } finally {
    await phone.close();
  }
});

// the iPhone home screen app (navigator.standalone): a page of its own with touch, like the history test above
const homeScreenPhone = async (page: Page, standalone = true) => {
  const phone = await page.context().newPage();
  await phone.setViewportSize({ width: 390, height: 844 });
  if (standalone) {
    await phone.addInitScript(() =>
      Object.defineProperty(navigator, 'standalone', { value: true, configurable: true }),
    );
  }
  const cdp = await phone.context().newCDPSession(phone);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  // a finger from one point to another in steps (16ms apart, like a phone's touch events)
  const swipe = async (from: { x: number; y: number }, to: { x: number; y: number }, steps = 12) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let step = 1; step <= steps; step++) {
      const point = { x: from.x + ((to.x - from.x) * step) / steps, y: from.y + ((to.y - from.y) * step) / steps };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] });
      await phone.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  // a finger held part way (no lift)
  const hold = async (from: { x: number; y: number }, to: { x: number; y: number }, steps = 10) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let step = 1; step <= steps; step++) {
      const point = { x: from.x + ((to.x - from.x) * step) / steps, y: from.y + ((to.y - from.y) * step) / steps };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] });
      await phone.waitForTimeout(16);
    }
  };
  const lift = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return { phone, swipe, hold, lift };
};

test('on the home screen a swipe from the left edge goes back to the parent, like ‹', async ({ page, data }) => {
  data.addTimeline({ years: 1 });
  const { phone, swipe } = await homeScreenPhone(page);
  try {
    await phone.goto(Route.trash());
    await expect(phone.locator('[data-n5-back]')).toBeVisible();
    await swipe({ x: 4, y: 400 }, { x: 320, y: 410 });
    await expect(phone).toHaveURL('/library');
  } finally {
    await phone.close();
  }
});

test('a short swipe from the edge springs back and stays', async ({ page, data }) => {
  data.addTimeline({ years: 1 });
  const { phone, swipe } = await homeScreenPhone(page);
  try {
    await phone.goto(Route.trash());
    await expect(phone.locator('[data-n5-back]')).toBeVisible();
    await swipe({ x: 4, y: 400 }, { x: 70, y: 400 }, 20);
    await phone.waitForTimeout(600);
    await expect(phone).toHaveURL(Route.trash());
    const transform = await phone
      .locator('[data-n5-page]:not([data-n5-tab-hidden] *)')
      .first()
      .evaluate((element) => getComputedStyle(element).transform);
    expect(transform).toBe('none');
  } finally {
    await phone.close();
  }
});

test('the edge swipe leaves the tab pages, vertical scrolling and browser tabs alone', async ({ page, data }) => {
  data.addTimeline({ years: 1 });
  const { phone, swipe } = await homeScreenPhone(page);
  try {
    // a tab page has no way back
    await phone.goto('/library');
    await expect(phone.locator('[data-n5-library-row="n5_nav_trash"]')).toBeVisible();
    await swipe({ x: 4, y: 400 }, { x: 320, y: 410 });
    await phone.waitForTimeout(400);
    await expect(phone).toHaveURL('/library');
    // starting at the edge but going down is not a way back
    await phone.goto(Route.trash());
    await expect(phone.locator('[data-n5-back]')).toBeVisible();
    await swipe({ x: 4, y: 300 }, { x: 30, y: 600 });
    await phone.waitForTimeout(400);
    await expect(phone).toHaveURL(Route.trash());
  } finally {
    await phone.close();
  }
  // in a Safari tab the edge belongs to Safari's own back
  const browser = await homeScreenPhone(page, false);
  try {
    await browser.phone.goto(Route.trash());
    await expect(browser.phone.locator('[data-n5-back]')).toBeVisible();
    await browser.swipe({ x: 4, y: 400 }, { x: 320, y: 410 });
    await browser.phone.waitForTimeout(400);
    await expect(browser.phone).toHaveURL(Route.trash());
  } finally {
    await browser.phone.close();
  }
});

test('in the viewer a swipe from the left edge changes the photo, as across the middle (as in iPhone Photos)', async ({
  page,
  data,
}) => {
  const images = data.addTimeline({ years: 1 }).filter((asset) => asset.type === 'IMAGE');
  const { phone, swipe } = await homeScreenPhone(page);
  try {
    await phone.goto(Route.viewAsset({ id: images[5].id }));
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    await phone.waitForTimeout(800);
    // across the middle, quick: the previous photo, the viewer stays
    await swipe({ x: 120, y: 420 }, { x: 330, y: 425 }, 3);
    await expect(phone).not.toHaveURL(new RegExp(images[5].id));
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    const photo = phone.url();
    await phone.waitForTimeout(800);
    // from the edge: another photo too, not back to the photos
    await swipe({ x: 4, y: 420 }, { x: 330, y: 425 }, 6);
    await expect(phone).not.toHaveURL(photo);
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    const shown = new URL(phone.url()).pathname.split('/').pop();
    // ← closes it: back on the photos at the photo it showed (upstream keeps the place with ?at=)
    await phone.locator('[data-n5-viewer-back] button').dispatchEvent('click');
    await expect(phone.locator('[data-n5-viewer-bar]')).toHaveCount(0);
    const url = new URL(phone.url());
    expect(url.pathname).toBe(Route.photos());
    expect(url.searchParams.get('at')).toBe(shown);
  } finally {
    await phone.close();
  }
});

test('while the page follows the finger it does not widen the screen', async ({ page, data }) => {
  data.addTimeline({ years: 1 });
  const { phone, hold, lift } = await homeScreenPhone(page);
  try {
    await phone.goto(Route.trash());
    await expect(phone.locator('[data-n5-back]')).toBeVisible();
    await hold({ x: 4, y: 400 }, { x: 164, y: 402 });
    const moved = await phone
      .locator('[data-n5-page]:not([data-n5-tab-hidden] *)')
      .first()
      .evaluate((element) => element.style.transform);
    expect(moved).toContain('translate3d');
    // nothing to scroll sideways (iOS would let the page wobble that way)
    expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await lift();
  } finally {
    await phone.close();
  }
});

test('back from a folder to its parent folder (the same page, kept) shows it at once', async ({ page, data }) => {
  data.addAlbums(factory.album({ albumName: 'Traveling / Italy / Milan' }));
  const { phone, swipe } = await homeScreenPhone(page);
  try {
    await phone.goto('/albums/folder?path=' + encodeURIComponent('Traveling / Italy'));
    await expect(phone.locator('[data-n5-back]')).toBeVisible();
    await swipe({ x: 4, y: 400 }, { x: 320, y: 410 });
    await expect(phone).toHaveURL('/albums/folder?path=Traveling');
    // in place, not left off the screen
    await expect
      .poll(
        () =>
          phone
            .locator('[data-n5-page]:not([data-n5-tab-hidden] *)')
            .first()
            .evaluate((element) => element.style.transform),
        {
          timeout: 600,
        },
      )
      .toBe('');
  } finally {
    await phone.close();
  }
});

test('in the viewer of a video a swipe from the edge does not close it either', async ({ page, data }) => {
  const video = data.addTimeline({ years: 1 }).find((asset) => asset.type === 'VIDEO')!;
  const { phone, swipe } = await homeScreenPhone(page);
  try {
    await phone.goto(Route.viewAsset({ id: video.id }));
    await expect(phone.locator('media-control-bar').first()).toBeVisible();
    await swipe({ x: 4, y: 420 }, { x: 330, y: 425 }, 6);
    await phone.waitForTimeout(600);
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
  } finally {
    await phone.close();
  }
});

// the page the swipe back goes to is under the page that leaves, as on iOS
// (the visible one: the computer's sidebar has one too, hidden on a phone)
const scroller = (phone: Page) =>
  phone.locator('[data-n5-page]:not([data-n5-tab-hidden] *) .overflow-y-auto:visible').first();

test('while swiping back, the page underneath is the one it came from, where it was left', async ({ page, data }) => {
  data.addTimeline({ years: 1 });
  const { phone, hold, lift } = await homeScreenPhone(page);
  try {
    await phone.setViewportSize({ width: 390, height: 500 });
    await phone.goto('/library');
    await expect(phone.locator('[data-n5-library-row="n5_nav_trash"]')).toBeVisible();
    await scroller(phone).evaluate((element) => (element.scrollTop = 120));
    // a tap in place (a test click would first scroll the row into view, moving the page)
    await phone.locator('[data-n5-library-row="n5_nav_trash"]').evaluate((row) => (row as HTMLElement).click());
    await expect(phone).toHaveURL(Route.trash());

    await hold({ x: 4, y: 300 }, { x: 200, y: 302 });
    const under = phone.locator('[data-n5-swipe-under]');
    await expect(under).toBeVisible();
    await expect(under.locator('[data-n5-library-row="n5_nav_trash"]')).toHaveCount(1);
    expect(
      await under
        .locator('.overflow-y-auto:visible')
        .first()
        .evaluate((element) => element.scrollTop),
    ).toBe(120);
    // a little to the left, coming in as the page leaves
    expect((await under.boundingBox())!.x).toBeLessThan(0);

    await lift();
    await expect(phone).toHaveURL('/library');
    await expect(under).toHaveCount(0);
    // the real page, back where it was
    await expect.poll(() => scroller(phone).evaluate((element) => element.scrollTop)).toBe(120);
  } finally {
    await phone.close();
  }
});

test('tapping ‹ also comes back to where the page was left', async ({ page, data }) => {
  data.addTimeline({ years: 1 });
  const { phone } = await homeScreenPhone(page);
  try {
    await phone.setViewportSize({ width: 390, height: 500 });
    await phone.goto('/library');
    await expect(phone.locator('[data-n5-library-row="n5_nav_trash"]')).toBeVisible();
    await scroller(phone).evaluate((element) => (element.scrollTop = 120));
    // a tap in place (a test click would first scroll the row into view, moving the page)
    await phone.locator('[data-n5-library-row="n5_nav_trash"]').evaluate((row) => (row as HTMLElement).click());
    await expect(phone).toHaveURL(Route.trash());
    await phone.locator('[data-n5-back]').click();
    await expect(phone).toHaveURL('/library');
    await expect.poll(() => scroller(phone).evaluate((element) => element.scrollTop)).toBe(120);
  } finally {
    await phone.close();
  }
});

// the tabs kept, as an iPhone app's (lib/n5/shell/kept-tabs.svelte.ts)
const shownScroll = (phone: Page) =>
  phone.evaluate(() => {
    const scroller = [...document.querySelectorAll<HTMLElement>('[data-n5-user-area] *')]
      .filter((element) => !element.closest('[data-n5-tab-hidden]'))
      .find(
        (element) =>
          element.scrollHeight > element.clientHeight + 50 &&
          /(auto|scroll)/.test(getComputedStyle(element).overflowY) &&
          element.clientHeight > 300,
      );
    return scroller ? Math.round(scroller.scrollTop) : -1;
  });
const paintedPhotos = (phone: Page) =>
  phone.evaluate(
    () =>
      [
        ...document.querySelectorAll<HTMLImageElement>(
          '[data-n5-tab-root="photos"]:not([data-n5-tab-hidden]) [data-thumbnail-focus-container] img',
        ),
      ].filter((image) => image.complete && image.naturalWidth > 0).length,
  );

test('a tab gone to and back is as it was: where it was scrolled, its photos there at once, nothing asked again', async ({
  page,
  data,
}) => {
  data.addTimeline({ years: 2 });
  const { phone } = await homeScreenPhone(page);
  try {
    let asked = 0;
    phone.on('request', (request) => {
      if (request.url().includes('/api/timeline/bucket')) {
        asked++;
      }
    });
    await phone.goto(Route.photos());
    await expect(phone.locator('[data-thumbnail-focus-container]').first()).toBeVisible();
    for (let step = 0; step < 5; step++) {
      await phone.mouse.move(200, 500);
      await phone.mouse.wheel(0, 500);
      await phone.waitForTimeout(120);
    }
    await phone.waitForTimeout(600);
    const before = await shownScroll(phone);
    expect(before).toBeGreaterThan(1000);
    const askedBefore = asked;
    for (const tab of ['/library']) {
      await phone.locator(`[data-n5-tabbar] a[href^="${tab}"]`).click();
      await expect(phone).toHaveURL(new RegExp(`${tab}$`));
      await phone.locator('[data-n5-tabbar] a[href^="/photos"]').click();
      // at once, the next frame: the photos painted where they were (upstream built the page again: grey squares, at
      // the top)
      await phone.evaluate(() => new Promise(requestAnimationFrame));
      expect(await paintedPhotos(phone)).toBeGreaterThan(10);
      expect(await shownScroll(phone)).toBe(before);
      await expect(phone).toHaveURL(/\/photos$/);
    }
    expect(asked).toBe(askedBefore);
  } finally {
    await phone.close();
  }
});

test('a photo opened in an album, with the photos kept under, opens one viewer and closes back to the album', async ({
  page,
  data,
}) => {
  const assets = data.addTimeline({ years: 1 }).filter((asset) => asset.type === 'IMAGE');
  const album = data.createAlbum({ albumName: 'Trip', assetIds: assets.slice(0, 6).map(({ id }) => id) });
  const { phone } = await homeScreenPhone(page);
  try {
    await phone.goto(Route.photos());
    await expect(phone.locator('[data-thumbnail-focus-container]').first()).toBeVisible();
    // the album from the collections tab, where the albums are a row of cards now
    await phone.locator('[data-n5-tabbar] a[href^="/library"]').click();
    await phone.locator(`[data-n5-col-albums] a[href="/albums/${album.id}"]`).click();
    await expect(phone).toHaveURL(new RegExp(album.id));
    await phone.locator(`[data-n5-page]:not([data-n5-tab-hidden] *) [data-asset="${assets[2].id}"]`).click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    // the album's own viewer only (the kept photos' timeline opens none over another page)
    await expect(phone.locator('#immich-asset-viewer')).toHaveCount(1);
    await phone.locator('[data-n5-viewer-back] button').dispatchEvent('click');
    await expect(phone.locator('[data-n5-viewer-bar]')).toHaveCount(0);
    await expect(phone).toHaveURL(new RegExp(`/albums/${album.id}`));
  } finally {
    await phone.close();
  }
});

test('a memory opened from the photos closes back to the photos, as they were', async ({ page, data }) => {
  const assets = data.addTimeline({ years: 1 });
  const memory = factory.memory({ assets: assets.slice(0, 6), memoryAt: new Date().toISOString() });
  data.addMemories(memory);
  const { phone } = await homeScreenPhone(page);
  try {
    let asked = 0;
    phone.on('request', (request) => {
      if (request.url().includes('/api/timeline/bucket')) {
        asked++;
      }
    });
    await phone.goto(Route.photos());
    const play = phone.locator('[data-n5-featured-play]');
    await expect(play).toBeVisible();
    await expect.poll(() => paintedPhotos(phone)).toBeGreaterThan(5);
    const askedBefore = asked;
    await play.click();
    await expect(phone).toHaveURL(new RegExp(`/memories/${memory.id}`));
    await phone.getByRole('link', { name: 'close' }).click();
    // back where it was opened (upstream: the memories list, a page of another tab), the photos not built again
    await expect(phone).toHaveURL(/\/photos$/);
    expect(await paintedPhotos(phone)).toBeGreaterThan(5);
    expect(asked).toBe(askedBefore);
  } finally {
    await phone.close();
  }
});
