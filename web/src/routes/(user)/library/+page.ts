import { n5t } from '#lib/n5/i18n.ts';
import { authenticate } from '#lib/utils/auth.ts';
import { getAllPeople, getExploreData } from '@immich/sdk';
import { get } from 'svelte/store';
import type { PageLoad } from './$types';

// n5: Amber's collections tab (was the library tab): people, places, albums, footage collections, then everything
// that is not a timeline of its own, in groups. People and places as explore had them (left out if they fail)
export const load = (async ({ url }) => {
  await authenticate(url);
  const [explore, people] = await Promise.all([
    getExploreData().catch(() => []),
    getAllPeople({ withHidden: false }).catch(() => undefined),
  ]);
  return {
    explore,
    people,
    meta: {
      title: get(n5t)('n5_nav_library'),
    },
  };
}) satisfies PageLoad;
