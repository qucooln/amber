import { getAssetMediaUrl } from '#lib/utils.ts';
import { findDngPreview, withOrientation } from './dng.ts';
import { parseLocalOriginalUrl, type OriginalKind } from './urls.ts';

// n5: the originals a browser cannot show as they are, and what of them it is shown instead (nothing converted on the
// server): a HEIC's own HEVC, decoded on the computer (heic-decode.ts), and a DNG's JPEG at full size, cut from the
// file (dng.ts). Each has an address of its own the viewer knows (n5-original:…), loaded by LocalOriginal.svelte.

// what is shown: a picture to draw (a HEIC's own bytes), or a JPEG to show as it is
export type LocalOriginal = { kind: 'heic'; bytes: Uint8Array } | { kind: 'jpeg'; blob: Blob };

const isJpeg = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8;

// bytes start…end of the original (end included); the server answers a range (206), or else everything (200)
const fetchRange = async (url: string, start: number, end: number) => {
  const response = await fetch(url, { headers: { Range: `bytes=${start}-${end}` } });
  if (!response.ok) {
    throw new Error(`original: ${response.status}`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  return response.status === 206 ? bytes : bytes.subarray(start, end + 1);
};

// a DNG writes its images' directories first: an iPhone's are within the first few kilobytes
const DNG_HEAD = 64 * 1024;

const load = async (kind: OriginalKind, id: string, cacheKey: string | null): Promise<LocalOriginal> => {
  const url = getAssetMediaUrl({ id, size: 'original', cacheKey });
  if (kind === 'dng') {
    const head = await fetchRange(url, 0, DNG_HEAD - 1);
    const preview = findDngPreview(head);
    if (!preview) {
      throw new Error('original: a DNG with no JPEG of its own');
    }
    const jpeg = await fetchRange(url, preview.offset, preview.offset + preview.length - 1);
    if (!isJpeg(jpeg)) {
      throw new Error('original: the DNG’s JPEG is not one');
    }
    return {
      kind: 'jpeg',
      blob: new Blob([withOrientation(jpeg, preview.orientation) as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }),
    };
  }
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`original: ${response.status}`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  // a JPEG named .heic (some apps export them so)
  return isJpeg(bytes) ? { kind: 'jpeg', blob: new Blob([bytes], { type: 'image/jpeg' }) } : { kind: 'heic', bytes };
};

// the last few asked for, the next and previous photo among them (fetched ahead while one is looked at)
const KEEP = 4;
const cache = new Map<string, Promise<LocalOriginal>>();

export const loadLocalOriginal = (url: string, signal?: AbortSignal): Promise<LocalOriginal> => {
  const parsed = parseLocalOriginalUrl(url);
  if (!parsed) {
    return Promise.reject(new Error('original: not a local original'));
  }
  const cached = cache.get(url);
  if (cached) {
    cache.delete(url);
    cache.set(url, cached);
    return cached;
  }
  // fetched for whoever asks next, so not stopped when the first one leaves
  const promise = load(parsed.kind, parsed.id, parsed.cacheKey);
  cache.set(url, promise);
  promise.catch(() => cache.delete(url));
  while (cache.size > KEEP) {
    cache.delete(cache.keys().next().value!);
  }
  return signal
    ? Promise.race([
        promise,
        new Promise<never>((_, reject) =>
          signal.addEventListener('abort', () => reject(new DOMException('stopped', 'AbortError')), { once: true }),
        ),
      ])
    : promise;
};
