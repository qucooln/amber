import type { Rect } from './geometry.ts';

// n5: how a photo moves from its place at one level to its place at another (the design's placeRaw).
// A photo seen at both ends goes straight there. A photo seen at only one end does not fly across the screen: it
// grows or shrinks around the fingers with the rest of its layout (the other level's layout scaled to this one), and
// fades in or out on the way.

export type Placed = Rect & { op: number };
// the point the change zooms around, and how big a photo is at the level left against the level to come
export type Zoom = { x: number; y: number; k: number };

export const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth01 = (x: number) => {
  const u = clamp(x, 1);
  return u * u * (3 - 2 * u);
};

// 1 on the screen or within 40px of it, falling to 0 over the next 160px
export const visibleFraction = (r: Rect, width: number, height: number) => {
  const margin = 40;
  const dx = Math.max(0, -margin - (r.x + r.w), r.x - (width + margin));
  const dy = Math.max(0, -margin - (r.y + r.h), r.y - (height + margin));
  return clamp(1 - Math.max(dx, dy) / 160, 1);
};

export const placeMorph = (a: Rect, b: Rect, t: number, zoom: Zoom, width: number, height: number): Placed => {
  const wa = visibleFraction(a, width, height);
  const wb = visibleFraction(b, width, height);
  if (wa > 0.999 && wb > 0.999) {
    return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t), op: 1 };
  }
  const { x: ox, y: oy, k } = zoom;
  // from: where it is at A if seen there, else B's layout at A's scale; to: the same the other way round
  const sx = lerp(ox + (b.x - ox) * k, a.x, wa);
  const sy = lerp(oy + (b.y - oy) * k, a.y, wa);
  const sw = lerp(b.w * k, a.w, wa);
  const sh = lerp(b.h * k, a.h, wa);
  const ex = lerp(ox + (a.x - ox) / k, b.x, wb);
  const ey = lerp(oy + (a.y - oy) / k, b.y, wb);
  const ew = lerp(a.w / k, b.w, wb);
  const eh = lerp(a.h / k, b.h, wb);
  // a photo leaving is gone a little past half way, one arriving comes in over the second half: they do not pile up
  // half seen over the photos that move (and a photo not quite seen at an end is transparent there)
  const leaving = wa > 0.999 ? 1 - smooth01(t / 0.55) : 0;
  const arriving = wb > 0.999 ? smooth01((t - 0.35) / 0.65) : 0;
  return {
    x: lerp(sx, ex, t),
    y: lerp(sy, ey, t),
    w: lerp(sw, ew, t),
    h: lerp(sh, eh, t),
    op: clamp(Math.max(leaving, arriving), 1),
  };
};

// where the level to come is scrolled to so that the photo under the fingers lands with its top at `top` on the screen,
// unless the page cannot scroll that far (the top or the end of the timeline). The grid never moves sideways.
// absoluteTop: the photo's top in that level's whole timeline; total: that timeline's height.
export const scrollFor = ({
  absoluteTop,
  total,
  height,
  top,
}: {
  absoluteTop: number;
  total: number;
  height: number;
  top: number;
}) => clamp(absoluteTop - top, Math.max(0, total - height));
