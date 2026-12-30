import { leafOf } from '#lib/n5/album-path.ts';
import { getAllAlbumsQuery } from '#lib/queries/album.query.ts';
import { queryClient } from '#lib/queries/client.ts';
import { authenticate } from '#lib/utils/auth.ts';
import type { PageLoad } from './$types';

// n5 (Amber): a folder of albums (a prefix of album names, see album-path.ts) as a page of its own
export const load = (async ({ url }) => {
  await authenticate(url);
  await queryClient.query({ ...getAllAlbumsQuery(), staleTime: 0 });
  const path = url.searchParams.get('path') ?? '';

  return {
    path,
    meta: {
      title: leafOf(path),
    },
  };
}) satisfies PageLoad;
