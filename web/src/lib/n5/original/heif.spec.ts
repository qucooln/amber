import { parseHeif, placement } from './heif.ts';
import { IPAD_HVCC, makeHeic, type Property } from './test-files.ts';

const tiles = [1, 2, 3, 4].map((n) => new Uint8Array([n, n, n]));
const grid = (properties: Property[] = []) =>
  parseHeif(
    makeHeic({ columns: 2, rows: 2, tileWidth: 64, tileHeight: 64, width: 100, height: 120, tiles, properties }),
  );

// where a point of the picture lands
const at = (matrix: number[], x: number, y: number) => [
  matrix[0] * x + matrix[2] * y + matrix[4],
  matrix[1] * x + matrix[3] * y + matrix[5],
];

describe('parseHeif', () => {
  it('reads a grid: its tiles in order, their size, the size it crops them to, their HEVC configuration', () => {
    const image = grid();
    expect(image).toMatchObject({ columns: 2, rows: 2, tileWidth: 64, tileHeight: 64, width: 100, height: 120 });
    expect(image.tiles.map((tile) => [...tile])).toEqual([
      [1, 1, 1],
      [2, 2, 2],
      [3, 3, 3],
      [4, 4, 4],
    ]);
    expect([...image.config]).toEqual([...IPAD_HVCC]);
    expect(image.transforms).toEqual([]);
  });

  it('reads a single coded picture as one tile', () => {
    const image = parseHeif(makeHeic({ columns: 1, rows: 1, tileWidth: 80, tileHeight: 60, tiles: [tiles[0]] }));
    expect(image).toMatchObject({ columns: 1, rows: 1, width: 80, height: 60, tileWidth: 80, tileHeight: 60 });
    expect([...image.tiles[0]]).toEqual([1, 1, 1]);
  });

  it('reads the turn, the mirror and the crop in the order they apply', () => {
    const image = grid([
      { type: 'clap', width: 80, height: 100, x: 0, y: 0 },
      { type: 'irot', turns: 3 },
      { type: 'imir', axis: 0 },
    ]);
    expect(image.transforms).toEqual([
      { kind: 'clap', x: 10, y: 10, width: 80, height: 100 },
      { kind: 'irot', turns: 3 },
      { kind: 'imir', axis: 0 },
    ]);
  });

  it('reads the colour its container gives', () => {
    const image = grid([{ type: 'nclx', primaries: 12, transfer: 13, matrix: 6, fullRange: true }]);
    expect(image.nclx).toEqual({ primaries: 12, transfer: 13, matrix: 6, fullRange: true });
  });

  it('refuses what is not a HEIF', () => {
    expect(() => parseHeif(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 16, 69, 120, 105, 102]))).toThrow();
    expect(() => parseHeif(new Uint8Array(0))).toThrow();
  });
});

describe('placement', () => {
  it('leaves an upright picture as it is', () => {
    expect(placement(grid())).toEqual({ width: 100, height: 120, matrix: [1, 0, 0, 1, 0, 0] });
  });

  it('turns a quarter anticlockwise (irot 1, EXIF 8): the top right corner goes to the top left', () => {
    const { width, height, matrix } = placement(grid([{ type: 'irot', turns: 1 }]));
    expect([width, height]).toEqual([120, 100]);
    expect(at(matrix, 100, 0)).toEqual([0, 0]);
    expect(at(matrix, 0, 0)).toEqual([0, 100]);
  });

  it('turns a quarter clockwise (irot 3, EXIF 6): the top left corner goes to the top right', () => {
    const { width, height, matrix } = placement(grid([{ type: 'irot', turns: 3 }]));
    expect([width, height]).toEqual([120, 100]);
    expect(at(matrix, 0, 0)).toEqual([120, 0]);
    expect(at(matrix, 0, 120)).toEqual([0, 0]);
  });

  it('turns half round (irot 2, EXIF 3)', () => {
    const { matrix } = placement(grid([{ type: 'irot', turns: 2 }]));
    expect(at(matrix, 0, 0)).toEqual([100, 120]);
  });

  it('mirrors about either axis', () => {
    expect(at(placement(grid([{ type: 'imir', axis: 0 }])).matrix, 0, 0)).toEqual([100, 0]);
    expect(at(placement(grid([{ type: 'imir', axis: 1 }])).matrix, 0, 0)).toEqual([0, 120]);
  });

  it('crops, then turns what is left', () => {
    const { width, height, matrix } = placement(
      grid([
        { type: 'clap', width: 80, height: 100, x: 0, y: 0 },
        { type: 'irot', turns: 3 },
      ]),
    );
    expect([width, height]).toEqual([100, 80]);
    // the crop's top left corner (10, 10) at the top right
    expect(at(matrix, 10, 10)).toEqual([100, 0]);
  });
});
