// n5: what WebCodecs needs to know about the HEVC in a HEIC photo, read from its HEVCDecoderConfigurationRecord (ISO/IEC
// 14496-15): the codec string, and the colour its sequence parameter set signals (H.265 E.2.1).

const hex = (n: number) => n.toString(16).toUpperCase();

// e.g. hvc1.1.6.L93.B0 (ISO/IEC 14496-15 E.3)
export const codecString = (config: Uint8Array) => {
  const space = config[1] >> 6;
  const tier = (config[1] >> 5) & 1;
  const profile = config[1] & 31;
  const flags = ((config[2] << 24) | (config[3] << 16) | (config[4] << 8) | config[5]) >>> 0;
  let reversed = 0;
  for (let bit = 0; bit < 32; bit++) {
    reversed = ((reversed << 1) | ((flags >>> bit) & 1)) >>> 0;
  }
  const constraints = [...config.subarray(6, 12)];
  while (constraints.length > 0 && constraints.at(-1) === 0) {
    constraints.pop();
  }
  return [
    'hvc1',
    `${space ? 'ABC'[space - 1] : ''}${profile}`,
    hex(reversed),
    `${tier ? 'H' : 'L'}${config[12]}`,
    ...constraints.map((byte) => hex(byte)),
  ].join('.');
};

// the NAL units of one type the record carries (its parameter sets)
const nalUnits = (config: Uint8Array, type: number) => {
  const units: Uint8Array[] = [];
  let at = 23;
  for (let array = 0; array < config[22] && at < config.length; array++) {
    const unitType = config[at] & 63;
    const count = (config[at + 1] << 8) | config[at + 2];
    at += 3;
    for (let n = 0; n < count; n++) {
      const length = (config[at] << 8) | config[at + 1];
      at += 2;
      if (unitType === type) {
        units.push(config.subarray(at, at + length));
      }
      at += length;
    }
  }
  return units;
};

// the length of each NAL unit's size in a sample (1, 2 or 4 bytes)
export const lengthSize = (config: Uint8Array) => (config[21] & 3) + 1;

class Bits {
  private at = 0;
  constructor(private readonly bytes: Uint8Array) {}
  bit() {
    if (this.at >= this.bytes.length * 8) {
      throw new Error('HEVC: the parameter set ends early');
    }
    const value = (this.bytes[this.at >> 3] >> (7 - (this.at & 7))) & 1;
    this.at++;
    return value;
  }
  bits(n: number) {
    let value = 0;
    for (let i = 0; i < n; i++) {
      value = value * 2 + this.bit();
    }
    return value;
  }
  skip(n: number) {
    for (let i = 0; i < n; i++) {
      this.bit();
    }
  }
  ue() {
    let zeros = 0;
    while (this.bit() === 0) {
      if (++zeros > 31) {
        throw new Error('HEVC: a malformed number');
      }
    }
    return 2 ** zeros - 1 + this.bits(zeros);
  }
  se() {
    const k = this.ue();
    return k % 2 === 1 ? (k + 1) / 2 : -k / 2;
  }
}

// a NAL unit without its emulation prevention bytes (00 00 03)
const rbsp = (unit: Uint8Array) => {
  const out: number[] = [];
  for (let i = 0; i < unit.length; i++) {
    if (i >= 2 && unit[i] === 3 && unit[i - 1] === 0 && unit[i - 2] === 0) {
      continue;
    }
    out.push(unit[i]);
  }
  return new Uint8Array(out);
};

// fullRange: undefined when the stream has no video signal type
export type SignalledColour = { primaries: number; transfer: number; matrix: number; fullRange?: boolean };

// the colour the sequence parameter set signals in its VUI (2: unspecified, as are all when it has none)
export const signalledColour = (config: Uint8Array): SignalledColour => {
  const unspecified = { primaries: 2, transfer: 2, matrix: 2 };
  const sps = nalUnits(config, 33)[0];
  if (!sps) {
    return unspecified;
  }
  const b = new Bits(rbsp(sps));
  // the NAL unit header, sps_video_parameter_set_id
  b.skip(16 + 4);
  const maxSubLayers = b.bits(3);
  b.skip(1);
  // profile_tier_level
  b.skip(88 + 8);
  const subProfile: boolean[] = [];
  const subLevel: boolean[] = [];
  for (let i = 0; i < maxSubLayers; i++) {
    subProfile.push(b.bit() === 1);
    subLevel.push(b.bit() === 1);
  }
  if (maxSubLayers > 0) {
    b.skip(2 * (8 - maxSubLayers));
  }
  for (let i = 0; i < maxSubLayers; i++) {
    b.skip((subProfile[i] ? 88 : 0) + (subLevel[i] ? 8 : 0));
  }
  b.ue();
  if (b.ue() === 3) {
    b.skip(1);
  }
  b.ue();
  b.ue();
  if (b.bit()) {
    b.ue();
    b.ue();
    b.ue();
    b.ue();
  }
  b.ue();
  b.ue();
  const pocBits = b.ue() + 4;
  const ordering = b.bit();
  for (let i = ordering ? 0 : maxSubLayers; i <= maxSubLayers; i++) {
    b.ue();
    b.ue();
    b.ue();
  }
  for (let i = 0; i < 6; i++) {
    b.ue();
  }
  // scaling lists
  if (b.bit() && b.bit()) {
    for (let sizeId = 0; sizeId < 4; sizeId++) {
      for (let matrixId = 0; matrixId < 6; matrixId += sizeId === 3 ? 3 : 1) {
        if (b.bit()) {
          if (sizeId > 1) {
            b.se();
          }
          const coefficients = Math.min(64, 1 << (4 + (sizeId << 1)));
          for (let i = 0; i < coefficients; i++) {
            b.se();
          }
        } else {
          b.ue();
        }
      }
    }
  }
  b.skip(2);
  // pcm
  if (b.bit()) {
    b.skip(8);
    b.ue();
    b.ue();
    b.skip(1);
  }
  // the short-term reference picture sets
  const sets = b.ue();
  const deltas: number[] = [];
  for (let index = 0; index < sets; index++) {
    if (index > 0 && b.bit()) {
      b.skip(1);
      b.ue();
      let count = 0;
      for (let j = 0; j <= deltas[index - 1]; j++) {
        const used = b.bit();
        if (used || b.bit()) {
          count++;
        }
      }
      deltas.push(count);
    } else {
      const negative = b.ue();
      const positive = b.ue();
      for (let i = 0; i < negative + positive; i++) {
        b.ue();
        b.skip(1);
      }
      deltas.push(negative + positive);
    }
  }
  if (b.bit()) {
    const count = b.ue();
    for (let i = 0; i < count; i++) {
      b.skip(pocBits + 1);
    }
  }
  b.skip(2);
  if (!b.bit()) {
    return unspecified;
  }
  // the VUI
  if (b.bit() && b.bits(8) === 255) {
    b.skip(32);
  }
  if (b.bit()) {
    b.skip(1);
  }
  if (!b.bit()) {
    return unspecified;
  }
  b.skip(3);
  const fullRange = b.bit() === 1;
  if (!b.bit()) {
    return { ...unspecified, fullRange };
  }
  return { primaries: b.bits(8), transfer: b.bits(8), matrix: b.bits(8), fullRange };
};

// the tile as an Annex B stream (its parameter sets first, start codes between NAL units), what a decoder outside the
// browser reads (the tests decode with ffmpeg)
export const annexB = (config: Uint8Array, tile: Uint8Array) => {
  const start = new Uint8Array([0, 0, 0, 1]);
  const parts: Uint8Array[] = [];
  for (const type of [32, 33, 34]) {
    for (const unit of nalUnits(config, type)) {
      parts.push(start, unit);
    }
  }
  const size = lengthSize(config);
  let at = 0;
  while (at + size <= tile.length) {
    let length = 0;
    for (let i = 0; i < size; i++) {
      length = length * 256 + tile[at + i];
    }
    at += size;
    parts.push(start, tile.subarray(at, at + length));
    at += length;
  }
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};
