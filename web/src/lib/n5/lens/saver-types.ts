export type SaverAlbum = { id: string; name: string };
export type SaverItem = {
  id: string;
  video?: boolean;
  date: string;
  fav: boolean;
  src: string;
  city: string;
  time: string;
  albums: string[];
};

export type SaverPhoto = SaverItem & {
  year: number;
  country: string;
  width: number;
  height: number;
  thumbhash: string | null;
  preview: string;
  viewer?: { thumb: string; playback?: string };
};

const thumbnailShortEdge = 250;

export function needsSaverPreview(
  photo: Pick<SaverPhoto, 'width' | 'height'>,
  width: number,
  height: number,
  pixelRatio: number,
) {
  const shortEdge = Math.min(photo.width, photo.height);
  const coveredEdge =
    shortEdge > 1 ? Math.max(width / photo.width, height / photo.height) * shortEdge : Math.max(width, height);
  return coveredEdge * pixelRatio > thumbnailShortEdge;
}

export type SaverScope = {
  albums: string[];
  media?: 'photo' | 'video';
  favorites: boolean;
  from: string;
  to: string;
  manual: boolean;
  ids: string[];
};

export const emptyScope = (): SaverScope => ({
  albums: [],
  favorites: false,
  from: '',
  to: '',
  manual: false,
  ids: [],
});

export const filterItems = <T extends SaverItem>(items: T[], scope: SaverScope): T[] => {
  const albums = new Set(scope.albums);
  return items.filter(
    (item) =>
      (!scope.media || (item.video ? 'video' : 'photo') === scope.media) &&
      (!scope.favorites || item.fav) &&
      (!scope.from || item.date >= scope.from) &&
      (!scope.to || item.date <= scope.to) &&
      (albums.size === 0 || item.albums.some((id) => albums.has(id))),
  );
};

export const selectedItems = <T extends SaverItem>(items: T[], scope: SaverScope): T[] => {
  const ids = new Set(scope.ids);
  return filterItems(items, scope).filter((item) => ids.has(item.id) === scope.manual);
};

export function readScope(raw: string | null): SaverScope {
  if (!raw) return emptyScope();
  const value = JSON.parse(raw) as SaverScope;
  const stringList = (v: unknown) => Array.isArray(v) && v.every((id) => typeof id === 'string');
  const date = (v: unknown) => typeof v === 'string' && (!v || /^\d{4}-\d{2}-\d{2}$/.test(v));
  if (
    !stringList(value.albums) ||
    !stringList(value.ids) ||
    (value.media !== undefined && value.media !== 'photo' && value.media !== 'video') ||
    typeof value.manual !== 'boolean' ||
    typeof value.favorites !== 'boolean' ||
    !date(value.from) ||
    !date(value.to)
  ) {
    throw new TypeError('Invalid screensaver scope');
  }
  return value;
}

function shuffle<T>(list: T[]) {
  for (let i = list.length - 1; i > 0; i--) {
    const index = Math.floor(Math.random() * (i + 1));
    const temp = list[i];
    list[i] = list[index];
    list[index] = temp;
  }
  return list;
}

export function playOrder(items: SaverPhoto[]) {
  const groups = new Map<number, SaverPhoto[][]>();
  for (const photo of items) {
    let group = groups.get(photo.year);
    if (!group) {
      group = [];
      groups.set(photo.year, group);
    }
    const last = group.at(-1);
    if (last && last.length < 3 && last[0].date === photo.date) last.push(photo);
    else group.push([photo]);
  }
  const years = shuffle([...groups.values()].map((group) => shuffle(group)));
  const queue: SaverPhoto[] = [];
  while (years.length > 0) {
    for (let i = years.length - 1; i >= 0; i--) {
      const group = years[i];
      queue.push(...group.pop()!);
      if (group.length === 0) years.splice(i, 1);
    }
  }
  return queue;
}

const wallSize = 72;
const ringLimit = 1800;

export function ringSample(ordered: SaverPhoto[]) {
  if (ordered.length <= ringLimit) return ordered;
  const byYear = new Map<number, SaverPhoto[]>();
  for (const photo of ordered) {
    const year = byYear.get(photo.year);
    if (year) year.push(photo);
    else byYear.set(photo.year, [photo]);
  }
  const sample: SaverPhoto[] = [];
  const quota = Math.min(160, Math.floor((ringLimit - wallSize) / byYear.size));
  for (const year of byYear.values()) {
    const count = Math.min(year.length, quota);
    for (let i = 0; i < count; i++) sample.push(year[Math.floor(((i + 0.5) * year.length) / count)]);
  }
  return sample;
}

export function playWindow(queue: SaverPhoto[], index: number, sample = ringSample(queue)) {
  const length = Math.min(queue.length, wallSize);
  const start = queue.length <= length ? 0 : (index - 8 + queue.length) % queue.length;
  const wall = Array.from({ length }, (_, i) => queue[(start + i) % queue.length]);
  const rings = queue.length <= ringLimit ? sample : [...new Set([...wall, ...sample])];
  return { wall, rings };
}
