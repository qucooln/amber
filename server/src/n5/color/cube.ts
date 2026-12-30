// n5: Adobe/DaVinci .cube 3D LUTs (red changes fastest), the format DJI and Apple publish their LUTs in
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
        throw new Error(`Unsupported ${key}: ${rest.join(' ')}`);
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
    throw new Error(`Expected ${size ** 3} rows, got ${values.length / 3}`);
  }

  return { size, data: Float32Array.from(values) };
};
