import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { removeTemp, tempPathFor } from 'src/n5/media/replace-file.js';

describe('replacing a file by renaming over it', () => {
  it('writes beside the final file, hidden, with the same extension', () => {
    const temp = tempPathFor('/data/thumbs/u/ab/cd/asset_preview.jpeg');

    expect(path.dirname(temp)).toBe('/data/thumbs/u/ab/cd');
    expect(path.basename(temp)).toMatch(/^\.[0-9a-f-]{36}\.n5tmp\.jpeg$/);
    expect(tempPathFor('/x/a.webp')).not.toBe(tempPathFor('/x/a.webp'));
  });

  it('removes what is left, quietly when it is not there', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'n5-replace-'));
    const left = path.join(dir, 'left.jpeg');
    await writeFile(left, 'x');

    await removeTemp([left, path.join(dir, 'never-made.webp')]);

    expect(await readdir(dir)).toEqual([]);
    await rm(dir, { recursive: true, force: true });
  });
});
