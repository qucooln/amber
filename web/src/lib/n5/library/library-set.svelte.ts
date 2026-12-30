import type { DaySpan, PhotoKind } from '../search/photo-query.ts';

// n5: a filtered or searched photos page is a little library of its own (on a phone): its
// photos and videos are worked out by the server once (server/src/n5/library/library-set.service.ts) and kept under a
// key, and the timeline, the year and the rings show only them: the levels stay, so the photos found can be seen from
// afar, over the years. Left out of the OpenAPI spec and SDK.

export type LibrarySetConditions = {
  cameras?: string[];
  months?: string[];
  ids?: string[];
  when?: DaySpan[];
  places?: string[];
  people?: string[];
  // n5: in any of these albums (an album's or a folder's «see in photos»)
  albums?: string[];
  // n5: any of these marks (culling, the stars, favorites)
  marks?: LibraryMark[];
  types?: PhotoKind[];
  text?: string;
  language?: string;
};
export type LibrarySetField =
  'cameras' | 'months' | 'ids' | 'when' | 'places' | 'people' | 'types' | 'text' | 'albums' | 'marks';

export const LIBRARY_MARKS = ['pick', 'reject', 'none', 'r5', 'r4', 'fav'] as const;
export type LibraryMark = (typeof LIBRARY_MARKS)[number];
export type LibrarySetResult = {
  key: string;
  count: number;
  photos: number;
  videos: number;
  years: number[];
  // quarter by quarter over the last ten years, from the year given (the lens bar's little bars)
  from: number;
  spark: number[];
  // nothing found: how many there would be without each condition
  relax: { field: LibrarySetField; count: number }[];
};
export type LibraryVocabulary = {
  places: { name: string; kind: 'city' | 'state' | 'country'; count: number }[];
  people: { id: string; name: string; count: number }[];
};

// the set the photos page shows now, and its conditions (to make it again when the server has forgotten it)
export const librarySet = $state<{ conditions?: LibrarySetConditions; result?: LibrarySetResult }>({});

const json = async <T>(response: Response) => {
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return (await response.json()) as T;
};

export const createLibrarySet = async (conditions: LibrarySetConditions, signal?: AbortSignal) =>
  json<LibrarySetResult>(
    await fetch('/api/n5/library/set', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(conditions),
      signal,
    }),
  );

// n5: searches kept under a name (the photos page's address)
export type LibraryRule = { id: string; name: string; search: string };
const requestRules = async (options?: RequestInit) => {
  const { rules } = await json<{ rules: LibraryRule[] }>(await fetch('/api/n5/library/rules', options));
  return rules;
};
export const loadRules = () => requestRules();
export const saveRules = (rules: LibraryRule[]) =>
  requestRules({
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rules }),
  });

// the places and the people the search knows, once a visit (asked again after a failure)
let vocabulary: Promise<LibraryVocabulary> | undefined;
export const loadVocabulary = () =>
  (vocabulary ??= fetch('/api/n5/library/vocab')
    .then(async (response) => {
      const loaded = await json<Partial<LibraryVocabulary>>(response);
      if (!Array.isArray(loaded.places) || !Array.isArray(loaded.people)) {
        throw new TypeError('Not a vocabulary');
      }
      return loaded as LibraryVocabulary;
    })
    .catch(() => {
      vocabulary = undefined;
      return { places: [], people: [] };
    }));

const searchOf = (params: Record<string, unknown>) =>
  new URLSearchParams(
    Object.entries(params).flatMap(([key, value]) =>
      typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
        ? [[key, String(value)]]
        : [],
    ),
  ).toString();

// a GET under a set; an unknown one (the server restarted, or forgot it after hours): its conditions sent again (the
// same conditions, the same key) and asked once more
export const fetchInSet = async <T>(
  path: string,
  params: Record<string, unknown>,
  set: string,
  init?: RequestInit,
): Promise<T> => {
  const url = `${path}?${searchOf({ ...params, n5Set: undefined, set })}`;
  let response = await fetch(url, init);
  if (response.status === 404 && librarySet.conditions && librarySet.result?.key === set) {
    await createLibrarySet(librarySet.conditions, init?.signal ?? undefined);
    response = await fetch(url, init);
  }
  return json<T>(response);
};
