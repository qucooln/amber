import { amberLocale } from '#lib/n5/i18n.ts';
import { SvelteURLSearchParams } from 'svelte/reactivity';
import { goto } from '$app/navigation';
import { page } from '$app/state';
import { emptyFilter, filterFromParams, filterToParams, type FootageFilter } from '../footage/footage-filter.ts';

// n5: looking through a lens of the photos page (the lens bar, the inspector's
// rows), as its filter in the page address: a camera is the filter's own, a kind, a year and a place are words the
// photos page's search reads (search/photo-query.ts). Again, the lens comes off.

export const currentFilter = () => filterFromParams(page.url.searchParams);

export const showFilter = (next: FootageFilter) => {
  const params = filterToParams(next, page.url.searchParams);
  params.delete('at');
  const search = params.toString();
  void goto(`${page.url.pathname}${search ? `?${search}` : ''}`, { replace: true, reset: false });
};

// everything off: the filter, the albums and the marks (the lens bar's «all»)
export const clearFilter = () => {
  const params = filterToParams(emptyFilter(), page.url.searchParams);
  for (const name of ['at', 'album', 'mark', 'person', 'place']) {
    params.delete(name);
  }
  const search = params.toString();
  void goto(`${page.url.pathname}${search ? `?${search}` : ''}`, { replace: true, reset: false });
};

// n5: the albums and the marks of the lens bar, beside the filter (?album=…&mark=…): any of each
export const hasParam = (name: 'album' | 'mark', value: string) => page.url.searchParams.getAll(name).includes(value);

export const setParam = (name: 'album' | 'mark' | 'person' | 'place', values: string[]) => {
  const params = new SvelteURLSearchParams(page.url.searchParams.toString());
  params.delete(name);
  params.delete('at');
  for (const value of values) {
    params.append(name, value);
  }
  const search = params.toString();
  void goto(`${page.url.pathname}${search ? `?${search}` : ''}`, { replace: true, reset: false });
};

export const toggleParam = (name: 'album' | 'mark', value: string) => {
  const values = page.url.searchParams.getAll(name);
  setParam(name, values.includes(value) ? values.filter((other) => other !== value) : [...values, value]);
};

export const hasWord = (filter: FootageFilter, word: string) => ` ${filter.q} `.includes(` ${word} `);

export const toggleWord = (word: string) => {
  const filter = currentFilter();
  showFilter({
    ...filter,
    q: hasWord(filter, word)
      ? ` ${filter.q} `.replace(` ${word} `, ' ').replaceAll(/\s+/g, ' ').trim()
      : `${filter.q} ${word}`.trim(),
  });
};

export const hasCamera = (filter: FootageFilter, key: string) => filter.camera.includes(key);

export const toggleCamera = (key: string) => {
  const filter = currentFilter();
  showFilter({
    ...filter,
    camera: hasCamera(filter, key) ? filter.camera.filter((camera) => camera !== key) : [...filter.camera, key],
  });
};

export type Kind = 'photo' | 'live' | 'video';
// the words the search reads a kind from
const KIND_WORDS = {
  photo: { 'zh-Hans': '静态', 'zh-Hant': '靜態', en: 'stills' },
  live: { 'zh-Hans': '实况', 'zh-Hant': '原況照片', en: 'live photos' },
  video: { 'zh-Hans': '视频', 'zh-Hant': '影片', en: 'videos' },
};
export const kindWord = (kind: Kind, locale: string | null | undefined, filter?: FootageFilter) => {
  const words = KIND_WORDS[kind];
  const existing = filter && Object.values(words).find((word) => hasWord(filter, word));
  return existing ?? words[amberLocale(locale)];
};

// n5 («see in photos»): the photos page showing only the photos of these albums (an album, a folder)
export const photosOfAlbums = (ids: string[]) => {
  const params = new SvelteURLSearchParams(ids.map((id) => ['album', id]));
  void goto(`/photos?${params.toString()}`);
};

export const clearAlbums = () => {
  const params = new SvelteURLSearchParams(page.url.searchParams.toString());
  params.delete('album');
  const search = params.toString();
  void goto(`${page.url.pathname}${search ? `?${search}` : ''}`, { replace: true, reset: false });
};
