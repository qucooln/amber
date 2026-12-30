import { drawHeic, type DecodedTile, type TileDecoder } from './heic-decode.ts';
import { makeHeic, type Property } from './test-files.ts';

// four tiles, each one colour: red, green, blue, white (2 × 2, 4 px each, the picture 6 × 8 of them)
const COLOURS = [
  [255, 0, 0],
  [0, 255, 0],
  [0, 0, 255],
  [255, 255, 255],
];
const heic = (properties: Property[] = []) =>
  makeHeic({
    columns: 2,
    rows: 2,
    tileWidth: 4,
    tileHeight: 4,
    width: 6,
    height: 8,
    tiles: COLOURS.map((_, i) => new Uint8Array([i])),
    properties,
  });

// a decoder that gives each tile as a bitmap of its colour (Chromium here has no HEVC decoder)
const closed: number[] = [];
const fakeDecoder: TileDecoder = async (image, _colour, onTile) => {
  for (const [index, tile] of image.tiles.entries()) {
    const canvas = new OffscreenCanvas(image.tileWidth, image.tileHeight);
    const context = canvas.getContext('2d')!;
    const [r, g, b] = COLOURS[tile[0]];
    context.fillStyle = `rgb(${r} ${g} ${b})`;
    context.fillRect(0, 0, image.tileWidth, image.tileHeight);
    const bitmap = await createImageBitmap(canvas);
    const close = bitmap.close.bind(bitmap);
    const decoded = Object.assign(bitmap, {
      close: () => {
        closed.push(index);
        close();
      },
    });
    onTile(index, decoded as DecodedTile);
  }
};

// the canvas is Display P3: read back as sRGB, a colour is off by a step or two
const pixel = (canvas: HTMLCanvasElement, x: number, y: number) => {
  const [r, g, b] = canvas.getContext('2d')!.getImageData(x, y, 1, 1, { colorSpace: 'srgb' }).data;
  const near = (expected: number[]) => expected.every((value, i) => Math.abs(value - [r, g, b][i]) <= 6);
  return { toBe: (expected: number[]) => expect(near(expected), `${[r, g, b]} at ${x},${y}`).toBe(true) };
};

describe('drawHeic', () => {
  beforeEach(() => {
    closed.length = 0;
  });

  it('draws each tile where it lies, the grid cropped to the picture, and lets go of every tile', async () => {
    const canvas = document.createElement('canvas');
    expect(await drawHeic(heic(), canvas, { decode: fakeDecoder })).toEqual({ width: 6, height: 8 });
    expect([canvas.width, canvas.height]).toEqual([6, 8]);
    pixel(canvas, 0, 0).toBe(COLOURS[0]);
    pixel(canvas, 5, 0).toBe(COLOURS[1]);
    pixel(canvas, 0, 7).toBe(COLOURS[2]);
    pixel(canvas, 5, 7).toBe(COLOURS[3]);
    expect(closed.toSorted((a, b) => a - b)).toEqual([0, 1, 2, 3]);
  });

  it('turns it as the photo says (a quarter clockwise: the top left tile at the top right)', async () => {
    const canvas = document.createElement('canvas');
    expect(await drawHeic(heic([{ type: 'irot', turns: 3 }]), canvas, { decode: fakeDecoder })).toEqual({
      width: 8,
      height: 6,
    });
    pixel(canvas, 7, 0).toBe(COLOURS[0]);
    pixel(canvas, 7, 5).toBe(COLOURS[1]);
    pixel(canvas, 0, 0).toBe(COLOURS[2]);
    pixel(canvas, 0, 5).toBe(COLOURS[3]);
  });

  it('fails when a tile does not come back', async () => {
    const lossy: TileDecoder = (image, colour, onTile) =>
      fakeDecoder(image, colour, (index, tile) => (index === 2 ? tile.close() : onTile(index, tile)));
    await expect(drawHeic(heic(), document.createElement('canvas'), { decode: lossy })).rejects.toThrow('3 of 4 tiles');
  });
});
