import { liveClip, normalClip } from '#test/unit/n5/mp4.ts';
import { classifyCard, findLivePhotos, groupByDay, shotDay } from './card-files.ts';

const at = (iso: string) => new Date(iso).getTime();
const cardFile = (
  name: string,
  { size = 10, modified = at('2015-11-07T10:30:00'), path = `DCIM/DJI_001/${name}` } = {},
) => {
  const file = new File(['x'.repeat(size)], name, { lastModified: modified });
  Object.defineProperty(file, 'webkitRelativePath', { value: path });
  return file;
};

describe('shotDay', () => {
  it('reads the day from a DJI file name', () => {
    expect(shotDay(cardFile('DJI_20151106233000_0001_D.MP4', { modified: at('2015-11-07T00:05:00') }))).toBe(
      '2015-11-06',
    );
  });

  it('takes the day the file was last changed on the card otherwise (local time)', () => {
    expect(shotDay(cardFile('IMG_0042.MOV', { modified: at('2015-11-05T23:59:00') }))).toBe('2015-11-05');
  });
});

describe('classifyCard', () => {
  it('sorts videos to footage and photos to the library, and skips proxies and other files', () => {
    const card = classifyCard([
      cardFile('DJI_20151107103000_0001_D.MP4'),
      cardFile('DJI_20151107103000_0001_D.LRF'),
      cardFile('DJI_20151107104000_0002_D.JPG'),
      cardFile('IMG_0001.HEIC'),
      cardFile('clip.mov'),
      cardFile('raw.DNG'),
      cardFile('notes.txt'),
    ]);

    expect(card.videos.map(({ file }) => file.name)).toEqual(['DJI_20151107103000_0001_D.MP4', 'clip.mov']);
    expect(card.photos.map(({ file }) => file.name)).toEqual([
      'DJI_20151107104000_0002_D.JPG',
      'IMG_0001.HEIC',
      'raw.DNG',
    ]);
    expect(card.proxies).toBe(1);
    expect(card.other).toBe(1);
    expect(card.videos[0].day).toBe('2015-11-07');
  });

  it('leaves out hidden and system files without counting them', () => {
    const card = classifyCard([
      cardFile('.DS_Store'),
      cardFile('._DJI_0001.MP4'),
      cardFile('IndexerVolumeGuid', { path: 'F/System Volume Information/IndexerVolumeGuid' }),
      cardFile('DJI_0001.MP4', { path: 'F/.Trashes/501/DJI_0001.MP4' }),
      cardFile('DJI_0002.MP4'),
    ]);

    expect(card.videos.map(({ file }) => file.name)).toEqual(['DJI_0002.MP4']);
    expect(card.other).toBe(0);
  });
});

describe('groupByDay', () => {
  it('groups the clips by day, newest day first, with their size', () => {
    const { videos } = classifyCard([
      cardFile('DJI_20151106090000_0001_D.MP4', { size: 3 }),
      cardFile('DJI_20151107090000_0003_D.MP4', { size: 5 }),
      cardFile('DJI_20151107080000_0002_D.MP4', { size: 7 }),
    ]);

    expect(groupByDay(videos).map(({ day, items, bytes }) => [day, items.map(({ file }) => file.name), bytes])).toEqual(
      [
        ['2015-11-07', ['DJI_20151107080000_0002_D.MP4', 'DJI_20151107090000_0003_D.MP4'], 12],
        ['2015-11-06', ['DJI_20151106090000_0001_D.MP4'], 3],
      ],
    );
  });
});

describe('findLivePhotos', () => {
  it('takes the clips a DJI Pocket marked as live photos out of the footage', async () => {
    const card = await findLivePhotos(
      classifyCard([
        liveClip('DJI_20151107122253_0009_D.MP4', 47),
        normalClip('DJI_20151107122831_0017_D.MP4'),
        new File(['x'], 'DJI_20151107124214_0028_D.JPG'),
      ]),
    );

    expect(card.videos.map(({ file }) => file.name)).toEqual(['DJI_20151107122831_0017_D.MP4']);
    expect(card.live.map(({ file, kind, frame, day }) => [file.name, kind, frame, day])).toEqual([
      ['DJI_20151107122253_0009_D.MP4', 'live', 47, '2015-11-07'],
    ]);
    expect(card.photos).toHaveLength(1);
  });
});
