import type { Cube } from '#lib/n5/color/cube.ts';

const size = 33;
const blackOffset = 0.05641088;
const toeScale = 47.28711236;
const toeEnd = toeScale * (0.01 + blackOffset) ** 2;
const knee = 0.65;
let cached: Cube | undefined;

const decodeAppleLog = (value: number) =>
  value < toeEnd ? Math.sqrt(value / toeScale) - blackOffset : 2 ** ((value - 0.69336945) / 0.08550479) - 0.00964052;

const encodeRec709 = (linear: number) => (linear < 0.018 ? 4.5 * Math.max(0, linear) : 1.099 * linear ** 0.45 - 0.099);

const highlightScale = (peak: number) => {
  if (peak <= knee) {
    return 1;
  }
  const excess = peak - knee;
  const range = 1 - knee;
  return (knee + (range * excess) / (range + excess)) / peak;
};

export const appleLogTo709 = (): Cube => {
  if (cached) {
    return cached;
  }
  const linear2020 = Array.from({ length: size }, (_, index) => Math.max(0, decodeAppleLog(index / (size - 1))));
  const data = new Float32Array(size ** 3 * 3);
  let index = 0;
  for (const blue of linear2020) {
    for (const green of linear2020) {
      for (const red of linear2020) {
        const r709 = 1.660491 * red - 0.587641 * green - 0.07285 * blue;
        const g709 = -0.12455 * red + 1.1329 * green - 0.00835 * blue;
        const b709 = -0.018151 * red - 0.100579 * green + 1.11873 * blue;
        const scale = highlightScale(Math.max(r709, g709, b709));
        data[index++] = encodeRec709(r709 * scale);
        data[index++] = encodeRec709(g709 * scale);
        data[index++] = encodeRec709(b709 * scale);
      }
    }
  }
  cached = { size, data };
  return cached;
};
