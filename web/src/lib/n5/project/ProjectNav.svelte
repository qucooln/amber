<script lang="ts">
  import { Icon, NavbarGroup, NavbarItem } from '@immich/ui';
  import { mdiFilmstripBoxMultiple, mdiPlus, mdiSd } from '@mdi/js';
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { n5t } from '../i18n.ts';
  import SaveToPhotosSheet from '../save/SaveToPhotosSheet.svelte';
  import FootageUploads from '../upload/FootageUploads.svelte';
  import ProjectExports from './ProjectExports.svelte';
  import { newProject } from './project-actions.ts';
  import { loadProjects, projects, watchExports } from './projects.svelte.ts';

  onMount(() => {
    void loadProjects().catch(() => {});
    // an export started before this page was opened
    watchExports();
  });

  const rowClass =
    'flex w-full place-items-center gap-2 rounded-e-full py-2 pe-4 ps-14 text-sm hover:bg-subtle hover:text-primary dark:text-immich-dark-fg';
  const isCurrent = (id: string) => page.url.pathname.startsWith(`/projects/${id}`);
</script>

<NavbarGroup title={$n5t('n5_edit_section')} size="tiny" />
<NavbarItem
  title={$n5t('n5_import_card')}
  href="/import"
  icon={mdiSd}
  isActive={() => page.url.pathname.startsWith('/import')}
/>
<NavbarItem
  title={$n5t('n5_projects')}
  href="/projects"
  icon={mdiFilmstripBoxMultiple}
  isActive={() => page.url.pathname === '/projects'}
/>
{#each projects.list ?? [] as project (project.id)}
  <a
    href="/projects/{project.id}"
    class="{rowClass} {isCurrent(project.id) ? 'bg-primary/10 text-primary' : ''} {project.missing ? 'opacity-50' : ''}"
    title={project.name}
    data-n5-project-row={project.id}
  >
    <span class="grow truncate">{project.name}</span>
    <span class="text-xs text-gray-500 dark:text-gray-400">{project.files}</span>
  </a>
{/each}
<button type="button" class="{rowClass} text-gray-500 dark:text-gray-400" onclick={newProject}>
  <Icon icon={mdiPlus} size="1.1em" class="shrink-0" aria-hidden />
  <span class="grow truncate text-start">{$n5t('n5_new_project')}</span>
</button>

<!-- the progress of imports and exports, on every page -->
<FootageUploads />
<ProjectExports />
<!-- saving to the photo library on an iPhone -->
<SaveToPhotosSheet />
