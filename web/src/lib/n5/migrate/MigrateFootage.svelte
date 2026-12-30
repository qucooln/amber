<script lang="ts">
  import { getBytesWithUnit } from '#lib/utils/byte-units.ts';
  import { handleError } from '#lib/utils/handle-error.ts';
  import { Button, modalManager } from '@immich/ui';
  import { onDestroy, onMount } from 'svelte';
  import { n5t, type N5Message } from '../i18n.ts';
  import {
    cancelMigration,
    getMigrateStatus,
    hideMovedFootage,
    planMigration,
    startMigration,
    verifyMigration,
    type MigrateStatus,
  } from './migrate-api.ts';

  // n5: footage settings, admins: moving the footage into the photo library. A plan first (read-only), then the move
  // (copies; the footage folder is never changed), a check, and at last hiding the moved footage from these pages
  let status = $state<MigrateStatus>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const size = (bytes: number) => {
    const [value, unit] = getBytesWithUnit(bytes);
    return `${value} ${unit}`;
  };

  const load = async () => {
    clearTimeout(timer);
    try {
      status = await getMigrateStatus();
    } catch (error) {
      handleError(error, $n5t('n5_migrate_failed'));
    }
    // while something runs, every 2 seconds
    if (status?.progress.phase !== 'idle') {
      timer = setTimeout(() => void load(), 2000);
    }
  };

  onMount(load);
  onDestroy(() => clearTimeout(timer));

  const act = async (work: () => Promise<unknown>) => {
    try {
      await work();
    } catch (error) {
      handleError(error, $n5t('n5_migrate_failed'));
    }
    await load();
  };

  const start = async () => {
    const report = status?.report;
    const confirmed = await modalManager.showDialog({
      title: $n5t('n5_migrate_start'),
      prompt: $n5t('n5_migrate_start_prompt', {
        count: report?.planned.count ?? 0,
        size: size(report?.planned.bytes ?? 0),
      }),
      confirmText: $n5t('n5_migrate_start'),
    });
    if (confirmed) {
      await act(startMigration);
    }
  };

  const hide = async (hidden: boolean) => {
    if (hidden) {
      const confirmed = await modalManager.showDialog({
        title: $n5t('n5_migrate_hide'),
        prompt: $n5t('n5_migrate_hide_prompt'),
        confirmText: $n5t('n5_migrate_hide'),
      });
      if (!confirmed) {
        return;
      }
    }
    await act(() => hideMovedFootage(hidden));
  };

  const progress = $derived(status?.progress);
  const report = $derived(status?.report);
  const busy = $derived(progress !== undefined && progress.phase !== 'idle');
  const percent = $derived(
    progress && progress.bytesTotal > 0 ? Math.floor((progress.bytesDone / progress.bytesTotal) * 100) : 0,
  );
  const moved = $derived(report ? report.copied.count + report.existing.count : 0);
  // checking and hiding once everything planned was moved
  const finished = $derived(
    report !== undefined && report.planned.count === 0 && report.failed.length === 0 && moved > 0,
  );
</script>

<section class="mt-10 max-w-2xl" data-n5-migrate>
  <h2 class="text-lg font-medium">{$n5t('n5_migrate')}</h2>
  <p class="mt-1 mb-4 text-sm text-gray-500 dark:text-gray-400">{$n5t('n5_migrate_hint')}</p>

  {#if report && progress}
    <div class="rounded-xl border border-gray-200 p-4 text-sm dark:border-gray-700" data-n5-migrate-report>
      <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt class="text-gray-500">{$n5t('n5_migrate_footage')}</dt>
        <dd>{$n5t('n5_migrate_count', { count: report.footage, size: size(report.footageBytes) })}</dd>
        {#if report.unplanned > 0}
          <dt class="text-gray-500">{$n5t('n5_migrate_unplanned')}</dt>
          <dd>{report.unplanned}</dd>
        {/if}
        <dt class="text-gray-500">{$n5t('n5_migrate_planned')}</dt>
        <dd>{$n5t('n5_migrate_count', { count: report.planned.count, size: size(report.planned.bytes) })}</dd>
        <dt class="text-gray-500">{$n5t('n5_migrate_existing')}</dt>
        <dd>{$n5t('n5_migrate_count', { count: report.existing.count, size: size(report.existing.bytes) })}</dd>
        <dt class="text-gray-500">{$n5t('n5_migrate_copied')}</dt>
        <dd>{$n5t('n5_migrate_count', { count: report.copied.count, size: size(report.copied.bytes) })}</dd>
        {#if report.trashed.length > 0}
          <dt class="text-gray-500">{$n5t('n5_migrate_trashed')}</dt>
          <dd>{report.trashed.length}</dd>
        {/if}
        <dt class="text-gray-500">{$n5t('n5_migrate_albums')}</dt>
        <dd>
          {report.albums.map(({ name, assets, albumId }) => `${name} (${assets})${albumId ? ' ✓' : ''}`).join('、') ||
            '—'}
        </dd>
        {#if report.hidden > 0}
          <dt class="text-gray-500">{$n5t('n5_migrate_hidden')}</dt>
          <dd>{report.hidden}</dd>
        {/if}
      </dl>

      {#if report.renames.length > 0}
        <details class="mt-3">
          <summary class="cursor-pointer">{$n5t('n5_migrate_renames', { count: report.renames.length })}</summary>
          <ul class="mt-1 text-xs text-gray-600 dark:text-gray-300">
            {#each report.renames as rename (rename.to)}
              <li class="truncate" title={rename.from}>{rename.done ? '✓ ' : ''}{rename.from} → {rename.to}</li>
            {/each}
          </ul>
        </details>
      {/if}
      {#if report.times.length > 0}
        <details class="mt-2">
          <summary class="cursor-pointer">{$n5t('n5_migrate_times', { count: report.times.length })}</summary>
          <ul class="mt-1 text-xs text-gray-600 dark:text-gray-300">
            {#each report.times as time (time.fileName)}
              <li class="truncate">{time.fileName}：{time.now.replace('T', ' ')} → {time.name.replace('T', ' ')}</li>
            {/each}
          </ul>
        </details>
      {/if}
      {#if report.failed.length > 0}
        <details class="mt-2" open>
          <summary class="cursor-pointer text-red-600">
            {$n5t('n5_migrate_failed_count', { count: report.failed.length })}
          </summary>
          <ul class="mt-1 text-xs text-red-600">
            {#each report.failed as failed (failed.fileName)}
              <li class="truncate">{failed.fileName}：{failed.error}</li>
            {/each}
          </ul>
        </details>
      {/if}
    </div>

    {#if busy}
      <div class="mt-4 rounded-xl bg-subtle p-4 text-sm" data-n5-migrate-progress>
        <p>
          {`${$n5t(`n5_migrate_phase_${progress.phase}` as N5Message)} ${progress.done}/${progress.total} · ${size(progress.bytesDone)} / ${size(progress.bytesTotal)}`}
        </p>
        <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
          <div class="h-full bg-primary" style:width={`${percent}%`}></div>
        </div>
        {#if progress.current}
          <p class="mt-1 truncate text-xs text-gray-500">{progress.current}</p>
        {/if}
        <div class="mt-3">
          <Button size="small" variant="outline" onclick={() => act(cancelMigration)}>
            {$n5t('n5_migrate_cancel')}
          </Button>
        </div>
      </div>
    {:else}
      {#if progress.last}
        <p class={['mt-3 text-sm', progress.last.error ? 'text-red-600' : 'text-gray-500']} data-n5-migrate-last>
          {progress.last.error
            ? $n5t('n5_migrate_last_error', { error: progress.last.error })
            : $n5t(`n5_migrate_last_${progress.last.phase}` as N5Message)}
        </p>
      {/if}
      <div class="mt-4 flex flex-wrap gap-2">
        <Button size="small" variant={report.unplanned > 0 ? 'filled' : 'outline'} onclick={() => act(planMigration)}>
          {$n5t('n5_migrate_plan')}
        </Button>
        {#if report.planned.count > 0 || report.failed.length > 0}
          <Button size="small" onclick={start}>{$n5t('n5_migrate_start')}</Button>
        {/if}
        {#if finished}
          <Button size="small" variant="outline" onclick={() => act(() => verifyMigration(false))}>
            {$n5t('n5_migrate_verify')}
          </Button>
          <Button size="small" variant="outline" onclick={() => act(() => verifyMigration(true))}>
            {$n5t('n5_migrate_verify_deep')}
          </Button>
          {#if report.hidden < moved}
            <Button size="small" variant="outline" onclick={() => hide(true)}>{$n5t('n5_migrate_hide')}</Button>
          {/if}
          {#if report.hidden > 0}
            <Button size="small" variant="outline" onclick={() => hide(false)}>{$n5t('n5_migrate_show')}</Button>
          {/if}
        {/if}
      </div>
    {/if}

    {#if status?.verify}
      {const verify = status.verify}
      <div class="mt-4 rounded-xl border border-gray-200 p-4 text-sm dark:border-gray-700" data-n5-migrate-verify>
        {#if verify.problems.length === 0}
          <p class="font-medium text-green-700 dark:text-green-400">
            {$n5t(verify.deep ? 'n5_migrate_verify_ok_deep' : 'n5_migrate_verify_ok', { count: verify.checked })}
          </p>
        {:else}
          <p class="font-medium text-red-600">
            {$n5t('n5_migrate_verify_problems', { count: verify.problems.length })}
          </p>
          <ul class="mt-1 text-xs text-red-600">
            {#each verify.problems as problem (problem.fileName)}
              <li class="truncate">{problem.fileName}：{problem.problem}</li>
            {/each}
          </ul>
        {/if}
        <ul class="mt-2 text-xs text-gray-600 dark:text-gray-300">
          {#each verify.albums as album (album.name)}
            <li>
              {$n5t('n5_migrate_verify_album', { name: album.name, inAlbum: album.inAlbum, expected: album.expected })}
            </li>
          {/each}
        </ul>
      </div>
    {/if}
  {/if}
</section>
