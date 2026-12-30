import { n5t } from '#lib/n5/i18n.ts';
import { loadProjects } from '#lib/n5/project/projects.svelte.ts';
import { authenticate } from '#lib/utils/auth.ts';
import { getFormatter } from '#lib/utils/i18n.ts';
import { get } from 'svelte/store';
import type { PageLoad } from './$types';

// n5: the edit projects (folders under the projects root)
export const load = (async ({ url }) => {
  await authenticate(url);
  await getFormatter();
  const list = await loadProjects().catch(() => []);

  return {
    list,
    meta: {
      title: get(n5t)('n5_projects'),
    },
  };
}) satisfies PageLoad;
