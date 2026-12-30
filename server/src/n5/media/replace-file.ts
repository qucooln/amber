import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import path from 'node:path';

// n5: a file is written beside its final path and then renamed over it, so whoever is reading the old one keeps it.
// ffmpeg rewrites an image in place (truncates, then writes); libvips maps JPEG and WebP files into memory, and a decode
// of a file that shrinks under it kills the whole server with SIGBUS (two thumbnail jobs on one clip).
// Hidden, and the extension is kept: ffmpeg picks the encoder from it.
export const tempPathFor = (target: string) =>
  path.join(path.dirname(target), `.${randomUUID()}.n5tmp${path.extname(target)}`);

export const removeTemp = (files: string[]) => Promise.all(files.map((file) => rm(file, { force: true })));
