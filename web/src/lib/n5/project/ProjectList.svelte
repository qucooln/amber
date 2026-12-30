<script lang="ts">
  import EmptyPlaceholder from '#lib/components/shared-components/EmptyPlaceholder.svelte';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { getBytesWithUnit } from '#lib/utils/byte-units.ts';
  import { n5t } from '../i18n.ts';
  import { projectPath, type Project } from './project-api.ts';

  // n5: the edit projects, as cards (like the album list)
  type Props = { list: Project[] };

  const { list }: Props = $props();

  const size = (bytes: number) => {
    const [value, unit] = getBytesWithUnit(bytes);
    return `${value} ${unit}`;
  };
</script>

{#if list.length > 0}
  <div class="grid grid-auto-fill-56 gap-y-4" data-n5-projects>
    {#each list as project (project.id)}
      <a href="/projects/{project.id}" class="h-fit" data-n5-project={project.id}>
        <div
          class={[
            'group relative rounded-2xl border border-transparent p-5 hover:border-gray-200 hover:bg-gray-100 dark:hover:border-gray-800 dark:hover:bg-gray-900',
            project.missing && 'opacity-50',
          ]}
        >
          {#if project.coverAssetId}
            <img
              src={getAssetMediaUrl({ id: project.coverAssetId })}
              alt={project.name}
              class="aspect-square size-full rounded-xl object-cover transition-all duration-300 hover:shadow-lg"
              draggable="false"
            />
          {:else}
            <div class="aspect-square size-full rounded-xl bg-gray-200 dark:bg-gray-700"></div>
          {/if}
          <div class="mt-4">
            <p
              class="line-clamp-2 w-full text-lg/6 font-semibold wrap-break-word text-black group-hover:text-primary dark:text-white"
              title={project.name}
            >
              {project.name}
            </p>
            <p class="text-sm dark:text-immich-dark-fg">
              {$n5t('n5_project_files', { count: project.files, size: size(project.bytes) })}
            </p>
            <p class="truncate text-sm text-gray-500 dark:text-gray-400">{projectPath(project.name)}</p>
          </div>
        </div>
      </a>
    {/each}
  </div>
{:else}
  <EmptyPlaceholder text={$n5t('n5_project_empty')} class="mx-auto mt-10" />
{/if}
