// n5: year ↔ rings on the new photos page (the design's curl): the whole page
// rolls up like a sheet of paper. Every year's band bends round the same centre (below the oldest year), shrinking as
// it goes, and lands as its ring; a photo slides along its band to where its time of year is on the ring.

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// bend a straight band into a circle: its middle M, s along it, o off its middle line (up is positive), curvature k
// (0 straight; negative: the centre below, so the middle of the band is the top of the ring)
export const bend = (mx: number, my: number, s: number, o: number, k: number) => {
  const th = k * s;
  let bx: number;
  let by: number;
  if (Math.abs(k) < 1e-7) {
    bx = s;
    by = 0;
  } else if (Math.abs(th) < 1e-3) {
    bx = s - (k * k * s * s * s) / 6;
    by = -(k * s * s) / 2;
  } else {
    bx = Math.sin(th) / k;
    by = -(1 - Math.cos(th)) / k;
  }
  return { x: mx + bx - o * Math.sin(th), y: my + by - o * Math.cos(th), rot: -th };
};

// how curled (bends late, without bouncing) and how far shrunk (early: a camera pulling back) at t
export const curlK = (t: number) => t * t * (1.6 - 0.6 * t);
export const curlE = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : (1 - 12 ** -t) / (1 - 1 / 12));

// a year's band: its middle line on the screen at the year level, its middle across, and its ring's radius
export type CurlBand = { baseline: number; cx: number; R: number };
// a photo: along its band and off its middle line at the year level (3) and on its ring (4), and its size at both
export type CurlTile = { s3: number; o3: number; size3: number; s4: number; o4: number; size4: number };

// ref: the oldest year (the innermost ring): every other year stays outside it, so no radius goes below zero
// where a year's band is at t: its middle, its curvature, and how far it has shrunk
export const curlGeom = (band: CurlBand, ref: CurlBand, t: number, C: { x: number; y: number }) => {
  const e = curlE(t);
  const sep = lerp(ref.baseline - band.baseline, band.R - ref.R, e);
  const kappa = curlK(t);
  return {
    mx: lerp(ref.cx, C.x, e),
    my: lerp(ref.baseline, C.y - ref.R, e) - sep,
    k: kappa < 1e-7 ? 0 : -1 / (ref.R / kappa + sep),
    e,
  };
};

export const curlPlace = (tile: CurlTile, band: CurlBand, ref: CurlBand, t: number, C: { x: number; y: number }) => {
  const { mx, my, k, e } = curlGeom(band, ref, t, C);
  const p = bend(mx, my, lerp(tile.s3, tile.s4, e), lerp(tile.o3, tile.o4, e), k);
  const size = lerp(tile.size3, tile.size4, e);
  return { x: p.x - size / 2, y: p.y - size / 2, w: size, h: size, rot: p.rot };
};

// The band itself, as a ribbon (the design's drawRibbon): at the year level it lies behind the year's photos, a little
// taller than they are; rolled up it is the ring, as thick as the ring. A point on one of its edges (side 1: the
// upper edge, the outside of the ring), `flat` along the band at the year level, `tau` through the year on the ring.
export type RibbonShape = { bandHeight: number; thickness: number; span: number };
export const ribbonEdge = (
  band: CurlBand,
  ref: CurlBand,
  C: { x: number; y: number },
  t: number,
  shape: RibbonShape,
) => {
  const { mx, my, k, e } = curlGeom(band, ref, t, C);
  const h = lerp(shape.bandHeight / 2 + 5, shape.thickness / 2 + 0.5, e);
  const length = 2 * shape.span * band.R;
  return (flat: number, tau: number, side: 1 | -1) => bend(mx, my, lerp(flat, (tau - 0.5) * length, e), side * h, k);
};
