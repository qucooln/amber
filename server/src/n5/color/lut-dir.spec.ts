import { LUT_DIR, isSafeLutName, listLutNames, lutPath } from 'src/n5/color/lut-dir.js';
import { StorageRepository } from 'src/repositories/storage.repository.js';

describe('LUT folder', () => {
  it('keeps LUTs in one sub folder per color profile', () => {
    expect(LUT_DIR).toBe('/data/n5/luts');
    expect(lutPath('dji-dlog', 'DJI V2.0 size33.cube')).toBe('/data/n5/luts/dji-dlog/DJI V2.0 size33.cube');
  });

  it.each(['../x.cube', 'a/b.cube', String.raw`a\b.cube`, '.cube', '.hidden.cube', 'x.txt', '', 'x.cube/'])(
    'refuses the file name %j',
    (name) => {
      expect(isSafeLutName(name)).toBe(false);
      expect(lutPath('dji-dlog', name)).toBeNull();
    },
  );

  it('refuses unknown profiles', () => {
    expect(lutPath('../../etc' as never, 'x.cube')).toBeNull();
  });

  it('lists the LUTs of a profile by name, ignoring other files', async () => {
    const storage = { readdir: vi.fn().mockResolvedValue(['V2.cube', 'notes.txt', '.DS_Store', 'V1.cube']) };

    await expect(listLutNames(storage as unknown as StorageRepository, 'dji-dlog')).resolves.toEqual([
      'V1.cube',
      'V2.cube',
    ]);
    expect(storage.readdir).toHaveBeenCalledWith('/data/n5/luts/dji-dlog');
  });

  it('has no LUTs when the folder does not exist', async () => {
    const storage = { readdir: vi.fn().mockRejectedValue(Object.assign(new Error('missing'), { code: 'ENOENT' })) };

    await expect(listLutNames(storage as unknown as StorageRepository, 'apple-log')).resolves.toEqual([]);
  });
});
