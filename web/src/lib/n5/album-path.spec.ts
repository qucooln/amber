import {
  allFolderPaths,
  folderOf,
  joinAlbumName,
  leafOf,
  moveAlbumName,
  normalizeFolderPath,
  renameFolderInName,
} from './album-path.ts';

describe('album paths', () => {
  it('splits an album name into its folder path and its own name', () => {
    expect(folderOf('Events / 2018.3聚会 / 聚会当天')).toBe('Events / 2018.3聚会');
    expect(leafOf('Events / 2018.3聚会 / 聚会当天')).toBe('聚会当天');
    expect(folderOf('Vlogs')).toBe('');
    expect(leafOf('Vlogs')).toBe('Vlogs');
    expect(leafOf('AC/DC')).toBe('AC/DC');
  });

  it('joins a folder path and a name', () => {
    expect(joinAlbumName('Traveling', '2020.12北国')).toBe('Traveling / 2020.12北国');
    expect(joinAlbumName('', 'Vlogs')).toBe('Vlogs');
  });

  it('accepts folder paths typed with or without spaces around the slashes', () => {
    expect(normalizeFolderPath(' 旅行/冰岛 ')).toBe('旅行 / 冰岛');
    expect(normalizeFolderPath('旅行 /  / 冰岛/')).toBe('旅行 / 冰岛');
    expect(normalizeFolderPath('  ')).toBe('');
  });

  it('moves an album into another folder or to the top level, keeping its own name', () => {
    expect(moveAlbumName('Traveling / 2020.12北国', '旅行/亚洲')).toBe('旅行 / 亚洲 / 2020.12北国');
    expect(moveAlbumName('Traveling / 2020.12北国', '')).toBe('2020.12北国');
    expect(moveAlbumName('Vlogs', 'Events')).toBe('Events / Vlogs');
  });

  it('renames a folder for the albums inside it and its subfolders only', () => {
    expect(renameFolderInName('Events / 2018.3聚会 / 聚会当天', 'Events', '活动')).toBe('活动 / 2018.3聚会 / 聚会当天');
    expect(renameFolderInName('Events / 2018.3聚会 / 聚会当天', 'Events / 2018.3聚会', 'Events / 聚会')).toBe(
      'Events / 聚会 / 聚会当天',
    );
    expect(renameFolderInName('Events 2 / x', 'Events', '活动')).toBeNull();
    expect(renameFolderInName('Events', 'Events', '活动')).toBeNull();
  });

  it('lists every folder, including the ones that only contain folders', () => {
    expect(allFolderPaths(['Events / 2018.3聚会 / 聚会当天', 'Traveling / 2020.12北国', 'Vlogs'])).toEqual([
      'Events',
      'Events / 2018.3聚会',
      'Traveling',
    ]);
  });
});
