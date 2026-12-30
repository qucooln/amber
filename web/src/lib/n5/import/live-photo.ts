// n5: a DJI Pocket live photo is a short clip with the number of the frame that is the photo in a box of its own
// (moov/udta/lthm, 4 bytes); the camera reads it from there. Imported, the clip goes to the photo library, the server
// takes that frame out of it as the photo, and the two become an upstream live photo.

type Box = { type: string; start: number; size: number; header: number };

// the movie header of a clip holds the cover picture (about 0.5 MB); anything far bigger is not what we look for
const MAX_MOOV = 64 * 1024 * 1024;
const MAX_TOP_LEVEL_BOXES = 64;

const typeOf = (view: DataView, at: number) =>
  String.fromCodePoint(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));

// the boxes inside [start, end) of a buffer
const childrenOf = (view: DataView, start: number, end: number) => {
  const boxes: Box[] = [];
  let at = start;
  while (at + 8 <= end) {
    let size = view.getUint32(at);
    let header = 8;
    if (size === 1) {
      if (at + 16 > end) {
        break;
      }
      size = Number(view.getBigUint64(at + 8));
      header = 16;
    } else if (size === 0) {
      size = end - at;
    }
    if (size < header || at + size > end) {
      break;
    }
    boxes.push({ type: typeOf(view, at + 4), start: at, size, header });
    at += size;
  }
  return boxes;
};

// the top-level box starting at an offset of the file, from its header only (a box's size counts from its start)
const topLevelAt = async (file: Blob, at: number): Promise<Box | undefined> => {
  const view = new DataView(await file.slice(at, at + 16).arrayBuffer());
  if (view.byteLength < 8) {
    return;
  }
  let size = view.getUint32(0);
  let header = 8;
  if (size === 1) {
    if (view.byteLength < 16) {
      return;
    }
    size = Number(view.getBigUint64(8));
    header = 16;
  } else if (size === 0) {
    size = file.size - at;
  }
  return size >= header && at + size <= file.size ? { type: typeOf(view, 4), start: at, size, header } : undefined;
};

const findMoov = async (file: Blob) => {
  let at = 0;
  for (let count = 0; count < MAX_TOP_LEVEL_BOXES && at + 8 <= file.size; count++) {
    const box = await topLevelAt(file, at);
    if (!box) {
      return;
    }
    if (box.type === 'moov') {
      return box;
    }
    at += box.size;
  }
};

const child = (view: DataView, parent: Box, type: string, skip = 0) =>
  childrenOf(view, parent.start + parent.header + skip, parent.start + parent.size).find((box) => box.type === type);

export type LiveInfo = { frame: number; cover?: Blob };

export const readLiveInfo = async (file: Blob): Promise<LiveInfo | undefined> => {
  try {
    const moov = await findMoov(file);
    if (!moov || moov.size > MAX_MOOV) {
      return;
    }
    const buffer = await file.slice(moov.start, moov.start + moov.size).arrayBuffer();
    const view = new DataView(buffer);
    const header = { ...moov, start: 0 };
    const udta = child(view, header, 'udta');
    const lthm = udta && child(view, udta, 'lthm');
    if (!lthm || lthm.size - lthm.header !== 4) {
      return;
    }
    const frame = view.getUint32(lthm.start + lthm.header);

    // the camera's own cover picture, for the import page: udta/meta (version and flags first)/ilst/covr/data
    const meta = child(view, udta, 'meta');
    const ilst = meta && child(view, meta, 'ilst', 4);
    const covr = ilst && child(view, ilst, 'covr');
    const data = covr && child(view, covr, 'data');
    // data: its type and locale (8 bytes), then the picture
    const cover =
      data && data.size - data.header > 8
        ? new Blob([buffer.slice(data.start + data.header + 8, data.start + data.size)], { type: 'image/jpeg' })
        : undefined;
    return { frame, cover };
  } catch {
    return;
  }
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const send = async (url: string, init: RequestInit) => {
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response;
};

const patch = (url: string, body: unknown) =>
  send(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

type VideoAsset = {
  localDateTime?: string;
  exifInfo?: { dateTimeOriginal?: string | null; latitude?: number | null; longitude?: number | null };
};

const pad = (value: number) => String(Math.floor(value)).padStart(2, '0');

// "2015-11-07T12:22:53.000+08:00": the clip's wall clock time and its offset (upstream knows both once it read the clip)
const timeOf = ({ localDateTime, exifInfo }: VideoAsset) => {
  if (!localDateTime || !exifInfo?.dateTimeOriginal) {
    return;
  }
  const local = Date.parse(localDateTime);
  const minutes = Math.round((local - Date.parse(exifInfo.dateTimeOriginal)) / 60_000);
  const sign = minutes < 0 ? '-' : '+';
  const offset = `${sign}${pad(Math.abs(minutes) / 60)}:${pad(Math.abs(minutes) % 60)}`;
  return `${new Date(local).toISOString().slice(0, 23)}${offset}`;
};

// DJI_20151107122253_0009_D.MP4: the camera's clock when it started; the clip says the moment in UTC. Which is the
// wall clock depends on how the camera was set (server/src/n5/library/camera-time.ts, the same rule): name = moment +
// a real zone: the name in that zone; name = moment (zone left at UTC): the name in this computer's zone; else (the
// clock of the name was off): the moment, in this computer's zone. Always with an offset: without one, upstream fills
// in the server's zone when it writes the sidecar.
const DJI_TIME = /^DJI_(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})_/;
const REAL_OFFSETS = [
  ...Array.from({ length: 25 }, (_, index) => (index - 12) * 60),
  -570,
  -210,
  210,
  270,
  330,
  345,
  390,
  525,
  570,
  630,
];

const cameraTimeOf = (name: string) => {
  const match = DJI_TIME.exec(name);
  return match ? `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}.000` : undefined;
};

export const withOffset = (time: string, minutes: number) => {
  const sign = minutes < 0 ? '-' : '+';
  return `${time}${sign}${pad(Math.abs(minutes) / 60)}:${pad(Math.abs(minutes) % 60)}`;
};

const here = (time: string) => -new Date(time).getTimezoneOffset();

// the capture time to write for a DJI clip's photo, from its name and the moment the clip says
export const cameraDateTime = (name: string, moment?: string | null) => {
  const time = cameraTimeOf(name);
  if (!time) {
    return;
  }
  if (!moment) {
    return withOffset(time, here(time));
  }
  const minutes = (Date.parse(`${time}Z`) - Date.parse(moment)) / 60_000;
  const real = REAL_OFFSETS.find((offset) => Math.abs(minutes - offset) <= 2);
  if (real === 0) {
    return withOffset(time, here(time));
  }
  if (real !== undefined) {
    return withOffset(time, real);
  }
  const at = new Date(moment);
  const offset = -at.getTimezoneOffset();
  return withOffset(new Date(at.getTime() + offset * 60_000).toISOString().slice(0, 23), offset);
};

// the time and place of the clip for its photo; upstream reads a clip a little after it was uploaded
const waitForTimeAndPlace = async (videoId: string, pollMs: number, waitMs: number) => {
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    const response = await fetch(`/api/assets/${videoId}`);
    if (response.ok) {
      const video = (await response.json()) as VideoAsset;
      const dateTimeOriginal = timeOf(video);
      if (dateTimeOriginal) {
        const { latitude, longitude } = video.exifInfo ?? {};
        return {
          dateTimeOriginal,
          place: typeof latitude === 'number' && typeof longitude === 'number' ? { latitude, longitude } : {},
          // the moment the clip says (UTC)
          moment: video.exifInfo?.dateTimeOriginal ?? undefined,
        };
      }
    }
    await sleep(pollMs);
  }
};

// the clip is already in the photo library: its marked frame becomes the photo of a live photo
export const linkLivePhoto = async (
  videoId: string,
  file: File,
  frame: number,
  { pollMs = 2000, waitMs = 60_000 }: { pollMs?: number; waitMs?: number } = {},
) => {
  const frameResponse = await send(`/api/n5/assets/${videoId}/frame?index=${frame}`, {});
  const picture = await frameResponse.blob();

  const time = new Date(file.lastModified).toISOString();
  const form = new FormData();
  form.append('fileCreatedAt', time);
  form.append('fileModifiedAt', time);
  form.append('isFavorite', 'false');
  const name = `${file.name.replace(/\.[^.]+$/, '')}.JPG`;
  form.append('assetData', new File([picture], name, { type: 'image/jpeg' }), name);
  const uploaded = await send('/api/assets', { method: 'POST', body: form });
  const { id: stillId } = (await uploaded.json()) as { id: string };

  // upstream hides the clip and shows the photo, moving when you look at it
  await patch(`/api/assets/${stillId}`, { livePhotoVideoId: videoId });

  const clip = await waitForTimeAndPlace(videoId, pollMs, waitMs);
  const dateTimeOriginal = cameraDateTime(file.name, clip?.moment) ?? clip?.dateTimeOriginal;
  if (dateTimeOriginal) {
    await patch(`/api/assets/${stillId}`, { dateTimeOriginal, ...clip?.place });
  }
  return stillId;
};
