import { bend, curlGeom, ribbonEdge, type CurlBand, type RibbonShape } from './curl.ts';
import type { Rgb } from './ring-layout.ts';

// n5: the ribbons of the new photos page (the design's drawRibbon): each year a band coloured month by month, behind
// its photos. The rings are these bands rolled up, and the roll between the year and the rings bends them on the
// way: they give the rings their body (without them a year was a line of dots, and the roll had nothing to roll).

// a year's ribbon: its band, where each month starts along it at the year level (13 values, from the band's middle),
// and each month's colour
export type Ribbon = { band: CurlBand; xs: number[]; colors: (Rgb | null)[] };

const STEPS = 6;

export const paintRibbons = (
  ctx: CanvasRenderingContext2D,
  ribbons: Ribbon[],
  ref: CurlBand,
  C: { x: number; y: number },
  // 0: flat (the year level), 1: rolled (the rings)
  t: number,
  shape: RibbonShape,
  { alpha, dark }: { alpha: number; dark: boolean },
) => {
  if (alpha <= 0) {
    return;
  }
  const none = dark ? '255,255,255' : '0,0,0';
  for (const { band, xs, colors } of ribbons) {
    const edge = ribbonEdge(band, ref, C, t, shape);
    for (let m = 0; m < 12; m++) {
      const color = colors[m];
      ctx.fillStyle = color
        ? // (stronger the more photos the month has)
          `rgba(${Math.trunc(color[0])},${Math.trunc(color[1])},${Math.trunc(color[2])},${((dark ? 0.16 : 0.2) + (dark ? 0.38 : 0.4) * color[3]) * alpha})`
        : `rgba(${none},${(dark ? 0.035 : 0.04) * alpha})`;
      ctx.beginPath();
      for (const side of [1, -1] as const) {
        for (let j = 0; j <= STEPS; j++) {
          const f = side === 1 ? j / STEPS : 1 - j / STEPS;
          const p = edge(xs[m] + (xs[m + 1] - xs[m]) * f, (m + f) / 12, side);
          if (side === 1 && j === 0) {
            ctx.moveTo(p.x, p.y);
          } else {
            ctx.lineTo(p.x, p.y);
          }
        }
      }
      ctx.closePath();
      ctx.fill();
    }
  }
};

// the ribbons as they lie in the rings (nothing of the year level is needed for those)
export const ringRibbons = (R: number[], colors: (Rgb | null)[][]): Ribbon[] =>
  R.map((radius, b) => ({
    band: { baseline: 0, cx: 0, R: radius },
    xs: Array.from({ length: 13 }, () => 0),
    colors: colors[b],
  }));

// The rest of a year's photos (the design: the ones «收在代表照片后面»). At the year level they sit unseen behind the
// photo that stands for them; rolling into the rings they come out from behind it and travel to their own place on
// the ring, each ending as its dot. s3, o3: its slot, along the band and off its middle line; s4, o4: its dot, along
// the ring and off its middle.
export type SwarmDot = {
  arcWidth?: number;
  radius?: number;
  s3: number;
  o3: number;
  s4: number;
  o4: number;
  color: string;
  id?: string;
  thumbhash?: string | null;
};
export type Swarm = { band: CurlBand; dots: SwarmDot[] };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const swarmPoint = (
  band: CurlBand,
  dot: SwarmDot,
  ref: CurlBand,
  C: { x: number; y: number },
  t: number,
  sizes: { slot: number; dot: number },
) => {
  const { mx, my, k, e } = curlGeom(band, ref, t, C);
  const p = bend(mx, my, lerp(dot.s3, dot.s4, e), lerp(dot.o3, dot.o4, e), k);
  return { x: p.x, y: p.y, size: lerp(sizes.slot, sizes.dot, e) };
};

export const paintSwarms = (
  ctx: CanvasRenderingContext2D,
  swarms: Swarm[],
  ref: CurlBand,
  C: { x: number; y: number },
  t: number,
  sizes: { slot: number; dot: number },
  alpha: number,
  // how a dot is drawn (its photo, when it has one); else a square of its colour
  paint?: (dot: SwarmDot, x: number, y: number, size: number, angle: number) => void,
  // the canvas: dots outside it are not drawn (a year rolls with all its photos, most of them off the screen: drawn
  // all the same, every frame, they held the picture up on a large library)
  view?: { width: number; height: number },
) => {
  if (alpha <= 0) {
    return;
  }
  ctx.globalAlpha = alpha;
  for (const { band, dots } of swarms) {
    // (the band's geometry once, not once a dot)
    const { mx, my, k, e } = curlGeom(band, ref, t, C);
    const size = lerp(sizes.slot, sizes.dot, e);
    for (const dot of dots) {
      const p = bend(mx, my, lerp(dot.s3, dot.s4, e), lerp(dot.o3, dot.o4, e), k);
      // (turned, a square reaches out to half its diagonal)
      const reach = Math.max(size, dot.arcWidth ?? 0) * 0.71;
      if (view && (p.x + reach < 0 || p.y + reach < 0 || p.x - reach > view.width || p.y - reach > view.height)) {
        continue;
      }
      if (paint) {
        paint(dot, p.x, p.y, size, p.rot);
      } else {
        ctx.fillStyle = dot.color;
        ctx.fillRect(p.x - size / 2, p.y - size / 2, size, size);
      }
    }
  }
  ctx.globalAlpha = 1;
};
