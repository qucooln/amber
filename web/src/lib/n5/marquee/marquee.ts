import type { ActionReturn } from 'svelte/action';
import { autoScrollStep, rectBetween, selectedIn, type Box, type Point } from './marquee-geometry.ts';

// n5: drag a box over thumbnails ([data-asset]) to select them, with the mouse; touch and pen are left alone
export type MarqueeOptions = {
  // a drag starts (past the few pixels that still count as a click)
  onStart?: (additive: boolean) => void;
  // while dragging: grids that can select at once
  onChange?: (ids: string[], additive: boolean) => void;
  // when the mouse is let go
  onEnd?: (ids: string[], additive: boolean) => void;
  // n5: only from the space between the thumbnails; a thumbnail pressed is dragged
  // (to an album in the sidebar: desk/photo-drag.ts)
  blankOnly?: boolean;
};

const THRESHOLD = 6;

const isScrollable = (element: HTMLElement) => {
  const { overflowY } = getComputedStyle(element);
  return /(auto|scroll)/.test(overflowY) && element.scrollHeight > element.clientHeight;
};

// the element that scrolls the thumbnails under the pointer
const scrollerOf = (target: EventTarget | null) => {
  for (let element = target instanceof HTMLElement ? target : null; element; element = element.parentElement) {
    if (isScrollable(element)) {
      return element;
    }
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
};

export const marquee = (node: HTMLElement, initial: MarqueeOptions): ActionReturn<MarqueeOptions> => {
  let options = initial;
  let start: { client: Point; scrollTop: number } | undefined;
  let scroller: HTMLElement = document.documentElement;
  let additive = false;
  let active = false;
  let last: Point = { x: 0, y: 0 };
  let seen = new Map<string, Box>();
  let selected: string[] = [];
  let box: HTMLElement | undefined;
  let frame = 0;
  let bodyUserSelect = '';

  const scrollTop = () => scroller.scrollTop;

  // where each thumbnail sits in the content (also remembered once it scrolled away)
  const measure = () => {
    const offset = scrollTop();
    for (const element of node.querySelectorAll<HTMLElement>('[data-asset]')) {
      const id = element.dataset.asset;
      if (!id) {
        continue;
      }
      const rect = element.getBoundingClientRect();
      seen.set(id, { left: rect.left, right: rect.right, top: rect.top + offset, bottom: rect.bottom + offset });
    }
  };

  const update = () => {
    if (!start || !box) {
      return;
    }
    measure();
    const offset = scrollTop();
    const area = rectBetween(
      { x: start.client.x, y: start.client.y + start.scrollTop },
      { x: last.x, y: last.y + offset },
    );
    // drawn where it is on screen now
    Object.assign(box.style, {
      left: `${area.left}px`,
      top: `${area.top - offset}px`,
      width: `${area.right - area.left}px`,
      height: `${area.bottom - area.top}px`,
    });
    const ids = selectedIn(seen, area);
    if (ids.join(',') !== selected.join(',')) {
      selected = ids;
      options.onChange?.(ids, additive);
    }
  };

  // keep scrolling while the pointer rests near the top or bottom edge
  const tick = () => {
    const rect =
      scroller === document.documentElement ? { top: 0, bottom: innerHeight } : scroller.getBoundingClientRect();
    const step = autoScrollStep(last.y, rect);
    if (step !== 0) {
      scroller.scrollBy(0, step);
      update();
    }
    frame = requestAnimationFrame(tick);
  };

  const begin = () => {
    active = true;
    options.onStart?.(additive);
    box = document.createElement('div');
    box.dataset.n5MarqueeBox = '';
    box.style.cssText =
      'position:fixed;z-index:50;pointer-events:none;border:1px solid var(--n5-accent);background:var(--n5-accent-bg);border-radius:2px';
    document.body.append(box);
    bodyUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';
    globalThis.getSelection?.()?.removeAllRanges();
    frame = requestAnimationFrame(tick);
  };

  const swallowClick = (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
  };

  const stop = () => {
    removeEventListener('pointermove', onMove);
    removeEventListener('pointerup', onUp);
    cancelAnimationFrame(frame);
    box?.remove();
    box = undefined;
    if (active) {
      document.body.style.userSelect = bodyUserSelect;
    }
    start = undefined;
    active = false;
  };

  const onMove = (event: PointerEvent) => {
    if (!start) {
      return;
    }
    last = { x: event.clientX, y: event.clientY };
    if (!active && Math.hypot(last.x - start.client.x, last.y - start.client.y) < THRESHOLD) {
      return;
    }
    if (!active) {
      begin();
    }
    update();
  };

  const onUp = (event: PointerEvent) => {
    const wasActive = active;
    last = { x: event.clientX, y: event.clientY };
    if (wasActive) {
      update();
      options.onEnd?.(selected, additive);
      // the click that follows this pointerup must not open the thumbnail under the pointer
      addEventListener('click', swallowClick, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', swallowClick, { capture: true }), 0);
    }
    stop();
  };

  const onDown = (event: PointerEvent) => {
    if (event.button !== 0 || event.pointerType !== 'mouse') {
      return;
    }
    const pressed = event.target instanceof Element ? event.target : null;
    if (
      options.blankOnly &&
      pressed?.closest(
        '[data-asset], button, a, input, textarea, [role="checkbox"], [data-n5-rings], [data-n5-chrome], [data-testid="select-day"]',
      )
    ) {
      return;
    }
    scroller = scrollerOf(event.target);
    start = { client: { x: event.clientX, y: event.clientY }, scrollTop: scroller.scrollTop };
    last = start.client;
    additive = event.shiftKey || event.ctrlKey || event.metaKey;
    seen = new Map();
    selected = [];
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
  };

  // a press that may become a drag must not start the browser's own dragging of the image or link under it
  const onDragStart = (event: DragEvent) => {
    if (start) {
      event.preventDefault();
    }
  };

  node.addEventListener('pointerdown', onDown);
  node.addEventListener('dragstart', onDragStart);

  return {
    update(next) {
      options = next;
    },
    destroy() {
      stop();
      node.removeEventListener('pointerdown', onDown);
      node.removeEventListener('dragstart', onDragStart);
    },
  };
};
