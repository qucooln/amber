import { getCollection } from '#lib/n5/collection/collections.svelte.ts';
import { loadFootageSpaces } from '#lib/n5/footage-spaces.svelte.ts';
import { authenticate } from '#lib/utils/auth.ts';
import { getFormatter } from '#lib/utils/i18n.ts';
import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// n5: one collection; opening an item in the viewer changes the url but does not load the collection again
export const load = (async ({ url, params, depends, untrack }) => {
  depends('n5:collection');
  await authenticate(untrack(() => url));
  await getFormatter();
  const [collection] = await Promise.all([
    getCollection(params.collectionId).catch(() => error(404, 'Collection not found')),
    loadFootageSpaces(),
  ]);

  return {
    collection,
    meta: {
      title: collection.name,
    },
  };
}) satisfies PageLoad;
