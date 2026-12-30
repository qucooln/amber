<script module lang="ts">
  // several pages may have the panel: one shows it
  const shownBy = $state({ id: 0 });
  const counter = { next: 1 };
</script>

<script lang="ts">
  import { portal } from '#lib/elements/Portal.svelte';
  import { getBytesWithUnit } from '#lib/utils/byte-units.ts';
  import { Icon } from '@immich/ui';
  import { mdiCheck, mdiClose, mdiUpload } from '@mdi/js';
  import { onDestroy, onMount } from 'svelte';
  import { n5t, type N5Message } from '../i18n.ts';
  import { panelStack } from '../panel-stack.ts';
  import { cancelUpload, clearFinishedUploads, uploads, type UploadItem } from './upload-queue.svelte.ts';

  // n5: the uploads under way, in a corner; closes once everything is through
  const id = counter.next++;
  onMount(() => {
    if (shownBy.id === 0) {
      shownBy.id = id;
    }
  });
  onDestroy(() => {
    if (shownBy.id === id) {
      shownBy.id = 0;
    }
  });

  const done = $derived(uploads.items.filter(({ status }) => status === 'done').length);
  const busy = $derived(uploads.items.some(({ status }) => status === 'waiting' || status === 'uploading'));

  const size = (bytes: number) => {
    const [value, unit] = getBytesWithUnit(bytes);
    return `${value} ${unit}`;
  };

  // the server answers with a code where it can; say it in words
  const CODES = new Set(['not-in-space', 'invalid-name', 'target-missing', 'exists']);
  const reasonOf = (error = '') => {
    if (CODES.has(error)) {
      return $n5t(`n5_organize_error_${error.replaceAll('-', '_')}` as N5Message);
    }
    if (error === 'network') {
      return $n5t('n5_upload_error_network');
    }
    if (error === 'live') {
      return $n5t('n5_upload_error_live');
    }
    return error.startsWith('The upload') ? $n5t('n5_upload_error_interrupted') : error;
  };

  const statusText = (item: UploadItem) => {
    switch (item.status) {
      case 'waiting': {
        return $n5t('n5_upload_waiting');
      }
      case 'uploading': {
        if (item.linking) {
          return $n5t('n5_upload_linking');
        }
        return `${Math.floor((item.loaded / Math.max(item.total, 1)) * 100)}% · ${size(item.total)}`;
      }
      case 'done': {
        if (item.duplicate) {
          return $n5t('n5_upload_already_in_library');
        }
        return item.savedAs && item.savedAs !== item.file.name
          ? $n5t('n5_upload_saved_as', { name: item.savedAs })
          : $n5t('n5_upload_done');
      }
      case 'cancelled': {
        return $n5t('n5_upload_cancelled');
      }
      case 'error': {
        return $n5t('n5_upload_failed', { reason: reasonOf(item.error) });
      }
    }
  };
</script>

<!-- a reload or closing the tab would cut the uploads off: the browser asks first -->
<svelte:window
  onbeforeunload={(event) => {
    if (busy) {
      event.preventDefault();
    }
  }}
/>

{#if uploads.items.length > 0 && shownBy.id === id}
  <section
    {@attach portal(panelStack())}
    class="pointer-events-auto rounded-2xl border border-gray-200 bg-light shadow-xl dark:border-gray-700"
    aria-label={$n5t('n5_upload')}
    data-n5-uploads
  >
    <header class="flex items-center gap-2 border-b border-gray-200 px-4 py-2 dark:border-gray-700">
      <Icon icon={mdiUpload} size="1.1em" class="text-primary" aria-hidden />
      <h2 class="flex-1 text-sm font-medium">
        {$n5t('n5_uploads_title', { done, total: uploads.items.length })}
      </h2>
      {#if !busy}
        <button
          type="button"
          class="rounded-full p-1 text-gray-500 hover:bg-subtle"
          aria-label={$n5t('n5_uploads_close')}
          onclick={clearFinishedUploads}
        >
          <Icon icon={mdiClose} size="1.1em" aria-hidden />
        </button>
      {/if}
    </header>
    <ul class="max-h-64 overflow-y-auto px-4 py-2">
      {#each uploads.items as item (item.id)}
        <li class="py-1.5">
          <div class="flex items-center gap-2 text-sm">
            <span class="min-w-0 flex-1 truncate" title={item.file.name}>{item.file.name}</span>
            {#if item.status === 'done'}
              <Icon icon={mdiCheck} size="1em" class="shrink-0 text-green-600" aria-hidden />
            {:else if item.status === 'waiting' || item.status === 'uploading'}
              <button
                type="button"
                class="shrink-0 rounded-full p-0.5 text-gray-500 hover:bg-subtle"
                aria-label={$n5t('n5_upload_cancel')}
                onclick={() => cancelUpload(item.id)}
              >
                <Icon icon={mdiClose} size="1em" aria-hidden />
              </button>
            {/if}
          </div>
          <div class="mt-1 h-1 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
            <div
              class={['h-full', item.status === 'error' ? 'bg-red-500' : 'bg-primary']}
              style:width={`${item.status === 'done' ? 100 : Math.floor((item.loaded / Math.max(item.total, 1)) * 100)}%`}
            ></div>
          </div>
          <p class={['mt-0.5 text-xs', item.status === 'error' ? 'text-red-600' : 'text-gray-500']}>
            {statusText(item)}
          </p>
        </li>
      {/each}
    </ul>
  </section>
{/if}
