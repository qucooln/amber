import { RING_GAP, monthColors, ringAt, ringLayout, ringPhotos, ringPlaces, ringPoint, vivid } from './ring-layout.ts';
import type { LensMore, LensRep } from './year-layout.ts';

const W = 430;
const H = 680;
const red = (200 << 16) | (80 << 8) | 40;
// rings for these years, each with photos on one day (day of year, count)
const rings = (years: number[]) => years.map((year) => ({ year, days: [181, 10, red] }));

describe('ringLayout', () => {
  it('fits every year inside the screen, the oldest innermost, room left in the middle', () => {
    const layout = ringLayout(
      rings([2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]),
      W,
      H,
    );
    expect(layout.R.at(-1)!).toBeLessThanOrEqual(Math.min(W, H) / 2 - 30);
    expect(layout.R[0]).toBeGreaterThanOrEqual(48);
    expect(layout.R[1]).toBeGreaterThan(layout.R[0]);
    // sixteen rings: two lanes of dots each
    expect(layout.lanes).toBe(2);
  });

  it('gives a few years more room: four lanes, 15.5px apart', () => {
    const layout = ringLayout(rings([2024, 2025, 2026]), W, H);
    expect(layout.lanes).toBe(4);
    expect(layout.R[2] - layout.R[1]).toBeCloseTo(15.5);
  });

  it('goes round clockwise from the bottom: midsummer at the top', () => {
    const layout = ringLayout(rings([2025]), W, H);
    const top = ringPoint(layout, 0, 0.5);
    expect(top.x).toBeCloseTo(layout.C.x);
    expect(top.y).toBeCloseTo(layout.C.y - layout.R[0]);
    // spring on the left
    expect(ringPoint(layout, 0, 0.25).x).toBeLessThan(layout.C.x);
    // the gap for the year at the bottom
    const start = ringPoint(layout, 0, 0);
    expect(Math.atan2(start.x - layout.C.x, layout.C.y - start.y)).toBeCloseTo(-(Math.PI - RING_GAP));
  });

  it('puts a dot where the photos are, in their colour, more of them for more photos', () => {
    const few = ringLayout([{ year: 2025, days: [181, 1, red, 10, 1000, red] }], W, H);
    const dots = few.dots.filter((dot) => dot.ring === 0);
    const summer = dots.filter((dot) => dot.y < few.C.y - few.R[0] + 10);
    const winter = dots.filter((dot) => dot.x < few.C.x && dot.y > few.C.y);
    expect(summer.length).toBeGreaterThan(0);
    expect(winter.length).toBeGreaterThan(summer.length);
    expect(summer[0].color).toBe(vivid(200, 80, 40));
    // each dot says when in the year it is and which lane it is on (the roll from the year needs both)
    expect(summer[0].tau).toBeCloseTo(0.5, 1);
    expect(ringPoint(few, 0, summer[0].tau, summer[0].lane)).toMatchObject({ x: summer[0].x, y: summer[0].y });
  });
});

describe('ringAt', () => {
  const layout = ringLayout(rings([2024, 2025, 2026]), W, H);

  it('finds the ring under a tap', () => {
    const point = ringPoint(layout, 1, 0.5);
    expect(ringAt(layout, point.x, point.y + 2)).toBe(1);
  });

  it('finds none in the middle or far outside', () => {
    expect(ringAt(layout, layout.C.x, layout.C.y)).toBeUndefined();
    expect(ringAt(layout, 0, 0)).toBeUndefined();
  });
});

describe('vivid', () => {
  const hsl = (css: string) => {
    const [r, g, b] = css.match(/\d+/g)!.map((v) => Number(v) / 255);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
    return { l, s, max: [r, g, b].indexOf(max) };
  };

  it('keeps the hue and deepens a greyish colour, so the seasons show', () => {
    const before = hsl('rgb(140,150,120)');
    const after = hsl(vivid(140, 150, 120));
    expect(after.max).toBe(before.max);
    expect(after.s).toBeGreaterThan(before.s * 1.4);
  });

  it('keeps a dot off white and off black (it would vanish on one theme or the other)', () => {
    expect(hsl(vivid(250, 250, 250)).l).toBeLessThanOrEqual(0.69);
    expect(hsl(vivid(5, 5, 5)).l).toBeGreaterThanOrEqual(0.27);
  });
});

describe('monthColors', () => {
  it('gives each month the colour of its photos, toned down, and none to a month without photos', () => {
    // 1 July (day 181 of 2025) with reddish photos, 15 January with blue ones
    const colors = monthColors({ year: 2025, days: [14, 4, 0x20_40_c0, 181, 10, 0xc8_50_28] });
    expect(colors).toHaveLength(12);
    expect(colors[1]).toBeNull();
    const july = colors[6]!;
    // still red before green and blue, but nearer grey than the photos were
    expect(july[0]).toBeGreaterThan(july[1]);
    expect(july[0] - july[2]).toBeLessThan(0xc8 - 0x28);
    expect(colors[0]![2]).toBeGreaterThan(colors[0]![0]);
  });
});

describe('the ribbons of the rings', () => {
  it('are as thick as the rings are apart, nearly: a year reads as a band, not a line of dots', () => {
    const many = ringLayout(rings([2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022]), W, H);
    expect(many.thickness).toBeGreaterThan(many.spacing * 0.7);
    expect(many.thickness).toBeLessThan(many.spacing);
    expect(many.ribbons).toHaveLength(12);
  });
});

describe('a library of every day', () => {
  // a photo a day all year, and a week in July with eighty a day
  const days: number[] = [];
  for (let d = 0; d < 365; d++) {
    days.push(d, d >= 190 && d < 197 ? 80 : 1, red);
  }
  const layout = ringLayout([{ year: 2025, days }], W, H);

  it('keeps its dots for the busiest days: the ribbon says the rest', () => {
    const top = layout.dots.filter((dot) => dot.tau > 0.5 && dot.tau < 0.56);
    const elsewhere = layout.dots.filter((dot) => dot.tau < 0.4);
    expect(top.length).toBeGreaterThan(0);
    expect(elsewhere).toHaveLength(0);
  });

  it('makes the ribbon stronger in the months with more photos', () => {
    const january = layout.ribbons[0][0];
    const july = layout.ribbons[0][6];
    expect(july![3]).toBeGreaterThan(january![3]);
    expect(july![3]).toBeLessThanOrEqual(1);
    expect(january![3]).toBeGreaterThan(0);
  });
});

describe('the photos on the rings', () => {
  const layout = ringLayout(rings([2024, 2025]), W, H);
  const rep = (id: string, month: string) => ({
    id,
    thumbhash: null,
    from: `2025-${month}-01T00:00:00.000`,
    to: `2025-${month}-01T00:00:00.000`,
  });

  it("are each year's own photos, shrunk, where their time of the year is on its ring", () => {
    const photos = ringPhotos(layout, [{ year: 2025, count: 2, reps: [rep('jan', '01'), rep('jul', '07')] }]);
    expect(photos.map((photo) => photo.id)).toEqual(['jan', 'jul']);
    // 1 July: just short of the top of the 2025 ring (the outer one of the two), in the place of its time
    expect(Math.abs(photos[1].tau - 0.4959)).toBeLessThan(1 / ringPlaces(layout, 1));
    expect(photos[1].ring).toBe(1);
    const at = ringPoint(layout, 1, photos[1].tau);
    // (lying along the ring: turned as the ring runs there)
    expect(photos[1]).toMatchObject({ x: at.x, y: at.y, angle: at.th });
    expect(Math.abs(photos[1].x - layout.C.x)).toBeLessThan(6);
    expect(photos[1].y).toBeLessThan(layout.C.y - layout.R[1] + 1);
  });

  it('are big enough to be seen as photos, and fit their ribbon', () => {
    expect(layout.photo).toBeGreaterThanOrEqual(3);
    expect(layout.photo).toBeLessThan(layout.thickness);
    const many = ringLayout(
      rings([2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]),
      W,
      H,
    );
    expect(many.photo).toBeGreaterThan(5);
  });

  it('leaves out a year that has no ring', () => {
    expect(ringPhotos(layout, [{ year: 1999, count: 1, reps: [rep('old', '01')] }])).toEqual([]);
  });
});

describe('the further photos on the rings', () => {
  const layout = ringLayout(rings([2023, 2024]), W, H);
  const n = ringPlaces(layout, 1);
  const at = (month: number, day: number, hour = 12) =>
    `2024-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00`;
  // a slot a month from March to October (each standing for the month), and a further photo every day of those
  // months but the 15th; none in the winter
  const reps: LensRep[] = Array.from({ length: 8 }, (_, i) => ({
    id: `rep${i + 3}`,
    thumbhash: null,
    from: `${at(i + 3, 1, 0)}:00.000`,
    to: `${at(i + 3, 28, 23)}:00.000`,
  }));
  const more: LensMore[] = [];
  for (let month = 3; month <= 10; month++) {
    for (let day = 1; day <= new Date(Date.UTC(2024, month, 0)).getUTCDate(); day++) {
      if (day !== 15) {
        more.push({ id: `d${month}-${day}`, thumbhash: null, at: at(month, day) });
      }
    }
  }
  const photos = ringPhotos(layout, [{ year: 2024, count: 300, reps, more }]);

  it('cover the ring wherever the year has photos: a place each, side by side', () => {
    const places = photos.map((photo) => Math.round(photo.tau * n - 0.5)).toSorted((p, q) => p - q);
    expect(new Set(places).size).toBe(places.length);
    for (const photo of photos) {
      expect(photo.tau * n - 0.5).toBeCloseTo(Math.round(photo.tau * n - 0.5), 6);
    }
    // March to October, every place
    const placeOf = (month: number, day: number) =>
      Math.floor(((Date.UTC(2024, month - 1, day) - Date.UTC(2024, 0, 1)) / (366 * 86_400_000)) * n);
    const [first, last] = [placeOf(3, 1) + 1, placeOf(10, 31) - 1];
    for (let place = first; place <= last; place++) {
      expect(places).toContain(place);
    }
  });

  it('leave the ring bare where the year has no photos (its ribbon shows there)', () => {
    expect(photos.some((photo) => photo.tau < 59 / 366 || photo.tau > 305 / 366)).toBe(false);
  });

  it("keep the year's own photos, drawn over the further ones", () => {
    const own = photos.filter((photo) => !photo.more);
    expect(own.map((photo) => photo.id)).toEqual(reps.map((rep) => rep.id));
    expect(photos.findIndex((photo) => !photo.more)).toBe(photos.length - own.length);
  });

  it('come out from behind the slot that stands for them', () => {
    const further = photos.filter((candidate) => candidate.more);
    expect(further.length).toBeGreaterThan(20);
    for (const photo of further) {
      expect(photo.slot).toBe(Number(photo.id.slice(1).split('-', 1)[0]) - 3);
    }
  });

  it('are none when the year has none', () => {
    expect(ringPhotos(layout, [{ year: 2024, count: 8, reps }]).every((photo) => !photo.more)).toBe(true);
  });
});
