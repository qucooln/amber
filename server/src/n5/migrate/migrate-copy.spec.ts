import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { cloneVerified, sha1File } from 'src/n5/migrate/migrate-copy.js';

const sha1 = (text: string) => createHash('sha1').update(text).digest();

describe('copying a clip into the photo library', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'n5-migrate-'));
    await writeFile(path.join(dir, 'clip.MP4'), 'a clip');
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('reads the sha1 of a file', async () => {
    await expect(sha1File(path.join(dir, 'clip.MP4'))).resolves.toEqual(sha1('a clip'));
  });

  it('makes a copy that is checked against the plan', async () => {
    const target = path.join(dir, 'upload', 'ab', 'cd', 'abcd.MP4');

    await cloneVerified(path.join(dir, 'clip.MP4'), target, sha1('a clip'));

    expect(await readFile(target, 'utf8')).toBe('a clip');
    expect(await readdir(path.dirname(target))).toEqual(['abcd.MP4']);
  });

  it('leaves nothing when the clip is not what was planned', async () => {
    const target = path.join(dir, 'upload', 'x.MP4');

    await expect(cloneVerified(path.join(dir, 'clip.MP4'), target, sha1('another clip'))).rejects.toThrow(
      'copy-mismatch',
    );
    expect(await readdir(path.join(dir, 'upload'))).toEqual([]);
  });

  it('never replaces a file', async () => {
    const target = path.join(dir, 'taken.MP4');
    await writeFile(target, 'something else');

    await expect(cloneVerified(path.join(dir, 'clip.MP4'), target, sha1('a clip'))).rejects.toThrow();
    expect(await readFile(target, 'utf8')).toBe('something else');
    const files = await readdir(dir);
    expect(new Set(files)).toEqual(new Set(['clip.MP4', 'taken.MP4']));
  });
});
