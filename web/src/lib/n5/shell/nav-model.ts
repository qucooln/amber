import type { N5Message } from '../i18n.ts';

// n5: one table for where every page of the user area belongs (Amber redesign): which tab it lights, whether it is a
// tab root, a page under one (with the page it goes back to) or a full-screen task. The page header, the phone's tab
// bar, the desktop breadcrumb and the back button all read it.
// Two tabs: the photos, and the collections (合集): the albums, what explore held (people,
// places, the map) and the library's own places, on one page; the albums and explore pages are pages under it now.
export type Tab = 'photos' | 'library';
export type NavLevel = 'root' | 'child' | 'task';
export type NavEntry = {
  tab: Tab;
  level: NavLevel;
  title: N5Message;
  parent?: { href: string; label: N5Message };
};

const ID = '[0-9a-f-]{36}';
const ROOTS: Record<Tab, { href: string; title: N5Message }> = {
  photos: { href: '/photos', title: 'n5_nav_photos' },
  library: { href: '/library', title: 'n5_nav_library' },
};
export const TABS = (Object.keys(ROOTS) as Tab[]).map((tab) => ({ tab, ...ROOTS[tab] }));

const under = (tab: Tab, title: N5Message, parent?: { href: string; label: N5Message }): NavEntry => ({
  tab,
  level: 'child',
  title,
  parent: parent ?? { href: ROOTS[tab].href, label: ROOTS[tab].title },
});

const ALBUMS = { href: '/albums', label: 'n5_nav_albums' } as const;

// first match wins
const RULES: [RegExp, NavEntry][] = [
  // full-screen tasks: an open asset anywhere, a memory, the search (the photos' search, top right)
  [new RegExp(`/photos/${ID}$`), { tab: 'photos', level: 'task', title: 'n5_nav_photos' }],
  [new RegExp(`^/memories/${ID}`), { tab: 'library', level: 'task', title: 'n5_nav_memories' }],
  [/^\/search(\/|$)/, { tab: 'photos', level: 'task', title: 'n5_nav_search' }],
  // the albums, under the collections
  [/^\/albums$/, under('library', 'n5_nav_albums')],
  [/^\/albums\/folder(\/|$)/, under('library', 'n5_nav_folder', ALBUMS)],
  [new RegExp(`^/albums/${ID}`), under('library', 'n5_nav_albums', ALBUMS)],
  [/^\/favorites(\/|$)/, under('library', 'n5_nav_favorites')],
  // what explore held, under the collections too
  [/^\/explore$/, under('library', 'n5_nav_explore')],
  [new RegExp(`^/people/${ID}`), under('library', 'n5_nav_people', { href: '/people', label: 'n5_nav_people' })],
  [/^\/people(\/|$)/, under('library', 'n5_nav_people')],
  [/^\/places(\/|$)/, under('library', 'n5_nav_places')],
  [/^\/map(\/|$)/, under('library', 'n5_nav_map')],
  // library
  [/^\/recently-added(\/|$)/, under('library', 'n5_nav_recently_added')],
  [/^\/archive(\/|$)/, under('library', 'n5_nav_archive')],
  [/^\/trash(\/|$)/, under('library', 'n5_nav_trash')],
  [/^\/locked(\/|$)/, under('library', 'n5_nav_locked')],
  [/^\/tags(\/|$)/, under('library', 'n5_nav_tags')],
  [/^\/folders(\/|$)/, under('library', 'n5_nav_folders')],
  [/^\/sharing(\/|$)/, under('library', 'n5_nav_sharing')],
  [/^\/shared-links(\/|$)/, under('library', 'n5_nav_shared_links')],
  [/^\/partners\//, under('library', 'n5_nav_sharing')],
  [/^\/utilities\/./, under('library', 'n5_nav_utilities', { href: '/utilities', label: 'n5_nav_utilities' })],
  [/^\/utilities$/, under('library', 'n5_nav_utilities')],
  [/^\/workflows(\/|$)/, under('library', 'n5_nav_utilities', { href: '/utilities', label: 'n5_nav_utilities' })],
  [/^\/import(\/|$)/, under('library', 'n5_nav_import')],
  // the edit projects (on the collections tab too)
  [new RegExp(`^/projects/${ID}`), under('library', 'n5_projects', { href: '/projects', label: 'n5_projects' })],
  [/^\/projects$/, under('library', 'n5_projects')],
  [/^\/memories$/, under('library', 'n5_nav_memories')],
  [/^\/settings\/./, under('library', 'n5_nav_settings', { href: '/settings', label: 'n5_nav_settings' })],
  [/^\/settings$/, under('library', 'n5_nav_settings')],
  [
    /^\/user-settings(\/|$)/,
    under('library', 'n5_nav_immich_settings', { href: '/settings', label: 'n5_nav_settings' }),
  ],
];

// a search opened on the collections tab (a place's photos) stays under it and goes back to it; the same search from
// the photos' own search stays under the photos (what is tapped in 合集 opens in 合集, no jumping between tabs)
const IN = 'in';
export const inLibrary = (href: string) => `${href}${href.includes('?') ? '&' : '?'}${IN}=library`;
export const isInLibrary = (params: Pick<URLSearchParams, 'get'>) => params.get(IN) === 'library';

// search: the address's query string; the search page with a query is its results, a page under the photos (or the
// collections, opened there)
export const navEntry = (pathname: string, search = ''): NavEntry | undefined => {
  if (pathname === '/search') {
    const params = new URLSearchParams(search);
    if (isInLibrary(params)) {
      return under('library', 'n5_nav_places');
    }
    if (params.has('query')) {
      return under('photos', 'n5_nav_search');
    }
  }
  for (const tab of TABS) {
    if (pathname === tab.href) {
      return { tab: tab.tab, level: 'root', title: tab.title };
    }
  }
  return RULES.find(([pattern]) => pattern.test(pathname))?.[1];
};
