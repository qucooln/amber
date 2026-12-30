import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { copyVerified } from 'src/n5/project/project-copy.js';

const sha1 = (data: Buffer | string) => createHash('sha1').update(data).digest();

describe('copyVerified', () => {
  let dir: string;
  let source: string;
  const content = Buffer.from('clip '.repeat(10_000));

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'n5-copy-'));
    source = path.join(dir, 'original.MP4');
    await writeFile(source, content);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('copies into place, making the folders, and says how big it was and its checksum', async () => {
    const target = path.join(dir, 'project', '素材', '2015-10-18', 'original.MP4');
    const progress: number[] = [];

    const result = await copyVerified(source, target, {
      onProgress: (bytes) => {
        progress.push(bytes);
      },
    });

    expect(await readFile(target)).toEqual(content);
    expect(result).toEqual({ size: content.length, checksum: sha1(content) });
    expect(progress.at(-1)).toBe(content.length);
    expect(await readdir(path.dirname(target))).toEqual(['original.MP4']);
  });

  it('accepts the original when it matches the checksum the photo library has', async () => {
    const target = path.join(dir, 'copy.MP4');
    await expect(copyVerified(source, target, { expected: sha1(content) })).resolves.toMatchObject({
      size: content.length,
    });
  });

  it('refuses an original that is not what the photo library says, leaving nothing behind', async () => {
    const target = path.join(dir, 'copy.MP4');

    await expect(copyVerified(source, target, { expected: sha1('something else') })).rejects.toThrow('source-mismatch');
    expect(await readdir(dir)).toEqual(['original.MP4']);
  });

  it('never overwrites a file that has the name already', async () => {
    const target = path.join(dir, 'taken.MP4');
    await writeFile(target, 'mine');

    await expect(copyVerified(source, target)).rejects.toThrow(/EEXIST/);
    expect(await readFile(target, 'utf8')).toBe('mine');
    const names = await readdir(dir);
    expect(names.toSorted()).toEqual(['original.MP4', 'taken.MP4']);
  });

  it('stops when cancelled, leaving nothing behind', async () => {
    const target = path.join(dir, 'copy.MP4');
    const controller = new AbortController();
    controller.abort();

    await expect(copyVerified(source, target, { signal: controller.signal })).rejects.toThrow();
    expect(await readdir(dir)).toEqual(['original.MP4']);
  });

  it('replaces a half written copy left over from before', async () => {
    const target = path.join(dir, 'copy.MP4');
    await writeFile(`${target}.n5part`, 'half');

    await copyVerified(source, target);

    expect(await readFile(target)).toEqual(content);
    const names = await readdir(dir);
    expect(names.toSorted()).toEqual(['copy.MP4', 'original.MP4']);
  });
});
