import { appleLogTo709 } from '#lib/n5/color/apple-log.ts';
import type { Cube } from '#lib/n5/color/cube.ts';
import { getAssetColor, loadLut } from '#lib/n5/color/footage-color.ts';
import { createLutRenderer, type LutRenderer } from '#lib/n5/color/lut-renderer.ts';
import { drawSoftwareLut } from '#lib/n5/color/software-lut.ts';

export async function saverColor(id: string, signal: AbortSignal) {
  const color = await getAssetColor(id, signal);
  if (signal.aborted || !color?.restorable || !color.profile) return;
  const { profile, effectiveLut, lut, luts } = color;
  const standard = profile === 'apple-log' ? luts.find((item) => /^AppleLogToRec709[-.]/i.test(item)) : undefined;
  const name = effectiveLut ?? (lut && luts.includes(lut) ? lut : (standard ?? luts.at(-1)));
  if (name) {
    const cube = await loadLut(profile, name).catch(() => undefined);
    if (cube) return cube;
  }
  return profile === 'apple-log' ? appleLogTo709() : undefined;
}

type Stage = { surface: HTMLCanvasElement; renderer: LutRenderer; clients: number };
const sharedStages = new Map<Cube, Stage>();
let directPlayers = 0;

function acquire(canvas: HTMLCanvasElement, cube: Cube, primary: boolean) {
  const share = !primary && directPlayers >= 10;
  const existing = share ? sharedStages.get(cube) : undefined;
  if (existing) {
    existing.clients++;
    return existing;
  }
  const surface = share ? document.createElement('canvas') : canvas;
  const renderer = createLutRenderer(surface, { failIfMajorPerformanceCaveat: true });
  if (!renderer) return;
  try {
    renderer.setLut(cube);
  } catch (error) {
    renderer.destroy();
    throw error;
  }
  const stage = { surface, renderer, clients: 1 };
  if (share) sharedStages.set(cube, stage);
  else directPlayers++;
  return stage;
}

function release(stage: Stage | undefined, cube: Cube) {
  if (!stage || --stage.clients > 0) return;
  if (sharedStages.get(cube) === stage) sharedStages.delete(cube);
  else directPlayers--;
  stage.renderer.destroy();
}

export function paintSaverVideo(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  cube: Cube,
  primary: boolean,
  software: boolean,
  ready: (success: boolean) => void,
) {
  let stage: Stage | undefined;
  if (!software) {
    try {
      stage = acquire(canvas, cube, primary);
    } catch {
      ready(false);
      return;
    }
  }
  const output = stage?.surface ?? canvas;
  const ctx = stage?.surface === canvas ? null : canvas.getContext('2d', { alpha: false, willReadFrequently: !stage });
  if (!ctx && stage?.surface !== canvas) {
    release(stage, cube);
    ready(false);
    return;
  }
  const callbacks = typeof video.requestVideoFrameCallback === 'function';
  let handle: number | undefined;
  let first = true;
  let width = canvas.clientWidth;
  let height = canvas.clientHeight;
  let lastTime = -1;
  let lastCost = 0;
  let lastDraw = -Infinity;
  let stopped = false;
  let worker: Worker | undefined;
  let processing = false;
  let canTransfer = typeof VideoFrame !== 'undefined' && typeof OffscreenCanvas !== 'undefined';
  const capture = stage ? null : document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const resize = new ResizeObserver(([entry]) => {
    width = entry.contentRect.width;
    height = entry.contentRect.height;
  });
  resize.observe(canvas);

  function cancel() {
    if (handle !== undefined) {
      if (callbacks) video.cancelVideoFrameCallback(handle);
      else cancelAnimationFrame(handle);
      handle = undefined;
    }
  }

  function failed() {
    stopped = true;
    cancel();
    ready(false);
  }

  function presented() {
    if (first) {
      first = false;
      ready(true);
    }
  }

  function stopWorker() {
    worker?.terminate();
    worker = undefined;
    processing = false;
  }

  if (capture && ctx) {
    try {
      worker = new Worker(new URL('../color/saver-lut.worker.ts', import.meta.url), { type: 'module' });
      worker.addEventListener('message', ({ data }: MessageEvent<ImageData>) => {
        if (stopped || !worker) return;
        processing = false;
        ctx.putImageData(data, 0, 0);
        presented();
      });
      worker.addEventListener('error', stopWorker);
      worker.addEventListener('messageerror', stopWorker);
      worker.postMessage(cube);
    } catch {
      stopWorker();
    }
  }

  function draw(now: number) {
    handle = undefined;
    if (stopped) return;
    if (
      video.readyState >= 2 &&
      video.videoWidth &&
      !processing &&
      (callbacks || lastTime !== video.currentTime) &&
      (stage || now - lastDraw >= lastCost * (primary ? 2 : 6))
    ) {
      const scale = Math.min(
        1,
        stage ? 1 : (primary ? 1280 : 640) / Math.max(video.videoWidth, video.videoHeight),
        Math.max(width / video.videoWidth, height / video.videoHeight) * window.devicePixelRatio || 1,
      );
      const w = Math.max(1, Math.round(video.videoWidth * scale));
      const h = Math.max(1, Math.round(video.videoHeight * scale));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      lastTime = video.currentTime;
      lastDraw = now;
      try {
        if (stage) {
          stage.renderer.draw(video, 0, canvas);
          ctx?.drawImage(output, 0, 0, w, h, 0, 0, w, h);
        } else if (ctx) {
          const start = performance.now();
          if (worker && canTransfer) {
            let frame: VideoFrame | undefined;
            try {
              frame = new VideoFrame(video);
              worker.postMessage({ frame, width: w, height: h }, [frame]);
              processing = true;
            } catch {
              frame?.close();
              canTransfer = false;
            }
          }
          if (worker && capture && !processing) {
            if (capture.canvas.width !== w) capture.canvas.width = w;
            if (capture.canvas.height !== h) capture.canvas.height = h;
            capture.drawImage(video, 0, 0, w, h);
            const image = capture.getImageData(0, 0, w, h);
            try {
              worker.postMessage(image, [image.data.buffer]);
              processing = true;
            } catch {
              stopWorker();
            }
          }
          if (!processing) drawSoftwareLut(ctx, video, cube);
          lastCost = performance.now() - start;
        }
      } catch {
        failed();
        return;
      }
      if (!processing) presented();
    }
    if (!video.paused) handle = callbacks ? video.requestVideoFrameCallback(draw) : requestAnimationFrame(draw);
  }
  function resume() {
    if (handle === undefined) draw(performance.now());
  }
  output.addEventListener('webglcontextlost', failed);
  video.addEventListener('playing', resume);
  video.addEventListener('pause', cancel);
  resume();
  return () => {
    stopped = true;
    stopWorker();
    resize.disconnect();
    video.removeEventListener('playing', resume);
    video.removeEventListener('pause', cancel);
    output.removeEventListener('webglcontextlost', failed);
    cancel();
    release(stage, cube);
  };
}
