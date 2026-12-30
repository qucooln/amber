/* eslint-disable tscompat/tscompat -- touch events: this runs only in the iPhone home screen app (EdgeSwipeBack checks
   navigator.standalone), which has them; desktop Safari, which the rule checks against, has none */
// n5: on the iPhone home screen app (which keeps no history, so iOS's own edge swipe has nowhere to go), a swipe from
// the left edge does what the page's back control does: «‹ parent» in the header. Only from the edge and only once the
// finger clearly moves right: a swipe started anywhere else (scrolling, a long press) is left alone. The page follows
// the finger over the page it goes back to (page-snapshots.ts); let go past a third of the screen (or with a flick)
// and it goes back, else it springs back. Not in the viewer, as in iPhone Photos: there a swipe from the edge pages to
// the photo before, and ← flies the photo back into its thumbnail (viewer-motion)
import { DURATION, EASE, frame } from '../theme/motion.ts';
import { shownElement, shownElements } from './kept-tabs.svelte.ts';

const EDGE = 20;
const LOCK = 10;

export type Target = { control: HTMLElement; surface: HTMLElement };
// what shows under the page while it moves
export type Under = {
  // made ready out of sight (laid out and painted ahead, so the first frame of a swipe costs nothing)
  prepare: () => void;
  show: () => void;
  // 0: the page in place … 1: the page gone; animated over `ms` (the swipe's finish by default) along `curve`
  move: (progress: number, animate: boolean, ms?: number, curve?: string) => void;
  // out of sight again, kept ready
  hide: () => void;
  // the page it stood for is there: it goes (fading)
  remove: () => void;
};

const shown = (element: Element | null): element is HTMLElement =>
  !!element && element.getBoundingClientRect().width > 0;

// not while something is open over the page or photos are being selected (upstream's menus stay in the page when
// closed, folded to their border: only an open one counts; a video's own menus, settings and speed, always keep their
// size inside the player and are left out)
const busy = () =>
  !!shownElement('[data-dialog-content], [data-n5-filter-menu], [data-n5-selection-bar]') ||
  shownElements('[role="menu"]').some(
    (menu) => !menu.closest('media-controller') && (menu.parentElement ?? menu).getBoundingClientRect().height > 8,
  );

export const findTarget = (): Target | null => {
  // not in the viewer (nor from a page under it)
  if (busy() || document.querySelector('#immich-asset-viewer')) {
    return null;
  }
  const back = shownElement('[data-n5-back]');
  if (shown(back)) {
    const page = back.closest<HTMLElement>('[data-n5-page]');
    return page ? { control: back, surface: page } : null;
  }
  return null;
};

// the moving page set up once (what does not change while it moves; a style written on every frame costs a style
// recalculation of the whole page): over what is under it, its parent clipping it (iOS would let a wider document
// wobble sideways), a hairline on its left edge (a blurred shadow cost a repaint of the whole page as the finger
// landed), its own layer
const prepareSurface = ({ surface }: Target) => {
  Object.assign(surface.style, { position: 'relative', zIndex: '1', background: 'var(--n5-bg)' });
  if (surface.parentElement) {
    surface.parentElement.style.overflowX = 'clip';
  }
  surface.style.boxShadow = '-1px 0 0 var(--n5-line)';
  surface.style.willChange = 'transform';
};
// the finish of a swipe let go: from the finger's speed (`speed` px/ms over `distance` px), slowing to a stop. Not
// too much of it at the start either: a frame the phone misses as the finger lifts must not take most of the way
// (with iOS's sheet curve two thirds were gone after 60 ms, and the page seemed to vanish)
export const finishCurve = (speed: number, distance: number, ms: number = DURATION.swipeFinish) => {
  const slope = Math.min(3, Math.max(1.4, (Math.max(0, speed) * ms) / Math.max(1, distance)));
  return `cubic-bezier(0.2, ${(0.2 * slope).toFixed(3)}, 0.4, 1)`;
};
// then only its place
const place = (
  { surface }: Target,
  x: number,
  animate: boolean,
  ms: number = DURATION.swipeFinish,
  curve: string = EASE.ios,
) => {
  surface.style.transition = animate ? `transform ${ms}ms ${curve}` : 'none';
  surface.style.transform = `translate3d(${x}px, 0, 0)`;
};
const release = ({ surface }: Target, parent: HTMLElement | null) => {
  for (const name of [
    'transition',
    'transform',
    'pointerEvents',
    'position',
    'zIndex',
    'background',
    'boxShadow',
    'willChange',
  ] as const) {
    surface.style[name] = '';
  }
  if (parent) {
    parent.style.overflowX = '';
  }
};

export const edgeSwipeBack = ({
  listen = true,
  onEngage,
  onCommit,
  underFor,
}: {
  // the edge swipe itself (the iPhone home screen app); without it, only «‹» and new pages move
  listen?: boolean;
  // the gesture has the touch
  onEngage?: (target: Target) => void;
  // let go far enough: the way back is taken
  onCommit?: (target: Target) => void;
  // what goes under the page, if anything
  underFor?: (target: Target) => Under | null;
} = {}) => {
  let start: { x: number; y: number; id: number } | null = null;
  let target: Target | null = null;
  let under: Under | null = null;
  let engaged = false;
  // a swipe that decides on pointerup (upstream's): that one is swallowed once this gesture has the touch
  let swallowPointerUp = false;
  let last = { x: 0, time: 0 };
  let velocity = 0;
  // the page sent off the screen on the way back
  type Leaving = { target: Target; parent: HTMLElement | null; under: Under | null };
  let leaving: Leaving | null = null;
  // the finger's place, written once a frame (several touch moves can come in a frame)
  let pending: number | null = null;
  let frameRequest = 0;

  // after the way back: the parent page usually replaces the page that left, but a page of the same kind (a folder's
  // parent folder) keeps it, with the parent in it: back in place. What was under it goes. `only`: that way back
  // and no other (a fallback timer of an earlier one must not settle a later one midway)
  const settle = (only?: Leaving) => {
    if (!leaving || (only && only !== leaving)) {
      return;
    }
    release(leaving.target, leaving.parent);
    leaving.under?.remove();
    leaving = null;
  };
  const finish = (way: Leaving, go: () => void) => {
    // on its way out the page takes no tap (a link on it tapped meanwhile)
    way.target.surface.style.pointerEvents = 'none';
    setTimeout(() => {
      go();
      // settled when the navigation is done (settle); in case it never comes
      setTimeout(() => settle(way), 1500);
    }, DURATION.swipeFinish);
  };

  const onStart = (event: TouchEvent) => {
    start = null;
    engaged = false;
    swallowPointerUp = false;
    const touch = event.touches[0];
    if (leaving || pushing || event.touches.length !== 1 || touch.clientX > EDGE) {
      return;
    }
    target = findTarget();
    if (target) {
      start = { x: touch.clientX, y: touch.clientY, id: touch.identifier };
      last = { x: touch.clientX, time: event.timeStamp };
      velocity = 0;
      // all made ready while the finger decides, nothing of it seen (the page over what goes under it): the first
      // frame of the swipe only moves a layer already there
      under = underFor?.(target) ?? null;
      under?.prepare();
      prepareSurface(target);
      under?.move(0, false);
      under?.show();
    }
  };
  // not a swipe after all: as it was
  const abandon = () => {
    if (start && target && !leaving) {
      release(target, target.surface.parentElement);
    }
    start = null;
    under?.hide();
    under = null;
  };

  // the finger followed by a listener that never stops scrolling; on a page it can go back from, another one keeps
  // the page from scrolling once the swipe has the touch (a listener that may stop scrolling makes every scroll on the
  // page wait for the page's script: not on the tabs, where most of the scrolling is). Registered after `onMove`, it
  // comes after it for the same touch
  let holding = false;
  const hold = (event: TouchEvent) => {
    if (engaged) {
      event.preventDefault();
    }
  };
  const canGoBack = () => !document.querySelector('#immich-asset-viewer') && shown(shownElement('[data-n5-back]'));
  const refresh = () => {
    const wanted = listen && canGoBack();
    if (wanted !== holding) {
      holding = wanted;
      if (wanted) {
        addEventListener('touchmove', hold, { capture: true, passive: false });
      } else {
        removeEventListener('touchmove', hold, { capture: true });
      }
    }
    return holding;
  };

  const onMove = (event: TouchEvent) => {
    const touch = start && [...event.touches].find(({ identifier }) => identifier === start!.id);
    if (!start || !target || !touch) {
      return;
    }
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (!engaged) {
      if (Math.abs(dx) < LOCK && Math.abs(dy) < LOCK) {
        return;
      }
      // down, up or left: not a way back
      if (dx <= Math.abs(dy)) {
        abandon();
        return;
      }
      engaged = true;
      swallowPointerUp = true;
      onEngage?.(target);
    }
    // (the page follows the finger instead of scrolling: `hold`)
    const elapsed = event.timeStamp - last.time;
    if (elapsed > 0) {
      velocity = (touch.clientX - last.x) / elapsed;
    }
    last = { x: touch.clientX, time: event.timeStamp };
    pending = Math.max(0, dx);
    if (!frameRequest) {
      const moving = target;
      const below = under;
      frameRequest = requestAnimationFrame(() => {
        frameRequest = 0;
        if (pending === null) {
          return;
        }
        place(moving, pending, false);
        below?.move(pending / innerWidth, false);
      });
    }
  };

  const onEnd = (event: TouchEvent) => {
    refresh();
    if (!start || !target || !engaged) {
      if (start) {
        abandon();
      }
      return;
    }
    cancelAnimationFrame(frameRequest);
    frameRequest = 0;
    pending = null;
    const current = target;
    const below = under;
    const touch = [...event.changedTouches].find(({ identifier }) => identifier === start!.id);
    const dx = event.type === 'touchend' && touch ? touch.clientX - start.x : 0;
    start = null;
    engaged = false;
    under = null;
    const width = window.innerWidth;
    // a finger that stopped before lifting is no flick
    if (event.timeStamp - last.time > 100) {
      velocity = 0;
    }
    if (dx > width / 3 || (velocity > 0.5 && dx > 40)) {
      const way = { target: current, parent: current.surface.parentElement, under: below };
      leaving = way;
      onCommit?.(current);
      const curve = finishCurve(velocity, width - dx);
      place(current, width, true, DURATION.swipeFinish, curve);
      below?.move(1, true, DURATION.swipeFinish, curve);
      finish(way, () => current.control.click());
    } else {
      const parent = current.surface.parentElement;
      const curve = finishCurve(-velocity, dx);
      place(current, 0, true, DURATION.swipeFinish, curve);
      below?.move(0, true, DURATION.swipeFinish, curve);
      setTimeout(() => {
        release(current, parent);
        below?.hide();
      }, DURATION.swipeFinish + 20);
    }
  };

  // «‹» tapped: the page goes out to the right over the page it goes back to, as the swipe finishing; then the way
  // back is taken (`go`: the tap itself, let through)
  const goBack = (current: Target, go: () => void) => {
    if (leaving || start || pushing) {
      return;
    }
    const below = underFor?.(current) ?? null;
    below?.prepare();
    below?.show();
    below?.move(0, false);
    prepareSurface(current);
    place(current, 0, false);
    const way = { target: current, parent: current.surface.parentElement, under: below };
    leaving = way;
    onCommit?.(current);
    void frame().then(() => {
      place(current, innerWidth, true);
      below?.move(1, true);
    });
    finish(way, go);
  };

  // a page under a tab, new: it comes in from the right over the page it came from (`below`), which moves a little
  // to the left and shades, as a push on iOS
  // (nothing else moves the page meanwhile: a swipe or «‹» waits for it)
  let pushing = false;
  const slideIn = async (surface: HTMLElement, below: Under | null) => {
    pushing = true;
    const current: Target = { control: surface, surface };
    const parent = surface.parentElement;
    below?.prepare();
    below?.show();
    below?.move(1, false);
    prepareSurface(current);
    place(current, innerWidth, false);
    await frame();
    place(current, 0, true, DURATION.push);
    below?.move(0, true, DURATION.push);
    await new Promise((resolve) => setTimeout(resolve, DURATION.push + 20));
    release(current, parent);
    // kept ready under the new page, for a swipe back
    below?.hide();
    pushing = false;
  };

  const onPointerUp = (event: PointerEvent) => {
    if (swallowPointerUp) {
      swallowPointerUp = false;
      event.stopPropagation();
    }
  };

  const options = { capture: true };
  if (listen) {
    addEventListener('touchstart', onStart, { capture: true, passive: true });
    addEventListener('touchmove', onMove, { capture: true, passive: true });
    addEventListener('touchend', onEnd, options);
    addEventListener('touchcancel', onEnd, options);
    addEventListener('pointerup', onPointerUp, options);
  }
  const destroy = () => {
    removeEventListener('touchstart', onStart, options);
    removeEventListener('touchmove', onMove, options);
    removeEventListener('touchmove', hold, options);
    removeEventListener('touchend', onEnd, options);
    removeEventListener('touchcancel', onEnd, options);
    removeEventListener('pointerup', onPointerUp, options);
  };
  // a way back under way (its own tap on «‹» is to go through)
  const leavingNow = () => leaving !== null;
  return { destroy, settle, goBack, slideIn, leavingNow, refresh };
};
