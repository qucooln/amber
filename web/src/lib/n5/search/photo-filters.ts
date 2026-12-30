import { FILTER_KEYS, filterToParams, type FootageFilter } from '../footage/footage-filter.ts';
import type { LibrarySetField } from '../library/library-set.svelte.ts';
import type { QueryChip, QueryChipKind } from './photo-query.ts';

export const CAPTURE = ['camera', 'month'] as const;
export const VIDEO = ['resolution', 'fps', 'color', 'duration'] as const;
export const PHOTO_FILTERS = [...CAPTURE, ...VIDEO] as const;
export type PhotoFilterKey = (typeof PHOTO_FILTERS)[number];

export const panelChip = (chip: QueryChip, places: string[]) =>
  chip.kind === 'type' || (chip.kind === 'place' && places.includes(chip.name));

export const withoutPanelChips = (filter: FootageFilter, chips: QueryChip[], places: string[]) => {
  const kept = chips.filter((chip) => !panelChip(chip, places));
  return kept.length === chips.length ? filter.q : kept.map((chip) => chip.text).join(' ');
};

// A single navigation updates the toolbar, timeline and sidebar together.
// Keep the album, other marks and any filters outside the panel intact.
export const photoFilterParams = (
  next: FootageFilter,
  favorite: boolean,
  base: Pick<URLSearchParams, 'toString'>,
  relax?: LibrarySetField,
) => {
  const params = filterToParams(next, base);
  params.delete('at');
  params.delete('mark', 'fav');
  if (favorite) {
    params.append('mark', 'fav');
  }
  const param = relax && SCOPE_PARAMS[relax];
  if (param) params.delete(param);
  return params;
};

const SCOPE_PARAMS: Partial<Record<LibrarySetField, string>> = {
  albums: 'album',
  marks: 'mark',
  people: 'person',
  places: 'place',
};

const QUERY_FIELDS: Partial<Record<LibrarySetField, QueryChipKind>> = {
  when: 'when',
  places: 'place',
  people: 'person',
  types: 'type',
  cameras: 'camera',
  text: 'text',
};

// Each suggestion comes from the server's count with that whole field omitted.
// Camera names can come from both the search line and the camera list.
export const relaxField = (filter: FootageFilter, chips: QueryChip[], field: LibrarySetField) => {
  const kind = QUERY_FIELDS[field];
  const next = { ...filter };
  const labels = chips.filter((chip) => chip.kind === kind).map((chip) => chip.text);
  if (labels.length > 0) {
    next.q = chips
      .filter((chip) => chip.kind !== kind)
      .map((chip) => chip.text)
      .join(' ');
  }
  const removed = FILTER_KEYS.filter((key) =>
    key === 'month' ? field === 'months' : key === 'camera' ? field === 'cameras' : field === 'ids',
  );
  for (const key of removed) {
    next[key] = [];
  }
  return { next, labels, removed };
};
