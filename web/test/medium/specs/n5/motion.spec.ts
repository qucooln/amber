import { Route } from '#lib/route.ts';
import { factory } from '#test/common/factories.ts';
import { expect, test } from '#test/medium/fixtures.ts';
import type { Page } from '@playwright/test';

// n5 (Amber, motion scheme B): the viewer grows out of its thumbnail and flies back into it, the
// photo follows the finger down to close, a page swiped back to is ready before the copy over it goes

// the suite runs with «reduce motion» (steady screenshots); the motions are what is tested here. The fixtures make
// their own page and keep it for the next test: set on it, and put back after
let size: { width: number; height: number } | null = null;
test.beforeEach(async ({ page }) => {
  size = page.viewportSize();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
});
test.afterEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  if (size) {
    await page.setViewportSize(size);
  }
});

type Box = { x: number; y: number; width: number; height: number };
const center = (box: Box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
const near = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.abs(a.x - b.x) <= 8 && Math.abs(a.y - b.y) <= 8;

// a phone with touch; standalone: as the iPhone home screen app
const phoneWithTouch = async (page: Page, standalone = false) => {
  const phone = await page.context().newPage();
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.emulateMedia({ reducedMotion: 'no-preference' });
  if (standalone) {
    await phone.addInitScript(() =>
      Object.defineProperty(navigator, 'standalone', { value: true, configurable: true }),
    );
  }
  const cdp = await phone.context().newCDPSession(phone);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  // Each touch carries the time it happens at, as a phone's touches carry the screen's: the lift right after the last
  // move happens then, however long the page takes to handle that move (the next touch is sent only once the page has
  // handled the last; untimed, the lift would take that wait for a finger held still, and let go at no speed)
  const touch = async (
    from: { x: number; y: number },
    to: { x: number; y: number },
    motion: number | { steps: number; stepMs: number },
    lift = true,
  ) => {
    const { steps, stepMs } = typeof motion === 'number' ? { steps: motion, stepMs: undefined } : motion;
    let time = Date.now();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from], timestamp: time / 1000 });
    for (let step = 1; step <= steps; step++) {
      const point = { x: from.x + ((to.x - from.x) * step) / steps, y: from.y + ((to.y - from.y) * step) / steps };
      time = stepMs === undefined ? Date.now() : time + stepMs;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point], timestamp: time / 1000 });
      // (a finger lifts right after its last move: one waiting first has stopped, and lets go at no speed)
      if (step < steps || !lift) {
        await phone.waitForTimeout(16);
      }
    }
    if (lift) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: (time + 2) / 1000 });
    }
  };
  const lift = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return { phone, touch, lift };
};

// a touch move listener that may stop scrolling makes every scroll on the page wait for the page's script (iOS sends
// the touches through it first): only where a gesture needs it
const blockingTouchMoves = async (phone: Page) => {
  const cdp = await phone.context().newCDPSession(phone);
  const { result } = await cdp.send('Runtime.evaluate', { expression: 'window' });
  const { listeners } = await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId! });
  await cdp.detach();
  return listeners.filter(({ type, passive }) => type === 'touchmove' && !passive).length;
};

// where the flying photo is, frame by frame, while `act` runs
const flight = async (page: Page, act: () => Promise<unknown>, ms = 900) => {
  const sampling = page.evaluate(
    (ms) =>
      new Promise<{ x: number; y: number }[]>((resolve) => {
        const samples: { x: number; y: number }[] = [];
        const start = performance.now();
        const tick = () => {
          const fly = document.querySelector('[data-n5-viewer-fly]');
          if (fly) {
            const box = fly.getBoundingClientRect();
            samples.push({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
          }
          if (performance.now() - start < ms) {
            requestAnimationFrame(tick);
          } else {
            resolve(samples);
          }
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );
  await act();
  return sampling;
};

const photoBox = (page: Page) => page.locator('#immich-asset-viewer [data-n5-photo-box]').first();
// the share of the screen two screenshots differ in (a channel off by more than a little)
const changedShare = (page: Page, before: Buffer, after: Buffer) =>
  page.evaluate(
    async ([a, b]) => {
      const pixels = async (data: string) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight);
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, canvas.width, canvas.height).data;
      };
      const [x, y] = await Promise.all([pixels(a), pixels(b)]);
      let changed = 0;
      for (let index = 0; index < x.length; index += 4) {
        if ([0, 1, 2].some((channel) => Math.abs(x[index + channel] - y[index + channel]) > 48)) {
          changed++;
        }
      }
      return changed / (x.length / 4);
    },
    [before.toString('base64'), after.toString('base64')],
  );
// the photos beside on the strip, those on the screen (they wait off it, ready)
const neighborsInSight = (page: Page) =>
  page.evaluate(
    () =>
      [...document.querySelectorAll('[data-n5-viewer-neighbor]')].filter((element) => {
        const { x, width } = element.getBoundingClientRect();
        return width > 0 && x + width > 1 && x < innerWidth - 1;
      }).length,
  );
// a photo's thumbnail (not a video's), a few rows down
const photoThumbnail = (page: Page, assets: { id: string; type: string }[]) =>
  page.locator(
    `[data-thumbnail-focus-container][data-asset="${assets.filter((asset) => asset.type === 'IMAGE')[4].id}"]`,
  );

test('the photo grows out of its thumbnail and flies back into it', async ({ page, data }) => {
  const assets = data.addTimeline({ years: 1 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/photos');
  const thumbnail = photoThumbnail(page, assets);
  await expect(thumbnail).toBeVisible();
  const from = center((await thumbnail.boundingBox())!);

  const opening = await flight(page, () => thumbnail.click());
  await expect(page.locator('[data-n5-viewer-bar]')).toBeVisible();
  const photo = center((await photoBox(page).boundingBox())!);
  expect(opening.length).toBeGreaterThan(5);
  expect(near(opening[0], from)).toBe(true);
  expect(near(opening.at(-1)!, photo)).toBe(true);
  await expect(page.locator('[data-n5-viewer-fly]')).toHaveCount(0);

  const closing = await flight(page, () => page.locator('[data-n5-viewer-back] button').click());
  await expect(page.locator('[data-n5-viewer-bar]')).toHaveCount(0);
  expect(closing.length).toBeGreaterThan(5);
  expect(near(closing[0], photo)).toBe(true);
  expect(near(closing.at(-1)!, from)).toBe(true);
  await expect(page.locator('[data-n5-viewer-fly]')).toHaveCount(0);
  await expect(thumbnail).toBeVisible();
});

test('a tapped photo starts growing at once, while its details are still on their way, and lands where the viewer shows it', async ({
  page,
  data,
}) => {
  const assets = data.addTimeline({ years: 1 });
  const { phone } = await phoneWithTouch(page);
  try {
    // the photo's details come late (a slow network: the viewer waits for them)
    await phone.route(/\/api\/assets\/[0-9a-f-]{36}(\?|$)/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      await route.fallback();
    });
    await phone.goto('/photos');
    const thumbnail = photoThumbnail(phone, assets);
    await expect(thumbnail).toBeVisible();
    await phone.waitForTimeout(500);
    const box = (await thumbnail.boundingBox())!;
    const timing = phone.evaluate(
      () =>
        new Promise<{ grows: number; samples: { t: number; x: number; y: number; width: number }[] }>((resolve) => {
          let up = 0;
          addEventListener('touchend', () => (up = performance.now()), { capture: true, once: true });
          const samples: { t: number; x: number; y: number; width: number }[] = [];
          let grows = -1;
          const start = performance.now();
          const tick = (now: number) => {
            const fly = document.querySelector('[data-n5-viewer-fly]');
            if (fly && up) {
              const rect = fly.getBoundingClientRect();
              samples.push({ t: now - up, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, width: rect.width });
              if (grows < 0) {
                grows = now - up;
              }
            }
            if (now - start < 1500) {
              requestAnimationFrame(tick);
            } else {
              resolve({ grows, samples });
            }
          };
          requestAnimationFrame(tick);
        }),
    );
    await phone.waitForTimeout(50);
    const cdp = await phone.context().newCDPSession(phone);
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await phone.waitForTimeout(80);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const { grows, samples } = await timing;
    // on the screen within the frames right after the lift (as iPhone Photos), not once the details are in (300 ms)
    expect(grows).toBeGreaterThanOrEqual(0);
    expect(grows).toBeLessThan(60);
    // and growing already before they are in
    expect(samples.findLast(({ t }) => t < 250)!.width).toBeGreaterThan(box.width * 1.5);
    // it lands on the viewer's photo
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    await expect(phone.locator('[data-n5-viewer-fly]')).toHaveCount(0);
    const photo = center((await photoBox(phone).boundingBox())!);
    expect(near(samples.at(-1)!, photo)).toBe(true);
  } finally {
    await phone.close();
  }
});

test('while the viewer is open, the page under it keeps its layout', async ({ page, data }) => {
  const assets = data.addTimeline({ years: 1 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/photos');
  const thumbnail = photoThumbnail(page, assets);
  await thumbnail.click();
  await expect(page.locator('[data-n5-viewer-bar]')).toBeVisible();
  await page.waitForTimeout(600);
  const area = page.locator('[data-n5-user-area]');
  // covered by the viewer, out of reach and of the reading order, but laid out and painted: its pictures stay
  // decoded, its place stays known for the way back, a swipe or a drag down shows it at once
  await expect(area).toHaveAttribute('aria-hidden', 'true');
  expect(await area.evaluate((element) => getComputedStyle(element).pointerEvents)).toBe('none');
  expect(await area.evaluate((element) => getComputedStyle(element).display)).not.toBe('none');
  const box = await thumbnail.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(0);
});

test('dragging the photo down follows the finger and closes it; a short drag springs back', async ({ page, data }) => {
  const assets = data.addTimeline({ years: 1 });
  const { phone, touch, lift } = await phoneWithTouch(page);
  try {
    await phone.goto('/photos');
    await photoThumbnail(phone, assets).click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    await phone.waitForTimeout(600);

    // a little way, slowly: back in place
    await touch({ x: 200, y: 420 }, { x: 205, y: 470 }, 20);
    await phone.waitForTimeout(500);
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    expect(await photoBox(phone).evaluate((element) => getComputedStyle(element).transform)).toBe('none');

    // further, held: the photo smaller, the page under it showing
    await touch({ x: 200, y: 420 }, { x: 215, y: 640 }, 20, false);
    expect(await photoBox(phone).evaluate((element) => element.style.transform)).toContain('scale');
    await expect(phone.locator('[data-n5-user-area]')).toBeVisible();
    await lift();
    await expect(phone.locator('[data-n5-viewer-bar]')).toHaveCount(0);
    await expect(phone.locator('[data-n5-viewer-fly]')).toHaveCount(0, { timeout: 2000 });
  } finally {
    await phone.close();
  }
});

test('while a swipe still slides the next photo in, a drag down takes it from there: springs back, or closes it', async ({
  page,
  data,
}) => {
  const assets = data.addTimeline({ years: 1 });
  const { phone, touch, lift } = await phoneWithTouch(page);
  try {
    await phone.goto('/photos');
    await photoThumbnail(phone, assets).click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    await phone.waitForTimeout(700);
    const paging = phone.locator('#immich-asset-viewer[data-n5-paging]');

    // flicked on, and while the next photo still slides in, a short drag down: back in place, on that photo
    let before = phone.url();
    await touch({ x: 300, y: 420 }, { x: 140, y: 422 }, 4);
    await phone.waitForTimeout(250);
    await expect(paging).toHaveCount(1);
    await touch({ x: 200, y: 420 }, { x: 204, y: 470 }, 10);
    await expect(paging).toHaveCount(0, { timeout: 1500 });
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    expect(phone.url()).not.toBe(before);
    await expect.poll(() => photoBox(phone).evaluate((element) => getComputedStyle(element).transform)).toBe('none');

    // again, and dragged further: the photo follows the finger, and closes
    before = phone.url();
    await touch({ x: 300, y: 420 }, { x: 140, y: 422 }, 4);
    await phone.waitForTimeout(250);
    await expect(paging).toHaveCount(1);
    await touch({ x: 200, y: 420 }, { x: 215, y: 640 }, 12, false);
    expect(await photoBox(phone).evaluate((element) => element.style.transform)).toContain('scale');
    expect(phone.url()).not.toBe(before);
    await lift();
    await expect(phone.locator('[data-n5-viewer-bar]')).toHaveCount(0);
    await expect(phone.locator('[data-n5-viewer-fly]')).toHaveCount(0, { timeout: 2000 });
  } finally {
    await phone.close();
  }
});

test('a page swiped back to has its pictures before the copy over it goes, and the copy fades', async ({
  page,
  data,
}) => {
  const assets = data.addTimeline({ years: 1 });
  data.addAlbums(
    ['Traveling / A', 'Traveling / B', 'Pets', 'Docs'].map((albumName, index) =>
      factory.album({ albumName, albumThumbnailAssetId: assets[index * 5].id }),
    ),
  );
  const { phone, touch } = await phoneWithTouch(page, true);
  try {
    await phone.goto('/albums');
    await expect(phone.locator('[data-n5-folder-tile="Traveling"]')).toBeVisible();
    await phone.locator('[data-n5-folder-tile="Traveling"]').click();
    await expect(phone).toHaveURL('/albums/folder?path=Traveling');
    // in, from the right (a swipe waits for that)
    await phone.waitForTimeout(500);
    // from now on the pictures take a while (a phone on the network, not the test's memory)
    await phone.route(/\/api\/assets\/[^/]+\/thumbnail/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 250));
      await route.continue();
    });
    type Frame = { under: boolean; opacity: number; blank: number };
    const sampling = phone.evaluate(
      () =>
        new Promise<Frame[]>((resolve) => {
          const frames: Frame[] = [];
          const start = performance.now();
          const tick = () => {
            const under = document.querySelector<HTMLElement>('[data-n5-swipe-under]');
            const blank = [...document.querySelectorAll('[data-n5-page]:not([data-n5-tab-hidden] *) img')].filter(
              (element) => {
                const box = element.getBoundingClientRect();
                return box.bottom > 0 && box.top < innerHeight && !(element as HTMLImageElement).complete;
              },
            ).length;
            frames.push({ under: !!under, opacity: under ? Number(getComputedStyle(under).opacity) : 0, blank });
            if (performance.now() - start < 3000) {
              requestAnimationFrame(tick);
            } else {
              resolve(frames);
            }
          };
          requestAnimationFrame(tick);
        }),
    );
    await touch({ x: 4, y: 420 }, { x: 330, y: 425 }, 8);
    await expect(phone).toHaveURL('/albums');
    const frames = await sampling;
    const firstUncovered = frames.findIndex((frame, index) => index > 0 && !frame.under && frames[index - 1].under);
    expect(firstUncovered).toBeGreaterThan(0);
    // no frame shows the real page with a picture still missing
    expect(frames.slice(firstUncovered).every((frame) => frame.blank === 0)).toBe(true);
    // the copy faded out rather than vanished
    expect(frames.some((frame) => frame.under && frame.opacity > 0 && frame.opacity < 1)).toBe(true);
  } finally {
    await phone.close();
  }
});

test('a thumbnail dims while it is pressed, as on iOS', async ({ page, data }) => {
  data.addTimeline({ years: 1 });
  // what the photos page asks about a thumbnail under the pointer
  await page.route('**/api/n5/footage/assets', (route) => route.fulfill({ json: [] }));
  await page.goto('/photos');
  const thumbnail = page.locator('[data-thumbnail-focus-container]').nth(2);
  await expect(thumbnail).toBeVisible();
  const box = (await thumbnail.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  // iOS waits a moment (a scroll may be starting), then dims; well before a long press (selecting)
  await page.waitForTimeout(150);
  const pressed = await thumbnail.evaluate((element) => Number(getComputedStyle(element).opacity));
  // let go elsewhere: no click
  await page.mouse.move(5, 5);
  await page.mouse.up();
  expect(pressed).toBeLessThan(1);
});

test.describe('with «reduce motion»', () => {
  test('the viewer just appears and goes, nothing flies', async ({ page, data }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const assets = data.addTimeline({ years: 1 });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/photos');
    const thumbnail = photoThumbnail(page, assets);
    await expect(thumbnail).toBeVisible();
    const opening = await flight(page, () => thumbnail.click(), 500);
    await expect(page.locator('[data-n5-viewer-bar]')).toBeVisible();
    const closing = await flight(page, () => page.locator('[data-n5-viewer-back] button').click(), 500);
    await expect(page.locator('[data-n5-viewer-bar]')).toHaveCount(0);
    expect(opening.length + closing.length).toBe(0);
  });
});

// the page shown, frame by frame: which one (a new page is a new element) and where it is
const pageFrames = (page: Page, ms = 1200) =>
  page.evaluate(
    (ms) =>
      new Promise<{ id: number; x: number; opacity: number; under: boolean }[]>((resolve) => {
        const frames: { id: number; x: number; opacity: number; under: boolean }[] = [];
        const ids = new WeakMap<Element, number>();
        const start = performance.now();
        const tick = () => {
          const element = document.querySelector('[data-n5-page]:not([data-n5-tab-hidden] *)');
          if (element) {
            if (!ids.has(element)) {
              ids.set(element, frames.length === 0 ? 0 : frames.at(-1)!.id + 1);
            }
            frames.push({
              id: ids.get(element)!,
              x: element.getBoundingClientRect().x,
              opacity: Number(getComputedStyle(element).opacity),
              under: !!document.querySelector('[data-n5-swipe-under]'),
            });
          }
          if (performance.now() - start < ms) {
            requestAnimationFrame(tick);
          } else {
            resolve(frames);
          }
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );

test('on a phone a page under a tab slides in from the right over the page it came from, and back out', async ({
  page,
  data,
}) => {
  data.addAlbums(factory.album({ albumName: 'Traveling / Italy' }));
  const { phone } = await phoneWithTouch(page);
  try {
    await phone.goto('/albums');
    await expect(phone.locator('[data-n5-folder-tile="Traveling"]')).toBeVisible();
    let frames = pageFrames(phone);
    await phone.locator('[data-n5-folder-tile="Traveling"]').click();
    await expect(phone).toHaveURL('/albums/folder?path=Traveling');
    let seen = await frames;
    const arriving = seen.filter((frame) => frame.id === 1);
    // never shown in place before it moves: it comes in from the right, over the copy of the albums
    expect(arriving[0].x).toBeGreaterThan(100);
    expect(arriving.some((frame) => frame.under)).toBe(true);
    expect(arriving.at(-1)!.x).toBe(0);

    frames = pageFrames(phone);
    await phone.locator('[data-n5-back]').click();
    await expect(phone).toHaveURL('/albums');
    seen = await frames;
    const leaving = seen.filter((frame) => frame.id === 0);
    // it goes out to the right first, then the albums are there
    expect(Math.max(...leaving.map((frame) => frame.x))).toBeGreaterThan(100);
    expect(seen.at(-1)!.x).toBe(0);
    expect(seen.at(-1)!.under).toBe(false);
  } finally {
    await phone.close();
  }
});

test('on a computer a page under a tab fades in', async ({ page, data }) => {
  data.addAlbums(factory.album({ albumName: 'Traveling / Italy' }));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/albums');
  await expect(page.locator('[data-n5-folder-tile="Traveling"]')).toBeVisible();
  const frames = pageFrames(page, 600);
  await page.locator('[data-n5-folder-tile="Traveling"]').click();
  await expect(page).toHaveURL('/albums/folder?path=Traveling');
  const seen = await frames;
  const arriving = seen.filter((frame) => frame.id === 1);
  expect(arriving[0].opacity).toBeLessThan(0.5);
  expect(arriving.at(-1)!.opacity).toBe(1);
});

// an element's place and look, frame by frame, while `act` runs
const watch = (page: Page, selector: string, ms = 600) =>
  page.evaluate(
    ([selector, ms]) =>
      new Promise<{ y: number; opacity: number; scale: number }[]>((resolve) => {
        const frames: { y: number; opacity: number; scale: number }[] = [];
        const start = performance.now();
        const tick = () => {
          const element = document.querySelector(selector);
          if (element) {
            const style = getComputedStyle(element);
            const matrix = style.transform === 'none' ? null : new DOMMatrix(style.transform);
            frames.push({
              y: element.getBoundingClientRect().y,
              opacity: Number(style.opacity),
              scale: matrix ? Math.hypot(matrix.a, matrix.b) : 1,
            });
          }
          if (performance.now() - start < ms) {
            requestAnimationFrame(tick);
          } else {
            resolve(frames);
          }
        };
        requestAnimationFrame(tick);
      }),
    [selector, ms] as const,
  );

test('selecting: the action bar rises as the tab bar sinks, and a check pops', async ({ page, data, app }) => {
  const [asset] = data.addTimeline({ years: 1 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/photos');
  await expect(page.locator('[data-n5-tabbar]')).toBeVisible();
  const bar = watch(page, "[data-n5-selection-bar] > [data-testid='control-bar']", 2000);
  const tabs = watch(page, '[data-n5-tabbar]', 2000);
  const check = watch(page, "[role='checkbox'][aria-checked='true'] > div", 2000);
  await app.timeline.select(asset);
  const rising = await bar;
  expect(rising[0].y).toBeGreaterThan(rising.at(-1)!.y + 20);
  const sinking = await tabs;
  expect(Math.max(...sinking.map((frame) => frame.y))).toBeGreaterThan(sinking[0].y + 10);
  const popping = await check;
  expect(popping[0].scale).toBeLessThan(0.95);
  expect(popping.at(-1)!.scale).toBeCloseTo(1, 1);
});

test('the current tab tapped again goes back to the top of its page', async ({ page, data }) => {
  data.addAlbums(Array.from({ length: 12 }, (_, index) => factory.album({ albumName: `Album ${index}` })));
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto('/library');
  const scroller = page.locator('[data-n5-page]:not([data-n5-tab-hidden] *) .overflow-y-auto:visible').first();
  await expect(scroller).toBeVisible();
  await scroller.evaluate((element) => (element.scrollTop = 300));
  await page.locator('[data-n5-tabbar]').getByRole('link', { name: 'Library', exact: true }).click();
  await expect.poll(() => scroller.evaluate((element) => element.scrollTop)).toBe(0);
  await expect(page).toHaveURL('/library');
});

// iOS scrolls the document back to its top on a tap on the status bar; the pages scroll inside their own boxes (the
// document never did), so the tap did nothing. Played here as iOS does it: the document scrolled up smoothly, no finger
// on the page
test('on an iPhone a tap on the status bar takes the page back to its top, not a drag nor a navigation', async ({
  page,
  data,
}) => {
  data.addTimeline({ years: 1 });
  const { phone, touch, lift } = await phoneWithTouch(page);
  try {
    await phone.addInitScript(() =>
      Object.defineProperty(navigator, 'userAgent', {
        get: () =>
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      }),
    );
    await phone.goto('/photos');
    const grid = phone.locator('#asset-grid');
    await expect(grid).toBeVisible();
    await phone.waitForTimeout(800);
    const scrolled = () => grid.evaluate((element) => element.scrollTop);
    await grid.evaluate((element) => (element.scrollTop = 2500));
    await phone.waitForTimeout(300);

    // a photo opened and closed (navigations, which scroll the document to its top themselves): the list stays
    await grid.evaluate((element) =>
      [...element.querySelectorAll<HTMLElement>('[data-thumbnail-focus-container]')]
        .find((thumbnail) => {
          const { top, bottom } = thumbnail.getBoundingClientRect();
          return top > 200 && bottom < 600 && !thumbnail.querySelector('[data-testid="video"]');
        })!
        .click(),
    );
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeAttached();
    await phone.waitForTimeout(700);
    await touch({ x: 200, y: 400 }, { x: 205, y: 760 }, 8);
    await expect(phone.locator('[data-n5-viewer-bar]')).toHaveCount(0);
    await phone.waitForTimeout(1200);
    const kept = await scrolled();
    expect(kept).toBeGreaterThan(1500);

    // a finger moving the document (a drag that overflows the list): no tap. (On the page's title: on a thumbnail, the
    // finger lifted would open it)
    const title = (await phone.locator('[data-n5-page]:not([data-n5-tab-hidden] *) h1').first().boundingBox())!;
    const on = { x: title.x + 20, y: title.y + title.height / 2 };
    await touch(on, { x: on.x, y: on.y + 10 }, 2, false);
    await phone.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' }));
    await phone.waitForTimeout(600);
    expect(await scrolled()).toBe(kept);
    await lift();
    await phone.waitForTimeout(1200);
    expect(await scrolled()).toBe(kept);

    // the status bar tapped: the document is a pixel down, iOS scrolls it up, the list goes back to its top
    expect(await phone.evaluate(() => scrollY)).toBe(1);
    await phone.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' }));
    await expect.poll(scrolled, { timeout: 3000 }).toBe(0);
    // and the document a pixel down again, ready for the next tap
    await expect.poll(() => phone.evaluate(() => scrollY)).toBe(1);
  } finally {
    await phone.close();
  }
});

test('a dialog on a phone is a sheet rising from the bottom, and dragged down it closes', async ({ page, data }) => {
  data.addAlbums(factory.album({ albumName: 'Traveling / Italy' }));
  const { phone, touch } = await phoneWithTouch(page);
  try {
    await phone.goto('/albums/folder?path=Traveling');
    await expect(phone.getByRole('button', { name: 'New album in this folder', exact: true })).toBeVisible();
    // (in a Safari tab: no edge swipe, and no sheet yet to hold the touch moves)
    expect(await blockingTouchMoves(phone)).toBe(0);
    const rising = watch(phone, '[data-dialog-content]', 2500);
    await phone.getByRole('button', { name: 'New album in this folder', exact: true }).click();
    const frames = await rising;
    expect(await blockingTouchMoves(phone)).toBe(1);
    expect(frames[0].y).toBeGreaterThan(frames.at(-1)!.y + 50);
    const card = phone.locator('[data-dialog-content] > div > div').first();
    const box = (await card.boundingBox())!;
    // down to the bottom of the screen, the page dimmed above it
    expect(Math.abs(box.y + box.height - 844)).toBeLessThanOrEqual(1);
    expect(box.y).toBeGreaterThan(100);

    await touch({ x: 195, y: box.y + 20 }, { x: 195, y: box.y + 320 }, 12);
    await expect(phone.locator('[data-dialog-content]')).toHaveCount(0);
    await expect.poll(() => blockingTouchMoves(phone)).toBe(0);
  } finally {
    await phone.close();
  }
});

test("upstream's menus grow out of their button", async ({ page, data }) => {
  data.addAlbums(factory.album({ albumName: 'Pets' }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/albums');
  await page.locator('[data-n5-albums] button').first().waitFor();
  // upstream's menu moves as a whole (its scroll box), not its list
  const menu = watch(page, 'div:has(> [role="menu"])', 400);
  await page.locator('[data-n5-albums] button').first().click();
  const seen = await menu;
  const frames = seen.filter((frame) => frame.opacity > 0);
  expect(Math.min(...frames.map((frame) => frame.scale))).toBeLessThan(0.99);
  expect(frames.at(-1)!.scale).toBeCloseTo(1, 2);
});

test('on a phone the photo moves up out of the way of the info', async ({ page, data }) => {
  const assets = data.addTimeline({ years: 1 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/photos');
  await photoThumbnail(page, assets).click();
  await expect(page.locator('[data-n5-viewer-bar]')).toBeVisible();
  await page.waitForTimeout(600);
  const before = (await photoBox(page).boundingBox())!;
  await page.getByTestId('asset-viewer-navbar-actions').getByRole('button', { name: 'info', exact: true }).click();
  await expect(page.locator('[data-n5-detail-panel]')).toBeVisible();
  await page.waitForTimeout(600);
  const after = (await photoBox(page).boundingBox())!;
  const panel = (await page.locator('[data-n5-detail-panel]').boundingBox())!;
  expect(after.y).toBeLessThan(before.y);
  expect(after.y + after.height).toBeLessThanOrEqual(panel.y + 1);
});

// the timeline's own scroll box
const timelineScroll = (page: Page) =>
  page.evaluate(() => {
    const scroller = [...document.querySelectorAll<HTMLElement>('[data-n5-user-area] *')].find(
      (element) =>
        element.scrollHeight > element.clientHeight + 50 &&
        /(auto|scroll)/.test(getComputedStyle(element).overflowY) &&
        element.clientHeight > 300,
    );
    return scroller ? Math.round(scroller.scrollTop) : -1;
  });

test('the photos stay where they were under the viewer and after it closes', async ({ page, data }) => {
  data.addTimeline({ years: 1 });
  const { phone, touch } = await phoneWithTouch(page);
  try {
    await phone.goto('/photos');
    await expect(phone.locator('[data-thumbnail-focus-container]').first()).toBeVisible();
    for (let step = 0; step < 6; step++) {
      await phone.mouse.move(200, 500);
      await phone.mouse.wheel(0, 500);
      await phone.waitForTimeout(150);
    }
    await phone.waitForTimeout(800);
    const before = await timelineScroll(phone);
    expect(before).toBeGreaterThan(1000);
    const id = await phone.evaluate(
      () =>
        [...document.querySelectorAll<HTMLElement>('[data-thumbnail-focus-container]')].find((element) => {
          const { top, bottom } = element.getBoundingClientRect();
          return top > 250 && bottom < 650 && !element.querySelector('[data-testid="video"]');
        })?.dataset.asset ?? '',
    );
    const thumbnail = phone.locator(`[data-asset="${id}"]`);
    const place = (await thumbnail.boundingBox())!.y;
    await thumbnail.click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    await phone.waitForTimeout(800);
    // under the viewer, the photos where they were (shown again by a drag down)
    expect(await timelineScroll(phone)).toBe(before);

    await touch({ x: 200, y: 400 }, { x: 200, y: 700 }, 15);
    await expect(phone.locator('[data-n5-viewer-bar]')).toHaveCount(0);
    await phone.waitForTimeout(900);
    expect(await timelineScroll(phone)).toBe(before);
    expect((await thumbnail.boundingBox())!.y).toBe(place);
  } finally {
    await phone.close();
  }
});

test('paged to another photo, the photos underneath are not sent to the top, and closing does not jump them', async ({
  page,
  data,
}) => {
  data.addTimeline({ years: 1 });
  const { phone, touch } = await phoneWithTouch(page);
  try {
    await phone.goto('/photos');
    await expect(phone.locator('[data-thumbnail-focus-container]').first()).toBeVisible();
    for (let step = 0; step < 6; step++) {
      await phone.mouse.move(200, 500);
      await phone.mouse.wheel(0, 500);
      await phone.waitForTimeout(150);
    }
    await phone.waitForTimeout(800);
    expect(await timelineScroll(phone)).toBeGreaterThan(1000);
    const id = await phone.evaluate(
      () =>
        [...document.querySelectorAll<HTMLElement>('[data-thumbnail-focus-container]')].find((element) => {
          const { top, bottom } = element.getBoundingClientRect();
          return top > 250 && bottom < 650 && !element.querySelector('[data-testid="video"]');
        })?.dataset.asset ?? '',
    );
    await phone.locator(`[data-asset="${id}"]`).click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    await phone.waitForTimeout(900);
    // a quick swipe across the middle: the photo before
    await touch({ x: 120, y: 420 }, { x: 330, y: 425 }, 4);
    await expect(phone).not.toHaveURL(new RegExp(id));
    await phone.waitForTimeout(900);
    // (upstream's scroll after a navigation sent them to the top: a page from one photo to another is no way out)
    const under = await timelineScroll(phone);
    expect(under).toBeGreaterThan(500);
    await phone.locator('[data-n5-viewer-back] button').dispatchEvent('click');
    await expect(phone.locator('[data-n5-viewer-bar]')).toHaveCount(0);
    await phone.waitForTimeout(900);
    expect(Math.abs((await timelineScroll(phone)) - under)).toBeLessThan(2);
  } finally {
    await phone.close();
  }
});

test('swiped sideways, the next photo comes in beside this one and takes its place; a short swipe springs back', async ({
  page,
  data,
}) => {
  const assets = data.addTimeline({ years: 1 });
  const { phone, touch, lift } = await phoneWithTouch(page);
  try {
    await phone.goto('/photos');
    await photoThumbnail(phone, assets).click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    await phone.waitForTimeout(700);
    const first = phone.url();

    // a little way: back in place, still this photo
    await touch({ x: 300, y: 420 }, { x: 240, y: 422 }, 15);
    // (iOS's scroll physics settle in about 0.7 s)
    await phone.waitForTimeout(900);
    expect(phone.url()).toBe(first);
    expect(await neighborsInSight(phone)).toBe(0);

    // halfway, held: the next one beside it
    await touch({ x: 330, y: 420 }, { x: 150, y: 422 }, 15, false);
    const neighbor = (await phone.locator('[data-n5-viewer-neighbor="next"]').boundingBox())!;
    expect(neighbor.x).toBeGreaterThan(0);
    expect(neighbor.x).toBeLessThan(390);
    const sliding = phone.evaluate(
      () =>
        new Promise<number[]>((resolve) => {
          const xs: number[] = [];
          const start = performance.now();
          // the one beside now, followed as it comes in
          const element = document.querySelector('[data-n5-viewer-neighbor="next"]');
          const tick = () => {
            if (element) {
              xs.push(Math.round(element.getBoundingClientRect().x));
            }
            if (performance.now() - start < 700) {
              requestAnimationFrame(tick);
            } else {
              resolve(xs);
            }
          };
          requestAnimationFrame(tick);
        }),
    );
    await lift();
    const xs = await sliding;
    // it slid into place over several frames, not in one
    expect(xs.filter((x) => x > 5 && x < neighbor.x - 5).length).toBeGreaterThan(3);
    await expect(phone).not.toHaveURL(first);
    await expect.poll(() => neighborsInSight(phone)).toBe(0);
    await expect.poll(() => photoBox(phone).evaluate((element) => element.style.transform)).toBe('');
    // the viewer's own photo shows again
    await expect(phone.locator('#immich-asset-viewer[data-n5-paging]')).toHaveCount(0);
    await expect(photoBox(phone)).toBeVisible();
  } finally {
    await phone.close();
  }
});

test('the photos beside are ready before the finger moves: off the screen, decoded, on their own layer', async ({
  page,
  data,
}) => {
  const assets = data.addTimeline({ years: 1 });
  const { phone, touch, lift } = await phoneWithTouch(page);
  try {
    await phone.goto('/photos');
    await photoThumbnail(phone, assets).click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    await phone.waitForTimeout(700);
    // the finger down, not moved yet
    await touch({ x: 300, y: 420 }, { x: 300, y: 420 }, 0, false);
    await expect
      .poll(() =>
        phone.evaluate(() => {
          const next = document.querySelector<HTMLImageElement>('[data-n5-viewer-neighbor="next"]');
          return next
            ? {
                decoded: next.complete && next.naturalWidth > 0,
                off: next.getBoundingClientRect().x >= innerWidth,
                layer: getComputedStyle(next).willChange,
              }
            : null;
        }),
      )
      .toEqual({ decoded: true, off: true, layer: 'transform' });
    await lift();
  } finally {
    await phone.close();
  }
});

test('let go, the viewer changes to the next photo at once, while the strip still slides', async ({ page, data }) => {
  const assets = data.addTimeline({ years: 1 });
  const { phone, touch, lift } = await phoneWithTouch(page);
  try {
    await phone.goto('/photos');
    await photoThumbnail(phone, assets).click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    await phone.waitForTimeout(700);
    const first = new URL(phone.url()).pathname;
    await touch({ x: 330, y: 420 }, { x: 120, y: 422 }, 10, false);
    const changed = phone.evaluate(
      (first) =>
        new Promise<number>((resolve) => {
          const start = performance.now();
          const tick = () =>
            location.pathname === first ? requestAnimationFrame(tick) : resolve(performance.now() - start);
          requestAnimationFrame(tick);
        }),
      first,
    );
    await lift();
    // (the strip takes 300ms to slide)
    expect(await changed).toBeLessThan(250);
  } finally {
    await phone.close();
  }
});

test('flicked again and again, quickly, it goes on photo after photo', async ({ page, data }) => {
  const assets = data.addTimeline({ years: 1 });
  const { phone, touch } = await phoneWithTouch(page);
  try {
    await phone.goto('/photos');
    await photoThumbnail(phone, assets).click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    await phone.waitForTimeout(700);
    const visited = phone.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const seen = new Set([location.pathname]);
          const start = performance.now();
          const tick = () => {
            seen.add(location.pathname);
            if (performance.now() - start < 3500) {
              requestAnimationFrame(tick);
            } else {
              resolve(seen.size);
            }
          };
          requestAnimationFrame(tick);
        }),
    );
    for (let flick = 0; flick < 4; flick++) {
      await touch({ x: 300, y: 420 }, { x: 140, y: 422 }, 4);
      await phone.waitForTimeout(60);
    }
    // the photo shown and four more
    expect(await visited).toBe(5);
    // settled: the viewer's own photo, nothing beside it in sight
    await expect(phone.locator('#immich-asset-viewer[data-n5-paging]')).toHaveCount(0);
    expect(await neighborsInSight(phone)).toBe(0);
  } finally {
    await phone.close();
  }
});

// log footage restored live: a canvas over the video (FootageColorOverlay), as the user's D-Log clips
const CUBE = ['LUT_3D_SIZE 2', ...Array.from({ length: 8 }, (_, i) => `${i & 1} ${(i >> 1) & 1} ${(i >> 2) & 1}`)].join(
  '\n',
);
const restored = async (phone: Page, id: string) => {
  await phone.route(`**/api/n5/assets/${id}/color`, (route) =>
    route.fulfill({
      json: {
        assetId: id,
        profile: 'dlog',
        camera: 'DJI',
        restorable: true,
        restore: true,
        lut: 'Rec709 V1.0.cube',
        effectiveLut: 'Rec709 V1.0.cube',
        luts: ['Rec709 V1.0.cube'],
      },
    }),
  );
  await phone.route('**/api/n5/luts/**', (route) => route.fulfill({ body: CUBE, contentType: 'text/plain' }));
};

test('a video dragged down shrinks as a whole, its restored colors with it, its controls fading', async ({
  page,
  data,
}) => {
  const video = data.addTimeline({ years: 1 }).find((asset) => asset.type === 'VIDEO')!;
  const { phone, touch, lift } = await phoneWithTouch(page);
  try {
    await restored(phone, video.id);
    await phone.goto(Route.viewAsset({ id: video.id }));
    await expect(phone.locator('[data-n5-color-toolbar]')).toBeVisible();
    const layer = phone.locator('#immich-asset-viewer media-controller > [slot="gestures-chrome"][noautohide]');
    const before = (await layer.boundingBox())!;
    await touch({ x: 200, y: 380 }, { x: 205, y: 620 }, 10, false);
    await phone.waitForTimeout(80);
    const held = await phone.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const video = box('#immich-asset-viewer video, #immich-asset-viewer hls-video');
      const layer = box('#immich-asset-viewer media-controller > [slot="gestures-chrome"][noautohide]');
      return {
        video: { x: video.x + video.width / 2, y: video.y + video.height / 2, width: video.width },
        layer: { x: layer.x + layer.width / 2, y: layer.y + layer.height / 2, width: layer.width },
        controls: Number(getComputedStyle(document.querySelector('#immich-asset-viewer media-control-bar')!).opacity),
      };
    });
    // the restored picture moved and shrank with the video, centred on it: one picture, not two
    expect(held.layer.width).toBeLessThan(before.width * 0.95);
    expect(Math.abs(held.layer.x - held.video.x)).toBeLessThan(2);
    expect(Math.abs(held.layer.y - held.video.y)).toBeLessThan(2);
    expect(held.controls).toBeLessThan(0.5);
    await lift();
  } finally {
    await phone.close();
  }
});

test('a video let go after a drag down flies back as it is, the player itself, no still copy', async ({
  page,
  data,
}) => {
  const video = data.addTimeline({ years: 1 }).find((asset) => asset.type === 'VIDEO')!;
  const { phone, touch } = await phoneWithTouch(page);
  try {
    await restored(phone, video.id);
    await phone.goto(Route.viewAsset({ id: video.id }));
    await expect(phone.locator('[data-n5-color-toolbar]')).toBeVisible();
    // (opened: its own flight, if any, done)
    await expect(phone.locator('[data-n5-viewer-fly]')).toHaveCount(0);
    const closing = phone.evaluate(
      () =>
        new Promise<{ copies: number; scales: number[]; off: number }>((resolve) => {
          const scales: number[] = [];
          let copies = 0;
          // where the picture's centre lands: the player's own place (as it lies) moved by its transform, about its
          // origin; and the thumbnail it flies into (hidden meanwhile)
          let off = -1;
          const player = document.querySelector('#immich-asset-viewer media-controller')!;
          const rest = player.getBoundingClientRect();
          const start = performance.now();
          const tick = () => {
            copies += document.querySelectorAll('[data-n5-viewer-fly]').length;
            const target = document.querySelector('[data-thumbnail-focus-container][style*="hidden"]');
            if (player.isConnected && getComputedStyle(player).visibility === 'visible') {
              const style = getComputedStyle(player);
              const matrix = new DOMMatrixReadOnly(style.transform);
              scales.push(Number(matrix.a.toFixed(2)));
              const [ox, oy] = style.transformOrigin.split(' ').map((value) => Number(value.replace('px', '')));
              if (target) {
                const box = target.getBoundingClientRect();
                off = Math.hypot(
                  rest.x + ox + matrix.e - (box.x + box.width / 2),
                  rest.y + oy + matrix.f - (box.y + box.height / 2),
                );
              }
            }
            if (performance.now() - start < 1500) {
              requestAnimationFrame(tick);
            } else {
              resolve({ copies, scales, off });
            }
          };
          requestAnimationFrame(tick);
        }),
    );
    await touch({ x: 200, y: 360 }, { x: 205, y: 700 }, 8);
    const { copies, scales, off } = await closing;
    await expect(phone.locator('[data-n5-viewer-bar]')).toHaveCount(0);
    expect(copies).toBe(0);
    // the player getting smaller, frame by frame, on its way out
    expect(scales.filter((scale) => scale > 0.05 && scale < 0.6).length).toBeGreaterThan(3);
    // and into its thumbnail, at the end
    expect(off).toBeGreaterThanOrEqual(0);
    expect(off).toBeLessThan(4);
  } finally {
    await phone.close();
  }
});

test('the photo flies in sharp: the copy turns into the preview, and the viewer takes over with the preview', async ({
  page,
  data,
}) => {
  const assets = data.addTimeline({ years: 1 });
  const { phone } = await phoneWithTouch(page);
  try {
    await phone.goto('/photos');
    const thumbnail = photoThumbnail(phone, assets);
    await expect(thumbnail).toBeVisible();
    const seen = phone.evaluate(
      () =>
        new Promise<{ flying: string[]; landed: string }>((resolve) => {
          const flying: string[] = [];
          const kind = (src: string) => /size=(\w+)/.exec(src)?.[1] ?? 'other';
          let started = false;
          const start = performance.now();
          const tick = () => {
            const copy = document.querySelector<HTMLImageElement>('[data-n5-viewer-fly]');
            if (copy) {
              started = true;
              flying.push(kind(copy.currentSrc || copy.src));
            } else if (started) {
              // the first frame without the copy: what the viewer shows
              const shown = [
                ...document.querySelectorAll<HTMLImageElement>('#immich-asset-viewer [data-n5-photo-box] img'),
              ]
                .filter((image) => image.complete && image.naturalWidth > 0)
                .map((image) => kind(image.currentSrc));
              resolve({
                flying,
                landed: shown.includes('preview') || shown.includes('fullsize') ? 'sharp' : shown.join(','),
              });
              return;
            }
            if (performance.now() - start < 3000) {
              requestAnimationFrame(tick);
            } else {
              resolve({ flying, landed: 'none' });
            }
          };
          requestAnimationFrame(tick);
        }),
    );
    await thumbnail.click();
    const { flying, landed } = await seen;
    // sharp before it lands (the thumbnail only while the preview comes)
    expect(flying.at(-1)).toBe('preview');
    expect(landed).toBe('sharp');
  } finally {
    await phone.close();
  }
});

test('a finger on a thumbnail starts loading its preview before the tap ends', async ({ page, data }) => {
  const assets = data.addTimeline({ years: 1 });
  const { phone, touch, lift } = await phoneWithTouch(page);
  try {
    await phone.goto('/photos');
    const thumbnail = photoThumbnail(phone, assets);
    await expect(thumbnail).toBeVisible();
    const id = (await thumbnail.getAttribute('data-asset'))!;
    const previews: string[] = [];
    phone.on('request', (request) => {
      if (request.url().includes(`${id}/thumbnail`) && request.url().includes('size=preview')) {
        previews.push(request.url());
      }
    });
    const box = (await thumbnail.boundingBox())!;
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await touch(point, point, 0, false);
    await expect.poll(() => previews.length).toBeGreaterThan(0);
    await lift();
  } finally {
    await phone.close();
  }
});

test('dragged down, the bars and the controls go at once, and come back if it springs back', async ({ page, data }) => {
  const video = data.addTimeline({ years: 1 }).find((asset) => asset.type === 'VIDEO')!;
  const { phone, touch, lift } = await phoneWithTouch(page);
  const viewer = phone.locator('#immich-asset-viewer');
  const player = viewer.locator('media-controller');
  const shown = Array.from({ length: 5 }, () => ({ opacity: 1, animations: 0 }));
  const chrome = () =>
    phone.evaluate(() =>
      [
        '[data-n5-viewer-bar]',
        '[data-testid="asset-viewer-navbar-actions"]',
        '#immich-asset-viewer media-control-bar',
        // the bottom of the player: its controls, its progress bar
        '#immich-asset-viewer media-controller > div:has(> media-control-bar)',
        '[data-n5-color-toolbar]',
      ].map((selector) => {
        const element = document.querySelector(selector)!;
        return { opacity: Number(getComputedStyle(element).opacity), animations: element.getAnimations().length };
      }),
    );
  try {
    await restored(phone, video.id);
    await phone.goto(Route.viewAsset({ id: video.id }));
    await expect(phone.locator('[data-n5-color-toolbar]')).toBeVisible();
    await player.evaluate((element) => element.setAttribute('autohide', '-1'));
    // a tap on the video: its controls show, as they do when it plays
    await touch({ x: 200, y: 420 }, { x: 200, y: 420 }, 0);
    await expect(player).not.toHaveAttribute('userinactive', '');
    await expect.poll(chrome).toEqual(shown);
    // a little way down, held
    await touch({ x: 200, y: 420 }, { x: 203, y: 456 }, 4, false);
    await expect(viewer).toHaveAttribute('data-n5-moving', '');
    const maxOpacity = async () => {
      const controls = await chrome();
      return Math.max(...controls.map(({ opacity }) => opacity));
    };
    await expect.poll(maxOpacity, { timeout: 1000 }).toBeLessThan(0.05);
    // let go: back, all of it
    await lift();
    await expect(viewer).not.toHaveAttribute('data-n5-moving', '');
    await expect(viewer).toBeVisible();
    expect(await chrome()).toEqual(shown);
  } finally {
    await phone.close();
  }
});

test('two quick swipes on a photo are no double tap: it is not zoomed in', async ({ page, data }) => {
  const assets = data.addTimeline({ years: 1 });
  const { phone, touch } = await phoneWithTouch(page);
  try {
    await phone.goto('/photos');
    await photoThumbnail(phone, assets).click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    await phone.waitForTimeout(800);
    // (in the middle of the photo: the sides are upstream's previous / next areas) a short swipe that springs back and
    // another right after; then two that page
    await touch({ x: 220, y: 420 }, { x: 190, y: 421 }, 3);
    await touch({ x: 220, y: 420 }, { x: 190, y: 421 }, 3);
    await phone.waitForTimeout(700);
    expect((await photoBox(phone).boundingBox())!.width).toBeLessThanOrEqual(391);
    await touch({ x: 230, y: 420 }, { x: 60, y: 421 }, 3);
    await touch({ x: 230, y: 420 }, { x: 60, y: 421 }, 3);
    await phone.waitForTimeout(900);
    expect((await photoBox(phone).boundingBox())!.width).toBeLessThanOrEqual(391);
  } finally {
    await phone.close();
  }
});

test('a double tap on a photo zooms it in', async ({ page, data }) => {
  const assets = data.addTimeline({ years: 1 });
  const { phone, touch } = await phoneWithTouch(page);
  try {
    await phone.goto('/photos');
    await photoThumbnail(phone, assets).click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    await phone.waitForTimeout(800);
    await touch({ x: 200, y: 420 }, { x: 200, y: 420 }, 0);
    await phone.waitForTimeout(80);
    await touch({ x: 202, y: 421 }, { x: 202, y: 421 }, 0);
    await phone.waitForTimeout(700);
    expect((await photoBox(phone).boundingBox())!.width).toBeGreaterThan(500);
  } finally {
    await phone.close();
  }
});

test('let go after a slow swipe, the next photo comes on at the finger’s speed, not faster at once', async ({
  page,
  data,
}) => {
  const assets = data.addTimeline({ years: 1 });
  const { phone, touch } = await phoneWithTouch(page);
  try {
    await phone.goto('/photos');
    await photoThumbnail(phone, assets).click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    await phone.waitForTimeout(800);
    const frames = phone.evaluate(
      () =>
        new Promise<{ samples: { t: number; x: number }[]; released: number }>((resolve) => {
          const samples: { t: number; x: number }[] = [];
          let released = 0;
          // (when the page learns of the lift: the touch's own time is the finger's, before the page had its last move)
          addEventListener('touchend', () => (released = performance.now()), { capture: true, once: true });
          const start = performance.now();
          const tick = (now: number) => {
            const film = document.querySelector('[data-n5-viewer-film]');
            if (film) {
              samples.push({ t: now, x: new DOMMatrixReadOnly(getComputedStyle(film).transform).m41 });
            }
            if (now - start < 2500) {
              requestAnimationFrame(tick);
            } else {
              resolve({ samples, released });
            }
          };
          requestAnimationFrame(tick);
        }),
    );
    // slowly, past a quarter of the screen, and let go while still moving
    await touch({ x: 330, y: 420 }, { x: 170, y: 422 }, 24);
    const { samples, released } = await frames;
    expect(released).toBeGreaterThan(0);
    const before = samples.filter(({ t }) => t <= released && t > released - 150);
    // from the last frame with the finger to the second without it
    const after = [before.at(-1)!, ...samples.filter(({ t }) => t > released).slice(0, 2)];
    const speed = (list: { t: number; x: number }[]) =>
      Math.abs(list.at(-1)!.x - list[0].x) / Math.max(1, list.at(-1)!.t - list[0].t);
    // (the finger: ~0.15 px/ms; iOS's sheet curve set off at fifteen times that)
    expect(speed(after)).toBeLessThan(speed(before) * 3 + 0.1);
  } finally {
    await phone.close();
  }
});

test('flicked, the next photo glides into place, as iOS’s scroll physics: it does not shoot off', async ({
  page,
  data,
}) => {
  const assets = data.addTimeline({ years: 1 });
  const { phone, touch } = await phoneWithTouch(page);
  try {
    await phone.goto('/photos');
    await photoThumbnail(phone, assets).click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    await phone.waitForTimeout(800);
    const frames = phone.evaluate(
      () =>
        new Promise<{ samples: { t: number; x: number }[]; released: number }>((resolve) => {
          const samples: { t: number; x: number }[] = [];
          let released = 0;
          // (when the page learns of the lift: the touch's own time is the finger's, before the page had its last move)
          addEventListener('touchend', () => (released = performance.now()), { capture: true, once: true });
          // the photo coming in, where it is on the screen (until the viewer's own takes over from it)
          let coming: Element | null = null;
          const start = performance.now();
          const tick = (now: number) => {
            coming ??= document.querySelector('[data-n5-viewer-neighbor="next"]');
            if (coming?.isConnected) {
              samples.push({ t: now, x: coming.getBoundingClientRect().x });
            }
            if (now - start < 2500) {
              requestAnimationFrame(tick);
            } else {
              resolve({ samples, released });
            }
          };
          requestAnimationFrame(tick);
        }),
    );
    const start = { x: 330, y: 420 };
    const end = { x: 180, y: 422 };
    const flick = { steps: 5, stepMs: 24 };
    await touch(start, end, flick);
    const { samples, released } = await frames;
    const finger = (start.x - end.x) / (flick.steps * flick.stepMs);
    const after = samples.filter(({ t }) => t > released);
    expect(after.length).toBeGreaterThan(1);
    const speeds = after.slice(1).map(({ t, x }, index) => Math.abs(x - after[index].x) / (t - after[index].t));
    // on at the finger's speed, no faster (iOS's sheet curve went on to 1.4 times it)
    expect(Math.max(...speeds)).toBeLessThan(finger * 1.2);
    // and gliding in: most of the way after 0.3 s, not in under a quarter of one
    const from = samples.findLast(({ t }) => t <= released)!.x;
    const to = after.at(-1)!.x;
    const nearly = after.find(({ x }) => Math.abs(x - from) >= 0.95 * Math.abs(to - from))!;
    expect(nearly.t - released).toBeGreaterThan(300);
  } finally {
    await phone.close();
  }
});

test('a last jump of the finger as it lifts does not throw the photo: it goes on at the speed the finger had', async ({
  page,
  data,
}) => {
  const assets = data.addTimeline({ years: 1 });
  // the same swipe, with and without a jump at its end: how fast the photo goes on, just after
  const goesOn = async (jump: boolean) => {
    const { phone } = await phoneWithTouch(page);
    try {
      await phone.goto('/photos');
      await photoThumbnail(phone, assets).click();
      await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
      await phone.waitForTimeout(800);
      const frames = phone.evaluate(
        () =>
          new Promise<{ samples: { t: number; x: number }[]; released: number }>((resolve) => {
            const samples: { t: number; x: number }[] = [];
            let released = 0;
            // (when the page learns of the lift: the touch's own time is the finger's, before the page had its last move)
            addEventListener('touchend', () => (released = performance.now()), { capture: true, once: true });
            let coming: Element | null = null;
            const start = performance.now();
            const tick = (now: number) => {
              coming ??= document.querySelector('[data-n5-viewer-neighbor="next"]');
              if (coming?.isConnected) {
                samples.push({ t: now, x: coming.getBoundingClientRect().x });
              }
              if (now - start < 2000) {
                requestAnimationFrame(tick);
              } else {
                resolve({ samples, released });
              }
            };
            requestAnimationFrame(tick);
          }),
      );
      const cdp = await phone.context().newCDPSession(phone);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 330, y: 420 }] });
      for (let step = 1; step <= 8; step++) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: 330 - step * 18, y: 421 }],
        });
        if (step < 8 || jump) {
          await phone.waitForTimeout(16);
        }
      }
      if (jump) {
        // the last step three times as long as the others (as iOS often reports one as the finger lifts)
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: 330 - 8 * 18 - 54, y: 421 }],
        });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      const { samples, released } = await frames;
      // at once: from where the finger left it to the third frame after (a spring started too fast is caught up with
      // its own pull a few frames later, its start is what is seen)
      const last = samples.findLast(({ t }) => t <= released)!;
      const third = samples.filter(({ t }) => t > released)[2];
      return Math.abs(third.x - last.x) / (third.t - last.t);
    } finally {
      await phone.close();
    }
  };
  const steady = await goesOn(false);
  const jumped = await goesOn(true);
  // no faster for the jump (taken from the last step alone, it went on 1.3 times as fast)
  expect(jumped).toBeLessThan(steady * 1.1);
});

test('on a touch screen the viewer has no «back» nor shade at its top: the photo is all there, a drag down closes it', async ({
  page,
  data,
}) => {
  const assets = data.addTimeline({ years: 1 });
  const { phone, touch } = await phoneWithTouch(page);
  try {
    await phone.goto('/photos');
    await photoThumbnail(phone, assets).click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeAttached();
    await phone.waitForTimeout(800);
    const top = await phone.evaluate(() => {
      const back = document.querySelector('[data-n5-viewer-back]')!.getBoundingClientRect();
      const shade = document.querySelector<HTMLElement>('[data-n5-viewer-shade]');
      // what a finger at the top left (where «back» was) lands on
      const under = document.elementFromPoint(30, 40);
      return {
        back: Math.round(back.width * back.height),
        shade: shade ? getComputedStyle(shade).display : 'none',
        under: under?.closest('button, [data-n5-viewer-bar]') ? 'bar' : 'photo',
      };
    });
    expect(top).toEqual({ back: 1, shade: 'none', under: 'photo' });
    // still there for assistive tech, named
    const back = phone.locator('[data-n5-viewer-back] button');
    await expect(back).toBeAttached();
    expect(
      await back.evaluate((button) => button.getAttribute('aria-label') ?? button.textContent?.trim()),
    ).toBeTruthy();
    // from the very top of the photo, a drag down closes it
    await touch({ x: 200, y: 40 }, { x: 205, y: 400 }, 10);
    await expect(phone.locator('[data-n5-viewer-bar]')).toHaveCount(0);
  } finally {
    await phone.close();
  }
});

test('on a touch screen the viewer has no ‹ › arrows over the photo: a swipe pages, as in iPhone Photos', async ({
  page,
  data,
}) => {
  const assets = data.addTimeline({ years: 1 });
  const { phone, touch } = await phoneWithTouch(page);
  try {
    await phone.goto('/photos');
    await photoThumbnail(phone, assets).click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeAttached();
    await phone.waitForTimeout(800);
    const arrows = phone.locator('[data-n5-viewer-nav]');
    await expect(arrows).toHaveCount(2);
    // out of sight (a pixel, cut away), still there for assistive tech, named
    for (const size of await arrows.evaluateAll((buttons) =>
      buttons.map((button) => {
        const { width, height } = button.getBoundingClientRect();
        return Math.round(width * height);
      }),
    )) {
      expect(size).toBeLessThanOrEqual(1);
    }
    for (const label of await arrows.evaluateAll((buttons) =>
      buttons.map((button) => button.getAttribute('aria-label')),
    )) {
      expect(label).toBeTruthy();
    }
    // where the right arrow was, a finger lands on the photo, and a swipe from there pages
    const before = phone.url();
    await touch({ x: 360, y: 420 }, { x: 150, y: 422 }, 6);
    await expect.poll(() => phone.url()).not.toBe(before);
  } finally {
    await phone.close();
  }
});

test('on a computer the viewer keeps «back» and its ‹ › arrows', async ({ page, data }) => {
  const assets = data.addTimeline({ years: 1 });
  await page.goto('/photos');
  await photoThumbnail(page, assets).click();
  await expect(page.locator('[data-n5-viewer-back] button')).toBeVisible();
  await expect(page.locator('[data-n5-viewer-nav]')).toHaveCount(2);
  for (const arrow of await page.locator('[data-n5-viewer-nav]').all()) {
    await expect(arrow).toBeVisible();
    expect((await arrow.boundingBox())!.width).toBeGreaterThan(20);
  }
  await page.locator('[data-n5-viewer-back] button').click();
  await expect(page.locator('[data-n5-viewer-bar]')).toHaveCount(0);
});

test('after swiping to another photo, closing flies back into that photo’s thumbnail', async ({ page, data }) => {
  const assets = data.addTimeline({ years: 1 });
  const { phone, touch } = await phoneWithTouch(page);
  try {
    await phone.goto('/photos');
    await photoThumbnail(phone, assets).click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    await phone.waitForTimeout(700);
    await touch({ x: 330, y: 420 }, { x: 60, y: 422 }, 10);
    await phone.waitForTimeout(900);
    const id = new URL(phone.url()).pathname.split('/').pop()!;
    const closing = await flight(phone, () => phone.locator('[data-n5-viewer-back] button').dispatchEvent('click'));
    await expect(phone.locator('[data-n5-viewer-bar]')).toHaveCount(0);
    const thumbnail = center((await phone.locator(`[data-asset="${id}"]`).boundingBox())!);
    expect(closing.length).toBeGreaterThan(5);
    expect(near(closing.at(-1)!, thumbnail)).toBe(true);
  } finally {
    await phone.close();
  }
});

test('swiped back from an album to its folder, the folder is there at once, it does not come in again', async ({
  page,
  data,
}) => {
  const assets = data.addTimeline({ years: 1 });
  const album = factory.album({ albumName: 'Traveling / Italy', albumThumbnailAssetId: assets[0].id });
  data.addAlbums(album);
  const { phone, touch } = await phoneWithTouch(page, true);
  try {
    await phone.goto('/albums');
    await phone.locator('[data-n5-folder-tile="Traveling"]').click();
    await expect(phone).toHaveURL('/albums/folder?path=Traveling');
    await phone.waitForTimeout(600);
    await phone.locator(`[data-n5-album-tile="${album.id}"]`).click();
    await expect(phone).toHaveURL(`/albums/${album.id}`);
    await phone.waitForTimeout(600);
    const frames = pageFrames(phone, 1500);
    await touch({ x: 4, y: 420 }, { x: 330, y: 425 }, 8);
    await expect(phone).toHaveURL('/albums/folder?path=Traveling');
    const seen = await frames;
    const folder = seen.filter((frame) => frame.id > 0);
    expect(folder.length).toBeGreaterThan(0);
    // in place from its first frame on
    expect(Math.max(...folder.map((frame) => frame.x))).toBeLessThan(5);
  } finally {
    await phone.close();
  }
});

test('scrolling never waits for the gestures: only a page to go back from or a sheet holds touch moves on the window', async ({
  page,
  data,
}) => {
  const assets = data.addTimeline({ years: 1 });
  data.addAlbums(factory.album({ albumName: 'Traveling / Italy' }));
  const { phone, touch } = await phoneWithTouch(page, true);
  try {
    await phone.goto('/photos');
    await expect(photoThumbnail(phone, assets)).toBeVisible();
    // the photos, a tab: nothing to go back to
    expect(await blockingTouchMoves(phone)).toBe(0);
    // a scroll with the finger, the edge swipe not taking it
    await touch({ x: 200, y: 600 }, { x: 200, y: 300 }, 6);
    expect(await blockingTouchMoves(phone)).toBe(0);

    // the viewer: no swipe back there (as in iPhone Photos), its own gestures listen on the viewer only
    await photoThumbnail(phone, assets).click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    await phone.waitForTimeout(300);
    expect(await blockingTouchMoves(phone)).toBe(0);
    await phone.locator('[data-n5-viewer-back] button').dispatchEvent('click');
    await expect(phone.locator('[data-n5-viewer-bar]')).toHaveCount(0);
    await expect.poll(() => blockingTouchMoves(phone)).toBe(0);

    // a folder: back to the albums
    await phone.goto('/albums');
    await phone.locator('[data-n5-folder-tile="Traveling"]').click();
    await expect(phone).toHaveURL('/albums/folder?path=Traveling');
    await expect.poll(() => blockingTouchMoves(phone)).toBe(1);
  } finally {
    await phone.close();
  }
});

test('a finger on the left edge readies the swipe back before it moves, and nothing on the screen changes', async ({
  page,
  data,
}) => {
  data.addAlbums(factory.album({ albumName: 'Traveling / Italy' }));
  const { phone, touch, lift } = await phoneWithTouch(page, true);
  try {
    await phone.goto('/albums');
    await phone.locator('[data-n5-folder-tile="Traveling"]').click();
    await expect(phone).toHaveURL('/albums/folder?path=Traveling');
    await phone.waitForTimeout(1200);
    const before = await phone.screenshot();
    // the finger down at the edge, not moved yet
    await touch({ x: 4, y: 420 }, { x: 4, y: 420 }, 0, false);
    await phone.waitForTimeout(150);
    const ready = await phone.evaluate(() => ({
      layer: getComputedStyle(document.querySelector('[data-n5-page]:not([data-n5-tab-hidden] *)')!).willChange,
      under: [...document.querySelectorAll<HTMLElement>('[data-n5-swipe-under]')].some(
        (element) => getComputedStyle(element).visibility === 'visible',
      ),
    }));
    expect(ready).toEqual({ layer: 'transform', under: true });
    // (the page on its own layer, Chrome draws its text without subpixel smoothing: a few pixels at the edges of
    // letters, which an iPhone never has; anything showing through would be a whole area)
    expect(await changedShare(phone, before, await phone.screenshot())).toBeLessThan(0.01);
    // lifted without a swipe: all as it was
    await lift();
    await phone.waitForTimeout(100);
    const after = await phone.evaluate(() => ({
      layer: (document.querySelector('[data-n5-page]:not([data-n5-tab-hidden] *)') as HTMLElement).style.willChange,
      under: [...document.querySelectorAll<HTMLElement>('[data-n5-swipe-under]')].some(
        (element) => getComputedStyle(element).visibility === 'visible',
      ),
    }));
    expect(after).toEqual({ layer: '', under: false });
    expect(phone.url()).toContain('/albums/folder?path=Traveling');
  } finally {
    await phone.close();
  }
});

test('a swipe from the left edge while the photo still opens takes the viewer at once, and pages', async ({
  page,
  data,
}) => {
  const assets = data.addTimeline({ years: 1 });
  const { phone, touch, lift } = await phoneWithTouch(page, true);
  try {
    await phone.goto('/photos');
    const thumbnail = photoThumbnail(phone, assets);
    await expect(thumbnail).toBeVisible();
    await thumbnail.click();
    // the finger in from the edge before the photo has landed (at once: under load the opening may be over sooner,
    // what follows holds either way): as in iPhone Photos the edge is no way back in the viewer, the photos follow
    // the finger (the strip of film), the viewer stays where it is
    await phone.locator('#immich-asset-viewer').waitFor();
    await touch({ x: 4, y: 420 }, { x: 160, y: 422 }, 4, false);
    await phone.waitForTimeout(50);
    const midway = await phone.evaluate(() => {
      const root = document.querySelector('#immich-asset-viewer') as HTMLElement;
      const film = root.querySelector<HTMLElement>('[data-n5-viewer-film]');
      return {
        opening: root.dataset.n5Opening !== undefined,
        flying: document.querySelectorAll('[data-n5-viewer-fly], [data-n5-viewer-backdrop]').length,
        left: Math.round(root.getBoundingClientRect().left),
        film: film ? Math.round(new DOMMatrixReadOnly(getComputedStyle(film).transform).m41) : 0,
      };
    });
    expect(midway.opening).toBe(false);
    expect(midway.flying).toBe(0);
    expect(midway.left).toBe(0);
    expect(midway.film).toBeGreaterThan(40);
    await touch({ x: 160, y: 422 }, { x: 330, y: 424 }, 3, false);
    await lift();
    await phone.waitForTimeout(800);
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    expect(await phone.locator('[data-n5-viewer-fly], [data-n5-viewer-backdrop], [data-n5-swipe-under]').count()).toBe(
      0,
    );
  } finally {
    await phone.close();
  }
});

test('the same photo opened and closed again and again, quickly (← and a drag down): no error, nothing left behind', async ({
  page,
  data,
}) => {
  const assets = data.addTimeline({ years: 1 });
  const { phone, touch } = await phoneWithTouch(page, true);
  const errors: string[] = [];
  phone.on('pageerror', (error) => {
    errors.push(error.message);
  });
  try {
    await phone.goto('/photos');
    const thumbnail = photoThumbnail(phone, assets);
    await expect(thumbnail).toBeVisible();
    test.setTimeout(60_000);
    for (const [round, pause] of [500, 250, 120, 60, 500, 250, 120, 60].entries()) {
      // (as a person would: tapping whatever is there, the viewer may still be on its way out)
      await thumbnail.click({ timeout: 3000 }).catch(() => {});
      await phone.waitForTimeout(pause);
      // closed by ← (the photo flies back; out of sight on a touch screen, for assistive tech) or by a drag down, by turns
      await (round % 2 === 0
        ? phone
            .locator('[data-n5-viewer-back] button')
            .dispatchEvent('click', undefined, { timeout: 2000 })
            .catch(() => {})
        : touch({ x: 200, y: 400 }, { x: 205, y: 760 }, 5));
      await phone.waitForTimeout(pause);
    }
    await expect(phone.locator('[data-n5-viewer-bar]')).toHaveCount(0, { timeout: 3000 });
    await phone.waitForTimeout(1600);
    expect(errors).toEqual([]);
    const left = await phone.evaluate(() => ({
      layers: document.querySelectorAll(
        '[data-n5-viewer-fly], [data-n5-viewer-backdrop], [data-n5-viewer-neighbor], [data-n5-swipe-under]:not([style*="hidden"])',
      ).length,
      area: (document.querySelector('[data-n5-user-area]') as HTMLElement).style.transform,
      covered: document.querySelector('[data-n5-user-area]')!.getAttribute('aria-hidden'),
    }));
    expect(left).toEqual({ layers: 0, area: '', covered: null });
    // and it still opens and closes as it should
    await thumbnail.click();
    await expect(phone.locator('[data-n5-viewer-bar]')).toBeVisible();
    await phone.locator('[data-n5-viewer-back] button').dispatchEvent('click');
    await expect(phone.locator('[data-n5-viewer-bar]')).toHaveCount(0);
  } finally {
    await phone.close();
  }
});
