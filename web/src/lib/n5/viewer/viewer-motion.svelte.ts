/* eslint-disable tscompat/tscompat -- touch events: the drag to close listens to touches only (phones and tablets,
   which have them); desktop Safari, which the rule checks against, has none and never gets here */
// n5 (Amber, motion scheme B): the viewer grows out of the thumbnail that was tapped and flies back into the thumbnail
// of the photo it shows when closed, and a photo dragged down follows the finger and closes. A «flying» copy of the
// picture (the thumbnail the grid already has, or the picture the viewer shows) does the travelling over a black
// backdrop that fades; the viewer itself is hidden meanwhile and takes over once its own picture is ready.
// What has no thumbnail on the screen (a link, a photo swiped to off the screen) fades instead.
import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
import { reduceDeskMotion } from '../desk/amber-options.svelte.ts';
import { shownElement } from '../shell/kept-tabs.svelte.ts';
import { DURATION, EASE, fingerVelocity, frame, isPhone, pageSettle, reducedMotion } from '../theme/motion.ts';

// the page under the viewer may be hidden: not while the viewer opens, closes or is dragged, when it shows
export const viewerMotion = $state({ covered: false, desktopOpening: false });
const skipMotion = () => (isPhone() ? reducedMotion() : reduceDeskMotion());

type Rect = { x: number; y: number; width: number; height: number };

const rectOf = (element: Element): Rect => {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height };
};
const inView = ({ x, y, width, height }: Rect) =>
  width > 0 && y + height > 0 && y < innerHeight && x + width > 0 && x < innerWidth;
const contain = (box: Rect, ratio: number): Rect => {
  let width = box.width;
  let height = width / ratio;
  if (height > box.height) {
    height = box.height;
    width = height * ratio;
  }
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
};

// (on the screen: a kept tab's hidden photos may have it too)
const thumbnailOf = (id: string) => {
  const escaped = CSS.escape(id);
  // A phone ring's center is the visible thumbnail. The transparent timeline
  // underneath it can contain the same asset in an entirely different place.
  const preview = shownElement(
    `[data-n5-user-area] [data-n5-ring-preview="${escaped}"][data-thumbnail-focus-container]`,
  );
  return preview ?? shownElement(`[data-n5-user-area] [data-thumbnail-focus-container][data-asset="${escaped}"]`);
};
// what shows the picture in the viewer: a photo's box, or the video (a <video>, or hls-video with one of its own)
const subjectOf = (root: Element) =>
  root.querySelector<HTMLElement>('[data-n5-photo-box]') ?? root.querySelector<HTMLElement>('video, hls-video');
type Playing = HTMLElement & { videoWidth?: number; videoHeight?: number; readyState?: number; poster?: string };
const isVideo = (element: Element | null): element is Playing =>
  !!element && (element.tagName === 'VIDEO' || element.tagName === 'HLS-VIDEO');
// what moves for the picture: a photo's box; a video's whole player, so that the video, the colors restored over it
// (a canvas: lib/n5/color) and its controls go as one picture, still playing
const moverOf = (subject: HTMLElement) =>
  isVideo(subject) ? (subject.closest<HTMLElement>('media-controller') ?? subject) : subject;
// where the picture is on the screen (a video shows its picture contained in its box)
const pictureOf = (subject: HTMLElement, ratio: number): Rect => {
  const box = rectOf(subject);
  if (isVideo(subject)) {
    return contain(box, subject.videoWidth && subject.videoHeight ? subject.videoWidth / subject.videoHeight : ratio);
  }
  return box;
};
// the mover turns and scales about the picture's centre (a video's player may be larger than its picture)
const centreOn = (mover: HTMLElement, picture: Rect) => {
  const box = rectOf(mover);
  mover.style.transformOrigin = `${picture.x + picture.width / 2 - box.x}px ${picture.y + picture.height / 2 - box.y}px`;
};

// a photo's preview, from its thumbnail's address (the same address the viewer asks for: the same image, decoded
// once), and previews loaded and decoded ahead: a finger on a thumbnail starts its preview (prefetchOnPress), the
// opening shows it as soon as it is there
const previewOf = (src: string) => {
  try {
    const url = new URL(src, location.href);
    if (url.searchParams.get('size') !== 'thumbnail') {
      return null;
    }
    url.searchParams.set('size', 'preview');
    return url.href;
  } catch {
    return null;
  }
};
// (the images held, so their decoded pictures stay; the latest few. Not reactive: nothing on the page reads it)
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const warmed = new Map<string, Promise<boolean>>();
const warm = (src: string) => {
  let ready = warmed.get(src);
  if (!ready) {
    const image = new Image();
    image.decoding = 'async';
    image.fetchPriority = 'high';
    image.src = src;
    ready = image
      .decode()
      .then(() => true)
      .catch(() => false);
    warmed.set(src, ready);
    if (warmed.size > 12) {
      warmed.delete(warmed.keys().next().value!);
    }
  }
  return ready;
};
let viewerCode: Promise<unknown> | null = null;
export const prefetchOnPress = () => {
  const onDown = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) {
      return;
    }
    const image = (event.target as Element | null)?.closest('[data-thumbnail-focus-container]')?.querySelector('img');
    const src = image && previewOf(image.currentSrc || image.src);
    if (src) {
      void warm(src);
      // the viewer's own code too, the first time (else the first photo opened waits for it)
      viewerCode ??= import('#lib/components/asset-viewer/AssetViewer.svelte').catch(() => (viewerCode = null));
    }
  };
  addEventListener('pointerdown', onDown, { capture: true, passive: true });
  return () => removeEventListener('pointerdown', onDown, { capture: true });
};
// the viewer shows its photo sharp: a preview or the original, not the thumbnail it starts with
const sharpShown = () => {
  const image = assetViewerManager.imgRef;
  return !!image && image.complete && image.naturalWidth > 0 && !/[?&]size=thumbnail/.test(image.currentSrc);
};

// the keyframe showing a picture laid out at `from` where `to` is: scaled to cover it, cut to it
const toward = (from: Rect, to: Rect, radius: number) => {
  const scale = Math.max(to.width / from.width, to.height / from.height);
  const dx = to.x + to.width / 2 - (from.x + from.width / 2);
  const dy = to.y + to.height / 2 - (from.y + from.height / 2);
  const insetX = Math.max(0, (from.width - to.width / scale) / 2);
  const insetY = Math.max(0, (from.height - to.height / scale) / 2);
  return {
    transform: `translate(${dx}px, ${dy}px) scale(${scale})`,
    clipPath: `inset(${insetY}px ${insetX}px round ${radius / scale}px)`,
  };
};
const AT_REST = { transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0px 0px round 0px)' };

// A justified thumbnail is usually the same shape as the photo. Animating an
// empty clip on a full-screen texture forces extra paint work on some GPUs.
const openingFrames = (to: Rect, from: Rect, radius: number): Keyframe[] => {
  const first = toward(to, from, radius);
  if (radius === 0 && Math.abs(from.width - (from.height * to.width) / to.height) < 1.5) {
    return [{ transform: first.transform }, { transform: AT_REST.transform }];
  }
  return [first, AT_REST];
};

const fly = (src: string, at: Rect, over?: Element) => {
  const element = document.createElement('img');
  element.src = src;
  element.alt = '';
  element.dataset.n5ViewerFly = '';
  Object.assign(element.style, {
    position: 'fixed',
    left: `${at.x}px`,
    top: `${at.y}px`,
    width: `${at.width}px`,
    height: `${at.height}px`,
    maxWidth: 'none',
    margin: '0',
    objectFit: 'cover',
    transformOrigin: '50% 50%',
    pointerEvents: 'none',
  });
  over?.after(element);
  return element;
};
const backdrop = (under: Element | undefined, opacity: number) => {
  const element = document.createElement('div');
  element.dataset.n5ViewerBackdrop = '';
  Object.assign(element.style, {
    position: 'fixed',
    inset: '0',
    // the viewer's ground (white in light mode, black in dark)
    background: 'var(--n5-viewer-bg, #000)',
    opacity: String(opacity),
    pointerEvents: 'none',
  });
  under?.before(element);
  return element;
};

const radiusOf = (element: Element) => Number(getComputedStyle(element).borderTopLeftRadius.replace('px', '')) || 0;
const withTimeout = (promise: Promise<unknown>, ms: number) =>
  Promise.race([promise.catch(() => {}), new Promise((resolve) => setTimeout(resolve, ms))]);

// the viewer's own picture is on the screen (a photo decoded, a video's first frame)
const pictureReady = (subject: HTMLElement | null) => {
  if (isVideo(subject)) {
    return (subject.readyState ?? 0) >= 2
      ? Promise.resolve()
      : new Promise((resolve) => subject.addEventListener('loadeddata', resolve, { once: true }));
  }
  const image = assetViewerManager.imgRef;
  return image ? image.decode() : Promise.resolve();
};

// On phones the last frame includes the safe area. On desktop reserve the same
// inset-end details (w-90) and timeline filmstrip (76px) as AssetViewer before
// the route resolves, even if the last photo was opened with different panels.
let lastFrame: { size: string; box: Rect } | null = null;
const screenSize = () => `${innerWidth}x${innerHeight}`;
const noteFrame = (subject: HTMLElement | null) => {
  const box = subject && !isVideo(subject) && subject.parentElement && rectOf(subject.parentElement);
  if (box && box.width > 0 && box.height > 0) {
    lastFrame = { size: screenSize(), box };
  }
};
const expectedFrame = (thumbnail: HTMLElement): Rect => {
  if (!isPhone()) {
    const style = getComputedStyle(document.documentElement);
    const panel = assetViewerManager.isShowDetailPanel ? Number(style.fontSize.replace('px', '')) * 22.5 : 0;
    const strip = thumbnail.closest('#asset-grid') ? 76 : 0;
    return { x: style.direction === 'rtl' ? panel : 0, y: 0, width: innerWidth - panel, height: innerHeight - strip };
  }
  if (lastFrame?.size === screenSize()) {
    return lastFrame.box;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'position: fixed; visibility: hidden; height: env(safe-area-inset-bottom)';
  document.body.append(probe);
  const bottom = probe.getBoundingClientRect().height;
  probe.remove();
  return { x: 0, y: 0, width: innerWidth, height: innerHeight - 64 - bottom };
};

// An opening begun at the tap, as iPhone Photos does: the photo grows out of its thumbnail at once, while the viewer
// still comes (its route, the photo's details from the server, its own code the first time; that took 50 to 400 ms
// before anything moved). Over the page until the viewer takes the flight over where it is (openViewer)
type Early = {
  id: string;
  thumbnail: HTMLElement;
  image: HTMLImageElement;
  from: Rect;
  to: Rect;
  copy: HTMLImageElement;
  black: HTMLElement;
  flight: Animation;
  ms: number;
  started: number;
  expire: ReturnType<typeof setTimeout>;
};
let early: Early | null = null;
const OVER_THE_PAGE = '2147482000';
const dropEarly = () => {
  if (!early) {
    return;
  }
  const { expire, flight, copy, black, thumbnail } = early;
  early = null;
  viewerMotion.desktopOpening = false;
  clearTimeout(expire);
  flight.cancel();
  copy.remove();
  black.remove();
  thumbnail.style.visibility = '';
};
export const beginOpening = (id: string) => {
  dropEarly();
  if (skipMotion() || closing) {
    return;
  }
  const thumbnail = thumbnailOf(id);
  const image = thumbnail?.querySelector('img');
  if (!thumbnail || !image?.complete || !image.naturalWidth || !inView(rectOf(thumbnail))) {
    return;
  }
  const ms = DURATION.viewerOpen();
  const from = rectOf(thumbnail);
  const to = contain(expectedFrame(thumbnail), image.naturalWidth / image.naturalHeight);
  const keys = openingFrames(to, from, radiusOf(image));
  const black = backdrop(undefined, 0);
  const copy = fly(image.currentSrc || image.src, to);
  viewerMotion.desktopOpening = !isPhone();
  black.style.zIndex = OVER_THE_PAGE;
  copy.style.zIndex = OVER_THE_PAGE;
  document.body.append(black, copy);
  // the preview as soon as it is decoded (it usually is, from the finger's press): the photo lands sharp
  const sharp = previewOf(image.currentSrc || image.src);
  if (sharp) {
    void warm(sharp).then((ready) => {
      if (ready && copy.isConnected && copy.src !== sharp) {
        copy.src = sharp;
      }
    });
  }
  thumbnail.style.visibility = 'hidden';
  black.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, easing: EASE.ios, fill: 'forwards' });
  const flight = copy.animate(keys, { duration: ms, easing: EASE.ios });
  // (a viewer that never comes: the photo goes back where it was)
  const expire = setTimeout(dropEarly, 8000);
  early = { id, thumbnail, image, from, to, copy, black, flight, ms, started: performance.now(), expire };
};

let closing = false;
// each opening has a number: a viewer closed (or opened again) meanwhile makes an opening still running stop where it
// is and tidy up, not finish on the new state
let opening = 0;
// the opening running, if any: stopped at once (a swipe or a drag taking the viewer meanwhile)
let stopOpening: (() => void) | null = null;
const finishOpening = () => stopOpening?.();
// A keyboard step, filmstrip click or route change can beat the flight.
export const cancelViewerOpening = () => {
  finishOpening();
  opening++;
};

export const openViewer = async (root: HTMLElement, id: string) => {
  finishOpening();
  const mine = ++opening;
  const desktop = !isPhone();
  const current = () => mine === opening && root.isConnected;
  viewerMotion.covered = false;
  // begun at the tap (beginOpening): taken over where it is
  const taken = early?.id === id && early.copy.isConnected ? early : null;
  if (taken) {
    clearTimeout(taken.expire);
    early = null;
  } else {
    dropEarly();
  }
  const thumbnail = taken?.thumbnail ?? thumbnailOf(id);
  const image = taken?.image ?? thumbnail?.querySelector('img');
  if (!taken && (skipMotion() || !thumbnail || !image?.complete || !image.naturalWidth || !inView(rectOf(thumbnail)))) {
    if (!skipMotion()) {
      await root
        .animate([{ opacity: 0 }, { opacity: 1 }], { duration: DURATION.fade, easing: EASE.out })
        .finished.catch(() => {});
    }
    if (current()) {
      viewerMotion.covered = true;
    }
    return;
  }
  if (!thumbnail || !image) {
    return;
  }
  const ms = taken?.ms ?? DURATION.viewerOpen();
  viewerMotion.desktopOpening = desktop;
  root.dataset.n5Moving = '';
  root.dataset.n5Opening = '';
  // the bars and the viewer's own picture come in over the end of the flight (begun earlier: as much of it as is left,
  // a short fade at least)
  const left = ms - (taken ? performance.now() - taken.started : 0);
  const reveal = root.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: left > ms * 0.4 ? ms * 0.4 : Math.max(150, left),
    delay: left > ms * 0.4 ? left - ms * 0.4 : 0,
    easing: 'linear',
    fill: 'backwards',
  });
  // (begun earlier: its backdrop under the viewer now, its copy over it, where they are)
  const black = taken?.black ?? backdrop(root, 0);
  if (taken) {
    root.before(black);
    black.style.zIndex = '';
    // Avoid moving the in-flight layer between stacking contexts on desktop.
    if (!desktop) {
      root.after(taken.copy);
      taken.copy.style.zIndex = '';
    }
  }
  // the flying copy, once there
  const flown: { copy?: HTMLElement; flight?: Animation } = taken ? { copy: taken.copy, flight: taken.flight } : {};
  // once, whichever comes first: the end, a newer opening or close, or a finger taking the viewer
  let tidied = false;
  const tidy = () => {
    if (tidied) {
      return;
    }
    tidied = true;
    flown.flight?.cancel();
    flown.copy?.remove();
    black.remove();
    reveal.finish();
    delete root.dataset.n5Moving;
    delete root.dataset.n5Opening;
    thumbnail.style.visibility = '';
    if (stopOpening === stop) {
      stopOpening = null;
      viewerMotion.desktopOpening = false;
    }
  };
  // stopped where it is: the viewer as it stands when open, the finger has it
  const stop = () => {
    const active = current();
    opening++;
    tidy();
    if (active) {
      viewerMotion.covered = true;
    }
  };
  stopOpening = stop;
  // where the picture goes: the viewer's picture once laid out
  let subject = subjectOf(root);
  for (let tries = 0; tries < 6 && !(subject && rectOf(subject).width > 0); tries++) {
    await frame();
    subject = subjectOf(root);
  }
  const ratio = image.naturalWidth / image.naturalHeight;
  const stage = root.querySelector<HTMLElement>('[data-testid="viewer-content"]') ?? root;
  const to = subject && rectOf(subject).width > 0 ? pictureOf(subject, ratio) : contain(rectOf(stage), ratio);
  if (!desktop) {
    noteFrame(subject);
  }
  if (!current()) {
    tidy();
    return;
  }
  if (taken) {
    // where the viewer really shows it, if not where it was guessed (the first time, at this size of the screen)
    if (Object.entries(to).some(([key, value]) => Math.abs(value - taken.to[key as keyof Rect]) > 1.5)) {
      Object.assign(taken.copy.style, {
        left: `${to.x}px`,
        top: `${to.y}px`,
        width: `${to.width}px`,
        height: `${to.height}px`,
      });
      (taken.flight.effect as KeyframeEffect).setKeyframes(openingFrames(to, taken.from, radiusOf(image)));
    }
  } else {
    flown.copy = fly(image.currentSrc || image.src, to, root);
  }
  // (begun earlier: on its way already)
  if (!taken && flown.copy) {
    // the thumbnail flies while the preview comes (it usually has, from the finger's press): as soon as it is decoded
    // the copy shows it, so the photo lands sharp
    const sharp = previewOf(image.currentSrc || image.src);
    if (sharp) {
      void warm(sharp).then((ready) => {
        if (ready && !tidied && flown.copy instanceof HTMLImageElement) {
          flown.copy.src = sharp;
        }
      });
    }
    thumbnail.style.visibility = 'hidden';
    black.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, easing: EASE.ios, fill: 'forwards' });
    flown.flight = flown.copy.animate(openingFrames(to, rectOf(thumbnail), radiusOf(image)), {
      duration: ms,
      easing: EASE.ios,
    });
  }
  await flown.flight?.finished.catch(() => {});
  if (!current()) {
    tidy();
    return;
  }
  await reveal.finished.catch(() => {});
  // Desktop may be waiting on an original or a large preview. A decoded
  // thumbnail is already a usable viewer layer. Hand off to it now and let
  // AdaptiveImage sharpen in place; do not pin a stale copy over the controls.
  if (!current()) {
    tidy();
    return;
  }
  if (desktop && !isVideo(subject)) {
    await withTimeout(pictureReady(subject), 80);
  } else {
    if (!isVideo(subjectOf(root))) {
      for (let waited = 0; waited < 90 && current() && !sharpShown(); waited++) {
        await frame();
      }
    }
    if (current()) {
      await withTimeout(pictureReady(subjectOf(root)), 400);
    }
  }
  tidy();
  if (current()) {
    viewerMotion.covered = true;
  }
};

export const closeViewer = async (id: string, close: () => void, { shade = 1 } = {}) => {
  // an opening still running stops here
  cancelViewerOpening();
  dropEarly();
  const root = document.querySelector<HTMLElement>('#immich-asset-viewer');
  const subject = root && subjectOf(root);
  if (closing || skipMotion() || !root || !subject || rectOf(subject).width === 0) {
    close();
    return;
  }
  closing = true;
  // nothing under it takes a tap meanwhile (a thumbnail tapped again would open the viewer on its way out)
  const area = document.querySelector<HTMLElement>('[data-n5-user-area]');
  if (area) {
    area.style.pointerEvents = 'none';
  }
  const thumbnail = thumbnailOf(id);
  const thumbImage = thumbnail?.querySelector('img');
  const ratio = thumbImage?.naturalWidth ? thumbImage.naturalWidth / thumbImage.naturalHeight : 1;
  if (isVideo(subject)) {
    await flyPlayerHome(root, subject, thumbnail && inView(rectOf(thumbnail)) ? thumbnail : null, ratio, shade, close);
    if (area) {
      area.style.pointerEvents = '';
    }
    closing = false;
    return;
  }
  const from = pictureOf(subject, ratio);
  const src = assetViewerManager.imgRef?.currentSrc || thumbImage?.currentSrc;
  if (!src) {
    if (area) {
      area.style.pointerEvents = '';
    }
    closing = false;
    close();
    return;
  }
  // the page under it shows again; the viewer's bars and picture give way to the flying copy
  viewerMotion.covered = false;
  root.dataset.n5Moving = '';
  const black = backdrop(root, shade);
  const flying = fly(src, from, root);
  root.style.visibility = 'hidden';
  const target = thumbnail && inView(rectOf(thumbnail)) ? thumbnail : null;
  black.animate([{ opacity: shade }, { opacity: 0 }], {
    duration: target ? DURATION.viewerClose : DURATION.fade,
    easing: EASE.ios,
    fill: 'forwards',
  });
  if (target && thumbImage) {
    target.style.visibility = 'hidden';
    await flying.animate([AT_REST, toward(from, rectOf(target), radiusOf(thumbImage))], {
      duration: DURATION.viewerClose,
      easing: EASE.ios,
      fill: 'forwards',
    }).finished;
  } else {
    await flying.animate(
      [
        { opacity: 1, transform: 'scale(1)' },
        { opacity: 0, transform: 'scale(0.9)' },
      ],
      { duration: DURATION.fade, easing: EASE.out, fill: 'forwards' },
    ).finished;
  }
  close();
  await frame();
  flying.remove();
  black.remove();
  if (target) {
    target.style.visibility = '';
  }
  if (area) {
    area.style.pointerEvents = '';
  }
  closing = false;
};

// a video flies back as it plays: its player itself, its controls hidden, cut to the thumbnail's shape on the way
// (or, its thumbnail out of sight, smaller and fading), over the page coming back
const flyPlayerHome = async (
  root: HTMLElement,
  subject: Playing,
  target: HTMLElement | null,
  ratio: number,
  shade: number,
  close: () => void,
) => {
  const mover = moverOf(subject);
  // measured where it lies (a drag down may have moved it), then on from where it is
  const now = mover.style.transform;
  mover.style.transform = '';
  const box = rectOf(mover);
  const picture = pictureOf(subject, ratio);
  mover.style.transform = now;
  // (about the picture's centre, from where it lies: measured again now it would be where the drag moved it)
  const cx = picture.x + picture.width / 2 - box.x;
  const cy = picture.y + picture.height / 2 - box.y;
  mover.style.transformOrigin = `${cx}px ${cy}px`;
  // the part shown, in the player's own size, about the picture's centre
  const cut = (width: number, height: number, radius: number) =>
    `inset(${cy - height / 2}px ${box.width - cx - width / 2}px ${box.height - cy - height / 2}px ${cx - width / 2}px round ${radius}px)`;

  viewerMotion.covered = false;
  root.dataset.n5Moving = '';
  const black = backdrop(root, shade);
  // only the picture shows: the rest of the viewer and the player's controls give way
  root.style.visibility = 'hidden';
  mover.style.visibility = 'visible';
  for (const chrome of mover.querySelectorAll<HTMLElement>(PLAYER_CHROME)) {
    chrome.style.visibility = 'hidden';
  }
  const from = { transform: now || 'none', clipPath: cut(picture.width, picture.height, 0) };
  let flight: Animation;
  if (target) {
    const to = rectOf(target);
    const scale = Math.max(to.width / picture.width, to.height / picture.height);
    const dx = to.x + to.width / 2 - (picture.x + picture.width / 2);
    const dy = to.y + to.height / 2 - (picture.y + picture.height / 2);
    const radius = radiusOf(target.querySelector('img') ?? target);
    target.style.visibility = 'hidden';
    flight = mover.animate(
      [
        from,
        {
          transform: `translate(${dx}px, ${dy}px) scale(${scale})`,
          clipPath: cut(to.width / scale, to.height / scale, radius / scale),
        },
      ],
      { duration: DURATION.viewerClose, easing: EASE.ios, fill: 'forwards' },
    );
  } else {
    flight = mover.animate(
      [
        { ...from, opacity: 1 },
        { transform: `${now} scale(0.9)`.trim(), clipPath: from.clipPath, opacity: 0 },
      ],
      { duration: DURATION.fade, easing: EASE.out, fill: 'forwards' },
    );
  }
  black.animate([{ opacity: shade }, { opacity: 0 }], {
    duration: target ? DURATION.viewerClose : DURATION.fade,
    easing: EASE.ios,
    fill: 'forwards',
  });
  await flight.finished.catch(() => {});
  close();
  await frame();
  black.remove();
  if (target) {
    target.style.visibility = '';
  }
};

// a video player's own controls and what sits over its picture (the colors' toolbar): out of sight while it moves
// (the bottom of the player: its controls, its progress bar and the shade behind them, in one box)
const PLAYER_CHROME =
  'media-controller > div:has(> media-control-bar), media-control-bar, immich-time-range, media-settings-menu, [data-n5-color-toolbar], [role="slider"]';

// the viewer's own gestures on a touch screen, as in iPhone Photos (not while zoomed in, nor from the bars and
// controls). Down: the photo follows the finger, smaller over a fading black; let go far enough (or with a flick) it
// flies back into its thumbnail, else it springs back. Sideways: the photo follows the finger with the one before
// or after coming in beside it; let go past a quarter of the screen (or with a flick) and that one takes its place,
// else they spring back (at the first or the last photo the photo only gives a little)
const CONTROLS =
  'button, a, input, [role="slider"], [data-n5-viewer-bar], [data-testid="asset-viewer-navbar-actions"], [data-n5-detail-panel], media-control-bar, media-time-range';
const LOCK = 10;
const GAP = 16;

export type Neighbor = { id: string; ratio: number; src: string };
type Direction = 'previous' | 'next';
type Slot = { id: string; image: HTMLImageElement };
type Viewing = {
  current: () => string;
  // the photos before and after the one shown, if any; the one shown
  neighbors: () => { previous?: Neighbor; next?: Neighbor };
  here: () => Neighbor | undefined;
  // show the one before or after
  step: (direction: Direction) => void;
};

// n5: paging as in iPhone Photos. The photos side by side on a strip of film (`[data-n5-viewer-film]`, first in the
// viewer: over its black, under its bars), the strip moved as one and each photo on it its own layer, so the finger
// moves one transform. The photos before and after go on it ahead, off the screen and decoded: a swipe starts with
// them there. While paging, a copy of the photo shown stands in for the viewer's own (hidden, `data-n5-paging`): let
// go, the strip slides on its own while the viewer changes to that photo underneath, at once (upstream's own step,
// one at a time); the viewer's own photo shows again once it is ready, the finger off and the strip still. A swipe
// may catch the strip while it slides, and go on
const filmStrip = (root: HTMLElement, { current, neighbors, here, step }: Viewing) => {
  const film = document.createElement('div');
  film.dataset.n5ViewerFilm = '';
  Object.assign(film.style, { position: 'fixed', inset: '0', pointerEvents: 'none', willChange: 'transform' });
  root.prepend(film);

  let width = innerWidth + GAP;
  // where the viewer shows its photos (the same box for all)
  let frameBox: Rect | null = null;
  // the photos on the strip, by their place on it (nothing on the page reads it reactively)
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const slots = new Map<number, Slot>();
  // the photo the strip stands at, and the one the viewer shows (ahead of it while paging)
  let centre = 0;
  let shown = 0;
  let shownId = current();
  // the finger's place, from the centre's
  let offset = 0;
  let slide: Animation | null = null;
  let touching = false;
  const queue: Direction[] = [];
  let stepping = false;
  let handOffs = 0;

  const sign = (direction: Direction) => (direction === 'next' ? 1 : -1);
  const at = (x: number) => `translate3d(${x}px, 0px, 0px)`;
  const idle = () => !touching && !slide && !stepping && queue.length === 0;
  const standing = () => root.dataset.n5Paging !== undefined;

  const label = () => {
    for (const [index, { image }] of slots) {
      image.dataset.n5ViewerNeighbor = index < centre ? 'previous' : index > centre ? 'next' : 'current';
    }
  };
  const put = (index: number, id: string, src: string, box: Rect) => {
    slots.get(index)?.image.remove();
    const image = document.createElement('img');
    image.alt = '';
    image.decoding = 'async';
    image.src = src;
    Object.assign(image.style, {
      position: 'absolute',
      left: `${box.x}px`,
      top: `${box.y}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      maxWidth: 'none',
      margin: '0',
      objectFit: 'contain',
      willChange: 'transform',
      transform: at(index * width),
    });
    film.append(image);
    void image.decode().catch(() => {});
    slots.set(index, { id, image });
    label();
  };
  const drop = (index: number) => {
    slots.get(index)?.image.remove();
    slots.delete(index);
  };
  const measure = () => {
    const subject = subjectOf(root);
    if (subject && !standing()) {
      frameBox = isVideo(subject) ? rectOf(subject) : rectOf(subject.parentElement ?? subject);
    }
    return frameBox;
  };
  // nothing beyond the first or the last photo (known once the viewer shows the photo the strip stands at)
  const beside = (direction: Direction) => {
    const around = neighbors();
    return direction === 'next' ? around.next : around.previous;
  };
  const none = (direction: Direction) =>
    centre === shown && current() === shownId && !beside(direction) && !slots.has(centre + sign(direction));

  // the photos before and after the one the viewer shows, on the strip
  const prepare = () => {
    if (idle() && !standing() && (current() !== shownId || innerWidth + GAP !== width)) {
      // the viewer moved on by itself (its arrows, the keys, a slideshow) or the screen turned: the strip anew
      for (const { image } of slots.values()) {
        image.remove();
      }
      slots.clear();
      width = innerWidth + GAP;
      centre = shown = 0;
      shownId = current();
      frameBox = null;
      film.style.transform = at(0);
    }
    if (current() !== shownId) {
      return;
    }
    const box = frameBox ?? measure();
    if (!box) {
      return;
    }
    for (const direction of ['previous', 'next'] as const) {
      const index = shown + sign(direction);
      const neighbor = beside(direction);
      if (index === centre) {
        continue;
      }
      if (!neighbor) {
        drop(index);
      } else if (slots.get(index)?.id !== neighbor.id) {
        put(index, neighbor.id, neighbor.src, contain(box, neighbor.ratio));
      }
    }
  };

  // the photo shown: its copy stands in for it on the strip, the viewer's own hidden
  const standIn = () => {
    if (!slots.has(centre)) {
      const subject = subjectOf(root);
      const box = measure();
      if (!subject || !box) {
        return false;
      }
      const image = assetViewerManager.imgRef;
      const photo = !isVideo(subject) && image && subject.contains(image) ? image.currentSrc : '';
      const self = here();
      const src = photo || self?.src;
      if (!src) {
        return false;
      }
      put(centre, current(), src, photo ? rectOf(subject) : contain(box, self?.ratio ?? 1));
    }
    root.dataset.n5Paging = '';
    return true;
  };

  const place = (x: number) => {
    offset = x;
    film.style.transform = at(-centre * width + x);
  };
  // caught while it slides: stopped where it is
  const catchSlide = () => {
    if (!slide) {
      return;
    }
    const x = new DOMMatrixReadOnly(getComputedStyle(film).transform).m41;
    const running = slide;
    slide = null;
    running.cancel();
    place(x + centre * width);
  };
  // to the photo at the centre, on its own (no frame of it waits for the page's script)
  // (on from the finger's speed: `velocity` px/ms, sideways)
  const slideHome = async (velocity = 0) => {
    const from = film.style.transform || at(0);
    const to = at(-centre * width);
    offset = 0;
    film.style.transform = to;
    if (from === to) {
      void handOff();
      return;
    }
    const fromX = new DOMMatrixReadOnly(from).m41;
    const toX = -centre * width;
    // as iPhone Photos: iOS's scroll physics from the finger's speed, the way sampled (on its own, every frame)
    const { duration, path } = pageSettle(Math.abs(toX - fromX), Math.sign(toX - fromX) * velocity);
    const animation = film.animate(
      path.map(({ t, p }) => ({ transform: at(fromX + (toX - fromX) * p), offset: t / duration })),
      { duration, easing: 'linear' },
    );
    slide = animation;
    await animation.finished.catch(() => {});
    if (slide === animation) {
      slide = null;
      void handOff();
    }
  };

  // the viewer follows the strip, a step at a time (it takes one at a time: asked again until it has)
  const run = async () => {
    if (stepping) {
      return;
    }
    stepping = true;
    while (queue.length > 0) {
      const direction = queue[0];
      const before = current();
      for (let tries = 0; tries < 12 && current() === before; tries++) {
        step(direction);
        for (let wait = 0; wait < 15 && current() === before; wait++) {
          await frame();
        }
      }
      queue.shift();
      if (current() === before) {
        // it could not (no photo there after all): back to the one it shows
        queue.length = 0;
        centre = shown;
        label();
        if (!touching) {
          void slideHome();
        }
        break;
      }
      shown += sign(direction);
      shownId = current();
      prepare();
    }
    stepping = false;
    void handOff();
  };

  // the viewer's own photo back, once it shows the photo the strip stands at, ready; the strip back to its start,
  // nothing moving on the screen
  const handOff = async () => {
    if (!idle() || !standing()) {
      return;
    }
    const mine = ++handOffs;
    if (centre === shown && current() === shownId) {
      await withTimeout(pictureReady(subjectOf(root)), 600);
    }
    if (mine !== handOffs || !idle()) {
      return;
    }
    giveWay();
  };
  // the strip gives way to the viewer's own photo, and stands anew around it
  const giveWay = () => {
    delete root.dataset.n5Paging;
    drop(centre);
    const moved = [...slots];
    slots.clear();
    for (const [index, slot] of moved) {
      slots.set(index - centre, slot);
      slot.image.style.transform = at((index - centre) * width);
    }
    centre = shown = 0;
    film.style.transform = at(0);
    label();
    if (current() !== shownId) {
      prepare();
    }
  };

  let base = 0;
  return {
    // a finger down on the photo
    touch: () => {
      touching = true;
      handOffs++;
      catchSlide();
      prepare();
      base = offset;
    },
    // it moves sideways
    begin: () => standIn(),
    move: (dx: number) => {
      if (!slots.has(centre - 1) || !slots.has(centre + 1)) {
        prepare();
      }
      const x = base + dx;
      // nothing beyond the first or the last photo: it gives a little
      place((x > 0 && none('previous')) || (x < 0 && none('next')) ? x * 0.3 : x);
    },
    // let go after a swipe (`velocity` in px/ms)
    end: (velocity: number) => {
      touching = false;
      // where to, as iPhone Photos pages: a flick goes on one photo from where the strip was going, in the finger's
      // direction (quick flicks go on photo after photo, even caught on their way); let go slowly, to the photo
      // nearest to where it stands, or, from the photo the finger came on, past a quarter of the screen, the next one
      // the way the finger went. (Not by where the strip stands alone: caught on its way, it stands far from the
      // photo it goes to, and a flick on would have gone back)
      const moved = offset - base;
      const flick = Math.abs(velocity) > 0.5 && Math.abs(moved) > 40 && Math.sign(velocity) === Math.sign(moved);
      let step: number;
      if (flick) {
        step = velocity < 0 ? 1 : -1;
      } else {
        const at = -offset / width;
        const towards = moved < 0 ? 1 : -1;
        step = Math.round(at);
        if (step === Math.round(-base / width) && Math.abs(at - step) > 0.25 && Math.sign(at - step) === towards) {
          step += towards;
        }
        step = Math.max(-1, Math.min(1, step));
      }
      const direction: Direction = step > 0 ? 'next' : 'previous';
      const going = step !== 0 && !none(direction);
      if (going) {
        centre += step;
        label();
        queue.push(direction);
      }
      void slideHome(velocity);
      // the viewer changes to that photo once the strip is on its way: its work (a navigation, a new photo laid out)
      // is kept out of the frames the slide starts in, where it would hold the start up and the strip jump ahead
      if (going) {
        void (slide?.ready ?? Promise.resolve())
          .catch(() => {})
          .then(() => frame())
          .then(() => frame())
          .then(() => run());
      }
    },
    // the finger off, no swipe
    release: () => {
      if (!touching) {
        return;
      }
      touching = false;
      void slideHome();
    },
    // a drag down while the strip still slides (caught by the finger): once the viewer shows the photo it slides to, the
    // strip gives way to it at once, and the drag takes it from where it stands (the way it still had to go is the
    // drag's: let go, it springs back home or flies away). How far from home it stands (px), or null: the viewer not
    // there yet, nothing to drag but the strip
    land: () => {
      if (!standing()) {
        return 0;
      }
      if (stepping || queue.length > 0 || centre !== shown || current() !== shownId) {
        return null;
      }
      const x = offset;
      touching = false;
      handOffs++;
      giveWay();
      return x;
    },
    prepare,
    destroy: () => {
      handOffs++;
      slide?.cancel();
      film.remove();
      delete root.dataset.n5Paging;
    },
  };
};

// the viewer's own gestures on a touch screen, as in iPhone Photos (not while zoomed in, nor from the bars and
// controls). Down: the photo follows the finger, smaller over a fading black; let go far enough (or with a flick) it
// flies back into its thumbnail, else it springs back. Sideways, from anywhere, the left edge too: the photos on a
// strip of film follow the finger (filmStrip). No swipe back in the viewer, as in iPhone Photos (← flies the photo
// back into its thumbnail, as the drag down)
export const viewerGestures = (root: HTMLElement, { close, ...viewing }: Viewing & { close: (id: string) => void }) => {
  const { current } = viewing;
  const strip = filmStrip(root, viewing);
  let start: { x: number; y: number; id: number } | null = null;
  let mode: 'down' | 'side' | null = null;
  let subject: HTMLElement | null = null;
  // what moves with the finger: the photo's box, or the video's whole player
  let mover: HTMLElement | null = null;
  // how far from home the photo stood when a drag down caught it sliding in (filmStrip's land)
  let landed = 0;
  let black: HTMLElement | null = null;
  let bars: HTMLElement[] = [];
  // the finger's way, for the speed it lets go at (as iOS reckons it)
  const track = fingerVelocity();
  // the frames the page draws while the finger is down, and how many it had at the finger's latest move: none since,
  // and a late lift is the page's being busy, not the finger's stopping (see fingerVelocity)
  let frames = 0;
  let framesAtMove = 0;
  let counting = 0;
  const count = () => {
    frames++;
    counting = requestAnimationFrame(count);
  };
  const stopCounting = () => {
    cancelAnimationFrame(counting);
    counting = 0;
  };
  let swallowPointerUp = false;
  // the finger's place, written once a frame
  let pending: { dx: number; dy: number } | null = null;
  // the bars and controls faded out as a drag down begins (all at once, as iOS does; played back if it springs back)
  let fades: Animation[] = [];
  // upstream's zoom (zoom-image) takes any two touches begun within 300 ms for a double tap, moved or not: two quick
  // swipes zoomed the photo in. Not zoomed in, one finger's touches are kept from it, and a double tap is told here
  // (two short touches that hardly moved, close together) and handed to it, to zoom in where it was tapped
  let tap: { x: number; y: number; time: number } | null = null;
  let lastTap: { x: number; y: number; time: number } | null = null;
  const zoomAt = (zoomer: HTMLElement, x: number, y: number) => {
    // (its own way: a second touch within 300 ms of a first; marked, so this listener lets them through)
    for (let count = 0; count < 2; count++) {
      const event = new Event('touchstart', { cancelable: true });
      Object.defineProperties(event, { touches: { value: [{ clientX: x, clientY: y }] }, n5Tap: { value: true } });
      zoomer.dispatchEvent(event);
    }
  };
  let frameRequest = 0;

  const onStart = (event: TouchEvent) => {
    if ((event as TouchEvent & { n5Tap?: boolean }).n5Tap) {
      return;
    }
    start = null;
    mode = null;
    swallowPointerUp = false;
    const target = event.target as Element | null;
    tap = null;
    if (target?.closest('[data-n5-zoom]') && assetViewerManager.zoom <= 1) {
      if (event.touches.length === 1) {
        event.stopPropagation();
        tap = { x: event.touches[0].clientX, y: event.touches[0].clientY, time: event.timeStamp };
      }
    } else {
      lastTap = null;
    }
    // still opening: done at once, the finger has it
    if (root.dataset.n5Opening !== undefined) {
      finishOpening();
    }
    // the controls are theirs, but for the previous / next arrows (a tap there is theirs, a swipe from there a swipe)
    const control = target?.closest(CONTROLS);
    if (
      closing ||
      event.touches.length !== 1 ||
      !target ||
      (control && !control.closest('[data-n5-viewer-nav]')) ||
      assetViewerManager.zoom > 1 ||
      (isPhone() && assetViewerManager.isShowDetailPanel) ||
      root.dataset.n5Moving !== undefined
    ) {
      return;
    }
    const touch = event.touches[0];
    start = { x: touch.clientX, y: touch.clientY, id: touch.identifier };
    landed = 0;
    track.reset();
    stopCounting();
    frames = framesAtMove = 0;
    counting = requestAnimationFrame(count);
    strip.touch();
  };
  const abandon = () => {
    start = null;
    stopCounting();
    strip.release();
  };

  const beginDown = () => {
    viewerMotion.covered = false;
    root.dataset.n5Moving = '';
    black = backdrop(root, 1);
    bars = [
      ...root.querySelectorAll<HTMLElement>(
        `[data-n5-viewer-bar], [data-testid="asset-viewer-navbar-actions"], [data-n5-viewer-nav], ${PLAYER_CHROME}`,
      ),
    ];
    // (an animation, not the style: the player's controls have a transition of their own that would drag it)
    fades = bars.map((bar) =>
      bar.animate([{ opacity: getComputedStyle(bar).opacity }, { opacity: 0 }], {
        duration: 120,
        easing: 'linear',
        fill: 'forwards',
      }),
    );
  };
  const showBars = async () => {
    const shown = fades;
    fades = [];
    for (const fade of shown) {
      fade.reverse();
    }
    await Promise.all(shown.map((fade) => fade.finished.catch(() => {})));
    for (const fade of shown) {
      fade.cancel();
    }
  };

  const apply = () => {
    frameRequest = 0;
    if (!pending) {
      return;
    }
    const { dx, dy } = pending;
    pending = null;
    if (mode === 'side') {
      strip.move(dx);
      return;
    }
    if (mode === 'down' && mover && black) {
      const down = Math.max(0, dy);
      const scale = 1 - Math.min(0.3, (down / innerHeight) * 0.6);
      mover.style.transform = `translate(${dx + landed}px, ${dy}px) scale(${scale})`;
      black.style.opacity = String(1 - Math.min(1, down / (innerHeight * 0.5)));
    }
  };

  const onMove = (event: TouchEvent) => {
    // moved: no tap
    if (tap && Math.hypot(event.touches[0].clientX - tap.x, event.touches[0].clientY - tap.y) > LOCK) {
      tap = null;
    }
    const touch = start && [...event.touches].find(({ identifier }) => identifier === start!.id);
    if (!start || !touch) {
      return;
    }
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (!mode) {
      if (Math.abs(dx) < LOCK && Math.abs(dy) < LOCK) {
        return;
      }
      // (down: caught while paging slides, where it stood; null, the viewer not on that photo yet)
      const caught = dy > Math.abs(dx) * 1.2 && (subject = subjectOf(root)) ? strip.land() : null;
      if (Math.abs(dx) > Math.abs(dy) * 1.2 && strip.begin()) {
        mode = 'side';
      } else if (subject && caught !== null) {
        landed = caught;
        mode = 'down';
        strip.release();
        mover = moverOf(subject);
        centreOn(mover, pictureOf(subject, 1));
        beginDown();
        mover.style.willChange = 'transform';
        // where the strip stood, caught on its way (no jump home first)
        mover.style.transform = `translate(${landed}px, 0px)`;
      } else {
        abandon();
        return;
      }
      swallowPointerUp = true;
    }
    event.preventDefault();
    track.add(event.timeStamp, touch.clientX, touch.clientY);
    framesAtMove = frames;
    pending = { dx, dy };
    frameRequest ||= requestAnimationFrame(apply);
  };

  const settleBack = async () => {
    const moved = mover!;
    const shade = black!;
    const animations = [
      moved.animate([{ transform: moved.style.transform }, { transform: 'none' }], {
        duration: DURATION.springBack,
        easing: EASE.ios,
      }).finished,
      shade.animate([{ opacity: shade.style.opacity }, { opacity: 1 }], {
        duration: DURATION.springBack,
        easing: EASE.ios,
      }).finished,
      showBars(),
    ];
    moved.style.transform = '';
    shade.style.opacity = '1';
    await Promise.all(animations);
    moved.style.willChange = '';
    moved.style.transformOrigin = '';
    shade.remove();
    delete root.dataset.n5Moving;
    viewerMotion.covered = true;
  };

  const onEnd = (event: TouchEvent) => {
    // a tap: a second one soon after the first, close to it, is a double tap
    if (tap && event.type === 'touchend' && event.touches.length === 0 && event.timeStamp - tap.time < 300) {
      const zoomer = (event.target as Element | null)?.closest<HTMLElement>('[data-n5-zoom]');
      if (zoomer && lastTap && tap.time - lastTap.time < 300 && Math.hypot(tap.x - lastTap.x, tap.y - lastTap.y) < 40) {
        lastTap = null;
        zoomAt(zoomer, tap.x, tap.y);
      } else {
        lastTap = { ...tap, time: event.timeStamp };
      }
    } else if (event.touches.length === 0) {
      lastTap = null;
    }
    tap = null;
    if (!start || !mode) {
      if (start) {
        abandon();
      }
      return;
    }
    cancelAnimationFrame(frameRequest);
    frameRequest = 0;
    if (pending) {
      apply();
    }
    const touch = [...event.changedTouches].find(({ identifier }) => identifier === start!.id);
    const dy = event.type === 'touchend' && touch ? touch.clientY - start.y : 0;
    const ended = mode;
    start = null;
    mode = null;
    // (none for a finger that stopped before lifting)
    stopCounting();
    const velocity = track.at(event.timeStamp, frames - framesAtMove);
    if (ended === 'side') {
      strip.end(velocity.x);
      return;
    }
    if (dy > innerHeight * 0.15 || (velocity.y > 0.5 && dy > 40)) {
      const shade = Number(black!.style.opacity);
      black!.remove();
      // (the bars stay faded: the viewer goes)
      mover!.style.willChange = '';
      delete root.dataset.n5Moving;
      const id = current();
      void closeViewer(id, () => close(id), { shade });
    } else {
      void settleBack();
    }
  };

  const onPointerUp = (event: PointerEvent) => {
    if (swallowPointerUp) {
      swallowPointerUp = false;
      event.stopPropagation();
    }
  };

  const options = { capture: true };
  root.addEventListener('touchstart', onStart, { capture: true, passive: true });
  root.addEventListener('touchmove', onMove, { capture: true, passive: false });
  root.addEventListener('touchend', onEnd, options);
  root.addEventListener('touchcancel', onEnd, options);
  root.addEventListener('pointerup', onPointerUp, options);
  // the photos beside ready once the viewer has opened
  const ready = setTimeout(() => strip.prepare(), DURATION.viewerOpen() + 300);
  return () => {
    clearTimeout(ready);
    cancelAnimationFrame(frameRequest);
    stopCounting();
    strip.destroy();
    root.removeEventListener('touchstart', onStart, options);
    root.removeEventListener('touchmove', onMove, options);
    root.removeEventListener('touchend', onEnd, options);
    root.removeEventListener('touchcancel', onEnd, options);
    root.removeEventListener('pointerup', onPointerUp, options);
  };
};

// the info open on a phone (a sheet from the bottom): the photo moves up and shrinks to fit above it, as on iOS; and
// back when it closes
export const makeRoomForPanel = async (root: HTMLElement, open: boolean) => {
  await frame();
  const box = root.querySelector<HTMLElement>('[data-n5-photo-box]');
  if (!box) {
    return;
  }
  const timing = reducedMotion() ? 'none' : `transform 320ms ${EASE.ios}`;
  const panel = root.querySelector('[data-n5-detail-panel]');
  if (!open || !panel) {
    if (box.style.transform) {
      box.style.transition = timing;
      box.style.transform = '';
    }
    return;
  }
  const bar = root.querySelector('[data-n5-viewer-bar]');
  const top = (bar?.getBoundingClientRect().bottom ?? 0) + 8;
  // where the panel ends up (it may still be coming up)
  const room = innerHeight - panel.getBoundingClientRect().height - top - 8;
  const { y, height } = rectOf(box);
  if (room <= 40 || height <= 0) {
    return;
  }
  const scale = Math.min(1, room / height);
  const dy = top + room / 2 - (y + height / 2);
  box.style.transition = timing;
  box.style.transform = `translateY(${dy}px) scale(${scale})`;
};
