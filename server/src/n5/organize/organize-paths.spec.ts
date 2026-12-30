import { companionsOf, isSameOrInside, renamedFile, rootOf, validateName } from 'src/n5/organize/organize-paths.js';

describe('validateName', () => {
  it.each(['青岚&白屿_201510', '日落', 'DJI_0001.MP4', 'a'.repeat(80)])('accepts %s', (name) => {
    expect(validateName(name)).toBeNull();
  });

  it.each([
    ['empty', '  '],
    ['a slash', 'a/b'],
    ['a backslash', String.raw`a\b`],
    ['the parent folder', '..'],
    ['the folder itself', '.'],
    ['a hidden name (the scan skips it)', '.secret'],
    ['a NAS system folder', '@eaDir'],
    ['the fnOS recycle bin', '.@#local'],
    ['a recycle bin', '#recycle'],
    ['too long', '素'.repeat(100)],
  ])('refuses %s', (_, name) => {
    expect(validateName(name)).toBe('invalid-name');
  });
});

describe('rootOf / isSameOrInside', () => {
  const roots = ['/footage/video', '/footage/drone'];

  it('finds the footage folder a path is in', () => {
    expect(rootOf(roots, '/footage/video/青岚/a.MP4')).toBe('/footage/video');
    expect(rootOf(roots, '/footage/drone')).toBe('/footage/drone');
    expect(rootOf(roots, '/footage/video2/a.MP4')).toBeUndefined();
    expect(rootOf(roots, '/footage/video/../secret')).toBeUndefined();
  });

  it('tells whether a path is a folder or inside it', () => {
    expect(isSameOrInside('/footage/video/a', '/footage/video/a')).toBe(true);
    expect(isSameOrInside('/footage/video/a', '/footage/video/a/b')).toBe(true);
    expect(isSameOrInside('/footage/video/a', '/footage/video/ab')).toBe(false);
  });
});

describe('companionsOf', () => {
  it('finds the files that belong to a clip', () => {
    const siblings = [
      'DJI_0001.MP4',
      'DJI_0001.LRF',
      'DJI_0001.SRT',
      'DJI_0001.MP4.xmp',
      'DJI_0001.xmp',
      'DJI_0002.MP4',
      'DJI_0002.LRF',
      'DJI_00011.LRF',
    ];

    expect(companionsOf('DJI_0001.MP4', siblings).toSorted()).toEqual([
      'DJI_0001.LRF',
      'DJI_0001.MP4.xmp',
      'DJI_0001.SRT',
      'DJI_0001.xmp',
    ]);
  });

  it('matches companions in any letter case, and never another clip', () => {
    expect(companionsOf('clip.mov', ['clip.mov', 'clip.lrf', 'CLIP.SRT', 'clip.MP4']).toSorted()).toEqual([
      'CLIP.SRT',
      'clip.lrf',
    ]);
  });
});

describe('renamedFile', () => {
  it('keeps the extension', () => {
    expect(renamedFile('DJI_0001.MP4', '日落')).toBe('日落.MP4');
    expect(renamedFile('DJI_0001.MP4', '日落.MP4')).toBe('日落.MP4');
    expect(renamedFile('DJI_0001.MP4', '日落.mp4')).toBe('日落.mp4');
  });

  it('renames a companion the same way', () => {
    expect(renamedFile('DJI_0001.LRF', '日落', 'DJI_0001.MP4')).toBe('日落.LRF');
    expect(renamedFile('DJI_0001.MP4.xmp', '日落', 'DJI_0001.MP4')).toBe('日落.MP4.xmp');
  });
});
