import { parseCube } from '#lib/n5/color/cube.ts';
import { drawSoftwareLut } from '#lib/n5/color/software-lut.ts';
import { expect, it, vi } from 'vitest';

const cube = parseCube('LUT_3D_SIZE 2\n0 0 0\n0 1 0\n0 0 1\n0 1 1\n1 0 0\n1 1 0\n1 0 1\n1 1 1');

it('scales to the target canvas and interpolates all three axes including the top edge', () => {
  const canvas = document.createElement('canvas');
  canvas.width = 3;
  canvas.height = 1;
  const ctx = canvas.getContext('2d')!;
  const video = document.createElement('video');
  Object.defineProperties(video, { readyState: { value: 2 }, videoWidth: { value: 1920 } });
  const frame = new ImageData(new Uint8ClampedArray([0, 255, 0, 255, 52, 93, 187, 255, 255, 255, 255, 255]), 3, 1);
  const draw = vi.spyOn(ctx, 'drawImage').mockImplementation(() => ctx.putImageData(frame, 0, 0));
  drawSoftwareLut(ctx, video, cube);
  expect(draw).toHaveBeenCalledWith(video, 0, 0, 3, 1);
  expect([...ctx.getImageData(0, 0, 3, 1).data]).toEqual([0, 0, 255, 255, 187, 52, 93, 255, 255, 255, 255, 255]);
});

it('leaves the previous frame intact until the video is ready', () => {
  const ctx = document.createElement('canvas').getContext('2d')!;
  const draw = vi.spyOn(ctx, 'drawImage');
  drawSoftwareLut(ctx, document.createElement('video'), cube);
  expect(draw).not.toHaveBeenCalled();
});
