// n5: .cube 3D LUTs (red changes fastest), the format camera makers publish their LUTs in; same rules as the server
export type Cube = { size: number; data: Float32Array };

export const parseCube = (text: string): Cube => {
  let size = 0;
  const values: number[] = [];

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('TITLE')) {
      continue;
    }

    const [key, ...rest] = line.split(/\s+/);
    if (key === 'LUT_3D_SIZE') {
      size = Number(rest[0]);
      continue;
    }
    if (key === 'DOMAIN_MIN' || key === 'DOMAIN_MAX') {
      const expected = key === 'DOMAIN_MIN' ? 0 : 1;
      if (rest.some((value) => Number(value) !== expected)) {
        throw new Error(`Unsupported ${key}`);
      }
      continue;
    }
    if (key === 'LUT_1D_SIZE') {
      throw new Error('1D LUTs are not supported');
    }

    const row = line.split(/\s+/).map(Number);
    if (row.length !== 3 || row.some((value) => !Number.isFinite(value))) {
      throw new Error(`Invalid LUT row: ${line}`);
    }
    values.push(...row);
  }

  if (!Number.isSafeInteger(size) || size < 2 || size > 65) {
    throw new Error(`Invalid LUT_3D_SIZE: ${size}`);
  }
  if (values.length !== size ** 3 * 3) {
    throw new Error(`Expected ${size ** 3} rows`);
  }
  return { size, data: Float32Array.from(values) };
};

// RGBA bytes in the order texImage3D expects (x = red fastest, then green, then blue)
export const packLutRgba8 = ({ size, data }: Cube) => {
  const packed = new Uint8Array(size ** 3 * 4);
  for (let index = 0; index < size ** 3; index++) {
    for (let channel = 0; channel < 3; channel++) {
      packed[index * 4 + channel] = Math.round(Math.min(Math.max(data[index * 3 + channel], 0), 1) * 255);
    }
    packed[index * 4 + 3] = 255;
  }
  return packed;
};

// "DJI OSMO Pocket 4P D-Log to Rec.709 V2.0 size33.cube" -> "V2.0"
export const lutLabel = (name: string) => /\bV(\d+(?:\.\d+)*)\b/.exec(name)?.[0] ?? name.replace(/\.cube$/, '');
