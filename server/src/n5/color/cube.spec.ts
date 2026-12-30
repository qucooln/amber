import { parseCube } from 'src/n5/color/cube.js';

const identity2 = ['0 0 0', '1 0 0', '0 1 0', '1 1 0', '0 0 1', '1 0 1', '0 1 1', '1 1 1'];

describe('parseCube', () => {
  it('reads a DaVinci style cube with comments and a title', () => {
    const text = ['# DaVinci Resolve Cube (3D LUT).', '#', 'TITLE "test"', '', 'LUT_3D_SIZE\t2', '', ...identity2].join(
      '\n',
    );

    const cube = parseCube(text);

    expect(cube.size).toBe(2);
    expect(cube.data).toHaveLength(24);
    expect([...cube.data.slice(3, 6)]).toEqual([1, 0, 0]);
  });

  it('accepts the default domain and Windows line endings', () => {
    const text = ['LUT_3D_SIZE 2', 'DOMAIN_MIN 0 0 0', 'DOMAIN_MAX 1 1 1', ...identity2].join('\r\n');

    expect(parseCube(text).size).toBe(2);
  });

  it.each([
    ['no size', identity2.join('\n')],
    ['too few rows', ['LUT_3D_SIZE 2', ...identity2.slice(1)].join('\n')],
    ['a 1D LUT', ['LUT_1D_SIZE 2', '0 0 0', '1 1 1'].join('\n')],
    ['a size out of range', ['LUT_3D_SIZE 1', '0 0 0'].join('\n')],
    ['a broken row', ['LUT_3D_SIZE 2', ...identity2.slice(1), '0 x 0'].join('\n')],
    ['a custom domain', ['LUT_3D_SIZE 2', 'DOMAIN_MAX 2 2 2', ...identity2].join('\n')],
  ])('rejects %s', (_, text) => {
    expect(() => parseCube(text)).toThrow();
  });
});
