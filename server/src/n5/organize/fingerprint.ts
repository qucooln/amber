import { createHash } from 'node:crypto';
import { open, type FileHandle } from 'node:fs/promises';

// n5: footage moved in the file explorer is recognised by its size and the hashes of its first and last MiB:
// cheap for clips of tens of GB (2 MiB read), and enough to tell clips apart
export const FINGERPRINT_CHUNK = 1024 * 1024;

export type Fingerprint = { size: number; head: string; tail: string };

const hashRange = async (handle: FileHandle, position: number, length: number) => {
  const buffer = Buffer.alloc(length);
  let read = 0;
  while (read < length) {
    const { bytesRead } = await handle.read(buffer, read, length - read, position + read);
    if (bytesRead === 0) {
      break;
    }
    read += bytesRead;
  }
  return createHash('sha1').update(buffer.subarray(0, read)).digest('hex');
};

export const fingerprintFile = async (file: string): Promise<Fingerprint> => {
  const handle = await open(file, 'r');
  try {
    const { size } = await handle.stat();
    const length = Math.min(FINGERPRINT_CHUNK, size);
    const head = await hashRange(handle, 0, length);
    const tail = await hashRange(handle, size - length, length);
    return { size, head, tail };
  } finally {
    await handle.close();
  }
};
