import { curlPlace, ribbonEdge, type CurlBand } from './curl.ts';

const C = { x: 215, y: 340 };

describe('curlPlace', () => {
  // two years on the screen: 2025 above 2024; 2024 the oldest (the innermost ring)
  const y2025: CurlBand = { baseline: 200, cx: 215, R: 180 };
  const y2024: CurlBand = { baseline: 430, cx: 215, R: 164 };
  const tile = { s3: -100, o3: 57, size3: 55, s4: (Math.PI / 2) * 180, o4: 0, size4: 2.6 };

  it('starts as the photo in its band', () => {
    const p = curlPlace(tile, y2025, y2024, 0, C);
    expect(p.x + p.w / 2).toBeCloseTo(215 - 100);
    expect(p.y + p.h / 2).toBeCloseTo(200 - 57);
    expect(p.w).toBeCloseTo(55);
    expect(p.rot).toBeCloseTo(0);
  });

  it('ends as a dot on its ring, where its time of year is', () => {
    const p = curlPlace(tile, y2025, y2024, 1, C);
    // a quarter of the way round from the top: the right-hand side of the ring
    expect(p.x + p.w / 2).toBeCloseTo(C.x + 180);
    expect(p.y + p.h / 2).toBeCloseTo(C.y);
    expect(p.w).toBeCloseTo(2.6);
  });

  it('rolls every year round the same centre on the way', () => {
    const top = (band: CurlBand) =>
      curlPlace({ s3: 0, o3: 0, size3: 55, s4: 0, o4: 0, size4: 2.6 }, band, y2024, 0.5, C);
    const side = (band: CurlBand) =>
      curlPlace({ s3: 60, o3: 0, size3: 55, s4: 60, o4: 0, size4: 2.6 }, band, y2024, 0.5, C);
    // the centre of each band's arc, from its top and a point along it
    const centre = (band: CurlBand) => {
      const a = top(band);
      const b = side(band);
      const ax = a.x + a.w / 2;
      const ay = a.y + a.h / 2;
      const bx = b.x + b.w / 2;
      const by = b.y + b.h / 2;
      // the top's normal is vertical: the centre is straight below it, as far from it as from the side point
      return { x: ax, y: ay + ((bx - ax) ** 2 + (by - ay) ** 2) / (2 * (by - ay)) };
    };
    expect(centre(y2025).x).toBeCloseTo(centre(y2024).x);
    expect(centre(y2025).y).toBeCloseTo(centre(y2024).y, 0);
  });
});

describe('ribbonEdge', () => {
  // a year's band as a ribbon: 380 long, 160 tall as a band, 9 thick as a ring
  const band: CurlBand = { baseline: 200, cx: 215, R: 180 };
  const ref: CurlBand = { baseline: 430, cx: 215, R: 164 };
  const shape = { bandHeight: 160, thickness: 9, span: Math.PI - 0.13 };

  it('is the band lying flat at the year level: its edges above and below its middle line', () => {
    const top = ribbonEdge(band, ref, C, 0, shape)(-100, 0.25, 1);
    const bottom = ribbonEdge(band, ref, C, 0, shape)(-100, 0.25, -1);
    expect(top.x).toBeCloseTo(215 - 100);
    expect(top.y).toBeCloseTo(200 - (80 + 5));
    expect(bottom.y).toBeCloseTo(200 + (80 + 5));
  });

  it('is the ring at the ring level: its edges half its thickness either side of the radius', () => {
    const outer = ribbonEdge(band, ref, C, 1, shape)(-100, 0.5, 1);
    const inner = ribbonEdge(band, ref, C, 1, shape)(-100, 0.5, -1);
    // midsummer: the top of the ring (the band's upper edge rolls to the outside)
    expect(outer.x).toBeCloseTo(C.x);
    expect(C.y - outer.y).toBeCloseTo(180 + 5);
    expect(C.y - inner.y).toBeCloseTo(180 - 5);
  });
});
