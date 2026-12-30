import { escapeFilterValue } from 'src/n5/color/ffmpeg-escape.js';

describe('escapeFilterValue', () => {
  it('leaves spaces and dots alone', () => {
    expect(escapeFilterValue('/data/n5/luts/dji-dlog/DJI V2.0 size33.cube')).toBe(
      '/data/n5/luts/dji-dlog/DJI V2.0 size33.cube',
    );
  });

  it('escapes option separators once for the filter and once for the graph', () => {
    // option level: \ ' : get a backslash; graph level: \ ' [ ] , ; get another one
    expect(escapeFilterValue('a:b')).toBe(String.raw`a\\:b`);
    expect(escapeFilterValue("it's")).toBe(String.raw`it\\\'s`);
    expect(escapeFilterValue('a,b;c[d]')).toBe(String.raw`a\,b\;c\[d\]`);
    expect(escapeFilterValue(String.raw`a\b`)).toBe(String.raw`a\\\\b`);
  });
});
