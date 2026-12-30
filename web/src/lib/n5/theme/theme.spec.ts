import '../../../app.css';

// n5: the theme color is written once (--n5-accent-r/g/b in theme.css); Immich's primary variables and the
// @immich/ui primary scale are derived from it, so changing that one line recolors the whole app

const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const root = document.documentElement;

// any CSS color (rgb, oklch, color-mix …) as sRGB 0–255, read back from a painted pixel
const rgbOf = (value: string) => {
  const probe = document.createElement('div');
  probe.style.color = value;
  document.body.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
};

const luminance = ([r, g, b]: number[]) => {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const near = (actual: number[], expected: number[]) =>
  expect(actual.every((value, index) => Math.abs(value - expected[index]) <= 1)).toBe(true);

const theme = (mode: 'dark' | 'light') => {
  root.classList.toggle('dark', mode === 'dark');
  root.classList.toggle('light', mode === 'light');
};

describe('n5 theme color', () => {
  afterEach(() => {
    root.classList.remove('dark', 'light');
    for (const name of ['--n5-accent-r', '--n5-accent-g', '--n5-accent-b']) {
      root.style.removeProperty(name);
    }
  });

  it('is dark amber in the dark theme, for Immich and @immich/ui alike', () => {
    theme('dark');

    near(rgbOf('rgb(var(--immich-dark-primary))'), [212, 150, 63]);
    near(rgbOf('var(--immich-ui-primary-500)'), [212, 150, 63]);
    near(rgbOf('var(--n5-accent)'), [212, 150, 63]);
  });

  it('is a deeper amber in the light theme, readable on white', () => {
    theme('light');

    for (const value of ['rgb(var(--immich-primary))', 'var(--immich-ui-primary-500)']) {
      const [r, g, b] = rgbOf(value);
      expect(r).toBeGreaterThan(g);
      expect(g).toBeGreaterThan(b);
      expect(contrast([r, g, b], [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('leaves no purple or blue anywhere in the primary scale', () => {
    for (const mode of ['dark', 'light'] as const) {
      theme(mode);
      for (const step of STEPS) {
        const [r, , b] = rgbOf(`var(--immich-ui-primary-${step})`);
        expect(r, `${mode} primary-${step}`).toBeGreaterThan(b);
      }
    }
  });

  it('keeps the scale ordered: dark runs light to dark from 950, light from 50', () => {
    theme('dark');
    const dark = STEPS.map((step) => luminance(rgbOf(`var(--immich-ui-primary-${step})`)));
    expect(dark).toEqual([...dark].sort((a, b) => a - b));

    theme('light');
    const light = STEPS.map((step) => luminance(rgbOf(`var(--immich-ui-primary-${step})`)));
    expect(light).toEqual([...light].sort((a, b) => b - a));
  });

  it('follows the one definition everywhere when it changes', () => {
    root.style.setProperty('--n5-accent-r', '61');
    root.style.setProperty('--n5-accent-g', '139');
    root.style.setProperty('--n5-accent-b', '255');
    theme('dark');

    near(rgbOf('rgb(var(--immich-dark-primary))'), [61, 139, 255]);
    near(rgbOf('var(--immich-ui-primary-500)'), [61, 139, 255]);
    near(rgbOf('var(--n5-accent)'), [61, 139, 255]);
  });
});
