import { handleError } from '#lib/utils/handle-error.ts';
import { modalManager } from '@immich/ui';
import { mdiFilmstripBoxMultiple } from '@mdi/js';
import { get } from 'svelte/store';
import { goto } from '$app/navigation';
import FolderNameModal from '../FolderNameModal.svelte';
import { n5t } from '../i18n.ts';
import { createProject } from './project-api.ts';
import { loadProjects } from './projects.svelte.ts';

// n5: ask for a name, make the project folder and open it
export const newProject = async () => {
  const $n5t = get(n5t);
  const name = await modalManager.show(FolderNameModal, {
    title: $n5t('n5_new_project'),
    label: $n5t('n5_project_name'),
    submitText: $n5t('n5_new_project'),
    icon: mdiFilmstripBoxMultiple,
  });
  if (!name) {
    return;
  }
  try {
    const { id } = await createProject(name);
    await loadProjects().catch(() => {});
    await goto(`/projects/${id}`);
  } catch (error) {
    handleError(error, $n5t('n5_project_not_saved'));
  }
};
