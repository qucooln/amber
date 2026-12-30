import { createHash } from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import { copyFile, link, mkdir, rm, unlink } from 'node:fs/promises';
import path from 'node:path';

const PART_SUFFIX = '.n5part';

// n5: the sha1 of a file's content (what upstream keeps as the checksum of what is uploaded)
export const sha1File = async (file: string, signal?: AbortSignal) => {
  const hash = createHash('sha1');
  for await (const chunk of createReadStream(file, { signal, highWaterMark: 1 << 20 })) {
    hash.update(chunk as Buffer);
  }
  return hash.digest();
};

// a copy that is the same as what was planned, or nothing: a clone of the file where the disk can (btrfs: instant, no
// extra room, the two stay separate files), else a plain copy; read again and checked; never over another file
export const cloneVerified = async (source: string, target: string, expected: Buffer, signal?: AbortSignal) => {
  await mkdir(path.dirname(target), { recursive: true });
  const part = `${target}${PART_SUFFIX}`;
  await rm(part, { force: true });
  try {
    await copyFile(source, part, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
    signal?.throwIfAborted();
    const actual = await sha1File(part, signal);
    if (!actual.equals(expected)) {
      throw new Error('copy-mismatch');
    }
    await link(part, target);
    await unlink(part);
  } catch (error) {
    await rm(part, { force: true });
    throw error;
  }
};
