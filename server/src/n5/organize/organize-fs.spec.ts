import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { dropOldNames, linkAll, moveFolder, pathExists } from 'src/n5/organize/organize-fs.js';

describe('organize-fs', () => {
  let dir: string;
  const at = (...parts: string[]) => path.join(dir, ...parts);
  const pairs = () => [
    { from: at('a', 'DJI_0001.MP4'), to: at('b', 'DJI_0001.MP4') },
    { from: at('a', 'DJI_0001.LRF'), to: at('b', 'DJI_0001.LRF') },
  ];

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'n5-organize-'));
    await mkdir(at('a'));
    await mkdir(at('b'));
    await writeFile(at('a', 'DJI_0001.MP4'), 'clip');
    await writeFile(at('a', 'DJI_0001.LRF'), 'proxy');
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  describe('linkAll + dropOldNames (moving a file and its companions)', () => {
    it('gives every file a second name in the target, then drops the old names', async () => {
      await linkAll(pairs());

      // both names, one file
      const [oldName, newName] = await Promise.all([stat(at('a', 'DJI_0001.MP4')), stat(at('b', 'DJI_0001.MP4'))]);
      expect(oldName.ino).toBe(newName.ino);

      await dropOldNames(pairs());

      expect(await pathExists(at('a', 'DJI_0001.MP4'))).toBe(false);
      expect(await pathExists(at('a', 'DJI_0001.LRF'))).toBe(false);
      expect(await readFile(at('b', 'DJI_0001.MP4'), 'utf8')).toBe('clip');
      expect(await readFile(at('b', 'DJI_0001.LRF'), 'utf8')).toBe('proxy');
    });

    it('never replaces a file that is already there, and undoes the links it made', async () => {
      await writeFile(at('b', 'DJI_0001.LRF'), 'someone else');

      await expect(linkAll(pairs())).rejects.toMatchObject({ code: 'EEXIST' });

      expect(await pathExists(at('b', 'DJI_0001.MP4'))).toBe(false);
      expect(await readFile(at('b', 'DJI_0001.LRF'), 'utf8')).toBe('someone else');
      expect(await readFile(at('a', 'DJI_0001.MP4'), 'utf8')).toBe('clip');
    });

    it('refuses to drop a name that is not a second name of the same file', async () => {
      await writeFile(at('b', 'DJI_0001.MP4'), 'a different file');

      await expect(dropOldNames([{ from: at('a', 'DJI_0001.MP4'), to: at('b', 'DJI_0001.MP4') }])).rejects.toThrow(
        /not the same file/,
      );
      expect(await readFile(at('a', 'DJI_0001.MP4'), 'utf8')).toBe('clip');
    });

    it('fails when the source is gone (moved away meanwhile)', async () => {
      await rm(at('a', 'DJI_0001.MP4'));

      await expect(linkAll(pairs())).rejects.toMatchObject({ code: 'ENOENT' });
      expect(await pathExists(at('b', 'DJI_0001.LRF'))).toBe(false);
    });
  });

  describe('moveFolder', () => {
    it('moves a whole folder in one step', async () => {
      await moveFolder(at('a'), at('b', 'a'));

      expect(await readFile(at('b', 'a', 'DJI_0001.MP4'), 'utf8')).toBe('clip');
      expect(await pathExists(at('a'))).toBe(false);
    });

    it('never replaces a folder that is already there, even an empty one', async () => {
      await mkdir(at('b', 'a'));

      await expect(moveFolder(at('a'), at('b', 'a'))).rejects.toMatchObject({ code: 'EEXIST' });
      expect(await pathExists(at('a', 'DJI_0001.MP4'))).toBe(true);
    });
  });
});
