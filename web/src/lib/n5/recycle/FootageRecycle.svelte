<script lang="ts">
  import empty3Url from '#lib/assets/empty-3.svg';
  import EmptyPlaceholder from '#lib/components/shared-components/EmptyPlaceholder.svelte';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { getBytesWithUnit } from '#lib/utils/byte-units.ts';
  import { handleError } from '#lib/utils/handle-error.ts';
  import { AssetMediaSize } from '@immich/sdk';
  import { Button, Icon, modalManager, toastManager } from '@immich/ui';
  import { mdiDeleteForeverOutline, mdiFolderOutline, mdiRestore } from '@mdi/js';
  import { locale } from 'svelte-i18n';
  import { SvelteSet } from 'svelte/reactivity';
  import type { FootageSpace } from '../footage-spaces.svelte';
  import { n5t, type N5Message } from '../i18n.ts';
  import { summarize, type OrganizeError, type OrganizeResult } from '../organize/organize-tree.ts';
  import { daysLeft, loadRecycle, placeOf, purgeItems, restoreItems, type RecycleItem } from './recycle-data.ts';

  interface Props {
    spaces: FootageSpace[];
  }

  let { spaces }: Props = $props();

  // n5: what was deleted, for 30 days: restore it, or delete it for good now
  const space = $derived(spaces[0]);
  let items = $state<RecycleItem[]>();
  const chosen = new SvelteSet<string>();

  const reload = async () => {
    items = await loadRecycle(space.id);
    for (const id of chosen) {
      if (items.every((item) => item.id !== id)) {
        chosen.delete(id);
      }
    }
  };

  $effect(() => {
    if (space) {
      void reload().catch((error) => handleError(error, $n5t('n5_organize_error_failed')));
    }
  });

  // grouped by the day it was deleted, newest first (the server sends them newest first); dates in the site's language
  const groups = $derived.by(() => {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- rebuilt by the derived each time
    const byDay = new Map<string, RecycleItem[]>();
    for (const item of items ?? []) {
      const day = new Date(item.deletedAt).toLocaleDateString($locale ?? undefined, {
        month: 'long',
        day: 'numeric',
        weekday: 'short',
      });
      byDay.set(day, [...(byDay.get(day) ?? []), item]);
    }
    return [...byDay];
  });

  const size = (bytes: number) => {
    const [value, unit] = getBytesWithUnit(bytes);
    return `${value} ${unit}`;
  };

  const reason = (error: OrganizeError) => $n5t(`n5_organize_error_${error.replaceAll('-', '_')}` as N5Message);

  const report = (results: OrganizeResult[], messages: { all: N5Message; partly: N5Message; none: N5Message }) => {
    const { done, failed } = summarize(results);
    if (failed.length === 0) {
      toastManager.success($n5t(messages.all, { count: done }));
      return;
    }
    const why = `${failed[0].name}：${reason(failed[0].error)}`;
    toastManager.warning(
      done === 0
        ? $n5t(messages.none, { reason: why })
        : $n5t(messages.partly, { count: done, failed: failed.length, reason: why }),
    );
  };

  const restore = async (ids: string[]) => {
    try {
      const { results } = await restoreItems(space.id, ids);
      report(results, { all: 'n5_restored', partly: 'n5_restore_partly', none: 'n5_restore_none' });
      await reload();
    } catch (error) {
      handleError(error, $n5t('n5_organize_error_failed'));
    }
  };

  const purge = async (ids: string[]) => {
    const confirmed = await modalManager.showDialog({
      title: $n5t('n5_purge'),
      prompt: $n5t('n5_purge_prompt', { count: ids.length }),
      confirmText: $n5t('n5_purge'),
      confirmColor: 'danger',
    });
    if (!confirmed) {
      return;
    }
    try {
      const { results } = await purgeItems(space.id, ids);
      report(results, { all: 'n5_purged', partly: 'n5_delete_partly', none: 'n5_delete_none' });
      await reload();
    } catch (error) {
      handleError(error, $n5t('n5_organize_error_failed'));
    }
  };

  const toggle = (id: string) => (chosen.has(id) ? chosen.delete(id) : chosen.add(id));
</script>

<div class="mx-auto max-w-4xl pb-8" data-n5-recycle>
  <div class="flex flex-wrap items-center gap-2 py-2">
    <p class="flex-1 text-sm text-gray-500">
      {chosen.size > 0 ? $n5t('n5_recycle_selected', { count: chosen.size }) : $n5t('n5_recycle_hint')}
    </p>
    {#if chosen.size > 0}
      <Button size="small" variant="ghost" leadingIcon={mdiRestore} onclick={() => restore([...chosen])}>
        {$n5t('n5_restore')}
      </Button>
      <Button
        size="small"
        variant="ghost"
        color="danger"
        leadingIcon={mdiDeleteForeverOutline}
        onclick={() => purge([...chosen])}
      >
        {$n5t('n5_purge')}
      </Button>
    {/if}
  </div>

  {#if items && items.length === 0}
    <!-- the same picture as upstream's empty trash, not the "add" one -->
    <EmptyPlaceholder text={$n5t('n5_recycle_empty')} src={empty3Url} class="mx-auto mt-10" />
  {/if}

  {#each groups as [day, dayItems] (day)}
    <h2 class="mt-4 mb-1 px-1 text-sm font-medium">{day}</h2>
    <ul class="divide-y divide-gray-200 rounded-xl border border-gray-200 dark:divide-gray-700 dark:border-gray-700">
      {#each dayItems as item (item.id)}
        {const left = $derived(daysLeft(item.purgeAt))}
        <li class="flex items-center gap-3 px-3 py-2" data-n5-recycle-item={item.id}>
          <input
            type="checkbox"
            class="size-4 shrink-0"
            aria-label={item.name}
            checked={chosen.has(item.id)}
            onchange={() => toggle(item.id)}
          />
          {#if item.kind === 'file' && item.assetId}
            <img
              src={getAssetMediaUrl({ id: item.assetId, size: AssetMediaSize.Thumbnail })}
              alt=""
              class="size-12 shrink-0 rounded-md bg-subtle object-cover"
              loading="lazy"
              draggable="false"
            />
          {:else}
            <span class="flex size-12 shrink-0 items-center justify-center rounded-md bg-subtle text-primary">
              <Icon icon={mdiFolderOutline} size="1.6em" aria-hidden />
            </span>
          {/if}
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium" title={item.name}>{item.name}</p>
            <p class="truncate text-xs text-gray-500">
              {placeOf(item.originalPath, space.folders)} ·
              {item.kind === 'folder'
                ? $n5t('n5_recycle_folder_meta', { count: item.count, size: size(item.size) })
                : size(item.size)}
            </p>
            <p class="text-xs text-gray-500">
              {left > 0 ? $n5t('n5_recycle_days_left', { days: left }) : $n5t('n5_recycle_today')}
            </p>
          </div>
          <div class="flex shrink-0 flex-col gap-1 sm:flex-row">
            <Button size="small" variant="ghost" onclick={() => restore([item.id])}>{$n5t('n5_restore')}</Button>
            <Button size="small" variant="ghost" color="danger" onclick={() => purge([item.id])}>
              {$n5t('n5_purge')}
            </Button>
          </div>
        </li>
      {/each}
    </ul>
  {/each}
</div>
