import { authManager } from '#lib/managers/auth-manager.svelte.ts';
import { factory } from '#test/unit/factories.ts';
import { test } from '#test/unit/fixtures.ts';
import Page from './+page.svelte';
import { load } from './+page.ts';

const rows = () =>
  [...document.querySelectorAll<HTMLAnchorElement>('[data-n5-library-row]')].map((row) => [
    row.dataset.n5LibraryRow,
    row.getAttribute('href'),
  ]);

// n5: the collections tab, was the library tab (LibraryHome in lib/n5/library)
describe('library page', () => {
  test('lists every place outside the other tabs, in the groups of the design', async ({ render }) => {
    authManager.setUser(factory.user({ name: 'Sam' }));
    authManager.setPreferences(factory.preferences());
    await render(Page, load);

    // n5: favorites sit with the albums, videos are a search
    expect(rows()).toEqual([
      ['n5_nav_import', '/import'],
      ['n5_col_shared_albums', '/sharing'],
      ['n5_nav_shared_links', '/shared-links'],
      ['n5_nav_partners', '/sharing'],
      ['n5_nav_recently_added', '/recently-added'],
      ['n5_nav_memories', '/memories'],
      ['n5_nav_tags', '/tags'],
      ['n5_nav_folders', '/folders'],
      ['n5_nav_duplicates', '/utilities/duplicates'],
      ['n5_nav_large_files', '/utilities/large-files'],
      ['n5_nav_archive', '/archive'],
      ['n5_nav_locked', '/locked'],
      ['n5_nav_trash', '/trash'],
      ['n5_nav_utilities', '/utilities'],
    ]);
    // the account: the avatar at the top right
    expect(document.querySelector('[data-n5-account]')!.getAttribute('href')).toBe('/settings');
    // what the albums and explore tabs held, above: the places (the map first) and the albums
    const places = [...document.querySelectorAll('[data-n5-col-places] a')].map((a) => a.getAttribute('href'));
    expect(places.slice(0, 2)).toEqual(['/places', '/map']);
  });

  test('shows the counts as they come in', async ({ api, render }) => {
    api.on({
      getAssetStatistics: ({ params }) => {
        const query = params as { isFavorite?: boolean; isTrashed?: boolean; visibility?: string };
        if (query.isFavorite) {
          return { json: { images: 1200, videos: 4, total: 1204 } };
        }
        if (query.isTrashed) {
          return { json: { images: 28, videos: 0, total: 28 } };
        }
        return { json: { images: 0, videos: query.visibility === 'timeline' ? 4127 : 0, total: 245 } };
      },
    });
    await render(Page, load);

    const countOf = (label: string) =>
      document.querySelector(`[data-n5-library-row="${CSS.escape(label)}"] .tabular-nums`)?.textContent ?? null;
    await expect.poll(() => countOf('n5_nav_trash')).toBe('28');
    expect(countOf('n5_nav_recently_added')).toBeNull();
  });
});
