import { ACCENT_PRESETS, contrastOnDark, fromHsl, onAccent, toHex, toHsl } from './accent';

describe('theme color', () => {
  it('offers the eight presets of the design, dark amber first', () => {
    expect(ACCENT_PRESETS.map(({ key }) => key)).toEqual([
      'amber-dim',
      'amber',
      'amber-soft',
      'amber-bronze',
      'teal',
      'blue',
      'lime',
      'indigo',
    ]);
    expect(ACCENT_PRESETS[0].rgb).toEqual([212, 150, 63]);
  });

  it('shows the color as hex', () => {
    expect(toHex([212, 150, 63])).toBe('#D4963F');
  });

  it('measures the contrast against the dark background as the design does (dark amber: 7.9)', () => {
    expect(contrastOnDark([212, 150, 63])).toBeCloseTo(7.9, 1);
    expect(contrastOnDark([40, 30, 20])).toBeLessThan(3);
  });

  it('writes on a filled accent in whichever of near-black and white reads better', () => {
    expect(onAccent([212, 150, 63])).toBe('#1a1206');
    expect(onAccent([30, 40, 120])).toBe('#ffffff');
  });

  it('round-trips through hue and lightness for the custom sliders', () => {
    const hsl = toHsl([212, 150, 63]);
    expect(Math.round(hsl.h)).toBe(35);
    const back = fromHsl(hsl);
    for (const [index, value] of back.entries()) expect(Math.abs(value - [212, 150, 63][index])).toBeLessThanOrEqual(1);
  });
});
