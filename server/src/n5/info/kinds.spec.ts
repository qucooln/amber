import { assetKinds, isSmartAlbum } from 'src/n5/info/kinds.js';

const base = { type: 'IMAGE', originalFileName: 'IMG_0001.HEIC', make: 'Apple', live: false, albums: [] as string[] };

describe('assetKinds', () => {
  it('is a photo when nothing says more', () => {
    expect(assetKinds(base)).toEqual(['photo']);
  });

  it('reads the iCloud smart albums the photo is in', () => {
    expect(assetKinds({ ...base, albums: ['截屏'] })).toEqual(['screenshot']);
    expect(assetKinds({ ...base, albums: ['人像', '旅行'] })).toEqual(['portrait']);
    expect(assetKinds({ ...base, albums: ['全景照片'] })).toEqual(['panorama']);
    expect(assetKinds({ ...base, type: 'VIDEO', albums: ['视频', '慢动作'] })).toEqual(['slomo']);
    expect(assetKinds({ ...base, type: 'VIDEO', albums: ['延时摄影'] })).toEqual(['timelapse']);
  });

  it('takes a PNG with no camera for a screenshot', () => {
    expect(assetKinds({ ...base, originalFileName: 'IMG_9111.PNG', make: null })).toEqual(['screenshot']);
  });

  it('knows a live photo, a video, a raw and a screen recording by themselves', () => {
    expect(assetKinds({ ...base, live: true })).toEqual(['live']);
    expect(assetKinds({ ...base, type: 'VIDEO', originalFileName: 'IMG_0002.MOV' })).toEqual(['video']);
    expect(assetKinds({ ...base, originalFileName: 'DSCF0001.RAF', make: 'FUJIFILM' })).toEqual(['raw']);
    expect(assetKinds({ ...base, type: 'VIDEO', originalFileName: 'RPReplay_Final1.MP4', make: null })).toEqual([
      'screenRecording',
    ]);
  });

  it('keeps more than one when they are both true, the most telling first', () => {
    expect(assetKinds({ ...base, live: true, albums: ['人像', '实况照片'] })).toEqual(['portrait', 'live']);
  });
});

describe('isSmartAlbum', () => {
  it('is one of the albums the iCloud sync makes from its smart albums', () => {
    expect(isSmartAlbum('截屏')).toBe(true);
    expect(isSmartAlbum('个人收藏')).toBe(true);
    expect(isSmartAlbum('Traveling / 2015.07雾松岭')).toBe(false);
  });
});
