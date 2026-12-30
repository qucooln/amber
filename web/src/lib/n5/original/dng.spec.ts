import { findDngPreview, jpegOrientation, withOrientation } from './dng.ts';
import { makeDng as make } from './test-files.ts';

const makeDng = () => make(JPEG, 6);

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0, 4, 1, 2, 0xff, 0xd9]);

describe('findDngPreview', () => {
  it('finds the largest JPEG preview, not the raw, with the orientation of the whole', () => {
    expect(findDngPreview(makeDng())).toEqual({
      offset: 4096 + 2 * JPEG.length,
      length: JPEG.length,
      width: 4032,
      height: 3024,
      orientation: 6,
    });
  });

  it('finds what lies in the bytes read', () => {
    expect(findDngPreview(makeDng().subarray(0, 1300))).toMatchObject({ offset: 4096, width: 256 });
  });

  it('finds nothing in what is not a TIFF', () => {
    expect(findDngPreview(JPEG)).toBeUndefined();
    expect(findDngPreview(new Uint8Array(4))).toBeUndefined();
  });
});

describe('withOrientation', () => {
  it('gives a JPEG without EXIF the orientation it should have, its pixels left as they are', () => {
    expect(jpegOrientation(JPEG)).toBeUndefined();
    const oriented = withOrientation(JPEG, 6);
    expect(jpegOrientation(oriented)).toBe(6);
    expect([...oriented.subarray(-8)]).toEqual([...JPEG.subarray(2)]);
  });

  it('leaves a JPEG alone that is upright or has its own orientation', () => {
    expect(withOrientation(JPEG, 1)).toBe(JPEG);
    const oriented = withOrientation(JPEG, 8);
    expect(withOrientation(oriented, 6)).toBe(oriented);
  });
});
