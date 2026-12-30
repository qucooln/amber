// n5: what lies under a page while it is swiped back (edge-swipe.ts), as on iOS: the page it goes back to, a little to
// the left and shaded, coming in as the page leaves.
// - a page under a tab is gone once its child page is open: a copy of it is kept when the child page opens (as Safari
//   keeps a picture of the page for its own swipe back), with where it was scrolled, which the real page gets back
//   after the way back too
import { DURATION, EASE } from '../theme/motion.ts';
import type { Under } from './edge-swipe.ts';

const SHIFT = 0.3;
const SHADE = 0.2;
const MAX = 8;

type Scroll = { path: number[]; top: number; left: number };
type Snapshot = { key: string; copy: HTMLElement; scrolls: Scroll[] };

const stack: Snapshot[] = [];

export const keyOf = (url: URL) => url.pathname + url.search;

// an element's place in the page: the index among its siblings, from the page down
const pathOf = (root: Element, element: Element) => {
  const path: number[] = [];
  for (let node = element; node !== root && node.parentElement; node = node.parentElement) {
    path.unshift([...node.parentElement.children].indexOf(node));
  }
  return path;
};
const follow = (root: Element, path: number[]) => {
  let node: Element | undefined = root;
  for (const index of path) {
    node = node?.children[index];
  }
  return node;
};

const scrollsOf = (root: Element): Scroll[] =>
  [...root.querySelectorAll('*')]
    .filter((element) => element.scrollTop > 0 || element.scrollLeft > 0)
    .map((element) => ({ path: pathOf(root, element), top: element.scrollTop, left: element.scrollLeft }));

const applyScrolls = (root: Element, scrolls: Scroll[]) => {
  let all = true;
  for (const { path, top, left } of scrolls) {
    const element = follow(root, path);
    if (!element) {
      all = false;
      continue;
    }
    element.scrollTop = top;
    element.scrollLeft = left;
    all &&= Math.abs(element.scrollTop - top) <= 1 && Math.abs(element.scrollLeft - left) <= 1;
  }
  return all;
};

// the page being left for one of its child pages
export const keepPage = (key: string, page: HTMLElement) => {
  const copy = page.cloneNode(true) as HTMLElement;
  // what the swipe back looks for must be found on the real page only
  for (const element of [copy, ...copy.querySelectorAll('[data-n5-page], [data-n5-back], [data-n5-viewer-back]')]) {
    for (const name of ['data-n5-page', 'data-n5-back', 'data-n5-viewer-back']) {
      element.removeAttribute(name);
    }
  }
  forget(key);
  stack.push({ key, copy, scrolls: scrollsOf(page) });
  stack.splice(0, Math.max(0, stack.length - MAX));
};

export const keptPage = (key: string) => stack.findLast((snapshot) => snapshot.key === key);

// back on a page: its copy and those of the pages after it are done with
export const forget = (key: string) => {
  const index = stack.findIndex((snapshot) => snapshot.key === key);
  if (index !== -1) {
    stack.splice(index);
  }
};

// the real page, back where its copy was scrolled (its content may still be coming: tried for a moment)
export const restoreScrolls = async (page: Element, snapshot: Snapshot, timeout = 600) => {
  const start = performance.now();
  while (!applyScrolls(page, snapshot.scrolls) && performance.now() - start < timeout) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};

// the pictures in sight on the real page are decoded (Safari paints a new picture only once decoded: the copy stays
// over the page until then, or the pictures would blink)
export const picturesReady = (page: Element, timeout = 400) => {
  const inSight = [...page.querySelectorAll('img')].filter((image) => {
    const { top, bottom, width } = image.getBoundingClientRect();
    return width > 0 && bottom > 0 && top < innerHeight;
  });
  return Promise.race([
    Promise.all(inSight.map((image) => image.decode().catch(() => {}))),
    new Promise((resolve) => setTimeout(resolve, timeout)),
  ]);
};

const shade = () => {
  const element = document.createElement('div');
  Object.assign(element.style, { position: 'absolute', inset: '0', background: 'black', pointerEvents: 'none' });
  return element;
};
const motion = (
  element: HTMLElement,
  animate: boolean,
  ms: number = DURATION.swipeFinish,
  curve: string = EASE.ios,
) => {
  const timing = `${ms}ms ${curve}`;
  element.style.transition = animate ? `transform ${timing}, opacity ${timing}` : 'none';
};

// under a page: the copy of the page it goes back to. Made ready out of sight (on the body, hidden: laid out and its
// pictures decoded ahead, so a swipe starts at once), shown while the page moves, kept ready when it springs back,
// faded out once the real page is there. `discard`: gone at once (a page left another way)
export const keptPageUnder = (snapshot: Snapshot): Under & { discard: () => void } => {
  const layer = document.createElement('div');
  layer.dataset.n5SwipeUnder = '';
  layer.setAttribute('aria-hidden', 'true');
  layer.inert = true;
  Object.assign(layer.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '0',
    overflow: 'hidden',
    pointerEvents: 'none',
    background: 'var(--n5-bg)',
    visibility: 'hidden',
    willChange: 'transform',
  });
  const dim = shade();
  let ready = false;
  return {
    prepare: () => {
      if (ready) {
        return;
      }
      ready = true;
      layer.append(snapshot.copy, dim);
      // on the body: next to the page it would go with it when the page is replaced (the page goes over it: z-index)
      document.body.append(layer);
      applyScrolls(snapshot.copy, snapshot.scrolls);
    },
    show: () => {
      layer.style.visibility = 'visible';
    },
    move: (progress, animate, ms, curve) => {
      motion(layer, animate, ms, curve);
      motion(dim, animate, ms, curve);
      layer.style.transform = `translate3d(${-SHIFT * (1 - progress) * 100}%, 0, 0)`;
      dim.style.opacity = String(SHADE * (1 - progress));
    },
    hide: () => {
      layer.style.visibility = 'hidden';
    },
    // over the real page, which is the same: a short fade hides whatever still differs
    remove: () => {
      ready = false;
      layer
        .animate([{ opacity: 1 }, { opacity: 0 }], { duration: DURATION.handOver, easing: 'linear', fill: 'forwards' })
        .finished.catch(() => {})
        .finally(() => layer.remove());
    },
    discard: () => {
      ready = false;
      layer.remove();
    },
  };
};
