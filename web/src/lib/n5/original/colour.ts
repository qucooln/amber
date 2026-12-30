import type { HeifImage } from './heif.ts';
import { signalledColour } from './hevc.ts';

// n5: the colour a HEIC photo's tiles are in, for the decoder (VideoDecoderConfig.colorSpace): what its container says
// (colr nclx), else what its ICC profile is (an iPhone's: Display P3, which its older tiles do not signal at all),
// else what the HEVC itself signals; the YUV matrix and range from the container or the HEVC, else libheif's default
// (BT.601, full range).

// H.273 code points WebCodecs names
const PRIMARIES: Record<number, string> = { 1: 'bt709', 5: 'bt470bg', 6: 'smpte170m', 9: 'bt2020', 12: 'smpte432' };
const TRANSFER: Record<number, string> = {
  1: 'bt709',
  6: 'smpte170m',
  8: 'linear',
  13: 'iec61966-2-1',
  14: 'bt709',
  15: 'bt709',
  16: 'pq',
  18: 'hlg',
};
const MATRIX: Record<number, string> = { 0: 'rgb', 1: 'bt709', 5: 'bt470bg', 6: 'smpte170m', 9: 'bt2020-ncl' };

// the name an ICC profile gives itself (its desc tag: ASCII in version 2, UTF-16 in version 4's mluc)
export const iccName = (icc: Uint8Array): string | undefined => {
  if (icc.length < 132) {
    return;
  }
  const view = new DataView(icc.buffer, icc.byteOffset, icc.byteLength);
  const count = view.getUint32(128);
  for (let n = 0; n < count && 132 + (n + 1) * 12 <= icc.length; n++) {
    const entry = 132 + n * 12;
    if (view.getUint32(entry) !== 0x64_65_73_63) {
      continue;
    }
    const at = view.getUint32(entry + 4);
    const size = view.getUint32(entry + 8);
    if (at + size > icc.length || size < 12) {
      return;
    }
    const type = view.getUint32(at);
    // 'desc': a length, then ASCII
    if (type === 0x64_65_73_63) {
      const length = view.getUint32(at + 8);
      return String.fromCodePoint(...icc.subarray(at + 12, at + 12 + Math.max(0, length - 1)));
    }
    // 'mluc': records of (language, country, length, offset); the first record
    if (type === 0x6d_6c_75_63 && view.getUint32(at + 8) > 0) {
      const length = view.getUint32(at + 20);
      const offset = view.getUint32(at + 24);
      let name = '';
      for (let i = 0; i + 1 < length && at + offset + i + 1 < icc.length; i += 2) {
        name += String.fromCodePoint(view.getUint16(at + offset + i));
      }
      return name;
    }
    return;
  }
};

// the primaries and transfer an ICC profile's name stands for
const fromIcc = (name: string | undefined) => {
  if (!name) {
    return;
  }
  if (/P3/i.test(name)) {
    return { primaries: 'smpte432', transfer: 'iec61966-2-1' };
  }
  if (/sRGB|709|HDTV/i.test(name)) {
    return { primaries: 'bt709', transfer: 'iec61966-2-1' };
  }
  if (/2020|2100/.test(name)) {
    return { primaries: 'bt2020', transfer: /PQ|2084/i.test(name) ? 'pq' : /HLG/i.test(name) ? 'hlg' : 'bt709' };
  }
};

export const decoderColour = (image: HeifImage): VideoColorSpaceInit => {
  const stream = signalledColour(image.config);
  const icc = image.icc ? fromIcc(iccName(image.icc)) : undefined;
  const nclx = image.nclx;
  const primaries = PRIMARIES[nclx?.primaries ?? -1] ?? icc?.primaries ?? PRIMARIES[stream.primaries] ?? 'bt709';
  const transfer = TRANSFER[nclx?.transfer ?? -1] ?? icc?.transfer ?? TRANSFER[stream.transfer] ?? 'iec61966-2-1';
  const matrix = MATRIX[nclx?.matrix ?? -1] ?? MATRIX[stream.matrix] ?? 'smpte170m';
  const fullRange = nclx?.fullRange ?? stream.fullRange ?? true;
  return { primaries, transfer, matrix, fullRange } as VideoColorSpaceInit;
};
