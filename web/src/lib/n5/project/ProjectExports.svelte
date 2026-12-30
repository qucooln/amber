<script lang="ts">
  import { portal } from '#lib/elements/Portal.svelte';
  import { getBytesWithUnit } from '#lib/utils/byte-units.ts';
  import { Icon } from '@immich/ui';
  import { mdiCheck, mdiChevronDown, mdiChevronUp, mdiClose, mdiExport } from '@mdi/js';
  import { goto } from '$app/navigation';
  import { n5t } from '../i18n.ts';
  import { panelStack } from '../panel-stack.ts';
  import { cancelExports, type ExportItem } from './project-api.ts';
  import { dismissExports, exportsState, watchExports } from './projects.svelte.ts';

  // n5: exports under way, in a corner (like the upload panel); stays until closed once everything is through.
  // in the corner of every page, with the upload panel (panel-stack.ts)
  const items = $derived(exportsState.dismissed ? [] : (exportsState.data?.items ?? []));
  const running = $derived(exportsState.data?.running ?? false);
  const done = $derived(items.filter(({ status }) => status === 'done').length);
  const failed = $derived(items.filter(({ status }) => status === 'failed').length);
  const project = $derived(items.at(-1));
  const names = $derived([...new Set(items.map((item) => item.project))].join('、'));
  const total = $derived(items.reduce((sum, item) => sum + item.size, 0));
  const copied = $derived(items.reduce((sum, item) => sum + item.copied, 0));

  const size = (bytes: number) => {
    const [value, unit] = getBytesWithUnit(bytes);
    return `${value} ${unit}`;
  };

  const percent = (item: ExportItem) =>
    item.status === 'done' ? 100 : Math.floor((item.copied / Math.max(item.size, 1)) * 100);

  const statusText = (item: ExportItem) => {
    switch (item.status) {
      case 'done': {
        return $n5t('n5_export_checked');
      }
      case 'failed': {
        return $n5t('n5_export_error', { reason: item.error ?? '' });
      }
      case 'copying': {
        return $n5t('n5_export_copying', { percent: percent(item), size: size(item.size) });
      }
      default: {
        return $n5t('n5_export_waiting');
      }
    }
  };

  // folded down to the header, so it does not cover the photos (on a phone it takes half the screen)
  let folded = $state(false);

  const cancel = async () => {
    await cancelExports().catch(() => {});
    watchExports();
  };
</script>

{#if items.length > 0}
  <section
    {@attach portal(panelStack())}
    class="pointer-events-auto rounded-2xl border border-gray-200 bg-light shadow-xl dark:border-gray-700"
    aria-label={$n5t('n5_export_to_project')}
    data-n5-exports
  >
    <header class="flex items-center gap-2 border-b border-gray-200 px-4 py-2 dark:border-gray-700">
      <Icon icon={mdiExport} size="1.1em" class="text-primary" aria-hidden />
      <h2 class="flex-1 text-sm font-medium">
        {running ? $n5t('n5_exporting', { name: names, done, total: items.length }) : $n5t('n5_exports_done')}
      </h2>
      <button
        type="button"
        class="rounded-full p-1 text-gray-500 hover:bg-subtle"
        aria-label={$n5t(folded ? 'n5_exports_unfold' : 'n5_exports_fold')}
        aria-expanded={!folded}
        onclick={() => (folded = !folded)}
      >
        <Icon icon={folded ? mdiChevronUp : mdiChevronDown} size="1.1em" aria-hidden />
      </button>
      {#if !running}
        <button
          type="button"
          class="rounded-full p-1 text-gray-500 hover:bg-subtle"
          aria-label={$n5t('n5_uploads_close')}
          onclick={dismissExports}
        >
          <Icon icon={mdiClose} size="1.1em" aria-hidden />
        </button>
      {/if}
    </header>
    {#if !running}
      <p class="px-4 pt-2 text-sm">
        {$n5t('n5_exports_done_detail', { count: done })}{#if failed}
          · <span class="text-red-600">{$n5t('n5_exports_failed_detail', { count: failed })}</span>{/if}
      </p>
    {/if}
    <ul class={['max-h-36 overflow-y-auto px-4 py-2 sm:max-h-64', folded && 'hidden']}>
      {#each items as item (item.projectId + item.path)}
        <li class="py-1.5">
          <div class="flex items-center gap-2 text-sm">
            <span class="min-w-0 flex-1 truncate" title={item.path}>{item.path.split('/').at(-1)}</span>
            {#if item.status === 'done'}
              <Icon icon={mdiCheck} size="1em" class="shrink-0 text-green-600" aria-hidden />
            {/if}
          </div>
          <div class="mt-1 h-1 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
            <div
              class={['h-full', item.status === 'failed' ? 'bg-red-500' : 'bg-primary']}
              style:width={`${percent(item)}%`}
            ></div>
          </div>
          <p class={['mt-0.5 text-xs', item.status === 'failed' ? 'text-red-600' : 'text-gray-500']}>
            {statusText(item)}
          </p>
        </li>
      {/each}
    </ul>
    <div class="flex items-center gap-2 border-t border-gray-200 px-4 py-2 text-xs text-gray-500 dark:border-gray-700">
      <span class="flex-1">{running ? $n5t('n5_export_speed', { copied: size(copied), total: size(total) }) : ''}</span>
      {#if running}
        <button type="button" class="rounded-lg px-3 py-1 text-primary hover:bg-subtle" onclick={cancel}>
          {$n5t('n5_export_cancel')}
        </button>
      {:else if project}
        <button
          type="button"
          class="rounded-lg bg-primary px-3 py-1 text-light hover:bg-primary/80"
          onclick={() => goto(`/projects/${project.projectId}`)}
        >
          {$n5t('n5_view_project')}
        </button>
      {/if}
    </div>
  </section>
{/if}
