import { loadCollections } from '#lib/n5/collection/collections.svelte.ts';
import { loadFootageSpaces } from '#lib/n5/footage-spaces.svelte.ts';
import { n5t } from '#lib/n5/i18n.ts';
import { authenticate } from '#lib/utils/auth.ts';
import { getFormatter } from '#lib/utils/i18n.ts';
import { get } from 'svelte/store';
import type { PageLoad } from './$types';

// n5: 「合集」, your collections in the footage section
export const load = (async ({ url }) => {
  await authenticate(url);
  await getFormatter();
  const [list] = await Promise.all([loadCollections().catch(() => []), loadFootageSpaces()]);

  return {
    list,
    meta: {
      title: get(n5t)('n5_collections'),
    },
  };
}) satisfies PageLoad;
