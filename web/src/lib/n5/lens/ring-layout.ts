import { NO_INSET, tauOf, type LensInset, type LensRing, type LensYear } from './year-layout.ts';

// n5: the ring level of the new photos page (the design's): a year a ring, the oldest
// innermost, going round clockwise from the bottom (midsummer at the top), with a gap at the bottom for its year.
// A ring is a run of columns through the year; each column as many dots as it has photos (logarithmically, up to the
// ring's lanes), in the photos' average colour.

// half the gap at the bottom, in radians
export const RING_GAP = 0.13;
const LANE = 3.2;
const DOT = 2.6;
const PITCH = 3.4;

// a dot: its ring, where it is, and (for the roll from the year) how far through the year and how many lanes out
export type RingDot = { ring: number; x: number; y: number; color: string; tau: number; lane: number };
export type RingLayout = ReturnType<typeof ringLayout>;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

// a dot's colour: the photos' average, its hue kept, deepened (most averages are greyish, and the rings would show no
// seasons) and kept off white and black (a dot must show on either theme)
export const vivid = (r: number, g: number, b: number) => {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  let h = 0;
  if (max !== min) {
    const d = max - min;
    h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
    h /= 6;
  }
  const l0 = (max + min) / 2;
  const s0 = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l0 - 1));
  const s = clamp(s0 * 1.6, 0, 1);
  const l = clamp(l0, 0.28, 0.68);
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hue = ((h % 1) + 1) % 1;
  const x = c * (1 - Math.abs(((hue * 6) % 2) - 1));
  const m = l - c / 2;
  const [r1, g1, b1] =
    hue < 1 / 6
      ? [c, x, 0]
      : hue < 2 / 6
        ? [x, c, 0]
        : hue < 3 / 6
          ? [0, c, x]
          : hue < 4 / 6
            ? [0, x, c]
            : hue < 5 / 6
              ? [x, 0, c]
              : [c, 0, x];
  return `rgb(${Math.round((r1 + m) * 255)},${Math.round((g1 + m) * 255)},${Math.round((b1 + m) * 255)})`;
};
const daysIn = (year: number) => (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 86_400_000;

// a year's ribbon: the colour of each month's photos (their average, toned down towards grey: a band behind the
// dots, not a paint chart; reds more than the rest, as the design does), null for a month without photos
// (red, green, blue, and how strong: the month's photos against the busiest month of the library, 0..1)
export type Rgb = readonly [number, number, number, number];
export const monthColors = ({ year, days }: LensRing, most = 0): (Rgb | null)[] => {
  const sums = Array.from({ length: 12 }, () => ({ count: 0, weight: 0, r: 0, g: 0, b: 0 }));
  for (let i = 0; i + 2 < days.length; i += 3) {
    const month = sums[new Date(Date.UTC(year, 0, 1 + days[i])).getUTCMonth()];
    month.count += days[i + 1];
    if (days[i + 2] < 0) {
      continue;
    }
    const weight = days[i + 1];
    month.weight += weight;
    month.r += ((days[i + 2] >> 16) & 255) * weight;
    month.g += ((days[i + 2] >> 8) & 255) * weight;
    month.b += (days[i + 2] & 255) * weight;
  }
  const busiest = most || Math.max(1, ...sums.map((month) => month.count));
  return sums.map(({ count, weight, r, g, b }) => {
    if (count === 0) {
      return null;
    }
    const [R, G, B] = weight > 0 ? [r / weight, g / weight, b / weight] : [128, 128, 128];
    const lum = 0.3 * R + 0.55 * G + 0.15 * B;
    const keep = R > G + 25 && R > B + 25 ? 0.22 : 0.48;
    // (the square root: a month a tenth as busy still reads as a third as strong, not as nothing)
    const strength = Math.min(1, Math.sqrt(count / busiest));
    return [lum + (R - lum) * keep, lum + (G - lum) * keep, lum + (B - lum) * keep, strength] as const;
  });
};

// (centred in what the inset leaves: under the floating title, over the tab bar)
export const ringLayout = (
  rings: LensRing[],
  width: number,
  height: number,
  inset: LensInset = NO_INSET,
  desktopSize?: number,
) => {
  const room = Math.max(0, height - inset.top - inset.bottom);
  const C = { x: width / 2, y: inset.top + room / 2 };
  const outer = Math.max(12, Math.min(width / 2 - 34, room / 2 - 40));
  const inner = desktopSize ? Math.min(outer * 0.55, 96) : 50;
  const count = rings.length;
  const pitch = desktopSize ? 18.5 * desktopSize : 15.5;
  const spacing = count > 1 ? Math.min(pitch, (outer - inner) / (count - 1)) : pitch;
  const R = rings.map((_, b) => outer - (count - 1 - b) * spacing);
  const lanes = clamp(Math.floor((spacing - 1.5) / LANE), 1, 4);
  const span = Math.PI - RING_GAP;

  // each ring's columns: how many photos, and their colour
  const columns = rings.map(({ year, days }, b) => {
    const n = Math.max(12, Math.floor((2 * span * R[b]) / PITCH));
    const bins = Array.from({ length: n }, () => ({ count: 0, weight: 0, r: 0, g: 0, b: 0 }));
    const length = daysIn(year);
    for (let i = 0; i + 2 < days.length; i += 3) {
      const bin = bins[Math.min(n - 1, Math.floor(((days[i] + 0.5) / length) * n))];
      bin.count += days[i + 1];
      const rgb = days[i + 2];
      if (rgb < 0) continue;
      bin.weight += days[i + 1];
      bin.r += ((rgb >> 16) & 255) * days[i + 1];
      bin.g += ((rgb >> 8) & 255) * days[i + 1];
      bin.b += (rgb & 255) * days[i + 1];
    }
    return bins;
  });
  const most = Math.max(1, ...columns.flat().map((bin) => bin.count));
  // the busiest month of them all (the ribbons' strength is against it)
  let busiestMonth = 1;
  for (const { year, days } of rings) {
    const months = Array.from({ length: 12 }, () => 0);
    for (let i = 0; i + 2 < days.length; i += 3) {
      months[new Date(Date.UTC(year, 0, 1 + days[i])).getUTCMonth()] += days[i + 1];
    }
    busiestMonth = Math.max(busiestMonth, ...months);
  }

  const layout = {
    C,
    R,
    spacing,
    lanes,
    laneStep: LANE,
    dot: DOT,
    span,
    // the ribbon of each ring: nearly as thick as the rings are apart, coloured month by month
    thickness: desktopSize ? Math.max(1, spacing - 1.5) : Math.min(lanes * LANE + 2, spacing - 0.8),
    // a photo on a ring: as big as its ribbon lets it be (the design's dots are its photos shrunk: so are these)
    photo: desktopSize
      ? Math.max(0.75, Math.min(spacing * 0.75, 13.7 * desktopSize))
      : clamp(Math.min(lanes * LANE + 2, spacing - 0.8) - 1.5, 3, 9),
    ribbons: rings.map((ring) => monthColors(ring, busiestMonth)),
    years: rings.map((ring) => ring.year),
    dots: [] as RingDot[],
  };
  const floors = columns.map((bins) => {
    const counts = bins
      .map((bin) => bin.count)
      .filter((count) => count > 0)
      .sort((p, q) => p - q);
    // (and well above an ordinary day: where most days have a photo or two, two is not «busy»)
    return counts.length > 12 ? Math.max(counts[Math.floor(counts.length * 0.8)], counts.at(-1)! * 0.15) : 0;
  });
  for (const [b, bins] of columns.entries()) {
    for (const [c, bin] of bins.entries()) {
      // dots for a ring's busiest stretches only (its top fifth): the ribbon says how many photos a month has, and a
      // dot for every day with a photo is a ring of nothing but dots in a library of every day
      if (bin.count === 0 || bin.count <= floors[b]) {
        continue;
      }
      const filled = Math.max(1, Math.ceil((lanes * Math.log1p(bin.count)) / Math.log1p(most)));
      const color =
        bin.weight > 0 ? vivid(bin.r / bin.weight, bin.g / bin.weight, bin.b / bin.weight) : vivid(128, 128, 128);
      for (let j = 0; j < filled; j++) {
        const tau = (c + 0.5) / bins.length;
        const lane = j - (lanes - 1) / 2;
        const point = ringPoint(layout, b, tau, lane);
        layout.dots.push({ ring: b, x: point.x, y: point.y, color, tau, lane });
      }
    }
  }
  return layout;
};

// a point on ring b, `tau` through its year, `lane` lanes out from its middle
export const ringPoint = (
  layout: { C: { x: number; y: number }; R: number[]; span: number },
  b: number,
  tau: number,
  lane = 0,
) => {
  const th = (tau - 0.5) * 2 * layout.span;
  const r = layout.R[b] + lane * LANE;
  return { x: layout.C.x + r * Math.sin(th), y: layout.C.y - r * Math.cos(th), th };
};

// the ring under a point, if any
export const ringAt = (layout: RingLayout, x: number, y: number) => {
  const r = Math.hypot(x - layout.C.x, y - layout.C.y);
  let best: number | undefined;
  for (const [b, R] of layout.R.entries()) {
    if (
      Math.abs(r - R) <= Math.max(6, layout.spacing / 2) &&
      (best === undefined || Math.abs(r - R) < Math.abs(r - layout.R[best]))
    ) {
      best = b;
    }
  }
  return best;
};

// a photo on a ring and the space after it, against its size (a hairline between two photos)
const PITCH_OF = 1.12;

// The photos on the rings: each ring a run of places, as many as it has room for, each a stretch of its year; in
// every stretch with photos, a photo of it, so that a ring is covered wherever its year has photos and its ribbon
// shows where it has none. The year's own photos first (the ones its band shows at the year level, shrunk: the
// same photos the roll from the year carries, so they simply stay when it ends), each in the place of its time or
// the nearest free one; then its further photos, each in the place of its time if that is free (the design's
// 「收在代表照片后面」: at the year level hidden behind the slot that stands for them, rolling into the rings they
// come out from behind it).
// (angle: how the ring runs there; a photo lies along its ring, as the roll leaves it. slot: the year's slot it is,
// or the one it hides behind. more: a further photo, drawn from its thumbhash: a ring holds hundreds)
export type RingPhoto = {
  id: string;
  thumbhash: string | null;
  ring: number;
  tau: number;
  x: number;
  y: number;
  angle: number;
  slot: number;
  more: boolean;
  arcWidth?: number;
};
export const ringPlaces = (layout: { R: number[]; span: number; photo: number }, ring: number) =>
  Math.max(1, Math.floor((2 * layout.span * layout.R[ring]) / (layout.photo * PITCH_OF)));
export const ringPhotos = (
  layout: { C: { x: number; y: number }; R: number[]; span: number; years: number[]; photo: number },
  years: LensYear[],
): RingPhoto[] => {
  const reps: RingPhoto[] = [];
  const further: RingPhoto[] = [];
  for (const { year, reps: slots, more = [] } of years) {
    const ring = layout.years.indexOf(year);
    if (ring === -1) {
      continue;
    }
    const n = ringPlaces(layout, ring);
    const places = Array.from<{ id: string; thumbhash: string | null; slot: number; more: boolean } | undefined>({
      length: n,
    });
    const placeOf = (tau: number) => clamp(Math.floor(tau * n), 0, n - 1);
    for (const [slot, { id, thumbhash, from, to }] of slots.entries()) {
      // its place, or the nearest free one (a busy stretch can have two slots)
      const want = placeOf((tauOf(from) + tauOf(to)) / 2);
      for (let d = 0; d < n; d++) {
        const free = [want + d, want - d].find((place) => place >= 0 && place < n && places[place] === undefined);
        if (free !== undefined) {
          places[free] = { id, thumbhash, slot, more: false };
          break;
        }
      }
    }
    const starts = slots.map((rep) => tauOf(rep.from));
    for (const { id, thumbhash, at } of more) {
      const tau = tauOf(at);
      const place = placeOf(tau);
      if (places[place] !== undefined) {
        continue;
      }
      // the slot standing for it: the last one whose run starts at it or before
      let slot = 0;
      for (const [q, start] of starts.entries()) {
        if (start <= tau) {
          slot = q;
        }
      }
      places[place] = { id, thumbhash, slot, more: true };
    }
    for (const [place, photo] of places.entries()) {
      if (!photo) {
        continue;
      }
      const tau = (place + 0.5) / n;
      const { x, y, th } = ringPoint(layout, ring, tau);
      (photo.more ? further : reps).push({ ...photo, ring, tau, x, y, angle: th });
    }
  }
  // the further ones under the year's own (drawn first: the roll has them come out from behind the slots); the year's
  // own in its slots' order
  return [...further, ...reps.sort((p, q) => p.ring - q.ring || p.slot - q.slot)];
};
