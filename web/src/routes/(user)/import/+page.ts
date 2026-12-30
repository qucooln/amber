import { n5t } from '#lib/n5/i18n.ts';
import { authenticate } from '#lib/utils/auth.ts';
import { getFormatter } from '#lib/utils/i18n.ts';
import { get } from 'svelte/store';
import type { PageLoad } from './$types';

// n5: importing a memory card into the photo library (only what was not imported before)
export const load = (async ({ url }) => {
  await authenticate(url);
  await getFormatter();

  return {
    meta: {
      title: get(n5t)('n5_import_card'),
    },
  };
}) satisfies PageLoad;
