import { averageColor } from './color.ts';
import { drawRingTile, type RingTile } from './ring-cache.ts';
import { ringPlaces, ringPoint, type RingLayout, type RingPhoto } from './ring-layout.ts';
import { tauOf, type LensYear } from './year-layout.ts';

export type Frame = RingPhoto & { left: number; right: number; time: number; color: string; month: number };
export type Film = { frames: Frame[][]; ticks: { month: number; middle: number; length: number }[][] };
export const wrap = (u: number) => u - Math.floor(u);

// Keep every year-view representative. Fill the remaining screen-sized slots from
// the existing overview, in date order. Never request the rest of the library.
export function makeFilm(layout: RingLayout, years: LensYear[], calendar: boolean): Film {
  const frames = layout.R.map((radius, ring) => {
    const year = years.find((y) => y.year === layout.years[ring]);
    if (!year || year.reps.length === 0 || radius <= 0) return [];
    const times = year.reps.map((p) => tauOf(p.from));
    const ids = new Set(year.reps.map((p) => p.id));
    const extras = (year.more ?? []).filter(({ id }) => !ids.has(id));
    const take = Math.min(extras.length, Math.max(0, ringPlaces(layout, ring) - year.reps.length));
    const rows = year.reps.map((p, slot) => ({
      id: p.id,
      thumbhash: p.thumbhash,
      slot,
      more: false,
      time: (times[slot] + tauOf(p.to)) / 2,
      month: Number(p.from.slice(5, 7)) - 1,
    }));
    for (let i = 0; i < take; i++) {
      const p = extras[Math.floor(((i + 0.5) * extras.length) / take)];
      const time = tauOf(p.at);
      const slot = Math.max(
        0,
        times.findLastIndex((t) => t <= time),
      );
      rows.push({ id: p.id, thumbhash: p.thumbhash, slot, more: true, time, month: Number(p.at.slice(5, 7)) - 1 });
    }
    rows.sort((a, b) => a.time - b.time);
    // A burst spreads across its month. Missing months share space with
    // their neighbours, contiguous months meet exactly at the month line.
    const totals = Array.from({ length: 12 }, () => 0);
    for (const row of rows) totals[row.month]++;
    const seen = totals.map(() => 0);
    const centers = rows.map(({ month }) => (month + (seen[month]++ + 0.5) / totals[month]) / 12);
    const boundary = (i: number) => {
      if (!calendar || i === 0 || i === rows.length) return i / rows.length;
      return rows[i - 1].month + 1 === rows[i].month ? rows[i].month / 12 : (centers[i - 1] + centers[i]) / 2;
    };
    return rows.map((p, i) => {
      const left = boundary(i),
        right = boundary(i + 1),
        tau = (left + right) / 2;
      const { x, y, th } = ringPoint(layout, ring, tau);
      return { ...p, ring, left, right, tau, x, y, angle: th, color: averageColor(p.thumbhash) ?? 'rgb(128,128,128)' };
    });
  });
  const ticks = frames.map((rows) =>
    Array.from({ length: 12 }, (_, month) => {
      const a = calendar ? month / 12 : rows.find((p) => p.month === month)?.left;
      const b = calendar ? (month + 1) / 12 : rows.findLast((p) => p.month === month)?.right;
      if (a === undefined || b === undefined) return;
      return { month, middle: (a + b) / 2, length: b - a };
    }).filter((v) => v !== undefined),
  );
  return { frames, ticks };
}
export function frameAt(frames: Frame[], u: number) {
  if (frames.length === 0) return;
  let lo = 0,
    hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (u < frames[mid].right) hi = mid;
    else lo = mid + 1;
  }
  return frames[lo];
}
export function parts(frame: Frame, phase: number, draw: (tau: number, length: number) => void) {
  const start = wrap(frame.left + phase),
    end = start + frame.right - frame.left;
  const cut = Math.min(end, 1);
  draw((start + cut) / 2, cut - start);
  if (end > 1.000001) draw((end - 1) / 2, end - 1);
}

type ImageTile = HTMLImageElement | RingTile | undefined;
// Tangent rectangles for the densely sampled rings. Sparse years use true arc
// clips so that even one photograph can fill the band without leaking outside.
export const paintFrame = (
  ctx: CanvasRenderingContext2D,
  base: DOMMatrix,
  img: ImageTile,
  color: string,
  x: number,
  y: number,
  angle: number,
  radius: number,
  w: number,
  h: number,
) => {
  if (w <= 0 || radius <= 0) return;
  const a = Math.cos(angle),
    b = Math.sin(angle);
  ctx.setTransform(base.a * a, base.d * b, -base.a * b, base.d * a, base.a * x + base.e, base.d * y + base.f);
  const half = Math.min(Math.PI, w / (radius * 2)),
    arc = half > 0.068;
  const top = -h / 2;
  let height = h,
    width = w;
  if (arc) {
    const out = radius + h / 2,
      inside = Math.max(0, radius - h / 2);
    width = half > Math.PI / 2 ? out * 2 : out * 2 * Math.sin(half);
    height = half > Math.PI / 2 ? out * 2 : out - inside * Math.cos(half);
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, radius, out, -Math.PI / 2 - half, -Math.PI / 2 + half);
    ctx.arc(0, radius, inside, -Math.PI / 2 + half, -Math.PI / 2 - half, true);
    ctx.closePath();
    ctx.clip();
  }
  if (img) {
    const sx = img.width,
      sy = img.height;
    const scale = Math.max(width / sx, height / sy),
      sw = width / scale,
      sh = height / scale;
    drawRingTile(ctx, img, (sx - sw) / 2, (sy - sh) / 2, sw, sh, -width / 2, top, width, height);
  } else {
    ctx.fillStyle = color;
    ctx.fillRect(-width / 2, top, width, height);
  }
  if (arc) ctx.restore();
};
