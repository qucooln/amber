import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { link, mkdir, open, rm, unlink } from 'node:fs/promises';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { PART_SUFFIX } from 'src/n5/project/project-paths.js';

export type CopyResult = { size: number; checksum: Buffer };

export type CopyOptions = {
  signal?: AbortSignal;
  // the checksum the photo library has for the original (content sha1); left out for external files
  expected?: Buffer;
  onProgress?: (bytes: number) => void;
};

const sha1Of = async (file: string, signal?: AbortSignal) => {
  const hash = createHash('sha1');
  await pipeline(createReadStream(file), hash, { signal });
  return hash.digest();
};

// n5: copies a file into place without ever overwriting anything. It is written to <target>.n5part, flushed, read
// back and compared with what was read from the original, and only then linked in under its name (which fails if the
// name was taken meanwhile). A failure or a cancel leaves nothing behind.
export const copyVerified = async (source: string, target: string, options: CopyOptions = {}): Promise<CopyResult> => {
  const { signal, expected, onProgress } = options;
  const part = `${target}${PART_SUFFIX}`;
  await mkdir(path.dirname(target), { recursive: true });
  await rm(part, { force: true });
  const hash = createHash('sha1');
  let size = 0;
  const meter = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      hash.update(chunk);
      size += chunk.length;
      onProgress?.(size);
      done(null, chunk);
    },
  });
  try {
    await pipeline(createReadStream(source), meter, createWriteStream(part, { flags: 'wx' }), { signal });
    const handle = await open(part, 'r+');
    await handle.sync();
    await handle.close();
    const read = hash.digest();
    if (expected && !read.equals(expected)) {
      throw new Error('source-mismatch');
    }
    const copied = await sha1Of(part, signal);
    if (!copied.equals(read)) {
      throw new Error('copy-mismatch');
    }
    await link(part, target);
    await unlink(part);
    return { size, checksum: read };
  } catch (error) {
    await rm(part, { force: true });
    throw error;
  }
};
