import { authManager } from '#lib/managers/auth-manager.svelte.ts';
import { getAssetMediaUrl, getAssetPlaybackUrl } from '#lib/utils.ts';
import { AssetTypeEnum, getAssetInfo, type AssetResponseDto } from '@immich/sdk';

// n5: "download" on an iPhone or iPad saves to the photo library. A web page cannot write there itself; the shortest
// way is the share sheet, whose first action is "Save Image / Save Video", and the page stays where it was (opening a
// file instead leaves the page, and an app on the home screen has no way back). The files are fetched first (with
// progress); the sheet is opened right away when the browser still allows it, else by one tap on a button.

export type SaveFile = { id: string; name: string; video: boolean; size: number; loaded: number };
export type SavePhase = 'idle' | 'choose' | 'fetching' | 'ready' | 'error';

export const saving = $state<{ phase: SavePhase; files: SaveFile[]; small: boolean; error: string }>({
  phase: 'idle',
  files: [],
  small: false,
  error: '',
});

// a video this big is offered as its smaller playback version too (a phone's browser may not hold the original)
export const BIG_VIDEO = 800 * 1024 * 1024;

let ready: File[] = [];
let controller: AbortController | undefined;
let edited = true;

const isApple = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const canSaveToPhotos = () => {
  if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function' || !isApple()) {
    return false;
  }
  try {
    return navigator.canShare({ files: [new File([''], 'a.jpg', { type: 'image/jpeg' })] });
  } catch {
    return false;
  }
};

const fetchFile = async (file: SaveFile, signal: AbortSignal) => {
  const url =
    file.video && saving.small
      ? getAssetPlaybackUrl({ id: file.id })
      : getAssetMediaUrl({ id: file.id, size: 'original', edited });
  const response = await fetch(url, { signal });
  if (!response.ok || !response.body) {
    throw new Error(`HTTP ${response.status}`);
  }
  const total = Number(response.headers.get('content-length')) || file.size;
  const current = saving.files.find(({ id }) => id === file.id);
  if (current) {
    current.size = total;
  }
  const chunks: BlobPart[] = [];
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    chunks.push(value);
    if (current) {
      current.loaded += value.byteLength;
    }
  }
  const type = response.headers.get('content-type') ?? '';
  // the playback version of a video is an MP4
  const name = file.video && saving.small ? file.name.replace(/\.[^.]+$/, '.mp4') : file.name;
  return new File(chunks, name, { type });
};

// the share sheet; NotAllowedError: too long after the tap, a button asks for one more
export const share = async () => {
  try {
    // only offered where canShare said files can be shared (iPhone, iPad)
    // eslint-disable-next-line tscompat/tscompat
    await navigator.share({ files: ready });
    close();
  } catch (error) {
    const { name, message } = error as Error;
    // AbortError: the sheet was closed without saving; the button stays for another go
    if (name === 'NotAllowedError' || name === 'AbortError') {
      saving.phase = 'ready';
    } else {
      saving.phase = 'error';
      saving.error = message;
    }
  }
};

export const fetchAll = async () => {
  controller = new AbortController();
  saving.phase = 'fetching';
  try {
    ready = [];
    for (const file of saving.files) {
      ready.push(await fetchFile(file, controller.signal));
    }
  } catch (error) {
    if (controller.signal.aborted) {
      return;
    }
    saving.phase = 'error';
    saving.error = (error as Error).message;
    return;
  }
  await share();
};

export const close = () => {
  controller?.abort();
  ready = [];
  saving.phase = 'idle';
  saving.files = [];
  saving.small = false;
  saving.error = '';
};

// a live photo is saved as its photo (the clip apart would be a second item, not a live photo again)
export const saveToPhotos = async (assets: AssetResponseDto[], options: { edited?: boolean } = {}) => {
  close();
  edited = options.edited ?? true;
  saving.files = assets.map((asset) => ({
    id: asset.id,
    name: asset.originalFileName,
    video: asset.type === AssetTypeEnum.Video,
    size: asset.exifInfo?.fileSizeInByte ?? 0,
    loaded: 0,
  }));
  if (saving.files.some(({ video, size }) => video && size > BIG_VIDEO)) {
    saving.phase = 'choose';
    return;
  }
  await fetchAll();
};

export const saveAssetIdsToPhotos = async (ids: string[]) => {
  const assets = await Promise.all(ids.map((id) => getAssetInfo({ ...authManager.params, id })));
  await saveToPhotos(assets);
};
