import { decoderColour, iccName } from './colour.ts';
import { parseHeif } from './heif.ts';
import { IPAD_HVCC, IPHONE_7_HVCC, makeHeic, makeIcc, type Property } from './test-files.ts';

const heic = (hvcC: Uint8Array, properties: Property[]) =>
  parseHeif(
    makeHeic({ columns: 1, rows: 1, tileWidth: 8, tileHeight: 8, tiles: [new Uint8Array(1)], hvcC, properties }),
  );

describe('iccName', () => {
  it('reads a version 2 profile’s name', () => {
    expect(iccName(makeIcc('sRGB IEC61966-2.1', 2))).toBe('sRGB IEC61966-2.1');
  });

  it('reads a version 4 profile’s name (UTF-16)', () => {
    expect(iccName(makeIcc('Display P3', 4))).toBe('Display P3');
  });

  it('has none for what is not a profile', () => {
    expect(iccName(new Uint8Array(40))).toBeUndefined();
  });
});

describe('decoderColour', () => {
  it('takes Display P3 from the profile of an older iPhone, whose stream says nothing', () => {
    expect(decoderColour(heic(IPHONE_7_HVCC, [{ type: 'icc', profile: makeIcc('Display P3', 4) }]))).toEqual({
      primaries: 'smpte432',
      transfer: 'iec61966-2-1',
      matrix: 'smpte170m',
      fullRange: true,
    });
  });

  it('takes the container’s colour over everything else', () => {
    const image = heic(IPAD_HVCC, [
      { type: 'nclx', primaries: 1, transfer: 13, matrix: 1, fullRange: false },
      { type: 'icc', profile: makeIcc('Display P3', 4) },
    ]);
    expect(decoderColour(image)).toEqual({
      primaries: 'bt709',
      transfer: 'iec61966-2-1',
      matrix: 'bt709',
      fullRange: false,
    });
  });

  it('takes what the stream signals when there is nothing else', () => {
    expect(decoderColour(heic(IPAD_HVCC, []))).toEqual({
      primaries: 'smpte432',
      transfer: 'bt709',
      matrix: 'smpte170m',
      fullRange: true,
    });
  });
});
