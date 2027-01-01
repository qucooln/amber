import { packLutRgba8, type Cube } from '#lib/n5/color/cube.ts';

const tables = new WeakMap<Cube, ReturnType<typeof prepare>>();

function prepare(cube: Cube) {
  const base = new Uint8Array(256);
  const weight = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const coordinate = (i * (cube.size - 1)) / 255;
    base[i] = Math.min(cube.size - 2, Math.floor(coordinate));
    weight[i] = coordinate - base[i];
  }
  const table = { base, weight, lut: packLutRgba8(cube) };
  tables.set(cube, table);
  return table;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function drawSoftwareLut(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, cube: Cube): void {
  const { width, height } = ctx.canvas;
  if (!width || !height || video.readyState < 2 || !video.videoWidth) return;
  ctx.drawImage(video, 0, 0, width, height);
  const image = ctx.getImageData(0, 0, width, height);
  applySoftwareLut(image.data, cube);
  ctx.putImageData(image, 0, 0);
}

export function applySoftwareLut(pixels: Uint8ClampedArray, cube: Cube) {
  const { base, weight, lut } = tables.get(cube) ?? prepare(cube);
  const row = cube.size * 4;
  const plane = row * cube.size;
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i],
      g = pixels[i + 1],
      b = pixels[i + 2];
    const x = weight[r],
      y = weight[g],
      z = weight[b];
    const start = base[r] * 4 + base[g] * row + base[b] * plane;
    for (let c = 0; c < 3; c++) {
      const a = start + c;
      const d = a + row;
      const e = a + plane;
      const f = e + row;
      const low = mix(mix(lut[a], lut[a + 4], x), mix(lut[d], lut[d + 4], x), y);
      const high = mix(mix(lut[e], lut[e + 4], x), mix(lut[f], lut[f + 4], x), y);
      pixels[i + c] = mix(low, high, z);
    }
  }
}
