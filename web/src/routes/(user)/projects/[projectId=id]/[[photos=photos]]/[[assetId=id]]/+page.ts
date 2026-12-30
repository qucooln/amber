import { getProject } from '#lib/n5/project/project-api.ts';
import { authenticate } from '#lib/utils/auth.ts';
import { getFormatter } from '#lib/utils/i18n.ts';
import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// n5: one edit project; opening an item in the viewer changes the url but does not load the project again
export const load = (async ({ url, params, depends, untrack }) => {
  depends('n5:project');
  await authenticate(untrack(() => url));
  await getFormatter();
  const project = await getProject(params.projectId).catch(() => error(404, 'Project not found'));

  return {
    project,
    meta: {
      title: project.name,
    },
  };
}) satisfies PageLoad;
