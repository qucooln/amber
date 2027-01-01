import { parseCube } from '#lib/n5/color/cube.ts';
import { paintSaverVideo } from '#lib/n5/lens/saver-color.ts';
import { afterEach, expect, it, vi } from 'vitest';

const cube = parseCube('LUT_3D_SIZE 2\n0 0 0\n0 1 0\n0 0 1\n0 1 1\n1 0 0\n1 1 0\n1 0 1\n1 1 1');
let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  vi.restoreAllMocks();
});

function setup() {
  const video = document.createElement('video');
  Object.defineProperties(video, { readyState: { value: 2 }, videoWidth: { value: 1 }, videoHeight: { value: 1 } });
  const frame = new ImageData(new Uint8ClampedArray([52, 93, 187, 255]), 1, 1);
  const draw = vi.spyOn(CanvasRenderingContext2D.prototype, 'drawImage').mockImplementation(function (
    this: CanvasRenderingContext2D,
  ) {
    this.putImageData(frame, 0, 0);
  });
  const canvas = document.createElement('canvas');
  const ready = vi.fn();
  dispose = paintSaverVideo(video, canvas, cube, true, true, ready);
  const pixel = () => [...canvas.getContext('2d')!.getImageData(0, 0, 1, 1).data];
  return { video, ready, pixel, draw };
}

it('waits for the corrected frame, skips queued frames and terminates the worker on exit', async () => {
  const terminate = vi.spyOn(Worker.prototype, 'terminate');
  const { video, ready, pixel, draw } = setup();
  video.dispatchEvent(new Event('playing'));
  expect(draw).toHaveBeenCalledTimes(1);
  expect(ready).not.toHaveBeenCalled();
  await expect.poll(() => ready.mock.calls).toEqual([[true]]);
  expect(pixel()).toEqual([187, 52, 93, 255]);
  dispose?.();
  dispose = undefined;
  expect(terminate).toHaveBeenCalledTimes(1);
});

it('keeps software color correction if the worker cannot accept frames', () => {
  vi.spyOn(Worker.prototype, 'postMessage').mockImplementation(() => {
    throw new DOMException('Unavailable');
  });
  const { ready, pixel } = setup();
  expect(ready).toHaveBeenCalledWith(true);
  expect(pixel()).toEqual([187, 52, 93, 255]);
});

it('transfers a video frame and applies the same LUT outside the display thread', async () => {
  const source = document.createElement('canvas');
  source.width = source.height = 1;
  const ctx = source.getContext('2d')!;
  ctx.fillStyle = 'rgb(52 93 187)';
  ctx.fillRect(0, 0, 1, 1);
  const frame = new VideoFrame(source, { timestamp: 0 });
  const videoFrame = vi.spyOn(globalThis, 'VideoFrame').mockImplementation(function () {
    return frame;
  });
  try {
    const { ready, pixel, draw } = setup();
    await expect.poll(() => ready.mock.calls).toEqual([[true]]);
    expect(draw).not.toHaveBeenCalled();
    expect(frame.codedWidth).toBe(0);
    expect(pixel()).toEqual([187, 52, 93, 255]);
  } finally {
    videoFrame.mockRestore();
    frame.close();
  }
});
