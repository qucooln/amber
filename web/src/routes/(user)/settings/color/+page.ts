import { n5t } from '#lib/n5/i18n.ts';
import { authenticate } from '#lib/utils/auth.ts';
import { get } from 'svelte/store';
import type { PageLoad } from './$types';

// n5 (Amber): our own settings (see lib/n5/settings)
export const load = (async ({ url }) => {
  await authenticate(url);
  return {
    meta: {
      title: get(n5t)('n5_nav_color_restore'),
    },
  };
}) satisfies PageLoad;
