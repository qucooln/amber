import { AssetType } from 'src/enum.js';
import {
  cleanProjectName,
  exportPath,
  isProjectFolderName,
  numberedPath,
  safeRelative,
  takenDay,
} from 'src/n5/project/project-paths.js';

describe('project paths', () => {
  describe('cleanProjectName', () => {
    it('keeps a normal name', () => {
      expect(cleanProjectName('青岚&白屿_201510')).toBe('青岚&白屿_201510');
    });

    it('replaces what a Windows folder name cannot have', () => {
      expect(cleanProjectName('剪辑 / 青岚: 第1版?')).toBe('剪辑 _ 青岚_ 第1版_');
    });

    it('drops trailing dots and spaces, and squeezes spaces', () => {
      expect(cleanProjectName('  旅行   vlog.. ')).toBe('旅行 vlog');
    });

    it('refuses empty, hidden and overlong names', () => {
      expect(cleanProjectName(' '.repeat(3))).toBeNull();
      expect(cleanProjectName('.hidden')).toBeNull();
      expect(cleanProjectName('a'.repeat(121))).toBeNull();
    });
  });

  it('tells project folders from the folders of the share itself', () => {
    expect(isProjectFolderName('Seashore_201509')).toBe(true);
    expect(isProjectFolderName('.@#local')).toBe(false);
    expect(isProjectFolderName('#recycle')).toBe(false);
    expect(isProjectFolderName('@eaDir')).toBe(false);
  });

  it('takes the day from the local time Immich stores', () => {
    expect(takenDay(new Date('2015-10-18T23:30:00.000Z'))).toBe('2015-10-18');
  });

  it('puts videos into 素材 and photos into 照片, by day, under their own name', () => {
    const localDateTime = new Date('2015-10-18T10:00:00.000Z');
    expect(
      exportPath({ type: AssetType.Video, localDateTime, originalFileName: 'DJI_20151018100000_0001_D.MP4' }),
    ).toBe('素材/2015-10-18/DJI_20151018100000_0001_D.MP4');
    expect(exportPath({ type: AssetType.Image, localDateTime, originalFileName: 'IMG_9387.HEIC' })).toBe(
      '照片/2015-10-18/IMG_9387.HEIC',
    );
  });

  it('numbers a name that is taken, keeping the extension', () => {
    expect(numberedPath('素材/2015-10-18/IMG_1234.MOV', 1)).toBe('素材/2015-10-18/IMG_1234.MOV');
    expect(numberedPath('素材/2015-10-18/IMG_1234.MOV', 2)).toBe('素材/2015-10-18/IMG_1234 (2).MOV');
  });

  it('accepts only plain paths inside the project', () => {
    expect(safeRelative('素材/2015-10-18/a.MP4')).toBe('素材/2015-10-18/a.MP4');
    expect(safeRelative(String.raw`素材\2015-10-18\a.MP4`)).toBe('素材/2015-10-18/a.MP4');
    expect(safeRelative('../Seashore_201509/x.MP4')).toBeNull();
    expect(safeRelative('素材/../../x')).toBeNull();
    expect(safeRelative('/etc/passwd')).toBeNull();
    expect(safeRelative('.n5-project')).toBeNull();
  });
});
