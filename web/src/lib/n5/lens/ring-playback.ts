import { getAssetMediaUrl } from '#lib/utils.ts';
import { AssetMediaSize, getAssetInfo, type AssetResponseDto } from '@immich/sdk';
import type { Film, Frame } from './film.ts';

export const PREVIEW_MS = 6000;
const PERIOD_MS = 10_000;

export function playRings(film: Film, show: (frame?: Frame, asset?: AssetResponseDto) => void) {
  // Only sample the visible film. Draw without replacement, including across a reshuffle.
  const all = film.frames.flat();
  if (all.length === 0) return;
  let pool: Frame[] = [];
  let previous: string | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let pending: AbortController | undefined;

  async function next() {
    if (pool.length === 0) pool = [...all];
    let index = Math.floor(Math.random() * pool.length);
    if (pool.length > 1 && pool[index].id === previous) index = (index + 1) % pool.length;
    const [frame] = pool.splice(index, 1);

    // No synthetic click or inspector updates. Wait for both the caption and the thumbnail
    // before pausing a ring. A missing asset should never leave a broken photo on screen.
    const controller = new AbortController();
    pending = controller;
    const image = new Image();
    image.src = getAssetMediaUrl({ id: frame.id, size: AssetMediaSize.Thumbnail, cacheKey: frame.thumbhash });
    timer = setTimeout(() => {
      controller.abort();
      timer = setTimeout(() => void next(), PERIOD_MS - PREVIEW_MS);
    }, PREVIEW_MS);
    try {
      const [asset] = await Promise.all([
        getAssetInfo({ id: frame.id }, { signal: controller.signal }),
        image.decode(),
      ]);
      if (controller.signal.aborted) return;
      clearTimeout(timer);
      previous = frame.id;
      show(frame, asset);
      timer = setTimeout(() => {
        show();
        timer = setTimeout(() => void next(), PERIOD_MS - PREVIEW_MS);
      }, PREVIEW_MS);
    } catch {
      if (controller.signal.aborted) return;
      clearTimeout(timer);
      controller.abort();
      timer = setTimeout(() => void next(), PERIOD_MS);
    }
  }

  timer = setTimeout(() => void next(), 1000);
  return () => {
    clearTimeout(timer);
    pending?.abort();
    show();
  };
}
