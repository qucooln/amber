<script lang="ts">
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { getBytesWithUnit } from '#lib/utils/byte-units.ts';
  import { Icon } from '@immich/ui';
  import { mdiPlus, mdiSd } from '@mdi/js';
  import { onMount } from 'svelte';
  import { n5t } from '../i18n.ts';
  import { newProject } from '../project/project-actions.ts';
  import { loadProjects, projects } from '../project/projects.svelte.ts';
  import SectionHead from './SectionHead.svelte';

  onMount(() => {
    if (!projects.list) {
      void loadProjects().catch(() => {});
    }
  });

  const size = (bytes: number) => {
    const [value, unit] = getBytesWithUnit(bytes);
    return `${value} ${unit}`;
  };
</script>

<section class="pt-2 pb-3.5" data-n5-col-edit>
  <SectionHead title="n5_col_edit" href="/projects" count={projects.list?.length} />
  <a
    href="/import"
    class="mx-[18px] mb-3 flex items-center gap-3 rounded-2xl bg-n5-surface px-3.5 py-3 md:mb-3"
    data-n5-library-row="n5_nav_import"
  >
    <Icon icon={mdiSd} size="22" class="shrink-0 text-n5-muted" />
    <span class="min-w-0 flex-1 truncate text-[15px] text-n5-fg">{$n5t('n5_nav_import')}</span>
    <span class="rounded-full bg-n5-fg/10 px-3 py-1.5 text-[13px] font-[650] text-n5-accent-text">
      {$n5t('n5_col_import_go')}
    </span>
  </a>
  <!-- a computer: the projects as a grid, not a row to scroll -->
  <div
    class="flex scrollbar-hidden gap-2.5 overflow-x-auto px-[18px] md:grid md:grid-cols-[repeat(auto-fill,minmax(230px,1fr))] md:gap-3 md:overflow-visible"
  >
    {#each projects.list ?? [] as project (project.id)}
      <a
        href="/projects/{project.id}"
        class={['w-[172px] shrink-0 md:w-auto', project.missing && 'opacity-50']}
        data-n5-col-project={project.id}
      >
        <span class="relative block h-[112px] overflow-hidden rounded-[14px] bg-n5-surface md:h-[84px]">
          {#if project.coverAssetId}
            <img
              src={getAssetMediaUrl({ id: project.coverAssetId })}
              alt=""
              class="absolute inset-0 size-full object-cover"
              loading="lazy"
            />
          {/if}
        </span>
        <span class="mt-1.5 block truncate text-[14px] font-[650] text-n5-fg">{project.name}</span>
        <span class="block truncate text-[12px] text-n5-muted tabular-nums">
          {$n5t('n5_project_files', { count: project.files, size: size(project.bytes) })}
        </span>
      </a>
    {/each}
    <button type="button" class="w-[172px] shrink-0 text-left md:w-auto" onclick={newProject} data-n5-col-new-project>
      <span
        class="grid h-[112px] place-items-center rounded-[14px] border border-dashed border-n5-line text-n5-muted md:h-[84px]"
      >
        <Icon icon={mdiPlus} size="26" aria-hidden />
      </span>
      <span class="mt-1.5 block truncate text-[14px] font-[650] text-n5-fg">{$n5t('n5_new_project')}</span>
    </button>
  </div>
</section>
