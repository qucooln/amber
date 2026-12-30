import { rgbaToThumbHash, thumbHashToAverageRGBA } from 'thumbhash';
import { averageColor, placeholder } from './color.ts';

const sampleHash = () => {
  const pixels = new Uint8Array(8 * 8 * 4);
  for (let i = 0; i < 64; i++) {
    pixels.set([200, 80, 40, 255], i * 4);
  }
  return btoa(String.fromCodePoint(...rgbaToThumbHash(8, 8, pixels)));
};

describe('averageColor', () => {
  it("reads a photo's average colour off its thumbhash", () => {
    const hash = sampleHash();
    const expected = thumbHashToAverageRGBA(Uint8Array.from(atob(hash), (c) => c.codePointAt(0)!));
    expect(averageColor(hash)).toBe(
      `rgb(${Math.round(expected.r * 255)},${Math.round(expected.g * 255)},${Math.round(expected.b * 255)})`,
    );
  });

  it('is undefined without a thumbhash', () => {
    expect(averageColor(null)).toBeUndefined();
    expect(averageColor('')).toBeUndefined();
  });
});

describe('placeholder', () => {
  it("draws a photo's thumbhash as a picture to stand in for it", () => {
    expect(placeholder(sampleHash())).toMatch(/^data:image\/png;base64,/);
  });

  it('is undefined without a thumbhash', () => {
    expect(placeholder(null)).toBeUndefined();
  });
});
