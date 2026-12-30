import { loadFootageSpaces } from '#lib/n5/footage-spaces.svelte.ts';
import { n5t } from '#lib/n5/i18n.ts';
import { authenticate } from '#lib/utils/auth.ts';
import { getFormatter } from '#lib/utils/i18n.ts';
import { get } from 'svelte/store';
import type { PageLoad } from './$types';

// n5: 「全部素材」, the footage of your footage spaces by the date it was shot
export const load = (async ({ url }) => {
  await authenticate(url);
  await getFormatter();
  const spaces = await loadFootageSpaces();

  return {
    spaces,
    meta: {
      title: get(n5t)('n5_all_footage'),
    },
  };
}) satisfies PageLoad;
