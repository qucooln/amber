import { albumsByYear, paintRings, ringBounds, ringScene, wallBoxes } from '#lib/n5/lens/saver-rings.ts';
import type { SaverPhoto } from '#lib/n5/lens/saver-types.ts';
import { sharpenStrip } from '#lib/n5/lens/thumbs.ts';
import { expect, it, vi } from 'vitest';

it('fills every ring cell with a real thumbnail and keeps it sharp through cache turnover', async () => {
  const photos = Array.from({ length: 801 }, (_, i): SaverPhoto => {
    const year = 2010 + Math.floor(i / 100);
    return {
      id: `saver-${i}`,
      year,
      date: `${year}-06-01`,
      time: '',
      city: '',
      country: '',
      albums: [],
      fav: false,
      src: `thumbnail-${i}`,
      preview: '',
      width: 48,
      height: 48,
      thumbhash: null,
    };
  });
  const tile = document.createElement('canvas');
  tile.width = tile.height = 48;
  const ctx = tile.getContext('2d')!;
  ctx.fillRect(0, 0, 48, 48);
  ctx.fillStyle = '#00ff00';
  ctx.fillRect(10, 10, 28, 28);
  const image = tile.toDataURL();
  const src = vi.spyOn(HTMLImageElement.prototype, 'src', 'set').mockImplementation(function (this: HTMLImageElement) {
    this.setAttribute('src', image);
  });
  const scene = ringScene(ringBounds(900, 640), albumsByYear(photos));
  const tracks = document.createElement('span');
  for (const _ of scene.rows) {
    const canvas = document.createElement('canvas');
    canvas.getContext('2d', { willReadFrequently: true });
    tracks.append(canvas);
  }
  const missing = () =>
    scene.rows.flatMap(({ canvas, cells, radius, edge }) => {
      const { data } = canvas!.getContext('2d')!.getImageData(0, 0, edge * 2, edge * 2);
      return cells.filter((_, i) => {
        const angle = (2 * Math.PI * (i + 0.5)) / cells.length;
        const x = Math.floor(edge - radius * Math.sin(angle));
        const y = Math.floor(edge + radius * Math.cos(angle));
        return data[4 * (2 * edge * y + x) + 1] < 250;
      });
    }).length;

  const stop = paintRings(tracks, scene, 1);
  try {
    await expect.poll(() => new Set(src.mock.calls.map(([url]) => url)).size, { timeout: 3000 }).toBe(photos.length);
    for (const [index, row] of scene.rows.entries()) {
      expect(src.mock.calls[index][0]).toContain(`/${row.cells[0].id}/`);
    }
    await expect.poll(missing).toBe(0);
    const cleared = scene.rows[4].canvas!;
    cleared.getContext('2d')!.reset();
    expect(missing()).toBeGreaterThan(0);
    cleared.dispatchEvent(new Event('contextrestored'));
    await expect.poll(missing).toBe(0);
    await sharpenStrip([{ id: 'another-photo', thumbhash: null }], new AbortController().signal);
    await new Promise(requestAnimationFrame);
    expect(missing()).toBe(0);
  } finally {
    stop();
    src.mockRestore();
  }
});

it('lets later thumbnails load when the first decode stalls', async () => {
  vi.useFakeTimers();
  const src = vi.spyOn(HTMLImageElement.prototype, 'src', 'set').mockImplementation(() => {});
  const decode = vi.spyOn(HTMLImageElement.prototype, 'decode').mockImplementation(() => new Promise(() => {}));
  const controller = new AbortController();
  try {
    const work = sharpenStrip(
      ['slow-a', 'slow-b'].map((id) => ({ id, thumbhash: null })),
      controller.signal,
    );
    expect(decode).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(8000);
    expect(decode).toHaveBeenCalledTimes(2);
    controller.abort();
    await work;
    expect(decode).toHaveBeenCalledTimes(2);
  } finally {
    controller.abort();
    src.mockRestore();
    decode.mockRestore();
    vi.useRealTimers();
  }
});

it('retries a failed thumbnail once and cancels pending work when the scene closes', async () => {
  const photos = Array.from({ length: 10 }, (_, i) => ({ id: `failed-${i}`, thumbhash: null }));
  const src = vi.spyOn(HTMLImageElement.prototype, 'src', 'set').mockImplementation(() => {});
  const decode = vi.spyOn(HTMLImageElement.prototype, 'decode').mockRejectedValue(new Error('Image unavailable'));
  const onTile = vi.fn();
  const controller = new AbortController();
  try {
    await sharpenStrip(photos.slice(0, 1), controller.signal, onTile, 4);
    expect(decode).toHaveBeenCalledTimes(2);
    decode.mockClear();
    const pending = sharpenStrip(photos, controller.signal, onTile, 4);
    expect(decode).toHaveBeenCalledTimes(4);
    controller.abort();
    await pending;
    expect(decode).toHaveBeenCalledTimes(4);
    expect(onTile).not.toHaveBeenCalled();
  } finally {
    src.mockRestore();
    decode.mockRestore();
  }
});

const portrait = { width: 900, height: 1600 };
const landscape = { width: 1600, height: 900 };

it('gives portrait pairs tall frames and keeps full rows for wide shots', () => {
  const bounds = ringBounds(1920, 1080);
  const wide = wallBoxes(
    Array.from({ length: 8 }, () => landscape),
    bounds,
  );
  const tall = wallBoxes(
    Array.from({ length: 8 }, () => portrait),
    bounds,
  );
  expect(new Set(wide.map((box) => box.top)).size).toBe(4);
  expect(new Set(tall.map((box) => box.top)).size).toBe(2);
  expect(tall.every((box) => box.height > box.width)).toBe(true);
  const mix = wallBoxes([portrait, landscape, landscape, portrait, landscape, portrait, portrait, landscape], bounds);
  expect(mix[0].top).toBe(mix[3].top);
  expect(mix[0].height).toBeGreaterThan(mix[1].height);
  expect(mix[1].width).toBeGreaterThan(mix[0].width);
  expect(mix[5].top).toBe(mix[6].top);
});

it('keeps each side tile center visible beyond the rim, without overlapping neighbours', () => {
  for (const [width, height] of [
    [1920, 1080],
    [2560, 1080],
    [900, 900],
    [390, 844],
    [1024, 768],
    [1366, 768],
    [740, 380],
  ]) {
    const bounds = ringBounds(width, height);
    for (let count = 2; count <= 8; count++) {
      const photos = Array.from({ length: count }, (_, i) => (i % 3 === 0 ? landscape : portrait));
      const boxes = wallBoxes(photos, bounds);
      expect(boxes).toHaveLength(count);
      for (const [index, box] of boxes.entries()) {
        const x = box.left + box.width / 2 - width / 2;
        const y = box.top + box.height / 2 - height / 2;
        expect(Math.hypot(x, y)).toBeGreaterThan(bounds.disk);
        expect(box.width).toBeGreaterThan(0);
        expect(box.height).toBeGreaterThan(0);
        expect(box.left).toBeGreaterThanOrEqual(0);
        expect(box.top).toBeGreaterThanOrEqual(0);
        expect(box.left + box.width).toBeLessThanOrEqual(width);
        expect(box.top + box.height).toBeLessThanOrEqual(height);
        for (const other of boxes.slice(0, index)) {
          expect(
            box.left + box.width <= other.left ||
              other.left + other.width <= box.left ||
              box.top + box.height <= other.top ||
              other.top + other.height <= box.top,
          ).toBe(true);
        }
      }
    }
  }
});
