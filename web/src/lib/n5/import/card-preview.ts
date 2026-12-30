// n5: small previews of what is on a memory card, made in the browser as tiles come into view. Photos are scaled down
// (a card full of 20 MB pictures would not fit in memory otherwise); a clip shows a frame of DJI's low resolution copy
// (.LRF, plain H.264) when there is one, else of the clip itself (HEVC may not play here: then no picture).

export type Preview = { url?: string; duration?: number };

const WIDTH = 360;
const LIMIT = 3;
const VIDEO_TIMEOUT_MS = 8000;

let running = 0;
const waiting: (() => void)[] = [];

const slot = async <T>(task: () => Promise<T>) => {
  if (running >= LIMIT) {
    await new Promise<void>((resolve) => {
      waiting.push(resolve);
    });
  }
  running++;
  try {
    return await task();
  } finally {
    running--;
    waiting.shift()?.();
  }
};

const toUrl = (canvas: HTMLCanvasElement) =>
  new Promise<string | undefined>((resolve) =>
    canvas.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : undefined), 'image/jpeg', 0.8),
  );

const draw = (source: CanvasImageSource, width: number, height: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = Math.max(1, Math.round((height / width) * WIDTH));
  canvas.getContext('2d')?.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
};

export const imagePreview = (blob: Blob): Promise<Preview> =>
  slot(async () => {
    try {
      const bitmap = await createImageBitmap(blob, { resizeWidth: WIDTH, resizeQuality: 'medium' });
      const url = await toUrl(draw(bitmap, bitmap.width, bitmap.height));
      bitmap.close();
      return { url };
    } catch {
      return {};
    }
  });

export const videoPreview = (blob: Blob): Promise<Preview> =>
  slot(
    () =>
      new Promise<Preview>((resolve) => {
        const video = document.createElement('video');
        const source = URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: 'video/mp4' }));
        let duration: number | undefined;
        const done = (preview: Preview) => {
          clearTimeout(timer);
          video.removeAttribute('src');
          video.load();
          URL.revokeObjectURL(source);
          resolve(preview);
        };
        const timer = setTimeout(() => done({ duration }), VIDEO_TIMEOUT_MS);
        video.muted = true;
        video.setAttribute('playsinline', '');
        video.preload = 'metadata';
        video.addEventListener('loadedmetadata', () => {
          duration = Number.isFinite(video.duration) ? video.duration : undefined;
          video.currentTime = Math.min(1, (video.duration || 2) / 2);
        });
        video.addEventListener('seeked', () => {
          if (!video.videoWidth) {
            done({ duration });
            return;
          }
          void toUrl(draw(video, video.videoWidth, video.videoHeight)).then((url) => done({ url, duration }));
        });
        video.addEventListener('error', () => done({ duration }));
        video.src = source;
      }),
  );
