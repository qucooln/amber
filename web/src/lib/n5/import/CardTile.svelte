<script lang="ts">
  import LiveBadge from '#lib/n5/viewer/LiveBadge.svelte';
  import { Icon } from '@immich/ui';
  import { mdiCheck, mdiCheckCircle, mdiImageOutline, mdiPlay } from '@mdi/js';
  import { onMount } from 'svelte';
  import { n5t } from '../i18n.ts';
  import type { UploadItem } from '../upload/upload-queue.svelte.ts';
  import { extensionOf, isRaw } from './card-files.ts';
  import type { Preview } from './card-preview.ts';

  // n5: one photo or clip of a memory card, the way the iPhone's Photos import shows them: a picture to pick from, what
  // was imported before marked and dimmed, and how its import is going
  interface Props {
    file: File;
    kind: 'video' | 'photo' | 'live';
    imported: boolean;
    selected: boolean;
    preview: Preview | undefined;
    upload: UploadItem | undefined;
    onToggle: () => void;
    onVisible: () => void;
  }

  let { file, kind, imported, selected, preview, upload, onToggle, onVisible }: Props = $props();

  let tile = $state<HTMLButtonElement>();

  // the picture is made once the tile comes near the screen
  onMount(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some(({ isIntersecting }) => isIntersecting)) {
          onVisible();
          observer.disconnect();
        }
      },
      { rootMargin: '400px' },
    );
    if (tile) {
      observer.observe(tile);
    }
    return () => observer.disconnect();
  });

  const duration = (seconds: number) => {
    const total = Math.round(seconds);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const rest = String(total % 60).padStart(2, '0');
    return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
  };

  const progress = $derived(upload && upload.total > 0 ? Math.floor((upload.loaded / upload.total) * 100) : 0);
  const busy = $derived(upload?.status === 'waiting' || upload?.status === 'uploading');
  const failed = $derived(upload?.status === 'error' || upload?.status === 'cancelled');
</script>

<button
  bind:this={tile}
  type="button"
  class={[
    'group relative aspect-square w-full overflow-hidden rounded-md bg-gray-200 text-start outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-gray-800',
    selected && 'ring-[3px] ring-primary',
  ]}
  title={file.name}
  aria-pressed={selected}
  aria-label={file.name}
  data-n5-card-tile={imported ? 'imported' : 'new'}
  onclick={onToggle}
>
  {#if preview?.url}
    <img
      src={preview.url}
      alt=""
      draggable="false"
      class={[
        'size-full object-cover transition',
        selected && 'scale-[0.94] rounded-sm',
        imported && 'opacity-45 saturate-50',
      ]}
    />
  {:else}
    <div class={['flex size-full flex-col items-center justify-center gap-1 text-gray-500', imported && 'opacity-50']}>
      <Icon icon={kind === 'video' ? mdiPlay : mdiImageOutline} size="1.75em" aria-hidden />
      <span class="text-[11px] font-semibold tracking-wide uppercase">{extensionOf(file.name)}</span>
    </div>
  {/if}

  <!-- legible corners over any picture -->
  <div
    class="pointer-events-none absolute inset-0 bg-linear-to-b from-black/35 via-transparent to-black/45 opacity-80"
  ></div>

  <span
    class={[
      'absolute inset-s-1.5 top-1.5 flex size-5 items-center justify-center rounded-full border-2 shadow-sm transition',
      selected
        ? 'border-primary bg-primary text-light'
        : 'border-white/90 bg-black/20 text-transparent group-hover:bg-black/40',
    ]}
    aria-hidden="true"
  >
    <Icon icon={mdiCheck} size="0.85em" />
  </span>

  {#if busy}
    <span
      class="absolute inset-e-1.5 top-1.5 rounded-full bg-black/65 px-1.5 py-0.5 text-[10px]/3 font-semibold text-white tabular-nums"
      data-n5-card-progress
    >
      {upload?.status === 'waiting' ? $n5t('n5_import_tile_waiting') : `${progress}%`}
    </span>
  {:else if failed}
    <span
      class="absolute inset-e-1.5 top-1.5 rounded-full bg-red-600 px-1.5 py-0.5 text-[10px]/3 font-semibold text-white"
    >
      {$n5t('n5_import_tile_failed')}
    </span>
  {:else if imported}
    <span
      class="absolute inset-e-1.5 top-1.5 flex items-center gap-0.5 rounded-full bg-emerald-500 py-0.5 ps-1 pe-1.5 text-[10px]/3 font-semibold text-white shadow-sm"
      data-n5-card-imported
    >
      <Icon icon={mdiCheckCircle} size="1.1em" aria-hidden />{$n5t('n5_import_tile_imported')}
    </span>
  {/if}

  <span class="absolute inset-s-1.5 bottom-1.5 flex items-center gap-1 text-[10px]/3 font-semibold text-white">
    {#if kind === 'live'}
      <LiveBadge />
    {:else if kind === 'photo' && isRaw(file.name)}
      <span class="rounded-sm bg-rose-500 px-1 py-0.5 tracking-wide">RAW</span>
    {/if}
    {#if kind === 'video' && preview?.duration}
      <span class="flex items-center gap-0.5 drop-shadow-sm">
        <Icon icon={mdiPlay} size="1.1em" aria-hidden />{duration(preview.duration)}
      </span>
    {/if}
  </span>

  {#if busy}
    <span class="absolute inset-x-0 bottom-0 h-1 bg-black/40">
      <span class="block h-full bg-primary" style:width={`${progress}%`}></span>
    </span>
  {/if}
</button>
