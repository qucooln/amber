import { expect, test } from '#test/medium/fixtures.ts';
import type { Page, Route } from '@playwright/test';
import { go, phoneWithLens, type Seeded } from './lens-phone.ts';

// n5: on a phone the photos page's search reads what is typed into chips and keeps the
// page: its timeline, year and rings show only what it finds, so it can be seen from afar (lib/n5/search,
// lib/n5/library/library-set.svelte.ts; the server: server/src/n5/library/library-set.service.ts, here played by the
// routes below over the seeded photos)

type Conditions = { when?: { from: string; to: string }[] };

const serveSets = async (phone: Page, assets: Seeded) => {
  const sets = new Map<string, Set<string>>();
  const posted: Conditions[] = [];
  const within = (conditions: Conditions) =>
    assets.filter(
      ({ localDateTime }) =>
        !conditions.when ||
        conditions.when.some(({ from, to }) => localDateTime.slice(0, 10) >= from && localDateTime.slice(0, 10) <= to),
    );
  const ofSet = (route: Route) => sets.get(new URL(route.request().url()).searchParams.get('set') ?? '');

  await phone.route('**/api/n5/library/vocab', (route) =>
    route.fulfill({ json: { places: [{ name: 'Iceland', kind: 'country', count: 3 }], people: [] } }),
  );
  await phone.route('**/api/n5/library/filter', (route) =>
    route.fulfill({ json: { cameras: [], months: [], assetIds: null } }),
  );
  await phone.route('**/api/n5/library/set', (route) => {
    const conditions = route.request().postDataJSON() as Conditions;
    posted.push(conditions);
    const found = within(conditions);
    const key = (posted.length.toString(16) + 'a'.repeat(32)).slice(0, 32);
    sets.set(key, new Set(found.map(({ id }) => id)));
    const years = [...new Set(found.map(({ localDateTime }) => Number(localDateTime.slice(0, 4))))].sort(
      (a, b) => a - b,
    );
    return route.fulfill({
      json: { key, count: found.length, photos: found.length, videos: 0, years, relax: [] },
    });
  });
  // the timeline of a set: upstream's, only its photos
  await phone.route('**/api/n5/timeline/buckets*', async (route) => {
    const ids = ofSet(route);
    if (!ids) {
      return route.fulfill({ status: 404, json: {} });
    }
    const counts = new Map<string, number>();
    for (const { id, localDateTime } of assets) {
      if (!ids.has(id)) {
        continue;
      }
      const month = `${localDateTime.slice(0, 7)}-01`;
      counts.set(month, (counts.get(month) ?? 0) + 1);
    }
    const json = [...counts]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([timeBucket, count]) => ({ timeBucket, count }));
    return route.fulfill({ json });
  });
  // a month of it: upstream's (the sets here are whole years: all of a month's photos are in them)
  await phone.route('**/api/n5/timeline/bucket?*', (route) =>
    ofSet(route)
      ? route.fallback({ url: route.request().url().replace('/api/n5/timeline/bucket', '/api/timeline/bucket') })
      : route.fulfill({ status: 404, json: {} }),
  );
  // the year and the rings of a set: only its photos (lens-phone.ts answers for them all)
  await phone.route('**/api/n5/lens/overview*', async (route) => {
    const set = new URL(route.request().url()).searchParams.get('set');
    const ids = set ? sets.get(set) : undefined;
    const rows = assets.filter(({ id }) => !ids || ids.has(id));
    const years = [...new Set(rows.map(({ localDateTime }) => Number(localDateTime.slice(0, 4))))].sort(
      (a, b) => b - a,
    );
    return route.fulfill({
      json: {
        years: years.map((year) => {
          const list = rows.filter(({ localDateTime }) => localDateTime.startsWith(String(year)));
          return {
            year,
            count: list.length,
            reps: list.slice(0, 21).map(({ id, thumbhash, localDateTime }) => ({
              id,
              thumbhash,
              from: localDateTime.slice(0, 23),
              to: localDateTime.slice(0, 23),
            })),
          };
        }),
        rings: years.map((year) => ({ year, days: [180, 1, 0x80_80_80] })),
      },
    });
  });
  return { posted, sets };
};

test.describe('the photos search in place on a phone', () => {
  test('what it finds is all the page shows, from the timeline to the rings', async ({ page, data }) => {
    const assets = data.addTimeline({ years: 3 }) as unknown as Seeded;
    const phone = await phoneWithLens(page, assets);
    try {
      const { posted, sets } = await serveSets(phone, assets);
      const oldest = Math.min(...assets.map(({ localDateTime }) => Number(localDateTime.slice(0, 4))));
      const inOldest = assets.filter(({ localDateTime }) => localDateTime.startsWith(String(oldest)));

      await phone.locator('[data-n5-photos-search]').click();
      const field = phone.getByRole('searchbox', { name: 'Search photos' });
      await field.fill(`${oldest} photos`);
      // read into a chip as it is typed, and counted a moment after
      await expect(phone.locator('[data-n5-search-chips] [data-n5-query-chip]')).toHaveText([`When ${oldest}`]);
      await expect(phone.locator('[data-n5-search-found]')).toContainText(`${inOldest.length} photos`);
      expect(posted.at(-1)).toEqual({ when: [{ from: `${oldest}-01-01`, to: `${oldest}-12-31` }] });

      await phone.locator('[data-n5-search-panel] form').getByRole('button', { name: 'Done' }).click();
      await expect(phone).toHaveURL(new RegExp(String.raw`/photos\?q=${oldest}`));
      // kept under the title, the page saying it is filtered
      await expect(phone.locator('[data-n5-search-chip] [data-n5-query-chip]')).toHaveText([`When ${oldest}`]);
      await expect(phone.locator('[data-n5-photos-place]')).toContainText('Filtered');

      // the timeline: only that year's photos
      const shown = () =>
        phone.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('#asset-grid [data-asset-id]')].map(
            (element) => element.dataset.assetId!,
          ),
        );
      const found = [...sets.values()].at(-1)!;
      await expect
        .poll(async () => {
          const ids = await shown();
          return ids.length;
        })
        .toBeGreaterThan(0);
      const first = await shown();
      expect(first.every((id) => found.has(id))).toBe(true);
      await expect(phone.locator('[data-n5-photos-title]')).toContainText(String(oldest));

      // from afar: the year and the rings, that year only
      await phone.route('**/api/n5/lens/overview*', async (route) => {
        const set = new URL(route.request().url()).searchParams.get('set');
        const ids = set ? sets.get(set) : undefined;
        const years = ids
          ? [oldest]
          : [...new Set(assets.map(({ localDateTime }) => Number(localDateTime.slice(0, 4))))];
        const rows = assets.filter(({ id }) => !ids || ids.has(id));
        return route.fulfill({
          json: {
            years: years.map((year) => {
              const list = rows.filter(({ localDateTime }) => localDateTime.startsWith(String(year)));
              return {
                year,
                count: list.length,
                reps: list.slice(0, 21).map(({ id, thumbhash, localDateTime }) => ({
                  id,
                  thumbhash,
                  from: localDateTime.slice(0, 23),
                  to: localDateTime.slice(0, 23),
                })),
              };
            }),
            rings: years.map((year) => ({ year, days: [180, 1, 0x80_80_80] })),
          },
        });
      });
      await go(phone, 'year');
      await expect(phone.locator('[data-n5-year-grid] .n5-year-title')).toHaveCount(1);
      await go(phone, 'rings');
      await expect(phone.locator('[data-n5-photos-title]')).toHaveText(String(oldest));
      await go(phone, 'all');

      // its cross: all the photos again
      await phone.getByRole('button', { name: `Remove ${oldest}` }).click();
      await expect(phone).toHaveURL(/\/photos$/);
      await expect(phone.locator('[data-n5-photos-place]')).not.toContainText('Filtered');
      await expect
        .poll(async () => {
          const ids = await shown();
          return ids.some((id) => !found.has(id));
        })
        .toBe(true);
    } finally {
      await phone.close();
    }
  });
});
