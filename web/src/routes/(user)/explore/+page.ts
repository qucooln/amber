import { n5t } from '#lib/n5/i18n.ts';
import { queryClient } from '#lib/queries/client.ts';
import { getAllPeopleQuery } from '#lib/queries/person.query.ts';
import { getExploreDataQuery } from '#lib/queries/search.query.ts';
import { authenticate } from '#lib/utils/auth.ts';
import { get } from 'svelte/store';
import type { PageLoad } from './$types';

// n5 (Amber): memories are not on the explore tab any more (library → memories, the photos page)
export const load = (async ({ url }) => {
  await authenticate(url);
  await Promise.all([
    queryClient.query({ ...getAllPeopleQuery({ withHidden: false }), staleTime: 0 }),
    queryClient.query({ ...getExploreDataQuery(), staleTime: 0 }),
  ]);

  return {
    meta: {
      title: get(n5t)('n5_nav_explore'),
    },
  };
}) satisfies PageLoad;
