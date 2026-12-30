import { n5t } from '#lib/n5/i18n.ts';
import { getAllAlbumsQuery } from '#lib/queries/album.query.ts';
import { queryClient } from '#lib/queries/client.ts';
import { authenticate } from '#lib/utils/auth.ts';
import { get } from 'svelte/store';
import type { PageLoad } from './$types';

export const load = (async ({ url }) => {
  await authenticate(url);
  await queryClient.query({ ...getAllAlbumsQuery(), staleTime: 0 });

  return {
    meta: {
      title: get(n5t)('n5_nav_albums'),
    },
  };
}) satisfies PageLoad;
