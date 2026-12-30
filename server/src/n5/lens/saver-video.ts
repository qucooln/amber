import type { Request } from 'express';

export function limitSaverRange(request: Pick<Request, 'path' | 'headers' | 'query'>) {
  const original = request.path.endsWith('/original');
  if ((!original && !request.path.endsWith('/video/playback')) || request.query.saver !== '1') {
    return;
  }
  const match = /^bytes=(\d+)-$/.exec(request.headers.range ?? '');
  if (!match) {
    return;
  }
  const start = Number(match[1]);
  const chunkBytes = (original ? 4 : 2) * 1024 * 1024;
  const end = start + chunkBytes - 1;
  if (Number.isSafeInteger(end)) {
    request.headers.range = `bytes=${start}-${end}`;
  }
}
