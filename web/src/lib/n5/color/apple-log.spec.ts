import { appleLogTo709 } from '#lib/n5/color/apple-log.ts';

const sample = (red: number, green = red, blue = red) => {
  const { size, data } = appleLogTo709();
  const offset = ((blue * size + green) * size + red) * 3;
  return data.slice(offset, offset + 3);
};

describe('appleLogTo709', () => {
  it('reuses a single normalized LUT across video tiles', () => {
    const cube = appleLogTo709();
    expect(appleLogTo709()).toBe(cube);
    expect(cube.size).toBe(33);
    expect(cube.data).toHaveLength(cube.size ** 3 * 3);
    expect(cube.data.every((value) => value >= 0 && value <= 1)).toBe(true);
  });

  it('decodes the Apple Log toe and maps 18% gray to Rec.709', () => {
    expect(sample(4)[0]).toBe(0);
    expect(sample(6)[0]).toBeCloseTo(0.0295, 4);
    const fraction = 0.488272 * 32 - 15;
    const gray = sample(15)[0] * (1 - fraction) + sample(16)[0] * fraction;
    expect(gray).toBeCloseTo(0.41, 2);
  });

  it('keeps neutrals balanced and rolls off bright highlights without clipping', () => {
    let previous = 0;
    for (let index = 0; index < 33; index++) {
      const [red, green, blue] = sample(index);
      expect(green).toBeCloseTo(red, 6);
      expect(blue).toBeCloseTo(red, 6);
      expect(red).toBeGreaterThanOrEqual(previous);
      previous = red;
    }
    expect(sample(22)[0]).toBeCloseTo(0.9, 2);
    expect(sample(26)[0]).toBeCloseTo(0.973, 3);
    expect(sample(32)[0]).toBeGreaterThan(sample(26)[0]);
    expect(sample(32)[0]).toBeLessThan(1);
  });

  it('converts BT.2020 primaries in linear light and stores red-fastest samples', () => {
    const [red, green, blue] = sample(16, 14, 14);
    expect(red).toBeCloseTo(0.4938, 4);
    expect(green).toBeCloseTo(0.3008, 4);
    expect(blue).toBeCloseTo(0.3155, 4);
  });
});
