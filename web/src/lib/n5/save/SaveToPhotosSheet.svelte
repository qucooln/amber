<script lang="ts">
  import { portal } from '#lib/elements/Portal.svelte';
  import { getBytesWithUnit } from '#lib/utils/byte-units.ts';
  import { Button, Icon } from '@immich/ui';
  import { mdiAlertCircleOutline, mdiImageMultiple, mdiTrayArrowDown } from '@mdi/js';
  import { n5t } from '../i18n.ts';
  import { BIG_VIDEO, close, fetchAll, saving, share } from './save-to-photos.svelte.ts';

  // n5: saving to the photo library on an iPhone (save-to-photos): a sheet at the bottom with the progress, then the
  // system share sheet ("Save Video"); the page under it stays where it was
  const size = (bytes: number) => {
    const [value, unit] = getBytesWithUnit(bytes);
    return `${value} ${unit}`;
  };

  const total = $derived(saving.files.reduce((sum, { size: bytes }) => sum + bytes, 0));
  const loaded = $derived(saving.files.reduce((sum, file) => sum + file.loaded, 0));
  const percent = $derived(total > 0 ? Math.min(100, Math.floor((loaded / total) * 100)) : 0);
  const bigOnes = $derived(saving.files.filter(({ video, size: bytes }) => video && bytes > BIG_VIDEO));
  const title = $derived(
    saving.files.length === 1 ? saving.files[0].name : $n5t('n5_save_count', { count: saving.files.length }),
  );

  const choose = (small: boolean) => {
    saving.small = small;
    void fetchAll();
  };
</script>

{#if saving.phase !== 'idle'}
  <div
    {@attach portal()}
    class="fixed inset-0 z-100 flex items-end justify-center bg-black/40 sm:items-center"
    data-n5-save
  >
    <section
      class="w-full max-w-md rounded-t-3xl bg-light p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl"
      aria-label={$n5t('n5_save_to_photos')}
    >
      <div class="flex items-center gap-3">
        <span class="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
          <Icon icon={mdiImageMultiple} size="1.4em" aria-hidden />
        </span>
        <div class="min-w-0 flex-1">
          <p class="truncate font-medium">{title}</p>
          <p class="text-sm text-gray-500 dark:text-gray-400">{$n5t('n5_save_to_photos')} · {size(total)}</p>
        </div>
      </div>

      {#if saving.phase === 'choose'}
        <p class="mt-4 text-sm" data-n5-save-choose>
          {$n5t('n5_save_big', {
            count: bigOnes.length,
            size: size(bigOnes.reduce((sum, { size: bytes }) => sum + bytes, 0)),
          })}
        </p>
        <div class="mt-4 flex flex-col gap-2">
          <Button fullWidth onclick={() => choose(true)}>{$n5t('n5_save_small')}</Button>
          <Button fullWidth variant="outline" onclick={() => choose(false)}>{$n5t('n5_save_original')}</Button>
          <Button fullWidth variant="ghost" color="secondary" onclick={close}>{$n5t('n5_save_cancel')}</Button>
        </div>
      {:else if saving.phase === 'fetching'}
        <div class="mt-5" data-n5-save-progress>
          <div class="h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
            <div class="h-full bg-primary transition-[width]" style:width={`${percent}%`}></div>
          </div>
          <p class="mt-2 flex justify-between text-xs text-gray-500 tabular-nums">
            <span>{$n5t('n5_save_preparing')}</span><span>{percent}% · {size(loaded)}</span>
          </p>
        </div>
        <Button class="mt-4" fullWidth variant="ghost" color="secondary" onclick={close}>
          {$n5t('n5_save_cancel')}
        </Button>
      {:else if saving.phase === 'ready'}
        <p class="mt-4 text-sm text-gray-500 dark:text-gray-400">{$n5t('n5_save_ready')}</p>
        <div class="mt-4 flex flex-col gap-2">
          <Button fullWidth leadingIcon={mdiTrayArrowDown} onclick={share} data-n5-save-share>
            {$n5t('n5_save_to_photos')}
          </Button>
          <Button fullWidth variant="ghost" color="secondary" onclick={close}>{$n5t('n5_save_done')}</Button>
        </div>
      {:else if saving.phase === 'error'}
        <p class="mt-4 flex items-center gap-2 text-sm text-red-600">
          <Icon icon={mdiAlertCircleOutline} size="1.2em" aria-hidden />{$n5t('n5_save_failed', {
            error: saving.error,
          })}
        </p>
        <Button class="mt-4" fullWidth variant="outline" onclick={close}>{$n5t('n5_save_done')}</Button>
      {/if}
    </section>
  </div>
{/if}
