<script lang="ts">
  import { initInput } from '#lib/actions/focus.ts';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { getBytesWithUnit } from '#lib/utils/byte-units.ts';
  import { Icon, Modal, ModalBody, toastManager } from '@immich/ui';
  import { mdiPlus } from '@mdi/js';
  import { onMount } from 'svelte';
  import { n5t, type N5Message } from '../i18n.ts';
  import { ProjectError, createProject, exportToProject, type ExportResult, type Project } from './project-api.ts';
  import { loadProjects, projects, watchExports } from './projects.svelte.ts';

  // n5: where the selection is exported to (copied): the upstream "add to album" dialog, listing edit projects
  type Props = {
    assetIds: string[];
    onClose: (result?: { project: Project; result: ExportResult }) => void;
  };

  const { assetIds, onClose }: Props = $props();

  let search = $state('');
  let busy = $state(false);

  onMount(() => {
    void loadProjects().catch(() => {});
  });

  const query = $derived(search.trim());
  const list = $derived(projects.list?.filter(({ missing }) => !missing) ?? []);
  const found = $derived(query ? list.filter(({ name }) => name.toLowerCase().includes(query.toLowerCase())) : list);

  const size = (bytes: number) => {
    const [value, unit] = getBytesWithUnit(bytes);
    return `${value} ${unit}`;
  };

  const parts = (name: string) => {
    const at = query ? name.toLowerCase().indexOf(query.toLowerCase()) : -1;
    return at < 0
      ? [name, '', '']
      : [name.slice(0, at), name.slice(at, at + query.length), name.slice(at + query.length)];
  };

  const reason = (error: unknown) => {
    const code = error instanceof ProjectError ? error.message : '';
    const known: Record<string, N5Message> = {
      'no-space': 'n5_export_no_space',
      'project-missing': 'n5_export_project_missing',
    };
    return $n5t(known[code] ?? 'n5_export_failed');
  };

  const exportTo = async (project: Project) => {
    if (busy) {
      return;
    }
    busy = true;
    try {
      const result = await exportToProject(project.id, assetIds);
      const message = result.queued
        ? $n5t(result.skipped ? 'n5_export_started_skipped' : 'n5_export_started', {
            count: result.queued,
            name: project.name,
            skipped: result.skipped,
          })
        : $n5t('n5_export_nothing', { count: result.skipped, name: project.name });
      toastManager.success(message);
      if (result.notAllowed) {
        toastManager.warning($n5t('n5_export_not_allowed', { count: result.notAllowed }));
      }
      if (result.queued) {
        watchExports();
      }
      onClose({ project, result });
    } catch (error) {
      toastManager.warning(reason(error));
    } finally {
      busy = false;
    }
  };

  const exportToNew = async () => {
    if (busy) {
      return;
    }
    busy = true;
    try {
      const project = await createProject(query || $n5t('n5_new_project'));
      busy = false;
      await exportTo(project);
      void loadProjects().catch(() => {});
    } catch (error) {
      busy = false;
      toastManager.warning(
        error instanceof ProjectError && error.message === 'invalid-name'
          ? $n5t('n5_project_not_saved')
          : reason(error),
      );
    }
  };

  const onkeydown = (event: KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      const [first] = found;
      if (query && found.every(({ name }) => name !== query)) {
        void exportToNew();
      } else if (first) {
        void exportTo(first);
      }
    }
  };
</script>

{#snippet row(project: Project)}
  {const [before, match, after] = parts(project.name)}
  <button
    type="button"
    class="my-2 flex w-full gap-4 rounded-xl p-2 text-start transition-colors hover:bg-gray-200 dark:hover:bg-gray-700"
    data-n5-project-pick={project.id}
    disabled={busy}
    onclick={() => exportTo(project)}
  >
    <span class="size-16 shrink-0 rounded-xl bg-slate-300">
      {#if project.coverAssetId}
        <img
          src={getAssetMediaUrl({ id: project.coverAssetId })}
          alt={project.name}
          class="size-full rounded-xl object-cover"
          draggable="false"
        />
      {/if}
    </span>
    <span class="flex h-full flex-col items-start justify-center overflow-hidden">
      <span class="w-full shrink truncate">{before}<b>{match}</b>{after}</span>
      <span class="text-sm">{$n5t('n5_project_files', { count: project.files, size: size(project.bytes) })}</span>
    </span>
  </button>
{/snippet}

<Modal title={$n5t('n5_export_title', { count: assetIds.length })} size="small" onClose={() => onClose()}>
  <ModalBody>
    <div class="mb-2 flex max-h-100 flex-col">
      <input
        class="border-b-4 border-immich-bg px-6 py-2 text-2xl focus:border-immich-primary dark:border-immich-dark-gray dark:focus:border-immich-dark-primary"
        placeholder={$n5t('n5_export_search')}
        aria-label={$n5t('n5_export_search')}
        {onkeydown}
        bind:value={search}
        use:initInput
      />
      <div class="immich-scrollbar overflow-y-auto" data-n5-export-rows>
        <button
          type="button"
          class="flex w-full items-center gap-4 rounded-xl px-6 py-2 transition-colors hover:bg-gray-200 dark:hover:bg-gray-700"
          data-n5-export-new
          disabled={busy}
          onclick={exportToNew}
        >
          <div class="flex size-12 items-center justify-center">
            <Icon icon={mdiPlus} size="30" />
          </div>
          <p>
            {$n5t('n5_export_new')}
            {#if query}<b>{query}</b>{/if}
          </p>
        </button>
        {#if !query && list.length > 0}
          <p class="px-5 py-3 text-xs">{$n5t('n5_export_recent')}</p>
          {#each list.slice(0, 3) as project (project.id)}
            {@render row(project)}
          {/each}
          <p class="px-5 py-3 text-xs">{$n5t('n5_export_all')}</p>
          {#each list as project (project.id)}
            {@render row(project)}
          {/each}
        {:else if query && found.length > 0}
          <p class="px-5 py-3 text-xs">{$n5t('n5_export_found')}</p>
          {#each found as project (project.id)}
            {@render row(project)}
          {/each}
        {:else if query}
          <p class="px-5 py-1 text-sm">{$n5t('n5_export_none_named')}</p>
        {/if}
      </div>
    </div>
  </ModalBody>
</Modal>
