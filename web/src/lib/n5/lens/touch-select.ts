import type { TimelineAsset } from '#lib/managers/timeline-manager/types.ts';

// n5: selecting with fingers on a phone's timeline.
// - Two fingers tapped (held still, lifted at once): the photo between them is selected, which starts selecting.
// - While selecting, a finger drawn sideways over the photos selects every photo from the one it started on to the one
//   under it, in the timeline's order (or unselects them, when the first one was selected); the photos the range leaves
//   go back to how they were. Near the top or the bottom edge the photos run on under the finger.
// - Drawn up or down, the photos scroll as ever: while selecting, the timeline leaves sideways pans to the page
//   (touch-action: pan-y), so a sideways drag reaches us whole and an upright one is the browser's.
// All from pointer events (each finger its own pointer).

export const TAP_MS = 260;
const TAP_SLOP = 12;
// how far a finger goes before its way is told
const AXIS = 8;
const EDGE = 90;
const SPEED = 14;

export type TouchSelectOptions = {
  // the timeline's photos in order (the loaded months'), asked for again when one is not there
  order: () => TimelineAsset[];
  isSelected: (id: string) => boolean;
  select: (asset: TimelineAsset, on: boolean) => void;
  selecting: () => boolean;
  // what covers the top and the bottom of the timeline
  inset: () => { top: number; bottom: number };
  // a drag is over: the photos it changed
  done?: (ids: Set<string>) => void;
};

export const assetAt = (x: number, y: number) => {
  for (const element of document.elementsFromPoint(x, y)) {
    if (element instanceof HTMLElement && element.dataset.asset) {
      return element.dataset.asset;
    }
  }
};

// the ids from one to the other, both in, in order
export const rangeOf = (ids: readonly string[], from: string, to: string) => {
  const [a, b] = [ids.indexOf(from), ids.indexOf(to)];
  if (a === -1 || b === -1) {
    return [];
  }
  return ids.slice(Math.min(a, b), Math.max(a, b) + 1);
};

type Drag = {
  pointer: number;
  x0: number;
  y0: number;
  x: number;
  y: number;
  start: string;
  sideways?: boolean;
  mode: boolean;
  before: Set<string>;
  range: Set<string>;
  touched: Set<string>;
  assets: Map<string, TimelineAsset>;
  ids: string[];
  frame?: number;
};

export const touchSelect = (element: HTMLElement, options: TouchSelectOptions) => {
  let drag: Drag | undefined;
  // the fingers down, where each came down; two of them, a tap maybe
  const fingers = new Map<number, { x: number; y: number }>();
  let two: { at: number; points: { x: number; y: number }[]; moved: boolean } | undefined;
  // A timestamp of zero would also suppress ordinary clicks in the first 400 ms after navigation.
  let swallowClick = -Infinity;

  const refresh = (state: Drag) => {
    const order = options.order();
    state.assets = new Map(order.map((asset) => [asset.id, asset]));
    state.ids = order.map(({ id }) => id);
  };

  const apply = (state: Drag, to: string) => {
    if (!state.assets.has(to) || !state.assets.has(state.start)) {
      refresh(state);
    }
    const next = new Set(rangeOf(state.ids, state.start, to));
    if (next.size === 0) {
      return;
    }
    for (const id of state.range) {
      const asset = state.assets.get(id);
      if (!next.has(id) && asset) {
        options.select(asset, state.before.has(id));
      }
    }
    for (const id of next) {
      const asset = state.assets.get(id);
      if (state.range.has(id) || !asset) {
        continue;
      }
      options.select(asset, state.mode);
      state.touched.add(id);
    }
    state.range = next;
  };

  const run = () => {
    const state = drag;
    if (!state?.sideways) {
      return;
    }
    const box = element.getBoundingClientRect();
    const { top, bottom } = options.inset();
    const upper = box.top + top + EDGE;
    const lower = box.bottom - bottom - EDGE;
    let speed = 0;
    if (state.y < upper) {
      speed = -Math.min(1, (upper - state.y) / EDGE) * SPEED;
    } else if (state.y > lower) {
      speed = Math.min(1, (state.y - lower) / EDGE) * SPEED;
    }
    if (speed !== 0) {
      element.scrollTop += speed;
      const id = assetAt(state.x, state.y);
      if (id) {
        apply(state, id);
      }
    }
    state.frame = requestAnimationFrame(run);
  };

  const endDrag = () => {
    const state = drag;
    drag = undefined;
    if (!state) {
      return;
    }
    if (state.frame) {
      cancelAnimationFrame(state.frame);
    }
    if (state.sideways) {
      swallowClick = performance.now();
      options.done?.(state.touched);
    }
  };

  // two fingers down and up again, still and quick: the photo between them
  const twoTapped = (tap: { at: number; points: { x: number; y: number }[] }) => {
    // two fingers are no tap on a photo (opening it)
    swallowClick = performance.now();
    if (performance.now() - tap.at > TAP_MS || options.selecting()) {
      return;
    }
    const [a, b] = tap.points;
    const id = assetAt((a.x + b.x) / 2, (a.y + b.y) / 2) ?? assetAt(a.x, a.y) ?? assetAt(b.x, b.y);
    const asset = id ? options.order().find((candidate) => candidate.id === id) : undefined;
    if (asset) {
      options.select(asset, true);
      options.done?.(new Set([asset.id]));
    }
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType !== 'touch') {
      return;
    }
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.size === 2) {
      two = { at: performance.now(), points: [...fingers.values()], moved: false };
      endDrag();
      return;
    }
    if (fingers.size > 2) {
      two = undefined;
      return;
    }
    if (!event.isPrimary || !options.selecting()) {
      return;
    }
    const start = assetAt(event.clientX, event.clientY);
    if (!start) {
      return;
    }
    drag = {
      pointer: event.pointerId,
      x0: event.clientX,
      y0: event.clientY,
      x: event.clientX,
      y: event.clientY,
      start,
      mode: !options.isSelected(start),
      before: new Set(),
      range: new Set(),
      touched: new Set(),
      assets: new Map(),
      ids: [],
    };
  };

  const onPointerMove = (event: PointerEvent) => {
    const from = fingers.get(event.pointerId);
    if (two && from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > TAP_SLOP) {
      two.moved = true;
    }
    const state = drag;
    if (!state || event.pointerId !== state.pointer) {
      return;
    }
    state.x = event.clientX;
    state.y = event.clientY;
    if (state.sideways === undefined) {
      const [dx, dy] = [Math.abs(state.x - state.x0), Math.abs(state.y - state.y0)];
      if (Math.max(dx, dy) < AXIS) {
        return;
      }
      state.sideways = dx > dy;
      if (!state.sideways) {
        drag = undefined;
        return;
      }
      refresh(state);
      state.before = new Set(state.ids.filter((id) => options.isSelected(id)));
      state.frame = requestAnimationFrame(run);
    }
    const id = assetAt(state.x, state.y);
    if (id) {
      apply(state, id);
    }
  };

  const onPointerUp = (event: PointerEvent) => {
    fingers.delete(event.pointerId);
    if (event.pointerId === drag?.pointer) {
      endDrag();
    }
    const tap = two;
    if (fingers.size > 0 || !tap) {
      return;
    }
    two = undefined;
    if (event.type === 'pointerup' && !tap.moved) {
      twoTapped(tap);
    }
  };

  // a drag ending on a photo is no tap on it
  const onClick = (event: MouseEvent) => {
    if (performance.now() - swallowClick < 400) {
      event.stopPropagation();
      event.preventDefault();
    }
  };

  element.addEventListener('pointerdown', onPointerDown);
  element.addEventListener('pointermove', onPointerMove);
  element.addEventListener('pointerup', onPointerUp);
  element.addEventListener('pointercancel', onPointerUp);
  element.addEventListener('click', onClick, { capture: true });
  return () => {
    endDrag();
    element.removeEventListener('pointerdown', onPointerDown);
    element.removeEventListener('pointermove', onPointerMove);
    element.removeEventListener('pointerup', onPointerUp);
    element.removeEventListener('pointercancel', onPointerUp);
    element.removeEventListener('click', onClick, { capture: true });
  };
};
