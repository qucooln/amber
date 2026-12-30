// n5: the theme color as three numbers (0–255), the eight presets of the design and the math the settings page needs
export type Rgb = [number, number, number];

export const DEFAULT_ACCENT: Rgb = [212, 150, 63];

export const ACCENT_PRESETS: { key: string; rgb: Rgb }[] = [
  { key: 'amber-dim', rgb: [212, 150, 63] },
  { key: 'amber', rgb: [255, 176, 32] },
  { key: 'amber-soft', rgb: [232, 163, 60] },
  { key: 'amber-bronze', rgb: [185, 138, 78] },
  { key: 'teal', rgb: [46, 196, 182] },
  { key: 'blue', rgb: [61, 139, 255] },
  { key: 'lime', rgb: [197, 240, 60] },
  { key: 'indigo', rgb: [122, 120, 255] },
];

export const sameRgb = (a: Rgb, b: Rgb) => a.every((value, index) => value === b[index]);

export const toHex = (rgb: Rgb) => `#${rgb.map((value) => value.toString(16).padStart(2, '0')).join('')}`.toUpperCase();

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// the page background in dark mode (--n5-bg)
const DARK_BG: Rgb = [7, 7, 8];
const ON_DARK: Rgb = [26, 18, 6];

export const contrastOnDark = (rgb: Rgb) => contrast(rgb, DARK_BG);

// the text and check marks on a filled accent
export const onAccent = (rgb: Rgb) =>
  contrast(rgb, ON_DARK) >= contrast(rgb, [255, 255, 255]) ? '#1a1206' : '#ffffff';

export type Hsl = { h: number; s: number; l: number };

export const toHsl = ([r, g, b]: Rgb): Hsl => {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) {
    return { h: 0, s: 0, l: l * 100 };
  }
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  return { h: h * 60, s: s * 100, l: l * 100 };
};

export const fromHsl = ({ h, s, l }: Hsl): Rgb => {
  const [sn, ln] = [s / 100, l / 100];
  const k = (n: number) => (n + h / 30) % 12;
  const a = sn * Math.min(ln, 1 - ln);
  const f = (n: number) => ln - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4)].map((value) => Math.round(value * 255)) as Rgb;
};
