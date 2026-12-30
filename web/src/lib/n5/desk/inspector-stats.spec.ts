import { rgbaToThumbHash } from 'thumbhash';
import { peopleInPhotos, photoTones } from './inspector-stats.ts';

const hash = (r: number, g: number, b: number) =>
  btoa(String.fromCodePoint(...rgbaToThumbHash(1, 1, new Uint8Array([r, g, b, 255]))));

describe('inspector statistics', () => {
  it('combines similar hues in spectrum order and skips absent or damaged thumbnails', () => {
    const tones = photoTones([
      { id: 'blue', thumbhash: hash(0, 0, 255) },
      { id: 'broken', thumbhash: '??' },
      { id: 'red', thumbhash: hash(255, 0, 0) },
      { id: 'missing' },
      { id: 'red2', thumbhash: hash(230, 0, 20) },
      { id: 'gray', thumbhash: hash(140, 140, 140) },
    ]);
    expect(tones.map(({ id, count }) => [id, count])).toEqual([
      ['red', 2],
      ['blue', 1],
      ['gray', 1],
    ]);
  });

  it('counts visible named people once per asset and sorts by number of photos', () => {
    const lin = { id: 'lin', name: '林' };
    const rain = { id: 'rain', name: '小明' };
    const hidden = { id: 'other', name: 'Other', isHidden: true };
    expect(
      peopleInPhotos([
        { people: [rain, lin, lin, hidden] },
        {},
        { people: [lin, { id: 'x', name: ' ' }, { id: 'y', name: null }] },
      ]),
    ).toEqual([
      { person: lin, count: 2 },
      { person: rain, count: 1 },
    ]);
  });
});
