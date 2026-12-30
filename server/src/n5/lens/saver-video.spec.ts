import { limitSaverRange } from 'src/n5/lens/saver-video.js';

describe('screensaver playback ranges', () => {
  const playback = '/api/assets/clip/video/playback';
  function rangeAfter(range: string | undefined, path = playback, query?: Record<string, string>) {
    const headers = { range };
    limitSaverRange({ headers, path, query: query ?? { saver: '1' } });
    return headers.range;
  }

  it('shares connections between open-ended requests and preserves seek positions', () => {
    expect(rangeAfter('bytes=0-')).toBe('bytes=0-2097151');
    expect(rangeAfter('bytes=2097152-')).toBe('bytes=2097152-4194303');
    expect(rangeAfter('bytes=54321-')).toBe('bytes=54321-2151472');
  });

  it('limits only the screensaver stream of the original and allows seeking to the container index', () => {
    const original = '/api/assets/clip/original';
    expect(rangeAfter('bytes=0-', original)).toBe('bytes=0-4194303');
    expect(rangeAfter('bytes=5000000000-', original)).toBe('bytes=5000000000-5004194303');
    expect(rangeAfter('bytes=0-1', original)).toBe('bytes=0-1');
  });

  it('leaves the viewer and ordinary downloads alone', () => {
    expect(rangeAfter('bytes=0-', playback, {})).toBe('bytes=0-');
    expect(rangeAfter('bytes=0-', playback, { saver: '0' })).toBe('bytes=0-');
    expect(rangeAfter('bytes=0-', '/api/assets/clip/original', {})).toBe('bytes=0-');
    expect(rangeAfter('bytes=0-', '/api/assets/clip/thumbnail')).toBe('bytes=0-');
  });

  it.each([undefined, 'bytes=0-1', 'bytes=-100', 'bytes=0-3,10-20', 'bytes=9007199254740991-', 'other'])(
    'preserves explicit and invalid ranges (%s)',
    (value) => expect(rangeAfter(value)).toBe(value),
  );
});
