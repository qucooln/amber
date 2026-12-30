import { annexB, codecString, lengthSize, signalledColour } from './hevc.ts';
import { IPAD_HVCC, IPHONE_7_HVCC } from './test-files.ts';

describe('codecString', () => {
  it('names an iPhone tile as WebCodecs takes it (Main Still Picture)', () => {
    expect(codecString(IPAD_HVCC)).toBe('hvc1.3.E.L90.B0');
  });

  it('names a Main 10 stream', () => {
    const main10 = IPAD_HVCC.slice();
    main10[1] = 2;
    main10[2] = 0x20;
    main10[3] = 0;
    expect(codecString(main10)).toBe('hvc1.2.4.L90.B0');
  });
});

describe('signalledColour', () => {
  it('reads the colour a newer iPhone signals: Display P3, BT.601, full range', () => {
    expect(signalledColour(IPAD_HVCC)).toEqual({ primaries: 12, transfer: 1, matrix: 6, fullRange: true });
  });

  it('reads an older iPhone’s, which leaves the colour unspecified', () => {
    expect(signalledColour(IPHONE_7_HVCC)).toEqual({ primaries: 2, transfer: 2, matrix: 2, fullRange: true });
  });

  it('is unspecified without a sequence parameter set', () => {
    expect(signalledColour(IPAD_HVCC.slice(0, 23))).toEqual({ primaries: 2, transfer: 2, matrix: 2 });
  });
});

describe('annexB', () => {
  it('puts the parameter sets first and start codes for the NAL units’ lengths', () => {
    expect(lengthSize(IPAD_HVCC)).toBe(4);
    const stream = annexB(IPAD_HVCC, new Uint8Array([0, 0, 0, 3, 0x26, 0x01, 0xaf]));
    expect([...stream.subarray(0, 5)]).toEqual([0, 0, 0, 1, 0x40]);
    expect([...stream.subarray(-7)]).toEqual([0, 0, 0, 1, 0x26, 0x01, 0xaf]);
  });
});
