import { n5t } from '#lib/n5/i18n.ts';
import { authenticate } from '#lib/utils/auth.ts';
import { get } from 'svelte/store';
import type { PageLoad } from './$types';

export const load = (async ({ url }) => {
  await authenticate(url, { admin: true });
  return { meta: { title: get(n5t)('n5_va_title') } };
}) satisfies PageLoad;
