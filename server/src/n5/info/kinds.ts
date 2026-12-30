// n5: what kind of picture it is, beyond upstream's image / video
// / live. From the iCloud smart albums it is in (when a sync has made albums of them), else
// from the file itself: a PNG with no camera is a screenshot, a raw by its extension, a screen recording by its name.
// The most telling first; «photo» or «video» only when nothing says more.
export type AssetKind =
  | 'screenshot'
  | 'screenRecording'
  | 'panorama'
  | 'portrait'
  | 'slomo'
  | 'timelapse'
  | 'burst'
  | 'animated'
  | 'raw'
  | 'live'
  | 'video'
  | 'photo';

// the sync's names for iCloud's smart albums (its SMART), and what each says
const SMART: Record<string, AssetKind | null> = {
  截屏: 'screenshot',
  全景照片: 'panorama',
  人像: 'portrait',
  慢动作: 'slomo',
  延时摄影: 'timelapse',
  连拍快照: 'burst',
  动图: 'animated',
  实况照片: 'live',
  视频: 'video',
  个人收藏: null,
};
const ORDER: AssetKind[] = [
  'screenshot',
  'screenRecording',
  'panorama',
  'portrait',
  'slomo',
  'timelapse',
  'burst',
  'animated',
  'raw',
  'live',
];
const RAW = /\.(dng|arw|raf|cr2|cr3|nef|orf|rw2|pef|srw)$/i;

export const isSmartAlbum = (name: string) => name in SMART;

export type KindFacts = {
  type: string;
  originalFileName: string;
  make: string | null;
  live: boolean;
  albums: string[];
};

export const assetKinds = ({ type, originalFileName, make, live, albums }: KindFacts): AssetKind[] => {
  const kinds = new Set<AssetKind>();
  for (const album of albums) {
    const kind = SMART[album];
    if (kind) {
      kinds.add(kind);
    }
  }
  if (live) {
    kinds.add('live');
  }
  if (RAW.test(originalFileName)) {
    kinds.add('raw');
  }
  if (!make && /\.png$/i.test(originalFileName)) {
    kinds.add('screenshot');
  }
  if (type === 'VIDEO' && /^RPReplay/i.test(originalFileName)) {
    kinds.add('screenRecording');
  }
  const telling = ORDER.filter((kind) => kinds.has(kind));
  if (telling.length > 0) {
    return telling;
  }
  return [type === 'VIDEO' ? 'video' : 'photo'];
};
