import type { CurlBand } from './curl.ts';
import { swarmPoint } from './ribbon.ts';

// the photos a year's slot stands for: at the year level they sit behind its photo, at the rings each is a dot
describe('swarmPoint', () => {
  const C = { x: 215, y: 340 };
  const band: CurlBand = { baseline: 200, cx: 215, R: 180 };
  const ref: CurlBand = { baseline: 430, cx: 215, R: 164 };
  // behind the slot 100 left of the band's middle, one row up (57); on the ring at midsummer, a lane out (3.2)
  const dot = { s3: -100, o3: 57, s4: 0, o4: 3.2, color: 'rgb(1,2,3)' };

  it('starts where its slot is, as big as the slot', () => {
    expect(swarmPoint(band, dot, ref, C, 0, { slot: 52, dot: 2.6 })).toEqual({
      x: 215 - 100,
      y: 200 - 57,
      size: 52,
    });
  });

  it('ends as its dot on its ring', () => {
    const p = swarmPoint(band, dot, ref, C, 1, { slot: 52, dot: 2.6 });
    expect(p.x).toBeCloseTo(C.x);
    expect(p.y).toBeCloseTo(C.y - 180 - 3.2);
    expect(p.size).toBeCloseTo(2.6);
  });
});
