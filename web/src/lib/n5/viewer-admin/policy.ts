export const permissionKeys = ['downloadOriginal', 'downloadArchive', 'showCity', 'useScreensaver'] as const;
export type Flag = (typeof permissionKeys)[number];
type Flags = Record<Flag, boolean>;
export const textFields = ['make', 'model', 'lens', 'city', 'country'] as const;
export const fields = ['kind', ...textFields, 'filename', 'from', 'to', 'rating'] as const;
export const kinds = ['iphone', 'screenshot', 'image', 'video', 'favorite', 'noCamera', 'noLocation'] as const;
export type Facets = Record<(typeof textFields)[number], string[]>;
export type Field = (typeof fields)[number];
export type Rule = { field: Field; value: string };
export type Filter = { mode: 'allow' | 'deny'; match: 'any' | 'all'; rules: Rule[] };
export type Draft = {
  filter: Filter;
  id?: string;
  revision?: number;
  name: string;
  login: string;
  enabled: boolean;
  flags: Flags;
  albums: string[];
  include: string[];
  exclude: string[];
  auto: boolean;
};
export type Profile = Draft & { id: string; revision: number };
export type Album = { id: string; name: string; count: number; coverId: string | null };
export type Item = { id: string; at: string; video: boolean; albums: string[] };
export type Preview = {
  blocked: number;
  items: Item[];
  total: number;
  videos: number;
  pending: number;
  digest: string;
};
export type Mode = 'visible' | 'pending' | 'library' | 'excluded' | 'blocked';

export const presets = {
  empty: { downloadOriginal: false, downloadArchive: false, showCity: false, useScreensaver: false },
  family: { downloadOriginal: true, downloadArchive: false, showCity: false, useScreensaver: true },
  tv: { downloadOriginal: false, downloadArchive: false, showCity: false, useScreensaver: true },
};

export function fresh(): Draft {
  return {
    filter: { mode: 'allow', match: 'any', rules: [] },
    name: '',
    login: '',
    enabled: true,
    flags: { ...presets.empty },
    albums: [],
    include: [],
    exclude: [],
    auto: false,
  };
}

export function toggleFlag(flags: Flags, key: Flag): Flags {
  const next = { ...flags, [key]: !flags[key] };
  if (!next.downloadOriginal) next.downloadArchive = false;
  return next;
}

export const flip = (ids: string[], id: string) =>
  ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
export const validLogin = (login: string) => /^[a-z0-9@._+-]{3,80}$/.test(login);

export function validPassword(password: string) {
  const bytes = new TextEncoder().encode(password).length;
  return password.trim().length >= 10 && bytes <= 72;
}

export const maxRules = 20;
export const maxValueLength = 120;

export function validRule({ field, value }: Rule) {
  if (!value.trim() || value.includes('\0') || value.length > maxValueLength || !fields.includes(field)) return false;
  if (field === 'rating') return /^[1-5]$/.test(value);
  if (field === 'kind') return kinds.some((kind) => kind === value);
  if (field === 'from' || field === 'to') {
    return (
      /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().startsWith(value)
    );
  }
  return true;
}

export function validFilter(filter: Filter) {
  return (
    (filter.mode === 'allow' || filter.rules.length > 0) &&
    filter.rules.length <= maxRules &&
    filter.rules.every((rule) => validRule(rule))
  );
}

export function excludePhonePhotos(): Filter {
  return {
    mode: 'deny',
    match: 'any',
    rules: [
      { field: 'kind', value: 'iphone' },
      { field: 'kind', value: 'screenshot' },
    ],
  };
}
