// n5: what is on a memory card, as the browser's folder picker hands it over
import { readLiveInfo } from './live-photo.ts';

export type CardItem = {
  file: File;
  // live: a camera's live photo (a short clip and the number of the frame that is the photo)
  kind: 'video' | 'photo' | 'live';
  // the day it was shot (YYYY-MM-DD), to group the clips by
  day: string;
  // live photos: the frame that is the photo, and the camera's own cover picture
  frame?: number;
  cover?: Blob;
};

export type CardContents = {
  videos: CardItem[];
  // clips the camera marked as live photos (found by findLivePhotos)
  live: CardItem[];
  photos: CardItem[];
  // DJI's low resolution copies for the phone app (.LRF): the MP4 next to it is the clip; they make its preview
  proxies: number;
  proxyFiles: Map<string, File>;
  // anything else we leave on the card
  other: number;
};

const VIDEO = new Set(['mp4', 'mov', 'm4v', 'mts', 'm2ts', 'avi', 'mkv', 'insv']);
const PHOTO = new Set([
  'jpg',
  'jpeg',
  'heic',
  'heif',
  'png',
  'webp',
  'avif',
  'gif',
  'tif',
  'tiff',
  'dng',
  'arw',
  'cr2',
  'cr3',
  'nef',
  'nrw',
  'orf',
  'raf',
  'rw2',
  'pef',
  'srw',
]);
const PROXY = new Set(['lrf']);
// folders the system keeps on a card
const SYSTEM_FOLDERS = new Set(['System Volume Information', '$RECYCLE.BIN']);

export const extensionOf = (name: string) => name.slice(name.lastIndexOf('.') + 1).toLowerCase();

// DJI_20151107121559_0001_D.MP4 and DJI_20151107121559_0001_D.LRF: the same clip
export const stemOf = (name: string) => name.slice(0, name.lastIndexOf('.')).toLowerCase();

// photos the browser cannot show (a placeholder says RAW instead)
const RAW = new Set(['dng', 'arw', 'cr2', 'cr3', 'nef', 'nrw', 'orf', 'raf', 'rw2', 'pef', 'srw']);
export const isRaw = (name: string) => RAW.has(extensionOf(name));

const pad = (value: number) => String(value).padStart(2, '0');

// DJI_20151107103000_0001_D.MP4: the time the clip was started, in the camera's clock
const DJI_NAME = /^DJI_(\d{4})(\d{2})(\d{2})\d{6}_/;

export const shotDay = (file: File) => {
  const match = DJI_NAME.exec(file.name);
  if (match) {
    return `${match[1]}-${match[2]}-${match[3]}`;
  }
  const date = new Date(file.lastModified);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

// hidden files (.DS_Store, ._ copies, .Trashes) and system folders are not shown, not even counted
export const SYSTEM = SYSTEM_FOLDERS;

const isHidden = (file: File) => {
  const parts = (file.webkitRelativePath || file.name).split('/');
  return parts.some((part) => part.startsWith('.') || SYSTEM_FOLDERS.has(part));
};

export const classifyCard = (files: File[]): CardContents => {
  const card: CardContents = { videos: [], live: [], photos: [], proxies: 0, proxyFiles: new Map(), other: 0 };
  for (const file of files) {
    if (isHidden(file)) {
      continue;
    }
    const extension = extensionOf(file.name);
    if (VIDEO.has(extension)) {
      card.videos.push({ file, kind: 'video', day: shotDay(file) });
    } else if (PHOTO.has(extension)) {
      card.photos.push({ file, kind: 'photo', day: shotDay(file) });
    } else if (PROXY.has(extension)) {
      card.proxies++;
      card.proxyFiles.set(stemOf(file.name), file);
    } else {
      card.other++;
    }
  }
  return card;
};

export type DayGroup = { day: string; items: CardItem[]; bytes: number };

// newest day first; in a day, by name (DJI names sort by time)
export const groupByDay = (items: CardItem[]): DayGroup[] => {
  const byDay = new Map<string, CardItem[]>();
  for (const item of items) {
    byDay.set(item.day, [...(byDay.get(item.day) ?? []), item]);
  }
  return [...byDay]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([day, dayItems]) => ({
      day,
      items: [...dayItems].sort((a, b) => a.file.name.localeCompare(b.file.name)),
      bytes: dayItems.reduce((sum, { file }) => sum + file.size, 0),
    }));
};

// the clips a camera marked as live photos become live photos (the photo is their marked frame)
export const findLivePhotos = async (card: CardContents): Promise<CardContents> => {
  const infos = await Promise.all(card.videos.map(({ file }) => readLiveInfo(file)));
  const videos: CardItem[] = [];
  const live: CardItem[] = [...card.live];
  for (const [index, item] of card.videos.entries()) {
    const info = infos[index];
    if (info) {
      live.push({ ...item, kind: 'live', frame: info.frame, cover: info.cover });
    } else {
      videos.push(item);
    }
  }
  return { ...card, videos, live };
};
