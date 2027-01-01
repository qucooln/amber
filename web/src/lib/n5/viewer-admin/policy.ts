export const permissionKeys = ['downloadOriginal', 'downloadArchive', 'showCity', 'useScreensaver'] as const;
export type Flag = (typeof permissionKeys)[number];
type Flags = Record<Flag, boolean>;
export type Draft = {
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
export type Preview = { items: Item[]; total: number; videos: number; pending: number; digest: string };
export type Mode = 'visible' | 'pending' | 'library' | 'excluded';

export const presets = {
  empty: { downloadOriginal: false, downloadArchive: false, showCity: false, useScreensaver: false },
  family: { downloadOriginal: true, downloadArchive: false, showCity: false, useScreensaver: true },
  tv: { downloadOriginal: false, downloadArchive: false, showCity: false, useScreensaver: true },
};

export function fresh(): Draft {
  return {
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
