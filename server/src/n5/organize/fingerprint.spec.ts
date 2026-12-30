import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { FINGERPRINT_CHUNK, fingerprintFile } from 'src/n5/organize/fingerprint.js';

const sha1 = (data: Buffer) => createHash('sha1').update(data).digest('hex');

describe('fingerprintFile', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'n5-fingerprint-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('is the size and the hashes of the first and the last MiB', async () => {
    const data = Buffer.alloc(3 * FINGERPRINT_CHUNK + 123);
    for (let index = 0; index < data.length; index++) {
      data[index] = (index * 31) % 251;
    }
    const file = path.join(dir, 'clip.MP4');
    await writeFile(file, data);

    await expect(fingerprintFile(file)).resolves.toEqual({
      size: data.length,
      head: sha1(data.subarray(0, FINGERPRINT_CHUNK)),
      tail: sha1(data.subarray(data.length - FINGERPRINT_CHUNK)),
    });
  });

  it('hashes the whole of a small file for both ends', async () => {
    const data = Buffer.from('a short clip');
    const file = path.join(dir, 'short.MP4');
    await writeFile(file, data);

    await expect(fingerprintFile(file)).resolves.toEqual({ size: data.length, head: sha1(data), tail: sha1(data) });
  });

  it('only looks at the size and the two ends', async () => {
    const a = Buffer.alloc(3 * FINGERPRINT_CHUNK, 1);
    const b = Buffer.from(a);
    b[Math.floor(b.length / 2)] = 2;
    await writeFile(path.join(dir, 'a'), a);
    await writeFile(path.join(dir, 'b'), b);

    // the same size and ends: a copy edited in the middle looks like the same clip (good enough for moves)
    expect(await fingerprintFile(path.join(dir, 'a'))).toEqual(await fingerprintFile(path.join(dir, 'b')));
  });
});
