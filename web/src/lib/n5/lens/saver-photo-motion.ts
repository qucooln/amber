import type { SaverPhoto } from '#lib/n5/lens/saver-types.ts';

type Photo = Pick<SaverPhoto, 'width' | 'height' | 'id' | 'video'>;
const directions = [
  ['left', 'right'],
  ['up', 'down'],
  ['in', 'out'],
] as const;
type Choice = (typeof directions)[number][number];

function variation(key: string) {
  let state = 2_166_136_261;
  for (const char of key) state = Math.imul(state ^ (char.codePointAt(0) ?? 0), 16_777_619);
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 2 ** 32;
  };
}

export function motionChoices(photos: Pick<Photo, 'id' | 'video'>[], seed: number) {
  const random = variation(String(seed));
  const deck: Choice[] = [];
  let last: (typeof directions)[number] | undefined;
  return photos.map((photo) => {
    if (photo.video) return;
    if (deck.length === 0) {
      const pairs = [...directions];
      const opposites: Choice[] = [];
      while (pairs.length > 0) {
        let index = Math.floor(random() * pairs.length);
        if (pairs[index] === last) index = (index + 1) % pairs.length;
        const [pair] = pairs.splice(index, 1);
        const side = random() < 0.5 ? 0 : 1;
        deck.push(pair[side]);
        opposites.push(pair[1 - side]);
        last = pair;
      }
      deck.push(...opposites);
    }
    return deck.shift();
  });
}

export function photoMotion(photo: Photo, width: number, height: number, choice?: Choice) {
  if (photo.video || photo.width <= 1 || photo.height <= 1 || width <= 0 || height <= 0) return;
  const random = variation(photo.id);
  const ratio = (photo.width * height) / (photo.height * width);
  const pair = Math.max(ratio, 1 / ratio) < 1.08 ? directions[2] : ratio < 1 ? directions[1] : directions[0];
  const action = choice ?? pair[random() < 0.5 ? 0 : 1];
  const reverse = action === 'right' || action === 'down' || action === 'out';
  const axis = action === 'left' || action === 'right' ? 'x' : action === 'up' || action === 'down' ? 'y' : 'zoom';
  const duration = 9 + random() * 6;
  const delay = -duration * (0.12 + random() * 0.38);
  const excess = (axis === 'y' ? 1 / ratio : ratio) - 1;
  const overscan = 0.055 + random() * 0.03;
  const travel = axis === 'zoom' ? 0 : Math.max(overscan, Math.min(excess, 0.14 + random() * 0.14));
  const distance = (0.25 - 100 * travel) / (1 + travel);
  const target =
    axis === 'zoom'
      ? `scale(${1 + overscan})`
      : axis === 'y'
        ? `translate3d(0,${distance}%,0)`
        : `translate3d(${distance}%,0,0)`;
  const style = [
    `${axis === 'y' ? 'height' : 'width'}:${(1 + travel) * 100}%`,
    `--pan-position:50% ${photo.height > photo.width ? 42 : 50}%`,
    `--pan-target:${target}`,
    `--pan-duration:${duration}s`,
    `--pan-delay:${delay}s`,
    `--pan-direction:${reverse ? 'alternate-reverse' : 'alternate'}`,
  ].join(';');
  return { axis, style };
}
