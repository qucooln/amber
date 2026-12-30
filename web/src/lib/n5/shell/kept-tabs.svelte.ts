// n5: the tab pages kept, as an iPhone app's tabs (TabHost, on a phone): a tab's page, once opened, stays; hidden
// while another tab or a page over it shows, shown again as it was (where it was scrolled, its photos laid out and
// decoded, its filter), its data refreshed underneath. Upstream's pages are routes: each tab tapped was a new page,
// built again from nothing (the photos asked the server again, grey squares until laid out, back at the top).
// What a kept page needs: which tab it is, whether it shows, and the address it last showed with (the address changes
// while it is hidden, to other pages': what it reads from it must not follow).
import { getContext, setContext } from 'svelte';
import { page } from '$app/state';
import type { Tab } from './nav-model.ts';

// an address as SvelteKit gives it (read only)
export type Address = typeof page.url;
export type KeptTab = { readonly tab: Tab; readonly active: boolean; readonly url: Address };

const KEY = Symbol('n5-kept-tab');
export const provideKeptTab = (kept: KeptTab) => setContext(KEY, kept);
// undefined: not in a kept tab (a page under a tab, a desktop)
export const keptTab = () => getContext<KeptTab | undefined>(KEY);

// the tab roots, by route
const ROUTES: Record<string, Tab> = {
  '/(user)/photos/[[assetId=id]]': 'photos',
  '/(user)/library': 'library',
};
export const tabRootOf = (routeId: string | null | undefined): Tab | undefined =>
  routeId ? ROUTES[routeId] : undefined;

// where each tab was last (the tab bar goes back there, as an app's tab keeps its place); not an open photo nor the
// photo to scroll to
export const lastTabUrl = $state<Partial<Record<Tab, string>>>({});
export const placeOf = (url: Address) => {
  const search = url.search
    .slice(1)
    .split('&')
    .filter((part) => part && !part.startsWith('at='))
    .join('&');
  const path = url.pathname.startsWith('/photos/') ? '/photos' : url.pathname;
  return search ? `${path}?${search}` : path;
};

// what is on the screen: not in a hidden tab
export const HIDDEN_TAB = '[data-n5-tab-hidden]';
export const shownElements = <T extends Element = HTMLElement>(selector: string, root: ParentNode = document) =>
  [...root.querySelectorAll<T>(selector)].filter((element) => !element.closest(HIDDEN_TAB));
export const shownElement = <T extends Element = HTMLElement>(selector: string, root: ParentNode = document) =>
  shownElements<T>(selector, root)[0] ?? null;

// a memory opened from a page (the photos' featured memory, a memory card) closes back to that page, as an app does
// (upstream went to the memories list, a page under another tab): where the way into the memories came from
const MEMORY = '/(user)/memories/[id]';
let memoryOrigin: string | undefined;
export const noteMemoryOrigin = (
  from: { url: URL; route: { id: string | null } } | null,
  to: { route: { id: string | null } } | null,
) => {
  const into = to?.route.id?.startsWith(MEMORY);
  const within = from?.route.id?.startsWith(MEMORY);
  if (into && !within && from) {
    memoryOrigin = from.url.pathname + from.url.search;
  } else if (!into) {
    memoryOrigin = undefined;
  }
};
export const memoryExit = () => memoryOrigin;
