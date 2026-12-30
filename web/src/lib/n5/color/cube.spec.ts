import { lutLabel, packLutRgba8, parseCube } from '#lib/n5/color/cube.ts';

const identity2 = ['0 0 0', '1 0 0', '0 1 0', '1 1 0', '0 0 1', '1 0 1', '0 1 1', '1 1 1'];

describe('parseCube', () => {
  it('reads a DaVinci style cube', () => {
    const cube = parseCube(['# comment', 'TITLE "x"', 'LUT_3D_SIZE 2', ...identity2].join('\r\n'));

    expect(cube.size).toBe(2);
    expect([...cube.data.slice(3, 6)]).toEqual([1, 0, 0]);
  });

  it('rejects broken files', () => {
    expect(() => parseCube(['LUT_3D_SIZE 2', ...identity2.slice(1)].join('\n'))).toThrow();
    expect(() => parseCube(['LUT_3D_SIZE 2', 'DOMAIN_MAX 2 2 2', ...identity2].join('\n'))).toThrow();
  });
});

describe('packLutRgba8', () => {
  it('packs red-fastest rows as RGBA bytes for a 3D texture', () => {
    const packed = packLutRgba8(parseCube(['LUT_3D_SIZE 2', ...identity2].join('\n')));

    expect(packed).toHaveLength(2 * 2 * 2 * 4);
    expect([...packed.slice(4, 8)]).toEqual([255, 0, 0, 255]);
    expect([...packed.slice(28, 32)]).toEqual([255, 255, 255, 255]);
  });

  it('clamps values outside 0..1', () => {
    const cube = { size: 2, data: Float32Array.from({ length: 24 }, (_, index) => (index === 0 ? -0.5 : 1.7)) };

    const packed = packLutRgba8(cube);

    expect(packed[0]).toBe(0);
    expect(packed[1]).toBe(255);
  });
});

describe('lutLabel', () => {
  it.each([
    ['DJI OSMO Pocket 4P D-Log to Rec.709 V2.0 size33.cube', 'V2.0'],
    ['DJI OSMO Pocket 4P D-Log to Rec.709 V1.0 size33.cube', 'V1.0'],
    ['My Look.cube', 'My Look'],
  ])('%s -> %s', (name, label) => {
    expect(lutLabel(name)).toBe(label);
  });
});
