import type { Cube } from '#lib/n5/color/cube.ts';
import { applySoftwareLut } from '#lib/n5/color/software-lut.ts';

let cube: Cube;
let ctx: OffscreenCanvasRenderingContext2D | null;
type Sample = { frame: VideoFrame; width: number; height: number };

function sample({ frame, width, height }: Sample) {
  try {
    ctx ??= new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Missing 2D canvas');
    if (ctx.canvas.width !== width) ctx.canvas.width = width;
    if (ctx.canvas.height !== height) ctx.canvas.height = height;
    ctx.drawImage(frame, 0, 0, width, height);
    return ctx.getImageData(0, 0, width, height);
  } finally {
    frame.close();
  }
}

addEventListener('message', ({ data }: MessageEvent<Cube | ImageData | Sample>) => {
  if ('size' in data) {
    cube = data;
    return;
  }
  const image = data instanceof ImageData ? data : sample(data);
  applySoftwareLut(image.data, cube);
  postMessage(image, { transfer: [image.data.buffer] });
});
